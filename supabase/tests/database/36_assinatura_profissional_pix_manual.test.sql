-- Assinatura do profissional por Pix, ativada à mão (pedidos_pagamento_plano, config_pix_plataforma, comprovantes).
--   A, B, C, D = profissionais. ADM = administrador do sistema (a função eh_super_admin é trocada só dentro desta transação).
begin;
select plan(75);

create or replace function public.eh_super_admin() returns boolean language sql stable as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'adm@teste.invalid' $$;

create function public._pgtap_eu(quem uuid, email text default null) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated', 'email', email,
    'aal', case when email is null then 'aal1' else 'aal2' end,
    'amr', case when email is null then '[]'::json else json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)) end)::text, true) $$;

insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'a@teste.invalid'),
  ('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1', 'b@teste.invalid'),
  ('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', 'c@teste.invalid'),
  ('d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1', 'd@teste.invalid'),
  ('ad000000-0000-4000-8000-0000000000ad', 'adm@teste.invalid');
delete from public.assinaturas where user_id in (select id from auth.users where email like '%@teste.invalid');
update public.planos set ativo = false where id not in ('99999999-0000-4000-8000-000000000001', '99999999-0000-4000-8000-000000000002', '99999999-0000-4000-8000-000000000003', '99999999-0000-4000-8000-000000000004');
insert into public.planos (id, nome, modulos, preco_mensal, ativo, ordem, profissionais_inclusos, preco_profissional_extra) values
  ('99999999-0000-4000-8000-000000000001', 'Ensaio Essencial', '["agenda","pacientes","myid"]'::jsonb, 197, true, 91, null, null),
  ('99999999-0000-4000-8000-000000000002', 'Ensaio Profissional', '["agenda","pacientes","myid","crm"]'::jsonb, 347, true, 92, null, null),
  ('99999999-0000-4000-8000-000000000003', 'Ensaio Clinica', '["agenda","pacientes","multi_profissional"]'::jsonb, 397, true, 93, 20, 197)
on conflict (id) do update set ativo = true, preco_mensal = excluded.preco_mensal, profissionais_inclusos = excluded.profissionais_inclusos;
insert into public.planos (id, nome, modulos, preco_mensal, ativo, ordem) values
  ('99999999-0000-4000-8000-000000000004', 'Ensaio Multi sem vagas', '["agenda","multi_profissional"]'::jsonb, 300, true, 94),
  ('99999999-0000-4000-8000-000000000009', 'Ensaio Inativo', '["agenda"]'::jsonb, 100, false, 99);

insert into storage.objects (bucket_id, name, owner) values
  ('comprovantes-assinatura', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1/pix-a.png', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'),
  ('comprovantes-assinatura', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1/pix-b.pdf', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');

-- ══ 1) Estrutura e permissões ══
select ok((select relrowsecurity from pg_class where oid = 'public.config_pix_plataforma'::regclass), 'config_pix_plataforma tem RLS ligada');
select ok((select relrowsecurity from pg_class where oid = 'public.pedidos_pagamento_plano'::regclass), 'pedidos_pagamento_plano tem RLS ligada');
select ok(not has_table_privilege('anon', 'public.config_pix_plataforma', 'select')
      and not has_table_privilege('authenticated', 'public.config_pix_plataforma', 'select')
      and not has_table_privilege('authenticated', 'public.config_pix_plataforma', 'insert'),
  'ninguém lê nem grava a chave Pix direto na tabela');
select ok(not has_table_privilege('anon', 'public.pedidos_pagamento_plano', 'select'), 'visitante sem login não lê os pedidos');
select ok(not has_table_privilege('authenticated', 'public.pedidos_pagamento_plano', 'insert')
      and not has_table_privilege('authenticated', 'public.pedidos_pagamento_plano', 'update')
      and not has_table_privilege('authenticated', 'public.pedidos_pagamento_plano', 'delete'),
  'quem entrou não grava pedido direto: só pela função');
select ok(not has_function_privilege('anon', 'public.avisar_pagamento_plano(uuid, text, boolean, text)', 'execute')
      and not has_function_privilege('anon', 'public.pix_para_assinatura()', 'execute')
      and not has_function_privilege('anon', 'public.admin_confirmar_pagamento_plano(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.admin_recusar_pagamento_plano(uuid, text)', 'execute')
      and not has_function_privilege('anon', 'public.admin_pagamentos_plano()', 'execute')
      and not has_function_privilege('anon', 'public.admin_definir_pix(text, text, text)', 'execute')
      and not has_function_privilege('anon', 'public.admin_pix_config()', 'execute'),
  'visitante sem login não chama nenhuma função de assinatura');
select ok((select not public from storage.buckets where id = 'comprovantes-assinatura'), 'a pasta de comprovantes é privada');

-- ══ 2) Antes de o administrador configurar o Pix ══
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select is(public.pix_para_assinatura(), null::jsonb, 'sem chave configurada o profissional recebe nulo');
select throws_ok($$ select public.avisar_pagamento_plano('99999999-0000-4000-8000-000000000001', 'mensal', true) $$,
  'P0001', 'pix_nao_configurado', 'sem chave Pix configurada não dá para avisar pagamento');
select throws_ok($$ select public.admin_definir_pix('chave-falsa', 'EMPRESA TESTE', 'SAO PAULO') $$,
  '42501', null, 'profissional comum não grava a chave Pix');
select throws_ok($$ select public.admin_pix_config() $$, '42501', null, 'profissional comum não lê a configuração do administrador');

-- ══ 3) O administrador configura ══
select public._pgtap_eu('ad000000-0000-4000-8000-0000000000ad', 'adm@teste.invalid');
select lives_ok($$ select public.admin_definir_pix('  chave-de-teste-123  ', 'EMPRESA TESTE', 'SAO PAULO') $$, 'o administrador grava a chave');
select is((select public.admin_pix_config() ->> 'chave'), 'chave-de-teste-123', 'a chave é guardada sem espaços nas pontas');
select throws_ok($$ select public.admin_definir_pix('', 'EMPRESA TESTE', 'SAO PAULO') $$, 'P0001', 'chave_invalida', 'chave vazia é recusada');
select throws_ok($$ select public.admin_definir_pix('x', repeat('N', 26), 'SAO PAULO') $$, 'P0001', 'recebedor_invalido', 'nome do recebedor com mais de 25 letras é recusado');
select lives_ok($$ select public.admin_definir_pix('chave-de-teste-123', 'EMPRESA TESTE', 'SAO PAULO') $$, 'gravar de novo troca a linha única');
reset role;
select is((select count(*)::int from public.config_pix_plataforma), 1, 'continua uma linha só de configuração');

select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select is((select public.pix_para_assinatura() ->> 'recebedor'), 'EMPRESA TESTE', 'o profissional lê só o necessário para pagar');

-- ══ 4) O profissional A avisa o pagamento ══
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
select throws_ok($$ select public.avisar_pagamento_plano('99999999-0000-4000-8000-000000000001', 'mensal', false) $$,
  'P0001', 'termos_nao_aceitos', 'sem aceitar os termos não avisa');
select throws_ok($$ select public.avisar_pagamento_plano('99999999-0000-4000-8000-000000000001', 'semestral', true) $$,
  'P0001', 'periodo_invalido', 'período que não existe é recusado');
select throws_ok($$ select public.avisar_pagamento_plano('99999999-0000-4000-8000-000000000003', 'mensal', true) $$,
  'P0001', 'plano_de_clinica', 'plano de clínica não se compra por aqui');
select throws_ok($$ select public.avisar_pagamento_plano('99999999-0000-4000-8000-000000000004', 'mensal', true) $$,
  'P0001', 'plano_de_clinica', 'plano com módulo multi-profissional também não se compra por aqui');
select throws_ok($$ select public.avisar_pagamento_plano('99999999-0000-4000-8000-000000000009', 'mensal', true) $$,
  'P0001', 'plano_invalido', 'plano inativo é recusado');
select throws_ok($$ select public.avisar_pagamento_plano('99999999-0000-4000-8000-000000000001', 'mensal', true, 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1/pix-b.pdf') $$,
  'P0001', 'comprovante_invalido', 'comprovante da pasta de outra pessoa é recusado');
select throws_ok($$ select public.avisar_pagamento_plano('99999999-0000-4000-8000-000000000001', 'mensal', true, 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1/nao-existe.png') $$,
  'P0001', 'comprovante_invalido', 'comprovante que não foi enviado é recusado');
select lives_ok($$ select public.avisar_pagamento_plano('99999999-0000-4000-8000-000000000001', 'mensal', true, 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1/pix-a.png') $$,
  'A avisa o pagamento do plano mensal com comprovante');
select is((select valor from public.pedidos_pagamento_plano where user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'), 197.00::numeric, 'o valor vem do plano: R$ 197');
select is((select status from public.pedidos_pagamento_plano where user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'), 'aguardando', 'o pedido nasce aguardando');
select throws_ok($$ select public.avisar_pagamento_plano('99999999-0000-4000-8000-000000000001', 'mensal', true) $$,
  'P0001', 'ja_ha_pagamento_aguardando', 'não dá para ter dois avisos aguardando');
select throws_ok($$ insert into public.pedidos_pagamento_plano (user_id, plano_id, periodo, valor) values ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', '99999999-0000-4000-8000-000000000001', 'mensal', 1) $$,
  '42501', null, 'insert direto na tabela é recusado');
select throws_ok($$ select public.admin_confirmar_pagamento_plano((select id from public.pedidos_pagamento_plano limit 1)) $$,
  '42501', null, 'o próprio profissional não confirma o pagamento');

-- B avisa o plano anual e não enxerga o pedido de A
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
select lives_ok($$ select public.avisar_pagamento_plano('99999999-0000-4000-8000-000000000002', 'anual', true) $$, 'B avisa o plano anual');
select is((select valor from public.pedidos_pagamento_plano where user_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'), 3470.00::numeric, 'anual = 10 meses: R$ 3.470');
select is((select count(*)::int from public.pedidos_pagamento_plano), 1, 'B vê só o próprio pedido');
select throws_ok($$ select public.admin_pagamentos_plano() $$, '42501', null, 'B não vê a fila do administrador');

-- ══ 5) O administrador confirma A (1ª compra) ══
select public._pgtap_eu('ad000000-0000-4000-8000-0000000000ad', 'adm@teste.invalid');
select is(jsonb_array_length(public.admin_pagamentos_plano()), 2, 'o administrador vê os 2 pedidos aguardando');
select ok((select (e ->> 'comprovante_path') is not null from jsonb_array_elements(public.admin_pagamentos_plano()) e where e ->> 'email' = 'a@teste.invalid'),
  'a fila mostra o comprovante anexado de A');
select ok(fim between now() + interval '1 month' - interval '1 minute' and now() + interval '1 month' + interval '1 minute',
  'a 1ª compra mensal vale 1 mês a partir de agora')
  from (select public.admin_confirmar_pagamento_plano((select id from public.pedidos_pagamento_plano where user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1' and status = 'aguardando')) as fim) c;
reset role;
select is((select status || '/' || origem from public.assinaturas where user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'), 'ativa/pix_manual', 'a assinatura nasce ativa, origem pix_manual');
select is((select status from public.pedidos_pagamento_plano where user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'), 'confirmado', 'o pedido fica confirmado');
select ok((select assinatura_id is not null and decidido_por is not null from public.pedidos_pagamento_plano where user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'), 'o pedido guarda quem decidiu e qual assinatura saiu dele');
select is((select count(*)::int from public.notificacoes where terapeuta_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1' and tipo = 'assinatura'), 1, 'A recebe um aviso no app');
select is((select rota from public.notificacoes where terapeuta_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1' and tipo = 'assinatura'), '/configuracoes?secao=ia', 'o aviso abre a tela Meu plano');
select public._pgtap_eu('ad000000-0000-4000-8000-0000000000ad', 'adm@teste.invalid');
set local role authenticated;
select throws_ok($$ select public.admin_confirmar_pagamento_plano((select id from public.pedidos_pagamento_plano where user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1')) $$,
  'P0001', 'pedido_ja_decidido', 'confirmar duas vezes o mesmo pedido é recusado');

-- ══ 6) Renovação antes de vencer continua do vencimento atual ══
reset role;
create temp table _fim_antes as select data_fim from public.assinaturas where user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
grant select on _fim_antes to authenticated;
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select lives_ok($$ select public.avisar_pagamento_plano('99999999-0000-4000-8000-000000000001', 'mensal', true) $$, 'A avisa a renovação');
select public._pgtap_eu('ad000000-0000-4000-8000-0000000000ad', 'adm@teste.invalid');
select ok((select renovacao from jsonb_to_recordset(public.admin_pagamentos_plano()) as x(id uuid, email text, renovacao boolean) where email = 'a@teste.invalid'),
  'a fila marca o pedido como renovação');
select lives_ok($$ select public.admin_confirmar_pagamento_plano((select id from public.pedidos_pagamento_plano where user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1' and status = 'aguardando')) $$, 'o administrador confirma a renovação');
reset role;
select is((select data_fim from public.assinaturas where user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'),
          (select data_fim + interval '1 month' from _fim_antes), 'renovar antes de vencer soma 1 mês ao vencimento atual');
select is((select count(*)::int from public.assinaturas where user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'), 1, 'continua uma linha de assinatura por plano');

-- ══ 7) Renovação depois de vencer conta a partir de hoje ══
update public.assinaturas set data_fim = now() - interval '10 days' where user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select public.avisar_pagamento_plano('99999999-0000-4000-8000-000000000001', 'mensal', true);
select public._pgtap_eu('ad000000-0000-4000-8000-0000000000ad', 'adm@teste.invalid');
select ok(fim between now() + interval '1 month' - interval '1 minute' and now() + interval '1 month' + interval '1 minute',
  'renovar depois de vencer conta 1 mês a partir de hoje, sem somar o atraso')
  from (select public.admin_confirmar_pagamento_plano((select id from public.pedidos_pagamento_plano where user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1' and status = 'aguardando')) as fim) c;

-- ══ 8) Carência de 3 dias só para o plano pago por Pix ══
reset role;
update public.assinaturas set data_fim = now() - interval '2 days' where user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select is((select count(*)::int from public.meu_plano_atual()), 1, 'vencido há 2 dias, plano Pix ainda vale (carência)');
select ok(public.has_module_access('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'myid'), 'e os módulos continuam liberados na carência');
reset role;
update public.assinaturas set data_fim = now() - interval '4 days' where user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select is((select count(*)::int from public.meu_plano_atual()), 0, 'vencido há 4 dias, o plano deixou de valer');
select ok(not public.has_module_access('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'myid'), 'e os módulos voltam à base grátis');
reset role;
update public.assinaturas set origem = 'cortesia', data_fim = now() - interval '1 day' where user_id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
select ok(not public.assinatura_vigente('ativa', 'cortesia', now() - interval '1 day'), 'cortesia vencida não ganha carência');
select ok(not public.assinatura_vigente('trial', 'trial_signup', now() - interval '1 day'), 'teste vencido não ganha carência');
select ok(public.assinatura_vigente('ativa', 'fundador', null), 'plano sem data de fim continua valendo');
select ok(public.assinatura_vigente('trial', 'trial_signup', now() + interval '1 day'), 'teste dentro do prazo vale');

-- ══ 9) Recusar ══
select public._pgtap_eu('ad000000-0000-4000-8000-0000000000ad', 'adm@teste.invalid');
set local role authenticated;
select throws_ok($$ select public.admin_recusar_pagamento_plano((select id from public.pedidos_pagamento_plano where user_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'), '   ') $$,
  'P0001', 'motivo_invalido', 'recusar exige o motivo');
select lives_ok($$ select public.admin_recusar_pagamento_plano((select id from public.pedidos_pagamento_plano where user_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'), 'Não encontramos o Pix de R$ 3.470 na conta.') $$,
  'o administrador recusa com motivo');
reset role;
select is((select status from public.pedidos_pagamento_plano where user_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'), 'recusado', 'o pedido fica recusado');
select ok((select descricao like 'Não encontramos o Pix%' from public.notificacoes where terapeuta_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1' and tipo = 'assinatura'), 'B recebe o motivo no aviso');
select is((select count(*)::int from public.assinaturas where user_id = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'), 0, 'recusar não cria assinatura');
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
set local role authenticated;
select lives_ok($$ select public.avisar_pagamento_plano('99999999-0000-4000-8000-000000000002', 'mensal', true) $$, 'depois de recusado, B pode avisar de novo');

-- ══ 10) Casos de borda da confirmação ══
reset role;
insert into public.assinaturas (user_id, plano_id, status, origem, data_fim) values
  ('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1', '99999999-0000-4000-8000-000000000002', 'ativa', 'fundador', null),
  ('d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1', '99999999-0000-4000-8000-000000000002', 'trial', 'trial_signup', now() + interval '3 days');
select public._pgtap_eu('c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1');
set local role authenticated;
select public.avisar_pagamento_plano('99999999-0000-4000-8000-000000000002', 'mensal', true);
select public._pgtap_eu('d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1');
select public.avisar_pagamento_plano('99999999-0000-4000-8000-000000000002', 'mensal', true);
select public._pgtap_eu('ad000000-0000-4000-8000-0000000000ad', 'adm@teste.invalid');
select throws_ok($$ select public.admin_confirmar_pagamento_plano((select id from public.pedidos_pagamento_plano where user_id = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1')) $$,
  'P0001', 'assinatura_sem_data_de_fim', 'plano sem data de fim não é sobrescrito por uma data');
select lives_ok($$ select public.admin_confirmar_pagamento_plano((select id from public.pedidos_pagamento_plano where user_id = 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1')) $$,
  'quem paga durante o teste passa a assinante');
reset role;
select is((select status || '/' || origem from public.assinaturas where user_id = 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1'), 'ativa/pix_manual', 'o teste vira assinatura paga');
select ok((select data_fim > now() + interval '1 month' + interval '2 days' from public.assinaturas where user_id = 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1'),
  'os dias que sobravam do teste continuam contando');

-- ══ 11) Comprovantes: cada um na própria pasta ══
select public._pgtap_eu('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1');
set local role authenticated;
select lives_ok($$ insert into storage.objects (bucket_id, name, owner) values ('comprovantes-assinatura', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1/novo.png', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1') $$,
  'A envia comprovante para a própria pasta');
select throws_ok($$ insert into storage.objects (bucket_id, name, owner) values ('comprovantes-assinatura', 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1/intruso.png', 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1') $$,
  '42501', null, 'A não envia comprovante para a pasta de B');
select is((select count(*)::int from storage.objects where bucket_id = 'comprovantes-assinatura'), 2, 'A vê só os próprios comprovantes');
select public._pgtap_eu('b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1');
select is((select count(*)::int from storage.objects where bucket_id = 'comprovantes-assinatura'), 1, 'B vê só o próprio comprovante');
select public._pgtap_eu('ad000000-0000-4000-8000-0000000000ad', 'adm@teste.invalid');
select is((select count(*)::int from storage.objects where bucket_id = 'comprovantes-assinatura'), 3, 'o administrador vê todos os comprovantes');
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select is((select count(*)::int from storage.objects where bucket_id = 'comprovantes-assinatura'), 0, 'visitante não vê comprovante');
select throws_ok($$ select public.pix_para_assinatura() $$, '42501', null, 'visitante não pega a chave Pix');

select * from finish();
rollback;
