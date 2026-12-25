import { describe, expect, it } from 'vitest';
import { DEGRAU_MAXIMO, TRONCO_INCLINADO_ATE, TRONCO_MINIMO, colunaPeloContorno, type EntradaColuna } from '@/lib/angular/colunaPeloContorno';
import { MEDIDAS, type Ponto } from '@/lib/angular/medidas';
import { sugerirPontos, type Landmark } from '@/lib/angular/pose';
import type { Silhueta } from '@/lib/angular/silhueta';
import { FORMA_PADRAO, bordaDasCostas, espelhar, silhuetaDeBordas, silhuetaDePerfil, type FormaDeCostas } from './helpers/corpoDePerfil';

const P = (x: number, y: number): Ponto => ({ x, y });

// ---------------------------------------------------------------------------
// Corpo de perfil desenhado à mão (ver helpers/corpoDePerfil.ts): foto e máscara de 400 x 600 px, centro do ombro em y = 150 e do quadril
// em y = 330 (tronco de 180 px). O paciente olha para a direita e as costas ficam à esquerda. As três ondas das costas têm o centro em
// 0,35 (cifose), 0,8 (lordose) e 1,15 (bumbum) do comprimento do tronco, abaixo do ombro.
// ---------------------------------------------------------------------------

const F = FORMA_PADRAO;
const TRONCO = F.quadril - F.ombro;
const entrada = (o: Partial<EntradaColuna> = {}): EntradaColuna => ({
  silhueta: silhuetaDePerfil(F), w: 400, h: 600, ombro: P(200, F.ombro), quadril: P(200, F.quadril), olhaPara: 'direita', ...o,
});

const MOTIVOS = {
  pequeno: 'o tronco ficou pequeno demais na foto para achar as curvas',
  inclinado: 'o tronco está muito inclinado na foto (ombro e quadril longe da mesma vertical)',
  cortado: 'o corpo está cortado na foto: as costas precisam aparecer do pescoço até abaixo do quadril',
  incompleto: 'o contorno das costas não apareceu inteiro na foto (cabelo, roupa ou corpo cortado)',
  degrau: 'o contorno das costas tem um degrau (braço, mão ou cabelo fora do corpo): marque à mão',
  sacro: 'não achei a curva do sacro no contorno das costas',
  ordem: 'os pontos da coluna não ficaram em ordem no contorno das costas',
} as const;

function pontosDe(e: EntradaColuna): Ponto[] {
  const r = colunaPeloContorno(e);
  if (!('pontos' in r)) throw new Error(`esperava os pontos, veio o motivo: ${r.motivo}`);
  return r.pontos;
}
function motivoDe(e: EntradaColuna): string {
  const r = colunaPeloContorno(e);
  if (!('motivo' in r)) throw new Error('esperava um motivo, vieram os pontos');
  return r.motivo;
}

/** Quanto a linha dobra no ponto do meio, em graus (0 é reta): o ângulo que o app mostra para cada curva. */
const dobra = (a: Ponto, b: Ponto, c: Ponto) => {
  const u = P(b.x - a.x, b.y - a.y), v = P(c.x - b.x, c.y - b.y);
  return (Math.acos((u.x * v.x + u.y * v.y) / (Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y))) * 180) / Math.PI;
};
const cifoseELordose = (p: Ponto[]) => ({ cifose: dobra(p[0], p[1], p[2]), lordose: dobra(p[2], p[3], p[4]) });
const PADRAO = cifoseELordose(pontosDe(entrada()));

/** Onde fica a borda das costas (em x) no centro da linha que o ponto devolvido representa (a máscara tem o tamanho da foto). */
const nasCostas = (p: Ponto, forma: FormaDeCostas = F) => bordaDasCostas(forma, p.y - 0.5);

describe('colunaPeloContorno: os cinco pontos pelo contorno das costas', () => {
  it('devolve cinco pontos, de cima para baixo, sobre a borda das costas (não a do peito)', () => {
    const p = pontosDe(entrada());
    expect(p).toHaveLength(5);
    for (let i = 1; i < 5; i++) expect(p[i].y).toBeGreaterThan(p[i - 1].y);
    for (const q of p) {
      expect(Math.abs(q.x - nasCostas(q)), `ponto em y = ${q.y}`).toBeLessThan(1);
      expect(Math.abs(q.x - (nasCostas(q) + F.espessura))).toBeGreaterThan(100);
    }
  });

  it('cada ponto cai onde a forma desenhada tem o seu ápice: C7 acima do ombro, cifose para trás, lordose para a frente, T12/L1 e S1 nas viradas', () => {
    const [c7, cifose, transicao, lordose, sacro] = pontosDe(entrada());
    expect(Math.abs(c7.y - (F.ombro - 0.08 * TRONCO))).toBeLessThan(1.5);
    expect(Math.abs(cifose.y - (F.ombro + 0.35 * TRONCO))).toBeLessThan(3);
    expect(Math.abs(lordose.y - (F.ombro + 0.8 * TRONCO))).toBeLessThan(4);
    // O ápice da cifose é o ponto mais para trás (menor x, com as costas à esquerda) e o da lordose é mais para a frente que os vizinhos.
    expect(cifose.x).toBeLessThan(c7.x);
    expect(cifose.x).toBeLessThan(transicao.x);
    expect(lordose.x).toBeGreaterThan(transicao.x);
    expect(lordose.x).toBeGreaterThan(sacro.x);
    // T12/L1 fica entre os dois ápices, mais perto da lordose do que da cifose neste corpo; S1 está entre a lordose e o centro do bumbum.
    expect(transicao.y).toBeGreaterThan(cifose.y + 20);
    expect(transicao.y).toBeLessThan(lordose.y - 15);
    expect(sacro.y).toBeGreaterThan(lordose.y);
    expect(sacro.y).toBeLessThan(F.ombro + 1.15 * TRONCO);
  });

  it('a lordose e o sacro podem ficar abaixo do quadril do modelo: o ápice vale até 0,10 do tronco abaixo dele e o bumbum, até 0,30', () => {
    const baixo = pontosDe(entrada({ silhueta: silhuetaDePerfil({ ...F, lordoseEm: 1.0, gluteoEm: 1.3 }) }));
    expect(Math.abs(baixo[3].y - (F.ombro + 1.0 * TRONCO))).toBeLessThan(4);
    expect(baixo[4].y).toBeGreaterThan(F.ombro + 1.1 * TRONCO);
  });

  it('os ângulos saem da forma: a curva mais funda dá ângulo maior, cada uma no seu ápice', () => {
    expect(PADRAO.cifose).toBeGreaterThan(30);
    expect(PADRAO.cifose).toBeLessThan(50);
    expect(PADRAO.lordose).toBeGreaterThan(42);
    expect(PADRAO.lordose).toBeLessThan(65);
    const cifoseRasa = cifoseELordose(pontosDe(entrada({ silhueta: silhuetaDePerfil({ ...F, cifose: 0.06 }) })));
    const cifoseFunda = cifoseELordose(pontosDe(entrada({ silhueta: silhuetaDePerfil({ ...F, cifose: 0.2 }) })));
    expect(cifoseRasa.cifose).toBeLessThan(PADRAO.cifose);
    expect(cifoseFunda.cifose).toBeGreaterThan(PADRAO.cifose);
    const lordoseRasa = cifoseELordose(pontosDe(entrada({ silhueta: silhuetaDePerfil({ ...F, lordose: 0.05 }) })));
    const lordoseFunda = cifoseELordose(pontosDe(entrada({ silhueta: silhuetaDePerfil({ ...F, lordose: 0.15 }) })));
    expect(lordoseRasa.lordose).toBeLessThan(PADRAO.lordose);
    expect(lordoseFunda.lordose).toBeGreaterThan(PADRAO.lordose);
  });

  it('paciente olhando para a esquerda (foto no espelho): os mesmos ângulos e os pontos espelhados, sobre a borda da direita', () => {
    const normal = pontosDe(entrada());
    const espelhado = pontosDe(entrada({ silhueta: espelhar(silhuetaDePerfil(F)), olhaPara: 'esquerda' }));
    expect(espelhado).toHaveLength(5);
    espelhado.forEach((q, i) => {
      expect(q.y).toBeCloseTo(normal[i].y, 6);
      expect(q.x).toBeCloseTo(400 - normal[i].x, 1);
      expect(Math.abs(q.x - (400 - nasCostas(q)))).toBeLessThan(1);
    });
    const { cifose, lordose } = cifoseELordose(espelhado);
    expect(cifose).toBeCloseTo(PADRAO.cifose, 2);
    expect(lordose).toBeCloseTo(PADRAO.lordose, 2);
  });

  it('não depende do tamanho da foto: a mesma forma em foto e máscara 1,5 vez maiores (máscara reduzida) ou pela metade dá os mesmos ângulos', () => {
    const grande: FormaDeCostas = { ...F, largura: 600, altura: 900, ombro: 225, quadril: 495, costasEm: 210, espessura: 165 };
    const g = cifoseELordose(pontosDe({ silhueta: silhuetaDePerfil(grande), w: 600, h: 900, ombro: P(300, 225), quadril: P(300, 495), olhaPara: 'direita' }));
    const pequena: FormaDeCostas = { ...F, largura: 200, altura: 300, ombro: 75, quadril: 165, costasEm: 70, espessura: 55 };
    const p = cifoseELordose(pontosDe({ silhueta: silhuetaDePerfil(pequena), w: 200, h: 300, ombro: P(100, 75), quadril: P(100, 165), olhaPara: 'direita' }));
    for (const r of [g, p]) {
      expect(Math.abs(r.cifose - PADRAO.cifose)).toBeLessThan(1);
      expect(Math.abs(r.lordose - PADRAO.lordose)).toBeLessThan(1);
    }
  });

  it('não depende de onde o corpo está na foto: o mesmo corpo 50 px mais à direita dá os mesmos ângulos e os pontos deslocados', () => {
    const normal = pontosDe(entrada());
    const deslocado = pontosDe({ silhueta: silhuetaDePerfil({ ...F, largura: 500, costasEm: F.costasEm + 50 }), w: 500, h: 600, ombro: P(250, F.ombro), quadril: P(250, F.quadril), olhaPara: 'direita' });
    deslocado.forEach((q, i) => {
      expect(q.x).toBeCloseTo(normal[i].x + 50, 5);
      expect(q.y).toBeCloseTo(normal[i].y, 5);
    });
  });

  it('a borda irregular da máscara (meio ponto a um ponto e meio) muda pouco os ângulos, porque o contorno é suavizado', () => {
    for (const ruido of [0.8, 1.5]) {
      const irregular = (j: number) => ((((j * 7919) % 13) - 6) / 6) * ruido;
      const s = silhuetaDeBordas(400, 600, (j) => [bordaDasCostas(F, j) + irregular(j), bordaDasCostas(F, j) + F.espessura]);
      const r = cifoseELordose(pontosDe(entrada({ silhueta: s })));
      expect(Math.abs(r.cifose - PADRAO.cifose), `ruído ${ruido}`).toBeLessThan(2);
      expect(Math.abs(r.lordose - PADRAO.lordose), `ruído ${ruido}`).toBeLessThan(2);
    }
  });

  it('um buraco de até duas linhas no contorno é preenchido e não muda o resultado', () => {
    const s = silhuetaDeBordas(400, 600, (j) => (j === 200 || j === 201 ? null : [bordaDasCostas(F, j), bordaDasCostas(F, j) + F.espessura]));
    const r = cifoseELordose(pontosDe(entrada({ silhueta: s })));
    expect(r.cifose).toBeCloseTo(PADRAO.cifose, 0);
    expect(r.lordose).toBeCloseTo(PADRAO.lordose, 0);
  });

  it('é uma conta pura: a silhueta recebida não muda', () => {
    const s = silhuetaDePerfil(F);
    const copia = Uint8Array.from(s.dados);
    colunaPeloContorno(entrada({ silhueta: s }));
    expect(s.dados.every((v, i) => v === copia[i])).toBe(true);
  });
});

describe('colunaPeloContorno: quando o contorno não dá as curvas, devolve o motivo em vez de chutar', () => {
  const semBuraco = (j: number): [number, number] => [bordaDasCostas(F, j), bordaDasCostas(F, j) + F.espessura];

  it('tronco pequeno demais na foto (menos de 8% da altura)', () => {
    expect(TRONCO_MINIMO).toBe(0.08);
    expect(motivoDe(entrada({ quadril: P(200, F.ombro + 0.07 * 600) }))).toBe(MOTIVOS.pequeno);
    expect(motivoDe(entrada({ quadril: P(200, F.ombro + 47) }))).toBe(MOTIVOS.pequeno);
    // Com 49 px (acima do mínimo) já passa por esta regra; o corpo desenhado para 180 px não casa com um tronco desses, e outra regra responde.
    expect(motivoDe(entrada({ quadril: P(200, F.ombro + 49) }))).not.toBe(MOTIVOS.pequeno);
  });

  it('tronco inclinado: o quadril longe demais da vertical do ombro', () => {
    expect(TRONCO_INCLINADO_ATE).toBe(0.5);
    expect(motivoDe(entrada({ quadril: P(200 + 0.5 * TRONCO + 1, F.quadril) }))).toBe(MOTIVOS.inclinado);
    expect(motivoDe(entrada({ quadril: P(200 - 0.5 * TRONCO - 1, F.quadril) }))).toBe(MOTIVOS.inclinado);
    expect(colunaPeloContorno(entrada({ quadril: P(200 + 0.5 * TRONCO, F.quadril) }))).toHaveProperty('pontos');
  });

  it('corpo cortado: a faixa lida (de um quarto do tronco acima do ombro até 30% abaixo do quadril) passa da borda da foto', () => {
    expect(motivoDe(entrada({ ombro: P(200, 30), quadril: P(200, 210) }))).toBe(MOTIVOS.cortado);
    expect(motivoDe(entrada({ ombro: P(200, 380), quadril: P(200, 560) }))).toBe(MOTIVOS.cortado);
  });

  it.each([
    ['sem corpo no alto da faixa (cabeça fora da máscara)', (j: number) => (j < 120 ? null : semBuraco(j))],
    ['sem corpo no fim da faixa (corpo cortado abaixo do quadril)', (j: number) => (j > 340 ? null : semBuraco(j))],
    ['buraco de três linhas no meio', (j: number) => (j >= 200 && j <= 202 ? null : semBuraco(j))],
  ])('contorno incompleto: %s', (_nome, borda) => {
    expect(motivoDe(entrada({ silhueta: silhuetaDeBordas(400, 600, borda) }))).toBe(MOTIVOS.incompleto);
  });

  it('o corpo encostado na lateral da foto (as costas cortadas pela borda) também é contorno incompleto', () => {
    expect(motivoDe(entrada({ silhueta: silhuetaDePerfil({ ...F, costasEm: 15 }) }))).toBe(MOTIVOS.incompleto);
    // Sem encostar (30 px da borda), as curvas aparecem.
    expect(colunaPeloContorno(entrada({ silhueta: silhuetaDePerfil({ ...F, costasEm: 30 }) }))).toHaveProperty('pontos');
  });

  it('degrau no contorno (um braço, a mão ou o cabelo fora do corpo): acima de 6% do tronco entre duas linhas', () => {
    expect(DEGRAU_MAXIMO).toBe(0.06);
    const comBraco = (fundo: number) => silhuetaDeBordas(400, 600, (j) => {
      const a = bordaDasCostas(F, j) - (j >= 230 && j < 260 ? fundo : 0);
      return [a, a + F.espessura];
    });
    // O limite é 0,06 · 180 = 10,8 px; o contorno natural já anda até meio ponto por linha.
    expect(motivoDe(entrada({ silhueta: comBraco(13) }))).toBe(MOTIVOS.degrau);
    expect(motivoDe(entrada({ silhueta: comBraco(40) }))).toBe(MOTIVOS.degrau);
    expect(colunaPeloContorno(entrada({ silhueta: comBraco(8) }))).toHaveProperty('pontos');
  });

  it('contorno que só avança para a frente, sem a curva do sacro depois da lombar', () => {
    const rampa = silhuetaDeBordas(400, 600, (j) => [140 + 0.3 * (j - 150), 250 + 0.3 * (j - 150)]);
    expect(motivoDe(entrada({ silhueta: rampa }))).toBe(MOTIVOS.sacro);
  });

  it('o quadril do modelo perto demais do ombro: as janelas ficam curtas e os pontos não saem em ordem', () => {
    expect(motivoDe(entrada({ quadril: P(200, F.ombro + 60) }))).toBe(MOTIVOS.ordem);
  });
});

// ---------------------------------------------------------------------------
// Pela sugestão de pontos (o que o Automático usa): fotos de 1024 x 2048 e máscara de 256 x 512 (a mesma proporção).
// ---------------------------------------------------------------------------

const W = 1024, H = 2048;
const I = { nariz: 0, orelhaE: 7, orelhaD: 8, ombroE: 11, ombroD: 12, quadrilE: 23, quadrilD: 24 } as const;
const COLUNA = MEDIDAS.find((m) => m.id === 'curvas-coluna')!;
const ORIGEM = 'contorno das costas na foto (estimativa de superfície); confira os 5 pontos e arraste o que estiver fora do lugar';

// Mesma forma do corpo desenhado, na máscara de 256 x 512: ombro na linha 128 (y = 512 na foto) e quadril na 256 (y = 1024).
const FORMA_FOTO: FormaDeCostas = { ...F, largura: 256, altura: 512, ombro: 128, quadril: 256, costasEm: 70, espessura: 55 };
const ESCALA = W / FORMA_FOTO.largura;
const silhuetaDaFoto = (): Silhueta => silhuetaDePerfil(FORMA_FOTO);

/** Perfil com só o lado `lado` à vista: nariz à frente (`nariz` em x, com a orelha em 0,5), ombro em y = 0,25 e quadril em y = 0,5. */
function perfil(lado: 'D' | 'E', nariz: number | null, sobre: Partial<Record<keyof typeof I, Landmark>> = {}): Landmark[] {
  const a: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.1 }));
  const v = (x: number, y: number): Landmark => ({ x, y, visibility: 0.9 });
  a[I[lado === 'D' ? 'orelhaD' : 'orelhaE']] = v(0.5, 0.0625);
  a[I[lado === 'D' ? 'ombroD' : 'ombroE']] = v(0.5, 0.25);
  a[I[lado === 'D' ? 'quadrilD' : 'quadrilE']] = v(0.5, 0.5);
  if (nariz !== null) a[I.nariz] = v(nariz, 0.0625);
  for (const [k, l] of Object.entries(sobre) as [keyof typeof I, Landmark][]) a[I[k]] = l;
  return a;
}
const OLHA_DIREITA = 0.59375, OLHA_ESQUERDA = 0.40625;
const sugestao = (lm: Landmark[], lado: 'D' | 'E' | undefined, silhueta: Silhueta | null) => sugerirPontos(lm, 'perfil', W, H, lado, { silhueta });
/** Para a foto de 1024 px: a borda das costas da forma na linha do ponto (no lado esquerdo da imagem; o espelho usa 1024 − x). */
const costasNaFoto = (q: Ponto) => bordaDasCostas(FORMA_FOTO, q.y / ESCALA - 0.5) * ESCALA;

describe('curvas-coluna na sugestão de pontos do perfil', () => {
  it('a medida deixou de ser só à mão: tem sugestão e a origem, e já não tem o motivo de "só à mão"', () => {
    expect(COLUNA.sugerir).toBeTypeOf('function');
    expect(COLUNA.origemSugestao).toBe(ORIGEM);
    expect(COLUNA.semAuto).toBeUndefined();
    expect(COLUNA.motivoSemAuto).toBeUndefined();
  });

  it('com a silhueta, o perfil direito marca os cinco pontos pelo contorno das costas e avisa que é estimativa', () => {
    const s = sugestao(perfil('D', OLHA_DIREITA), 'D', silhuetaDaFoto());
    const p = s.sugeridos['curvas-coluna'];
    expect(p).toHaveLength(5);
    for (let i = 1; i < 5; i++) expect(p[i].y).toBeGreaterThan(p[i - 1].y);
    for (const q of p) expect(Math.abs(q.x - costasNaFoto(q)), `ponto em y = ${q.y}`).toBeLessThan(2 * ESCALA);
    expect(s.pelaSilhueta).toContain('curvas-coluna');
    expect(s.origens['curvas-coluna']).toBe(ORIGEM);
    expect(s.descartados.find((d) => d.medidaId === 'curvas-coluna')).toBeUndefined();
    const { cifose, lordose } = cifoseELordose(p);
    expect(Math.abs(cifose - PADRAO.cifose)).toBeLessThan(2);
    expect(Math.abs(lordose - PADRAO.lordose)).toBeLessThan(2);
  });

  it('o perfil esquerdo (paciente olhando para a esquerda, foto no espelho) marca os mesmos pontos do outro lado da foto', () => {
    const direito = sugestao(perfil('D', OLHA_DIREITA), 'D', silhuetaDaFoto()).sugeridos['curvas-coluna'];
    const esquerdo = sugestao(perfil('E', OLHA_ESQUERDA), 'E', espelhar(silhuetaDaFoto())).sugeridos['curvas-coluna'];
    expect(esquerdo).toHaveLength(5);
    esquerdo.forEach((q, i) => {
      expect(q.y).toBeCloseTo(direito[i].y, 6);
      expect(q.x).toBeCloseTo(W - direito[i].x, 3);
    });
  });

  it('sem a silhueta (o modelo não devolveu o contorno), a medida não é sugerida e o motivo vai para o painel "Não marquei"', () => {
    const s = sugestao(perfil('D', OLHA_DIREITA), 'D', null);
    expect(s.sugeridos['curvas-coluna']).toBeUndefined();
    expect(s.pelaSilhueta).not.toContain('curvas-coluna');
    expect(s.descartados.find((d) => d.medidaId === 'curvas-coluna')).toEqual({ medidaId: 'curvas-coluna', motivo: 'sem o contorno do corpo na foto; marque os 5 pontos à mão' });
  });

  it('a silhueta com outra proporção que a foto é ignorada, como se não houvesse', () => {
    const quadrada = silhuetaDePerfil({ ...F, largura: 300, altura: 300, ombro: 60, quadril: 150, costasEm: 70, espessura: 55 });
    const s = sugestao(perfil('D', OLHA_DIREITA), 'D', quadrada);
    expect(s.sugeridos['curvas-coluna']).toBeUndefined();
    expect(s.descartados.find((d) => d.medidaId === 'curvas-coluna')?.motivo).toBe('sem o contorno do corpo na foto; marque os 5 pontos à mão');
  });

  it('sem o ombro e o quadril do lado da foto, o motivo diz o que faltou', () => {
    const lm = perfil('D', OLHA_DIREITA, { ombroD: { x: 0.5, y: 0.25, visibility: 0.1 }, quadrilD: { x: 0.5, y: 0.5, visibility: 0.1 } });
    const s = sugestao(lm, 'D', silhuetaDaFoto());
    expect(s.sugeridos['curvas-coluna']).toBeUndefined();
    expect(s.descartados.find((d) => d.medidaId === 'curvas-coluna')?.motivo).toBe('não achei o ombro direito e o quadril direito');
  });

  it('o contorno sem curvas legíveis (braço atrás das costas) vira o motivo do contorno, não pontos', () => {
    const comBraco = silhuetaDePerfil({ ...FORMA_FOTO, cifose: 0.12 });
    const dados = Uint8Array.from(comBraco.dados);
    // Um bloco de corpo à esquerda das costas, nas linhas do meio: como um antebraço atrás da coluna.
    for (let j = 170; j < 200; j++) for (let i = 20; i < 50; i++) dados[j * comBraco.largura + i] = 255;
    const s = sugestao(perfil('D', OLHA_DIREITA), 'D', { ...comBraco, dados });
    expect(s.sugeridos['curvas-coluna']).toBeUndefined();
    expect(s.descartados.find((d) => d.medidaId === 'curvas-coluna')?.motivo).toBe(MOTIVOS.degrau);
  });

  describe('para onde o paciente olha (decide de que lado ficam as costas)', () => {
    const costasNaDireita = () => espelhar(silhuetaDaFoto());
    // Os cinco pontos sobre a borda das costas (e não sobre a do peito, 220 px adiante): na silhueta espelhada as costas ficam na direita.
    const naBordaDasCostas = (p: Ponto[] | undefined, espelhada: boolean) =>
      p?.length === 5 && p.every((q) => Math.abs(q.x - (espelhada ? W - costasNaFoto(q) : costasNaFoto(q))) < 2 * ESCALA);

    it('o nariz à esquerda da orelha manda ler a borda da direita, mesmo no "perfil direito"', () => {
      expect(naBordaDasCostas(sugestao(perfil('D', OLHA_ESQUERDA), 'D', costasNaDireita()).sugeridos['curvas-coluna'], true)).toBe(true);
      expect(naBordaDasCostas(sugestao(perfil('E', OLHA_DIREITA), 'E', silhuetaDaFoto()).sugeridos['curvas-coluna'], false)).toBe(true);
    });

    it('sem o nariz à vista, vale o lado do perfil: o direito olha para a direita (costas à esquerda) e o esquerdo, para a esquerda', () => {
      expect(naBordaDasCostas(sugestao(perfil('D', null), 'D', silhuetaDaFoto()).sugeridos['curvas-coluna'], false)).toBe(true);
      expect(naBordaDasCostas(sugestao(perfil('E', null), 'E', costasNaDireita()).sugeridos['curvas-coluna'], true)).toBe(true);
    });

    it('nariz quase na vertical da orelha (menos de 2% da largura) também não decide: vale o lado do perfil', () => {
      expect(naBordaDasCostas(sugestao(perfil('D', 0.505), 'D', silhuetaDaFoto()).sugeridos['curvas-coluna'], false)).toBe(true);
      // Com 3% de diferença, decide: nariz à esquerda da orelha, mesmo no perfil direito.
      expect(naBordaDasCostas(sugestao(perfil('D', 0.47), 'D', costasNaDireita()).sugeridos['curvas-coluna'], true)).toBe(true);
    });

    it('sem a orelha do lado da foto, usa a outra orelha para comparar com o nariz', () => {
      const lm = perfil('D', OLHA_ESQUERDA, {
        orelhaD: { x: 0.5, y: 0.0625, visibility: 0.1 },
        orelhaE: { x: 0.5, y: 0.0625, visibility: 0.9 },
      });
      expect(naBordaDasCostas(sugestao(lm, 'D', costasNaDireita()).sugeridos['curvas-coluna'], true)).toBe(true);
    });

    it('as costas lidas do lado errado não passam por este teste: a borda do peito fica a 220 px das costas', () => {
      // Perfil direito com nariz à direita lendo a silhueta espelhada (costas à direita): lê a borda de dentro, a do peito.
      const peito = sugestao(perfil('D', OLHA_DIREITA), 'D', costasNaDireita()).sugeridos['curvas-coluna'];
      expect(naBordaDasCostas(peito, true)).toBe(false);
    });
  });
});
