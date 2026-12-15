-- Funções SECURITY DEFINER que só o app logado usa não ficam abertas a visitante sem login; usuário logado e a service role
-- continuam executando. match_ai_cache (cache de respostas de IA) é só da service role. Os fluxos públicos por token seguem abertos.
begin;
select plan(8);

select is(
  (select coalesce(array_agg(p.proname::text order by p.proname::text), '{}'::text[])
     from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('convidar_clinica', 'cancelar_convite_clinica', 'remover_membro_clinica', 'aceitar_convite_clinica',
                        'excluir_paciente_completo', 'ganhar_xp', 'aceitar_solicitacao_conexao', 'minhas_solicitacoes_conexao')
      and has_function_privilege('anon', p.oid, 'execute')),
  '{}'::text[],
  'visitante sem login não executa nenhuma das funções do app logado');

select is(
  (select count(*)::int from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('convidar_clinica', 'cancelar_convite_clinica', 'remover_membro_clinica', 'aceitar_convite_clinica',
                        'excluir_paciente_completo', 'ganhar_xp', 'aceitar_solicitacao_conexao', 'minhas_solicitacoes_conexao')
      and has_function_privilege('authenticated', p.oid, 'execute') and has_function_privilege('service_role', p.oid, 'execute')),
  8,
  'usuário logado e service role continuam executando as 8');

select is(
  (select count(*)::int from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = 'match_ai_cache'
      and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))),
  0,
  'o cache de respostas de IA não é consultável por visitante nem por usuário logado');

select is(
  (select count(*)::int from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = 'match_ai_cache'
      and not has_function_privilege('service_role', p.oid, 'execute')),
  0,
  'a service role (Edge Functions) continua consultando o cache');

select is(
  (select count(*)::int from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('get_funil_publico', 'salvar_fase_myid', 'get_agenda_link_by_token', 'link_avaliacao_valido', 'get_treino_por_token')
      and has_function_privilege('anon', p.oid, 'execute')),
  5,
  'os fluxos públicos por token continuam abertos ao visitante');

insert into auth.users (id, email) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'terapeuta.a@teste.invalid');
insert into public.pacientes (id, terapeuta_id, nome) values ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Cliente A');

select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$select public.excluir_paciente_completo('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1')$$, '42501', null, 'visitante não consegue excluir cliente');
select throws_ok($$select public.convidar_clinica('x@teste.invalid', 'profissional')$$, '42501', null, 'visitante não consegue convidar para a clínica');

reset role;
select is((select count(*)::int from public.pacientes where id = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'), 1, 'e o cliente continua lá');

select * from finish();
rollback;
