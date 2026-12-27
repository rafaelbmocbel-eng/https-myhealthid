/*
 * Marca de "avaliação arquivada". Arquivar esconde a avaliação das listas, da comparação e da evolução do profissional sem apagar nada.
 * A marca fica dentro do `dados_extras` de cada nota da avaliação (as posições e o laudo), como `arquivada: { em, por }`: não há coluna
 * nova no banco. A avaliação conta como arquivada quando QUALQUER uma das suas notas tem a marca, assim uma posição salva depois de
 * arquivar não desarquiva a avaliação. Funções puras: sem React nem Supabase.
 */

export const CHAVE_DA_MARCA = 'arquivada';

export interface MarcaDeArquivo {
  /** ISO de quando foi arquivada. */
  em: string;
  /** Quem arquivou (só quem fez a avaliação pode). */
  por?: string;
}

const ehObjeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Lê a marca de um `dados_extras` de qualquer jeito que venha; null quando a nota não está arquivada. */
export function lerMarcaDeArquivo(dadosExtras: unknown): MarcaDeArquivo | null {
  if (!ehObjeto(dadosExtras)) return null;
  const m = dadosExtras[CHAVE_DA_MARCA];
  if (!ehObjeto(m) || typeof m.em !== 'string' || !m.em.trim()) return null;
  return { em: m.em, ...(typeof m.por === 'string' && m.por ? { por: m.por } : {}) };
}

/** O `dados_extras` com a marca; tudo o mais fica como estava. */
export function comMarcaDeArquivo(dadosExtras: unknown, marca: MarcaDeArquivo): Record<string, unknown> {
  return { ...(ehObjeto(dadosExtras) ? dadosExtras : {}), [CHAVE_DA_MARCA]: { ...marca } };
}

/** O `dados_extras` sem a marca; tudo o mais fica como estava. */
export function semMarcaDeArquivo(dadosExtras: unknown): Record<string, unknown> {
  const resto = { ...(ehObjeto(dadosExtras) ? dadosExtras : {}) };
  delete resto[CHAVE_DA_MARCA];
  return resto;
}

const instante = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
};

/**
 * Quando a avaliação foi arquivada, a partir das marcas das suas notas: a mais antiga que tenha data válida (uma nota salva depois não
 * muda o dia em que a pessoa arquivou). Sem nenhuma marca, null. Marca com data ilegível ainda conta como arquivada.
 */
export function arquivadaDesde(marcas: ReadonlyArray<MarcaDeArquivo | null | undefined>): string | null {
  const presentes = marcas.filter((m): m is MarcaDeArquivo => !!m);
  if (presentes.length === 0) return null;
  let melhor: { em: string; t: number } | null = null;
  for (const m of presentes) {
    const t = instante(m.em);
    if (t !== null && (!melhor || t < melhor.t)) melhor = { em: m.em, t };
  }
  return melhor?.em ?? presentes[0].em;
}
