/*
 * Cinco pontos das curvas da coluna (C7, ápice da cifose, T12/L1, ápice da lordose e S1) a partir do contorno das costas na foto de perfil.
 * É uma estimativa de superfície: o modelo de pose não marca a coluna e o contorno da pele só acompanha as curvas, não as vértebras.
 * Tudo em px da foto. As alturas dos pontos são frações do comprimento do tronco (do centro do ombro ao centro do quadril, no modelo),
 * para valerem em qualquer tamanho de foto. As frações vêm de duas fotos de perfil de uma criança: ainda não foram conferidas em outras pessoas.
 */
import type { Ponto } from './medidas';
import { bordaDoCorpoPorLinha, type Silhueta } from './silhueta';

export type LadoDaImagem = 'esquerda' | 'direita';

export interface EntradaColuna {
  silhueta: Silhueta;
  /** Tamanho da foto em px. */
  w: number;
  h: number;
  /** Centro do ombro e do quadril do lado da foto, em px da foto. */
  ombro: Ponto;
  quadril: Ponto;
  /** Lado da imagem para onde o paciente olha: as costas ficam do lado oposto. */
  olhaPara: LadoDaImagem;
}

export type ResultadoColuna = { pontos: Ponto[] } | { motivo: string };

/** Comprimento mínimo do tronco, em fração da altura da foto: menor que isso o corpo está longe demais para o contorno dar as curvas. */
export const TRONCO_MINIMO = 0.08;
/** Quanto o tronco pode estar inclinado na foto (distância horizontal entre ombro e quadril, em vezes o comprimento dele). */
export const TRONCO_INCLINADO_ATE = 0.5;
/** Faixa de contorno lida: de um pouco acima do ombro até abaixo do quadril (em vezes o comprimento do tronco). */
const FAIXA_ACIMA_DO_OMBRO = 0.25;
const FAIXA_ABAIXO_DO_QUADRIL = 0.3;
/** C7 fica um pouco acima do centro do ombro. */
const C7_ACIMA_DO_OMBRO = 0.08;
/** O ápice da cifose fica entre um pouco abaixo do ombro e esta fração do tronco abaixo dele. */
const CIFOSE_COMECA_EM = 0.04;
const CIFOSE_TERMINA_EM = 0.65;
/** O ápice da lordose vem depois do da cifose (esta distância, no mínimo) e vai até um pouco abaixo do quadril. */
const LORDOSE_DEPOIS_DA_CIFOSE = 0.15;
const LORDOSE_ATE_ABAIXO_DO_QUADRIL = 0.1;
/** O contorno do bumbum (ponto mais para trás depois da lordose) é procurado até esta fração do tronco abaixo do quadril. */
const GLUTEO_ATE_ABAIXO_DO_QUADRIL = 0.3;
/** Suavização do contorno (desvio-padrão), em fração da altura da foto: apaga os degraus da máscara sem achatar as curvas. */
const SUAVIZACAO = 0.006;
/** Maior degrau do contorno entre duas linhas seguidas, em vezes o comprimento do tronco; acima disso há braço, mão ou cabelo fora do corpo. */
export const DEGRAU_MAXIMO = 0.06;
/** Buraco de até este número de linhas sem borda é preenchido; maior que isso, o contorno ficou incompleto. */
const BURACO_MAXIMO = 2;

/** Média ponderada pela curva de Gauss, com as pontas refletidas (como o `gaussian_filter1d` do SciPy); `sigma` em número de linhas. */
function suavizar(v: number[], sigma: number): number[] {
  const n = v.length;
  if (sigma < 0.3 || n < 2) return v.slice();
  const raio = Math.ceil(3 * sigma);
  const pesos = Array.from({ length: 2 * raio + 1 }, (_, k) => Math.exp(-((k - raio) ** 2) / (2 * sigma * sigma)));
  const total = pesos.reduce((a, b) => a + b, 0);
  const dentro = (i: number) => {
    let j = i;
    while (j < 0 || j >= n) j = j < 0 ? -j - 1 : 2 * n - j - 1;
    return j;
  };
  return v.map((_, i) => pesos.reduce((soma, p, k) => soma + p * v[dentro(i + k - raio)], 0) / total);
}

/** Variação por linha: diferença central no meio e diferença simples nas pontas. */
function gradiente(v: number[]): number[] {
  const n = v.length;
  return v.map((_, i) => (i === 0 ? v[1] - v[0] : i === n - 1 ? v[n - 1] - v[n - 2] : (v[i + 1] - v[i - 1]) / 2));
}

/** Preenche buracos curtos (null) por interpolação; null se sobrar algum buraco maior ou se houver null nas pontas. */
function preencherBuracos(v: (number | null)[], maximo: number): number[] | null {
  const saida = v.slice();
  let i = 0;
  while (i < saida.length) {
    if (saida[i] !== null) { i++; continue; }
    let fim = i;
    while (fim < saida.length && saida[fim] === null) fim++;
    if (i === 0 || fim === saida.length || fim - i > maximo) return null;
    const a = saida[i - 1] as number, b = saida[fim] as number;
    for (let k = i; k < fim; k++) saida[k] = a + ((b - a) * (k - i + 1)) / (fim - i + 1);
    i = fim;
  }
  return saida as number[];
}

const indiceDoMenor = (v: number[], de: number, ate: number) => {
  let melhor = de;
  for (let i = de + 1; i <= ate; i++) if (v[i] < v[melhor]) melhor = i;
  return melhor;
};
const indiceDoMaior = (v: number[], de: number, ate: number) => {
  let melhor = de;
  for (let i = de + 1; i <= ate; i++) if (v[i] > v[melhor]) melhor = i;
  return melhor;
};

/**
 * Lê o contorno das costas (do lado oposto ao do olhar) e acha os cinco pontos:
 * C7 logo acima do ombro; ápice da cifose = ponto mais para trás entre o ombro e dois terços do tronco; ápice da lordose = ponto mais para a frente
 * depois dele, até um pouco abaixo do quadril; T12/L1 = onde o contorno mais muda de rumo entre os dois ápices; S1 = onde mais muda de rumo entre o ápice
 * da lordose e o ponto mais para trás do bumbum. Sem contorno confiável nessa faixa (cabelo, braço atrás das costas, corpo cortado), devolve o motivo.
 */
export function colunaPeloContorno(e: EntradaColuna): ResultadoColuna {
  const { silhueta: s, w, h, ombro, quadril, olhaPara } = e;
  const tronco = quadril.y - ombro.y;
  if (!(tronco >= TRONCO_MINIMO * h)) return { motivo: 'o tronco ficou pequeno demais na foto para achar as curvas' };
  if (Math.abs(quadril.x - ombro.x) > TRONCO_INCLINADO_ATE * tronco) return { motivo: 'o tronco está muito inclinado na foto (ombro e quadril longe da mesma vertical)' };
  const yTopo = ombro.y - FAIXA_ACIMA_DO_OMBRO * tronco, yBase = quadril.y + FAIXA_ABAIXO_DO_QUADRIL * tronco;
  if (yTopo < 0 || yBase > h) return { motivo: 'o corpo está cortado na foto: as costas precisam aparecer do pescoço até abaixo do quadril' };

  const linhaDe = (y: number) => Math.min(s.altura - 1, Math.max(0, Math.floor((y / h) * s.altura)));
  const yDaLinha = (linha: number) => ((linha + 0.5) / s.altura) * h;
  const primeira = linhaDe(yTopo), ultima = linhaDe(yBase);
  const bordas = preencherBuracos(bordaDoCorpoPorLinha(s, olhaPara === 'direita' ? 'esquerda' : 'direita', primeira, ultima), BURACO_MAXIMO);
  if (!bordas) return { motivo: 'o contorno das costas não apareceu inteiro na foto (cabelo, roupa ou corpo cortado)' };
  const x = bordas.map((b) => b * w);
  for (let i = 1; i < x.length; i++) {
    if (Math.abs(x[i] - x[i - 1]) > DEGRAU_MAXIMO * tronco) return { motivo: 'o contorno das costas tem um degrau (braço, mão ou cabelo fora do corpo): marque à mão' };
  }

  const lisa = suavizar(x, SUAVIZACAO * s.altura);
  // Quanto menor, mais para trás: com o paciente olhando para a direita as costas ficam à esquerda; com ele olhando para a esquerda, o sinal se inverte.
  const t = lisa.map((v) => (olhaPara === 'direita' ? v : -v));
  const inclinacao = gradiente(t).map(Math.abs);
  const indice = (y: number) => Math.min(x.length - 1, Math.max(0, linhaDe(y) - primeira));
  const linhasDoTronco = (fracao: number) => Math.max(1, Math.round(((fracao * tronco) / h) * s.altura));
  const ponto = (i: number): Ponto => ({ x: lisa[i], y: yDaLinha(primeira + i) });

  const iC7 = indice(ombro.y - C7_ACIMA_DO_OMBRO * tronco);
  const iCifose = indiceDoMenor(t, indice(ombro.y + CIFOSE_COMECA_EM * tronco), indice(ombro.y + CIFOSE_TERMINA_EM * tronco));
  const iLordose = indiceDoMaior(t, iCifose + linhasDoTronco(LORDOSE_DEPOIS_DA_CIFOSE), indice(quadril.y + LORDOSE_ATE_ABAIXO_DO_QUADRIL * tronco));
  const iTransicao = indiceDoMaior(inclinacao, iCifose, iLordose);
  const iGluteo = indiceDoMenor(t, iLordose, indice(quadril.y + GLUTEO_ATE_ABAIXO_DO_QUADRIL * tronco));
  if (iGluteo <= iLordose) return { motivo: 'não achei a curva do sacro no contorno das costas' };
  const iSacro = indiceDoMaior(inclinacao, iLordose, iGluteo);
  if (!(iC7 < iCifose && iCifose < iTransicao && iTransicao < iLordose && iLordose < iSacro)) return { motivo: 'os pontos da coluna não ficaram em ordem no contorno das costas' };
  return { pontos: [iC7, iCifose, iTransicao, iLordose, iSacro].map(ponto) };
}
