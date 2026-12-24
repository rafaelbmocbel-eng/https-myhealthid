-- Cartão de cuidado visto pela equipe: perfil do cliente, página "Cartões dos clientes" e benefício entregue.
--   Clínica 1: A = administrador (atende), B e D = profissionais, R = recepção.  Clínica 2: E = administrador, F = profissional.
--   S = profissional que atende sozinho.  "Hoje" fica fixo em 23/12/2026 (o teste troca _cartao_hoje dentro da transação).
--   K1 (B): setembro a novembro completos, dezembro 4/6 (prata, pacote em dia, tem conta no portal).
--   K2 (B): só novembro completo, dezembro vazio (pode perder a sequência, pacote acabando).
--   K3 (B): sem sequência, 2 carimbos em dezembro (pacote vencido).
--   K4 (B): março a dezembro completos (platina, convênio).  K5 (B): cartão em pausa desde 01/12.
--   K6 (A), K8 (D), K9 (F), K10 (S): um cliente de cada um.  K11 vínculo encerrado, K12 com alta, K13 inativo (fora de qualquer lista).
--   K14 (B): sem pacote e com uma sessão sem cobrança.  K15 (B): ainda no termo antigo (não é da clínica).
begin;
select plan(152);

create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;
create function public._pgtap_item(escopo text, quem uuid) returns jsonb language sql as $$
  select e from jsonb_array_elements(public.cartoes_dos_clientes(escopo) -> 'itens') e where e ->> 'paciente_id' = quem::text $$;
create function public._pgtap_n(escopo text) returns int language sql as $$
  select jsonb_array_length(public.cartoes_dos_clientes(escopo) -> 'itens') $$;
create function public._pgtap_ben(quem uuid, chave text) returns jsonb language sql as $$
  select b from jsonb_array_elements(public.cartao_cuidado_da_equipe(quem) -> 'beneficios') b where b ->> 'chave' = chave $$;

create or replace function public._cartao_hoje() returns date language sql stable as $$ select date '2026-12-23' $$;
create or replace function public._cobranca_desde() returns timestamptz language sql stable as $$ select now() - interval '40 days' $$;

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'admin.a@teste.invalid'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'prof.b@teste.invalid'),
  ('d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1', 'prof.d@teste.invalid'),
  ('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao.r@teste.invalid'),
  ('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'admin.e@teste.invalid'),
  ('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'prof.f@teste.invalid'),
  ('55555555-5555-4555-8555-555555555555', 'solo.s@teste.invalid'),
  ('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'cliente.k1@teste.invalid');
insert into public.profiles (user_id, email, nome, sobrenome) values
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'prof.b@teste.invalid', 'Rodrigo', 'Alves')
on conflict (user_id) do update set nome = excluded.nome, sobrenome = excluded.sobrenome;

insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende) values
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Clínica 1', true, true),
  ('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'Clínica 2', true, true);
insert into public.clinica_membros (clinica_id, user_id, papel, status) values
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'dono', 'ativo'),
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'profissional', 'ativo'),
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1', 'profissional', 'ativo'),
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao', 'ativo'),
  ('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'dono', 'ativo'),
  ('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'profissional', 'ativo');

insert into public.pacientes (id, terapeuta_id, nome, sobrenome, lgpd_versao, user_id) values
  ('40000000-0000-4000-8000-000000000001', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente 01', 'Prata', '1.1', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'),
  ('40000000-0000-4000-8000-000000000002', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente 02', 'Em risco', '1.1', null),
  ('40000000-0000-4000-8000-000000000003', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente 03', 'Começando', '1.1', null),
  ('40000000-0000-4000-8000-000000000004', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente 04', 'Platina', '1.1', null),
  ('40000000-0000-4000-8000-000000000005', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente 05', 'Em pausa', '1.1', null),
  ('40000000-0000-4000-8000-000000000006', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Cliente 06', 'Do administrador', '1.1', null),
  ('40000000-0000-4000-8000-000000000008', 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1', 'Cliente 08', 'Do colega', '1.1', null),
  ('40000000-0000-4000-8000-000000000009', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'Cliente 09', 'Da outra clínica', '1.1', null),
  ('40000000-0000-4000-8000-00000000000a', '55555555-5555-4555-8555-555555555555', 'Cliente 10', 'Do solo', '1.1', null),
  ('40000000-0000-4000-8000-00000000000b', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente 11', 'Vínculo encerrado', '1.1', null),
  ('40000000-0000-4000-8000-00000000000c', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente 12', 'Com alta', '1.1', null),
  ('40000000-0000-4000-8000-00000000000d', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente 13', 'Inativo', '1.1', null),
  ('40000000-0000-4000-8000-00000000000e', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente 14', 'Sem pacote', '1.1', null),
  ('40000000-0000-4000-8000-00000000000f', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente 15', 'Termo antigo', null, null);
update public.pacientes set vinculo_encerrado_em = now() where id = '40000000-0000-4000-8000-00000000000b';
update public.pacientes set ativo = false where id = '40000000-0000-4000-8000-00000000000d';
insert into public.clientes_alta (paciente_id, profissional_id) values
  ('40000000-0000-4000-8000-00000000000c', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');

-- Carimbos: seis sessões concluídas por mês completo (dias 1 a 6).
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
select '40000000-0000-4000-8000-000000000001', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', m + d * interval '1 day' + interval '17 hours', m + d * interval '1 day' + interval '18 hours', 'concluido'
  from generate_series('2026-09-01'::date, '2026-11-01'::date, interval '1 month') m, generate_series(0, 5) d;
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
select '40000000-0000-4000-8000-000000000001', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', d::timestamptz + interval '17 hours', d::timestamptz + interval '18 hours', 'concluido'
  from unnest(array['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22']::date[]) d;
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
select '40000000-0000-4000-8000-000000000002', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', d::timestamptz + interval '17 hours', d::timestamptz + interval '18 hours', 'concluido'
  from generate_series('2026-11-01'::date, '2026-11-06'::date, interval '1 day') d;
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
select '40000000-0000-4000-8000-000000000003', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', d::timestamptz + interval '17 hours', d::timestamptz + interval '18 hours', 'concluido'
  from unnest(array['2026-12-05', '2026-12-12']::date[]) d;
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
select '40000000-0000-4000-8000-000000000004', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', m + d * interval '1 day' + interval '17 hours', m + d * interval '1 day' + interval '18 hours', 'concluido'
  from generate_series('2026-03-01'::date, '2026-12-01'::date, interval '1 month') m, generate_series(0, 5) d;
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
select '40000000-0000-4000-8000-000000000005', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', m + d * interval '1 day' + interval '17 hours', m + d * interval '1 day' + interval '18 hours', 'concluido'
  from generate_series('2026-10-01'::date, '2026-11-01'::date, interval '1 month') m, generate_series(0, 5) d;
insert into public.cartao_pausas (paciente_id, inicio) values ('40000000-0000-4000-8000-000000000005', '2026-12-01');

-- Pacotes: K1 em dia (4 de 10), K2 acabando (resta 1), K3 vencido (sobram 3), K5 com o pacote todo usado.
insert into public.pacotes_sessoes (paciente_id, terapeuta_id, nome, total_sessoes, sessoes_utilizadas, valor_total, status, data_fim, created_at) values
  ('40000000-0000-4000-8000-000000000001', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Pacote do K1', 10, 6, 1000, 'ativo', current_date + 90, now() - interval '60 days'),
  ('40000000-0000-4000-8000-000000000002', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Pacote do K2', 5, 4, 500, 'ativo', current_date + 60, now() - interval '30 days'),
  ('40000000-0000-4000-8000-000000000003', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Pacote do K3', 10, 7, 1000, 'ativo', current_date - 3, now() - interval '100 days'),
  ('40000000-0000-4000-8000-000000000005', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Pacote do K5', 4, 4, 400, 'ativo', current_date + 30, now() - interval '50 days');
-- K4 atende por convênio. K14 teve uma sessão concluída sem cobrança nenhuma.
insert into public.controle_sessoes (paciente_id, terapeuta_id, data_sessao, status, valor_cobrado, status_pagamento, tipo_cliente) values
  ('40000000-0000-4000-8000-000000000004', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', now() - interval '2 days', 'realizada', 0, 'pendente', 'convenio');
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status, tipo_atendimento) values
  ('40000000-0000-4000-8000-00000000000e', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', now() - interval '3 days', now() - interval '3 days' + interval '1 hour', 'concluido', 'retorno');

-- ══ 1) Estrutura e permissões ══
select ok((select relrowsecurity from pg_class where oid = 'public.cartao_beneficios_entregues'::regclass), 'a tabela dos benefícios entregues tem RLS ligada');
select ok(not has_table_privilege('authenticated', 'public.cartao_beneficios_entregues', 'select')
      and not has_table_privilege('authenticated', 'public.cartao_beneficios_entregues', 'insert')
      and not has_table_privilege('authenticated', 'public.cartao_beneficios_entregues', 'delete')
      and not has_table_privilege('anon', 'public.cartao_beneficios_entregues', 'select'),
  'ninguém lê nem grava a tabela dos benefícios direto: só pelas funções');
select ok(has_function_privilege('authenticated', 'public.cartao_cuidado_da_equipe(uuid)', 'execute')
      and has_function_privilege('authenticated', 'public.cartoes_dos_clientes(text)', 'execute')
      and has_function_privilege('authenticated', 'public.marcar_beneficio_entregue(uuid, text)', 'execute')
      and has_function_privilege('authenticated', 'public.desfazer_beneficio_entregue(uuid, text)', 'execute'),
  'quem entrou chama as quatro funções da equipe');
select ok(not has_function_privilege('anon', 'public.cartao_cuidado_da_equipe(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.cartoes_dos_clientes(text)', 'execute')
      and not has_function_privilege('anon', 'public.marcar_beneficio_entregue(uuid, text)', 'execute')
      and not has_function_privilege('anon', 'public.desfazer_beneficio_entregue(uuid, text)', 'execute'),
  'visitante sem login não chama nenhuma delas');
select ok(not has_function_privilege('authenticated', 'public._cartao_resumo(uuid)', 'execute')
      and not has_function_privilege('authenticated', 'public._cartao_sequencia(uuid)', 'execute')
      and not has_function_privilege('authenticated', 'public._cartao_pacotes(uuid[])', 'execute')
      and not has_function_privilege('authenticated', 'public._cartao_acesso_equipe(uuid)', 'execute')
      and not has_function_privilege('authenticated', 'public._cartao_situacao(int, boolean, boolean, int, int, int)', 'execute')
      and not has_function_privilege('authenticated', 'public._cartao_niveis()', 'execute')
      and not has_function_privilege('authenticated', 'public._cartao_beneficios()', 'execute'),
  'as funções de dentro não são abertas a ninguém de fora');
select throws_ok($$ insert into public.cartao_beneficios_entregues (paciente_id, beneficio, mes) values ('40000000-0000-4000-8000-000000000004', 'brinde', '2026-12-01') $$,
  '23514', null, 'a tabela só aceita os três benefícios do cartão');

-- ══ 2) Os números de dentro ══
select is((select sequencia from public._cartao_sequencia('40000000-0000-4000-8000-000000000001')), 3, 'K1: setembro a novembro completos = 3 meses seguidos');
select is((select (cadeia)[1] from public._cartao_sequencia('40000000-0000-4000-8000-000000000001')), '2026-11-01'::date, 'a cadeia começa pelo mês mais novo');
select is((select jsonb_array_length(meses) from public._cartao_sequencia('40000000-0000-4000-8000-000000000001')), 12, 'a função guarda os últimos 12 meses');
select is((select total_mes from public._cartao_sequencia('40000000-0000-4000-8000-000000000001')), 4, 'dezembro do K1 tem 4 carimbos');
select is((select sequencia from public._cartao_sequencia('40000000-0000-4000-8000-000000000002')), 1, 'K2: só novembro completo = 1 mês');
select is((select sequencia from public._cartao_sequencia('40000000-0000-4000-8000-000000000003')), 0, 'K3: nenhum mês completo = sem sequência');
select is((select sequencia from public._cartao_sequencia('40000000-0000-4000-8000-000000000004')), 10, 'K4: março a dezembro completos = 10 meses');
select is((select sequencia from public._cartao_sequencia('40000000-0000-4000-8000-000000000005')), 2, 'K5: a pausa em dezembro não quebra a sequência (outubro e novembro)');
select is(public._cartao_situacao(3, false, false, 4, 6, 8), 'andamento', 'faltam 2 e restam 8 dias: em andamento');
select is(public._cartao_situacao(1, false, false, 0, 6, 8), 'risco', 'faltam 6 e restam 8 dias: pode perder a sequência');
select is(public._cartao_situacao(1, false, false, 2, 6, 8), 'andamento', 'faltam 4 e restam 8 dias: ainda dá (o limite é faltar mais que a metade dos dias)');
select is(public._cartao_situacao(1, false, false, 1, 6, 8), 'risco', 'faltam 5 e restam 8 dias: passou do limite');
select is(public._cartao_situacao(2, false, false, 5, 6, 0), 'risco', 'último dia do mês com 1 carimbo faltando: pode perder');
select is(public._cartao_situacao(0, false, false, 2, 6, 8), 'comecando', 'sem sequência não há o que perder: começando');
select is(public._cartao_situacao(2, false, true, 0, 6, 8), 'pausa', 'cartão em pausa');
select is(public._cartao_situacao(3, true, false, 6, 6, 8), 'completo', 'mês completo');
select is(public._cartao_situacao(3, true, true, 6, 6, 8), 'pausa', 'cartão em pausa com o mês completo: a pausa vem primeiro');

-- O pacote em cada ponto do limite (K6 e K8 não têm pacote nenhum até aqui).
insert into public.pacotes_sessoes (id, paciente_id, terapeuta_id, nome, total_sessoes, sessoes_utilizadas, valor_total, status, data_fim) values
  ('50000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000006', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Pacote do K6', 10, 7, 1000, 'ativo', current_date + 30);
select is((select situacao from public._cartao_pacotes(array['40000000-0000-4000-8000-000000000006']::uuid[])), 'em_dia', 'sobram 3 sessões: pacote em dia (o aviso começa em 2)');
update public.pacotes_sessoes set sessoes_utilizadas = 8 where id = '50000000-0000-4000-8000-000000000001';
select is((select situacao from public._cartao_pacotes(array['40000000-0000-4000-8000-000000000006']::uuid[])), 'acabando', 'sobram 2 sessões: acabando');
update public.pacotes_sessoes set sessoes_utilizadas = 9 where id = '50000000-0000-4000-8000-000000000001';
select is((select restantes from public._cartao_pacotes(array['40000000-0000-4000-8000-000000000006']::uuid[])), 1, 'sobra 1 sessão');
delete from public.pacotes_sessoes where id = '50000000-0000-4000-8000-000000000001';
insert into public.convenios (id, terapeuta_id, nome) values ('60000000-0000-4000-8000-000000000001', 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1', 'Plano de teste');
update public.pacientes set convenio_id = '60000000-0000-4000-8000-000000000001' where id = '40000000-0000-4000-8000-000000000008';
select is((select situacao from public._cartao_pacotes(array['40000000-0000-4000-8000-000000000008']::uuid[])), 'convenio', 'cliente ligado a um convênio, sem pacote: convênio');
update public.pacientes set convenio_id = null where id = '40000000-0000-4000-8000-000000000008';
select is((select situacao from public._cartao_pacotes(array['40000000-0000-4000-8000-000000000008']::uuid[])), 'sem_pacote', 'sem convênio e sem pacote: sem pacote');

-- ══ 3) O cartão do cliente continua igual ══
select public._pgtap_eu('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1');
set local role authenticated;
select is((public.cartao_cuidado('40000000-0000-4000-8000-000000000001') ->> 'sequencia'), '3', 'o cliente continua vendo a própria sequência');
select ok(not (public.cartao_cuidado('40000000-0000-4000-8000-000000000001') ? 'meses')
      and not (public.cartao_cuidado('40000000-0000-4000-8000-000000000001') ? 'alcancados')
      and not (public.cartao_cuidado('40000000-0000-4000-8000-000000000001') ? 'pausado_desde'),
  'o que é só da equipe (12 meses, nível alcançado em, pausa desde) não vai para o cliente');
select throws_ok($$ select public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') $$, '42501', null, 'o cliente não abre o cartão da equipe nem o dele');
select is(public._pgtap_n('meus'), 0, 'o cliente não tem cliente nenhum na página dos cartões');
select throws_ok($$ select public.marcar_beneficio_entregue('40000000-0000-4000-8000-000000000001', 'relatorio') $$, '42501', null, 'o cliente não marca benefício como entregue');
reset role;

-- ══ 4) O profissional B vê o cartão dos próprios clientes ══
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') ->> 'nivel'), 'prata', 'K1: nível prata');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') ->> 'sequencia'), '3', 'K1: 3 meses seguidos');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') ->> 'proximo_nivel'), 'ouro', 'K1: o próximo é o ouro');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') ->> 'total'), '4', 'K1: 4 carimbos em dezembro');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') ->> 'faltam'), '2', 'K1: faltam 2 carimbos');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') ->> 'situacao'), 'andamento', 'K1: em andamento');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') -> 'carimbos' -> 3 ->> 'data'), '2026-12-22', 'K1: o último carimbo é de 22/12');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') -> 'carimbos' -> 3 ->> 'tipo'), 'sessao', 'K1: e vem de uma sessão concluída');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') -> 'meses' -> 0 ->> 'mes'), '2026-12-01', 'a lista de meses começa por dezembro');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') -> 'meses' -> 1 ->> 'completo'), 'true', 'novembro está completo');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') -> 'meses' -> 4 ->> 'completo'), 'false', 'agosto está incompleto');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') -> 'alcancados' ->> 'bronze'), '2026-09-01', 'o bronze foi alcançado em setembro');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') -> 'alcancados' ->> 'prata'), '2026-11-01', 'a prata foi alcançada em novembro');
select ok(not ((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') -> 'alcancados') ? 'ouro'), 'o ouro ainda não foi alcançado');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') -> 'paciente' ->> 'profissional_nome'), 'Rodrigo Alves', 'a página mostra o profissional que atende');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') -> 'pacote' ->> 'situacao'), 'em_dia', 'K1: pacote em dia');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') -> 'pacote' ->> 'restantes'), '4', 'K1: restam 4 sessões');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') -> 'pacote' ->> 'total'), '10', 'K1: de um pacote de 10');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') -> 'pacote' ->> 'profissional_nome'), 'Rodrigo Alves', 'o pacote mostra quem vendeu');
select is((public._pgtap_ben('40000000-0000-4000-8000-000000000001', 'relatorio') ->> 'liberado'), 'true', 'K1: o relatório do mês está liberado (prata)');
select is((public._pgtap_ben('40000000-0000-4000-8000-000000000001', 'relatorio') ->> 'liberado_em'), '2026-11-01', 'e foi liberado em novembro');
select is((public._pgtap_ben('40000000-0000-4000-8000-000000000001', 'prioridade') ->> 'liberado'), 'false', 'K1: a prioridade (ouro) ainda não');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000002') ->> 'situacao'), 'risco', 'K2: pode perder a sequência');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000002') -> 'pacote' ->> 'situacao'), 'acabando', 'K2: pacote acabando');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000003') ->> 'situacao'), 'comecando', 'K3: começando');
select ok((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000003') ->> 'nivel') is null, 'K3: ainda sem nível');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000003') -> 'pacote' ->> 'situacao'), 'vencido', 'K3: pacote vencido');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000003') -> 'pacote' ->> 'restantes'), '3', 'K3: sobravam 3 sessões');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000004') ->> 'nivel'), 'platina', 'K4: platina');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000004') ->> 'situacao'), 'completo', 'K4: mês completo');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000004') -> 'pacote' ->> 'situacao'), 'convenio', 'K4: convênio');
select is((public._pgtap_ben('40000000-0000-4000-8000-000000000004', 'relatorio') ->> 'liberado_em'), '2026-05-01', 'K4: o relatório liberou em maio (3º mês da sequência)');
select is((public._pgtap_ben('40000000-0000-4000-8000-000000000004', 'prioridade') ->> 'liberado_em'), '2026-08-01', 'K4: a prioridade liberou em agosto (6º mês)');
select is((public._pgtap_ben('40000000-0000-4000-8000-000000000004', 'reavaliacao') ->> 'liberado_em'), '2026-11-01', 'K4: a reavaliação liberou em novembro (9º mês)');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000005') ->> 'situacao'), 'pausa', 'K5: cartão em pausa');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000005') ->> 'pausado_desde'), '2026-12-01', 'K5: pausado desde 01/12');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000005') -> 'pacote' ->> 'situacao'), 'sem_pacote', 'K5: o pacote todo usado não conta como pacote');
select is((public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-00000000000e') -> 'pacote' ->> 'sem_cobranca'), '1', 'K14: uma sessão sem cobrança');

-- ══ 5) Quem pode abrir cada cartão ══
select throws_ok($$ select public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000006') $$, '42501', null, 'B não abre o cartão do cliente do administrador');
select throws_ok($$ select public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000008') $$, '42501', null, 'B não abre o cartão do cliente do colega');
select throws_ok($$ select public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000009') $$, '42501', null, 'B não abre o cartão de outra clínica');
select throws_ok($$ select public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-00000000000b') $$, '42501', null, 'cliente que encerrou o vínculo sai do alcance até do próprio profissional');
select lives_ok($$ select public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-00000000000f') $$, 'B abre o cartão do cliente que ainda está no termo antigo (é dele)');
reset role;

select public._pgtap_eu('d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1');
set local role authenticated;
select throws_ok($$ select public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') $$, '42501', null, 'o colega D não abre o cartão do cliente de B');
select lives_ok($$ select public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000008') $$, 'D abre o cartão do próprio cliente');
reset role;

select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select throws_ok($$ select public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') $$, '42501', null, 'a recepção não abre o cartão');
select throws_ok($$ select public.cartoes_dos_clientes('clinica') $$, '42501', null, 'a recepção não vê todos os cartões');
select is(public._pgtap_n('meus'), 0, 'a recepção não tem cliente próprio');
reset role;

select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select lives_ok($$ select public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') $$, 'o administrador abre o cartão do cliente de B');
select lives_ok($$ select public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000008') $$, 'e o do cliente de D');
select lives_ok($$ select public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000006') $$, 'e o do próprio cliente');
select throws_ok($$ select public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-00000000000f') $$, '42501', null, 'cliente que ainda não aceitou o termo atual: o administrador não abre (a equipe só lê depois do aceite)');
select throws_ok($$ select public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000009') $$, '42501', null, 'o administrador não abre o cartão de outra clínica');
select throws_ok($$ select public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-00000000000a') $$, '42501', null, 'nem o do profissional que atende sozinho');
reset role;

select public._pgtap_eu('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0');
set local role authenticated;
select lives_ok($$ select public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000009') $$, 'o administrador da outra clínica abre o cartão do cliente dele');
select throws_ok($$ select public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') $$, '42501', null, 'mas não o da clínica 1');
reset role;

select public._pgtap_eu('55555555-5555-4555-8555-555555555555');
set local role authenticated;
select lives_ok($$ select public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-00000000000a') $$, 'quem atende sozinho abre o cartão do próprio cliente');
select throws_ok($$ select public.cartao_cuidado_da_equipe('40000000-0000-4000-8000-000000000001') $$, '42501', null, 'e nenhum outro');
select is(public._pgtap_n('meus'), 1, 'e a página dele mostra 1 cliente');
reset role;

-- ══ 6) A página "Cartões dos clientes" ══
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select is(public._pgtap_n('meus'), 7, 'B: 7 clientes (sem vínculo encerrado, alta, inativo; o do termo antigo continua dele)');
select is((public.cartoes_dos_clientes('meus') ->> 'total_clientes'), '7', 'o total bate com a lista');
select is((public.cartoes_dos_clientes('meus') ->> 'truncado'), 'false', 'a lista não foi cortada');
select is((public.cartoes_dos_clientes('meus') ->> 'clinica_toda'), 'false', 'B não é administrador: sem a opção "Clínica toda"');
select is((public.cartoes_dos_clientes('meus') -> 'itens' -> 0 ->> 'paciente_id'), '40000000-0000-4000-8000-000000000004', 'a lista começa por quem tem mais meses seguidos (K4)');
select is((public.cartoes_dos_clientes('meus') -> 'itens' -> 1 ->> 'paciente_id'), '40000000-0000-4000-8000-000000000001', 'depois K1 (3 meses)');
select is((public.cartoes_dos_clientes('meus') -> 'itens' -> 4 ->> 'paciente_id'), '40000000-0000-4000-8000-000000000003', 'e, sem sequência, por ordem alfabética (K3 antes de K14)');
select is((public._pgtap_item('meus', '40000000-0000-4000-8000-000000000004') ->> 'nivel'), 'platina', 'item do K4: platina');
select is((public._pgtap_item('meus', '40000000-0000-4000-8000-000000000004') -> 'beneficios_pendentes')::text, '["relatorio", "prioridade", "reavaliacao"]', 'K4: três benefícios para entregar este mês');
select is((public._pgtap_item('meus', '40000000-0000-4000-8000-000000000001') ->> 'situacao'), 'andamento', 'item do K1: em andamento');
select is((public._pgtap_item('meus', '40000000-0000-4000-8000-000000000001') -> 'ultimo_carimbo' ->> 'data'), '2026-12-22', 'K1: último carimbo em 22/12');
select is((public._pgtap_item('meus', '40000000-0000-4000-8000-000000000001') -> 'pacote' ->> 'situacao'), 'em_dia', 'K1: pacote em dia');
select is((public._pgtap_item('meus', '40000000-0000-4000-8000-000000000001') -> 'beneficios_pendentes')::text, '["relatorio"]', 'K1: só o relatório para entregar');
select is((public._pgtap_item('meus', '40000000-0000-4000-8000-000000000001') ->> 'profissional_nome'), 'Rodrigo Alves', 'o item traz o nome do profissional');
select is((public._pgtap_item('meus', '40000000-0000-4000-8000-000000000002') ->> 'situacao'), 'risco', 'item do K2: pode perder a sequência');
select is((public._pgtap_item('meus', '40000000-0000-4000-8000-000000000002') -> 'ultimo_carimbo' ->> 'data'), '2026-11-06', 'K2: o último carimbo veio de novembro (dezembro está vazio)');
select ok((public._pgtap_item('meus', '40000000-0000-4000-8000-000000000003') ->> 'nivel') is null, 'item do K3: sem nível');
select is((public._pgtap_item('meus', '40000000-0000-4000-8000-000000000005') ->> 'situacao'), 'pausa', 'item do K5: em pausa');
select is((public._pgtap_item('meus', '40000000-0000-4000-8000-000000000005') ->> 'pausado_desde'), '2026-12-01', 'K5: pausa desde 01/12');
select is((public._pgtap_item('meus', '40000000-0000-4000-8000-00000000000e') -> 'pacote' ->> 'sem_cobranca'), '1', 'item do K14: uma sessão sem cobrança');
select is((public._pgtap_item('meus', '40000000-0000-4000-8000-00000000000e') -> 'pacote' ->> 'situacao'), 'sem_pacote', 'K14: sem pacote');
select ok(public._pgtap_item('meus', '40000000-0000-4000-8000-00000000000b') is null
      and public._pgtap_item('meus', '40000000-0000-4000-8000-00000000000c') is null
      and public._pgtap_item('meus', '40000000-0000-4000-8000-00000000000d') is null,
  'vínculo encerrado, alta e inativo ficam fora da lista');
select ok(public._pgtap_item('meus', '40000000-0000-4000-8000-000000000006') is null
      and public._pgtap_item('meus', '40000000-0000-4000-8000-000000000008') is null,
  'cliente do administrador e do colega ficam fora da lista de B');
select throws_ok($$ select public.cartoes_dos_clientes('clinica') $$, '42501', null, 'B não pede a clínica toda');
select throws_ok($$ select public.cartoes_dos_clientes('todos') $$, '22023', null, 'escopo desconhecido é recusado');
reset role;

select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select is(public._pgtap_n('meus'), 1, 'o administrador em "Meus clientes": só o dele');
select is(public._pgtap_n('clinica'), 8, 'o administrador em "Clínica toda": os 8 da clínica que aceitaram o termo (e o dele)');
select is((public.cartoes_dos_clientes('clinica') ->> 'clinica_toda'), 'true', 'a resposta diz que ele pode ver a clínica toda');
select is((public._pgtap_item('clinica', '40000000-0000-4000-8000-000000000008') ->> 'paciente_id'), '40000000-0000-4000-8000-000000000008', 'e o cliente do colega D está lá');
select ok(public._pgtap_item('clinica', '40000000-0000-4000-8000-000000000009') is null
      and public._pgtap_item('clinica', '40000000-0000-4000-8000-00000000000a') is null
      and public._pgtap_item('clinica', '40000000-0000-4000-8000-00000000000f') is null,
  'outra clínica, quem atende sozinho e o cliente de outro profissional que ainda não aceitou o termo ficam fora');
reset role;

select public._pgtap_eu('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0');
set local role authenticated;
select is(public._pgtap_n('clinica'), 1, 'a outra clínica vê só o cliente dela');
reset role;

select public._pgtap_eu('d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1');
set local role authenticated;
select is(public._pgtap_n('meus'), 1, 'o colega D vê só o próprio cliente');
reset role;

-- ══ 7) Benefício entregue ══
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select lives_ok($$ select public.marcar_beneficio_entregue('40000000-0000-4000-8000-000000000004', 'relatorio') $$, 'B marca o relatório do K4 como entregue');
select lives_ok($$ select public.marcar_beneficio_entregue('40000000-0000-4000-8000-000000000004', 'relatorio') $$, 'marcar de novo não dá erro');
reset role;
select is((select count(*)::int from public.cartao_beneficios_entregues where paciente_id = '40000000-0000-4000-8000-000000000004'), 1, 'e fica um registro só');
select is((select mes from public.cartao_beneficios_entregues where paciente_id = '40000000-0000-4000-8000-000000000004'), '2026-12-01'::date, 'valendo para o mês atual');
select is((select entregue_por from public.cartao_beneficios_entregues where paciente_id = '40000000-0000-4000-8000-000000000004'), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'::uuid, 'com quem entregou');
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select is((public._pgtap_ben('40000000-0000-4000-8000-000000000004', 'relatorio') ->> 'entregue'), 'true', 'o perfil mostra o relatório como entregue');
select is((public._pgtap_ben('40000000-0000-4000-8000-000000000004', 'relatorio') ->> 'entregue_por'), 'Rodrigo Alves', 'e quem entregou');
select is((public._pgtap_ben('40000000-0000-4000-8000-000000000004', 'prioridade') ->> 'entregue'), 'false', 'os outros benefícios continuam por entregar');
select is((public._pgtap_item('meus', '40000000-0000-4000-8000-000000000004') -> 'beneficios_pendentes')::text, '["prioridade", "reavaliacao"]', 'a lista tira o que já foi entregue');
select throws_ok($$ select public.marcar_beneficio_entregue('40000000-0000-4000-8000-000000000001', 'prioridade') $$, 'P0001', 'beneficio_nao_liberado', 'não dá para entregar o que o nível ainda não liberou');
select throws_ok($$ select public.marcar_beneficio_entregue('40000000-0000-4000-8000-000000000004', 'brinde') $$, '22023', 'beneficio_invalido', 'benefício que não existe é recusado');
select throws_ok($$ select public.marcar_beneficio_entregue('40000000-0000-4000-8000-000000000008', 'relatorio') $$, '42501', null, 'B não marca benefício de cliente do colega');
select throws_ok($$ select count(*) from public.cartao_beneficios_entregues $$, '42501', null, 'e a tabela não é lida direto');
reset role;

select public._pgtap_eu('d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1');
set local role authenticated;
select throws_ok($$ select public.desfazer_beneficio_entregue('40000000-0000-4000-8000-000000000004', 'relatorio') $$, '42501', null, 'o colega D não desfaz a entrega do cliente de B');
reset role;

select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select lives_ok($$ select public.desfazer_beneficio_entregue('40000000-0000-4000-8000-000000000004', 'relatorio') $$, 'o administrador desfaz a entrega');
reset role;
select is((select count(*)::int from public.cartao_beneficios_entregues where paciente_id = '40000000-0000-4000-8000-000000000004'), 0, 'e o registro some');
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select is((public._pgtap_item('clinica', '40000000-0000-4000-8000-000000000004') -> 'beneficios_pendentes')::text, '["relatorio", "prioridade", "reavaliacao"]', 'o benefício volta para a lista de entregar');
select lives_ok($$ select public.marcar_beneficio_entregue('40000000-0000-4000-8000-000000000004', 'prioridade') $$, 'o administrador marca benefício de cliente de B');
select throws_ok($$ select public.marcar_beneficio_entregue('40000000-0000-4000-8000-000000000008', 'relatorio') $$, 'P0001', 'beneficio_nao_liberado', 'cliente sem nível ainda não tem benefício para entregar');
reset role;

select public._pgtap_eu('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0');
set local role authenticated;
select throws_ok($$ select public.marcar_beneficio_entregue('40000000-0000-4000-8000-000000000004', 'relatorio') $$, '42501', null, 'o administrador de outra clínica não marca');
select throws_ok($$ select public.desfazer_beneficio_entregue('40000000-0000-4000-8000-000000000004', 'prioridade') $$, '42501', null, 'nem desfaz');
reset role;

select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select throws_ok($$ select public.marcar_beneficio_entregue('40000000-0000-4000-8000-000000000004', 'relatorio') $$, '42501', null, 'a recepção não marca benefício');
reset role;

-- Entrega de um mês anterior não esconde o benefício deste mês, e aparece como "última entrega".
insert into public.cartao_beneficios_entregues (paciente_id, beneficio, mes) values ('40000000-0000-4000-8000-000000000004', 'reavaliacao', '2026-11-01');
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select is((public._pgtap_item('meus', '40000000-0000-4000-8000-000000000004') -> 'beneficios_pendentes')::text, '["relatorio", "reavaliacao"]', 'a reavaliação de novembro não vale para dezembro');
select is((public._pgtap_ben('40000000-0000-4000-8000-000000000004', 'reavaliacao') ->> 'ultima_entrega'), '2026-11-01', 'a última entrega aparece no perfil');
select is((public._pgtap_ben('40000000-0000-4000-8000-000000000004', 'reavaliacao') ->> 'entregue'), 'false', 'mas não conta como entregue neste mês');
select lives_ok($$ select public.desfazer_beneficio_entregue('40000000-0000-4000-8000-000000000004', 'reavaliacao') $$, 'desfazer só mexe no mês atual');
reset role;
select is((select count(*)::int from public.cartao_beneficios_entregues where paciente_id = '40000000-0000-4000-8000-000000000004' and mes = '2026-11-01'), 1, 'o registro de novembro continua lá');

-- ══ 8) Visitante sem login ══
set local role anon;
select throws_ok($$ select public.cartoes_dos_clientes('meus') $$, '42501', null, 'visitante sem login não vê cartão nenhum');
reset role;

select * from finish();
rollback;
