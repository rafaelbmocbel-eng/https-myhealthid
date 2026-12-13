-- Fase 2 das vendas da clínica (pedido do Rafael):
--  * pacotes vendidos pela Recepção: o pacote e a venda nascem juntos, numa transação só (pacote sem venda não existe);
--  * cobrança por Pix e link de cartão DA CLÍNICA (cadastrados pelo administrador), enviada ao cliente pelo WhatsApp;
--  * a agenda da clínica mostra se a confirmação automática foi enviada e se o cliente confirmou.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) Dados de cobrança da clínica (só o administrador grava; a equipe que vende lê)
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.clinicas add column if not exists pix_chave text;
alter table public.clinicas add column if not exists pix_tipo text;
alter table public.clinicas add column if not exists pix_nome text;
alter table public.clinicas add column if not exists link_cartao text;

create or replace function public.clinica_dados_cobranca()
returns table (pix_chave text, pix_tipo text, pix_nome text, link_cartao text)
language plpgsql stable security definer set search_path = public as $$
declare v_clinica uuid := coalesce(public.clinica_que_agendo(),
  (select m.clinica_id from public.clinica_membros m where m.user_id = auth.uid() and m.status = 'ativo' limit 1));
begin
  if auth.uid() is null or v_clinica is null then raise exception 'sem_clinica' using errcode = '42501'; end if;
  return query select c.pix_chave, c.pix_tipo, c.pix_nome, c.link_cartao from public.clinicas c where c.id = v_clinica;
end; $$;
revoke all on function public.clinica_dados_cobranca() from public, anon;
grant execute on function public.clinica_dados_cobranca() to authenticated;

create or replace function public.clinica_salvar_cobranca(p_pix_chave text, p_pix_tipo text, p_pix_nome text, p_link_cartao text)
returns void
language plpgsql security definer set search_path = public as $$
declare v_clinica uuid := public.clinica_que_administro();
begin
  if auth.uid() is null or v_clinica is null then raise exception 'so_o_administrador' using errcode = '42501'; end if;
  if nullif(btrim(p_link_cartao), '') is not null and p_link_cartao !~* '^https://' then
    raise exception 'link_invalido' using errcode = '22023';
  end if;
  update public.clinicas
     set pix_chave = nullif(btrim(p_pix_chave), ''), pix_tipo = nullif(btrim(p_pix_tipo), ''),
         pix_nome = nullif(btrim(p_pix_nome), ''), link_cartao = nullif(btrim(p_link_cartao), ''),
         updated_at = now()
   where id = v_clinica;
end; $$;
revoke all on function public.clinica_salvar_cobranca(text, text, text, text) from public, anon;
grant execute on function public.clinica_salvar_cobranca(text, text, text, text) to authenticated;

alter table public.vendas add column if not exists cobranca_enviada_em timestamptz;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) Pacote vendido pela Recepção (ou pelo administrador) — pacote + venda juntos
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.vendas add column if not exists pacote_id uuid references public.pacotes_sessoes (id) on delete set null;
create index if not exists ix_vendas_pacote on public.vendas (pacote_id) where pacote_id is not null;

create or replace function public.clinica_vender_pacote(
  p_terapeuta uuid, p_paciente uuid, p_nome text, p_sessoes int, p_valor numeric, p_forma text, p_pago boolean
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_clinica uuid := public.clinica_que_agendo();
  v_pacote uuid;
  v_venda record;
  v_cliente text;
begin
  if auth.uid() is null or v_clinica is null then raise exception 'so_administrador_ou_recepcao' using errcode = '42501'; end if;
  if not public.atende_na_clinica(p_terapeuta, v_clinica) or not public.cliente_da_clinica(p_paciente, v_clinica) then
    raise exception 'so_administrador_ou_recepcao' using errcode = '42501';
  end if;
  if p_sessoes is null or p_sessoes < 1 or p_sessoes > 200 then raise exception 'sessoes_invalidas' using errcode = '22023'; end if;
  if p_valor is null or p_valor <= 0 then raise exception 'valor_invalido' using errcode = '22023'; end if;
  if p_forma not in ('pix', 'cartao', 'dinheiro', 'transferencia', 'boleto', 'link') then raise exception 'forma_invalida' using errcode = '22023'; end if;

  select nullif(btrim(coalesce(nome, '') || ' ' || coalesce(sobrenome, '')), '') into v_cliente from public.pacientes where id = p_paciente;

  insert into public.pacotes_sessoes (paciente_id, terapeuta_id, nome, total_sessoes, valor_total, status)
    values (p_paciente, p_terapeuta, coalesce(nullif(btrim(p_nome), ''), 'Pacote'), p_sessoes, p_valor, 'ativo')
    returning id into v_pacote;

  insert into public.vendas (terapeuta_id, paciente_id, cliente_nome, servico, quantidade, valor_unitario, valor_total,
                             forma_pagamento, status, pacote_id)
    values (p_terapeuta, p_paciente, v_cliente,
            coalesce(nullif(btrim(p_nome), ''), 'Pacote') || ' (' || p_sessoes || ' sessões)', 1, p_valor, p_valor,
            p_forma, case when p_pago then 'confirmado' else 'pendente' end, v_pacote)
    returning id, numero into v_venda;

  return jsonb_build_object('pacote_id', v_pacote, 'venda_id', v_venda.id, 'numero', v_venda.numero);
end; $$;
revoke all on function public.clinica_vender_pacote(uuid, uuid, text, int, numeric, text, boolean) from public, anon;
grant execute on function public.clinica_vender_pacote(uuid, uuid, text, int, numeric, text, boolean) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) Agenda da clínica com o estado da confirmação
-- ─────────────────────────────────────────────────────────────────────────────
drop function if exists public.clinica_agenda(timestamptz, timestamptz);
create function public.clinica_agenda(p_inicio timestamptz, p_fim timestamptz)
returns table (
  id uuid, terapeuta_id uuid, profissional_nome text, paciente_id uuid, cliente_nome text, cliente_telefone text,
  titulo text, data_inicio timestamptz, data_fim timestamptz, status text, tipo_atendimento text, observacoes text,
  local_id uuid, venda_total numeric, venda_pendente boolean, tem_pacote boolean,
  confirmacao_enviada_em timestamptz, confirmado_pelo_paciente_em timestamptz
)
language plpgsql stable security definer set search_path = public as $$
declare v_clinica uuid := public.clinica_que_agendo();
begin
  if auth.uid() is null or v_clinica is null then raise exception 'so_administrador_ou_recepcao' using errcode = '42501'; end if;
  if p_fim <= p_inicio or p_fim - p_inicio > interval '62 days' then raise exception 'periodo_invalido' using errcode = '22023'; end if;
  return query
    select a.id, a.terapeuta_id,
           nullif(btrim(coalesce(pr.nome, '') || ' ' || coalesce(pr.sobrenome, '')), ''),
           a.paciente_id,
           nullif(btrim(coalesce(p.nome, '') || ' ' || coalesce(p.sobrenome, '')), ''),
           p.telefone,
           a.titulo, a.data_inicio, a.data_fim, a.status, a.tipo_atendimento, a.observacoes, a.local_id,
           v.total, v.pendente,
           exists (select 1 from public.pacotes_sessoes ps
                    where ps.paciente_id = a.paciente_id and ps.terapeuta_id = a.terapeuta_id and ps.status = 'ativo'),
           a.confirmacao_enviada_em, a.confirmado_pelo_paciente_em
      from public.agendamentos a
      left join public.pacientes p on p.id = a.paciente_id
      left join public.profiles pr on pr.user_id = a.terapeuta_id
      left join lateral (
        select sum(vv.valor_total) as total, bool_or(vv.status = 'pendente') as pendente
          from public.vendas vv
         where vv.agendamento_id = a.id and vv.status <> 'cancelado'
      ) v on true
     where a.clinica_id = v_clinica
       and a.data_inicio < p_fim and a.data_fim > p_inicio
     order by a.data_inicio, a.id;
end; $$;
revoke all on function public.clinica_agenda(timestamptz, timestamptz) from public, anon;
grant execute on function public.clinica_agenda(timestamptz, timestamptz) to authenticated;
