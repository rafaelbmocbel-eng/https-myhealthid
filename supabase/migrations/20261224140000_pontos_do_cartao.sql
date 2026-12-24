-- Pontos do cartão de cuidado (só para a equipe): cada carimbo vale 1 ponto, até 6 por mês, somados desde o primeiro mês do
-- cliente. É uma conta própria do cartão, separada do XP de treino do app. O cliente não recebe este número: a função do
-- cliente (cartao_cuidado) continua devolvendo o mesmo de antes.
--
-- Muda:
--   public._cartao_pontos(uuid)            soma dos carimbos de todos os meses (cada mês conta no máximo a meta, hoje 6);
--   public.cartao_cuidado_da_equipe(uuid)  passa a devolver "pontos";
--   public.cartoes_dos_clientes(text)      cada item passa a trazer "pontos" (o total da clínica sai da soma dos itens, na tela).
-- As duas funções abaixo são as mesmas de 20261224130000, só com o campo novo.
-- Reverter: recriar as duas funções pela migração 20261224130000 e
--   drop function public._cartao_pontos(uuid);

create or replace function public._cartao_pontos(p_paciente uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(least(x.n, public._cartao_meta())), 0)::int
    from (
      select e.mes, count(*)::int as n
        from public._cartao_eventos(p_paciente, date '2000-01-01') e
       group by e.mes
    ) x
$$;

create or replace function public.cartao_cuidado_da_equipe(p_paciente_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_mes date := date_trunc('month', public._cartao_hoje())::date;
  v_resumo jsonb;
  v_beneficios jsonb;
  v_pacote jsonb;
  v_pessoa jsonb;
begin
  if auth.uid() is null or not public._cartao_acesso_equipe(p_paciente_id) then
    raise exception 'Este cartão não está disponível para você.' using errcode = '42501';
  end if;

  v_resumo := public._cartao_resumo(p_paciente_id);

  select coalesce(jsonb_agg(jsonb_build_object(
           'chave', b.chave,
           'nivel', b.nivel,
           'meses', b.meses,
           'liberado', (v_resumo ->> 'sequencia')::int >= b.meses,
           'liberado_em', v_resumo -> 'alcancados' ->> b.nivel,
           'entregue', e.id is not null,
           'entregue_em', e.entregue_em,
           'entregue_por', nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), ''),
           'ultima_entrega', (select max(x.mes) from public.cartao_beneficios_entregues x
                               where x.paciente_id = p_paciente_id and x.beneficio = b.chave)
         ) order by b.meses), '[]'::jsonb)
    into v_beneficios
    from public._cartao_beneficios() b
    left join public.cartao_beneficios_entregues e
           on e.paciente_id = p_paciente_id and e.beneficio = b.chave and e.mes = v_mes
    left join public.profiles pr on pr.user_id = e.entregue_por;

  select to_jsonb(k) into v_pacote from public._cartao_pacotes(array[p_paciente_id]) k;

  select jsonb_build_object(
           'id', p.id, 'nome', p.nome, 'sobrenome', p.sobrenome,
           'profissional_id', p.terapeuta_id,
           'profissional_nome', nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), ''),
           'cliente_desde', (p.created_at at time zone 'America/Sao_Paulo')::date)
    into v_pessoa
    from public.pacientes p
    left join public.profiles pr on pr.user_id = p.terapeuta_id
   where p.id = p_paciente_id;

  return v_resumo || jsonb_build_object(
    'situacao', public._cartao_situacao(
      (v_resumo ->> 'sequencia')::int, (v_resumo ->> 'mes_completo')::boolean, (v_resumo ->> 'pausado')::boolean,
      (v_resumo ->> 'total')::int, (v_resumo ->> 'meta')::int, (v_resumo ->> 'dias_restantes')::int),
    'faltam', greatest((v_resumo ->> 'meta')::int - (v_resumo ->> 'total')::int, 0),
    'paciente', v_pessoa,
    'beneficios', v_beneficios,
    'pacote', v_pacote,
    'pontos', public._cartao_pontos(p_paciente_id));
end;
$$;

create or replace function public.cartoes_dos_clientes(p_escopo text default 'meus')
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clinica uuid := public.clinica_que_administro();
  v_hoje date := public._cartao_hoje();
  v_mes date := date_trunc('month', public._cartao_hoje())::date;
  v_meta int := public._cartao_meta();
  v_dias_restantes int := ((date_trunc('month', public._cartao_hoje()) + interval '1 month')::date - 1) - public._cartao_hoje();
  v_niveis jsonb := public._cartao_niveis();
  v_ids uuid[];
  v_total int;
  v_itens jsonb;
begin
  if v_uid is null then raise exception 'sem_login' using errcode = '42501'; end if;
  if p_escopo not in ('meus', 'clinica') then raise exception 'escopo_invalido' using errcode = '22023'; end if;
  if p_escopo = 'clinica' and v_clinica is null then
    raise exception 'Só o administrador da clínica vê todos os cartões.' using errcode = '42501';
  end if;

  select count(*)::int into v_total
    from public.pacientes p
   where p.ativo is not false and p.vinculo_encerrado_em is null
     and not exists (select 1 from public.clientes_alta ca where ca.paciente_id = p.id)
     and (p.terapeuta_id = v_uid
          or (p_escopo = 'clinica' and p.clinica_id = v_clinica and public.termo_lgpd_atual_aceito(p.lgpd_versao)));

  select coalesce(array_agg(q.id), '{}') into v_ids
    from (
      select p.id
        from public.pacientes p
       where p.ativo is not false and p.vinculo_encerrado_em is null
         and not exists (select 1 from public.clientes_alta ca where ca.paciente_id = p.id)
         and (p.terapeuta_id = v_uid
          or (p_escopo = 'clinica' and p.clinica_id = v_clinica and public.termo_lgpd_atual_aceito(p.lgpd_versao)))
       order by p.nome, p.id
       limit 500
    ) q;

  with base as (
    select p.id, p.nome, p.sobrenome, p.terapeuta_id, s.sequencia, s.total_mes, s.mes_completo,
           exists (select 1 from public.cartao_pausas z where z.paciente_id = p.id and z.fim is null) as pausado,
           (select z.inicio from public.cartao_pausas z where z.paciente_id = p.id and z.fim is null) as pausado_desde,
           public._cartao_pontos(p.id) as pontos,
           (select jsonb_build_object('data', e.dia, 'tipo', e.tipo)
              from public._cartao_eventos(p.id, v_hoje - 120) e order by e.dia desc, e.tipo limit 1) as ultimo
      from public.pacientes p
      cross join lateral public._cartao_sequencia(p.id) s
     where p.id = any (v_ids)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'paciente_id', b.id,
           'nome', b.nome,
           'sobrenome', b.sobrenome,
           'profissional_id', b.terapeuta_id,
           'profissional_nome', nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), ''),
           'sequencia', b.sequencia,
           'pontos', b.pontos,
           'nivel', (select n ->> 'chave' from jsonb_array_elements(v_niveis) n
                      where b.sequencia >= (n ->> 'meses')::int order by (n ->> 'meses')::int desc limit 1),
           'total', b.total_mes,
           'meta', v_meta,
           'faltam', greatest(v_meta - b.total_mes, 0),
           'mes_completo', b.mes_completo,
           'pausado', b.pausado,
           'pausado_desde', b.pausado_desde,
           'situacao', public._cartao_situacao(b.sequencia, b.mes_completo, b.pausado, b.total_mes, v_meta, v_dias_restantes),
           'ultimo_carimbo', b.ultimo,
           'pacote', jsonb_build_object(
             'situacao', k.situacao, 'restantes', k.restantes, 'total', k.total, 'valido_ate', k.valido_ate,
             'sem_cobranca', k.sem_cobranca),
           'beneficios_pendentes', (
             select coalesce(jsonb_agg(bn.chave order by bn.meses), '[]'::jsonb)
               from public._cartao_beneficios() bn
              where b.sequencia >= bn.meses
                and not exists (select 1 from public.cartao_beneficios_entregues e
                                 where e.paciente_id = b.id and e.beneficio = bn.chave and e.mes = v_mes))
         ) order by b.sequencia desc, b.nome, b.id), '[]'::jsonb)
    into v_itens
    from base b
    join public._cartao_pacotes(v_ids) k on k.paciente_id = b.id
    left join public.profiles pr on pr.user_id = b.terapeuta_id;

  return jsonb_build_object(
    'escopo', p_escopo,
    'clinica_toda', v_clinica is not null,
    'mes', v_mes,
    'meta', v_meta,
    'dias_restantes', v_dias_restantes,
    'total_clientes', v_total,
    'truncado', v_total > 500,
    'niveis', v_niveis,
    'itens', v_itens
  );
end;
$$;

revoke all on function public._cartao_pontos(uuid) from public, anon, authenticated;
revoke all on function public.cartao_cuidado_da_equipe(uuid) from public, anon;
revoke all on function public.cartoes_dos_clientes(text) from public, anon;
grant execute on function public.cartao_cuidado_da_equipe(uuid) to authenticated;
grant execute on function public.cartoes_dos_clientes(text) to authenticated;
