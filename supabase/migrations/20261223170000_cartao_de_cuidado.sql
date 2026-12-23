-- Cartão de cuidado (app do cliente): carimbos do mês, sequência de meses seguidos, nível e pausa.
--
-- Nada é gravado por tela: os carimbos são CALCULADOS na hora com fatos que o app já guarda, então o cliente não tem como
-- "se dar" carimbo. Cada fato vale 1 carimbo, até 6 por mês:
--   sessão      agendamento "concluido" ou sessão "realizada" no controle de sessões (um por dia);
--   check-in    cada check-in semanal respondido (checkins_semanais);
--   treino      cada semana em que o cliente marcou treino feito (plano_ia_treino_feito);
--   myid        cada MyID refeito (concluído, e que não é o primeiro do cliente).
-- Mês completo = 6 carimbos. Sequência = meses completos seguidos até o mês passado (o mês atual entra quando já está completo).
-- Mês em pausa (pausa cobrindo 10 dias ou mais do mês) não conta e também não quebra a sequência.
-- Nível pela sequência: bronze 1, prata 3, ouro 6, platina 9, diamante 12 meses. Os números (6, 10 dias e os níveis) moram
-- nas três funções "_cartao_*" abaixo e na lista de níveis de cartao_cuidado: é lá que se muda.
--
-- Quem lê: só o próprio cliente (user_id do cadastro), pelas funções. A tabela das pausas não tem política: ninguém lê ou
-- grava direto. Reverter:
--   drop function public.cartao_cuidado(uuid), public.cartao_pausar(uuid), public.cartao_retomar(uuid),
--     public._cartao_meses(uuid, int), public._cartao_eventos(uuid, date), public._cartao_meta(), public._cartao_dias_de_pausa(),
--     public._cartao_hoje();
--   drop table public.cartao_pausas;

create table if not exists public.cartao_pausas (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references public.pacientes(id) on delete cascade,
  inicio date not null,
  fim date,
  created_at timestamptz not null default now(),
  constraint cartao_pausas_fim_depois_do_inicio check (fim is null or fim >= inicio)
);

create unique index if not exists cartao_pausas_uma_aberta on public.cartao_pausas (paciente_id) where fim is null;
create index if not exists cartao_pausas_paciente_inicio on public.cartao_pausas (paciente_id, inicio);

alter table public.cartao_pausas enable row level security;
revoke all on public.cartao_pausas from anon, authenticated;

create or replace function public._cartao_meta()
returns int language sql immutable set search_path = public as $$ select 6 $$;

create or replace function public._cartao_dias_de_pausa()
returns int language sql immutable set search_path = public as $$ select 10 $$;

-- O "hoje" do cartão (dia de São Paulo) mora numa função só: o teste de banco troca esta função para fixar a data.
create or replace function public._cartao_hoje()
returns date language sql stable set search_path = public as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

-- Todos os fatos que viram carimbo, do primeiro dia de p_desde até hoje (dia de São Paulo).
create or replace function public._cartao_eventos(p_paciente uuid, p_desde date)
returns table (mes date, tipo text, dia date)
language sql
stable
security definer
set search_path = public
as $$
  with hoje as (select public._cartao_hoje() as d),
  sessoes as (
    select (a.data_inicio at time zone 'America/Sao_Paulo')::date as dia
      from public.agendamentos a
     where a.paciente_id = p_paciente and a.status = 'concluido'
    union
    select (c.data_sessao at time zone 'America/Sao_Paulo')::date
      from public.controle_sessoes c
     where c.paciente_id = p_paciente and c.status = 'realizada'
  ),
  checkins as (
    select (k.created_at at time zone 'America/Sao_Paulo')::date as dia
      from public.checkins_semanais k
     where k.paciente_id = p_paciente
  ),
  treinos as (
    select min(t.data) as dia
      from public.plano_ia_treino_feito t
     where t.paciente_id = p_paciente
     group by date_trunc('week', t.data)
  ),
  myids as (
    select (coalesce(av.concluido_em, av.created_at) at time zone 'America/Sao_Paulo')::date as dia
      from public.avaliacoes_identidade av
     where av.paciente_id = p_paciente
       and av.myid_score is not null
       and exists (
         select 1 from public.avaliacoes_identidade ant
          where ant.paciente_id = av.paciente_id and ant.myid_score is not null and ant.created_at < av.created_at
       )
  )
  select distinct date_trunc('month', e.dia)::date, e.tipo, e.dia
    from (
      select 'sessao'::text as tipo, dia from sessoes
      union all select 'checkin', dia from checkins
      union all select 'treino', dia from treinos
      union all select 'myid', dia from myids
    ) e
    cross join hoje
   where e.dia is not null and e.dia >= p_desde and e.dia <= hoje.d
$$;

-- Os últimos p_meses meses (o atual primeiro): carimbos do mês (no máximo a meta), se está completo e se esteve em pausa.
create or replace function public._cartao_meses(p_paciente uuid, p_meses int default 24)
returns table (mes date, total int, completo boolean, pausado boolean)
language sql
stable
security definer
set search_path = public
as $$
  with ref as (
    select public._cartao_hoje() as hoje,
           date_trunc('month', public._cartao_hoje())::date as mes_atual,
           greatest(coalesce(p_meses, 24), 1) as n
  ),
  meses as (
    select (ref.mes_atual - make_interval(months => g))::date as mes
      from ref, generate_series(0, (select n from ref) - 1) as g
  ),
  fatos as (
    select e.mes, count(*)::int as n
      from public._cartao_eventos(p_paciente, (select (mes_atual - make_interval(months => n - 1))::date from ref)) e
     group by e.mes
  ),
  pausas as (
    select m.mes,
           coalesce(sum(case when z.id is null then 0 else greatest(0,
             least(coalesce(z.fim, ref.hoje), ((m.mes + interval '1 month')::date - 1)) - greatest(z.inicio, m.mes) + 1
           ) end), 0)::int as dias
      from meses m
      cross join ref
      left join public.cartao_pausas z on z.paciente_id = p_paciente
     group by m.mes
  )
  select m.mes,
         least(coalesce(f.n, 0), public._cartao_meta()),
         coalesce(f.n, 0) >= public._cartao_meta(),
         coalesce(pz.dias, 0) >= public._cartao_dias_de_pausa()
    from meses m
    left join fatos f on f.mes = m.mes
    left join pausas pz on pz.mes = m.mes
   order by m.mes desc
$$;

create or replace function public.cartao_cuidado(p_paciente_id uuid)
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
  v_niveis jsonb := jsonb_build_array(
    jsonb_build_object('chave', 'bronze', 'meses', 1),
    jsonb_build_object('chave', 'prata', 'meses', 3),
    jsonb_build_object('chave', 'ouro', 'meses', 6),
    jsonb_build_object('chave', 'platina', 'meses', 9),
    jsonb_build_object('chave', 'diamante', 'meses', 12)
  );
  v_seq int := 0;
  v_nivel text;
  v_prox text;
  v_prox_meses int;
  v_carimbos jsonb;
  v_total int;
  r record;
  n jsonb;
begin
  if auth.uid() is null
     or not exists (select 1 from public.pacientes p where p.id = p_paciente_id and p.user_id = auth.uid()) then
    raise exception 'Este cartão não é seu.' using errcode = '42501';
  end if;

  for r in select * from public._cartao_meses(p_paciente_id, 24) loop
    if r.completo then
      v_seq := v_seq + 1;
    elsif r.mes = v_mes or r.pausado then
      continue;
    else
      exit;
    end if;
  end loop;

  for n in select value from jsonb_array_elements(v_niveis) loop
    if v_seq >= (n ->> 'meses')::int then
      v_nivel := n ->> 'chave';
    elsif v_prox is null then
      v_prox := n ->> 'chave';
      v_prox_meses := (n ->> 'meses')::int - v_seq;
    end if;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object('tipo', x.tipo, 'data', x.dia) order by x.dia, x.tipo), '[]'::jsonb)
    into v_carimbos
    from (
      select e.tipo, e.dia
        from public._cartao_eventos(p_paciente_id, v_mes) e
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
    'sequencia', v_seq,
    'nivel', v_nivel,
    'proximo_nivel', v_prox,
    'meses_para_proximo', v_prox_meses,
    'pausado', exists (select 1 from public.cartao_pausas z where z.paciente_id = p_paciente_id and z.fim is null),
    'niveis', v_niveis
  );
end;
$$;

create or replace function public.cartao_pausar(p_paciente_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null
     or not exists (select 1 from public.pacientes p where p.id = p_paciente_id and p.user_id = auth.uid()) then
    raise exception 'Este cartão não é seu.' using errcode = '42501';
  end if;
  insert into public.cartao_pausas (paciente_id, inicio)
  values (p_paciente_id, public._cartao_hoje())
  on conflict (paciente_id) where fim is null do nothing;
end;
$$;

create or replace function public.cartao_retomar(p_paciente_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null
     or not exists (select 1 from public.pacientes p where p.id = p_paciente_id and p.user_id = auth.uid()) then
    raise exception 'Este cartão não é seu.' using errcode = '42501';
  end if;
  update public.cartao_pausas
     set fim = greatest(inicio, public._cartao_hoje())
   where paciente_id = p_paciente_id and fim is null;
end;
$$;

revoke all on function public._cartao_meta() from public, anon, authenticated;
revoke all on function public._cartao_dias_de_pausa() from public, anon, authenticated;
revoke all on function public._cartao_hoje() from public, anon, authenticated;
revoke all on function public._cartao_eventos(uuid, date) from public, anon, authenticated;
revoke all on function public._cartao_meses(uuid, int) from public, anon, authenticated;
revoke all on function public.cartao_cuidado(uuid) from public, anon;
revoke all on function public.cartao_pausar(uuid) from public, anon;
revoke all on function public.cartao_retomar(uuid) from public, anon;
grant execute on function public.cartao_cuidado(uuid) to authenticated;
grant execute on function public.cartao_pausar(uuid) to authenticated;
grant execute on function public.cartao_retomar(uuid) to authenticated;
