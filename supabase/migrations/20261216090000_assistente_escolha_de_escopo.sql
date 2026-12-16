-- Assistente virtual: o administrador que também atende escolhe com qual agenda fala.
--
-- Caso real (16/12/2026): o administrador atende e tem clientes antigos que ainda não aceitaram o termo atual (1.1). Pela regra de
-- 14/12 eles continuam só dele até aceitarem, então não têm o carimbo da clínica e o escopo "clinica" do assistente não os enxerga.
-- A regra do termo NÃO muda aqui. O que muda: quem pode usar os dois escopos escolhe qual deles vale para o pedido.
--  * "clinica": a agenda e os clientes da clínica (só o administrador e a recepção);
--  * "proprio": a própria agenda e os próprios clientes (qualquer pessoa com perfil de profissional, inclusive o administrador que
--    atende). Nada do que a equipe não já pudesse ver é aberto: no escopo próprio só entra cliente com terapeuta_id = quem pede.
-- Sem escolha (parâmetro nulo) vale o critério de antes: administrador e recepção na clínica, os demais no próprio.
-- A consulta marcada no escopo próprio recebe o carimbo da clínica pelo mesmo gatilho de sempre (ela aparece na agenda da clínica).
-- A função muda de assinatura (ganha p_escopo): a antiga sai e a nova segue aceitando a chamada só com a mensagem.

drop function if exists public.assistente_iniciar_pedido(text);

create or replace function public.assistente_iniciar_pedido(p_mensagem text, p_escopo text default null)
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
  if p_escopo is not null and p_escopo not in ('clinica', 'proprio') then raise exception 'escopo_invalido' using errcode = 'P0001'; end if;

  v_clinica := public.clinica_que_agendo();
  if p_escopo = 'clinica' then
    if v_clinica is null then raise exception 'so_administrador_ou_recepcao' using errcode = '42501'; end if;
    v_escopo := 'clinica';
  elsif p_escopo = 'proprio' then
    if not public.assistente_sou_profissional() then raise exception 'so_profissional' using errcode = '42501'; end if;
    v_escopo := 'proprio';
    v_clinica := null;
  elsif v_clinica is not null then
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
revoke all on function public.assistente_iniciar_pedido(text, text) from public, anon;
grant execute on function public.assistente_iniciar_pedido(text, text) to authenticated;
