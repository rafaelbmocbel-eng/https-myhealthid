-- Pedido de contato com o mapa do cliente (fase 1, parte 2).
-- O cliente pode mandar, junto do pedido de contato a um profissional da vitrine, um RESUMO do próprio mapa (eixos, resultados dos
-- questionários e metas), só o que ele marcar, com consentimento específico. O resumo mora no próprio pedido (solicitacoes_conexao),
-- que só o cliente e o profissional destinatário leem pela RLS que já existe. Não envia respostas uma a uma nem o histórico clínico.
--
-- Regras que o banco garante (o app só mostra):
--   * o resumo só tem as chaves gerado_em, eixos, resultados e metas, com tamanho limitado;
--   * quem grava o resumo informa a versão do texto de consentimento, que tem de ser a atual (1.0);
--     o instante do consentimento é carimbado aqui, não pelo app;
--   * só o cliente mexe no resumo; o profissional não o altera;
--   * pedido recusado apaga o resumo; o cliente também pode retirar quando quiser (o app grava null);
--   * a versão e a data do consentimento ficam guardadas mesmo depois de o resumo ser retirado (prova do consentimento).
-- A versão do texto está em src/lib/lgpd/consentimentoMapa.ts; src/test/consentimentoMapa.test.ts barra qualquer diferença.

alter table public.solicitacoes_conexao
  add column if not exists mapa_compartilhado jsonb,
  add column if not exists mapa_consentimento_versao text,
  add column if not exists mapa_consentimento_em timestamptz,
  add column if not exists mapa_encerrado_em timestamptz;

create or replace function public.mapa_compartilhado_valido(j jsonb)
returns boolean
language plpgsql
immutable
set search_path = public
as $$
declare
  k text;
begin
  if j is null then
    return true;
  end if;
  if jsonb_typeof(j) <> 'object' or octet_length(j::text) > 8000 then
    return false;
  end if;
  for k in select jsonb_object_keys(j) loop
    if k not in ('gerado_em', 'eixos', 'resultados', 'metas') then
      return false;
    end if;
  end loop;
  if not (j ? 'eixos' or j ? 'resultados' or j ? 'metas') then
    return false;
  end if;
  if j ? 'gerado_em' and jsonb_typeof(j -> 'gerado_em') <> 'string' then
    return false;
  end if;
  if j ? 'eixos' and (jsonb_typeof(j -> 'eixos') <> 'array' or jsonb_array_length(j -> 'eixos') > 3) then
    return false;
  end if;
  if j ? 'resultados' and (jsonb_typeof(j -> 'resultados') <> 'array' or jsonb_array_length(j -> 'resultados') > 12) then
    return false;
  end if;
  if j ? 'metas' and (jsonb_typeof(j -> 'metas') <> 'array' or jsonb_array_length(j -> 'metas') > 10) then
    return false;
  end if;
  return true;
end;
$$;

alter table public.solicitacoes_conexao drop constraint if exists solicitacoes_conexao_mapa_valido;
alter table public.solicitacoes_conexao
  add constraint solicitacoes_conexao_mapa_valido check (public.mapa_compartilhado_valido(mapa_compartilhado));

create or replace function public.solicitacoes_conexao_mapa_guarda()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_versao_atual constant text := '1.0';
begin
  -- Quem responde ao pedido (o profissional) não altera o que o cliente compartilhou.
  if tg_op = 'UPDATE' and v_uid is not null and v_uid is distinct from old.paciente_user_id then
    if new.mapa_compartilhado is distinct from old.mapa_compartilhado
       or new.mapa_consentimento_versao is distinct from old.mapa_consentimento_versao
       or new.mapa_consentimento_em is distinct from old.mapa_consentimento_em
       or new.mapa_encerrado_em is distinct from old.mapa_encerrado_em then
      raise exception 'Só o cliente altera o que compartilhou do próprio mapa' using errcode = '42501';
    end if;
  end if;

  -- Pedido recusado: o resumo não fica com quem recusou.
  if new.status = 'recusada' then
    new.mapa_compartilhado := null;
  end if;

  if new.mapa_compartilhado is null then
    if tg_op = 'INSERT' then
      new.mapa_consentimento_versao := null;
      new.mapa_consentimento_em := null;
      new.mapa_encerrado_em := null;
    else
      new.mapa_consentimento_versao := old.mapa_consentimento_versao;
      new.mapa_consentimento_em := old.mapa_consentimento_em;
      if old.mapa_compartilhado is not null then
        new.mapa_encerrado_em := now();
      else
        new.mapa_encerrado_em := old.mapa_encerrado_em;
      end if;
    end if;
  elsif tg_op = 'INSERT' or new.mapa_compartilhado is distinct from old.mapa_compartilhado then
    if new.mapa_consentimento_versao is distinct from v_versao_atual then
      raise exception 'Versão do consentimento do mapa inválida' using errcode = '23514';
    end if;
    new.mapa_consentimento_em := now();
    new.mapa_encerrado_em := null;
  else
    new.mapa_consentimento_versao := old.mapa_consentimento_versao;
    new.mapa_consentimento_em := old.mapa_consentimento_em;
    new.mapa_encerrado_em := old.mapa_encerrado_em;
  end if;

  return new;
end;
$$;

drop trigger if exists solicitacoes_conexao_mapa_guarda on public.solicitacoes_conexao;
create trigger solicitacoes_conexao_mapa_guarda
  before insert or update on public.solicitacoes_conexao
  for each row execute function public.solicitacoes_conexao_mapa_guarda();
