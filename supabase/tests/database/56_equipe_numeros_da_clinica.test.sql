-- Equipe da clínica: os números de cada pessoa por período (só o administrador lê) e a ficha de uma pessoa.
--   A1 = administrador que atende (clínica 1).  B1 = profissional antigo.  B2 = profissional que entrou há 10 dias (o que fez antes não conta).
--   B3 = profissional que entrou agora.  B4 = convidado, B5 = removido (não aparecem).  R1 = recepção.
--   A2 / X1 = administrador e profissional de OUTRA clínica.  S = atende sozinho.
-- Tudo é relativo a "hoje" em Brasília, para o teste valer em qualquer dia. O período principal é de hoje-20 a hoje+10 (31 dias).
begin;
select plan(118);

create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;
create function public._pgtap_sem_login() returns void language sql as $$
  select set_config('request.jwt.claims', '', true) $$;
create function public._pgtap_hoje() returns date language sql as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
-- O instante de "hoje + dias" nesse horário de Brasília.
create function public._pgtap_ts(dias int, hora text) returns timestamptz language sql as $$
  select ((public._pgtap_hoje() + dias)::timestamp + hora::time) at time zone 'America/Sao_Paulo' $$;
create function public._pgtap_ag(p_terapeuta uuid, p_paciente uuid, p_dias int, p_hora text, p_status text, p_tipo text default 'retorno')
returns void language sql as $$
  insert into public.agendamentos (terapeuta_id, paciente_id, titulo, data_inicio, data_fim, status, tipo_atendimento)
  select p_terapeuta, p_paciente, 'teste', public._pgtap_ts(p_dias, p_hora), public._pgtap_ts(p_dias, p_hora) + interval '30 minutes', p_status, p_tipo $$;
create function public._pgtap_resumo(p_ini int, p_fim int, p_prox boolean default false) returns jsonb language sql as $$
  select public.clinica_equipe_resumo(public._pgtap_hoje() + p_ini, public._pgtap_hoje() + p_fim, p_prox) $$;
create function public._pgtap_ficha(quem uuid, p_ini int, p_fim int) returns jsonb language sql as $$
  select public.clinica_equipe_ficha(quem, public._pgtap_hoje() + p_ini, public._pgtap_hoje() + p_fim) $$;
create function public._pgtap_pessoa(r jsonb, quem uuid) returns jsonb language sql as $$
  select p from jsonb_array_elements(r -> 'pessoas') p where p ->> 'user_id' = quem::text $$;
create function public._pgtap_n(r jsonb, quem uuid, campo text) returns numeric language sql as $$
  select (public._pgtap_pessoa(r, quem) ->> campo)::numeric $$;
create function public._pgtap_recep(r jsonb, quem uuid) returns jsonb language sql as $$
  select p from jsonb_array_elements(r -> 'recepcao') p where p ->> 'user_id' = quem::text $$;

insert into auth.users (id, email) values
  ('b6a10000-0000-4000-8000-0000000000a1', 'admin.a1@teste.invalid'),
  ('b6a10000-0000-4000-8000-0000000000b1', 'prof.b1@teste.invalid'),
  ('b6a10000-0000-4000-8000-0000000000b2', 'prof.b2@teste.invalid'),
  ('b6a10000-0000-4000-8000-0000000000b3', 'prof.b3@teste.invalid'),
  ('b6a10000-0000-4000-8000-0000000000b4', 'prof.b4@teste.invalid'),
  ('b6a10000-0000-4000-8000-0000000000b5', 'prof.b5@teste.invalid'),
  ('b6a10000-0000-4000-8000-0000000000d1', 'recepcao.r1@teste.invalid'),
  ('b6a10000-0000-4000-8000-0000000000a2', 'admin.a2@teste.invalid'),
  ('b6a10000-0000-4000-8000-0000000000c1', 'prof.x1@teste.invalid'),
  ('b6a10000-0000-4000-8000-0000000000e1', 'solo.s@teste.invalid');

insert into public.profiles (user_id, nome, sobrenome, registro_profissional) values
  ('b6a10000-0000-4000-8000-0000000000a1', 'Admin', 'Um', 'CREFITO 1'),
  ('b6a10000-0000-4000-8000-0000000000b1', 'Prof', 'Um', 'CREFITO 2'),
  ('b6a10000-0000-4000-8000-0000000000b2', 'Prof', 'Dois', null),
  ('b6a10000-0000-4000-8000-0000000000b3', 'Prof', 'Tres', 'CRM 3'),
  ('b6a10000-0000-4000-8000-0000000000d1', 'Recepcao', 'Um', null),
  ('b6a10000-0000-4000-8000-0000000000c1', 'Prof', 'Outra', 'CREFITO 9')
on conflict (user_id) do update set nome = excluded.nome, sobrenome = excluded.sobrenome, registro_profissional = excluded.registro_profissional;
update public.profiles set verificado = true where user_id = 'b6a10000-0000-4000-8000-0000000000b1';

insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende, limite_profissionais) values
  ('b6f10000-0000-4000-8000-000000000001', 'b6a10000-0000-4000-8000-0000000000a1', 'Clínica Teste Um', true, true, 20),
  ('b6f10000-0000-4000-8000-000000000002', 'b6a10000-0000-4000-8000-0000000000a2', 'Clínica Teste Dois', true, true, 20);
insert into public.clinica_membros (clinica_id, user_id, papel, status, perfil_profissional, aceito_em, created_at) values
  ('b6f10000-0000-4000-8000-000000000001', 'b6a10000-0000-4000-8000-0000000000a1', 'dono', 'ativo', 'fisioterapeuta', now() - interval '500 days', now() - interval '500 days'),
  ('b6f10000-0000-4000-8000-000000000001', 'b6a10000-0000-4000-8000-0000000000b1', 'profissional', 'ativo', 'fisioterapeuta', now() - interval '100 days', now() - interval '100 days'),
  ('b6f10000-0000-4000-8000-000000000001', 'b6a10000-0000-4000-8000-0000000000b2', 'profissional', 'ativo', 'nutricionista', now() - interval '10 days', now() - interval '10 days'),
  ('b6f10000-0000-4000-8000-000000000001', 'b6a10000-0000-4000-8000-0000000000b3', 'profissional', 'ativo', 'medico', now(), now()),
  ('b6f10000-0000-4000-8000-000000000001', 'b6a10000-0000-4000-8000-0000000000b4', 'profissional', 'convidado', 'psicologo', null, now()),
  ('b6f10000-0000-4000-8000-000000000001', 'b6a10000-0000-4000-8000-0000000000b5', 'profissional', 'removido', 'psicologo', now() - interval '60 days', now() - interval '60 days'),
  ('b6f10000-0000-4000-8000-000000000001', 'b6a10000-0000-4000-8000-0000000000d1', 'recepcao', 'ativo', null, now() - interval '30 days', now() - interval '30 days'),
  ('b6f10000-0000-4000-8000-000000000002', 'b6a10000-0000-4000-8000-0000000000a2', 'dono', 'ativo', 'fisioterapeuta', now() - interval '500 days', now() - interval '500 days'),
  ('b6f10000-0000-4000-8000-000000000002', 'b6a10000-0000-4000-8000-0000000000c1', 'profissional', 'ativo', 'fisioterapeuta', now() - interval '100 days', now() - interval '100 days');

-- Horários de atendimento: B1 atende todos os dias (formato objeto), B3 só às quartas (formato lista), A1 tem a agenda criada mas sem dia ligado, B2 não tem agenda.
insert into public.config_agenda (terapeuta_id, horario_inicio, horario_fim, duracao_padrao, intervalo_entre_sessoes, vagas_por_horario, dias_semana, turnos) values
  ('b6a10000-0000-4000-8000-0000000000b1', '08:00', '18:00', 60, 0, 1, '{"dom":true,"seg":true,"ter":true,"qua":true,"qui":true,"sex":true,"sab":true}', '{}'),
  ('b6a10000-0000-4000-8000-0000000000b3', '08:00', '18:00', 60, 0, 1, '["qua"]', '{}'),
  ('b6a10000-0000-4000-8000-0000000000a1', '08:00', '18:00', 60, 0, 1, '{}', '{}');

-- Clientes. Quem nasce com o responsável já na clínica leva o carimbo da clínica; os "fora da clínica" são tirados dele à mão.
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, lgpd_versao, ativo, created_at) values
  ('b6c10000-0000-4000-8000-0000000000a1', 'b6a10000-0000-4000-8000-0000000000a1', 'Cliente', 'A1-aceitou', '1.1', true, now() - interval '400 days'),
  ('b6c10000-0000-4000-8000-0000000000a2', 'b6a10000-0000-4000-8000-0000000000a1', 'Cliente', 'A1-novo', null, true, now() - interval '3 days'),
  ('b6c10000-0000-4000-8000-0000000000a3', 'b6a10000-0000-4000-8000-0000000000a1', 'Cliente', 'A1-inativo-novo', null, false, now() - interval '3 days'),
  ('b6c10000-0000-4000-8000-0000000000a4', 'b6a10000-0000-4000-8000-0000000000a1', 'Cliente', 'A1-encerrado', null, true, now() - interval '400 days'),
  ('b6c10000-0000-4000-8000-0000000000a5', 'b6a10000-0000-4000-8000-0000000000a1', 'Cliente', 'A1-sem-carimbo', null, true, now() - interval '500 days'),
  ('b6c10000-0000-4000-8000-0000000000b1', 'b6a10000-0000-4000-8000-0000000000b1', 'Cliente', 'B1-aceitou', '1.1', true, now() - interval '50 days'),
  ('b6c10000-0000-4000-8000-0000000000b2', 'b6a10000-0000-4000-8000-0000000000b1', 'Cliente', 'B1-novo', null, true, now() - interval '2 days'),
  ('b6c10000-0000-4000-8000-0000000000b3', 'b6a10000-0000-4000-8000-0000000000b1', 'Cliente', 'B1-sumido', null, true, now() - interval '60 days'),
  ('b6c10000-0000-4000-8000-0000000000c1', 'b6a10000-0000-4000-8000-0000000000b2', 'Cliente', 'B2-antigo', '1.1', true, now() - interval '15 days'),
  ('b6c10000-0000-4000-8000-0000000000c2', 'b6a10000-0000-4000-8000-0000000000b2', 'Cliente', 'B2-novo', null, true, now() - interval '2 days'),
  ('b6c10000-0000-4000-8000-0000000000c3', 'b6a10000-0000-4000-8000-0000000000b2', 'Cliente', 'B2-fora-da-clinica', null, true, now() - interval '2 days'),
  ('b6c10000-0000-4000-8000-0000000000d1', 'b6a10000-0000-4000-8000-0000000000c1', 'Cliente', 'X1', '1.1', true, now() - interval '5 days'),
  ('b6c10000-0000-4000-8000-0000000000e1', 'b6a10000-0000-4000-8000-0000000000e1', 'Cliente', 'S', '1.1', true, now() - interval '5 days');
update public.pacientes set vinculo_encerrado_em = now() where id = 'b6c10000-0000-4000-8000-0000000000a4';
select set_config('app.carimbo_clinica', 'sim', true);
update public.pacientes set clinica_id = null where id in ('b6c10000-0000-4000-8000-0000000000a5', 'b6c10000-0000-4000-8000-0000000000c3');
select set_config('app.carimbo_clinica', '', true);

-- Atendimentos. A1: 4 feitas (2 avaliações), 1 falta, 1 cancelada, 1 a fazer, 1 que passou sem baixa, 1 bloqueio, 1 de há 400 dias.
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000a1', 'b6c10000-0000-4000-8000-0000000000a1', -5, '10:00', 'concluido');
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000a1', 'b6c10000-0000-4000-8000-0000000000a1', -5, '11:00', 'concluido');
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000a1', 'b6c10000-0000-4000-8000-0000000000a2', -4, '10:00', 'concluido', 'primeira_consulta');
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000a1', 'b6c10000-0000-4000-8000-0000000000a2', -3, '10:00', 'concluido', 'reavaliacao');
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000a1', 'b6c10000-0000-4000-8000-0000000000a1', -2, '10:00', 'faltou');
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000a1', 'b6c10000-0000-4000-8000-0000000000a1', -2, '14:00', 'cancelado');
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000a1', 'b6c10000-0000-4000-8000-0000000000a1', -6, '10:00', 'confirmado');
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000a1', 'b6c10000-0000-4000-8000-0000000000a1', 2, '10:00', 'confirmado');
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000a1', 'b6c10000-0000-4000-8000-0000000000a1', -400, '10:00', 'concluido');
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000a1', null, -1, '15:00', 'bloqueado');
do $$ begin
  if (now() at time zone 'America/Sao_Paulo')::time > time '00:31' then
    perform public._pgtap_ag('b6a10000-0000-4000-8000-0000000000a1', 'b6c10000-0000-4000-8000-0000000000a1', 0, '00:00', 'confirmado');
  end if;
end $$;
-- B1: 5 feitas (duas nas pontas do dia: 23:59 de um dia e 00:00 do outro), 1 falta, 2 a fazer nos próximos dias, e um atendimento antigo do cliente que sumiu.
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000b1', 'b6c10000-0000-4000-8000-0000000000b2', -9, '23:59', 'concluido');
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000b1', 'b6c10000-0000-4000-8000-0000000000b1', -9, '10:00', 'faltou');
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000b1', 'b6c10000-0000-4000-8000-0000000000b1', -8, '10:00', 'concluido');
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000b1', 'b6c10000-0000-4000-8000-0000000000b1', -7, '10:00', 'concluido');
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000b1', 'b6c10000-0000-4000-8000-0000000000b2', -6, '00:00', 'concluido');
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000b1', 'b6c10000-0000-4000-8000-0000000000b2', -1, '10:00', 'concluido');
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000b1', 'b6c10000-0000-4000-8000-0000000000b1', 1, '10:00', 'confirmado');
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000b1', 'b6c10000-0000-4000-8000-0000000000b2', 3, '10:00', 'confirmado');
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000b1', 'b6c10000-0000-4000-8000-0000000000b3', -45, '10:00', 'concluido');
-- B2: entrou há 10 dias; o atendimento de há 15 dias é de antes e não conta. O cliente de fora da clínica tem atendimento antigo (não pode virar "sumido" da clínica).
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000b2', 'b6c10000-0000-4000-8000-0000000000c1', -15, '10:00', 'concluido');
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000b2', 'b6c10000-0000-4000-8000-0000000000c1', -5, '10:00', 'concluido');
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000b2', 'b6c10000-0000-4000-8000-0000000000c2', -4, '10:00', 'concluido');
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000b2', 'b6c10000-0000-4000-8000-0000000000c3', -45, '10:00', 'concluido');
-- De fora da clínica 1: não pode aparecer.
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000c1', 'b6c10000-0000-4000-8000-0000000000d1', -3, '10:00', 'concluido');
select public._pgtap_ag('b6a10000-0000-4000-8000-0000000000e1', 'b6c10000-0000-4000-8000-0000000000e1', -3, '10:00', 'concluido');

-- Dinheiro. A1: 300 confirmada, 100 a receber, 50 cancelada, 999 de há 400 dias. B1: 150 e 200 registradas pela recepção, 500 de há 40 dias. B2: 100 antes de entrar, 120 depois.
select public._pgtap_eu('b6a10000-0000-4000-8000-0000000000d1');
insert into public.vendas (terapeuta_id, paciente_id, cliente_nome, servico, quantidade, valor_unitario, valor_total, forma_pagamento, status, data_venda, numero, registrado_por) values
  ('b6a10000-0000-4000-8000-0000000000b1', 'b6c10000-0000-4000-8000-0000000000b1', 'Cliente B1', 'Sessão avulsa', 1, 150, 150, 'pix', 'confirmado', public._pgtap_ts(-8, '12:00'), 560001, 'b6a10000-0000-4000-8000-0000000000d1'),
  ('b6a10000-0000-4000-8000-0000000000b1', 'b6c10000-0000-4000-8000-0000000000b1', 'Cliente B1', 'Sessão avulsa', 1, 200, 200, 'pix', 'confirmado', public._pgtap_ts(-1, '12:00'), 560002, 'b6a10000-0000-4000-8000-0000000000d1');
select public._pgtap_sem_login();
insert into public.vendas (terapeuta_id, paciente_id, cliente_nome, servico, quantidade, valor_unitario, valor_total, forma_pagamento, status, data_venda, numero) values
  ('b6a10000-0000-4000-8000-0000000000a1', 'b6c10000-0000-4000-8000-0000000000a1', 'Cliente A1', 'Sessão avulsa', 1, 300, 300, 'pix', 'confirmado', public._pgtap_ts(-5, '12:00'), 560003),
  ('b6a10000-0000-4000-8000-0000000000a1', 'b6c10000-0000-4000-8000-0000000000a1', 'Cliente A1', 'Sessão avulsa', 1, 100, 100, 'pix', 'pendente', public._pgtap_ts(-2, '12:00'), 560004),
  ('b6a10000-0000-4000-8000-0000000000a1', 'b6c10000-0000-4000-8000-0000000000a1', 'Cliente A1', 'Sessão avulsa', 1, 999, 999, 'pix', 'confirmado', public._pgtap_ts(-400, '12:00'), 560005),
  ('b6a10000-0000-4000-8000-0000000000b1', 'b6c10000-0000-4000-8000-0000000000b1', 'Cliente B1', 'Sessão avulsa', 1, 500, 500, 'pix', 'confirmado', public._pgtap_ts(-40, '12:00'), 560006),
  ('b6a10000-0000-4000-8000-0000000000b2', 'b6c10000-0000-4000-8000-0000000000c1', 'Cliente B2', 'Sessão avulsa', 1, 100, 100, 'pix', 'confirmado', public._pgtap_ts(-15, '12:00'), 560007),
  ('b6a10000-0000-4000-8000-0000000000b2', 'b6c10000-0000-4000-8000-0000000000c1', 'Cliente B2', 'Sessão avulsa', 1, 120, 120, 'pix', 'confirmado', public._pgtap_ts(-3, '12:00'), 560008),
  ('b6a10000-0000-4000-8000-0000000000c1', 'b6c10000-0000-4000-8000-0000000000d1', 'Cliente X1', 'Sessão avulsa', 1, 777, 777, 'pix', 'confirmado', public._pgtap_ts(-3, '12:00'), 560009);
insert into public.vendas (terapeuta_id, paciente_id, cliente_nome, servico, quantidade, valor_unitario, valor_total, forma_pagamento, status, data_venda, numero) values
  ('b6a10000-0000-4000-8000-0000000000a1', 'b6c10000-0000-4000-8000-0000000000a1', 'Cliente A1', 'Sessão avulsa', 1, 50, 50, 'pix', 'confirmado', public._pgtap_ts(-2, '13:00'), 560010);
update public.vendas set status = 'cancelado', motivo_cancelamento = 'cancelada no teste' where numero = 560010;
-- Sessões pagas na hora (a regra da Caixa do dia): B1 80 conta; a de convênio e a a receber não; A1 60 conta; B2 40 de antes de entrar não conta.
insert into public.controle_sessoes (id, paciente_id, terapeuta_id, data_sessao, status, valor_cobrado, status_pagamento, forma_pagamento, forma_recebimento, data_recebimento, tipo_cliente) values
  ('b6d10000-0000-4000-8000-000000000001', 'b6c10000-0000-4000-8000-0000000000b1', 'b6a10000-0000-4000-8000-0000000000b1', public._pgtap_ts(-2, '15:00'), 'realizada', 80, 'pago', 'pix', 'pix', public._pgtap_ts(-2, '15:00'), null),
  ('b6d10000-0000-4000-8000-000000000002', 'b6c10000-0000-4000-8000-0000000000b1', 'b6a10000-0000-4000-8000-0000000000b1', public._pgtap_ts(-2, '16:00'), 'realizada', 90, 'pago', 'pix', 'pix', public._pgtap_ts(-2, '16:00'), 'convenio'),
  ('b6d10000-0000-4000-8000-000000000003', 'b6c10000-0000-4000-8000-0000000000b1', 'b6a10000-0000-4000-8000-0000000000b1', public._pgtap_ts(-2, '17:00'), 'realizada', 60, 'pendente', null, null, null, null),
  ('b6d10000-0000-4000-8000-000000000004', 'b6c10000-0000-4000-8000-0000000000a1', 'b6a10000-0000-4000-8000-0000000000a1', public._pgtap_ts(-1, '15:00'), 'realizada', 60, 'pago', 'pix', 'pix', public._pgtap_ts(-1, '15:00'), null),
  ('b6d10000-0000-4000-8000-000000000005', 'b6c10000-0000-4000-8000-0000000000c1', 'b6a10000-0000-4000-8000-0000000000b2', public._pgtap_ts(-20, '15:00'), 'realizada', 40, 'pago', 'pix', 'pix', public._pgtap_ts(-20, '15:00'), null);
insert into public.sessoes_cobranca_registro (sessao_id, registrado_por) values
  ('b6d10000-0000-4000-8000-000000000001', 'b6a10000-0000-4000-8000-0000000000d1');

-- Quantidades de registros: B1 tem 2 exames (1 no período) e 2 evoluções (1 no período); B2 tem 1 exame de antes de entrar e 1 de depois.
insert into public.exames_presenciais (paciente_id, terapeuta_id, tipo, data_exame, created_at) values
  ('b6c10000-0000-4000-8000-0000000000b1', 'b6a10000-0000-4000-8000-0000000000b1', 'dinamometria', public._pgtap_hoje() - 3, public._pgtap_ts(-3, '09:00')),
  ('b6c10000-0000-4000-8000-0000000000b1', 'b6a10000-0000-4000-8000-0000000000b1', 'dinamometria', public._pgtap_hoje() - 40, public._pgtap_ts(-40, '09:00')),
  ('b6c10000-0000-4000-8000-0000000000c1', 'b6a10000-0000-4000-8000-0000000000b2', 'dinamometria', public._pgtap_hoje() - 15, public._pgtap_ts(-15, '09:00')),
  ('b6c10000-0000-4000-8000-0000000000c1', 'b6a10000-0000-4000-8000-0000000000b2', 'dinamometria', public._pgtap_hoje() - 3, public._pgtap_ts(-3, '09:00'));
insert into public.notas_prontuario (paciente_id, terapeuta_id, tipo, titulo, descricao, created_at) values
  ('b6c10000-0000-4000-8000-0000000000b1', 'b6a10000-0000-4000-8000-0000000000b1', 'evolucao', 'teste', 'teste', public._pgtap_ts(-2, '18:00')),
  ('b6c10000-0000-4000-8000-0000000000b1', 'b6a10000-0000-4000-8000-0000000000b1', 'evolucao', 'teste', 'teste', public._pgtap_ts(-50, '18:00')),
  ('b6c10000-0000-4000-8000-0000000000b1', 'b6a10000-0000-4000-8000-0000000000b1', 'outro', 'teste', 'teste', public._pgtap_ts(-2, '18:30'));

-- ═══ 1) Quem pode chamar ═══
select ok(
  has_function_privilege('authenticated', 'public.clinica_equipe_resumo(date, date, boolean)', 'execute')
  and has_function_privilege('authenticated', 'public.clinica_equipe_ficha(uuid, date, date)', 'execute')
  and not has_function_privilege('anon', 'public.clinica_equipe_resumo(date, date, boolean)', 'execute')
  and not has_function_privilege('anon', 'public.clinica_equipe_ficha(uuid, date, date)', 'execute'),
  'as duas telas são chamáveis por quem está logado e não por visitante');
select ok(
  not has_function_privilege('authenticated', 'public._equipe_numeros(uuid, timestamptz, timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'public._tem_horarios_de_atendimento(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public._cliente_em_acompanhamento(public.pacientes)', 'execute')
  and not has_function_privilege('anon', 'public._equipe_numeros(uuid, timestamptz, timestamptz)', 'execute'),
  'as peças internas não são chamáveis pela API');
set local role anon;
select throws_ok($$ select public.clinica_equipe_resumo(current_date - 5, current_date) $$, '42501', null, 'o visitante é barrado pelo banco (resumo)');
select throws_ok($$ select public.clinica_equipe_ficha('b6a10000-0000-4000-8000-0000000000b1', current_date - 5, current_date) $$, '42501', null, 'o visitante é barrado pelo banco (ficha)');
reset role;

select public._pgtap_eu('b6a10000-0000-4000-8000-0000000000b1');
set local role authenticated;
select throws_ok($$ select public._pgtap_resumo(-20, 10) $$, '42501', 'so_o_administrador', 'o profissional não vê os números da equipe');
select throws_ok($$ select public._pgtap_ficha('b6a10000-0000-4000-8000-0000000000b1', -20, 10) $$, '42501', 'so_o_administrador', 'nem a própria ficha');
select public._pgtap_eu('b6a10000-0000-4000-8000-0000000000d1');
select throws_ok($$ select public._pgtap_resumo(-20, 10) $$, '42501', 'so_o_administrador', 'a recepção não vê os números da equipe');
select throws_ok($$ select public._pgtap_ficha('b6a10000-0000-4000-8000-0000000000b1', -20, 10) $$, '42501', 'so_o_administrador', 'nem a ficha de alguém');
select public._pgtap_eu('b6a10000-0000-4000-8000-0000000000e1');
select throws_ok($$ select public._pgtap_resumo(-20, 10) $$, '42501', 'so_o_administrador', 'quem atende sozinho não tem equipe para ver');
select public._pgtap_sem_login();
select throws_ok($$ select public._pgtap_resumo(-20, 10) $$, '42501', 'so_o_administrador', 'sem login válido, a função recusa');
reset role;

-- ═══ 2) Período ═══
select public._pgtap_eu('b6a10000-0000-4000-8000-0000000000a1');
select throws_ok($$ select public._pgtap_resumo(5, 4) $$, '22023', 'periodo_da_equipe_invalido', 'fim antes do começo');
select throws_ok($$ select public.clinica_equipe_resumo(null, current_date) $$, '22023', 'periodo_da_equipe_invalido', 'sem o dia inicial');
select throws_ok($$ select public.clinica_equipe_resumo(current_date, null) $$, '22023', 'periodo_da_equipe_invalido', 'sem o dia final');
select throws_ok($$ select public._pgtap_resumo(-93, 0) $$, '22023', 'periodo_da_equipe_invalido', 'mais de 93 dias');
select lives_ok($$ select public._pgtap_resumo(-92, 0) $$, 'até 93 dias vale');
select throws_ok($$ select public.clinica_equipe_resumo(date '1999-12-31', date '2000-01-02') $$, '22023', 'periodo_da_equipe_invalido', 'ano antigo demais');
select throws_ok($$ select public._pgtap_ficha('b6a10000-0000-4000-8000-0000000000b1', 5, 4) $$, '22023', 'periodo_da_equipe_invalido', 'a ficha também confere o período');

-- ═══ 3) Quem aparece ═══
create temp table _r as select public._pgtap_resumo(-20, 10, true) as r;
select is((select jsonb_array_length(r -> 'pessoas') from _r), 4, 'aparecem o administrador que atende e os 3 profissionais ativos');
select is((select array_agg(p ->> 'user_id' order by ord) from _r, jsonb_array_elements(r -> 'pessoas') with ordinality as t(p, ord)),
  array['b6a10000-0000-4000-8000-0000000000a1', 'b6a10000-0000-4000-8000-0000000000b1', 'b6a10000-0000-4000-8000-0000000000b2', 'b6a10000-0000-4000-8000-0000000000b3'],
  'o administrador vem primeiro e os profissionais, do mais antigo para o mais novo; convidado, removido, recepção e gente de outra clínica ficam de fora');
select is((select r -> 'periodo' ->> 'inicio' from _r), (public._pgtap_hoje() - 20)::text, 'o período volta como foi pedido');
select is((select r ->> 'hoje' from _r), public._pgtap_hoje()::text, 'e o "hoje" de Brasília');
select is((select r -> 'pessoas' -> 0 ->> 'nome' from _r), 'Admin Um', 'o nome vem do perfil');
select is((select r -> 'pessoas' -> 1 ->> 'perfil' from _r), 'fisioterapeuta', 'e a profissão do vínculo');

-- ═══ 4) Agenda: A1 (tudo dele, até o que veio antes da clínica) ═══
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000a1', 'feitas'), 4::numeric, 'A1: 4 consultas feitas no período (a de há 400 dias fica de fora)');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000a1', 'faltas'), 1::numeric, 'A1: 1 falta');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000a1', 'canceladas'), 1::numeric, 'A1: 1 cancelada');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000a1', 'a_fazer'), 1::numeric, 'A1: 1 consulta ainda por vir');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000a1', 'sem_baixa'), 1::numeric, 'A1: 1 consulta de um dia anterior que continua "confirmada" (a de hoje, já passada, ainda pode ser baixada e não conta)');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000a1', 'avaliacoes'), 2::numeric, 'A1: 2 avaliações (primeira consulta e reavaliação)');

-- B1
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000b1', 'feitas'), 5::numeric, 'B1: 5 consultas feitas');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000b1', 'faltas'), 1::numeric, 'B1: 1 falta');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000b1', 'a_fazer'), 2::numeric, 'B1: 2 consultas por vir');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000b1', 'avaliacoes'), 0::numeric, 'B1: nenhuma avaliação marcada como tal');
-- B2 entrou há 10 dias: o atendimento de há 15 dias não é da clínica
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000b2', 'feitas'), 2::numeric, 'B2: só as 2 consultas de depois que entrou na clínica');
-- B3 acabou de entrar
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000b3', 'feitas'), 0::numeric, 'B3: ainda sem consultas');
select is((select (public._pgtap_pessoa(r, 'b6a10000-0000-4000-8000-0000000000b3') ->> 'entrou_ha_dias')::int from _r), 0, 'B3 entrou hoje');
select is((select (public._pgtap_pessoa(r, 'b6a10000-0000-4000-8000-0000000000b2') ->> 'entrou_ha_dias')::int from _r), 10, 'B2 entrou há 10 dias');
select ok((select public._pgtap_pessoa(r, 'b6a10000-0000-4000-8000-0000000000a1') -> 'entrou_ha_dias' = 'null'::jsonb from _r), 'o administrador não "entrou" na clínica');
select is((select jsonb_agg(p ->> 'user_id') from _r, jsonb_array_elements(r -> 'pessoas') p where (p ->> 'feitas')::int > 0 and p ->> 'user_id' in ('b6a10000-0000-4000-8000-0000000000c1', 'b6a10000-0000-4000-8000-0000000000e1')),
  null, 'o profissional de outra clínica e quem atende sozinho não aparecem');

-- ═══ 5) Pontas do período: meia-noite de Brasília ═══
select is((public._pgtap_resumo(-8, -7) -> 'pessoas' -> 1 ->> 'feitas')::int, 2, 'só dois dias (hoje-8 e hoje-7): as consultas dos dias 8 e 7');
select is((public._pgtap_resumo(-6, -6) -> 'pessoas' -> 1 ->> 'feitas')::int, 1, 'um dia só (hoje-6): a das 00:00 entra');
select is((public._pgtap_resumo(-9, -9) -> 'pessoas' -> 1 ->> 'feitas')::int, 1, 'hoje-9: a das 23:59 entra e a falta do dia aparece à parte');
select is((public._pgtap_resumo(-9, -9) -> 'pessoas' -> 1 ->> 'faltas')::int, 1, 'e a falta de hoje-9 entra na conta desse dia');
select is((public._pgtap_resumo(-10, -10) -> 'pessoas' -> 1 ->> 'feitas')::int, 0, 'o dia antes do período não leva a das 23:59 do dia seguinte');

-- ═══ 6) O administrador carrega a história anterior à clínica ═══
select is((public._pgtap_resumo(-405, -399) -> 'pessoas' -> 0 ->> 'feitas')::int, 1, 'o administrador tem a consulta de há 400 dias');
select is((public._pgtap_resumo(-405, -399) -> 'pessoas' -> 0 ->> 'vendas_valor')::numeric, 999::numeric, 'e a venda de há 400 dias');
select is((public._pgtap_resumo(-405, -399) -> 'pessoas' -> 1 ->> 'feitas')::int, 0, 'quem entrou depois não tem nada de há 400 dias');

-- ═══ 7) Clientes ═══
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000a1', 'clientes_ativos'), 3::numeric, 'A1: 3 clientes em acompanhamento (o inativo e o encerrado ficam de fora; o sem carimbo é dele e entra)');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000a1', 'clientes_novos'), 1::numeric, 'A1: 1 cadastrado no período (o arquivado, também recente, não conta como novo)');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000a1', 'clientes_com_termo'), 1::numeric, 'A1: 1 com o termo atual');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000b1', 'clientes_ativos'), 3::numeric, 'B1: 3 clientes');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000b1', 'clientes_novos'), 1::numeric, 'B1: 1 novo');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000b1', 'clientes_com_termo'), 1::numeric, 'B1: 1 com o termo');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000b2', 'clientes_ativos'), 2::numeric, 'B2: 2 clientes da clínica (o de fora da clínica não conta)');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000b2', 'clientes_novos'), 1::numeric, 'B2: 1 novo (o de há 15 dias é de antes de ele entrar)');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000b3', 'clientes_ativos'), 0::numeric, 'B3: nenhum cliente ainda');

-- ═══ 8) Dinheiro ═══
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000a1', 'vendas_valor'), 300::numeric, 'A1: vendas confirmadas = 300');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000a1', 'vendas_qtd'), 1::numeric, 'A1: 1 venda confirmada');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000a1', 'sessoes_valor'), 60::numeric, 'A1: sessão paga na hora = 60');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000a1', 'a_receber'), 100::numeric, 'A1: 100 a receber');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000a1', 'pendentes_qtd'), 1::numeric, 'A1: 1 venda pendente');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000a1', 'vendas_canceladas'), 1::numeric, 'A1: 1 venda cancelada, que não entra em valor nenhum');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000b1', 'vendas_valor'), 350::numeric, 'B1: 150 + 200 de vendas (a de há 40 dias fica de fora)');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000b1', 'sessoes_valor'), 80::numeric, 'B1: 80 de sessão paga na hora (a de convênio e a a receber não contam)');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000b1', 'sessoes_qtd'), 1::numeric, 'B1: 1 sessão paga na hora');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000b2', 'vendas_valor'), 120::numeric, 'B2: 120 (a venda de antes de entrar não conta)');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000b2', 'sessoes_valor'), 0::numeric, 'B2: a sessão paga de antes de entrar não conta');
select is(public._pgtap_n((select r from _r), 'b6a10000-0000-4000-8000-0000000000b3', 'vendas_valor'), 0::numeric, 'B3: nada recebido ainda');

-- Recepção: o que ela registrou; os valores já estão no recebido dos profissionais
select is(jsonb_array_length((select r -> 'recepcao' from _r)), 1, 'uma pessoa na recepção');
select is((public._pgtap_recep((select r from _r), 'b6a10000-0000-4000-8000-0000000000d1') ->> 'vendas_qtd')::int, 2, 'a recepção registrou 2 vendas');
select is((public._pgtap_recep((select r from _r), 'b6a10000-0000-4000-8000-0000000000d1') ->> 'vendas_valor')::numeric, 350::numeric, 'de 350 no total');
select is((public._pgtap_recep((select r from _r), 'b6a10000-0000-4000-8000-0000000000d1') ->> 'cobrancas_qtd')::int, 1, 'e 1 cobrança de sessão');
select is((public._pgtap_recep((select r from _r), 'b6a10000-0000-4000-8000-0000000000d1') ->> 'cobrancas_valor')::numeric, 80::numeric, 'de 80');
select is((public._pgtap_recep((select r from _r), 'b6a10000-0000-4000-8000-0000000000d1') ->> 'nome'), 'Recepcao Um', 'com o nome dela');

-- ═══ 9) Horários e próximos 7 dias ═══
select is((select (public._pgtap_pessoa(r, 'b6a10000-0000-4000-8000-0000000000b1') -> 'proximos7' ->> 'marcadas')::int from _r), 2, 'B1: 2 marcadas nos próximos 7 dias');
select ok((select (public._pgtap_pessoa(r, 'b6a10000-0000-4000-8000-0000000000b1') -> 'proximos7' ->> 'livres')::int from _r) > 0, 'B1: tem horário livre nos próximos 7 dias');
select is((select (public._pgtap_pessoa(r, 'b6a10000-0000-4000-8000-0000000000b1') -> 'proximos7' ->> 'livres')::int from _r),
  (select count(*)::int from public.clinica_horarios_do_profissional('b6a10000-0000-4000-8000-0000000000b1', public._pgtap_hoje(), public._pgtap_hoje() + 6)),
  'e a conta é a mesma da agenda da clínica');
select is((select (public._pgtap_pessoa(r, 'b6a10000-0000-4000-8000-0000000000a1') -> 'proximos7' ->> 'marcadas')::int from _r), 1, 'A1: 1 marcada');
select is((select (public._pgtap_pessoa(r, 'b6a10000-0000-4000-8000-0000000000a1') -> 'proximos7' ->> 'livres')::int from _r), 0, 'A1: sem horário livre (a agenda não tem dia ligado)');
select is((select (public._pgtap_pessoa(r, 'b6a10000-0000-4000-8000-0000000000b2') -> 'proximos7' ->> 'livres')::int from _r), 0, 'B2: sem agenda, sem horário livre');
select ok((select public._pgtap_pessoa(r, 'b6a10000-0000-4000-8000-0000000000b1') ->> 'tem_horarios' = 'true' from _r), 'B1: horários de atendimento configurados (todos os dias)');
select ok((select public._pgtap_pessoa(r, 'b6a10000-0000-4000-8000-0000000000b3') ->> 'tem_horarios' = 'true' from _r), 'B3: horários configurados no formato de lista (só quarta)');
select ok((select public._pgtap_pessoa(r, 'b6a10000-0000-4000-8000-0000000000a1') ->> 'tem_horarios' = 'false' from _r), 'A1: a agenda existe mas sem nenhum dia ligado: não conta');
select ok((select public._pgtap_pessoa(r, 'b6a10000-0000-4000-8000-0000000000b2') ->> 'tem_horarios' = 'false' from _r), 'B2: sem agenda');
select ok((select public._pgtap_resumo(-20, 10) -> 'pessoas' -> 1 -> 'proximos7' = 'null'::jsonb), 'sem pedir os próximos 7 dias, eles não são calculados');

-- Registro profissional
select ok((select public._pgtap_pessoa(r, 'b6a10000-0000-4000-8000-0000000000b1') ->> 'registro_preenchido' = 'true' and public._pgtap_pessoa(r, 'b6a10000-0000-4000-8000-0000000000b1') ->> 'verificado' = 'true' from _r),
  'B1: registro preenchido e verificado');
select ok((select public._pgtap_pessoa(r, 'b6a10000-0000-4000-8000-0000000000b3') ->> 'registro_preenchido' = 'true' and public._pgtap_pessoa(r, 'b6a10000-0000-4000-8000-0000000000b3') ->> 'verificado' = 'false' from _r),
  'B3: registro preenchido e ainda sem verificação');
select ok((select public._pgtap_pessoa(r, 'b6a10000-0000-4000-8000-0000000000b2') ->> 'registro_preenchido' = 'false' from _r), 'B2: sem registro preenchido');

-- ═══ 10) Ficha ═══
create temp table _f as select public._pgtap_ficha('b6a10000-0000-4000-8000-0000000000b1', -20, 10) as f;
select is((select f -> 'pessoa' ->> 'nome' from _f), 'Prof Um', 'ficha do B1: nome');
select is((select (f -> 'agenda' ->> 'feitas')::int from _f), 5, 'ficha do B1: 5 feitas (as mesmas do cartão)');
select is(jsonb_array_length((select f -> 'agenda' -> 'por_semana' from _f)), 5, 'um período de 31 dias tem 5 semanas');
select is((select f -> 'agenda' -> 'por_semana' -> 0 ->> 'inicio' from _f), (public._pgtap_hoje() - 20)::text, 'a primeira semana começa no primeiro dia');
select is((select f -> 'agenda' -> 'por_semana' -> 4 ->> 'fim' from _f), (public._pgtap_hoje() + 10)::text, 'e a última termina no último dia (a semana curta não passa do período)');
select is((select sum((s ->> 'feitas')::int)::int from _f, jsonb_array_elements(f -> 'agenda' -> 'por_semana') s), 5, 'a soma das semanas é o total de feitas');
select is((select (f -> 'clientes' ->> 'sumidos')::int from _f), 1, 'ficha do B1: 1 cliente que sumiu');
select is((select (f -> 'registros' ->> 'exames')::int from _f), 1, 'ficha do B1: 1 exame no período (o de há 40 dias não)');
select is((select (f -> 'registros' ->> 'evolucoes')::int from _f), 1, 'ficha do B1: 1 evolução escrita no período (a antiga e a de outro tipo não)');
select is((select (f -> 'registros' ->> 'avaliacoes')::int from _f), 0, 'ficha do B1: nenhuma avaliação');
select is((select (f -> 'dinheiro' ->> 'recebido_clinica')::numeric from _f), 910::numeric, 'a clínica toda recebeu 910 (360 + 430 + 120; o que é de outra clínica não entra)');
select is((select (f -> 'agenda' -> 'proximos7' ->> 'marcadas')::int from _f), 2, 'ficha: 2 marcadas nos próximos 7 dias');
select ok((select f -> 'combinado' = 'null'::jsonb from _f), 'sem combinado de pagamento definido');
create temp table _fb2 as select public._pgtap_ficha('b6a10000-0000-4000-8000-0000000000b2', -20, 10) as f;
select is((select (f -> 'registros' ->> 'exames')::int from _fb2), 1, 'ficha do B2: só o exame de depois de entrar');
select is((select (f -> 'clientes' ->> 'sumidos')::int from _fb2), 0, 'ficha do B2: o cliente de fora da clínica não vira "sumido" da clínica');
select is((public._pgtap_ficha('b6a10000-0000-4000-8000-0000000000a1', -20, 10) -> 'pessoa' ->> 'papel'), 'dono', 'a ficha do administrador abre');
select ok((public._pgtap_ficha('b6a10000-0000-4000-8000-0000000000a1', -20, 10) -> 'combinado' = 'null'::jsonb), 'e o administrador não tem combinado');
select throws_ok($$ select public._pgtap_ficha('b6a10000-0000-4000-8000-0000000000d1', -20, 10) $$, '22023', 'pessoa_invalida', 'a recepção não tem ficha');
select throws_ok($$ select public._pgtap_ficha('b6a10000-0000-4000-8000-0000000000c1', -20, 10) $$, '22023', 'pessoa_invalida', 'profissional de outra clínica não tem ficha aqui');
select throws_ok($$ select public._pgtap_ficha('b6a10000-0000-4000-8000-0000000000b4', -20, 10) $$, '22023', 'pessoa_invalida', 'quem só foi convidado não tem ficha');
select throws_ok($$ select public._pgtap_ficha(null, -20, 10) $$, '22023', 'pessoa_invalida', 'sem escolher a pessoa, recusa');

-- O combinado aparece na ficha e no cartão
select lives_ok($$ select public.clinica_definir_combinado('b6a10000-0000-4000-8000-0000000000b1', 'porcentagem', 70) $$, 'o administrador define 70% para o B1');
select is((public._pgtap_ficha('b6a10000-0000-4000-8000-0000000000b1', -20, 10) -> 'combinado' ->> 'percentual_profissional')::numeric, 70.00, 'a ficha mostra o combinado');
select is((public._pgtap_resumo(-20, 10) -> 'pessoas' -> 1 -> 'combinado' ->> 'modelo'), 'porcentagem', 'e o cartão também');
select ok((public._pgtap_resumo(-20, 10) -> 'pessoas' -> 0 -> 'combinado' = 'null'::jsonb), 'o administrador não tem combinado no cartão');

-- ═══ 11) A outra clínica só vê a própria equipe ═══
select public._pgtap_eu('b6a10000-0000-4000-8000-0000000000a2');
select is((select array_agg(p ->> 'user_id' order by ord) from jsonb_array_elements(public._pgtap_resumo(-20, 10) -> 'pessoas') with ordinality as t(p, ord)),
  array['b6a10000-0000-4000-8000-0000000000a2', 'b6a10000-0000-4000-8000-0000000000c1'],
  'a clínica 2 vê só a sua equipe');
select is((select (p ->> 'vendas_valor')::numeric from jsonb_array_elements(public._pgtap_resumo(-20, 10) -> 'pessoas') p where p ->> 'user_id' = 'b6a10000-0000-4000-8000-0000000000c1'), 777::numeric, 'e o que ela vendeu');
select throws_ok($$ select public._pgtap_ficha('b6a10000-0000-4000-8000-0000000000b1', -20, 10) $$, '22023', 'pessoa_invalida', 'a ficha de gente da clínica 1 não abre para o administrador da clínica 2');

-- ═══ 12) Administrador que não atende ═══
select public._pgtap_eu('b6a10000-0000-4000-8000-0000000000a1');
update public.clinicas set dono_atende = false where id = 'b6f10000-0000-4000-8000-000000000001';
select is((select array_agg(p ->> 'user_id' order by ord) from jsonb_array_elements(public._pgtap_resumo(-20, 10) -> 'pessoas') with ordinality as t(p, ord)),
  array['b6a10000-0000-4000-8000-0000000000b1', 'b6a10000-0000-4000-8000-0000000000b2', 'b6a10000-0000-4000-8000-0000000000b3'],
  'se o administrador não atende, ele não entra na lista');
select throws_ok($$ select public._pgtap_ficha('b6a10000-0000-4000-8000-0000000000a1', -20, 10) $$, '22023', 'pessoa_invalida', 'e não tem ficha');

select * from finish();
rollback;
