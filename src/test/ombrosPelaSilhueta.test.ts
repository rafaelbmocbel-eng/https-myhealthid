import { describe, expect, it } from 'vitest';
import { MEDIDAS, type Ponto } from '@/lib/angular/medidas';
import { sugerirPontos, type Landmark } from '@/lib/angular/pose';
import { silhuetaDaMascara, type Silhueta } from '@/lib/angular/silhueta';

const P = (x: number, y: number): Ponto => ({ x, y });
const med = (id: string) => MEDIDAS.find((m) => m.id === id)!;

// Fotos de 1024 x 2048 px; os pontos do modelo são frações de 1/16 para as contas saírem exatas.
const W = 1024, H = 2048;
const I = { nariz: 0, olhoE: 2, olhoD: 5, orelhaE: 7, orelhaD: 8, ombroE: 11, ombroD: 12, quadrilE: 23, quadrilD: 24 } as const;
const CORPO: Record<keyof typeof I, [number, number]> = {
  nariz: [0.5, 0.0625], olhoE: [0.53125, 0.0625], olhoD: [0.46875, 0.0625], orelhaE: [0.5625, 0.0625], orelhaD: [0.4375, 0.0625],
  ombroE: [0.625, 0.25], ombroD: [0.375, 0.25], quadrilE: [0.5625, 0.5], quadrilD: [0.4375, 0.5],
};

/** Corpo de frente (direito do paciente à esquerda da imagem) ou de costas (à direita); `sobre` troca a posição de alguns pontos. */
function corpo(vista: 'frente' | 'costas', sobre: Partial<Record<keyof typeof I, [number, number]>> = {}, sem: (keyof typeof I)[] = []): Landmark[] {
  const a: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
  for (const [nome, padrao] of Object.entries(CORPO) as [keyof typeof I, [number, number]][]) {
    if (sem.includes(nome)) continue;
    const [x, y] = sobre[nome] ?? padrao;
    const lateral = nome.endsWith('D') || nome.endsWith('E');
    a[I[nome]] = { x: vista === 'costas' && lateral && !sobre[nome] ? 1 - x : x, y, visibility: 0.9 };
  }
  return a;
}

/**
 * Silhueta de um tronco numa máscara de 256 x 512 (a mesma proporção da foto): colunas 77 a 178 (30% a 70% da largura) e,
 * de `topoEsq` e `topoDir` para baixo, a metade esquerda e a direita da imagem. Os ombros do modelo ficam na linha 128 (25% da altura).
 */
function tronco(topoEsq: number, topoDir: number, largura = 256, altura = 512): Silhueta {
  const v = new Float32Array(largura * altura);
  for (let j = 0; j < altura; j++) {
    for (let i = 0; i < largura; i++) {
      const dentro = i >= 77 && i < 179 && j >= (i < largura / 2 ? topoEsq : topoDir);
      v[j * largura + i] = dentro ? 1 : 0;
    }
  }
  return silhuetaDaMascara(v, largura, altura)!;
}

const CENTROS = [P(384, 512), P(640, 512)];
const comSilhueta = (silhueta: Silhueta | null, vista: 'frente' | 'costas' = 'frente') => sugerirPontos(corpo(vista), vista, W, H, undefined, { silhueta });
const perto = (a: number, b: number, folga = 1) => Math.abs(a - b) <= folga;

describe('ombros pela margem superior (contorno do corpo na foto)', () => {
  it('com a silhueta, cada ombro vai para a borda de cima do corpo, na mesma coluna do ponto do modelo', () => {
    // A borda de cima está na linha 118 de 512: 472 px na foto, 40 px acima do centro do ombro (cerca de 0,16 da distância entre os ombros).
    const s = comSilhueta(tronco(118, 118));
    expect(s.sugeridos.ombros).toHaveLength(2);
    const [d, e] = s.sugeridos.ombros;
    expect(d.x).toBe(384);
    expect(e.x).toBe(640);
    expect(perto(d.y, 472)).toBe(true);
    expect(perto(e.y, 472)).toBe(true);
    expect(s.pelaSilhueta).toContain('ombros');
    expect(s.origens.ombros).toBe('margem superior do ombro pelo contorno do corpo na foto (estimativa); arraste cada ponto até a margem superior do ombro');
  });

  it('o ombro inclinado sai inclinado: cada lado acha a borda na sua coluna', () => {
    const [d, e] = comSilhueta(tronco(118, 120)).sugeridos.ombros;
    expect(perto(d.y, 472)).toBe(true);
    expect(perto(e.y, 480)).toBe(true);
  });

  it('de costas, o ombro direito do paciente é o da direita da imagem e a borda também vem da coluna dele', () => {
    const s = comSilhueta(tronco(118, 120), 'costas');
    const [d, e] = s.sugeridos.ombros;
    expect(d.x).toBe(640);
    expect(e.x).toBe(384);
    expect(perto(d.y, 480)).toBe(true);
    expect(perto(e.y, 472)).toBe(true);
    expect(s.pelaSilhueta).toContain('ombros');
  });

  it('a cabeça × ombros usa a mesma borda para os dois ombros e deixa a orelha onde o modelo a pôs', () => {
    const s = comSilhueta(tronco(118, 118));
    const pontos = s.sugeridos['cabeca-ombros'];
    expect(pontos).toHaveLength(4);
    expect(pontos.slice(0, 2)).toEqual([P(448, 128), P(576, 128)]);
    expect(pontos.slice(2)).toEqual(s.sugeridos.ombros);
    expect(s.pelaSilhueta).toContain('cabeca-ombros');
    expect(s.origens['cabeca-ombros']).toMatch(/contorno do corpo na foto \(estimativa\); arraste cada ponto até o lóbulo e até a margem superior do ombro/);
  });

  it('sem silhueta, o ponto de partida é o centro do ombro do modelo, e nenhuma medida conta como vinda do contorno', () => {
    const s = comSilhueta(null);
    expect(s.sugeridos.ombros).toEqual(CENTROS);
    expect(s.pelaSilhueta).toEqual([]);
    expect(s.origens.ombros).toBe('centro do ombro (modelo); arraste cada ponto até a margem superior do ombro');
    expect(s.origens['cabeca-ombros']).toBe('orelha (modelo); arraste cada ponto até o lóbulo da orelha e centro do ombro (modelo); arraste cada ponto até o lóbulo e até a margem superior do ombro');
  });

  it('silhueta de outra proporção que a da foto não vale (foi feita de outra imagem): cai no centro do ombro', () => {
    const s = comSilhueta(tronco(118, 118, 300, 500));
    expect(s.sugeridos.ombros).toEqual(CENTROS);
    expect(s.pelaSilhueta).toEqual([]);
  });

  it('o ponto do modelo um pouco acima do corpo desce até a borda; muito acima, não vale', () => {
    // Borda na linha 130: 8 px abaixo do centro do ombro (até um quarto da distância entre os ombros, 64 px, vale).
    const perto130 = comSilhueta(tronco(130, 130));
    expect(perto130.pelaSilhueta).toContain('ombros');
    expect(perto(perto130.sugeridos.ombros[0].y, 520)).toBe(true);
    // Borda na linha 150: 88 px abaixo, passa do limite.
    const longe = comSilhueta(tronco(150, 150));
    expect(longe.sugeridos.ombros).toEqual(CENTROS);
    expect(longe.pelaSilhueta).toEqual([]);
  });

  it('borda muito longe acima do ombro (cabeça, braço levantado) não vale: cai no centro do ombro, nos dois lados', () => {
    // A borda na linha 78 está 200 px acima do centro do ombro, quase o dobro do limite de 0,4 da distância entre os ombros (102 px).
    // Nos dois lados igual: só o limite de subida, e não a diferença entre os lados, impede o ponto.
    const s = comSilhueta(tronco(78, 78));
    expect(s.sugeridos.ombros).toEqual(CENTROS);
    expect(s.pelaSilhueta).toEqual([]);
    // Um lado sozinho que passa do limite também derruba os dois.
    expect(comSilhueta(tronco(118, 78)).sugeridos.ombros).toEqual(CENTROS);
  });

  it('se um lado não acha a borda, os dois voltam ao centro (nunca um de cada jeito)', () => {
    // Do lado esquerdo da imagem o corpo vai até o topo da foto: não há borda para achar.
    const s = comSilhueta(tronco(0, 118));
    expect(s.sugeridos.ombros).toEqual(CENTROS);
    expect(s.sugeridos['cabeca-ombros']?.slice(2)).toEqual(CENTROS);
    expect(s.pelaSilhueta).toEqual([]);
  });

  it('bordas muito diferentes entre os dois lados não valem (provável braço ou roupa): cai no centro do ombro', () => {
    // Uma borda 40 px e a outra 88 px acima do centro: 48 px de diferença, mais que 0,15 da distância entre os ombros (38 px).
    const s = comSilhueta(tronco(118, 106));
    expect(s.sugeridos.ombros).toEqual(CENTROS);
    expect(s.pelaSilhueta).toEqual([]);
    // Com 20 px de diferença ainda vale.
    expect(comSilhueta(tronco(118, 113)).pelaSilhueta).toContain('ombros');
  });

  it('sem o ombro visível não há sugestão, com ou sem silhueta', () => {
    const s = sugerirPontos(corpo('frente', {}, ['ombroD']), 'frente', W, H, undefined, { silhueta: tronco(118, 118) });
    expect(s.sugeridos.ombros).toBeUndefined();
    expect(s.descartados.map((d) => d.medidaId)).toContain('ombros');
  });
});

describe('pelve: ponto de partida estimado pelas proporções do corpo', () => {
  it('de frente, cada crista fica mais para fora e mais acima que o centro do quadril, na reta paralela à dos quadris', () => {
    // Centro dos ombros (512, 512), centro dos quadris (512, 1024): o tronco mede 512 px, sobe 0,2 dele (102,4 px). Para fora: 1,45 do centro ao quadril (64 px).
    const s = sugerirPontos(corpo('frente'), 'frente', W, H);
    expect(s.sugeridos.pelve).toHaveLength(2);
    const [d, e] = s.sugeridos.pelve;
    expect(d.x).toBeCloseTo(419.2, 6);
    expect(e.x).toBeCloseTo(604.8, 6);
    expect(d.y).toBeCloseTo(921.6, 6);
    expect(e.y).toBeCloseTo(921.6, 6);
    expect(s.origens.pelve).toBe('estimativa pelas proporções do corpo, a partir do quadril (modelo); arraste cada ponto até a crista ilíaca');
    expect(s.pelaSilhueta).not.toContain('pelve');
  });

  it('de costas, o lado direito do paciente fica à direita da imagem', () => {
    const [d, e] = sugerirPontos(corpo('costas'), 'costas', W, H).sugeridos.pelve;
    expect(d.x).toBeCloseTo(604.8, 6);
    expect(e.x).toBeCloseTo(419.2, 6);
  });

  it('com o quadril inclinado, a reta das cristas fica paralela à dos quadris e 1,45 vez mais longa', () => {
    // Quadril esquerdo do paciente 16 px mais baixo que o direito (1040 contra 1024).
    const lm = corpo('frente', { quadrilE: [0.5625, 1040 / H] });
    const [d, e] = sugerirPontos(lm, 'frente', W, H).sugeridos.pelve;
    expect(e.x - d.x).toBeCloseTo(1.45 * 128, 6);
    expect(e.y - d.y).toBeCloseTo(1.45 * 16, 6);
  });

  it('o tronco inclinado leva a estimativa junto: a subida acompanha a reta dos ombros aos quadris', () => {
    // Ombros deslocados 64 px para a direita: o "para cima" do tronco inclina com eles.
    const lm = corpo('frente', { ombroD: [0.4375, 0.25], ombroE: [0.6875, 0.25] });
    const [d, e] = sugerirPontos(lm, 'frente', W, H).sugeridos.pelve;
    // Centro dos ombros (576, 512), dos quadris (512, 1024): sobe 0,2 de (64, −512) = (12,8, −102,4).
    expect(d.x).toBeCloseTo(512 - 92.8 + 12.8, 6);
    expect(d.y).toBeCloseTo(1024 - 102.4, 6);
    expect(e.x).toBeCloseTo(512 + 92.8 + 12.8, 6);
  });

  it('sem os quadris visíveis ou com ombros e quadris no mesmo ponto, não há ponto de partida', () => {
    const semQuadril = sugerirPontos(corpo('frente', {}, ['quadrilD', 'quadrilE']), 'frente', W, H);
    expect(semQuadril.sugeridos.pelve).toBeUndefined();
    expect(semQuadril.descartados.map((d) => d.medidaId)).toContain('pelve');
    const junto = sugerirPontos(corpo('frente', { ombroD: [0.4375, 0.5], ombroE: [0.5625, 0.5] }), 'frente', W, H);
    expect(junto.sugeridos.pelve).toBeUndefined();
    expect(junto.descartados.find((d) => d.medidaId === 'pelve')?.motivo).toBe('os ombros e os quadris ficaram no mesmo ponto');
  });

  it('a pelve é provisória e a linha dos quadris, não; quem mostra o número na hora pede para pular as provisórias', () => {
    expect(med('pelve').provisoria).toBe(true);
    expect(med('quadris').provisoria).toBeUndefined();
    const s = sugerirPontos(corpo('frente'), 'frente', W, H, undefined, { semProvisorias: true });
    expect(Object.keys(s.sugeridos)).not.toContain('pelve');
    expect(s.sugeridos.quadris).toEqual([P(448, 1024), P(576, 1024)]);
    expect(s.origens.pelve).toBeUndefined();
  });

  it('no perfil não há pelve', () => {
    expect(med('pelve').vistas).toEqual(['frente', 'costas']);
  });
});
