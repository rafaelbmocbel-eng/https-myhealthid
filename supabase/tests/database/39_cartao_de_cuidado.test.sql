-- Cartão de cuidado (app do cliente): carimbos, sequência, nível e pausa, tudo calculado no servidor.
--   T = profissional. U1/P1 = cliente com histórico (conta no portal). U2/P2 = cliente com dois meses completos e pausa.
--   U3/P3 = cliente sem nada. "Hoje" fica fixo em 15/12/2026 (o teste troca a função _cartao_hoje dentro da transação).
begin;
select plan(53);

create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;

create or replace function public._cartao_hoje() returns date language sql stable as $$ select date '2026-12-15' $$;

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'prof.t@teste.invalid'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'cliente.1@teste.invalid'),
  ('b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', 'cliente.2@teste.invalid'),
  ('b3b3b3b3-b3b3-4b3b-8b3b-b3b3b3b3b3b3', 'cliente.3@teste.invalid');
insert into public.pacientes (id, terapeuta_id, nome, user_id) values
  ('10000000-0000-4000-8000-000000000001', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Cliente Um', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'),
  ('10000000-0000-4000-8000-000000000002', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Cliente Dois', 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2'),
  ('10000000-0000-4000-8000-000000000003', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Cliente Três', 'b3b3b3b3-b3b3-4b3b-8b3b-b3b3b3b3b3b3');

-- ── Cliente 1 ──
-- Agosto: 4 sessões + 1 check-in = 5 (incompleto). Ruído que NÃO vale: pendente, cancelado, falta, e uma sessão feita no mesmo dia de outra.
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
select '10000000-0000-4000-8000-000000000001', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', d::timestamptz + interval '14 hours', d::timestamptz + interval '15 hours', 'concluido'
  from unnest(array['2026-08-03', '2026-08-10', '2026-08-17', '2026-08-24']::date[]) d;
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status) values
  ('10000000-0000-4000-8000-000000000001', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '2026-08-25 14:00-03', '2026-08-25 15:00-03', 'pendente'),
  ('10000000-0000-4000-8000-000000000001', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '2026-08-26 14:00-03', '2026-08-26 15:00-03', 'cancelado');
insert into public.controle_sessoes (paciente_id, terapeuta_id, data_sessao, status) values
  ('10000000-0000-4000-8000-000000000001', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '2026-08-03 14:00-03', 'realizada'),
  ('10000000-0000-4000-8000-000000000001', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '2026-08-27 14:00-03', 'falta');
insert into public.checkins_semanais (paciente_id, semana, fadiga, sono, dor_muscular, estresse, humor, created_at) values
  ('10000000-0000-4000-8000-000000000001', '2026-08-03', 3, 3, 3, 3, 3, '2026-08-05 09:00-03');

-- Setembro: 8 sessões (o mês fecha com no máximo 6).
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
select '10000000-0000-4000-8000-000000000001', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', d::timestamptz + interval '14 hours', d::timestamptz + interval '15 hours', 'concluido'
  from generate_series('2026-09-01'::date, '2026-09-08'::date, interval '1 day') d;

-- Outubro: 3 sessões (uma também no controle de sessões, no mesmo dia) + 3 check-ins = 6.
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
select '10000000-0000-4000-8000-000000000001', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', d::timestamptz + interval '14 hours', d::timestamptz + interval '15 hours', 'concluido'
  from unnest(array['2026-10-02', '2026-10-09', '2026-10-16']::date[]) d;
insert into public.controle_sessoes (paciente_id, terapeuta_id, data_sessao, status) values
  ('10000000-0000-4000-8000-000000000001', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '2026-10-02 14:00-03', 'realizada');
insert into public.checkins_semanais (paciente_id, semana, fadiga, sono, dor_muscular, estresse, humor, created_at) values
  ('10000000-0000-4000-8000-000000000001', '2026-10-05', 3, 3, 3, 3, 3, '2026-10-06 09:00-03'),
  ('10000000-0000-4000-8000-000000000001', '2026-10-12', 3, 3, 3, 3, 3, '2026-10-13 09:00-03'),
  ('10000000-0000-4000-8000-000000000001', '2026-10-19', 3, 3, 3, 3, 3, '2026-10-20 09:00-03');

-- Novembro: 3 sessões + 2 semanas de treino (a semana com dois treinos vale um carimbo) + 1 check-in = 6.
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
select '10000000-0000-4000-8000-000000000001', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', d::timestamptz + interval '14 hours', d::timestamptz + interval '15 hours', 'concluido'
  from unnest(array['2026-11-03', '2026-11-10', '2026-11-17']::date[]) d;
insert into public.plano_ia_treino_feito (paciente_id, sessao_key, data) values
  ('10000000-0000-4000-8000-000000000001', 'a', '2026-11-04'),
  ('10000000-0000-4000-8000-000000000001', 'b', '2026-11-05'),
  ('10000000-0000-4000-8000-000000000001', 'a', '2026-11-12');
insert into public.checkins_semanais (paciente_id, semana, fadiga, sono, dor_muscular, estresse, humor, created_at) values
  ('10000000-0000-4000-8000-000000000001', '2026-11-02', 3, 3, 3, 3, 3, '2026-11-06 09:00-03');

-- Dezembro (mês atual, hoje = dia 15): sessão 01, check-in 08, treino 10, MyID refeito 12 = 4. O que é depois de hoje não vale.
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status) values
  ('10000000-0000-4000-8000-000000000001', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '2026-12-01 14:00-03', '2026-12-01 15:00-03', 'concluido'),
  ('10000000-0000-4000-8000-000000000001', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '2026-12-20 14:00-03', '2026-12-20 15:00-03', 'concluido');
insert into public.checkins_semanais (paciente_id, semana, fadiga, sono, dor_muscular, estresse, humor, created_at) values
  ('10000000-0000-4000-8000-000000000001', '2026-12-07', 3, 3, 3, 3, 3, '2026-12-08 09:00-03');
insert into public.plano_ia_treino_feito (paciente_id, sessao_key, data) values
  ('10000000-0000-4000-8000-000000000001', 'a', '2026-12-10');
insert into public.avaliacoes_identidade (terapeuta_id, paciente_id, data_avaliacao, myid_score, created_at, concluido_em) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '10000000-0000-4000-8000-000000000001', '2026-06-01', 60, '2026-06-01 10:00-03', '2026-06-01 10:30-03'),
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '10000000-0000-4000-8000-000000000001', '2026-12-12', 70, '2026-12-12 10:00-03', '2026-12-12 10:30-03');

-- ── Cliente 2: setembro e outubro completos (6 sessões cada), novembro vazio, dezembro vazio ──
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
select '10000000-0000-4000-8000-000000000002', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', d::timestamptz + interval '14 hours', d::timestamptz + interval '15 hours', 'concluido'
  from generate_series('2026-09-01'::date, '2026-09-06'::date, interval '1 day') d;
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
select '10000000-0000-4000-8000-000000000002', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', d::timestamptz + interval '14 hours', d::timestamptz + interval '15 hours', 'concluido'
  from generate_series('2026-10-01'::date, '2026-10-06'::date, interval '1 day') d;

-- ══ 1) Estrutura e permissões ══
select ok((select relrowsecurity from pg_class where oid = 'public.cartao_pausas'::regclass), 'a tabela das pausas tem RLS ligada');
select ok(not has_table_privilege('authenticated', 'public.cartao_pausas', 'select')
      and not has_table_privilege('authenticated', 'public.cartao_pausas', 'insert')
      and not has_table_privilege('anon', 'public.cartao_pausas', 'select'),
  'ninguém lê nem grava a tabela das pausas direto: só pelas funções');
select ok(has_function_privilege('authenticated', 'public.cartao_cuidado(uuid)', 'execute')
      and has_function_privilege('authenticated', 'public.cartao_pausar(uuid)', 'execute')
      and has_function_privilege('authenticated', 'public.cartao_retomar(uuid)', 'execute'),
  'quem entrou chama o cartão, a pausa e a retomada');
select ok(not has_function_privilege('anon', 'public.cartao_cuidado(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.cartao_pausar(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.cartao_retomar(uuid)', 'execute'),
  'visitante sem login não chama nenhuma delas');
select ok(not has_function_privilege('authenticated', 'public._cartao_eventos(uuid, date)', 'execute')
      and not has_function_privilege('authenticated', 'public._cartao_meses(uuid, int)', 'execute')
      and not has_function_privilege('authenticated', 'public._cartao_hoje()', 'execute'),
  'as funções de dentro (eventos, meses, relógio) não são abertas a ninguém de fora');

-- ══ 2) Os meses do cliente 1, direto das funções de dentro ══
select is((select total from public._cartao_meses('10000000-0000-4000-8000-000000000001', 12) where mes = '2026-08-01'), 5,
  'agosto: 4 sessões + 1 check-in = 5 (pendente, cancelado e falta não valem; sessão no mesmo dia vale uma vez)');
select is((select completo from public._cartao_meses('10000000-0000-4000-8000-000000000001', 12) where mes = '2026-08-01'), false, 'agosto não está completo');
select is((select total from public._cartao_meses('10000000-0000-4000-8000-000000000001', 12) where mes = '2026-09-01'), 6, 'setembro: 8 sessões, mas o cartão guarda no máximo 6');
select is((select total from public._cartao_meses('10000000-0000-4000-8000-000000000001', 12) where mes = '2026-10-01'), 6, 'outubro: sessões + check-ins = 6');
select is((select total from public._cartao_meses('10000000-0000-4000-8000-000000000001', 12) where mes = '2026-11-01'), 6,
  'novembro: 3 sessões + 2 semanas de treino + 1 check-in = 6 (duas vezes na mesma semana vale um carimbo)');
select is((select count(*)::int from public._cartao_eventos('10000000-0000-4000-8000-000000000001', '2026-11-01') where tipo = 'treino' and mes = '2026-11-01'), 2,
  'novembro tem 2 carimbos de treino: os dois treinos da mesma semana valem um só (o teto de 6 não pode esconder isso)');
select is((select total from public._cartao_meses('10000000-0000-4000-8000-000000000001', 12) where mes = '2026-12-01'), 4,
  'dezembro: 4 carimbos até hoje (a sessão do dia 20 ainda não aconteceu)');
select is((select count(*)::int from public._cartao_meses('10000000-0000-4000-8000-000000000001', 12)), 12, 'a função devolve os 12 meses pedidos');
select is((select count(*)::int from public._cartao_meses('10000000-0000-4000-8000-000000000001', 6)), 6, 'e 6 quando pedem 6');

-- ══ 3) O cartão do cliente 1 (visto por ele mesmo) ══
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000001')) ->> 'total'), '4', 'cartão de dezembro: 4 carimbos');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000001')) ->> 'meta'), '6', 'a meta do mês é 6');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000001')) ->> 'mes'), '2026-12-01', 'o mês é dezembro de 2026');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000001')) ->> 'dias_de_pausa'), '10', 'a resposta informa quantos dias de pausa tiram o mês da conta');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000001')) ->> 'dias_restantes'), '16', 'faltam 16 dias (de 15 a 31 de dezembro)');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000001')) ->> 'mes_completo'), 'false', 'o mês ainda não está completo');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000001')) -> 'carimbos' -> 0 ->> 'tipo'), 'sessao', 'primeiro carimbo: sessão do dia 1');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000001')) -> 'carimbos' -> 0 ->> 'data'), '2026-12-01', 'com a data do dia');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000001')) -> 'carimbos' -> 1 ->> 'tipo'), 'checkin', 'segundo carimbo: check-in do dia 8');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000001')) -> 'carimbos' -> 2 ->> 'tipo'), 'treino', 'terceiro: treino do dia 10');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000001')) -> 'carimbos' -> 3 ->> 'tipo'), 'myid', 'quarto: MyID refeito do dia 12 (o primeiro MyID não vale carimbo)');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000001')) ->> 'sequencia'), '3',
  'sequência: setembro, outubro e novembro completos (dezembro ainda em andamento não quebra); agosto incompleto encerra');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000001')) ->> 'nivel'), 'prata', 'nível prata aos 3 meses seguidos');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000001')) ->> 'proximo_nivel'), 'ouro', 'o próximo é o ouro');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000001')) ->> 'meses_para_proximo'), '3', 'faltam 3 meses para o ouro');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000001')) ->> 'pausado'), 'false', 'cartão não está pausado');
select is((select jsonb_array_length((public.cartao_cuidado('10000000-0000-4000-8000-000000000001')) -> 'niveis')), 5, 'a resposta traz os 5 níveis (bronze a diamante)');

-- ══ 4) Cada cliente só abre o próprio cartão ══
select throws_ok($$ select public.cartao_cuidado('10000000-0000-4000-8000-000000000002') $$, '42501', null, 'o cliente 1 não abre o cartão do cliente 2');
select throws_ok($$ select public.cartao_pausar('10000000-0000-4000-8000-000000000002') $$, '42501', null, 'nem pausa o cartão do cliente 2');
select throws_ok($$ select public.cartao_retomar('10000000-0000-4000-8000-000000000002') $$, '42501', null, 'nem retoma o cartão do cliente 2');
select throws_ok($$ select * from public.cartao_pausas $$, '42501', null, 'e não lê a tabela das pausas');

select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
select throws_ok($$ select public.cartao_cuidado('10000000-0000-4000-8000-000000000001') $$, '42501', null,
  'o profissional também não abre o cartão do cliente por esta função (é do cliente)');

select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$ select public.cartao_cuidado('10000000-0000-4000-8000-000000000001') $$, '42501', null, 'visitante sem login não abre o cartão');
reset role;

-- ══ 5) Cliente 3: nada feito ainda ══
select public._pgtap_eu('b3b3b3b3-b3b3-4b3b-8b3b-b3b3b3b3b3b3');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000003')) ->> 'total'), '0', 'cliente novo: 0 carimbos');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000003')) ->> 'nivel'), null, 'cliente novo: ainda sem nível');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000003')) ->> 'proximo_nivel'), 'bronze', 'o primeiro objetivo é o bronze');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000003')) ->> 'meses_para_proximo'), '1', 'falta 1 mês para o bronze');

-- ══ 6) Cliente 2: pausa ══
select public._pgtap_eu('b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000002')) ->> 'sequencia'), '0', 'sem pausa, novembro vazio quebra a sequência: 0');
insert into public.cartao_pausas (paciente_id, inicio, fim) values ('10000000-0000-4000-8000-000000000002', '2026-11-01', '2026-11-09');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000002')) ->> 'sequencia'), '0', 'pausa de 9 dias no mês não basta: continua 0');
update public.cartao_pausas set fim = '2026-11-10' where paciente_id = '10000000-0000-4000-8000-000000000002';
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000002')) ->> 'sequencia'), '2', 'pausa de 10 dias: novembro sai da conta e a sequência de setembro e outubro (2) segue');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000002')) ->> 'nivel'), 'bronze', 'com 2 meses seguidos o nível é bronze');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000002')) ->> 'meses_para_proximo'), '1', 'falta 1 mês para a prata');
delete from public.cartao_pausas;

set local role authenticated;
select lives_ok($$ select public.cartao_pausar('10000000-0000-4000-8000-000000000002') $$, 'o cliente pausa o próprio cartão');
select lives_ok($$ select public.cartao_pausar('10000000-0000-4000-8000-000000000002') $$, 'pausar de novo não cria uma segunda pausa');
reset role;
select is((select count(*)::int from public.cartao_pausas where paciente_id = '10000000-0000-4000-8000-000000000002' and fim is null), 1, 'só uma pausa aberta');
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000002')) ->> 'pausado'), 'true', 'o cartão aparece pausado');
set local role authenticated;
select lives_ok($$ select public.cartao_retomar('10000000-0000-4000-8000-000000000002') $$, 'o cliente retoma o cartão');
reset role;
select is((select (public.cartao_cuidado('10000000-0000-4000-8000-000000000002')) ->> 'pausado'), 'false', 'depois de retomar, o cartão não está mais pausado');
select is((select fim from public.cartao_pausas where paciente_id = '10000000-0000-4000-8000-000000000002'), date '2026-12-15', 'a pausa fecha no dia de hoje');

select * from finish();
rollback;
