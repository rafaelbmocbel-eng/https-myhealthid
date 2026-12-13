-- Plano Clínica, etapa 1: administrador único e locais de atendimento.
--   A = administrador (dono) da clínica 1 e também atende; B = profissional da clínica 1; D = recepção da clínica 1;
--   C = profissional que NÃO é da clínica 1; E = dono de outra clínica (a clínica 2).
-- Conferimos, com RLS valendo: só A administra (locais, vínculos, membros, convites); a equipe lê; quem é de fora não lê nem
-- escreve; ninguém vira dono nem toma a clínica; o local do agendamento só vale para quem é da clínica dele.
begin;
select plan(47);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'dono.a@teste.invalid'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'prof.b@teste.invalid'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'fora.c@teste.invalid'),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'recepcao.d@teste.invalid'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'dono.e@teste.invalid');

insert into public.clinicas (id, dono_user_id, nome, ativa) values
  ('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Clínica 1', true),
  ('c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'Clínica 2', true);
insert into public.clinica_membros (id, clinica_id, user_id, papel, status) values
  ('a0000000-0000-4000-8000-00000000000a', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'dono', 'ativo'),
  ('b0000000-0000-4000-8000-00000000000b', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'profissional', 'ativo'),
  ('d0000000-0000-4000-8000-00000000000d', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'recepcao', 'ativo'),
  ('e0000000-0000-4000-8000-00000000000e', 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'dono', 'ativo');
insert into public.clinica_convites (clinica_id, email, papel) values
  ('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'novo@teste.invalid', 'profissional');
-- Um local da clínica 2, para provar que a clínica 1 não consegue usá-lo.
insert into public.clinica_locais (id, clinica_id, nome) values
  ('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2', 'Sede da clínica 2');

create function public._pgtap_contar(tabela text, filtro text) returns int language plpgsql as $$
declare n int;
begin
  execute format('select count(*) from public.%I where %s', tabela, filtro) into n;
  return n;
end $$;
create function public._pgtap_afetadas(comando text) returns int language plpgsql as $$
declare n int;
begin
  execute 'with x as (' || comando || ' returning 1) select count(*) from x' into n;
  return n;
end $$;

-- ── Administrador único (travas de banco, como superusuário) ──
select throws_ok($$ update public.clinicas set dono_user_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' where id = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1' $$,
  'P0001', null, 'o administrador da clínica não pode ser trocado nem por quem tem acesso total');
select throws_ok($$ insert into public.clinica_membros (clinica_id, user_id, papel, status) values ('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'dono', 'ativo') $$,
  'P0001', null, 'o papel dono não pode ser dado a quem não é o administrador');
select throws_ok($$ update public.clinica_membros set papel = 'dono' where id = 'b0000000-0000-4000-8000-00000000000b' $$,
  'P0001', null, 'promover um profissional a dono pelo vínculo também é barrado');
select throws_ok($$ insert into public.clinicas (dono_user_id, nome) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Segunda clínica da A') $$,
  '23505', null, 'um login é dono de no máximo uma clínica');

-- ── A (administrador) ──
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$ insert into public.clinica_locais (id, clinica_id, nome, endereco) values
  ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'Centro', 'Rua A, 100'),
  ('11111111-0000-4000-8000-000000000002', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'Zona Sul', null),
  ('11111111-0000-4000-8000-000000000003', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'Zona Norte', null) $$,
  'o administrador cadastra locais na própria clínica');
select throws_ok($$ insert into public.clinica_locais (clinica_id, nome) values ('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', '  centro ') $$,
  '23505', null, 'não há dois locais com o mesmo nome (maiúscula e espaço não enganam)');
select throws_ok($$ insert into public.clinica_locais (clinica_id, nome) values ('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', '   ') $$,
  '23514', null, 'local sem nome não existe');
select throws_ok($$ insert into public.clinica_locais (clinica_id, nome) values ('c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2', 'Invasão') $$,
  '42501', null, 'o administrador de uma clínica não cadastra local em outra clínica');
select lives_ok($$ insert into public.clinica_membro_locais (membro_id, local_id, clinica_id) values
  ('b0000000-0000-4000-8000-00000000000b', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'),
  ('b0000000-0000-4000-8000-00000000000b', '11111111-0000-4000-8000-000000000002', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'),
  ('a0000000-0000-4000-8000-00000000000a', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1') $$,
  'o administrador liga os profissionais (e a si mesmo) aos locais em que atendem');
select throws_ok($$ insert into public.clinica_membro_locais (membro_id, local_id, clinica_id) values
  ('b0000000-0000-4000-8000-00000000000b', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1') $$,
  'P0001', null, 'não se liga um profissional a um local de outra clínica');
select throws_ok($$ insert into public.clinica_membro_locais (membro_id, local_id, clinica_id) values
  ('e0000000-0000-4000-8000-00000000000e', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1') $$,
  'P0001', null, 'não se liga ao local um membro de outra clínica');
select is(public._pgtap_contar('clinica_convites', 'true'), 1, 'o administrador vê os convites pendentes da clínica');
select lives_ok($$ insert into public.agendamentos (id, terapeuta_id, titulo, data_inicio, data_fim, local_id) values
  ('a1a1a1a1-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Sessão da A no Centro', now() + interval '1 day', now() + interval '1 day 1 hour', '11111111-0000-4000-8000-000000000001') $$,
  'o administrador também atende e agenda no próprio local');
select throws_ok($$ update clinicas set dono_user_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' where id = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1' $$,
  'P0001', null, 'nem o administrador passa a clínica para outro login pelo app');
reset role;

-- ── B (profissional da clínica) ──
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
set local role authenticated;
select is(public._pgtap_contar('clinica_locais', $$ clinica_id = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1' $$), 3, 'o profissional lê os locais da própria clínica');
select is(public._pgtap_contar('clinica_locais', $$ clinica_id = 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2' $$), 0, 'o profissional não lê os locais de outra clínica');
select is(public._pgtap_contar('clinica_membro_locais', 'true'), 3, 'o profissional lê os vínculos de local da própria clínica');
select throws_ok($$ insert into public.clinica_locais (clinica_id, nome) values ('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'Criado pelo B') $$,
  '42501', null, 'o profissional não cadastra local');
select is(public._pgtap_afetadas($$ update public.clinica_locais set nome = 'Mudado pelo B' where id = '11111111-0000-4000-8000-000000000001' $$), 0, 'o profissional não altera local');
select is(public._pgtap_afetadas($$ delete from public.clinica_locais where id = '11111111-0000-4000-8000-000000000001' $$), 0, 'o profissional não apaga local');
select throws_ok($$ insert into public.clinica_membro_locais (membro_id, local_id, clinica_id) values
  ('b0000000-0000-4000-8000-00000000000b', '11111111-0000-4000-8000-000000000003', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1') $$,
  '42501', null, 'o profissional não se liga sozinho a um local');
select throws_ok($$ insert into public.clinica_membros (clinica_id, user_id, papel, status) values ('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'dono', 'ativo') $$,
  'P0001', null, 'o profissional não se dá o papel de dono');
select is(public._pgtap_afetadas($$ update public.clinicas set nome = 'Tomada pelo B' where id = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1' $$), 0, 'o profissional não altera a clínica');
select is(public._pgtap_afetadas($$ update public.clinica_membros set papel = 'dono' where id = 'b0000000-0000-4000-8000-00000000000b' $$), 0, 'o profissional não se promove a dono');
select is(public._pgtap_contar('clinica_convites', 'true'), 0, 'o profissional não vê os convites');
select lives_ok($$ insert into public.agendamentos (id, terapeuta_id, titulo, data_inicio, data_fim, local_id) values
  ('b1b1b1b1-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Sessão do B na Zona Sul', now() + interval '2 days', now() + interval '2 days 1 hour', '11111111-0000-4000-8000-000000000002') $$,
  'o profissional agenda em um local da própria clínica');
select lives_ok($$ insert into public.agendamentos (terapeuta_id, titulo, data_inicio, data_fim) values
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Sessão sem local', now() + interval '3 days', now() + interval '3 days 1 hour') $$,
  'agendar sem dizer o local continua funcionando (modo solo e agendas antigas)');
select throws_ok($$ insert into public.agendamentos (terapeuta_id, titulo, data_inicio, data_fim, local_id) values
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Local de outra clínica', now() + interval '4 days', now() + interval '4 days 1 hour', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2') $$,
  'P0001', null, 'agendar em local de outra clínica é barrado');
select throws_ok($$ insert into public.agendamentos (terapeuta_id, titulo, data_inicio, data_fim, local_id) values
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Local que não existe', now() + interval '4 days', now() + interval '4 days 1 hour', '99999999-9999-4999-8999-999999999999') $$,
  'P0001', null, 'agendar em local que não existe é barrado');
reset role;

-- ── D (recepção) ──
select set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-4ddd-8ddd-dddddddddddd","role":"authenticated"}', true);
set local role authenticated;
select is(public._pgtap_contar('clinica_locais', $$ clinica_id = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1' $$), 3, 'a recepção lê os locais da clínica');
select throws_ok($$ insert into public.clinica_locais (clinica_id, nome) values ('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'Criado pela recepção') $$,
  '42501', null, 'a recepção não cadastra local');
select is(public._pgtap_contar('clinica_convites', 'true'), 0, 'a recepção não vê os convites');
reset role;

-- ── C (profissional de fora) e E (dono de outra clínica) ──
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated"}', true);
set local role authenticated;
select is(public._pgtap_contar('clinica_locais', 'true'), 0, 'quem é de fora não lê local nenhum');
select is(public._pgtap_contar('clinica_membro_locais', 'true'), 0, 'quem é de fora não lê vínculo nenhum');
select throws_ok($$ insert into public.agendamentos (terapeuta_id, titulo, data_inicio, data_fim, local_id) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Local de clínica alheia', now() + interval '5 days', now() + interval '5 days 1 hour', '11111111-0000-4000-8000-000000000001') $$,
  'P0001', null, 'quem não é da clínica não agenda no local dela');
select throws_ok($$ insert into public.clinica_locais (clinica_id, nome) values ('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'Invasão do C') $$,
  '42501', null, 'quem é de fora não cadastra local na clínica alheia');
select throws_ok($$ insert into public.clinica_membros (clinica_id, user_id, papel, status) values ('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'profissional', 'ativo') $$,
  '42501', null, 'ninguém entra sozinho na clínica: o vínculo só o administrador cria (ou o convite)');
reset role;
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee","role":"authenticated"}', true);
set local role authenticated;
select is(public._pgtap_contar('clinica_locais', $$ clinica_id = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1' $$), 0, 'o dono de outra clínica não lê os locais desta');
select is(public._pgtap_afetadas($$ update public.clinica_locais set nome = 'Mudado pelo E' where id = '11111111-0000-4000-8000-000000000001' $$), 0, 'o dono de outra clínica não altera os locais desta');
reset role;

-- ── Visitante sem login ──
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select is(public._pgtap_contar('clinica_locais', 'true'), 0, 'visitante sem login não lê locais');
select is(public._pgtap_contar('clinica_membro_locais', 'true'), 0, 'visitante sem login não lê vínculos');
reset role;

-- ── Local desativado e local apagado ──
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;
select is(public._pgtap_afetadas($$ update public.clinica_locais set ativo = false where id = '11111111-0000-4000-8000-000000000002' $$), 1, 'o administrador desativa um local');
reset role;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ insert into public.agendamentos (terapeuta_id, titulo, data_inicio, data_fim, local_id) values
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'No local desativado', now() + interval '6 days', now() + interval '6 days 1 hour', '11111111-0000-4000-8000-000000000002') $$,
  'P0001', null, 'não se agenda em local desativado');
select lives_ok($$ update public.agendamentos set observacoes = 'ajuste' where id = 'b1b1b1b1-0000-4000-8000-000000000001' $$,
  'o agendamento antigo, que já estava no local agora desativado, continua editável');
reset role;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;
select is(public._pgtap_afetadas($$ delete from public.clinica_locais where id = '11111111-0000-4000-8000-000000000001' $$), 1, 'o administrador apaga um local');
reset role;
select is((select local_id from public.agendamentos where id = 'a1a1a1a1-0000-4000-8000-000000000001'), null::uuid, 'apagar o local não apaga o agendamento: ele só fica sem local');
select is((select count(*)::int from public.clinica_membro_locais where local_id = '11111111-0000-4000-8000-000000000001'), 0, 'apagar o local desfaz os vínculos dele');

select * from finish();
rollback;
