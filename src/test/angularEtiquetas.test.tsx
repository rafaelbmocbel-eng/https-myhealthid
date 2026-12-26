import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { calcularResultados, itensDaAnalise, OPCOES_ANALISE_PADRAO, type AnaliseFoto, type AnaliseFotoJson } from '@/lib/angular/analise';
import { contextoDesenho, type ItemDesenho } from '@/lib/angular/desenho';
import { pintarItens } from '@/lib/angular/desenharCanvas';
import { ESTILO_PADRAO, type EstiloMarcacao } from '@/lib/angular/estilo';
import { posicionarEtiquetas, unidadeDaEtiqueta, type PedidoDeEtiqueta } from '@/lib/angular/etiquetas';
import { ETIQUETAS_DA_MEDIDA, estaAlinhada, palavraDoSentido } from '@/lib/angular/leituraDasMedidas';
import { MEDIDAS, type Ponto } from '@/lib/angular/medidas';
import { ItensSvg } from '@/components/angular/MarcacaoSvg';

type Etiqueta = Extract<ItemDesenho, { tipo: 'etiqueta' }>;

const P = (x: number, y: number): Ponto => ({ x, y });
const LARGURA = 390, ALTURA = 520;
const etiquetas = (itens: ItemDesenho[]) => itens.filter((i): i is Etiqueta => i.tipo === 'etiqueta');
const doGrupo = (itens: ItemDesenho[], grupo: string) => etiquetas(itens).filter((e) => e.grupo === grupo);
const textos = (e: Etiqueta) => e.textos.map((t) => t.texto);
const selos = (itens: ItemDesenho[]) => etiquetas(itens).filter((e) => e.grupo === undefined);
const caixas = (itens: ItemDesenho[]) => etiquetas(itens).filter((e) => e.grupo !== undefined);

// Figura de manequim: coordenadas inventadas num quadro de 390 × 520 (unidade da etiqueta = 1).
function frente(espelhar = false): AnaliseFotoJson {
  const q = (x: number, y: number) => P(espelhar ? LARGURA - x : x, y);
  return {
    vista: espelhar ? 'costas' : 'frente', largura: LARGURA, altura: ALTURA, giro: null, cmPorPx: null, opcoes: { ...OPCOES_ANALISE_PADRAO },
    pontos: {
      cabeca: [q(174, 80), q(218, 75)],
      'cabeca-ombros': [q(174, 80), q(218, 75), q(146, 119), q(244, 117)],
      ombros: [q(146, 119), q(244, 117)],
      'braco-d': [q(140, 127), q(128, 194)], 'braco-e': [q(250, 125), q(262, 190)],
      cotovelos: [q(128, 194), q(262, 190)],
      tronco: [q(195, 112), q(197, 266)],
      quadris: [q(171, 270), q(219, 269)],
      'joelho-d': [q(171, 270), q(169.8, 372), q(166, 462)], 'joelho-e': [q(219, 269), q(220.3, 371), q(224, 461)],
      'linha-joelhos': [q(169.8, 372), q(220.3, 371)],
      'linha-tornozelos': [q(166, 462), q(224, 461)],
    },
  };
}

function perfil(olhaPara: 'direita' | 'esquerda'): AnaliseFotoJson {
  const q = (x: number, y: number) => P(olhaPara === 'direita' ? x : LARGURA - x, y);
  return {
    vista: 'perfil', lado: olhaPara === 'direita' ? 'D' : 'E', largura: LARGURA, altura: ALTURA, giro: null, cmPorPx: null, opcoes: { ...OPCOES_ANALISE_PADRAO, olhaPara },
    pontos: {
      'cabeca-anterior': [q(204, 76), q(190, 127)],
      cva: [q(204, 76), q(172, 118)],
      'curvas-coluna': [q(172, 118), q(157, 172), q(160, 230), q(172, 258), q(160, 292)],
      'tronco-perfil': [q(190, 127), q(191, 284)],
      'quadril-perfil': [q(190, 127), q(191, 284), q(192.9, 386)],
      joelho: [q(191, 284), q(192.9, 386), q(192, 462)],
      'perna-vertical': [q(192.9, 386), q(192, 462)],
      'tornozelo-perfil': [q(192.9, 386), q(192, 462), q(176, 479), q(240, 478)],
    },
  };
}

const unidade = (estilo: EstiloMarcacao = ESTILO_PADRAO, w = LARGURA, h = ALTURA) => unidadeDaEtiqueta(contextoDesenho(w, h, estilo));

describe('leitura das medidas: "alinhado" e a palavra do lado', () => {
  it('alinhado é o desvio de até 3° do ideal (0°, 90° ou 180°), arredondado a uma casa', () => {
    expect(estaAlinhada('ombros', 3)).toBe(true);
    expect(estaAlinhada('ombros', 3.04)).toBe(true);
    expect(estaAlinhada('ombros', 3.1)).toBe(false);
    expect(estaAlinhada('joelho-d', 177)).toBe(true);
    expect(estaAlinhada('joelho-d', 176.9)).toBe(false);
    expect(estaAlinhada('joelho', 180)).toBe(true);
    expect(estaAlinhada('tornozelo-perfil', 93)).toBe(true);
    expect(estaAlinhada('tornozelo-perfil', 86.9)).toBe(false);
    expect(estaAlinhada('cabeca-ombros-angulo-dir', 92.5)).toBe(true);
  });

  it('só as medidas com ideal geométrico ficam "alinhadas": craniovertebral, curvas, pelve de perfil, retropé e carregamento nunca', () => {
    for (const id of ['cva', 'cifose', 'lordose', 'curvas-coluna', 'pelve-perfil', 'retrope-d', 'carregamento-d', 'punho-e', 'protracao-ombro', 'angulo-q-d']) {
      expect(estaAlinhada(id, 1), id).toBe(false);
    }
    expect(estaAlinhada('ombros', 1, 'cm')).toBe(false);
  });

  it('troca a palavra do lado por "alinhado" dentro de 3° e a mantém acima', () => {
    expect(palavraDoSentido({ id: 'joelho-d', valor: 178, sentido: 'valgo' })).toBe('alinhado');
    expect(palavraDoSentido({ id: 'joelho-d', valor: 175, sentido: 'valgo' })).toBe('valgo');
    expect(palavraDoSentido({ id: 'joelho-e', valor: 175, sentido: 'varo' })).toBe('varo');
    expect(palavraDoSentido({ id: 'cabeca-anterior', valor: 2, sentido: 'cabeça à frente do ombro' })).toBe('alinhado');
    expect(palavraDoSentido({ id: 'cabeca-anterior', valor: 12, sentido: 'cabeça à frente do ombro' })).toBe('à frente');
    expect(palavraDoSentido({ id: 'cabeca-anterior', valor: 12, sentido: 'cabeça atrás do ombro' })).toBe('atrás');
    expect(palavraDoSentido({ id: 'perna-vertical', valor: 8, sentido: 'joelho à frente' })).toBe('joelho à frente');
    expect(palavraDoSentido({ id: 'braco-d', valor: 9, sentido: 'afastado do tronco' })).toBe('afastado');
    expect(palavraDoSentido({ id: 'braco-d', valor: 9, sentido: 'junto do tronco' })).toBe('junto');
    expect(palavraDoSentido({ id: 'braco-e', valor: 2.9, sentido: 'afastado do tronco' })).toBe('alinhado');
    expect(palavraDoSentido({ id: 'quadril-perfil', valor: 165, sentido: 'extensão' })).toBe('extensão');
    expect(palavraDoSentido({ id: 'tornozelo-perfil', valor: 80, sentido: 'dorsiflexão' })).toBe('dorsiflexão');
    expect(palavraDoSentido({ id: 'punho-d', valor: 4, sentido: 'mão para fora' })).toBe('para fora');
    expect(palavraDoSentido({ id: 'retrope-d', valor: 1, sentido: 'valgo' })).toBe('valgo');
  });

  it('nas linhas de nível a palavra diz o lado mais alto; na cabeça, para onde ela inclina', () => {
    expect(palavraDoSentido({ id: 'ombros', valor: 5, texto: 'Linha dos ombros: 5,0° com a horizontal, lado direito mais alto.' })).toBe('D mais alto');
    expect(palavraDoSentido({ id: 'quadris', valor: 5, texto: 'Linha dos quadris: 5,0° com a horizontal, lado esquerdo mais alto.' })).toBe('E mais alto');
    expect(palavraDoSentido({ id: 'ombros', valor: 2, texto: 'Linha dos ombros: 2,0° com a horizontal, lado direito mais alto.' })).toBe('alinhado');
    expect(palavraDoSentido({ id: 'cabeca', valor: 5, texto: 'Linha da cabeça: 5,0° com a horizontal, lado direito mais alto.' })).toBe('para E');
    expect(palavraDoSentido({ id: 'cabeca', valor: 5, texto: 'Linha da cabeça: 5,0° com a horizontal, lado esquerdo mais alto.' })).toBe('para D');
    expect(palavraDoSentido({ id: 'ombros', valor: 5, texto: 'Linha dos ombros nivelada (0,0°).' })).toBeUndefined();
    expect(palavraDoSentido({ id: 'tronco', valor: 6, texto: 'Tronco a 6,0° da vertical.' })).toBe('desviado');
  });

  it('toda medida da postura (menos o fio de prumo) tem etiqueta, e toda etiqueta é de uma medida que existe', () => {
    const postura = MEDIDAS.filter((m) => m.grupo === 'postura' && m.desenho !== 'prumo').map((m) => m.id);
    expect(postura.filter((id) => !ETIQUETAS_DA_MEDIDA[id])).toEqual([]);
    expect(Object.keys(ETIQUETAS_DA_MEDIDA).filter((id) => !postura.includes(id))).toEqual([]);
    for (const m of MEDIDAS.filter((x) => x.grupo !== 'postura' || x.desenho === 'prumo')) expect(ETIQUETAS_DA_MEDIDA[m.id], m.id).toBeUndefined();
  });

  it('as etiquetas de dois resultados e as de extra apontam para resultados que a medida produz', () => {
    for (const [id, especs] of Object.entries(ETIQUETAS_DA_MEDIDA)) {
      const m = MEDIDAS.find((x) => x.id === id)!;
      const ids = [id, ...(m.extras ?? []).map((e) => `${id}-${e.id}`)];
      for (const e of especs) for (const r of e.resultados ?? []) expect(ids, `${id} → ${r}`).toContain(r);
    }
  });
});

describe('etiquetas na foto de frente', () => {
  it('sem pedir etiquetas a foto sai como sempre: números junto dos pontos e nenhuma caixa', () => {
    const a = frente();
    const padrao = itensDaAnalise(a, ESTILO_PADRAO);
    expect(etiquetas(padrao)).toHaveLength(0);
    expect(padrao.filter((i) => i.tipo === 'rotulo').length).toBeGreaterThan(5);
    expect(itensDaAnalise(a, ESTILO_PADRAO, { etiquetas: false })).toEqual(padrao);
  });

  it('cada medida ganha uma etiqueta com o nome, o número e a palavra do lado, e o número sai de junto do ponto', () => {
    const itens = itensDaAnalise(frente(), ESTILO_PADRAO, { etiquetas: true });
    const nomes = caixas(itens).map((e) => e.textos[0].texto).sort();
    expect(nomes).toEqual(['Braço D', 'Braço E', 'Cabeça', 'Cabeça × ombros', 'Cotovelos', 'Joelho D', 'Joelho E', 'Linha dos joelhos', 'Ombros', 'Quadris', 'Tornozelos', 'Tronco'].sort());
    expect(itens.filter((i) => i.tipo === 'rotulo')).toHaveLength(0);
    const sem = itensDaAnalise(frente(), ESTILO_PADRAO);
    for (const tipo of ['reta', 'arco', 'ponto'] as const) expect(itens.filter((i) => i.tipo === tipo)).toEqual(sem.filter((i) => i.tipo === tipo));
  });

  it('o número vem com a palavra do lado e "alinhado" aparece dentro de 3°, mantendo o número', () => {
    const itens = itensDaAnalise(frente(), ESTILO_PADRAO, { etiquetas: true });
    const joelhoD = doGrupo(itens, 'joelho-d')[0];
    expect(textos(joelhoD)).toEqual(['Joelho D', '178,3°', 'alinhado']);
    expect(textos(doGrupo(itens, 'ombros')[0])).toEqual(['Ombros', '1,2°', 'alinhado']);
    expect(textos(doGrupo(itens, 'cabeca')[0])).toEqual(['Cabeça', '6,5°', 'para D']);
    expect(textos(doGrupo(itens, 'braco-d')[0])).toEqual(['Braço D', '10,2°', 'afastado']);
    expect(textos(doGrupo(itens, 'cabeca-ombros')[0]).slice(0, 2)).toEqual(['Cabeça × ombros', 'D 84,7° · E 95,3°']);
  });

  it('os dois ângulos do triângulo cabeça × ombros na etiqueta são os mesmos da lista de resultados e fecham 180°', () => {
    const a = frente();
    const r = calcularResultados(a);
    const dir = r.find((x) => x.id === 'cabeca-ombros-angulo-dir')!.valor, esq = r.find((x) => x.id === 'cabeca-ombros-angulo-esq')!.valor;
    expect(dir + esq).toBeCloseTo(180, 6);
    const virgula = (v: number) => v.toFixed(1).replace('.', ',');
    expect(textos(doGrupo(itensDaAnalise(a, ESTILO_PADRAO, { etiquetas: true }), 'cabeca-ombros')[0])[1]).toBe(`D ${virgula(dir)}° · E ${virgula(esq)}°`);
  });

  it('cada linha sai da borda de dentro da caixa e termina num ponto marcado da medida', () => {
    const a = frente();
    const itens = itensDaAnalise(a, ESTILO_PADRAO, { etiquetas: true });
    for (const e of caixas(itens)) {
      expect(e.guia, e.grupo).toBeDefined();
      const borda = e.x < LARGURA / 2 ? e.x + e.largura : e.x;
      expect(e.guia!.de.x).toBeCloseTo(borda, 6);
      expect(e.guia!.de.y).toBeCloseTo(e.y + e.altura / 2, 6);
      if (e.grupo === 'cabeca-ombros' || e.grupo === 'tronco' || e.grupo?.startsWith('braco')) continue;
      const pontos = a.pontos[e.grupo!];
      expect(pontos.some((p) => Math.abs(p.x - e.guia!.ate.x) < 1e-6 && Math.abs(p.y - e.guia!.ate.y) < 1e-6), e.grupo).toBe(true);
    }
  });

  it('as caixas ficam dentro da foto, nas duas margens, sem se tocar e longe dos selos', () => {
    const u = unidade();
    const itens = itensDaAnalise(frente(), ESTILO_PADRAO, { etiquetas: true });
    const todas = caixas(itens);
    for (const e of todas) {
      expect(e.x).toBeGreaterThanOrEqual(0);
      expect(e.x + e.largura).toBeLessThanOrEqual(LARGURA);
      expect(e.y).toBeGreaterThanOrEqual(54 * u - 1e-6);
      expect(e.y + e.altura).toBeLessThanOrEqual(ALTURA);
      expect(e.largura).toBeLessThanOrEqual(118 * u + 1e-6);
    }
    for (const lado of [(e: Etiqueta) => e.x < LARGURA / 2, (e: Etiqueta) => e.x >= LARGURA / 2]) {
      const coluna = todas.filter(lado).sort((x, y) => x.y - y.y);
      for (let i = 1; i < coluna.length; i++) expect(coluna[i].y - (coluna[i - 1].y + coluna[i - 1].altura)).toBeGreaterThanOrEqual(4 * u - 1e-6);
    }
    for (const s of selos(itens)) for (const e of todas) {
      const separados = e.x + e.largura <= s.x || s.x + s.largura <= e.x || e.y >= s.y + 40 * u || s.y >= e.y + e.altura;
      expect(separados, `${e.grupo} × selo`).toBe(true);
    }
  });

  it('o lado direito do paciente aparece à esquerda da imagem, com os selos D e E, e o que está no meio se reparte entre as colunas', () => {
    const itens = itensDaAnalise(frente(), ESTILO_PADRAO, { etiquetas: true });
    const lado = (grupo: string) => (doGrupo(itens, grupo)[0].x < LARGURA / 2 ? 'esq' : 'dir');
    expect(lado('braco-d')).toBe('esq');
    expect(lado('braco-e')).toBe('dir');
    expect(lado('joelho-d')).toBe('esq');
    expect(lado('joelho-e')).toBe('dir');
    const [esquerdo, direito] = selos(itens).sort((a, b) => a.x - b.x);
    expect(esquerdo.textos[0].texto).toBe('D');
    expect(direito.textos[0].texto).toBe('E');
    expect(esquerdo.textos[1].texto).toBe('do paciente');
    const naEsquerda = caixas(itens).filter((e) => e.x < LARGURA / 2).length;
    expect(Math.abs(naEsquerda - (caixas(itens).length - naEsquerda))).toBeLessThanOrEqual(1);
  });

  it('de costas o lado direito do paciente aparece à direita: os selos trocam e as caixas acompanham o ponto', () => {
    const itens = itensDaAnalise(frente(true), ESTILO_PADRAO, { etiquetas: true });
    const [esquerdo, direito] = selos(itens).sort((a, b) => a.x - b.x);
    expect([esquerdo.textos[0].texto, direito.textos[0].texto]).toEqual(['E', 'D']);
    expect(doGrupo(itens, 'braco-d')[0].x).toBeGreaterThan(LARGURA / 2);
    expect(doGrupo(itens, 'braco-e')[0].x).toBeLessThan(LARGURA / 2);
  });

  it('a linha de nível liga na ponta do lado em que a caixa ficou, sem atravessar o corpo', () => {
    const a = frente();
    const itens = itensDaAnalise(a, ESTILO_PADRAO, { etiquetas: true });
    for (const id of ['ombros', 'quadris', 'cotovelos', 'linha-joelhos', 'linha-tornozelos', 'cabeca']) {
      const e = doGrupo(itens, id)[0];
      const [p0, p1] = a.pontos[id];
      const [menor, maior] = p0.x <= p1.x ? [p0, p1] : [p1, p0];
      expect(e.guia!.ate, id).toEqual(e.x < LARGURA / 2 ? menor : maior);
    }
  });

  it('sai igual a cada execução', () => {
    expect(itensDaAnalise(frente(), ESTILO_PADRAO, { etiquetas: true })).toEqual(itensDaAnalise(frente(), ESTILO_PADRAO, { etiquetas: true }));
  });

  it('sem o rótulo ligado no estilo não há etiqueta nem selo', () => {
    const itens = itensDaAnalise(frente(), { ...ESTILO_PADRAO, mostrarRotulo: false }, { etiquetas: true });
    expect(etiquetas(itens)).toHaveLength(0);
    expect(itens.filter((i) => i.tipo === 'rotulo')).toHaveLength(0);
  });

  it('a medida marcada pela metade não ganha etiqueta, e sem nenhuma medida não há selo', () => {
    const a = frente();
    a.pontos = { ombros: [a.pontos.ombros[0]] };
    expect(etiquetas(itensDaAnalise(a, ESTILO_PADRAO, { etiquetas: true }))).toHaveLength(0);
  });

  it('o tamanho acompanha a foto e o tamanho do rótulo escolhido no estilo', () => {
    const larga = itensDaAnalise(frente(), ESTILO_PADRAO, { etiquetas: true });
    const a2 = frente();
    const dobro: AnaliseFotoJson = { ...a2, largura: LARGURA * 2, altura: ALTURA * 2, pontos: Object.fromEntries(Object.entries(a2.pontos).map(([id, ps]) => [id, ps.map((p) => P(p.x * 2, p.y * 2))])) };
    const grande = itensDaAnalise(dobro, ESTILO_PADRAO, { etiquetas: true });
    expect(doGrupo(grande, 'ombros')[0].altura).toBeCloseTo(doGrupo(larga, 'ombros')[0].altura * 2, 6);
    expect(doGrupo(grande, 'ombros')[0].textos[1].fonte).toBeCloseTo(doGrupo(larga, 'ombros')[0].textos[1].fonte * 2, 6);
    const maior = itensDaAnalise(frente(), { ...ESTILO_PADRAO, tamanhoRotulo: 48 }, { etiquetas: true });
    expect(doGrupo(maior, 'ombros')[0].altura).toBeCloseTo(doGrupo(larga, 'ombros')[0].altura * 1.2, 6);
  });

  it('na escala do celular (390 px) o número sai com 12,5 px, como no desenho aprovado', () => {
    const itens = itensDaAnalise(frente(), ESTILO_PADRAO, { etiquetas: true });
    const e = doGrupo(itens, 'ombros')[0];
    expect(e.textos[1].fonte).toBeCloseTo(12.5, 6);
    expect(e.textos[0].fonte).toBeCloseTo(9, 6);
    expect(e.altura).toBeCloseTo(33, 6);
  });

  it('com escala marcada a diferença em cm vai antes do ângulo, como no rótulo de antes', () => {
    const a = { ...frente(), cmPorPx: 0.5 };
    const itens = itensDaAnalise(a, ESTILO_PADRAO, { etiquetas: true });
    expect(textos(doGrupo(itens, 'ombros')[0])[1]).toMatch(/^\d+,\d cm · 1,2°$/);
  });

  it('a medida ativa não precisa de tratamento à parte: o grupo da etiqueta é o da medida, para esmaecer junto com as retas', () => {
    const itens = itensDaAnalise(frente(), ESTILO_PADRAO, { etiquetas: true });
    for (const e of caixas(itens)) expect(Object.keys(frente().pontos)).toContain(e.grupo);
  });
});

describe('etiquetas na foto de perfil', () => {
  it('as costas ficam de um lado e a frente do outro, conforme para onde o paciente olha', () => {
    for (const olha of ['direita', 'esquerda'] as const) {
      const itens = itensDaAnalise(perfil(olha), ESTILO_PADRAO, { etiquetas: true });
      const naEsquerda = (grupo: string) => doGrupo(itens, grupo)[0].x < LARGURA / 2;
      const costas = olha === 'direita';
      for (const g of ['cva', 'curvas-coluna', 'tronco-perfil', 'quadril-perfil']) expect(naEsquerda(g), `${g} olhando para a ${olha}`).toBe(costas);
      for (const g of ['cabeca-anterior', 'joelho', 'perna-vertical', 'tornozelo-perfil']) expect(naEsquerda(g), `${g} olhando para a ${olha}`).toBe(!costas);
    }
  });

  it('cifose e lordose saem em duas etiquetas, cada uma no seu ápice, e o craniovertebral leva o nome do ponto C7', () => {
    const a = perfil('direita');
    const itens = itensDaAnalise(a, ESTILO_PADRAO, { etiquetas: true });
    const curvas = doGrupo(itens, 'curvas-coluna');
    expect(curvas.map((e) => e.textos[0].texto).sort()).toEqual(['Cifose torácica', 'Lordose lombar']);
    const [cifose, lordose] = [curvas.find((e) => e.textos[0].texto === 'Cifose torácica')!, curvas.find((e) => e.textos[0].texto === 'Lordose lombar')!];
    expect(cifose.guia!.ate).toEqual(a.pontos['curvas-coluna'][1]);
    expect(lordose.guia!.ate).toEqual(a.pontos['curvas-coluna'][3]);
    const cva = doGrupo(itens, 'cva')[0];
    expect(cva.textos[0].texto).toBe('Craniovertebral (C7–orelha)');
    expect(cva.guia!.ate).toEqual(a.pontos.cva[1]);
    expect(cva.largura).toBeLessThanOrEqual(150 + 1e-6);
  });

  it('o selo do perfil diz o lado e para onde o paciente olha, e não há selos D e E', () => {
    const direito = selos(itensDaAnalise(perfil('direita'), ESTILO_PADRAO, { etiquetas: true }));
    expect(direito).toHaveLength(1);
    expect(direito[0].textos[0].texto).toBe('Perfil direito · olha para a direita →');
    const esquerdo = selos(itensDaAnalise(perfil('esquerda'), ESTILO_PADRAO, { etiquetas: true }));
    expect(esquerdo[0].textos[0].texto).toBe('Perfil esquerdo · olha para a esquerda ←');
  });

  it('a palavra do lado vem do cálculo: cabeça à frente do ombro, flexão e dorsiflexão', () => {
    const itens = itensDaAnalise(perfil('direita'), ESTILO_PADRAO, { etiquetas: true });
    expect(textos(doGrupo(itens, 'cabeca-anterior')[0])).toEqual(['Cabeça × ombro', '15,4°', 'à frente']);
    expect(textos(doGrupo(itens, 'cva')[0])).toEqual(['Craniovertebral (C7–orelha)', '52,7°']);
    expect(textos(doGrupo(itens, 'tornozelo-perfil')[0])).toEqual(['Tornozelo', '88,4°', 'alinhado']);
  });
});

describe('posição das caixas', () => {
  const contexto = contextoDesenho(LARGURA, ALTURA, ESTILO_PADRAO);
  const pedido = (nome: string, y: number, extra: Partial<PedidoDeEtiqueta> = {}): PedidoDeEtiqueta => ({ grupo: nome, nome, valor: '1,0°', ancora: P(100, y), ...extra });

  it('empilha as caixas da mesma altura sem se tocarem e sem sair pelo fundo', () => {
    const pedidos = Array.from({ length: 12 }, (_, i) => pedido(`m${i}`, 470 + i, { lado: 'esq' }));
    const itens = etiquetas(posicionarEtiquetas(pedidos, contexto, { vista: 'frente', eixoX: 195 })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < itens.length; i++) expect(itens[i].y).toBeGreaterThanOrEqual(itens[i - 1].y + itens[i - 1].altura);
    expect(itens.at(-1)!.y + itens.at(-1)!.altura).toBeLessThanOrEqual(ALTURA);
    expect(itens[0].y).toBeGreaterThanOrEqual(0);
  });

  it('nome comprido encolhe a fonte para caber, e a palavra do lado desce para a terceira linha quando falta largura', () => {
    const longo = posicionarEtiquetas([pedido('Nome muito comprido de uma medida qualquer', 200, { lado: 'esq', sentido: 'palavra' })], contexto, { vista: 'frente', eixoX: 195 })[0] as Etiqueta;
    expect(longo.largura).toBeLessThanOrEqual(118 + 1e-6);
    expect(longo.textos[0].fonte).toBeLessThan(9);
    const empilhada = posicionarEtiquetas([pedido('Cabeça × ombros', 200, { lado: 'esq', valor: 'D 96,0° · E 84,0°', sentido: 'alinhado' })], contexto, { vista: 'frente', eixoX: 195 })[0] as Etiqueta;
    expect(empilhada.altura).toBeCloseTo(46, 6);
    expect(empilhada.textos[2].x).toBe(empilhada.textos[1].x);
  });

  it('sem pedidos não há nada para desenhar', () => {
    expect(posicionarEtiquetas([], contexto, { vista: 'frente', eixoX: 195 })).toEqual([]);
  });
});

describe('pintura das etiquetas', () => {
  afterEach(() => vi.restoreAllMocks());

  it('na tela, cada caixa vira um retângulo com os textos e a linha até o ponto', () => {
    const itens = itensDaAnalise(frente(), ESTILO_PADRAO, { etiquetas: true });
    const { container } = render(<svg><ItensSvg itens={itens} /></svg>);
    const textosNaTela = Array.from(container.querySelectorAll('text')).map((t) => t.textContent);
    expect(textosNaTela).toContain('Joelho D');
    expect(textosNaTela).toContain('178,3°');
    expect(textosNaTela).toContain('do paciente');
    expect(container.querySelectorAll('rect')).toHaveLength(etiquetas(itens).length);
    const guias = etiquetas(itens).filter((e) => e.guia).length;
    expect(Array.from(container.querySelectorAll('line')).length).toBeGreaterThanOrEqual(guias);
  });

  it('a medida que não é a ativa esmaece junto com a etiqueta', () => {
    const itens = itensDaAnalise(frente(), ESTILO_PADRAO, { etiquetas: true });
    const { container } = render(<svg><ItensSvg itens={itens} opacidadePorGrupo={{ ombros: 0.6 }} /></svg>);
    const grupo = Array.from(container.querySelectorAll('g[opacity="0.6"]')).find((g) => g.textContent?.includes('Ombros'));
    expect(grupo).toBeDefined();
  });

  it('no canvas (PDF e imagem), escreve os textos de cada caixa com o tamanho de fonte certo', () => {
    const escritos: { texto: string; fonte: string }[] = [];
    let fonte = '';
    let cantos = 0;
    const ctx = new Proxy({} as Record<string, unknown>, {
      get(t, k: string) {
        if (k === 'fillText') return (texto: string) => { escritos.push({ texto, fonte }); };
        if (k === 'arcTo') return () => { cantos += 1; };
        return k in t ? t[k] : () => undefined;
      },
      set(t, k: string, v) { if (k === 'font') fonte = v as string; t[k] = v; return true; },
    }) as unknown as CanvasRenderingContext2D;
    pintarItens(ctx, itensDaAnalise(frente(), ESTILO_PADRAO, { etiquetas: true }));
    expect(escritos.map((e) => e.texto)).toEqual(expect.arrayContaining(['Ombros', '1,2°', 'alinhado', 'D', 'E']));
    const tamanho = (texto: string) => parseFloat(escritos.find((e) => e.texto === texto)!.fonte.split(' ')[1]);
    expect(escritos.find((e) => e.texto === '1,2°')!.fonte).toMatch(/^700 .*px Helvetica, Arial, sans-serif$/);
    expect(escritos.find((e) => e.texto === 'Ombros')!.fonte).toMatch(/^400 /);
    expect(tamanho('1,2°')).toBeCloseTo(12.5, 6);
    expect(tamanho('Ombros')).toBeCloseTo(9, 6);
    expect(cantos).toBe(4 * etiquetas(itensDaAnalise(frente(), ESTILO_PADRAO, { etiquetas: true })).length);
  });

  it('a imagem para o PDF leva as etiquetas', async () => {
    const { imagemParaPdf } = await import('@/lib/angular/analise');
    const escritos: string[] = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this } as Record<string, unknown>, {
        get(t, k: string) { return k === 'fillText' ? (texto: string) => { escritos.push(texto); } : k in t ? t[k] : () => undefined; },
        set() { return true; },
      }) as unknown as RenderingContext;
    } as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,AA==');
    const a: AnaliseFoto = { ...frente(), imagem: {} as CanvasImageSource };
    expect(imagemParaPdf(a, ESTILO_PADRAO, LARGURA)).not.toBeNull();
    expect(escritos).toContain('Joelho D');
  });
});
