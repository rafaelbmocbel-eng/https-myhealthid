-- Assistente virtual da equipe: limpeza do registro (decisão do Rafael, 15/12/2026: guardar 12 meses).
--
-- A mensagem que a pessoa escreve ao assistente pode conter nome de cliente, e o resumo de cada proposta de marcação guarda o nome do
-- cliente. Por isso, uma vez por dia o banco apaga os pedidos (clinica_assistente_pedidos) e as propostas (clinica_assistente_acoes)
-- com mais de 12 meses. A consulta que a pessoa confirmou continua na agenda: a proposta só aponta para ela, e apagar a proposta não
-- mexe no agendamento. O uso de IA continua medido em ai_usage_log, que não guarda a mensagem.
-- Ninguém chama a função pelo app: só o agendador do banco (pg_cron) e o administrador do sistema.

create or replace function public.assistente_apagar_registros_antigos()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_corte timestamptz := now() - interval '12 months';
  v_acoes integer;
  v_pedidos integer;
begin
  delete from public.clinica_assistente_acoes where criada_em < v_corte;
  get diagnostics v_acoes = row_count;
  delete from public.clinica_assistente_pedidos where criado_em < v_corte;
  get diagnostics v_pedidos = row_count;
  return jsonb_build_object('pedidos_apagados', v_pedidos, 'propostas_apagadas', v_acoes);
end; $$;
revoke all on function public.assistente_apagar_registros_antigos() from public, anon, authenticated;

-- Todo dia às 06:17 UTC (03:17 em Brasília), fora do horário de uso. O bloco só age onde existe o pg_cron (bancos locais e de teste não têm).
do $agendar$
begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobname) from cron.job where jobname = 'assistente-apagar-registros-antigos';
    perform cron.schedule('assistente-apagar-registros-antigos', '17 6 * * *', 'select public.assistente_apagar_registros_antigos();');
  end if;
end
$agendar$;
