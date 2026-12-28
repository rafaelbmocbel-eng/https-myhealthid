-- Equipe da clínica: pedir o aceite do termo em lote (resumo, lista, anotar pedidos enviados). Só o administrador usa.
--   A1 = administrador que atende (clínica 1).  B1, B2 = profissionais ativos.  B3 = ativo, sem clientes.  B4 = só convidado.
--   R1 = recepção.  A2 / X1 = administrador e profissional de OUTRA clínica.  S = atende sozinho.
-- Clientes (sobrenome em ordem alfabética para a ordem da lista ser previsível):
--   A1: Alfa (sem aceite, consulta marcada, atendido há 5 dias)   Bravo (sem aceite, telefone curto, só falta e cancelamento)
--       Charlie (sem aceite, sem carimbo da clínica)   India (aceitou)   Juliet (arquivado)   Kilo (vínculo encerrado)   Lima (com alta)
--   B1: Delta (aceitou)   Echo (sem aceite, atendido há 100 dias, pedido há 10 dias)   Foxtrot (sem aceite, telefone curto)
--   B2: Golf (sem aceite, atendido há 30 dias por sessão, pedido há 3 dias)   Hotel (aceitou)   Mike (sem aceite, sem carimbo, não é do administrador)
--   X1: November (sem aceite, outra clínica)   S: Oscar (sem clínica)
begin;
select plan(99);

create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;
create function public._pgtap_sem_login() returns void language sql as $$
  select set_config('request.jwt.claims', '', true) $$;
create function public._pgtap_hoje() returns date language sql as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create function public._pgtap_ts(dias int, hora text) returns timestamptz language sql as $$
  select ((public._pgtap_hoje() + dias)::timestamp + hora::time) at time zone 'America/Sao_Paulo' $$;
create function public._pgtap_ag(p_terapeuta uuid, p_paciente uuid, p_dias int, p_status text) returns void language sql as $$
  insert into public.agendamentos (terapeuta_id, paciente_id, titulo, data_inicio, data_fim, status, tipo_atendimento)
  select p_terapeuta, p_paciente, 'teste', public._pgtap_ts(p_dias, '10:00'), public._pgtap_ts(p_dias, '10:30'), p_status, 'retorno' $$;
create function public._pgtap_resumo(p_prof uuid default null) returns jsonb language sql as $$ select public.clinica_termo_resumo(p_prof) $$;
create function public._pgtap_lista(p_aba text, p_filtro text default 'todos', p_prof uuid default null, p_limite int default 30, p_desloc int default 0)
returns jsonb language sql as $$ select public.clinica_clientes_termo(p_aba, p_filtro, p_prof, p_limite, p_desloc) $$;
-- Os sobrenomes dos itens da lista, na ordem em que vieram (o cadastro grava os nomes em maiúsculas).
create function public._pgtap_sobrenomes(l jsonb) returns text[] language sql as $$
  select coalesce(array_agg(initcap(i ->> 'sobrenome') order by ord), '{}') from jsonb_array_elements(l -> 'itens') with ordinality t(i, ord) $$;
-- Leitores da tabela de pedidos (a tabela não é lida pela API).
create function public._pgtap_pedidos(p_paciente uuid) returns int language sql security definer as $$
  select count(*)::int from public.clinica_pedidos_aceite where paciente_id = p_paciente $$;

insert into auth.users (id, email) values
  ('b7a10000-0000-4000-8000-0000000000a1', 'admin.a1@teste.invalid'),
  ('b7a10000-0000-4000-8000-0000000000b1', 'prof.b1@teste.invalid'),
  ('b7a10000-0000-4000-8000-0000000000b2', 'prof.b2@teste.invalid'),
  ('b7a10000-0000-4000-8000-0000000000b3', 'prof.b3@teste.invalid'),
  ('b7a10000-0000-4000-8000-0000000000b4', 'prof.b4@teste.invalid'),
  ('b7a10000-0000-4000-8000-0000000000d1', 'recepcao.r1@teste.invalid'),
  ('b7a10000-0000-4000-8000-0000000000a2', 'admin.a2@teste.invalid'),
  ('b7a10000-0000-4000-8000-0000000000c1', 'prof.x1@teste.invalid'),
  ('b7a10000-0000-4000-8000-0000000000e1', 'solo.s@teste.invalid');
insert into public.profiles (user_id, nome, sobrenome) values
  ('b7a10000-0000-4000-8000-0000000000a1', 'Admin', 'Um'),
  ('b7a10000-0000-4000-8000-0000000000b1', 'Prof', 'Um'),
  ('b7a10000-0000-4000-8000-0000000000b2', 'Prof', 'Dois'),
  ('b7a10000-0000-4000-8000-0000000000b3', 'Prof', 'Tres'),
  ('b7a10000-0000-4000-8000-0000000000d1', 'Recepcao', 'Um'),
  ('b7a10000-0000-4000-8000-0000000000c1', 'Prof', 'Outra')
on conflict (user_id) do update set nome = excluded.nome, sobrenome = excluded.sobrenome;

insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende, limite_profissionais) values
  ('b7f10000-0000-4000-8000-000000000001', 'b7a10000-0000-4000-8000-0000000000a1', 'Clínica Teste Um', true, true, 20),
  ('b7f10000-0000-4000-8000-000000000002', 'b7a10000-0000-4000-8000-0000000000a2', 'Clínica Teste Dois', true, true, 20);
insert into public.clinica_membros (clinica_id, user_id, papel, status, perfil_profissional, aceito_em, created_at) values
  ('b7f10000-0000-4000-8000-000000000001', 'b7a10000-0000-4000-8000-0000000000a1', 'dono', 'ativo', 'fisioterapeuta', now() - interval '500 days', now() - interval '500 days'),
  ('b7f10000-0000-4000-8000-000000000001', 'b7a10000-0000-4000-8000-0000000000b1', 'profissional', 'ativo', 'fisioterapeuta', now() - interval '100 days', now() - interval '100 days'),
  ('b7f10000-0000-4000-8000-000000000001', 'b7a10000-0000-4000-8000-0000000000b2', 'profissional', 'ativo', 'nutricionista', now() - interval '50 days', now() - interval '50 days'),
  ('b7f10000-0000-4000-8000-000000000001', 'b7a10000-0000-4000-8000-0000000000b3', 'profissional', 'ativo', 'medico', now(), now()),
  ('b7f10000-0000-4000-8000-000000000001', 'b7a10000-0000-4000-8000-0000000000b4', 'profissional', 'convidado', 'psicologo', null, now()),
  ('b7f10000-0000-4000-8000-000000000001', 'b7a10000-0000-4000-8000-0000000000d1', 'recepcao', 'ativo', null, now() - interval '30 days', now() - interval '30 days'),
  ('b7f10000-0000-4000-8000-000000000002', 'b7a10000-0000-4000-8000-0000000000a2', 'dono', 'ativo', 'fisioterapeuta', now() - interval '500 days', now() - interval '500 days'),
  ('b7f10000-0000-4000-8000-000000000002', 'b7a10000-0000-4000-8000-0000000000c1', 'profissional', 'ativo', 'fisioterapeuta', now() - interval '100 days', now() - interval '100 days');

insert into public.pacientes (id, terapeuta_id, nome, sobrenome, telefone, lgpd_versao, lgpd_aceite_em, ativo) values
  ('b7c10000-0000-4000-8000-0000000000a1', 'b7a10000-0000-4000-8000-0000000000a1', 'Cliente', 'Alfa', '(91) 99999-0002', null, null, true),
  ('b7c10000-0000-4000-8000-0000000000a2', 'b7a10000-0000-4000-8000-0000000000a1', 'Cliente', 'Bravo', '9199', null, null, true),
  ('b7c10000-0000-4000-8000-0000000000a3', 'b7a10000-0000-4000-8000-0000000000a1', 'Cliente', 'Charlie', '91999990003', null, null, true),
  ('b7c10000-0000-4000-8000-0000000000a4', 'b7a10000-0000-4000-8000-0000000000a1', 'Cliente', 'India', '91999990004', '1.1', now() - interval '5 days', true),
  ('b7c10000-0000-4000-8000-0000000000a5', 'b7a10000-0000-4000-8000-0000000000a1', 'Cliente', 'Juliet', '91999990005', null, null, false),
  ('b7c10000-0000-4000-8000-0000000000a6', 'b7a10000-0000-4000-8000-0000000000a1', 'Cliente', 'Kilo', '91999990006', null, null, true),
  ('b7c10000-0000-4000-8000-0000000000a7', 'b7a10000-0000-4000-8000-0000000000a1', 'Cliente', 'Lima', '91999990007', null, null, true),
  ('b7c10000-0000-4000-8000-0000000000b1', 'b7a10000-0000-4000-8000-0000000000b1', 'Cliente', 'Delta', '91988880001', '1.1', now() - interval '4 days', true),
  ('b7c10000-0000-4000-8000-0000000000b2', 'b7a10000-0000-4000-8000-0000000000b1', 'Cliente', 'Echo', '+55 91 98888-0002', null, null, true),
  ('b7c10000-0000-4000-8000-0000000000b3', 'b7a10000-0000-4000-8000-0000000000b1', 'Cliente', 'Foxtrot', '12345678', null, null, true),
  ('b7c10000-0000-4000-8000-0000000000c1', 'b7a10000-0000-4000-8000-0000000000b2', 'Cliente', 'Golf', '91977770001', null, null, true),
  ('b7c10000-0000-4000-8000-0000000000c2', 'b7a10000-0000-4000-8000-0000000000b2', 'Cliente', 'Hotel', '91977770002', '1.1', now() - interval '3 days', true),
  ('b7c10000-0000-4000-8000-0000000000c3', 'b7a10000-0000-4000-8000-0000000000b2', 'Cliente', 'Mike', '91977770003', null, null, true),
  ('b7c10000-0000-4000-8000-0000000000d1', 'b7a10000-0000-4000-8000-0000000000c1', 'Cliente', 'November', '91966660001', null, null, true),
  ('b7c10000-0000-4000-8000-0000000000e1', 'b7a10000-0000-4000-8000-0000000000e1', 'Cliente', 'Oscar', '91955550001', null, null, true);
update public.pacientes set vinculo_encerrado_em = now() where id = 'b7c10000-0000-4000-8000-0000000000a6';
insert into public.clientes_alta (paciente_id, profissional_id) values ('b7c10000-0000-4000-8000-0000000000a7', 'b7a10000-0000-4000-8000-0000000000a1');
select set_config('app.carimbo_clinica', 'sim', true);
update public.pacientes set clinica_id = null where id in ('b7c10000-0000-4000-8000-0000000000a3', 'b7c10000-0000-4000-8000-0000000000c3');
select set_config('app.carimbo_clinica', '', true);

-- Atendimentos: Alfa foi atendida há 5 dias e tem consulta marcada; Bravo só tem falta e consulta cancelada (não contam); Echo foi atendida há 100 dias.
select public._pgtap_ag('b7a10000-0000-4000-8000-0000000000a1', 'b7c10000-0000-4000-8000-0000000000a1', -5, 'concluido');
select public._pgtap_ag('b7a10000-0000-4000-8000-0000000000a1', 'b7c10000-0000-4000-8000-0000000000a1', 2, 'confirmado');
select public._pgtap_ag('b7a10000-0000-4000-8000-0000000000a1', 'b7c10000-0000-4000-8000-0000000000a2', -3, 'faltou');
select public._pgtap_ag('b7a10000-0000-4000-8000-0000000000a1', 'b7c10000-0000-4000-8000-0000000000a2', 3, 'cancelado');
select public._pgtap_ag('b7a10000-0000-4000-8000-0000000000b1', 'b7c10000-0000-4000-8000-0000000000b2', -100, 'concluido');
-- Golf foi atendida há 30 dias (sessão registrada, sem agendamento)
insert into public.controle_sessoes (paciente_id, terapeuta_id, data_sessao, status) values
  ('b7c10000-0000-4000-8000-0000000000c1', 'b7a10000-0000-4000-8000-0000000000b2', public._pgtap_ts(-30, '15:00'), 'realizada');
-- Pedidos já enviados: Echo há 10 dias, Golf há 3 dias.
insert into public.clinica_pedidos_aceite (clinica_id, paciente_id, pedido_por, pedido_em) values
  ('b7f10000-0000-4000-8000-000000000001', 'b7c10000-0000-4000-8000-0000000000b2', 'b7a10000-0000-4000-8000-0000000000a1', now() - interval '10 days'),
  ('b7f10000-0000-4000-8000-000000000001', 'b7c10000-0000-4000-8000-0000000000c1', 'b7a10000-0000-4000-8000-0000000000a1', now() - interval '3 days');

-- ═══ 1) Quem pode chamar ═══
select ok(
  has_function_privilege('authenticated', 'public.clinica_termo_resumo(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.clinica_clientes_termo(text, text, uuid, int, int)', 'execute')
  and has_function_privilege('authenticated', 'public.clinica_registrar_pedido_aceite(uuid[])', 'execute')
  and not has_function_privilege('anon', 'public.clinica_termo_resumo(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.clinica_clientes_termo(text, text, uuid, int, int)', 'execute')
  and not has_function_privilege('anon', 'public.clinica_registrar_pedido_aceite(uuid[])', 'execute'),
  'as três funções são chamáveis por quem está logado e não por visitante');
select ok(
  not has_function_privilege('authenticated', 'public._clientes_para_o_termo(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public._equipe_que_atende(uuid)', 'execute')
  and not has_function_privilege('anon', 'public._clientes_para_o_termo(uuid)', 'execute'),
  'as peças internas não são chamáveis pela API');
select ok(not has_table_privilege('authenticated', 'public.clinica_pedidos_aceite', 'select')
  and not has_table_privilege('authenticated', 'public.clinica_pedidos_aceite', 'insert')
  and not has_table_privilege('anon', 'public.clinica_pedidos_aceite', 'select'),
  'a tabela dos pedidos não é lida nem escrita pela API');
select ok((select relrowsecurity from pg_class where oid = 'public.clinica_pedidos_aceite'::regclass), 'e tem a segurança por linha ligada');

set local role anon;
select throws_ok($$ select public.clinica_termo_resumo() $$, '42501', null, 'o visitante é barrado (resumo)');
select throws_ok($$ select public.clinica_clientes_termo() $$, '42501', null, 'o visitante é barrado (lista)');
select throws_ok($$ select public.clinica_registrar_pedido_aceite(array['b7c10000-0000-4000-8000-0000000000a1']::uuid[]) $$, '42501', null, 'o visitante é barrado (anotar)');
reset role;

select public._pgtap_eu('b7a10000-0000-4000-8000-0000000000b1');
set local role authenticated;
select throws_ok($$ select public._pgtap_resumo() $$, '42501', 'so_o_administrador', 'o profissional não vê o resumo');
select throws_ok($$ select public._pgtap_lista('faltam') $$, '42501', 'so_o_administrador', 'nem a lista');
select throws_ok($$ select public.clinica_registrar_pedido_aceite(array['b7c10000-0000-4000-8000-0000000000a1']::uuid[]) $$, '42501', 'so_o_administrador', 'nem anota pedido');
select public._pgtap_eu('b7a10000-0000-4000-8000-0000000000d1');
select throws_ok($$ select public._pgtap_resumo() $$, '42501', 'so_o_administrador', 'a recepção não vê o resumo');
select throws_ok($$ select public._pgtap_lista('faltam') $$, '42501', 'so_o_administrador', 'nem a lista');
select public._pgtap_eu('b7a10000-0000-4000-8000-0000000000e1');
select throws_ok($$ select public._pgtap_resumo() $$, '42501', 'so_o_administrador', 'quem atende sozinho não tem equipe');
select public._pgtap_sem_login();
select throws_ok($$ select public._pgtap_resumo() $$, '42501', 'so_o_administrador', 'sem login válido, a função recusa');
select throws_ok($$ select count(*) from public.clinica_pedidos_aceite $$, '42501', null, 'ler a tabela dos pedidos direto é recusado');
select throws_ok($$ insert into public.clinica_pedidos_aceite (clinica_id, paciente_id) values ('b7f10000-0000-4000-8000-000000000001', 'b7c10000-0000-4000-8000-0000000000a1') $$, '42501', null, 'gravar direto também');
reset role;

-- ═══ 2) Resumo ═══
select public._pgtap_eu('b7a10000-0000-4000-8000-0000000000a1');
create temp table _r as select public._pgtap_resumo() as r;
select is((select (r ->> 'total')::int from _r), 9, 'nove clientes entram na conta (arquivado, encerrado, com alta, sem carimbo de colega e de outra clínica ficam de fora)');
select is((select (r ->> 'aceitaram')::int from _r), 3, 'três aceitaram o termo');
select is((select (r ->> 'faltam')::int from _r), 6, 'seis faltam');
select is((select (r ->> 'faltam_com_telefone')::int from _r), 4, 'quatro dos que faltam têm telefone');
select is((select (r ->> 'faltam_sem_telefone')::int from _r), 2, 'dois não têm (telefone curto não conta)');
select is((select (r ->> 'faltam_com_consulta')::int from _r), 1, 'um tem consulta marcada (a cancelada não conta)');
select is((select (r ->> 'faltam_atendidos_60_dias')::int from _r), 2, 'dois foram atendidos nos últimos 60 dias (por agenda ou por sessão registrada; a falta não conta)');
select is((select (r ->> 'faltam_sem_pedido')::int from _r), 4, 'quatro nunca receberam o pedido');
select is((select (r ->> 'pedidos_ultimos_7_dias')::int from _r), 1, 'um pedido nos últimos 7 dias (o de 10 dias atrás não)');
select is((select jsonb_array_length(r -> 'por_profissional') from _r), 4, 'a divisão traz o administrador e os três profissionais ativos');
select is((select array_agg(p ->> 'user_id' order by ord) from _r, jsonb_array_elements(r -> 'por_profissional') with ordinality t(p, ord)),
  array['b7a10000-0000-4000-8000-0000000000a1', 'b7a10000-0000-4000-8000-0000000000b1', 'b7a10000-0000-4000-8000-0000000000b2', 'b7a10000-0000-4000-8000-0000000000b3'],
  'o administrador vem primeiro, depois os profissionais do mais antigo para o mais novo; o convidado não entra');
select is((select (r -> 'por_profissional' -> 0 ->> 'total')::int || '/' || (r -> 'por_profissional' -> 0 ->> 'aceitaram')::int || '/' || (r -> 'por_profissional' -> 0 ->> 'faltam')::int from _r), '4/1/3', 'administrador: 4 clientes, 1 aceitou, 3 faltam');
select is((select (r -> 'por_profissional' -> 1 ->> 'total')::int || '/' || (r -> 'por_profissional' -> 1 ->> 'aceitaram')::int || '/' || (r -> 'por_profissional' -> 1 ->> 'faltam')::int from _r), '3/1/2', 'B1: 3 clientes, 1 aceitou, 2 faltam');
select is((select (r -> 'por_profissional' -> 2 ->> 'total')::int || '/' || (r -> 'por_profissional' -> 2 ->> 'aceitaram')::int || '/' || (r -> 'por_profissional' -> 2 ->> 'faltam')::int from _r), '2/1/1', 'B2: 2 clientes, 1 aceitou, 1 falta (o sem carimbo de colega não conta)');
select is((select (r -> 'por_profissional' -> 3 ->> 'total')::int from _r), 0, 'B3 ainda sem clientes');
select is((select r -> 'por_profissional' -> 0 ->> 'nome' from _r), 'Admin Um', 'o nome vem do perfil');
select is((select r -> 'por_profissional' -> 1 ->> 'perfil' from _r), 'fisioterapeuta', 'e a profissão');

-- Só de um profissional
select is((public._pgtap_resumo('b7a10000-0000-4000-8000-0000000000b1') ->> 'total')::int, 3, 'só do B1: 3 clientes');
select is((public._pgtap_resumo('b7a10000-0000-4000-8000-0000000000b1') ->> 'faltam')::int, 2, 'só do B1: 2 faltam');
select is((public._pgtap_resumo('b7a10000-0000-4000-8000-0000000000b1') ->> 'faltam_com_telefone')::int, 1, 'só do B1: 1 com telefone');
select is((public._pgtap_resumo('b7a10000-0000-4000-8000-0000000000b1') ->> 'faltam_com_consulta')::int, 0, 'só do B1: nenhum com consulta marcada');
select is(jsonb_array_length(public._pgtap_resumo('b7a10000-0000-4000-8000-0000000000b1') -> 'por_profissional'), 4, 'e a divisão continua inteira');
select throws_ok($$ select public._pgtap_resumo('b7a10000-0000-4000-8000-0000000000d1') $$, '22023', 'pessoa_invalida', 'a recepção não é uma pessoa que atende');
select throws_ok($$ select public._pgtap_resumo('b7a10000-0000-4000-8000-0000000000c1') $$, '22023', 'pessoa_invalida', 'gente de outra clínica também não');
select throws_ok($$ select public._pgtap_resumo('b7a10000-0000-4000-8000-0000000000b4') $$, '22023', 'pessoa_invalida', 'nem quem só foi convidado');

-- ═══ 3) Lista ═══
select is((public._pgtap_lista('faltam') ->> 'total')::int, 6, 'a aba "faltam" tem 6');
select is(public._pgtap_sobrenomes(public._pgtap_lista('faltam')), array['Alfa', 'Golf', 'Echo', 'Bravo', 'Charlie', 'Foxtrot'],
  'ordem: quem foi atendido mais recentemente primeiro; sem sessão por último, em ordem alfabética');
select is((public._pgtap_lista('faltam') -> 'itens' -> 0 ->> 'telefone'), '(91) 99999-0002', 'na aba "faltam" vem o telefone');
select is((public._pgtap_lista('faltam') -> 'itens' -> 0 ->> 'profissional_nome'), 'Admin Um', 'e o nome de quem atende');
select is((public._pgtap_lista('faltam') -> 'itens' -> 0 ->> 'proxima_sessao'), (public._pgtap_hoje() + 2)::text, 'e o dia da próxima consulta');
select is((public._pgtap_lista('faltam') -> 'itens' -> 0 ->> 'ultima_sessao'), (public._pgtap_hoje() - 5)::text, 'e o da última sessão');
select ok((public._pgtap_lista('faltam') -> 'itens' -> 0 -> 'ultimo_pedido_em') = 'null'::jsonb, 'quem nunca recebeu pedido vem sem data de pedido');
select ok((public._pgtap_lista('faltam') -> 'itens' -> 1 ->> 'ultimo_pedido_em') is not null, 'quem já recebeu vem com a data do pedido');
select is((public._pgtap_lista('faltam') -> 'itens' -> 1 ->> 'ultima_sessao'), (public._pgtap_hoje() - 30)::text, 'a sessão registrada (sem agendamento) também vale como última sessão');
select ok((public._pgtap_lista('faltam') -> 'itens' -> 3 ->> 'tem_telefone')::boolean = false, 'a de telefone curto vem marcada sem telefone');
select is(public._pgtap_sobrenomes(public._pgtap_lista('faltam', 'consulta_marcada')), array['Alfa'], 'filtro: com consulta marcada');
select is(public._pgtap_sobrenomes(public._pgtap_lista('faltam', 'atendidos_60_dias')), array['Alfa', 'Golf'], 'filtro: atendidos nos últimos 60 dias');
select is(public._pgtap_sobrenomes(public._pgtap_lista('faltam', 'sem_telefone')), array['Bravo', 'Foxtrot'], 'filtro: sem telefone');
select is((public._pgtap_lista('faltam', 'atendidos_60_dias') ->> 'total')::int, 2, 'o total acompanha o filtro');
select is(public._pgtap_sobrenomes(public._pgtap_lista('faltam', 'todos', 'b7a10000-0000-4000-8000-0000000000b2')), array['Golf'], 'filtro: só os da B2');
select is(public._pgtap_sobrenomes(public._pgtap_lista('faltam', 'sem_telefone', 'b7a10000-0000-4000-8000-0000000000b1')), array['Foxtrot'], 'filtro e profissional juntos');

-- Página por página
select is(public._pgtap_sobrenomes(public._pgtap_lista('faltam', 'todos', null, 2, 0)), array['Alfa', 'Golf'], 'primeira página de 2');
select is(public._pgtap_sobrenomes(public._pgtap_lista('faltam', 'todos', null, 2, 2)), array['Echo', 'Bravo'], 'segunda página');
select is(public._pgtap_sobrenomes(public._pgtap_lista('faltam', 'todos', null, 2, 5)), array['Foxtrot'], 'última página');
select is((public._pgtap_lista('faltam', 'todos', null, 2, 2) ->> 'total')::int, 6, 'o total não depende da página');
select is(public._pgtap_sobrenomes(public._pgtap_lista('faltam', 'todos', null, 2, 10)), '{}'::text[], 'além do fim, vazio');
select is(array_length(public._pgtap_sobrenomes(public._pgtap_lista('faltam', 'todos', null, 0, 0)), 1), 1, 'limite zero vira 1');
select is(array_length(public._pgtap_sobrenomes(public._pgtap_lista('faltam', 'todos', null, 100000, -5)), 1), 6, 'limite enorme vale o teto e deslocamento negativo vira 0');

-- Quem já aceitou
select is((public._pgtap_lista('aceitaram') ->> 'total')::int, 3, 'a aba "aceitaram" tem 3');
select is(public._pgtap_sobrenomes(public._pgtap_lista('aceitaram')), array['Delta', 'Hotel', 'India'], 'os três que aceitaram, em ordem');
select ok((public._pgtap_lista('aceitaram') -> 'itens' -> 0 -> 'telefone') = 'null'::jsonb, 'quem já aceitou vem sem telefone');
select ok((public._pgtap_lista('aceitaram') -> 'itens' -> 0 ->> 'aceito_em') is not null, 'e com o dia em que aceitou');
select ok((public._pgtap_lista('faltam') -> 'itens' -> 0 -> 'aceito_em') = 'null'::jsonb, 'quem falta não tem dia de aceite');

-- Entradas inválidas
select throws_ok($$ select public._pgtap_lista('outra') $$, '22023', 'aba_invalida', 'aba desconhecida');
select throws_ok($$ select public._pgtap_lista(null) $$, '22023', 'aba_invalida', 'aba vazia');
select throws_ok($$ select public._pgtap_lista('faltam', 'qualquer') $$, '22023', 'filtro_invalido', 'filtro desconhecido');
select throws_ok($$ select public._pgtap_lista('faltam', null) $$, '22023', 'filtro_invalido', 'filtro vazio');
select throws_ok($$ select public._pgtap_lista('faltam', 'todos', 'b7a10000-0000-4000-8000-0000000000d1') $$, '22023', 'pessoa_invalida', 'profissional que não atende');

-- ═══ 4) Anotar os pedidos enviados ═══
select is(public.clinica_registrar_pedido_aceite(array[
    'b7c10000-0000-4000-8000-0000000000a1',   -- vale
    'b7c10000-0000-4000-8000-0000000000a2',   -- telefone curto
    'b7c10000-0000-4000-8000-0000000000a4',   -- já aceitou
    'b7c10000-0000-4000-8000-0000000000a5',   -- arquivado
    'b7c10000-0000-4000-8000-0000000000c3',   -- sem carimbo, de colega
    'b7c10000-0000-4000-8000-0000000000d1',   -- outra clínica
    'b7c10000-0000-4000-8000-0000000000e1',   -- sem clínica
    'b7c10000-0000-4000-8000-0000000099ff'    -- não existe
  ]::uuid[]), 1, 'só o que cabe é anotado: 1 de 8');
select is(public._pgtap_pedidos('b7c10000-0000-4000-8000-0000000000a1'), 1, 'e o pedido ficou gravado');
select is(public._pgtap_pedidos('b7c10000-0000-4000-8000-0000000000a2') + public._pgtap_pedidos('b7c10000-0000-4000-8000-0000000000a4')
        + public._pgtap_pedidos('b7c10000-0000-4000-8000-0000000000d1') + public._pgtap_pedidos('b7c10000-0000-4000-8000-0000000000e1'), 0, 'nenhum dos outros foi gravado');
select is((select pedido_por from public.clinica_pedidos_aceite where paciente_id = 'b7c10000-0000-4000-8000-0000000000a1'), 'b7a10000-0000-4000-8000-0000000000a1'::uuid, 'com quem pediu');
select is((select canal from public.clinica_pedidos_aceite where paciente_id = 'b7c10000-0000-4000-8000-0000000000a1'), 'whatsapp', 'e o canal');
select is(public.clinica_registrar_pedido_aceite(array['b7c10000-0000-4000-8000-0000000000a3', 'b7c10000-0000-4000-8000-0000000000a3', 'b7c10000-0000-4000-8000-0000000000b2']::uuid[]), 2, 'repetido na lista conta uma vez só (e quem já recebeu há tempos pode receber de novo)');
select is(public._pgtap_pedidos('b7c10000-0000-4000-8000-0000000000a3'), 1, 'sem duplicar a linha dentro da mesma chamada');
select is((public._pgtap_resumo() ->> 'faltam_sem_pedido')::int, 2, 'o resumo acompanha: de 4 sem pedido sobram 2 (Bravo e Foxtrot)');
select is((public._pgtap_resumo() ->> 'pedidos_ultimos_7_dias')::int, 4, 'e 4 pedidos nos últimos 7 dias (Golf, Alfa, Charlie e Echo)');
select ok((public._pgtap_lista('faltam') -> 'itens' -> 0 ->> 'ultimo_pedido_em') is not null, 'a lista mostra o pedido que acabou de ser anotado');
select throws_ok($$ select public.clinica_registrar_pedido_aceite('{}'::uuid[]) $$, '22023', 'lista_invalida', 'lista vazia');
select throws_ok($$ select public.clinica_registrar_pedido_aceite(null) $$, '22023', 'lista_invalida', 'lista nula');
select throws_ok($$ select public.clinica_registrar_pedido_aceite((select array_agg(gen_random_uuid()) from generate_series(1, 101))) $$, '22023', 'lista_invalida', 'mais de 100 de uma vez');
select is(public.clinica_registrar_pedido_aceite((select array_agg(gen_random_uuid()) from generate_series(1, 100))), 0, 'exatamente 100 é aceito (nenhum existe, nenhum é anotado)');

-- ═══ 5) Quem aceita sai da lista de quem falta ═══
reset role;
update public.pacientes set lgpd_versao = '1.1', lgpd_aceite_em = now() where id = 'b7c10000-0000-4000-8000-0000000000a1';
select public._pgtap_eu('b7a10000-0000-4000-8000-0000000000a1');
select is((public._pgtap_resumo() ->> 'aceitaram')::int, 4, 'depois do aceite, 4 aceitaram');
select is((public._pgtap_resumo() ->> 'faltam')::int, 5, 'e 5 faltam');
select ok(public._pgtap_sobrenomes(public._pgtap_lista('faltam')) @> array['Charlie'] and not public._pgtap_sobrenomes(public._pgtap_lista('faltam')) @> array['Alfa'], 'quem aceitou sai da aba "faltam"');
select ok(public._pgtap_sobrenomes(public._pgtap_lista('aceitaram')) @> array['Alfa'], 'e entra na aba "aceitaram"');
select is(public.clinica_registrar_pedido_aceite(array['b7c10000-0000-4000-8000-0000000000a1']::uuid[]), 0, 'quem já aceitou não recebe mais anotação de pedido');

-- ═══ 6) A outra clínica só vê os próprios clientes ═══
select public._pgtap_eu('b7a10000-0000-4000-8000-0000000000a2');
select is((public._pgtap_resumo() ->> 'total')::int, 1, 'a clínica 2 tem 1 cliente na conta');
select is(public._pgtap_sobrenomes(public._pgtap_lista('faltam')), array['November'], 'e é o dela');
select is(public.clinica_registrar_pedido_aceite(array['b7c10000-0000-4000-8000-0000000000c1']::uuid[]), 0, 'não anota pedido de cliente de outra clínica');
select throws_ok($$ select public._pgtap_lista('faltam', 'todos', 'b7a10000-0000-4000-8000-0000000000b1') $$, '22023', 'pessoa_invalida', 'nem filtra por profissional de outra clínica');

-- ═══ 7) Administrador que não atende ═══
select public._pgtap_eu('b7a10000-0000-4000-8000-0000000000a1');
update public.clinicas set dono_atende = false where id = 'b7f10000-0000-4000-8000-000000000001';
select is((public._pgtap_resumo() ->> 'total')::int, 5, 'sem o administrador atendendo, só contam os clientes dos profissionais');
select is((select array_agg(p ->> 'user_id' order by ord) from jsonb_array_elements(public._pgtap_resumo() -> 'por_profissional') with ordinality t(p, ord)),
  array['b7a10000-0000-4000-8000-0000000000b1', 'b7a10000-0000-4000-8000-0000000000b2', 'b7a10000-0000-4000-8000-0000000000b3'],
  'e ele sai da divisão');

select * from finish();
rollback;
