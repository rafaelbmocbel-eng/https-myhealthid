import { tabela } from '@/lib/dosagem/db';
import { arquivadaDesde, comMarcaDeArquivo, lerMarcaDeArquivo, semMarcaDeArquivo } from './arquivada';
import { situacaoDoLaudo, type Avaliacao } from './avaliacoes';
import { lerNotasDaAvaliacao, notasDaAvaliacao, type NotaParaExcluir } from './excluirAvaliacao';
import { dataDaSessao } from './sessao';

/*
 * Arquivar uma avaliação postural: ela sai das listas, da comparação e da evolução, mas nada é apagado (as medidas, as fotos e o laudo
 * continuam guardados, e o registro cronológico do prontuário continua mostrando as notas). Restaurar desfaz. Não mexe no que o cliente vê.
 *
 * A marca (`arquivada`, ver ./arquivada) vai no `dados_extras` de TODAS as notas da avaliação, e a avaliação conta como arquivada se
 * qualquer uma tiver a marca. Só o profissional que fez a avaliação pode mudar as notas (regra do banco, a mesma da exclusão): se qualquer
 * nota for de outro profissional, nada é alterado. Se uma gravação falhar, as que já tinham sido feitas voltam ao que eram.
 */

export type AcaoDeArquivo = 'arquivar' | 'restaurar';
export type ErroDoArquivamento = 'sem_avaliacao' | 'avaliacao_de_outro' | 'falhou';

/** Uma nota a regravar: `antes` é o `dados_extras` como estava (para desfazer se outra gravação falhar). */
export interface AlteracaoDeNota {
  id: string;
  antes: unknown;
  depois: Record<string, unknown>;
}

export type ResultadoDoArquivamento = { ok: true; notas: number } | { ok: false; erro: ErroDoArquivamento };

/**
 * Decide o que regravar. Arquivar marca só as notas que ainda não têm a marca (repetir não muda a data de quem já arquivou) e restaurar
 * tira a marca só das que têm; uma avaliação que já está no estado pedido não tem nada a regravar.
 */
export function planejarArquivamento(e: {
  sessaoId: string; userId: string | undefined; acao: AcaoDeArquivo; agora: string;
  analises: readonly NotaParaExcluir[]; laudos: readonly NotaParaExcluir[];
}): { erro: ErroDoArquivamento } | { alteracoes: AlteracaoDeNota[] } {
  const { daSessao, doLaudo } = notasDaAvaliacao(e.sessaoId, e.analises, e.laudos);
  const notas = [...daSessao, ...doLaudo];
  if (notas.length === 0) return { erro: 'sem_avaliacao' };
  const userId = e.userId;
  if (!userId || notas.some((n) => n.terapeuta_id !== userId)) return { erro: 'avaliacao_de_outro' };

  if (e.acao === 'restaurar') {
    return {
      alteracoes: notas.filter((n) => lerMarcaDeArquivo(n.dados_extras)).map((n) => ({ id: n.id, antes: n.dados_extras, depois: semMarcaDeArquivo(n.dados_extras) })),
    };
  }
  const em = arquivadaDesde(notas.map((n) => lerMarcaDeArquivo(n.dados_extras))) ?? e.agora;
  return {
    alteracoes: notas.filter((n) => !lerMarcaDeArquivo(n.dados_extras))
      .map((n) => ({ id: n.id, antes: n.dados_extras, depois: comMarcaDeArquivo(n.dados_extras, { em, por: userId }) })),
  };
}

/** O que o aviso depois de arquivar ou restaurar diz, a partir da avaliação como a lista a mostra. */
export function textoDoArquivo(a: Avaliacao, acao: AcaoDeArquivo): { titulo: string; descricao: string | null } {
  const data = dataDaSessao(a.quando);
  const quando = data ? ` de ${data}` : '';
  if (acao === 'restaurar') return { titulo: `Avaliação${quando} restaurada.`, descricao: null };
  return {
    titulo: `Avaliação${quando} arquivada.`,
    descricao: situacaoDoLaudo(a.laudo) === 'liberado' ? 'O cliente continua vendo o laudo que você liberou.' : null,
  };
}

export const MOTIVO_DE_NAO_ARQUIVAR = 'Só quem fez a avaliação pode arquivar ou excluir. Esta foi feita por outro profissional da equipe.';
export const MOTIVO_DE_NAO_RESTAURAR = 'Só quem fez a avaliação pode restaurar ou excluir. Esta foi feita por outro profissional da equipe.';

export const TEXTO_DO_ERRO_DO_ARQUIVO: Record<AcaoDeArquivo, Record<ErroDoArquivamento, string>> = {
  arquivar: {
    sem_avaliacao: 'Esta avaliação já não existe. A lista foi atualizada.',
    avaliacao_de_outro: MOTIVO_DE_NAO_ARQUIVAR,
    falhou: 'Não consegui arquivar a avaliação. Confira a conexão e tente de novo.',
  },
  restaurar: {
    sem_avaliacao: 'Esta avaliação já não existe. A lista foi atualizada.',
    avaliacao_de_outro: MOTIVO_DE_NAO_RESTAURAR,
    falhou: 'Não consegui restaurar a avaliação. Confira a conexão e tente de novo.',
  },
};

const agoraEmIso = () => new Date().toISOString();

/** Regrava o `dados_extras` de uma nota; false quando nenhuma linha casou (o banco não trata isso como erro) ou a gravação falhou. */
async function gravarDadosExtras(pacienteId: string, id: string, dados: unknown): Promise<boolean> {
  try {
    const { data, error } = await tabela('notas_prontuario').update({ dados_extras: dados }).eq('id', id).eq('paciente_id', pacienteId).select('id');
    return !error && Array.isArray(data) && data.length === 1;
  } catch {
    // Sem rede no meio da gravação: conta como nota não gravada, e o conjunto volta ao que era.
    return false;
  }
}

/** Arquiva ou restaura a avaliação inteira. Repetir o mesmo pedido é seguro: já estando no estado pedido, nada é regravado. */
export async function alterarArquivoDaAvaliacao(e: {
  pacienteId: string; sessaoId: string; userId: string | undefined; acao: AcaoDeArquivo; agora?: () => string;
}): Promise<ResultadoDoArquivamento> {
  if (!e.pacienteId || !e.sessaoId || !e.userId) return { ok: false, erro: 'falhou' };
  try {
    const { analises, laudos } = await lerNotasDaAvaliacao(e.pacienteId, e.sessaoId);
    const planejado = planejarArquivamento({ sessaoId: e.sessaoId, userId: e.userId, acao: e.acao, agora: (e.agora ?? agoraEmIso)(), analises, laudos });
    if ('erro' in planejado) return { ok: false, erro: planejado.erro };
    const { alteracoes } = planejado;

    const gravadas = await Promise.all(alteracoes.map(async (a) => ({ a, ok: await gravarDadosExtras(e.pacienteId, a.id, a.depois) })));
    if (gravadas.every((g) => g.ok)) return { ok: true, notas: alteracoes.length };
    await Promise.all(gravadas.filter((g) => g.ok).map((g) => gravarDadosExtras(e.pacienteId, g.a.id, g.a.antes)));
    return { ok: false, erro: 'falhou' };
  } catch {
    // Sem rede ou o banco recusou a leitura: nada foi regravado, e a avaliação continua onde estava.
    return { ok: false, erro: 'falhou' };
  }
}
