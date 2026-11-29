import { describe, expect, it } from 'vitest';
import { analisarMovimento } from '../lib/angular/movimento/analisarMovimento';
import { DESCRICAO_INCERTEZA, descricaoDaIncerteza, formulaDaIncerteza, limitacoesComuns, PISO_DO_TEMPO_DA_CORRIDA_MS, protocoloDo } from '../lib/angular/movimento/protocolos';
import { PASSADA_CORRIDA_S, PASSADA_MARCHA_S } from '../lib/angular/movimento/repeticoes';
import type { AnaliseMovimento, PassadasDoProtocolo, Protocolo } from '../lib/angular/movimento/tipos';
import { termoProibido } from '../lib/angular/movimento/vocabulario';
import { anguloDoPe, anguloJoelho, angulosPorQuadro, grausDaSerie } from '../lib/angular/video/angulos';
import { detectarEventosCorrida, tempoDoEvento, type EventoPasso } from '../lib/angular/video/eventos';
import type { Lado, TrilhaPose } from '../lib/angular/video/tipos';
import { estimarDirecao } from '../lib/angular/video/trilha';
import { gerarCorridaLateral, verdadeCorridaLateral, type ConfigCorridaLateral } from './movimentoMotorSintetico';

/*
 * Fatia 1 da avaliação de corrida: o motor segmenta passadas da corrida de lado com `detectarEventosCorrida`, avisa quando os contatos não
 * alternam entre os pés e quando faltam passadas por pé, e informa a incerteza dos tempos sem prometer precisão.
 * Ainda não existe protocolo de corrida (o id novo só entra na fatia 3): o protocolo abaixo é montado aqui, copiando o da marcha e trocando
 * o gesto e as passadas. As figuras vêm de `gerarCorridaLateral`; nada aqui é dado clínico.
 */

const FPS = 120;
/** Erro aceito nos tempos derivados dos eventos (apoio, duração da passada): o piso da incerteza dos tempos (20 ms). */
const TOL_S = 0.02;
/** Erro aceito nos instantes achados nas figuras sintéticas, em quadros: o contato até 1 e a saída até 1,5 (o detector sai adiantado, mais na saída). */
const TOL_QUADROS = { contato: 1, saida: 1.5 } as const;

const PASSADAS_DA_CORRIDA: PassadasDoProtocolo = {
  eventos: 'corrida_lateral', duracaoMinS: PASSADA_CORRIDA_S.min, duracaoMaxS: PASSADA_CORRIDA_S.max,
  quadrosDeIncertezaDoTempo: 2, pisoDeIncertezaDoTempoMs: PISO_DO_TEMPO_DA_CORRIDA_MS, passadasPorPeRecomendadas: 7,
};

const protocoloDeCorrida = (passadas: Partial<PassadasDoProtocolo> = {}, resto: Partial<Protocolo> = {}): Protocolo => ({
  ...protocoloDo('marcha_lateral'), gesto: 'corrida', ...resto, passadas: { ...PASSADAS_DA_CORRIDA, ...passadas },
});

/** Protocolo de corrida sem a recomendação de passadas por pé: só o aviso do mínimo dos gatilhos, como na marcha. */
const semRecomendacao = (): Protocolo => {
  const { passadasPorPeRecomendadas: _ignorada, ...resto } = PASSADAS_DA_CORRIDA;
  return { ...protocoloDo('marcha_lateral'), gesto: 'corrida', passadas: resto };
};

function memoria<T>(fabrica: () => T): () => T {
  let guardado: { valor: T } | null = null;
  return () => {
    if (!guardado) guardado = { valor: fabrica() };
    return guardado.valor;
  };
}

const avisos = (a: AnaliseMovimento): string => a.avisos.join(' ');

/** Cada evento conhecido no miolo do vídeo tem um detectado do mesmo tipo e pé a menos de `TOL_QUADROS` quadros, e nenhum detectado no miolo fica sem um conhecido por perto. */
function conferirEventos(detectados: EventoPasso[], verdade: EventoPasso[], duracao: number, fps = FPS): void {
  const margem = 0.6;
  const noMiolo = (e: EventoPasso) => e.t > margem && e.t < duracao - margem;
  for (const tipo of ['contato', 'saida'] as const) {
    const tol = TOL_QUADROS[tipo] / fps;
    for (const lado of ['D', 'E'] as const) {
      const conhecidos = verdade.filter((e) => e.tipo === tipo && e.lado === lado);
      const achados = detectados.filter((e) => e.tipo === tipo && e.lado === lado);
      expect(conhecidos.filter(noMiolo).length, `${tipo} ${lado}: eventos conhecidos`).toBeGreaterThan(8);
      for (const c of conhecidos.filter(noMiolo)) {
        const erro = Math.min(...achados.map((a) => Math.abs(tempoDoEvento(a) - tempoDoEvento(c))));
        expect(erro, `${tipo} ${lado} em ${tempoDoEvento(c).toFixed(2)} s`).toBeLessThanOrEqual(tol);
      }
      for (const a of achados.filter(noMiolo)) {
        const erro = Math.min(...conhecidos.map((c) => Math.abs(tempoDoEvento(a) - tempoDoEvento(c))));
        expect(erro, `${tipo} ${lado} achado em ${tempoDoEvento(a).toFixed(2)} s, sem evento conhecido por perto`).toBeLessThanOrEqual(tol);
      }
    }
  }
}

/** Uma passada por par de contatos seguidos do mesmo pé no miolo: início, saída e fim batem com a verdade, e não sobra passada sem par. */
function conferirPassadas(a: AnaliseMovimento, verdade: EventoPasso[], duracao: number, fps = FPS): number {
  const margem = 0.5;
  const tolContato = TOL_QUADROS.contato / fps, tolSaida = TOL_QUADROS.saida / fps;
  let esperadas = 0;
  for (const lado of ['D', 'E'] as const) {
    const contatos = verdade.filter((e) => e.lado === lado && e.tipo === 'contato');
    const saidas = verdade.filter((e) => e.lado === lado && e.tipo === 'saida');
    contatos.slice(0, -1).forEach((c, k) => {
      const fim = contatos[k + 1];
      if (!(c.t > margem && fim.t < duracao - margem)) return;
      esperadas++;
      const saida = saidas.find((s) => s.i > c.i && s.i < fim.i);
      const r = a.repeticoes.find((x) => x.lado === lado && Math.abs(x.inicioT - tempoDoEvento(c)) <= tolContato);
      expect(r, `passada do pé ${lado} a partir de ${tempoDoEvento(c).toFixed(2)} s`).toBeDefined();
      if (!r || !saida) return;
      expect(Math.abs(r.fimT - tempoDoEvento(fim))).toBeLessThanOrEqual(tolContato);
      expect(Math.abs(r.fundoT - tempoDoEvento(saida))).toBeLessThanOrEqual(tolSaida);
      expect(r.sinalizadores).toEqual([]);
    });
  }
  const noMiolo = a.repeticoes.filter((r) => r.inicioT > margem && r.fimT < duracao - margem);
  expect(noMiolo.length).toBe(esperadas);
  return esperadas;
}

/** Erro médio com sinal (detectado menos conhecido, em ms) dos eventos de um tipo no miolo do vídeo, nos dois pés: negativo = o detector sai adiantado. */
function erroMedioComSinalMs(detectados: EventoPasso[], verdade: EventoPasso[], tipo: EventoPasso['tipo'], duracao: number): number {
  const erros: number[] = [];
  for (const lado of ['D', 'E'] as const) {
    const achados = detectados.filter((e) => e.tipo === tipo && e.lado === lado);
    for (const c of verdade.filter((e) => e.tipo === tipo && e.lado === lado && e.t > 0.6 && e.t < duracao - 0.6)) {
      const erroDoMaisPerto = achados.map((a) => tempoDoEvento(a) - tempoDoEvento(c)).reduce((m, x) => (Math.abs(x) < Math.abs(m) ? x : m), Infinity);
      erros.push(erroDoMaisPerto * 1000);
    }
  }
  expect(erros.length, `${tipo}: eventos conhecidos`).toBeGreaterThan(20);
  return erros.reduce((soma, x) => soma + x, 0) / erros.length;
}

/** Eventos de um pé: cada contato com a saída `apoio` segundos depois. Só importam o índice do quadro e o instante; a trilha é só o limite dos índices. */
function eventosDoPe(lado: Lado, contatos: number[], fps = 60, apoio = 0.2): EventoPasso[] {
  return contatos.flatMap((tc) => (['contato', 'saida'] as const).map((tipo) => {
    const t = tipo === 'contato' ? tc : tc + apoio;
    const i = Math.round(t * fps);
    return { id: `${lado}-${tipo}-${i}`, lado, tipo, i, t: i / fps, tFino: t, sugerido: false } satisfies EventoPasso;
  }));
}

const embaralhar = (lista: EventoPasso[]): EventoPasso[] => [...lista].sort((a, b) => ((a.i * 7919) % 13) - ((b.i * 7919) % 13) || a.i - b.i);

/** Contatos regulares de um pé: `n` contatos a partir de `inicio`, um a cada `passada` segundos. */
const regulares = (inicio: number, n: number, passada = 0.7): number[] => Array.from({ length: n }, (_, k) => inicio + k * passada);

/** Troca direita e esquerda, só nos eventos do intervalo [de, ate): como o modelo de pose trocando os pés por um trecho. */
const trocarPesNosEventos = (eventos: EventoPasso[], de: number, ate: number): EventoPasso[] =>
  eventos.map((e) => {
    if (!(tempoDoEvento(e) >= de && tempoDoEvento(e) < ate)) return e;
    const lado: Lado = e.lado === 'D' ? 'E' : 'D';
    return { ...e, lado, id: `${lado}-${e.tipo}-${e.i}` };
  });

/** Troca os nomes `_d` e `_e` de todos os pontos nos quadros do intervalo [de, ate), na própria trilha. */
function trocarPesNaTrilha(trilha: TrilhaPose, de: number, ate: number): TrilhaPose {
  return {
    ...trilha,
    quadros: trilha.quadros.map((q) => {
      if (q.t < de || q.t >= ate) return q;
      const pontos: typeof q.pontos = {};
      for (const [nome, ponto] of Object.entries(q.pontos)) {
        let novo = nome;
        if (nome.endsWith('_d')) novo = `${nome.slice(0, -2)}_e`;
        else if (nome.endsWith('_e')) novo = `${nome.slice(0, -2)}_d`;
        pontos[novo] = ponto;
      }
      return { ...q, pontos };
    }),
  };
}

const TRILHA_DOS_EVENTOS_A_MAO = memoria(() => gerarCorridaLateral({ fps: 60, duracao: 14 }));
const analisarComEventos = (eventos: EventoPasso[], p: Protocolo = protocoloDeCorrida()): AnaliseMovimento =>
  analisarMovimento(p, TRILHA_DOS_EVENTOS_A_MAO(), { eventos });

const medida = (a: AnaliseMovimento, id: string) => {
  const m = a.medidas.find((x) => x.def.id === id);
  if (!m) throw new Error(`medida ${id} não encontrada`);
  return m;
};

// ---------- o gerador sintético ----------

describe('gerarCorridaLateral', () => {
  const cfg: ConfigCorridaLateral = {};
  const trilha = memoria(() => gerarCorridaLateral(cfg));

  it('gera 10 s a 120 quadros por segundo, com os pontos que o detector e as medidas leem', () => {
    const t = trilha();
    expect(t.fps).toBe(120);
    expect(t.quadros).toHaveLength(1200);
    for (const ponto of ['ombro_d', 'ombro_e', 'quadril_d', 'quadril_e', 'joelho_d', 'joelho_e', 'tornozelo_d', 'tornozelo_e', 'calcanhar_d', 'calcanhar_e', 'pe_d', 'pe_e']) {
      expect(t.quadros[600].pontos[ponto], ponto).toBeDefined();
    }
  });

  it('a corredora aponta para a direita da imagem e, espelhada, para a esquerda', () => {
    expect(estimarDirecao(trilha())).toBe(1);
    expect(estimarDirecao(gerarCorridaLateral({ direcao: -1, duracao: 3 }))).toBe(-1);
  });

  it('o verdadeiro tem um contato por passada em cada pé, o pé E meia passada depois do D, e a saída no fim do tempo de contato', () => {
    const v = verdadeCorridaLateral(cfg);
    const contatos = (lado: Lado) => v.eventos.filter((e) => e.lado === lado && e.tipo === 'contato').map((e) => tempoDoEvento(e));
    expect(contatos('D')[0]).toBeCloseTo(0.3, 9);
    expect(contatos('E')[0]).toBeCloseTo(0.65, 9);
    for (const lado of ['D', 'E'] as const) contatos(lado).slice(1).forEach((t, k) => expect(t - contatos(lado)[k]).toBeCloseTo(0.7, 9));
    const saidas = v.eventos.filter((e) => e.lado === 'D' && e.tipo === 'saida').map((e) => tempoDoEvento(e));
    expect(saidas[0] - contatos('D')[0]).toBeCloseTo(0.22, 9);
    expect(v.tempoContato).toEqual({ D: 0.22, E: 0.22 });
    expect(v.eventos.every((e) => !e.sugerido)).toBe(true);
  });

  it('o tempo de contato e o atraso do pé E vêm da configuração, por pé', () => {
    const v = verdadeCorridaLateral({ tempoContato: { D: 0.2, E: 0.26 }, atrasoE: 0.1, passada: 0.8, inicio: 0.5 });
    const tempos = (lado: Lado, tipo: 'contato' | 'saida') => v.eventos.filter((e) => e.lado === lado && e.tipo === tipo).map((e) => tempoDoEvento(e));
    expect(tempos('D', 'saida')[0] - tempos('D', 'contato')[0]).toBeCloseTo(0.2, 9);
    expect(tempos('E', 'saida')[0] - tempos('E', 'contato')[0]).toBeCloseTo(0.26, 9);
    expect(tempos('D', 'contato')[0]).toBeCloseTo(0.5, 9);
    expect(tempos('E', 'contato').some((t) => Math.abs(t - (0.5 + 0.4 + 0.08)) < 1e-9)).toBe(true);
    expect(tempos('D', 'contato')[1] - tempos('D', 'contato')[0]).toBeCloseTo(0.8, 9);
  });

  it('o pico de flexão do joelho no apoio e a flexão no contato seguem a configuração de cada pé', () => {
    const c: ConfigCorridaLateral = { flexaoApoio: { D: 45, E: 35 }, flexaoContato: { D: 15, E: 20 } };
    const t = gerarCorridaLateral(c);
    const v = verdadeCorridaLateral(c);
    for (const lado of ['D', 'E'] as const) {
      const joelho = grausDaSerie(angulosPorQuadro(t, anguloJoelho(lado), { direcao: 1 }));
      const contatos = v.eventos.filter((e) => e.lado === lado && e.tipo === 'contato' && e.t > 1 && e.t < 8);
      expect(contatos.length).toBeGreaterThan(6);
      for (const contato of contatos) {
        const saida = v.eventos.find((e) => e.lado === lado && e.tipo === 'saida' && e.i > contato.i) as EventoPasso;
        const pico = Math.max(...(joelho.slice(contato.i, saida.i + 1) as number[]));
        expect(pico).toBeGreaterThan((lado === 'D' ? 45 : 35) - 0.5);
        expect(pico).toBeLessThan((lado === 'D' ? 45 : 35) + 1.5);
        expect(joelho[contato.i] as number).toBeGreaterThan((lado === 'D' ? 15 : 20) - 0.5);
        expect(joelho[contato.i] as number).toBeLessThan((lado === 'D' ? 15 : 20) + 0.5);
      }
    }
  });

  it('o ângulo do pé no contato segue a configuração de cada pé: retropé positivo (o calcanhar toca o chão), antepé negativo (a ponta toca), e o pé assenta até o meio do apoio', () => {
    const c: ConfigCorridaLateral = { anguloDoPeNoContato: { D: 10, E: -8 } };
    const t = gerarCorridaLateral(c);
    const v = verdadeCorridaLateral(c);
    const chao = 0.92 * t.altura;
    const metrosPorPixel = 2.2 / t.altura;
    for (const [lado, graus] of [['D', 10], ['E', -8]] as const) {
      const s = lado.toLowerCase();
      const angulo = grausDaSerie(angulosPorQuadro(t, anguloDoPe(lado), { direcao: 1 }));
      const joelho = grausDaSerie(angulosPorQuadro(t, anguloJoelho(lado), { direcao: 1 }));
      const joelhoComOPePlano = grausDaSerie(angulosPorQuadro(gerarCorridaLateral({}), anguloJoelho(lado), { direcao: 1 }));
      const contatos = v.eventos.filter((e) => e.lado === lado && e.tipo === 'contato' && e.t > 1 && e.t < 8);
      expect(contatos.length).toBeGreaterThan(6);
      for (const contato of contatos) {
        // O instante exato do contato pode cair no limite entre dois quadros: vale o primeiro quadro em que o pé já está em contato.
        const i0 = Math.abs(angulo[contato.i + 1] as number) > Math.abs(angulo[contato.i] as number) ? contato.i + 1 : contato.i;
        expect(angulo[i0] as number, `${lado} no contato`).toBeCloseTo(graus, 0);
        expect(joelho[i0] as number, `${lado}: o ângulo do pé não muda a flexão do joelho no contato`).toBeCloseTo(joelhoComOPePlano[i0] as number, 0);
        expect(Math.abs(angulo[i0 + 14] as number), `${lado} no meio do apoio`).toBeLessThan(0.3);
        expect(Math.abs(angulo[i0 + 24] as number), `${lado} no fim do apoio`).toBeLessThan(0.3);
        const p = t.quadros[i0].pontos;
        const [noChao, noAr] = graus > 0 ? [p[`calcanhar_${s}`], p[`pe_${s}`]] : [p[`pe_${s}`], p[`calcanhar_${s}`]];
        expect(Math.abs(noChao.y - chao), `${lado}: o ponto que toca o chão`).toBeLessThan(0.5);
        expect((chao - noAr.y) * metrosPorPixel, `${lado}: o outro ponto do pé fica no ar`).toBeGreaterThan(0.025);
      }
    }
  });

  it('sem o ângulo do pé na configuração o pé fica plano o apoio inteiro, e o ângulo de um pé não muda o outro', () => {
    const t = gerarCorridaLateral({ anguloDoPeNoContato: { D: 12, E: 0 } });
    const v = verdadeCorridaLateral({}).eventos.filter((e) => e.tipo === 'contato' && e.t > 1 && e.t < 8);
    const plano = gerarCorridaLateral({});
    const anguloE = grausDaSerie(angulosPorQuadro(t, anguloDoPe('E'), { direcao: 1 }));
    const anguloPlano = grausDaSerie(angulosPorQuadro(plano, anguloDoPe('E'), { direcao: 1 }));
    for (const contato of v.filter((e) => e.lado === 'E')) {
      for (let i = contato.i; i < contato.i + 20; i++) expect(Math.abs(anguloE[i] as number)).toBeLessThan(1e-9);
    }
    anguloE.forEach((x, i) => expect(x as number).toBeCloseTo(anguloPlano[i] as number, 6));
  });

  it('o avanço do tornozelo move o contato para a frente do quadril, só no pé pedido', () => {
    const c: ConfigCorridaLateral = { avancoDoTornozelo: { D: 0.1, E: 0 } };
    const t = gerarCorridaLateral(c);
    const v = verdadeCorridaLateral(c);
    const metrosPorPixel = 2.2 / t.altura;
    const aFrente = (lado: Lado) => {
      const s = lado.toLowerCase();
      const contato = v.eventos.find((e) => e.lado === lado && e.tipo === 'contato' && e.t > 2) as EventoPasso;
      const p = t.quadros[contato.i].pontos;
      return (p[`tornozelo_${s}`].x - p[`quadril_${s}`].x) * metrosPorPixel;
    };
    // v × tempo de contato ÷ 2 = 3 × 0,22 ÷ 2 = 0,33 m à frente no contato; D soma 0,10 m
    expect(aFrente('D')).toBeCloseTo(0.43, 1);
    expect(aFrente('E')).toBeCloseTo(0.33, 1);
  });

  /** Desvio (px) de um ponto em relação à mesma trilha sem ruído: o próprio ruído, sem o movimento. */
  const ruidoDoPonto = (ruidosa: TrilhaPose, limpa: TrilhaPose, ponto: string): number => {
    const dif = ruidosa.quadros.flatMap((q, i) => [q.pontos[ponto].x - limpa.quadros[i].pontos[ponto].x, q.pontos[ponto].y - limpa.quadros[i].pontos[ponto].y]);
    return Math.sqrt(dif.reduce((soma, v) => soma + v * v, 0) / dif.length);
  };
  const tamanho = { duracao: 4, altura: 1080, largura: 1920, semente: 4 };

  it('o ruído por pé vale só para os pontos da perna daquele pé', () => {
    const limpa = gerarCorridaLateral({ ...tamanho });
    const t = gerarCorridaLateral({ ...tamanho, ruidoPx: 0, ruidoPorPePx: { D: 0, E: 2 } });
    for (const ponto of ['joelho_e', 'tornozelo_e', 'calcanhar_e', 'pe_e']) expect(ruidoDoPonto(t, limpa, ponto), ponto).toBeGreaterThan(1.7);
    for (const ponto of ['joelho_d', 'tornozelo_d', 'calcanhar_d', 'pe_d', 'ombro_e', 'ombro_d', 'quadril_e', 'nariz']) expect(ruidoDoPonto(t, limpa, ponto), ponto).toBe(0);
    const inverso = gerarCorridaLateral({ ...tamanho, ruidoPorPePx: { D: 3 } });
    expect(ruidoDoPonto(inverso, limpa, 'joelho_d')).toBeGreaterThan(2.5);
    expect(ruidoDoPonto(inverso, limpa, 'joelho_e')).toBe(0);
  });

  it('com o ruído geral e sem o ruído por pé, todos os pontos usam o ruído geral; o ruído de um pé troca o geral só nele', () => {
    const limpa = gerarCorridaLateral({ ...tamanho });
    const t = gerarCorridaLateral({ ...tamanho, ruidoPx: 2 });
    for (const ponto of ['joelho_d', 'joelho_e', 'ombro_d', 'nariz']) expect(ruidoDoPonto(t, limpa, ponto), ponto).toBeGreaterThan(1.7);
    const misto = gerarCorridaLateral({ ...tamanho, ruidoPx: 2, ruidoPorPePx: { D: 0 } });
    expect(ruidoDoPonto(misto, limpa, 'joelho_d')).toBe(0);
    expect(ruidoDoPonto(misto, limpa, 'joelho_e')).toBeGreaterThan(1.7);
    expect(ruidoDoPonto(misto, limpa, 'ombro_d')).toBeGreaterThan(1.7);
  });

  it('recusa um tempo de contato que não deixa voo entre os apoios', () => {
    expect(() => gerarCorridaLateral({ tempoContato: { D: 0.34, E: 0.2 } })).toThrow(/meia passada/);
  });
});

// ---------- passadas por pé e instantes ----------

describe('o motor segmenta a corrida de lado com os eventos da corrida', () => {
  const limpa = memoria(() => {
    const trilha = gerarCorridaLateral({});
    return { trilha, verdade: verdadeCorridaLateral({}).eventos, analise: analisarMovimento(protocoloDeCorrida(), trilha) };
  });

  it('os contatos e as saídas de cada pé batem com a verdade (120 quadros por segundo)', () => {
    const { verdade, analise } = limpa();
    conferirEventos(analise.eventos, verdade, 10);
    expect(analise.eventos.every((e) => e.sugerido)).toBe(true);
  });

  it('o detector sai adiantado na figura sintética, e o desvio é conhecido: erro médio com sinal de −4,4 ms no contato e −10,2 ms na saída (120 quadros/s), com folga de 2 ms', () => {
    const { verdade, analise } = limpa();
    expect(Math.abs(erroMedioComSinalMs(analise.eventos, verdade, 'contato', 10) - -4.4)).toBeLessThan(2);
    expect(Math.abs(erroMedioComSinalMs(analise.eventos, verdade, 'saida', 10) - -10.2)).toBeLessThan(2);
  });

  it('a 60 quadros por segundo o desvio medido é de −5,3 ms no contato e −9,4 ms na saída, com folga de 2 ms', () => {
    const c: ConfigCorridaLateral = { fps: 60 };
    const { eventos } = analisarMovimento(protocoloDeCorrida(), gerarCorridaLateral(c));
    const verdade = verdadeCorridaLateral(c).eventos;
    expect(Math.abs(erroMedioComSinalMs(eventos, verdade, 'contato', 10) - -5.3)).toBeLessThan(2);
    expect(Math.abs(erroMedioComSinalMs(eventos, verdade, 'saida', 10) - -9.4)).toBeLessThan(2);
  });

  it('com o pé em retropé no contato (10° e 20°) o contato do calcanhar sai com o mesmo desvio do pé plano, dentro de 1 quadro', () => {
    for (const graus of [10, 20]) {
      const c: ConfigCorridaLateral = { anguloDoPeNoContato: { D: graus, E: graus } };
      const { eventos } = analisarMovimento(protocoloDeCorrida(), gerarCorridaLateral(c));
      const verdade = verdadeCorridaLateral(c).eventos;
      conferirEventos(eventos, verdade, 10);
      expect(Math.abs(erroMedioComSinalMs(eventos, verdade, 'contato', 10) - -4.4), `${graus}°`).toBeLessThan(2);
      expect(Math.abs(erroMedioComSinalMs(eventos, verdade, 'saida', 10) - -10.2), `${graus}°`).toBeLessThan(2);
    }
  });

  it('cada passada vai do contato ao contato seguinte do mesmo pé, com a saída do pé no meio, e os pés se alternam', () => {
    const { verdade, analise } = limpa();
    const n = conferirPassadas(analise, verdade, 10);
    expect(n).toBeGreaterThan(18);
    const lados = [...analise.repeticoes].sort((a, b) => a.inicioI - b.inicioI).map((r) => r.lado);
    lados.slice(1).forEach((l, k) => expect(l).not.toBe(lados[k]));
    for (const r of analise.repeticoes) {
      expect(r.duracao).toBeCloseTo(0.7, 1);
      expect(r.fundoI).toBeGreaterThan(r.inicioI);
      expect(r.fundoI).toBeLessThan(r.fimI);
    }
  });

  it('o vídeo limpo, com passadas de sobra em cada pé, não gera nenhum aviso', () => {
    expect(limpa().analise.avisos).toEqual([]);
  });

  it('o tempo de apoio de cada pé sai da saída menos o contato, com a incerteza do protocolo', () => {
    const c: ConfigCorridaLateral = { tempoContato: { D: 0.2, E: 0.26 } };
    const a = analisarMovimento(protocoloDeCorrida(), gerarCorridaLateral(c));
    const apoio = medida(a, 'tempo_apoio');
    expect(a.resumos.tempo_apoio.D.media as number).toBeGreaterThan(0.2 - TOL_S);
    expect(a.resumos.tempo_apoio.D.media as number).toBeLessThan(0.2 + TOL_S);
    expect(a.resumos.tempo_apoio.E.media as number).toBeGreaterThan(0.26 - TOL_S);
    expect(a.resumos.tempo_apoio.E.media as number).toBeLessThan(0.26 + TOL_S);
    expect(a.resumos.tempo_apoio.E.media as number).toBeGreaterThan((a.resumos.tempo_apoio.D.media as number) + 0.04);
    expect(apoio.incerteza.D).toBeCloseTo(0.02, 9);
  });

  it('funciona com a corredora virada para a esquerda, a 60 quadros por segundo e com ruído de 0,5 px em 1080p', () => {
    const espelhada: ConfigCorridaLateral = { direcao: -1 };
    conferirEventos(analisarMovimento(protocoloDeCorrida(), gerarCorridaLateral(espelhada)).eventos, verdadeCorridaLateral(espelhada).eventos, 10);
    const lenta: ConfigCorridaLateral = { fps: 60 };
    conferirEventos(analisarMovimento(protocoloDeCorrida(), gerarCorridaLateral(lenta)).eventos, verdadeCorridaLateral(lenta).eventos, 10, 60);
    const ruidosa: ConfigCorridaLateral = { altura: 1080, largura: 1920, ruidoPx: 0.5, semente: 3 };
    const a = analisarMovimento(protocoloDeCorrida(), gerarCorridaLateral(ruidosa));
    conferirEventos(a.eventos, verdadeCorridaLateral(ruidosa).eventos, 10);
    conferirPassadas(a, verdadeCorridaLateral(ruidosa).eventos, 10);
  });

  it('com passos de duração diferente (o pé E chega mais tarde) as passadas continuam por pé e do mesmo tamanho', () => {
    const c: ConfigCorridaLateral = { atrasoE: 0.1 };
    const a = analisarMovimento(protocoloDeCorrida(), gerarCorridaLateral(c));
    conferirEventos(a.eventos, verdadeCorridaLateral(c).eventos, 10);
    expect(conferirPassadas(a, verdadeCorridaLateral(c).eventos, 10)).toBeGreaterThan(18);
    expect(a.avisos).toEqual([]);
  });

  it('usa a direção recebida na detecção da saída do pé: a errada desloca as saídas, a certa e a estimada coincidem', () => {
    const espelhada = gerarCorridaLateral({ direcao: -1 });
    const saidasD = (a: AnaliseMovimento) => a.eventos.filter((e) => e.tipo === 'saida' && e.lado === 'D').map((e) => tempoDoEvento(e));
    const estimada = saidasD(analisarMovimento(protocoloDeCorrida(), espelhada));
    const certa = saidasD(analisarMovimento(protocoloDeCorrida(), espelhada, { direcao: -1 }));
    const errada = saidasD(analisarMovimento(protocoloDeCorrida(), espelhada, { direcao: 1 }));
    expect(certa).toEqual(estimada);
    expect(errada).toHaveLength(certa.length);
    expect(Math.abs(errada[3] - certa[3])).toBeGreaterThan(0.05);
  });

  it('é o detector da corrida que sugere os eventos: o da corrida na trilha dá os mesmos eventos', () => {
    const { trilha, analise } = limpa();
    const direto = detectarEventosCorrida(trilha, { direcao: analise.direcao });
    expect(analise.eventos).toEqual(direto);
  });
});

// ---------- faixa de duração da passada ----------

describe('faixa de duração da passada na corrida', () => {
  it('é de 0,5 a 1,6 s: o mínimo de 0,3 s deixava passar um passo quando o modelo troca os pés', () => {
    expect(PASSADA_CORRIDA_S).toEqual({ min: 0.5, max: 1.6 });
    expect(PASSADA_MARCHA_S).toEqual({ min: 0.6, max: 2.5 });
    expect(PASSADAS_DA_CORRIDA.duracaoMinS).toBe(0.5);
    expect(PASSADAS_DA_CORRIDA.duracaoMaxS).toBe(1.6);
  });

  it('o piso da incerteza dos tempos da corrida é de 20 ms', () => {
    expect(PISO_DO_TEMPO_DA_CORRIDA_MS).toBe(20);
  });

  // D: intervalos de 0,35 (um passo, fora), 0,55 (dentro), 1,55 (dentro), 1,7 (fora) e 2,4 s (fora da corrida, dentro da marcha).
  const contatosD = [1, 1.35, 1.9, 3.45, 5.15, 7.55];
  const eventos = eventosDoPe('D', contatosD);
  const duracoes = (a: AnaliseMovimento) => a.repeticoes.map((r) => Math.round(r.duracao * 100) / 100);

  it('só entram as passadas dentro da faixa do protocolo, e as outras são ignoradas com aviso', () => {
    const a = analisarComEventos(eventos);
    expect(duracoes(a)).toEqual([0.55, 1.55]);
    expect(avisos(a)).toMatch(/3 intervalo\(s\) entre contatos do mesmo pé fora de 0,5 a 1,6 s foram ignorados \(provável contato perdido ou pausa\)/);
  });

  it('a faixa vem do protocolo: com a da marcha entram outras passadas e o aviso diz a faixa da marcha', () => {
    const a = analisarComEventos(eventos, protocoloDeCorrida({ duracaoMinS: PASSADA_MARCHA_S.min, duracaoMaxS: PASSADA_MARCHA_S.max }));
    expect(duracoes(a)).toEqual([1.55, 1.7, 2.4]);
    expect(avisos(a)).toMatch(/2 intervalo\(s\) entre contatos do mesmo pé fora de 0,6 a 2,5 s/);
    const larga = analisarComEventos(eventos, protocoloDeCorrida({ duracaoMinS: 0.3, duracaoMaxS: 1.6 }));
    expect(duracoes(larga)).toEqual([0.35, 0.55, 1.55]);
    expect(avisos(larga)).toMatch(/fora de 0,3 a 1,6 s/);
  });

  it('a marcha continua com a faixa de 0,6 a 2,5 s', () => {
    const a = analisarMovimento('marcha_lateral', TRILHA_DOS_EVENTOS_A_MAO(), { eventos });
    expect(duracoes(a)).toEqual([1.55, 1.7, 2.4]);
    expect(avisos(a)).toMatch(/fora de 0,6 a 2,5 s/);
  });
});

// ---------- eventos conferidos pelo profissional ----------

describe('eventos conferidos pelo profissional', () => {
  const trilha = memoria(() => gerarCorridaLateral({ duracao: 8 }));
  const verdade = () => verdadeCorridaLateral({ duracao: 8 }).eventos;

  it('vencem os automáticos: o motor usa exatamente os recebidos, sem detectar', () => {
    const deslocados = verdade().map((e) => ({ ...e, t: e.t + 0.05, i: e.i + 6, tFino: undefined, id: `${e.lado}-${e.tipo}-${e.i + 6}` }));
    const a = analisarMovimento(protocoloDeCorrida(), trilha(), { eventos: deslocados });
    expect(a.eventos).toEqual(deslocados);
    const automatica = analisarMovimento(protocoloDeCorrida(), trilha());
    expect(automatica.eventos.every((e) => e.sugerido)).toBe(true);
    expect(a.repeticoes[0].inicioT).toBeCloseTo(deslocados.filter((e) => e.tipo === 'contato' && e.lado === 'D')[0].t, 9);
    expect(Math.abs(a.repeticoes[0].inicioT - automatica.repeticoes[0].inicioT)).toBeGreaterThan(0.03);
  });

  it('uma lista vazia, de quem apagou todos os eventos, não dispara a detecção: sem passadas e com o aviso', () => {
    const a = analisarMovimento(protocoloDeCorrida(), trilha(), { eventos: [] });
    expect(a.eventos).toEqual([]);
    expect(a.repeticoes).toEqual([]);
    expect(avisos(a)).toMatch(/Não achei contatos do pé no chão: sem eles não há passadas/);
    expect(avisos(a)).not.toMatch(/Há \d+ passada\(s\) completa\(s\)/);
  });

  it('evento fora do trecho analisado é ignorado com aviso, e o último quadro ainda vale', () => {
    const n = trilha().quadros.length;
    const base = eventosDoPe('D', [1, 1.7, 2.4], FPS);
    const fora: EventoPasso[] = [
      { id: 'D-contato-fora', lado: 'D', tipo: 'contato', i: n, t: n / FPS, sugerido: false },
      { id: 'E-saida-neg', lado: 'E', tipo: 'saida', i: -1, t: -1 / FPS, sugerido: false },
      { id: 'E-contato-nan', lado: 'E', tipo: 'contato', i: 10, t: Number.NaN, sugerido: false },
    ];
    const ultimo: EventoPasso = { id: 'E-saida-ultimo', lado: 'E', tipo: 'saida', i: n - 1, t: (n - 1) / FPS, sugerido: false };
    const a = analisarMovimento(protocoloDeCorrida(), trilha(), { eventos: [...base, ...fora, ultimo] });
    expect(avisos(a)).toMatch(/3 evento\(s\) de contato ou saída do pé estavam fora do trecho analisado e foram ignorados/);
    expect(a.eventos).toHaveLength(base.length + 1);
    expect(a.eventos.map((e) => e.id)).toContain('E-saida-ultimo');
  });
});

describe('passada sem a saída do pé', () => {
  it('fica incompleta, sem medidas, com o aviso de marcar a saída', () => {
    const contatos = regulares(1, 4);
    const semSaida = eventosDoPe('D', contatos).filter((e) => !(e.tipo === 'saida' && Math.abs(e.t - (contatos[1] + 0.2)) < 0.01));
    const a = analisarComEventos([...semSaida, ...eventosDoPe('E', regulares(1.35, 4))]);
    const doPeD = a.repeticoes.filter((r) => r.lado === 'D');
    expect(doPeD.map((r) => r.sinalizadores.includes('incompleta'))).toEqual([false, true, false]);
    expect(avisos(a)).toMatch(/1 passada\(s\) sem a saída do pé marcada ficaram sem medidas/);
    expect(avisos(a)).toMatch(/1 passada incompleta ficou na lista sem medidas/);
    const incompleta = doPeD[1];
    expect(medida(a, 'tempo_apoio').valores.D?.[a.repeticoes.indexOf(incompleta)] ?? null).toBeNull();
  });
});

// ---------- a vista frontal não cai no agachamento nem usa o detector lateral ----------

describe('protocolo de corrida frontal (ainda sem método de sugestão)', () => {
  const frontal = (): Protocolo => protocoloDeCorrida({ eventos: 'corrida_frontal' }, { planoFilmado: 'frontal' });
  const trilha = memoria(() => gerarCorridaLateral({ duracao: 8 }));

  it('sem eventos marcados, nada é sugerido: sem passadas e com o aviso de marcar à mão', () => {
    const a = analisarMovimento(frontal(), trilha());
    expect(a.eventos).toEqual([]);
    expect(a.repeticoes).toEqual([]);
    expect(avisos(a)).toMatch(/Não achei contatos do pé no chão/);
  });

  it('com os eventos marcados pelo profissional, segmenta passadas por pé e não o agachamento frontal', () => {
    const marcados = verdadeCorridaLateral({ duracao: 8 }).eventos;
    const a = analisarMovimento(frontal(), trilha(), { eventos: marcados });
    expect(a.eventos).toEqual(marcados);
    expect(a.repeticoes.length).toBeGreaterThan(8);
    expect(new Set(a.repeticoes.map((r) => r.lado))).toEqual(new Set(['D', 'E']));
  });
});

// ---------- P18: alternância dos pés ----------

describe('aviso de alternância dos pés (P18)', () => {
  const ALTERNANCIA = /Os contatos do pé não alternam entre o direito e o esquerdo \(D, E, D, E\) em (\d+) (lugares|lugar)/;
  const CURTOS = /(\d+) (intervalo entre contatos do mesmo pé é menor|intervalos entre contatos do mesmo pé são menores) que 1,5 vez o passo mediano \((\d,\d\d) s\)/;
  const regulares2 = () => [...eventosDoPe('D', regulares(0.3, 14)), ...eventosDoPe('E', regulares(0.65, 14))].sort((a, b) => a.i - b.i);

  it('contatos que alternam, com passos de duração diferente, não geram aviso', () => {
    expect(avisos(analisarComEventos(regulares2()))).not.toMatch(/não alternam|passo mediano/);
    // Passos de 0,42 e 0,28 s e de 0,455 e 0,245 s: a passada continua com 0,7 s e o mediano dos passos fica abaixo de 0,7 ÷ 1,5.
    for (const atraso of [0.1, 0.15]) {
      const desiguais = [...eventosDoPe('D', regulares(0.3, 14)), ...eventosDoPe('E', regulares(0.3 + 0.35 + atraso * 0.7, 14))];
      const a = analisarComEventos(desiguais);
      expect(avisos(a), `atraso ${atraso}`).not.toMatch(/não alternam|passo mediano/);
      expect(a.repeticoes.length).toBeGreaterThan(20);
    }
  });

  it('troca de pés em 3 passadas de cada pé: avisa os dois lugares em que os contatos não alternam e os intervalos curtos', () => {
    const trocados = trocarPesNosEventos(regulares2(), 3.0, 5.1);
    const a = analisarComEventos(trocados);
    expect(avisos(a).match(ALTERNANCIA)?.slice(1, 3)).toEqual(['2', 'lugares']);
    expect(avisos(a).match(CURTOS)?.[1]).toBe('2');
    expect(avisos(a).match(CURTOS)?.[3]).toBe('0,35');
    expect(avisos(a)).toMatch(/2 intervalo\(s\) entre contatos do mesmo pé fora de 0,5 a 1,6 s foram ignorados/);
    expect(a.eventos).toHaveLength(trocados.length);
  });

  it('o aviso não depende da ordem em que os eventos chegam', () => {
    const trocados = trocarPesNosEventos(regulares2(), 3.0, 5.1);
    const fora = embaralhar(trocados);
    expect(fora.map((e) => e.i)).not.toEqual(trocados.map((e) => e.i));
    const a = analisarComEventos(fora);
    expect(avisos(a).match(ALTERNANCIA)?.slice(1, 3)).toEqual(['2', 'lugares']);
    expect(avisos(a).match(CURTOS)?.[1]).toBe('2');
  });

  it('um contato perdido deixa dois contatos seguidos do outro pé: avisa um lugar, sem intervalo curto', () => {
    const sem = regulares2().filter((e) => !(e.lado === 'D' && Math.abs(tempoDoEvento(e) - 3.1) < 0.02));
    const a = analisarComEventos(sem);
    expect(avisos(a).match(ALTERNANCIA)?.slice(1, 3)).toEqual(['1', 'lugar']);
    expect(avisos(a)).not.toMatch(CURTOS);
  });

  it('intervalo curto com os pés alternando: só o aviso do passo mediano, no singular', () => {
    // D, E, D, E, D, E, D com o E do meio colado no D seguinte: o intervalo de D com 0,4 s é menor que 1,5 passo (0,525 s) e o de E, com 0,55 s, não.
    const eventos = [...eventosDoPe('D', [0.5, 1.2, 1.6, 2.3]), ...eventosDoPe('E', [0.85, 1.4, 1.95])];
    const a = analisarComEventos(eventos);
    expect(avisos(a)).not.toMatch(/não alternam/);
    const m = avisos(a).match(CURTOS);
    expect(m?.slice(1, 4)).toEqual(['1', 'intervalo entre contatos do mesmo pé é menor', '0,35']);
    expect(avisos(a)).toMatch(/pode ser troca de direita e esquerda/);
  });

  it('o intervalo curto logo no começo de um dos pés também é avisado: o primeiro intervalo de cada pé conta', () => {
    // D em 0,5; 0,9; 1,6 e 2,3 s e E em 0,7; 1,25 e 1,95 s: os pés alternam, e o primeiro intervalo do D tem 0,4 s (o passo mediano é de 0,35 s).
    const a = analisarComEventos([...eventosDoPe('D', [0.5, 0.9, 1.6, 2.3]), ...eventosDoPe('E', [0.7, 1.25, 1.95])]);
    expect(avisos(a)).not.toMatch(/não alternam/);
    expect(avisos(a).match(CURTOS)?.slice(1, 4)).toEqual(['1', 'intervalo entre contatos do mesmo pé é menor', '0,35']);
  });

  it('cadência lenta: o intervalo curto passa na faixa (a passada errada entra) e só o aviso do passo mediano o pega', () => {
    // Passo de 0,6 s; um contato do E marcado como D deixa D com um intervalo de 0,6 s, dentro de 0,5 a 1,6 s.
    const eventos = [...eventosDoPe('D', [0.5, 1.7, 2.3, 3.5, 4.7], 60, 0.3), ...eventosDoPe('E', [1.1, 2.9, 4.1], 60, 0.3)];
    const a = analisarComEventos(eventos);
    expect(a.repeticoes.map((r) => Math.round(r.duracao * 100) / 100)).toContain(0.6);
    expect(avisos(a).match(CURTOS)?.slice(1, 4)).toEqual(['1', 'intervalo entre contatos do mesmo pé é menor', '0,60']);
    expect(avisos(a).match(ALTERNANCIA)?.slice(1, 3)).toEqual(['1', 'lugar']);
  });

  it('a troca de pés na própria trilha, achada pelo detector, também é avisada (passo de 0,6 s)', () => {
    const c: ConfigCorridaLateral = { passada: 1.2, tempoContato: { D: 0.3, E: 0.3 }, velocidade: 2 };
    const limpa = analisarMovimento(protocoloDeCorrida(), gerarCorridaLateral(c));
    expect(avisos(limpa)).not.toMatch(/não alternam|passo mediano/);
    const trocada = analisarMovimento(protocoloDeCorrida(), trocarPesNaTrilha(gerarCorridaLateral(c), 3.0, 6.6));
    expect(avisos(trocada)).toMatch(ALTERNANCIA);
    expect(avisos(trocada)).toMatch(CURTOS);
  });

  it('com a passada de 0,7 s, a troca na trilha cria passos curtos que o aviso do passo mediano pega', () => {
    const trocada = analisarMovimento(protocoloDeCorrida(), trocarPesNaTrilha(gerarCorridaLateral({}), 3.0, 5.1));
    expect(avisos(trocada)).toMatch(CURTOS);
    expect(avisos(trocada)).toMatch(/fora de 0,5 a 1,6 s foram ignorados/);
  });

  it('com poucos contatos não inventa aviso: um contato só, ou nenhum', () => {
    expect(avisos(analisarComEventos(eventosDoPe('D', [1])))).not.toMatch(/não alternam|passo mediano/);
    expect(avisos(analisarComEventos([]))).not.toMatch(/não alternam|passo mediano/);
    expect(avisos(analisarComEventos([...eventosDoPe('D', [1, 1.7]), ...eventosDoPe('E', [1.35])]))).not.toMatch(/não alternam|passo mediano/);
  });

  it('com os contatos de um pé só (o profissional marcou só a perna perto da câmera) não diz que os contatos não alternam: quem avisa é a contagem por pé', () => {
    const a = analisarComEventos(eventosDoPe('D', regulares(0.3, 10)));
    expect(a.repeticoes.filter((r) => r.lado === 'D')).toHaveLength(9);
    expect(avisos(a)).not.toMatch(/não alternam|passo mediano/);
    expect(avisos(a)).toMatch(/Há 9 passada\(s\) completa\(s\) do pé direito e 0 do esquerdo: recomendado 7 por pé/);
    const soE = analisarComEventos(eventosDoPe('E', regulares(0.3, 10)));
    expect(avisos(soE)).not.toMatch(/não alternam|passo mediano/);
    expect(avisos(soE)).toMatch(/Há 0 passada\(s\) completa\(s\) do pé direito e 9 do esquerdo/);
  });

  it('com um único contato do outro pé, os repetidos do primeiro voltam a ser avisados (o aviso só some quando um dos pés não tem contato nenhum)', () => {
    const a = analisarComEventos([...eventosDoPe('D', regulares(0.3, 10)), ...eventosDoPe('E', [3])]);
    expect(avisos(a)).toMatch(ALTERNANCIA);
    const so = analisarComEventos([...eventosDoPe('D', regulares(0.3, 10)), ...eventosDoPe('E', [3])].filter((e) => !(e.lado === 'E' && e.tipo === 'saida')));
    expect(avisos(so)).toMatch(ALTERNANCIA);
  });

  it('a marcha não ganha o aviso: o filtro de 0,6 s já separa os passos e ela não foi pedida na revisão', () => {
    const duplos = [...eventosDoPe('D', [1, 1.6, 2.3]), ...eventosDoPe('D', [4, 4.7, 5.4]), ...eventosDoPe('E', [3])];
    const a = analisarMovimento('marcha_lateral', TRILHA_DOS_EVENTOS_A_MAO(), { eventos: duplos });
    expect(avisos(a)).not.toMatch(/não alternam|passo mediano/);
    expect(avisos(analisarComEventos(duplos))).toMatch(ALTERNANCIA);
  });
});

// ---------- P24: passadas por pé ----------

describe('aviso de passadas por pé na corrida (P24)', () => {
  const aviso = (a: AnaliseMovimento) => avisos(a).match(/Há (\d+) passada\(s\) completa\(s\) do pé direito e (\d+) do esquerdo: ([^.]*)\./);
  const comContatos = (d: number, e: number, p: Protocolo = protocoloDeCorrida()) =>
    analisarComEventos([...eventosDoPe('D', regulares(0.3, d)), ...eventosDoPe('E', regulares(0.65, e))], p);

  it('com 7 passadas em cada pé não avisa; com uma a menos em qualquer pé avisa, com as duas contagens', () => {
    expect(aviso(comContatos(8, 8))).toBeNull();
    expect(aviso(comContatos(9, 9))).toBeNull();
    expect(aviso(comContatos(8, 7))?.slice(1, 3)).toEqual(['7', '6']);
    expect(aviso(comContatos(7, 8))?.slice(1, 3)).toEqual(['6', '7']);
  });

  it('o texto recomenda 7 por pé e diz que abaixo de 3 a comparação entre os lados não é feita', () => {
    const m = aviso(comContatos(4, 4));
    expect(m?.slice(1, 3)).toEqual(['3', '3']);
    expect(m?.[3]).toBe('recomendado 7 por pé; abaixo de 3 por pé a comparação entre os lados não é feita');
    expect(avisos(comContatos(4, 4))).not.toMatch(/grave pelo menos 10 passos/);
    expect(aviso(comContatos(2, 9))?.slice(1, 3)).toEqual(['1', '8']);
  });

  it('o número recomendado vem do protocolo', () => {
    expect(aviso(comContatos(5, 5, protocoloDeCorrida({ passadasPorPeRecomendadas: 4 })))).toBeNull();
    expect(aviso(comContatos(4, 4, protocoloDeCorrida({ passadasPorPeRecomendadas: 4 })))?.[3]).toBe('recomendado 4 por pé; abaixo de 3 por pé a comparação entre os lados não é feita');
  });

  it('sem passadas completas não há aviso de contagem (o aviso de contatos perdidos já diz o que falta)', () => {
    const a = analisarComEventos([]);
    expect(aviso(a)).toBeNull();
    expect(avisos(a)).toMatch(/Não achei contatos/);
  });

  it('sem a recomendação no protocolo, vale o aviso da marcha: só abaixo de 3 por pé, com a dica de gravar 10 passos', () => {
    expect(aviso(comContatos(4, 4, semRecomendacao()))).toBeNull();
    const m = aviso(comContatos(3, 3, semRecomendacao()));
    expect(m?.slice(1, 3)).toEqual(['2', '2']);
    expect(m?.[3]).toBe('a comparação entre os lados exige pelo menos 3 por pé (grave pelo menos 10 passos, 5 de cada pé)');
  });

  it('o mínimo de 3 passadas por pé dos gatilhos não muda: com 3 por pé o achado de diferença entre os lados sai, com 2 não', () => {
    const c: ConfigCorridaLateral = { duracao: 3, tempoContato: { D: 0.18, E: 0.26 } };
    const verdade = verdadeCorridaLateral(c).eventos;
    const trilha = gerarCorridaLateral(c);
    const tres = analisarMovimento(protocoloDeCorrida(), trilha, { eventos: verdade });
    const por = (a: AnaliseMovimento, lado: Lado) => a.repeticoes.filter((r) => r.lado === lado && !r.sinalizadores.includes('incompleta')).length;
    expect([por(tres, 'D'), por(tres, 'E')]).toEqual([3, 3]);
    expect(tres.achados.map((x) => x.chave)).toContain('assimetria_tempo_apoio');
    expect(aviso(tres)?.[3]).toMatch(/recomendado 7 por pé/);
    const poucos = verdade.filter((e) => tempoDoEvento(e) < 2.2);
    const dois = analisarMovimento(protocoloDeCorrida(), trilha, { eventos: poucos });
    expect([por(dois, 'D'), por(dois, 'E')]).toEqual([2, 2]);
    expect(dois.achados.map((x) => x.chave)).not.toContain('assimetria_tempo_apoio');
  });
});

// ---------- P05: incerteza dos tempos e texto ----------

describe('incerteza dos tempos da corrida (P05)', () => {
  it('é o maior entre 2 quadros e 20 ms: a 120 quadros por segundo vale 20 ms; a 60, 33 ms', () => {
    const a120 = analisarMovimento(protocoloDeCorrida(), gerarCorridaLateral({ duracao: 6 }));
    expect(medida(a120, 'tempo_apoio').incerteza.D).toBeCloseTo(0.02, 9);
    expect(medida(a120, 'duracao_passada').incerteza.E).toBeCloseTo(0.02, 9);
    const a60 = analisarMovimento(protocoloDeCorrida(), gerarCorridaLateral({ duracao: 6, fps: 60 }));
    expect(medida(a60, 'tempo_apoio').incerteza.D).toBeCloseTo(2 / 60, 9);
    const a240 = analisarMovimento(protocoloDeCorrida(), gerarCorridaLateral({ duracao: 6, fps: 240 }));
    expect(medida(a240, 'tempo_apoio').incerteza.D).toBeCloseTo(0.02, 9);
  });

  it('uma diferença entre os pés dentro dessa incerteza não vira achado; passando dela, vira', () => {
    const achadoDeDiferenca = (d: number, e: number): boolean => {
      const c: ConfigCorridaLateral = { duracao: 6, tempoContato: { D: d, E: e } };
      const a = analisarMovimento(protocoloDeCorrida(), gerarCorridaLateral(c), { eventos: verdadeCorridaLateral(c).eventos });
      return a.achados.some((x) => x.chave === 'assimetria_tempo_apoio' && x.gatilho === 'assimetria_entre_lados');
    };
    // u = 20 ms em cada pé: a incerteza da diferença é 28,3 ms. Só com os 2 quadros (16,7 ms) seria 23,6 ms, e 26 ms de diferença já passaria.
    expect(achadoDeDiferenca(0.22, 0.246)).toBe(false);
    expect(achadoDeDiferenca(0.246, 0.22)).toBe(false);
    expect(achadoDeDiferenca(0.22, 0.254)).toBe(true);
    expect(achadoDeDiferenca(0.254, 0.22)).toBe(true);
  });

  it('a fórmula da incerteza da corrida diz os números do protocolo e que o erro do método não foi medido', () => {
    const f = formulaDaIncerteza(protocoloDeCorrida());
    expect(f).toContain('Nos eventos da corrida, n = 2, e u nunca fica abaixo de 20 ms');
    expect(f).toContain('ainda não foi medido neste aplicativo');
    expect(f).not.toContain('Nos eventos da marcha');
    expect(formulaDaIncerteza(protocoloDeCorrida({ quadrosDeIncertezaDoTempo: 1, pisoDeIncertezaDoTempoMs: undefined }))).toContain('Nos eventos da corrida, n = 1 (o erro do método');
    expect(formulaDaIncerteza(protocoloDeCorrida({ pisoDeIncertezaDoTempoMs: 12.5 }))).toContain('nunca fica abaixo de 12,5 ms');
    expect(formulaDaIncerteza(protocoloDeCorrida({ eventos: 'corrida_frontal' }))).toContain('Nos eventos da corrida, n = 2');
  });

  it('a marcha e o agachamento mantêm os textos de antes', () => {
    expect(formulaDaIncerteza(protocoloDo('marcha_lateral'))).toContain('Nos eventos da marcha, n = 1 (contato e saída do pé têm o instante refinado entre quadros).');
    expect(formulaDaIncerteza(protocoloDo('agachamento_lateral'))).toContain('Na duração da repetição do agachamento, n = 2');
    expect(protocoloDo('marcha_lateral').limitacoes.slice(0, 7)).toEqual(limitacoesComuns('marcha'));
    expect(protocoloDo('agachamento_lateral').limitacoes.slice(0, 7)).toEqual(limitacoesComuns('agachamento'));
  });

  const limitacoes = limitacoesComuns('corrida').join(' ');

  it('a limitação do tempo da corrida não promete erro de um ou dois quadros: diz que o erro não foi medido, cita Fellin e a incerteza informada', () => {
    expect(limitacoes).not.toMatch(/um ou dois quadros/);
    expect(limitacoes).not.toMatch(/erro de (um|dois|1|2) quadros?/);
    expect(limitacoes).toContain('o erro do método não foi medido neste aplicativo');
    expect(limitacoes).toContain('em laboratório, com marcadores, o contato pela altura do calcanhar teve erro absoluto de cerca de 22 a 25 ms (Fellin 2010)');
    expect(limitacoes).toContain('A incerteza informada para os tempos é a maior entre dois quadros (2 ÷ taxa efetiva do vídeo) e 20 ms.');
    expect(limitacoes).not.toContain('têm erro de um quadro');
  });

  it('a limitação da incerteza fala de corrida, de diferença e de variação entre passadas', () => {
    expect(limitacoes).toContain('não há trecho em pé na corrida para medir a oscilação lenta dos pontos');
    expect(limitacoes).toContain('pode aparecer como diferença ou variação entre passadas');
    expect(limitacoes).not.toContain('na marcha');
    expect(descricaoDaIncerteza(protocoloDeCorrida())).toContain('na corrida, que não tem trecho em pé');
    expect(descricaoDaIncerteza(protocoloDeCorrida())).not.toMatch(/marcha/);
    expect(descricaoDaIncerteza(protocoloDeCorrida({ eventos: 'corrida_frontal' }))).toBe(descricaoDaIncerteza(protocoloDeCorrida()));
  });

  it('a descrição da incerteza da marcha e do agachamento não cita a corrida: o texto é o de antes, no laudo e na análise sem medidas', () => {
    expect(DESCRICAO_INCERTEZA).toContain('na marcha, que não tem trecho em pé');
    expect(DESCRICAO_INCERTEZA).not.toMatch(/corrida/);
    for (const id of ['marcha_lateral', 'agachamento_lateral', 'agachamento_frontal'] as const) {
      const p = protocoloDo(id);
      expect(descricaoDaIncerteza(p), id).toBe(DESCRICAO_INCERTEZA);
      expect(analisarMovimento(id, TRILHA_DOS_EVENTOS_A_MAO()).incerteza.descricao, id).toBe(DESCRICAO_INCERTEZA);
      const quebrado = { ...p, articulacoes: [null as never, ...p.articulacoes] };
      const semMedidas = analisarMovimento(quebrado, TRILHA_DOS_EVENTOS_A_MAO());
      expect(semMedidas.avisos.join(' '), id).toMatch(/Erro interno ao analisar/);
      expect(semMedidas.incerteza.descricao, id).toBe(DESCRICAO_INCERTEZA);
    }
  });

  it('a análise da corrida traz a descrição da corrida, também quando nada pôde ser calculado', () => {
    const corrida = protocoloDeCorrida();
    expect(analisarMovimento(corrida, TRILHA_DOS_EVENTOS_A_MAO(), { eventos: [] }).incerteza.descricao).toBe(descricaoDaIncerteza(corrida));
    expect(analisarMovimento(corrida, TRILHA_DOS_EVENTOS_A_MAO(), { eventos: [] }).incerteza.descricao).not.toBe(DESCRICAO_INCERTEZA);
    const quebrado = { ...corrida, articulacoes: [null as never, ...corrida.articulacoes] };
    const semMedidas = analisarMovimento(quebrado, TRILHA_DOS_EVENTOS_A_MAO());
    expect(semMedidas.avisos.join(' ')).toMatch(/Erro interno ao analisar/);
    expect(semMedidas.incerteza.descricao).toBe(descricaoDaIncerteza(corrida));
  });

  it('as limitações comuns da corrida passam nas regras do contrato: 2D, quadros, coluna, vocabulário e caracteres do PDF', () => {
    expect(limitacoes).toMatch(/duas dimensões/);
    expect(limitacoes).toMatch(/(um|dois) quadros?/);
    expect(limitacoes).toMatch(/curvatura da coluna \(inclusive a lombar\)/);
    const permitido = new RegExp('^[\\x20-\\x7E\\u00A0-\\u00FF≥≤−–—·→“”‘’]*$');
    for (const texto of [...limitacoesComuns('corrida'), formulaDaIncerteza(protocoloDeCorrida()), formulaDaIncerteza(protocoloDeCorrida({ eventos: 'corrida_frontal' })), DESCRICAO_INCERTEZA, descricaoDaIncerteza(protocoloDeCorrida())]) {
      expect(termoProibido(texto), texto).toBeNull();
      expect(permitido.test(texto), texto).toBe(true);
    }
    expect(limitacoesComuns('corrida')).toHaveLength(limitacoesComuns('marcha').length);
  });
});

// ---------- P17: só registrada ----------

describe('contato em pisada de mediopé e de antepé (P17)', () => {
  it.todo('a definir na validação com vídeo real: contato achado só pelo calcanhar pode sair tarde em mediopé e antepé; sem limite numérico e sem mudar o método');
});
