import { describe, expect, it } from 'vitest';
import { achadosSemTaxaMinima, detectarAchados, type EntradaAchados } from '../lib/angular/movimento/achados';
import { analisarMovimento, avisoDeIntervaloSemUtilidade } from '../lib/angular/movimento/analisarMovimento';
import { novoCriterio } from '../lib/angular/movimento/criterios';
import { resumir } from '../lib/angular/movimento/estatistica';
import { intervaloCobreOZero } from '../lib/angular/movimento/medidasPorRepeticao';
import { medidaDo, protocoloDo, TAXA_MINIMA_DO_TEMPO_DE_CONTATO_FPS } from '../lib/angular/movimento/protocolos';
import type { AnaliseMovimento, ChaveLado, MedidaPorRepeticao, Protocolo, Repeticao } from '../lib/angular/movimento/tipos';
import { aleatorio } from '../lib/angular/video/figuraSintetica';
import type { TrilhaPose } from '../lib/angular/video/tipos';
import { gerarCorridaLateral, trilhaAgachamentoLateral, trilhaMarcha, verdadeCorridaLateral, type ConfigCorridaLateral } from './movimentoMotorSintetico';

/*
 * Fatia 3 da avaliação de corrida: o motor com o protocolo `corrida_lateral` de verdade, em figuras sintéticas de valor conhecido. Os valores recuperam
 * a verdade dentro da incerteza, a diferença entre os pés vira achado com o pé certo, pés iguais e ruído não viram, a taxa baixa desliga o achado de
 * tempo e a análise avisa. Nada aqui é dado clínico: são curvas inventadas.
 */

const p = protocoloDo('corrida_lateral');

const analisar = (c: ConfigCorridaLateral, opcoes: Parameters<typeof analisarMovimento>[2] = {}): AnaliseMovimento =>
  analisarMovimento(p, gerarCorridaLateral(c), { eventos: verdadeCorridaLateral(c).eventos, ...opcoes });

const medida = (a: AnaliseMovimento, id: string): MedidaPorRepeticao => {
  const m = a.medidas.find((x) => x.def.id === id);
  if (!m) throw new Error(`medida ${id} não encontrada`);
  return m;
};
const media = (a: AnaliseMovimento, id: string, lado: ChaveLado): number => {
  const v = a.resumos[id][lado]?.media;
  if (v === null || v === undefined) throw new Error(`${id}/${lado} sem média`);
  return v;
};
const incerteza = (a: AnaliseMovimento, id: string, lado: ChaveLado): number => {
  const u = medida(a, id).incerteza[lado];
  if (u === null || u === undefined) throw new Error(`${id}/${lado} sem incerteza`);
  return u;
};
const doAchado = (a: AnaliseMovimento, chave: string) => a.achados.filter((x) => x.chave === chave);
const SEMENTES = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const taxa = (n: number, f: (semente: number) => boolean): number => SEMENTES(n).filter(f).length / n;

describe('tempos: recuperam a verdade dos eventos da figura', () => {
  it('tempo de contato 0,22 s e duração da passada 0,70 s nos dois pés, dentro da incerteza informada (20 ms a 120 quadros/s)', () => {
    const a = analisar({});
    for (const lado of ['D', 'E'] as const) {
      expect(media(a, 'tempo_contato', lado)).toBeCloseTo(0.22, 6);
      expect(media(a, 'duracao_passada', lado)).toBeCloseTo(0.7, 6);
      expect(incerteza(a, 'tempo_contato', lado)).toBeCloseTo(0.02, 9);
      expect(incerteza(a, 'duracao_passada', lado)).toBeCloseTo(0.02, 9);
      expect(a.resumos.tempo_contato[lado]?.n).toBeGreaterThanOrEqual(12);
    }
    expect(a.achados).toEqual([]);
  });

  it('cada pé lê o tempo do próprio pé: 0,20 s no D e 0,26 s no E', () => {
    const a = analisar({ tempoContato: { D: 0.2, E: 0.26 } });
    expect(media(a, 'tempo_contato', 'D')).toBeCloseTo(0.2, 6);
    expect(media(a, 'tempo_contato', 'E')).toBeCloseTo(0.26, 6);
    expect(media(a, 'duracao_passada', 'D')).toBeCloseTo(0.7, 6);
  });

  it('a 60 quadros/s a incerteza do tempo é de dois quadros (33 ms), maior que o piso de 20 ms', () => {
    const a = analisar({ fps: 60 });
    expect(incerteza(a, 'tempo_contato', 'D')).toBeCloseTo(2 / 60, 9);
  });
});

describe('os valores recuperam a verdade da figura dentro da incerteza', () => {
  /** O que a figura tem no quadro do evento, sem ruído e sem suavizar: a verdade de cada passada. */
  const verdadeDoQuadro = (c: ConfigCorridaLateral): AnaliseMovimento => analisar({ ...c, ruidoPx: 0 }, { suavizacaoS: 0 });

  /** Medidas que o termo do viés do alisado e o erro do instante cobrem: as lidas no contato e a excursão. O pico e a amplitude do quadril têm o limite dito. */
  const COBERTAS = p.medidas.filter((m) => m.grandeza !== 'tempo' && m.id !== 'extensao_quadril_apoio' && m.id !== 'amplitude_quadril').map((m) => m.id);

  it.each([
    { fps: 120, ruidoPx: 0 }, { fps: 120, ruidoPx: 1 }, { fps: 60, ruidoPx: 0 }, { fps: 60, ruidoPx: 1 },
    { fps: 120, ruidoPx: 0, flexaoContato: { D: 10, E: 10 } }, { fps: 120, ruidoPx: 1, flexaoContato: { D: 25, E: 25 }, flexaoApoio: { D: 40, E: 40 } },
  ] as ConfigCorridaLateral[])('toda passada de toda medida fica a menos de u da verdade: %j', (c) => {
    const lido = analisar({ ...c, semente: 7 });
    const verdade = verdadeDoQuadro({ ...c, semente: 7 });
    let comparadas = 0;
    for (const id of COBERTAS) {
      const m = medida(lido, id), vm = medida(verdade, id);
      for (const lado of m.def.porLado ? (['D', 'E'] as const) : (['unico'] as const)) {
        const u = incerteza(lido, id, lado);
        (m.valores[lado] ?? []).forEach((x, k) => {
          const t = vm.valores[lado]?.[k];
          if (x === null || t === null || t === undefined) return;
          comparadas++;
          expect(Math.abs(x - t), `${id}/${lado} passada ${k + 1}: lido ${x.toFixed(2)}, verdade ${t.toFixed(2)}, u ${u.toFixed(2)}`).toBeLessThanOrEqual(u);
        });
      }
    }
    expect(comparadas).toBeGreaterThan(200);
  });

  it('pico de flexão do joelho de 40°: lê 40° ± u nos dois pés, com e sem ruído', () => {
    for (const ruidoPx of [0, 1]) {
      const a = analisar({ ruidoPx, flexaoApoio: { D: 40, E: 40 } });
      for (const lado of ['D', 'E'] as const) {
        const u = incerteza(a, 'flexao_joelho_pico_apoio', lado);
        expect(u).toBeGreaterThan(0.1);
        expect(Math.abs(media(a, 'flexao_joelho_pico_apoio', lado) - 40), `ruído ${ruidoPx} pé ${lado}`).toBeLessThanOrEqual(u);
        expect(media(a, 'flexao_joelho_pico_apoio', lado)).toBeGreaterThan(39);
        expect(media(a, 'flexao_joelho_pico_apoio', lado)).toBeLessThan(41.5);
      }
    }
  });

  it('flexão do joelho no contato de 10°, 15° e 25°: o intervalo lido cobre o valor da figura, que a série suavizada lê alisado', () => {
    for (const k of [10, 15, 25]) {
      const a = analisar({ flexaoContato: { D: k, E: k } });
      for (const lado of ['D', 'E'] as const) {
        const lido = media(a, 'flexao_joelho_contato', lado), u = incerteza(a, 'flexao_joelho_contato', lado);
        expect(lido, `contato ${k}°`).toBeGreaterThan(k);
        expect(Math.abs(lido - k), `contato ${k}° pé ${lado}: lido ${lido.toFixed(1)} ± ${u.toFixed(1)}`).toBeLessThanOrEqual(u);
      }
    }
  });

  it('o ângulo do pé de retropé de 10° lê perto de 10° no pé que toca com o calcanhar, e a posição do tornozelo segue o avanço pedido', () => {
    const a = analisar({ anguloDoPeNoContato: { D: 10, E: 0 }, avancoDoTornozelo: { D: 0.09, E: 0 } });
    const diferencaDoPe = media(a, 'angulo_pe_contato', 'D') - media(a, 'angulo_pe_contato', 'E');
    expect(diferencaDoPe).toBeGreaterThan(5);
    expect(diferencaDoPe).toBeLessThan(12);
    const difPosicao = media(a, 'posicao_tornozelo_contato', 'D') - media(a, 'posicao_tornozelo_contato', 'E');
    expect(difPosicao).toBeCloseTo((0.09 / 0.9) * 100, 0);
  });

  it('os quadris e o tronco: a inclinação do tronco da figura é a mesma em todas as passadas e a oscilação da pelve sai positiva', () => {
    const a = analisar({});
    expect(a.resumos.inclinacao_tronco_contato.unico?.dp).toBeLessThan(0.01);
    expect(media(a, 'inclinacao_tronco_apoio', 'unico')).toBeGreaterThan(5);
    expect(media(a, 'oscilacao_vertical_pelve', 'unico')).toBeGreaterThan(2);
    expect(a.resumos.oscilacao_vertical_pelve.unico?.n).toBeGreaterThan(20);
  });
});

describe('diferença entre os pés: o achado aparece com o pé certo, e pés iguais não geram', () => {
  const KNEE = 'assimetria_flexao_joelho_apoio_corrida';

  it('pico de flexão do joelho de 50° no pé D contra 35° no E: achado de diferença com lado D, as médias por pé e a frase "nas passadas do pé"', () => {
    const a = analisar({ flexaoApoio: { D: 50, E: 35 } });
    const achados = doAchado(a, KNEE);
    expect(achados).toHaveLength(1);
    const x = achados[0];
    expect(x.lado).toBe('D');
    expect(x.medida).toBe('flexao_joelho_pico_apoio');
    expect(x.gatilho).toBe('assimetria_entre_lados');
    expect(x.situacao).toBe('sem_referencia');
    expect(x.planoCamera).toBe('lateral');
    expect(x.valor).toBeGreaterThan(13);
    expect(x.valor).toBeLessThan(15.5);
    expect((x.valoresPorLado?.D ?? 0) - (x.valoresPorLado?.E ?? 0)).toBeCloseTo(x.valor ?? 0, 6);
    expect(x.superaIncerteza).toBe(true);
    expect(x.descricao).toContain('nas passadas do pé direito');
    expect(x.descricao).toContain('nas passadas do pé esquerdo');
    expect(x.descricao).not.toContain('no lado');
    expect(x.descricao).toContain('Pico de flexão do joelho no apoio');
    expect(x.limitacoes.length).toBeGreaterThan(3);
    expect(x.titulo).toBe('Diferença entre os lados no pico de flexão do joelho no apoio');
  });

  it('invertendo os pés (35° no D e 50° no E) o lado do achado é o E', () => {
    const achados = doAchado(analisar({ flexaoApoio: { D: 35, E: 50 } }), KNEE);
    expect(achados).toHaveLength(1);
    expect(achados[0].lado).toBe('E');
  });

  it('com ruído de 1 px o achado de 50° contra 35° segue no pé D, em quase todas as sementes', () => {
    const resultados = SEMENTES(8).map((semente) => doAchado(analisar({ flexaoApoio: { D: 50, E: 35 }, ruidoPx: 1, semente }), KNEE).map((x) => x.lado));
    expect(resultados.filter((l) => l.length === 1 && l[0] === 'D').length).toBeGreaterThanOrEqual(7);
    expect(resultados.flat().filter((l) => l === 'E')).toEqual([]);
  });

  it('limite conhecido: 45° contra 35° (10°) não vira achado, porque a incerteza do pico (cerca de 7°) é puxada pela quina do contato', () => {
    const a = analisar({ flexaoApoio: { D: 45, E: 35 } });
    const dif = media(a, 'flexao_joelho_pico_apoio', 'D') - media(a, 'flexao_joelho_pico_apoio', 'E');
    expect(dif).toBeGreaterThan(9);
    const uDif = Math.hypot(incerteza(a, 'flexao_joelho_pico_apoio', 'D'), incerteza(a, 'flexao_joelho_pico_apoio', 'E'));
    expect(dif).toBeLessThan(uDif);
    expect(doAchado(a, KNEE)).toEqual([]);
  });

  it('pés iguais não geram nenhum achado de diferença, sem e com ruído branco de 1 px', () => {
    expect(analisar({ flexaoApoio: { D: 45, E: 45 } }).achados).toEqual([]);
    for (const semente of SEMENTES(6)) {
      const a = analisar({ flexaoApoio: { D: 45, E: 45 }, ruidoPx: 1, semente });
      expect(a.achados.filter((x) => x.gatilho === 'assimetria_entre_lados'), `semente ${semente}`).toEqual([]);
    }
  });

  it('tempo de contato 0,20 s no D e 0,26 s no E (120 quadros/s): achado de diferença com lado E, de cerca de 0,06 s', () => {
    const achados = doAchado(analisar({ tempoContato: { D: 0.2, E: 0.26 } }), 'assimetria_tempo_contato_corrida');
    expect(achados).toHaveLength(1);
    expect(achados[0].lado).toBe('E');
    expect(achados[0].medida).toBe('tempo_contato');
    expect(achados[0].valor).toBeCloseTo(0.06, 4);
    expect(achados[0].unidade).toBe('s');
    expect(achados[0].descricao).toContain('nas passadas do pé esquerdo');
  });

  it('posição do tornozelo 0,10 m mais à frente no pé D: achado de diferença nas duas medidas do contato que a figura muda, com lado D e o pé nomeado', () => {
    const a = analisar({ avancoDoTornozelo: { D: 0.1, E: 0 } });
    const posicao = doAchado(a, 'posicao_pe_contato_corrida');
    expect(posicao).toHaveLength(1);
    expect(posicao[0].lado).toBe('D');
    expect(posicao[0].valor).toBeCloseTo(11.1, 0);
    expect(posicao[0].unidade).toBe('% do comprimento da perna');
    expect(posicao[0].descricao).toContain('nas passadas do pé direito');
    expect(posicao[0].limitacoes.join(' ')).toContain('substituto do sobrepasso');
  });

  it('tronco inclinado, pelve e dorsiflexão: sem critério do profissional não há achado, mesmo com os pés diferentes', () => {
    const a = analisar({ flexaoContato: { D: 10, E: 25 } });
    expect(doAchado(a, 'inclinacao_tronco_corrida')).toEqual([]);
    expect(a.achados.filter((x) => ['dorsiflexao_contato', 'oscilacao_vertical_pelve', 'duracao_passada'].includes(x.medida))).toEqual([]);
  });
});

describe('ruído nos pontos: a corrida não gera mais achado que a marcha no mesmo teste', () => {
  const COM_ACHADO = (a: AnaliseMovimento) => a.achados.length > 0;

  function comRuidoAR(trilha: TrilhaPose, sigma: number, phi: number, semente: number): TrilhaPose {
    const rnd = aleatorio(semente);
    const g = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.732;
    const estado: Record<string, number> = {};
    const inovacao = sigma * Math.sqrt(1 - phi * phi);
    return {
      ...trilha,
      quadros: trilha.quadros.map((q) => {
        const pontos: typeof q.pontos = {};
        for (const [nome, ponto] of Object.entries(q.pontos)) {
          estado[`${nome}x`] = phi * (estado[`${nome}x`] ?? g() * sigma) + inovacao * g();
          estado[`${nome}y`] = phi * (estado[`${nome}y`] ?? g() * sigma) + inovacao * g();
          pontos[nome] = { ...ponto, x: ponto.x + estado[`${nome}x`], y: ponto.y + estado[`${nome}y`] };
        }
        return { ...q, pontos };
      }),
    };
  }

  it.each([1, 1.5, 2])('ruído branco de %s px em passadas idênticas (20 sementes): a fração de vídeos com achado não passa a da marcha', (ruidoPx) => {
    const corrida = taxa(20, (semente) => COM_ACHADO(analisar({ ruidoPx, semente })));
    const marcha = taxa(20, (semente) => COM_ACHADO(analisarMovimento('marcha_lateral', trilhaMarcha({ ruidoPx, semente }))));
    expect(corrida).toBeLessThanOrEqual(marcha);
    expect(corrida).toBeLessThanOrEqual(0.05);
  });

  it('ruído branco de 1 px e 2 px a 60 e a 120 quadros/s com os eventos achados pelo detector: nenhum vídeo gera achado', () => {
    for (const fps of [60, 120]) {
      for (const ruidoPx of [1, 2]) {
        const n = taxa(10, (semente) => COM_ACHADO(analisarMovimento(p, gerarCorridaLateral({ fps, ruidoPx, semente }))));
        expect(n, `${fps} q/s, ${ruidoPx} px`).toBe(0);
      }
    }
  });

  it('ruído lento (AR(1) de 2 px e coeficiente 0,9) em passadas idênticas: poucos vídeos geram achado; sem a exclusão do ângulo do pé, a maioria a 120 quadros/s e uma boa parte a 60', () => {
    const semExclusao = { ...p, achados: p.achados.map((a) => ({ ...a, semGatilhosNaMedida: undefined })) };
    const eventosDe = (fps: number) => verdadeCorridaLateral({ fps }).eventos;
    const taxaComRuidoLento = (fps: number, protocolo: typeof p) =>
      taxa(20, (semente) => COM_ACHADO(analisarMovimento(protocolo, comRuidoAR(gerarCorridaLateral({ fps, semente }), 2, 0.9, semente), { eventos: eventosDe(fps) })));
    for (const fps of [120, 60]) expect(taxaComRuidoLento(fps, p), `${fps} q/s com a exclusão`).toBeLessThanOrEqual(0.1);
    expect(taxaComRuidoLento(120, semExclusao), '120 q/s sem a exclusão').toBeGreaterThanOrEqual(0.5);
    expect(taxaComRuidoLento(60, semExclusao), '60 q/s sem a exclusão').toBeGreaterThanOrEqual(0.2);
    const marcha = taxa(20, (semente) => COM_ACHADO(analisarMovimento('marcha_lateral', comRuidoAR(trilhaMarcha({ semente }), 2, 0.9, semente))));
    expect(marcha).toBeLessThanOrEqual(0.1);
  }, 60000);

  it('o ângulo do pé tem a incerteza pequena e o desvio entre passadas do mesmo tamanho com ruído lento: é por isso que ele não dispara por variação', () => {
    const a = analisarMovimento(p, comRuidoAR(gerarCorridaLateral({ semente: 3 }), 2, 0.9, 3), { eventos: verdadeCorridaLateral({}).eventos });
    const u = incerteza(a, 'angulo_pe_contato', 'D');
    const dp = a.resumos.angulo_pe_contato.D?.dp ?? 0;
    expect(dp).toBeGreaterThan(0.5 * u);
    expect(u).toBeLessThan(incerteza(a, 'angulo_tibia_contato', 'D'));
  });
});

describe('taxas com ruído branco de 1,5 px em 30 sementes (como movimentoMotorTaxas.test.ts, para a corrida)', () => {
  const N = 30;
  const comRuido = (c: ConfigCorridaLateral, semente: number): ConfigCorridaLateral => ({ ...c, ruidoPx: 1.5, semente });
  /** Fração das sementes em que o achado de diferença entre os pés aparece, com o pé dado; com `detector`, os eventos vêm do detector e não da verdade da figura. */
  const achaEm = (c: ConfigCorridaLateral, chave: string, lado: 'D' | 'E', detector = false): number =>
    SEMENTES(N).filter((semente) => {
      const cfg = comRuido(c, semente);
      const a = detector ? analisarMovimento(p, gerarCorridaLateral(cfg)) : analisar(cfg);
      return doAchado(a, chave).some((x) => x.gatilho === 'assimetria_entre_lados' && x.lado === lado);
    }).length / N;
  const TEMPO = 'assimetria_tempo_contato_corrida', JOELHO = 'assimetria_flexao_joelho_apoio_corrida', POSICAO = 'posicao_pe_contato_corrida';

  it('pico de flexão do joelho de 50° contra 35°: acha em todas as sementes, apontando o pé D e nunca o E', () => {
    expect(achaEm({ flexaoApoio: { D: 50, E: 35 } }, JOELHO, 'D')).toBeGreaterThanOrEqual(0.95);
    expect(achaEm({ flexaoApoio: { D: 50, E: 35 } }, JOELHO, 'E')).toBe(0);
    expect(achaEm({ flexaoApoio: { D: 35, E: 50 } }, JOELHO, 'E')).toBeGreaterThanOrEqual(0.95);
  }, 60000);

  it('tempo de contato de 0,20 s contra 0,26 s a 120 quadros/s: acha em todas as sementes e aponta o pé E', () => {
    expect(achaEm({ tempoContato: { D: 0.2, E: 0.26 } }, TEMPO, 'E')).toBeGreaterThanOrEqual(0.95);
    expect(achaEm({ tempoContato: { D: 0.2, E: 0.26 } }, TEMPO, 'D')).toBe(0);
  }, 60000);

  it('tempo de contato com 20 ms de diferença (0,22 s contra 0,24 s) não vira achado: a incerteza dos tempos tem piso de 20 ms', () => {
    expect(achaEm({ tempoContato: { D: 0.22, E: 0.24 } }, TEMPO, 'E')).toBeLessThanOrEqual(0.1);
    expect(achaEm({ tempoContato: { D: 0.24, E: 0.22 } }, TEMPO, 'D')).toBeLessThanOrEqual(0.1);
  }, 60000);

  it('tornozelo 0,10 m mais à frente do quadril no pé D (11% da perna): acha a posição do tornozelo no pé D em todas as sementes', () => {
    expect(achaEm({ avancoDoTornozelo: { D: 0.1, E: 0 } }, POSICAO, 'D')).toBeGreaterThanOrEqual(0.95);
    expect(achaEm({ avancoDoTornozelo: { D: 0.1, E: 0 } }, POSICAO, 'E')).toBe(0);
  }, 60000);

  it('com os eventos achados pelo detector (e não os da figura), a diferença de tempo e a de joelho seguem apontando o pé certo', () => {
    expect(achaEm({ tempoContato: { D: 0.2, E: 0.26 } }, TEMPO, 'E', true)).toBeGreaterThanOrEqual(0.9);
    expect(achaEm({ flexaoApoio: { D: 55, E: 35 } }, JOELHO, 'D', true)).toBeGreaterThanOrEqual(0.9);
  }, 60000);

  it('vídeo simétrico: nenhuma semente gera achado, com os eventos da figura nem com os do detector', () => {
    const algum = (detector: boolean): number => SEMENTES(N).filter((semente) => {
      const cfg = comRuido({}, semente);
      return (detector ? analisarMovimento(p, gerarCorridaLateral(cfg)) : analisar(cfg)).achados.length > 0;
    }).length / N;
    expect(algum(false)).toBe(0);
    expect(algum(true)).toBe(0);
  }, 60000);
});

describe('gatilho por variação e passada discrepante: valem para a tíbia e o joelho no contato, não para o ângulo do pé', () => {
  const rep = (k: number): Repeticao => ({
    numero: k + 1, lado: k % 2 === 0 ? 'D' : 'E', inicioI: k * 80, fundoI: k * 80 + 30, fimI: k * 80 + 80, inicioT: k * 0.67, fundoT: k * 0.67 + 0.25, fimT: k * 0.67 + 0.67, duracao: 0.67, sinalizadores: [],
  });
  const repeticoes = Array.from({ length: 14 }, (_, k) => rep(k));
  const doPe = (lado: 'D' | 'E', valores: number[]): (number | null)[] => repeticoes.map((r, k) => (r.lado === lado ? valores[Math.floor(k / 2)] : null));
  const montarMedida = (id: string, d: number[], e: number[], u = 1): MedidaPorRepeticao => {
    const def = p.medidas.find((m) => m.id === id)!;
    return { def, valores: { D: doPe('D', d), E: doPe('E', e) }, incerteza: { D: u, E: u }, avisos: [] };
  };
  const entrada = (medidas: MedidaPorRepeticao[], extra: Partial<EntradaAchados> = {}): EntradaAchados => ({
    protocolo: p, repeticoes, medidas,
    resumos: Object.fromEntries(medidas.map((m) => [m.def.id, { D: resumir(m.valores.D ?? []), E: resumir(m.valores.E ?? []) }])),
    refsPx: {}, criterios: [], escalaCmPorPixel: null, ...extra,
  });
  // O pé D varia muito entre passadas (valores de 0 a 12, dp bem maior que u = 1) e há uma passada que sai do padrão no E; o pé E é estável.
  const variavel = [0, 6, 12, 3, 9, 1, 11];
  const estavel = [5, 5, 5, 5, 5, 5, 5];
  const comOutlier = [5, 5.2, 4.8, 5.1, 4.9, 5, 40];

  it('a mesma série dispara variação e passada discrepante na tíbia, e não no ângulo do pé', () => {
    const medidas = [montarMedida('angulo_pe_contato', variavel, comOutlier), montarMedida('angulo_tibia_contato', variavel, comOutlier), montarMedida('flexao_joelho_contato', estavel, estavel)];
    const x = detectarAchados(entrada(medidas));
    const doTibia = x.filter((a) => a.medida === 'angulo_tibia_contato').map((a) => a.gatilho).sort();
    expect(doTibia).toContain('variacao_entre_repeticoes');
    expect(doTibia).toContain('repeticao_discrepante');
    const doPeAngulo = x.filter((a) => a.medida === 'angulo_pe_contato');
    expect(doPeAngulo.filter((a) => a.gatilho === 'variacao_entre_repeticoes' || a.gatilho === 'repeticao_discrepante')).toEqual([]);
    expect(x.filter((a) => a.medida === 'flexao_joelho_contato')).toEqual([]);
  });

  it('a diferença entre os pés (a) ainda vale para o ângulo do pé, e o critério do profissional também', () => {
    const medidas = [montarMedida('angulo_pe_contato', [20, 20.5, 19.5, 20.2, 19.8, 20, 20.1], [5, 5.2, 4.8, 5.1, 4.9, 5, 5.1], 1), montarMedida('angulo_tibia_contato', estavel, estavel), montarMedida('flexao_joelho_contato', estavel, estavel)];
    const a = detectarAchados(entrada(medidas));
    expect(a.map((x) => [x.chave, x.medida, x.gatilho, x.lado])).toEqual([['padrao_contato_pe_corrida', 'angulo_pe_contato', 'assimetria_entre_lados', 'D']]);
    const criterio = { ...novoCriterio({ id: 'c1', chave: 'padrao_contato_pe_corrida', metrica: 'angulo_pe_contato', operador: '<=', valor: 10, unidade: '°', rotulo: 'ângulo do pé ≤ 10°', definidoPor: 'Profissional de teste' }), ativo: true };
    const comCriterio = detectarAchados(entrada(medidas, { criterios: [criterio] }));
    expect(comCriterio.filter((x) => x.gatilho === 'criterio_profissional').map((x) => [x.medida, x.lado, x.situacao])).toEqual([['angulo_pe_contato', 'D', 'fora_do_criterio'], ['angulo_pe_contato', 'E', 'dentro_do_criterio']]);
  });
});

describe('taxa mínima do achado (taxaMinimaFps)', () => {
  const tempoDiferente: ConfigCorridaLateral = { tempoContato: { D: 0.2, E: 0.26 } };

  it('a 60 quadros/s o achado de tempo de contato não é avaliado e a análise avisa; a tabela de medidas segue com os tempos', () => {
    const a = analisar({ ...tempoDiferente, fps: 60 });
    expect(doAchado(a, 'assimetria_tempo_contato_corrida')).toEqual([]);
    expect(a.achados.filter((x) => x.medida === 'tempo_contato')).toEqual([]);
    const aviso = a.avisos.filter((x) => x.includes('não foi avaliado'));
    expect(aviso).toHaveLength(1);
    expect(aviso[0]).toBe('Com 60 quadros por segundo cada quadro vale cerca de 17 ms: o achado "Diferença entre os lados no tempo de contato" exige 100 quadros por segundo ou mais e não foi avaliado. A medida segue na tabela, como observação.');
    expect(media(a, 'tempo_contato', 'D')).toBeCloseTo(0.2, 6);
    expect(media(a, 'tempo_contato', 'E')).toBeCloseTo(0.26, 6);
  });

  it('a 120 quadros/s o mesmo vídeo gera o achado e não há aviso de taxa', () => {
    const a = analisar({ ...tempoDiferente, fps: 120 });
    expect(doAchado(a, 'assimetria_tempo_contato_corrida')).toHaveLength(1);
    expect(a.avisos.filter((x) => x.includes('não foi avaliado'))).toEqual([]);
  });

  it('100 quadros/s é o limite: a 100 avalia, a 99 não avalia', () => {
    expect(doAchado(analisar({ ...tempoDiferente, fps: 100 }), 'assimetria_tempo_contato_corrida')).toHaveLength(1);
    const a99 = analisar({ ...tempoDiferente, fps: 99 });
    expect(doAchado(a99, 'assimetria_tempo_contato_corrida')).toEqual([]);
    expect(a99.avisos.join(' ')).toContain('Com 99 quadros por segundo cada quadro vale cerca de 10 ms');
  });

  it('só o achado de tempo é desligado: os outros achados do mesmo vídeo a 60 quadros/s continuam sendo avaliados', () => {
    const a = analisar({ fps: 60, tempoContato: { D: 0.2, E: 0.26 }, flexaoApoio: { D: 55, E: 35 } });
    expect(doAchado(a, 'assimetria_tempo_contato_corrida')).toEqual([]);
    expect(doAchado(a, 'assimetria_flexao_joelho_apoio_corrida')).toHaveLength(1);
    expect(a.avisos.filter((x) => x.includes('não foi avaliado'))).toHaveLength(1);
  });

  it('um critério do profissional sobre o tempo de contato também não é avaliado abaixo da taxa mínima', () => {
    const criterio = { ...novoCriterio({ id: 'c1', chave: 'assimetria_tempo_contato_corrida', metrica: 'tempo_contato', operador: '<=', valor: 0.02, unidade: 's', rotulo: 'diferença do tempo ≤ 0,02 s', definidoPor: 'Profissional de teste' }), ativo: true };
    expect(analisar({ ...tempoDiferente, fps: 120 }, { criterios: [criterio] }).achados.filter((x) => x.gatilho === 'criterio_profissional')).toHaveLength(1);
    expect(analisar({ ...tempoDiferente, fps: 60 }, { criterios: [criterio] }).achados.filter((x) => x.gatilho === 'criterio_profissional')).toEqual([]);
  });

  it('achadosSemTaxaMinima lista só o achado que exige taxa maior que a efetiva', () => {
    expect(achadosSemTaxaMinima(p, 60).map((a) => a.chave)).toEqual(['assimetria_tempo_contato_corrida']);
    expect(achadosSemTaxaMinima(p, 99.9).map((a) => a.chave)).toEqual(['assimetria_tempo_contato_corrida']);
    expect(achadosSemTaxaMinima(p, 100)).toEqual([]);
    expect(achadosSemTaxaMinima(p, 100 - 1e-9)).toEqual([]);
    expect(achadosSemTaxaMinima(p, 240)).toEqual([]);
    expect(achadosSemTaxaMinima(protocoloDo('marcha_lateral'), 10)).toEqual([]);
    expect(achadosSemTaxaMinima(protocoloDo('agachamento_lateral'), 10)).toEqual([]);
    expect(TAXA_MINIMA_DO_TEMPO_DE_CONTATO_FPS).toBe(100);
  });

  it('detectarAchados sem a taxa (ou com a taxa suficiente) avalia todos os achados', () => {
    const medidas: MedidaPorRepeticao[] = [p.medidas.find((m) => m.id === 'tempo_contato')!].map((def) => ({
      def, valores: { D: [0.2, 0.2, 0.2, 0.2], E: [0.3, 0.3, 0.3, 0.3] }, incerteza: { D: 0.02, E: 0.02 }, avisos: [],
    }));
    const repeticoes: Repeticao[] = [0, 1, 2, 3].map((k) => ({
      numero: k + 1, lado: 'D', inicioI: k, fundoI: k, fimI: k, inicioT: k, fundoT: k, fimT: k, duracao: 0.7, sinalizadores: [],
    }));
    const base: EntradaAchados = {
      protocolo: p, repeticoes, medidas, resumos: { tempo_contato: { D: resumir(medidas[0].valores.D ?? []), E: resumir(medidas[0].valores.E ?? []) } }, refsPx: {}, criterios: [], escalaCmPorPixel: null,
    };
    expect(detectarAchados(base)).toHaveLength(1);
    expect(detectarAchados({ ...base, taxaEfetivaFps: 120 })).toHaveLength(1);
    expect(detectarAchados({ ...base, taxaEfetivaFps: 100 })).toHaveLength(1);
    expect(detectarAchados({ ...base, taxaEfetivaFps: 59 })).toHaveLength(0);
  });

  it('a marcha e o agachamento não têm taxa mínima: o mesmo vídeo de marcha a 30 quadros/s avalia o achado de tempo de apoio', () => {
    const a = analisarMovimento('marcha_lateral', trilhaMarcha({ duracao: 16, apoio: { D: 0.7, E: 0.5 } }));
    expect(a.achados.some((x) => x.chave === 'assimetria_tempo_apoio')).toBe(true);
    expect(a.avisos.join(' ')).not.toContain('não foi avaliado');
  });

  it('trilha sem quadros: nenhum aviso de taxa (a análise já diz que não há o que analisar)', () => {
    const a = analisarMovimento(p, { fps: 30, largura: 640, altura: 480, quadros: [] });
    expect(a.avisos.join(' ')).toContain('A trilha não tem quadros');
    expect(a.avisos.join(' ')).not.toContain('não foi avaliado');
  });
});

describe('CI-04: aviso das medidas lidas no contato cujo intervalo cobre o zero', () => {
  const FRASE = 'incerteza maior ou igual ao próprio valor médio (o intervalo cobre o zero)';
  const avisoDoIntervalo = (a: AnaliseMovimento): string[] => a.avisos.filter((x) => x.includes(FRASE));

  /** As medidas lidas num evento do pé (valor no contato e excursão) cujo valor médio é menor ou igual à incerteza, em algum pé. */
  const queCobremOZero = (a: AnaliseMovimento): string[] => {
    const nomes = new Set<string>();
    for (const m of a.medidas) {
      if (m.def.extracao !== 'valor_no_marco' && m.def.extracao !== 'excursao_desde_o_inicio') continue;
      if (m.def.grandeza === 'tempo') continue;
      for (const lado of Object.keys(m.incerteza) as ChaveLado[]) {
        const u = m.incerteza[lado];
        const v = a.resumos[m.def.id][lado]?.media;
        if (typeof u === 'number' && typeof v === 'number' && u >= Math.abs(v)) nomes.add(m.def.nome);
      }
    }
    return [...nomes];
  };

  it('a 30 quadros/s o aviso existe, cita cada medida cuja incerteza passa do valor e diz até que taxa mais quadros ajudam (100, o piso de 20 ms)', () => {
    const a = analisar({ fps: 30 });
    const avisos = avisoDoIntervalo(a);
    expect(avisos).toHaveLength(1);
    const esperadas = queCobremOZero(a);
    expect(esperadas.length).toBeGreaterThan(3);
    for (const nome of esperadas) expect(avisos[0], nome).toContain(nome);
    expect(avisos[0]).toContain('Com 30 quadros por segundo,');
    expect(a.avisos[a.avisos.length - 1]).toBe(avisos[0]);
    expect(avisos[0]).toContain(`${esperadas.length} medidas lidas no contato têm ${FRASE}`);
    expect(avisos[0]).toContain('Flexão do joelho no contato, pé direito e esquerdo');
    expect(avisos[0]).toContain('Mais quadros por segundo diminuem o erro do instante do contato até 100 (piso de 20 ms): grave e analise com essa taxa ou mais.');
  });

  it('não cita medida cujo valor é maior que a incerteza, nem medida que não é lida no contato', () => {
    const a = analisar({ fps: 120 });
    const [aviso] = avisoDoIntervalo(a);
    expect(aviso).toBeDefined();
    const cobrem = queCobremOZero(a);
    for (const m of a.medidas) {
      if (cobrem.includes(m.def.nome)) continue;
      expect(aviso, m.def.nome).not.toContain(m.def.nome);
    }
    expect(aviso).not.toContain('Pico de flexão do joelho no apoio');
    expect(aviso).not.toContain('Tempo de contato');
    expect(aviso).not.toContain('Amplitude do quadril');
    expect(media(a, 'flexao_joelho_contato', 'D')).toBeGreaterThan(incerteza(a, 'flexao_joelho_contato', 'D'));
    expect(aviso).not.toContain('Flexão do joelho no contato');
  });

  it('a 120 quadros/s o texto troca a recomendação por "já está no piso": mais quadros não diminuem o erro do instante', () => {
    const [aviso] = avisoDoIntervalo(analisar({ fps: 120 }));
    expect(aviso).toContain('O erro do instante do contato já está no piso de 20 ms (a partir de 100 quadros por segundo): mais quadros não o diminuem.');
    expect(aviso).not.toContain('grave e analise com essa taxa ou mais');
  });

  it('a conta do piso vem do protocolo: quadros de incerteza × 1000 ÷ piso em ms', () => {
    const { quadrosDeIncertezaDoTempo, pisoDeIncertezaDoTempoMs } = p.passadas as NonNullable<Protocolo['passadas']>;
    expect((quadrosDeIncertezaDoTempo * 1000) / (pisoDeIncertezaDoTempoMs as number)).toBe(100);
    expect(avisoDoIntervalo(analisar({ fps: 99 }))[0]).toContain('até 100 (piso de 20 ms)');
    expect(avisoDoIntervalo(analisar({ fps: 100 }))[0]).toContain('já está no piso de 20 ms');
  });

  it('a medida sem pé (tronco) é citada sem "pé", e uma medida que cobre o zero só em um dos pés cita só esse pé', () => {
    const a = analisar({ fps: 30 });
    const [aviso] = avisoDoIntervalo(a);
    expect(aviso).not.toMatch(/Inclinação do tronco no contato, pé/);
    const so1 = analisar({ fps: 60, ruidoPx: 1.5, semente: 3 });
    const [aviso1] = avisoDoIntervalo(so1);
    expect(aviso1).toMatch(/Excursão do joelho no apoio, pé direito;/);
  });

  it('marcha e agachamento não ganham o aviso (só a corrida soma o erro do instante à incerteza)', () => {
    const marcha = analisarMovimento('marcha_lateral', trilhaMarcha({ duracao: 16 }));
    const agachamento = analisarMovimento('agachamento_lateral', trilhaAgachamentoLateral());
    for (const a of [marcha, agachamento]) expect(a.avisos.filter((x) => x.includes('o intervalo cobre o zero'))).toEqual([]);
  });

  it('um protocolo de passadas que não soma o erro do instante do evento (eventos de marcha) não ganha o aviso, mesmo com medidas lidas no contato', () => {
    const comoMarcha: Protocolo = { ...p, passadas: { ...(p.passadas as NonNullable<Protocolo['passadas']>), eventos: 'marcha' } };
    const c: ConfigCorridaLateral = { fps: 30 };
    const a = analisarMovimento(comoMarcha, gerarCorridaLateral(c), { eventos: verdadeCorridaLateral(c).eventos });
    expect(a.medidas.some((m) => m.def.extracao === 'valor_no_marco')).toBe(true);
    expect(a.avisos.filter((x) => x.includes('o intervalo cobre o zero'))).toEqual([]);
    expect(avisoDoIntervalo(analisar(c))).toHaveLength(1);
  });

  describe('a função do aviso, com medidas montadas à mão', () => {
    const medidaMontada = (id: string, incertezas: Partial<Record<ChaveLado, number | null>>): MedidaPorRepeticao => ({
      def: medidaDo(p, id) as NonNullable<ReturnType<typeof medidaDo>>, valores: {}, incerteza: incertezas, avisos: [],
    });
    const resumosMontados = (id: string, medias: Partial<Record<ChaveLado, number | null>>) => ({
      [id]: Object.fromEntries(Object.entries(medias).map(([lado, m]) => [lado, { ...resumir(m === null ? [] : [m]), media: m }])),
    });
    const comoMarcha: Protocolo = { ...p, passadas: { ...(p.passadas as NonNullable<Protocolo['passadas']>), eventos: 'marcha' } };

    it('cita só o pé cujo intervalo cobre o zero, e só a medida lida no contato', () => {
      const medidas = [medidaMontada('flexao_joelho_contato', { D: 5, E: 0.5 }), medidaMontada('flexao_joelho_pico_apoio', { D: 50, E: 50 })];
      const resumos = { ...resumosMontados('flexao_joelho_contato', { D: 1, E: 1 }), ...resumosMontados('flexao_joelho_pico_apoio', { D: 1, E: 1 }) };
      const aviso = avisoDeIntervaloSemUtilidade(p, medidas, resumos, 30) ?? '';
      expect(aviso).toContain('1 medida lida no contato tem incerteza maior ou igual ao próprio valor médio');
      expect(aviso).toContain('Flexão do joelho no contato, pé direito.');
      expect(aviso).not.toContain('esquerdo');
      expect(aviso).not.toContain('Pico de flexão do joelho no apoio');
    });

    it('sem medida lida no contato com intervalo largo, sem valor ou sem incerteza: nenhum aviso', () => {
      expect(avisoDeIntervaloSemUtilidade(p, [medidaMontada('flexao_joelho_contato', { D: 0.5, E: 0.5 })], resumosMontados('flexao_joelho_contato', { D: 1, E: 1 }), 30)).toBeNull();
      expect(avisoDeIntervaloSemUtilidade(p, [medidaMontada('flexao_joelho_contato', { D: 5, E: 5 })], resumosMontados('flexao_joelho_contato', { D: null, E: null }), 30)).toBeNull();
      expect(avisoDeIntervaloSemUtilidade(p, [medidaMontada('flexao_joelho_contato', { D: null, E: null })], resumosMontados('flexao_joelho_contato', { D: 1, E: 1 }), 30)).toBeNull();
      expect(avisoDeIntervaloSemUtilidade(p, [medidaMontada('flexao_joelho_contato', { D: 5 })], {}, 30)).toBeNull();
    });

    it('a medida lida no contato que não é por pé (tronco) é citada sem pé, e a excursão também conta como lida no contato', () => {
      const medidas = [medidaMontada('inclinacao_tronco_contato', { unico: 4 }), medidaMontada('excursao_joelho_apoio', { E: 4 })];
      const resumos = { ...resumosMontados('inclinacao_tronco_contato', { unico: 2 }), ...resumosMontados('excursao_joelho_apoio', { E: -3 }) };
      const aviso = avisoDeIntervaloSemUtilidade(p, medidas, resumos, 30) ?? '';
      expect(aviso).toContain('2 medidas lidas no contato têm');
      expect(aviso).toContain('Inclinação do tronco no contato;');
      expect(aviso).toContain('Excursão do joelho no apoio, pé esquerdo.');
    });

    it('só protocolo de corrida soma o erro do instante: marcha, eventos de marcha e agachamento recebem null mesmo com intervalo largo', () => {
      const medidas = [medidaMontada('flexao_joelho_contato', { D: 5, E: 5 })];
      const resumos = resumosMontados('flexao_joelho_contato', { D: 1, E: 1 });
      expect(avisoDeIntervaloSemUtilidade(p, medidas, resumos, 30)).not.toBeNull();
      expect(avisoDeIntervaloSemUtilidade(comoMarcha, medidas, resumos, 30)).toBeNull();
      expect(avisoDeIntervaloSemUtilidade(protocoloDo('marcha_lateral'), medidas, resumos, 30)).toBeNull();
      expect(avisoDeIntervaloSemUtilidade(protocoloDo('agachamento_lateral'), medidas, resumos, 30)).toBeNull();
    });

    it('sem piso no protocolo o aviso não diz até que taxa mais quadros ajudam', () => {
      const semPiso: Protocolo = { ...p, passadas: { ...(p.passadas as NonNullable<Protocolo['passadas']>), pisoDeIncertezaDoTempoMs: undefined } };
      const aviso = avisoDeIntervaloSemUtilidade(semPiso, [medidaMontada('flexao_joelho_contato', { D: 5 })], resumosMontados('flexao_joelho_contato', { D: 1 }), 30) ?? '';
      expect(aviso).toContain('Nesses casos o valor no contato informa pouco.');
      expect(aviso).not.toContain('piso');
      expect(aviso).not.toContain('grave e analise');
    });
  });

  it('sem nenhuma passada completa não há aviso de intervalo', () => {
    const a = analisarMovimento(p, { fps: 30, largura: 640, altura: 480, quadros: [] });
    expect(avisoDoIntervalo(a)).toEqual([]);
  });

  it('intervaloCobreOZero: igual conta (≥), sinal do valor não importa e falta de valor ou de incerteza nunca avisa', () => {
    expect(intervaloCobreOZero(3, 3)).toBe(true);
    expect(intervaloCobreOZero(3, -3)).toBe(true);
    expect(intervaloCobreOZero(2.99, 3)).toBe(false);
    expect(intervaloCobreOZero(5, 0)).toBe(true);
    expect(intervaloCobreOZero(null, 3)).toBe(false);
    expect(intervaloCobreOZero(3, null)).toBe(false);
    expect(intervaloCobreOZero(undefined, undefined)).toBe(false);
    expect(intervaloCobreOZero(Number.NaN, 3)).toBe(false);
    expect(intervaloCobreOZero(3, Number.POSITIVE_INFINITY)).toBe(false);
  });
});

describe('VF-03: poucas passadas completas (de 1 a 5): a análise avisa que o intervalo cobre o zero', () => {
  it('figura de 2 s a 120 quadros/s: sobram poucas passadas completas e o aviso das medidas lidas no contato aparece, com a taxa que a análise usou', () => {
    const a = analisar({ duracao: 2 });
    const completas = a.repeticoes.filter((r) => !r.sinalizadores.includes('incompleta'));
    expect(completas.length).toBeGreaterThanOrEqual(1);
    expect(completas.length).toBeLessThanOrEqual(5);
    const avisos = a.avisos.filter((x) => x.includes('o intervalo cobre o zero'));
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain('Com 120 quadros por segundo');
  });
});
