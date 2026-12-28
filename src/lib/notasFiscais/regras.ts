import { formatBRL } from '@/lib/formatBRL';
import { compararMeses, ehDiaDoCalendario, nomeDoMes, mesParaUrl } from './meses';
import type {
  CobrancaDoMes, MotivoSemNota, NotaAnotada, ResumoDasNotasPendentes, SituacaoDaNota,
} from './tipos';

export const ROTA_DAS_NOTAS = '/notas-fiscais';

export const ORDEM_DAS_SITUACOES: readonly SituacaoDaNota[] = ['falta', 'emitida', 'nao_precisa'];

export const ROTULO_DA_SITUACAO: Record<SituacaoDaNota, string> = {
  falta: 'Falta nota',
  emitida: 'Com nota',
  nao_precisa: 'Não precisa',
};

export const MOTIVOS_SEM_NOTA: ReadonlyArray<{ id: MotivoSemNota; rotulo: string }> = [
  { id: 'ja_coberta', rotulo: 'Já coberta por outra nota' },
  { id: 'combinado_contabilidade', rotulo: 'Combinado com a contabilidade' },
  { id: 'valor_devolvido', rotulo: 'Valor devolvido ao cliente' },
  { id: 'outro', rotulo: 'Outro motivo' },
];

export function rotuloDoMotivo(id: string | null | undefined): string {
  if (!id) return '';
  return MOTIVOS_SEM_NOTA.find((m) => m.id === id)?.rotulo ?? id;
}

export type AbaDasNotas = 'todas' | SituacaoDaNota;

export const ABAS_DAS_NOTAS: ReadonlyArray<{ id: AbaDasNotas; rotulo: string }> = [
  { id: 'todas', rotulo: 'Todas' },
  { id: 'falta', rotulo: ROTULO_DA_SITUACAO.falta },
  { id: 'emitida', rotulo: ROTULO_DA_SITUACAO.emitida },
  { id: 'nao_precisa', rotulo: ROTULO_DA_SITUACAO.nao_precisa },
];

export function enderecoDasNotas(mes?: string): string {
  return mes ? `${ROTA_DAS_NOTAS}?mes=${mesParaUrl(mes)}` : ROTA_DAS_NOTAS;
}

export function pluralizar(n: number, singular: string, plural: string): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

/** Dinheiro vem do servidor em reais com 2 casas: somar em centavos evita 0,1 + 0,2 virar 0,30000000000000004. */
export function emCentavos(valor: number): number {
  return Math.round(valor * 100);
}

export function nomeDoCliente(c: Pick<CobrancaDoMes, 'cliente'>): string {
  return c.cliente?.trim() || 'Sem nome do cliente';
}

/** Venda pelo número; a sessão avulsa não tem número: fica depois das vendas do dia e mantém a ordem que o servidor mandou. */
function compararNumeros(a: number | undefined, b: number | undefined): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'number') return -1;
  if (typeof b === 'number') return 1;
  return 0;
}

/** Mais antiga primeiro (como na planilha); no mesmo dia, pela ordem em que a cobrança foi registrada. */
export function ordenarCobrancas(itens: readonly CobrancaDoMes[]): CobrancaDoMes[] {
  return [...itens].sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : compararNumeros(a.numero, b.numero)));
}

/** Mais recente primeiro (como nas listas da tela); no mesmo dia, a última registrada vem antes. */
export function ordenarDasMaisRecentes(itens: readonly CobrancaDoMes[]): CobrancaDoMes[] {
  return ordenarCobrancas(itens).reverse();
}

export function profissionaisDoMes(itens: readonly CobrancaDoMes[]): Array<{ id: string; nome: string }> {
  const porId = new Map<string, string>();
  for (const c of itens) {
    if (!porId.has(c.profissional_id)) porId.set(c.profissional_id, c.profissional);
  }
  return [...porId.entries()]
    .map(([id, nome]) => ({ id, nome }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

export function filtrarPorProfissional(itens: readonly CobrancaDoMes[], profissionalId: string | null): CobrancaDoMes[] {
  if (!profissionalId) return [...itens];
  return itens.filter((c) => c.profissional_id === profissionalId);
}

export function itensDaAba(itens: readonly CobrancaDoMes[], aba: AbaDasNotas): CobrancaDoMes[] {
  if (aba === 'todas') return [...itens];
  return itens.filter((c) => c.situacao === aba);
}

export function contarPorAba(itens: readonly CobrancaDoMes[]): Record<AbaDasNotas, number> {
  return {
    todas: itens.length,
    falta: itensDaAba(itens, 'falta').length,
    emitida: itensDaAba(itens, 'emitida').length,
    nao_precisa: itensDaAba(itens, 'nao_precisa').length,
  };
}

export interface TotalDaSituacao {
  qtd: number;
  valor: number;
}

export interface ResumoDasNotas {
  quantidade: number;
  valor: number;
  porSituacao: Record<SituacaoDaNota, TotalDaSituacao>;
}

export function resumirNotas(itens: readonly CobrancaDoMes[]): ResumoDasNotas {
  const qtd: Record<SituacaoDaNota, number> = { falta: 0, emitida: 0, nao_precisa: 0 };
  const centavos: Record<SituacaoDaNota, number> = { falta: 0, emitida: 0, nao_precisa: 0 };
  for (const c of itens) {
    qtd[c.situacao] += 1;
    centavos[c.situacao] += emCentavos(c.valor);
  }
  const total = (s: SituacaoDaNota): TotalDaSituacao => ({ qtd: qtd[s], valor: centavos[s] / 100 });
  return {
    quantidade: itens.length,
    valor: (centavos.falta + centavos.emitida + centavos.nao_precisa) / 100,
    porSituacao: { falta: total('falta'), emitida: total('emitida'), nao_precisa: total('nao_precisa') },
  };
}

export interface GrupoDeNotas extends TotalDaSituacao {
  situacao: SituacaoDaNota;
  rotulo: string;
  itens: CobrancaDoMes[];
}

/** Falta nota primeiro (é o que pede ação), cada grupo da cobrança mais recente para a mais antiga; grupo vazio não aparece. */
export function agruparPorSituacao(itens: readonly CobrancaDoMes[]): GrupoDeNotas[] {
  const grupos: GrupoDeNotas[] = [];
  for (const situacao of ORDEM_DAS_SITUACOES) {
    const doGrupo = ordenarDasMaisRecentes(itensDaAba(itens, situacao));
    if (doGrupo.length === 0) continue;
    grupos.push({
      situacao,
      rotulo: ROTULO_DA_SITUACAO[situacao],
      itens: doGrupo,
      qtd: doGrupo.length,
      valor: doGrupo.reduce((soma, c) => soma + emCentavos(c.valor), 0) / 100,
    });
  }
  return grupos;
}

/** O que vem depois do nome do grupo no título: "3 cobranças · R$ 1.500,00". */
export function detalheDoGrupo(g: TotalDaSituacao): string {
  return `${pluralizar(g.qtd, 'cobrança', 'cobranças')} · ${formatBRL(g.valor)}`;
}

export function rotuloDoTotal(mes: string): string {
  return `Cobrado e pago em ${nomeDoMes(mes)}`;
}

export function rodapeDasCobrancasAReceber(qtd: number): string {
  const base = 'Só aparecem cobranças já pagas.';
  if (qtd <= 0) return base;
  if (qtd === 1) return `${base} A 1 que está em “A receber” entra aqui quando o pagamento for confirmado.`;
  return `${base} As ${qtd} que estão em “A receber” entram aqui quando o pagamento for confirmado.`;
}

export const LIMITE_NUMERO_DA_NOTA = 40;
export const LIMITE_OBSERVACAO = 300;
export const PRIMEIRO_DIA_VALIDO = '2000-01-01';

export interface FormularioDaNota {
  numero: string;
  /** 'AAAA-MM-DD', como o campo de data entrega. */
  data: string;
  observacao: string;
}

export type ErrosDoFormularioDaNota = Partial<Record<keyof FormularioDaNota, string>>;

export type ResultadoDoFormularioDaNota =
  | { ok: true; valores: { numero: string; data: string; observacao: string | null } }
  | { ok: false; erros: ErrosDoFormularioDaNota };

/** O servidor conta letras (e não pedaços de texto): um emoji vale 1, como lá. */
function tamanho(texto: string): number {
  return [...texto].length;
}

/** Nota nova começa com a data de hoje; correção começa com o que já estava guardado. */
export function formularioDaNota(
  cobranca: Pick<CobrancaDoMes, 'situacao' | 'numero_nota' | 'data_emissao' | 'observacao'> | null,
  hoje: string,
): FormularioDaNota {
  if (cobranca?.situacao !== 'emitida') return { numero: '', data: hoje, observacao: '' };
  return {
    numero: cobranca.numero_nota ?? '',
    data: cobranca.data_emissao ?? hoje,
    observacao: cobranca.observacao ?? '',
  };
}

export function validarFormularioDaNota(f: FormularioDaNota, hoje: string): ResultadoDoFormularioDaNota {
  const erros: ErrosDoFormularioDaNota = {};
  const numero = f.numero.trim();
  const observacao = f.observacao.trim();

  if (!numero) erros.numero = 'Digite o número da nota.';
  else if (tamanho(numero) > LIMITE_NUMERO_DA_NOTA) erros.numero = `O número da nota pode ter até ${LIMITE_NUMERO_DA_NOTA} letras e números.`;

  if (!f.data) erros.data = 'Escolha a data em que a nota foi emitida.';
  else if (!ehDiaDoCalendario(f.data)) erros.data = 'Essa data não existe no calendário.';
  else if (f.data > hoje) erros.data = 'A data da nota não pode ser depois de hoje.';
  else if (f.data < PRIMEIRO_DIA_VALIDO) erros.data = 'Essa data está muito antiga. Confira o ano.';

  if (tamanho(observacao) > LIMITE_OBSERVACAO) erros.observacao = `A observação pode ter até ${LIMITE_OBSERVACAO} letras.`;

  if (Object.keys(erros).length > 0) return { ok: false, erros };
  return { ok: true, valores: { numero, data: f.data, observacao: observacao || null } };
}

export type ResultadoDoMotivo = { ok: true; motivo: MotivoSemNota } | { ok: false; erro: string };

export function validarMotivo(id: string | null | undefined): ResultadoDoMotivo {
  const motivo = MOTIVOS_SEM_NOTA.find((m) => m.id === id);
  if (!motivo) return { ok: false, erro: 'Escolha o motivo.' };
  return { ok: true, motivo: motivo.id };
}

/** Cobrança paga que ainda não tem anotação está em "falta". */
export function situacaoDaVenda(nota: Pick<NotaAnotada, 'situacao'> | null | undefined): SituacaoDaNota {
  return nota?.situacao ?? 'falta';
}

/** Só cobrança paga e com valor entra no controle de notas (mesma regra do servidor). */
export function precisaDeNota(venda: { status: string; valor_total: number | string }): boolean {
  return venda.status === 'confirmado' && Number(venda.valor_total) > 0;
}

export interface LembreteDeNotas {
  /** O mês mais antigo com nota faltando: é para onde o cartão leva. */
  mes: string;
  qtd: number;
  valor: number;
  titulo: string;
  subtitulo: string;
}

/** Só lembra quem já começou a usar o controle; sem nota faltando, não há cartão. */
export function lembreteDeNotas(resumo: ResumoDasNotasPendentes | null | undefined): LembreteDeNotas | null {
  if (!resumo?.iniciou) return null;
  const meses = resumo.meses.filter((m) => m.qtd > 0).sort((a, b) => compararMeses(a.mes, b.mes));
  if (meses.length === 0) return null;
  const qtd = meses.reduce((soma, m) => soma + m.qtd, 0);
  const valor = meses.reduce((soma, m) => soma + emCentavos(m.valor), 0) / 100;
  return {
    mes: meses[0].mes,
    qtd,
    valor,
    titulo: `Notas fiscais de ${meses.map((m) => nomeDoMes(m.mes)).join(' e ')}`,
    subtitulo: `${qtd === 1 ? 'Falta' : 'Faltam'} ${pluralizar(qtd, 'nota', 'notas')} · ${formatBRL(valor)}`,
  };
}
