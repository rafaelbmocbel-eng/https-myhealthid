import { describe, expect, it } from 'vitest';
import { montarEvolucoes, type LinhaDoHistorico } from '@/lib/evolucaoQuestionario';
import { ALTURA, LARGURA, desenharGrafico } from '@/lib/graficoEvolucao';

const dia = (m: number, d: number) => new Date(2026, m - 1, d, 12, 0, 0).toISOString();
const linha = (instrumento: string, classificacao: string, escore: number | null, created_at: string): LinhaDoHistorico => ({
  instrumento, classificacao, escore, created_at,
});

function desenhar(linhas: LinhaDoHistorico[], id: Parameters<typeof montarEvolucoes>[0][number]['instrumento']) {
  const e = montarEvolucoes(linhas)[id as 'phq9']!;
  return desenharGrafico(e)!;
}

const CASOS: [string, LinhaDoHistorico[], string][] = [
  ['PHQ-9, três respostas', [linha('phq9', 'humor_leve', 7, dia(12, 20)), linha('phq9', 'humor_moderado', 10, dia(11, 7)), linha('phq9', 'humor_moderado', 13, dia(10, 3))], 'phq9'],
  ['ISI, duas respostas', [linha('isi', 'insonia_moderada', 16, dia(12, 20)), linha('isi', 'insonia_subliminar', 13, dia(11, 8))], 'isi'],
  ['PSFS, duas respostas', [linha('psfs', 'funcao_moderada', 5.7, dia(12, 20)), linha('psfs', 'funcao_reduzida', 3.6, dia(10, 3))], 'psfs'],
  ['Nórdico, por faixa', [linha('nmq', 'localizado', null, dia(12, 20)), linha('nmq', 'difuso', null, dia(10, 3))], 'nmq'],
  ['PSS-10, mesma faixa', [linha('pss10', 'estresse_moderado', 15, dia(12, 20)), linha('pss10', 'estresse_moderado', 14, dia(11, 7))], 'pss10'],
];

describe('desenho do gráfico da evolução', () => {
  for (const [nome, linhas, id] of CASOS) {
    it(`${nome}: tudo cabe na área e o nome das faixas não encosta em ponto nem em valor`, () => {
      const g = desenhar(linhas, id);
      for (const p of g.pontos) {
        expect(p.cx).toBeGreaterThan(0);
        expect(p.cx).toBeLessThan(LARGURA);
        expect(p.cy).toBeGreaterThan(0);
        expect(p.cy).toBeLessThan(g.baseY);
        if (p.valor) {
          expect(p.valor.retangulo.y).toBeGreaterThanOrEqual(0);
          expect(p.valor.retangulo.y + p.valor.retangulo.h).toBeLessThan(ALTURA);
        }
      }
      // cada nome de faixa fica dentro da própria faixa
      for (const f of g.faixas) {
        expect(f.rotulo.y).toBeGreaterThan(f.y);
        expect(f.rotulo.y).toBeLessThanOrEqual(f.y + f.altura + 1);
      }
      // o nome da faixa não cobre nenhum ponto
      for (const f of g.faixas) {
        const w = f.nome.length * 6.2;
        const x0 = f.rotulo.ancora === 'start' ? f.rotulo.x : f.rotulo.x - w;
        for (const p of g.pontos) {
          const cobre = p.cx > x0 - 8 && p.cx < x0 + w + 8 && p.cy > f.rotulo.y - 13 - 6 && p.cy < f.rotulo.y + 6;
          expect(cobre, `${nome}: "${f.nome}" cobre o ponto ${p.indice}`).toBe(false);
        }
      }
    });
  }

  it('valor escrito só no primeiro e no último ponto, e só quando o gráfico é por nota', () => {
    const tres = desenhar(CASOS[0][1], 'phq9');
    expect(tres.pontos.map((p) => p.valor?.texto ?? null)).toEqual(['13', null, '7']);
    const porFaixa = desenhar(CASOS[3][1], 'nmq');
    expect(porFaixa.pontos.every((p) => p.valor === null)).toBe(true);
  });

  it('a nota do PSFS usa vírgula', () => {
    const g = desenhar(CASOS[2][1], 'psfs');
    expect(g.pontos.map((p) => p.valor?.texto)).toEqual(['3,6', '5,7']);
  });

  it('as datas: primeira e última sempre; as do meio só quando há espaço', () => {
    const muitas = Array.from({ length: 8 }, (_, i) => linha('isi', 'insonia_subliminar', 10, dia(12, 20 - i)));
    const g = desenhar(muitas, 'isi');
    const mostradas = g.pontos.filter((p) => p.data);
    expect(g.pontos[0].data?.ancora).toBe('start');
    expect(g.pontos[g.pontos.length - 1].data?.ancora).toBe('end');
    expect(mostradas.length).toBeLessThan(g.pontos.length);
    for (let i = 1; i < mostradas.length; i += 1) {
      expect(mostradas[i].cx - mostradas[i - 1].cx).toBeGreaterThanOrEqual(30);
    }
  });

  it('respostas no mesmo dia ficam no meio, sem dividir por zero', () => {
    const g = desenhar([linha('phq9', 'humor_leve', 6, dia(12, 20)), linha('phq9', 'humor_leve', 7, dia(12, 20))], 'phq9');
    for (const p of g.pontos) expect(Number.isFinite(p.cx) && Number.isFinite(p.cy)).toBe(true);
    expect(g.pontos[0].cx).toBe(g.pontos[1].cx);
  });

  it('a linha liga os pontos na ordem do tempo', () => {
    const g = desenhar(CASOS[0][1], 'phq9');
    expect(g.linha.split(' ')).toHaveLength(3);
    const xs = g.pontos.map((p) => p.cx);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  });
});
