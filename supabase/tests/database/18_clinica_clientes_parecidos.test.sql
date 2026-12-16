-- Plano Clínica, etapa 3f: achar clientes da clínica com nome igual ou parecido (aviso de duplicidade e "qual destes?").
--   Clínica 1: A = administrador (atende), B = profissional, R = recepção, M = removido, I = convidado.
--   Clínica 2: E = administrador (NÃO atende), F = profissional.   S = solo.
-- Conferimos: as três funções auxiliares (nomes sem "da/de", uma letra de diferença, comparação) e a função principal com RLS:
-- quem pode chamar, só a clínica de quem chama, só dado administrativo, cada motivo, a ordem, o limite e o "ignorar".
begin;
select plan(95);

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'admin.a@teste.invalid'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'prof.b@teste.invalid'),
  ('70707070-7070-4070-8070-707070707070', 'removido.m@teste.invalid'),
  ('60606060-6060-4060-8060-606060606060', 'convidado.i@teste.invalid'),
  ('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao.r@teste.invalid'),
  ('e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'admin.e@teste.invalid'),
  ('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'prof.f@teste.invalid'),
  ('55555555-5555-4555-8555-555555555555', 'solo.s@teste.invalid');

insert into public.profiles (user_id, nome, sobrenome) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Ana', 'Admin'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Beatriz', 'Lima')
  on conflict (user_id) do update set nome = excluded.nome, sobrenome = excluded.sobrenome;

insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende) values
  ('f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Clínica 1', true, true),
  ('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'Clínica 2', true, false);

insert into public.clinica_membros (id, clinica_id, user_id, papel, status) values
  ('e1000000-0000-4000-8000-0000000000a1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'dono', 'ativo'),
  ('e1000000-0000-4000-8000-0000000000b1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'profissional', 'ativo'),
  ('e1000000-0000-4000-8000-000000000071', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', '70707070-7070-4070-8070-707070707070', 'profissional', 'removido'),
  ('e1000000-0000-4000-8000-000000000061', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', '60606060-6060-4060-8060-606060606060', 'profissional', 'convidado'),
  ('e1000000-0000-4000-8000-0000000000d1', 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1', 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'recepcao', 'ativo'),
  ('e2000000-0000-4000-8000-0000000000e1', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0', 'dono', 'ativo'),
  ('e2000000-0000-4000-8000-0000000000f1', 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'profissional', 'ativo');

-- Clientes da clínica 1. O gatilho põe os nomes em maiúsculo e sem acento; todo cliente de quem atende entra na clínica, tenha aceitado o termo atual ou não.
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, ativo, lgpd_versao, telefone, data_nascimento) values
  ('10000000-0000-4000-8000-000000000001', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Maria', 'Silva', true, '1.1', '61999990001', '1980-05-10'),
  ('10000000-0000-4000-8000-000000000002', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Maria', 'da Silva', true, '1.1', null, null),
  ('10000000-0000-4000-8000-000000000003', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Maria', 'Silva Santos', true, '1.1', null, null),
  ('10000000-0000-4000-8000-000000000004', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Maria Aparecida', 'Silva', true, '1.1', null, null),
  ('10000000-0000-4000-8000-000000000005', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Silva', 'Maria', true, '1.1', null, null),
  ('10000000-0000-4000-8000-000000000006', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Maria', 'Sylva', true, '1.1', null, null),
  ('10000000-0000-4000-8000-000000000007', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Maria', 'Souza', true, '1.1', null, null),
  ('10000000-0000-4000-8000-000000000008', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Mário', 'Silva', true, '1.1', null, null),
  ('10000000-0000-4000-8000-000000000009', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Maria A', 'Silva', true, '1.1', null, null),
  ('10000000-0000-4000-8000-00000000000a', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Ana', '', true, '1.1', null, null),
  ('10000000-0000-4000-8000-00000000000b', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Ana Paula', 'Costa', true, '1.1', null, null),
  ('10000000-0000-4000-8000-00000000000c', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'Maria', 'Silva', false, '1.1', null, null),
  ('10000000-0000-4000-8000-00000000000d', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Maria', 'Silva', true, null, null, null),
  ('10000000-0000-4000-8000-00000000000e', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'João Pedro', 'Souza', true, '1.1', null, null),
  ('10000000-0000-4000-8000-00000000000f', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'João Carlos', 'Souza', true, '1.1', null, null),
  ('10000000-0000-4000-8000-000000000010', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'João P', 'Souza', true, '1.1', null, null),
  ('10000000-0000-4000-8000-000000000011', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Luís', 'Lima', true, '1.1', null, null),
  ('10000000-0000-4000-8000-000000000020', 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', 'Maria', 'Silva', true, '1.1', null, null),
  ('10000000-0000-4000-8000-000000000030', '55555555-5555-4555-8555-555555555555', 'Maria', 'Silva', true, '1.1', null, null);
-- Um cliente de cada motivo para "Zuleica Maria Neves": a ordem alfabética é o contrário da ordem por motivo.
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, ativo, lgpd_versao) values
  ('10000000-0000-4000-8000-000000000040', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Zuleica Maria', 'Neves', true, '1.1'),
  ('10000000-0000-4000-8000-000000000041', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Zuleica', 'Maria Nevez', true, '1.1'),
  ('10000000-0000-4000-8000-000000000042', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Zuleica', 'Neves', true, '1.1'),
  ('10000000-0000-4000-8000-000000000043', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Zuleica M', 'Neves', true, '1.1'),
  ('10000000-0000-4000-8000-000000000044', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Neves', 'Maria Zuleica', true, '1.1');
-- 25 clientes iguais, para o teto de 20 por consulta (nome que nenhum outro teste usa).
insert into public.pacientes (terapeuta_id, nome, sobrenome, ativo, lgpd_versao)
  select 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'Zelia', 'Clamp', true, '1.1' from generate_series(1, 25);

-- ── Nomes sem "da/de/do/das/dos/e" ──
select is(public.clinica_nome_tokens('Maria da Silva'), array['MARIA', 'SILVA'], 'tira "da" e deixa os nomes');
select is(public.clinica_nome_tokens('  JOSÉ   dos  Santos e LIMA '), array['JOSE', 'SANTOS', 'LIMA'], 'tira acento, espaços repetidos, "dos" e "e"');
select is(public.clinica_nome_tokens('de Oliveira Do Carmo das Dores'), array['OLIVEIRA', 'CARMO', 'DORES'], 'tira "de", "do" e "das" em qualquer posição, maiúsculo ou não');
select is(public.clinica_nome_tokens('da de'), '{}'::text[], 'só partículas = nenhum nome');
select is(public.clinica_nome_tokens(null), '{}'::text[], 'nulo = nenhum nome');
select is(public.clinica_nome_tokens(''), '{}'::text[], 'vazio = nenhum nome');
select is(public.clinica_nome_tokens('Dalila'), array['DALILA'], 'nome que começa com "da" não é cortado');

-- ── Uma letra de diferença ──
select ok(public.clinica_uma_edicao('SILVA', 'SILVA'), 'iguais');
select ok(public.clinica_uma_edicao('SILVA', 'SYLVA'), 'uma letra trocada');
select ok(public.clinica_uma_edicao('SILVA', 'SILVAS'), 'uma letra a mais no fim');
select ok(public.clinica_uma_edicao('SILVAS', 'SILVA'), 'uma letra a menos no fim');
select ok(public.clinica_uma_edicao('SILVA', 'ILVA'), 'falta a primeira letra');
select ok(public.clinica_uma_edicao('ILVA', 'SILVA'), 'sobra a primeira letra');
select ok(public.clinica_uma_edicao('SILVA', 'SLVA'), 'falta uma letra no meio');
select ok(public.clinica_uma_edicao('SILVA', 'SIVLA'), 'duas letras vizinhas trocadas de lugar');
select ok(public.clinica_uma_edicao('AB', 'BA'), 'troca de vizinhas num nome de duas letras');
select ok(public.clinica_uma_edicao('', 'A'), 'vazio contra uma letra');
select ok(not public.clinica_uma_edicao('SILVA', 'SOLVE'), 'duas letras trocadas não vale');
select ok(not public.clinica_uma_edicao('SILVA', 'SIL'), 'duas letras a menos não vale');
select ok(not public.clinica_uma_edicao('SILVA', 'ASILVAS'), 'duas letras a mais não vale');
select ok(not public.clinica_uma_edicao('SILVA', 'SLIVE'), 'troca de vizinhas mais outra diferença não vale');
select ok(not public.clinica_uma_edicao('SILVA', 'XSLVA'), 'uma letra que já estava no lugar da outra, mas sem a vizinha trocada, não vale');
select ok(not public.clinica_uma_edicao(null, 'A') and not public.clinica_uma_edicao('A', null), 'nulo nunca é parecido');

-- ── Comparação dos nomes ──
select is(public.clinica_comparar_nomes(array['MARIA', 'SILVA'], array['MARIA', 'SILVA']), 'igual', 'mesmos nomes na mesma ordem');
select is(public.clinica_comparar_nomes(array['SILVA', 'MARIA'], array['MARIA', 'SILVA']), 'outra_ordem', 'mesmos nomes em outra ordem (antes de "um dentro do outro")');
select is(public.clinica_comparar_nomes(array['MARIA', 'SYLVA'], array['MARIA', 'SILVA']), 'grafia_parecida', 'uma letra errada num dos nomes');
select is(public.clinica_comparar_nomes(array['LUIS', 'LIMA'], array['LUIZ', 'LIMA']), 'grafia_parecida', 'nome de 4 letras com uma letra diferente');
select is(public.clinica_comparar_nomes(array['MARIA', 'SILVA', 'SANTOS'], array['MARIA', 'SILVA']), 'nome_a_mais_ou_a_menos', 'nome a mais no fim');
select is(public.clinica_comparar_nomes(array['MARIA', 'SILVA'], array['MARIA', 'APARECIDA', 'SILVA']), 'nome_a_mais_ou_a_menos', 'nome a menos no meio (nos dois sentidos)');
select is(public.clinica_comparar_nomes(array['MARIA', 'APARECIDA', 'SILVA'], array['MARIA', 'A', 'SILVA']), 'iniciais', 'inicial no lugar do nome do meio');
select is(public.clinica_comparar_nomes(array['MARIA', 'A', 'SILVA'], array['MARIA', 'APARECIDA', 'SILVA']), 'iniciais', 'inicial no lugar do nome do meio (outro sentido)');
select is(public.clinica_comparar_nomes(array['MARIA', 'SOUZA'], array['MARIA', 'SILVA']), null, 'sobrenomes diferentes não casam');
select is(public.clinica_comparar_nomes(array['JOAO', 'PEDRO', 'SOUZA'], array['JOAO', 'CARLOS', 'SOUZA']), null, 'primeiro e último iguais com nomes do meio diferentes não casam');
select is(public.clinica_comparar_nomes(array['ANA'], array['ANA', 'PAULA']), null, 'um nome só não casa com quem tem mais nomes');
select is(public.clinica_comparar_nomes(array['ANA'], array['ANA']), 'igual', 'um nome só igual casa');
select is(public.clinica_comparar_nomes(array['ANA', 'LIMA'], array['ANE', 'LIMA']), null, 'nome de 3 letras exige ser igual');
select is(public.clinica_comparar_nomes('{}', array['ANA']), null, 'lista vazia não casa');
select is(public.clinica_comparar_nomes('{}', '{}'), null, 'duas listas vazias não casam');
select is(public.clinica_comparar_nomes(null, array['ANA']), null, 'nulo não casa');
select is(public.clinica_comparar_nomes(array['MARIA', 'A', 'SILVA'], array['MARIA', 'B', 'SILVA']), null, 'iniciais diferentes não casam');
select is(public.clinica_comparar_nomes(array['ANAS', 'LIMA'], array['ANA', 'LIMA']), null, 'nome de 4 letras contra nome de 3 não vale como escrita parecida');
select is(public.clinica_comparar_nomes(array['ANA', 'LIMA'], array['ANAS', 'LIMA']), null, 'nome de 3 letras contra nome de 4 não vale como escrita parecida');
select is(public.clinica_comparar_nomes(array['JOAO', 'P', 'SOUZA'], array['JOSE', 'P', 'SOUZA']), null, 'inicial no meio não faz casar quem tem primeiro nome diferente');
select is(public.clinica_comparar_nomes(array['MARIA', 'A', 'SILVA'], array['MARIA', 'APARECIDA', 'SOUZA']), null, 'inicial no meio não faz casar quem tem último nome diferente');
select is(public.clinica_comparar_nomes(array['MARIA', 'A', 'SILVA'], array['MARIA', 'APARECIDA', 'JOSE', 'SILVA']), null, 'nome do meio que sobra de um lado não casa por iniciais');
select is(public.clinica_comparar_nomes(array['MARIA', 'APARECIDA', 'JOSE', 'SILVA'], array['MARIA', 'A', 'SILVA']), null, 'nome do meio que sobra do outro lado também não casa');

-- ── Permissões ──
select ok(not has_function_privilege('anon', 'public.clinica_clientes_parecidos(text, text, uuid, int)', 'execute'), 'visitante sem login não executa a busca');
select ok(has_function_privilege('authenticated', 'public.clinica_clientes_parecidos(text, text, uuid, int)', 'execute'), 'quem está logado pode chamar (a função confere se é da equipe)');
select ok(not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where p.oid = 'public.clinica_clientes_parecidos(text, text, uuid, int)'::regprocedure and a.grantee = 0), 'PUBLIC não tem EXECUTE na busca');
select ok(not has_function_privilege('authenticated', 'public.clinica_nome_tokens(text)', 'execute')
      and not has_function_privilege('anon', 'public.clinica_nome_tokens(text)', 'execute')
      and not has_function_privilege('authenticated', 'public.clinica_uma_edicao(text, text)', 'execute')
      and not has_function_privilege('anon', 'public.clinica_uma_edicao(text, text)', 'execute')
      and not has_function_privilege('authenticated', 'public.clinica_comparar_nomes(text[], text[])', 'execute')
      and not has_function_privilege('anon', 'public.clinica_comparar_nomes(text[], text[])', 'execute'), 'as três funções auxiliares são só de uso interno');
select ok(not (select proargnames && array['queixa_principal', 'condicoes_preexistentes', 'medicamentos_uso', 'alergias', 'cpf', 'email', 'observacoes', 'portal_token', 'endereco']
               from pg_proc where proname = 'clinica_clientes_parecidos' and pronamespace = 'public'::regnamespace), 'a busca não leva nenhum campo clínico nem documento');

-- ── Quem não pode chamar ──
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$ select * from public.clinica_clientes_parecidos('Maria', 'Silva') $$, '42501', null, 'visitante sem login é barrado');
reset role;
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select * from public.clinica_clientes_parecidos('Maria', 'Silva') $$, '42501', 'so_equipe_da_clinica', 'sessão sem identificação é barrada');
reset role;
select set_config('request.jwt.claims', '{"sub":"55555555-5555-4555-8555-555555555555","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select * from public.clinica_clientes_parecidos('Maria', 'Silva') $$, '42501', 'so_equipe_da_clinica', 'quem atende sozinho (sem clínica) é barrado');
reset role;
select set_config('request.jwt.claims', '{"sub":"70707070-7070-4070-8070-707070707070","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select * from public.clinica_clientes_parecidos('Maria', 'Silva') $$, '42501', 'so_equipe_da_clinica', 'profissional removido da clínica é barrado');
reset role;
select set_config('request.jwt.claims', '{"sub":"60606060-6060-4060-8060-606060606060","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select * from public.clinica_clientes_parecidos('Maria', 'Silva') $$, '42501', 'so_equipe_da_clinica', 'convidado que ainda não aceitou é barrado');
reset role;

-- ── O administrador, a recepção e o profissional da clínica 1 ──
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1","role":"authenticated"}', true);
set local role authenticated;
select is(array(select right(id::text, 2) from public.clinica_clientes_parecidos('Maria', 'Silva')),
  array['02', '01', '0c', '0d', '06', '08', '03', '09', '04', '05'],
  'Maria Silva: os iguais primeiro, depois escrita parecida, nome a mais ou a menos e outra ordem (cada grupo por nome)');
select is((select count(*)::int from public.clinica_clientes_parecidos('Maria', 'Silva') where id = '10000000-0000-4000-8000-00000000000d'), 1, 'cliente que ainda não aceitou o termo atual também está na clínica e aparece (o aceite só abre o prontuário para a equipe)');
select is((select count(*)::int from public.clinica_clientes_parecidos('Maria', 'Silva') where id in ('10000000-0000-4000-8000-000000000020', '10000000-0000-4000-8000-000000000030')), 0, 'cliente de outra clínica e cliente de quem atende sozinho não aparecem');
select is((select count(*)::int from public.clinica_clientes_parecidos('Maria', 'Silva') where id = '10000000-0000-4000-8000-000000000007'), 0, 'sobrenome diferente (Souza) não aparece');
select is((select motivo from public.clinica_clientes_parecidos('Maria', 'Silva') where id = '10000000-0000-4000-8000-000000000002'), 'igual', '"Maria da Silva" é igual a "Maria Silva"');
select is((select nivel from public.clinica_clientes_parecidos('Maria', 'Silva') where id = '10000000-0000-4000-8000-000000000002'), 'igual', 'o nível do igual é "igual"');
select is((select nivel from public.clinica_clientes_parecidos('Maria', 'Silva') where id = '10000000-0000-4000-8000-000000000006'), 'parecido', 'o nível dos outros é "parecido"');
select is((select motivo from public.clinica_clientes_parecidos('Maria', 'Silva') where id = '10000000-0000-4000-8000-000000000005'), 'outra_ordem', '"Silva Maria" é a mesma pessoa em outra ordem');
select is((select motivo from public.clinica_clientes_parecidos('Maria', 'Silva') where id = '10000000-0000-4000-8000-000000000008'), 'grafia_parecida', '"Mário Silva" tem escrita parecida (cabe ao humano decidir)');
select is((select motivo from public.clinica_clientes_parecidos('Maria', 'Silva') where id = '10000000-0000-4000-8000-000000000003'), 'nome_a_mais_ou_a_menos', '"Maria Silva Santos" tem um nome a mais');
select is((select ativo from public.clinica_clientes_parecidos('Maria', 'Silva') where id = '10000000-0000-4000-8000-00000000000c'), false, 'cliente inativo também aparece, marcado como inativo');
select is((select row(nome, sobrenome, telefone, data_nascimento, ativo, profissional_nome)::text from public.clinica_clientes_parecidos('Maria', 'Silva') where id = '10000000-0000-4000-8000-000000000001'),
  '(MARIA,SILVA,61999990001,1980-05-10,t,"Beatriz Lima")', 'devolve os dados administrativos para a recepção diferenciar as pessoas');
select is(array(select right(id::text, 2) from public.clinica_clientes_parecidos('MARIA DA SILVA')),
  array(select right(id::text, 2) from public.clinica_clientes_parecidos('Maria', 'Silva')), 'o nome inteiro num campo só dá o mesmo resultado');
select is(array(select right(id::text, 2) from public.clinica_clientes_parecidos('  maría ', ' SÍLVA ')),
  array(select right(id::text, 2) from public.clinica_clientes_parecidos('Maria', 'Silva')), 'maiúsculas, acentos e espaços não mudam o resultado');
select is(array(select right(id::text, 2) from public.clinica_clientes_parecidos('Maria', 'Silva', '10000000-0000-4000-8000-000000000001')),
  array['02', '0c', '0d', '06', '08', '03', '09', '04', '05'], 'ignorar o próprio cliente (ao editar) tira só ele');
select is(array(select right(id::text, 2) from public.clinica_clientes_parecidos('Maria', 'Silva', null, 3)), array['02', '01', '0c'], 'o limite corta no número pedido');
select is((select count(*)::int from public.clinica_clientes_parecidos('Maria', 'Silva', null, 0)), 1, 'limite zero vale um');
select is((select count(*)::int from public.clinica_clientes_parecidos('Zelia', 'Clamp', null, null)), 10, 'limite nulo vale o padrão (10)');
select is((select count(*)::int from public.clinica_clientes_parecidos('Zelia', 'Clamp', null, 100)), 20, 'o teto é 20 por consulta');
select is((select count(*)::int from public.clinica_clientes_parecidos('Zelia', 'Clamp')), 10, 'o padrão é 10');
select is(array(select right(id::text, 2) from public.clinica_clientes_parecidos('Joao Pedro Souza')), array['0e', '10'], '"João Pedro Souza": o igual e o "João P Souza"; "João Carlos Souza" não');
select is((select motivo from public.clinica_clientes_parecidos('Joao Pedro Souza') where id = '10000000-0000-4000-8000-000000000010'), 'iniciais', 'a inicial no lugar do nome do meio');
select is((select motivo from public.clinica_clientes_parecidos('Maria Aparecida Silva') where id = '10000000-0000-4000-8000-000000000009'), 'iniciais', '"Maria A Silva" casa com "Maria Aparecida Silva"');
select is((select motivo from public.clinica_clientes_parecidos('Maria Aparecida Silva') where id = '10000000-0000-4000-8000-000000000004'), 'igual', '"Maria Aparecida Silva" é igual');
select is((select motivo from public.clinica_clientes_parecidos('Maria Aparecida Silva') where id = '10000000-0000-4000-8000-000000000001'), 'nome_a_mais_ou_a_menos', '"Maria Silva" tem um nome a menos');
select is(array(select right(id::text, 2) from public.clinica_clientes_parecidos('Luiz', 'Lima')), array['11'], '"Luiz Lima" acha "Luís Lima"');
select is(array(select right(id::text, 2) from public.clinica_clientes_parecidos('Ana')), array['0a'], 'um nome só ("Ana") acha só quem tem exatamente esse nome, não "Ana Paula Costa"');
select is(array(select right(id::text, 2) from public.clinica_clientes_parecidos('Zuleica Maria Neves')), array['40', '41', '42', '43', '44'],
  'a ordem segue o motivo (igual, escrita parecida, nome a mais, inicial, outra ordem) e não a ordem alfabética');
select is(array(select motivo from public.clinica_clientes_parecidos('Zuleica Maria Neves')),
  array['igual', 'grafia_parecida', 'nome_a_mais_ou_a_menos', 'iniciais', 'outra_ordem'], 'cada um dos cinco motivos aparece com o nome certo');
select is((select cadastro_status from public.clinica_clientes_parecidos('Maria', 'Silva') where id = '10000000-0000-4000-8000-000000000001'), 'completo', 'devolve a situação do cadastro');
select is((select count(*)::int from public.clinica_clientes_parecidos('')), 0, 'nome em branco não acha ninguém');
select is((select count(*)::int from public.clinica_clientes_parecidos(null, null)), 0, 'nome nulo não acha ninguém');
select is((select count(*)::int from public.clinica_clientes_parecidos('da de', 'dos')), 0, 'só "da de dos" não acha ninguém');
reset role;

select set_config('request.jwt.claims', '{"sub":"d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0","role":"authenticated"}', true);
set local role authenticated;
select is(array(select right(id::text, 2) from public.clinica_clientes_parecidos('Maria', 'Silva')),
  array['02', '01', '0c', '0d', '06', '08', '03', '09', '04', '05'], 'a recepção também usa a busca');
reset role;

select set_config('request.jwt.claims', '{"sub":"b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1","role":"authenticated"}', true);
set local role authenticated;
select is(array(select right(id::text, 2) from public.clinica_clientes_parecidos('Maria', 'Silva')),
  array['02', '01', '0c', '0d', '06', '08', '03', '09', '04', '05'], 'o profissional da clínica vê os mesmos, inclusive o "Mário Silva" que é cliente do administrador (atendimento interdisciplinar)');
reset role;

-- ── Clínica 2 ──
select set_config('request.jwt.claims', '{"sub":"e0e0e0e0-e0e0-4e0e-8e0e-e0e0e0e0e0e0","role":"authenticated"}', true);
set local role authenticated;
select is(array(select right(id::text, 2) from public.clinica_clientes_parecidos('Maria', 'Silva')), array['20'], 'o administrador da clínica 2 (mesmo sem atender) só vê a própria clínica');
select is((select count(*)::int from public.clinica_clientes_parecidos('Maria', 'Silva') where id = '10000000-0000-4000-8000-000000000020' and profissional_nome is null), 1, 'cliente de profissional sem perfil aparece com o nome do profissional em branco');
reset role;
select set_config('request.jwt.claims', '{"sub":"f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0","role":"authenticated"}', true);
set local role authenticated;
select is(array(select right(id::text, 2) from public.clinica_clientes_parecidos('Maria', 'Silva')), array['20'], 'o profissional da clínica 2 só vê a própria clínica');
select is((select count(*)::int from public.clinica_clientes_parecidos('Zelia', 'Clamp')), 0, 'e não vê os clientes da clínica 1');
reset role;

select * from finish();
rollback;
