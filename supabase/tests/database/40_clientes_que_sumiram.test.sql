-- "Clientes que sumiram" (app do profissional): lista, Alta e Chamar de volta.
--   A e B = profissionais. a1..a13 = clientes do A (cada um com uma situação). b1 = cliente do B. C = cliente com conta no portal.
--   O "hoje" do cartão fica fixo em 15/12/2026 só para a sequência perdida; o resto usa o relógio real (dias atrás).
begin;
select plan(62);

create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;
create function public._pgtap_item(id uuid) returns jsonb language sql as $$
  select e from jsonb_array_elements(public.clientes_sumidos() -> 'sumidos') e where e ->> 'paciente_id' = id::text $$;

create or replace function public._cartao_hoje() returns date language sql stable as $$ select date '2026-12-15' $$;

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'prof.a@teste.invalid'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'prof.b@teste.invalid'),
  ('c8c8c8c8-c8c8-4c8c-8c8c-c8c8c8c8c8c8', 'cliente.c@teste.invalid');

insert into public.pacientes (id, terapeuta_id, nome, telefone, ativo, vinculo_encerrado_em, user_id) values
  ('20000000-0000-4000-8000-000000000001', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'A1 sumiu 45 dias com pacote', '11999990001', true, null, null),
  ('20000000-0000-4000-8000-000000000002', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'A2 sumiu 100 dias sem telefone', null, true, null, null),
  ('20000000-0000-4000-8000-000000000003', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'A3 veio há 10 dias', '11999990003', true, null, null),
  ('20000000-0000-4000-8000-000000000004', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'A4 tem sessão marcada', '11999990004', true, null, null),
  ('20000000-0000-4000-8000-000000000005', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'A5 nunca teve sessão', '11999990005', true, null, null),
  ('20000000-0000-4000-8000-000000000006', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'A6 inativo', '11999990006', false, null, null),
  ('20000000-0000-4000-8000-000000000007', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'A7 vínculo encerrado', '11999990007', true, now(), null),
  ('20000000-0000-4000-8000-000000000008', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'A8 sessão só no controle', '11999990008', true, null, null),
  ('20000000-0000-4000-8000-000000000009', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'A9 para dar alta', '11999990009', true, null, null),
  ('20000000-0000-4000-8000-000000000010', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'A10 já foi chamado', '11999990010', true, null, null),
  ('20000000-0000-4000-8000-000000000011', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'A11 perdeu a sequência', '11999990011', true, null, null),
  ('20000000-0000-4000-8000-000000000012', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'A12 chamado há 31 dias', '11999990012', true, null, null),
  ('20000000-0000-4000-8000-000000000013', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'A13 envio com erro', '11999990013', true, null, null),
  ('20000000-0000-4000-8000-000000000014', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'A14 sessão há 30 dias', '11999990014', true, null, null),
  ('20000000-0000-4000-8000-000000000015', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'A15 sessão há 31 dias', '11999990015', true, null, null),
  ('20000000-0000-4000-8000-0000000000b1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'B1 do outro profissional', '11999990099', true, null, null),
  ('20000000-0000-4000-8000-0000000000c1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'C com conta', '11999990098', true, null, 'c8c8c8c8-c8c8-4c8c-8c8c-c8c8c8c8c8c8');

-- Sessões feitas (agendamento concluído), em dias atrás.
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
select p, t, now() - dias * interval '1 day', now() - dias * interval '1 day' + interval '1 hour', st
  from (values
    ('20000000-0000-4000-8000-000000000001'::uuid, 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'::uuid, 45, 'concluido'),
    ('20000000-0000-4000-8000-000000000002', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 100, 'concluido'),
    ('20000000-0000-4000-8000-000000000003', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 10, 'concluido'),
    ('20000000-0000-4000-8000-000000000004', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 40, 'concluido'),
    ('20000000-0000-4000-8000-000000000006', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 60, 'concluido'),
    ('20000000-0000-4000-8000-000000000007', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 60, 'concluido'),
    ('20000000-0000-4000-8000-000000000009', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 70, 'confirmado'),
    ('20000000-0000-4000-8000-000000000010', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 35, 'concluido'),
    ('20000000-0000-4000-8000-000000000012', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 70, 'concluido'),
    ('20000000-0000-4000-8000-000000000013', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 70, 'concluido'),
    ('20000000-0000-4000-8000-000000000014', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 30, 'concluido'),
    ('20000000-0000-4000-8000-000000000015', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 31, 'concluido'),
    ('20000000-0000-4000-8000-0000000000b1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 50, 'concluido'),
    ('20000000-0000-4000-8000-0000000000c1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 80, 'concluido')
  ) v (p, t, dias, st);
-- A5 nunca fez sessão: só uma que faltou. A4 tem sessão marcada daqui a 5 dias.
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status) values
  ('20000000-0000-4000-8000-000000000005', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', now() - interval '90 days', now() - interval '90 days' + interval '1 hour', 'faltou'),
  ('20000000-0000-4000-8000-000000000004', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', now() + interval '5 days', now() + interval '5 days 1 hour', 'confirmado');
-- A8 só tem sessão no controle de sessões.
insert into public.controle_sessoes (paciente_id, terapeuta_id, data_sessao, status) values
  ('20000000-0000-4000-8000-000000000008', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', now() - interval '50 days', 'realizada');
-- A11: agosto, setembro e outubro completos (6 sessões em cada), novembro vazio: a sequência de 3 meses acabou.
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
select '20000000-0000-4000-8000-000000000011'::uuid, 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'::uuid, d::timestamptz + interval '14 hours', d::timestamptz + interval '15 hours', 'concluido'
  from unnest(array['2026-08-01', '2026-08-02', '2026-08-03', '2026-08-04', '2026-08-05', '2026-08-06',
                    '2026-09-01', '2026-09-02', '2026-09-03', '2026-09-04', '2026-09-05', '2026-09-06',
                    '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05', '2026-10-06']::date[]) d;

-- Pacotes: A1 tem 4 sessões a usar (e um pacote antigo já encerrado, que não conta); A8 só tem pacote esgotado.
insert into public.pacotes_sessoes (paciente_id, terapeuta_id, total_sessoes, sessoes_utilizadas, valor_total, status) values
  ('20000000-0000-4000-8000-000000000001', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 10, 6, 100, 'ativo'),
  ('20000000-0000-4000-8000-000000000001', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 10, 2, 100, 'concluido'),
  ('20000000-0000-4000-8000-000000000008', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 4, 4, 100, 'ativo');

-- Mensagens de retorno já enviadas: A10 há 10 dias (vale a trava), A12 há 31 dias (já passou), A13 teve erro (não conta).
insert into public.agente_disparos (terapeuta_id, paciente_id, gatilho, conteudo, status, created_at) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '20000000-0000-4000-8000-000000000010', 'reengajamento', 'oi', 'enviado', now() - interval '10 days'),
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '20000000-0000-4000-8000-000000000012', 'broadcast', 'oi', 'enviado', now() - interval '31 days'),
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '20000000-0000-4000-8000-000000000013', 'broadcast', 'oi', 'erro', now() - interval '2 days');

-- ══ 1) Estrutura e permissões ══
select ok((select relrowsecurity from pg_class where oid = 'public.clientes_alta'::regclass), 'a tabela das altas tem RLS ligada');
select ok(not has_table_privilege('anon', 'public.clientes_alta', 'select')
      and has_table_privilege('authenticated', 'public.clientes_alta', 'select')
      and not has_table_privilege('authenticated', 'public.clientes_alta', 'insert')
      and not has_table_privilege('authenticated', 'public.clientes_alta', 'update')
      and not has_table_privilege('authenticated', 'public.clientes_alta', 'delete'),
  'quem entrou só lê as próprias altas; grava só pelas funções');
select ok(has_function_privilege('authenticated', 'public.clientes_sumidos()', 'execute')
      and has_function_privilege('authenticated', 'public.dar_alta_cliente(uuid)', 'execute')
      and has_function_privilege('authenticated', 'public.desfazer_alta_cliente(uuid)', 'execute')
      and has_function_privilege('authenticated', 'public.chamar_clientes_de_volta(uuid[], text)', 'execute'),
  'quem entrou chama as quatro funções');
select ok(not has_function_privilege('anon', 'public.clientes_sumidos()', 'execute')
      and not has_function_privilege('anon', 'public.dar_alta_cliente(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.desfazer_alta_cliente(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.chamar_clientes_de_volta(uuid[], text)', 'execute'),
  'visitante sem login não chama nenhuma');
select ok(not has_function_privilege('authenticated', 'public._clientes_sumidos_lista(uuid, boolean)', 'execute')
      and not has_function_privilege('authenticated', 'public._cartao_sequencia_perdida(uuid)', 'execute'),
  'as funções de dentro não são abertas a ninguém de fora');

-- ══ 2) A lista do profissional A ══
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select is((select jsonb_array_length(public.clientes_sumidos() -> 'sumidos')), 9,
  'entram 9 clientes (A1, A2, A8, A9, A10, A11, A12, A13, A15); ficam de fora quem está em dia, com sessão marcada, inativo, sem vínculo ou sem sessão feita');
select is((select (public.clientes_sumidos() ->> 'em_dia')::int), 2, 'em dia (sessão nos últimos 30 dias): o A3 e o A14, que veio exatamente há 30 dias');
select ok(public._pgtap_item('20000000-0000-4000-8000-000000000014') is null, 'A14 (30 dias) ainda não entra: sumiu é mais de 30 dias');
select is((public._pgtap_item('20000000-0000-4000-8000-000000000015') ->> 'dias')::int, 31, 'A15 (31 dias) já entra');
select ok(public._pgtap_item('20000000-0000-4000-8000-000000000001') is not null, 'A1 está na lista');
select is((public._pgtap_item('20000000-0000-4000-8000-000000000001') ->> 'dias')::int, 45, 'A1: 45 dias sem sessão');
select is((public._pgtap_item('20000000-0000-4000-8000-000000000001') ->> 'pacote_restante')::int, 4, 'A1: 4 sessões do pacote ativo a usar (pacote encerrado não conta)');
select is((public._pgtap_item('20000000-0000-4000-8000-000000000001') ->> 'pode_chamar')::boolean, true, 'A1 pode ser chamado');
select is((public._pgtap_item('20000000-0000-4000-8000-000000000001') ->> 'ultimo_contato_em'), null, 'A1 nunca recebeu mensagem de retorno');
select is((public._pgtap_item('20000000-0000-4000-8000-000000000002') ->> 'dias')::int, 100, 'A2: 100 dias');
select is((public._pgtap_item('20000000-0000-4000-8000-000000000002') ->> 'tem_telefone')::boolean, false, 'A2 não tem telefone');
select is((public._pgtap_item('20000000-0000-4000-8000-000000000002') ->> 'pode_chamar')::boolean, false, 'sem telefone, não dá para chamar');
select ok(public._pgtap_item('20000000-0000-4000-8000-000000000003') is null, 'A3 (veio há 10 dias) não entra');
select ok(public._pgtap_item('20000000-0000-4000-8000-000000000004') is null, 'A4 (tem sessão marcada) não entra');
select ok(public._pgtap_item('20000000-0000-4000-8000-000000000005') is null, 'A5 (nunca fez sessão) não entra');
select ok(public._pgtap_item('20000000-0000-4000-8000-000000000006') is null, 'A6 (inativo) não entra');
select ok(public._pgtap_item('20000000-0000-4000-8000-000000000007') is null, 'A7 (vínculo encerrado) não entra');
select is((public._pgtap_item('20000000-0000-4000-8000-000000000008') ->> 'dias')::int, 50, 'A8: sessão só no controle de sessões também vale (50 dias)');
select is((public._pgtap_item('20000000-0000-4000-8000-000000000008') ->> 'pacote_restante'), null, 'A8: pacote esgotado não mostra sessões a usar');
select is((public._pgtap_item('20000000-0000-4000-8000-000000000009') ->> 'dias')::int, 70, 'A9: sessão confirmada que já passou vale como feita (70 dias)');
select is((public._pgtap_item('20000000-0000-4000-8000-000000000010') ->> 'pode_chamar')::boolean, false, 'A10 foi chamado há 10 dias: trava de 30 dias');
select ok((public._pgtap_item('20000000-0000-4000-8000-000000000010') ->> 'ultimo_contato_em') is not null, 'A10 mostra a data do último contato');
select is((public._pgtap_item('20000000-0000-4000-8000-000000000011') ->> 'sequencia_perdida')::int, 3, 'A11: sequência de 3 meses perdida');
select is((public._pgtap_item('20000000-0000-4000-8000-000000000001') ->> 'sequencia_perdida'), null, 'A1 não tem sequência perdida');
select is((public._pgtap_item('20000000-0000-4000-8000-000000000012') ->> 'pode_chamar')::boolean, true, 'A12 foi chamado há 31 dias: pode de novo');
select is((public._pgtap_item('20000000-0000-4000-8000-000000000013') ->> 'pode_chamar')::boolean, true, 'envio com erro não conta como contato');
select ok(public._pgtap_item('20000000-0000-4000-8000-0000000000b1') is null, 'cliente do outro profissional não aparece');
select is((select (e ->> 'dias')::int from jsonb_array_elements(public.clientes_sumidos() -> 'sumidos') with ordinality t(e, n) where n = 1), 31,
  'a lista vem dos mais recentes (31 dias) para os mais antigos');

-- ══ 3) Alta e desfazer ══
select lives_ok($$ select public.dar_alta_cliente('20000000-0000-4000-8000-000000000009') $$, 'A dá alta ao A9');
select ok(public._pgtap_item('20000000-0000-4000-8000-000000000009') is null, 'depois da alta, o A9 sai da lista');
select is((select count(*)::int from public.clientes_alta), 1, 'A vê a própria alta');
select is((select ativo from public.pacientes where id = '20000000-0000-4000-8000-000000000009'), true, 'a alta não desativa o cadastro do cliente');
select lives_ok($$ select public.desfazer_alta_cliente('20000000-0000-4000-8000-000000000009') $$, 'A desfaz a alta');
select ok(public._pgtap_item('20000000-0000-4000-8000-000000000009') is not null, 'o A9 volta para a lista');
select throws_ok($$ select public.dar_alta_cliente('20000000-0000-4000-8000-0000000000b1') $$, '42501', null, 'A não dá alta a cliente do B');
select throws_ok($$ select public.desfazer_alta_cliente('20000000-0000-4000-8000-0000000000b1') $$, '42501', null, 'nem desfaz alta de cliente do B');
select throws_ok($$ insert into public.clientes_alta (paciente_id) values ('20000000-0000-4000-8000-000000000001') $$, '42501', null, 'insert direto na tabela das altas é recusado');

-- ══ 4) Chamar de volta ══
select is((public.chamar_clientes_de_volta(
    array['20000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003',
          '20000000-0000-4000-8000-000000000010', '20000000-0000-4000-8000-0000000000b1']::uuid[],
    '  Oi, {nome}! Faz um tempo que não nos vemos. Como você está?  ') ->> 'total')::int, 1,
  'de 5 pedidos, só o A1 pode receber (A2 sem telefone, A3 em dia, A10 já chamado, B1 de outro profissional)');
select is((select count(*)::int from public.agente_broadcasts where filtro ->> 'origem' = 'clientes_sumidos'), 1, 'uma campanha foi criada');
select is((select paciente_ids from public.agente_broadcasts where filtro ->> 'origem' = 'clientes_sumidos'),
  array['20000000-0000-4000-8000-000000000001']::uuid[], 'a campanha leva só o A1');
select is((select intencao from public.agente_broadcasts where filtro ->> 'origem' = 'clientes_sumidos'),
  'Oi, {nome}! Faz um tempo que não nos vemos. Como você está?', 'o texto fica sem os espaços das pontas');
select is((select filtro ->> 'personalizar_ia' from public.agente_broadcasts where filtro ->> 'origem' = 'clientes_sumidos'), 'false', 'texto fixo: a IA não reescreve');
select is((select status from public.agente_broadcasts where filtro ->> 'origem' = 'clientes_sumidos'), 'agendado', 'a campanha nasce aguardando o disparo');
select is((select terapeuta_id from public.agente_broadcasts where filtro ->> 'origem' = 'clientes_sumidos'), 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'::uuid, 'a campanha é do A');
select is((select jsonb_array_length(public.chamar_clientes_de_volta(array['20000000-0000-4000-8000-000000000001']::uuid[], 'Oi, {nome}!') -> 'recusados')), 1,
  'chamar o A1 de novo logo em seguida é recusado (já há campanha em andamento)');
select is((public.chamar_clientes_de_volta(array['20000000-0000-4000-8000-000000000001']::uuid[], 'Oi, {nome}!') ->> 'campanha_id'), null, 'e nenhuma campanha nova é criada');
select throws_ok($$ select public.chamar_clientes_de_volta(array['20000000-0000-4000-8000-000000000012']::uuid[], '') $$, '23514', null, 'texto vazio é recusado');
select throws_ok($$ select public.chamar_clientes_de_volta(array['20000000-0000-4000-8000-000000000012']::uuid[], 'Oi, {cidade}!') $$, '23514', null, 'só a variável {nome} vale');
select throws_ok($$ select public.chamar_clientes_de_volta(array['20000000-0000-4000-8000-000000000012']::uuid[], repeat('a', 1001)) $$, '23514', null, 'texto acima de 1000 caracteres é recusado');
select throws_ok($$ select public.chamar_clientes_de_volta('{}'::uuid[], 'Oi, {nome}!') $$, '23514', null, 'sem nenhum cliente escolhido é recusado');
select throws_ok($$ select public.chamar_clientes_de_volta(array(select gen_random_uuid() from generate_series(1, 51)), 'Oi, {nome}!') $$, '23514', null, 'mais de 50 de uma vez é recusado');
select is((public.chamar_clientes_de_volta(array['20000000-0000-4000-8000-000000000012']::uuid[], 'Oi, { nome }!') ->> 'total')::int, 1, 'A12 (chamado há 31 dias) pode ser chamado, e { nome } com espaços vale');

-- ══ 5) O profissional B e o cliente com conta ══
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
select is((select jsonb_array_length(public.clientes_sumidos() -> 'sumidos')), 2, 'B vê só os 2 clientes dele que sumiram (B1 e C), nenhum do A');
select is((select count(*)::int from public.clientes_alta), 0, 'B não vê as altas do A');
select is((select count(*)::int from public.agente_broadcasts where filtro ->> 'origem' = 'clientes_sumidos'), 0, 'B não vê as campanhas do A');
select is((public.chamar_clientes_de_volta(array['20000000-0000-4000-8000-000000000001']::uuid[], 'Oi, {nome}!') ->> 'total')::int, 0, 'B não chama cliente do A');

select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$ select public.clientes_sumidos() $$, '42501', null, 'visitante sem login não vê a lista');
reset role;

select * from finish();
rollback;
