-- Bônus do cliente (etapa 2): convidar amigos e familiares.
-- O cliente que já faz o cuidado convida pessoas do círculo dele por um link pessoal. Quando a pessoa convidada se cadastra e faz
-- a primeira sessão, quem convidou ganha bônus e a pessoa convidada também (boas-vindas).
--
-- Ideias que seguram o desenho:
--   * Tudo nasce DESLIGADO: bonus_programas.convites_ativo é separado do liga/desliga do programa. Desligado, o link não vale,
--     nada é gravado e o cliente não vê a aba "Convidar".
--   * O convite só vale quando o cadastro é de uma pessoa NOVA. A função de cadastro (só a Edge Function, com a chave de serviço)
--     recusa em silêncio, sem avisar quem convidou: mesma pessoa (e-mail ou conta iguais), telefone de quem convidou num convite de
--     "amigo" (família divide telefone, então "familiar" pode), quem já era cliente da mesma equipe (e-mail igual, ou telefone igual
--     com nome parecido), quem já usou outro convite, equipe diferente, quem convidou sem direito (programa ou convites
--     desligados, vínculo encerrado, sem sessão feita quando o administrador exige).
--   * Quem pagou o quê é CALCULADO e gravado uma vez só (chave única por convite no livro-razão):
--       convite       para quem convidou, quando a pessoa convidada faz a primeira sessão (e, se o administrador quiser, paga);
--       boas_vindas   para a pessoa convidada, no mesmo dia.
--     Se quem convidou já chegou ao limite de convites premiados do mês, o convite fica "em_fila" e é pago no mês seguinte.
--     As boas-vindas da pessoa convidada NÃO esperam a fila.
--   * Esses dois ganhos não contam no teto mensal dos ganhos recorrentes (como o nível).
--   * O convite vale convite_validade_dias a partir do cadastro; passou disso sem a primeira sessão, vence.
--   * A equipe pode registrar quem indicou (amigo que esqueceu o link), só ANTES da primeira sessão, com motivo e o nome de quem
--     registrou. Cliente nunca vê sobrenome, telefone, e-mail nem nada de saúde de quem foi convidado: só o primeiro nome, e só se
--     a pessoa deixou (nome_visivel).
--   * Nenhuma tabela é aberta ao app: tudo passa por funções que conferem quem pergunta. As duas funções do cadastro público são
--     só da service role.
--
-- Reverter:
--   drop function public.bonus_convite_resolver(text), public.bonus_convite_registrar_cadastro(text, uuid, text, boolean),
--     public.bonus_convites_do_cliente(uuid), public.bonus_convites_da_equipe(), public.bonus_convite_da_equipe(uuid),
--     public.bonus_convite_buscar(text, text), public.bonus_convite_registrar_indicacao(uuid, uuid, text, text),
--     public.bonus_convite_cancelar(uuid, text), public._bonus_convites_visiveis(), public._bonus_vejo_paciente(uuid),
--     public._bonus_convite_apurar(uuid), public._bonus_convites_do_convidador(uuid), public._bonus_convite_do_convidado_apurar(uuid),
--     public._bonus_convite_motivo(uuid), public._bonus_convite_codigo_do(uuid), public._bonus_ja_fez_sessao(uuid),
--     public._bonus_primeira_sessao(uuid), public._bonus_ja_pagou(uuid), public._bonus_primeiro_nome(text);
--   (e refazer _bonus_sincronizar, _bonus_resumo, _bonus_json_programa, bonus_programa_salvar e bonus_rotina_diaria da migração
--    20261224150000_bonus_do_cliente.sql; depois: alter table public.bonus_lancamentos drop column convite_id;
--    drop table public.bonus_convites, public.bonus_convite_codigos; alter table public.bonus_programas drop column convites_ativo,
--    drop column v_convite_amigo, drop column v_convite_familiar, drop column v_convite_convidado, drop column convite_quando,
--    drop column convites_por_mes, drop column convite_validade_dias, drop column convite_exige_sessao;
--    e voltar o check de regra de bonus_lancamentos para a lista da etapa 1)

-- ──────────────────────────────────────────────────────────────
-- 1) Regras do programa e tabelas
-- ──────────────────────────────────────────────────────────────
alter table public.bonus_programas
  add column if not exists convites_ativo boolean not null default false,
  add column if not exists v_convite_amigo int not null default 100 check (v_convite_amigo between 0 and 1000),
  add column if not exists v_convite_familiar int not null default 100 check (v_convite_familiar between 0 and 1000),
  add column if not exists v_convite_convidado int not null default 50 check (v_convite_convidado between 0 and 1000),
  add column if not exists convite_quando text not null default 'atendida' check (convite_quando in ('atendida', 'atendida_paga')),
  add column if not exists convites_por_mes int not null default 5 check (convites_por_mes between 1 and 50),
  add column if not exists convite_validade_dias int not null default 60 check (convite_validade_dias between 7 and 365),
  add column if not exists convite_exige_sessao boolean not null default true;

create table if not exists public.bonus_convite_codigos (
  paciente_id uuid primary key references public.pacientes (id) on delete cascade,
  codigo text not null unique check (codigo ~ '^[A-HJ-NP-Z2-9]{6}$'),
  criado_em timestamptz not null default now()
);

create table if not exists public.bonus_convites (
  id uuid primary key default gen_random_uuid(),
  convidador_id uuid not null references public.pacientes (id) on delete cascade,
  convidado_id uuid not null unique references public.pacientes (id) on delete cascade,
  tipo text not null check (tipo in ('amigo', 'familiar')),
  origem text not null check (origem in ('link', 'equipe')),
  situacao text not null default 'aguardando' check (situacao in ('aguardando', 'em_fila', 'concluido', 'vencido', 'cancelado')),
  nome_visivel boolean not null default false,
  criado_em timestamptz not null default now(),
  valido_ate date not null,
  primeira_sessao_em date,
  concluido_em date,
  registrado_por uuid references auth.users (id) on delete set null,
  motivo text check (motivo is null or char_length(motivo) <= 120),
  cancelado_em timestamptz,
  cancelado_por uuid references auth.users (id) on delete set null,
  cancelado_motivo text check (cancelado_motivo is null or char_length(cancelado_motivo) <= 120),
  constraint bonus_convites_pessoas_diferentes check (convidador_id <> convidado_id),
  constraint bonus_convites_equipe_tem_motivo check (origem <> 'equipe' or motivo is not null),
  constraint bonus_convites_concluido_tem_dia check (situacao <> 'concluido' or concluido_em is not null)
);
create index if not exists bonus_convites_do_convidador on public.bonus_convites (convidador_id, situacao);
create index if not exists bonus_convites_abertos on public.bonus_convites (valido_ate) where situacao in ('aguardando', 'em_fila');

alter table public.bonus_lancamentos add column if not exists convite_id uuid references public.bonus_convites (id) on delete set null;
create index if not exists bonus_lancamentos_do_convite on public.bonus_lancamentos (convite_id) where convite_id is not null;

alter table public.bonus_lancamentos drop constraint if exists bonus_lancamentos_regra_check;
alter table public.bonus_lancamentos add constraint bonus_lancamentos_regra_check
  check (regra is null or regra in ('carimbo', 'mes_completo', 'mes_sem_faltar', 'pagamento', 'nivel', 'convite', 'boas_vindas'));

alter table public.bonus_convite_codigos enable row level security;
alter table public.bonus_convites enable row level security;
revoke all on public.bonus_convite_codigos, public.bonus_convites from anon, authenticated;

-- ──────────────────────────────────────────────────────────────
-- 2) Peças pequenas
-- ──────────────────────────────────────────────────────────────
-- Os nomes de cliente ficam em MAIÚSCULO e sem acento no banco; para mostrar ao cliente, só o primeiro nome com a inicial maiúscula.
create or replace function public._bonus_primeiro_nome(p_nome text)
returns text language sql immutable set search_path = public as $$
  select nullif(initcap(lower(split_part(btrim(coalesce(p_nome, '')), ' ', 1))), '')
$$;

create or replace function public._bonus_ja_fez_sessao(p_paciente uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.agendamentos a
                  where a.paciente_id = p_paciente and a.status = 'concluido'
                    and (a.data_inicio at time zone 'America/Sao_Paulo')::date <= public._cartao_hoje())
      or exists (select 1 from public.controle_sessoes c
                  where c.paciente_id = p_paciente and c.status = 'realizada'
                    and (c.data_sessao at time zone 'America/Sao_Paulo')::date <= public._cartao_hoje())
$$;

create or replace function public._bonus_primeira_sessao(p_paciente uuid)
returns date
language sql
stable
security definer
set search_path = public
as $$
  select min(x.dia)
    from (
      select (a.data_inicio at time zone 'America/Sao_Paulo')::date as dia
        from public.agendamentos a where a.paciente_id = p_paciente and a.status = 'concluido'
      union all
      select (c.data_sessao at time zone 'America/Sao_Paulo')::date
        from public.controle_sessoes c where c.paciente_id = p_paciente and c.status = 'realizada'
    ) x
   where x.dia <= public._cartao_hoje()
$$;

-- O mesmo fato que o ganho "pagamento" usa: sessão paga com valor ou venda confirmada.
create or replace function public._bonus_ja_pagou(p_paciente uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.controle_sessoes c
                  where c.paciente_id = p_paciente and c.status_pagamento = 'pago' and coalesce(c.valor_cobrado, 0) > 0)
      or exists (select 1 from public.vendas v where v.paciente_id = p_paciente and v.status = 'confirmado')
$$;

-- Nulo quando o cliente pode convidar; senão o motivo: vinculo_encerrado, programa_desligado, convites_desligados, sem_sessao.
create or replace function public._bonus_convite_motivo(p_paciente uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  p public.pacientes;
  v_prog uuid;
  g public.bonus_programas;
begin
  select * into p from public.pacientes where id = p_paciente;
  if not found or p.ativo is false or p.vinculo_encerrado_em is not null then return 'vinculo_encerrado'; end if;
  v_prog := public._bonus_programa_do_paciente(p_paciente);
  if v_prog is null then return 'programa_desligado'; end if;
  select * into g from public.bonus_programas where id = v_prog;
  if not g.ativo then return 'programa_desligado'; end if;
  if not g.convites_ativo then return 'convites_desligados'; end if;
  if g.convite_exige_sessao and not public._bonus_ja_fez_sessao(p_paciente) then return 'sem_sessao'; end if;
  return null;
end;
$$;

-- O código do link pessoal: 6 letras e números sem os que se confundem (sem I, O, 0 e 1). Criado na primeira vez que o cliente
-- abre a aba "Convidar" e nunca muda.
create or replace function public._bonus_convite_codigo_do(p_paciente uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_letras constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_codigo text;
  v_bytes bytea;
  v_tentativa int := 0;
begin
  select c.codigo into v_codigo from public.bonus_convite_codigos c where c.paciente_id = p_paciente;
  if v_codigo is not null then return v_codigo; end if;
  loop
    v_bytes := uuid_send(gen_random_uuid());
    v_codigo := '';
    for i in 0 .. 5 loop
      v_codigo := v_codigo || substr(v_letras, 1 + (get_byte(v_bytes, i) % 32), 1);
    end loop;
    begin
      insert into public.bonus_convite_codigos (paciente_id, codigo) values (p_paciente, v_codigo)
      on conflict (paciente_id) do nothing;
      select c.codigo into v_codigo from public.bonus_convite_codigos c where c.paciente_id = p_paciente;
      return v_codigo;
    exception when unique_violation then
      v_tentativa := v_tentativa + 1;
      if v_tentativa > 20 then raise exception 'codigo_indisponivel' using errcode = 'P0001'; end if;
    end;
  end loop;
end;
$$;

-- Quem logado pode enxergar este cliente nas telas de bônus: o profissional responsável e, para o administrador e a recepção da
-- clínica, os clientes da clínica que aceitaram o termo atual (a mesma regra das trocas).
create or replace function public._bonus_vejo_paciente(p_paciente uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.pacientes p
     where p.id = p_paciente and auth.uid() is not null and p.vinculo_encerrado_em is null
       and (p.terapeuta_id = auth.uid()
            or (p.clinica_id is not null and p.clinica_id = public.clinica_que_agendo() and public.termo_lgpd_atual_aceito(p.lgpd_versao)))
  )
$$;

-- Os convites em que quem está logado enxerga quem convidou ou quem foi convidado.
create or replace function public._bonus_convites_visiveis()
returns setof public.bonus_convites
language sql
stable
security definer
set search_path = public
as $$
  select c.*
    from public.bonus_convites c
   where auth.uid() is not null
     and exists (
       select 1 from public.pacientes p
        where p.id in (c.convidador_id, c.convidado_id) and p.vinculo_encerrado_em is null
          and (p.terapeuta_id = auth.uid()
               or (p.clinica_id is not null and p.clinica_id = public.clinica_que_agendo() and public.termo_lgpd_atual_aceito(p.lgpd_versao)))
     )
$$;

-- ──────────────────────────────────────────────────────────────
-- 3) Pagar o convite: calculado dos fatos, gravado uma vez só
-- ──────────────────────────────────────────────────────────────
-- Quem chama já segura a trava de quem convidou (pg_advisory_xact_lock da etapa 1, ou a tentativa dela): é ela que impede dois
-- pagamentos ao mesmo tempo furarem o limite do mês. O convite é "aguardando" até a primeira sessão da pessoa convidada (e o
-- pagamento dela, se o administrador pedir); depois paga as boas-vindas e, se há vaga no mês, quem convidou; sem vaga fica
-- "em_fila" e quem convidou é pago no primeiro mês com vaga. Passou do prazo sem a primeira sessão, vence.
create or replace function public._bonus_convite_apurar(p_convite uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.bonus_convites;
  g public.bonus_programas;
  v_prog uuid;
  v_hoje date := public._cartao_hoje();
  v_mes date := date_trunc('month', public._cartao_hoje())::date;
  v_primeira date;
  v_valor int;
  v_no_mes int;
begin
  select * into c from public.bonus_convites where id = p_convite for update;
  if not found or c.situacao not in ('aguardando', 'em_fila') then return; end if;
  v_prog := public._bonus_programa_do_paciente(c.convidador_id);
  if v_prog is null then return; end if;
  select * into g from public.bonus_programas where id = v_prog;
  if not g.ativo or not g.convites_ativo then return; end if;

  if c.situacao = 'aguardando' then
    v_primeira := public._bonus_primeira_sessao(c.convidado_id);
    if v_primeira is null or v_primeira > c.valido_ate
       or (g.convite_quando = 'atendida_paga' and not public._bonus_ja_pagou(c.convidado_id)) then
      if v_hoje > c.valido_ate then
        update public.bonus_convites set situacao = 'vencido' where id = c.id;
      end if;
      return;
    end if;
    if g.v_convite_convidado > 0 then
      insert into public.bonus_lancamentos
        (programa_id, paciente_id, tipo, regra, chave, valor, descricao, ocorrido_em, competencia, dia, expira_em, convite_id)
      values (v_prog, c.convidado_id, 'ganho', 'boas_vindas', 'boas_vindas|' || c.id::text, g.v_convite_convidado,
              'Boas-vindas: sua primeira sessão', v_hoje, v_mes, v_hoje, (v_hoje + make_interval(months => g.validade_meses))::date, c.id)
      on conflict (paciente_id, chave) where tipo = 'ganho' do nothing;
    end if;
    update public.bonus_convites set primeira_sessao_em = v_primeira where id = c.id;
  end if;

  select count(*)::int into v_no_mes
    from public.bonus_convites x
   where x.convidador_id = c.convidador_id and x.situacao = 'concluido'
     and x.concluido_em >= v_mes and x.concluido_em < (v_mes + interval '1 month')::date;
  if v_no_mes >= g.convites_por_mes then
    update public.bonus_convites set situacao = 'em_fila' where id = c.id;
    return;
  end if;

  v_valor := case c.tipo when 'familiar' then g.v_convite_familiar else g.v_convite_amigo end;
  if v_valor > 0 then
    insert into public.bonus_lancamentos
      (programa_id, paciente_id, tipo, regra, chave, valor, descricao, ocorrido_em, competencia, dia, expira_em, convite_id)
    values (v_prog, c.convidador_id, 'ganho', 'convite', 'convite|' || c.id::text, v_valor,
            case c.tipo when 'familiar' then 'Convite: um familiar fez a primeira sessão' else 'Convite: um amigo fez a primeira sessão' end,
            v_hoje, v_mes, v_hoje, (v_hoje + make_interval(months => g.validade_meses))::date, c.id)
    on conflict (paciente_id, chave) where tipo = 'ganho' do nothing;
  end if;
  update public.bonus_convites set situacao = 'concluido', concluido_em = v_hoje where id = c.id;
end;
$$;

-- Os convites de quem convidou, dos mais antigos para os mais novos (a fila do mês anda nessa ordem).
create or replace function public._bonus_convites_do_convidador(p_convidador uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  for r in
    select c.id from public.bonus_convites c
     where c.convidador_id = p_convidador and c.situacao in ('aguardando', 'em_fila')
     order by c.criado_em, c.id
  loop
    perform public._bonus_convite_apurar(r.id);
  end loop;
end;
$$;

-- O convite da pessoa convidada. A trava de quem convidou é só TENTADA (nunca espera): assim duas pessoas abrindo o app ao mesmo
-- tempo não se travam; se estiver ocupada, a próxima abertura ou a rotina diária paga.
create or replace function public._bonus_convite_do_convidado_apurar(p_convidado uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  select c.id, c.convidador_id into r from public.bonus_convites c where c.convidado_id = p_convidado and c.situacao = 'aguardando';
  if found and pg_try_advisory_xact_lock(hashtextextended(r.convidador_id::text, 44)) then
    perform public._bonus_convite_apurar(r.id);
  end if;
end;
$$;

-- ──────────────────────────────────────────────────────────────
-- 4) Funções da etapa 1 que passam a conhecer os convites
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
                        where l.paciente_id = p_paciente and l.tipo = 'ganho' and l.regra in ('carimbo', 'mes_completo', 'mes_sem_faltar', 'pagamento')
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

  perform public._bonus_convites_do_convidador(p_paciente);
  perform public._bonus_convite_do_convidado_apurar(p_paciente);
end;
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
    'pedidos', v_pedidos,
    'convites', jsonb_build_object(
      'ativo', g.convites_ativo, 'amigo', g.v_convite_amigo, 'familiar', g.v_convite_familiar,
      'convidado', g.v_convite_convidado, 'por_mes', g.convites_por_mes)
  );
end;
$$;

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
           'convites_ativo', g.convites_ativo, 'v_convite_amigo', g.v_convite_amigo, 'v_convite_familiar', g.v_convite_familiar,
           'v_convite_convidado', g.v_convite_convidado, 'convite_quando', g.convite_quando, 'convites_por_mes', g.convites_por_mes,
           'convite_validade_dias', g.convite_validade_dias, 'convite_exige_sessao', g.convite_exige_sessao,
           'meta', public._cartao_meta())
    from public.bonus_programas g where g.id = p_programa
$$;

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
      convites_ativo = coalesce((p_dados ->> 'convites_ativo')::boolean, convites_ativo),
      v_convite_amigo = coalesce((p_dados ->> 'v_convite_amigo')::int, v_convite_amigo),
      v_convite_familiar = coalesce((p_dados ->> 'v_convite_familiar')::int, v_convite_familiar),
      v_convite_convidado = coalesce((p_dados ->> 'v_convite_convidado')::int, v_convite_convidado),
      convite_quando = coalesce(p_dados ->> 'convite_quando', convite_quando),
      convites_por_mes = coalesce((p_dados ->> 'convites_por_mes')::int, convites_por_mes),
      convite_validade_dias = coalesce((p_dados ->> 'convite_validade_dias')::int, convite_validade_dias),
      convite_exige_sessao = coalesce((p_dados ->> 'convite_exige_sessao')::boolean, convite_exige_sessao),
      updated_at = now()
    where id = v_prog;
  exception
    when check_violation or invalid_text_representation or numeric_value_out_of_range then
      raise exception 'valor_invalido' using errcode = '22023';
  end;
  return jsonb_build_object('programa', public._bonus_json_programa(v_prog), 'itens', public._bonus_json_itens(v_prog));
end;
$$;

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
  v_convites int := 0;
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
  for r in
    select c.id, c.convidador_id
      from public.bonus_convites c
      join public.bonus_programas g on g.id = public._bonus_programa_do_paciente(c.convidador_id)
     where c.situacao in ('aguardando', 'em_fila') and g.ativo and g.convites_ativo
     order by c.convidador_id, c.criado_em, c.id
  loop
    begin
      if pg_try_advisory_xact_lock(hashtextextended(r.convidador_id::text, 44)) then
        perform public._bonus_convite_apurar(r.id);
        v_convites := v_convites + 1;
      end if;
    exception when others then
      v_falhas := v_falhas + 1;
      raise warning 'bonus_rotina_diaria: convite % falhou: %', r.id, sqlerrm;
    end;
  end loop;
  return jsonb_build_object('clientes', v_clientes, 'falhas', v_falhas, 'convites', v_convites);
end;
$$;

-- ──────────────────────────────────────────────────────────────
-- 5) Cadastro público (só a service role: a Edge Function)
-- ──────────────────────────────────────────────────────────────
-- O que a página do convite pode mostrar a quem ainda não é cliente: o primeiro nome de quem convidou, o profissional dele (o
-- endereço de cadastro) e o que a pessoa ganha. Código errado, convite desligado ou quem convidou sem direito: tudo vira "não vale".
create or replace function public.bonus_convite_resolver(p_codigo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_codigo text := upper(btrim(coalesce(p_codigo, '')));
  v_dor uuid;
  p public.pacientes;
  g public.bonus_programas;
  v_slug text;
begin
  if v_codigo !~ '^[A-HJ-NP-Z2-9]{6}$' then return jsonb_build_object('valido', false); end if;
  select c.paciente_id into v_dor from public.bonus_convite_codigos c where c.codigo = v_codigo;
  if v_dor is null or public._bonus_convite_motivo(v_dor) is not null then return jsonb_build_object('valido', false); end if;
  select * into p from public.pacientes where id = v_dor;
  select a.slug into v_slug from public.config_agenda a where a.terapeuta_id = p.terapeuta_id and a.slug is not null;
  if v_slug is null then return jsonb_build_object('valido', false); end if;
  select * into g from public.bonus_programas where id = public._bonus_programa_do_paciente(v_dor);
  return jsonb_build_object('valido', true, 'primeiro_nome', public._bonus_primeiro_nome(p.nome), 'slug', v_slug,
                            'bonus_convidado', g.v_convite_convidado);
end;
$$;

-- Liga o cadastro recém-criado ao convite. Nunca atrapalha o cadastro: quando algo não bate, devolve registrado = false e o
-- motivo (que a Edge Function só registra no log; quem convidou nunca fica sabendo).
create or replace function public.bonus_convite_registrar_cadastro(p_codigo text, p_paciente uuid, p_tipo text, p_avisar boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_codigo text := upper(btrim(coalesce(p_codigo, '')));
  v_tipo text := case when p_tipo = 'familiar' then 'familiar' else 'amigo' end;
  v_dor uuid;
  dor public.pacientes;
  novo public.pacientes;
  g public.bonus_programas;
  v_prog uuid;
  v_email text;
  v_tel_novo text;
  v_tel_dor text;
  v_clinica uuid;
  v_nomes text[];
  v_id uuid;
begin
  if v_codigo !~ '^[A-HJ-NP-Z2-9]{6}$' then return jsonb_build_object('registrado', false, 'motivo', 'codigo_invalido'); end if;
  select c.paciente_id into v_dor from public.bonus_convite_codigos c where c.codigo = v_codigo;
  if v_dor is null then return jsonb_build_object('registrado', false, 'motivo', 'codigo_invalido'); end if;
  select * into novo from public.pacientes where id = p_paciente;
  if not found then return jsonb_build_object('registrado', false, 'motivo', 'cadastro_inexistente'); end if;
  select * into dor from public.pacientes where id = v_dor;

  v_email := lower(btrim(coalesce(novo.email, '')));
  if v_dor = p_paciente
     or (dor.user_id is not null and dor.user_id = novo.user_id)
     or (v_email <> '' and v_email = lower(btrim(coalesce(dor.email, '')))) then
    return jsonb_build_object('registrado', false, 'motivo', 'mesma_pessoa');
  end if;
  if exists (select 1 from public.bonus_convites c where c.convidado_id = p_paciente) then
    return jsonb_build_object('registrado', false, 'motivo', 'ja_convidado');
  end if;
  if public._bonus_convite_motivo(v_dor) is not null then
    return jsonb_build_object('registrado', false, 'motivo', 'convite_indisponivel');
  end if;
  v_prog := public._bonus_programa_do_paciente(v_dor);
  if v_prog is distinct from public._bonus_programa_do_paciente(p_paciente) then
    return jsonb_build_object('registrado', false, 'motivo', 'outra_equipe');
  end if;

  v_tel_novo := right(regexp_replace(coalesce(novo.telefone, ''), '\D', '', 'g'), 11);
  v_tel_dor := right(regexp_replace(coalesce(dor.telefone, ''), '\D', '', 'g'), 11);
  if v_tipo <> 'familiar' and length(v_tel_novo) >= 10 and v_tel_novo = v_tel_dor then
    return jsonb_build_object('registrado', false, 'motivo', 'telefone_de_quem_convidou');
  end if;

  v_clinica := coalesce(novo.clinica_id, public.clinica_do_profissional(novo.terapeuta_id));
  v_nomes := public.clinica_nome_tokens(coalesce(novo.nome, '') || ' ' || coalesce(novo.sobrenome, ''));
  if exists (
    select 1 from public.pacientes x
     where x.id <> p_paciente
       and not (v_tipo = 'familiar' and x.id = v_dor)
       and ((v_clinica is not null and x.clinica_id = v_clinica) or x.terapeuta_id = novo.terapeuta_id)
       and ((v_email <> '' and lower(btrim(coalesce(x.email, ''))) = v_email)
            or (length(v_tel_novo) >= 10
                and right(regexp_replace(coalesce(x.telefone, ''), '\D', '', 'g'), 11) = v_tel_novo
                and public.clinica_comparar_nomes(v_nomes, public.clinica_nome_tokens(coalesce(x.nome, '') || ' ' || coalesce(x.sobrenome, ''))) is not null))
  ) then
    return jsonb_build_object('registrado', false, 'motivo', 'ja_era_cliente');
  end if;

  select * into g from public.bonus_programas where id = v_prog;
  begin
    insert into public.bonus_convites (convidador_id, convidado_id, tipo, origem, nome_visivel, valido_ate)
    values (v_dor, p_paciente, v_tipo, 'link', coalesce(p_avisar, false), public._cartao_hoje() + g.convite_validade_dias)
    returning id into v_id;
  exception when unique_violation then
    return jsonb_build_object('registrado', false, 'motivo', 'ja_convidado');
  end;
  return jsonb_build_object('registrado', true, 'convite_id', v_id);
end;
$$;

-- ──────────────────────────────────────────────────────────────
-- 6) App do cliente: aba "Convidar"
-- ──────────────────────────────────────────────────────────────
-- Link pessoal, quanto vale, quantos convites premiados já foram no mês e a lista de quem foi convidado. Do convidado, só o
-- primeiro nome e só se ele deixou (nome_visivel); nunca sobrenome, telefone, e-mail nem dado de saúde.
create or replace function public.bonus_convites_do_cliente(p_paciente_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prog uuid;
  g public.bonus_programas;
  v_motivo text;
  v_mes date := date_trunc('month', public._cartao_hoje())::date;
  v_base jsonb;
  v_usados int;
  v_lista jsonb;
begin
  if not public._bonus_dono_do_cartao(p_paciente_id) then
    raise exception 'Este cartão não é seu.' using errcode = '42501';
  end if;
  v_prog := public._bonus_programa_do_paciente(p_paciente_id);
  if v_prog is null then return jsonb_build_object('ativo', false); end if;
  select * into g from public.bonus_programas where id = v_prog;
  if not g.ativo or not g.convites_ativo then return jsonb_build_object('ativo', false); end if;

  perform public._bonus_sincronizar(p_paciente_id);
  v_motivo := public._bonus_convite_motivo(p_paciente_id);
  v_base := jsonb_build_object(
    'ativo', true,
    'recompensas', jsonb_build_object('amigo', g.v_convite_amigo, 'familiar', g.v_convite_familiar, 'convidado', g.v_convite_convidado),
    'quando', g.convite_quando, 'por_mes', g.convites_por_mes, 'validade_dias', g.convite_validade_dias);
  if v_motivo is not null then
    return v_base || jsonb_build_object('disponivel', false, 'motivo', v_motivo);
  end if;

  select count(*)::int into v_usados
    from public.bonus_convites c
   where c.convidador_id = p_paciente_id and c.situacao = 'concluido'
     and c.concluido_em >= v_mes and c.concluido_em < (v_mes + interval '1 month')::date;

  select coalesce(jsonb_agg(x.j order by x.ordem desc), '[]'::jsonb)
    into v_lista
    from (
      select c.criado_em as ordem,
             jsonb_build_object(
               'id', c.id,
               'nome', case when c.nome_visivel then public._bonus_primeiro_nome(b.nome) end,
               'tipo', c.tipo,
               'situacao', c.situacao,
               'entrou_em', (c.criado_em at time zone 'America/Sao_Paulo')::date,
               'valido_ate', c.valido_ate,
               'concluido_em', c.concluido_em,
               'valor', (select sum(l.valor)::int from public.bonus_lancamentos l
                          where l.convite_id = c.id and l.paciente_id = c.convidador_id and l.regra = 'convite' and l.anulado_em is null),
               'mes_previsto', case when c.situacao = 'em_fila'
                                    then public._bonus_nome_mes((v_mes + interval '1 month')::date) end) as j
        from public.bonus_convites c
        join public.pacientes b on b.id = c.convidado_id
       where c.convidador_id = p_paciente_id and c.situacao <> 'cancelado'
       order by c.criado_em desc
       limit 30
    ) x;

  return v_base || jsonb_build_object(
    'disponivel', true,
    'codigo', public._bonus_convite_codigo_do(p_paciente_id),
    'usados_no_mes', v_usados,
    'convidados', v_lista);
end;
$$;

-- ──────────────────────────────────────────────────────────────
-- 7) Equipe: aba "Convites", linha na gaveta do cliente e registro de quem indicou
-- ──────────────────────────────────────────────────────────────
create or replace function public.bonus_convites_da_equipe()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_mes date := date_trunc('month', public._cartao_hoje())::date;
  v_equipe uuid := public._bonus_programa_da_equipe();
  v_dono uuid;
  v_ver boolean := public.clinica_que_recepciono() is null;
  g public.bonus_programas;
  r record;
  v_lista jsonb;
  v_criados int;
  v_primeiras int;
  v_pagos int;
begin
  if v_uid is null then raise exception 'sem_login' using errcode = '42501'; end if;
  begin
    v_dono := public._bonus_programa_do_dono(false);
  exception when sqlstate '42501' then
    v_dono := null;
  end;
  if v_equipe is not null then select * into g from public.bonus_programas where id = v_equipe; end if;

  if v_equipe is not null and g.ativo and g.convites_ativo then
    for r in select distinct c.convidador_id from public._bonus_convites_visiveis() c where c.situacao in ('aguardando', 'em_fila') loop
      if pg_try_advisory_xact_lock(hashtextextended(r.convidador_id::text, 44)) then
        perform public._bonus_convites_do_convidador(r.convidador_id);
      end if;
    end loop;
  end if;

  select coalesce(jsonb_agg(x.j order by x.ordem desc), '[]'::jsonb)
    into v_lista
    from (
      select c.criado_em as ordem,
             jsonb_build_object(
               'id', c.id,
               'convidador_id', c.convidador_id,
               'convidador_nome', case when public._bonus_vejo_paciente(c.convidador_id) then btrim(a.nome || ' ' || coalesce(a.sobrenome, '')) end,
               'convidado_id', c.convidado_id,
               'convidado_nome', case when public._bonus_vejo_paciente(c.convidado_id) then btrim(b.nome || ' ' || coalesce(b.sobrenome, '')) end,
               'tipo', c.tipo, 'origem', c.origem, 'situacao', c.situacao,
               'criado_em', c.criado_em, 'valido_ate', c.valido_ate,
               'primeira_sessao_em', c.primeira_sessao_em, 'concluido_em', c.concluido_em,
               'valor_convidador', case when v_ver then (select sum(l.valor)::int from public.bonus_lancamentos l
                                          where l.convite_id = c.id and l.regra = 'convite' and l.anulado_em is null) end,
               'valor_convidado', case when v_ver then (select sum(l.valor)::int from public.bonus_lancamentos l
                                         where l.convite_id = c.id and l.regra = 'boas_vindas' and l.anulado_em is null) end,
               'registrado_por_nome', case when c.origem = 'equipe'
                                           then nullif(btrim(coalesce(rp.nome, '') || ' ' || coalesce(rp.sobrenome, '')), '') end,
               'motivo', c.motivo) as j
        from public._bonus_convites_visiveis() c
        join public.pacientes a on a.id = c.convidador_id
        join public.pacientes b on b.id = c.convidado_id
        left join public.profiles rp on rp.user_id = c.registrado_por
       order by c.criado_em desc
       limit 200
    ) x;

  select count(*)::int into v_criados from public._bonus_convites_visiveis() c
   where (c.criado_em at time zone 'America/Sao_Paulo')::date >= v_mes;
  select count(*)::int into v_primeiras from public._bonus_convites_visiveis() c where c.primeira_sessao_em >= v_mes;
  select coalesce(sum(l.valor), 0)::int into v_pagos
    from public.bonus_lancamentos l
    join public._bonus_convites_visiveis() c on c.id = l.convite_id
   where l.competencia = v_mes and l.anulado_em is null and l.regra in ('convite', 'boas_vindas');

  return jsonb_build_object(
    'programa_existe', v_equipe is not null,
    'programa_ativo', coalesce(g.ativo, false),
    'convites_ativo', coalesce(g.ativo and g.convites_ativo, false),
    'e_dono', v_dono is not null,
    'pode_ver_valores', v_ver,
    'convites', v_lista,
    'resumo', jsonb_build_object(
      'criados_no_mes', v_criados,
      'primeiras_sessoes_no_mes', v_primeiras,
      'bonus_pagos_no_mes', case when v_ver then v_pagos end,
      'custo_por_cliente_novo', case when v_ver and v_primeiras > 0 and v_equipe is not null
                                     then round(v_pagos * g.valor_do_bonus / v_primeiras, 2) end));
end;
$$;

-- Na gaveta do cliente: por quem ele foi indicado e quantos ele já convidou. Quem tem acesso ao cartão é quem tem acesso aqui.
create or replace function public.bonus_convite_da_equipe(p_paciente_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prog uuid;
  g public.bonus_programas;
  v_ind jsonb;
  v_conv jsonb;
  v_pode boolean;
begin
  if auth.uid() is null or not public._cartao_acesso_equipe(p_paciente_id) then
    raise exception 'Este cartão não está disponível para você.' using errcode = '42501';
  end if;
  v_prog := public._bonus_programa_do_paciente(p_paciente_id);
  if v_prog is null then return jsonb_build_object('ativo', false); end if;
  select * into g from public.bonus_programas where id = v_prog;
  if not g.ativo or not g.convites_ativo then return jsonb_build_object('ativo', false); end if;

  select jsonb_build_object(
           'id', c.id, 'convidador_id', c.convidador_id, 'convidador_nome', btrim(a.nome || ' ' || coalesce(a.sobrenome, '')),
           'tipo', c.tipo, 'origem', c.origem, 'situacao', c.situacao, 'valido_ate', c.valido_ate,
           'registrado_por_nome', case when c.origem = 'equipe'
                                       then nullif(btrim(coalesce(rp.nome, '') || ' ' || coalesce(rp.sobrenome, '')), '') end,
           'motivo', c.motivo)
    into v_ind
    from public.bonus_convites c
    join public.pacientes a on a.id = c.convidador_id
    left join public.profiles rp on rp.user_id = c.registrado_por
   where c.convidado_id = p_paciente_id;

  select jsonb_build_object(
           'total', count(*)::int,
           'feitas', count(*) filter (where c.situacao in ('concluido', 'em_fila'))::int,
           'aguardando', count(*) filter (where c.situacao = 'aguardando')::int)
    into v_conv
    from public.bonus_convites c
   where c.convidador_id = p_paciente_id and c.situacao <> 'cancelado';

  v_pode := v_ind is null and not public._bonus_ja_fez_sessao(p_paciente_id);
  return jsonb_build_object('ativo', true, 'indicado_por', v_ind, 'convidou', v_conv, 'pode_registrar', v_pode);
end;
$$;

-- Busca de clientes para o registro de quem indicou. modo 'convidado': clientes que a pessoa logada enxerga, sem sessão feita e
-- sem convite. modo 'convidador': clientes que podem convidar. Só nome e profissional.
create or replace function public.bonus_convite_buscar(p_busca text, p_modo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_q text := replace(replace(public.normaliza_nome_cliente(btrim(coalesce(p_busca, ''))), '%', ''), '_', '');
  v_equipe uuid := public._bonus_programa_da_equipe();
begin
  if auth.uid() is null then raise exception 'sem_login' using errcode = '42501'; end if;
  if p_modo is null or p_modo not in ('convidado', 'convidador') then raise exception 'modo_invalido' using errcode = '22023'; end if;
  if char_length(v_q) < 2 or v_equipe is null then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(x.j order by x.nome)
      from (
        select p.nome || ' ' || coalesce(p.sobrenome, '') as nome,
               jsonb_build_object(
                 'id', p.id, 'nome', btrim(p.nome || ' ' || coalesce(p.sobrenome, '')),
                 'profissional_nome', nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), '')) as j
          from public.pacientes p
          left join public.profiles pr on pr.user_id = p.terapeuta_id
         where (p.terapeuta_id = auth.uid() or (p.clinica_id is not null and p.clinica_id = public.clinica_que_agendo()))
           and p.ativo is not false
           and public.normaliza_nome_cliente(p.nome || ' ' || coalesce(p.sobrenome, '')) like '%' || v_q || '%'
           and public._bonus_vejo_paciente(p.id)
           and public._bonus_programa_do_paciente(p.id) = v_equipe
           and case p_modo
                 when 'convidado' then not exists (select 1 from public.bonus_convites c where c.convidado_id = p.id)
                                       and not public._bonus_ja_fez_sessao(p.id)
                 else public._bonus_convite_motivo(p.id) is null
               end
         order by p.nome, p.sobrenome
         limit 8
      ) x
  ), '[]'::jsonb);
end;
$$;

-- A equipe registra quem indicou um cliente que esqueceu o link. Só antes da primeira sessão; o motivo e o nome de quem registrou
-- ficam guardados. Quem pode: o profissional responsável, o administrador e a recepção da clínica.
create or replace function public.bonus_convite_registrar_indicacao(p_convidado uuid, p_convidador uuid, p_tipo text, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_prog uuid;
  g public.bonus_programas;
  v_id uuid;
begin
  if auth.uid() is null or not public._bonus_vejo_paciente(p_convidado) then
    raise exception 'sem_acesso' using errcode = '42501';
  end if;
  if p_tipo is null or p_tipo not in ('amigo', 'familiar') then raise exception 'tipo_invalido' using errcode = '22023'; end if;
  if char_length(v_motivo) < 3 or char_length(v_motivo) > 120 then raise exception 'motivo_obrigatorio' using errcode = '22023'; end if;
  if p_convidado is null or p_convidador is null or p_convidado = p_convidador then raise exception 'mesma_pessoa' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.pacientes p where p.id = p_convidador) then raise exception 'convidador_inexistente' using errcode = 'P0001'; end if;
  if public._bonus_convite_motivo(p_convidador) is not null then raise exception 'convite_indisponivel' using errcode = 'P0001'; end if;
  v_prog := public._bonus_programa_do_paciente(p_convidador);
  if v_prog is distinct from public._bonus_programa_do_paciente(p_convidado) then raise exception 'outra_equipe' using errcode = 'P0001'; end if;
  if exists (select 1 from public.bonus_convites c where c.convidado_id = p_convidado) then raise exception 'ja_convidado' using errcode = 'P0001'; end if;
  if public._bonus_ja_fez_sessao(p_convidado) then raise exception 'ja_fez_sessao' using errcode = 'P0001'; end if;
  if exists (select 1 from public.bonus_convites c where c.convidador_id = p_convidado and c.convidado_id = p_convidador) then
    raise exception 'ja_convidou_de_volta' using errcode = 'P0001';
  end if;

  select * into g from public.bonus_programas where id = v_prog;
  insert into public.bonus_convites (convidador_id, convidado_id, tipo, origem, valido_ate, registrado_por, motivo)
  values (p_convidador, p_convidado, p_tipo, 'equipe', public._cartao_hoje() + g.convite_validade_dias, auth.uid(), v_motivo)
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end;
$$;

-- Cancela um convite que ainda não foi pago (registro errado). O responsável por quem convidou ou por quem foi convidado e o dono
-- do programa podem; as boas-vindas que a pessoa convidada já recebeu não voltam.
create or replace function public.bonus_convite_cancelar(p_convite uuid, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.bonus_convites;
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_prog uuid;
begin
  if auth.uid() is null then raise exception 'sem_login' using errcode = '42501'; end if;
  select * into c from public.bonus_convites where id = p_convite for update;
  if not found then raise exception 'convite_inexistente' using errcode = 'P0001'; end if;
  v_prog := public._bonus_programa_do_paciente(c.convidador_id);
  if not (public._bonus_sou_dono(v_prog)
          or exists (select 1 from public.pacientes p where p.id in (c.convidador_id, c.convidado_id) and p.terapeuta_id = auth.uid())) then
    raise exception 'sem_acesso' using errcode = '42501';
  end if;
  if char_length(v_motivo) < 3 or char_length(v_motivo) > 120 then raise exception 'motivo_obrigatorio' using errcode = '22023'; end if;
  if c.situacao not in ('aguardando', 'em_fila') then raise exception 'convite_ja_resolvido' using errcode = 'P0001'; end if;
  update public.bonus_convites
     set situacao = 'cancelado', cancelado_em = now(), cancelado_por = auth.uid(), cancelado_motivo = v_motivo
   where id = c.id;
  return jsonb_build_object('situacao', 'cancelado');
end;
$$;

-- ──────────────────────────────────────────────────────────────
-- 8) Permissões
-- ──────────────────────────────────────────────────────────────
revoke all on function public._bonus_primeiro_nome(text) from public, anon, authenticated;
revoke all on function public._bonus_ja_fez_sessao(uuid) from public, anon, authenticated;
revoke all on function public._bonus_primeira_sessao(uuid) from public, anon, authenticated;
revoke all on function public._bonus_ja_pagou(uuid) from public, anon, authenticated;
revoke all on function public._bonus_convite_motivo(uuid) from public, anon, authenticated;
revoke all on function public._bonus_convite_codigo_do(uuid) from public, anon, authenticated;
revoke all on function public._bonus_vejo_paciente(uuid) from public, anon, authenticated;
revoke all on function public._bonus_convites_visiveis() from public, anon, authenticated;
revoke all on function public._bonus_convite_apurar(uuid) from public, anon, authenticated;
revoke all on function public._bonus_convites_do_convidador(uuid) from public, anon, authenticated;
revoke all on function public._bonus_convite_do_convidado_apurar(uuid) from public, anon, authenticated;
revoke all on function public._bonus_sincronizar(uuid) from public, anon, authenticated;
revoke all on function public._bonus_resumo(uuid) from public, anon, authenticated;
revoke all on function public._bonus_json_programa(uuid) from public, anon, authenticated;
revoke all on function public.bonus_rotina_diaria() from public, anon, authenticated;

revoke all on function public.bonus_convite_resolver(text) from public, anon, authenticated;
revoke all on function public.bonus_convite_registrar_cadastro(text, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.bonus_convite_resolver(text) to service_role;
grant execute on function public.bonus_convite_registrar_cadastro(text, uuid, text, boolean) to service_role;

revoke all on function public.bonus_convites_do_cliente(uuid) from public, anon;
revoke all on function public.bonus_convites_da_equipe() from public, anon;
revoke all on function public.bonus_convite_da_equipe(uuid) from public, anon;
revoke all on function public.bonus_convite_buscar(text, text) from public, anon;
revoke all on function public.bonus_convite_registrar_indicacao(uuid, uuid, text, text) from public, anon;
revoke all on function public.bonus_convite_cancelar(uuid, text) from public, anon;
revoke all on function public.bonus_programa_salvar(jsonb) from public, anon;
grant execute on function public.bonus_convites_do_cliente(uuid) to authenticated;
grant execute on function public.bonus_convites_da_equipe() to authenticated;
grant execute on function public.bonus_convite_da_equipe(uuid) to authenticated;
grant execute on function public.bonus_convite_buscar(text, text) to authenticated;
grant execute on function public.bonus_convite_registrar_indicacao(uuid, uuid, text, text) to authenticated;
grant execute on function public.bonus_convite_cancelar(uuid, text) to authenticated;
grant execute on function public.bonus_programa_salvar(jsonb) to authenticated;
