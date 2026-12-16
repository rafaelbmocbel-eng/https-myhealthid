-- Decisão do Rafael (16/12/2026): "Todos os clientes serão da clínica, eles podem ter origem de profissionais, porém uma vez que entrarem
-- no aplicativo da clínica eles serão todos da clínica. Quando outro profissional entrar no prontuário, o cliente deve dar o aceite do LGPD."
-- Isto separa duas coisas que a migração 20261214160000 tinha juntado no mesmo carimbo (pacientes.clinica_id):
--   1) PERTENCER À CLÍNICA (clinica_id): vale para todo cliente de quem atende na clínica, tenha ou não aceitado o termo atual. É o que a
--      lista de clientes da clínica, a agenda da clínica, a recepção e o assistente enxergam (só cadastro administrativo).
--   2) A EQUIPE LER O PRONTUÁRIO: continua exigindo o aceite do termo atual (1.1). Sem o aceite, só o profissional que atende o cliente lê o
--      cadastro completo e o histórico clínico dele; os outros profissionais da clínica (e o administrador, quando o cliente é de outro
--      profissional) só passam a ler depois do aceite. O aceite que já existe na ficha do cliente (pelo WhatsApp ou registrado com ele)
--      continua sendo o caminho: assim que o termo atual é gravado, a equipe passa a ler.
-- O que muda aqui:
--  * o carimbo da clínica não espera mais o aceite (cadastro novo e cliente passado para outro profissional);
--  * incluir_meus_clientes_na_clinica() traz TODOS os clientes de quem pede (o "sem_termo" devolvido agora conta os que ainda precisam do aceite
--    para a equipe ler);
--  * ids_clientes_da_minha_clinica() e a política de leitura do cadastro passam a exigir o aceite do termo atual (só vale para quem lê cliente
--    de OUTRO profissional: cada profissional lê os próprios clientes pelas políticas de sempre);
--  * clinica_trazer_clientes_do_administrador(): usada aqui, uma vez, para trazer os clientes e as consultas futuras do administrador que atende
--    (decisão dele, para a clínica que já existe). Pula, sem derrubar a migração, qualquer cliente que não aceite a gravação.
-- Passar cliente para outro profissional segue exigindo o aceite (migração 20261214160000), que é o mesmo caminho de entrar no prontuário.

grant execute on function public.termo_lgpd_atual_aceito(text) to authenticated;

-- ── 1) O carimbo não espera mais o aceite ───────────────────────────────────────────────────────────────────────
create or replace function public.carimbar_clinica_paciente()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_aceitou boolean := public.termo_lgpd_atual_aceito(new.lgpd_versao);
begin
  if tg_op = 'INSERT' then
    new.clinica_id := public.clinica_do_profissional(new.terapeuta_id);
  elsif new.terapeuta_id is distinct from old.terapeuta_id then
    new.clinica_id := public.clinica_do_profissional(new.terapeuta_id);
  elsif v_aceitou and old.clinica_id is null and not public.termo_lgpd_atual_aceito(old.lgpd_versao) then
    new.clinica_id := public.clinica_do_profissional(new.terapeuta_id);
  elsif coalesce(current_setting('app.carimbo_clinica', true), '') <> 'sim' then
    new.clinica_id := old.clinica_id;
  end if;
  return new;
end; $function$;

-- ── 2) "Incluir meus clientes": todos ───────────────────────────────────────────────────────────────────────────
create or replace function public.incluir_meus_clientes_na_clinica()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_uid uuid := auth.uid(); v_clinica uuid; v_clientes int; v_atendimentos int; v_sem_termo int;
begin
  if v_uid is null then raise exception 'nao_autenticado' using errcode = '42501'; end if;
  v_clinica := public.clinica_do_profissional(v_uid);
  if v_clinica is null then raise exception 'sem_clinica'; end if;
  perform set_config('app.carimbo_clinica', 'sim', true);
  update public.pacientes set clinica_id = v_clinica where terapeuta_id = v_uid and clinica_id is null;
  get diagnostics v_clientes = row_count;
  update public.agendamentos set clinica_id = v_clinica where terapeuta_id = v_uid and clinica_id is null and data_fim >= now();
  get diagnostics v_atendimentos = row_count;
  perform set_config('app.carimbo_clinica', '', true);
  select count(*) into v_sem_termo from public.pacientes
   where terapeuta_id = v_uid and clinica_id = v_clinica and not public.termo_lgpd_atual_aceito(lgpd_versao);
  return jsonb_build_object('clientes', v_clientes, 'atendimentos', v_atendimentos, 'sem_termo', v_sem_termo);
end; $function$;

-- ── 3) A equipe só lê o prontuário de quem aceitou o termo atual ────────────────────────────────────────────────
create or replace function public.ids_clientes_da_minha_clinica()
returns setof uuid language sql stable security definer set search_path = public as $$
  select p.id from public.pacientes p
   where p.clinica_id is not null and p.clinica_id = public.clinica_que_atendo()
     and public.termo_lgpd_atual_aceito(p.lgpd_versao)
$$;
revoke all on function public.ids_clientes_da_minha_clinica() from public, anon;
grant execute on function public.ids_clientes_da_minha_clinica() to authenticated;

drop policy if exists "Profissionais da clinica leem os clientes da clinica" on public.pacientes;
create policy "Profissionais da clinica leem os clientes da clinica" on public.pacientes for select to authenticated
  using (clinica_id is not null and clinica_id = (select public.clinica_que_atendo()) and public.termo_lgpd_atual_aceito(lgpd_versao));

-- ── 4) Trazer os clientes e as consultas futuras do administrador que atende (interna) ───────────────────────────
create or replace function public.clinica_trazer_clientes_do_administrador(p_clinica uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_dono uuid;
  v_ok int := 0;
  v_falhou int := 0;
  v_consultas int := 0;
  r record;
begin
  select c.dono_user_id into v_dono from public.clinicas c where c.id = p_clinica and c.ativa and c.dono_atende;
  if v_dono is null then return jsonb_build_object('clientes', 0, 'consultas', 0, 'pulados', 0); end if;
  perform set_config('app.carimbo_clinica', 'sim', true);
  for r in select p.id from public.pacientes p where p.terapeuta_id = v_dono and p.clinica_id is null loop
    begin
      update public.pacientes set clinica_id = p_clinica where id = r.id;
      v_ok := v_ok + 1;
    exception when others then
      v_falhou := v_falhou + 1;
      raise warning 'clinica_trazer_clientes_do_administrador: cliente % ficou de fora (%)', r.id, sqlerrm;
    end;
  end loop;
  update public.agendamentos set clinica_id = p_clinica where terapeuta_id = v_dono and clinica_id is null and data_fim >= now();
  get diagnostics v_consultas = row_count;
  perform set_config('app.carimbo_clinica', '', true);
  return jsonb_build_object('clientes', v_ok, 'consultas', v_consultas, 'pulados', v_falhou);
end; $function$;
revoke all on function public.clinica_trazer_clientes_do_administrador(uuid) from public, anon, authenticated;

do $$
declare c record; r jsonb;
begin
  for c in select id from public.clinicas where ativa and dono_atende loop
    r := public.clinica_trazer_clientes_do_administrador(c.id);
    raise notice 'clientes do administrador trazidos para a clínica %: %', c.id, r;
  end loop;
end $$;
