-- Bônus do cliente (etapa 1): o cliente ganha bônus por fatos que o servidor confere e troca por café, desconto pequeno,
-- sessão de fidelidade, aula de pilates, fisioterapia ou musculação. A equipe entrega a troca; o administrador define os valores.
--
-- Ideias que seguram o desenho:
--   * Ninguém "marca" bônus. Cada ganho é CALCULADO de fatos que o app já guarda e gravado uma vez só (chave única por fato):
--       carimbo        cada carimbo do cartão de cuidado (até a meta do mês), com o valor da regra;
--       mes_completo   quando o mês fecha a meta de carimbos;
--       mes_sem_faltar mês já encerrado com sessão feita e nenhuma falta (agendamento "faltou" ou sessão "falta");
--       pagamento      dia com pagamento registrado (sessão paga em controle_sessoes ou venda confirmada), até N por mês;
--       nivel          primeira vez que o cliente chega a um nível do cartão (bronze a diamante).
--   * O valor da regra é gravado no lançamento na hora: mudar a regra depois não mexe no que o cliente já ganhou.
--   * Só conta o que aconteceu a partir de bonus_programas.desde (o dia em que o administrador liga o programa). O programa
--     nasce DESLIGADO: nada é gravado e o cliente não vê nada até ligar.
--   * O teto mensal vale para os ganhos recorrentes (carimbo, mês completo, sem faltar, pagamento), não para o nível nem para ajustes.
--   * Livro-razão: bonus_lancamentos nunca é apagado. Ganhos e ajustes positivos viram "lotes" com validade (validade_meses);
--     trocas e ajustes negativos gastam primeiro o lote que vence antes (_bonus_lotes refaz essa conta, em ordem de gravação).
--     Troca cancelada, recusada ou vencida ANULA a retirada: os bônus voltam aos mesmos lotes (não ganham validade nova).
--   * Troca: o cliente pede (os bônus ficam reservados na hora, com um código de 4 letras que vale pedido_validade_dias),
--     a equipe confere o código e marca "entregue" ou recusa. Quem pode entregar: o profissional responsável, o administrador
--     e a recepção da clínica. O saldo e o extrato do cliente só aparecem para o responsável e o administrador (como o cartão).
--   * Quem define o programa: o administrador da clínica (programa da clínica) ou o profissional sem clínica (programa dele).
--     O cliente usa o programa da clínica do profissional dele; sem clínica, o do próprio profissional.
--   * Nenhuma tabela é aberta ao app: tudo passa por funções que conferem quem pergunta.
--
-- Fora desta etapa: convite de amigos e familiares (etapa 2).
--
-- Reverter:
--   drop function public.bonus_do_cliente(uuid), public.bonus_extrato_do_cliente(uuid, int),
--     public.bonus_pedir_troca(uuid, uuid), public.bonus_cancelar_troca(uuid), public.bonus_do_cliente_da_equipe(uuid),
--     public.bonus_ajustar(uuid, int, text), public.bonus_trocas_contagem(), public.bonus_trocas_da_equipe(),
--     public.bonus_entregar_troca(uuid), public.bonus_recusar_troca(uuid, text), public.bonus_programa_obter(),
--     public.bonus_programa_salvar(jsonb), public.bonus_item_salvar(jsonb), public.bonus_rotina_diaria(),
--     public._bonus_nome_mes(date), public._bonus_nome_carimbo(text), public._bonus_inicio_do_periodo(text, date),
--     public._bonus_codigo(uuid), public._bonus_programa_do_paciente(uuid), public._bonus_programa_do_dono(boolean),
--     public._bonus_programa_da_equipe(), public._bonus_trocas_visiveis(), public._bonus_acesso_troca(uuid),
--     public._bonus_sou_dono(uuid), public._bonus_semear_catalogo(uuid), public._bonus_lotes(uuid), public._bonus_saldo(uuid),
--     public._bonus_vencer_pedidos(uuid), public._bonus_sincronizar(uuid), public._bonus_dono_do_cartao(uuid),
--     public._bonus_resumo(uuid), public._bonus_extrato(uuid, int, boolean), public._bonus_json_programa(uuid),
--     public._bonus_json_itens(uuid);
--   drop table public.bonus_lancamentos, public.bonus_trocas, public.bonus_itens, public.bonus_programas;
--   (e: select cron.unschedule('bonus-rotina-diaria'); onde existir o pg_cron)

-- ──────────────────────────────────────────────────────────────
-- 1) Tabelas
-- ──────────────────────────────────────────────────────────────
create table if not exists public.bonus_programas (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid references public.clinicas (id) on delete cascade,
  terapeuta_id uuid references auth.users (id) on delete cascade,
  ativo boolean not null default false,
  desde date,
  validade_meses int not null default 12 check (validade_meses between 1 and 36),
  teto_mensal int not null default 200 check (teto_mensal between 0 and 10000),
  desconto_maximo_pct int not null default 10 check (desconto_maximo_pct between 0 and 100),
  pedido_validade_dias int not null default 7 check (pedido_validade_dias between 1 and 60),
  valor_do_bonus numeric(8, 2) not null default 0.20 check (valor_do_bonus >= 0 and valor_do_bonus <= 1000),
  v_carimbo int not null default 5 check (v_carimbo between 0 and 1000),
  v_mes_completo int not null default 20 check (v_mes_completo between 0 and 1000),
  v_mes_sem_faltar int not null default 15 check (v_mes_sem_faltar between 0 and 1000),
  v_pagamento int not null default 5 check (v_pagamento between 0 and 1000),
  max_pagamentos_mes int not null default 8 check (max_pagamentos_mes between 0 and 100),
  v_nivel_bronze int not null default 50 check (v_nivel_bronze between 0 and 5000),
  v_nivel_prata int not null default 100 check (v_nivel_prata between 0 and 5000),
  v_nivel_ouro int not null default 200 check (v_nivel_ouro between 0 and 5000),
  v_nivel_platina int not null default 300 check (v_nivel_platina between 0 and 5000),
  v_nivel_diamante int not null default 500 check (v_nivel_diamante between 0 and 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bonus_programas_um_dono check ((clinica_id is null) <> (terapeuta_id is null)),
  constraint bonus_programas_ligado_tem_inicio check (not ativo or desde is not null)
);
create unique index if not exists bonus_programas_da_clinica on public.bonus_programas (clinica_id) where clinica_id is not null;
create unique index if not exists bonus_programas_do_profissional on public.bonus_programas (terapeuta_id) where terapeuta_id is not null;

create table if not exists public.bonus_itens (
  id uuid primary key default gen_random_uuid(),
  programa_id uuid not null references public.bonus_programas (id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 2 and 60),
  descricao text check (descricao is null or char_length(descricao) <= 120),
  tipo text not null check (tipo in ('brinde', 'desconto', 'sessao')),
  custo int not null check (custo between 1 and 100000),
  desconto_pct int check (desconto_pct is null or desconto_pct between 1 and 100),
  quem_entrega text not null default 'Recepção' check (char_length(btrim(quem_entrega)) between 2 and 30),
  limite_qtd int check (limite_qtd is null or limite_qtd between 1 and 100),
  limite_periodo text check (limite_periodo is null or limite_periodo in ('mes', 'trimestre', 'semestre')),
  ativo boolean not null default true,
  ordem int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bonus_itens_limite_completo check ((limite_qtd is null) = (limite_periodo is null)),
  constraint bonus_itens_desconto_so_no_desconto check ((tipo = 'desconto') = (desconto_pct is not null))
);
create index if not exists bonus_itens_do_programa on public.bonus_itens (programa_id, ordem);

create table if not exists public.bonus_trocas (
  id uuid primary key default gen_random_uuid(),
  programa_id uuid not null references public.bonus_programas (id) on delete cascade,
  paciente_id uuid not null references public.pacientes (id) on delete cascade,
  item_id uuid references public.bonus_itens (id) on delete set null,
  item_nome text not null,
  item_tipo text not null,
  desconto_pct int,
  quem_entrega text not null,
  custo int not null check (custo > 0),
  codigo text not null,
  status text not null default 'pedido' check (status in ('pedido', 'entregue', 'cancelado', 'recusado', 'vencido')),
  pedido_dia date not null,
  valido_ate date not null,
  criado_em timestamptz not null default now(),
  resolvido_em timestamptz,
  resolvido_dia date,
  resolvido_por uuid references auth.users (id) on delete set null,
  motivo text check (motivo is null or char_length(motivo) <= 120)
);
create unique index if not exists bonus_trocas_codigo_aberto on public.bonus_trocas (programa_id, codigo) where status = 'pedido';
create index if not exists bonus_trocas_do_cliente on public.bonus_trocas (paciente_id, status);
create index if not exists bonus_trocas_do_programa on public.bonus_trocas (programa_id, status, pedido_dia);

create table if not exists public.bonus_lancamentos (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  programa_id uuid not null references public.bonus_programas (id) on delete cascade,
  paciente_id uuid not null references public.pacientes (id) on delete cascade,
  tipo text not null check (tipo in ('ganho', 'troca', 'ajuste')),
  regra text check (regra is null or regra in ('carimbo', 'mes_completo', 'mes_sem_faltar', 'pagamento', 'nivel')),
  chave text,
  valor int not null check (valor <> 0),
  descricao text not null,
  ocorrido_em date not null,
  competencia date not null,
  dia date not null,
  expira_em date,
  troca_id uuid references public.bonus_trocas (id) on delete cascade,
  feito_por uuid references auth.users (id) on delete set null,
  motivo text check (motivo is null or char_length(motivo) <= 200),
  anulado_em timestamptz,
  criado_em timestamptz not null default now(),
  constraint bonus_ganho_completo check (tipo <> 'ganho' or (regra is not null and chave is not null and valor > 0)),
  constraint bonus_troca_completa check (tipo <> 'troca' or (valor < 0 and troca_id is not null)),
  constraint bonus_credito_vence check (valor < 0 or expira_em is not null)
);
create unique index if not exists bonus_ganho_unico on public.bonus_lancamentos (paciente_id, chave) where tipo = 'ganho';
create index if not exists bonus_lancamentos_do_cliente on public.bonus_lancamentos (paciente_id, seq);
create index if not exists bonus_lancamentos_do_mes on public.bonus_lancamentos (programa_id, competencia);
create index if not exists bonus_lancamentos_da_troca on public.bonus_lancamentos (troca_id) where troca_id is not null;

alter table public.bonus_programas enable row level security;
alter table public.bonus_itens enable row level security;
alter table public.bonus_trocas enable row level security;
alter table public.bonus_lancamentos enable row level security;
revoke all on public.bonus_programas, public.bonus_itens, public.bonus_trocas, public.bonus_lancamentos from anon, authenticated;

-- ──────────────────────────────────────────────────────────────
-- 2) Peças pequenas
-- ──────────────────────────────────────────────────────────────
create or replace function public._bonus_nome_mes(p_mes date)
returns text language sql immutable set search_path = public as $$
  select (array['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'])[extract(month from p_mes)::int]
$$;

create or replace function public._bonus_nome_carimbo(p_tipo text)
returns text language sql immutable set search_path = public as $$
  select case p_tipo when 'sessao' then 'sessão' when 'checkin' then 'check-in' when 'treino' then 'treino' when 'myid' then 'MyID refeito' else p_tipo end
$$;

-- Primeiro dia do período de um limite de troca (mês, trimestre ou semestre do calendário).
create or replace function public._bonus_inicio_do_periodo(p_periodo text, p_hoje date)
returns date language sql immutable set search_path = public as $$
  select case p_periodo
    when 'mes' then date_trunc('month', p_hoje)::date
    when 'trimestre' then date_trunc('quarter', p_hoje)::date
    else make_date(extract(year from p_hoje)::int, case when extract(month from p_hoje) <= 6 then 1 else 7 end, 1)
  end
$$;

-- Código de 4 letras que o cliente mostra na recepção (sem letras e números que se confundem).
create or replace function public._bonus_codigo(p_programa uuid)
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  v_letras constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_codigo text;
  v_tentativa int := 0;
begin
  loop
    v_codigo := '';
    for i in 1 .. 4 loop
      v_codigo := v_codigo || substr(v_letras, 1 + floor(random() * length(v_letras))::int, 1);
    end loop;
    exit when not exists (select 1 from public.bonus_trocas t where t.programa_id = p_programa and t.codigo = v_codigo and t.status = 'pedido');
    v_tentativa := v_tentativa + 1;
    if v_tentativa > 50 then raise exception 'codigo_indisponivel' using errcode = 'P0001'; end if;
  end loop;
  return v_codigo;
end;
$$;

-- Programa que vale para o cliente: o da clínica do profissional dele; sem clínica, o do próprio profissional.
create or replace function public._bonus_programa_do_paciente(p_paciente uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  with c as (
    select p.terapeuta_id,
           coalesce(p.clinica_id, public.clinica_do_profissional(p.terapeuta_id),
                    (select cl.id from public.clinicas cl where cl.dono_user_id = p.terapeuta_id limit 1)) as clinica
      from public.pacientes p
     where p.id = p_paciente
  )
  select g.id
    from c
    join public.bonus_programas g
      on (c.clinica is not null and g.clinica_id = c.clinica)
      or (c.clinica is null and g.terapeuta_id = c.terapeuta_id)
   limit 1
$$;

-- Programa de quem está logado como DONO (administrador da clínica ou profissional sem clínica); cria o programa, desligado, se pedirem.
-- Colega de clínica, recepção e cliente não são donos: erro 42501.
create or replace function public._bonus_programa_do_dono(p_criar boolean default false)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clinica uuid;
  v_id uuid;
begin
  if v_uid is null then raise exception 'sem_login' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles pr where pr.user_id = v_uid) then
    raise exception 'so_profissional' using errcode = '42501';
  end if;
  v_clinica := public.clinica_que_administro();
  if v_clinica is not null then
    select g.id into v_id from public.bonus_programas g where g.clinica_id = v_clinica;
    if v_id is null and p_criar then
      insert into public.bonus_programas (clinica_id) values (v_clinica) returning id into v_id;
      perform public._bonus_semear_catalogo(v_id);
    end if;
    return v_id;
  end if;
  if public.clinica_do_profissional(v_uid) is not null or public.clinica_que_recepciono() is not null then
    raise exception 'so_administrador' using errcode = '42501';
  end if;
  select g.id into v_id from public.bonus_programas g where g.terapeuta_id = v_uid;
  if v_id is null and p_criar then
    insert into public.bonus_programas (terapeuta_id) values (v_uid) returning id into v_id;
    perform public._bonus_semear_catalogo(v_id);
  end if;
  return v_id;
end;
$$;

-- Programa que vale para a equipe de quem está logado (dono, colega ou recepção); nulo se ainda não existe.
create or replace function public._bonus_programa_da_equipe()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select g.id
    from public.bonus_programas g
   where g.clinica_id = coalesce(public.clinica_que_agendo(), public.clinica_do_profissional(auth.uid()))
      or (g.terapeuta_id = auth.uid() and coalesce(public.clinica_que_agendo(), public.clinica_do_profissional(auth.uid())) is null)
   limit 1
$$;

-- As trocas que quem está logado pode ver e entregar: dos clientes dele (responsável) ou, para o administrador e a recepção
-- da clínica, dos clientes da clínica que aceitaram o termo atual. Cliente que encerrou o vínculo fica de fora.
create or replace function public._bonus_trocas_visiveis()
returns setof public.bonus_trocas
language sql
stable
security definer
set search_path = public
as $$
  select t.*
    from public.bonus_trocas t
    join public.pacientes p on p.id = t.paciente_id
   where auth.uid() is not null
     and p.vinculo_encerrado_em is null
     and (p.terapeuta_id = auth.uid()
          or (p.clinica_id is not null and p.clinica_id = public.clinica_que_agendo() and public.termo_lgpd_atual_aceito(p.lgpd_versao)))
$$;

create or replace function public._bonus_acesso_troca(p_troca uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public._bonus_trocas_visiveis() v where v.id = p_troca)
$$;

create or replace function public._bonus_sou_dono(p_programa uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.bonus_programas g
     where g.id = p_programa and auth.uid() is not null
       and ((g.clinica_id is not null and g.clinica_id = public.clinica_que_administro())
            or (g.terapeuta_id is not null and g.terapeuta_id = auth.uid()))
  )
$$;

create or replace function public._bonus_semear_catalogo(p_programa uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.bonus_itens (programa_id, nome, descricao, tipo, custo, desconto_pct, quem_entrega, limite_qtd, limite_periodo, ativo, ordem)
  select p_programa, x.nome, x.descricao, x.tipo, x.custo, x.desconto_pct, x.quem_entrega, x.limite_qtd, x.limite_periodo, x.ativo, x.ordem
    from (values
      ('Café', 'na recepção, no dia da sua sessão', 'brinde', 30, null::int, 'Recepção', null::int, null::text, true, 1),
      ('Desconto de 10% numa sessão', 'na próxima cobrança', 'desconto', 100, 10, 'Profissional', 1, 'mes', true, 2),
      ('Sessão de fidelidade', 'uma sessão de cuidado por nossa conta', 'sessao', 300, null, 'Profissional', 1, 'trimestre', true, 3),
      ('Aula de pilates', 'uma aula avulsa', 'sessao', 400, null, 'Pilates', null, null, true, 4),
      ('Sessão de fisioterapia', 'uma sessão com o seu profissional', 'sessao', 500, null, 'Fisioterapia', 1, 'semestre', true, 5),
      ('Aula de musculação', 'uma aula avulsa', 'sessao', 600, null, 'Musculação', null, null, false, 6)
    ) as x (nome, descricao, tipo, custo, desconto_pct, quem_entrega, limite_qtd, limite_periodo, ativo, ordem)
$$;

-- ──────────────────────────────────────────────────────────────
-- 3) Lotes e saldo
-- ──────────────────────────────────────────────────────────────
-- Refaz a conta do cliente na ordem em que os lançamentos foram gravados: cada crédito vira um lote com validade e cada
-- retirada gasta primeiro o lote que vence antes (e que ainda valia no dia da retirada). Devolve os lotes que ainda têm saldo
-- (vencido = já passou da validade).
create or replace function public._bonus_lotes(p_paciente uuid)
returns table (lote_id uuid, restante int, vence_em date, vencido boolean)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_hoje date := public._cartao_hoje();
  v_ids uuid[] := '{}';
  v_rest int[] := '{}';
  v_venc date[] := '{}';
  r record;
  v_falta int;
  v_i int;
  v_n int;
  v_melhor int;
  v_tira int;
begin
  for r in
    select l.id, l.valor, l.expira_em, l.dia
      from public.bonus_lancamentos l
     where l.paciente_id = p_paciente and l.anulado_em is null
     order by l.seq
  loop
    if r.valor > 0 then
      v_ids := v_ids || r.id;
      v_rest := v_rest || r.valor;
      v_venc := v_venc || r.expira_em;
    else
      v_falta := -r.valor;
      v_n := coalesce(array_length(v_ids, 1), 0);
      while v_falta > 0 loop
        v_melhor := null;
        for v_i in 1 .. v_n loop
          if v_rest[v_i] > 0 and v_venc[v_i] >= r.dia and (v_melhor is null or v_venc[v_i] < v_venc[v_melhor]) then
            v_melhor := v_i;
          end if;
        end loop;
        exit when v_melhor is null;
        v_tira := least(v_falta, v_rest[v_melhor]);
        v_rest[v_melhor] := v_rest[v_melhor] - v_tira;
        v_falta := v_falta - v_tira;
      end loop;
    end if;
  end loop;

  return query
    select v_ids[i], v_rest[i], v_venc[i], v_venc[i] < v_hoje
      from generate_series(1, coalesce(array_length(v_ids, 1), 0)) i
     where v_rest[i] > 0
     order by v_venc[i], i;
end;
$$;

create or replace function public._bonus_saldo(p_paciente uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(l.restante) filter (where not l.vencido), 0)::int from public._bonus_lotes(p_paciente) l
$$;

-- ──────────────────────────────────────────────────────────────
-- 4) Pedidos que passaram da validade voltam para o saldo
-- ──────────────────────────────────────────────────────────────
create or replace function public._bonus_vencer_pedidos(p_paciente uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids uuid[];
begin
  with v as (
    update public.bonus_trocas t
       set status = 'vencido', resolvido_em = now(), resolvido_dia = public._cartao_hoje()
     where t.paciente_id = p_paciente and t.status = 'pedido' and t.valido_ate < public._cartao_hoje()
    returning t.id
  )
  select coalesce(array_agg(v.id), '{}') into v_ids from v;
  if coalesce(array_length(v_ids, 1), 0) > 0 then
    update public.bonus_lancamentos l set anulado_em = now() where l.troca_id = any (v_ids) and l.anulado_em is null;
  end if;
end;
$$;

-- ──────────────────────────────────────────────────────────────
-- 5) Ganhos: calculados dos fatos, gravados uma vez só
-- ──────────────────────────────────────────────────────────────
create or replace function public._bonus_sincronizar(p_paciente uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prog uuid := public._bonus_programa_do_paciente(p_paciente);
  g public.bonus_programas;
  v_hoje date := public._cartao_hoje();
  v_mes_atual date := date_trunc('month', public._cartao_hoje())::date;
  v_meta int := public._cartao_meta();
  v_desde date;
  v_carimbo int;
  v_completo int;
  v_semfaltar int;
  v_pagto int;
  v_max_pagto int;
  v_teto int;
  v_validade int;
  v_nivel record;
  v_valor int;
  v_mes date;
  v_dia date;
begin
  if v_prog is null then return; end if;
  select * into g from public.bonus_programas where id = v_prog;
  if not g.ativo or g.desde is null then return; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_paciente::text, 44));

  v_desde := g.desde;
  v_carimbo := g.v_carimbo;
  v_completo := g.v_mes_completo;
  v_semfaltar := g.v_mes_sem_faltar;
  v_pagto := g.v_pagamento;
  v_max_pagto := g.max_pagamentos_mes;
  v_teto := g.teto_mensal;
  v_validade := g.validade_meses;

  insert into public.bonus_lancamentos
    (programa_id, paciente_id, tipo, regra, chave, valor, descricao, ocorrido_em, competencia, dia, expira_em)
  select v_prog, p_paciente, 'ganho', c.regra, c.chave, c.valor, c.descricao, c.ocorrido,
         date_trunc('month', c.ocorrido)::date, v_hoje, (c.ocorrido + make_interval(months => v_validade))::date
    from (
      select x.*,
             coalesce((select sum(l.valor) from public.bonus_lancamentos l
                        where l.paciente_id = p_paciente and l.tipo = 'ganho' and l.regra <> 'nivel'
                          and l.competencia = date_trunc('month', x.ocorrido)::date), 0)
             + sum(x.valor) over (partition by date_trunc('month', x.ocorrido) order by x.ocorrido, x.chave) as acumulado
        from (
          with ev as (
            select e.mes, e.tipo, e.dia from public._cartao_eventos(p_paciente, v_desde) e
          ),
          ord as (
            select ev.mes, ev.tipo, ev.dia, row_number() over (partition by ev.mes order by ev.dia, ev.tipo) as k from ev
          ),
          pagos as (
            select y.dia, row_number() over (partition by date_trunc('month', y.dia) order by y.dia) as rn
              from (
                select distinct z.dia from (
                  select (c2.data_sessao at time zone 'America/Sao_Paulo')::date as dia
                    from public.controle_sessoes c2
                   where c2.paciente_id = p_paciente and c2.status_pagamento = 'pago' and coalesce(c2.valor_cobrado, 0) > 0
                  union all
                  select (v2.data_venda at time zone 'America/Sao_Paulo')::date
                    from public.vendas v2
                   where v2.paciente_id = p_paciente and v2.status = 'confirmado'
                ) z where z.dia >= v_desde and z.dia <= v_hoje
              ) y
          ),
          cand as (
            select 'carimbo'::text as regra,
                   'carimbo|' || to_char(o.mes, 'YYYY-MM') || '|' || o.k as chave,
                   v_carimbo as valor,
                   'Carimbo: ' || public._bonus_nome_carimbo(o.tipo) as descricao,
                   o.dia as ocorrido
              from ord o
             where o.k <= v_meta and v_carimbo > 0
            union all
            select 'mes_completo', 'mes_completo|' || to_char(o.mes, 'YYYY-MM'), v_completo,
                   'Mês completo: ' || public._bonus_nome_mes(o.mes), o.dia
              from ord o
             where o.k = v_meta and v_completo > 0
            union all
            select 'mes_sem_faltar', 'sem_faltar|' || to_char(m.mes, 'YYYY-MM'), v_semfaltar,
                   'Mês sem faltar: ' || public._bonus_nome_mes(m.mes), (m.mes + interval '1 month')::date
              from generate_series(date_trunc('month', v_desde)::timestamp, (v_mes_atual - interval '1 month')::timestamp, interval '1 month') as gs (mes_ts)
              cross join lateral (select gs.mes_ts::date as mes) m
             where v_semfaltar > 0
               and m.mes >= v_desde
               and exists (select 1 from ev where ev.mes = m.mes and ev.tipo = 'sessao')
               and not exists (
                 select 1 from public.agendamentos a
                  where a.paciente_id = p_paciente and a.status = 'faltou'
                    and date_trunc('month', a.data_inicio at time zone 'America/Sao_Paulo')::date = m.mes)
               and not exists (
                 select 1 from public.controle_sessoes c3
                  where c3.paciente_id = p_paciente and c3.status = 'falta'
                    and date_trunc('month', c3.data_sessao at time zone 'America/Sao_Paulo')::date = m.mes)
            union all
            select 'pagamento', 'pagamento|' || to_char(pg.dia, 'YYYY-MM-DD'), v_pagto, 'Pagamento em dia', pg.dia
              from pagos pg
             where v_pagto > 0 and pg.rn <= v_max_pagto
          )
          select cand.* from cand
           where not exists (select 1 from public.bonus_lancamentos l2
                              where l2.paciente_id = p_paciente and l2.tipo = 'ganho' and l2.chave = cand.chave)
        ) x
    ) c
   where c.acumulado <= v_teto
  on conflict (paciente_id, chave) where tipo = 'ganho' do nothing;

  -- Nível novo: vale quando o mês que fechou o nível terminou depois de o programa ligar.
  for v_nivel in
    select a.key as nivel, a.value as mes
      from jsonb_each_text(coalesce(public._cartao_resumo(p_paciente) -> 'alcancados', '{}'::jsonb)) a
  loop
    v_valor := case v_nivel.nivel
      when 'bronze' then g.v_nivel_bronze when 'prata' then g.v_nivel_prata when 'ouro' then g.v_nivel_ouro
      when 'platina' then g.v_nivel_platina when 'diamante' then g.v_nivel_diamante else 0 end;
    continue when v_valor <= 0;
    v_mes := v_nivel.mes::date;
    select e.dia into v_dia
      from public._cartao_eventos(p_paciente, v_mes) e
     where e.mes = v_mes
     order by e.dia, e.tipo
     offset greatest(v_meta - 1, 0) limit 1;
    continue when v_dia is null or v_dia < v_desde;
    insert into public.bonus_lancamentos
      (programa_id, paciente_id, tipo, regra, chave, valor, descricao, ocorrido_em, competencia, dia, expira_em)
    values (v_prog, p_paciente, 'ganho', 'nivel', 'nivel|' || v_nivel.nivel || '|' || to_char(v_mes, 'YYYY-MM'), v_valor,
            'Nível ' || initcap(v_nivel.nivel) || ' alcançado', v_dia, date_trunc('month', v_dia)::date, v_hoje,
            (v_dia + make_interval(months => v_validade))::date)
    on conflict (paciente_id, chave) where tipo = 'ganho' do nothing;
  end loop;
end;
$$;

-- ──────────────────────────────────────────────────────────────
-- 6) App do cliente
-- ──────────────────────────────────────────────────────────────
create or replace function public._bonus_dono_do_cartao(p_paciente uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.pacientes p where p.id = p_paciente and p.user_id = auth.uid() and auth.uid() is not null)
$$;

create or replace function public._bonus_resumo(p_paciente uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prog uuid := public._bonus_programa_do_paciente(p_paciente);
  g public.bonus_programas;
  v_hoje date := public._cartao_hoje();
  v_saldo int;
  v_reservado int;
  v_vence jsonb;
  v_itens jsonb;
  v_pedidos jsonb;
begin
  if v_prog is null then return jsonb_build_object('ativo', false); end if;
  select * into g from public.bonus_programas where id = v_prog;
  if not g.ativo then return jsonb_build_object('ativo', false); end if;

  perform public._bonus_vencer_pedidos(p_paciente);
  perform public._bonus_sincronizar(p_paciente);

  v_saldo := public._bonus_saldo(p_paciente);
  select coalesce(sum(t.custo), 0)::int into v_reservado from public.bonus_trocas t where t.paciente_id = p_paciente and t.status = 'pedido';

  select jsonb_build_object('quando', x.vence_em, 'quantidade', x.qtd)
    into v_vence
    from (
      select l.vence_em, sum(l.restante)::int as qtd
        from public._bonus_lotes(p_paciente) l
       where not l.vencido and l.vence_em - v_hoje <= 60
       group by l.vence_em
       order by l.vence_em
       limit 1
    ) x;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', i.id, 'nome', i.nome, 'descricao', i.descricao, 'tipo', i.tipo, 'custo', i.custo,
           'desconto_pct', i.desconto_pct, 'quem_entrega', i.quem_entrega,
           'limite_qtd', i.limite_qtd, 'limite_periodo', i.limite_periodo,
           'faltam', greatest(i.custo - v_saldo, 0),
           'no_limite', i.limite_qtd is not null and (
             select count(*) from public.bonus_trocas t
              where t.paciente_id = p_paciente and t.item_id = i.id and t.status in ('pedido', 'entregue')
                and t.pedido_dia >= public._bonus_inicio_do_periodo(i.limite_periodo, v_hoje)) >= i.limite_qtd
         ) order by i.ordem, i.custo), '[]'::jsonb)
    into v_itens
    from public.bonus_itens i
   where i.programa_id = v_prog and i.ativo;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', t.id, 'item_nome', t.item_nome, 'item_tipo', t.item_tipo, 'desconto_pct', t.desconto_pct, 'custo', t.custo,
           'codigo', t.codigo, 'valido_ate', t.valido_ate, 'pedido_dia', t.pedido_dia) order by t.criado_em desc), '[]'::jsonb)
    into v_pedidos
    from public.bonus_trocas t
   where t.paciente_id = p_paciente and t.status = 'pedido';

  return jsonb_build_object(
    'ativo', true,
    'saldo', v_saldo,
    'reservado', v_reservado,
    'vencem', v_vence,
    'validade_meses', g.validade_meses,
    'pedido_validade_dias', g.pedido_validade_dias,
    'meta', public._cartao_meta(),
    'regras', jsonb_build_object(
      'carimbo', g.v_carimbo, 'mes_completo', g.v_mes_completo, 'mes_sem_faltar', g.v_mes_sem_faltar,
      'pagamento', g.v_pagamento, 'max_pagamentos_mes', g.max_pagamentos_mes,
      'niveis', jsonb_build_object('bronze', g.v_nivel_bronze, 'prata', g.v_nivel_prata, 'ouro', g.v_nivel_ouro,
                                   'platina', g.v_nivel_platina, 'diamante', g.v_nivel_diamante)),
    'itens', v_itens,
    'pedidos', v_pedidos
  );
end;
$$;

-- Extrato: ganhos, trocas e ajustes (os anulados aparecem apagados) e os lotes que venceram, do mais novo ao mais antigo.
create or replace function public._bonus_extrato(p_paciente uuid, p_limite int, p_com_autor boolean)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(z.item order by z.ordem desc, z.sub desc), '[]'::jsonb)
    from (
      select * from (
        select l.seq::numeric as ordem, 0 as sub,
               jsonb_build_object(
                 'tipo', l.tipo, 'regra', l.regra, 'valor', l.valor, 'descricao', l.descricao,
                 'data', case when l.tipo = 'ganho' then l.ocorrido_em else l.dia end,
                 'anulado', l.anulado_em is not null,
                 'situacao', t.status,
                 'motivo', case when p_com_autor and l.tipo = 'ajuste' then l.motivo end,
                 'feito_por', case when p_com_autor then nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), '') end
               ) as item
          from public.bonus_lancamentos l
          left join public.bonus_trocas t on t.id = l.troca_id
          left join public.profiles pr on pr.user_id = coalesce(l.feito_por, t.resolvido_por)
         where l.paciente_id = p_paciente
        union all
        select extract(epoch from v.vence_em)::numeric * 1000000, 1,
               jsonb_build_object('tipo', 'vencimento', 'regra', null, 'valor', -v.restante,
                                  'descricao', 'Bônus vencidos', 'data', v.vence_em, 'anulado', false, 'situacao', null,
                                  'motivo', null, 'feito_por', null)
          from public._bonus_lotes(p_paciente) v
         where v.vencido
      ) u
      order by u.ordem desc, u.sub desc
      limit greatest(least(coalesce(p_limite, 60), 200), 1)
    ) z
$$;

create or replace function public.bonus_do_cliente(p_paciente_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public._bonus_dono_do_cartao(p_paciente_id) then
    raise exception 'Este cartão não é seu.' using errcode = '42501';
  end if;
  return public._bonus_resumo(p_paciente_id);
end;
$$;

create or replace function public.bonus_extrato_do_cliente(p_paciente_id uuid, p_limite int default 60)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prog uuid;
  v_ativo boolean;
begin
  if not public._bonus_dono_do_cartao(p_paciente_id) then
    raise exception 'Este cartão não é seu.' using errcode = '42501';
  end if;
  v_prog := public._bonus_programa_do_paciente(p_paciente_id);
  select g.ativo into v_ativo from public.bonus_programas g where g.id = v_prog;
  if not coalesce(v_ativo, false) then return '[]'::jsonb; end if;
  return public._bonus_extrato(p_paciente_id, p_limite, false);
end;
$$;

create or replace function public.bonus_pedir_troca(p_paciente_id uuid, p_item_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prog uuid;
  g public.bonus_programas;
  v_item public.bonus_itens;
  v_hoje date := public._cartao_hoje();
  v_saldo int;
  v_troca uuid;
  v_codigo text;
  v_validade date;
begin
  if not public._bonus_dono_do_cartao(p_paciente_id) then
    raise exception 'Este cartão não é seu.' using errcode = '42501';
  end if;
  v_prog := public._bonus_programa_do_paciente(p_paciente_id);
  select * into g from public.bonus_programas where id = v_prog;
  if v_prog is null or not g.ativo then raise exception 'programa_desligado' using errcode = 'P0001'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_paciente_id::text, 44));
  perform public._bonus_vencer_pedidos(p_paciente_id);
  perform public._bonus_sincronizar(p_paciente_id);

  select * into v_item from public.bonus_itens i where i.id = p_item_id and i.programa_id = v_prog and i.ativo;
  if v_item.id is null then raise exception 'item_indisponivel' using errcode = 'P0001'; end if;
  if (select count(*) from public.bonus_trocas t where t.paciente_id = p_paciente_id and t.status = 'pedido') >= 5 then
    raise exception 'muitos_pedidos' using errcode = 'P0001';
  end if;
  if v_item.limite_qtd is not null and (
       select count(*) from public.bonus_trocas t
        where t.paciente_id = p_paciente_id and t.item_id = v_item.id and t.status in ('pedido', 'entregue')
          and t.pedido_dia >= public._bonus_inicio_do_periodo(v_item.limite_periodo, v_hoje)) >= v_item.limite_qtd then
    raise exception 'limite_do_periodo' using errcode = 'P0001';
  end if;
  v_saldo := public._bonus_saldo(p_paciente_id);
  if v_saldo < v_item.custo then raise exception 'saldo_insuficiente' using errcode = 'P0001'; end if;

  v_codigo := public._bonus_codigo(v_prog);
  v_validade := v_hoje + g.pedido_validade_dias;
  insert into public.bonus_trocas (programa_id, paciente_id, item_id, item_nome, item_tipo, desconto_pct, quem_entrega, custo,
                                   codigo, pedido_dia, valido_ate)
    values (v_prog, p_paciente_id, v_item.id, v_item.nome, v_item.tipo, v_item.desconto_pct, v_item.quem_entrega, v_item.custo,
            v_codigo, v_hoje, v_validade)
    returning id into v_troca;
  insert into public.bonus_lancamentos (programa_id, paciente_id, tipo, valor, descricao, ocorrido_em, competencia, dia, troca_id)
    values (v_prog, p_paciente_id, 'troca', -v_item.custo, 'Troca: ' || v_item.nome, v_hoje, date_trunc('month', v_hoje)::date, v_hoje, v_troca);

  return jsonb_build_object('id', v_troca, 'codigo', v_codigo, 'item_nome', v_item.nome, 'item_tipo', v_item.tipo,
                            'desconto_pct', v_item.desconto_pct, 'custo', v_item.custo, 'pedido_dia', v_hoje,
                            'valido_ate', v_validade, 'saldo', public._bonus_saldo(p_paciente_id));
end;
$$;

create or replace function public.bonus_cancelar_troca(p_troca_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  t public.bonus_trocas;
begin
  select * into t from public.bonus_trocas x where x.id = p_troca_id for update;
  if t.id is null or not public._bonus_dono_do_cartao(t.paciente_id) then
    raise exception 'Este pedido não é seu.' using errcode = '42501';
  end if;
  if t.status <> 'pedido' then raise exception 'troca_ja_resolvida' using errcode = 'P0001'; end if;
  update public.bonus_trocas set status = 'cancelado', resolvido_em = now(), resolvido_dia = public._cartao_hoje(), resolvido_por = auth.uid() where id = t.id;
  update public.bonus_lancamentos set anulado_em = now() where troca_id = t.id and anulado_em is null;
  return jsonb_build_object('status', 'cancelado', 'saldo', public._bonus_saldo(t.paciente_id));
end;
$$;

-- ──────────────────────────────────────────────────────────────
-- 7) Equipe: saldo do cliente e ajuste manual
-- ──────────────────────────────────────────────────────────────
create or replace function public.bonus_do_cliente_da_equipe(p_paciente_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_resumo jsonb;
  v_prog uuid;
  g public.bonus_programas;
begin
  if auth.uid() is null or not public._cartao_acesso_equipe(p_paciente_id) then
    raise exception 'Este cartão não está disponível para você.' using errcode = '42501';
  end if;
  v_resumo := public._bonus_resumo(p_paciente_id);
  if not coalesce((v_resumo ->> 'ativo')::boolean, false) then return jsonb_build_object('ativo', false); end if;
  v_prog := public._bonus_programa_do_paciente(p_paciente_id);
  select * into g from public.bonus_programas where id = v_prog;
  return jsonb_build_object(
    'ativo', true,
    'saldo', v_resumo -> 'saldo',
    'reservado', v_resumo -> 'reservado',
    'vencem', v_resumo -> 'vencem',
    'pedidos', v_resumo -> 'pedidos',
    'pode_ajustar', public._bonus_sou_dono(v_prog),
    'extrato', public._bonus_extrato(p_paciente_id, 20, true)
  );
end;
$$;

create or replace function public.bonus_ajustar(p_paciente_id uuid, p_valor int, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prog uuid;
  g public.bonus_programas;
  v_hoje date := public._cartao_hoje();
  v_motivo text := btrim(coalesce(p_motivo, ''));
begin
  if auth.uid() is null or not public._cartao_acesso_equipe(p_paciente_id) then
    raise exception 'Este cartão não está disponível para você.' using errcode = '42501';
  end if;
  v_prog := public._bonus_programa_do_paciente(p_paciente_id);
  select * into g from public.bonus_programas where id = v_prog;
  if v_prog is null or not public._bonus_sou_dono(v_prog) then
    raise exception 'so_o_dono_do_programa' using errcode = '42501';
  end if;
  if not g.ativo then raise exception 'programa_desligado' using errcode = 'P0001'; end if;
  if p_valor is null or p_valor = 0 or abs(p_valor) > 5000 then raise exception 'valor_invalido' using errcode = '22023'; end if;
  if char_length(v_motivo) < 5 or char_length(v_motivo) > 200 then raise exception 'motivo_obrigatorio' using errcode = '22023'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_paciente_id::text, 44));
  perform public._bonus_vencer_pedidos(p_paciente_id);
  perform public._bonus_sincronizar(p_paciente_id);
  if p_valor < 0 and public._bonus_saldo(p_paciente_id) < -p_valor then
    raise exception 'saldo_insuficiente' using errcode = 'P0001';
  end if;

  insert into public.bonus_lancamentos (programa_id, paciente_id, tipo, valor, descricao, ocorrido_em, competencia, dia, expira_em, feito_por, motivo)
    values (v_prog, p_paciente_id, 'ajuste', p_valor, case when p_valor > 0 then 'Ajuste da equipe: bônus a mais' else 'Ajuste da equipe: bônus a menos' end,
            v_hoje, date_trunc('month', v_hoje)::date, v_hoje,
            case when p_valor > 0 then (v_hoje + make_interval(months => g.validade_meses))::date end,
            auth.uid(), v_motivo);
  return jsonb_build_object('saldo', public._bonus_saldo(p_paciente_id));
end;
$$;

-- ──────────────────────────────────────────────────────────────
-- 8) Equipe: trocas para entregar
-- ──────────────────────────────────────────────────────────────
create or replace function public.bonus_trocas_contagem()
returns int
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::int from public._bonus_trocas_visiveis() t where t.status = 'pedido' and t.valido_ate >= public._cartao_hoje()
$$;

create or replace function public.bonus_trocas_da_equipe()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_hoje date := public._cartao_hoje();
  v_mes date := date_trunc('month', public._cartao_hoje())::date;
  v_equipe uuid := public._bonus_programa_da_equipe();
  v_dono uuid;
  g public.bonus_programas;
  r record;
  v_pendentes jsonb;
  v_recentes jsonb;
  v_entregues_mes int;
  v_bonus_mes int;
  v_por_item jsonb;
  v_circulacao int;
begin
  if v_uid is null then raise exception 'sem_login' using errcode = '42501'; end if;
  begin
    v_dono := public._bonus_programa_do_dono(false);
  exception when sqlstate '42501' then
    v_dono := null;
  end;

  for r in select distinct t.paciente_id from public._bonus_trocas_visiveis() t where t.status = 'pedido' and t.valido_ate < v_hoje loop
    perform public._bonus_vencer_pedidos(r.paciente_id);
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', t.id, 'paciente_id', t.paciente_id,
           'paciente_nome', btrim(p.nome || ' ' || coalesce(p.sobrenome, '')),
           'profissional_nome', nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), ''),
           'item_nome', t.item_nome, 'item_tipo', t.item_tipo, 'desconto_pct', t.desconto_pct, 'quem_entrega', t.quem_entrega,
           'custo', t.custo, 'codigo', t.codigo, 'pedido_em', t.criado_em, 'valido_ate', t.valido_ate
         ) order by t.criado_em), '[]'::jsonb)
    into v_pendentes
    from public._bonus_trocas_visiveis() t
    join public.pacientes p on p.id = t.paciente_id
    left join public.profiles pr on pr.user_id = p.terapeuta_id
   where t.status = 'pedido';

  select coalesce(jsonb_agg(x.item order by x.quando desc), '[]'::jsonb)
    into v_recentes
    from (
      select t.resolvido_em as quando,
             jsonb_build_object(
               'id', t.id, 'paciente_nome', btrim(p.nome || ' ' || coalesce(p.sobrenome, '')),
               'item_nome', t.item_nome, 'item_tipo', t.item_tipo, 'desconto_pct', t.desconto_pct, 'custo', t.custo,
               'status', t.status, 'resolvido_em', t.resolvido_em,
               'resolvido_por', nullif(btrim(coalesce(rp.nome, '') || ' ' || coalesce(rp.sobrenome, '')), ''),
               'papel', case when t.resolvido_por is null then null
                             when exists (select 1 from public.clinica_membros m where m.user_id = t.resolvido_por and m.papel = 'recepcao' and m.status = 'ativo')
                               then 'recepcao' else 'profissional' end) as item
        from public._bonus_trocas_visiveis() t
        join public.pacientes p on p.id = t.paciente_id
        left join public.profiles rp on rp.user_id = t.resolvido_por
       where t.status = 'entregue'
       order by t.resolvido_em desc
       limit 10
    ) x;

  select count(*)::int, coalesce(sum(t.custo), 0)::int
    into v_entregues_mes, v_bonus_mes
    from public._bonus_trocas_visiveis() t
   where t.status = 'entregue' and t.resolvido_dia >= v_mes;

  select coalesce(jsonb_object_agg(x.item_nome, x.n), '{}'::jsonb)
    into v_por_item
    from (
      select t.item_nome, count(*)::int as n
        from public._bonus_trocas_visiveis() t
       where t.status = 'entregue' and t.resolvido_dia >= v_mes
       group by t.item_nome
    ) x;

  v_circulacao := null;
  if v_dono is not null then
    select coalesce(sum(public._bonus_saldo(q.paciente_id)), 0)::int into v_circulacao
      from (select distinct l.paciente_id from public.bonus_lancamentos l where l.programa_id = v_dono) q;
  end if;
  if v_equipe is not null then select * into g from public.bonus_programas where id = v_equipe; end if;

  return jsonb_build_object(
    'programa_existe', v_equipe is not null,
    'programa_ativo', coalesce(g.ativo, false),
    'e_dono', v_dono is not null,
    'pendentes', v_pendentes,
    'recentes', v_recentes,
    'resumo', jsonb_build_object(
      'para_entregar', jsonb_array_length(v_pendentes),
      'entregues_no_mes', v_entregues_mes,
      'bonus_entregues_no_mes', v_bonus_mes,
      'por_item', v_por_item,
      'em_circulacao', v_circulacao,
      'valor_do_bonus', case when v_dono is not null then g.valor_do_bonus end
    )
  );
end;
$$;

create or replace function public.bonus_entregar_troca(p_troca_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  t public.bonus_trocas;
begin
  if auth.uid() is null or not public._bonus_acesso_troca(p_troca_id) then
    raise exception 'Esta troca não está disponível para você.' using errcode = '42501';
  end if;
  select * into t from public.bonus_trocas x where x.id = p_troca_id for update;
  if t.status <> 'pedido' then raise exception 'troca_ja_resolvida' using errcode = 'P0001'; end if;
  if t.valido_ate < public._cartao_hoje() then
    perform public._bonus_vencer_pedidos(t.paciente_id);
    raise exception 'pedido_vencido' using errcode = 'P0001';
  end if;
  update public.bonus_trocas set status = 'entregue', resolvido_em = now(), resolvido_dia = public._cartao_hoje(), resolvido_por = auth.uid() where id = t.id;
  return jsonb_build_object('status', 'entregue');
end;
$$;

create or replace function public.bonus_recusar_troca(p_troca_id uuid, p_motivo text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  t public.bonus_trocas;
begin
  if auth.uid() is null or not public._bonus_acesso_troca(p_troca_id) then
    raise exception 'Esta troca não está disponível para você.' using errcode = '42501';
  end if;
  select * into t from public.bonus_trocas x where x.id = p_troca_id for update;
  if t.status <> 'pedido' then raise exception 'troca_ja_resolvida' using errcode = 'P0001'; end if;
  update public.bonus_trocas
     set status = 'recusado', resolvido_em = now(), resolvido_dia = public._cartao_hoje(), resolvido_por = auth.uid(), motivo = nullif(left(btrim(coalesce(p_motivo, '')), 120), '')
   where id = t.id;
  update public.bonus_lancamentos set anulado_em = now() where troca_id = t.id and anulado_em is null;
  return jsonb_build_object('status', 'recusado');
end;
$$;

-- ──────────────────────────────────────────────────────────────
-- 9) Administrador (ou profissional sem clínica): regras e catálogo
-- ──────────────────────────────────────────────────────────────
create or replace function public._bonus_json_programa(p_programa uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
           'id', g.id, 'ativo', g.ativo, 'desde', g.desde,
           'validade_meses', g.validade_meses, 'teto_mensal', g.teto_mensal, 'desconto_maximo_pct', g.desconto_maximo_pct,
           'pedido_validade_dias', g.pedido_validade_dias, 'valor_do_bonus', g.valor_do_bonus,
           'v_carimbo', g.v_carimbo, 'v_mes_completo', g.v_mes_completo, 'v_mes_sem_faltar', g.v_mes_sem_faltar,
           'v_pagamento', g.v_pagamento, 'max_pagamentos_mes', g.max_pagamentos_mes,
           'v_nivel_bronze', g.v_nivel_bronze, 'v_nivel_prata', g.v_nivel_prata, 'v_nivel_ouro', g.v_nivel_ouro,
           'v_nivel_platina', g.v_nivel_platina, 'v_nivel_diamante', g.v_nivel_diamante,
           'meta', public._cartao_meta())
    from public.bonus_programas g where g.id = p_programa
$$;

create or replace function public._bonus_json_itens(p_programa uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', i.id, 'nome', i.nome, 'descricao', i.descricao, 'tipo', i.tipo, 'custo', i.custo, 'desconto_pct', i.desconto_pct,
           'quem_entrega', i.quem_entrega, 'limite_qtd', i.limite_qtd, 'limite_periodo', i.limite_periodo,
           'ativo', i.ativo, 'ordem', i.ordem) order by i.ordem, i.custo), '[]'::jsonb)
    from public.bonus_itens i where i.programa_id = p_programa
$$;

create or replace function public.bonus_programa_obter()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prog uuid := public._bonus_programa_do_dono(true);
begin
  return jsonb_build_object('programa', public._bonus_json_programa(v_prog), 'itens', public._bonus_json_itens(v_prog));
end;
$$;

-- Salva as regras gerais. Cada campo ausente continua como está. Ligar o programa grava o dia de hoje como início: o que
-- aconteceu antes não vale.
create or replace function public.bonus_programa_salvar(p_dados jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prog uuid := public._bonus_programa_do_dono(false);
  g public.bonus_programas;
  v_ativo boolean;
  v_desconto_max int;
begin
  if v_prog is null then raise exception 'programa_inexistente' using errcode = 'P0001'; end if;
  if p_dados is null or jsonb_typeof(p_dados) <> 'object' then raise exception 'dados_invalidos' using errcode = '22023'; end if;
  select * into g from public.bonus_programas where id = v_prog for update;

  v_ativo := coalesce((p_dados ->> 'ativo')::boolean, g.ativo);
  v_desconto_max := coalesce((p_dados ->> 'desconto_maximo_pct')::int, g.desconto_maximo_pct);
  if exists (select 1 from public.bonus_itens i where i.programa_id = v_prog and i.ativo and i.desconto_pct > v_desconto_max) then
    raise exception 'desconto_acima_do_maximo' using errcode = '22023';
  end if;

  begin
    update public.bonus_programas set
      ativo = v_ativo,
      desde = case when v_ativo and not g.ativo then public._cartao_hoje() when v_ativo then g.desde else g.desde end,
      validade_meses = coalesce((p_dados ->> 'validade_meses')::int, validade_meses),
      teto_mensal = coalesce((p_dados ->> 'teto_mensal')::int, teto_mensal),
      desconto_maximo_pct = v_desconto_max,
      pedido_validade_dias = coalesce((p_dados ->> 'pedido_validade_dias')::int, pedido_validade_dias),
      valor_do_bonus = coalesce((p_dados ->> 'valor_do_bonus')::numeric, valor_do_bonus),
      v_carimbo = coalesce((p_dados ->> 'v_carimbo')::int, v_carimbo),
      v_mes_completo = coalesce((p_dados ->> 'v_mes_completo')::int, v_mes_completo),
      v_mes_sem_faltar = coalesce((p_dados ->> 'v_mes_sem_faltar')::int, v_mes_sem_faltar),
      v_pagamento = coalesce((p_dados ->> 'v_pagamento')::int, v_pagamento),
      max_pagamentos_mes = coalesce((p_dados ->> 'max_pagamentos_mes')::int, max_pagamentos_mes),
      v_nivel_bronze = coalesce((p_dados ->> 'v_nivel_bronze')::int, v_nivel_bronze),
      v_nivel_prata = coalesce((p_dados ->> 'v_nivel_prata')::int, v_nivel_prata),
      v_nivel_ouro = coalesce((p_dados ->> 'v_nivel_ouro')::int, v_nivel_ouro),
      v_nivel_platina = coalesce((p_dados ->> 'v_nivel_platina')::int, v_nivel_platina),
      v_nivel_diamante = coalesce((p_dados ->> 'v_nivel_diamante')::int, v_nivel_diamante),
      updated_at = now()
    where id = v_prog;
  exception
    when check_violation or invalid_text_representation or numeric_value_out_of_range then
      raise exception 'valor_invalido' using errcode = '22023';
  end;
  return jsonb_build_object('programa', public._bonus_json_programa(v_prog), 'itens', public._bonus_json_itens(v_prog));
end;
$$;

-- Cria (sem "id") ou altera (com "id") um item do catálogo. Desligar é "ativo": false; item nunca é apagado.
create or replace function public.bonus_item_salvar(p_item jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prog uuid := public._bonus_programa_do_dono(false);
  g public.bonus_programas;
  v_id uuid;
  v_nome text;
  v_tipo text;
  v_custo int;
  v_pct int;
  v_qtd int;
  v_periodo text;
  v_quem text;
  v_desc text;
  v_ativo boolean;
  v_ordem int;
  v_atual public.bonus_itens;
begin
  if v_prog is null then raise exception 'programa_inexistente' using errcode = 'P0001'; end if;
  if p_item is null or jsonb_typeof(p_item) <> 'object' then raise exception 'dados_invalidos' using errcode = '22023'; end if;
  select * into g from public.bonus_programas where id = v_prog;

  begin
    v_id := nullif(p_item ->> 'id', '')::uuid;
    if v_id is not null then
      select * into v_atual from public.bonus_itens i where i.id = v_id and i.programa_id = v_prog;
      if v_atual.id is null then raise exception 'item_inexistente' using errcode = 'P0001'; end if;
    end if;
    v_nome := btrim(coalesce(p_item ->> 'nome', v_atual.nome));
    v_tipo := coalesce(p_item ->> 'tipo', v_atual.tipo);
    v_custo := coalesce((p_item ->> 'custo')::int, v_atual.custo);
    v_pct := case when p_item ? 'desconto_pct' then nullif(p_item ->> 'desconto_pct', '')::int else v_atual.desconto_pct end;
    v_qtd := case when p_item ? 'limite_qtd' then nullif(p_item ->> 'limite_qtd', '')::int else v_atual.limite_qtd end;
    v_periodo := case when p_item ? 'limite_periodo' then nullif(p_item ->> 'limite_periodo', '') else v_atual.limite_periodo end;
    v_quem := btrim(coalesce(p_item ->> 'quem_entrega', v_atual.quem_entrega, 'Recepção'));
    v_desc := case when p_item ? 'descricao' then nullif(btrim(p_item ->> 'descricao'), '') else v_atual.descricao end;
    v_ativo := coalesce((p_item ->> 'ativo')::boolean, v_atual.ativo, true);
    v_ordem := coalesce((p_item ->> 'ordem')::int, v_atual.ordem, (select coalesce(max(i.ordem), 0) + 1 from public.bonus_itens i where i.programa_id = v_prog));

    if v_tipo <> 'desconto' then v_pct := null; end if;
    if v_tipo = 'desconto' and (v_pct is null or v_pct > g.desconto_maximo_pct) then
      raise exception 'desconto_acima_do_maximo' using errcode = '22023';
    end if;
    if v_qtd is null or v_periodo is null then v_qtd := null; v_periodo := null; end if;

    if v_id is null then
      insert into public.bonus_itens (programa_id, nome, descricao, tipo, custo, desconto_pct, quem_entrega, limite_qtd, limite_periodo, ativo, ordem)
        values (v_prog, v_nome, v_desc, v_tipo, v_custo, v_pct, v_quem, v_qtd, v_periodo, v_ativo, v_ordem)
        returning id into v_id;
    else
      update public.bonus_itens
         set nome = v_nome, descricao = v_desc, tipo = v_tipo, custo = v_custo, desconto_pct = v_pct, quem_entrega = v_quem,
             limite_qtd = v_qtd, limite_periodo = v_periodo, ativo = v_ativo, ordem = v_ordem, updated_at = now()
       where id = v_id;
    end if;
  exception
    when check_violation or invalid_text_representation or numeric_value_out_of_range then
      raise exception 'valor_invalido' using errcode = '22023';
  end;
  return jsonb_build_object('id', v_id, 'itens', public._bonus_json_itens(v_prog));
end;
$$;

-- ──────────────────────────────────────────────────────────────
-- 10) Rotina diária: põe os ganhos em dia e vence pedidos antigos (só o agendador do banco chama)
-- ──────────────────────────────────────────────────────────────
create or replace function public.bonus_rotina_diaria()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_clientes int := 0;
  v_falhas int := 0;
begin
  for r in
    select p.id as paciente_id
      from public.bonus_programas g
      join public.pacientes p on public._bonus_programa_do_paciente(p.id) = g.id
     where g.ativo and p.ativo is not false and p.vinculo_encerrado_em is null
  loop
    begin
      perform public._bonus_vencer_pedidos(r.paciente_id);
      perform public._bonus_sincronizar(r.paciente_id);
      v_clientes := v_clientes + 1;
    exception when others then
      v_falhas := v_falhas + 1;
      raise warning 'bonus_rotina_diaria: cliente % falhou: %', r.paciente_id, sqlerrm;
    end;
  end loop;
  return jsonb_build_object('clientes', v_clientes, 'falhas', v_falhas);
end;
$$;

do $agendar$
begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobname) from cron.job where jobname = 'bonus-rotina-diaria';
    perform cron.schedule('bonus-rotina-diaria', '41 6 * * *', 'select public.bonus_rotina_diaria();');
  end if;
end
$agendar$;

-- ──────────────────────────────────────────────────────────────
-- 11) Permissões
-- ──────────────────────────────────────────────────────────────
revoke all on function public._bonus_nome_mes(date) from public, anon, authenticated;
revoke all on function public._bonus_nome_carimbo(text) from public, anon, authenticated;
revoke all on function public._bonus_inicio_do_periodo(text, date) from public, anon, authenticated;
revoke all on function public._bonus_codigo(uuid) from public, anon, authenticated;
revoke all on function public._bonus_programa_do_paciente(uuid) from public, anon, authenticated;
revoke all on function public._bonus_programa_do_dono(boolean) from public, anon, authenticated;
revoke all on function public._bonus_programa_da_equipe() from public, anon, authenticated;
revoke all on function public._bonus_trocas_visiveis() from public, anon, authenticated;
revoke all on function public._bonus_acesso_troca(uuid) from public, anon, authenticated;
revoke all on function public._bonus_sou_dono(uuid) from public, anon, authenticated;
revoke all on function public._bonus_semear_catalogo(uuid) from public, anon, authenticated;
revoke all on function public._bonus_lotes(uuid) from public, anon, authenticated;
revoke all on function public._bonus_saldo(uuid) from public, anon, authenticated;
revoke all on function public._bonus_vencer_pedidos(uuid) from public, anon, authenticated;
revoke all on function public._bonus_sincronizar(uuid) from public, anon, authenticated;
revoke all on function public._bonus_dono_do_cartao(uuid) from public, anon, authenticated;
revoke all on function public._bonus_resumo(uuid) from public, anon, authenticated;
revoke all on function public._bonus_extrato(uuid, int, boolean) from public, anon, authenticated;
revoke all on function public._bonus_json_programa(uuid) from public, anon, authenticated;
revoke all on function public._bonus_json_itens(uuid) from public, anon, authenticated;
revoke all on function public.bonus_rotina_diaria() from public, anon, authenticated;

revoke all on function public.bonus_do_cliente(uuid) from public, anon;
revoke all on function public.bonus_extrato_do_cliente(uuid, int) from public, anon;
revoke all on function public.bonus_pedir_troca(uuid, uuid) from public, anon;
revoke all on function public.bonus_cancelar_troca(uuid) from public, anon;
revoke all on function public.bonus_do_cliente_da_equipe(uuid) from public, anon;
revoke all on function public.bonus_ajustar(uuid, int, text) from public, anon;
revoke all on function public.bonus_trocas_contagem() from public, anon;
revoke all on function public.bonus_trocas_da_equipe() from public, anon;
revoke all on function public.bonus_entregar_troca(uuid) from public, anon;
revoke all on function public.bonus_recusar_troca(uuid, text) from public, anon;
revoke all on function public.bonus_programa_obter() from public, anon;
revoke all on function public.bonus_programa_salvar(jsonb) from public, anon;
revoke all on function public.bonus_item_salvar(jsonb) from public, anon;
grant execute on function public.bonus_do_cliente(uuid) to authenticated;
grant execute on function public.bonus_extrato_do_cliente(uuid, int) to authenticated;
grant execute on function public.bonus_pedir_troca(uuid, uuid) to authenticated;
grant execute on function public.bonus_cancelar_troca(uuid) to authenticated;
grant execute on function public.bonus_do_cliente_da_equipe(uuid) to authenticated;
grant execute on function public.bonus_ajustar(uuid, int, text) to authenticated;
grant execute on function public.bonus_trocas_contagem() to authenticated;
grant execute on function public.bonus_trocas_da_equipe() to authenticated;
grant execute on function public.bonus_entregar_troca(uuid) to authenticated;
grant execute on function public.bonus_recusar_troca(uuid, text) to authenticated;
grant execute on function public.bonus_programa_obter() to authenticated;
grant execute on function public.bonus_programa_salvar(jsonb) to authenticated;
grant execute on function public.bonus_item_salvar(jsonb) to authenticated;
