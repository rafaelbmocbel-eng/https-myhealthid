-- Plano Clínica: o endereço único da clínica. O administrador altera; a equipe lê; outra clínica e quem atende sozinho não veem.
--   Clínica 1: A = administrador, B = profissional, R = recepção, M = removido.   Clínica 2: E = administrador.   S = solo.
begin;
select plan(13);

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'admin.a@teste.invalid'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'prof.b@teste.invalid'),
  ('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao.r@teste.invalid'),
  ('70707070-7070-4070-8070-707070707070', 'removido.m@teste.invalid'),
  ('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'admin.e@teste.invalid'),
  ('55555555-5555-4555-8555-555555555555', 'solo.s@teste.invalid');

insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende, endereco) values
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Clínica 1', true, true, 'Rua A, 10 - Centro'),
  ('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'Clínica 2', true, false, 'Rua B, 20');

insert into public.clinica_membros (id, clinica_id, user_id, papel, status) values
  ('e1000000-0000-4000-8000-0000000000a1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'dono', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000b1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'profissional', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000d1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao', 'ativo'),
  ('e1000000-0000-4000-8000-000000000071', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', '70707070-7070-4070-8070-707070707070', 'profissional', 'removido'),
  ('e2000000-0000-4000-8000-0000000000e1', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'dono', 'ativo');

select ok(exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'clinicas' and column_name = 'endereco' and is_nullable = 'YES'),
  'a clínica tem a coluna endereço, que pode ficar em branco');

-- A equipe da clínica 1 lê o endereço dela.
select set_config('request.jwt.claims', '{"sub":"b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1","role":"authenticated"}', true);
set local role authenticated;
select is((select endereco from public.clinicas where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'), 'Rua A, 10 - Centro', 'o profissional lê o endereço da clínica');
select is((select count(*)::int from public.clinicas where id = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2'), 0, 'e não vê a outra clínica');
update public.clinicas set endereco = 'Rua do Profissional, 1' where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
reset role;
select is((select endereco from public.clinicas where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'), 'Rua A, 10 - Centro', 'o profissional não consegue mudar o endereço');

select set_config('request.jwt.claims', '{"sub":"d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0","role":"authenticated"}', true);
set local role authenticated;
select is((select endereco from public.clinicas where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'), 'Rua A, 10 - Centro', 'a recepção lê o endereço da clínica');
update public.clinicas set endereco = 'Rua da Recepção, 2' where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
reset role;
select is((select endereco from public.clinicas where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'), 'Rua A, 10 - Centro', 'a recepção não consegue mudar o endereço');

-- Removido e quem atende sozinho não leem.
select set_config('request.jwt.claims', '{"sub":"70707070-7070-4070-8070-707070707070","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.clinicas where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'), 0, 'quem foi removido da clínica não lê o endereço');
reset role;
select set_config('request.jwt.claims', '{"sub":"55555555-5555-4555-8555-555555555555","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.clinicas), 0, 'quem atende sozinho não lê endereço de clínica nenhuma');
reset role;

-- O administrador altera, limpa e respeita o tamanho.
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
update public.clinicas set endereco = 'Av. Nova, 300 - Sala 2' where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
select is((select endereco from public.clinicas where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'), 'Av. Nova, 300 - Sala 2', 'o administrador muda o endereço');
update public.clinicas set endereco = null where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
select is((select endereco from public.clinicas where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'), null, 'o administrador pode deixar em branco');
select lives_ok($$ update public.clinicas set endereco = repeat('x', 200) where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1' $$, 'endereço de 200 caracteres vale');
select throws_ok($$ update public.clinicas set endereco = repeat('x', 201) where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1' $$, '23514', null, 'endereço de 201 caracteres não vale');
update public.clinicas set endereco = 'Rua Errada, 9' where id = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2';
reset role;
select is((select endereco from public.clinicas where id = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2'), 'Rua B, 20', 'o administrador de uma clínica não muda o endereço de outra');

select * from finish();
rollback;
