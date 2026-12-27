-- Exames e testes num lugar só: o cliente só lê o que o profissional revisou e confirmou para o laudo.
--   T e U = profissionais.  C1 e C2 = clientes com conta no portal (de T).  P1 e P2 = os cadastros deles.
--   P1 tem: E1 liberado no modelo antigo (sem revisão), E2 sem liberar, E3 revisado (linhas misturadas), E4 revisado sem nada para o
--   laudo, E5 com revisão malformada, e notas de análise angular (vídeo com revisão, vídeo sem revisão, foto) mais notas comuns.
begin;
select plan(30);

create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;
create function public._pgtap_afetadas(comando text) returns int language plpgsql as $$
declare n int;
begin
  execute 'with x as (' || comando || ' returning 1) select count(*) from x' into n;
  return n;
end $$;

insert into auth.users (id, email) values
  ('e8a00000-0000-4000-8000-0000000000a1', 'prof.t@teste.invalid'),
  ('e8a00000-0000-4000-8000-0000000000a2', 'prof.u@teste.invalid'),
  ('e8c00000-0000-4000-8000-0000000000c1', 'cliente.1@teste.invalid'),
  ('e8c00000-0000-4000-8000-0000000000c2', 'cliente.2@teste.invalid');
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, user_id, lgpd_versao) values
  ('e8000000-0000-4000-8000-0000000000b1', 'e8a00000-0000-4000-8000-0000000000a1', 'Cliente 01', 'Principal', 'e8c00000-0000-4000-8000-0000000000c1', '1.1'),
  ('e8000000-0000-4000-8000-0000000000b2', 'e8a00000-0000-4000-8000-0000000000a1', 'Cliente 02', 'Outro', 'e8c00000-0000-4000-8000-0000000000c2', '1.1');

insert into public.exames_presenciais (id, paciente_id, terapeuta_id, tipo, data_exame, dados, resumo, visivel_paciente, revisao) values
  ('e8e00000-0000-4000-8000-0000000000e1', 'e8000000-0000-4000-8000-0000000000b1', 'e8a00000-0000-4000-8000-0000000000a1', 'bioimpedancia', '2026-11-18', '{"peso_kg": 68.2}', 'Bioimpedância: peso 68,2 kg', true, null),
  ('e8e00000-0000-4000-8000-0000000000e2', 'e8000000-0000-4000-8000-0000000000b1', 'e8a00000-0000-4000-8000-0000000000a1', 'teste_pisada', '2026-11-18', '{"tipo_arco": "normal"}', 'Teste de pisada', false, null),
  ('e8e00000-0000-4000-8000-0000000000e3', 'e8000000-0000-4000-8000-0000000000b1', 'e8a00000-0000-4000-8000-0000000000a1', 'bioimpedancia', '2026-12-02', '{"segredo": "SEGREDO-NO-DADOS"}', 'resumo interno', true,
   '{"v": 1, "linhas": [
      {"chave": "a", "titulo": "Peso", "texto": "68,2 kg", "usar": true, "laudo": true, "historico": true},
      {"chave": "b", "titulo": "Gordura", "texto": "31,4 %", "usar": true, "laudo": false, "historico": true},
      {"chave": "c", "titulo": "Oculta", "texto": "nao deve sair", "usar": false, "laudo": true, "historico": false},
      {"chave": "d", "titulo": "Vazia", "texto": "   ", "usar": true, "laudo": true, "historico": false},
      {"chave": "e", "titulo": "Água", "texto": "38 L", "usar": true, "laudo": true, "historico": false}]}'),
  ('e8e00000-0000-4000-8000-0000000000e4', 'e8000000-0000-4000-8000-0000000000b1', 'e8a00000-0000-4000-8000-0000000000a1', 'dinamometria', '2026-12-14', '{}', null, false,
   '{"v": 1, "linhas": [{"chave": "a", "titulo": "Extensão", "texto": "28,4 kgf", "usar": true, "laudo": false, "historico": true}]}'),
  ('e8e00000-0000-4000-8000-0000000000e5', 'e8000000-0000-4000-8000-0000000000b1', 'e8a00000-0000-4000-8000-0000000000a1', 'baropodometria', '2026-12-15', '{}', null, true,
   '{"linhas": "isto não é uma lista"}'),
  ('e8e00000-0000-4000-8000-0000000000e6', 'e8000000-0000-4000-8000-0000000000b2', 'e8a00000-0000-4000-8000-0000000000a1', 'teste_pisada', '2026-12-10', '{}', null, false,
   '{"v": 1, "linhas": [{"chave": "a", "titulo": "Pisada", "texto": "neutra", "usar": true, "laudo": true, "historico": false}]}');

insert into public.notas_prontuario (id, paciente_id, terapeuta_id, titulo, descricao, tipo, dados_extras) values
  ('e8f00000-0000-4000-8000-0000000000f1', 'e8000000-0000-4000-8000-0000000000b1', 'e8a00000-0000-4000-8000-0000000000a1', 'Análise angular — marcha por vídeo', 'bruto',
   'analise_angular', '{"metodo": "video_gesto", "revisao": {"v": 1, "linhas": [
      {"chave": "l1", "titulo": "Cadência", "texto": "108 passos por minuto", "usar": true, "laudo": true, "historico": true},
      {"chave": "l2", "titulo": "NOTA-OCULTA", "texto": "só do profissional", "usar": true, "laudo": false, "historico": true}]}}'),
  ('e8f00000-0000-4000-8000-0000000000f2', 'e8000000-0000-4000-8000-0000000000b1', 'e8a00000-0000-4000-8000-0000000000a1', 'Análise angular — vídeo sem revisão', 'bruto',
   'analise_angular', '{"metodo": "video_ponto_a_ponto"}'),
  ('e8f00000-0000-4000-8000-0000000000f3', 'e8000000-0000-4000-8000-0000000000b1', 'e8a00000-0000-4000-8000-0000000000a1', 'Análise angular — foto', 'bruto',
   'analise_angular', '{"esquema": 1, "revisao": {"v": 1, "linhas": [{"chave": "l1", "titulo": "Foto", "texto": "não é vídeo", "usar": true, "laudo": true, "historico": false}]}}'),
  ('e8f00000-0000-4000-8000-0000000000f4', 'e8000000-0000-4000-8000-0000000000b1', 'e8a00000-0000-4000-8000-0000000000a1', 'Evolução comum', 'texto comum', 'evolucao', null),
  ('e8f00000-0000-4000-8000-0000000000f5', 'e8000000-0000-4000-8000-0000000000b1', 'e8a00000-0000-4000-8000-0000000000a1', 'Laudo em revisão', 'hipóteses', 'laudo_postural', '{"esquema": 1}'),
  ('e8f00000-0000-4000-8000-0000000000f6', 'e8000000-0000-4000-8000-0000000000b1', 'e8a00000-0000-4000-8000-0000000000a1', 'Laudo liberado', 'confirmado', 'laudo_postural', '{"esquema": 1, "liberado": {"liberadoEm": "2026-12-20T10:00:00Z", "itens": []}}');

-- A análise em vídeo ganha data fixa: a ordem da lista não pode depender do dia em que o teste roda.
update public.notas_prontuario set created_at = '2026-12-20 12:00:00+00' where id = 'e8f00000-0000-4000-8000-0000000000f1';

-- ═══ 1) Permissões da função ═══
select ok(not has_function_privilege('anon', 'public.exames_liberados_do_cliente()', 'execute'), 'visitante sem login não chama a função dos exames liberados');
select ok(has_function_privilege('authenticated', 'public.exames_liberados_do_cliente()', 'execute'), 'quem entrou chama (o banco só entrega o que é da própria conta)');
select ok(not has_function_privilege('authenticated', 'public._exame_linhas_do_laudo(jsonb)', 'execute'), 'a auxiliar que filtra as linhas não é chamável de fora');

-- ═══ 2) Cliente 1: leitura direta dos exames ═══
select public._pgtap_eu('e8c00000-0000-4000-8000-0000000000c1');
set local role authenticated;
select is((select count(*)::int from public.exames_presenciais), 1, 'o cliente lê direto só 1 exame: o liberado no modelo antigo');
select is((select count(*)::int from public.exames_presenciais where id = 'e8e00000-0000-4000-8000-0000000000e1'), 1, 'o exame antigo já liberado continua visível como estava');
select is((select count(*)::int from public.exames_presenciais where id = 'e8e00000-0000-4000-8000-0000000000e2'), 0, 'exame ainda sem liberar não aparece');
select is((select count(*)::int from public.exames_presenciais where id = 'e8e00000-0000-4000-8000-0000000000e3'), 0, 'exame revisado sai da leitura direta (mesmo com visivel_paciente ligado): só chega pela função');

-- ═══ 3) Cliente 1: o que a função entrega ═══
select is((select count(*)::int from public.exames_liberados_do_cliente()), 2, 'a função entrega 2 itens: o exame revisado e a análise em vídeo revisada');
select is((select array_agg(origem || ':' || id::text) from public.exames_liberados_do_cliente()),
  array['nota:e8f00000-0000-4000-8000-0000000000f1', 'exame:e8e00000-0000-4000-8000-0000000000e3'],
  'do mais recente para o mais antigo: a análise em vídeo (20/12) vem antes do exame (02/12)');
select is((select linhas from public.exames_liberados_do_cliente() where id = 'e8e00000-0000-4000-8000-0000000000e3'),
  '[{"titulo": "Peso", "texto": "68,2 kg"}, {"titulo": "Água", "texto": "38 L"}]'::jsonb,
  'só as linhas usadas E levadas ao laudo, na ordem, só com título e texto (sem a desligada, a só do histórico e a sem texto)');
select is((select origem || ':' || tipo from public.exames_liberados_do_cliente() where id = 'e8f00000-0000-4000-8000-0000000000f1'), 'nota:video', 'a análise em vídeo chega como nota do tipo vídeo');
select is((select linhas from public.exames_liberados_do_cliente() where id = 'e8f00000-0000-4000-8000-0000000000f1'),
  '[{"titulo": "Cadência", "texto": "108 passos por minuto"}]'::jsonb, 'do vídeo, só a linha confirmada para o laudo');
select is((select count(*)::int from public.exames_liberados_do_cliente() r where r::text ~ 'SEGREDO|nao deve sair|NOTA-OCULTA|resumo interno'), 0,
  'nada de dados, resumo interno nem linha não confirmada vaza pela função');
select is((select count(*)::int from public.exames_liberados_do_cliente()
            where id in ('e8e00000-0000-4000-8000-0000000000e4', 'e8e00000-0000-4000-8000-0000000000e5', 'e8f00000-0000-4000-8000-0000000000f2', 'e8f00000-0000-4000-8000-0000000000f3')), 0,
  'sem linha para o laudo, revisão malformada, vídeo sem revisão e análise de foto não saem');
select is((select count(*)::int from public.exames_liberados_do_cliente() where id = 'e8e00000-0000-4000-8000-0000000000e6'), 0, 'o exame de outro cliente não aparece');

-- ═══ 4) Cliente 1: notas do prontuário ═══
select is((select count(*)::int from public.notas_prontuario where tipo = 'analise_angular'), 0, 'o cliente não lê mais as notas de análise angular (foto ou vídeo)');
select is((select count(*)::int from public.notas_prontuario where tipo = 'evolucao'), 1, 'as notas comuns continuam visíveis');
select is((select count(*)::int from public.notas_prontuario where id = 'e8f00000-0000-4000-8000-0000000000f5'), 0, 'laudo postural em revisão continua escondido');
select is((select count(*)::int from public.notas_prontuario where id = 'e8f00000-0000-4000-8000-0000000000f6'), 1, 'laudo postural liberado continua visível');
create temp table _h as select public.meu_historico_clinico() as r;
select is((select jsonb_array_length(r -> 'notas') from _h), 2, 'o download do histórico traz só as 2 notas que o portal mostra');
select is((select jsonb_agg(n ->> 'titulo' order by n ->> 'titulo') from _h, jsonb_array_elements(r -> 'notas') n), '["Evolução comum", "Laudo liberado"]'::jsonb,
  'são a nota comum e o laudo liberado: sem análise angular nem laudo em revisão');
reset role;

-- ═══ 5) Cliente 2 ═══
select public._pgtap_eu('e8c00000-0000-4000-8000-0000000000c2');
set local role authenticated;
select is((select count(*)::int from public.exames_liberados_do_cliente() where id = 'e8e00000-0000-4000-8000-0000000000e6'), 1, 'o outro cliente recebe o exame revisado dele');
select is((select count(*)::int from public.exames_presenciais), 0, 'e não lê direto nenhum exame (o dele é revisado e o do cliente 1 não é dele)');
reset role;

-- ═══ 6) Visitante ═══
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$ select * from public.exames_liberados_do_cliente() $$, '42501', null, 'visitante sem login não consegue chamar a função');
reset role;

-- ═══ 7) Profissionais ═══
select public._pgtap_eu('e8a00000-0000-4000-8000-0000000000a1');
set local role authenticated;
select is((select count(*)::int from public.exames_presenciais where paciente_id = 'e8000000-0000-4000-8000-0000000000b1'), 5, 'o profissional vê todos os exames do cliente, revisados ou não');
select is(public._pgtap_afetadas($$ update public.exames_presenciais set revisao = '{"v": 1, "linhas": []}'::jsonb where id = 'e8e00000-0000-4000-8000-0000000000e2' $$), 1,
  'o profissional grava a revisão do próprio exame');
select throws_ok($$ update public.exames_presenciais set revisao = '[]'::jsonb where id = 'e8e00000-0000-4000-8000-0000000000e2' $$, '23514', null, 'a revisão tem de ser um objeto');
reset role;
select public._pgtap_eu('e8a00000-0000-4000-8000-0000000000a2');
set local role authenticated;
select is((select count(*)::int from public.exames_presenciais where paciente_id = 'e8000000-0000-4000-8000-0000000000b1'), 0, 'outro profissional não vê os exames do cliente');
select is(public._pgtap_afetadas($$ update public.exames_presenciais set revisao = '{"v": 1, "linhas": []}'::jsonb where id = 'e8e00000-0000-4000-8000-0000000000e3' $$), 0,
  'outro profissional não consegue mexer na revisão');
reset role;

-- ═══ 8) Exame novo nasce sem liberar ═══
insert into public.exames_presenciais (id, paciente_id, terapeuta_id, tipo, data_exame)
  values ('e8e00000-0000-4000-8000-0000000000e9', 'e8000000-0000-4000-8000-0000000000b1', 'e8a00000-0000-4000-8000-0000000000a1', 'bioimpedancia', '2026-12-27');
select is((select visivel_paciente from public.exames_presenciais where id = 'e8e00000-0000-4000-8000-0000000000e9'), false, 'um exame novo aguarda a revisão: nasce sem liberar ao cliente');

select * from finish();
rollback;
