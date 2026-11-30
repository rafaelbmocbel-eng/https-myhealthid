import { angulosPorQuadro, type AmostraAngulo } from '../video/angulos';
import { janelaEmAmostras, suavizar } from '../video/suavizar';
import { detectarEventosCorrida, detectarEventosMarcha, tempoDoEvento, type EventoPasso } from '../video/eventos';
import type { Lado, TrilhaPose } from '../video/tipos';
import { deteccaoPct, estimarDirecao } from '../video/trilha';
import { achadosSemTaxaMinima, detectarAchados } from './achados';
import { finito, fmt, fmtComSuasCasas, mediana, percentil, resumir, validos } from './estatistica';
import {
  coloracaoDoRuido, desvioEmPe, expandir, FATOR_COBERTURA, fpsEfetivo, incertezaAngularGeral, JANELA_SUAVIZACAO_S, janelaDaSerie, MIN_QUADROS_EM_PE, processarSerie, quadroDaTrilha,
  type SerieProcessada,
} from './incerteza';
import { calcularMedidas, incertezaDoTempoS, intervaloCobreOZero } from './medidasPorRepeticao';
import { diagnosticarPontosPerdidos, pontosPerdidosVazios } from './pontosPerdidos';
import {
  achadoDoCatalogo, descricaoDaIncerteza, ehProtocoloDePassadas, formulaDaIncerteza, indisponiveisDoProtocolo, lidaNoInstanteDeUmEvento, protocoloDo, somaErroDoInstanteDoEvento,
} from './protocolos';
import {
  marcarDuracoesDiscrepantes, picosRasosNaoContados, repeticoesDaMarcha, repeticoesDoAgachamento, segmentarPicos, type FaixaDaPassada, type ParametrosPicos,
} from './repeticoes';
import {
  brutoAlturaPelve, brutoAvanco, brutoDesvioPelve, brutoOscilacaoVertical, brutoPosicaoTornozelo, brutoProfundidade, brutoQuadrilTornozelo, comoFonte, type Fonte,
} from './seriesDerivadas';
import type { AnaliseMovimento, ChaveLado, IdProtocolo, MedidaPorRepeticao, OpcoesAnalise, PassadasDoProtocolo, Protocolo, Repeticao, ResumosPorMedida } from './tipos';

/*
 * Motor da Etapa 3 (agente M): trilha de pose → repetições, medidas por repetição e por lado, resumos, incerteza do vídeo e achados.
 * Puro, determinístico, sem rede e sem modelo de linguagem. Mede e descreve; não treina, não dá nota e não diagnostica.
 *
 * Parâmetros de engenharia da segmentação (não são limites clínicos; `protocolo.segmentacao` descreve o método, e estes são os números):
 *  - agachamento de lado: amplitude mínima de 20° na flexão média do joelho, como o motor de métricas (metricas.ts);
 *  - agachamento de frente: descida mínima do ponto médio dos quadris de 6% da distância vertical quadril–tornozelo;
 *  - dois fundos distam pelo menos 0,8 s; início e fim por histerese (5% e 15% da amplitude, ver repeticoes.ts);
 *  - os marcos são localizados numa série com uma suavização extra de 0,3 s; as medidas são lidas na série suavizada normal.
 *
 * Depois de segmentar, nos agachamentos (que têm trecho em pé) a incerteza ganha um piso medido nesses trechos e o deslocamento lateral da
 * pelve é lido em relação ao valor em pé do próprio vídeo: assim o jitter lento do detector e a inclinação da câmera não viram achado.
 */

const AMPLITUDE_MIN_JOELHO_GRAUS = 20;
const DESCIDA_MIN_QUADRIL = 0.06;
const DIST_MIN_FUNDOS_S = 0.8;
const MIN_REPETICOES_COM_VALOR = 3;

const trilhaVazia = (): TrilhaPose => ({ fps: 30, largura: 1, altura: 1, quadros: [] });

/**
 * Trilha com a estrutura que o motor lê: sem lista de quadros vira vazia, quadro sem pontos vira quadro sem pontos e taxa de quadros
 * implausível é trocada pela efetiva (com aviso). A trilha recebida não é alterada.
 */
function trilhaSegura(trilha: TrilhaPose | null | undefined): { trilha: TrilhaPose; avisos: string[] } {
  if (!trilha || !Array.isArray(trilha.quadros)) return { trilha: trilhaVazia(), avisos: [] };
  const integro = trilha.quadros.every((q) => !!q && typeof q === 'object' && !!q.pontos && typeof q.pontos === 'object');
  const { fps, declarada } = fpsEfetivo(trilha);
  if (integro && declarada) return { trilha, avisos: [] };
  return {
    trilha: {
      fps, largura: trilha.largura, altura: trilha.altura,
      quadros: integro ? trilha.quadros : trilha.quadros.map((q, i) => ({ i, t: q?.t as number, pontos: q && typeof q.pontos === 'object' && q.pontos ? q.pontos : {} })),
    },
    avisos: declarada ? [] : [`A taxa de quadros da trilha (${String(trilha.fps)}) não é plausível: usei ${Math.round(fps * 100) / 100} quadros/s, pelos tempos dos quadros.`],
  };
}

/** Janela, em segundos, da suavização extra usada só para localizar os marcos das repetições. */
const JANELA_MARCOS_S = 0.3;

/**
 * Série de referência para localizar início, fundo e fim: a suavizada mais uma passada de 0,3 s. O cruzamento de um nível numa série
 * ruidosa oscila de um quadro para o outro e faria a duração da repetição variar mais que o erro de um quadro; as medidas continuam
 * lidas na série suavizada normal.
 */
const paraMarcos = (serie: (number | null)[], fps: number): (number | null)[] => suavizar(serie, janelaEmAmostras(JANELA_MARCOS_S, fps), { metodo: 'savitzky_golay', ordem: 2 });

/** Média, quadro a quadro, das séries com valor (null quando nenhuma tem). */
function mediaDasSeries(series: (number | null)[][], n: number): (number | null)[] {
  return Array.from({ length: n }, (_, i) => {
    const v = series.map((s) => s[i]).filter(finito);
    return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
  });
}

interface ContextoDasSeries { trilha: TrilhaPose; direcao: 1 | -1; fps: number; suavizacaoS: number }

/**
 * Séries derivadas (deslocamentos normalizados) que cada medida pede, por id da medida: cada entrada devolve as séries com a chave que
 * `chaveDaSerie` (medidasPorRepeticao.ts) usa para ligar a medida a elas. Medida nova que não é ângulo entra aqui e em `chaveDaSerie`;
 * os ângulos vêm de `Protocolo.articulacoes`. A ordem é a das séries (não a das medidas do protocolo), porque mudar a ordem muda a ordem de `Object.values`.
 */
const SERIES_DERIVADAS: Record<string, (c: ContextoDasSeries) => Record<string, Fonte>> = {
  avanco_joelho_fundo: (c) => ({
    avanco_d: comoFonte(brutoAvanco(c.trilha, 'D', c.direcao), c.fps, c.suavizacaoS),
    avanco_e: comoFonte(brutoAvanco(c.trilha, 'E', c.direcao), c.fps, c.suavizacaoS),
  }),
  profundidade_quadril: (c) => ({ profundidade: comoFonte(brutoProfundidade(c.trilha), c.fps, c.suavizacaoS) }),
  desvio_lateral_pelve_fundo: (c) => ({ desvio_pelve: comoFonte(brutoDesvioPelve(c.trilha), c.fps, c.suavizacaoS) }),
  descida_pelve: (c) => ({
    altura_pelve: comoFonte(brutoAlturaPelve(c.trilha), c.fps, c.suavizacaoS),
    quadril_tornozelo: comoFonte(brutoQuadrilTornozelo(c.trilha), c.fps, c.suavizacaoS),
  }),
  posicao_tornozelo_contato: (c) => ({
    posicao_d: comoFonte(brutoPosicaoTornozelo(c.trilha, 'D', c.direcao), c.fps, c.suavizacaoS),
    posicao_e: comoFonte(brutoPosicaoTornozelo(c.trilha, 'E', c.direcao), c.fps, c.suavizacaoS),
  }),
  oscilacao_vertical_pelve: (c) => ({ oscilacao: comoFonte(brutoOscilacaoVertical(c.trilha), c.fps, c.suavizacaoS) }),
};

function construirDeslocamentos(p: Protocolo, trilha: TrilhaPose, direcao: 1 | -1, fps: number, suavizacaoS: number): Record<string, Fonte> {
  const ids = new Set(p.medidas.map((m) => m.id));
  // A segmentação do agachamento de frente lê a altura da pelve e a distância quadril–tornozelo, mesmo que o protocolo não tenha a medida.
  if (p.gesto === 'agachamento' && p.planoFilmado === 'frontal') ids.add('descida_pelve');
  const f: Record<string, Fonte> = {};
  for (const [id, construir] of Object.entries(SERIES_DERIVADAS)) {
    if (ids.has(id)) Object.assign(f, construir({ trilha, direcao, fps, suavizacaoS }));
  }
  return f;
}

interface Segmentacao { repeticoes: Repeticao[]; eventos: EventoPasso[]; avisos: string[] }

/**
 * Aviso de picos que passam do mínimo absoluto mas ficam abaixo de 40% da amplitude do vídeo: sem ele, uma repetição rasa entre repetições
 * bem mais fundas sumiria da lista e da contagem sem rastro, e a queda de profundidade ao longo da série apareceria menor que a real.
 */
function avisoDeRasos(quantidade: number, minimo: number, limiteRelativo: number, unidade: string): string {
  const num = (x: number) => (unidade === '°' ? `${fmt(x, 0)}°` : `${fmt(x, 0)} ${unidade}`);
  const um = quantidade === 1;
  return `${quantidade} ${um ? 'possível repetição rasa não foi contada' : 'possíveis repetições rasas não foram contadas'}: ${um ? 'um pico passa' : 'picos passam'} do mínimo de ${num(minimo)} de amplitude, ` +
    `mas ficam abaixo de 40% da amplitude do vídeo (${num(limiteRelativo)}). Se ${um ? 'for uma repetição' : 'forem repetições'}, a queda de profundidade ao longo da série aparece subestimada: confira o trecho.`;
}

function segmentarAgachamentoLateral(tempos: readonly number[], angulos: Record<string, SerieProcessada>, fps: number): Segmentacao {
  const joelhos = ['joelho_d', 'joelho_e'].map((id) => angulos[id]).filter((s): s is SerieProcessada => !!s);
  const referencia = paraMarcos(mediaDasSeries(joelhos.map((s) => s.suave), tempos.length), fps);
  const ruido = (incertezaAngularGeral(joelhos.map((s) => s.u)) ?? 0) / FATOR_COBERTURA;
  const parametros: ParametrosPicos = { amplitudeMin: AMPLITUDE_MIN_JOELHO_GRAUS, proeminenciaMin: AMPLITUDE_MIN_JOELHO_GRAUS, distMinS: DIST_MIN_FUNDOS_S, ruido };
  const brutas = segmentarPicos(referencia, fps, parametros);
  const avisos: string[] = [];
  if (!brutas.length) {
    avisos.push(`Não identifiquei repetições do agachamento (é preciso um pico de flexão do joelho com pelo menos ${AMPLITUDE_MIN_JOELHO_GRAUS}° de amplitude): confira se o movimento aparece inteiro no trecho analisado e se os pontos mais baixos distam pelo menos ${DIST_MIN_FUNDOS_S.toString().replace('.', ',')} s entre si.`);
  }
  const rasos = picosRasosNaoContados(referencia, fps, parametros);
  if (rasos.quantidade) avisos.push(avisoDeRasos(rasos.quantidade, parametros.proeminenciaMin, rasos.limiteRelativo, '°'));
  return { repeticoes: repeticoesDoAgachamento(tempos, brutas), eventos: [], avisos };
}

function segmentarAgachamentoFrontal(trilha: TrilhaPose, tempos: readonly number[], desloc: Record<string, Fonte>, fps: number): Segmentacao {
  const altura = desloc.altura_pelve;
  const escalaVertical = percentil(validos(desloc.quadril_tornozelo?.bruto ?? []).filter((v) => v > 0), 0.9) ?? 0.45 * trilha.altura;
  const minimo = DESCIDA_MIN_QUADRIL * escalaVertical;
  const referencia = altura ? paraMarcos(altura.suave, fps) : [];
  const parametros: ParametrosPicos = { amplitudeMin: minimo, proeminenciaMin: minimo, distMinS: DIST_MIN_FUNDOS_S, ruido: (altura?.u ?? 0) / FATOR_COBERTURA };
  const brutas = altura ? segmentarPicos(referencia, fps, parametros) : [];
  const avisos: string[] = [];
  if (!brutas.length) {
    avisos.push(`Não identifiquei repetições do agachamento (é preciso uma descida do ponto médio dos quadris de pelo menos ${Math.round(DESCIDA_MIN_QUADRIL * 100)}% da distância vertical quadril–tornozelo): confira se o corpo inteiro aparece de frente, se o movimento está no trecho analisado e se os pontos mais baixos distam pelo menos ${DIST_MIN_FUNDOS_S.toString().replace('.', ',')} s entre si.`);
  }
  if (altura) {
    const rasos = picosRasosNaoContados(referencia, fps, parametros);
    if (rasos.quantidade) avisos.push(avisoDeRasos(rasos.quantidade, parametros.proeminenciaMin, rasos.limiteRelativo, 'px'));
  }
  return { repeticoes: repeticoesDoAgachamento(tempos, brutas), eventos: [], avisos };
}

/** Passadas a partir dos eventos recebidos (já conferidos pelo profissional) ou, sem eles, dos que `sugerir` achar na trilha. */
function segmentarPassadas(trilha: TrilhaPose, opcoes: OpcoesAnalise, faixa: FaixaDaPassada, sugerir: () => EventoPasso[]): Segmentacao {
  const n = trilha.quadros.length;
  const recebidos = opcoes.eventos ?? sugerir();
  const eventos = recebidos.filter((e) => Number.isInteger(e.i) && e.i >= 0 && e.i < n && finito(e.t));
  const avisos: string[] = [];
  if (eventos.length < recebidos.length) avisos.push(`${recebidos.length - eventos.length} evento(s) de contato ou saída do pé estavam fora do trecho analisado e foram ignorados.`);
  if (!eventos.some((e) => e.tipo === 'contato')) avisos.push('Não achei contatos do pé no chão: sem eles não há passadas. Marque os contatos e as saídas no quadro a quadro.');
  const r = repeticoesDaMarcha(eventos, faixa);
  if (r.ignoradas) avisos.push(`${r.ignoradas} intervalo(s) entre contatos do mesmo pé fora de ${fmtComSuasCasas(faixa.min)} a ${fmtComSuasCasas(faixa.max)} s foram ignorados (provável contato perdido ou pausa): confira os eventos.`);
  if (r.semSaida) avisos.push(`${r.semSaida} passada(s) sem a saída do pé marcada ficaram sem medidas: marque a saída do pé no quadro a quadro.`);
  return { repeticoes: r.repeticoes, eventos, avisos };
}

function segmentarMarcha(trilha: TrilhaPose, opcoes: OpcoesAnalise, direcao: 1 | -1, faixa: FaixaDaPassada): Segmentacao {
  return segmentarPassadas(trilha, opcoes, faixa, () => detectarEventosMarcha(trilha, { direcao }));
}

/** Um intervalo entre contatos do mesmo pé é suspeito quando dura menos que isto vezes o passo mediano (uma passada comum dura cerca de dois passos). */
const FRACAO_MINIMA_DA_PASSADA_EM_PASSOS = 1.5;

/**
 * Confere se os contatos alternam entre os pés (D, E, D, E) e se algum intervalo entre contatos do mesmo pé é curto demais para ser uma
 * passada. O modelo de pose pode trocar direita e esquerda quando as pernas se cruzam (Menychtas 2023, em marcha), e dois contatos
 * seguidos no mesmo pé viram uma passada curta que passaria no filtro de duração e corromperia a comparação entre os lados.
 * O passo mediano é o intervalo típico entre o contato de um pé e o do outro. Com passos muito desiguais (o maior com mais de dois terços
 * da passada, isto é, mais que o dobro do menor) ele passa de 1 ÷ 1,5 da passada e o aviso sai sem troca de pés; é bem além do que se vê numa corrida.
 */
function avisosDaAlternanciaDosPes(eventos: EventoPasso[]): string[] {
  const contatos = eventos.filter((e) => e.tipo === 'contato').sort((a, b) => tempoDoEvento(a) - tempoDoEvento(b));
  // Com contatos de um pé só (o profissional marcou só a perna próxima da câmera) não há o que alternar; o aviso de passadas por pé já diz que falta o outro.
  if (!contatos.some((c) => c.lado === 'D') || !contatos.some((c) => c.lado === 'E')) return [];
  const avisos: string[] = [];
  const repetidos = contatos.filter((c, k) => k > 0 && c.lado === contatos[k - 1].lado).length;
  if (repetidos > 0) {
    avisos.push(`Os contatos do pé não alternam entre o direito e o esquerdo (D, E, D, E) em ${repetidos} ${repetidos === 1 ? 'lugar' : 'lugares'}: pode ser contato perdido, contato a mais ou troca de direita e esquerda pelo modelo de pose, o que muda a comparação entre os lados. Confira os eventos no quadro a quadro.`);
  }
  const passos = contatos.slice(1).flatMap((c, k) => (c.lado !== contatos[k].lado ? [tempoDoEvento(c) - tempoDoEvento(contatos[k])] : []));
  const passo = mediana(passos);
  if (passo === null) return avisos;
  let curtos = 0;
  for (const lado of ['D', 'E'] as const) {
    const doPe = contatos.filter((c) => c.lado === lado);
    for (let k = 1; k < doPe.length; k++) if (tempoDoEvento(doPe[k]) - tempoDoEvento(doPe[k - 1]) < FRACAO_MINIMA_DA_PASSADA_EM_PASSOS * passo) curtos++;
  }
  if (curtos > 0) {
    avisos.push(`${curtos} ${curtos === 1 ? 'intervalo entre contatos do mesmo pé é menor' : 'intervalos entre contatos do mesmo pé são menores'} que ${fmt(FRACAO_MINIMA_DA_PASSADA_EM_PASSOS, 1)} vez o passo mediano (${fmt(passo, 2)} s): ${curtos === 1 ? 'pode ser' : 'podem ser'} troca de direita e esquerda pelo modelo de pose ou contato a mais. Confira os eventos no quadro a quadro.`);
  }
  return avisos;
}

/**
 * Passadas da corrida. Na vista lateral o contato e a saída vêm de `detectarEventosCorrida`; a vista frontal ainda não tem método de
 * sugestão, e só valem os eventos que o profissional marcou. Os eventos, sugeridos ou conferidos, passam pela conferência dos pés.
 */
function segmentarCorrida(trilha: TrilhaPose, opcoes: OpcoesAnalise, direcao: 1 | -1, passadas: PassadasDoProtocolo): Segmentacao {
  const sugerir = (): EventoPasso[] => {
    if (passadas.eventos === 'corrida_frontal') return [];
    return detectarEventosCorrida(trilha, { direcao });
  };
  const seg = segmentarPassadas(trilha, opcoes, { min: passadas.duracaoMinS, max: passadas.duracaoMaxS }, sugerir);
  seg.avisos.push(...avisosDaAlternanciaDosPes(seg.eventos));
  return seg;
}

function segmentarDasPassadas(passadas: PassadasDoProtocolo, trilha: TrilhaPose, opcoes: OpcoesAnalise, direcao: 1 | -1): Segmentacao {
  if (passadas.eventos === 'marcha') return segmentarMarcha(trilha, opcoes, direcao, { min: passadas.duracaoMinS, max: passadas.duracaoMaxS });
  return segmentarCorrida(trilha, opcoes, direcao, passadas);
}

/** Folga, em segundos, entre uma repetição e o trecho em pé: a descida e a subida ainda mexem na série perto dos marcos. */
const MARGEM_EM_PE_S = 0.3;

/** Quadros fora de qualquer repetição (e de uma margem em volta delas): onde a pessoa está parada e o ângulo verdadeiro é constante. */
function quadrosEmPe(n: number, repeticoes: Repeticao[], fps: number): boolean[] {
  const margem = Math.round(MARGEM_EM_PE_S * fps);
  const emPe = new Array<boolean>(n).fill(true);
  for (const r of repeticoes) {
    for (let i = Math.max(0, r.inicioI - margem); i <= Math.min(n - 1, r.fimI + margem); i++) emPe[i] = false;
  }
  return emPe;
}

/**
 * Piso e fator de coloração da incerteza de cada série, medidos nos trechos em pé (ver incerteza.ts); devolve em quantas séries foi
 * possível medir. A incerteza geral da série passa a ser o maior entre o resíduo corrigido pela coloração e o piso.
 * A coloração é uma propriedade do detector (quão suave é a trajetória dos pontos), então cada série usa o maior entre o fator dela e a
 * mediana dos fatores das séries angulares: numa razão como a profundidade (quadril abaixo do joelho ÷ coxa), que quase não oscila em pé,
 * o fator da própria série é impreciso.
 */
function aplicarRuidoEmPe(series: SerieProcessada[], angulares: SerieProcessada[], emPe: boolean[], janelaMedida: number, janelaReferencia: number): number {
  const proprio = new Map<SerieProcessada, number | null>(series.map((s) => [s, coloracaoDoRuido(s, emPe, janelaMedida, janelaReferencia)]));
  const global = mediana(angulares.map((s) => proprio.get(s) ?? null).filter(finito)) ?? 1;
  let medidas = 0;
  for (const s of series) {
    const uPe = expandir(desvioEmPe(s.suave, emPe));
    const k = proprio.get(s) ?? null;
    const fator = Math.max(k ?? 1, global);
    s.uEmPe = uPe;
    s.coloracao = fator;
    if (uPe === null && k === null) continue;
    medidas++;
    const corrigido = s.u === null ? null : s.u * fator;
    s.u = corrigido === null ? uPe : Math.max(corrigido, uPe ?? 0);
  }
  return medidas;
}

/** Valor da série em pé: a mediana dos quadros em pé; sem eles, a mediana dos valores no início das repetições completas. */
function nivelEmPe(f: Fonte, emPe: boolean[], repeticoes: Repeticao[]): number | null {
  const noEmPe = f.suave.filter((v, i) => emPe[i] && finito(v)) as number[];
  if (noEmPe.length >= MIN_QUADROS_EM_PE) return mediana(noEmPe);
  const nosInicios = repeticoes.filter((r) => !r.sinalizadores.includes('incompleta')).map((r) => f.suave[r.inicioI]).filter(finito);
  return nosInicios.length ? mediana(nosInicios) : null;
}

const descontarNivel = (f: Fonte, nivel: number): Fonte => {
  const subtrair = (s: (number | null)[]) => s.map((v) => (finito(v) ? v - nivel : null));
  return { ...f, bruto: subtrair(f.bruto), suave: subtrair(f.suave), referencia: subtrair(f.referencia) };
};

const AVISO_SEM_TRECHO_EM_PE =
  'Não há um trecho em pé de pelo menos meio segundo fora das repetições: a incerteza vem só do resíduo da suavização, que não enxerga a oscilação lenta dos pontos do detector, e pode estar subestimada.';

const AVISO_PELVE_SEM_NIVEL_EM_PE =
  'Sem trecho em pé nem repetição completa, o deslocamento lateral da pelve ficou sem descontar a posição em pé: a inclinação da câmera e a postura inicial dos pés entram no valor.';

function contarPorLado(repeticoes: Repeticao[]): Record<Lado, number> {
  const c: Record<Lado, number> = { D: 0, E: 0 };
  for (const r of repeticoes) if (r.lado && !r.sinalizadores.includes('incompleta')) c[r.lado]++;
  return c;
}

/**
 * Aviso de passadas completas por pé. Sem recomendação no protocolo (marcha) só avisa abaixo do mínimo dos gatilhos; com ela (corrida)
 * avisa abaixo do recomendado e diz o que acontece abaixo do mínimo, que não muda.
 */
function avisoDePassadasPorPe(por: Record<Lado, number>, completas: number, passadas: PassadasDoProtocolo): string | null {
  if (!completas) return null;
  const contagem = `Há ${por.D} passada(s) completa(s) do pé direito e ${por.E} do esquerdo`;
  const recomendadas = passadas.passadasPorPeRecomendadas;
  if (recomendadas === undefined) {
    if (por.D >= MIN_REPETICOES_COM_VALOR && por.E >= MIN_REPETICOES_COM_VALOR) return null;
    return `${contagem}: a comparação entre os lados exige pelo menos ${MIN_REPETICOES_COM_VALOR} por pé (grave pelo menos 10 passos, 5 de cada pé).`;
  }
  if (por.D >= recomendadas && por.E >= recomendadas) return null;
  return `${contagem}: recomendado ${recomendadas} por pé; abaixo de ${MIN_REPETICOES_COM_VALOR} por pé a comparação entre os lados não é feita.`;
}

/** Avisos dos achados que a taxa efetiva impede de avaliar: com a taxa baixa um quadro vale mais que a diferença que o achado procura. */
function avisosDeAchadosSemTaxa(p: Protocolo, fps: number): string[] {
  return achadosSemTaxaMinima(p, fps).map((ap) => {
    const titulo = achadoDoCatalogo(ap.chave).titulo;
    return `Com ${fmtComSuasCasas(fps, 2)} quadros por segundo cada quadro vale cerca de ${fmt(1000 / fps, 0)} ms: o achado "${titulo}" exige ${fmtComSuasCasas(ap.taxaMinimaFps)} quadros por segundo ou mais e não foi avaliado. A medida segue na tabela, como observação.`;
  });
}

const LADOS_NO_AVISO: Record<ChaveLado, string> = { D: 'direito', E: 'esquerdo', unico: '' };

/**
 * Aviso das medidas lidas no contato cuja incerteza é maior ou igual ao próprio valor médio: o intervalo cobre o zero e o número informa pouco.
 * É uma comparação do valor com a sua incerteza, sem ponto de corte. Só a corrida soma o erro do instante do evento à incerteza; o texto diz até
 * que taxa mais quadros por segundo estreitam o intervalo (a taxa em que os quadros de incerteza chegam ao piso de milissegundos do protocolo).
 */
export function avisoDeIntervaloSemUtilidade(p: Protocolo, medidas: MedidaPorRepeticao[], resumos: ResumosPorMedida, fps: number): string | null {
  if (!ehProtocoloDePassadas(p) || !somaErroDoInstanteDoEvento(p)) return null;
  const largas: string[] = [];
  for (const m of medidas) {
    if (!lidaNoInstanteDeUmEvento(m.def)) continue;
    const lados = (Object.keys(m.incerteza) as ChaveLado[]).filter((lado) => intervaloCobreOZero(m.incerteza[lado], resumos[m.def.id]?.[lado]?.media));
    if (!lados.length) continue;
    const pes = lados.map((lado) => LADOS_NO_AVISO[lado]).join(' e ');
    largas.push(pes ? `${m.def.nome}, pé ${pes}` : m.def.nome);
  }
  if (!largas.length) return null;
  const { quadrosDeIncertezaDoTempo: quadros, pisoDeIncertezaDoTempoMs: piso } = p.passadas;
  const taxaDoPiso = piso ? (quadros * 1000) / piso : null;
  let fim = '';
  if (piso && taxaDoPiso !== null && fps < taxaDoPiso) {
    fim = ` Mais quadros por segundo diminuem o erro do instante do contato até ${fmtComSuasCasas(taxaDoPiso, 2)} (piso de ${fmtComSuasCasas(piso)} ms): grave e analise com essa taxa ou mais.`;
  } else if (piso && taxaDoPiso !== null) {
    fim = ` O erro do instante do contato já está no piso de ${fmtComSuasCasas(piso)} ms (a partir de ${fmtComSuasCasas(taxaDoPiso, 2)} quadros por segundo): mais quadros não o diminuem.`;
  }
  const rotulo = largas.length === 1 ? 'medida lida no contato tem' : 'medidas lidas no contato têm';
  return `Com ${fmtComSuasCasas(fps, 2)} quadros por segundo, ${largas.length} ${rotulo} incerteza maior ou igual ao próprio valor médio (o intervalo cobre o zero): ${largas.join('; ')}. Nesses casos o valor no contato informa pouco.${fim}`;
}

function analisar(p: Protocolo, trilha: TrilhaPose, opcoes: OpcoesAnalise): AnaliseMovimento {
  const quadros = trilha.quadros;
  const quadroS = quadroDaTrilha(trilha);
  const fps = 1 / quadroS;
  const tempos = quadros.map((q, i) => (finito(q.t) ? q.t : i * quadroS));
  const direcao = opcoes.direcao ?? (quadros.length ? estimarDirecao(trilha) : 1);
  const suavizacaoS = finito(opcoes.suavizacaoS) && opcoes.suavizacaoS >= 0 ? opcoes.suavizacaoS : JANELA_SUAVIZACAO_S;
  const avisos: string[] = [];

  if (!quadros.length) avisos.push('A trilha não tem quadros: não há o que analisar.');
  else if (deteccaoPct(trilha) < 70) {
    avisos.push(`O corpo foi detectado de forma confiável em ${Math.round(deteccaoPct(trilha))}% dos quadros: confira a gravação (corpo inteiro, luz, roupa justa) e corrija os pontos.`);
  }
  if (suavizacaoS === 0) avisos.push(`Suavização desligada: as medidas usam a série bruta e a incerteza vem do resíduo contra uma suavização de ${JANELA_SUAVIZACAO_S.toString().replace('.', ',')} s.`);

  const angulos: Record<string, SerieProcessada> = {};
  for (const def of p.articulacoes) {
    angulos[def.id] = processarSerie(angulosPorQuadro(trilha, def, { direcao }).map((a) => a.graus), fps, suavizacaoS);
  }
  const deslocamentos = construirDeslocamentos(p, trilha, direcao, fps, suavizacaoS);
  avisos.push(...new Set(Object.values(deslocamentos).flatMap((f) => (f.aviso ? [f.aviso] : []))));

  let seg: Segmentacao;
  if (!quadros.length) seg = { repeticoes: [], eventos: [], avisos: [] };
  else if (ehProtocoloDePassadas(p)) seg = segmentarDasPassadas(p.passadas, trilha, opcoes, direcao);
  else if (p.planoFilmado === 'frontal') seg = segmentarAgachamentoFrontal(trilha, tempos, deslocamentos, fps);
  else seg = segmentarAgachamentoLateral(tempos, angulos, fps);
  const { repeticoes, eventos } = seg;
  avisos.push(...seg.avisos);
  marcarDuracoesDiscrepantes(repeticoes, incertezaDoTempoS(p, quadroS));

  if (p.gesto === 'agachamento' && repeticoes.length) {
    const emPe = quadrosEmPe(quadros.length, repeticoes, fps);
    if (deslocamentos.desvio_pelve) {
      const nivel = nivelEmPe(deslocamentos.desvio_pelve, emPe, repeticoes);
      if (nivel === null) avisos.push(AVISO_PELVE_SEM_NIVEL_EM_PE);
      else deslocamentos.desvio_pelve = descontarNivel(deslocamentos.desvio_pelve, nivel);
    }
    const janelaMedida = suavizacaoS > 0 ? janelaDaSerie(suavizacaoS, fps) : 1;
    const janelaReferencia = suavizacaoS > 0 ? janelaMedida : janelaDaSerie(JANELA_SUAVIZACAO_S, fps);
    const angulares = Object.values(angulos);
    if (aplicarRuidoEmPe([...angulares, ...Object.values(deslocamentos)], angulares, emPe, janelaMedida, janelaReferencia) === 0) avisos.push(AVISO_SEM_TRECHO_EM_PE);
  }

  const { medidas, resumos, refsPx, comPontosAusentes, falhas } = calcularMedidas({ protocolo: p, repeticoes, angulos, deslocamentos, quadroS });
  const pontosPerdidos = diagnosticarPontosPerdidos({
    protocolo: p, trilha, repeticoes, falhas, tempos,
    brutos: Object.fromEntries([...Object.entries(angulos), ...Object.entries(deslocamentos)].map(([chave, s]) => [chave, s.bruto])),
  });
  for (const i of comPontosAusentes) {
    const r = repeticoes[i];
    if (r && !r.sinalizadores.includes('pontos_ausentes')) r.sinalizadores.push('pontos_ausentes');
  }

  const rotulo = p.rotuloRepeticao;
  if (comPontosAusentes.size > 0) {
    const k = comPontosAusentes.size;
    avisos.push(`${k} ${k === 1 ? rotulo.singular : rotulo.plural} com pontos do corpo ausentes na janela de alguma medida ou em torno do instante do extremo: ${k === 1 ? 'o valor dessa medida ficou' : 'os valores dessas medidas ficaram'} sem medida (coluna Observação). Confira a detecção do membro mais distante da câmera.`);
  }
  const completas = repeticoes.filter((r) => !r.sinalizadores.includes('incompleta'));
  if (repeticoes.length - completas.length > 0) {
    const k = repeticoes.length - completas.length;
    avisos.push(`${k} ${k === 1 ? rotulo.singular + ' incompleta ficou' : rotulo.plural + ' incompletas ficaram'} na lista sem medidas: o movimento toca a ponta do trecho analisado ou falta o evento que o fecha.`);
  }
  if (ehProtocoloDePassadas(p)) {
    const aviso = avisoDePassadasPorPe(contarPorLado(repeticoes), completas.length, p.passadas);
    if (aviso) avisos.push(aviso);
  } else if (completas.length > 0 && completas.length < MIN_REPETICOES_COM_VALOR) {
    avisos.push(`Foram identificadas ${completas.length} ${completas.length === 1 ? rotulo.singular : rotulo.plural} completa(s): com menos de ${MIN_REPETICOES_COM_VALOR}, a variação, a tendência e a comparação entre os lados não são calculadas.`);
  }

  if (quadros.length) avisos.push(...avisosDeAchadosSemTaxa(p, fps));
  if (quadros.length && completas.length > 0) {
    const aviso = avisoDeIntervaloSemUtilidade(p, medidas, resumos, fps);
    if (aviso) avisos.push(aviso);
  }

  const criterios = opcoes.criterios ?? [];
  const achados = detectarAchados({
    protocolo: p, repeticoes, medidas, resumos, refsPx, criterios, taxaEfetivaFps: fps,
    escalaCmPorPixel: finito(opcoes.escalaCmPorPixel) && opcoes.escalaCmPorPixel > 0 ? opcoes.escalaCmPorPixel : null,
  });

  const series: Record<string, AmostraAngulo[]> = {};
  for (const def of p.articulacoes) {
    series[def.id] = quadros.map((_, i) => ({ t: tempos[i], graus: angulos[def.id].suave[i] ?? null }));
  }
  const usadas = Object.values(angulos);

  return {
    protocolo: p.id,
    planoFilmado: p.planoFilmado,
    direcao,
    repeticoes,
    medidas,
    resumos,
    achados,
    indisponiveis: indisponiveisDoProtocolo(p),
    pontosPerdidos,
    incerteza: {
      angularGraus: incertezaAngularGeral(usadas.map((s) => s.u)),
      quadroS,
      nAmostras: usadas.reduce((s, x) => s + x.nAmostras, 0),
      formula: formulaDaIncerteza(p),
      descricao: descricaoDaIncerteza(p),
    },
    series,
    eventos,
    avisos,
  };
}

/** Análise com a estrutura completa e nenhum valor, para quando nada pôde ser calculado. */
function analiseSemMedidas(p: Protocolo, trilha: TrilhaPose, opcoes: OpcoesAnalise, avisos: string[]): AnaliseMovimento {
  const resumos: AnaliseMovimento['resumos'] = {};
  const medidas = p.medidas.map((def) => {
    const lados: ChaveLado[] = def.porLado ? ['D', 'E'] : ['unico'];
    const valores: MedidaPorRepeticao['valores'] = {};
    const incerteza: MedidaPorRepeticao['incerteza'] = {};
    resumos[def.id] = {};
    for (const l of lados) {
      valores[l] = [];
      incerteza[l] = null;
      resumos[def.id][l] = resumir([]);
    }
    return { def, valores, incerteza, avisos: [] };
  });
  return {
    protocolo: p.id, planoFilmado: p.planoFilmado, direcao: opcoes.direcao ?? 1, repeticoes: [], medidas, resumos, achados: [],
    indisponiveis: indisponiveisDoProtocolo(p), pontosPerdidos: pontosPerdidosVazios(),
    incerteza: { angularGraus: null, quadroS: quadroDaTrilha(trilha), nAmostras: 0, formula: formulaDaIncerteza(p), descricao: descricaoDaIncerteza(p) },
    series: Object.fromEntries(p.articulacoes.filter((d) => !!d).map((d) => [d.id, [] as AmostraAngulo[]])), eventos: [], avisos,
  };
}

/**
 * Analisa uma trilha no protocolo escolhido. Nunca lança por dados ruins (trilha vazia, poucos pontos, lacunas): devolve listas
 * vazias e explica em `avisos`. Só um id de protocolo desconhecido lança (erro de programação, como em `protocoloDo`).
 */
export function analisarMovimento(protocolo: Protocolo | IdProtocolo, trilha: TrilhaPose, opcoes: OpcoesAnalise = {}): AnaliseMovimento {
  const p = typeof protocolo === 'string' ? protocoloDo(protocolo) : protocolo;
  const { trilha: t, avisos: avisosDaTrilha } = trilhaSegura(trilha);
  try {
    const a = analisar(p, t, opcoes);
    a.avisos.unshift(...avisosDaTrilha);
    return a;
  } catch (erro) {
    // Rede de segurança: um erro inesperado não derruba a tela do profissional; o aviso torna o problema visível.
    const motivo = erro instanceof Error ? erro.message : String(erro);
    return analiseSemMedidas(p, t, opcoes, [...avisosDaTrilha, `Erro interno ao analisar este vídeo (${motivo}). Nenhuma medida foi calculada.`]);
  }
}
