-- Decisão do Rafael (14/12/2026): o cliente só entra no atendimento em equipe (a equipe da clínica lê o prontuário)
-- depois de aceitar o termo LGPD atual (1.1, cuidado interdisciplinar). Clientes antigos do profissional continuam só
-- dele até aceitarem; clientes novos já entram aceitando o termo atual. A versão repete TERMO_LGPD_VERSAO
-- (src/lib/lgpd/termo.ts) e src/test/lgpdTermo.test.ts confere que os dois batem.

create or replace function public.termo_lgpd_atual_aceito(p_versao text)
returns boolean
language sql
immutable
as $$ select coalesce(p_versao, '') = '1.1' $$;

-- A clínica só é carimbada no cliente que aceitou o termo atual. O aceite (lgpd_versao mudando para a atual) também carimba.
create or replace function public.carimbar_clinica()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_aceitou boolean := public.termo_lgpd_atual_aceito(new.lgpd_versao);
begin
  if tg_op = 'INSERT' then
    new.clinica_id := case when v_aceitou then public.clinica_do_profissional(new.terapeuta_id) end;
  elsif new.terapeuta_id is distinct from old.terapeuta_id then
    new.clinica_id := case when v_aceitou then public.clinica_do_profissional(new.terapeuta_id) end;
  elsif v_aceitou and old.clinica_id is null and not public.termo_lgpd_atual_aceito(old.lgpd_versao) then
    new.clinica_id := public.clinica_do_profissional(new.terapeuta_id);
  elsif coalesce(current_setting('app.carimbo_clinica', true), '') <> 'sim' then
    new.clinica_id := old.clinica_id;
  end if;
  return new;
end; $function$;

drop trigger if exists trg_carimbar_clinica on public.pacientes;
create trigger trg_carimbar_clinica before insert or update of terapeuta_id, clinica_id, lgpd_versao on public.pacientes
  for each row execute function public.carimbar_clinica();

-- O aceite pelo portal (ou registrado pelo profissional) fica em termos_consentimento; ele atualiza o cadastro do cliente,
-- e o carimbo acima leva o cliente para a equipe.
create or replace function public.termo_aceito_atualiza_cliente()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if new.aceito and coalesce(new.tipo, 'lgpd') = 'lgpd' and public.termo_lgpd_atual_aceito(new.versao) then
    update public.pacientes
       set lgpd_versao = new.versao, lgpd_aceite_em = coalesce(new.data_aceite, now())
     where id = new.paciente_id and not public.termo_lgpd_atual_aceito(lgpd_versao);
  end if;
  return new;
end; $function$;

drop trigger if exists trg_termo_aceito_atualiza_cliente on public.termos_consentimento;
create trigger trg_termo_aceito_atualiza_cliente after insert or update of aceito, versao on public.termos_consentimento
  for each row execute function public.termo_aceito_atualiza_cliente();

-- "Incluir meus clientes": só quem aceitou o termo atual.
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
  update public.pacientes set clinica_id = v_clinica
   where terapeuta_id = v_uid and clinica_id is null and public.termo_lgpd_atual_aceito(lgpd_versao);
  get diagnostics v_clientes = row_count;
  update public.agendamentos set clinica_id = v_clinica where terapeuta_id = v_uid and clinica_id is null and data_fim >= now();
  get diagnostics v_atendimentos = row_count;
  perform set_config('app.carimbo_clinica', '', true);
  select count(*) into v_sem_termo from public.pacientes where terapeuta_id = v_uid and clinica_id is null;
  return jsonb_build_object('clientes', v_clientes, 'atendimentos', v_atendimentos, 'sem_termo', v_sem_termo);
end; $function$;

-- Passar cliente para outro profissional é ele ser atendido por outra pessoa: exige o termo atual.
create or replace function public.clinica_passar_clientes(p_de uuid, p_para uuid, p_clientes uuid[] default null::uuid[])
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_cli public.clinicas%rowtype;
  v_ids uuid[];
  v_clientes int := 0;
  v_consultas int := 0;
  v_sem_termo int := 0;
begin
  if v_uid is null then raise exception 'nao_autenticado' using errcode = '42501'; end if;
  select * into v_cli from public.clinicas where dono_user_id = v_uid order by created_at limit 1;
  if v_cli.id is null then raise exception 'so_o_administrador' using errcode = '42501'; end if;
  if p_de is null or p_para is null or p_de = p_para then raise exception 'valor_invalido'; end if;

  if not exists (select 1 from public.clinica_membros m
                  where m.clinica_id = v_cli.id and m.user_id = p_para and m.status = 'ativo'
                    and (m.papel = 'profissional' or (m.papel = 'dono' and v_cli.dono_atende))) then
    raise exception 'destino_invalido';
  end if;

  if p_clientes is null then
    select coalesce(array_agg(p.id), '{}') into v_ids from public.pacientes p
     where p.terapeuta_id = p_de and (p.clinica_id = v_cli.id or (p_de = v_uid and p.clinica_id is null))
       and public.termo_lgpd_atual_aceito(p.lgpd_versao);
    select count(*) into v_sem_termo from public.pacientes p
     where p.terapeuta_id = p_de and (p.clinica_id = v_cli.id or (p_de = v_uid and p.clinica_id is null))
       and not public.termo_lgpd_atual_aceito(p.lgpd_versao);
  else
    if cardinality(p_clientes) = 0 or cardinality(p_clientes) > 1000 or array_position(p_clientes, null) is not null then
      raise exception 'valor_invalido';
    end if;
    select coalesce(array_agg(p.id), '{}') into v_ids from public.pacientes p
     where p.id = any (p_clientes) and p.terapeuta_id = p_de and (p.clinica_id = v_cli.id or (p_de = v_uid and p.clinica_id is null));
    if cardinality(v_ids) <> (select count(distinct x) from unnest(p_clientes) as x) then
      raise exception 'clientes_invalidos';
    end if;
    if exists (select 1 from public.pacientes p where p.id = any (v_ids) and not public.termo_lgpd_atual_aceito(p.lgpd_versao)) then
      raise exception 'clientes_sem_termo_atual';
    end if;
  end if;

  if cardinality(v_ids) = 0 then
    return jsonb_build_object('clientes', 0, 'consultas', 0, 'sem_termo', v_sem_termo);
  end if;

  update public.pacientes set terapeuta_id = p_para, updated_at = now() where id = any (v_ids);
  get diagnostics v_clientes = row_count;
  update public.agendamentos set terapeuta_id = p_para
   where paciente_id = any (v_ids) and terapeuta_id = p_de and data_inicio > now() and status is distinct from 'cancelado';
  get diagnostics v_consultas = row_count;

  begin
    insert into public.notificacoes (terapeuta_id, tipo, titulo, descricao, rota, metadata)
    values (p_para, 'clientes_passados_para_voce', 'Clientes passaram para você',
            case when v_clientes = 1 then '1 cliente passou a ser seu.' else v_clientes || ' clientes passaram a ser seus.' end,
            '/pacientes', jsonb_build_object('de', p_de, 'clientes', v_clientes, 'consultas', v_consultas));
  exception when others then
    raise warning 'clinica_passar_clientes: aviso ao novo responsavel nao registrado (%)', sqlerrm;
  end;

  return jsonb_build_object('clientes', v_clientes, 'consultas', v_consultas, 'sem_termo', v_sem_termo);
end; $function$;
