-- Classificação do cartão para todos os clientes (Início, Bronze, Prata, Ouro, Platina, Diamante) pelos pontos.
--   Mesmo cenário do teste 43: K1 (B) 22 pontos = Ouro, K2 (B) 6 = Bronze, K3 (B) 0 = Início, K4 (B) 4 = Bronze,
--   K5 (D, colega) 3, K6 (A, administrador) 2, K7 (B, termo antigo) 2.  "Hoje" fixo em 23/12/2026.
begin;
select plan(40);

create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;
create function public._pgtap_item(escopo text, quem uuid) returns jsonb language sql as $$
  select e from jsonb_array_elements(public.cartoes_dos_clientes(escopo) -> 'itens') e where e ->> 'paciente_id' = quem::text $$;
create function public._pgtap_soma(escopo text) returns int language sql as $$
  select coalesce(sum((e ->> 'pontos')::int), 0)::int from jsonb_array_elements(public.cartoes_dos_clientes(escopo) -> 'itens') e $$;

create or replace function public._cartao_hoje() returns date language sql stable as $$ select date '2026-12-23' $$;

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'admin.a@teste.invalid'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'prof.b@teste.invalid'),
  ('d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1', 'prof.d@teste.invalid'),
  ('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'cliente.k1@teste.invalid');
insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende) values
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Clínica 1', true, true);
insert into public.clinica_membros (clinica_id, user_id, papel, status) values
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'dono', 'ativo'),
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'profissional', 'ativo'),
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1', 'profissional', 'ativo');

insert into public.pacientes (id, terapeuta_id, nome, sobrenome, lgpd_versao, user_id) values
  ('70000000-0000-4000-8000-000000000001', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente 01', 'Prata', '1.1', 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'),
  ('70000000-0000-4000-8000-000000000002', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente 02', 'Muitas sessões', '1.1', null),
  ('70000000-0000-4000-8000-000000000003', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente 03', 'Sem carimbo', '1.1', null),
  ('70000000-0000-4000-8000-000000000004', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente 04', 'Origens mistas', '1.1', null),
  ('70000000-0000-4000-8000-000000000005', 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1', 'Cliente 05', 'Do colega', '1.1', null),
  ('70000000-0000-4000-8000-000000000006', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Cliente 06', 'Do administrador', '1.1', null),
  ('70000000-0000-4000-8000-000000000007', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente 07', 'Termo antigo', null, null);

insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
select '70000000-0000-4000-8000-000000000001', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', m + d * interval '1 day' + interval '17 hours', m + d * interval '1 day' + interval '18 hours', 'concluido'
  from generate_series('2026-09-01'::date, '2026-11-01'::date, interval '1 month') m, generate_series(0, 5) d;
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
select '70000000-0000-4000-8000-000000000001', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', d::timestamptz + interval '17 hours', d::timestamptz + interval '18 hours', 'concluido'
  from unnest(array['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22']::date[]) d;
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status) values
  ('70000000-0000-4000-8000-000000000001', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '2026-12-01 19:00-03', '2026-12-01 20:00-03', 'concluido');
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
select '70000000-0000-4000-8000-000000000002', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', d::timestamptz + interval '17 hours', d::timestamptz + interval '18 hours', 'concluido'
  from generate_series('2026-11-01'::date, '2026-11-09'::date, interval '1 day') d;
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status) values
  ('70000000-0000-4000-8000-000000000003', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '2026-12-28 17:00-03', '2026-12-28 18:00-03', 'concluido');
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
select '70000000-0000-4000-8000-000000000004', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', d::timestamptz + interval '17 hours', d::timestamptz + interval '18 hours', 'concluido'
  from unnest(array['2026-08-03', '2026-10-05']::date[]) d;
insert into public.checkins_semanais (paciente_id, semana, fadiga, sono, dor_muscular, estresse, humor, created_at)
  values ('70000000-0000-4000-8000-000000000004', '2026-08-10', 3, 3, 3, 3, 3, '2026-08-12 10:00-03');
insert into public.plano_ia_treino_feito (paciente_id, sessao_key, data) values ('70000000-0000-4000-8000-000000000004', 'a', '2026-08-20');
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
select '70000000-0000-4000-8000-000000000005', 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1', d::timestamptz + interval '17 hours', d::timestamptz + interval '18 hours', 'concluido'
  from unnest(array['2026-12-02', '2026-12-09', '2026-12-16']::date[]) d;
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
select '70000000-0000-4000-8000-000000000006', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', d::timestamptz + interval '17 hours', d::timestamptz + interval '18 hours', 'concluido'
  from unnest(array['2026-12-03', '2026-12-10']::date[]) d;
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
select '70000000-0000-4000-8000-000000000007', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', d::timestamptz + interval '17 hours', d::timestamptz + interval '18 hours', 'concluido'
  from unnest(array['2026-12-04', '2026-12-11']::date[]) d;

-- ══ 1) A escada e as funções de dentro ══
select is(jsonb_array_length(public._cartao_classificacoes()), 6, 'a escada tem 6 degraus');
select is((select string_agg(e ->> 'chave', ',' order by (e ->> 'pontos')::int) from jsonb_array_elements(public._cartao_classificacoes()) e),
  'inicio,bronze,prata,ouro,platina,diamante', 'na ordem: Início, Bronze, Prata, Ouro, Platina, Diamante');
select is((select string_agg(e ->> 'pontos', ',' order by (e ->> 'pontos')::int) from jsonb_array_elements(public._cartao_classificacoes()) e),
  '0,1,10,20,40,60', 'cortes em 0, 1, 10, 20, 40 e 60 pontos');
select is(public._cartao_classificacao(0) ->> 'classificacao', 'inicio', '0 ponto: Início');
select is(public._cartao_classificacao(1) ->> 'classificacao', 'bronze', '1 ponto: Bronze');
select is(public._cartao_classificacao(9) ->> 'classificacao', 'bronze', '9 pontos: ainda Bronze');
select is(public._cartao_classificacao(10) ->> 'classificacao', 'prata', '10 pontos: Prata');
select is(public._cartao_classificacao(19) ->> 'classificacao', 'prata', '19 pontos: ainda Prata');
select is(public._cartao_classificacao(20) ->> 'classificacao', 'ouro', '20 pontos: Ouro');
select is(public._cartao_classificacao(40) ->> 'classificacao', 'platina', '40 pontos: Platina');
select is(public._cartao_classificacao(60) ->> 'classificacao', 'diamante', '60 pontos: Diamante');
select is(public._cartao_classificacao(500) ->> 'classificacao', 'diamante', 'muito acima do topo continua Diamante');
select is(public._cartao_classificacao(null) ->> 'classificacao', 'inicio', 'sem número (nulo) cai em Início, sem erro');
select is(public._cartao_classificacao(17), jsonb_build_object('classificacao', 'prata', 'proxima_classificacao', 'ouro', 'pontos_para_proxima', 3),
  '17 pontos: Prata, faltam 3 para o Ouro');
select ok(public._cartao_classificacao(60) -> 'proxima_classificacao' = 'null'::jsonb and public._cartao_classificacao(60) -> 'pontos_para_proxima' = 'null'::jsonb,
  'no topo não há próxima nem pontos que faltam');

-- ══ 2) Permissões ══
select ok(not has_function_privilege('authenticated', 'public._cartao_classificacao(int)', 'execute')
      and not has_function_privilege('anon', 'public._cartao_classificacao(int)', 'execute')
      and not has_function_privilege('authenticated', 'public._cartao_classificacoes()', 'execute')
      and not has_function_privilege('anon', 'public._cartao_classificacoes()', 'execute'),
  'as contas da classificação são de dentro');
select ok(has_function_privilege('authenticated', 'public.cartao_cuidado(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.cartao_cuidado(uuid)', 'execute'),
  'o cartão do cliente segue aberto só a quem entrou');

-- ══ 3) O cliente K1 (22 pontos) ══
select public._pgtap_eu('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1');
set local role authenticated;
select is(public.cartao_cuidado('70000000-0000-4000-8000-000000000001') ->> 'classificacao', 'ouro', 'cliente: 22 pontos é Ouro');
select is(public.cartao_cuidado('70000000-0000-4000-8000-000000000001') ->> 'proxima_classificacao', 'platina', 'cliente: a próxima é a Platina');
select is(public.cartao_cuidado('70000000-0000-4000-8000-000000000001') ->> 'pontos_para_proxima', '18', 'cliente: faltam 18 pontos para a Platina');
select is(jsonb_array_length(public.cartao_cuidado('70000000-0000-4000-8000-000000000001') -> 'classificacoes'), 6, 'cliente: recebe a escada para desenhar o caminho');
select is(public.cartao_cuidado('70000000-0000-4000-8000-000000000001') ->> 'nivel', 'prata', 'a sequência (3 meses) continua dando o nível Prata dos benefícios');
select ok(not (public.cartao_cuidado('70000000-0000-4000-8000-000000000001') ? 'alcancados'), 'o que é só da equipe continua fora do cartão do cliente');
select throws_ok($$ select public.cartao_cuidado('70000000-0000-4000-8000-000000000002') $$, '42501', null, 'o cliente não abre o cartão de outro');
reset role;

-- ══ 4) O profissional B: todo cliente tem classificação ══
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select is(public._pgtap_item('meus', '70000000-0000-4000-8000-000000000001') ->> 'classificacao', 'ouro', 'lista: K1 com 22 pontos é Ouro');
select is(public._pgtap_item('meus', '70000000-0000-4000-8000-000000000002') ->> 'classificacao', 'bronze', 'lista: K2 com 6 pontos é Bronze');
select is(public._pgtap_item('meus', '70000000-0000-4000-8000-000000000003') ->> 'classificacao', 'inicio', 'lista: K3 sem ponto é Início (e não fica sem classificação)');
select is(public._pgtap_item('meus', '70000000-0000-4000-8000-000000000004') ->> 'classificacao', 'bronze', 'lista: K4 com 4 pontos é Bronze, mesmo sem nenhum mês seguido');
select is(public._pgtap_item('meus', '70000000-0000-4000-8000-000000000002') ->> 'pontos_para_proxima', '4', 'lista: K2 precisa de mais 4 pontos para a Prata');
select is(public._pgtap_item('meus', '70000000-0000-4000-8000-000000000003') ->> 'proxima_classificacao', 'bronze', 'lista: K3 vai para o Bronze com o 1º ponto');
select is(public._pgtap_item('meus', '70000000-0000-4000-8000-000000000003') ->> 'nivel', null, 'o nível da sequência (benefícios) não mudou: K3 segue sem sequência, mesmo classificado');
select is((select count(*)::int from jsonb_array_elements(public.cartoes_dos_clientes('meus') -> 'itens') e where e ->> 'classificacao' is null), 0,
  'nenhum item da lista fica sem classificação');
select is(jsonb_array_length(public.cartoes_dos_clientes('meus') -> 'classificacoes'), 6, 'a lista traz a escada no topo');
select is(public.cartao_cuidado_da_equipe('70000000-0000-4000-8000-000000000001') ->> 'classificacao', 'ouro', 'perfil do K1: Ouro');
select is(public.cartao_cuidado_da_equipe('70000000-0000-4000-8000-000000000003') ->> 'classificacao', 'inicio', 'perfil do K3: Início');
select is(public.cartao_cuidado_da_equipe('70000000-0000-4000-8000-000000000001') ->> 'pontos_para_proxima', '18', 'perfil do K1: faltam 18 para a Platina');
reset role;

-- ══ 5) Colega, administrador e visitante ══
select public._pgtap_eu('d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1');
set local role authenticated;
select throws_ok($$ select public.cartao_cuidado_da_equipe('70000000-0000-4000-8000-000000000001') $$, '42501', null, 'o colega não vê a classificação de cliente de outro');
reset role;
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select is(public._pgtap_item('clinica', '70000000-0000-4000-8000-000000000005') ->> 'classificacao', 'bronze', 'administrador: K5 (3 pontos, do colega) é Bronze');
select is(public._pgtap_item('clinica', '70000000-0000-4000-8000-000000000007'), null, 'termo antigo continua fora da clínica toda');
reset role;
set local role anon;
select throws_ok($$ select public.cartoes_dos_clientes('meus') $$, '42501', null, 'visitante sem login não vê classificação');
reset role;

select * from finish();
rollback;
