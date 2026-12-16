-- O cliente leva o próprio histórico clínico (meu_historico_clinico): só o dele, com o autor de cada registro, sem campos internos.
--   C = cliente com conta no portal (profissional T). D = outro cliente com conta (profissional U). T e U = profissionais.
--   V = conta sem cadastro de cliente.
begin;
select plan(23);

create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;

insert into auth.users (id, email) values
  ('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'cliente.c@teste.invalid'),
  ('d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1', 'cliente.d@teste.invalid'),
  ('a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7', 'prof.t@teste.invalid'),
  ('b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b7b7', 'prof.u@teste.invalid'),
  ('e7e7e7e7-e7e7-4e7e-8e7e-e7e7e7e7e7e7', 'sem.cadastro.v@teste.invalid');
insert into public.profiles (user_id, nome, sobrenome, perfil_profissional) values
  ('a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7', 'Tânia', 'Teixeira', 'fisioterapeuta'),
  ('b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b7b7', 'Ulisses', 'Uchoa', 'nutricionista')
  on conflict (user_id) do update set nome = excluded.nome, sobrenome = excluded.sobrenome, perfil_profissional = excluded.perfil_profissional;
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, user_id, cadastro_status, telefone, alergias, queixa_principal, observacoes, lgpd_versao) values
  ('c0000000-0000-4000-8000-0000000000c1', 'a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7', 'Clara', 'Cunha', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'completo', '11999990001', 'dipirona', 'dor no joelho', 'ANOTACAO-INTERNA-DO-PROFISSIONAL', '1.0'),
  ('d0000000-0000-4000-8000-0000000000d1', 'b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b7b7', 'Diego', 'Dias', 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1', 'completo', '11999990002', null, 'dor lombar', null, '1.1');

update public.pacientes set portal_token = 'TOKEN-SECRETO-DO-PORTAL', xp_total = 777 where id = 'c0000000-0000-4000-8000-0000000000c1';

insert into public.notas_prontuario (id, paciente_id, terapeuta_id, titulo, descricao, tipo) values
  ('ab000000-0000-4000-8000-0000000000c1', 'c0000000-0000-4000-8000-0000000000c1', 'a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7', 'NOTA-DA-CLARA-1', 'texto da primeira nota', 'evolucao'),
  ('ab000000-0000-4000-8000-0000000000c2', 'c0000000-0000-4000-8000-0000000000c1', 'b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b7b7', 'NOTA-DA-CLARA-2', 'escrita por outro profissional', 'evolucao'),
  ('ab000000-0000-4000-8000-0000000000d1', 'd0000000-0000-4000-8000-0000000000d1', 'b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b7b7', 'NOTA-DO-DIEGO', 'texto do Diego', 'evolucao');
insert into public.diagnosticos_paciente (id, paciente_id, terapeuta_id, cid_codigo, cid_descricao) values
  ('ad000000-0000-4000-8000-0000000000c1', 'c0000000-0000-4000-8000-0000000000c1', 'a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7', 'M25.5', 'Dor articular'),
  ('ad000000-0000-4000-8000-0000000000d1', 'd0000000-0000-4000-8000-0000000000d1', 'b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b7b7', 'M54.5', 'DIAGNOSTICO-DO-DIEGO');
insert into public.atestados_medicos (id, paciente_id, terapeuta_id, tipo, motivo, dias_afastamento) values
  ('a8000000-0000-4000-8000-0000000000c1', 'c0000000-0000-4000-8000-0000000000c1', 'a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7', 'afastamento', 'repouso', 3);
insert into public.sinais_vitais (id, paciente_id, terapeuta_id, peso_kg, fc) values
  ('a9000000-0000-4000-8000-0000000000c1', 'c0000000-0000-4000-8000-0000000000c1', 'a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7', 62.5, 72);

-- ══════════════════════════════════════════════════════════════════════════════════
-- 1) Permissões
-- ══════════════════════════════════════════════════════════════════════════════════
select ok(not has_function_privilege('anon', 'public.meu_historico_clinico()', 'execute'), 'visitante sem login não chama');
select ok(has_function_privilege('authenticated', 'public.meu_historico_clinico()', 'execute'), 'quem entrou chama (o banco só entrega o cadastro da própria conta)');
select ok(not has_function_privilege('authenticated', 'public._autor_do_registro(uuid)', 'execute'), 'a auxiliar do autor não é chamável de fora');

-- ══════════════════════════════════════════════════════════════════════════════════
-- 2) O cliente recebe o dele, com o autor de cada registro
-- ══════════════════════════════════════════════════════════════════════════════════
select public._pgtap_eu('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1');
set local role authenticated;
create temp table _c as select public.meu_historico_clinico() as r;
select is((select r -> 'cliente' ->> 'nome' from _c), 'CLARA', 'traz o cadastro da própria cliente (o nome sai como o gatilho do cadastro grava)');
select is((select r -> 'cliente' ->> 'alergias' from _c), 'dipirona', 'inclui o que ela declarou de saúde');
select is((select jsonb_array_length(r -> 'notas') from _c), 2, 'as duas notas do prontuário dela, de dois profissionais');
select is((select r -> 'notas' -> 0 -> 'autor' ->> 'nome' from _c), 'Tânia Teixeira', 'cada nota traz o nome de quem escreveu');
select is((select r -> 'notas' -> 0 -> 'autor' ->> 'profissao' from _c), 'fisioterapeuta', 'e a profissão');
select is((select r -> 'notas' -> 1 -> 'autor' ->> 'profissao' from _c), 'nutricionista', 'do outro profissional também');
select is((select r -> 'notas' -> 0 ->> 'titulo' from _c), 'NOTA-DA-CLARA-1', 'a nota vem completa');
select is((select jsonb_array_length(r -> 'diagnosticos') from _c), 1, 'diagnósticos');
select is((select jsonb_array_length(r -> 'atestados') from _c), 1, 'atestados');
select is((select jsonb_array_length(r -> 'sinais_vitais') from _c), 1, 'sinais vitais');
select is((select (r -> 'sinais_vitais' -> 0 ->> 'peso_kg')::numeric from _c), 62.5, 'com os valores');
select is((select jsonb_array_length(r -> 'prescricoes') from _c), 0, 'seção sem registro vem vazia (e não some)');

-- ══════════════════════════════════════════════════════════════════════════════════
-- 3) O que NÃO sai
-- ══════════════════════════════════════════════════════════════════════════════════
select is((select (r::text ~ 'DIAGNOSTICO-DO-DIEGO|NOTA-DO-DIEGO|Diego') from _c), false, 'nada de outro cliente');
select is((select (r::text ~ 'ANOTACAO-INTERNA-DO-PROFISSIONAL') from _c), false, 'a observação interna do profissional sobre o cadastro não vai');
select is((select (r::text ~ '(portal_token|TOKEN-SECRETO-DO-PORTAL|terapeuta_id|clinica_id|user_id|xp_total|777|responsavel_id)') from _c), false, 'nenhum campo interno (token do portal, ids de conta, pontos) vai na cópia');
reset role;

-- ══════════════════════════════════════════════════════════════════════════════════
-- 4) Quem não é o cliente não consegue
-- ══════════════════════════════════════════════════════════════════════════════════
select public._pgtap_eu('d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1');
set local role authenticated;
select is((select (public.meu_historico_clinico()::text ~ 'NOTA-DA-CLARA|Clara|dipirona') ), false, 'o outro cliente recebe só o dele, nunca o da Clara');
select is((select jsonb_array_length(public.meu_historico_clinico() -> 'notas')), 1, 'e o dele tem a nota dele');
reset role;

select public._pgtap_eu('a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7');
set local role authenticated;
select throws_ok($$ select public.meu_historico_clinico() $$, 'P0001', 'sem_cadastro', 'o profissional não usa a função para ler o histórico dos clientes dele (não tem cadastro de cliente)');
reset role;

select public._pgtap_eu('e7e7e7e7-e7e7-4e7e-8e7e-e7e7e7e7e7e7');
set local role authenticated;
select throws_ok($$ select public.meu_historico_clinico() $$, 'P0001', 'sem_cadastro', 'conta sem cadastro de cliente: recusa clara');
reset role;

select set_config('request.jwt.claims', '', true);
set local role authenticated;
select throws_ok($$ select public.meu_historico_clinico() $$, '42501', 'nao_autenticado', 'sem login não entrega nada');
reset role;

select * from finish();
rollback;
