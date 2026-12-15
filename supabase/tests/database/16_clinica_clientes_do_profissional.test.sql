-- Plano Clínica, etapa 3c: lista dos clientes de um profissional para o administrador escolher quais passar.
--   Clínica 1: A = administrador (atende), B e C = profissionais, R = recepção.   Clínica 2: E = administrador, F = profissional.   S = solo.
-- Conferimos, com RLS valendo: só o administrador chama; a lista é a mesma que clinica_passar_clientes aceitaria; só o cadastro
-- administrativo (sem campo clínico); busca por nome e telefone; paginação com teto de 200; consultas futuras com cliente por cliente.
begin;
select plan(43);

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'admin.a@teste.invalid'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'prof.b@teste.invalid'),
  ('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'prof.c@teste.invalid'),
  ('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao.r@teste.invalid'),
  ('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'admin.e@teste.invalid'),
  ('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'prof.f@teste.invalid'),
  ('55555555-5555-4555-8555-555555555555', 'solo.s@teste.invalid');

insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende) values
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Clínica 1', true, true),
  ('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'Clínica 2', true, true);

-- Clientes pessoais, de antes da clínica (sem carimbo): o do A e o do B.
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, lgpd_versao) values
  ('10000000-0000-4000-8000-0000000000a3', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Pessoal', 'do A', '1.1'),
  ('10000000-0000-4000-8000-0000000000b4', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Pessoal', 'do B', '1.1');

insert into public.clinica_membros (id, clinica_id, user_id, papel, status) values
  ('e1000000-0000-4000-8000-0000000000a1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'dono', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000b1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'profissional', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000c1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'profissional', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000d1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao', 'ativo'),
  ('e2000000-0000-4000-8000-0000000000e1', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'dono', 'ativo'),
  ('e2000000-0000-4000-8000-0000000000f1', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'profissional', 'ativo');

create function public._pgtap_contar(tabela text, filtro text) returns int language plpgsql as $$
declare n int;
begin
  execute format('select count(*) from public.%I where %s', tabela, filtro) into n;
  return n;
end $$;

-- Clientes da clínica (o carimbo é posto pelo gatilho a partir do responsável). Os nomes são guardados em maiúsculas, sem acento.
-- Os do B entram fora de ordem alfabética, para a ordenação da lista ser provada.
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, telefone, ativo, lgpd_versao) values
  ('10000000-0000-4000-8000-0000000000b3', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Carla', 'Dias', null, false, '1.1'),
  ('10000000-0000-4000-8000-0000000000b1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Ana', 'Lima', '(11) 98888-7777', true, '1.1'),
  ('10000000-0000-4000-8000-0000000000b2', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Bruno', 'Souza', '(11) 97777-6666', true, '1.1'),
  ('10000000-0000-4000-8000-0000000000a1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Elisa', 'Prado', null, true, '1.1'),
  ('10000000-0000-4000-8000-0000000000c1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'Daniel', 'Rocha', null, true, '1.1'),
  ('10000000-0000-4000-8000-0000000000f1', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'Cliente', 'do F', null, true, '1.1'),
  ('10000000-0000-4000-8000-000000000051', '55555555-5555-4555-8555-555555555555', 'Cliente', 'do S', null, true, '1.1');
-- O C tem mais de 200 clientes (para provar o teto da página).
insert into public.pacientes (terapeuta_id, nome, sobrenome, lgpd_versao)
  select 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'Massa', lpad(g::text, 4, '0'), '1.1' from generate_series(1, 205) g;

-- Consultas da Ana (cliente b1) com o B: futura (conta), futura cancelada, passada; e uma futura com o C (não conta para o B).
insert into public.agendamentos (id, terapeuta_id, paciente_id, titulo, data_inicio, data_fim, status) values
  ('a0000000-0000-4000-8000-0000000000b1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 'Ana futura', now() + interval '3 days', now() + interval '3 days 1 hour', 'confirmado'),
  ('a0000000-0000-4000-8000-0000000000b2', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 'Ana cancelada', now() + interval '4 days', now() + interval '4 days 1 hour', 'cancelado'),
  ('a0000000-0000-4000-8000-0000000000b3', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '10000000-0000-4000-8000-0000000000b1', 'Ana passada', now() - interval '3 days', now() - interval '3 days' + interval '1 hour', 'concluido'),
  ('a0000000-0000-4000-8000-0000000000c2', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', '10000000-0000-4000-8000-0000000000b1', 'Ana com o C', now() + interval '5 days', now() + interval '5 days 1 hour', 'confirmado'),
  ('a0000000-0000-4000-8000-0000000000a1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '10000000-0000-4000-8000-0000000000a3', 'A com o pessoal dele', now() + interval '6 days', now() + interval '6 days 1 hour', 'confirmado');

-- ── Permissões ──
select ok(not has_function_privilege('anon', 'public.clinica_clientes_do_profissional(uuid, text, int, int)', 'execute'), 'visitante sem login não executa a lista');
select ok(has_function_privilege('authenticated', 'public.clinica_clientes_do_profissional(uuid, text, int, int)', 'execute'), 'quem está logado pode chamar (a função confere se é o administrador)');
select ok(not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where p.oid = 'public.clinica_clientes_do_profissional(uuid, text, int, int)'::regprocedure and a.grantee = 0), 'PUBLIC não tem EXECUTE na lista');
select ok(not (select proargnames && array['alergias', 'historico_clinico', 'queixa_principal', 'historia_atual', 'medicamentos_uso', 'cpf', 'email', 'cassi_diagnostico'] from pg_proc where proname = 'clinica_clientes_do_profissional' and pronamespace = 'public'::regnamespace), 'a lista não leva campo clínico, CPF nem e-mail');

-- ── Quem NÃO pode listar ──
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$ select * from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1') $$, '42501', null, 'visitante sem login é barrado');
reset role;
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select * from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1') $$, '42501', 'so_o_administrador', 'sessão sem identificação é barrada dentro da função');
reset role;
select set_config('request.jwt.claims', '{"sub":"b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select * from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1') $$, '42501', 'so_o_administrador', 'profissional não lista nem os próprios clientes por aqui');
reset role;
select set_config('request.jwt.claims', '{"sub":"d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select * from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1') $$, '42501', 'so_o_administrador', 'recepção não lista');
reset role;
select set_config('request.jwt.claims', '{"sub":"55555555-5555-4555-8555-555555555555","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select * from public.clinica_clientes_do_profissional('55555555-5555-4555-8555-555555555555') $$, '42501', 'so_o_administrador', 'quem atende sozinho não é administrador de clínica');
reset role;

-- ── O administrador lista ──
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select * from public.clinica_clientes_do_profissional(null) $$, 'P0001', 'valor_invalido', 'sem dizer de quem');
select is((select count(*)::int from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1')), 3, 'o B tem 3 clientes na clínica (o pessoal dele fica de fora)');
select is((select string_agg(nome, ',' order by nome) from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1')), 'ANA,BRUNO,CARLA', 'são os do B');
select is((select array_agg(nome) from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1')), array['ANA', 'BRUNO', 'CARLA'], 'em ordem de nome');
select is((select telefone from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1') where nome = 'ANA'), '(11) 98888-7777', 'o cadastro traz o telefone');
select is((select ativo from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1') where nome = 'CARLA'), false, 'e se o cliente está ativo');
select is((select consultas_futuras from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1') where nome = 'ANA'), 1, 'a Ana tem 1 consulta futura com o B (sem a cancelada, a passada e a que é com o C)');
select is((select consultas_futuras from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1') where nome = 'BRUNO'), 0, 'o Bruno não tem consulta');
select is((select count(*)::int from public.clinica_clientes_do_profissional('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1')), 2, 'do administrador vêm os da clínica e o pessoal que ainda não estava nela');
select is((select consultas_futuras from public.clinica_clientes_do_profissional('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1') where nome = 'PESSOAL'), 1, 'com a consulta futura do cliente pessoal');
select is((select count(*)::int from public.clinica_clientes_do_profissional('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0')), 0, 'cliente de profissional de outra clínica não aparece');
select is((select count(*)::int from public.clinica_clientes_do_profissional('55555555-5555-4555-8555-555555555555')), 0, 'nem o de quem atende sozinho');
select is((select count(*)::int from public.clinica_clientes_do_profissional('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0')), 0, 'a recepção não tem cliente');

-- Busca
select is((select count(*)::int from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'ana')), 1, 'a busca acha por parte do nome, sem se enganar com maiúscula');
select is((select count(*)::int from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'sOuZá')), 1, 'e pelo sobrenome, sem se enganar com acento');
select is((select count(*)::int from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'daniel')), 0, 'a busca só olha os clientes do profissional escolhido');
select is((select count(*)::int from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '8888')), 1, 'e acha pelo telefone');
select is((select count(*)::int from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '88')), 0, 'com menos de 4 dígitos o telefone não entra na busca');
select is((select count(*)::int from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', '   ')), 3, 'busca em branco lista todos');

-- Paginação
select is((select count(*)::int from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', null, 2, 0)), 2, 'a primeira página respeita o limite');
select is((select nome from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', null, 1, 1)), 'BRUNO', 'a segunda página começa no segundo cliente');
select is((select count(*)::int from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', null, 0, 0)), 1, 'limite zero vira 1');
select is((select count(*)::int from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', null, -5, 0)), 1, 'limite negativo vira 1');
select is((select count(*)::int from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', null, null, null)), 3, 'sem limite nem deslocamento usa o padrão');
select is((select nome from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', null, 1, -3)), 'ANA', 'deslocamento negativo vira zero');
select is((select count(*)::int from public.clinica_clientes_do_profissional('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', null, 1000, 0)), 200, 'a página nunca passa de 200');
select is((select count(*)::int from public.clinica_clientes_do_profissional('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', null, 1000, 200)), 6, 'e a página seguinte traz o restante (206 no total)');
reset role;

-- ── Administrador de outra clínica não vê esta ──
select set_config('request.jwt.claims', '{"sub":"e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1')), 0, 'o administrador da clínica 2 não lista clientes do B');
select is((select count(*)::int from public.clinica_clientes_do_profissional('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1')), 0, 'nem os do administrador da clínica 1 (o pessoal só aparece para o próprio dono)');
select is((select count(*)::int from public.clinica_clientes_do_profissional('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0')), 1, 'e lista os da própria clínica');
reset role;

-- ── A lista é o que a passagem aceita, e o resumo bate com o que vai junto ──
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
create temp table _lista on commit drop as
  select array_agg(id) as ids, sum(consultas_futuras)::int as consultas from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
grant select on _lista to authenticated;
select is(public.clinica_passar_clientes('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', (select ids from _lista)),
  jsonb_build_object('clientes', 3, 'consultas', (select consultas from _lista), 'sem_termo', 0), 'passar exatamente os clientes da lista leva todos e as consultas que a lista mostrava');
select is((select count(*)::int from public.clinica_clientes_do_profissional('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1')), 0, 'depois, o B não tem mais clientes da clínica');
select is((select count(*)::int from public.clinica_clientes_do_profissional('c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0', 'ana')), 1, 'e a Ana aparece na lista do C');
select lives_ok($$ select public.clinica_passar_clientes('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', (select array_agg(id) from public.clinica_clientes_do_profissional('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'))) $$, 'a lista do administrador (com o pessoal dele) também é aceita pela passagem');
reset role;

select * from finish();
rollback;
