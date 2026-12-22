-- Painel "Quem precisa de atenção hoje": o "Já vi" (atencao_dispensadas).
--   A e B = profissionais. pa = cliente do A. pb = cliente do B. C = cliente com conta no portal (usuário C, dono de pc).
begin;
select plan(23);

create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'prof.a@teste.invalid'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'prof.b@teste.invalid'),
  ('c8c8c8c8-c8c8-4c8c-8c8c-c8c8c8c8c8c8', 'cliente.c@teste.invalid');
insert into public.pacientes (id, terapeuta_id, nome, user_id) values
  ('10000000-0000-4000-8000-0000000000a1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Cliente do A', null),
  ('10000000-0000-4000-8000-0000000000b1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente do B', null),
  ('10000000-0000-4000-8000-0000000000c1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente com conta', 'c8c8c8c8-c8c8-4c8c-8c8c-c8c8c8c8c8c8');

-- ══ 1) Estrutura e permissões ══
select ok((select relrowsecurity from pg_class where oid = 'public.atencao_dispensadas'::regclass), 'a tabela tem RLS ligada');
select ok(not has_table_privilege('anon', 'public.atencao_dispensadas', 'select'), 'visitante sem login não lê a tabela');
select ok(not has_table_privilege('authenticated', 'public.atencao_dispensadas', 'insert')
      and not has_table_privilege('authenticated', 'public.atencao_dispensadas', 'update'),
  'quem entrou não grava direto na tabela: só pela função, que usa o relógio do servidor');
select ok(not has_function_privilege('anon', 'public.dispensar_atencao(uuid, text[])', 'execute'), 'visitante sem login não chama dispensar_atencao');
select ok(has_function_privilege('authenticated', 'public.dispensar_atencao(uuid, text[])', 'execute'), 'quem entrou chama dispensar_atencao');
select ok((select confdeltype from pg_constraint where conrelid = 'public.atencao_dispensadas'::regclass and confrelid = 'public.pacientes'::regclass) = 'c',
  'apagar o cliente apaga a marcação dele');

-- ══ 2) O profissional A marca "Já vi" no próprio cliente ══
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select lives_ok($$ select public.dispensar_atencao('10000000-0000-4000-8000-0000000000a1', array['alerta:av-1']) $$, 'A marca Já vi no próprio cliente');
select is((select profissional_id from public.atencao_dispensadas where paciente_id = '10000000-0000-4000-8000-0000000000a1'),
  'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'::uuid, 'a marcação fica no nome de quem está logado');
select ok((select expira_em - dispensado_em from public.atencao_dispensadas where paciente_id = '10000000-0000-4000-8000-0000000000a1') = interval '7 days',
  'a marcação vale por 7 dias');
select ok((select dispensado_em from public.atencao_dispensadas where paciente_id = '10000000-0000-4000-8000-0000000000a1') > now() - interval '1 minute',
  'a data da marcação é a do servidor');

select lives_ok($$ select public.dispensar_atencao('10000000-0000-4000-8000-0000000000a1', array['alerta:av-1', 'faltou:ag-9']) $$, 'marcar de novo troca os motivos');
select is((select count(*)::int from public.atencao_dispensadas), 1, 'continua uma marcação só por cliente');
select is((select cardinality(motivos) from public.atencao_dispensadas), 2, 'a marcação nova guarda os motivos novos');

select throws_ok($$ select public.dispensar_atencao('10000000-0000-4000-8000-0000000000b1', array['alerta:av-2']) $$,
  '42501', null, 'A não marca Já vi em cliente do B');
select throws_ok($$ select public.dispensar_atencao('10000000-0000-4000-8000-0000000000a1', array[]::text[]) $$,
  '23514', null, 'a marcação precisa de pelo menos um motivo');
select throws_ok($$ insert into public.atencao_dispensadas (paciente_id, motivos) values ('10000000-0000-4000-8000-0000000000a1', array['x']) $$,
  '42501', null, 'insert direto na tabela é recusado');

-- ══ 3) Outro profissional e o cliente não enxergam a marcação ══
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
select is((select count(*)::int from public.atencao_dispensadas), 0, 'B não vê a marcação do A');
delete from public.atencao_dispensadas;
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
select is((select count(*)::int from public.atencao_dispensadas), 1, 'e o apagar do B não alcançou a marcação do A');

select public._pgtap_eu('c8c8c8c8-c8c8-4c8c-8c8c-c8c8c8c8c8c8');
select is((select count(*)::int from public.atencao_dispensadas), 0, 'o cliente não lê esta tabela');

-- ══ 4) Desfazer e visitante ══
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
delete from public.atencao_dispensadas where paciente_id = '10000000-0000-4000-8000-0000000000a1';
select is((select count(*)::int from public.atencao_dispensadas), 0, 'A desfaz a própria marcação (Desfazer)');

select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$ select public.dispensar_atencao('10000000-0000-4000-8000-0000000000a1', array['alerta:av-1']) $$,
  '42501', null, 'visitante sem login não marca Já vi');

reset role;
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select lives_ok($$ select public.dispensar_atencao('10000000-0000-4000-8000-0000000000a1', array['sem:2026-11-21']) $$, 'A marca de novo');
reset role;
delete from public.pacientes where id = '10000000-0000-4000-8000-0000000000a1';
select is((select count(*)::int from public.atencao_dispensadas), 0, 'ao apagar o cliente a marcação some junto');

select * from finish();
rollback;
