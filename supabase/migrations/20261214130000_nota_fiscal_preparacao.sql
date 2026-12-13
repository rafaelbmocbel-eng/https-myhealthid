-- Fase 3 (pedido do Rafael): nota fiscal de serviço (NFS-e) emitida pelo app, por um emissor integrado (Focus NFe).
-- Decisões: Simples Nacional; por enquanto todas as notas saem no CNPJ do Rafael (a clínica usa o cadastro fiscal do
-- administrador). A chave do emissor nunca volta para o navegador: só as funções do servidor a leem.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) Cadastro fiscal de quem emite (um por conta; a clínica usa o do administrador)
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.nota_fiscal_config (
  owner_user_id uuid primary key references auth.users (id) on delete cascade,
  cnpj text,
  razao_social text,
  inscricao_municipal text,
  codigo_municipio text not null default '1501402', -- Belém (PA), código IBGE
  regime text not null default 'simples_nacional' check (regime in ('simples_nacional', 'mei', 'lucro_presumido', 'outro')),
  ambiente text not null default 'homologacao' check (ambiente in ('homologacao', 'producao')),
  ativo boolean not null default false,
  -- Código de serviço por área: { "fisioterapeuta": { "codigo": "040801", "descricao": "Fisioterapia" }, "padrao": {...} }
  servicos jsonb not null default '{}'::jsonb,
  emissor text not null default 'focus_nfe',
  emissor_token text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.nota_fiscal_config enable row level security;
-- Sem políticas: ninguém lê ou grava pela API; só as funções abaixo e o servidor (chave de serviço).
revoke all on public.nota_fiscal_config from anon, authenticated;

-- Conta cujo CNPJ emite a nota de uma venda: o administrador da clínica (venda da clínica) ou o próprio profissional.
create or replace function public.emissor_da_venda(p_terapeuta uuid, p_clinica uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select coalesce((select c.dono_user_id from public.clinicas c where c.id = p_clinica), p_terapeuta)
$$;
revoke all on function public.emissor_da_venda(uuid, uuid) from public, anon, authenticated;

-- Quem cuida do cadastro fiscal: o administrador da clínica ou quem atende sozinho (nunca membro ou Recepção).
create or replace function public.dono_do_cadastro_fiscal()
returns uuid language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from public.clinica_membros m where m.user_id = auth.uid() and m.status = 'ativo' and m.papel <> 'dono')
      then null
    else auth.uid()
  end
$$;
revoke all on function public.dono_do_cadastro_fiscal() from public, anon;
grant execute on function public.dono_do_cadastro_fiscal() to authenticated;

create or replace function public.nota_fiscal_config_ler()
returns table (cnpj text, razao_social text, inscricao_municipal text, codigo_municipio text, regime text, ambiente text,
               ativo boolean, servicos jsonb, emissor text, tem_token boolean)
language plpgsql stable security definer set search_path = public as $$
declare v_dono uuid := public.dono_do_cadastro_fiscal();
begin
  if v_dono is null then raise exception 'so_o_administrador' using errcode = '42501'; end if;
  return query
    select c.cnpj, c.razao_social, c.inscricao_municipal, c.codigo_municipio, c.regime, c.ambiente, c.ativo, c.servicos,
           c.emissor, c.emissor_token is not null
      from public.nota_fiscal_config c where c.owner_user_id = v_dono;
end; $$;
revoke all on function public.nota_fiscal_config_ler() from public, anon;
grant execute on function public.nota_fiscal_config_ler() to authenticated;

create or replace function public.nota_fiscal_config_salvar(
  p_cnpj text, p_razao_social text, p_inscricao_municipal text, p_regime text, p_ambiente text, p_ativo boolean, p_servicos jsonb
) returns void
language plpgsql security definer set search_path = public as $$
declare v_dono uuid := public.dono_do_cadastro_fiscal(); v_cnpj text := regexp_replace(coalesce(p_cnpj, ''), '\D', '', 'g');
begin
  if v_dono is null then raise exception 'so_o_administrador' using errcode = '42501'; end if;
  if v_cnpj <> '' and length(v_cnpj) <> 14 then raise exception 'cnpj_invalido' using errcode = '22023'; end if;
  if p_ativo and (v_cnpj = '' or nullif(btrim(p_inscricao_municipal), '') is null) then
    raise exception 'cadastro_fiscal_incompleto' using errcode = '22023';
  end if;
  insert into public.nota_fiscal_config as c (owner_user_id, cnpj, razao_social, inscricao_municipal, regime, ambiente, ativo, servicos)
    values (v_dono, nullif(v_cnpj, ''), nullif(btrim(p_razao_social), ''), nullif(btrim(p_inscricao_municipal), ''),
            coalesce(p_regime, 'simples_nacional'), coalesce(p_ambiente, 'homologacao'), coalesce(p_ativo, false),
            coalesce(p_servicos, '{}'::jsonb))
  on conflict (owner_user_id) do update set
    cnpj = excluded.cnpj, razao_social = excluded.razao_social, inscricao_municipal = excluded.inscricao_municipal,
    regime = excluded.regime, ambiente = excluded.ambiente, ativo = excluded.ativo, servicos = excluded.servicos,
    updated_at = now();
end; $$;
revoke all on function public.nota_fiscal_config_salvar(text, text, text, text, text, boolean, jsonb) from public, anon;
grant execute on function public.nota_fiscal_config_salvar(text, text, text, text, text, boolean, jsonb) to authenticated;

-- A chave do emissor só entra; nunca sai por aqui.
create or replace function public.nota_fiscal_config_salvar_token(p_token text)
returns void
language plpgsql security definer set search_path = public as $$
declare v_dono uuid := public.dono_do_cadastro_fiscal();
begin
  if v_dono is null then raise exception 'so_o_administrador' using errcode = '42501'; end if;
  insert into public.nota_fiscal_config as c (owner_user_id, emissor_token)
    values (v_dono, nullif(btrim(p_token), ''))
  on conflict (owner_user_id) do update set emissor_token = excluded.emissor_token, updated_at = now();
end; $$;
revoke all on function public.nota_fiscal_config_salvar_token(text) from public, anon;
grant execute on function public.nota_fiscal_config_salvar_token(text) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) Notas emitidas (gravadas só pelo servidor; leitura por quem lê a venda)
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.notas_fiscais (
  id uuid primary key default gen_random_uuid(),
  venda_id uuid not null references public.vendas (id) on delete restrict,
  emissor_user_id uuid not null references auth.users (id),
  ref text not null unique,
  ambiente text not null,
  status text not null default 'processando'
    check (status in ('processando', 'autorizada', 'erro', 'cancelada', 'cancelamento_pendente')),
  numero text,
  codigo_verificacao text,
  url_pdf text,
  url_xml text,
  mensagem text,
  valor numeric not null,
  tomador_nome text,
  tomador_documento text,
  tomador_email text,
  pedido_por uuid references auth.users (id),
  cancelada_por uuid references auth.users (id),
  justificativa_cancelamento text,
  resposta jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ix_notas_fiscais_venda on public.notas_fiscais (venda_id);
-- Uma nota viva por venda (a que deu erro ou foi cancelada não conta).
create unique index if not exists ux_notas_fiscais_venda_viva on public.notas_fiscais (venda_id)
  where status in ('processando', 'autorizada', 'cancelamento_pendente');

alter table public.notas_fiscais enable row level security;
revoke insert, update, delete on public.notas_fiscais from anon, authenticated;
drop policy if exists "Le a nota de quem le a venda" on public.notas_fiscais;
create policy "Le a nota de quem le a venda" on public.notas_fiscais for select to authenticated
  using (emissor_user_id = auth.uid() or exists (select 1 from public.vendas v where v.id = notas_fiscais.venda_id));
