import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEMPO_MAX_POSE_MS } from '@/lib/angular/falhaDaPose';

const h = vi.hoisted(() => ({
  forVisionTasks: vi.fn(),
  createFromOptions: vi.fn(),
  detect: vi.fn(),
  setOptions: vi.fn(),
  ordem: [] as string[],
}));

vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: (...a: unknown[]) => h.forVisionTasks(...a) },
  PoseLandmarker: { createFromOptions: (...a: unknown[]) => h.createFromOptions(...a) },
}));

const imagem = {} as HTMLImageElement;
const POSE = [{ x: 0.1, y: 0.2, z: 0 }];

/** Máscara do modelo de 16 x 16 com corpo da linha 8 para baixo. */
function mascaraFalsa(opcoes: { falhaAoLer?: boolean; falhaAoFechar?: boolean } = {}) {
  return {
    width: 16, height: 16,
    getAsFloat32Array: vi.fn(() => {
      if (opcoes.falhaAoLer) throw new Error('sem memória');
      return Float32Array.from({ length: 256 }, (_v, i) => (i >= 128 ? 1 : 0));
    }),
    close: vi.fn(() => { if (opcoes.falhaAoFechar) throw new Error('já fechada'); }),
  };
}

// Os módulos são recarregados a cada teste: o detector guarda o modelo carregado e se a máscara está ligada.
async function detector() {
  vi.resetModules();
  const { TempoEsgotadoDaPose } = await import('@/lib/angular/falhaDaPose');
  const { detectarPose, detectarPoseComSilhueta } = await import('@/lib/angular/detector');
  return { detectarPose, detectarPoseComSilhueta, TempoEsgotadoDaPose };
}

beforeEach(() => {
  h.forVisionTasks.mockReset().mockResolvedValue({});
  h.createFromOptions.mockReset().mockImplementation(async () => ({ detect: h.detect, setOptions: h.setOptions }));
  h.detect.mockReset().mockImplementation(() => { h.ordem.push('detect'); return { landmarks: [POSE], segmentationMasks: [] }; });
  h.ordem.length = 0;
  h.setOptions.mockReset().mockImplementation(async (o: { outputSegmentationMasks: boolean }) => { h.ordem.push(`mascara:${o.outputSegmentationMasks}`); });
});
afterEach(() => { vi.useRealTimers(); });

describe('detectarPoseComSilhueta', () => {
  it('liga a máscara, devolve os pontos e a silhueta e fecha a máscara depois de lida', async () => {
    const m = mascaraFalsa();
    h.detect.mockReturnValue({ landmarks: [POSE, [{ x: 0.9, y: 0.9, z: 0 }]], segmentationMasks: [m] });
    const { detectarPoseComSilhueta } = await detector();
    const r = await detectarPoseComSilhueta(imagem);
    expect(r.landmarks).toEqual(POSE);
    expect(r.silhueta).not.toBeNull();
    expect(r.silhueta?.largura).toBe(16);
    expect(r.silhueta?.altura).toBe(16);
    expect(h.setOptions).toHaveBeenCalledWith({ outputSegmentationMasks: true });
    expect(m.close).toHaveBeenCalledTimes(1);
  });

  it('a máscara é ligada uma vez só, por mais fotos que se analisem em seguida', async () => {
    h.detect.mockImplementation(() => ({ landmarks: [POSE], segmentationMasks: [mascaraFalsa()] }));
    const { detectarPoseComSilhueta } = await detector();
    await detectarPoseComSilhueta(imagem);
    await detectarPoseComSilhueta(imagem);
    await detectarPoseComSilhueta(imagem);
    expect(h.setOptions).toHaveBeenCalledTimes(1);
    expect(h.detect).toHaveBeenCalledTimes(3);
  });

  it('sem ninguém na foto devolve null nos dois e ainda fecha a máscara', async () => {
    const m = mascaraFalsa();
    h.detect.mockReturnValue({ landmarks: [], segmentationMasks: [m] });
    const { detectarPoseComSilhueta } = await detector();
    expect(await detectarPoseComSilhueta(imagem)).toEqual({ landmarks: null, silhueta: null });
    expect(m.close).toHaveBeenCalledTimes(1);
    expect(m.getAsFloat32Array).not.toHaveBeenCalled();
  });

  it('modelo que não devolve máscara: os pontos vêm e a silhueta fica null', async () => {
    h.detect.mockReturnValue({ landmarks: [POSE] });
    const { detectarPoseComSilhueta } = await detector();
    expect(await detectarPoseComSilhueta(imagem)).toEqual({ landmarks: POSE, silhueta: null });
  });

  it('máscara sem corpo (tudo fundo) vira silhueta null', async () => {
    const vazia = { width: 16, height: 16, getAsFloat32Array: () => new Float32Array(256), close: vi.fn() };
    h.detect.mockReturnValue({ landmarks: [POSE], segmentationMasks: [vazia] });
    const { detectarPoseComSilhueta } = await detector();
    expect((await detectarPoseComSilhueta(imagem)).silhueta).toBeNull();
    expect(vazia.close).toHaveBeenCalledTimes(1);
  });

  it('não conseguir ligar a máscara não derruba a análise: segue só com os pontos do modelo', async () => {
    h.setOptions.mockRejectedValue(new Error('opção desconhecida'));
    const m = mascaraFalsa();
    h.detect.mockReturnValue({ landmarks: [POSE], segmentationMasks: [m] });
    const { detectarPoseComSilhueta } = await detector();
    expect(await detectarPoseComSilhueta(imagem)).toEqual({ landmarks: POSE, silhueta: null });
    expect(m.getAsFloat32Array).not.toHaveBeenCalled();
    expect(m.close).toHaveBeenCalledTimes(1);
  });

  it('não conseguir ler a máscara não derruba a análise e a máscara é fechada mesmo assim', async () => {
    const m = mascaraFalsa({ falhaAoLer: true });
    h.detect.mockReturnValue({ landmarks: [POSE], segmentationMasks: [m] });
    const { detectarPoseComSilhueta } = await detector();
    expect(await detectarPoseComSilhueta(imagem)).toEqual({ landmarks: POSE, silhueta: null });
    expect(m.close).toHaveBeenCalledTimes(1);
  });

  it('falha ao fechar a máscara é só limpeza: não muda o resultado', async () => {
    const m = mascaraFalsa({ falhaAoFechar: true });
    h.detect.mockReturnValue({ landmarks: [POSE], segmentationMasks: [m] });
    const { detectarPoseComSilhueta } = await detector();
    const r = await detectarPoseComSilhueta(imagem);
    expect(r.landmarks).toEqual(POSE);
    expect(r.silhueta).not.toBeNull();
  });

  it('rede pendurada: depois de 20 s rejeita com TempoEsgotadoDaPose, como a detecção sem silhueta', async () => {
    vi.useFakeTimers();
    h.forVisionTasks.mockReturnValue(new Promise(() => {}));
    const { detectarPoseComSilhueta, TempoEsgotadoDaPose } = await detector();
    const resposta = detectarPoseComSilhueta(imagem).then(() => null, (e: unknown) => e);
    await vi.advanceTimersByTimeAsync(TEMPO_MAX_POSE_MS);
    expect(await resposta).toBeInstanceOf(TempoEsgotadoDaPose);
    expect(h.detect).not.toHaveBeenCalled();
  });
});

describe('detectarPose depois de uma detecção com silhueta', () => {
  it('desliga a máscara (ela custa tempo e quem chama só quer os pontos) e volta a não mexer mais nela', async () => {
    h.detect.mockImplementation(() => { h.ordem.push('detect'); return { landmarks: [POSE], segmentationMasks: [mascaraFalsa()] }; });
    const { detectarPose, detectarPoseComSilhueta } = await detector();
    await detectarPoseComSilhueta(imagem);
    expect(await detectarPose(imagem)).toEqual(POSE);
    await detectarPose(imagem);
    expect(h.ordem).toEqual(['mascara:true', 'detect', 'mascara:false', 'detect', 'detect']);
  });

  it('a detecção comum, sozinha, nunca mexe na máscara', async () => {
    const { detectarPose } = await detector();
    await detectarPose(imagem);
    await detectarPose(imagem);
    expect(h.setOptions).not.toHaveBeenCalled();
  });
});

describe('detecções ao mesmo tempo entram numa fila', () => {
  it('trocar a máscara de uma não cruza com a detecção da outra', async () => {
    // Ligar a máscara demora um pouco: sem a fila, a detecção comum passaria na frente, ainda com a máscara desligada.
    h.setOptions.mockImplementation(async (o: { outputSegmentationMasks: boolean }) => {
      await new Promise((ok) => setTimeout(ok, 5));
      h.ordem.push(`mascara:${o.outputSegmentationMasks}`);
    });
    h.detect.mockImplementation(() => { h.ordem.push('detect'); return { landmarks: [POSE], segmentationMasks: [mascaraFalsa()] }; });
    const { detectarPose, detectarPoseComSilhueta } = await detector();
    await Promise.all([detectarPoseComSilhueta(imagem), detectarPose(imagem), detectarPoseComSilhueta(imagem)]);
    expect(h.ordem).toEqual(['mascara:true', 'detect', 'mascara:false', 'detect', 'mascara:true', 'detect']);
  });

  it('uma detecção que falha não trava as seguintes', async () => {
    h.detect.mockImplementationOnce(() => { throw new Error('falha do modelo'); });
    const { detectarPose, detectarPoseComSilhueta } = await detector();
    const primeira = detectarPoseComSilhueta(imagem).then(() => null, (e: unknown) => e);
    const segunda = detectarPose(imagem);
    expect(await primeira).toBeInstanceOf(Error);
    expect(await segunda).toEqual(POSE);
    expect(await detectarPose(imagem)).toEqual(POSE);
  });
});
