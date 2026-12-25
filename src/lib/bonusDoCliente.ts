// Bônus do cliente: o servidor calcula saldo, ganhos e trocas (funções bonus_*). Aqui ficam só os textos e as regras de apresentação.
// Quem define os valores é a clínica (ou o profissional sem clínica); este arquivo nunca guarda um valor de bônus.

import { MESES_DO_NIVEL, textoDosMesesSeguidos, type ChaveDoNivel } from '@/lib/cartaoCuidado';

export type TipoDeItem = 'brinde' | 'desconto' | 'sessao';
export type PeriodoDoLimite = 'mes' | 'trimestre' | 'semestre';
export type SituacaoDaTroca = 'pedido' | 'entregue' | 'cancelado' | 'recusado' | 'vencido';
export type RegraDeGanho = 'carimbo' | 'mes_completo' | 'mes_sem_faltar' | 'pagamento' | 'nivel' | 'convite' | 'boas_vindas';

export interface ItemDeTroca {
  id: string;
  nome: string;
  descricao: string | null;
  tipo: TipoDeItem;
  custo: number;
  desconto_pct: number | null;
  quem_entrega: string;
  limite_qtd: number | null;
  limite_periodo: PeriodoDoLimite | null;
  faltam: number;
  no_limite: boolean;
}

export interface PedidoDeTroca {
  id: string;
  item_nome: string;
  item_tipo: TipoDeItem;
  desconto_pct: number | null;
  custo: number;
  codigo: string;
  valido_ate: string;
  pedido_dia: string;
}

export interface RegrasDeGanho {
  carimbo: number;
  mes_completo: number;
  mes_sem_faltar: number;
  pagamento: number;
  max_pagamentos_mes: number;
  niveis: Record<ChaveDoNivel, number>;
}

/** O que o bônus já traz sobre os convites: basta para saber se a aba Convidar existe e quanto cada lado ganha. */
export interface ResumoDosConvites {
  ativo: boolean;
  amigo: number;
  familiar: number;
  convidado: number;
  por_mes: number;
}

export interface BonusDoCliente {
  ativo: boolean;
  saldo?: number;
  reservado?: number;
  vencem?: { quando: string; quantidade: number } | null;
  validade_meses?: number;
  pedido_validade_dias?: number;
  meta?: number;
  regras?: RegrasDeGanho;
  itens?: ItemDeTroca[];
  pedidos?: PedidoDeTroca[];
  convites?: ResumoDosConvites;
  /** O programa está em piloto e o cliente é de um grupo de teste. */
  piloto?: boolean;
}

export interface LancamentoDoExtrato {
  tipo: 'ganho' | 'troca' | 'ajuste' | 'vencimento';
  regra: RegraDeGanho | null;
  valor: number;
  descricao: string;
  data: string;
  anulado: boolean;
  situacao: SituacaoDaTroca | null;
  motivo: string | null;
  feito_por: string | null;
}

export type FiltroDoExtrato = 'tudo' | 'ganhos' | 'trocas';
export const FILTROS_DO_EXTRATO: [FiltroDoExtrato, string][] = [['tudo', 'Tudo'], ['ganhos', 'Ganhos'], ['trocas', 'Trocas']];

export const AVISO_DOS_BONUS = 'Bônus não são dinheiro e não passam para outra pessoa.';

function partes(iso: string): { ano: number; mes: number; dia: number } {
  const [ano, mes, dia] = iso.slice(0, 10).split('-').map(Number);
  return { ano, mes, dia };
}

const doisDigitos = (n: number) => String(n).padStart(2, '0');

/** "2027-02-15" vira "15/02/2027", sem passar por fuso horário. */
export function dataComAno(iso: string): string {
  const { ano, mes, dia } = partes(iso);
  return `${doisDigitos(dia)}/${doisDigitos(mes)}/${ano}`;
}

/** "2027-02-15" vira "15/02". */
export function dataSemAno(iso: string): string {
  const { mes, dia } = partes(iso);
  return `${doisDigitos(dia)}/${doisDigitos(mes)}`;
}

function diasEntre(inicio: string, fim: string): number {
  const a = partes(inicio);
  const b = partes(fim);
  return Math.round((Date.UTC(b.ano, b.mes - 1, b.dia) - Date.UTC(a.ano, a.mes - 1, a.dia)) / 86_400_000);
}

/** "5 bônus", "1 bônus": a palavra não muda no plural. */
export function textoDeBonus(n: number): string {
  return `${n.toLocaleString('pt-BR')} bônus`;
}

export function sinalDoValor(n: number): string {
  if (n > 0) return `+${n.toLocaleString('pt-BR')}`;
  if (n < 0) return `−${Math.abs(n).toLocaleString('pt-BR')}`;
  return '0';
}

export function textoDoVencimento(vencem: BonusDoCliente['vencem']): string | null {
  if (!vencem || vencem.quantidade <= 0) return null;
  const verbo = vencem.quantidade === 1 ? 'vence' : 'vencem';
  return `${vencem.quantidade.toLocaleString('pt-BR')} ${verbo} em ${dataComAno(vencem.quando)}`;
}

export function avisoDeVencimento(vencem: BonusDoCliente['vencem']): string | null {
  const quando = textoDoVencimento(vencem);
  if (!quando || !vencem) return null;
  return `${vencem.quantidade.toLocaleString('pt-BR')} ${vencem.quantidade === 1 ? 'bônus vence' : 'bônus vencem'} em ${dataComAno(vencem.quando)}. Troque antes por um item do catálogo.`;
}

const PERIODO: Record<PeriodoDoLimite, string> = { mes: 'mês', trimestre: 'trimestre', semestre: 'semestre' };

/** "1 por mês", "2 por trimestre"; vazio quando o item não tem limite. */
export function textoDoLimite(item: Pick<ItemDeTroca, 'limite_qtd' | 'limite_periodo'>): string | null {
  if (!item.limite_qtd || !item.limite_periodo) return null;
  return `${item.limite_qtd} por ${PERIODO[item.limite_periodo]}`;
}

export type EstadoDoItem = 'pode' | 'faltam' | 'limite';

export function estadoDoItem(item: Pick<ItemDeTroca, 'custo' | 'no_limite'>, saldo: number): EstadoDoItem {
  if (item.no_limite) return 'limite';
  return saldo >= item.custo ? 'pode' : 'faltam';
}

export function porcentagemDoItem(item: Pick<ItemDeTroca, 'custo'>, saldo: number): number {
  if (item.custo <= 0) return 100;
  return Math.max(0, Math.min(100, Math.round((saldo / item.custo) * 100)));
}

export function textoDoQueFalta(item: Pick<ItemDeTroca, 'custo'>, saldo: number): string {
  const faltam = Math.max(item.custo - saldo, 0);
  return `faltam ${textoDeBonus(faltam)}`;
}

export interface ProximaMeta {
  item: ItemDeTroca;
  faltam: number;
  porcentagem: number;
}

/** O item mais barato que ainda não cabe no saldo (e que não está parado no limite do período). Vazio quando tudo cabe. */
export function proximaMeta(bonus: BonusDoCliente): ProximaMeta | null {
  const saldo = bonus.saldo ?? 0;
  const candidatos = (bonus.itens ?? [])
    .filter(i => !i.no_limite && i.custo > saldo)
    .sort((a, b) => a.custo - b.custo);
  const item = candidatos[0];
  if (!item) return null;
  return { item, faltam: item.custo - saldo, porcentagem: porcentagemDoItem(item, saldo) };
}

export function textoDaProximaMeta(meta: ProximaMeta | null): string {
  if (!meta) return 'Você já pode trocar por qualquer item do catálogo.';
  return `Próxima meta: ${meta.item.nome} (${textoDeBonus(meta.item.custo)}). Faltam ${meta.faltam.toLocaleString('pt-BR')}.`;
}

export interface FormaDeGanharBonus {
  chave: 'carimbo' | 'mes_completo' | 'pagamento' | 'mes_sem_faltar' | 'nivel' | 'convite';
  titulo: string;
  detalhe: string;
  valor: string;
}

const ORDEM_DOS_NIVEIS: ChaveDoNivel[] = ['bronze', 'prata', 'ouro', 'platina', 'diamante'];

/** As formas de ganhar que a clínica deixou ligadas (valor acima de zero), na ordem em que o cliente as encontra. */
export function formasDeGanharBonus(bonus: BonusDoCliente): FormaDeGanharBonus[] {
  const r = bonus.regras;
  if (!r) return [];
  const meta = bonus.meta ?? 6;
  const formas: FormaDeGanharBonus[] = [];
  if (r.carimbo > 0) {
    formas.push({ chave: 'carimbo', titulo: 'Cada carimbo do cartão', detalhe: `até ${meta} por mês`, valor: sinalDoValor(r.carimbo) });
  }
  if (r.mes_completo > 0) {
    formas.push({ chave: 'mes_completo', titulo: `Fechar o mês (${meta} carimbos)`, detalhe: 'bônus extra de fidelidade', valor: sinalDoValor(r.mes_completo) });
  }
  if (r.pagamento > 0) {
    const limite = r.max_pagamentos_mes > 0 ? `até ${r.max_pagamentos_mes} por mês` : 'por sessão paga';
    formas.push({ chave: 'pagamento', titulo: 'Pagar em dia', detalhe: limite, valor: sinalDoValor(r.pagamento) });
  }
  if (r.mes_sem_faltar > 0) {
    formas.push({ chave: 'mes_sem_faltar', titulo: 'Mês sem faltar', detalhe: 'nenhuma falta sem aviso', valor: sinalDoValor(r.mes_sem_faltar) });
  }
  const niveis = ORDEM_DOS_NIVEIS.filter(n => (r.niveis[n] ?? 0) > 0);
  if (niveis.length > 0) {
    const valores = niveis.map(n => r.niveis[n]);
    const menor = Math.min(...valores);
    const maior = Math.max(...valores);
    formas.push({
      chave: 'nivel',
      titulo: 'Meses seguidos com o cartão completo',
      detalhe: niveis.map(n => `${MESES_DO_NIVEL[n]} ${MESES_DO_NIVEL[n] === 1 ? 'mês' : 'meses'} ${r.niveis[n].toLocaleString('pt-BR')}`).join(' · '),
      valor: menor === maior ? sinalDoValor(menor) : `${sinalDoValor(menor)} a ${sinalDoValor(maior)}`,
    });
  }
  const convites = bonus.convites;
  if (convites?.ativo) {
    const menor = Math.min(convites.amigo, convites.familiar);
    const maior = Math.max(convites.amigo, convites.familiar);
    if (maior > 0) {
      formas.push({
        chave: 'convite',
        titulo: 'Convidar um amigo ou familiar',
        detalhe: `quando a pessoa fizer a 1ª sessão · até ${convites.por_mes} por mês`,
        valor: menor === maior || menor === 0 ? sinalDoValor(maior) : `${sinalDoValor(menor)} a ${sinalDoValor(maior)}`,
      });
    }
  }
  return formas;
}

export function textoDoRodapeDosBonus(bonus: Pick<BonusDoCliente, 'validade_meses'>): string {
  const meses = bonus.validade_meses ?? 12;
  return `${AVISO_DOS_BONUS} Valem ${meses} ${meses === 1 ? 'mês' : 'meses'}.`;
}

export function textoDoPedido(pedido: PedidoDeTroca): { titulo: string; validade: string } {
  const dias = Math.max(diasEntre(pedido.pedido_dia, pedido.valido_ate), 0);
  const titulo = `${pedido.item_nome} · ${textoDeBonus(pedido.custo)}`;
  return { titulo, validade: `vale até ${dataSemAno(pedido.valido_ate)} (${dias} ${dias === 1 ? 'dia' : 'dias'})` };
}

export function textoDaReserva(pedido: Pick<PedidoDeTroca, 'custo'>, saldo: number): string {
  return `Os ${pedido.custo.toLocaleString('pt-BR')} bônus ficam reservados até a equipe entregar. Seu saldo agora: ${saldo.toLocaleString('pt-BR')}. Se o pedido vencer ou você cancelar, eles voltam.`;
}

const ERROS_DA_TROCA: Record<string, string> = {
  saldo_insuficiente: 'Você ainda não tem bônus suficientes para esta troca.',
  limite_do_periodo: 'Você já usou este benefício neste período. Ele volta no próximo.',
  item_indisponivel: 'Este item não está mais disponível. Atualize a lista e escolha outro.',
  muitos_pedidos: 'Você já tem 5 pedidos abertos. Espere a equipe entregar ou cancele um deles.',
  programa_desligado: 'Os bônus estão desligados agora.',
  troca_ja_resolvida: 'Este pedido já foi resolvido. Atualize a tela.',
};

export function textoDoErroDaTroca(mensagem: string | undefined): string {
  const chave = Object.keys(ERROS_DA_TROCA).find(k => mensagem?.includes(k));
  return chave ? ERROS_DA_TROCA[chave] : 'Não consegui concluir agora. Nada foi gasto. Tente de novo em instantes.';
}

const SITUACAO_DA_TROCA: Record<SituacaoDaTroca, string> = {
  pedido: 'aguardando a equipe',
  entregue: 'entregue pela equipe',
  cancelado: 'cancelada, bônus devolvidos',
  recusado: 'recusada, bônus devolvidos',
  vencido: 'venceu, bônus devolvidos',
};

export interface LinhaDoExtrato {
  titulo: string;
  detalhe: string;
  valor: string;
  tom: 'ganho' | 'gasto' | 'apagado';
  tipo: LancamentoDoExtrato['tipo'];
  regra: RegraDeGanho | null;
  anulado: boolean;
}

const NIVEL_NO_TEXTO_ANTIGO = /^Nível (Bronze|Prata|Ouro|Platina|Diamante) alcançado$/;

/** O banco grava "Nível Prata alcançado"; na tela isso é a marca de meses seguidos, para não se confundir com a classificação. */
function tituloDoLancamento(l: LancamentoDoExtrato): string {
  const achou = l.regra === 'nivel' ? NIVEL_NO_TEXTO_ANTIGO.exec(l.descricao) : null;
  if (!achou) return l.descricao;
  return `${textoDosMesesSeguidos(MESES_DO_NIVEL[achou[1].toLowerCase() as ChaveDoNivel])} com o cartão completo`;
}

export function linhaDoExtrato(l: LancamentoDoExtrato): LinhaDoExtrato {
  let detalhe = dataSemAno(l.data);
  if (l.tipo === 'troca' && l.situacao) detalhe = `${detalhe} · ${SITUACAO_DA_TROCA[l.situacao]}`;
  if (l.tipo === 'vencimento') detalhe = `${detalhe} · passaram da validade`;
  let tom: LinhaDoExtrato['tom'] = l.valor >= 0 ? 'ganho' : 'gasto';
  if (l.anulado) tom = 'apagado';
  return {
    titulo: tituloDoLancamento(l),
    detalhe,
    valor: sinalDoValor(l.valor),
    tom,
    tipo: l.tipo,
    regra: l.regra,
    anulado: l.anulado,
  };
}

export function filtrarExtrato(lancamentos: LancamentoDoExtrato[], filtro: FiltroDoExtrato): LancamentoDoExtrato[] {
  if (filtro === 'ganhos') return lancamentos.filter(l => l.valor > 0 && !l.anulado);
  if (filtro === 'trocas') return lancamentos.filter(l => l.tipo === 'troca');
  return lancamentos;
}

export function textoDoAtalhoDeBonus(bonus: BonusDoCliente | undefined): string | null {
  if (!bonus?.ativo || bonus.saldo === undefined) return null;
  return `${textoDeBonus(bonus.saldo)} para trocar`;
}
