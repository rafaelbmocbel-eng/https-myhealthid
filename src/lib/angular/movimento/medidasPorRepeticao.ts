import { ehProtocoloDePassadas, faseDo, lidaNoInstanteDeUmEvento, somaErroDoInstanteDoEvento } from './protocolos';
import { finito, mediana, resolucaoDaUnidade, resumir, validos, type Num } from './estatistica';
import { expandir, FATOR_COBERTURA, residuoNasJanelas, type SerieProcessada } from './incerteza';
import type { Fonte } from './seriesDerivadas';
import type {
  ChaveLado, DefMedidaRepeticao, FaseMovimento, MarcoRepeticao, MedidaPorRepeticao, Protocolo, Repeticao, ResumosPorMedida, ValoresPorLado,
} from './tipos';

/*
 * Medidas por repetição e por lado (agente M). Cada medida declara a fase (janela entre dois marcos da repetição) e a extração
 * (máximo, amplitude, média, valor no marco, duração); o valor sai SEMPRE da série suavizada, dentro da janela da repetição.
 * Os arrays têm o comprimento de `repeticoes`, com null onde não houve medida (repetição incompleta, outro pé na marcha ou falta de pontos).
 * Máximo, mínimo, amplitude e valor no marco só valem se a série BRUTA (sem interpolação) tem pontos em torno do instante do extremo:
 * quando o detector perde o membro justamente no ponto mais baixo, o que sobra da descida dá um extremo menor que o real, e a diferença
 * entre os lados sairia como achado sem que nada avisasse.
 */

/** Fração mínima de quadros com valor na janela da fase; abaixo disso a medida da repetição fica sem valor (mesma regra do motor de métricas). */
export const FRACAO_MINIMA_VALIDOS = 0.7;

/** Meia-largura, em segundos, da vizinhança do instante do extremo em que a série bruta precisa ter a mesma fração mínima de pontos. */
export const VIZINHANCA_EXTREMO_S = 0.15;

/**
 * Medida que ficou sem valor por falta de pontos, com a janela de quadros que a regra olhou: `pontosPerdidos.ts` transforma isto no que
 * o profissional vê (quais pontos, onde, o que corrigir). Registrar a falha não muda nenhum valor: o rigor da regra continua o mesmo.
 */
export interface FalhaDePontos {
  medida: string;
  lado: ChaveLado;
  /** Posição (0-based) da repetição. */
  repeticao: number;
  /** Chave da série (de `angulos` ou `deslocamentos`) que ficou sem pontos. */
  serie: string;
  regra: 'extremo' | 'fase';
  /** Quadros [de, até] (inclusive) que a regra olhou. */
  janela: readonly [number, number];
  /** Quadro do extremo (regra 'extremo'); null na regra 'fase', que não tem um extremo definido. */
  extremoI: number | null;
}

type OrigemDaFalha = Pick<FalhaDePontos, 'regra' | 'janela' | 'extremoI'>;

export interface EntradaMedidas {
  protocolo: Protocolo;
  repeticoes: Repeticao[];
  /** Séries angulares por id da articulação. */
  angulos: Record<string, SerieProcessada>;
  /** Séries dos deslocamentos (avanco_d, avanco_e, profundidade, desvio_pelve, altura_pelve, quadril_tornozelo). */
  deslocamentos: Record<string, Fonte>;
  quadroS: number;
}

/**
 * Quadros de incerteza de um tempo. Nas passadas os marcos são eventos (contato e saída do pé) e o protocolo diz quantos quadros valem:
 * na marcha, um (instante refinado entre quadros). No agachamento o início e o fim vêm do cruzamento de um nível numa série ruidosa, e o
 * instante oscila mais que um quadro quando o vídeo é ruidoso: dois quadros (o fator de cobertura sobre o erro de um quadro).
 */
export const quadrosDeIncertezaDoTempo = (protocolo: Protocolo): number => protocolo.passadas?.quadrosDeIncertezaDoTempo ?? FATOR_COBERTURA;

/** Incerteza de um tempo, em segundos: os quadros do protocolo, nunca abaixo do piso em milissegundos que um protocolo de passadas declarar. */
export const incertezaDoTempoS = (protocolo: Protocolo, quadroS: number): number =>
  Math.max(quadrosDeIncertezaDoTempo(protocolo) * quadroS, (protocolo.passadas?.pisoDeIncertezaDoTempoMs ?? 0) / 1000);

/** Meia-largura, em segundos, da vizinhança do marco em que se estima a incerteza de uma medida lida num instante só. */
const VIZINHANCA_MARCO_S = 0.3;

export interface ResultadoMedidas {
  medidas: MedidaPorRepeticao[];
  resumos: ResumosPorMedida;
  /** Referência em pixels que normaliza cada medida de deslocamento (para converter em cm com a escala), por medida e lado. */
  refsPx: Record<string, Partial<Record<ChaveLado, number | null>>>;
  /** Posições das repetições em que faltaram pontos do corpo para alguma medida. */
  comPontosAusentes: Set<number>;
  /** Cada medida, repetição e lado que ficou sem valor por falta de pontos, com a janela olhada (ver `FalhaDePontos`). */
  falhas: FalhaDePontos[];
}

/**
 * Chave da série que alimenta a medida, por lado; null para os tempos (que não usam série). As chaves de ângulo são o id da articulação do
 * protocolo (`joelho_d`, `tibia_e`, `pe_d`, `aducao_e`, `valgo_d`...); as demais são deslocamentos (ver `SERIES_DERIVADAS` em analisarMovimento.ts).
 */
export function chaveDaSerie(idMedida: string, lado: ChaveLado): string | null {
  const s = lado === 'E' ? 'e' : 'd';
  switch (idMedida) {
    case 'flexao_joelho_max':
    case 'flexao_joelho_pico_balanco':
    case 'flexao_joelho_contato':
    case 'flexao_joelho_pico_apoio':
    case 'excursao_joelho_apoio':
      return `joelho_${s}`;
    case 'flexao_quadril_max':
    case 'amplitude_quadril':
    case 'flexao_quadril_contato':
    case 'extensao_quadril_apoio':
      return `quadril_${s}`;
    case 'dorsiflexao_max':
    case 'dorsiflexao_contato':
      return `tornozelo_${s}`;
    case 'angulo_tibia_contato':
      return `tibia_${s}`;
    case 'angulo_pe_contato':
      return `pe_${s}`;
    case 'inclinacao_tronco_fundo':
    case 'inclinacao_tronco_media':
    case 'inclinacao_tronco_contato':
    case 'inclinacao_tronco_apoio':
      return 'tronco';
    case 'avanco_joelho_fundo':
      return `avanco_${s}`;
    case 'posicao_tornozelo_contato':
      return `posicao_${s}`;
    case 'profundidade_quadril':
      return 'profundidade';
    case 'oscilacao_vertical_pelve':
      return 'oscilacao';
    case 'valgo_joelho_max':
    case 'valgo_joelho_apoio':
      return `valgo_${s}`;
    case 'aducao_quadril_apoio':
      return `aducao_${s}`;
    case 'queda_pelve_apoio':
      return `queda_${s}`;
    case 'inclinacao_lateral_tronco_apoio':
      return `tronco_lat_${s}`;
    case 'distancia_minima_joelhos':
      return 'joelhos';
    case 'desvio_lateral_pelve_fundo':
      return 'desvio_pelve';
    case 'descida_pelve':
      return 'altura_pelve';
    default:
      return null;
  }
}

const indiceDoMarco = (r: Repeticao, m: MarcoRepeticao): number => (m === 'inicio' ? r.inicioI : m === 'fundo' ? r.fundoI : r.fimI);
const tempoDoMarco = (r: Repeticao, m: MarcoRepeticao): number => (m === 'inicio' ? r.inicioT : m === 'fundo' ? r.fundoT : r.fimT);

function extremos(v: number[]): { min: number; max: number; media: number } {
  let min = Infinity, max = -Infinity, soma = 0;
  for (const x of v) {
    if (x < min) min = x;
    if (x > max) max = x;
    soma += x;
  }
  return { min, max, media: soma / v.length };
}

interface Extraido { valor: number | null; faltou: boolean; falha?: OrigemDaFalha }

/** Quadros [de, até] da vizinhança do extremo, limitados à série. */
const vizinhancaDoExtremo = (n: number, i: number, meia: number): [number, number] => [Math.max(0, i - meia), Math.min(n - 1, i + meia)];

/** O instante do extremo tem pontos brutos (não interpolados) em pelo menos 70% dos quadros de sua vizinhança? */
function extremoCoberto(bruto: readonly Num[], i: number, meia: number): boolean {
  const [de, ate] = vizinhancaDoExtremo(bruto.length, i, meia);
  let total = 0, com = 0;
  for (let j = de; j <= ate; j++) {
    total++;
    if (finito(bruto[j])) com++;
  }
  return total > 0 && com >= FRACAO_MINIMA_VALIDOS * total;
}

const faltaNoExtremo = (n: number, i: number, meia: number): Extraido => ({
  valor: null, faltou: true, falha: { regra: 'extremo', janela: vizinhancaDoExtremo(n, i, meia), extremoI: i },
});

function extrair(
  def: DefMedidaRepeticao, fase: FaseMovimento, rep: Repeticao, serie: Pick<SerieProcessada, 'suave' | 'bruto'> | null, divisor: number | null, meiaExtremo: number,
): Extraido {
  if (def.extracao === 'duracao') {
    const d = tempoDoMarco(rep, fase.ate) - tempoDoMarco(rep, fase.de);
    return { valor: finito(d) && d >= 0 ? d : null, faltou: false };
  }
  if (!serie) return { valor: null, faltou: true };
  const suave = serie.suave;
  const a = indiceDoMarco(rep, fase.de), b = indiceDoMarco(rep, fase.ate);
  if (def.extracao === 'valor_no_marco') {
    const v = suave[a];
    return finito(v) && extremoCoberto(serie.bruto, a, meiaExtremo) ? { valor: v, faltou: false } : faltaNoExtremo(serie.bruto.length, a, meiaExtremo);
  }
  const inicio = Math.min(a, b);
  const fim = Math.max(a, b);
  const trecho = suave.slice(inicio, fim + 1);
  const v = validos(trecho);
  if (!v.length || v.length < FRACAO_MINIMA_VALIDOS * trecho.length) return { valor: null, faltou: true, falha: { regra: 'fase', janela: [inicio, fim], extremoI: null } };
  const e = extremos(v);
  const exigeMaximo = def.extracao === 'maximo' || def.extracao === 'amplitude' || def.extracao === 'excursao_desde_o_inicio';
  const exigeMinimo = def.extracao === 'minimo' || def.extracao === 'amplitude';
  const iMaximo = inicio + trecho.findIndex((x) => x === e.max), iMinimo = inicio + trecho.findIndex((x) => x === e.min);
  if (exigeMaximo && !extremoCoberto(serie.bruto, iMaximo, meiaExtremo)) return faltaNoExtremo(serie.bruto.length, iMaximo, meiaExtremo);
  if (exigeMinimo && !extremoCoberto(serie.bruto, iMinimo, meiaExtremo)) return faltaNoExtremo(serie.bruto.length, iMinimo, meiaExtremo);
  let valor: number;
  if (def.extracao === 'maximo') valor = e.max;
  else if (def.extracao === 'minimo') valor = e.min;
  else if (def.extracao === 'media') valor = e.media;
  else if (def.extracao === 'excursao_desde_o_inicio') {
    const noInicio = suave[a];
    if (!finito(noInicio) || !extremoCoberto(serie.bruto, a, meiaExtremo)) return faltaNoExtremo(serie.bruto.length, a, meiaExtremo);
    valor = e.max - noInicio;
  } else valor = e.max - e.min;
  if (divisor !== null) {
    if (!(divisor > 0)) return { valor: null, faltou: true };
    valor = (valor / divisor) * 100;
  }
  return finito(valor) ? { valor, faltou: false } : { valor: null, faltou: true };
}

type Janela = readonly [number, number];

/** Janelas (índices de quadro) em que a medida é lida: a fase inteira, ou a vizinhança do marco quando a medida é lida num instante só. */
function janelasDaMedida(def: DefMedidaRepeticao, fase: FaseMovimento, repeticoes: Repeticao[], lado: ChaveLado, fps: number): Janela[] {
  const meia = Math.max(2, Math.round(VIZINHANCA_MARCO_S * fps));
  const janelas: Janela[] = [];
  for (const rep of repeticoes) {
    if (rep.sinalizadores.includes('incompleta')) continue;
    if (def.porLado && rep.lado !== null && rep.lado !== lado) continue;
    const a = indiceDoMarco(rep, fase.de), b = indiceDoMarco(rep, fase.ate);
    if (def.extracao === 'valor_no_marco') janelas.push([Math.max(rep.inicioI, a - meia), Math.min(rep.fimI, a + meia)]);
    else janelas.push([a, b]);
  }
  return janelas;
}

/**
 * Incerteza de um valor da medida: o resíduo nas janelas em que ela é lida (sem amostras suficientes, o resíduo da série inteira), vezes o
 * fator de coloração do ruído e com piso na incerteza estimada nos trechos em pé do vídeo, quando há (ver incerteza.ts).
 */
function incertezaNasJanelas(serie: SerieProcessada, janelas: readonly Janela[]): number | null {
  const r = residuoNasJanelas(serie.bruto, serie.referencia, janelas);
  const doResiduo = r.u !== null ? expandir(r.u) * (serie.coloracao ?? 1) : serie.u;
  const piso = serie.uEmPe ?? null;
  if (doResiduo === null) return piso;
  return piso !== null ? Math.max(doResiduo, piso) : doResiduo;
}

/** Passadas completas do pé que a medida lê (todas, se a medida não é por pé). */
const passadasCompletasDoPe = (repeticoes: Repeticao[], def: DefMedidaRepeticao, lado: ChaveLado): Repeticao[] =>
  repeticoes.filter((rep) => !rep.sinalizadores.includes('incompleta') && !(def.porLado && rep.lado !== null && rep.lado !== lado));

/**
 * Viés do alisado (opção B): o valor lido no primeiro marco da fase sai da série suavizada, que arredonda a quina do contato. A série "menos suavizada"
 * é a bruta, sem suavizar: uma suavização mais curta (0,06 s ou cinco amostras) ainda arredondava a quina a 120 q/s e deixava o valor verdadeiro fora
 * do intervalo (medido na figura sintética, docs/avaliacao-movimento-v3.md). O viés de cada passada completa do pé é |bruto − suavizado| no quadro do
 * evento, e o que entra é a mediana das passadas, como no erro do instante. O bruto de um quadro leva o ruído desse quadro, que já está em u: sem quina
 * o termo só alarga um pouco. Sem suavização o termo é zero; null sem passada com o bruto no quadro do evento.
 */
function viesDoAlisadoNoEvento(serie: Pick<SerieProcessada, 'suave' | 'bruto'>, def: DefMedidaRepeticao, fase: FaseMovimento, repeticoes: Repeticao[], lado: ChaveLado): number | null {
  const porPassada: number[] = [];
  for (const rep of passadasCompletasDoPe(repeticoes, def, lado)) {
    const a = indiceDoMarco(rep, fase.de);
    const bruto = serie.bruto[a], suave = serie.suave[a];
    if (finito(bruto) && finito(suave)) porPassada.push(Math.abs(bruto - suave));
  }
  return mediana(porPassada);
}

/**
 * Quanto o valor lido no primeiro marco da fase muda se o evento estiver fora do lugar: o maior |valor em (instante + δ) − valor no instante|
 * da série suavizada, para δ entre −`erroS` e +`erroS` (a série entre dois quadros é a reta que os liga). Numa série que muda em linha reta
 * isto é |variação por segundo| × `erroS`; perto de uma quina (o contato) lê o que a série de fato faz dos dois lados do instante. O valor de
 * cada passada completa do pé entra, e o que sobra é a mediana: uma passada fora do comum não puxa a incerteza do pé. Null sem nenhuma passada
 * com a série lida em torno do marco.
 */
function variacaoPeloErroDoInstante(suave: readonly Num[], def: DefMedidaRepeticao, fase: FaseMovimento, repeticoes: Repeticao[], lado: ChaveLado, quadroS: number, erroS: number): number | null {
  const meia = erroS / quadroS;
  const porPassada: number[] = [];
  for (const rep of passadasCompletasDoPe(repeticoes, def, lado)) {
    const a = indiceDoMarco(rep, fase.de);
    const no = suave[a];
    if (!finito(no)) continue;
    const em = (j: number): number | null => {
      const i = Math.floor(a + j), fracao = a + j - i;
      const antes = suave[i], depois = suave[i + 1];
      if (fracao === 0) return finito(antes) ? antes : null;
      return finito(antes) && finito(depois) ? antes + (depois - antes) * fracao : null;
    };
    const passos = [-meia, ...Array.from({ length: 2 * Math.floor(meia) + 1 }, (_, k) => k - Math.floor(meia)), meia];
    const variacoes = passos.flatMap((j) => {
      const v = em(j);
      return v === null ? [] : [Math.abs(v - no)];
    });
    if (variacoes.length > 1) porPassada.push(Math.max(...variacoes));
  }
  return mediana(porPassada);
}

/** A incerteza de um valor é maior ou igual ao próprio valor médio (em módulo): o intervalo cobre o zero. Sem valor ou sem incerteza, não. */
export const intervaloCobreOZero = (incerteza: Num | undefined, media: Num | undefined): boolean => finito(incerteza) && finito(media) && incerteza >= Math.abs(media);

/** Nunca informa incerteza menor que o último dígito exibido (ver `resolucaoDaUnidade`). */
const comPisoDeResolucao = (u: number | null, unidade: string): number | null => (u === null ? null : Math.max(u, resolucaoDaUnidade(unidade)));

export function calcularMedidas(e: EntradaMedidas): ResultadoMedidas {
  const { protocolo, repeticoes, angulos, deslocamentos, quadroS } = e;
  const medidas: MedidaPorRepeticao[] = [];
  const resumos: ResumosPorMedida = {};
  const refsPx: ResultadoMedidas['refsPx'] = {};
  const comPontosAusentes = new Set<number>();
  const falhas: FalhaDePontos[] = [];
  const meiaExtremo = Math.max(2, Math.round(VIZINHANCA_EXTREMO_S / quadroS));

  for (const def of protocolo.medidas) {
    const fase = faseDo(protocolo, def.fase);
    const lados: ChaveLado[] = def.porLado ? ['D', 'E'] : ['unico'];
    const valores: ValoresPorLado = {};
    const incerteza: MedidaPorRepeticao['incerteza'] = {};
    const avisos: string[] = [];
    refsPx[def.id] = {};
    resumos[def.id] = {};
    let semPontos = 0;

    for (const lado of lados) {
      const chave = chaveDaSerie(def.id, lado);
      const fonteDesloc = chave ? deslocamentos[chave] : undefined;
      const serie = chave ? (angulos[chave] ?? fonteDesloc ?? null) : null;
      const normalizador = def.id === 'descida_pelve' ? deslocamentos.quadril_tornozelo : undefined;
      refsPx[def.id][lado] = def.id === 'descida_pelve' ? (normalizador?.refPx ?? null) : (fonteDesloc?.refPx ?? null);

      let uSerie = serie && fase ? incertezaNasJanelas(serie, janelasDaMedida(def, fase, repeticoes, lado, 1 / quadroS)) : (serie?.u ?? null);
      if (uSerie !== null && serie && fase && somaErroDoInstanteDoEvento(protocolo) && lidaNoInstanteDeUmEvento(def)) {
        const doInstante = variacaoPeloErroDoInstante(serie.suave, def, fase, repeticoes, lado, quadroS, incertezaDoTempoS(protocolo, quadroS));
        const doAlisado = viesDoAlisadoNoEvento(serie, def, fase, repeticoes, lado);
        for (const termo of [doInstante, doAlisado]) if (termo !== null && termo > 0) uSerie = Math.hypot(uSerie, termo);
      }
      if (def.grandeza === 'tempo') {
        incerteza[lado] = comPisoDeResolucao(incertezaDoTempoS(protocolo, quadroS), def.unidade);
        // Só na repetição em pé: nas passadas os marcos são eventos, não o cruzamento de um nível.
        if (!ehProtocoloDePassadas(protocolo) && lado === lados[0]) avisos.push('Início e fim da repetição são achados por um nível na série suavizada, que oscila com o ruído do vídeo: a incerteza da duração é de dois quadros.');
      } else if (def.id === 'descida_pelve') {
        const ref = normalizador?.refPx ?? null;
        incerteza[lado] = comPisoDeResolucao(uSerie !== null && ref !== null && ref > 0 ? (uSerie / ref) * 100 : null, def.unidade);
      } else incerteza[lado] = comPisoDeResolucao(uSerie, def.unidade);

      if (!fase) {
        avisos.push(`A fase "${def.fase}" não existe neste protocolo: a medida não foi calculada.`);
        valores[lado] = repeticoes.map(() => null);
        resumos[def.id][lado] = resumir(valores[lado] as (number | null)[]);
        continue;
      }
      if (def.grandeza !== 'tempo' && !serie) avisos.push('Sem série para esta medida: faltam pontos do corpo em todos os quadros.');

      const arr: (number | null)[] = repeticoes.map((rep, r) => {
        if (rep.sinalizadores.includes('incompleta')) return null;
        if (def.porLado && rep.lado !== null && rep.lado !== lado) return null;
        const registrar = (serieFalha: string | null, origem: OrigemDaFalha | undefined) => {
          if (serieFalha && origem) falhas.push({ medida: def.id, lado, repeticao: r, serie: serieFalha, ...origem });
        };
        let divisor: number | null = null;
        if (def.id === 'descida_pelve') {
          const h0 = normalizador?.suave[rep.inicioI];
          if (!finito(h0) || !(h0 > 0)) {
            comPontosAusentes.add(r);
            semPontos++;
            registrar('quadril_tornozelo', faltaNoExtremo(deslocamentos.quadril_tornozelo?.bruto.length ?? 0, rep.inicioI, meiaExtremo).falha);
            // A altura da pelve pode ter perdido pontos também: o profissional vê as duas causas de uma vez, em vez de uma de cada vez.
            registrar(chave, extrair(def, fase, rep, serie, 1, meiaExtremo).falha);
            return null;
          }
          divisor = h0;
        }
        const x = extrair(def, fase, rep, serie, divisor, meiaExtremo);
        if (x.faltou) {
          comPontosAusentes.add(r);
          semPontos++;
          registrar(chave, x.falha);
        }
        return x.valor;
      });
      valores[lado] = arr;
      resumos[def.id][lado] = resumir(arr);
    }

    if (semPontos) {
      const rotulo = semPontos === 1 ? 'valor ficou' : 'valores ficaram';
      avisos.push(`${semPontos} ${rotulo} sem medida por falta de pontos do corpo na janela da repetição ou em torno do instante do extremo.`);
    }
    medidas.push({ def, valores, incerteza, avisos });
  }
  return { medidas, resumos, refsPx, comPontosAusentes, falhas };
}
