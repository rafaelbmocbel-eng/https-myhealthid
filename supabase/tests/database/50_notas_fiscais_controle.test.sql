-- Controle das notas fiscais do mês: só o administrador da clínica (ou quem atende sozinho) lê e anota as cobranças pagas; o app
-- não emite nem confere a nota; o CPF do cliente só sai na planilha da contabilidade, com registro de quem baixou.
--   A = administrador (atende) da clínica 1.  B = profissional da clínica 1.  R = recepção da clínica 1.
--   S = profissional que atende sozinho.  E = administrador da clínica 2.  F = profissional da clínica 2.
--   C = cliente com conta no portal.  T = profissional solo só dos testes do lembrete da tela Hoje (vendas relativas a hoje).
-- Vendas de dezembro de 2026 (horário de Brasília): V1, V2, V3 e V7 entram; V4 a receber, V5 cancelada e V6 de valor zero ficam fora;
-- V8 (30/11 23:59) é de novembro e V9 (01/01 00:00) é de janeiro; V10 é do S e V11 da clínica 2.
begin;
select plan(117);

create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;
create function public._pgtap_item(mes date, venda uuid) returns jsonb language sql as $$
  select e from jsonb_array_elements(public.notas_do_mes(mes) -> 'itens') e where e ->> 'venda_id' = venda::text $$;
create function public._pgtap_numeros(mes date) returns jsonb language sql as $$
  select coalesce(jsonb_agg(e -> 'numero'), '[]'::jsonb) from jsonb_array_elements(public.notas_do_mes(mes) -> 'itens') e $$;
-- Data da nota relativa a hoje: a regra recusa data no futuro, então o teste não pode depender do dia em que roda.
create function public._pgtap_dia(n int) returns date language sql as $$ select (now() at time zone 'America/Sao_Paulo')::date - n $$;
create function public._pgtap_afetadas(comando text) returns int language plpgsql as $$
declare n int;
begin
  execute 'with x as (' || comando || ' returning 1) select count(*) from x' into n;
  return n;
end $$;

insert into auth.users (id, email) values
  ('a5a10000-0000-4000-8000-0000000000a1', 'admin.a@teste.invalid'),
  ('a5a10000-0000-4000-8000-0000000000b1', 'prof.b@teste.invalid'),
  ('a5a10000-0000-4000-8000-0000000000d1', 'recepcao.r@teste.invalid'),
  ('a5a10000-0000-4000-8000-0000000000e1', 'solo.s@teste.invalid'),
  ('a5a10000-0000-4000-8000-0000000000f1', 'admin.e@teste.invalid'),
  ('a5a10000-0000-4000-8000-0000000000f2', 'prof.f@teste.invalid'),
  ('a5a10000-0000-4000-8000-0000000000c1', 'cliente.c@teste.invalid'),
  ('a5a10000-0000-4000-8000-0000000000a2', 'solo.t@teste.invalid');
insert into public.profiles (user_id, nome, sobrenome) values
  ('a5a10000-0000-4000-8000-0000000000a1', 'Ana', 'Administradora'),
  ('a5a10000-0000-4000-8000-0000000000b1', 'Bruno', 'Profissional'),
  ('a5a10000-0000-4000-8000-0000000000e1', 'Sara', 'Solo'),
  ('a5a10000-0000-4000-8000-0000000000a2', 'Tiago', 'Solo')
  on conflict (user_id) do update set nome = excluded.nome, sobrenome = excluded.sobrenome;

insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende) values
  ('a5f10000-0000-4000-8000-000000000001', 'a5a10000-0000-4000-8000-0000000000a1', 'Clínica Teste Um', true, true),
  ('a5f10000-0000-4000-8000-000000000002', 'a5a10000-0000-4000-8000-0000000000f1', 'Clínica Teste Dois', true, true);
insert into public.clinica_membros (clinica_id, user_id, papel, status) values
  ('a5f10000-0000-4000-8000-000000000001', 'a5a10000-0000-4000-8000-0000000000a1', 'dono', 'ativo'),
  ('a5f10000-0000-4000-8000-000000000001', 'a5a10000-0000-4000-8000-0000000000b1', 'profissional', 'ativo'),
  ('a5f10000-0000-4000-8000-000000000001', 'a5a10000-0000-4000-8000-0000000000d1', 'recepcao', 'ativo'),
  ('a5f10000-0000-4000-8000-000000000002', 'a5a10000-0000-4000-8000-0000000000f1', 'dono', 'ativo'),
  ('a5f10000-0000-4000-8000-000000000002', 'a5a10000-0000-4000-8000-0000000000f2', 'profissional', 'ativo');

insert into public.pacientes (id, terapeuta_id, nome, sobrenome, lgpd_versao, cpf) values
  ('a5c10000-0000-4000-8000-000000000001', 'a5a10000-0000-4000-8000-0000000000b1', 'Paciente', 'Um', '1.1', '529.982.247-25'),
  ('a5c10000-0000-4000-8000-000000000002', 'a5a10000-0000-4000-8000-0000000000e1', 'Paciente', 'Dois', '1.1', '11144477735'),
  ('a5c10000-0000-4000-8000-000000000003', 'a5a10000-0000-4000-8000-0000000000a1', 'Paciente', 'Tres', '1.1', null),
  ('a5c10000-0000-4000-8000-000000000004', 'a5a10000-0000-4000-8000-0000000000f2', 'Paciente', 'Quatro', '1.1', '390.533.447-05');

insert into public.vendas (id, terapeuta_id, paciente_id, cliente_nome, servico, quantidade, valor_unitario, valor_total, forma_pagamento, status, data_venda, numero, motivo_cancelamento) values
  ('a5b10000-0000-4000-8000-000000000001', 'a5a10000-0000-4000-8000-0000000000b1', 'a5c10000-0000-4000-8000-000000000001', 'Paciente Um', 'Sessão avulsa', 1, 150, 150, 'pix', 'confirmado', '2026-12-05 15:00:00-03', 1001, null),
  ('a5b10000-0000-4000-8000-000000000002', 'a5a10000-0000-4000-8000-0000000000a1', 'a5c10000-0000-4000-8000-000000000003', null, 'Pacote de 10 sessões', 1, 1200, 1200, 'cartao', 'confirmado', '2026-12-10 12:00:00-03', 1002, null),
  ('a5b10000-0000-4000-8000-000000000003', 'a5a10000-0000-4000-8000-0000000000b1', null, 'Cliente avulso', 'Sessão avulsa', 1, 150, 150, 'dinheiro', 'confirmado', '2026-12-31 23:59:00-03', 1003, null),
  ('a5b10000-0000-4000-8000-000000000004', 'a5a10000-0000-4000-8000-0000000000b1', 'a5c10000-0000-4000-8000-000000000001', 'Paciente Um', 'Sessão avulsa', 1, 150, 150, 'pix', 'pendente', '2026-12-20 10:00:00-03', 1004, null),
  ('a5b10000-0000-4000-8000-000000000005', 'a5a10000-0000-4000-8000-0000000000b1', 'a5c10000-0000-4000-8000-000000000001', 'Paciente Um', 'Sessão avulsa', 1, 150, 150, 'pix', 'confirmado', '2026-12-21 10:00:00-03', 1005, null),
  ('a5b10000-0000-4000-8000-000000000006', 'a5a10000-0000-4000-8000-0000000000b1', 'a5c10000-0000-4000-8000-000000000001', 'Paciente Um', 'Cortesia', 1, 0, 0, 'pix', 'confirmado', '2026-12-22 10:00:00-03', 1006, null),
  ('a5b10000-0000-4000-8000-000000000007', 'a5a10000-0000-4000-8000-0000000000b1', 'a5c10000-0000-4000-8000-000000000001', 'Paciente Um', 'Sessão avulsa', 1, 150, 150, 'pix', 'confirmado', '2026-12-01 00:00:00-03', 1007, null),
  ('a5b10000-0000-4000-8000-000000000008', 'a5a10000-0000-4000-8000-0000000000b1', 'a5c10000-0000-4000-8000-000000000001', 'Paciente Um', 'Sessão avulsa', 1, 150, 150, 'pix', 'confirmado', '2026-11-30 23:59:00-03', 1008, null),
  ('a5b10000-0000-4000-8000-000000000009', 'a5a10000-0000-4000-8000-0000000000b1', 'a5c10000-0000-4000-8000-000000000001', 'Paciente Um', 'Sessão avulsa', 1, 150, 150, 'pix', 'confirmado', '2027-01-01 00:00:00-03', 1009, null),
  ('a5b10000-0000-4000-8000-00000000000a', 'a5a10000-0000-4000-8000-0000000000e1', 'a5c10000-0000-4000-8000-000000000002', 'Paciente Dois', 'Sessão avulsa', 1, 200, 200, 'pix', 'confirmado', '2026-12-12 09:00:00-03', 1010, null),
  ('a5b10000-0000-4000-8000-00000000000b', 'a5a10000-0000-4000-8000-0000000000f2', 'a5c10000-0000-4000-8000-000000000004', 'Paciente Quatro', 'Sessão avulsa', 1, 100, 100, 'pix', 'confirmado', '2026-12-15 09:00:00-03', 1011, null);

update public.vendas set status = 'cancelado', motivo_cancelamento = 'Lançada por engano' where numero = 1005;

-- Vendas do T, relativas a hoje (no horário de Brasília): T1 e T5 neste mês, T2 no mês passado, T3 dois meses atrás, T4 a receber.
insert into public.vendas (id, terapeuta_id, servico, quantidade, valor_unitario, valor_total, status, data_venda, numero) values
  ('a5b20000-0000-4000-8000-000000000001', 'a5a10000-0000-4000-8000-0000000000a2', 'Sessão avulsa', 1, 100, 100, 'confirmado', now(), 2001),
  ('a5b20000-0000-4000-8000-000000000002', 'a5a10000-0000-4000-8000-0000000000a2', 'Sessão avulsa', 1, 200, 200, 'confirmado',
     (date_trunc('month', now() at time zone 'America/Sao_Paulo') - interval '10 days') at time zone 'America/Sao_Paulo', 2002),
  ('a5b20000-0000-4000-8000-000000000003', 'a5a10000-0000-4000-8000-0000000000a2', 'Sessão avulsa', 1, 300, 300, 'confirmado',
     (date_trunc('month', now() at time zone 'America/Sao_Paulo') - interval '40 days') at time zone 'America/Sao_Paulo', 2003),
  ('a5b20000-0000-4000-8000-000000000004', 'a5a10000-0000-4000-8000-0000000000a2', 'Sessão avulsa', 1, 50, 50, 'pendente', now(), 2004),
  ('a5b20000-0000-4000-8000-000000000005', 'a5a10000-0000-4000-8000-0000000000a2', 'Sessão avulsa', 1, 25, 25, 'confirmado', now(), 2005);

-- ═══ 1) Permissões ═══
select is(
  (select count(*)::int from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('notas_do_mes', 'nota_anotar', 'nota_nao_precisa', 'nota_desfazer', 'notas_das_vendas', 'notas_pendentes_resumo', 'notas_planilha')
      and has_function_privilege('anon', p.oid, 'execute')),
  0, 'visitante sem login não executa nenhuma das 7 funções das notas');
select is(
  (select count(*)::int from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('notas_do_mes', 'nota_anotar', 'nota_nao_precisa', 'nota_desfazer', 'notas_das_vendas', 'notas_pendentes_resumo', 'notas_planilha')
      and has_function_privilege('authenticated', p.oid, 'execute')),
  7, 'usuário logado executa as 7 funções (quem pode usar é decidido por dentro)');
select is(
  (select count(*)::int from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('_notas_primeiro_dia', '_notas_itens', '_nota_venda_do_emissor')
      and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))),
  0, 'as peças internas não são chamadas pela API');
select ok(
  not has_table_privilege('authenticated', 'public.vendas_nota', 'select') and not has_table_privilege('authenticated', 'public.vendas_nota', 'insert')
  and not has_table_privilege('authenticated', 'public.vendas_nota', 'update') and not has_table_privilege('authenticated', 'public.vendas_nota', 'delete'),
  'usuário logado não mexe na tabela das notas direto');
select ok(
  not has_table_privilege('anon', 'public.vendas_nota', 'select') and not has_table_privilege('anon', 'public.vendas_nota', 'insert')
  and not has_table_privilege('anon', 'public.vendas_nota', 'update') and not has_table_privilege('anon', 'public.vendas_nota', 'delete'),
  'visitante não mexe na tabela das notas');
select ok(
  has_table_privilege('authenticated', 'public.notas_planilhas_baixadas', 'select') and not has_table_privilege('authenticated', 'public.notas_planilhas_baixadas', 'insert')
  and not has_table_privilege('authenticated', 'public.notas_planilhas_baixadas', 'update') and not has_table_privilege('authenticated', 'public.notas_planilhas_baixadas', 'delete'),
  'usuário logado só lê o registro de planilhas baixadas');
select ok(
  not has_table_privilege('anon', 'public.notas_planilhas_baixadas', 'select') and not has_table_privilege('anon', 'public.notas_planilhas_baixadas', 'insert'),
  'visitante não lê o registro de planilhas baixadas');

-- ═══ 2) O administrador vê a clínica toda; quem atende sozinho vê só o seu ═══
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select is(public._pgtap_numeros('2026-12-01'), '[1007, 1001, 1002, 1003]'::jsonb,
  'dezembro do administrador: só as pagas com valor, da clínica, da mais antiga para a mais nova');
select is(public._pgtap_item('2026-12-01', 'a5b10000-0000-4000-8000-00000000000a'), null,
  'a venda de quem atende sozinho não aparece para o administrador da clínica');
select is(public._pgtap_item('2026-12-01', 'a5b10000-0000-4000-8000-00000000000b'), null,
  'a venda da outra clínica não aparece');
select is(public._pgtap_numeros('2026-11-01'), '[1008]'::jsonb, '30/11 às 23:59 é de novembro (horário de Brasília)');
select is(public._pgtap_numeros('2027-01-01'), '[1009]'::jsonb, '01/01 à meia-noite é de janeiro, e 31/12 às 23:59 fica em dezembro');
select is(public.notas_do_mes('2026-12-17') ->> 'mes', '2026-12-01', 'qualquer dia do mês vale: a tela recebe o primeiro dia');
select is(public.notas_do_mes('2026-12-01') -> 'a_receber', '{"qtd": 1, "valor": 150}'::jsonb, 'as cobranças a receber do mês vêm contadas à parte');
select is(public.notas_do_mes('2026-12-01') ->> 'clinica_toda', 'true', 'o administrador vê a clínica toda');
select is(upper(public._pgtap_item('2026-12-01', 'a5b10000-0000-4000-8000-000000000002') ->> 'cliente'), 'PACIENTE TRES',
  'sem nome na venda, vale o nome do cadastro do cliente');
select is(public._pgtap_item('2026-12-01', 'a5b10000-0000-4000-8000-000000000001') ->> 'profissional', 'Bruno Profissional',
  'o nome de quem atendeu vem junto');
select ok(position('cpf' in public.notas_do_mes('2026-12-01')::text) = 0, 'a lista do mês nunca leva o CPF do cliente');
select throws_ok($$ select public.notas_do_mes(null) $$, '22023', 'mes_invalido', 'mês vazio é recusado');
select throws_ok($$ select public.notas_do_mes('1999-01-01') $$, '22023', 'mes_invalido', 'mês absurdo é recusado');

select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000e1');
select is(public._pgtap_numeros('2026-12-01'), '[1010]'::jsonb, 'quem atende sozinho vê só as próprias vendas');
select is(public.notas_do_mes('2026-12-01') ->> 'clinica_toda', 'false', 'quem atende sozinho não é a clínica toda');
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000f1');
select is(public._pgtap_numeros('2026-12-01'), '[1011]'::jsonb, 'o administrador da outra clínica vê só a clínica dele');

-- ═══ 3) Quem não cuida das notas não lê nem grava ═══
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000b1');
select throws_ok($$ select public.notas_do_mes('2026-12-01') $$, '42501', 'so_o_administrador', 'profissional da clínica não lê as notas');
select throws_ok($$ select public.nota_anotar('a5b10000-0000-4000-8000-000000000001', '1', public._pgtap_dia(1)) $$, '42501', 'so_o_administrador', 'profissional da clínica não anota nota');
select throws_ok($$ select public.nota_desfazer('a5b10000-0000-4000-8000-000000000001') $$, '42501', 'so_o_administrador', 'profissional da clínica não desfaz nota');
select is(public.notas_pendentes_resumo() ->> 'iniciou', 'false', 'profissional da clínica não recebe o lembrete');
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000d1');
select throws_ok($$ select public.notas_do_mes('2026-12-01') $$, '42501', 'so_o_administrador', 'recepção não lê as notas');
select throws_ok($$ select public.nota_nao_precisa('a5b10000-0000-4000-8000-000000000001', 'outro') $$, '42501', 'so_o_administrador', 'recepção não marca "não precisa"');
select throws_ok($$ select public.notas_planilha('2026-12-01') $$, '42501', 'so_o_administrador', 'recepção não baixa a planilha');
select is(public.notas_pendentes_resumo() -> 'meses', '[]'::jsonb, 'recepção não recebe o lembrete');
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000c1');
select is(public._pgtap_numeros('2026-12-01'), '[]'::jsonb, 'cliente do portal não vê nenhuma cobrança');
select throws_ok($$ select public.nota_anotar('a5b10000-0000-4000-8000-000000000001', '1', public._pgtap_dia(1)) $$, 'P0001', 'venda_nao_encontrada', 'cliente do portal não anota nota');
select throws_ok($$ select public.notas_planilha('2026-12-01') $$, 'P0001', 'nada_para_baixar', 'cliente do portal não baixa nada');
reset role;
select is((select count(*)::int from public.notas_planilhas_baixadas), 0, 'nenhuma planilha foi baixada até aqui: quem não pode não deixa registro');

-- ═══ 4) Anotar nota ═══
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select lives_ok($$ select public.nota_anotar('a5b10000-0000-4000-8000-000000000001', '  1042  ', public._pgtap_dia(1), '  emitida pela contabilidade  ') $$,
  'o administrador anota a nota de uma venda de outro profissional da clínica');
select is(public._pgtap_item('2026-12-01', 'a5b10000-0000-4000-8000-000000000001') ->> 'situacao', 'emitida', 'a cobrança passa a "emitida"');
select is(public._pgtap_item('2026-12-01', 'a5b10000-0000-4000-8000-000000000001') ->> 'numero_nota', '1042', 'o número guardado vem sem os espaços');
select is(public._pgtap_item('2026-12-01', 'a5b10000-0000-4000-8000-000000000001') ->> 'data_emissao', public._pgtap_dia(1)::text, 'a data da nota fica guardada');
select is(public._pgtap_item('2026-12-01', 'a5b10000-0000-4000-8000-000000000001') ->> 'observacao', 'emitida pela contabilidade', 'a observação fica guardada sem os espaços');
select is(public._pgtap_item('2026-12-01', 'a5b10000-0000-4000-8000-000000000007') ->> 'situacao', 'falta', 'sem anotação a cobrança está em "falta"');
select throws_ok($$ select public.nota_anotar('a5b10000-0000-4000-8000-000000000007', null, public._pgtap_dia(1)) $$, '22023', 'numero_nota_invalido', 'número vazio é recusado');
select throws_ok($$ select public.nota_anotar('a5b10000-0000-4000-8000-000000000007', '   ', public._pgtap_dia(1)) $$, '22023', 'numero_nota_invalido', 'número só com espaços é recusado');
select throws_ok($$ select public.nota_anotar('a5b10000-0000-4000-8000-000000000007', repeat('9', 41), public._pgtap_dia(1)) $$, '22023', 'numero_nota_invalido', 'número com mais de 40 letras é recusado');
select lives_ok($$ select public.nota_anotar('a5b10000-0000-4000-8000-000000000003', repeat('9', 40), public._pgtap_dia(1), repeat('x', 300)) $$, 'número de 40 letras e observação de 300 passam');
select throws_ok($$ select public.nota_anotar('a5b10000-0000-4000-8000-000000000007', '1', public._pgtap_dia(1), repeat('x', 301)) $$, '22023', 'observacao_longa', 'observação com mais de 300 letras é recusada');
select throws_ok($$ select public.nota_anotar('a5b10000-0000-4000-8000-000000000007', '1', null) $$, '22023', 'data_nota_invalida', 'data vazia é recusada');
select throws_ok($$ select public.nota_anotar('a5b10000-0000-4000-8000-000000000007', '1', public._pgtap_dia(-2)) $$, '22023', 'data_nota_invalida', 'data no futuro é recusada');
select throws_ok($$ select public.nota_anotar('a5b10000-0000-4000-8000-000000000007', '1', '1999-12-31') $$, '22023', 'data_nota_invalida', 'data absurda é recusada');
select lives_ok($$ select public.nota_anotar('a5b10000-0000-4000-8000-000000000003', '77', public._pgtap_dia(0)) $$, 'a data de hoje vale');
select throws_ok($$ select public.nota_anotar('a5b10000-0000-4000-8000-000000000004', '1', public._pgtap_dia(1)) $$, 'P0001', 'venda_nao_paga', 'venda a receber não recebe nota');
select throws_ok($$ select public.nota_anotar('a5b10000-0000-4000-8000-000000000005', '1', public._pgtap_dia(1)) $$, 'P0001', 'venda_nao_paga', 'venda cancelada não recebe nota');
select throws_ok($$ select public.nota_anotar('a5b10000-0000-4000-8000-00000000000a', '1', public._pgtap_dia(1)) $$, 'P0001', 'venda_nao_encontrada', 'não anota nota na venda de quem atende sozinho');
select throws_ok($$ select public.nota_anotar('a5b10000-0000-4000-8000-00000000000b', '1', public._pgtap_dia(1)) $$, 'P0001', 'venda_nao_encontrada', 'não anota nota na venda da outra clínica');
select throws_ok($$ select public.nota_anotar('a5b10000-0000-4000-8000-0000000000ff', '1', public._pgtap_dia(1)) $$, 'P0001', 'venda_nao_encontrada', 'venda que não existe dá o mesmo aviso');
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000e1');
select throws_ok($$ select public.nota_anotar('a5b10000-0000-4000-8000-000000000001', '1', public._pgtap_dia(1)) $$, 'P0001', 'venda_nao_encontrada', 'quem atende sozinho não anota nota na venda da clínica');
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000f1');
select throws_ok($$ select public.nota_anotar('a5b10000-0000-4000-8000-000000000001', '1', public._pgtap_dia(1)) $$, 'P0001', 'venda_nao_encontrada', 'o administrador de outra clínica não anota nota na venda desta');
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000a1');
select lives_ok($$ select public.nota_anotar('a5b10000-0000-4000-8000-000000000001', '1043', public._pgtap_dia(2)) $$, 'a nota pode ser corrigida');
select is(public._pgtap_item('2026-12-01', 'a5b10000-0000-4000-8000-000000000001') ->> 'numero_nota', '1043', 'o número corrigido vale');
select is(public._pgtap_item('2026-12-01', 'a5b10000-0000-4000-8000-000000000001') -> 'observacao', null, 'a observação antiga sai quando a correção não traz outra');
reset role;
select is((select marcado_por from public.vendas_nota where venda_id = 'a5b10000-0000-4000-8000-000000000001'), 'a5a10000-0000-4000-8000-0000000000a1'::uuid,
  'fica guardado quem anotou');

-- ═══ 5) "Não precisa de nota" e desfazer ═══
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select lives_ok($$ select public.nota_nao_precisa('a5b10000-0000-4000-8000-000000000002', 'ja_coberta') $$, 'o administrador marca "já coberta por outra nota"');
select is(public._pgtap_item('2026-12-01', 'a5b10000-0000-4000-8000-000000000002') ->> 'situacao', 'nao_precisa', 'a cobrança passa a "não precisa"');
select is(public._pgtap_item('2026-12-01', 'a5b10000-0000-4000-8000-000000000002') ->> 'motivo', 'ja_coberta', 'o motivo fica guardado');
select throws_ok($$ select public.nota_nao_precisa('a5b10000-0000-4000-8000-000000000007', 'qualquer') $$, '22023', 'motivo_invalido', 'motivo fora da lista é recusado');
select throws_ok($$ select public.nota_nao_precisa('a5b10000-0000-4000-8000-000000000007', null) $$, '22023', 'motivo_invalido', 'motivo vazio é recusado');
select throws_ok($$ select public.nota_nao_precisa('a5b10000-0000-4000-8000-000000000004', 'outro') $$, 'P0001', 'venda_nao_paga', 'venda a receber não vira "não precisa"');
select throws_ok($$ select public.nota_nao_precisa('a5b10000-0000-4000-8000-00000000000a', 'outro') $$, 'P0001', 'venda_nao_encontrada', 'não marca "não precisa" na venda de outra pessoa');
select lives_ok($$ select public.nota_nao_precisa('a5b10000-0000-4000-8000-000000000001', 'outro') $$, 'trocar de "com nota" para "não precisa" vale');
reset role;
select ok((select numero_nota is null and data_emissao is null and observacao is null and motivo = 'outro'
             from public.vendas_nota where venda_id = 'a5b10000-0000-4000-8000-000000000001'),
  'ao trocar para "não precisa" o número, a data e a observação da nota saem');
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select lives_ok($$ select public.nota_anotar('a5b10000-0000-4000-8000-000000000001', '1044', public._pgtap_dia(3)) $$, 'trocar de "não precisa" para "com nota" vale');
reset role;
select ok((select motivo is null and situacao = 'emitida' from public.vendas_nota where venda_id = 'a5b10000-0000-4000-8000-000000000001'),
  'ao trocar para "com nota" o motivo sai');
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select lives_ok($$ select public.nota_desfazer('a5b10000-0000-4000-8000-000000000002') $$, 'desfazer volta a cobrança para "falta"');
select is(public._pgtap_item('2026-12-01', 'a5b10000-0000-4000-8000-000000000002') ->> 'situacao', 'falta', 'a cobrança desfeita está em "falta"');
select lives_ok($$ select public.nota_desfazer('a5b10000-0000-4000-8000-000000000002') $$, 'desfazer de novo não dá erro');
select throws_ok($$ select public.nota_desfazer('a5b10000-0000-4000-8000-00000000000a') $$, 'P0001', 'venda_nao_encontrada', 'não desfaz a nota de outra pessoa');
reset role;
insert into public.vendas_nota (venda_id, situacao, motivo) values ('a5b10000-0000-4000-8000-000000000005', 'nao_precisa', 'outro');
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select lives_ok($$ select public.nota_desfazer('a5b10000-0000-4000-8000-000000000005') $$, 'dá para desfazer a anotação de uma venda que depois foi cancelada');
reset role;
select is((select count(*)::int from public.vendas_nota where venda_id = 'a5b10000-0000-4000-8000-000000000005'), 0, 'e a anotação some');

-- ═══ 6) Etiqueta em "Minhas vendas" ═══
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select lives_ok($$ select public.nota_nao_precisa('a5b10000-0000-4000-8000-000000000002', 'combinado_contabilidade') $$, 'o administrador marca outra cobrança');
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000e1');
select lives_ok($$ select public.nota_anotar('a5b10000-0000-4000-8000-00000000000a', '9001', public._pgtap_dia(1)) $$, 'quem atende sozinho anota a nota da própria venda');
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000f1');
select lives_ok($$ select public.nota_nao_precisa('a5b10000-0000-4000-8000-00000000000b', 'outro') $$, 'o administrador da outra clínica marca a venda dele');
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000a1');
select is(
  (select coalesce(jsonb_agg(venda_id order by venda_id), '[]'::jsonb) from public.notas_das_vendas(array[
     'a5b10000-0000-4000-8000-000000000001', 'a5b10000-0000-4000-8000-000000000002', 'a5b10000-0000-4000-8000-000000000007',
     'a5b10000-0000-4000-8000-00000000000a', 'a5b10000-0000-4000-8000-00000000000b']::uuid[])),
  '["a5b10000-0000-4000-8000-000000000001", "a5b10000-0000-4000-8000-000000000002"]'::jsonb,
  'só voltam as anotações das vendas de quem emite; as de outras pessoas e as sem anotação ficam de fora');
select is((select count(*)::int from public.notas_das_vendas(array[]::uuid[])), 0, 'lista vazia, resposta vazia');
select throws_ok($$ select * from public.notas_das_vendas(array(select gen_random_uuid() from generate_series(1, 501))) $$, '22023', 'lista_grande_demais', 'lista com mais de 500 vendas é recusada');
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000b1');
select is((select count(*)::int from public.notas_das_vendas(array['a5b10000-0000-4000-8000-000000000001']::uuid[])), 0, 'profissional da clínica não recebe anotação nenhuma');
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000e1');
select is((select jsonb_agg(venda_id) from public.notas_das_vendas(array['a5b10000-0000-4000-8000-000000000001', 'a5b10000-0000-4000-8000-00000000000a']::uuid[])),
  '["a5b10000-0000-4000-8000-00000000000a"]'::jsonb, 'quem atende sozinho recebe só a anotação da própria venda');
reset role;

-- ═══ 7) Lembrete na tela Hoje ═══
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000a2');
set local role authenticated;
select is(public.notas_pendentes_resumo(), '{"iniciou": false, "meses": []}'::jsonb, 'quem ainda não anotou nenhuma nota não recebe lembrete');
select lives_ok($$ select public.nota_anotar('a5b20000-0000-4000-8000-000000000005', '5', public._pgtap_dia(0)) $$, 'T anota a primeira nota');
select is(public.notas_pendentes_resumo(),
  jsonb_build_object('iniciou', true, 'meses', jsonb_build_array(
    jsonb_build_object('mes', to_char(date_trunc('month', now() at time zone 'America/Sao_Paulo') - interval '1 month', 'YYYY-MM-DD'), 'qtd', 1, 'valor', 200),
    jsonb_build_object('mes', to_char(date_trunc('month', now() at time zone 'America/Sao_Paulo'), 'YYYY-MM-DD'), 'qtd', 1, 'valor', 100))),
  'depois da primeira nota, o lembrete conta só este mês e o passado: sem nota, pagas, de valor; a de dois meses atrás e a a receber ficam fora');
select lives_ok($$ select public.nota_nao_precisa('a5b20000-0000-4000-8000-000000000001', 'valor_devolvido') $$, 'T marca a venda de hoje como "não precisa"');
select lives_ok($$ select public.nota_nao_precisa('a5b20000-0000-4000-8000-000000000002', 'ja_coberta') $$, 'T marca a venda do mês passado como "não precisa"');
select is(public.notas_pendentes_resumo(), '{"iniciou": true, "meses": []}'::jsonb, 'sem cobranças faltando, o lembrete não traz mês nenhum');
reset role;

-- ═══ 8) Planilha da contabilidade e registro de downloads ═══
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select is(jsonb_array_length(public.notas_planilha('2026-12-01') -> 'itens'), 4, 'a planilha traz as 4 cobranças pagas do mês');
select is(public.notas_planilha('2026-12-01') ->> 'nome', 'Clínica Teste Um', 'a planilha traz o nome da clínica');
select ok(position('cpf' in (public.notas_planilha('2026-12-01') -> 'itens')::text) = 0, 'sem ligar a opção, o CPF não sai');
reset role;
select is((select count(*)::int from public.notas_planilhas_baixadas
            where baixado_por = 'a5a10000-0000-4000-8000-0000000000a1' and mes = '2026-12-01' and not incluiu_cpf and not somente_faltando
              and qtd_linhas = 4 and profissional_id is null),
  3, 'cada chamada ficou registrada com quem baixou, o mês, as opções e quantas linhas');
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select is((select e ->> 'cpf' from jsonb_array_elements(public.notas_planilha('2026-12-01', null, false, true) -> 'itens') e where e ->> 'numero' = '1001'),
  '52998224725', 'ligando a opção, o CPF do cadastro do cliente vai na linha dele (o banco guarda só os números)');
select is((select count(*)::int from jsonb_array_elements(public.notas_planilha('2026-12-01', null, false, true) -> 'itens') e where e ? 'cpf'), 2,
  'só as duas vendas do cliente com CPF levam o CPF; cliente sem CPF no cadastro e venda sem cliente ficam sem');
reset role;
select is((select count(*)::int from public.notas_planilhas_baixadas where baixado_por = 'a5a10000-0000-4000-8000-0000000000a1' and incluiu_cpf), 2,
  'as duas chamadas com CPF ficaram registradas como "com CPF"');
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select is((select jsonb_agg(e -> 'numero' order by e ->> 'numero') from jsonb_array_elements(public.notas_planilha('2026-12-01', null, true, false) -> 'itens') e),
  '[1007]'::jsonb, 'só as que faltam nota: a com nota e a marcada "não precisa" não entram');
select is((select jsonb_agg(e -> 'numero' order by e ->> 'numero') from jsonb_array_elements(public.notas_planilha('2026-12-01', 'a5a10000-0000-4000-8000-0000000000b1') -> 'itens') e),
  '[1001, 1003, 1007]'::jsonb, 'filtrando por profissional, só as dele');
select throws_ok($$ select public.notas_planilha('2025-01-01') $$, 'P0001', 'nada_para_baixar', 'mês sem cobranças não gera planilha');
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000e1');
select is((select e ->> 'cpf' from jsonb_array_elements(public.notas_planilha('2026-12-01', null, false, true) -> 'itens') e), '11144477735',
  'quem atende sozinho baixa a planilha das próprias vendas, com o CPF como está no cadastro');
select is(public.notas_planilha('2026-12-01') ->> 'nome', 'Sara Solo', 'sem clínica, a planilha leva o nome da pessoa');
select is(public.notas_planilha('2026-12-01') ->> 'clinica_toda', 'false', 'e não diz que é a clínica toda');
reset role;
select is((select count(*)::int from public.notas_planilhas_baixadas where baixado_por = 'a5a10000-0000-4000-8000-0000000000a1' and profissional_id = 'a5a10000-0000-4000-8000-0000000000b1'),
  1, 'o filtro por profissional fica no registro');
select is((select count(*)::int from public.notas_planilhas_baixadas where baixado_por in ('a5a10000-0000-4000-8000-0000000000b1', 'a5a10000-0000-4000-8000-0000000000d1', 'a5a10000-0000-4000-8000-0000000000c1')), 0,
  'quem não pode baixar não deixa registro, e mês sem cobranças também não');
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select is((select count(*)::int from public.notas_planilhas_baixadas), 7, 'cada pessoa lê só o próprio registro de planilhas baixadas');
select throws_ok($$ insert into public.notas_planilhas_baixadas (baixado_por, mes, somente_faltando, incluiu_cpf, qtd_linhas) values ('a5a10000-0000-4000-8000-0000000000a1', '2026-12-01', false, false, 1) $$,
  '42501', null, 'o registro de planilhas não se grava pela API');
select throws_ok($$ select * from public.vendas_nota $$, '42501', null, 'a tabela das notas não se lê pela API');
reset role;

-- ═══ 9) Regras da própria tabela ═══
select throws_ok($$ insert into public.vendas_nota (venda_id, situacao) values ('a5b10000-0000-4000-8000-000000000007', 'emitida') $$, '23514', null, '"emitida" exige número e data');
select throws_ok($$ insert into public.vendas_nota (venda_id, situacao, motivo, numero_nota) values ('a5b10000-0000-4000-8000-000000000007', 'nao_precisa', 'outro', '1') $$, '23514', null, '"não precisa" não leva número');
select throws_ok($$ insert into public.vendas_nota (venda_id, situacao, motivo) values ('a5b10000-0000-4000-8000-000000000007', 'nao_precisa', 'qualquer') $$, '23514', null, 'motivo fora da lista é recusado');
select throws_ok($$ insert into public.vendas_nota (venda_id, situacao, numero_nota, data_emissao, observacao) values ('a5b10000-0000-4000-8000-000000000007', 'emitida', '1', '2026-12-06', '') $$, '23514', null, 'observação vazia é recusada');

-- A venda com anotação não é apagada sem querer: primeiro se desfaz a anotação.
select public._pgtap_eu('a5a10000-0000-4000-8000-0000000000e1');
set local role authenticated;
select throws_ok($$ delete from public.vendas where id = 'a5b10000-0000-4000-8000-00000000000a' $$, '23503', null, 'não dá para apagar a venda que tem a situação da nota anotada');
select lives_ok($$ select public.nota_desfazer('a5b10000-0000-4000-8000-00000000000a') $$, 'quem atende sozinho desfaz a anotação');
select is(public._pgtap_afetadas($$ delete from public.vendas where id = 'a5b10000-0000-4000-8000-00000000000a' $$), 1, 'e então a venda pode ser apagada');
reset role;

select * from finish();
rollback;
