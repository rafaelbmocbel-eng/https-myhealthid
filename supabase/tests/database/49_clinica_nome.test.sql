-- Plano Clínica: o nome da clínica. O administrador muda; a equipe lê; o nome não fica em branco e tem até 80 caracteres.
--   Clínica 1: A = administrador, B = profissional, R = recepção.   Clínica 2: E = administrador.   S = solo.
begin;
select plan(12);

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'admin.a@teste.invalid'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'prof.b@teste.invalid'),
  ('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao.r@teste.invalid'),
  ('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'admin.e@teste.invalid'),
  ('55555555-5555-4555-8555-555555555555', 'solo.s@teste.invalid');

insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende) values
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Clínica 1', true, true),
  ('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'Clínica 2', true, false);

insert into public.clinica_membros (id, clinica_id, user_id, papel, status) values
  ('e1000000-0000-4000-8000-0000000000a1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'dono', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000b1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'profissional', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000d1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao', 'ativo'),
  ('e2000000-0000-4000-8000-0000000000e1', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'dono', 'ativo');

select ok(exists (select 1 from pg_constraint where conrelid = 'public.clinicas'::regclass and conname = 'clinicas_nome_tamanho' and contype = 'c'),
  'a clínica tem a regra de tamanho do nome');

-- A equipe lê o nome, mas não muda.
select set_config('request.jwt.claims', '{"sub":"b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1","role":"authenticated"}', true);
set local role authenticated;
select is((select nome from public.clinicas where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'), 'Clínica 1', 'o profissional lê o nome da clínica');
update public.clinicas set nome = 'Nome do Profissional' where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
reset role;
select is((select nome from public.clinicas where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'), 'Clínica 1', 'o profissional não consegue mudar o nome');

select set_config('request.jwt.claims', '{"sub":"d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0","role":"authenticated"}', true);
set local role authenticated;
update public.clinicas set nome = 'Nome da Recepção' where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
reset role;
select is((select nome from public.clinicas where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'), 'Clínica 1', 'a recepção não consegue mudar o nome');

-- Quem atende sozinho não muda o nome de clínica nenhuma.
select set_config('request.jwt.claims', '{"sub":"55555555-5555-4555-8555-555555555555","role":"authenticated"}', true);
set local role authenticated;
update public.clinicas set nome = 'Nome do Solo' where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
reset role;
select is((select nome from public.clinicas where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'), 'Clínica 1', 'quem atende sozinho não consegue mudar o nome');

-- O administrador muda e respeita o tamanho: de 1 a 80 caracteres, sem ficar em branco.
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
update public.clinicas set nome = 'Clínica Renomeada' where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
select is((select nome from public.clinicas where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'), 'Clínica Renomeada', 'o administrador muda o nome');
select lives_ok($$ update public.clinicas set nome = repeat('x', 80) where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1' $$, 'nome de 80 caracteres vale');
select throws_ok($$ update public.clinicas set nome = repeat('x', 81) where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1' $$, '23514', null, 'nome de 81 caracteres não vale');
select throws_ok($$ update public.clinicas set nome = '' where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1' $$, '23514', null, 'nome vazio não vale');
select throws_ok($$ update public.clinicas set nome = '    ' where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1' $$, '23514', null, 'nome só com espaços não vale');
select lives_ok($$ update public.clinicas set nome = 'X' where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1' $$, 'nome de uma letra vale');
update public.clinicas set nome = 'Nome Errado' where id = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2';
reset role;
select is((select nome from public.clinicas where id = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2'), 'Clínica 2', 'o administrador de uma clínica não muda o nome de outra');

select * from finish();
rollback;
