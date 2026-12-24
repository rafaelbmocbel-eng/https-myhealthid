-- Cobrança ao concluir a sessão e avisos de pacote (app do profissional, da clínica e do cliente).
--
--  * Ao marcar "Atendido", a tela pergunta como foi a cobrança quando a sessão não tem pacote, venda nem convênio.
--    A resposta grava na sessão (controle_sessoes) e, quando vende pacote, cria o pacote e a venda juntos.
--  * "Pacotes e cobranças" (tela Hoje): pacote acabando (1 ou 2 sessões), pacote vencido com sobra e sessão sem cobrança.
--    O profissional vê os clientes dele; administrador e recepção veem a clínica toda (é dado administrativo, não clínico).
--  * O cliente vê o saldo do próprio pacote e pode pedir renovação: o pedido só avisa o profissional (notificação).
--
-- "Sessão sem cobrança" = sessão concluída, de cliente cadastrado, que não tem: valor cobrado, pagamento/isenção/convênio
-- registrados na sessão, venda ligada a ela ou ao mesmo cliente no mesmo dia, nem pacote que mudou depois da sessão
-- (o gatilho do pacote mexe no pacote quando a sessão é concluída). Só conta a partir de _cobranca_desde(): o app não
-- tem cobrança registrada nas sessões antigas e acusar todas elas só faria barulho. O relatório "Atendidos sem venda"
-- do administrador continua olhando qualquer período.
--
-- Reverter:
--   drop function public.registrar_cobranca_sessao(uuid, text, numeric, text, text, int, boolean),
--     public.cobranca_da_sessao(uuid), public.pacotes_e_cobrancas(), public.dispensar_aviso_pacote(text, uuid),
--     public.meu_pacote(uuid), public.pedir_renovacao_pacote(uuid), public.salvar_precos_atendimento(numeric, int, numeric),
--     public._sessoes_sem_cobranca(), public._sessao_coberta_por(uuid), public._cobranca_desde();
--   drop table public.avisos_pacote_dispensados, public.precos_atendimento;
--   (e volte clinica_atendidos_sem_venda para a versão de 20261214100000)

create or replace function public._cobranca_desde()
returns timestamptz language sql immutable set search_path = public as $$ select timestamptz '2026-12-25 00:00:00-03' $$;
revoke all on function public._cobranca_desde() from public, anon, authenticated;

-- ──────────────────────────────────────────────────────────────
-- 1) Valores padrão de cada profissional (sessão avulsa e pacote)
-- ──────────────────────────────────────────────────────────────
create table if not exists public.precos_atendimento (
  terapeuta_id uuid primary key references auth.users (id) on delete cascade,
  valor_sessao numeric(10, 2) check (valor_sessao is null or (valor_sessao > 0 and valor_sessao <= 100000)),
  pacote_sessoes int check (pacote_sessoes is null or pacote_sessoes between 1 and 200),
  valor_pacote numeric(10, 2) check (valor_pacote is null or (valor_pacote > 0 and valor_pacote <= 1000000)),
  updated_at timestamptz not null default now()
);

alter table public.precos_atendimento enable row level security;
revoke all on public.precos_atendimento from anon, authenticated;
grant select on public.precos_atendimento to authenticated;

drop policy if exists "Profissional le os proprios valores" on public.precos_atendimento;
create policy "Profissional le os proprios valores" on public.precos_atendimento for select to authenticated
  using (terapeuta_id = auth.uid());

create or replace function public.salvar_precos_atendimento(p_valor_sessao numeric, p_pacote_sessoes int, p_valor_pacote numeric)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sem_login' using errcode = '42501'; end if;
  if p_valor_sessao is not null and (p_valor_sessao <= 0 or p_valor_sessao > 100000) then raise exception 'valor_invalido' using errcode = '22023'; end if;
  if p_pacote_sessoes is not null and (p_pacote_sessoes < 1 or p_pacote_sessoes > 200) then raise exception 'sessoes_invalidas' using errcode = '22023'; end if;
  if p_valor_pacote is not null and (p_valor_pacote <= 0 or p_valor_pacote > 1000000) then raise exception 'valor_invalido' using errcode = '22023'; end if;
  insert into public.precos_atendimento (terapeuta_id, valor_sessao, pacote_sessoes, valor_pacote, updated_at)
    values (auth.uid(), round(p_valor_sessao, 2), p_pacote_sessoes, round(p_valor_pacote, 2), now())
  on conflict (terapeuta_id) do update
    set valor_sessao = excluded.valor_sessao, pacote_sessoes = excluded.pacote_sessoes,
        valor_pacote = excluded.valor_pacote, updated_at = now();
end; $$;
revoke all on function public.salvar_precos_atendimento(numeric, int, numeric) from public, anon;
grant execute on function public.salvar_precos_atendimento(numeric, int, numeric) to authenticated;

-- ──────────────────────────────────────────────────────────────
-- 2) A sessão já tem cobrança? (uma definição só, usada pela tela e pela lista)
-- ──────────────────────────────────────────────────────────────
-- Devolve 'registrada' (valor, pagamento, isenção, convênio ou venda), 'pacote' ou null (sem cobrança).
create or replace function public._sessao_coberta_por(p_agendamento uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when exists (
      select 1 from public.pacotes_sessoes ps
       where ps.paciente_id = a.paciente_id and ps.terapeuta_id = a.terapeuta_id
         and ps.status in ('ativo', 'concluido')
         and coalesce(ps.sessoes_utilizadas, 0) > 0
         and ps.created_at <= a.data_inicio + interval '1 day'
         and ps.updated_at >= a.data_inicio
    ) then 'pacote'
    when exists (
      select 1 from public.controle_sessoes c
       where c.agendamento_id = a.id
         and (coalesce(c.valor_cobrado, 0) > 0 or c.status_pagamento in ('pago', 'isento') or c.tipo_cliente = 'convenio')
    ) then 'registrada'
    when exists (select 1 from public.vendas v where v.agendamento_id = a.id and v.status <> 'cancelado') then 'registrada'
    when exists (
      select 1 from public.vendas v
       where v.paciente_id = a.paciente_id and v.terapeuta_id = a.terapeuta_id and v.status <> 'cancelado'
         and (v.data_venda at time zone 'America/Sao_Paulo')::date = (a.data_inicio at time zone 'America/Sao_Paulo')::date
    ) then 'registrada'
  end
  from public.agendamentos a
  where a.id = p_agendamento
$$;
revoke all on function public._sessao_coberta_por(uuid) from public, anon, authenticated;

create or replace function public._sessoes_sem_cobranca()
returns table (agendamento_id uuid, paciente_id uuid, terapeuta_id uuid, clinica_id uuid, data_inicio timestamptz, tipo_atendimento text)
language sql
stable
security definer
set search_path = public
as $$
  select a.id, a.paciente_id, a.terapeuta_id, a.clinica_id, a.data_inicio, a.tipo_atendimento
    from public.agendamentos a
   where a.status = 'concluido'
     and a.paciente_id is not null
     and coalesce(a.tipo_atendimento, '') <> 'bloqueio'
     and a.data_inicio >= public._cobranca_desde()
     and public._sessao_coberta_por(a.id) is null
$$;
revoke all on function public._sessoes_sem_cobranca() from public, anon, authenticated;

-- ──────────────────────────────────────────────────────────────
-- 3) O que a tela mostra ao concluir a sessão
-- ──────────────────────────────────────────────────────────────
create or replace function public.cobranca_da_sessao(p_agendamento uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ag record;
  v_por text;
  v_pacote jsonb;
begin
  if auth.uid() is null then raise exception 'sem_login' using errcode = '42501'; end if;
  select a.id, a.paciente_id, a.terapeuta_id, a.clinica_id, a.data_inicio, a.tipo_atendimento,
         nullif(btrim(coalesce(p.nome, '') || ' ' || coalesce(p.sobrenome, '')), '') as cliente,
         nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), '') as profissional
    into v_ag
    from public.agendamentos a
    left join public.pacientes p on p.id = a.paciente_id
    left join public.profiles pr on pr.user_id = a.terapeuta_id
   where a.id = p_agendamento;
  if v_ag.id is null
     or not (v_ag.terapeuta_id = auth.uid() or coalesce(v_ag.clinica_id = public.clinica_que_agendo(), false)) then
    raise exception 'sessao_de_outro_profissional' using errcode = '42501';
  end if;

  v_por := public._sessao_coberta_por(p_agendamento);
  if v_por = 'pacote' then
    select jsonb_build_object('id', ps.id, 'nome', ps.nome, 'total', ps.total_sessoes,
             'restantes', greatest(ps.total_sessoes - coalesce(ps.sessoes_utilizadas, 0), 0), 'valido_ate', ps.data_fim)
      into v_pacote
      from public.pacotes_sessoes ps
     where ps.paciente_id = v_ag.paciente_id and ps.terapeuta_id = v_ag.terapeuta_id
       and ps.status in ('ativo', 'concluido') and coalesce(ps.sessoes_utilizadas, 0) > 0
       and ps.created_at <= v_ag.data_inicio + interval '1 day' and ps.updated_at >= v_ag.data_inicio
     order by ps.updated_at desc
     limit 1;
  end if;

  return jsonb_build_object(
    'estado', coalesce(v_por, 'pendente'),
    'cliente', v_ag.cliente,
    'profissional', v_ag.profissional,
    'tipo_atendimento', v_ag.tipo_atendimento,
    'data_inicio', v_ag.data_inicio,
    'pacote', v_pacote,
    'preco', (select jsonb_build_object('valor_sessao', pa.valor_sessao, 'pacote_sessoes', pa.pacote_sessoes, 'valor_pacote', pa.valor_pacote)
                from public.precos_atendimento pa where pa.terapeuta_id = v_ag.terapeuta_id)
  );
end;
$$;
revoke all on function public.cobranca_da_sessao(uuid) from public, anon;
grant execute on function public.cobranca_da_sessao(uuid) to authenticated;

-- A regra da clínica continua: quem não é o administrador não edita o recebimento de uma linha da clínica.
-- A única passagem é esta função de cobrança, que só grava em sessão ainda sem cobrança registrada.
create or replace function public.controle_sessoes_financeiro_so_administrador()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.clinica_id is null or auth.uid() is null then return new; end if;
  if current_setting('app.cobranca_registrada', true) = 'sim' then return new; end if;
  if exists (select 1 from public.clinicas c where c.id = old.clinica_id and c.dono_user_id = auth.uid()) then return new; end if;
  if (new.valor_cobrado, new.forma_pagamento, new.status_pagamento, new.data_recebimento, new.forma_recebimento, new.observacao_pagamento, new.valor_guia)
     is distinct from
     (old.valor_cobrado, old.forma_pagamento, old.status_pagamento, old.data_recebimento, old.forma_recebimento, old.observacao_pagamento, old.valor_guia) then
    raise exception 'financeiro_so_administrador' using errcode = '42501';
  end if;
  return new;
end; $$;
revoke all on function public.controle_sessoes_financeiro_so_administrador() from public, anon, authenticated;

-- ──────────────────────────────────────────────────────────────
-- 4) Registrar a cobrança da sessão
-- ──────────────────────────────────────────────────────────────
create or replace function public.registrar_cobranca_sessao(
  p_agendamento uuid,
  p_modo text,
  p_valor numeric default null,
  p_forma text default null,
  p_detalhe text default null,
  p_sessoes int default null,
  p_salvar_padrao boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ag record;
  v_ctrl uuid;
  v_pacote uuid;
  v_venda uuid;
  v_cliente text;
  v_motivo text;
begin
  if auth.uid() is null then raise exception 'sem_login' using errcode = '42501'; end if;
  select a.id, a.paciente_id, a.terapeuta_id, a.clinica_id, a.status, a.data_inicio
    into v_ag from public.agendamentos a where a.id = p_agendamento;
  if v_ag.id is null
     or not (v_ag.terapeuta_id = auth.uid() or coalesce(v_ag.clinica_id = public.clinica_que_agendo(), false)) then
    raise exception 'sessao_de_outro_profissional' using errcode = '42501';
  end if;
  if v_ag.status <> 'concluido' or v_ag.paciente_id is null then raise exception 'sessao_nao_concluida' using errcode = '22023'; end if;
  if p_modo is null or p_modo not in ('avulsa', 'pacote', 'convenio', 'sem_cobranca') then raise exception 'modo_invalido' using errcode = '22023'; end if;

  if p_modo in ('avulsa', 'pacote') then
    if p_valor is null or p_valor <= 0 or p_valor > 1000000 then raise exception 'valor_invalido' using errcode = '22023'; end if;
    if p_forma is null or p_forma not in ('pix', 'cartao', 'dinheiro') then raise exception 'forma_invalida' using errcode = '22023'; end if;
  end if;
  if p_modo = 'avulsa' and p_valor > 100000 then raise exception 'valor_invalido' using errcode = '22023'; end if;
  if p_modo = 'pacote' and (p_sessoes is null or p_sessoes < 1 or p_sessoes > 200) then raise exception 'sessoes_invalidas' using errcode = '22023'; end if;
  if p_modo = 'sem_cobranca' and coalesce(p_detalhe, '') not in ('avaliacao_gratuita', 'cortesia', 'reposicao') then
    raise exception 'motivo_invalido' using errcode = '22023';
  end if;
  if public._sessao_coberta_por(v_ag.id) is not null then raise exception 'ja_registrada' using errcode = 'P0001'; end if;

  perform set_config('app.cobranca_registrada', 'sim', true);

  select c.id into v_ctrl from public.controle_sessoes c where c.agendamento_id = v_ag.id order by c.created_at limit 1;
  if v_ctrl is null then
    insert into public.controle_sessoes (paciente_id, agendamento_id, terapeuta_id, data_sessao, status, valor_cobrado)
      values (v_ag.paciente_id, v_ag.id, v_ag.terapeuta_id, v_ag.data_inicio, 'realizada', 0)
      returning id into v_ctrl;
  end if;

  if p_modo = 'avulsa' then
    update public.controle_sessoes
       set valor_cobrado = round(p_valor, 2), forma_pagamento = p_forma, status_pagamento = 'pago',
           forma_recebimento = p_forma, observacao_pagamento = null, updated_at = now()
     where id = v_ctrl;
    if p_salvar_padrao and v_ag.terapeuta_id = auth.uid() then
      insert into public.precos_atendimento (terapeuta_id, valor_sessao) values (auth.uid(), round(p_valor, 2))
        on conflict (terapeuta_id) do update set valor_sessao = excluded.valor_sessao, updated_at = now();
    end if;

  elsif p_modo = 'pacote' then
    if exists (
      select 1 from public.pacotes_sessoes ps
       where ps.paciente_id = v_ag.paciente_id and ps.terapeuta_id = v_ag.terapeuta_id and ps.status = 'ativo'
         and coalesce(ps.sessoes_utilizadas, 0) < ps.total_sessoes
    ) then
      raise exception 'ja_tem_pacote_ativo' using errcode = 'P0001';
    end if;
    select nullif(btrim(coalesce(p.nome, '') || ' ' || coalesce(p.sobrenome, '')), '') into v_cliente
      from public.pacientes p where p.id = v_ag.paciente_id;
    -- Esta sessão já conta como a primeira do pacote.
    insert into public.pacotes_sessoes (paciente_id, terapeuta_id, nome, total_sessoes, sessoes_utilizadas, valor_total, status, data_inicio, data_fim)
      values (v_ag.paciente_id, v_ag.terapeuta_id, 'Pacote de ' || p_sessoes || ' sessões', p_sessoes, 1, round(p_valor, 2), 'ativo',
              (now() at time zone 'America/Sao_Paulo')::date, ((now() at time zone 'America/Sao_Paulo')::date + interval '6 months')::date)
      returning id into v_pacote;
    insert into public.vendas (terapeuta_id, paciente_id, cliente_nome, servico, quantidade, valor_unitario, valor_total,
                               forma_pagamento, status, pacote_id, agendamento_id)
      values (v_ag.terapeuta_id, v_ag.paciente_id, v_cliente, 'Pacote de ' || p_sessoes || ' sessões', 1, round(p_valor, 2), round(p_valor, 2),
              p_forma, 'confirmado', v_pacote, v_ag.id)
      returning id into v_venda;
    if p_salvar_padrao and v_ag.terapeuta_id = auth.uid() then
      insert into public.precos_atendimento (terapeuta_id, pacote_sessoes, valor_pacote) values (auth.uid(), p_sessoes, round(p_valor, 2))
        on conflict (terapeuta_id) do update set pacote_sessoes = excluded.pacote_sessoes, valor_pacote = excluded.valor_pacote, updated_at = now();
    end if;

  elsif p_modo = 'convenio' then
    update public.controle_sessoes
       set tipo_cliente = 'convenio', plano_nome = nullif(left(btrim(coalesce(p_detalhe, '')), 80), ''), updated_at = now()
     where id = v_ctrl;

  else
    v_motivo := case p_detalhe
      when 'avaliacao_gratuita' then 'Sem cobrança: avaliação gratuita'
      when 'cortesia' then 'Sem cobrança: cortesia'
      else 'Sem cobrança: reposição de falta' end;
    update public.controle_sessoes
       set status_pagamento = 'isento', observacao_pagamento = v_motivo, updated_at = now()
     where id = v_ctrl;
  end if;

  perform set_config('app.cobranca_registrada', '', true);
  return jsonb_build_object('estado', 'registrada', 'modo', p_modo, 'pacote_id', v_pacote, 'venda_id', v_venda);
end;
$$;
revoke all on function public.registrar_cobranca_sessao(uuid, text, numeric, text, text, int, boolean) from public, anon;
grant execute on function public.registrar_cobranca_sessao(uuid, text, numeric, text, text, int, boolean) to authenticated;

-- ──────────────────────────────────────────────────────────────
-- 5) "Já vi" dos avisos de pacote (7 dias, só para quem marcou)
-- ──────────────────────────────────────────────────────────────
create table if not exists public.avisos_pacote_dispensados (
  usuario_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tipo text not null check (tipo in ('pacote', 'sessao')),
  alvo uuid not null,
  expira_em timestamptz not null default (now() + interval '7 days'),
  primary key (usuario_id, tipo, alvo)
);
alter table public.avisos_pacote_dispensados enable row level security;
revoke all on public.avisos_pacote_dispensados from anon, authenticated;

create or replace function public.dispensar_aviso_pacote(p_tipo text, p_alvo uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clinica uuid := public.clinica_que_agendo();
  v_ok boolean;
begin
  if auth.uid() is null then raise exception 'sem_login' using errcode = '42501'; end if;
  if p_tipo = 'pacote' then
    select exists (
      select 1 from public.pacotes_sessoes ps join public.pacientes p on p.id = ps.paciente_id
       where ps.id = p_alvo and (ps.terapeuta_id = auth.uid() or (v_clinica is not null and p.clinica_id = v_clinica))
    ) into v_ok;
  elsif p_tipo = 'sessao' then
    select exists (
      select 1 from public.agendamentos a
       where a.id = p_alvo and (a.terapeuta_id = auth.uid() or (v_clinica is not null and a.clinica_id = v_clinica))
    ) into v_ok;
  else
    raise exception 'tipo_invalido' using errcode = '22023';
  end if;
  if not coalesce(v_ok, false) then raise exception 'aviso_de_outro_profissional' using errcode = '42501'; end if;

  insert into public.avisos_pacote_dispensados (usuario_id, tipo, alvo, expira_em)
    values (auth.uid(), p_tipo, p_alvo, now() + interval '7 days')
  on conflict (usuario_id, tipo, alvo) do update set expira_em = excluded.expira_em;
end;
$$;
revoke all on function public.dispensar_aviso_pacote(text, uuid) from public, anon;
grant execute on function public.dispensar_aviso_pacote(text, uuid) to authenticated;

-- ──────────────────────────────────────────────────────────────
-- 6) "Pacotes e cobranças" (tela Hoje)
-- ──────────────────────────────────────────────────────────────
-- acabando: pacote ativo com 1 ou 2 sessões a usar; vencido: passou da validade e ainda sobram sessões;
-- sem_cobranca: ver o cabeçalho. Profissional: os próprios clientes. Administrador e recepção: a clínica toda.
create or replace function public.pacotes_e_cobrancas()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clinica uuid := public.clinica_que_agendo();
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_itens jsonb;
begin
  if v_uid is null then raise exception 'sem_login' using errcode = '42501'; end if;

  with pac as (
    select ps.id as alvo, 'pacote'::text as alvo_tipo,
           case when ps.data_fim is not null and ps.data_fim < v_hoje then 'vencido' else 'acabando' end as tipo,
           ps.paciente_id, ps.terapeuta_id, ps.nome as pacote_nome, ps.total_sessoes as total,
           greatest(ps.total_sessoes - coalesce(ps.sessoes_utilizadas, 0), 0) as restantes,
           ps.data_fim as valido_ate, null::uuid as agendamento_id, null::timestamptz as sessao_em, null::text as tipo_atendimento
      from public.pacotes_sessoes ps
      join public.pacientes p on p.id = ps.paciente_id
     where ps.status = 'ativo'
       and p.ativo is not false and p.vinculo_encerrado_em is null
       and (ps.terapeuta_id = v_uid or (v_clinica is not null and p.clinica_id = v_clinica))
       and greatest(ps.total_sessoes - coalesce(ps.sessoes_utilizadas, 0), 0) > 0
       and ((ps.data_fim is not null and ps.data_fim < v_hoje)
            or greatest(ps.total_sessoes - coalesce(ps.sessoes_utilizadas, 0), 0) <= 2)
  ),
  sem as (
    select s.agendamento_id as alvo, 'sessao'::text as alvo_tipo, 'sem_cobranca'::text as tipo,
           s.paciente_id, s.terapeuta_id, null::text as pacote_nome, null::int as total, null::int as restantes,
           null::date as valido_ate, s.agendamento_id, s.data_inicio as sessao_em, s.tipo_atendimento
      from public._sessoes_sem_cobranca() s
     where s.terapeuta_id = v_uid or (v_clinica is not null and s.clinica_id = v_clinica)
  ),
  todos as (select * from pac union all select * from sem),
  ordenados as (
    select row_number() over (
             order by case t.tipo when 'acabando' then 0 when 'vencido' then 1 else 2 end,
                      t.restantes nulls last, t.sessao_em, p.nome) as ord,
           t.tipo, t.paciente_id, p.nome, p.sobrenome, p.telefone,
           t.terapeuta_id as profissional_id,
           nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), '') as profissional_nome,
           t.alvo, t.pacote_nome, t.restantes, t.total, t.valido_ate, t.agendamento_id, t.sessao_em, t.tipo_atendimento,
           (select max((a.data_inicio at time zone 'America/Sao_Paulo')::date) from public.agendamentos a
             where a.paciente_id = t.paciente_id and a.status = 'concluido' and a.data_inicio < now()) as ultima_sessao,
           (select min(a.data_inicio) from public.agendamentos a
             where a.paciente_id = t.paciente_id and a.status in ('confirmado', 'pendente') and a.data_inicio > now()) as proxima_sessao,
           (select max(n.created_at) from public.notificacoes n
             where n.tipo = 'renovacao_pacote' and n.terapeuta_id = t.terapeuta_id
               and n.metadata ->> 'paciente_id' = t.paciente_id::text and n.created_at > now() - interval '14 days') as pediu_renovacao_em
      from todos t
      join public.pacientes p on p.id = t.paciente_id
      left join public.profiles pr on pr.user_id = t.terapeuta_id
     where not exists (
       select 1 from public.avisos_pacote_dispensados d
        where d.usuario_id = v_uid and d.tipo = t.alvo_tipo and d.alvo = t.alvo and d.expira_em > now())
  )
  select coalesce(jsonb_agg(to_jsonb(o) - 'ord' order by o.ord), '[]'::jsonb)
    into v_itens
    from (select * from ordenados order by ord limit 200) o;

  return jsonb_build_object('clinica_toda', v_clinica is not null, 'itens', v_itens);
end;
$$;
revoke all on function public.pacotes_e_cobrancas() from public, anon;
grant execute on function public.pacotes_e_cobrancas() to authenticated;

-- ──────────────────────────────────────────────────────────────
-- 7) App do cliente: saldo do pacote e pedido de renovação
-- ──────────────────────────────────────────────────────────────
create or replace function public.meu_pacote(p_paciente_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  if auth.uid() is null
     or not exists (select 1 from public.pacientes p where p.id = p_paciente_id and p.user_id = auth.uid()) then
    raise exception 'Este pacote não é seu.' using errcode = '42501';
  end if;
  select jsonb_build_object(
           'id', ps.id, 'total', ps.total_sessoes,
           'restantes', greatest(ps.total_sessoes - coalesce(ps.sessoes_utilizadas, 0), 0),
           'valido_ate', ps.data_fim,
           'vencido', ps.data_fim is not null and ps.data_fim < (now() at time zone 'America/Sao_Paulo')::date,
           'profissional', nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), ''))
    into v
    from public.pacotes_sessoes ps
    left join public.profiles pr on pr.user_id = ps.terapeuta_id
   where ps.paciente_id = p_paciente_id and ps.status = 'ativo'
   order by (ps.total_sessoes - coalesce(ps.sessoes_utilizadas, 0) > 0) desc, ps.created_at desc
   limit 1;
  return v;
end;
$$;
revoke all on function public.meu_pacote(uuid) from public, anon;
grant execute on function public.meu_pacote(uuid) to authenticated;

-- "Quero renovar": só avisa o profissional (notificação). Um aviso por cliente a cada 7 dias.
create or replace function public.pedir_renovacao_pacote(p_paciente_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pac record;
  v_nome text;
begin
  if auth.uid() is null
     or not exists (select 1 from public.pacientes p where p.id = p_paciente_id and p.user_id = auth.uid()) then
    raise exception 'Este pacote não é seu.' using errcode = '42501';
  end if;
  select ps.id, ps.terapeuta_id into v_pac
    from public.pacotes_sessoes ps
   where ps.paciente_id = p_paciente_id and ps.status = 'ativo'
   order by (ps.total_sessoes - coalesce(ps.sessoes_utilizadas, 0) > 0) desc, ps.created_at desc
   limit 1;
  if v_pac.id is null then raise exception 'sem_pacote' using errcode = 'P0001'; end if;

  if exists (
    select 1 from public.notificacoes n
     where n.tipo = 'renovacao_pacote' and n.terapeuta_id = v_pac.terapeuta_id
       and n.metadata ->> 'paciente_id' = p_paciente_id::text and n.created_at > now() - interval '7 days'
  ) then
    return jsonb_build_object('avisado', false, 'motivo', 'ja_avisou');
  end if;

  select nullif(btrim(coalesce(p.nome, '') || ' ' || coalesce(p.sobrenome, '')), '') into v_nome
    from public.pacientes p where p.id = p_paciente_id;
  insert into public.notificacoes (terapeuta_id, tipo, titulo, descricao, rota, metadata)
    values (v_pac.terapeuta_id, 'renovacao_pacote', 'Pediu renovação do pacote',
            coalesce(v_nome, 'Um cliente') || ' quer renovar o pacote de sessões.',
            '/pacientes/' || p_paciente_id::text,
            jsonb_build_object('paciente_id', p_paciente_id, 'pacote_id', v_pac.id));
  return jsonb_build_object('avisado', true);
end;
$$;
revoke all on function public.pedir_renovacao_pacote(uuid) from public, anon;
grant execute on function public.pedir_renovacao_pacote(uuid) to authenticated;

-- ──────────────────────────────────────────────────────────────
-- 8) "Atendidos sem venda" (administrador) também reconhece a cobrança registrada na sessão
-- ──────────────────────────────────────────────────────────────
create or replace function public.clinica_atendidos_sem_venda(p_inicio timestamptz, p_fim timestamptz)
returns table (
  agendamento_id uuid, data_inicio timestamptz, status text, terapeuta_id uuid, profissional_nome text,
  paciente_id uuid, cliente_nome text, tipo_atendimento text
)
language plpgsql stable security definer set search_path = public as $$
declare v_clinica uuid := public.clinica_que_administro();
begin
  if auth.uid() is null or v_clinica is null then raise exception 'so_o_administrador' using errcode = '42501'; end if;
  if p_fim <= p_inicio or p_fim - p_inicio > interval '93 days' then raise exception 'periodo_invalido' using errcode = '22023'; end if;
  return query
    select a.id, a.data_inicio, a.status, a.terapeuta_id,
           nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), ''),
           a.paciente_id,
           coalesce(nullif(btrim(coalesce(p.nome, '') || ' ' || coalesce(p.sobrenome, '')), ''), a.titulo),
           a.tipo_atendimento
      from public.agendamentos a
      left join public.pacientes p on p.id = a.paciente_id
      left join public.profiles pr on pr.user_id = a.terapeuta_id
     where a.clinica_id = v_clinica
       and a.data_inicio >= p_inicio and a.data_inicio < p_fim
       and (a.status = 'concluido' or (a.status = 'confirmado' and a.data_fim < now()))
       and coalesce(a.tipo_atendimento, '') <> 'bloqueio'
       and not exists (select 1 from public.vendas v where v.agendamento_id = a.id and v.status <> 'cancelado')
       and not (a.paciente_id is not null and exists (
             select 1 from public.vendas v
              where v.paciente_id = a.paciente_id and v.terapeuta_id = a.terapeuta_id and v.status <> 'cancelado'
                and (v.data_venda at time zone 'America/Sao_Paulo')::date = (a.data_inicio at time zone 'America/Sao_Paulo')::date))
       and not (a.paciente_id is not null and exists (
             select 1 from public.pacotes_sessoes ps
              where ps.paciente_id = a.paciente_id and ps.terapeuta_id = a.terapeuta_id
                and (ps.status = 'ativo' or ps.updated_at >= a.data_inicio)))
       and not exists (
             select 1 from public.controle_sessoes c
              where c.agendamento_id = a.id
                and (coalesce(c.valor_cobrado, 0) > 0 or c.status_pagamento in ('pago', 'isento') or c.tipo_cliente = 'convenio'))
     order by a.data_inicio desc;
end; $$;
