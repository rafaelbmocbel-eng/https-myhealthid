import { describe, expect, it } from 'vitest';
import { calcularDeltasEvolucao, temNotaMyID100 } from '../../supabase/functions/_shared/evolucao-myid';

const nova = { myid_score: 43.5, score_d: 6, score_p: 5, score_r: 3, score_efi: 5, score_i: 2, score_n: 1, score_c: 4, score_e: null, score_f: null };

describe('variação entre avaliações MyID', () => {
  it('avaliação anterior do formato antigo (sem nota) não gera variação: antes dava +43,5', () => {
    const antiga = { myid_score: null, score_d: 3, score_p: 2, score_r: 5, score_efi: 1, score_i: 0, score_n: 0, score_c: 2, score_e: 1, score_f: 1 };
    const d = calcularDeltasEvolucao(nova, antiga);
    expect(d.delta_id_final).toBe(0);
    expect(Object.values(d).every((v) => v === 0)).toBe(true);
  });

  it('sem avaliação anterior: tudo zero', () => {
    expect(calcularDeltasEvolucao(nova, null).delta_id_final).toBe(0);
    expect(calcularDeltasEvolucao(nova, undefined).delta_d).toBe(0);
  });

  it('duas avaliações com nota: a variação é atual menos anterior, por dimensão', () => {
    const anterior = { ...nova, myid_score: 30, score_d: 8, score_p: 5, score_r: 2 };
    const d = calcularDeltasEvolucao(nova, anterior);
    expect(d.delta_id_final).toBeCloseTo(13.5);
    expect(d.delta_d).toBe(-2);
    expect(d.delta_p).toBe(0);
    expect(d.delta_r).toBe(1);
  });

  it('nota anterior 0 (pior possível) conta: é nota de verdade, não ausência', () => {
    const anterior = { ...nova, myid_score: 0 };
    expect(temNotaMyID100(anterior)).toBe(true);
    expect(calcularDeltasEvolucao(nova, anterior).delta_id_final).toBeCloseTo(43.5);
  });

  it('avaliação atual sem nota também não compara', () => {
    expect(calcularDeltasEvolucao({ ...nova, myid_score: null }, { ...nova, myid_score: 30 }).delta_id_final).toBe(0);
  });

  it('dimensão ausente conta como zero sem virar NaN', () => {
    const d = calcularDeltasEvolucao({ myid_score: 50 }, { myid_score: 40 });
    expect(d.delta_id_final).toBe(10);
    expect(d.delta_d).toBe(0);
  });
});
