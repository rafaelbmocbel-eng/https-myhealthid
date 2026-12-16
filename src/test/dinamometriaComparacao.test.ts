import { describe, expect, it } from 'vitest';
import {
  CRITERIOS_PADRAO, G, metricasDePico, SLOTS,
  type Avaliacao, type Criterios, type Slot,
} from '../lib/dinamometria/analise';
import {
  compararRegiao, compararTodasAsRegioes, datasInvertidas, examesDaRegiao, examesDoPeriodo, examesEscolhidos, FILTRO_TODOS,
  fraseDaSimetria, fraseDoMusculo, intervaloDoPeriodo, rotulosDeData, tolerarSimetria, veredito, vereditoDaSimetria,
  type ExameComMovimentos, type FiltroPeriodo,
} from '../lib/dinamometria/comparacao';

const kgf = (n: number) => n * G;
type Picos = Partial<Record<Slot, number>>;

// Avaliação com os picos em kgf; o que não for informado fica sem medida.
function av(picos: Picos, regiao = 'joelho'): Avaliacao {
  const slots: Avaliacao['slots'] = {};
  for (const k of SLOTS) {
    const p = picos[k];
    // O pico exato, sem o arredondamento de 2 casas que metricasDePico faz: o teste confere o cálculo, não o arredondamento.
    if (p != null) slots[k] = { arquivo: 'teste', metricas: { ...(metricasDePico([1]) as NonNullable<ReturnType<typeof metricasDePico>>), pico: kgf(p) } };
  }
  return { versao: 1, regiao, braco: null, sujeito: { idade: 30, sexo: 'M', peso: 80, dominante: 'D', acometido: 'N' }, slots };
}
const exame = (id: string, data: string, picos: Picos, regiao = 'joelho') => ({ id, data, av: av(picos, regiao) });
const sessao = (id: string, data: string, ...movs: Avaliacao[]): ExameComMovimentos => ({ id, data, movs });

const HOJE = new Date(2026, 11, 16); // 16/12/2026

describe('dinamometria: período dos exames', () => {
  const regs = [
    { id: 'a', data: '2025-12-15' }, { id: 'b', data: '2025-12-16' }, { id: 'c', data: '2026-06-16' },
    { id: 'd', data: '2026-09-15' }, { id: 'e', data: '2026-09-16' }, { id: 'f', data: '2026-12-16' }, { id: 'g', data: '2026-12-17' },
  ];
  const ids = (f: FiltroPeriodo) => examesDoPeriodo(regs, f, HOJE).map((r) => r.id);

  it('"todos" não corta nada', () => {
    expect(ids(FILTRO_TODOS)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  });

  it('últimos 3, 6 e 12 meses contam a partir de hoje, com os dois extremos incluídos', () => {
    expect(intervaloDoPeriodo({ ...FILTRO_TODOS, periodo: '3m' }, HOJE)).toEqual({ de: '2026-09-16', ate: '2026-12-16' });
    expect(ids({ ...FILTRO_TODOS, periodo: '3m' })).toEqual(['e', 'f']);
    expect(ids({ ...FILTRO_TODOS, periodo: '6m' })).toEqual(['c', 'd', 'e', 'f']);
    expect(ids({ ...FILTRO_TODOS, periodo: '12m' })).toEqual(['b', 'c', 'd', 'e', 'f']);
  });

  it('dia que não existe no mês de destino cai no último dia dele (31 de maio − 3 meses = 28 de fevereiro)', () => {
    expect(intervaloDoPeriodo({ ...FILTRO_TODOS, periodo: '3m' }, new Date(2026, 4, 31)).de).toBe('2026-02-28');
    expect(intervaloDoPeriodo({ ...FILTRO_TODOS, periodo: '12m' }, new Date(2028, 1, 29)).de).toBe('2027-02-28');
  });

  it('cruzando o ano: 16 de janeiro − 3 meses = 16 de outubro do ano anterior', () => {
    expect(intervaloDoPeriodo({ ...FILTRO_TODOS, periodo: '3m' }, new Date(2026, 0, 16)).de).toBe('2025-10-16');
  });

  it('"escolher datas" vale com início, só fim, só início e sem nenhuma', () => {
    expect(ids({ ...FILTRO_TODOS, periodo: 'datas', de: '2026-06-16', ate: '2026-09-15' })).toEqual(['c', 'd']);
    expect(ids({ ...FILTRO_TODOS, periodo: 'datas', de: '', ate: '2025-12-16' })).toEqual(['a', 'b']);
    expect(ids({ ...FILTRO_TODOS, periodo: 'datas', de: '2026-12-16', ate: '' })).toEqual(['f', 'g']);
    expect(ids({ ...FILTRO_TODOS, periodo: 'datas', de: '', ate: '' })).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  });

  it('data de início depois da de fim: nenhum exame, e o aviso fica disponível', () => {
    const f: FiltroPeriodo = { ...FILTRO_TODOS, periodo: 'datas', de: '2026-09-01', ate: '2026-06-01' };
    expect(datasInvertidas(f)).toBe(true);
    expect(ids(f)).toEqual([]);
    expect(datasInvertidas({ ...f, periodo: 'todos' })).toBe(false);
  });

  it('exame desmarcado sai da comparação, mas só se estiver no período', () => {
    expect(examesEscolhidos(regs, { ...FILTRO_TODOS, fora: ['b', 'd'] }, HOJE).map((r) => r.id)).toEqual(['a', 'c', 'e', 'f', 'g']);
    expect(examesEscolhidos(regs, { ...FILTRO_TODOS, periodo: '3m', fora: ['e'] }, HOJE).map((r) => r.id)).toEqual(['f']);
  });

  it('a data com hora (created_at) não atrapalha: vale só o dia', () => {
    const r = [{ id: 'x', data: '2026-12-16T23:30:00Z' }];
    expect(examesDoPeriodo(r, { ...FILTRO_TODOS, periodo: 'datas', de: '2026-12-16', ate: '2026-12-16' }, HOJE)).toHaveLength(1);
  });
});

describe('dinamometria: comparar os exames de uma articulação', () => {
  const tres = [
    exame('e1', '2026-03-10', { agD: 30, agE: 24, anD: 20, anE: 18 }),
    exame('e2', '2026-06-10', { agD: 33, agE: 30, anD: 20, anE: 14 }),
    exame('e3', '2026-11-15', { agD: 36, agE: 35, anD: 21, anE: 15 }),
  ];

  it('menos de dois exames: não há o que comparar', () => {
    expect(compararRegiao('joelho', [], CRITERIOS_PADRAO)).toBeNull();
    expect(compararRegiao('joelho', [tres[0]], CRITERIOS_PADRAO)).toBeNull();
  });

  it('um card por joelho, com o primeiro, o último e o melhor valor de cada músculo', () => {
    const c = compararRegiao('joelho', tres, CRITERIOS_PADRAO)!;
    expect(c.lados.map((l) => l.titulo)).toEqual(['Joelho direito', 'Joelho esquerdo']);
    const [dir, esq] = c.lados;
    expect(dir.musculos.map((m) => m.musculo)).toEqual(['Quadríceps', 'Posteriores']);
    const quadD = dir.musculos[0];
    expect(quadD.primeiro).toMatchObject({ data: '2026-03-10' });
    expect(quadD.primeiro.valor).toBeCloseTo(30, 6);
    expect(quadD.ultimo.valor).toBeCloseTo(36, 6);
    expect(quadD.dif).toBeCloseTo(6, 6);
    expect(quadD.pct).toBeCloseTo(20, 6);
    expect(quadD.veredito).toBe('melhorou');
    const postE = esq.musculos[1];
    expect(postE.melhor).toMatchObject({ data: '2026-03-10' });
    expect(postE.melhor.valor).toBeCloseTo(18, 6);
    expect(postE.ultimo.valor).toBeCloseTo(15, 6);
    expect(postE.pct).toBeCloseTo(((15 - 18) / 18) * 100, 6);
    expect(postE.veredito).toBe('piorou');
  });

  it('o melhor resultado pode estar no meio do período: ele não é o primeiro nem o último', () => {
    const c = compararRegiao('joelho', [exame('a', '2026-01-01', { agD: 30 }), exame('b', '2026-02-01', { agD: 40 }), exame('c', '2026-03-01', { agD: 36 })], CRITERIOS_PADRAO)!;
    const m = c.lados[0].musculos[0];
    expect(m.melhor).toMatchObject({ id: 'b', data: '2026-02-01' });
    expect(m.melhor.valor).toBeCloseTo(40, 6);
    expect(m.pct).toBeCloseTo(20, 6);
  });

  it('a ordem em que os exames chegam não muda o resultado: vale a data', () => {
    const a = compararRegiao('joelho', tres, CRITERIOS_PADRAO)!;
    const b = compararRegiao('joelho', [tres[2], tres[0], tres[1]], CRITERIOS_PADRAO)!;
    expect(b.exames.map((e) => e.id)).toEqual(['e1', 'e2', 'e3']);
    expect(b.lados[0].musculos[0].pct).toBeCloseTo(a.lados[0].musculos[0].pct, 9);
  });

  it('mudança exatamente no limite de mudança real já conta; um pouco abaixo é "praticamente igual"', () => {
    const c: Criterios = { ...CRITERIOS_PADRAO, mudanca: 15 };
    expect(veredito(15, c)).toBe('melhorou');
    expect(veredito(14.99, c)).toBe('igual');
    expect(veredito(-14.99, c)).toBe('igual');
    expect(veredito(-15, c)).toBe('piorou');
    const limite = compararRegiao('joelho', [exame('a', '2026-01-01', { agD: 40, agE: 40 }), exame('b', '2026-02-01', { agD: 46, agE: 45.6 })], c)!;
    expect(limite.lados[0].musculos[0].veredito).toBe('melhorou');
    expect(limite.lados[1].musculos[0].veredito).toBe('igual');
  });

  it('o limite vem dos critérios: mudando para 5%, a mesma variação passa a contar', () => {
    const dois = [exame('a', '2026-01-01', { agD: 40 }), exame('b', '2026-02-01', { agD: 42.4 })];
    expect(compararRegiao('joelho', dois, { ...CRITERIOS_PADRAO, mudanca: 15 })!.lados[0].musculos[0].veredito).toBe('igual');
    expect(compararRegiao('joelho', dois, { ...CRITERIOS_PADRAO, mudanca: 5 })!.lados[0].musculos[0].veredito).toBe('melhorou');
  });

  it('músculo que só foi medido em um exame fica de fora; o resto segue', () => {
    const c = compararRegiao('joelho', [exame('a', '2026-01-01', { agD: 30, agE: 30, anD: 20 }), exame('b', '2026-02-01', { agD: 33, agE: 30 })], CRITERIOS_PADRAO)!;
    expect(c.lados.find((l) => l.lado === 'D')!.musculos.map((m) => m.musculo)).toEqual(['Quadríceps']);
  });

  it('o primeiro e o último valem para quem foi medido: exame do meio sem o músculo não atrapalha', () => {
    const c = compararRegiao('joelho', [
      exame('a', '2026-01-01', { agD: 30 }), exame('b', '2026-02-01', { agE: 28 }), exame('c', '2026-03-01', { agD: 36 }),
    ], CRITERIOS_PADRAO)!;
    const quadD = c.lados[0].musculos[0];
    expect(quadD.pontos.map((p) => p.id)).toEqual(['a', 'c']);
    expect(quadD.pct).toBeCloseTo(20, 6);
  });

  it('mostra os valores na unidade escolhida nos critérios (N em vez de kgf)', () => {
    const c = compararRegiao('joelho', tres, { ...CRITERIOS_PADRAO, unidade: 'N' })!;
    expect(c.unidade).toBe('N');
    expect(c.lados[0].musculos[0].primeiro.valor).toBeCloseTo(30 * G, 4);
    expect(c.lados[0].musculos[0].pct).toBeCloseTo(20, 6);
  });

  it('dois exames no mesmo dia: os dois entram, na ordem em que vieram', () => {
    const c = compararRegiao('joelho', [exame('a', '2026-05-05', { agD: 30 }), exame('b', '2026-05-05', { agD: 36 })], CRITERIOS_PADRAO)!;
    expect(c.exames.map((e) => e.id)).toEqual(['a', 'b']);
    expect(c.lados[0].musculos[0].pct).toBeCloseTo(20, 6);
  });

  it('outras articulações usam os nomes delas', () => {
    const c = compararRegiao('ombro', [exame('a', '2026-01-01', { agD: 10, agE: 10 }, 'ombro'), exame('b', '2026-02-01', { agD: 14, agE: 10 }, 'ombro')], CRITERIOS_PADRAO)!;
    expect(c.lados.map((l) => l.titulo)).toEqual(['Ombro (rotações) direito', 'Ombro (rotações) esquerdo']);
    expect(c.lados[0].musculos[0].musculo).toBe('Rotadores internos');
  });
});

describe('dinamometria: diferença entre os lados ao longo dos exames', () => {
  it('a folga que conta como mudança é a metade da que os critérios dão para "equilibrado"', () => {
    expect(tolerarSimetria(CRITERIOS_PADRAO)).toBe(5);
    expect(tolerarSimetria({ ...CRITERIOS_PADRAO, lsiAdequado: 80 })).toBe(10);
    expect(vereditoDaSimetria(78, 83, CRITERIOS_PADRAO)).toBe('melhorou');
    expect(vereditoDaSimetria(78, 82.9, CRITERIOS_PADRAO)).toBe('igual');
    expect(vereditoDaSimetria(90, 85.1, CRITERIOS_PADRAO)).toBe('igual');
    expect(vereditoDaSimetria(90, 85, CRITERIOS_PADRAO)).toBe('piorou');
  });

  it('mostra quem era o lado mais fraco antes e agora, mesmo trocando de lado', () => {
    const c = compararRegiao('joelho', [
      exame('a', '2026-01-01', { agD: 40, agE: 30 }), // E é o mais fraco: 75%
      exame('b', '2026-04-01', { agD: 40, agE: 40 }),
      exame('c', '2026-08-01', { agD: 36, agE: 40 }), // D é o mais fraco: 90%
    ], CRITERIOS_PADRAO)!;
    const quad = c.simetrias.find((s) => s.grupo === 'ag')!;
    expect(quad.primeiro).toMatchObject({ fraco: 'E', data: '2026-01-01' });
    expect(quad.primeiro.v).toBeCloseTo(75, 6);
    expect(quad.ultimo).toMatchObject({ fraco: 'D', data: '2026-08-01' });
    expect(quad.ultimo.v).toBeCloseTo(90, 6);
    expect(quad.veredito).toBe('melhorou');
    const f = fraseDaSimetria(quad, CRITERIOS_PADRAO);
    expect(f).toContain('o lado esquerdo tinha 75% da força do outro');
    expect(f).toContain('o lado direito tinha 90% da força do outro');
    expect(f).toContain('Os lados ficaram mais parecidos.');
    expect(f).toContain('Hoje os dois lados estão equilibrados.');
  });

  it('piora e estabilidade têm frases próprias, e quem ainda não está equilibrado não ganha o elogio', () => {
    const pior = compararRegiao('joelho', [exame('a', '2026-01-01', { agD: 40, agE: 38 }), exame('b', '2026-02-01', { agD: 40, agE: 28 })], CRITERIOS_PADRAO)!;
    const f1 = fraseDaSimetria(pior.simetrias[0], CRITERIOS_PADRAO);
    expect(f1).toContain('A diferença entre os lados aumentou.');
    expect(f1).not.toContain('equilibrados');
    const igual = compararRegiao('joelho', [exame('a', '2026-01-01', { agD: 40, agE: 30 }), exame('b', '2026-02-01', { agD: 40, agE: 31 })], CRITERIOS_PADRAO)!;
    const f2 = fraseDaSimetria(igual.simetrias[0], CRITERIOS_PADRAO);
    expect(f2).toContain('A diferença entre os lados quase não mudou.');
    expect(f2).not.toContain('equilibrados');
  });

  it('sem os dois lados em pelo menos dois exames não há comparação de simetria', () => {
    const c = compararRegiao('joelho', [exame('a', '2026-01-01', { agD: 30 }), exame('b', '2026-02-01', { agD: 33, agE: 30 })], CRITERIOS_PADRAO)!;
    expect(c.simetrias).toEqual([]);
  });
});

describe('dinamometria: frases para o cliente', () => {
  const dois = [exame('a', '2026-03-10', { agD: 30, agE: 40, anD: 20, anE: 20 }), exame('b', '2026-11-15', { agD: 36, agE: 40.5, anD: 15, anE: 20 })];

  it('quem aumentou, ficou igual ou diminuiu é dito com as datas e a variação', () => {
    const c = compararRegiao('joelho', dois, CRITERIOS_PADRAO)!;
    const [dir, esq] = c.lados;
    expect(fraseDoMusculo(dir.musculos[0], 'kgf', CRITERIOS_PADRAO)).toBe('Quadríceps: de 30,0 kgf em 10/03/2026 para 36,0 kgf em 15/11/2026. A força aumentou 20%.');
    expect(fraseDoMusculo(dir.musculos[1], 'kgf', CRITERIOS_PADRAO)).toBe('Posteriores: de 20,0 kgf em 10/03/2026 para 15,0 kgf em 15/11/2026. A força diminuiu 25%.');
    expect(fraseDoMusculo(esq.musculos[0], 'kgf', CRITERIOS_PADRAO)).toContain('A força ficou praticamente igual (variação de 1%, abaixo de 15%, o que o teste considera mudança real).');
  });

  it('o resumo conta quantos músculos aumentaram, ficaram iguais ou diminuíram, e aponta o maior ganho e a maior queda', () => {
    const c = compararRegiao('joelho', dois, CRITERIOS_PADRAO)!;
    expect(c.resumo[0]).toBe('Comparamos 2 avaliações de joelho, de 10/03/2026 a 15/11/2026.');
    expect(c.resumo[1]).toBe('Dos 4 músculos medidos, a força aumentou em 1, ficou praticamente igual em 2 e diminuiu em 1.');
    expect(c.resumo).toContain('O maior ganho foi no quadríceps do joelho direito (+20%).');
    expect(c.resumo).toContain('A maior queda foi no posteriores do joelho direito (-25%); vale conversar com o seu fisioterapeuta sobre o motivo.');
  });

  it('sem queda, o resumo não inventa uma; sem ganho, também não', () => {
    const subiu = compararRegiao('joelho', [exame('a', '2026-01-01', { agD: 30 }), exame('b', '2026-02-01', { agD: 40 })], CRITERIOS_PADRAO)!;
    expect(subiu.resumo.some((r) => r.includes('maior queda'))).toBe(false);
    expect(subiu.resumo[1]).toBe('No músculo medido, a força aumentou.');
    const caiu = compararRegiao('joelho', [exame('a', '2026-01-01', { agD: 40 }), exame('b', '2026-02-01', { agD: 30 })], CRITERIOS_PADRAO)!;
    expect(caiu.resumo.some((r) => r.includes('maior ganho'))).toBe(false);
  });

  it('os rótulos de data dos gráficos só trazem o ano quando a comparação passa de um ano para outro', () => {
    expect(rotulosDeData(['2026-03-10', '2026-11-15'])).toEqual(['10/03', '15/11']);
    expect(rotulosDeData(['2025-12-20', '2026-03-10'])).toEqual(['20/12/25', '10/03/26']);
    expect(rotulosDeData(['2026-03-10', '2026-11-15'], true)).toEqual(['10/03/26', '15/11/26']);
  });
});

describe('dinamometria: todas as articulações de uma vez', () => {
  it('compara cada articulação com dois ou mais exames e ignora a que só tem um', () => {
    const regs = [
      sessao('s1', '2026-01-10', av({ agD: 30, agE: 30 }, 'joelho'), av({ agD: 10, agE: 10 }, 'ombro')),
      sessao('s2', '2026-04-10', av({ agD: 34, agE: 30 }, 'joelho')),
    ];
    const todas = compararTodasAsRegioes(regs, CRITERIOS_PADRAO);
    expect(todas.map((x) => x.regiao)).toEqual(['joelho']);
    expect(examesDaRegiao(regs, 'ombro')).toHaveLength(1);
    expect(examesDaRegiao(regs, 'joelho').map((e) => e.id)).toEqual(['s1', 's2']);
  });
});
