-- Assistente virtual da clínica: remarcar e cancelar (banco). A IA só propõe; a proposta é conferida no servidor; só a PESSOA confirma e
-- o banco confere tudo de novo na hora de gravar (consulta como estava, horário livre, setor, cliente da clínica, papel).
--   Clínica 1: A = administrador (atende), B e C = profissionais, R = recepção, M = removido.   Clínica 2: E = administrador (não atende), F = profissional.
--   Setores da clínica 1: Centro e Zona Sul ativos, Antigo desativado. B atende só no Centro; C no Centro e na Zona Sul.
begin;
select plan(124);

create function public._pgtap_dia(n int) returns date language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date + n $$;
create function public._pgtap_ts(n int, hhmm text) returns timestamptz language sql stable as $$
  select (public._pgtap_dia(n)::timestamp + hhmm::time) at time zone 'America/Sao_Paulo' $$;
-- Guarda o número de uma proposta para usar depois (o teste troca de pessoa e de papel entre uma chamada e outra).
create table public._pgtap_guarda (chave text primary key, valor text);
grant all on public._pgtap_guarda to authenticated;
create function public._pgtap_pedido(texto text) returns uuid language sql stable as $$
  select id from public.clinica_assistente_pedidos where mensagem = texto and user_id = auth.uid() limit 1 $$;
create function public._pgtap_propor(k text, pedido text, prof uuid, cli uuid, dia int, hhmm text, loc uuid default null, tipo text default 'retorno', obs text default null)
returns jsonb language plpgsql as $$
declare r jsonb;
begin
  r := public.assistente_propor_marcacao(public._pgtap_pedido(pedido), prof, cli, public._pgtap_ts(dia, hhmm), loc, tipo, obs);
  insert into public._pgtap_guarda values (k, r ->> 'acao_id') on conflict (chave) do update set valor = excluded.valor;
  return r;
end $$;
create function public._pgtap_acao(k text) returns uuid language sql stable as $$ select valor::uuid from public._pgtap_guarda g where g.chave = k $$;
create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'admin.a@teste.invalid'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'prof.b@teste.invalid'),
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'prof.c@teste.invalid'),
  ('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao.r@teste.invalid'),
  ('70707070-7070-4070-8070-707070707070', 'removido.m@teste.invalid'),
  ('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'admin.e@teste.invalid'),
  ('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'prof.f@teste.invalid'),
  ('55555555-5555-4555-8555-555555555555', 'solo.s@teste.invalid');

insert into public.profiles (user_id, nome, sobrenome) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Ana', 'Admin'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Beatriz', 'Lima'),
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'Carlos', 'Souza')
  on conflict (user_id) do update set nome = excluded.nome, sobrenome = excluded.sobrenome;

insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende) values
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Clínica 1', true, true),
  ('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'Clínica 2', true, false);

-- Cliente pessoal do A, de antes da clínica (sem carimbo): a clínica não pode marcá-lo.
insert into public.pacientes (id, terapeuta_id, nome, sobrenome) values
  ('10000000-0000-4000-8000-0000000000a3', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Pessoal', 'do A');

insert into public.clinica_membros (id, clinica_id, user_id, papel, status) values
  ('e1000000-0000-4000-8000-0000000000a1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'dono', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000b1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'profissional', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000c1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'profissional', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000d1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao', 'ativo'),
  ('e1000000-0000-4000-8000-000000000071', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', '70707070-7070-4070-8070-707070707070', 'profissional', 'removido'),
  ('e2000000-0000-4000-8000-0000000000e1', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'dono', 'ativo'),
  ('e2000000-0000-4000-8000-0000000000f1', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'profissional', 'ativo');

insert into public.clinica_locais (id, clinica_id, nome, ativo) values
  ('11111111-1111-4111-8111-111111111111', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'Centro', true),
  ('22222222-2222-4222-8222-222222222222', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'Zona Sul', true),
  ('33333333-3333-4333-8333-333333333333', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'Antigo', false);
insert into public.clinica_membro_locais (membro_id, local_id, clinica_id) values
  ('e1000000-0000-4000-8000-0000000000b1', '11111111-1111-4111-8111-111111111111', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'),
  ('e1000000-0000-4000-8000-0000000000c1', '11111111-1111-4111-8111-111111111111', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'),
  ('e1000000-0000-4000-8000-0000000000c1', '22222222-2222-4222-8222-222222222222', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1');

-- Agendas: B das 08 às 12 (4 horários de 60 min), C das 08 às 10, F das 08 às 10; todos os dias, 1 vaga por horário.
insert into public.config_agenda (terapeuta_id, horario_inicio, horario_fim, duracao_padrao, intervalo_entre_sessoes, vagas_por_horario, dias_semana, turnos) values
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '08:00', '12:00', 60, 0, 1, '{"seg":true,"ter":true,"qua":true,"qui":true,"sex":true,"sab":true,"dom":true}', '{}'),
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '08:00', '10:00', 60, 0, 1, '{"seg":true,"ter":true,"qua":true,"qui":true,"sex":true,"sab":true,"dom":true}', '{}'),
  ('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', '08:00', '10:00', 60, 0, 1, '{"seg":true,"ter":true,"qua":true,"qui":true,"sex":true,"sab":true,"dom":true}', '{}');

insert into public.pacientes (id, terapeuta_id, nome, sobrenome, ativo, lgpd_versao) values
  ('10000000-0000-4000-8000-0000000000b1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Xavier', 'Teste', true, '1.1'),
  ('10000000-0000-4000-8000-0000000000b2', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Quiteria', 'Teste', true, '1.1'),
  ('10000000-0000-4000-8000-0000000000c1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'Yara', 'Teste', true, '1.1'),
  ('10000000-0000-4000-8000-0000000000c2', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'Wanda', 'Teste', true, '1.1'),
  ('10000000-0000-4000-8000-0000000000f1', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'Fabio', 'Teste', true, '1.1');


create function public._pgtap_remarcar(k text, pedido text, ag uuid, dia int, hhmm text, prof uuid default null, loc uuid default null)
returns jsonb language plpgsql as $$
declare r jsonb;
begin
  r := public.assistente_propor_remarcacao(public._pgtap_pedido(pedido), ag, public._pgtap_ts(dia, hhmm), prof, loc);
  insert into public._pgtap_guarda values (k, r ->> 'acao_id') on conflict (chave) do update set valor = excluded.valor;
  return r;
end $$;
create function public._pgtap_cancelar(k text, pedido text, ag uuid) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  r := public.assistente_propor_cancelamento(public._pgtap_pedido(pedido), ag);
  insert into public._pgtap_guarda values (k, r ->> 'acao_id') on conflict (chave) do update set valor = excluded.valor;
  return r;
end $$;

-- Cliente do próprio administrador (já aceitou o termo, então é da clínica).
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, ativo, lgpd_versao) values
  ('10000000-0000-4000-8000-0000000000a1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Alice', 'Teste', true, '1.1');

-- Consultas. D1 = amanhã, D2 = depois de amanhã, D3 = daqui a 3 dias (horário de São Paulo).
insert into public.agendamentos (id, terapeuta_id, paciente_id, titulo, data_inicio, data_fim, status, local_id) values
  ('aa000000-0000-4000-8000-000000000001', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 'Xavier D1 9h', public._pgtap_ts(1, '09:00'), public._pgtap_ts(1, '10:00'), 'confirmado', null),
  ('aa000000-0000-4000-8000-000000000002', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b2', 'Quiteria D1 10h', public._pgtap_ts(1, '10:00'), public._pgtap_ts(1, '11:00'), 'confirmado', '11111111-1111-4111-8111-111111111111'),
  ('aa000000-0000-4000-8000-000000000003', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000c1', 'Yara D1 8h', public._pgtap_ts(1, '08:00'), public._pgtap_ts(1, '09:00'), 'confirmado', '11111111-1111-4111-8111-111111111111'),
  ('aa000000-0000-4000-8000-000000000004', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000c2', 'Wanda D2 8h', public._pgtap_ts(2, '08:00'), public._pgtap_ts(2, '09:00'), 'confirmado', '22222222-2222-4222-8222-222222222222'),
  ('aa000000-0000-4000-8000-000000000005', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b2', 'Quiteria D3 8h', public._pgtap_ts(3, '08:00'), public._pgtap_ts(3, '09:00'), 'confirmado', '11111111-1111-4111-8111-111111111111'),
  -- Consultas que o assistente não mexe: cancelada, faltou, bloqueio, compromisso sem cliente, já passada, de outra clínica, de cliente pessoal.
  ('aa000000-0000-4000-8000-000000000011', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 'Cancelada', public._pgtap_ts(2, '11:00'), public._pgtap_ts(2, '12:00'), 'cancelado', null),
  ('aa000000-0000-4000-8000-000000000012', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 'Faltou', public._pgtap_ts(3, '09:00'), public._pgtap_ts(3, '10:00'), 'faltou', null),
  ('aa000000-0000-4000-8000-000000000013', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', null, 'Bloqueio', public._pgtap_ts(3, '10:00'), public._pgtap_ts(3, '11:00'), 'bloqueado', null),
  ('aa000000-0000-4000-8000-000000000014', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', null, 'Reunião', public._pgtap_ts(3, '11:00'), public._pgtap_ts(3, '12:00'), 'confirmado', null),
  ('aa000000-0000-4000-8000-000000000015', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 'Já passou', public._pgtap_ts(-1, '09:00'), public._pgtap_ts(-1, '10:00'), 'confirmado', null),
  ('aa000000-0000-4000-8000-000000000016', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', '10000000-0000-4000-8000-0000000000f1', 'Fabio outra clínica', public._pgtap_ts(1, '08:00'), public._pgtap_ts(1, '09:00'), 'confirmado', null),
  ('aa000000-0000-4000-8000-000000000017', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '10000000-0000-4000-8000-0000000000a3', 'Pessoal do A', public._pgtap_ts(3, '10:00'), public._pgtap_ts(3, '11:00'), 'confirmado', null),
  ('aa000000-0000-4000-8000-000000000018', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '10000000-0000-4000-8000-0000000000a1', 'Alice do A', public._pgtap_ts(3, '14:00'), public._pgtap_ts(3, '15:00'), 'confirmado', null);

-- ══════════════════════════════════════════════════════════════════════════════════
-- 1) Estrutura e privilégios
-- ══════════════════════════════════════════════════════════════════════════════════
select ok(not has_function_privilege('anon', 'public.assistente_propor_remarcacao(uuid, uuid, timestamptz, uuid, uuid)', 'execute'), 'visitante não propõe remarcação');
select ok(not has_function_privilege('anon', 'public.assistente_propor_cancelamento(uuid, uuid)', 'execute'), 'visitante não propõe cancelamento');
select ok(has_function_privilege('authenticated', 'public.assistente_propor_remarcacao(uuid, uuid, timestamptz, uuid, uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.assistente_propor_cancelamento(uuid, uuid)', 'execute'), 'usuário logado chama as duas (o papel é conferido por dentro)');
select ok(not has_function_privilege('authenticated', 'public.assistente_conferir_consulta(uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.assistente_conferir_consulta(uuid, uuid)', 'execute'), 'a conferência da consulta é interna');
select ok(not has_function_privilege('authenticated', 'public.assistente_conferir_remarcacao(uuid, uuid, uuid, timestamptz, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.assistente_conferir_remarcacao(uuid, uuid, uuid, timestamptz, uuid)', 'execute'), 'a conferência do novo horário é interna');
select ok((select pg_get_constraintdef(oid) like '%remarcar%' and pg_get_constraintdef(oid) like '%cancelar%' and pg_get_constraintdef(oid) like '%marcar%'
             from pg_constraint where conname = 'clinica_assistente_acoes_tipo_check'), 'a proposta pode ser de marcar, remarcar ou cancelar');
select throws_ok($$ insert into public.clinica_assistente_acoes (clinica_id, user_id, tipo, parametros, resumo, expira_em)
  values ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'apagar', '{}', '{}', now()) $$, '23514', null, 'tipo inventado de proposta é recusado');

-- ══════════════════════════════════════════════════════════════════════════════════
-- 2) Pedidos e quem pode propor
-- ══════════════════════════════════════════════════════════════════════════════════
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select lives_ok($$ select public.assistente_iniciar_pedido('R1') $$, 'a recepção abre o pedido R1');
select lives_ok($$ select public.assistente_iniciar_pedido('R2') $$, 'a recepção abre o pedido R2');
reset role;
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select lives_ok($$ select public.assistente_iniciar_pedido('A1') $$, 'o administrador abre o pedido A1');
reset role;
select public._pgtap_eu('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0');
set local role authenticated;
select lives_ok($$ select public.assistente_iniciar_pedido('E1') $$, 'o administrador da outra clínica abre o pedido E1');
select throws_ok($$ select public._pgtap_remarcar('e-x', 'E1', 'aa000000-0000-4000-8000-000000000001', 2, '09:00') $$, 'P0001', 'consulta_invalida', 'consulta de outra clínica não é remarcada');
select throws_ok($$ select public._pgtap_cancelar('e-y', 'E1', 'aa000000-0000-4000-8000-000000000001') $$, 'P0001', 'consulta_invalida', 'nem cancelada');
reset role;
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select throws_ok($$ select public.assistente_propor_remarcacao(gen_random_uuid(), 'aa000000-0000-4000-8000-000000000001', public._pgtap_ts(2, '09:00'), null, null) $$, '42501', 'so_administrador_ou_recepcao', 'profissional comum não propõe remarcação');
select throws_ok($$ select public.assistente_propor_cancelamento(gen_random_uuid(), 'aa000000-0000-4000-8000-000000000001') $$, '42501', 'so_administrador_ou_recepcao', 'nem cancelamento');
reset role;
select public._pgtap_eu('70707070-7070-4070-8070-707070707070');
set local role authenticated;
select throws_ok($$ select public.assistente_propor_cancelamento(gen_random_uuid(), 'aa000000-0000-4000-8000-000000000001') $$, '42501', 'so_administrador_ou_recepcao', 'quem saiu da clínica não propõe');
reset role;
set local role anon;
select throws_ok($$ select public.assistente_propor_remarcacao(gen_random_uuid(), 'aa000000-0000-4000-8000-000000000001', now(), null, null) $$, '42501', null, 'visitante sem login não consegue chamar');
reset role;

-- ══════════════════════════════════════════════════════════════════════════════════
-- 3) Remarcação proposta: o que fica guardado
-- ══════════════════════════════════════════════════════════════════════════════════
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select lives_ok($$ select public._pgtap_remarcar('r-g1', 'R1', 'aa000000-0000-4000-8000-000000000001', 2, '09:00') $$, 'propõe passar a consulta do Xavier para depois de amanhã às 9h, com a mesma profissional');
select is((select resumo ->> 'acao' from public.clinica_assistente_acoes where id = public._pgtap_acao('r-g1')), 'remarcar', 'o resumo diz que é remarcação');
select is((select resumo ->> 'cliente_nome' from public.clinica_assistente_acoes where id = public._pgtap_acao('r-g1')), 'XAVIER TESTE', 'o nome do cliente vem do banco');
select is((select resumo ->> 'profissional_nome' from public.clinica_assistente_acoes where id = public._pgtap_acao('r-g1')), 'Beatriz Lima', 'a profissional vem do banco');
select ok((select resumo -> 'profissional_anterior_nome' = 'null'::jsonb from public.clinica_assistente_acoes where id = public._pgtap_acao('r-g1')), 'sem troca de profissional não há profissional anterior');
select is((select resumo ->> 'local_nome' from public.clinica_assistente_acoes where id = public._pgtap_acao('r-g1')), 'Centro', 'a profissional só atende no Centro, então o setor vem sozinho');
select is((select (resumo ->> 'inicio')::timestamptz from public.clinica_assistente_acoes where id = public._pgtap_acao('r-g1')), public._pgtap_ts(2, '09:00'), 'o novo horário');
select is((select (resumo ->> 'inicio_anterior')::timestamptz from public.clinica_assistente_acoes where id = public._pgtap_acao('r-g1')), public._pgtap_ts(1, '09:00'), 'e o horário de antes');
select is((select tipo || '/' || status from public.clinica_assistente_acoes where id = public._pgtap_acao('r-g1')), 'remarcar/proposta', 'a proposta fica aguardando');
reset role;
select is((select data_inicio from public.agendamentos where id = 'aa000000-0000-4000-8000-000000000001'), public._pgtap_ts(1, '09:00'), 'propor não mexe na consulta');

select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select lives_ok($$ select public._pgtap_remarcar('r-g3', 'R1', 'aa000000-0000-4000-8000-000000000003', 2, '10:00', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1') $$, 'propõe passar a Yara da Carlos para a Beatriz');
select is((select resumo ->> 'profissional_anterior_nome' from public.clinica_assistente_acoes where id = public._pgtap_acao('r-g3')), 'Carlos Souza', 'o resumo mostra de quem ela sai');
select is((select resumo ->> 'profissional_nome' from public.clinica_assistente_acoes where id = public._pgtap_acao('r-g3')), 'Beatriz Lima', 'e para quem vai');
select is((select resumo ->> 'local_nome' from public.clinica_assistente_acoes where id = public._pgtap_acao('r-g3')), 'Centro', 'o setor da consulta continua, porque a nova profissional também atende nele');

-- ══════════════════════════════════════════════════════════════════════════════════
-- 4) Remarcação recusada na proposta
-- ══════════════════════════════════════════════════════════════════════════════════
select throws_ok($$ select public._pgtap_remarcar('x', 'R2', 'aa000000-0000-4000-8000-000000000001', 1, '09:00') $$, 'P0001', 'sem_mudanca', 'mesmo profissional, mesmo horário e mesmo setor: nada a remarcar');
select throws_ok($$ select public._pgtap_remarcar('x', 'R2', 'aa000000-0000-4000-8000-000000000001', 1, '10:00') $$, 'P0001', 'horario_indisponivel', 'horário já ocupado é recusado');
select throws_ok($$ select public._pgtap_remarcar('x', 'R2', 'aa000000-0000-4000-8000-000000000001', 2, '08:30') $$, 'P0001', 'horario_indisponivel', 'horário fora da grade é recusado');
select throws_ok($$ select public._pgtap_remarcar('x', 'R2', 'aa000000-0000-4000-8000-000000000001', -1, '10:00') $$, 'P0001', 'horario_indisponivel', 'horário que já passou é recusado');
select throws_ok($$ select public._pgtap_remarcar('x', 'R2', 'aa000000-0000-4000-8000-000000000002', 3, '08:00', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0') $$, 'P0001', 'cliente_ocupado', 'cliente com outra consulta no mesmo horário é recusado');
select throws_ok($$ select public._pgtap_remarcar('x', 'R2', 'aa000000-0000-4000-8000-000000000001', 2, '10:00', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0') $$, 'P0001', 'profissional_invalido', 'profissional de outra clínica é recusado');
select throws_ok($$ select public._pgtap_remarcar('x', 'R2', 'aa000000-0000-4000-8000-000000000001', 2, '10:00', 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0') $$, 'P0001', 'profissional_invalido', 'a recepção não recebe consulta');
select throws_ok($$ select public._pgtap_remarcar('x', 'R2', 'aa000000-0000-4000-8000-000000000001', 2, '10:00', '70707070-7070-4070-8070-707070707070') $$, 'P0001', 'profissional_invalido', 'profissional removido é recusado');
select throws_ok($$ select public._pgtap_remarcar('x', 'R2', 'aa000000-0000-4000-8000-000000000003', 3, '09:00', null, '33333333-3333-4333-8333-333333333333') $$, 'P0001', 'local_invalido', 'setor desativado é recusado');
select throws_ok($$ select public._pgtap_remarcar('x', 'R2', 'aa000000-0000-4000-8000-000000000001', 2, '10:00', null, '22222222-2222-4222-8222-222222222222') $$, 'P0001', 'profissional_fora_do_local', 'setor em que a profissional não atende é recusado');
select throws_ok($$ select public._pgtap_remarcar('x', 'R2', 'aa000000-0000-4000-8000-000000000001', 2, '10:00', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0') $$, 'P0001', 'local_obrigatorio', 'profissional com 2 setores e consulta sem setor: tem de dizer o setor');
select lives_ok($$ select public._pgtap_remarcar('r-g1-sul', 'R2', 'aa000000-0000-4000-8000-000000000001', 2, '09:00', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '22222222-2222-4222-8222-222222222222') $$, 'dizendo o setor, a proposta sai');
select is((select resumo ->> 'local_nome' from public.clinica_assistente_acoes where id = public._pgtap_acao('r-g1-sul')), 'Zona Sul', 'no setor pedido');
select throws_ok($$ select public._pgtap_remarcar('x', 'R2', 'aa000000-0000-4000-8000-000000000011', 3, '14:00') $$, 'P0001', 'consulta_nao_alteravel', 'consulta cancelada não é remarcada');
select throws_ok($$ select public._pgtap_remarcar('x', 'R2', 'aa000000-0000-4000-8000-000000000012', 3, '14:00') $$, 'P0001', 'consulta_nao_alteravel', 'consulta em que o cliente faltou não é remarcada');
select throws_ok($$ select public._pgtap_remarcar('x', 'R2', 'aa000000-0000-4000-8000-000000000013', 3, '14:00') $$, 'P0001', 'consulta_nao_alteravel', 'bloqueio de agenda não é remarcado');
select throws_ok($$ select public._pgtap_remarcar('x', 'R2', 'aa000000-0000-4000-8000-000000000014', 3, '14:00') $$, 'P0001', 'consulta_sem_cliente', 'compromisso sem cliente fica de fora');
select throws_ok($$ select public._pgtap_remarcar('x', 'R2', 'aa000000-0000-4000-8000-000000000015', 3, '14:00') $$, 'P0001', 'consulta_ja_passou', 'consulta que já passou não é remarcada');
select throws_ok($$ select public._pgtap_remarcar('x', 'R2', 'aa000000-0000-4000-8000-000000000016', 2, '09:00') $$, 'P0001', 'consulta_invalida', 'consulta de outra clínica não existe para esta');
select throws_ok($$ select public._pgtap_remarcar('x', 'R2', 'aa000000-0000-4000-8000-000000000017', 3, '14:00') $$, 'P0001', 'cliente_invalido', 'consulta de cliente que não é da clínica fica de fora');
select throws_ok($$ select public._pgtap_remarcar('x', 'R2', gen_random_uuid(), 2, '09:00') $$, 'P0001', 'consulta_invalida', 'consulta que não existe');
select throws_ok($$ select public.assistente_propor_remarcacao(public._pgtap_pedido('R2'), null, public._pgtap_ts(2, '09:00'), null, null) $$, 'P0001', 'valor_invalido', 'sem consulta é recusado');
select throws_ok($$ select public.assistente_propor_remarcacao(public._pgtap_pedido('R2'), 'aa000000-0000-4000-8000-000000000001', null, null, null) $$, 'P0001', 'valor_invalido', 'sem novo horário é recusado');
select throws_ok($$ select public.assistente_propor_remarcacao(gen_random_uuid(), 'aa000000-0000-4000-8000-000000000001', public._pgtap_ts(2, '09:00'), null, null) $$, 'P0001', 'pedido_invalido', 'pedido que não existe é recusado');
reset role;
select is((select count(*)::int from public.agendamentos where id in ('aa000000-0000-4000-8000-000000000001', 'aa000000-0000-4000-8000-000000000003') and data_inicio in (public._pgtap_ts(1, '09:00'), public._pgtap_ts(1, '08:00'))), 2, 'nenhuma proposta mexeu nas consultas');

-- ══════════════════════════════════════════════════════════════════════════════════
-- 5) Cancelamento proposto
-- ══════════════════════════════════════════════════════════════════════════════════
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select lives_ok($$ select public._pgtap_cancelar('c-g4', 'R1', 'aa000000-0000-4000-8000-000000000004') $$, 'propõe cancelar a consulta da Wanda');
select is((select resumo ->> 'acao' from public.clinica_assistente_acoes where id = public._pgtap_acao('c-g4')), 'cancelar', 'o resumo diz que é cancelamento');
select is((select resumo ->> 'cliente_nome' from public.clinica_assistente_acoes where id = public._pgtap_acao('c-g4')), 'WANDA TESTE', 'cliente');
select is((select resumo ->> 'profissional_nome' from public.clinica_assistente_acoes where id = public._pgtap_acao('c-g4')), 'Carlos Souza', 'profissional');
select is((select resumo ->> 'local_nome' from public.clinica_assistente_acoes where id = public._pgtap_acao('c-g4')), 'Zona Sul', 'setor');
select is((select (resumo ->> 'inicio')::timestamptz from public.clinica_assistente_acoes where id = public._pgtap_acao('c-g4')), public._pgtap_ts(2, '08:00'), 'horário');
select is((select tipo || '/' || status from public.clinica_assistente_acoes where id = public._pgtap_acao('c-g4')), 'cancelar/proposta', 'fica aguardando');
select throws_ok($$ select public._pgtap_cancelar('x', 'R2', 'aa000000-0000-4000-8000-000000000011') $$, 'P0001', 'consulta_nao_alteravel', 'consulta já cancelada não é cancelada de novo');
select throws_ok($$ select public._pgtap_cancelar('x', 'R2', 'aa000000-0000-4000-8000-000000000012') $$, 'P0001', 'consulta_nao_alteravel', 'consulta em que o cliente faltou não é cancelada');
select throws_ok($$ select public._pgtap_cancelar('x', 'R2', 'aa000000-0000-4000-8000-000000000013') $$, 'P0001', 'consulta_nao_alteravel', 'bloqueio de agenda não é cancelado');
select throws_ok($$ select public._pgtap_cancelar('x', 'R2', 'aa000000-0000-4000-8000-000000000014') $$, 'P0001', 'consulta_sem_cliente', 'compromisso sem cliente fica de fora');
select throws_ok($$ select public._pgtap_cancelar('x', 'R2', 'aa000000-0000-4000-8000-000000000015') $$, 'P0001', 'consulta_ja_passou', 'consulta que já passou não é cancelada');
select throws_ok($$ select public._pgtap_cancelar('x', 'R2', 'aa000000-0000-4000-8000-000000000016') $$, 'P0001', 'consulta_invalida', 'consulta de outra clínica');
select throws_ok($$ select public._pgtap_cancelar('x', 'R2', 'aa000000-0000-4000-8000-000000000017') $$, 'P0001', 'cliente_invalido', 'consulta de cliente que não é da clínica');
select throws_ok($$ select public._pgtap_cancelar('x', 'R2', gen_random_uuid()) $$, 'P0001', 'consulta_invalida', 'consulta que não existe');
select throws_ok($$ select public.assistente_propor_cancelamento(public._pgtap_pedido('R2'), null) $$, 'P0001', 'valor_invalido', 'sem consulta é recusado');
select throws_ok($$ select public.assistente_propor_cancelamento(gen_random_uuid(), 'aa000000-0000-4000-8000-000000000004') $$, 'P0001', 'pedido_invalido', 'pedido que não existe é recusado');
reset role;
select is((select status from public.agendamentos where id = 'aa000000-0000-4000-8000-000000000004'), 'confirmado', 'propor cancelamento não cancela');

-- ══════════════════════════════════════════════════════════════════════════════════
-- 6) Confirmar remarcação
-- ══════════════════════════════════════════════════════════════════════════════════
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select throws_ok($$ select public.assistente_confirmar_acao(public._pgtap_acao('r-g1')) $$, 'P0001', 'acao_invalida', 'o administrador não confirma a proposta da recepção');
reset role;
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select throws_ok($$ select public.assistente_confirmar_acao(public._pgtap_acao('r-g1')) $$, 'P0001', 'acao_invalida', 'profissional comum não confirma a proposta da clínica');
reset role;

select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select is((public.assistente_confirmar_acao(public._pgtap_acao('r-g1')) ->> 'ok')::boolean, true, 'a recepção confirma a remarcação');
select is((select status from public.clinica_assistente_acoes where id = public._pgtap_acao('r-g1')), 'executada', 'a proposta passa a executada');
select is(public.assistente_confirmar_acao(public._pgtap_acao('r-g1')) ->> 'erro', 'acao_ja_decidida', 'confirmar de novo não remarca outra vez');
reset role;
select is((select data_inicio from public.agendamentos where id = 'aa000000-0000-4000-8000-000000000001'), public._pgtap_ts(2, '09:00'), 'a consulta foi para o novo horário');
select is((select data_fim from public.agendamentos where id = 'aa000000-0000-4000-8000-000000000001'), public._pgtap_ts(2, '10:00'), 'o fim acompanha a duração da agenda');
select is((select terapeuta_id from public.agendamentos where id = 'aa000000-0000-4000-8000-000000000001'), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'::uuid, 'a profissional continua a mesma');
select is((select status from public.agendamentos where id = 'aa000000-0000-4000-8000-000000000001'), 'confirmado', 'a situação continua confirmada');
select is((select local_id from public.agendamentos where id = 'aa000000-0000-4000-8000-000000000001'), '11111111-1111-4111-8111-111111111111'::uuid, 'o setor foi preenchido (ela só atende no Centro)');
select is((select agendamento_id from public.clinica_assistente_acoes where id = public._pgtap_acao('r-g1')), 'aa000000-0000-4000-8000-000000000001'::uuid, 'a proposta aponta para a consulta');
select is((select count(*)::int from public.notificacoes where terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1' and tipo = 'consulta_remarcada_pela_equipe'), 1, 'a profissional é avisada');
select is((select count(*)::int from public.agendamentos where paciente_id = '10000000-0000-4000-8000-0000000000b1' and status = 'confirmado' and data_inicio > now()), 1, 'continua uma só consulta do Xavier por vir');

-- Passar a Yara de profissional: avisa quem recebe e quem perde.
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select is((public.assistente_confirmar_acao(public._pgtap_acao('r-g3')) ->> 'ok')::boolean, true, 'a recepção confirma passar a Yara para a Beatriz');
reset role;
select is((select terapeuta_id from public.agendamentos where id = 'aa000000-0000-4000-8000-000000000003'), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'::uuid, 'agora é da Beatriz');
select is((select data_inicio from public.agendamentos where id = 'aa000000-0000-4000-8000-000000000003'), public._pgtap_ts(2, '10:00'), 'no horário novo');
select is((select clinica_id from public.agendamentos where id = 'aa000000-0000-4000-8000-000000000003'), 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'::uuid, 'continua na agenda da clínica');
select is((select count(*)::int from public.notificacoes where terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1' and tipo = 'consulta_remarcada_pela_equipe'), 2, 'quem recebe é avisada');
select is((select count(*)::int from public.notificacoes where terapeuta_id = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0' and tipo = 'consulta_remarcada_pela_equipe'), 1, 'quem perdeu a consulta também');

-- Proposta velha: alguém mexeu na consulta depois que ela foi preparada.
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select lives_ok($$ select public._pgtap_remarcar('r-velha', 'R1', 'aa000000-0000-4000-8000-000000000002', 2, '11:00') $$, 'propõe mexer na consulta da Quiteria');
reset role;
update public.agendamentos set data_inicio = public._pgtap_ts(1, '11:00'), data_fim = public._pgtap_ts(1, '12:00') where id = 'aa000000-0000-4000-8000-000000000002';
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select is(public.assistente_confirmar_acao(public._pgtap_acao('r-velha')) ->> 'erro', 'consulta_mudou', 'se a consulta mudou depois da proposta, não grava');
select is((select status from public.clinica_assistente_acoes where id = public._pgtap_acao('r-velha')), 'falhou', 'a proposta fica como falhou');
reset role;
select is((select data_inicio from public.agendamentos where id = 'aa000000-0000-4000-8000-000000000002'), public._pgtap_ts(1, '11:00'), 'e a consulta fica como a outra pessoa deixou');

-- Horário ocupado entre a proposta e a confirmação.
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select lives_ok($$ select public._pgtap_remarcar('r-corrida', 'R1', 'aa000000-0000-4000-8000-000000000005', 3, '09:00', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0') $$, 'propõe passar a Quiteria para a Carlos no D3 às 9h');
reset role;
insert into public.agendamentos (terapeuta_id, paciente_id, titulo, data_inicio, data_fim, status) values
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000c2', 'Wanda tomou o horário', public._pgtap_ts(3, '09:00'), public._pgtap_ts(3, '10:00'), 'confirmado');
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select is(public.assistente_confirmar_acao(public._pgtap_acao('r-corrida')) ->> 'erro', 'horario_indisponivel', 'horário ocupado nesse meio tempo: não grava');
reset role;
select is((select terapeuta_id || '/' || data_inicio::text from public.agendamentos where id = 'aa000000-0000-4000-8000-000000000005'),
          'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1/' || public._pgtap_ts(3, '08:00')::text, 'a consulta da Quiteria não saiu do lugar');

-- Proposta vencida e proposta descartada.
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select lives_ok($$ select public._pgtap_remarcar('r-vence', 'R1', 'aa000000-0000-4000-8000-000000000004', 2, '11:00', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1') $$, 'propõe mais uma remarcação');
reset role;
update public.clinica_assistente_acoes set expira_em = now() - interval '1 minute' where id = public._pgtap_acao('r-vence');
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select is(public.assistente_confirmar_acao(public._pgtap_acao('r-vence')) ->> 'erro', 'proposta_expirada', 'proposta vencida não confirma');
select is((public.assistente_cancelar_acao(public._pgtap_acao('r-g1-sul')) ->> 'ok')::boolean, true, 'descartar uma proposta de remarcação funciona');
select is(public.assistente_confirmar_acao(public._pgtap_acao('r-g1-sul')) ->> 'erro', 'acao_ja_decidida', 'e depois ela não confirma');
reset role;
select is((select data_inicio from public.agendamentos where id = 'aa000000-0000-4000-8000-000000000001'), public._pgtap_ts(2, '09:00'), 'descartar não mexe na consulta');

-- ══════════════════════════════════════════════════════════════════════════════════
-- 7) Confirmar cancelamento
-- ══════════════════════════════════════════════════════════════════════════════════
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select is((public.assistente_confirmar_acao(public._pgtap_acao('c-g4')) ->> 'ok')::boolean, true, 'a recepção confirma o cancelamento');
select is(public.assistente_confirmar_acao(public._pgtap_acao('c-g4')) ->> 'erro', 'acao_ja_decidida', 'confirmar de novo não faz nada');
reset role;
select is((select status from public.agendamentos where id = 'aa000000-0000-4000-8000-000000000004'), 'cancelado', 'a consulta foi cancelada');
select is((select status from public.clinica_assistente_acoes where id = public._pgtap_acao('c-g4')), 'executada', 'a proposta passa a executada');
select is((select agendamento_id from public.clinica_assistente_acoes where id = public._pgtap_acao('c-g4')), 'aa000000-0000-4000-8000-000000000004'::uuid, 'aponta para a consulta cancelada');
select is((select count(*)::int from public.notificacoes where terapeuta_id = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0' and tipo = 'consulta_cancelada_pela_equipe'), 1, 'a profissional é avisada do cancelamento');
select is((select count(*)::int from public.clinica_horarios_do_profissional('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', public._pgtap_dia(2), public._pgtap_dia(2)) where inicio = public._pgtap_ts(2, '08:00')), 1, 'o horário volta a ficar livre na agenda');

-- Proposta de cancelamento que perdeu o sentido.
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select lives_ok($$ select public._pgtap_cancelar('c-g2', 'R1', 'aa000000-0000-4000-8000-000000000002') $$, 'propõe cancelar a consulta da Quiteria');
select lives_ok($$ select public._pgtap_cancelar('c-g5', 'R1', 'aa000000-0000-4000-8000-000000000005') $$, 'e a outra');
reset role;
update public.agendamentos set status = 'cancelado' where id = 'aa000000-0000-4000-8000-000000000002';
update public.agendamentos set data_inicio = public._pgtap_ts(3, '12:00'), data_fim = public._pgtap_ts(3, '13:00') where id = 'aa000000-0000-4000-8000-000000000005';
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select is(public.assistente_confirmar_acao(public._pgtap_acao('c-g2')) ->> 'erro', 'consulta_nao_alteravel', 'consulta que já foi cancelada por outro caminho não cancela de novo');
select is(public.assistente_confirmar_acao(public._pgtap_acao('c-g5')) ->> 'erro', 'consulta_mudou', 'consulta que mudou de horário depois da proposta não é cancelada');
reset role;
select is((select status from public.agendamentos where id = 'aa000000-0000-4000-8000-000000000005'), 'confirmado', 'e continua confirmada');

-- O administrador que cancela a consulta da própria agenda não recebe aviso dele mesmo.
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select lives_ok($$ select public._pgtap_cancelar('c-alice', 'A1', 'aa000000-0000-4000-8000-000000000018') $$, 'o administrador propõe cancelar a consulta da própria agenda');
select is((public.assistente_confirmar_acao(public._pgtap_acao('c-alice')) ->> 'ok')::boolean, true, 'e confirma');
reset role;
select is((select status from public.agendamentos where id = 'aa000000-0000-4000-8000-000000000018'), 'cancelado', 'a consulta foi cancelada');
select is((select count(*)::int from public.notificacoes where terapeuta_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'), 0, 'sem aviso para quem fez a ação');

-- Leitura: cada um vê as próprias propostas, e o profissional comum não vê nenhuma.
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select ok((select count(*) from public.clinica_assistente_acoes where tipo = 'remarcar') >= 5, 'a recepção lê as próprias propostas de remarcação');
reset role;
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select is((select count(*)::int from public.clinica_assistente_acoes), 0, 'o profissional comum não lê proposta nenhuma');
reset role;
select public._pgtap_eu('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0');
set local role authenticated;
select is((select count(*)::int from public.clinica_assistente_acoes where tipo in ('remarcar', 'cancelar')), 0, 'o administrador da outra clínica não lê as propostas desta');
reset role;

select * from finish();
rollback;
