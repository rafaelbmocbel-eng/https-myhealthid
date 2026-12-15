-- Plano Clínica, etapa 3b: o administrador pode ser só administrativo (sem atender).
--   A = administrador que também atende (padrão); B = profissional da clínica de A;
--   N = administrador SÓ administrativo (conta sem atendimento); Q e W = profissionais da clínica de N; M = membro sem clínica.
-- Conferimos, com RLS valendo: quem não atende continua com o financeiro, a agenda e a lista de clientes da clínica, mas não lê o
-- histórico clínico nem ocupa vaga de profissional; quem atende ocupa vaga e lê o histórico; o administrador liga/desliga o próprio
-- atendimento só pela função (desligar exige não ter clientes nem consultas futuras; ligar exige vaga livre); o app não muda o marcador.
begin;
select plan(52);

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'admin.a@teste.invalid'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'prof.b@teste.invalid'),
  ('0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a', 'admin.n@teste.invalid'),
  ('0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b', 'prof.q@teste.invalid'),
  ('0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c', 'prof.w@teste.invalid'),
  ('0d0d0d0d-0d0d-4d0d-8d0d-0d0d0d0d0d0d', 'membro.m@teste.invalid'),
  ('0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0e', 'admin.y@teste.invalid');
delete from public.assinaturas where user_id in (select id from auth.users where email like '%@teste.invalid');
insert into public.planos (id, nome, modulos, preco_mensal, ativo) values
  ('99999999-0000-4000-8000-000000000002', 'Ensaio plano clínica', '["agenda","pacientes","multi_profissional"]'::jsonb, 200, true);
insert into public.assinaturas (user_id, plano_id, status, data_fim) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '99999999-0000-4000-8000-000000000002', 'ativa', null),
  ('0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a', '99999999-0000-4000-8000-000000000002', 'ativa', null),
  ('0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0e', '99999999-0000-4000-8000-000000000002', 'ativa', null);

create temp table _ids (nome text primary key, id uuid);
create temp table _tokens (quem text primary key, token text);
grant all on _ids, _tokens to authenticated;

create function public._pgtap_contar(tabela text, filtro text) returns int language plpgsql as $$
declare n int;
begin
  execute format('select count(*) from public.%I where %s', tabela, filtro) into n;
  return n;
end $$;

-- ── Criar a clínica: o administrador diz se também atende (padrão: atende) ──
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
insert into _ids select 'A', public.criar_minha_clinica('Clínica A');
select is((public.minha_clinica_equipe() -> 'clinica' ->> 'dono_atende')::boolean, true, 'sem dizer nada, o administrador atende (como já era)');
select is((public.minha_clinica_equipe() -> 'clinica' ->> 'vagas_em_uso')::int, 1, 'e ocupa uma vaga de profissional');
insert into _tokens select 'B', public.convidar_clinica('prof.b@teste.invalid', 'profissional');
select throws_ok($$ select public.convidar_clinica('outro@teste.invalid', 'profissional') $$, 'P0001', null, 'com 2 vagas e o administrador atendendo, só cabe mais um profissional');
reset role;

select set_config('request.jwt.claims', '{"sub":"b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1","role":"authenticated"}', true);
set local role authenticated;
select public.aceitar_convite_clinica((select token from _tokens where quem = 'B'));
reset role;

select set_config('request.jwt.claims', '{"sub":"0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a","role":"authenticated"}', true);
set local role authenticated;
insert into _ids select 'N', public.criar_minha_clinica('Clínica N', false);
select is((public.minha_clinica_equipe() -> 'clinica' ->> 'dono_atende')::boolean, false, 'conta administrativa: o administrador não atende');
select is((public.minha_clinica_equipe() -> 'clinica' ->> 'vagas_em_uso')::int, 0, 'e não ocupa vaga de profissional');
select is((public.minha_clinica_equipe() -> 'clinica' ->> 'limite')::int, 2, 'as vagas contratadas são as mesmas');
insert into _tokens select 'Q', public.convidar_clinica('prof.q@teste.invalid', 'profissional');
insert into _tokens select 'W', public.convidar_clinica('prof.w@teste.invalid', 'profissional');
select throws_ok($$ select public.convidar_clinica('terceiro@teste.invalid', 'profissional') $$, 'P0001', null, 'as 2 vagas ficam para profissionais: um terceiro não cabe');
reset role;

select set_config('request.jwt.claims', '{"sub":"0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b","role":"authenticated"}', true);
set local role authenticated;
select public.aceitar_convite_clinica((select token from _tokens where quem = 'Q'));
reset role;
select set_config('request.jwt.claims', '{"sub":"0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c","role":"authenticated"}', true);
set local role authenticated;
select public.aceitar_convite_clinica((select token from _tokens where quem = 'W'));
reset role;

-- Resposta em branco ao "você também atende?" vale como o padrão: atende.
select set_config('request.jwt.claims', '{"sub":"0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0e","role":"authenticated"}', true);
set local role authenticated;
insert into _ids select 'Y', public.criar_minha_clinica('Clínica Y', null);
select is((public.minha_clinica_equipe() -> 'clinica' ->> 'dono_atende')::boolean, true, 'sem resposta sobre atender, vale o padrão: atende');
reset role;

-- ── Dados (como superusuário; o carimbo da clínica vem dos gatilhos) ──
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, lgpd_versao) values
  ('b1000000-0000-4000-8000-0000000000b1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Cliente do B', 'Silva', '1.1'),
  ('a1000000-0000-4000-8000-0000000000a1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Cliente do A', 'Lima', '1.1'),
  ('d1000000-0000-4000-8000-0000000000d1', '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b', 'Cliente do Q', 'Rocha', '1.1');
insert into public.notas_prontuario (id, paciente_id, terapeuta_id, titulo, descricao) values
  ('ab000000-0000-4000-8000-0000000000b1', 'b1000000-0000-4000-8000-0000000000b1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Nota do B', 'x'),
  ('ab000000-0000-4000-8000-0000000000d1', 'd1000000-0000-4000-8000-0000000000d1', '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b', 'Nota do Q', 'x');
insert into public.vendas (id, terapeuta_id, servico, valor_total) values
  ('a3000000-0000-4000-8000-0000000000d1', '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b', 'Pacote do Q', 400);
insert into public.agendamentos (id, terapeuta_id, paciente_id, titulo, data_inicio, data_fim) values
  ('a2000000-0000-4000-8000-0000000000d1', '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b', 'd1000000-0000-4000-8000-0000000000d1', 'Sessão do Q', now() + interval '1 day', now() + interval '1 day 1 hour');

-- ── N (só administrativo): financeiro, agenda e lista de clientes sim; histórico clínico não ──
select set_config('request.jwt.claims', '{"sub":"0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a","role":"authenticated"}', true);
set local role authenticated;
select is(public.clinica_que_atendo(), null::uuid, 'quem é só administrativo não atende em clínica nenhuma');
select is(public._pgtap_contar('vendas', 'true'), 1, 'lê o financeiro completo da clínica');
select is(public._pgtap_contar('agendamentos', 'true'), 1, 'lê a agenda dos profissionais');
select is((select count(*)::int from public.clinica_clientes()), 1, 'vê a lista de clientes da clínica (cadastro administrativo)');
select is(public._pgtap_contar('pacientes', 'true'), 0, 'mas não lê a ficha clínica do cliente');
select is(public._pgtap_contar('notas_prontuario', 'true'), 0, 'nem o prontuário');
select is(public._pgtap_contar('avaliacoes', 'true'), 0, 'nem as avaliações');
reset role;

-- ── Q (profissional da clínica de N) lê o histórico da própria clínica; o financeiro segue do administrador ──
select set_config('request.jwt.claims', '{"sub":"0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b","role":"authenticated"}', true);
set local role authenticated;
select is(public.clinica_que_atendo(), (select id from _ids where nome = 'N'), 'o profissional atende na clínica do administrador administrativo');
select is(public._pgtap_contar('notas_prontuario', 'true'), 1, 'e lê o histórico dos clientes da clínica');
select is((public._pgtap_contar('vendas', 'terapeuta_id = auth.uid()'), public._pgtap_contar('vendas', 'terapeuta_id <> auth.uid()'))::text, '(1,0)', 'mas só as próprias vendas: o financeiro da clínica é do administrador');
reset role;

-- ── A (atende) lê o histórico clínico da clínica; ocupa vaga ──
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
select is(public.clinica_que_atendo(), (select id from _ids where nome = 'A'), 'o administrador que atende é profissional da clínica');
select is(public._pgtap_contar('pacientes', 'true'), 2, 'e lê os clientes dos profissionais da clínica');
select is(public._pgtap_contar('notas_prontuario', 'true'), 1, 'e o prontuário deles');
select is((public.minha_clinica_equipe() -> 'clinica' ->> 'vagas_em_uso')::int, 2, 'com o profissional B, as 2 vagas estão em uso');
reset role;

-- ── O app não muda o marcador direto na tabela ──
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ update public.clinicas set dono_atende = false where id = (select id from _ids where nome = 'A') $$, '42501', 'dono_atende_so_pela_funcao', 'o administrador não troca o marcador direto na tabela');
select is((select dono_atende from public.clinicas where id = (select id from _ids where nome = 'A')), true, 'e nada mudou');

-- ── Desligar o atendimento: antes, passar os clientes e a agenda a outro profissional ──
select throws_ok($$ select public.definir_administrador_atende(false) $$, 'P0001', 'administrador_tem_clientes', 'quem ainda é responsável por clientes não vira só administrativo');
select throws_ok($$ select public.definir_administrador_atende(null) $$, 'P0001', 'valor_invalido', 'valor vazio é recusado');
select is(public.definir_administrador_atende(true), true, 'pedir o que já está valendo devolve o mesmo valor, sem mudar nada');
reset role;

delete from public.notas_prontuario where paciente_id = 'a1000000-0000-4000-8000-0000000000a1';
delete from public.pacientes where id = 'a1000000-0000-4000-8000-0000000000a1';
insert into public.agendamentos (id, terapeuta_id, titulo, data_inicio, data_fim) values
  ('a2000000-0000-4000-8000-0000000000a2', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Reunião avulsa do A', now() + interval '3 days', now() + interval '3 days 1 hour');
insert into public.agendamentos (id, terapeuta_id, paciente_id, titulo, data_inicio, data_fim) values
  ('a2000000-0000-4000-8000-0000000000a1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'b1000000-0000-4000-8000-0000000000b1', 'Consulta do A com cliente do B', now() + interval '2 days', now() + interval '2 days 1 hour'),
  ('a2000000-0000-4000-8000-0000000000a3', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'b1000000-0000-4000-8000-0000000000b1', 'Consulta passada do A com cliente do B', now() - interval '2 days', now() - interval '2 days' + interval '1 hour');
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.definir_administrador_atende(false) $$, 'P0001', 'administrador_tem_agenda', 'consulta futura com cliente também precisa passar a outro profissional antes (a reunião avulsa não conta)');
reset role;
update public.agendamentos set status = 'cancelado' where id = 'a2000000-0000-4000-8000-0000000000a1';
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
select is(public.definir_administrador_atende(false), false, 'sem clientes e com a consulta com cliente cancelada, o administrador passa a ser só administrativo, mesmo com a reunião avulsa e uma consulta passada na agenda');
select is((public.minha_clinica_equipe() -> 'clinica' ->> 'dono_atende')::boolean, false, 'o marcador mudou');
select is((public.minha_clinica_equipe() -> 'clinica' ->> 'vagas_em_uso')::int, 1, 'e a vaga dele foi liberada');
select is(public.clinica_que_atendo(), null::uuid, 'ele deixa de ser profissional da clínica');
select is(public._pgtap_contar('pacientes', 'true'), 0, 'e deixa de ler os clientes dos profissionais');
select is(public._pgtap_contar('notas_prontuario', 'true'), 0, 'e o prontuário');
reset role;

-- ── A, agora só administrativo, mantém o financeiro e a agenda ──
insert into public.vendas (id, terapeuta_id, servico, valor_total) values
  ('a3000000-0000-4000-8000-0000000000b1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Pacote do B', 300);
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
select is(public._pgtap_contar('vendas', 'true'), 1, 'continua lendo o financeiro da clínica');
-- a vaga liberada serve a um novo profissional
insert into _tokens select 'Z', public.convidar_clinica('prof.z@teste.invalid', 'profissional');
select is((select count(*)::int from _tokens where quem = 'Z'), 1, 'e a vaga que ele liberou já serve a um novo profissional');
-- ligar de novo exige vaga livre: B + convite pendente ocupam as 2 vagas
select throws_ok($$ select public.definir_administrador_atende(true) $$, 'P0001', 'limite_atingido', 'voltar a atender exige vaga livre (convite pendente também reserva vaga)');
reset role;

-- ── N liga o atendimento: só com vaga livre ──
select set_config('request.jwt.claims', '{"sub":"0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.definir_administrador_atende(true) $$, 'P0001', 'limite_atingido', 'com as 2 vagas ocupadas por Q e W, o administrador não consegue passar a atender');
reset role;
update public.clinica_membros set status = 'removido' where user_id = '0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c';
select set_config('request.jwt.claims', '{"sub":"0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a","role":"authenticated"}', true);
set local role authenticated;
select is(public.definir_administrador_atende(true), true, 'liberada uma vaga, ele passa a atender');
select is(public.clinica_que_atendo(), (select id from _ids where nome = 'N'), 'e vira profissional da clínica');
select is(public._pgtap_contar('pacientes', 'true'), 1, 'e passa a ler o histórico clínico dos clientes');
select is(public._pgtap_contar('vendas', 'true'), 1, 'sem perder o financeiro');
select is((public.minha_clinica_equipe() -> 'clinica' ->> 'vagas_em_uso')::int, 2, 'e ocupa uma vaga');
reset role;

-- ── Quem não é administrador de clínica ──
select set_config('request.jwt.claims', '{"sub":"0d0d0d0d-0d0d-4d0d-8d0d-0d0d0d0d0d0d","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.definir_administrador_atende(false) $$, 'P0001', 'sem_clinica', 'quem não é administrador de uma clínica não mexe nisso');
select is((public.minha_clinica_equipe()), null::jsonb, 'e não tem clínica');
reset role;
select set_config('request.jwt.claims', '{"sub":"b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.definir_administrador_atende(false) $$, 'P0001', 'sem_clinica', 'profissional de uma clínica também não muda o marcador do administrador');
select is((public.minha_clinica_equipe() -> 'clinica' ->> 'dono_atende')::boolean, false, 'mas todos da equipe veem se o administrador atende');
reset role;

-- ── Funções: só quem está logado ──
select ok(has_function_privilege('authenticated', 'public.definir_administrador_atende(boolean)', 'execute') and not has_function_privilege('anon', 'public.definir_administrador_atende(boolean)', 'execute'), 'definir_administrador_atende: logado usa, anônimo não');
select ok(has_function_privilege('authenticated', 'public.criar_minha_clinica(text, boolean)', 'execute') and not has_function_privilege('anon', 'public.criar_minha_clinica(text, boolean)', 'execute'), 'criar_minha_clinica: logado usa, anônimo não');
select is((select count(*)::int from pg_proc where proname = 'criar_minha_clinica' and pronamespace = 'public'::regnamespace), 1, 'não sobrou a versão antiga da função de criar clínica');
select is((select dono_atende from public.clinicas where id = (select id from _ids where nome = 'A')), false, 'o marcador de A ficou como a função deixou');
select is((select column_default from information_schema.columns where table_schema = 'public' and table_name = 'clinicas' and column_name = 'dono_atende'), 'true', 'clínica nova atende por padrão');

select * from finish();
rollback;
