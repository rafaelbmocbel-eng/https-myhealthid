-- Cobrança ao concluir a sessão e avisos de pacote.
--   Clínica 1: A = administrador (atende), B = profissional, R = recepção.  Clínica 2: E = administrador, F = profissional.
--   S = profissional que atende sozinho.  C e X = clientes com conta no portal.
--   O corte da "sessão sem cobrança" (_cobranca_desde) fica 40 dias atrás só neste teste.
begin;
select plan(128);

create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;
create function public._pgtap_n(tipo text) returns int language sql as $$
  select count(*)::int from jsonb_array_elements(public.pacotes_e_cobrancas() -> 'itens') e where e ->> 'tipo' = tipo $$;
create function public._pgtap_item(tipo text, alvo uuid) returns jsonb language sql as $$
  select e from jsonb_array_elements(public.pacotes_e_cobrancas() -> 'itens') e where e ->> 'tipo' = tipo and e ->> 'alvo' = alvo::text $$;

create or replace function public._cobranca_desde() returns timestamptz language sql stable as $$ select now() - interval '40 days' $$;

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'admin.a@teste.invalid'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'prof.b@teste.invalid'),
  ('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao.r@teste.invalid'),
  ('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'admin.e@teste.invalid'),
  ('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'prof.f@teste.invalid'),
  ('55555555-5555-4555-8555-555555555555', 'solo.s@teste.invalid'),
  ('c8c8c8c8-c8c8-4c8c-8c8c-c8c8c8c8c8c8', 'cliente.c@teste.invalid'),
  ('c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9', 'cliente.x@teste.invalid');

insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende) values
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Clínica 1', true, true),
  ('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'Clínica 2', true, true);
insert into public.clinica_membros (clinica_id, user_id, papel, status) values
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'dono', 'ativo'),
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'profissional', 'ativo'),
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao', 'ativo'),
  ('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'dono', 'ativo'),
  ('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'profissional', 'ativo');

-- Clientes. P1, P2: do B, sem pacote. P3: pacote com 2 a usar. P4: pacote com 3 a usar (gatilho). P5: pacote vencido.
-- P6: pacote com 5 a usar (não avisa). PC: cliente com conta (C), pacote com 1 a usar. PX: cliente com conta (X), sem pacote.
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, lgpd_versao, user_id) values
  ('30000000-0000-4000-8000-000000000001', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'P1', 'Sem pacote', '1.1', null),
  ('30000000-0000-4000-8000-000000000002', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'P2', 'Sem pacote', '1.1', null),
  ('30000000-0000-4000-8000-000000000003', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'P3', 'Pacote acabando', '1.1', null),
  ('30000000-0000-4000-8000-000000000004', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'P4', 'Pacote gatilho', '1.1', null),
  ('30000000-0000-4000-8000-000000000005', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'P5', 'Pacote vencido', '1.1', null),
  ('30000000-0000-4000-8000-000000000006', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'P6', 'Pacote folgado', '1.1', null),
  ('30000000-0000-4000-8000-0000000000c1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'PC', 'Com conta', '1.1', 'c8c8c8c8-c8c8-4c8c-8c8c-c8c8c8c8c8c8'),
  ('30000000-0000-4000-8000-0000000000c2', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'PX', 'Com conta sem pacote', '1.1', 'c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9'),
  ('30000000-0000-4000-8000-0000000000a1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'PA', 'Do administrador', '1.1', null),
  ('30000000-0000-4000-8000-0000000000e1', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'PF', 'Da outra clínica', '1.1', null),
  ('30000000-0000-4000-8000-0000000000d1', '55555555-5555-4555-8555-555555555555', 'PS', 'Do solo', '1.1', null);

-- Sessões concluídas (dias atrás). A coluna "o que é" diz por que cada uma entra ou não na lista.
insert into public.agendamentos (id, terapeuta_id, paciente_id, titulo, data_inicio, data_fim, status, tipo_atendimento) values
  ('a1000000-0000-4000-8000-000000000001', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '30000000-0000-4000-8000-000000000001', 's1 sem cobrança (avulsa)',     now() - interval '3 days',  now() - interval '3 days' + interval '1 hour',  'concluido', 'retorno'),
  ('a1000000-0000-4000-8000-000000000002', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '30000000-0000-4000-8000-000000000001', 's2 com valor cobrado',          now() - interval '2 days',  now() - interval '2 days' + interval '1 hour',  'concluido', 'retorno'),
  ('a1000000-0000-4000-8000-000000000003', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '30000000-0000-4000-8000-000000000002', 's3 isento',                    now() - interval '2 days',  now() - interval '2 days' + interval '1 hour',  'concluido', 'retorno'),
  ('a1000000-0000-4000-8000-000000000004', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '30000000-0000-4000-8000-000000000002', 's4 convênio',                  now() - interval '1 day',   now() - interval '1 day' + interval '1 hour',   'concluido', 'retorno'),
  ('a1000000-0000-4000-8000-000000000005', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '30000000-0000-4000-8000-000000000001', 's5 com venda ligada',            now() - interval '4 days',  now() - interval '4 days' + interval '1 hour',  'concluido', 'retorno'),
  ('a1000000-0000-4000-8000-000000000006', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '30000000-0000-4000-8000-000000000003', 's6 coberta pelo pacote',        now() - interval '1 day',   now() - interval '1 day' + interval '1 hour',   'concluido', 'retorno'),
  ('a1000000-0000-4000-8000-000000000007', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '30000000-0000-4000-8000-000000000001', 's7 antes do corte (50 dias)',   now() - interval '50 days', now() - interval '50 days' + interval '1 hour', 'concluido', 'retorno'),
  ('a1000000-0000-4000-8000-000000000008', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '30000000-0000-4000-8000-000000000001', 's8 só confirmada',              now() - interval '1 day',   now() - interval '1 day' + interval '1 hour',   'confirmado', 'retorno'),
  ('a1000000-0000-4000-8000-000000000009', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', null,                                   's9 sem cliente',                now() - interval '2 days',  now() - interval '2 days' + interval '1 hour',  'concluido', 'retorno'),
  ('a1000000-0000-4000-8000-00000000000a', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '30000000-0000-4000-8000-000000000001', 's10 bloqueio',                  now() - interval '2 days',  now() - interval '2 days' + interval '1 hour',  'concluido', 'bloqueio'),
  ('a1000000-0000-4000-8000-00000000000b', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '30000000-0000-4000-8000-0000000000a1', 's11 do administrador',           now() - interval '2 days',  now() - interval '2 days' + interval '1 hour',  'concluido', 'retorno'),
  ('a1000000-0000-4000-8000-00000000000c', '55555555-5555-4555-8555-555555555555', '30000000-0000-4000-8000-0000000000d1', 's12 do solo',                   now() - interval '2 days',  now() - interval '2 days' + interval '1 hour',  'concluido', 'retorno'),
  ('a1000000-0000-4000-8000-00000000000d', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', '30000000-0000-4000-8000-0000000000e1', 's13 da outra clínica',          now() - interval '2 days',  now() - interval '2 days' + interval '1 hour',  'concluido', 'retorno'),
  ('a1000000-0000-4000-8000-00000000000f', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '30000000-0000-4000-8000-000000000002', 's15 para vender pacote',        now() - interval '5 days',  now() - interval '5 days' + interval '1 hour',  'concluido', 'retorno'),
  ('a1000000-0000-4000-8000-000000000010', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '30000000-0000-4000-8000-000000000001', 's16 para sem cobrança',         now() - interval '4 days',  now() - interval '4 days' + interval '1 hour',  'concluido', 'retorno'),
  ('a1000000-0000-4000-8000-000000000011', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '30000000-0000-4000-8000-000000000001', 's17 para convênio',             now() - interval '2 days',  now() - interval '2 days' + interval '1 hour',  'concluido', 'retorno'),
  ('a1000000-0000-4000-8000-000000000013', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '30000000-0000-4000-8000-000000000002', 's19 segundo pacote (recusado)',  now() - interval '3 days',  now() - interval '3 days' + interval '1 hour',  'concluido', 'retorno'),
  ('a1000000-0000-4000-8000-000000000012', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '30000000-0000-4000-8000-000000000004', 's18 vai ser concluída agora',   now() - interval '1 hour',  now(),                                          'confirmado', 'retorno');

insert into public.controle_sessoes (paciente_id, agendamento_id, terapeuta_id, data_sessao, status, valor_cobrado, status_pagamento, tipo_cliente) values
  ('30000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000002', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', now() - interval '2 days', 'realizada', 150, 'pendente', null),
  ('30000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000003', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', now() - interval '2 days', 'realizada', 0, 'isento', null),
  ('30000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000004', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', now() - interval '1 day', 'realizada', 0, 'pendente', 'convenio'),
  ('30000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', now() - interval '3 days', 'realizada', 0, 'pendente', null);
insert into public.vendas (terapeuta_id, paciente_id, cliente_nome, servico, quantidade, valor_unitario, valor_total, forma_pagamento, status, agendamento_id) values
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '30000000-0000-4000-8000-000000000001', 'P1', 'Sessão avulsa', 1, 120, 120, 'pix', 'confirmado', 'a1000000-0000-4000-8000-000000000005');

insert into public.pacotes_sessoes (paciente_id, terapeuta_id, nome, total_sessoes, sessoes_utilizadas, valor_total, status, data_fim, created_at) values
  ('30000000-0000-4000-8000-000000000003', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Pacote do P3', 10, 8, 1000, 'ativo', current_date + 90, now() - interval '20 days'),
  ('30000000-0000-4000-8000-000000000004', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Pacote do P4', 10, 7, 1000, 'ativo', current_date + 90, now() - interval '30 days'),
  ('30000000-0000-4000-8000-000000000005', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Pacote do P5', 10, 4, 1000, 'ativo', current_date - 3, now() - interval '100 days'),
  ('30000000-0000-4000-8000-000000000006', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Pacote do P6', 10, 5, 1000, 'ativo', current_date + 90, now() - interval '30 days'),
  ('30000000-0000-4000-8000-0000000000c1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Pacote do PC', 5, 4, 500, 'ativo', current_date + 60, now() - interval '30 days');
-- Um pacote encerrado do P6 não avisa nada.
insert into public.pacotes_sessoes (paciente_id, terapeuta_id, nome, total_sessoes, sessoes_utilizadas, valor_total, status, created_at) values
  ('30000000-0000-4000-8000-000000000006', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Pacote antigo do P6', 10, 9, 900, 'concluido', now() - interval '200 days');

-- ══ 1) Estrutura e permissões ══
select ok((select relrowsecurity from pg_class where oid = 'public.precos_atendimento'::regclass)
      and (select relrowsecurity from pg_class where oid = 'public.avisos_pacote_dispensados'::regclass), 'as duas tabelas novas têm RLS');
select ok(has_table_privilege('authenticated', 'public.precos_atendimento', 'select')
      and not has_table_privilege('authenticated', 'public.precos_atendimento', 'insert')
      and not has_table_privilege('authenticated', 'public.precos_atendimento', 'update')
      and not has_table_privilege('anon', 'public.precos_atendimento', 'select'), 'os valores padrão: quem entrou só lê; grava pela função');
select ok(not has_table_privilege('authenticated', 'public.avisos_pacote_dispensados', 'select')
      and not has_table_privilege('authenticated', 'public.avisos_pacote_dispensados', 'insert'), 'os "Já vi" só mexem pelas funções');
select ok(has_function_privilege('authenticated', 'public.registrar_cobranca_sessao(uuid, text, numeric, text, text, int, boolean)', 'execute')
      and has_function_privilege('authenticated', 'public.cobranca_da_sessao(uuid)', 'execute')
      and has_function_privilege('authenticated', 'public.pacotes_e_cobrancas()', 'execute')
      and has_function_privilege('authenticated', 'public.dispensar_aviso_pacote(text, uuid)', 'execute')
      and has_function_privilege('authenticated', 'public.meu_pacote(uuid)', 'execute')
      and has_function_privilege('authenticated', 'public.pedir_renovacao_pacote(uuid)', 'execute')
      and has_function_privilege('authenticated', 'public.salvar_precos_atendimento(numeric, int, numeric)', 'execute'), 'quem entrou chama as sete funções');
select ok(not has_function_privilege('anon', 'public.registrar_cobranca_sessao(uuid, text, numeric, text, text, int, boolean)', 'execute')
      and not has_function_privilege('anon', 'public.cobranca_da_sessao(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.pacotes_e_cobrancas()', 'execute')
      and not has_function_privilege('anon', 'public.dispensar_aviso_pacote(text, uuid)', 'execute')
      and not has_function_privilege('anon', 'public.meu_pacote(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.pedir_renovacao_pacote(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.salvar_precos_atendimento(numeric, int, numeric)', 'execute'), 'visitante sem login não chama nenhuma');
select ok(not has_function_privilege('authenticated', 'public._sessoes_sem_cobranca()', 'execute')
      and not has_function_privilege('authenticated', 'public._sessao_coberta_por(uuid)', 'execute')
      and not has_function_privilege('authenticated', 'public._cobranca_desde()', 'execute'), 'as funções de dentro não são abertas a ninguém de fora');

-- ══ 2) Quem está coberto e quem não está (regra) ══
select is(public._sessao_coberta_por('a1000000-0000-4000-8000-000000000001'), null, 's1 (nada registrado): sem cobrança');
select is(public._sessao_coberta_por('a1000000-0000-4000-8000-000000000002'), 'registrada', 's2 (valor cobrado): registrada');
select is(public._sessao_coberta_por('a1000000-0000-4000-8000-000000000003'), 'registrada', 's3 (isento): registrada');
select is(public._sessao_coberta_por('a1000000-0000-4000-8000-000000000004'), 'registrada', 's4 (convênio): registrada');
select is(public._sessao_coberta_por('a1000000-0000-4000-8000-000000000005'), 'registrada', 's5 (venda ligada à sessão): registrada');
select is(public._sessao_coberta_por('a1000000-0000-4000-8000-000000000006'), 'pacote', 's6 (pacote mexeu depois da sessão): pacote');
select is((select count(*)::int from public._sessoes_sem_cobranca()
            where terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'), 5,
  'do B entram 5 sessões: s1, s15, s16, s17 e s19; ficam de fora coberta, antes do corte, só confirmada, sem cliente e bloqueio');

-- ══ 3) A lista "Pacotes e cobranças": o profissional B ══
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select is(public._pgtap_n('acabando'), 2, 'B: 2 pacotes acabando (P3 com 2 a usar e PC com 1); P4 (3), P6 (5 e um encerrado) não avisam');
select is(public._pgtap_n('vencido'), 1, 'B: 1 pacote vencido com sobra (P5)');
select is(public._pgtap_n('sem_cobranca'), 5, 'B: 5 sessões sem cobrança');
select is(public.pacotes_e_cobrancas() ->> 'clinica_toda', 'false', 'o profissional vê só os próprios clientes');
select is((public._pgtap_item('acabando', (select id from public.pacotes_sessoes where nome = 'Pacote do P3')) ->> 'restantes')::int, 2, 'P3: restam 2');
select is((public._pgtap_item('acabando', (select id from public.pacotes_sessoes where nome = 'Pacote do P3')) ->> 'total')::int, 10, 'P3: pacote de 10');
select ok(public._pgtap_item('acabando', (select id from public.pacotes_sessoes where nome = 'Pacote do P3')) ? 'telefone', 'o item traz o telefone, para a mensagem de renovação');
select is((public._pgtap_item('vencido', (select id from public.pacotes_sessoes where nome = 'Pacote do P5')) ->> 'restantes')::int, 6, 'P5: venceu com 6 sessões sobrando');
select is((select count(*)::int from jsonb_array_elements(public.pacotes_e_cobrancas() -> 'itens') e
            where (e ->> 'paciente_id')::uuid in ('30000000-0000-4000-8000-0000000000a1', '30000000-0000-4000-8000-0000000000d1', '30000000-0000-4000-8000-0000000000e1')), 0,
  'nenhum cliente de outro profissional aparece');
select is((select count(*)::int from jsonb_array_elements(public.pacotes_e_cobrancas() -> 'itens') e
            where (e ->> 'paciente_id')::uuid in ('30000000-0000-4000-8000-000000000004', '30000000-0000-4000-8000-000000000006')), 0,
  'pacote com 3 ou mais a usar, ou já encerrado, não avisa');
select is((public._pgtap_item('acabando', (select id from public.pacotes_sessoes where nome = 'Pacote do PC')) ->> 'pediu_renovacao_em'), null, 'ainda ninguém pediu renovação');
select is((select e ->> 'tipo' from jsonb_array_elements(public.pacotes_e_cobrancas() -> 'itens') with ordinality t(e, n) where n = 1), 'acabando', 'a lista começa pelo pacote acabando');
select is((select e ->> 'tipo' from jsonb_array_elements(public.pacotes_e_cobrancas() -> 'itens') with ordinality t(e, n) where n = 8), 'sem_cobranca', 'e termina pelas sessões sem cobrança');

-- ══ 4) Administrador e recepção veem a clínica toda; os outros, só o que é deles ══
reset role; select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'); set local role authenticated;
select is(public.pacotes_e_cobrancas() ->> 'clinica_toda', 'true', 'o administrador vê a clínica toda');
select is(public._pgtap_n('acabando') + public._pgtap_n('vencido'), 3, 'administrador: os 3 pacotes do B');
select is(public._pgtap_n('sem_cobranca'), 6, 'administrador: as 5 do B e a dele (s11)');
reset role; select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0'); set local role authenticated;
select is(public.pacotes_e_cobrancas() ->> 'clinica_toda', 'true', 'a recepção vê a clínica toda');
select is(public._pgtap_n('sem_cobranca'), 6, 'recepção: 6 sessões sem cobrança');
reset role; select public._pgtap_eu('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0'); set local role authenticated;
select is(public._pgtap_n('sem_cobranca'), 1, 'profissional da outra clínica: só a dele (s13)');
select is(public._pgtap_n('acabando') + public._pgtap_n('vencido'), 0, 'e nenhum pacote do B');
reset role; select public._pgtap_eu('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0'); set local role authenticated;
select is(public._pgtap_n('sem_cobranca'), 1, 'administrador da outra clínica: só a s13, nada da clínica 1');
reset role; select public._pgtap_eu('55555555-5555-4555-8555-555555555555'); set local role authenticated;
select is(public._pgtap_n('sem_cobranca'), 1, 'quem atende sozinho: só a dele (s12)');
select is(public.pacotes_e_cobrancas() ->> 'clinica_toda', 'false', 'quem atende sozinho não é visão de clínica');

-- ══ 5) "Já vi" ══
reset role; select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'); set local role authenticated;
select lives_ok($$ select public.dispensar_aviso_pacote('sessao', 'a1000000-0000-4000-8000-000000000001') $$, 'B marca "Já vi" na s1');
select is(public._pgtap_n('sem_cobranca'), 4, 'a s1 some da lista do B');
select throws_ok($$ select public.dispensar_aviso_pacote('sessao', 'a1000000-0000-4000-8000-00000000000b') $$, '42501', null, 'B não marca "Já vi" na sessão do administrador');
select throws_ok($$ select public.dispensar_aviso_pacote('outro', 'a1000000-0000-4000-8000-000000000001') $$, '22023', null, 'tipo desconhecido é recusado');
reset role; select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'); set local role authenticated;
select is(public._pgtap_n('sem_cobranca'), 6, 'o "Já vi" do B não esconde nada do administrador');
select lives_ok($$ select public.dispensar_aviso_pacote('sessao', 'a1000000-0000-4000-8000-00000000000f') $$, 'o administrador marca "Já vi" numa sessão do B');
select is(public._pgtap_n('sem_cobranca'), 5, 'a s15 some só para o administrador');
reset role; select public._pgtap_eu('55555555-5555-4555-8555-555555555555'); set local role authenticated;
select throws_ok($$ select public.dispensar_aviso_pacote('sessao', 'a1000000-0000-4000-8000-000000000001') $$, '42501', null, 'quem atende sozinho não marca "Já vi" em sessão de outra pessoa');
reset role;
update public.avisos_pacote_dispensados set expira_em = now() - interval '1 minute';
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'); set local role authenticated;
select is(public._pgtap_n('sem_cobranca'), 5, 'passados os 7 dias, o aviso volta');

-- ══ 6) O que a tela mostra ao concluir ══
select is(public.cobranca_da_sessao('a1000000-0000-4000-8000-000000000001') ->> 'estado', 'pendente', 's1: pendente');
select is(lower(public.cobranca_da_sessao('a1000000-0000-4000-8000-000000000001') ->> 'cliente'), 'p1 sem pacote', 'mostra o nome do cliente');
select is(public.cobranca_da_sessao('a1000000-0000-4000-8000-000000000002') ->> 'estado', 'registrada', 's2: registrada');
select is(public.cobranca_da_sessao('a1000000-0000-4000-8000-000000000006') ->> 'estado', 'pacote', 's6: coberta pelo pacote');
select is((public.cobranca_da_sessao('a1000000-0000-4000-8000-000000000006') -> 'pacote' ->> 'restantes')::int, 2, 's6: o pacote tem 2 a usar');
select is(jsonb_typeof(public.cobranca_da_sessao('a1000000-0000-4000-8000-000000000001') -> 'preco'), 'null', 'sem valores padrão salvos, não há preço');
select throws_ok($$ select public.cobranca_da_sessao('a1000000-0000-4000-8000-00000000000b') $$, '42501', null, 'B não vê a sessão do administrador');
select throws_ok($$ select public.cobranca_da_sessao('00000000-0000-4000-8000-000000000000') $$, '42501', null, 'sessão que não existe: mesma recusa (não conta se existe)');
reset role; select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0'); set local role authenticated;
select is(public.cobranca_da_sessao('a1000000-0000-4000-8000-000000000001') ->> 'estado', 'pendente', 'a recepção também vê a sessão da clínica');
select throws_ok($$ select public.cobranca_da_sessao('a1000000-0000-4000-8000-00000000000d') $$, '42501', null, 'a recepção não vê sessão de outra clínica');
reset role; select public._pgtap_eu('55555555-5555-4555-8555-555555555555'); set local role authenticated;
select throws_ok($$ select public.cobranca_da_sessao('a1000000-0000-4000-8000-000000000001') $$, '42501', null, 'quem atende sozinho não vê sessão do B');

-- ══ 7) Registrar a cobrança ══
reset role; select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'); set local role authenticated;
select throws_ok($$ select public.registrar_cobranca_sessao('a1000000-0000-4000-8000-000000000001', 'x', 100, 'pix') $$, '22023', null, 'modo desconhecido');
select throws_ok($$ select public.registrar_cobranca_sessao('a1000000-0000-4000-8000-000000000001', 'avulsa', 0, 'pix') $$, '22023', null, 'valor zero');
select throws_ok($$ select public.registrar_cobranca_sessao('a1000000-0000-4000-8000-000000000001', 'avulsa', null, 'pix') $$, '22023', null, 'sem valor');
select throws_ok($$ select public.registrar_cobranca_sessao('a1000000-0000-4000-8000-000000000001', 'avulsa', 100, 'cheque') $$, '22023', null, 'forma de pagamento desconhecida');
select throws_ok($$ select public.registrar_cobranca_sessao('a1000000-0000-4000-8000-000000000001', 'avulsa', 200000, 'pix') $$, '22023', null, 'valor de sessão acima do teto');
select throws_ok($$ select public.registrar_cobranca_sessao('a1000000-0000-4000-8000-000000000008', 'avulsa', 100, 'pix') $$, '22023', null, 'sessão só confirmada (não concluída)');
select throws_ok($$ select public.registrar_cobranca_sessao('a1000000-0000-4000-8000-000000000009', 'avulsa', 100, 'pix') $$, '22023', null, 'sessão sem cliente cadastrado');
select throws_ok($$ select public.registrar_cobranca_sessao('a1000000-0000-4000-8000-000000000010', 'sem_cobranca', null, null, 'porque sim') $$, '22023', null, 'motivo da isenção desconhecido');
select throws_ok($$ select public.registrar_cobranca_sessao('a1000000-0000-4000-8000-00000000000f', 'pacote', 1500, 'pix', null, 0) $$, '22023', null, 'pacote sem sessões');
select throws_ok($$ select public.registrar_cobranca_sessao('a1000000-0000-4000-8000-00000000000b', 'avulsa', 100, 'pix') $$, '42501', null, 'B não registra na sessão do administrador');

select lives_ok($$ select public.registrar_cobranca_sessao('a1000000-0000-4000-8000-000000000001', 'avulsa', 180, 'pix', null, null, true) $$, 'B registra a s1 como avulsa de R$ 180 no Pix');
select is((select valor_cobrado from public.controle_sessoes where agendamento_id = 'a1000000-0000-4000-8000-000000000001'), 180::numeric, 's1: valor cobrado 180');
select is((select status_pagamento from public.controle_sessoes where agendamento_id = 'a1000000-0000-4000-8000-000000000001'), 'pago', 's1: pago');
select is((select forma_recebimento from public.controle_sessoes where agendamento_id = 'a1000000-0000-4000-8000-000000000001'), 'pix', 's1: recebido no Pix');
select ok((select data_recebimento from public.controle_sessoes where agendamento_id = 'a1000000-0000-4000-8000-000000000001') is not null, 's1: data do recebimento preenchida');
select is(public.cobranca_da_sessao('a1000000-0000-4000-8000-000000000001') ->> 'estado', 'registrada', 's1 agora está registrada');
select is((public.cobranca_da_sessao('a1000000-0000-4000-8000-000000000001') -> 'preco' ->> 'valor_sessao')::numeric, 180::numeric, 'o valor ficou como padrão do B');
select is(public._pgtap_n('sem_cobranca'), 4, 'a s1 saiu da lista');

select lives_ok($$ select public.registrar_cobranca_sessao('a1000000-0000-4000-8000-000000000010', 'sem_cobranca', null, null, 'cortesia') $$, 'B registra a s16 como cortesia');
select is((select status_pagamento from public.controle_sessoes where agendamento_id = 'a1000000-0000-4000-8000-000000000010'), 'isento', 's16: isenta');
select is((select observacao_pagamento from public.controle_sessoes where agendamento_id = 'a1000000-0000-4000-8000-000000000010'), 'Sem cobrança: cortesia', 's16: motivo guardado');
select is((select count(*)::int from public.controle_sessoes where agendamento_id = 'a1000000-0000-4000-8000-000000000010'), 1, 's16: a sessão do controle foi criada uma vez só');

reset role; select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0'); set local role authenticated;
select lives_ok($$ select public.registrar_cobranca_sessao('a1000000-0000-4000-8000-000000000011', 'convenio', null, null, 'CASSI') $$, 'a recepção registra a s17 como convênio');
select is(public.cobranca_da_sessao('a1000000-0000-4000-8000-000000000011') ->> 'estado', 'registrada', 's17: registrada');
select throws_ok($$ select public.registrar_cobranca_sessao('a1000000-0000-4000-8000-00000000000d', 'avulsa', 100, 'pix') $$, '42501', null, 'a recepção não registra em sessão de outra clínica');

reset role; select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'); set local role authenticated;
select lives_ok($$ select public.registrar_cobranca_sessao('a1000000-0000-4000-8000-00000000000f', 'pacote', 1500, 'pix', null, 10, true) $$, 'o administrador vende um pacote de 10 na s15');
select throws_ok($$ select public.registrar_cobranca_sessao('a1000000-0000-4000-8000-000000000013', 'pacote', 1500, 'pix', null, 10) $$, 'P0001', 'ja_tem_pacote_ativo', 'segunda venda de pacote enquanto o primeiro tem saldo é recusada');
select throws_ok($$ select public.registrar_cobranca_sessao('a1000000-0000-4000-8000-000000000010', 'pacote', 1500, 'pix', null, 10) $$, 'P0001', 'ja_registrada', 'sessão já registrada não vira venda de pacote');
select throws_ok($$ select public.registrar_cobranca_sessao('a1000000-0000-4000-8000-00000000000d', 'avulsa', 100, 'pix') $$, '42501', null, 'o administrador não registra em sessão de outra clínica');
select is(public._pgtap_n('sem_cobranca'), 2, 'administrador: sobram a s19 do B e a s11 dele');
reset role; select public._pgtap_eu('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0'); set local role authenticated;
select throws_ok($$ select public.registrar_cobranca_sessao('a1000000-0000-4000-8000-000000000013', 'avulsa', 100, 'pix') $$, '42501', null, 'profissional de outra clínica não registra na sessão do B');
reset role; select public._pgtap_eu('55555555-5555-4555-8555-555555555555'); set local role authenticated;
select throws_ok($$ select public.registrar_cobranca_sessao('a1000000-0000-4000-8000-000000000013', 'avulsa', 100, 'pix') $$, '42501', null, 'quem atende sozinho não registra na sessão do B');
reset role; select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0'); set local role authenticated;
select lives_ok($$ select public.registrar_cobranca_sessao('a1000000-0000-4000-8000-000000000013', 'avulsa', 150, 'dinheiro') $$, 'a recepção registra a s19 como avulsa de R$ 150 em dinheiro');
select throws_ok($$ select public.registrar_cobranca_sessao('a1000000-0000-4000-8000-000000000013', 'avulsa', 1, 'pix') $$, 'P0001', 'ja_registrada', 'registrar de novo a mesma sessão é recusado (não se troca o valor depois)');
select throws_ok($$ select public.registrar_cobranca_sessao('a1000000-0000-4000-8000-000000000002', 'sem_cobranca', null, null, 'cortesia') $$, 'P0001', 'ja_registrada', 'sessão que já tinha valor cobrado também não é sobrescrita');
select is(current_setting('app.cobranca_registrada', true), '', 'a passagem pela trava do financeiro não fica aberta depois da função');

reset role;
select is((select total_sessoes::text || '/' || sessoes_utilizadas::text from public.pacotes_sessoes where paciente_id = '30000000-0000-4000-8000-000000000002' and nome = 'Pacote de 10 sessões'), '10/1', 'pacote vendido: 10 sessões, a da venda já conta como a 1ª');
select is((select terapeuta_id from public.pacotes_sessoes where paciente_id = '30000000-0000-4000-8000-000000000002' and nome = 'Pacote de 10 sessões'), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'::uuid, 'o pacote fica no nome do profissional da sessão (não de quem vendeu)');
select ok((select data_fim from public.pacotes_sessoes where paciente_id = '30000000-0000-4000-8000-000000000002' and nome = 'Pacote de 10 sessões') > current_date + 170, 'pacote vale por 6 meses');
select is((select valor_total from public.vendas where agendamento_id = 'a1000000-0000-4000-8000-00000000000f'), 1500::numeric, 'a venda nasce junto, com o valor do pacote');
select is((select status from public.vendas where agendamento_id = 'a1000000-0000-4000-8000-00000000000f'), 'confirmado', 'venda confirmada');
select ok((select pacote_id from public.vendas where agendamento_id = 'a1000000-0000-4000-8000-00000000000f') is not null, 'a venda aponta para o pacote');
select is((select count(*)::int from public.precos_atendimento where terapeuta_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'), 0, 'quem vende por outro profissional não grava valor padrão no nome dele');
select is((select plano_nome from public.controle_sessoes where agendamento_id = 'a1000000-0000-4000-8000-000000000011'), 'CASSI', 'convênio: o plano ficou na sessão');
select is((select tipo_cliente from public.controle_sessoes where agendamento_id = 'a1000000-0000-4000-8000-000000000011'), 'convenio', 'convênio: tipo do cliente na sessão');

-- ══ 8) "Atendidos sem venda" do administrador reconhece a cobrança registrada ══
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'); set local role authenticated;
select is((select count(*)::int from public.clinica_atendidos_sem_venda(now() - interval '10 days', now() + interval '1 day')
            where agendamento_id in ('a1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000010',
                                     'a1000000-0000-4000-8000-000000000011', 'a1000000-0000-4000-8000-000000000002',
                                     'a1000000-0000-4000-8000-000000000003', 'a1000000-0000-4000-8000-000000000004')), 0,
  'avulsa paga, isenta, convênio e valor cobrado saem do relatório');
select is((select count(*)::int from public.clinica_atendidos_sem_venda(now() - interval '10 days', now() + interval '1 day')
            where agendamento_id in ('a1000000-0000-4000-8000-000000000008', 'a1000000-0000-4000-8000-00000000000b')), 2,
  'o que continua sem nada registrado segue no relatório');

-- ══ 9) App do cliente: saldo e pedido de renovação ══
reset role; select public._pgtap_eu('c8c8c8c8-c8c8-4c8c-8c8c-c8c8c8c8c8c8'); set local role authenticated;
select is((public.meu_pacote('30000000-0000-4000-8000-0000000000c1') ->> 'restantes')::int, 1, 'C: resta 1 sessão');
select is((public.meu_pacote('30000000-0000-4000-8000-0000000000c1') ->> 'total')::int, 5, 'C: pacote de 5');
select is((public.meu_pacote('30000000-0000-4000-8000-0000000000c1') ->> 'vencido')::boolean, false, 'C: pacote dentro da validade');
select throws_ok($$ select public.meu_pacote('30000000-0000-4000-8000-0000000000c2') $$, '42501', null, 'C não vê o pacote de outro cliente');
select is((public.pedir_renovacao_pacote('30000000-0000-4000-8000-0000000000c1') ->> 'avisado')::boolean, true, 'C pede renovação: o profissional é avisado');
select is(public.pedir_renovacao_pacote('30000000-0000-4000-8000-0000000000c1') ->> 'motivo', 'ja_avisou', 'segundo pedido em 7 dias não avisa de novo');
select throws_ok($$ select public.pedir_renovacao_pacote('30000000-0000-4000-8000-0000000000c2') $$, '42501', null, 'C não pede renovação em nome de outro cliente');
reset role; select public._pgtap_eu('c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9'); set local role authenticated;
select is(public.meu_pacote('30000000-0000-4000-8000-0000000000c2'), null, 'X sem pacote: nada a mostrar');
select throws_ok($$ select public.pedir_renovacao_pacote('30000000-0000-4000-8000-0000000000c2') $$, 'P0001', null, 'sem pacote não há o que renovar');
reset role;
select is((select count(*)::int from public.notificacoes where terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1' and tipo = 'renovacao_pacote'), 1, 'o B recebeu um aviso só');
select is((select rota from public.notificacoes where tipo = 'renovacao_pacote'), '/pacientes/30000000-0000-4000-8000-0000000000c1', 'o aviso leva ao cliente');
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'); set local role authenticated;
select ok((public._pgtap_item('acabando', (select id from public.pacotes_sessoes where nome = 'Pacote do PC')) ->> 'pediu_renovacao_em') is not null, 'a lista do B mostra que o PC pediu renovação');
reset role;
update public.pacotes_sessoes set data_fim = current_date - 3 where nome = 'Pacote do PC';
select public._pgtap_eu('c8c8c8c8-c8c8-4c8c-8c8c-c8c8c8c8c8c8'); set local role authenticated;
select is((public.meu_pacote('30000000-0000-4000-8000-0000000000c1') ->> 'vencido')::boolean, true, 'pacote fora da validade aparece como vencido');
reset role;
update public.pacotes_sessoes set data_fim = current_date + 60 where nome = 'Pacote do PC';

-- ══ 10) Valores padrão ══
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'); set local role authenticated;
select throws_ok($$ select public.salvar_precos_atendimento(-1, 10, 1500) $$, '22023', null, 'valor negativo');
select throws_ok($$ select public.salvar_precos_atendimento(200, 0, 1500) $$, '22023', null, 'pacote sem sessões');
select throws_ok($$ select public.salvar_precos_atendimento(200, 10, 0) $$, '22023', null, 'pacote sem valor');
select lives_ok($$ select public.salvar_precos_atendimento(200, 10, 1500) $$, 'B salva os valores padrão');
select is((select valor_sessao from public.precos_atendimento), 200::numeric, 'B lê o próprio valor de sessão');
select is((select pacote_sessoes from public.precos_atendimento), 10, 'e o tamanho do pacote');
reset role; select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'); set local role authenticated;
select is((select count(*)::int from public.precos_atendimento), 0, 'o administrador não lê os valores do B');
reset role; select public._pgtap_eu('c8c8c8c8-c8c8-4c8c-8c8c-c8c8c8c8c8c8'); set local role authenticated;
select is((select count(*)::int from public.precos_atendimento), 0, 'o cliente não lê os valores do profissional');

-- ══ 11) O gatilho do pacote e a cobrança ══
reset role;
update public.agendamentos set status = 'concluido' where id = 'a1000000-0000-4000-8000-000000000012';
select is((select sessoes_utilizadas from public.pacotes_sessoes where nome = 'Pacote do P4'), 8, 'concluir a sessão desconta do pacote (gatilho de sempre)');
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'); set local role authenticated;
select is(public.cobranca_da_sessao('a1000000-0000-4000-8000-000000000012') ->> 'estado', 'pacote', 'a sessão descontada do pacote não pede cobrança');
select is((public.cobranca_da_sessao('a1000000-0000-4000-8000-000000000012') -> 'pacote' ->> 'restantes')::int, 2, 'e o pacote passou a ter 2 a usar');
select is(public._pgtap_n('acabando'), 3, 'agora o P4 também aparece como pacote acabando');

select * from finish();
rollback;
