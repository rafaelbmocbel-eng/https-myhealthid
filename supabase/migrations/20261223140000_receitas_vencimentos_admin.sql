-- Receitas e vencimentos (Administração): leitura dos Pix confirmados e de quem está perto de vencer.
-- Só o dono do sistema (eh_super_admin) chama estas funções; ninguém lê os pedidos de outras pessoas por aqui.

-- ══ 1) Guardar até quando o plano ficou valendo, no momento em que o Pix é confirmado ══
-- A data de vencimento da assinatura muda a cada renovação; sem guardar aqui, a lista de pagamentos perderia o "cobre até".
alter table public.pedidos_pagamento_plano add column if not exists valido_ate timestamptz;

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
     set status = 'confirmado', decidido_em = now(), decidido_por = auth.uid(), assinatura_id = v_ass, valido_ate = v_fim
   where id = v_ped.id;

  select nome into v_plano_nome from public.planos where id = v_ped.plano_id;
  insert into public.notificacoes (terapeuta_id, tipo, titulo, descricao, rota, metadata)
  values (v_ped.user_id, 'assinatura', 'Seu plano está ativo',
          'Confirmamos o seu pagamento. O plano ' || v_plano_nome || ' vale até '
            || to_char(v_fim at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || '.',
          '/configuracoes?secao=ia', jsonb_build_object('pedido_id', v_ped.id::text));

  return v_fim;
end; $$;

-- ══ 2) Pagamentos decididos (confirmados e recusados) dos últimos meses ══
-- Os meses contam no horário de Brasília. A tela agrupa por mês e filtra por situação.
create or replace function public.admin_pagamentos_recebidos(p_meses integer default 12)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_meses integer := least(greatest(coalesce(p_meses, 12), 1), 36);
  v_desde timestamptz;
begin
  if not public.eh_super_admin() then
    raise exception 'so_o_administrador_do_sistema' using errcode = '42501';
  end if;
  v_desde := (date_trunc('month', now() at time zone 'America/Sao_Paulo') - make_interval(months => v_meses - 1))
             at time zone 'America/Sao_Paulo';

  return coalesce((
    select jsonb_agg(x.linha order by x.decidido_em desc)
      from (
        select o.decidido_em,
               jsonb_build_object(
                 'id', o.id,
                 'nome', coalesce(nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), ''), 'Sem nome'),
                 'status', o.status,
                 'plano_nome', pl.nome,
                 'periodo', o.periodo,
                 'valor', o.valor,
                 'decidido_em', o.decidido_em,
                 'valido_ate', o.valido_ate,
                 'comprovante_path', o.comprovante_path,
                 'motivo_recusa', o.motivo_recusa,
                 'renovacao', exists (select 1 from public.pedidos_pagamento_plano o2
                                       where o2.user_id = o.user_id and o2.plano_id = o.plano_id
                                         and o2.status = 'confirmado' and o2.decidido_em < o.decidido_em)
               ) as linha
          from public.pedidos_pagamento_plano o
          join public.planos pl on pl.id = o.plano_id
          left join public.profiles pr on pr.user_id = o.user_id
         where o.status in ('confirmado', 'recusado')
           and o.decidido_em >= v_desde
         order by o.decidido_em desc
         limit 1000
      ) x), '[]'::jsonb);
end; $$;

-- ══ 3) Quem está perto de vencer (planos pagos por Pix) ══
-- Entra: plano pago por Pix ainda com acesso (vencimento + carência no futuro) que vence em até 30 dias.
-- Fica de fora quem já tem outro plano ativo que dura mais (a pessoa já trocou ou renovou em outro plano).
create or replace function public.admin_vencimentos_plano()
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
        'assinatura_id', a.id,
        'nome', coalesce(nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), ''), 'Sem nome'),
        'email', u.email,
        'plano_nome', pl.nome,
        'periodo', per.periodo,
        'valor_renovacao', case when per.periodo = 'anual' then pl.preco_mensal * 10 else pl.preco_mensal end,
        'data_fim', a.data_fim,
        'avisou_pagamento', exists (select 1 from public.pedidos_pagamento_plano o
                                     where o.user_id = a.user_id and o.status = 'aguardando')
      ) order by a.data_fim)
    from public.assinaturas a
    join public.planos pl on pl.id = a.plano_id
    join auth.users u on u.id = a.user_id
    left join public.profiles pr on pr.user_id = a.user_id
    cross join lateral (
      select coalesce((select o.periodo from public.pedidos_pagamento_plano o
                        where o.assinatura_id = a.id and o.status = 'confirmado'
                        order by o.decidido_em desc limit 1), 'mensal') as periodo
    ) per
    where a.origem = 'pix_manual'
      and a.status = 'ativa'
      and a.data_fim is not null
      and public.assinatura_vigente(a.status, a.origem, a.data_fim)
      and a.data_fim <= now() + interval '30 days'
      and not exists (select 1 from public.assinaturas b
                       where b.user_id = a.user_id and b.id <> a.id and b.status = 'ativa'
                         and (b.data_fim is null or b.data_fim > a.data_fim))), '[]'::jsonb);
end; $$;

revoke all on function public.admin_pagamentos_recebidos(integer) from public, anon;
revoke all on function public.admin_vencimentos_plano() from public, anon;
grant execute on function public.admin_pagamentos_recebidos(integer) to authenticated;
grant execute on function public.admin_vencimentos_plano() to authenticated;
