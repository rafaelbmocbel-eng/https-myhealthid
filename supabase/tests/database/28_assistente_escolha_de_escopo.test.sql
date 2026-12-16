-- Assistente virtual: o administrador que também atende escolhe entre a agenda da clínica e a própria.
-- Caso real: cliente antiga do administrador (sem o carimbo da clínica) não aparecia no escopo da clínica.
-- Hoje todo cliente de quem atende entra na clínica (migração 20261216100000); aqui a partida simula o cliente ainda de fora
-- (ex.: de profissional que entrou depois): só o próprio profissional o enxerga, no escopo próprio, até ele ser incluído na clínica.
--   Clínica F: A = administrador (atende), B = profissional, R = recepção (sem perfil de profissional). X = conta sem perfil.
--   L = cliente da A ainda fora da clínica (termo 1.0, sem carimbo). M = cliente da A com o termo atual (carimbada). K = cliente da B ainda fora da clínica.
-- Dias: D2 = depois de amanhã (horário de São Paulo).
begin;
select plan(53);

create function public._pgtap_dia(n int) returns date language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date + n $$;
create function public._pgtap_ts(n int, hhmm text) returns timestamptz language sql stable as $$
  select (public._pgtap_dia(n)::timestamp + hhmm::time) at time zone 'America/Sao_Paulo' $$;
create function public._pgtap_pedido(texto text) returns uuid language sql stable as $$
  select id from public.clinica_assistente_pedidos where mensagem = texto and user_id = auth.uid() limit 1 $$;
create table public._pgtap_guarda (chave text primary key, valor text);
grant all on public._pgtap_guarda to authenticated;
create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'admin.a@teste.invalid'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'prof.b@teste.invalid'),
  ('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao.r@teste.invalid'),
  ('99999999-9999-4999-8999-999999999999', 'cliente.x@teste.invalid');
insert into public.profiles (user_id, nome, sobrenome) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Ana', 'Admin'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Beatriz', 'Lima')
  on conflict (user_id) do update set nome = excluded.nome, sobrenome = excluded.sobrenome;
insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende) values
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Clínica F', true, true);
insert into public.clinica_membros (id, clinica_id, user_id, papel, status) values
  ('e1000000-0000-4000-8000-0000000000a1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'dono', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000b1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'profissional', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000d1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao', 'ativo');
insert into public.config_agenda (terapeuta_id, horario_inicio, horario_fim, duracao_padrao, intervalo_entre_sessoes, vagas_por_horario, dias_semana, turnos) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '08:00', '12:00', 60, 0, 1, '{"seg":true,"ter":true,"qua":true,"qui":true,"sex":true,"sab":true,"dom":true}', '{}'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '08:00', '12:00', 60, 0, 1, '{"seg":true,"ter":true,"qua":true,"qui":true,"sex":true,"sab":true,"dom":true}', '{}');
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, telefone, ativo, lgpd_versao) values
  ('10000000-0000-4000-8000-0000000000a1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Letícia Saraiva', 'Martins', null, true, '1.0'),
  ('10000000-0000-4000-8000-0000000000a2', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Marina', 'Costa', null, true, '1.1'),
  ('10000000-0000-4000-8000-0000000000b1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Karen', 'Lopes', null, true, '1.0');
do $$ begin
  perform set_config('app.carimbo_clinica', 'sim', true);
  update public.pacientes set clinica_id = null where id in ('10000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-0000000000b1');
  perform set_config('app.carimbo_clinica', '', true);
end $$;

-- ══════════════════════════════════════════════════════════════════════════════════
-- 1) Estrutura e a situação de partida
-- ══════════════════════════════════════════════════════════════════════════════════
select ok(not has_function_privilege('anon', 'public.assistente_iniciar_pedido(text, text)', 'execute'), 'visitante não abre pedido');
select ok(has_function_privilege('authenticated', 'public.assistente_iniciar_pedido(text, text)', 'execute'), 'quem entrou chama a função (o banco confere o papel)');
select is(to_regprocedure('public.assistente_iniciar_pedido(text)'), null, 'a assinatura antiga saiu: não sobra uma segunda porta');
select is((select clinica_id from public.pacientes where id = '10000000-0000-4000-8000-0000000000a1'), null, 'partida: a cliente ainda de fora não tem o carimbo da clínica');
select is((select clinica_id from public.pacientes where id = '10000000-0000-4000-8000-0000000000a2'), 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'::uuid, 'partida: a outra cliente do administrador é da clínica');

-- ══════════════════════════════════════════════════════════════════════════════════
-- 2) O administrador que atende escolhe o escopo
-- ══════════════════════════════════════════════════════════════════════════════════
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select is(public.assistente_iniciar_pedido('A-padrao') ->> 'escopo', 'clinica', 'sem escolha, o administrador segue no escopo da clínica (como sempre)');
select is(public.assistente_iniciar_pedido('A-padrao-2', null) ->> 'escopo', 'clinica', 'escolha nula também');
select is(public.assistente_iniciar_pedido('A-clinica', 'clinica') ->> 'escopo', 'clinica', 'escolhendo a clínica');
select is((public.assistente_iniciar_pedido('A-clinica-2', 'clinica') ->> 'clinica_id')::uuid, 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'::uuid, 'o pedido da clínica leva o número dela');
select is(public.assistente_iniciar_pedido('A-proprio', 'proprio') ->> 'escopo', 'proprio', 'escolhendo a própria agenda');
select is(public.assistente_iniciar_pedido('A-proprio-2', 'proprio') ->> 'clinica_id', null, 'o pedido próprio não leva o número da clínica');
select ok((select p.clinica_id is null and p.escopo = 'proprio' from public.clinica_assistente_pedidos p where p.mensagem = 'A-proprio'), 'o registro fica com o escopo próprio e sem clínica');
select ok((select p.clinica_id is not null and p.escopo = 'clinica' from public.clinica_assistente_pedidos p where p.mensagem = 'A-clinica'), 'e o da clínica fica com o escopo da clínica');
select throws_ok($$ select public.assistente_iniciar_pedido('A-ruim', 'qualquer') $$, 'P0001', 'escopo_invalido', 'escopo inventado não vale');
select throws_ok($$ select public.assistente_iniciar_pedido('A-ruim', '') $$, 'P0001', 'escopo_invalido', 'escopo vazio também não');
select throws_ok($$ select public.assistente_iniciar_pedido('   ', 'proprio') $$, 'P0001', 'mensagem_invalida', 'a mensagem continua sendo conferida no escopo próprio');
select throws_ok($$ select public.assistente_iniciar_pedido(null, 'clinica') $$, 'P0001', 'mensagem_invalida', 'e no da clínica');

-- ══════════════════════════════════════════════════════════════════════════════════
-- 3) O caso da Letícia: enquanto está fora da clínica, a clínica não a enxerga; a agenda própria sim
-- ══════════════════════════════════════════════════════════════════════════════════
select is((select count(*)::int from public.clinica_clientes_parecidos('Leticia', 'Martins')), 0, 'no escopo da clínica a cliente ainda de fora não aparece');
select is((select count(*)::int from public.clinica_clientes('Martins')), 0, 'nem na lista de clientes da clínica');
select is((select count(*)::int from public.clinica_clientes_parecidos('Marina', 'Costa')), 1, 'a cliente que já está na clínica aparece');
select is((select motivo from public.assistente_meus_parecidos('Letícia', 'Martins')), 'nome_a_mais_ou_a_menos', 'na agenda própria "Letícia Martins" acha "Letícia Saraiva Martins"');
select is((select motivo from public.assistente_meus_parecidos('Letícia Saraiva', 'Martins')), 'igual', 'com o nome completo é igual');
select is((select count(*)::int from public.assistente_meus_clientes('Saraiva')), 1, 'a busca por parte do nome acha a cliente');
select is((select count(*)::int from public.assistente_meus_clientes(null)), 2, 'na agenda própria ele vê os dois clientes dele, e só os dele');

select lives_ok($$ insert into public._pgtap_guarda select 'proposta', public.assistente_propor_marcacao_propria(
  public._pgtap_pedido('A-proprio'), '10000000-0000-4000-8000-0000000000a1', public._pgtap_ts(2, '10:00'))::text $$, 'o administrador propõe marcar a Letícia na própria agenda');
select is((select valor::jsonb -> 'resumo' ->> 'cliente_nome' from public._pgtap_guarda where chave = 'proposta'), 'LETICIA SARAIVA MARTINS', 'o cartão vem do banco, com o nome da cliente');
select is((select valor::jsonb -> 'resumo' ->> 'profissional_id' from public._pgtap_guarda where chave = 'proposta'), 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'a consulta é do próprio administrador');
select is((select count(*)::int from public.agendamentos where paciente_id = '10000000-0000-4000-8000-0000000000a1'), 0, 'propor não grava a consulta');
select is(public.assistente_confirmar_acao((select (valor::jsonb ->> 'acao_id')::uuid from public._pgtap_guarda where chave = 'proposta')) ->> 'ok', 'true', 'confirmar grava a consulta');
select is((select count(*)::int from public.agendamentos where paciente_id = '10000000-0000-4000-8000-0000000000a1' and terapeuta_id = auth.uid()), 1, 'a consulta ficou na agenda do administrador');
select is((select clinica_id from public.agendamentos where paciente_id = '10000000-0000-4000-8000-0000000000a1'), 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'::uuid, 'e recebeu o carimbo da clínica (aparece na agenda da clínica)');
select is((select clinica_id from public.pacientes where id = '10000000-0000-4000-8000-0000000000a1'), null, 'a cliente continua fora da clínica: marcar consulta não muda o carimbo dela');

-- Os dois escopos não se misturam: pedido de um escopo não serve para propor no outro.
select throws_ok($$ select public.assistente_propor_marcacao(public._pgtap_pedido('A-proprio'), 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '10000000-0000-4000-8000-0000000000a2', public._pgtap_ts(2, '11:00')) $$,
  'P0001', 'pedido_invalido', 'pedido próprio não propõe na clínica');
select throws_ok($$ select public.assistente_propor_marcacao_propria(public._pgtap_pedido('A-clinica'), '10000000-0000-4000-8000-0000000000a2', public._pgtap_ts(2, '11:00')) $$,
  'P0001', 'pedido_invalido', 'pedido da clínica não propõe na agenda própria');
select throws_ok($$ select public.assistente_propor_marcacao(public._pgtap_pedido('A-clinica'), 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '10000000-0000-4000-8000-0000000000a1', public._pgtap_ts(2, '11:00')) $$,
  'P0001', 'cliente_invalido', 'e no escopo da clínica a cliente ainda de fora continua recusada');
reset role;

-- ══════════════════════════════════════════════════════════════════════════════════
-- 4) Os tetos são separados: o da clínica não tranca a agenda própria
-- ══════════════════════════════════════════════════════════════════════════════════
update public.clinicas set assistente_limite_diario = 5 where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select lives_ok($$ select public.assistente_iniciar_pedido('A-clinica-3', 'clinica') $$, 'o quinto pedido da clínica passa (os quatro anteriores contam)');
select throws_ok($$ select public.assistente_iniciar_pedido('A-clinica-4', 'clinica') $$, 'P0001', 'limite_diario_do_assistente', 'o sexto passa do teto da clínica');
select lives_ok($$ select public.assistente_iniciar_pedido('A-proprio-3', 'proprio') $$, 'o pedido próprio não conta no teto da clínica');
reset role;
update public.clinicas set assistente_limite_diario = 300 where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';

-- ══════════════════════════════════════════════════════════════════════════════════
-- 5) Os outros papéis
-- ══════════════════════════════════════════════════════════════════════════════════
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select is(public.assistente_iniciar_pedido('B-padrao') ->> 'escopo', 'proprio', 'o profissional sem escolha usa a agenda própria');
select is(public.assistente_iniciar_pedido('B-proprio', 'proprio') ->> 'escopo', 'proprio', 'e pode escolher a própria');
select throws_ok($$ select public.assistente_iniciar_pedido('B-clinica', 'clinica') $$, '42501', 'so_administrador_ou_recepcao', 'mas não escolhe a clínica');
select throws_ok($$ select public.assistente_propor_marcacao_propria(public._pgtap_pedido('B-proprio'), '10000000-0000-4000-8000-0000000000a1', public._pgtap_ts(2, '09:00')) $$,
  'P0001', 'cliente_invalido', 'o profissional não marca a cliente do administrador');
select is((select count(*)::int from public.assistente_meus_clientes(null)), 1, 'o profissional só enxerga o cliente dele');
reset role;

select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select is(public.assistente_iniciar_pedido('R-padrao') ->> 'escopo', 'clinica', 'a recepção sem escolha usa a clínica');
select is(public.assistente_iniciar_pedido('R-clinica', 'clinica') ->> 'escopo', 'clinica', 'e pode escolher a clínica');
select throws_ok($$ select public.assistente_iniciar_pedido('R-proprio', 'proprio') $$, '42501', 'so_profissional', 'sem perfil de profissional ela não tem agenda própria');
reset role;

select public._pgtap_eu('99999999-9999-4999-8999-999999999999');
set local role authenticated;
select throws_ok($$ select public.assistente_iniciar_pedido('X-proprio', 'proprio') $$, '42501', 'so_profissional', 'conta sem perfil não abre pedido próprio');
select throws_ok($$ select public.assistente_iniciar_pedido('X-clinica', 'clinica') $$, '42501', 'so_administrador_ou_recepcao', 'nem da clínica');
select throws_ok($$ select public.assistente_iniciar_pedido('X-padrao') $$, '42501', 'so_profissional', 'nem sem escolha');
reset role;
set local role anon;
select throws_ok($$ select public.assistente_iniciar_pedido('V-proprio', 'proprio') $$, '42501', null, 'visitante não chama');
reset role;
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select is((select count(*)::int from public.clinica_assistente_pedidos where escopo = 'proprio' and user_id <> auth.uid()), 0, 'o administrador não lê o que os profissionais pediram na agenda própria');
select is(public.incluir_meus_clientes_na_clinica() ->> 'clientes', '1', 'incluir meus clientes traz a Letícia (que não aceitou o termo atual) para a clínica');
select is((select count(*)::int from public.clinica_clientes_parecidos('Leticia', 'Martins')), 1, 'e agora o escopo da clínica a encontra');
reset role;

select * from finish();
rollback;
