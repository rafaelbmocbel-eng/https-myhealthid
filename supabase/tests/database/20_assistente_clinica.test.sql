-- Assistente virtual da equipe da clínica, etapas 1 e 2 (banco): pedido auditado, teto por clínica, proposta que só vira consulta
-- depois que a PESSOA confirma, e confirmação que confere tudo de novo no servidor.
--   Clínica 1: A = administrador (atende), B e C = profissionais, R = recepção, M = removido.   Clínica 2: E = administrador (não atende), F = profissional.   S = solo.
--   Setores da clínica 1: Centro e Zona Sul ativos, Antigo desativado. B atende só no Centro; C no Centro e na Zona Sul.
begin;
select plan(178);

create function public._pgtap_dia(n int) returns date language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date + n $$;
create function public._pgtap_ts(n int, hhmm text) returns timestamptz language sql stable as $$
  select (public._pgtap_dia(n)::timestamp + hhmm::time) at time zone 'America/Sao_Paulo' $$;
-- Guarda o número de uma proposta para usar depois (o teste troca de pessoa e de papel entre uma chamada e outra).
create table public._pgtap_guarda (chave text primary key, valor text);
grant all on public._pgtap_guarda to authenticated;
create function public._pgtap_pedido(texto text) returns uuid language sql stable as $$
  select id from public.clinica_assistente_pedidos where mensagem = texto and user_id = auth.uid() limit 1 $$;
create function public._pgtap_propor(k text, pedido text, prof uuid, cli uuid, dia int, hhmm text, loc uuid default null, tipo text default 'retorno', obs text default null)
returns jsonb language plpgsql as $$
declare r jsonb;
begin
  r := public.assistente_propor_marcacao(public._pgtap_pedido(pedido), prof, cli, public._pgtap_ts(dia, hhmm), loc, tipo, obs);
  insert into public._pgtap_guarda values (k, r ->> 'acao_id') on conflict (chave) do update set valor = excluded.valor;
  return r;
end $$;
create function public._pgtap_acao(k text) returns uuid language sql stable as $$ select valor::uuid from public._pgtap_guarda g where g.chave = k $$;
create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'admin.a@teste.invalid'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'prof.b@teste.invalid'),
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'prof.c@teste.invalid'),
  ('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao.r@teste.invalid'),
  ('70707070-7070-4070-8070-707070707070', 'removido.m@teste.invalid'),
  ('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'admin.e@teste.invalid'),
  ('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'prof.f@teste.invalid'),
  ('55555555-5555-4555-8555-555555555555', 'solo.s@teste.invalid');

insert into public.profiles (user_id, nome, sobrenome) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Ana', 'Admin'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Beatriz', 'Lima'),
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'Carlos', 'Souza')
  on conflict (user_id) do update set nome = excluded.nome, sobrenome = excluded.sobrenome;

insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende) values
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Clínica 1', true, true),
  ('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'Clínica 2', true, false);

-- Cliente pessoal do A, de antes da clínica (sem carimbo): a clínica não pode marcá-lo.
insert into public.pacientes (id, terapeuta_id, nome, sobrenome) values
  ('10000000-0000-4000-8000-0000000000a3', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Pessoal', 'do A');

insert into public.clinica_membros (id, clinica_id, user_id, papel, status) values
  ('e1000000-0000-4000-8000-0000000000a1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'dono', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000b1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'profissional', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000c1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'profissional', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000d1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao', 'ativo'),
  ('e1000000-0000-4000-8000-000000000071', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', '70707070-7070-4070-8070-707070707070', 'profissional', 'removido'),
  ('e2000000-0000-4000-8000-0000000000e1', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'dono', 'ativo'),
  ('e2000000-0000-4000-8000-0000000000f1', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'profissional', 'ativo');

insert into public.clinica_locais (id, clinica_id, nome, ativo) values
  ('11111111-1111-4111-8111-111111111111', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'Centro', true),
  ('22222222-2222-4222-8222-222222222222', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'Zona Sul', true),
  ('33333333-3333-4333-8333-333333333333', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'Antigo', false);
insert into public.clinica_membro_locais (membro_id, local_id, clinica_id) values
  ('e1000000-0000-4000-8000-0000000000b1', '11111111-1111-4111-8111-111111111111', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'),
  ('e1000000-0000-4000-8000-0000000000c1', '11111111-1111-4111-8111-111111111111', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'),
  ('e1000000-0000-4000-8000-0000000000c1', '22222222-2222-4222-8222-222222222222', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1');

-- Agendas: B das 08 às 12 (4 horários de 60 min), C das 08 às 10, F das 08 às 10; todos os dias, 1 vaga por horário.
insert into public.config_agenda (terapeuta_id, horario_inicio, horario_fim, duracao_padrao, intervalo_entre_sessoes, vagas_por_horario, dias_semana, turnos) values
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '08:00', '12:00', 60, 0, 1, '{"seg":true,"ter":true,"qua":true,"qui":true,"sex":true,"sab":true,"dom":true}', '{}'),
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '08:00', '10:00', 60, 0, 1, '{"seg":true,"ter":true,"qua":true,"qui":true,"sex":true,"sab":true,"dom":true}', '{}'),
  ('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', '08:00', '10:00', 60, 0, 1, '{"seg":true,"ter":true,"qua":true,"qui":true,"sex":true,"sab":true,"dom":true}', '{}');

insert into public.pacientes (id, terapeuta_id, nome, sobrenome, ativo, lgpd_versao) values
  ('10000000-0000-4000-8000-0000000000b1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Xavier', 'Teste', true, '1.1'),
  ('10000000-0000-4000-8000-0000000000b2', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Quiteria', 'Teste', true, '1.1'),
  ('10000000-0000-4000-8000-0000000000c1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'Yara', 'Teste', true, '1.1'),
  ('10000000-0000-4000-8000-0000000000c2', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'Wanda', 'Teste', true, '1.1'),
  ('10000000-0000-4000-8000-0000000000f1', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'Fabio', 'Teste', true, '1.1');

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- 1) Estrutura e privilégios
-- ═════════════════════════════════════════════════════════════════════════════════════════════
select ok((select relrowsecurity from pg_class where oid = 'public.clinica_assistente_pedidos'::regclass), 'os pedidos do assistente têm RLS ligada');
select ok((select relrowsecurity from pg_class where oid = 'public.clinica_assistente_acoes'::regclass), 'as propostas do assistente têm RLS ligada');
select is((select assistente_limite_diario from public.clinicas where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'), 300, 'o teto padrão é de 300 pedidos por dia por clínica');
select ok(not has_function_privilege('anon', 'public.assistente_iniciar_pedido(text, text)', 'execute'), 'visitante não abre pedido');
select ok(not has_function_privilege('anon', 'public.assistente_propor_marcacao(uuid, uuid, uuid, timestamptz, uuid, text, text)', 'execute'), 'visitante não propõe marcação');
select ok(not has_function_privilege('anon', 'public.assistente_confirmar_acao(uuid)', 'execute'), 'visitante não confirma');
select ok(not has_function_privilege('anon', 'public.assistente_cancelar_acao(uuid)', 'execute'), 'visitante não descarta');
select ok(not has_function_privilege('anon', 'public.assistente_finalizar_pedido(uuid, text, text[], integer, integer, text)', 'execute'), 'visitante não fecha pedido');
select ok(has_function_privilege('authenticated', 'public.assistente_iniciar_pedido(text, text)', 'execute'), 'quem entrou chama a função (o banco confere o papel)');
select ok(not has_function_privilege('authenticated', 'public.clinicas_protege_limite_assistente()', 'execute'), 'a função do gatilho do teto não é chamável');

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- 2) Abrir pedido: quem pode, mensagem, registro
-- ═════════════════════════════════════════════════════════════════════════════════════════════
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select is((public.assistente_iniciar_pedido('P-admin: quem está marcado amanhã?') ->> 'restantes')::int, 299, 'o administrador abre um pedido e sobram 299 no dia');
select is((public.assistente_iniciar_pedido('P-admin2') ->> 'clinica_id')::uuid, 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'::uuid, 'o pedido é da clínica do administrador');
select is((select count(*)::int from public.clinica_assistente_pedidos where user_id = auth.uid() and status = 'iniciado'), 2, 'os dois pedidos ficam registrados como iniciados');
select is((select mensagem from public.clinica_assistente_pedidos where mensagem like 'P-admin:%'), 'P-admin: quem está marcado amanhã?', 'a mensagem fica registrada');
select throws_ok($$ select public.assistente_iniciar_pedido('   ') $$, 'P0001', 'mensagem_invalida', 'mensagem só com espaços não vale');
select throws_ok($$ select public.assistente_iniciar_pedido(null) $$, 'P0001', 'mensagem_invalida', 'mensagem nula não vale');
select throws_ok($$ select public.assistente_iniciar_pedido(repeat('x', 2001)) $$, 'P0001', 'mensagem_invalida', 'mensagem de 2001 letras não vale');
select lives_ok($$ select public.assistente_iniciar_pedido('P-longo ' || repeat('y', 1992)) $$, 'mensagem de 2000 letras vale');
select is((select length(mensagem) from public.clinica_assistente_pedidos where mensagem like 'P-longo%'), 500, 'e fica registrada só com as primeiras 500 letras');
reset role;

select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select lives_ok($$ select public.assistente_iniciar_pedido('P-recepcao') $$, 'a recepção abre pedido');
reset role;

select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select lives_ok($$ select public.assistente_iniciar_pedido('P-prof') $$, 'o profissional abre pedido, no escopo da própria agenda (o escopo é testado no arquivo 27)');
reset role;
select public._pgtap_eu('70707070-7070-4070-8070-707070707070');
set local role authenticated;
select throws_ok($$ select public.assistente_iniciar_pedido('P-removido') $$, '42501', 'so_profissional', 'quem foi removido da clínica (e não tem perfil de profissional) não abre pedido');
reset role;
select public._pgtap_eu('55555555-5555-4555-8555-555555555555');
set local role authenticated;
select throws_ok($$ select public.assistente_iniciar_pedido('P-solo') $$, '42501', 'so_profissional', 'quem não tem perfil de profissional não abre pedido');
reset role;
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.assistente_iniciar_pedido('P-sem-login') $$, '42501', 'nao_autenticado', 'sem login não abre pedido');
reset role;
select is((select count(*)::int from public.clinica_assistente_pedidos where mensagem in ('P-removido', 'P-solo', 'P-sem-login')), 0, 'pedido recusado não deixa registro');

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- 3) Teto diário por clínica e limite por hora
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- O administrador da clínica não muda o próprio teto; o administrador do sistema (aqui, o dono do banco) muda, dentro da faixa.
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select throws_ok($$ update public.clinicas set assistente_limite_diario = 5000 where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1' $$, '42501', 'limite_do_assistente_so_pelo_administrador_do_sistema', 'o administrador da clínica não aumenta o próprio teto');
reset role;
select is((select assistente_limite_diario from public.clinicas where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'), 300, 'o teto continua o mesmo');
select throws_ok($$ update public.clinicas set assistente_limite_diario = 5001 where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1' $$, '23514', null, 'teto acima de 5000 não vale');
select throws_ok($$ update public.clinicas set assistente_limite_diario = -1 where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1' $$, '23514', null, 'teto negativo não vale');
select lives_ok($$ update public.clinicas set assistente_limite_diario = 5000 where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1' $$, 'o administrador do sistema muda o teto');
select lives_ok($$ update public.clinicas set nome = 'Clínica 1 (nome novo)' where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1' $$, 'mudar outro campo da clínica não é barrado pelo gatilho do teto');

-- Teto = pedidos de hoje + 1: sobra um pedido, e o seguinte é recusado. Pedidos de dias anteriores não contam.
insert into public.clinica_assistente_pedidos (clinica_id, user_id, mensagem, criado_em, status)
  select 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'antigo ' || g, now() - interval '3 days', 'respondido' from generate_series(1, 10) g;
update public.clinicas set assistente_limite_diario = (select count(*) + 1 from public.clinica_assistente_pedidos
  where clinica_id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1' and criado_em >= (date_trunc('day', now() at time zone 'America/Sao_Paulo')) at time zone 'America/Sao_Paulo')
  where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select is((public.assistente_iniciar_pedido('P-ultimo-do-dia') ->> 'restantes')::int, 0, 'o último pedido do dia passa e não sobra nenhum');
select throws_ok($$ select public.assistente_iniciar_pedido('P-passou-do-teto') $$, 'P0001', 'limite_diario_do_assistente', 'o pedido seguinte é recusado pelo teto da clínica');
reset role;
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select throws_ok($$ select public.assistente_iniciar_pedido('P-admin-passou-do-teto') $$, 'P0001', 'limite_diario_do_assistente', 'o teto vale para a clínica toda, não para cada pessoa');
reset role;
select public._pgtap_eu('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0');
set local role authenticated;
select is((public.assistente_iniciar_pedido('P-outra-clinica') ->> 'restantes')::int, 299, 'a outra clínica não é afetada pelo teto da primeira');
reset role;

-- Limite por hora de cada pessoa: com 59 pedidos na última hora passa o 60º; o seguinte é recusado. Pedidos de mais de 1 hora atrás não contam.
update public.clinicas set assistente_limite_diario = 5000 where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
insert into public.clinica_assistente_pedidos (clinica_id, user_id, mensagem, criado_em, status)
  select 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'hora ' || g, now() - interval '10 minutes', 'respondido' from generate_series(1, 57) g;
insert into public.clinica_assistente_pedidos (clinica_id, user_id, mensagem, criado_em, status)
  select 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'velho ' || g, now() - interval '61 minutes', 'respondido' from generate_series(1, 20) g;
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
-- já tem P-recepcao e P-ultimo-do-dia + 57 = 59 na última hora
select lives_ok($$ select public.assistente_iniciar_pedido('P-sessentao') $$, 'com 59 na última hora, o 60º passa');
select throws_ok($$ select public.assistente_iniciar_pedido('P-sessenta-e-um') $$, 'P0001', 'limite_por_hora_do_assistente', 'o 61º na mesma hora é recusado');
reset role;
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select lives_ok($$ select public.assistente_iniciar_pedido('P-admin3') $$, 'o limite por hora é de cada pessoa: o administrador continua');
reset role;

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- 4) Quem lê os registros
-- ═════════════════════════════════════════════════════════════════════════════════════════════
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select ok((select count(*) from public.clinica_assistente_pedidos where user_id = 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0') > 50, 'o administrador lê os pedidos da recepção (auditoria da clínica)');
select is((select count(*)::int from public.clinica_assistente_pedidos where clinica_id = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2'), 0, 'mas não os de outra clínica');
reset role;
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select is((select count(*)::int from public.clinica_assistente_pedidos where user_id <> auth.uid()), 0, 'a recepção só lê os próprios pedidos');
reset role;
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select is((select count(*)::int from public.clinica_assistente_pedidos where user_id <> auth.uid()), 0, 'o profissional comum não lê pedido de ninguém da clínica (só os próprios)');
reset role;
select public._pgtap_eu('55555555-5555-4555-8555-555555555555');
set local role authenticated;
select is((select count(*)::int from public.clinica_assistente_pedidos), 0, 'quem atende sozinho não lê pedido nenhum');
reset role;
select public._pgtap_eu('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0');
set local role authenticated;
select is((select count(*)::int from public.clinica_assistente_pedidos), 1, 'o administrador da outra clínica lê só o pedido da clínica dele');
reset role;

-- Ninguém escreve direto nas tabelas.
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select throws_ok($$ insert into public.clinica_assistente_pedidos (clinica_id, user_id, mensagem) values ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'direto') $$, '42501', null, 'o administrador não grava pedido direto na tabela');
select throws_ok($$ update public.clinica_assistente_pedidos set mensagem = 'adulterada' $$, '42501', null, 'nem altera um pedido');
select throws_ok($$ delete from public.clinica_assistente_pedidos $$, '42501', null, 'nem apaga');
select throws_ok($$ insert into public.clinica_assistente_acoes (clinica_id, user_id, tipo, parametros, resumo, expira_em) values ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'marcar', '{}', '{}', now()) $$, '42501', null, 'nem cria proposta direto');
select throws_ok($$ update public.clinica_assistente_acoes set status = 'executada' $$, '42501', null, 'nem muda o estado de uma proposta');
reset role;

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- 5) Fechar o pedido
-- ═════════════════════════════════════════════════════════════════════════════════════════════
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select lives_ok($$ select public.assistente_finalizar_pedido(public._pgtap_pedido('P-admin2'), 'respondido', array['buscar_cliente', 'horarios_livres'], 1200, 80, null) $$, 'o dono do pedido fecha o pedido');
select is((select status from public.clinica_assistente_pedidos where mensagem = 'P-admin2'), 'respondido', 'o estado passa a respondido');
select is((select ferramentas from public.clinica_assistente_pedidos where mensagem = 'P-admin2'), array['buscar_cliente', 'horarios_livres'], 'as ferramentas usadas ficam registradas');
select is((select tokens_entrada || '/' || tokens_saida from public.clinica_assistente_pedidos where mensagem = 'P-admin2'), '1200/80', 'e os tokens gastos');
select ok((select finalizado_em is not null from public.clinica_assistente_pedidos where mensagem = 'P-admin2'), 'com a hora em que fechou');
select throws_ok($$ select public.assistente_finalizar_pedido(public._pgtap_pedido('P-admin2'), 'respondido', '{}', 1, 1, null) $$, 'P0001', 'pedido_invalido', 'um pedido fechado não fecha de novo');
select throws_ok($$ select public.assistente_finalizar_pedido(public._pgtap_pedido('P-admin3'), 'qualquer', '{}', 1, 1, null) $$, 'P0001', 'valor_invalido', 'estado fora de respondido ou erro não vale');
select throws_ok($$ select public.assistente_finalizar_pedido(gen_random_uuid(), 'respondido', '{}', 1, 1, null) $$, 'P0001', 'pedido_invalido', 'pedido que não existe não fecha');
select lives_ok($$ select public.assistente_finalizar_pedido(public._pgtap_pedido('P-admin3'), 'erro', (select array_agg('ferramenta_numero_' || g || repeat('z', 60)) from generate_series(1, 30) g), -5, -7, repeat('e', 400)) $$, 'pedido com erro fecha, mesmo com valores exagerados');
select is((select cardinality(ferramentas) from public.clinica_assistente_pedidos where mensagem = 'P-admin3'), 20, 'só as 20 primeiras ferramentas ficam registradas');
select is((select max(length(f)) from public.clinica_assistente_pedidos p, unnest(p.ferramentas) f where p.mensagem = 'P-admin3'), 40, 'cada nome de ferramenta é cortado em 40 letras');
select is((select status from public.clinica_assistente_pedidos where mensagem = 'P-admin3'), 'erro', 'o pedido fica com o estado que foi informado (erro)');
select is((select tokens_entrada + tokens_saida from public.clinica_assistente_pedidos where mensagem = 'P-admin3'), 0, 'tokens negativos viram zero');
select is((select length(erro) from public.clinica_assistente_pedidos where mensagem = 'P-admin3'), 300, 'o texto do erro é cortado em 300 letras');
reset role;
insert into public._pgtap_guarda select 'pedido-aberto-do-admin', id::text from public.clinica_assistente_pedidos where mensagem like 'P-admin: %';
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select throws_ok($$ select public.assistente_finalizar_pedido((select valor::uuid from public._pgtap_guarda where chave = 'pedido-aberto-do-admin'), 'respondido', '{}', 1, 1, null) $$, 'P0001', 'pedido_invalido', 'a recepção não fecha o pedido de outra pessoa');
reset role;
select is((select status from public.clinica_assistente_pedidos where mensagem like 'P-admin: %'), 'iniciado', 'e o pedido do administrador segue aberto');

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- 6) Propor uma marcação (não grava a consulta)
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- Pedidos novos para a recepção, depois de liberar o teto.
update public.clinicas set assistente_limite_diario = 5000 where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
delete from public.clinica_assistente_pedidos where user_id = 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0' and mensagem like 'hora %';
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select lives_ok($$ select public.assistente_iniciar_pedido('Q1') $$, 'pedido Q1 da recepção');
select is(public._pgtap_propor('b-9h', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 1, '09:00') #>> '{resumo,local_nome}', 'Centro', 'profissional com um setor só: a proposta já sai com o setor dele');
select is((select resumo ->> 'cliente_nome' from public.clinica_assistente_acoes where id = public._pgtap_acao('b-9h')), 'XAVIER TESTE', 'o resumo traz o nome do cliente, tirado do banco');
select is((select resumo ->> 'profissional_nome' from public.clinica_assistente_acoes where id = public._pgtap_acao('b-9h')), 'Beatriz Lima', 'e o nome do profissional');
select is((select resumo ->> 'inicio' from public.clinica_assistente_acoes where id = public._pgtap_acao('b-9h'))::timestamptz, public._pgtap_ts(1, '09:00'), 'e o horário exato');
select is((select (resumo ->> 'fim')::timestamptz from public.clinica_assistente_acoes where id = public._pgtap_acao('b-9h')), public._pgtap_ts(1, '10:00'), 'com o fim do horário vindo da agenda do profissional');
select is((select status from public.clinica_assistente_acoes where id = public._pgtap_acao('b-9h')), 'proposta', 'a proposta fica esperando confirmação');
select ok((select expira_em > now() + interval '14 minutes' and expira_em <= now() + interval '15 minutes 5 seconds' from public.clinica_assistente_acoes where id = public._pgtap_acao('b-9h')), 'e vale por 15 minutos');
select is((select pedido_id from public.clinica_assistente_acoes where id = public._pgtap_acao('b-9h')), public._pgtap_pedido('Q1'), 'ligada ao pedido que a originou');
select is((select count(*)::int from public.agendamentos where paciente_id = '10000000-0000-4000-8000-0000000000b1'), 0, 'propor NÃO cria consulta nenhuma');

-- Setor: profissional com dois setores precisa dizer qual.
select throws_ok($$ select public._pgtap_propor('c-sem', 'Q1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000c1', 1, '09:00') $$, 'P0001', 'local_obrigatorio', 'profissional com dois setores: sem setor a proposta é recusada');
select is(public._pgtap_propor('c-sul', 'Q1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000c1', 1, '09:00', '22222222-2222-4222-8222-222222222222') #>> '{resumo,local_nome}', 'Zona Sul', 'com o setor escolhido a proposta sai nele');
select throws_ok($$ select public._pgtap_propor('b-sul', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 1, '10:00', '22222222-2222-4222-8222-222222222222') $$, 'P0001', 'profissional_fora_do_local', 'setor em que o profissional não atende é recusado');
select throws_ok($$ select public._pgtap_propor('b-antigo', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 1, '10:00', '33333333-3333-4333-8333-333333333333') $$, 'P0001', 'local_invalido', 'setor desativado é recusado');
select throws_ok($$ select public._pgtap_propor('b-nada', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 1, '10:00', gen_random_uuid()) $$, 'P0001', 'local_invalido', 'setor que não existe é recusado');

-- Horário.
select throws_ok($$ select public._pgtap_propor('b-830', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 1, '08:30') $$, 'P0001', 'horario_indisponivel', 'horário que não existe na grade do profissional é recusado');
select throws_ok($$ select public._pgtap_propor('b-ontem', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', -1, '09:00') $$, 'P0001', 'horario_indisponivel', 'horário que já passou é recusado');
select throws_ok($$ select public._pgtap_propor('b-noite', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 1, '20:00') $$, 'P0001', 'horario_indisponivel', 'horário fora do expediente é recusado');
reset role;
insert into public.agendamentos (terapeuta_id, paciente_id, titulo, data_inicio, data_fim, status) values
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b2', 'Quiteria D1 11h', public._pgtap_ts(1, '11:00'), public._pgtap_ts(1, '12:00'), 'confirmado'),
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000b1', 'Xavier com a C', public._pgtap_ts(1, '08:00'), public._pgtap_ts(1, '09:00'), 'confirmado');
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select throws_ok($$ select public._pgtap_propor('b-11', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 1, '11:00') $$, 'P0001', 'horario_indisponivel', 'horário já ocupado é recusado');
select throws_ok($$ select public._pgtap_propor('b-8', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 1, '08:00') $$, 'P0001', 'cliente_ocupado', 'cliente que já está em outra consulta no mesmo horário é recusado');

-- Cliente, profissional e demais valores.
select throws_ok($$ select public._pgtap_propor('x1', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000f1', 1, '10:00') $$, 'P0001', 'cliente_invalido', 'cliente de outra clínica é recusado');
select throws_ok($$ select public._pgtap_propor('x2', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000a3', 1, '10:00') $$, 'P0001', 'cliente_invalido', 'cliente pessoal que não aceitou o termo da clínica é recusado');
select throws_ok($$ select public._pgtap_propor('x3', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', gen_random_uuid(), 1, '10:00') $$, 'P0001', 'cliente_invalido', 'cliente que não existe é recusado');
select throws_ok($$ select public._pgtap_propor('x4', 'Q1', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', '10000000-0000-4000-8000-0000000000b1', 1, '09:00') $$, 'P0001', 'profissional_invalido', 'profissional de outra clínica é recusado');
select throws_ok($$ select public._pgtap_propor('x5', 'Q1', 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', '10000000-0000-4000-8000-0000000000b1', 1, '09:00') $$, 'P0001', 'profissional_invalido', 'a recepção não recebe marcação');
select throws_ok($$ select public._pgtap_propor('x6', 'Q1', '70707070-7070-4070-8070-707070707070', '10000000-0000-4000-8000-0000000000b1', 1, '09:00') $$, 'P0001', 'profissional_invalido', 'profissional removido é recusado');
select throws_ok($$ select public._pgtap_propor('x7', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 1, '10:00', null, 'cirurgia') $$, 'P0001', 'valor_invalido', 'tipo de consulta inventado é recusado');
select throws_ok($$ select public.assistente_propor_marcacao(public._pgtap_pedido('Q1'), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '10:00'), null, 'retorno', repeat('o', 1001)) $$, 'P0001', 'valor_invalido', 'observação com mais de 1000 letras é recusada');
select throws_ok($$ select public.assistente_propor_marcacao(public._pgtap_pedido('Q1'), null, '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '10:00'), null, 'retorno', null) $$, 'P0001', 'valor_invalido', 'sem profissional é recusado');
select throws_ok($$ select public.assistente_propor_marcacao(public._pgtap_pedido('Q1'), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', null, null, 'retorno', null) $$, 'P0001', 'valor_invalido', 'sem horário é recusado');
select throws_ok($$ select public.assistente_propor_marcacao(gen_random_uuid(), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '10:00'), null, 'retorno', null) $$, 'P0001', 'pedido_invalido', 'sem pedido aberto a proposta é recusada');
select is((select count(*)::int from public.clinica_assistente_acoes where user_id = auth.uid()), 2, 'só as duas propostas válidas ficaram guardadas');
reset role;

-- Pedido de outra pessoa, pedido fechado e quem não pode.
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select throws_ok($$ select public.assistente_propor_marcacao((select id from public.clinica_assistente_pedidos where mensagem = 'Q1'), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '10:00'), null, 'retorno', null) $$, 'P0001', 'pedido_invalido', 'o administrador não usa o pedido da recepção');
select throws_ok($$ select public.assistente_propor_marcacao(public._pgtap_pedido('P-admin2'), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '10:00'), null, 'retorno', null) $$, 'P0001', 'pedido_invalido', 'pedido já fechado não aceita proposta');
reset role;
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select throws_ok($$ select public.assistente_propor_marcacao(gen_random_uuid(), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '10:00'), null, 'retorno', null) $$, '42501', 'so_administrador_ou_recepcao', 'profissional comum não propõe');
reset role;

-- Propostas pendentes: no máximo 10 por pessoa; as vencidas e as decididas não contam.
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select lives_ok($$ select public._pgtap_propor('massa-' || g, 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 1, '10:00') from generate_series(1, 8) g $$, 'a recepção junta propostas até o limite (8 + as 2 de antes = 10)');
select throws_ok($$ select public._pgtap_propor('massa-11', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 1, '10:00') $$, 'P0001', 'muitas_propostas_pendentes', 'a 11ª proposta pendente é recusada');
reset role;
update public.clinica_assistente_acoes set expira_em = now() - interval '1 minute' where user_id = 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0' and id = public._pgtap_acao('massa-1');
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select lives_ok($$ select public._pgtap_propor('massa-12', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 1, '10:00') $$, 'proposta vencida libera lugar');
reset role;
update public.clinica_assistente_acoes set status = 'cancelada' where user_id = 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0' and id = public._pgtap_acao('massa-2');
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select lives_ok($$ select public._pgtap_propor('massa-13', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 1, '10:00') $$, 'proposta já decidida libera lugar');
reset role;
-- Limpa as de massa para os testes de confirmação.
delete from public.clinica_assistente_acoes where user_id = 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0' and id in (select valor::uuid from public._pgtap_guarda where chave like 'massa-%');

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- 7) Quem lê as propostas
-- ═════════════════════════════════════════════════════════════════════════════════════════════
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select is((select count(*)::int from public.clinica_assistente_acoes), 2, 'o administrador lê as propostas da recepção (auditoria)');
reset role;
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select is((select count(*)::int from public.clinica_assistente_acoes), 0, 'o profissional comum não lê proposta nenhuma');
reset role;
select public._pgtap_eu('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0');
set local role authenticated;
select is((select count(*)::int from public.clinica_assistente_acoes), 0, 'o administrador de outra clínica não lê as propostas');
reset role;

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- 8) Confirmar
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- Quem não é a pessoa da proposta, e quem não tem papel, não confirma.
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select throws_ok($$ select public.assistente_confirmar_acao(public._pgtap_acao('b-9h')) $$, 'P0001', 'acao_invalida', 'o administrador não confirma a proposta da recepção');
select throws_ok($$ select public.assistente_cancelar_acao(public._pgtap_acao('b-9h')) $$, 'P0001', 'acao_invalida', 'nem a descarta');
reset role;
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select throws_ok($$ select public.assistente_confirmar_acao(public._pgtap_acao('b-9h')) $$, 'P0001', 'acao_invalida', 'profissional comum não confirma a proposta da clínica');
reset role;
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select throws_ok($$ select public.assistente_confirmar_acao(gen_random_uuid()) $$, 'P0001', 'acao_invalida', 'proposta que não existe não confirma');

-- A recepção confirma: aí sim a consulta nasce, com tudo certo.
select is((public.assistente_confirmar_acao(public._pgtap_acao('b-9h')) ->> 'ok')::boolean, true, 'a recepção confirma a proposta');
select is((select status from public.clinica_assistente_acoes where id = public._pgtap_acao('b-9h')), 'executada', 'a proposta passa a executada');
select ok((select agendamento_id is not null and decidida_em is not null from public.clinica_assistente_acoes where id = public._pgtap_acao('b-9h')), 'guarda a consulta criada e a hora da decisão');
reset role;
select is((select count(*)::int from public.agendamentos where paciente_id = '10000000-0000-4000-8000-0000000000b1' and terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1' and data_inicio = public._pgtap_ts(1, '09:00')), 1, 'a consulta existe no horário certo, com o profissional e o cliente certos');
select is((select local_id from public.agendamentos where paciente_id = '10000000-0000-4000-8000-0000000000b1' and data_inicio = public._pgtap_ts(1, '09:00') and terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'), '11111111-1111-4111-8111-111111111111'::uuid, 'no setor Centro');
select is((select status || '/' || tipo_atendimento from public.agendamentos where paciente_id = '10000000-0000-4000-8000-0000000000b1' and data_inicio = public._pgtap_ts(1, '09:00') and terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'), 'confirmado/retorno', 'confirmada e do tipo pedido');
select is((select count(*)::int from public.agendamentos where id = (select agendamento_id from public.clinica_assistente_acoes where id = public._pgtap_acao('b-9h'))), 1, 'a proposta aponta para a consulta criada');

select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select is(public.assistente_confirmar_acao(public._pgtap_acao('b-9h')) ->> 'erro', 'acao_ja_decidida', 'confirmar de novo não marca outra vez');
reset role;
select is((select count(*)::int from public.agendamentos where paciente_id = '10000000-0000-4000-8000-0000000000b1' and terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'), 1, 'continua só uma consulta');

-- A proposta com setor escolhido grava o setor escolhido.
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select is((public.assistente_confirmar_acao(public._pgtap_acao('c-sul')) ->> 'ok')::boolean, true, 'proposta com Zona Sul é confirmada');
reset role;
select is((select local_id from public.agendamentos where paciente_id = '10000000-0000-4000-8000-0000000000c1' and terapeuta_id = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0' and data_inicio = public._pgtap_ts(1, '09:00')), '22222222-2222-4222-8222-222222222222'::uuid, 'a consulta fica na Zona Sul');

-- Descartar: a proposta não vira consulta, nem depois.
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select lives_ok($$ select public._pgtap_propor('desc', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 2, '10:00') $$, 'proposta para descartar');
select is(public.assistente_cancelar_acao(public._pgtap_acao('desc')) ->> 'status', 'cancelada', 'a recepção descarta uma proposta');
select is(public.assistente_confirmar_acao(public._pgtap_acao('desc')) ->> 'erro', 'acao_ja_decidida', 'proposta descartada não pode ser confirmada depois');
select is(public.assistente_cancelar_acao(public._pgtap_acao('b-9h')) ->> 'erro', 'acao_ja_decidida', 'proposta já executada não pode ser descartada');
reset role;
select is((select count(*)::int from public.agendamentos where paciente_id = '10000000-0000-4000-8000-0000000000b1' and data_inicio = public._pgtap_ts(2, '10:00')), 0, 'descartar não cria consulta');

-- O horário foi ocupado entre a proposta e a confirmação: o servidor confere de novo.
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select lives_ok($$ select public._pgtap_propor('perdeu', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 3, '10:00') $$, 'proposta perdeu');
reset role;
insert into public.agendamentos (terapeuta_id, paciente_id, titulo, data_inicio, data_fim, status) values
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b2', 'Chegou antes', public._pgtap_ts(3, '10:00'), public._pgtap_ts(3, '11:00'), 'confirmado');
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select is(public.assistente_confirmar_acao(public._pgtap_acao('perdeu')) ->> 'erro', 'horario_indisponivel', 'se outra pessoa ocupou o horário, a confirmação avisa e não marca');
select is((select status from public.clinica_assistente_acoes where id = public._pgtap_acao('perdeu')), 'falhou', 'a proposta fica como falhou');
select is((select erro from public.clinica_assistente_acoes where id = public._pgtap_acao('perdeu')), 'horario_indisponivel', 'com o motivo guardado');
reset role;
select is((select count(*)::int from public.agendamentos where paciente_id = '10000000-0000-4000-8000-0000000000b1' and data_inicio = public._pgtap_ts(3, '10:00')), 0, 'nenhuma consulta nasceu');

-- O cliente ficou ocupado em outro lugar.
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select lives_ok($$ select public._pgtap_propor('ocupou', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 4, '09:00') $$, 'proposta ocupou');
reset role;
insert into public.agendamentos (terapeuta_id, paciente_id, titulo, data_inicio, data_fim, status) values
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000b1', 'Xavier em outro lugar', public._pgtap_ts(4, '09:00'), public._pgtap_ts(4, '10:00'), 'confirmado');
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select is(public.assistente_confirmar_acao(public._pgtap_acao('ocupou')) ->> 'erro', 'cliente_ocupado', 'se o cliente ficou ocupado, a confirmação avisa e não marca');
reset role;

-- Proposta vencida.
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select lives_ok($$ select public._pgtap_propor('vencida', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 5, '10:00') $$, 'proposta vencida');
reset role;
update public.clinica_assistente_acoes set expira_em = now() - interval '1 second' where id = public._pgtap_acao('vencida');
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select is(public.assistente_confirmar_acao(public._pgtap_acao('vencida')) ->> 'erro', 'proposta_expirada', 'proposta vencida não é confirmada');
select is((select status from public.clinica_assistente_acoes where id = public._pgtap_acao('vencida')), 'expirada', 'e fica como expirada');
reset role;
select is((select count(*)::int from public.agendamentos where paciente_id = '10000000-0000-4000-8000-0000000000b1' and data_inicio = public._pgtap_ts(5, '10:00')), 0, 'sem consulta');

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- 9) Bordas: janelas de tempo, login, outra clínica, tipos, observações, conflitos parciais e teto
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- Limite por hora: pedido de 45 minutos atrás ainda conta (o do administrador já tinha alguns na hora).
insert into public.clinica_assistente_pedidos (clinica_id, user_id, mensagem, criado_em, status)
  select 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'meia-hora ' || g, now() - interval '45 minutes', 'respondido'
    from generate_series(1, 60 - (select count(*)::int from public.clinica_assistente_pedidos where user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1' and criado_em > now() - interval '1 hour')) g;
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select throws_ok($$ select public.assistente_iniciar_pedido('P-admin-hora') $$, 'P0001', 'limite_por_hora_do_assistente', 'pedidos de 45 minutos atrás ainda contam no limite por hora');
select lives_ok($$ update public.clinicas set assistente_limite_diario = assistente_limite_diario where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1' $$, 'gravar o mesmo valor do teto não é barrado');
reset role;
delete from public.clinica_assistente_pedidos where mensagem like 'meia-hora %';

-- O dia do teto vai da meia-noite à meia-noite de São Paulo: 23h59 de ontem não conta, 00h01 de hoje conta.
insert into public.clinica_assistente_pedidos (clinica_id, user_id, mensagem, criado_em, status)
  select 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'ontem-fim ' || g,
         ((date_trunc('day', now() at time zone 'America/Sao_Paulo')) at time zone 'America/Sao_Paulo') - interval '1 minute', 'respondido'
    from generate_series(1, 5) g;
insert into public.clinica_assistente_pedidos (clinica_id, user_id, mensagem, criado_em, status) values
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'hoje-inicio 1',
   ((date_trunc('day', now() at time zone 'America/Sao_Paulo')) at time zone 'America/Sao_Paulo') + interval '1 minute', 'respondido');
update public.clinicas set assistente_limite_diario = (select count(*) + 1 from public.clinica_assistente_pedidos
  where clinica_id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1' and criado_em >= (date_trunc('day', now() at time zone 'America/Sao_Paulo')) at time zone 'America/Sao_Paulo')
  where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select is((public.assistente_iniciar_pedido('P-borda') ->> 'restantes')::int, 0, 'o dia do teto começa na meia-noite de São Paulo: ontem 23h59 não conta, hoje 00h01 conta');
select throws_ok($$ select public.assistente_iniciar_pedido('P-borda-2') $$, 'P0001', 'limite_diario_do_assistente', 'e o seguinte passa do teto');
reset role;
delete from public.clinica_assistente_pedidos where mensagem like 'ontem-fim %' or mensagem like 'hoje-inicio %' or mensagem like 'P-borda%';
-- Teto zero desliga o assistente da clínica.
update public.clinicas set assistente_limite_diario = 0 where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select throws_ok($$ select public.assistente_iniciar_pedido('P-teto-zero') $$, 'P0001', 'limite_diario_do_assistente', 'com o teto em zero o assistente da clínica fica desligado');
reset role;
update public.clinicas set assistente_limite_diario = 5000 where id = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';

-- A tabela também se defende de gravação direta fora da regra de tamanho.
select throws_ok($$ insert into public.clinica_assistente_pedidos (clinica_id, user_id, mensagem) values ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', repeat('m', 501)) $$, '23514', null, 'mensagem de 501 letras não entra no registro');
select throws_ok($$ insert into public.clinica_assistente_pedidos (clinica_id, user_id, mensagem) values ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '') $$, '23514', null, 'mensagem vazia não entra no registro');

-- Sem login nenhuma função do assistente funciona.
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.assistente_finalizar_pedido(gen_random_uuid(), 'respondido', '{}', 1, 1, null) $$, '42501', 'nao_autenticado', 'sem login não fecha pedido');
select throws_ok($$ select public.assistente_propor_marcacao(gen_random_uuid(), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '10:00')) $$, '42501', 'nao_autenticado', 'sem login não propõe');
select throws_ok($$ select public.assistente_confirmar_acao(gen_random_uuid()) $$, '42501', 'nao_autenticado', 'sem login não confirma');
select throws_ok($$ select public.assistente_cancelar_acao(gen_random_uuid()) $$, '42501', 'nao_autenticado', 'sem login não descarta');
reset role;

-- Pedido e proposta guardados em nome de outra clínica não valem para quem não é dela.
insert into public.clinica_assistente_pedidos (id, clinica_id, user_id, mensagem) values
  ('90000000-0000-4000-8000-000000000001', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'P-clinica-errada');
insert into public.clinica_assistente_acoes (id, clinica_id, user_id, tipo, parametros, resumo, expira_em) values
  ('90000000-0000-4000-8000-000000000002', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'marcar', '{}', '{}', now() + interval '10 minutes');
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select throws_ok($$ select public.assistente_propor_marcacao('90000000-0000-4000-8000-000000000001', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '10:00'), null, 'retorno', null) $$, 'P0001', 'pedido_invalido', 'pedido de outra clínica não aceita proposta');
select throws_ok($$ select public.assistente_confirmar_acao('90000000-0000-4000-8000-000000000002') $$, 'P0001', 'acao_invalida', 'proposta de outra clínica não confirma');
reset role;
delete from public.clinica_assistente_acoes where id = '90000000-0000-4000-8000-000000000002';
delete from public.clinica_assistente_pedidos where id = '90000000-0000-4000-8000-000000000001';

-- Cliente nulo, setor de outra clínica e os quatro tipos de consulta.
insert into public.clinica_locais (id, clinica_id, nome, ativo) values ('44444444-4444-4444-8444-444444444444', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'Outra', true);
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select throws_ok($$ select public.assistente_propor_marcacao(public._pgtap_pedido('Q1'), 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', null, public._pgtap_ts(1, '10:00'), null, 'retorno', null) $$, 'P0001', 'valor_invalido', 'sem cliente é recusado');
select throws_ok($$ select public._pgtap_propor('n9-outro', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 1, '10:00', '44444444-4444-4444-8444-444444444444') $$, 'P0001', 'local_invalido', 'setor de outra clínica é recusado');
select lives_ok($$ select public._pgtap_propor('n9-t1', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 7, '09:00', null, 'primeira_consulta') $$, 'tipo primeira consulta vale');
select lives_ok($$ select public._pgtap_propor('n9-t2', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 7, '10:00', null, 'reavaliacao') $$, 'tipo reavaliação vale');
select lives_ok($$ select public._pgtap_propor('n9-t3', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 7, '11:00', null, 'outro') $$, 'tipo outro vale');

-- O que a proposta guarda e o que a confirmação grava na consulta.
select is((select resumo ->> 'cliente_id' from public.clinica_assistente_acoes where id = public._pgtap_acao('b-9h')), '10000000-0000-4000-8000-0000000000b1', 'o resumo traz o id do cliente');
select is((select resumo ->> 'tipo' from public.clinica_assistente_acoes where id = public._pgtap_acao('b-9h')), 'retorno', 'e o tipo da consulta');
select is((select parametros ->> 'local' from public.clinica_assistente_acoes where id = public._pgtap_acao('b-9h')), '11111111-1111-4111-8111-111111111111', 'a proposta guarda o setor que o servidor preencheu');
select is((select parametros ->> 'tipo' from public.clinica_assistente_acoes where id = public._pgtap_acao('n9-t2')), 'reavaliacao', 'e o tipo pedido');
select lives_ok($$ select public._pgtap_propor('n9-obs', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 13, '09:00', null, 'reavaliacao', '  Trazer exames  ') $$, 'proposta com observação');
select is((select (parametros ->> 'tipo') || '/' || (parametros ->> 'observacoes') from public.clinica_assistente_acoes where id = public._pgtap_acao('n9-obs')), 'reavaliacao/Trazer exames', 'a proposta guarda tipo e observação, sem espaços nas pontas');
select is((public.assistente_confirmar_acao(public._pgtap_acao('n9-obs')) ->> 'ok')::boolean, true, 'e a confirmação funciona');
reset role;
select is((select tipo_atendimento || '/' || coalesce(observacoes, '') from public.agendamentos where paciente_id = '10000000-0000-4000-8000-0000000000b1' and terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1' and data_inicio = public._pgtap_ts(13, '09:00')), 'reavaliacao/Trazer exames', 'a consulta nasce com o tipo e a observação da proposta');
select ok((select status = 'cancelada' and decidida_em is not null from public.clinica_assistente_acoes where id = public._pgtap_acao('desc')), 'a proposta descartada fica cancelada, com a hora da decisão');

-- Conflitos do cliente: cancelada não bloqueia, sobreposição parcial bloqueia, encostar não bloqueia, consulta de OUTRO cliente não bloqueia.
insert into public.agendamentos (terapeuta_id, paciente_id, titulo, data_inicio, data_fim, status) values
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000b2', 'Quiteria cancelada', public._pgtap_ts(11, '10:00'), public._pgtap_ts(11, '11:00'), 'cancelado'),
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000c1', 'Yara 9h30', public._pgtap_ts(12, '09:30'), public._pgtap_ts(12, '10:30'), 'confirmado'),
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '10000000-0000-4000-8000-0000000000c2', 'Wanda 9h', public._pgtap_ts(12, '09:00'), public._pgtap_ts(12, '10:00'), 'confirmado');
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select lives_ok($$ select public._pgtap_propor('n9-canc', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b2', 11, '10:00') $$, 'consulta cancelada do cliente no mesmo horário não bloqueia');
select throws_ok($$ select public._pgtap_propor('n9-parcial', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000c1', 12, '10:00') $$, 'P0001', 'cliente_ocupado', 'consulta que invade só uma parte do horário bloqueia');
select lives_ok($$ select public._pgtap_propor('n9-encosta', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000c2', 12, '10:00') $$, 'consulta que termina na hora em que a outra começa não bloqueia');
select lives_ok($$ select public._pgtap_propor('n9-outro-cliente', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 12, '09:00') $$, 'consulta de outro cliente no mesmo horário não bloqueia este cliente');

-- Falha na confirmação devolve ok = falso, o motivo e o estado.
select lives_ok($$ select public._pgtap_propor('falha9', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 14, '10:00') $$, 'proposta que vai falhar');
reset role;
insert into public.agendamentos (terapeuta_id, paciente_id, titulo, data_inicio, data_fim, status) values
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b2', 'Chegou antes 2', public._pgtap_ts(14, '10:00'), public._pgtap_ts(14, '11:00'), 'confirmado');
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select is((select (r ->> 'ok') || '/' || (r ->> 'erro') || '/' || (r ->> 'status') from (select public.assistente_confirmar_acao(public._pgtap_acao('falha9')) as r) x), 'false/horario_indisponivel/falhou', 'confirmação que falha devolve ok = falso, o motivo e o estado');
reset role;

-- Outra clínica de ponta a ponta: horário à noite (21h às 23h em São Paulo, já é o dia seguinte em UTC) e profissional sem nome cadastrado.
update public.config_agenda set horario_inicio = '21:00', horario_fim = '23:00' where terapeuta_id = 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0';
delete from public.profiles where user_id = 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0';
select public._pgtap_eu('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0');
set local role authenticated;
select lives_ok($$ select public._pgtap_propor('n9-noite', 'P-outra-clinica', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', '10000000-0000-4000-8000-0000000000f1', 1, '22:00') $$, 'o administrador da outra clínica propõe um horário das 22h');
select is((select resumo ->> 'profissional_nome' from public.clinica_assistente_acoes where id = public._pgtap_acao('n9-noite')), 'Profissional', 'profissional sem nome cadastrado aparece só como "Profissional"');
reset role;

-- O limite de 10 propostas pendentes é de cada pessoa: as do administrador não entram na conta da recepção.
delete from public.clinica_assistente_acoes where id in (select valor::uuid from public._pgtap_guarda where chave like 'n9-%');
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select lives_ok($$ select public._pgtap_propor('n9-a', 'P-admin: quem está marcado amanhã?', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 7, '09:00') $$, 'o administrador também propõe');
reset role;
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select lives_ok($$ select public._pgtap_propor('n9-fila-' || g, 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 7, '10:00') from generate_series(1, 10) g $$, 'a recepção junta 10 pendentes mesmo com uma do administrador na clínica');
reset role;
delete from public.clinica_assistente_acoes where id in (select valor::uuid from public._pgtap_guarda where chave like 'n9-%');

-- Quem perdeu o papel entre a proposta e a confirmação não confirma.
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select lives_ok($$ select public._pgtap_propor('sem-papel', 'Q1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 6, '10:00') $$, 'proposta sem-papel');
reset role;
update public.clinica_membros set status = 'removido' where user_id = 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0';
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0');
set local role authenticated;
select throws_ok($$ select public.assistente_confirmar_acao(public._pgtap_acao('sem-papel')) $$, '42501', 'so_administrador_ou_recepcao', 'a recepção removida da clínica não confirma mais');
reset role;
select is((select status from public.clinica_assistente_acoes where id = public._pgtap_acao('sem-papel')), 'proposta', 'e a proposta fica intacta');

select * from finish();
rollback;
