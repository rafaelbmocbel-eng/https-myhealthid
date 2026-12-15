-- Assistente virtual da equipe: rotina que apaga do registro os pedidos e as propostas com mais de 12 meses.
-- Conferimos: o corte (12 meses e 1 dia some; 11 meses e 29 dias fica), as duas tabelas, as duas clínicas, o que sobra intacto, a consulta
-- já marcada que não some junto com a proposta, a proposta recente que apontava para um pedido apagado, a segunda rodada (nada a apagar)
-- e que ninguém pelo app (anon, authenticated) consegue chamar a função.
begin;
select plan(23);

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'admin.a@teste.invalid'),
  ('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'admin.e@teste.invalid');

insert into public.profiles (user_id, nome, sobrenome) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Ana', 'Admin'),
  ('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'Eva', 'Admin')
  on conflict (user_id) do update set nome = excluded.nome, sobrenome = excluded.sobrenome;

insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende) values
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Clínica 1', true, true),
  ('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'Clínica 2', true, false);

insert into public.pacientes (id, terapeuta_id, nome, sobrenome) values
  ('10000000-0000-4000-8000-0000000000a1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Cliente', 'Marcado');
insert into public.agendamentos (id, terapeuta_id, paciente_id, titulo, data_inicio, data_fim, status) values
  ('a9000000-0000-4000-8000-000000000001', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '10000000-0000-4000-8000-0000000000a1', 'Consulta marcada pelo assistente',
   now() - interval '13 months', now() - interval '13 months' + interval '1 hour', 'confirmado');

-- Pedidos: dois e três de clínicas diferentes passam de 12 meses; um está a 1 dia de completar; um é de agora.
insert into public.clinica_assistente_pedidos (id, clinica_id, user_id, criado_em, mensagem, status) values
  ('90000000-0000-4000-8000-000000000001', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', now() - interval '13 months', 'marca a Maria amanhã', 'respondido'),
  ('90000000-0000-4000-8000-000000000002', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', now() - interval '12 months 1 day', 'quem está livre sexta?', 'erro'),
  ('90000000-0000-4000-8000-000000000003', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', now() - interval '14 months', 'agenda do João', 'respondido'),
  ('90000000-0000-4000-8000-000000000004', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', now() - interval '11 months 29 days', 'horários livres de segunda', 'respondido'),
  ('90000000-0000-4000-8000-000000000005', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', now(), 'marca a Joana na terça', 'iniciado');

-- Propostas: duas passam de 12 meses (uma delas já virou consulta; a outra tem validade no futuro, para provar que o corte é pela data em que
-- foi criada); duas ficam (a segunda aponta para um pedido que será apagado).
insert into public.clinica_assistente_acoes (id, clinica_id, user_id, pedido_id, tipo, parametros, resumo, status, agendamento_id, criada_em, expira_em, decidida_em) values
  ('91000000-0000-4000-8000-000000000001', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '90000000-0000-4000-8000-000000000001', 'marcar',
   '{}', '{"cliente":"Maria"}', 'executada', 'a9000000-0000-4000-8000-000000000001', now() - interval '13 months', now() - interval '13 months' + interval '15 minutes', now() - interval '13 months'),
  ('91000000-0000-4000-8000-000000000002', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', null, 'marcar',
   '{}', '{"cliente":"João"}', 'cancelada', null, now() - interval '12 months 1 day', now() + interval '15 minutes', null),
  ('91000000-0000-4000-8000-000000000003', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '90000000-0000-4000-8000-000000000005', 'marcar',
   '{}', '{"cliente":"Joana"}', 'proposta', null, now(), now() + interval '15 minutes', null),
  ('91000000-0000-4000-8000-000000000004', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '90000000-0000-4000-8000-000000000002', 'marcar',
   '{}', '{"cliente":"Lia"}', 'cancelada', null, now() - interval '11 months 29 days', now() - interval '11 months 29 days' + interval '15 minutes', null);

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- Quem pode chamar
-- ═════════════════════════════════════════════════════════════════════════════════════════════
select ok((select prosecdef from pg_proc where oid = 'public.assistente_apagar_registros_antigos()'::regprocedure), 'a função roda com a permissão do dono, para passar pela RLS');
select ok(not has_function_privilege('anon', 'public.assistente_apagar_registros_antigos()', 'execute'), 'visitante sem login não chama');
select ok(not has_function_privilege('authenticated', 'public.assistente_apagar_registros_antigos()', 'execute'), 'quem está logado no app não chama');
select set_config('request.jwt.claims', json_build_object('sub', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$ select public.assistente_apagar_registros_antigos() $$, '42501', null, 'o administrador da clínica também não consegue apagar o registro');
reset role;
select is((select count(*)::int from public.clinica_assistente_pedidos), 5, 'a tentativa recusada não apagou nenhum pedido');
select is((select count(*)::int from public.clinica_assistente_acoes), 4, 'nem nenhuma proposta');

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- A limpeza
-- ═════════════════════════════════════════════════════════════════════════════════════════════
create temp table _rodada1 as select public.assistente_apagar_registros_antigos() as r;
select is((select r ->> 'pedidos_apagados' from _rodada1), '3', 'apagou os 3 pedidos com mais de 12 meses (das duas clínicas)');
select is((select r ->> 'propostas_apagadas' from _rodada1), '2', 'apagou as 2 propostas com mais de 12 meses');

select is((select count(*)::int from public.clinica_assistente_pedidos), 2, 'sobraram 2 pedidos');
select ok(exists (select 1 from public.clinica_assistente_pedidos where id = '90000000-0000-4000-8000-000000000004'), 'o pedido de 11 meses e 29 dias ficou');
select ok(exists (select 1 from public.clinica_assistente_pedidos where id = '90000000-0000-4000-8000-000000000005'), 'o pedido de agora ficou');
select ok(not exists (select 1 from public.clinica_assistente_pedidos where id in (
  '90000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000002', '90000000-0000-4000-8000-000000000003')), 'os pedidos de 12 meses e 1 dia, 13 e 14 meses sumiram');

select is((select count(*)::int from public.clinica_assistente_acoes), 2, 'sobraram 2 propostas');
select ok(not exists (select 1 from public.clinica_assistente_acoes where id in (
  '91000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000002')), 'as propostas de 12 meses e 1 dia e de 13 meses sumiram');

-- O que fica não muda.
select is((select mensagem from public.clinica_assistente_pedidos where id = '90000000-0000-4000-8000-000000000005'), 'marca a Joana na terça', 'o texto do pedido que ficou continua o mesmo');
select is((select status from public.clinica_assistente_pedidos where id = '90000000-0000-4000-8000-000000000005'), 'iniciado', 'o estado do pedido que ficou continua o mesmo');
select is((select status from public.clinica_assistente_acoes where id = '91000000-0000-4000-8000-000000000003'), 'proposta', 'a proposta de agora continua pendente');
select is((select pedido_id from public.clinica_assistente_acoes where id = '91000000-0000-4000-8000-000000000003'), '90000000-0000-4000-8000-000000000005'::uuid, 'e continua ligada ao pedido dela');
select is((select pedido_id from public.clinica_assistente_acoes where id = '91000000-0000-4000-8000-000000000004'), null::uuid, 'proposta recente de pedido apagado fica, só sem o vínculo com o pedido');

-- A consulta e as clínicas não são tocadas.
select ok(exists (select 1 from public.agendamentos where id = 'a9000000-0000-4000-8000-000000000001'), 'a consulta que a proposta apagada tinha marcado continua na agenda');
select is((select count(*)::int from public.clinicas where id in ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2')), 2, 'as duas clínicas continuam');

-- Segunda rodada: nada novo para apagar.
create temp table _rodada2 as select public.assistente_apagar_registros_antigos() as r;
select is((select r::text from _rodada2), '{"pedidos_apagados": 0, "propostas_apagadas": 0}', 'rodar de novo não apaga nada');
select is((select count(*)::int from public.clinica_assistente_pedidos) + (select count(*)::int from public.clinica_assistente_acoes), 4, 'e o que ficou continua lá');

select * from finish();
rollback;
