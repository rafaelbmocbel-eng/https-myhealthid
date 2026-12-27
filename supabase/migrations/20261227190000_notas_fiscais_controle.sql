-- Controle das notas fiscais do mês (pedido do Rafael).
-- O app NÃO emite nem confere a nota: guarda, por cobrança paga, o número e a data que a pessoa digitou (ou o motivo de a
-- cobrança não precisar de nota) e entrega a planilha do mês para a contabilidade.
--   * Quem usa: o administrador da clínica ou quem atende sozinho (a mesma regra do cadastro fiscal: dono_do_cadastro_fiscal()).
--     Profissional membro e Recepção não leem nem gravam nada daqui.
--   * Só entram cobranças pagas (vendas.status = 'confirmado') com valor maior que zero. O mês é o da data da venda, no horário
--     de Brasília. A venda "a receber" entra quando o pagamento for confirmado.
--   * O CPF do cliente só sai por notas_planilha(), quando a pessoa liga a opção, e cada chamada fica registrada.
--   * A tabela só é acessada por estas funções (RLS ligada, sem política e sem permissão direta).

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) Situação da nota de cada cobrança paga
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.vendas_nota (
  venda_id uuid primary key references public.vendas (id) on delete restrict,
  situacao text not null check (situacao in ('emitida', 'nao_precisa')),
  numero_nota text,
  data_emissao date,
  motivo text check (motivo in ('ja_coberta', 'combinado_contabilidade', 'valor_devolvido', 'outro')),
  observacao text,
  marcado_por uuid references auth.users (id) on delete set null,
  marcado_em timestamptz not null default now(),
  constraint vendas_nota_campos check (
    (situacao = 'emitida' and numero_nota is not null and data_emissao is not null and motivo is null)
    or (situacao = 'nao_precisa' and motivo is not null and numero_nota is null and data_emissao is null and observacao is null)
  ),
  constraint vendas_nota_tamanhos check (
    (numero_nota is null or char_length(numero_nota) between 1 and 40)
    and (observacao is null or char_length(observacao) between 1 and 300)
  )
);
alter table public.vendas_nota enable row level security;
-- Sem políticas: ninguém lê ou grava pela API; só as funções abaixo.
revoke all on public.vendas_nota from anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) Registro de quem baixou a planilha e quando (o CPF sai do app dentro dela)
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.notas_planilhas_baixadas (
  id bigint generated always as identity primary key,
  baixado_por uuid not null references auth.users (id) on delete cascade,
  mes date not null,
  profissional_id uuid,
  somente_faltando boolean not null,
  incluiu_cpf boolean not null,
  qtd_linhas int not null,
  created_at timestamptz not null default now()
);
create index if not exists ix_notas_planilhas_baixadas_pessoa on public.notas_planilhas_baixadas (baixado_por, created_at desc);
alter table public.notas_planilhas_baixadas enable row level security;
revoke all on public.notas_planilhas_baixadas from anon, authenticated;
grant select on public.notas_planilhas_baixadas to authenticated;
drop policy if exists "Le o proprio registro de planilhas baixadas" on public.notas_planilhas_baixadas;
create policy "Le o proprio registro de planilhas baixadas" on public.notas_planilhas_baixadas for select to authenticated
  using (baixado_por = auth.uid());

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) Peças internas (ninguém as chama pela API)
-- ─────────────────────────────────────────────────────────────────────────────
-- Primeiro dia do mês da data recebida; recusa data vazia ou absurda.
create or replace function public._notas_primeiro_dia(p_mes date)
returns date language plpgsql immutable set search_path = public as $$
begin
  if p_mes is null or p_mes < date '2000-01-01' or p_mes > date '2100-12-31' then
    raise exception 'mes_invalido' using errcode = '22023';
  end if;
  return date_trunc('month', p_mes::timestamp)::date;
end $$;
revoke all on function public._notas_primeiro_dia(date) from public, anon, authenticated;

-- Cobranças pagas do mês (p_mes = primeiro dia) de quem emite a nota (p_dono), uma por venda, da mais antiga para a mais nova.
-- O CPF só vem quando p_com_cpf é verdadeiro; quem chama com isso decide registrar o download.
create or replace function public._notas_itens(
  p_dono uuid, p_mes date, p_profissional uuid, p_somente_faltando boolean, p_com_cpf boolean
) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x.item order by x.dia, x.numero), '[]'::jsonb)
    from (
      select (v.data_venda at time zone 'America/Sao_Paulo')::date as dia,
             v.numero,
             jsonb_strip_nulls(jsonb_build_object(
               'venda_id', v.id,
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
         and (not p_somente_faltando or n.venda_id is null)
    ) x
$$;
revoke all on function public._notas_itens(uuid, date, uuid, boolean, boolean) from public, anon, authenticated;

-- A venda tem de ser de quem emite a nota. A mensagem é a mesma para venda que não existe e para venda de outra pessoa.
create or replace function public._nota_venda_do_emissor(p_venda uuid, p_dono uuid, p_exige_paga boolean)
returns void language plpgsql stable security definer set search_path = public as $$
declare v_status text;
begin
  select v.status into v_status
    from public.vendas v
   where v.id = p_venda and public.emissor_da_venda(v.terapeuta_id, v.clinica_id) = p_dono;
  if not found then raise exception 'venda_nao_encontrada' using errcode = 'P0001'; end if;
  if p_exige_paga and v_status <> 'confirmado' then raise exception 'venda_nao_paga' using errcode = 'P0001'; end if;
end $$;
revoke all on function public._nota_venda_do_emissor(uuid, uuid, boolean) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4) Telas: lista do mês, anotar, "não precisa", desfazer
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
  select count(*)::int, coalesce(sum(v.valor_total), 0) into v_a_receber_qtd, v_a_receber_valor
    from public.vendas v
   where v.status = 'pendente' and v.valor_total > 0
     and v.data_venda >= (v_ini::timestamp at time zone 'America/Sao_Paulo')
     and v.data_venda < ((v_ini + interval '1 month')::timestamp at time zone 'America/Sao_Paulo')
     and public.emissor_da_venda(v.terapeuta_id, v.clinica_id) = v_dono;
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
create or replace function public.nota_anotar(p_venda uuid, p_numero text, p_data_emissao date, p_observacao text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_dono uuid := public.dono_do_cadastro_fiscal();
  v_numero text := nullif(btrim(coalesce(p_numero, '')), '');
  v_obs text := nullif(btrim(coalesce(p_observacao, '')), '');
begin
  if v_dono is null then raise exception 'so_o_administrador' using errcode = '42501'; end if;
  if v_numero is null or char_length(v_numero) > 40 then raise exception 'numero_nota_invalido' using errcode = '22023'; end if;
  if p_data_emissao is null or p_data_emissao < date '2000-01-01'
     or p_data_emissao > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'data_nota_invalida' using errcode = '22023';
  end if;
  if v_obs is not null and char_length(v_obs) > 300 then raise exception 'observacao_longa' using errcode = '22023'; end if;
  perform public._nota_venda_do_emissor(p_venda, v_dono, true);
  insert into public.vendas_nota as n (venda_id, situacao, numero_nota, data_emissao, motivo, observacao, marcado_por)
    values (p_venda, 'emitida', v_numero, p_data_emissao, null, v_obs, auth.uid())
  on conflict (venda_id) do update set
    situacao = 'emitida', numero_nota = excluded.numero_nota, data_emissao = excluded.data_emissao,
    motivo = null, observacao = excluded.observacao, marcado_por = excluded.marcado_por, marcado_em = now();
end; $$;
revoke all on function public.nota_anotar(uuid, text, date, text) from public, anon;
grant execute on function public.nota_anotar(uuid, text, date, text) to authenticated;

-- "Não precisa": quem decide é a pessoa e a contabilidade; o app só guarda o motivo e quem marcou.
create or replace function public.nota_nao_precisa(p_venda uuid, p_motivo text)
returns void
language plpgsql security definer set search_path = public as $$
declare v_dono uuid := public.dono_do_cadastro_fiscal();
begin
  if v_dono is null then raise exception 'so_o_administrador' using errcode = '42501'; end if;
  if p_motivo is null or p_motivo not in ('ja_coberta', 'combinado_contabilidade', 'valor_devolvido', 'outro') then
    raise exception 'motivo_invalido' using errcode = '22023';
  end if;
  perform public._nota_venda_do_emissor(p_venda, v_dono, true);
  insert into public.vendas_nota as n (venda_id, situacao, numero_nota, data_emissao, motivo, observacao, marcado_por)
    values (p_venda, 'nao_precisa', null, null, p_motivo, null, auth.uid())
  on conflict (venda_id) do update set
    situacao = 'nao_precisa', numero_nota = null, data_emissao = null, motivo = excluded.motivo,
    observacao = null, marcado_por = excluded.marcado_por, marcado_em = now();
end; $$;
revoke all on function public.nota_nao_precisa(uuid, text) from public, anon;
grant execute on function public.nota_nao_precisa(uuid, text) to authenticated;

-- "Desfazer" e "Editar > apagar": a cobrança volta a "Falta nota". Sem anotação, não faz nada.
create or replace function public.nota_desfazer(p_venda uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare v_dono uuid := public.dono_do_cadastro_fiscal();
begin
  if v_dono is null then raise exception 'so_o_administrador' using errcode = '42501'; end if;
  perform public._nota_venda_do_emissor(p_venda, v_dono, false);
  delete from public.vendas_nota where venda_id = p_venda;
end; $$;
revoke all on function public.nota_desfazer(uuid) from public, anon;
grant execute on function public.nota_desfazer(uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5) Etiqueta em "Minhas vendas" e lembrete na tela Hoje
-- ─────────────────────────────────────────────────────────────────────────────
-- Situação anotada de uma lista de vendas (quem não aparece aqui está em "Falta nota"). Quem não cuida das notas não recebe nada.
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
       and public.emissor_da_venda(v.terapeuta_id, v.clinica_id) = v_dono;
end; $$;
revoke all on function public.notas_das_vendas(uuid[]) from public, anon;
grant execute on function public.notas_das_vendas(uuid[]) to authenticated;

-- Quantas cobranças pagas estão sem nota neste mês e no anterior (para o cartão da tela Hoje). O lembrete só começa depois
-- que a pessoa anota a primeira nota: quem ainda não usa o controle (ou não precisa de nota) não recebe cobrança nenhuma.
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
  ) then
    return jsonb_build_object('iniciou', false, 'meses', '[]'::jsonb);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('mes', m.mes, 'qtd', m.qtd, 'valor', m.valor) order by m.mes), '[]'::jsonb)
    into v_meses
    from (
      select date_trunc('month', v.data_venda at time zone 'America/Sao_Paulo')::date as mes,
             count(*)::int as qtd, sum(v.valor_total) as valor
        from public.vendas v
        left join public.vendas_nota n on n.venda_id = v.id
       where v.status = 'confirmado' and v.valor_total > 0 and n.venda_id is null
         and v.data_venda >= (v_anterior::timestamp at time zone 'America/Sao_Paulo')
         and v.data_venda < ((v_atual + interval '1 month')::timestamp at time zone 'America/Sao_Paulo')
         and public.emissor_da_venda(v.terapeuta_id, v.clinica_id) = v_dono
       group by 1
    ) m;
  return jsonb_build_object('iniciou', true, 'meses', v_meses);
end; $$;
revoke all on function public.notas_pendentes_resumo() from public, anon;
grant execute on function public.notas_pendentes_resumo() to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 6) Planilha da contabilidade: único caminho em que o CPF do cliente sai, e sempre com registro de quem baixou
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.notas_planilha(
  p_mes date, p_profissional uuid default null, p_somente_faltando boolean default false, p_incluir_cpf boolean default false
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_dono uuid := public.dono_do_cadastro_fiscal();
  v_ini date;
  v_faltando boolean := coalesce(p_somente_faltando, false);
  v_cpf boolean := coalesce(p_incluir_cpf, false);
  v_itens jsonb;
  v_nome text;
begin
  if v_dono is null then raise exception 'so_o_administrador' using errcode = '42501'; end if;
  v_ini := public._notas_primeiro_dia(p_mes);
  v_itens := public._notas_itens(v_dono, v_ini, p_profissional, v_faltando, v_cpf);
  if jsonb_array_length(v_itens) = 0 then raise exception 'nada_para_baixar' using errcode = 'P0001'; end if;
  insert into public.notas_planilhas_baixadas (baixado_por, mes, profissional_id, somente_faltando, incluiu_cpf, qtd_linhas)
    values (auth.uid(), v_ini, p_profissional, v_faltando, v_cpf, jsonb_array_length(v_itens));
  select coalesce(
           (select nullif(btrim(c.nome), '') from public.clinicas c where c.dono_user_id = v_dono limit 1),
           (select nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), '') from public.profiles pr where pr.user_id = v_dono),
           '')
    into v_nome;
  return jsonb_build_object(
    'mes', v_ini,
    'nome', v_nome,
    'clinica_toda', exists (select 1 from public.clinicas c where c.dono_user_id = v_dono),
    'itens', v_itens
  );
end; $$;
revoke all on function public.notas_planilha(date, uuid, boolean, boolean) from public, anon;
grant execute on function public.notas_planilha(date, uuid, boolean, boolean) to authenticated;
