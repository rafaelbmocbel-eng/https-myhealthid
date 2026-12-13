-- Plano Clínica: valor fixo da clínica com um número de profissionais incluídos, e vagas extras cobradas à parte.
--
-- Regras:
--  * O plano com o módulo multi_profissional passa a ter profissionais_inclusos (quantos profissionais o valor fixo cobre,
--    por exemplo 15 ou 20) e preco_profissional_extra (valor mensal de cada profissional além disso). Quem define é o
--    administrador do sistema (admin_definir_regra_clinica); enquanto não definir, a clínica nasce com 2 vagas.
--  * A clínica guarda quantas vagas o plano incluía quando ela foi criada (vagas_incluidas). Mudar a regra do plano vale só
--    para clínicas novas: as que já existem mantêm o que contrataram. Vagas extras = limite_profissionais - vagas_incluidas,
--    e quem define o limite continua sendo o administrador do sistema, depois de confirmar o pagamento do extra.
--  * O administrador da clínica enxerga quantas vagas o plano inclui e o valor do profissional extra; o administrador do
--    sistema enxerga isso de todas as clínicas.
-- Tudo aditivo; em produção ainda não existe nenhuma clínica.

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 1) Colunas
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
alter table public.planos
  add column if not exists profissionais_inclusos int,
  add column if not exists preco_profissional_extra numeric;
alter table public.planos drop constraint if exists planos_inclusos_valido;
alter table public.planos add constraint planos_inclusos_valido
  check (profissionais_inclusos is null or profissionais_inclusos between 1 and 500);
alter table public.planos drop constraint if exists planos_extra_valido;
alter table public.planos add constraint planos_extra_valido
  check (preco_profissional_extra is null or (preco_profissional_extra >= 0 and preco_profissional_extra <= 100000));

alter table public.clinicas add column if not exists vagas_incluidas int not null default 2;
alter table public.clinicas drop constraint if exists clinicas_vagas_incluidas_valido;
alter table public.clinicas add constraint clinicas_vagas_incluidas_valido check (vagas_incluidas between 1 and 500);

-- A descrição de fábrica do plano Clínica falava em "preço por profissional"; o modelo agora é valor fixo + extras.
update public.planos
   set descricao = btrim(replace(descricao, ' (preço por profissional, mín. 2)', ''))
 where descricao like '%(preço por profissional, mín. 2)%';

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 2) Quantas vagas o plano inclui e quanto custa o profissional extra (internas)
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- Plano do dono que inclui multi-profissional (mesmo critério de clinica_plano_ativo). Sem assinatura (o administrador do
-- sistema), vale o maior plano de clínica ativo. Sem número definido no plano, 2 vagas.
create or replace function public.clinica_vagas_do_plano(p_user uuid)
returns int language plpgsql stable security definer set search_path = public as $$
declare v_tem boolean; v_n int;
begin
  select exists (select 1 from public.assinaturas a join public.planos pl on pl.id = a.plano_id
                  where a.user_id = p_user and a.status in ('ativa', 'trial') and (a.data_fim is null or a.data_fim > now())
                    and pl.modulos ? 'multi_profissional')
    into v_tem;
  if v_tem then
    select max(pl.profissionais_inclusos) into v_n
      from public.assinaturas a join public.planos pl on pl.id = a.plano_id
     where a.user_id = p_user and a.status in ('ativa', 'trial') and (a.data_fim is null or a.data_fim > now())
       and pl.modulos ? 'multi_profissional';
  else
    select max(pl.profissionais_inclusos) into v_n from public.planos pl where pl.ativo and pl.modulos ? 'multi_profissional';
  end if;
  return coalesce(v_n, 2);
end; $$;

create or replace function public.clinica_preco_vaga_extra(p_user uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select pl.preco_profissional_extra
    from public.assinaturas a join public.planos pl on pl.id = a.plano_id
   where a.user_id = p_user and a.status in ('ativa', 'trial') and (a.data_fim is null or a.data_fim > now())
     and pl.modulos ? 'multi_profissional'
   order by pl.preco_mensal desc limit 1;
$$;

revoke all on function public.clinica_vagas_do_plano(uuid) from public, anon, authenticated;
revoke all on function public.clinica_preco_vaga_extra(uuid) from public, anon, authenticated;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 3) As vagas incluídas também são só do servidor e do administrador do sistema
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
  end if;
  return new;
end; $$;

drop trigger if exists trg_clinicas_protege_vagas on public.clinicas;
create trigger trg_clinicas_protege_vagas before insert or update of limite_profissionais, vagas_incluidas on public.clinicas
  for each row execute function public.clinicas_protege_vagas();

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 4) A clínica nasce com as vagas que o plano inclui
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create or replace function public.criar_minha_clinica(p_nome text)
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
  insert into public.clinicas (dono_user_id, nome, ativa, limite_profissionais, vagas_incluidas)
    values (v_uid, coalesce(nullif(btrim(p_nome), ''), 'Minha Clínica'), true, v_inclusas, v_inclusas)
    returning id into v_id;
  insert into public.clinica_membros (clinica_id, user_id, papel, status, perfil_profissional, aceito_em)
    values (v_id, v_uid, 'dono', 'ativo', v_perfil, now())
    on conflict (clinica_id, user_id) do nothing;
  return v_id;
end; $$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 5) Retrato da clínica com o que o plano inclui e o valor do extra (só o administrador da clínica)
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

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 6) Administrador do sistema: regra do plano e visão de cobrança por clínica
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
      'incluidas', c.vagas_incluidas,
      'extras', greatest(0, c.limite_profissionais - c.vagas_incluidas),
      'em_uso', public.clinica_vagas_ocupadas(c.id),
      'reservadas', public.clinica_vagas_reservadas(c.id),
      'plano_ativo', public.clinica_plano_ativo(c.dono_user_id),
      'plano_nome', pc.nome,
      'plano_preco', pc.preco_mensal,
      'preco_extra', pc.preco_profissional_extra,
      'dono_nome', nullif(btrim(coalesce(p.nome, '') || ' ' || coalesce(p.sobrenome, '')), ''),
      'dono_email', u.email
    ) order by c.created_at)
    from public.clinicas c
    left join public.profiles p on p.user_id = c.dono_user_id
    left join auth.users u on u.id = c.dono_user_id
    left join lateral (
      select pl.nome, pl.preco_mensal, pl.preco_profissional_extra
        from public.assinaturas a join public.planos pl on pl.id = a.plano_id
       where a.user_id = c.dono_user_id and a.status in ('ativa', 'trial') and (a.data_fim is null or a.data_fim > now())
         and pl.modulos ? 'multi_profissional'
       order by pl.preco_mensal desc limit 1) pc on true), '[]'::jsonb);
end; $$;

create or replace function public.admin_planos_clinica()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.eh_super_admin() then
    raise exception 'so_o_administrador_do_sistema' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', pl.id, 'nome', pl.nome, 'preco_mensal', pl.preco_mensal,
      'profissionais_inclusos', pl.profissionais_inclusos,
      'preco_profissional_extra', pl.preco_profissional_extra
    ) order by pl.ordem, pl.nome)
    from public.planos pl where pl.ativo and pl.modulos ? 'multi_profissional'), '[]'::jsonb);
end; $$;

-- Vale para clínicas criadas daqui para frente; as existentes mantêm as vagas que já contrataram.
create or replace function public.admin_definir_regra_clinica(p_plano_id uuid, p_inclusos int, p_extra numeric)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.eh_super_admin() then
    raise exception 'so_o_administrador_do_sistema' using errcode = '42501';
  end if;
  if not exists (select 1 from public.planos where id = p_plano_id and modulos ? 'multi_profissional') then
    raise exception 'plano_invalido';
  end if;
  if p_inclusos is null or p_inclusos < 1 or p_inclusos > 500 then raise exception 'inclusos_invalidos'; end if;
  if p_extra is null or p_extra < 0 or p_extra > 100000 then raise exception 'valor_invalido'; end if;
  update public.planos set profissionais_inclusos = p_inclusos, preco_profissional_extra = p_extra where id = p_plano_id;
end; $$;

revoke all on function public.admin_planos_clinica() from public, anon;
revoke all on function public.admin_definir_regra_clinica(uuid, int, numeric) from public, anon;
grant execute on function public.admin_planos_clinica() to authenticated;
grant execute on function public.admin_definir_regra_clinica(uuid, int, numeric) to authenticated;
