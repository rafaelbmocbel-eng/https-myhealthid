import { FORMAS_PAGAMENTO } from '@/lib/clinica/agendaClinica';
import { primeiroNome } from '@/lib/cobranca';
import { precisaDeNota } from '@/lib/notasFiscais/regras';

/** Venda da clínica como a lista do caixa lê da tabela vendas. */
export interface VendaDoCaixa {
  id: string;
  numero: number | null;
  cliente_nome: string | null;
  servico: string;
  valor_total: number;
  forma_pagamento: string;
  status: string;
  created_at: string;
  data_venda: string;
  motivo_cancelamento: string | null;
}

/** Sessão cobrada na hora (sessão avulsa paga), como a função caixa_sessoes_do_dia devolve. */
export interface SessaoDoCaixa {
  sessao_id: string;
  agendamento_id: string | null;
  paciente_id: string | null;
  cliente_nome: string | null;
  terapeuta_id: string;
  profissional_nome: string | null;
  valor: number | string;
  forma: string;
  recebido_em: string;
  data_sessao: string | null;
}

export type LinhaDoCaixa =
  | { tipo: 'venda'; chave: string; quando: string; venda: VendaDoCaixa }
  | { tipo: 'sessao'; chave: string; quando: string; sessao: SessaoDoCaixa };

export interface TotaisDoCaixa {
  /** Vendas pagas hoje + sessões pagas hoje. */
  recebido: number;
  /** Só vendas: a sessão avulsa já nasce paga, não fica "a receber" no caixa. */
  aReceber: number;
  qtdVendasPagas: number;
  qtdSessoesPagas: number;
  porForma: Array<{ id: string; rotulo: string; total: number }>;
}

const ROTULO_SEM_FORMA = 'Forma não informada';

/** Soma em centavos, para 0,10 + 0,20 não virar 0,30000000000000004 e os chips fecharem com o total. */
function somar(valores: Array<number | string | null | undefined>): number {
  const centavos = valores.reduce<number>((t, v) => {
    const n = Number(v);
    return t + (Number.isFinite(n) ? Math.round(n * 100) : 0);
  }, 0);
  return centavos / 100;
}

export function rotuloDaForma(forma: string | null | undefined): string {
  const f = (forma ?? '').trim();
  if (!f || f === 'nao_informada') return ROTULO_SEM_FORMA;
  const conhecida = FORMAS_PAGAMENTO.find((x) => x.id === f);
  if (conhecida) return conhecida.rotulo;
  const texto = f.replace(/_/g, ' ');
  return `${texto.charAt(0).toUpperCase()}${texto.slice(1)}`;
}

function instante(iso: string): number {
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : t;
}

/** Vendas e sessões pagas numa lista só, da mais nova para a mais antiga. */
export function juntarNoCaixa(vendas: VendaDoCaixa[], sessoes: SessaoDoCaixa[]): LinhaDoCaixa[] {
  const linhas: LinhaDoCaixa[] = [
    ...vendas.map((venda): LinhaDoCaixa => ({ tipo: 'venda', chave: `v-${venda.id}`, quando: venda.created_at, venda })),
    ...sessoes.map((sessao): LinhaDoCaixa => ({ tipo: 'sessao', chave: `s-${sessao.sessao_id}`, quando: sessao.recebido_em, sessao })),
  ];
  return linhas.sort((a, b) => instante(b.quando) - instante(a.quando) || (a.chave < b.chave ? -1 : 1));
}

export function totaisDoCaixa(vendas: VendaDoCaixa[], sessoes: SessaoDoCaixa[]): TotaisDoCaixa {
  const validas = vendas.filter((v) => v.status !== 'cancelado');
  const pagas = validas.filter((v) => v.status === 'confirmado');
  const pendentes = validas.filter((v) => v.status === 'pendente');

  const entradas = [
    ...pagas.map((v) => ({ forma: v.forma_pagamento, valor: v.valor_total })),
    ...sessoes.map((s) => ({ forma: s.forma, valor: s.valor })),
  ];
  const porId = new Map<string, Array<number | string>>();
  for (const e of entradas) {
    const id = (e.forma ?? '').trim() || 'nao_informada';
    porId.set(id, [...(porId.get(id) ?? []), e.valor]);
  }
  const ordemConhecida = FORMAS_PAGAMENTO.map((f) => f.id as string);
  const ids = [...porId.keys()].sort((a, b) => {
    const ia = ordemConhecida.indexOf(a);
    const ib = ordemConhecida.indexOf(b);
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    return rotuloDaForma(a).localeCompare(rotuloDaForma(b), 'pt-BR');
  });
  const porForma = ids
    .map((id) => ({ id, rotulo: rotuloDaForma(id), total: somar(porId.get(id) ?? []) }))
    .filter((f) => f.total > 0);

  return {
    recebido: somar(entradas.map((e) => e.valor)),
    aReceber: somar(pendentes.map((v) => v.valor_total)),
    qtdVendasPagas: pagas.length,
    qtdSessoesPagas: sessoes.length,
    porForma,
  };
}

/** "1 venda + 3 sessões". Só aparece quando há sessão: sem ela, o total é só de vendas, como sempre foi. */
export function resumoDeOndeVeio(qtdVendas: number, qtdSessoes: number): string | null {
  if (qtdSessoes <= 0) return null;
  const partes: string[] = [];
  if (qtdVendas > 0) partes.push(`${qtdVendas} ${qtdVendas === 1 ? 'venda' : 'vendas'}`);
  partes.push(`${qtdSessoes} ${qtdSessoes === 1 ? 'sessão' : 'sessões'}`);
  return partes.join(' + ');
}

const DIA_NO_BRASIL = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });

function diaNoBrasil(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const quando = new Date(iso);
  return Number.isNaN(quando.getTime()) ? null : DIA_NO_BRASIL.format(quando);
}

/** "12/12" quando o dinheiro entrou hoje por uma sessão de outro dia (cobrada depois, em A receber); nulo se foi no mesmo dia. */
export function diaDaSessaoSeForOutro(sessao: Pick<SessaoDoCaixa, 'data_sessao' | 'recebido_em'>): string | null {
  const dia = diaNoBrasil(sessao.data_sessao);
  const recebido = diaNoBrasil(sessao.recebido_em);
  if (!dia || !recebido || dia === recebido) return null;
  const [, mes, diaDoMes] = dia.split('-');
  return `${diaDoMes}/${mes}`;
}

/** "Sessão avulsa · Cartão · 16:45 · com Marcos". A hora vem pronta da tela, no mesmo formato das vendas. */
export function textoDaSessao(sessao: SessaoDoCaixa, hora: string): string {
  const partes = ['Sessão avulsa', rotuloDaForma(sessao.forma), hora];
  const profissional = primeiroNome(sessao.profissional_nome);
  if (profissional) partes.push(`com ${profissional}`);
  const outroDia = diaDaSessaoSeForOutro(sessao);
  if (outroDia) partes.push(`sessão de ${outroDia}`);
  return partes.join(' · ');
}

/** O que a etiqueta da nota precisa consultar: vendas pagas com valor e todas as sessões da lista (já são pagas, com valor e sem convênio). */
export function idsParaAsEtiquetas(vendas: VendaDoCaixa[], sessoes: SessaoDoCaixa[]): string[] {
  return [
    ...vendas.filter(precisaDeNota).map((v) => v.id),
    ...sessoes.filter((s) => Number(s.valor) > 0).map((s) => s.sessao_id),
  ];
}
