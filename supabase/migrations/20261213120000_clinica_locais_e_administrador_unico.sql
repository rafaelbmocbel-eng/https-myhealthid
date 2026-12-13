-- PLANO CLÍNICA, etapa 1: locais de atendimento + administrador único.
-- Só acrescenta (tabelas, uma coluna nula e travas). Nenhum dado existente muda e o modo solo (clinica_id nulo) segue igual.
--
-- 1) Administrador único: quem manda na clínica é clinicas.dono_user_id. Aqui fica garantido que (a) um login é dono de no
--    máximo uma clínica, (b) o dono nunca muda para outro login, (c) o papel 'dono' só existe para o dono de verdade.
-- 2) Locais: cada clínica tem seus locais; o dono cadastra e liga cada profissional aos locais em que atende; o agendamento
--    pode dizer em que local acontece. Quem lê: a equipe da clínica. Quem altera: só o dono.

-- ── 1) Administrador único ───────────────────────────────────────────────────────────────────────────────────────
create unique index if not exists clinicas_um_dono_uma_clinica on public.clinicas (dono_user_id);

create or replace function public.clinicas_dono_nao_muda() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.dono_user_id is distinct from old.dono_user_id then
    raise exception 'dono_nao_muda: o administrador da clínica não pode ser trocado' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists trg_clinicas_dono_nao_muda on public.clinicas;
create trigger trg_clinicas_dono_nao_muda before update of dono_user_id on public.clinicas
  for each row execute function public.clinicas_dono_nao_muda();

create or replace function public.clinica_membros_papel_dono_so_do_dono() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.papel = 'dono' and not exists (
    select 1 from public.clinicas c where c.id = new.clinica_id and c.dono_user_id = new.user_id
  ) then
    raise exception 'papel_dono_so_do_dono: só o administrador da clínica tem o papel dono' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists trg_clinica_membros_papel_dono on public.clinica_membros;
create trigger trg_clinica_membros_papel_dono before insert or update of papel, user_id, clinica_id on public.clinica_membros
  for each row execute function public.clinica_membros_papel_dono_so_do_dono();

-- ── 2) Locais ────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.clinica_locais (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas(id) on delete cascade,
  nome text not null check (length(btrim(nome)) between 1 and 80),
  endereco text check (endereco is null or length(endereco) <= 200),
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists clinica_locais_nome_unico on public.clinica_locais (clinica_id, lower(btrim(nome)));
alter table public.clinica_locais enable row level security;

drop trigger if exists trg_clinica_locais_updated on public.clinica_locais;
create trigger trg_clinica_locais_updated before update on public.clinica_locais
  for each row execute function public.update_updated_at_column();

drop policy if exists "Equipe le os locais" on public.clinica_locais;
create policy "Equipe le os locais" on public.clinica_locais for select to authenticated
  using (public.has_clinica_role(auth.uid(), clinica_id, null) or public.is_clinica_dono(auth.uid(), clinica_id));
drop policy if exists "Dono gerencia os locais" on public.clinica_locais;
create policy "Dono gerencia os locais" on public.clinica_locais for all to authenticated
  using (public.is_clinica_dono(auth.uid(), clinica_id))
  with check (public.is_clinica_dono(auth.uid(), clinica_id));

-- Em que locais cada membro atende (um membro pode atender em vários; um local tem vários membros).
create table if not exists public.clinica_membro_locais (
  membro_id uuid not null references public.clinica_membros(id) on delete cascade,
  local_id uuid not null references public.clinica_locais(id) on delete cascade,
  clinica_id uuid not null references public.clinicas(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (membro_id, local_id)
);
create index if not exists clinica_membro_locais_local on public.clinica_membro_locais (local_id);
create index if not exists clinica_membro_locais_clinica on public.clinica_membro_locais (clinica_id);
alter table public.clinica_membro_locais enable row level security;

drop policy if exists "Equipe le os vinculos de local" on public.clinica_membro_locais;
create policy "Equipe le os vinculos de local" on public.clinica_membro_locais for select to authenticated
  using (public.has_clinica_role(auth.uid(), clinica_id, null) or public.is_clinica_dono(auth.uid(), clinica_id));
drop policy if exists "Dono gerencia os vinculos de local" on public.clinica_membro_locais;
create policy "Dono gerencia os vinculos de local" on public.clinica_membro_locais for all to authenticated
  using (public.is_clinica_dono(auth.uid(), clinica_id))
  with check (public.is_clinica_dono(auth.uid(), clinica_id));

-- O vínculo só vale se o membro e o local são da mesma clínica que o vínculo diz.
create or replace function public.clinica_membro_locais_mesma_clinica() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.clinica_membros m where m.id = new.membro_id and m.clinica_id = new.clinica_id)
     or not exists (select 1 from public.clinica_locais l where l.id = new.local_id and l.clinica_id = new.clinica_id) then
    raise exception 'vinculo_de_outra_clinica: membro e local precisam ser da mesma clínica' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists trg_clinica_membro_locais_mesma_clinica on public.clinica_membro_locais;
create trigger trg_clinica_membro_locais_mesma_clinica before insert or update on public.clinica_membro_locais
  for each row execute function public.clinica_membro_locais_mesma_clinica();

-- ── 3) Agendamento com local ─────────────────────────────────────────────────────────────────────────────────────
alter table public.agendamentos add column if not exists local_id uuid references public.clinica_locais(id) on delete set null;
create index if not exists agendamentos_local on public.agendamentos (local_id) where local_id is not null;

-- O local do agendamento precisa ser de uma clínica da qual o profissional da agenda faz parte (e estar ativo ao escolher).
create or replace function public.agendamentos_valida_local() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_clinica uuid; v_ativo boolean;
begin
  if new.local_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.local_id is not distinct from old.local_id then return new; end if;
  select l.clinica_id, l.ativo into v_clinica, v_ativo from public.clinica_locais l where l.id = new.local_id;
  if v_clinica is null then raise exception 'local_invalido: local inexistente' using errcode = 'P0001'; end if;
  if not (public.is_clinica_dono(new.terapeuta_id, v_clinica) or public.has_clinica_role(new.terapeuta_id, v_clinica, null)) then
    raise exception 'local_invalido: o profissional não faz parte da clínica deste local' using errcode = 'P0001';
  end if;
  if not v_ativo then raise exception 'local_inativo: este local está desativado' using errcode = 'P0001'; end if;
  return new;
end $$;
drop trigger if exists trg_agendamentos_valida_local on public.agendamentos;
create trigger trg_agendamentos_valida_local before insert or update of local_id on public.agendamentos
  for each row execute function public.agendamentos_valida_local();

-- Funções de gatilho não são chamadas por ninguém de fora; tira a execução de quem não precisa.
revoke all on function public.clinicas_dono_nao_muda() from public, anon, authenticated;
revoke all on function public.clinica_membros_papel_dono_so_do_dono() from public, anon, authenticated;
revoke all on function public.clinica_membro_locais_mesma_clinica() from public, anon, authenticated;
revoke all on function public.agendamentos_valida_local() from public, anon, authenticated;
