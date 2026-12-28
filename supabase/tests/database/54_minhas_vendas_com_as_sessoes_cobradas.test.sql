-- Minhas vendas com as sessões cobradas na hora: cada profissional recebe, no período que a tela pedir, só as sessões pagas dele
-- (a mesma regra da Caixa do dia), com a marca de quem registrou a cobrança, e ninguém mais enxerga as dele.
--   A = administrador (atende) da clínica 1.  B1, B2 = profissionais da clínica 1.  R1 = recepção da clínica 1.
--   S = profissional que atende sozinho.  C = cliente do portal.
-- As cobranças de hoje vêm de registrar_cobranca_sessao (o que a tela "Como foi a cobrança?" chama). As antigas, as de borda de
-- período e as que ficam de fora são gravadas direto, só para fixar os limites.
begin;
select plan(64);

create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;
create function public._pgtap_sem_login() returns void language sql as $$
  select set_config('request.jwt.claims', '', true) $$;
create function public._pgtap_sessao(agendamento uuid) returns uuid language sql security definer as $$
  select id from public.controle_sessoes where agendamento_id = agendamento order by created_at limit 1 $$;
create function public._pgtap_minhas(p_ini timestamptz, p_fim timestamptz) returns jsonb language sql as $$
  select coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb) from public.minhas_sessoes_cobradas(p_ini, p_fim) m $$;
create function public._pgtap_valores(p_ini timestamptz, p_fim timestamptz) returns jsonb language sql as $$
  select coalesce(jsonb_agg(m.valor order by m.valor), '[]'::jsonb) from public.minhas_sessoes_cobradas(p_ini, p_fim) m $$;
create function public._pgtap_linha(sessao uuid, p_ini timestamptz, p_fim timestamptz) returns jsonb language sql as $$
  select to_jsonb(m) from public.minhas_sessoes_cobradas(p_ini, p_fim) m where m.sessao_id = sessao $$;
create function public._pgtap_quantas(sessoes uuid[], p_ini timestamptz, p_fim timestamptz) returns int language sql as $$
  select count(*)::int from public.minhas_sessoes_cobradas(p_ini, p_fim) m where m.sessao_id = any (sessoes) $$;
-- Quantas sessões o profissional tem pela regra "sessão paga na hora" da Caixa, contadas direto na tabela (a regra interna não é chamável pela API).
create function public._pgtap_esperadas(p_terapeuta uuid, p_ini timestamptz, p_fim timestamptz) returns int language sql security definer as $$
  select count(*)::int from public.controle_sessoes c
   where c.terapeuta_id = p_terapeuta and public._sessao_no_caixa(c)
     and coalesce(c.data_recebimento, c.data_sessao) >= p_ini and coalesce(c.data_recebimento, c.data_sessao) < p_fim $$;
create function public._pgtap_ini() returns timestamptz language sql as $$ select public.inicio_do_dia_brasilia() $$;
create function public._pgtap_fim() returns timestamptz language sql as $$
  select (date_trunc('day', now() at time zone 'America/Sao_Paulo') + interval '1 day') at time zone 'America/Sao_Paulo' $$;
-- Os dois meses que a tela pede: de 61 dias atrás até o fim de hoje (62 dias).
create function public._pgtap_largo_ini() returns timestamptz language sql as $$ select public._pgtap_ini() - interval '61 days' $$;

insert into auth.users (id, email) values
  ('a8a10000-0000-4000-8000-0000000000a1', 'admin.a@teste.invalid'),
  ('a8a10000-0000-4000-8000-0000000000b1', 'prof.b1@teste.invalid'),
  ('a8a10000-0000-4000-8000-0000000000b2', 'prof.b2@teste.invalid'),
  ('a8a10000-0000-4000-8000-0000000000d1', 'recepcao.r1@teste.invalid'),
  ('a8a10000-0000-4000-8000-0000000000e1', 'solo.s@teste.invalid'),
  ('a8a10000-0000-4000-8000-0000000000c1', 'cliente.c@teste.invalid');

insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende) values
  ('a8f10000-0000-4000-8000-000000000001', 'a8a10000-0000-4000-8000-0000000000a1', 'Clínica Teste Um', true, true);
insert into public.clinica_membros (clinica_id, user_id, papel, status) values
  ('a8f10000-0000-4000-8000-000000000001', 'a8a10000-0000-4000-8000-0000000000a1', 'dono', 'ativo'),
  ('a8f10000-0000-4000-8000-000000000001', 'a8a10000-0000-4000-8000-0000000000b1', 'profissional', 'ativo'),
  ('a8f10000-0000-4000-8000-000000000001', 'a8a10000-0000-4000-8000-0000000000b2', 'profissional', 'ativo'),
  ('a8f10000-0000-4000-8000-000000000001', 'a8a10000-0000-4000-8000-0000000000d1', 'recepcao', 'ativo');

-- Clientes: P1 P2 P3 do B1; P4 do B2; P5 do A; P6 do S.
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, lgpd_versao) values
  ('a8c10000-0000-4000-8000-000000000001', 'a8a10000-0000-4000-8000-0000000000b1', 'Paciente', 'Um', '1.1'),
  ('a8c10000-0000-4000-8000-000000000002', 'a8a10000-0000-4000-8000-0000000000b1', 'Paciente', 'Dois', '1.1'),
  ('a8c10000-0000-4000-8000-000000000003', 'a8a10000-0000-4000-8000-0000000000b1', 'Paciente', 'Tres', '1.1'),
  ('a8c10000-0000-4000-8000-000000000004', 'a8a10000-0000-4000-8000-0000000000b2', 'Paciente', 'Quatro', '1.1'),
  ('a8c10000-0000-4000-8000-000000000005', 'a8a10000-0000-4000-8000-0000000000a1', 'Paciente', 'Cinco', '1.1'),
  ('a8c10000-0000-4000-8000-000000000006', 'a8a10000-0000-4000-8000-0000000000e1', 'Paciente', 'Seis', '1.1');

-- Atendimentos concluídos de hoje, cobrados pelo fluxo real:
--   1 avulsa pix (B1 cobra)  2 avulsa cartão (a recepção R1 cobra pelo B1)  3 avulsa dinheiro (B2)  4 avulsa dinheiro (A)  5 avulsa pix (S)
--   6 convênio (B1)  7 sem cobrança (B1)  8 pacote (B1)
insert into public.agendamentos (id, terapeuta_id, paciente_id, titulo, data_inicio, data_fim, status, tipo_atendimento) values
  ('a8b10000-0000-4000-8000-000000000001', 'a8a10000-0000-4000-8000-0000000000b1', 'a8c10000-0000-4000-8000-000000000001', 'g1', now() - interval '140 minutes', now() - interval '125 minutes', 'concluido', 'retorno'),
  ('a8b10000-0000-4000-8000-000000000002', 'a8a10000-0000-4000-8000-0000000000b1', 'a8c10000-0000-4000-8000-000000000002', 'g2', now() - interval '120 minutes', now() - interval '105 minutes', 'concluido', 'retorno'),
  ('a8b10000-0000-4000-8000-000000000003', 'a8a10000-0000-4000-8000-0000000000b2', 'a8c10000-0000-4000-8000-000000000004', 'g3', now() - interval '100 minutes', now() - interval '85 minutes', 'concluido', 'retorno'),
  ('a8b10000-0000-4000-8000-000000000004', 'a8a10000-0000-4000-8000-0000000000a1', 'a8c10000-0000-4000-8000-000000000005', 'g4', now() - interval '80 minutes', now() - interval '65 minutes', 'concluido', 'retorno'),
  ('a8b10000-0000-4000-8000-000000000005', 'a8a10000-0000-4000-8000-0000000000e1', 'a8c10000-0000-4000-8000-000000000006', 'g5', now() - interval '60 minutes', now() - interval '45 minutes', 'concluido', 'retorno'),
  ('a8b10000-0000-4000-8000-000000000006', 'a8a10000-0000-4000-8000-0000000000b1', 'a8c10000-0000-4000-8000-000000000001', 'g6', now() - interval '50 minutes', now() - interval '35 minutes', 'concluido', 'retorno'),
  ('a8b10000-0000-4000-8000-000000000007', 'a8a10000-0000-4000-8000-0000000000b1', 'a8c10000-0000-4000-8000-000000000002', 'g7', now() - interval '40 minutes', now() - interval '25 minutes', 'concluido', 'retorno'),
  ('a8b10000-0000-4000-8000-000000000008', 'a8a10000-0000-4000-8000-0000000000b1', 'a8c10000-0000-4000-8000-000000000003', 'g8', now() - interval '30 minutes', now() - interval '15 minutes', 'concluido', 'retorno');

-- ═══ 1) Quem pode chamar ═══
select ok(
  has_function_privilege('authenticated', 'public.minhas_sessoes_cobradas(timestamptz, timestamptz)', 'execute')
  and not has_function_privilege('anon', 'public.minhas_sessoes_cobradas(timestamptz, timestamptz)', 'execute'),
  'a lista é chamável por quem está logado e não por visitante');
set local role anon;
select throws_ok($$ select * from public.minhas_sessoes_cobradas(now() - interval '1 day', now()) $$, '42501', null, 'o visitante é barrado pelo banco');
reset role;
set local role authenticated;
select public._pgtap_sem_login();
select throws_ok($$ select * from public.minhas_sessoes_cobradas(now() - interval '1 day', now()) $$, '42501', 'sem_login', 'sem login válido, a função recusa');
reset role;

-- ═══ 2) Fluxo real: as cobranças de hoje ═══
select public._pgtap_eu('a8a10000-0000-4000-8000-0000000000b1');
set local role authenticated;
select lives_ok($$ select public.registrar_cobranca_sessao('a8b10000-0000-4000-8000-000000000001', 'avulsa', 180, 'pix', null, null, false) $$, 'B1 cobra uma sessão avulsa no Pix');
select lives_ok($$ select public.registrar_cobranca_sessao('a8b10000-0000-4000-8000-000000000006', 'convenio', null, null, 'Plano Teste', null, false) $$, 'B1 marca uma sessão como convênio');
select lives_ok($$ select public.registrar_cobranca_sessao('a8b10000-0000-4000-8000-000000000007', 'sem_cobranca', null, null, 'cortesia', null, false) $$, 'B1 marca uma sessão sem cobrança');
select lives_ok($$ select public.registrar_cobranca_sessao('a8b10000-0000-4000-8000-000000000008', 'pacote', 900, 'pix', null, 10, false) $$, 'B1 vende um pacote de 10 sessões');
select public._pgtap_eu('a8a10000-0000-4000-8000-0000000000d1');
select lives_ok($$ select public.registrar_cobranca_sessao('a8b10000-0000-4000-8000-000000000002', 'avulsa', 200, 'cartao', null, null, false) $$, 'a recepção R1 cobra a sessão do B1 no cartão');
select public._pgtap_eu('a8a10000-0000-4000-8000-0000000000b2');
select lives_ok($$ select public.registrar_cobranca_sessao('a8b10000-0000-4000-8000-000000000003', 'avulsa', 150, 'dinheiro', null, null, false) $$, 'B2 cobra a própria sessão em dinheiro');
select public._pgtap_eu('a8a10000-0000-4000-8000-0000000000a1');
select lives_ok($$ select public.registrar_cobranca_sessao('a8b10000-0000-4000-8000-000000000004', 'avulsa', 250, 'dinheiro', null, null, false) $$, 'o administrador cobra a sessão que ele mesmo atendeu');
select public._pgtap_eu('a8a10000-0000-4000-8000-0000000000e1');
select lives_ok($$ select public.registrar_cobranca_sessao('a8b10000-0000-4000-8000-000000000005', 'avulsa', 120, 'pix', null, null, false) $$, 'o S, que atende sozinho, cobra uma sessão');
reset role;
select public._pgtap_sem_login();

-- ═══ 3) Dados antigos e de borda, gravados direto ═══
-- Do B1, em ordem de gravação (de propósito fora da ordem do tempo, para a ordenação do banco ser a que aparece):
--   L0 paga hoje, cobrança antiga sem registro de quem cobrou  L3 paga no primeiro instante do dia (registro sem pessoa: ela foi excluída)
--   L4 paga um segundo antes de acabar o dia (o administrador registrou)  L2 paga um segundo antes do dia  L5 paga no primeiro instante de amanhã
--   Lc1 cliente de convênio que pagou a própria parte no Pix  Lc2 forma de recebimento "convenio"  Lp a receber  Li isenta com valor  Lz paga com valor zero
--   Lf1 só com a forma de pagamento (cartão)  Lf2 sem forma nenhuma  Lf3 combinou Pix mas recebeu em dinheiro (vale a forma de recebimento)
--   Lv1 paga há 5 dias  Lv2 paga há 60 dias  Lv3 paga há 63 dias (fora dos dois meses)
--   Lv4 paga numa sessão de há 30 dias, de uma cobrança antiga sem a data de recebimento (vale o dia da sessão, como no controle de notas)
insert into public.controle_sessoes (id, paciente_id, terapeuta_id, data_sessao, status, valor_cobrado, status_pagamento, forma_pagamento, forma_recebimento, data_recebimento, tipo_cliente) values
  ('a8d10000-0000-4000-8000-000000000010', 'a8c10000-0000-4000-8000-000000000001', 'a8a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 90, 'pago', 'pix', 'pix', now(), null),
  ('a8d10000-0000-4000-8000-000000000013', 'a8c10000-0000-4000-8000-000000000002', 'a8a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 55, 'pago', 'pix', 'pix', public._pgtap_ini(), null),
  ('a8d10000-0000-4000-8000-000000000014', 'a8c10000-0000-4000-8000-000000000002', 'a8a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 65, 'pago', 'pix', 'pix', public._pgtap_fim() - interval '1 second', null),
  ('a8d10000-0000-4000-8000-000000000012', 'a8c10000-0000-4000-8000-000000000002', 'a8a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 70, 'pago', 'pix', 'pix', public._pgtap_ini() - interval '1 second', null),
  ('a8d10000-0000-4000-8000-000000000015', 'a8c10000-0000-4000-8000-000000000002', 'a8a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 75, 'pago', 'pix', 'pix', public._pgtap_fim(), null),
  ('a8d10000-0000-4000-8000-0000000000c1', 'a8c10000-0000-4000-8000-000000000003', 'a8a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 95, 'pago', 'pix', 'pix', now(), 'convenio'),
  ('a8d10000-0000-4000-8000-0000000000c2', 'a8c10000-0000-4000-8000-000000000003', 'a8a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 130, 'pago', 'pix', 'convenio', now(), 'particular'),
  ('a8d10000-0000-4000-8000-0000000000a1', 'a8c10000-0000-4000-8000-000000000003', 'a8a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 60, 'pendente', null, null, null, null),
  ('a8d10000-0000-4000-8000-0000000000a2', 'a8c10000-0000-4000-8000-000000000003', 'a8a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 100, 'isento', null, null, null, null),
  ('a8d10000-0000-4000-8000-0000000000a3', 'a8c10000-0000-4000-8000-000000000003', 'a8a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 0, 'pago', 'pix', 'pix', now(), null),
  ('a8d10000-0000-4000-8000-0000000000f1', 'a8c10000-0000-4000-8000-000000000003', 'a8a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 45, 'pago', 'cartao', null, now(), null),
  ('a8d10000-0000-4000-8000-0000000000f2', 'a8c10000-0000-4000-8000-000000000003', 'a8a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 35, 'pago', null, null, now(), null),
  ('a8d10000-0000-4000-8000-0000000000f3', 'a8c10000-0000-4000-8000-000000000003', 'a8a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 25, 'pago', 'pix', 'dinheiro', now(), null),
  ('a8d10000-0000-4000-8000-0000000000e1', 'a8c10000-0000-4000-8000-000000000001', 'a8a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 85, 'pago', 'pix', 'pix', now() - interval '5 days', null),
  ('a8d10000-0000-4000-8000-0000000000e2', 'a8c10000-0000-4000-8000-000000000001', 'a8a10000-0000-4000-8000-0000000000b1', now() - interval '60 days', 'realizada', 105, 'pago', 'pix', 'pix', now() - interval '60 days', null),
  ('a8d10000-0000-4000-8000-0000000000e3', 'a8c10000-0000-4000-8000-000000000001', 'a8a10000-0000-4000-8000-0000000000b1', now() - interval '63 days', 'realizada', 115, 'pago', 'pix', 'pix', now() - interval '63 days', null),
  ('a8d10000-0000-4000-8000-0000000000e4', 'a8c10000-0000-4000-8000-000000000001', 'a8a10000-0000-4000-8000-0000000000b1', now() - interval '30 days', 'realizada', 125, 'pago', 'pix', 'pix', now() - interval '30 days', null);
-- O gatilho preenche a data de recebimento ao gravar uma sessão paga; só uma correção direta na coluna a deixa vazia (cobrança antiga).
update public.controle_sessoes set data_recebimento = null where id = 'a8d10000-0000-4000-8000-0000000000e4';
-- Dos outros, para provar que ninguém enxerga a sessão de quem não é ele.
insert into public.controle_sessoes (id, paciente_id, terapeuta_id, data_sessao, status, valor_cobrado, status_pagamento, forma_pagamento, forma_recebimento, data_recebimento, tipo_cliente) values
  ('a8d10000-0000-4000-8000-0000000000b2', 'a8c10000-0000-4000-8000-000000000004', 'a8a10000-0000-4000-8000-0000000000b2', now() - interval '5 days', 'realizada', 77, 'pago', 'pix', 'pix', now(), null),
  ('a8d10000-0000-4000-8000-0000000000a0', 'a8c10000-0000-4000-8000-000000000005', 'a8a10000-0000-4000-8000-0000000000a1', now() - interval '5 days', 'realizada', 66, 'pago', 'pix', 'pix', now(), null),
  ('a8d10000-0000-4000-8000-0000000000e0', 'a8c10000-0000-4000-8000-000000000006', 'a8a10000-0000-4000-8000-0000000000e1', now() - interval '5 days', 'realizada', 88, 'pago', 'pix', 'pix', now(), null);
-- Quem registrou: a L3 ficou sem pessoa (a conta dela foi excluída) e a L4 foi o administrador.
insert into public.sessoes_cobranca_registro (sessao_id, registrado_por) values
  ('a8d10000-0000-4000-8000-000000000013', null),
  ('a8d10000-0000-4000-8000-000000000014', 'a8a10000-0000-4000-8000-0000000000a1');
-- Muita sessão paga num período antigo, só para o teto da lista: 1001 sessões, uma por segundo, a partir de 15/03/2020 12:00 (UTC).
insert into public.controle_sessoes (paciente_id, terapeuta_id, data_sessao, status, valor_cobrado, status_pagamento, forma_pagamento, forma_recebimento, data_recebimento)
select 'a8c10000-0000-4000-8000-000000000001', 'a8a10000-0000-4000-8000-0000000000b1', timestamptz '2020-03-15 12:00:00+00' + n * interval '1 second',
       'realizada', 10, 'pago', 'pix', 'pix', timestamptz '2020-03-15 12:00:00+00' + n * interval '1 second'
  from generate_series(0, 1000) n;

-- ═══ 4) O profissional B1 vê as dele, hoje ═══
select public._pgtap_eu('a8a10000-0000-4000-8000-0000000000b1');
set local role authenticated;
select is(public._pgtap_valores(public._pgtap_ini(), public._pgtap_fim()), '[25, 35, 45, 55, 65, 90, 180, 200]'::jsonb,
  'o B1 vê as 8 sessões pagas hoje: as 2 do fluxo real, a antiga, as de borda e as de forma incompleta, sem convênio, a receber, isenta, valor zero, ontem nem amanhã');
select is(public._pgtap_minhas(public._pgtap_ini(), public._pgtap_fim()) -> 0 ->> 'sessao_id', 'a8d10000-0000-4000-8000-000000000014', 'a mais nova vem primeiro (a paga um segundo antes de acabar o dia)');
select is(public._pgtap_minhas(public._pgtap_ini(), public._pgtap_fim()) -> 7 ->> 'sessao_id', 'a8d10000-0000-4000-8000-000000000013', 'e a mais antiga por último (a paga no primeiro instante do dia: o início do período entra)');
select is(
  (select jsonb_agg(m.sessao_id) from public.minhas_sessoes_cobradas(public._pgtap_ini(), public._pgtap_fim()) m),
  (select jsonb_agg(m.sessao_id order by m.recebido_em desc, m.sessao_id) from public.minhas_sessoes_cobradas(public._pgtap_ini(), public._pgtap_fim()) m),
  'a lista vem da mais nova para a mais antiga e, no empate, pelo id');
select is(public._pgtap_quantas(array['a8d10000-0000-4000-8000-000000000012', 'a8d10000-0000-4000-8000-000000000015']::uuid[], public._pgtap_ini(), public._pgtap_fim()), 0,
  'o que entrou um segundo antes do período e no primeiro instante depois dele ficam de fora (o fim não entra)');
select is(public._pgtap_quantas(array[public._pgtap_sessao('a8b10000-0000-4000-8000-000000000006'), public._pgtap_sessao('a8b10000-0000-4000-8000-000000000007'), public._pgtap_sessao('a8b10000-0000-4000-8000-000000000008')], public._pgtap_ini(), public._pgtap_fim()), 0,
  'convênio marcado, sessão sem cobrança e sessão de pacote (o dinheiro está na venda) não entram');
select is(public._pgtap_quantas(array['a8d10000-0000-4000-8000-0000000000c1', 'a8d10000-0000-4000-8000-0000000000c2']::uuid[], public._pgtap_ini(), public._pgtap_fim()), 0,
  'convênio fica fora, seja pelo tipo do cliente (mesmo com a parte paga no Pix) ou pela forma de recebimento');
select is(public._pgtap_quantas(array['a8d10000-0000-4000-8000-0000000000a1', 'a8d10000-0000-4000-8000-0000000000a2', 'a8d10000-0000-4000-8000-0000000000a3']::uuid[], public._pgtap_ini(), public._pgtap_fim()), 0,
  'a sessão ainda a receber, a isenta e a paga com valor zero também ficam fora');
select is(public._pgtap_esperadas('a8a10000-0000-4000-8000-0000000000b1', public._pgtap_ini(), public._pgtap_fim()), 8,
  'a conta bate com a regra "sessão paga na hora" da Caixa contada direto na tabela (hoje)');
select is((public._pgtap_linha(public._pgtap_sessao('a8b10000-0000-4000-8000-000000000001'), public._pgtap_ini(), public._pgtap_fim()) -> 'valor')::numeric, 180::numeric, 'a sessão avulsa aparece com o valor cobrado');
select is(public._pgtap_linha(public._pgtap_sessao('a8b10000-0000-4000-8000-000000000001'), public._pgtap_ini(), public._pgtap_fim()) ->> 'forma', 'pix', 'com a forma de pagamento');
select is(public._pgtap_linha(public._pgtap_sessao('a8b10000-0000-4000-8000-000000000001'), public._pgtap_ini(), public._pgtap_fim()) ->> 'cliente_nome', 'PACIENTE UM', 'com o nome do cliente');
select is(public._pgtap_linha(public._pgtap_sessao('a8b10000-0000-4000-8000-000000000001'), public._pgtap_ini(), public._pgtap_fim()) ->> 'agendamento_id', 'a8b10000-0000-4000-8000-000000000001', 'a linha leva o atendimento de origem');
select is((public._pgtap_linha(public._pgtap_sessao('a8b10000-0000-4000-8000-000000000001'), public._pgtap_ini(), public._pgtap_fim()) ->> 'data_sessao')::timestamptz,
  (select a.data_inicio from public.agendamentos a where a.id = 'a8b10000-0000-4000-8000-000000000001'), 'e o dia da sessão (o do atendimento)');
select is((public._pgtap_linha(public._pgtap_sessao('a8b10000-0000-4000-8000-000000000001'), public._pgtap_ini(), public._pgtap_fim()) ->> 'recebido_em')::timestamptz,
  (select c.data_recebimento from public.controle_sessoes c where c.id = public._pgtap_sessao('a8b10000-0000-4000-8000-000000000001')), 'e o instante em que o dinheiro entrou');
select is(public._pgtap_linha('a8d10000-0000-4000-8000-0000000000f1', public._pgtap_ini(), public._pgtap_fim()) ->> 'forma', 'cartao', 'sem forma de recebimento vale a forma de pagamento');
select is(public._pgtap_linha('a8d10000-0000-4000-8000-0000000000f2', public._pgtap_ini(), public._pgtap_fim()) ->> 'forma', 'nao_informada', 'sem forma nenhuma, "não informada"');
select is(public._pgtap_linha('a8d10000-0000-4000-8000-0000000000f3', public._pgtap_ini(), public._pgtap_fim()) ->> 'forma', 'dinheiro', 'combinou Pix e recebeu em dinheiro: vale como foi recebido');
select is(public._pgtap_linha(public._pgtap_sessao('a8b10000-0000-4000-8000-000000000001'), public._pgtap_ini(), public._pgtap_fim()) ->> 'registrada_por_outra_pessoa', 'false', 'a sessão que o próprio B1 cobrou não vem marcada');
select is(public._pgtap_linha(public._pgtap_sessao('a8b10000-0000-4000-8000-000000000002'), public._pgtap_ini(), public._pgtap_fim()) ->> 'registrada_por_outra_pessoa', 'true', 'a que a recepção cobrou pelo B1 vem marcada como registrada por outra pessoa');
select is(public._pgtap_linha('a8d10000-0000-4000-8000-000000000014', public._pgtap_ini(), public._pgtap_fim()) ->> 'registrada_por_outra_pessoa', 'true', 'e a que o administrador registrou também (é outra pessoa da equipe, não só a recepção)');
select is(public._pgtap_linha('a8d10000-0000-4000-8000-000000000010', public._pgtap_ini(), public._pgtap_fim()) ->> 'registrada_por_outra_pessoa', 'false', 'cobrança antiga, sem registro de quem cobrou, não vem marcada');
select is(public._pgtap_linha('a8d10000-0000-4000-8000-000000000013', public._pgtap_ini(), public._pgtap_fim()) ->> 'registrada_por_outra_pessoa', 'false', 'registro sem pessoa (conta excluída) também não vem marcado');

-- ═══ 5) Os dois meses que a tela pede ═══
select is(public._pgtap_valores(public._pgtap_largo_ini(), public._pgtap_fim()), '[25, 35, 45, 55, 65, 70, 85, 90, 105, 125, 180, 200]'::jsonb,
  'em 62 dias o B1 vê também a de ontem à noite, a de 5 dias, a de 30 dias (sem data de recebimento) e a de 60 dias; a de 63 dias, não');
select is(public._pgtap_esperadas('a8a10000-0000-4000-8000-0000000000b1', public._pgtap_largo_ini(), public._pgtap_fim()), 12, 'a conta bate com a regra da Caixa também nos dois meses');
select is(public._pgtap_minhas(public._pgtap_largo_ini(), public._pgtap_fim()) -> 0 ->> 'sessao_id', 'a8d10000-0000-4000-8000-000000000014', 'e a mais nova continua em primeiro');
select is(public._pgtap_minhas(public._pgtap_largo_ini(), public._pgtap_fim()) -> 11 ->> 'sessao_id', 'a8d10000-0000-4000-8000-0000000000e2', 'e a de 60 dias, a mais antiga, por último');
select is((public._pgtap_linha('a8d10000-0000-4000-8000-0000000000e4', public._pgtap_largo_ini(), public._pgtap_fim()) ->> 'recebido_em')::timestamptz,
  (select c.data_sessao from public.controle_sessoes c where c.id = 'a8d10000-0000-4000-8000-0000000000e4'),
  'cobrança antiga, paga e sem a data de recebimento: vale o dia da sessão, o mesmo mês do controle de notas');
select is(public._pgtap_quantas(array['a8d10000-0000-4000-8000-0000000000e4']::uuid[], public._pgtap_ini(), public._pgtap_fim()), 0,
  'e ela não aparece num período que não contém o dia da sessão (hoje)');
select is(public._pgtap_valores(public._pgtap_ini() - interval '2 days', public._pgtap_ini()), '[70]'::jsonb, 'um período que termina no início de hoje traz só o que entrou antes, e o instante final não entra');
select is(public._pgtap_valores(public._pgtap_fim(), public._pgtap_fim() + interval '1 day'), '[75]'::jsonb, 'e o período seguinte, que começa no primeiro instante de amanhã, traz o que entrou nele');
select is(public._pgtap_valores(public._pgtap_fim() + interval '1 day', public._pgtap_fim() + interval '2 days'), '[]'::jsonb, 'um período sem nada devolve lista vazia, sem erro');

-- ═══ 6) Períodos aceitos e recusados ═══
select throws_ok($$ select * from public.minhas_sessoes_cobradas(null, now()) $$, '22023', 'periodo_invalido', 'sem o início, o período é recusado');
select throws_ok($$ select * from public.minhas_sessoes_cobradas(now() - interval '1 day', null) $$, '22023', 'periodo_invalido', 'sem o fim, também');
select throws_ok($$ select * from public.minhas_sessoes_cobradas(now(), now()) $$, '22023', 'periodo_invalido', 'um período de zero segundos é recusado');
select throws_ok($$ select * from public.minhas_sessoes_cobradas(now(), now() - interval '1 day') $$, '22023', 'periodo_invalido', 'e o que termina antes de começar também');
select throws_ok($$ select * from public.minhas_sessoes_cobradas(now() - interval '71 days', now()) $$, '22023', 'periodo_invalido', 'mais de 70 dias é recusado');
select lives_ok($$ select * from public.minhas_sessoes_cobradas(now() - interval '70 days', now()) $$, 'exatamente 70 dias passa (a folga de quem abre o app em outro fuso)');
select lives_ok($$ select * from public.minhas_sessoes_cobradas(now() - interval '62 days', now()) $$, 'dois meses compridos (62 dias) passam');

-- ═══ 7) Teto da lista ═══
select is((select count(*)::int from public.minhas_sessoes_cobradas(timestamptz '2020-03-01 00:00:00+00', timestamptz '2020-04-01 00:00:00+00')), 1000,
  'a lista nunca passa de 1.000 sessões');
select is((select count(*)::int from public.minhas_sessoes_cobradas(timestamptz '2020-03-01 00:00:00+00', timestamptz '2020-04-01 00:00:00+00') m where m.recebido_em = timestamptz '2020-03-15 12:00:00+00'), 0,
  'e, passando do teto, sai a mais antiga (ficam as mais novas)');
select is((select count(*)::int from public.minhas_sessoes_cobradas(timestamptz '2020-03-01 00:00:00+00', timestamptz '2020-04-01 00:00:00+00') m where m.recebido_em = timestamptz '2020-03-15 12:16:40+00'), 1,
  'a mais nova do período está na lista');
reset role;
select public._pgtap_sem_login();

-- ═══ 8) Cada um vê só as próprias ═══
select public._pgtap_eu('a8a10000-0000-4000-8000-0000000000b2');
set local role authenticated;
select is(public._pgtap_valores(public._pgtap_ini(), public._pgtap_fim()), '[77, 150]'::jsonb, 'o B2, colega do B1 na mesma clínica, vê só as dele');
select is(public._pgtap_quantas(array[public._pgtap_sessao('a8b10000-0000-4000-8000-000000000001'), public._pgtap_sessao('a8b10000-0000-4000-8000-000000000002'), 'a8d10000-0000-4000-8000-000000000010']::uuid[], public._pgtap_ini(), public._pgtap_fim()), 0,
  'e nenhuma sessão do B1 aparece para ele');
select is(public._pgtap_linha(public._pgtap_sessao('a8b10000-0000-4000-8000-000000000003'), public._pgtap_ini(), public._pgtap_fim()) ->> 'registrada_por_outra_pessoa', 'false', 'a sessão que o B2 mesmo cobrou não vem marcada');
reset role;
select public._pgtap_eu('a8a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select is(public._pgtap_valores(public._pgtap_ini(), public._pgtap_fim()), '[66, 250]'::jsonb, 'o administrador que atende vê só as sessões que ele mesmo atendeu, e não as da clínica toda');
reset role;
-- Cliente cadastrado sem nome (o banco aceita texto vazio): a linha vem sem nome, para a tela mostrar só o resto.
select public._pgtap_sem_login();
update public.pacientes set nome = '', sobrenome = '' where id = 'a8c10000-0000-4000-8000-000000000006';
select public._pgtap_eu('a8a10000-0000-4000-8000-0000000000e1');
set local role authenticated;
select is(public._pgtap_valores(public._pgtap_ini(), public._pgtap_fim()), '[88, 120]'::jsonb, 'quem atende sozinho, sem clínica, vê as dele');
select is(public._pgtap_linha(public._pgtap_sessao('a8b10000-0000-4000-8000-000000000005'), public._pgtap_ini(), public._pgtap_fim()) ->> 'cliente_nome', null, 'cliente sem nome cadastrado: o nome vem nulo, e não um texto em branco');
reset role;
select public._pgtap_eu('a8a10000-0000-4000-8000-0000000000d1');
set local role authenticated;
select is(public._pgtap_minhas(public._pgtap_ini(), public._pgtap_fim()), '[]'::jsonb, 'a recepção não atende: não vê sessão nenhuma, nem a que ela mesma registrou');
reset role;
select public._pgtap_eu('a8a10000-0000-4000-8000-0000000000c1');
set local role authenticated;
select is(public._pgtap_minhas(public._pgtap_ini(), public._pgtap_fim()), '[]'::jsonb, 'o cliente do portal não vê sessão nenhuma (e a chamada não dá erro)');
reset role;
select public._pgtap_sem_login();

-- ═══ 9) A função não mexe em nada ═══
select is((select count(*)::int from public.sessoes_cobranca_registro), 7, 'sete registros: as 5 cobranças avulsas do fluxo real e os 2 gravados à mão; ler a lista não grava nada');
select is((select count(*)::int from public.vendas), 1, 'só o pacote virou venda; a lista não cria venda');
select is((select count(*)::int from public.controle_sessoes where agendamento_id is not null), 8, 'e as 8 sessões dos atendimentos de hoje continuam as mesmas');

select * from finish();
rollback;
