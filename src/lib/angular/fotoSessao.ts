import type { Landmark } from './pose';
import { TEMPO_MAX_ABRIR_FOTO_MS, TempoEsgotadoAoAbrir } from './arquivoDeImagem';

// Foto de uma posição da sessão: reduzida ao carregar, para quatro fotos caberem na memória do celular.
// Uma foto de 12 MP (4000x3000) decodificada ocupa cerca de 48 MB; reduzida a 2000 px no maior lado, cerca de 12 MB.
// Os ângulos não mudam com uma redução uniforme e a escala em cm usa pontos da própria foto, então nada quebra.

/** Maior lado, em px, de uma foto da sessão. Acima disso o zoom de 5x e a arte para Instagram não ganham qualidade. */
export const LADO_MAX_FOTO = 2000;

export interface FotoPreparada {
  /** Endereço `blob:` da imagem que fica na memória; quem a usa deve revogá-lo. */
  url: string;
  w: number;
  h: number;
  img: HTMLImageElement;
}

/** Tamanho final de uma foto de `w` x `h` com o maior lado em no máximo `ladoMax` (nunca amplia). */
export function dimensoesReduzidas(w: number, h: number, ladoMax = LADO_MAX_FOTO): { w: number; h: number; reduzir: boolean } {
  const maior = Math.max(w, h);
  if (!(maior > ladoMax) || !(w > 0) || !(h > 0)) return { w, h, reduzir: false };
  const k = ladoMax / maior;
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)), reduzir: true };
}

function carregarImagem(url: string, limiteMs = TEMPO_MAX_ABRIR_FOTO_MS): Promise<HTMLImageElement> {
  return new Promise((ok, falha) => {
    const img = new Image();
    // Sem limite, uma foto que nunca termina de abrir deixaria a tela esperando para sempre.
    const relogio = setTimeout(() => {
      img.onload = null;
      img.onerror = null;
      img.src = '';
      falha(new TempoEsgotadoAoAbrir());
    }, limiteMs);
    img.onload = () => { clearTimeout(relogio); ok(img); };
    img.onerror = () => { clearTimeout(relogio); falha(new Error('imagem ilegível')); };
    img.src = url;
  });
}

function canvasParaJpeg(cv: HTMLCanvasElement, qualidade: number): Promise<Blob | null> {
  return new Promise((ok) => { cv.toBlob((b) => ok(b), 'image/jpeg', qualidade); });
}

/**
 * Abre a foto e, se o maior lado passar de `ladoMax`, a reduz num canvas (JPEG 0,92) e devolve a imagem reduzida.
 * A orientação do EXIF é a do navegador: o `<img>` e o canvas já a aplicam, e a imagem reduzida sai sem EXIF e com os pixels no lugar.
 * Foto que já cabe no limite fica como veio. Rejeita se o arquivo não for uma imagem legível ou se demorar mais que
 * `TEMPO_MAX_ABRIR_FOTO_MS` (`TempoEsgotadoAoAbrir`). Se só a redução falhar, a foto que já abriu fica como veio.
 */
export async function prepararFoto(arquivo: Blob, ladoMax = LADO_MAX_FOTO): Promise<FotoPreparada> {
  const urlOriginal = URL.createObjectURL(arquivo);
  let original: HTMLImageElement;
  try {
    original = await carregarImagem(urlOriginal);
  } catch (e) {
    URL.revokeObjectURL(urlOriginal);
    throw e;
  }
  const w0 = original.naturalWidth, h0 = original.naturalHeight;
  const alvo = dimensoesReduzidas(w0, h0, ladoMax);
  const comoVeio: FotoPreparada = { url: urlOriginal, w: w0, h: h0, img: original };
  if (!alvo.reduzir) return comoVeio;

  try {
    return await reduzirFoto(original, alvo, urlOriginal) ?? comoVeio;
  } catch {
    // Canvas sem memória ou sem suporte: a foto já abriu, então segue como veio em vez de se perder.
    return comoVeio;
  }
}

/** Devolve a foto reduzida (e revoga a URL da original), ou null para ficar com a original. */
async function reduzirFoto(original: HTMLImageElement, alvo: { w: number; h: number }, urlOriginal: string): Promise<FotoPreparada | null> {
  const cv = document.createElement('canvas');
  cv.width = alvo.w; cv.height = alvo.h;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(original, 0, 0, alvo.w, alvo.h);
  const blob = await canvasParaJpeg(cv, 0.92);
  if (!blob) return null;
  const urlReduzida = URL.createObjectURL(blob);
  try {
    const reduzida = await carregarImagem(urlReduzida);
    URL.revokeObjectURL(urlOriginal);
    return { url: urlReduzida, w: reduzida.naturalWidth || alvo.w, h: reduzida.naturalHeight || alvo.h, img: reduzida };
  } catch {
    // A versão reduzida não abriu (navegador sem JPEG no canvas, por exemplo): fica a foto como veio.
    URL.revokeObjectURL(urlReduzida);
    return null;
  }
}

// ---- foto que abriu mas veio pela metade ----
// Um JPEG cortado (download que parou) ou danificado ainda abre no navegador: a parte que falta sai como uma faixa lisa de uma cor só.
// Medido no Chrome: o arquivo cortado ficou com a metade de baixo preta e o danificado ficou todo cinza. Por isso o app olha uma
// amostra pequena da foto: com a faixa de baixo lisa demais ele avisa (sem barrar a foto: uma parede lisa também faz isso) e, se a
// faixa cobrir quase toda a foto, recusa como danificada (uma foto de paciente nunca é 90% lisa).

export const COLUNAS_DA_AMOSTRA = 32;
export const LINHAS_DA_AMOSTRA = 64;
/** Diferença máxima, por canal (0 a 255), para duas cores contarem como a mesma. */
export const TOLERANCIA_DE_COR = 3;
/** Parte da altura que a faixa lisa de baixo precisa ocupar para a foto parecer incompleta. Escolha de projeto, não medida em fotos reais. */
export const FRACAO_LISA_NO_FIM = 0.25;
/** Parte da altura que a faixa lisa precisa ocupar para a foto ser recusada como danificada. Escolha de projeto, não medida em fotos reais. */
export const FRACAO_LISA_DANIFICADA = 0.9;

/** `incompleta`: abre, com um aviso para conferir. `danificada`: não serve, é recusada. */
export type EstadoDaAmostra = 'normal' | 'incompleta' | 'danificada';

/** Parte da altura (0 a 1) ocupada, de baixo para cima, por linhas que são todas de uma cor só e da mesma cor da última linha. */
export function fracaoLisaNoFim(rgba: ArrayLike<number>, colunas: number, linhas: number): number {
  if (!(colunas > 0) || !(linhas > 0) || rgba.length < colunas * linhas * 4) return 0;
  const perto = (a: number, b: number) => Math.abs(a - b) <= TOLERANCIA_DE_COR;
  const igual = (i: number, j: number) => perto(rgba[i], rgba[j]) && perto(rgba[i + 1], rgba[j + 1]) && perto(rgba[i + 2], rgba[j + 2]);
  const inicio = (linha: number) => linha * colunas * 4;
  const referencia = inicio(linhas - 1);
  let lisas = 0;
  for (let l = linhas - 1; l >= 0; l--) {
    const base = inicio(l);
    let lisa = igual(base, referencia);
    for (let c = 1; lisa && c < colunas; c++) lisa = igual(base + c * 4, referencia);
    if (!lisa) break;
    lisas++;
  }
  return lisas / linhas;
}

export function estadoDaAmostra(rgba: ArrayLike<number>, colunas = COLUNAS_DA_AMOSTRA, linhas = LINHAS_DA_AMOSTRA): EstadoDaAmostra {
  const fracao = fracaoLisaNoFim(rgba, colunas, linhas);
  if (fracao >= FRACAO_LISA_DANIFICADA) return 'danificada';
  if (fracao >= FRACAO_LISA_NO_FIM) return 'incompleta';
  return 'normal';
}

/** Olha uma amostra reduzida da foto já aberta. Sem canvas (ou se o navegador recusar ler os pixels), não opina: devolve 'normal'. */
export function avaliarFotoAberta(img: HTMLImageElement): EstadoDaAmostra {
  try {
    const cv = document.createElement('canvas');
    cv.width = COLUNAS_DA_AMOSTRA; cv.height = LINHAS_DA_AMOSTRA;
    const ctx = cv.getContext('2d');
    if (!ctx) return 'normal';
    ctx.drawImage(img, 0, 0, COLUNAS_DA_AMOSTRA, LINHAS_DA_AMOSTRA);
    return estadoDaAmostra(ctx.getImageData(0, 0, COLUNAS_DA_AMOSTRA, LINHAS_DA_AMOSTRA).data);
  } catch {
    // Canvas marcado como sujo ou sem memória: sem amostra, a foto segue sem aviso.
    return 'normal';
  }
}

const VISIBILIDADE_MINIMA = 0.5;

/**
 * Pontos do modelo para o guia de enquadramento. O guia usa o nariz como topo da cabeça, mas de costas o nariz some:
 * sem nariz visível, a média das orelhas (ou, sem elas, dos olhos) ocupa o lugar dele, para o guia não pedir "afaste-se" sem motivo.
 * Com o nariz visível, ou sem nenhum ponto da cabeça visível (aí o guia estima o topo pelos ombros), devolve os mesmos pontos.
 */
export function landmarksParaGuia(lm: Landmark[] | null): Landmark[] | null {
  if (!lm) return null;
  const visivel = (i: number) => (lm[i]?.visibility ?? 0) >= VISIBILIDADE_MINIMA;
  if (visivel(0)) return lm;
  const orelhas = [7, 8].filter(visivel), olhos = [2, 5].filter(visivel);
  const base = (orelhas.length ? orelhas : olhos).map((i) => lm[i]);
  if (!base.length) return lm;
  const saida = lm.slice();
  saida[0] = { x: base.reduce((t, p) => t + p.x, 0) / base.length, y: base.reduce((t, p) => t + p.y, 0) / base.length, visibility: Math.min(...base.map((p) => p.visibility ?? 0)) };
  return saida;
}
