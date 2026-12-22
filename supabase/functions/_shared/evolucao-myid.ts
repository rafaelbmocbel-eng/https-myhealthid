// Variação entre duas avaliações MyID, gravada em evolucao_paciente.
// Só compara notas do MyID-100: uma avaliação do formato antigo não tem
// myid_score (ID Final, escala 0–50) e contava como zero, o que gerava
// "melhoras" falsas (ex.: +43,5 pontos na primeira avaliação nova).

export interface NotasDaAvaliacao {
  score_e?: number | null;
  score_p?: number | null;
  score_c?: number | null;
  score_f?: number | null;
  score_d?: number | null;
  score_r?: number | null;
  score_efi?: number | null;
  score_i?: number | null;
  score_n?: number | null;
  myid_score?: number | null;
}

export interface DeltasDaEvolucao {
  delta_e: number;
  delta_p: number;
  delta_c: number;
  delta_f: number;
  delta_d: number;
  delta_r: number;
  delta_efi: number;
  delta_i: number;
  delta_n: number;
  delta_id_final: number;
}

const SEM_VARIACAO: DeltasDaEvolucao = {
  delta_e: 0, delta_p: 0, delta_c: 0, delta_f: 0,
  delta_d: 0, delta_r: 0, delta_efi: 0, delta_i: 0, delta_n: 0, delta_id_final: 0,
};

export function temNotaMyID100(a: NotasDaAvaliacao | null | undefined): a is NotasDaAvaliacao {
  return !!a && a.myid_score !== null && a.myid_score !== undefined;
}

export function calcularDeltasEvolucao(
  atual: NotasDaAvaliacao,
  anterior: NotasDaAvaliacao | null | undefined,
): DeltasDaEvolucao {
  if (!temNotaMyID100(anterior) || !temNotaMyID100(atual)) return { ...SEM_VARIACAO };
  const d = (a?: number | null, b?: number | null) => (a ?? 0) - (b ?? 0);
  return {
    delta_e: d(atual.score_e, anterior.score_e),
    delta_p: d(atual.score_p, anterior.score_p),
    delta_c: d(atual.score_c, anterior.score_c),
    delta_f: d(atual.score_f, anterior.score_f),
    delta_d: d(atual.score_d, anterior.score_d),
    delta_r: d(atual.score_r, anterior.score_r),
    delta_efi: d(atual.score_efi, anterior.score_efi),
    delta_i: d(atual.score_i, anterior.score_i),
    delta_n: d(atual.score_n, anterior.score_n),
    delta_id_final: d(atual.myid_score, anterior.myid_score),
  };
}
