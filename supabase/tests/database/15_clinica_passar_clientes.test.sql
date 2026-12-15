-- Plano Clínica, etapa 3c: o administrador passa clientes de um profissional para outro.
--   Clínica 1: A = administrador (atende), B, C e T = profissionais, R = recepção, H = convidado (ainda não aceitou), G = removido.
--   Clínica 2: E = administrador, F = profissional.   Clínica 3: N = administrador SÓ administrativo, Q = profissional.   S = quem atende sozinho.
-- Conferimos, com RLS valendo: só o administrador passa clientes, só dentro da própria clínica e só para quem atende; passa o
-- responsável e as consultas que ainda vão acontecer (não as canceladas, as passadas nem os bloqueios sem cliente); o histórico
-- escrito continua com o autor; o novo responsável é avisado; a carga da equipe só o administrador vê; e quem ainda tem cliente ou
-- consulta futura da clínica não consegue sair (nem ser removido) antes de passá-los.
begin;
select plan(99);

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'admin.a@teste.invalid'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'prof.b@teste.invalid'),
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'prof.c@teste.invalid'),
  ('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao.r@teste.invalid'),
  ('88888888-8888-4888-8888-888888888888', 'convidado.h@teste.invalid'),
  ('77777777-7777-4777-8777-777777777777', 'removido.g@teste.invalid'),
  ('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'admin.e@teste.invalid'),
  ('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'prof.f@teste.invalid'),
  ('0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a', 'admin.n@teste.invalid'),
  ('0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b', 'prof.q@teste.invalid'),
  ('55555555-5555-4555-8555-555555555555', 'solo.s@teste.invalid'),
  ('7a7a7a7a-7a7a-4a7a-8a7a-7a7a7a7a7a7a', 'prof.t@teste.invalid');

insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende) values
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Clínica 1', true, true),
  ('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'Clínica 2', true, true),
  ('f3f3f3f3-f3f3-4f3f-8f3f-f3f3f3f3f3f3', '0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a', 'Clínica 3', true, false);

-- Clientes pessoais, de antes de entrar na clínica (sem carimbo): o do B e o do A.
insert into public.pacientes (id, terapeuta_id, nome, lgpd_versao) values
  ('10000000-0000-4000-8000-0000000000b4', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Pessoal do B', '1.1'),
  ('10000000-0000-4000-8000-0000000000a3', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Pessoal do A', '1.1'),
  ('10000000-0000-4000-8000-0000000000d5', '7a7a7a7a-7a7a-4a7a-8a7a-7a7a7a7a7a7a', 'Pessoal do T', '1.1'),
  ('10000000-0000-4000-8000-0000000000a5', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Pessoal 2 do A', '1.1');
insert into public.agendamentos (id, terapeuta_id, paciente_id, titulo, data_inicio, data_fim, status) values
  ('a0000000-0000-4000-8000-0000000000a2', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '10000000-0000-4000-8000-0000000000a3', 'A futura do pessoal (fora da clínica)', now() + interval '4 days', now() + interval '4 days 1 hour', 'confirmado'),
  ('a0000000-0000-4000-8000-0000000000d5', '7a7a7a7a-7a7a-4a7a-8a7a-7a7a7a7a7a7a', '10000000-0000-4000-8000-0000000000d5', 'T futura do pessoal (fora da clínica)', now() + interval '11 days', now() + interval '11 days 1 hour', 'confirmado');

insert into public.clinica_membros (id, clinica_id, user_id, papel, status) values
  ('e1000000-0000-4000-8000-0000000000a1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'dono', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000b1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'profissional', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000c1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'profissional', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000d1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000e1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', '88888888-8888-4888-8888-888888888888', 'profissional', 'convidado'),
  ('e1000000-0000-4000-8000-0000000000e2', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', '77777777-7777-4777-8777-777777777777', 'profissional', 'removido'),
  ('e1000000-0000-4000-8000-0000000000f2', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', '7a7a7a7a-7a7a-4a7a-8a7a-7a7a7a7a7a7a', 'profissional', 'ativo'),
  ('e2000000-0000-4000-8000-0000000000e1', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'dono', 'ativo'),
  ('e2000000-0000-4000-8000-0000000000f1', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'profissional', 'ativo'),
  ('e3000000-0000-4000-8000-0000000000a1', 'f3f3f3f3-f3f3-4f3f-8f3f-f3f3f3f3f3f3', '0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a', 'dono', 'ativo'),
  ('e3000000-0000-4000-8000-0000000000b1', 'f3f3f3f3-f3f3-4f3f-8f3f-f3f3f3f3f3f3', '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b', 'profissional', 'ativo');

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
create function public._pgtap_resp(p uuid) returns uuid language sql as $$ select terapeuta_id from public.pacientes where id = p $$;
create function public._pgtap_resp_agenda(a uuid) returns uuid language sql as $$ select terapeuta_id from public.agendamentos where id = a $$;
create function public._pgtap_clinica_do_cliente(p uuid) returns uuid language sql as $$ select clinica_id from public.pacientes where id = p $$;

-- Clientes da clínica (o carimbo é posto pelo gatilho a partir do responsável).
insert into public.pacientes (id, terapeuta_id, nome, lgpd_versao) values
  ('10000000-0000-4000-8000-0000000000b1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente 1 do B', '1.1'),
  ('10000000-0000-4000-8000-0000000000b2', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente 2 do B', '1.1'),
  ('10000000-0000-4000-8000-0000000000b3', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente 3 do B', '1.1'),
  ('10000000-0000-4000-8000-0000000000a1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Cliente 1 do A', '1.1'),
  ('10000000-0000-4000-8000-0000000000a2', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Cliente 2 do A', '1.1'),
  ('10000000-0000-4000-8000-0000000000c1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'Cliente 1 do C', '1.1'),
  ('10000000-0000-4000-8000-0000000000f1', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'Cliente do F', '1.1'),
  ('10000000-0000-4000-8000-000000000051', '55555555-5555-4555-8555-555555555555', 'Cliente do S', '1.1'),
  ('10000000-0000-4000-8000-000000000091', '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b', 'Cliente do Q', '1.1');

-- Consultas do B: b1 futura (cliente b1), b2 futura (cliente b2), b3 futura CANCELADA, b4 PASSADA, b5 futura sem cliente (bloqueio),
-- b6 futura de um cliente pessoal dele. Do A: a1 (cliente a1) e a2 (cliente pessoal a3, sem carimbo). Do C: c1.
insert into public.agendamentos (id, terapeuta_id, paciente_id, titulo, data_inicio, data_fim, status) values
  ('a0000000-0000-4000-8000-0000000000b1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 'B futura 1', now() + interval '3 days', now() + interval '3 days 1 hour', 'confirmado'),
  ('a0000000-0000-4000-8000-0000000000b2', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b2', 'B futura 2', now() + interval '4 days', now() + interval '4 days 1 hour', 'confirmado'),
  ('a0000000-0000-4000-8000-0000000000b3', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 'B futura cancelada', now() + interval '5 days', now() + interval '5 days 1 hour', 'cancelado'),
  ('a0000000-0000-4000-8000-0000000000b4', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 'B passada', now() - interval '3 days', now() - interval '3 days' + interval '1 hour', 'concluido'),
  ('a0000000-0000-4000-8000-0000000000b5', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', null, 'B bloqueio', now() + interval '6 days', now() + interval '6 days 1 hour', 'bloqueado'),
  ('a0000000-0000-4000-8000-0000000000b6', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b4', 'B futura do pessoal', now() + interval '7 days', now() + interval '7 days 1 hour', 'confirmado'),
  ('a0000000-0000-4000-8000-0000000000a1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '10000000-0000-4000-8000-0000000000a1', 'A futura 1', now() + interval '3 days', now() + interval '3 days 1 hour', 'confirmado'),
  ('a0000000-0000-4000-8000-0000000000c1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000c1', 'C futura', now() + interval '3 days', now() + interval '3 days 1 hour', 'confirmado'),
  ('a0000000-0000-4000-8000-0000000000d7', '7a7a7a7a-7a7a-4a7a-8a7a-7a7a7a7a7a7a', '10000000-0000-4000-8000-0000000000b2', 'T atende o cliente 2 do B (interdisciplinar)', now() + interval '8 days', now() + interval '8 days 1 hour', 'confirmado');
insert into public.agendamentos (id, terapeuta_id, paciente_id, titulo, data_inicio, data_fim, status) values
  ('a0000000-0000-4000-8000-0000000000d6', '7a7a7a7a-7a7a-4a7a-8a7a-7a7a7a7a7a7a', '10000000-0000-4000-8000-0000000000b2', 'T passada com cliente do B', now() - interval '5 days', now() - interval '5 days' + interval '1 hour', 'concluido');
-- Cliente da clínica que ficou com G, que já saiu: o carimbo é posto à mão (G não é mais membro ativo).
insert into public.pacientes (id, terapeuta_id, nome, lgpd_versao) values ('10000000-0000-4000-8000-0000000000d1', '77777777-7777-4777-8777-777777777777', 'Cliente que ficou com o G', '1.1');
select set_config('app.carimbo_clinica', 'sim', true);
update public.pacientes set clinica_id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1' where id = '10000000-0000-4000-8000-0000000000d1';
select set_config('app.carimbo_clinica', '', true);
-- O histórico escrito pelo B no cliente 1 dele.
insert into public.notas_prontuario (id, paciente_id, terapeuta_id, titulo, descricao) values
  ('ab000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-0000000000b1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Nota do B', 'texto');

-- ── Permissões das funções ──
select ok(not has_function_privilege('anon', 'public.clinica_passar_clientes(uuid, uuid, uuid[])', 'execute'), 'visitante sem login não executa a passagem de clientes');
select ok(has_function_privilege('authenticated', 'public.clinica_passar_clientes(uuid, uuid, uuid[])', 'execute'), 'quem está logado pode chamar (a função confere se é o administrador)');
select ok(not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where p.oid = 'public.clinica_passar_clientes(uuid, uuid, uuid[])'::regprocedure and a.grantee = 0), 'PUBLIC não tem EXECUTE na passagem de clientes');
select ok(not has_function_privilege('anon', 'public.clinica_carga_da_equipe()', 'execute'), 'visitante sem login não executa a carga da equipe');
select ok(not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where p.oid = 'public.clinica_carga_da_equipe()'::regprocedure and a.grantee = 0), 'PUBLIC não tem EXECUTE na carga da equipe');

-- ── Quem NÃO pode passar clientes ──
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$ select public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0') $$, '42501', null, 'visitante sem login é barrado');
reset role;

select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0') $$, '42501', 'nao_autenticado', 'sessão sem identificação é barrada dentro da função');
reset role;

select set_config('request.jwt.claims', '{"sub":"b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0') $$, '42501', 'so_o_administrador', 'profissional não passa nem os próprios clientes');
select throws_ok($$ select public.clinica_carga_da_equipe() $$, '42501', 'so_o_administrador', 'profissional não vê a carga da equipe');
reset role;

select set_config('request.jwt.claims', '{"sub":"d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0') $$, '42501', 'so_o_administrador', 'recepção não passa clientes');
reset role;

select set_config('request.jwt.claims', '{"sub":"55555555-5555-4555-8555-555555555555","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.clinica_passar_clientes('55555555-5555-4555-8555-555555555555', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0') $$, '42501', 'so_o_administrador', 'quem atende sozinho não é administrador de clínica');
reset role;
select is(public._pgtap_resp('10000000-0000-4000-8000-0000000000b1'), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'::uuid, 'nada mudou com as tentativas barradas');

-- ── A carga da equipe (antes de qualquer passagem) ──
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.clinica_carga_da_equipe()), 6, 'a carga lista quem atende, a recepção e quem saiu mas ainda é responsável por cliente (sem convidado, sem removido sem cliente, sem outras clínicas)');
select is((select clientes from public.clinica_carga_da_equipe() where user_id = '77777777-7777-4777-8777-777777777777'), 1, 'G, que saiu da clínica, aparece com o cliente que ficou com ele');
select is((select clientes + consultas_futuras from public.clinica_carga_da_equipe() where user_id = '7a7a7a7a-7a7a-4a7a-8a7a-7a7a7a7a7a7a'), 1, 'o que T tem fora da clínica (cliente e consulta pessoais) não conta na carga, só a consulta com cliente da clínica');
select is((select consultas_futuras from public.clinica_carga_da_equipe() where user_id = '7a7a7a7a-7a7a-4a7a-8a7a-7a7a7a7a7a7a'), 1, 'T não tem cliente, só uma consulta futura com o cliente de outro profissional');
select is((select clientes from public.clinica_carga_da_equipe() where user_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'), 3, 'B tem 3 clientes na clínica (o pessoal dele não conta)');
select is((select consultas_futuras from public.clinica_carga_da_equipe() where user_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'), 3, 'B tem 3 consultas futuras com cliente (sem a cancelada, a passada e o bloqueio)');
select is((select clientes from public.clinica_carga_da_equipe() where user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'), 4, 'o administrador conta também os clientes pessoais dele');
select is((select consultas_futuras from public.clinica_carga_da_equipe() where user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'), 2, 'e as consultas futuras dele, inclusive a do cliente pessoal que ainda não estava na clínica');
select is((select clientes from public.clinica_carga_da_equipe() where user_id = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0'), 1, 'C tem 1 cliente');
select is((select clientes + consultas_futuras from public.clinica_carga_da_equipe() where user_id = 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0'), 0, 'a recepção não tem cliente nem consulta');
reset role;

-- ── Pedidos inválidos ──
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.clinica_passar_clientes(null, 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0') $$, 'P0001', 'valor_invalido', 'sem dizer de quem');
select throws_ok($$ select public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', null) $$, 'P0001', 'valor_invalido', 'sem dizer para quem');
select throws_ok($$ select public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1') $$, 'P0001', 'valor_invalido', 'de e para a mesma pessoa não faz sentido');
select throws_ok($$ select public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0') $$, 'P0001', 'destino_invalido', 'a recepção não recebe clientes');
select throws_ok($$ select public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '88888888-8888-4888-8888-888888888888') $$, 'P0001', 'destino_invalido', 'quem ainda não aceitou o convite não recebe');
select throws_ok($$ select public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '77777777-7777-4777-8777-777777777777') $$, 'P0001', 'destino_invalido', 'quem foi removido não recebe');
select throws_ok($$ select public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0') $$, 'P0001', 'destino_invalido', 'profissional de outra clínica não recebe');
select throws_ok($$ select public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '55555555-5555-4555-8555-555555555555') $$, 'P0001', 'destino_invalido', 'quem atende sozinho não recebe');
select throws_ok($$ select public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '{}') $$, 'P0001', 'valor_invalido', 'lista de clientes vazia');
select throws_ok($$ select public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', array['10000000-0000-4000-8000-0000000000b1', null]::uuid[]) $$, 'P0001', 'valor_invalido', 'lista com item vazio');
select throws_ok($$ select public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', (select array_agg(gen_random_uuid()) from generate_series(1, 1001))) $$, 'P0001', 'valor_invalido', 'mais de 1000 clientes de uma vez');
select throws_ok($$ select public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', (select array_agg(gen_random_uuid()) from generate_series(1, 1000))) $$, 'P0001', 'clientes_invalidos', 'exatamente 1000 clientes ainda é um pedido válido (aqui nenhum existe)');
select throws_ok($$ select public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', array['10000000-0000-4000-8000-0000000000c1']::uuid[]) $$, 'P0001', 'clientes_invalidos', 'cliente de outro responsável não entra na lista');
select throws_ok($$ select public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', array['10000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-0000000000b4']::uuid[]) $$, 'P0001', 'clientes_invalidos', 'o cliente pessoal do B (fora da clínica) não entra, e nada é passado pela metade');
select throws_ok($$ select public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', array['10000000-0000-4000-8000-0000000000f1']::uuid[]) $$, 'P0001', 'clientes_invalidos', 'cliente de outra clínica não entra');
select throws_ok($$ select public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', array[gen_random_uuid()]) $$, 'P0001', 'clientes_invalidos', 'cliente que não existe');
-- O administrador não mexe direto na tabela: a função é o único caminho.
select is(public._pgtap_afetadas($$ update public.pacientes set terapeuta_id = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0' where id = '10000000-0000-4000-8000-0000000000b1' $$), 0, 'direto na tabela o administrador não troca o responsável');
reset role;
select is(public._pgtap_resp('10000000-0000-4000-8000-0000000000b1'), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'::uuid, 'depois de todos os pedidos inválidos nada mudou');
select is(public._pgtap_resp('10000000-0000-4000-8000-0000000000b4'), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'::uuid, 'nem o cliente pessoal do B');

-- ── Administrador de outra clínica não mexe nesta ──
select set_config('request.jwt.claims', '{"sub":"e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', array['10000000-0000-4000-8000-0000000000b1']::uuid[]) $$, 'P0001', 'clientes_invalidos', 'o administrador da clínica 2 não pede clientes da clínica 1');
select is(public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0'), '{"clientes": 0, "consultas": 0, "sem_termo": 0}'::jsonb, 'e passar "todos" do B por lá não acha nada');
reset role;
select is(public._pgtap_resp('10000000-0000-4000-8000-0000000000b1'), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'::uuid, 'os clientes do B continuam dele');

-- ── Passar clientes escolhidos ──
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
select is(public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0',
  array['10000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-0000000000b1']::uuid[]), '{"clientes": 1, "consultas": 1, "sem_termo": 0}'::jsonb,
  'o administrador passa o cliente 1 do B para o C (repetido na lista conta uma vez) e leva a consulta futura');
reset role;
select is(public._pgtap_resp('10000000-0000-4000-8000-0000000000b1'), 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0'::uuid, 'o cliente 1 agora é do C');
select is(public._pgtap_clinica_do_cliente('10000000-0000-4000-8000-0000000000b1'), 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'::uuid, 'e continua sendo da clínica');
select is(public._pgtap_resp_agenda('a0000000-0000-4000-8000-0000000000b1'), 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0'::uuid, 'a consulta futura dele foi junto');
select is(public._pgtap_resp_agenda('a0000000-0000-4000-8000-0000000000b3'), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'::uuid, 'a consulta cancelada fica com o B');
select is(public._pgtap_resp_agenda('a0000000-0000-4000-8000-0000000000b4'), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'::uuid, 'a consulta passada fica com o B');
select is(public._pgtap_resp_agenda('a0000000-0000-4000-8000-0000000000b5'), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'::uuid, 'o bloqueio sem cliente fica com o B');
select is(public._pgtap_resp('10000000-0000-4000-8000-0000000000b2'), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'::uuid, 'o cliente 2 do B, que não foi escolhido, continua dele');
select is(public._pgtap_resp_agenda('a0000000-0000-4000-8000-0000000000b2'), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'::uuid, 'e a consulta dele também');
select is(public._pgtap_contar('notas_prontuario', $$ id = 'ab000000-0000-4000-8000-0000000000b1' and terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1' $$), 1, 'a nota que o B escreveu continua no nome dele');
select is(public._pgtap_contar('notificacoes', $$ terapeuta_id = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0' and tipo = 'clientes_passados_para_voce' and descricao = '1 cliente passou a ser seu.' $$), 1, 'o C é avisado (singular)');
select is(public._pgtap_contar('notificacoes', $$ terapeuta_id = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0' and tipo = 'clientes_passados_para_voce' and titulo = 'Clientes passaram para você' and rota = '/pacientes' and metadata->>'de' = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1' and metadata->>'clientes' = '1' and metadata->>'consultas' = '1' $$), 1, 'o aviso tem título, rota e, no detalhe, quem passou e quantos clientes e consultas');

select set_config('request.jwt.claims', '{"sub":"c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0","role":"authenticated"}', true);
set local role authenticated;
select is(public._pgtap_afetadas($$ update public.pacientes set telefone = '11999990000' where id = '10000000-0000-4000-8000-0000000000b1' $$), 1, 'o C, novo responsável, altera o cadastro do cliente');
reset role;
select set_config('request.jwt.claims', '{"sub":"b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1","role":"authenticated"}', true);
set local role authenticated;
select is(public._pgtap_afetadas($$ update public.pacientes set telefone = '11888880000' where id = '10000000-0000-4000-8000-0000000000b1' $$), 0, 'o B deixou de poder alterar o cadastro');
select is(public._pgtap_contar('pacientes', $$ id = '10000000-0000-4000-8000-0000000000b1' $$), 1, 'mas segue lendo o cliente, que é da clínica (atendimento interdisciplinar)');
select is(public._pgtap_afetadas($$ update public.notas_prontuario set descricao = 'revisada' where id = 'ab000000-0000-4000-8000-0000000000b1' $$), 1, 'e segue podendo editar a própria nota');
reset role;

-- ── Passar todos os clientes de um profissional ──
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
select is(public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0'), '{"clientes": 2, "consultas": 1, "sem_termo": 0}'::jsonb,
  'sem lista, passa todos os clientes da clínica que restavam ao B (2) e a consulta futura que faltava');
reset role;
select is(public._pgtap_resp('10000000-0000-4000-8000-0000000000b4'), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'::uuid, 'o cliente pessoal do B, que não era da clínica, fica com ele');
select is(public._pgtap_clinica_do_cliente('10000000-0000-4000-8000-0000000000b4'), null::uuid, 'e continua fora da clínica');
select is(public._pgtap_resp_agenda('a0000000-0000-4000-8000-0000000000b6'), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'::uuid, 'com a consulta do cliente pessoal');
select is(public._pgtap_contar('notificacoes', $$ terapeuta_id = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0' and descricao = '2 clientes passaram a ser seus.' $$), 1, 'o C é avisado de novo (plural)');

-- Sem nada a passar: não muda nada e ninguém é avisado.
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
select is(public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0'), '{"clientes": 0, "consultas": 0, "sem_termo": 0}'::jsonb, 'o B já não tem clientes da clínica: nada a passar');
reset role;
select is(public._pgtap_contar('notificacoes', $$ tipo = 'clientes_passados_para_voce' $$), 2, 'e nenhum aviso novo foi criado');

-- ── Cliente que ficou com quem já saiu da clínica também pode ser passado ──
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
select is(public.clinica_passar_clientes('77777777-7777-4777-8777-777777777777', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0'), '{"clientes": 1, "consultas": 0, "sem_termo": 0}'::jsonb, 'o cliente que ficou com o G passa ao C');
reset role;
select is(public._pgtap_resp('10000000-0000-4000-8000-0000000000d1'), 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0'::uuid, 'e agora é do C');

-- ── O administrador que atende recebe e passa os próprios clientes ──
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
select is(public.clinica_passar_clientes('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', array['10000000-0000-4000-8000-0000000000a5']::uuid[]),
  '{"clientes": 1, "consultas": 0, "sem_termo": 0}'::jsonb, 'escolhendo da lista, o administrador também passa um cliente pessoal dele que ainda não estava na clínica');
reset role;
select is(public._pgtap_resp('10000000-0000-4000-8000-0000000000a5'), 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0'::uuid, 'e ele é do C');
select is(public._pgtap_clinica_do_cliente('10000000-0000-4000-8000-0000000000a5'), 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'::uuid, 'e entrou na clínica');
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
select is(public.clinica_passar_clientes('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', array['10000000-0000-4000-8000-0000000000c1']::uuid[]),
  '{"clientes": 1, "consultas": 1, "sem_termo": 0}'::jsonb, 'o administrador que atende pode ficar com um cliente');
select throws_ok($$ select public.definir_administrador_atende(false) $$, 'P0001', 'administrador_tem_clientes', 'com clientes sob a responsabilidade dele, não vira conta só administrativa');
select is(public.clinica_passar_clientes('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'), '{"clientes": 4, "consultas": 3, "sem_termo": 0}'::jsonb,
  'passa todos os dele ao B: os da clínica (3, com o que recebeu) e o pessoal que ainda não estava nela (1), com as 3 consultas futuras');
reset role;
select is(public._pgtap_resp('10000000-0000-4000-8000-0000000000a3'), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'::uuid, 'o cliente pessoal do administrador também foi para o B');
select is(public._pgtap_clinica_do_cliente('10000000-0000-4000-8000-0000000000a3'), 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'::uuid, 'e entrou na clínica pelo carimbo do novo responsável');
select is(public._pgtap_resp_agenda('a0000000-0000-4000-8000-0000000000a2'), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'::uuid, 'com a consulta futura dele');
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
select is(public.definir_administrador_atende(false), false, 'sem clientes nem consultas, o administrador vira conta só administrativa');
select throws_ok($$ select public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1') $$, 'P0001', 'destino_invalido', 'e, sem atender, não recebe mais clientes');
reset role;

-- ── Administrador só administrativo de outra clínica: passa entre os profissionais, mas não fica com cliente ──
select set_config('request.jwt.claims', '{"sub":"0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.clinica_passar_clientes('0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b', '0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a') $$, 'P0001', 'destino_invalido', 'administrador que não atende não recebe clientes');
reset role;

-- ── Saída da clínica: antes, passar os clientes e as consultas ──
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.remover_membro_clinica('e1000000-0000-4000-8000-0000000000b1') $$, 'P0001', 'profissional_tem_clientes', 'o administrador não remove quem ainda é responsável por clientes da clínica');
select throws_ok($$ select public.remover_membro_clinica('e1000000-0000-4000-8000-0000000000c1') $$, 'P0001', 'profissional_tem_clientes', 'nem o C, que ficou com os clientes que recebeu');
select throws_ok($$ select public.remover_membro_clinica('e1000000-0000-4000-8000-0000000000a1') $$, 'P0001', 'nao_remove_dono', 'e continua não removendo o administrador');
reset role;
select set_config('request.jwt.claims', '{"sub":"b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.remover_membro_clinica('e1000000-0000-4000-8000-0000000000b1') $$, 'P0001', 'profissional_tem_clientes', 'o profissional também não consegue sair por conta própria com clientes da clínica');
select throws_ok($$ select public.remover_membro_clinica('e1000000-0000-4000-8000-0000000000d1') $$, 'P0001', 'sem_permissao', 'um profissional não remove a recepção');
reset role;
select set_config('request.jwt.claims', '{"sub":"e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.remover_membro_clinica('e1000000-0000-4000-8000-0000000000d1') $$, 'P0001', 'sem_permissao', 'nem o administrador de outra clínica');
reset role;

select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
select is(public.clinica_passar_clientes('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'), '{"clientes": 5, "consultas": 2, "sem_termo": 0}'::jsonb, 'o administrador passa ao B os 5 clientes do C (um veio do G e um pessoal do A) e as 2 consultas futuras deles');
select lives_ok($$ select public.remover_membro_clinica('e1000000-0000-4000-8000-0000000000c1') $$, 'sem clientes nem consultas futuras da clínica, o C é removido');
select lives_ok($$ select public.remover_membro_clinica('e1000000-0000-4000-8000-0000000000d1') $$, 'a recepção sai sem cerimônia');
select throws_ok($$ select public.remover_membro_clinica('e1000000-0000-4000-8000-0000000000f2') $$, 'P0001', 'profissional_tem_agenda', 'consulta futura com cliente de outro profissional, mesmo sem cliente dele, segura a remoção');
reset role;
select is((select status from public.clinica_membros where id = 'e1000000-0000-4000-8000-0000000000c1'), 'removido', 'o C ficou como removido');
select is((select status from public.clinica_membros where id = 'e1000000-0000-4000-8000-0000000000d1'), 'removido', 'e a recepção também');
select is((select count(*)::int from public.clinica_membros where clinica_id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1' and papel = 'profissional' and status = 'ativo'), 2, 'mas B e T seguem ativos: só quem foi escolhido sai');
select set_config('request.jwt.claims', '{"sub":"7a7a7a7a-7a7a-4a7a-8a7a-7a7a7a7a7a7a","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.remover_membro_clinica('e1000000-0000-4000-8000-0000000000f2') $$, 'P0001', 'profissional_tem_agenda', 'o T também não sai por conta própria com consulta futura');
reset role;
update public.agendamentos set status = 'cancelado' where id = 'a0000000-0000-4000-8000-0000000000d7';
insert into public.agendamentos (id, terapeuta_id, titulo, data_inicio, data_fim, status) values
  ('a0000000-0000-4000-8000-0000000000d8', '7a7a7a7a-7a7a-4a7a-8a7a-7a7a7a7a7a7a', 'T bloqueio e reunião', now() + interval '9 days', now() + interval '9 days 1 hour', 'bloqueado'),
  ('a0000000-0000-4000-8000-0000000000d9', '7a7a7a7a-7a7a-4a7a-8a7a-7a7a7a7a7a7a', 'T reunião sem cliente', now() + interval '10 days', now() + interval '10 days 1 hour', 'confirmado');
select set_config('request.jwt.claims', '{"sub":"7a7a7a7a-7a7a-4a7a-8a7a-7a7a7a7a7a7a","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.remover_membro_clinica('e1000000-0000-4000-8000-0000000000f2') $$, 'cancelada a consulta com cliente, o T sai por conta própria, mesmo com bloqueio, reunião sem cliente, consulta passada e consulta de cliente pessoal fora da clínica');
reset role;
select is((select status from public.clinica_membros where id = 'e1000000-0000-4000-8000-0000000000f2'), 'removido', 'o T saiu da clínica');
select is(public._pgtap_resp('10000000-0000-4000-8000-0000000000b4'), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'::uuid, 'o cliente pessoal do B continua com ele');
select is(public._pgtap_resp('10000000-0000-4000-8000-0000000000d5'), '7a7a7a7a-7a7a-4a7a-8a7a-7a7a7a7a7a7a'::uuid, 'e o do T também: quem sai leva o que era dele fora da clínica');

select * from finish();
rollback;
