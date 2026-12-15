-- Funções SECURITY DEFINER (rodam com privilégio do dono, ignoram RLS) que um visitante SEM LOGIN ainda conseguia executar mesmo
-- sendo usadas só por quem está logado. Todas já conferem auth.uid() por dentro, então não havia vazamento conhecido; fechamos a
-- porta de fora para não depender só dessa conferência (defesa em profundidade).
--
-- Passam a ser executáveis só por usuário logado (authenticated) e pela service role:
--   convidar_clinica, cancelar_convite_clinica, remover_membro_clinica, aceitar_convite_clinica (tela Minha Clínica e link de convite,
--   que manda quem não está logado para o login), excluir_paciente_completo, ganhar_xp, aceitar_solicitacao_conexao e
--   minhas_solicitacoes_conexao.
--
-- match_ai_cache (busca no cache de respostas de IA) só é chamada pelas Edge Functions com a service role: sai de visitante e de
-- usuário logado. Ela busca por similaridade nas respostas de IA guardadas, que não são de ninguém em particular, mas também não
-- há motivo para a internet inteira consultar esse cache.
--
-- Reverter qualquer uma: `grant execute on function <assinatura> to anon;`.

do $$
declare
  r record;
  v_so_logado constant text[] := array[
    'convidar_clinica', 'cancelar_convite_clinica', 'remover_membro_clinica', 'aceitar_convite_clinica',
    'excluir_paciente_completo', 'ganhar_xp', 'aceitar_solicitacao_conexao', 'minhas_solicitacoes_conexao'
  ];
  v_interna constant text[] := array['match_ai_cache'];
begin
  for r in
    select p.oid::regprocedure::text as assinatura
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname = any (v_so_logado)
  loop
    execute format('revoke execute on function %s from public, anon', r.assinatura);
    execute format('grant execute on function %s to authenticated, service_role', r.assinatura);
  end loop;

  -- Em bancos sem a extensão vector (ambiente de teste local) a função não existe: o laço simplesmente não roda.
  for r in
    select p.oid::regprocedure::text as assinatura
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname = any (v_interna)
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.assinatura);
    execute format('grant execute on function %s to service_role', r.assinatura);
  end loop;

  if exists (
    select 1 from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname = any (v_so_logado)
       and (has_function_privilege('anon', p.oid, 'execute')
            or not has_function_privilege('authenticated', p.oid, 'execute')
            or not has_function_privilege('service_role', p.oid, 'execute'))
  ) then
    raise exception 'Alguma função só-para-logado ficou aberta a visitante ou fechada para usuário logado';
  end if;

  if exists (
    select 1 from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname = any (v_interna)
       and (has_function_privilege('anon', p.oid, 'execute')
            or has_function_privilege('authenticated', p.oid, 'execute')
            or not has_function_privilege('service_role', p.oid, 'execute'))
  ) then
    raise exception 'Função de uso interno ficou aberta a visitante ou usuário logado, ou fechada para a service role';
  end if;
end;
$$;
