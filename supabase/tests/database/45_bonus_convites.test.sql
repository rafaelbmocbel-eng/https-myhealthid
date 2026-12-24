-- Bônus do cliente (etapa 2): convidar amigos e familiares. O link é pessoal, o cadastro só vira convite quando a pessoa é NOVA,
-- o bônus entra quando a pessoa convidada faz a primeira sessão e quem convidou nunca vê mais que o primeiro nome (se deixaram).
--   Clínica 1: A = administradora (dona do programa), B e D = profissionais, R = recepção.   S = profissional sem clínica.
--   P1 (B) quem convida, com sessão feita.  P2 (D) cliente do colega.  P3 (S) cliente do profissional sem clínica.
--   P4 (B) ainda sem sessão (não pode convidar).  E1 (D), E2 (B), E3 (B): clientes antigos, sem sessão.
--   N1 a N11: cadastros novos feitos pelo link (a Edge Function os cria e chama bonus_convite_registrar_cadastro).
--   Linha do tempo (a data de "hoje" é trocada no meio do teste):
--     23/12/2026 programa e convites ligam, cadastros          28/12/2026 sessões, pagamento, limite do mês e a equipe
--     05/01/2027 a fila anda, convites desligados congelam     22/02/2027 e 01/03/2027 vencimento    12/03/2027 rotina diária
begin;
select plan(202);

create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;
create function public._pgtap_hoje(d date) returns void language plpgsql as $$
begin
  execute format('create or replace function public._cartao_hoje() returns date language sql stable as $f$ select date %L $f$', d);
  discard plans;
end $$;
create function public._pgtap_u(q text) returns uuid language sql immutable as $$
  select (case q
    when 'A' then 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1' when 'B' then 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'
    when 'D' then 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1' when 'R' then 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1'
    when 'S' then '51515151-5151-4515-8515-515151515151' when 'c1' then 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'
    when 'c2' then 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2' when 'c3' then 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3'
    when 'c4' then 'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c4c4' end)::uuid $$;
create function public._pgtap_p(n int) returns uuid language sql immutable as $$
  select ('72000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function public._pgtap_novo(k int) returns uuid language sql immutable as $$ select public._pgtap_p(20 + k) $$;
create function public._pgtap_sessoes(pac uuid, ter uuid, dias text[]) returns void language sql as $$
  insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
  select pac, ter, (d || ' 17:00-03')::timestamptz, (d || ' 18:00-03')::timestamptz, 'concluido' from unnest(dias) d $$;
create function public._pgtap_cod(pac uuid) returns text language sql security definer set search_path = public as $$
  select c.codigo from public.bonus_convite_codigos c where c.paciente_id = pac $$;
create function public._pgtap_reg(cod text, pac uuid, tipo text default 'amigo', avisar boolean default false) returns jsonb
  language sql security definer set search_path = public as $$
  select public.bonus_convite_registrar_cadastro(cod, pac, tipo, avisar) $$;
create function public._pgtap_conv(pac uuid) returns jsonb language sql security definer set search_path = public as $$
  select to_jsonb(c) from public.bonus_convites c where c.convidado_id = pac $$;
create function public._pgtap_cid(pac uuid) returns uuid language sql security definer set search_path = public as $$
  select c.id from public.bonus_convites c where c.convidado_id = pac $$;
create function public._pgtap_qtd(pac uuid, p_regra text) returns int language sql security definer set search_path = public as $$
  select count(*)::int from public.bonus_lancamentos l where l.paciente_id = pac and l.tipo = 'ganho' and l.regra = p_regra $$;
create function public._pgtap_soma(pac uuid, p_regra text) returns int language sql security definer set search_path = public as $$
  select coalesce(sum(l.valor), 0)::int from public.bonus_lancamentos l where l.paciente_id = pac and l.tipo = 'ganho' and l.regra = p_regra $$;
create function public._pgtap_saldo(pac uuid) returns int language sql security definer set search_path = public as $$
  select public._bonus_saldo(pac) $$;
create function public._pgtap_prog_json() returns jsonb language sql security definer set search_path = public as $$
  select to_jsonb(g) from public.bonus_programas g where g.clinica_id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1' $$;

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
insert into public.config_agenda (terapeuta_id, slug) values (public._pgtap_u('B'), 'prof-b'), (public._pgtap_u('S'), 'prof-s');

insert into public.pacientes (id, terapeuta_id, nome, sobrenome, email, telefone, lgpd_versao, user_id) values
  (public._pgtap_p(1), public._pgtap_u('B'), 'Helena', 'Prado', 'helena.prado@teste.invalid', '(11) 97777-1111', '1.1', public._pgtap_u('c1')),
  (public._pgtap_p(2), public._pgtap_u('D'), 'Clara', 'Rocha', 'clara.rocha@teste.invalid', '(11) 97777-2222', '1.1', public._pgtap_u('c2')),
  (public._pgtap_p(3), public._pgtap_u('S'), 'Davi', 'Moreira', 'davi.moreira@teste.invalid', '(11) 97777-3333', '1.1', public._pgtap_u('c3')),
  (public._pgtap_p(4), public._pgtap_u('B'), 'Lúcia', 'Fontes', 'lucia.fontes@teste.invalid', '(11) 97777-4444', '1.1', public._pgtap_u('c4')),
  (public._pgtap_p(11), public._pgtap_u('D'), 'Rodrigo', 'Alves', 'rodrigo.alves@teste.invalid', '(11) 96666-3333', '1.1', null),
  (public._pgtap_p(12), public._pgtap_u('B'), 'Tiago', 'Pires', 'tiago.pires@teste.invalid', '(11) 96666-4444', '1.1', null),
  (public._pgtap_p(13), public._pgtap_u('B'), 'Sérgio', 'Teles', 'sergio.teles@teste.invalid', '(11) 96666-5555', '1.1', null);
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, email, telefone, lgpd_versao) values
  (public._pgtap_novo(1), public._pgtap_u('B'), 'Paula', 'Nunes', 'paula.nunes@teste.invalid', '(11) 95555-0001', '1.1'),
  (public._pgtap_novo(2), public._pgtap_u('D'), 'Outra', 'Pessoa', 'helena.prado@teste.invalid', '(11) 95555-0002', '1.1'),
  (public._pgtap_novo(3), public._pgtap_u('B'), 'Beatriz', 'Lima', 'beatriz.lima@teste.invalid', '(11) 97777-1111', '1.1'),
  (public._pgtap_novo(4), public._pgtap_u('B'), 'Rod', 'Alves', 'rodrigo.alves@teste.invalid', '(11) 95555-0004', '1.1'),
  (public._pgtap_novo(5), public._pgtap_u('B'), 'Rodrigo', 'Alves', 'rodrigo.novo@teste.invalid', '(11) 96666-3333', '1.1'),
  (public._pgtap_novo(6), public._pgtap_u('B'), 'Marcos', 'Teixeira', 'marcos.teixeira@teste.invalid', '(11) 96666-3333', '1.1'),
  (public._pgtap_novo(7), public._pgtap_u('S'), 'Camila', 'Duarte', 'camila.duarte@teste.invalid', '(11) 95555-0007', '1.1'),
  (public._pgtap_novo(8), public._pgtap_u('B'), 'Ana', 'Souza', 'ana.souza@teste.invalid', '(11) 95555-0008', '1.1'),
  (public._pgtap_novo(9), public._pgtap_u('B'), 'Luiza', 'Barros', 'luiza.barros@teste.invalid', '(11) 95555-0009', '1.1'),
  (public._pgtap_novo(10), public._pgtap_u('B'), 'Pedro', 'Faria', 'pedro.faria@teste.invalid', '(11) 95555-0010', '1.1'),
  (public._pgtap_novo(11), public._pgtap_u('B'), 'Joana', 'Reis', 'joana.reis@teste.invalid', '(11) 95555-0011', '1.1');

select public._pgtap_sessoes(public._pgtap_p(1), public._pgtap_u('B'), array['2026-12-01']);
select public._pgtap_sessoes(public._pgtap_p(2), public._pgtap_u('D'), array['2026-12-02']);
select public._pgtap_sessoes(public._pgtap_p(3), public._pgtap_u('S'), array['2026-12-03']);

-- ══ 1) Permissões ══
select ok(not has_function_privilege('authenticated', 'public._bonus_convite_apurar(uuid)', 'execute')
      and not has_function_privilege('anon', 'public._bonus_convite_apurar(uuid)', 'execute')
      and not has_function_privilege('authenticated', 'public._bonus_convites_do_convidador(uuid)', 'execute')
      and not has_function_privilege('authenticated', 'public._bonus_convite_do_convidado_apurar(uuid)', 'execute')
      and not has_function_privilege('authenticated', 'public._bonus_convite_codigo_do(uuid)', 'execute')
      and not has_function_privilege('authenticated', 'public._bonus_convite_motivo(uuid)', 'execute')
      and not has_function_privilege('authenticated', 'public._bonus_convites_visiveis()', 'execute')
      and not has_function_privilege('authenticated', 'public._bonus_vejo_paciente(uuid)', 'execute'),
  'as peças de dentro (pagar, código, motivo, quem vê) ninguém de fora chama direto');
select ok(not has_function_privilege('anon', 'public.bonus_convite_resolver(text)', 'execute')
      and not has_function_privilege('authenticated', 'public.bonus_convite_resolver(text)', 'execute')
      and not has_function_privilege('anon', 'public.bonus_convite_registrar_cadastro(text, uuid, text, boolean)', 'execute')
      and not has_function_privilege('authenticated', 'public.bonus_convite_registrar_cadastro(text, uuid, text, boolean)', 'execute'),
  'as duas funções do cadastro público não abrem nem para visitante nem para quem entrou');
select ok(has_function_privilege('service_role', 'public.bonus_convite_resolver(text)', 'execute')
      and has_function_privilege('service_role', 'public.bonus_convite_registrar_cadastro(text, uuid, text, boolean)', 'execute'),
  'a service role (a Edge Function) executa as duas');
select ok(has_function_privilege('authenticated', 'public.bonus_convites_do_cliente(uuid)', 'execute')
      and has_function_privilege('authenticated', 'public.bonus_convites_da_equipe()', 'execute')
      and has_function_privilege('authenticated', 'public.bonus_convite_da_equipe(uuid)', 'execute')
      and has_function_privilege('authenticated', 'public.bonus_convite_buscar(text, text)', 'execute')
      and has_function_privilege('authenticated', 'public.bonus_convite_registrar_indicacao(uuid, uuid, text, text)', 'execute')
      and has_function_privilege('authenticated', 'public.bonus_convite_cancelar(uuid, text)', 'execute')
      and not has_function_privilege('anon', 'public.bonus_convites_do_cliente(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.bonus_convites_da_equipe()', 'execute')
      and not has_function_privilege('anon', 'public.bonus_convite_registrar_indicacao(uuid, uuid, text, text)', 'execute'),
  'as 6 funções do app abrem para quem entrou e não para o visitante');
select ok(not has_function_privilege('authenticated', 'public.bonus_rotina_diaria()', 'execute')
      and not has_function_privilege('anon', 'public.bonus_rotina_diaria()', 'execute'),
  'a rotina diária continua só do agendador do banco');
select ok((select bool_and(c.relrowsecurity) from pg_class c where c.oid in ('public.bonus_convites'::regclass, 'public.bonus_convite_codigos'::regclass))
      and not has_table_privilege('authenticated', 'public.bonus_convites', 'select')
      and not has_table_privilege('authenticated', 'public.bonus_convite_codigos', 'select')
      and not has_table_privilege('anon', 'public.bonus_convites', 'select')
      and not has_table_privilege('authenticated', 'public.bonus_convites', 'insert'),
  'as duas tabelas novas têm RLS e nenhuma abre para o app: tudo passa pelas funções');

-- ══ 2) O programa nasce com convites desligados e valores de exemplo ══
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select ok(public.bonus_programa_obter() is not null, 'a administradora abre o programa (nasce desligado)');
select ok(public.bonus_programa_salvar('{"ativo": true, "teto_mensal": 0}'::jsonb) is not null, 'liga o programa, com o teto dos ganhos comuns em zero (para provar que o convite não conta nele)');
select is((public.bonus_programa_obter() -> 'programa') @> '{"convites_ativo": false, "v_convite_amigo": 100, "v_convite_familiar": 100, "v_convite_convidado": 50, "convite_quando": "atendida", "convites_por_mes": 5, "convite_validade_dias": 60, "convite_exige_sessao": true}'::jsonb,
  true, 'convites nascem DESLIGADOS, com 100 / 100 / 50, bônus ao atender, 5 por mês, 60 dias e só quem já fez sessão');
select throws_ok($$ select public.bonus_programa_salvar('{"v_convite_amigo": -1}'::jsonb) $$, '22023', 'valor_invalido', 'valor negativo é recusado');
select throws_ok($$ select public.bonus_programa_salvar('{"v_convite_convidado": 5000}'::jsonb) $$, '22023', 'valor_invalido', 'valor absurdo é recusado');
select throws_ok($$ select public.bonus_programa_salvar('{"v_convite_amigo": 1001}'::jsonb) $$, '22023', 'valor_invalido', 'o valor do amigo também tem teto (1.000)');
select throws_ok($$ select public.bonus_programa_salvar('{"v_convite_familiar": 1001}'::jsonb) $$, '22023', 'valor_invalido', 'e o do familiar');
select throws_ok($$ select public.bonus_programa_salvar('{"convite_quando": "sempre"}'::jsonb) $$, '22023', 'valor_invalido', 'só vale "atendida" ou "atendida_paga"');
select throws_ok($$ select public.bonus_programa_salvar('{"convites_por_mes": 0}'::jsonb) $$, '22023', 'valor_invalido', 'zero convites por mês é recusado');
select throws_ok($$ select public.bonus_programa_salvar('{"convite_validade_dias": 3}'::jsonb) $$, '22023', 'valor_invalido', 'convite que vale menos de 7 dias é recusado');
reset role;

-- ══ 3) Com os convites desligados ninguém vê nada e nada é criado ══
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select is((public.bonus_convites_do_cliente(public._pgtap_p(1)) ->> 'ativo'), 'false', 'com os convites desligados o cliente não tem a aba Convidar');
select is((public.bonus_do_cliente(public._pgtap_p(1)) -> 'convites' ->> 'ativo'), 'false', 'e o resumo do bônus avisa que não há convites');
reset role;
select is((select count(*)::int from public.bonus_convite_codigos), 0, 'nenhum código de link foi criado só porque alguém olhou');

select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select is((public.bonus_programa_salvar('{"convites_ativo": true}'::jsonb) -> 'programa' ->> 'convites_ativo'), 'true', 'a administradora liga os convites');
select is((public.bonus_programa_obter() -> 'programa' ->> 'desde'), '2026-12-23', 'ligar os convites não mexe na data de início do programa');
reset role;

-- ══ 4) A aba Convidar do cliente ══
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select is((public.bonus_convites_do_cliente(public._pgtap_p(1)) ->> 'disponivel'), 'true', 'quem já fez sessão pode convidar');
select ok(public.bonus_convites_do_cliente(public._pgtap_p(1)) ->> 'codigo' ~ '^[A-HJ-NP-Z2-9]{6}$', 'o link pessoal tem 6 letras e números sem os que se confundem');
select is((public.bonus_convites_do_cliente(public._pgtap_p(1)) ->> 'codigo'), public._pgtap_cod(public._pgtap_p(1)), 'o código mostrado é o guardado');
select is((public.bonus_convites_do_cliente(public._pgtap_p(1)) -> 'recompensas'), '{"amigo": 100, "familiar": 100, "convidado": 50}'::jsonb, 'mostra o que cada lado ganha (100, 100 e 50)');
select is((public.bonus_convites_do_cliente(public._pgtap_p(1)) ->> 'usados_no_mes'), '0', 'nenhum convite premiado no mês');
select is(jsonb_array_length(public.bonus_convites_do_cliente(public._pgtap_p(1)) -> 'convidados'), 0, 'e nenhuma pessoa convidada ainda');
select is((public.bonus_do_cliente(public._pgtap_p(1)) -> 'convites'), '{"ativo": true, "amigo": 100, "convidado": 50, "familiar": 100, "por_mes": 5}'::jsonb, 'o resumo do bônus avisa da aba Convidar com os valores');
select throws_ok($$ select public.bonus_convites_do_cliente(public._pgtap_p(2)) $$, '42501', null, 'cada um só abre a própria aba (cartão de outro cliente é recusado)');
reset role;
select is((select count(*)::int from public.bonus_convite_codigos where paciente_id = public._pgtap_p(1)), 1, 'o código foi guardado uma vez só (abrir de novo não cria outro)');
select public._pgtap_eu(public._pgtap_u('c4'));
set local role authenticated;
select is((public.bonus_convites_do_cliente(public._pgtap_p(4)) ->> 'motivo'), 'sem_sessao', 'quem ainda não fez sessão vê o convite para depois da primeira (o administrador exige)');
reset role;
select is((select count(*)::int from public.bonus_convite_codigos where paciente_id = public._pgtap_p(4)), 0, 'e nenhum link é criado para ele');
set local role anon;
select throws_ok($$ select public.bonus_convites_do_cliente(public._pgtap_p(1)) $$, '42501', null, 'o visitante sem login não abre a aba');
reset role;

-- ══ 5) Página do convite (a Edge Function pergunta com a chave de serviço) ══
select is((public.bonus_convite_resolver(public._pgtap_cod(public._pgtap_p(1))) ->> 'valido'), 'true', 'o link de quem tem direito vale');
select is((public.bonus_convite_resolver(lower(public._pgtap_cod(public._pgtap_p(1)))) ->> 'primeiro_nome'), 'Helena', 'mostra só o primeiro nome de quem convidou, mesmo com o link em minúsculas');
select is((public.bonus_convite_resolver(public._pgtap_cod(public._pgtap_p(1))) ->> 'slug'), 'prof-b', 'a pessoa cai no cadastro do profissional de quem convidou');
select is((public.bonus_convite_resolver(public._pgtap_cod(public._pgtap_p(1))) ->> 'bonus_convidado'), '50', 'e vê quanto ganha');
select is((public.bonus_convite_resolver(public._pgtap_cod(public._pgtap_p(1))))::text !~* '(prado|helena\.|\(11\)|@)', true, 'e nada além disso (sem sobrenome, e-mail nem telefone)');
select is((public.bonus_convite_resolver('AAAAAA') ->> 'valido'), 'false', 'código que não existe não vale');
select is((public.bonus_convite_resolver('abc') ->> 'valido'), 'false', 'código no formato errado não vale');
select is((public.bonus_convite_resolver(null) ->> 'valido'), 'false', 'nem código vazio');
insert into public.bonus_convite_codigos (paciente_id, codigo) values (public._pgtap_p(4), 'KKKKKK');
select is((public.bonus_convite_resolver('KKKKKK') ->> 'valido'), 'false', 'link de quem ainda não fez sessão não vale');
set local role anon;
select throws_ok($$ select public.bonus_convite_resolver('KKKKKK') $$, '42501', null, 'o visitante não chama a função direto (só pela Edge Function)');
reset role;

-- ══ 6) Cadastro pelo link: só pessoa NOVA vira convite, e nunca atrapalha o cadastro ══
select is((public._pgtap_reg(public._pgtap_cod(public._pgtap_p(1)), public._pgtap_novo(1)) ->> 'registrado'), 'true', 'cadastro novo pelo link vira convite');
select is((public._pgtap_conv(public._pgtap_novo(1)) ->> 'tipo') || '/' || (public._pgtap_conv(public._pgtap_novo(1)) ->> 'origem') || '/' || (public._pgtap_conv(public._pgtap_novo(1)) ->> 'situacao'),
  'amigo/link/aguardando', 'amigo, vindo do link, aguardando a primeira sessão');
select is((public._pgtap_conv(public._pgtap_novo(1)) ->> 'valido_ate'), '2027-02-21', 'vale 60 dias a partir do cadastro (até 21/02/2027)');
select is((public._pgtap_conv(public._pgtap_novo(1)) ->> 'nome_visivel'), 'false', 'e por padrão o nome fica escondido de quem convidou');
select is((public._pgtap_reg(public._pgtap_cod(public._pgtap_p(1)), public._pgtap_novo(1)) ->> 'motivo'), 'ja_convidado', 'o mesmo cadastro não vira dois convites');
select is((public._pgtap_reg(public._pgtap_cod(public._pgtap_p(1)), public._pgtap_novo(2)) ->> 'motivo'), 'mesma_pessoa', 'o e-mail de quem convidou não vale como convidado');
select is((public._pgtap_reg(public._pgtap_cod(public._pgtap_p(1)), public._pgtap_novo(3), 'amigo') ->> 'motivo'), 'telefone_de_quem_convidou', 'amigo com o mesmo telefone de quem convidou é recusado');
select is((public._pgtap_reg(public._pgtap_cod(public._pgtap_p(1)), public._pgtap_novo(3), 'familiar', true) ->> 'registrado'), 'true', 'mas familiar pode (família divide telefone)');
select is((public._pgtap_conv(public._pgtap_novo(3)) ->> 'nome_visivel') || '/' || (public._pgtap_conv(public._pgtap_novo(3)) ->> 'tipo'), 'true/familiar', 'e quem deixou avisar fica com o primeiro nome visível');
select is((public._pgtap_reg(public._pgtap_cod(public._pgtap_p(1)), public._pgtap_novo(4)) ->> 'motivo'), 'ja_era_cliente', 'e-mail de quem já é cliente da clínica: não é cliente novo');
select is((public._pgtap_reg(public._pgtap_cod(public._pgtap_p(1)), public._pgtap_novo(5)) ->> 'motivo'), 'ja_era_cliente', 'mesmo telefone e mesmo nome de um cliente da clínica: não é cliente novo');
select is((public._pgtap_reg(public._pgtap_cod(public._pgtap_p(1)), public._pgtap_novo(6)) ->> 'registrado'), 'true', 'mesmo telefone de um cliente, mas outra pessoa (nome diferente): vale');
select is((public._pgtap_reg(public._pgtap_cod(public._pgtap_p(1)), public._pgtap_novo(7)) ->> 'motivo'), 'outra_equipe', 'cadastro de outra equipe não entra no programa desta');
select is((public._pgtap_reg('KKKKKK', public._pgtap_novo(8)) ->> 'motivo'), 'convite_indisponivel', 'link de quem não tem direito não vira convite');
select is((public._pgtap_reg('ABC', public._pgtap_novo(8)) ->> 'motivo'), 'codigo_invalido', 'código no formato errado: cadastro segue normal, sem convite');
select is((public._pgtap_reg('AAAAAA', public._pgtap_novo(8)) ->> 'motivo'), 'codigo_invalido', 'código que não existe: o mesmo');
select is((public._pgtap_reg(public._pgtap_cod(public._pgtap_p(1)), gen_random_uuid()) ->> 'motivo'), 'cadastro_inexistente', 'cadastro que não existe é recusado');
select is((public._pgtap_reg(public._pgtap_cod(public._pgtap_p(1)), public._pgtap_novo(8), 'primo') ->> 'registrado'), 'true', 'um tipo inventado vira "amigo"');
select is((public._pgtap_conv(public._pgtap_novo(8)) ->> 'tipo'), 'amigo', 'confirmado: amigo');

select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select is((public.bonus_programa_salvar('{"convites_ativo": false}'::jsonb) -> 'programa' ->> 'convites_ativo'), 'false', 'a administradora desliga os convites');
reset role;
select is((public.bonus_convite_resolver(public._pgtap_cod(public._pgtap_p(1))) ->> 'valido'), 'false', 'desligado, o link deixa de valer');
select is((public._pgtap_reg(public._pgtap_cod(public._pgtap_p(1)), public._pgtap_novo(9)) ->> 'motivo'), 'convite_indisponivel', 'e o cadastro não vira convite');
set local role authenticated;
select is((public.bonus_programa_salvar('{"convites_ativo": true}'::jsonb) -> 'programa' ->> 'convites_ativo'), 'true', 'ligados de novo');
reset role;

-- ══ 7) A aba Convidar mostra só o que pode ══
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select is(jsonb_array_length(public.bonus_convites_do_cliente(public._pgtap_p(1)) -> 'convidados'), 4, 'quatro pessoas convidadas na lista');
select is((select count(*)::int from jsonb_array_elements(public.bonus_convites_do_cliente(public._pgtap_p(1)) -> 'convidados') x where x ->> 'situacao' = 'aguardando'), 4, 'todas aguardando a primeira sessão');
select is((select x ->> 'nome' from jsonb_array_elements(public.bonus_convites_do_cliente(public._pgtap_p(1)) -> 'convidados') x where x ->> 'tipo' = 'familiar'), 'Beatriz', 'quem deixou aparece só pelo primeiro nome');
select is((select count(*)::int from jsonb_array_elements(public.bonus_convites_do_cliente(public._pgtap_p(1)) -> 'convidados') x where x ->> 'nome' is null), 3, 'os outros três aparecem sem nome');
select is((public.bonus_convites_do_cliente(public._pgtap_p(1)) -> 'convidados')::text !~* '(nunes|lima|teixeira|souza|@teste|\(11\))', true, 'nunca sobrenome, e-mail nem telefone de quem foi convidado');
reset role;

-- ══ 8) O bônus entra quando a pessoa faz a primeira sessão ══
select public._pgtap_hoje('2026-12-28');
select public._pgtap_sessoes(public._pgtap_novo(1), public._pgtap_u('B'), array['2026-12-26']);
select public._pgtap_sessoes(public._pgtap_novo(3), public._pgtap_u('B'), array['2026-12-27']);
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select ok(public.bonus_programa_salvar('{"convite_quando": "atendida_paga", "convites_por_mes": 2, "v_convite_familiar": 120}'::jsonb) is not null,
  'a administradora pede "atendida e paga", 2 convites premiados por mês e 120 para familiar');
reset role;
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select is((public.bonus_convites_do_cliente(public._pgtap_p(1)) ->> 'quando'), 'atendida_paga', 'o cliente é avisado de que depende do pagamento');
reset role;
select is(public._pgtap_qtd(public._pgtap_p(1), 'convite') + public._pgtap_qtd(public._pgtap_novo(1), 'boas_vindas'), 0, 'atendida mas sem pagar: ninguém ganha ainda');
insert into public.controle_sessoes (paciente_id, terapeuta_id, numero_sessao, data_sessao, status, status_pagamento, valor_cobrado)
  values (public._pgtap_novo(1), public._pgtap_u('B'), 1, '2026-12-26 17:00-03', 'realizada', 'pago', 150);
set local role authenticated;
select is((select count(*)::int from jsonb_array_elements(public.bonus_convites_do_cliente(public._pgtap_p(1)) -> 'convidados') x where x ->> 'situacao' = 'concluido'), 1, 'pagou: o convite dele conclui quando o cliente abre a aba');
reset role;
select is(public._pgtap_soma(public._pgtap_p(1), 'convite'), 100, 'quem convidou ganhou 100 (amigo)');
select is(public._pgtap_soma(public._pgtap_novo(1), 'boas_vindas'), 50, 'e a pessoa convidada ganhou 50 de boas-vindas');
select is(public._pgtap_saldo(public._pgtap_novo(1)), 50, 'o saldo dela é só esse (a regra comum está em teto zero: o convite não conta no teto)');
select is(public._pgtap_qtd(public._pgtap_p(1), 'convite') + public._pgtap_qtd(public._pgtap_novo(3), 'boas_vindas'), 1, 'o familiar fez a sessão mas não pagou: continua esperando');
select is((select (l.expira_em - l.ocorrido_em) from public.bonus_lancamentos l where l.paciente_id = public._pgtap_novo(1) and l.regra = 'boas_vindas'), 365, 'as boas-vindas valem 12 meses, como os outros bônus');
select is((public._bonus_extrato(public._pgtap_novo(1), 10, false) -> 0 ->> 'regra') || '/' || (public._bonus_extrato(public._pgtap_novo(1), 10, false) -> 0 ->> 'valor'), 'boas_vindas/50', 'no extrato dela aparece como boas-vindas, +50');

select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select ok(public.bonus_programa_salvar('{"convite_quando": "atendida"}'::jsonb) is not null, 'a administradora volta para "atendida"');
reset role;
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select is((select count(*)::int from jsonb_array_elements(public.bonus_convites_do_cliente(public._pgtap_p(1)) -> 'convidados') x where x ->> 'situacao' = 'concluido'), 2, 'agora o familiar também conclui');
reset role;
select is(public._pgtap_soma(public._pgtap_p(1), 'convite'), 220, 'quem convidou: 100 do amigo e 120 do familiar (o valor que valia na hora)');
select is(public._pgtap_saldo(public._pgtap_p(1)), 220, 'o saldo de quem convidou é só os convites');
select public._pgtap_sessoes(public._pgtap_novo(6), public._pgtap_u('B'), array['2026-12-28']);
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select is((select x ->> 'situacao' from jsonb_array_elements(public.bonus_convites_do_cliente(public._pgtap_p(1)) -> 'convidados') x where x ->> 'tipo' = 'amigo' and x ->> 'situacao' = 'em_fila'), 'em_fila',
  'o terceiro já fez a sessão, mas o limite do mês (2) acabou: fica na fila');
select is((select x ->> 'mes_previsto' from jsonb_array_elements(public.bonus_convites_do_cliente(public._pgtap_p(1)) -> 'convidados') x where x ->> 'situacao' = 'em_fila'), 'janeiro', 'e a lista diz que entra em janeiro');
select is((public.bonus_convites_do_cliente(public._pgtap_p(1)) ->> 'usados_no_mes'), '2', 'neste mês: 2 convites premiados');
reset role;
select is(public._pgtap_soma(public._pgtap_novo(6), 'boas_vindas'), 50, 'a pessoa da fila recebe as boas-vindas na hora, sem esperar o mês');
select is(public._pgtap_qtd(public._pgtap_p(1), 'convite'), 2, 'e quem convidou continua com 2 pagamentos de convite');
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select is((public.bonus_convites_do_cliente(public._pgtap_p(1)) ->> 'usados_no_mes'), '2', 'abrir a aba de novo não paga nada em dobro');
reset role;
select is(public._pgtap_qtd(public._pgtap_p(1), 'convite') + public._pgtap_qtd(public._pgtap_novo(1), 'boas_vindas') + public._pgtap_qtd(public._pgtap_novo(3), 'boas_vindas') + public._pgtap_qtd(public._pgtap_novo(6), 'boas_vindas'), 5, 'o total gravado é 2 de convite e 3 de boas-vindas, uma vez cada');

-- ══ 9) O que a equipe vê (28/12/2026) ══
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select is((public.bonus_convites_da_equipe() ->> 'convites_ativo'), 'true', 'a administradora vê a aba Convites ligada');
select is((public.bonus_convites_da_equipe() ->> 'e_dono') || '/' || (public.bonus_convites_da_equipe() ->> 'pode_ver_valores'), 'true/true', 'é a dona e vê os valores');
select is(jsonb_array_length(public.bonus_convites_da_equipe() -> 'convites'), 4, 'os 4 convites da clínica');
select is((public.bonus_convites_da_equipe() -> 'resumo'), '{"criados_no_mes": 4, "bonus_pagos_no_mes": 370, "primeiras_sessoes_no_mes": 3, "custo_por_cliente_novo": 24.67}'::jsonb,
  'resumo do mês: 4 convites, 3 chegaram à primeira sessão, 370 bônus pagos e R$ 24,67 por cliente novo');
select is((select x ->> 'convidador_nome' || ' > ' || (x ->> 'convidado_nome') from jsonb_array_elements(public.bonus_convites_da_equipe() -> 'convites') x where x ->> 'convidado_id' = public._pgtap_novo(1)::text),
  'HELENA PRADO > PAULA NUNES', 'a equipe vê o nome inteiro dos dois');
select is((select (x ->> 'valor_convidador') || '/' || (x ->> 'valor_convidado') from jsonb_array_elements(public.bonus_convites_da_equipe() -> 'convites') x where x ->> 'convidado_id' = public._pgtap_novo(1)::text), '100/50', 'e quanto cada lado ganhou');
reset role;
select public._pgtap_eu(public._pgtap_u('B'));
set local role authenticated;
select is((public.bonus_convites_da_equipe() ->> 'e_dono') || '/' || (public.bonus_convites_da_equipe() ->> 'pode_ver_valores'), 'false/true', 'o profissional vê os convites dos clientes dele e os valores, sem ser dono');
select is(jsonb_array_length(public.bonus_convites_da_equipe() -> 'convites'), 4, 'os 4 convites são de clientes dele');
reset role;
select public._pgtap_eu(public._pgtap_u('R'));
set local role authenticated;
select is(jsonb_array_length(public.bonus_convites_da_equipe() -> 'convites'), 4, 'a recepção vê os convites da clínica (clientes com o termo aceito)');
select is((public.bonus_convites_da_equipe() ->> 'pode_ver_valores'), 'false', 'mas não os valores');
select is((public.bonus_convites_da_equipe() -> 'convites' -> 0 ->> 'valor_convidador') is null and (public.bonus_convites_da_equipe() -> 'resumo' ->> 'bonus_pagos_no_mes') is null
      and (public.bonus_convites_da_equipe() -> 'resumo' ->> 'custo_por_cliente_novo') is null, true, 'nem quanto foi pago, nem o custo por cliente novo');
reset role;
select public._pgtap_eu(public._pgtap_u('D'));
set local role authenticated;
select is(jsonb_array_length(public.bonus_convites_da_equipe() -> 'convites'), 0, 'o colega de clínica não vê convite de cliente de outro profissional');
reset role;
select public._pgtap_eu(public._pgtap_u('S'));
set local role authenticated;
select is((public.bonus_convites_da_equipe() ->> 'programa_existe') || '/' || jsonb_array_length(public.bonus_convites_da_equipe() -> 'convites'), 'false/0', 'o profissional sem clínica não vê nada da clínica');
reset role;
set local role anon;
select throws_ok($$ select public.bonus_convites_da_equipe() $$, '42501', null, 'o visitante sem login não vê a lista');
reset role;

-- gaveta do cliente
select public._pgtap_eu(public._pgtap_u('B'));
set local role authenticated;
select is((public.bonus_convite_da_equipe(public._pgtap_novo(1)) -> 'indicado_por' ->> 'convidador_nome') || '/' || (public.bonus_convite_da_equipe(public._pgtap_novo(1)) -> 'indicado_por' ->> 'origem'),
  'HELENA PRADO/link', 'na gaveta de quem foi convidado: "indicado por Helena Prado, pelo link"');
select is((public.bonus_convite_da_equipe(public._pgtap_novo(1)) ->> 'pode_registrar'), 'false', 'e não dá para registrar outra indicação');
select is((public.bonus_convite_da_equipe(public._pgtap_p(1)) -> 'convidou'), '{"total": 4, "feitas": 3, "aguardando": 1}'::jsonb, 'na gaveta de quem convidou: convidou 4, 3 feitas, 1 aguardando');
select is((public.bonus_convite_da_equipe(public._pgtap_p(12)) ->> 'pode_registrar'), 'true', 'cliente sem convite e sem sessão pode ter a indicação registrada');
select is((public.bonus_convite_da_equipe(public._pgtap_p(1)) ->> 'pode_registrar'), 'false', 'quem já fez sessão não pode');
reset role;
select public._pgtap_eu(public._pgtap_u('D'));
set local role authenticated;
select throws_ok($$ select public.bonus_convite_da_equipe(public._pgtap_novo(1)) $$, '42501', null, 'o colega não abre a gaveta de cliente de outro profissional');
reset role;
select public._pgtap_eu(public._pgtap_u('R'));
set local role authenticated;
select throws_ok($$ select public.bonus_convite_da_equipe(public._pgtap_novo(1)) $$, '42501', null, 'nem a recepção (a gaveta é do cartão)');
reset role;

-- ══ 10) Registrar quem indicou (amigo que esqueceu o link) ══
select public._pgtap_eu(public._pgtap_u('R'));
set local role authenticated;
select is((select count(*)::int from jsonb_array_elements(public.bonus_convite_buscar('tiago', 'convidado')) x where x ->> 'nome' = 'TIAGO PIRES'), 1, 'a recepção acha o cliente que foi indicado (sem sessão e sem convite)');
select is((public.bonus_convite_buscar('tiago', 'convidado') -> 0 ->> 'profissional_nome'), 'Bruno Alves', 'e vê só o nome e o profissional');
select is((select count(*)::int from jsonb_array_elements(public.bonus_convite_buscar('helena', 'convidador')) x), 1, 'acha quem pode convidar');
select is(jsonb_array_length(public.bonus_convite_buscar('lucia', 'convidador')), 0, 'quem ainda não fez sessão não aparece como quem convida');
select is(jsonb_array_length(public.bonus_convite_buscar('helena', 'convidado')), 0, 'quem já fez sessão não aparece como indicado');
select is(jsonb_array_length(public.bonus_convite_buscar('t', 'convidado')), 0, 'busca com uma letra só não devolve nada');
select throws_ok($$ select public.bonus_convite_buscar('tiago', 'qualquer') $$, '22023', 'modo_invalido', 'modo inventado é recusado');
select throws_ok($$ select public.bonus_convite_registrar_indicacao(public._pgtap_p(12), public._pgtap_p(1), 'amigo', '   ') $$, '22023', 'motivo_obrigatorio', 'registrar sem motivo é recusado');
select throws_ok($$ select public.bonus_convite_registrar_indicacao(public._pgtap_p(12), public._pgtap_p(1), 'primo', 'Indicação pelo telefone') $$, '22023', 'tipo_invalido', 'tipo inventado é recusado');
select throws_ok($$ select public.bonus_convite_registrar_indicacao(public._pgtap_p(12), public._pgtap_p(12), 'amigo', 'Indicação pelo telefone') $$, 'P0001', 'mesma_pessoa', 'ninguém indica a si mesmo');
select throws_ok($$ select public.bonus_convite_registrar_indicacao(public._pgtap_p(12), public._pgtap_p(4), 'amigo', 'Indicação pelo telefone') $$, 'P0001', 'convite_indisponivel', 'quem ainda não fez sessão não pode ser quem indicou');
select throws_ok($$ select public.bonus_convite_registrar_indicacao(public._pgtap_p(2), public._pgtap_p(1), 'amigo', 'Indicação pelo telefone') $$, 'P0001', 'ja_fez_sessao', 'depois da primeira sessão não dá mais para registrar');
select ok((public.bonus_convite_registrar_indicacao(public._pgtap_p(12), public._pgtap_p(1), 'amigo', 'Esqueceu de usar o link') ->> 'id') is not null, 'a recepção registra a indicação');
select throws_ok($$ select public.bonus_convite_registrar_indicacao(public._pgtap_p(12), public._pgtap_p(1), 'amigo', 'Esqueceu de usar o link') $$, 'P0001', 'ja_convidado', 'e não registra duas vezes');
select is(jsonb_array_length(public.bonus_convite_buscar('tiago', 'convidado')), 0, 'depois de registrado, a pessoa deixa de aparecer na busca de indicados');
reset role;
select is((public._pgtap_conv(public._pgtap_p(12)) ->> 'origem') || '/' || (public._pgtap_conv(public._pgtap_p(12)) ->> 'motivo') || '/' || (public._pgtap_conv(public._pgtap_p(12)) ->> 'registrado_por'),
  'equipe/Esqueceu de usar o link/' || public._pgtap_u('R')::text, 'fica guardado: origem equipe, o motivo e quem registrou');
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select is((select x ->> 'registrado_por_nome' from jsonb_array_elements(public.bonus_convites_da_equipe() -> 'convites') x where x ->> 'convidado_id' = public._pgtap_p(12)::text), 'Rita Lopes', 'a lista mostra o nome de quem registrou');
reset role;
select public._pgtap_eu(public._pgtap_u('S'));
set local role authenticated;
select throws_ok($$ select public.bonus_convite_registrar_indicacao(public._pgtap_p(13), public._pgtap_p(1), 'amigo', 'Indicação pelo telefone') $$, '42501', 'sem_acesso', 'quem não enxerga o cliente não registra indicação dele');
select ok(public.bonus_programa_obter() is not null, 'o profissional sem clínica abre o programa dele');
select ok(public.bonus_programa_salvar('{"ativo": true, "convites_ativo": true}'::jsonb) is not null, 'e liga programa e convites');
reset role;
select public._pgtap_eu(public._pgtap_u('R'));
set local role authenticated;
select throws_ok($$ select public.bonus_convite_registrar_indicacao(public._pgtap_p(13), public._pgtap_p(3), 'amigo', 'Indicação pelo telefone') $$, 'P0001', 'outra_equipe', 'quem convida e quem é indicado têm de ser da mesma equipe');
reset role;

-- cancelar um registro errado
select public._pgtap_eu(public._pgtap_u('R'));
set local role authenticated;
select throws_ok($$ select public.bonus_convite_cancelar(public._pgtap_cid(public._pgtap_p(12)), 'Registro errado') $$, '42501', 'sem_acesso', 'a recepção não cancela convite');
reset role;
select public._pgtap_eu(public._pgtap_u('D'));
set local role authenticated;
select throws_ok($$ select public.bonus_convite_cancelar(public._pgtap_cid(public._pgtap_p(12)), 'Registro errado') $$, '42501', 'sem_acesso', 'nem o colega de outro profissional');
reset role;
select public._pgtap_eu(public._pgtap_u('B'));
set local role authenticated;
select throws_ok($$ select public.bonus_convite_cancelar(public._pgtap_cid(public._pgtap_p(12)), ' ') $$, '22023', 'motivo_obrigatorio', 'cancelar sem motivo é recusado');
select is((public.bonus_convite_cancelar(public._pgtap_cid(public._pgtap_p(12)), 'Registro errado') ->> 'situacao'), 'cancelado', 'o profissional responsável cancela');
select throws_ok($$ select public.bonus_convite_cancelar(public._pgtap_cid(public._pgtap_p(12)), 'Registro errado') $$, 'P0001', 'convite_ja_resolvido', 'e não cancela duas vezes');
select is((public.bonus_convite_da_equipe(public._pgtap_p(1)) -> 'convidou' ->> 'total'), '4', 'o convite cancelado não conta no "convidou" da gaveta de quem indicou');
reset role;
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select throws_ok($$ select public.bonus_convite_cancelar(public._pgtap_cid(public._pgtap_novo(1)), 'Teste') $$, 'P0001', 'convite_ja_resolvido', 'convite que já pagou não se cancela');
reset role;
select public._pgtap_sessoes(public._pgtap_p(12), public._pgtap_u('B'), array['2026-12-28']);
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select ok(public.bonus_convites_do_cliente(public._pgtap_p(1)) is not null, 'mesmo com a sessão feita, o convite cancelado não rende nada');
select is(jsonb_array_length(public.bonus_convites_do_cliente(public._pgtap_p(1)) -> 'convidados'), 4, 'e some da lista de quem convidou');
reset role;
select is(public._pgtap_qtd(public._pgtap_p(12), 'boas_vindas'), 0, 'a pessoa do convite cancelado não recebe boas-vindas');

-- volta de quem indicou (só com a regra "já fez sessão" desligada)
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select ok(public.bonus_programa_salvar('{"convite_exige_sessao": false}'::jsonb) is not null, 'a administradora deixa convidar mesmo sem sessão feita');
reset role;
select public._pgtap_eu(public._pgtap_u('R'));
set local role authenticated;
select ok((public.bonus_convite_registrar_indicacao(public._pgtap_p(13), public._pgtap_p(4), 'amigo', 'Indicação pelo telefone') ->> 'id') is not null, 'agora quem ainda não fez sessão pode ser quem indicou');
select throws_ok($$ select public.bonus_convite_registrar_indicacao(public._pgtap_p(4), public._pgtap_p(13), 'amigo', 'Indicação pelo telefone') $$, 'P0001', 'ja_convidou_de_volta', 'mas dois não se indicam um ao outro');
reset role;
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select ok(public.bonus_programa_salvar('{"convite_exige_sessao": true}'::jsonb) is not null, 'e a regra volta');
reset role;

-- ══ 11) Janeiro: a fila anda, convite desligado congela ══
select public._pgtap_hoje('2027-01-05');
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select is((public.bonus_convites_do_cliente(public._pgtap_p(1)) ->> 'usados_no_mes'), '1', 'em janeiro o terceiro convite (o da fila) é pago, com o limite do mês novo');
reset role;
select is(public._pgtap_soma(public._pgtap_p(1), 'convite'), 320, 'quem convidou soma 100 + 120 + 100');
select is((public._pgtap_conv(public._pgtap_novo(6)) ->> 'concluido_em'), '2027-01-05', 'e o convite conta no mês em que foi pago (05/01), não no da sessão');
select is(public._pgtap_qtd(public._pgtap_novo(6), 'boas_vindas'), 1, 'sem pagar as boas-vindas duas vezes');
select is(public._pgtap_reg(public._pgtap_cod(public._pgtap_p(1)), public._pgtap_novo(11)) ->> 'registrado', 'true', 'mais um cadastro pelo link');
select public._pgtap_sessoes(public._pgtap_novo(11), public._pgtap_u('B'), array['2027-01-05']);
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select ok(public.bonus_programa_salvar('{"convites_ativo": false}'::jsonb) is not null, 'a administradora desliga os convites');
reset role;
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select ok(public.bonus_convites_do_cliente(public._pgtap_p(1)) is not null and public.bonus_do_cliente(public._pgtap_p(1)) is not null, 'o cliente abre o app com os convites desligados');
reset role;
select is(public._pgtap_conv(public._pgtap_novo(11)) ->> 'situacao', 'aguardando', 'com os convites desligados nada é pago: o convite espera');
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select ok(public.bonus_programa_salvar('{"convites_ativo": true}'::jsonb) is not null, 'ligados de novo');
reset role;
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select ok(public.bonus_convites_do_cliente(public._pgtap_p(1)) is not null, 'o cliente abre a aba');
reset role;
select is(public._pgtap_conv(public._pgtap_novo(11)) ->> 'situacao', 'concluido', 'e o convite que esperava é pago');
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select is((public.bonus_convites_da_equipe() -> 'resumo' ->> 'primeiras_sessoes_no_mes') || '/' || (public.bonus_convites_da_equipe() -> 'resumo' ->> 'bonus_pagos_no_mes'), '1/250',
  'em janeiro o resumo só conta janeiro: 1 primeira sessão e 250 bônus pagos (o que saiu em dezembro fica de fora)');
reset role;

-- ══ 12) Vencimento ══
select public._pgtap_hoje('2027-02-22');
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select ok(public.bonus_convites_do_cliente(public._pgtap_p(1)) is not null, 'o cliente abre a aba depois do prazo');
select is((select x ->> 'situacao' from jsonb_array_elements(public.bonus_convites_do_cliente(public._pgtap_p(1)) -> 'convidados') x where x ->> 'situacao' = 'vencido' limit 1), 'vencido', 'convite sem primeira sessão em 60 dias vence');
reset role;
select public._pgtap_hoje('2027-03-01');
select public._pgtap_sessoes(public._pgtap_novo(8), public._pgtap_u('B'), array['2027-02-25']);
select public._pgtap_eu(public._pgtap_u('c1'));
set local role authenticated;
select ok(public.bonus_convites_do_cliente(public._pgtap_p(1)) is not null, 'a sessão feita depois do vencimento não reabre o convite');
reset role;
select is(public._pgtap_conv(public._pgtap_novo(8)) ->> 'situacao', 'vencido', 'continua vencido');
select is(public._pgtap_qtd(public._pgtap_novo(8), 'boas_vindas'), 0, 'sem boas-vindas');

-- ══ 13) Rotina diária: paga mesmo que ninguém abra o app ══
select public._pgtap_hoje('2027-03-12');
select is(public._pgtap_reg(public._pgtap_cod(public._pgtap_p(1)), public._pgtap_novo(10)) ->> 'registrado', 'true', 'mais um cadastro pelo link');
select public._pgtap_sessoes(public._pgtap_novo(10), public._pgtap_u('B'), array['2027-03-12']);
select is((public.bonus_rotina_diaria() ->> 'falhas')::int, 0, 'a rotina diária passa sem falha');
select is(public._pgtap_conv(public._pgtap_novo(10)) ->> 'situacao', 'concluido', 'e paga o convite sem ninguém abrir o app');
select is(public._pgtap_qtd(public._pgtap_novo(10), 'boas_vindas') + public._pgtap_qtd(public._pgtap_p(1), 'convite'), 6, 'com as boas-vindas dele e o convite de quem convidou (6 pagamentos de convite no total)');
select is((public.bonus_rotina_diaria() ->> 'convites')::int, 0, 'e na segunda passada não sobra convite aberto para tratar');
select is(public._pgtap_conv(public._pgtap_p(13)) ->> 'situacao', 'vencido', 'o convite registrado pela equipe que ninguém usou venceu sozinho');

-- ══ 13b) Casos de borda (março) ══
-- Cada bloco abaixo fecha uma brecha que a conferência por mutação mostrou: o teste anterior passava mesmo com a regra quebrada.
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, email, telefone, lgpd_versao, user_id, ativo, vinculo_encerrado_em) values
  (public._pgtap_p(80), public._pgtap_u('B'), 'Olívia', 'Castro', 'olivia.castro@teste.invalid', '(11) 94444-0030', '1.1', null, true, now()),
  (public._pgtap_p(81), public._pgtap_u('B'), 'Davi', 'Teles', 'davi.teles@teste.invalid', '(11) 94444-0031', null, null, true, null),
  (public._pgtap_p(32), public._pgtap_u('B'), 'Elisa', 'Nogueira', 'elisa.nogueira@teste.invalid', '(11) 94444-0032', null, null, true, null),
  (public._pgtap_p(33), public._pgtap_u('B'), 'Mateus', 'Barros', 'mateus.barros@teste.invalid', '(11) 94444-0033', '1.1', null, true, null),
  (public._pgtap_p(34), public._pgtap_u('B'), 'Nina', 'Pacheco', 'nina.pacheco@teste.invalid', '(11) 94444-0034', null, null, true, null),
  (public._pgtap_p(35), public._pgtap_u('B'), 'Ícaro', 'Sampaio', 'icaro.sampaio@teste.invalid', '(11) 94444-0035', '1.1', null, true, now()),
  (public._pgtap_p(36), public._pgtap_u('B'), 'Vera', 'Lins', 'vera.lins@teste.invalid', '(11) 94444-0036', '1.1', null, true, now()),
  (public._pgtap_p(37), public._pgtap_u('B'), 'Helena', 'Prado Neta', 'helena.neta@teste.invalid', '(11) 97777-1111', '1.1', null, true, null),
  (public._pgtap_p(39), public._pgtap_u('B'), 'Gustavo', 'Reis', 'gustavo.reis@teste.invalid', '(11) 94444-0039', '1.1', null, true, null),
  (public._pgtap_p(40), public._pgtap_u('B'), 'Larissa', 'Reis', 'larissa.reis@teste.invalid', '(11) 94444-0040', '1.1', null, true, null),
  (public._pgtap_p(42), public._pgtap_u('B'), 'Raul', 'Farias', 'raul.farias@teste.invalid', '(11) 94444-0042', '1.1', null, true, null),
  (public._pgtap_p(43), public._pgtap_u('B'), 'Yara', 'Lemos', 'yara.lemos@teste.invalid', '(11) 94444-0043', '1.1', null, true, null),
  (public._pgtap_p(44), public._pgtap_u('B'), 'Zélia', 'Ramos', 'zelia.ramos@teste.invalid', '(11) 94444-0044', '1.1', null, true, null),
  (public._pgtap_p(45), public._pgtap_u('B'), 'Bento', 'Paiva', 'bento.paiva@teste.invalid', '(11) 94444-0045', '1.1', null, true, null),
  (public._pgtap_p(46), public._pgtap_u('B'), 'Marta', 'Dantas', 'marta.dantas@teste.invalid', '(11) 94444-0046', '1.1', null, true, null),
  (public._pgtap_p(47), public._pgtap_u('B'), 'Caio', 'Mendes', 'caio.mendes@teste.invalid', '(11) 94444-0047', '1.1', null, true, null),
  (public._pgtap_p(48), public._pgtap_u('B'), 'Lia', 'Cardoso', 'lia.cardoso@teste.invalid', '(11) 94444-0048', '1.1', null, true, null),
  (public._pgtap_p(61), public._pgtap_u('B'), 'Otto', 'Brandão', 'otto.brandao@teste.invalid', '(11) 94444-0061', '1.1', null, false, null),
  (public._pgtap_p(62), public._pgtap_u('B'), 'Pia', 'Brandão', 'pia.brandao@teste.invalid', '(11) 94444-0062', '1.1', null, false, null);
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, email, telefone, lgpd_versao, ativo)
  select public._pgtap_p(49 + k), public._pgtap_u('B'), 'Zeca', 'Teste' || k, 'zeca.' || k || '@teste.invalid', '(11) 93333-00' || lpad(k::text, 2, '0'), '1.1', true
    from generate_series(1, 9) k;
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, email, telefone, lgpd_versao, ativo) values
  (public._pgtap_p(70), public._pgtap_u('B'), 'Wando', 'Ativo', 'wando.ativo@teste.invalid', '(11) 92222-0070', '1.1', true),
  (public._pgtap_p(71), public._pgtap_u('B'), 'Wando', 'Inativo', 'wando.inativo@teste.invalid', '(11) 92222-0071', '1.1', false);
select public._pgtap_sessoes(public._pgtap_p(80), public._pgtap_u('B'), array['2027-02-01']);
select public._pgtap_sessoes(public._pgtap_p(32), public._pgtap_u('B'), array['2027-02-01']);
select public._pgtap_sessoes(public._pgtap_p(39), public._pgtap_u('B'), array['2027-02-01']);
select public._pgtap_sessoes(public._pgtap_p(40), public._pgtap_u('B'), array['2027-03-10']);
select public._pgtap_sessoes(public._pgtap_p(42), public._pgtap_u('B'), array['2027-02-01']);
select public._pgtap_sessoes(public._pgtap_p(43), public._pgtap_u('B'), array['2027-03-08']);
select public._pgtap_sessoes(public._pgtap_p(44), public._pgtap_u('B'), array['2027-03-20']);
select public._pgtap_sessoes(public._pgtap_p(45), public._pgtap_u('B'), array['2027-03-10']);
select public._pgtap_sessoes(public._pgtap_p(46), public._pgtap_u('B'), array['2027-02-01']);
select public._pgtap_sessoes(public._pgtap_p(47), public._pgtap_u('B'), array['2027-03-10']);
select public._pgtap_sessoes(public._pgtap_p(48), public._pgtap_u('B'), array['2027-03-10']);
insert into public.agendamentos (paciente_id, terapeuta_id, data_inicio, data_fim, status)
  select public._pgtap_p(4), public._pgtap_u('B'), (d || ' 15:00-03')::timestamptz, (d || ' 16:00-03')::timestamptz, st
    from (values ('2027-03-01', 'faltou'), ('2027-03-02', 'cancelado'), ('2027-03-03', 'pendente'), ('2027-03-04', 'confirmado')) v(d, st);

-- sessão que só foi marcada, faltada ou cancelada não conta como sessão feita
select public._pgtap_eu(public._pgtap_u('c4'));
set local role authenticated;
select is((public.bonus_convites_do_cliente(public._pgtap_p(4)) ->> 'motivo'), 'sem_sessao', 'horário marcado, faltado ou cancelado não vale como sessão feita');
reset role;

-- cliente com vínculo encerrado não convida e o link dele deixa de valer
insert into public.bonus_convite_codigos (paciente_id, codigo) values (public._pgtap_p(80), 'MMMMMM');
select is((public.bonus_convite_resolver('MMMMMM') ->> 'valido'), 'false', 'o link de quem teve o vínculo encerrado não vale');
select is((public._pgtap_reg('MMMMMM', public._pgtap_p(43)) ->> 'motivo'), 'convite_indisponivel', 'e o cadastro por ele não vira convite');

-- familiar com nome parecido ao de quem convidou ainda é uma pessoa nova
select is((public._pgtap_reg(public._pgtap_cod(public._pgtap_p(1)), public._pgtap_p(37), 'familiar') ->> 'registrado'), 'true', 'um familiar com o mesmo telefone e nome parecido ao de quem convidou ainda é uma pessoa nova');

-- cliente sem o termo aceito: a recepção não o enxerga nem registra indicação dele
select public._pgtap_eu(public._pgtap_u('R'));
set local role authenticated;
select is(jsonb_array_length(public.bonus_convite_buscar('davi', 'convidado')), 0, 'a recepção não acha, para indicar, o cliente que ainda não aceitou o termo');
select throws_ok($$ select public.bonus_convite_registrar_indicacao(public._pgtap_p(81), public._pgtap_p(1), 'amigo', 'Indicação pelo telefone') $$, '42501', 'sem_acesso', 'nem registra indicação dele');
reset role;
select public._pgtap_eu(public._pgtap_u('B'));
set local role authenticated;
select is(jsonb_array_length(public.bonus_convite_buscar('davi', 'convidado')), 1, 'o profissional responsável acha o mesmo cliente');
select ok((public.bonus_convite_registrar_indicacao(public._pgtap_p(81), public._pgtap_p(1), 'amigo', 'Indicação pelo telefone') ->> 'id') is not null, 'e registra a indicação dele');
select ok((public.bonus_convite_registrar_indicacao(public._pgtap_p(33), public._pgtap_p(32), 'amigo', 'Indicação pelo telefone') ->> 'id') is not null, 'registra também uma indicação de quem a recepção não enxerga');
select ok((public.bonus_convite_registrar_indicacao(public._pgtap_p(34), public._pgtap_p(32), 'amigo', 'Indicação pelo telefone') ->> 'id') is not null, 'e uma em que a recepção não enxerga nenhum dos dois');
reset role;
insert into public.bonus_convites (convidador_id, convidado_id, tipo, origem, valido_ate) values (public._pgtap_p(35), public._pgtap_p(36), 'amigo', 'link', '2027-05-01');
select public._pgtap_eu(public._pgtap_u('R'));
set local role authenticated;
select is((select coalesce(x ->> 'convidador_nome', '-') || ' > ' || coalesce(x ->> 'convidado_nome', '-') from jsonb_array_elements(public.bonus_convites_da_equipe() -> 'convites') x where x ->> 'convidado_id' = public._pgtap_p(81)::text),
  'HELENA PRADO > -', 'a recepção vê quem convidou, mas não o nome de quem não aceitou o termo');
select is((select coalesce(x ->> 'convidador_nome', '-') || ' > ' || coalesce(x ->> 'convidado_nome', '-') from jsonb_array_elements(public.bonus_convites_da_equipe() -> 'convites') x where x ->> 'convidado_id' = public._pgtap_p(33)::text),
  '- > MATEUS BARROS', 'e o contrário: vê o convidado, não o nome de quem convidou sem o termo');
select is((select count(*)::int from jsonb_array_elements(public.bonus_convites_da_equipe() -> 'convites') x where x ->> 'convidado_id' = public._pgtap_p(34)::text), 0, 'convite em que a recepção não enxerga nenhum dos dois não aparece para ela');
reset role;
select public._pgtap_eu(public._pgtap_u('B'));
set local role authenticated;
select is((select coalesce(x ->> 'convidador_nome', '-') || ' > ' || coalesce(x ->> 'convidado_nome', '-') from jsonb_array_elements(public.bonus_convites_da_equipe() -> 'convites') x where x ->> 'convidado_id' = public._pgtap_p(33)::text),
  'ELISA NOGUEIRA > MATEUS BARROS', 'o profissional responsável vê os dois nomes');
select is((select count(*)::int from jsonb_array_elements(public.bonus_convites_da_equipe() -> 'convites') x where x ->> 'convidado_id' = public._pgtap_p(36)::text), 0, 'convite entre dois clientes de vínculo encerrado já não aparece na lista');
reset role;

-- a aba da equipe também paga; sessão depois do prazo e sessão que ainda não aconteceu não rendem
insert into public.bonus_convites (convidador_id, convidado_id, tipo, origem, valido_ate) values
  (public._pgtap_p(39), public._pgtap_p(40), 'amigo', 'link', '2027-05-01'),
  (public._pgtap_p(42), public._pgtap_p(43), 'amigo', 'link', '2027-03-05'),
  (public._pgtap_p(42), public._pgtap_p(44), 'amigo', 'link', '2027-05-01');
select public._pgtap_eu(public._pgtap_u('B'));
set local role authenticated;
select ok(public.bonus_convites_da_equipe() is not null, 'o profissional abre a aba Convites');
reset role;
select is(public._pgtap_conv(public._pgtap_p(40)) ->> 'situacao', 'concluido', 'e abrir a aba da equipe já paga o convite que estava esperando (ninguém precisou abrir o app do cliente)');
select is((public._pgtap_conv(public._pgtap_p(43)) ->> 'situacao') || '/' || public._pgtap_qtd(public._pgtap_p(43), 'boas_vindas'), 'vencido/0', 'primeira sessão depois do prazo: o convite vence e ninguém ganha');
select is((public._pgtap_conv(public._pgtap_p(44)) ->> 'situacao') || '/' || public._pgtap_qtd(public._pgtap_p(44), 'boas_vindas'), 'aguardando/0', 'sessão marcada como feita para uma data que ainda não chegou: continua aguardando');

-- "atendida e paga": pago com valor zero não conta como pago
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select ok(public.bonus_programa_salvar('{"convite_quando": "atendida_paga"}'::jsonb) is not null, 'a administradora pede "atendida e paga"');
reset role;
insert into public.bonus_convites (convidador_id, convidado_id, tipo, origem, valido_ate) values (public._pgtap_p(42), public._pgtap_p(45), 'amigo', 'link', '2027-05-01');
insert into public.controle_sessoes (paciente_id, terapeuta_id, numero_sessao, data_sessao, status, status_pagamento, valor_cobrado)
  values (public._pgtap_p(45), public._pgtap_u('B'), 1, '2027-03-10 17:00-03', 'agendada', 'pago', 0);
select public._bonus_convites_do_convidador(public._pgtap_p(42));
select is(public._pgtap_conv(public._pgtap_p(45)) ->> 'situacao', 'aguardando', 'marcado como pago com valor zero não vale como pagamento');
update public.controle_sessoes set valor_cobrado = 150 where paciente_id = public._pgtap_p(45);
select public._bonus_convites_do_convidador(public._pgtap_p(42));
select is(public._pgtap_conv(public._pgtap_p(45)) ->> 'situacao', 'concluido', 'com o valor cobrado, o convite conclui');
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select ok(public.bonus_programa_salvar('{"convite_quando": "atendida"}'::jsonb) is not null, 'e volta para "atendida"');

-- a fila anda do convite mais antigo para o mais novo
select ok(public.bonus_programa_salvar('{"convites_por_mes": 1}'::jsonb) is not null, 'um convite premiado por mês');
reset role;
insert into public.bonus_convites (convidador_id, convidado_id, tipo, origem, valido_ate, criado_em) values
  (public._pgtap_p(46), public._pgtap_p(48), 'amigo', 'link', '2027-05-01', '2027-03-02 10:00-03'),
  (public._pgtap_p(46), public._pgtap_p(47), 'amigo', 'link', '2027-05-01', '2027-03-01 10:00-03');
select public._bonus_convites_do_convidador(public._pgtap_p(46));
select is((public._pgtap_conv(public._pgtap_p(47)) ->> 'situacao') || '/' || (public._pgtap_conv(public._pgtap_p(48)) ->> 'situacao'), 'concluido/em_fila', 'só há vaga para um: fica com o convite mais antigo e o mais novo vai para a fila');
select public._pgtap_eu(public._pgtap_u('A'));
set local role authenticated;
select ok(public.bonus_programa_salvar('{"convites_por_mes": 2}'::jsonb) is not null, 'e o limite volta a 2');
reset role;

-- a busca devolve no máximo 8 e só clientes ativos
select public._pgtap_eu(public._pgtap_u('B'));
set local role authenticated;
select is(jsonb_array_length(public.bonus_convite_buscar('zeca', 'convidado')), 8, 'a busca mostra no máximo 8 clientes');
select is(jsonb_array_length(public.bonus_convite_buscar('wando', 'convidado')), 1, 'e não mostra cliente inativo');
reset role;

-- a rotina diária também fecha convite vencido de quem já não aparece nas outras rotinas
insert into public.bonus_convites (convidador_id, convidado_id, tipo, origem, valido_ate) values (public._pgtap_p(61), public._pgtap_p(62), 'amigo', 'link', '2027-03-01');
select public.bonus_rotina_diaria();
select is(public._pgtap_conv(public._pgtap_p(62)) ->> 'situacao', 'vencido', 'a rotina diária vence o convite de quem está inativo');

-- ══ 14) Apagar o cliente apaga o convite dele ══
delete from public.pacientes where id = public._pgtap_novo(10);
select is((select count(*)::int from public.bonus_convites where convidado_id = public._pgtap_novo(10)), 0, 'apagar o cliente convidado leva o convite junto');
select is((select count(*)::int from public.bonus_lancamentos where paciente_id = public._pgtap_p(1) and regra = 'convite'), 5, 'mas o que quem convidou já ganhou fica no livro');

select * from finish();
rollback;
