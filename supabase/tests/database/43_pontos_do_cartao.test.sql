-- Pontos do cartão de cuidado (só para a equipe): cada carimbo vale 1 ponto, até 6 por mês, somados desde o primeiro mês.
--   Clínica: A = administrador (atende), B e D = profissionais.  "Hoje" fica fixo em 23/12/2026.
--   K1 (B): setembro a novembro com 6 sessões cada, dezembro com 4 dias de sessão (um deles com duas sessões no mesmo dia) = 22.
--   K2 (B): novembro com 9 dias de sessão (conta no máximo 6) = 6.   K3 (B): nenhum carimbo (e uma sessão "concluída" no futuro) = 0.
--   K4 (B): agosto com sessão, check-in e treino, outubro com 1 sessão = 4 (mistura de origens).
--   K5 (D): 3 sessões em dezembro = 3.   K6 (A): 2 sessões em dezembro = 2.   K7 (B): ainda no termo antigo (fora da lista da clínica).
begin;
select plan(37);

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

-- ══ 1) Permissões ══
select ok(not has_function_privilege('authenticated', 'public._cartao_pontos(uuid)', 'execute')
      and not has_function_privilege('anon', 'public._cartao_pontos(uuid)', 'execute'),
  'a conta dos pontos é de dentro: ninguém de fora a chama direto');
select ok(has_function_privilege('authenticated', 'public.cartao_cuidado_da_equipe(uuid)', 'execute')
      and has_function_privilege('authenticated', 'public.cartoes_dos_clientes(text)', 'execute')
      and not has_function_privilege('anon', 'public.cartao_cuidado_da_equipe(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.cartoes_dos_clientes(text)', 'execute'),
  'as funções da equipe seguem abertas só a quem entrou');

-- ══ 2) A conta ══
select is(public._cartao_pontos('70000000-0000-4000-8000-000000000001'), 22, 'K1: 18 pontos de setembro a novembro + 4 de dezembro');
select is(public._cartao_pontos('70000000-0000-4000-8000-000000000002'), 6, 'K2: 9 dias de sessão no mês contam só 6 (teto do mês)');
select is(public._cartao_pontos('70000000-0000-4000-8000-000000000003'), 0, 'K3: sem carimbo, zero (sessão concluída em data futura não conta)');
select is(public._cartao_pontos('70000000-0000-4000-8000-000000000004'), 4, 'K4: sessão, check-in e treino de agosto + sessão de outubro');
select is(public._cartao_pontos('70000000-0000-4000-8000-000000000005'), 3, 'K5: 3 pontos');
select is((select sum(total)::int from public._cartao_meses('70000000-0000-4000-8000-000000000001', 24)), public._cartao_pontos('70000000-0000-4000-8000-000000000001'),
  'os pontos batem com a soma dos meses do próprio cartão');
select is((select sum(total)::int from public._cartao_meses('70000000-0000-4000-8000-000000000004', 24)), public._cartao_pontos('70000000-0000-4000-8000-000000000004'),
  'e batem também quando os carimbos vêm de origens diferentes');
select is(public._cartao_pontos('70000000-0000-4000-8000-0000000000ff'), 0, 'cliente que não existe: zero, sem erro');

-- ══ 3) O cliente vê só os próprios pontos (desde a classificação, migração 20261225110000) ══
select public._pgtap_eu('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1');
set local role authenticated;
select is((public.cartao_cuidado('70000000-0000-4000-8000-000000000001') ->> 'pontos'), '22', 'o cartão do cliente traz os pontos dele');
select is((public.cartao_cuidado('70000000-0000-4000-8000-000000000001') ->> 'sequencia'), '3', 'e o resto do cartão dele segue igual');
select throws_ok($$ select public.cartao_cuidado_da_equipe('70000000-0000-4000-8000-000000000001') $$, '42501', null, 'o cliente não abre a visão da equipe');
select throws_ok($$ select public._cartao_pontos('70000000-0000-4000-8000-000000000001') $$, '42501', null, 'nem pede a conta dos pontos direto');
reset role;

-- ══ 4) O profissional B vê os pontos dos próprios clientes ══
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select is((public.cartao_cuidado_da_equipe('70000000-0000-4000-8000-000000000001') ->> 'pontos'), '22', 'perfil do K1: 22 pontos');
select is((public.cartao_cuidado_da_equipe('70000000-0000-4000-8000-000000000003') ->> 'pontos'), '0', 'perfil do K3: 0 ponto');
select is((public._pgtap_item('meus', '70000000-0000-4000-8000-000000000001') ->> 'pontos'), '22', 'lista: K1 com 22');
select is((public._pgtap_item('meus', '70000000-0000-4000-8000-000000000002') ->> 'pontos'), '6', 'lista: K2 com 6');
select is((public._pgtap_item('meus', '70000000-0000-4000-8000-000000000003') ->> 'pontos'), '0', 'lista: K3 com 0');
select is((public._pgtap_item('meus', '70000000-0000-4000-8000-000000000004') ->> 'pontos'), '4', 'lista: K4 com 4');
select is(jsonb_typeof(public._pgtap_item('meus', '70000000-0000-4000-8000-000000000001') -> 'pontos'), 'number', 'o ponto vem como número');
select is(public._pgtap_soma('meus'), 34, 'soma dos meus clientes: 22 + 6 + 0 + 4 + 2 (o próprio profissional vê o cliente mesmo no termo antigo)');
select is((public._pgtap_item('meus', '70000000-0000-4000-8000-000000000007') ->> 'pontos'), '2', 'lista: K7 (termo antigo) com 2, porque é cliente dele');
select is(public._pgtap_item('meus', '70000000-0000-4000-8000-000000000005'), null, 'o cliente do colega não aparece na minha lista');
select throws_ok($$ select public.cartao_cuidado_da_equipe('70000000-0000-4000-8000-000000000005') $$, '42501', null, 'nem abro o cartão (e os pontos) do cliente do colega');
select throws_ok($$ select public.cartoes_dos_clientes('clinica') $$, '42501', null, 'só o administrador pede a clínica toda');
reset role;

-- ══ 5) O colega D ══
select public._pgtap_eu('d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1');
set local role authenticated;
select is(public._pgtap_soma('meus'), 3, 'colega D: só o dele, 3 pontos');
select throws_ok($$ select public.cartao_cuidado_da_equipe('70000000-0000-4000-8000-000000000001') $$, '42501', null, 'o colega não vê os pontos do K1');
reset role;

-- ══ 6) O administrador vê a clínica toda ══
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select is((public._pgtap_item('clinica', '70000000-0000-4000-8000-000000000001') ->> 'pontos'), '22', 'administrador: K1 com 22');
select is((public._pgtap_item('clinica', '70000000-0000-4000-8000-000000000005') ->> 'pontos'), '3', 'administrador: K5 (do colega) com 3');
select is((public._pgtap_item('clinica', '70000000-0000-4000-8000-000000000006') ->> 'pontos'), '2', 'administrador: o próprio cliente com 2');
select is(public._pgtap_item('clinica', '70000000-0000-4000-8000-000000000007'), null, 'cliente do termo antigo fica de fora da clínica toda');
select is(public._pgtap_soma('clinica'), 37, 'soma da clínica toda: 22 + 6 + 0 + 4 + 3 + 2');
select is(public._pgtap_soma('meus'), 2, 'e só o dele quando escolhe "meus clientes"');
select is((public.cartao_cuidado_da_equipe('70000000-0000-4000-8000-000000000005') ->> 'pontos'), '3', 'abre o perfil do cliente do colega com os pontos');
reset role;

-- ══ 7) Visitante sem login e o resumo de dentro ══
set local role anon;
select throws_ok($$ select public.cartoes_dos_clientes('meus') $$, '42501', null, 'visitante sem login não vê pontos');
reset role;
select is((select count(*)::int from jsonb_object_keys(public._cartao_resumo('70000000-0000-4000-8000-000000000001')) k where k = 'pontos'), 0,
  'o resumo de dentro não carrega pontos: quem soma é cada função do cartão (cliente e equipe)');

select * from finish();
rollback;
