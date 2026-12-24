-- Bônus do cliente (etapa 1): o servidor confere os fatos, grava cada ganho uma vez só e guarda o saldo em lotes com validade.
--   Clínica 1: A = administradora (dona do programa), B e D = profissionais, R = recepção.   S = profissional sem clínica (programa próprio).
--   P1 (B, user c1)  principal: ganha, troca, cancela, é recusada e perde o pedido por vencimento.
--   P2 (D, user c2)  cliente do colega.   P3 (S, user c3)  cliente do profissional sem clínica.   P4 (B, user c4)  termo antigo.
--   P5 (B) teto do mês.   P6 (B) mês sem faltar, vencimento e ordem dos lotes.   P7 (B) falta marcada na sessão + regras de pagamento.
--   Linha do tempo (a data de "hoje" é trocada no meio do teste):
--     23/12/2026  o programa liga (a clínica e o profissional sem clínica)      20/01/2027  janeiro rendeu e as trocas acontecem
--     02/02/2027  janeiro fechou, pedidos antigos vencem                        06/01/2028 a 02/02/2028  lotes vencem
begin;
select plan(218);

create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;
create function public._pgtap_hoje(d date) returns void language plpgsql as $$
begin
  execute format('create or replace function public._cartao_hoje() returns date language sql stable as $f$ select date %L $f$', d);
end $$;
create function public._pgtap_u(q text) returns uuid language sql immutable as $$
  select (case q
    when 'A' then 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1' when 'B' then 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'
    when 'D' then 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1' when 'R' then 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1'
    when 'S' then '51515151-5151-4515-8515-515151515151' when 'c1' then 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'
    when 'c2' then 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2' when 'c3' then 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3'
    when 'c4' then 'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c4c4' end)::uuid $$;
create function public._pgtap_p(n int) returns uuid language sql immutable as $$
  select ('71000000-0000-4000-8000-00000000000' || n)::uuid $$;
create function public._pgtap_sessoes(pac uuid, ter uuid, dias text[]) returns void language sql as $$
  insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
  select pac, ter, (d || ' 17:00-03')::timestamptz, (d || ' 18:00-03')::timestamptz, 'concluido' from unnest(dias) d $$;
create function public._pgtap_dias(inicio date, qtd int) returns text[] language sql immutable as $$
  select array_agg(to_char(inicio + g, 'YYYY-MM-DD') order by g) from generate_series(0, qtd - 1) g $$;
create function public._pgtap_prog(solo boolean default false) returns uuid language sql security definer set search_path = public as $$
  select g.id from public.bonus_programas g
   where case when solo then g.terapeuta_id = public._pgtap_u('S') else g.clinica_id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1' end $$;
create function public._pgtap_item_id(p_nome text, solo boolean default false) returns uuid language sql security definer set search_path = public as $$
  select i.id from public.bonus_itens i where i.programa_id = public._pgtap_prog(solo) and i.nome = p_nome $$;
create function public._pgtap_troca_id(pac uuid, p_status text, p_item text default null) returns uuid language sql security definer set search_path = public as $$
  select t.id from public.bonus_trocas t where t.paciente_id = pac and t.status = p_status and (p_item is null or t.item_nome = p_item) limit 1 $$;
create function public._pgtap_codigo(troca uuid) returns text language sql security definer set search_path = public as $$
  select t.codigo from public.bonus_trocas t where t.id = troca $$;
create function public._pgtap_n(pac uuid, p_regra text default null) returns int language sql security definer set search_path = public as $$
  select count(*)::int from public.bonus_lancamentos l where l.paciente_id = pac and l.tipo = 'ganho' and (p_regra is null or l.regra = p_regra) $$;
create function public._pgtap_saldo(pac uuid) returns int language sql security definer set search_path = public as $$
  select public._bonus_saldo(pac) $$;

select public._pgtap_hoje('2026-12-23');

insert into auth.users (id, email) values
  (public._pgtap_u('A'), 'admin.a@teste.invalid'), (public._pgtap_u('B'), 'prof.b@teste.invalid'),
  (public._pgtap_u('D'), 'prof.d@teste.invalid'), (public._pgtap_u('R'), 'recepcao.r@teste.invalid'),
  (public._pgtap_u('S'), 'prof.s@teste.invalid'), (public._pgtap_u('c1'), 'cliente.1@teste.invalid'),
  (public._pgtap_u('c2'), 'cliente.2@teste.invalid'), (public._pgtap_u('c3'), 'cliente.3@teste.invalid'),
  (public._pgtap_u('c4'), 'cliente.4@teste.invalid');
insert into public.profiles (user_id, email, nome, sobrenome) values
  (public._pgtap_u('A'), 'admin.a@teste.invalid', 'Ana', 'Moura'), (public._pgtap_u('B'), 'prof.b@teste.invalid', 'Bruno', 'Alves'),
  (public._pgtap_u('D'), 'prof.d@teste.invalid', 'Daniela', 'Prado'), (public._pgtap_u('R'), 'recepcao.r@teste.invalid', 'Rita', 'Lopes'),
  (public._pgtap_u('S'), 'prof.s@teste.invalid', 'Sérgio', 'Lopes');
insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende) values
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', public._pgtap_u('A'), 'Clínica 1', true, true);
insert into public.clinica_membros (clinica_id, user_id, papel, status) values
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', public._pgtap_u('A'), 'dono', 'ativo'),
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', public._pgtap_u('B'), 'profissional', 'ativo'),
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', public._pgtap_u('D'), 'profissional', 'ativo'),
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', public._pgtap_u('R'), 'recepcao', 'ativo');

insert into public.pacientes (id, terapeuta_id, nome, sobrenome, lgpd_versao, user_id) values
  (public._pgtap_p(1), public._pgtap_u('B'), 'Cliente 01', 'Principal', '1.1', public._pgtap_u('c1')),
  (public._pgtap_p(2), public._pgtap_u('D'), 'Cliente 02', 'Do colega', '1.1', public._pgtap_u('c2')),
  (public._pgtap_p(3), public._pgtap_u('S'), 'Cliente 03', 'Sem clínica', '1.1', public._pgtap_u('c3')),
  (public._pgtap_p(4), public._pgtap_u('B'), 'Cliente 04', 'Termo antigo', null, public._pgtap_u('c4')),
  (public._pgtap_p(5), public._pgtap_u('B'), 'Cliente 05', 'Teto do mês', '1.1', null),
  (public._pgtap_p(6), public._pgtap_u('B'), 'Cliente 06', 'Sem faltar', '1.1', null),
  (public._pgtap_p(7), public._pgtap_u('B'), 'Cliente 07', 'Com falta', '1.1', null);

-- Fatos. P1: três meses cheios antes do programa, dezembro com 4 dias antes e 1 dia no dia em que liga, janeiro cheio, uma falta.
select public._pgtap_sessoes(public._pgtap_p(1), public._pgtap_u('B'), public._pgtap_dias('2026-09-01', 6) || public._pgtap_dias('2026-10-01', 6) || public._pgtap_dias('2026-11-01', 6)
  || array['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22', '2026-12-23']);
select public._pgtap_sessoes(public._pgtap_p(1), public._pgtap_u('B'), array['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-11', '2027-01-12']);
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
  values (public._pgtap_p(1), public._pgtap_u('B'), '2027-01-18 17:00-03', '2027-01-18 18:00-03', 'faltou');
insert into public.controle_sessoes (paciente_id, terapeuta_id, numero_sessao, data_sessao, status, status_pagamento, valor_cobrado) values
  (public._pgtap_p(1), public._pgtap_u('B'), 1, '2027-01-13 10:00-03', 'realizada', 'pago', 150),
  (public._pgtap_p(1), public._pgtap_u('B'), 2, '2027-01-15 10:00-03', 'realizada', 'pendente', 150),
  (public._pgtap_p(1), public._pgtap_u('B'), 3, '2027-01-16 10:00-03', 'realizada', 'pago', null);
insert into public.vendas (terapeuta_id, servico, numero, paciente_id, data_venda, status, quantidade, valor_unitario, valor_total) values
  (public._pgtap_u('B'), 'Pacote', 9001, public._pgtap_p(1), '2027-01-14 12:00-03', 'confirmado', 1, 100, 100),
  (public._pgtap_u('B'), 'Pacote', 9002, public._pgtap_p(1), '2027-01-15 12:00-03', 'confirmado', 1, 100, 100);
update public.vendas set status = 'cancelado', motivo_cancelamento = 'Lançada por engano' where numero = 9002;
-- P2, P3, P4: seis dias de janeiro (o mês cheio).   P5: cinco dias.   P6: dois dias, sem falta.   P7: um dia e uma falta na sessão.
select public._pgtap_sessoes(public._pgtap_p(2), public._pgtap_u('D'), array['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-11', '2027-01-12']);
select public._pgtap_sessoes(public._pgtap_p(3), public._pgtap_u('S'), array['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-11', '2027-01-12']);
select public._pgtap_sessoes(public._pgtap_p(4), public._pgtap_u('B'), array['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-11', '2027-01-12']);
select public._pgtap_sessoes(public._pgtap_p(5), public._pgtap_u('B'), array['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-11']);
select public._pgtap_sessoes(public._pgtap_p(6), public._pgtap_u('B'), array['2027-01-05', '2027-01-12']);
select public._pgtap_sessoes(public._pgtap_p(7), public._pgtap_u('B'), array['2027-01-05']);
insert into public.controle_sessoes (paciente_id, terapeuta_id, numero_sessao, data_sessao, status) values
  (public._pgtap_p(7), public._pgtap_u('B'), 1, '2027-01-20 10:00-03', 'falta');
insert into public.vendas (terapeuta_id, servico, numero, paciente_id, data_venda, status, quantidade, valor_unitario, valor_total) values
  (public._pgtap_u('B'), 'Pacote', 9003, public._pgtap_p(7), '2027-02-01 12:00-03', 'confirmado', 1, 100, 100),
  (public._pgtap_u('B'), 'Pacote', 9004, public._pgtap_p(7), '2027-02-02 12:00-03', 'confirmado', 1, 100, 100);

-- ══ 1) Permissões ══
select ok(not has_function_privilege('authenticated', 'public._bonus_sincronizar(uuid)', 'execute')
      and not has_function_privilege('anon', 'public._bonus_sincronizar(uuid)', 'execute')
      and not has_function_privilege('authenticated', 'public._bonus_saldo(uuid)', 'execute')
      and not has_function_privilege('authenticated', 'public._bonus_lotes(uuid)', 'execute')
      and not has_function_privilege('authenticated', 'public._bonus_programa_do_dono(boolean)', 'execute')
      and not has_function_privilege('authenticated', 'public._bonus_sou_dono(uuid)', 'execute'),
  'as contas de dentro (ganhos, saldo, lotes, dono) ninguém de fora chama direto');
select ok(not has_function_privilege('authenticated', 'public.bonus_rotina_diaria()', 'execute')
      and not has_function_privilege('anon', 'public.bonus_rotina_diaria()', 'execute'),
  'a rotina diária é só do agendador do banco');
select ok(has_function_privilege('authenticated', 'public.bonus_do_cliente(uuid)', 'execute')
      and has_function_privilege('authenticated', 'public.bonus_extrato_do_cliente(uuid, int)', 'execute')
      and has_function_privilege('authenticated', 'public.bonus_pedir_troca(uuid, uuid)', 'execute')
      and has_function_privilege('authenticated', 'public.bonus_cancelar_troca(uuid)', 'execute')
      and has_function_privilege('authenticated', 'public.bonus_do_cliente_da_equipe(uuid)', 'execute')
      and has_function_privilege('authenticated', 'public.bonus_ajustar(uuid, int, text)', 'execute')
      and has_function_privilege('authenticated', 'public.bonus_trocas_contagem()', 'execute')
      and has_function_privilege('authenticated', 'public.bonus_trocas_da_equipe()', 'execute')
      and has_function_privilege('authenticated', 'public.bonus_entregar_troca(uuid)', 'execute')
      and has_function_privilege('authenticated', 'public.bonus_recusar_troca(uuid, text)', 'execute')
      and has_function_privilege('authenticated', 'public.bonus_programa_obter()', 'execute')
      and has_function_privilege('authenticated', 'public.bonus_programa_salvar(jsonb)', 'execute')
      and has_function_privilege('authenticated', 'public.bonus_item_salvar(jsonb)', 'execute'),
  'as 13 funções do app abrem para quem entrou');
select ok(not has_function_privilege('anon', 'public.bonus_do_cliente(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.bonus_pedir_troca(uuid, uuid)', 'execute')
      and not has_function_privilege('anon', 'public.bonus_trocas_da_equipe()', 'execute')
      and not has_function_privilege('anon', 'public.bonus_programa_obter()', 'execute')
      and not has_function_privilege('anon', 'public.bonus_ajustar(uuid, int, text)', 'execute'),
  'visitante sem login não chama nenhuma delas');
select ok((select bool_and(c.relrowsecurity) from pg_class c where c.oid in
    ('public.bonus_programas'::regclass, 'public.bonus_itens'::regclass, 'public.bonus_trocas'::regclass, 'public.bonus_lancamentos'::regclass)),
  'as quatro tabelas têm RLS ligada');
select ok(not has_table_privilege('authenticated', 'public.bonus_lancamentos', 'select')
      and not has_table_privilege('authenticated', 'public.bonus_trocas', 'select')
      and not has_table_privilege('authenticated', 'public.bonus_programas', 'select')
      and not has_table_privilege('authenticated', 'public.bonus_itens', 'select')
      and not has_table_privilege('anon', 'public.bonus_lancamentos', 'select')
      and not has_table_privilege('authenticated', 'public.bonus_lancamentos', 'insert')
      and not has_table_privilege('authenticated', 'public.bonus_lancamentos', 'update'),
  'nenhuma tabela abre para o app: tudo passa pelas funções');

-- ══ 2) Antes de existir programa ══
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select is((public.bonus_do_cliente(public._pgtap_p(1)) ->> 'ativo'), 'false', 'sem programa, o cliente vê "bônus desligado"');
select throws_ok($$ select public.bonus_pedir_troca(public._pgtap_p(1), gen_random_uuid()) $$, 'P0001', 'programa_desligado', 'e não consegue pedir troca');
select throws_ok($$ select count(*) from public.bonus_lancamentos $$, '42501', null, 'o app não lê o livro de bônus direto');
select throws_ok($$ select count(*) from public.bonus_trocas $$, '42501', null, 'nem as trocas');
reset role;
select is((select count(*)::int from public.bonus_programas), 0, 'nenhum programa foi criado só porque alguém olhou');

-- ══ 3) Quem define o programa ══
select public._pgtap_eu(public._pgtap_u('B'));
set local role authenticated;
select throws_ok($$ select public.bonus_programa_obter() $$, '42501', 'so_administrador', 'colega de clínica não define o programa');
select throws_ok($$ select public.bonus_programa_salvar('{"ativo": true}'::jsonb) $$, '42501', null, 'nem salva regras');
reset role;
select public._pgtap_eu(public._pgtap_u('D'));
set local role authenticated;
select throws_ok($$ select public.bonus_item_salvar('{"nome": "Chá", "tipo": "brinde", "custo": 20}'::jsonb) $$, '42501', null, 'nem mexe no catálogo');
reset role;
select public._pgtap_eu(public._pgtap_u('R'));
set local role authenticated;
select throws_ok($$ select public.bonus_programa_obter() $$, '42501', null, 'a recepção também não define');
reset role;
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select throws_ok($$ select public.bonus_programa_obter() $$, '42501', 'so_profissional', 'o cliente muito menos');
reset role;
set local role anon;
select throws_ok($$ select public.bonus_programa_obter() $$, '42501', null, 'e o visitante sem login não passa nem da porta');
reset role;

select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select is((public.bonus_programa_obter() -> 'programa' ->> 'ativo'), 'false', 'a administradora abre o programa e ele nasce DESLIGADO');
select is((public.bonus_programa_obter() -> 'programa' ->> 'desde'), null, 'sem data de início enquanto está desligado');
select is(jsonb_array_length(public.bonus_programa_obter() -> 'itens'), 6, 'com o catálogo de exemplo (6 itens)');
select is((select count(*)::int from jsonb_array_elements(public.bonus_programa_obter() -> 'itens') i where (i ->> 'ativo')::boolean), 5, 'a musculação já vem desligada');
select is((public.bonus_programa_obter() -> 'programa' ->> 'v_carimbo'), '5', 'valores de exemplo: carimbo vale 5');
select is((public.bonus_programa_obter() -> 'programa' ->> 'valor_do_bonus'), '0.20', 'um bônus vale R$ 0,20 na conta de custo');
reset role;
select is((select count(*)::int from public.bonus_programas), 1, 'abrir de novo não cria outro programa');
select is((select count(*)::int from public.bonus_itens), 6, 'nem repete o catálogo');

select public._pgtap_eu(public._pgtap_u('B'));
set local role authenticated;
select is((public.bonus_do_cliente_da_equipe(public._pgtap_p(1)) ->> 'ativo'), 'false', 'com o programa desligado a equipe também vê "desligado"');
reset role;

-- validações do que o administrador digita
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select throws_ok($$ select public.bonus_programa_salvar('{"validade_meses": 0}'::jsonb) $$, '22023', 'valor_invalido', 'validade zero é recusada');
select throws_ok($$ select public.bonus_programa_salvar('{"teto_mensal": "muito"}'::jsonb) $$, '22023', 'valor_invalido', 'texto no lugar de número é recusado');
select throws_ok($$ select public.bonus_programa_salvar('{"v_carimbo": 5000}'::jsonb) $$, '22023', 'valor_invalido', 'valor absurdo é recusado');
select throws_ok($$ select public.bonus_programa_salvar('{"desconto_maximo_pct": 5}'::jsonb) $$, '22023', 'desconto_acima_do_maximo', 'baixar o teto abaixo do desconto do catálogo é recusado');
select throws_ok($$ select public.bonus_item_salvar('{"nome": "Super desconto", "tipo": "desconto", "custo": 50, "desconto_pct": 15}'::jsonb) $$, '22023', 'desconto_acima_do_maximo', 'desconto acima do máximo é recusado');
select throws_ok($$ select public.bonus_item_salvar('{"nome": "Café grátis", "tipo": "brinde", "custo": 0}'::jsonb) $$, '22023', 'valor_invalido', 'custo zero é recusado');
select throws_ok($$ select public.bonus_item_salvar('{"nome": "x", "tipo": "brinde", "custo": 10}'::jsonb) $$, '22023', 'valor_invalido', 'nome curto é recusado');
select throws_ok($$ select public.bonus_item_salvar('{"nome": "Vale", "tipo": "dinheiro", "custo": 10}'::jsonb) $$, '22023', 'valor_invalido', 'tipo fora da lista é recusado');
select is((select count(*)::int from jsonb_array_elements(public.bonus_item_salvar('{"nome": "Garrafa de água", "tipo": "brinde", "custo": 40, "quem_entrega": "Recepção"}'::jsonb) -> 'itens')), 7,
  'item novo entra no catálogo');
select is((select i ->> 'ativo' from jsonb_array_elements(public.bonus_item_salvar(jsonb_build_object('id', public._pgtap_item_id('Garrafa de água'), 'ativo', false)) -> 'itens') i
           where i ->> 'nome' = 'Garrafa de água'), 'false', 'item se desliga com "ativo": falso (nunca é apagado)');
select is((select i ->> 'custo' from jsonb_array_elements(public.bonus_item_salvar(jsonb_build_object('id', public._pgtap_item_id('Café'), 'custo', 35)) -> 'itens') i
           where i ->> 'nome' = 'Café'), '35', 'e o custo muda');
select is((select i ->> 'custo' from jsonb_array_elements(public.bonus_item_salvar(jsonb_build_object('id', public._pgtap_item_id('Café'), 'custo', 30)) -> 'itens') i
           where i ->> 'nome' = 'Café'), '30', 'volta para 30');
reset role;

-- o profissional sem clínica tem programa próprio
select public._pgtap_eu(public._pgtap_u('S'));
set local role authenticated;
select is((public.bonus_programa_obter() -> 'programa' ->> 'ativo'), 'false', 'o profissional sem clínica abre o programa dele');
reset role;
select isnt(public._pgtap_prog(true), public._pgtap_prog(false), 'e é outro programa, não o da clínica');
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select throws_ok($$ select public.bonus_item_salvar(jsonb_build_object('id', public._pgtap_item_id('Café', true), 'custo', 1)) $$, 'P0001', 'item_inexistente',
  'a administradora da clínica não mexe no catálogo do profissional sem clínica (nem o enxerga)');
reset role;

-- ══ 4) O programa liga em 23/12/2026: o que veio antes não vale ══
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select is((public.bonus_programa_salvar('{"ativo": true}'::jsonb) -> 'programa' ->> 'desde'), '2026-12-23', 'ao ligar, o programa guarda "hoje" como início');
reset role;
select public._pgtap_eu(public._pgtap_u('S'));
set local role authenticated;
select is((public.bonus_programa_salvar('{"ativo": true}'::jsonb) -> 'programa' ->> 'desde'), '2026-12-23', 'o do profissional sem clínica também');
reset role;

select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select is((public.bonus_do_cliente(public._pgtap_p(1)) ->> 'saldo')::int, 5, 'P1: só o carimbo de 23/12 vale 5 (as sessões de antes do programa não valem)');
select is((public.bonus_do_cliente(public._pgtap_p(1)) ->> 'saldo')::int, 5, 'olhar de novo não soma de novo');
select is((public.bonus_do_cliente(public._pgtap_p(1)) ->> 'ativo'), 'true', 'e o cliente vê o programa ligado');
select is(jsonb_array_length(public.bonus_do_cliente(public._pgtap_p(1)) -> 'itens'), 5, 'com os 5 itens que estão ativos');
select is((public.bonus_do_cliente(public._pgtap_p(1)) -> 'regras' ->> 'carimbo'), '5', 'e a regra do carimbo para mostrar em "Como ganhar"');
select is((public.bonus_do_cliente(public._pgtap_p(1)) ->> 'meta'), '6', 'com a meta do mês');
reset role;
select is(public._pgtap_n(public._pgtap_p(1)), 1, 'um só lançamento de ganho');
select is(public._pgtap_n(public._pgtap_p(1), 'nivel'), 0, 'níveis que o cartão já tinha antes do programa não pagam bônus');
select is(public._pgtap_saldo(public._pgtap_p(2)), 0, 'P2 ainda não ganhou nada');

-- ══ 5) 20/01/2027: janeiro rendeu ══
select public._pgtap_hoje('2027-01-20');
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select is((public.bonus_do_cliente(public._pgtap_p(1)) ->> 'saldo')::int, 115, 'P1: 5 de dezembro + 30 de carimbos + 20 do mês completo + 10 de dois pagamentos + 50 do nível bronze');
select is((public.bonus_do_cliente(public._pgtap_p(1)) ->> 'vencem'), null, 'nada vence nos próximos 60 dias');
reset role;
select is(public._pgtap_n(public._pgtap_p(1), 'carimbo'), 7, 'carimbos: 1 em dezembro + 6 em janeiro (o 7º e o 8º dias de janeiro não passam da meta de 6)');
select is(public._pgtap_n(public._pgtap_p(1), 'mes_completo'), 1, 'um mês completo');
select is(public._pgtap_n(public._pgtap_p(1), 'pagamento'), 2, 'dois dias com pagamento: a sessão paga e a venda confirmada (venda cancelada, sessão pendente e sessão paga sem valor não contam)');
select is(public._pgtap_n(public._pgtap_p(1), 'nivel'), 1, 'um nível novo: o bronze, que foi fechado depois de o programa ligar');
select is((select count(*)::int from public.bonus_lancamentos where paciente_id = public._pgtap_p(1) and regra = 'carimbo' and valor = 5), 7, 'cada carimbo guarda o valor da regra do dia');
select is((select l.expira_em::text from public.bonus_lancamentos l where l.paciente_id = public._pgtap_p(1) and l.chave = 'carimbo|2027-01|6'), '2028-01-12', 'cada ganho vence 12 meses depois do fato');
select is((select l.competencia::text from public.bonus_lancamentos l where l.paciente_id = public._pgtap_p(1) and l.chave = 'carimbo|2027-01|6'), '2027-01-01', 'e conta no mês do fato');
select is(public._pgtap_n(public._pgtap_p(1), 'mes_sem_faltar'), 0, 'janeiro ainda não fechou: sem bônus de mês sem faltar');

select public._bonus_sincronizar(public._pgtap_p(2));
select public._bonus_sincronizar(public._pgtap_p(3));
select public._bonus_sincronizar(public._pgtap_p(4));
select public._bonus_sincronizar(public._pgtap_p(6));
select public._bonus_sincronizar(public._pgtap_p(7));
select is(public._pgtap_saldo(public._pgtap_p(2)), 100, 'P2: 30 + 20 + 50');
select is(public._pgtap_saldo(public._pgtap_p(3)), 100, 'P3 (programa do profissional sem clínica): 30 + 20 + 50');
select is(public._pgtap_saldo(public._pgtap_p(4)), 100, 'P4 (termo antigo) ganha igual: o programa é da clínica do profissional dele');
select is(public._pgtap_saldo(public._pgtap_p(6)), 10, 'P6: dois carimbos');
select is(public._pgtap_saldo(public._pgtap_p(7)), 5, 'P7: um carimbo (a falta na sessão não dá carimbo)');

-- teto do mês: 3 carimbos de 5 cabem em 15; o resto espera
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select is((public.bonus_programa_salvar('{"teto_mensal": 15}'::jsonb) -> 'programa' ->> 'teto_mensal'), '15', 'a administradora baixa o teto do mês para 15');
reset role;
select public._bonus_sincronizar(public._pgtap_p(5));
select is(public._pgtap_saldo(public._pgtap_p(5)), 15, 'P5: com teto 15, entram só 3 dos 5 carimbos (os mais antigos)');
select is((select string_agg(right(l.chave, 1), ',' order by l.chave) from public.bonus_lancamentos l where l.paciente_id = public._pgtap_p(5)), '1,2,3', 'os três primeiros');
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select public.bonus_programa_salvar('{"teto_mensal": 200}'::jsonb);
reset role;
select public._bonus_sincronizar(public._pgtap_p(5));
select is(public._pgtap_saldo(public._pgtap_p(5)), 25, 'com o teto de volta a 200, os dois que esperavam entram');
select public._bonus_sincronizar(public._pgtap_p(5));
select is(public._pgtap_n(public._pgtap_p(5)), 5, 'e sem repetir nenhum');

-- trocas do P1 (cliente c1)
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select is((public.bonus_pedir_troca(public._pgtap_p(1), public._pgtap_item_id('Café')) ->> 'saldo')::int, 85, 'pede um café: 115 - 30 = 85');
select is((public.bonus_do_cliente(public._pgtap_p(1)) ->> 'reservado')::int, 30, 'o café fica reservado');
select is(jsonb_array_length(public.bonus_do_cliente(public._pgtap_p(1)) -> 'pedidos'), 1, 'e aparece nos pedidos');
select ok((public.bonus_do_cliente(public._pgtap_p(1)) -> 'pedidos' -> 0 ->> 'codigo') ~ '^[A-HJ-NP-Z2-9]{4}$', 'com um código de 4 letras e números sem confusão (sem 0, O, 1, I)');
select throws_ok($$ select public.bonus_pedir_troca(public._pgtap_p(1), public._pgtap_item_id('Desconto de 10% numa sessão')) $$, 'P0001', 'saldo_insuficiente', 'o desconto (100) não cabe no saldo (85)');
select is((public.bonus_cancelar_troca(public._pgtap_troca_id(public._pgtap_p(1), 'pedido', 'Café')) ->> 'saldo')::int, 115, 'cancelar devolve: 115');
select throws_ok($$ select public.bonus_cancelar_troca(public._pgtap_troca_id(public._pgtap_p(1), 'cancelado')) $$,
  'P0001', 'troca_ja_resolvida', 'cancelar duas vezes não devolve duas vezes');
select is((public.bonus_do_cliente(public._pgtap_p(1)) ->> 'reservado')::int, 0, 'nada reservado');
select is((public.bonus_pedir_troca(public._pgtap_p(1), public._pgtap_item_id('Café')) ->> 'saldo')::int, 85, 'pede o café de novo');
reset role;
select is((select count(*)::int from public.bonus_lancamentos where paciente_id = public._pgtap_p(1) and tipo = 'troca' and anulado_em is not null), 1, 'o pedido cancelado fica no livro, apagado');

-- a equipe entrega
select public._pgtap_eu(public._pgtap_u('B'));
set local role authenticated;
select is((public.bonus_entregar_troca(public._pgtap_troca_id(public._pgtap_p(1), 'pedido', 'Café')) ->> 'status'), 'entregue', 'o profissional responsável entrega o café');
select throws_ok($$ select public.bonus_entregar_troca(public._pgtap_troca_id(public._pgtap_p(1), 'entregue')) $$,
  'P0001', 'troca_ja_resolvida', 'entregar duas vezes não passa');
select throws_ok($$ select public.bonus_recusar_troca(public._pgtap_troca_id(public._pgtap_p(1), 'entregue'), 'tarde') $$,
  'P0001', 'troca_ja_resolvida', 'e uma troca entregue não pode ser recusada depois');
reset role;
select is(public._pgtap_saldo(public._pgtap_p(1)), 85, 'entregue: o saldo continua 85');

select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select throws_ok($$ select public.bonus_pedir_troca(public._pgtap_p(1), public._pgtap_item_id('Aula de pilates')) $$, 'P0001', 'saldo_insuficiente', 'o pilates (400) não cabe');
select throws_ok($$ select public.bonus_pedir_troca(public._pgtap_p(1), public._pgtap_item_id('Aula de musculação')) $$, 'P0001', 'item_indisponivel', 'musculação está desligada');
select throws_ok($$ select public.bonus_pedir_troca(public._pgtap_p(1), gen_random_uuid()) $$, 'P0001', 'item_indisponivel', 'item que não existe');
select throws_ok($$ select public.bonus_pedir_troca(public._pgtap_p(1), public._pgtap_item_id('Café', true)) $$, 'P0001', 'item_indisponivel', 'e item do programa de outra pessoa também não vale');
reset role;

-- ajuste manual: só quem é dono do programa
select public._pgtap_eu(public._pgtap_u('B'));
set local role authenticated;
select throws_ok($$ select public.bonus_ajustar(public._pgtap_p(1), 50, 'Cortesia da equipe') $$, '42501', 'so_o_dono_do_programa', 'o colega profissional não ajusta bônus');
reset role;
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select throws_ok($$ select public.bonus_ajustar(public._pgtap_p(1), 50, 'ab') $$, '22023', 'motivo_obrigatorio', 'sem motivo de verdade, não ajusta');
select throws_ok($$ select public.bonus_ajustar(public._pgtap_p(1), 0, 'Motivo válido aqui') $$, '22023', 'valor_invalido', 'valor zero não ajusta');
select throws_ok($$ select public.bonus_ajustar(public._pgtap_p(1), 9000, 'Motivo válido aqui') $$, '22023', 'valor_invalido', 'valor acima de 5000 não ajusta');
select throws_ok($$ select public.bonus_ajustar(public._pgtap_p(1), -200, 'Motivo válido aqui') $$, 'P0001', 'saldo_insuficiente', 'tirar mais do que o saldo não deixa negativo');
select is((public.bonus_ajustar(public._pgtap_p(1), 50, 'Cortesia da equipe') ->> 'saldo')::int, 135, 'a administradora dá 50: 135');
reset role;
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select is((public.bonus_pedir_troca(public._pgtap_p(1), public._pgtap_item_id('Desconto de 10% numa sessão')) ->> 'saldo')::int, 35, 'o desconto cabe agora: 35');
reset role;
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select is((public.bonus_ajustar(public._pgtap_p(1), 100, 'Bônus de aniversário') ->> 'saldo')::int, 135, 'mais 100: 135');
reset role;
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select throws_ok($$ select public.bonus_pedir_troca(public._pgtap_p(1), public._pgtap_item_id('Desconto de 10% numa sessão')) $$, 'P0001', 'limite_do_periodo',
  'o desconto vale 1 por mês: um segundo pedido no mesmo mês não passa (mesmo com saldo)');
select is((public.bonus_pedir_troca(public._pgtap_p(1), public._pgtap_item_id('Café')) ->> 'saldo')::int, 105, 'outro café: o café não tem limite');
reset role;
select public._pgtap_eu(public._pgtap_u('R'));
set local role authenticated;
select is((public.bonus_recusar_troca(public._pgtap_troca_id(public._pgtap_p(1), 'pedido', 'Café'), 'Sem café hoje') ->> 'status'), 'recusado', 'a recepção recusa o café');
reset role;
select is(public._pgtap_saldo(public._pgtap_p(1)), 135, 'recusado: os 30 voltam (135 = 265 ganhos e ajustes - 30 do café entregue - 100 do desconto pedido)');
select is((select r.motivo from public.bonus_trocas r where r.paciente_id = public._pgtap_p(1) and r.status = 'recusado'), 'Sem café hoje', 'com o motivo guardado');

-- os outros clientes pedem o café (P3 no programa do profissional sem clínica)
select public._pgtap_eu(public._pgtap_u('c2'));
set local role authenticated;
select is((public.bonus_pedir_troca(public._pgtap_p(2), public._pgtap_item_id('Café')) ->> 'saldo')::int, 70, 'P2 pede o café');
select throws_ok($$ select public.bonus_cancelar_troca(public._pgtap_troca_id(public._pgtap_p(1), 'pedido', 'Desconto de 10% numa sessão')) $$, '42501', null, 'e não cancela o pedido de outro cliente');
select throws_ok($$ select public.bonus_do_cliente(public._pgtap_p(1)) $$, '42501', null, 'nem vê o saldo de outro cliente');
select throws_ok($$ select public.bonus_extrato_do_cliente(public._pgtap_p(1)) $$, '42501', null, 'nem o extrato');
select throws_ok($$ select public.bonus_pedir_troca(public._pgtap_p(1), public._pgtap_item_id('Café')) $$, '42501', null, 'nem pede troca no nome de outro');
reset role;
select public._pgtap_eu(public._pgtap_u('c3'));
set local role authenticated;
select is((public.bonus_pedir_troca(public._pgtap_p(3), public._pgtap_item_id('Café', true)) ->> 'saldo')::int, 70, 'P3 pede o café do programa do profissional sem clínica');
reset role;
select public._pgtap_eu(public._pgtap_u('c4'));
set local role authenticated;
select is((public.bonus_pedir_troca(public._pgtap_p(4), public._pgtap_item_id('Café')) ->> 'saldo')::int, 70, 'P4 (termo antigo) pede o café do programa da clínica');
reset role;

-- ══ 6) Quem vê as trocas pendentes ══
-- pendentes agora: P1 desconto, P2 café, P3 café (profissional sem clínica), P4 café (termo antigo)
select public._pgtap_eu(public._pgtap_u('B'));
set local role authenticated;
select is(public.bonus_trocas_contagem(), 2, 'B (responsável de P1 e P4): 2 pedidos');
select is(jsonb_array_length(public.bonus_trocas_da_equipe() -> 'pendentes'), 2, 'e a fila dele tem 2');
select is((public.bonus_trocas_da_equipe() ->> 'e_dono'), 'false', 'B não é dono do programa');
select is((public.bonus_trocas_da_equipe() -> 'resumo' ->> 'em_circulacao'), null, 'por isso não vê o total em circulação');
select is((public.bonus_trocas_da_equipe() -> 'resumo' ->> 'entregues_no_mes'), '1', 'mas vê as entregas do mês dos clientes dele (o café de P1)');
reset role;
select public._pgtap_eu(public._pgtap_u('D'));
set local role authenticated;
select is(public.bonus_trocas_contagem(), 1, 'D vê só o pedido do cliente dele (P2)');
select is((public.bonus_trocas_da_equipe() -> 'pendentes' -> 0 ->> 'item_nome'), 'Café', 'que é o café');
select throws_ok($$ select public.bonus_entregar_troca(public._pgtap_troca_id(public._pgtap_p(1), 'pedido', 'Desconto de 10% numa sessão')) $$, '42501', null, 'D não entrega o pedido do cliente do colega');
select throws_ok($$ select public.bonus_recusar_troca(public._pgtap_troca_id(public._pgtap_p(1), 'pedido', 'Desconto de 10% numa sessão')) $$, '42501', null, 'nem recusa');
reset role;
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select is(public.bonus_trocas_contagem(), 2, 'A vê os pedidos dos clientes da clínica que aceitaram o termo atual: P1 e P2 (P4 fica de fora)');
select is((public.bonus_trocas_da_equipe() ->> 'e_dono'), 'true', 'A é dona do programa');
select is((public.bonus_trocas_da_equipe() -> 'resumo' ->> 'em_circulacao')::int, 315, 'em circulação: 135 + 70 + 70 + 25 + 10 + 5');
select is((public.bonus_trocas_da_equipe() -> 'resumo' ->> 'valor_do_bonus'), '0.20', 'com o valor de cada bônus para a conta de custo');
select is((public.bonus_trocas_da_equipe() -> 'resumo' ->> 'bonus_entregues_no_mes')::int, 30, 'bônus entregues no mês: 30');
select is((public.bonus_trocas_da_equipe() -> 'resumo' -> 'por_item' ->> 'Café'), '1', 'por item: 1 café');
reset role;
select public._pgtap_eu(public._pgtap_u('R'));
set local role authenticated;
select is(public.bonus_trocas_contagem(), 2, 'a recepção vê a mesma fila da clínica');
select is((public.bonus_trocas_da_equipe() ->> 'e_dono'), 'false', 'não é dona');
select is((public.bonus_trocas_da_equipe() -> 'resumo' ->> 'em_circulacao'), null, 'e não vê quanto os clientes têm guardado');
select is((public.bonus_trocas_da_equipe() -> 'resumo' ->> 'valor_do_bonus'), null, 'nem o valor do bônus');
select ok(not exists (select 1 from jsonb_array_elements(public.bonus_trocas_da_equipe() -> 'pendentes') e where e ? 'saldo' or e ? 'custo_do_cliente'), 'a fila da recepção não traz o saldo de ninguém');
select ok(exists (select 1 from jsonb_array_elements(public.bonus_trocas_da_equipe() -> 'pendentes') e where (e ->> 'codigo') ~ '^[A-HJ-NP-Z2-9]{4}$'), 'mas traz o código para conferir');
select throws_ok($$ select public.bonus_do_cliente_da_equipe(public._pgtap_p(1)) $$, '42501', null, 'a recepção não abre o saldo do cliente');
select throws_ok($$ select public.bonus_ajustar(public._pgtap_p(1), 10, 'Motivo válido aqui') $$, '42501', null, 'nem ajusta');
reset role;
select public._pgtap_eu(public._pgtap_u('S'));
set local role authenticated;
select is(public.bonus_trocas_contagem(), 1, 'S (sem clínica) vê só o pedido do cliente dele');
select is((public.bonus_trocas_da_equipe() ->> 'e_dono'), 'true', 'e é dono do próprio programa');
select throws_ok($$ select public.bonus_entregar_troca(public._pgtap_troca_id(public._pgtap_p(2), 'pedido', 'Café')) $$, '42501', null, 'S não entrega pedido da clínica');
reset role;
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select is(public.bonus_trocas_contagem(), 0, 'o cliente não vê fila nenhuma');
select throws_ok($$ select public.bonus_entregar_troca(public._pgtap_troca_id(public._pgtap_p(1), 'pedido', 'Desconto de 10% numa sessão')) $$, '42501', null, 'nem entrega o próprio pedido');
reset role;
set local role anon;
select throws_ok($$ select public.bonus_trocas_contagem() $$, '42501', null, 'visitante sem login não vê a fila');
reset role;

-- saldo do cliente para a equipe
select public._pgtap_eu(public._pgtap_u('B'));
set local role authenticated;
select is((public.bonus_do_cliente_da_equipe(public._pgtap_p(1)) ->> 'saldo')::int, 135, 'B vê o saldo do cliente dele');
select is((public.bonus_do_cliente_da_equipe(public._pgtap_p(1)) ->> 'reservado')::int, 100, 'com o reservado');
select is((public.bonus_do_cliente_da_equipe(public._pgtap_p(1)) ->> 'pode_ajustar'), 'false', 'mas não pode ajustar');
select is((select e ->> 'feito_por' from jsonb_array_elements(public.bonus_do_cliente_da_equipe(public._pgtap_p(1)) -> 'extrato') e where e ->> 'tipo' = 'ajuste' and (e ->> 'valor')::int = 100),
  'Ana Moura', 'o extrato da equipe mostra quem ajustou');
select is((select e ->> 'motivo' from jsonb_array_elements(public.bonus_do_cliente_da_equipe(public._pgtap_p(1)) -> 'extrato') e where e ->> 'tipo' = 'ajuste' and (e ->> 'valor')::int = 100),
  'Bônus de aniversário', 'e o motivo');
select is((public.bonus_do_cliente_da_equipe(public._pgtap_p(4)) ->> 'saldo')::int, 70, 'B vê o saldo de P4 (termo antigo), que é dele');
select throws_ok($$ select public.bonus_do_cliente_da_equipe(public._pgtap_p(2)) $$, '42501', null, 'mas não o do cliente do colega');
select throws_ok($$ select public.bonus_do_cliente_da_equipe(public._pgtap_p(3)) $$, '42501', null, 'nem o do cliente de outro profissional');
reset role;
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select is((public.bonus_do_cliente_da_equipe(public._pgtap_p(1)) ->> 'pode_ajustar'), 'true', 'A pode ajustar');
select is((public.bonus_do_cliente_da_equipe(public._pgtap_p(2)) ->> 'saldo')::int, 70, 'e vê o saldo do cliente do colega');
select throws_ok($$ select public.bonus_do_cliente_da_equipe(public._pgtap_p(4)) $$, '42501', null, 'mas não o de P4, que ainda não aceitou o termo atual');
select throws_ok($$ select public.bonus_do_cliente_da_equipe(public._pgtap_p(3)) $$, '42501', null, 'nem o do cliente do profissional sem clínica');
select throws_ok($$ select public.bonus_ajustar(public._pgtap_p(3), 10, 'Motivo válido aqui') $$, '42501', null, 'nem ajusta nele');
reset role;
select public._pgtap_eu(public._pgtap_u('D'));
set local role authenticated;
select throws_ok($$ select public.bonus_do_cliente_da_equipe(public._pgtap_p(1)) $$, '42501', null, 'o colega D não vê o saldo do cliente de B');
reset role;
select public._pgtap_eu(public._pgtap_u('S'));
set local role authenticated;
select is((public.bonus_do_cliente_da_equipe(public._pgtap_p(3)) ->> 'pode_ajustar'), 'true', 'S ajusta o cliente dele');
select throws_ok($$ select public.bonus_do_cliente_da_equipe(public._pgtap_p(1)) $$, '42501', null, 'e não vê o cliente da clínica');
reset role;
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select throws_ok($$ select public.bonus_do_cliente_da_equipe(public._pgtap_p(1)) $$, '42501', null, 'o cliente não abre a visão da equipe');
reset role;
set local role anon;
select throws_ok($$ select public.bonus_do_cliente_da_equipe(public._pgtap_p(1)) $$, '42501', null, 'e o visitante também não');
reset role;

-- extrato do cliente
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select is(jsonb_array_length(public.bonus_extrato_do_cliente(public._pgtap_p(1))), 17, 'extrato de P1: 11 ganhos + 4 trocas + 2 ajustes');
select is(jsonb_array_length(public.bonus_extrato_do_cliente(public._pgtap_p(1), 5)), 5, 'o limite corta');
select is((public.bonus_extrato_do_cliente(public._pgtap_p(1)) -> 0 ->> 'tipo'), 'troca', 'o mais novo vem primeiro');
select is((public.bonus_extrato_do_cliente(public._pgtap_p(1)) -> 0 ->> 'situacao'), 'recusado', 'o café recusado');
select is((public.bonus_extrato_do_cliente(public._pgtap_p(1)) -> 0 ->> 'anulado'), 'true', 'aparece apagado');
select ok(not exists (select 1 from jsonb_array_elements(public.bonus_extrato_do_cliente(public._pgtap_p(1))) e where e ->> 'feito_por' is not null or e ->> 'motivo' is not null),
  'o cliente não vê quem ajustou nem o motivo escrito pela equipe');
reset role;

-- rotina: a equipe entrega as trocas que sobraram
select public._pgtap_eu(public._pgtap_u('R'));
set local role authenticated;
select is((public.bonus_entregar_troca(public._pgtap_troca_id(public._pgtap_p(2), 'pedido', 'Café')) ->> 'status'), 'entregue', 'a recepção entrega o café de P2');
select is((select e ->> 'papel' from jsonb_array_elements(public.bonus_trocas_da_equipe() -> 'recentes') e where upper(e ->> 'paciente_nome') = 'CLIENTE 02 DO COLEGA'), 'recepcao', 'e a lista de entregas recentes diz que foi a recepção');
select is((select e ->> 'resolvido_por' from jsonb_array_elements(public.bonus_trocas_da_equipe() -> 'recentes') e where upper(e ->> 'paciente_nome') = 'CLIENTE 02 DO COLEGA'), 'Rita Lopes', 'com o nome de quem entregou');
select is((select e ->> 'papel' from jsonb_array_elements(public.bonus_trocas_da_equipe() -> 'recentes') e where upper(e ->> 'paciente_nome') = 'CLIENTE 01 PRINCIPAL'), 'profissional', 'e a entrega do café de P1 foi do profissional');
reset role;

-- ══ 7) 02/02/2027: janeiro fechou ══
select public._pgtap_hoje('2027-02-02');
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select is((public.bonus_do_cliente(public._pgtap_p(1)) ->> 'saldo')::int, 235, 'o pedido do desconto venceu (valia até 27/01): os 100 voltam');
select is((public.bonus_do_cliente(public._pgtap_p(1)) ->> 'reservado')::int, 0, 'nada reservado');
select is(jsonb_array_length(public.bonus_do_cliente(public._pgtap_p(1)) -> 'pedidos'), 0, 'e nenhum pedido aberto');
reset role;
select is((select status from public.bonus_trocas where paciente_id = public._pgtap_p(1) and item_nome like 'Desconto%'), 'vencido', 'o pedido ficou "vencido"');
select is(public._pgtap_n(public._pgtap_p(1), 'mes_sem_faltar'), 0, 'P1 faltou em janeiro (agendamento "faltou"): sem bônus de mês sem faltar');

select public._pgtap_eu(public._pgtap_u('B'));
set local role authenticated;
select is(public.bonus_trocas_contagem(), 0, 'o pedido de P4 passou da validade: não conta mais como para entregar');
select is(jsonb_array_length(public.bonus_trocas_da_equipe() -> 'pendentes'), 0, 'e a fila dele se limpa');
select throws_ok($$ select public.bonus_entregar_troca(public._pgtap_troca_id(public._pgtap_p(4), 'vencido')) $$,
  'P0001', 'troca_ja_resolvida', 'e um pedido vencido não pode mais ser entregue');
reset role;
select is(public._pgtap_saldo(public._pgtap_p(4)), 100, 'P4 recebe os 30 de volta quando a fila é varrida');

select public._bonus_sincronizar(public._pgtap_p(6));
select is(public._pgtap_saldo(public._pgtap_p(6)), 25, 'P6: 10 dos dois carimbos + 15 do mês sem faltar (janeiro fechado, com sessão e sem falta)');
select is((select l.ocorrido_em::text from public.bonus_lancamentos l where l.paciente_id = public._pgtap_p(6) and l.regra = 'mes_sem_faltar'), '2027-02-01', 'o bônus nasce no 1º dia do mês seguinte');
select is((select l.competencia::text from public.bonus_lancamentos l where l.paciente_id = public._pgtap_p(6) and l.regra = 'mes_sem_faltar'), '2027-02-01', 'e conta no teto de fevereiro');
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select public.bonus_programa_salvar('{"v_pagamento": 0}'::jsonb);
reset role;
select public._bonus_sincronizar(public._pgtap_p(7));
select is(public._pgtap_n(public._pgtap_p(7), 'mes_sem_faltar'), 0, 'P7 teve falta marcada na sessão: sem bônus de mês sem faltar');
select is(public._pgtap_saldo(public._pgtap_p(7)), 5, 'e, com a regra de pagamento em 0, as duas vendas confirmadas de fevereiro não rendem bônus: continua 5');

-- regras de pagamento
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select public.bonus_programa_salvar('{"v_pagamento": 5, "max_pagamentos_mes": 1}'::jsonb);
reset role;
select public._bonus_sincronizar(public._pgtap_p(7));
select is(public._pgtap_saldo(public._pgtap_p(7)), 10, 'com limite de 1 pagamento por mês, entra só o primeiro dia (01/02)');
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select public.bonus_programa_salvar('{"max_pagamentos_mes": 8}'::jsonb);
reset role;
select public._bonus_sincronizar(public._pgtap_p(7));
select is(public._pgtap_saldo(public._pgtap_p(7)), 15, 'subindo o limite, o segundo dia (02/02) entra');
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select public.bonus_programa_salvar('{"v_carimbo": 7}'::jsonb);
reset role;
select public._bonus_sincronizar(public._pgtap_p(1));
select is((select count(*)::int from public.bonus_lancamentos where paciente_id = public._pgtap_p(1) and regra = 'carimbo' and valor = 5), 7, 'mudar o valor da regra não mexe no que já foi ganho');
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select public.bonus_programa_salvar('{"v_carimbo": 5}'::jsonb);
reset role;

-- rotina diária do banco
select is((public.bonus_rotina_diaria() ->> 'falhas')::int, 0, 'a rotina diária passa por todo mundo sem falha');
select is((public.bonus_rotina_diaria() ->> 'clientes')::int, 7, 'e cuida dos 7 clientes dos dois programas ligados');
select is(public._pgtap_saldo(public._pgtap_p(3)), 115, 'e varre o pedido vencido do cliente do profissional sem clínica: 70 + 30 que voltam + 15 do mês sem faltar');

-- ══ 8) Lotes e validade ══
select public._pgtap_hoje('2028-01-06');
select is(public._pgtap_saldo(public._pgtap_p(6)), 20, 'P6 em 06/01/2028: o carimbo de 05/01/2027 venceu (-5)');
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select is((public.bonus_do_cliente_da_equipe(public._pgtap_p(6)) -> 'vencem' ->> 'quantidade')::int, 5, 'a equipe vê que 5 bônus vencem em breve');
select is((public.bonus_do_cliente_da_equipe(public._pgtap_p(6)) -> 'vencem' ->> 'quando'), '2028-01-12', 'no dia 12/01/2028');
select is((select (e ->> 'valor')::int from jsonb_array_elements(public.bonus_do_cliente_da_equipe(public._pgtap_p(6)) -> 'extrato') e where e ->> 'tipo' = 'vencimento'), -5, 'o extrato mostra o vencimento');
select is((public.bonus_ajustar(public._pgtap_p(6), -10, 'Correção de lançamento') ->> 'saldo')::int, 10, 'tirar 10 deixa 10');
reset role;
select public._pgtap_hoje('2028-01-13');
select is(public._pgtap_saldo(public._pgtap_p(6)), 10, 'o ajuste gastou primeiro o lote que vence antes: em 13/01 o saldo continua 10 (se gastasse o outro, cairia para 5)');
select public._pgtap_hoje('2028-02-02');
select is(public._pgtap_saldo(public._pgtap_p(6)), 0, 'e em 02/02/2028 o último lote venceu: 0');
select is(public._pgtap_saldo(public._pgtap_p(1)), 0, 'P1 também: tudo o que ganhou há mais de 12 meses venceu');

-- desligar e ligar de novo
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select is((public.bonus_programa_salvar('{"ativo": false}'::jsonb) -> 'programa' ->> 'ativo'), 'false', 'a administradora desliga o programa');
reset role;
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select is((public.bonus_do_cliente(public._pgtap_p(1)) ->> 'ativo'), 'false', 'o cliente volta a ver "bônus desligado"');
select throws_ok($$ select public.bonus_pedir_troca(public._pgtap_p(1), public._pgtap_item_id('Café')) $$, 'P0001', 'programa_desligado', 'e não pede troca');
reset role;
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select is((public.bonus_programa_salvar('{"ativo": true}'::jsonb) -> 'programa' ->> 'desde'), '2028-02-02', 'ligar de novo recomeça do dia de hoje');
reset role;
select public._bonus_sincronizar(public._pgtap_p(1));
select is(public._pgtap_n(public._pgtap_p(1)), 11, 'e nada de antes é ganho de novo');


-- ══ 9) Lacunas que a mutação mostrou ══
-- (programa ligado de novo em 02/02/2028 e todo o saldo antigo venceu: o ajuste manual dá saldo para pedir)
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select is((public.bonus_ajustar(public._pgtap_p(1), 500, 'Saldo para testar os pedidos') ->> 'saldo')::int, 500, 'ajuste manual de 500 dá saldo para pedir');
reset role;
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select is((public.bonus_pedir_troca(public._pgtap_p(1), public._pgtap_item_id('Café')) ->> 'valido_ate'), '2028-02-09', 'o código vale 7 dias (pedido em 02/02, vale até 09/02)');
select lives_ok($$ select public.bonus_pedir_troca(public._pgtap_p(1), public._pgtap_item_id('Café')) $$, 'segundo pedido aberto');
select lives_ok($$ select public.bonus_pedir_troca(public._pgtap_p(1), public._pgtap_item_id('Café')) $$, 'terceiro');
select lives_ok($$ select public.bonus_pedir_troca(public._pgtap_p(1), public._pgtap_item_id('Café')) $$, 'quarto');
select lives_ok($$ select public.bonus_pedir_troca(public._pgtap_p(1), public._pgtap_item_id('Café')) $$, 'quinto');
select throws_ok($$ select public.bonus_pedir_troca(public._pgtap_p(1), public._pgtap_item_id('Café')) $$, 'P0001', 'muitos_pedidos', 'o sexto pedido aberto não passa (limite de 5)');
reset role;

-- cliente que encerrou o vínculo some das trocas da equipe e da rotina
select is((public.bonus_rotina_diaria() ->> 'clientes')::int, 7, 'a rotina diária cuida dos 7 clientes com vínculo');
update public.pacientes set vinculo_encerrado_em = now() where id = public._pgtap_p(1);
select public._pgtap_eu(public._pgtap_u('B'));
set local role authenticated;
select is((select count(*)::int from jsonb_array_elements(public.bonus_trocas_da_equipe() -> 'pendentes') p where p ->> 'paciente_id' = public._pgtap_p(1)::text), 0,
  'quem encerrou o vínculo não aparece nas trocas para entregar');
select throws_ok($$ select public.bonus_entregar_troca(public._pgtap_troca_id(public._pgtap_p(1), 'pedido')) $$, '42501', null, 'e a equipe não entrega o pedido dele');
reset role;
select is((public.bonus_rotina_diaria() ->> 'clientes')::int, 6, 'a rotina diária também deixa esse cliente de fora (6)');
update public.pacientes set vinculo_encerrado_em = null where id = public._pgtap_p(1);
select is((public.bonus_rotina_diaria() ->> 'clientes')::int, 7, 'reaberto o vínculo, volta para a rotina (7)');

-- pedido que passou da validade não pode mais ser entregue (mesmo antes de a rotina varrer)
select public._pgtap_hoje('2028-02-20');
select public._pgtap_eu(public._pgtap_u('B'));
set local role authenticated;
select throws_ok($$ select public.bonus_entregar_troca(public._pgtap_troca_id(public._pgtap_p(1), 'pedido')) $$, 'P0001', 'pedido_vencido', 'pedido de 02/02 em 20/02 já venceu: não se entrega');
reset role;

-- quem define regras precisa ter programa
insert into auth.users (id, email) values ('99999999-9999-4999-8999-999999999999', 'sem.programa@teste.invalid');
insert into public.profiles (user_id, email, nome, sobrenome) values ('99999999-9999-4999-8999-999999999999', 'sem.programa@teste.invalid', 'Paula', 'Nunes');
select public._pgtap_eu('99999999-9999-4999-8999-999999999999');
set local role authenticated;
select throws_ok($$ select public.bonus_programa_salvar('{"ativo": true}'::jsonb) $$, 'P0001', 'programa_inexistente', 'salvar regras sem ter aberto o programa não cria nada');
select throws_ok($$ select public.bonus_item_salvar('{"nome": "Chá", "tipo": "brinde", "custo": 20}'::jsonb) $$, 'P0001', 'programa_inexistente', 'nem mexe em catálogo que não existe');
reset role;
select is((select count(*)::int from public.bonus_programas), 2, 'continuam só os dois programas');

-- programa desligado: ninguém ganha nada novo
create temp table _n_antes as select public._pgtap_n(public._pgtap_p(2)) as n;
select public._pgtap_sessoes(public._pgtap_p(2), public._pgtap_u('D'), array['2028-02-15']);
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select public.bonus_programa_salvar('{"ativo": false}'::jsonb);
reset role;
select public._bonus_sincronizar(public._pgtap_p(2));
select is(public._pgtap_n(public._pgtap_p(2)), (select n from _n_antes), 'com o programa desligado, a sessão nova não rende bônus');
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select public.bonus_programa_salvar('{"ativo": true}'::jsonb);
reset role;
select public._bonus_sincronizar(public._pgtap_p(2));
select is(public._pgtap_n(public._pgtap_p(2)), (select n from _n_antes), 'ligar de novo recomeça de hoje (20/02): a sessão de 15/02 continua sem valer');

select * from finish();
rollback;
