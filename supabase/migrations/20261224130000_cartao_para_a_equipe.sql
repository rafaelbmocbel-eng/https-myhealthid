-- Cartão de cuidado visto pela equipe: o profissional e o administrador da clínica enxergam como está o cartão de cada cliente
-- (nível, carimbos do mês com data e origem, últimos 12 meses, benefícios, pacote de sessões) e marcam o benefício como entregue.
--
-- Quem lê: o profissional responsável pelo cliente (pacientes.terapeuta_id) e o administrador da clínica (pacientes.clinica_id).
-- O administrador só vê o cartão de cliente de OUTRO profissional depois do aceite do termo atual (a mesma regra do prontuário,
-- decisão de 16/12/2026); o cliente do próprio profissional não depende disso. Recepção e colegas de clínica NÃO veem o cartão.
-- Cliente que encerrou o vínculo (vinculo_encerrado_em) sai do alcance da equipe, como no resto do app.
-- Os carimbos continuam sendo CALCULADOS (20261223170000): aqui não há como marcar carimbo à mão, nem pela equipe.
--
-- O que muda em funções existentes: cartao_cuidado (a do cliente) passa a chamar _cartao_resumo e devolve exatamente o mesmo de antes.
-- Números que moram aqui e no front (src/lib/cartaoCuidado.ts): níveis (_cartao_niveis), benefícios (_cartao_beneficios) e a regra
-- "pode perder a sequência" (_cartao_situacao: faltam mais carimbos do que metade dos dias que restam no mês).
-- Benefício entregue vale por mês (um registro por cliente, benefício e mês); só o mês atual pode ser marcado ou desfeito.
--
-- Reverter:
--   drop function public.cartao_cuidado_da_equipe(uuid), public.cartoes_dos_clientes(text),
--     public.marcar_beneficio_entregue(uuid, text), public.desfazer_beneficio_entregue(uuid, text),
--     public._cartao_acesso_equipe(uuid), public._cartao_pacotes(uuid[]), public._cartao_situacao(int, boolean, boolean, int, int, int),
--     public._cartao_beneficios(), public._cartao_resumo(uuid), public._cartao_sequencia(uuid), public._cartao_niveis();
--   drop table public.cartao_beneficios_entregues;
--   (e volte cartao_cuidado para a versão de 20261223170000)

create table if not exists public.cartao_beneficios_entregues (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references public.pacientes(id) on delete cascade,
  beneficio text not null check (beneficio in ('relatorio', 'prioridade', 'reavaliacao')),
  mes date not null,
  entregue_por uuid references auth.users(id) on delete set null,
  entregue_em timestamptz not null default now(),
  constraint cartao_beneficios_um_por_mes unique (paciente_id, beneficio, mes)
);

alter table public.cartao_beneficios_entregues enable row level security;
revoke all on public.cartao_beneficios_entregues from anon, authenticated;

create or replace function public._cartao_niveis()
returns jsonb language sql immutable set search_path = public as $$
  select jsonb_build_array(
    jsonb_build_object('chave', 'bronze', 'meses', 1),
    jsonb_build_object('chave', 'prata', 'meses', 3),
    jsonb_build_object('chave', 'ouro', 'meses', 6),
    jsonb_build_object('chave', 'platina', 'meses', 9),
    jsonb_build_object('chave', 'diamante', 'meses', 12)
  )
$$;

-- Promessas do cartão: cada uma libera quando o cliente chega ao nível (meses seguidos). A entrega é combinada com a equipe.
create or replace function public._cartao_beneficios()
returns table (chave text, nivel text, meses int)
language sql immutable set search_path = public as $$
  select * from (values
    ('relatorio'::text, 'prata'::text, 3),
    ('prioridade', 'ouro', 6),
    ('reavaliacao', 'platina', 9)
  ) b (chave, nivel, meses)
$$;

-- Sequência de meses completos (o mês atual entra quando já está completo; pausa não conta nem quebra), os meses completos
-- dessa sequência (do mais novo ao mais antigo) e os últimos 12 meses.
create or replace function public._cartao_sequencia(p_paciente uuid)
returns table (sequencia int, cadeia date[], meses jsonb, total_mes int, mes_completo boolean)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_mes date := date_trunc('month', public._cartao_hoje())::date;
  v_seq int := 0;
  v_cadeia date[] := '{}';
  v_meses jsonb := '[]'::jsonb;
  v_n int := 0;
  v_quebrou boolean := false;
  v_total int := 0;
  v_completo boolean := false;
  r record;
begin
  for r in select * from public._cartao_meses(p_paciente, 24) loop
    if v_n < 12 then
      v_meses := v_meses || jsonb_build_array(jsonb_build_object(
        'mes', r.mes, 'total', r.total, 'completo', r.completo, 'pausado', r.pausado));
    end if;
    v_n := v_n + 1;
    if r.mes = v_mes then
      v_total := r.total;
      v_completo := r.completo;
    end if;
    if not v_quebrou then
      if r.completo then
        v_seq := v_seq + 1;
        v_cadeia := v_cadeia || r.mes;
      elsif r.mes = v_mes or r.pausado then
        null;
      else
        v_quebrou := true;
      end if;
    end if;
  end loop;
  return query select v_seq, v_cadeia, v_meses, v_total, v_completo;
end;
$$;

-- O cartão inteiro de um cliente, sem checar quem pergunta (as funções públicas abaixo checam).
create or replace function public._cartao_resumo(p_paciente uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_hoje date := public._cartao_hoje();
  v_mes date := date_trunc('month', public._cartao_hoje())::date;
  v_fim date := (date_trunc('month', public._cartao_hoje()) + interval '1 month')::date - 1;
  v_meta int := public._cartao_meta();
  v_niveis jsonb := public._cartao_niveis();
  s record;
  v_cadeia date[];
  v_nivel text;
  v_prox text;
  v_prox_meses int;
  v_carimbos jsonb;
  v_total int;
  v_alcancados jsonb := '{}'::jsonb;
  n jsonb;
begin
  select * into s from public._cartao_sequencia(p_paciente);
  v_cadeia := s.cadeia;

  for n in select value from jsonb_array_elements(v_niveis) loop
    if s.sequencia >= (n ->> 'meses')::int then
      v_nivel := n ->> 'chave';
      v_alcancados := v_alcancados || jsonb_build_object(n ->> 'chave', v_cadeia[s.sequencia - (n ->> 'meses')::int + 1]);
    elsif v_prox is null then
      v_prox := n ->> 'chave';
      v_prox_meses := (n ->> 'meses')::int - s.sequencia;
    end if;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object('tipo', x.tipo, 'data', x.dia) order by x.dia, x.tipo), '[]'::jsonb)
    into v_carimbos
    from (
      select e.tipo, e.dia
        from public._cartao_eventos(p_paciente, v_mes) e
       where e.mes = v_mes
       order by e.dia, e.tipo
       limit v_meta
    ) x;
  v_total := jsonb_array_length(v_carimbos);

  return jsonb_build_object(
    'mes', v_mes,
    'meta', v_meta,
    'dias_de_pausa', public._cartao_dias_de_pausa(),
    'total', v_total,
    'carimbos', v_carimbos,
    'mes_completo', v_total >= v_meta,
    'dias_restantes', v_fim - v_hoje,
    'sequencia', s.sequencia,
    'nivel', v_nivel,
    'proximo_nivel', v_prox,
    'meses_para_proximo', v_prox_meses,
    'pausado', exists (select 1 from public.cartao_pausas z where z.paciente_id = p_paciente and z.fim is null),
    'niveis', v_niveis,
    'meses', s.meses,
    'alcancados', v_alcancados,
    'pausado_desde', (select z.inicio from public.cartao_pausas z where z.paciente_id = p_paciente and z.fim is null)
  );
end;
$$;

-- A função do cliente devolve o mesmo de sempre: o que é só da equipe fica de fora.
create or replace function public.cartao_cuidado(p_paciente_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null
     or not exists (select 1 from public.pacientes p where p.id = p_paciente_id and p.user_id = auth.uid()) then
    raise exception 'Este cartão não é seu.' using errcode = '42501';
  end if;
  return public._cartao_resumo(p_paciente_id) - 'meses' - 'alcancados' - 'pausado_desde';
end;
$$;

-- Como o mês do cliente está: pausa, completo, em risco (sequência viva e faltam mais carimbos do que metade dos dias que restam),
-- andamento (sequência viva) ou começando (ainda sem sequência).
create or replace function public._cartao_situacao(
  p_sequencia int, p_completo boolean, p_pausado boolean, p_total int, p_meta int, p_dias_restantes int)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when p_pausado then 'pausa'
    when p_completo then 'completo'
    when p_sequencia >= 1 and greatest(p_meta - p_total, 0) * 2 > p_dias_restantes then 'risco'
    when p_sequencia >= 1 then 'andamento'
    else 'comecando'
  end
$$;

-- Quem da equipe pode ver o cartão deste cliente. O resultado é sempre verdadeiro ou falso (nunca nulo).
create or replace function public._cartao_acesso_equipe(p_paciente uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select p.terapeuta_id = auth.uid()
        or (coalesce(p.clinica_id = public.clinica_que_administro(), false) and public.termo_lgpd_atual_aceito(p.lgpd_versao))
      from public.pacientes p
     where p.id = p_paciente and p.vinculo_encerrado_em is null
  ), false)
$$;

-- O pacote de cada cliente (o mesmo critério do app do cliente e da tela Hoje): em_dia, acabando (1 ou 2 a usar), vencido
-- (passou da validade e sobram sessões), convenio ou sem_pacote. sem_cobranca = sessões concluídas sem cobrança registrada.
create or replace function public._cartao_pacotes(p_pacientes uuid[])
returns table (
  paciente_id uuid, situacao text, restantes int, total int, valido_ate date,
  pacote_nome text, profissional_nome text, sem_cobranca int)
language sql
stable
security definer
set search_path = public
as $$
  with hoje as (select (now() at time zone 'America/Sao_Paulo')::date as d),
  escolhido as (
    select distinct on (ps.paciente_id)
           ps.paciente_id, ps.nome, ps.total_sessoes as total, ps.data_fim, ps.terapeuta_id,
           greatest(ps.total_sessoes - coalesce(ps.sessoes_utilizadas, 0), 0)::int as restantes
      from public.pacotes_sessoes ps
     where ps.paciente_id = any (p_pacientes) and ps.status = 'ativo'
     order by ps.paciente_id,
              (ps.total_sessoes - coalesce(ps.sessoes_utilizadas, 0) > 0) desc, ps.created_at desc
  ),
  sem as (
    select s.paciente_id, count(*)::int as n
      from public._sessoes_sem_cobranca() s
     where s.paciente_id = any (p_pacientes)
     group by s.paciente_id
  ),
  base as (
    select p.id,
           e.nome, e.total, e.data_fim, e.restantes, e.terapeuta_id,
           case
             when e.restantes > 0 and e.data_fim is not null and e.data_fim < hoje.d then 'vencido'
             when e.restantes between 1 and 2 then 'acabando'
             when e.restantes > 2 then 'em_dia'
             when p.convenio_id is not null or exists (
                    select 1 from public.controle_sessoes c
                     where c.paciente_id = p.id and c.tipo_cliente = 'convenio' and c.data_sessao > now() - interval '120 days'
                  ) then 'convenio'
             else 'sem_pacote'
           end as situacao,
           coalesce(sem.n, 0) as sem_cobranca
      from public.pacientes p
      left join escolhido e on e.paciente_id = p.id
      left join sem on sem.paciente_id = p.id
      cross join hoje
     where p.id = any (p_pacientes)
  )
  select b.id, b.situacao,
         case when b.situacao in ('em_dia', 'acabando', 'vencido') then b.restantes end,
         case when b.situacao in ('em_dia', 'acabando', 'vencido') then b.total end,
         case when b.situacao in ('em_dia', 'acabando', 'vencido') then b.data_fim end,
         case when b.situacao in ('em_dia', 'acabando', 'vencido') then b.nome end,
         case when b.situacao in ('em_dia', 'acabando', 'vencido')
              then nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), '') end,
         b.sem_cobranca
    from base b
    left join public.profiles pr on pr.user_id = b.terapeuta_id
$$;

-- Perfil do cliente: o cartão como o cliente o vê, mais o que só a equipe precisa (últimos 12 meses, quando cada nível foi
-- alcançado, benefícios do mês e o pacote).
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
    'pacote', v_pacote);
end;
$$;

-- Página "Cartões dos clientes". 'meus' = os clientes do profissional; 'clinica' = todos os da clínica (só o administrador).
-- Devolve até 500 clientes (por ordem alfabética, se passar disso 'truncado' vem verdadeiro), já na ordem de quem tem mais
-- meses seguidos. As contagens dos blocos e dos filtros saem destes itens, na tela.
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

create or replace function public.marcar_beneficio_entregue(p_paciente_id uuid, p_beneficio text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mes date := date_trunc('month', public._cartao_hoje())::date;
  v_b record;
  v_seq int;
begin
  if auth.uid() is null or not public._cartao_acesso_equipe(p_paciente_id) then
    raise exception 'Este cartão não está disponível para você.' using errcode = '42501';
  end if;
  select * into v_b from public._cartao_beneficios() b where b.chave = p_beneficio;
  if not found then raise exception 'beneficio_invalido' using errcode = '22023'; end if;
  select s.sequencia into v_seq from public._cartao_sequencia(p_paciente_id) s;
  if v_seq < v_b.meses then raise exception 'beneficio_nao_liberado' using errcode = 'P0001'; end if;

  insert into public.cartao_beneficios_entregues (paciente_id, beneficio, mes, entregue_por)
  values (p_paciente_id, p_beneficio, v_mes, auth.uid())
  on conflict (paciente_id, beneficio, mes) do nothing;
  return jsonb_build_object('entregue', true, 'mes', v_mes);
end;
$$;

create or replace function public.desfazer_beneficio_entregue(p_paciente_id uuid, p_beneficio text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mes date := date_trunc('month', public._cartao_hoje())::date;
begin
  if auth.uid() is null or not public._cartao_acesso_equipe(p_paciente_id) then
    raise exception 'Este cartão não está disponível para você.' using errcode = '42501';
  end if;
  delete from public.cartao_beneficios_entregues
   where paciente_id = p_paciente_id and beneficio = p_beneficio and mes = v_mes;
  return jsonb_build_object('entregue', false, 'mes', v_mes);
end;
$$;

revoke all on function public._cartao_niveis() from public, anon, authenticated;
revoke all on function public._cartao_beneficios() from public, anon, authenticated;
revoke all on function public._cartao_sequencia(uuid) from public, anon, authenticated;
revoke all on function public._cartao_resumo(uuid) from public, anon, authenticated;
revoke all on function public._cartao_situacao(int, boolean, boolean, int, int, int) from public, anon, authenticated;
revoke all on function public._cartao_acesso_equipe(uuid) from public, anon, authenticated;
revoke all on function public._cartao_pacotes(uuid[]) from public, anon, authenticated;
revoke all on function public.cartao_cuidado_da_equipe(uuid) from public, anon;
revoke all on function public.cartoes_dos_clientes(text) from public, anon;
revoke all on function public.marcar_beneficio_entregue(uuid, text) from public, anon;
revoke all on function public.desfazer_beneficio_entregue(uuid, text) from public, anon;
grant execute on function public.cartao_cuidado_da_equipe(uuid) to authenticated;
grant execute on function public.cartoes_dos_clientes(text) to authenticated;
grant execute on function public.marcar_beneficio_entregue(uuid, text) to authenticated;
grant execute on function public.desfazer_beneficio_entregue(uuid, text) to authenticated;
