-- Plano Clínica, etapa 3d: horários livres por profissional/local e marcação do administrador em nome do profissional.
--   Clínica 1: A = administrador (atende), B, C, G, H = profissionais, R = recepção, M = removido, I = convidado.
--   Clínica 2: E = administrador (NÃO atende), F = profissional.   S = solo.
-- Conferimos, com RLS valendo: só o administrador e a Recepção chamam; a grade segue as regras da agenda (dias da semana nos dois formatos,
-- turnos, duração + intervalo, vagas por horário, bloqueio, cancelado, sobreposição de intervalos, passado); os filtros por
-- profissional e por local; a marcação confere profissional, cliente, local, horário (no servidor, com trava por profissional),
-- cliente já ocupado, e avisa o profissional.
begin;
select plan(156);

-- Dias e horas de teste sempre no fuso de São Paulo, relativos a hoje (D1 = amanhã).
create function public._pgtap_dia(n int) returns date language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date + n $$;
create function public._pgtap_ts(n int, hhmm text) returns timestamptz language sql stable as $$
  select (public._pgtap_dia(n)::timestamp + hhmm::time) at time zone 'America/Sao_Paulo' $$;
create function public._pgtap_chave(n int) returns text language sql stable as $$
  select (array['dom','seg','ter','qua','qui','sex','sab'])[extract(dow from public._pgtap_dia(n))::int + 1] $$;
create function public._pgtap_dias_sem(n int) returns jsonb language sql stable as $$
  select jsonb_object_agg(k, k <> (array['dom','seg','ter','qua','qui','sex','sab'])[extract(dow from public._pgtap_dia(n))::int + 1])
    from unnest(array['dom','seg','ter','qua','qui','sex','sab']) k $$;
create function public._pgtap_dias_lista_sem(n int) returns jsonb language sql stable as $$
  select jsonb_agg(k) from unnest(array['dom','seg','ter','qua','qui','sex','sab']) k
   where k <> (array['dom','seg','ter','qua','qui','sex','sab'])[extract(dow from public._pgtap_dia(n))::int + 1] $$;
create function public._pgtap_horas(prof uuid, n int, loc uuid default null) returns text[] language sql stable as $$
  select coalesce(array_agg(to_char(s.inicio at time zone 'America/Sao_Paulo', 'HH24:MI') order by s.inicio), '{}')
    from public.clinica_horarios_livres(prof, loc, public._pgtap_dia(n), public._pgtap_dia(n)) s $$;
create function public._pgtap_vagas(prof uuid, n int, hhmm text) returns int language sql stable as $$
  select s.vagas_restantes from public.clinica_horarios_livres(prof, null, public._pgtap_dia(n), public._pgtap_dia(n)) s
   where s.inicio = public._pgtap_ts(n, hhmm) $$;

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'admin.a@teste.invalid'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'prof.b@teste.invalid'),
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'prof.c@teste.invalid'),
  ('90909090-9090-4090-8090-909090909090', 'prof.g@teste.invalid'),
  ('80808080-8080-4080-8080-808080808080', 'prof.h@teste.invalid'),
  ('70707070-7070-4070-8070-707070707070', 'removido.m@teste.invalid'),
  ('60606060-6060-4060-8060-606060606060', 'convidado.i@teste.invalid'),
  ('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao.r@teste.invalid'),
  ('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'admin.e@teste.invalid'),
  ('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'prof.f@teste.invalid'),
  ('55555555-5555-4555-8555-555555555555', 'solo.s@teste.invalid');

insert into public.profiles (user_id, nome, sobrenome) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Ana', 'Admin'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Beatriz', 'Lima'),
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'Carlos', 'Souza'),
  ('90909090-9090-4090-8090-909090909090', 'Gabriel', 'Sem Agenda')
  on conflict (user_id) do update set nome = excluded.nome, sobrenome = excluded.sobrenome;

insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende) values
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Clínica 1', true, true),
  ('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'Clínica 2', true, false);

-- Cliente pessoal do A, de antes da clínica (sem carimbo): não pode ser marcado pela clínica.
insert into public.pacientes (id, terapeuta_id, nome, sobrenome) values
  ('10000000-0000-4000-8000-0000000000a3', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Pessoal', 'do A');

insert into public.clinica_membros (id, clinica_id, user_id, papel, status) values
  ('e1000000-0000-4000-8000-0000000000a1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'dono', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000b1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'profissional', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000c1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'profissional', 'ativo'),
  ('e1000000-0000-4000-8000-000000000091', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', '90909090-9090-4090-8090-909090909090', 'profissional', 'ativo'),
  ('e1000000-0000-4000-8000-000000000071', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', '70707070-7070-4070-8070-707070707070', 'profissional', 'removido'),
  ('e1000000-0000-4000-8000-000000000061', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', '60606060-6060-4060-8060-606060606060', 'profissional', 'convidado'),
  ('e1000000-0000-4000-8000-0000000000d1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao', 'ativo'),
  ('e2000000-0000-4000-8000-0000000000e1', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'dono', 'ativo'),
  ('e2000000-0000-4000-8000-0000000000f1', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'profissional', 'ativo');

-- Locais da clínica 1: Centro e Zona Sul ativos, Antigo desativado. A clínica 2 só tem um local desativado (= sem local para escolher).
insert into public.clinica_locais (id, clinica_id, nome, ativo) values
  ('11111111-1111-4111-8111-111111111111', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'Centro', true),
  ('22222222-2222-4222-8222-222222222222', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'Zona Sul', true),
  ('33333333-3333-4333-8333-333333333333', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'Antigo', false),
  ('99999999-9999-4999-8999-999999999999', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'Outro', false);
-- B atende só no Centro; C no Centro e na Zona Sul; o A (administrador) não foi ligado a nenhum (vale qualquer local ativo).
insert into public.clinica_membro_locais (membro_id, local_id, clinica_id) values
  ('e1000000-0000-4000-8000-0000000000b1', '11111111-1111-4111-8111-111111111111', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'),
  ('e1000000-0000-4000-8000-0000000000c1', '11111111-1111-4111-8111-111111111111', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'),
  ('e1000000-0000-4000-8000-0000000000c1', '22222222-2222-4222-8222-222222222222', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1');

-- Agendas. B: 08–12, 60 min, sem intervalo, 1 vaga, dias em objeto (sem o dia D2). C: dois turnos por dia, 45 min + 15 de intervalo,
-- 2 vagas por horário, dias em LISTA (sem o dia D6); no dia D7 os turnos são outros (10:30–12:15 e 22:30–23:15). A: 09–10, 30 min (com lista de turnos vazia no D1: vale o horário corrido). G não configurou. R (recepção), E (administrador que não atende), M e I têm agenda mas não atendem.
-- F (clínica 2): 08–10, 60 min.
insert into public.config_agenda (terapeuta_id, horario_inicio, horario_fim, duracao_padrao, intervalo_entre_sessoes, vagas_por_horario, dias_semana, turnos) values
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '08:00', '12:00', 60, 0, 1, public._pgtap_dias_sem(2), '{}'),
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '08:00', '18:00', 45, 15, 2, public._pgtap_dias_lista_sem(6),
     (select jsonb_object_agg(k, case when k = public._pgtap_chave(7)
               then '[{"inicio":"10:30","fim":"12:15"},{"inicio":"22:30","fim":"23:15"}]'::jsonb
               else '[{"inicio":"08:00","fim":"10:00"},{"inicio":"14:00","fim":"16:00"}]'::jsonb end)
        from unnest(array['dom','seg','ter','qua','qui','sex','sab']) k)),
  ('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', '08:00', '12:00', 60, 0, 1, '{"seg":true,"ter":true,"qua":true,"qui":true,"sex":true,"sab":true,"dom":true}', '{}'),
  ('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', '08:00', '12:00', 60, 0, 1, '{"seg":true,"ter":true,"qua":true,"qui":true,"sex":true,"sab":true,"dom":true}', '{}'),
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '09:00', '10:00', 30, 0, 1, '{"seg":true,"ter":true,"qua":true,"qui":true,"sex":true,"sab":true,"dom":true}', jsonb_build_object(public._pgtap_chave(1), '[]'::jsonb)),
  ('70707070-7070-4070-8070-707070707070', '08:00', '12:00', 60, 0, 1, '{"seg":true,"ter":true,"qua":true,"qui":true,"sex":true,"sab":true,"dom":true}', '{}'),
  ('60606060-6060-4060-8060-606060606060', '08:00', '12:00', 60, 0, 1, '{"seg":true,"ter":true,"qua":true,"qui":true,"sex":true,"sab":true,"dom":true}', '{}'),
  ('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', '08:00', '10:00', 60, 0, 1, '{"seg":true,"ter":true,"qua":true,"qui":true,"sex":true,"sab":true,"dom":true}', '{}');

insert into public.pacientes (id, terapeuta_id, nome, sobrenome, ativo, lgpd_versao) values
  ('10000000-0000-4000-8000-0000000000b1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Xavier', 'Teste', true, '1.1'),
  ('10000000-0000-4000-8000-0000000000b2', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Quiteria', 'Teste', true, '1.1'),
  ('10000000-0000-4000-8000-0000000000c1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'Yara', 'Teste', true, '1.1'),
  ('10000000-0000-4000-8000-0000000000a1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Zeca', 'Teste', true, '1.1'),
  ('10000000-0000-4000-8000-0000000000f1', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'Fabio', 'Teste', true, '1.1'),
  ('10000000-0000-4000-8000-000000000051', '55555555-5555-4555-8555-555555555555', 'Cliente', 'do S', true, '1.1');

-- Consultas que ocupam a agenda (inseridas já, em dias separados, para cada regra aparecer sozinha).
insert into public.agendamentos (terapeuta_id, paciente_id, titulo, data_inicio, data_fim, status) values
  -- B: D1 09:00–10:00 confirmada; D3 10:30–11:15 (pega dois horários); D4 08:00 cancelada; D5 dia inteiro bloqueado; D6 08:00 faltou; D7 09:00 pendente.
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b2', 'Quiteria D1', public._pgtap_ts(1, '09:00'), public._pgtap_ts(1, '10:00'), 'confirmado'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b2', 'Quiteria D3', public._pgtap_ts(3, '10:30'), public._pgtap_ts(3, '11:15'), 'confirmado'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b2', 'Quiteria D4 cancelada', public._pgtap_ts(4, '08:00'), public._pgtap_ts(4, '09:00'), 'cancelado'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', null, 'Folga', public._pgtap_ts(5, '08:00'), public._pgtap_ts(5, '12:00'), 'bloqueado'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b2', 'Quiteria D6 faltou', public._pgtap_ts(6, '08:00'), public._pgtap_ts(6, '09:00'), 'faltou'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b2', 'Quiteria D7 pendente', public._pgtap_ts(7, '09:00'), public._pgtap_ts(7, '10:00'), 'pendente'),
  -- B: cancelada da Yara em D1 15:00 (não pode atrapalhar a Yara).
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000c1', 'Yara cancelada', public._pgtap_ts(1, '15:00'), public._pgtap_ts(1, '16:00'), 'cancelado'),
  -- C (2 vagas): D1 uma consulta às 08:00; D2 duas às 08:00 (lotado); D3 bloqueio às 14:00; D4 consulta 08:15–09:00 (o horário das 09:00 continua livre).
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000c1', 'Yara D1', public._pgtap_ts(1, '08:00'), public._pgtap_ts(1, '08:45'), 'confirmado'),
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000c1', 'Yara D2 a', public._pgtap_ts(2, '08:00'), public._pgtap_ts(2, '08:45'), 'confirmado'),
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000b2', 'Quiteria D2 b', public._pgtap_ts(2, '08:00'), public._pgtap_ts(2, '08:45'), 'confirmado'),
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', null, 'Reunião', public._pgtap_ts(3, '14:00'), public._pgtap_ts(3, '14:45'), 'bloqueado'),
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000c1', 'Yara D4', public._pgtap_ts(4, '08:15'), public._pgtap_ts(4, '09:00'), 'confirmado'),
  -- G (sem agenda configurada): a Quiteria já está ocupada em D4 07:30–08:15 (começa ANTES do horário que vamos tentar).
  ('90909090-9090-4090-8090-909090909090', '10000000-0000-4000-8000-0000000000b2', 'Quiteria com o G', public._pgtap_ts(4, '07:30'), public._pgtap_ts(4, '08:15'), 'confirmado');

-- ── Permissões ──
select ok(not has_function_privilege('anon', 'public.clinica_horarios_livres(uuid, uuid, date, date, int)', 'execute'), 'visitante sem login não executa os horários livres');
select ok(has_function_privilege('authenticated', 'public.clinica_horarios_livres(uuid, uuid, date, date, int)', 'execute'), 'quem está logado pode chamar (a função confere se é o administrador)');
select ok(not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where p.oid = 'public.clinica_horarios_livres(uuid, uuid, date, date, int)'::regprocedure and a.grantee = 0), 'PUBLIC não tem EXECUTE nos horários livres');
select ok(not has_function_privilege('anon', 'public.clinica_agendar_para(uuid, uuid, timestamptz, uuid, text, text)', 'execute'), 'visitante sem login não executa a marcação');
select ok(has_function_privilege('authenticated', 'public.clinica_agendar_para(uuid, uuid, timestamptz, uuid, text, text)', 'execute'), 'quem está logado pode chamar a marcação (a função confere se é o administrador)');
select ok(not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where p.oid = 'public.clinica_agendar_para(uuid, uuid, timestamptz, uuid, text, text)'::regprocedure and a.grantee = 0), 'PUBLIC não tem EXECUTE na marcação');
select ok(not has_function_privilege('authenticated', 'public.clinica_horarios_do_profissional(uuid, date, date)', 'execute')
      and not has_function_privilege('anon', 'public.clinica_horarios_do_profissional(uuid, date, date)', 'execute'), 'a grade de um profissional é só de uso interno (ninguém de fora lê a agenda de qualquer um por ela)');
select ok(not has_function_privilege('authenticated', 'public.clinica_locais_do_membro(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.clinica_locais_do_membro(uuid)', 'execute'), 'a lista de locais do membro também é interna');
select ok(not (select proargnames && array['paciente_id', 'cliente_id', 'titulo', 'nome', 'telefone', 'observacoes'] from pg_proc where proname = 'clinica_horarios_livres' and pronamespace = 'public'::regnamespace), 'os horários livres não levam nenhum dado de cliente');

-- ── Quem NÃO pode ──
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$ select * from public.clinica_horarios_livres() $$, '42501', null, 'visitante sem login é barrado nos horários livres');
select throws_ok($$ select public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', now() + interval '1 day') $$, '42501', null, 'visitante sem login é barrado na marcação');
reset role;
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select * from public.clinica_horarios_livres() $$, '42501', 'so_administrador_ou_recepcao', 'sessão sem identificação é barrada nos horários livres');
select throws_ok($$ select public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', now() + interval '1 day') $$, '42501', 'nao_autenticado', 'sessão sem identificação é barrada na marcação');
reset role;
select set_config('request.jwt.claims', '{"sub":"b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select * from public.clinica_horarios_livres() $$, '42501', 'so_administrador_ou_recepcao', 'profissional não lista horários por aqui');
select throws_ok($$ select public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '08:00')) $$, '42501', 'so_administrador_ou_recepcao', 'profissional não marca por aqui nem na própria agenda');
reset role;
select set_config('request.jwt.claims', '{"sub":"55555555-5555-4555-8555-555555555555","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select * from public.clinica_horarios_livres() $$, '42501', 'so_administrador_ou_recepcao', 'quem atende sozinho não é administrador de clínica (lista)');
select throws_ok($$ select public.clinica_agendar_para('55555555-5555-4555-8555-555555555555', '10000000-0000-4000-8000-000000000051', public._pgtap_ts(1, '08:00')) $$, '42501', 'so_administrador_ou_recepcao', 'quem atende sozinho não é administrador de clínica (marcação)');
reset role;

-- ── A Recepção também lista e marca (decisão do Rafael de 13/12) ──
select set_config('request.jwt.claims', '{"sub":"d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0","role":"authenticated"}', true);
set local role authenticated;
select is(public._pgtap_horas('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 4), array['08:00', '09:00', '10:00', '11:00'], 'a Recepção vê os horários livres do B');
select ok(public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b2', public._pgtap_ts(4, '11:00')) is not null, 'a Recepção marca a Quiteria com o B às 11:00');
select is(public._pgtap_horas('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 4), array['08:00', '09:00', '10:00'], 'e o horário some da lista');
select throws_ok($$ select public.clinica_agendar_para('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', '10000000-0000-4000-8000-0000000000f1', public._pgtap_ts(1, '08:00')) $$, 'P0001', 'profissional_invalido', 'a Recepção não marca para profissional de outra clínica');
select throws_ok($$ select public.clinica_agendar_para('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '08:00')) $$, 'P0001', 'profissional_invalido', 'nem para ela mesma (a Recepção não atende)');
select throws_ok($$ select * from public.clinica_horarios_livres('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0') $$, 'P0001', 'profissional_invalido', 'nem lista os horários de outra clínica');
reset role;

-- ── O administrador lista ──
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;

-- Grade do B (08–12, 60 min): cada regra num dia.
select is(public._pgtap_horas('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 4), array['08:00', '09:00', '10:00'], 'B: a grade tem 4 horários (um deles já marcado pela Recepção), e consulta cancelada libera o horário');
select is(public._pgtap_horas('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 1), array['08:00', '10:00', '11:00'], 'B: consulta confirmada às 09:00 tira só o horário das 09:00 (o das 10:00 começa quando ela termina)');
select is(public._pgtap_horas('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 3), array['08:00', '09:00'], 'B: consulta 10:30–11:15 tira os dois horários que ela atravessa (10:00 e 11:00), não só o que começa nela');
select is(public._pgtap_horas('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 2), '{}'::text[], 'B: dia da semana desligado (dias em objeto) não tem horário');
select is(public._pgtap_horas('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 5), '{}'::text[], 'B: bloqueio de 08 às 12 fecha o dia');
select is(public._pgtap_horas('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 6), array['09:00', '10:00', '11:00'], 'B: quem faltou também ocupa o horário (só o das 08:00)');
select is(public._pgtap_horas('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 7), array['08:00', '10:00', '11:00'], 'B: consulta pendente também ocupa o horário');
select is(public._pgtap_vagas('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 4, '08:00'), 1, 'B tem 1 vaga por horário');

-- Grade do C (dois turnos, 45 + 15 de intervalo, 2 vagas, dias em lista).
select is(public._pgtap_horas('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 5), array['08:00', '09:00', '14:00', '15:00'], 'C: dois turnos por dia, de 60 em 60 (45 + 15 de intervalo), sem horário que estoure o fim do turno');
select is(public._pgtap_horas('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 6), '{}'::text[], 'C: dia fora da lista de dias não tem horário');
select is(public._pgtap_horas('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 7), array['10:30', '11:30', '22:30'], 'C: os turnos de um dia valem só nesse dia (com minutos, e um turno à noite)');
select is(public._pgtap_vagas('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 5, '08:00'), 2, 'C tem 2 vagas por horário');
select is(public._pgtap_horas('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 1), array['08:00', '09:00', '14:00', '15:00'], 'C: com uma consulta às 08:00 ainda sobra vaga');
select is(public._pgtap_vagas('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 1, '08:00'), 1, 'C: e a vaga que sobra é 1');
select is(public._pgtap_horas('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 2), array['09:00', '14:00', '15:00'], 'C: duas consultas às 08:00 lotam o horário');
select is(public._pgtap_horas('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 3), array['08:00', '09:00', '15:00'], 'C: um bloqueio fecha o horário inteiro mesmo sobrando vaga');
select is(public._pgtap_vagas('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 4, '08:00'), 1, 'C: consulta 08:15–09:00 ocupa uma vaga do horário das 08:00');
select is(public._pgtap_vagas('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 4, '09:00'), 2, 'C: e não encosta no horário das 09:00 (ela termina às 09:00)');

-- O administrador que atende, e quem não aparece.
select is(public._pgtap_horas('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 1), array['09:00', '09:30'], 'o administrador que atende tem a própria grade (09–10, 30 min)');
select is(public._pgtap_horas('90909090-9090-4090-8090-909090909090', 1), '{}'::text[], 'profissional que não configurou a agenda não tem horários');
select throws_ok($$ select * from public.clinica_horarios_livres('70707070-7070-4070-8070-707070707070') $$, 'P0001', 'profissional_invalido', 'membro removido não é profissional da clínica');
select throws_ok($$ select * from public.clinica_horarios_livres('60606060-6060-4060-8060-606060606060') $$, 'P0001', 'profissional_invalido', 'membro só convidado também não');
select throws_ok($$ select * from public.clinica_horarios_livres('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0') $$, 'P0001', 'profissional_invalido', 'recepção não atende');
select throws_ok($$ select * from public.clinica_horarios_livres('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0') $$, 'P0001', 'profissional_invalido', 'profissional de outra clínica não é consultado');
select throws_ok($$ select * from public.clinica_horarios_livres('55555555-5555-4555-8555-555555555555') $$, 'P0001', 'profissional_invalido', 'nem quem atende sozinho');
select is((select count(*)::int from public.clinica_horarios_livres(null, null, public._pgtap_dia(1), public._pgtap_dia(1)) where profissional_id in (
  '70707070-7070-4070-8070-707070707070', '60606060-6060-4060-8060-606060606060', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', '90909090-9090-4090-8090-909090909090')), 0, 'sem filtro, a lista não traz removido, convidado, gente de outra clínica nem quem não configurou a agenda');
select is((select array_agg(distinct profissional_id order by profissional_id) from public.clinica_horarios_livres(null, null, public._pgtap_dia(1), public._pgtap_dia(1))),
  array['a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0']::uuid[], 'sem filtro entram o administrador (que atende), o B e o C');
select is((select profissional_nome from public.clinica_horarios_livres('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', null, public._pgtap_dia(4), public._pgtap_dia(4)) limit 1), 'Beatriz Lima', 'cada horário vem com o nome do profissional');
select is((select array_agg(profissional_id) from (select profissional_id from public.clinica_horarios_livres(null, null, public._pgtap_dia(4), public._pgtap_dia(4)) offset 0 limit 2) t),
  array['b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0']::uuid[], 'a lista vem em ordem de horário e, no mesmo horário, de nome (Beatriz antes de Carlos)');
select ok((select array_agg(inicio) = array_agg(inicio order by inicio) from public.clinica_horarios_livres(null, null, public._pgtap_dia(1), public._pgtap_dia(7))), 'a lista vem em ordem de horário');

-- Período e limites.
select throws_ok($$ select * from public.clinica_horarios_livres(null, null, public._pgtap_dia(3), public._pgtap_dia(2)) $$, 'P0001', 'periodo_invalido', 'o fim não pode vir antes do começo');
select throws_ok($$ select * from public.clinica_horarios_livres(null, null, public._pgtap_dia(1), public._pgtap_dia(33)) $$, 'P0001', 'periodo_invalido', 'o período não passa de 32 dias');
select ok((select count(*) from public.clinica_horarios_livres('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', null, public._pgtap_dia(1), public._pgtap_dia(32))) > 0, 'e 32 dias (hoje + 31) ainda passa');
select ok((select count(*) from public.clinica_horarios_livres('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1')) > 0
      and (select min(inicio) from public.clinica_horarios_livres('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1')) > now(), 'sem datas vale hoje em diante, e nunca traz horário que já passou');
select ok((select max(inicio) from public.clinica_horarios_livres('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1')) < public._pgtap_ts(7, '00:00')
      and (select max(inicio) from public.clinica_horarios_livres('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1')) > public._pgtap_ts(6, '00:00'), 'sem data final vale 7 dias a partir do começo (até o D6 inclusive)');
select ok(not exists (select 1 from public.clinica_horarios_livres(null, null, public._pgtap_dia(-1), public._pgtap_dia(1)) where inicio <= now())
      and exists (select 1 from public.clinica_horarios_livres(null, null, public._pgtap_dia(-1), public._pgtap_dia(1))), 'pedindo desde ontem, só voltam horários futuros');
select is((select count(*)::int from public.clinica_horarios_livres(null, null, public._pgtap_dia(1), public._pgtap_dia(7), 3)), 3, 'o limite de linhas é respeitado');
select is((select count(*)::int from public.clinica_horarios_livres(null, null, public._pgtap_dia(1), public._pgtap_dia(7), 0)), 1, 'limite zero vira 1');
select is((select count(*)::int from public.clinica_horarios_livres(null, null, public._pgtap_dia(1), public._pgtap_dia(7), -4)), 1, 'limite negativo vira 1');

-- Local.
select is((select array_agg(distinct profissional_id order by profissional_id) from public.clinica_horarios_livres(null, '22222222-2222-4222-8222-222222222222', public._pgtap_dia(1), public._pgtap_dia(1))),
  array['a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0']::uuid[], 'na Zona Sul atendem o C (ligado) e o administrador (sem ligação vale qualquer local), não o B');
select is((select array_agg(distinct profissional_id order by profissional_id) from public.clinica_horarios_livres(null, '11111111-1111-4111-8111-111111111111', public._pgtap_dia(1), public._pgtap_dia(1))),
  array['a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0']::uuid[], 'no Centro atendem os três');
select is(public._pgtap_horas('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 5, '22222222-2222-4222-8222-222222222222'), array['08:00', '09:00', '14:00', '15:00'], 'com o local certo a grade do C é a mesma');
select is((select locais from public.clinica_horarios_livres('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', null, public._pgtap_dia(4), public._pgtap_dia(4)) limit 1), array['11111111-1111-4111-8111-111111111111']::uuid[], 'cada horário diz em quais locais o profissional atende (o B, só no Centro)');
select is((select cardinality(locais) from public.clinica_horarios_livres('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', null, public._pgtap_dia(5), public._pgtap_dia(5)) limit 1), 2, 'o C atende em dois locais');
select is((select cardinality(locais) from public.clinica_horarios_livres('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', null, public._pgtap_dia(1), public._pgtap_dia(1)) limit 1), 2, 'o administrador sem ligação atende nos dois locais ativos (o desativado não conta)');
select is((select locais from public.clinica_horarios_livres('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '22222222-2222-4222-8222-222222222222', public._pgtap_dia(5), public._pgtap_dia(5)) limit 1), array['22222222-2222-4222-8222-222222222222']::uuid[], 'filtrando por local, a lista traz só ele');
select throws_ok($$ select * from public.clinica_horarios_livres(null, '33333333-3333-4333-8333-333333333333') $$, 'P0001', 'local_invalido', 'local desativado não vale');
select throws_ok($$ select * from public.clinica_horarios_livres(null, '99999999-9999-4999-8999-999999999999') $$, 'P0001', 'local_invalido', 'local de outra clínica não vale');
select throws_ok($$ select * from public.clinica_horarios_livres(null, 'dddddddd-dddd-4ddd-8ddd-dddddddddddd') $$, 'P0001', 'local_invalido', 'local que não existe não vale');
select throws_ok($$ select * from public.clinica_horarios_livres('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '22222222-2222-4222-8222-222222222222') $$, 'P0001', 'profissional_fora_do_local', 'o B não atende na Zona Sul');

-- Teto de linhas (profissional H com horários de 5 em 5 minutos).
reset role;
insert into public.clinica_membros (id, clinica_id, user_id, papel, status) values
  ('e1000000-0000-4000-8000-000000000081', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', '80808080-8080-4080-8080-808080808080', 'profissional', 'ativo');
insert into public.clinica_membro_locais (membro_id, local_id, clinica_id) values
  ('e1000000-0000-4000-8000-000000000081', '33333333-3333-4333-8333-333333333333', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1');
insert into public.config_agenda (terapeuta_id, horario_inicio, horario_fim, duracao_padrao, intervalo_entre_sessoes, vagas_por_horario, dias_semana, turnos) values
  ('80808080-8080-4080-8080-808080808080', '08:00', '18:00', 5, 0, 1, '{"seg":true,"ter":true,"qua":true,"qui":true,"sex":true,"sab":true,"dom":true}', '{}');
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
select is((select cardinality(locais) from public.clinica_horarios_livres('80808080-8080-4080-8080-808080808080', null, public._pgtap_dia(1), public._pgtap_dia(1)) limit 1), 2, 'quem só está ligado a um local desativado atende em qualquer local ativo (mesma regra da tela)');
select is((select count(*)::int from public.clinica_horarios_livres('80808080-8080-4080-8080-808080808080', null, public._pgtap_dia(1), public._pgtap_dia(7), 100000)), 500, 'a lista nunca passa de 500 linhas');
select is((select count(*)::int from public.clinica_horarios_livres('80808080-8080-4080-8080-808080808080', null, public._pgtap_dia(1), public._pgtap_dia(7), null)), 200, 'sem limite vale 200');
select is((select count(*)::int from public.clinica_horarios_livres('80808080-8080-4080-8080-808080808080', null, public._pgtap_dia(1), public._pgtap_dia(7), 150)), 150, 'e um limite intermediário vale');
reset role;

-- ── Marcação ──
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;

select ok(public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '08:00')) is not null, 'o administrador marca a consulta do Xavier com o B às 08:00');
select is((select count(*)::int from public.agendamentos where terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1' and paciente_id = '10000000-0000-4000-8000-0000000000b1'), 1, 'a consulta existe');
select is((select data_inicio from public.agendamentos where terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1' and paciente_id = '10000000-0000-4000-8000-0000000000b1'), public._pgtap_ts(1, '08:00'), 'começa na hora pedida');
select is((select data_fim from public.agendamentos where terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1' and paciente_id = '10000000-0000-4000-8000-0000000000b1'), public._pgtap_ts(1, '09:00'), 'e termina conforme a duração da agenda do B');
select is((select status from public.agendamentos where terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1' and paciente_id = '10000000-0000-4000-8000-0000000000b1'), 'confirmado', 'nasce confirmada');
select is((select tipo_atendimento from public.agendamentos where terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1' and paciente_id = '10000000-0000-4000-8000-0000000000b1'), 'retorno', 'o tipo padrão é retorno');
select is((select titulo from public.agendamentos where terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1' and paciente_id = '10000000-0000-4000-8000-0000000000b1'), 'XAVIER TESTE', 'o título é o nome do cliente');
select is((select local_id from public.agendamentos where terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1' and paciente_id = '10000000-0000-4000-8000-0000000000b1'), '11111111-1111-4111-8111-111111111111'::uuid, 'o B só atende no Centro, então o local entra sozinho');
select is((select clinica_id from public.agendamentos where terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1' and paciente_id = '10000000-0000-4000-8000-0000000000b1'), 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'::uuid, 'a consulta já nasce carimbada com a clínica');
select ok((select observacoes is null from public.agendamentos where terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1' and paciente_id = '10000000-0000-4000-8000-0000000000b1'), 'sem observação fica vazio');
select is(public._pgtap_horas('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 1), array['10:00', '11:00'], 'o horário marcado some da lista de livres');
select ok(exists (select 1 from pg_locks where locktype = 'advisory' and pid = pg_backend_pid()
                    and ((classid::bigint << 32) | objid::bigint) = hashtextextended('clinica_agenda:b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 0)),
  'a marcação trava a agenda do B enquanto confere o horário (duas marcações juntas não passam pelo mesmo horário)');

-- Horário que não existe ou não está livre.
select throws_ok($$ select public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '08:00')) $$, 'P0001', 'horario_indisponivel', 'o mesmo horário não marca duas vezes (B tem 1 vaga)');
select throws_ok($$ select public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '09:00')) $$, 'P0001', 'horario_indisponivel', 'horário ocupado por outra consulta');
select throws_ok($$ select public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '10:30')) $$, 'P0001', 'horario_indisponivel', 'hora que não está na grade da agenda (10:30)');
select throws_ok($$ select public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '12:00')) $$, 'P0001', 'horario_indisponivel', 'depois do fim do expediente');
select throws_ok($$ select public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(2, '08:00')) $$, 'P0001', 'horario_indisponivel', 'dia da semana em que o B não atende');
select throws_ok($$ select public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(5, '08:00')) $$, 'P0001', 'horario_indisponivel', 'dia bloqueado');
select throws_ok($$ select public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(-1, '08:00')) $$, 'P0001', 'horario_indisponivel', 'horário que já passou');
select throws_ok($$ select public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(3, '10:00')) $$, 'P0001', 'horario_indisponivel', 'horário que a consulta de outro horário atravessa (a das 10:30 pega o das 10:00)');
select throws_ok($$ select public.clinica_agendar_para('90909090-9090-4090-8090-909090909090', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '08:00'), '11111111-1111-4111-8111-111111111111') $$, 'P0001', 'horario_indisponivel', 'profissional sem agenda configurada não recebe marcação');
select throws_ok($$ select public.clinica_agendar_para('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(2, '08:00'), '11111111-1111-4111-8111-111111111111') $$, 'P0001', 'horario_indisponivel', 'horário lotado (C com 2 vagas já ocupadas)');
select throws_ok($$ select public.clinica_agendar_para('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(3, '14:00'), '11111111-1111-4111-8111-111111111111') $$, 'P0001', 'horario_indisponivel', 'horário com bloqueio, mesmo sobrando vaga');

-- Cliente já ocupado.
select throws_ok($$ select public.clinica_agendar_para('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '08:00'), '11111111-1111-4111-8111-111111111111') $$, 'P0001', 'cliente_ocupado', 'o Xavier já está com o B às 08:00: não marca com o C no mesmo horário');
select throws_ok($$ select public.clinica_agendar_para('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000b2', public._pgtap_ts(4, '08:00'), '11111111-1111-4111-8111-111111111111') $$, 'P0001', 'cliente_ocupado', 'a Quiteria tem consulta com o G que começa antes e ainda não terminou (07:30–08:15)');
select ok(public.clinica_agendar_para('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '14:00'), '22222222-2222-4222-8222-222222222222') is not null, 'o Xavier marca com o C às 14:00 na Zona Sul (sem conflito)');
select is((select local_id from public.agendamentos where terapeuta_id = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0' and data_inicio = public._pgtap_ts(1, '14:00')), '22222222-2222-4222-8222-222222222222'::uuid, 'com o local escolhido');
select is((select data_fim from public.agendamentos where terapeuta_id = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0' and data_inicio = public._pgtap_ts(1, '14:00')), public._pgtap_ts(1, '14:45'), 'a consulta dura o que a agenda do C diz (45 minutos), não uma hora fixa');
select ok(public.clinica_agendar_para('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000c1', public._pgtap_ts(7, '22:30'), '11111111-1111-4111-8111-111111111111') is not null, 'horário da noite (22:30 de São Paulo já é o dia seguinte em UTC) marca no dia certo');
select ok(public.clinica_agendar_para('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '09:00'), '11111111-1111-4111-8111-111111111111') is not null, 'o Xavier termina com o B às 09:00 e começa com o C às 09:00: consulta que acaba quando a outra começa não é conflito');
select ok(public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b2', public._pgtap_ts(7, '08:00')) is not null, 'a Quiteria tem consulta às 09:00 e marca outra das 08:00 às 09:00: também não é conflito');
select ok(public.clinica_agendar_para('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000c1', public._pgtap_ts(1, '15:00'), '11111111-1111-4111-8111-111111111111') is not null, 'consulta cancelada da Yara no mesmo horário não atrapalha');
select is(public._pgtap_vagas('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 1, '14:00'), 1, 'C com 2 vagas: depois de uma marcação às 14:00 sobra uma');

-- Local.
select throws_ok($$ select public.clinica_agendar_para('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000c1', public._pgtap_ts(5, '08:00')) $$, 'P0001', 'local_obrigatorio', 'o C atende em dois locais: é preciso dizer qual');
select throws_ok($$ select public.clinica_agendar_para('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '10000000-0000-4000-8000-0000000000a1', public._pgtap_ts(1, '09:00')) $$, 'P0001', 'local_obrigatorio', 'o administrador sem ligação tem dois locais ativos: precisa dizer qual');
select throws_ok($$ select public.clinica_agendar_para('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000c1', public._pgtap_ts(5, '08:00'), '33333333-3333-4333-8333-333333333333') $$, 'P0001', 'local_invalido', 'local desativado');
select throws_ok($$ select public.clinica_agendar_para('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000c1', public._pgtap_ts(5, '08:00'), '99999999-9999-4999-8999-999999999999') $$, 'P0001', 'local_invalido', 'local de outra clínica');
select throws_ok($$ select public.clinica_agendar_para('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000c1', public._pgtap_ts(5, '08:00'), 'dddddddd-dddd-4ddd-8ddd-dddddddddddd') $$, 'P0001', 'local_invalido', 'local que não existe');
select throws_ok($$ select public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000c1', public._pgtap_ts(4, '08:00'), '22222222-2222-4222-8222-222222222222') $$, 'P0001', 'profissional_fora_do_local', 'o B não atende na Zona Sul');
select ok(public.clinica_agendar_para('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '10000000-0000-4000-8000-0000000000a1', public._pgtap_ts(1, '09:00'), '11111111-1111-4111-8111-111111111111') is not null, 'o administrador marca na própria agenda dizendo o local');

-- Quem pode ser marcado e com quem.
select throws_ok($$ select public.clinica_agendar_para('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '08:00')) $$, 'P0001', 'profissional_invalido', 'profissional de outra clínica');
select throws_ok($$ select public.clinica_agendar_para('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '08:00')) $$, 'P0001', 'profissional_invalido', 'recepção não recebe consulta');
select throws_ok($$ select public.clinica_agendar_para('70707070-7070-4070-8070-707070707070', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '08:00')) $$, 'P0001', 'profissional_invalido', 'membro removido');
select throws_ok($$ select public.clinica_agendar_para('60606060-6060-4060-8060-606060606060', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '08:00')) $$, 'P0001', 'profissional_invalido', 'membro só convidado');
select throws_ok($$ select public.clinica_agendar_para('dddddddd-dddd-4ddd-8ddd-dddddddddddd', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '08:00')) $$, 'P0001', 'profissional_invalido', 'login que não existe');
select throws_ok($$ select public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000a3', public._pgtap_ts(3, '08:00')) $$, 'P0001', 'cliente_invalido', 'cliente pessoal que não entrou na clínica não é marcado pela administração');
select throws_ok($$ select public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000f1', public._pgtap_ts(3, '08:00')) $$, 'P0001', 'cliente_invalido', 'cliente de outra clínica');
select throws_ok($$ select public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-000000000051', public._pgtap_ts(3, '08:00')) $$, 'P0001', 'cliente_invalido', 'cliente de quem atende sozinho');
select throws_ok($$ select public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', public._pgtap_ts(3, '08:00')) $$, 'P0001', 'cliente_invalido', 'cliente que não existe');

-- Valores.
select throws_ok($$ select public.clinica_agendar_para(null, '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(3, '08:00')) $$, 'P0001', 'valor_invalido', 'sem profissional');
select throws_ok($$ select public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', null, public._pgtap_ts(3, '08:00')) $$, 'P0001', 'valor_invalido', 'sem cliente');
select throws_ok($$ select public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', null) $$, 'P0001', 'valor_invalido', 'sem horário');
select throws_ok($$ select public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(3, '08:00'), null, 'bloqueio') $$, 'P0001', 'valor_invalido', 'bloqueio não é consulta');
select throws_ok($$ select public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(3, '08:00'), null, 'qualquer') $$, 'P0001', 'valor_invalido', 'tipo desconhecido');
select throws_ok($$ select public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(3, '08:00'), null, 'retorno', repeat('x', 1001)) $$, 'P0001', 'valor_invalido', 'observação com mais de 1000 caracteres');
select ok(public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(3, '08:00'), null, 'primeira_consulta', '  Trazer exames  ') is not null, 'com tipo e observação');
select is((select tipo_atendimento from public.agendamentos where terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1' and data_inicio = public._pgtap_ts(3, '08:00')), 'primeira_consulta', 'o tipo escolhido é gravado');
select is((select observacoes from public.agendamentos where terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1' and data_inicio = public._pgtap_ts(3, '08:00')), 'Trazer exames', 'e a observação, sem os espaços das pontas');
select ok(public.clinica_agendar_para('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b2', public._pgtap_ts(3, '09:00'), null, null, repeat('x', 1000)) is not null, 'observação de exatamente 1000 caracteres é aceita, e tipo nulo vira retorno');
select is((select tipo_atendimento from public.agendamentos where terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1' and data_inicio = public._pgtap_ts(3, '09:00')), 'retorno', 'tipo nulo vira retorno');
reset role;

-- ── Avisos ao profissional (lidos pelo banco, sem RLS) ──
select is((select count(*)::int from public.notificacoes where terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1' and tipo = 'consulta_marcada_pela_equipe'), 5, 'o B foi avisado das 5 consultas marcadas na agenda dele (4 pelo administrador, 1 pela Recepção)');
select is((select count(*)::int from public.notificacoes where terapeuta_id = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0' and tipo = 'consulta_marcada_pela_equipe'), 4, 'o C, das 4 dele');
select is((select count(*)::int from public.notificacoes where terapeuta_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'), 0, 'o administrador não é avisado do que marcou na própria agenda');
select is((select rota from public.notificacoes n where n.terapeuta_id = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0' and n.metadata ->> 'agendamento_id' = (select a.id::text from public.agendamentos a where a.terapeuta_id = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0' and a.data_inicio = public._pgtap_ts(1, '14:00'))), '/agenda', 'o aviso leva para a agenda');
select is((select titulo from public.notificacoes n where n.terapeuta_id = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0' and n.metadata ->> 'agendamento_id' = (select a.id::text from public.agendamentos a where a.terapeuta_id = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0' and a.data_inicio = public._pgtap_ts(1, '14:00'))), 'Consulta marcada na sua agenda', 'com título claro');
select is((select descricao from public.notificacoes n where n.terapeuta_id = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0' and n.metadata ->> 'agendamento_id' = (select a.id::text from public.agendamentos a where a.terapeuta_id = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0' and a.data_inicio = public._pgtap_ts(1, '14:00'))),
  'XAVIER TESTE em ' || to_char(public._pgtap_ts(1, '14:00') at time zone 'America/Sao_Paulo', 'DD/MM') || ' às 14:00.', 'dizendo quem e quando (hora de São Paulo)');
select is((select n.metadata ->> 'cliente_id' from public.notificacoes n where n.terapeuta_id = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0' and n.metadata ->> 'agendamento_id' = (select a.id::text from public.agendamentos a where a.terapeuta_id = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0' and a.data_inicio = public._pgtap_ts(1, '14:00'))),
  '10000000-0000-4000-8000-0000000000b1', 'e guarda qual consulta e qual cliente foram');

-- ── Administrador que NÃO atende (clínica 2) ──
select set_config('request.jwt.claims', '{"sub":"e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0","role":"authenticated"}', true);
set local role authenticated;
select is((select array_agg(distinct profissional_id) from public.clinica_horarios_livres(null, null, public._pgtap_dia(1), public._pgtap_dia(1))), array['f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0']::uuid[], 'o administrador que não atende vê só os horários do F, e nada da clínica 1');
select is((select locais from public.clinica_horarios_livres(null, null, public._pgtap_dia(1), public._pgtap_dia(1)) limit 1), '{}'::uuid[], 'clínica sem local ativo: o horário vem sem local');
select throws_ok($$ select * from public.clinica_horarios_livres('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0') $$, 'P0001', 'profissional_invalido', 'o administrador que não atende não tem agenda de atendimento');
select throws_ok($$ select * from public.clinica_horarios_livres(null, '11111111-1111-4111-8111-111111111111') $$, 'P0001', 'local_invalido', 'local ativo de outra clínica não vale para o administrador da clínica 2');
select throws_ok($$ select public.clinica_agendar_para('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', '10000000-0000-4000-8000-0000000000f1', public._pgtap_ts(1, '08:00'), '11111111-1111-4111-8111-111111111111') $$, 'P0001', 'local_invalido', 'e na marcação também (local ativo de outra clínica)');
select throws_ok($$ select public.clinica_agendar_para('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', '10000000-0000-4000-8000-0000000000f1', public._pgtap_ts(1, '08:00')) $$, 'P0001', 'profissional_invalido', 'nem recebe marcação');
select throws_ok($$ select public.clinica_agendar_para('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', '10000000-0000-4000-8000-0000000000b1', public._pgtap_ts(1, '08:00')) $$, 'P0001', 'cliente_invalido', 'cliente da clínica 1 não é marcado pela clínica 2');
select throws_ok($$ select public.clinica_agendar_para('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', '10000000-0000-4000-8000-0000000000f1', public._pgtap_ts(1, '08:00'), '99999999-9999-4999-8999-999999999999') $$, 'P0001', 'local_invalido', 'o local desativado da clínica 2 não vale');
select ok(public.clinica_agendar_para('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', '10000000-0000-4000-8000-0000000000f1', public._pgtap_ts(1, '08:00')) is not null, 'o administrador que não atende marca com o F; sem local ativo na clínica a marcação vai sem local');
select ok((select local_id is null from public.agendamentos where terapeuta_id = 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0' and paciente_id = '10000000-0000-4000-8000-0000000000f1'), 'e o local fica vazio');
select is((select clinica_id from public.agendamentos where terapeuta_id = 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0' and paciente_id = '10000000-0000-4000-8000-0000000000f1'), 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2'::uuid, 'carimbada com a clínica 2');
reset role;
select is((select count(*)::int from public.notificacoes where terapeuta_id = 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0' and tipo = 'consulta_marcada_pela_equipe'), 1, 'o F foi avisado');

select * from finish();
rollback;
