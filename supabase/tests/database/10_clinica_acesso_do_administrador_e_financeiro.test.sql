-- Plano Clínica, etapa 2: o administrador enxerga e cuida da clínica; o financeiro é só dele.
--   A = administrador (dono) da clínica 1 e também atende; B = profissional da clínica 1; D = recepção da clínica 1;
--   C = profissional que NÃO é de clínica nenhuma (atende sozinho); E = dono da clínica 2; F = profissional da clínica 2;
--   G = outro profissional da clínica 1, só com linhas da clínica (serve para provar updates/deletes sem filtro);
--   P = cliente de B com acesso ao portal.
-- Conferimos, com RLS valendo: o carimbo clinica_id é decidido só pelo banco; o administrador lê e agenda pelos profissionais da
-- clínica e cuida do financeiro dela; o profissional da clínica vende mas não lê/altera o financeiro; o histórico clínico é de
-- toda a equipe clínica (regra da etapa 3a, provada no teste 13); quem atende sozinho não muda em nada.
begin;
select plan(144);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'dono.a@teste.invalid'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'prof.b@teste.invalid'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'solo.c@teste.invalid'),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'recepcao.d@teste.invalid'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'dono.e@teste.invalid'),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'prof.f@teste.invalid'),
  ('99999999-9999-4999-8999-999999999999', 'cliente.p@teste.invalid'),
  ('11111111-1111-4111-8111-111111111111', 'prof.g@teste.invalid');

insert into public.clinicas (id, dono_user_id, nome, ativa) values
  ('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Clínica 1', true),
  ('c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'Clínica 2', true);
insert into public.clinica_membros (id, clinica_id, user_id, papel, status) values
  ('a0000000-0000-4000-8000-00000000000a', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'dono', 'ativo'),
  ('b0000000-0000-4000-8000-00000000000b', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'profissional', 'ativo'),
  ('d0000000-0000-4000-8000-00000000000d', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'recepcao', 'ativo'),
  ('90000000-0000-4000-8000-000000000009', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', '11111111-1111-4111-8111-111111111111', 'profissional', 'ativo'),
  ('e0000000-0000-4000-8000-00000000000e', 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'dono', 'ativo'),
  ('f0000000-0000-4000-8000-00000000000f', 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'profissional', 'ativo');
insert into public.clinica_convites (clinica_id, email, papel, token) values
  ('c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2', 'b@teste.invalid', 'profissional', 'token-da-clinica-2');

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
-- Deixa uma linha SEM carimbo, como se fosse de antes de a pessoa entrar na clínica (só o banco consegue, avisando).
create function public._pgtap_sem_carimbo(tabela text, id uuid) returns void language plpgsql as $$
begin
  perform set_config('app.carimbo_clinica', 'sim', true);
  execute format('update public.%I set clinica_id = null where id = %L', tabela, id);
  perform set_config('app.carimbo_clinica', '', true);
end $$;
create function public._pgtap_clinica_de(tabela text, id uuid) returns uuid language plpgsql as $$
declare v uuid;
begin
  execute format('select clinica_id from public.%I where id = %L', tabela, id) into v;
  return v;
end $$;

-- ── Dados (como superusuário; o carimbo é posto pelos gatilhos) ──
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, user_id, lgpd_versao) values
  ('b1000000-0000-4000-8000-0000000000b1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Paciente do B', 'Silva', '99999999-9999-4999-8999-999999999999', '1.1'),
  ('b1000000-0000-4000-8000-0000000000b0', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Antigo do B', 'Souza', null, '1.1'),
  ('a1000000-0000-4000-8000-0000000000a1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Paciente do A', 'Lima', null, '1.1'),
  ('c1000000-0000-4000-8000-0000000000c1', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Paciente do C', 'Rocha', null, '1.1'),
  ('f1000000-0000-4000-8000-0000000000f1', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'Paciente do F', 'Dias', null, '1.1');
select public._pgtap_sem_carimbo('pacientes', 'b1000000-0000-4000-8000-0000000000b0');
update public.pacientes set telefone = '(11) 98888-7777', historico_clinico = '{"cirurgia":"sigilo"}', alergias = 'dipirona' where id = 'b1000000-0000-4000-8000-0000000000b1';

insert into public.agendamentos (id, terapeuta_id, paciente_id, titulo, data_inicio, data_fim) values
  ('a2000000-0000-4000-8000-0000000000b1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b1000000-0000-4000-8000-0000000000b1', 'Sessão do B', now() + interval '1 day', now() + interval '1 day 1 hour'),
  ('a2000000-0000-4000-8000-0000000000b0', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b1000000-0000-4000-8000-0000000000b0', 'Futura de antes da clínica', now() + interval '2 days', now() + interval '2 days 1 hour'),
  ('a2000000-0000-4000-8000-0000000000b9', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b1000000-0000-4000-8000-0000000000b0', 'Passada de antes da clínica', now() - interval '20 days', now() - interval '20 days' + interval '1 hour'),
  ('a2000000-0000-4000-8000-0000000000a1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a1000000-0000-4000-8000-0000000000a1', 'Sessão do A', now() + interval '1 day', now() + interval '1 day 1 hour'),
  ('a2000000-0000-4000-8000-0000000000c1', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'c1000000-0000-4000-8000-0000000000c1', 'Sessão do C', now() + interval '1 day', now() + interval '1 day 1 hour'),
  ('a2000000-0000-4000-8000-0000000000f1', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'f1000000-0000-4000-8000-0000000000f1', 'Sessão do F', now() + interval '1 day', now() + interval '1 day 1 hour');
select public._pgtap_sem_carimbo('agendamentos', 'a2000000-0000-4000-8000-0000000000b0');
select public._pgtap_sem_carimbo('agendamentos', 'a2000000-0000-4000-8000-0000000000b9');

insert into public.vendas (id, terapeuta_id, servico, valor_total) values
  ('a3000000-0000-4000-8000-0000000000b1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Pacote do B', 500),
  ('a3000000-0000-4000-8000-0000000000c1', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Pacote do C', 300),
  ('a3000000-0000-4000-8000-0000000000f1', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'Pacote do F', 700);
insert into public.despesas (id, terapeuta_id, descricao, valor, categoria) values
  ('a4000000-0000-4000-8000-0000000000b1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Despesa do B na clínica', 50, 'material'),
  ('a4000000-0000-4000-8000-0000000000b0', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Despesa pessoal de antes', 20, 'outro'),
  ('a4000000-0000-4000-8000-0000000000a1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Despesa do A', 80, 'aluguel'),
  ('a4000000-0000-4000-8000-0000000000c1', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Despesa do C', 30, 'outro');
select public._pgtap_sem_carimbo('despesas', 'a4000000-0000-4000-8000-0000000000b0');
insert into public.pacotes_sessoes (id, paciente_id, terapeuta_id, nome, total_sessoes, valor_total) values
  ('a5000000-0000-4000-8000-0000000000b1', 'b1000000-0000-4000-8000-0000000000b1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Pacote de 10', 10, 800);
insert into public.pagamentos_paciente (id, paciente_id, terapeuta_id, descricao, valor) values
  ('a6000000-0000-4000-8000-0000000000b1', 'b1000000-0000-4000-8000-0000000000b1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Pagamento do cliente do B', 150),
  ('a6000000-0000-4000-8000-0000000000c1', 'c1000000-0000-4000-8000-0000000000c1', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Pagamento do cliente do C', 90);
insert into public.controle_sessoes (id, paciente_id, terapeuta_id, valor_cobrado, status_pagamento) values
  ('a7000000-0000-4000-8000-0000000000b1', 'b1000000-0000-4000-8000-0000000000b1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 120, 'pendente'),
  ('a7000000-0000-4000-8000-0000000000c1', 'c1000000-0000-4000-8000-0000000000c1', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 100, 'pendente');
insert into public.cassi_financeiro_clientes (id, terapeuta_id, mes, paciente_id) values
  ('a8000000-0000-4000-8000-0000000000b1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '2026-12', 'b1000000-0000-4000-8000-0000000000b1'),
  ('a8000000-0000-4000-8000-0000000000c1', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', '2026-12', 'c1000000-0000-4000-8000-0000000000c1');
insert into public.equipe_membros (id, terapeuta_id, nome) values
  ('a9000000-0000-4000-8000-0000000000b1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Auxiliar do B');
insert into public.repasse_config (id, terapeuta_id, membro_equipe_id, percentual) values
  ('aa000000-0000-4000-8000-0000000000b1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'a9000000-0000-4000-8000-0000000000b1', 30);
insert into public.notas_prontuario (id, paciente_id, terapeuta_id, titulo, descricao) values
  ('ab000000-0000-4000-8000-0000000000b1', 'b1000000-0000-4000-8000-0000000000b1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Nota clínica do B', 'texto sigiloso');

-- ── O carimbo é do banco ──
select is(public._pgtap_clinica_de('pacientes', 'b1000000-0000-4000-8000-0000000000b1'), 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'::uuid, 'o cliente criado pelo profissional da clínica nasce da clínica');
select is(public._pgtap_clinica_de('pacientes', 'a1000000-0000-4000-8000-0000000000a1'), 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'::uuid, 'o cliente criado pelo administrador também é da clínica');
select is(public._pgtap_clinica_de('pacientes', 'c1000000-0000-4000-8000-0000000000c1'), null::uuid, 'o cliente de quem atende sozinho não ganha carimbo');
select is(public._pgtap_clinica_de('pacientes', 'f1000000-0000-4000-8000-0000000000f1'), 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2'::uuid, 'cada clínica carimba com a própria');
select is(public._pgtap_clinica_de('agendamentos', 'a2000000-0000-4000-8000-0000000000b1'), 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'::uuid, 'o atendimento agendado na clínica é da clínica');
select is(public._pgtap_clinica_de('agendamentos', 'a2000000-0000-4000-8000-0000000000c1'), null::uuid, 'o atendimento de quem atende sozinho não ganha carimbo');
select is(public._pgtap_clinica_de('vendas', 'a3000000-0000-4000-8000-0000000000b1'), 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'::uuid, 'a venda feita na clínica é da clínica');
select is(public._pgtap_clinica_de('despesas', 'a4000000-0000-4000-8000-0000000000b1'), 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'::uuid, 'a despesa feita na clínica é da clínica');
select is(public._pgtap_clinica_de('pacotes_sessoes', 'a5000000-0000-4000-8000-0000000000b1'), 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'::uuid, 'o pacote vendido na clínica é da clínica');
select is(public._pgtap_clinica_de('pagamentos_paciente', 'a6000000-0000-4000-8000-0000000000b1'), 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'::uuid, 'o pagamento do cliente da clínica é da clínica');
select is(public._pgtap_clinica_de('controle_sessoes', 'a7000000-0000-4000-8000-0000000000b1'), 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'::uuid, 'o registro de atendimento da clínica é da clínica');
select is(public._pgtap_clinica_de('cassi_financeiro_clientes', 'a8000000-0000-4000-8000-0000000000b1'), 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'::uuid, 'a lista CASSI da clínica é da clínica');
select is(public._pgtap_clinica_de('repasse_config', 'aa000000-0000-4000-8000-0000000000b1'), 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'::uuid, 'o repasse configurado na clínica é da clínica');
select is((select clinica_id from public.pagamentos_paciente_auditoria where pagamento_id = 'a6000000-0000-4000-8000-0000000000b1' limit 1), 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'::uuid, 'a auditoria do pagamento também leva o carimbo');
select is(public._pgtap_clinica_de('despesas', 'a4000000-0000-4000-8000-0000000000b0'), null::uuid, 'o que era pessoal antes da clínica continua sem carimbo');

insert into public.agendamentos (id, terapeuta_id, titulo, data_inicio, data_fim, clinica_id) values
  ('a2000000-0000-4000-8000-0000000000e1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'B tenta mandar outra clínica', now() + interval '9 days', now() + interval '9 days 1 hour', 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2'),
  ('a2000000-0000-4000-8000-0000000000e2', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'C tenta se carimbar', now() + interval '9 days', now() + interval '9 days 1 hour', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1');
select is(public._pgtap_clinica_de('agendamentos', 'a2000000-0000-4000-8000-0000000000e1'), 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'::uuid, 'o carimbo mandado na criação é ignorado: vale a clínica de quem é o responsável');
select is(public._pgtap_clinica_de('agendamentos', 'a2000000-0000-4000-8000-0000000000e2'), null::uuid, 'quem atende sozinho não consegue se carimbar com a clínica dos outros');
update public.agendamentos set clinica_id = null where id = 'a2000000-0000-4000-8000-0000000000b1';
select is(public._pgtap_clinica_de('agendamentos', 'a2000000-0000-4000-8000-0000000000b1'), 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'::uuid, 'editar o carimbo não adianta: ele não muda por edição');
update public.agendamentos set clinica_id = 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2' where id = 'a2000000-0000-4000-8000-0000000000c1';
select is(public._pgtap_clinica_de('agendamentos', 'a2000000-0000-4000-8000-0000000000c1'), null::uuid, 'quem atende sozinho não ganha carimbo editando');
update public.agendamentos set terapeuta_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' where id = 'a2000000-0000-4000-8000-0000000000e1';
select is(public._pgtap_clinica_de('agendamentos', 'a2000000-0000-4000-8000-0000000000e1'), null::uuid, 'ao trocar o responsável por alguém de fora, o carimbo acompanha o novo responsável');
update public.agendamentos set terapeuta_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' where id = 'a2000000-0000-4000-8000-0000000000e1';
select is(public._pgtap_clinica_de('agendamentos', 'a2000000-0000-4000-8000-0000000000e1'), 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'::uuid, 'e volta a ser da clínica quando o responsável é da clínica');

-- ── Um profissional atende em uma clínica só ──
select throws_ok($$ insert into public.clinica_membros (clinica_id, user_id, papel, status) values ('c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'profissional', 'ativo') $$,
  '23505', null, 'ninguém fica ativo em duas clínicas ao mesmo tempo');
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.aceitar_convite_clinica('token-da-clinica-2') $$, 'P0001', 'ja_em_outra_clinica', 'aceitar o convite de outra clínica estando numa é barrado com aviso claro');
reset role;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.aceitar_convite_clinica('token-da-clinica-2') $$, 'P0001', 'ja_em_outra_clinica', 'o administrador de uma clínica também não entra em outra');
reset role;

-- ── A (administrador) ──
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;
select is(public._pgtap_contar('agendamentos', $$ id = 'a2000000-0000-4000-8000-0000000000b1' $$), 1, 'o administrador vê a agenda do profissional da clínica');
select is(public._pgtap_contar('agendamentos', $$ id = 'a2000000-0000-4000-8000-0000000000a1' $$), 1, 'e a própria');
select is(public._pgtap_contar('agendamentos', $$ id = 'a2000000-0000-4000-8000-0000000000c1' $$), 0, 'não vê a agenda de quem atende sozinho');
select is(public._pgtap_contar('agendamentos', $$ id = 'a2000000-0000-4000-8000-0000000000f1' $$), 0, 'não vê a agenda de outra clínica');
select is(public._pgtap_contar('agendamentos', $$ id = 'a2000000-0000-4000-8000-0000000000b0' $$), 0, 'não vê o que era do profissional antes de entrar na clínica');
select lives_ok($$ insert into public.agendamentos (id, terapeuta_id, paciente_id, titulo, data_inicio, data_fim) values
  ('a2000000-0000-4000-8000-0000000000a9', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b1000000-0000-4000-8000-0000000000b1', 'Marcado pelo administrador', now() + interval '3 days', now() + interval '3 days 1 hour') $$,
  'o administrador agenda pelo profissional da clínica');
select throws_ok($$ insert into public.agendamentos (terapeuta_id, titulo, data_inicio, data_fim) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Invasão na agenda do C', now() + interval '3 days', now() + interval '3 days 1 hour') $$,
  '42501', null, 'o administrador não agenda pela agenda de quem é de fora');
select throws_ok($$ insert into public.agendamentos (terapeuta_id, titulo, data_inicio, data_fim) values
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'Invasão na agenda da clínica 2', now() + interval '3 days', now() + interval '3 days 1 hour') $$,
  '42501', null, 'nem pela agenda de outra clínica');
select is(public._pgtap_afetadas($$ update public.agendamentos set observacoes = 'remarcado pelo administrador' where id = 'a2000000-0000-4000-8000-0000000000b1' $$), 1, 'o administrador remarca o atendimento do profissional');
select throws_ok($$ update public.agendamentos set terapeuta_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' where id = 'a2000000-0000-4000-8000-0000000000b1' $$,
  '42501', null, 'o administrador não passa atendimento da clínica para quem é de fora');
select throws_ok($$ update public.agendamentos set terapeuta_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' $$, '42501', null, 'nem em massa, sem filtro: nenhum atendimento da clínica sai para fora');
select is(public._pgtap_afetadas($$ update public.agendamentos set observacoes = 'invasão' where id = 'a2000000-0000-4000-8000-0000000000c1' $$), 0, 'não altera a agenda de quem atende sozinho');
select is(public._pgtap_afetadas($$ delete from public.agendamentos where id = 'a2000000-0000-4000-8000-0000000000b1' $$), 0, 'o administrador não apaga atendimento do profissional (cancela mudando o status)');
-- dados clínicos: leitura da equipe (etapa 3a), mas só o responsável edita
select is(public._pgtap_contar('pacientes', $$ id = 'b1000000-0000-4000-8000-0000000000b1' $$), 1, 'o administrador, que também atende, lê a ficha do cliente do profissional (histórico clínico da equipe)');
select is(public._pgtap_contar('notas_prontuario', 'true'), 1, 'e o prontuário dele');
select is(public._pgtap_afetadas($$ update public.pacientes set nome = 'ALTERADO' where id = 'b1000000-0000-4000-8000-0000000000b1' $$), 0, 'mas não altera a ficha: só o responsável edita');
select is((select count(*)::int from public.clinica_clientes()), 2, 'a lista de clientes da clínica traz os da clínica (do A e do B), sem o que é de fora ou antigo');
select is((select count(*)::int from public.clinica_clientes('paciente do b')), 1, 'a busca acha por parte do nome, sem se enganar com maiúscula');
select is((select telefone from public.clinica_clientes('PACIENTE DO B')), '(11) 98888-7777', 'o cadastro traz o contato');
select is((select count(*)::int from public.clinica_clientes('8888')), 1, 'a busca acha pelo telefone');
select is((select count(*)::int from public.clinica_clientes(null, 1, 0)), 1, 'a lista pagina');
select is((select count(*)::int from public.clinica_clientes(null, 1, 1)), 1, 'a segunda página também vem');
select is((select count(*)::int from public.clinica_clientes('antigo')), 0, 'cliente de antes da clínica não aparece enquanto o profissional não o trouxer');
select is((select count(*)::int from information_schema.columns where table_schema = 'public' and table_name = 'pacientes' and column_name in ('alergias', 'historico_clinico', 'queixa_principal')), 3, 'as colunas clínicas continuam na tabela de clientes (e só o profissional as lê)');
select ok(not (select proargnames && array['alergias', 'historico_clinico', 'queixa_principal', 'historia_atual', 'medicamentos_uso', 'cpf', 'cassi_diagnostico'] from pg_proc where proname = 'clinica_clientes' and pronamespace = 'public'::regnamespace), 'a lista da clínica não leva nenhum campo clínico nem CPF');
-- financeiro da clínica
select is(public._pgtap_contar('vendas', $$ id = 'a3000000-0000-4000-8000-0000000000b1' $$), 1, 'o administrador vê as vendas do profissional da clínica');
select is(public._pgtap_contar('vendas', 'true'), 1, 'e só as da clínica dele');
select is(public._pgtap_contar('despesas', 'true'), 2, 'vê as despesas da clínica (a do B e a dele), não a pessoal de antes nem a do C');
select is(public._pgtap_contar('pacotes_sessoes', 'true'), 1, 'vê os pacotes vendidos na clínica');
select is(public._pgtap_contar('pagamentos_paciente', 'true'), 1, 'vê os pagamentos dos clientes da clínica');
select is(public._pgtap_contar('pagamentos_paciente_auditoria', 'true'), 1, 'vê a auditoria dos pagamentos da clínica');
select is(public._pgtap_contar('controle_sessoes', 'true'), 1, 'vê os atendimentos da clínica');
select is(public._pgtap_contar('cassi_financeiro_clientes', 'true'), 1, 'vê a lista CASSI da clínica');
select is(public._pgtap_contar('repasse_config', 'true'), 1, 'vê os repasses da clínica');
select lives_ok($$ insert into public.vendas (id, terapeuta_id, servico, valor_total) values ('a3000000-0000-4000-8000-0000000000a9', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Venda lançada pelo administrador', 200) $$, 'o administrador lança venda em nome do profissional');
select throws_ok($$ insert into public.vendas (terapeuta_id, servico, valor_total) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Invasão', 1) $$, '42501', null, 'não lança venda em nome de quem é de fora');
select is(public._pgtap_afetadas($$ update public.despesas set valor = 55 where id = 'a4000000-0000-4000-8000-0000000000b1' $$), 1, 'corrige despesa da clínica');
select is(public._pgtap_afetadas($$ update public.despesas set valor = 1 where id = 'a4000000-0000-4000-8000-0000000000c1' $$), 0, 'não mexe na despesa de quem atende sozinho');
select is(public._pgtap_afetadas($$ update public.pagamentos_paciente set status = 'pago' where id = 'a6000000-0000-4000-8000-0000000000b1' $$), 1, 'confirma o pagamento de um cliente da clínica');
select is(public._pgtap_afetadas($$ update public.controle_sessoes set status_pagamento = 'pago', forma_recebimento = 'pix' where id = 'a7000000-0000-4000-8000-0000000000b1' $$), 1, 'dá baixa no recebimento do atendimento da clínica');
select is(public._pgtap_afetadas($$ delete from public.vendas where id = 'a3000000-0000-4000-8000-0000000000a9' $$), 1, 'e apaga lançamento da clínica');
select is(public._pgtap_contar('vendas', $$ id = 'a3000000-0000-4000-8000-0000000000f1' $$), 0, 'não vê venda de outra clínica');
reset role;

-- ── B (profissional da clínica): vende, mas não controla o financeiro ──
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$ insert into public.vendas (id, terapeuta_id, servico, valor_total) values ('a3000000-0000-4000-8000-0000000000b2', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Venda nova do B', 250) $$, 'o profissional da clínica registra uma venda');
select is((public._pgtap_contar('vendas', 'terapeuta_id = auth.uid()'), public._pgtap_contar('vendas', 'terapeuta_id <> auth.uid()'))::text, '(2,0)', 'lê só as próprias vendas (as 2 em que é o terapeuta, a que acabou de fazer inclusive), nunca as dos outros');
select is(public._pgtap_afetadas($$ update public.vendas set valor_total = 1 where id = 'a3000000-0000-4000-8000-0000000000b2' $$), 0, 'não altera venda');
select is(public._pgtap_afetadas($$ delete from public.vendas where id = 'a3000000-0000-4000-8000-0000000000b2' $$), 0, 'não apaga venda');
select throws_ok($$ insert into public.vendas (terapeuta_id, servico) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Venda em nome do A') $$, '42501', null, 'e só vende em nome próprio');
select is(public._pgtap_contar('despesas', 'true'), 1, 'lê só a despesa pessoal de antes de entrar na clínica');
select throws_ok($$ insert into public.despesas (terapeuta_id, descricao, valor) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Despesa nova do B', 10) $$, '42501', null, 'não cria despesa da clínica');
select is(public._pgtap_afetadas($$ update public.despesas set valor = 1 where id = 'a4000000-0000-4000-8000-0000000000b1' $$), 0, 'não altera despesa da clínica');
select is(public._pgtap_afetadas($$ update public.despesas set valor = 21 where id = 'a4000000-0000-4000-8000-0000000000b0' $$), 1, 'a pessoal de antes continua dele');
select is(public._pgtap_contar('pagamentos_paciente', 'true'), 0, 'não lê os pagamentos dos clientes da clínica');
select is(public._pgtap_contar('pagamentos_paciente_auditoria', 'true'), 0, 'nem a auditoria deles');
select is(public._pgtap_contar('repasse_config', 'true'), 0, 'não lê os repasses');
select is(public._pgtap_contar('cassi_financeiro_clientes', 'true'), 0, 'não lê a lista CASSI da clínica');
select throws_ok($$ insert into public.cassi_financeiro_clientes (terapeuta_id, mes, paciente_id) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '2027-01', 'b1000000-0000-4000-8000-0000000000b1') $$, '42501', null, 'não monta lista CASSI da clínica');
select throws_ok($$ insert into public.repasse_config (terapeuta_id, membro_equipe_id, percentual) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'a9000000-0000-4000-8000-0000000000b1', 99) $$, '42501', null, 'não define repasse da clínica');
-- o que é operacional continua dele
select is(public._pgtap_contar('agendamentos', 'true'), 5, 'lê a própria agenda inteira (a da clínica e a de antes)');
select is(public._pgtap_contar('pacientes', 'true'), 3, 'lê os próprios clientes (2) e o da clínica que é do administrador, não os de fora');
select is(public._pgtap_contar('notas_prontuario', 'true'), 1, 'lê o próprio prontuário');
select is(public._pgtap_contar('pacotes_sessoes', 'true'), 1, 'lê o saldo dos pacotes dos próprios clientes');
select is(public._pgtap_contar('controle_sessoes', 'true'), 1, 'lê os próprios atendimentos');
select lives_ok($$ insert into public.controle_sessoes (id, paciente_id, terapeuta_id, valor_cobrado, status_pagamento) values ('a7000000-0000-4000-8000-0000000000b2', 'b1000000-0000-4000-8000-0000000000b1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 90, 'pendente') $$, 'registra o atendimento e o que cobrou');
select lives_ok($$ update public.controle_sessoes set status = 'realizada', observacoes = 'evolução', valor_cobrado = 90 where id = 'a7000000-0000-4000-8000-0000000000b2' $$, 'atualiza o atendimento sem mexer no financeiro (mesmo valor não conta como mudança)');
select throws_ok($$ update public.controle_sessoes set status_pagamento = 'pago' where id = 'a7000000-0000-4000-8000-0000000000b2' $$, '42501', 'financeiro_so_administrador', 'não dá baixa no recebimento');
select throws_ok($$ update public.controle_sessoes set valor_cobrado = 1 where id = 'a7000000-0000-4000-8000-0000000000b2' $$, '42501', 'financeiro_so_administrador', 'não muda o valor cobrado depois');
select lives_ok($$ update public.agendamentos set status = 'confirmado', observacoes = 'ok' where id = 'a2000000-0000-4000-8000-0000000000b1' $$, 'continua cuidando da própria agenda');
select is(public._pgtap_contar('agendamentos', $$ id = 'a2000000-0000-4000-8000-0000000000a1' $$), 0, 'não lê a agenda do administrador');
select lives_ok($$ update public.agendamentos set clinica_id = 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2' where id = 'a2000000-0000-4000-8000-0000000000b1' $$, 'mexer no carimbo pelo app não dá erro...');
reset role;
select is(public._pgtap_clinica_de('agendamentos', 'a2000000-0000-4000-8000-0000000000b1'), 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'::uuid, '...mas também não muda nada');
select is((select count(*)::int from public.pagamentos_paciente_auditoria where clinica_id is null and terapeuta_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), 0, 'a auditoria dos pagamentos do B ficou toda carimbada');

-- ── P (cliente de B no portal): o que é dele continua dele ──
select set_config('request.jwt.claims', '{"sub":"99999999-9999-4999-8999-999999999999","role":"authenticated"}', true);
set local role authenticated;
select is(public._pgtap_contar('pagamentos_paciente', 'true'), 1, 'o cliente continua vendo os próprios pagamentos, mesmo que sejam da clínica');
select is(public._pgtap_contar('pacotes_sessoes', 'true'), 1, 'e os próprios pacotes');
-- (O envio do comprovante pelo cliente não é conferido aqui: o gatilho antigo pagamentos_paciente_restrict_update cita colunas que a
--  tabela não tem e falha para qualquer cliente, com ou sem clínica. Defeito anterior a esta etapa, tratado à parte.)
reset role;

-- ── C (atende sozinho): nada muda ──
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated"}', true);
set local role authenticated;
select is(public._pgtap_contar('vendas', 'true'), 1, 'quem atende sozinho continua vendo as próprias vendas');
select lives_ok($$ insert into public.vendas (terapeuta_id, servico, valor_total) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Outra venda do C', 10) $$, 'e vendendo');
select is(public._pgtap_afetadas($$ update public.vendas set valor_total = 301 where id = 'a3000000-0000-4000-8000-0000000000c1' $$), 1, 'e corrigindo');
select is(public._pgtap_contar('despesas', 'true'), 1, 'vê as próprias despesas');
select lives_ok($$ insert into public.despesas (terapeuta_id, descricao, valor) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Despesa nova do C', 5) $$, 'e cria despesas');
select is(public._pgtap_contar('pagamentos_paciente', 'true'), 1, 'vê os pagamentos dos próprios clientes');
select is(public._pgtap_contar('cassi_financeiro_clientes', 'true'), 1, 'vê a própria lista CASSI');
select lives_ok($$ update public.controle_sessoes set status_pagamento = 'pago', forma_recebimento = 'pix' where id = 'a7000000-0000-4000-8000-0000000000c1' $$, 'dá baixa nos próprios recebimentos');
select is(public._pgtap_contar('agendamentos', 'true'), 2, 'vê a própria agenda (e só ela)');
select throws_ok($$ select * from public.clinica_clientes() $$, '42501', 'so_o_administrador', 'quem não é administrador não lista clientes de clínica');
select throws_ok($$ select public.incluir_meus_clientes_na_clinica() $$, 'P0001', 'sem_clinica', 'quem não está em clínica não tem o que incluir');
reset role;

-- ── D (recepção) e E (dono da outra clínica) ──
select set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-4ddd-8ddd-dddddddddddd","role":"authenticated"}', true);
set local role authenticated;
select is(public._pgtap_contar('agendamentos', 'true'), 4, 'a recepção lê a agenda da própria clínica (decisão do Rafael de 13/12)');
select is(public._pgtap_contar('vendas', 'true'), 0, 'nem vendas');
select is((select count(*)::int from public.clinica_clientes()), 2, 'e a lista de clientes da clínica (só o cadastro)');
reset role;
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee","role":"authenticated"}', true);
set local role authenticated;
select is(public._pgtap_contar('agendamentos', 'true'), 1, 'o dono da outra clínica só lê a agenda da própria clínica');
select is(public._pgtap_contar('vendas', 'true'), 1, 'e só as vendas dela');
select is((select count(*)::int from public.clinica_clientes()), 1, 'e só os clientes dela');
reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select is(public._pgtap_contar('vendas', 'true'), 0, 'visitante sem login não lê vendas');
select throws_ok($$ select * from public.clinica_clientes() $$, '42501', null, 'nem a lista de clientes');
reset role;

-- ── Quem pode chamar o quê ──
select ok(has_function_privilege('authenticated', 'public.clinica_clientes(text, int, int)', 'execute') and not has_function_privilege('anon', 'public.clinica_clientes(text, int, int)', 'execute'), 'a lista de clientes da clínica só é chamada por quem tem login');
select ok(has_function_privilege('authenticated', 'public.incluir_meus_clientes_na_clinica()', 'execute') and not has_function_privilege('anon', 'public.incluir_meus_clientes_na_clinica()', 'execute'), 'trazer os clientes de antes também');
select ok(not has_function_privilege('authenticated', 'public.clinica_do_profissional(uuid)', 'execute') and not has_function_privilege('anon', 'public.clinica_do_profissional(uuid)', 'execute'), 'ninguém consulta de fora em que clínica uma pessoa atende');
select ok(not has_function_privilege('authenticated', 'public.carimbar_clinica()', 'execute') and not has_function_privilege('authenticated', 'public.controle_sessoes_financeiro_so_administrador()', 'execute'), 'os gatilhos não são chamáveis pelo aplicativo');

-- ── Trazer os clientes de antes para a clínica ──
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
set local role authenticated;
select is((select public.incluir_meus_clientes_na_clinica()), '{"clientes": 1, "atendimentos": 1, "sem_termo": 0}'::jsonb, 'o profissional traz os clientes de antes e os atendimentos que ainda vão acontecer');
reset role;
select is(public._pgtap_clinica_de('pacientes', 'b1000000-0000-4000-8000-0000000000b0'), 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'::uuid, 'o cliente de antes passa a ser da clínica');
select is(public._pgtap_clinica_de('agendamentos', 'a2000000-0000-4000-8000-0000000000b0'), 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'::uuid, 'o atendimento futuro de antes também');
select is(public._pgtap_clinica_de('agendamentos', 'a2000000-0000-4000-8000-0000000000b9'), null::uuid, 'o atendimento passado de antes continua pessoal');
select is(public._pgtap_clinica_de('despesas', 'a4000000-0000-4000-8000-0000000000b0'), null::uuid, 'e o financeiro de antes continua pessoal');
select is(public._pgtap_clinica_de('pacientes', 'c1000000-0000-4000-8000-0000000000c1'), null::uuid, 'ninguém mais é afetado');
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.clinica_clientes()), 3, 'o administrador passa a ver o cliente que o profissional trouxe');
reset role;

-- ── Profissional que sai da clínica ──
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.remover_membro_clinica('b0000000-0000-4000-8000-00000000000b') $$, 'P0001', 'profissional_tem_clientes', 'o administrador não remove o profissional enquanto ele tem clientes da clínica');
select lives_ok($$ select public.clinica_passar_clientes('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, 'o administrador passa os clientes e as consultas dele para si');
select lives_ok($$ select public.remover_membro_clinica('b0000000-0000-4000-8000-00000000000b') $$, 'e então remove o profissional');
select is(public._pgtap_contar('vendas', $$ id = 'a3000000-0000-4000-8000-0000000000b1' $$), 1, 'o financeiro que ele gerou na clínica continua com o administrador');
reset role;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
set local role authenticated;
select is((public._pgtap_contar('vendas', 'terapeuta_id = auth.uid()'), public._pgtap_contar('vendas', 'terapeuta_id <> auth.uid()'))::text, '(2,0)', 'e ele, fora da clínica, segue lendo só as próprias vendas, não as dos outros da clínica');
select lives_ok($$ insert into public.vendas (id, terapeuta_id, servico, valor_total) values ('a3000000-0000-4000-8000-0000000000b3', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Venda depois de sair', 5) $$, 'depois de sair, volta a vender por conta própria');
select is(public._pgtap_contar('vendas', $$ id = 'a3000000-0000-4000-8000-0000000000b3' $$), 1, 'e essa venda nova é só dele');
reset role;

-- ── G: com update/delete sem filtro, o financeiro da clínica não se mexe ──
insert into public.pacientes (id, terapeuta_id, nome, lgpd_versao) values ('91000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'Paciente do G', '1.1');
insert into public.vendas (id, terapeuta_id, servico, valor_total) values ('92000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'Venda do G', 100);
insert into public.despesas (id, terapeuta_id, descricao, valor) values ('93000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'Despesa do G', 10);
insert into public.equipe_membros (id, terapeuta_id, nome) values ('94000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'Auxiliar do G');
insert into public.repasse_config (id, terapeuta_id, membro_equipe_id, percentual) values ('95000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', '94000000-0000-4000-8000-000000000001', 20);
insert into public.cassi_financeiro_clientes (id, terapeuta_id, mes, paciente_id) values ('96000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', '2026-12', '91000000-0000-4000-8000-000000000001');
insert into public.pagamentos_paciente (id, paciente_id, terapeuta_id, descricao, valor) values ('97000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'Pagamento do cliente do G', 40);
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
set local role authenticated;
select is(public._pgtap_afetadas($$ update public.vendas set valor_total = 1 $$), 0, 'o profissional não altera vendas da clínica nem sem filtro');
select is(public._pgtap_afetadas($$ delete from public.vendas $$), 0, 'nem apaga');
select is(public._pgtap_afetadas($$ update public.despesas set valor = 1 $$), 0, 'não altera despesas da clínica nem sem filtro');
select is(public._pgtap_afetadas($$ delete from public.despesas $$), 0, 'nem apaga');
select is(public._pgtap_afetadas($$ update public.repasse_config set percentual = 1 $$), 0, 'não altera repasses nem sem filtro');
select is(public._pgtap_afetadas($$ delete from public.repasse_config $$), 0, 'nem apaga');
select is(public._pgtap_afetadas($$ update public.cassi_financeiro_clientes set lancamentos = '[]'::jsonb $$), 0, 'não altera a lista CASSI nem sem filtro');
select is(public._pgtap_afetadas($$ delete from public.cassi_financeiro_clientes $$), 0, 'nem apaga');
select is(public._pgtap_afetadas($$ update public.pagamentos_paciente set descricao = 'x' $$), 0, 'não altera pagamentos de clientes da clínica nem sem filtro');
reset role;
select is((select valor_total from public.vendas where id = '92000000-0000-4000-8000-000000000001'), 100::numeric, 'e nada mudou de fato');

select * from finish();
rollback;
