import { silhuetaDaMascara, type Silhueta } from '@/lib/angular/silhueta';

const gauss = (u: number) => Math.exp(-(u * u) / 2);

/**
 * Corpo de perfil desenhado à mão para os testes das curvas da coluna: uma faixa vertical cujas costas ganham três ondas suaves (cifose para trás,
 * lordose para a frente e bumbum para trás), com o paciente olhando para a direita (costas à esquerda). Nada aqui vem de foto de gente.
 * As distâncias das ondas são frações do comprimento do tronco (do centro do ombro ao centro do quadril), como no código que lê o contorno.
 */
export interface FormaDeCostas {
  /** Tamanho da máscara em pontos. */
  largura: number;
  altura: number;
  /** Linhas da máscara do centro do ombro e do centro do quadril. */
  ombro: number;
  quadril: number;
  /** Coluna das costas onde o corpo é reto, e espessura do corpo de perfil (da costa ao peito), em colunas. */
  costasEm: number;
  espessura: number;
  /** Quanto cada onda sai da reta, em vezes o comprimento do tronco. */
  cifose: number;
  lordose: number;
  gluteo: number;
  /** Onde fica o centro de cada onda, em vezes o comprimento do tronco abaixo do ombro (o padrão é 0,35, 0,8 e 1,15). */
  cifoseEm?: number;
  lordoseEm?: number;
  gluteoEm?: number;
}

export const FORMA_PADRAO: FormaDeCostas = { largura: 400, altura: 600, ombro: 150, quadril: 330, costasEm: 140, espessura: 110, cifose: 0.12, lordose: 0.09, gluteo: 0.11 };

/** Onde fica a borda das costas (coluna, com fração) na linha `j`. */
export function bordaDasCostas(f: FormaDeCostas, j: number): number {
  const tronco = f.quadril - f.ombro;
  const onda = (centro: number, largura: number) => gauss((j - (f.ombro + centro * tronco)) / (largura * tronco));
  return f.costasEm - f.cifose * tronco * onda(f.cifoseEm ?? 0.35, 0.16) + f.lordose * tronco * onda(f.lordoseEm ?? 0.8, 0.12) - f.gluteo * tronco * onda(f.gluteoEm ?? 1.15, 0.1);
}

/**
 * Silhueta do corpo. Cada ponto da máscara vale a fração dele coberta pelo corpo (meio-tom na borda, como a máscara do modelo),
 * então a borda sai com precisão de fração de ponto.
 */
export function silhuetaDePerfil(f: FormaDeCostas = FORMA_PADRAO): Silhueta {
  const v = new Float32Array(f.largura * f.altura);
  for (let j = 0; j < f.altura; j++) {
    const a = bordaDasCostas(f, j), b = a + f.espessura;
    for (let i = 0; i < f.largura; i++) v[j * f.largura + i] = Math.min(1, Math.max(0, Math.min(b, i + 1) - Math.max(a, i)));
  }
  return silhuetaDaMascara(v, f.largura, f.altura)!;
}

/** A mesma silhueta vista no espelho (o paciente olhando para a esquerda): cada linha é lida de trás para a frente. */
export function espelhar(s: Silhueta): Silhueta {
  const dados = new Uint8Array(s.dados.length);
  for (let j = 0; j < s.altura; j++) {
    for (let i = 0; i < s.largura; i++) dados[j * s.largura + i] = s.dados[j * s.largura + (s.largura - 1 - i)];
  }
  return { largura: s.largura, altura: s.altura, dados };
}

/** Silhueta com um corpo qualquer: `borda(j)` devolve [início, fim) do corpo na linha j, em colunas (com fração); null deixa a linha sem corpo. */
export function silhuetaDeBordas(largura: number, altura: number, borda: (j: number) => [number, number] | null): Silhueta {
  const v = new Float32Array(largura * altura);
  for (let j = 0; j < altura; j++) {
    const b = borda(j);
    if (!b) continue;
    for (let i = 0; i < largura; i++) v[j * largura + i] = Math.min(1, Math.max(0, Math.min(b[1], i + 1) - Math.max(b[0], i)));
  }
  return silhuetaDaMascara(v, largura, altura)!;
}
