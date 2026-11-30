import { describe, expect, it } from 'vitest';
import { analisarMovimento } from '../lib/angular/movimento/analisarMovimento';
import { legendaDaMedida } from '../lib/angular/movimento/frases';
import { processarSerie } from '../lib/angular/movimento/incerteza';
import { chaveDaSerie, incertezaDoTempoS } from '../lib/angular/movimento/medidasPorRepeticao';
import { pontosDaSerie } from '../lib/angular/movimento/pontosPerdidos';
import {
  formulaDaIncerteza, lidaNoInstanteDeUmEvento, PISO_DO_TEMPO_DA_CORRIDA_MS, protocoloDo, somaErroDoInstanteDoEvento,
} from '../lib/angular/movimento/protocolos';
import { PASSADA_CORRIDA_S } from '../lib/angular/movimento/repeticoes';
import { brutoOscilacaoVertical, brutoPosicaoTornozelo, comprimentoDaPerna } from '../lib/angular/movimento/seriesDerivadas';
import type {
  AnaliseMovimento, DefMedidaRepeticao, ExtracaoMedida, FaseMovimento, GrandezaMedida, PassadasDoProtocolo, PlanoCamera, Protocolo,
} from '../lib/angular/movimento/tipos';
import { termoProibido } from '../lib/angular/movimento/vocabulario';
import { textoSeguroParaPdf } from '../lib/angular/movimento/laudoPdf';
import {
  anguloAducaoQuadril, anguloCoxa, anguloDoPe, anguloJoelho, anguloQuadril, anguloTibia, anguloTornozelo, anguloValgo, angulosPorQuadro, calcularAnguloNoQuadro,
  definicaoPrecisaDeDirecao, inclinacaoTronco, linhaDaPelve, pontosDaDefinicao, type DefinicaoAngulo,
} from '../lib/angular/video/angulos';
import type { EventoPasso } from '../lib/angular/video/eventos';
import { aleatorio } from '../lib/angular/video/figuraSintetica';
import type { Lado, PontoPose, QuadroPose, TrilhaPose } from '../lib/angular/video/tipos';
import { estimarDirecao } from '../lib/angular/video/trilha';
import { gerarCorridaLateral, trilhaAgachamentoFrontal, verdadeCorridaLateral, type ConfigCorridaLateral } from './movimentoMotorSintetico';

/*
 * Fatia 2 da avaliação de corrida: as definições de ângulo novas (pé com o chão, adução do quadril), a extração "excursão desde o início", as
 * séries derivadas (posição do tornozelo, oscilação vertical da pelve, comprimento da perna) e a incerteza do instante do evento (P06).
 * As poses são montadas aqui em pixels, com o valor conhecido, sem detector. Ainda não existe protocolo de corrida (o id novo entra na fatia 3):
 * o protocolo abaixo é montado neste arquivo, com as fases e as medidas da especificação. Nada aqui é dado clínico.
 */

// ---------- poses em pixels ----------

const FPS = 120;
/** Pixels por metro: o corpo ocupa 2,2 m da altura do quadro em 1080p, como nos geradores sintéticos do motor. */
const PPM = 1080 / 2.2;
const RAD = Math.PI / 180;
const COXA_M = 0.45;
/** Largura entre os centros dos dois quadris, em metros (a mesma das figuras frontais do motor). */
const PELVE_M = 0.2;

type Pontos = Record<string, PontoPose>;
const ponto = (x: number, y: number, conf = 0.95): PontoPose => ({ x, y, conf });

const quadroDe = (pontos: Pontos, i = 0): QuadroPose => ({ i, t: i / FPS, pontos });
const trilhaDe = (quadros: Pontos[], fps = FPS): TrilhaPose => ({ fps, largura: 1920, altura: 1080, quadros: quadros.map((p, i) => ({ i, t: i / fps, pontos: p })) });

/** Gira todos os pontos em torno do centro da imagem: a câmera inclinada (positivo = sentido horário na imagem, que tem y para baixo). */
function girar(pontos: Pontos, graus: number): Pontos {
  const c = Math.cos(graus * RAD), s = Math.sin(graus * RAD);
  const saida: Pontos = {};
  for (const [nome, p] of Object.entries(pontos)) {
    const x = p.x - 960, y = p.y - 540;
    saida[nome] = { ...p, x: 960 + x * c - y * s, y: 540 + x * s + y * c };
  }
  return saida;
}

const espelhar = (pontos: Pontos): Pontos => Object.fromEntries(Object.entries(pontos).map(([n, p]) => [n, { ...p, x: 1920 - p.x }]));

interface PoseFrontal {
  vista: 'anterior' | 'posterior';
  /** Inclinação da linha dos quadris (positivo = lado direito da imagem mais baixo). */
  pelve?: number;
  /** Adução da coxa (°) por pé: positivo = joelho em direção ao outro quadril. */
  aducao: Record<Lado, number>;
  /** Valgo do joelho (°) por pé: quanto a perna se afasta da linha da coxa para fora do joelho (positivo = joelho para dentro). Padrão: perna em linha com a coxa. */
  valgo?: Record<Lado, number>;
  /** Giro da câmera (°). */
  giro?: number;
}

/** Corpo visto de frente ou de costas: o lado direito do paciente fica à direita da imagem só na vista posterior. */
function poseFrontal(p: PoseFrontal): Pontos {
  const ladoDireitoNaImagem = p.vista === 'posterior' ? 1 : -1;
  const inc = (p.pelve ?? 0) * RAD;
  const naImagem = { x: Math.cos(inc), y: Math.sin(inc) };
  const baixo = { x: -Math.sin(inc), y: Math.cos(inc) };
  const centro = { x: 960, y: 560 };
  const pontos: Pontos = {};
  for (const lado of ['D', 'E'] as const) {
    const s = lado.toLowerCase();
    const sentido = lado === 'D' ? ladoDireitoNaImagem : -ladoDireitoNaImagem;
    const quadril = { x: centro.x + sentido * (PELVE_M / 2) * PPM * naImagem.x, y: centro.y + sentido * (PELVE_M / 2) * PPM * naImagem.y };
    const paraOOutro = { x: -sentido * naImagem.x, y: -sentido * naImagem.y };
    const a = p.aducao[lado] * RAD;
    const b = (p.aducao[lado] - (p.valgo?.[lado] ?? 0)) * RAD;
    const joelho = {
      x: quadril.x + COXA_M * PPM * (Math.sin(a) * paraOOutro.x + Math.cos(a) * baixo.x),
      y: quadril.y + COXA_M * PPM * (Math.sin(a) * paraOOutro.y + Math.cos(a) * baixo.y),
    };
    pontos[`quadril_${s}`] = ponto(quadril.x, quadril.y);
    pontos[`joelho_${s}`] = ponto(joelho.x, joelho.y);
    pontos[`tornozelo_${s}`] = ponto(
      joelho.x + COXA_M * PPM * (Math.sin(b) * paraOOutro.x + Math.cos(b) * baixo.x),
      joelho.y + COXA_M * PPM * (Math.sin(b) * paraOOutro.y + Math.cos(b) * baixo.y),
    );
    pontos[`ombro_${s}`] = ponto(quadril.x - 0.5 * PPM * baixo.x, quadril.y - 0.5 * PPM * baixo.y);
  }
  return p.giro ? girar(pontos, p.giro) : pontos;
}

const aducaoDe = (pontos: Pontos, lado: Lado): number | null => calcularAnguloNoQuadro(anguloAducaoQuadril(lado), quadroDe(pontos), 1);

interface PernaLateral {
  /** Posição do quadril, em metros desde o centro da imagem (x para a frente do corredor) e a altura do chão. */
  quadrilX?: number;
  /** Quanto o tornozelo fica à frente do quadril (m, negativo = atrás), com a perna esticada em linha reta. */
  aFrente: number;
  /** Comprimento da perna (m). */
  perna?: number;
}

/** Perna esticada de lado, do quadril ao tornozelo em linha reta (joelho no meio), com calcanhar e ponta do pé para a frente do tornozelo. */
function pernaLateral(l: PernaLateral, lado: Lado, y0 = 400): Pontos {
  const s = lado.toLowerCase();
  const perna = (l.perna ?? 0.9) * PPM;
  const x0 = 960 + (l.quadrilX ?? 0) * PPM;
  const alfa = Math.asin((l.aFrente * PPM) / perna);
  const quadril = { x: x0, y: y0 };
  const tornozelo = { x: x0 + perna * Math.sin(alfa), y: y0 + perna * Math.cos(alfa) };
  return {
    [`quadril_${s}`]: ponto(quadril.x, quadril.y),
    [`joelho_${s}`]: ponto((quadril.x + tornozelo.x) / 2, (quadril.y + tornozelo.y) / 2),
    [`tornozelo_${s}`]: ponto(tornozelo.x, tornozelo.y),
    [`calcanhar_${s}`]: ponto(tornozelo.x - 0.06 * PPM, tornozelo.y + 0.08 * PPM),
    [`pe_${s}`]: ponto(tornozelo.x + 0.17 * PPM, tornozelo.y + 0.08 * PPM),
  };
}

const lateralDosDoisPes = (d: PernaLateral, e: PernaLateral = d): Pontos => ({ ...pernaLateral(d, 'D'), ...pernaLateral(e, 'E') });

function gaussiano(semente: number): () => number {
  const rnd = aleatorio(semente);
  return () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.732;
}

// ---------- o protocolo de corrida montado no teste ----------

const FASES: FaseMovimento[] = [
  { id: 'passada', nome: 'Passada', descricao: 'Do contato inicial de um pé ao contato seguinte do mesmo pé.', de: 'inicio', ate: 'fim' },
  { id: 'contato', nome: 'Contato inicial', descricao: 'Instante do contato inicial do pé.', de: 'inicio', ate: 'inicio' },
  { id: 'apoio', nome: 'Apoio', descricao: 'Do contato inicial à saída do pé.', de: 'inicio', ate: 'fundo' },
  { id: 'balanco', nome: 'Balanço e voo', descricao: 'Da saída do pé ao contato seguinte do mesmo pé.', de: 'fundo', ate: 'fim' },
];

const PASSADAS: PassadasDoProtocolo = {
  eventos: 'corrida_lateral', duracaoMinS: PASSADA_CORRIDA_S.min, duracaoMaxS: PASSADA_CORRIDA_S.max,
  quadrosDeIncertezaDoTempo: 2, pisoDeIncertezaDoTempoMs: PISO_DO_TEMPO_DA_CORRIDA_MS,
};

const medidaDe = (
  id: string, unidade: string, porLado: boolean, fase: string, extracao: ExtracaoMedida, planoCamera: PlanoCamera = 'lateral', grandeza: GrandezaMedida = 'angulo',
): DefMedidaRepeticao => ({ id, nome: id.replace(/_/g, ' '), unidade, porLado, fase, extracao, grandeza, planoCamera, formula: `medida de teste ${id}, lida na fase ${fase}` });

const MEDIDAS_LATERAIS: DefMedidaRepeticao[] = [
  medidaDe('flexao_quadril_contato', '°', true, 'contato', 'valor_no_marco'),
  medidaDe('extensao_quadril_apoio', '°', true, 'apoio', 'minimo'),
  medidaDe('amplitude_quadril', '°', true, 'passada', 'amplitude'),
  medidaDe('flexao_joelho_contato', '°', true, 'contato', 'valor_no_marco'),
  medidaDe('flexao_joelho_pico_apoio', '°', true, 'apoio', 'maximo'),
  medidaDe('excursao_joelho_apoio', '°', true, 'apoio', 'excursao_desde_o_inicio'),
  medidaDe('angulo_tibia_contato', '°', true, 'contato', 'valor_no_marco'),
  medidaDe('dorsiflexao_contato', '°', true, 'contato', 'valor_no_marco'),
  medidaDe('angulo_pe_contato', '°', true, 'contato', 'valor_no_marco'),
  medidaDe('posicao_tornozelo_contato', '% do comprimento da perna', true, 'contato', 'valor_no_marco', 'lateral', 'deslocamento'),
  medidaDe('oscilacao_vertical_pelve', '% do comprimento da perna', false, 'passada', 'amplitude', 'lateral', 'deslocamento'),
  medidaDe('inclinacao_tronco_contato', '°', false, 'contato', 'valor_no_marco'),
  medidaDe('inclinacao_tronco_apoio', '°', false, 'apoio', 'media'),
];

const ambos = <T>(f: (l: Lado) => T): [T, T] => [f('D'), f('E')];

/** A marcha com o gesto, as fases, as passadas, as articulações e as medidas da corrida de lado (cópia: o protocolo real não muda). */
const protocoloLateral = (medidas: DefMedidaRepeticao[] = MEDIDAS_LATERAIS, passadas: Partial<PassadasDoProtocolo> = {}, articulacoes?: DefinicaoAngulo[]): Protocolo => ({
  ...protocoloDo('marcha_lateral'), gesto: 'corrida', fases: FASES, medidas, achados: [], passadas: { ...PASSADAS, ...passadas },
  articulacoes: articulacoes ?? [...ambos(anguloQuadril), ...ambos(anguloJoelho), ...ambos(anguloTornozelo), ...ambos(anguloTibia), ...ambos(anguloDoPe), inclinacaoTronco],
});

/** O mesmo protocolo, mas com os eventos tratados como os da marcha: sem o erro do instante do evento na incerteza. */
const comoMarcha = (p: Protocolo): Protocolo => ({ ...p, passadas: { ...(p.passadas as PassadasDoProtocolo), eventos: 'marcha' } });

const protocoloFrontal = (medidas: DefMedidaRepeticao[]): Protocolo => ({
  ...protocoloLateral(medidas, { eventos: 'corrida_frontal' }, [...ambos(anguloAducaoQuadril), ...ambos(anguloValgo), linhaDaPelve]), planoFilmado: 'frontal',
});

const medidaDoResultado = (a: AnaliseMovimento, id: string) => {
  const m = a.medidas.find((x) => x.def.id === id);
  if (!m) throw new Error(`medida ${id} não encontrada`);
  return m;
};

/** Cada contato abre uma passada do pé; a saída do pé vem `apoio` segundos depois. Os instantes caem em quadros exatos. */
function eventosDoPe(lado: Lado, contatos: number[], fps = FPS, apoio = 0.22): EventoPasso[] {
  return contatos.flatMap((tc) => (['contato', 'saida'] as const).map((tipo) => {
    const t = tipo === 'contato' ? tc : tc + apoio;
    const i = Math.round(t * fps);
    return { id: `${lado}-${tipo}-${i}`, lado, tipo, i, t: i / fps, tFino: t, sugerido: false } satisfies EventoPasso;
  }));
}

/** Contatos de um pé a cada `passada` segundos a partir de `inicio`. */
const contatosDe = (inicio: number, n: number, passada = 0.7): number[] => Array.from({ length: n }, (_, k) => inicio + k * passada);

/**
 * Trilha de lado só com o ângulo do joelho do pé D variando no tempo, exato: quadril e joelho parados e o tornozelo girando em torno do joelho.
 * `joelho(t)` é a flexão em graus (0 a 180, positiva para trás, como numa corrida para a direita da imagem).
 */
function trilhaDoJoelho(joelho: (t: number) => number, duracao: number, fps = FPS): TrilhaPose {
  const n = Math.floor(duracao * fps);
  const quadros = Array.from({ length: n }, (_, i) => {
    const k = joelho(i / fps) * RAD;
    const q = { x: 960, y: 400 };
    const j = { x: q.x, y: q.y + COXA_M * PPM };
    const t = { x: j.x - COXA_M * PPM * Math.sin(k), y: j.y + COXA_M * PPM * Math.cos(k) };
    const base = (s: 'd' | 'e'): Pontos => ({
      [`quadril_${s}`]: ponto(q.x, q.y), [`joelho_${s}`]: ponto(j.x, j.y), [`tornozelo_${s}`]: ponto(t.x, t.y),
      [`calcanhar_${s}`]: ponto(t.x - 0.06 * PPM, t.y + 0.08 * PPM), [`pe_${s}`]: ponto(t.x + 0.17 * PPM, t.y + 0.08 * PPM),
      [`ombro_${s}`]: ponto(q.x, q.y - 0.5 * PPM),
    });
    return { ...base('d'), ...base('e') };
  });
  return trilhaDe(quadros, fps);
}

const ANALISE_SEM_SUAVIZACAO = { suavizacaoS: 0 } as const;

// ---------- anguloDoPe ----------

describe('anguloDoPe: reta calcanhar–ponta do pé com a horizontal, na direção do corredor', () => {
  const pe = (dx: number, dy: number, lado: Lado = 'D'): Pontos => ({
    [`calcanhar_${lado.toLowerCase()}`]: ponto(500, 800), [`pe_${lado.toLowerCase()}`]: ponto(500 + dx, 800 + dy),
  });
  const valor = (pontos: Pontos, direcao: 1 | -1 = 1, lado: Lado = 'D') => calcularAnguloNoQuadro(anguloDoPe(lado), quadroDe(pontos), direcao);

  it('calcanhar em (0, 0) e ponta em (0,2; 0,05 acima): atan(0,05 ÷ 0,2) = 14,04°; a ponta abaixo dá −14,04°', () => {
    expect(valor(pe(200, -50))).toBeCloseTo(14.04, 2);
    expect(valor(pe(200, 50))).toBeCloseTo(-14.04, 2);
    expect(Math.atan(0.05 / 0.2) / RAD).toBeCloseTo(14.04, 2);
  });

  it('corredor virado para a esquerda (imagem espelhada): o mesmo valor, com a direção recebida e com a estimada pelos pés', () => {
    const espelhado = pe(-200, -50);
    expect(valor(espelhado, -1)).toBeCloseTo(14.04, 2);
    expect(valor(pe(-200, 50), -1)).toBeCloseTo(-14.04, 2);
    const trilha = trilhaDe([{ ...espelhado, ...pe(-200, -50, 'E') }]);
    expect(estimarDirecao(trilha)).toBe(-1);
    expect(angulosPorQuadro(trilha, anguloDoPe('D'))[0].graus as number).toBeCloseTo(14.04, 2);
    const direita = trilhaDe([{ ...pe(200, -50), ...pe(200, -50, 'E') }]);
    expect(angulosPorQuadro(direita, anguloDoPe('D'))[0].graus as number).toBeCloseTo(14.04, 2);
  });

  it('com a direção errada o valor muda: a direção entra na conta', () => {
    expect(valor(pe(200, -50), -1) as number).toBeGreaterThan(160);
  });

  it('pé plano dá 0°, ponta sobre o calcanhar dá 90° e ponta para trás passa de 90° (de −180° a 180°)', () => {
    expect(valor(pe(200, 0))).toBeCloseTo(0, 9);
    expect(valor(pe(0, -200))).toBeCloseTo(90, 9);
    expect(valor(pe(-200, -50))).toBeCloseTo(180 - 14.04, 2);
    expect(valor(pe(-200, 50))).toBeCloseTo(-(180 - 14.04), 2);
  });

  it('é invariante à escala da imagem (o ângulo não depende do tamanho do corpo na tela)', () => {
    expect(valor(pe(2000, -500))).toBeCloseTo(valor(pe(20, -5)) as number, 9);
  });

  it('precisa dos dois pontos e de um segmento com comprimento', () => {
    expect(valor({ calcanhar_d: ponto(500, 800) })).toBeNull();
    expect(valor({ pe_d: ponto(500, 800) })).toBeNull();
    expect(valor(pe(0, 0))).toBeNull();
    expect(valor({ calcanhar_d: ponto(500, 800), pe_d: ponto(700, 750, 0.1) })).toBeNull();
    expect(pontosDaDefinicao(anguloDoPe('E'))).toEqual(['calcanhar_e', 'pe_e']);
  });

  it('o valor de cada pé vem dos pontos do próprio pé', () => {
    const pontos: Pontos = { ...pe(200, -50, 'D'), ...pe(200, 50, 'E') };
    expect(valor(pontos, 1, 'D')).toBeCloseTo(14.04, 2);
    expect(valor(pontos, 1, 'E')).toBeCloseTo(-14.04, 2);
    expect(anguloDoPe('D').id).toBe('pe_d');
    expect(anguloDoPe('E').id).toBe('pe_e');
  });

  it('depende da direção do corredor; a adução e a linha da pelve não', () => {
    expect(definicaoPrecisaDeDirecao(anguloDoPe('D'))).toBe(true);
    expect(definicaoPrecisaDeDirecao({ ...anguloDoPe('D'), direcaoFixa: 1 })).toBe(false);
    expect(definicaoPrecisaDeDirecao(anguloAducaoQuadril('D'))).toBe(false);
    expect(definicaoPrecisaDeDirecao(linhaDaPelve)).toBe(false);
    expect(definicaoPrecisaDeDirecao(anguloValgo('D'))).toBe(false);
    expect(definicaoPrecisaDeDirecao(inclinacaoTronco)).toBe(true);
    expect(definicaoPrecisaDeDirecao(anguloTibia('D'))).toBe(true);
  });

  it('o pé sem sinal (valor absoluto) também depende da direção: o mesmo pé dá 14,04° ou 165,96° conforme o lado para onde o corredor vai', () => {
    const semSinal: DefinicaoAngulo = { ...anguloDoPe('D'), assinado: false };
    expect(definicaoPrecisaDeDirecao(semSinal)).toBe(true);
    const q = quadroDe(pe(200, -50));
    expect(calcularAnguloNoQuadro(semSinal, q, 1)).toBeCloseTo(14.04, 2);
    expect(calcularAnguloNoQuadro(semSinal, q, -1)).toBeCloseTo(165.96, 2);
    expect(calcularAnguloNoQuadro(semSinal, quadroDe(pe(200, 50)), 1)).toBeCloseTo(14.04, 2);
  });
});

// ---------- anguloAducaoQuadril ----------

describe('anguloAducaoQuadril: coxa contra a perpendicular à linha dos quadris', () => {
  const vistas = ['anterior', 'posterior'] as const;

  it('pelve nivelada e coxa 10° para dentro dá +10°; 10° para fora dá −10°; coxa vertical dá 0°, em D e E e nas duas vistas', () => {
    for (const vista of vistas) {
      for (const lado of ['D', 'E'] as const) {
        const so = (g: number): Record<Lado, number> => (lado === 'D' ? { D: g, E: 0 } : { D: 0, E: g });
        expect(aducaoDe(poseFrontal({ vista, aducao: so(10) }), lado) as number, `${vista} ${lado} dentro`).toBeCloseTo(10, 6);
        expect(aducaoDe(poseFrontal({ vista, aducao: so(-10) }), lado) as number, `${vista} ${lado} fora`).toBeCloseTo(-10, 6);
        expect(aducaoDe(poseFrontal({ vista, aducao: so(0) }), lado) as number, `${vista} ${lado} vertical`).toBeCloseTo(0, 6);
      }
    }
  });

  it('cada pé lê o seu próprio joelho: com +10° em D e −4° em E, D dá +10° e E dá −4°', () => {
    const pose = poseFrontal({ vista: 'posterior', aducao: { D: 10, E: -4 } });
    expect(aducaoDe(pose, 'D')).toBeCloseTo(10, 6);
    expect(aducaoDe(pose, 'E')).toBeCloseTo(-4, 6);
  });

  it('a imagem inteira girada 8° (câmera inclinada) mantém +10°: a referência é a linha dos quadris, e não a vertical da imagem', () => {
    for (const giro of [8, -8, 20]) {
      for (const vista of vistas) {
        const pose = poseFrontal({ vista, aducao: { D: 10, E: 10 }, giro });
        expect(aducaoDe(pose, 'D') as number, `giro ${giro} ${vista} D`).toBeCloseTo(10, 6);
        expect(aducaoDe(pose, 'E') as number, `giro ${giro} ${vista} E`).toBeCloseTo(10, 6);
      }
    }
  });

  it('com a pelve inclinada o valor segue a pelve, não a imagem: pelve a 5° e câmera a −8° ainda dão +10°', () => {
    const pose = poseFrontal({ vista: 'anterior', pelve: 5, giro: -8, aducao: { D: 10, E: -10 } });
    expect(aducaoDe(pose, 'D')).toBeCloseTo(10, 6);
    expect(aducaoDe(pose, 'E')).toBeCloseTo(-10, 6);
  });

  it('a imagem espelhada não muda o valor (o outro quadril, e não o lado da imagem, dá o sentido)', () => {
    const pose = poseFrontal({ vista: 'posterior', aducao: { D: 10, E: 6 }, giro: 3 });
    const espelho = espelhar(pose);
    expect(aducaoDe(espelho, 'D') as number).toBeCloseTo(aducaoDe(pose, 'D') as number, 6);
    expect(aducaoDe(espelho, 'E') as number).toBeCloseTo(aducaoDe(pose, 'E') as number, 6);
  });

  it('não depende da direção do corredor nem da vista declarada: a mesma série com a direção 1, −1 ou estimada', () => {
    const trilha = trilhaDe([poseFrontal({ vista: 'posterior', aducao: { D: 12, E: 3 }, giro: 5 })]);
    const d1 = angulosPorQuadro(trilha, anguloAducaoQuadril('D'), { direcao: 1 })[0].graus as number;
    const d2 = angulosPorQuadro(trilha, anguloAducaoQuadril('D'), { direcao: -1 })[0].graus as number;
    const d3 = angulosPorQuadro(trilha, anguloAducaoQuadril('D'))[0].graus as number;
    expect(d1).toBeCloseTo(12, 6);
    expect(d2).toBeCloseTo(12, 6);
    expect(d3).toBeCloseTo(12, 6);
  });

  it('segue o ângulo da coxa em toda a volta (45°, 90° com o joelho na altura do quadril, 135° e −90°)', () => {
    for (const g of [45, 90, 135, -90]) {
      expect(aducaoDe(poseFrontal({ vista: 'posterior', aducao: { D: g, E: 0 } }), 'D') as number, `${g}°`).toBeCloseTo(g, 6);
    }
  });

  it('sem os três pontos, com os quadris no mesmo ponto ou um sobre o outro na vertical, ou com o joelho no quadril, não há valor', () => {
    const base = poseFrontal({ vista: 'posterior', aducao: { D: 10, E: 10 } });
    for (const falta of ['quadril_d', 'quadril_e', 'joelho_d']) {
      const sem = { ...base };
      delete sem[falta];
      expect(aducaoDe(sem, 'D'), falta).toBeNull();
    }
    expect(aducaoDe({ ...base, quadril_e: { ...base.quadril_e, conf: 0.1 } }, 'D')).toBeNull();
    expect(aducaoDe({ ...base, quadril_e: { ...base.quadril_d } }, 'D')).toBeNull();
    expect(aducaoDe({ ...base, quadril_e: { ...base.quadril_d, y: base.quadril_d.y + 100 } }, 'D')).toBeNull();
    expect(aducaoDe({ ...base, joelho_d: { ...base.quadril_d } }, 'D')).toBeNull();
    expect(pontosDaDefinicao(anguloAducaoQuadril('D'))).toEqual(['quadril_d', 'joelho_d', 'quadril_e']);
    expect(pontosDaDefinicao(anguloAducaoQuadril('E'))).toEqual(['quadril_e', 'joelho_e', 'quadril_d']);
  });
});

// ---------- séries derivadas ----------

describe('comprimentoDaPerna, posição do tornozelo e oscilação vertical da pelve', () => {
  it('o comprimento da perna é a soma coxa + perna em pixels (0,90 m a 1080p), a mediana do vídeo, de cada perna ou de todas', () => {
    const t = trilhaDe([lateralDosDoisPes({ aFrente: 0.1, perna: 0.9 }, { aFrente: 0.1, perna: 0.8 })]);
    expect(comprimentoDaPerna(t, 'D')).toBeCloseTo(0.9 * PPM, 6);
    expect(comprimentoDaPerna(t, 'E')).toBeCloseTo(0.8 * PPM, 6);
    expect(comprimentoDaPerna(t)).toBeCloseTo(0.85 * PPM, 6);
  });

  it('a mediana não segue um quadro aberrante nem os quadros sem os três pontos', () => {
    const completo = lateralDosDoisPes({ aFrente: 0.1 });
    const aberrante: Pontos = { ...completo, joelho_d: ponto(960 + 600, 100) };
    const semJoelho: Pontos = { ...completo };
    delete semJoelho.joelho_d;
    const t = trilhaDe([completo, aberrante, completo, semJoelho, completo]);
    expect(comprimentoDaPerna(t, 'D')).toBeCloseTo(0.9 * PPM, 6);
    expect(comprimentoDaPerna(trilhaDe([semJoelho]), 'D')).toBeNull();
    expect(comprimentoDaPerna(trilhaDe([]), 'D')).toBeNull();
  });

  describe('o comprimento só vale com os três pontos da perna em pelo menos metade dos quadros', () => {
    const completo = lateralDosDoisPes({ aFrente: 0.1 });
    const semJoelhoD: Pontos = { ...completo };
    delete semJoelhoD.joelho_d;
    const comPernaEm = (comPerna: number, total: number): TrilhaPose => trilhaDe(Array.from({ length: total }, (_, i) => (i < comPerna ? completo : semJoelhoD)));

    it('metade dos quadros basta; menos que a metade deixa a perna sem comprimento', () => {
      expect(comprimentoDaPerna(comPernaEm(2, 4), 'D')).toBeCloseTo(0.9 * PPM, 6);
      expect(comprimentoDaPerna(comPernaEm(3, 5), 'D')).toBeCloseTo(0.9 * PPM, 6);
      expect(comprimentoDaPerna(comPernaEm(1, 4), 'D')).toBeNull();
      expect(comprimentoDaPerna(comPernaEm(2, 5), 'D')).toBeNull();
      expect(comprimentoDaPerna(comPernaEm(0, 4), 'D')).toBeNull();
    });

    it('um quadro só com a perna, e ele fora do comum, não vira a escala: a posição do tornozelo fica sem valor e sem escala', () => {
      const aberrante: Pontos = { ...completo, joelho_d: ponto(960 + 600, 100) };
      const t = trilhaDe([aberrante, ...Array.from({ length: 19 }, () => semJoelhoD)]);
      expect(comprimentoDaPerna(t, 'D')).toBeNull();
      const s = brutoPosicaoTornozelo(t, 'D', 1);
      expect(s.refPx).toBeNull();
      expect(s.bruto.every((v) => v === null)).toBe(true);
      expect(brutoPosicaoTornozelo(t, 'E', 1).refPx).toBeCloseTo(0.9 * PPM, 6);
    });

    it('sem lado, basta uma das pernas ter os três pontos em metade dos quadros, e a perna distante com poucos quadros não muda a escala', () => {
      const comPernas = (curta: boolean): Pontos => ({ ...pernaLateral({ aFrente: 0.1, perna: 0.9 }, 'D'), ...pernaLateral({ aFrente: 0.1, perna: curta ? 0.5 : 0.9 }, 'E') });
      const soD = (pontos: Pontos): Pontos => Object.fromEntries(Object.entries(pontos).filter(([nome]) => !nome.endsWith('_e')));
      const t = trilhaDe([comPernas(true), ...Array.from({ length: 9 }, () => soD(comPernas(false)))]);
      expect(comprimentoDaPerna(t)).toBeCloseTo(0.9 * PPM, 6);
      expect(comprimentoDaPerna(t, 'E')).toBeNull();
      const nenhuma = trilhaDe([...Array.from({ length: 4 }, () => completo), ...Array.from({ length: 6 }, () => soD(semJoelhoD))]);
      expect(comprimentoDaPerna(nenhuma)).toBeNull();
    });

    it('o comprimento de um quadro tem de ser maior que zero: quadros com os três pontos no mesmo lugar não contam, e a mediana nunca é zero', () => {
      const colado: Pontos = { ...completo, quadril_d: ponto(960, 400), joelho_d: ponto(960, 400), tornozelo_d: ponto(960, 400) };
      const mistura = (colados: number, total: number): TrilhaPose => trilhaDe(Array.from({ length: total }, (_, i) => (i < colados ? colado : completo)));
      expect(comprimentoDaPerna(mistura(4, 8), 'D')).toBeCloseTo(0.9 * PPM, 6);
      expect(comprimentoDaPerna(mistura(5, 8), 'D')).toBeNull();
      expect(comprimentoDaPerna(mistura(8, 8), 'D')).toBeNull();
    });
  });

  it('tornozelo 0,10 m à frente do quadril com perna de 0,90 m = 11,1%; atrás = −11,1%; espelhado, o mesmo valor', () => {
    const ate = (aFrente: number, direcao: 1 | -1, imagem: (p: Pontos) => Pontos = (p) => p) => {
      const t = trilhaDe([imagem(lateralDosDoisPes({ aFrente }))]);
      return brutoPosicaoTornozelo(t, 'D', direcao);
    };
    expect(ate(0.1, 1).bruto[0] as number).toBeCloseTo(11.111, 2);
    expect(ate(-0.1, 1).bruto[0] as number).toBeCloseTo(-11.111, 2);
    expect(ate(0.1, -1, espelhar).bruto[0] as number).toBeCloseTo(11.111, 2);
    expect(ate(-0.1, -1, espelhar).bruto[0] as number).toBeCloseTo(-11.111, 2);
    expect(ate(0.1, 1).refPx as number).toBeCloseTo(0.9 * PPM, 6);
    expect(ate(0.1, -1).bruto[0] as number).toBeCloseTo(-11.111, 2);
  });

  it('a perna D e a perna E têm cada uma o seu comprimento e o seu tornozelo', () => {
    const t = trilhaDe([lateralDosDoisPes({ aFrente: 0.1, perna: 0.9 }, { aFrente: 0.16, perna: 0.8 })]);
    expect(brutoPosicaoTornozelo(t, 'D', 1).bruto[0] as number).toBeCloseTo(11.111, 2);
    expect(brutoPosicaoTornozelo(t, 'E', 1).bruto[0] as number).toBeCloseTo(20, 2);
  });

  it('o quadril é o ponto médio dos dois quadris e, sem um deles, o quadril do mesmo lado', () => {
    const d = pernaLateral({ aFrente: 0.1, quadrilX: 0.04 }, 'D'), e = pernaLateral({ aFrente: 0.1, quadrilX: -0.04 }, 'E');
    const completo = trilhaDe([{ ...d, ...e }]);
    // quadril médio em x = 0; o tornozelo D fica 0,04 m mais à frente do que o quadril D
    const tornozeloAFrente = (0.1 + 0.04) / 0.9 * 100;
    expect(brutoPosicaoTornozelo(completo, 'D', 1).bruto[0] as number).toBeCloseTo(tornozeloAFrente, 2);
    const semOutro: Pontos = { ...d, ...e };
    delete semOutro.quadril_e;
    expect(brutoPosicaoTornozelo(trilhaDe([semOutro]), 'D', 1).bruto[0] as number).toBeCloseTo(11.111, 2);
    expect(brutoPosicaoTornozelo(trilhaDe([semOutro]), 'E', 1).bruto[0]).toBeNull();
  });

  it('sem a perna inteira em nenhum quadro ou sem tornozelo no quadro, a série fica sem valor', () => {
    const sem: Pontos = lateralDosDoisPes({ aFrente: 0.1 });
    delete sem.tornozelo_d;
    const t = trilhaDe([lateralDosDoisPes({ aFrente: 0.1 }), sem]);
    expect(brutoPosicaoTornozelo(t, 'D', 1).bruto[1]).toBeNull();
    expect(brutoPosicaoTornozelo(t, 'D', 1).bruto[0]).not.toBeNull();
    const tudoSem = trilhaDe([sem, sem]);
    expect(brutoPosicaoTornozelo(tudoSem, 'D', 1).refPx).toBeNull();
    expect(brutoPosicaoTornozelo(tudoSem, 'D', 1).bruto).toEqual([null, null]);
  });

  it('a oscilação vertical é −y do quadril ÷ comprimento da perna × 100: sobe com a pelve, e o comprimento é o de todas as pernas', () => {
    const base = lateralDosDoisPes({ aFrente: 0.1 });
    const um = trilhaDe([base]);
    const alto = trilhaDe([Object.fromEntries(Object.entries(base).map(([n, p]) => [n, { ...p, y: p.y - 0.045 * PPM }]))]);
    const dif = (brutoOscilacaoVertical(alto).bruto[0] as number) - (brutoOscilacaoVertical(um).bruto[0] as number);
    expect(dif).toBeCloseTo(5, 4);
    expect(brutoOscilacaoVertical(um).bruto[0] as number).toBeCloseTo((-400 / (0.9 * PPM)) * 100, 4);
    expect(brutoOscilacaoVertical(um).refPx as number).toBeCloseTo(0.9 * PPM, 6);
  });

  it('a oscilação usa o ponto médio dos quadris e o comprimento de todas as pernas (0,90 m e 0,80 m: 0,85 m)', () => {
    const d = pernaLateral({ aFrente: 0.1, perna: 0.9 }, 'D', 400), e = pernaLateral({ aFrente: 0.1, perna: 0.8 }, 'E', 420);
    const completo = trilhaDe([{ ...d, ...e }]);
    const L = 0.85 * PPM;
    expect(comprimentoDaPerna(completo)).toBeCloseTo(L, 6);
    expect(brutoOscilacaoVertical(completo).bruto[0] as number).toBeCloseTo((-410 / L) * 100, 4);
    expect(brutoOscilacaoVertical(completo).refPx as number).toBeCloseTo(L, 6);
  });

  describe('o quadril de referência é escolhido uma vez por vídeo, e o aviso diz quando foi a reserva', () => {
    /** Quadris 0,10 m separados na horizontal; o tornozelo D fica 0,30 m à frente do quadril D (0,35 m à frente do ponto médio dos quadris). */
    const D = pernaLateral({ aFrente: 0.3, quadrilX: 0.05 }, 'D', 400), E = pernaLateral({ aFrente: 0.1, quadrilX: -0.05 }, 'E', 420);
    const cheio: Pontos = { ...D, ...E };
    const semQuadril = (pontos: Pontos, lado: Lado): Pontos => ({ ...pontos, [`quadril_${lado.toLowerCase()}`]: { ...pontos[`quadril_${lado.toLowerCase()}`], conf: 0.1 } });
    const L = 0.9 * PPM;
    const noMedio = (0.35 / 0.9) * 100, noMesmoLado = (0.3 / 0.9) * 100;
    /** `quadro(i)` decide como é o quadro i. */
    const trilhaDe_ = (n: number, quadro: (i: number) => Pontos): TrilhaPose => trilhaDe(Array.from({ length: n }, (_, i) => quadro(i)));
    const numeros = (b: (number | null)[]): number[] => b.filter((v): v is number => v !== null);

    it('quadril distante que alterna a confiança a cada 20 quadros: a posição do tornozelo usa o quadril do mesmo lado em todos os quadros, sem degrau, e avisa', () => {
      const t = trilhaDe_(120, (i) => (Math.floor(i / 20) % 2 === 0 ? cheio : semQuadril(cheio, 'E')));
      const s = brutoPosicaoTornozelo(t, 'D', 1);
      expect(numeros(s.bruto)).toHaveLength(120);
      for (const v of s.bruto) expect(v as number).toBeCloseTo(noMesmoLado, 6);
      expect(s.aviso).toContain('A posição do tornozelo usou o quadril do mesmo lado do pé como referência no vídeo inteiro');
      expect(s.aviso).toContain('detecção confiável em 50% dos quadros (o mínimo é 70%)');
      expect(termoProibido(s.aviso as string)).toBeNull();
      expect(textoSeguroParaPdf(s.aviso as string)).not.toContain('?');
    });

    it('com o ponto médio utilizável em pelo menos 70% dos quadros ele é a referência: nos outros quadros a série fica sem valor, e não troca de ponto', () => {
      const t = trilhaDe_(10, (i) => (i < 7 ? cheio : semQuadril(cheio, 'E')));
      const s = brutoPosicaoTornozelo(t, 'D', 1);
      expect(s.bruto.slice(0, 7).every((v) => Math.abs((v as number) - noMedio) < 1e-6)).toBe(true);
      expect(s.bruto.slice(7)).toEqual([null, null, null]);
      expect(s.aviso).toBeUndefined();
    });

    it('com o ponto médio em 6 de 10 quadros (60%) a referência vira o quadril do mesmo lado em todos os quadros, e o aviso diz 60%', () => {
      const t = trilhaDe_(10, (i) => (i < 6 ? cheio : semQuadril(cheio, 'E')));
      const s = brutoPosicaoTornozelo(t, 'D', 1);
      for (const v of s.bruto) expect(v as number).toBeCloseTo(noMesmoLado, 6);
      expect(s.aviso).toContain('em 60% dos quadros');
    });

    for (const [quadros, utilizaveis, pct] of [[19, 13, 68], [43, 30, 69], [13, 8, 61]] as const) {
      it(`com o ponto médio em ${utilizaveis} de ${quadros} quadros (${((100 * utilizaveis) / quadros).toFixed(1).replace('.', ',')}%) o aviso arredonda para baixo e diz ${pct}%, nunca o 70% do mínimo`, () => {
        const t = trilhaDe_(quadros, (i) => (i < utilizaveis ? cheio : semQuadril(cheio, 'E')));
        const avisos = [brutoPosicaoTornozelo(t, 'D', 1).aviso, brutoOscilacaoVertical(t).aviso] as string[];
        for (const aviso of avisos) {
          expect(aviso).toContain(`detecção confiável em ${pct}% dos quadros (o mínimo é 70%)`);
        }
      });
    }

    it('o lado do pé decide a reserva: para o pé E é o quadril E, e o pé E com o tornozelo 0,10 m à frente do quadril E lê 11,1%', () => {
      const t = trilhaDe_(10, (i) => (i < 5 ? cheio : semQuadril(cheio, 'D')));
      const s = brutoPosicaoTornozelo(t, 'E', 1);
      for (const v of s.bruto) expect(v as number).toBeCloseTo((0.1 / 0.9) * 100, 6);
      expect(s.aviso).toBeDefined();
    });

    it('com os dois quadris sempre utilizáveis não há aviso nem na posição do tornozelo nem na oscilação', () => {
      const t = trilhaDe_(10, () => cheio);
      expect(brutoPosicaoTornozelo(t, 'D', 1).aviso).toBeUndefined();
      expect(brutoOscilacaoVertical(t).aviso).toBeUndefined();
    });

    it('oscilação com o quadril distante alternando: usa o quadril que está utilizável em mais quadros (D) em todos os quadros, sem degrau, e avisa', () => {
      const t = trilhaDe_(120, (i) => (Math.floor(i / 20) % 2 === 0 ? cheio : semQuadril(cheio, 'E')));
      const s = brutoOscilacaoVertical(t);
      expect(numeros(s.bruto)).toHaveLength(120);
      for (const v of s.bruto) expect(v as number).toBeCloseTo((-400 / L) * 100, 6);
      expect(s.aviso).toContain('A oscilação vertical da pelve usou o quadril com mais quadros confiáveis como referência no vídeo inteiro');
      expect(s.aviso).toContain('em 50% dos quadros');
    });

    it('oscilação com o ponto médio em 70% dos quadros: usa o ponto médio, sem aviso, e os outros quadros ficam sem valor', () => {
      const t = trilhaDe_(10, (i) => (i < 7 ? cheio : semQuadril(cheio, 'E')));
      const s = brutoOscilacaoVertical(t);
      expect(s.bruto.slice(0, 7).every((v) => Math.abs((v as number) - (-410 / L) * 100) < 1e-6)).toBe(true);
      expect(s.bruto.slice(7)).toEqual([null, null, null]);
      expect(s.aviso).toBeUndefined();
    });

    it('oscilação: a reserva é o quadril com mais quadros utilizáveis (o E, aqui), e num empate o D', () => {
      const maisE = trilhaDe_(10, (i) => (i < 3 ? cheio : i < 6 ? semQuadril(cheio, 'D') : semQuadril(semQuadril(cheio, 'D'), 'E')));
      const sE = brutoOscilacaoVertical(maisE);
      expect(sE.bruto.slice(0, 6).every((v) => Math.abs((v as number) - (-420 / L) * 100) < 1e-6)).toBe(true);
      expect(sE.bruto.slice(6)).toEqual([null, null, null, null]);
      const empate = trilhaDe_(10, (i) => (i < 5 ? semQuadril(cheio, 'E') : semQuadril(cheio, 'D')));
      const sD = brutoOscilacaoVertical(empate);
      expect(sD.bruto.slice(0, 5).every((v) => Math.abs((v as number) - (-400 / L) * 100) < 1e-6)).toBe(true);
      expect(sD.bruto.slice(5)).toEqual([null, null, null, null, null]);
    });

    it('sem nenhum quadril utilizável o quadro fica sem valor (e a escala da perna segue valendo, com a perna em 60% dos quadros)', () => {
      const t = trilhaDe_(10, (i) => (i < 6 ? cheio : semQuadril(semQuadril(cheio, 'D'), 'E')));
      const b = brutoOscilacaoVertical(t).bruto;
      expect(b.slice(6)).toEqual([null, null, null, null]);
      expect(numeros(b.slice(0, 6))).toHaveLength(6);
    });
  });

  describe('sem o comprimento da perna a série não tem valor e o aviso diz por quê', () => {
    const completo = lateralDosDoisPes({ aFrente: 0.1 });
    const semJoelhos: Pontos = { ...completo };
    delete semJoelhos.joelho_d;
    delete semJoelhos.joelho_e;

    it('a posição do tornozelo diz de qual pé e a oscilação fala da pelve; os dois citam os 50% dos quadros', () => {
      const t = trilhaDe([...Array.from({ length: 2 }, () => completo), ...Array.from({ length: 8 }, () => semJoelhos)]);
      const d = brutoPosicaoTornozelo(t, 'D', 1), e = brutoPosicaoTornozelo(t, 'E', 1), o = brutoOscilacaoVertical(t);
      expect(d.bruto.every((v) => v === null)).toBe(true);
      expect(d.aviso).toContain('A posição do tornozelo do pé direito ficou sem valor: os três pontos da perna (quadril, joelho e tornozelo) aparecem em menos de 50% dos quadros');
      expect(e.aviso).toContain('A posição do tornozelo do pé esquerdo ficou sem valor');
      expect(o.aviso).toContain('A oscilação vertical da pelve ficou sem valor: os três pontos da perna');
      expect(o.bruto.every((v) => v === null)).toBe(true);
      for (const aviso of [d.aviso, e.aviso, o.aviso]) {
        expect(termoProibido(aviso as string)).toBeNull();
        expect(textoSeguroParaPdf(aviso as string)).not.toContain('?');
      }
    });

    it('uma trilha sem quadros não tem aviso (a análise já diz que não há o que analisar)', () => {
      expect(brutoPosicaoTornozelo(trilhaDe([]), 'D', 1).aviso).toBeUndefined();
      expect(brutoOscilacaoVertical(trilhaDe([])).aviso).toBeUndefined();
    });
  });
});

describe('as medidas novas no motor, com poses de valor conhecido', () => {
  /** Pelve que sobe e desce como um seno de `amplitude` m, com a perna rígida (quadril, joelho e tornozelo sobem juntos). */
  function trilhaDaPelve(amplitudeM: number, periodoS: number, duracao: number): TrilhaPose {
    const n = Math.floor(duracao * FPS);
    return trilhaDe(Array.from({ length: n }, (_, i) => {
      const dy = -amplitudeM * PPM * Math.sin((2 * Math.PI * i) / FPS / periodoS);
      return Object.fromEntries(Object.entries(lateralDosDoisPes({ aFrente: 0.05 })).map(([nome, p]) => [nome, { ...p, y: p.y + dy }]));
    }));
  }
  const eventosD = (contatos: number[]) => eventosDoPe('D', contatos);

  it('oscilação vertical da pelve: seno de 0,03 m dá amplitude pico a pico ÷ perna × 100 = 6,67% do comprimento da perna', () => {
    const esperado = ((2 * 0.03) / 0.9) * 100;
    const trilha = trilhaDaPelve(0.03, 0.7, 4);
    const eventos = eventosD(contatosDe(0.35, 5));
    const exata = analisarMovimento(protocoloLateral(), trilha, { eventos, ...ANALISE_SEM_SUAVIZACAO });
    const suave = analisarMovimento(protocoloLateral(), trilha, { eventos });
    for (const a of [exata, suave]) {
      const v = medidaDoResultado(a, 'oscilacao_vertical_pelve').valores.unico as (number | null)[];
      expect(v.filter((x) => x !== null).length).toBeGreaterThanOrEqual(3);
      for (const x of v) {
        if (x === null) continue;
        expect(x).toBeGreaterThan(esperado - 0.15);
        expect(x).toBeLessThan(esperado + 0.15);
      }
    }
    expect(medidaDoResultado(exata, 'oscilacao_vertical_pelve').def.unidade).toBe('% do comprimento da perna');
  });

  it('a oscilação dobra com o dobro da amplitude', () => {
    const eventos = eventosD(contatosDe(0.35, 5));
    const a1 = analisarMovimento(protocoloLateral(), trilhaDaPelve(0.03, 0.7, 4), { eventos, ...ANALISE_SEM_SUAVIZACAO });
    const a2 = analisarMovimento(protocoloLateral(), trilhaDaPelve(0.06, 0.7, 4), { eventos, ...ANALISE_SEM_SUAVIZACAO });
    const media = (a: AnaliseMovimento) => a.resumos.oscilacao_vertical_pelve.unico.media as number;
    expect(media(a2) / media(a1)).toBeCloseTo(2, 2);
  });

  it('posição do tornozelo no contato: D com 0,10 m a mais de avanço lê 11,1 pontos percentuais a mais que E (perna de 0,90 m)', () => {
    const c: ConfigCorridaLateral = { avancoDoTornozelo: { D: 0.1, E: 0 } };
    const a = analisarMovimento(protocoloLateral(), gerarCorridaLateral(c), { eventos: verdadeCorridaLateral(c).eventos });
    const D = a.resumos.posicao_tornozelo_contato.D, E = a.resumos.posicao_tornozelo_contato.E;
    expect(D.n).toBeGreaterThan(8);
    expect(E.n).toBeGreaterThan(8);
    // v × tempo de contato ÷ 2 = 3 × 0,22 ÷ 2 = 0,33 m à frente do quadril no contato; D soma 0,10 m
    expect(D.media as number).toBeGreaterThan((0.43 / 0.9) * 100 - 2);
    expect(D.media as number).toBeLessThan((0.43 / 0.9) * 100 + 2);
    expect(E.media as number).toBeGreaterThan((0.33 / 0.9) * 100 - 2);
    expect(E.media as number).toBeLessThan((0.33 / 0.9) * 100 + 2);
    expect((D.media as number) - (E.media as number)).toBeGreaterThan(9.6);
    expect((D.media as number) - (E.media as number)).toBeLessThan(12.6);
  });

  it('o mesmo corredor espelhado (para a esquerda da imagem) lê a mesma posição do tornozelo', () => {
    const c: ConfigCorridaLateral = { avancoDoTornozelo: { D: 0.1, E: 0 }, direcao: -1 };
    const a = analisarMovimento(protocoloLateral(), gerarCorridaLateral(c), { eventos: verdadeCorridaLateral(c).eventos });
    expect(a.direcao).toBe(-1);
    expect(a.resumos.posicao_tornozelo_contato.D.media as number).toBeGreaterThan(45);
    expect(a.resumos.posicao_tornozelo_contato.D.media as number).toBeLessThan(50);
    expect(a.resumos.posicao_tornozelo_contato.E.media as number).toBeGreaterThan(34);
    expect(a.resumos.posicao_tornozelo_contato.E.media as number).toBeLessThan(39);
  });

  it('a tíbia no contato lê o valor da figura em cada pé: atan(avanço ÷ altura) menos metade da flexão do joelho; o pé fica plano no apoio', () => {
    const c: ConfigCorridaLateral = { avancoDoTornozelo: { D: 0.1, E: 0 } };
    const a = analisarMovimento(protocoloLateral(), gerarCorridaLateral(c), { eventos: verdadeCorridaLateral(c).eventos, ...ANALISE_SEM_SUAVIZACAO });
    // perna de dois segmentos de 0,45 m com o joelho a 15° no contato e o tornozelo a 0,33 m (+ avanço) à frente do quadril, no chão
    const tibia = (avanco: number) => {
      const dx = 0.33 + avanco, d = 2 * COXA_M * Math.cos((15 / 2) * RAD);
      return Math.atan(dx / Math.sqrt(d * d - dx * dx)) / RAD - 7.5;
    };
    expect(a.resumos.angulo_tibia_contato.D.n).toBeGreaterThan(8);
    expect(a.resumos.angulo_tibia_contato.D.media as number).toBeCloseTo(tibia(0.1), 0);
    expect(a.resumos.angulo_tibia_contato.E.media as number).toBeCloseTo(tibia(0), 0);
    expect(tibia(0.1)).toBeGreaterThan(tibia(0) + 5);
    expect(a.resumos.flexao_joelho_contato.D.media as number).toBeCloseTo(15, 0);
    expect(a.resumos.flexao_joelho_contato.E.n).toBeGreaterThan(8);
    expect(Math.abs(a.resumos.angulo_pe_contato.D.media as number)).toBeLessThan(0.5);
    expect(Math.abs(a.resumos.angulo_pe_contato.E.media as number)).toBeLessThan(0.5);
    expect(a.resumos.inclinacao_tronco_contato.unico.n).toBeGreaterThan(16);
    expect(a.resumos.inclinacao_tronco_apoio.unico.n).toBeGreaterThan(16);
  });

  it('adução do quadril no apoio (protocolo frontal montado aqui): o máximo do apoio é lido, em D e E, mesmo com a câmera girada 8°', () => {
    const contatosD = contatosDe(0.3, 4), contatosE = contatosDe(0.65, 4);
    const pico: Record<Lado, number> = { D: 12, E: 5 };
    const adu = (t: number, lado: Lado, contatos: number[]): number => {
      const k = contatos.filter((c) => t >= c).pop();
      if (k === undefined || t - k > 0.22) return 0;
      return pico[lado] * Math.sin((Math.PI * (t - k)) / 0.22);
    };
    const trilha = trilhaDe(Array.from({ length: 3 * FPS }, (_, i) => poseFrontal({
      vista: 'posterior', giro: 8, pelve: 2, aducao: { D: adu(i / FPS, 'D', contatosD), E: adu(i / FPS, 'E', contatosE) },
    })));
    const eventos = [...eventosDoPe('D', contatosD), ...eventosDoPe('E', contatosE)].sort((a, b) => a.i - b.i);
    const p = protocoloFrontal([medidaDe('aducao_quadril_apoio', '°', true, 'apoio', 'maximo', 'frontal')]);
    const a = analisarMovimento(p, trilha, { eventos, ...ANALISE_SEM_SUAVIZACAO });
    expect(a.resumos.aducao_quadril_apoio.D.n).toBeGreaterThanOrEqual(2);
    expect(a.resumos.aducao_quadril_apoio.E.n).toBeGreaterThanOrEqual(2);
    expect(a.resumos.aducao_quadril_apoio.D.media as number).toBeGreaterThan(11.9);
    expect(a.resumos.aducao_quadril_apoio.D.media as number).toBeLessThan(12.01);
    expect(a.resumos.aducao_quadril_apoio.E.media as number).toBeGreaterThan(4.9);
    expect(a.resumos.aducao_quadril_apoio.E.media as number).toBeLessThan(5.01);
  });

  it('o valgo e a adução usam cada um a série da própria articulação (`valgo_d`, `aducao_e`)', () => {
    const pose = poseFrontal({ vista: 'anterior', aducao: { D: 7, E: 3 }, valgo: { D: 5, E: -2 } });
    const trilha = trilhaDe(Array.from({ length: 3 * FPS }, () => pose));
    const eventos = [...eventosDoPe('D', contatosDe(0.3, 4)), ...eventosDoPe('E', contatosDe(0.65, 4))].sort((a, b) => a.i - b.i);
    const p = protocoloFrontal([medidaDe('aducao_quadril_apoio', '°', true, 'apoio', 'media', 'frontal'), medidaDe('valgo_joelho_apoio', '°', true, 'apoio', 'maximo', 'frontal')]);
    const a = analisarMovimento(p, trilha, { eventos });
    expect(a.resumos.aducao_quadril_apoio.D.media as number).toBeCloseTo(7, 4);
    expect(a.resumos.aducao_quadril_apoio.E.media as number).toBeCloseTo(3, 4);
    expect(a.resumos.valgo_joelho_apoio.D.n).toBeGreaterThanOrEqual(2);
    expect(a.resumos.valgo_joelho_apoio.D.media as number).toBeCloseTo(5, 4);
    expect(a.resumos.valgo_joelho_apoio.E.media as number).toBeCloseTo(-2, 4);
  });
});

// ---------- excursão desde o início ----------

describe('extração excursao_desde_o_inicio: máximo da janela menos o valor no primeiro marco', () => {
  /** Os ids são os da corrida só para `chaveDaSerie` ligar a medida à série do joelho. */
  const ID: Partial<Record<ExtracaoMedida, string>> = { excursao_desde_o_inicio: 'excursao_joelho_apoio', maximo: 'flexao_joelho_pico_apoio' };
  const protocolo = (extracoes: ExtracaoMedida[] = ['excursao_desde_o_inicio']): Protocolo =>
    protocoloLateral(extracoes.map((x) => medidaDe(ID[x] as string, '°', true, 'apoio', x)), {}, [anguloJoelho('D'), anguloJoelho('E')]);
  const eventos = eventosDoPe('D', contatosDe(0.2, 4));

  /**
   * Joelho 10° no contato, 45° no pico (0,11 s depois) e 20° na saída (0,22 s depois), com curvas quadráticas que se encontram no pico e
   * voltam a 10° até o contato seguinte, sem degrau.
   */
  const joelho10_45_20 = (deslocamento = 0) => (t: number): number => {
    const k = ((t - 0.2) % 0.7 + 0.7) % 0.7;
    if (k <= 0.11) return deslocamento + 45 - 35 * ((0.11 - k) / 0.11) ** 2;
    if (k <= 0.22) return deslocamento + 45 - 25 * ((k - 0.11) / 0.11) ** 2;
    if (k <= 0.5) return deslocamento + 20;
    return deslocamento + 10 + 10 * ((0.7 - k) / 0.2) ** 2;
  };
  const media = (a: AnaliseMovimento, id: string) => a.resumos[id].D.media as number;

  it('a série do joelho 10° → 45° → 20° dá 35° (e não o máximo, 45°, nem o valor da saída)', () => {
    const trilha = trilhaDoJoelho(joelho10_45_20(), 2.7);
    const exata = analisarMovimento(protocolo(), trilha, { eventos, ...ANALISE_SEM_SUAVIZACAO });
    expect(media(exata, 'excursao_joelho_apoio')).toBeCloseTo(35, 1);
    expect(exata.resumos.excursao_joelho_apoio.D.n).toBe(3);
    const suave = analisarMovimento(protocolo(), trilha, { eventos });
    // a suavização padrão (0,12 s) arredonda o pico e a entrada no contato: o valor sai alisado, nunca acima de 35°
    expect(media(suave, 'excursao_joelho_apoio')).toBeGreaterThan(30);
    expect(media(suave, 'excursao_joelho_apoio')).toBeLessThan(35.01);
  });

  it('com a suavização padrão, um pico de 12° num só quadro do valor bruto no contato muda a excursão menos de 3°: o valor lido no início da fase é o suavizado', () => {
    const contatos = new Set(eventos.filter((e) => e.tipo === 'contato').map((e) => e.i));
    const limpa = trilhaDoJoelho(joelho10_45_20(), 2.7);
    const comPico = trilhaDoJoelho((t) => joelho10_45_20()(t) + (contatos.has(Math.round(t * FPS)) ? 12 : 0), 2.7);
    const bruto = (trilha: TrilhaPose) => angulosPorQuadro(trilha, anguloJoelho('D')).map((x) => x.graus as number);
    const iContato = eventos.find((e) => e.tipo === 'contato')?.i as number;
    expect(bruto(comPico)[iContato] - bruto(limpa)[iContato]).toBeCloseTo(12, 6);
    const sem = media(analisarMovimento(protocolo(), limpa, { eventos }), 'excursao_joelho_apoio');
    const com = media(analisarMovimento(protocolo(), comPico, { eventos }), 'excursao_joelho_apoio');
    expect(Math.abs(com - sem)).toBeLessThan(3);
  });

  it('a excursão não muda se a série inteira ganha um valor fixo (a inclinação da câmera, por exemplo); o máximo muda', () => {
    const a = analisarMovimento(protocolo(['excursao_desde_o_inicio', 'maximo']), trilhaDoJoelho(joelho10_45_20(), 2.7), { eventos, ...ANALISE_SEM_SUAVIZACAO });
    const b = analisarMovimento(protocolo(['excursao_desde_o_inicio', 'maximo']), trilhaDoJoelho(joelho10_45_20(7), 2.7), { eventos, ...ANALISE_SEM_SUAVIZACAO });
    expect(media(b, 'excursao_joelho_apoio')).toBeCloseTo(media(a, 'excursao_joelho_apoio'), 6);
    expect(media(b, 'flexao_joelho_pico_apoio') - media(a, 'flexao_joelho_pico_apoio')).toBeCloseTo(7, 6);
  });

  it('numa série que só desce a excursão é 0, nunca negativa (o valor do marco faz parte da janela)', () => {
    const desce = (t: number) => 60 - 40 * t;
    const a = analisarMovimento(protocolo(), trilhaDoJoelho(desce, 2.7), { eventos, ...ANALISE_SEM_SUAVIZACAO });
    expect(a.resumos.excursao_joelho_apoio.D.n).toBe(3);
    expect(a.resumos.excursao_joelho_apoio.D.min as number).toBeCloseTo(0, 6);
    expect(a.resumos.excursao_joelho_apoio.D.max as number).toBeCloseTo(0, 6);
  });

  it('por pé, no gerador: D com contato em 10° e pico de 45° dá 35°; E com 20° e 35° dá 15° (a saída é a 10°, que não entra)', () => {
    const c: ConfigCorridaLateral = { flexaoContato: { D: 10, E: 20 }, flexaoApoio: { D: 45, E: 35 } };
    const a = analisarMovimento(protocoloLateral(), gerarCorridaLateral(c), { eventos: verdadeCorridaLateral(c).eventos, ...ANALISE_SEM_SUAVIZACAO });
    const D = a.resumos.excursao_joelho_apoio.D, E = a.resumos.excursao_joelho_apoio.E;
    expect(D.n).toBeGreaterThan(8);
    expect(E.n).toBeGreaterThan(8);
    // o pico da figura passa de 0,2° do pedido (a interpolação entre os marcos)
    expect(D.media as number).toBeCloseTo(35.2, 0);
    expect(E.media as number).toBeCloseTo(15.8, 0);
    expect(a.resumos.flexao_joelho_contato.D.media as number).toBeCloseTo(10, 0);
    expect(a.resumos.flexao_joelho_contato.E.media as number).toBeCloseTo(20, 0);
  });

  it('com a suavização padrão a diferença entre os pés continua de pé (D bem acima de E), mesmo com o valor alisado', () => {
    const c: ConfigCorridaLateral = { flexaoContato: { D: 10, E: 20 }, flexaoApoio: { D: 45, E: 35 } };
    const a = analisarMovimento(protocoloLateral(), gerarCorridaLateral(c), { eventos: verdadeCorridaLateral(c).eventos });
    expect((a.resumos.excursao_joelho_apoio.D.media as number) - (a.resumos.excursao_joelho_apoio.E.media as number)).toBeGreaterThan(10);
  });

  describe('pontos que o detector perdeu', () => {
    const trilha = () => trilhaDoJoelho(joelho10_45_20(), 2.7);
    const tira = (de: number, ate: number): TrilhaPose => ({
      ...trilha(),
      quadros: trilha().quadros.map((q) => (q.t >= de && q.t < ate ? { ...q, pontos: Object.fromEntries(Object.entries(q.pontos).filter(([n]) => n !== 'tornozelo_d')) } : q)),
    });
    const valoresDe = (a: AnaliseMovimento, id: string) => medidaDoResultado(a, id).valores.D as (number | null)[];

    it('sem pontos em torno do início da fase, só a excursão da passada fica sem valor (o máximo ainda vale) e o ponto a conferir diz onde', () => {
      const a = analisarMovimento(protocolo(['excursao_desde_o_inicio', 'maximo']), tira(0.12, 0.24), { eventos, ...ANALISE_SEM_SUAVIZACAO });
      expect(valoresDe(a, 'excursao_joelho_apoio')[0]).toBeNull();
      expect(valoresDe(a, 'flexao_joelho_pico_apoio')[0]).not.toBeNull();
      expect(valoresDe(a, 'excursao_joelho_apoio')[1]).not.toBeNull();
      expect(valoresDe(a, 'excursao_joelho_apoio')[2]).not.toBeNull();
      const entrada = a.pontosPerdidos.entradas.find((e) => e.medida === 'excursao_joelho_apoio' && e.repeticao === 0);
      expect(entrada?.pontos.map((p) => p.ponto)).toEqual(['tornozelo_d']);
      expect(entrada?.motivo).toContain('início da fase "Apoio" ou instante do valor máximo');
      expect(a.pontosPerdidos.entradas.some((e) => e.medida === 'flexao_joelho_pico_apoio')).toBe(false);
    });

    it('sem pontos em torno do pico (e com pontos no início), a excursão e o máximo da passada ficam sem valor', () => {
      const a = analisarMovimento(protocolo(['excursao_desde_o_inicio', 'maximo']), tira(0.28, 0.44), { eventos, ...ANALISE_SEM_SUAVIZACAO });
      expect(valoresDe(a, 'excursao_joelho_apoio')[0]).toBeNull();
      expect(valoresDe(a, 'flexao_joelho_pico_apoio')[0]).toBeNull();
      expect(valoresDe(a, 'excursao_joelho_apoio')[1]).not.toBeNull();
      expect(a.pontosPerdidos.entradas.some((e) => e.medida === 'excursao_joelho_apoio' && e.repeticao === 0)).toBe(true);
    });
  });
});

// ---------- erro do instante do evento (P06) ----------

describe('P06: a incerteza das medidas lidas no contato soma o erro do instante do evento (só na corrida)', () => {
  /** Joelho com inclinação `b` graus por segundo, exata, em todo o vídeo: a série suavizada não tem resíduo. */
  const linear = (b: number) => (t: number) => 5 + b * t;
  const eventos = (fps = FPS) => eventosDoPe('D', contatosDe(0.2, 3), fps);
  /** Todas leem a série do joelho; os ids são os da corrida só para `chaveDaSerie` ligar a medida a ela. */
  const protocolo = () => protocoloLateral([
    medidaDe('flexao_joelho_contato', '°', true, 'contato', 'valor_no_marco'),
    medidaDe('excursao_joelho_apoio', '°', true, 'apoio', 'excursao_desde_o_inicio'),
    medidaDe('flexao_joelho_pico_apoio', '°', true, 'apoio', 'maximo'),
    medidaDe('flexao_joelho_pico_balanco', '°', true, 'apoio', 'minimo'),
    medidaDe('flexao_joelho_max', '°', true, 'apoio', 'media'),
  ], {}, [anguloJoelho('D'), anguloJoelho('E')]);
  const uDe = (a: AnaliseMovimento, id: string) => medidaDoResultado(a, id).incerteza.D as number;

  it('série linear de 60°/s a 120 q/s: u = 60 × 0,020 s (piso de 20 ms dos tempos) = 1,2°; sem a regra da corrida só o piso de 0,1°', () => {
    const trilha = trilhaDoJoelho(linear(60), 2.6);
    const corrida = analisarMovimento(protocolo(), trilha, { eventos: eventos() });
    expect(uDe(corrida, 'flexao_joelho_contato')).toBeCloseTo(1.2, 6);
    expect(uDe(analisarMovimento(comoMarcha(protocolo()), trilha, { eventos: eventos() }), 'flexao_joelho_contato')).toBeCloseTo(0.1, 6);
  });

  it('a 60 q/s dois quadros valem 33,3 ms, mais que o piso: u = 60 × 2 ÷ 60 = 2,0°', () => {
    const trilha = trilhaDoJoelho(linear(60), 2.6, 60);
    const a = analisarMovimento(protocolo(), trilha, { eventos: eventos(60) });
    expect(incertezaDoTempoS(protocolo(), 1 / 60)).toBeCloseTo(2 / 60, 9);
    expect(uDe(a, 'flexao_joelho_contato')).toBeCloseTo(2, 6);
  });

  it('a excursão a partir do contato também soma o erro do instante; o máximo, o mínimo e a média da janela não', () => {
    const trilha = trilhaDoJoelho(linear(60), 2.6);
    const a = analisarMovimento(protocolo(), trilha, { eventos: eventos() });
    expect(uDe(a, 'excursao_joelho_apoio')).toBeCloseTo(1.2, 6);
    for (const id of ['flexao_joelho_pico_apoio', 'flexao_joelho_pico_balanco', 'flexao_joelho_max']) expect(uDe(a, id), id).toBeCloseTo(0.1, 6);
    expect(uDe(analisarMovimento(comoMarcha(protocolo()), trilha, { eventos: eventos() }), 'excursao_joelho_apoio')).toBeCloseTo(0.1, 6);
  });

  it('série sem inclinação no contato: nada é somado', () => {
    const a = analisarMovimento(protocolo(), trilhaDoJoelho(() => 30, 2.6), { eventos: eventos() });
    expect(uDe(a, 'flexao_joelho_contato')).toBeCloseTo(0.1, 6);
  });

  it('a soma é em quadratura com o resíduo do vídeo, e o resíduo sozinho é o que a marcha mantém', () => {
    const g = gaussiano(7);
    const trilha = trilhaDoJoelho(linear(60), 2.6);
    const ruidosa: TrilhaPose = { ...trilha, quadros: trilha.quadros.map((q) => ({ ...q, pontos: Object.fromEntries(Object.entries(q.pontos).map(([n, p]) => [n, { ...p, x: p.x + g() * 1.5, y: p.y + g() * 1.5 }])) })) };
    const sem = uDe(analisarMovimento(comoMarcha(protocolo()), ruidosa, { eventos: eventos() }), 'flexao_joelho_contato');
    const com = uDe(analisarMovimento(protocolo(), ruidosa, { eventos: eventos() }), 'flexao_joelho_contato');
    expect(sem).toBeGreaterThan(0.5);
    const termo = 60 * 0.02;
    expect(com).toBeGreaterThan(sem);
    expect(Math.abs(com - Math.hypot(sem, termo))).toBeLessThan(0.15);
    expect(com).toBeLessThan(sem + termo);
  });

  it('a inclinação usada é a mediana entre as passadas do pé: uma passada com a série mais rápida não puxa a incerteza', () => {
    const contatos = contatosDe(0.4, 5);
    // a última passada do pé não tem contato seguinte: só as quatro primeiras inclinações viram passadas (mediana 20, média 40, máximo 100)
    const inclinacao = [20, 20, 20, 100, 0];
    const trilha = (() => {
      const fps = FPS, duracao = 4.6;
      const k: number[] = [];
      for (let i = 0; i < Math.floor(duracao * fps); i++) {
        const t = i / fps;
        const p = contatos.findIndex((c) => Math.abs(t - c) < 0.35);
        const s = p >= 0 ? inclinacao[p] : 0;
        k.push((k[i - 1] ?? 5) + s / fps);
      }
      return trilhaDoJoelho((t) => k[Math.min(k.length - 1, Math.round(t * fps))], duracao);
    })();
    const a = analisarMovimento(protocolo(), trilha, { eventos: eventosDoPe('D', contatos) });
    expect(a.resumos.flexao_joelho_contato.D.n).toBe(4);
    expect(uDe(a, 'flexao_joelho_contato')).toBeCloseTo(20 * 0.02, 1);
  });

  describe('o erro do instante olha os dois lados do contato e todos os quadros entre eles (o maior dos deslocamentos)', () => {
    const contatos = contatosDe(0.2, 3);
    const comRegra = (trilha: TrilhaPose): number => uDe(analisarMovimento(protocolo(), trilha, { eventos: eventos(), ...ANALISE_SEM_SUAVIZACAO }), 'flexao_joelho_contato');
    const semRegra = (trilha: TrilhaPose): number => uDe(analisarMovimento(comoMarcha(protocolo()), trilha, { eventos: eventos(), ...ANALISE_SEM_SUAVIZACAO }), 'flexao_joelho_contato');
    /** Série em linha reta, 60°/s, que só muda de um dos lados do contato; do outro lado fica parada. */
    const rampa = (lado: 'antes' | 'depois') => (t: number): number => {
      const c = contatos.reduce((perto, outro) => (Math.abs(t - outro) < Math.abs(t - perto) ? outro : perto));
      const d = t - c;
      return 30 + 60 * (lado === 'antes' ? Math.min(0, Math.max(-0.3, d)) : Math.max(0, Math.min(0.3, d)));
    };

    for (const lado of ['antes', 'depois'] as const) {
      it(`série que só muda ${lado} do contato: a incerteza soma 60 × 20 ms = 1,2° em quadratura`, () => {
        const trilha = trilhaDoJoelho(rampa(lado), 2.4);
        expect(comRegra(trilha)).toBeCloseTo(Math.hypot(semRegra(trilha), 1.2), 4);
      });
    }

    /** Pico (ou vale) de um quadro só, `k` quadros depois (ou antes) de cada contato, com `altura` graus a mais na série do joelho. */
    const comPicoNoQuadro = (k: number, altura: number): TrilhaPose => {
      const alvo = new Set(eventos().filter((e) => e.tipo === 'contato').map((e) => e.i + k));
      return trilhaDoJoelho((t) => 30 + (alvo.has(Math.round(t * FPS)) ? altura : 0), 2.4);
    };

    for (const k of [-2, -1, 1, 2]) {
      for (const altura of [8, -8]) {
        it(`${altura > 0 ? 'pico' : 'vale'} de 8° a ${Math.abs(k)} quadro(s) ${k < 0 ? 'antes' : 'depois'} do contato: d é a altura dele, e a incerteza passa da que só as pontas (±2,4 quadros) dariam`, () => {
          const trilha = comPicoNoQuadro(k, altura);
          const sem = semRegra(trilha);
          expect(comRegra(trilha)).toBeCloseTo(Math.hypot(sem, 8), 6);
          // as pontas leem no máximo 0,6 da altura do pico (a 2 quadros) ou nada (a 1 quadro)
          expect(comRegra(trilha)).toBeGreaterThan(Math.hypot(sem, 0.6 * 8) + 0.1);
        });
      }
    }
  });

  describe('o erro do instante da excursão é o do contato (primeiro marco da fase), e não o da saída do pé', () => {
    const contatos = contatosDe(0.2, 4);
    const evs = eventosDoPe('D', contatos);
    const incertezaDaExcursao = (serie: (t: number) => number, p: Protocolo): number =>
      uDe(analisarMovimento(p, trilhaDoJoelho(serie, 3.2), { eventos: evs, ...ANALISE_SEM_SUAVIZACAO }), 'excursao_joelho_apoio');
    /** Série que se repete a cada passada (0,7 s) e liga por retas os pontos [segundos desde o contato, graus], de 0 a 0,7 s; o último volta ao valor do primeiro. */
    const porTrechos = (pontos: [number, number][]) => (t: number): number => {
      const k = (((t - 0.2) % 0.7) + 0.7) % 0.7;
      const j = Math.max(1, pontos.findIndex(([s]) => s >= k));
      const [s0, g0] = pontos[j - 1], [s1, g1] = pontos[j];
      return g0 + ((g1 - g0) * (k - s0)) / (s1 - s0);
    };
    /** 60°/s de 0,1 s antes a 0,1 s depois do contato, e parada de 0,12 s depois dele em diante (a saída do pé é em 0,22 s). */
    const inclinadaNoContato = porTrechos([[0, 30], [0.1, 36], [0.35, 36], [0.55, 24], [0.6, 24], [0.7, 30]]);
    /** Parada em volta do contato, e 60°/s de 0,10 s antes a 0,10 s depois da saída do pé. */
    const inclinadaNaSaida = porTrechos([[0, 30], [0.12, 30], [0.32, 42], [0.4, 42], [0.6, 30], [0.7, 30]]);
    const termo = 60 * incertezaDoTempoS(protocolo(), 1 / FPS);

    it('a série inclinada só em volta do contato soma o erro do instante (60 × 20 ms = 1,2°) ao resíduo, em quadratura', () => {
      const sem = incertezaDaExcursao(inclinadaNoContato, comoMarcha(protocolo()));
      const com = incertezaDaExcursao(inclinadaNoContato, protocolo());
      expect(termo).toBeCloseTo(1.2, 9);
      expect(com).toBeGreaterThan(sem + 0.5);
      expect(com).toBeCloseTo(Math.hypot(sem, termo), 6);
    });

    it('a série inclinada só em volta da saída do pé fica só com o resíduo: o instante da saída não entra', () => {
      const sem = incertezaDaExcursao(inclinadaNaSaida, comoMarcha(protocolo()));
      const com = incertezaDaExcursao(inclinadaNaSaida, protocolo());
      expect(com).toBeCloseTo(sem, 6);
    });
  });

  it('o resíduo da incerteza da excursão vem da fase (do contato à saída), e o do valor no contato vem de 0,3 s depois do contato: ruído só depois da saída entra só no segundo', () => {
    const contatos = contatosDe(0.2, 3);
    const trilha = trilhaDoJoelho((t) => {
      const desdeOContato = t - (contatos.filter((c) => c <= t).pop() ?? -1);
      const depoisDaSaida = desdeOContato > 0.235 && desdeOContato < 0.3;
      return 30 + (depoisDaSaida ? (Math.round(t * FPS) % 2 === 0 ? 4 : -4) : 0);
    }, 2.4);
    const a = analisarMovimento(comoMarcha(protocolo()), trilha, { eventos: eventos(), ...ANALISE_SEM_SUAVIZACAO });
    expect(uDe(a, 'flexao_joelho_contato')).toBeGreaterThan(2);
    expect(uDe(a, 'excursao_joelho_apoio')).toBeLessThan(0.5);
  });

  it('só vale para o pé que a medida lê: sem passadas do pé E, a medida E fica só com o piso', () => {
    const a = analisarMovimento(protocolo(), trilhaDoJoelho(linear(60), 2.6), { eventos: eventos() });
    expect(medidaDoResultado(a, 'flexao_joelho_contato').incerteza.E as number).toBeCloseTo(0.1, 6);
  });

  it('a série que desce tem a mesma incerteza da que sobe (o que conta é quanto o valor muda, e não o sentido)', () => {
    const a = analisarMovimento(protocolo(), trilhaDoJoelho((t) => 170 - 60 * t, 2.6), { eventos: eventos() });
    expect(uDe(a, 'flexao_joelho_contato')).toBeCloseTo(1.2, 6);
    expect(uDe(a, 'excursao_joelho_apoio')).toBeCloseTo(1.2, 6);
  });

  it('a passada sem a saída do pé (incompleta) e a sem pontos em volta do contato não entram na mediana', () => {
    const contatos = contatosDe(0.4, 4);
    const inclinacao = [20, 60, 60, 60];
    const k: number[] = [];
    for (let i = 0; i < Math.floor(3.8 * FPS); i++) {
      const t = i / FPS;
      const p = contatos.findIndex((c) => Math.abs(t - c) < 0.35);
      k.push((k[i - 1] ?? 5) + (p >= 0 ? inclinacao[p] : 0) / FPS);
    }
    const trilha = trilhaDoJoelho((t) => k[Math.min(k.length - 1, Math.round(t * FPS))], 3.8);
    const todos = eventosDoPe('D', contatos);
    // a terceira passada perde a saída do pé; a última não tem contato seguinte
    const semSaida = todos.filter((e) => !(e.tipo === 'saida' && e.i === Math.round((contatos[2] + 0.22) * FPS)));
    const a = analisarMovimento(protocolo(), trilha, { eventos: semSaida });
    expect(a.repeticoes.filter((r) => r.sinalizadores.includes('incompleta'))).toHaveLength(1);
    expect(a.resumos.flexao_joelho_contato.D.n).toBe(2);
    expect(uDe(a, 'flexao_joelho_contato')).toBeCloseTo(((20 + 60) / 2) * 0.02, 4);

    // só o quadro do contato fica com ponto: os buracos dos dois lados passam de 0,25 s e a série não é preenchida
    const iContato = Math.round(contatos[1] * FPS);
    const ilhado: TrilhaPose = {
      ...trilha,
      quadros: trilha.quadros.map((q) => (Math.abs(q.i - iContato) <= 40 && q.i !== iContato ? { ...q, pontos: Object.fromEntries(Object.entries(q.pontos).filter(([n]) => n !== 'tornozelo_d')) } : q)),
    };
    const b = analisarMovimento(protocolo(), ilhado, { eventos: todos });
    expect(uDe(b, 'flexao_joelho_contato')).toBeCloseTo(((20 + 60) / 2) * 0.02, 4);
  });

  it('a passada cuja série suavizada não tem valor no quadro do contato (lacuna longa que o preenchimento de 0,25 s não cobre) não entra na mediana: o pé fica com a incerteza das outras', () => {
    const contatos = contatosDe(0.2, 5);
    const trilha = trilhaDoJoelho(linear(60), 3.6);
    // duas das quatro passadas perdem o joelho do quadro do contato até 0,33 s depois; os quadros de antes do contato seguem com ponto
    const perdidos = new Set([1, 2].flatMap((p) => Array.from({ length: 41 }, (_, k) => Math.round(contatos[p] * FPS) + k)));
    const comLacuna: TrilhaPose = {
      ...trilha,
      quadros: trilha.quadros.map((q) => (perdidos.has(q.i) ? { ...q, pontos: Object.fromEntries(Object.entries(q.pontos).filter(([n]) => n !== 'tornozelo_d')) } : q)),
    };
    const opcoes = { eventos: eventosDoPe('D', contatos), ...ANALISE_SEM_SUAVIZACAO };
    const sem = analisarMovimento(protocolo(), trilha, opcoes);
    const com = analisarMovimento(protocolo(), comLacuna, opcoes);
    const valores = medidaDoResultado(com, 'flexao_joelho_contato').valores.D as (number | null)[];
    expect(valores.map((v) => v === null)).toEqual([false, true, true, false]);
    for (const id of ['flexao_joelho_contato', 'excursao_joelho_apoio']) {
      expect(Number.isFinite(uDe(com, id)), id).toBe(true);
      expect(uDe(sem, id), id).toBeCloseTo(1.2, 6);
      expect(uDe(com, id), id).toBeCloseTo(uDe(sem, id), 6);
    }
  });

  it('a regra é só da corrida: marcha, agachamento e protocolo sem passadas ficam como estavam', () => {
    expect(somaErroDoInstanteDoEvento(protocoloDo('marcha_lateral'))).toBe(false);
    expect(somaErroDoInstanteDoEvento(protocoloDo('agachamento_lateral'))).toBe(false);
    expect(somaErroDoInstanteDoEvento(protocoloDo('agachamento_frontal'))).toBe(false);
    expect(somaErroDoInstanteDoEvento(protocolo())).toBe(true);
    expect(somaErroDoInstanteDoEvento(protocoloFrontal([]))).toBe(true);
    expect(somaErroDoInstanteDoEvento(comoMarcha(protocolo()))).toBe(false);
  });

  it('a legenda da medida diz como a excursão é extraída', () => {
    expect(legendaDaMedida('Apoio', 'excursao_desde_o_inicio', 'maior valor menos o valor no contato', [])).toContain('Extração: maior valor da janela menos o valor no primeiro instante dela.');
  });

  it('só as medidas lidas num instante do evento entram: valor no marco e excursão, nunca tempo, máximo, mínimo, amplitude ou média', () => {
    const d = (extracao: ExtracaoMedida, grandeza: GrandezaMedida = 'angulo') => medidaDe('x', '°', true, 'apoio', extracao, 'lateral', grandeza);
    expect(lidaNoInstanteDeUmEvento(d('valor_no_marco'))).toBe(true);
    expect(lidaNoInstanteDeUmEvento(d('excursao_desde_o_inicio'))).toBe(true);
    expect(lidaNoInstanteDeUmEvento(d('valor_no_marco', 'deslocamento'))).toBe(true);
    for (const x of ['maximo', 'minimo', 'amplitude', 'media', 'duracao'] as const) expect(lidaNoInstanteDeUmEvento(d(x)), x).toBe(false);
    expect(lidaNoInstanteDeUmEvento(d('valor_no_marco', 'tempo'))).toBe(false);
  });

  it('o método do laudo declara o termo só para a corrida com medida lida no evento', () => {
    expect(formulaDaIncerteza(protocolo())).toContain('u_total = raiz( u² + d² + v² )');
    expect(formulaDaIncerteza(protocolo())).toContain('em quadratura');
    expect(formulaDaIncerteza(comoMarcha(protocolo()))).not.toContain('u_total');
    expect(formulaDaIncerteza(protocoloDo('marcha_lateral'))).not.toContain('u_total');
    expect(formulaDaIncerteza(protocoloDo('agachamento_lateral'))).not.toContain('u_total');
    expect(formulaDaIncerteza(protocoloLateral([medidaDe('m', '°', true, 'apoio', 'maximo')]))).not.toContain('u_total');
  });

  it('o método do laudo da corrida, com o trecho do erro do instante gerado, só usa caracteres que o PDF imprime e nenhuma palavra barrada', () => {
    const permitido = new RegExp('^[\\x20-\\x7E\\u00A0-\\u00FF≥≤−–—·→“”‘’]*$');
    const lateral = protocoloLateral([medidaDe('flexao_joelho_contato', '°', true, 'contato', 'valor_no_marco'), medidaDe('excursao_joelho_apoio', '°', true, 'apoio', 'excursao_desde_o_inicio')]);
    const frontal = protocoloFrontal([medidaDe('aducao_quadril_apoio', '°', true, 'apoio', 'valor_no_marco', 'frontal')]);
    for (const p of [lateral, frontal, protocolo()]) {
      const f = formulaDaIncerteza(p);
      expect(f).toContain('u_total = raiz( u² + d² + v² )');
      expect(f).toContain('o maior |valor no instante deslocado − valor no instante|');
      expect([...new Set([...f].filter((c) => !permitido.test(c)))], f).toEqual([]);
      expect(textoSeguroParaPdf(f), f).not.toContain('?');
      expect(termoProibido(f), f).toBeNull();
    }
  });

  it('o trecho do erro do instante não promete quadros de erro: diz só que o evento fora do lugar muda o valor lido', () => {
    const f = formulaDaIncerteza(protocolo());
    expect(f).toContain('um evento fora do lugar ou uma quina alisada deixariam o valor lido mais longe do valor da série do que a incerteza informada');
    expect(f).not.toMatch(/um ou dois quadros|adiante ou atrás/);
  });

  describe('com o contato deslocado de 1 a 3 quadros numa figura de corrida', () => {
    const c: ConfigCorridaLateral = {};
    const trilha = gerarCorridaLateral(c);
    const verdade = verdadeCorridaLateral(c).eventos;
    const deslocar = (k: number): EventoPasso[] => verdade.map((e) => (e.tipo === 'contato' ? { ...e, i: e.i + k, t: (e.i + k) / FPS, tFino: (e.tFino ?? e.t) + k / FPS } : e));
    const IDS = ['posicao_tornozelo_contato', 'angulo_tibia_contato'] as const;
    const media = (a: AnaliseMovimento, id: string, lado: Lado) => a.resumos[id][lado].media as number;

    it('o valor lido muda em proporção ao deslocamento, e a incerteza declarada cobre até o erro de tempo declarado (2 quadros = 20 ms: 2 quadros de 8,3 ms cabem)', () => {
      const base = analisarMovimento(protocoloLateral(), trilha, { eventos: verdade });
      const sem = analisarMovimento(comoMarcha(protocoloLateral()), trilha, { eventos: verdade });
      let algumaForaSemARegra = false;
      for (const id of IDS) {
        for (const lado of ['D', 'E'] as const) {
          const u = medidaDoResultado(base, id).incerteza[lado] as number;
          const uSem = medidaDoResultado(sem, id).incerteza[lado] as number;
          expect(u, `${id} ${lado}: com a regra a incerteza cresce`).toBeGreaterThan(uSem);
          const muda = [1, 2, 3].map((k) => Math.abs(media(analisarMovimento(protocoloLateral(), trilha, { eventos: deslocar(k) }), id, lado) - media(base, id, lado)));
          expect(muda[1], `${id} ${lado}: 2 quadros mudam mais que 1`).toBeGreaterThan(muda[0]);
          expect(muda[2], `${id} ${lado}: 3 quadros mudam mais que 2`).toBeGreaterThan(muda[1]);
          expect(muda[0], `${id} ${lado}: 1 quadro cabe na incerteza`).toBeLessThanOrEqual(u);
          expect(muda[1], `${id} ${lado}: 2 quadros cabem na incerteza`).toBeLessThanOrEqual(u);
          if (muda[0] > uSem) algumaForaSemARegra = true;
        }
      }
      expect(algumaForaSemARegra, 'sem a regra, um quadro de erro já passa da incerteza em alguma medida').toBe(true);
    });
  });
});

// ---------- chaveDaSerie e séries de cada medida ----------

describe('chaveDaSerie liga cada medida da corrida à série dela', () => {
  const casos: [string, string, string | null][] = [
    ['flexao_quadril_contato', 'D', 'quadril_d'], ['flexao_quadril_contato', 'E', 'quadril_e'],
    ['extensao_quadril_apoio', 'D', 'quadril_d'], ['extensao_quadril_apoio', 'E', 'quadril_e'],
    ['amplitude_quadril', 'E', 'quadril_e'],
    ['flexao_joelho_contato', 'D', 'joelho_d'], ['flexao_joelho_contato', 'E', 'joelho_e'],
    ['flexao_joelho_pico_apoio', 'D', 'joelho_d'], ['flexao_joelho_pico_apoio', 'E', 'joelho_e'],
    ['excursao_joelho_apoio', 'D', 'joelho_d'], ['excursao_joelho_apoio', 'E', 'joelho_e'],
    ['angulo_tibia_contato', 'D', 'tibia_d'], ['angulo_tibia_contato', 'E', 'tibia_e'],
    ['dorsiflexao_contato', 'D', 'tornozelo_d'], ['dorsiflexao_contato', 'E', 'tornozelo_e'],
    ['angulo_pe_contato', 'D', 'pe_d'], ['angulo_pe_contato', 'E', 'pe_e'],
    ['posicao_tornozelo_contato', 'D', 'posicao_d'], ['posicao_tornozelo_contato', 'E', 'posicao_e'],
    ['oscilacao_vertical_pelve', 'unico', 'oscilacao'],
    ['inclinacao_tronco_contato', 'unico', 'tronco'], ['inclinacao_tronco_apoio', 'unico', 'tronco'],
    ['inclinacao_lateral_tronco_apoio', 'D', 'tronco_lat_d'], ['inclinacao_lateral_tronco_apoio', 'E', 'tronco_lat_e'],
    ['queda_pelve_apoio', 'D', 'queda_d'], ['queda_pelve_apoio', 'E', 'queda_e'],
    ['aducao_quadril_apoio', 'D', 'aducao_d'], ['aducao_quadril_apoio', 'E', 'aducao_e'],
    ['valgo_joelho_apoio', 'D', 'valgo_d'], ['valgo_joelho_apoio', 'E', 'valgo_e'],
    ['distancia_minima_joelhos', 'unico', 'joelhos'],
    ['tempo_contato', 'D', null], ['duracao_passada', 'E', null],
  ];
  it.each(casos)('%s (%s) → %s', (id, lado, chave) => {
    expect(chaveDaSerie(id, lado as Lado | 'unico')).toBe(chave);
  });

  it('as medidas que já existiam continuam ligadas às mesmas séries', () => {
    expect(chaveDaSerie('flexao_joelho_pico_balanco', 'E')).toBe('joelho_e');
    expect(chaveDaSerie('flexao_joelho_max', 'D')).toBe('joelho_d');
    expect(chaveDaSerie('flexao_quadril_max', 'E')).toBe('quadril_e');
    expect(chaveDaSerie('dorsiflexao_max', 'D')).toBe('tornozelo_d');
    expect(chaveDaSerie('inclinacao_tronco_fundo', 'unico')).toBe('tronco');
    expect(chaveDaSerie('inclinacao_tronco_media', 'unico')).toBe('tronco');
    expect(chaveDaSerie('avanco_joelho_fundo', 'E')).toBe('avanco_e');
    expect(chaveDaSerie('profundidade_quadril', 'unico')).toBe('profundidade');
    expect(chaveDaSerie('valgo_joelho_max', 'E')).toBe('valgo_e');
    expect(chaveDaSerie('desvio_lateral_pelve_fundo', 'unico')).toBe('desvio_pelve');
    expect(chaveDaSerie('descida_pelve', 'unico')).toBe('altura_pelve');
    expect(chaveDaSerie('tempo_apoio', 'D')).toBeNull();
  });

  it('a chave de ângulo é o id da articulação do protocolo: pé, tíbia e adução existem com esses ids', () => {
    expect(anguloDoPe('D').id).toBe('pe_d');
    expect(anguloTibia('E').id).toBe('tibia_e');
    expect(anguloAducaoQuadril('E').id).toBe('aducao_e');
    expect(anguloValgo('D').id).toBe('valgo_d');
    expect(anguloTornozelo('D').id).toBe('tornozelo_d');
  });
});

describe('a tabela de séries derivadas e os pontos a conferir', () => {
  it('uma medida pede só as séries dela: sem a posição do tornozelo no protocolo, ela não existe; com ela, tem valor', () => {
    const c: ConfigCorridaLateral = { avancoDoTornozelo: { D: 0.1, E: 0 } };
    const trilha = gerarCorridaLateral(c);
    const eventos = verdadeCorridaLateral(c).eventos;
    const com = analisarMovimento(protocoloLateral([medidaDe('posicao_tornozelo_contato', '% do comprimento da perna', true, 'contato', 'valor_no_marco', 'lateral', 'deslocamento')]), trilha, { eventos });
    expect(com.resumos.posicao_tornozelo_contato.D.n).toBeGreaterThan(8);
    const so = analisarMovimento(protocoloLateral([medidaDe('oscilacao_vertical_pelve', '% do comprimento da perna', false, 'passada', 'amplitude', 'lateral', 'deslocamento')]), trilha, { eventos });
    expect(so.resumos.oscilacao_vertical_pelve.unico.n).toBeGreaterThan(8);
    expect(so.resumos.oscilacao_vertical_pelve.unico.media as number).toBeGreaterThan(1);
  });

  it('o agachamento de frente continua lendo a altura da pelve e a distância quadril–tornozelo, mesmo sem a medida da descida', () => {
    const real = protocoloDo('agachamento_frontal');
    const semDescida: Protocolo = { ...real, medidas: real.medidas.filter((m) => m.id !== 'descida_pelve'), achados: [] };
    expect(real.medidas.some((m) => m.id === 'descida_pelve')).toBe(true);
    const a = analisarMovimento(semDescida, trilhaAgachamentoFrontal({ fps: 30 }));
    expect(a.repeticoes.length).toBeGreaterThanOrEqual(4);
    expect(a.avisos.join(' ')).not.toContain('Não identifiquei repetições');
  });

  it('pontosDaSerie lista os pontos de cada série nova: pé, adução, posição do tornozelo e oscilação', () => {
    const p = protocoloFrontal([]);
    const lateral = protocoloLateral();
    const trilha = gerarCorridaLateral({});
    expect(pontosDaSerie(lateral, 'pe_d', trilha)).toEqual(['calcanhar_d', 'pe_d']);
    expect(pontosDaSerie(lateral, 'pe_e', trilha)).toEqual(['calcanhar_e', 'pe_e']);
    expect(pontosDaSerie(p, 'aducao_d', trilha)).toEqual(['quadril_d', 'joelho_d', 'quadril_e']);
    expect(pontosDaSerie(p, 'aducao_e', trilha)).toEqual(['quadril_e', 'joelho_e', 'quadril_d']);
    // O ponto médio dos quadris é a referência quando está utilizável em pelo menos 70% dos quadros, e ele depende dos dois quadris.
    expect(pontosDaSerie(lateral, 'posicao_d', trilha)).toEqual(['quadril_d', 'quadril_e', 'tornozelo_d']);
    expect(pontosDaSerie(lateral, 'posicao_e', trilha)).toEqual(['quadril_d', 'quadril_e', 'tornozelo_e']);
    expect(pontosDaSerie(lateral, 'oscilacao', trilha)).toEqual(['quadril_d', 'quadril_e']);
    expect(pontosDaSerie(lateral, 'serie_que_nao_existe', trilha)).toEqual([]);
  });

  it('sem o tornozelo perto do contato, a posição do tornozelo da passada fica sem valor e o ponto a conferir é o tornozelo daquele pé', () => {
    const c: ConfigCorridaLateral = { perdidos: (_i, t) => (t > 2.2 && t < 2.5 ? ['tornozelo_d'] : []) };
    const trilha = gerarCorridaLateral(c);
    const verdade = verdadeCorridaLateral(c).eventos;
    const a = analisarMovimento(protocoloLateral([medidaDe('posicao_tornozelo_contato', '% do comprimento da perna', true, 'contato', 'valor_no_marco', 'lateral', 'deslocamento')]), trilha, { eventos: verdade });
    const entradas = a.pontosPerdidos.entradas.filter((e) => e.medida === 'posicao_tornozelo_contato');
    expect(entradas.length).toBeGreaterThan(0);
    for (const e of entradas) {
      expect(e.lado).toBe('D');
      expect(e.pontos.map((p) => p.ponto)).toEqual(['tornozelo_d']);
    }
    const valores = medidaDoResultado(a, 'posicao_tornozelo_contato').valores.D as (number | null)[];
    expect(valores.filter((v) => v === null).length).toBeGreaterThan(0);
    expect(valores.filter((v) => v !== null).length).toBeGreaterThan(8);
  });

  it('sem os dois quadris, a oscilação vertical da passada fica sem valor e os pontos a conferir são os dois quadris', () => {
    const c: ConfigCorridaLateral = { perdidos: (_i, t) => (t > 3.3 && t < 4.4 ? ['quadril_d', 'quadril_e'] : []) };
    const a = analisarMovimento(protocoloLateral([medidaDe('oscilacao_vertical_pelve', '% do comprimento da perna', false, 'passada', 'amplitude', 'lateral', 'deslocamento')]), gerarCorridaLateral(c), { eventos: verdadeCorridaLateral(c).eventos });
    const entradas = a.pontosPerdidos.entradas.filter((e) => e.medida === 'oscilacao_vertical_pelve');
    expect(entradas.length).toBeGreaterThan(0);
    for (const e of entradas) expect(e.pontos.map((p) => p.ponto).sort()).toEqual(['quadril_d', 'quadril_e']);
  });

  const oscilacao = () => medidaDe('oscilacao_vertical_pelve', '% do comprimento da perna', false, 'passada', 'amplitude', 'lateral', 'deslocamento');
  const posicao = () => medidaDe('posicao_tornozelo_contato', '% do comprimento da perna', true, 'contato', 'valor_no_marco', 'lateral', 'deslocamento');
  const analisar = (medida: DefMedidaRepeticao, c: ConfigCorridaLateral) => analisarMovimento(protocoloLateral([medida]), gerarCorridaLateral(c), { eventos: verdadeCorridaLateral(c).eventos });
  const avisosDe = (a: AnaliseMovimento, trecho: string) => a.avisos.filter((x) => x.includes(trecho));

  it('com um quadril perdido em 11% dos quadros o ponto médio segue como referência: as passadas dessa janela ficam sem valor e o ponto a conferir é esse quadril', () => {
    const a = analisar(oscilacao(), { perdidos: (_i, t) => (t > 3.3 && t < 4.4 ? ['quadril_d'] : []) });
    const entradas = a.pontosPerdidos.entradas.filter((e) => e.medida === 'oscilacao_vertical_pelve');
    expect(entradas.length).toBeGreaterThan(0);
    for (const e of entradas) expect(e.pontos.map((p) => p.ponto)).toEqual(['quadril_d']);
    const valores = medidaDoResultado(a, 'oscilacao_vertical_pelve').valores.unico as (number | null)[];
    expect(valores.filter((v) => v === null).length).toBeGreaterThan(0);
    expect(valores.filter((v) => v !== null).length).toBeGreaterThan(8);
    expect(avisosDe(a, 'A oscilação vertical da pelve usou')).toEqual([]);
  });

  it('com um quadril perdido em 70% dos quadros a oscilação segue com o outro quadril no vídeo todo, sem nada sumir, e o laudo avisa uma vez', () => {
    const a = analisar(oscilacao(), { perdidos: (_i, t) => (t > 3 ? ['quadril_d'] : []) });
    expect(a.pontosPerdidos.entradas.filter((e) => e.medida === 'oscilacao_vertical_pelve')).toEqual([]);
    expect((medidaDoResultado(a, 'oscilacao_vertical_pelve').valores.unico as (number | null)[]).filter((v) => v !== null).length).toBeGreaterThan(18);
    expect(avisosDe(a, 'A oscilação vertical da pelve usou o quadril com mais quadros confiáveis')).toHaveLength(1);
  });

  it('a posição do tornozelo: com os dois quadris perdendo a confiança em trechos diferentes, cada pé usa o quadril dele e o aviso sai uma vez só', () => {
    const a = analisar(posicao(), { perdidos: (_i, t) => (t < 4 ? ['quadril_d'] : t < 8 ? ['quadril_e'] : []) });
    expect(avisosDe(a, 'A posição do tornozelo usou o quadril do mesmo lado do pé')).toHaveLength(1);
    expect(avisosDe(a, 'ficou sem valor')).toEqual([]);
    expect(a.resumos.posicao_tornozelo_contato.D.n).toBeGreaterThan(5);
    expect(a.resumos.posicao_tornozelo_contato.E.n).toBeGreaterThan(5);
  });

  it('com o quadril E afastado 0,10 m e alternando a confiança na figura de corrida, a posição do tornozelo do pé D é a mesma em todas as passadas: sem degrau entre elas', () => {
    const base = gerarCorridaLateral({});
    const metrosPorPixel = 2.2 / base.altura;
    const trilha: TrilhaPose = {
      ...base,
      quadros: base.quadros.map((q) => ({
        ...q, pontos: { ...q.pontos, quadril_e: { ...q.pontos.quadril_e, x: q.pontos.quadril_e.x - 0.1 / metrosPorPixel, conf: Math.floor(q.i / 20) % 2 === 0 ? 0.95 : 0.1 } },
      })),
    };
    const a = analisarMovimento(protocoloLateral([posicao()]), trilha, { eventos: verdadeCorridaLateral({}).eventos });
    const valores = (medidaDoResultado(a, 'posicao_tornozelo_contato').valores.D as (number | null)[]).filter((v): v is number => v !== null);
    expect(valores.length).toBeGreaterThan(8);
    expect(Math.max(...valores) - Math.min(...valores)).toBeLessThan(0.5);
    expect(avisosDe(a, 'A posição do tornozelo usou o quadril do mesmo lado do pé')).toHaveLength(1);
  });

  it('com a perna D sem o joelho em 70% dos quadros, a posição do tornozelo do pé D fica sem valor, com o aviso da perna, e a do pé E segue; a medida cai nos pontos ausentes da análise', () => {
    const c: ConfigCorridaLateral = { perdidos: (_i, t) => (t > 3 ? ['joelho_d'] : []) };
    const a = analisar(posicao(), c);
    const valores = medidaDoResultado(a, 'posicao_tornozelo_contato').valores;
    expect((valores.D as (number | null)[]).every((v) => v === null)).toBe(true);
    expect((valores.E as (number | null)[]).filter((v) => v !== null).length).toBeGreaterThan(8);
    expect(avisosDe(a, 'A posição do tornozelo do pé direito ficou sem valor')).toHaveLength(1);
    expect(avisosDe(a, 'do pé esquerdo')).toEqual([]);
    expect(a.avisos.join(' ')).toMatch(/passadas com pontos do corpo ausentes na janela de alguma medida/);
  });
});

// ---------- ruído em pixels e incerteza típica da adução (P23) ----------

describe('P23: a adução do quadril com ruído em pixels calibrado pela largura da pelve em 1080p', () => {
  /** Largura entre os centros dos quadris em 1080p, em pixels: 0,20 m × 1080 ÷ 2,2 m. */
  const PELVE_PX = PELVE_M * PPM;

  function serieComRuido(sigmaPx: number, semente: number, n = 2400) {
    const g = gaussiano(semente);
    const limpa = poseFrontal({ vista: 'posterior', aducao: { D: 10, E: 10 } });
    const trilha = trilhaDe(Array.from({ length: n }, () => Object.fromEntries(Object.entries(limpa).map(([nome, p]) => [nome, { ...p, x: p.x + g() * sigmaPx, y: p.y + g() * sigmaPx }]))));
    const bruto = angulosPorQuadro(trilha, anguloAducaoQuadril('D')).map((a) => a.graus as number);
    const desvio = Math.sqrt(bruto.reduce((s, v) => s + (v - 10) ** 2, 0) / bruto.length);
    const serie = processarSerie(bruto, FPS, 0.12);
    return { desvio, u: serie.u as number };
  }

  it('a pelve tem cerca de 98 px de largura em 1080p', () => {
    expect(PELVE_PX).toBeCloseTo(98.18, 1);
  });

  it('o desvio angular segue a propagação do ruído dos três pontos (quadril, outro quadril e joelho): cerca de 0,0153 rad por pixel de ruído', () => {
    const coxaPx = COXA_M * PPM;
    // A coxa a 10° da perpendicular tem a perpendicular a 80° da perpendicular da linha dos quadris: o ruído do quadril de referência entra nas duas retas.
    const cosEntreRetas = Math.sin(10 * RAD);
    const ruidoDoQuadril = 1 / coxaPx ** 2 + 1 / PELVE_PX ** 2 - (2 * cosEntreRetas) / (coxaPx * PELVE_PX);
    const porPixel = Math.sqrt(1 / coxaPx ** 2 + 1 / PELVE_PX ** 2 + ruidoDoQuadril);
    expect(porPixel).toBeCloseTo(0.0153, 3);
    for (const [sigma, semente] of [[1, 11], [2, 12]] as const) {
      const { desvio } = serieComRuido(sigma, semente);
      const previsto = (porPixel * sigma) / RAD;
      expect(desvio, `ruído de ${sigma} px`).toBeGreaterThan(previsto * 0.95);
      expect(desvio, `ruído de ${sigma} px`).toBeLessThan(previsto * 1.05);
    }
  });

  it('a incerteza do motor (resíduo × 2) cobre o desvio real e fica perto de 2 vezes ele: 1 px dá cerca de 1,6° e 2 px cerca de 3,2°', () => {
    const resultado = [1, 2].map((sigma) => ({ sigma, ...serieComRuido(sigma, 20 + sigma) }));
    for (const r of resultado) {
      expect(r.u, `ruído de ${r.sigma} px`).toBeGreaterThan(r.desvio);
      expect(r.u, `ruído de ${r.sigma} px`).toBeGreaterThan(1.7 * r.desvio);
      expect(r.u, `ruído de ${r.sigma} px`).toBeLessThan(2.1 * r.desvio);
    }
    expect(resultado[0].u).toBeGreaterThan(1.45);
    expect(resultado[0].u).toBeLessThan(1.8);
    expect(resultado[1].u).toBeGreaterThan(2.9);
    expect(resultado[1].u).toBeLessThan(3.6);
    expect(resultado[1].u / resultado[0].u).toBeGreaterThan(1.9);
    expect(resultado[1].u / resultado[0].u).toBeLessThan(2.1);
  });

  it('com a câmera girada 8° o ângulo da coxa com a vertical da imagem muda, e a adução não', () => {
    const nivelada = poseFrontal({ vista: 'posterior', aducao: { D: 10, E: 10 } });
    const girada = poseFrontal({ vista: 'posterior', aducao: { D: 10, E: 10 }, giro: 8 });
    const coxa = (p: Pontos) => calcularAnguloNoQuadro(anguloCoxa('D'), quadroDe(p), 1) as number;
    expect(Math.abs(coxa(girada) - coxa(nivelada))).toBeGreaterThan(5);
    expect(aducaoDe(girada, 'D') as number).toBeCloseTo(aducaoDe(nivelada, 'D') as number, 6);
  });
});
