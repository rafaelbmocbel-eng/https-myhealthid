-- Caixa do dia com as sessões cobradas na hora (pedido do Rafael; desenho aprovado em 28/12/2026).
--
-- Por quê: "Como foi a cobrança?" → "Sessão avulsa" grava o valor só na sessão (controle_sessoes) e não cria venda. O Caixa do
-- dia e a Agenda da clínica só liam vendas: o dinheiro entrava e não aparecia no caixa, e o atendimento já cobrado continuava
-- com "Sem venda" e o botão "Receber", que convida a cobrar duas vezes.
--
-- O que muda:
--   * O valor continua num lugar só (a sessão). Nada é copiado para vendas; o caixa apenas lê as duas fontes.
--   * Passa a ser guardado quem registrou cada cobrança de sessão (sessoes_cobranca_registro, escrita só por
--     registrar_cobranca_sessao). As cobranças antigas não têm essa informação: só o administrador as vê no caixa.
--   * caixa_sessoes_do_dia(): as sessões pagas hoje (pelo dia em que o dinheiro entrou, horário de Brasília), sem convênio
--     (o convênio chega depois, em lote, e é acertado em Financeiro). Administrador: a clínica toda. Recepção: só as que
--     ela registrou, como já é com as vendas. Profissional da clínica não usa o caixa.
--   * clinica_agenda: o valor pago na sessão entra em venda_total ("Pago R$ …") e some o convite para cobrar de novo.
--   * vendas_travas: venda ligada a um atendimento que já foi pago na sessão é recusada (atendimento_ja_cobrado). Sessão
--     "sem cobrança", de convênio ou ainda a receber não trava nada: não há dinheiro que entraria em dobro.
--   * notas_das_vendas aceita também o id de uma sessão paga (a etiqueta da nota na linha da sessão, no caixa).
--
-- Reverter:
--   drop function public.caixa_sessoes_do_dia();
--   drop table public.sessoes_cobranca_registro;
--   (e volte registrar_cobranca_sessao para 20261224120000, vendas_travas para 20261214100000, clinica_agenda para
--    20261214120000 e notas_das_vendas para 20261227190000; depois drop function public._sessao_no_caixa(public.controle_sessoes))

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) Quem registrou cada cobrança de sessão
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.sessoes_cobranca_registro (
  sessao_id uuid primary key references public.controle_sessoes (id) on delete cascade,
  registrado_por uuid references auth.users (id) on delete set null,
  registrado_em timestamptz not null default now()
);
alter table public.sessoes_cobranca_registro enable row level security;
-- Sem políticas: ninguém lê ou grava pela API; só as funções abaixo (o profissional não pode "se registrar" como outra pessoa).
revoke all on public.sessoes_cobranca_registro from anon, authenticated;

create index if not exists ix_controle_sessoes_recebido_clinica
  on public.controle_sessoes (clinica_id, data_recebimento)
  where status_pagamento = 'pago' and clinica_id is not null;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) "Sessão paga na hora": dinheiro que entrou pela sessão (pago, com valor), sem convênio. Uma definição só.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public._sessao_no_caixa(c public.controle_sessoes)
returns boolean
language sql immutable set search_path = public as $$
  select coalesce(
    c.status_pagamento = 'pago'
    and coalesce(c.valor_cobrado, 0) > 0
    and c.tipo_cliente is distinct from 'convenio'
    and coalesce(nullif(btrim(c.forma_recebimento), ''), nullif(btrim(c.forma_pagamento), ''), '') <> 'convenio',
    false)
$$;
revoke all on function public._sessao_no_caixa(public.controle_sessoes) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) A cobrança da sessão guarda quem registrou
-- ─────────────────────────────────────────────────────────────────────────────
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
    insert into public.sessoes_cobranca_registro (sessao_id, registrado_por)
      values (v_ctrl, auth.uid())
    on conflict (sessao_id) do update set registrado_por = excluded.registrado_por, registrado_em = now();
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

-- ─────────────────────────────────────────────────────────────────────────────
-- 4) A venda de um atendimento já pago na sessão é recusada (o gatilho já existe; só ganha uma checagem na criação)
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.vendas_travas()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_admin boolean;
begin
  if tg_op = 'INSERT' then
    new.registrado_por := auth.uid();
    new.cancelada_em := null; new.cancelada_por := null;
    if new.status = 'cancelado' then raise exception 'venda_nasce_cancelada' using errcode = 'P0001'; end if;
    if new.agendamento_id is not null and not exists (
      select 1 from public.agendamentos a
       where a.id = new.agendamento_id and a.terapeuta_id = new.terapeuta_id
    ) then
      raise exception 'agendamento_de_outro_profissional' using errcode = 'P0001';
    end if;
    if new.agendamento_id is not null and exists (
      select 1 from public.controle_sessoes c
       where c.agendamento_id = new.agendamento_id and public._sessao_no_caixa(c)
    ) then
      raise exception 'atendimento_ja_cobrado' using errcode = 'P0001';
    end if;
    return new;
  end if;

  -- UPDATE
  new.numero := old.numero;
  new.registrado_por := old.registrado_por;
  if old.clinica_id is null then return new; end if;  -- quem atende sozinho: sem travas novas

  v_admin := old.clinica_id = public.clinica_que_administro();

  if old.status = 'cancelado' then
    if (to_jsonb(new) - 'updated_at') is distinct from (to_jsonb(old) - 'updated_at') then
      raise exception 'venda_cancelada_nao_muda' using errcode = 'P0001';
    end if;
    return new;
  end if;

  if new.status = 'cancelado' then
    if length(btrim(coalesce(new.motivo_cancelamento, ''))) < 5 then
      raise exception 'cancelar_exige_motivo' using errcode = 'P0001';
    end if;
    new.cancelada_em := now();
    new.cancelada_por := auth.uid();
  else
    new.cancelada_em := old.cancelada_em;
    new.cancelada_por := old.cancelada_por;
    new.motivo_cancelamento := old.motivo_cancelamento;
  end if;

  if old.status = 'confirmado' and not v_admin and (
       new.valor_total is distinct from old.valor_total
    or new.valor_unitario is distinct from old.valor_unitario
    or new.quantidade is distinct from old.quantidade
    or new.forma_pagamento is distinct from old.forma_pagamento
    or new.servico is distinct from old.servico
    or new.paciente_id is distinct from old.paciente_id
    or new.terapeuta_id is distinct from old.terapeuta_id
    or new.data_venda is distinct from old.data_venda
    or (new.status = 'pendente')
  ) then
    raise exception 'venda_confirmada_nao_muda' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.vendas_travas() from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5) As sessões pagas hoje, para o Caixa do dia
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.caixa_sessoes_do_dia()
returns table (
  sessao_id uuid, agendamento_id uuid, paciente_id uuid, cliente_nome text,
  terapeuta_id uuid, profissional_nome text,
  valor numeric, forma text, recebido_em timestamptz, data_sessao timestamptz
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_clinica uuid := public.clinica_que_agendo();
  v_admin boolean := public.clinica_que_administro() is not null;
  v_ini timestamptz := public.inicio_do_dia_brasilia();
  v_fim timestamptz := (date_trunc('day', now() at time zone 'America/Sao_Paulo') + interval '1 day') at time zone 'America/Sao_Paulo';
begin
  if auth.uid() is null or v_clinica is null then raise exception 'so_administrador_ou_recepcao' using errcode = '42501'; end if;
  return query
    select c.id, c.agendamento_id, c.paciente_id,
           nullif(btrim(coalesce(p.nome, '') || ' ' || coalesce(p.sobrenome, '')), ''),
           c.terapeuta_id,
           nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), ''),
           c.valor_cobrado,
           coalesce(nullif(btrim(c.forma_recebimento), ''), nullif(btrim(c.forma_pagamento), ''), 'nao_informada'),
           c.data_recebimento,
           c.data_sessao
      from public.controle_sessoes c
      left join public.pacientes p on p.id = c.paciente_id
      left join public.profiles pr on pr.user_id = c.terapeuta_id
      left join public.sessoes_cobranca_registro r on r.sessao_id = c.id
     where c.clinica_id = v_clinica
       and public._sessao_no_caixa(c)
       and c.data_recebimento >= v_ini and c.data_recebimento < v_fim
       and (v_admin or r.registrado_por = auth.uid())
     order by c.data_recebimento desc, c.id
     limit 500;
end; $$;
revoke all on function public.caixa_sessoes_do_dia() from public, anon;
grant execute on function public.caixa_sessoes_do_dia() to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 6) Agenda da clínica: o valor pago na sessão aparece como pago
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.clinica_agenda(p_inicio timestamptz, p_fim timestamptz)
returns table (
  id uuid, terapeuta_id uuid, profissional_nome text, paciente_id uuid, cliente_nome text, cliente_telefone text,
  titulo text, data_inicio timestamptz, data_fim timestamptz, status text, tipo_atendimento text, observacoes text,
  local_id uuid, venda_total numeric, venda_pendente boolean, tem_pacote boolean,
  confirmacao_enviada_em timestamptz, confirmado_pelo_paciente_em timestamptz
)
language plpgsql stable security definer set search_path = public as $$
declare v_clinica uuid := public.clinica_que_agendo();
begin
  if auth.uid() is null or v_clinica is null then raise exception 'so_administrador_ou_recepcao' using errcode = '42501'; end if;
  if p_fim <= p_inicio or p_fim - p_inicio > interval '62 days' then raise exception 'periodo_invalido' using errcode = '22023'; end if;
  return query
    select a.id, a.terapeuta_id,
           nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), ''),
           a.paciente_id,
           nullif(btrim(coalesce(p.nome, '') || ' ' || coalesce(p.sobrenome, '')), ''),
           p.telefone,
           a.titulo, a.data_inicio, a.data_fim, a.status, a.tipo_atendimento, a.observacoes, a.local_id,
           v.total, v.pendente,
           exists (select 1 from public.pacotes_sessoes ps
                    where ps.paciente_id = a.paciente_id and ps.terapeuta_id = a.terapeuta_id and ps.status = 'ativo'),
           a.confirmacao_enviada_em, a.confirmado_pelo_paciente_em
      from public.agendamentos a
      left join public.pacientes p on p.id = a.paciente_id
      left join public.profiles pr on pr.user_id = a.terapeuta_id
      left join lateral (
        select sum(x.valor) as total, bool_or(x.pendente) as pendente
          from (
            select vv.valor_total as valor, (vv.status = 'pendente') as pendente
              from public.vendas vv
             where vv.agendamento_id = a.id and vv.status <> 'cancelado'
            union all
            select cs.valor_cobrado, false
              from public.controle_sessoes cs
             where cs.agendamento_id = a.id and public._sessao_no_caixa(cs)
          ) x
      ) v on true
     where a.clinica_id = v_clinica
       and a.data_inicio < p_fim and a.data_fim > p_inicio
     order by a.data_inicio, a.id;
end; $$;
revoke all on function public.clinica_agenda(timestamptz, timestamptz) from public, anon;
grant execute on function public.clinica_agenda(timestamptz, timestamptz) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 7) Etiqueta da nota: o id pode ser de uma venda ou de uma sessão paga (a primeira coluna devolve o id recebido)
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.notas_das_vendas(p_ids uuid[])
returns table (venda_id uuid, situacao text, numero_nota text, data_emissao date, motivo text)
language plpgsql stable security definer set search_path = public as $$
declare v_dono uuid := public.dono_do_cadastro_fiscal();
begin
  if v_dono is null or coalesce(cardinality(p_ids), 0) = 0 then return; end if;
  if cardinality(p_ids) > 500 then raise exception 'lista_grande_demais' using errcode = '22023'; end if;
  return query
    select n.venda_id, n.situacao, n.numero_nota, n.data_emissao, n.motivo
      from public.vendas_nota n
      join public.vendas v on v.id = n.venda_id
     where n.venda_id = any (p_ids)
       and public.emissor_da_venda(v.terapeuta_id, v.clinica_id) = v_dono
    union all
    select n.sessao_id, n.situacao, n.numero_nota, n.data_emissao, n.motivo
      from public.vendas_nota n
      join public.controle_sessoes c on c.id = n.sessao_id
     where n.sessao_id = any (p_ids)
       and public.emissor_da_venda(c.terapeuta_id, c.clinica_id) = v_dono;
end; $$;
revoke all on function public.notas_das_vendas(uuid[]) from public, anon;
grant execute on function public.notas_das_vendas(uuid[]) to authenticated;
