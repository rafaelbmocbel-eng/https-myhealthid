-- Plano Clínica, etapa 3c: o administrador passa clientes de um profissional para outro.
--
-- Decisões do Rafael: o cliente é da clínica e o administrador manda em quem atende cada um. Aqui:
--  * clinica_passar_clientes(p_de, p_para, p_clientes): só o administrador. Muda o responsável (terapeuta_id) dos clientes da
--    clínica que hoje são de p_de e leva junto as consultas que ainda vão acontecer. O destino é um profissional ativo da
--    clínica (ou o próprio administrador, quando atende). Sem lista de clientes, passa todos os de p_de. O carimbo da clínica
--    é refeito pelo gatilho existente (trg_carimbar_clinica). Quando quem passa é o próprio administrador, os clientes dele
--    que ainda não estavam na clínica vão junto (é o caminho para ele virar conta só administrativa).
--  * O histórico já registrado continua com quem o escreveu (autoria) e todos os profissionais da clínica seguem lendo
--    (etapa 3a). O financeiro de antes também não muda de mãos.
--  * remover_membro_clinica passa a recusar a saída de quem ainda é responsável por clientes da clínica ou tem consulta
--    futura com cliente: antes o profissional removido continuava dono desses clientes, e com isso lendo e editando o cadastro
--    deles.
--  * "Consulta futura" passa a ser só a que tem cliente (bloqueio de agenda e reunião avulsa não seguram ninguém): vale na
--    carga da equipe, na saída da clínica e em definir_administrador_atende (etapa 3b, reescrita aqui só com essa diferença).
-- Tudo aditivo; em produção ainda não existe nenhuma clínica.

create or replace function public.clinica_passar_clientes(p_de uuid, p_para uuid, p_clientes uuid[] default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_cli public.clinicas%rowtype;
  v_ids uuid[];
  v_clientes int := 0;
  v_consultas int := 0;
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
     where p.terapeuta_id = p_de and (p.clinica_id = v_cli.id or (p_de = v_uid and p.clinica_id is null));
  else
    if cardinality(p_clientes) = 0 or cardinality(p_clientes) > 1000 or array_position(p_clientes, null) is not null then
      raise exception 'valor_invalido';
    end if;
    select coalesce(array_agg(p.id), '{}') into v_ids from public.pacientes p
     where p.id = any (p_clientes) and p.terapeuta_id = p_de and (p.clinica_id = v_cli.id or (p_de = v_uid and p.clinica_id is null));
    if cardinality(v_ids) <> (select count(distinct x) from unnest(p_clientes) as x) then
      raise exception 'clientes_invalidos';
    end if;
  end if;

  if cardinality(v_ids) = 0 then
    return jsonb_build_object('clientes', 0, 'consultas', 0);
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

  return jsonb_build_object('clientes', v_clientes, 'consultas', v_consultas);
end; $$;
revoke all on function public.clinica_passar_clientes(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.clinica_passar_clientes(uuid, uuid, uuid[]) to authenticated;

-- Quantos clientes e consultas futuras cada pessoa da clínica tem (para o administrador decidir quem passa para quem).
create or replace function public.clinica_carga_da_equipe()
returns table (user_id uuid, clientes int, consultas_futuras int)
language plpgsql stable security definer set search_path = public as $$
declare v_clinica uuid := public.clinica_que_administro();
begin
  if auth.uid() is null or v_clinica is null then raise exception 'so_o_administrador' using errcode = '42501'; end if;
  return query
    select c.uid,
           (select count(*)::int from public.pacientes p
             where p.terapeuta_id = c.uid and (p.clinica_id = v_clinica or (c.uid = auth.uid() and p.clinica_id is null))),
           (select count(*)::int from public.agendamentos a
             where a.terapeuta_id = c.uid and a.paciente_id is not null and a.data_inicio > now() and a.status is distinct from 'cancelado'
               and (a.clinica_id = v_clinica or (c.uid = auth.uid() and a.clinica_id is null)))
      from (select m.user_id as uid from public.clinica_membros m where m.clinica_id = v_clinica and m.status = 'ativo'
            union
            select p.terapeuta_id from public.pacientes p where p.clinica_id = v_clinica and p.terapeuta_id is not null) c;
end; $$;
revoke all on function public.clinica_carga_da_equipe() from public, anon;
grant execute on function public.clinica_carga_da_equipe() to authenticated;

-- Quem sai da clínica (removido pelo administrador ou saindo por conta própria) deixa antes os clientes e as consultas futuras.
create or replace function public.remover_membro_clinica(p_membro_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_m public.clinica_membros%rowtype; v_dono uuid;
begin
  if v_uid is null then raise exception 'nao_autenticado'; end if;
  select * into v_m from public.clinica_membros where id = p_membro_id;
  if v_m.id is null then raise exception 'membro_invalido'; end if;
  select dono_user_id into v_dono from public.clinicas where id = v_m.clinica_id;
  if v_m.user_id = v_dono then raise exception 'nao_remove_dono'; end if;
  if v_uid <> v_dono and v_uid <> v_m.user_id then raise exception 'sem_permissao'; end if;
  if exists (select 1 from public.pacientes where clinica_id = v_m.clinica_id and terapeuta_id = v_m.user_id) then
    raise exception 'profissional_tem_clientes';
  end if;
  if exists (select 1 from public.agendamentos
              where clinica_id = v_m.clinica_id and terapeuta_id = v_m.user_id and paciente_id is not null
                and data_inicio > now() and status is distinct from 'cancelado') then
    raise exception 'profissional_tem_agenda';
  end if;
  update public.clinica_membros set status = 'removido', updated_at = now() where id = p_membro_id;
end; $$;

-- Mesma função da etapa 3b; muda só o que conta como consulta futura (precisa ter cliente).
create or replace function public.definir_administrador_atende(p_atende boolean)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_cli public.clinicas%rowtype;
begin
  if v_uid is null then raise exception 'nao_autenticado'; end if;
  if p_atende is null then raise exception 'valor_invalido'; end if;
  select * into v_cli from public.clinicas where dono_user_id = v_uid order by created_at limit 1;
  if v_cli.id is null then raise exception 'sem_clinica'; end if;
  if p_atende = v_cli.dono_atende then return v_cli.dono_atende; end if;

  if p_atende then
    if public.clinica_vagas_ocupadas(v_cli.id) + public.clinica_vagas_reservadas(v_cli.id) >= v_cli.limite_profissionais then
      raise exception 'limite_atingido';
    end if;
  else
    if exists (select 1 from public.pacientes where terapeuta_id = v_uid) then
      raise exception 'administrador_tem_clientes';
    end if;
    if exists (select 1 from public.agendamentos
                where terapeuta_id = v_uid and paciente_id is not null and data_inicio > now() and status is distinct from 'cancelado') then
      raise exception 'administrador_tem_agenda';
    end if;
  end if;

  update public.clinicas set dono_atende = p_atende, updated_at = now() where id = v_cli.id;
  return p_atende;
end; $$;
