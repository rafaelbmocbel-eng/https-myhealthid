-- Assistente virtual: agora também para o PROFISSIONAL, só na agenda dele e só com os clientes dele (banco).
--
-- Decisão do Rafael (15/12/2026): "Quero esse assistente para os profissionais também". O profissional que atende numa clínica e o que
-- atende sozinho usam o mesmo assistente, em outro escopo: o escopo "proprio". Mesmo desenho do escopo da clínica:
--  * a IA só PROPÕE (marcar, remarcar, cancelar); só o clique da pessoa na tela grava; o banco confere tudo DE NOVO na hora de gravar;
--  * o resumo do cartão vem do banco, nunca do texto da IA;
--  * todo pedido fica registrado, com teto de uso (aqui, por pessoa: 100 pedidos por dia, além dos 60 por hora que já valem para todos).
-- O que muda no escopo próprio:
--  * Só a agenda de quem pede (terapeuta_id = ele) e só os clientes dele (pacientes.terapeuta_id = ele). Nada de outro profissional.
--  * A consulta continua com o mesmo profissional: o assistente remarca o horário (e o setor, se a pessoa pedir), não passa a consulta
--    para outro. Passar cliente é com o administrador.
--  * Quem atende numa clínica com setores segue a mesma regra de setor da tela da Agenda (um setor só entra sozinho; mais de um, a
--    pessoa diz qual). Quem atende sozinho não tem setor.
--  * Nenhum aviso é gravado para a equipe: o profissional é quem está mexendo na própria agenda.
--  * O registro (pedidos e propostas) não leva o número da clínica: o administrador da clínica não vê o que o profissional pediu.
--  * Série de consultas (recorrência): mexe só na sessão pedida, e o cartão avisa que as outras da série não mudam.
-- Quem é "profissional" para o assistente: quem tem perfil de profissional (o mesmo critério da tela). Administrador e Recepção continuam
-- no escopo da clínica, que não muda. Tudo aditivo; as funções da clínica seguem iguais, menos assistente_iniciar_pedido e
-- assistente_confirmar_acao, que agora enxergam os dois escopos.

-- ── 1) Registro sem clínica e com escopo ───────────────────────────────────────────────────────────────────────
alter table public.clinica_assistente_pedidos alter column clinica_id drop not null;
alter table public.clinica_assistente_acoes alter column clinica_id drop not null;
alter table public.clinica_assistente_pedidos add column if not exists escopo text not null default 'clinica';
alter table public.clinica_assistente_acoes add column if not exists escopo text not null default 'clinica';

alter table public.clinica_assistente_pedidos drop constraint if exists clinica_assistente_pedidos_escopo_check;
alter table public.clinica_assistente_pedidos add constraint clinica_assistente_pedidos_escopo_check
  check (escopo in ('clinica', 'proprio') and ((escopo = 'clinica') = (clinica_id is not null)));
alter table public.clinica_assistente_acoes drop constraint if exists clinica_assistente_acoes_escopo_check;
alter table public.clinica_assistente_acoes add constraint clinica_assistente_acoes_escopo_check
  check (escopo in ('clinica', 'proprio') and ((escopo = 'clinica') = (clinica_id is not null)));

-- ── 2) Quem é quem (internas) ───────────────────────────────────────────────────────────────────────────────────
create or replace function public.assistente_sou_profissional()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (select 1 from public.profiles pr where pr.user_id = auth.uid())
$$;
revoke all on function public.assistente_sou_profissional() from public, anon, authenticated;

-- O setor em que o profissional atende (regra da tela da Agenda): quem não está numa clínica ativa não tem setor.
create or replace function public.assistente_local_do_profissional(p_user uuid, p_local uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_membro uuid;
  v_clinica uuid;
  v_locais uuid[];
begin
  select m.id, m.clinica_id into v_membro, v_clinica
    from public.clinica_membros m join public.clinicas c on c.id = m.clinica_id and c.ativa
   where m.user_id = p_user and m.status = 'ativo' and m.papel = 'profissional'
   limit 1;
  if v_membro is null then
    if p_local is not null then raise exception 'local_invalido' using errcode = 'P0001'; end if;
    return null;
  end if;

  v_locais := array(select public.clinica_locais_do_membro(v_membro));
  if p_local is not null then
    if not (p_local = any (v_locais)) then
      if exists (select 1 from public.clinica_locais l where l.id = p_local and l.clinica_id = v_clinica and l.ativo) then
        raise exception 'profissional_fora_do_local' using errcode = 'P0001';
      end if;
      raise exception 'local_invalido' using errcode = 'P0001';
    end if;
    return p_local;
  end if;
  if cardinality(v_locais) = 1 then return v_locais[1]; end if;
  if cardinality(v_locais) > 1 then raise exception 'local_obrigatorio' using errcode = 'P0001'; end if;
  return null;
end; $$;
revoke all on function public.assistente_local_do_profissional(uuid, uuid) from public, anon, authenticated;

-- ── 3) Abrir o pedido: agora vale para a clínica e para o profissional ─────────────────────────────────────────
create or replace function public.assistente_iniciar_pedido(p_mensagem text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_clinica uuid;
  v_escopo text;
  v_limite integer;
  v_msg text := btrim(coalesce(p_mensagem, ''));
  v_inicio_do_dia timestamptz := (date_trunc('day', now() at time zone 'America/Sao_Paulo')) at time zone 'America/Sao_Paulo';
  v_usados integer;
  v_na_hora integer;
  v_id uuid;
  c_limite_do_profissional constant integer := 100;
begin
  if v_uid is null then raise exception 'nao_autenticado' using errcode = '42501'; end if;
  v_clinica := public.clinica_que_agendo();
  if v_clinica is not null then
    v_escopo := 'clinica';
  elsif public.assistente_sou_profissional() then
    v_escopo := 'proprio';
  else
    raise exception 'so_profissional' using errcode = '42501';
  end if;
  if v_msg = '' or length(v_msg) > 2000 then raise exception 'mensagem_invalida' using errcode = 'P0001'; end if;

  if v_escopo = 'clinica' then
    -- Uma clínica por vez: o teto fica exato mesmo com duas pessoas perguntando juntas.
    perform pg_advisory_xact_lock(hashtextextended('assistente_pedido:' || v_clinica::text, 0));
    select c.assistente_limite_diario into v_limite from public.clinicas c where c.id = v_clinica;
    select count(*)::int into v_usados from public.clinica_assistente_pedidos p
     where p.clinica_id = v_clinica and p.criado_em >= v_inicio_do_dia;
  else
    perform pg_advisory_xact_lock(hashtextextended('assistente_pedido:u:' || v_uid::text, 0));
    v_limite := c_limite_do_profissional;
    select count(*)::int into v_usados from public.clinica_assistente_pedidos p
     where p.user_id = v_uid and p.escopo = 'proprio' and p.criado_em >= v_inicio_do_dia;
  end if;
  if v_usados >= v_limite then raise exception 'limite_diario_do_assistente' using errcode = 'P0001'; end if;

  select count(*)::int into v_na_hora from public.clinica_assistente_pedidos p
   where p.user_id = v_uid and p.criado_em > now() - interval '1 hour';
  if v_na_hora >= 60 then raise exception 'limite_por_hora_do_assistente' using errcode = 'P0001'; end if;

  insert into public.clinica_assistente_pedidos (clinica_id, user_id, escopo, mensagem)
  values (v_clinica, v_uid, v_escopo, left(v_msg, 500))
  returning id into v_id;

  return jsonb_build_object('pedido_id', v_id, 'escopo', v_escopo, 'clinica_id', v_clinica, 'restantes', v_limite - v_usados - 1);
end; $$;
revoke all on function public.assistente_iniciar_pedido(text) from public, anon;
grant execute on function public.assistente_iniciar_pedido(text) to authenticated;

-- ── 4) Leituras do escopo próprio (só dado administrativo, só o que é do profissional) ─────────────────────────
create or replace function public.assistente_meus_clientes(p_busca text default null, p_limite int default 10)
returns table (id uuid, nome text, sobrenome text, telefone text, ativo boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  v_busca text := nullif(public.normaliza_nome_cliente(btrim(coalesce(p_busca, ''))), '');
  v_digitos text := regexp_replace(coalesce(p_busca, ''), '\D', '', 'g');
begin
  if auth.uid() is null or not public.assistente_sou_profissional() then raise exception 'so_profissional' using errcode = '42501'; end if;
  return query
    select p.id, p.nome, p.sobrenome, p.telefone, p.ativo
      from public.pacientes p
     where p.terapeuta_id = auth.uid()
       and (v_busca is null
            or strpos(coalesce(p.nome, '') || ' ' || coalesce(p.sobrenome, ''), v_busca) > 0
            or (length(v_digitos) >= 4 and strpos(regexp_replace(coalesce(p.telefone, ''), '\D', '', 'g'), v_digitos) > 0))
     order by p.nome, p.sobrenome, p.id
     limit least(greatest(coalesce(p_limite, 10), 1), 20);
end; $$;
revoke all on function public.assistente_meus_clientes(text, int) from public, anon;
grant execute on function public.assistente_meus_clientes(text, int) to authenticated;

create or replace function public.assistente_meus_parecidos(p_nome text, p_sobrenome text default null, p_limite int default 10)
returns table (id uuid, nome text, sobrenome text, telefone text, data_nascimento date, ativo boolean, motivo text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_q text[] := public.clinica_nome_tokens(btrim(coalesce(p_nome, '') || ' ' || coalesce(p_sobrenome, '')));
begin
  if auth.uid() is null or not public.assistente_sou_profissional() then raise exception 'so_profissional' using errcode = '42501'; end if;
  if cardinality(v_q) = 0 then return; end if;
  return query
    select x.id, x.nome, x.sobrenome, x.telefone, x.data_nascimento, x.ativo, x.motivo
      from (
        select p.id, p.nome, p.sobrenome, p.telefone, p.data_nascimento, p.ativo,
               public.clinica_comparar_nomes(v_q, public.clinica_nome_tokens(coalesce(p.nome, '') || ' ' || coalesce(p.sobrenome, ''))) as motivo
          from public.pacientes p
         where p.terapeuta_id = auth.uid()
      ) x
     where x.motivo is not null
     order by case x.motivo when 'igual' then 1 when 'grafia_parecida' then 2 when 'nome_a_mais_ou_a_menos' then 3
                            when 'iniciais' then 4 else 5 end,
              x.nome, x.sobrenome, x.id
     limit least(greatest(coalesce(p_limite, 10), 1), 20);
end; $$;
revoke all on function public.assistente_meus_parecidos(text, text, int) from public, anon;
grant execute on function public.assistente_meus_parecidos(text, text, int) to authenticated;

create or replace function public.assistente_minha_agenda(p_inicio timestamptz, p_fim timestamptz)
returns table (
  id uuid, terapeuta_id uuid, profissional_nome text, paciente_id uuid, cliente_nome text, cliente_telefone text,
  data_inicio timestamptz, data_fim timestamptz, status text, tipo_atendimento text, local_id uuid, em_serie boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.assistente_sou_profissional() then raise exception 'so_profissional' using errcode = '42501'; end if;
  if p_inicio is null or p_fim is null or p_fim <= p_inicio or p_fim - p_inicio > interval '62 days' then
    raise exception 'periodo_invalido' using errcode = '22023';
  end if;
  return query
    select a.id, a.terapeuta_id,
           nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), ''),
           a.paciente_id,
           nullif(btrim(coalesce(p.nome, '') || ' ' || coalesce(p.sobrenome, '')), ''),
           p.telefone,
           a.data_inicio, a.data_fim, a.status, a.tipo_atendimento, a.local_id, a.recorrencia_grupo_id is not null
      from public.agendamentos a
      left join public.pacientes p on p.id = a.paciente_id and p.terapeuta_id = a.terapeuta_id
      left join public.profiles pr on pr.user_id = a.terapeuta_id
     where a.terapeuta_id = auth.uid()
       and a.data_inicio < p_fim and a.data_fim > p_inicio
     order by a.data_inicio, a.id;
end; $$;
revoke all on function public.assistente_minha_agenda(timestamptz, timestamptz) from public, anon;
grant execute on function public.assistente_minha_agenda(timestamptz, timestamptz) to authenticated;

create or replace function public.assistente_meus_horarios(p_de date default null, p_ate date default null, p_limite int default 200)
returns table (profissional_id uuid, profissional_nome text, inicio timestamptz, fim timestamptz, vagas_restantes int, locais uuid[])
language plpgsql stable security definer set search_path = public as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_de date;
  v_ate date;
  v_nome text;
  v_locais uuid[];
begin
  if auth.uid() is null or not public.assistente_sou_profissional() then raise exception 'so_profissional' using errcode = '42501'; end if;
  v_de := coalesce(p_de, v_hoje);
  v_ate := coalesce(p_ate, v_de + 6);
  if v_ate < v_de or v_ate - v_de > 31 then raise exception 'periodo_invalido'; end if;

  select nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), '') into v_nome
    from public.profiles pr where pr.user_id = auth.uid();
  select coalesce(array(select public.clinica_locais_do_membro(m.id)), '{}') into v_locais
    from public.clinica_membros m join public.clinicas c on c.id = m.clinica_id and c.ativa
   where m.user_id = auth.uid() and m.status = 'ativo' and m.papel = 'profissional'
   limit 1;
  v_locais := coalesce(v_locais, '{}');

  return query
    select auth.uid(), v_nome, s.inicio, s.fim, s.vagas_restantes, v_locais
      from public.clinica_horarios_do_profissional(auth.uid(), v_de, v_ate) s
     order by s.inicio
     limit least(greatest(coalesce(p_limite, 200), 1), 500);
end; $$;
revoke all on function public.assistente_meus_horarios(date, date, int) from public, anon;
grant execute on function public.assistente_meus_horarios(date, date, int) to authenticated;

-- ── 5) Conferências compartilhadas pelo propor e pelo confirmar (internas) ─────────────────────────────────────
create or replace function public.assistente_conferir_marcacao_propria(
  p_user uuid, p_cliente uuid, p_inicio timestamptz, p_local uuid, p_tipo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cliente public.pacientes%rowtype;
  v_local uuid;
  v_dia date;
  v_slot record;
begin
  if p_cliente is null or p_inicio is null or coalesce(p_tipo, 'retorno') not in ('primeira_consulta', 'retorno', 'reavaliacao', 'outro') then
    raise exception 'valor_invalido' using errcode = 'P0001';
  end if;
  select * into v_cliente from public.pacientes where id = p_cliente and terapeuta_id = p_user;
  if v_cliente.id is null then raise exception 'cliente_invalido' using errcode = 'P0001'; end if;

  v_local := public.assistente_local_do_profissional(p_user, p_local);

  perform pg_advisory_xact_lock(hashtextextended('clinica_agenda:' || p_user::text, 0));

  v_dia := (p_inicio at time zone 'America/Sao_Paulo')::date;
  select s.inicio, s.fim into v_slot from public.clinica_horarios_do_profissional(p_user, v_dia, v_dia) s where s.inicio = p_inicio;
  if v_slot.inicio is null then raise exception 'horario_indisponivel' using errcode = 'P0001'; end if;

  if exists (select 1 from public.agendamentos a
              where a.paciente_id = p_cliente and a.status is distinct from 'cancelado'
                and a.data_inicio < v_slot.fim and a.data_fim > v_slot.inicio) then
    raise exception 'cliente_ocupado' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'cliente', p_cliente,
    'cliente_nome', coalesce(nullif(btrim(coalesce(v_cliente.nome, '') || ' ' || coalesce(v_cliente.sobrenome, '')), ''), 'Cliente'),
    'inicio', v_slot.inicio, 'fim', v_slot.fim, 'local', v_local, 'tipo', coalesce(p_tipo, 'retorno'));
end; $$;
revoke all on function public.assistente_conferir_marcacao_propria(uuid, uuid, timestamptz, uuid, text) from public, anon, authenticated;

create or replace function public.assistente_conferir_consulta_propria(p_user uuid, p_agendamento uuid)
returns public.agendamentos language plpgsql security definer set search_path = public as $$
declare v_a public.agendamentos%rowtype;
begin
  select * into v_a from public.agendamentos where id = p_agendamento and terapeuta_id = p_user;
  if v_a.id is null then raise exception 'consulta_invalida' using errcode = 'P0001'; end if;
  if v_a.status is distinct from 'confirmado' and v_a.status is distinct from 'pendente' then
    raise exception 'consulta_nao_alteravel' using errcode = 'P0001';
  end if;
  if v_a.paciente_id is null then raise exception 'consulta_sem_cliente' using errcode = 'P0001'; end if;
  if v_a.data_inicio <= now() then raise exception 'consulta_ja_passou' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.pacientes p where p.id = v_a.paciente_id and p.terapeuta_id = p_user) then
    raise exception 'cliente_invalido' using errcode = 'P0001';
  end if;
  return v_a;
end; $$;
revoke all on function public.assistente_conferir_consulta_propria(uuid, uuid) from public, anon, authenticated;

create or replace function public.assistente_conferir_remarcacao_propria(
  p_user uuid, p_agendamento uuid, p_inicio timestamptz, p_local uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_a public.agendamentos%rowtype;
  v_local uuid;
  v_dia date;
  v_slot record;
begin
  v_a := public.assistente_conferir_consulta_propria(p_user, p_agendamento);
  if p_inicio is null then raise exception 'valor_invalido' using errcode = 'P0001'; end if;

  if p_local is not null then
    v_local := public.assistente_local_do_profissional(p_user, p_local);
  else
    v_local := v_a.local_id;
  end if;

  if p_inicio = v_a.data_inicio and (p_local is null or p_local = v_a.local_id) then
    raise exception 'sem_mudanca' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('clinica_agenda:' || p_user::text, 0));

  v_dia := (p_inicio at time zone 'America/Sao_Paulo')::date;
  select s.inicio, s.fim into v_slot from public.clinica_horarios_do_profissional(p_user, v_dia, v_dia) s where s.inicio = p_inicio;
  if v_slot.inicio is null then raise exception 'horario_indisponivel' using errcode = 'P0001'; end if;

  if exists (select 1 from public.agendamentos x
              where x.paciente_id = v_a.paciente_id and x.id <> v_a.id and x.status is distinct from 'cancelado'
                and x.data_inicio < v_slot.fim and x.data_fim > v_slot.inicio) then
    raise exception 'cliente_ocupado' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'inicio', v_slot.inicio, 'fim', v_slot.fim, 'local', v_local, 'cliente', v_a.paciente_id,
    'inicio_anterior', v_a.data_inicio, 'fim_anterior', v_a.data_fim, 'local_anterior', v_a.local_id,
    'tipo', coalesce(v_a.tipo_atendimento, 'retorno'), 'em_serie', v_a.recorrencia_grupo_id is not null);
end; $$;
revoke all on function public.assistente_conferir_remarcacao_propria(uuid, uuid, timestamptz, uuid) from public, anon, authenticated;

-- ── 6) Propor (não grava a consulta) ───────────────────────────────────────────────────────────────────────────
create or replace function public.assistente_propor_marcacao_propria(
  p_pedido uuid, p_cliente uuid, p_inicio timestamptz, p_local uuid default null, p_tipo text default 'retorno')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_pedido public.clinica_assistente_pedidos%rowtype;
  v_c jsonb;
  v_pendentes integer;
  v_prof_nome text;
  v_local_nome text;
  v_resumo jsonb;
  v_id uuid;
  v_expira timestamptz := now() + interval '15 minutes';
begin
  if v_uid is null then raise exception 'nao_autenticado' using errcode = '42501'; end if;
  if not public.assistente_sou_profissional() then raise exception 'so_profissional' using errcode = '42501'; end if;

  select * into v_pedido from public.clinica_assistente_pedidos where id = p_pedido and user_id = v_uid and escopo = 'proprio' and status = 'iniciado';
  if v_pedido.id is null then raise exception 'pedido_invalido' using errcode = 'P0001'; end if;

  v_c := public.assistente_conferir_marcacao_propria(v_uid, p_cliente, p_inicio, p_local, p_tipo);

  select count(*)::int into v_pendentes from public.clinica_assistente_acoes a
   where a.user_id = v_uid and a.status = 'proposta' and a.expira_em > now();
  if v_pendentes >= 10 then raise exception 'muitas_propostas_pendentes' using errcode = 'P0001'; end if;

  select nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), '') into v_prof_nome from public.profiles pr where pr.user_id = v_uid;
  if (v_c ->> 'local') is not null then
    select l.nome into v_local_nome from public.clinica_locais l where l.id = (v_c ->> 'local')::uuid;
  end if;

  v_resumo := jsonb_build_object(
    'acao', 'marcar',
    'cliente_id', v_c -> 'cliente',
    'cliente_nome', v_c -> 'cliente_nome',
    'profissional_id', v_uid,
    'profissional_nome', coalesce(v_prof_nome, 'Profissional'),
    'local_id', v_c -> 'local',
    'local_nome', v_local_nome,
    'inicio', v_c -> 'inicio',
    'fim', v_c -> 'fim',
    'tipo', v_c -> 'tipo');

  insert into public.clinica_assistente_acoes (clinica_id, user_id, escopo, pedido_id, tipo, parametros, resumo, expira_em)
  values (null, v_uid, 'proprio', v_pedido.id, 'marcar',
          jsonb_build_object('cliente', p_cliente, 'inicio', v_c -> 'inicio', 'local', v_c -> 'local', 'tipo', v_c -> 'tipo'),
          v_resumo, v_expira)
  returning id into v_id;

  return jsonb_build_object('acao_id', v_id, 'resumo', v_resumo, 'expira_em', v_expira);
end; $$;
revoke all on function public.assistente_propor_marcacao_propria(uuid, uuid, timestamptz, uuid, text) from public, anon;
grant execute on function public.assistente_propor_marcacao_propria(uuid, uuid, timestamptz, uuid, text) to authenticated;

create or replace function public.assistente_propor_remarcacao_propria(
  p_pedido uuid, p_agendamento uuid, p_inicio timestamptz, p_local uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_pedido public.clinica_assistente_pedidos%rowtype;
  v_c jsonb;
  v_pendentes integer;
  v_cliente_nome text;
  v_prof_nome text;
  v_local_nome text;
  v_resumo jsonb;
  v_id uuid;
  v_expira timestamptz := now() + interval '15 minutes';
begin
  if v_uid is null then raise exception 'nao_autenticado' using errcode = '42501'; end if;
  if not public.assistente_sou_profissional() then raise exception 'so_profissional' using errcode = '42501'; end if;

  select * into v_pedido from public.clinica_assistente_pedidos where id = p_pedido and user_id = v_uid and escopo = 'proprio' and status = 'iniciado';
  if v_pedido.id is null then raise exception 'pedido_invalido' using errcode = 'P0001'; end if;
  if p_agendamento is null or p_inicio is null then raise exception 'valor_invalido' using errcode = 'P0001'; end if;

  v_c := public.assistente_conferir_remarcacao_propria(v_uid, p_agendamento, p_inicio, p_local);

  select count(*)::int into v_pendentes from public.clinica_assistente_acoes a
   where a.user_id = v_uid and a.status = 'proposta' and a.expira_em > now();
  if v_pendentes >= 10 then raise exception 'muitas_propostas_pendentes' using errcode = 'P0001'; end if;

  select nullif(btrim(coalesce(nome, '') || ' ' || coalesce(sobrenome, '')), '') into v_cliente_nome
    from public.pacientes where id = (v_c ->> 'cliente')::uuid;
  select nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), '') into v_prof_nome from public.profiles pr where pr.user_id = v_uid;
  if (v_c ->> 'local') is not null then
    select l.nome into v_local_nome from public.clinica_locais l where l.id = (v_c ->> 'local')::uuid;
  end if;

  v_resumo := jsonb_build_object(
    'acao', 'remarcar',
    'agendamento_id', p_agendamento,
    'cliente_id', v_c -> 'cliente',
    'cliente_nome', coalesce(v_cliente_nome, 'Cliente'),
    'profissional_id', v_uid,
    'profissional_nome', coalesce(v_prof_nome, 'Profissional'),
    'local_id', v_c -> 'local',
    'local_nome', v_local_nome,
    'inicio', v_c -> 'inicio',
    'fim', v_c -> 'fim',
    'inicio_anterior', v_c -> 'inicio_anterior',
    'fim_anterior', v_c -> 'fim_anterior',
    'tipo', v_c -> 'tipo',
    'em_serie', v_c -> 'em_serie');

  insert into public.clinica_assistente_acoes (clinica_id, user_id, escopo, pedido_id, tipo, parametros, resumo, expira_em)
  values (null, v_uid, 'proprio', v_pedido.id, 'remarcar',
          jsonb_build_object('agendamento', p_agendamento, 'inicio', v_c -> 'inicio', 'local', v_c -> 'local',
                             'de_profissional', v_uid, 'de_inicio', v_c -> 'inicio_anterior'),
          v_resumo, v_expira)
  returning id into v_id;

  return jsonb_build_object('acao_id', v_id, 'resumo', v_resumo, 'expira_em', v_expira);
end; $$;
revoke all on function public.assistente_propor_remarcacao_propria(uuid, uuid, timestamptz, uuid) from public, anon;
grant execute on function public.assistente_propor_remarcacao_propria(uuid, uuid, timestamptz, uuid) to authenticated;

create or replace function public.assistente_propor_cancelamento_propria(p_pedido uuid, p_agendamento uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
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
  if not public.assistente_sou_profissional() then raise exception 'so_profissional' using errcode = '42501'; end if;

  select * into v_pedido from public.clinica_assistente_pedidos where id = p_pedido and user_id = v_uid and escopo = 'proprio' and status = 'iniciado';
  if v_pedido.id is null then raise exception 'pedido_invalido' using errcode = 'P0001'; end if;
  if p_agendamento is null then raise exception 'valor_invalido' using errcode = 'P0001'; end if;

  v_a := public.assistente_conferir_consulta_propria(v_uid, p_agendamento);

  select count(*)::int into v_pendentes from public.clinica_assistente_acoes a
   where a.user_id = v_uid and a.status = 'proposta' and a.expira_em > now();
  if v_pendentes >= 10 then raise exception 'muitas_propostas_pendentes' using errcode = 'P0001'; end if;

  select nullif(btrim(coalesce(nome, '') || ' ' || coalesce(sobrenome, '')), '') into v_cliente_nome from public.pacientes where id = v_a.paciente_id;
  select nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), '') into v_prof_nome from public.profiles pr where pr.user_id = v_uid;
  if v_a.local_id is not null then
    select l.nome into v_local_nome from public.clinica_locais l where l.id = v_a.local_id;
  end if;

  v_resumo := jsonb_build_object(
    'acao', 'cancelar',
    'agendamento_id', v_a.id,
    'cliente_id', v_a.paciente_id,
    'cliente_nome', coalesce(v_cliente_nome, 'Cliente'),
    'profissional_id', v_uid,
    'profissional_nome', coalesce(v_prof_nome, 'Profissional'),
    'local_id', v_a.local_id,
    'local_nome', v_local_nome,
    'inicio', v_a.data_inicio,
    'fim', v_a.data_fim,
    'tipo', coalesce(v_a.tipo_atendimento, 'retorno'),
    'em_serie', v_a.recorrencia_grupo_id is not null);

  insert into public.clinica_assistente_acoes (clinica_id, user_id, escopo, pedido_id, tipo, parametros, resumo, expira_em)
  values (null, v_uid, 'proprio', v_pedido.id, 'cancelar',
          jsonb_build_object('agendamento', v_a.id, 'de_profissional', v_uid, 'de_inicio', v_a.data_inicio),
          v_resumo, v_expira)
  returning id into v_id;

  return jsonb_build_object('acao_id', v_id, 'resumo', v_resumo, 'expira_em', v_expira);
end; $$;
revoke all on function public.assistente_propor_cancelamento_propria(uuid, uuid) from public, anon;
grant execute on function public.assistente_propor_cancelamento_propria(uuid, uuid) to authenticated;

-- ── 7) Confirmar: os dois escopos (só a pessoa que recebeu a proposta; a IA não passa por aqui) ─────────────────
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

  select * into v_a from public.clinica_assistente_acoes where id = p_acao and user_id = v_uid for update;
  if v_a.id is null then raise exception 'acao_invalida' using errcode = 'P0001'; end if;

  if v_a.escopo = 'clinica' then
    v_clinica := public.clinica_que_agendo();
    if v_clinica is null then raise exception 'so_administrador_ou_recepcao' using errcode = '42501'; end if;
    if v_clinica is distinct from v_a.clinica_id then raise exception 'acao_invalida' using errcode = 'P0001'; end if;
  elsif not public.assistente_sou_profissional() then
    raise exception 'so_profissional' using errcode = '42501';
  end if;

  if v_a.status <> 'proposta' then
    return jsonb_build_object('ok', false, 'erro', 'acao_ja_decidida', 'status', v_a.status);
  end if;
  if v_a.expira_em <= now() then
    update public.clinica_assistente_acoes set status = 'expirada', decidida_em = now() where id = v_a.id;
    return jsonb_build_object('ok', false, 'erro', 'proposta_expirada', 'status', 'expirada');
  end if;

  begin
    if v_a.escopo = 'proprio' then
      -- Na própria agenda: o mesmo roteiro, sempre com o próprio profissional e sem avisar a equipe.
      if v_a.tipo = 'marcar' then
        v_c := public.assistente_conferir_marcacao_propria(
          v_uid, (v_a.parametros ->> 'cliente')::uuid, (v_a.parametros ->> 'inicio')::timestamptz,
          nullif(v_a.parametros ->> 'local', '')::uuid, v_a.parametros ->> 'tipo');
        insert into public.agendamentos (terapeuta_id, paciente_id, titulo, data_inicio, data_fim, status, tipo_atendimento, local_id)
        values (v_uid, (v_c ->> 'cliente')::uuid, coalesce(nullif(v_c ->> 'cliente_nome', ''), 'Agendamento'),
                (v_c ->> 'inicio')::timestamptz, (v_c ->> 'fim')::timestamptz, 'confirmado', v_c ->> 'tipo',
                nullif(v_c ->> 'local', '')::uuid)
        returning id into v_agendamento;
      else
        select * into v_ag from public.agendamentos where id = (v_a.parametros ->> 'agendamento')::uuid and terapeuta_id = v_uid for update;
        if v_ag.id is null then raise exception 'consulta_invalida'; end if;
        if v_ag.data_inicio is distinct from (v_a.parametros ->> 'de_inicio')::timestamptz then
          raise exception 'consulta_mudou';
        end if;
        perform public.assistente_conferir_consulta_propria(v_uid, v_ag.id);
        if v_a.tipo = 'remarcar' then
          v_c := public.assistente_conferir_remarcacao_propria(
            v_uid, v_ag.id, (v_a.parametros ->> 'inicio')::timestamptz, nullif(v_a.parametros ->> 'local', '')::uuid);
          update public.agendamentos
             set data_inicio = (v_c ->> 'inicio')::timestamptz,
                 data_fim = (v_c ->> 'fim')::timestamptz,
                 local_id = nullif(v_c ->> 'local', '')::uuid
           where id = v_ag.id;
        else
          update public.agendamentos set status = 'cancelado' where id = v_ag.id;
        end if;
        v_agendamento := v_ag.id;
      end if;

    elsif v_a.tipo = 'marcar' then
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
