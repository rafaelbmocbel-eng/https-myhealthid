import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dimensoesReduzidas, fracaoLisaNoFim, prepararFoto } from '@/lib/angular/fotoSessao';
import { TEMPO_MAX_ABRIR_FOTO_MS, TempoEsgotadoAoAbrir } from '@/lib/angular/arquivoDeImagem';

// Detalhes de `fotoSessao` que os outros testes não pegavam: o arredondamento da redução, o recorte da amostra e o que o preparo faz
// com o canvas (qualidade do JPEG) e com a foto que nunca termina de abrir.

describe('dimensoesReduzidas: arredondamento', () => {
  it('arredonda para o inteiro mais próximo (1500,5 vira 1501, não 1500)', () => {
    expect(dimensoesReduzidas(4000, 3001)).toEqual({ w: 2000, h: 1501, reduzir: true });
    expect(dimensoesReduzidas(3001, 4000)).toEqual({ w: 1501, h: 2000, reduzir: true });
  });
});

describe('fracaoLisaNoFim: bordas da amostra', () => {
  const imagem = (c: number, l: number, cor: (linha: number, coluna: number) => [number, number, number]) => {
    const px = new Uint8ClampedArray(c * l * 4);
    for (let y = 0; y < l; y++) for (let x = 0; x < c; x++) { const [r, g, b] = cor(y, x); px.set([r, g, b, 255], (y * c + x) * 4); }
    return px;
  };
  const ruido = (y: number, x: number): [number, number, number] => [(x * 53 + y * 17) % 256, (x * 29 + y * 71) % 256, (x * 97 + y * 13) % 256];

  it('a última coluna conta: uma faixa de baixo que só difere na última coluna NÃO é lisa', () => {
    const px = imagem(8, 8, (y, x) => (y < 4 ? ruido(y, x) : (x === 7 ? [255, 0, 0] : [0, 0, 0])));
    expect(fracaoLisaNoFim(px, 8, 8)).toBe(0);
  });

  it('amostra menor que colunas x linhas x 4 é rejeitada (0), mesmo quando o que sobrou é todo liso', () => {
    const completo = imagem(8, 8, () => [0, 0, 0]);
    expect(fracaoLisaNoFim(completo, 8, 8)).toBe(1);
    expect(fracaoLisaNoFim(completo.subarray(0, completo.length - 1), 8, 8)).toBe(0);
  });
});

describe('prepararFoto: canvas e tempo limite', () => {
  let dims: Map<string, { w: number; h: number }>;
  let imagens: { src: string }[];
  let qualidades: unknown[];
  let nuncaAbre: boolean;

  beforeEach(() => {
    dims = new Map();
    imagens = [];
    qualidades = [];
    nuncaAbre = false;
    class ImagemFalsa {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 0;
      naturalHeight = 0;
      private endereco = '';
      constructor() { imagens.push(this); }
      get src() { return this.endereco; }
      set src(v: string) {
        this.endereco = v;
        if (nuncaAbre || v === '') return;
        queueMicrotask(() => {
          const d = dims.get(v);
          if (!d) { this.onerror?.(); return; }
          this.naturalWidth = d.w; this.naturalHeight = d.h;
          this.onload?.();
        });
      }
    }
    let n = 0;
    vi.stubGlobal('Image', ImagemFalsa);
    vi.stubGlobal('URL', Object.assign(URL, {
      createObjectURL: (b: Blob & { dims?: { w: number; h: number } }) => { const u = `blob:${++n}`; if (b.dims) dims.set(u, b.dims); return u; },
      revokeObjectURL: () => {},
    }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ imageSmoothingQuality: 'low', drawImage: () => {} }) as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function toBlob(this: HTMLCanvasElement, cb: BlobCallback, tipo?: string, qualidade?: unknown) {
      qualidades.push([tipo, qualidade]);
      const b = new Blob(['jpeg'], { type: 'image/jpeg' }) as Blob & { dims?: { w: number; h: number } };
      b.dims = { w: this.width, h: this.height };
      cb(b);
    });
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('a foto reduzida sai em JPEG com qualidade 0,92', async () => {
    dims.set('blob:1', { w: 4000, h: 3000 });
    await prepararFoto(new Blob(['x'], { type: 'image/jpeg' }));
    expect(qualidades).toEqual([['image/jpeg', 0.92]]);
  });

  it('foto que demorou além do limite é abandonada (o src da imagem é esvaziado) e a espera rejeita com TempoEsgotadoAoAbrir', async () => {
    vi.useFakeTimers();
    nuncaAbre = true;
    const espera = prepararFoto(new Blob(['x'], { type: 'image/jpeg' })).then(() => null, (e: unknown) => e);
    await vi.advanceTimersByTimeAsync(TEMPO_MAX_ABRIR_FOTO_MS);
    expect(await espera).toBeInstanceOf(TempoEsgotadoAoAbrir);
    expect(imagens).toHaveLength(1);
    expect(imagens[0].src).toBe('');
  });
});
