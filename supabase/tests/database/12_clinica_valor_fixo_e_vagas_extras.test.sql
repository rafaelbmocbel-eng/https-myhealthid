-- Plano Clínica: valor fixo com profissionais incluídos e vagas extras cobradas à parte.
--   A = tem o plano de clínica com 3 profissionais incluídos e R$ 40 por extra; U = plano de clínica sem número definido;
--   B = profissional convidado; S = administrador do sistema; P = só plano comum (sem clínica).
-- Conferimos: a clínica nasce com as vagas que o plano inclui; mudar a regra do plano não mexe nas clínicas que já existem;
-- só o administrador do sistema define a regra e as vagas; o dono vê o que o plano inclui e o valor do extra, o membro não;
-- as colunas novas têm limites no próprio banco.
begin;
select plan(61);

insert into auth.users (id, email) values
  ('a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2', 'dono.a@teste.invalid'),
  ('b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', 'prof.b@teste.invalid'),
  ('c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2', 'prof.c@teste.invalid'),
  ('d2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d2d2', 'sem.numero.u@teste.invalid'),
  ('e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2', 'comum.p@teste.invalid'),
  ('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'rafaelbmocbel@gmail.com'),
  ('a3a3a3a3-a3a3-4a3a-8a3a-a3a3a3a3a3a3', 'teste.k@teste.invalid');
delete from public.assinaturas where user_id in (select id from auth.users where email like '%@teste.invalid' or email = 'rafaelbmocbel@gmail.com');

insert into public.planos (id, nome, modulos, preco_mensal, ativo, ordem, profissionais_inclusos, preco_profissional_extra) values
  ('88888888-0000-4000-8000-000000000001', 'Ensaio clínica 3', '["agenda","multi_profissional"]'::jsonb, 900, true, 90, 3, 40),
  ('88888888-0000-4000-8000-000000000002', 'Ensaio clínica sem número', '["agenda","multi_profissional"]'::jsonb, 500, true, 91, null, null),
  ('88888888-0000-4000-8000-000000000003', 'Ensaio comum', '["agenda"]'::jsonb, 100, true, 92, null, null);
insert into public.assinaturas (user_id, plano_id, status, data_fim) values
  ('a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2', '88888888-0000-4000-8000-000000000001', 'ativa', null),
  ('b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', '88888888-0000-4000-8000-000000000001', 'ativa', null),
  ('d2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d2d2', '88888888-0000-4000-8000-000000000002', 'ativa', null),
  ('e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2', '88888888-0000-4000-8000-000000000003', 'ativa', null),
  ('a3a3a3a3-a3a3-4a3a-8a3a-a3a3a3a3a3a3', '88888888-0000-4000-8000-000000000001', 'trial', now() + interval '10 days');

create temp table _tokens (quem text primary key, token text);
create temp table _ids (nome text primary key, id uuid);
grant all on _tokens, _ids to authenticated;
create function public._pgtap_contar(tabela text, filtro text) returns int language plpgsql as $$
declare n int;
begin
  execute format('select count(*) from public.%I where %s', tabela, filtro) into n;
  return n;
end $$;

-- ── Quantas vagas o plano inclui (como servidor) ──
select is(public.clinica_vagas_do_plano('a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2'), 3, 'quem tem o plano com 3 incluídos recebe 3 vagas');
select is(public.clinica_vagas_do_plano('d2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d2d2'), 2, 'plano de clínica sem número definido dá 2 vagas, sem emprestar o de outro plano');
select is(public.clinica_vagas_do_plano('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2'), 3, 'o administrador do sistema, sem assinatura, recebe as vagas do maior plano de clínica ativo');
select is(public.clinica_preco_vaga_extra('a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2'), 40::numeric, 'e o valor do profissional extra vem do plano dele');
select is(public.clinica_preco_vaga_extra('d2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d2d2'), null::numeric, 'sem valor definido, fica sem valor');
select is(public.clinica_preco_vaga_extra('e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2'), null::numeric, 'plano comum não tem valor de extra');
update public.planos set profissionais_inclusos = null where modulos ? 'multi_profissional';
select is(public.clinica_vagas_do_plano('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2'), 2, 'se nenhum plano de clínica tem número, o administrador do sistema recebe 2');
update public.planos set profissionais_inclusos = 3 where id = '88888888-0000-4000-8000-000000000001';

-- ── Limites no próprio banco ──
select throws_ok($$ update public.planos set profissionais_inclusos = 0 where id = '88888888-0000-4000-8000-000000000001' $$, '23514', null, 'o plano não aceita 0 profissionais incluídos');
select throws_ok($$ update public.planos set profissionais_inclusos = 501 where id = '88888888-0000-4000-8000-000000000001' $$, '23514', null, 'nem mais de 500');
select throws_ok($$ update public.planos set preco_profissional_extra = -5 where id = '88888888-0000-4000-8000-000000000001' $$, '23514', null, 'o valor do extra não é negativo');
select is((select count(*)::int from public.planos where descricao like '%preço por profissional%'), 0, 'a descrição antiga "preço por profissional" saiu do plano');

-- ── A cria a clínica com as vagas do plano ──
select set_config('request.jwt.claims', '{"sub":"a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$ insert into _ids select 'A', public.criar_minha_clinica('Clínica do A') $$, 'A cria a clínica');
select is((select limite_profissionais from public.clinicas where dono_user_id = 'a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2'), 3, 'ela nasce com as 3 vagas que o plano inclui');
select is((select vagas_incluidas from public.clinicas where dono_user_id = 'a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2'), 3, 'e guarda quantas eram as incluídas');
select throws_ok($$ update public.clinicas set vagas_incluidas = 1 $$, '42501', 'vagas_so_pelo_administrador_do_sistema', 'o dono não diminui as vagas incluídas para parecer que comprou extras');
select throws_ok($$ update public.clinicas set limite_profissionais = 30 $$, '42501', 'vagas_so_pelo_administrador_do_sistema', 'nem aumenta o limite');
select lives_ok($$ insert into _tokens select 'B', public.convidar_clinica('prof.b@teste.invalid', 'profissional') $$, 'convida o 2º profissional (dono + 1 = 2 de 3)');
select lives_ok($$ insert into _tokens select 'C', public.convidar_clinica('prof.c@teste.invalid', 'profissional') $$, 'convida o 3º (3 de 3)');
select throws_ok($$ select public.convidar_clinica('quarto@teste.invalid', 'profissional') $$, 'P0001',
  'limite_atingido: a clínica contratou 3 vaga(s) de profissional e todas estão em uso', 'o 4º precisa de vaga extra');
select is((public.minha_clinica_equipe() -> 'clinica' ->> 'vagas_incluidas')::int, 3, 'o dono vê quantas vagas o plano inclui');
select is((public.minha_clinica_equipe() -> 'clinica' ->> 'preco_vaga_extra')::numeric, 40::numeric, 'e quanto custa cada profissional extra');

select set_config('request.jwt.claims', '{"sub":"b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2","role":"authenticated"}', true);
select lives_ok($$ select public.aceitar_convite_clinica((select token from _tokens where quem = 'B')) $$, 'B entra na clínica');
select is(public.minha_clinica_equipe() -> 'clinica' -> 'vagas_incluidas', 'null'::jsonb, 'o membro não vê as vagas incluídas');
select is(public.minha_clinica_equipe() -> 'clinica' -> 'preco_vaga_extra', 'null'::jsonb, 'nem o valor do extra');

-- ── U: plano de clínica sem número ──
select set_config('request.jwt.claims', '{"sub":"d2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d2d2","role":"authenticated"}', true);
select lives_ok($$ insert into _ids select 'U', public.criar_minha_clinica('Clínica do U') $$, 'U cria a clínica');
select is((select limite_profissionais from public.clinicas where dono_user_id = 'd2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d2d2'), 2, 'sem número no plano, a clínica nasce com 2 vagas');
select is((public.minha_clinica_equipe() -> 'clinica' -> 'preco_vaga_extra'), 'null'::jsonb, 'e sem valor de extra');

-- ── K: plano de clínica em teste também vale ──
select set_config('request.jwt.claims', '{"sub":"a3a3a3a3-a3a3-4a3a-8a3a-a3a3a3a3a3a3","role":"authenticated"}', true);
select lives_ok($$ select public.criar_minha_clinica('Clínica do K') $$, 'plano de clínica em teste cria clínica');

-- ── P: plano comum não cria ──
select set_config('request.jwt.claims', '{"sub":"e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2","role":"authenticated"}', true);
select throws_ok($$ select public.criar_minha_clinica('Clínica do P') $$, 'P0001', 'plano_sem_clinica', 'plano comum continua sem clínica');

-- ── Quem define a regra ──
select set_config('request.jwt.claims', '{"sub":"a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2","role":"authenticated"}', true);
select throws_ok($$ select public.admin_definir_regra_clinica('88888888-0000-4000-8000-000000000001', 10, 99.5) $$, '42501', 'so_o_administrador_do_sistema', 'o dono não muda a regra do plano');
select throws_ok($$ select public.admin_planos_clinica() $$, '42501', 'so_o_administrador_do_sistema', 'nem lista os planos de clínica');

select set_config('request.jwt.claims', '{"sub":"f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2","role":"authenticated","email":"rafaelbmocbel@gmail.com","aal":"aal2","amr":[{"method":"totp","timestamp":' || extract(epoch from now())::bigint || '}]}', true);
select throws_ok($$ select public.admin_definir_regra_clinica('88888888-0000-4000-8000-000000000003', 10, 50) $$, 'P0001', 'plano_invalido', 'só vale para plano que inclui clínica');
select throws_ok($$ select public.admin_definir_regra_clinica('99999999-9999-4999-8999-999999999999', 10, 50) $$, 'P0001', 'plano_invalido', 'plano que não existe');
select throws_ok($$ select public.admin_definir_regra_clinica('88888888-0000-4000-8000-000000000001', 0, 50) $$, 'P0001', 'inclusos_invalidos', 'zero incluídos é inválido');
select throws_ok($$ select public.admin_definir_regra_clinica('88888888-0000-4000-8000-000000000001', 501, 50) $$, 'P0001', 'inclusos_invalidos', 'mais de 500 também');
select throws_ok($$ select public.admin_definir_regra_clinica('88888888-0000-4000-8000-000000000001', null, 50) $$, 'P0001', 'inclusos_invalidos', 'sem número também');
select throws_ok($$ select public.admin_definir_regra_clinica('88888888-0000-4000-8000-000000000001', 10, -1) $$, 'P0001', 'valor_invalido', 'valor negativo');
select throws_ok($$ select public.admin_definir_regra_clinica('88888888-0000-4000-8000-000000000001', 10, null) $$, 'P0001', 'valor_invalido', 'sem valor');
select throws_ok($$ select public.admin_definir_regra_clinica('88888888-0000-4000-8000-000000000001', 10, 100001) $$, 'P0001', 'valor_invalido', 'valor absurdo');

select is((select (e ->> 'profissionais_inclusos')::int from jsonb_array_elements(public.admin_planos_clinica()) e where e ->> 'nome' = 'Ensaio clínica 3'), 3, 'a lista mostra os incluídos do plano');
select is((select count(*)::int from jsonb_array_elements(public.admin_planos_clinica()) e where e ->> 'nome' = 'Ensaio comum'), 0, 'e não lista plano sem clínica');

select lives_ok($$ select public.admin_definir_regra_clinica('88888888-0000-4000-8000-000000000001', 10, 99.5) $$, 'define 10 incluídos e R$ 99,50 por extra');
select is((select profissionais_inclusos from public.planos where id = '88888888-0000-4000-8000-000000000001'), 10, 'a regra ficou no plano');

-- ── A regra nova não mexe nas clínicas que já existem ──
select is((select e ->> 'incluidas' from jsonb_array_elements(public.admin_clinicas()) e where e ->> 'dono_email' = 'dono.a@teste.invalid'), '3', 'a clínica do A continua com 3 incluídas');
select is((select e ->> 'vagas' from jsonb_array_elements(public.admin_clinicas()) e where e ->> 'dono_email' = 'dono.a@teste.invalid'), '3', 'e 3 contratadas');
select is((select e ->> 'plano_nome' from jsonb_array_elements(public.admin_clinicas()) e where e ->> 'dono_email' = 'dono.a@teste.invalid'), 'Ensaio clínica 3', 'a visão de cobrança mostra o plano do dono');
select is((select (e ->> 'preco_extra')::numeric from jsonb_array_elements(public.admin_clinicas()) e where e ->> 'dono_email' = 'dono.a@teste.invalid'), 99.5::numeric, 'e o valor do extra vigente');
select is((select e ->> 'plano_nome' from jsonb_array_elements(public.admin_clinicas()) e where e ->> 'dono_email' = 'teste.k@teste.invalid'), 'Ensaio clínica 3', 'o plano em teste também aparece na visão de cobrança');

select lives_ok($$ select public.admin_definir_vagas_clinica((select id from _ids where nome = 'A'), 5) $$, 'o administrador do sistema libera 2 vagas extras');
select is((select (e ->> 'extras')::int from jsonb_array_elements(public.admin_clinicas()) e where e ->> 'dono_email' = 'dono.a@teste.invalid'), 2, 'extras = contratadas - incluídas');
select is((select e ->> 'incluidas' from jsonb_array_elements(public.admin_clinicas()) e where e ->> 'dono_email' = 'dono.a@teste.invalid'), '3', 'as incluídas não mudam ao liberar extras');
select lives_ok($$ select public.admin_definir_vagas_clinica((select id from _ids where nome = 'A'), 2) $$, 'negociado abaixo do que o plano inclui (2 em uso, 2 contratadas)');
select is((select (e ->> 'extras')::int from jsonb_array_elements(public.admin_clinicas()) e where e ->> 'dono_email' = 'dono.a@teste.invalid'), 0, 'abaixo do incluído não existe extra negativo');
select lives_ok($$ select public.admin_definir_vagas_clinica((select id from _ids where nome = 'U'), 2) $$, 'definir o mesmo número não quebra');
select is((select e ->> 'extras' from jsonb_array_elements(public.admin_clinicas()) e where e ->> 'dono_email' = 'sem.numero.u@teste.invalid'), '0', 'sem passar do incluído, não há extra');
select is((select e -> 'preco_extra' from jsonb_array_elements(public.admin_clinicas()) e where e ->> 'dono_email' = 'sem.numero.u@teste.invalid'), 'null'::jsonb, 'e sem valor de extra definido');

-- ── Privilégios ──
reset role;
select throws_ok($$ update public.clinicas set vagas_incluidas = 0 $$, '23514', null, 'a clínica não aceita 0 vagas incluídas');
select ok(not has_function_privilege('authenticated', 'public.clinica_vagas_do_plano(uuid)', 'execute'), 'o app não chama a conta das vagas do plano');
select ok(not has_function_privilege('authenticated', 'public.clinica_preco_vaga_extra(uuid)', 'execute'), 'nem o valor do extra');
select ok(not has_function_privilege('anon', 'public.admin_planos_clinica()', 'execute') and not has_function_privilege('anon', 'public.admin_definir_regra_clinica(uuid, int, numeric)', 'execute'), 'sem login não chega nas funções do administrador do sistema');
select ok(has_function_privilege('authenticated', 'public.admin_planos_clinica()', 'execute') and has_function_privilege('authenticated', 'public.admin_definir_regra_clinica(uuid, int, numeric)', 'execute'), 'logado chega (a trava é o administrador do sistema)');

select * from finish();
rollback;
