import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import type { Landmark } from './pose';
import { comLimiteDeTempo } from './falhaDaPose';
import { silhuetaDaMascara, type Silhueta } from './silhueta';

const VERSAO = '1.0.1';
const WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSAO}/wasm`;
const MODELO = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

let carregando: Promise<PoseLandmarker> | null = null;

// O modelo (~6 MB) e o motor são baixados na primeira análise e ficam em cache;
// a imagem é processada no próprio aparelho e não é enviada a nenhum servidor.
function carregar(): Promise<PoseLandmarker> {
  if (!carregando) {
    carregando = (async () => {
      const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision');
      const fileset = await FilesetResolver.forVisionTasks(WASM);
      return PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODELO },
        runningMode: 'IMAGE',
        numPoses: 1,
      });
    })().catch((e) => { carregando = null; throw e; });
  }
  return carregando;
}

/**
 * Detecta a pose em uma imagem já carregada. Devolve null se não achar uma pessoa.
 * O carregamento do modelo tem limite de tempo (`TempoEsgotadoDaPose`): sem ele, rede pendurada deixaria o botão Automático girando para sempre.
 * O carregamento continua por baixo, então uma nova tentativa aproveita o que já foi baixado.
 */
export async function detectarPose(imagem: HTMLImageElement | HTMLVideoElement): Promise<Landmark[] | null> {
  const det = await comLimiteDeTempo(carregar());
  return emFila(async () => {
    await definirMascara(det, false);
    const r = det.detect(imagem);
    return r.landmarks[0] ?? null;
  });
}

// A máscara do corpo custa tempo a cada foto, e só a marcação automática da postura a usa: o mesmo modelo liga e desliga a saída conforme quem pede.
// Ligar e desligar leva alguns milissegundos e não pode cruzar com outra detecção, por isso as detecções de foto entram numa fila (só depois de o modelo carregar).
let mascaraLigada = false;
let fila: Promise<unknown> = Promise.resolve();

function emFila<T>(tarefa: () => Promise<T>): Promise<T> {
  const r = fila.then(tarefa, tarefa);
  fila = r.catch(() => undefined);
  return r;
}

async function definirMascara(det: PoseLandmarker, ligada: boolean): Promise<void> {
  if (mascaraLigada === ligada) return;
  await det.setOptions({ outputSegmentationMasks: ligada });
  mascaraLigada = ligada;
}

export interface PoseComSilhueta {
  landmarks: Landmark[] | null;
  /** Contorno do corpo na foto; null quando o navegador ou o modelo não entregou a máscara (a marcação segue só com os pontos). */
  silhueta: Silhueta | null;
}

/**
 * Como `detectarPose`, mas devolve também a silhueta do corpo, para achar pontos do contorno (margem superior do ombro, curvas das costas).
 * A máscara é um extra: se não vier (navegador sem suporte, falha ao lê-la), a resposta traz os pontos do modelo e `silhueta: null`,
 * e a marcação cai no que sempre fez. Só o carregamento do modelo pode falhar, com o mesmo limite de tempo de `detectarPose`.
 */
export async function detectarPoseComSilhueta(imagem: HTMLImageElement | HTMLVideoElement): Promise<PoseComSilhueta> {
  const det = await comLimiteDeTempo(carregar());
  return emFila(async () => {
    let comMascara = true;
    try {
      await definirMascara(det, true);
    } catch {
      // Sem como ligar a máscara neste navegador: segue só com os pontos do modelo.
      comMascara = false;
    }
    const r = det.detect(imagem);
    const landmarks = r.landmarks[0] ?? null;
    const mascaras = r.segmentationMasks ?? [];
    let silhueta: Silhueta | null = null;
    try {
      const m = comMascara ? mascaras[0] : undefined;
      if (m && landmarks) silhueta = silhuetaDaMascara(m.getAsFloat32Array(), m.width, m.height);
    } catch {
      // A máscara não pôde ser lida (memória, contexto gráfico perdido): sem silhueta, só os pontos do modelo.
      silhueta = null;
    } finally {
      for (const m of mascaras) {
        try { m.close(); } catch { /* liberar a máscara é só limpeza: se falhar, o navegador recolhe depois */ }
      }
    }
    return { landmarks, silhueta };
  });
}

let carregandoVideo: Promise<PoseLandmarker> | null = null;
// O detector de vídeo exige tempos sempre crescentes, mesmo entre análises seguidas do mesmo aparelho.
let ultimoTempoMs = 0;

function carregarVideo(): Promise<PoseLandmarker> {
  if (!carregandoVideo) {
    carregandoVideo = (async () => {
      const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision');
      const fileset = await FilesetResolver.forVisionTasks(WASM);
      return PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODELO },
        runningMode: 'VIDEO',
        numPoses: 1,
      });
    })().catch((e) => { carregandoVideo = null; throw e; });
  }
  return carregandoVideo;
}

const aguardar = (v: HTMLVideoElement, evento: 'seeked' | 'loadeddata') =>
  new Promise<void>((ok) => { v.addEventListener(evento, () => ok(), { once: true }); });

export interface OpcoesVideo { fps?: number; maxSegundos?: number; onProgresso?: (p: number) => void; cancelado?: () => boolean; onQuadro?: (indice: number, quadro: { t: number; lm: Landmark[] | null }) => void }

/**
 * Percorre o vídeo quadro a quadro (por busca de tempo, a `fps` fixo) e devolve a pose de cada um.
 * O vídeo é processado no aparelho; nada é enviado.
 */
export async function detectarVideo(video: HTMLVideoElement, o: OpcoesVideo = {}): Promise<{ t: number; lm: Landmark[] | null }[]> {
  const fps = o.fps ?? 30;
  const det = await carregarVideo();
  if (video.readyState < 2) await aguardar(video, 'loadeddata');
  const duracao = Math.min(video.duration || 0, o.maxSegundos ?? 20);
  const n = Math.floor(duracao * fps);
  const frames: { t: number; lm: Landmark[] | null }[] = [];
  const base = ultimoTempoMs;
  video.pause();
  for (let i = 0; i < n; i++) {
    if (o.cancelado?.()) break;
    const t = i / fps;
    video.currentTime = t;
    await aguardar(video, 'seeked');
    ultimoTempoMs = base + Math.round(t * 1000) + 1;
    const r = det.detectForVideo(video, ultimoTempoMs);
    const quadro = { t, lm: r.landmarks[0] ?? null };
    frames.push(quadro);
    o.onQuadro?.(i, quadro);
    o.onProgresso?.((i + 1) / n);
  }
  return frames;
}

/**
 * Início de uma nova sequência de quadros no detector de vídeo: devolve o deslocamento (ms) que deve ser somado ao tempo do quadro
 * para os carimbos de tempo continuarem crescendo entre uma análise e outra. Os tempos de uma sequência devem ser crescentes.
 */
export function iniciarSequenciaVideo(): number {
  return ultimoTempoMs + 1000;
}

/**
 * Detecta a pose em UM quadro já posicionado (vídeo, canvas ou bitmap), no modo de vídeo do MediaPipe. `tempoMs` deve crescer a cada
 * chamada de uma mesma sequência (some o deslocamento de `iniciarSequenciaVideo`). Devolve null se não achar uma pessoa.
 */
export async function detectarPoseNoQuadro(fonte: HTMLVideoElement | HTMLCanvasElement | ImageBitmap, tempoMs: number): Promise<Landmark[] | null> {
  const det = await carregarVideo();
  ultimoTempoMs = Math.max(Math.round(tempoMs), ultimoTempoMs + 1);
  const r = det.detectForVideo(fonte, ultimoTempoMs);
  return r.landmarks[0] ?? null;
}
