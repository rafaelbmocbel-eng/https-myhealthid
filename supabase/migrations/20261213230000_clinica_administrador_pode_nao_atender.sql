-- PLANO CLÍNICA, etapa 3b — o administrador pode ser só administrativo (sem atender).
--
-- Decisão do Rafael: "o administrador deve ver o espaço financeiro completo. Se ele for profissional da saúde, a parte clínica
-- toda pode estar aberta. Se não for, ele entra com uma conta administrativa e só tem acesso à parte administrativa."
--
-- A clínica ganha o marcador dono_atende (padrão: sim, como já era):
--  * dono_atende = sim → o administrador também atende: ocupa uma vaga de profissional e lê o histórico clínico da clínica
--    (regra da etapa 3a);
--  * dono_atende = não → conta administrativa: continua com o financeiro completo, a agenda de todos e a lista de clientes
--    (etapas 1 e 2), mas NÃO lê histórico clínico e NÃO ocupa vaga de profissional.
-- O marcador só muda por função: o administrador pode ligar ou desligar o próprio atendimento, mas só desliga se não tiver
-- clientes nem consultas futuras (precisam passar a outro profissional antes), e só liga se houver vaga livre. O app
-- (authenticated/anon) não consegue mudar o marcador direto na tabela.
-- Aditivo: coluna nova com padrão "sim" (nada muda para quem já existe), funções e gatilho substituídos com a mesma regra
-- de antes mais o marcador.

alter table public.clinicas add column if not exists dono_atende boolean not null default true;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 1) O marcador só muda pelas funções
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create or replace function public.clinicas_protege_vagas() returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      raise exception 'clinica_so_pela_funcao' using errcode = '42501';
    end if;
    if new.limite_profissionais is distinct from old.limite_profissionais
       or new.vagas_incluidas is distinct from old.vagas_incluidas then
      raise exception 'vagas_so_pelo_administrador_do_sistema' using errcode = '42501';
    end if;
    if new.dono_atende is distinct from old.dono_atende then
      raise exception 'dono_atende_so_pela_funcao' using errcode = '42501';
    end if;
  end if;
  return new;
end; $$;

drop trigger if exists trg_clinicas_protege_vagas on public.clinicas;
create trigger trg_clinicas_protege_vagas before insert or update of limite_profissionais, vagas_incluidas, dono_atende on public.clinicas
  for each row execute function public.clinicas_protege_vagas();

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 2) Quem atende como profissional, e quem ocupa vaga
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create or replace function public.clinica_que_atendo()
returns uuid language sql stable security definer set search_path = public as $$
  select m.clinica_id
    from public.clinica_membros m
    join public.clinicas c on c.id = m.clinica_id and c.ativa
   where m.user_id = auth.uid() and m.status = 'ativo'
     and (m.papel = 'profissional' or (m.papel = 'dono' and c.dono_atende))
   limit 1
$$;

create or replace function public.clinica_vagas_ocupadas(p_clinica uuid)
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int
    from public.clinica_membros m
    join public.clinicas c on c.id = m.clinica_id
   where m.clinica_id = p_clinica and m.status = 'ativo'
     and (m.papel = 'profissional' or (m.papel = 'dono' and c.dono_atende));
$$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 3) Criar a clínica dizendo se o administrador também atende
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
drop function if exists public.criar_minha_clinica(text);
create or replace function public.criar_minha_clinica(p_nome text, p_atende boolean default true)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_id uuid; v_perfil public.perfil_profissional; v_inclusas int;
begin
  if v_uid is null then raise exception 'nao_autenticado'; end if;
  select id into v_id from public.clinicas where dono_user_id = v_uid order by created_at limit 1;
  if v_id is not null then return v_id; end if;
  if not public.clinica_plano_ativo(v_uid) then raise exception 'plano_sem_clinica'; end if;
  if exists (select 1 from public.clinica_membros where user_id = v_uid and status = 'ativo') then
    raise exception 'ja_em_outra_clinica';
  end if;
  select perfil_profissional into v_perfil from public.profiles where user_id = v_uid;
  v_inclusas := public.clinica_vagas_do_plano(v_uid);
  insert into public.clinicas (dono_user_id, nome, ativa, limite_profissionais, vagas_incluidas, dono_atende)
    values (v_uid, coalesce(nullif(btrim(p_nome), ''), 'Minha Clínica'), true, v_inclusas, v_inclusas, coalesce(p_atende, true))
    returning id into v_id;
  insert into public.clinica_membros (clinica_id, user_id, papel, status, perfil_profissional, aceito_em)
    values (v_id, v_uid, 'dono', 'ativo', v_perfil, now())
    on conflict (clinica_id, user_id) do nothing;
  return v_id;
end; $$;
revoke all on function public.criar_minha_clinica(text, boolean) from public, anon;
grant execute on function public.criar_minha_clinica(text, boolean) to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 4) O administrador liga ou desliga o próprio atendimento
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- Desligar exige que ele não seja responsável por nenhum cliente nem tenha consulta futura (passam antes a outro
-- profissional); ligar exige vaga de profissional livre. Devolve o valor que ficou.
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
                where terapeuta_id = v_uid and data_inicio > now() and status is distinct from 'cancelado') then
      raise exception 'administrador_tem_agenda';
    end if;
  end if;

  update public.clinicas set dono_atende = p_atende, updated_at = now() where id = v_cli.id;
  return p_atende;
end; $$;
revoke all on function public.definir_administrador_atende(boolean) from public, anon;
grant execute on function public.definir_administrador_atende(boolean) to authenticated;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 5) Retrato da clínica com o marcador (todos da equipe veem se o administrador atende)
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create or replace function public.minha_clinica_equipe()
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_cli public.clinicas%rowtype; v_dono boolean;
begin
  if v_uid is null then return null; end if;
  select c.* into v_cli from public.clinicas c
   where c.dono_user_id = v_uid
      or exists (select 1 from public.clinica_membros m where m.clinica_id = c.id and m.user_id = v_uid and m.status = 'ativo')
   order by (c.dono_user_id = v_uid) desc, c.created_at limit 1;
  if v_cli.id is null then return null; end if;
  v_dono := v_cli.dono_user_id = v_uid;

  return jsonb_build_object(
    'clinica', jsonb_build_object('id', v_cli.id, 'nome', v_cli.nome, 'ativa', v_cli.ativa,
      'limite', v_cli.limite_profissionais, 'sou_dono', v_dono,
      'dono_atende', v_cli.dono_atende,
      'vagas_em_uso', public.clinica_vagas_ocupadas(v_cli.id),
      'vagas_reservadas', case when v_dono then public.clinica_vagas_reservadas(v_cli.id) else 0 end,
      'plano_ativo', case when v_dono then public.clinica_plano_ativo(v_uid) else null end,
      'vagas_incluidas', case when v_dono then v_cli.vagas_incluidas else null end,
      'preco_vaga_extra', case when v_dono then public.clinica_preco_vaga_extra(v_uid) else null end),
    'membros', coalesce((select jsonb_agg(jsonb_build_object(
        'id', m.id, 'user_id', m.user_id, 'papel', m.papel, 'status', m.status,
        'perfil', m.perfil_profissional,
        'nome', nullif(btrim(coalesce(p.nome, '') || ' ' || coalesce(p.sobrenome, '')), ''),
        'email', p.email
      ) order by (m.papel = 'dono') desc, m.created_at)
      from public.clinica_membros m left join public.profiles p on p.user_id = m.user_id
      where m.clinica_id = v_cli.id and m.status = 'ativo'), '[]'::jsonb),
    'convites', coalesce((select jsonb_agg(jsonb_build_object(
        'id', cv.id, 'email', cv.email, 'papel', cv.papel, 'token', cv.token, 'expira_em', cv.expira_em) order by cv.created_at desc)
      from public.clinica_convites cv
      where cv.clinica_id = v_cli.id and cv.status = 'pendente' and cv.expira_em > now()
        and v_dono), '[]'::jsonb)
  );
end; $$;
