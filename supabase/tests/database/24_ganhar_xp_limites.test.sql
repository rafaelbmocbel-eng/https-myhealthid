-- ganhar_xp: só tipos de evento conhecidos (diario, treino, treino-ia, desafio, missao, meta), XP limitado por tipo e teto de 800 XP por
-- cliente por dia. Antes, qualquer chave inventada creditava até 150 XP sem limite. Conferimos também o que já valia: um crédito por
-- chave, só o próprio cliente ou o terapeuta dono creditam, e o XP não entra por escrita direta na tabela.
begin;
select plan(22);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'terapeuta.a@teste.invalid'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'cliente.c@teste.invalid'),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'cliente.d@teste.invalid'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'estranho.e@teste.invalid');
insert into public.pacientes (id, terapeuta_id, nome, user_id, cadastro_status) values
  ('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Cliente C', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'completo'),
  ('d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Cliente D', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'completo');

-- ── Cliente C: o que vale e o que é recusado ──
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated"}', true);
set local role authenticated;
create temp table r (n int, j jsonb);
grant all on r to authenticated;
insert into r values (1, public.ganhar_xp('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'diario:2026-12-15', 10));
insert into r values (2, public.ganhar_xp('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'diario:2026-12-15', 10));
insert into r values (3, public.ganhar_xp('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'invento:1', 150));
insert into r values (4, public.ganhar_xp('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'diario', 10));
insert into r values (5, public.ganhar_xp('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'diario:2026-12-16', 150));
insert into r values (6, public.ganhar_xp('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'meta:x:2026-W51', 150));
insert into r values (7, public.ganhar_xp('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'missao:y:2026-12-15', 0));
insert into r values (8, public.ganhar_xp('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'missao:z:2026-12-15', -5));
insert into r values (9, public.ganhar_xp('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'diario:' || repeat('x', 130), 10));
insert into r values (10, public.ganhar_xp('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', ':2026-12-15', 10));
insert into r values (11, public.ganhar_xp('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'DIARIO:2026-12-17', 10));
select is((select j->>'creditado' from r where n = 1), 'true', 'evento conhecido é creditado');
select is((select (j->>'xp')::int from r where n = 1), 10, 'com o XP pedido');
select is((select j->>'creditado' from r where n = 2), 'false', 'a mesma chave não credita de novo');
select is((select j->>'erro' from r where n = 3), 'chave_invalida', 'chave inventada é recusada');
select is((select j->>'erro' from r where n = 4), 'chave_invalida', 'chave sem ":" é recusada');
select is((select (j->>'xp')::int from r where n = 5), 10, 'XP acima do máximo do tipo é cortado (diario: 10)');
select is((select (j->>'xp')::int from r where n = 6), 100, 'e o da meta da semana vai até 100');
select is((select j->>'erro' from r where n in (7, 8) group by j->>'erro'), 'parametros', 'XP zero ou negativo é recusado');
select is((select j->>'erro' from r where n = 9), 'chave_invalida', 'chave com mais de 120 caracteres é recusada');
select is((select j->>'erro' from r where n = 10), 'chave_invalida', 'chave sem tipo é recusada');
select is((select j->>'erro' from r where n = 11), 'chave_invalida', 'o tipo é exato (maiúscula não vale)');
reset role;
select is((select xp_total from public.pacientes where id = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'), 120, 'o saldo do cliente soma só os 3 créditos válidos (10 + 10 + 100)');

-- ── Quem não é o cliente nem o terapeuta dono ──
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee","role":"authenticated"}', true);
set local role authenticated;
select is(public.ganhar_xp('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'diario:2026-12-18', 10)->>'erro', 'nao_autorizado', 'estranho não credita XP de outro cliente');
reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$select public.ganhar_xp('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'diario:2026-12-18', 10)$$, '42501', null, 'visitante sem login nem consegue chamar a função');
reset role;

-- ── Terapeuta dono ──
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;
select is(public.ganhar_xp('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'treino:2026-12-15', 15)->>'creditado', 'true', 'o terapeuta dono credita');
reset role;

-- ── Escrita direta continua fechada ──
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ insert into public.xp_eventos (paciente_id, chave, xp) values ('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'direto:1', 100) $$, '42501', null,
  'o cliente não grava evento de XP direto na tabela');
reset role;

-- ── Teto diário: cliente D ──
select set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-4ddd-8ddd-dddddddddddd","role":"authenticated"}', true);
set local role authenticated;
create temp table t (n int, j jsonb);
grant all on t to authenticated;
insert into t select g, public.ganhar_xp('d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1', 'meta:k' || g || ':2026-W51', 100) from generate_series(1, 8) g;
insert into t values (9, public.ganhar_xp('d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1', 'meta:k9:2026-W51', 100));
insert into t values (10, public.ganhar_xp('d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1', 'diario:2026-12-15', 10));
select is((select count(*)::int from t where n <= 8 and j->>'creditado' = 'true'), 8, 'até o teto de 800 XP no dia, os eventos entram');
select is((select j->>'erro' from t where n = 9), 'limite_diario', 'passou do teto: recusado');
select is((select j->>'erro' from t where n = 10), 'limite_diario', 'mesmo um evento pequeno é recusado depois do teto');
reset role;
select is((select xp_total from public.pacientes where id = 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1'), 800, 'o saldo para no teto');

-- ── No dia seguinte o teto zera ──
update public.xp_eventos set created_at = now() - interval '30 hours' where paciente_id = 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1';
select set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-4ddd-8ddd-dddddddddddd","role":"authenticated"}', true);
set local role authenticated;
select is(public.ganhar_xp('d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1', 'meta:k10:2026-W51', 100)->>'creditado', 'true', 'no dia seguinte o cliente volta a ganhar XP');
reset role;
select is((select xp_total from public.pacientes where id = 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1'),
          (select sum(xp)::int from public.xp_eventos where paciente_id = 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1'), 'o saldo bate com a soma dos eventos');

select * from finish();
rollback;
