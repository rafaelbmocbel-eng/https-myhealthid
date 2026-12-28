-- Notas fiscais do mês: a sessão avulsa paga (valor só na sessão, sem venda) entra no controle, pelo fluxo real de cobrança.
--   A = administrador (atende) da clínica 1.  B = profissional da clínica 1.  R = recepção da clínica 1.
--   S = profissional que atende sozinho.  E = administrador da clínica 2.  F = profissional da clínica 2.
--   C = cliente com conta no portal.  T = profissional solo só dos testes do lembrete da tela Hoje (datas relativas a hoje).
-- Sessões de hoje vêm de registrar_cobranca_sessao (o que a tela "Como foi a cobrança?" chama). As de março de 2026 são
-- gravadas direto, só para fixar mês, data do recebimento, forma de pagamento e rótulo.
begin;
select plan(120);

create function public._pgtap_eu(quem uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true) $$;
create function public._pgtap_item(mes date, cobranca uuid) returns jsonb language sql as $$
  select e from jsonb_array_elements(public.notas_do_mes(mes) -> 'itens') e where e ->> 'venda_id' = cobranca::text $$;
create function public._pgtap_valores(mes date) returns jsonb language sql as $$
  select coalesce(jsonb_agg(e -> 'valor'), '[]'::jsonb) from jsonb_array_elements(public.notas_do_mes(mes) -> 'itens') e $$;
create function public._pgtap_mes_atual() returns date language sql as $$
  select date_trunc('month', now() at time zone 'America/Sao_Paulo')::date $$;
create function public._pgtap_dia(n int) returns date language sql as $$ select (now() at time zone 'America/Sao_Paulo')::date - n $$;
create function public._pgtap_sessao(agendamento uuid) returns uuid language sql security definer as $$
  select id from public.controle_sessoes where agendamento_id = agendamento order by created_at limit 1 $$;

insert into auth.users (id, email) values
  ('a6a10000-0000-4000-8000-0000000000a1', 'admin.a@teste.invalid'),
  ('a6a10000-0000-4000-8000-0000000000b1', 'prof.b@teste.invalid'),
  ('a6a10000-0000-4000-8000-0000000000d1', 'recepcao.r@teste.invalid'),
  ('a6a10000-0000-4000-8000-0000000000e1', 'solo.s@teste.invalid'),
  ('a6a10000-0000-4000-8000-0000000000f1', 'admin.e@teste.invalid'),
  ('a6a10000-0000-4000-8000-0000000000f2', 'prof.f@teste.invalid'),
  ('a6a10000-0000-4000-8000-0000000000c1', 'cliente.c@teste.invalid'),
  ('a6a10000-0000-4000-8000-0000000000a2', 'solo.t@teste.invalid');
insert into public.profiles (user_id, nome, sobrenome) values
  ('a6a10000-0000-4000-8000-0000000000a1', 'Ana', 'Administradora'),
  ('a6a10000-0000-4000-8000-0000000000b1', 'Bruno', 'Profissional'),
  ('a6a10000-0000-4000-8000-0000000000e1', 'Sara', 'Solo'),
  ('a6a10000-0000-4000-8000-0000000000a2', 'Tiago', 'Solo')
  on conflict (user_id) do update set nome = excluded.nome, sobrenome = excluded.sobrenome;

insert into public.clinicas (id, dono_user_id, nome, ativa, dono_atende) values
  ('a6f10000-0000-4000-8000-000000000001', 'a6a10000-0000-4000-8000-0000000000a1', 'Clínica Teste Um', true, true),
  ('a6f10000-0000-4000-8000-000000000002', 'a6a10000-0000-4000-8000-0000000000f1', 'Clínica Teste Dois', true, true);
insert into public.clinica_membros (clinica_id, user_id, papel, status) values
  ('a6f10000-0000-4000-8000-000000000001', 'a6a10000-0000-4000-8000-0000000000a1', 'dono', 'ativo'),
  ('a6f10000-0000-4000-8000-000000000001', 'a6a10000-0000-4000-8000-0000000000b1', 'profissional', 'ativo'),
  ('a6f10000-0000-4000-8000-000000000001', 'a6a10000-0000-4000-8000-0000000000d1', 'recepcao', 'ativo'),
  ('a6f10000-0000-4000-8000-000000000002', 'a6a10000-0000-4000-8000-0000000000f1', 'dono', 'ativo'),
  ('a6f10000-0000-4000-8000-000000000002', 'a6a10000-0000-4000-8000-0000000000f2', 'profissional', 'ativo');

-- Clientes. P1 e P2 do B (P1 com CPF), P3 convênio, P4 sem cobrança, P5 pacote, PA do administrador, PS do S, PF do F, PT do T.
insert into public.pacientes (id, terapeuta_id, nome, sobrenome, lgpd_versao, cpf) values
  ('a6c10000-0000-4000-8000-000000000001', 'a6a10000-0000-4000-8000-0000000000b1', 'Paciente', 'Um', '1.1', '529.982.247-25'),
  ('a6c10000-0000-4000-8000-000000000002', 'a6a10000-0000-4000-8000-0000000000b1', 'Paciente', 'Dois', '1.1', null),
  ('a6c10000-0000-4000-8000-000000000003', 'a6a10000-0000-4000-8000-0000000000b1', 'Paciente', 'Tres', '1.1', null),
  ('a6c10000-0000-4000-8000-000000000004', 'a6a10000-0000-4000-8000-0000000000b1', 'Paciente', 'Quatro', '1.1', null),
  ('a6c10000-0000-4000-8000-000000000005', 'a6a10000-0000-4000-8000-0000000000b1', 'Paciente', 'Cinco', '1.1', null),
  ('a6c10000-0000-4000-8000-000000000006', 'a6a10000-0000-4000-8000-0000000000a1', 'Paciente', 'Seis', '1.1', null),
  ('a6c10000-0000-4000-8000-000000000007', 'a6a10000-0000-4000-8000-0000000000e1', 'Paciente', 'Sete', '1.1', '11144477735'),
  ('a6c10000-0000-4000-8000-000000000008', 'a6a10000-0000-4000-8000-0000000000f2', 'Paciente', 'Oito', '1.1', '390.533.447-05'),
  ('a6c10000-0000-4000-8000-000000000009', 'a6a10000-0000-4000-8000-0000000000a2', 'Paciente', 'Nove', '1.1', null);

-- Sessões concluídas, à espera de "Como foi a cobrança?". G1..G8 são as do fluxo real.
insert into public.agendamentos (id, terapeuta_id, paciente_id, titulo, data_inicio, data_fim, status, tipo_atendimento) values
  ('a6b10000-0000-4000-8000-000000000001', 'a6a10000-0000-4000-8000-0000000000b1', 'a6c10000-0000-4000-8000-000000000001', 'g1 avulsa pix',        now() - interval '1 hour', now(), 'concluido', 'retorno'),
  ('a6b10000-0000-4000-8000-000000000002', 'a6a10000-0000-4000-8000-0000000000b1', 'a6c10000-0000-4000-8000-000000000002', 'g2 avulsa cartão',     now() - interval '2 hours', now() - interval '1 hour', 'concluido', 'retorno'),
  ('a6b10000-0000-4000-8000-000000000003', 'a6a10000-0000-4000-8000-0000000000b1', 'a6c10000-0000-4000-8000-000000000003', 'g3 convênio',          now() - interval '3 hours', now() - interval '2 hours', 'concluido', 'retorno'),
  ('a6b10000-0000-4000-8000-000000000004', 'a6a10000-0000-4000-8000-0000000000b1', 'a6c10000-0000-4000-8000-000000000004', 'g4 sem cobrança',      now() - interval '4 hours', now() - interval '3 hours', 'concluido', 'retorno'),
  ('a6b10000-0000-4000-8000-000000000005', 'a6a10000-0000-4000-8000-0000000000b1', 'a6c10000-0000-4000-8000-000000000005', 'g5 pacote',            now() - interval '5 hours', now() - interval '4 hours', 'concluido', 'retorno'),
  ('a6b10000-0000-4000-8000-000000000006', 'a6a10000-0000-4000-8000-0000000000a1', 'a6c10000-0000-4000-8000-000000000006', 'g6 do administrador',   now() - interval '6 hours', now() - interval '5 hours', 'concluido', 'retorno'),
  ('a6b10000-0000-4000-8000-000000000007', 'a6a10000-0000-4000-8000-0000000000e1', 'a6c10000-0000-4000-8000-000000000007', 'g7 do solo',           now() - interval '7 hours', now() - interval '6 hours', 'concluido', 'retorno'),
  ('a6b10000-0000-4000-8000-000000000008', 'a6a10000-0000-4000-8000-0000000000f2', 'a6c10000-0000-4000-8000-000000000008', 'g8 da outra clínica',  now() - interval '8 hours', now() - interval '7 hours', 'concluido', 'retorno');

-- Sessões de março de 2026 gravadas direto (data do recebimento em Brasília). M1..M14, mais as do T relativas a hoje (T1..T5).
-- M1 pix; M2 só com forma_pagamento (cartão) no último minuto de março; M3 fevereiro; M4 abril; M5 primeiro minuto de março;
-- M6 atendida em fevereiro e recebida em março; M7 convênio; M8 paga com valor zero; M9 a receber; M10 falta a receber;
-- M11 sem forma nenhuma; M12 do S; M13 da clínica 2; M14 do administrador.
insert into public.controle_sessoes (id, paciente_id, terapeuta_id, data_sessao, status, valor_cobrado, status_pagamento, forma_pagamento, forma_recebimento, data_recebimento, tipo_cliente) values
  ('a6d10000-0000-4000-8000-000000000001', 'a6c10000-0000-4000-8000-000000000001', 'a6a10000-0000-4000-8000-0000000000b1', '2026-03-05 14:00:00-03', 'realizada', 150, 'pago', 'pix', 'pix', '2026-03-05 15:00:00-03', null),
  ('a6d10000-0000-4000-8000-000000000002', 'a6c10000-0000-4000-8000-000000000002', 'a6a10000-0000-4000-8000-0000000000b1', '2026-03-31 23:00:00-03', 'realizada', 300, 'pago', 'cartao', null, '2026-03-31 23:59:00-03', null),
  ('a6d10000-0000-4000-8000-000000000003', 'a6c10000-0000-4000-8000-000000000001', 'a6a10000-0000-4000-8000-0000000000b1', '2026-02-28 23:00:00-03', 'realizada', 110, 'pago', 'pix', 'pix', '2026-02-28 23:59:00-03', null),
  ('a6d10000-0000-4000-8000-000000000004', 'a6c10000-0000-4000-8000-000000000001', 'a6a10000-0000-4000-8000-0000000000b1', '2026-04-01 00:30:00-03', 'realizada', 120, 'pago', 'pix', 'pix', '2026-04-01 00:00:00-03', null),
  ('a6d10000-0000-4000-8000-000000000005', 'a6c10000-0000-4000-8000-000000000002', 'a6a10000-0000-4000-8000-0000000000b1', '2026-03-01 00:30:00-03', 'realizada', 130, 'pago', 'pix', 'pix', '2026-03-01 00:00:00-03', null),
  ('a6d10000-0000-4000-8000-000000000006', 'a6c10000-0000-4000-8000-000000000001', 'a6a10000-0000-4000-8000-0000000000b1', '2026-02-20 10:00:00-03', 'realizada', 160, 'pago', 'pix', 'pix', '2026-03-12 10:00:00-03', null),
  ('a6d10000-0000-4000-8000-000000000007', 'a6c10000-0000-4000-8000-000000000002', 'a6a10000-0000-4000-8000-0000000000b1', '2026-03-07 10:00:00-03', 'realizada', 140, 'pago', null, 'convenio', '2026-03-08 09:00:00-03', 'convenio'),
  ('a6d10000-0000-4000-8000-000000000008', 'a6c10000-0000-4000-8000-000000000001', 'a6a10000-0000-4000-8000-0000000000b1', '2026-03-09 10:00:00-03', 'realizada', 0, 'pago', 'pix', 'pix', '2026-03-09 10:00:00-03', null),
  ('a6d10000-0000-4000-8000-000000000009', 'a6c10000-0000-4000-8000-000000000001', 'a6a10000-0000-4000-8000-0000000000b1', '2026-03-15 10:00:00-03', 'realizada', 90, 'pendente', null, null, null, null),
  ('a6d10000-0000-4000-8000-00000000000a', 'a6c10000-0000-4000-8000-000000000001', 'a6a10000-0000-4000-8000-0000000000b1', '2026-03-16 10:00:00-03', 'falta', 40, 'pendente', null, null, null, null),
  ('a6d10000-0000-4000-8000-00000000000b', 'a6c10000-0000-4000-8000-000000000001', 'a6a10000-0000-4000-8000-0000000000b1', '2026-03-20 10:00:00-03', 'realizada', 70, 'pago', null, null, '2026-03-20 10:00:00-03', null),
  ('a6d10000-0000-4000-8000-00000000000c', 'a6c10000-0000-4000-8000-000000000007', 'a6a10000-0000-4000-8000-0000000000e1', '2026-03-10 10:00:00-03', 'realizada', 200, 'pago', 'pix', 'pix', '2026-03-10 10:00:00-03', null),
  ('a6d10000-0000-4000-8000-00000000000d', 'a6c10000-0000-4000-8000-000000000008', 'a6a10000-0000-4000-8000-0000000000f2', '2026-03-11 10:00:00-03', 'realizada', 100, 'pago', 'pix', 'pix', '2026-03-11 10:00:00-03', null),
  ('a6d10000-0000-4000-8000-00000000000e', 'a6c10000-0000-4000-8000-000000000006', 'a6a10000-0000-4000-8000-0000000000a1', '2026-03-12 13:00:00-03', 'realizada', 85, 'pago', 'dinheiro', 'dinheiro', '2026-03-12 14:00:00-03', null),
  ('a6d20000-0000-4000-8000-000000000001', 'a6c10000-0000-4000-8000-000000000009', 'a6a10000-0000-4000-8000-0000000000a2', now(), 'realizada', 100, 'pago', 'pix', 'pix', now(), null),
  ('a6d20000-0000-4000-8000-000000000002', 'a6c10000-0000-4000-8000-000000000009', 'a6a10000-0000-4000-8000-0000000000a2', now(), 'realizada', 200, 'pago', 'pix', 'pix',
     (date_trunc('month', now() at time zone 'America/Sao_Paulo') - interval '10 days') at time zone 'America/Sao_Paulo', null),
  ('a6d20000-0000-4000-8000-000000000003', 'a6c10000-0000-4000-8000-000000000009', 'a6a10000-0000-4000-8000-0000000000a2', now(), 'realizada', 300, 'pago', 'pix', 'pix',
     (date_trunc('month', now() at time zone 'America/Sao_Paulo') - interval '40 days') at time zone 'America/Sao_Paulo', null),
  ('a6d20000-0000-4000-8000-000000000004', 'a6c10000-0000-4000-8000-000000000009', 'a6a10000-0000-4000-8000-0000000000a2', now(), 'realizada', 50, 'pendente', null, null, null, null),
  ('a6d20000-0000-4000-8000-000000000005', 'a6c10000-0000-4000-8000-000000000009', 'a6a10000-0000-4000-8000-0000000000a2', now(), 'realizada', 25, 'pago', 'pix', 'pix', now(), null);

-- ═══ 1) A tabela das anotações aponta para a venda OU para a sessão ═══
select ok(
  (select count(*) = 3 from information_schema.columns
    where table_schema = 'public' and table_name = 'vendas_nota' and column_name in ('id', 'venda_id', 'sessao_id'))
  and (select is_nullable = 'YES' from information_schema.columns where table_schema = 'public' and table_name = 'vendas_nota' and column_name = 'venda_id'),
  'a tabela das notas tem id próprio, venda_id (pode ficar vazio) e sessao_id');
select throws_ok($$ insert into public.vendas_nota (situacao, motivo) values ('nao_precisa', 'outro') $$, '23514', null,
  'a anotação sem venda e sem sessão é recusada');
select throws_ok($$ insert into public.vendas_nota (venda_id, sessao_id, situacao, motivo)
                    select v.id, 'a6d10000-0000-4000-8000-000000000001', 'nao_precisa', 'outro'
                      from (select gen_random_uuid() as id) v $$, '23514', null,
  'a anotação ligada à venda e à sessão ao mesmo tempo é recusada');
insert into public.vendas_nota (sessao_id, situacao, motivo) values ('a6d10000-0000-4000-8000-000000000004', 'nao_precisa', 'outro');
select throws_ok($$ insert into public.vendas_nota (sessao_id, situacao, motivo) values ('a6d10000-0000-4000-8000-000000000004', 'nao_precisa', 'ja_coberta') $$, '23505', null,
  'a mesma sessão não tem duas anotações');
delete from public.controle_sessoes where id = 'a6d10000-0000-4000-8000-000000000004';
select is((select count(*)::int from public.vendas_nota where sessao_id = 'a6d10000-0000-4000-8000-000000000004'), 0,
  'apagar a sessão (desmarcar o atendimento, excluir o cliente) leva a anotação junto');
select ok(
  (select count(*) = 1 from pg_constraint c
    where c.conrelid = 'public.vendas_nota'::regclass and c.contype = 'f' and c.confrelid = 'public.vendas'::regclass and c.confdeltype = 'r'),
  'a venda com anotação continua protegida contra exclusão (restrict)');
insert into public.controle_sessoes (id, paciente_id, terapeuta_id, data_sessao, status, valor_cobrado, status_pagamento, forma_pagamento, forma_recebimento, data_recebimento) values
  ('a6d10000-0000-4000-8000-000000000004', 'a6c10000-0000-4000-8000-000000000001', 'a6a10000-0000-4000-8000-0000000000b1', '2026-04-01 00:30:00-03', 'realizada', 120, 'pago', 'pix', 'pix', '2026-04-01 00:00:00-03');

-- ═══ 2) Fluxo real: o profissional registra a cobrança e o administrador vê na lista do mês ═══
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000b1');
set local role authenticated;
select lives_ok($$ select public.registrar_cobranca_sessao('a6b10000-0000-4000-8000-000000000001', 'avulsa', 180, 'pix', null, null, false) $$, 'B cobra uma sessão avulsa no Pix');
select lives_ok($$ select public.registrar_cobranca_sessao('a6b10000-0000-4000-8000-000000000002', 'avulsa', 200, 'cartao', null, null, false) $$, 'B cobra outra no cartão');
select lives_ok($$ select public.registrar_cobranca_sessao('a6b10000-0000-4000-8000-000000000003', 'convenio', null, null, 'Plano Teste', null, false) $$, 'B marca uma sessão como convênio');
select lives_ok($$ select public.registrar_cobranca_sessao('a6b10000-0000-4000-8000-000000000004', 'sem_cobranca', null, null, 'cortesia', null, false) $$, 'B marca uma sessão sem cobrança');
select lives_ok($$ select public.registrar_cobranca_sessao('a6b10000-0000-4000-8000-000000000005', 'pacote', 1200, 'pix', null, 10, false) $$, 'B vende um pacote de 10 sessões');
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000a1');
select lives_ok($$ select public.registrar_cobranca_sessao('a6b10000-0000-4000-8000-000000000006', 'avulsa', 250, 'dinheiro', null, null, false) $$, 'o administrador cobra a sessão que ele mesmo atendeu');
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000e1');
select lives_ok($$ select public.registrar_cobranca_sessao('a6b10000-0000-4000-8000-000000000007', 'avulsa', 120, 'pix', null, null, false) $$, 'o S, que atende sozinho, cobra uma sessão');
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000f2');
select lives_ok($$ select public.registrar_cobranca_sessao('a6b10000-0000-4000-8000-000000000008', 'avulsa', 100, 'pix', null, null, false) $$, 'o F, da outra clínica, cobra uma sessão');
reset role;
select is((select count(*)::int from public.vendas), 1, 'só o pacote virou venda: a sessão avulsa não cria venda (o valor fica na sessão)');

select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select is(jsonb_array_length(public.notas_do_mes(public._pgtap_mes_atual()) -> 'itens'), 4,
  'o administrador vê 4 cobranças pagas hoje: o pacote (venda) e as 3 sessões avulsas da clínica');
select is((select count(*)::int from jsonb_array_elements(public.notas_do_mes(public._pgtap_mes_atual()) -> 'itens') e where e ->> 'origem' = 'sessao'), 3,
  'três delas vêm da sessão e uma da venda');
select is(public.notas_do_mes(public._pgtap_mes_atual()) -> 'itens' -> 0 ->> 'origem', 'venda', 'no mesmo dia a venda (que tem número) vem antes das sessões');
select is(public._pgtap_item(public._pgtap_mes_atual(), public._pgtap_sessao('a6b10000-0000-4000-8000-000000000001')) ->> 'servico', 'Sessão avulsa',
  'a sessão avulsa aparece como "Sessão avulsa"');
select is((public._pgtap_item(public._pgtap_mes_atual(), public._pgtap_sessao('a6b10000-0000-4000-8000-000000000001')) -> 'valor')::numeric, 180::numeric, 'com o valor cobrado');
select is(public._pgtap_item(public._pgtap_mes_atual(), public._pgtap_sessao('a6b10000-0000-4000-8000-000000000001')) ->> 'forma', 'pix', 'a forma de pagamento (Pix)');
select is(public._pgtap_item(public._pgtap_mes_atual(), public._pgtap_sessao('a6b10000-0000-4000-8000-000000000002')) ->> 'forma', 'cartao', 'e a outra no cartão');
select is(upper(public._pgtap_item(public._pgtap_mes_atual(), public._pgtap_sessao('a6b10000-0000-4000-8000-000000000001')) ->> 'cliente'), 'PACIENTE UM', 'o nome do cliente vem do cadastro');
select is(public._pgtap_item(public._pgtap_mes_atual(), public._pgtap_sessao('a6b10000-0000-4000-8000-000000000001')) ->> 'profissional', 'Bruno Profissional', 'e quem atendeu');
select is(public._pgtap_item(public._pgtap_mes_atual(), public._pgtap_sessao('a6b10000-0000-4000-8000-000000000001')) ->> 'situacao', 'falta', 'sem anotação a sessão está em "Falta nota"');
select is(public._pgtap_item(public._pgtap_mes_atual(), public._pgtap_sessao('a6b10000-0000-4000-8000-000000000001')) ->> 'data', public._pgtap_dia(0)::text, 'a data é a do recebimento, em Brasília');
select is(public._pgtap_item(public._pgtap_mes_atual(), public._pgtap_sessao('a6b10000-0000-4000-8000-000000000001')) ? 'numero', false, 'a sessão não tem número de venda');
select is(public._pgtap_item(public._pgtap_mes_atual(), public._pgtap_sessao('a6b10000-0000-4000-8000-000000000001')) ->> 'venda_id',
  public._pgtap_sessao('a6b10000-0000-4000-8000-000000000001')::text, 'o id da cobrança é o id da sessão');
select is(public._pgtap_item(public._pgtap_mes_atual(), public._pgtap_sessao('a6b10000-0000-4000-8000-000000000006')) ->> 'profissional', 'Ana Administradora',
  'a sessão que o administrador atendeu também entra, com o nome dele');
select is((select e ->> 'servico' from jsonb_array_elements(public.notas_do_mes(public._pgtap_mes_atual()) -> 'itens') e where e ->> 'origem' = 'venda'), 'Pacote de 10 sessões',
  'o pacote continua entrando uma vez só, como venda');
select is(public._pgtap_item(public._pgtap_mes_atual(), public._pgtap_sessao('a6b10000-0000-4000-8000-000000000005')), null,
  'a sessão do pacote (valor zero) não entra: o dinheiro está na venda do pacote');
select is(public._pgtap_item(public._pgtap_mes_atual(), public._pgtap_sessao('a6b10000-0000-4000-8000-000000000003')), null, 'sessão de convênio sem recebimento não entra');
select is(public._pgtap_item(public._pgtap_mes_atual(), public._pgtap_sessao('a6b10000-0000-4000-8000-000000000004')), null, 'sessão sem cobrança não entra');
select is(public._pgtap_item(public._pgtap_mes_atual(), public._pgtap_sessao('a6b10000-0000-4000-8000-000000000007')), null, 'a sessão de quem atende sozinho não aparece para o administrador da clínica');
select is(public._pgtap_item(public._pgtap_mes_atual(), public._pgtap_sessao('a6b10000-0000-4000-8000-000000000008')), null, 'a sessão da outra clínica não aparece');
select is(public.notas_do_mes(public._pgtap_mes_atual()) -> 'a_receber', '{"qtd": 0, "valor": 0}'::jsonb, 'nada a receber neste mês: a sessão avulsa já nasce paga');
select is(public.notas_do_mes(public._pgtap_mes_atual())::text like '%"cpf"%', false, 'a lista do mês nunca leva o CPF do cliente');

select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000e1');
select is(jsonb_array_length(public.notas_do_mes(public._pgtap_mes_atual()) -> 'itens'), 1, 'quem atende sozinho vê só a própria sessão');
select is(public.notas_do_mes(public._pgtap_mes_atual()) -> 'itens' -> 0 ->> 'profissional', 'Sara Solo', 'com o próprio nome');
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000f1');
select is(jsonb_array_length(public.notas_do_mes(public._pgtap_mes_atual()) -> 'itens'), 1, 'o administrador da outra clínica vê só a clínica dele');
select is(upper(public.notas_do_mes(public._pgtap_mes_atual()) -> 'itens' -> 0 ->> 'cliente'), 'PACIENTE OITO', 'a sessão do F');

-- ═══ 3) Quem não cuida das notas não lê nem grava ═══
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000b1');
select throws_ok($$ select public.notas_do_mes(public._pgtap_mes_atual()) $$, '42501', 'so_o_administrador', 'o profissional da clínica não lê as notas, nem as das próprias sessões');
select throws_ok($$ select public.nota_anotar(public._pgtap_sessao('a6b10000-0000-4000-8000-000000000001'), '1', public._pgtap_dia(0)) $$, '42501', 'so_o_administrador', 'nem anota nota na própria sessão');
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000d1');
select throws_ok($$ select public.notas_do_mes(public._pgtap_mes_atual()) $$, '42501', 'so_o_administrador', 'a recepção não lê as notas');
select throws_ok($$ select public.nota_nao_precisa(public._pgtap_sessao('a6b10000-0000-4000-8000-000000000001'), 'outro') $$, '42501', 'so_o_administrador', 'nem marca "não precisa"');
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000c1');
select is(public.notas_do_mes(public._pgtap_mes_atual()) -> 'itens', '[]'::jsonb, 'o cliente do portal não vê cobrança nenhuma');
select throws_ok($$ select public.nota_anotar(public._pgtap_sessao('a6b10000-0000-4000-8000-000000000001'), '1', public._pgtap_dia(0)) $$, 'P0001', 'venda_nao_encontrada', 'e não anota nota em sessão de ninguém');
reset role;

-- ═══ 4) Mês, data do recebimento, forma de pagamento e rótulo (março de 2026) ═══
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select is(public._pgtap_valores('2026-03-01'), '[130, 150, 140, 160, 85, 70, 300]'::jsonb,
  'março do administrador, da mais antiga para a mais nova: só as pagas com valor, com a data do recebimento');
select is(public._pgtap_valores('2026-02-01'), '[110]'::jsonb, '28/02 às 23:59 é de fevereiro (horário de Brasília)');
select is(public._pgtap_valores('2026-04-01'), '[120]'::jsonb, '01/04 à meia-noite é de abril');
select is(public._pgtap_item('2026-03-01', 'a6d10000-0000-4000-8000-000000000002') ->> 'data', '2026-03-31', '31/03 às 23:59 fica em março');
select is(public._pgtap_item('2026-03-01', 'a6d10000-0000-4000-8000-000000000002') ->> 'forma', 'cartao', 'sem forma de recebimento vale a forma de pagamento');
select is(public._pgtap_item('2026-03-01', 'a6d10000-0000-4000-8000-000000000006') ->> 'data', '2026-03-12', 'a sessão atendida em fevereiro e recebida em março é de março');
select is(public._pgtap_item('2026-03-01', 'a6d10000-0000-4000-8000-000000000007') ->> 'servico', 'Sessão (convênio)', 'o que o convênio pagou aparece como "Sessão (convênio)"');
select is(public._pgtap_item('2026-03-01', 'a6d10000-0000-4000-8000-000000000007') ->> 'forma', 'convenio', 'com a forma "convenio"');
select is(public._pgtap_item('2026-03-01', 'a6d10000-0000-4000-8000-00000000000b') ->> 'forma', 'nao_informada', 'sem forma nenhuma, "não informada"');
select is(public._pgtap_item('2026-03-01', 'a6d10000-0000-4000-8000-000000000008'), null, 'sessão paga com valor zero não entra');
select is(public._pgtap_item('2026-03-01', 'a6d10000-0000-4000-8000-000000000009'), null, 'sessão a receber não entra');
select is(public._pgtap_item('2026-03-01', 'a6d10000-0000-4000-8000-00000000000c'), null, 'a sessão de quem atende sozinho não entra');
select is(public._pgtap_item('2026-03-01', 'a6d10000-0000-4000-8000-00000000000d'), null, 'nem a da outra clínica');
select is(public.notas_do_mes('2026-03-01') -> 'a_receber', '{"qtd": 1, "valor": 90}'::jsonb, 'a sessão realizada com valor a receber conta em "a receber"; a falta não');
select is(public.notas_do_mes('2026-03-17') ->> 'mes', '2026-03-01', 'qualquer dia do mês vale');
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000e1');
select is(public._pgtap_valores('2026-03-01'), '[200]'::jsonb, 'quem atende sozinho vê só a própria sessão de março');
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000f1');
select is(public._pgtap_valores('2026-03-01'), '[100]'::jsonb, 'o administrador da outra clínica vê só a dele');
reset role;

-- ═══ 5) Anotar nota, "não precisa" e desfazer em sessões ═══
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select lives_ok($$ select public.nota_anotar('a6d10000-0000-4000-8000-000000000001', '  3001  ', public._pgtap_dia(1), 'emitida pela contabilidade') $$,
  'o administrador anota a nota de uma sessão paga de outro profissional');
select is(public._pgtap_item('2026-03-01', 'a6d10000-0000-4000-8000-000000000001') ->> 'situacao', 'emitida', 'a sessão passa a "emitida"');
select is(public._pgtap_item('2026-03-01', 'a6d10000-0000-4000-8000-000000000001') ->> 'numero_nota', '3001', 'com o número sem os espaços');
select is(public._pgtap_item('2026-03-01', 'a6d10000-0000-4000-8000-000000000001') ->> 'data_emissao', public._pgtap_dia(1)::text, 'e a data da nota');
select is(public._pgtap_item('2026-03-01', 'a6d10000-0000-4000-8000-000000000001') ->> 'observacao', 'emitida pela contabilidade', 'e a observação');
select lives_ok($$ select public.nota_anotar('a6d10000-0000-4000-8000-000000000001', '3002', public._pgtap_dia(2)) $$, 'a nota pode ser corrigida');
select is(public._pgtap_item('2026-03-01', 'a6d10000-0000-4000-8000-000000000001') ->> 'numero_nota', '3002', 'o número corrigido vale');
select is(public._pgtap_item('2026-03-01', 'a6d10000-0000-4000-8000-000000000001') -> 'observacao', null, 'a observação antiga sai quando a correção não traz outra');
reset role;
select is((select count(*)::int from public.vendas_nota where sessao_id = 'a6d10000-0000-4000-8000-000000000001' and venda_id is null), 1,
  'a anotação fica ligada à sessão (e só a ela), uma só');
select is((select marcado_por from public.vendas_nota where sessao_id = 'a6d10000-0000-4000-8000-000000000001'), 'a6a10000-0000-4000-8000-0000000000a1'::uuid, 'fica guardado quem anotou');
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select lives_ok($$ select public.nota_nao_precisa('a6d10000-0000-4000-8000-000000000005', 'ja_coberta') $$, 'o administrador marca "já coberta por outra nota"');
select is(public._pgtap_item('2026-03-01', 'a6d10000-0000-4000-8000-000000000005') ->> 'situacao', 'nao_precisa', 'a sessão passa a "não precisa"');
select is(public._pgtap_item('2026-03-01', 'a6d10000-0000-4000-8000-000000000005') ->> 'motivo', 'ja_coberta', 'com o motivo');
select lives_ok($$ select public.nota_nao_precisa('a6d10000-0000-4000-8000-000000000001', 'outro') $$, 'trocar de "com nota" para "não precisa" vale');
reset role;
select ok((select numero_nota is null and data_emissao is null and observacao is null and motivo = 'outro'
             from public.vendas_nota where sessao_id = 'a6d10000-0000-4000-8000-000000000001'),
  'ao trocar para "não precisa" o número, a data e a observação saem');
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select lives_ok($$ select public.nota_anotar('a6d10000-0000-4000-8000-000000000001', '3003', public._pgtap_dia(3)) $$, 'e de "não precisa" de volta para "com nota"');
select lives_ok($$ select public.nota_desfazer('a6d10000-0000-4000-8000-000000000005') $$, 'desfazer volta a sessão para "falta"');
select is(public._pgtap_item('2026-03-01', 'a6d10000-0000-4000-8000-000000000005') ->> 'situacao', 'falta', 'a sessão desfeita está em "falta"');
select lives_ok($$ select public.nota_desfazer('a6d10000-0000-4000-8000-000000000005') $$, 'desfazer de novo não dá erro');
select throws_ok($$ select public.nota_anotar('a6d10000-0000-4000-8000-000000000009', '1', public._pgtap_dia(1)) $$, 'P0001', 'venda_nao_paga', 'sessão a receber não recebe nota');
select throws_ok($$ select public.nota_anotar('a6d10000-0000-4000-8000-000000000008', '1', public._pgtap_dia(1)) $$, 'P0001', 'venda_nao_paga', 'sessão paga com valor zero não recebe nota');
select throws_ok($$ select public.nota_nao_precisa(public._pgtap_sessao('a6b10000-0000-4000-8000-000000000004'), 'outro') $$, 'P0001', 'venda_nao_paga', 'sessão sem cobrança (isenta) não vira "não precisa"');
select throws_ok($$ select public.nota_anotar('a6d10000-0000-4000-8000-00000000000c', '1', public._pgtap_dia(1)) $$, 'P0001', 'venda_nao_encontrada', 'não anota nota na sessão de quem atende sozinho');
select throws_ok($$ select public.nota_anotar('a6d10000-0000-4000-8000-00000000000d', '1', public._pgtap_dia(1)) $$, 'P0001', 'venda_nao_encontrada', 'nem na sessão da outra clínica');
select throws_ok($$ select public.nota_desfazer('a6d10000-0000-4000-8000-00000000000c') $$, 'P0001', 'venda_nao_encontrada', 'nem desfaz a nota de outra pessoa');
select throws_ok($$ select public.nota_anotar('a6d10000-0000-4000-8000-0000000000ff', '1', public._pgtap_dia(1)) $$, 'P0001', 'venda_nao_encontrada', 'cobrança que não existe dá o mesmo aviso');
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000e1');
select throws_ok($$ select public.nota_anotar('a6d10000-0000-4000-8000-000000000001', '1', public._pgtap_dia(1)) $$, 'P0001', 'venda_nao_encontrada', 'quem atende sozinho não anota nota na sessão da clínica');
select lives_ok($$ select public.nota_anotar('a6d10000-0000-4000-8000-00000000000c', '9001', public._pgtap_dia(1)) $$, 'mas anota a da própria sessão');
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000f1');
select throws_ok($$ select public.nota_anotar('a6d10000-0000-4000-8000-000000000001', '1', public._pgtap_dia(1)) $$, 'P0001', 'venda_nao_encontrada', 'o administrador de outra clínica não anota nota na sessão desta');
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000a1');
select is((select count(*)::int from public.notas_das_vendas(array['a6d10000-0000-4000-8000-000000000001']::uuid[])), 1,
  'a etiqueta da nota (Caixa do dia, Minhas vendas): o id de uma sessão paga devolve a anotação dela');
reset role;
-- A anotação aguenta a sessão deixar de estar paga e ainda pode ser desfeita.
insert into public.vendas_nota (sessao_id, situacao, motivo) values ('a6d10000-0000-4000-8000-000000000003', 'nao_precisa', 'outro');
update public.controle_sessoes set status_pagamento = 'pendente' where id = 'a6d10000-0000-4000-8000-000000000003';
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select is(public._pgtap_valores('2026-02-01'), '[]'::jsonb, 'a sessão que deixou de estar paga sai da lista do mês');
select lives_ok($$ select public.nota_desfazer('a6d10000-0000-4000-8000-000000000003') $$, 'mas a anotação dela ainda pode ser desfeita');
reset role;
select is((select count(*)::int from public.vendas_nota where sessao_id = 'a6d10000-0000-4000-8000-000000000003'), 0, 'e some');

-- ═══ 6) Lembrete na tela Hoje ═══
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000a2');
set local role authenticated;
select is(public.notas_pendentes_resumo(), '{"iniciou": false, "meses": []}'::jsonb, 'quem ainda não anotou nenhuma nota não recebe lembrete');
select lives_ok($$ select public.nota_anotar('a6d20000-0000-4000-8000-000000000005', '5', public._pgtap_dia(0)) $$, 'T anota a primeira nota, numa sessão');
select is(public.notas_pendentes_resumo(),
  jsonb_build_object('iniciou', true, 'meses', jsonb_build_array(
    jsonb_build_object('mes', to_char(date_trunc('month', now() at time zone 'America/Sao_Paulo') - interval '1 month', 'YYYY-MM-DD'), 'qtd', 1, 'valor', 200),
    jsonb_build_object('mes', to_char(date_trunc('month', now() at time zone 'America/Sao_Paulo'), 'YYYY-MM-DD'), 'qtd', 1, 'valor', 100))),
  'depois da primeira nota (de sessão), o lembrete conta este mês e o passado; a de dois meses atrás e a a receber ficam fora');
select lives_ok($$ select public.nota_nao_precisa('a6d20000-0000-4000-8000-000000000001', 'valor_devolvido') $$, 'T marca a sessão de hoje como "não precisa"');
select lives_ok($$ select public.nota_nao_precisa('a6d20000-0000-4000-8000-000000000002', 'ja_coberta') $$, 'e a do mês passado');
select is(public.notas_pendentes_resumo(), '{"iniciou": true, "meses": []}'::jsonb, 'sem cobranças faltando, o lembrete não traz mês nenhum');
select is(public.notas_do_mes(public._pgtap_mes_atual()) -> 'a_receber', '{"qtd": 1, "valor": 50}'::jsonb, 'a sessão a receber de hoje aparece em "a receber"');
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000a1');
select is(public.notas_pendentes_resumo(),
  jsonb_build_object('iniciou', true, 'meses', jsonb_build_array(
    jsonb_build_object('mes', to_char(public._pgtap_mes_atual(), 'YYYY-MM-DD'), 'qtd', 4, 'valor', 1830))),
  'o administrador, que anotou notas de sessão, recebe o lembrete e ele conta o pacote e as 3 sessões de hoje sem nota');
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000b1');
select is(public.notas_pendentes_resumo() ->> 'iniciou', 'false', 'o profissional da clínica não recebe o lembrete');
reset role;

-- ═══ 7) Planilha da contabilidade ═══
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select is(jsonb_array_length(public.notas_planilha('2026-03-01') -> 'itens'), 7, 'a planilha de março traz as 7 cobranças pagas do mês');
select ok(position('cpf' in (public.notas_planilha('2026-03-01') -> 'itens')::text) = 0, 'sem ligar a opção, o CPF não sai');
select is((select count(*)::int from jsonb_array_elements(public.notas_planilha('2026-03-01', null, false, true) -> 'itens') e where e ? 'cpf'), 3,
  'ligando a opção, o CPF vai nas 3 sessões do cliente que tem CPF; as dos outros ficam sem');
select is((select e ->> 'cpf' from jsonb_array_elements(public.notas_planilha('2026-03-01', null, false, true) -> 'itens') e where e ->> 'venda_id' = 'a6d10000-0000-4000-8000-000000000001'),
  '52998224725', 'o CPF é o do cadastro do cliente (o banco guarda só os números)');
select is(jsonb_array_length(public.notas_planilha('2026-03-01', null, true, false) -> 'itens'), 6, 'só as que faltam nota: a sessão com nota fica de fora');
select is(jsonb_array_length(public.notas_planilha('2026-03-01', 'a6a10000-0000-4000-8000-0000000000b1') -> 'itens'), 6, 'filtrando pelo B, só as dele (a do administrador fica de fora)');
select is(jsonb_array_length(public.notas_planilha(public._pgtap_mes_atual()) -> 'itens'), 4, 'a planilha do mês de hoje também traz o pacote e as sessões do fluxo real');
select throws_ok($$ select public.notas_planilha('2025-01-01') $$, 'P0001', 'nada_para_baixar', 'mês sem cobranças não gera planilha');
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000e1');
select is((select e ->> 'cpf' from jsonb_array_elements(public.notas_planilha('2026-03-01', null, false, true) -> 'itens') e), '11144477735',
  'quem atende sozinho baixa a planilha das próprias sessões, com o CPF do cliente dele');
reset role;
select is((select count(*)::int from public.notas_planilhas_baixadas where baixado_por = 'a6a10000-0000-4000-8000-0000000000a1' and mes = '2026-03-01'), 6,
  'cada chamada com cobranças ficou registrada com quem baixou (foram 6 de março)');
select is((select max(qtd_linhas) from public.notas_planilhas_baixadas where baixado_por = 'a6a10000-0000-4000-8000-0000000000a1' and mes = '2026-03-01' and incluiu_cpf), 7,
  'o registro guarda quantas linhas saíram e se o CPF foi junto');

-- ═══ 8) Desmarcar o atendimento apaga a sessão e leva a anotação junto ═══
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select lives_ok($$ select public.nota_anotar(public._pgtap_sessao('a6b10000-0000-4000-8000-000000000001'), '4001', public._pgtap_dia(0)) $$, 'o administrador anota a nota da sessão cobrada hoje');
reset role;
delete from public.controle_sessoes where agendamento_id = 'a6b10000-0000-4000-8000-000000000001';
select is((select count(*)::int from public.vendas_nota where numero_nota = '4001'), 0, 'desmarcar o atendimento (a sessão some) não fica travado pela anotação, e ela some junto');
select public._pgtap_eu('a6a10000-0000-4000-8000-0000000000a1');
set local role authenticated;
select is(jsonb_array_length(public.notas_do_mes(public._pgtap_mes_atual()) -> 'itens'), 3, 'a lista do mês perde a sessão que foi desfeita');
reset role;

select * from finish();
rollback;
