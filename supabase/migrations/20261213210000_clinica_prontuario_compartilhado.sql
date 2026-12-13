-- PLANO CLÍNICA, etapa 3a — o histórico clínico do cliente da clínica é de todos os profissionais da clínica.
--
-- Decisão do Rafael: "todos os profissionais devem ter acesso ao histórico clínico do cliente, para o atendimento ser
-- interdisciplinar". Isto substitui a regra da etapa 2, em que o prontuário ficava só com o profissional responsável.
--
-- Regras desta etapa:
--  * quem é administrador (dono) ou profissional ATIVO de uma clínica LÊ o cadastro e o histórico clínico de todos os clientes
--    da própria clínica (clientes com o carimbo clinica_id dela). A recepção NÃO lê prontuário (ela segue só com a lista
--    administrativa, por clinica_clientes);
--  * é só LEITURA. Criar continua possível com a própria autoria (cada registro leva o nome de quem escreveu) e editar ou apagar
--    continua só para o autor: nenhuma política de escrita existente muda;
--  * o financeiro, as mensagens e a agenda NÃO entram aqui: o financeiro segue só do administrador (etapa 2) e as conversas,
--    avisos e a agenda seguem de quem os criou. As tabelas que ficam de fora estão listadas abaixo, com o motivo;
--  * quem sai da clínica deixa de ler; o que ele escreveu continua na ficha do cliente para a equipe;
--  * quem atende sozinho (sem clínica) não muda em nada.
-- Tudo aditivo: duas funções internas e políticas de leitura novas; nenhuma política existente é alterada.

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 1) Quem é da equipe clínica e quais clientes são da clínica dela
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- Clínica em que quem está logado atua como profissional (administrador ou profissional ativo; recepção não). Nula para os demais.
create or replace function public.clinica_que_atendo()
returns uuid language sql stable security definer set search_path = public as $$
  select m.clinica_id
    from public.clinica_membros m
    join public.clinicas c on c.id = m.clinica_id and c.ativa
   where m.user_id = auth.uid() and m.status = 'ativo' and m.papel in ('dono', 'profissional')
   limit 1
$$;
revoke all on function public.clinica_que_atendo() from public, anon;
grant execute on function public.clinica_que_atendo() to authenticated;

-- Clientes da clínica de quem está logado (vazio para quem não atende em clínica). Usada pelas políticas de leitura abaixo.
create or replace function public.ids_clientes_da_minha_clinica()
returns setof uuid language sql stable security definer set search_path = public as $$
  select p.id from public.pacientes p
   where p.clinica_id is not null and p.clinica_id = public.clinica_que_atendo()
$$;
revoke all on function public.ids_clientes_da_minha_clinica() from public, anon;
grant execute on function public.ids_clientes_da_minha_clinica() to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 2) O cadastro do cliente
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
drop policy if exists "Profissionais da clinica leem os clientes da clinica" on public.pacientes;
create policy "Profissionais da clinica leem os clientes da clinica" on public.pacientes for select to authenticated
  using (clinica_id is not null and clinica_id = (select public.clinica_que_atendo()));

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 3) O histórico clínico (tabelas ligadas ao cliente por paciente_id)
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- Ficam FORA, de propósito (cada uma segue só com quem a criou ou com o administrador):
--   financeiro  → cassi_financeiro_clientes, guias_cassi, tiss_guias, pacotes_sessoes, pagamentos_paciente,
--                 pagamentos_paciente_auditoria, vendas, controle_sessoes, wellness_assinaturas, recompensas_resgates
--   agenda/avisos → agendamentos, agenda_lista_espera, links_agenda_paciente, links_avaliacao, evento_inscricoes,
--                 paciente_servicos, checkin_pedidos, checkin_preferencias, clinica_pacientes_lixeira
--   mensagens   → agente_disparos, mensagens_whatsapp, whatsapp_conversas, notificacao_envios, chat_mensagens
--   outros      → nps_respostas, pesquisas_nps, xp_eventos, paciente_dicas, voice_assessment_jobs, wearable_sync_log
do $$
declare t text;
begin
  foreach t in array array[
    'antropometria', 'atestados_medicos', 'avaliacoes', 'avaliacoes_cob_zero', 'avaliacoes_identidade', 'avaliacoes_voz',
    'body_composition', 'checkins_semanais', 'daily_logs', 'diagnosticos_paciente', 'diretrizes_profissionais',
    'documentos_emitidos', 'escalas_psicologia', 'eventos_clinicos_anatomicos', 'evolucao_paciente', 'exames_importados',
    'exames_presenciais', 'health_metrics', 'historia_vida_paciente', 'meal_logs', 'missao_checkins', 'myid_acoes_checklist',
    'myid_avaliacoes', 'myid_dimension_insights_cache', 'myid_foco_ciclo', 'notas_prontuario', 'nutricao_anamnese',
    'paciente_missoes', 'plano_cliente_chancela', 'plano_ia_treino_feito', 'planos_alimentares', 'planos_ia_cliente',
    'planos_treino', 'prescricoes_paciente', 'progresso_exercicios', 'protocolo_progressao', 'protocolos', 'protocolos_cob_zero',
    'questionarios_clinicos', 'recordatorios_24h', 'relatorios_avaliacao', 'respostas_avaliacao_paciente', 'sinais_vitais',
    'sleep_logs', 'studio_execucoes', 'studio_medidas', 'studio_notas', 'studio_periodizacoes', 'studio_treinos',
    'termos_consentimento', 'testes_funcionais_paciente', 'wearable_alertas', 'water_logs'
  ]
  loop
    execute format('drop policy if exists %I on public.%I', 'Profissionais da clinica leem o historico do cliente', t);
    execute format('create policy %I on public.%I for select to authenticated using (paciente_id in (select public.ids_clientes_da_minha_clinica()))',
                   'Profissionais da clinica leem o historico do cliente', t);
  end loop;
end $$;
