-- Equipe da clínica 1/3: o combinado de pagamento de cada profissional (pedido do Rafael, 28/12/2026:
-- "quero poder escolher para cada profissional se será porcentagem, aluguel ou troca (por indicações de clientes)").
--
-- É só o CONTROLE do administrador. O My Health ID não cobra nem paga ninguém: guarda o que foi combinado e mostra os números
-- do combinado ao lado dos números do trabalho (ficha da pessoa, em "Equipe da clínica").
--   * porcentagem: quanto fica com o PROFISSIONAL (0 a 100%); o resto fica com a clínica.
--   * aluguel:     valor fixo por mês que o profissional paga à clínica.
--   * troca:       sem dinheiro; o profissional atende em troca de trazer clientes. Meta mensal opcional de indicações.
--   * sem combinado: não há linha.
-- Fica numa tabela à parte (não em clinica_membros): a política "Membros leem equipe" deixa um colega ler a linha do outro, e este
-- dado é só do administrador. A tabela não tem política nem permissão direta: só as funções abaixo mexem nela.
-- A coluna clinica_membros.comissao_percentual nunca foi usada pelo app e fica como está; este combinado a substitui.
--
-- Reverter: drop trigger trg_combinado_some_com_a_saida on public.clinica_membros;
--           drop function public.clinica_definir_combinado(uuid, text, numeric, numeric, integer, text);
--           drop function public._combinado_json(uuid, uuid); drop function public._combinado_some_com_a_saida();
--           drop table public.clinica_combinados;

create table if not exists public.clinica_combinados (
  clinica_id uuid not null references public.clinicas (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  modelo text not null check (modelo in ('porcentagem', 'aluguel', 'troca')),
  percentual_profissional numeric(5, 2),
  aluguel_mensal numeric(12, 2),
  meta_indicacoes integer,
  observacao text,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users (id) on delete set null,
  primary key (clinica_id, user_id),
  constraint clinica_combinados_campos check (
    (modelo = 'porcentagem' and percentual_profissional between 0 and 100 and aluguel_mensal is null and meta_indicacoes is null)
    or (modelo = 'aluguel' and aluguel_mensal > 0 and percentual_profissional is null and meta_indicacoes is null)
    or (modelo = 'troca' and percentual_profissional is null and aluguel_mensal is null and (meta_indicacoes is null or meta_indicacoes between 1 and 1000))
  ),
  constraint clinica_combinados_observacao check (observacao is null or char_length(observacao) between 1 and 300)
);
alter table public.clinica_combinados enable row level security;
-- Sem políticas: ninguém lê ou grava pela API; só as funções desta e da próxima migração.
revoke all on public.clinica_combinados from anon, authenticated;

-- O combinado de uma pessoa no formato que as telas leem (nulo quando não há combinado). Uso interno.
create or replace function public._combinado_json(p_clinica uuid, p_user uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
           'modelo', c.modelo,
           'percentual_profissional', c.percentual_profissional,
           'aluguel_mensal', c.aluguel_mensal,
           'meta_indicacoes', c.meta_indicacoes,
           'observacao', c.observacao,
           'atualizado_em', c.atualizado_em)
    from public.clinica_combinados c
   where c.clinica_id = p_clinica and c.user_id = p_user
$$;
revoke all on function public._combinado_json(uuid, uuid) from public, anon, authenticated;

-- Quem sai da clínica (ou deixa de ser profissional) leva o combinado junto: o dado de uma pessoa que não está mais na equipe não fica guardado.
create or replace function public._combinado_some_com_a_saida()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from public.clinica_combinados where clinica_id = old.clinica_id and user_id = old.user_id;
    return old;
  end if;
  if new.status is distinct from 'ativo' or new.papel is distinct from 'profissional' then
    delete from public.clinica_combinados where clinica_id = new.clinica_id and user_id = new.user_id;
  end if;
  return new;
end; $$;
revoke all on function public._combinado_some_com_a_saida() from public, anon, authenticated;

drop trigger if exists trg_combinado_some_com_a_saida on public.clinica_membros;
create trigger trg_combinado_some_com_a_saida
  after update of status, papel or delete on public.clinica_membros
  for each row execute function public._combinado_some_com_a_saida();

-- Define (ou troca, ou tira) o combinado de um profissional da clínica. Só o administrador.
--   p_modelo: 'porcentagem' | 'aluguel' | 'troca' | 'nenhum' (tira o combinado).
--   porcentagem exige p_percentual (quanto fica com o profissional); aluguel exige p_aluguel (por mês); troca aceita p_meta (indicações por mês).
-- Devolve o combinado gravado, ou nulo quando foi tirado.
create or replace function public.clinica_definir_combinado(
  p_user uuid, p_modelo text, p_percentual numeric default null, p_aluguel numeric default null,
  p_meta integer default null, p_observacao text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_clinica uuid := public.clinica_que_administro();
  v_modelo text := lower(btrim(coalesce(p_modelo, '')));
  v_obs text := nullif(btrim(coalesce(p_observacao, '')), '');
begin
  if auth.uid() is null or v_clinica is null then raise exception 'so_o_administrador' using errcode = '42501'; end if;
  if p_user is null or not exists (
    select 1 from public.clinica_membros m
     where m.clinica_id = v_clinica and m.user_id = p_user and m.status = 'ativo' and m.papel = 'profissional'
  ) then
    raise exception 'pessoa_invalida' using errcode = '22023';
  end if;
  if v_modelo not in ('nenhum', 'porcentagem', 'aluguel', 'troca') then raise exception 'modelo_invalido' using errcode = '22023'; end if;
  if v_obs is not null and char_length(v_obs) > 300 then raise exception 'observacao_longa' using errcode = '22023'; end if;

  if v_modelo = 'nenhum' then
    delete from public.clinica_combinados where clinica_id = v_clinica and user_id = p_user;
    return null;
  end if;
  if v_modelo = 'porcentagem' and (p_percentual is null or p_percentual < 0 or p_percentual > 100) then
    raise exception 'percentual_invalido' using errcode = '22023';
  end if;
  if v_modelo = 'aluguel' and (p_aluguel is null or p_aluguel <= 0 or p_aluguel > 1000000) then
    raise exception 'aluguel_invalido' using errcode = '22023';
  end if;
  if v_modelo = 'troca' and p_meta is not null and (p_meta < 1 or p_meta > 1000) then
    raise exception 'meta_invalida' using errcode = '22023';
  end if;

  insert into public.clinica_combinados (clinica_id, user_id, modelo, percentual_profissional, aluguel_mensal, meta_indicacoes, observacao, atualizado_por)
  values (v_clinica, p_user, v_modelo,
          case when v_modelo = 'porcentagem' then round(p_percentual, 2) end,
          case when v_modelo = 'aluguel' then round(p_aluguel, 2) end,
          case when v_modelo = 'troca' then p_meta end,
          v_obs, auth.uid())
  on conflict (clinica_id, user_id) do update
     set modelo = excluded.modelo,
         percentual_profissional = excluded.percentual_profissional,
         aluguel_mensal = excluded.aluguel_mensal,
         meta_indicacoes = excluded.meta_indicacoes,
         observacao = excluded.observacao,
         atualizado_por = excluded.atualizado_por,
         atualizado_em = now();
  return public._combinado_json(v_clinica, p_user);
end; $$;
revoke all on function public.clinica_definir_combinado(uuid, text, numeric, numeric, integer, text) from public, anon;
grant execute on function public.clinica_definir_combinado(uuid, text, numeric, numeric, integer, text) to authenticated;
