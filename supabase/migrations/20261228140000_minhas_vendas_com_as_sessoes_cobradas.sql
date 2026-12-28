-- Minhas vendas com as sessões cobradas na hora (pedido do Rafael: "Sim, pode fazer em Minhas vendas", 28/12/2026).
--
-- Por quê: "Como foi a cobrança?" → "Sessão avulsa" grava o valor só na sessão (controle_sessoes) e não cria venda. A Caixa do dia
-- já lê as duas fontes (20261228130000); Minhas vendas só lia vendas, então o profissional via o mês menor do que o real, sem a
-- sessão cobrada no total, no "Por serviço" e na comparação com o mês passado.
--
-- O que muda:
--   * minhas_sessoes_cobradas(p_inicio, p_fim): as sessões pagas do PRÓPRIO profissional no período (pelo dia em que o dinheiro
--     entrou). A regra é a mesma da Caixa (_sessao_no_caixa): sem convênio, sem sessão ainda a receber, sem valor zero. Nada é
--     copiado para vendas; o valor continua num lugar só.
--   * Diz se quem registrou a cobrança foi outra pessoa da equipe (a recepção ou o administrador cobrou pelo profissional), como
--     as vendas já mostram "Registrada pela recepção". Cobrança antiga, sem o registro de quem cobrou, vem como "não".
--   * Nenhuma tabela nova e nenhuma regra de quem pode cobrar muda.
--
-- Reverter: drop function public.minhas_sessoes_cobradas(timestamptz, timestamptz);

create or replace function public.minhas_sessoes_cobradas(p_inicio timestamptz, p_fim timestamptz)
returns table (
  sessao_id uuid, agendamento_id uuid, cliente_nome text,
  valor numeric, forma text, recebido_em timestamptz, data_sessao timestamptz,
  registrada_por_outra_pessoa boolean
)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sem_login' using errcode = '42501'; end if;
  -- Dois meses cabem folgados (62 dias); a folga cobre quem abre o app de um fuso com horário de verão.
  if p_inicio is null or p_fim is null or p_fim <= p_inicio or p_fim - p_inicio > interval '70 days' then
    raise exception 'periodo_invalido' using errcode = '22023';
  end if;
  -- O mês de uma sessão é o mesmo do controle de notas: o dia do recebimento (sem ele, o dia da sessão).
  -- O teto de 1.000 é só proteção: um profissional não atende mais que isso em dois meses.
  return query
    select c.id, c.agendamento_id,
           nullif(btrim(coalesce(p.nome, '') || ' ' || coalesce(p.sobrenome, '')), ''),
           c.valor_cobrado,
           coalesce(nullif(btrim(c.forma_recebimento), ''), nullif(btrim(c.forma_pagamento), ''), 'nao_informada'),
           coalesce(c.data_recebimento, c.data_sessao),
           c.data_sessao,
           coalesce(r.registrado_por <> auth.uid(), false)
      from public.controle_sessoes c
      left join public.pacientes p on p.id = c.paciente_id
      left join public.sessoes_cobranca_registro r on r.sessao_id = c.id
     where c.terapeuta_id = auth.uid()
       and public._sessao_no_caixa(c)
       and coalesce(c.data_recebimento, c.data_sessao) >= p_inicio
       and coalesce(c.data_recebimento, c.data_sessao) < p_fim
     order by coalesce(c.data_recebimento, c.data_sessao) desc, c.id
     limit 1000;
end; $$;
revoke all on function public.minhas_sessoes_cobradas(timestamptz, timestamptz) from public, anon;
grant execute on function public.minhas_sessoes_cobradas(timestamptz, timestamptz) to authenticated;
