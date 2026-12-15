-- Plano Clínica, etapa 3d: horários livres por profissional e local, e marcação feita pela administração em nome do profissional.
--
-- Decisões do Rafael: o administrador e a Recepção cuidam da agenda de todos e a clínica tem vários locais. O assistente
-- virtual (próxima etapa) e a agenda da clínica precisam das MESMAS respostas, e a checagem de horário ocupado é feita aqui
-- no servidor, nunca só pela tela ou pela IA. Duas funções para quem cuida da agenda da clínica (administrador ou Recepção,
-- pela clinica_que_agendo() da etapa da Recepção):
--  * clinica_horarios_livres(profissional, local, de, ate, limite): horários livres de quem atende na clínica, pelas MESMAS
--    regras da agenda pública e da tela "Vagas" (dias da semana, turnos do dia ou horário corrido, duração padrão + intervalo
--    entre sessões, vagas por horário, bloqueio fecha o horário inteiro, cancelado libera). Diferença importante: a conta
--    sobreposição de intervalos (a tela e o bot olhavam só o início). Fuso fixo de São Paulo.
--  * clinica_agendar_para(profissional, cliente, inicio, local, tipo, observacoes): marca a consulta no horário livre, com
--    trava por profissional (duas marcações ao mesmo tempo não passam pelo mesmo horário), sem marcar o mesmo cliente em dois
--    lugares ao mesmo tempo, e com o local exigido quando há mais de um possível (mesma regra da tela da agenda).
-- Quem atende = o que atende_na_clinica() diz (profissional ativo, ou o administrador quando atende). Quem não configurou a
-- agenda não tem horários. Cliente só entra se já está carimbado na clínica (aceitou o termo atual do cuidado em equipe).
-- Tudo aditivo; em produção ainda não existe nenhuma clínica.

-- ── 1) Locais em que o membro atende ─────────────────────────────────────────────────────────────────────────────
-- Mesma regra da tela: os locais ativos a que o administrador o ligou; se não foi ligado a nenhum, vale qualquer local ativo.
create or replace function public.clinica_locais_do_membro(p_membro uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  select l.id
    from public.clinica_membros m
    join public.clinica_locais l on l.clinica_id = m.clinica_id and l.ativo
   where m.id = p_membro
     and (exists (select 1 from public.clinica_membro_locais ml where ml.membro_id = m.id and ml.local_id = l.id)
          or not exists (select 1 from public.clinica_membro_locais ml
                          join public.clinica_locais l2 on l2.id = ml.local_id and l2.ativo
                         where ml.membro_id = m.id))
$$;
revoke all on function public.clinica_locais_do_membro(uuid) from public, anon, authenticated;

-- ── 2) Horários livres de UM profissional (uso interno das duas funções abaixo) ─────────────────────────────────
create or replace function public.clinica_horarios_do_profissional(p_user uuid, p_de date, p_ate date)
returns table (inicio timestamptz, fim timestamptz, vagas_restantes int)
language plpgsql stable security definer set search_path = public as $$
declare
  v_cfg public.config_agenda%rowtype;
  v_duracao int;
  v_intervalo int;
  v_capacidade int;
  v_dias jsonb;
  v_ativo boolean;
  v_dia date;
  v_chave text;
  v_blocos jsonb;
  v_bloco jsonb;
  v_ini int;
  v_fim int;
  v_m int;
  v_ini_ts timestamptz;
  v_fim_ts timestamptz;
  v_ocupados int;
  v_bloqueado boolean;
  v_chaves constant text[] := array['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
  v_hhmm constant text := '^([01]?[0-9]|2[0-3]):[0-5][0-9]$';
begin
  select * into v_cfg from public.config_agenda where terapeuta_id = p_user;
  if v_cfg.id is null then return; end if;

  v_duracao := greatest(coalesce(v_cfg.duracao_padrao, 45), 5);
  v_intervalo := greatest(coalesce(v_cfg.intervalo_entre_sessoes, 0), 0);
  v_capacidade := greatest(coalesce(v_cfg.vagas_por_horario, 1), 1);
  v_dias := coalesce(v_cfg.dias_semana, '{}'::jsonb);

  for v_dia in select p_de + g from generate_series(0, p_ate - p_de) g loop
    v_chave := v_chaves[extract(dow from v_dia)::int + 1];
    if jsonb_typeof(v_dias) = 'array' then
      v_ativo := v_dias @> to_jsonb(v_chave);
    elsif jsonb_typeof(v_dias) = 'object' then
      v_ativo := coalesce(v_dias ->> v_chave, '') = 'true';
    else
      v_ativo := false;
    end if;
    if not v_ativo then continue; end if;

    v_blocos := (coalesce(v_cfg.turnos, '{}'::jsonb)) -> v_chave;
    if jsonb_typeof(v_blocos) is distinct from 'array' or jsonb_array_length(v_blocos) = 0 then
      v_blocos := jsonb_build_array(jsonb_build_object(
        'inicio', to_char(v_cfg.horario_inicio, 'HH24:MI'), 'fim', to_char(v_cfg.horario_fim, 'HH24:MI')));
    end if;

    for v_bloco in select * from jsonb_array_elements(v_blocos) loop
      v_ini := null;
      v_fim := null;
      if jsonb_typeof(v_bloco) = 'object' then
        if (v_bloco ->> 'inicio') ~ v_hhmm then
          v_ini := split_part(v_bloco ->> 'inicio', ':', 1)::int * 60 + split_part(v_bloco ->> 'inicio', ':', 2)::int;
        end if;
        if (v_bloco ->> 'fim') ~ v_hhmm then
          v_fim := split_part(v_bloco ->> 'fim', ':', 1)::int * 60 + split_part(v_bloco ->> 'fim', ':', 2)::int;
        end if;
      end if;
      if v_ini is null or v_fim is null then continue; end if;

      v_m := v_ini;
      while v_m + v_duracao <= v_fim loop
        v_ini_ts := (v_dia::timestamp + make_interval(mins => v_m)) at time zone 'America/Sao_Paulo';
        if v_ini_ts > now() then
          v_fim_ts := v_ini_ts + make_interval(mins => v_duracao);
          select count(*)::int, coalesce(bool_or(a.status = 'bloqueado'), false) into v_ocupados, v_bloqueado
            from public.agendamentos a
           where a.terapeuta_id = p_user and a.status is distinct from 'cancelado'
             and a.data_inicio < v_fim_ts and a.data_fim > v_ini_ts;
          if v_ocupados < v_capacidade and not v_bloqueado then
            return query select v_ini_ts, v_fim_ts, v_capacidade - v_ocupados;
          end if;
        end if;
        v_m := v_m + v_duracao + v_intervalo;
      end loop;
    end loop;
  end loop;
end; $$;
revoke all on function public.clinica_horarios_do_profissional(uuid, date, date) from public, anon, authenticated;

-- ── 3) Horários livres da equipe para o administrador ────────────────────────────────────────────────────────────
create or replace function public.clinica_horarios_livres(
  p_profissional uuid default null, p_local uuid default null, p_de date default null, p_ate date default null, p_limite int default 200)
returns table (profissional_id uuid, profissional_nome text, inicio timestamptz, fim timestamptz, vagas_restantes int, locais uuid[])
language plpgsql stable security definer set search_path = public as $$
declare
  v_clinica uuid := public.clinica_que_agendo();
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_de date;
  v_ate date;
  v_limite int := least(greatest(coalesce(p_limite, 200), 1), 500);
begin
  if auth.uid() is null or v_clinica is null then raise exception 'so_administrador_ou_recepcao' using errcode = '42501'; end if;

  v_de := coalesce(p_de, v_hoje);
  v_ate := coalesce(p_ate, v_de + 6);
  if v_ate < v_de or v_ate - v_de > 31 then raise exception 'periodo_invalido'; end if;

  if p_local is not null and not exists (
       select 1 from public.clinica_locais l where l.id = p_local and l.clinica_id = v_clinica and l.ativo) then
    raise exception 'local_invalido';
  end if;
  if p_profissional is not null then
    if not exists (select 1 from public.clinica_membros m
                    where m.clinica_id = v_clinica and m.user_id = p_profissional and m.status = 'ativo'
                      and public.atende_na_clinica(m.user_id, v_clinica)) then
      raise exception 'profissional_invalido';
    end if;
    if p_local is not null and not exists (
         select 1 from public.clinica_membros m where m.clinica_id = v_clinica and m.user_id = p_profissional and m.status = 'ativo'
            and p_local in (select public.clinica_locais_do_membro(m.id))) then
      raise exception 'profissional_fora_do_local';
    end if;
  end if;

  return query
    select q.user_id, q.nome, s.inicio, s.fim, s.vagas_restantes, q.locais
      from (select m.user_id,
                   nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), '') as nome,
                   array(select x from public.clinica_locais_do_membro(m.id) x where p_local is null or x = p_local) as locais
              from public.clinica_membros m
              left join public.profiles pr on pr.user_id = m.user_id
             where m.clinica_id = v_clinica and m.status = 'ativo'
               and public.atende_na_clinica(m.user_id, v_clinica)
               and (p_profissional is null or m.user_id = p_profissional)
               and (p_local is null or p_local in (select public.clinica_locais_do_membro(m.id)))) q
     cross join lateral public.clinica_horarios_do_profissional(q.user_id, v_de, v_ate) s
     order by s.inicio, q.nome, q.user_id
     limit v_limite;
end; $$;
revoke all on function public.clinica_horarios_livres(uuid, uuid, date, date, int) from public, anon;
grant execute on function public.clinica_horarios_livres(uuid, uuid, date, date, int) to authenticated;

-- ── 4) Marcar em nome do profissional ────────────────────────────────────────────────────────────────────────────
create or replace function public.clinica_agendar_para(
  p_profissional uuid, p_cliente uuid, p_inicio timestamptz,
  p_local uuid default null, p_tipo text default 'retorno', p_observacoes text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_clinica uuid;
  v_cli public.clinicas%rowtype;
  v_membro uuid;
  v_cliente public.pacientes%rowtype;
  v_locais uuid[];
  v_local uuid := p_local;
  v_dia date;
  v_slot record;
  v_id uuid;
begin
  if v_uid is null then raise exception 'nao_autenticado' using errcode = '42501'; end if;
  v_clinica := public.clinica_que_agendo();
  if v_clinica is null then raise exception 'so_administrador_ou_recepcao' using errcode = '42501'; end if;
  select * into v_cli from public.clinicas where id = v_clinica;
  if p_profissional is null or p_cliente is null or p_inicio is null
     or coalesce(p_tipo, 'retorno') not in ('primeira_consulta', 'retorno', 'reavaliacao', 'outro')
     or length(coalesce(p_observacoes, '')) > 1000 then
    raise exception 'valor_invalido';
  end if;

  select m.id into v_membro from public.clinica_membros m
   where m.clinica_id = v_cli.id and m.user_id = p_profissional and m.status = 'ativo'
     and public.atende_na_clinica(m.user_id, v_cli.id);
  if v_membro is null then raise exception 'profissional_invalido'; end if;

  select * into v_cliente from public.pacientes where id = p_cliente and clinica_id = v_cli.id;
  if v_cliente.id is null then raise exception 'cliente_invalido'; end if;

  v_locais := array(select public.clinica_locais_do_membro(v_membro));
  if v_local is not null then
    if not (v_local = any (v_locais)) then
      if exists (select 1 from public.clinica_locais l where l.id = v_local and l.clinica_id = v_cli.id and l.ativo) then
        raise exception 'profissional_fora_do_local';
      end if;
      raise exception 'local_invalido';
    end if;
  elsif cardinality(v_locais) = 1 then
    v_local := v_locais[1];
  elsif cardinality(v_locais) > 1 then
    raise exception 'local_obrigatorio';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('clinica_agenda:' || p_profissional::text, 0));

  v_dia := (p_inicio at time zone 'America/Sao_Paulo')::date;
  select s.inicio, s.fim into v_slot from public.clinica_horarios_do_profissional(p_profissional, v_dia, v_dia) s
   where s.inicio = p_inicio;
  if v_slot.inicio is null then raise exception 'horario_indisponivel'; end if;

  if exists (select 1 from public.agendamentos a
              where a.paciente_id = p_cliente and a.status is distinct from 'cancelado'
                and a.data_inicio < v_slot.fim and a.data_fim > v_slot.inicio) then
    raise exception 'cliente_ocupado';
  end if;

  insert into public.agendamentos (terapeuta_id, paciente_id, titulo, data_inicio, data_fim, status, tipo_atendimento, observacoes, local_id)
  values (p_profissional, p_cliente,
          coalesce(nullif(btrim(coalesce(v_cliente.nome, '') || ' ' || coalesce(v_cliente.sobrenome, '')), ''), 'Agendamento'),
          v_slot.inicio, v_slot.fim, 'confirmado', coalesce(p_tipo, 'retorno'), nullif(btrim(coalesce(p_observacoes, '')), ''), v_local)
  returning id into v_id;

  if p_profissional <> v_uid then
    begin
      insert into public.notificacoes (terapeuta_id, tipo, titulo, descricao, rota, metadata)
      values (p_profissional, 'consulta_marcada_pela_equipe', 'Consulta marcada na sua agenda',
              btrim(coalesce(v_cliente.nome, '') || ' ' || coalesce(v_cliente.sobrenome, '')) || ' em '
                || to_char(v_slot.inicio at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI') || '.',
              '/agenda', jsonb_build_object('agendamento_id', v_id, 'cliente_id', p_cliente));
    exception when others then
      raise warning 'clinica_agendar_para: aviso ao profissional nao registrado (%)', sqlerrm;
    end;
  end if;

  return v_id;
end; $$;
revoke all on function public.clinica_agendar_para(uuid, uuid, timestamptz, uuid, text, text) from public, anon;
grant execute on function public.clinica_agendar_para(uuid, uuid, timestamptz, uuid, text, text) to authenticated;
