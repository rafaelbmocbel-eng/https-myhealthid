import { describe, expect, it } from 'vitest';
import {
  MEDIDAS, SENTIDO, encontroCabecaOmbros, girar, ladoDoDesvio, ladoLateralNaImagem, nomeDoResultado, olhaParaDoContexto, olhaParaDoLado, unidadeDoResultadoId,
  ladoMaisVisivel, type ContextoMedida, type ContextoSugestao, type Medida, type Ponto, type Vista,
} from '@/lib/angular/medidas';
import {
  OPCOES_ANALISE_PADRAO, analiseDeJson, analiseParaJson, calcularResultados, contextoDaAnalise, itensDaAnalise, medidasSalvas, nomeArquivoImagem,
  opcoesPadraoDoLado, type AnaliseFoto,
} from '@/lib/angular/analise';
import { conferirDireitaEsquerda, escolherLadoDoPerfil, pontosAutomaticos, pontosDoPrumo, sugerirPontos, trocarDireitaEsquerda, type Landmark } from '@/lib/angular/pose';
import { parearMedidas } from '@/lib/angular/comparar';
import { catalogoDa } from '@/lib/angular/laudoPostural';
import { ehMedidaParaConfirmar } from '@/lib/angular/sessao';
import { ICONE_MEDIDA, LADO_MEDIDA } from '@/components/angular/iconesMedida';
import { ESTILO_PADRAO } from '@/lib/angular/estilo';
import type { ItemDesenho } from '@/lib/angular/desenho';
import { espelhar, silhuetaDePerfil } from './helpers/corpoDePerfil';

const P = (x: number, y: number): Ponto => ({ x, y });
const med = (id: string) => MEDIDAS.find((m) => m.id === id)!;
const ctx = (o: Partial<ContextoMedida> = {}): ContextoMedida => ({ cmPorPx: null, ...o });
const de = <T extends ItemDesenho['tipo']>(itens: ItemDesenho[], tipo: T) => itens.filter((i): i is Extract<ItemDesenho, { tipo: T }> => i.tipo === tipo);
const base = (o: Partial<AnaliseFoto> = {}): AnaliseFoto => ({ vista: 'frente', largura: 1000, altura: 1500, pontos: {}, giro: null, cmPorPx: null, opcoes: { ...OPCOES_ANALISE_PADRAO }, ...o });

// Índices do modelo de 33 pontos do MediaPipe, escritos à mão aqui (não vêm do código): "esquerdo" e "direito" são os do paciente.
const I = {
  nariz: 0, olhoE: 2, olhoD: 5, orelhaE: 7, orelhaD: 8, ombroE: 11, ombroD: 12, cotoveloE: 13, cotoveloD: 14, punhoE: 15, punhoD: 16,
  quadrilE: 23, quadrilD: 24, joelhoE: 25, joelhoD: 26, tornozeloE: 27, tornozeloD: 28, calcanharE: 29, calcanharD: 30, peE: 31, peD: 32,
} as const;

/** 33 pontos invisíveis; `sobre` põe pontos (x, y e visibilidade, padrão 0,9). */
function pontosDoModelo(sobre: Record<number, [number, number, number?]>, fundo = 0): Landmark[] {
  const a: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: fundo }));
  for (const [i, [x, y, v]] of Object.entries(sobre)) a[Number(i)] = { x, y, visibility: v ?? 0.9 };
  return a;
}

// Fotos de 1024 x 2048 px, com frações de 1/16 para os produtos saírem exatos.
const W = 1024, H = 2048;
const CORPO: Record<keyof typeof I, [number, number]> = {
  nariz: [0.5, 0.0625], olhoE: [0.53125, 0.0625], olhoD: [0.46875, 0.0625], orelhaE: [0.5625, 0.0625], orelhaD: [0.4375, 0.0625],
  ombroE: [0.625, 0.25], ombroD: [0.375, 0.25], cotoveloE: [0.6875, 0.375], cotoveloD: [0.3125, 0.375], punhoE: [0.6875, 0.5], punhoD: [0.3125, 0.5],
  quadrilE: [0.5625, 0.5], quadrilD: [0.4375, 0.5], joelhoE: [0.5625, 0.75], joelhoD: [0.4375, 0.75], tornozeloE: [0.5625, 0.875], tornozeloD: [0.4375, 0.875],
  calcanharE: [0.5625, 0.9375], calcanharD: [0.4375, 0.9375], peE: [0.625, 0.9375], peD: [0.375, 0.9375],
};

/** Corpo inteiro de frente (direito do paciente à esquerda da imagem) ou de costas (à direita). */
function corpo(vista: 'frente' | 'costas', sem: (keyof typeof I)[] = []): Landmark[] {
  const sobre: Record<number, [number, number]> = {};
  for (const [nome, [x, y]] of Object.entries(CORPO) as [keyof typeof I, [number, number]][]) {
    if (sem.includes(nome)) continue;
    const lateral = nome.endsWith('D') || nome.endsWith('E');
    sobre[I[nome]] = [vista === 'costas' && lateral ? 1 - x : x, y];
  }
  return pontosDoModelo(sobre);
}

describe('lado do perfil e para onde o paciente olha', () => {
  it('perfil direito: a câmera está do lado direito do paciente e a frente dele aparece à direita da imagem; perfil esquerdo, à esquerda', () => {
    // Paciente de frente para o norte; a câmera no leste (lado direito dele) olha para o oeste; quem olha para o oeste tem o norte à sua direita.
    expect(olhaParaDoLado('D')).toBe('direita');
    expect(olhaParaDoLado('E')).toBe('esquerda');
  });

  it('o "olha para" do contexto manda; sem ele, decorre do lado; sem os dois, não há resposta', () => {
    expect(olhaParaDoContexto(ctx({ lado: 'D' }))).toBe('direita');
    expect(olhaParaDoContexto(ctx({ lado: 'E' }))).toBe('esquerda');
    expect(olhaParaDoContexto(ctx({ lado: 'D', olhaPara: 'esquerda' }))).toBe('esquerda');
    expect(olhaParaDoContexto(ctx())).toBeUndefined();
    expect(olhaParaDoContexto(undefined)).toBeUndefined();
  });

  it('o padrão das opções vem do lado; sem lado, o padrão de sempre', () => {
    expect(opcoesPadraoDoLado('E').olhaPara).toBe('esquerda');
    expect(opcoesPadraoDoLado('D').olhaPara).toBe('direita');
    expect(opcoesPadraoDoLado()).toEqual(OPCOES_ANALISE_PADRAO);
    expect(opcoesPadraoDoLado('E').unidadePrumo).toBe('graus');
  });

  it('a análise guarda o lado só no perfil e o repassa ao contexto das medidas', () => {
    const d = base({ vista: 'perfil', lado: 'D' });
    expect(contextoDaAnalise(d).lado).toBe('D');
    expect('lado' in contextoDaAnalise(base({ vista: 'perfil' }))).toBe(false);
    expect('lado' in contextoDaAnalise({ ...base({ vista: 'frente' }), lado: 'D' })).toBe(false);
    expect(analiseParaJson(d).lado).toBe('D');
  });

  it('lê o lado do JSON: só D ou E, só no perfil; nota antiga sem lado continua sem lado', () => {
    const bruto = (o: Record<string, unknown>) => ({ largura: 10, altura: 20, ...o });
    expect(analiseDeJson(bruto({ vista: 'perfil', lado: 'E' }))!.lado).toBe('E');
    expect(analiseDeJson(bruto({ vista: 'perfil', lado: 'esquerdo' }))!.lado).toBeUndefined();
    expect(analiseDeJson(bruto({ vista: 'frente', lado: 'D' }))!.lado).toBeUndefined();
    const antiga = analiseDeJson(bruto({ vista: 'perfil', opcoes: { olhaPara: 'direita' } }))!;
    expect('lado' in antiga).toBe(false);
    expect(antiga.opcoes.olhaPara).toBe('direita');
  });

  it('sem "olha para" gravado, o JSON deriva do lado; o que o profissional escolheu continua valendo', () => {
    const bruto = (o: Record<string, unknown>) => ({ largura: 10, altura: 20, vista: 'perfil', ...o });
    expect(analiseDeJson(bruto({ lado: 'E' }))!.opcoes.olhaPara).toBe('esquerda');
    expect(analiseDeJson(bruto({ lado: 'D' }))!.opcoes.olhaPara).toBe('direita');
    expect(analiseDeJson(bruto({ lado: 'E', opcoes: { olhaPara: 'direita' } }))!.opcoes.olhaPara).toBe('direita');
    expect(analiseDeJson(bruto({}))!.opcoes.olhaPara).toBe('direita');
  });

  it('o nome do arquivo leva o lado no perfil e continua igual sem ele', () => {
    const dia = new Date('2026-10-11T15:00:00Z');
    expect(nomeArquivoImagem('perfil', dia, 'png', 'D')).toBe('analise-angular-perfil-direito-2026-10-11.png');
    expect(nomeArquivoImagem('perfil', dia, 'jpg', 'E')).toBe('analise-angular-perfil-esquerdo-2026-10-11.jpg');
    expect(nomeArquivoImagem('perfil', dia)).toBe('analise-angular-perfil-2026-10-11.png');
    expect(nomeArquivoImagem('frente', dia, 'png', 'D')).toBe('analise-angular-frente-2026-10-11.png');
  });

  it('o fio de prumo de perfil usa o lado quando o "olha para" não vem', () => {
    const pts = [P(100, 500), P(130, 100), P(120, 200), P(100, 300), P(95, 400)];
    const e = med('prumo-perfil').calcularVarios!(pts, ctx({ cmPorPx: 0.5, unidadePrumo: 'cm', lado: 'E' }));
    expect(e[0].valor).toBeCloseTo(-15, 6);
    expect(e[0].texto).toContain('olhando para a esquerda da imagem');
    const d = med('prumo-perfil').calcularVarios!(pts, ctx({ cmPorPx: 0.5, unidadePrumo: 'cm', lado: 'D' }));
    expect(d[0].valor).toBeCloseTo(15, 6);
    const antigo = med('prumo-perfil').calcularVarios!(pts, ctx({ cmPorPx: 0.5, unidadePrumo: 'cm' }));
    expect(antigo[0].valor).toBeCloseTo(15, 6);
  });
});

describe('o lado de fora do membro na imagem e o desvio de um segmento', () => {
  it('de frente o lado direito do paciente aparece à esquerda da imagem; de costas, à direita', () => {
    expect(ladoLateralNaImagem('D', 'frente')).toBe('esquerda');
    expect(ladoLateralNaImagem('E', 'frente')).toBe('direita');
    expect(ladoLateralNaImagem('D', 'costas')).toBe('direita');
    expect(ladoLateralNaImagem('E', 'costas')).toBe('esquerda');
  });

  it('diz para que lado da imagem o segmento de baixo sai do prolongamento do de cima, com o de cima para baixo ou para cima', () => {
    expect(ladoDoDesvio(P(0, 100), P(-10, 100))).toBe('esquerda');
    expect(ladoDoDesvio(P(0, 100), P(10, 100))).toBe('direita');
    expect(ladoDoDesvio(P(0, -100), P(-10, -100))).toBe('esquerda');
    expect(ladoDoDesvio(P(0, -100), P(10, -100))).toBe('direita');
    expect(ladoDoDesvio(P(0, 100), P(0, 50))).toBeNull();
    expect(ladoDoDesvio(P(100, 0), P(100, 10))).toBeNull();
  });

  it('com o segmento de cima a 45° ou mais da vertical (deitado na foto), não diz o lado', () => {
    // 45° exatos e 45,3° da vertical: nulo. 44,7° da vertical: o de baixo, mais inclinado para baixo, sai para a esquerda da imagem.
    expect(ladoDoDesvio(P(100, 100), P(80, 140))).toBeNull();
    expect(ladoDoDesvio(P(100, 99), P(80, 140))).toBeNull();
    expect(ladoDoDesvio(P(99, 100), P(80, 120))).toBe('esquerda');
    expect(ladoDoDesvio(P(-99, 100), P(-80, 120))).toBe('direita');
    expect(ladoDoDesvio(P(-100, -100), P(-80, -140))).toBeNull();
  });

  it('o vocabulário de sentido é fixo (o comparador pareia as avaliações por essas palavras)', () => {
    expect(Object.values(SENTIDO)).toEqual([
      'valgo', 'varo', 'flexão', 'extensão', 'hiperextensão', 'dorsiflexão', 'flexão plantar', 'afastado do tronco', 'junto do tronco',
      'cotovelo à frente', 'cotovelo atrás', 'joelho à frente', 'joelho atrás', 'mão para fora', 'mão para dentro',
      'cabeça para o lado direito', 'cabeça para o lado esquerdo', 'cabeça à frente do ombro', 'cabeça atrás do ombro',
    ]);
  });
});

describe('joelho de frente e de costas: valgo e varo, os 4 casos D/E x vista', () => {
  // Coxa de (300,0) até o joelho e perna até (300,200). Joelho com 10 px de deslocamento para o lado: 2 x atan(0,1) = 11,4212° de afastamento.
  const pernaComJoelhoEm = (id: 'joelho-d' | 'joelho-e', vista: 'frente' | 'costas', xJoelho: number) =>
    med(id).calcular([P(300, 0), P(xJoelho, 100), P(300, 200)], ctx({ vista }))!;

  it('frente, perna direita (metade esquerda da imagem): joelho para o centro do corpo, à direita da imagem, é valgo', () => {
    const r = pernaComJoelhoEm('joelho-d', 'frente', 310);
    expect(r.sentido).toBe('valgo');
    expect(r.valor).toBeCloseTo(168.5788, 3);
    expect(r.texto).toContain('Joelho direito, quadril–joelho–tornozelo: 168,6° (11,4° de afastamento da linha reta), em valgo (joelho para dentro da linha quadril–tornozelo).');
    expect(pernaComJoelhoEm('joelho-d', 'frente', 290).sentido).toBe('varo');
  });

  it('frente, perna esquerda (metade direita da imagem): joelho para o centro do corpo, à esquerda da imagem, é valgo', () => {
    expect(pernaComJoelhoEm('joelho-e', 'frente', 290).sentido).toBe('valgo');
    const varo = pernaComJoelhoEm('joelho-e', 'frente', 310);
    expect(varo.sentido).toBe('varo');
    expect(varo.texto).toContain('em varo (joelho para fora da linha quadril–tornozelo)');
  });

  it('costas, perna direita (metade direita da imagem): joelho para o centro do corpo, à esquerda da imagem, é valgo', () => {
    expect(pernaComJoelhoEm('joelho-d', 'costas', 290).sentido).toBe('valgo');
    expect(pernaComJoelhoEm('joelho-d', 'costas', 310).sentido).toBe('varo');
  });

  it('costas, perna esquerda (metade esquerda da imagem): joelho para o centro do corpo, à direita da imagem, é valgo', () => {
    expect(pernaComJoelhoEm('joelho-e', 'costas', 310).sentido).toBe('valgo');
    expect(pernaComJoelhoEm('joelho-e', 'costas', 290).sentido).toBe('varo');
  });

  it('o valor continua sendo o ângulo interno (compatível com as notas antigas) e o sentido não vai ao valor', () => {
    expect(pernaComJoelhoEm('joelho-d', 'frente', 310).valor).toBeCloseTo(pernaComJoelhoEm('joelho-d', 'frente', 290).valor, 6);
  });

  it('sem a vista no contexto (chamada antiga) ou com a perna reta, não inventa lado', () => {
    const antigo = med('joelho-d').calcular([P(300, 0), P(310, 100), P(300, 200)])!;
    expect(antigo.sentido).toBeUndefined();
    expect(antigo.texto).toBe('Joelho direito, quadril–joelho–tornozelo: 168,6° (11,4° de afastamento da linha reta).');
    const reta = med('joelho-e').calcular([P(300, 0), P(300, 100), P(300, 200)], ctx({ vista: 'frente' }))!;
    expect(reta.sentido).toBeUndefined();
    expect(reta.valor).toBeCloseTo(180, 6);
  });

  it('a diferença de lado entre duas avaliações vira "lado trocado" no comparador, sem subtrair', () => {
    const a = (xJoelho: number): AnaliseFoto => base({ vista: 'frente', pontos: { 'joelho-d': [P(300, 0), P(xJoelho, 100), P(300, 200)] } });
    const antes = medidasSalvas(calcularResultados(a(310)));
    const depois = medidasSalvas(calcularResultados(a(290)));
    const [linha] = parearMedidas(antes, depois);
    expect(antes[0].sentido).toBe('valgo');
    expect(depois[0].sentido).toBe('varo');
    expect(linha.motivo).toBe('lado-trocado');
    expect(linha.diferenca).toBeNull();
    expect(parearMedidas(antes, antes)[0].diferenca).toBe(0);
  });
});

describe('joelho de perfil: flexão e hiperextensão', () => {
  // Quadril (100,0), tornozelo (100,200); o joelho 10 px à frente ou atrás da linha.
  const joelhoEm = (xJoelho: number, c: Partial<ContextoMedida>) => med('joelho').calcular([P(100, 0), P(xJoelho, 100), P(100, 200)], ctx(c))!;

  it('olhando para a direita da imagem, joelho à direita da linha é flexão e à esquerda é hiperextensão', () => {
    const f = joelhoEm(110, { olhaPara: 'direita' });
    expect(f.sentido).toBe('flexão');
    expect(f.valor).toBeCloseTo(168.5788, 3);
    expect(f.texto).toBe('Ângulo quadril–joelho–tornozelo: 168,6° (11,4° de afastamento da linha reta), em flexão (joelho à frente da linha quadril–tornozelo).');
    expect(joelhoEm(90, { olhaPara: 'direita' }).sentido).toBe('hiperextensão');
  });

  it('olhando para a esquerda da imagem os lados se invertem', () => {
    expect(joelhoEm(90, { olhaPara: 'esquerda' }).sentido).toBe('flexão');
    const h = joelhoEm(110, { olhaPara: 'esquerda' });
    expect(h.sentido).toBe('hiperextensão');
    expect(h.texto).toContain('em hiperextensão (joelho atrás da linha quadril–tornozelo)');
  });

  it('pelo lado do perfil, quando o "olha para" não vem (D olha para a direita, E para a esquerda)', () => {
    expect(joelhoEm(110, { lado: 'D' }).sentido).toBe('flexão');
    expect(joelhoEm(110, { lado: 'E' }).sentido).toBe('hiperextensão');
  });

  it('sem lado nem "olha para", ou com a perna reta, não diz o sentido e mantém o texto de antes', () => {
    const r = joelhoEm(110, {});
    expect(r.sentido).toBeUndefined();
    expect(r.texto).toBe('Ângulo quadril–joelho–tornozelo: 168,6° (11,4° de afastamento da linha reta).');
    expect(joelhoEm(100, { olhaPara: 'direita' }).sentido).toBeUndefined();
  });
});

describe('quadril de perfil: flexão e extensão (ombro–quadril–joelho)', () => {
  // Ombro (100,0), quadril (100,100) e joelho (xJoelho,200): a coxa 10 px à frente ou atrás do prolongamento do tronco é atan(0,1) = 5,7106° de afastamento.
  const quadrilEm = (xJoelho: number, c: Partial<ContextoMedida>, xOmbro = 100) =>
    med('quadril-perfil').calcular([P(xOmbro, 0), P(100, 100), P(xJoelho, 200)], ctx(c))!;

  it('olhando para a direita da imagem, a coxa à direita do prolongamento do tronco é flexão e à esquerda é extensão', () => {
    const f = quadrilEm(110, { olhaPara: 'direita' });
    expect(f.sentido).toBe('flexão');
    expect(f.valor).toBeCloseTo(174.2894, 3);
    expect(f.texto).toBe('Ângulo do quadril (ombro–quadril–joelho): 174,3° (5,7° de afastamento da linha reta), em flexão (coxa à frente do prolongamento do tronco).');
    const e = quadrilEm(90, { olhaPara: 'direita' });
    expect(e.sentido).toBe('extensão');
    expect(e.valor).toBeCloseTo(174.2894, 3);
    expect(e.texto).toBe('Ângulo do quadril (ombro–quadril–joelho): 174,3° (5,7° de afastamento da linha reta), em extensão (coxa atrás do prolongamento do tronco).');
  });

  it('olhando para a esquerda da imagem os lados se invertem', () => {
    expect(quadrilEm(90, { olhaPara: 'esquerda' }).sentido).toBe('flexão');
    expect(quadrilEm(110, { olhaPara: 'esquerda' }).sentido).toBe('extensão');
  });

  it('pelo lado do perfil, quando o "olha para" não vem (D olha para a direita, E para a esquerda), e o "olha para" manda sobre o lado', () => {
    expect(quadrilEm(110, { lado: 'D' }).sentido).toBe('flexão');
    expect(quadrilEm(110, { lado: 'E' }).sentido).toBe('extensão');
    expect(quadrilEm(110, { lado: 'D', olhaPara: 'esquerda' }).sentido).toBe('extensão');
  });

  it('o vértice é o quadril: o tronco inclinado para a frente sobre a coxa na vertical é flexão, e para trás é extensão', () => {
    // Ombro 30 px à frente (ou atrás) do quadril, joelho na vertical do quadril: atan(0,3) = 16,6992° de afastamento.
    const frente = quadrilEm(100, { olhaPara: 'direita' }, 130);
    expect(frente.valor).toBeCloseTo(163.3008, 3);
    expect(frente.sentido).toBe('flexão');
    expect(frente.texto).toBe('Ângulo do quadril (ombro–quadril–joelho): 163,3° (16,7° de afastamento da linha reta), em flexão (coxa à frente do prolongamento do tronco).');
    const tras = quadrilEm(100, { olhaPara: 'direita' }, 70);
    expect(tras.valor).toBeCloseTo(163.3008, 3);
    expect(tras.sentido).toBe('extensão');
  });

  it('o número é o ângulo do quadril e vai a 180° na linha reta, igual ao joelho', () => {
    expect(quadrilEm(100, { olhaPara: 'direita' }).valor).toBeCloseTo(180, 6);
  });

  it('sem lado nem "olha para", ou com o tronco e a coxa alinhados, mede e não diz o sentido', () => {
    const r = quadrilEm(110, {});
    expect(r.sentido).toBeUndefined();
    expect(r.texto).toBe('Ângulo do quadril (ombro–quadril–joelho): 174,3° (5,7° de afastamento da linha reta).');
    const reta = quadrilEm(100, { olhaPara: 'direita' });
    expect(reta.sentido).toBeUndefined();
    expect(reta.texto).toBe('Ângulo do quadril (ombro–quadril–joelho): 180,0° (0,0° de afastamento da linha reta).');
  });

  it('um desvio menor que o limite (0,05°) não ganha palavra, e um pouco maior ganha', () => {
    expect(quadrilEm(100.05, { olhaPara: 'direita' }).sentido).toBeUndefined();
    expect(quadrilEm(100.2, { olhaPara: 'direita' }).sentido).toBe('flexão');
  });

  it('pontos iguais (ombro, quadril ou joelho no mesmo lugar) não dão resultado, em vez de NaN', () => {
    const c = ctx({ olhaPara: 'direita' });
    expect(med('quadril-perfil').calcular([P(100, 100), P(100, 100), P(100, 200)], c)).toBeNull();
    expect(med('quadril-perfil').calcular([P(100, 0), P(100, 100), P(100, 100)], c)).toBeNull();
  });

  it('existe só no perfil, é sugerida pelo modelo (ombro, quadril e joelho do lado da foto) e diz que o modelo marca centros articulares', () => {
    const m = med('quadril-perfil');
    expect(m.vistas).toEqual(['perfil']);
    expect(m.pontos).toEqual(['Ombro (acrômio)', 'Quadril (trocânter maior)', 'Joelho (interlinha articular)']);
    expect(m.desenho).toBe('angulo3');
    expect(m.sugerir).toBeDefined();
    expect(m.semAuto).toBeUndefined();
    expect(m.origemSugestao).toBe('centro do ombro, do quadril e do joelho (modelo)');
    expect(m.definicao).toMatch(/centros articulares, não o acrômio, o trocânter nem a interlinha/);
    expect(m.definicao).toMatch(/arraste os pontos e confira/);
  });
});

describe('tornozelo de perfil: dorsiflexão e flexão plantar (perna × pé)', () => {
  // Joelho (xJoelho,0) sobre o tornozelo (100,100); pé de (80,120) a (160,120), horizontal. O joelho 20 px à frente do tornozelo: atan(0,2) = 11,3099° de afastamento de 90°.
  const tornozeloEm = (xJoelho: number, c: Partial<ContextoMedida>, calcanhar = P(80, 120), ponta = P(160, 120)) =>
    med('tornozelo-perfil').calcular([P(xJoelho, 0), P(100, 100), calcanhar, ponta], ctx(c))!;

  it('perna na vertical e pé no chão: 90°, a posição neutra, sem palavra', () => {
    const r = tornozeloEm(100, { olhaPara: 'direita' });
    expect(r.valor).toBeCloseTo(90, 6);
    expect(r.sentido).toBeUndefined();
    expect(r.texto).toBe('Ângulo do tornozelo (perna × pé): 90,0° (0,0° de afastamento da posição neutra, que é 90°).');
  });

  it('o joelho à frente do tornozelo fecha o ângulo: dorsiflexão; atrás, abre: flexão plantar', () => {
    const d = tornozeloEm(120, { olhaPara: 'direita' });
    expect(d.valor).toBeCloseTo(78.6901, 3);
    expect(d.sentido).toBe('dorsiflexão');
    expect(d.texto).toBe('Ângulo do tornozelo (perna × pé): 78,7° (11,3° de afastamento da posição neutra, que é 90°), em dorsiflexão (o peito do pé se aproxima da perna).');
    const p = tornozeloEm(80, { olhaPara: 'direita' });
    expect(p.valor).toBeCloseTo(101.3099, 3);
    expect(p.sentido).toBe('flexão plantar');
    expect(p.texto).toBe('Ângulo do tornozelo (perna × pé): 101,3° (11,3° de afastamento da posição neutra, que é 90°), em flexão plantar (a ponta do pé se afasta da perna).');
  });

  it('olhando para a esquerda da imagem o pé aponta para a esquerda e o resultado é o mesmo', () => {
    const calcanhar = P(160, 120), ponta = P(80, 120);
    const d = tornozeloEm(80, { olhaPara: 'esquerda' }, calcanhar, ponta);
    expect(d.valor).toBeCloseTo(78.6901, 3);
    expect(d.sentido).toBe('dorsiflexão');
    const p = tornozeloEm(120, { olhaPara: 'esquerda' }, calcanhar, ponta);
    expect(p.valor).toBeCloseTo(101.3099, 3);
    expect(p.sentido).toBe('flexão plantar');
  });

  it('a palavra vem do ângulo entre a perna e o pé, não de para onde o paciente olha: sem lado nem "olha para" ela aparece igual', () => {
    expect(tornozeloEm(120, {}).sentido).toBe('dorsiflexão');
    expect(tornozeloEm(80, {}).sentido).toBe('flexão plantar');
    // Perfil esquerdo: o paciente olha para a esquerda, o pé aponta para a esquerda e o joelho à frente do tornozelo fica à esquerda.
    expect(tornozeloEm(80, { lado: 'E' }, P(160, 120), P(80, 120)).sentido).toBe('dorsiflexão');
  });

  it('o pé inclinado conta a partir da reta do pé, e não do chão: a ponta para baixo (calcanhar levantado) abre o ângulo, e a ponta para cima fecha', () => {
    const baixo = tornozeloEm(100, { olhaPara: 'direita' }, P(80, 120), P(120, 160));
    expect(baixo.valor).toBeCloseTo(135, 6);
    expect(baixo.sentido).toBe('flexão plantar');
    expect(baixo.texto).toContain('135,0° (45,0° de afastamento da posição neutra, que é 90°)');
    const cima = tornozeloEm(100, { olhaPara: 'direita' }, P(80, 160), P(120, 120));
    expect(cima.valor).toBeCloseTo(45, 6);
    expect(cima.sentido).toBe('dorsiflexão');
  });

  it('a ponta do pé do lado contrário ao que o paciente olha não ganha palavra e pede para conferir a ordem dos pontos do pé', () => {
    const r = tornozeloEm(120, { olhaPara: 'direita' }, P(160, 120), P(80, 120));
    expect(r.valor).toBeCloseTo(101.3099, 3);
    expect(r.sentido).toBeUndefined();
    expect(r.texto).toBe('Ângulo do tornozelo (perna × pé): 101,3° (11,3° de afastamento da posição neutra, que é 90°). A ponta do pé ficou do lado contrário ao que o paciente olha: confira a ordem dos pontos do pé (calcanhar primeiro).');
    const esquerda = tornozeloEm(80, { olhaPara: 'esquerda' }, P(80, 120), P(160, 120));
    expect(esquerda.sentido).toBeUndefined();
    expect(esquerda.texto).toContain('confira a ordem dos pontos do pé');
    expect(tornozeloEm(120, { lado: 'D' }, P(160, 120), P(80, 120)).texto).toContain('confira a ordem dos pontos do pé');
  });

  it('sem saber para onde o paciente olha, a ordem do pé não é conferida; com o pé quase na vertical, também não', () => {
    expect(tornozeloEm(120, {}, P(160, 120), P(80, 120)).texto).not.toContain('confira a ordem');
    // Calcanhar (100,120) e ponta 3 px para o lado e 40 px para baixo: 3/40,1 = 7,5% do comprimento do pé, menos que 10%.
    expect(tornozeloEm(100, { olhaPara: 'esquerda' }, P(100, 120), P(103, 160)).texto).not.toContain('confira a ordem');
    // Com 5 px (12,4%), já conta.
    expect(tornozeloEm(100, { olhaPara: 'esquerda' }, P(100, 120), P(105, 160)).texto).toContain('confira a ordem');
  });

  it('um desvio menor que o limite (0,05°) da posição neutra não ganha palavra, e um pouco maior ganha', () => {
    expect(tornozeloEm(100.05, { olhaPara: 'direita' }).sentido).toBeUndefined();
    expect(tornozeloEm(100.2, { olhaPara: 'direita' }).sentido).toBe('dorsiflexão');
    expect(tornozeloEm(99.8, { olhaPara: 'direita' }).sentido).toBe('flexão plantar');
  });

  it('perna ou pé com os pontos iguais não dão resultado, em vez de NaN', () => {
    const c = ctx({ olhaPara: 'direita' });
    expect(med('tornozelo-perfil').calcular([P(100, 100), P(100, 100), P(80, 120), P(160, 120)], c)).toBeNull();
    expect(med('tornozelo-perfil').calcular([P(100, 0), P(100, 100), P(80, 120), P(80, 120)], c)).toBeNull();
  });

  it('existe só no perfil, com perna e pé como as duas retas, e diz que o modelo erra no pé', () => {
    const m = med('tornozelo-perfil');
    expect(m.vistas).toEqual(['perfil']);
    expect(m.pontos).toEqual(['Perna: joelho (interlinha articular)', 'Perna: tornozelo (maléolo lateral)', 'Pé: calcanhar', 'Pé: ponta do pé']);
    expect(m.segmentos).toEqual([[0, 1], [2, 3]]);
    expect(m.desenho).toBe('retas');
    expect(m.sugerir).toBeDefined();
    expect(m.semAuto).toBeUndefined();
    expect(m.origemSugestao).toBe('centro do joelho e do tornozelo, calcanhar e ponta do pé (modelo)');
    expect(m.definicao).toMatch(/90° é a posição neutra, menos que isso é dorsiflexão e mais é flexão plantar/);
    expect(m.definicao).toMatch(/Marque o calcanhar primeiro e a ponta do pé depois/);
    expect(m.definicao).toMatch(/O modelo erra vários graus no tornozelo e no pé/);
  });
});

describe('alinhamento do braço (ombro–cotovelo contra a vertical)', () => {
  // Ombro em (300,100); cotovelo 200 px abaixo e 20 px para o lado: atan(0,1) = 5,7106° com a vertical.
  const braco = (id: 'braco-d' | 'braco-e', xCotovelo: number, c: Partial<ContextoMedida>, yCotovelo = 300) =>
    med(id).calcular([P(300, 100), P(xCotovelo, yCotovelo)], ctx(c))!;

  it('de frente: braço direito com o cotovelo para a esquerda da imagem (para fora do corpo) está afastado do tronco', () => {
    const r = braco('braco-d', 280, { vista: 'frente' });
    expect(r.valor).toBeCloseTo(5.7106, 3);
    expect(r.sentido).toBe('afastado do tronco');
    expect(r.texto).toBe('Braço direito: 5,7° com a vertical (reta ombro–cotovelo), cotovelo afastado do tronco.');
    expect(braco('braco-d', 320, { vista: 'frente' }).sentido).toBe('junto do tronco');
  });

  it('de frente: braço esquerdo com o cotovelo para a direita da imagem está afastado', () => {
    expect(braco('braco-e', 320, { vista: 'frente' }).sentido).toBe('afastado do tronco');
    expect(braco('braco-e', 280, { vista: 'frente' }).sentido).toBe('junto do tronco');
  });

  it('de costas os lados da imagem se invertem', () => {
    expect(braco('braco-d', 320, { vista: 'costas' }).sentido).toBe('afastado do tronco');
    expect(braco('braco-d', 280, { vista: 'costas' }).sentido).toBe('junto do tronco');
    expect(braco('braco-e', 280, { vista: 'costas' }).sentido).toBe('afastado do tronco');
    expect(braco('braco-e', 320, { vista: 'costas' }).sentido).toBe('junto do tronco');
  });

  it('de perfil: cotovelo à frente ou atrás do ombro, conforme para onde o paciente olha ou o lado', () => {
    const frente = braco('braco-d', 320, { vista: 'perfil', olhaPara: 'direita' });
    expect(frente.sentido).toBe('cotovelo à frente');
    expect(frente.texto).toContain('cotovelo à frente do ombro.');
    expect(braco('braco-d', 280, { vista: 'perfil', olhaPara: 'direita' }).sentido).toBe('cotovelo atrás');
    expect(braco('braco-d', 320, { vista: 'perfil', olhaPara: 'esquerda' }).sentido).toBe('cotovelo atrás');
    expect(braco('braco-e', 280, { vista: 'perfil', lado: 'E' }).sentido).toBe('cotovelo à frente');
  });

  it('vai de 0° (para baixo) a 180° (para cima) e só diz o lado quando há desvio', () => {
    expect(braco('braco-d', 300, { vista: 'frente' }).valor).toBeCloseTo(0, 6);
    expect(braco('braco-d', 300, { vista: 'frente' }).sentido).toBeUndefined();
    expect(braco('braco-d', 500, { vista: 'frente' }, 100).valor).toBeCloseTo(90, 6);
    expect(braco('braco-d', 400, { vista: 'frente' }, 0).valor).toBeCloseTo(135, 6);
    const cima = braco('braco-d', 300, { vista: 'frente' }, -100);
    expect(cima.valor).toBeCloseTo(180, 6);
    expect(cima.sentido).toBeUndefined();
  });

  it('sem a vista, mede mas não diz o lado', () => {
    const r = braco('braco-d', 280, {});
    expect(r.valor).toBeCloseTo(5.7106, 3);
    expect(r.sentido).toBeUndefined();
    expect(r.texto).toBe('Braço direito: 5,7° com a vertical (reta ombro–cotovelo).');
  });

  it('existe nas três vistas e sai desenhado contra a vertical para baixo, também com o braço acima do ombro', () => {
    expect(med('braco-d').vistas).toEqual(['frente', 'costas', 'perfil']);
    const normal = itensDaAnalise(base({ pontos: { 'braco-d': [P(300, 100), P(320, 300)] } }), ESTILO_PADRAO);
    expect(de(normal, 'rotulo')[0].texto).toBe('5,7°');
    expect((Math.abs(de(normal, 'arco')[0].delta) * 180) / Math.PI).toBeCloseTo(5.7106, 3);
    const ref = de(normal, 'reta').find((r) => r.tracejado)!;
    expect(ref.a).toEqual(P(300, 100));
    expect(ref.b.x).toBeCloseTo(300, 6);
    expect(ref.b.y).toBeGreaterThan(100);
    // Cotovelo acima do ombro: o arco precisa varrer os mesmos 135° do rótulo, com o vértice no ombro.
    const alto = itensDaAnalise(base({ pontos: { 'braco-d': [P(300, 100), P(400, 0)] } }), ESTILO_PADRAO);
    expect(de(alto, 'rotulo')[0].texto).toBe('135,0°');
    expect((Math.abs(de(alto, 'arco')[0].delta) * 180) / Math.PI).toBeCloseTo(135, 3);
    expect(de(alto, 'arco')[0].centro).toEqual(P(300, 100));
  });

  it('com a foto torta, a referência vertical acompanha o nível e o valor sai corrigido', () => {
    const a = base({ giro: 4, pontos: { 'braco-d': [P(300, 100), P(300, 300)] } });
    expect(calcularResultados(a)[0].valor).toBeCloseTo(4, 4);
    const ref = de(itensDaAnalise(a, ESTILO_PADRAO), 'reta').find((r) => r.tracejado)!;
    expect(Math.abs((Math.atan2(ref.b.x - ref.a.x, ref.b.y - ref.a.y) * 180) / Math.PI)).toBeCloseTo(4, 3);
  });
});

describe('flexão e extensão do cotovelo (perfil)', () => {
  // Braço do ombro (0,0) ao cotovelo (0,100).
  const cotovelo = (punho: Ponto, c: Partial<ContextoMedida>) => med('cotovelo-perfil').calcular([P(0, 0), P(0, 100), punho], ctx(c))!;

  it('olhando para a direita, o antebraço que sobe para a frente é flexão (0° = braço estendido)', () => {
    // antebraço (60,−40): 90° do braço mais 33,69° acima da horizontal = 123,69°
    const r = cotovelo(P(60, 60), { olhaPara: 'direita' });
    expect(r.valor).toBeCloseTo(123.6901, 3);
    expect(r.sentido).toBe('flexão');
    expect(r.texto).toBe('Cotovelo: 123,7° de flexão (0° = braço estendido).');
  });

  it('o antebraço que vai para trás do prolongamento do braço é hiperextensão', () => {
    const r = cotovelo(P(-20, 190), { olhaPara: 'direita' });
    expect(r.valor).toBeCloseTo(12.5288, 3);
    expect(r.sentido).toBe('hiperextensão');
    expect(r.texto).toContain('12,5° de hiperextensão');
  });

  it('olhando para a esquerda os lados se invertem, e o lado do perfil basta quando não há "olha para"', () => {
    expect(cotovelo(P(60, 60), { olhaPara: 'esquerda' }).sentido).toBe('hiperextensão');
    expect(cotovelo(P(-60, 60), { olhaPara: 'esquerda' }).sentido).toBe('flexão');
    expect(cotovelo(P(60, 60), { lado: 'D' }).sentido).toBe('flexão');
    expect(cotovelo(P(60, 60), { lado: 'E' }).sentido).toBe('hiperextensão');
  });

  it('com o braço apontando para a frente, a flexão continua sendo o mesmo giro', () => {
    // Ombro (0,0), cotovelo (100,0): braço para a frente. Mão subindo (100,−60): giro anti-horário na tela = flexão olhando para a direita.
    const r = med('cotovelo-perfil').calcular([P(0, 0), P(100, 0), P(100, -60)], ctx({ olhaPara: 'direita' }))!;
    expect(r.sentido).toBe('flexão');
    expect(r.valor).toBeCloseTo(90, 6);
  });

  it('braço estendido dá 0° sem lado; sem "olha para", mede e não diz o lado', () => {
    const reto = cotovelo(P(0, 200), { olhaPara: 'direita' });
    expect(reto.valor).toBe(0);
    expect(reto.sentido).toBeUndefined();
    const sem = cotovelo(P(60, 60), {});
    expect(sem.sentido).toBeUndefined();
    expect(sem.valor).toBeCloseTo(123.6901, 3);
  });

  it('só existe no perfil', () => {
    expect(med('cotovelo-perfil').vistas).toEqual(['perfil']);
  });
});

describe('ângulo de carregamento do cotovelo (estimativa por foto, só à mão)', () => {
  // Braço do ombro (300,0) ao cotovelo (300,200); antebraço até o punho. Desvio de 10 em 200 px: atan(0,05) = 2,8624°.
  const carga = (id: 'carregamento-d' | 'carregamento-e', xPunho: number, c: Partial<ContextoMedida> = { vista: 'frente' }) =>
    med(id).calcular([P(300, 0), P(300, 200), P(xPunho, 400)], ctx(c))!;

  it('braço direito de frente: antebraço para a esquerda da imagem (para fora do corpo) é valgo; para a direita é varo', () => {
    const r = carga('carregamento-d', 290);
    expect(r.valor).toBeCloseTo(2.8624, 3);
    expect(r.sentido).toBe('valgo');
    expect(r.texto).toBe('Ângulo de carregamento do cotovelo direito (estimativa por foto): 2,9° em valgo (antebraço desviado para fora do prolongamento do braço). Confirmar com goniômetro.');
    expect(carga('carregamento-d', 310).sentido).toBe('varo');
  });

  it('braço esquerdo de frente: antebraço para a direita da imagem é valgo; para a esquerda é varo', () => {
    expect(carga('carregamento-e', 310).sentido).toBe('valgo');
    const varo = carga('carregamento-e', 290);
    expect(varo.sentido).toBe('varo');
    expect(varo.texto).toContain('em varo (antebraço desviado para dentro do prolongamento do braço)');
  });

  it('o mesmo cuidado de sinal por vista: de costas os lados da imagem se invertem', () => {
    expect(carga('carregamento-d', 310, { vista: 'costas' }).sentido).toBe('valgo');
    expect(carga('carregamento-e', 290, { vista: 'costas' }).sentido).toBe('valgo');
  });

  it('antebraço alinhado: 0° e sem lado', () => {
    const r = carga('carregamento-d', 300);
    expect(r.valor).toBeCloseTo(0, 6);
    expect(r.sentido).toBeUndefined();
  });

  it('com o braço deitado na foto, mede mas não diz valgo nem varo, e não afirma que está alinhado', () => {
    const r = med('carregamento-d').calcular([P(0, 300), P(200, 300), P(200, 310)], ctx({ vista: 'frente' }))!;
    expect(r.valor).toBeCloseTo(90, 6);
    expect(r.sentido).toBeUndefined();
    expect(r.texto).toBe('Ângulo de carregamento do cotovelo direito (estimativa por foto): 90,0° entre o prolongamento do braço e o antebraço (sem lado: o braço está deitado na foto). Confirmar com goniômetro.');
  });

  it('não tem sugestão automática, só existe de frente e a definição pede conferência com goniômetro', () => {
    for (const id of ['carregamento-d', 'carregamento-e']) {
      const m = med(id);
      expect(m.vistas).toEqual(['frente']);
      expect(m.sugerir).toBeUndefined();
      expect(m.semAuto).toBe(true);
      expect(m.motivoSemAuto).toBeTruthy();
      expect(m.definicao).toContain('Estimativa por foto, com o cotovelo estendido e a palma para a frente: confirmar com goniômetro');
      expect(m.nome).toContain('estimativa por foto');
    }
    expect(Object.keys(sugerirPontos(corpo('frente'), 'frente', W, H).sugeridos)).not.toContain('carregamento-d');
  });
});

describe('alinhamento antebraço-mão (só à mão)', () => {
  // Antebraço do cotovelo (300,0) ao punho (300,200); eixo da mão até (xMao,300): desvio de 10 em 100 px = atan(0,1) = 5,7106°.
  const punho = (id: 'punho-d' | 'punho-e', xMao: number, c: Partial<ContextoMedida>) =>
    med(id).calcular([P(300, 0), P(300, 200), P(xMao, 300)], ctx(c))!;

  it('de frente: mão do braço direito desviada para a esquerda da imagem está para fora; para a direita, para dentro', () => {
    const r = punho('punho-d', 290, { vista: 'frente' });
    expect(r.valor).toBeCloseTo(5.7106, 3);
    expect(r.sentido).toBe('mão para fora');
    expect(r.texto).toContain('mão desviada para fora');
    expect(punho('punho-d', 310, { vista: 'frente' }).sentido).toBe('mão para dentro');
  });

  it('de frente o braço esquerdo e, de costas, os dois lados se invertem', () => {
    expect(punho('punho-e', 310, { vista: 'frente' }).sentido).toBe('mão para fora');
    expect(punho('punho-d', 310, { vista: 'costas' }).sentido).toBe('mão para fora');
    expect(punho('punho-e', 290, { vista: 'costas' }).sentido).toBe('mão para fora');
    expect(punho('punho-e', 310, { vista: 'costas' }).sentido).toBe('mão para dentro');
  });

  it('com o antebraço deitado na foto (cotovelo dobrado), mede e não diz para fora nem para dentro', () => {
    const r = med('punho-d').calcular([P(0, 300), P(200, 300), P(300, 310)], ctx({ vista: 'frente' }))!;
    expect(r.valor).toBeCloseTo(5.7106, 3);
    expect(r.sentido).toBeUndefined();
    expect(r.texto).toBe('Antebraço–mão direito: 5,7° entre o prolongamento do antebraço e o eixo da mão.');
  });

  it('sem a vista, mede e não diz o lado; é só à mão e avisa da rotação do antebraço', () => {
    const r = punho('punho-d', 290, {});
    expect(r.sentido).toBeUndefined();
    expect(r.valor).toBeCloseTo(5.7106, 3);
    const m = med('punho-d');
    expect(m.vistas).toEqual(['frente', 'costas']);
    expect(m.sugerir).toBeUndefined();
    expect(m.semAuto).toBe(true);
    expect(m.pontos[2]).toMatch(/3º metacarpo/);
    expect(m.definicao).toMatch(/rotação do antebraço/);
  });
});

describe('desníveis novos (cotovelos, quadris, joelhos, tornozelos, escápulas)', () => {
  // Ponto direito 20 px mais alto que o esquerdo, a 200 px de distância: atan(0,1) = 5,7106°.
  const dir = [P(100, 380), P(300, 400)];
  const esq = [P(100, 400), P(300, 380)];

  it.each([
    ['cotovelos', 'Linha dos cotovelos', 'frente'],
    ['quadris', 'Linha dos quadris', 'costas'],
    ['linha-joelhos', 'Linha dos joelhos', 'frente'],
    ['linha-tornozelos', 'Linha dos tornozelos', 'costas'],
    ['escapulas', 'Linha dos ângulos inferiores das escápulas', 'costas'],
  ] as const)('%s: o lado mais alto é o do paciente, como nos ombros', (id, linha, vista) => {
    const d = med(id).calcular(dir as Ponto[], ctx({ vista }))!;
    expect(d.valor).toBeCloseTo(5.7106, 3);
    expect(d.texto).toBe(`${linha}: 5,7° com a horizontal, lado direito mais alto.`);
    expect(med(id).calcular(esq as Ponto[], ctx({ vista }))!.texto).toContain('lado esquerdo mais alto');
    expect(med(id).calcular([P(100, 400), P(300, 400)])!.texto).toBe(`${linha} nivelada (0,0°).`);
  });

  it('o comparador lê o lado do texto (o mesmo desnível com o lado trocado não é subtraído)', () => {
    const marca = (pontos: Ponto[]) => medidasSalvas(calcularResultados(base({ vista: 'costas', pontos: { escapulas: pontos } })));
    const [linha] = parearMedidas(marca(dir as Ponto[]), marca(esq as Ponto[]));
    expect(linha.motivo).toBe('lado-trocado');
  });

  it('vistas certas: escápulas só de costas; quadris e linhas de frente e de costas', () => {
    expect(med('escapulas').vistas).toEqual(['costas']);
    for (const id of ['cotovelos', 'quadris', 'linha-joelhos', 'linha-tornozelos']) expect(med(id).vistas).toEqual(['frente', 'costas']);
  });
});

describe('quadris (automática) separados da pelve (cristas, ponto de partida estimado)', () => {
  it('a pelve não usa o centro do quadril: parte de uma estimativa provisória, e a linha dos quadris, do modelo, é outra medida', () => {
    expect(med('pelve').sugerir).toBeDefined();
    expect(med('pelve').provisoria).toBe(true);
    expect(med('pelve').semAuto).toBeUndefined();
    expect(med('pelve').pontos[0]).toMatch(/Crista ilíaca/);
    expect(med('quadris').sugerir).toBeDefined();
    expect(med('quadris').provisoria).toBeUndefined();
    expect(med('quadris').nome).toBe('Linha dos quadris (sugerida pelo modelo)');
    const r = pontosAutomaticos(corpo('frente'), 'frente', W, H);
    expect(r.quadris).toEqual([P(448, 1024), P(576, 1024)]);
    expect(r.pelve).toHaveLength(2);
    expect(r.pelve[0].x).toBeCloseTo(419.2, 6);
    expect(r.pelve[0].y).toBeCloseTo(921.6, 6);
    expect(r.pelve[1].x).toBeCloseTo(604.8, 6);
    expect(r.pelve[1].y).toBeCloseTo(921.6, 6);
  });

  it('o nome dos resultados diz qual é qual', () => {
    expect(nomeDoResultado('pelve')).toBe('Desnível da pelve');
    expect(nomeDoResultado('quadris')).toBe('Linha dos quadris (sugerida pelo modelo)');
  });
});

describe('ombros também em centímetros, quando há escala', () => {
  const pontos = { ombros: [P(100, 380), P(300, 400)] };

  it('devolve o desnível em cm depois do desnível em graus, com o lado e a ressalva do plano', () => {
    const r = calcularResultados(base({ pontos, cmPorPx: 0.5 }));
    expect(r.map((x) => x.id)).toEqual(['ombros', 'ombros-cm']);
    expect(r[0].unidade).toBe('graus');
    expect(r[1].unidade).toBe('cm');
    expect(r[1].valor).toBeCloseTo(10, 6);
    expect(r[1].nome).toBe('Desnível dos ombros (cm)');
    expect(r[1].medidaId).toBe('ombros');
    expect(r[1].texto).toBe('Linha dos ombros: diferença de altura de 10,0 cm, lado direito mais alto (estimativa pela escala marcada; vale para pontos à mesma distância da câmera).');
  });

  it('sem escala, só os graus (como antes)', () => {
    expect(calcularResultados(base({ pontos })).map((x) => x.id)).toEqual(['ombros']);
  });

  it('ombros nivelados: 0,0 cm sem lado', () => {
    const r = calcularResultados(base({ pontos: { ombros: [P(100, 400), P(300, 400)] }, cmPorPx: 0.5 }));
    expect(r[1].valor).toBe(0);
    expect(r[1].texto).toBe('Linha dos ombros nivelada (0,0 cm).');
  });

  it('o nível corrigido vale para os centímetros também', () => {
    const girados = base({ giro: 3, cmPorPx: 0.5, pontos: { ombros: [girar(P(100, 400), 3), girar(P(300, 400), 3)] } });
    const r = calcularResultados(girados);
    expect(r[0].valor).toBeCloseTo(0, 3);
    expect(r[1].valor).toBeCloseTo(0, 2);
  });

  it('o id, o nome e a unidade do extra são reconhecidos e o rótulo da foto traz o desnível em cm antes do ângulo', () => {
    expect(nomeDoResultado('ombros-cm')).toBe('Desnível dos ombros (cm)');
    expect(unidadeDoResultadoId('ombros-cm')).toBe('cm');
    expect(unidadeDoResultadoId('ombros')).toBe('graus');
    const salvas = medidasSalvas(calcularResultados(base({ pontos, cmPorPx: 0.5 })));
    expect(salvas[1]).toMatchObject({ id: 'ombros-cm', graus: 10, unidade: 'cm' });
    expect('sentido' in salvas[1]).toBe(false);
    const rotulos = de(itensDaAnalise(base({ pontos, cmPorPx: 0.5 }), ESTILO_PADRAO), 'rotulo');
    expect(rotulos.map((r) => r.texto)).toEqual(['10,0 cm · 5,7°']);
  });

  it('sem escala o rótulo da foto continua só com o ângulo', () => {
    const rotulos = de(itensDaAnalise(base({ pontos }), ESTILO_PADRAO), 'rotulo');
    expect(rotulos.map((r) => r.texto)).toEqual(['5,7°']);
  });

  it('a medida não muda de lugar: o ângulo continua sendo o resultado principal e a salva em graus', () => {
    const r = calcularResultados(base({ pontos, cmPorPx: 0.5 }));
    expect(r[0]).toMatchObject({ id: 'ombros', unidade: 'graus' });
    expect(medidasSalvas(r)[0]).toMatchObject({ id: 'ombros', graus: 5.7 });
  });

  it('a diferença em cm entre duas avaliações respeita o lado lido do texto', () => {
    const marca = (p: Ponto[]) => medidasSalvas(calcularResultados(base({ pontos: { ombros: p }, cmPorPx: 0.5 })));
    const linhas = parearMedidas(marca([P(100, 380), P(300, 400)]), marca([P(100, 400), P(300, 380)]));
    expect(linhas.map((l) => l.id)).toEqual(['ombros', 'ombros-cm']);
    expect(linhas.every((l) => l.motivo === 'lado-trocado')).toBe(true);
    const mesmo = parearMedidas(marca([P(100, 380), P(300, 400)]), marca([P(100, 390), P(300, 400)]));
    expect(mesmo[1].diferenca).toBe(-5);
  });
});

describe('perna contra a vertical (perfil)', () => {
  // Joelho (500,500), tornozelo 400 px abaixo e 20 px para o lado: atan(0,05) = 2,8624°.
  const perna = (xTornozelo: number, c: Partial<ContextoMedida>) => med('perna-vertical').calcular([P(500, 500), P(xTornozelo, 900)], ctx(c))!;

  it('olhando para a direita, tornozelo à direita do joelho significa joelho atrás; à esquerda, joelho à frente', () => {
    const r = perna(520, { olhaPara: 'direita' });
    expect(r.valor).toBeCloseTo(2.8624, 3);
    expect(r.sentido).toBe('joelho atrás');
    expect(r.texto).toBe('Perna: 2,9° com a vertical (reta joelho–tornozelo), joelho atrás do tornozelo.');
    expect(perna(480, { olhaPara: 'direita' }).sentido).toBe('joelho à frente');
  });

  it('olhando para a esquerda ou pelo lado, os sentidos se invertem', () => {
    expect(perna(520, { olhaPara: 'esquerda' }).sentido).toBe('joelho à frente');
    expect(perna(520, { lado: 'E' }).sentido).toBe('joelho à frente');
    expect(perna(520, { lado: 'D' }).sentido).toBe('joelho atrás');
  });

  it('perna na vertical ou sem lado: mede e não diz o sentido; só existe no perfil', () => {
    expect(perna(500, { olhaPara: 'direita' }).sentido).toBeUndefined();
    expect(perna(520, {}).sentido).toBeUndefined();
    expect(med('perna-vertical').vistas).toEqual(['perfil']);
  });
});

describe('cifose e lordose: estimativa de superfície, não é Cobb', () => {
  // Reta de cima horizontal; a de baixo com 40°: tan(40°) = 0,8391.
  const pts = [P(0, 0), P(100, 0), P(0, 100), P(100, 100 + 83.9099631)];

  it.each([['cifose', 'Cifose torácica'], ['lordose', 'Lordose lombar']])('%s mede o ângulo entre as duas retas e diz que não é o Cobb', (id, nome) => {
    const m = med(id);
    const r = m.calcular(pts)!;
    expect(r.valor).toBeCloseTo(40, 3);
    expect(r.texto).toBe(`${nome} (estimativa de superfície): 40,0° entre as duas retas marcadas sobre a pele. Não é o ângulo de Cobb da radiografia.`);
    expect(m.nome).toContain('estimativa de superfície, não é Cobb');
    expect(m.vistas).toEqual(['perfil']);
    expect(m.pontos).toHaveLength(4);
    expect(m.segmentos).toEqual([[0, 1], [2, 3]]);
    expect(m.desenho).toBe('retas');
    expect(m.semAuto).toBe(true);
    expect(m.sugerir).toBeUndefined();
  });

  it('retas paralelas dão 0°, em qualquer ordem dos pontos', () => {
    expect(med('cifose').calcular([P(0, 0), P(100, 0), P(100, 100), P(0, 100)])!.valor).toBeCloseTo(0, 6);
  });
});

describe('ângulo craniovertebral: tragus pela orelha do modelo e C7 pelo contorno das costas', () => {
  it('o tragus vem primeiro (é o que a orelha do modelo sugere) e o valor não depende da ordem', () => {
    const m = med('cva');
    expect(m.pontos[0]).toMatch(/Tragus/);
    expect(m.pontos[1]).toMatch(/C7/);
    // C7 (0,100), tragus (100,0): reta a 45° da horizontal.
    expect(m.calcular([P(100, 0), P(0, 100)])!.valor).toBeCloseTo(45, 6);
    expect(m.calcular([P(0, 100), P(100, 0)])!.valor).toBeCloseTo(45, 6);
  });

  it('sem o contorno do corpo, a sugestão traz só o tragus (ponto 1 de 2) e a medida fica pela metade até o C7 ser marcado', () => {
    const lm = pontosDoModelo({ [I.orelhaE]: [0.5, 0.0625], [I.ombroE]: [0.5, 0.25] });
    const s = sugerirPontos(lm, 'perfil', W, H, 'E');
    expect(s.sugeridos.cva).toEqual([P(512, 128)]);
    expect(s.origens.cva).toMatch(/orelha \(modelo\), no lugar do tragus/);
    expect(s.pelaSilhueta).not.toContain('cva');
    const a = base({ vista: 'perfil', lado: 'E', pontos: { cva: s.sugeridos.cva } });
    expect(calcularResultados(a)).toEqual([]);
    expect(de(itensDaAnalise(a, ESTILO_PADRAO), 'ponto')).toHaveLength(1);
  });

  describe('com o contorno das costas na foto', () => {
    // Perfil esquerdo (o paciente olha para a esquerda: nariz à esquerda da orelha), foto de 1024 x 2048 e máscara de 256 x 512 (mesma proporção):
    // o ombro do modelo cai na linha 128 (y = 512), o quadril na 256 (y = 1024) e o tronco mede 512 px. As costas ficam à direita do tronco.
    const modelo = (sobre: Record<number, [number, number, number?]> = {}) => pontosDoModelo({
      [I.nariz]: [0.40625, 0.0625], [I.orelhaE]: [0.5, 0.0625], [I.ombroE]: [0.5, 0.25], [I.quadrilE]: [0.5, 0.5],
      [I.ombroD]: [0.5, 0.25, 0.1], [I.quadrilD]: [0.5, 0.5, 0.1], [I.orelhaD]: [0.5, 0.0625, 0.1],
      ...sobre,
    });
    const costas = () => espelhar(silhuetaDePerfil({ largura: 256, altura: 512, ombro: 128, quadril: 256, costasEm: 100, espessura: 70, cifose: 0.12, lordose: 0.09, gluteo: 0.11 }));
    const sugerir = (lm: Landmark[], silhueta: ReturnType<typeof costas> | null = costas()) => sugerirPontos(lm, 'perfil', W, H, 'E', { silhueta });

    it('a orelha do modelo vai no lugar do tragus e o C7 sai do mesmo contorno das curvas da coluna, logo acima do ombro', () => {
      const s = sugerir(modelo());
      const [tragus, c7] = s.sugeridos.cva;
      expect(s.sugeridos.cva).toHaveLength(2);
      expect(tragus).toEqual(P(512, 128));
      expect(c7).toEqual(s.sugeridos['curvas-coluna'][0]);
      // O C7 fica 0,08 do tronco (512 px) acima do ombro (y = 512), com a precisão de uma linha da máscara (4 px), e na borda das costas (à direita do tronco, x > 512).
      expect(Math.abs(c7.y - (512 - 0.08 * 512))).toBeLessThanOrEqual(4);
      expect(c7.x).toBeGreaterThan(512);
      expect(s.pelaSilhueta).toEqual(expect.arrayContaining(['cva', 'curvas-coluna']));
      expect(s.origens.cva).toMatch(/orelha \(modelo\), no lugar do tragus, e C7 pelo contorno das costas/);
      expect(s.descartados.filter((d) => d.medidaId === 'cva')).toEqual([]);
    });

    it('com os dois pontos já sai o ângulo: a reta C7–tragus com a horizontal', () => {
      const s = sugerir(modelo());
      const [tragus, c7] = s.sugeridos.cva;
      const a = base({ vista: 'perfil', lado: 'E', pontos: { cva: s.sugeridos.cva } });
      const r = calcularResultados(a).filter((x) => x.medidaId === 'cva');
      expect(r).toHaveLength(1);
      const esperado = (Math.atan2(Math.abs(c7.y - tragus.y), Math.abs(c7.x - tragus.x)) * 180) / Math.PI;
      expect(r[0].valor).toBeCloseTo(esperado, 6);
      expect(de(itensDaAnalise(a, ESTILO_PADRAO), 'ponto')).toHaveLength(2);
    });

    it('um braço fora do corpo deixa um degrau no contorno: o C7 não é sugerido e fica só o tragus, como antes', () => {
      const s0 = costas();
      const dados = Uint8Array.from(s0.dados);
      for (let j = 160; j < 190; j++) for (let i = 180; i < 215; i++) dados[j * s0.largura + i] = 255;
      const s = sugerir(modelo(), { ...s0, dados });
      expect(s.sugeridos.cva).toEqual([P(512, 128)]);
      expect(s.pelaSilhueta).not.toContain('cva');
      expect(s.descartados).toContainEqual({ medidaId: 'curvas-coluna', motivo: expect.stringMatching(/degrau/) });
    });

    it('sem o ombro ou o quadril do lado da foto, ou com a máscara de outra foto, o C7 fica à mão', () => {
      expect(sugerir(modelo({ [I.quadrilE]: [0.5, 0.5, 0.2] })).sugeridos.cva).toEqual([P(512, 128)]);
      expect(sugerir(modelo({ [I.ombroE]: [0.5, 0.25, 0.2] })).sugeridos.cva).toEqual([P(512, 128)]);
      const outraFoto = espelhar(silhuetaDePerfil({ largura: 200, altura: 300, ombro: 90, quadril: 165, costasEm: 70, espessura: 40, cifose: 0.12, lordose: 0.09, gluteo: 0.11 }));
      const s = sugerir(modelo(), outraFoto);
      expect(s.sugeridos.cva).toEqual([P(512, 128)]);
      expect(s.pelaSilhueta).not.toContain('cva');
    });

    it('sem a orelha do lado da foto não há sugestão nenhuma, mesmo com o contorno', () => {
      const s = sugerir(modelo({ [I.orelhaE]: [0.5, 0.0625, 0.2] }));
      expect(s.sugeridos.cva).toBeUndefined();
      expect(s.descartados).toContainEqual({ medidaId: 'cva', motivo: 'não achei a orelha esquerda' });
    });
  });
});

describe('sugerirPontos: de frente e de costas', () => {
  it('de frente, usa os 33 pontos: cabeça, ombros, braços, cotovelos, tronco, pelve (estimada), quadris, joelhos e linhas, da cabeça aos pés', () => {
    const s = sugerirPontos(corpo('frente'), 'frente', W, H);
    expect(Object.keys(s.sugeridos)).toEqual(['cabeca', 'cabeca-ombros', 'ombros', 'braco-d', 'braco-e', 'cotovelos', 'tronco', 'pelve', 'quadris', 'joelho-d', 'joelho-e', 'linha-joelhos', 'linha-tornozelos']);
    expect(s.sugeridos.ombros).toEqual([P(384, 512), P(640, 512)]);
    expect(s.sugeridos.cotovelos).toEqual([P(320, 768), P(704, 768)]);
    expect(s.sugeridos['braco-d']).toEqual([P(384, 512), P(320, 768)]);
    expect(s.sugeridos['braco-e']).toEqual([P(640, 512), P(704, 768)]);
    expect(s.sugeridos.quadris).toEqual([P(448, 1024), P(576, 1024)]);
    expect(s.sugeridos.cabeca).toEqual([P(448, 128), P(576, 128)]);
    expect(s.sugeridos['cabeca-ombros']).toEqual([P(448, 128), P(576, 128), P(384, 512), P(640, 512)]);
    expect(s.sugeridos.tronco).toEqual([P(512, 512), P(512, 1024)]);
    expect(s.sugeridos['joelho-d']).toEqual([P(448, 1024), P(448, 1536), P(448, 1792)]);
    expect(s.sugeridos['joelho-e']).toEqual([P(576, 1024), P(576, 1536), P(576, 1792)]);
    expect(s.sugeridos['linha-joelhos']).toEqual([P(448, 1536), P(576, 1536)]);
    expect(s.sugeridos['linha-tornozelos']).toEqual([P(448, 1792), P(576, 1792)]);
    expect(s.descartados).toEqual([]);
    expect(s.avisos).toEqual([]);
    expect(s.ladoUsado).toBeUndefined();
  });

  it('não sugere o que só se faz à mão: punho, carregamento, escápulas, ângulo Q, retropé, fio de prumo', () => {
    const chaves = Object.keys(sugerirPontos(corpo('frente'), 'frente', W, H).sugeridos);
    for (const id of ['punho-d', 'carregamento-d', 'carregamento-e', 'escapulas', 'angulo-q-d', 'retrope-d', 'prumo-frente']) expect(chaves).not.toContain(id);
  });

  it('de costas, os pontos do lado direito do paciente ficam à direita da imagem e saem nas medidas do lado direito', () => {
    const s = sugerirPontos(corpo('costas'), 'costas', W, H);
    expect(s.avisos).toEqual([]);
    expect(s.sugeridos.ombros).toEqual([P(640, 512), P(384, 512)]);
    expect(s.sugeridos['braco-d']).toEqual([P(640, 512), P(704, 768)]);
    expect(s.sugeridos['joelho-e']).toEqual([P(448, 1024), P(448, 1536), P(448, 1792)]);
    expect(Object.keys(s.sugeridos)).not.toContain('escapulas');
  });

  it('diz de onde vem cada ponto: centro articular do modelo, e olho quando falta a orelha', () => {
    const s = sugerirPontos(corpo('frente'), 'frente', W, H);
    expect(s.origens.ombros).toBe('centro do ombro (modelo); arraste cada ponto até a margem superior do ombro');
    expect(s.origens.quadris).toBe('centro do quadril (modelo)');
    expect(s.origens.cabeca).toBe('orelha (modelo); arraste cada ponto até o lóbulo da orelha');
    expect(s.origens['cabeca-ombros']).toBe('orelha (modelo); arraste cada ponto até o lóbulo da orelha e centro do ombro (modelo); arraste cada ponto até o lóbulo e até a margem superior do ombro');
    expect(s.origens['linha-joelhos']).toMatch(/não a interlinha/);
    expect(s.origens['linha-tornozelos']).toMatch(/não o maléolo/);
    const semOrelhas = sugerirPontos(corpo('frente', ['orelhaD', 'orelhaE']), 'frente', W, H);
    expect(semOrelhas.sugeridos.cabeca).toEqual([P(480, 128), P(544, 128)]);
    expect(semOrelhas.origens.cabeca).toMatch(/olho \(modelo\), porque as orelhas não apareceram; arraste cada ponto até o lóbulo da orelha/);
    expect(semOrelhas.sugeridos['cabeca-ombros']?.slice(0, 2)).toEqual([P(480, 128), P(544, 128)]);
  });

  it('o que falta vira motivo legível em vez de sumir', () => {
    const s = sugerirPontos(corpo('frente', ['cotoveloD']), 'frente', W, H);
    expect(s.descartados).toEqual([
      { medidaId: 'braco-d', motivo: 'não achei o cotovelo direito' },
      { medidaId: 'cotovelos', motivo: 'não achei o cotovelo direito' },
    ]);
    expect(s.sugeridos['braco-e']).toBeDefined();
    expect(s.sugeridos.cotovelos).toBeUndefined();
    const cortado = sugerirPontos(corpo('frente', ['joelhoD', 'tornozeloD', 'orelhaE', 'olhoE']), 'frente', W, H);
    const motivo = (id: string) => cortado.descartados.find((d) => d.medidaId === id)?.motivo;
    expect(motivo('joelho-d')).toBe('não achei o joelho direito e o tornozelo direito');
    expect(motivo('linha-joelhos')).toBe('não achei o joelho direito');
    expect(motivo('linha-tornozelos')).toBe('não achei o tornozelo direito');
    expect(motivo('cabeca')).toBe('não achei as orelhas nem os olhos');
    expect(motivo('cabeca-ombros')).toBe('não achei as orelhas nem os olhos');
    expect(motivo('joelho-e')).toBeUndefined();
  });

  it('ponto com visibilidade abaixo de 0,5 não entra; com exatamente 0,5 entra', () => {
    const lm = corpo('frente');
    lm[I.ombroD] = { ...lm[I.ombroD], visibility: 0.49 };
    expect(sugerirPontos(lm, 'frente', W, H).descartados.find((d) => d.medidaId === 'ombros')?.motivo).toBe('não achei o ombro direito');
    lm[I.ombroD] = { ...lm[I.ombroD], visibility: 0.5 };
    expect(sugerirPontos(lm, 'frente', W, H).sugeridos.ombros).toBeDefined();
  });

  it('um ponto sem visibilidade informada vale como visível', () => {
    const lm = corpo('frente');
    lm[I.ombroD] = { x: 0.375, y: 0.25 };
    expect(sugerirPontos(lm, 'frente', W, H).sugeridos.ombros).toEqual([P(384, 512), P(640, 512)]);
  });

  it('o resultado das medidas sugeridas já dá sentido: joelhos retos, braços na vertical', () => {
    const s = sugerirPontos(corpo('frente'), 'frente', W, H);
    const r = calcularResultados(base({ vista: 'frente', largura: W, altura: H, pontos: s.sugeridos }));
    const braco = r.find((x) => x.id === 'braco-d')!;
    // ombro (384,512) e cotovelo (320,768): 64 px para a esquerda da imagem em 256 px = atan(0,25) = 14,0362°, para fora do corpo.
    expect(braco.valor).toBeCloseTo(14.0362, 3);
    expect(braco.sentido).toBe('afastado do tronco');
    expect(r.find((x) => x.id === 'joelho-d')!.valor).toBeCloseTo(180, 6);
  });
});

describe('sugerirPontos: percorre as medidas da vista que sabem se sugerir', () => {
  const falsa = (id: string, vistas: Vista[], sugerir: NonNullable<Medida['sugerir']>, origemSugestao?: string): Medida => ({
    id, nome: id, vistas, grupo: 'postura', pontos: ['a', 'b'], calcular: () => null, sugerir, origemSugestao,
  });
  /** Põe medidas de mentira no catálogo só durante o teste. */
  const comMedidas = (extras: Medida[], teste: () => void) => {
    const antes = MEDIDAS.length;
    MEDIDAS.push(...extras);
    try {
      teste();
    } finally {
      MEDIDAS.splice(antes, extras.length);
    }
  };

  it('guarda o que cada medida devolve: pontos (com a origem da medida ou a dela), motivo de descarte; nada para null ou lista vazia', () => {
    comMedidas([
      falsa('x-pontos', ['frente'], () => ({ pontos: [P(1, 2)], origem: 'origem do resultado' }), 'origem da medida'),
      falsa('x-padrao', ['frente'], () => ({ pontos: [P(3, 4)] }), 'origem da medida'),
      falsa('x-motivo', ['frente'], () => ({ motivo: 'não achei o que faltava' })),
      falsa('x-nula', ['frente'], () => null),
      falsa('x-vazia', ['frente'], () => ({ pontos: [] }), 'origem da medida'),
    ], () => {
      const s = sugerirPontos(corpo('frente'), 'frente', W, H);
      expect(s.sugeridos['x-pontos']).toEqual([P(1, 2)]);
      expect(s.origens['x-pontos']).toBe('origem do resultado');
      expect(s.sugeridos['x-padrao']).toEqual([P(3, 4)]);
      expect(s.origens['x-padrao']).toBe('origem da medida');
      expect(s.descartados).toEqual([{ medidaId: 'x-motivo', motivo: 'não achei o que faltava' }]);
      for (const id of ['x-motivo', 'x-nula', 'x-vazia']) expect(s.sugeridos[id], id).toBeUndefined();
      expect(s.origens['x-vazia']).toBeUndefined();
    });
  });

  it('só chama as medidas da vista da foto, com o tamanho da foto, a vista e o lado do perfil', () => {
    const chamadas: { id: string; c: ContextoSugestao }[] = [];
    const espia = (id: string, vistas: Vista[]) => falsa(id, vistas, (_lm, c) => {
      chamadas.push({ id, c });
      return null;
    });
    comMedidas([espia('x-frente', ['frente']), espia('x-perfil', ['perfil'])], () => {
      sugerirPontos(corpo('frente'), 'frente', W, H, 'D');
      expect(chamadas).toEqual([{ id: 'x-frente', c: { w: W, h: H, vista: 'frente', lado: undefined, silhueta: null } }]);
      chamadas.length = 0;
      sugerirPontos(corpo('frente'), 'perfil', W, H, 'D');
      expect(chamadas).toEqual([{ id: 'x-perfil', c: { w: W, h: H, vista: 'perfil', lado: 'D', silhueta: null } }]);
    });
  });

  it('o catálogo volta ao que era depois do teste', () => {
    expect(MEDIDAS.some((m) => m.id.startsWith('x-'))).toBe(false);
  });
});

describe('sugerirPontos: teste de sanidade de direito e esquerdo', () => {
  it('de frente o ombro direito fica à esquerda do esquerdo; se não ficar, avisa que o modelo pode ter trocado os lados', () => {
    expect(conferirDireitaEsquerda(corpo('frente'), 'frente')).toBeNull();
    const trocado = corpo('costas');
    const aviso = conferirDireitaEsquerda(trocado, 'frente')!;
    expect(aviso).toContain('O modelo pode ter trocado direito e esquerdo');
    expect(aviso).toContain('nesta foto de frente o ombro direito apareceu à direita do esquerdo');
    expect(sugerirPontos(trocado, 'frente', W, H).avisos).toEqual([aviso]);
  });

  it('de costas o contrário: o direito fica à direita', () => {
    expect(conferirDireitaEsquerda(corpo('costas'), 'costas')).toBeNull();
    const aviso = conferirDireitaEsquerda(corpo('frente'), 'costas')!;
    expect(aviso).toContain('nesta foto de costas o ombro direito apareceu à esquerda do esquerdo');
  });

  it('usa o quadril quando os ombros não aparecem, e não opina com pontos demais próximos ou ausentes', () => {
    const semOmbros = corpo('costas', ['ombroD', 'ombroE']);
    expect(conferirDireitaEsquerda(semOmbros, 'frente')).toContain('o quadril direito apareceu à direita do esquerdo');
    // De frente o direito à direita do esquerdo seria troca, mas 0,01 da largura é pequeno demais para valer como indício.
    const colados = pontosDoModelo({ [I.ombroD]: [0.51, 0.25], [I.ombroE]: [0.5, 0.25] });
    expect(conferirDireitaEsquerda(colados, 'frente')).toBeNull();
    const separados = pontosDoModelo({ [I.ombroD]: [0.53, 0.25], [I.ombroE]: [0.5, 0.25] });
    expect(conferirDireitaEsquerda(separados, 'frente')).toContain('o ombro direito apareceu à direita do esquerdo');
    expect(conferirDireitaEsquerda(pontosDoModelo({}), 'frente')).toBeNull();
    expect(conferirDireitaEsquerda(corpo('costas'), 'perfil')).toBeNull();
  });

  it('"inverter D/E" troca os lados antes de sugerir e o aviso some', () => {
    const trocado = corpo('costas');
    const normal = sugerirPontos(corpo('frente'), 'frente', W, H);
    const s = sugerirPontos(trocado, 'frente', W, H, undefined, { inverterDE: true });
    expect(s.avisos).toEqual([]);
    expect(s.sugeridos).toEqual(normal.sugeridos);
  });

  it('trocar direito e esquerdo é uma cópia: a original não muda e dá a identidade em duas trocas', () => {
    const lm = corpo('frente');
    const copia = trocarDireitaEsquerda(lm);
    expect(copia[I.ombroD]).toEqual(lm[I.ombroE]);
    expect(copia[I.ombroE]).toEqual(lm[I.ombroD]);
    expect(copia[I.olhoD]).toEqual(lm[I.olhoE]);
    expect(copia[I.nariz]).toEqual(lm[I.nariz]);
    expect(lm[I.ombroD].x).toBe(0.375);
    expect(trocarDireitaEsquerda(copia)).toEqual(lm);
  });

  it('sem pontos do modelo, devolve a lista vazia: não inventa pontos', () => {
    expect(trocarDireitaEsquerda([])).toEqual([]);
  });
});

describe('sugerirPontos: perfil com o lado informado', () => {
  const SEM_CONTORNO = { medidaId: 'curvas-coluna', motivo: 'sem o contorno do corpo na foto; marque os 5 pontos à mão' };
  // Perfil esquerdo: o lado esquerdo do paciente aparece (visibilidade alta) e ele olha para a esquerda da imagem (nariz à esquerda da orelha).
  const perfilE = (sobre: Record<number, [number, number, number?]> = {}) => pontosDoModelo({
    [I.nariz]: [0.40625, 0.0625], [I.orelhaE]: [0.5, 0.0625], [I.ombroE]: [0.5, 0.25], [I.cotoveloE]: [0.5625, 0.375], [I.punhoE]: [0.5, 0.5],
    [I.quadrilE]: [0.5, 0.5], [I.joelhoE]: [0.4375, 0.75], [I.tornozeloE]: [0.5, 0.875], [I.calcanharE]: [0.53125, 0.9375], [I.peE]: [0.375, 0.9375],
    [I.ombroD]: [0.5, 0.25, 0.1], [I.cotoveloD]: [0.5, 0.375, 0.1], [I.quadrilD]: [0.5, 0.5, 0.1], [I.joelhoD]: [0.5, 0.75, 0.1], [I.tornozeloD]: [0.5, 0.875, 0.1], [I.orelhaD]: [0.5, 0.0625, 0.1],
    ...sobre,
  });

  it('usa o lado informado: o braço, o cotovelo, o tronco, o joelho e a perna do lado da foto', () => {
    const s = sugerirPontos(perfilE(), 'perfil', W, H, 'E');
    expect(Object.keys(s.sugeridos)).toEqual(['cabeca-anterior', 'cva', 'braco-e', 'cotovelo-perfil', 'tronco-perfil', 'quadril-perfil', 'joelho', 'perna-vertical', 'tornozelo-perfil']);
    expect(s.sugeridos['cabeca-anterior']).toEqual([P(512, 128), P(512, 512)]);
    expect(s.sugeridos['braco-e']).toEqual([P(512, 512), P(576, 768)]);
    expect(s.sugeridos['cotovelo-perfil']).toEqual([P(512, 512), P(576, 768), P(512, 1024)]);
    expect(s.sugeridos['tronco-perfil']).toEqual([P(512, 512), P(512, 1024)]);
    expect(s.sugeridos['quadril-perfil']).toEqual([P(512, 512), P(512, 1024), P(448, 1536)]);
    expect(s.sugeridos.joelho).toEqual([P(512, 1024), P(448, 1536), P(512, 1792)]);
    expect(s.sugeridos['perna-vertical']).toEqual([P(448, 1536), P(512, 1792)]);
    expect(s.sugeridos['tornozelo-perfil']).toEqual([P(448, 1536), P(512, 1792), P(544, 1920), P(384, 1920)]);
    expect(s.sugeridos.cva).toEqual([P(512, 128)]);
    expect(s.ladoUsado).toBe('E');
    expect(s.avisos).toEqual([]);
    // Sem a silhueta do corpo (esta foto não a trouxe), a única medida que fica sem ponto é a das curvas da coluna, que lê o contorno das costas.
    expect(s.descartados).toEqual([SEM_CONTORNO]);
  });

  it('sem a orelha do lado da foto, o ângulo craniovertebral vira motivo de descarte (o olho não substitui o tragus)', () => {
    const s = sugerirPontos(perfilE({ [I.orelhaE]: [0.5, 0.0625, 0.2], [I.olhoE]: [0.46875, 0.0625, 0.9] }), 'perfil', W, H, 'E');
    expect(s.sugeridos.cva).toBeUndefined();
    expect(s.sugeridos['cabeca-anterior']).toBeUndefined();
    expect(s.descartados).toEqual([{ medidaId: 'cabeca-anterior', motivo: 'não achei a orelha esquerda' }, { medidaId: 'cva', motivo: 'não achei a orelha esquerda' }, SEM_CONTORNO]);
  });

  it('o quadril de perfil lê o ombro, o quadril e o joelho do lado da foto; sem o ombro, ou sem o joelho, vira motivo de descarte', () => {
    const contexto = { w: W, h: H, vista: 'perfil' as const, lado: 'E' as const };
    expect(med('quadril-perfil').sugerir!(perfilE(), contexto)).toEqual({ pontos: [P(512, 512), P(512, 1024), P(448, 1536)] });
    expect(med('quadril-perfil').sugerir!(perfilE({ [I.ombroE]: [0.5, 0.25, 0.2] }), contexto)).toEqual({ motivo: 'não achei o ombro esquerdo' });
    expect(med('quadril-perfil').sugerir!(perfilE({ [I.joelhoE]: [0.4375, 0.75, 0.2] }), contexto)).toEqual({ motivo: 'não achei o joelho esquerdo' });
    const s = sugerirPontos(perfilE({ [I.joelhoE]: [0.4375, 0.75, 0.2] }), 'perfil', W, H, 'E');
    expect(s.sugeridos['quadril-perfil']).toBeUndefined();
    expect(s.descartados).toContainEqual({ medidaId: 'quadril-perfil', motivo: 'não achei o joelho esquerdo' });
  });

  it('o tornozelo lê o joelho, o tornozelo, o calcanhar e a ponta do pé; sem o calcanhar ou sem o pé, vira motivo de descarte e o resto segue', () => {
    const contexto = { w: W, h: H, vista: 'perfil' as const, lado: 'E' as const };
    expect(med('tornozelo-perfil').sugerir!(perfilE(), contexto)).toEqual({ pontos: [P(448, 1536), P(512, 1792), P(544, 1920), P(384, 1920)] });
    expect(med('tornozelo-perfil').sugerir!(perfilE({ [I.calcanharE]: [0.53125, 0.9375, 0.2] }), contexto)).toEqual({ motivo: 'não achei o calcanhar esquerdo' });
    expect(med('tornozelo-perfil').sugerir!(perfilE({ [I.peE]: [0.375, 0.9375, 0.2] }), contexto)).toEqual({ motivo: 'não achei o pé esquerdo' });
    const semOsDois = sugerirPontos(perfilE({ [I.calcanharE]: [0.53125, 0.9375, 0.2], [I.peE]: [0.375, 0.9375, 0.2] }), 'perfil', W, H, 'E');
    expect(semOsDois.sugeridos['tornozelo-perfil']).toBeUndefined();
    expect(semOsDois.descartados).toContainEqual({ medidaId: 'tornozelo-perfil', motivo: 'não achei o calcanhar esquerdo e o pé esquerdo' });
    expect(Object.keys(semOsDois.sugeridos)).toEqual(expect.arrayContaining(['quadril-perfil', 'joelho', 'perna-vertical']));
  });

  it('o pé do modelo colado (menos de 1/4 do comprimento da perna) ou com a ponta atrás do calcanhar não vira sugestão: o motivo manda marcar o pé à mão', () => {
    const contexto = { w: W, h: H, vista: 'perfil' as const, lado: 'E' as const };
    const colados = { motivo: 'o calcanhar e a ponta do pé do modelo ficaram colados; marque o pé à mão' };
    // A perna mede 263,9 px (do joelho ao tornozelo): 1/4 são 66 px. Calcanhar em x = 544; a ponta 60 px à frente fica colada, 72 px à frente passa.
    expect(med('tornozelo-perfil').sugerir!(perfilE({ [I.peE]: [0.47265625, 0.9375] }), contexto)).toEqual(colados);
    expect(med('tornozelo-perfil').sugerir!(perfilE({ [I.peE]: [0.4609375, 0.9375] }), contexto)).toEqual({ pontos: [P(448, 1536), P(512, 1792), P(544, 1920), P(472, 1920)] });
    // O paciente olha para a esquerda e a ponta do pé está 120 px à direita do calcanhar.
    expect(med('tornozelo-perfil').sugerir!(perfilE({ [I.peE]: [0.65625, 0.9375] }), contexto)).toEqual({ motivo: 'a ponta do pé do modelo ficou atrás do calcanhar; marque o pé à mão' });
    const s = sugerirPontos(perfilE({ [I.peE]: [0.65625, 0.9375] }), 'perfil', W, H, 'E');
    expect(s.sugeridos['tornozelo-perfil']).toBeUndefined();
    expect(s.descartados).toContainEqual({ medidaId: 'tornozelo-perfil', motivo: 'a ponta do pé do modelo ficou atrás do calcanhar; marque o pé à mão' });
  });

  it('"inverter D/E" no perfil troca também o calcanhar e a ponta do pé: o quadril e o tornozelo saem iguais aos da foto sem a troca', () => {
    const normal = sugerirPontos(perfilE(), 'perfil', W, H, 'E');
    const trocado = sugerirPontos(trocarDireitaEsquerda(perfilE()), 'perfil', W, H, 'E', { inverterDE: true });
    expect(trocado.sugeridos['tornozelo-perfil']).toEqual([P(448, 1536), P(512, 1792), P(544, 1920), P(384, 1920)]);
    expect(trocado.sugeridos['tornozelo-perfil']).toEqual(normal.sugeridos['tornozelo-perfil']);
    expect(trocado.sugeridos['quadril-perfil']).toEqual(normal.sugeridos['quadril-perfil']);
  });

  it('cada medida chama sua própria sugestão com o contexto da foto: a do braço do outro lado no perfil devolve null, a que falta devolve o motivo', () => {
    const lm = perfilE();
    const contexto = { w: W, h: H, vista: 'perfil' as const, lado: 'E' as const };
    expect(med('braco-d').sugerir!(lm, contexto)).toBeNull();
    expect(med('braco-e').sugerir!(lm, contexto)).toEqual({ pontos: [P(512, 512), P(576, 768)] });
    const semCotovelo = perfilE({ [I.cotoveloE]: [0.5625, 0.375, 0.2] });
    expect(med('braco-e').sugerir!(semCotovelo, contexto)).toEqual({ motivo: 'não achei o cotovelo esquerdo' });
    expect(med('cotovelo-perfil').sugerir!(semCotovelo, contexto)).toEqual({ motivo: 'não achei o cotovelo esquerdo' });
  });

  it('o braço do outro lado fica atrás do corpo: não é sugerido nem vira motivo de descarte', () => {
    const s = sugerirPontos(perfilE(), 'perfil', W, H, 'E');
    expect(s.sugeridos['braco-d']).toBeUndefined();
    expect(s.descartados.find((d) => d.medidaId === 'braco-d')).toBeUndefined();
  });

  it('as medidas sugeridas dizem o sentido pelo lado: joelho à frente da linha, olhando para a esquerda, é flexão', () => {
    const s = sugerirPontos(perfilE(), 'perfil', W, H, 'E');
    const r = calcularResultados(base({ vista: 'perfil', lado: 'E', largura: W, altura: H, pontos: s.sugeridos, opcoes: opcoesPadraoDoLado('E') }));
    expect(r.find((x) => x.id === 'joelho')!.sentido).toBe('flexão');
    // tornozelo (512,1792) está 64 px à direita do joelho (448,1536): o joelho fica à frente de quem olha para a esquerda.
    expect(r.find((x) => x.id === 'perna-vertical')!.sentido).toBe('joelho à frente');
  });

  it('o lado informado vale mesmo quando o outro aparece melhor: avisa "confira o lado" e descarta com motivo', () => {
    const s = sugerirPontos(perfilE(), 'perfil', W, H, 'D');
    expect(s.avisos[0]).toBe('Confira o lado: nesta foto de perfil direito o modelo enxergou melhor o lado esquerdo do corpo.');
    expect(s.ladoUsado).toBe('D');
    expect(s.descartados.find((d) => d.medidaId === 'tronco-perfil')?.motivo).toBe('não achei o ombro direito e o quadril direito');
    expect(s.descartados.find((d) => d.medidaId === 'braco-d')?.motivo).toBe('não achei o ombro direito e o cotovelo direito');
  });

  it('o nariz apontando para o lado contrário ao do perfil também pede conferência', () => {
    // Nariz à esquerda da orelha com perfil direito informado (o perfil direito costuma mostrar o paciente olhando para a direita).
    const so = escolherLadoDoPerfil(perfilE(), 'D');
    expect(so.avisos).toHaveLength(2);
    expect(so.avisos[1]).toBe('Confira o lado: o nariz aponta para a esquerda da imagem, mas no perfil direito o paciente costuma aparecer olhando para a direita. Se o lado estiver certo, corrija “para onde o paciente olha”.');
    const ok = perfilE({ [I.nariz]: [0.59375, 0.0625] });
    expect(escolherLadoDoPerfil(ok, 'E').avisos[0]).toMatch(/o nariz aponta para a direita da imagem, mas no perfil esquerdo/);
    expect(escolherLadoDoPerfil(perfilE(), 'E').avisos).toEqual([]);
  });

  it('nariz quase na vertical da orelha ou fora de vista: não opina', () => {
    expect(escolherLadoDoPerfil(perfilE({ [I.nariz]: [0.505, 0.0625] }), 'D').avisos).toHaveLength(1);
    expect(escolherLadoDoPerfil(perfilE({ [I.nariz]: [0.7, 0.0625, 0.2] }), 'D').avisos).toHaveLength(1);
  });

  it('só avisa da visibilidade quando a diferença é clara (a partir de 1,0 somando quatro pontos)', () => {
    const lado = (visE: number, visD: number) => {
      const o: Record<number, [number, number, number]> = {};
      for (const i of [I.ombroE, I.quadrilE, I.joelhoE, I.tornozeloE]) o[i] = [0.5, 0.5, visE];
      for (const i of [I.ombroD, I.quadrilD, I.joelhoD, I.tornozeloD]) o[i] = [0.5, 0.5, visD];
      return pontosDoModelo(o);
    };
    expect(escolherLadoDoPerfil(lado(0.9, 0.6), 'D').avisos[0]).toMatch(/enxergou melhor o lado esquerdo/);
    expect(escolherLadoDoPerfil(lado(0.8, 0.6), 'D').avisos).toEqual([]);
    expect(escolherLadoDoPerfil(lado(0.6, 0.9), 'D').avisos).toEqual([]);
  });

  it('sem o lado informado, usa o mais visível e avisa; o resultado antigo (só o dicionário) continua o mesmo', () => {
    const lm = perfilE();
    const s = sugerirPontos(lm, 'perfil', W, H);
    expect(s.ladoUsado).toBe('E');
    expect(s.avisos).toEqual(['Lado do perfil não informado: usei o lado esquerdo do paciente, o mais visível para o modelo. Confira.']);
    expect(pontosAutomaticos(lm, 'perfil', W, H)).toEqual(s.sugeridos);
    expect(pontosAutomaticos(lm, 'perfil', W, H, 'E')).toEqual(s.sugeridos);
  });

  it('o resultado antigo também recebe o lado: com o lado direito informado numa foto que só mostra o esquerdo, não sobra sugestão', () => {
    expect(pontosAutomaticos(perfilE(), 'perfil', W, H, 'D')).toEqual({});
  });

  it('no empate de visibilidade o lado mais visível é o esquerdo', () => {
    expect(ladoMaisVisivel(pontosDoModelo({}))).toBe('E');
    expect(ladoMaisVisivel(pontosDoModelo({ [I.ombroD]: [0.5, 0.25] }))).toBe('D');
  });

  it('perfil direito com o lado direito visível e o paciente olhando para a direita: sem avisos', () => {
    const lm = pontosDoModelo({
      [I.nariz]: [0.59375, 0.0625], [I.orelhaD]: [0.5, 0.0625], [I.ombroD]: [0.5, 0.25], [I.cotoveloD]: [0.4375, 0.375], [I.punhoD]: [0.4375, 0.5],
      [I.quadrilD]: [0.5, 0.5], [I.joelhoD]: [0.5625, 0.75], [I.tornozeloD]: [0.5, 0.875], [I.calcanharD]: [0.46875, 0.9375], [I.peD]: [0.625, 0.9375],
    }, 0.1);
    const s = sugerirPontos(lm, 'perfil', W, H, 'D');
    expect(s.avisos).toEqual([]);
    expect(Object.keys(s.sugeridos)).toEqual(['cabeca-anterior', 'cva', 'braco-d', 'cotovelo-perfil', 'tronco-perfil', 'quadril-perfil', 'joelho', 'perna-vertical', 'tornozelo-perfil']);
    expect(s.sugeridos['cabeca-anterior']).toEqual([P(512, 128), P(512, 512)]);
    expect(s.sugeridos['braco-d']).toEqual([P(512, 512), P(448, 768)]);
    expect(s.sugeridos['cotovelo-perfil']).toEqual([P(512, 512), P(448, 768), P(448, 1024)]);
    expect(s.sugeridos['tronco-perfil']).toEqual([P(512, 512), P(512, 1024)]);
    expect(s.sugeridos['quadril-perfil']).toEqual([P(512, 512), P(512, 1024), P(576, 1536)]);
    expect(s.sugeridos.joelho).toEqual([P(512, 1024), P(576, 1536), P(512, 1792)]);
    expect(s.sugeridos['perna-vertical']).toEqual([P(576, 1536), P(512, 1792)]);
    expect(s.sugeridos['tornozelo-perfil']).toEqual([P(576, 1536), P(512, 1792), P(480, 1920), P(640, 1920)]);
    expect(s.sugeridos.cva).toEqual([P(512, 128)]);
    const r = calcularResultados(base({ vista: 'perfil', lado: 'D', largura: W, altura: H, pontos: s.sugeridos, opcoes: opcoesPadraoDoLado('D') }));
    expect(r.find((x) => x.id === 'braco-d')!.sentido).toBe('cotovelo atrás');
    expect(r.find((x) => x.id === 'joelho')!.sentido).toBe('flexão');
    expect(r.find((x) => x.id === 'quadril-perfil')!.sentido).toBe('flexão');
    expect(r.find((x) => x.id === 'tornozelo-perfil')!.sentido).toBe('dorsiflexão');
  });
});

describe('tornozelo de perfil direito: o pé do modelo', () => {
  const perfilD = (sobre: Record<number, [number, number, number?]> = {}) => pontosDoModelo({
    [I.nariz]: [0.59375, 0.0625], [I.orelhaD]: [0.5, 0.0625], [I.ombroD]: [0.5, 0.25], [I.quadrilD]: [0.5, 0.5], [I.joelhoD]: [0.5625, 0.75], [I.tornozeloD]: [0.5, 0.875],
    [I.calcanharD]: [0.46875, 0.9375], [I.peD]: [0.625, 0.9375],
    ...sobre,
  }, 0.1);
  const contexto = { w: W, h: H, vista: 'perfil' as const, lado: 'D' as const };

  it('lê o calcanhar e a ponta do pé direitos, com o calcanhar atrás e a ponta à frente', () => {
    expect(med('tornozelo-perfil').sugerir!(perfilD(), contexto)).toEqual({ pontos: [P(576, 1536), P(512, 1792), P(480, 1920), P(640, 1920)] });
  });

  it('a ponta atrás do calcanhar (o paciente olha para a direita) ou colada nele vira motivo', () => {
    expect(med('tornozelo-perfil').sugerir!(perfilD({ [I.peD]: [0.375, 0.9375] }), contexto)).toEqual({ motivo: 'a ponta do pé do modelo ficou atrás do calcanhar; marque o pé à mão' });
    expect(med('tornozelo-perfil').sugerir!(perfilD({ [I.peD]: [0.484375, 0.9375] }), contexto)).toEqual({ motivo: 'o calcanhar e a ponta do pé do modelo ficaram colados; marque o pé à mão' });
  });

  it('com o nariz do outro lado da orelha, o paciente olha para a esquerda e o pé deve apontar para a esquerda, não para a direita', () => {
    const olhandoParaEsquerda = perfilD({ [I.nariz]: [0.40625, 0.0625] });
    expect(med('tornozelo-perfil').sugerir!(olhandoParaEsquerda, contexto)).toEqual({ motivo: 'a ponta do pé do modelo ficou atrás do calcanhar; marque o pé à mão' });
  });

  it('a ponta só é conferida contra o lado do olhar quando se afasta da vertical do calcanhar em 10% do comprimento do pé ou mais', () => {
    // Calcanhar em (512,1792) e a ponta 256 px abaixo: 15 px para trás são 5,9% do comprimento do pé (passa); 26 px são 10,1% (vira motivo).
    const quaseNaVertical = perfilD({ [I.calcanharD]: [0.5, 0.875], [I.peD]: [0.4853515625, 1.0] });
    expect(med('tornozelo-perfil').sugerir!(quaseNaVertical, contexto)).toEqual({ pontos: [P(576, 1536), P(512, 1792), P(512, 1792), P(497, 2048)] });
    const maisAtras = perfilD({ [I.calcanharD]: [0.5, 0.875], [I.peD]: [0.474609375, 1.0] });
    expect(med('tornozelo-perfil').sugerir!(maisAtras, contexto)).toEqual({ motivo: 'a ponta do pé do modelo ficou atrás do calcanhar; marque o pé à mão' });
  });
});

describe('fio de prumo: o lado informado e os avisos', () => {
  it('de perfil usa o lado informado mesmo com o outro mais visível, e traz o aviso', () => {
    const lm = pontosDoModelo({
      [I.nariz]: [0.59375, 0.0625], [I.orelhaD]: [0.5, 0.0625, 0.6], [I.ombroD]: [0.5, 0.25, 0.6], [I.quadrilD]: [0.5, 0.5, 0.6], [I.joelhoD]: [0.5, 0.75, 0.6], [I.tornozeloD]: [0.5, 0.875, 0.6],
      [I.orelhaE]: [0.25, 0.0625], [I.ombroE]: [0.25, 0.25], [I.quadrilE]: [0.25, 0.5], [I.joelhoE]: [0.25, 0.75], [I.tornozeloE]: [0.25, 0.875],
    });
    const d = pontosDoPrumo(lm, 'perfil', W, H, 'D')!;
    expect(d.pontos[0]).toEqual(P(512, 1792));
    expect(d.avisos).toEqual(['Confira o lado: nesta foto de perfil direito o modelo enxergou melhor o lado esquerdo do corpo.']);
    const e = pontosDoPrumo(lm, 'perfil', W, H, 'E')!;
    expect(e.pontos[0]).toEqual(P(256, 1792));
    expect(e.avisos.some((a) => a.includes('o nariz aponta para a direita da imagem, mas no perfil esquerdo'))).toBe(true);
    expect(pontosDoPrumo(lm, 'perfil', W, H)!.pontos[0]).toEqual(P(256, 1792));
  });

  it('de frente avisa quando o modelo parece ter trocado direito e esquerdo', () => {
    expect(pontosDoPrumo(corpo('frente'), 'frente', W, H)!.avisos).toEqual([]);
    expect(pontosDoPrumo(corpo('costas'), 'frente', W, H)!.avisos[0]).toContain('O modelo pode ter trocado direito e esquerdo');
  });
});

describe('quadril, joelho e tornozelo de perfil: a palavra do sentido vai na foto, ao lado do número', () => {
  // Fotos de 1000 x 1500, perfil com o lado informado (o direito olha para a direita da imagem, o esquerdo para a esquerda).
  const perfil = (pontos: AnaliseFoto['pontos'], lado: 'D' | 'E' = 'D') => base({ vista: 'perfil', lado, pontos, opcoes: opcoesPadraoDoLado(lado) });
  const itens = (a: AnaliseFoto) => itensDaAnalise(a, ESTILO_PADRAO);
  const rotulos = (a: AnaliseFoto) => de(itens(a), 'rotulo').map((r) => r.texto);
  const grausDoArco = (a: AnaliseFoto) => (Math.abs(de(itens(a), 'arco')[0].delta) * 180) / Math.PI;
  // Ombro (500,100) e quadril (500,600); o joelho 50 px à frente ou atrás do prolongamento do tronco: atan(0,1) = 5,7106° de afastamento.
  const TRONCO = [P(500, 100), P(500, 600)];

  it('quadril: o número e a palavra, para quem olha para a direita (perfil direito) e para a esquerda (perfil esquerdo)', () => {
    expect(rotulos(perfil({ 'quadril-perfil': [...TRONCO, P(550, 1100)] }, 'D'))).toEqual(['174,3° flexão']);
    expect(rotulos(perfil({ 'quadril-perfil': [...TRONCO, P(450, 1100)] }, 'D'))).toEqual(['174,3° extensão']);
    expect(rotulos(perfil({ 'quadril-perfil': [...TRONCO, P(450, 1100)] }, 'E'))).toEqual(['174,3° flexão']);
    expect(rotulos(perfil({ 'quadril-perfil': [...TRONCO, P(550, 1100)] }, 'E'))).toEqual(['174,3° extensão']);
  });

  it('joelho: o número de antes ganha a palavra (flexão ou hiperextensão)', () => {
    // Quadril (500,200), tornozelo (500,1200) e o joelho 50 px à frente ou atrás da linha: 168,6°.
    expect(rotulos(perfil({ joelho: [P(500, 200), P(550, 700), P(500, 1200)] }, 'D'))).toEqual(['168,6° flexão']);
    expect(rotulos(perfil({ joelho: [P(500, 200), P(450, 700), P(500, 1200)] }, 'D'))).toEqual(['168,6° hiperextensão']);
    expect(rotulos(perfil({ joelho: [P(500, 200), P(450, 700), P(500, 1200)] }, 'E'))).toEqual(['168,6° flexão']);
  });

  it('tornozelo: o número e a palavra, e o arco tem o tamanho do número, também acima de 90°', () => {
    // Perna de (520,700) a (500,1200) e pé de (450,1300) a (650,1300): o joelho 20 px à frente do tornozelo fecha o ângulo para 87,7°.
    const dorsiflexao = perfil({ 'tornozelo-perfil': [P(520, 700), P(500, 1200), P(450, 1300), P(650, 1300)] });
    expect(rotulos(dorsiflexao)).toEqual(['87,7° dorsiflexão']);
    expect(de(itens(dorsiflexao), 'arco')).toHaveLength(1);
    expect(grausDoArco(dorsiflexao)).toBeCloseTo(87.7094, 3);
    // O joelho 20 px atrás do tornozelo abre o ângulo para 92,3°: o arco continua mostrando o ângulo entre a perna (para cima) e o pé (para a ponta).
    const plantar = perfil({ 'tornozelo-perfil': [P(480, 700), P(500, 1200), P(450, 1300), P(650, 1300)] });
    expect(rotulos(plantar)).toEqual(['92,3° flexão plantar']);
    expect(de(itens(plantar), 'arco')).toHaveLength(1);
    expect(grausDoArco(plantar)).toBeCloseTo(92.2906, 3);
    expect(grausDoArco(plantar)).toBeCloseTo(calcularResultados(plantar)[0].valor, 4);
  });

  it('tornozelo: o arco no perfil esquerdo (pé para a esquerda) também tem o tamanho do número', () => {
    const plantar = perfil({ 'tornozelo-perfil': [P(520, 700), P(500, 1200), P(550, 1300), P(350, 1300)] }, 'E');
    expect(rotulos(plantar)).toEqual(['92,3° flexão plantar']);
    expect(grausDoArco(plantar)).toBeCloseTo(92.2906, 3);
  });

  it('o ângulo reto (posição neutra) e as pernas e troncos alinhados ficam só com o número', () => {
    expect(rotulos(perfil({ 'quadril-perfil': [...TRONCO, P(500, 1100)] }))).toEqual(['180,0°']);
    expect(rotulos(perfil({ joelho: [P(500, 200), P(500, 700), P(500, 1200)] }))).toEqual(['180,0°']);
    expect(rotulos(perfil({ 'tornozelo-perfil': [P(500, 700), P(500, 1200), P(450, 1300), P(650, 1300)] }))).toEqual(['90,0°']);
  });

  it('tornozelo com o pé ao contrário do olhar: só o número na foto, sem palavra', () => {
    expect(rotulos(perfil({ 'tornozelo-perfil': [P(520, 700), P(500, 1200), P(650, 1300), P(450, 1300)] }, 'D'))).toEqual(['92,3°']);
  });

  it('as outras medidas de perfil que dizem um sentido continuam só com o número na foto', () => {
    expect(rotulos(perfil({ 'perna-vertical': [P(500, 500), P(520, 900)] }))).toEqual(['2,9°']);
    expect(rotulos(perfil({ 'braco-d': [P(500, 300), P(450, 700)] }))).toEqual(['7,1°']);
    expect(calcularResultados(perfil({ 'perna-vertical': [P(500, 500), P(520, 900)] }))[0].sentido).toBe('joelho atrás');
  });

  it('só quadril, joelho e tornozelo de perfil levam a palavra na foto', () => {
    expect(MEDIDAS.filter((m) => m.sentidoNoRotulo).map((m) => m.id)).toEqual(['quadril-perfil', 'joelho', 'tornozelo-perfil']);
  });

  it('a palavra também sai na lista de resultados da imagem, e o comparador não subtrai flexão de extensão', () => {
    const r = calcularResultados(perfil({ 'quadril-perfil': [...TRONCO, P(550, 1100)] }));
    expect(r[0].sentido).toBe('flexão');
    const salvar = (graus: number, sentido: string) => ({ id: 'quadril-perfil', graus, sentido, texto: '' });
    const mesmaPalavra = parearMedidas([salvar(174.3, 'flexão')], [salvar(170.1, 'flexão')])[0];
    expect(mesmaPalavra.diferenca).toBeCloseTo(-4.2, 6);
    const trocada = parearMedidas([salvar(174.3, 'flexão')], [salvar(177, 'extensão')])[0];
    expect(trocada.diferenca).toBeNull();
    expect(trocada.motivo).toBe('lado-trocado');
  });
});

describe('medidas novas: catálogo, ordem, ícones e cautela', () => {
  const postura = MEDIDAS.filter((m) => m.grupo === 'postura');
  const novas = ['cotovelos', 'braco-d', 'braco-e', 'cotovelo-perfil', 'carregamento-d', 'carregamento-e', 'punho-d', 'punho-e', 'escapulas', 'quadris', 'linha-joelhos', 'linha-tornozelos', 'perna-vertical', 'cifose', 'lordose', 'quadril-perfil', 'tornozelo-perfil'];

  it('os ids são únicos e cada medida de postura tem sugestão automática ou diz por que é só à mão', () => {
    const ids = MEDIDAS.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const m of postura.filter((x) => x.desenho !== 'prumo')) {
      expect(Boolean(m.sugerir) !== Boolean(m.semAuto), m.id).toBe(true);
      if (m.semAuto) expect(m.motivoSemAuto, m.id).toBeTruthy();
      if (m.sugerir) expect(m.origemSugestao, m.id).toBeTruthy();
    }
  });

  it('toda medida de postura tem ícone, e as de um lado só levam a letra D ou E', () => {
    for (const m of postura) expect(ICONE_MEDIDA[m.id], m.id).toBeDefined();
    for (const m of MEDIDAS.filter((x) => /-(d|e)$/.test(x.id))) expect(LADO_MEDIDA[m.id], m.id).toBe(m.id.endsWith('-d') ? 'D' : 'E');
  });

  it('os nomes dos resultados novos são reconhecidos', () => {
    for (const id of novas) expect(nomeDoResultado(id), id).toBe(med(id).nome);
    expect(nomeDoResultado('braco-d')).toBe('Alinhamento do braço direito');
    expect(nomeDoResultado('cotovelo-perfil')).toBe('Flexão/extensão do cotovelo');
    expect(nomeDoResultado('carregamento-e')).toBe('Ângulo de carregamento do cotovelo esquerdo (estimativa por foto)');
    expect(nomeDoResultado('punho-d')).toBe('Alinhamento antebraço-mão direito');
    expect(nomeDoResultado('escapulas')).toBe('Desnível dos ângulos inferiores das escápulas');
  });

  it('a ordem de exibição é a da cabeça aos pés: os membros superiores ficam com os ombros, e a linha dos quadris logo depois da pelve', () => {
    const pos = (id: string) => MEDIDAS.findIndex((m) => m.id === id);
    const ordem = ['cabeca', 'ombros', 'escapulas', 'braco-d', 'braco-e', 'cotovelos', 'carregamento-d', 'punho-d', 'tronco', 'pelve', 'quadris', 'joelho-d', 'linha-joelhos', 'linha-tornozelos'].map(pos);
    expect(ordem.every((i) => i >= 0)).toBe(true);
    expect(ordem).toEqual([...ordem].sort((a, b) => a - b));
    expect(pos('quadris')).toBe(pos('pelve') + 1);
    expect(pos('ombros')).toBeLessThan(pos('joelho'));
  });

  it('as medidas novas valem nas vistas certas', () => {
    const vistas = (id: string): Vista[] => med(id).vistas;
    expect(vistas('braco-e')).toEqual(['frente', 'costas', 'perfil']);
    expect(vistas('cotovelo-perfil')).toEqual(['perfil']);
    expect(vistas('carregamento-d')).toEqual(['frente']);
    expect(vistas('punho-e')).toEqual(['frente', 'costas']);
    expect(vistas('perna-vertical')).toEqual(['perfil']);
    expect(vistas('lordose')).toEqual(['perfil']);
    expect(vistas('joelho-d')).toEqual(['frente', 'costas']);
  });

  it('nenhuma medida nova traz valor de referência, nota ou classificação: só medida e lado', () => {
    const proibido = /\b(normal|normais|alterad[oa]s?|anormal|patol[óo]gic|ideal|ideais|melhora|piora|diagn[óo]stic|déficit|saud[áa]vel)\b/i;
    for (const id of novas) expect(med(id).definicao ?? '', id).not.toMatch(proibido);
    const contextos: ContextoMedida[] = [
      ctx({ vista: 'frente' }), ctx({ vista: 'costas' }), ctx({ vista: 'perfil', lado: 'D' }), ctx({ vista: 'perfil', lado: 'E', olhaPara: 'esquerda' }), ctx({ vista: 'perfil', lado: 'D', cmPorPx: 0.5 }),
    ];
    for (const m of MEDIDAS.filter((x) => x.grupo === 'postura' && x.desenho !== 'prumo')) {
      const pts = m.pontos.map((_, i) => P(100 + 37 * i, 200 + 53 * ((i * 7) % 5)));
      for (const c of contextos) {
        const r = m.calcular(pts, c);
        if (r) expect(r.texto, m.id).not.toMatch(proibido);
        for (const e of m.extras ?? []) {
          const x = e.calcular(pts, c);
          if (x) expect(x.texto, m.id).not.toMatch(proibido);
        }
      }
    }
  });

  it('as medidas novas retornam null com pontos coincidentes (nunca NaN); o extra só roda depois do principal', () => {
    for (const id of novas) {
      const m = med(id);
      const iguais = m.pontos.map(() => P(5, 5));
      expect(m.calcular(iguais, ctx({ vista: 'frente', lado: 'D', olhaPara: 'direita', cmPorPx: 1 })), id).toBeNull();
    }
    expect(med('ombros').extras![0].calcular([P(5, 5), P(5, 5)], ctx({ cmPorPx: 1 }))).toEqual({ valor: 0, texto: 'Linha dos ombros nivelada (0,0 cm).' });
  });

  it('as definições que dependem de marcador na pele ou de conferência dizem isso', () => {
    expect(med('escapulas').definicao).toMatch(/palpação/);
    expect(med('escapulas').definicao).toMatch(/marcador na pele/);
    expect(med('cifose').definicao).toMatch(/não é Cobb/);
    expect(med('joelho-d').definicao).toMatch(/centros articulares, não a interlinha nem o maléolo/);
    expect(med('linha-joelhos').definicao).toMatch(/não a interlinha/);
    expect(med('linha-tornozelos').definicao).toMatch(/não o maléolo/);
    expect(med('quadris').definicao).toMatch(/não é a crista ilíaca nem o trocânter/);
  });

  it('os rótulos dos pontos concordam em gênero com a parte do corpo (mão, perna, espinha, patela e tuberosidade são femininas)', () => {
    expect(med('punho-d').pontos[2]).toBe('Eixo da mão direita (cabeça do 3º metacarpo)');
    expect(med('punho-e').pontos[2]).toBe('Eixo da mão esquerda (cabeça do 3º metacarpo)');
    expect(med('retrope-e').pontos[0]).toBe('Perna esquerda: ponto de cima (meio da panturrilha)');
    expect(med('retrope-d').pontos[2]).toBe('Calcâneo direito: ponto de cima');
    expect(med('angulo-q-d').pontos).toEqual(['EIAS direita (espinha ilíaca anterossuperior)', 'Centro da patela direita', 'Tuberosidade da tíbia direita']);
    expect(med('braco-e').pontos[1]).toBe('Cotovelo esquerdo (epicôndilo lateral)');
  });

  it('as medidas que o modelo sugere dizem na definição o que ele realmente marca (centro, não o ponto ósseo)', () => {
    expect(med('ombros').definicao).toMatch(/sugere o centro da articulação do ombro, que fica abaixo da margem superior/);
    expect(med('ombros').definicao).toMatch(/diferença de altura em cm/);
    expect(med('cabeca').definicao).toMatch(/sugere a orelha .*que fica acima do lóbulo: arraste cada ponto até o lóbulo/);
    expect(med('cabeca-ombros').definicao).toMatch(/sugere a orelha .*que fica acima do lóbulo, e os ombros pela borda de cima do corpo na foto .*ou, sem ela, pelo centro do ombro, que fica abaixo da margem do ombro/);
    expect(med('tronco').definicao).toMatch(/não marca o C7/);
    expect(med('tronco-perfil').definicao).toMatch(/não o acrômio nem o trocânter/);
    expect(med('braco-d').definicao).toMatch(/centro da articulação, não o acrômio nem o epicôndilo/);
    expect(med('cotovelos').definicao).toMatch(/não o epicôndilo/);
  });

  it('medidas marcadas pela metade desenham só os pontos feitos, sem quebrar', () => {
    for (const id of novas) {
      const m = med(id);
      const vista = m.vistas[0];
      const a = base({ vista, lado: vista === 'perfil' ? 'D' : undefined, pontos: { [id]: [P(100, 100)] } });
      expect(calcularResultados(a)).toEqual([]);
      const itens = itensDaAnalise(a, ESTILO_PADRAO);
      expect(de(itens, 'ponto')).toHaveLength(1);
    }
  });

  it('completas, todas desenham com rótulo e sem NaN, e o rótulo é o valor sem sinal (a palavra do quadril e do tornozelo só vem com desvio)', () => {
    const exemplos: Record<string, Ponto[]> = {
      cotovelos: [P(200, 500), P(800, 520)], 'braco-d': [P(300, 300), P(260, 700)], 'braco-e': [P(700, 300), P(740, 700)],
      'cotovelo-perfil': [P(500, 300), P(500, 700), P(620, 620)], 'carregamento-d': [P(300, 300), P(290, 700), P(270, 1100)], 'carregamento-e': [P(700, 300), P(710, 700), P(730, 1100)],
      'punho-d': [P(290, 700), P(270, 1100), P(262, 1200)], 'punho-e': [P(710, 700), P(730, 1100), P(738, 1200)], escapulas: [P(300, 600), P(700, 640)],
      quadris: [P(350, 1000), P(650, 1020)], 'linha-joelhos': [P(350, 1300), P(650, 1290)], 'linha-tornozelos': [P(350, 1450), P(650, 1450)],
      'perna-vertical': [P(500, 1300), P(520, 1450)], cifose: [P(500, 300), P(520, 420), P(560, 600), P(520, 700)], lordose: [P(500, 800), P(480, 900), P(470, 1000), P(500, 1100)],
      'quadril-perfil': [P(500, 300), P(500, 800), P(500, 1300)], 'tornozelo-perfil': [P(500, 1100), P(500, 1300), P(450, 1400), P(550, 1400)],
    };
    for (const id of novas) {
      const vista = med(id).vistas[0];
      const a = base({ vista, lado: vista === 'perfil' ? 'E' : undefined, pontos: { [id]: exemplos[id] }, opcoes: opcoesPadraoDoLado(vista === 'perfil' ? 'E' : undefined) });
      const r = calcularResultados(a);
      expect(r.length, id).toBeGreaterThanOrEqual(1);
      const itens = itensDaAnalise(a, ESTILO_PADRAO);
      expect(JSON.stringify(itens), id).not.toMatch(/NaN|null/);
      expect(de(itens, 'rotulo')[0].texto, id).toMatch(/^\d+,\d°$/);
    }
  });
});

describe('ombros e pelve pela margem superior: pontos, definição, desnível em cm e rótulo na foto', () => {
  it('os pontos dos ombros pedem a margem superior de cada ombro, direito e esquerdo do paciente', () => {
    expect(med('ombros').pontos).toEqual(['Margem superior do ombro direito do paciente', 'Margem superior do ombro esquerdo do paciente']);
    expect(med('ombros').definicao).toMatch(/margem superior dos dois ombros/);
    expect(med('ombros').definicao).toMatch(/arraste cada ponto até a margem do ombro e confira com a lupa/);
  });

  it('a sugestão do modelo para os ombros continua sendo o centro da articulação, e a origem manda arrastar até a margem', () => {
    const s = sugerirPontos(pontosDoModelo({ [I.ombroD]: [0.4, 0.3], [I.ombroE]: [0.6, 0.3] }), 'frente', 1000, 1500);
    expect(s.sugeridos.ombros).toEqual([P(400, 450), P(600, 450)]);
    expect(med('ombros').origemSugestao).toMatch(/arraste cada ponto até a margem superior do ombro/);
  });

  it('a pelve pede o ponto mais alto da crista ilíaca de cada lado, marcado pelo profissional, e não mistura crista com espinha', () => {
    expect(med('pelve').pontos).toEqual(['Crista ilíaca direita do paciente (ponto mais alto)', 'Crista ilíaca esquerda do paciente (ponto mais alto)']);
    expect(med('pelve').provisoria).toBe(true);
    expect(med('pelve').semAuto).toBeUndefined();
    expect(med('pelve').definicao).toMatch(/ponto mais alto da crista ilíaca de cada lado/);
    expect(med('pelve').definicao).toMatch(/o mesmo ponto nos dois lados/);
    expect(med('pelve').pontos.join(' ')).not.toMatch(/espinha/i);
  });

  it('a linha dos quadris do modelo continua separada e sem mudar', () => {
    expect(med('quadris').nome).toBe('Linha dos quadris (sugerida pelo modelo)');
    expect(med('quadris').definicao).toMatch(/não é a crista ilíaca nem o trocânter/);
  });

  it('a pelve também devolve o desnível em cm depois do ângulo, com o lado e a ressalva do plano', () => {
    const pontos = { pelve: [P(100, 800), P(300, 780)] };
    const r = calcularResultados(base({ pontos, cmPorPx: 0.5 }));
    expect(r.map((x) => x.id)).toEqual(['pelve', 'pelve-cm']);
    expect(r[0].unidade).toBe('graus');
    expect(r[1]).toMatchObject({ unidade: 'cm', nome: 'Desnível da pelve (cm)', medidaId: 'pelve' });
    expect(r[1].valor).toBeCloseTo(10, 6);
    expect(r[1].texto).toBe('Linha da pelve: diferença de altura de 10,0 cm, lado esquerdo mais alto (estimativa pela escala marcada; vale para pontos à mesma distância da câmera).');
    expect(nomeDoResultado('pelve-cm')).toBe('Desnível da pelve (cm)');
    expect(unidadeDoResultadoId('pelve-cm')).toBe('cm');
  });

  it('sem escala a pelve devolve só o ângulo', () => {
    const r = calcularResultados(base({ pontos: { pelve: [P(100, 800), P(300, 780)] } }));
    expect(r.map((x) => x.id)).toEqual(['pelve']);
  });

  it('o rótulo da foto traz cm e ângulo nos ombros e na pelve com escala, e só o ângulo sem ela', () => {
    const pontos = { ombros: [P(100, 380), P(300, 400)], pelve: [P(100, 800), P(300, 780)] };
    const com = de(itensDaAnalise(base({ pontos, cmPorPx: 0.5 }), ESTILO_PADRAO), 'rotulo').map((r) => r.texto).sort();
    expect(com).toEqual(['10,0 cm · 5,7°', '10,0 cm · 5,7°']);
    const sem = de(itensDaAnalise(base({ pontos }), ESTILO_PADRAO), 'rotulo').map((r) => r.texto);
    expect(sem).toEqual(['5,7°', '5,7°']);
  });

  it('só os desníveis entre dois lados ganham o cm no rótulo: o ângulo da cabeça e das escápulas não', () => {
    const pontos = { cabeca: [P(400, 200), P(600, 220)], escapulas: [P(400, 700), P(600, 720)] };
    const rotulos = de(itensDaAnalise(base({ vista: 'costas', pontos, cmPorPx: 0.5 }), ESTILO_PADRAO), 'rotulo').map((r) => r.texto);
    expect(rotulos).toHaveLength(2);
    for (const t of rotulos) expect(t).toMatch(/^\d+,\d°$/);
  });

  it('ombros com escala e a mesma foto girada pelo nível: o cm e o ângulo saem da foto já nivelada', () => {
    const pontos = { ombros: [P(100, 380), P(300, 400)] };
    const sem = calcularResultados(base({ pontos, cmPorPx: 0.5 }));
    const nivelada = calcularResultados(base({ pontos, cmPorPx: 0.5, giro: 3 }));
    expect(nivelada[0].valor).not.toBeCloseTo(sem[0].valor, 3);
    expect(nivelada[1].valor).not.toBeCloseTo(sem[1].valor, 3);
    const rotulo = de(itensDaAnalise(base({ pontos, cmPorPx: 0.5, giro: 3 }), ESTILO_PADRAO), 'rotulo')[0].texto;
    expect(rotulo).toBe(`${nivelada[1].valor.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} cm · ${nivelada[0].valor.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}°`);
  });
});

describe('cabeça em relação aos ombros: lóbulos × margem superior dos ombros', () => {
  const m = () => med('cabeca-ombros');
  // Pontos na ordem da medida: lóbulo D, lóbulo E, ombro D, ombro E (de frente, o direito do paciente fica à esquerda da imagem).
  const nivelados = [P(400, 200), P(600, 200), P(380, 400), P(620, 400)];
  const calc = (p: Ponto[], vista: Vista = 'frente') => m().calcular(p, ctx({ vista }))!;

  it('a medida pede os lóbulos e a margem superior dos ombros, e liga a reta da cabeça e a dos ombros', () => {
    expect(m().nome).toBe('Cabeça em relação aos ombros');
    expect(m().vistas).toEqual(['frente', 'costas']);
    expect(m().desenho).toBe('eixo-cabeca');
    expect(m().pontos).toEqual(['Lóbulo da orelha direita do paciente', 'Lóbulo da orelha esquerda do paciente', 'Margem superior do ombro direito do paciente', 'Margem superior do ombro esquerdo do paciente']);
    expect(m().segmentos).toEqual([[0, 1], [2, 3]]);
    expect(m().definicao).toMatch(/A linha da cabeça é a vertical da cabeça: passa pelo centro entre os dois lóbulos/);
    expect(m().definicao).toMatch(/no espaço entre a cabeça e cada ombro/);
    expect(m().definicao).toMatch(/Cabeça paralela aos ombros e centrada: 90° e 90°/);
    expect(m().definicao).toMatch(/0° é a cabeça paralela aos ombros, mesmo que os ombros estejam inclinados/);
    expect(m().definicao).not.toMatch(/riângulo/);
  });

  it('a cabeça nivelada sobre ombros nivelados dá 0°, sem lado', () => {
    const r = calc(nivelados);
    expect(r).toEqual({ valor: 0, texto: 'Cabeça paralela aos ombros (0,0°).' });
  });

  it('ombros inclinados e cabeça nivelada: o valor é a inclinação da cabeça em relação aos ombros, para o lado direito do paciente', () => {
    // Ombro direito 20 px mais alto que o esquerdo em 200 px: 5,71°. A cabeça, nivelada, fica inclinada para o lado direito em relação a eles.
    const r = calc([P(400, 200), P(600, 200), P(400, 380), P(600, 400)]);
    expect(r.valor).toBeCloseTo(5.7106, 3);
    expect(r.sentido).toBe(SENTIDO.cabecaParaDireita);
    expect(r.texto).toBe('Cabeça em relação aos ombros: a reta dos lóbulos faz 5,7° com a reta dos ombros, cabeça inclinada para o lado direito do paciente (lóbulo direito mais baixo em relação aos ombros).');
  });

  it('cabeça inclinada para o lado esquerdo sobre ombros nivelados', () => {
    const r = calc([P(400, 190), P(600, 210), P(380, 400), P(620, 400)]);
    expect(r.valor).toBeCloseTo(5.7106, 3);
    expect(r.sentido).toBe(SENTIDO.cabecaParaEsquerda);
    expect(r.texto).toMatch(/cabeça inclinada para o lado esquerdo do paciente \(lóbulo esquerdo mais baixo em relação aos ombros\)/);
  });

  it('cabeça e ombros inclinados do mesmo jeito: 0°, porque o que se mede é a diferença entre as retas, não a inclinação da foto', () => {
    const r = calc([P(400, 180), P(600, 200), P(400, 380), P(600, 400)]);
    expect(r.valor).toBe(0);
    expect(r.sentido).toBeUndefined();
  });

  it('a mesma situação de costas dá o mesmo valor e o mesmo lado do paciente (os pontos do direito ficam à direita da imagem)', () => {
    const frente = calc([P(400, 200), P(600, 200), P(400, 380), P(600, 400)], 'frente');
    const costas = calc([P(600, 200), P(400, 200), P(600, 380), P(400, 400)], 'costas');
    expect(costas.valor).toBeCloseTo(frente.valor, 9);
    expect(costas.sentido).toBe(frente.sentido);
    expect(costas.texto).toBe(frente.texto);
  });

  it('inclinar a foto inteira (giro) não muda o resultado: é a diferença entre duas retas da mesma foto', () => {
    const pontos = [P(400, 190), P(600, 210), P(380, 380), P(620, 400)];
    const girados = pontos.map((q) => girar(q, 7));
    expect(calc(girados).valor).toBeCloseTo(calc(pontos).valor, 6);
    expect(calc(girados).sentido).toBe(calc(pontos).sentido);
  });

  it('o valor é sempre o ângulo agudo entre as retas (até 90°), mesmo com retas quase verticais inclinadas para lados opostos', () => {
    // Retas de direção (20, 200) e (20, -200): 168,6° entre os vetores, 11,4° entre as retas (180° − 2 x 84,29°).
    const r = calc([P(500, 100), P(520, 300), P(500, 500), P(520, 300)]);
    expect(r.valor).toBeCloseTo(11.4212, 3);
    expect(r.valor).toBeLessThanOrEqual(90);
  });

  it('pontos iguais (lóbulos ou ombros no mesmo lugar) não dão resultado, em vez de NaN', () => {
    expect(m().calcular([P(400, 200), P(400, 200), P(380, 400), P(620, 400)], ctx({ vista: 'frente' }))).toBeNull();
    expect(m().calcular([P(400, 200), P(600, 200), P(500, 400), P(500, 400)], ctx({ vista: 'frente' }))).toBeNull();
  });

  const fmt = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const angulos = (pontos: Ponto[], o: Partial<AnaliseFoto> = {}) => {
    const r = calcularResultados(base({ pontos: { 'cabeca-ombros': pontos }, ...o }));
    return { dir: r.find((x) => x.id === 'cabeca-ombros-angulo-dir')?.valor, esq: r.find((x) => x.id === 'cabeca-ombros-angulo-esq')?.valor, todos: r };
  };

  it('sai com o ângulo da cabeça sobre os ombros e os dois ângulos entre a linha da cabeça e os ombros, todos em graus, nessa ordem', () => {
    const a = base({ pontos: { 'cabeca-ombros': [P(400, 200), P(600, 200), P(400, 380), P(600, 400)] } });
    const r = calcularResultados(a);
    expect(r.map((x) => x.id)).toEqual(['cabeca-ombros', 'cabeca-ombros-angulo-dir', 'cabeca-ombros-angulo-esq']);
    expect(r.every((x) => x.unidade === 'graus' && x.medidaId === 'cabeca-ombros')).toBe(true);
    expect(medidasSalvas(r)[0]).toMatchObject({ id: 'cabeca-ombros', sentido: 'cabeça para o lado direito' });
    expect(nomeDoResultado('cabeca-ombros')).toBe('Cabeça em relação aos ombros');
    expect(nomeDoResultado('cabeca-ombros-angulo-dir')).toBe('Cabeça × ombros: ângulo entre a linha da cabeça e os ombros, lado direito do paciente');
    expect(nomeDoResultado('cabeca-ombros-angulo-esq')).toBe('Cabeça × ombros: ângulo entre a linha da cabeça e os ombros, lado esquerdo do paciente');
    expect(unidadeDoResultadoId('cabeca-ombros-angulo-dir')).toBe('graus');
    expect(nomeDoResultado('cabeca-ombros-topo')).toBeNull();
  });

  it('cabeça nivelada sobre ombros nivelados: 90° de cada lado, também com a cabeça deslocada para o lado (a linha da cabeça é perpendicular aos lóbulos)', () => {
    const centrada = angulos([P(450, 200), P(550, 200), P(300, 500), P(700, 500)]);
    expect(centrada.dir).toBeCloseTo(90, 9);
    expect(centrada.esq).toBeCloseTo(90, 9);
    expect(centrada.todos.find((x) => x.id === 'cabeca-ombros-angulo-dir')!.texto).toBe('Cabeça × ombros: 90,0° entre a linha da cabeça e a reta dos ombros, do lado direito do paciente.');
    const deslocada = angulos([P(380, 200), P(480, 200), P(300, 500), P(700, 500)]);
    expect(deslocada.dir).toBeCloseTo(90, 9);
    expect(deslocada.esq).toBeCloseTo(90, 9);
  });

  it('cabeça inclinada sobre ombros nivelados: o lado para onde ela cai fica com o ângulo menor que 90° e o outro com o maior, somando 180°', () => {
    // Lóbulo esquerdo 20 px mais baixo em 200 px: 5,7106° de inclinação, para o lado esquerdo do paciente.
    const { dir, esq } = angulos([P(400, 190), P(600, 210), P(300, 500), P(700, 500)]);
    const inclinacao = Math.atan2(20, 200) * 180 / Math.PI;
    expect(dir).toBeCloseTo(90 + inclinacao, 6);
    expect(esq).toBeCloseTo(90 - inclinacao, 6);
    expect(dir! + esq!).toBeCloseTo(180, 9);
    // Para o lado direito é o contrário.
    const inv = angulos([P(400, 210), P(600, 190), P(300, 500), P(700, 500)]);
    expect(inv.dir).toBeCloseTo(90 - inclinacao, 6);
    expect(inv.esq).toBeCloseTo(90 + inclinacao, 6);
  });

  it('o desvio de 90° dos dois ângulos é sempre o valor da inclinação da cabeça sobre os ombros, também com ombros inclinados e foto girada', () => {
    const casos: Ponto[][] = [
      [P(400, 200), P(600, 200), P(400, 380), P(600, 400)],
      [P(430, 230), P(590, 262), P(330, 520), P(700, 480)],
      [P(440, 330), P(570, 352), P(300, 620), P(720, 590)],
      [P(400, 180), P(600, 200), P(400, 380), P(600, 400)],
    ];
    for (const pontos of casos) {
      for (const giro of [null, 7, -11]) {
        const a = angulos(pontos, { giro });
        const principal = a.todos.find((x) => x.id === 'cabeca-ombros')!.valor;
        expect(Math.abs(a.dir! - 90), `${JSON.stringify(pontos)} giro ${giro}`).toBeCloseTo(principal, 6);
        expect(a.dir! + a.esq!).toBeCloseTo(180, 9);
      }
    }
  });

  it('os ângulos não mudam quando a foto toda é girada (são diferenças entre retas da mesma foto)', () => {
    const pontos = [P(430, 230), P(590, 262), P(330, 520), P(700, 480)];
    const a = angulos(pontos), b = angulos(pontos.map((q) => girar(q, 9)));
    expect(b.dir).toBeCloseTo(a.dir!, 6);
    expect(b.esq).toBeCloseTo(a.esq!, 6);
  });

  it('de costas o direito do paciente fica à direita da imagem e cada lado mantém o seu ângulo', () => {
    const frente = angulos([P(400, 190), P(600, 210), P(300, 500), P(700, 500)]);
    const costas = angulos([P(600, 190), P(400, 210), P(700, 500), P(300, 500)], { vista: 'costas' });
    expect(costas.dir).toBeCloseTo(frente.dir!, 9);
    expect(costas.esq).toBeCloseTo(frente.esq!, 9);
  });

  it('sem o encontro entre as duas linhas (cabeça fora dos ombros, linhas paralelas ou pontos iguais), só sai a inclinação, sem inventar ângulos', () => {
    const fora = angulos([P(900, 200), P(1000, 200), P(300, 500), P(700, 500)]);
    expect(fora.todos.map((x) => x.id)).toEqual(['cabeca-ombros']);
    const paralela = angulos([P(450, 200), P(450, 300), P(300, 500), P(700, 500)]);
    expect(paralela.dir).toBeUndefined();
    // Cabeça abaixo do ponto onde a reta dos ombros, muito inclinada, cruza a linha da cabeça: o encontro ficaria atrás da cabeça.
    expect(encontroCabecaOmbros([P(400, 300), P(600, 300), P(300, 0), P(900, 800)])).toBeNull();
    const ombrosIguais = angulos([P(400, 200), P(600, 200), P(500, 400), P(500, 400)]);
    expect(ombrosIguais.todos).toEqual([]);
  });

  it('a linha da cabeça é a que desce do centro dos lóbulos, perpendicular a eles, e o encontro fica na reta dos ombros', () => {
    const e = encontroCabecaOmbros([P(400, 190), P(600, 210), P(300, 520), P(700, 480)])!;
    expect(e.topo).toEqual(P(500, 200));
    const lobulos = P(200, 20), eixo = P(e.encontro.x - e.topo.x, e.encontro.y - e.topo.y);
    expect(lobulos.x * eixo.x + lobulos.y * eixo.y).toBeCloseTo(0, 6);
    expect(eixo.y).toBeGreaterThan(0);
    // O encontro está na reta dos ombros: (300, 520) -> (700, 480).
    expect((e.encontro.x - 300) * (480 - 520) - (e.encontro.y - 520) * (700 - 300)).toBeCloseTo(0, 6);
    expect(e.encontro.x).toBeGreaterThan(300);
    expect(e.encontro.x).toBeLessThan(700);
  });

  const pontosDoDesenho = [P(430, 230), P(590, 262), P(330, 520), P(700, 480)];

  it('o desenho: a reta dos ombros e a linha da cabeça cheias, a reta dos lóbulos tracejada, um arco e um número para cada lado do encontro', () => {
    const a = base({ pontos: { 'cabeca-ombros': pontosDoDesenho } });
    const itens = itensDaAnalise(a, ESTILO_PADRAO);
    const retas = de(itens, 'reta');
    const cheias = retas.filter((r) => !r.tracejado), tracejadas = retas.filter((r) => r.tracejado);
    const e = encontroCabecaOmbros(pontosDoDesenho)!;
    const liga = (r: { a: Ponto; b: Ponto }, x: Ponto, y: Ponto) => (r.a.x === x.x && r.a.y === x.y && r.b.x === y.x && r.b.y === y.y) || (r.a.x === y.x && r.a.y === y.y && r.b.x === x.x && r.b.y === x.y);
    expect(cheias).toHaveLength(2);
    expect(tracejadas).toHaveLength(1);
    expect(cheias.some((r) => liga(r, P(330, 520), P(700, 480)))).toBe(true);
    expect(cheias.some((r) => liga(r, e.topo, e.encontro))).toBe(true);
    expect(liga(tracejadas[0], P(430, 230), P(590, 262))).toBe(true);
    expect(de(itens, 'ponto')).toHaveLength(5);
    expect(de(itens, 'arco')).toHaveLength(2);
    const r = calcularResultados(a);
    const esperado = ['cabeca-ombros-angulo-dir', 'cabeca-ombros-angulo-esq'].map((id) => `${fmt(r.find((x) => x.id === id)!.valor)}°`).sort();
    expect(de(itens, 'rotulo').map((x) => x.texto).sort()).toEqual(esperado);
  });

  it('o número de cada lado fica no espaço entre a linha da cabeça e o seu ombro, para fora, junto do encontro e sem cobrir o outro', () => {
    for (const pontos of [[P(450, 200), P(550, 200), P(300, 500), P(700, 500)], pontosDoDesenho, [P(440, 330), P(570, 352), P(300, 620), P(720, 590)]]) {
      const a = base({ pontos: { 'cabeca-ombros': pontos } });
      const rotulos = de(itensDaAnalise(a, ESTILO_PADRAO), 'rotulo');
      expect(rotulos).toHaveLength(2);
      const e = encontroCabecaOmbros(pontos)!;
      const r = calcularResultados(a);
      const valor = (id: string) => `${fmt(r.find((y) => y.id === id)!.valor)}°`;
      // O ombro direito do paciente está à esquerda da imagem: o número dele fica do lado esquerdo do encontro, e o do esquerdo, do lado direito.
      const [dir, esq] = [...rotulos].sort((x, y) => x.x - y.x);
      expect(dir.texto).toBe(valor('cabeca-ombros-angulo-dir'));
      expect(esq.texto).toBe(valor('cabeca-ombros-angulo-esq'));
      expect(dir.x, JSON.stringify(pontos)).toBeLessThan(e.encontro.x);
      expect(esq.x, JSON.stringify(pontos)).toBeGreaterThan(e.encontro.x);
      // Acima da reta dos ombros (para o lado da cabeça).
      const acima = (q: { x: number; y: number }) => (q.y - (pontos[2].y + ((q.x - pontos[2].x) * (pontos[3].y - pontos[2].y)) / (pontos[3].x - pontos[2].x)));
      expect(acima(dir)).toBeLessThan(0);
      expect(acima(esq)).toBeLessThan(0);
      // Junto do encontro: a menos de 2,5 alturas de rótulo e meia largura.
      for (const x of [dir, esq]) expect(Math.hypot(x.x - e.encontro.x, x.y - e.encontro.y)).toBeLessThan(x.largura / 2 + x.altura * 2.5);
      const cobre = Math.abs(dir.x - esq.x) < (dir.largura + esq.largura) / 2 && Math.abs(dir.y - esq.y) < (dir.altura + esq.altura) / 2;
      expect(cobre).toBe(false);
    }
  });

  it('cabeça paralela aos ombros e inclinação grande desenham sem NaN, com o rótulo em graus', () => {
    for (const pontos of [nivelados, [P(400, 200), P(600, 300), P(380, 400), P(620, 400)], [P(400, 200), P(600, 200), P(500, 400), P(500, 410)]]) {
      const itens = itensDaAnalise(base({ pontos: { 'cabeca-ombros': pontos } }), ESTILO_PADRAO);
      expect(JSON.stringify(itens)).not.toMatch(/NaN|null/);
      for (const r of de(itens, 'rotulo')) expect(r.texto).toMatch(/^\d+,\d°$/);
    }
    expect(de(itensDaAnalise(base({ pontos: { 'cabeca-ombros': nivelados } }), ESTILO_PADRAO), 'rotulo')).toHaveLength(2);
  });

  it('sem resultado (ombros no mesmo ponto), desenha sem rótulos e sem NaN em vez de inventar ângulos', () => {
    const itens = itensDaAnalise(base({ pontos: { 'cabeca-ombros': [P(400, 200), P(600, 200), P(500, 400), P(500, 400)] } }), ESTILO_PADRAO);
    expect(de(itens, 'rotulo')).toHaveLength(0);
    expect(de(itens, 'arco')).toHaveLength(0);
    expect(JSON.stringify(itens)).not.toMatch(/NaN/);
  });

  it('com o rótulo desligado no estilo, sai sem os números e com os arcos', () => {
    const itens = itensDaAnalise(base({ pontos: { 'cabeca-ombros': pontosDoDesenho } }), { ...ESTILO_PADRAO, mostrarRotulo: false });
    expect(de(itens, 'rotulo')).toHaveLength(0);
    expect(de(itens, 'arco')).toHaveLength(2);
  });

  it('marcada pela metade, mostra só as retas e os pontos já feitos', () => {
    for (const n of [1, 2, 3]) {
      const a = base({ pontos: { 'cabeca-ombros': [P(400, 200), P(600, 200), P(380, 400)].slice(0, n) } });
      expect(calcularResultados(a)).toEqual([]);
      const itens = itensDaAnalise(a, ESTILO_PADRAO);
      expect(de(itens, 'ponto')).toHaveLength(n);
      expect(de(itens, 'rotulo')).toHaveLength(0);
      expect(JSON.stringify(itens)).not.toMatch(/NaN/);
    }
  });

  it('os pontos do modelo para ela são os mesmos da cabeça e dos ombros, para andarem juntos quando um é arrastado', () => {
    const s = sugerirPontos(corpo('frente'), 'frente', W, H);
    expect(s.sugeridos['cabeca-ombros']).toEqual([...s.sugeridos.cabeca, ...s.sugeridos.ombros]);
    const costas = sugerirPontos(corpo('costas'), 'costas', W, H);
    expect(costas.sugeridos['cabeca-ombros']).toEqual([...costas.sugeridos.cabeca, ...costas.sugeridos.ombros]);
  });

  it('sem os ombros, o modelo não sugere a medida e diz por quê; sem as orelhas nem os olhos, também', () => {
    const semOmbro = sugerirPontos(corpo('frente', ['ombroD']), 'frente', W, H);
    expect(semOmbro.sugeridos['cabeca-ombros']).toBeUndefined();
    expect(semOmbro.descartados.find((d) => d.medidaId === 'cabeca-ombros')?.motivo).toBe('não achei o ombro direito');
    expect(semOmbro.sugeridos.cabeca).toBeDefined();
  });

  it('a cabeça sozinha também pede o lóbulo e diz que o modelo marca a orelha', () => {
    expect(med('cabeca').pontos).toEqual(['Lóbulo da orelha direita do paciente', 'Lóbulo da orelha esquerda do paciente']);
    expect(med('cabeca').origemSugestao).toMatch(/arraste cada ponto até o lóbulo da orelha/);
  });

  it('na comparação, os ângulos da cabeça sobre os ombros entram logo depois da própria medida, e não junto da inclinação da cabeça', () => {
    const salvar = (id: string) => ({ id, graus: 1, texto: '' });
    const linhas = parearMedidas([], ['tronco', 'cabeca-ombros', 'cabeca-ombros-angulo-dir', 'cabeca-ombros-angulo-esq', 'cabeca'].map(salvar));
    expect(linhas.map((l) => l.id)).toEqual(['cabeca', 'cabeca-ombros', 'cabeca-ombros-angulo-dir', 'cabeca-ombros-angulo-esq', 'tronco']);
  });

  it('a comparação entre avaliações não subtrai valores de lados opostos da cabeça sobre os ombros', () => {
    const salvar = (graus: number, sentido: string) => ({ id: 'cabeca-ombros', graus, sentido, texto: '' });
    const [linha] = parearMedidas([salvar(4, 'cabeça para o lado direito')], [salvar(3, 'cabeça para o lado esquerdo')]);
    expect(linha.diferenca).toBeNull();
    expect(linha.motivo).toBe('lado-trocado');
    const [mesmo] = parearMedidas([salvar(4, 'cabeça para o lado direito')], [salvar(3, 'cabeça para o lado direito')]);
    expect(mesmo.diferenca).toBe(-1);
  });
});

describe('anteriorização da cabeça (perfil): orelha × ombro contra a vertical', () => {
  const m = () => med('cabeca-anterior');
  const fmt = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  // Pontos na ordem da medida: orelha, ombro. Perfil D: o paciente olha para a direita da imagem; perfil E, para a esquerda.
  const calc = (p: Ponto[], lado?: 'D' | 'E') => m().calcular(p, ctx({ vista: 'perfil', ...(lado ? { lado } : {}) }))!;

  it('a medida existe só no perfil, é sugerida pelo modelo (orelha e ombro do lado da foto) e pede para arrastar até o tragus e o acrômio', () => {
    expect(m().vistas).toEqual(['perfil']);
    expect(m().desenho).toBe('vertical');
    expect(m().pontos).toEqual(['Tragus (orelha)', 'Ombro (acrômio)']);
    expect(m().semAuto).toBeUndefined();
    expect(m().origemSugestao).toMatch(/arraste até o tragus e o acrômio/);
    expect(m().definicao).toMatch(/0° é a orelha bem em cima do ombro/);
    const lm = pontosDoModelo({ [I.orelhaD]: [0.5, 0.0625], [I.ombroD]: [0.4375, 0.25] });
    expect(m().sugerir!(lm, { w: W, h: H, vista: 'perfil', lado: 'D' })).toEqual({ pontos: [P(512, 128), P(448, 512)] });
  });

  it('orelha bem em cima do ombro: 0°, sem lado', () => {
    const r = calc([P(500, 200), P(500, 500)], 'D');
    expect(r.valor).toBe(0);
    expect(r.sentido).toBeUndefined();
    expect(r.texto).toBe('Cabeça: a reta ombro–orelha faz 0,0° com a vertical.');
  });

  it('olhando para a direita: orelha à direita do ombro é cabeça à frente; à esquerda, atrás', () => {
    const frente = calc([P(600, 200), P(500, 500)], 'D');
    expect(frente.valor).toBeCloseTo(Math.atan2(100, 300) * 180 / Math.PI, 9);
    expect(frente.sentido).toBe(SENTIDO.cabecaAFrente);
    expect(frente.texto).toBe(`Cabeça: a reta ombro–orelha faz ${fmt(frente.valor)}° com a vertical, orelha à frente do ombro.`);
    const atras = calc([P(400, 200), P(500, 500)], 'D');
    expect(atras.sentido).toBe(SENTIDO.cabecaAtras);
    expect(atras.texto).toMatch(/orelha atrás do ombro\.$/);
  });

  it('olhando para a esquerda os lados se invertem, e o lado do perfil basta quando não há "olha para"', () => {
    expect(calc([P(400, 200), P(500, 500)], 'E').sentido).toBe(SENTIDO.cabecaAFrente);
    expect(calc([P(600, 200), P(500, 500)], 'E').sentido).toBe(SENTIDO.cabecaAtras);
    // O "olha para" do contexto manda sobre o lado.
    const r = m().calcular([P(600, 200), P(500, 500)], ctx({ vista: 'perfil', lado: 'D', olhaPara: 'esquerda' }))!;
    expect(r.sentido).toBe(SENTIDO.cabecaAtras);
  });

  it('sem lado nem "olha para" mede e não diz o lado; o valor é o mesmo de qualquer jeito', () => {
    const r = calc([P(600, 200), P(500, 500)]);
    expect(r.sentido).toBeUndefined();
    expect(r.texto).toBe(`Cabeça: a reta ombro–orelha faz ${fmt(r.valor)}° com a vertical.`);
    expect(r.valor).toBeCloseTo(calc([P(600, 200), P(500, 500)], 'D').valor, 9);
  });

  it('pontos iguais não dão resultado, em vez de NaN', () => {
    expect(m().calcular([P(500, 500), P(500, 500)], ctx({ vista: 'perfil', lado: 'D' }))).toBeNull();
  });

  it('o valor é o desvio da vertical em até 90°, também com a orelha mais baixa que o ombro', () => {
    expect(calc([P(600, 700), P(500, 500)], 'D').valor).toBeCloseTo(Math.atan2(100, 200) * 180 / Math.PI, 9);
    expect(calc([P(900, 500), P(500, 500)], 'D').valor).toBeCloseTo(90, 9);
  });

  const analisar = (pontos: Ponto[], o: Partial<AnaliseFoto> = {}) => base({ vista: 'perfil', lado: 'D', pontos: { 'cabeca-anterior': pontos }, ...o });

  it('com a escala marcada sai também a distância horizontal em cm; sem escala, só os graus', () => {
    const sem = calcularResultados(analisar([P(600, 200), P(500, 500)]));
    expect(sem.map((x) => x.id)).toEqual(['cabeca-anterior']);
    const com = calcularResultados(analisar([P(600, 200), P(500, 500)], { cmPorPx: 0.1 }));
    expect(com.map((x) => x.id)).toEqual(['cabeca-anterior', 'cabeca-anterior-cm']);
    const cm = com[1];
    expect(cm.unidade).toBe('cm');
    expect(cm.valor).toBeCloseTo(10, 9);
    expect(cm.texto).toBe('Distância horizontal entre a orelha e o ombro: 10,0 cm (estimativa pela escala marcada; vale para pontos à mesma distância da câmera).');
    expect(unidadeDoResultadoId('cabeca-anterior-cm')).toBe('cm');
    expect(nomeDoResultado('cabeca-anterior-cm')).toBe('Orelha à frente ou atrás do ombro (cm)');
    expect(medidasSalvas(com)[1]).toMatchObject({ id: 'cabeca-anterior-cm', graus: 10, unidade: 'cm' });
  });

  it('o ângulo não depende da inclinação da foto (giro corrige os pontos)', () => {
    const pontos = [P(600, 200), P(500, 500)];
    const certo = calcularResultados(analisar(pontos))[0].valor;
    const girados = pontos.map((q) => girar(q, 8));
    expect(calcularResultados(analisar(girados, { giro: 8 }))[0].valor).toBeCloseTo(certo, 6);
  });

  it('o desenho: a reta ombro–orelha, a vertical tracejada do ponto de cima, um arco e o número (com os cm antes, se houver escala)', () => {
    const itens = itensDaAnalise(analisar([P(600, 200), P(500, 500)]), ESTILO_PADRAO);
    expect(de(itens, 'reta').filter((r) => !r.tracejado)).toHaveLength(1);
    expect(de(itens, 'reta').filter((r) => r.tracejado)).toHaveLength(1);
    expect(de(itens, 'arco')).toHaveLength(1);
    expect(de(itens, 'ponto')).toHaveLength(2);
    const graus = calcularResultados(analisar([P(600, 200), P(500, 500)]))[0].valor;
    expect(de(itens, 'rotulo').map((r) => r.texto)).toEqual([`${fmt(graus)}°`]);
    const comEscala = itensDaAnalise(analisar([P(600, 200), P(500, 500)], { cmPorPx: 0.1 }), ESTILO_PADRAO);
    expect(de(comEscala, 'rotulo').map((r) => r.texto)).toEqual([`10,0 cm · ${fmt(graus)}°`]);
  });

  it('pede "estimativa: confirme", tanto o ângulo quanto os centímetros', () => {
    expect(ehMedidaParaConfirmar('cabeca-anterior')).toBe(true);
    expect(ehMedidaParaConfirmar('cabeca-anterior-cm')).toBe(true);
  });

  it('o lado trocado entre duas avaliações não é subtraído, e os cm vêm logo depois da própria medida', () => {
    const salvar = (sentido: string) => ({ id: 'cabeca-anterior', graus: 5, sentido, texto: '' });
    const [linha] = parearMedidas([salvar('cabeça à frente do ombro')], [salvar('cabeça atrás do ombro')]);
    expect(linha.diferenca).toBeNull();
    expect(linha.motivo).toBe('lado-trocado');
    const ordem = parearMedidas([], ['tronco-perfil', 'cabeca-anterior', 'cabeca-anterior-cm', 'cva'].map((id) => ({ id, graus: 1, texto: '' })));
    expect(ordem.map((l) => l.id)).toEqual(['cabeca-anterior', 'cabeca-anterior-cm', 'cva', 'tronco-perfil']);
  });
});

describe('curvas da coluna (perfil): cifose e lordose em cinco pontos', () => {
  const m = () => med('curvas-coluna');
  const fmt = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const graus = (rad: number) => rad * 180 / Math.PI;
  // C7, ápice da cifose, T12/L1, ápice da lordose, S1. Perfil D: o paciente olha para a direita, então as costas ficam à esquerda da imagem.
  const certos = [P(500, 200), P(460, 400), P(500, 600), P(540, 750), P(500, 900)];
  const KIFOSE = graus(2 * Math.atan(40 / 200)), LORDOSE = graus(2 * Math.atan(40 / 150));
  const analisar = (pontos: Ponto[], o: Partial<AnaliseFoto> = {}) => base({ vista: 'perfil', lado: 'D', pontos: { 'curvas-coluna': pontos }, ...o });
  const resultado = (a: AnaliseFoto, id: string) => calcularResultados(a).find((x) => x.id === id)!;

  it('a medida pede cinco pontos, o Automático os parte do contorno das costas (o modelo não marca a coluna) e diz que é estimativa de superfície, não Cobb', () => {
    expect(m().vistas).toEqual(['perfil']);
    expect(m().desenho).toBe('curvas-coluna');
    expect(m().pontos).toHaveLength(5);
    expect(m().segmentos).toEqual([[0, 1], [1, 2], [2, 3], [3, 4]]);
    expect(m().semAuto).toBeUndefined();
    expect(m().sugerir).toBeTypeOf('function');
    expect(m().origemSugestao).toMatch(/contorno das costas na foto \(estimativa de superfície\)/);
    expect(m().nome).toMatch(/estimativa de superfície, não é Cobb/);
    expect(m().definicao).toMatch(/Estimativa de superfície, não é Cobb/);
    expect(m().definicao).toMatch(/0° é a coluna reta/);
    expect(m().definicao).toMatch(/No Automático, o app marca os cinco pontos pelo contorno das costas na foto/);
    expect(m().definicao).toMatch(/é só um ponto de partida, arraste cada ponto até o lugar certo/);
  });

  it('cifose no primeiro ápice e lordose no segundo: quanto a curva dobra em cada um', () => {
    const r = calcularResultados(analisar(certos));
    expect(r.map((x) => x.id)).toEqual(['curvas-coluna', 'curvas-coluna-lordose']);
    expect(r[0].valor).toBeCloseTo(KIFOSE, 9);
    expect(r[1].valor).toBeCloseTo(LORDOSE, 9);
    expect(r.every((x) => x.unidade === 'graus' && x.medidaId === 'curvas-coluna')).toBe(true);
    expect(r[0].texto).toBe(`Cifose torácica (estimativa de superfície): ${fmt(KIFOSE)}° de desvio entre as duas retas que passam pelo ápice marcado. Não é o ângulo de Cobb da radiografia.`);
    expect(r[1].texto).toBe(`Lordose lombar (estimativa de superfície): ${fmt(LORDOSE)}° de desvio entre as duas retas que passam pelo ápice marcado. Não é o ângulo de Cobb da radiografia.`);
    expect(nomeDoResultado('curvas-coluna-lordose')).toBe('Lordose lombar (estimativa de superfície, não é Cobb)');
    expect(unidadeDoResultadoId('curvas-coluna-lordose')).toBe('graus');
  });

  it('coluna reta dá 0° nas duas curvas; curva mais funda dá ângulo maior', () => {
    const reta = calcularResultados(analisar([P(500, 200), P(500, 400), P(500, 600), P(500, 750), P(500, 900)]));
    expect(reta[0].valor).toBeCloseTo(0, 9);
    expect(reta[1].valor).toBeCloseTo(0, 9);
    const funda = calcularResultados(analisar([P(500, 200), P(420, 400), P(500, 600), P(580, 750), P(500, 900)]));
    expect(funda[0].valor).toBeGreaterThan(KIFOSE);
    expect(funda[1].valor).toBeGreaterThan(LORDOSE);
  });

  it('as duas curvas não mudam com o espelhamento da foto nem com o giro (são diferenças entre retas da mesma foto)', () => {
    const base0 = calcularResultados(analisar(certos));
    const espelhados = calcularResultados(analisar(certos.map((q) => P(1000 - q.x, q.y)), { lado: 'E' }));
    expect(espelhados[0].valor).toBeCloseTo(base0[0].valor, 9);
    expect(espelhados[1].valor).toBeCloseTo(base0[1].valor, 9);
    const girados = calcularResultados(analisar(certos.map((q) => girar(q, -7)), { giro: 7 }));
    expect(girados[0].valor).toBeCloseTo(base0[0].valor, 6);
  });

  it('o ápice do lado errado da reta avisa para conferir o ponto, só quando se sabe para onde o paciente olha', () => {
    const trocados = [P(500, 200), P(540, 400), P(500, 600), P(460, 750), P(500, 900)];
    const r = calcularResultados(analisar(trocados));
    expect(r[0].texto).toMatch(/O ápice ficou do lado contrário ao da curva esperada: confira se o ponto está sobre o ápice da curva\.$/);
    expect(r[1].texto).toMatch(/O ápice ficou do lado contrário/);
    expect(r[0].valor).toBeCloseTo(KIFOSE, 9);
    expect(calcularResultados(analisar(certos))[0].texto).not.toMatch(/contrário/);
    // Olhando para a esquerda (perfil E), os mesmos pontos "certos" ficam do lado errado e os trocados, do lado certo.
    const esquerda = { lado: 'E' as const, opcoes: opcoesPadraoDoLado('E') };
    expect(calcularResultados(analisar(certos, esquerda))[0].texto).toMatch(/contrário/);
    expect(calcularResultados(analisar(trocados, esquerda))[0].texto).not.toMatch(/contrário/);
    // Com a coluna deitada na foto (reta C7–T12 a 45° ou mais da vertical), não dá para saber de que lado fica a curva: mede e não avisa.
    const deitada = [P(100, 500), P(300, 420), P(500, 500), P(700, 580), P(900, 500)];
    expect(calcularResultados(analisar(deitada))[0].texto).not.toMatch(/contrário/);
  });

  it('pontos repetidos não dão resultado, em vez de NaN', () => {
    expect(calcularResultados(analisar([P(500, 200), P(500, 200), P(500, 600), P(540, 750), P(500, 900)]))).toEqual([]);
  });

  it('o desenho: a linha pelos cinco pontos, um prolongamento tracejado e um arco em cada ápice, e o número de cada curva ao lado do seu ápice', () => {
    const a = analisar(certos);
    const itens = itensDaAnalise(a, ESTILO_PADRAO);
    const retas = de(itens, 'reta');
    expect(retas.filter((r) => !r.tracejado)).toHaveLength(4);
    expect(retas.filter((r) => r.tracejado)).toHaveLength(2);
    expect(de(itens, 'arco')).toHaveLength(2);
    expect(de(itens, 'ponto')).toHaveLength(5);
    const rotulos = de(itens, 'rotulo');
    expect(rotulos.map((r) => r.texto).sort()).toEqual([`${fmt(KIFOSE)}°`, `${fmt(LORDOSE)}°`].sort());
    for (const [texto, apice] of [[`${fmt(KIFOSE)}°`, certos[1]], [`${fmt(LORDOSE)}°`, certos[3]]] as [string, Ponto][]) {
      const r = rotulos.find((x) => x.texto === texto)!;
      const dx = Math.max(Math.abs(apice.x - r.x) - r.largura / 2, 0), dy = Math.max(Math.abs(apice.y - r.y) - r.altura / 2, 0);
      expect(Math.hypot(dx, dy), texto).toBeLessThan(r.altura * 3.5);
      // E nenhuma das quatro retas da coluna passa por dentro do número.
      for (let i = 0; i < 4; i++) {
        for (let t = 0; t <= 1; t += 0.005) {
          const x = certos[i].x + (certos[i + 1].x - certos[i].x) * t, y = certos[i].y + (certos[i + 1].y - certos[i].y) * t;
          expect(Math.abs(x - r.x) < r.largura / 2 && Math.abs(y - r.y) < r.altura / 2, `${texto} sobre a reta ${i}`).toBe(false);
        }
      }
    }
    expect(JSON.stringify(itens)).not.toMatch(/NaN|null/);
  });

  it('marcada pela metade, mostra só a linha e os pontos já feitos, sem rótulo', () => {
    for (const n of [1, 2, 3, 4]) {
      const itens = itensDaAnalise(analisar(certos.slice(0, n)), ESTILO_PADRAO);
      expect(de(itens, 'ponto')).toHaveLength(n);
      expect(de(itens, 'reta')).toHaveLength(Math.max(n - 1, 0));
      expect(de(itens, 'rotulo')).toHaveLength(0);
      expect(de(itens, 'arco')).toHaveLength(0);
    }
  });

  it('com o rótulo desligado no estilo, sai sem os números e com os arcos', () => {
    const itens = itensDaAnalise(analisar(certos), { ...ESTILO_PADRAO, mostrarRotulo: false });
    expect(de(itens, 'rotulo')).toHaveLength(0);
    expect(de(itens, 'arco')).toHaveLength(2);
  });

  it('o laudo por regiões lê a cifose e a lordose destas curvas com o mesmo texto das medidas de quatro pontos', () => {
    expect(catalogoDa('curvas-coluna')).toBe(catalogoDa('cifose'));
    expect(catalogoDa('curvas-coluna-lordose')).toBe(catalogoDa('lordose'));
    expect(catalogoDa('curvas-coluna')?.regiao).toBe('Curva torácica');
    expect(catalogoDa('curvas-coluna-lordose')?.regiao).toBe('Curva lombar');
  });

  it('na comparação, a cabeça vem antes da coluna e a lordose entra logo depois da cifose destas curvas', () => {
    const linhas = parearMedidas([], ['cifose', 'cva', 'curvas-coluna', 'curvas-coluna-lordose'].map((id) => ({ id, graus: 1, texto: '' })));
    expect(linhas.map((l) => l.id)).toEqual(['cva', 'curvas-coluna', 'curvas-coluna-lordose', 'cifose']);
  });
});
