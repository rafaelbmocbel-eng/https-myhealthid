/**
 * MCID (diferença mínima clinicamente importante) adotada para o MyID-100.
 * Variações menores que isto entre avaliações não devem ser lidas como melhora
 * ou piora real — podem refletir apenas variabilidade da resposta do paciente.
 */
export const MCID_MYID = 8;

export function classificarVariacao(delta: number): { significativa: boolean; direcao: 'melhora' | 'piora' | 'estavel' } {
  if (Math.abs(delta) < MCID_MYID) return { significativa: false, direcao: 'estavel' };
  return { significativa: true, direcao: delta > 0 ? 'melhora' : 'piora' };
}

interface VariacaoDeAvaliacao {
  numero_avaliacao: number;
  delta_id_final: number | null;
}

/**
 * Detecta platô terapêutico: as últimas `janela` avaliações não apresentaram
 * variação clinicamente significativa frente à anterior, sinalizando que a
 * conduta atual pode precisar de revisão.
 */
export function detectarEstagnacao(evolucoes: VariacaoDeAvaliacao[], janela = 3): boolean {
  const sorted = [...evolucoes].sort((a, b) => a.numero_avaliacao - b.numero_avaliacao);
  if (sorted.length < janela) return false;
  const ultimas = sorted.slice(-janela);
  return ultimas.every(ev => ev.delta_id_final != null && Math.abs(Number(ev.delta_id_final)) < MCID_MYID);
}
