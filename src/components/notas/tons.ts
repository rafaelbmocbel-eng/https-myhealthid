import type { SituacaoDaNota } from '@/lib/notasFiscais/tipos';

/** Cores de cada situação, iguais na etiqueta, na barra do total e na legenda. */
export const TOM_DA_SITUACAO: Record<SituacaoDaNota, { caixa: string; ponto: string }> = {
  falta: { caixa: 'bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200', ponto: 'bg-amber-500' },
  emitida: { caixa: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-200', ponto: 'bg-emerald-600' },
  nao_precisa: { caixa: 'bg-slate-100 text-slate-700 dark:bg-slate-500/20 dark:text-slate-200', ponto: 'bg-slate-400' },
};
