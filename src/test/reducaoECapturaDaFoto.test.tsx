import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { dimensoesReduzidas, prepararFoto } from '@/lib/angular/fotoSessao';

vi.mock('@/hooks/useInclinometro', () => ({ useInclinometro: () => ({ graus: null, ativar: async () => {} }) }));
vi.mock('@/lib/angular/detector', () => ({ detectarPose: async () => null }));
import CameraNivel from '@/components/angular/CameraNivel';

describe('dimensoesReduzidas: foto muito comprida', () => {
  it('mantém pelo menos 1 px no lado menor', () => {
    expect(dimensoesReduzidas(20000, 1)).toEqual({ w: 2000, h: 1, reduzir: true });
    expect(dimensoesReduzidas(1, 20000)).toEqual({ w: 1, h: 2000, reduzir: true });
  });
});

describe('prepararFoto: a redução usa suavização de alta qualidade', () => {
  let contextos: { imageSmoothingQuality: string; drawImage: () => void }[];

  beforeEach(() => {
    contextos = [];
    class ImagemFalsa {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 0;
      naturalHeight = 0;
      private endereco = '';
      get src() { return this.endereco; }
      set src(v: string) {
        this.endereco = v;
        queueMicrotask(() => {
          this.naturalWidth = 4000;
          this.naturalHeight = 3000;
          this.onload?.();
        });
      }
    }
    let n = 0;
    vi.stubGlobal('Image', ImagemFalsa);
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => `blob:${++n}`, revokeObjectURL: () => {} }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      const c = { imageSmoothingQuality: 'low', drawImage: () => {} };
      contextos.push(c);
      return c as unknown as CanvasRenderingContext2D;
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb: BlobCallback) => cb(new Blob(['j'], { type: 'image/jpeg' })));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('desenha a foto reduzida com imageSmoothingQuality "high"', async () => {
    await prepararFoto(new Blob(['x'], { type: 'image/jpeg' }));
    expect(contextos).toHaveLength(1);
    expect(contextos[0].imageSmoothingQuality).toBe('high');
  });
});

describe('câmera do app: a captura sai em JPEG com qualidade 0,92', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('pede ao canvas image/jpeg com qualidade 0,92', async () => {
    const pedidos: unknown[] = [];
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ drawImage: () => {} }) as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb: BlobCallback, tipo?: string, qualidade?: unknown) => {
      pedidos.push([tipo, qualidade]);
      cb(new Blob(['x'], { type: 'image/jpeg' }));
    });
    Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', { configurable: true, get: () => 640 });
    Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', { configurable: true, get: () => 480 });
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => ({ getTracks: () => [] }) } });
    const aoCapturar = vi.fn();
    render(<CameraNivel onCapturar={aoCapturar} onFechar={() => {}} posicao="Frente" />);
    const botao = screen.getByRole('button', { name: /Tirar foto/ });
    await waitFor(() => expect(botao).toBeEnabled());
    fireEvent.click(botao);
    await waitFor(() => expect(aoCapturar).toHaveBeenCalledTimes(1));
    expect(pedidos).toEqual([['image/jpeg', 0.92]]);
  });
});
