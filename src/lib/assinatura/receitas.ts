import { DIAS_DE_CARENCIA, ORIGEM_PIX, dataCompleta, dataCurta, type Periodo } from './planoProfissional';

const FUSO = 'America/Sao_Paulo';
const DIA_EM_MS = 86_400_000;
const DIAS_DA_FAIXA_CURTA = 7;
const DIAS_DA_FAIXA_LONGA = 30;
export const MESES_DO_GRAFICO = 6;

export interface VencimentoDoPlano {
  assinatura_id: string;
  nome: string;
  email: string | null;
  plano_nome: string;
  periodo: Periodo;
  valor_renovacao: number;
  data_fim: string;
  avisou_pagamento: boolean;
}

export interface PagamentoRecebido {
  id: string;
  nome: string;
  status: 'confirmado' | 'recusado';
  plano_nome: string;
  periodo: Periodo;
  valor: number;
  decidido_em: string;
  valido_ate: string | null;
  comprovante_path: string | null;
  motivo_recusa: string | null;
  renovacao: boolean;
}

export function periodoCurto(periodo: Periodo): string {
  return periodo === 'anual' ? 'anual' : 'mensal';
}

// ── Dias e meses sempre no horário de Brasília ──
const formatoDoDia = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' });

/** "2026-12-23" no horário de Brasília. */
export function diaCivil(d: Date): string {
  return formatoDoDia.format(d);
}

function diaCivilEmMs(d: Date): number {
  const [ano, mes, dia] = diaCivil(d).split('-').map(Number);
  return Date.UTC(ano, mes - 1, dia);
}

/** Quantos dias de calendário separam duas datas (positivo quando `depois` é mais tarde). */
export function diasCorridos(depois: Date, antes: Date): number {
  return Math.round((diaCivilEmMs(depois) - diaCivilEmMs(antes)) / DIA_EM_MS);
}

/** "2026-12", o mês em que o pagamento foi decidido. */
export function mesDoPagamento(data: string | Date): string {
  return diaCivil(new Date(data)).slice(0, 7);
}

const MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function partesDoMes(mes: string): { ano: number; indice: number } {
  const [ano, numero] = mes.split('-').map(Number);
  return { ano, indice: numero - 1 };
}

export function nomeDoMes(mes: string): string {
  return MESES_LONGOS[partesDoMes(mes).indice];
}

export function nomeCurtoDoMes(mes: string): string {
  return MESES_CURTOS[partesDoMes(mes).indice];
}

/** "Dezembro de 2026". */
export function tituloDoMes(mes: string): string {
  const { ano, indice } = partesDoMes(mes);
  const nome = MESES_LONGOS[indice];
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)} de ${ano}`;
}

export function mesAnterior(mes: string, quantos = 1): string {
  const { ano, indice } = partesDoMes(mes);
  const total = ano * 12 + indice - quantos;
  const novoAno = Math.floor(total / 12);
  return `${novoAno}-${String((total % 12) + 1).padStart(2, '0')}`;
}

// ── Dinheiro ──
/** "R$ 2.861" quando é número redondo e "R$ 197,50" quando tem centavos. */
export function reaisResumo(valor: number): string {
  const casas = Number.isInteger(Math.round(valor * 100) / 100) ? 0 : 2;
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: casas, maximumFractionDigits: 2 }).format(valor);
}

const somar = (valores: number[]) => Math.round(valores.reduce((total, v) => total + v, 0) * 100) / 100;

// ── Vencimentos ──
export type FaixaDeVencimento = 'carencia' | 'sete_dias' | 'trinta_dias';

export function acessoAte(fim: Date): Date {
  return new Date(fim.getTime() + DIAS_DE_CARENCIA * DIA_EM_MS);
}

/** Na carência: já venceu, mas o acesso ainda vale. Fora das faixas (nulo): venceu além da carência ou vence depois de 30 dias. */
export function faixaDoVencimento(fim: Date, agora: Date): FaixaDeVencimento | null {
  if (fim.getTime() <= agora.getTime()) {
    return agora.getTime() < acessoAte(fim).getTime() ? 'carencia' : null;
  }
  const dias = diasCorridos(fim, agora);
  if (dias <= DIAS_DA_FAIXA_CURTA) return 'sete_dias';
  if (dias <= DIAS_DA_FAIXA_LONGA) return 'trinta_dias';
  return null;
}

export function quandoVence(fim: Date, agora: Date): string {
  const dias = diasCorridos(fim, agora);
  if (dias <= 0) return 'hoje';
  if (dias === 1) return 'amanhã';
  return `em ${dias} dias`;
}

export function quandoVenceu(fim: Date, agora: Date): string {
  const dias = diasCorridos(agora, fim);
  if (dias <= 0) return 'hoje';
  if (dias === 1) return 'há 1 dia';
  return `há ${dias} dias`;
}

export interface VencimentoComFaixa extends VencimentoDoPlano {
  faixa: FaixaDeVencimento;
  fim: Date;
}

export interface GruposDeVencimento {
  carencia: VencimentoComFaixa[];
  seteDias: VencimentoComFaixa[];
  trintaDias: VencimentoComFaixa[];
}

export function agruparVencimentos(lista: VencimentoDoPlano[], agora: Date): GruposDeVencimento {
  const grupos: GruposDeVencimento = { carencia: [], seteDias: [], trintaDias: [] };
  for (const v of lista) {
    const fim = new Date(v.data_fim);
    const faixa = faixaDoVencimento(fim, agora);
    if (!faixa) continue;
    const item: VencimentoComFaixa = { ...v, faixa, fim };
    if (faixa === 'carencia') grupos.carencia.push(item);
    else if (faixa === 'sete_dias') grupos.seteDias.push(item);
    else grupos.trintaDias.push(item);
  }
  for (const grupo of Object.values(grupos)) grupo.sort((a, b) => a.fim.getTime() - b.fim.getTime());
  return grupos;
}

export interface TotalDeFaixa {
  quantidade: number;
  valor: number;
}

export interface ResumoDeVencimentos {
  seteDias: TotalDeFaixa;
  ateTrintaDias: TotalDeFaixa;
  carencia: TotalDeFaixa;
}

const totalDe = (itens: VencimentoComFaixa[]): TotalDeFaixa => ({ quantidade: itens.length, valor: somar(itens.map((i) => i.valor_renovacao)) });

/** "A vencer em 30 dias" inclui quem vence em 7 dias; a carência fica separada. */
export function resumirVencimentos(grupos: GruposDeVencimento): ResumoDeVencimentos {
  return {
    seteDias: totalDe(grupos.seteDias),
    ateTrintaDias: totalDe([...grupos.seteDias, ...grupos.trintaDias]),
    carencia: totalDe(grupos.carencia),
  };
}

// ── Pagamentos recebidos ──
export type FiltroDePagamentos = 'confirmados' | 'recusados' | 'todos';

export function filtrarPagamentos(lista: PagamentoRecebido[], filtro: FiltroDePagamentos): PagamentoRecebido[] {
  if (filtro === 'todos') return lista;
  const status = filtro === 'confirmados' ? 'confirmado' : 'recusado';
  return lista.filter((p) => p.status === status);
}

export function contarPagamentos(lista: PagamentoRecebido[]): Record<FiltroDePagamentos, number> {
  const confirmados = lista.filter((p) => p.status === 'confirmado').length;
  return { confirmados, recusados: lista.length - confirmados, todos: lista.length };
}

export interface MesDePagamentos {
  mes: string;
  titulo: string;
  pagamentos: PagamentoRecebido[];
  totalConfirmado: number;
}

/** Do mês mais novo para o mais antigo; dentro do mês, o pagamento mais novo primeiro. */
export function agruparPagamentosPorMes(lista: PagamentoRecebido[]): MesDePagamentos[] {
  const porMes = new Map<string, PagamentoRecebido[]>();
  for (const p of lista) {
    const mes = mesDoPagamento(p.decidido_em);
    porMes.set(mes, [...(porMes.get(mes) ?? []), p]);
  }
  return [...porMes.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([mes, pagamentos]) => ({
      mes,
      titulo: tituloDoMes(mes),
      pagamentos: [...pagamentos].sort((a, b) => b.decidido_em.localeCompare(a.decidido_em)),
      totalConfirmado: somar(pagamentos.filter((p) => p.status === 'confirmado').map((p) => p.valor)),
    }));
}

export interface ResumoDoMes {
  mes: string;
  nome: string;
  total: number;
  quantidade: number;
  mesAnterior: string;
  nomeDoMesAnterior: string;
  totalDoMesAnterior: number;
}

function recebidoNoMes(lista: PagamentoRecebido[], mes: string): { total: number; quantidade: number } {
  const doMes = lista.filter((p) => p.status === 'confirmado' && mesDoPagamento(p.decidido_em) === mes);
  return { total: somar(doMes.map((p) => p.valor)), quantidade: doMes.length };
}

/** O que entrou no mês atual (Pix confirmados) e no mês anterior, para comparar. */
export function resumirMes(lista: PagamentoRecebido[], agora: Date): ResumoDoMes {
  const mes = mesDoPagamento(agora);
  const anterior = mesAnterior(mes);
  const atual = recebidoNoMes(lista, mes);
  return {
    mes,
    nome: nomeDoMes(mes),
    total: atual.total,
    quantidade: atual.quantidade,
    mesAnterior: anterior,
    nomeDoMesAnterior: nomeDoMes(anterior),
    totalDoMesAnterior: recebidoNoMes(lista, anterior).total,
  };
}

export interface BarraDoGrafico {
  mes: string;
  rotulo: string;
  total: number;
  quantidade: number;
  atual: boolean;
  /** 0 a 100, em relação ao maior mês da série. */
  altura: number;
}

export function serieRecebidoPorMes(lista: PagamentoRecebido[], agora: Date, quantidade = MESES_DO_GRAFICO): BarraDoGrafico[] {
  const atual = mesDoPagamento(agora);
  const meses = Array.from({ length: quantidade }, (_, i) => mesAnterior(atual, quantidade - 1 - i));
  const valores = meses.map((mes) => ({ mes, ...recebidoNoMes(lista, mes) }));
  const maior = Math.max(...valores.map((v) => v.total), 0);
  return valores.map((v) => ({
    mes: v.mes,
    rotulo: nomeCurtoDoMes(v.mes),
    total: v.total,
    quantidade: v.quantidade,
    atual: v.mes === atual,
    altura: maior === 0 || v.total === 0 ? 0 : Math.max((v.total / maior) * 100, 4),
  }));
}

// ── Coluna "Plano até" da lista de profissionais ──
export interface PlanoDoProfissional {
  status_assinatura: string;
  origem: string | null;
  data_fim: string | null;
}

export type TomDoPlanoAte = 'neutro' | 'aviso' | 'perigo';

export interface PlanoAte {
  principal: string;
  detalhe: string | null;
  tom: TomDoPlanoAte;
  /** Plano pago por Pix na carência ou vencendo em até 30 dias: entra no filtro "Vencendo". */
  vencendo: boolean;
}

export function planoAteDoProfissional(p: PlanoDoProfissional, agora: Date): PlanoAte {
  if (!p.data_fim) {
    const semAssinatura = p.status_assinatura !== 'ativa' && p.status_assinatura !== 'trial';
    return { principal: semAssinatura ? '—' : 'sem data de fim', detalhe: null, tom: 'neutro', vencendo: false };
  }
  const fim = new Date(p.data_fim);
  const venceu = fim.getTime() <= agora.getTime();

  if (p.status_assinatura === 'trial' || p.origem === 'trial_signup') {
    if (venceu) return { principal: `expirou ${quandoVenceu(fim, agora)}`, detalhe: 'teste', tom: 'neutro', vencendo: false };
    return { principal: `expira ${quandoVence(fim, agora)}`, detalhe: 'teste', tom: 'neutro', vencendo: false };
  }

  if (p.origem !== ORIGEM_PIX) {
    if (venceu) return { principal: `venceu ${dataCompleta(fim)}`, detalhe: null, tom: 'neutro', vencendo: false };
    return { principal: dataCompleta(fim), detalhe: quandoVence(fim, agora), tom: 'neutro', vencendo: false };
  }

  const faixa = faixaDoVencimento(fim, agora);
  if (faixa === 'carencia') {
    return { principal: `venceu ${dataCurta(fim)}`, detalhe: `na carência, acesso até ${dataCurta(acessoAte(fim))}`, tom: 'perigo', vencendo: true };
  }
  if (venceu) return { principal: `venceu ${dataCompleta(fim)}`, detalhe: 'voltou para a base grátis', tom: 'neutro', vencendo: false };
  if (faixa === 'sete_dias') {
    return { principal: dataCompleta(fim), detalhe: `vence ${quandoVence(fim, agora)}`, tom: 'aviso', vencendo: true };
  }
  return { principal: dataCompleta(fim), detalhe: quandoVence(fim, agora), tom: 'neutro', vencendo: faixa === 'trinta_dias' };
}
