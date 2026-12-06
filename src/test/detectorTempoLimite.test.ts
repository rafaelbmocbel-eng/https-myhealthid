import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEMPO_MAX_POSE_MS } from '@/lib/angular/falhaDaPose';

const h = vi.hoisted(() => ({
  forVisionTasks: vi.fn(),
  createFromOptions: vi.fn(),
  detect: vi.fn(),
}));

vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: (...a: unknown[]) => h.forVisionTasks(...a) },
  PoseLandmarker: { createFromOptions: (...a: unknown[]) => h.createFromOptions(...a) },
}));

const imagem = {} as HTMLImageElement;

// Os módulos são recarregados a cada teste (o detector guarda o modelo carregado): a classe do erro precisa vir da mesma carga.
async function detector() {
  vi.resetModules();
  const { TempoEsgotadoDaPose } = await import('@/lib/angular/falhaDaPose');
  const { detectarPose } = await import('@/lib/angular/detector');
  return { detectarPose, TempoEsgotadoDaPose };
}

beforeEach(() => {
  h.forVisionTasks.mockReset();
  h.createFromOptions.mockReset();
  h.detect.mockReset();
});
afterEach(() => { vi.useRealTimers(); });

/** Acompanha uma promessa sem esperar por ela: o teste confere "já terminou?" sem travar se o limite de tempo não funcionar. */
function rastrear<T>(p: Promise<T>) {
  const e = { feito: false, valor: undefined as T | undefined, erro: undefined as unknown };
  p.then((v) => { e.feito = true; e.valor = v; }, (er: unknown) => { e.feito = true; e.erro = er; });
  return e;
}

describe('detectarPose', () => {
  it('com o modelo carregando, devolve os pontos da primeira pessoa', async () => {
    h.forVisionTasks.mockResolvedValue({});
    h.createFromOptions.mockResolvedValue({ detect: h.detect });
    h.detect.mockReturnValue({ landmarks: [[{ x: 0.1, y: 0.2, z: 0 }], [{ x: 0.9, y: 0.9, z: 0 }]] });
    const { detectarPose } = await detector();
    expect(await detectarPose(imagem)).toEqual([{ x: 0.1, y: 0.2, z: 0 }]);
  });

  it('sem ninguém na foto devolve null', async () => {
    h.forVisionTasks.mockResolvedValue({});
    h.createFromOptions.mockResolvedValue({ detect: h.detect });
    h.detect.mockReturnValue({ landmarks: [] });
    const { detectarPose } = await detector();
    expect(await detectarPose(imagem)).toBeNull();
  });

  it('rede pendurada: depois de 20 s rejeita com TempoEsgotadoDaPose em vez de esperar para sempre', async () => {
    vi.useFakeTimers();
    h.forVisionTasks.mockReturnValue(new Promise(() => {}));
    const { detectarPose, TempoEsgotadoDaPose } = await detector();
    const r = rastrear(detectarPose(imagem));
    await vi.advanceTimersByTimeAsync(TEMPO_MAX_POSE_MS - 1);
    expect(r.feito).toBe(false);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(r.feito).toBe(true);
    expect(r.erro).toBeInstanceOf(TempoEsgotadoDaPose);
    expect(h.detect).not.toHaveBeenCalled();
  });

  it('depois do tempo esgotado, uma nova tentativa aproveita o carregamento que continuou por baixo', async () => {
    vi.useFakeTimers();
    let liberar: (v: unknown) => void = () => {};
    h.forVisionTasks.mockReturnValue(new Promise((ok) => { liberar = ok; }));
    h.createFromOptions.mockResolvedValue({ detect: h.detect });
    h.detect.mockReturnValue({ landmarks: [[{ x: 1, y: 1, z: 0 }]] });
    const { detectarPose, TempoEsgotadoDaPose } = await detector();
    const primeira = rastrear(detectarPose(imagem));
    await vi.advanceTimersByTimeAsync(TEMPO_MAX_POSE_MS);
    expect(primeira.feito).toBe(true);
    expect(primeira.erro).toBeInstanceOf(TempoEsgotadoDaPose);

    const segunda = detectarPose(imagem);
    liberar({});
    expect(await segunda).toEqual([{ x: 1, y: 1, z: 0 }]);
    expect(h.forVisionTasks).toHaveBeenCalledTimes(1);
  });

  it('falha do modelo (sem internet) continua rejeitando com o erro de verdade, e a tentativa seguinte recarrega', async () => {
    h.forVisionTasks.mockRejectedValueOnce(new Error('offline'));
    h.forVisionTasks.mockResolvedValue({});
    h.createFromOptions.mockResolvedValue({ detect: h.detect });
    h.detect.mockReturnValue({ landmarks: [[{ x: 2, y: 2, z: 0 }]] });
    const { detectarPose } = await detector();
    await expect(detectarPose(imagem)).rejects.toThrow('offline');
    expect(await detectarPose(imagem)).toEqual([{ x: 2, y: 2, z: 0 }]);
    expect(h.forVisionTasks).toHaveBeenCalledTimes(2);
  });
});
