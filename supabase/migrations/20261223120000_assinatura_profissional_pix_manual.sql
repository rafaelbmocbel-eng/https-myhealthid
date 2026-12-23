-- Assinatura do profissional por Pix, ativada à mão.
--
-- Fluxo: o profissional paga pelo QR/código Pix, toca em "Já paguei" (cria um pedido "aguardando") e o administrador
-- do sistema confere o recebimento e confirma. Só a confirmação cria/renova a assinatura. Nada aqui cobra sozinho.
--
-- Regras:
--  * valor e plano vêm do servidor (tabela planos); o app só diz qual plano e se é mensal ou anual (anual = 10 meses);
--  * plano de clínica (profissionais_inclusos preenchido ou módulo multi_profissional) não se compra por aqui: as vagas são combinadas à mão;
--  * a chave Pix e o nome do recebedor ficam numa tabela que só o administrador grava e que ninguém lê direto;
--  * quem renova antes de vencer continua contando a partir do vencimento atual; quem renova depois conta a partir de hoje;
--  * 3 dias de carência depois do vencimento, só para plano pago por Pix (origem 'pix_manual').

-- ══ 1) Chave Pix da plataforma (uma linha só) ══
create table if not exists public.config_pix_plataforma (
  id boolean primary key default true check (id),
  chave text not null check (length(btrim(chave)) between 1 and 77),
  recebedor text not null check (length(btrim(recebedor)) between 1 and 25),
  cidade text not null default 'SAO PAULO' check (length(btrim(cidade)) between 1 and 15),
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users (id) on delete set null
);
alter table public.config_pix_plataforma enable row level security;
revoke all on public.config_pix_plataforma from public, anon, authenticated;

-- ══ 2) Pedidos de pagamento de plano ══
create table if not exists public.pedidos_pagamento_plano (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plano_id uuid not null references public.planos (id),
  periodo text not null check (periodo in ('mensal', 'anual')),
  valor numeric(10, 2) not null check (valor > 0),
  status text not null default 'aguardando' check (status in ('aguardando', 'confirmado', 'recusado')),
  comprovante_path text,
  aceitou_termos_em timestamptz not null default now(),
  avisado_em timestamptz not null default now(),
  decidido_em timestamptz,
  decidido_por uuid references auth.users (id) on delete set null,
  motivo_recusa text,
  assinatura_id uuid references public.assinaturas (id) on delete set null,
  check ((status = 'aguardando') = (decidido_em is null)),
  check (status <> 'recusado' or length(btrim(coalesce(motivo_recusa, ''))) > 0)
);
create unique index if not exists pedidos_pagamento_plano_um_aguardando
  on public.pedidos_pagamento_plano (user_id) where status = 'aguardando';
create index if not exists pedidos_pagamento_plano_user on public.pedidos_pagamento_plano (user_id, avisado_em desc);
create index if not exists pedidos_pagamento_plano_fila on public.pedidos_pagamento_plano (status, avisado_em);

alter table public.pedidos_pagamento_plano enable row level security;
revoke all on public.pedidos_pagamento_plano from public, anon, authenticated;
grant select on public.pedidos_pagamento_plano to authenticated;

drop policy if exists "Pedidos de plano: cada um le os seus" on public.pedidos_pagamento_plano;
create policy "Pedidos de plano: cada um le os seus" on public.pedidos_pagamento_plano
  for select to authenticated using (user_id = auth.uid() or public.eh_super_admin());

-- ══ 3) Pasta privada dos comprovantes: {user_id}/{arquivo} ══
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprovantes-assinatura', 'comprovantes-assinatura', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

drop policy if exists "Comprovantes: cada um envia na propria pasta" on storage.objects;
drop policy if exists "Comprovantes: cada um le o seu, administrador le todos" on storage.objects;

create policy "Comprovantes: cada um envia na propria pasta" on storage.objects for insert to authenticated
  with check (bucket_id = 'comprovantes-assinatura' and split_part(name, '/', 1) = auth.uid()::text);

create policy "Comprovantes: cada um le o seu, administrador le todos" on storage.objects for select to authenticated
  using (bucket_id = 'comprovantes-assinatura'
         and (split_part(name, '/', 1) = auth.uid()::text or public.eh_super_admin()));

-- ══ 4) "Plano vale agora?" com a carência de 3 dias do Pix ══
create or replace function public.assinatura_vigente(p_status text, p_origem text, p_data_fim timestamptz)
returns boolean
language sql
stable
set search_path = public
as $$
  select p_status in ('ativa', 'trial')
     and (p_data_fim is null
          or p_data_fim + (case when p_status = 'ativa' and p_origem = 'pix_manual' then interval '3 days' else interval '0 days' end) > now())
$$;

create or replace function public.meu_plano_atual()
returns table (plano_id uuid, plano_nome text, modulos jsonb, preco_mensal numeric, limite_ia_mensal integer,
               uso_ia_atual integer, status text, data_fim timestamptz)
language sql
stable
security definer
set search_path to 'public'
as $$
  select p.id, p.nome, p.modulos, p.preco_mensal, p.limite_ia_mensal,
    coalesce((select sum(quantidade)::integer from public.uso_ia_mensal
      where user_id = auth.uid() and ano_mes = to_char(now(), 'YYYY-MM')), 0),
    a.status, a.data_fim
  from public.assinaturas a
  join public.planos p on p.id = a.plano_id
  where a.user_id = auth.uid()
    and public.assinatura_vigente(a.status, a.origem, a.data_fim)
  order by case when a.status = 'ativa' then 0 else 1 end, p.preco_mensal desc
  limit 1;
$$;

create or replace function public.has_module_access(p_user_id uuid, p_module text)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (
    select 1
    from public.assinaturas a
    join public.planos p on p.id = a.plano_id
    where a.user_id = p_user_id
      and a.status = 'ativa'
      and public.assinatura_vigente(a.status, a.origem, a.data_fim)
      and p.modulos ? p_module
  );
$$;

-- ══ 5) Chave Pix: o administrador grava; quem entra pega só o necessário para pagar ══
create or replace function public.admin_pix_config()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v jsonb;
begin
  if not public.eh_super_admin() then
    raise exception 'so_o_administrador_do_sistema' using errcode = '42501';
  end if;
  select jsonb_build_object('chave', chave, 'recebedor', recebedor, 'cidade', cidade, 'atualizado_em', atualizado_em)
    into v from public.config_pix_plataforma;
  return v;
end; $$;

create or replace function public.admin_definir_pix(p_chave text, p_recebedor text, p_cidade text default 'SAO PAULO')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare c text := btrim(coalesce(p_chave, '')); r text := btrim(coalesce(p_recebedor, '')); ci text := btrim(coalesce(p_cidade, ''));
begin
  if not public.eh_super_admin() then
    raise exception 'so_o_administrador_do_sistema' using errcode = '42501';
  end if;
  if length(c) < 1 or length(c) > 77 or c ~ '[[:cntrl:]]' then raise exception 'chave_invalida'; end if;
  if length(r) < 1 or length(r) > 25 then raise exception 'recebedor_invalido'; end if;
  if length(ci) < 1 or length(ci) > 15 then raise exception 'cidade_invalida'; end if;
  insert into public.config_pix_plataforma (id, chave, recebedor, cidade, atualizado_em, atualizado_por)
  values (true, c, r, ci, now(), auth.uid())
  on conflict (id) do update
    set chave = excluded.chave, recebedor = excluded.recebedor, cidade = excluded.cidade,
        atualizado_em = now(), atualizado_por = auth.uid();
end; $$;

create or replace function public.pix_para_assinatura()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v jsonb;
begin
  if auth.uid() is null then
    raise exception 'nao_autenticado' using errcode = '42501';
  end if;
  select jsonb_build_object('chave', chave, 'recebedor', recebedor, 'cidade', cidade)
    into v from public.config_pix_plataforma;
  return v;
end; $$;

-- ══ 6) Profissional avisa que pagou ══
create or replace function public.avisar_pagamento_plano(
  p_plano_id uuid, p_periodo text, p_aceitou_termos boolean, p_comprovante_path text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_plano public.planos%rowtype;
  v_valor numeric(10, 2);
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using errcode = '42501';
  end if;
  if p_aceitou_termos is not true then raise exception 'termos_nao_aceitos'; end if;
  if p_periodo is null or p_periodo not in ('mensal', 'anual') then raise exception 'periodo_invalido'; end if;

  select * into v_plano from public.planos where id = p_plano_id and ativo;
  if not found or coalesce(v_plano.preco_mensal, 0) <= 0 then raise exception 'plano_invalido'; end if;
  if v_plano.profissionais_inclusos is not null or v_plano.modulos ? 'multi_profissional' then raise exception 'plano_de_clinica'; end if;
  if not exists (select 1 from public.config_pix_plataforma) then raise exception 'pix_nao_configurado'; end if;

  if p_comprovante_path is not null then
    if length(p_comprovante_path) > 200
       or position('..' in p_comprovante_path) > 0
       or split_part(p_comprovante_path, '/', 1) <> v_uid::text
       or split_part(p_comprovante_path, '/', 2) = ''
       or not exists (select 1 from storage.objects o
                       where o.bucket_id = 'comprovantes-assinatura' and o.name = p_comprovante_path) then
      raise exception 'comprovante_invalido';
    end if;
  end if;

  v_valor := round(v_plano.preco_mensal * (case when p_periodo = 'anual' then 10 else 1 end), 2);

  begin
    insert into public.pedidos_pagamento_plano (user_id, plano_id, periodo, valor, comprovante_path)
    values (v_uid, p_plano_id, p_periodo, v_valor, p_comprovante_path)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'ja_ha_pagamento_aguardando';
  end;
  return v_id;
end; $$;

-- ══ 7) Administrador: fila, confirmar e recusar ══
create or replace function public.admin_pagamentos_plano()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.eh_super_admin() then
    raise exception 'so_o_administrador_do_sistema' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', o.id,
        'nome', coalesce(nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), ''), 'Sem nome'),
        'email', u.email,
        'plano_nome', pl.nome,
        'periodo', o.periodo,
        'valor', o.valor,
        'avisado_em', o.avisado_em,
        'comprovante_path', o.comprovante_path,
        'renovacao', exists (select 1 from public.assinaturas a
                              where a.user_id = o.user_id and a.status = 'ativa' and a.origem = 'pix_manual')
      ) order by o.avisado_em)
    from public.pedidos_pagamento_plano o
    join public.planos pl on pl.id = o.plano_id
    join auth.users u on u.id = o.user_id
    left join public.profiles pr on pr.user_id = o.user_id
    where o.status = 'aguardando'), '[]'::jsonb);
end; $$;

create or replace function public.admin_confirmar_pagamento_plano(p_pedido_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ped public.pedidos_pagamento_plano%rowtype;
  v_plano_nome text;
  v_base timestamptz;
  v_fim timestamptz;
  v_ass uuid;
begin
  if not public.eh_super_admin() then
    raise exception 'so_o_administrador_do_sistema' using errcode = '42501';
  end if;

  select * into v_ped from public.pedidos_pagamento_plano where id = p_pedido_id for update;
  if not found then raise exception 'pedido_invalido'; end if;
  if v_ped.status <> 'aguardando' then raise exception 'pedido_ja_decidido'; end if;

  if exists (select 1 from public.assinaturas a
              where a.user_id = v_ped.user_id and a.plano_id = v_ped.plano_id
                and a.status = 'ativa' and a.data_fim is null) then
    raise exception 'assinatura_sem_data_de_fim';
  end if;

  select coalesce(max(a.data_fim), now()) into v_base
    from public.assinaturas a
   where a.user_id = v_ped.user_id and a.plano_id = v_ped.plano_id and a.status in ('ativa', 'trial');
  v_base := greatest(v_base, now());
  v_fim := v_base + (case when v_ped.periodo = 'anual' then interval '12 months' else interval '1 month' end);

  insert into public.assinaturas (user_id, plano_id, status, origem, data_inicio, data_fim)
  values (v_ped.user_id, v_ped.plano_id, 'ativa', 'pix_manual', now(), v_fim)
  on conflict (user_id, plano_id) do update
    set status = 'ativa',
        origem = 'pix_manual',
        data_inicio = case when public.assinaturas.status = 'ativa' and public.assinaturas.origem = 'pix_manual'
                           then public.assinaturas.data_inicio else now() end,
        data_fim = excluded.data_fim
  returning id into v_ass;

  update public.pedidos_pagamento_plano
     set status = 'confirmado', decidido_em = now(), decidido_por = auth.uid(), assinatura_id = v_ass
   where id = v_ped.id;

  select nome into v_plano_nome from public.planos where id = v_ped.plano_id;
  insert into public.notificacoes (terapeuta_id, tipo, titulo, descricao, rota, metadata)
  values (v_ped.user_id, 'assinatura', 'Seu plano está ativo',
          'Confirmamos o seu pagamento. O plano ' || v_plano_nome || ' vale até '
            || to_char(v_fim at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || '.',
          '/configuracoes?secao=ia', jsonb_build_object('pedido_id', v_ped.id::text));

  return v_fim;
end; $$;

create or replace function public.admin_recusar_pagamento_plano(p_pedido_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ped public.pedidos_pagamento_plano%rowtype;
  v_motivo text := btrim(coalesce(p_motivo, ''));
begin
  if not public.eh_super_admin() then
    raise exception 'so_o_administrador_do_sistema' using errcode = '42501';
  end if;
  if length(v_motivo) < 1 or length(v_motivo) > 300 then raise exception 'motivo_invalido'; end if;

  select * into v_ped from public.pedidos_pagamento_plano where id = p_pedido_id for update;
  if not found then raise exception 'pedido_invalido'; end if;
  if v_ped.status <> 'aguardando' then raise exception 'pedido_ja_decidido'; end if;

  update public.pedidos_pagamento_plano
     set status = 'recusado', decidido_em = now(), decidido_por = auth.uid(), motivo_recusa = v_motivo
   where id = v_ped.id;

  insert into public.notificacoes (terapeuta_id, tipo, titulo, descricao, rota, metadata)
  values (v_ped.user_id, 'assinatura', 'Não conseguimos confirmar o pagamento',
          v_motivo || ' Se você já pagou, fale com a gente.',
          '/configuracoes?secao=ia', jsonb_build_object('pedido_id', v_ped.id::text));
end; $$;

-- ══ 8) Quem pode chamar o quê ══
revoke all on function public.assinatura_vigente(text, text, timestamptz) from public, anon;
revoke all on function public.admin_pix_config() from public, anon;
revoke all on function public.admin_definir_pix(text, text, text) from public, anon;
revoke all on function public.pix_para_assinatura() from public, anon;
revoke all on function public.avisar_pagamento_plano(uuid, text, boolean, text) from public, anon;
revoke all on function public.admin_pagamentos_plano() from public, anon;
revoke all on function public.admin_confirmar_pagamento_plano(uuid) from public, anon;
revoke all on function public.admin_recusar_pagamento_plano(uuid, text) from public, anon;

grant execute on function public.assinatura_vigente(text, text, timestamptz) to authenticated;
grant execute on function public.admin_pix_config() to authenticated;
grant execute on function public.admin_definir_pix(text, text, text) to authenticated;
grant execute on function public.pix_para_assinatura() to authenticated;
grant execute on function public.avisar_pagamento_plano(uuid, text, boolean, text) to authenticated;
grant execute on function public.admin_pagamentos_plano() to authenticated;
grant execute on function public.admin_confirmar_pagamento_plano(uuid) to authenticated;
grant execute on function public.admin_recusar_pagamento_plano(uuid, text) to authenticated;
