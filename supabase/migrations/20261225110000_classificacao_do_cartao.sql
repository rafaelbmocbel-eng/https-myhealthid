-- Classificação do cartão para TODOS os clientes: Início, Bronze, Prata, Ouro, Platina e Diamante, pelos PONTOS acumulados
-- (cada carimbo vale 1 ponto, até 6 por mês, desde o primeiro mês do cliente). Antes, o nome Bronze a Diamante vinha só dos meses
-- seguidos, e quase todo cliente ficava "sem nível". Agora:
--   * a classificação vem dos pontos e nunca cai (pontos ganhos não se perdem);
--   * a SEQUÊNCIA (meses completos seguidos) continua igual e continua sendo o que libera os benefícios (relatório, prioridade,
--     reavaliação) e o que dá bônus de "nível novo". Os campos "nivel", "proximo_nivel", "niveis" etc. seguem sendo da sequência;
--   * o cliente passa a ver os próprios pontos (Rafael aprovou). A função do cliente devolve pontos e classificação, nunca os de outros.
--
-- Os cortes (0, 1, 10, 20, 40, 60) são sugestão aprovada e moram aqui e no front (src/lib/cartaoCuidado.ts, CLASSIFICACOES).
-- Muda:
--   public._cartao_classificacoes()          nova: a escada de pontos;
--   public._cartao_classificacao(int)        nova: classificação, próxima e quantos pontos faltam, para um total de pontos;
--   public.cartao_cuidado(uuid)              (cliente) passa a devolver pontos, classificação e a escada;
--   public.cartao_cuidado_da_equipe(uuid)    passa a devolver classificação, próxima, pontos que faltam e a escada;
--   public.cartoes_dos_clientes(text)        cada item traz classificação, próxima e pontos que faltam; o topo traz a escada.
-- _cartao_resumo não muda (os bônus e os testes antigos dependem dele).
-- Reverter: recriar cartao_cuidado pela migração 20261224130000, cartao_cuidado_da_equipe e cartoes_dos_clientes pela
--   20261224140000 e dropar as duas funções novas.

create or replace function public._cartao_classificacoes()
returns jsonb language sql immutable set search_path = public as $$
  select jsonb_build_array(
    jsonb_build_object('chave', 'inicio', 'pontos', 0),
    jsonb_build_object('chave', 'bronze', 'pontos', 1),
    jsonb_build_object('chave', 'prata', 'pontos', 10),
    jsonb_build_object('chave', 'ouro', 'pontos', 20),
    jsonb_build_object('chave', 'platina', 'pontos', 40),
    jsonb_build_object('chave', 'diamante', 'pontos', 60)
  )
$$;

create or replace function public._cartao_classificacao(p_pontos int)
returns jsonb language sql immutable set search_path = public as $$
  with escada as (
    select e ->> 'chave' as chave, (e ->> 'pontos')::int as pontos
      from jsonb_array_elements(public._cartao_classificacoes()) e
  ),
  total as (select greatest(coalesce(p_pontos, 0), 0) as n),
  atual as (select s.chave from escada s, total t where s.pontos <= t.n order by s.pontos desc limit 1),
  proxima as (select s.chave, s.pontos from escada s, total t where s.pontos > t.n order by s.pontos limit 1)
  select jsonb_build_object(
    'classificacao', (select chave from atual),
    'proxima_classificacao', (select chave from proxima),
    'pontos_para_proxima', (select p.pontos - t.n from proxima p, total t))
$$;

-- O cartão do cliente: o mesmo de sempre (sem o que é só da equipe), agora com os pontos e a classificação dele.
create or replace function public.cartao_cuidado(p_paciente_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_pontos int;
begin
  if auth.uid() is null
     or not exists (select 1 from public.pacientes p where p.id = p_paciente_id and p.user_id = auth.uid()) then
    raise exception 'Este cartão não é seu.' using errcode = '42501';
  end if;
  v_pontos := public._cartao_pontos(p_paciente_id);
  return (public._cartao_resumo(p_paciente_id) - 'meses' - 'alcancados' - 'pausado_desde')
    || jsonb_build_object('pontos', v_pontos, 'classificacoes', public._cartao_classificacoes())
    || public._cartao_classificacao(v_pontos);
end;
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
  v_pontos int;
begin
  if auth.uid() is null or not public._cartao_acesso_equipe(p_paciente_id) then
    raise exception 'Este cartão não está disponível para você.' using errcode = '42501';
  end if;

  v_resumo := public._cartao_resumo(p_paciente_id);
  v_pontos := public._cartao_pontos(p_paciente_id);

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
    'pontos', v_pontos,
    'classificacoes', public._cartao_classificacoes()) || public._cartao_classificacao(v_pontos);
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
         ) || public._cartao_classificacao(b.pontos) order by b.sequencia desc, b.nome, b.id), '[]'::jsonb)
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
    'classificacoes', public._cartao_classificacoes(),
    'itens', v_itens
  );
end;
$$;

revoke all on function public._cartao_classificacoes() from public, anon, authenticated;
revoke all on function public._cartao_classificacao(int) from public, anon, authenticated;
revoke all on function public.cartao_cuidado(uuid) from public, anon;
revoke all on function public.cartao_cuidado_da_equipe(uuid) from public, anon;
revoke all on function public.cartoes_dos_clientes(text) from public, anon;
grant execute on function public.cartao_cuidado(uuid) to authenticated;
grant execute on function public.cartao_cuidado_da_equipe(uuid) to authenticated;
grant execute on function public.cartoes_dos_clientes(text) to authenticated;
