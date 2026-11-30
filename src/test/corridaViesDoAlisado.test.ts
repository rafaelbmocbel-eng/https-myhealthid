import { describe, expect, it } from 'vitest';
import { analisarMovimento } from '../lib/angular/movimento/analisarMovimento';
import { mediana } from '../lib/angular/movimento/estatistica';
import { formulaDaIncerteza, lidaNoInstanteDeUmEvento, protocoloDo, somaErroDoInstanteDoEvento } from '../lib/angular/movimento/protocolos';
import { montarLaudo } from '../lib/angular/movimento/laudo';
import { aleatorio } from '../lib/angular/video/figuraSintetica';
import type { AnaliseMovimento, DefMedidaRepeticao, MedidaPorRepeticao, Protocolo } from '../lib/angular/movimento/tipos';
import { anguloJoelho, anguloTibia, angulosPorQuadro, grausDaSerie, type DefinicaoAngulo } from '../lib/angular/video/angulos';
import type { EventoPasso } from '../lib/angular/video/eventos';
import type { Lado, PontoPose, TrilhaPose } from '../lib/angular/video/tipos';
import { contexto } from './movimentoLaudoFixtures';
import { gerarCorridaLateral, trilhaAgachamentoFrontal, trilhaAgachamentoLateral, trilhaMarcha, verdadeCorridaLateral, type ConfigCorridaLateral } from './movimentoMotorSintetico';

/*
 * Opção B para o viés do valor lido no contato (decisão do dono): o valor lido sai da série suavizada, que arredonda a quina do contato; a incerteza das
 * medidas lidas num instante de evento soma, em quadratura, v = a mediana, entre as passadas do pé, de |valor bruto − valor suavizado| no quadro do evento.
 * Os testes mostram que (a) o intervalo passa a cobrir o valor da figura nas quinas fortes, (b) não fica largo à toa sem quina, (c) a marcha e o agachamento
 * ficam idênticos ao HEAD e (d) o método do laudo diz que o valor lido sai alisado e que a incerteza inclui o viés. Nada aqui é dado clínico.
 */

const p = protocoloDo('corrida_lateral');
const comoMarcha = (x: Protocolo): Protocolo => ({ ...x, passadas: { ...(x.passadas as NonNullable<Protocolo['passadas']>), eventos: 'marcha' } });
const MEDIDAS_DO_CONTATO = ['flexao_joelho_contato', 'angulo_tibia_contato', 'excursao_joelho_apoio'];

const analisar = (c: ConfigCorridaLateral, opcoes: Parameters<typeof analisarMovimento>[2] = {}, protocolo: Protocolo = p): AnaliseMovimento =>
  analisarMovimento(protocolo, gerarCorridaLateral(c), { eventos: verdadeCorridaLateral(c).eventos, ...opcoes });

const medida = (a: AnaliseMovimento, id: string): MedidaPorRepeticao => a.medidas.find((x) => x.def.id === id) as MedidaPorRepeticao;
const u = (a: AnaliseMovimento, id: string, lado: Lado | 'unico'): number => medida(a, id).incerteza[lado] as number;

/** O valor que a figura tem no quadro de cada evento, sem ruído e sem suavizar: a verdade de cada passada. */
const verdadeDoQuadro = (c: ConfigCorridaLateral): AnaliseMovimento => analisar({ ...c, ruidoPx: 0 }, { suavizacaoS: 0 });

/** v do pé: a mediana, entre as passadas completas do pé, de |bruto − suavizado| no quadro do contato, na série de uma articulação. */
function vivesDoPe(a: AnaliseMovimento, trilha: TrilhaPose, def: DefinicaoAngulo, lado: Lado): number {
  const bruto = grausDaSerie(angulosPorQuadro(trilha, def, { direcao: a.direcao }));
  const suave = a.series[def.id].map((x) => x.graus);
  const difs = a.repeticoes.filter((r) => r.lado === lado && !r.sinalizadores.includes('incompleta')).map((r) => Math.abs((bruto[r.inicioI] as number) - (suave[r.inicioI] as number)));
  return mediana(difs) as number;
}

/** d do pé, pela definição do método: o maior |valor no instante deslocado − valor no instante| (série suavizada, reta entre quadros), mediana das passadas. */
function erroDoInstanteDoPe(a: AnaliseMovimento, defId: string, lado: Lado, quadroS: number, erroS: number): number {
  const suave = a.series[defId].map((x) => x.graus as number);
  const meia = erroS / quadroS;
  const em = (i0: number, j: number): number => {
    const i = Math.floor(i0 + j), f = i0 + j - i;
    return f === 0 ? suave[i] : suave[i] + (suave[i + 1] - suave[i]) * f;
  };
  const porPassada = a.repeticoes.filter((r) => r.lado === lado && !r.sinalizadores.includes('incompleta')).map((r) => {
    const passos = [-meia, ...Array.from({ length: 2 * Math.floor(meia) + 1 }, (_, k) => k - Math.floor(meia)), meia];
    return Math.max(...passos.map((j) => Math.abs(em(r.inicioI, j) - suave[r.inicioI])));
  });
  return mediana(porPassada) as number;
}

const DEF_JOELHO = { D: anguloJoelho('D'), E: anguloJoelho('E') };
const DEF_TIBIA = { D: anguloTibia('D'), E: anguloTibia('E') };

// ---------- trilha plana: joelho com valor conhecido por pé e por quadro, sem quina nenhuma ----------

const PPM = 1080 / 2.2;
const COXA_M = 0.45;
const RAD = Math.PI / 180;
const FPS = 120;

interface PlanaConfig { fps?: number; duracao?: number; joelho: (lado: Lado, i: number) => number; ruidoPx?: number; semente?: number }

function trilhaPlana(c: PlanaConfig): TrilhaPose {
  const fps = c.fps ?? FPS, n = Math.floor((c.duracao ?? 10) * fps);
  const rnd = aleatorio(c.semente ?? 1);
  const g = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.732 * (c.ruidoPx ?? 0);
  const quadros = Array.from({ length: n }, (_, i) => {
    const pontos: Record<string, PontoPose> = {};
    for (const lado of ['D', 'E'] as const) {
      const s = lado.toLowerCase(), k = c.joelho(lado, i) * RAD;
      const quadril = { x: 960, y: 400 }, joelho = { x: 960, y: 400 + COXA_M * PPM };
      const tornozelo = { x: joelho.x - COXA_M * PPM * Math.sin(k), y: joelho.y + COXA_M * PPM * Math.cos(k) };
      const poe = (nome: string, x: number, y: number) => { pontos[nome] = { x: x + g(), y: y + g(), conf: 0.95 }; };
      poe(`quadril_${s}`, quadril.x, quadril.y); poe(`joelho_${s}`, joelho.x, joelho.y); poe(`tornozelo_${s}`, tornozelo.x, tornozelo.y);
      poe(`calcanhar_${s}`, tornozelo.x - 0.06 * PPM, tornozelo.y + 0.08 * PPM); poe(`pe_${s}`, tornozelo.x + 0.17 * PPM, tornozelo.y + 0.08 * PPM);
      poe(`ombro_${s}`, quadril.x, quadril.y - 0.5 * PPM);
    }
    return { i, t: i / fps, pontos };
  });
  return { fps, largura: 1920, altura: 1080, quadros };
}

/** Cada contato abre uma passada do pé; a saída vem 0,22 s depois. D contata em 0,5 + 0,7 k e E em 0,85 + 0,7 k. */
function eventosDaPlana(fps = FPS, duracao = 10): EventoPasso[] {
  const evs: EventoPasso[] = [];
  for (const [lado, inicio] of [['D', 0.5], ['E', 0.85]] as const) {
    for (let tc = inicio; tc + 0.22 < duracao - 0.3; tc += 0.7) {
      for (const [tipo, t] of [['contato', tc], ['saida', tc + 0.22]] as const) {
        const i = Math.round(t * fps);
        evs.push({ id: `${lado}-${tipo}-${i}`, lado, tipo, i, t: i / fps, tFino: t, sugerido: false });
      }
    }
  }
  return evs.sort((a, b) => a.i - b.i);
}
const quadrosDoContato = (lado: Lado): Set<number> => new Set(eventosDaPlana().filter((e) => e.lado === lado && e.tipo === 'contato').map((e) => e.i));

const analisarPlana = (c: PlanaConfig, protocolo: Protocolo = p, opcoes: Parameters<typeof analisarMovimento>[2] = {}): AnaliseMovimento =>
  analisarMovimento(protocolo, trilhaPlana(c), { eventos: eventosDaPlana(c.fps ?? FPS, c.duracao ?? 10), ...opcoes });

// ---------- (a) cobre o valor verdadeiro nas quinas fortes ----------

describe('(a) o intervalo informado cobre o valor da figura nas quinas fortes', () => {
  const configs: { fps: number; kc: number; ruidoPx: number }[] = [];
  for (const fps of [30, 60, 120]) for (const kc of [10, 15, 25]) for (const ruidoPx of [0, 1, 2]) configs.push({ fps, kc, ruidoPx });

  it.each(configs)('a $fps q/s, flexão no contato de $kc° e ruído de $ruidoPx px: cobertura de joelho, tíbia e excursão', ({ fps, kc, ruidoPx }) => {
    const sementes = ruidoPx === 0 ? [1] : [1, 2, 3];
    let dentro = 0, total = 0;
    for (const semente of sementes) {
      const c: ConfigCorridaLateral = { fps, flexaoContato: { D: kc, E: kc }, ruidoPx, semente };
      const lido = analisar(c), verdade = verdadeDoQuadro(c);
      for (const id of MEDIDAS_DO_CONTATO) {
        for (const lado of ['D', 'E'] as const) {
          const incert = u(lido, id, lado);
          (medida(lido, id).valores[lado] ?? []).forEach((x, k) => {
            const t = medida(verdade, id).valores[lado]?.[k];
            if (x === null || t === null || t === undefined) return;
            total++;
            if (Math.abs(x - t) <= incert) dentro++;
          });
        }
      }
    }
    expect(total).toBeGreaterThan(60);
    expect(dentro / total, `${dentro} de ${total}`).toBeGreaterThanOrEqual(ruidoPx === 0 ? 1 : 0.98);
  });

  it('a 120 q/s sem o termo v o intervalo não cobria: raiz(u_total² − v²) fica abaixo do erro de leitura, e com v cobre, em cada passada, nos três valores do contato', () => {
    for (const kc of [10, 15, 25]) {
      const c: ConfigCorridaLateral = { flexaoContato: { D: kc, E: kc } };
      const trilha = gerarCorridaLateral(c);
      const lido = analisar(c), verdade = verdadeDoQuadro(c);
      for (const [id, defs] of [['flexao_joelho_contato', DEF_JOELHO], ['angulo_tibia_contato', DEF_TIBIA]] as const) {
        for (const lado of ['D', 'E'] as const) {
          const v = vivesDoPe(lido, trilha, defs[lado], lado);
          expect(v, `${id} contato ${kc}°`).toBeGreaterThan(3);
          const uTotal = u(lido, id, lado), uSemV = Math.sqrt(uTotal ** 2 - v ** 2);
          (medida(lido, id).valores[lado] ?? []).forEach((x, k) => {
            const t = medida(verdade, id).valores[lado]?.[k];
            if (x === null || t === null || t === undefined) return;
            const erro = Math.abs(x - t);
            expect(erro, `${id} ${lado} passada ${k + 1}`).toBeGreaterThan(uSemV);
            expect(erro, `${id} ${lado} passada ${k + 1}`).toBeLessThanOrEqual(uTotal);
          });
        }
      }
    }
  });

  it('joelho de 15° verdadeiros no contato (120 q/s, sem ruído): lido alisado em 26,9° com incerteza de 15,1°, que cobre; sem v era 9,2° e não cobria', () => {
    const c: ConfigCorridaLateral = {};
    const trilha = gerarCorridaLateral(c);
    const a = analisar(c);
    const lido = a.resumos.flexao_joelho_contato.D?.media as number;
    expect(lido).toBeGreaterThan(26.5);
    expect(lido).toBeLessThan(27.5);
    const uTotal = u(a, 'flexao_joelho_contato', 'D');
    const v = vivesDoPe(a, trilha, DEF_JOELHO.D, 'D');
    const uSemV = Math.sqrt(uTotal ** 2 - v ** 2);
    expect(uSemV).toBeGreaterThan(9);
    expect(uSemV).toBeLessThan(9.5);
    expect(uTotal).toBeGreaterThan(14.8);
    expect(uTotal).toBeLessThan(15.4);
    expect(Math.abs(lido - 15)).toBeGreaterThan(uSemV);
    expect(Math.abs(lido - 15)).toBeLessThanOrEqual(uTotal);
    expect(v).toBeCloseTo(Math.abs(lido - 15), 1);
    const marcha = analisar({}, {}, comoMarcha(p));
    expect(u(marcha, 'flexao_joelho_contato', 'D')).toBeGreaterThan(6.4);
    expect(u(marcha, 'flexao_joelho_contato', 'D')).toBeLessThan(6.9);
    expect(Math.abs(lido - 15)).toBeGreaterThan(u(marcha, 'flexao_joelho_contato', 'D'));
  });

  it('a tíbia de 14,2° verdadeiros no contato: lida em 7,5° com incerteza de 8,1°, que cobre; sem v era 4,5° e não cobria', () => {
    const c: ConfigCorridaLateral = {};
    const trilha = gerarCorridaLateral(c);
    const a = analisar(c), verdade = verdadeDoQuadro(c);
    const lido = a.resumos.angulo_tibia_contato.D?.media as number;
    const real = verdade.resumos.angulo_tibia_contato.D?.media as number;
    expect(real).toBeCloseTo(14.2, 1);
    expect(lido).toBeGreaterThan(7);
    expect(lido).toBeLessThan(8);
    const uTotal = u(a, 'angulo_tibia_contato', 'D');
    const uSemV = Math.sqrt(uTotal ** 2 - vivesDoPe(a, trilha, DEF_TIBIA.D, 'D') ** 2);
    expect(uSemV).toBeGreaterThan(4.3);
    expect(uSemV).toBeLessThan(4.7);
    expect(Math.abs(lido - real)).toBeGreaterThan(uSemV);
    expect(Math.abs(lido - real)).toBeLessThanOrEqual(uTotal);
  });

  it('o valor lido não muda: a opção B só alarga o intervalo, o número do laudo continua o da série suavizada', () => {
    const corrida = analisar({}), marcha = analisar({}, {}, comoMarcha(p));
    for (const m of p.medidas) {
      for (const lado of m.porLado ? (['D', 'E'] as const) : (['unico'] as const)) {
        expect(corrida.resumos[m.id][lado]?.media, `${m.id}/${lado}`).toBe(marcha.resumos[m.id][lado]?.media);
      }
    }
  });
});

// ---------- (b) não fica largo à toa ----------

describe('(b) sem quina o termo quase não alarga a incerteza', () => {
  const plana = (lado: Lado, i: number): number => { void lado; void i; return 30; };

  it('joelho constante com ruído de 1 e de 2 px, a 30, 60 e 120 q/s (8 sementes): v só alarga a incerteza em cerca de 5%, e em no máximo 20% (ruído de um quadro, sem quina)', () => {
    for (const fps of [30, 60, 120]) {
      for (const ruidoPx of [1, 2]) {
        const razoes: number[] = [];
        for (const semente of [1, 2, 3, 4, 5, 6, 7, 8]) {
          const c: PlanaConfig = { fps, joelho: plana, ruidoPx, semente };
          const trilha = trilhaPlana(c);
          const corrida = analisarPlana(c), marcha = analisarPlana(c, comoMarcha(p));
          for (const lado of ['D', 'E'] as const) {
            const d = erroDoInstanteDoPe(corrida, `joelho_${lado.toLowerCase()}`, lado, 1 / fps, Math.max(2 / fps, 0.02));
            const v = vivesDoPe(corrida, trilha, DEF_JOELHO[lado], lado);
            const semV = Math.hypot(u(marcha, 'flexao_joelho_contato', lado), d);
            expect(u(corrida, 'flexao_joelho_contato', lado) ** 2, `${fps} q/s ${ruidoPx} px sem. ${semente} ${lado}`).toBeCloseTo(semV ** 2 + v ** 2, 6);
            razoes.push(u(corrida, 'flexao_joelho_contato', lado) / semV);
          }
        }
        const media = razoes.reduce((x, y) => x + y, 0) / razoes.length;
        expect(Math.min(...razoes), `${fps} q/s ${ruidoPx} px`).toBeGreaterThanOrEqual(1);
        expect(media, `${fps} q/s ${ruidoPx} px`).toBeLessThan(1.08);
        expect(Math.max(...razoes), `${fps} q/s ${ruidoPx} px`).toBeLessThan(1.2);
      }
    }
  });

  it('na figura com quina forte (120 q/s) a incerteza cresce bem mais: a razão passa de 1,4, ou seja, o termo responde ao que mede', () => {
    for (const kc of [10, 15, 25]) {
      const c: ConfigCorridaLateral = { flexaoContato: { D: kc, E: kc } };
      const corrida = analisar(c), marcha = analisar(c, {}, comoMarcha(p));
      expect(u(corrida, 'flexao_joelho_contato', 'D') / u(marcha, 'flexao_joelho_contato', 'D'), `contato ${kc}°`).toBeGreaterThan(1.4);
    }
  });

  it('joelho constante e sem ruído: nada é somado, e a incerteza é o piso do último dígito (0,1°)', () => {
    const a = analisarPlana({ joelho: plana });
    for (const id of ['flexao_joelho_contato', 'angulo_tibia_contato', 'excursao_joelho_apoio']) {
      expect(u(a, id, 'D'), id).toBeCloseTo(0.1, 9);
      expect(u(a, id, 'E'), id).toBeCloseTo(0.1, 9);
    }
  });

  it('o ruído de 1 px em 8 sementes a 120 q/s: a incerteza da corrida, com d e v, fica entre 1,0 e 1,25 vez a do mesmo vídeo lido como marcha', () => {
    const razoes: number[] = [];
    for (const semente of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const c: PlanaConfig = { joelho: plana, ruidoPx: 1, semente };
      const corrida = analisarPlana(c), marcha = analisarPlana(c, comoMarcha(p));
      for (const lado of ['D', 'E'] as const) razoes.push(u(corrida, 'flexao_joelho_contato', lado) / u(marcha, 'flexao_joelho_contato', lado));
    }
    expect(Math.min(...razoes)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...razoes)).toBeLessThan(1.25);
  });
});

// ---------- a conta: u_total² = u² + d² + v², com a mediana das passadas do pé ----------

describe('a conta do método: raiz(u² + d² + v²), com d e v em mediana das passadas do pé', () => {
  const SPIKE = 8;
  const comSpike = (quadros: { D?: Set<number>; E?: Set<number> }, delta = SPIKE) => (lado: Lado, i: number): number => 30 + (quadros[lado]?.has(i) ? delta : 0);
  const todosD = quadrosDoContato('D'), todosE = quadrosDoContato('E');

  it('com um valor bruto fora do lugar no quadro do contato em todas as passadas do pé D: u_total² = u² + d² + v², com d e v calculados à parte', () => {
    const c: PlanaConfig = { joelho: comSpike({ D: todosD }) };
    const trilha = trilhaPlana(c);
    const corrida = analisarPlana(c), marcha = analisarPlana(c, comoMarcha(p));
    const v = vivesDoPe(corrida, trilha, DEF_JOELHO.D, 'D');
    const d = erroDoInstanteDoPe(corrida, 'joelho_d', 'D', 1 / FPS, 0.02);
    expect(v).toBeGreaterThan(5);
    expect(d).toBeGreaterThan(0.1);
    expect(u(corrida, 'flexao_joelho_contato', 'D') ** 2).toBeCloseTo(u(marcha, 'flexao_joelho_contato', 'D') ** 2 + d ** 2 + v ** 2, 6);
    expect(u(corrida, 'flexao_joelho_contato', 'D')).toBeLessThan(u(marcha, 'flexao_joelho_contato', 'D') + d + v);
    expect(u(corrida, 'flexao_joelho_contato', 'E')).toBeCloseTo(u(marcha, 'flexao_joelho_contato', 'E'), 9);
  });

  it('o sinal do desvio não importa: um vale e um pico no quadro do contato dão a mesma incerteza', () => {
    const pico = analisarPlana({ joelho: comSpike({ D: todosD }, SPIKE) }), vale = analisarPlana({ joelho: comSpike({ D: todosD }, -SPIKE) });
    const marcha = analisarPlana({ joelho: comSpike({ D: todosD }, -SPIKE) }, comoMarcha(p));
    expect(u(vale, 'flexao_joelho_contato', 'D')).toBeGreaterThan(u(marcha, 'flexao_joelho_contato', 'D') + 1);
    expect(u(vale, 'flexao_joelho_contato', 'D')).toBeCloseTo(u(pico, 'flexao_joelho_contato', 'D'), 1);
  });

  it('a mediana das passadas: um desvio em uma passada de 13 não muda a incerteza do pé (média ou máximo mudariam)', () => {
    const uma = new Set([[...todosD][4]]);
    const corrida = analisarPlana({ joelho: comSpike({ D: uma }) }), marcha = analisarPlana({ joelho: comSpike({ D: uma }) }, comoMarcha(p));
    expect(u(corrida, 'flexao_joelho_contato', 'D')).toBeCloseTo(u(marcha, 'flexao_joelho_contato', 'D'), 9);
  });

  it('só o pé da medida entra: desvios no quadro do contato do pé E, na série do joelho D, não mudam a incerteza do pé D', () => {
    const c: PlanaConfig = { joelho: comSpike({ D: todosE }) };
    const corrida = analisarPlana(c), marcha = analisarPlana(c, comoMarcha(p));
    expect(u(corrida, 'flexao_joelho_contato', 'D')).toBeCloseTo(u(marcha, 'flexao_joelho_contato', 'D'), 9);
    expect(u(corrida, 'flexao_joelho_contato', 'E')).toBeCloseTo(u(marcha, 'flexao_joelho_contato', 'E'), 9);
  });

  it('só as passadas completas entram: passada sem a saída do pé (incompleta) não conta, mesmo com o desvio no contato dela', () => {
    const c: PlanaConfig = { joelho: comSpike({ D: todosD }) };
    const trilha = trilhaPlana(c);
    const sem = eventosDaPlana().filter((e) => !(e.lado === 'D' && e.tipo === 'saida'));
    const corrida = analisarMovimento(p, trilha, { eventos: sem });
    expect(corrida.repeticoes.filter((r) => r.lado === 'D' && !r.sinalizadores.includes('incompleta'))).toEqual([]);
    expect(medida(corrida, 'flexao_joelho_contato').valores.D?.every((x) => x === null)).toBe(true);
  });

  it('sem valor bruto no quadro do evento (o ponto sumiu um quadro) a passada não conta para o termo, e a incerteza fica menor que com o valor bruto lá', () => {
    const c: ConfigCorridaLateral = {};
    const eventos = verdadeCorridaLateral(c).eventos;
    const frames = new Set(eventos.filter((e) => e.lado === 'D' && e.tipo === 'contato').map((e) => e.i));
    const comLacuna = analisar({ ...c, perdidos: (i) => (frames.has(i) ? ['joelho_d'] : []) });
    const normal = analisar(c);
    expect(u(comLacuna, 'flexao_joelho_contato', 'D')).toBeLessThan(0.85 * u(normal, 'flexao_joelho_contato', 'D'));
    expect(u(comLacuna, 'flexao_joelho_contato', 'E')).toBeCloseTo(u(normal, 'flexao_joelho_contato', 'E'), 6);
    expect(medida(comLacuna, 'flexao_joelho_contato').valores.D?.filter((x) => x !== null).length).toBeGreaterThan(8);
  });

  it('sem suavização (valor lido = bruto) o viés é zero: u_total² = u² + d², e a incerteza é a do erro do instante', () => {
    const c: ConfigCorridaLateral = {};
    const trilha = gerarCorridaLateral(c);
    const corrida = analisar(c, { suavizacaoS: 0 }), marcha = analisar(c, { suavizacaoS: 0 }, comoMarcha(p));
    expect(vivesDoPe(corrida, trilha, DEF_JOELHO.D, 'D')).toBe(0);
    const d = erroDoInstanteDoPe(corrida, 'joelho_d', 'D', 1 / FPS, 0.02);
    expect(u(corrida, 'flexao_joelho_contato', 'D') ** 2).toBeCloseTo(u(marcha, 'flexao_joelho_contato', 'D') ** 2 + d ** 2, 6);
  });

  it('a excursão a partir do contato leva o mesmo termo que o valor no contato, e o pico, a mínima e a amplitude não levam nenhum', () => {
    const c: ConfigCorridaLateral = {};
    const corrida = analisar(c), marcha = analisar(c, {}, comoMarcha(p));
    for (const m of p.medidas) {
      const lidaNoEvento = lidaNoInstanteDeUmEvento(m);
      for (const lado of m.porLado ? (['D', 'E'] as const) : (['unico'] as const)) {
        if (lidaNoEvento) expect(u(corrida, m.id, lado), `${m.id}/${lado}`).toBeGreaterThan(u(marcha, m.id, lado));
        else expect(u(corrida, m.id, lado), `${m.id}/${lado}`).toBe(u(marcha, m.id, lado));
      }
    }
    expect(p.medidas.filter(lidaNoInstanteDeUmEvento).map((m) => m.id)).toEqual([
      'inclinacao_tronco_contato', 'flexao_quadril_contato', 'flexao_joelho_contato', 'excursao_joelho_apoio', 'angulo_tibia_contato', 'dorsiflexao_contato', 'angulo_pe_contato', 'posicao_tornozelo_contato',
    ]);
  });

  it('limite dito: o pico de extensão e a amplitude do quadril (extremo perto da saída do pé) não têm o termo, e a incerteza não cobre o valor alisado', () => {
    const c: ConfigCorridaLateral = {};
    const lido = analisar(c), verdade = verdadeDoQuadro(c);
    for (const id of ['extensao_quadril_apoio', 'amplitude_quadril']) {
      const erro = Math.abs((medida(lido, id).valores.D?.find((x) => x !== null) as number) - (medida(verdade, id).valores.D?.find((x) => x !== null) as number));
      expect(erro, id).toBeGreaterThan(u(lido, id, 'D'));
    }
    const limitacao = (p.achados.find((a) => a.chave === 'assimetria_extensao_quadril_corrida')?.limitacoes ?? []).join(' ');
    expect(limitacao).toContain('a incerteza informada para essas duas medidas não inclui essa diferença');
  });
});

// ---------- (c) marcha e agachamento idênticos ao HEAD ----------

/** Incerteza e média de cada medida, de uma análise feita no HEAD (d99e3ba3) com os mesmos geradores: o termo novo não pode mudar nenhum número. */
const DO_HEAD: Record<string, Record<string, Record<string, [number | null, number | null]>>> = {
  marcha: {
    tempo_apoio: { D: [0.0333333333333, 0.669086823386], E: [0.0333333333333, 0.780951889255] },
    flexao_joelho_pico_balanco: { D: [2.18324102566, 81.9554804064], E: [2.7392634, 81.5016295044] },
    amplitude_quadril: { D: [2.05064093217, 53.7273826245], E: [1.85917672897, 64.6669844753] },
    inclinacao_tronco_media: { unico: [0.756995767785, 4.92547803317] },
    duracao_passada: { D: [0.0333333333333, 1.1007474877], E: [0.0333333333333, 1.10039622704] },
  },
  agachamentoLateral: {
    flexao_joelho_max: { D: [2.23009758929, 108.810366261], E: [1.94606103844, 96.3677230357] },
    flexao_quadril_max: { D: [1.70812179321, 112.262823392], E: [2.17897339639, 102.835928142] },
    dorsiflexao_max: { D: [2.49315090272, 26.4487221048], E: [2.60827193797, 26.5619426778] },
    inclinacao_tronco_fundo: { unico: [0.711362051888, 29.9378115014] },
    avanco_joelho_fundo: { D: [4.5748812911, 9.2017948017], E: [4.09346804804, 7.70353519955] },
    profundidade_quadril: { unico: [1.69659307184, -22.6904921442] },
    duracao_repeticao: { unico: [0.0666666666667, 2.60666666667] },
  },
  agachamentoFrontal: {
    valgo_joelho_max: { D: [2.3903588961, 29.1256122224], E: [4.61115552261, 5.33521779205] },
    desvio_lateral_pelve_fundo: { unico: [2.50719650445, -0.305379393082] },
    descida_pelve: { unico: [0.895810950271, 34.1419949442] },
    duracao_repeticao: { unico: [0.0666666666667, 2.61333333333] },
  },
};

describe('(c) marcha e agachamento ficam idênticos ao HEAD', () => {
  const casos: Record<string, () => AnaliseMovimento> = {
    marcha: () => analisarMovimento('marcha_lateral', trilhaMarcha({ ruidoPx: 1, semente: 3, duracao: 12, apoio: { D: 0.58, E: 0.7 } })),
    agachamentoLateral: () => analisarMovimento('agachamento_lateral', trilhaAgachamentoLateral({ ruidoPx: 1, semente: 2, flexao: (l) => (l === 'D' ? 108 : 96) })),
    agachamentoFrontal: () => analisarMovimento('agachamento_frontal', trilhaAgachamentoFrontal({ ruidoPx: 1, semente: 9, medial: (l) => (l === 'D' ? 0.07 : 0.01) })),
  };

  it.each(Object.keys(casos))('%s: a incerteza e a média de cada medida são as do HEAD, nos 12 algarismos que o HEAD registrou', (caso) => {
    const a = casos[caso]();
    const esperado = DO_HEAD[caso];
    expect(a.medidas.map((m) => m.def.id)).toEqual(Object.keys(esperado));
    for (const m of a.medidas) {
      for (const [lado, [uHead, mediaHead]] of Object.entries(esperado[m.def.id])) {
        expect(Number(((m.incerteza as Record<string, number | null>)[lado] as number).toPrecision(12)), `${m.def.id}/${lado} incerteza`).toBe(uHead);
        expect(Number((a.resumos[m.def.id][lado as Lado]?.media as number).toPrecision(12)), `${m.def.id}/${lado} média`).toBe(mediaHead);
      }
    }
  });

  it('o termo só vale para protocolo com passadas diferente de marcha', () => {
    expect(somaErroDoInstanteDoEvento(protocoloDo('marcha_lateral'))).toBe(false);
    expect(somaErroDoInstanteDoEvento(protocoloDo('agachamento_lateral'))).toBe(false);
    expect(somaErroDoInstanteDoEvento(protocoloDo('agachamento_frontal'))).toBe(false);
    expect(somaErroDoInstanteDoEvento(p)).toBe(true);
    expect(somaErroDoInstanteDoEvento(comoMarcha(p))).toBe(false);
  });

  it('uma medida de marcha lida no instante do evento (valor no marco) continua só com o resíduo', () => {
    const doContato: DefMedidaRepeticao = { ...(p.medidas.find((m) => m.id === 'flexao_joelho_contato') as DefMedidaRepeticao) };
    const eventosDaMarcha = { ...p, medidas: [doContato], achados: [], passadas: { ...(p.passadas as NonNullable<Protocolo['passadas']>), eventos: 'marcha' as const } };
    const c: ConfigCorridaLateral = {};
    const a = analisar(c, {}, eventosDaMarcha);
    const corrida = analisar(c, {}, { ...p, medidas: [doContato], achados: [] });
    expect(u(corrida, 'flexao_joelho_contato', 'D')).toBeGreaterThan(1.5 * u(a, 'flexao_joelho_contato', 'D'));
  });
});

// ---------- (d) o texto do método diz com franqueza ----------

describe('(d) o método do laudo diz que o valor lido sai alisado e que a incerteza inclui o viés', () => {
  const metodo = formulaDaIncerteza(p);

  it('declara v, o que é, em que série, e que o valor lido continua sendo o suavizado', () => {
    expect(metodo).toContain('u_total = raiz( u² + d² + v² )');
    expect(metodo).toContain('O termo v é o viés do alisado');
    expect(metodo).toContain('o valor lido sai da série suavizada (janela de 0,12 s), que arredonda a quina do contato');
    expect(metodo).toContain('v é |valor bruto − valor suavizado| no quadro do evento, com o valor bruto sem nenhuma suavização');
    expect(metodo).toContain('Tanto d quanto v são calculados em cada passada completa do pé, e a incerteza usa a mediana delas');
    expect(metodo).toContain('O valor lido continua sendo o da série suavizada, isto é, sai alisado; a incerteza informada inclui esse viés, mas não corrige o valor');
    expect(metodo).toContain('v alarga um pouco a incerteza mesmo onde não há quina');
    expect(metodo).not.toContain('essa diferença não está em u_total');
  });

  it('o laudo montado da corrida traz o texto no método, e o da marcha não', () => {
    const corrida = montarLaudo(analisar({}), contexto());
    const textoMetodo = corrida.metodo.paragrafos.join(' ');
    expect(textoMetodo).toContain('O termo v é o viés do alisado');
    expect(textoMetodo).toContain('a incerteza informada inclui esse viés');
    const marcha = montarLaudo(analisarMovimento('marcha_lateral', trilhaMarcha({ duracao: 12 })), contexto());
    expect(marcha.metodo.paragrafos.join(' ')).not.toContain('viés do alisado');
  });

  it('a limitação do protocolo diz o mesmo, e nenhum número do texto vem de fora do cálculo (só a janela de 0,12 s do motor)', () => {
    const limitacoes = p.limitacoes.join(' ');
    expect(limitacoes).toContain('o valor lido sai alisado');
    expect(limitacoes).toContain('A incerteza informada para elas inclui a diferença, no instante do contato, entre o valor bruto e o suavizado');
    const doEvento = metodo.slice(metodo.indexOf('Nas medidas lidas no instante de um evento do pé'));
    expect(doEvento.length).toBeGreaterThan(500);
    const numeros = [...doEvento.matchAll(/\d+(?:,\d+)?/g)].map((m) => m[0]);
    expect(numeros).toEqual(['0,12']);
  });
});
