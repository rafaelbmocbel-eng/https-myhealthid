-- Notas fiscais do mês: as sessões avulsas pagas também entram no controle.
--
-- Por quê: "Como foi a cobrança?" → "Sessão avulsa" grava o valor só na sessão (controle_sessoes) e não cria venda; o
-- recebimento marcado em Financeiro → A receber também é da sessão. A primeira versão do controle só lia vendas, então
-- essas cobranças nunca apareceriam em "Notas fiscais do mês" nem na planilha da contabilidade.
--
-- O que muda:
--   * Entra no controle a sessão com status_pagamento = 'pago' e valor_cobrado > 0 (o mesmo teste de "sessão paga" do resto
--     do app), no mês de data_recebimento no horário de Brasília (sem ela, a data da sessão). O dinheiro continua num lugar
--     só: nada é copiado para vendas e o Financeiro segue somando a sessão.
--   * A anotação da nota (vendas_nota) passa a apontar para a venda OU para a sessão: venda_id e sessao_id, exatamente um
--     dos dois. Apagar a sessão (desmarcar o atendimento, excluir o cliente) leva a anotação junto (on delete cascade);
--     a venda continua protegida (restrict).
--   * Na lista, o id da cobrança segue na chave "venda_id" (a tela e as funções de anotar usam esse id) e o campo novo
--     "origem" diz se é 'venda' ou 'sessao'. A sessão não tem número de venda.
--   * "A receber" também conta a sessão realizada com valor e pagamento pendente (a regra de Financeiro → A receber).
--   * O lembrete da tela Hoje conta as duas origens.
--   * Pagamentos lançados à mão em pagamentos_paciente não entram: não ligam a nenhuma cobrança e contariam em dobro.
--   * Sessão paga por convênio (lote conferido em Financeiro) entra como "Sessão (convênio)": a nota costuma ser do convênio,
--     então quem decide é o administrador com a contabilidade (a opção "Já coberta por outra nota" resolve a linha).

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) A anotação passa a apontar para a venda ou para a sessão
-- ─────────────────────────────────────────────────────────────────────────────
do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'vendas_nota' and column_name = 'sessao_id'
  ) then
    alter table public.vendas_nota drop constraint vendas_nota_pkey;
    alter table public.vendas_nota add column id uuid not null default gen_random_uuid();
    alter table public.vendas_nota add constraint vendas_nota_pkey primary key (id);
    alter table public.vendas_nota alter column venda_id drop not null;
    alter table public.vendas_nota add column sessao_id uuid references public.controle_sessoes (id) on delete cascade;
    alter table public.vendas_nota add constraint vendas_nota_venda_unica unique (venda_id);
    alter table public.vendas_nota add constraint vendas_nota_sessao_unica unique (sessao_id);
    alter table public.vendas_nota add constraint vendas_nota_de_uma_cobranca check (num_nonnulls(venda_id, sessao_id) = 1);
  end if;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) Peças internas (ninguém as chama pela API)
-- ─────────────────────────────────────────────────────────────────────────────
-- Cobranças pagas do mês (p_mes = primeiro dia) de quem emite a nota (p_dono): vendas confirmadas e sessões pagas, da mais
-- antiga para a mais nova (no mesmo dia, venda pelo número e depois as sessões pela hora do recebimento).
-- O CPF só vem quando p_com_cpf é verdadeiro; quem chama com isso decide registrar o download.
create or replace function public._notas_itens(
  p_dono uuid, p_mes date, p_profissional uuid, p_somente_faltando boolean, p_com_cpf boolean
) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x.item order by x.dia, x.numero nulls last, x.instante, x.id), '[]'::jsonb)
    from (
      select (v.data_venda at time zone 'America/Sao_Paulo')::date as dia,
             v.numero as numero,
             v.data_venda as instante,
             v.id as id,
             jsonb_strip_nulls(jsonb_build_object(
               'venda_id', v.id,
               'origem', 'venda',
               'numero', v.numero,
               'data', to_char(v.data_venda at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'),
               'cliente', coalesce(nullif(btrim(v.cliente_nome), ''),
                                   nullif(btrim(coalesce(p.nome, '') || ' ' || coalesce(p.sobrenome, '')), '')),
               'servico', v.servico,
               'valor', v.valor_total,
               'forma', v.forma_pagamento,
               'profissional_id', v.terapeuta_id,
               'profissional', coalesce(nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), ''), 'Profissional'),
               'situacao', coalesce(n.situacao, 'falta'),
               'numero_nota', n.numero_nota,
               'data_emissao', n.data_emissao,
               'motivo', n.motivo,
               'observacao', n.observacao,
               'cpf', case when p_com_cpf then nullif(btrim(p.cpf), '') end
             )) as item
        from public.vendas v
        left join public.vendas_nota n on n.venda_id = v.id
        left join public.pacientes p on p.id = v.paciente_id
        left join public.profiles pr on pr.user_id = v.terapeuta_id
       where v.status = 'confirmado'
         and v.valor_total > 0
         and v.data_venda >= (p_mes::timestamp at time zone 'America/Sao_Paulo')
         and v.data_venda < ((p_mes + interval '1 month')::timestamp at time zone 'America/Sao_Paulo')
         and public.emissor_da_venda(v.terapeuta_id, v.clinica_id) = p_dono
         and (p_profissional is null or v.terapeuta_id = p_profissional)
         and (not p_somente_faltando or n.id is null)
      union all
      select (s.quando at time zone 'America/Sao_Paulo')::date,
             null,
             s.quando,
             s.id,
             jsonb_strip_nulls(jsonb_build_object(
               'venda_id', s.id,
               'origem', 'sessao',
               'data', to_char(s.quando at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'),
               'cliente', nullif(btrim(coalesce(p.nome, '') || ' ' || coalesce(p.sobrenome, '')), ''),
               'servico', case when s.forma = 'convenio' then 'Sessão (convênio)' else 'Sessão avulsa' end,
               'valor', s.valor_cobrado,
               'forma', s.forma,
               'profissional_id', s.terapeuta_id,
               'profissional', coalesce(nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), ''), 'Profissional'),
               'situacao', coalesce(n.situacao, 'falta'),
               'numero_nota', n.numero_nota,
               'data_emissao', n.data_emissao,
               'motivo', n.motivo,
               'observacao', n.observacao,
               'cpf', case when p_com_cpf then nullif(btrim(p.cpf), '') end
             ))
        from (
          select c.id, c.terapeuta_id, c.clinica_id, c.paciente_id, c.valor_cobrado,
                 coalesce(c.data_recebimento, c.data_sessao) as quando,
                 coalesce(nullif(btrim(c.forma_recebimento), ''), nullif(btrim(c.forma_pagamento), ''), 'nao_informada') as forma
            from public.controle_sessoes c
           where c.status_pagamento = 'pago' and coalesce(c.valor_cobrado, 0) > 0
        ) s
        left join public.vendas_nota n on n.sessao_id = s.id
        left join public.pacientes p on p.id = s.paciente_id
        left join public.profiles pr on pr.user_id = s.terapeuta_id
       where s.quando >= (p_mes::timestamp at time zone 'America/Sao_Paulo')
         and s.quando < ((p_mes + interval '1 month')::timestamp at time zone 'America/Sao_Paulo')
         and public.emissor_da_venda(s.terapeuta_id, s.clinica_id) = p_dono
         and (p_profissional is null or s.terapeuta_id = p_profissional)
         and (not p_somente_faltando or n.id is null)
    ) x
$$;
revoke all on function public._notas_itens(uuid, date, uuid, boolean, boolean) from public, anon, authenticated;

-- A cobrança (venda ou sessão) tem de ser de quem emite a nota. Devolve 'venda' ou 'sessao'. A mensagem é a mesma para
-- cobrança que não existe e para cobrança de outra pessoa. (O nome ficou "venda" para não mexer em quem já o conhece.)
drop function if exists public._nota_venda_do_emissor(uuid, uuid, boolean);
create function public._nota_venda_do_emissor(p_cobranca uuid, p_dono uuid, p_exige_paga boolean)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v_status text;
  v_paga boolean;
begin
  select v.status into v_status
    from public.vendas v
   where v.id = p_cobranca and public.emissor_da_venda(v.terapeuta_id, v.clinica_id) = p_dono;
  if found then
    if p_exige_paga and v_status <> 'confirmado' then raise exception 'venda_nao_paga' using errcode = 'P0001'; end if;
    return 'venda';
  end if;
  select (c.status_pagamento = 'pago' and coalesce(c.valor_cobrado, 0) > 0) into v_paga
    from public.controle_sessoes c
   where c.id = p_cobranca and public.emissor_da_venda(c.terapeuta_id, c.clinica_id) = p_dono;
  if not found then raise exception 'venda_nao_encontrada' using errcode = 'P0001'; end if;
  if p_exige_paga and not v_paga then raise exception 'venda_nao_paga' using errcode = 'P0001'; end if;
  return 'sessao';
end $$;
revoke all on function public._nota_venda_do_emissor(uuid, uuid, boolean) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) Telas: lista do mês, anotar, "não precisa", desfazer
-- ─────────────────────────────────────────────────────────────────────────────
-- Tudo o que a tela "Notas fiscais do mês" mostra. O CPF nunca vem por aqui.
create or replace function public.notas_do_mes(p_mes date)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_dono uuid := public.dono_do_cadastro_fiscal();
  v_ini date;
  v_a_receber_qtd int;
  v_a_receber_valor numeric;
begin
  if v_dono is null then raise exception 'so_o_administrador' using errcode = '42501'; end if;
  v_ini := public._notas_primeiro_dia(p_mes);
  select count(*)::int, coalesce(sum(r.valor), 0) into v_a_receber_qtd, v_a_receber_valor
    from (
      select v.valor_total as valor
        from public.vendas v
       where v.status = 'pendente' and v.valor_total > 0
         and v.data_venda >= (v_ini::timestamp at time zone 'America/Sao_Paulo')
         and v.data_venda < ((v_ini + interval '1 month')::timestamp at time zone 'America/Sao_Paulo')
         and public.emissor_da_venda(v.terapeuta_id, v.clinica_id) = v_dono
      union all
      select c.valor_cobrado
        from public.controle_sessoes c
       where c.status = 'realizada' and c.status_pagamento = 'pendente' and c.valor_cobrado > 0
         and c.data_sessao >= (v_ini::timestamp at time zone 'America/Sao_Paulo')
         and c.data_sessao < ((v_ini + interval '1 month')::timestamp at time zone 'America/Sao_Paulo')
         and public.emissor_da_venda(c.terapeuta_id, c.clinica_id) = v_dono
    ) r;
  return jsonb_build_object(
    'mes', v_ini,
    'clinica_toda', exists (select 1 from public.clinicas c where c.dono_user_id = v_dono),
    'itens', public._notas_itens(v_dono, v_ini, null, false, false),
    'a_receber', jsonb_build_object('qtd', v_a_receber_qtd, 'valor', v_a_receber_valor)
  );
end; $$;
revoke all on function public.notas_do_mes(date) from public, anon;
grant execute on function public.notas_do_mes(date) to authenticated;

-- "Anotar nota": guarda o número e a data que a pessoa digitou. O app não consulta nem confere a nota.
-- p_venda é o id da cobrança: de uma venda ou de uma sessão paga (o servidor descobre qual).
create or replace function public.nota_anotar(p_venda uuid, p_numero text, p_data_emissao date, p_observacao text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_dono uuid := public.dono_do_cadastro_fiscal();
  v_numero text := nullif(btrim(coalesce(p_numero, '')), '');
  v_obs text := nullif(btrim(coalesce(p_observacao, '')), '');
  v_origem text;
begin
  if v_dono is null then raise exception 'so_o_administrador' using errcode = '42501'; end if;
  if v_numero is null or char_length(v_numero) > 40 then raise exception 'numero_nota_invalido' using errcode = '22023'; end if;
  if p_data_emissao is null or p_data_emissao < date '2000-01-01'
     or p_data_emissao > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'data_nota_invalida' using errcode = '22023';
  end if;
  if v_obs is not null and char_length(v_obs) > 300 then raise exception 'observacao_longa' using errcode = '22023'; end if;
  v_origem := public._nota_venda_do_emissor(p_venda, v_dono, true);
  if v_origem = 'venda' then
    insert into public.vendas_nota (venda_id, situacao, numero_nota, data_emissao, motivo, observacao, marcado_por)
      values (p_venda, 'emitida', v_numero, p_data_emissao, null, v_obs, auth.uid())
    on conflict (venda_id) do update set
      situacao = 'emitida', numero_nota = excluded.numero_nota, data_emissao = excluded.data_emissao,
      motivo = null, observacao = excluded.observacao, marcado_por = excluded.marcado_por, marcado_em = now();
  else
    insert into public.vendas_nota (sessao_id, situacao, numero_nota, data_emissao, motivo, observacao, marcado_por)
      values (p_venda, 'emitida', v_numero, p_data_emissao, null, v_obs, auth.uid())
    on conflict (sessao_id) do update set
      situacao = 'emitida', numero_nota = excluded.numero_nota, data_emissao = excluded.data_emissao,
      motivo = null, observacao = excluded.observacao, marcado_por = excluded.marcado_por, marcado_em = now();
  end if;
end; $$;
revoke all on function public.nota_anotar(uuid, text, date, text) from public, anon;
grant execute on function public.nota_anotar(uuid, text, date, text) to authenticated;

-- "Não precisa": quem decide é a pessoa e a contabilidade; o app só guarda o motivo e quem marcou.
create or replace function public.nota_nao_precisa(p_venda uuid, p_motivo text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_dono uuid := public.dono_do_cadastro_fiscal();
  v_origem text;
begin
  if v_dono is null then raise exception 'so_o_administrador' using errcode = '42501'; end if;
  if p_motivo is null or p_motivo not in ('ja_coberta', 'combinado_contabilidade', 'valor_devolvido', 'outro') then
    raise exception 'motivo_invalido' using errcode = '22023';
  end if;
  v_origem := public._nota_venda_do_emissor(p_venda, v_dono, true);
  if v_origem = 'venda' then
    insert into public.vendas_nota (venda_id, situacao, numero_nota, data_emissao, motivo, observacao, marcado_por)
      values (p_venda, 'nao_precisa', null, null, p_motivo, null, auth.uid())
    on conflict (venda_id) do update set
      situacao = 'nao_precisa', numero_nota = null, data_emissao = null, motivo = excluded.motivo,
      observacao = null, marcado_por = excluded.marcado_por, marcado_em = now();
  else
    insert into public.vendas_nota (sessao_id, situacao, numero_nota, data_emissao, motivo, observacao, marcado_por)
      values (p_venda, 'nao_precisa', null, null, p_motivo, null, auth.uid())
    on conflict (sessao_id) do update set
      situacao = 'nao_precisa', numero_nota = null, data_emissao = null, motivo = excluded.motivo,
      observacao = null, marcado_por = excluded.marcado_por, marcado_em = now();
  end if;
end; $$;
revoke all on function public.nota_nao_precisa(uuid, text) from public, anon;
grant execute on function public.nota_nao_precisa(uuid, text) to authenticated;

-- "Desfazer" e "Editar > apagar": a cobrança volta a "Falta nota". Sem anotação, não faz nada.
create or replace function public.nota_desfazer(p_venda uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_dono uuid := public.dono_do_cadastro_fiscal();
  v_origem text;
begin
  if v_dono is null then raise exception 'so_o_administrador' using errcode = '42501'; end if;
  v_origem := public._nota_venda_do_emissor(p_venda, v_dono, false);
  if v_origem = 'venda' then
    delete from public.vendas_nota where venda_id = p_venda;
  else
    delete from public.vendas_nota where sessao_id = p_venda;
  end if;
end; $$;
revoke all on function public.nota_desfazer(uuid) from public, anon;
grant execute on function public.nota_desfazer(uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4) Lembrete na tela Hoje
-- ─────────────────────────────────────────────────────────────────────────────
-- Quantas cobranças pagas (vendas e sessões) estão sem nota neste mês e no anterior. O lembrete só começa depois que a
-- pessoa anota a primeira nota: quem ainda não usa o controle (ou não precisa de nota) não recebe cobrança nenhuma.
create or replace function public.notas_pendentes_resumo()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_dono uuid := public.dono_do_cadastro_fiscal();
  v_atual date := date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date;
  v_anterior date := (date_trunc('month', (now() at time zone 'America/Sao_Paulo')) - interval '1 month')::date;
  v_meses jsonb;
begin
  if v_dono is null then return jsonb_build_object('iniciou', false, 'meses', '[]'::jsonb); end if;
  if not exists (
    select 1 from public.vendas_nota n join public.vendas v on v.id = n.venda_id
     where public.emissor_da_venda(v.terapeuta_id, v.clinica_id) = v_dono
  ) and not exists (
    select 1 from public.vendas_nota n join public.controle_sessoes c on c.id = n.sessao_id
     where public.emissor_da_venda(c.terapeuta_id, c.clinica_id) = v_dono
  ) then
    return jsonb_build_object('iniciou', false, 'meses', '[]'::jsonb);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('mes', m.mes, 'qtd', m.qtd, 'valor', m.valor) order by m.mes), '[]'::jsonb)
    into v_meses
    from (
      select t.mes, count(*)::int as qtd, sum(t.valor) as valor
        from (
          select date_trunc('month', v.data_venda at time zone 'America/Sao_Paulo')::date as mes, v.valor_total as valor
            from public.vendas v
            left join public.vendas_nota n on n.venda_id = v.id
           where v.status = 'confirmado' and v.valor_total > 0 and n.id is null
             and v.data_venda >= (v_anterior::timestamp at time zone 'America/Sao_Paulo')
             and v.data_venda < ((v_atual + interval '1 month')::timestamp at time zone 'America/Sao_Paulo')
             and public.emissor_da_venda(v.terapeuta_id, v.clinica_id) = v_dono
          union all
          select date_trunc('month', coalesce(c.data_recebimento, c.data_sessao) at time zone 'America/Sao_Paulo')::date, c.valor_cobrado
            from public.controle_sessoes c
            left join public.vendas_nota n on n.sessao_id = c.id
           where c.status_pagamento = 'pago' and coalesce(c.valor_cobrado, 0) > 0 and n.id is null
             and coalesce(c.data_recebimento, c.data_sessao) >= (v_anterior::timestamp at time zone 'America/Sao_Paulo')
             and coalesce(c.data_recebimento, c.data_sessao) < ((v_atual + interval '1 month')::timestamp at time zone 'America/Sao_Paulo')
             and public.emissor_da_venda(c.terapeuta_id, c.clinica_id) = v_dono
        ) t
       group by t.mes
    ) m;
  return jsonb_build_object('iniciou', true, 'meses', v_meses);
end; $$;
revoke all on function public.notas_pendentes_resumo() from public, anon;
grant execute on function public.notas_pendentes_resumo() to authenticated;
