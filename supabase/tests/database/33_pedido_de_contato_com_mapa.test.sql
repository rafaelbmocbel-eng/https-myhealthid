-- Pedido de contato com o mapa do cliente: só o cliente grava e retira o resumo, o banco confere formato e versão do
-- consentimento, carimba a data, e o pedido recusado apaga o resumo.
--   C = cliente; D = profissional que recebe o resumo; B = outro profissional; F = profissional que recusa.
begin;
select plan(20);

create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;

insert into auth.users (id, email) values
  ('c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9', 'cliente.c@teste.invalid'),
  ('d9d9d9d9-d9d9-4d9d-8d9d-d9d9d9d9d9d9', 'prof.d@teste.invalid'),
  ('b9b9b9b9-b9b9-4b9b-8b9b-b9b9b9b9b9b9', 'prof.b@teste.invalid'),
  ('f9f9f9f9-f9f9-4f9f-8f9f-f9f9f9f9f9f9', 'prof.f@teste.invalid');

select public._pgtap_eu('c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9');
set local role authenticated;

-- Pedido sem compartilhar nada continua funcionando como antes.
select lives_ok($$ insert into public.solicitacoes_conexao (paciente_user_id, terapeuta_id, mensagem) values ('c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9', 'b9b9b9b9-b9b9-4b9b-8b9b-b9b9b9b9b9b9', 'oi') $$, 'pedido sem compartilhar grava');

-- Pedido com resumo e consentimento 1.0; o app tenta mandar uma data antiga, o banco carimba a dele.
select lives_ok($$ insert into public.solicitacoes_conexao (paciente_user_id, terapeuta_id, mapa_compartilhado, mapa_consentimento_versao, mapa_consentimento_em)
  values ('c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9', 'd9d9d9d9-d9d9-4d9d-8d9d-d9d9d9d9d9d9',
          '{"gerado_em":"2026-12-21T10:00:00Z","eixos":[{"id":"corpo","titulo":"Corpo","nivel":"amarelo","rotuloNivel":"Atenção","atencao":["Dor"]}],"metas":[{"nome":"subir escada","nota":4}]}'::jsonb,
          '1.0', '2000-01-01') $$, 'pedido com resumo e consentimento 1.0 grava');

-- Versão errada, chave que não é do resumo, resumo vazio e resumo grande demais são recusados.
select throws_ok($$ insert into public.solicitacoes_conexao (paciente_user_id, terapeuta_id, mapa_compartilhado, mapa_consentimento_versao)
  values ('c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '{"metas":[]}'::jsonb, '0.9') $$, '23514', null, 'versão de consentimento errada é recusada');
select throws_ok($$ insert into public.solicitacoes_conexao (paciente_user_id, terapeuta_id, mapa_compartilhado, mapa_consentimento_versao)
  values ('c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9', 'a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2', '{"metas":[],"historico_clinico":{"x":1}}'::jsonb, '1.0') $$, '23514', null, 'o histórico clínico não pode ir no resumo');
select throws_ok($$ insert into public.solicitacoes_conexao (paciente_user_id, terapeuta_id, mapa_compartilhado, mapa_consentimento_versao)
  values ('c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9', 'a3a3a3a3-a3a3-4a3a-8a3a-a3a3a3a3a3a3', '{"gerado_em":"2026-12-21T10:00:00Z"}'::jsonb, '1.0') $$, '23514', null, 'resumo sem nenhuma parte é recusado');
select throws_ok($$ insert into public.solicitacoes_conexao (paciente_user_id, terapeuta_id, mapa_compartilhado, mapa_consentimento_versao)
  values ('c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9', 'a4a4a4a4-a4a4-4a4a-8a4a-a4a4a4a4a4a4', jsonb_build_object('metas', jsonb_build_array(jsonb_build_object('nome', repeat('x', 9000)))), '1.0') $$, '23514', null, 'resumo grande demais é recusado');

reset role;
select ok((select mapa_consentimento_em > now() - interval '1 minute' from public.solicitacoes_conexao where terapeuta_id = 'd9d9d9d9-d9d9-4d9d-8d9d-d9d9d9d9d9d9'), 'o banco carimba a data do consentimento');
select is((select mapa_consentimento_versao from public.solicitacoes_conexao where terapeuta_id = 'b9b9b9b9-b9b9-4b9b-8b9b-b9b9b9b9b9b9'), null, 'pedido sem resumo não guarda versão de consentimento');

-- O profissional que recebeu lê o resumo; outro profissional não.
select public._pgtap_eu('d9d9d9d9-d9d9-4d9d-8d9d-d9d9d9d9d9d9');
set local role authenticated;
select is((select count(*)::int from public.solicitacoes_conexao where mapa_compartilhado is not null), 1, 'o profissional destinatário lê o resumo');
select throws_ok($$ update public.solicitacoes_conexao set mapa_compartilhado = '{"metas":[{"nome":"outra","nota":1}]}'::jsonb where terapeuta_id = 'd9d9d9d9-d9d9-4d9d-8d9d-d9d9d9d9d9d9' $$, '42501', null, 'o profissional não altera o resumo');
select lives_ok($$ update public.solicitacoes_conexao set status = 'aceita' where terapeuta_id = 'd9d9d9d9-d9d9-4d9d-8d9d-d9d9d9d9d9d9' $$, 'o profissional responde ao pedido');
select is((select count(*)::int from public.solicitacoes_conexao where mapa_compartilhado is not null), 1, 'aceitar não apaga o resumo');

reset role;
select public._pgtap_eu('b9b9b9b9-b9b9-4b9b-8b9b-b9b9b9b9b9b9');
set local role authenticated;
select is((select count(*)::int from public.solicitacoes_conexao where mapa_compartilhado is not null), 0, 'outro profissional não vê o resumo');

-- O cliente retira o compartilhamento: o resumo some, a prova do consentimento fica.
reset role;
select public._pgtap_eu('c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9');
set local role authenticated;
select lives_ok($$ update public.solicitacoes_conexao set mapa_compartilhado = null where terapeuta_id = 'd9d9d9d9-d9d9-4d9d-8d9d-d9d9d9d9d9d9' $$, 'o cliente retira o compartilhamento');
reset role;
select ok((select mapa_compartilhado is null and mapa_encerrado_em is not null and mapa_consentimento_versao = '1.0' and mapa_consentimento_em is not null
             from public.solicitacoes_conexao where terapeuta_id = 'd9d9d9d9-d9d9-4d9d-8d9d-d9d9d9d9d9d9'), 'ao retirar, o resumo some e versão e data do consentimento ficam');

-- Pedido recusado apaga o resumo; o cliente pode reenviar depois.
select public._pgtap_eu('c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9');
set local role authenticated;
select lives_ok($$ insert into public.solicitacoes_conexao (paciente_user_id, terapeuta_id, mapa_compartilhado, mapa_consentimento_versao)
  values ('c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9', 'f9f9f9f9-f9f9-4f9f-8f9f-f9f9f9f9f9f9', '{"metas":[{"nome":"correr","nota":3}]}'::jsonb, '1.0') $$, 'cliente envia resumo ao profissional F');
reset role;
select public._pgtap_eu('f9f9f9f9-f9f9-4f9f-8f9f-f9f9f9f9f9f9');
set local role authenticated;
select lives_ok($$ update public.solicitacoes_conexao set status = 'recusada' where terapeuta_id = 'f9f9f9f9-f9f9-4f9f-8f9f-f9f9f9f9f9f9' $$, 'o profissional recusa o pedido');
reset role;
select ok((select mapa_compartilhado is null and mapa_encerrado_em is not null from public.solicitacoes_conexao where terapeuta_id = 'f9f9f9f9-f9f9-4f9f-8f9f-f9f9f9f9f9f9'), 'pedido recusado apaga o resumo');

select public._pgtap_eu('c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9');
set local role authenticated;
select lives_ok($$ update public.solicitacoes_conexao set status = 'pendente', mapa_compartilhado = '{"metas":[{"nome":"correr","nota":3}]}'::jsonb, mapa_consentimento_versao = '1.0'
  where terapeuta_id = 'f9f9f9f9-f9f9-4f9f-8f9f-f9f9f9f9f9f9' $$, 'o cliente reenvia o pedido compartilhando de novo');
reset role;
select ok((select mapa_compartilhado is not null and mapa_encerrado_em is null from public.solicitacoes_conexao where terapeuta_id = 'f9f9f9f9-f9f9-4f9f-8f9f-f9f9f9f9f9f9'), 'ao compartilhar de novo, o encerramento é limpo');

select * from finish();
rollback;
