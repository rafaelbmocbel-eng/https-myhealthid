-- Equipe da clínica 3/3: pedir o aceite do termo atual em lote (pedido do Rafael, 28/12/2026). Hoje, de quase todos os clientes da clínica
-- ainda falta o aceite do termo v1.1, e sem ele a equipe não lê o prontuário nem recebe o cliente de outro profissional. Quem administra a
-- clínica precisa ver QUEM falta, de quem é o cliente, e mandar o pedido pelo WhatsApp (o aplicativo só abre a conversa com a mensagem
-- pronta; quem manda é a própria pessoa, do celular dela). O banco só lista e anota "pedido enviado" para o próximo não receber dois seguidos.
--
-- Regras:
--   * Só o administrador da clínica usa estas funções.
--   * Só entram clientes em acompanhamento (não arquivados, sem vínculo encerrado, sem alta) cujo responsável atende na clínica (profissional
--     ativo, ou o administrador, se ele atende). O que ainda não tem o carimbo da clínica entra só quando é cliente do próprio administrador
--     (o aceite do termo é o que coloca o cliente na clínica).
--   * A lista traz o telefone do cliente: o administrador já lê nome, e-mail e telefone de todos os clientes da clínica em clinica_clientes().
--   * "Pedido enviado" é só um registro (quem pediu, quando). Ele não envia nada e some junto com o cliente.
--
-- Reverter: drop function public.clinica_registrar_pedido_aceite(uuid[]); drop function public.clinica_clientes_termo(text, text, uuid, int, int);
--           drop function public.clinica_termo_resumo(uuid); drop function public._clientes_para_o_termo(uuid);
--           drop function public._equipe_que_atende(uuid); drop table public.clinica_pedidos_aceite;

-- ── 1) Registro dos pedidos enviados ──────────────────────────────────────────────────────────────────────
create table if not exists public.clinica_pedidos_aceite (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas (id) on delete cascade,
  paciente_id uuid not null references public.pacientes (id) on delete cascade,
  pedido_por uuid references auth.users (id) on delete set null,
  pedido_em timestamptz not null default now(),
  canal text not null default 'whatsapp' check (canal in ('whatsapp'))
);
create index if not exists ix_clinica_pedidos_aceite_paciente on public.clinica_pedidos_aceite (clinica_id, paciente_id, pedido_em desc);
alter table public.clinica_pedidos_aceite enable row level security;
revoke all on table public.clinica_pedidos_aceite from anon, authenticated;

-- ── 2) Quem atende na clínica (interna) ───────────────────────────────────────────────────────────────────
create or replace function public._equipe_que_atende(p_clinica uuid)
returns table (user_id uuid, papel text, perfil text, nome text, criado_em timestamptz, eh_dono boolean)
language sql stable security definer set search_path = public as $$
  select m.user_id, m.papel::text, m.perfil_profissional::text,
         nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), ''),
         m.created_at, (m.papel = 'dono')
    from public.clinica_membros m
    join public.clinicas c on c.id = m.clinica_id
    left join public.profiles pr on pr.user_id = m.user_id
   where m.clinica_id = p_clinica and m.status = 'ativo'
     and (m.papel = 'profissional' or (m.papel = 'dono' and c.dono_atende))
$$;
revoke all on function public._equipe_que_atende(uuid) from public, anon, authenticated;

-- ── 3) Os clientes que entram na conta do termo, com o que a lista precisa (interna) ──────────────────────
create or replace function public._clientes_para_o_termo(p_clinica uuid)
returns table (
  paciente_id uuid, profissional_id uuid, nome text, sobrenome text, telefone text, tem_telefone boolean,
  aceitou boolean, aceito_em timestamptz, ultima_sessao timestamptz, proxima_sessao timestamptz, ultimo_pedido_em timestamptz
)
language sql stable security definer set search_path = public as $$
  with base as (
    select p.id, p.terapeuta_id, p.nome, p.sobrenome, p.telefone, p.lgpd_versao, p.lgpd_aceite_em
      from public._equipe_que_atende(p_clinica) e
      join public.pacientes p on p.terapeuta_id = e.user_id and (p.clinica_id = p_clinica or (e.eh_dono and p.clinica_id is null))
     where public._cliente_em_acompanhamento(p)
  )
  select b.id, b.terapeuta_id, b.nome, b.sobrenome, b.telefone,
         length(regexp_replace(coalesce(b.telefone, ''), '\D', '', 'g')) >= 10,
         public.termo_lgpd_atual_aceito(b.lgpd_versao),
         case when public.termo_lgpd_atual_aceito(b.lgpd_versao) then b.lgpd_aceite_em end,
         greatest(
           (select max(a.data_inicio) from public.agendamentos a
             where a.paciente_id = b.id and a.status in ('concluido', 'confirmado') and a.data_inicio < now()),
           (select max(c.data_sessao) from public.controle_sessoes c
             where c.paciente_id = b.id and c.status = 'realizada' and c.data_sessao < now())),
         (select min(a.data_inicio) from public.agendamentos a
           where a.paciente_id = b.id and a.status = 'confirmado' and a.data_inicio >= now()),
         (select max(x.pedido_em) from public.clinica_pedidos_aceite x where x.paciente_id = b.id and x.clinica_id = p_clinica)
    from base b
$$;
revoke all on function public._clientes_para_o_termo(uuid) from public, anon, authenticated;

-- ── 4) Resumo: quantos aceitaram, quantos faltam e como eles se dividem ───────────────────────────────────
--   p_profissional: conta só os clientes dessa pessoa (a divisão por profissional sempre vem inteira).
create or replace function public.clinica_termo_resumo(p_profissional uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_clinica uuid := public.clinica_que_administro();
  v_cartoes jsonb;
  v_pessoas jsonb;
begin
  if auth.uid() is null or v_clinica is null then raise exception 'so_o_administrador' using errcode = '42501'; end if;
  if p_profissional is not null and not exists (select 1 from public._equipe_que_atende(v_clinica) e where e.user_id = p_profissional) then
    raise exception 'pessoa_invalida' using errcode = '22023';
  end if;

  with base as materialized (select * from public._clientes_para_o_termo(v_clinica)),
  escopo as (select * from base b where p_profissional is null or b.profissional_id = p_profissional)
  select jsonb_build_object(
           'total', count(*)::int,
           'aceitaram', (count(*) filter (where aceitou))::int,
           'faltam', (count(*) filter (where not aceitou))::int,
           'faltam_com_telefone', (count(*) filter (where not aceitou and tem_telefone))::int,
           'faltam_sem_telefone', (count(*) filter (where not aceitou and not tem_telefone))::int,
           'faltam_com_consulta', (count(*) filter (where not aceitou and proxima_sessao is not null))::int,
           'faltam_atendidos_60_dias', (count(*) filter (where not aceitou and ultima_sessao >= now() - interval '60 days'))::int,
           'faltam_sem_pedido', (count(*) filter (where not aceitou and ultimo_pedido_em is null))::int,
           'pedidos_ultimos_7_dias', (count(*) filter (where not aceitou and ultimo_pedido_em >= now() - interval '7 days'))::int
         ),
         (select coalesce(jsonb_agg(jsonb_build_object(
                   'user_id', e.user_id, 'nome', e.nome, 'perfil', e.perfil, 'papel', e.papel,
                   'total', coalesce(x.total, 0), 'aceitaram', coalesce(x.aceitaram, 0), 'faltam', coalesce(x.faltam, 0)
                 ) order by e.eh_dono desc, e.criado_em, e.user_id), '[]'::jsonb)
            from public._equipe_que_atende(v_clinica) e
            left join (
              select b.profissional_id, count(*)::int as total, (count(*) filter (where b.aceitou))::int as aceitaram,
                     (count(*) filter (where not b.aceitou))::int as faltam
                from base b group by b.profissional_id
            ) x on x.profissional_id = e.user_id)
    into v_cartoes, v_pessoas
    from escopo;

  return v_cartoes || jsonb_build_object('por_profissional', v_pessoas);
end; $$;
revoke all on function public.clinica_termo_resumo(uuid) from public, anon;
grant execute on function public.clinica_termo_resumo(uuid) to authenticated;

-- ── 5) A lista, uma página de cada vez ────────────────────────────────────────────────────────────────────
--   p_aba: 'faltam' ou 'aceitaram'.   p_filtro: 'todos', 'consulta_marcada', 'atendidos_60_dias' ou 'sem_telefone'.
--   Os mais recentes na agenda vêm primeiro: é com quem o termo faz falta agora. O telefone só vai na aba de quem falta aceitar.
create or replace function public.clinica_clientes_termo(
  p_aba text default 'faltam', p_filtro text default 'todos', p_profissional uuid default null,
  p_limite int default 30, p_deslocamento int default 0)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_clinica uuid := public.clinica_que_administro();
  v_limite int := least(greatest(coalesce(p_limite, 30), 1), 100);
  v_deslocamento int := greatest(coalesce(p_deslocamento, 0), 0);
  v_total int;
  v_itens jsonb;
begin
  if auth.uid() is null or v_clinica is null then raise exception 'so_o_administrador' using errcode = '42501'; end if;
  if p_aba is null or p_aba not in ('faltam', 'aceitaram') then raise exception 'aba_invalida' using errcode = '22023'; end if;
  if p_filtro is null or p_filtro not in ('todos', 'consulta_marcada', 'atendidos_60_dias', 'sem_telefone') then
    raise exception 'filtro_invalido' using errcode = '22023';
  end if;
  if p_profissional is not null and not exists (select 1 from public._equipe_que_atende(v_clinica) e where e.user_id = p_profissional) then
    raise exception 'pessoa_invalida' using errcode = '22023';
  end if;

  with lista as (
    select c.*
      from public._clientes_para_o_termo(v_clinica) c
     where (p_profissional is null or c.profissional_id = p_profissional)
       and c.aceitou = (p_aba = 'aceitaram')
       and case p_filtro
             when 'consulta_marcada' then c.proxima_sessao is not null
             when 'atendidos_60_dias' then c.ultima_sessao >= now() - interval '60 days'
             when 'sem_telefone' then not c.tem_telefone
             else true
           end
  ),
  pagina as (
    select l.*, row_number() over (order by l.ultima_sessao desc nulls last, l.nome, l.sobrenome, l.paciente_id) as ordem
      from lista l
     order by ordem
     limit v_limite offset v_deslocamento
  )
  select (select count(*)::int from lista),
         coalesce((select jsonb_agg(jsonb_build_object(
                     'paciente_id', g.paciente_id, 'nome', g.nome, 'sobrenome', g.sobrenome,
                     'telefone', case when p_aba = 'faltam' then g.telefone end,
                     'tem_telefone', g.tem_telefone,
                     'profissional_id', g.profissional_id,
                     'profissional_nome', pr.nome,
                     'aceito_em', g.aceito_em,
                     'ultima_sessao', (g.ultima_sessao at time zone 'America/Sao_Paulo')::date,
                     'proxima_sessao', (g.proxima_sessao at time zone 'America/Sao_Paulo')::date,
                     'ultimo_pedido_em', g.ultimo_pedido_em
                   ) order by g.ordem)
                   from pagina g
                   left join lateral (
                     select nullif(btrim(coalesce(x.nome, '') || ' ' || coalesce(x.sobrenome, '')), '') as nome
                       from public.profiles x where x.user_id = g.profissional_id
                   ) pr on true), '[]'::jsonb)
    into v_total, v_itens;

  return jsonb_build_object('total', v_total, 'itens', v_itens);
end; $$;
revoke all on function public.clinica_clientes_termo(text, text, uuid, int, int) from public, anon;
grant execute on function public.clinica_clientes_termo(text, text, uuid, int, int) to authenticated;

-- ── 6) Anotar os pedidos enviados ─────────────────────────────────────────────────────────────────────────
--   Só vale para quem falta aceitar, tem telefone e é cliente da clínica; o resto da lista é ignorado. Devolve quantos foram anotados.
create or replace function public.clinica_registrar_pedido_aceite(p_paciente_ids uuid[])
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_clinica uuid := public.clinica_que_administro();
  v_anotados int;
begin
  if auth.uid() is null or v_clinica is null then raise exception 'so_o_administrador' using errcode = '42501'; end if;
  if p_paciente_ids is null or cardinality(p_paciente_ids) = 0 or cardinality(p_paciente_ids) > 100 then
    raise exception 'lista_invalida' using errcode = '22023';
  end if;

  with validos as (
    select distinct c.paciente_id
      from public._clientes_para_o_termo(v_clinica) c
     where c.paciente_id = any (p_paciente_ids) and not c.aceitou and c.tem_telefone
  ), anotados as (
    insert into public.clinica_pedidos_aceite (clinica_id, paciente_id, pedido_por)
    select v_clinica, v.paciente_id, auth.uid() from validos v
    returning 1
  )
  select count(*)::int into v_anotados from anotados;
  return v_anotados;
end; $$;
revoke all on function public.clinica_registrar_pedido_aceite(uuid[]) from public, anon;
grant execute on function public.clinica_registrar_pedido_aceite(uuid[]) to authenticated;
