-- Assistente virtual para o PROFISSIONAL (banco): só a agenda dele e só os clientes dele. A IA só propõe; o banco confere; só a PESSOA confirma
-- e o banco confere tudo de novo na hora de gravar.
--   Clínica 1: A = administrador (atende), B (atende no Centro) e C (Centro e Zona Sul) = profissionais.
--   S e T = profissionais que atendem sozinhos.   X = conta sem perfil de profissional (cliente do portal, por exemplo).
-- Dias: D1 = amanhã, D2 = depois de amanhã, D3 = daqui a 3 dias (horário de São Paulo).
begin;
select plan(128);

create function public._pgtap_dia(n int) returns date language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date + n $$;
create function public._pgtap_ts(n int, hhmm text) returns timestamptz language sql stable as $$
  select (public._pgtap_dia(n)::timestamp + hhmm::time) at time zone 'America/Sao_Paulo' $$;
create table public._pgtap_guarda (chave text primary key, valor text);
grant all on public._pgtap_guarda to authenticated;
create function public._pgtap_pedido(texto text) returns uuid language sql stable as $$
  select id from public.clinica_assistente_pedidos where mensagem = texto and user_id = auth.uid() limit 1 $$;
create function public._pgtap_acao(k text) returns uuid language sql stable as $$ select valor::uuid from public._pgtap_guarda g where g.chave = k $$;
create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;
create function public._pgtap_marcar(k text, pedido text, cli uuid, dia int, hhmm text, loc uuid default null, tipo text default 'retorno')
returns jsonb language plpgsql as $$
declare r jsonb;
begin
  r := public.assistente_propor_marcacao_propria(public._pgtap_pedido(pedido), cli, public._pgtap_ts(dia, hhmm), loc, tipo);
  insert into public._pgtap_guarda values (k, r ->> 'acao_id') on conflict (chave) do update set valor = excluded.valor;
  return r;
end $$;
create function public._pgtap_remarcar(k text, pedido text, ag uuid, dia int, hhmm text, loc uuid default null)
returns jsonb language plpgsql as $$
declare r jsonb;
begin
  r := public.assistente_propor_remarcacao_propria(public._pgtap_pedido(pedido), ag, public._pgtap_ts(dia, hhmm), loc);
  insert into public._pgtap_guarda values (k, r ->> 'acao_id') on conflict (chave) do update set valor = excluded.valor;
  return r;
end $$;
create function public._pgtap_cancelar(k text, pedido text, ag uuid)
returns jsonb language plpgsql as $$
declare r jsonb;
begin
  r := public.assistente_propor_cancelamento_propria(public._pgtap_pedido(pedido), ag);
  insert into public._pgtap_guarda values (k, r ->> 'acao_id') on conflict (chave) do update set valor = excluded.valor;
  return r;
end $$;

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'admin.a@teste.invalid'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'prof.b@teste.invalid'),
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'prof.c@teste.invalid'),
  ('51515151-5151-4515-8515-515151515151', 'solo.s@teste.invalid'),
  ('71717171-7171-4717-8717-717171717171', 'solo.t@teste.invalid'),
  ('99999999-9999-4999-8999-999999999999', 'cliente.x@teste.invalid');

insert into public.profiles (user_id, nome, sobrenome) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Ana', 'Admin'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Beatriz', 'Lima'),
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'Carlos', 'Souza'),
  ('51515151-5151-4515-8515-515151515151', 'Sofia', 'Solo'),
  ('71717171-7171-4717-8717-717171717171', 'Tiago', 'Tudo')
  on conflict (user_id) do update set nome = excluded.nome, sobrenome = excluded.sobrenome;

insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende) values
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Clínica 1', true, true);
insert into public.clinica_membros (id, clinica_id, user_id, papel, status) values
  ('e1000000-0000-4000-8000-0000000000a1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'dono', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000b1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'profissional', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000c1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'profissional', 'ativo');
insert into public.clinica_locais (id, clinica_id, nome, ativo) values
  ('11111111-1111-4111-8111-111111111111', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'Centro', true),
  ('22222222-2222-4222-8222-222222222222', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'Zona Sul', true),
  ('33333333-3333-4333-8333-333333333333', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'Antigo', false);
insert into public.clinica_membro_locais (membro_id, local_id, clinica_id) values
  ('e1000000-0000-4000-8000-0000000000b1', '11111111-1111-4111-8111-111111111111', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'),
  ('e1000000-0000-4000-8000-0000000000c1', '11111111-1111-4111-8111-111111111111', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'),
  ('e1000000-0000-4000-8000-0000000000c1', '22222222-2222-4222-8222-222222222222', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1');

-- Agendas (todos os dias, 1 vaga por horário, 60 min): S das 08 às 12, T das 08 às 10, B das 08 às 12, C das 08 às 10.
insert into public.config_agenda (terapeuta_id, horario_inicio, horario_fim, duracao_padrao, intervalo_entre_sessoes, vagas_por_horario, dias_semana, turnos) values
  ('51515151-5151-4515-8515-515151515151', '08:00', '12:00', 60, 0, 1, '{"seg":true,"ter":true,"qua":true,"qui":true,"sex":true,"sab":true,"dom":true}', '{}'),
  ('71717171-7171-4717-8717-717171717171', '08:00', '10:00', 60, 0, 1, '{"seg":true,"ter":true,"qua":true,"qui":true,"sex":true,"sab":true,"dom":true}', '{}'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '08:00', '12:00', 60, 0, 1, '{"seg":true,"ter":true,"qua":true,"qui":true,"sex":true,"sab":true,"dom":true}', '{}'),
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '08:00', '10:00', 60, 0, 1, '{"seg":true,"ter":true,"qua":true,"qui":true,"sex":true,"sab":true,"dom":true}', '{}');

insert into public.pacientes (id, terapeuta_id, nome, sobrenome, telefone, ativo, lgpd_versao) values
  ('10000000-0000-4000-8000-000000000051', '51515151-5151-4515-8515-515151515151', 'Sara', 'Teste', '(11) 91234-5678', true, '1.1'),
  ('10000000-0000-4000-8000-000000000052', '51515151-5151-4515-8515-515151515151', 'Sandra', 'Teste', null, true, '1.1'),
  ('10000000-0000-4000-8000-000000000061', '71717171-7171-4717-8717-717171717171', 'Tania', 'Teste', null, true, '1.1'),
  ('10000000-0000-4000-8000-0000000000b1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Xavier', 'Teste', null, true, '1.1'),
  ('10000000-0000-4000-8000-0000000000c1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'Yara', 'Teste', null, true, '1.1');

insert into public.agendamentos (id, terapeuta_id, paciente_id, titulo, data_inicio, data_fim, status, local_id, recorrencia_grupo_id) values
  ('bb000000-0000-4000-8000-000000000001', '51515151-5151-4515-8515-515151515151', '10000000-0000-4000-8000-000000000051', 'S1 Sara D1 9h', public._pgtap_ts(1, '09:00'), public._pgtap_ts(1, '10:00'), 'confirmado', null, null),
  ('bb000000-0000-4000-8000-000000000002', '51515151-5151-4515-8515-515151515151', '10000000-0000-4000-8000-000000000052', 'S2 Sandra D1 10h', public._pgtap_ts(1, '10:00'), public._pgtap_ts(1, '11:00'), 'confirmado', null, null),
  ('bb000000-0000-4000-8000-000000000003', '51515151-5151-4515-8515-515151515151', '10000000-0000-4000-8000-000000000051', 'S3 Sara D2 9h (série)', public._pgtap_ts(2, '09:00'), public._pgtap_ts(2, '10:00'), 'confirmado', null, 'dd000000-0000-4000-8000-000000000001'),
  ('bb000000-0000-4000-8000-000000000010', '51515151-5151-4515-8515-515151515151', '10000000-0000-4000-8000-000000000051', 'S3b Sara D3 12h (série)', public._pgtap_ts(3, '12:00'), public._pgtap_ts(3, '13:00'), 'confirmado', null, 'dd000000-0000-4000-8000-000000000001'),
  -- O que o assistente não mexe: já passou, cancelada, faltou, bloqueio, sem cliente e cliente que é de outro profissional.
  ('bb000000-0000-4000-8000-000000000004', '51515151-5151-4515-8515-515151515151', '10000000-0000-4000-8000-000000000051', 'S4 já passou', public._pgtap_ts(-1, '09:00'), public._pgtap_ts(-1, '10:00'), 'confirmado', null, null),
  ('bb000000-0000-4000-8000-000000000005', '51515151-5151-4515-8515-515151515151', '10000000-0000-4000-8000-000000000051', 'S5 cancelada', public._pgtap_ts(3, '08:00'), public._pgtap_ts(3, '09:00'), 'cancelado', null, null),
  ('bb000000-0000-4000-8000-000000000006', '51515151-5151-4515-8515-515151515151', '10000000-0000-4000-8000-000000000051', 'S6 faltou', public._pgtap_ts(3, '09:00'), public._pgtap_ts(3, '10:00'), 'faltou', null, null),
  ('bb000000-0000-4000-8000-000000000007', '51515151-5151-4515-8515-515151515151', null, 'S7 bloqueio', public._pgtap_ts(3, '10:00'), public._pgtap_ts(3, '11:00'), 'bloqueado', null, null),
  ('bb000000-0000-4000-8000-000000000008', '51515151-5151-4515-8515-515151515151', null, 'S8 reunião', public._pgtap_ts(3, '11:00'), public._pgtap_ts(3, '12:00'), 'confirmado', null, null),
  ('bb000000-0000-4000-8000-000000000009', '51515151-5151-4515-8515-515151515151', '10000000-0000-4000-8000-000000000061', 'S9 cliente do T', public._pgtap_ts(2, '11:00'), public._pgtap_ts(2, '12:00'), 'confirmado', null, null),
  ('bb000000-0000-4000-8000-0000000000a1', '71717171-7171-4717-8717-717171717171', '10000000-0000-4000-8000-000000000061', 'T1 Tania D1 8h', public._pgtap_ts(1, '08:00'), public._pgtap_ts(1, '09:00'), 'confirmado', null, null),
  -- A Sandra também tem consulta com o T no D1 às 11h (o horário está livre para a S, mas a cliente está ocupada).
  ('bb000000-0000-4000-8000-0000000000a2', '71717171-7171-4717-8717-717171717171', '10000000-0000-4000-8000-000000000052', 'T2 Sandra D1 11h', public._pgtap_ts(1, '11:00'), public._pgtap_ts(1, '12:00'), 'confirmado', null, null),
  ('bb000000-0000-4000-8000-0000000000b1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 'B1 Xavier D1 9h', public._pgtap_ts(1, '09:00'), public._pgtap_ts(1, '10:00'), 'confirmado', null, null),
  ('bb000000-0000-4000-8000-0000000000c1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000c1', 'C1 Yara D1 8h', public._pgtap_ts(1, '08:00'), public._pgtap_ts(1, '09:00'), 'confirmado', '11111111-1111-4111-8111-111111111111', null);

-- ══════════════════════════════════════════════════════════════════════════════════
-- 1) Estrutura e privilégios
-- ══════════════════════════════════════════════════════════════════════════════════
select ok((select bool_and(not has_function_privilege('anon', f, 'execute')) from unnest(array[
  'public.assistente_meus_clientes(text, int)', 'public.assistente_meus_parecidos(text, text, int)',
  'public.assistente_minha_agenda(timestamptz, timestamptz)', 'public.assistente_meus_horarios(date, date, int)',
  'public.assistente_propor_marcacao_propria(uuid, uuid, timestamptz, uuid, text)',
  'public.assistente_propor_remarcacao_propria(uuid, uuid, timestamptz, uuid)', 'public.assistente_propor_cancelamento_propria(uuid, uuid)',
  'public.assistente_iniciar_pedido(text, text)', 'public.assistente_confirmar_acao(uuid)']) f), 'visitante não chama nenhuma função do assistente');
select ok((select bool_and(has_function_privilege('authenticated', f, 'execute')) from unnest(array[
  'public.assistente_meus_clientes(text, int)', 'public.assistente_meus_parecidos(text, text, int)',
  'public.assistente_minha_agenda(timestamptz, timestamptz)', 'public.assistente_meus_horarios(date, date, int)',
  'public.assistente_propor_marcacao_propria(uuid, uuid, timestamptz, uuid, text)',
  'public.assistente_propor_remarcacao_propria(uuid, uuid, timestamptz, uuid)', 'public.assistente_propor_cancelamento_propria(uuid, uuid)']) f),
  'quem entrou chama as leituras e as propostas (o banco confere o perfil por dentro)');
select ok((select bool_and(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')) from unnest(array[
  'public.assistente_sou_profissional()', 'public.assistente_local_do_profissional(uuid, uuid)',
  'public.assistente_conferir_marcacao_propria(uuid, uuid, timestamptz, uuid, text)',
  'public.assistente_conferir_consulta_propria(uuid, uuid)',
  'public.assistente_conferir_remarcacao_propria(uuid, uuid, timestamptz, uuid)']) f), 'as conferências internas não são chamáveis de fora');
select is((select is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'clinica_assistente_pedidos' and column_name = 'clinica_id'), 'YES', 'o pedido do profissional não tem clínica');
select is((select is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'clinica_assistente_acoes' and column_name = 'clinica_id'), 'YES', 'a proposta do profissional não tem clínica');
select throws_ok($$ insert into public.clinica_assistente_pedidos (clinica_id, user_id, escopo, mensagem)
  values ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', '51515151-5151-4515-8515-515151515151', 'proprio', 'x') $$, '23514', null, 'pedido do escopo próprio não pode ter clínica');
select throws_ok($$ insert into public.clinica_assistente_pedidos (clinica_id, user_id, escopo, mensagem)
  values (null, '51515151-5151-4515-8515-515151515151', 'clinica', 'x') $$, '23514', null, 'pedido do escopo da clínica precisa ter clínica');
select throws_ok($$ insert into public.clinica_assistente_acoes (clinica_id, user_id, escopo, tipo, parametros, resumo, expira_em)
  values (null, '51515151-5151-4515-8515-515151515151', 'qualquer', 'marcar', '{}', '{}', now()) $$, '23514', null, 'escopo inventado não vale');

-- ══════════════════════════════════════════════════════════════════════════════════
-- 2) Abrir pedido: o profissional entra pelo escopo próprio, a clínica não muda
-- ══════════════════════════════════════════════════════════════════════════════════
select public._pgtap_eu('51515151-5151-4515-8515-515151515151');
set local role authenticated;
select is(public.assistente_iniciar_pedido('S1') ->> 'escopo', 'proprio', 'o profissional que atende sozinho abre pedido no escopo próprio');
select is(public.assistente_iniciar_pedido('S2') ->> 'restantes', '98', 'e tem 100 pedidos por dia (sobram 98 depois do segundo)');
select ok((select p.clinica_id is null and p.escopo = 'proprio' from public.clinica_assistente_pedidos p where p.mensagem = 'S1'), 'o registro não leva clínica e fica com o escopo próprio');
reset role;
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select is(public.assistente_iniciar_pedido('B1') ->> 'escopo', 'proprio', 'o profissional de uma clínica também usa o escopo próprio');
select ok((select p.clinica_id is null from public.clinica_assistente_pedidos p where p.mensagem = 'B1'), 'e o pedido dele não fica ligado à clínica');
reset role;
select public._pgtap_eu('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0');
set local role authenticated;
select lives_ok($$ select public.assistente_iniciar_pedido('C1') $$, 'a profissional C abre pedido');
reset role;
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select is(public.assistente_iniciar_pedido('A1') ->> 'escopo', 'clinica', 'o administrador continua no escopo da clínica');
select is((public.assistente_iniciar_pedido('A2') ->> 'clinica_id')::uuid, 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'::uuid, 'com o número da clínica');
select is((select count(*)::int from public.clinica_assistente_pedidos where user_id in ('51515151-5151-4515-8515-515151515151', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1')), 0, 'o administrador não vê o que os profissionais pediram');
reset role;
select public._pgtap_eu('99999999-9999-4999-8999-999999999999');
set local role authenticated;
select throws_ok($$ select public.assistente_iniciar_pedido('X1') $$, '42501', 'so_profissional', 'quem não tem perfil de profissional não abre pedido');
reset role;
select public._pgtap_eu('71717171-7171-4717-8717-717171717171');
set local role authenticated;
select lives_ok($$ select public.assistente_iniciar_pedido('T1') $$, 'o profissional T abre o pedido T1');
reset role;

-- Teto de 100 pedidos por dia, de cada profissional (pedidos dos dias anteriores não contam). Os pedidos de hoje entram à meia-noite de São Paulo:
-- o teste só fica sujeito ao limite por hora na primeira hora do dia.
insert into public.clinica_assistente_pedidos (clinica_id, user_id, escopo, mensagem, criado_em, status)
  select null, '71717171-7171-4717-8717-717171717171', 'proprio', 'antigo ' || g, now() - interval '3 days', 'respondido' from generate_series(1, 30) g;
insert into public.clinica_assistente_pedidos (clinica_id, user_id, escopo, mensagem, criado_em, status)
  select null, '71717171-7171-4717-8717-717171717171', 'proprio', 'hoje ' || g,
         (date_trunc('day', now() at time zone 'America/Sao_Paulo')) at time zone 'America/Sao_Paulo', 'respondido' from generate_series(1, 98) g;
select public._pgtap_eu('71717171-7171-4717-8717-717171717171');
set local role authenticated;
select is(public.assistente_iniciar_pedido('T-ultimo') ->> 'restantes', '0', 'o 100º pedido do dia passa e não sobra nenhum');
select throws_ok($$ select public.assistente_iniciar_pedido('T-passou') $$, 'P0001', 'limite_diario_do_assistente', 'o seguinte é recusado pelo teto do profissional');
reset role;
select public._pgtap_eu('51515151-5151-4515-8515-515151515151');
set local role authenticated;
select lives_ok($$ select public.assistente_iniciar_pedido('S3') $$, 'o teto é de cada profissional: a S continua');
reset role;

-- ══════════════════════════════════════════════════════════════════════════════════
-- 3) Leituras: só o que é do profissional
-- ══════════════════════════════════════════════════════════════════════════════════
select public._pgtap_eu('51515151-5151-4515-8515-515151515151');
set local role authenticated;
select is((select count(*)::int from public.assistente_meus_clientes(null, 10)), 2, 'a S vê só os 2 clientes dela');
select is((select string_agg(nome, ',' order by nome) from public.assistente_meus_clientes('sar', 10)), 'SARA', 'busca por parte do nome, sem acento nem maiúscula');
select is((select count(*)::int from public.assistente_meus_clientes('Tania', 10)), 0, 'cliente de outro profissional não aparece');
select is((select count(*)::int from public.assistente_meus_clientes('5678', 10)), 1, 'achar pelo final do telefone');
select is((select count(*)::int from public.assistente_meus_clientes(null, 1)), 1, 'o limite pedido vale');
select is((select motivo from public.assistente_meus_parecidos('Sara Teste', null, 10) limit 1), 'igual', 'nome igual aparece como igual');
select is((select count(*)::int from public.assistente_meus_parecidos('Tania Teste', null, 10)), 0, 'parecido só entre os clientes dela');
select is((select count(*)::int from public.assistente_minha_agenda(public._pgtap_ts(1, '00:00'), public._pgtap_ts(2, '00:00'))), 2, 'a agenda do D1 tem as 2 consultas dela (a do T não entra)');
select is((select cliente_nome from public.assistente_minha_agenda(public._pgtap_ts(1, '09:00'), public._pgtap_ts(1, '09:30'))), 'SARA TESTE', 'a agenda traz o nome do cliente');
select ok((select em_serie from public.assistente_minha_agenda(public._pgtap_ts(2, '09:00'), public._pgtap_ts(2, '09:30'))), 'a consulta de uma série é avisada como série');
select ok((select not em_serie from public.assistente_minha_agenda(public._pgtap_ts(1, '09:00'), public._pgtap_ts(1, '09:30'))), 'e a avulsa não');
select is((select cliente_nome from public.assistente_minha_agenda(public._pgtap_ts(2, '11:00'), public._pgtap_ts(2, '11:30'))), null, 'cliente que não é dela não tem o nome revelado na agenda dela');
select throws_ok($$ select * from public.assistente_minha_agenda(now(), now() + interval '63 days') $$, '22023', 'periodo_invalido', 'período grande demais não vale');
select throws_ok($$ select * from public.assistente_minha_agenda(now(), now()) $$, '22023', 'periodo_invalido', 'período vazio não vale');
select is((select count(*)::int from public.assistente_meus_horarios(public._pgtap_dia(1), public._pgtap_dia(1), 50)), 2, 'no D1 sobram 2 horários da S (08h e 11h): 09h e 10h estão ocupados');
select ok((select bool_and(profissional_id = auth.uid() and locais = '{}') from public.assistente_meus_horarios(public._pgtap_dia(1), public._pgtap_dia(1), 50)), 'são os horários dela, sem setor');
select throws_ok($$ select * from public.assistente_meus_horarios(public._pgtap_dia(1), public._pgtap_dia(40), 50) $$, 'P0001', 'periodo_invalido', 'período de mais de 31 dias não vale');
reset role;
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select is((select locais from public.assistente_meus_horarios(public._pgtap_dia(1), public._pgtap_dia(1), 1)), array['11111111-1111-4111-8111-111111111111'::uuid], 'o profissional de uma clínica vê o setor em que atende');
reset role;
select public._pgtap_eu('99999999-9999-4999-8999-999999999999');
set local role authenticated;
select throws_ok($$ select * from public.assistente_meus_clientes(null, 10) $$, '42501', 'so_profissional', 'quem não é profissional não lê clientes');
select throws_ok($$ select * from public.assistente_minha_agenda(now(), now() + interval '1 day') $$, '42501', 'so_profissional', 'nem agenda');
select throws_ok($$ select * from public.assistente_meus_horarios(null, null, 10) $$, '42501', 'so_profissional', 'nem horários');
select throws_ok($$ select * from public.assistente_meus_parecidos('Sara', null, 10) $$, '42501', 'so_profissional', 'nem nomes parecidos');
reset role;

-- ══════════════════════════════════════════════════════════════════════════════════
-- 4) Propor marcação: nada vira consulta
-- ══════════════════════════════════════════════════════════════════════════════════
select public._pgtap_eu('51515151-5151-4515-8515-515151515151');
set local role authenticated;
select is(public._pgtap_marcar('m-s1', 'S1', '10000000-0000-4000-8000-000000000051', 1, '08:00') -> 'resumo' ->> 'cliente_nome', 'SARA TESTE', 'a S prepara a marcação da Sara');
select is((select resumo ->> 'profissional_nome' from public.clinica_assistente_acoes where id = public._pgtap_acao('m-s1')), 'Sofia Solo', 'o resumo diz que é com a própria profissional');
select ok((select a.clinica_id is null and a.escopo = 'proprio' and a.status = 'proposta' and a.tipo = 'marcar' and a.expira_em > now() and a.expira_em <= now() + interval '15 minutes'
             from public.clinica_assistente_acoes a where a.id = public._pgtap_acao('m-s1')), 'a proposta é do escopo próprio e vale 15 minutos');
select is((select count(*)::int from public.agendamentos where terapeuta_id = auth.uid() and data_inicio = public._pgtap_ts(1, '08:00')), 0, 'propor não marca a consulta');
select throws_ok($$ select public._pgtap_marcar('x', 'S1', '10000000-0000-4000-8000-000000000051', 1, '09:00') $$, 'P0001', 'horario_indisponivel', 'horário ocupado não vira proposta');
select throws_ok($$ select public._pgtap_marcar('x', 'S1', '10000000-0000-4000-8000-000000000051', 1, '07:00') $$, 'P0001', 'horario_indisponivel', 'horário fora da grade também não');
select throws_ok($$ select public._pgtap_marcar('x', 'S1', '10000000-0000-4000-8000-000000000061', 1, '11:00') $$, 'P0001', 'cliente_invalido', 'cliente de outro profissional não vale');
select throws_ok($$ select public._pgtap_marcar('x', 'S1', '10000000-0000-4000-8000-000000000052', 1, '11:00') $$, 'P0001', 'cliente_ocupado', 'cliente com outra consulta no mesmo horário não vale');
select throws_ok($$ select public._pgtap_marcar('x', 'S1', '10000000-0000-4000-8000-000000000051', 1, '08:00', '11111111-1111-4111-8111-111111111111') $$, 'P0001', 'local_invalido', 'quem atende sozinho não tem setor');
select throws_ok($$ select public._pgtap_marcar('x', 'S1', '10000000-0000-4000-8000-000000000051', 1, '08:00', null, 'cirurgia') $$, 'P0001', 'valor_invalido', 'tipo inventado não vale');
select throws_ok($$ select public.assistente_propor_marcacao_propria(public._pgtap_pedido('S1'), null, public._pgtap_ts(1, '08:00'), null, 'retorno') $$, 'P0001', 'valor_invalido', 'sem cliente não vale');
select throws_ok($$ select public.assistente_propor_marcacao_propria(gen_random_uuid(), '10000000-0000-4000-8000-000000000051', public._pgtap_ts(1, '08:00'), null, 'retorno') $$, 'P0001', 'pedido_invalido', 'pedido que não existe não vale');
reset role;
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select throws_ok($$ select public.assistente_propor_marcacao_propria(public._pgtap_pedido('A1'), '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(2, '10:00'), null, 'retorno') $$, 'P0001', 'pedido_invalido', 'o pedido do escopo da clínica não serve para o escopo próprio');
reset role;
select public._pgtap_eu('51515151-5151-4515-8515-515151515151');
set local role authenticated;
select throws_ok($$ select public.assistente_propor_marcacao(public._pgtap_pedido('S1'), '51515151-5151-4515-8515-515151515151', '10000000-0000-4000-8000-000000000051', public._pgtap_ts(1, '08:00'), null, 'retorno', null) $$, '42501', 'so_administrador_ou_recepcao', 'e o profissional não usa as funções da clínica');
select throws_ok($$ select * from public.clinica_agenda(now(), now() + interval '1 day') $$, '42501', 'so_administrador_ou_recepcao', 'nem lê a agenda da clínica');
reset role;
select public._pgtap_eu('99999999-9999-4999-8999-999999999999');
set local role authenticated;
select throws_ok($$ select public.assistente_propor_marcacao_propria(gen_random_uuid(), gen_random_uuid(), now(), null, 'retorno') $$, '42501', 'so_profissional', 'quem não é profissional não propõe');
reset role;
-- Setor: B atende só no Centro (entra sozinho); C atende em dois (precisa dizer qual).
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select is(public._pgtap_marcar('m-b', 'B1', '10000000-0000-4000-8000-0000000000b1', 2, '08:00') -> 'resumo' ->> 'local_nome', 'Centro', 'quem atende em um setor só tem a marcação nesse setor');
select throws_ok($$ select public._pgtap_marcar('x', 'B1', '10000000-0000-4000-8000-0000000000b1', 2, '08:00', '22222222-2222-4222-8222-222222222222') $$, 'P0001', 'profissional_fora_do_local', 'setor em que ele não atende não vale');
reset role;
select public._pgtap_eu('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0');
set local role authenticated;
select throws_ok($$ select public._pgtap_marcar('x', 'C1', '10000000-0000-4000-8000-0000000000c1', 2, '08:00') $$, 'P0001', 'local_obrigatorio', 'quem atende em dois setores precisa dizer qual');
select throws_ok($$ select public._pgtap_marcar('x', 'C1', '10000000-0000-4000-8000-0000000000c1', 2, '08:00', '33333333-3333-4333-8333-333333333333') $$, 'P0001', 'local_invalido', 'setor desativado não vale');
select is(public._pgtap_marcar('m-c', 'C1', '10000000-0000-4000-8000-0000000000c1', 2, '08:00', '22222222-2222-4222-8222-222222222222') -> 'resumo' ->> 'local_nome', 'Zona Sul', 'dizendo o setor, vale');
reset role;
-- Mais de 10 propostas esperando: o T já tem 10.
insert into public.clinica_assistente_acoes (clinica_id, user_id, escopo, tipo, parametros, resumo, expira_em)
  select null, '71717171-7171-4717-8717-717171717171', 'proprio', 'cancelar', '{}', '{}', now() + interval '10 minutes' from generate_series(1, 10);
select public._pgtap_eu('71717171-7171-4717-8717-717171717171');
set local role authenticated;
select throws_ok($$ select public._pgtap_marcar('x', 'T1', '10000000-0000-4000-8000-000000000061', 1, '09:00') $$, 'P0001', 'muitas_propostas_pendentes', 'com 10 propostas esperando o assistente para de preparar');
reset role;

-- ══════════════════════════════════════════════════════════════════════════════════
-- 5) Confirmar a marcação
-- ══════════════════════════════════════════════════════════════════════════════════
select public._pgtap_eu('71717171-7171-4717-8717-717171717171');
set local role authenticated;
select throws_ok($$ select public.assistente_confirmar_acao(public._pgtap_acao('m-s1')) $$, 'P0001', 'acao_invalida', 'outro profissional não confirma a proposta da S');
reset role;
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select throws_ok($$ select public.assistente_confirmar_acao(public._pgtap_acao('m-s1')) $$, 'P0001', 'acao_invalida', 'nem o administrador da clínica');
reset role;
select public._pgtap_eu('51515151-5151-4515-8515-515151515151');
set local role authenticated;
select is(public.assistente_confirmar_acao(public._pgtap_acao('m-s1')) ->> 'ok', 'true', 'a S confirma e a consulta nasce');
select ok((select a.terapeuta_id = auth.uid() and a.paciente_id = '10000000-0000-4000-8000-000000000051' and a.status = 'confirmado' and a.local_id is null
              and a.titulo = 'SARA TESTE' and a.data_inicio = public._pgtap_ts(1, '08:00') and a.data_fim = public._pgtap_ts(1, '09:00') and a.tipo_atendimento = 'retorno'
             from public.agendamentos a where a.id = (select agendamento_id from public.clinica_assistente_acoes where id = public._pgtap_acao('m-s1'))), 'a consulta tem o que a proposta mostrou');
select is((select status from public.clinica_assistente_acoes where id = public._pgtap_acao('m-s1')), 'executada', 'a proposta fica executada');
select is(public.assistente_confirmar_acao(public._pgtap_acao('m-s1')) ->> 'erro', 'acao_ja_decidida', 'confirmar de novo não marca outra');
select is((select count(*)::int from public.agendamentos where terapeuta_id = auth.uid() and data_inicio = public._pgtap_ts(1, '08:00')), 1, 'e a agenda tem uma só');
-- O horário é ocupado entre a proposta e o clique.
select is(public._pgtap_marcar('m-s2', 'S1', '10000000-0000-4000-8000-000000000051', 2, '10:00') ->> 'acao_id' is not null, true, 'a S prepara outra marcação (D2 às 10h)');
reset role;
insert into public.agendamentos (terapeuta_id, paciente_id, titulo, data_inicio, data_fim, status)
  values ('51515151-5151-4515-8515-515151515151', '10000000-0000-4000-8000-000000000052', 'ocupou', public._pgtap_ts(2, '10:00'), public._pgtap_ts(2, '11:00'), 'confirmado');
select public._pgtap_eu('51515151-5151-4515-8515-515151515151');
set local role authenticated;
select is(public.assistente_confirmar_acao(public._pgtap_acao('m-s2')) ->> 'erro', 'horario_indisponivel', 'horário ocupado nesse meio tempo: o banco recusa');
select is((select status from public.clinica_assistente_acoes where id = public._pgtap_acao('m-s2')), 'falhou', 'a proposta fica como falhou');
select is((select count(*)::int from public.agendamentos where terapeuta_id = auth.uid() and paciente_id = '10000000-0000-4000-8000-000000000051' and data_inicio = public._pgtap_ts(2, '10:00')), 0, 'e a consulta não nasce');
-- Vencida e descartada.
select public._pgtap_marcar('m-s3', 'S1', '10000000-0000-4000-8000-000000000051', 2, '08:00');
reset role;
update public.clinica_assistente_acoes set expira_em = now() - interval '1 minute' where id = public._pgtap_acao('m-s3');
select public._pgtap_eu('51515151-5151-4515-8515-515151515151');
set local role authenticated;
select is(public.assistente_confirmar_acao(public._pgtap_acao('m-s3')) ->> 'erro', 'proposta_expirada', 'proposta vencida não vale');
select public._pgtap_marcar('m-s4', 'S1', '10000000-0000-4000-8000-000000000051', 2, '08:00');
select is(public.assistente_cancelar_acao(public._pgtap_acao('m-s4')) ->> 'ok', 'true', 'descartar a proposta funciona');
select is(public.assistente_confirmar_acao(public._pgtap_acao('m-s4')) ->> 'erro', 'acao_ja_decidida', 'e depois de descartada não se confirma');
reset role;
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select is(public.assistente_confirmar_acao(public._pgtap_acao('m-b')) ->> 'ok', 'true', 'o profissional da clínica confirma a marcação dele');
select ok((select a.local_id = '11111111-1111-4111-8111-111111111111' and a.clinica_id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'
             from public.agendamentos a where a.id = (select agendamento_id from public.clinica_assistente_acoes where id = public._pgtap_acao('m-b'))), 'fica no setor e a consulta é carimbada na clínica, como na Agenda');
reset role;

-- ══════════════════════════════════════════════════════════════════════════════════
-- 6) Remarcar na própria agenda
-- ══════════════════════════════════════════════════════════════════════════════════
update public.clinica_assistente_acoes set status = 'cancelada' where user_id = '51515151-5151-4515-8515-515151515151' and status = 'proposta';
select public._pgtap_eu('51515151-5151-4515-8515-515151515151');
set local role authenticated;
select is(public._pgtap_remarcar('r-1', 'S3', 'bb000000-0000-4000-8000-000000000002', 3, '08:00') -> 'resumo' ->> 'acao', 'remarcar', 'a S prepara remarcar a Sandra do D1 10h para o D3 8h');
select ok((select (resumo ->> 'inicio_anterior')::timestamptz = public._pgtap_ts(1, '10:00') and (resumo ->> 'inicio')::timestamptz = public._pgtap_ts(3, '08:00')
              and resumo ->> 'profissional_anterior_nome' is null and resumo ->> 'em_serie' = 'false' and resumo ->> 'profissional_nome' = 'Sofia Solo'
             from public.clinica_assistente_acoes where id = public._pgtap_acao('r-1')), 'o resumo mostra de onde, para onde, sem troca de profissional e sem série');
select is((select data_inicio from public.agendamentos where id = 'bb000000-0000-4000-8000-000000000002'), public._pgtap_ts(1, '10:00'), 'propor não mexe na consulta');
select is(public._pgtap_remarcar('r-serie', 'S3', 'bb000000-0000-4000-8000-000000000003', 2, '08:00') -> 'resumo' ->> 'em_serie', 'true', 'consulta de série é avisada como série no cartão');
select throws_ok($$ select public._pgtap_remarcar('x', 'S3', 'bb000000-0000-4000-8000-000000000001', 1, '09:00') $$, 'P0001', 'sem_mudanca', 'mesmo horário não é remarcação');
select throws_ok($$ select public._pgtap_remarcar('x', 'S3', 'bb000000-0000-4000-8000-000000000002', 1, '09:00') $$, 'P0001', 'horario_indisponivel', 'horário ocupado não vale');
select throws_ok($$ select public._pgtap_remarcar('x', 'S3', 'bb000000-0000-4000-8000-000000000002', 1, '11:00') $$, 'P0001', 'cliente_ocupado', 'cliente com outra consulta no horário novo não vale');
select throws_ok($$ select public._pgtap_remarcar('x', 'S3', 'bb000000-0000-4000-8000-0000000000a1', 3, '08:00') $$, 'P0001', 'consulta_invalida', 'consulta de outro profissional não existe para ela');
select throws_ok($$ select public._pgtap_remarcar('x', 'S3', 'bb000000-0000-4000-8000-000000000005', 3, '08:00') $$, 'P0001', 'consulta_nao_alteravel', 'consulta cancelada não se remarca');
select throws_ok($$ select public._pgtap_remarcar('x', 'S3', 'bb000000-0000-4000-8000-000000000006', 3, '08:00') $$, 'P0001', 'consulta_nao_alteravel', 'nem a que teve falta');
select throws_ok($$ select public._pgtap_remarcar('x', 'S3', 'bb000000-0000-4000-8000-000000000007', 3, '08:00') $$, 'P0001', 'consulta_nao_alteravel', 'nem o bloqueio');
select throws_ok($$ select public._pgtap_remarcar('x', 'S3', 'bb000000-0000-4000-8000-000000000008', 3, '08:00') $$, 'P0001', 'consulta_sem_cliente', 'nem compromisso sem cliente');
select throws_ok($$ select public._pgtap_remarcar('x', 'S3', 'bb000000-0000-4000-8000-000000000004', 3, '08:00') $$, 'P0001', 'consulta_ja_passou', 'nem consulta que já passou');
select throws_ok($$ select public._pgtap_remarcar('x', 'S3', 'bb000000-0000-4000-8000-000000000009', 3, '08:00') $$, 'P0001', 'cliente_invalido', 'nem consulta de cliente que é de outro profissional');
select throws_ok($$ select public._pgtap_remarcar('x', 'S3', 'bb000000-0000-4000-8000-000000000002', 3, '08:00', '11111111-1111-4111-8111-111111111111') $$, 'P0001', 'local_invalido', 'quem atende sozinho não tem setor na remarcação');
select throws_ok($$ select public.assistente_propor_remarcacao_propria(public._pgtap_pedido('S3'), 'bb000000-0000-4000-8000-000000000002', null, null) $$, 'P0001', 'valor_invalido', 'sem horário novo não vale');
select is(public.assistente_confirmar_acao(public._pgtap_acao('r-1')) ->> 'ok', 'true', 'a S confirma e a consulta muda de horário');
select ok((select a.data_inicio = public._pgtap_ts(3, '08:00') and a.data_fim = public._pgtap_ts(3, '09:00') and a.terapeuta_id = auth.uid() and a.status = 'confirmado'
             from public.agendamentos a where a.id = 'bb000000-0000-4000-8000-000000000002'), 'mesma consulta, mesmo profissional, horário novo');
select is((select count(*)::int from public.notificacoes where tipo like 'consulta_%_pela_equipe'), 0, 'ninguém é avisado: ela mexeu na própria agenda');
-- Alguém mexe na consulta depois da proposta.
select public._pgtap_remarcar('r-mudou', 'S3', 'bb000000-0000-4000-8000-000000000001', 2, '08:00');
reset role;
update public.agendamentos set data_inicio = public._pgtap_ts(1, '09:30'), data_fim = public._pgtap_ts(1, '10:30') where id = 'bb000000-0000-4000-8000-000000000001';
select public._pgtap_eu('51515151-5151-4515-8515-515151515151');
set local role authenticated;
select is(public.assistente_confirmar_acao(public._pgtap_acao('r-mudou')) ->> 'erro', 'consulta_mudou', 'consulta que mudou depois da proposta: o banco recusa');
select is((select data_inicio from public.agendamentos where id = 'bb000000-0000-4000-8000-000000000001'), public._pgtap_ts(1, '09:30'), 'e a consulta fica como estava');
reset role;
-- Profissional de clínica: o setor da consulta continua, e ela pode escolher outro setor em que atende.
select public._pgtap_eu('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0');
set local role authenticated;
select is(public._pgtap_remarcar('r-c1', 'C1', 'bb000000-0000-4000-8000-0000000000c1', 2, '09:00') -> 'resumo' ->> 'local_nome', 'Centro', 'remarcar sem dizer o setor mantém o da consulta');
select is(public.assistente_confirmar_acao(public._pgtap_acao('r-c1')) ->> 'ok', 'true', 'a C confirma a remarcação');
select is((select local_id from public.agendamentos where id = 'bb000000-0000-4000-8000-0000000000c1'), '11111111-1111-4111-8111-111111111111'::uuid, 'e a consulta segue no Centro');
select is(public._pgtap_remarcar('r-c2', 'C1', 'bb000000-0000-4000-8000-0000000000c1', 3, '08:00', '22222222-2222-4222-8222-222222222222') -> 'resumo' ->> 'local_nome', 'Zona Sul', 'dizendo o setor, a consulta vai para ele');
select is(public.assistente_confirmar_acao(public._pgtap_acao('r-c2')) ->> 'ok', 'true', 'a C confirma a mudança de setor');
select is((select local_id from public.agendamentos where id = 'bb000000-0000-4000-8000-0000000000c1'), '22222222-2222-4222-8222-222222222222'::uuid, 'agora a consulta é na Zona Sul');
select throws_ok($$ select public._pgtap_remarcar('x', 'C1', 'bb000000-0000-4000-8000-0000000000b1', 3, '09:00') $$, 'P0001', 'consulta_invalida', 'a consulta de outro profissional da mesma clínica não é dela');
reset role;

-- ══════════════════════════════════════════════════════════════════════════════════
-- 7) Cancelar na própria agenda
-- ══════════════════════════════════════════════════════════════════════════════════
update public.clinica_assistente_acoes set status = 'cancelada' where user_id = '51515151-5151-4515-8515-515151515151' and status = 'proposta';
select public._pgtap_eu('51515151-5151-4515-8515-515151515151');
set local role authenticated;
select is(public._pgtap_cancelar('c-1', 'S3', (select agendamento_id from public.clinica_assistente_acoes where id = public._pgtap_acao('m-s1'))) -> 'resumo' ->> 'acao', 'cancelar', 'a S prepara cancelar a consulta que acabou de marcar');
select is((select status from public.agendamentos where id = (select agendamento_id from public.clinica_assistente_acoes where id = public._pgtap_acao('m-s1'))), 'confirmado', 'propor não cancela');
select is(public.assistente_confirmar_acao(public._pgtap_acao('c-1')) ->> 'ok', 'true', 'a S confirma e a consulta é cancelada');
select is((select status from public.agendamentos where id = (select agendamento_id from public.clinica_assistente_acoes where id = public._pgtap_acao('m-s1'))), 'cancelado', 'a consulta fica com a situação cancelado, sem ser apagada');
select is((select count(*)::int from public.assistente_meus_horarios(public._pgtap_dia(1), public._pgtap_dia(1), 50) where inicio = public._pgtap_ts(1, '08:00')), 1, 'e o horário volta a ficar livre');
select is(public._pgtap_cancelar('c-serie', 'S3', 'bb000000-0000-4000-8000-000000000003') -> 'resumo' ->> 'em_serie', 'true', 'cancelar consulta de série avisa que é só aquela sessão');
select is(public.assistente_confirmar_acao(public._pgtap_acao('c-serie')) ->> 'ok', 'true', 'confirmar cancela só aquela sessão');
select is((select status from public.agendamentos where id = 'bb000000-0000-4000-8000-000000000010'), 'confirmado', 'as outras da série continuam');
select throws_ok($$ select public._pgtap_cancelar('x', 'S3', 'bb000000-0000-4000-8000-000000000005') $$, 'P0001', 'consulta_nao_alteravel', 'consulta já cancelada não se cancela de novo');
select throws_ok($$ select public._pgtap_cancelar('x', 'S3', 'bb000000-0000-4000-8000-0000000000a1') $$, 'P0001', 'consulta_invalida', 'consulta de outro profissional não existe para ela');
select throws_ok($$ select public._pgtap_cancelar('x', 'S3', 'bb000000-0000-4000-8000-000000000004') $$, 'P0001', 'consulta_ja_passou', 'consulta que já passou não se cancela por aqui');
select throws_ok($$ select public._pgtap_cancelar('x', 'S3', 'bb000000-0000-4000-8000-000000000008') $$, 'P0001', 'consulta_sem_cliente', 'compromisso sem cliente não se cancela por aqui');
select throws_ok($$ select public.assistente_propor_cancelamento_propria(public._pgtap_pedido('S3'), null) $$, 'P0001', 'valor_invalido', 'sem consulta não vale');
select is((select count(*)::int from public.notificacoes where tipo like 'consulta_%_pela_equipe'), 0, 'ninguém é avisado de cancelamento na própria agenda');
reset role;

-- ══════════════════════════════════════════════════════════════════════════════════
-- 8) Quem lê o registro
-- ══════════════════════════════════════════════════════════════════════════════════
select public._pgtap_eu('71717171-7171-4717-8717-717171717171');
set local role authenticated;
select is((select count(*)::int from public.clinica_assistente_pedidos where user_id <> auth.uid()), 0, 'um profissional não lê os pedidos de outro');
select is((select count(*)::int from public.clinica_assistente_acoes where user_id <> auth.uid()), 0, 'nem as propostas');
reset role;
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select is((select count(*)::int from public.clinica_assistente_acoes where user_id <> auth.uid()), 0, 'o administrador da clínica não lê as propostas dos profissionais');
reset role;
select public._pgtap_eu('51515151-5151-4515-8515-515151515151');
set local role authenticated;
select is((select count(*)::int from public.clinica_assistente_acoes where user_id = auth.uid()), 9, 'cada profissional lê as próprias propostas (as 9 da S)');
reset role;

select * from finish();
rollback;
