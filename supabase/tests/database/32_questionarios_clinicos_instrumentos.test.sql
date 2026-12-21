-- Questionários clínicos: o banco aceita os 9 instrumentos do app e recusa nome desconhecido.
--   C = cliente com conta no portal (p1). O cliente grava o próprio resultado, como o app faz.
begin;
select plan(13);

create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;

insert into auth.users (id, email) values
  ('c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9', 'cliente.c@teste.invalid'),
  ('b9b9b9b9-b9b9-4b9b-8b9b-b9b9b9b9b9b9', 'prof.b@teste.invalid');
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, lgpd_versao, user_id) values
  ('10000000-0000-4000-8000-0000000000c1', 'b9b9b9b9-b9b9-4b9b-8b9b-b9b9b9b9b9b9', 'Cliente', 'C', '1.1', 'c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9');

select public._pgtap_eu('c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9');
set local role authenticated;

select lives_ok($$ insert into public.questionarios_clinicos (paciente_id, instrumento, escore, classificacao) values ('10000000-0000-4000-8000-0000000000c1', 'parq', 0, 'liberado') $$, 'PAR-Q+ grava');
select lives_ok($$ insert into public.questionarios_clinicos (paciente_id, instrumento, escore, classificacao) values ('10000000-0000-4000-8000-0000000000c1', 'psfs', 6.3, 'funcao_moderada') $$, 'PSFS grava');
select lives_ok($$ insert into public.questionarios_clinicos (paciente_id, instrumento, escore, classificacao) values ('10000000-0000-4000-8000-0000000000c1', 'sbst', 6, 'medio_risco') $$, 'STarT Back grava');
select lives_ok($$ insert into public.questionarios_clinicos (paciente_id, instrumento, escore, classificacao) values ('10000000-0000-4000-8000-0000000000c1', 'isi', 11, 'insonia_subliminar') $$, 'ISI grava');
select lives_ok($$ insert into public.questionarios_clinicos (paciente_id, instrumento, escore, classificacao) values ('10000000-0000-4000-8000-0000000000c1', 'phq4', 2, 'normal') $$, 'PHQ-4 grava');
select lives_ok($$ insert into public.questionarios_clinicos (paciente_id, instrumento, escore, classificacao) values ('10000000-0000-4000-8000-0000000000c1', 'ipaq', 4, 'pouco_ativo') $$, 'IPAQ grava (antes era recusado)');
select lives_ok($$ insert into public.questionarios_clinicos (paciente_id, instrumento, escore, classificacao) values ('10000000-0000-4000-8000-0000000000c1', 'pss10', 18, 'estresse_moderado') $$, 'PSS-10 grava (antes era recusado)');
select lives_ok($$ insert into public.questionarios_clinicos (paciente_id, instrumento, escore, classificacao) values ('10000000-0000-4000-8000-0000000000c1', 'nmq', 2, 'localizado') $$, 'Nórdico grava (antes era recusado)');
select lives_ok($$ insert into public.questionarios_clinicos (paciente_id, instrumento, escore, classificacao) values ('10000000-0000-4000-8000-0000000000c1', 'whoqol', 62, 'qv_moderada') $$, 'WHOQOL grava (antes era recusado)');

select throws_ok($$ insert into public.questionarios_clinicos (paciente_id, instrumento, escore) values ('10000000-0000-4000-8000-0000000000c1', 'inventado', 1) $$, '23514', null, 'nome de instrumento desconhecido continua recusado');

reset role;
select is((select count(*)::int from public.questionarios_clinicos where paciente_id = '10000000-0000-4000-8000-0000000000c1'), 9, 'os nove instrumentos ficaram gravados');

reset role;
select public._pgtap_eu('b9b9b9b9-b9b9-4b9b-8b9b-b9b9b9b9b9b9');
set local role authenticated;
select is((select count(*)::int from public.questionarios_clinicos where paciente_id = '10000000-0000-4000-8000-0000000000c1'), 9, 'o profissional do cliente lê os resultados');

reset role;
select public._pgtap_eu('c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9');
set local role authenticated;
select throws_ok($$ insert into public.questionarios_clinicos (paciente_id, instrumento, escore) values ('10000000-0000-4000-8000-00000000ffff', 'parq', 0) $$, '42501', null, 'cliente não grava em nome de outro paciente');

select * from finish();
rollback;
