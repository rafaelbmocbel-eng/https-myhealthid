-- Questionários clínicos: o banco aceita o PHQ-9 (com as respostas, inclusive o item 9) e continua recusando nome desconhecido.
--   C = cliente com conta no portal (p1). O cliente grava o próprio resultado, como o app faz.
begin;
select plan(5);

create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;

insert into auth.users (id, email) values
  ('c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9', 'cliente.c@teste.invalid'),
  ('b9b9b9b9-b9b9-4b9b-8b9b-b9b9b9b9b9b9', 'prof.b@teste.invalid');
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, lgpd_versao, user_id) values
  ('10000000-0000-4000-8000-0000000000c1', 'b9b9b9b9-b9b9-4b9b-8b9b-b9b9b9b9b9b9', 'Cliente', 'C', '1.1', 'c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9');

select public._pgtap_eu('c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9');
set local role authenticated;

select lives_ok($$ insert into public.questionarios_clinicos (paciente_id, instrumento, respostas, escore, classificacao)
  values ('10000000-0000-4000-8000-0000000000c1', 'phq9', '{"valores":{"q1":1,"q2":1,"q3":1,"q4":1,"q5":0,"q6":0,"q7":0,"q8":0,"q9":1,"q10":1}}'::jsonb, 5, 'humor_leve') $$,
  'PHQ-9 grava com as respostas');
select lives_ok($$ insert into public.questionarios_clinicos (paciente_id, instrumento, escore, classificacao)
  values ('10000000-0000-4000-8000-0000000000c1', 'phq4', 2, 'normal') $$, 'PHQ-4 continua gravando');
select throws_ok($$ insert into public.questionarios_clinicos (paciente_id, instrumento, escore)
  values ('10000000-0000-4000-8000-0000000000c1', 'phq99', 1) $$, '23514', null, 'nome de instrumento desconhecido continua recusado');

reset role;
select is((select (respostas->'valores'->>'q9')::int from public.questionarios_clinicos where instrumento = 'phq9'), 1, 'a resposta do item 9 fica guardada');

select public._pgtap_eu('b9b9b9b9-b9b9-4b9b-8b9b-b9b9b9b9b9b9');
set local role authenticated;
select is((select count(*)::int from public.questionarios_clinicos where paciente_id = '10000000-0000-4000-8000-0000000000c1' and instrumento = 'phq9'), 1, 'o profissional do cliente lê o resultado do PHQ-9');

select * from finish();
rollback;
