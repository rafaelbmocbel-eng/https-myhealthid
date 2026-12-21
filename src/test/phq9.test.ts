import { describe, expect, it } from 'vitest';
import {
  AGUARDANDO_LIBERACAO,
  CLASSIFICACAO_LABEL,
  INSTRUMENTOS,
  instrumentosRecomendados,
  perguntasVisiveis,
  phq4IndicaHumor,
  valoresDasRespostas,
} from '@/lib/instrumentosClinicos';
import { montarMapa } from '@/utils/myid/mapaCliente';

const phq9 = INSTRUMENTOS.phq9;
const TUDO_BEM = { D: 1, EFI: 9, P: 1, I: 1, R: 9, C: 9, AF: 9, HID: 9, NUT: 9, ERG: 9, N: 1 };
const PHQ4_HUMOR = { escore: 7, respostas: { valores: { q1: 2, q2: 2, q3: 2, q4: 1 } } };

const todas = (v: number) => Object.fromEntries(['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9'].map((k) => [k, v]));

describe('PHQ-9: texto oficial', () => {
  it('tem as 9 perguntas da versão oficial em português do Brasil e a pergunta de dificuldade', () => {
    expect(phq9.perguntas.map((p) => p.id)).toEqual(['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9', 'q10']);
    expect(phq9.perguntas[0].texto).toBe('Pouco interesse ou pouco prazer em fazer as coisas');
    expect(phq9.perguntas[8].texto).toBe('Pensar em se ferir de alguma maneira ou que seria melhor estar morto/a');
    expect(phq9.instrucao).toContain('Durante as últimas 2 semanas');
  });

  it('as nove perguntas usam as mesmas quatro respostas de 0 a 3', () => {
    for (const p of phq9.perguntas.slice(0, 9)) {
      expect(p.opcoes.map((o) => o.rotulo)).toEqual(['Nenhuma vez', 'Vários dias', 'Mais da metade dos dias', 'Quase todos os dias']);
      expect(p.opcoes.map((o) => o.valor)).toEqual([0, 1, 2, 3]);
    }
  });

  it('a pergunta de dificuldade tem as quatro respostas oficiais', () => {
    expect(phq9.perguntas[9].opcoes.map((o) => o.rotulo)).toEqual([
      'Nenhuma dificuldade', 'Alguma dificuldade', 'Muita dificuldade', 'Extrema dificuldade',
    ]);
  });

  it('não usa a palavra "clínica" nem texto de diagnóstico', () => {
    const tudo = [phq9.descricao, phq9.instrucao, ...phq9.perguntas.map((p) => p.texto)].join(' ').toLowerCase();
    expect(tudo).not.toContain('clínica');
    expect(phq9.descricao).toContain('não um diagnóstico');
  });
});

describe('PHQ-9: pontuação', () => {
  const nota = (total: number) => {
    // distribui o total entre as nove perguntas, no máximo 3 em cada
    const r: Record<string, number> = {};
    let resto = total;
    for (const k of ['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9']) {
      r[k] = Math.min(3, resto);
      resto -= r[k];
    }
    return phq9.pontuar(r);
  };

  it('soma as nove perguntas, de 0 a 27', () => {
    expect(phq9.escoreMax).toBe(27);
    expect(nota(0).escore).toBe(0);
    expect(phq9.pontuar(todas(3)).escore).toBe(27);
  });

  it.each([
    [0, 'humor_minimo'], [4, 'humor_minimo'],
    [5, 'humor_leve'], [9, 'humor_leve'],
    [10, 'humor_moderado'], [14, 'humor_moderado'],
    [15, 'humor_mod_grave'], [19, 'humor_mod_grave'],
    [20, 'humor_grave'], [27, 'humor_grave'],
  ])('total %i fica na faixa %s do manual', (total, faixa) => {
    expect(nota(total).classificacao).toBe(faixa);
  });

  it('a pergunta de dificuldade não entra na soma', () => {
    expect(phq9.pontuar({ ...todas(1), q10: 3 }).escore).toBe(9);
  });

  it('toda faixa tem um nome em português para a tela', () => {
    for (const f of ['humor_minimo', 'humor_leve', 'humor_moderado', 'humor_mod_grave', 'humor_grave']) {
      expect(CLASSIFICACAO_LABEL[f]).toBeTruthy();
    }
  });
});

describe('PHQ-9: pergunta de dificuldade só aparece com sintomas', () => {
  it('sem nenhuma resposta ou com tudo zero, só as nove perguntas', () => {
    expect(perguntasVisiveis(phq9, {})).toHaveLength(9);
    expect(perguntasVisiveis(phq9, todas(0))).toHaveLength(9);
  });

  it('qualquer resposta acima de zero mostra a décima', () => {
    expect(perguntasVisiveis(phq9, { ...todas(0), q9: 1 }).map((p) => p.id)).toContain('q10');
    expect(perguntasVisiveis(phq9, { q4: 2 }).map((p) => p.id)).toContain('q10');
  });

  it('instrumentos sem pergunta condicional mostram tudo', () => {
    expect(perguntasVisiveis(INSTRUMENTOS.phq4, {})).toHaveLength(INSTRUMENTOS.phq4.perguntas.length);
  });

  it('valoresDasRespostas converte o índice da opção no valor e ignora o que não foi respondido', () => {
    expect(valoresDasRespostas(phq9, { q1: 2, q9: 3 })).toEqual({ q1: 2, q9: 3 });
    expect(valoresDasRespostas(phq9, { q1: 9 })).toEqual({});
  });
});

describe('PHQ-9: segundo passo depois do PHQ-4', () => {
  it('o PHQ-4 indica humor com total 6 ou mais, ou com as duas perguntas de humor somando 3 ou mais', () => {
    expect(phq4IndicaHumor({ escore: 6 })).toBe(true);
    expect(phq4IndicaHumor({ escore: 3, respostas: { valores: { q1: 2, q2: 1 } } })).toBe(true);
    expect(phq4IndicaHumor({ escore: 5, respostas: { valores: { q1: 1, q2: 1 } } })).toBe(false);
    expect(phq4IndicaHumor({ escore: 2 })).toBe(false);
  });

  it('sem PHQ-4 ou com dados estranhos, não indica', () => {
    expect(phq4IndicaHumor(null)).toBe(false);
    expect(phq4IndicaHumor(undefined)).toBe(false);
    expect(phq4IndicaHumor({ escore: null, respostas: 'texto' })).toBe(false);
    expect(phq4IndicaHumor({ escore: Number.NaN, respostas: { valores: { q1: 'x' } } })).toBe(false);
  });

  it('liberado: o PHQ-9 entra depois do PHQ-4 e o PHQ-4 continua na lista', () => {
    const ids = instrumentosRecomendados({ ...TUDO_BEM, P: 8 }, { phq4: PHQ4_HUMOR, incluirAguardandoLiberacao: true });
    expect(ids).toContain('phq4');
    expect(ids).toContain('phq9');
    expect(ids.indexOf('phq9')).toBeGreaterThan(ids.indexOf('phq4'));
  });

  it('sem PHQ-4 respondido, o PHQ-9 não é oferecido (o funil começa no MyID e no PHQ-4)', () => {
    const ids = instrumentosRecomendados({ ...TUDO_BEM, P: 8 }, { incluirAguardandoLiberacao: true });
    expect(ids).toContain('phq4');
    expect(ids).not.toContain('phq9');
  });

  it('PHQ-4 sem sinal de humor: o PHQ-9 não é oferecido', () => {
    const ids = instrumentosRecomendados({ ...TUDO_BEM, P: 8 }, {
      phq4: { escore: 2, respostas: { valores: { q1: 0, q2: 1 } } }, incluirAguardandoLiberacao: true,
    });
    expect(ids).not.toContain('phq9');
  });

  it('PHQ-9 já respondido continua na lista, mesmo que um PHQ-4 novo dê normal', () => {
    const ids = instrumentosRecomendados(TUDO_BEM, {
      phq4: { escore: 0 }, respondidos: new Set(['phq9']), incluirAguardandoLiberacao: true,
    });
    expect(ids).toContain('phq9');
  });
});

describe('PHQ-9: liberado para os clientes (21/12/2026)', () => {
  it('não está mais na lista de aguardando liberação', () => {
    expect(AGUARDANDO_LIBERACAO.has('phq9')).toBe(false);
  });

  it('por padrão, o PHQ-4 com humor rebaixado já leva ao PHQ-9, depois do PHQ-4', () => {
    const ids = instrumentosRecomendados({ ...TUDO_BEM, P: 8 }, { phq4: PHQ4_HUMOR });
    expect(ids).toContain('phq4');
    expect(ids.indexOf('phq9')).toBeGreaterThan(ids.indexOf('phq4'));
  });

  it('sem PHQ-4 respondido, o PHQ-9 não é oferecido', () => {
    expect(instrumentosRecomendados({ ...TUDO_BEM, P: 8 })).not.toContain('phq9');
  });

  it('a lista sem contexto continua a mesma de antes', () => {
    expect(instrumentosRecomendados(TUDO_BEM)).toEqual(['parq', 'psfs']);
    expect(instrumentosRecomendados(null)).toEqual(['parq', 'psfs']);
  });
});

describe('PHQ-9 no mapa do cliente', () => {
  const q = (classificacao: string, escore: number) => ({ instrumento: 'phq9', classificacao, escore, respostas: undefined });
  const mente = (classificacao: string, escore: number) =>
    montarMapa({ scores: TUDO_BEM, alertasMarcados: false, questionarios: [q(classificacao, escore)] })
      ?.eixos.find((e) => e.id === 'mente')?.nivel;

  it('mínimo e leve não mudam o eixo da mente', () => {
    expect(mente('humor_minimo', 2)).toBe('verde');
    expect(mente('humor_leve', 7)).toBe('verde');
  });

  it('moderado deixa amarelo; moderadamente grave e grave deixam vermelho', () => {
    expect(mente('humor_moderado', 12)).toBe('amarelo');
    expect(mente('humor_mod_grave', 17)).toBe('vermelho');
    expect(mente('humor_grave', 22)).toBe('vermelho');
  });

  it('aparece nos resultados com o máximo de 27', () => {
    const mapa = montarMapa({ scores: TUDO_BEM, alertasMarcados: false, questionarios: [q('humor_moderado', 12)] });
    expect(mapa?.resultados.find((r) => r.id === 'phq9')).toMatchObject({ escore: 12, escoreMax: 27, classificacao: 'Sintomas moderados' });
  });
});
