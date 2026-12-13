-- Plano Clínica, etapa 2b: criar clínica só com plano que inclui multi-profissional, e vagas de profissional contratadas.
--
-- Regras:
--  * Só cria clínica quem tem assinatura ativa (ou em teste) de um plano com o módulo multi_profissional, ou o administrador
--    do sistema. Isso vale no banco: até aqui só a tela travava, e qualquer login podia chamar a função ou inserir direto.
--  * limite_profissionais passa a significar "vagas de profissional contratadas". Nasce com 2 (mínimo do plano Clínica) e
--    só muda pelo administrador do sistema (admin_definir_vagas_clinica) ou pelo servidor; o dono da clínica NÃO edita.
--  * Ocupam vaga o dono (que também atende) e os profissionais, ativos ou com convite pendente. Recepção não ocupa vaga.
--  * Convidar e aceitar convite exigem o plano da clínica em dia; sem isso a equipe e os dados continuam como estão, só não
--    entra gente nova.
-- Nada disso mexe em quem atende sozinho. Em produção ainda não há nenhuma clínica criada.

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 1) Plano em dia e contagem de vagas (internas: só as funções da clínica chamam)
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- Mesmo critério de meu_plano_atual(): assinatura ativa ou em teste, dentro da validade. O administrador do sistema
-- (mesmo e-mail de eh_super_admin) não precisa de assinatura para ter clínica.
create or replace function public.clinica_plano_ativo(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
           select 1 from public.assinaturas a join public.planos pl on pl.id = a.plano_id
            where a.user_id = p_user and a.status in ('ativa', 'trial')
              and (a.data_fim is null or a.data_fim > now())
              and pl.modulos ? 'multi_profissional')
      or exists (select 1 from auth.users u where u.id = p_user and lower(coalesce(u.email, '')) = 'rafaelbmocbel@gmail.com');
$$;

create or replace function public.clinica_vagas_ocupadas(p_clinica uuid)
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from public.clinica_membros
   where clinica_id = p_clinica and status = 'ativo' and papel in ('dono', 'profissional');
$$;

create or replace function public.clinica_vagas_reservadas(p_clinica uuid)
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from public.clinica_convites
   where clinica_id = p_clinica and status = 'pendente' and expira_em > now() and papel = 'profissional';
$$;

revoke all on function public.clinica_plano_ativo(uuid) from public, anon, authenticated;
revoke all on function public.clinica_vagas_ocupadas(uuid) from public, anon, authenticated;
revoke all on function public.clinica_vagas_reservadas(uuid) from public, anon, authenticated;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 2) As vagas só mudam pelo servidor ou pelo administrador do sistema
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
alter table public.clinicas alter column limite_profissionais set default 2;

-- Chamadas vindas do app chegam como authenticated/anon; as funções desta migração rodam como dono da função, e o servidor
-- (service_role) é de confiança. Nome, ativa e demais campos continuam editáveis pelo dono da clínica.
create or replace function public.clinicas_protege_vagas() returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      raise exception 'clinica_so_pela_funcao' using errcode = '42501';
    end if;
    if new.limite_profissionais is distinct from old.limite_profissionais then
      raise exception 'vagas_so_pelo_administrador_do_sistema' using errcode = '42501';
    end if;
  end if;
  return new;
end; $$;

drop trigger if exists trg_clinicas_protege_vagas on public.clinicas;
create trigger trg_clinicas_protege_vagas before insert or update of limite_profissionais on public.clinicas
  for each row execute function public.clinicas_protege_vagas();
revoke all on function public.clinicas_protege_vagas() from public, anon, authenticated;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 3) Criar, convidar e aceitar respeitando plano e vagas
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create or replace function public.criar_minha_clinica(p_nome text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_id uuid; v_perfil public.perfil_profissional;
begin
  if v_uid is null then raise exception 'nao_autenticado'; end if;
  select id into v_id from public.clinicas where dono_user_id = v_uid order by created_at limit 1;
  if v_id is not null then return v_id; end if;
  if not public.clinica_plano_ativo(v_uid) then raise exception 'plano_sem_clinica'; end if;
  if exists (select 1 from public.clinica_membros where user_id = v_uid and status = 'ativo') then
    raise exception 'ja_em_outra_clinica';
  end if;
  select perfil_profissional into v_perfil from public.profiles where user_id = v_uid;
  insert into public.clinicas (dono_user_id, nome, ativa, limite_profissionais)
    values (v_uid, coalesce(nullif(btrim(p_nome), ''), 'Minha Clínica'), true, 2)
    returning id into v_id;
  insert into public.clinica_membros (clinica_id, user_id, papel, status, perfil_profissional, aceito_em)
    values (v_id, v_uid, 'dono', 'ativo', v_perfil, now())
    on conflict (clinica_id, user_id) do nothing;
  return v_id;
end; $$;

create or replace function public.convidar_clinica(p_email text, p_papel text default 'profissional')
returns text language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_cli public.clinicas%rowtype; v_token text; v_papel public.clinica_papel;
begin
  if v_uid is null then raise exception 'nao_autenticado'; end if;
  select * into v_cli from public.clinicas where dono_user_id = v_uid order by created_at limit 1;
  if v_cli.id is null then raise exception 'sem_clinica: crie a clínica antes de convidar'; end if;
  if not public.clinica_plano_ativo(v_uid) then raise exception 'plano_clinica_inativo'; end if;
  v_papel := (case when p_papel in ('profissional', 'recepcao') then p_papel else 'profissional' end)::public.clinica_papel;
  if v_papel = 'profissional'
     and public.clinica_vagas_ocupadas(v_cli.id) + public.clinica_vagas_reservadas(v_cli.id) >= v_cli.limite_profissionais then
    raise exception 'limite_atingido: a clínica contratou % vaga(s) de profissional e todas estão em uso', v_cli.limite_profissionais;
  end if;
  insert into public.clinica_convites (clinica_id, email, papel)
    values (v_cli.id, lower(btrim(p_email)), v_papel)
    returning token into v_token;
  return v_token;
end; $$;

create or replace function public.aceitar_convite_clinica(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_conv public.clinica_convites%rowtype; v_cli public.clinicas%rowtype; v_perfil public.perfil_profissional;
begin
  if v_uid is null then raise exception 'nao_autenticado'; end if;
  select * into v_conv from public.clinica_convites where token = p_token;
  if v_conv.id is null then raise exception 'convite_invalido'; end if;
  if v_conv.status <> 'pendente' or v_conv.expira_em <= now() then raise exception 'convite_expirado'; end if;
  select * into v_cli from public.clinicas where id = v_conv.clinica_id;
  if v_cli.id is null or not v_cli.ativa then raise exception 'clinica_indisponivel'; end if;

  if exists (select 1 from public.clinica_membros where clinica_id = v_cli.id and user_id = v_uid and status = 'ativo') then
    update public.clinica_convites set status = 'aceito', updated_at = now() where id = v_conv.id;
    return jsonb_build_object('clinica_id', v_cli.id, 'nome', v_cli.nome, 'ja_membro', true);
  end if;

  if exists (select 1 from public.clinica_membros where user_id = v_uid and status = 'ativo' and clinica_id <> v_cli.id) then
    raise exception 'ja_em_outra_clinica';
  end if;
  if not public.clinica_plano_ativo(v_cli.dono_user_id) then raise exception 'plano_clinica_inativo'; end if;
  if v_conv.papel = 'profissional' and public.clinica_vagas_ocupadas(v_cli.id) >= v_cli.limite_profissionais then
    raise exception 'limite_atingido';
  end if;

  select perfil_profissional into v_perfil from public.profiles where user_id = v_uid;
  insert into public.clinica_membros (clinica_id, user_id, papel, status, perfil_profissional, aceito_em)
    values (v_cli.id, v_uid, v_conv.papel, 'ativo', v_perfil, now())
    on conflict (clinica_id, user_id)
    do update set status = 'ativo', papel = excluded.papel, perfil_profissional = excluded.perfil_profissional, aceito_em = now(), updated_at = now();
  update public.clinica_convites set status = 'aceito', updated_at = now() where id = v_conv.id;
  return jsonb_build_object('clinica_id', v_cli.id, 'nome', v_cli.nome, 'ja_membro', false);
end; $$;

-- Mesma resposta de antes, com o retrato das vagas: contratadas (limite), em uso, reservadas por convite e se o plano
-- está em dia. Plano e reservadas só aparecem para o administrador.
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
      'vagas_em_uso', public.clinica_vagas_ocupadas(v_cli.id),
      'vagas_reservadas', case when v_dono then public.clinica_vagas_reservadas(v_cli.id) else 0 end,
      'plano_ativo', case when v_dono then public.clinica_plano_ativo(v_uid) else null end),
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

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 4) Administrador do sistema: ver as clínicas e definir as vagas contratadas
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create or replace function public.admin_clinicas()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.eh_super_admin() then
    raise exception 'so_o_administrador_do_sistema' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', c.id, 'nome', c.nome, 'ativa', c.ativa, 'criada_em', c.created_at,
      'vagas', c.limite_profissionais,
      'em_uso', public.clinica_vagas_ocupadas(c.id),
      'reservadas', public.clinica_vagas_reservadas(c.id),
      'plano_ativo', public.clinica_plano_ativo(c.dono_user_id),
      'dono_nome', nullif(btrim(coalesce(p.nome, '') || ' ' || coalesce(p.sobrenome, '')), ''),
      'dono_email', u.email
    ) order by c.created_at)
    from public.clinicas c
    left join public.profiles p on p.user_id = c.dono_user_id
    left join auth.users u on u.id = c.dono_user_id), '[]'::jsonb);
end; $$;

create or replace function public.admin_definir_vagas_clinica(p_clinica_id uuid, p_vagas int)
returns int language plpgsql security definer set search_path = public as $$
begin
  if not public.eh_super_admin() then
    raise exception 'so_o_administrador_do_sistema' using errcode = '42501';
  end if;
  if p_vagas is null or p_vagas < 1 or p_vagas > 500 then raise exception 'vagas_invalidas'; end if;
  if not exists (select 1 from public.clinicas where id = p_clinica_id) then raise exception 'clinica_invalida'; end if;
  if p_vagas < public.clinica_vagas_ocupadas(p_clinica_id) then raise exception 'vagas_menor_que_em_uso'; end if;
  update public.clinicas set limite_profissionais = p_vagas where id = p_clinica_id;
  return p_vagas;
end; $$;

revoke all on function public.admin_clinicas() from public, anon;
revoke all on function public.admin_definir_vagas_clinica(uuid, int) from public, anon;
grant execute on function public.admin_clinicas() to authenticated;
grant execute on function public.admin_definir_vagas_clinica(uuid, int) to authenticated;
