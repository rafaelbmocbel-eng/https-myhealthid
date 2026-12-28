import { diaDaSessaoSeForOutro, rotuloDaForma } from '@/lib/clinica/caixaDoDia';
import type { VendaDoMes } from '@/lib/vendas/resumoDoMes';

/** Sessão avulsa já paga, como a função minhas_sessoes_cobradas devolve. */
export interface SessaoCobrada {
  sessao_id: string;
  agendamento_id: string | null;
  cliente_nome: string | null;
  valor: number | string;
  forma: string;
  recebido_em: string;
  data_sessao: string | null;
  registrada_por_outra_pessoa: boolean;
}

export const NOME_DA_SESSAO_AVULSA = 'Sessão avulsa';

/**
 * Uma linha do mês: venda de verdade ou sessão avulsa já paga. As duas têm o mesmo formato de venda,
 * então as contas do mês (recebido, ticket médio, por serviço, comparação) servem para as duas.
 */
export type LinhaDoMes =
  | (VendaDoMes & { origem: 'venda' })
  | (VendaDoMes & { origem: 'sessao'; sessaoDe: string | null; porOutraPessoa: boolean });

export type LinhaDeSessao = Extract<LinhaDoMes, { origem: 'sessao' }>;

export function vendaComoLinha(venda: VendaDoMes): LinhaDoMes {
  return { ...venda, origem: 'venda' };
}

/** A sessão paga na hora já nasce paga: entra como venda "confirmada", sem número e sem clínica (o dinheiro é do profissional). */
export function sessaoComoLinha(sessao: SessaoCobrada): LinhaDoMes {
  return {
    id: sessao.sessao_id,
    numero: null,
    servico: NOME_DA_SESSAO_AVULSA,
    cliente_nome: sessao.cliente_nome,
    valor_total: sessao.valor,
    forma_pagamento: sessao.forma,
    status: 'confirmado',
    data_venda: sessao.recebido_em,
    clinica_id: null,
    registrado_por: null,
    origem: 'sessao',
    sessaoDe: diaDaSessaoSeForOutro({ data_sessao: sessao.data_sessao, recebido_em: sessao.recebido_em }),
    porOutraPessoa: sessao.registrada_por_outra_pessoa === true,
  };
}

function instante(iso: string): number {
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : t;
}

/**
 * Vendas e sessões pagas numa lista só, da mais nova para a mais antiga. No empate, a ordem de entrada
 * continua (vendas antes das sessões, cada grupo como o servidor mandou).
 */
export function juntarVendasESessoes(vendas: VendaDoMes[], sessoes: SessaoCobrada[]): LinhaDoMes[] {
  const linhas = [...vendas.map(vendaComoLinha), ...sessoes.map(sessaoComoLinha)];
  return linhas.sort((a, b) => instante(b.data_venda) - instante(a.data_venda));
}

export function ehSessao(linha: LinhaDoMes): linha is LinhaDeSessao {
  return linha.origem === 'sessao';
}

/** "Maria · Pix · 12/12" (e "· sessão de 10/12" quando o dinheiro entrou num dia diferente da sessão). O dia vem pronto da tela, no mesmo formato das vendas. */
export function detalhesDaSessao(linha: LinhaDeSessao, dia: string): string {
  return [linha.cliente_nome, rotuloDaForma(linha.forma_pagamento), dia, linha.sessaoDe ? `sessão de ${linha.sessaoDe}` : null]
    .filter(Boolean)
    .join(' · ');
}
