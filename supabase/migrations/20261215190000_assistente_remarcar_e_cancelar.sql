-- Assistente virtual da clínica: REMARCAR e CANCELAR (banco).
--
-- Mesmo desenho do "marcar": a IA só PROPÕE (não grava nada); a proposta é conferida no servidor e guardada com um resumo montado a
-- partir do banco; só a pessoa que recebeu a proposta confirma, num botão da tela, e o banco confere tudo DE NOVO na hora de gravar.
--  * assistente_propor_remarcacao(pedido, consulta, profissional, inicio, setor): move uma consulta para um horário LIVRE da agenda
--    de um profissional da clínica (o mesmo ou outro). Mesmas regras da marcação: profissional que atende, setor, horário livre,
--    cliente sem outra consulta no mesmo horário. A consulta tem de ser da clínica, de cliente da clínica, ainda por vir e ativa
--    (confirmada ou pendente); compromisso sem cliente, bloqueio, falta, concluída e cancelada ficam fora.
--  * assistente_propor_cancelamento(pedido, consulta): mesmas exigências da consulta; só muda o status para cancelado (é o que a
--    Agenda da clínica já faz).
--  * assistente_confirmar_acao: passa a executar também 'remarcar' e 'cancelar'. A proposta guarda como a consulta estava
--    (profissional e horário); se alguém mexeu nela depois ("consulta_mudou"), a proposta falha e nada é gravado.
-- As conferências ficam em duas funções internas, usadas pelo propor e pelo confirmar, para as duas etapas nunca divergirem.
-- Quem usa continua sendo só o administrador e a Recepção (clinica_que_agendo()). O profissional que ganha, perde ou tem a consulta
-- cancelada é avisado (notificação), como já é na marcação. Tudo aditivo.
--
-- Limite conhecido: o horário só vale se estiver livre na agenda; um horário que se sobrepõe à própria consulta (ex.: andar 30
-- minutos numa consulta de 60) não aparece como livre. Nesse caso o assistente propõe outro horário.

alter table public.clinica_assistente_acoes drop constraint if exists clinica_assistente_acoes_tipo_check;
alter table public.clinica_assistente_acoes
  add constraint clinica_assistente_acoes_tipo_check check (tipo in ('marcar', 'remarcar', 'cancelar'));

-- ── 1) Conferência da consulta (compartilhada) ──────────────────────────────────────────────────────────────────
create or replace function public.assistente_conferir_consulta(p_clinica uuid, p_agendamento uuid)
returns public.agendamentos language plpgsql security definer set search_path = public as $$
declare v_a public.agendamentos%rowtype;
begin
  select * into v_a from public.agendamentos where id = p_agendamento and clinica_id = p_clinica;
  if v_a.id is null then raise exception 'consulta_invalida' using errcode = 'P0001'; end if;
  if v_a.status is distinct from 'confirmado' and v_a.status is distinct from 'pendente' then
    raise exception 'consulta_nao_alteravel' using errcode = 'P0001';
  end if;
  if v_a.paciente_id is null then raise exception 'consulta_sem_cliente' using errcode = 'P0001'; end if;
  if v_a.data_inicio <= now() then raise exception 'consulta_ja_passou' using errcode = 'P0001'; end if;
  if not public.cliente_da_clinica(v_a.paciente_id, p_clinica) then raise exception 'cliente_invalido' using errcode = 'P0001'; end if;
  return v_a;
end; $$;
revoke all on function public.assistente_conferir_consulta(uuid, uuid) from public, anon, authenticated;

-- ── 2) Conferência do novo horário (compartilhada pelo propor e pelo confirmar) ─────────────────────────────────
create or replace function public.assistente_conferir_remarcacao(
  p_clinica uuid, p_agendamento uuid, p_profissional uuid, p_inicio timestamptz, p_local uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_a public.agendamentos%rowtype;
  v_prof uuid;
  v_membro uuid;
  v_locais uuid[];
  v_local uuid := p_local;
  v_dia date;
  v_slot record;
begin
  v_a := public.assistente_conferir_consulta(p_clinica, p_agendamento);
  if p_inicio is null then raise exception 'valor_invalido' using errcode = 'P0001'; end if;
  v_prof := coalesce(p_profissional, v_a.terapeuta_id);

  select m.id into v_membro from public.clinica_membros m
   where m.clinica_id = p_clinica and m.user_id = v_prof and m.status = 'ativo' and public.atende_na_clinica(m.user_id, p_clinica);
  if v_membro is null then raise exception 'profissional_invalido' using errcode = 'P0001'; end if;

  v_locais := array(select public.clinica_locais_do_membro(v_membro));
  if v_local is not null then
    if not (v_local = any (v_locais)) then
      if exists (select 1 from public.clinica_locais l where l.id = v_local and l.clinica_id = p_clinica and l.ativo) then
        raise exception 'profissional_fora_do_local' using errcode = 'P0001';
      end if;
      raise exception 'local_invalido' using errcode = 'P0001';
    end if;
  elsif v_a.local_id is not null and v_a.local_id = any (v_locais) then
    v_local := v_a.local_id;
  elsif cardinality(v_locais) = 1 then
    v_local := v_locais[1];
  elsif cardinality(v_locais) > 1 then
    raise exception 'local_obrigatorio' using errcode = 'P0001';
  end if;

  if v_prof = v_a.terapeuta_id and p_inicio = v_a.data_inicio and (p_local is null or p_local = v_a.local_id) then
    raise exception 'sem_mudanca' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('clinica_agenda:' || v_prof::text, 0));

  v_dia := (p_inicio at time zone 'America/Sao_Paulo')::date;
  select s.inicio, s.fim into v_slot from public.clinica_horarios_do_profissional(v_prof, v_dia, v_dia) s where s.inicio = p_inicio;
  if v_slot.inicio is null then raise exception 'horario_indisponivel' using errcode = 'P0001'; end if;

  if exists (select 1 from public.agendamentos x
              where x.paciente_id = v_a.paciente_id and x.id <> v_a.id and x.status is distinct from 'cancelado'
                and x.data_inicio < v_slot.fim and x.data_fim > v_slot.inicio) then
    raise exception 'cliente_ocupado' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'profissional', v_prof, 'inicio', v_slot.inicio, 'fim', v_slot.fim, 'local', v_local,
    'cliente', v_a.paciente_id, 'profissional_anterior', v_a.terapeuta_id,
    'inicio_anterior', v_a.data_inicio, 'fim_anterior', v_a.data_fim, 'local_anterior', v_a.local_id,
    'tipo', coalesce(v_a.tipo_atendimento, 'retorno'));
end; $$;
revoke all on function public.assistente_conferir_remarcacao(uuid, uuid, uuid, timestamptz, uuid) from public, anon, authenticated;

-- ── 3) Propor remarcação (não grava a consulta) ─────────────────────────────────────────────────────────────────
create or replace function public.assistente_propor_remarcacao(
  p_pedido uuid, p_agendamento uuid, p_inicio timestamptz, p_profissional uuid default null, p_local uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_clinica uuid;
  v_pedido public.clinica_assistente_pedidos%rowtype;
  v_c jsonb;
  v_pendentes integer;
  v_cliente_nome text;
  v_prof_nome text;
  v_prof_anterior_nome text;
  v_local_nome text;
  v_resumo jsonb;
  v_id uuid;
  v_expira timestamptz := now() + interval '15 minutes';
begin
  if v_uid is null then raise exception 'nao_autenticado' using errcode = '42501'; end if;
  v_clinica := public.clinica_que_agendo();
  if v_clinica is null then raise exception 'so_administrador_ou_recepcao' using errcode = '42501'; end if;

  select * into v_pedido from public.clinica_assistente_pedidos where id = p_pedido and user_id = v_uid and clinica_id = v_clinica and status = 'iniciado';
  if v_pedido.id is null then raise exception 'pedido_invalido' using errcode = 'P0001'; end if;
  if p_agendamento is null or p_inicio is null then raise exception 'valor_invalido' using errcode = 'P0001'; end if;

  v_c := public.assistente_conferir_remarcacao(v_clinica, p_agendamento, p_profissional, p_inicio, p_local);

  select count(*)::int into v_pendentes from public.clinica_assistente_acoes a
   where a.user_id = v_uid and a.status = 'proposta' and a.expira_em > now();
  if v_pendentes >= 10 then raise exception 'muitas_propostas_pendentes' using errcode = 'P0001'; end if;

  select nullif(btrim(coalesce(nome, '') || ' ' || coalesce(sobrenome, '')), '') into v_cliente_nome
    from public.pacientes where id = (v_c ->> 'cliente')::uuid;
  select nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), '') into v_prof_nome
    from public.profiles pr where pr.user_id = (v_c ->> 'profissional')::uuid;
  if (v_c ->> 'profissional') is distinct from (v_c ->> 'profissional_anterior') then
    select nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), '') into v_prof_anterior_nome
      from public.profiles pr where pr.user_id = (v_c ->> 'profissional_anterior')::uuid;
  end if;
  if (v_c ->> 'local') is not null then
    select l.nome into v_local_nome from public.clinica_locais l where l.id = (v_c ->> 'local')::uuid;
  end if;

  v_resumo := jsonb_build_object(
    'acao', 'remarcar',
    'agendamento_id', p_agendamento,
    'cliente_id', v_c -> 'cliente',
    'cliente_nome', coalesce(v_cliente_nome, 'Cliente'),
    'profissional_id', v_c -> 'profissional',
    'profissional_nome', coalesce(v_prof_nome, 'Profissional'),
    'profissional_anterior_nome', case when v_prof_anterior_nome is not null or (v_c ->> 'profissional') is distinct from (v_c ->> 'profissional_anterior')
                                       then coalesce(v_prof_anterior_nome, 'Profissional') end,
    'local_id', v_c -> 'local',
    'local_nome', v_local_nome,
    'inicio', v_c -> 'inicio',
    'fim', v_c -> 'fim',
    'inicio_anterior', v_c -> 'inicio_anterior',
    'fim_anterior', v_c -> 'fim_anterior',
    'tipo', v_c -> 'tipo');

  insert into public.clinica_assistente_acoes (clinica_id, user_id, pedido_id, tipo, parametros, resumo, expira_em)
  values (v_clinica, v_uid, v_pedido.id, 'remarcar',
          jsonb_build_object('agendamento', p_agendamento, 'profissional', v_c -> 'profissional', 'inicio', v_c -> 'inicio',
                             'local', v_c -> 'local', 'de_profissional', v_c -> 'profissional_anterior', 'de_inicio', v_c -> 'inicio_anterior'),
          v_resumo, v_expira)
  returning id into v_id;

  return jsonb_build_object('acao_id', v_id, 'resumo', v_resumo, 'expira_em', v_expira);
end; $$;
revoke all on function public.assistente_propor_remarcacao(uuid, uuid, timestamptz, uuid, uuid) from public, anon;
grant execute on function public.assistente_propor_remarcacao(uuid, uuid, timestamptz, uuid, uuid) to authenticated;

-- ── 4) Propor cancelamento (não cancela a consulta) ─────────────────────────────────────────────────────────────
create or replace function public.assistente_propor_cancelamento(p_pedido uuid, p_agendamento uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_clinica uuid;
  v_pedido public.clinica_assistente_pedidos%rowtype;
  v_a public.agendamentos%rowtype;
  v_pendentes integer;
  v_cliente_nome text;
  v_prof_nome text;
  v_local_nome text;
  v_resumo jsonb;
  v_id uuid;
  v_expira timestamptz := now() + interval '15 minutes';
begin
  if v_uid is null then raise exception 'nao_autenticado' using errcode = '42501'; end if;
  v_clinica := public.clinica_que_agendo();
  if v_clinica is null then raise exception 'so_administrador_ou_recepcao' using errcode = '42501'; end if;

  select * into v_pedido from public.clinica_assistente_pedidos where id = p_pedido and user_id = v_uid and clinica_id = v_clinica and status = 'iniciado';
  if v_pedido.id is null then raise exception 'pedido_invalido' using errcode = 'P0001'; end if;
  if p_agendamento is null then raise exception 'valor_invalido' using errcode = 'P0001'; end if;

  v_a := public.assistente_conferir_consulta(v_clinica, p_agendamento);

  select count(*)::int into v_pendentes from public.clinica_assistente_acoes a
   where a.user_id = v_uid and a.status = 'proposta' and a.expira_em > now();
  if v_pendentes >= 10 then raise exception 'muitas_propostas_pendentes' using errcode = 'P0001'; end if;

  select nullif(btrim(coalesce(nome, '') || ' ' || coalesce(sobrenome, '')), '') into v_cliente_nome from public.pacientes where id = v_a.paciente_id;
  select nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), '') into v_prof_nome from public.profiles pr where pr.user_id = v_a.terapeuta_id;
  if v_a.local_id is not null then
    select l.nome into v_local_nome from public.clinica_locais l where l.id = v_a.local_id;
  end if;

  v_resumo := jsonb_build_object(
    'acao', 'cancelar',
    'agendamento_id', v_a.id,
    'cliente_id', v_a.paciente_id,
    'cliente_nome', coalesce(v_cliente_nome, 'Cliente'),
    'profissional_id', v_a.terapeuta_id,
    'profissional_nome', coalesce(v_prof_nome, 'Profissional'),
    'local_id', v_a.local_id,
    'local_nome', v_local_nome,
    'inicio', v_a.data_inicio,
    'fim', v_a.data_fim,
    'tipo', coalesce(v_a.tipo_atendimento, 'retorno'));

  insert into public.clinica_assistente_acoes (clinica_id, user_id, pedido_id, tipo, parametros, resumo, expira_em)
  values (v_clinica, v_uid, v_pedido.id, 'cancelar',
          jsonb_build_object('agendamento', v_a.id, 'de_profissional', v_a.terapeuta_id, 'de_inicio', v_a.data_inicio),
          v_resumo, v_expira)
  returning id into v_id;

  return jsonb_build_object('acao_id', v_id, 'resumo', v_resumo, 'expira_em', v_expira);
end; $$;
revoke all on function public.assistente_propor_cancelamento(uuid, uuid) from public, anon;
grant execute on function public.assistente_propor_cancelamento(uuid, uuid) to authenticated;

-- ── 5) Confirmar: marcar, remarcar ou cancelar (só a pessoa que recebeu a proposta; a IA não passa por aqui) ────
create or replace function public.assistente_confirmar_acao(p_acao uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_clinica uuid;
  v_a public.clinica_assistente_acoes%rowtype;
  v_ag public.agendamentos%rowtype;
  v_c jsonb;
  v_agendamento uuid;
  v_codigo text;
  v_nome_cliente text;
begin
  if v_uid is null then raise exception 'nao_autenticado' using errcode = '42501'; end if;
  v_clinica := public.clinica_que_agendo();
  if v_clinica is null then raise exception 'so_administrador_ou_recepcao' using errcode = '42501'; end if;

  select * into v_a from public.clinica_assistente_acoes where id = p_acao and user_id = v_uid and clinica_id = v_clinica for update;
  if v_a.id is null then raise exception 'acao_invalida' using errcode = 'P0001'; end if;

  if v_a.status <> 'proposta' then
    return jsonb_build_object('ok', false, 'erro', 'acao_ja_decidida', 'status', v_a.status);
  end if;
  if v_a.expira_em <= now() then
    update public.clinica_assistente_acoes set status = 'expirada', decidida_em = now() where id = v_a.id;
    return jsonb_build_object('ok', false, 'erro', 'proposta_expirada', 'status', 'expirada');
  end if;

  begin
    if v_a.tipo = 'marcar' then
      v_agendamento := public.clinica_agendar_para(
        (v_a.parametros ->> 'profissional')::uuid, (v_a.parametros ->> 'cliente')::uuid, (v_a.parametros ->> 'inicio')::timestamptz,
        nullif(v_a.parametros ->> 'local', '')::uuid, v_a.parametros ->> 'tipo', v_a.parametros ->> 'observacoes');

    else
      -- Remarcar e cancelar mexem numa consulta que já existe: trava a linha e confere que ela continua como estava na proposta.
      select * into v_ag from public.agendamentos where id = (v_a.parametros ->> 'agendamento')::uuid and clinica_id = v_clinica for update;
      if v_ag.id is null then raise exception 'consulta_invalida'; end if;
      if v_ag.terapeuta_id is distinct from (v_a.parametros ->> 'de_profissional')::uuid
         or v_ag.data_inicio is distinct from (v_a.parametros ->> 'de_inicio')::timestamptz then
        raise exception 'consulta_mudou';
      end if;
      perform public.assistente_conferir_consulta(v_clinica, v_ag.id);
      select nullif(btrim(coalesce(nome, '') || ' ' || coalesce(sobrenome, '')), '') into v_nome_cliente from public.pacientes where id = v_ag.paciente_id;

      if v_a.tipo = 'remarcar' then
        v_c := public.assistente_conferir_remarcacao(
          v_clinica, v_ag.id, (v_a.parametros ->> 'profissional')::uuid, (v_a.parametros ->> 'inicio')::timestamptz,
          nullif(v_a.parametros ->> 'local', '')::uuid);
        update public.agendamentos
           set terapeuta_id = (v_c ->> 'profissional')::uuid,
               data_inicio = (v_c ->> 'inicio')::timestamptz,
               data_fim = (v_c ->> 'fim')::timestamptz,
               local_id = nullif(v_c ->> 'local', '')::uuid
         where id = v_ag.id;
        v_agendamento := v_ag.id;

        begin
          if (v_c ->> 'profissional')::uuid <> v_uid then
            insert into public.notificacoes (terapeuta_id, tipo, titulo, descricao, rota, metadata)
            values ((v_c ->> 'profissional')::uuid, 'consulta_remarcada_pela_equipe', 'Consulta remarcada na sua agenda',
                    coalesce(v_nome_cliente, 'Cliente') || ' agora em '
                      || to_char((v_c ->> 'inicio')::timestamptz at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI') || '.',
                    '/agenda', jsonb_build_object('agendamento_id', v_ag.id, 'cliente_id', v_ag.paciente_id));
          end if;
          if (v_c ->> 'profissional_anterior')::uuid <> (v_c ->> 'profissional')::uuid and (v_c ->> 'profissional_anterior')::uuid <> v_uid then
            insert into public.notificacoes (terapeuta_id, tipo, titulo, descricao, rota, metadata)
            values ((v_c ->> 'profissional_anterior')::uuid, 'consulta_remarcada_pela_equipe', 'Consulta saiu da sua agenda',
                    coalesce(v_nome_cliente, 'Cliente') || ' (era em '
                      || to_char((v_c ->> 'inicio_anterior')::timestamptz at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI') || ') foi passada para outro profissional.',
                    '/agenda', jsonb_build_object('agendamento_id', v_ag.id, 'cliente_id', v_ag.paciente_id));
          end if;
        exception when others then
          raise warning 'assistente_confirmar_acao: aviso de remarcacao nao registrado (%)', sqlerrm;
        end;

      else
        update public.agendamentos set status = 'cancelado' where id = v_ag.id;
        v_agendamento := v_ag.id;

        begin
          if v_ag.terapeuta_id <> v_uid then
            insert into public.notificacoes (terapeuta_id, tipo, titulo, descricao, rota, metadata)
            values (v_ag.terapeuta_id, 'consulta_cancelada_pela_equipe', 'Consulta cancelada na sua agenda',
                    coalesce(v_nome_cliente, 'Cliente') || ' em '
                      || to_char(v_ag.data_inicio at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI') || '.',
                    '/agenda', jsonb_build_object('agendamento_id', v_ag.id, 'cliente_id', v_ag.paciente_id));
          end if;
        exception when others then
          raise warning 'assistente_confirmar_acao: aviso de cancelamento nao registrado (%)', sqlerrm;
        end;
      end if;
    end if;
  exception when others then
    v_codigo := left(btrim(split_part(sqlerrm, ':', 1)), 80);
    update public.clinica_assistente_acoes set status = 'falhou', erro = left(sqlerrm, 300), decidida_em = now() where id = v_a.id;
    return jsonb_build_object('ok', false, 'erro', v_codigo, 'status', 'falhou');
  end;

  update public.clinica_assistente_acoes set status = 'executada', agendamento_id = v_agendamento, decidida_em = now() where id = v_a.id;
  return jsonb_build_object('ok', true, 'agendamento_id', v_agendamento, 'status', 'executada');
end; $$;
revoke all on function public.assistente_confirmar_acao(uuid) from public, anon;
grant execute on function public.assistente_confirmar_acao(uuid) to authenticated;
