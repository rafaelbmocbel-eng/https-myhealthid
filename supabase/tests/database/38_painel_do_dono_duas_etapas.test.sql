-- Painel do dono com duas etapas: donos_do_app (tabela fechada), eh_super_admin, eh_dono_do_painel, painel_estado,
-- as 11 funções do painel e os dados que só o dono lê.
--   DONO = conta do dono (e-mail na tabela donos_do_app, só dentro desta transação). PRO = profissional comum.
begin;
select plan(30);

create function public._pgtap_eu(quem uuid, email text default null, aal text default 'aal1', codigo_ha integer default null) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated', 'email', email, 'aal', aal,
    'amr', case when codigo_ha is null
      then json_build_array(json_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint))
      else json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint - codigo_ha),
                            json_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint - codigo_ha - 5)) end)::text, true) $$;

insert into auth.users (id, email) values
  ('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'dono@teste.invalid'),
  ('a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0', 'pro@teste.invalid');
insert into public.donos_do_app (email) values ('dono@teste.invalid');

insert into public.planos (id, nome, modulos, preco_mensal, ativo, ordem) values
  ('bbbbbbbb-0000-4000-8000-000000000001', 'Ensaio Painel', '["agenda"]'::jsonb, 100, true, 93)
on conflict (id) do update set ativo = true;
insert into public.pedidos_pagamento_plano (user_id, plano_id, periodo, valor, status, avisado_em) values
  ('a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0', 'bbbbbbbb-0000-4000-8000-000000000001', 'mensal', 100, 'aguardando', now());

-- ══ 1) Estrutura ══
select ok((select relrowsecurity from pg_class where oid = 'public.donos_do_app'::regclass), 'a tabela de donos tem RLS ligada');
select ok(not has_table_privilege('authenticated', 'public.donos_do_app', 'select')
      and not has_table_privilege('anon', 'public.donos_do_app', 'select'),
  'ninguém logado lê a tabela de donos direto');
select ok(exists (select 1 from public.donos_do_app) and not exists (select 1 from public.donos_do_app where email <> lower(email)),
  'a tabela nasceu preenchida com o dono que estava na função antiga, em minúsculas');
select is((select count(*)::int from pg_proc
            where pronamespace = 'public'::regnamespace
              and proname in ('admin_clinicas', 'admin_planos_clinica', 'admin_definir_regra_clinica', 'admin_definir_vagas_clinica',
                              'admin_pix_config', 'admin_definir_pix', 'admin_pagamentos_plano', 'admin_confirmar_pagamento_plano',
                              'admin_recusar_pagamento_plano', 'admin_pagamentos_recebidos', 'admin_vencimentos_plano')
              and pg_get_functiondef(oid) ilike '%eh_dono_do_painel%' and pg_get_functiondef(oid) not ilike '%eh_super_admin%'),
  11, 'as 11 funções do painel conferem as duas etapas e não usam mais só o e-mail');
select ok(not has_function_privilege('anon', 'public.eh_dono_do_painel()', 'execute')
      and not has_function_privilege('anon', 'public.painel_estado()', 'execute')
      and not has_function_privilege('anon', 'public.ids_das_contas_do_dono()', 'execute')
      and has_function_privilege('authenticated', 'public.eh_dono_do_painel()', 'execute')
      and has_function_privilege('authenticated', 'public.painel_estado()', 'execute'),
  'visitante sem login não chama as funções novas; quem entrou pode, e cada uma confere quem é');
select is((select count(*)::int from pg_policies
            where policyname in ('Pedidos de plano: cada um le os seus', 'Comprovantes: cada um le o seu, administrador le todos')
              and qual ilike '%eh_dono_do_painel%'),
  2, 'ler pedidos e comprovantes dos outros exige as duas etapas');

-- ══ 2) Quem é o dono (só o e-mail) ══
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'dono@teste.invalid');
set local role authenticated;
select ok(public.eh_super_admin(), 'o e-mail da tabela é reconhecido como o do dono');
reset role;
select public._pgtap_eu('a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0', 'pro@teste.invalid');
set local role authenticated;
select ok(not public.eh_super_admin(), 'outro e-mail não é o dono');
reset role;
select public._pgtap_eu('a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0', null);
set local role authenticated;
select ok(not public.eh_super_admin(), 'sem e-mail no login também não');
reset role;

-- ══ 3) As duas etapas ══
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'dono@teste.invalid', 'aal1');
set local role authenticated;
select ok(not public.eh_dono_do_painel(), 'o dono só com a senha (primeira etapa) ainda não abre o painel');
reset role;
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'dono@teste.invalid', 'aal2', 10);
set local role authenticated;
select ok(public.eh_dono_do_painel(), 'o dono com o código digitado agora abre o painel');
reset role;
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'dono@teste.invalid', 'aal2', 1740);
set local role authenticated;
select ok(public.eh_dono_do_painel(), 'com o código de 29 minutos atrás ainda abre');
reset role;
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'dono@teste.invalid', 'aal2', 1860);
set local role authenticated;
select ok(not public.eh_dono_do_painel(), 'com o código de 31 minutos atrás já fecha: pede o código de novo');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'role', 'authenticated', 'email', 'dono@teste.invalid',
  'aal', 'aal2', 'amr', json_build_array(json_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint)))::text, true);
set local role authenticated;
select ok(not public.eh_dono_do_painel(), 'nível aal2 sem nenhum código de celular registrado não vale');
reset role;
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'dono@teste.invalid', 'aal1', 10);
set local role authenticated;
select ok(not public.eh_dono_do_painel(), 'sessão rebaixada para aal1 (celular removido) não vale, mesmo com um código recente no histórico');
reset role;
select public._pgtap_eu('a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0', 'pro@teste.invalid', 'aal2', 10);
set local role authenticated;
select ok(not public.eh_dono_do_painel(), 'um profissional comum com código do celular não é o dono');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'role', 'authenticated', 'email', 'dono@teste.invalid',
  'aal', 'aal2', 'amr', 'totp')::text, true);
set local role authenticated;
select ok(not public.eh_dono_do_painel(), 'registro de métodos fora do formato não abre nada (e não dá erro)');
reset role;

-- ══ 4) painel_estado: o que a tela precisa saber ══
select public._pgtap_eu('a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0', 'pro@teste.invalid', 'aal2', 10);
set local role authenticated;
select is(public.painel_estado(), '{"dono": false}'::jsonb, 'quem não é o dono só fica sabendo que não é');
reset role;
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'dono@teste.invalid', 'aal1');
set local role authenticated;
select ok((public.painel_estado() ->> 'dono')::boolean and not (public.painel_estado() ->> 'codigo_valido')::boolean
          and (public.painel_estado() ->> 'segundos_restantes')::int = 0,
  'o dono só com a senha: a tela sabe que falta o código');
reset role;
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'dono@teste.invalid', 'aal2', 600);
set local role authenticated;
select ok((public.painel_estado() ->> 'codigo_valido')::boolean
          and (public.painel_estado() ->> 'segundos_restantes')::int between 1190 and 1200,
  'com o código de 10 minutos atrás, faltam cerca de 20 minutos de painel');
reset role;

-- ══ 5) As funções do painel ══
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'dono@teste.invalid', 'aal1');
set local role authenticated;
select throws_ok($$ select public.admin_pagamentos_plano() $$, '42501', 'so_o_administrador_do_sistema',
  'o dono só com a senha não vê os pagamentos a confirmar');
reset role;
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'dono@teste.invalid', 'aal2', 30);
set local role authenticated;
select lives_ok($$ select public.admin_pagamentos_plano() $$, 'o dono com o código recente vê os pagamentos a confirmar');
reset role;
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'dono@teste.invalid', 'aal2', 1860);
set local role authenticated;
select throws_ok($$ select public.admin_pagamentos_plano() $$, '42501', 'so_o_administrador_do_sistema',
  'passados 30 minutos, a função volta a recusar até digitar o código de novo');
reset role;
select public._pgtap_eu('a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0', 'pro@teste.invalid', 'aal2', 30);
set local role authenticated;
select throws_ok($$ select public.admin_pagamentos_plano() $$, '42501', 'so_o_administrador_do_sistema',
  'profissional comum não vê, mesmo com código do celular');
reset role;

-- ══ 6) Pedidos de pagamento de outra pessoa ══
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'dono@teste.invalid', 'aal1');
set local role authenticated;
select is((select count(*)::int from public.pedidos_pagamento_plano where user_id = 'a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0'), 0,
  'o dono só com a senha não lê o pedido de outra pessoa');
reset role;
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'dono@teste.invalid', 'aal2', 30);
set local role authenticated;
select is((select count(*)::int from public.pedidos_pagamento_plano where user_id = 'a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0'), 1,
  'o dono com o código recente lê');
reset role;
select public._pgtap_eu('a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0', 'pro@teste.invalid');
set local role authenticated;
select is((select count(*)::int from public.pedidos_pagamento_plano), 1, 'cada profissional continua lendo o seu pedido');
reset role;

-- ══ 7) O que roda no app dos profissionais não mudou ══
select public._pgtap_eu('d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0', 'dono@teste.invalid', 'aal1');
set local role authenticated;
select ok(public.eh_equipe_cientifica(), 'a chancela continua reconhecendo o dono só com a senha (ela roda no app dos profissionais)');
select ok(public.ids_das_contas_do_dono() @> array['d0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0'::uuid], 'a verificação de profissionais acha a conta do dono sem lista no navegador');
reset role;
select public._pgtap_eu('a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0', 'pro@teste.invalid');
set local role authenticated;
select is(public.ids_das_contas_do_dono(), '{}'::uuid[], 'profissional comum recebe lista vazia: não descobre quem é o dono');
reset role;

select * from finish();
rollback;
