-- Painel do dono em endereço próprio (admin.myhealthid.com.br), com duas etapas.
--
--   1) A lista de donos do app sai do código e vira uma tabela fechada (donos_do_app).
--      eh_super_admin() continua dizendo "esta conta é do dono" (o dono também usa o app dos profissionais).
--   2) eh_dono_do_painel() é mais estrita: além de ser o dono, a sessão precisa ter passado pelo código do
--      celular (aal2) nos últimos 30 minutos. Só as funções do painel e os dados que só ele lê usam esta.
--   3) painel_estado() deixa a tela saber, sem lista de e-mails no navegador, em que ponto a pessoa está.

-- ══ 1) Tabela fechada de donos ══
create table if not exists public.donos_do_app (
  email text primary key check (email = lower(email))
);
alter table public.donos_do_app enable row level security;
revoke all on public.donos_do_app from public, anon, authenticated;

-- A lista atual vem da própria função antiga: este arquivo não repete e-mail nenhum.
insert into public.donos_do_app (email)
select distinct lower(m[1])
from regexp_matches(pg_get_functiondef('public.eh_super_admin()'::regprocedure), '''([^''[:space:]@]+@[^''[:space:]]+)''', 'g') as m
on conflict do nothing;

do $$
begin
  if not exists (select 1 from public.donos_do_app) then
    raise exception 'donos_do_app ficou vazia: a função antiga não trazia o e-mail do dono';
  end if;
end $$;

create or replace function public.eh_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.donos_do_app d
    where d.email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
revoke all on function public.eh_super_admin() from public, anon;
grant execute on function public.eh_super_admin() to authenticated, service_role;

-- ══ 2) Duas etapas: código do celular recente ══
create or replace function public.painel_janela_segundos()
returns integer language sql immutable as $$ select 1800 $$;

-- Quando o código do celular (TOTP) foi digitado nesta sessão, em segundos desde 1970; 0 se nunca.
create or replace function public.painel_ultimo_codigo_em()
returns bigint language sql stable set search_path = public as $$
  select coalesce(max((e ->> 'timestamp')::bigint), 0)
  from jsonb_array_elements(
         case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end
       ) e
  where e ->> 'method' = 'totp' and (e ->> 'timestamp') ~ '^[0-9]{1,12}$';
$$;

create or replace function public.eh_dono_do_painel()
returns boolean language sql stable security definer set search_path = public as $$
  select public.eh_super_admin()
     and coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
     and public.painel_ultimo_codigo_em() >= extract(epoch from now())::bigint - public.painel_janela_segundos();
$$;

create or replace function public.painel_estado()
returns jsonb language sql stable security definer set search_path = public as $$
  select case
    when not public.eh_super_admin() then jsonb_build_object('dono', false)
    else jsonb_build_object(
      'dono', true,
      'codigo_valido', public.eh_dono_do_painel(),
      'segundos_restantes', case when public.eh_dono_do_painel()
        then greatest(0, public.painel_ultimo_codigo_em() + public.painel_janela_segundos() - extract(epoch from now())::bigint)
        else 0 end
    )
  end;
$$;

revoke all on function public.painel_janela_segundos() from public, anon;
revoke all on function public.painel_ultimo_codigo_em() from public, anon;
revoke all on function public.eh_dono_do_painel() from public, anon;
revoke all on function public.painel_estado() from public, anon;
grant execute on function public.painel_janela_segundos() to authenticated, service_role;
grant execute on function public.painel_ultimo_codigo_em() to authenticated, service_role;
grant execute on function public.eh_dono_do_painel() to authenticated, service_role;
grant execute on function public.painel_estado() to authenticated, service_role;

-- ══ 3) As funções do painel passam a exigir as duas etapas ══
-- (só estas 11; as de chancela/verificação continuam com eh_super_admin, porque rodam no app dos profissionais)
do $$
declare
  r record;
  v_def text;
  v_novo text;
  v_feitas integer := 0;
begin
  for r in
    select p.oid, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and p.proname in (
        'admin_clinicas', 'admin_planos_clinica', 'admin_definir_regra_clinica', 'admin_definir_vagas_clinica',
        'admin_pix_config', 'admin_definir_pix', 'admin_pagamentos_plano', 'admin_confirmar_pagamento_plano',
        'admin_recusar_pagamento_plano', 'admin_pagamentos_recebidos', 'admin_vencimentos_plano'
      )
  loop
    v_def := pg_get_functiondef(r.oid);
    v_novo := regexp_replace(v_def, '(public\.)?eh_super_admin\(\)', 'public.eh_dono_do_painel()', 'gi');
    if v_novo = v_def or v_novo ilike '%eh_super_admin%' then
      raise exception 'função % não foi reescrita como esperado', r.proname;
    end if;
    execute v_novo;
    v_feitas := v_feitas + 1;
  end loop;
  if v_feitas <> 11 then
    raise exception 'esperava reescrever 11 funções do painel, reescreveu %', v_feitas;
  end if;
end $$;

-- O dono lê os pedidos e comprovantes de todos só com as duas etapas; cada um continua lendo os seus.
drop policy if exists "Pedidos de plano: cada um le os seus" on public.pedidos_pagamento_plano;
create policy "Pedidos de plano: cada um le os seus" on public.pedidos_pagamento_plano
  for select to authenticated using (user_id = auth.uid() or public.eh_dono_do_painel());

drop policy if exists "Comprovantes: cada um le o seu, administrador le todos" on storage.objects;
create policy "Comprovantes: cada um le o seu, administrador le todos" on storage.objects for select to authenticated
  using (bucket_id = 'comprovantes-assinatura'
         and (split_part(name, '/', 1) = auth.uid()::text or public.eh_dono_do_painel()));

-- ══ 4) Para a tela de verificação de profissionais saber quais contas são do dono sem lista no navegador ══
create or replace function public.ids_das_contas_do_dono()
returns uuid[] language sql stable security definer set search_path = public as $$
  select case
    when public.eh_equipe_cientifica() then
      coalesce(array(select u.id from auth.users u join public.donos_do_app d on lower(u.email) = d.email), '{}'::uuid[])
    else '{}'::uuid[]
  end;
$$;
revoke all on function public.ids_das_contas_do_dono() from public, anon;
grant execute on function public.ids_das_contas_do_dono() to authenticated, service_role;
