import { supabase } from '@/integrations/supabase/client';
import { tabela } from '@/lib/dosagem/db';
import { nPosicoes, resumoDaAvaliacao, type Avaliacao, type SituacaoDoLaudo } from './avaliacoes';
import { BUCKET_EXAMES, TIPO_NOTA_LAUDO, caminhoDaFotoPostural, lerDadosDoLaudo } from './laudoPostural';
import { agruparPorSessao, dataDaSessao, lerDadosExtras, posicoesDaSessao } from './sessao';
import { VISTAS_DA_SESSAO } from './tiposSessao';

/*
 * Excluir uma avaliação postural: apaga de uma vez as notas das posições, a nota do laudo e as fotos com as marcações guardadas na pasta
 * privada do cliente. É definitivo (não há lixeira) e só o profissional que fez a avaliação pode apagar as notas (regra do banco).
 *
 * Ordem: confere quem fez → apaga as fotos e confere que a pasta ficou vazia → apaga todas as notas num comando só. As fotos vêm primeiro
 * porque, se algo falhar depois delas, a avaliação continua na lista e dá para tentar de novo; se as notas saíssem primeiro, uma foto que
 * não fosse apagada ficaria solta na pasta do cliente, sem nenhuma nota apontando para ela.
 */

/** Linha de `notas_prontuario` com o que a exclusão precisa. */
export interface NotaParaExcluir {
  id: string;
  created_at?: string;
  terapeuta_id?: string | null;
  referencia_id?: string | null;
  dados_extras: unknown;
}

export type ErroDaExclusao = 'sem_avaliacao' | 'avaliacao_de_outro' | 'fotos_nao_removidas' | 'falhou';

export interface ResumoDaExclusao {
  /** "21/12/2026"; vazio quando nenhuma data é válida. */
  data: string;
  posicoes: number;
  /** Fotos que as notas dizem ter guardadas. */
  fotos: number;
  laudo: SituacaoDoLaudo;
}

export interface PlanoDaExclusao {
  notasDasPosicoes: string[];
  notasDoLaudo: string[];
  /** Caminhos na pasta dos exames: os que as notas registram mais os quatro de sempre da sessão (apagar o que não existe não faz mal). */
  caminhosDasFotos: string[];
  resumo: ResumoDaExclusao;
}

export type ResultadoDaExclusao = { ok: true; notas: number; fotos: number } | { ok: false; erro: ErroDaExclusao };

const CAMINHO_SEGURO = (caminho: string, prefixo: string) => caminho.startsWith(prefixo) && !caminho.includes('..');

/**
 * As notas que pertencem à avaliação: a nota de análise é da avaliação quando o agrupamento do histórico a poria na mesma sessão
 * (`dados_extras.sessao.id`, ou o id da própria nota nas notas antigas), mesmo que a lista a esconda por não ter medida; o laudo é o que
 * aponta para a sessão. Excluir e arquivar tratam exatamente o mesmo conjunto.
 */
export function notasDaAvaliacao<T extends NotaParaExcluir>(sessaoId: string, analises: readonly T[], laudos: readonly T[]): { daSessao: T[]; doLaudo: T[] } {
  return {
    daSessao: analises.filter((n) => (lerDadosExtras(n.dados_extras).sessao?.id ?? n.id) === sessaoId),
    doLaudo: laudos.filter((n) => n.referencia_id === sessaoId || lerDadosDoLaudo(n.dados_extras)?.sessao_id === sessaoId),
  };
}

/** Separa o que a exclusão apaga (ver `notasDaAvaliacao`) e confere se quem pede pode apagar. Se qualquer nota for de outro profissional, nada é apagado. */
export function planejarExclusao(e: {
  pacienteId: string; sessaoId: string; userId: string | undefined;
  analises: readonly NotaParaExcluir[]; laudos: readonly NotaParaExcluir[];
}): { erro: ErroDaExclusao } | { plano: PlanoDaExclusao } {
  const { daSessao, doLaudo } = notasDaAvaliacao(e.sessaoId, e.analises, e.laudos);
  if (daSessao.length + doLaudo.length === 0) return { erro: 'sem_avaliacao' };
  if (!e.userId || [...daSessao, ...doLaudo].some((n) => n.terapeuta_id !== e.userId)) return { erro: 'avaliacao_de_outro' };

  const prefixo = `${e.pacienteId}/postural/${e.sessaoId}/`;
  const guardadas = new Set<string>();
  for (const n of daSessao) {
    const foto = lerDadosExtras(n.dados_extras).foto;
    if (foto && CAMINHO_SEGURO(foto, prefixo)) guardadas.add(foto);
  }
  for (const n of doLaudo) {
    for (const caminho of Object.values(lerDadosDoLaudo(n.dados_extras)?.fotos ?? {})) {
      if (typeof caminho === 'string' && CAMINHO_SEGURO(caminho, prefixo)) guardadas.add(caminho);
    }
  }
  const caminhos = new Set<string>([...VISTAS_DA_SESSAO.map((p) => caminhoDaFotoPostural(e.pacienteId, e.sessaoId, p)), ...guardadas]);

  const sessao = agruparPorSessao(daSessao.map((n) => ({ id: n.id, created_at: n.created_at ?? '', dados_extras: n.dados_extras }))).find((s) => s.id === e.sessaoId);
  const laudos = doLaudo.map((n) => lerDadosDoLaudo(n.dados_extras));
  const laudo: SituacaoDoLaudo = doLaudo.length === 0 ? 'sem' : laudos.some((l) => l?.liberado) ? 'liberado' : 'em_revisao';
  const data = sessao ? dataDaSessao(sessao.iniciadaEm) : dataDaSessao(doLaudo[0]?.created_at ?? '');
  return {
    plano: {
      notasDasPosicoes: daSessao.map((n) => n.id),
      notasDoLaudo: doLaudo.map((n) => n.id),
      caminhosDasFotos: [...caminhos],
      resumo: { data, posicoes: sessao ? posicoesDaSessao(sessao).length : 0, fotos: guardadas.size, laudo },
    },
  };
}

/**
 * A avaliação a que uma nota do prontuário pertence, quando é nota de posição por foto ou o laudo postural. As outras (vídeo, análise livre,
 * o resto do prontuário) não têm avaliação: devolve null e o registro continua sendo apagado sozinho.
 */
export function sessaoDaNota(n: { id: string; tipo: string; referencia_id?: string | null; dados_extras: unknown }): string | null {
  if (n.tipo === 'analise_angular') {
    const dados = lerDadosExtras(n.dados_extras);
    return dados.posicao ? (dados.sessao?.id ?? n.id) : null;
  }
  if (n.tipo === TIPO_NOTA_LAUDO) return lerDadosDoLaudo(n.dados_extras)?.sessao_id ?? n.referencia_id ?? null;
  return null;
}

/** O que a pergunta de confirmação diz, a partir da avaliação como a lista a mostra. */
export function resumoParaExcluir(a: Avaliacao): ResumoDaExclusao {
  const r = resumoDaAvaliacao(a);
  return { data: dataDaSessao(a.quando), posicoes: r.posicoes, fotos: r.fotos, laudo: r.laudo };
}

const juntarEmFrase = (itens: readonly string[]) => (itens.length <= 1 ? itens.join('') : `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`);

/** Pergunta e aviso da confirmação: diz o que vai sumir, sem prometer o que a avaliação não tem. */
export function textoDaExclusao(r: ResumoDaExclusao): { titulo: string; texto: string; avisoDoLaudo: string | null } {
  const quando = r.data ? ` de ${r.data}` : '';
  const itens: string[] = [];
  if (r.posicoes > 0) itens.push(r.posicoes === 1 ? 'as medidas da posição' : `as medidas das ${r.posicoes} posições`);
  if (r.fotos > 0) itens.push(r.fotos === 1 ? 'a foto com as marcações' : `as ${r.fotos} fotos com as marcações`);
  if (r.laudo !== 'sem') itens.push(`o laudo (${r.laudo === 'liberado' ? 'já liberado ao cliente' : 'ainda em revisão'})`);
  return {
    titulo: r.posicoes > 0 ? `Excluir a avaliação${quando} (${nPosicoes(r.posicoes)})?` : `Excluir a avaliação${quando}?`,
    texto: `${itens.length ? `Vai apagar ${juntarEmFrase(itens)}.` : 'Vai apagar tudo o que foi guardado desta avaliação.'} Não dá para desfazer.`,
    avisoDoLaudo: r.laudo === 'liberado' ? 'O laudo já foi liberado: o cliente deixa de vê-lo no app.' : null,
  };
}

export const MOTIVO_DE_NAO_EXCLUIR = 'Só quem fez a avaliação pode excluir. Esta foi feita por outro profissional da equipe.';

export const TEXTO_DO_ERRO_DA_EXCLUSAO: Record<ErroDaExclusao, string> = {
  sem_avaliacao: 'Esta avaliação já não existe. A lista foi atualizada.',
  avaliacao_de_outro: MOTIVO_DE_NAO_EXCLUIR,
  fotos_nao_removidas: 'Não consegui apagar as fotos desta avaliação, então nada foi excluído. Tente de novo.',
  falhou: 'Não consegui excluir a avaliação. Confira a conexão e tente de novo.',
};

const COLUNAS = 'id, created_at, terapeuta_id, referencia_id, dados_extras';

async function lerNotas(consulta: PromiseLike<{ data: unknown; error: unknown }>): Promise<NotaParaExcluir[]> {
  const { data, error } = await consulta;
  if (error) throw error;
  return (Array.isArray(data) ? data : []) as NotaParaExcluir[];
}

/** Lê as notas da avaliação direto do banco: as das posições (pela sessão ou, nas antigas, pelo id da nota) e a do laudo. */
export async function lerNotasDaAvaliacao(pacienteId: string, sessaoId: string) {
  const deAnalise = () => tabela('notas_prontuario').select(COLUNAS).eq('paciente_id', pacienteId).eq('tipo', 'analise_angular');
  const [porSessao, porId, laudos] = await Promise.all([
    lerNotas(deAnalise().eq('referencia_id', sessaoId)),
    lerNotas(deAnalise().eq('id', sessaoId)),
    lerNotas(tabela('notas_prontuario').select(COLUNAS).eq('paciente_id', pacienteId).eq('tipo', TIPO_NOTA_LAUDO).eq('referencia_id', sessaoId)),
  ]);
  const unicas = new Map(porSessao.concat(porId).map((n) => [n.id, n]));
  return { analises: [...unicas.values()], laudos };
}

/** Pasta onde o app guarda as fotos de uma avaliação; some quando a última foto é apagada. */
const pastaDasFotos = (pacienteId: string, sessaoId: string) => `${pacienteId}/postural/${sessaoId}`;

export async function excluirAvaliacaoPostural(e: { pacienteId: string; sessaoId: string; userId: string | undefined }): Promise<ResultadoDaExclusao> {
  if (!e.pacienteId || !e.sessaoId || !e.userId) return { ok: false, erro: 'falhou' };
  try {
    const { analises, laudos } = await lerNotasDaAvaliacao(e.pacienteId, e.sessaoId);
    const planejado = planejarExclusao({ ...e, analises, laudos });
    if ('erro' in planejado) return { ok: false, erro: planejado.erro };
    const { plano } = planejado;

    const armazem = supabase.storage.from(BUCKET_EXAMES);
    const { data: removidas, error: erroAoRemover } = await armazem.remove(plano.caminhosDasFotos);
    if (erroAoRemover) return { ok: false, erro: 'fotos_nao_removidas' };
    // A remoção não avisa quando a regra de acesso impede apagar uma foto: só olhar a pasta de novo mostra se sobrou alguma.
    const { data: restantes, error: erroAoListar } = await armazem.list(pastaDasFotos(e.pacienteId, e.sessaoId));
    if (erroAoListar || (restantes ?? []).some((f) => !f.name.startsWith('.'))) return { ok: false, erro: 'fotos_nao_removidas' };

    const ids = [...plano.notasDoLaudo, ...plano.notasDasPosicoes];
    const { data: apagadas, error: erroAoApagar } = await tabela('notas_prontuario').delete().eq('paciente_id', e.pacienteId).in('id', ids).select('id');
    if (erroAoApagar || (Array.isArray(apagadas) ? apagadas.length : 0) !== ids.length) return { ok: false, erro: 'falhou' };
    return { ok: true, notas: ids.length, fotos: removidas?.length ?? 0 };
  } catch {
    // Sem rede ou o banco recusou a consulta: nada foi apagado depois do ponto da falha, e a avaliação continua na lista para nova tentativa.
    return { ok: false, erro: 'falhou' };
  }
}
