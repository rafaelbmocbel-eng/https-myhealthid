-- Piloto do bônus: o programa liga só para os clientes que o administrador escolheu.
--   Clínica 1: A = administradora (dona do programa), B e D = profissionais, R = recepção.   S = profissional sem clínica.
--   P1 (B, user c1) entra, ganha, é tirada e volta.  P2 (B) nunca entra (e depois o programa abre para todos).  P3 (D) entra (cliente do colega).
--   P4 (S) cliente do profissional sem clínica.  P5 (B) termo antigo: o administrador não a vê.
--   Linha do tempo (a data de "hoje" é trocada no meio do teste):
--     23/12/2026  o programa liga em modo piloto e P1, P3 entram     20/01/2027  P1 tem o que ganhou; P1 pede e cancela troca
--     21/01/2027  P1 é tirada (saldo fica)     01/02/2027  P1 volta     10/02/2027  o programa abre para todos
begin;
select plan(87);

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
    when 'c2' then 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2' when 'c3' then 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3' end)::uuid $$;
create function public._pgtap_p(n int) returns uuid language sql immutable as $$
  select ('72000000-0000-4000-8000-00000000000' || n)::uuid $$;
create function public._pgtap_sessoes(pac uuid, ter uuid, dias text[]) returns void language sql as $$
  insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
  select pac, ter, (d || ' 17:00-03')::timestamptz, (d || ' 18:00-03')::timestamptz, 'concluido' from unnest(dias) d $$;
create function public._pgtap_prog(solo boolean default false) returns uuid language sql security definer set search_path = public as $$
  select g.id from public.bonus_programas g
   where case when solo then g.terapeuta_id = public._pgtap_u('S') else g.clinica_id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1' end $$;
create function public._pgtap_item_id(p_nome text) returns uuid language sql security definer set search_path = public as $$
  select i.id from public.bonus_itens i where i.programa_id = public._pgtap_prog() and i.nome = p_nome $$;
create function public._pgtap_troca_id(pac uuid, p_status text) returns uuid language sql security definer set search_path = public as $$
  select t.id from public.bonus_trocas t where t.paciente_id = pac and t.status = p_status limit 1 $$;
create function public._pgtap_n(pac uuid, p_regra text default null) returns int language sql security definer set search_path = public as $$
  select count(*)::int from public.bonus_lancamentos l where l.paciente_id = pac and l.tipo = 'ganho' and (p_regra is null or l.regra = p_regra) $$;
create function public._pgtap_saldo(pac uuid) returns int language sql security definer set search_path = public as $$
  select public._bonus_saldo(pac) $$;

select public._pgtap_hoje('2026-12-23');

insert into auth.users (id, email) values
  (public._pgtap_u('A'), 'admin.a@teste.invalid'), (public._pgtap_u('B'), 'prof.b@teste.invalid'),
  (public._pgtap_u('D'), 'prof.d@teste.invalid'), (public._pgtap_u('R'), 'recepcao.r@teste.invalid'),
  (public._pgtap_u('S'), 'prof.s@teste.invalid'), (public._pgtap_u('c1'), 'cliente.1@teste.invalid'),
  (public._pgtap_u('c2'), 'cliente.2@teste.invalid'), (public._pgtap_u('c3'), 'cliente.3@teste.invalid');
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
  (public._pgtap_p(2), public._pgtap_u('B'), 'Cliente 02', 'Fora do piloto', '1.1', public._pgtap_u('c2')),
  (public._pgtap_p(3), public._pgtap_u('D'), 'Cliente 03', 'Do colega', '1.1', public._pgtap_u('c3')),
  (public._pgtap_p(4), public._pgtap_u('S'), 'Cliente 04', 'Sem clínica', '1.1', null),
  (public._pgtap_p(5), public._pgtap_u('B'), 'Cliente 05', 'Termo antigo', null, null);

-- Fatos. P1: dois dias antes do programa (22 e 23/12) e, em janeiro, quatro dias cheios; depois da saída, três dias que não valem; depois do
-- retorno, dois dias que valem.  P2: o mesmo dezembro e janeiro, mas nunca entra.  P3: um dia em janeiro.
select public._pgtap_sessoes(public._pgtap_p(1), public._pgtap_u('B'), array['2026-12-22', '2026-12-23', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08',
  '2027-01-25', '2027-01-26', '2027-01-27', '2027-02-02', '2027-02-03']);
select public._pgtap_sessoes(public._pgtap_p(2), public._pgtap_u('B'), array['2026-12-22', '2026-12-23', '2027-01-05', '2027-01-06', '2027-02-02', '2027-02-11', '2027-02-12']);
select public._pgtap_sessoes(public._pgtap_p(3), public._pgtap_u('D'), array['2027-01-05']);
select public._pgtap_sessoes(public._pgtap_p(4), public._pgtap_u('S'), array['2026-12-23', '2027-01-05']);

-- ══ 1) Permissões ══
select ok(has_function_privilege('authenticated', 'public.bonus_piloto_listar()', 'execute')
      and has_function_privilege('authenticated', 'public.bonus_piloto_buscar(text)', 'execute')
      and has_function_privilege('authenticated', 'public.bonus_piloto_adicionar(uuid[])', 'execute')
      and has_function_privilege('authenticated', 'public.bonus_piloto_tirar(uuid)', 'execute'),
  'o app chama as quatro funções do piloto');
select ok(not has_function_privilege('anon', 'public.bonus_piloto_listar()', 'execute')
      and not has_function_privilege('anon', 'public.bonus_piloto_buscar(text)', 'execute')
      and not has_function_privilege('anon', 'public.bonus_piloto_adicionar(uuid[])', 'execute')
      and not has_function_privilege('anon', 'public.bonus_piloto_tirar(uuid)', 'execute'),
  'visitante sem login não chama nenhuma');
select ok(not has_function_privilege('authenticated', 'public._bonus_programa_bruto(uuid)', 'execute')
      and not has_function_privilege('authenticated', 'public._bonus_programa_do_paciente(uuid)', 'execute')
      and not has_function_privilege('anon', 'public._bonus_programa_bruto(uuid)', 'execute'),
  'as contas de dentro (programa do cliente) ninguém de fora chama direto');
select public._pgtap_eu(public._pgtap_u('B'));
set local role authenticated;
select throws_ok($$ select count(*) from public.bonus_piloto_clientes $$, '42501', null, 'o app não lê a lista do piloto direto');
reset role;

-- ══ 2) Sem piloto nada muda: o programa é da clínica inteira ══
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select is((public.bonus_programa_obter() -> 'programa' ->> 'so_piloto'), 'false', 'o programa nasce sem piloto');
select is((public.bonus_programa_obter() -> 'programa' ->> 'piloto_total'), '0', 'e sem ninguém no piloto');
select is((public.bonus_programa_salvar('{"ativo": true}'::jsonb) -> 'programa' ->> 'desde'), '2026-12-23', 'ligar sem piloto continua valendo para todos, a partir de hoje');
select is((public.bonus_do_cliente_da_equipe(public._pgtap_p(2)) -> 'piloto' ->> 'modo'), 'false', 'a equipe vê que não é modo piloto');
select is((public.bonus_do_cliente_da_equipe(public._pgtap_p(2)) -> 'piloto' ->> 'participa'), 'true', 'e que o cliente participa do bônus como todos');
reset role;
select public._pgtap_eu(public._pgtap_u('c2'));
set local role authenticated;
select is((public.bonus_do_cliente(public._pgtap_p(2)) ->> 'ativo'), 'true', 'cliente fora de qualquer piloto vê o bônus como antes');
select is((public.bonus_do_cliente(public._pgtap_p(2)) ->> 'piloto'), 'false', 'e não vê aviso de grupo de teste');
reset role;
select is(public._pgtap_n(public._pgtap_p(2), 'carimbo'), 1, 'e ganha: só o carimbo de 23/12, o que veio antes do programa não vale');

-- ══ 3) A administradora passa o programa para piloto ══
select public._pgtap_eu(public._pgtap_u('B'));
set local role authenticated;
select throws_ok($$ select public.bonus_piloto_listar() $$, '42501', 'so_administrador', 'colega de clínica não vê a lista do piloto');
select throws_ok($$ select public.bonus_piloto_adicionar(array[public._pgtap_p(1)]) $$, '42501', null, 'nem coloca cliente no piloto');
select throws_ok($$ select public.bonus_programa_salvar('{"so_piloto": true}'::jsonb) $$, '42501', null, 'nem muda o modo do programa');
reset role;
select public._pgtap_eu(public._pgtap_u('R'));
set local role authenticated;
select throws_ok($$ select public.bonus_piloto_buscar('cliente') $$, '42501', null, 'a recepção também não');
reset role;
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select is((public.bonus_programa_salvar('{"so_piloto": true}'::jsonb) -> 'programa' ->> 'so_piloto'), 'true', 'a administradora liga o modo piloto');
select is((public.bonus_programa_salvar('{}'::jsonb) -> 'programa' ->> 'aberto_a_todos_desde'), null, 'sem "aberto para todos" enquanto vale o piloto');
select throws_ok($$ select public.bonus_programa_salvar('{"convites_ativo": true}'::jsonb) $$, '22023', 'convites_so_sem_piloto', 'com piloto valendo, os convites não ligam');
select throws_ok($$ select public.bonus_programa_salvar('{"so_piloto": true, "convites_ativo": true}'::jsonb) $$, '22023', 'convites_so_sem_piloto', 'nem os dois na mesma vez');
select is((public.bonus_do_cliente_da_equipe(public._pgtap_p(2)) ->> 'ativo'), 'false', 'P2, fora do piloto, deixa de ter bônus para a equipe');
select is((public.bonus_do_cliente_da_equipe(public._pgtap_p(2)) -> 'piloto' ->> 'modo'), 'true', 'a equipe vê que o programa está em piloto');
select is((public.bonus_do_cliente_da_equipe(public._pgtap_p(2)) -> 'piloto' ->> 'participa'), 'false', 'e que P2 não participa');
select is((public.bonus_do_cliente_da_equipe(public._pgtap_p(2)) -> 'piloto' ->> 'pode_gerir'), 'true', 'a administradora pode colocar P2 no piloto');
select is((public.bonus_do_cliente_da_equipe(public._pgtap_p(2)) ->> 'programa_ligado'), 'true', 'a equipe também vê que o programa está ligado');
select throws_ok($$ select public.bonus_ajustar(public._pgtap_p(2), 50, 'Cortesia da equipe') $$, '42501', 'so_o_dono_do_programa', 'não se ajusta bônus de quem está fora do piloto');
reset role;
select public._pgtap_eu(public._pgtap_u('B'));
set local role authenticated;
select is((public.bonus_do_cliente_da_equipe(public._pgtap_p(2)) -> 'piloto' ->> 'pode_gerir'), 'false', 'o profissional vê o estado, mas não gerencia');
reset role;
select public._pgtap_eu(public._pgtap_u('c2'));
set local role authenticated;
select is((public.bonus_do_cliente(public._pgtap_p(2)) ->> 'ativo'), 'false', 'P2 não vê aba Bônus: o piloto não a inclui');
select throws_ok($$ select public.bonus_pedir_troca(public._pgtap_p(2), gen_random_uuid()) $$, 'P0001', 'programa_desligado', 'e não pede troca');
reset role;

select throws_ok($$ update public.bonus_programas set convites_ativo = true where id = public._pgtap_prog() $$, '23514', null, 'a tabela também recusa piloto com convites ligados');

-- ══ 4) Escolher quem entra ══
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select is(public.bonus_piloto_buscar('x'), '[]'::jsonb, 'a busca precisa de pelo menos 2 letras');
select is(jsonb_array_length(public.bonus_piloto_buscar('cliente')), 3, 'a busca acha P1, P2 e P3 (P4 é de outra equipe e P5 não aceitou o termo atual)');
select is((public.bonus_piloto_buscar('cliente 03') -> 0 ->> 'profissional_nome'), 'Daniela Prado', 'mostra o profissional de cada cliente');
select is((public.bonus_piloto_buscar('cliente 03') -> 0 ->> 'classificacao'), 'inicio', 'e a classificação');
select is(public.bonus_piloto_buscar('cliente 04'), '[]'::jsonb, 'cliente do profissional sem clínica não aparece');
select throws_ok($$ select public.bonus_piloto_adicionar(array[public._pgtap_p(4)]) $$, '42501', 'cliente_fora_da_equipe', 'nem entra no piloto da clínica');
select throws_ok($$ select public.bonus_piloto_adicionar(array[public._pgtap_p(5)]) $$, '42501', 'cliente_fora_da_equipe', 'cliente que não aceitou o termo atual também não');
select throws_ok($$ select public.bonus_piloto_adicionar('{}'::uuid[]) $$, '22023', 'dados_invalidos', 'lista vazia não vale');
select throws_ok($$ select public.bonus_piloto_adicionar(array[public._pgtap_p(1), gen_random_uuid()]) $$, '42501', 'cliente_fora_da_equipe', 'um nome inválido na lista derruba todos');
select is((public.bonus_piloto_listar() ->> 'total')::int, 0, 'depois do erro, ninguém entrou');
select is((public.bonus_piloto_adicionar(array[public._pgtap_p(1), public._pgtap_p(3), public._pgtap_p(1)]) ->> 'adicionados')::int, 2, 'entram P1 e P3 (nome repetido conta uma vez)');
select is((public.bonus_piloto_adicionar(array[public._pgtap_p(1)]) ->> 'adicionados')::int, 0, 'colocar de novo quem já está não faz nada');
select is((public.bonus_piloto_listar() ->> 'total')::int, 2, 'dois no piloto');
select is((public.bonus_piloto_listar() -> 'clientes' -> 0 ->> 'nome'), 'CLIENTE 01', 'a lista vem em ordem alfabética');
select is((public.bonus_piloto_listar() -> 'clientes' -> 0 ->> 'desde'), '2026-12-23', 'com o dia em que entrou');
select is((public.bonus_piloto_listar() -> 'clientes' -> 0 ->> 'profissional_nome'), 'Bruno Alves', 'e o profissional');
select is(jsonb_array_length(public.bonus_piloto_buscar('cliente')), 1, 'quem já está no piloto sai da busca');
select is((public.bonus_programa_obter() -> 'programa' ->> 'piloto_total'), '2', 'e as regras mostram quantos estão no piloto');
reset role;

-- ══ 5) Quem está no piloto ganha a partir do dia em que entrou ══
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select is((public.bonus_do_cliente(public._pgtap_p(1)) ->> 'ativo'), 'true', 'P1, no piloto, vê o bônus');
select is((public.bonus_do_cliente(public._pgtap_p(1)) ->> 'piloto'), 'true', 'e o aviso de grupo de teste');
select is((public.bonus_do_cliente(public._pgtap_p(1)) ->> 'saldo')::int, 5, 'P1: só o carimbo de 23/12 (o de 22/12 é antes de entrar)');
reset role;
select public._pgtap_eu(public._pgtap_u('c3'));
set local role authenticated;
select is((public.bonus_do_cliente(public._pgtap_p(3)) ->> 'saldo')::int, 0, 'P3 entrou no piloto, mas ainda não teve sessão depois');
reset role;
select public._pgtap_hoje('2027-01-20');
select public.bonus_rotina_diaria();
select is(public._pgtap_n(public._pgtap_p(1), 'carimbo'), 5, 'P1: 1 de dezembro + 4 de janeiro');
select is(public._pgtap_n(public._pgtap_p(3), 'carimbo'), 1, 'P3: o carimbo de 05/01 (entrou antes)');
select is(public._pgtap_n(public._pgtap_p(2)), 1, 'P2, fora do piloto, a rotina diária não lança nada novo, mesmo com sessões: só o carimbo de antes do piloto');
select is(public._pgtap_n(public._pgtap_p(4)), 0, 'P4 (outra equipe) ainda não tem programa');

-- ══ 6) A equipe tira e recoloca um cliente ══
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select is((public.bonus_ajustar(public._pgtap_p(1), 100, 'Cortesia de teste') ->> 'saldo')::int, 125, 'a administradora ajusta o saldo de quem está no piloto: 25 + 100');
reset role;
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select is((public.bonus_pedir_troca(public._pgtap_p(1), public._pgtap_item_id('Café')) ->> 'saldo')::int, 95, 'P1 pede um café (30 pontos)');
reset role;
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select throws_ok($$ select public.bonus_piloto_tirar(public._pgtap_p(1)) $$, 'P0001', 'troca_pendente', 'com pedido de troca aberto, não dá para tirar');
reset role;
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select is((public.bonus_cancelar_troca(public._pgtap_troca_id(public._pgtap_p(1), 'pedido')) ->> 'saldo')::int, 125, 'o cliente cancela o pedido e o saldo volta');
reset role;
select public._pgtap_sessoes(public._pgtap_p(1), public._pgtap_u('B'), array['2027-01-21']);
select public._pgtap_hoje('2027-01-21');
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select throws_ok($$ select public.bonus_piloto_tirar(public._pgtap_p(2)) $$, 'P0001', 'nao_esta_no_piloto', 'quem não está no piloto não sai dele');
select is((public.bonus_piloto_tirar(public._pgtap_p(1)) ->> 'total')::int, 1, 'P1 sai do piloto: sobra um');
reset role;
select is(public._pgtap_n(public._pgtap_p(1), 'carimbo'), 6, 'antes de sair, o servidor apura o carimbo do dia 21/01');
select is(public._pgtap_saldo(public._pgtap_p(1)), 130, 'e o saldo dela fica guardado, com esse carimbo');
select is((select x.saiu_em::text from public.bonus_piloto_clientes x where x.paciente_id = public._pgtap_p(1)), '2027-01-21', 'com o dia em que saiu');
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select is((public.bonus_do_cliente(public._pgtap_p(1)) ->> 'ativo'), 'false', 'fora do piloto ela não vê o bônus');
reset role;
select public._pgtap_hoje('2027-01-28');
select public.bonus_rotina_diaria();
select is(public._pgtap_n(public._pgtap_p(1), 'carimbo'), 6, 'as sessões de 25 a 27/01 não geram bônus');
select is(public._pgtap_saldo(public._pgtap_p(1)), 130, 'e o saldo continua o mesmo');
select public._pgtap_hoje('2027-02-01');
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select is((public.bonus_do_cliente_da_equipe(public._pgtap_p(1)) -> 'piloto' ->> 'participa'), 'false', 'a equipe vê P1 fora do piloto');
select is((public.bonus_piloto_adicionar(array[public._pgtap_p(1)]) ->> 'adicionados')::int, 1, 'P1 volta ao piloto');
select is((public.bonus_do_cliente_da_equipe(public._pgtap_p(1)) -> 'piloto' ->> 'desde'), '2027-02-01', 'contando a partir do dia em que voltou');
select is((public.bonus_do_cliente_da_equipe(public._pgtap_p(1)) ->> 'saldo')::int, 130, 'com o saldo de volta');
reset role;
select public._pgtap_hoje('2027-02-05');
select public.bonus_rotina_diaria();
select is(public._pgtap_n(public._pgtap_p(1), 'carimbo'), 8, 'depois da volta contam as sessões de 02 e 03/02, não as de janeiro');

-- ══ 7) Abrir para todos ══
select public._pgtap_hoje('2027-02-10');
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select is((public.bonus_programa_salvar('{"so_piloto": false}'::jsonb) -> 'programa' ->> 'aberto_a_todos_desde'), '2027-02-10', 'abrir para todos guarda o dia');
select is((public.bonus_programa_salvar('{}'::jsonb) -> 'programa' ->> 'aberto_a_todos_desde'), '2027-02-10', 'e salvar outra coisa depois não muda esse dia');
reset role;
select public._pgtap_eu(public._pgtap_u('c2'));
set local role authenticated;
select is((public.bonus_do_cliente(public._pgtap_p(2)) ->> 'ativo'), 'true', 'P2 passa a ver o bônus');
select is((public.bonus_do_cliente(public._pgtap_p(2)) ->> 'piloto'), 'false', 'sem o aviso de grupo de teste');
reset role;
select public._pgtap_hoje('2027-02-15');
select public.bonus_rotina_diaria();
select is(public._pgtap_n(public._pgtap_p(2), 'carimbo'), 3, 'P2 conta de 10/02 em diante (11 e 12/02), não o que veio durante o teste');
select is(public._pgtap_n(public._pgtap_p(1), 'carimbo'), 8, 'P1 mantém o que ganhou');
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select is((public.bonus_programa_salvar('{"convites_ativo": true}'::jsonb) -> 'programa' ->> 'convites_ativo'), 'true', 'sem piloto, os convites podem ligar');
select throws_ok($$ select public.bonus_programa_salvar('{"so_piloto": true}'::jsonb) $$, '22023', 'convites_so_sem_piloto', 'e voltar ao piloto com convites ligados é recusado');

-- ══ 8) O profissional sem clínica tem o próprio piloto ══
select public._pgtap_eu(public._pgtap_u('S'));
set local role authenticated;
select is((public.bonus_programa_obter() -> 'programa' ->> 'ativo'), 'false', 'o profissional sem clínica abre o programa dele');
select is((public.bonus_programa_salvar('{"ativo": true, "so_piloto": true}'::jsonb) -> 'programa' ->> 'so_piloto'), 'true', 'o profissional sem clínica também liga o modo piloto');
select throws_ok($$ select public.bonus_piloto_adicionar(array[public._pgtap_p(1)]) $$, '42501', 'cliente_fora_da_equipe', 'e não coloca cliente de outra equipe');
select is((public.bonus_piloto_adicionar(array[public._pgtap_p(4)]) ->> 'adicionados')::int, 1, 'mas coloca o próprio cliente');
select is((public.bonus_piloto_listar() ->> 'total')::int, 1, 'a lista dele só tem o próprio cliente');
reset role;
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select is((public.bonus_piloto_listar() ->> 'total')::int, 2, 'e a lista da clínica não se mistura com a dele (P1 e P3)');
reset role;

select * from finish();
rollback;
