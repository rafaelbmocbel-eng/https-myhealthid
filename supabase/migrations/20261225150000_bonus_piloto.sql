-- Piloto do bônus: ligar o programa só para os clientes que o administrador escolher.
-- Hoje o liga/desliga vale para a clínica inteira. Com o piloto, o administrador testa com um grupo pequeno e, quando estiver
-- seguro, abre para todos.
--
-- Ideias que seguram o desenho:
--   * Uma chave nova, bonus_programas.so_piloto (nasce desligada = tudo como era). Ligada, só quem está em bonus_piloto_clientes
--     (ativo) participa. Quem está fora não vê a aba Bônus, não ganha, não troca e não é ajustado. Cartão, pontos e
--     classificação não mudam para ninguém.
--   * A regra mora num lugar só: _bonus_programa_do_paciente (o programa que VALE para o cliente) devolve vazio para quem está
--     fora do piloto. Ganhar, ver, pedir troca, ajustar, a rotina diária e os convites já tratavam "sem programa" como
--     "desligado", então todas essas portas se fecham sozinhas. O que a função fazia antes virou _bonus_programa_bruto.
--   * Cada cliente começa a ganhar no dia em que entra (bonus_piloto_clientes.desde), nunca antes de o programa ligar.
--   * Tirar do piloto guarda o saldo (o livro-razão não se mexe) e para de contar. Antes de tirar, o servidor apura o que a pessoa
--     já tinha ganho até hoje. Se voltar, o saldo volta e a contagem recomeça no dia em que voltou. Com pedido de troca aberto não
--     dá para tirar: a equipe entrega ou recusa primeiro.
--   * Abrir para todos (so_piloto de ligado para desligado) grava aberto_a_todos_desde = hoje: quem nunca esteve no piloto passa a
--     contar a partir desse dia, sem receber o que aconteceu durante o teste. Quem estava no piloto mantém o que ganhou.
--   * Convites ficam desligados enquanto o piloto valer (check na tabela e na função de salvar).
--   * Só o dono do programa (administrador da clínica, ou o profissional sem clínica) vê e mexe na lista. A tabela não é aberta ao
--     app: tudo passa por funções.
--
-- Reverter:
--   drop function public.bonus_piloto_listar(), public.bonus_piloto_buscar(text), public.bonus_piloto_adicionar(uuid[]),
--     public.bonus_piloto_tirar(uuid), public._bonus_programa_bruto(uuid);
--   (e refazer _bonus_programa_do_paciente da migração 20261224150000, _bonus_sincronizar, _bonus_resumo, _bonus_json_programa e
--    bonus_programa_salvar da 20261225100000 e bonus_do_cliente_da_equipe da 20261224150000; depois:
--    drop table public.bonus_piloto_clientes; alter table public.bonus_programas drop constraint bonus_programas_piloto_sem_convites,
--    drop column so_piloto, drop column aberto_a_todos_desde)

-- ──────────────────────────────────────────────────────────────
-- 1) A chave e a lista de quem participa
-- ──────────────────────────────────────────────────────────────
alter table public.bonus_programas
  add column if not exists so_piloto boolean not null default false,
  add column if not exists aberto_a_todos_desde date;

alter table public.bonus_programas drop constraint if exists bonus_programas_piloto_sem_convites;
alter table public.bonus_programas
  add constraint bonus_programas_piloto_sem_convites check (not (so_piloto and convites_ativo));

create table if not exists public.bonus_piloto_clientes (
  programa_id uuid not null references public.bonus_programas (id) on delete cascade,
  paciente_id uuid not null references public.pacientes (id) on delete cascade,
  ativo boolean not null default true,
  desde date not null,
  saiu_em date,
  adicionado_por uuid references auth.users (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (programa_id, paciente_id),
  constraint bonus_piloto_saida_coerente check ((ativo and saiu_em is null) or (not ativo and saiu_em is not null))
);
create index if not exists bonus_piloto_do_cliente on public.bonus_piloto_clientes (paciente_id) where ativo;

alter table public.bonus_piloto_clientes enable row level security;
revoke all on public.bonus_piloto_clientes from anon, authenticated;

-- ──────────────────────────────────────────────────────────────
-- 2) Quem participa: o programa só vale para o cliente que está nele
-- ──────────────────────────────────────────────────────────────
-- Programa da equipe do cliente, sem olhar o piloto (o que a função fazia antes).
create or replace function public._bonus_programa_bruto(p_paciente uuid)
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

-- Programa que VALE para o cliente. Com o piloto ligado, quem está fora não tem programa: ganhar, ver, trocar, ajustar, a rotina
-- diária e os convites já tratam "sem programa" como "desligado", então todas essas portas se fecham sozinhas.
create or replace function public._bonus_programa_do_paciente(p_paciente uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select g.id
    from public.bonus_programas g
   where g.id = public._bonus_programa_bruto(p_paciente)
     and (not g.so_piloto
          or exists (select 1 from public.bonus_piloto_clientes x
                      where x.programa_id = g.id and x.paciente_id = p_paciente and x.ativo))
$$;

-- ──────────────────────────────────────────────────────────────
-- 3) Funções que mudam (copiadas das migrações anteriores, com a parte do piloto)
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
  v_entrada date;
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

  -- Quem está no piloto conta a partir do dia em que entrou; quem só passou a valer quando o programa abriu para todos, a partir
  -- desse dia. Nunca antes do dia em que o programa ligou.
  v_desde := g.desde;
  select x.desde into v_entrada from public.bonus_piloto_clientes x
   where x.programa_id = v_prog and x.paciente_id = p_paciente and x.ativo;
  if v_entrada is not null then
    v_desde := greatest(g.desde, v_entrada);
  elsif g.aberto_a_todos_desde is not null then
    v_desde := greatest(g.desde, g.aberto_a_todos_desde);
  end if;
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
    'piloto', g.so_piloto,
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
           'so_piloto', g.so_piloto, 'aberto_a_todos_desde', g.aberto_a_todos_desde,
           'piloto_total', (select count(*) from public.bonus_piloto_clientes x where x.programa_id = g.id and x.ativo),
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
  v_piloto boolean;
  v_convites boolean;
begin
  if v_prog is null then raise exception 'programa_inexistente' using errcode = 'P0001'; end if;
  if p_dados is null or jsonb_typeof(p_dados) <> 'object' then raise exception 'dados_invalidos' using errcode = '22023'; end if;
  select * into g from public.bonus_programas where id = v_prog for update;

  v_ativo := coalesce((p_dados ->> 'ativo')::boolean, g.ativo);
  v_desconto_max := coalesce((p_dados ->> 'desconto_maximo_pct')::int, g.desconto_maximo_pct);
  v_piloto := coalesce((p_dados ->> 'so_piloto')::boolean, g.so_piloto);
  v_convites := coalesce((p_dados ->> 'convites_ativo')::boolean, g.convites_ativo);
  -- Enquanto o piloto estiver valendo, os convites ficam desligados: primeiro se testa o bônus.
  if v_piloto and v_convites then raise exception 'convites_so_sem_piloto' using errcode = '22023'; end if;
  if exists (select 1 from public.bonus_itens i where i.programa_id = v_prog and i.ativo and i.desconto_pct > v_desconto_max) then
    raise exception 'desconto_acima_do_maximo' using errcode = '22023';
  end if;

  begin
    update public.bonus_programas set
      ativo = v_ativo,
      so_piloto = v_piloto,
      aberto_a_todos_desde = case when g.so_piloto and not v_piloto then public._cartao_hoje() else aberto_a_todos_desde end,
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
      convites_ativo = v_convites,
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

create or replace function public.bonus_do_cliente_da_equipe(p_paciente_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_resumo jsonb;
  v_prog uuid;
  v_bruto uuid;
  g public.bonus_programas;
  v_piloto jsonb;
begin
  if auth.uid() is null or not public._cartao_acesso_equipe(p_paciente_id) then
    raise exception 'Este cartão não está disponível para você.' using errcode = '42501';
  end if;
  v_resumo := public._bonus_resumo(p_paciente_id);
  v_bruto := public._bonus_programa_bruto(p_paciente_id);
  select * into g from public.bonus_programas where id = v_bruto;
  v_piloto := jsonb_build_object(
    'modo', coalesce(g.so_piloto, false),
    'participa', v_bruto is not null and public._bonus_programa_do_paciente(p_paciente_id) is not null,
    'desde', (select x.desde from public.bonus_piloto_clientes x where x.programa_id = v_bruto and x.paciente_id = p_paciente_id and x.ativo),
    'pode_gerir', v_bruto is not null and public._bonus_sou_dono(v_bruto));
  if not coalesce((v_resumo ->> 'ativo')::boolean, false) then
    return jsonb_build_object('ativo', false, 'programa_ligado', coalesce(g.ativo, false), 'piloto', v_piloto);
  end if;
  v_prog := v_bruto;
  return jsonb_build_object(
    'ativo', true,
    'programa_ligado', true,
    'piloto', v_piloto,
    'saldo', v_resumo -> 'saldo',
    'reservado', v_resumo -> 'reservado',
    'vencem', v_resumo -> 'vencem',
    'pedidos', v_resumo -> 'pedidos',
    'pode_ajustar', public._bonus_sou_dono(v_prog),
    'extrato', public._bonus_extrato(p_paciente_id, 20, true)
  );
end;
$$;

-- ──────────────────────────────────────────────────────────────
-- 4) Para o administrador: ver, procurar, colocar e tirar clientes do piloto
-- ──────────────────────────────────────────────────────────────
create or replace function public.bonus_piloto_listar()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prog uuid := public._bonus_programa_do_dono(false);
begin
  if v_prog is null then raise exception 'programa_inexistente' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'total', (select count(*) from public.bonus_piloto_clientes x where x.programa_id = v_prog and x.ativo),
    'clientes', coalesce((
      select jsonb_agg(j.o order by j.nome, j.id)
        from (
          select p.id, p.nome,
                 jsonb_build_object(
                   'paciente_id', p.id, 'nome', p.nome, 'sobrenome', p.sobrenome,
                   'profissional_nome', nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), ''),
                   'desde', x.desde, 'saldo', public._bonus_saldo(p.id)) as o
            from public.bonus_piloto_clientes x
            join public.pacientes p on p.id = x.paciente_id
            left join public.profiles pr on pr.user_id = p.terapeuta_id
           where x.programa_id = v_prog and x.ativo
           order by p.nome, p.id
           limit 200
        ) j), '[]'::jsonb));
end;
$$;

-- Procura clientes da equipe do administrador que ainda não estão no piloto (até 20).
create or replace function public.bonus_piloto_buscar(p_busca text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prog uuid := public._bonus_programa_do_dono(false);
  v_q text := replace(replace(public.normaliza_nome_cliente(btrim(coalesce(p_busca, ''))), '%', ''), '_', '');
begin
  if v_prog is null then raise exception 'programa_inexistente' using errcode = 'P0001'; end if;
  if char_length(v_q) < 2 then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(x.j order by x.nome, x.id)
      from (
        select p.id, p.nome,
               jsonb_build_object(
                 'paciente_id', p.id, 'nome', p.nome, 'sobrenome', p.sobrenome,
                 'profissional_nome', nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), ''),
                 'classificacao', public._cartao_classificacao(public._cartao_pontos(p.id)) ->> 'classificacao') as j
          from public.pacientes p
          left join public.profiles pr on pr.user_id = p.terapeuta_id
         where p.ativo is not false and p.vinculo_encerrado_em is null
           and public.normaliza_nome_cliente(p.nome || ' ' || coalesce(p.sobrenome, '')) like '%' || v_q || '%'
           and public._bonus_programa_bruto(p.id) = v_prog
           and public._cartao_acesso_equipe(p.id)
           and not exists (select 1 from public.bonus_piloto_clientes z where z.programa_id = v_prog and z.paciente_id = p.id and z.ativo)
         order by p.nome, p.id
         limit 20
      ) x), '[]'::jsonb);
end;
$$;

-- Coloca clientes no piloto. Quem já está fica como está (continua com o dia de entrada). Quem tinha saído volta hoje, com o saldo.
create or replace function public.bonus_piloto_adicionar(p_pacientes uuid[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prog uuid := public._bonus_programa_do_dono(false);
  v_hoje date := public._cartao_hoje();
  v_id uuid;
  v_n int := 0;
  v_k int;
begin
  if v_prog is null then raise exception 'programa_inexistente' using errcode = 'P0001'; end if;
  if p_pacientes is null or cardinality(p_pacientes) = 0 or cardinality(p_pacientes) > 50 then
    raise exception 'dados_invalidos' using errcode = '22023';
  end if;
  for v_id in select distinct u from unnest(p_pacientes) u loop
    if v_id is null
       or not exists (select 1 from public.pacientes p where p.id = v_id and p.ativo is not false and p.vinculo_encerrado_em is null)
       or public._bonus_programa_bruto(v_id) is distinct from v_prog
       or not public._cartao_acesso_equipe(v_id) then
      raise exception 'cliente_fora_da_equipe' using errcode = '42501';
    end if;
    insert into public.bonus_piloto_clientes as x (programa_id, paciente_id, ativo, desde, adicionado_por)
      values (v_prog, v_id, true, v_hoje, auth.uid())
    on conflict (programa_id, paciente_id) do update
      set ativo = true, desde = v_hoje, saiu_em = null, adicionado_por = auth.uid(), atualizado_em = now()
      where not x.ativo;
    get diagnostics v_k = row_count;
    v_n := v_n + v_k;
  end loop;
  return jsonb_build_object(
    'adicionados', v_n,
    'total', (select count(*) from public.bonus_piloto_clientes z where z.programa_id = v_prog and z.ativo));
end;
$$;

-- Tira um cliente do piloto: apura o que ele já tinha ganho, guarda o saldo e para de contar.
create or replace function public.bonus_piloto_tirar(p_paciente uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prog uuid := public._bonus_programa_do_dono(false);
  v_hoje date := public._cartao_hoje();
begin
  if v_prog is null then raise exception 'programa_inexistente' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.bonus_piloto_clientes x where x.programa_id = v_prog and x.paciente_id = p_paciente and x.ativo) then
    raise exception 'nao_esta_no_piloto' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.bonus_trocas t where t.paciente_id = p_paciente and t.status = 'pedido') then
    raise exception 'troca_pendente' using errcode = 'P0001';
  end if;
  perform public._bonus_sincronizar(p_paciente);
  update public.bonus_piloto_clientes
     set ativo = false, saiu_em = v_hoje, atualizado_em = now()
   where programa_id = v_prog and paciente_id = p_paciente;
  return jsonb_build_object(
    'total', (select count(*) from public.bonus_piloto_clientes z where z.programa_id = v_prog and z.ativo));
end;
$$;

-- ──────────────────────────────────────────────────────────────
-- 5) Permissões
-- ──────────────────────────────────────────────────────────────
revoke all on function public._bonus_programa_bruto(uuid) from public, anon, authenticated;
revoke all on function public._bonus_programa_do_paciente(uuid) from public, anon, authenticated;
revoke all on function public._bonus_sincronizar(uuid) from public, anon, authenticated;
revoke all on function public._bonus_resumo(uuid) from public, anon, authenticated;
revoke all on function public._bonus_json_programa(uuid) from public, anon, authenticated;
revoke all on function public.bonus_piloto_listar() from public, anon;
revoke all on function public.bonus_piloto_buscar(text) from public, anon;
revoke all on function public.bonus_piloto_adicionar(uuid[]) from public, anon;
revoke all on function public.bonus_piloto_tirar(uuid) from public, anon;
revoke all on function public.bonus_programa_salvar(jsonb) from public, anon;
revoke all on function public.bonus_do_cliente_da_equipe(uuid) from public, anon;
grant execute on function public.bonus_piloto_listar() to authenticated;
grant execute on function public.bonus_piloto_buscar(text) to authenticated;
grant execute on function public.bonus_piloto_adicionar(uuid[]) to authenticated;
grant execute on function public.bonus_piloto_tirar(uuid) to authenticated;
grant execute on function public.bonus_programa_salvar(jsonb) to authenticated;
grant execute on function public.bonus_do_cliente_da_equipe(uuid) to authenticated;
