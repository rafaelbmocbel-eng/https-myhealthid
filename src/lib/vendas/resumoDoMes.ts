import { addMonths, startOfMonth } from 'date-fns';

export interface VendaDoMes {
  id: string;
  numero: number | null;
  servico: string;
  cliente_nome: string | null;
  valor_total: number | string;
  forma_pagamento: string;
  status: string;
  data_venda: string;
  clinica_id: string | null;
  registrado_por: string | null;
}

export interface ResumoDoMes {
  recebido: number;
  aReceber: number;
  quantidade: number;
  ticketMedio: number;
  porServico: Array<{ servico: string; total: number; quantidade: number }>;
}

export function intervaloDoMes(ref: Date): { inicio: Date; fim: Date } {
  const inicio = startOfMonth(ref);
  return { inicio, fim: addMonths(inicio, 1) };
}

/** Cancelada e recusada não contam como venda. */
export function contaComoVenda(status: string): boolean {
  return status === 'confirmado' || status === 'pendente';
}

export function resumirVendas(vendas: VendaDoMes[]): ResumoDoMes {
  let recebido = 0;
  let aReceber = 0;
  let quantidade = 0;
  const servicos = new Map<string, { total: number; quantidade: number }>();
  for (const v of vendas) {
    if (!contaComoVenda(v.status)) continue;
    const valor = Number(v.valor_total) || 0;
    quantidade += 1;
    if (v.status === 'confirmado') recebido += valor;
    else aReceber += valor;
    const nome = v.servico?.trim() || 'Sem nome';
    const atual = servicos.get(nome) ?? { total: 0, quantidade: 0 };
    servicos.set(nome, { total: atual.total + valor, quantidade: atual.quantidade + 1 });
  }
  const total = recebido + aReceber;
  return {
    recebido,
    aReceber,
    quantidade,
    ticketMedio: quantidade ? total / quantidade : 0,
    porServico: [...servicos.entries()]
      .map(([servico, s]) => ({ servico, ...s }))
      .sort((a, b) => b.total - a.total),
  };
}

/** Variação percentual; nulo quando não há base para comparar. */
export function variacao(atual: number, anterior: number): number | null {
  if (anterior <= 0) return null;
  return Math.round(((atual - anterior) / anterior) * 100);
}
