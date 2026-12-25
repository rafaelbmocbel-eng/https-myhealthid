/*
 * Silhueta do corpo na foto, a partir da máscara de segmentação do modelo de pose.
 * Fica só na memória da tela (nunca é gravada nem enviada) e serve para achar pontos do contorno do corpo que o modelo não marca,
 * como a margem superior do ombro. Todas as posições aqui são frações da foto (0 a 1, como os pontos do modelo), não pixels.
 */

/** Maior lado da máscara guardada: o bastante para achar a borda com folga de poucos milímetros, e pequeno para não pesar. */
export const LADO_MAX_SILHUETA = 640;

/** Confiança (de 0 a 255) a partir da qual um ponto da máscara conta como corpo; é o 0,5 da máscara do modelo. */
const LIMITE_CORPO = 128;

export interface Silhueta {
  /** Tamanho da máscara reduzida, em pontos da máscara (não da foto). */
  largura: number;
  altura: number;
  /** Quanto cada ponto parece corpo, de 0 a 255, linha por linha, de cima para baixo. */
  dados: Uint8Array;
}

/**
 * Máscara do modelo (confiança de 0 a 1 por ponto, linha por linha) reduzida para a silhueta guardada.
 * Cada ponto novo é a média do bloco que ele cobre, e a borda do corpo continua com meio-tom para a medida sair mais fina que o ponto.
 * Null se o tamanho não bate com os valores, se a máscara é pequena demais ou se ela não marca corpo nenhum.
 */
export function silhuetaDaMascara(valores: ArrayLike<number>, largura: number, altura: number, ladoMax = LADO_MAX_SILHUETA): Silhueta | null {
  if (!Number.isInteger(largura) || !Number.isInteger(altura) || largura < 8 || altura < 8 || valores.length !== largura * altura) return null;
  const escala = Math.min(1, ladoMax / Math.max(largura, altura));
  const w = Math.max(1, Math.round(largura * escala)), h = Math.max(1, Math.round(altura * escala));
  const dados = new Uint8Array(w * h);
  let temCorpo = false;
  for (let j = 0; j < h; j++) {
    const y0 = Math.floor((j * altura) / h), y1 = Math.max(y0 + 1, Math.floor(((j + 1) * altura) / h));
    for (let i = 0; i < w; i++) {
      const x0 = Math.floor((i * largura) / w), x1 = Math.max(x0 + 1, Math.floor(((i + 1) * largura) / w));
      let soma = 0;
      for (let y = y0; y < y1; y++) {
        const base = y * largura;
        for (let x = x0; x < x1; x++) soma += valores[base + x];
      }
      const media = soma / ((y1 - y0) * (x1 - x0));
      const v = Math.round(Math.min(1, Math.max(0, Number.isFinite(media) ? media : 0)) * 255);
      dados[j * w + i] = v;
      if (v >= LIMITE_CORPO) temCorpo = true;
    }
  }
  return temCorpo ? { largura: w, altura: h, dados } : null;
}

/** Quanto o ponto da máscara parece corpo (0 a 255); fora da máscara, 0. */
export const confiancaNoPonto = (s: Silhueta, coluna: number, linha: number): number =>
  coluna < 0 || linha < 0 || coluna >= s.largura || linha >= s.altura ? 0 : s.dados[linha * s.largura + coluna];

const noCorpo = (s: Silhueta, coluna: number, linha: number) => confiancaNoPonto(s, coluna, linha) >= LIMITE_CORPO;

/** Onde a confiança cruza o limite entre uma linha de fundo (`fundo`) e a de corpo ao lado, em fração da altura (o meio-tom dá a fração do ponto). */
function bordaEntreLinhas(s: Silhueta, coluna: number, fundo: number, corpo: number): number {
  const vf = confiancaNoPonto(s, coluna, fundo), vc = confiancaNoPonto(s, coluna, corpo);
  const t = vc === vf ? 0.5 : Math.min(1, Math.max(0, (LIMITE_CORPO - vf) / (vc - vf)));
  // O centro de cada linha fica a meio ponto do início dela; a borda vai do centro do fundo para o do corpo.
  return (fundo + 0.5 + t * (corpo - fundo)) / s.altura;
}

/** Trecho mínimo de corpo (fração da largura da silhueta) que conta como borda: um respingo da máscara, mais fino que isso, não é o corpo. */
const TRECHO_MINIMO_DE_CORPO = 0.012;

/**
 * Onde (fração da largura da foto) fica a borda do corpo em cada linha da silhueta, de `linhaInicial` a `linhaFinal` (índices de linha da silhueta,
 * inclusive), lida do lado `lado` da imagem para dentro: a primeira coluna que é corpo e continua sendo por um trecho mínimo, com o meio-tom da
 * máscara dando a fração do ponto. Linha sem corpo, ou em que o corpo já começa na borda da foto (o contorno de verdade está cortado), dá null,
 * e o resultado tem sempre uma posição por linha pedida (linha fora da silhueta também dá null), para os índices continuarem batendo.
 */
export function bordaDoCorpoPorLinha(s: Silhueta, lado: 'esquerda' | 'direita', linhaInicial: number, linhaFinal: number): (number | null)[] {
  const passo = lado === 'esquerda' ? 1 : -1;
  const minimo = Math.max(2, Math.ceil(TRECHO_MINIMO_DE_CORPO * s.largura));
  const saida: (number | null)[] = [];
  for (let linha = linhaInicial; linha <= linhaFinal; linha++) {
    let borda: number | null = null;
    for (let coluna = passo === 1 ? 0 : s.largura - 1; linha >= 0 && linha < s.altura && coluna >= 0 && coluna < s.largura; coluna += passo) {
      if (!noCorpo(s, coluna, linha)) continue;
      let seguidas = 1;
      while (seguidas < minimo && noCorpo(s, coluna + passo * seguidas, linha)) seguidas++;
      if (seguidas < minimo) continue;
      if (coluna === 0 || coluna === s.largura - 1) break;
      const fundo = coluna - passo;
      const vf = confiancaNoPonto(s, fundo, linha), vc = confiancaNoPonto(s, coluna, linha);
      const t = vc === vf ? 0.5 : Math.min(1, Math.max(0, (LIMITE_CORPO - vf) / (vc - vf)));
      borda = (fundo + 0.5 + t * (coluna - fundo)) / s.largura;
      break;
    }
    saida.push(borda);
  }
  return saida;
}

/**
 * Altura (fração da foto) da borda de cima do corpo na coluna de `x`, partindo do ponto (x, y).
 * Dentro do corpo, sobe até sair dele; fora (o ponto do modelo caiu um pouco acima do corpo), desce até entrar.
 * `subirMax` e `descerMax` limitam a busca (fração da altura da foto): passou do limite, ou o corpo vai até a borda da foto, é null,
 * porque a coluna provavelmente passa por outra parte do corpo (cabeça, braço levantado) e não pelo ombro.
 */
export function topoDoCorpo(s: Silhueta, x: number, y: number, subirMax: number, descerMax: number): number | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const coluna = Math.min(s.largura - 1, Math.max(0, Math.floor(x * s.largura)));
  let linha = Math.min(s.altura - 1, Math.max(0, Math.floor(y * s.altura)));
  if (!noCorpo(s, coluna, linha)) {
    const limite = Math.ceil(descerMax * s.altura);
    for (let n = 0; n <= limite && linha < s.altura; n++, linha++) {
      if (noCorpo(s, coluna, linha)) return bordaEntreLinhas(s, coluna, linha - 1, linha);
    }
    return null;
  }
  const limite = Math.ceil(subirMax * s.altura);
  for (let n = 0; n <= limite && linha >= 0; n++, linha--) {
    if (!noCorpo(s, coluna, linha)) return bordaEntreLinhas(s, coluna, linha, linha + 1);
  }
  return null;
}
