import { aleatorio } from '../lib/angular/video/figuraSintetica';
import type { EventoPasso } from '../lib/angular/video/eventos';
import type { Lado, PontoPose, QuadroPose, TrilhaPose } from '../lib/angular/video/tipos';

/*
 * Geradores sintéticos de trilha para os testes do motor da Etapa 3 (movimento): agachamento de lado e de frente e marcha, com
 * parâmetros por lado e por repetição (assimetria, tendência, valgo, desvio da pelve, tempo de apoio) e ruído gaussiano determinístico.
 * Nada aqui é dado clínico: são curvas suaves inventadas, com instantes conhecidos, só para exercitar os algoritmos. Mundo em metros
 * (x para a frente do paciente, y para cima); a imagem tem y para baixo. Fica em src/test porque nenhum código de produção o importa.
 */

const RAD = Math.PI / 180;
const L1 = 0.45, L2 = 0.45, LT = 0.52;
const ALTURA_TORNOZELO = 0.08;
const PE = { atras: 0.06, abaixo: 0.08, frente: 0.17 };

interface V { x: number; y: number }
type PontosMundo = Record<string, V>;

export interface BaseSintetica {
  fps?: number;
  largura?: number;
  altura?: number;
  /** +1: o paciente olha/anda para a direita da imagem (vista lateral). */
  direcao?: 1 | -1;
  /** Desvio aproximado do ruído, em pixels, somado a cada coordenada de cada ponto. */
  ruidoPx?: number;
  semente?: number;
  confianca?: number;
  /** Pontos que o detector perde: nomes dos pontos num quadro (ou true para o quadro inteiro). */
  perdidos?: (i: number, t: number) => string[] | boolean;
}

function aGaussiano(semente: number): () => number {
  const rnd = aleatorio(semente);
  return () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.732;
}

const METROS_NA_ALTURA = 2.2;

function montarTrilha(
  b: Required<Pick<BaseSintetica, 'fps' | 'largura' | 'altura' | 'direcao' | 'ruidoPx' | 'semente' | 'confianca'>> & Pick<BaseSintetica, 'perdidos'>,
  duracao: number,
  pontosEm: (t: number) => PontosMundo,
  colunaX: number,
  ruidoDoPonto?: (nome: string) => number,
): TrilhaPose {
  const n = Math.max(1, Math.floor(duracao * b.fps));
  const ppm = b.altura / METROS_NA_ALTURA;
  const g = aGaussiano(b.semente);
  const quadros: QuadroPose[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / b.fps;
    const mundo = pontosEm(t);
    const perda = b.perdidos?.(i, t);
    const pontos: Record<string, PontoPose> = {};
    if (perda !== true) {
      for (const [nome, p] of Object.entries(mundo)) {
        if (Array.isArray(perda) && perda.includes(nome)) continue;
        const sigma = ruidoDoPonto ? ruidoDoPonto(nome) : b.ruidoPx;
        const x = b.largura * colunaX + b.direcao * p.x * ppm + (sigma > 0 ? g() * sigma : 0);
        const y = 0.92 * b.altura - p.y * ppm + (sigma > 0 ? g() * sigma : 0);
        pontos[nome] = { x, y, conf: b.confianca };
      }
    }
    quadros.push({ i, t, pontos });
  }
  return { fps: b.fps, largura: b.largura, altura: b.altura, quadros };
}

const padrao = (b: BaseSintetica) => ({
  fps: b.fps ?? 30, largura: b.largura ?? 640, altura: b.altura ?? 480, direcao: b.direcao ?? 1, ruidoPx: b.ruidoPx ?? 0,
  semente: b.semente ?? 1, confianca: b.confianca ?? 0.95, perdidos: b.perdidos,
});

const soma = (a: V, k: number, d: V): V => ({ x: a.x + k * d.x, y: a.y + k * d.y });
const abaixo = (g: number): V => ({ x: Math.sin(g * RAD), y: -Math.cos(g * RAD) });
const acima = (g: number): V => ({ x: Math.sin(g * RAD), y: Math.cos(g * RAD) });

function cabecaLateral(m: PontosMundo, ombro: V, lean: number): void {
  const cabeca = soma(ombro, 0.2, acima(lean));
  m.nariz = { x: cabeca.x + 0.11, y: cabeca.y - 0.01 };
  m.orelha_d = { x: cabeca.x - 0.02, y: cabeca.y };
  m.orelha_e = { x: cabeca.x - 0.02, y: cabeca.y };
}

// ---------- agachamento de lado ----------

export interface ConfigAgachamentoLateral extends BaseSintetica {
  reps?: number;
  /** Duração de uma repetição, em segundos. */
  periodo?: number;
  /** Tempo em pé antes da primeira e depois da última repetição. */
  repouso?: number;
  /** Flexão máxima do joelho (°) por lado e repetição (r de 0 em diante). */
  flexao?: (lado: Lado, r: number) => number;
  /** Dorsiflexão máxima (°) por lado e repetição. */
  dorsiflexao?: (lado: Lado, r: number) => number;
}

export interface VerdadeAgachamento {
  duracao: number;
  /** Início, fundo e fim de cada repetição, em segundos. */
  inicio: number[];
  fundo: number[];
  fim: number[];
}

export function verdadeAgachamento(c: object = {}): VerdadeAgachamento {
  const cfg = c as { reps?: number; periodo?: number; repouso?: number };
  const reps = cfg.reps ?? 5, T = cfg.periodo ?? 3, r0 = cfg.repouso ?? 1;
  return {
    duracao: 2 * r0 + reps * T,
    inicio: Array.from({ length: reps }, (_, r) => r0 + r * T),
    fundo: Array.from({ length: reps }, (_, r) => r0 + r * T + T / 2),
    fim: Array.from({ length: reps }, (_, r) => r0 + (r + 1) * T),
  };
}

/** Fase do agachamento no instante t: índice da repetição (−1 em pé) e u de 0 (em pé) a 1 (fundo). */
function faseAgachamento(t: number, reps: number, T: number, r0: number): { r: number; u: number } {
  if (t < r0 || t >= r0 + reps * T) return { r: -1, u: 0 };
  const r = Math.floor((t - r0) / T);
  return { r, u: (1 - Math.cos((2 * Math.PI * (t - r0 - r * T)) / T)) / 2 };
}

export function trilhaAgachamentoLateral(c: ConfigAgachamentoLateral = {}): TrilhaPose {
  const reps = c.reps ?? 5, T = c.periodo ?? 3, r0 = c.repouso ?? 1;
  const flexao = c.flexao ?? (() => 105);
  const dorsi = c.dorsiflexao ?? (() => 25);
  const duracao = verdadeAgachamento(c).duracao;
  const pontosEm = (t: number): PontosMundo => {
    const { r, u } = faseAgachamento(t, reps, T, r0);
    const m: PontosMundo = {};
    const quadris: V[] = [];
    for (const lado of ['D', 'E'] as const) {
      const s = lado.toLowerCase();
      const k = r < 0 ? 0 : flexao(lado, r) * u, a = r < 0 ? 0 : dorsi(lado, r) * u;
      const tornozelo = { x: 0, y: ALTURA_TORNOZELO };
      const joelho = soma(tornozelo, L2, acima(a));
      const quadril = soma(joelho, -L1, abaixo(k - a));
      m[`tornozelo_${s}`] = tornozelo; m[`joelho_${s}`] = joelho; m[`quadril_${s}`] = quadril;
      m[`calcanhar_${s}`] = { x: tornozelo.x - PE.atras, y: tornozelo.y - PE.abaixo };
      m[`pe_${s}`] = { x: tornozelo.x + PE.frente, y: tornozelo.y - PE.abaixo };
      quadris.push(quadril);
    }
    const lean = 8 + 22 * u;
    const centro = { x: (quadris[0].x + quadris[1].x) / 2, y: (quadris[0].y + quadris[1].y) / 2 };
    const ombro = soma(centro, LT, acima(lean));
    m.ombro_d = ombro; m.ombro_e = ombro;
    cabecaLateral(m, ombro, lean);
    return m;
  };
  return montarTrilha(padrao(c), duracao, pontosEm, 0.5);
}

/** Valores conhecidos no fundo de uma repetição (por lado), para conferir a análise contra a construção da figura. */
export function verdadeFundoLateral(flexao: number, dorsiflexao: number): { avancoPct: number; profundidadePct: number } {
  const joelhoX = L2 * Math.sin(dorsiflexao * RAD);
  const theta = flexao - dorsiflexao;
  return {
    avancoPct: ((joelhoX - PE.frente) / (PE.frente + PE.atras)) * 100,
    profundidadePct: -Math.cos(theta * RAD) * 100,
  };
}

// ---------- agachamento de frente ----------

export interface ConfigAgachamentoFrontal extends BaseSintetica {
  reps?: number;
  periodo?: number;
  repouso?: number;
  /** Descida do quadril (m) por repetição. */
  descida?: (r: number) => number;
  /** Deslocamento medial do joelho (m) por lado e repetição: positivo = joelho para dentro. */
  medial?: (lado: Lado, r: number) => number;
  /** Deslocamento da pelve (m) por repetição: positivo = para o lado direito do paciente. */
  pelve?: (r: number) => number;
  /** Paciente visto de costas: o lado direito dele fica à direita da imagem. */
  deCostas?: boolean;
}

export function trilhaAgachamentoFrontal(c: ConfigAgachamentoFrontal = {}): TrilhaPose {
  const reps = c.reps ?? 5, T = c.periodo ?? 3, r0 = c.repouso ?? 1;
  const descida = c.descida ?? (() => 0.3);
  const medial = c.medial ?? (() => 0.02);
  const pelve = c.pelve ?? (() => 0);
  const duracao = verdadeAgachamento(c).duracao;
  const ladoDireito = c.deCostas ? 1 : -1;
  const sinalDe = (lado: Lado) => (lado === 'D' ? ladoDireito : -ladoDireito);
  const pontosEm = (t: number): PontosMundo => {
    const { r, u } = faseAgachamento(t, reps, T, r0);
    const m: PontosMundo = {};
    const hy = ALTURA_TORNOZELO + 0.86 - (r < 0 ? 0 : descida(r) * u);
    const deslocPelve = r < 0 ? 0 : ladoDireito * pelve(r) * u;
    for (const lado of ['D', 'E'] as const) {
      const s = lado.toLowerCase(), sg = sinalDe(lado);
      const quadril = { x: sg * 0.1 + deslocPelve, y: hy };
      const tornozelo = { x: sg * 0.15, y: ALTURA_TORNOZELO };
      const para = r < 0 ? 0 : medial(lado, r) * u;
      m[`quadril_${s}`] = quadril;
      m[`tornozelo_${s}`] = tornozelo;
      m[`joelho_${s}`] = { x: (quadril.x + tornozelo.x) / 2 - sg * para, y: (quadril.y + tornozelo.y) / 2 };
      m[`calcanhar_${s}`] = { x: tornozelo.x, y: 0 };
      m[`pe_${s}`] = { x: tornozelo.x + sg * 0.03, y: 0 };
      m[`ombro_${s}`] = { x: sg * 0.19 + deslocPelve, y: hy + LT };
    }
    const cabeca = { x: deslocPelve, y: hy + LT + 0.2 };
    m.nariz = { x: cabeca.x, y: cabeca.y - 0.01 };
    m.orelha_d = { x: cabeca.x + ladoDireito * 0.09, y: cabeca.y };
    m.orelha_e = { x: cabeca.x - ladoDireito * 0.09, y: cabeca.y };
    return m;
  };
  return montarTrilha(padrao(c), duracao, pontosEm, 0.5);
}

// ---------- marcha ----------

export interface ConfigMarcha extends BaseSintetica {
  duracao?: number;
  /** Duração da passada (um pé até o mesmo pé), em segundos. */
  passada?: number;
  /** Fração da passada em apoio, por pé. */
  apoio?: Record<Lado, number>;
  /** Altura do pé no balanço (m), por pé. */
  elevacao?: Record<Lado, number>;
  /** Velocidade do paciente (m/s): define o deslocamento do pé em relação à pelve no apoio. */
  velocidade?: number;
}

export interface VerdadeMarcha {
  eventos: EventoPasso[];
  /** Tempo de apoio verdadeiro (s) por pé. */
  tempoApoio: Record<Lado, number>;
}

const fracao = (x: number) => x - Math.floor(x);

function pernaMarcha(cfg: Required<Pick<ConfigMarcha, 'passada' | 'velocidade'>> & { apoio: Record<Lado, number>; elevacao: Record<Lado, number> }, lado: Lado, t: number, quadril: V): { tornozelo: V; joelho: V } {
  const T = cfg.passada, ps = cfg.apoio[lado];
  const fase = fracao(t / T + (lado === 'E' ? 0.5 : 0));
  const A = (cfg.velocidade * ps * T) / 2;
  let x: number, y = ALTURA_TORNOZELO;
  if (fase < ps) x = A - 2 * A * (fase / ps);
  else {
    const s = (fase - ps) / (1 - ps);
    x = -A + 2 * A * ((1 - Math.cos(Math.PI * s)) / 2);
    y += cfg.elevacao[lado] * Math.sin(Math.PI * s);
  }
  const tornozelo = { x: quadril.x + x, y };
  const dx = tornozelo.x - quadril.x, dy = tornozelo.y - quadril.y;
  const d = Math.min(Math.hypot(dx, dy), (L1 + L2) * 0.999);
  const base = Math.atan2(dy, dx);
  const delta = Math.acos(Math.min(1, Math.max(-1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
  const joelho = { x: quadril.x + L1 * Math.cos(base + delta), y: quadril.y + L1 * Math.sin(base + delta) };
  return { tornozelo, joelho };
}

export function trilhaMarcha(c: ConfigMarcha = {}): TrilhaPose {
  const cfg = {
    passada: c.passada ?? 1.1, velocidade: c.velocidade ?? 1,
    apoio: c.apoio ?? { D: 0.6, E: 0.6 }, elevacao: c.elevacao ?? { D: 0.12, E: 0.12 },
  };
  const quadril = { x: 0, y: 0.88 };
  const pontosEm = (t: number): PontosMundo => {
    const m: PontosMundo = {};
    for (const lado of ['D', 'E'] as const) {
      const s = lado.toLowerCase();
      const { tornozelo, joelho } = pernaMarcha(cfg, lado, t, quadril);
      m[`quadril_${s}`] = quadril; m[`joelho_${s}`] = joelho; m[`tornozelo_${s}`] = tornozelo;
      m[`calcanhar_${s}`] = { x: tornozelo.x - PE.atras, y: tornozelo.y - PE.abaixo };
      m[`pe_${s}`] = { x: tornozelo.x + PE.frente, y: tornozelo.y - PE.abaixo };
    }
    const lean = 5;
    const ombro = soma(quadril, LT, acima(lean));
    m.ombro_d = ombro; m.ombro_e = ombro;
    cabecaLateral(m, ombro, lean);
    return m;
  };
  return montarTrilha(padrao(c), c.duracao ?? 12, pontosEm, 0.5);
}

/**
 * Eventos de contato e saída do pé como o profissional os confirmaria: o contato abre cada passada (fase 0 do pé) e a saída vem
 * ao fim do apoio. Os índices são do quadro mais próximo; `tFino` guarda o instante exato.
 */
export function eventosVerdadeMarcha(c: ConfigMarcha = {}): VerdadeMarcha {
  const T = c.passada ?? 1.1, fps = c.fps ?? 30, dur = c.duracao ?? 12;
  const apoio = c.apoio ?? { D: 0.6, E: 0.6 };
  const eventos: EventoPasso[] = [];
  const nQuadros = Math.floor(dur * fps);
  for (const lado of ['D', 'E'] as const) {
    const desloc = lado === 'E' ? T / 2 : 0;
    for (let k = 0; ; k++) {
      const tc = desloc + k * T, ts = tc + apoio[lado] * T;
      const ic = Math.round(tc * fps), is = Math.round(ts * fps);
      if (ic >= nQuadros) break;
      eventos.push({ id: `${lado}-contato-${ic}`, lado, tipo: 'contato', i: ic, t: ic / fps, sugerido: false, tFino: tc });
      if (is < nQuadros) eventos.push({ id: `${lado}-saida-${is}`, lado, tipo: 'saida', i: is, t: is / fps, sugerido: false, tFino: ts });
    }
  }
  eventos.sort((a, b) => a.i - b.i || (a.lado < b.lado ? -1 : 1));
  return { eventos, tempoApoio: { D: apoio.D * T, E: apoio.E * T } };
}

// ---------- corrida de lado ----------

export interface ConfigCorridaLateral extends BaseSintetica {
  duracao?: number;
  /** Instante do primeiro contato do pé direito, em segundos. */
  inicio?: number;
  /** Duração da passada (um pé até o mesmo pé), em segundos. */
  passada?: number;
  /** Tempo de contato (do contato inicial à saída do pé), em segundos, por pé. */
  tempoContato?: Record<Lado, number>;
  /** Atraso do contato do pé E, em fração da passada, além de meia passada: faz o passo D→E durar diferente do E→D. */
  atrasoE?: number;
  /** Velocidade da esteira (m/s): o quadril fica parado na imagem e o pé apoiado anda para trás com o chão. */
  velocidade?: number;
  /** Flexão do joelho no contato inicial (°), por pé. */
  flexaoContato?: Record<Lado, number>;
  /** Pico de flexão do joelho no apoio (°), por pé, no meio do apoio. Precisa ser maior que a flexão do contato e que 10°. */
  flexaoApoio?: Record<Lado, number>;
  /** Quanto o tornozelo fica à frente do quadril além do ponto padrão (m), por pé; vale no apoio inteiro, então o contato fica mais à frente. */
  avancoDoTornozelo?: Record<Lado, number>;
  /** Ruído (px) dos pontos da perna, do joelho ao pé, por pé; sem isto vale `ruidoPx`. Perda de pontos de um pé: `perdidos`, pelos nomes. */
  ruidoPorPePx?: Partial<Record<Lado, number>>;
  /**
   * Ângulo do pé com o chão no contato (°), por pé: positivo = retropé (ponta acima do calcanhar, que toca o chão primeiro), negativo = antepé
   * (ponta abaixo do calcanhar, que toca o chão primeiro). O pé assenta (0°) até o meio do apoio. Sem isto o pé fica plano o apoio inteiro.
   */
  anguloDoPeNoContato?: Record<Lado, number>;
}

export interface VerdadeCorridaLateral {
  /** Contatos e saídas do pé como o profissional os confirmaria (`sugerido: false`, `tFino` exato), dentro do vídeo. */
  eventos: EventoPasso[];
  /** Tempo de contato (s) por pé. */
  tempoContato: Record<Lado, number>;
}

const SUAVE = (u: number) => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, u)))) / 2;
/** Levantada do tornozelo durante o apoio (m): o calcanhar parte do chão e sobe devagar, como num pé que rola; sem isto o apoio seria um platô exato. */
const LEVANTE_NO_APOIO = 0.02;
const ELEVACAO_NO_BALANCO = 0.4;
const ELEVACAO_DO_QUADRIL_NO_VOO = 0.03;
const FLEXAO_NA_SAIDA = 10;
const FRACAO_PARA_ASSENTAR = 0.5;

const porPe = <T>(valor: Record<Lado, T> | undefined, padrao: T): Record<Lado, T> => valor ?? { D: padrao, E: padrao };

interface ApoioCorrida { lado: Lado; contato: number; saida: number }

function parametrosCorridaLateral(c: ConfigCorridaLateral) {
  const T = c.passada ?? 0.7;
  const tc = porPe(c.tempoContato, 0.22);
  const v = c.velocidade ?? 3;
  const atrasoE = c.atrasoE ?? 0;
  const inicio = c.inicio ?? 0.3;
  if (Math.max(tc.D, tc.E) > T / 2 - 0.05) throw new Error('corrida sintética: o tempo de contato precisa ser menor que meia passada, para haver voo entre os apoios');
  return {
    T, tc, v, inicio, atrasoE,
    kContato: porPe(c.flexaoContato, 15), kApoio: porPe(c.flexaoApoio, 45), avanco: porPe(c.avancoDoTornozelo, 0), anguloPe: porPe(c.anguloDoPeNoContato, 0),
    comeco: { D: inicio, E: inicio + T / 2 + atrasoE * T } as Record<Lado, number>,
  };
}
type ParametrosCorrida = ReturnType<typeof parametrosCorridaLateral>;

/** Apoios (contato e saída) de cada pé que tocam o intervalo [−T, fim], em ordem de contato. */
function apoiosDaCorrida(p: ParametrosCorrida, fim: number): ApoioCorrida[] {
  const apoios: ApoioCorrida[] = [];
  for (const lado of ['D', 'E'] as const) {
    for (let n = -1; p.comeco[lado] + n * p.T < fim; n++) {
      const contato = p.comeco[lado] + n * p.T;
      apoios.push({ lado, contato, saida: contato + p.tc[lado] });
    }
  }
  return apoios.sort((a, b) => a.contato - b.contato);
}

/** Quanto o tornozelo sobe (m), em relação ao pé plano, para o ponto mais baixo do pé (o calcanhar no retropé, a ponta no antepé) ficar no chão com o pé a `phi` rad. */
function levanteDoTornozeloPeloAngulo(phi: number): number {
  if (phi === 0) return 0;
  return (phi > 0 ? PE.atras * Math.sin(phi) : -PE.frente * Math.sin(phi)) + PE.abaixo * (Math.cos(phi) - 1);
}

/** Altura do quadril (m) em que a perna de comprimento 2L, com o tornozelo a `dx` à frente e a `yTornozelo` do chão, fica com a flexão dada. */
function alturaDoQuadril(flexao: number, dx: number, yTornozelo: number): number {
  const d = 2 * L1 * Math.cos((flexao * RAD) / 2);
  if (!(d > Math.abs(dx))) throw new Error(`corrida sintética: a perna não alcança o tornozelo com flexão de ${flexao}° a ${dx.toFixed(2)} m do quadril`);
  return yTornozelo + Math.sqrt(d * d - dx * dx);
}

/**
 * Alturas do quadril que fazem o joelho ter, em cada apoio, a flexão pedida no contato, a do pico no meio do apoio e 10° na saída, com
 * a perna sempre ao alcance do tornozelo. Entre elas a altura varia por cosseno (derivada zero em cada marco) e no voo sobe um pouco.
 */
function marcosDoQuadril(p: ParametrosCorrida, apoios: ApoioCorrida[]): { t: number; y: number }[] {
  const marcos: { t: number; y: number }[] = [];
  apoios.forEach((a, k) => {
    const tc = p.tc[a.lado], off = p.avanco[a.lado], meio = p.v * (tc / 2);
    const noContato = ALTURA_TORNOZELO, naSaida = ALTURA_TORNOZELO + LEVANTE_NO_APOIO;
    const yc = alturaDoQuadril(p.kContato[a.lado], off + meio, noContato + levanteDoTornozeloPeloAngulo(p.anguloPe[a.lado] * RAD));
    const ym = alturaDoQuadril(p.kApoio[a.lado], off, (noContato + naSaida) / 2);
    const ys = alturaDoQuadril(FLEXAO_NA_SAIDA, off - meio, naSaida);
    marcos.push({ t: a.contato, y: yc }, { t: a.contato + tc / 2, y: ym }, { t: a.saida, y: ys });
    const proximo = apoios[k + 1];
    if (proximo) {
      const yProximo = alturaDoQuadril(p.kContato[proximo.lado], p.avanco[proximo.lado] + p.v * (p.tc[proximo.lado] / 2), ALTURA_TORNOZELO);
      marcos.push({ t: (a.saida + proximo.contato) / 2, y: Math.max(ys, yProximo) + ELEVACAO_DO_QUADRIL_NO_VOO });
    }
  });
  return marcos;
}

function alturaNoInstante(marcos: { t: number; y: number }[], t: number): number {
  if (t <= marcos[0].t) return marcos[0].y;
  const ultimo = marcos[marcos.length - 1];
  if (t >= ultimo.t) return ultimo.y;
  let i = 0;
  while (marcos[i + 1].t < t) i++;
  const a = marcos[i], b = marcos[i + 1];
  return a.y + (b.y - a.y) * SUAVE((t - a.t) / (b.t - a.t));
}

/** Tornozelo e ângulo do pé de um pé no instante t, no referencial do quadril (x para a frente do corredor). */
function tornozeloDaCorrida(p: ParametrosCorrida, lado: Lado, t: number): { alvo: V; phi: number } {
  const tc = p.tc[lado], off = p.avanco[lado];
  const n = Math.floor((t - p.comeco[lado]) / p.T);
  const u = t - p.comeco[lado] - n * p.T;
  if (u < tc) {
    const phi = p.anguloPe[lado] * RAD * (1 - SUAVE(u / (tc * FRACAO_PARA_ASSENTAR)));
    return { alvo: { x: off + p.v * (tc / 2 - u), y: ALTURA_TORNOZELO + LEVANTE_NO_APOIO * SUAVE(u / tc) + levanteDoTornozeloPeloAngulo(phi) }, phi };
  }
  const s = (u - tc) / (p.T - tc);
  return {
    alvo: {
      x: off - (p.v * tc) / 2 + p.v * tc * SUAVE(s),
      y: ALTURA_TORNOZELO + LEVANTE_NO_APOIO * (1 - SUAVE(s)) + ELEVACAO_NO_BALANCO * Math.sin(Math.PI * s),
    },
    phi: -0.35 * Math.sin(Math.PI * s),
  };
}

/** Joelho e tornozelo de uma perna de dois segmentos iguais, do quadril em (0, yQuadril) até o tornozelo-alvo. */
function pernaPorCinematicaInversa(yQuadril: number, alvo: V): { joelho: V; tornozelo: V } {
  const dx = alvo.x, dy = alvo.y - yQuadril;
  const d = Math.min(Math.hypot(dx, dy), (L1 + L2) * 0.999);
  const gama = Math.atan2(dx, -dy);
  const delta = Math.acos(Math.min(1, Math.max(-1, d / (2 * L1))));
  const interno = Math.acos(Math.min(1, Math.max(-1, (2 * L1 * L1 - d * d) / (2 * L1 * L1))));
  const theta = gama + delta, flexao = Math.PI - interno;
  const joelho = { x: L1 * Math.sin(theta), y: yQuadril - L1 * Math.cos(theta) };
  const psi = theta - flexao;
  return { joelho, tornozelo: { x: joelho.x + L2 * Math.sin(psi), y: joelho.y - L2 * Math.cos(psi) } };
}

/**
 * Corrida em esteira vista de lado, com o quadril parado na imagem. O pé apoiado fica no chão e anda para trás com a esteira; no balanço
 * o calcanhar sobe. Contato e saída acontecem nos instantes conhecidos de `verdadeCorridaLateral`: no contato o calcanhar toca o chão e
 * na saída o joelho está no ponto de menor flexão antes do balanço. O quadril sobe e desce para o joelho ter a flexão pedida em cada pé.
 */
export function gerarCorridaLateral(c: ConfigCorridaLateral = {}): TrilhaPose {
  const p = parametrosCorridaLateral(c);
  const base = { ...padrao(c), fps: c.fps ?? 120 };
  const duracao = c.duracao ?? 10;
  const marcos = marcosDoQuadril(p, apoiosDaCorrida(p, duracao + p.T));
  const pontosEm = (t: number): PontosMundo => {
    const m: PontosMundo = {};
    const quadril = { x: 0, y: alturaNoInstante(marcos, t) };
    for (const lado of ['D', 'E'] as const) {
      const s = lado.toLowerCase();
      const { alvo, phi } = tornozeloDaCorrida(p, lado, t);
      const { joelho, tornozelo } = pernaPorCinematicaInversa(quadril.y, alvo);
      const dir = { x: Math.cos(phi), y: Math.sin(phi) }, perp = { x: -dir.y, y: dir.x };
      m[`quadril_${s}`] = quadril; m[`joelho_${s}`] = joelho; m[`tornozelo_${s}`] = tornozelo;
      m[`calcanhar_${s}`] = soma(soma(tornozelo, -PE.atras, dir), -PE.abaixo, perp);
      m[`pe_${s}`] = soma(soma(tornozelo, PE.frente, dir), -PE.abaixo, perp);
    }
    const lean = 8 + Math.sin((2 * Math.PI * t) / (p.T / 2));
    const ombro = soma(quadril, LT, acima(lean));
    m.ombro_d = ombro; m.ombro_e = ombro;
    cabecaLateral(m, ombro, lean);
    return m;
  };
  const ruidoPorPe = c.ruidoPorPePx;
  const ruidoDoPonto = (nome: string): number => {
    const lado = /^(?:joelho|tornozelo|calcanhar|pe)_([de])$/.exec(nome)?.[1];
    if (lado === 'd') return ruidoPorPe?.D ?? base.ruidoPx;
    if (lado === 'e') return ruidoPorPe?.E ?? base.ruidoPx;
    return base.ruidoPx;
  };
  return montarTrilha(base, duracao, pontosEm, 0.5, ruidoDoPonto);
}

/** Contatos e saídas conhecidos da mesma configuração de `gerarCorridaLateral`, com o instante exato em `tFino` e o quadro mais próximo em `i`. */
export function verdadeCorridaLateral(c: ConfigCorridaLateral = {}): VerdadeCorridaLateral {
  const p = parametrosCorridaLateral(c);
  const fps = c.fps ?? 120, duracao = c.duracao ?? 10;
  const nQuadros = Math.floor(duracao * fps);
  const eventos: EventoPasso[] = [];
  for (const a of apoiosDaCorrida(p, duracao)) {
    for (const [tipo, t] of [['contato', a.contato], ['saida', a.saida]] as const) {
      const i = Math.round(t * fps);
      if (t >= 0 && i < nQuadros) eventos.push({ id: `${a.lado}-${tipo}-${i}`, lado: a.lado, tipo, i, t: i / fps, sugerido: false, tFino: t });
    }
  }
  eventos.sort((a, b) => a.i - b.i || (a.lado < b.lado ? -1 : 1));
  return { eventos, tempoContato: p.tc };
}
