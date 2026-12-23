-- Plano Clínica, etapa 2b: criar clínica só com plano que inclui multi-profissional, vagas de profissional contratadas.
--   A = tem plano Clínica e cria a clínica; B, C = profissionais convidados; R = recepção; N = sem plano; T = só plano comum;
--   V = plano Clínica vencido; X = plano Clínica cancelado; K = plano Clínica em teste; S = administrador do sistema.
-- Conferimos, com RLS valendo: sem plano ninguém cria clínica (nem pela função, nem inserindo direto); a clínica nasce com 2
-- vagas; o dono não muda as vagas, só o administrador do sistema; profissional e dono ocupam vaga (recepção não); convite e
-- aceite respeitam as vagas e o plano em dia; quem já é de uma clínica não cria outra.
begin;
select plan(64);

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'dono.a@teste.invalid'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'prof.b@teste.invalid'),
  ('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'prof.c@teste.invalid'),
  ('d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1', 'recepcao.r@teste.invalid'),
  ('0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a', 'sem.plano.n@teste.invalid'),
  ('0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b', 'plano.comum.t@teste.invalid'),
  ('0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c', 'vencido.v@teste.invalid'),
  ('0d0d0d0d-0d0d-4d0d-8d0d-0d0d0d0d0d0d', 'cancelado.x@teste.invalid'),
  ('0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0e', 'teste.k@teste.invalid'),
  ('0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f', 'rafaelbmocbel@gmail.com');

-- Os cadastros novos ganham teste grátis sozinhos; aqui cada um fica só com o que o ensaio define.
delete from public.assinaturas where user_id in (select id from auth.users where email like '%@teste.invalid' or email = 'rafaelbmocbel@gmail.com');

insert into public.planos (id, nome, modulos, preco_mensal, ativo) values
  ('99999999-0000-4000-8000-000000000001', 'Ensaio plano comum', '["agenda","pacientes"]'::jsonb, 100, true),
  ('99999999-0000-4000-8000-000000000002', 'Ensaio plano clínica', '["agenda","pacientes","multi_profissional"]'::jsonb, 200, true);
insert into public.assinaturas (user_id, plano_id, status, data_fim) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '99999999-0000-4000-8000-000000000002', 'ativa', null),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '99999999-0000-4000-8000-000000000002', 'ativa', null),
  ('0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b', '99999999-0000-4000-8000-000000000001', 'trial', now() + interval '10 days'),
  ('0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c', '99999999-0000-4000-8000-000000000002', 'ativa', now() - interval '1 day'),
  ('0d0d0d0d-0d0d-4d0d-8d0d-0d0d0d0d0d0d', '99999999-0000-4000-8000-000000000002', 'cancelada', null),
  ('0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0e', '99999999-0000-4000-8000-000000000002', 'trial', now() + interval '10 days');

create temp table _ids (nome text primary key, id uuid);
create temp table _tokens (quem text primary key, token text);
grant all on _ids, _tokens to authenticated;

create function public._pgtap_contar(tabela text, filtro text) returns int language plpgsql as $$
declare n int;
begin
  execute format('select count(*) from public.%I where %s', tabela, filtro) into n;
  return n;
end $$;

-- ── Criar clínica: só com plano que inclui multi-profissional ──
select set_config('request.jwt.claims', '{"sub":"0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.criar_minha_clinica('Clínica do N') $$, 'P0001', 'plano_sem_clinica', 'sem assinatura ninguém cria clínica');
select throws_ok($$ insert into public.clinicas (dono_user_id, nome, limite_profissionais) values ('0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a', 'Direto', 500) $$,
  '42501', 'clinica_so_pela_funcao', 'inserir a clínica direto na tabela também é barrado');

select set_config('request.jwt.claims', '{"sub":"0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b","role":"authenticated"}', true);
select throws_ok($$ select public.criar_minha_clinica('Clínica do T') $$, 'P0001', 'plano_sem_clinica', 'plano que não inclui multi-profissional não cria clínica');
select set_config('request.jwt.claims', '{"sub":"0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c","role":"authenticated"}', true);
select throws_ok($$ select public.criar_minha_clinica('Clínica do V') $$, 'P0001', 'plano_sem_clinica', 'plano vencido não cria clínica');
select set_config('request.jwt.claims', '{"sub":"0d0d0d0d-0d0d-4d0d-8d0d-0d0d0d0d0d0d","role":"authenticated"}', true);
select throws_ok($$ select public.criar_minha_clinica('Clínica do X') $$, 'P0001', 'plano_sem_clinica', 'plano cancelado não cria clínica');
reset role;
select is(public._pgtap_contar('clinicas', 'true'), 0, 'e nenhuma clínica foi criada por essas tentativas');

select set_config('request.jwt.claims', '{"sub":"0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0e","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.criar_minha_clinica('Clínica do K') $$, 'plano Clínica em teste, dentro da validade, cria clínica');

select set_config('request.jwt.claims', '{"sub":"0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f","role":"authenticated","email":"rafaelbmocbel@gmail.com","aal":"aal2","amr":[{"method":"totp","timestamp":' || extract(epoch from now())::bigint || '}]}', true);
select lives_ok($$ select public.criar_minha_clinica('Clínica do sistema') $$, 'o administrador do sistema cria clínica mesmo sem assinatura');

select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
select lives_ok($$ insert into _ids select 'A', public.criar_minha_clinica('Clínica do A') $$, 'quem tem plano Clínica ativo cria a clínica');
select is((select id from _ids where nome = 'A'), (select id from public.clinicas where dono_user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'), 'a função devolve a clínica criada');
select lives_ok($$ select public.criar_minha_clinica('Outro nome') $$, 'chamar de novo não cria outra');
select is(public._pgtap_contar('clinicas', $$dono_user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'$$), 1, 'continua uma clínica só');
select is((select limite_profissionais from public.clinicas where dono_user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'), 2, 'a clínica nasce com 2 vagas de profissional');
select is(public._pgtap_contar('clinica_membros', $$user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1' and papel = 'dono' and status = 'ativo'$$), 1, 'o dono entra como membro ativo e atende');

-- ── O dono não muda as vagas, mas edita o resto ──
select throws_ok($$ update public.clinicas set limite_profissionais = 50 where dono_user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1' $$,
  '42501', 'vagas_so_pelo_administrador_do_sistema', 'o dono não aumenta as próprias vagas');
select throws_ok($$ update public.clinicas set limite_profissionais = 1 $$, '42501', 'vagas_so_pelo_administrador_do_sistema', 'nem sem filtro');
select lives_ok($$ update public.clinicas set nome = 'Clínica A Renomeada' where dono_user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1' $$, 'o dono continua podendo renomear a clínica');
select is((select nome from public.clinicas where dono_user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'), 'Clínica A Renomeada', 'e o nome mudou');

-- ── Vagas: dono + 1 profissional = 2 de 2 ──
select lives_ok($$ insert into _tokens select 'B', public.convidar_clinica('prof.b@teste.invalid', 'profissional') $$, 'convida o primeiro profissional (dono + convite = 2 de 2 vagas)');
select throws_ok($$ select public.convidar_clinica('prof.c@teste.invalid', 'profissional') $$, 'P0001',
  'limite_atingido: a clínica contratou 2 vaga(s) de profissional e todas estão em uso', 'sem vaga sobrando não convida outro profissional');
select lives_ok($$ insert into _tokens select 'R', public.convidar_clinica('recepcao.r@teste.invalid', 'recepcao') $$, 'recepção não ocupa vaga e pode ser convidada mesmo com as vagas cheias');
select is((public.minha_clinica_equipe() -> 'clinica' ->> 'vagas_reservadas')::int, 1, 'o retrato mostra 1 vaga reservada por convite');
select is((public.minha_clinica_equipe() -> 'clinica' ->> 'vagas_em_uso')::int, 1, 'e 1 vaga em uso (o dono)');
select is((public.minha_clinica_equipe() -> 'clinica' ->> 'limite')::int, 2, 'de 2 contratadas');
select is((public.minha_clinica_equipe() -> 'clinica' ->> 'plano_ativo')::boolean, true, 'e o plano em dia para o dono');

select set_config('request.jwt.claims', '{"sub":"b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1","role":"authenticated"}', true);
select lives_ok($$ select public.aceitar_convite_clinica((select token from _tokens where quem = 'B')) $$, 'o profissional convidado entra');
select throws_ok($$ select public.criar_minha_clinica('Clínica do B') $$, 'P0001', 'ja_em_outra_clinica', 'quem já é de uma clínica não cria outra, mesmo com plano');
select is((public.minha_clinica_equipe() -> 'clinica' ->> 'vagas_em_uso')::int, 2, 'o membro vê 2 vagas em uso');
select is(public.minha_clinica_equipe() -> 'clinica' -> 'plano_ativo', 'null'::jsonb, 'mas não vê a situação do plano do dono');
select is((public.minha_clinica_equipe() -> 'clinica' ->> 'vagas_reservadas')::int, 0, 'nem as vagas reservadas');

select set_config('request.jwt.claims', '{"sub":"d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1","role":"authenticated"}', true);
select lives_ok($$ select public.aceitar_convite_clinica((select token from _tokens where quem = 'R')) $$, 'a recepção entra com as vagas cheias');

-- ── Convite cancelado ou vencido não segura vaga ──
reset role;
update public.clinicas set limite_profissionais = 3 where dono_user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$ insert into _tokens select 'X1', public.convidar_clinica('x1@teste.invalid', 'profissional') $$, 'com 3 vagas, o convite pega a última');
select throws_ok($$ select public.convidar_clinica('x2@teste.invalid', 'profissional') $$, 'P0001',
  'limite_atingido: a clínica contratou 3 vaga(s) de profissional e todas estão em uso', 'convite pendente segura a vaga');
select set_config('request.jwt.claims', '{"sub":"b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1","role":"authenticated"}', true);
select is((public.minha_clinica_equipe() -> 'clinica' ->> 'vagas_reservadas')::int, 0, 'com convite pendente, o membro continua sem ver as vagas reservadas');
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
select lives_ok($$ select public.cancelar_convite_clinica((select id from public.clinica_convites where email = 'x1@teste.invalid')) $$, 'cancelar o convite');
select lives_ok($$ insert into _tokens select 'X2', public.convidar_clinica('x2@teste.invalid', 'profissional') $$, 'convite cancelado libera a vaga');
reset role;
update public.clinica_convites set expira_em = now() - interval '1 day' where email = 'x2@teste.invalid';
set local role authenticated;
select lives_ok($$ insert into _tokens select 'X3', public.convidar_clinica('x3@teste.invalid', 'profissional') $$, 'convite vencido libera a vaga');
reset role;
update public.clinica_convites set status = 'cancelado' where email in ('x1@teste.invalid', 'x2@teste.invalid', 'x3@teste.invalid');

-- ── Aceite com as vagas cheias (convite feito antes de a vaga acabar) ──
reset role;
update public.clinicas set limite_profissionais = 3 where dono_user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$ insert into _tokens select 'C', public.convidar_clinica('prof.c@teste.invalid', 'profissional') $$, 'com 3 vagas, o segundo profissional é convidado');
reset role;
update public.clinicas set limite_profissionais = 2 where dono_user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
select set_config('request.jwt.claims', '{"sub":"c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.aceitar_convite_clinica((select token from _tokens where quem = 'C')) $$, 'P0001', 'limite_atingido', 'se as vagas acabarem antes do aceite, o aceite é barrado');
reset role;
select is(public._pgtap_contar('clinica_membros', $$user_id = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1'$$), 0, 'e a pessoa não entra na equipe');

-- ── Plano da clínica vencido: ninguém novo entra, a equipe e os dados ficam ──
update public.clinicas set limite_profissionais = 5 where dono_user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
update public.assinaturas set data_fim = now() - interval '1 hour' where user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
select set_config('request.jwt.claims', '{"sub":"c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.aceitar_convite_clinica((select token from _tokens where quem = 'C')) $$, 'P0001', 'plano_clinica_inativo', 'com o plano do dono vencido o aceite é barrado, mesmo com vaga sobrando');
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
select throws_ok($$ select public.convidar_clinica('novo@teste.invalid', 'profissional') $$, 'P0001', 'plano_clinica_inativo', 'e o dono não convida com o plano vencido');
select is((public.minha_clinica_equipe() -> 'clinica' ->> 'plano_ativo')::boolean, false, 'a tela fica sabendo que o plano não está em dia');
select is(jsonb_array_length(public.minha_clinica_equipe() -> 'membros'), 3, 'a equipe continua toda lá');
reset role;
update public.assinaturas set data_fim = null where user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
select set_config('request.jwt.claims', '{"sub":"c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.aceitar_convite_clinica((select token from _tokens where quem = 'C')) $$, 'renovado o plano e com vaga, o convite pendente vale');

-- ── Administrador do sistema ──
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
select throws_ok($$ select public.admin_definir_vagas_clinica((select id from _ids where nome = 'A'), 10) $$, '42501', 'so_o_administrador_do_sistema', 'o dono não define as próprias vagas pela função de administração');
select throws_ok($$ select public.admin_clinicas() $$, '42501', 'so_o_administrador_do_sistema', 'o dono não lista as clínicas do sistema');
select set_config('request.jwt.claims', '{"sub":"b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1","role":"authenticated"}', true);
select throws_ok($$ select public.admin_definir_vagas_clinica((select id from _ids where nome = 'A'), 10) $$, '42501', 'so_o_administrador_do_sistema', 'um membro também não');

select set_config('request.jwt.claims', '{"sub":"0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f","role":"authenticated","email":"rafaelbmocbel@gmail.com","aal":"aal2","amr":[{"method":"totp","timestamp":' || extract(epoch from now())::bigint || '}]}', true);
select is((select count(*)::int from jsonb_array_elements(public.admin_clinicas())), 3, 'o administrador do sistema vê as 3 clínicas criadas');
select is((select (e ->> 'em_uso')::int from jsonb_array_elements(public.admin_clinicas()) e where e ->> 'dono_email' = 'dono.a@teste.invalid'), 3, 'e quantas vagas cada uma usa (dono + 2 profissionais)');
select is((select (e ->> 'vagas')::int from jsonb_array_elements(public.admin_clinicas()) e where e ->> 'dono_email' = 'dono.a@teste.invalid'), 5, 'e quantas contratou');
select throws_ok($$ select public.admin_definir_vagas_clinica((select id from _ids where nome = 'A'), 0) $$, 'P0001', 'vagas_invalidas', 'zero vagas é inválido');
select throws_ok($$ select public.admin_definir_vagas_clinica((select id from _ids where nome = 'A'), 501) $$, 'P0001', 'vagas_invalidas', 'acima de 500 também');
select throws_ok($$ select public.admin_definir_vagas_clinica((select id from _ids where nome = 'A'), 2) $$, 'P0001', 'vagas_menor_que_em_uso', 'não dá para contratar menos vagas do que as em uso');
select throws_ok($$ select public.admin_definir_vagas_clinica('99999999-9999-4999-8999-999999999999', 3) $$, 'P0001', 'clinica_invalida', 'clínica que não existe');
select is(public.admin_definir_vagas_clinica((select id from _ids where nome = 'A'), 8), 8, 'define as vagas contratadas');
reset role;
select is((select limite_profissionais from public.clinicas where dono_user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'), 8, 'e a clínica passa a ter 8');

insert into public.clinicas (id, dono_user_id, nome) values ('88888888-8888-4888-8888-888888888888', '0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a', 'Sem vagas informadas');
select is((select limite_profissionais from public.clinicas where id = '88888888-8888-4888-8888-888888888888'), 2, 'uma clínica criada sem informar vagas nasce com 2');
delete from public.clinicas where id = '88888888-8888-4888-8888-888888888888';

-- ── Privilégios das funções ──
select ok(not has_function_privilege('authenticated', 'public.clinica_plano_ativo(uuid)', 'execute'), 'a conferência do plano não é chamada pelo app');
select ok(not has_function_privilege('authenticated', 'public.clinica_vagas_ocupadas(uuid)', 'execute'), 'nem a contagem de vagas');
select ok(not has_function_privilege('anon', 'public.admin_clinicas()', 'execute'), 'sem login não lista clínicas');
select ok(not has_function_privilege('anon', 'public.admin_definir_vagas_clinica(uuid, int)', 'execute'), 'sem login não define vagas');
select ok(has_function_privilege('authenticated', 'public.admin_clinicas()', 'execute'), 'logado chega na função (a trava é o administrador do sistema)');
select is((select limite_profissionais from public.clinicas where dono_user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'), 8, 'o servidor (superusuário) altera as vagas sem a trava do app');

select * from finish();
rollback;
