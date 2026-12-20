-- "Importante para outras áreas" (destaques_equipe): quem lê, quem marca, o que ninguém consegue trocar.
--   Clínica F: A = administrador (atende), B = profissional. Q = profissional sem clínica. C = cliente com conta no portal.
--   p3 (termo 1.1) e p1 (termo 1.0) = clientes do A. p4 (termo 1.1) = cliente do A com conta (usuário C).
--   S1, S5 = sinais vitais do A em p3. N1 = nota do B em p3. D1 = diagnóstico ativo do A em p3. S0 = sinais do A em p1. S4 = do A em p4.
begin;
select plan(35);

create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'admin.a@teste.invalid'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'prof.b@teste.invalid'),
  ('a9a9a9a9-a9a9-4a9a-8a9a-a9a9a9a9a9a9', 'solo.q@teste.invalid'),
  ('c8c8c8c8-c8c8-4c8c-8c8c-c8c8c8c8c8c8', 'cliente.c@teste.invalid');
insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende) values
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Clínica F', true, true);
insert into public.clinica_membros (id, clinica_id, user_id, papel, status) values
  ('e1000000-0000-4000-8000-0000000000a1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'dono', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000b1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'profissional', 'ativo');
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, lgpd_versao, user_id) values
  ('10000000-0000-4000-8000-0000000000a3', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Cliente', 'P3 atual', '1.1', null),
  ('10000000-0000-4000-8000-0000000000a1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Cliente', 'P1 antigo', '1.0', null),
  ('10000000-0000-4000-8000-0000000000a4', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Cliente', 'P4 com conta', '1.1', 'c8c8c8c8-c8c8-4c8c-8c8c-c8c8c8c8c8c8');

insert into public.sinais_vitais (id, paciente_id, terapeuta_id, fc) values
  ('a9000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-0000000000a3', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 70),
  ('a9000000-0000-4000-8000-0000000000a5', '10000000-0000-4000-8000-0000000000a3', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 72),
  ('a9000000-0000-4000-8000-0000000000a0', '10000000-0000-4000-8000-0000000000a1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 74),
  ('a9000000-0000-4000-8000-0000000000a4', '10000000-0000-4000-8000-0000000000a4', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 76);
insert into public.notas_prontuario (id, paciente_id, terapeuta_id, titulo, descricao, tipo) values
  ('ab000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-0000000000a3', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'NOTA-DO-B', 'avaliação do B', 'avaliacao_profissional');
insert into public.diagnosticos_paciente (id, paciente_id, terapeuta_id, cid_codigo, cid_descricao) values
  ('ad000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-0000000000a3', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'I10', 'Hipertensão');

-- ══════════════════════════════════════════════════════════════════════════════════
-- 1) Estrutura e permissões
-- ══════════════════════════════════════════════════════════════════════════════════
select ok(not has_function_privilege('anon', 'public._destaque_e_do_autor(text, text, uuid)', 'execute'), 'visitante sem login não chama a conferência do autor');
select ok(has_function_privilege('authenticated', 'public._destaque_e_do_autor(text, text, uuid)', 'execute'), 'quem entrou chama (a política de inclusão roda com os direitos de quem marca)');
select ok((select relrowsecurity from pg_class where oid = 'public.destaques_equipe'::regclass), 'a tabela tem RLS ligada');
select ok(not has_table_privilege('anon', 'public.destaques_equipe', 'select'), 'visitante sem login não lê a tabela');
select ok(has_column_privilege('authenticated', 'public.destaques_equipe', 'areas', 'update'), 'dá para trocar as áreas de uma marcação');
select ok(not has_column_privilege('authenticated', 'public.destaques_equipe', 'registro_id', 'update')
      and not has_column_privilege('authenticated', 'public.destaques_equipe', 'marcado_por', 'update')
      and not has_column_privilege('authenticated', 'public.destaques_equipe', 'paciente_id', 'update'), 'não dá para trocar o registro, o autor nem o cliente de uma marcação existente');
select ok((select confdeltype from pg_constraint where conrelid = 'public.destaques_equipe'::regclass and confrelid = 'public.pacientes'::regclass) = 'c',
  'apagar o cliente apaga as marcações dele');

-- ══════════════════════════════════════════════════════════════════════════════════
-- 2) O autor marca (A)
-- ══════════════════════════════════════════════════════════════════════════════════
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select lives_ok($$ insert into public.destaques_equipe (paciente_id, fonte, registro_id, areas) values
  ('10000000-0000-4000-8000-0000000000a3', 'sinaisVitais', 'a9000000-0000-4000-8000-0000000000a1', array['medicina', 'nutricao']) $$,
  'o autor marca o próprio registro');
select is((select marcado_por from public.destaques_equipe where registro_id = 'a9000000-0000-4000-8000-0000000000a1'),
  'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'::uuid, 'o autor da marcação é quem está logado, sem precisar informar');
select throws_ok($$ insert into public.destaques_equipe (paciente_id, fonte, registro_id, areas) values
  ('10000000-0000-4000-8000-0000000000a3', 'notas', 'ab000000-0000-4000-8000-0000000000b1', array['medicina']) $$,
  '42501', null, 'não dá para marcar o registro de outro profissional');
select throws_ok($$ insert into public.destaques_equipe (paciente_id, fonte, registro_id, areas) values
  ('10000000-0000-4000-8000-0000000000a1', 'sinaisVitais', 'a9000000-0000-4000-8000-0000000000a1', array['medicina']) $$,
  '42501', null, 'o registro tem de ser do cliente informado');
select throws_ok($$ insert into public.destaques_equipe (paciente_id, fonte, registro_id, areas, marcado_por) values
  ('10000000-0000-4000-8000-0000000000a3', 'sinaisVitais', 'a9000000-0000-4000-8000-0000000000a5', array['medicina'], 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1') $$,
  '42501', null, 'não dá para marcar em nome de outra pessoa');
select throws_ok($$ insert into public.destaques_equipe (paciente_id, fonte, registro_id, areas) values
  ('10000000-0000-4000-8000-0000000000a3', 'myid', 'a9000000-0000-4000-8000-0000000000a5', array['medicina']) $$,
  '42501', null, 'o MyID (do cliente) não se marca');
select throws_ok($$ insert into public.destaques_equipe (paciente_id, fonte, registro_id, areas) values
  ('10000000-0000-4000-8000-0000000000a3', 'sinaisVitais', 'não-é-um-uuid', array['medicina']) $$,
  '42501', null, 'identificador que não é um registro é recusado sem erro de conversão');
select throws_ok($$ insert into public.destaques_equipe (paciente_id, fonte, registro_id, areas) values
  ('10000000-0000-4000-8000-0000000000a3', 'sinaisVitais', 'a9000000-0000-4000-8000-0000000000a5', array[]::text[]) $$,
  '23514', null, 'a marcação precisa de pelo menos uma área');
select throws_ok($$ insert into public.destaques_equipe (paciente_id, fonte, registro_id, areas) values
  ('10000000-0000-4000-8000-0000000000a3', 'sinaisVitais', 'a9000000-0000-4000-8000-0000000000a5', array['veterinaria']) $$,
  '23514', null, 'só as 6 áreas conhecidas');
select throws_ok($$ insert into public.destaques_equipe (paciente_id, fonte, registro_id, areas) values
  ('10000000-0000-4000-8000-0000000000a3', 'sinaisVitais', 'a9000000-0000-4000-8000-0000000000a1', array['psicologia']) $$,
  '23505', null, 'um registro tem uma marcação só');
select lives_ok($$ insert into public.destaques_equipe (paciente_id, fonte, registro_id, areas) values
  ('10000000-0000-4000-8000-0000000000a3', 'diagnosticos', 'ativos', array['fisioterapia', 'medicina']) $$,
  'quem registrou diagnóstico ativo marca a lista de diagnósticos');
select lives_ok($$ insert into public.destaques_equipe (paciente_id, fonte, registro_id, areas) values
  ('10000000-0000-4000-8000-0000000000a1', 'sinaisVitais', 'a9000000-0000-4000-8000-0000000000a0', array['medicina']) $$,
  'o autor marca também em cliente que ainda não aceitou o atendimento em equipe');
select lives_ok($$ insert into public.destaques_equipe (paciente_id, fonte, registro_id, areas) values
  ('10000000-0000-4000-8000-0000000000a4', 'sinaisVitais', 'a9000000-0000-4000-8000-0000000000a4', array['nutricao']) $$,
  'e em cliente que tem conta no portal');
select is((select count(*)::int from public.destaques_equipe where paciente_id = '10000000-0000-4000-8000-0000000000a3'), 2, 'o autor lê as marcações do cliente');
reset role;

-- ══════════════════════════════════════════════════════════════════════════════════
-- 3) Colega da clínica (B): lê depois do aceite, marca só o que é dele, não mexe no dos outros
-- ══════════════════════════════════════════════════════════════════════════════════
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select is((select count(*)::int from public.destaques_equipe where paciente_id = '10000000-0000-4000-8000-0000000000a3'), 2, 'o colega lê as marcações de cliente que aceitou o atendimento em equipe');
select is((select count(*)::int from public.destaques_equipe where paciente_id = '10000000-0000-4000-8000-0000000000a1'), 0, 'e não lê as de cliente que não aceitou');
select throws_ok($$ insert into public.destaques_equipe (paciente_id, fonte, registro_id, areas) values
  ('10000000-0000-4000-8000-0000000000a3', 'diagnosticos', 'ativos', array['nutricao']) $$,
  '42501', null, 'o colega não marca a lista de diagnósticos de quem os registrou');
select lives_ok($$ insert into public.destaques_equipe (paciente_id, fonte, registro_id, areas) values
  ('10000000-0000-4000-8000-0000000000a3', 'notas', 'ab000000-0000-4000-8000-0000000000b1', array['fisioterapia']) $$,
  'o colega marca o que ele mesmo escreveu');
delete from public.destaques_equipe where registro_id = 'a9000000-0000-4000-8000-0000000000a1';
update public.destaques_equipe set areas = array['odontologia'] where registro_id = 'a9000000-0000-4000-8000-0000000000a1';
select is((select areas from public.destaques_equipe where registro_id = 'a9000000-0000-4000-8000-0000000000a1'), array['medicina', 'nutricao'],
  'o colega não apaga nem troca as áreas da marcação de outra pessoa');
select throws_ok($$ update public.destaques_equipe set registro_id = 'ab000000-0000-4000-8000-0000000000b1' where registro_id = 'ab000000-0000-4000-8000-0000000000b1' $$,
  '42501', null, 'nem o dono da marcação troca o registro dela');
reset role;

-- ══════════════════════════════════════════════════════════════════════════════════
-- 4) O autor troca as áreas, apaga, e vê a do colega (A)
-- ══════════════════════════════════════════════════════════════════════════════════
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
update public.destaques_equipe set areas = array['psicologia'] where registro_id = 'a9000000-0000-4000-8000-0000000000a1';
select is((select areas from public.destaques_equipe where registro_id = 'a9000000-0000-4000-8000-0000000000a1'), array['psicologia'], 'o autor troca as áreas da própria marcação');
select throws_ok($$ update public.destaques_equipe set marcado_por = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1' where registro_id = 'a9000000-0000-4000-8000-0000000000a1' $$,
  '42501', null, 'e não passa a marcação para outra pessoa');
select is((select count(*)::int from public.destaques_equipe where registro_id = 'ab000000-0000-4000-8000-0000000000b1'), 1, 'lê a marcação que o colega fez');
delete from public.destaques_equipe where registro_id = 'a9000000-0000-4000-8000-0000000000a1';
select is((select count(*)::int from public.destaques_equipe where registro_id = 'a9000000-0000-4000-8000-0000000000a1'), 0, 'o autor tira a própria marcação');
reset role;

-- ══════════════════════════════════════════════════════════════════════════════════
-- 5) Quem não atende o cliente não lê nem marca (Q = sem clínica, C = o próprio cliente)
-- ══════════════════════════════════════════════════════════════════════════════════
select public._pgtap_eu('a9a9a9a9-a9a9-4a9a-8a9a-a9a9a9a9a9a9');
set local role authenticated;
select is((select count(*)::int from public.destaques_equipe), 0, 'profissional de fora não lê nenhuma marcação');
select throws_ok($$ insert into public.destaques_equipe (paciente_id, fonte, registro_id, areas) values
  ('10000000-0000-4000-8000-0000000000a3', 'sinaisVitais', 'a9000000-0000-4000-8000-0000000000a5', array['medicina']) $$,
  '42501', null, 'e não marca em cliente que não atende');
reset role;
select public._pgtap_eu('c8c8c8c8-c8c8-4c8c-8c8c-c8c8c8c8c8c8');
set local role authenticated;
select is((select count(*)::int from public.destaques_equipe), 0, 'o cliente não lê as marcações da equipe, nem as do próprio prontuário');
reset role;

-- Visitante sem login
set local role anon;
select throws_ok($$ select count(*) from public.destaques_equipe $$, '42501', null, 'visitante sem login não consulta a tabela');
reset role;

select * from finish();
rollback;
