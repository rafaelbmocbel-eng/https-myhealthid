import { describe, expect, it } from 'vitest';
import { LADO_MAX_SILHUETA, bordaDoCorpoPorLinha, confiancaNoPonto, silhuetaDaMascara, topoDoCorpo, type Silhueta } from '@/lib/angular/silhueta';

/** Máscara de `largura` x `altura` com 1 onde `corpo(coluna, linha)` for verdadeiro e 0 no resto: valores escritos à mão, sem a fórmula do código. */
function mascara(largura: number, altura: number, corpo: (coluna: number, linha: number) => number | boolean): Float32Array {
  const v = new Float32Array(largura * altura);
  for (let j = 0; j < altura; j++) for (let i = 0; i < largura; i++) v[j * largura + i] = Number(corpo(i, j));
  return v;
}

/** Corpo retangular: colunas 20 a 79 e linhas de `topo` até o fim, numa máscara de 100 x 200. */
const retangulo = (topo: number): Silhueta => silhuetaDaMascara(mascara(100, 200, (i, j) => i >= 20 && i < 80 && j >= topo), 100, 200)!;

describe('silhuetaDaMascara', () => {
  it('mantém a máscara pequena como está (sem reduzir) e guarda a confiança de 0 a 255', () => {
    const s = silhuetaDaMascara(mascara(100, 200, (i, j) => i >= 20 && j >= 50), 100, 200)!;
    expect(s.largura).toBe(100);
    expect(s.altura).toBe(200);
    expect(s.dados).toHaveLength(100 * 200);
    expect(confiancaNoPonto(s, 50, 100)).toBe(255);
    expect(confiancaNoPonto(s, 5, 100)).toBe(0);
    expect(confiancaNoPonto(s, 50, 10)).toBe(0);
  });

  it('reduz a máscara grande para o lado máximo, mantendo a proporção, e o corpo continua no mesmo lugar (em fração da foto)', () => {
    // 1280 x 1920: o lado maior passa de 640, a redução é de um terço (427 x 640). O corpo ocupa a metade de baixo (linhas 960 a 1919).
    const s = silhuetaDaMascara(mascara(1280, 1920, (_i, j) => j >= 960), 1280, 1920)!;
    expect(LADO_MAX_SILHUETA).toBe(640);
    expect(s.altura).toBe(640);
    expect(s.largura).toBe(427);
    expect(s.dados).toHaveLength(427 * 640);
    expect(confiancaNoPonto(s, 200, 319)).toBe(0);
    expect(confiancaNoPonto(s, 200, 320)).toBe(255);
  });

  it('aceita o lado máximo escolhido', () => {
    const s = silhuetaDaMascara(mascara(100, 200, () => 1), 100, 200, 50)!;
    expect(s.largura).toBe(25);
    expect(s.altura).toBe(50);
  });

  it('o ponto reduzido é a média do bloco: meio corpo vira meio-tom, que ainda conta como corpo', () => {
    // 16 x 16 reduzida para 8 x 8: cada ponto novo cobre 2 x 2. A coluna da esquerda do bloco é corpo e a da direita não: média 0,5 = 128.
    const s = silhuetaDaMascara(mascara(16, 16, (i) => i % 2 === 0), 16, 16, 8)!;
    expect(confiancaNoPonto(s, 3, 3)).toBe(128);
  });

  it('devolve null quando o tamanho não bate com os valores, quando a máscara é pequena demais ou quando não há corpo', () => {
    expect(silhuetaDaMascara(new Float32Array(100).fill(1), 10, 11)).toBeNull();
    expect(silhuetaDaMascara(new Float32Array(49).fill(1), 7, 7)).toBeNull();
    expect(silhuetaDaMascara(new Float32Array(700).fill(1), 100, 7)).toBeNull();
    expect(silhuetaDaMascara(new Float32Array(100).fill(1), 10, 10)).not.toBeNull();
    expect(silhuetaDaMascara(new Float32Array(100 * 200), 100, 200)).toBeNull();
    expect(silhuetaDaMascara(mascara(100, 200, () => 0.4), 100, 200)).toBeNull();
    expect(silhuetaDaMascara(new Float32Array(100 * 200), 100.5, 200)).toBeNull();
  });

  it('valores fora de 0 a 1 ou que não são número não estragam a silhueta', () => {
    const v = mascara(20, 20, (i) => (i < 10 ? 3 : -2));
    v[0] = Number.NaN;
    const s = silhuetaDaMascara(v, 20, 20)!;
    expect(confiancaNoPonto(s, 5, 5)).toBe(255);
    expect(confiancaNoPonto(s, 15, 5)).toBe(0);
    expect(confiancaNoPonto(s, 0, 0)).toBe(0);
  });
});

describe('confiancaNoPonto', () => {
  it('fora da máscara a confiança é zero', () => {
    const s = retangulo(50);
    expect(confiancaNoPonto(s, -1, 100)).toBe(0);
    expect(confiancaNoPonto(s, 100, 100)).toBe(0);
    expect(confiancaNoPonto(s, 50, -1)).toBe(0);
    expect(confiancaNoPonto(s, 50, 200)).toBe(0);
  });
});

describe('topoDoCorpo', () => {
  it('de dentro do corpo, sobe até a borda de cima e devolve a altura dela como fração da foto', () => {
    // Corpo a partir da linha 50 de 200: a borda fica entre as linhas 49 e 50, em 50/200 = 0,25 (a meio-tom dá a fração do ponto).
    const topo = topoDoCorpo(retangulo(50), 0.5, 0.5, 1, 1)!;
    expect(topo).toBeCloseTo(0.25, 2);
    expect(topo).toBeGreaterThan(0.2475);
    expect(topo).toBeLessThan(0.2525);
  });

  it('de fora do corpo (o ponto caiu um pouco acima), desce até entrar nele e acha a mesma borda', () => {
    expect(topoDoCorpo(retangulo(50), 0.5, 0.1, 1, 0.2)).toBeCloseTo(0.25, 2);
  });

  it('o meio-tom da borda dá posição mais fina que a linha: a borda com uma linha parcial fica entre as duas linhas', () => {
    const v = mascara(100, 200, (i, j) => (i >= 20 && i < 80 ? (j >= 51 ? 1 : j === 50 ? 0.25 : 0) : 0));
    const s = silhuetaDaMascara(v, 100, 200)!;
    const topo = topoDoCorpo(s, 0.5, 0.6, 1, 1)!;
    // Linha 50 com 25% (64) fica fora do corpo e a 51 inteira dentro: a borda cruza 128 a (128 − 64) / (255 − 64) = 0,335 do caminho.
    expect(topo).toBeCloseTo((50 + 0.5 + 0.335) / 200, 3);
    expect(topo).toBeGreaterThan(50 / 200);
    expect(topo).toBeLessThan(51 / 200);
  });

  it('respeita o limite de subida: se a borda está mais longe que `subirMax`, é null', () => {
    const s = retangulo(50);
    expect(topoDoCorpo(s, 0.5, 0.75, 0.25, 1)).toBeNull();
    expect(topoDoCorpo(s, 0.5, 0.75, 0.6, 1)).toBeCloseTo(0.25, 2);
  });

  it('respeita o limite de descida: se o corpo começa mais longe que `descerMax`, é null', () => {
    const s = retangulo(50);
    expect(topoDoCorpo(s, 0.5, 0.1, 1, 0.1)).toBeNull();
    expect(topoDoCorpo(s, 0.5, 0.1, 1, 0.2)).not.toBeNull();
  });

  it('é null quando o corpo vai até a borda da foto (a coluna passa por outra parte do corpo, não pelo ombro)', () => {
    expect(topoDoCorpo(retangulo(0), 0.5, 0.5, 1, 1)).toBeNull();
  });

  it('é null quando a coluna não passa por corpo nenhum', () => {
    expect(topoDoCorpo(retangulo(50), 0.05, 0.5, 1, 1)).toBeNull();
    expect(topoDoCorpo(retangulo(50), 0.5, 0.01, 1, 0.1)).toBeNull();
  });

  it('é null para posição que não é número, e posição fora da foto é puxada para a borda', () => {
    const s = retangulo(50);
    expect(topoDoCorpo(s, Number.NaN, 0.5, 1, 1)).toBeNull();
    expect(topoDoCorpo(s, 0.5, Number.POSITIVE_INFINITY, 1, 1)).toBeNull();
    // x = −1 vira a coluna 0, que é fundo.
    expect(topoDoCorpo(s, -1, 0.5, 1, 1)).toBeNull();
    // y = 2 vira a última linha (dentro do corpo): sobe até a borda.
    expect(topoDoCorpo(s, 0.5, 2, 1, 1)).toBeCloseTo(0.25, 2);
  });
});

describe('bordaDoCorpoPorLinha', () => {
  /** Corpo nas colunas 20 a 79 (de 100) a partir da linha 40 (de 200); `parcial` é a fração coberta da coluna 19, ao lado da borda de fora. */
  const corpo = (parcial = 0) => silhuetaDaMascara(mascara(100, 200, (i, j) => (j >= 40 && i >= 20 && i < 80 ? 1 : j >= 40 && i === 19 ? parcial : 0)), 100, 200)!;

  it('lê a borda de cada lado, de fora para dentro, como fração da largura da foto', () => {
    const s = corpo();
    // A máscara é 0 ou 1: a borda cruza o limite (0,5) no meio do caminho entre o centro da coluna de fundo e o da coluna de corpo.
    const esquerda = bordaDoCorpoPorLinha(s, 'esquerda', 100, 102);
    const direita = bordaDoCorpoPorLinha(s, 'direita', 100, 102);
    expect(esquerda).toHaveLength(3);
    for (const b of esquerda) expect(b).toBeCloseTo(0.2, 3);
    for (const b of direita) expect(b).toBeCloseTo(0.8, 3);
    expect(esquerda[0]).toBeLessThan(0.2 + 0.001);
    expect(esquerda[0]).toBeGreaterThan(0.19 + 0.001);
  });

  it('o meio-tom da borda dá a posição entre as colunas: coluna de fundo com 25% de corpo deixa a borda mais perto dela', () => {
    const b = bordaDoCorpoPorLinha(corpo(0.25), 'esquerda', 100, 100)[0]!;
    // Coluna 19 com 25% (64) fica fora do corpo e a 20 inteira dentro: a borda cruza 128 a (128 − 64) / (255 − 64) = 0,335 do caminho.
    expect(b).toBeCloseTo((19 + 0.5 + 0.335) / 100, 3);
    expect(b).toBeLessThan(bordaDoCorpoPorLinha(corpo(0), 'esquerda', 100, 100)[0]!);
  });

  it('linha sem corpo dá null, e linha fora da silhueta também: o resultado tem uma posição por linha pedida', () => {
    const r = bordaDoCorpoPorLinha(corpo(), 'esquerda', 38, 41);
    expect(r).toHaveLength(4);
    expect(r[0]).toBeNull();
    expect(r[1]).toBeNull();
    expect(r[2]).toBeCloseTo(0.2, 3);
    expect(r[3]).toBeCloseTo(0.2, 3);
    const fora = bordaDoCorpoPorLinha(corpo(), 'esquerda', -2, 1);
    expect(fora).toEqual([null, null, null, null]);
    const abaixo = bordaDoCorpoPorLinha(corpo(), 'direita', 198, 201);
    expect(abaixo.map((b) => b === null)).toEqual([false, false, true, true]);
  });

  it('corpo que já começa na borda da foto não dá borda (o contorno de verdade está cortado)', () => {
    const colado = silhuetaDaMascara(mascara(100, 200, (i) => i < 60), 100, 200)!;
    expect(bordaDoCorpoPorLinha(colado, 'esquerda', 10, 12)).toEqual([null, null, null]);
    // Do outro lado a borda existe normalmente (coluna 60).
    expect(bordaDoCorpoPorLinha(colado, 'direita', 10, 10)[0]).toBeCloseTo(0.6, 2);
    const colado2 = silhuetaDaMascara(mascara(100, 200, (i) => i >= 40), 100, 200)!;
    expect(bordaDoCorpoPorLinha(colado2, 'direita', 10, 12)).toEqual([null, null, null]);
  });

  it('um respingo da máscara, mais estreito que o trecho mínimo, não é a borda do corpo', () => {
    // Largura 400: o trecho mínimo é de 5 colunas (1,2% da largura). O respingo de 3 colunas em 10 a 12 é ignorado; o corpo começa na coluna 100.
    const comRespingo = (largura: number) => silhuetaDaMascara(mascara(400, 600, (i) => (i >= 10 && i < 10 + largura) || (i >= 100 && i < 300)), 400, 600)!;
    expect(bordaDoCorpoPorLinha(comRespingo(3), 'esquerda', 50, 50)[0]).toBeCloseTo(0.25, 2);
    // Com 5 colunas já conta como corpo.
    expect(bordaDoCorpoPorLinha(comRespingo(5), 'esquerda', 50, 50)[0]).toBeCloseTo(10 / 400, 2);
  });

  it('o lado da leitura importa: o mesmo corpo dá bordas diferentes lido pela esquerda e pela direita', () => {
    const s = silhuetaDaMascara(mascara(100, 200, (i, j) => i >= 20 + j / 10 && i < 80), 100, 200)!;
    const e = bordaDoCorpoPorLinha(s, 'esquerda', 0, 199);
    const d = bordaDoCorpoPorLinha(s, 'direita', 0, 199);
    expect(e[150]!).toBeGreaterThan(e[10]!);
    expect(d[150]!).toBeCloseTo(d[10]!, 2);
  });
});
