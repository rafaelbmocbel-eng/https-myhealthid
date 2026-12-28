-- Caixa do dia com as sessões cobradas na hora: o dinheiro recebido pela sessão entra no caixa de hoje, cada perfil vê só o que
-- pode, a Agenda da clínica mostra o pago e o servidor recusa a venda de um atendimento que já foi pago na sessão.
--   A = administrador (atende) da clínica 1.  B1, B2 = profissionais da clínica 1.  R1, R2 = recepção da clínica 1.
--   S = profissional que atende sozinho.  E = administrador da clínica 2.  F = profissional da clínica 2.  C = cliente do portal.
-- As cobranças de hoje vêm de registrar_cobranca_sessao (o que a tela "Como foi a cobrança?" chama). As "antigas" (sem registro de
-- quem cobrou) e as de borda de dia são gravadas direto, só para fixar os limites do dia e o que fica fora do caixa.
begin;
select plan(103);

create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;
create function public._pgtap_sem_login() returns void language sql as $$
  select set_config('request.jwt.claims', '', true) $$;
create function public._pgtap_sessao(agendamento uuid) returns uuid language sql security definer as $$
  select id from public.controle_sessoes where agendamento_id = agendamento order by created_at limit 1 $$;
create function public._pgtap_caixa() returns jsonb language sql as $$
  select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) from public.caixa_sessoes_do_dia() c $$;
create function public._pgtap_valores() returns jsonb language sql as $$
  select coalesce(jsonb_agg(c.valor order by c.valor), '[]'::jsonb) from public.caixa_sessoes_do_dia() c $$;
create function public._pgtap_linha(sessao uuid) returns jsonb language sql as $$
  select to_jsonb(c) from public.caixa_sessoes_do_dia() c where c.sessao_id = sessao $$;
create function public._pgtap_quantas(sessoes uuid[]) returns int language sql as $$
  select count(*)::int from public.caixa_sessoes_do_dia() c where c.sessao_id = any (sessoes) $$;
create function public._pgtap_ag(agendamento uuid) returns jsonb language sql as $$
  select jsonb_build_object('total', a.venda_total, 'pendente', a.venda_pendente)
    from public.clinica_agenda(now() - interval '2 days', now() + interval '2 days') a where a.id = agendamento $$;
create function public._pgtap_notas(ids uuid[]) returns jsonb language sql as $$
  select coalesce(jsonb_agg(to_jsonb(n)), '[]'::jsonb) from public.notas_das_vendas(ids) n $$;
create function public._pgtap_vender(p_terapeuta uuid, p_paciente uuid, p_agendamento uuid, p_status text default 'pendente') returns uuid
language plpgsql as $$
declare v uuid;
begin
  insert into public.vendas (terapeuta_id, paciente_id, cliente_nome, servico, quantidade, valor_unitario, valor_total, forma_pagamento, status, agendamento_id)
    values (p_terapeuta, p_paciente, 'Cliente Teste', 'Sessão', 1, 120, 120, 'pix', p_status, p_agendamento)
    returning id into v;
  return v;
end $$;
create function public._pgtap_ini() returns timestamptz language sql as $$ select public.inicio_do_dia_brasilia() $$;
create function public._pgtap_fim() returns timestamptz language sql as $$
  select (date_trunc('day', now() at time zone 'America/Sao_Paulo') + interval '1 day') at time zone 'America/Sao_Paulo' $$;
create function public._pgtap_dia(n int) returns date language sql as $$ select (now() at time zone 'America/Sao_Paulo')::date - n $$;

insert into auth.users (id, email) values
  ('a7a10000-0000-4000-8000-0000000000a1', 'admin.a@teste.invalid'),
  ('a7a10000-0000-4000-8000-0000000000b1', 'prof.b1@teste.invalid'),
  ('a7a10000-0000-4000-8000-0000000000b2', 'prof.b2@teste.invalid'),
  ('a7a10000-0000-4000-8000-0000000000d1', 'recepcao.r1@teste.invalid'),
  ('a7a10000-0000-4000-8000-0000000000d2', 'recepcao.r2@teste.invalid'),
  ('a7a10000-0000-4000-8000-0000000000e1', 'solo.s@teste.invalid'),
  ('a7a10000-0000-4000-8000-0000000000f1', 'admin.e@teste.invalid'),
  ('a7a10000-0000-4000-8000-0000000000f2', 'prof.f@teste.invalid'),
  ('a7a10000-0000-4000-8000-0000000000c1', 'cliente.c@teste.invalid');
insert into public.profiles (user_id, nome, sobrenome) values
  ('a7a10000-0000-4000-8000-0000000000a1', 'Ana', 'Administradora'),
  ('a7a10000-0000-4000-8000-0000000000b1', 'Bruno', 'Profissional'),
  ('a7a10000-0000-4000-8000-0000000000b2', 'Bianca', 'Profissional'),
  ('a7a10000-0000-4000-8000-0000000000e1', 'Sara', 'Solo'),
  ('a7a10000-0000-4000-8000-0000000000f2', 'Felipe', 'Outra')
  on conflict (user_id) do update set nome = excluded.nome, sobrenome = excluded.sobrenome;

insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende) values
  ('a7f10000-0000-4000-8000-000000000001', 'a7a10000-0000-4000-8000-0000000000a1', 'Clínica Teste Um', true, true),
  ('a7f10000-0000-4000-8000-000000000002', 'a7a10000-0000-4000-8000-0000000000f1', 'Clínica Teste Dois', true, true);
insert into public.clinica_membros (clinica_id, user_id, papel, status) values
  ('a7f10000-0000-4000-8000-000000000001', 'a7a10000-0000-4000-8000-0000000000a1', 'dono', 'ativo'),
  ('a7f10000-0000-4000-8000-000000000001', 'a7a10000-0000-4000-8000-0000000000b1', 'profissional', 'ativo'),
  ('a7f10000-0000-4000-8000-000000000001', 'a7a10000-0000-4000-8000-0000000000b2', 'profissional', 'ativo'),
  ('a7f10000-0000-4000-8000-000000000001', 'a7a10000-0000-4000-8000-0000000000d1', 'recepcao', 'ativo'),
  ('a7f10000-0000-4000-8000-000000000001', 'a7a10000-0000-4000-8000-0000000000d2', 'recepcao', 'ativo'),
  ('a7f10000-0000-4000-8000-000000000002', 'a7a10000-0000-4000-8000-0000000000f1', 'dono', 'ativo'),
  ('a7f10000-0000-4000-8000-000000000002', 'a7a10000-0000-4000-8000-0000000000f2', 'profissional', 'ativo');

-- Clientes: P01 P02 P04 P05 P06 P10 P12 do B1; P03 P11 do B2; P07 do A; P08 do S; P09 do F.
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, lgpd_versao) values
  ('a7c10000-0000-4000-8000-000000000001', 'a7a10000-0000-4000-8000-0000000000b1', 'Paciente', 'Um', '1.1'),
  ('a7c10000-0000-4000-8000-000000000002', 'a7a10000-0000-4000-8000-0000000000b1', 'Paciente', 'Dois', '1.1'),
  ('a7c10000-0000-4000-8000-000000000003', 'a7a10000-0000-4000-8000-0000000000b2', 'Paciente', 'Tres', '1.1'),
  ('a7c10000-0000-4000-8000-000000000004', 'a7a10000-0000-4000-8000-0000000000b1', 'Paciente', 'Quatro', '1.1'),
  ('a7c10000-0000-4000-8000-000000000005', 'a7a10000-0000-4000-8000-0000000000b1', 'Paciente', 'Cinco', '1.1'),
  ('a7c10000-0000-4000-8000-000000000006', 'a7a10000-0000-4000-8000-0000000000b1', 'Paciente', 'Seis', '1.1'),
  ('a7c10000-0000-4000-8000-000000000007', 'a7a10000-0000-4000-8000-0000000000a1', 'Paciente', 'Sete', '1.1'),
  ('a7c10000-0000-4000-8000-000000000008', 'a7a10000-0000-4000-8000-0000000000e1', 'Paciente', 'Oito', '1.1'),
  ('a7c10000-0000-4000-8000-000000000009', 'a7a10000-0000-4000-8000-0000000000f2', 'Paciente', 'Nove', '1.1'),
  ('a7c10000-0000-4000-8000-00000000000a', 'a7a10000-0000-4000-8000-0000000000b1', 'Paciente', 'Dez', '1.1'),
  ('a7c10000-0000-4000-8000-00000000000b', 'a7a10000-0000-4000-8000-0000000000b2', 'Paciente', 'Onze', '1.1'),
  ('a7c10000-0000-4000-8000-00000000000c', 'a7a10000-0000-4000-8000-0000000000b1', 'Paciente', 'Doze', '1.1');

-- Atendimentos concluídos de hoje. G1..G9 recebem a cobrança pelo fluxo real; G10..G13 são preparados à mão (ver abaixo).
--   01 avulsa pix (B1 cobra)  02 avulsa cartão (R1 cobra)  03 avulsa dinheiro (R2 cobra)  04 convênio  05 sem cobrança  06 pacote
--   07 avulsa do administrador  08 avulsa do S  09 avulsa do F (outra clínica)
--   10 sem cobrança nenhuma  11 sessão com valor ainda a receber  12 venda e sessão paga (dados antigos)  13 convênio já pago em lote
insert into public.agendamentos (id, terapeuta_id, paciente_id, titulo, data_inicio, data_fim, status, tipo_atendimento) values
  ('a7b10000-0000-4000-8000-000000000001', 'a7a10000-0000-4000-8000-0000000000b1', 'a7c10000-0000-4000-8000-000000000001', 'g1', now() - interval '140 minutes', now() - interval '125 minutes', 'concluido', 'retorno'),
  ('a7b10000-0000-4000-8000-000000000002', 'a7a10000-0000-4000-8000-0000000000b1', 'a7c10000-0000-4000-8000-000000000002', 'g2', now() - interval '120 minutes', now() - interval '105 minutes', 'concluido', 'retorno'),
  ('a7b10000-0000-4000-8000-000000000003', 'a7a10000-0000-4000-8000-0000000000b2', 'a7c10000-0000-4000-8000-000000000003', 'g3', now() - interval '60 minutes', now() - interval '45 minutes', 'concluido', 'retorno'),
  ('a7b10000-0000-4000-8000-000000000004', 'a7a10000-0000-4000-8000-0000000000b1', 'a7c10000-0000-4000-8000-000000000004', 'g4', now() - interval '100 minutes', now() - interval '85 minutes', 'concluido', 'retorno'),
  ('a7b10000-0000-4000-8000-000000000005', 'a7a10000-0000-4000-8000-0000000000b1', 'a7c10000-0000-4000-8000-000000000005', 'g5', now() - interval '80 minutes', now() - interval '65 minutes', 'concluido', 'retorno'),
  ('a7b10000-0000-4000-8000-000000000006', 'a7a10000-0000-4000-8000-0000000000b1', 'a7c10000-0000-4000-8000-000000000006', 'g6', now() - interval '60 minutes', now() - interval '45 minutes', 'concluido', 'retorno'),
  ('a7b10000-0000-4000-8000-000000000007', 'a7a10000-0000-4000-8000-0000000000a1', 'a7c10000-0000-4000-8000-000000000007', 'g7', now() - interval '60 minutes', now() - interval '45 minutes', 'concluido', 'retorno'),
  ('a7b10000-0000-4000-8000-000000000008', 'a7a10000-0000-4000-8000-0000000000e1', 'a7c10000-0000-4000-8000-000000000008', 'g8', now() - interval '60 minutes', now() - interval '45 minutes', 'concluido', 'retorno'),
  ('a7b10000-0000-4000-8000-000000000009', 'a7a10000-0000-4000-8000-0000000000f2', 'a7c10000-0000-4000-8000-000000000009', 'g9', now() - interval '60 minutes', now() - interval '45 minutes', 'concluido', 'retorno'),
  ('a7b10000-0000-4000-8000-00000000000a', 'a7a10000-0000-4000-8000-0000000000b1', 'a7c10000-0000-4000-8000-00000000000a', 'g10', now() - interval '40 minutes', now() - interval '25 minutes', 'concluido', 'retorno'),
  ('a7b10000-0000-4000-8000-00000000000b', 'a7a10000-0000-4000-8000-0000000000b2', 'a7c10000-0000-4000-8000-00000000000b', 'g11', now() - interval '30 minutes', now() - interval '15 minutes', 'concluido', 'retorno'),
  ('a7b10000-0000-4000-8000-00000000000c', 'a7a10000-0000-4000-8000-0000000000b1', 'a7c10000-0000-4000-8000-00000000000c', 'g12', now() - interval '20 minutes', now() - interval '5 minutes', 'concluido', 'retorno'),
  ('a7b10000-0000-4000-8000-00000000000d', 'a7a10000-0000-4000-8000-0000000000b1', 'a7c10000-0000-4000-8000-000000000004', 'g13', now() - interval '160 minutes', now() - interval '145 minutes', 'concluido', 'retorno');

-- ═══ 1) A tabela de "quem registrou" é fechada: só a função de cobrança escreve ═══
select ok((select relrowsecurity from pg_class where oid = 'public.sessoes_cobranca_registro'::regclass), 'a tabela de quem registrou cada cobrança tem RLS ligada');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'sessoes_cobranca_registro'), 0, 'e nenhuma política: ninguém lê ou grava pela API');
select ok(
  not (has_table_privilege('anon', 'public.sessoes_cobranca_registro', 'select') or has_table_privilege('anon', 'public.sessoes_cobranca_registro', 'insert')
    or has_table_privilege('authenticated', 'public.sessoes_cobranca_registro', 'select') or has_table_privilege('authenticated', 'public.sessoes_cobranca_registro', 'insert')
    or has_table_privilege('authenticated', 'public.sessoes_cobranca_registro', 'update') or has_table_privilege('authenticated', 'public.sessoes_cobranca_registro', 'delete')),
  'visitante e usuário logado não têm permissão nenhuma na tabela');
select ok(
  not (has_function_privilege('anon', 'public._sessao_no_caixa(public.controle_sessoes)', 'execute')
    or has_function_privilege('authenticated', 'public._sessao_no_caixa(public.controle_sessoes)', 'execute')),
  'a regra interna "sessão paga na hora" não é chamável pela API');
select ok(
  has_function_privilege('authenticated', 'public.caixa_sessoes_do_dia()', 'execute') and not has_function_privilege('anon', 'public.caixa_sessoes_do_dia()', 'execute'),
  'a lista do caixa é chamável por quem está logado e não por visitante');
set local role authenticated;
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000a1');
select throws_ok($$ select count(*) from public.sessoes_cobranca_registro $$, '42501', null, 'nem o administrador lê a tabela direto');
select throws_ok($$ insert into public.sessoes_cobranca_registro (sessao_id, registrado_por) values (gen_random_uuid(), 'a7a10000-0000-4000-8000-0000000000a1') $$, '42501', null,
  'e ninguém grava "quem registrou" por conta própria');
reset role;
select public._pgtap_sem_login();

-- ═══ 2) Fluxo real: cada cobrança de sessão guarda quem registrou ═══
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000b1');
set local role authenticated;
select lives_ok($$ select public.registrar_cobranca_sessao('a7b10000-0000-4000-8000-000000000001', 'avulsa', 180, 'pix', null, null, false) $$, 'B1 cobra uma sessão avulsa no Pix');
select lives_ok($$ select public.registrar_cobranca_sessao('a7b10000-0000-4000-8000-000000000004', 'convenio', null, null, 'Plano Teste', null, false) $$, 'B1 marca uma sessão como convênio');
select lives_ok($$ select public.registrar_cobranca_sessao('a7b10000-0000-4000-8000-000000000005', 'sem_cobranca', null, null, 'cortesia', null, false) $$, 'B1 marca uma sessão sem cobrança');
select lives_ok($$ select public.registrar_cobranca_sessao('a7b10000-0000-4000-8000-000000000006', 'pacote', 900, 'pix', null, 10, false) $$,
  'B1 vende um pacote de 10 sessões (a venda nasce ligada ao atendimento e a nova trava não a barra)');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000d1');
select lives_ok($$ select public.registrar_cobranca_sessao('a7b10000-0000-4000-8000-000000000002', 'avulsa', 200, 'cartao', null, null, false) $$, 'a recepção R1 cobra a sessão do B1 no cartão');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000d2');
select lives_ok($$ select public.registrar_cobranca_sessao('a7b10000-0000-4000-8000-000000000003', 'avulsa', 150, 'dinheiro', null, null, false) $$, 'a recepção R2 cobra a sessão do B2 em dinheiro');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000a1');
select lives_ok($$ select public.registrar_cobranca_sessao('a7b10000-0000-4000-8000-000000000007', 'avulsa', 250, 'dinheiro', null, null, false) $$, 'o administrador cobra a sessão que ele mesmo atendeu');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000e1');
select lives_ok($$ select public.registrar_cobranca_sessao('a7b10000-0000-4000-8000-000000000008', 'avulsa', 120, 'pix', null, null, false) $$, 'o S, que atende sozinho, cobra uma sessão');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000f2');
select lives_ok($$ select public.registrar_cobranca_sessao('a7b10000-0000-4000-8000-000000000009', 'avulsa', 100, 'pix', null, null, false) $$, 'o F, da outra clínica, cobra uma sessão');
reset role;
select public._pgtap_sem_login();
select is((select count(*)::int from public.sessoes_cobranca_registro), 6, 'seis registros: só as seis cobranças avulsas guardam quem registrou');
select is((select registrado_por from public.sessoes_cobranca_registro where sessao_id = public._pgtap_sessao('a7b10000-0000-4000-8000-000000000001')), 'a7a10000-0000-4000-8000-0000000000b1'::uuid, 'a sessão 1 guarda o B1');
select is((select registrado_por from public.sessoes_cobranca_registro where sessao_id = public._pgtap_sessao('a7b10000-0000-4000-8000-000000000002')), 'a7a10000-0000-4000-8000-0000000000d1'::uuid, 'a sessão 2, cobrada pela recepção, guarda a R1 e não o profissional');
select is((select registrado_por from public.sessoes_cobranca_registro where sessao_id = public._pgtap_sessao('a7b10000-0000-4000-8000-000000000003')), 'a7a10000-0000-4000-8000-0000000000d2'::uuid, 'a sessão 3 guarda a R2');
select is((select registrado_por from public.sessoes_cobranca_registro where sessao_id = public._pgtap_sessao('a7b10000-0000-4000-8000-000000000007')), 'a7a10000-0000-4000-8000-0000000000a1'::uuid, 'a sessão 7 guarda o administrador');
select is((select registrado_por from public.sessoes_cobranca_registro where sessao_id = public._pgtap_sessao('a7b10000-0000-4000-8000-000000000008')), 'a7a10000-0000-4000-8000-0000000000e1'::uuid, 'a sessão 8 guarda o S');
select is((select registrado_por from public.sessoes_cobranca_registro where sessao_id = public._pgtap_sessao('a7b10000-0000-4000-8000-000000000009')), 'a7a10000-0000-4000-8000-0000000000f2'::uuid, 'a sessão 9 guarda o F');
select is((select count(*)::int from public.sessoes_cobranca_registro r join public.controle_sessoes c on c.id = r.sessao_id
            where c.agendamento_id in ('a7b10000-0000-4000-8000-000000000004', 'a7b10000-0000-4000-8000-000000000005', 'a7b10000-0000-4000-8000-000000000006')), 0,
  'convênio, sem cobrança e pacote não guardam registro: não são dinheiro da sessão (o pacote é venda e já tem quem registrou)');
select is((select count(*)::int from public.vendas), 1, 'só o pacote virou venda: a sessão avulsa não cria venda (o valor fica na sessão)');
select is((select agendamento_id from public.vendas), 'a7b10000-0000-4000-8000-000000000006'::uuid, 'e essa venda ficou ligada ao atendimento do pacote');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000b1');
set local role authenticated;
select throws_ok($$ select public.registrar_cobranca_sessao('a7b10000-0000-4000-8000-000000000001', 'avulsa', 999, 'pix', null, null, false) $$, 'P0001', 'ja_registrada', 'cobrar de novo a mesma sessão continua recusado');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000d1');
select throws_ok($$ select public.registrar_cobranca_sessao('a7b10000-0000-4000-8000-000000000001', 'convenio', null, null, 'Plano', null, false) $$, 'P0001', 'ja_registrada', 'a recepção também não troca a cobrança de uma sessão já paga');
reset role;
select public._pgtap_sem_login();
select is((select registrado_por from public.sessoes_cobranca_registro where sessao_id = public._pgtap_sessao('a7b10000-0000-4000-8000-000000000001')), 'a7a10000-0000-4000-8000-0000000000b1'::uuid,
  'e a tentativa recusada não mexe em quem registrou');

-- ═══ 3) Dados antigos e de borda, gravados direto ═══
-- L1 paga hoje sem registro (cobrança antiga recebida hoje)  L2 paga um segundo antes do dia  L3 paga no primeiro instante do dia (R1 registrou)
-- L4 paga um segundo antes de acabar o dia  L5 paga no primeiro instante de amanhã  L6 convênio recebido em lote  L7 forma "convenio"
-- L8 a receber  L9 paga com valor zero  L10 só com forma de pagamento (cartão)  L11 sem forma nenhuma  L12 da outra clínica  L13 do S
-- L14 cliente de convênio que pagou a própria parte no Pix (o tipo do cliente é convênio, a forma não)
insert into public.controle_sessoes (id, paciente_id, terapeuta_id, data_sessao, status, valor_cobrado, status_pagamento, forma_pagamento, forma_recebimento, data_recebimento, tipo_cliente) values
  ('a7d10000-0000-4000-8000-000000000001', 'a7c10000-0000-4000-8000-000000000001', 'a7a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 90, 'pago', 'pix', 'pix', now(), null),
  ('a7d10000-0000-4000-8000-000000000002', 'a7c10000-0000-4000-8000-000000000001', 'a7a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 70, 'pago', 'pix', 'pix', public._pgtap_ini() - interval '1 second', null),
  ('a7d10000-0000-4000-8000-000000000003', 'a7c10000-0000-4000-8000-000000000002', 'a7a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 55, 'pago', 'pix', 'pix', public._pgtap_ini(), null),
  ('a7d10000-0000-4000-8000-000000000004', 'a7c10000-0000-4000-8000-000000000002', 'a7a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 65, 'pago', 'pix', 'pix', public._pgtap_fim() - interval '1 second', null),
  ('a7d10000-0000-4000-8000-000000000005', 'a7c10000-0000-4000-8000-000000000002', 'a7a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 75, 'pago', 'pix', 'pix', public._pgtap_fim(), null),
  ('a7d10000-0000-4000-8000-000000000006', 'a7c10000-0000-4000-8000-000000000004', 'a7a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 140, 'pago', null, 'convenio', now(), 'convenio'),
  ('a7d10000-0000-4000-8000-000000000007', 'a7c10000-0000-4000-8000-000000000004', 'a7a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 130, 'pago', 'pix', 'convenio', now(), 'particular'),
  ('a7d10000-0000-4000-8000-000000000008', 'a7c10000-0000-4000-8000-000000000005', 'a7a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 60, 'pendente', null, null, null, null),
  ('a7d10000-0000-4000-8000-000000000009', 'a7c10000-0000-4000-8000-000000000005', 'a7a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 0, 'pago', 'pix', 'pix', now(), null),
  ('a7d10000-0000-4000-8000-00000000000a', 'a7c10000-0000-4000-8000-000000000006', 'a7a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 45, 'pago', 'cartao', null, now(), null),
  ('a7d10000-0000-4000-8000-00000000000b', 'a7c10000-0000-4000-8000-000000000006', 'a7a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 35, 'pago', null, null, now(), null),
  ('a7d10000-0000-4000-8000-00000000000c', 'a7c10000-0000-4000-8000-000000000009', 'a7a10000-0000-4000-8000-0000000000f2', now() - interval '5 days', 'realizada', 77, 'pago', 'pix', 'pix', now(), null),
  ('a7d10000-0000-4000-8000-00000000000d', 'a7c10000-0000-4000-8000-000000000008', 'a7a10000-0000-4000-8000-0000000000e1', now() - interval '5 days', 'realizada', 66, 'pago', 'pix', 'pix', now(), null),
  ('a7d10000-0000-4000-8000-00000000000e', 'a7c10000-0000-4000-8000-000000000004', 'a7a10000-0000-4000-8000-0000000000b1', now() - interval '5 days', 'realizada', 95, 'pago', 'pix', 'pix', now(), 'convenio');
-- A recepção R1 registrou a L2 e a L3 (a L2 foi ontem, no último segundo).
insert into public.sessoes_cobranca_registro (sessao_id, registrado_por) values
  ('a7d10000-0000-4000-8000-000000000002', 'a7a10000-0000-4000-8000-0000000000d1'),
  ('a7d10000-0000-4000-8000-000000000003', 'a7a10000-0000-4000-8000-0000000000d1');
-- Atendimentos preparados à mão: 10 só com a sessão concluída (nada cobrado); 11 com valor ainda a receber (editado pelo administrador);
-- 13 de convênio, já pago em lote.
insert into public.controle_sessoes (id, paciente_id, agendamento_id, terapeuta_id, data_sessao, status, valor_cobrado, status_pagamento, forma_pagamento, forma_recebimento, data_recebimento, tipo_cliente) values
  ('a7d10000-0000-4000-8000-0000000000a0', 'a7c10000-0000-4000-8000-00000000000a', 'a7b10000-0000-4000-8000-00000000000a', 'a7a10000-0000-4000-8000-0000000000b1', now() - interval '40 minutes', 'realizada', 0, 'pendente', null, null, null, null),
  ('a7d10000-0000-4000-8000-0000000000b0', 'a7c10000-0000-4000-8000-00000000000b', 'a7b10000-0000-4000-8000-00000000000b', 'a7a10000-0000-4000-8000-0000000000b2', now() - interval '30 minutes', 'realizada', 80, 'pendente', null, null, null, null),
  ('a7d10000-0000-4000-8000-0000000000d0', 'a7c10000-0000-4000-8000-000000000004', 'a7b10000-0000-4000-8000-00000000000d', 'a7a10000-0000-4000-8000-0000000000b1', now() - interval '160 minutes', 'realizada', 140, 'pago', null, 'convenio', now(), 'convenio');

-- ═══ 4) Caixa do administrador ═══
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select is(public._pgtap_valores(), '[35, 45, 55, 65, 90, 150, 180, 200, 250]'::jsonb,
  'o administrador vê as 9 sessões pagas hoje na clínica: as 4 do fluxo real, a antiga recebida hoje e as de borda, sem convênio nem a receber');
select is(public._pgtap_caixa() -> 0 ->> 'sessao_id', 'a7d10000-0000-4000-8000-000000000004', 'a mais nova vem primeiro (a paga um segundo antes de acabar o dia)');
select is(public._pgtap_caixa() -> 8 ->> 'sessao_id', 'a7d10000-0000-4000-8000-000000000003', 'e a mais antiga por último (a paga no primeiro instante do dia: o início do dia entra)');
select ok((select bool_and(c.recebido_em >= public._pgtap_ini() and c.recebido_em < public._pgtap_fim()) from public.caixa_sessoes_do_dia() c), 'todas foram recebidas dentro do dia de hoje, no horário de Brasília');
select is((public._pgtap_linha(public._pgtap_sessao('a7b10000-0000-4000-8000-000000000001')) -> 'valor')::numeric, 180::numeric, 'a sessão avulsa do B1 aparece com o valor cobrado');
select is(public._pgtap_linha(public._pgtap_sessao('a7b10000-0000-4000-8000-000000000001')) ->> 'forma', 'pix', 'com a forma de pagamento');
select is(public._pgtap_linha(public._pgtap_sessao('a7b10000-0000-4000-8000-000000000001')) ->> 'cliente_nome', 'PACIENTE UM', 'com o nome do cliente');
select is(public._pgtap_linha(public._pgtap_sessao('a7b10000-0000-4000-8000-000000000001')) ->> 'profissional_nome', 'Bruno Profissional', 'e de quem atendeu');
select is(public._pgtap_linha(public._pgtap_sessao('a7b10000-0000-4000-8000-000000000003')) ->> 'profissional_nome', 'Bianca Profissional', 'a sessão cobrada pela recepção mostra o profissional que atendeu, não a recepção');
select is(public._pgtap_linha(public._pgtap_sessao('a7b10000-0000-4000-8000-000000000007')) ->> 'profissional_nome', 'Ana Administradora', 'a sessão que o administrador atendeu também entra');
select is(public._pgtap_linha('a7d10000-0000-4000-8000-00000000000a') ->> 'forma', 'cartao', 'sem forma de recebimento vale a forma de pagamento');
select is(public._pgtap_linha('a7d10000-0000-4000-8000-00000000000b') ->> 'forma', 'nao_informada', 'sem forma nenhuma, "não informada"');
select is(public._pgtap_linha(public._pgtap_sessao('a7b10000-0000-4000-8000-000000000001')) ->> 'agendamento_id', 'a7b10000-0000-4000-8000-000000000001', 'a linha leva o atendimento de origem');
select is(public._pgtap_quantas(array[public._pgtap_sessao('a7b10000-0000-4000-8000-000000000004'), public._pgtap_sessao('a7b10000-0000-4000-8000-000000000005'), public._pgtap_sessao('a7b10000-0000-4000-8000-000000000006')]), 0,
  'convênio marcado, sessão sem cobrança e sessão de pacote (o dinheiro está na venda) não entram');
select is(public._pgtap_quantas(array['a7d10000-0000-4000-8000-000000000008', 'a7d10000-0000-4000-8000-000000000009', 'a7d10000-0000-4000-8000-0000000000a0', 'a7d10000-0000-4000-8000-0000000000b0']::uuid[]), 0,
  'o que ainda está a receber e a sessão paga com valor zero não entram');
select is(public._pgtap_quantas(array['a7d10000-0000-4000-8000-000000000006', 'a7d10000-0000-4000-8000-000000000007', 'a7d10000-0000-4000-8000-00000000000e', 'a7d10000-0000-4000-8000-0000000000d0']::uuid[]), 0,
  'convênio fica fora do caixa, seja pelo tipo do cliente (mesmo com a parte paga no Pix) ou pela forma de recebimento');
select is(public._pgtap_quantas(array['a7d10000-0000-4000-8000-000000000002', 'a7d10000-0000-4000-8000-000000000005']::uuid[]), 0,
  'o que entrou ontem (um segundo antes do dia) e o que entra amanhã (primeiro instante) ficam de fora');
select is(public._pgtap_quantas(array[public._pgtap_sessao('a7b10000-0000-4000-8000-000000000008'), 'a7d10000-0000-4000-8000-00000000000d']::uuid[]), 0, 'a sessão de quem atende sozinho não aparece no caixa da clínica');
select is(public._pgtap_quantas(array[public._pgtap_sessao('a7b10000-0000-4000-8000-000000000009'), 'a7d10000-0000-4000-8000-00000000000c']::uuid[]), 0, 'nem a da outra clínica');
reset role;
select public._pgtap_sem_login();

-- ═══ 5) Caixa da recepção: só o que ela mesma registrou hoje ═══
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000d1');
set local role authenticated;
select is(public._pgtap_valores(), '[55, 200]'::jsonb, 'a R1 vê o que registrou hoje: a sessão de 200 e a de 55 (a que registrou ontem fica de fora)');
select is(public._pgtap_quantas(array[public._pgtap_sessao('a7b10000-0000-4000-8000-000000000001'), public._pgtap_sessao('a7b10000-0000-4000-8000-000000000003'), public._pgtap_sessao('a7b10000-0000-4000-8000-000000000007'), 'a7d10000-0000-4000-8000-000000000001']::uuid[]), 0,
  'a R1 não vê o que o profissional, a outra recepção e o administrador registraram, nem a cobrança antiga sem registro');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000d2');
select is(public._pgtap_valores(), '[150]'::jsonb, 'a R2 vê só a dela');
reset role;
select public._pgtap_sem_login();
update public.controle_sessoes set data_recebimento = public._pgtap_ini() - interval '1 hour' where id = public._pgtap_sessao('a7b10000-0000-4000-8000-000000000002');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000d1');
set local role authenticated;
select is(public._pgtap_valores(), '[55]'::jsonb, 'o dinheiro que a R1 registrou e que entrou ontem sai do caixa dela: é o caixa do dia');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000a1');
select is(jsonb_array_length(public._pgtap_caixa()), 8, 'e do caixa do administrador também');
reset role;
select public._pgtap_sem_login();
update public.controle_sessoes set data_recebimento = now() where id = public._pgtap_sessao('a7b10000-0000-4000-8000-000000000002');

-- ═══ 6) Quem não usa o caixa e as outras clínicas ═══
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000b1');
set local role authenticated;
select throws_ok($$ select public.caixa_sessoes_do_dia() $$, '42501', 'so_administrador_ou_recepcao', 'o profissional da clínica não usa o caixa');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000e1');
select throws_ok($$ select public.caixa_sessoes_do_dia() $$, '42501', 'so_administrador_ou_recepcao', 'quem atende sozinho também não');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000f2');
select throws_ok($$ select public.caixa_sessoes_do_dia() $$, '42501', 'so_administrador_ou_recepcao', 'nem o profissional da outra clínica');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000c1');
select throws_ok($$ select public.caixa_sessoes_do_dia() $$, '42501', 'so_administrador_ou_recepcao', 'nem o cliente do portal');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000f1');
select is(public._pgtap_valores(), '[77, 100]'::jsonb, 'o administrador da outra clínica vê só o caixa dele (a antiga de 77 e a do F)');
reset role;
select public._pgtap_sem_login();
set local role anon;
select throws_ok($$ select public.caixa_sessoes_do_dia() $$, '42501', null, 'o visitante sem login não chama a função');
reset role;
select public._pgtap_sem_login();

-- ═══ 7) Agenda da clínica: o pago na sessão aparece como pago ═══
insert into public.vendas (terapeuta_id, paciente_id, cliente_nome, servico, quantidade, valor_unitario, valor_total, forma_pagamento, status, agendamento_id) values
  ('a7a10000-0000-4000-8000-0000000000b1', 'a7c10000-0000-4000-8000-00000000000c', 'Cliente Teste', 'Sessão', 1, 120, 120, 'pix', 'confirmado', 'a7b10000-0000-4000-8000-00000000000c');
insert into public.controle_sessoes (id, paciente_id, agendamento_id, terapeuta_id, data_sessao, status, valor_cobrado, status_pagamento, forma_pagamento, forma_recebimento, data_recebimento) values
  ('a7d10000-0000-4000-8000-0000000000c0', 'a7c10000-0000-4000-8000-00000000000c', 'a7b10000-0000-4000-8000-00000000000c', 'a7a10000-0000-4000-8000-0000000000b1', now() - interval '20 minutes', 'realizada', 50, 'pago', 'pix', 'pix', public._pgtap_ini() - interval '2 days');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select is(public._pgtap_ag('a7b10000-0000-4000-8000-000000000001'), '{"total": 180, "pendente": false}'::jsonb, 'o atendimento cobrado na sessão mostra "Pago R$ 180" (e não mais "Sem venda")');
select is(public._pgtap_ag('a7b10000-0000-4000-8000-000000000002') -> 'total', '200'::jsonb, 'também o cobrado pela recepção');
select is(public._pgtap_ag('a7b10000-0000-4000-8000-000000000007') -> 'total', '250'::jsonb, 'e o que o administrador cobrou');
select is(public._pgtap_ag('a7b10000-0000-4000-8000-000000000006'), '{"total": 900, "pendente": false}'::jsonb, 'o pacote continua como antes, pela venda: o valor não soma duas vezes (a sessão dele tem valor zero)');
select is(public._pgtap_ag('a7b10000-0000-4000-8000-000000000004') -> 'total', 'null'::jsonb, 'convênio marcado na sessão segue sem valor');
select is(public._pgtap_ag('a7b10000-0000-4000-8000-000000000005') -> 'total', 'null'::jsonb, 'sessão sem cobrança segue sem valor');
select is(public._pgtap_ag('a7b10000-0000-4000-8000-00000000000a') -> 'total', 'null'::jsonb, 'o atendimento que ninguém cobrou segue "Sem venda"');
select is(public._pgtap_ag('a7b10000-0000-4000-8000-00000000000b') -> 'total', 'null'::jsonb, 'valor ainda a receber na sessão não vira "Pago"');
select is(public._pgtap_ag('a7b10000-0000-4000-8000-00000000000d') -> 'total', 'null'::jsonb, 'convênio já pago em lote também não vira "Pago" na agenda');
select is(public._pgtap_ag('a7b10000-0000-4000-8000-00000000000c'), '{"total": 170, "pendente": false}'::jsonb, 'dado antigo com venda e sessão paga soma as duas (a agenda não tem corte por dia)');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000d1');
select is(public._pgtap_ag('a7b10000-0000-4000-8000-000000000001') -> 'total', '180'::jsonb, 'a recepção também vê o atendimento como pago');
reset role;
select public._pgtap_sem_login();

-- ═══ 8) O servidor recusa a venda de um atendimento já pago na sessão ═══
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select throws_ok($$ select public._pgtap_vender('a7a10000-0000-4000-8000-0000000000b1', 'a7c10000-0000-4000-8000-000000000001', 'a7b10000-0000-4000-8000-000000000001') $$, 'P0001', 'atendimento_ja_cobrado', 'o administrador não vende de novo um atendimento pago na sessão');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000d1');
select throws_ok($$ select public._pgtap_vender('a7a10000-0000-4000-8000-0000000000b1', 'a7c10000-0000-4000-8000-000000000002', 'a7b10000-0000-4000-8000-000000000002') $$, 'P0001', 'atendimento_ja_cobrado', 'a recepção também não (o caso do botão "Receber")');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000b1');
select throws_ok($$ select public._pgtap_vender('a7a10000-0000-4000-8000-0000000000b1', 'a7c10000-0000-4000-8000-000000000001', 'a7b10000-0000-4000-8000-000000000001', 'confirmado') $$, 'P0001', 'atendimento_ja_cobrado', 'nem o próprio profissional, mesmo "já pago"');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000b2');
select throws_ok($$ select public._pgtap_vender('a7a10000-0000-4000-8000-0000000000b2', 'a7c10000-0000-4000-8000-000000000003', 'a7b10000-0000-4000-8000-000000000003') $$, 'P0001', 'atendimento_ja_cobrado', 'vale para a sessão cobrada pela recepção em nome dele');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000e1');
select throws_ok($$ select public._pgtap_vender('a7a10000-0000-4000-8000-0000000000e1', 'a7c10000-0000-4000-8000-000000000008', 'a7b10000-0000-4000-8000-000000000008') $$, 'P0001', 'atendimento_ja_cobrado', 'e para quem atende sozinho');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000a1');
select throws_ok($$ select public._pgtap_vender('a7a10000-0000-4000-8000-0000000000a1', 'a7c10000-0000-4000-8000-000000000007', 'a7b10000-0000-4000-8000-000000000007') $$, 'P0001', 'atendimento_ja_cobrado', 'e para a sessão que o administrador atendeu');
select lives_ok($$ select public._pgtap_vender('a7a10000-0000-4000-8000-0000000000b1', 'a7c10000-0000-4000-8000-000000000004', 'a7b10000-0000-4000-8000-000000000004') $$, 'atendimento marcado como convênio ainda pode ter uma venda (não há dinheiro em dobro)');
select lives_ok($$ select public._pgtap_vender('a7a10000-0000-4000-8000-0000000000b1', 'a7c10000-0000-4000-8000-000000000005', 'a7b10000-0000-4000-8000-000000000005') $$, 'atendimento marcado "sem cobrança" também');
select lives_ok($$ select public._pgtap_vender('a7a10000-0000-4000-8000-0000000000b2', 'a7c10000-0000-4000-8000-00000000000b', 'a7b10000-0000-4000-8000-00000000000b') $$, 'e o que só tem valor a receber na sessão');
select lives_ok($$ select public._pgtap_vender('a7a10000-0000-4000-8000-0000000000b1', 'a7c10000-0000-4000-8000-00000000000a', 'a7b10000-0000-4000-8000-00000000000a') $$, 'o atendimento sem cobrança nenhuma recebe a venda normalmente');
select lives_ok($$ select public._pgtap_vender('a7a10000-0000-4000-8000-0000000000b1', 'a7c10000-0000-4000-8000-000000000004', 'a7b10000-0000-4000-8000-00000000000d') $$, 'o convênio já pago em lote também');
select lives_ok($$ select public._pgtap_vender('a7a10000-0000-4000-8000-0000000000b1', 'a7c10000-0000-4000-8000-000000000001', null) $$, 'venda sem atendimento (balcão, pacote) não é afetada');
select is(public._pgtap_ag('a7b10000-0000-4000-8000-00000000000a'), '{"total": 120, "pendente": true}'::jsonb, 'a venda nova aparece na agenda como "A receber"');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000b1');
select throws_ok($$ select public.registrar_cobranca_sessao('a7b10000-0000-4000-8000-00000000000a', 'avulsa', 120, 'pix', null, null, false) $$, 'P0001', 'ja_registrada', 'e agora a tela "Como foi a cobrança?" recusa cobrar esse atendimento de novo');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000a1');
select throws_ok($$ select public._pgtap_vender('a7a10000-0000-4000-8000-0000000000b2', 'a7c10000-0000-4000-8000-000000000003', 'a7b10000-0000-4000-8000-000000000001') $$, 'P0001', 'agendamento_de_outro_profissional', 'a trava antiga continua: venda de outro profissional para o atendimento não passa');
select throws_ok($$ select public._pgtap_vender('a7a10000-0000-4000-8000-0000000000b1', 'a7c10000-0000-4000-8000-000000000001', null, 'cancelado') $$, 'P0001', 'venda_nasce_cancelada', 'e a venda não nasce cancelada');
reset role;
select public._pgtap_sem_login();
select is((select count(*)::int from public.vendas where agendamento_id in
            ('a7b10000-0000-4000-8000-000000000001', 'a7b10000-0000-4000-8000-000000000002', 'a7b10000-0000-4000-8000-000000000003',
             'a7b10000-0000-4000-8000-000000000007', 'a7b10000-0000-4000-8000-000000000008')), 0, 'as vendas recusadas não deixaram nada gravado');
select is((select registrado_por from public.vendas where agendamento_id = 'a7b10000-0000-4000-8000-000000000004'), 'a7a10000-0000-4000-8000-0000000000a1'::uuid,
  'a venda aceita guarda quem registrou, como sempre');

-- ═══ 9) Etiqueta da nota: o id pode ser de uma venda ou de uma sessão paga ═══
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select lives_ok($$ select public.nota_anotar(public._pgtap_sessao('a7b10000-0000-4000-8000-000000000001'), '8001', public._pgtap_dia(0)) $$, 'o administrador anota a nota de uma sessão paga');
select lives_ok($$ select public.nota_nao_precisa((select id from public.vendas where agendamento_id = 'a7b10000-0000-4000-8000-000000000006'), 'outro') $$, 'e marca "não precisa" na venda do pacote');
select is(jsonb_array_length(public._pgtap_notas(array[public._pgtap_sessao('a7b10000-0000-4000-8000-000000000001'), (select id from public.vendas where agendamento_id = 'a7b10000-0000-4000-8000-000000000006'), public._pgtap_sessao('a7b10000-0000-4000-8000-000000000002')])), 2,
  'a lista das etiquetas devolve as duas anotações, da sessão e da venda; a sessão sem anotação fica de fora');
select is(public._pgtap_notas(array[public._pgtap_sessao('a7b10000-0000-4000-8000-000000000001')]) -> 0 ->> 'venda_id', public._pgtap_sessao('a7b10000-0000-4000-8000-000000000001')::text, 'a primeira coluna leva o id que foi pedido (o da sessão)');
select is(public._pgtap_notas(array[public._pgtap_sessao('a7b10000-0000-4000-8000-000000000001')]) -> 0 ->> 'numero_nota', '8001', 'com o número da nota');
select is(public._pgtap_notas(array[(select id from public.vendas where agendamento_id = 'a7b10000-0000-4000-8000-000000000006')]) -> 0 ->> 'situacao', 'nao_precisa', 'e a venda continua devolvendo a dela, como antes');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000b1');
select is(public._pgtap_notas(array[public._pgtap_sessao('a7b10000-0000-4000-8000-000000000001')]), '[]'::jsonb, 'o profissional da clínica não recebe anotação de nota, nem da própria sessão');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000d1');
select is(public._pgtap_notas(array[public._pgtap_sessao('a7b10000-0000-4000-8000-000000000001')]), '[]'::jsonb, 'a recepção também não');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000e1');
select is(public._pgtap_notas(array[public._pgtap_sessao('a7b10000-0000-4000-8000-000000000001')]), '[]'::jsonb, 'quem atende sozinho não recebe a anotação da sessão da clínica');
select lives_ok($$ select public.nota_anotar(public._pgtap_sessao('a7b10000-0000-4000-8000-000000000008'), '9001', public._pgtap_dia(0)) $$, 'mas anota a nota da própria sessão');
select is(jsonb_array_length(public._pgtap_notas(array[public._pgtap_sessao('a7b10000-0000-4000-8000-000000000008')])), 1, 'e recebe a anotação dela');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000a1');
select is(public._pgtap_notas(array[public._pgtap_sessao('a7b10000-0000-4000-8000-000000000008')]), '[]'::jsonb, 'o administrador da clínica não recebe a anotação da sessão de quem atende sozinho');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000f1');
select is(public._pgtap_notas(array[public._pgtap_sessao('a7b10000-0000-4000-8000-000000000001')]), '[]'::jsonb, 'nem o administrador da outra clínica recebe a da clínica 1');
select public._pgtap_eu('a7a10000-0000-4000-8000-0000000000a1');
select throws_ok($$ select * from public.notas_das_vendas(array(select gen_random_uuid() from generate_series(1, 501))) $$, '22023', 'lista_grande_demais', 'o limite de 500 ids por chamada continua');
reset role;
select public._pgtap_sem_login();

-- ═══ 10) Apagar a sessão leva o registro junto ═══
delete from public.controle_sessoes where id = public._pgtap_sessao('a7b10000-0000-4000-8000-000000000007');
select is((select count(*)::int from public.sessoes_cobranca_registro where registrado_por = 'a7a10000-0000-4000-8000-0000000000a1'), 0, 'desmarcar o atendimento (a sessão some) leva o registro de quem cobrou junto');

select * from finish();
rollback;
