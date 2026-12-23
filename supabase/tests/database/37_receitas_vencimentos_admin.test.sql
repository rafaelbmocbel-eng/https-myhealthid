-- Receitas e vencimentos (Administração): admin_pagamentos_recebidos, admin_vencimentos_plano e o "cobre até" guardado na confirmação.
--   A..H = profissionais. ADM = administrador do sistema (eh_super_admin é trocada só dentro desta transação).
--   A: Essencial vence em 3 dias. B: Profissional anual vence em 20 dias. C: venceu há 2 dias (carência). D: venceu há 5 dias.
--   E: vence em 60 dias. F: cortesia sem fim. G: Essencial vence em 10 dias, mas já tem Profissional que dura mais. H: vence em 6 dias e avisou um Pix.
begin;
select plan(34);

create or replace function public.eh_super_admin() returns boolean language sql stable as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'adm@teste.invalid' $$;

create function public._pgtap_eu(quem uuid, email text default null) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated', 'email', email,
    'aal', case when email is null then 'aal1' else 'aal2' end,
    'amr', case when email is null then '[]'::json else json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)) end)::text, true) $$;

insert into auth.users (id, email) values
  ('a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2', 'a@teste.invalid'),
  ('b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', 'b@teste.invalid'),
  ('c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2', 'c@teste.invalid'),
  ('d2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d2d2', 'd@teste.invalid'),
  ('e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2', 'e@teste.invalid'),
  ('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'f@teste.invalid'),
  ('a3a3a3a3-a3a3-4a3a-8a3a-a3a3a3a3a3a3', 'g@teste.invalid'),
  ('b3b3b3b3-b3b3-4b3b-8b3b-b3b3b3b3b3b3', 'h@teste.invalid'),
  ('ad000000-0000-4000-8000-0000000000ad', 'adm@teste.invalid');
delete from public.assinaturas where user_id in (select id from auth.users where email like '%@teste.invalid');

insert into public.planos (id, nome, modulos, preco_mensal, ativo, ordem) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'Ensaio Essencial', '["agenda","pacientes","myid"]'::jsonb, 197, true, 91),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'Ensaio Profissional', '["agenda","pacientes","myid","crm"]'::jsonb, 347, true, 92)
on conflict (id) do update set ativo = true, preco_mensal = excluded.preco_mensal;

insert into public.assinaturas (user_id, plano_id, status, origem, data_inicio, data_fim) values
  ('a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2', 'aaaaaaaa-0000-4000-8000-000000000001', 'ativa', 'pix_manual', now() - interval '27 days', now() + interval '3 days'),
  ('b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', 'aaaaaaaa-0000-4000-8000-000000000002', 'ativa', 'pix_manual', now() - interval '345 days', now() + interval '20 days'),
  ('c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2', 'aaaaaaaa-0000-4000-8000-000000000001', 'ativa', 'pix_manual', now() - interval '32 days', now() - interval '2 days'),
  ('d2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d2d2', 'aaaaaaaa-0000-4000-8000-000000000001', 'ativa', 'pix_manual', now() - interval '35 days', now() - interval '5 days'),
  ('e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2', 'aaaaaaaa-0000-4000-8000-000000000001', 'ativa', 'pix_manual', now() - interval '5 days', now() + interval '60 days'),
  ('f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2', 'aaaaaaaa-0000-4000-8000-000000000002', 'ativa', 'cortesia', now() - interval '90 days', null),
  ('a3a3a3a3-a3a3-4a3a-8a3a-a3a3a3a3a3a3', 'aaaaaaaa-0000-4000-8000-000000000001', 'ativa', 'pix_manual', now() - interval '20 days', now() + interval '10 days'),
  ('a3a3a3a3-a3a3-4a3a-8a3a-a3a3a3a3a3a3', 'aaaaaaaa-0000-4000-8000-000000000002', 'ativa', 'pix_manual', now() - interval '1 day', now() + interval '40 days'),
  ('b3b3b3b3-b3b3-4b3b-8b3b-b3b3b3b3b3b3', 'aaaaaaaa-0000-4000-8000-000000000001', 'ativa', 'pix_manual', now() - interval '24 days', now() + interval '6 days');

-- Início dos meses no horário de Brasília, para as datas dos pagamentos não dependerem do dia em que o teste roda.
create temp table _meses as
  select (date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo') as atual;
grant select on _meses to authenticated;

insert into public.pedidos_pagamento_plano (id, user_id, plano_id, periodo, valor, status, avisado_em, decidido_em, valido_ate, assinatura_id, motivo_recusa)
select * from (values
  -- A pagou no mês atual (é renovação) e dois meses atrás (primeiro pagamento)
  ('00000001-0000-4000-8000-000000000001'::uuid, 'a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2'::uuid, 'aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'mensal', 197.00, 'confirmado',
     (select atual from _meses) + interval '30 minutes', (select atual from _meses) + interval '1 hour', now() + interval '3 days',
     (select id from public.assinaturas where user_id = 'a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2'), null),
  ('00000001-0000-4000-8000-000000000003'::uuid, 'a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2'::uuid, 'aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'mensal', 197.00, 'confirmado',
     (select atual from _meses) - interval '2 months' + interval '3 days', (select atual from _meses) - interval '2 months' + interval '3 days' + interval '1 hour', now() - interval '27 days',
     (select id from public.assinaturas where user_id = 'a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2'), null),
  -- B pagou o anual no mês passado
  ('00000001-0000-4000-8000-000000000002'::uuid, 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2'::uuid, 'aaaaaaaa-0000-4000-8000-000000000002'::uuid, 'anual', 3470.00, 'confirmado',
     (select atual from _meses) - interval '1 month' + interval '2 days', (select atual from _meses) - interval '1 month' + interval '2 days' + interval '2 hours', '2027-12-01 12:00:00+00',
     (select id from public.assinaturas where user_id = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2'), null),
  -- C teve um Pix recusado no mês passado
  ('00000001-0000-4000-8000-000000000004'::uuid, 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2'::uuid, 'aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'mensal', 197.00, 'recusado',
     (select atual from _meses) - interval '1 month' + interval '5 days', (select atual from _meses) - interval '1 month' + interval '5 days' + interval '1 hour', null, null, 'Não encontramos o Pix na conta.'),
  -- D pagou há 14 meses (fora da janela padrão de 12 meses)
  ('00000001-0000-4000-8000-000000000005'::uuid, 'd2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d2d2'::uuid, 'aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'mensal', 197.00, 'confirmado',
     (select atual from _meses) - interval '14 months' + interval '2 days', (select atual from _meses) - interval '14 months' + interval '2 days' + interval '1 hour', now() - interval '5 days', null, null)
) as v(id, user_id, plano_id, periodo, valor, status, avisado_em, decidido_em, valido_ate, assinatura_id, motivo_recusa);

-- H avisou um Pix e ainda não foi confirmado
insert into public.pedidos_pagamento_plano (id, user_id, plano_id, periodo, valor, status)
values ('00000001-0000-4000-8000-000000000006', 'b3b3b3b3-b3b3-4b3b-8b3b-b3b3b3b3b3b3', 'aaaaaaaa-0000-4000-8000-000000000001', 'mensal', 197.00, 'aguardando');

-- ══ 1) Estrutura e permissões ══
select ok(exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'pedidos_pagamento_plano' and column_name = 'valido_ate'),
  'o pedido guarda até quando o plano ficou valendo');
select ok(not has_function_privilege('anon', 'public.admin_pagamentos_recebidos(integer)', 'execute')
      and not has_function_privilege('anon', 'public.admin_vencimentos_plano()', 'execute'),
  'visitante sem login não chama as funções de receitas e vencimentos');
select ok(has_function_privilege('authenticated', 'public.admin_pagamentos_recebidos(integer)', 'execute')
      and has_function_privilege('authenticated', 'public.admin_vencimentos_plano()', 'execute'),
  'quem entrou pode chamar, e cada função confere se é o dono');
select ok(not has_function_privilege('anon', 'public.admin_confirmar_pagamento_plano(uuid)', 'execute')
      and has_function_privilege('authenticated', 'public.admin_confirmar_pagamento_plano(uuid)', 'execute'),
  'refazer a função de confirmar não mudou quem pode chamá-la');

-- ══ 2) Quem não é o dono não vê nada ══
select public._pgtap_eu('a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2', 'a@teste.invalid');
set local role authenticated;
select throws_ok($$ select public.admin_vencimentos_plano() $$, '42501', 'so_o_administrador_do_sistema',
  'profissional comum não vê os vencimentos');
select throws_ok($$ select public.admin_pagamentos_recebidos() $$, '42501', 'so_o_administrador_do_sistema',
  'profissional comum não vê os pagamentos recebidos');
select throws_ok($$ select public.admin_pagamentos_recebidos(36) $$, '42501', 'so_o_administrador_do_sistema',
  'pedir mais meses também não abre a lista para quem não é o dono');
reset role;
select public._pgtap_eu('ad000000-0000-4000-8000-0000000000ad', 'outro@teste.invalid');
set local role authenticated;
select throws_ok($$ select public.admin_vencimentos_plano() $$, '42501', 'so_o_administrador_do_sistema',
  'um e-mail que não é o do dono não passa, mesmo com o mesmo id');
reset role;

-- ══ 3) O dono vê os vencimentos ══
select public._pgtap_eu('ad000000-0000-4000-8000-0000000000ad', 'adm@teste.invalid');
set local role authenticated;
select is((select jsonb_array_length(public.admin_vencimentos_plano())), 4, 'entram 4 profissionais: carência, 3 dias, 6 dias e 20 dias');
select is((select array_agg(e ->> 'email' order by ord) from jsonb_array_elements(public.admin_vencimentos_plano()) with ordinality t(e, ord)),
  array['c@teste.invalid', 'a@teste.invalid', 'h@teste.invalid', 'b@teste.invalid'], 'a lista vem do que vence primeiro para o que vence depois');
select ok(not exists (select 1 from jsonb_array_elements(public.admin_vencimentos_plano()) e
                       where e ->> 'email' in ('d@teste.invalid', 'e@teste.invalid', 'f@teste.invalid', 'g@teste.invalid')),
  'ficam de fora: vencido além da carência, vence depois de 30 dias, cortesia sem fim e quem já tem outro plano que dura mais');
select ok((select (e ->> 'valor_renovacao')::numeric = 3470 and e ->> 'plano_nome' = 'Ensaio Profissional' and e ->> 'periodo' = 'anual'
             from jsonb_array_elements(public.admin_vencimentos_plano()) e where e ->> 'email' = 'b@teste.invalid'),
  'anual: a renovação vale 10 meses de preço');
select ok((select (e ->> 'valor_renovacao')::numeric = 197 and e ->> 'periodo' = 'mensal'
             from jsonb_array_elements(public.admin_vencimentos_plano()) e where e ->> 'email' = 'a@teste.invalid'),
  'mensal: a renovação vale o preço do plano');
select ok((select (e ->> 'valor_renovacao')::numeric = 197 and e ->> 'periodo' = 'mensal'
             from jsonb_array_elements(public.admin_vencimentos_plano()) e where e ->> 'email' = 'h@teste.invalid'),
  'sem nenhum Pix confirmado, o período é mensal');
select ok((select (e ->> 'avisou_pagamento')::boolean from jsonb_array_elements(public.admin_vencimentos_plano()) e where e ->> 'email' = 'h@teste.invalid')
      and not (select (e ->> 'avisou_pagamento')::boolean from jsonb_array_elements(public.admin_vencimentos_plano()) e where e ->> 'email' = 'a@teste.invalid'),
  'quem já avisou um Pix aparece marcado, e quem não avisou não');
select ok((select (e ->> 'data_fim')::timestamptz < now() from jsonb_array_elements(public.admin_vencimentos_plano()) e where e ->> 'email' = 'c@teste.invalid'),
  'quem está na carência aparece com a data de vencimento já passada');

-- ══ 4) O dono vê os pagamentos recebidos ══
select is((select jsonb_array_length(public.admin_pagamentos_recebidos())), 4, 'por padrão, 12 meses: 3 confirmados e 1 recusado (fica de fora o de 14 meses e o que ainda aguarda)');
select ok(not exists (select 1 from jsonb_array_elements(public.admin_pagamentos_recebidos(36)) e where e ->> 'status' not in ('confirmado', 'recusado')),
  'só entram pagamentos já decididos');
select is((select jsonb_array_length(public.admin_pagamentos_recebidos(24))), 5, 'com 24 meses entra também o de 14 meses atrás');
select is((select jsonb_array_length(public.admin_pagamentos_recebidos(1))), 1, 'com 1 mês só o do mês atual');
select is((select jsonb_array_length(public.admin_pagamentos_recebidos(0))), 1, 'zero meses vale 1');
select is((select jsonb_array_length(public.admin_pagamentos_recebidos(null))), 4, 'sem número de meses vale 12');
select is((select jsonb_array_length(public.admin_pagamentos_recebidos(100))), 5, 'pedir mais de 36 meses vale 36');
select is((select public.admin_pagamentos_recebidos() -> 0 ->> 'id'), '00000001-0000-4000-8000-000000000001', 'o mais novo vem primeiro');
select ok((select (e ->> 'renovacao')::boolean from jsonb_array_elements(public.admin_pagamentos_recebidos()) e where e ->> 'id' = '00000001-0000-4000-8000-000000000001'),
  'o segundo Pix do mesmo plano é marcado como renovação');
select ok(not (select (e ->> 'renovacao')::boolean from jsonb_array_elements(public.admin_pagamentos_recebidos()) e where e ->> 'id' = '00000001-0000-4000-8000-000000000003'),
  'o primeiro Pix não é renovação');
select ok((select (e ->> 'valido_ate')::timestamptz = '2027-12-01 12:00:00+00'::timestamptz and (e ->> 'valor')::numeric = 3470 and e ->> 'periodo' = 'anual'
             from jsonb_array_elements(public.admin_pagamentos_recebidos()) e where e ->> 'id' = '00000001-0000-4000-8000-000000000002'),
  'cada pagamento mostra o valor, o período e até quando ficou valendo');
select ok((select e ->> 'status' = 'recusado' and e ->> 'motivo_recusa' = 'Não encontramos o Pix na conta.'
             from jsonb_array_elements(public.admin_pagamentos_recebidos()) e where e ->> 'id' = '00000001-0000-4000-8000-000000000004'),
  'o pagamento recusado vem com o motivo');

-- ══ 5) Confirmar guarda o "cobre até" e tira a pessoa da lista de vencimentos ══
select ok(public.admin_confirmar_pagamento_plano('00000001-0000-4000-8000-000000000006') is not null, 'o dono confirma o Pix aguardando de H');
reset role;
select ok((select valido_ate from public.pedidos_pagamento_plano where id = '00000001-0000-4000-8000-000000000006')
        = (select data_fim from public.assinaturas where user_id = 'b3b3b3b3-b3b3-4b3b-8b3b-b3b3b3b3b3b3' and plano_id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  'o "cobre até" do pedido é o vencimento que ficou na assinatura');
select ok((select valido_ate from public.pedidos_pagamento_plano where id = '00000001-0000-4000-8000-000000000006') > now() + interval '30 days',
  'a renovação antecipada continua do vencimento atual: passa de 30 dias a partir de hoje');
select public._pgtap_eu('ad000000-0000-4000-8000-0000000000ad', 'adm@teste.invalid');
set local role authenticated;
select ok(not exists (select 1 from jsonb_array_elements(public.admin_vencimentos_plano()) e where e ->> 'email' = 'h@teste.invalid')
      and (select jsonb_array_length(public.admin_vencimentos_plano())) = 3,
  'H saiu dos vencimentos porque já renovou');
select is((select public.admin_pagamentos_recebidos() -> 0 ->> 'id'), '00000001-0000-4000-8000-000000000006', 'o pagamento recém-confirmado aparece no topo da lista');
select ok((select e ->> 'status' = 'confirmado' and (e ->> 'valido_ate') is not null
             from jsonb_array_elements(public.admin_pagamentos_recebidos()) e where e ->> 'id' = '00000001-0000-4000-8000-000000000006'),
  'e já vem como confirmado e com o "cobre até"');
reset role;

select * from finish();
rollback;
