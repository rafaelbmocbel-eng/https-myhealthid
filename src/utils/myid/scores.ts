// Extrai os scores por dimensão (D, R, P, AF, …) de um resultado_processado.
// O formato variou entre gerações do wizard/motor: o atual grava
// component_scores, versões antigas usaram componentScores ou scores —
// ler só um deles fazia o app achar que o MyID não existia.
export function scoresDoResultado(resultado: unknown): Record<string, number> | null {
  const r = resultado as any;
  const cs = r?.scores || r?.component_scores || r?.componentScores;
  if (cs && typeof cs === 'object' && Object.keys(cs).length > 0) return cs;
  return null;
}

const ALERTAS_DO_CALCULO = ['weight_loss', 'fever', 'night_pain', 'incontinence', 'progressive', 'neuropathy'] as const;

// Quantos sinais de alerta entraram no cálculo da nota (cada um tira pontos).
// Lê os mesmos seis que o cálculo usa; se o resultado só guardou a lista de
// avisos (formato mais antigo), usa o tamanho dela.
type ResultadoComAlertas = {
  red_flags_details?: Record<string, unknown>;
  redFlagsDetails?: Record<string, unknown>;
  red_flag_alerts?: unknown;
  redFlagAlerts?: unknown;
};

export function contarAlertasAtivos(resultado: unknown): number {
  const r = (resultado ?? {}) as ResultadoComAlertas;
  const detalhes = r.red_flags_details ?? r.redFlagsDetails;
  if (detalhes && typeof detalhes === 'object') {
    return ALERTAS_DO_CALCULO.filter((k) => detalhes[k] === true).length;
  }
  const lista = r.red_flag_alerts ?? r.redFlagAlerts;
  return Array.isArray(lista) ? lista.length : 0;
}
