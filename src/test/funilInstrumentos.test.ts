import { describe, expect, it } from 'vitest';
import {
  LIMITE_FUNIL,
  dividirFunil,
  instrumentosRecomendados,
  ordenarFunil,
} from '@/lib/instrumentosClinicos';

const TUDO_BEM = { D: 1, EFI: 9, P: 1, I: 1, R: 9, C: 9, AF: 9, HID: 9, NUT: 9, ERG: 9, N: 1 };

describe('ordenarFunil', () => {
  it('segurança e metas primeiro; clínicos do mais para o menos grave', () => {
    const scores = { ...TUDO_BEM, D: 9, P: 6, R: 4, AF: 5 };
    const ids = instrumentosRecomendados(scores);
    expect(ordenarFunil(ids, scores)).toEqual(['parq', 'psfs', 'sbst', 'nmq', 'isi', 'phq4', 'pss10', 'ipaq']);
  });

  it('empate mantém a ordem recebida', () => {
    const scores = { ...TUDO_BEM, P: 7, I: 7 };
    expect(ordenarFunil(['phq4', 'pss10'], scores)).toEqual(['phq4', 'pss10']);
    expect(ordenarFunil(['pss10', 'phq4'], scores)).toEqual(['pss10', 'phq4']);
  });

  it('sem notas, não quebra e mantém a ordem', () => {
    expect(ordenarFunil(['parq', 'psfs'], null)).toEqual(['parq', 'psfs']);
  });
});

describe('dividirFunil', () => {
  const scores = { ...TUDO_BEM, D: 9, P: 8, R: 3, AF: 2, C: 4 };
  const todos = instrumentosRecomendados(scores);

  it('mostra no máximo LIMITE_FUNIL por vez e deixa o resto para depois', () => {
    const { agora, depois, respondidos } = dividirFunil(todos, new Set(), scores);
    expect(LIMITE_FUNIL).toBe(3);
    expect(agora).toHaveLength(LIMITE_FUNIL);
    expect(agora).toEqual(['parq', 'psfs', 'sbst']);
    expect(agora.length + depois.length).toBe(todos.length);
    expect(respondidos).toEqual([]);
  });

  it('o que já foi respondido sai da fila e libera o próximo', () => {
    const { agora, depois, respondidos } = dividirFunil(todos, new Set(['parq', 'psfs']), scores);
    expect(respondidos).toEqual(['parq', 'psfs']);
    expect(agora).toHaveLength(LIMITE_FUNIL);
    expect(agora).not.toContain('parq');
    expect([...agora, ...depois].sort()).toEqual(todos.filter((id) => id !== 'parq' && id !== 'psfs').sort());
  });

  it('tudo respondido: nada pendente', () => {
    const { agora, depois, respondidos } = dividirFunil(todos, new Set(todos), scores);
    expect(agora).toEqual([]);
    expect(depois).toEqual([]);
    expect(respondidos).toHaveLength(todos.length);
  });

  it('cliente sem nenhuma dimensão em alerta recebe só PAR-Q+ e PSFS', () => {
    const { agora, depois } = dividirFunil(instrumentosRecomendados(TUDO_BEM), new Set(), TUDO_BEM);
    expect(agora).toEqual(['parq', 'psfs']);
    expect(depois).toEqual([]);
  });
});
