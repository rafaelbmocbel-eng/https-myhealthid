-- Assistente virtual da equipe da clínica, etapas 1 e 2 (banco).
--
-- Decisões do Rafael (ver docs/assistente-virtual.md): quem decide é o servidor, não a IA; nada é gravado sem confirmação de uma
-- pessoa; todo pedido fica registrado; cada clínica tem um teto de uso. A IA só chega aqui por funções, sempre com o login de quem
-- está usando (administrador ou Recepção, pela clinica_que_agendo()):
--  * assistente_iniciar_pedido: confere quem é, aplica o teto diário da clínica (e um limite por hora por pessoa) e registra o pedido.
--  * assistente_finalizar_pedido: fecha o registro com as ferramentas usadas e os tokens gastos.
--  * assistente_propor_marcacao: a IA NÃO marca; ela propõe. A proposta é conferida no servidor (profissional, cliente da clínica,
--    setor, horário livre, cliente já ocupado) e guardada com um resumo montado a partir do banco, não do texto da IA.
--  * assistente_confirmar_acao: só a pessoa que recebeu a proposta confirma (botão na tela, sem passar pela IA). Marca pela
--    clinica_agendar_para, que confere tudo de novo na hora de gravar.
--  * assistente_cancelar_acao: descarta a proposta.
-- As tabelas só se leem pelo app; nenhuma escrita direta. O teto diário não pode ser mudado pelo administrador da clínica.
-- Tudo aditivo; em produção ainda não existe nenhuma clínica.

-- ── 1) Teto diário por clínica ──────────────────────────────────────────────────────────────────────────────────
alter table public.clinicas add column if not exists assistente_limite_diario integer not null default 300;
alter table public.clinicas drop constraint if exists clinicas_assistente_limite_faixa;
alter table public.clinicas add constraint clinicas_assistente_limite_faixa check (assistente_limite_diario between 0 and 5000);

create or replace function public.clinicas_protege_limite_assistente() returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') and new.assistente_limite_diario is distinct from old.assistente_limite_diario then
    raise exception 'limite_do_assistente_so_pelo_administrador_do_sistema' using errcode = '42501';
  end if;
  return new;
end; $$;
drop trigger if exists trg_clinicas_protege_limite_assistente on public.clinicas;
create trigger trg_clinicas_protege_limite_assistente before update of assistente_limite_diario on public.clinicas
  for each row execute function public.clinicas_protege_limite_assistente();
revoke all on function public.clinicas_protege_limite_assistente() from public, anon, authenticated;

-- ── 2) Registro de pedidos (auditoria e medição) ────────────────────────────────────────────────────────────────
create table if not exists public.clinica_assistente_pedidos (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  criado_em timestamptz not null default now(),
  mensagem text not null check (length(mensagem) between 1 and 500),
  status text not null default 'iniciado' check (status in ('iniciado', 'respondido', 'erro')),
  ferramentas text[] not null default '{}',
  tokens_entrada integer not null default 0 check (tokens_entrada >= 0),
  tokens_saida integer not null default 0 check (tokens_saida >= 0),
  erro text check (erro is null or length(erro) <= 300),
  finalizado_em timestamptz
);
create index if not exists clinica_assistente_pedidos_clinica_dia on public.clinica_assistente_pedidos (clinica_id, criado_em desc);
create index if not exists clinica_assistente_pedidos_usuario_hora on public.clinica_assistente_pedidos (user_id, criado_em desc);

-- ── 3) Propostas de ação (a IA propõe, a pessoa confirma) ───────────────────────────────────────────────────────
create table if not exists public.clinica_assistente_acoes (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  pedido_id uuid references public.clinica_assistente_pedidos(id) on delete set null,
  tipo text not null check (tipo in ('marcar')),
  parametros jsonb not null,
  resumo jsonb not null,
  status text not null default 'proposta' check (status in ('proposta', 'executada', 'cancelada', 'falhou', 'expirada')),
  erro text check (erro is null or length(erro) <= 300),
  agendamento_id uuid references public.agendamentos(id) on delete set null,
  criada_em timestamptz not null default now(),
  expira_em timestamptz not null,
  decidida_em timestamptz
);
create index if not exists clinica_assistente_acoes_usuario on public.clinica_assistente_acoes (user_id, criada_em desc);
create index if not exists clinica_assistente_acoes_clinica on public.clinica_assistente_acoes (clinica_id, criada_em desc);

alter table public.clinica_assistente_pedidos enable row level security;
alter table public.clinica_assistente_acoes enable row level security;

-- Cada pessoa vê os próprios pedidos e propostas; o administrador da clínica vê os da clínica toda (auditoria). Ninguém escreve direto.
drop policy if exists "Assistente: pedidos visiveis" on public.clinica_assistente_pedidos;
create policy "Assistente: pedidos visiveis" on public.clinica_assistente_pedidos for select to authenticated
  using (user_id = auth.uid() or clinica_id = (select public.clinica_que_administro()));
drop policy if exists "Assistente: acoes visiveis" on public.clinica_assistente_acoes;
create policy "Assistente: acoes visiveis" on public.clinica_assistente_acoes for select to authenticated
  using (user_id = auth.uid() or clinica_id = (select public.clinica_que_administro()));

revoke all on table public.clinica_assistente_pedidos from public, anon, authenticated;
revoke all on table public.clinica_assistente_acoes from public, anon, authenticated;
grant select on table public.clinica_assistente_pedidos to authenticated;
grant select on table public.clinica_assistente_acoes to authenticated;

-- ── 4) Abrir um pedido: confere quem é, aplica o teto e registra ────────────────────────────────────────────────
create or replace function public.assistente_iniciar_pedido(p_mensagem text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_clinica uuid;
  v_limite integer;
  v_msg text := btrim(coalesce(p_mensagem, ''));
  v_inicio_do_dia timestamptz := (date_trunc('day', now() at time zone 'America/Sao_Paulo')) at time zone 'America/Sao_Paulo';
  v_usados integer;
  v_na_hora integer;
  v_id uuid;
begin
  if v_uid is null then raise exception 'nao_autenticado' using errcode = '42501'; end if;
  v_clinica := public.clinica_que_agendo();
  if v_clinica is null then raise exception 'so_administrador_ou_recepcao' using errcode = '42501'; end if;
  if v_msg = '' or length(v_msg) > 2000 then raise exception 'mensagem_invalida' using errcode = 'P0001'; end if;

  -- Uma clínica por vez: o teto fica exato mesmo com duas pessoas perguntando juntas.
  perform pg_advisory_xact_lock(hashtextextended('assistente_pedido:' || v_clinica::text, 0));

  select c.assistente_limite_diario into v_limite from public.clinicas c where c.id = v_clinica;
  select count(*)::int into v_usados from public.clinica_assistente_pedidos p
   where p.clinica_id = v_clinica and p.criado_em >= v_inicio_do_dia;
  if v_usados >= v_limite then raise exception 'limite_diario_do_assistente' using errcode = 'P0001'; end if;

  select count(*)::int into v_na_hora from public.clinica_assistente_pedidos p
   where p.user_id = v_uid and p.criado_em > now() - interval '1 hour';
  if v_na_hora >= 60 then raise exception 'limite_por_hora_do_assistente' using errcode = 'P0001'; end if;

  insert into public.clinica_assistente_pedidos (clinica_id, user_id, mensagem)
  values (v_clinica, v_uid, left(v_msg, 500))
  returning id into v_id;

  return jsonb_build_object('pedido_id', v_id, 'clinica_id', v_clinica, 'restantes', v_limite - v_usados - 1);
end; $$;
revoke all on function public.assistente_iniciar_pedido(text) from public, anon;
grant execute on function public.assistente_iniciar_pedido(text) to authenticated;

-- ── 5) Fechar o pedido ──────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.assistente_finalizar_pedido(
  p_pedido uuid, p_status text, p_ferramentas text[], p_tokens_entrada integer, p_tokens_saida integer, p_erro text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_atualizados integer;
begin
  if v_uid is null then raise exception 'nao_autenticado' using errcode = '42501'; end if;
  if p_status not in ('respondido', 'erro') then raise exception 'valor_invalido' using errcode = 'P0001'; end if;
  update public.clinica_assistente_pedidos p
     set status = p_status,
         ferramentas = coalesce((select array_agg(left(f, 40)) from unnest(coalesce(p_ferramentas, '{}')) with ordinality t(f, n) where n <= 20), '{}'),
         tokens_entrada = greatest(coalesce(p_tokens_entrada, 0), 0),
         tokens_saida = greatest(coalesce(p_tokens_saida, 0), 0),
         erro = left(p_erro, 300),
         finalizado_em = now()
   where p.id = p_pedido and p.user_id = v_uid and p.status = 'iniciado';
  get diagnostics v_atualizados = row_count;
  if v_atualizados = 0 then raise exception 'pedido_invalido' using errcode = 'P0001'; end if;
end; $$;
revoke all on function public.assistente_finalizar_pedido(uuid, text, text[], integer, integer, text) from public, anon;
grant execute on function public.assistente_finalizar_pedido(uuid, text, text[], integer, integer, text) to authenticated;

-- ── 6) Propor uma marcação (não grava a consulta) ───────────────────────────────────────────────────────────────
create or replace function public.assistente_propor_marcacao(
  p_pedido uuid, p_profissional uuid, p_cliente uuid, p_inicio timestamptz,
  p_local uuid default null, p_tipo text default 'retorno', p_observacoes text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_clinica uuid;
  v_pedido public.clinica_assistente_pedidos%rowtype;
  v_membro uuid;
  v_cliente public.pacientes%rowtype;
  v_locais uuid[];
  v_local uuid := p_local;
  v_local_nome text;
  v_slot record;
  v_dia date;
  v_pendentes integer;
  v_profissional_nome text;
  v_resumo jsonb;
  v_id uuid;
  v_expira timestamptz := now() + interval '15 minutes';
begin
  if v_uid is null then raise exception 'nao_autenticado' using errcode = '42501'; end if;
  v_clinica := public.clinica_que_agendo();
  if v_clinica is null then raise exception 'so_administrador_ou_recepcao' using errcode = '42501'; end if;

  select * into v_pedido from public.clinica_assistente_pedidos where id = p_pedido and user_id = v_uid and clinica_id = v_clinica and status = 'iniciado';
  if v_pedido.id is null then raise exception 'pedido_invalido' using errcode = 'P0001'; end if;

  if p_profissional is null or p_cliente is null or p_inicio is null
     or coalesce(p_tipo, 'retorno') not in ('primeira_consulta', 'retorno', 'reavaliacao', 'outro')
     or length(coalesce(p_observacoes, '')) > 1000 then
    raise exception 'valor_invalido' using errcode = 'P0001';
  end if;

  select m.id into v_membro from public.clinica_membros m
   where m.clinica_id = v_clinica and m.user_id = p_profissional and m.status = 'ativo'
     and public.atende_na_clinica(m.user_id, v_clinica);
  if v_membro is null then raise exception 'profissional_invalido' using errcode = 'P0001'; end if;

  select * into v_cliente from public.pacientes where id = p_cliente and clinica_id = v_clinica;
  if v_cliente.id is null then raise exception 'cliente_invalido' using errcode = 'P0001'; end if;

  v_locais := array(select public.clinica_locais_do_membro(v_membro));
  if v_local is not null then
    if not (v_local = any (v_locais)) then
      if exists (select 1 from public.clinica_locais l where l.id = v_local and l.clinica_id = v_clinica and l.ativo) then
        raise exception 'profissional_fora_do_local' using errcode = 'P0001';
      end if;
      raise exception 'local_invalido' using errcode = 'P0001';
    end if;
  elsif cardinality(v_locais) = 1 then
    v_local := v_locais[1];
  elsif cardinality(v_locais) > 1 then
    raise exception 'local_obrigatorio' using errcode = 'P0001';
  end if;
  if v_local is not null then
    select l.nome into v_local_nome from public.clinica_locais l where l.id = v_local;
  end if;

  v_dia := (p_inicio at time zone 'America/Sao_Paulo')::date;
  select s.inicio, s.fim into v_slot from public.clinica_horarios_do_profissional(p_profissional, v_dia, v_dia) s where s.inicio = p_inicio;
  if v_slot.inicio is null then raise exception 'horario_indisponivel' using errcode = 'P0001'; end if;

  if exists (select 1 from public.agendamentos a
              where a.paciente_id = p_cliente and a.status is distinct from 'cancelado'
                and a.data_inicio < v_slot.fim and a.data_fim > v_slot.inicio) then
    raise exception 'cliente_ocupado' using errcode = 'P0001';
  end if;

  select count(*)::int into v_pendentes from public.clinica_assistente_acoes a
   where a.user_id = v_uid and a.status = 'proposta' and a.expira_em > now();
  if v_pendentes >= 10 then raise exception 'muitas_propostas_pendentes' using errcode = 'P0001'; end if;

  select nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), '') into v_profissional_nome
    from public.profiles pr where pr.user_id = p_profissional;

  v_resumo := jsonb_build_object(
    'cliente_id', p_cliente,
    'cliente_nome', coalesce(nullif(btrim(coalesce(v_cliente.nome, '') || ' ' || coalesce(v_cliente.sobrenome, '')), ''), 'Cliente'),
    'profissional_id', p_profissional,
    'profissional_nome', coalesce(v_profissional_nome, 'Profissional'),
    'local_id', v_local,
    'local_nome', v_local_nome,
    'inicio', v_slot.inicio,
    'fim', v_slot.fim,
    'tipo', coalesce(p_tipo, 'retorno'));

  insert into public.clinica_assistente_acoes (clinica_id, user_id, pedido_id, tipo, parametros, resumo, expira_em)
  values (v_clinica, v_uid, v_pedido.id, 'marcar',
          jsonb_build_object('profissional', p_profissional, 'cliente', p_cliente, 'inicio', v_slot.inicio, 'local', v_local,
                             'tipo', coalesce(p_tipo, 'retorno'), 'observacoes', nullif(btrim(coalesce(p_observacoes, '')), '')),
          v_resumo, v_expira)
  returning id into v_id;

  return jsonb_build_object('acao_id', v_id, 'resumo', v_resumo, 'expira_em', v_expira);
end; $$;
revoke all on function public.assistente_propor_marcacao(uuid, uuid, uuid, timestamptz, uuid, text, text) from public, anon;
grant execute on function public.assistente_propor_marcacao(uuid, uuid, uuid, timestamptz, uuid, text, text) to authenticated;

-- ── 7) Confirmar a proposta (só a pessoa que a recebeu; a IA não passa por aqui) ────────────────────────────────
create or replace function public.assistente_confirmar_acao(p_acao uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_clinica uuid;
  v_a public.clinica_assistente_acoes%rowtype;
  v_agendamento uuid;
  v_codigo text;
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
    v_agendamento := public.clinica_agendar_para(
      (v_a.parametros ->> 'profissional')::uuid, (v_a.parametros ->> 'cliente')::uuid, (v_a.parametros ->> 'inicio')::timestamptz,
      nullif(v_a.parametros ->> 'local', '')::uuid, v_a.parametros ->> 'tipo', v_a.parametros ->> 'observacoes');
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

-- ── 8) Descartar a proposta ─────────────────────────────────────────────────────────────────────────────────────
create or replace function public.assistente_cancelar_acao(p_acao uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_a public.clinica_assistente_acoes%rowtype;
begin
  if v_uid is null then raise exception 'nao_autenticado' using errcode = '42501'; end if;
  select * into v_a from public.clinica_assistente_acoes where id = p_acao and user_id = v_uid for update;
  if v_a.id is null then raise exception 'acao_invalida' using errcode = 'P0001'; end if;
  if v_a.status <> 'proposta' then
    return jsonb_build_object('ok', false, 'erro', 'acao_ja_decidida', 'status', v_a.status);
  end if;
  update public.clinica_assistente_acoes set status = 'cancelada', decidida_em = now() where id = v_a.id;
  return jsonb_build_object('ok', true, 'status', 'cancelada');
end; $$;
revoke all on function public.assistente_cancelar_acao(uuid) from public, anon;
grant execute on function public.assistente_cancelar_acao(uuid) to authenticated;
