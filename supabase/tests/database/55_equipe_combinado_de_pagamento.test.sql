-- Equipe da clínica: o combinado de pagamento de cada profissional (porcentagem, aluguel ou troca). Só o administrador define,
-- ninguém lê a tabela pela API, e quem sai da clínica leva o combinado junto.
--   A1 = administrador da clínica 1.  B1, B2 = profissionais ativos.  B3 = convidado (ainda não aceitou).  B4 = removido.
--   R1 = recepção.  A2 = administrador da clínica 2.  X1 = profissional da clínica 2.  S = profissional que atende sozinho.
begin;
select plan(54);

create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;
create function public._pgtap_sem_login() returns void language sql as $$
  select set_config('request.jwt.claims', '', true) $$;
-- A linha da tabela, lida por fora da API (a tabela não tem permissão nenhuma para quem está logado).
create function public._pgtap_linha(p_user uuid) returns jsonb language sql security definer as $$
  select to_jsonb(c) from public.clinica_combinados c where c.user_id = p_user $$;
create function public._pgtap_quantas() returns int language sql security definer as $$
  select count(*)::int from public.clinica_combinados $$;

insert into auth.users (id, email) values
  ('a9a10000-0000-4000-8000-0000000000a1', 'admin.a1@teste.invalid'),
  ('a9a10000-0000-4000-8000-0000000000b1', 'prof.b1@teste.invalid'),
  ('a9a10000-0000-4000-8000-0000000000b2', 'prof.b2@teste.invalid'),
  ('a9a10000-0000-4000-8000-0000000000b3', 'prof.b3@teste.invalid'),
  ('a9a10000-0000-4000-8000-0000000000b4', 'prof.b4@teste.invalid'),
  ('a9a10000-0000-4000-8000-0000000000d1', 'recepcao.r1@teste.invalid'),
  ('a9a10000-0000-4000-8000-0000000000a2', 'admin.a2@teste.invalid'),
  ('a9a10000-0000-4000-8000-0000000000c1', 'prof.x1@teste.invalid'),
  ('a9a10000-0000-4000-8000-0000000000e1', 'solo.s@teste.invalid');

insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende, limite_profissionais) values
  ('a9f10000-0000-4000-8000-000000000001', 'a9a10000-0000-4000-8000-0000000000a1', 'Clínica Teste Um', true, true, 20),
  ('a9f10000-0000-4000-8000-000000000002', 'a9a10000-0000-4000-8000-0000000000a2', 'Clínica Teste Dois', true, true, 20);
insert into public.clinica_membros (clinica_id, user_id, papel, status) values
  ('a9f10000-0000-4000-8000-000000000001', 'a9a10000-0000-4000-8000-0000000000a1', 'dono', 'ativo'),
  ('a9f10000-0000-4000-8000-000000000001', 'a9a10000-0000-4000-8000-0000000000b1', 'profissional', 'ativo'),
  ('a9f10000-0000-4000-8000-000000000001', 'a9a10000-0000-4000-8000-0000000000b2', 'profissional', 'ativo'),
  ('a9f10000-0000-4000-8000-000000000001', 'a9a10000-0000-4000-8000-0000000000b3', 'profissional', 'convidado'),
  ('a9f10000-0000-4000-8000-000000000001', 'a9a10000-0000-4000-8000-0000000000b4', 'profissional', 'removido'),
  ('a9f10000-0000-4000-8000-000000000001', 'a9a10000-0000-4000-8000-0000000000d1', 'recepcao', 'ativo'),
  ('a9f10000-0000-4000-8000-000000000002', 'a9a10000-0000-4000-8000-0000000000a2', 'dono', 'ativo'),
  ('a9f10000-0000-4000-8000-000000000002', 'a9a10000-0000-4000-8000-0000000000c1', 'profissional', 'ativo');

-- ═══ 1) A porta: quem pode chamar e o que a tabela deixa ═══
select ok(
  has_function_privilege('authenticated', 'public.clinica_definir_combinado(uuid, text, numeric, numeric, integer, text)', 'execute')
  and not has_function_privilege('anon', 'public.clinica_definir_combinado(uuid, text, numeric, numeric, integer, text)', 'execute'),
  'definir o combinado é para quem está logado, nunca para visitante');
select ok(
  not has_function_privilege('authenticated', 'public._combinado_json(uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'public._combinado_json(uuid, uuid)', 'execute'),
  'a leitura interna do combinado não é chamável pela API');
select ok(
  (select relrowsecurity from pg_class where oid = 'public.clinica_combinados'::regclass)
  and not has_table_privilege('authenticated', 'public.clinica_combinados', 'select')
  and not has_table_privilege('authenticated', 'public.clinica_combinados', 'insert')
  and not has_table_privilege('authenticated', 'public.clinica_combinados', 'update')
  and not has_table_privilege('authenticated', 'public.clinica_combinados', 'delete')
  and not has_table_privilege('anon', 'public.clinica_combinados', 'select'),
  'a tabela tem RLS ligada e nenhuma permissão direta para quem está logado ou não');

set local role anon;
select throws_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', 'porcentagem', 70) $$, '42501', null, 'o visitante é barrado pelo banco');
reset role;

-- ═══ 2) Quem não é administrador não define nada ═══
select public._pgtap_eu('a9a10000-0000-4000-8000-0000000000b1');
set local role authenticated;
select throws_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', 'porcentagem', 100) $$, '42501', 'so_o_administrador', 'o profissional não define o próprio combinado');
select throws_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b2', 'porcentagem', 10) $$, '42501', 'so_o_administrador', 'nem o de um colega');
select public._pgtap_eu('a9a10000-0000-4000-8000-0000000000d1');
select throws_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', 'aluguel', null, 500) $$, '42501', 'so_o_administrador', 'a recepção não define combinado');
select public._pgtap_eu('a9a10000-0000-4000-8000-0000000000e1');
select throws_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', 'troca') $$, '42501', 'so_o_administrador', 'quem atende sozinho não define combinado');
select public._pgtap_sem_login();
select throws_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', 'troca') $$, '42501', 'so_o_administrador', 'sem login válido, a função recusa');
reset role;

-- ═══ 3) O administrador da outra clínica não alcança esta equipe ═══
select public._pgtap_eu('a9a10000-0000-4000-8000-0000000000a2');
set local role authenticated;
select throws_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', 'porcentagem', 60) $$, '22023', 'pessoa_invalida', 'o administrador da clínica 2 não define combinado de profissional da clínica 1');
reset role;
select is(public._pgtap_quantas(), 0, 'nada foi gravado até aqui');

-- ═══ 4) Pedidos que o banco recusa ═══
select public._pgtap_eu('a9a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select throws_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000a1', 'porcentagem', 50) $$, '22023', 'pessoa_invalida', 'o administrador não tem combinado consigo mesmo');
select throws_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000d1', 'aluguel', null, 500) $$, '22023', 'pessoa_invalida', 'a recepção não tem combinado de pagamento');
select throws_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b3', 'porcentagem', 50) $$, '22023', 'pessoa_invalida', 'quem foi convidado e ainda não aceitou não tem combinado');
select throws_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b4', 'porcentagem', 50) $$, '22023', 'pessoa_invalida', 'quem foi removido não tem combinado');
select throws_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000c1', 'porcentagem', 50) $$, '22023', 'pessoa_invalida', 'profissional de outra clínica não é desta equipe');
select throws_ok($$ select public.clinica_definir_combinado(null, 'porcentagem', 50) $$, '22023', 'pessoa_invalida', 'sem escolher a pessoa, recusa');
select throws_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', 'comissao', 50) $$, '22023', 'modelo_invalido', 'só existem porcentagem, aluguel, troca e nenhum');
select throws_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', null) $$, '22023', 'modelo_invalido', 'sem modelo, recusa');
select throws_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', 'porcentagem') $$, '22023', 'percentual_invalido', 'porcentagem sem o percentual');
select throws_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', 'porcentagem', 100.01) $$, '22023', 'percentual_invalido', 'porcentagem acima de 100');
select throws_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', 'porcentagem', -1) $$, '22023', 'percentual_invalido', 'porcentagem negativa');
select throws_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', 'aluguel') $$, '22023', 'aluguel_invalido', 'aluguel sem valor');
select throws_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', 'aluguel', null, 0) $$, '22023', 'aluguel_invalido', 'aluguel de zero não é aluguel');
select throws_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', 'aluguel', null, 1000000.01) $$, '22023', 'aluguel_invalido', 'aluguel acima do teto');
select throws_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', 'troca', null, null, 0) $$, '22023', 'meta_invalida', 'meta de zero indicações');
select throws_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', 'troca', null, null, 1001) $$, '22023', 'meta_invalida', 'meta acima do teto');
select throws_ok(format($f$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', 'troca', null, null, 5, %L) $f$, repeat('x', 301)),
  '22023', 'observacao_longa', 'observação com mais de 300 letras');
reset role;
select is(public._pgtap_quantas(), 0, 'nenhum pedido recusado gravou algo');

-- ═══ 5) O administrador define, troca e tira ═══
select public._pgtap_eu('a9a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select is(public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', 'porcentagem', 70) ->> 'modelo', 'porcentagem', 'porcentagem para o B1');
reset role;
select is((public._pgtap_linha('a9a10000-0000-4000-8000-0000000000b1') ->> 'percentual_profissional')::numeric, 70.00,
  'fica com o profissional 70%; o resto é da clínica');
select ok((public._pgtap_linha('a9a10000-0000-4000-8000-0000000000b1') -> 'aluguel_mensal') = 'null'::jsonb
  and (public._pgtap_linha('a9a10000-0000-4000-8000-0000000000b1') -> 'meta_indicacoes') = 'null'::jsonb,
  'porcentagem não guarda aluguel nem meta');
select is(public._pgtap_linha('a9a10000-0000-4000-8000-0000000000b1') ->> 'atualizado_por', 'a9a10000-0000-4000-8000-0000000000a1', 'fica registrado quem definiu');

select public._pgtap_eu('a9a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select is((public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', 'porcentagem', 33.333) ->> 'percentual_profissional')::numeric, 33.33, 'o percentual é arredondado em duas casas');
select is(public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b2', 'aluguel', null, 1200.505, null, '  paga todo dia 5  ') ->> 'observacao', 'paga todo dia 5', 'aluguel para o B2, com a observação sem espaços nas pontas');
reset role;
select is((public._pgtap_linha('a9a10000-0000-4000-8000-0000000000b2') ->> 'aluguel_mensal')::numeric, 1200.51, 'o aluguel mensal é arredondado em duas casas');
select ok((public._pgtap_linha('a9a10000-0000-4000-8000-0000000000b2') -> 'percentual_profissional') = 'null'::jsonb, 'aluguel não guarda percentual');
select is(public._pgtap_quantas(), 2, 'cada profissional tem o seu combinado');

select public._pgtap_eu('a9a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select is(public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', 'troca', 70, 999, 4, 'indicações pelo Instagram') ->> 'modelo', 'troca', 'trocar de modelo muda tudo: agora o B1 é troca');
reset role;
select ok((public._pgtap_linha('a9a10000-0000-4000-8000-0000000000b1') -> 'percentual_profissional') = 'null'::jsonb
  and (public._pgtap_linha('a9a10000-0000-4000-8000-0000000000b1') -> 'aluguel_mensal') = 'null'::jsonb
  and (public._pgtap_linha('a9a10000-0000-4000-8000-0000000000b1') ->> 'meta_indicacoes')::int = 4,
  'troca guarda só a meta; o percentual e o aluguel que vieram junto são descartados');
select is(public._pgtap_quantas(), 2, 'trocar de modelo não cria outra linha');

select public._pgtap_eu('a9a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select is(public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', 'troca') ->> 'modelo', 'troca', 'troca sem meta e sem observação vale');
reset role;
select ok((public._pgtap_linha('a9a10000-0000-4000-8000-0000000000b1') -> 'meta_indicacoes') = 'null'::jsonb
  and (public._pgtap_linha('a9a10000-0000-4000-8000-0000000000b1') -> 'observacao') = 'null'::jsonb,
  'e a meta e a observação de antes não ficam para trás');
select public._pgtap_eu('a9a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select is(public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', 'nenhum'), null, 'tirar o combinado devolve nada');
reset role;
select is((select count(*)::int from public.clinica_combinados where user_id = 'a9a10000-0000-4000-8000-0000000000b1'), 0, 'e a linha some');
select public._pgtap_eu('a9a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select lives_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', 'nenhum') $$, 'tirar o que não existe não dá erro');
reset role;

-- ═══ 6) Quem sai leva o combinado ═══
update public.clinica_membros set status = 'removido' where user_id = 'a9a10000-0000-4000-8000-0000000000b2';
select is((select count(*)::int from public.clinica_combinados where user_id = 'a9a10000-0000-4000-8000-0000000000b2'), 0, 'o profissional removido leva o combinado embora');
update public.clinica_membros set status = 'ativo' where user_id = 'a9a10000-0000-4000-8000-0000000000b2';
select is((select count(*)::int from public.clinica_combinados where user_id = 'a9a10000-0000-4000-8000-0000000000b2'), 0, 'e voltar para a equipe não traz o combinado de volta');

select public._pgtap_eu('a9a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select lives_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b2', 'porcentagem', 80) $$, 'o administrador define de novo para o B2');
reset role;
delete from public.clinica_membros where user_id = 'a9a10000-0000-4000-8000-0000000000b2';
select is((select count(*)::int from public.clinica_combinados where user_id = 'a9a10000-0000-4000-8000-0000000000b2'), 0, 'apagar o vínculo também apaga o combinado');

select public._pgtap_eu('a9a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select lives_ok($$ select public.clinica_definir_combinado('a9a10000-0000-4000-8000-0000000000b1', 'aluguel', null, 900) $$, 'e o B1 ganha um aluguel');
reset role;
update public.clinica_membros set papel = 'recepcao' where user_id = 'a9a10000-0000-4000-8000-0000000000b1';
select is((select count(*)::int from public.clinica_combinados where user_id = 'a9a10000-0000-4000-8000-0000000000b1'), 0, 'quem deixa de ser profissional (vira recepção) perde o combinado');

-- ═══ 7) Ninguém lê a tabela pela API ═══
select public._pgtap_eu('a9a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select throws_ok($$ select * from public.clinica_combinados $$, '42501', null, 'nem o administrador lê a tabela direto; só pelas funções');
select throws_ok($$ insert into public.clinica_combinados (clinica_id, user_id, modelo, percentual_profissional) values ('a9f10000-0000-4000-8000-000000000001', 'a9a10000-0000-4000-8000-0000000000a1', 'porcentagem', 50) $$, '42501', null, 'nem grava direto');
reset role;

select * from finish();
rollback;
