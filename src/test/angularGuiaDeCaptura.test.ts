import { describe, expect, it } from 'vitest';
import { elevacaoDaCamera, inclinacaoDoAparelho } from '@/lib/angular/sensor';
import {
  DICA_DA_DISTANCIA, TOLERANCIA_DA_ALTURA, TOLERANCIA_DE_LADO, TOLERANCIA_PARA_CIMA_OU_BAIXO,
  alturaDoQuadril, avaliarAltura, avaliarDistancia, avaliarGuiaDeCaptura, avaliarNivel,
} from '@/lib/angular/guiaDeCaptura';
import { extremosDoCorpo, type Landmark } from '@/lib/angular/pose';

const G = 9.81;
const rad = (g: number) => (g * Math.PI) / 180;
/** Celular em pé, inclinado de lado `lado`° (horário positivo) e com a câmera apontando `cima`° para cima. Convenção do Android (y positivo em pé). */
const leitura = (lado: number, cima: number) => {
  const plano = G * Math.cos(rad(cima));
  return { x: -plano * Math.sin(rad(lado)), y: plano * Math.cos(rad(lado)), z: -G * Math.sin(rad(cima)) };
};
const aoContrario = (a: { x: number; y: number; z: number }) => ({ x: -a.x, y: -a.y, z: -a.z });

describe('elevação da câmera pelo sensor', () => {
  it('em pé e reto marca 0°; câmera para cima é positivo e para baixo é negativo (valores à mão)', () => {
    expect(elevacaoDaCamera({ x: 0, y: G, z: 0 })).toBeCloseTo(0, 9);
    // câmera de trás apontando 10° acima do horizonte: a tela olha para baixo, então a gravidade lida em z fica negativa (Android)
    expect(elevacaoDaCamera(leitura(0, 10))).toBeCloseTo(10, 6);
    expect(elevacaoDaCamera(leitura(0, -10))).toBeCloseTo(-10, 6);
    expect(elevacaoDaCamera({ x: 0, y: G * Math.cos(rad(3)), z: -G * Math.sin(rad(3)) })).toBeCloseTo(3, 6);
  });

  it('o iPhone troca o sinal dos três eixos: a leitura é a mesma que no Android', () => {
    for (const [lado, cima] of [[0, 0], [0, 7], [0, -7], [4, 5], [-6, -2], [12, 20]] as const) {
      const a = leitura(lado, cima);
      expect(elevacaoDaCamera(aoContrario(a))).toBeCloseTo(elevacaoDaCamera(a)!, 9);
      expect(elevacaoDaCamera(a)).toBeCloseTo(cima, 6);
    }
  });

  it('não depende do giro de lado e funciona com o celular deitado de lado (paisagem)', () => {
    expect(elevacaoDaCamera(leitura(25, 6))).toBeCloseTo(6, 6);
    // paisagem: a gravidade passa a estar no eixo x
    const paisagem = { x: G * Math.cos(rad(8)), y: 0, z: -G * Math.sin(rad(8)) };
    expect(elevacaoDaCamera(paisagem)).toBeCloseTo(8, 6);
    expect(elevacaoDaCamera({ x: -paisagem.x, y: 0, z: -paisagem.z })).toBeCloseTo(8, 6);
  });

  it('o nível de lado não muda com a elevação, e a elevação não muda com o nível de lado', () => {
    expect(inclinacaoDoAparelho(leitura(5, 12))).toBeCloseTo(5, 6);
    expect(elevacaoDaCamera(leitura(5, 12))).toBeCloseTo(12, 6);
  });

  it('recusa o celular deitado (tela para cima ou para baixo) e leitura sem gravidade', () => {
    expect(elevacaoDaCamera({ x: 0.2, y: 0.3, z: 9.8 })).toBeNull();
    expect(elevacaoDaCamera({ x: 0.2, y: 0.3, z: -9.8 })).toBeNull();
    expect(elevacaoDaCamera({ x: 0, y: 0, z: 0 })).toBeNull();
    expect(elevacaoDaCamera(leitura(0, 60))).toBeNull();
    expect(elevacaoDaCamera(leitura(0, 50))).toBeCloseTo(50, 6);
  });
});

describe('nível: mensagens em português simples e direção certa', () => {
  it('os limites são 1° de lado, 2° para cima ou para baixo e 10% do corpo na altura (escolha de projeto)', () => {
    expect(TOLERANCIA_DE_LADO).toBe(1);
    expect(TOLERANCIA_PARA_CIMA_OU_BAIXO).toBe(2);
    expect(avaliarNivel(1.2, 0).estado).toBe('ajustar');
    expect(avaliarNivel(0.8, 0).estado).toBe('ok');
    expect(avaliarNivel(0, 2.2).estado).toBe('ajustar');
    expect(avaliarNivel(0, 1.8).estado).toBe('ok');
  });

  it('reto dentro dos limites: ok', () => {
    expect(avaliarNivel(0, 0)).toEqual({ estado: 'ok', mensagem: 'Celular reto.' });
    expect(avaliarNivel(TOLERANCIA_DE_LADO, TOLERANCIA_PARA_CIMA_OU_BAIXO).estado).toBe('ok');
    expect(avaliarNivel(-TOLERANCIA_DE_LADO, -TOLERANCIA_PARA_CIMA_OU_BAIXO).estado).toBe('ok');
  });

  it('girado no sentido horário pede para girar para a esquerda; anti-horário, para a direita', () => {
    expect(avaliarNivel(2.5, 0)).toEqual({ estado: 'ajustar', mensagem: 'Gire o celular para a esquerda (2,5°).' });
    expect(avaliarNivel(-1.2, 0)).toEqual({ estado: 'ajustar', mensagem: 'Gire o celular para a direita (1,2°).' });
  });

  it('câmera para cima pede para apontar para baixo; para baixo, para cima', () => {
    expect(avaliarNivel(0, 3.1)).toEqual({ estado: 'ajustar', mensagem: 'Aponte a câmera um pouco para baixo (3,1°).' });
    expect(avaliarNivel(0, -4)).toEqual({ estado: 'ajustar', mensagem: 'Aponte a câmera um pouco para cima (4,0°).' });
  });

  it('os dois fora: as duas frases, a de lado primeiro', () => {
    expect(avaliarNivel(-2, 5).mensagem).toBe('Gire o celular para a direita (2,0°). Aponte a câmera um pouco para baixo (5,0°).');
  });

  it('só um pouco além do limite já pede ajuste', () => {
    expect(avaliarNivel(TOLERANCIA_DE_LADO + 0.2, 0).estado).toBe('ajustar');
    expect(avaliarNivel(0, TOLERANCIA_PARA_CIMA_OU_BAIXO + 0.2).estado).toBe('ajustar');
  });

  it('uma leitura só (a outra faltando) também não vale como nível', () => {
    expect(avaliarNivel(0, null).estado).toBe('sem-leitura');
    expect(avaliarNivel(null, 0).estado).toBe('sem-leitura');
  });

  it('sem leitura: a frase diz a causa (celular deitado, sem sensor, permissão negada)', () => {
    expect(avaliarNivel(null, null)).toEqual({ estado: 'sem-leitura', mensagem: 'Segure o celular em pé para o nível aparecer.' });
    expect(avaliarNivel(null, null, 'indisponivel').mensagem).toMatch(/não informa a inclinação/);
    expect(avaliarNivel(null, null, 'negado').mensagem).toMatch(/não deixou ler a inclinação/);
    expect(avaliarNivel(null, null, 'negado').estado).toBe('sem-leitura');
  });
});

const ponto = (x: number, y: number, visibility = 0.9): Landmark => ({ x, y, visibility });
/** Corpo de frente, inteiro, centralizado: cabeça em 0,12, ombros em 0,26, quadril em `quadrilY`, pés em 0,92. */
const corpo = (quadrilY = 0.5): Landmark[] => {
  const lm = Array.from({ length: 33 }, () => ponto(0.5, 0.5));
  lm[0] = ponto(0.5, 0.12);
  lm[11] = ponto(0.42, 0.26); lm[12] = ponto(0.58, 0.26);
  lm[23] = ponto(0.45, quadrilY); lm[24] = ponto(0.55, quadrilY);
  lm[27] = ponto(0.46, 0.92); lm[28] = ponto(0.54, 0.92);
  return lm;
};

describe('distância (a mesma regra do enquadramento, dita como distância)', () => {
  it('sem o modelo (sem internet): a dica fixa, sem opinar', () => {
    expect(avaliarDistancia(undefined)).toEqual({ estado: 'sem-leitura', mensagem: DICA_DA_DISTANCIA });
  });
  it('modelo não achou ninguém: pede para posicionar', () => {
    expect(avaliarDistancia(null)).toEqual({ estado: 'ajustar', mensagem: 'Não achei o corpo. Posicione o paciente no centro do quadro.' });
  });
  it('corpo inteiro e centralizado: ok', () => {
    expect(avaliarDistancia(corpo())).toEqual({ estado: 'ok', mensagem: 'Corpo inteiro e centralizado.' });
  });
  it('perto demais e longe demais usam as frases do enquadramento', () => {
    const grande = corpo(); grande[0] = ponto(0.5, 0.03); grande[27] = ponto(0.46, 0.97); grande[28] = ponto(0.54, 0.97);
    expect(avaliarDistancia(grande).mensagem).toMatch(/Afaste-se um pouco/);
    const pequeno = corpo(); pequeno[0] = ponto(0.5, 0.4); pequeno[27] = ponto(0.46, 0.8); pequeno[28] = ponto(0.54, 0.8);
    expect(avaliarDistancia(pequeno).mensagem).toMatch(/Aproxime-se/);
  });
});

describe('altura da câmera: o quadril deve ficar na linha do centro do quadro, com o nível bom', () => {
  it('quadril no centro: ok', () => {
    expect(avaliarAltura(corpo(0.5), 0)).toEqual({ estado: 'ok', mensagem: 'Câmera na altura do quadril.' });
  });

  it('quadril abaixo do centro = câmera acima: pede para descer; acima do centro = câmera abaixo: pede para subir', () => {
    // corpo de 0,12 a 0,92 = 0,80 do quadro; 0,56 está 0,06 abaixo do centro = 7,5% do corpo (dentro); 0,62 = 15% (um pouco); 0,75 = 31% (bastante)
    expect(avaliarAltura(corpo(0.56), 0).estado).toBe('ok');
    expect(avaliarAltura(corpo(0.62), 0)).toEqual({ estado: 'ajustar', mensagem: 'Desça o celular um pouco: a câmera está acima do quadril.' });
    expect(avaliarAltura(corpo(0.75), 0)).toEqual({ estado: 'ajustar', mensagem: 'Desça o celular bastante: a câmera está acima do quadril.' });
    expect(avaliarAltura(corpo(0.38), 0)).toEqual({ estado: 'ajustar', mensagem: 'Suba o celular um pouco: a câmera está abaixo do quadril.' });
    expect(avaliarAltura(corpo(0.25), 0)).toEqual({ estado: 'ajustar', mensagem: 'Suba o celular bastante: a câmera está abaixo do quadril.' });
  });

  it('o limite é uma fração da altura do corpo no quadro, não do quadro: corpo menor, limite menor em pixels', () => {
    const lm = corpo(0.5); // corpo de 0,12 a 0,92: 10% = 0,08
    lm[23] = ponto(0.45, 0.5 + 0.08 - 0.001); lm[24] = ponto(0.55, 0.5 + 0.08 - 0.001);
    expect(avaliarAltura(lm, 0).estado).toBe('ok');
    lm[23] = ponto(0.45, 0.5 + 0.08 + 0.002); lm[24] = ponto(0.55, 0.5 + 0.08 + 0.002);
    expect(avaliarAltura(lm, 0).estado).toBe('ajustar');
    expect(TOLERANCIA_DA_ALTURA).toBe(0.1);
  });

  it('usa só o quadril que o modelo enxerga bem (de perfil, o lado de trás some)', () => {
    const lm = corpo(0.5); lm[24] = ponto(0.55, 0.9, 0.1);
    expect(alturaDoQuadril(lm)).toBeCloseTo(0.5, 9);
    lm[23] = ponto(0.45, 0.9, 0.1);
    expect(alturaDoQuadril(lm)).toBeNull();
    const soOOutro = corpo(0.5); soOOutro[23] = ponto(0.45, 0.9, 0.1); soOOutro[24] = ponto(0.55, 0.52);
    expect(alturaDoQuadril(soOOutro)).toBeCloseTo(0.52, 9);
    expect(avaliarAltura(lm, 0).mensagem).toMatch(/Não vi o quadril/);
  });

  it('só vale com o celular reto: inclinado para cima ou para baixo, ou sem sensor, não opina', () => {
    expect(avaliarAltura(corpo(0.75), 5)).toMatchObject({ estado: 'sem-leitura', mensagem: expect.stringMatching(/em pé e reto/) });
    expect(avaliarAltura(corpo(0.75), -5).estado).toBe('sem-leitura');
    expect(avaliarAltura(corpo(0.75), null).estado).toBe('sem-leitura');
    expect(avaliarAltura(corpo(0.75), TOLERANCIA_PARA_CIMA_OU_BAIXO).estado).toBe('ajustar');
  });

  it('sem corpo ou com o corpo cortado, espera o enquadramento antes de falar de altura', () => {
    expect(avaliarAltura(undefined, 0)).toMatchObject({ estado: 'sem-leitura', mensagem: expect.stringMatching(/quando o corpo aparecer/) });
    expect(avaliarAltura(null, 0).estado).toBe('sem-leitura');
    const semPes = corpo(); semPes[27] = ponto(0.46, 0.99, 0.1); semPes[28] = ponto(0.54, 0.99, 0.1);
    expect(avaliarAltura(semPes, 0)).toMatchObject({ estado: 'sem-leitura', mensagem: expect.stringMatching(/depois de enquadrar o corpo inteiro/) });
  });

  it('extremosDoCorpo devolve topo e base, ou a frase do que falta', () => {
    expect(extremosDoCorpo(corpo())).toEqual({ topo: 0.12, base: 0.92 });
    const semCabeca = corpo(); semCabeca[0] = ponto(0.5, 0.1, 0.1);
    const e = extremosDoCorpo(semCabeca);
    expect('topo' in e && e.topo).toBeCloseTo(0.26 - 0.22 * (0.92 - 0.26), 9);
    const nada = corpo(); for (const i of [0, 11, 12]) nada[i] = ponto(0.5, 0.3, 0.1);
    expect(extremosDoCorpo(nada)).toEqual({ mensagem: 'Não achei a cabeça nem os ombros. Posicione o paciente no centro do quadro.' });
  });
});

describe('guia completo', () => {
  it('pronto só com os três ok; o quadril é devolvido para marcar na tela', () => {
    const g = avaliarGuiaDeCaptura({ lm: corpo(), lado: 0.2, elevacao: -0.4 });
    expect(g.pronto).toBe(true);
    expect(g.quadrilY).toBeCloseTo(0.5, 9);
    expect([g.nivel.estado, g.distancia.estado, g.altura.estado]).toEqual(['ok', 'ok', 'ok']);
  });

  it('um item fora ou sem leitura tira o "pronto"', () => {
    expect(avaliarGuiaDeCaptura({ lm: corpo(), lado: 3, elevacao: 0 }).pronto).toBe(false);
    expect(avaliarGuiaDeCaptura({ lm: corpo(0.75), lado: 0, elevacao: 0 }).pronto).toBe(false);
    expect(avaliarGuiaDeCaptura({ lm: corpo(), lado: null, elevacao: null }).pronto).toBe(false);
    expect(avaliarGuiaDeCaptura({ lm: undefined, lado: 0, elevacao: 0 }).pronto).toBe(false);
  });

  it('com o celular torto a altura não é julgada, mas o nível diz o que fazer', () => {
    const g = avaliarGuiaDeCaptura({ lm: corpo(0.75), lado: 0, elevacao: 6 });
    expect(g.nivel.mensagem).toMatch(/Aponte a câmera um pouco para baixo/);
    expect(g.altura.estado).toBe('sem-leitura');
  });
});
