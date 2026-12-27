import { arquivadaDesde } from './arquivada';
import { ROTULO_POSICAO_DA_NOTA, temReferenciaAntiga } from './comparar';
import type { DadosDoLaudo } from './laudoPostural';
import { dataDaSessao, posicoesDaSessao, type SessaoAgrupada } from './sessao';
import { VISTAS_DA_SESSAO, type PosicaoPostural } from './tiposSessao';

/*
 * Uma "avaliação" é uma sessão de postura em foto (as posições salvas) mais o laudo da mesma sessão, quando existe. É a unidade que a lista
 * do histórico mostra, que a comparação escolhe e que os botões "Arquivar" e "Excluir avaliação" tratam inteira. Funções puras: sem React
 * nem Supabase.
 */

/** Nota do laudo postural como o histórico a lê. `autorId` só vem quando a consulta pede a coluna. */
export interface ExamePostural { id: string; criadaEm: string; autorId?: string | null; dados: DadosDoLaudo }

export interface Avaliacao {
  /** `sessao.id` (ou o id da nota, na avaliação antiga de uma posição só). */
  id: string;
  /** ISO do início da avaliação; vazio quando nenhuma data é válida. */
  quando: string;
  /** Null quando só o laudo sobrou (as notas das posições foram apagadas). */
  sessao: SessaoAgrupada | null;
  laudo: ExamePostural | null;
  /** Quando foi arquivada (se qualquer nota da avaliação tem a marca); ausente nas avaliações em uso. */
  arquivadaEm?: string;
}

export type SituacaoDoLaudo = 'sem' | 'em_revisao' | 'liberado';

/** O laudo em uma frase curta, para a linha da avaliação no cartão do perfil. */
export const FRASE_DO_LAUDO: Record<SituacaoDoLaudo, string> = {
  sem: 'sem laudo ainda', em_revisao: 'laudo em revisão', liberado: 'laudo liberado ao cliente',
};

/** O laudo como selo da lista de avaliações. */
export const ROTULO_DO_LAUDO: Record<SituacaoDoLaudo, string> = {
  sem: 'Sem laudo', em_revisao: 'Laudo em revisão', liberado: 'Laudo liberado ao cliente',
};

/**
 * Quando a avaliação foi arquivada: a marca mais antiga entre as das posições e a do laudo. Basta uma nota marcada, assim uma posição ou
 * um laudo salvo depois de arquivar não faz a avaliação voltar para a lista.
 */
function arquivadaEmDe(sessao: SessaoAgrupada | null, laudo: ExamePostural | null): string | undefined {
  const em = arquivadaDesde([sessao?.arquivadaEm ? { em: sessao.arquivadaEm } : null, laudo?.dados.arquivada]);
  return em ?? undefined;
}

/** Junta cada sessão ao laudo da mesma sessão. Laudo sem sessão (notas das posições apagadas) continua aparecendo. Mais recente primeiro. */
export function juntarAvaliacoes(sessoes: readonly SessaoAgrupada[], laudos: readonly ExamePostural[]): Avaliacao[] {
  const usados = new Set<string>();
  const lista: Avaliacao[] = sessoes.map((s) => {
    const laudo = laudos.find((l) => l.dados.sessao_id === s.id) ?? null;
    if (laudo) usados.add(laudo.id);
    const arquivadaEm = arquivadaEmDe(s, laudo);
    return { id: s.id, quando: s.iniciadaEm || laudo?.criadaEm || '', sessao: s, laudo, ...(arquivadaEm ? { arquivadaEm } : {}) };
  });
  for (const l of laudos) {
    if (usados.has(l.id)) continue;
    const arquivadaEm = arquivadaEmDe(null, l);
    lista.push({ id: l.dados.sessao_id, quando: l.criadaEm, sessao: null, laudo: l, ...(arquivadaEm ? { arquivadaEm } : {}) });
  }
  const instante = (a: Avaliacao) => Date.parse(a.quando) || 0;
  return lista.sort((x, y) => instante(y) - instante(x));
}

/** Separa as avaliações em uso das arquivadas, mantendo a ordem (mais recente primeiro) em cada grupo. */
export function separarArquivadas(avaliacoes: readonly Avaliacao[]): { ativas: Avaliacao[]; arquivadas: Avaliacao[] } {
  return {
    ativas: avaliacoes.filter((a) => !a.arquivadaEm),
    arquivadas: avaliacoes.filter((a) => !!a.arquivadaEm),
  };
}

export function situacaoDoLaudo(laudo: ExamePostural | null): SituacaoDoLaudo {
  if (!laudo) return 'sem';
  return laudo.dados.liberado ? 'liberado' : 'em_revisao';
}

/** A foto da posição vem da nota que a salvou; o laudo traz as suas se a posição ainda não tinha foto na nota. */
export function fotosDaAvaliacao(a: Pick<Avaliacao, 'sessao' | 'laudo'>): Partial<Record<PosicaoPostural, string>> {
  const juntas: Partial<Record<PosicaoPostural, string>> = { ...(a.laudo?.dados.fotos ?? {}) };
  for (const p of a.sessao ? posicoesDaSessao(a.sessao) : []) {
    const posicao = VISTAS_DA_SESSAO.find((v) => v === p.posicao);
    if (p.foto && posicao) juntas[posicao] = p.foto;
  }
  return juntas;
}

export interface ResumoDaAvaliacao {
  posicoes: number;
  /** Rótulos das posições feitas, na ordem de fotografar. */
  nomes: string[];
  fotos: number;
  /** Alguma medida foi marcada com a definição antiga dos pontos (ombros, pelve ou cabeça de antes da mudança). */
  metodoAntigo: boolean;
  laudo: SituacaoDoLaudo;
}

export function resumoDaAvaliacao(a: Avaliacao): ResumoDaAvaliacao {
  const posicoes = a.sessao ? posicoesDaSessao(a.sessao) : [];
  return {
    posicoes: posicoes.length,
    nomes: posicoes.map((p) => ROTULO_POSICAO_DA_NOTA[p.posicao]),
    fotos: Object.keys(fotosDaAvaliacao(a)).length,
    metodoAntigo: posicoes.some((p) => p.medidas.some((m) => temReferenciaAntiga(m.id, p.versaoDosPontos))),
    laudo: situacaoDoLaudo(a.laudo),
  };
}

export type Autoria = 'voce' | 'outro' | 'desconhecida';

/**
 * Quem fez a avaliação, do ponto de vista de quem está olhando. Só o autor das notas pode apagá-las (regra do banco): basta uma nota de
 * outro profissional para a avaliação ser "de outro". Sem a coluna nas notas, ou sem usuário, a autoria é desconhecida e a tela deixa
 * tentar; quem decide de verdade é a exclusão, que confere de novo antes de apagar qualquer coisa.
 */
export function autoriaDaAvaliacao(a: Pick<Avaliacao, 'sessao' | 'laudo'>, userId: string | undefined): Autoria {
  if (!userId) return 'desconhecida';
  const autores = [
    ...(a.sessao ? posicoesDaSessao(a.sessao).map((p) => p.terapeutaId) : []),
    a.laudo?.autorId,
  ].filter((x): x is string => typeof x === 'string' && x.length > 0);
  if (autores.length === 0) return 'desconhecida';
  return autores.every((x) => x === userId) ? 'voce' : 'outro';
}

export const nPosicoes = (n: number) => `${n} ${n === 1 ? 'posição' : 'posições'}`;

const FUSO = 'America/Sao_Paulo';
const horaDe = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit' });

/**
 * "25/12/2026 · 4 posições" de cada avaliação; quando outra cai no mesmo dia, entra a hora ("25/12/2026 às 14:30 · 4 posições") para
 * as duas não parecerem a mesma nas listas de escolha. Devolve o rótulo por id.
 */
export function rotulosDasAvaliacoes(itens: readonly { id: string; quando: string; posicoes: number }[]): Record<string, string> {
  const dias = itens.map((i) => dataDaSessao(i.quando));
  return Object.fromEntries(itens.map((i, k) => {
    const data = dias[k] || 'data não informada';
    const repetido = !!dias[k] && dias.filter((d) => d === dias[k]).length > 1;
    const quando = repetido ? `${data} às ${horaDe(i.quando)}` : data;
    return [i.id, i.posicoes > 0 ? `${quando} · ${nPosicoes(i.posicoes)}` : quando];
  }));
}

/** "12/03/2026 · 3 posições", ou só a data quando a avaliação não tem posições (restou o laudo). */
export function tituloDaAvaliacao(a: Avaliacao): string {
  const data = dataDaSessao(a.quando) || 'data não informada';
  const n = a.sessao ? posicoesDaSessao(a.sessao).length : 0;
  return n > 0 ? `${data} · ${nPosicoes(n)}` : data;
}

/** A linha pequena da avaliação na lista: as posições, se as fotos ficaram guardadas e se os pontos são do método antigo. */
export function sublinhaDaAvaliacao(r: ResumoDaAvaliacao): string {
  const partes: string[] = [];
  if (r.posicoes > 0) partes.push(listaDeNomes(r.nomes));
  else partes.push('Só o laudo: as medidas das posições não estão mais guardadas');
  if (r.posicoes > 0) partes.push(r.fotos === 0 ? 'sem foto guardada' : r.fotos >= r.posicoes ? 'fotos guardadas' : `${r.fotos} de ${r.posicoes} fotos guardadas`);
  if (r.metodoAntigo) partes.push('pontos do método antigo');
  return partes.join(' · ');
}

/** "Frente, costas, perfil direito e perfil esquerdo": os nomes das posições em uma frase. */
export function listaDeNomes(nomes: readonly string[]): string {
  const baixos = nomes.map((n, i) => (i === 0 ? n : n.charAt(0).toLowerCase() + n.slice(1)));
  if (baixos.length <= 1) return baixos.join('');
  return `${baixos.slice(0, -1).join(', ')} e ${baixos[baixos.length - 1]}`;
}
