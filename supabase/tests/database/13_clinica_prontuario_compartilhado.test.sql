-- Plano Clínica, etapa 3a: o histórico clínico do cliente da clínica é de todos os profissionais da clínica.
--   A = administrador (dono) da clínica 1 e também atende; B = profissional da clínica 1; D = recepção da clínica 1;
--   G = outro profissional da clínica 1 (depois sai da clínica); C = profissional que NÃO é de clínica nenhuma;
--   E = dono da clínica 2; F = profissional da clínica 2; P = cliente de B com acesso ao portal.
-- Conferimos, com RLS valendo: profissional e administrador leem o cadastro e o histórico clínico dos clientes da própria clínica
-- (e só dela); a recepção não lê prontuário; o financeiro, as mensagens e a agenda não abrem junto; nada de escrita muda
-- (cada um só altera o que escreveu); quem sai da clínica deixa de ler; quem atende sozinho não muda em nada.
begin;
select plan(64);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'dono.a@teste.invalid'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'prof.b@teste.invalid'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'solo.c@teste.invalid'),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'recepcao.d@teste.invalid'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'dono.e@teste.invalid'),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'prof.f@teste.invalid'),
  ('99999999-9999-4999-8999-999999999999', 'cliente.p@teste.invalid'),
  ('11111111-1111-4111-8111-111111111111', 'prof.g@teste.invalid'),
  ('88888888-8888-4888-8888-888888888888', 'convidado.h@teste.invalid');

insert into public.clinicas (id, dono_user_id, nome, ativa) values
  ('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Clínica 1', true),
  ('c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'Clínica 2', true);
insert into public.clinica_membros (id, clinica_id, user_id, papel, status) values
  ('a0000000-0000-4000-8000-00000000000a', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'dono', 'ativo'),
  ('b0000000-0000-4000-8000-00000000000b', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'profissional', 'ativo'),
  ('d0000000-0000-4000-8000-00000000000d', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'recepcao', 'ativo'),
  ('90000000-0000-4000-8000-000000000009', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', '11111111-1111-4111-8111-111111111111', 'profissional', 'ativo'),
  ('80000000-0000-4000-8000-000000000008', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', '88888888-8888-4888-8888-888888888888', 'profissional', 'convidado'),
  ('e0000000-0000-4000-8000-00000000000e', 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'dono', 'ativo'),
  ('f0000000-0000-4000-8000-00000000000f', 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'profissional', 'ativo');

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

-- ── Dados (como superusuário; o carimbo da clínica é posto pelos gatilhos) ──
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, user_id, historico_clinico, alergias, lgpd_versao) values
  ('b1000000-0000-4000-8000-0000000000b1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Cliente do B', 'Silva', '99999999-9999-4999-8999-999999999999', '{"cirurgia":"joelho"}', 'dipirona', '1.1'),
  ('a1000000-0000-4000-8000-0000000000a1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Cliente do A', 'Lima', null, null, null, '1.1'),
  ('91000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'Cliente do G', 'Reis', null, null, null, '1.1'),
  ('c1000000-0000-4000-8000-0000000000c1', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Cliente do C', 'Rocha', null, null, null, '1.1'),
  ('f1000000-0000-4000-8000-0000000000f1', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'Cliente do F', 'Dias', null, null, null, '1.1');

-- Histórico clínico: cada profissional escreve nos próprios clientes, e B escreve também no cliente do A (interdisciplinar).
insert into public.notas_prontuario (id, paciente_id, terapeuta_id, titulo, descricao) values
  ('ab000000-0000-4000-8000-0000000000b1', 'b1000000-0000-4000-8000-0000000000b1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Nota do B no cliente do B', 'texto 1'),
  ('ab000000-0000-4000-8000-0000000000a1', 'a1000000-0000-4000-8000-0000000000a1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Nota do A no cliente do A', 'texto 2'),
  ('ab000000-0000-4000-8000-0000000000b2', 'a1000000-0000-4000-8000-0000000000a1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Nota do B no cliente do A', 'texto 3'),
  ('ab000000-0000-4000-8000-0000000000c1', 'c1000000-0000-4000-8000-0000000000c1', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Nota do C', 'texto 4'),
  ('ab000000-0000-4000-8000-0000000000f1', 'f1000000-0000-4000-8000-0000000000f1', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'Nota do F', 'texto 5'),
  ('ab000000-0000-4000-8000-0000000000e1', '91000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'Nota do G', 'texto 6');
insert into public.avaliacoes (id, terapeuta_id, paciente_id) values
  ('ac000000-0000-4000-8000-0000000000b1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b1000000-0000-4000-8000-0000000000b1'),
  ('ac000000-0000-4000-8000-0000000000c1', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'c1000000-0000-4000-8000-0000000000c1'),
  ('ac000000-0000-4000-8000-0000000000f1', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'f1000000-0000-4000-8000-0000000000f1');
insert into public.diagnosticos_paciente (id, paciente_id, terapeuta_id, cid_codigo, cid_descricao) values
  ('ad000000-0000-4000-8000-0000000000b1', 'b1000000-0000-4000-8000-0000000000b1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'M54.5', 'Dor lombar'),
  ('ad000000-0000-4000-8000-0000000000c1', 'c1000000-0000-4000-8000-0000000000c1', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'M25.5', 'Dor articular');
insert into public.daily_logs (id, paciente_id, terapeuta_id) values
  ('ae000000-0000-4000-8000-0000000000b1', 'b1000000-0000-4000-8000-0000000000b1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

-- O que NÃO abre junto com o histórico: financeiro, mensagens e agenda do cliente do B.
insert into public.pagamentos_paciente (id, paciente_id, terapeuta_id, descricao, valor) values
  ('a6000000-0000-4000-8000-0000000000b1', 'b1000000-0000-4000-8000-0000000000b1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Pagamento do cliente do B', 150);
insert into public.pagamentos_paciente (id, paciente_id, terapeuta_id, descricao, valor) values
  ('a6000000-0000-4000-8000-0000000000a1', 'a1000000-0000-4000-8000-0000000000a1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Pagamento do cliente do A', 200);
insert into public.controle_sessoes (id, paciente_id, terapeuta_id, valor_cobrado, status_pagamento) values
  ('a7000000-0000-4000-8000-0000000000b1', 'b1000000-0000-4000-8000-0000000000b1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 120, 'pendente'),
  ('a7000000-0000-4000-8000-0000000000a1', 'a1000000-0000-4000-8000-0000000000a1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 100, 'pendente');
insert into public.chat_mensagens (id, terapeuta_id, paciente_id, mensagem) values
  ('af000000-0000-4000-8000-0000000000b1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b1000000-0000-4000-8000-0000000000b1', 'conversa privada');
insert into public.agendamentos (id, terapeuta_id, paciente_id, titulo, data_inicio, data_fim) values
  ('a2000000-0000-4000-8000-0000000000b1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b1000000-0000-4000-8000-0000000000b1', 'Sessão do B', now() + interval '1 day', now() + interval '1 day 1 hour');

-- ── As tabelas do cliente estão todas classificadas (compartilhada ou restrita): tabela nova obriga a decidir ──
create temp table _classe (tabela text primary key, compartilhada boolean not null);
insert into _classe (tabela, compartilhada)
select t, true from unnest(array[
  'antropometria', 'atestados_medicos', 'avaliacoes', 'avaliacoes_cob_zero', 'avaliacoes_identidade', 'avaliacoes_voz',
  'body_composition', 'checkins_semanais', 'daily_logs', 'destaques_equipe', 'diagnosticos_paciente', 'diretrizes_profissionais',
  'documentos_emitidos', 'escalas_psicologia', 'eventos_clinicos_anatomicos', 'evolucao_paciente', 'exames_importados',
  'exames_presenciais', 'health_metrics', 'historia_vida_paciente', 'meal_logs', 'missao_checkins', 'myid_acoes_checklist',
  'myid_avaliacoes', 'myid_dimension_insights_cache', 'myid_foco_ciclo', 'notas_prontuario', 'nutricao_anamnese',
  'paciente_missoes', 'plano_cliente_chancela', 'plano_ia_treino_feito', 'planos_alimentares', 'planos_ia_cliente',
  'planos_treino', 'prescricoes_paciente', 'progresso_exercicios', 'protocolo_progressao', 'protocolos', 'protocolos_cob_zero',
  'questionarios_clinicos', 'recordatorios_24h', 'relatorios_avaliacao', 'respostas_avaliacao_paciente', 'sinais_vitais',
  'sleep_logs', 'studio_execucoes', 'studio_medidas', 'studio_notas', 'studio_periodizacoes', 'studio_treinos',
  'termos_consentimento', 'testes_funcionais_paciente', 'wearable_alertas', 'water_logs']) t;
insert into _classe (tabela, compartilhada)
select t, false from unnest(array[
  'cassi_financeiro_clientes', 'guias_cassi', 'tiss_guias', 'pacotes_sessoes', 'pagamentos_paciente',
  'pagamentos_paciente_auditoria', 'vendas', 'controle_sessoes', 'wellness_assinaturas', 'recompensas_resgates',
  'agendamentos', 'atencao_dispensadas', 'cartao_pausas', 'cartao_beneficios_entregues', 'clientes_alta', 'agenda_lista_espera', 'links_agenda_paciente', 'links_avaliacao', 'evento_inscricoes',
  'paciente_servicos', 'checkin_pedidos', 'checkin_preferencias', 'clinica_pacientes_lixeira', 'clinica_pedidos_aceite',
  'bonus_lancamentos', 'bonus_trocas', 'bonus_piloto_clientes', 'bonus_convite_codigos', 'agente_disparos', 'mensagens_whatsapp', 'whatsapp_conversas', 'notificacao_envios', 'chat_mensagens',
  'nps_respostas', 'pesquisas_nps', 'xp_eventos', 'paciente_dicas', 'voice_assessment_jobs', 'wearable_sync_log']) t;

select is(
  (select coalesce(string_agg(c.table_name, ', ' order by c.table_name), '') from information_schema.columns c
     join pg_class k on k.relname = c.table_name and k.relnamespace = 'public'::regnamespace and k.relkind = 'r'
    where c.table_schema = 'public' and c.column_name = 'paciente_id' and c.table_name not in (select tabela from _classe)),
  '', 'toda tabela ligada ao cliente por paciente_id está classificada como compartilhada ou restrita (tabela nova obriga a decidir)');
select is((select count(*)::int from _classe where tabela not in (select c.table_name from information_schema.columns c where c.table_schema = 'public' and c.column_name = 'paciente_id')),
  0, 'a classificação não cita tabela que não existe mais');
select is(
  (select coalesce(string_agg(tablename, ', ' order by tablename), '') from pg_policies
    where schemaname = 'public' and policyname = 'Profissionais da clinica leem o historico do cliente'
      and tablename not in (select tabela from _classe where compartilhada)),
  '', 'nenhuma tabela restrita (financeiro, mensagens, agenda) ganhou a leitura da equipe');
select is(
  (select coalesce(string_agg(tabela, ', ' order by tabela), '') from _classe c
    where c.compartilhada and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.tabela
      and p.policyname = 'Profissionais da clinica leem o historico do cliente' and p.cmd = 'SELECT' and p.roles = '{authenticated}')),
  '', 'toda tabela compartilhada tem a política de leitura da equipe, só para logados e só de leitura');
select is((select count(*)::int from pg_policies where schemaname = 'public' and policyname like 'Profissionais da clinica leem%' and cmd <> 'SELECT'), 0, 'a equipe só ganha leitura: nenhuma política de escrita foi criada');

-- ── As funções internas ──
select ok(has_function_privilege('authenticated', 'public.clinica_que_atendo()', 'execute') and not has_function_privilege('anon', 'public.clinica_que_atendo()', 'execute'), 'clinica_que_atendo: logado usa, anônimo não');
select ok(has_function_privilege('authenticated', 'public.ids_clientes_da_minha_clinica()', 'execute') and not has_function_privilege('anon', 'public.ids_clientes_da_minha_clinica()', 'execute'), 'ids_clientes_da_minha_clinica: logado usa, anônimo não');

-- ── B (profissional da clínica 1) ──
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
set local role authenticated;
select is(public.clinica_que_atendo(), 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'::uuid, 'B atende na clínica 1');
select is(public._pgtap_contar('pacientes', 'true'), 3, 'B lê os clientes da clínica 1 (o dele, o do A e o do G), não o do C nem o do F');
select is(public._pgtap_contar('pacientes', $$ id = 'a1000000-0000-4000-8000-0000000000a1' $$), 1, 'B lê o cadastro do cliente do administrador');
select is((select historico_clinico from public.pacientes where id = 'b1000000-0000-4000-8000-0000000000b1'), '{"cirurgia":"joelho"}', 'e vê o histórico clínico escrito no cadastro');
select is(public._pgtap_contar('pacientes', $$ id = 'c1000000-0000-4000-8000-0000000000c1' $$), 0, 'B não lê o cliente de quem atende sozinho');
select is(public._pgtap_contar('pacientes', $$ id = 'f1000000-0000-4000-8000-0000000000f1' $$), 0, 'nem o cliente de outra clínica');
select is(public._pgtap_contar('notas_prontuario', 'true'), 4, 'B lê as notas dos clientes da clínica 1 (a dele, a do A, a que ele escreveu no cliente do A e a do G), não as de fora');
select is(public._pgtap_contar('notas_prontuario', $$ id = 'ab000000-0000-4000-8000-0000000000a1' $$), 1, 'inclusive a nota que o administrador escreveu');
select is(public._pgtap_contar('notas_prontuario', $$ id in ('ab000000-0000-4000-8000-0000000000c1', 'ab000000-0000-4000-8000-0000000000f1') $$), 0, 'mas não as de quem atende sozinho nem as de outra clínica');
select is(public._pgtap_contar('avaliacoes', 'true'), 1, 'B lê as avaliações da clínica (só a dele existe), não as de fora');
select is(public._pgtap_contar('diagnosticos_paciente', 'true'), 1, 'B lê os diagnósticos da clínica, não os de fora');
select is(public._pgtap_contar('daily_logs', 'true'), 1, 'B lê os registros do dia do cliente da clínica');
-- financeiro, mensagens e agenda não abrem junto (B é o autor destes, então o que ele vê é só o que é dele)
select is(public._pgtap_contar('pagamentos_paciente', 'true'), 0, 'o financeiro do cliente segue só do administrador: B não lê os pagamentos da clínica');
select is(public._pgtap_contar('controle_sessoes', 'true'), 1, 'B lê só o atendimento que ele mesmo registrou, não o que o administrador registrou no cliente dele');
select is(public._pgtap_contar('chat_mensagens', 'true'), 1, 'a conversa que B mesmo teve segue dele');
select is(public._pgtap_contar('agendamentos', 'true'), 1, 'e a agenda segue a de cada um');
-- escrita não muda
select is(public._pgtap_afetadas($$ update public.notas_prontuario set descricao = 'ALTERADO' where id = 'ab000000-0000-4000-8000-0000000000a1' $$), 0, 'B não altera a nota que o administrador escreveu');
select is(public._pgtap_afetadas($$ delete from public.notas_prontuario where id = 'ab000000-0000-4000-8000-0000000000a1' $$), 0, 'nem apaga');
select is(public._pgtap_afetadas($$ update public.notas_prontuario set descricao = 'ALTERADO' $$), 2, 'sem filtro, B só altera as duas notas que ele mesmo escreveu');
select is(public._pgtap_afetadas($$ update public.pacientes set nome = 'ALTERADO' where id = 'a1000000-0000-4000-8000-0000000000a1' $$), 0, 'B não edita o cadastro do cliente do administrador');
select is(public._pgtap_afetadas($$ delete from public.pacientes where id = 'a1000000-0000-4000-8000-0000000000a1' $$), 0, 'nem apaga o cliente dele');
select lives_ok($$ insert into public.notas_prontuario (paciente_id, terapeuta_id, titulo, descricao) values ('a1000000-0000-4000-8000-0000000000a1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Mais uma nota do B', 'x') $$, 'B continua escrevendo no cliente da clínica com a própria autoria');
select throws_ok($$ insert into public.notas_prontuario (paciente_id, terapeuta_id, titulo, descricao) values ('a1000000-0000-4000-8000-0000000000a1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Em nome do A', 'x') $$, '42501', null, 'mas não consegue escrever em nome de outro');
reset role;

-- ── A (administrador, também atende) ──
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
set local role authenticated;
select is(public._pgtap_contar('pacientes', 'true'), 3, 'o administrador também lê os clientes de todos os profissionais da clínica');
select is(public._pgtap_contar('notas_prontuario', 'true'), 5, 'e todas as notas dos clientes da clínica (as 4 de antes e a nova do B no cliente do A)');
select is(public._pgtap_contar('diagnosticos_paciente', 'true'), 1, 'lê os diagnósticos da clínica');
select is(public._pgtap_contar('pagamentos_paciente', 'true'), 2, 'e o financeiro da clínica, que já era dele pela etapa anterior');
select is(public._pgtap_contar('chat_mensagens', 'true'), 0, 'mas a conversa do cliente com o B não é lida pelo administrador');
select is(public._pgtap_afetadas($$ update public.notas_prontuario set descricao = 'ALTERADO' where id = 'ab000000-0000-4000-8000-0000000000b1' $$), 0, 'o administrador também não altera o que o profissional escreveu');
reset role;

-- ── D (recepção) não lê prontuário ──
select set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-4ddd-8ddd-dddddddddddd","role":"authenticated"}', true);
set local role authenticated;
select is(public.clinica_que_atendo(), null::uuid, 'a recepção não atende como profissional');
select is(public._pgtap_contar('pacientes', 'true'), 0, 'a recepção não lê a ficha dos clientes');
select is(public._pgtap_contar('notas_prontuario', 'true'), 0, 'nem o prontuário');
select is(public._pgtap_contar('avaliacoes', 'true'), 0, 'nem as avaliações');
reset role;

-- ── H foi convidado e ainda não aceitou: ainda não lê nada ──
select set_config('request.jwt.claims', '{"sub":"88888888-8888-4888-8888-888888888888","role":"authenticated"}', true);
set local role authenticated;
select is(public.clinica_que_atendo(), null::uuid, 'quem só foi convidado (ainda não aceitou) não atende na clínica');
select is(public._pgtap_contar('pacientes', 'true') + public._pgtap_contar('notas_prontuario', 'true'), 0, 'e não lê clientes nem prontuário');
reset role;

-- ── C (atende sozinho) não muda em nada ──
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated"}', true);
set local role authenticated;
select is(public.clinica_que_atendo(), null::uuid, 'quem atende sozinho não tem clínica');
select is(public._pgtap_contar('pacientes', 'true'), 1, 'C lê só o próprio cliente');
select is(public._pgtap_contar('notas_prontuario', 'true'), 1, 'e só a própria nota');
select is(public._pgtap_contar('avaliacoes', 'true'), 1, 'e só a própria avaliação');
reset role;

-- ── F (profissional da clínica 2) e E (dono da clínica 2) só veem a clínica 2 ──
select set_config('request.jwt.claims', '{"sub":"ffffffff-ffff-4fff-8fff-ffffffffffff","role":"authenticated"}', true);
set local role authenticated;
select is(public._pgtap_contar('pacientes', 'true'), 1, 'F, de outra clínica, só lê o cliente da própria clínica');
select is(public._pgtap_contar('notas_prontuario', 'true'), 1, 'e só as notas da própria clínica');
reset role;
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee","role":"authenticated"}', true);
set local role authenticated;
select is(public._pgtap_contar('pacientes', 'true'), 1, 'o dono da clínica 2 só lê os clientes da clínica 2');
select is(public._pgtap_contar('notas_prontuario', 'true'), 1, 'e só as notas da clínica 2');
select is(public._pgtap_contar('avaliacoes', 'true'), 1, 'e só as avaliações da clínica 2');
reset role;

-- ── P (cliente com portal) segue lendo só o que é dele ──
select set_config('request.jwt.claims', '{"sub":"99999999-9999-4999-8999-999999999999","role":"authenticated"}', true);
set local role authenticated;
select is(public._pgtap_contar('pacientes', 'true'), 1, 'o cliente lê só o próprio cadastro');
select is(public._pgtap_contar('notas_prontuario', $$ id = 'ab000000-0000-4000-8000-0000000000a1' $$), 0, 'e não lê as notas dos outros clientes da clínica');
select is(public._pgtap_contar('notas_prontuario', 'true'), 1, 'só as notas do próprio prontuário (regra antiga do portal)');
select is(public._pgtap_contar('daily_logs', 'true'), 1, 'os próprios registros do dia ele continua lendo (regra antiga do portal)');
reset role;

-- ── Anônimo não lê nada ──
set local role anon;
select is(public._pgtap_contar('notas_prontuario', 'true'), 0, 'anônimo não lê o prontuário');
select is(public._pgtap_contar('pacientes', 'true'), 0, 'nem o cadastro dos clientes');
reset role;

-- ── G sai da clínica: deixa de ler; o que escreveu continua na ficha para a equipe ──
update public.clinica_membros set status = 'removido' where id = '90000000-0000-4000-8000-000000000009';
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
set local role authenticated;
select is(public.clinica_que_atendo(), null::uuid, 'quem saiu da clínica não atende mais nela');
select is(public._pgtap_contar('pacientes', $$ id = 'b1000000-0000-4000-8000-0000000000b1' $$), 0, 'G não lê mais os clientes dos colegas');
select is(public._pgtap_contar('notas_prontuario', $$ id = 'ab000000-0000-4000-8000-0000000000b1' $$), 0, 'nem o prontuário deles');
select is(public._pgtap_contar('notas_prontuario', 'true'), 1, 'continua lendo o que ele mesmo escreveu');
reset role;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
set local role authenticated;
select is(public._pgtap_contar('notas_prontuario', $$ id = 'ab000000-0000-4000-8000-0000000000e1' $$), 1, 'a equipe segue lendo a nota que G escreveu no cliente da clínica');
reset role;

-- ── Clínica desativada: ninguém lê pelo vínculo ──
update public.clinicas set ativa = false where id = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
set local role authenticated;
select is(public.clinica_que_atendo(), null::uuid, 'clínica desativada: o vínculo deixa de valer');
select is(public._pgtap_contar('notas_prontuario', 'true'), 3, 'B volta a ler só as notas que ele mesmo escreveu');
reset role;

select * from finish();
rollback;
