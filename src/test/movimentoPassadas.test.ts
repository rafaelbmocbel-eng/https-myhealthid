import { describe, expect, it } from 'vitest';
import { detectarAchados } from '../lib/angular/movimento/achados';
import { analisarMovimento } from '../lib/angular/movimento/analisarMovimento';
import { resumir } from '../lib/angular/movimento/estatistica';
import { montarLaudo } from '../lib/angular/movimento/laudo';
import { incertezaDoTempoS, quadrosDeIncertezaDoTempo } from '../lib/angular/movimento/medidasPorRepeticao';
import { ehProtocoloDePassadas, formulaDaIncerteza, medidaDo, PROTOCOLOS, protocoloDo } from '../lib/angular/movimento/protocolos';
import { PASSADA_MARCHA_S, repeticoesDaMarcha } from '../lib/angular/movimento/repeticoes';
import type { AnaliseMovimento, EntradaPontoPerdido, MedidaPorRepeticao, PassadasDoProtocolo, Protocolo } from '../lib/angular/movimento/tipos';
import type { EventoPasso } from '../lib/angular/video/eventos';
import type { Lado } from '../lib/angular/video/tipos';
import { achado, analiseFixa, BIBLIOTECA_FIXA, contexto, criterioAtivo } from './movimentoLaudoFixtures';
import { eventosVerdadeMarcha, trilhaAgachamentoLateral, trilhaMarcha } from './movimentoMotorSintetico';

/*
 * Protocolos de passadas (fatia 0 da avaliação de corrida): o que antes dependia de `gesto === 'marcha'` passou a depender do campo
 * `passadas` do protocolo. Ainda não existe protocolo de corrida; os testes montam um, copiando o da marcha e trocando o gesto e as
 * passadas. Assim, voltar qualquer ponto a `gesto === 'marcha'` quebra algum teste daqui.
 */

const FPS = 30;

const PASSADAS_DA_CORRIDA: PassadasDoProtocolo = {
  eventos: 'corrida_lateral', duracaoMinS: 0.3, duracaoMaxS: 1.6, quadrosDeIncertezaDoTempo: 2, pisoDeIncertezaDoTempoMs: 20,
};

/** Protocolo de passadas de outro gesto: a marcha com o gesto e as passadas trocados (cópia, o protocolo real não muda). */
const protocoloDeCorrida = (passadas: Partial<PassadasDoProtocolo> = {}): Protocolo => ({
  ...protocoloDo('marcha_lateral'), gesto: 'corrida', passadas: { ...PASSADAS_DA_CORRIDA, ...passadas },
});

/** A marcha sem o campo `passadas`, ainda com gesto marcha: a repetição deixa de ser tratada como passada. */
const marchaSemPassadas = (): Protocolo => ({ ...protocoloDo('marcha_lateral'), passadas: undefined });

/**
 * Troca o gesto e as passadas do protocolo real da marcha só durante `fn`: o laudo busca o protocolo pelo id da análise, então
 * a cópia acima não chegaria até ele.
 */
function comMarchaAlterada<T>(mudancas: Pick<Partial<Protocolo>, 'gesto' | 'passadas'>, fn: () => T): T {
  const real = protocoloDo('marcha_lateral');
  const antes = { gesto: real.gesto, passadas: real.passadas };
  Object.assign(real, mudancas);
  try {
    return fn();
  } finally {
    Object.assign(real, antes);
  }
}
const comoCorrida = <T>(fn: () => T): T => comMarchaAlterada({ gesto: 'corrida', passadas: { ...PASSADAS_DA_CORRIDA } }, fn);
const semPassadas = <T>(fn: () => T): T => comMarchaAlterada({ passadas: undefined }, fn);

/** Contatos de um pé nos instantes dados (s), cada um com a saída a 40% do intervalo até o contato seguinte (o último, 0,4 s depois). */
function passadasDoPe(lado: Lado, contatos: number[], fps = FPS): EventoPasso[] {
  const eventos: EventoPasso[] = [];
  contatos.forEach((tc, k) => {
    const proximo = contatos[k + 1];
    const ts = tc + (proximo === undefined ? 0.4 : (proximo - tc) * 0.4);
    for (const [tipo, t] of [['contato', tc], ['saida', ts]] as const) {
      const i = Math.round(t * fps);
      eventos.push({ id: `${lado}-${tipo}-${i}`, lado, tipo, i, t: i / fps, tFino: t, sugerido: false });
    }
  });
  return eventos.sort((a, b) => a.i - b.i);
}

/** Do primeiro contato, as passadas seguidas com as durações dadas (s). */
const contatosDasDuracoes = (inicio: number, duracoes: number[]): number[] => duracoes.reduce((acc, d) => [...acc, acc[acc.length - 1] + d], [inicio]);

const entradaPerdida = (): EntradaPontoPerdido => ({
  id: 'tempo_apoio:D:0:joelho_d', medida: 'tempo_apoio', nomeMedida: 'Tempo de apoio', lado: 'D', repeticao: 0, numero: 1, regra: 'extremo',
  pontos: [{ ponto: 'joelho_d', rotulo: 'Joelho direito', quadrosSemPonto: 4, quadrosNaJanela: 12, faixas: [[10, 13]] }],
  janela: { inicioI: 5, fimI: 16, extremoI: 11, inicioT: 5 / FPS, fimT: 16 / FPS, extremoT: 11 / FPS },
  quadrosComValor: 8, quadrosNaJanela: 12, quadrosMinimos: 9, motivo: 'Faltou o joelho direito perto do extremo.',
});

const medida = (a: AnaliseMovimento, id: string) => {
  const m = a.medidas.find((x) => x.def.id === id);
  if (!m) throw new Error(`medida ${id} não encontrada`);
  return m;
};

describe('ehProtocoloDePassadas', () => {
  it('a marcha e a corrida de lado são protocolos de passadas; os dois agachamentos não são', () => {
    expect(PROTOCOLOS.map((p) => [p.id, ehProtocoloDePassadas(p)])).toEqual([
      ['agachamento_lateral', false], ['agachamento_frontal', false], ['marcha_lateral', true], ['corrida_lateral', true],
    ]);
  });

  it('segue o campo `passadas`, não o gesto', () => {
    expect(ehProtocoloDePassadas(protocoloDeCorrida())).toBe(true);
    expect(protocoloDeCorrida().gesto).toBe('corrida');
    expect(ehProtocoloDePassadas(marchaSemPassadas())).toBe(false);
    expect(marchaSemPassadas().gesto).toBe('marcha');
    expect(ehProtocoloDePassadas({ ...protocoloDo('agachamento_lateral'), passadas: { ...PASSADAS_DA_CORRIDA } })).toBe(true);
  });

  it('a marcha declara os valores que tinha antes da refatoração; os agachamentos não declaram passadas', () => {
    expect(protocoloDo('marcha_lateral').passadas).toEqual({ eventos: 'marcha', duracaoMinS: 0.6, duracaoMaxS: 2.5, quadrosDeIncertezaDoTempo: 1 });
    expect(PASSADA_MARCHA_S).toEqual({ min: 0.6, max: 2.5 });
    expect(protocoloDo('agachamento_lateral').passadas).toBeUndefined();
    expect(protocoloDo('agachamento_frontal').passadas).toBeUndefined();
  });

  it('o tipo aceita incerteza de 1 ou 2 quadros, piso em milissegundos e o aviso de que não há tempos derivados', () => {
    const completa: PassadasDoProtocolo = {
      eventos: 'corrida_frontal', duracaoMinS: 0.3, duracaoMaxS: 1.6, quadrosDeIncertezaDoTempo: 2, pisoDeIncertezaDoTempoMs: 20, semTempos: true,
    };
    const umQuadro: PassadasDoProtocolo = { eventos: 'marcha', duracaoMinS: 0.6, duracaoMaxS: 2.5, quadrosDeIncertezaDoTempo: 1 };
    expect(ehProtocoloDePassadas({ ...protocoloDo('marcha_lateral'), passadas: completa })).toBe(true);
    expect(umQuadro.pisoDeIncertezaDoTempoMs).toBeUndefined();
    expect(umQuadro.semTempos).toBeUndefined();
  });
});

describe('faixa de duração da passada por parâmetro', () => {
  it('sem faixa, vale a da marcha (0,6 a 2,5 s)', () => {
    const r = repeticoesDaMarcha(passadasDoPe('D', [0, 0.35, 1.0, 2.7, 5.3], 100));
    expect(r.repeticoes.map((x) => x.duracao)).toEqual([expect.closeTo(0.65, 9), expect.closeTo(1.7, 9)]);
    expect(r.ignoradas).toBe(2);
  });

  it('com faixa, vale a faixa dada (0,3 a 1,6 s)', () => {
    const r = repeticoesDaMarcha(passadasDoPe('D', [0, 0.35, 1.0, 2.7, 5.3], 100), { min: 0.3, max: 1.6 });
    expect(r.repeticoes.map((x) => x.duracao)).toEqual([expect.closeTo(0.35, 9), expect.closeTo(0.65, 9)]);
    expect(r.ignoradas).toBe(2);
  });

  it('os dois limites da faixa entram; fora deles o intervalo é ignorado', () => {
    const r = repeticoesDaMarcha(passadasDoPe('D', [0, 0.25, 0.75, 2.75, 5], 100), { min: 0.5, max: 2 });
    expect(r.repeticoes.map((x) => x.duracao)).toEqual([0.5, 2]);
    expect(r.ignoradas).toBe(2);
  });
});

describe('o motor lê as passadas do protocolo', () => {
  const trilha = trilhaMarcha({ duracao: 12 });
  // D: intervalos de 0,35 / 0,65 / 1,7 / 0,8 s; E: todos de 0,8 s.
  const eventos = [
    ...passadasDoPe('D', [0.5, 0.85, 1.5, 3.2, 4.0, 4.8, 5.6, 6.4]),
    ...passadasDoPe('E', [0.9, 1.7, 2.5, 3.3, 4.1, 4.9, 5.7, 6.5]),
  ].sort((a, b) => a.i - b.i);

  it('um protocolo de passadas de outro gesto segmenta passadas por pé, com os eventos recebidos', () => {
    const a = analisarMovimento(protocoloDeCorrida(), trilha, { eventos });
    expect(a.eventos).toEqual(eventos);
    expect(a.repeticoes.length).toBeGreaterThan(0);
    expect(new Set(a.repeticoes.map((r) => r.lado))).toEqual(new Set(['D', 'E']));
  });

  it('a mesma marcha sem o campo `passadas` cai na segmentação do agachamento: nenhum evento, nenhum pé', () => {
    const a = analisarMovimento(marchaSemPassadas(), trilha, { eventos });
    expect(a.eventos).toEqual([]);
    expect(a.repeticoes.every((r) => r.lado === null)).toBe(true);
  });

  it('a faixa da passada vem do protocolo, no resultado e no texto do aviso', () => {
    const corrida = analisarMovimento(protocoloDeCorrida(), trilha, { eventos });
    const marcha = analisarMovimento('marcha_lateral', trilha, { eventos });
    expect(corrida.avisos.join(' ')).toMatch(/1 intervalo\(s\) entre contatos do mesmo pé fora de 0,3 a 1,6 s/);
    expect(marcha.avisos.join(' ')).toMatch(/1 intervalo\(s\) entre contatos do mesmo pé fora de 0,6 a 2,5 s/);
    const duracoes = (a: AnaliseMovimento, lado: Lado) => a.repeticoes.filter((r) => r.lado === lado).map((r) => Math.round(r.duracao * 100) / 100);
    expect(duracoes(corrida, 'D')).toEqual([0.35, 0.65, 0.8, 0.8, 0.8, 0.8]);
    expect(duracoes(marcha, 'D')).toEqual([0.65, 1.7, 0.8, 0.8, 0.8, 0.8]);
  });

  it('avisa quantas passadas completas cada pé tem quando falta comparar os lados, em qualquer protocolo de passadas', () => {
    const soDireito = passadasDoPe('D', [0.5, 1.3, 2.1, 2.9, 3.7, 4.5]);
    const a = analisarMovimento(protocoloDeCorrida(), trilha, { eventos: soDireito });
    expect(a.avisos.join(' ')).toMatch(/Há 5 passada\(s\) completa\(s\) do pé direito e 0 do esquerdo: a comparação entre os lados exige pelo menos 3 por pé/);
    expect(analisarMovimento(protocoloDeCorrida(), trilha, { eventos }).avisos.join(' ')).not.toMatch(/Há \d+ passada\(s\) completa\(s\)/);
    const agachamento = analisarMovimento('agachamento_lateral', trilhaAgachamentoLateral({ reps: 2 }));
    expect(agachamento.avisos.join(' ')).not.toMatch(/passada\(s\) completa\(s\)/);
  });
});

describe('incerteza dos tempos', () => {
  it('os quadros vêm das passadas do protocolo; sem passadas valem 2 (o fator de cobertura)', () => {
    expect(quadrosDeIncertezaDoTempo(protocoloDo('marcha_lateral'))).toBe(1);
    expect(quadrosDeIncertezaDoTempo(protocoloDo('agachamento_lateral'))).toBe(2);
    expect(quadrosDeIncertezaDoTempo(protocoloDo('agachamento_frontal'))).toBe(2);
    expect(quadrosDeIncertezaDoTempo(protocoloDeCorrida({ quadrosDeIncertezaDoTempo: 1 }))).toBe(1);
    expect(quadrosDeIncertezaDoTempo(protocoloDeCorrida({ quadrosDeIncertezaDoTempo: 2 }))).toBe(2);
    expect(quadrosDeIncertezaDoTempo(marchaSemPassadas())).toBe(2);
  });

  it('o piso em milissegundos só vale quando é maior que os quadros', () => {
    const q = 1 / 100;
    expect(incertezaDoTempoS(protocoloDo('marcha_lateral'), q)).toBeCloseTo(0.01, 12);
    expect(incertezaDoTempoS(protocoloDo('agachamento_lateral'), q)).toBeCloseTo(0.02, 12);
    expect(incertezaDoTempoS(protocoloDeCorrida({ quadrosDeIncertezaDoTempo: 1, pisoDeIncertezaDoTempoMs: 20 }), q)).toBeCloseTo(0.02, 12);
    expect(incertezaDoTempoS(protocoloDeCorrida({ quadrosDeIncertezaDoTempo: 2, pisoDeIncertezaDoTempoMs: 20 }), q)).toBeCloseTo(0.02, 12);
    expect(incertezaDoTempoS(protocoloDeCorrida({ quadrosDeIncertezaDoTempo: 1, pisoDeIncertezaDoTempoMs: 5 }), q)).toBeCloseTo(0.01, 12);
    expect(incertezaDoTempoS(protocoloDeCorrida({ quadrosDeIncertezaDoTempo: 1, pisoDeIncertezaDoTempoMs: 50 }), q)).toBeCloseTo(0.05, 12);
    expect(incertezaDoTempoS(protocoloDeCorrida({ quadrosDeIncertezaDoTempo: 2, pisoDeIncertezaDoTempoMs: undefined }), q)).toBeCloseTo(0.02, 12);
  });

  const trilha = trilhaMarcha({ duracao: 12 });
  const eventos = [...passadasDoPe('D', [0.5, 1.3, 2.1, 2.9, 3.7, 4.5]), ...passadasDoPe('E', [0.9, 1.7, 2.5, 3.3, 4.1, 4.9])].sort((a, b) => a.i - b.i);
  const incerteza = (p: Protocolo | 'marcha_lateral', id: string) => medida(analisarMovimento(p, trilha, { eventos }), id).incerteza.D;

  it('a incerteza das medidas de tempo sai do protocolo: marcha 1 quadro, passadas de 2 quadros e piso, e sem passadas 2 quadros', () => {
    expect(incerteza('marcha_lateral', 'tempo_apoio')).toBeCloseTo(1 / FPS, 6);
    expect(incerteza('marcha_lateral', 'duracao_passada')).toBeCloseTo(1 / FPS, 6);
    expect(incerteza(protocoloDeCorrida({ quadrosDeIncertezaDoTempo: 1, pisoDeIncertezaDoTempoMs: undefined }), 'tempo_apoio')).toBeCloseTo(1 / FPS, 6);
    expect(incerteza(protocoloDeCorrida({ quadrosDeIncertezaDoTempo: 2, pisoDeIncertezaDoTempoMs: 20 }), 'tempo_apoio')).toBeCloseTo(2 / FPS, 6);
    expect(incerteza(protocoloDeCorrida({ quadrosDeIncertezaDoTempo: 1, pisoDeIncertezaDoTempoMs: 100 }), 'duracao_passada')).toBeCloseTo(0.1, 6);
    expect(incerteza(marchaSemPassadas(), 'tempo_apoio')).toBeCloseTo(2 / FPS, 6);
  });

  it('o aviso do cruzamento de um nível é do agachamento: as passadas, de 1 ou 2 quadros, não o recebem', () => {
    const agachamento = analisarMovimento('agachamento_lateral', trilhaAgachamentoLateral({}));
    expect(medida(agachamento, 'duracao_repeticao').avisos.join(' ')).toMatch(/Início e fim da repetição são achados por um nível/);
    for (const quadros of [1, 2] as const) {
      const a = analisarMovimento(protocoloDeCorrida({ quadrosDeIncertezaDoTempo: quadros }), trilha, { eventos });
      for (const id of ['tempo_apoio', 'duracao_passada']) expect(medida(a, id).avisos.join(' ')).not.toMatch(/achados por um nível/);
    }
  });

  it('a passada de duração discrepante só é marcada quando o desvio supera a incerteza, que inclui o piso do protocolo', () => {
    const durações = [1.0, 1.02, 0.98, 1.0, 1.01, 0.99, 1.2];
    const evs = passadasDoPe('D', contatosDasDuracoes(0.5, durações));
    const marcadas = (p: Protocolo) => analisarMovimento(p, trilha, { eventos: evs }).repeticoes.filter((r) => r.sinalizadores.includes('duracao_discrepante')).map((r) => r.numero);
    expect(marcadas(protocoloDeCorrida({ quadrosDeIncertezaDoTempo: 1, pisoDeIncertezaDoTempoMs: undefined }))).toEqual([7]);
    expect(marcadas(protocoloDeCorrida({ quadrosDeIncertezaDoTempo: 1, pisoDeIncertezaDoTempoMs: 300 }))).toEqual([]);
  });
});

describe('textos por tipo de repetição', () => {
  const textoMarcha = 'Nos eventos da marcha, n = 1';
  const textoAgachamento = 'Na duração da repetição do agachamento, n = 2';

  it('a fórmula da incerteza do tempo usa o texto da marcha ou o da corrida (pelo detector das passadas) quando o protocolo tem passadas, e o do agachamento quando não tem', () => {
    expect(formulaDaIncerteza(protocoloDo('marcha_lateral'))).toContain(textoMarcha);
    expect(formulaDaIncerteza(protocoloDo('agachamento_lateral'))).toContain(textoAgachamento);
    expect(formulaDaIncerteza(protocoloDo('agachamento_frontal'))).toContain(textoAgachamento);
    // Muda de propósito na fatia 1 (P05 da revisão): a corrida tem erro de tempo maior que o da marcha e texto próprio, com os números do protocolo.
    expect(formulaDaIncerteza(protocoloDeCorrida())).toContain('Nos eventos da corrida, n = 2, e u nunca fica abaixo de 20 ms');
    expect(formulaDaIncerteza(protocoloDeCorrida())).not.toContain(textoMarcha);
    expect(formulaDaIncerteza(protocoloDeCorrida())).not.toContain(textoAgachamento);
    expect(formulaDaIncerteza(marchaSemPassadas())).toContain(textoAgachamento);
    expect(formulaDaIncerteza(marchaSemPassadas())).not.toContain(textoMarcha);
  });

  it('as limitações comuns da marcha falam de um quadro e de passadas; as do agachamento, de dois quadros e de trecho em pé', () => {
    const marcha = protocoloDo('marcha_lateral').limitacoes.join(' ');
    expect(marcha).toContain('têm erro de um quadro (1 ÷ taxa efetiva do vídeo)');
    expect(marcha).toContain('não há trecho em pé na marcha para medir a oscilação lenta dos pontos');
    expect(marcha).not.toContain('incerteza de dois quadros');
    for (const id of ['agachamento_lateral', 'agachamento_frontal'] as const) {
      const agachamento = protocoloDo(id).limitacoes.join(' ');
      expect(agachamento).toContain('incerteza de dois quadros (2 ÷ taxa efetiva do vídeo)');
      expect(agachamento).toContain('da oscilação da série nos trechos em pé');
      expect(agachamento).not.toContain('têm erro de um quadro');
    }
  });
});

describe('achados falam em passadas do pé quando o protocolo é de passadas', () => {
  const comTendencia = (p: Protocolo): Protocolo => ({
    ...p, achados: [...p.achados, { chave: 'tendencia_na_serie', planoExigido: 'lateral', medidas: ['tempo_apoio'], limitacoes: [] }],
  });
  const detectar = (p: Protocolo) => {
    const def = medidaDo(p, 'tempo_apoio');
    if (!def) throw new Error('tempo_apoio não encontrada');
    const D = [0.5, 0.52, 0.54, 0.56, 0.58], E = [0.8, 0.8, 0.8, 0.8, 0.8];
    const medidas: MedidaPorRepeticao[] = [{ def, valores: { D, E }, incerteza: { D: 0.02, E: 0.02 }, avisos: [] }];
    return detectarAchados({
      protocolo: comTendencia(p), repeticoes: [], medidas, resumos: { tempo_apoio: { D: resumir(D), E: resumir(E) } }, refsPx: {}, criterios: [], escalaCmPorPixel: null,
    });
  };
  const descricao = (achados: ReturnType<typeof detectar>, gatilho: string) => achados.find((a) => a.gatilho === gatilho)?.descricao ?? '';

  it('na diferença entre os lados e na mudança da primeira para a última passada', () => {
    const achados = detectar(protocoloDeCorrida());
    expect(descricao(achados, 'assimetria_entre_lados')).toMatch(/nas passadas do pé direito e de .* nas passadas do pé esquerdo/);
    expect(descricao(achados, 'tendencia_primeira_ultima')).toMatch(/^Tempo de apoio nas passadas do pé direito: da primeira/);
  });

  it('sem passadas (protocolo de repetição em pé), o texto diz "no lado"', () => {
    const achados = detectar(marchaSemPassadas());
    expect(descricao(achados, 'assimetria_entre_lados')).toMatch(/no lado direito e de .* no lado esquerdo/);
    expect(descricao(achados, 'tendencia_primeira_ultima')).toMatch(/^Tempo de apoio no lado direito: da primeira/);
  });
});

describe('laudo de um protocolo de passadas de outro gesto', () => {
  const trilha = trilhaMarcha({ duracao: 14, ruidoPx: 0 });
  const eventos = eventosVerdadeMarcha({ duracao: 14 }).eventos;
  const laudoDe = () => {
    const analise = analisarMovimento('marcha_lateral', trilha, { eventos });
    return { analise, laudo: montarLaudo(analise, contexto(), BIBLIOTECA_FIXA) };
  };
  const tabela = (l: ReturnType<typeof laudoDe>['laudo'], inicio: string) => l.medidasPorRepeticao.tabelas.find((t) => t.titulo?.startsWith(inicio));

  it('a tabela de passadas tem as colunas "Pé" e "Saída do pé"; as tabelas das medidas rotulam o pé', () => {
    const { laudo } = comoCorrida(laudoDe);
    expect(laudo.medidasPorRepeticao.tabelas[0].colunas).toEqual(['Passada', 'Pé', 'Início (s)', 'Saída do pé (s)', 'Fim (s)', 'Duração (s)', 'Observação']);
    expect(laudo.medidasPorRepeticao.tabelas[0].linhas[0][1]).toBe('direito');
    expect(laudo.medidasPorRepeticao.tabelas[1].linhas.map((l) => l[1])).toContain('Pé esquerdo');
    expect(tabela(laudo, 'Tempo de apoio')?.colunas).toEqual(['Passada', 'Pé direito', 'Pé esquerdo']);
    expect(tabela(laudo, 'Tempo de apoio')?.linhas[0][0]).toBe('1 · pé direito');
  });

  it('sem passadas, a tabela usa "Ponto mais baixo" e o rótulo do lado, sem a coluna do pé', () => {
    const { laudo } = semPassadas(laudoDe);
    expect(laudo.medidasPorRepeticao.tabelas[0]?.colunas ?? []).not.toContain('Pé');
    const comRepeticoes = semPassadas(() => {
      const a = analiseFixa('marcha_lateral');
      return montarLaudo(a, contexto(), BIBLIOTECA_FIXA);
    });
    expect(comRepeticoes.medidasPorRepeticao.tabelas[0].colunas).toEqual(['Passada', 'Início (s)', 'Ponto mais baixo (s)', 'Fim (s)', 'Duração (s)', 'Observação']);
    expect(comRepeticoes.medidasPorRepeticao.tabelas[1].linhas.map((l) => l[1])).toContain('Direito');
    expect(tabela(comRepeticoes, 'Tempo de apoio')?.colunas).toEqual(['Passada', 'Direito', 'Esquerdo']);
    expect(tabela(comRepeticoes, 'Tempo de apoio')?.linhas[0][0]).toBe('1');
  });

  it('o gráfico marca os eventos de contato e saída do pé', () => {
    const { analise, laudo } = comoCorrida(laudoDe);
    const marcadores = laudo.graficos[0].grafico.marcadores ?? [];
    expect(marcadores).toHaveLength(analise.eventos.length);
    expect(new Set(marcadores.map((m) => m.tipo))).toEqual(new Set(['contato', 'saida']));
    const comoRepeticao = semPassadas(() => montarLaudo(analiseFixa('marcha_lateral'), contexto(), BIBLIOTECA_FIXA));
    expect(new Set(comoRepeticao.graficos[0].grafico.marcadores?.map((m) => m.tipo))).toEqual(new Set(['outro']));
  });

  it('os pontos perdidos dizem "pé" e não "lado"', () => {
    const montar = () => montarLaudo(analiseFixa('marcha_lateral', [], { pontosPerdidos: { entradas: [entradaPerdida()], porPonto: [] } }), contexto(), BIBLIOTECA_FIXA);
    const itens = (comoCorrida(montar).pontosPerdidos?.itens ?? []).join(' ');
    expect(itens).toMatch(/^Passada 1 · Tempo de apoio \(pé direito\): sem ponto confiável de /);
    const itensSemPassadas = (semPassadas(montar).pontosPerdidos?.itens ?? []).join(' ');
    expect(itensSemPassadas).toMatch(/^Passada 1 · Tempo de apoio \(lado direito\): sem ponto confiável de /);
  });

  it('o título do achado e o resultado do critério dizem "pé"; sem passadas dizem "lado"', () => {
    const p = protocoloDo('marcha_lateral');
    const discrepante = achado('assimetria_tempo_apoio', p, { gatilho: 'repeticao_discrepante', lado: 'D', repeticoes: [2] });
    const criterio = criterioAtivo({ id: 'cp', chave: 'inclinacao_tronco_marcha', metrica: 'inclinacao_tronco_media', rotulo: 'tronco ≤ 5°' });
    const doCriterio = achado('inclinacao_tronco_marcha', p, {
      gatilho: 'criterio_profissional', medida: 'inclinacao_tronco_media', lado: 'D', situacao: 'fora_do_criterio', titulo: `Critério do profissional: ${criterio.rotulo}`,
      veredito: { situacao: 'fora_do_criterio', criterio },
    });
    const montar = () => montarLaudo(analiseFixa('marcha_lateral', [discrepante, doCriterio]), contexto({ criterios: [criterio] }), BIBLIOTECA_FIXA);
    const resultado = (l: ReturnType<typeof montar>) => l.metodo.tabelas.find((t) => t.titulo === 'Critérios do profissional usados')?.linhas[0][5];
    const comPe = comoCorrida(montar);
    expect(comPe.achados[0].titulo).toBe('Diferença entre os lados no tempo de apoio (pé direito, passada 3)');
    expect(resultado(comPe)).toBe('pé direito: fora do critério');
    const comLado = semPassadas(montar);
    expect(comLado.achados[0].titulo).toBe('Diferença entre os lados no tempo de apoio (lado direito, passada 3)');
    expect(resultado(comLado)).toBe('lado direito: fora do critério');
  });

  it('a análise de mentira dos testes alterna os pés em qualquer protocolo de passadas', () => {
    expect(comoCorrida(() => analiseFixa('marcha_lateral')).repeticoes.map((r) => r.lado)).toEqual(['D', 'E', 'D', 'E']);
    expect(semPassadas(() => analiseFixa('marcha_lateral')).repeticoes.map((r) => r.lado)).toEqual([null, null, null, null]);
  });

  it('o protocolo real da marcha volta ao que era depois de cada teste', () => {
    comoCorrida(laudoDe);
    semPassadas(laudoDe);
    const real = protocoloDo('marcha_lateral');
    expect(real.gesto).toBe('marcha');
    expect(real.passadas).toEqual({ eventos: 'marcha', duracaoMinS: 0.6, duracaoMaxS: 2.5, quadrosDeIncertezaDoTempo: 1 });
  });
});
