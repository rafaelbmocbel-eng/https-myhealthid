-- Decisão do Rafael (16/12/2026): todo cliente de quem atende na clínica pertence à clínica (clinica_id); outro profissional só lê
-- o prontuário (cadastro completo + histórico clínico) depois de o cliente aceitar o termo atual (1.1).
--   Clínica F: A = administrador (atende), B = profissional, W = profissional (cenário "incluir meus clientes"), R = recepção.
--   Clínica G: Z = administrador que NÃO atende, Y = profissional. Q = profissional sem clínica.
--   a1 (termo 1.0), a2 (sem termo), a3 (1.1) = clientes do A. b1 (1.0), b2 (1.1) = clientes do B. q1 = cliente do Q. z1 = cliente do Z.
begin;
select plan(59);

create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;
create function public._pgtap_barra() returns trigger language plpgsql as $$
begin
  if new.id = '10000000-0000-4000-8000-0000000000a2' then raise exception 'cliente barrado de propósito'; end if;
  return new;
end $$;
create table public._pgtap_guarda (chave text primary key, valor int);
grant all on public._pgtap_guarda to authenticated;

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'admin.a@teste.invalid'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'prof.b@teste.invalid'),
  ('c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3', 'prof.w@teste.invalid'),
  ('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao.r@teste.invalid'),
  ('e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2', 'admin.z@teste.invalid'),
  ('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'prof.y@teste.invalid'),
  ('a9a9a9a9-a9a9-4a9a-8a9a-a9a9a9a9a9a9', 'solo.q@teste.invalid');
insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende) values
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Clínica F', true, true),
  ('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f1', 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2', 'Clínica G', true, false);
insert into public.clinica_membros (id, clinica_id, user_id, papel, status) values
  ('e1000000-0000-4000-8000-0000000000a1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'dono', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000b1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'profissional', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000c3', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3', 'profissional', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000d1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao', 'ativo'),
  ('e2000000-0000-4000-8000-0000000000e2', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f1', 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2', 'dono', 'ativo'),
  ('e2000000-0000-4000-8000-0000000000f2', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f1', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'profissional', 'ativo');

-- ══════════════════════════════════════════════════════════════════════════════════
-- 1) Estrutura e permissões
-- ══════════════════════════════════════════════════════════════════════════════════
select ok(has_function_privilege('authenticated', 'public.termo_lgpd_atual_aceito(text)', 'execute'), 'quem entrou consegue conferir o termo (a política de leitura roda com os direitos de quem lê)');
select ok(not has_function_privilege('authenticated', 'public.clinica_trazer_clientes_do_administrador(uuid)', 'execute'), 'a carga dos clientes do administrador não fica aberta a quem entrou');
select ok(not has_function_privilege('anon', 'public.clinica_trazer_clientes_do_administrador(uuid)', 'execute'), 'nem ao visitante');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'pacientes'
            and policyname = 'Profissionais da clinica leem os clientes da clinica' and qual like '%termo_lgpd_atual_aceito%'), 1,
  'a política de leitura do cadastro pela equipe exige o termo atual');

-- ══════════════════════════════════════════════════════════════════════════════════
-- 2) O carimbo da clínica não espera o aceite
-- ══════════════════════════════════════════════════════════════════════════════════
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, lgpd_versao) values
  ('10000000-0000-4000-8000-0000000000a1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Cliente', 'A1 antigo', '1.0'),
  ('10000000-0000-4000-8000-0000000000a2', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Cliente', 'A2 sem termo', null),
  ('10000000-0000-4000-8000-0000000000a3', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Cliente', 'A3 atual', '1.1'),
  ('10000000-0000-4000-8000-0000000000b1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente', 'B1 antigo', '1.0'),
  ('10000000-0000-4000-8000-0000000000b2', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente', 'B2 atual', '1.1'),
  ('10000000-0000-4000-8000-0000000000c1', 'a9a9a9a9-a9a9-4a9a-8a9a-a9a9a9a9a9a9', 'Cliente', 'Q1 sem clínica', '1.0'),
  ('10000000-0000-4000-8000-0000000000d1', 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2', 'Cliente', 'Z1 outra clínica', '1.0');

select is((select count(*)::int from public.pacientes where id in ('10000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-0000000000a2', '10000000-0000-4000-8000-0000000000a3')
            and clinica_id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'), 3, 'os três clientes do administrador entram na clínica, tenham ou não o termo atual');
select is((select count(*)::int from public.pacientes where id in ('10000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-0000000000b2')
            and clinica_id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'), 2, 'os clientes do profissional também');
select is((select clinica_id from public.pacientes where id = '10000000-0000-4000-8000-0000000000c1'), null, 'quem atende sozinho (sem clínica) continua sem carimbo');
select is((select clinica_id from public.pacientes where id = '10000000-0000-4000-8000-0000000000d1'), 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f1'::uuid, 'cada cliente entra na clínica de quem o atende');

insert into public.pacientes (id, terapeuta_id, nome, sobrenome, lgpd_versao) values
  ('10000000-0000-4000-8000-0000000000e1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente', 'Novo cadastro', '1.0');
select is((select clinica_id from public.pacientes where id = '10000000-0000-4000-8000-0000000000e1'), 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'::uuid, 'cadastro novo com termo antigo já nasce na clínica');
update public.pacientes set terapeuta_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1' where id = '10000000-0000-4000-8000-0000000000e1';
select is((select clinica_id from public.pacientes where id = '10000000-0000-4000-8000-0000000000e1'), 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'::uuid, 'passar para outro profissional da clínica mantém na clínica');
update public.pacientes set terapeuta_id = 'a9a9a9a9-a9a9-4a9a-8a9a-a9a9a9a9a9a9' where id = '10000000-0000-4000-8000-0000000000e1';
select is((select clinica_id from public.pacientes where id = '10000000-0000-4000-8000-0000000000e1'), null, 'passar para quem não tem clínica tira o carimbo');
update public.pacientes set lgpd_versao = '1.1' where id = '10000000-0000-4000-8000-0000000000e1';
update public.pacientes set terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1' where id = '10000000-0000-4000-8000-0000000000e1';
select is((select clinica_id from public.pacientes where id = '10000000-0000-4000-8000-0000000000e1'), 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'::uuid, 'voltando para a clínica, volta o carimbo');
update public.pacientes set clinica_id = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f1' where id = '10000000-0000-4000-8000-0000000000e1';
select is((select clinica_id from public.pacientes where id = '10000000-0000-4000-8000-0000000000e1'), 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'::uuid, 'ninguém escolhe a clínica na mão: o gatilho devolve o valor');

-- Prontuário: uma nota por cliente, escrita por quem atende.
insert into public.notas_prontuario (id, paciente_id, terapeuta_id, titulo, descricao) values
  ('ab000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-0000000000a1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Nota do A1', 't'),
  ('ab000000-0000-4000-8000-0000000000a3', '10000000-0000-4000-8000-0000000000a3', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Nota do A3', 't'),
  ('ab000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-0000000000b1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Nota do B1', 't'),
  ('ab000000-0000-4000-8000-0000000000b2', '10000000-0000-4000-8000-0000000000b2', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Nota do B2', 't'),
  ('ab000000-0000-4000-8000-0000000000d1', '10000000-0000-4000-8000-0000000000d1', 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2', 'Nota do Z1', 't');

-- ══════════════════════════════════════════════════════════════════════════════════
-- 3) Leitura pela equipe: só com o aceite do termo atual
-- ══════════════════════════════════════════════════════════════════════════════════
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select is((select count(*)::int from public.pacientes where id in ('10000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-0000000000b2')), 2, 'B lê os próprios clientes, aceitaram ou não');
select is((select count(*)::int from public.notas_prontuario where paciente_id in ('10000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-0000000000b2')), 2, 'e o histórico deles');
select is((select count(*)::int from public.pacientes where id = '10000000-0000-4000-8000-0000000000a3'), 1, 'B lê o cadastro do cliente do A que aceitou o termo atual');
select is((select count(*)::int from public.notas_prontuario where paciente_id = '10000000-0000-4000-8000-0000000000a3'), 1, 'e o histórico dele');
select is((select count(*)::int from public.pacientes where id in ('10000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-0000000000a2')), 0, 'B não lê o cadastro dos clientes do A que não aceitaram (termo antigo ou sem termo)');
select is((select count(*)::int from public.notas_prontuario where paciente_id in ('10000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-0000000000a2')), 0, 'nem o histórico deles');
select is((select count(*)::int from public.pacientes where id in ('10000000-0000-4000-8000-0000000000c1', '10000000-0000-4000-8000-0000000000d1')), 0, 'e nada de fora da clínica');
select is((select count(*)::int from public.ids_clientes_da_minha_clinica() i where i in ('10000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-0000000000a2', '10000000-0000-4000-8000-0000000000a3', '10000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-0000000000b2')), 2,
  'a lista de clientes que a equipe lê só traz quem aceitou (a3 e b2)');
reset role;

select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select is((select count(*)::int from public.pacientes where id in ('10000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-0000000000a2', '10000000-0000-4000-8000-0000000000a3')), 3, 'o administrador que atende lê todos os próprios clientes');
select is((select count(*)::int from public.notas_prontuario where paciente_id in ('10000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-0000000000a3')), 2, 'e o histórico deles');
select is((select count(*)::int from public.pacientes where id = '10000000-0000-4000-8000-0000000000b2'), 1, 'lê o cliente do B que aceitou');
select is((select count(*)::int from public.pacientes where id = '10000000-0000-4000-8000-0000000000b1'), 0, 'mas não o cliente do B que não aceitou');
select is((select count(*)::int from public.notas_prontuario where paciente_id = '10000000-0000-4000-8000-0000000000b1'), 0, 'nem o histórico dele');
select is((select count(*)::int from public.notas_prontuario where paciente_id = '10000000-0000-4000-8000-0000000000b2'), 1, 'o histórico de quem aceitou, sim');
reset role;

select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select is((select count(*)::int from public.clinica_clientes(null, 200, 0) where id in ('10000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-0000000000a2', '10000000-0000-4000-8000-0000000000a3', '10000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-0000000000b2')), 5,
  'a recepção vê todos os clientes da clínica na lista administrativa (nome e contato), aceitaram ou não');
select is((select count(*)::int from public.pacientes where id in ('10000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-0000000000a3', '10000000-0000-4000-8000-0000000000b2')), 0, 'mas não lê o cadastro completo de ninguém');
select is((select count(*)::int from public.notas_prontuario where paciente_id in ('10000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-0000000000a3', '10000000-0000-4000-8000-0000000000b2')), 0, 'nem o histórico clínico');
reset role;

select public._pgtap_eu('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2');
set local role authenticated;
select is((select count(*)::int from public.pacientes where id in ('10000000-0000-4000-8000-0000000000a3', '10000000-0000-4000-8000-0000000000b2', '10000000-0000-4000-8000-0000000000a1')), 0, 'profissional de outra clínica não lê nenhum cliente desta');
select is((select count(*)::int from public.notas_prontuario where paciente_id in ('10000000-0000-4000-8000-0000000000a3', '10000000-0000-4000-8000-0000000000b2')), 0, 'nem o histórico');
reset role;

select public._pgtap_eu('a9a9a9a9-a9a9-4a9a-8a9a-a9a9a9a9a9a9');
set local role authenticated;
select is((select count(*)::int from public.pacientes where id in ('10000000-0000-4000-8000-0000000000a3', '10000000-0000-4000-8000-0000000000b2', '10000000-0000-4000-8000-0000000000c1')), 1, 'quem atende sozinho lê só o próprio cliente');
select throws_ok($$ select public.incluir_meus_clientes_na_clinica() $$, 'P0001', 'sem_clinica', 'quem não está numa clínica não tem para onde incluir');
reset role;

-- ══════════════════════════════════════════════════════════════════════════════════
-- 4) O aceite abre o prontuário para a equipe
-- ══════════════════════════════════════════════════════════════════════════════════
update public.pacientes set lgpd_versao = '1.1' where id = '10000000-0000-4000-8000-0000000000b1';
select is((select clinica_id from public.pacientes where id = '10000000-0000-4000-8000-0000000000b1'), 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'::uuid, 'o aceite não mexe no carimbo (já estava na clínica)');
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select is((select count(*)::int from public.pacientes where id = '10000000-0000-4000-8000-0000000000b1'), 1, 'depois do aceite, o administrador lê o cadastro do cliente do B');
select is((select count(*)::int from public.notas_prontuario where paciente_id = '10000000-0000-4000-8000-0000000000b1'), 1, 'e o histórico dele');
reset role;
update public.pacientes set lgpd_versao = '1.1' where id = '10000000-0000-4000-8000-0000000000a1';
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select is((select count(*)::int from public.notas_prontuario where paciente_id = '10000000-0000-4000-8000-0000000000a1'), 1, 'depois do aceite, o B lê o histórico do cliente do A');
reset role;
update public.pacientes set lgpd_versao = '1.0' where id = '10000000-0000-4000-8000-0000000000a1';
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select is((select count(*)::int from public.notas_prontuario where paciente_id = '10000000-0000-4000-8000-0000000000a1'), 0, 'se o termo atual deixa de valer para o cliente, a leitura da equipe fecha de novo');
reset role;

-- ══════════════════════════════════════════════════════════════════════════════════
-- 5) "Incluir meus clientes": traz todos, e conta os que ainda precisam do aceite
-- ══════════════════════════════════════════════════════════════════════════════════
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, lgpd_versao) values
  ('20000000-0000-4000-8000-0000000000a1', 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3', 'Cliente', 'W1 antigo', '1.0'),
  ('20000000-0000-4000-8000-0000000000a2', 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3', 'Cliente', 'W2 sem termo', null),
  ('20000000-0000-4000-8000-0000000000a3', 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3', 'Cliente', 'W3 atual', '1.1'),
  ('20000000-0000-4000-8000-0000000000b1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente', 'B3 antigo', '1.0');
insert into public.agendamentos (id, terapeuta_id, paciente_id, titulo, data_inicio, data_fim) values
  ('a2000000-0000-4000-8000-0000000000a1', 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3', '20000000-0000-4000-8000-0000000000a1', 'Futura do W', now() + interval '1 day', now() + interval '1 day 1 hour'),
  ('a2000000-0000-4000-8000-0000000000a2', 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3', '20000000-0000-4000-8000-0000000000a2', 'Passada do W', now() - interval '2 days', now() - interval '2 days' + interval '1 hour');
do $$ begin
  perform set_config('app.carimbo_clinica', 'sim', true);
  update public.pacientes set clinica_id = null where terapeuta_id in ('c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1') and id in
    ('20000000-0000-4000-8000-0000000000a1', '20000000-0000-4000-8000-0000000000a2', '20000000-0000-4000-8000-0000000000a3', '20000000-0000-4000-8000-0000000000b1');
  update public.agendamentos set clinica_id = null where terapeuta_id = 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3';
  perform set_config('app.carimbo_clinica', '', true);
end $$;
select is((select count(*)::int from public.pacientes where id in ('20000000-0000-4000-8000-0000000000a1', '20000000-0000-4000-8000-0000000000a2', '20000000-0000-4000-8000-0000000000a3') and clinica_id is null), 3, 'partida: os três clientes do W estão sem a clínica (como antes da decisão)');

select public._pgtap_eu('c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3');
set local role authenticated;
select is(public.incluir_meus_clientes_na_clinica(), jsonb_build_object('clientes', 3, 'atendimentos', 1, 'sem_termo', 2),
  'traz os 3 clientes (qualquer termo), a consulta futura, e conta 2 que ainda precisam do aceite');
select is(public.incluir_meus_clientes_na_clinica(), jsonb_build_object('clientes', 0, 'atendimentos', 0, 'sem_termo', 2), 'repetir não muda nada');
reset role;
select is((select count(*)::int from public.pacientes where id in ('20000000-0000-4000-8000-0000000000a1', '20000000-0000-4000-8000-0000000000a2', '20000000-0000-4000-8000-0000000000a3') and clinica_id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'), 3, 'os três ficaram na clínica');
select is((select clinica_id from public.agendamentos where id = 'a2000000-0000-4000-8000-0000000000a1'), 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'::uuid, 'a consulta futura ficou na clínica');
select is((select clinica_id from public.agendamentos where id = 'a2000000-0000-4000-8000-0000000000a2'), null, 'a consulta passada não é mexida');
select is((select clinica_id from public.pacientes where id = '20000000-0000-4000-8000-0000000000b1'), null, 'cliente de outro profissional não é trazido por quem chamou');

-- ══════════════════════════════════════════════════════════════════════════════════
-- 6) Carga dos clientes do administrador que atende (feita uma vez na migração)
-- ══════════════════════════════════════════════════════════════════════════════════
insert into public.agendamentos (id, terapeuta_id, paciente_id, titulo, data_inicio, data_fim) values
  ('a2000000-0000-4000-8000-0000000000b1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '10000000-0000-4000-8000-0000000000a3', 'Futura do A', now() + interval '2 days', now() + interval '2 days 1 hour'),
  ('a2000000-0000-4000-8000-0000000000b2', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '10000000-0000-4000-8000-0000000000a3', 'Passada do A', now() - interval '3 days', now() - interval '3 days' + interval '1 hour');
do $$ begin
  perform set_config('app.carimbo_clinica', 'sim', true);
  update public.pacientes set clinica_id = null where terapeuta_id in ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2');
  update public.agendamentos set clinica_id = null where terapeuta_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
  perform set_config('app.carimbo_clinica', '', true);
  insert into public._pgtap_guarda (chave, valor) values
    ('clientes_do_a', (select count(*) from public.pacientes where terapeuta_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1' and clinica_id is null));
end $$;
select is((select valor from public._pgtap_guarda where chave = 'clientes_do_a'), 3, 'partida: todos os clientes do administrador estão sem a clínica');

select is(public.clinica_trazer_clientes_do_administrador('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f1') ->> 'clientes', '0', 'administrador que NÃO atende: a carga não traz cliente nenhum');
select is((select clinica_id from public.pacientes where id = '10000000-0000-4000-8000-0000000000d1'), null, 'e o cliente dele continua como estava');
select is(public.clinica_trazer_clientes_do_administrador('00000000-0000-4000-8000-000000000000') ->> 'clientes', '0', 'clínica que não existe: nada acontece');

create trigger _pgtap_barra before update on public.pacientes for each row execute function public._pgtap_barra();
set local client_min_messages to error;
create temp table _carga as select public.clinica_trazer_clientes_do_administrador('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1') as r;
select is((select (r ->> 'pulados')::int from _carga), 1, 'um cliente que dá erro é pulado e contado, sem derrubar a carga');
select is((select (r ->> 'clientes')::int from _carga), (select valor - 1 from public._pgtap_guarda where chave = 'clientes_do_a'), 'todos os outros clientes do administrador entraram');
select is((select (r ->> 'consultas')::int from _carga), 1, 'e a única consulta futura');
select is((select clinica_id from public.pacientes where id = '10000000-0000-4000-8000-0000000000a2'), null, 'o cliente barrado ficou de fora');
select is((select clinica_id from public.agendamentos where id = 'a2000000-0000-4000-8000-0000000000b2'), null, 'consulta passada não é mexida');
drop trigger _pgtap_barra on public.pacientes;
set local client_min_messages to warning;
select is(public.clinica_trazer_clientes_do_administrador('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1') ->> 'clientes', '1', 'sem o problema, a segunda carga traz o que faltou');
select is(public.clinica_trazer_clientes_do_administrador('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1') ->> 'clientes', '0', 'e uma terceira não muda nada');
select is((select count(*)::int from public.pacientes where terapeuta_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1' and clinica_id is null), 0, 'no fim, nenhum cliente do administrador ficou sem a clínica');
select is((select count(*)::int from public.pacientes where id in ('10000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-0000000000b1') and lgpd_versao is distinct from '1.1'), 1, 'a carga não mexe no termo de ninguém: quem não aceitou segue sem o aceite');

select * from finish();
rollback;
