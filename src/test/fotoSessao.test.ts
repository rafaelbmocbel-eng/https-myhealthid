import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COLUNAS_DA_AMOSTRA, FRACAO_LISA_DANIFICADA, FRACAO_LISA_NO_FIM, LADO_MAX_FOTO, LINHAS_DA_AMOSTRA, TOLERANCIA_DE_COR, avaliarFotoAberta, dimensoesReduzidas, estadoDaAmostra, fracaoLisaNoFim, landmarksParaGuia, prepararFoto,
} from '@/lib/angular/fotoSessao';
import { avaliarEnquadramento, type Landmark } from '@/lib/angular/pose';
import { TEMPO_MAX_ABRIR_FOTO_MS, TempoEsgotadoAoAbrir } from '@/lib/angular/arquivoDeImagem';

describe('dimensoesReduzidas', () => {
  it('reduz o maior lado a 2000 px mantendo a proporção (valores à mão)', () => {
    expect(LADO_MAX_FOTO).toBe(2000);
    expect(dimensoesReduzidas(4000, 3000)).toEqual({ w: 2000, h: 1500, reduzir: true });
    expect(dimensoesReduzidas(3000, 4000)).toEqual({ w: 1500, h: 2000, reduzir: true });
    expect(dimensoesReduzidas(6000, 6000)).toEqual({ w: 2000, h: 2000, reduzir: true });
    expect(dimensoesReduzidas(3024, 4032)).toEqual({ w: 1500, h: 2000, reduzir: true });
  });

  it('foto que já cabe no limite não muda e nunca é ampliada', () => {
    expect(dimensoesReduzidas(2000, 1000)).toEqual({ w: 2000, h: 1000, reduzir: false });
    expect(dimensoesReduzidas(1999, 1000)).toEqual({ w: 1999, h: 1000, reduzir: false });
    expect(dimensoesReduzidas(640, 480)).toEqual({ w: 640, h: 480, reduzir: false });
  });

  it('nunca devolve lado zero e tolera medidas inválidas', () => {
    expect(dimensoesReduzidas(4001, 2)).toEqual({ w: 2000, h: 1, reduzir: true });
    expect(dimensoesReduzidas(0, 0).reduzir).toBe(false);
    expect(dimensoesReduzidas(-5, 3000).reduzir).toBe(false);
  });

  it('aceita outro limite', () => {
    expect(dimensoesReduzidas(1000, 500, 400)).toEqual({ w: 400, h: 200, reduzir: true });
  });
});

describe('prepararFoto', () => {
  let dims: Map<string, { w: number; h: number }>;
  let revogadas: string[];
  let criadas: number;
  let desenhos: unknown[][];
  let contextoIndisponivel: boolean;
  let blobNulo: boolean;
  let nuncaAbre: boolean;
  let desenhoFalha: boolean;

  beforeEach(() => {
    nuncaAbre = false;
    desenhoFalha = false;
    dims = new Map();
    revogadas = [];
    criadas = 0;
    desenhos = [];
    contextoIndisponivel = false;
    blobNulo = false;
    class ImagemFalsa {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 0;
      naturalHeight = 0;
      private endereco = '';
      get src() { return this.endereco; }
      set src(v: string) {
        this.endereco = v;
        if (nuncaAbre) return;
        queueMicrotask(() => {
          const d = dims.get(v);
          if (!d) { this.onerror?.(); return; }
          this.naturalWidth = d.w; this.naturalHeight = d.h;
          this.onload?.();
        });
      }
    }
    vi.stubGlobal('Image', ImagemFalsa);
    vi.stubGlobal('URL', Object.assign(URL, {
      createObjectURL: (b: Blob & { dims?: { w: number; h: number } }) => {
        const url = `blob:${++criadas}`;
        if (b.dims) dims.set(url, b.dims);
        return url;
      },
      revokeObjectURL: (u: string) => { revogadas.push(u); },
    }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => (contextoIndisponivel ? null : {
      imageSmoothingQuality: 'low', drawImage: (...a: unknown[]) => { if (desenhoFalha) throw new Error('canvas sem memória'); desenhos.push(a); },
    } as unknown as CanvasRenderingContext2D));
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function toBlob(this: HTMLCanvasElement, cb: BlobCallback) {
      if (blobNulo) { cb(null); return; }
      const b = new Blob(['jpeg'], { type: 'image/jpeg' }) as Blob & { dims?: { w: number; h: number } };
      b.dims = { w: this.width, h: this.height };
      cb(b);
    });
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  const arquivo = () => new Blob(['x'], { type: 'image/jpeg' });

  it('reduz uma foto de 12 MP para 2000 x 1500, desenha a original no canvas e revoga a URL da original', async () => {
    dims.set('blob:1', { w: 4000, h: 3000 });
    const f = await prepararFoto(arquivo());
    expect(desenhos).toHaveLength(1);
    expect(desenhos[0].slice(1)).toEqual([0, 0, 2000, 1500]);
    expect(f.w).toBe(2000);
    expect(f.h).toBe(1500);
    expect(f.url).toBe('blob:2');
    expect(f.img.naturalWidth).toBe(2000);
    expect(revogadas).toEqual(['blob:1']);
  });

  it('foto em retrato também fica com o maior lado em 2000 (1500 x 2000)', async () => {
    dims.set('blob:1', { w: 3024, h: 4032 });
    const f = await prepararFoto(arquivo());
    expect([f.w, f.h]).toEqual([1500, 2000]);
  });

  it('foto que já cabe fica como veio: sem canvas, sem revogar, com a mesma URL', async () => {
    dims.set('blob:1', { w: 1200, h: 1600 });
    const f = await prepararFoto(arquivo());
    expect(desenhos).toHaveLength(0);
    expect(revogadas).toEqual([]);
    expect(f.url).toBe('blob:1');
    expect([f.w, f.h]).toEqual([1200, 1600]);
  });

  it('arquivo que não é imagem legível: rejeita e revoga a URL criada', async () => {
    await expect(prepararFoto(arquivo())).rejects.toThrow();
    expect(revogadas).toEqual(['blob:1']);
  });

  it('sem canvas, fica com a foto como veio', async () => {
    dims.set('blob:1', { w: 4000, h: 3000 });
    contextoIndisponivel = true;
    const f = await prepararFoto(arquivo());
    expect(f.url).toBe('blob:1');
    expect([f.w, f.h]).toEqual([4000, 3000]);
    expect(revogadas).toEqual([]);
  });

  it('se o canvas não gera o JPEG, fica com a foto como veio', async () => {
    dims.set('blob:1', { w: 4000, h: 3000 });
    blobNulo = true;
    const f = await prepararFoto(arquivo());
    expect(f.url).toBe('blob:1');
    expect(revogadas).toEqual([]);
  });

  it('foto que nunca termina de abrir é recusada por tempo esgotado (20 s) e a URL criada é revogada', async () => {
    vi.useFakeTimers();
    try {
      nuncaAbre = true;
      let erro: unknown = null;
      let terminou = false;
      void prepararFoto(arquivo()).then(() => { terminou = true; }, (e: unknown) => { terminou = true; erro = e; });
      await vi.advanceTimersByTimeAsync(TEMPO_MAX_ABRIR_FOTO_MS - 1);
      expect(terminou).toBe(false);
      expect(revogadas).toEqual([]);
      await vi.advanceTimersByTimeAsync(1);
      expect(terminou).toBe(true);
      expect(erro).toBeInstanceOf(TempoEsgotadoAoAbrir);
      expect(revogadas).toEqual(['blob:1']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('foto que abre a tempo não deixa relógio pendurado nem recusa depois', async () => {
    vi.useFakeTimers();
    try {
      dims.set('blob:1', { w: 1200, h: 1600 });
      const f = await prepararFoto(arquivo());
      expect(f.url).toBe('blob:1');
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('se o canvas falha ao desenhar, a foto que já abriu fica como veio e a URL não é revogada', async () => {
    dims.set('blob:1', { w: 4000, h: 3000 });
    desenhoFalha = true;
    const resultado = await prepararFoto(arquivo()).then((x) => x, (e: unknown) => e);
    expect(resultado).not.toBeInstanceOf(Error);
    const f = resultado as Awaited<ReturnType<typeof prepararFoto>>;
    expect(f.url).toBe('blob:1');
    expect([f.w, f.h]).toEqual([4000, 3000]);
    expect(revogadas).toEqual([]);
  });

  it('se a versão reduzida não abre, fica com a original e revoga a reduzida', async () => {
    dims.set('blob:1', { w: 4000, h: 3000 });
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb: BlobCallback) => { cb(new Blob(['quebrado'], { type: 'image/jpeg' })); });
    const f = await prepararFoto(arquivo());
    expect(f.url).toBe('blob:1');
    expect(revogadas).toEqual(['blob:2']);
  });
});

describe('guia de enquadramento nas costas', () => {
  const ponto = (x: number, y: number, visibility = 0.9): Landmark => ({ x, y, visibility });
  // Corpo inteiro e centralizado, de costas: o nariz some (visibilidade 0,1) e as orelhas aparecem.
  const costas = (): Landmark[] => {
    const lm = Array.from({ length: 33 }, () => ponto(0.5, 0.5));
    lm[0] = ponto(0.5, 0.1, 0.1);
    lm[7] = ponto(0.46, 0.09); lm[8] = ponto(0.54, 0.09);
    lm[11] = ponto(0.4, 0.25); lm[12] = ponto(0.6, 0.25);
    lm[23] = ponto(0.45, 0.55); lm[24] = ponto(0.55, 0.55);
    lm[27] = ponto(0.46, 0.92); lm[28] = ponto(0.54, 0.92);
    return lm;
  };

  it('com o nariz visível devolve os mesmos pontos (a própria lista)', () => {
    const lm = costas();
    lm[0] = ponto(0.5, 0.1, 0.95);
    expect(landmarksParaGuia(lm)).toBe(lm);
  });

  it('sem nariz visível, a média das orelhas ocupa o lugar dele e a lista original não muda', () => {
    const lm = costas();
    const g = landmarksParaGuia(lm)!;
    expect(g).not.toBe(lm);
    expect(g[0].x).toBeCloseTo(0.5, 10);
    expect(g[0].y).toBeCloseTo(0.09, 10);
    expect(g[0].visibility).toBe(0.9);
    expect(lm[0]).toEqual({ x: 0.5, y: 0.1, visibility: 0.1 });
    expect(g[7]).toBe(lm[7]);
  });

  it('com uma orelha só usa essa orelha; sem orelhas usa os olhos; sem nada devolve a própria lista', () => {
    const umaOrelha = costas();
    umaOrelha[8] = ponto(0.54, 0.09, 0.2);
    expect(landmarksParaGuia(umaOrelha)![0]).toEqual({ x: 0.46, y: 0.09, visibility: 0.9 });

    const olhos = costas();
    olhos[7] = ponto(0.46, 0.09, 0.1); olhos[8] = ponto(0.54, 0.09, 0.1);
    olhos[2] = ponto(0.48, 0.1, 0.8); olhos[5] = ponto(0.52, 0.12, 0.7);
    const g = landmarksParaGuia(olhos)![0];
    expect(g.x).toBeCloseTo(0.5, 10);
    expect(g.y).toBeCloseTo(0.11, 10);
    expect(g.visibility).toBe(0.7);

    const nada = costas();
    for (const i of [2, 5, 7, 8]) nada[i] = ponto(0.5, 0.1, 0.1);
    expect(landmarksParaGuia(nada)).toBe(nada);
    expect(landmarksParaGuia(null)).toBeNull();
  });

  it('o guia acende nas costas mesmo sem o nariz (o que o guia sem ajuste não faz)', () => {
    expect(avaliarEnquadramento(landmarksParaGuia(costas()))).toEqual({ ok: true, mensagem: 'Enquadramento bom. Pode fotografar.' });
  });

  // Cabelo cobrindo as orelhas e o modelo sem enxergar nariz, olhos nem orelhas: o corpo continua inteiro no quadro.
  const costasSemCabeca = (): Landmark[] => {
    const lm = costas();
    for (const i of [0, 2, 5, 7, 8]) lm[i] = ponto(0.5, 0.1, 0.1);
    return lm;
  };

  it('sem nariz, olhos nem orelhas visíveis, o guia usa os ombros como referência e não manda afastar com o corpo inteiro enquadrado', () => {
    const g = avaliarEnquadramento(landmarksParaGuia(costasSemCabeca()));
    expect(g.mensagem).not.toMatch(/Afaste-se/);
    expect(g).toEqual({ ok: true, mensagem: 'Enquadramento bom. Pode fotografar.' });
  });

  it('sem cabeça visível, o guia ainda avisa de corpo pequeno, pés cortados, cabeça cortada e fora do centro', () => {
    const pequeno = costasSemCabeca();
    for (const i of [11, 12]) pequeno[i] = ponto(i === 11 ? 0.4 : 0.6, 0.5);
    for (const i of [27, 28]) pequeno[i] = ponto(i === 27 ? 0.46 : 0.54, 0.7);
    expect(avaliarEnquadramento(landmarksParaGuia(pequeno)).mensagem).toMatch(/Aproxime-se/);

    const pesCortados = costasSemCabeca();
    pesCortados[27] = ponto(0.46, 0.995); pesCortados[28] = ponto(0.54, 0.995);
    expect(avaliarEnquadramento(landmarksParaGuia(pesCortados))).toMatchObject({ ok: false, mensagem: expect.stringMatching(/Afaste-se.*pés/) });

    const cabecaCortada = costasSemCabeca();
    for (const i of [11, 12]) cabecaCortada[i] = ponto(i === 11 ? 0.4 : 0.6, 0.08);
    expect(avaliarEnquadramento(landmarksParaGuia(cabecaCortada))).toMatchObject({ ok: false, mensagem: expect.stringMatching(/Afaste-se.*cabeça/) });

    const descentrado = costasSemCabeca();
    for (const i of [11, 12, 23, 24]) descentrado[i] = ponto(0.8, descentrado[i].y);
    expect(avaliarEnquadramento(landmarksParaGuia(descentrado)).mensagem).toMatch(/Centralize/);
  });

  it('sem cabeça e sem ombros visíveis o guia não opina "afaste-se": pede o corpo no centro do quadro', () => {
    const lm = costasSemCabeca();
    lm[11] = ponto(0.4, 0.25, 0.1); lm[12] = ponto(0.6, 0.25, 0.1);
    const g = avaliarEnquadramento(landmarksParaGuia(lm));
    expect(g.ok).toBe(false);
    expect(g.mensagem).not.toMatch(/Afaste-se/);
    expect(g.mensagem).toMatch(/cabeça nem os ombros/);
  });

  it('pés fora do quadro continuam pedindo para afastar mesmo sem cabeça', () => {
    const lm = costasSemCabeca();
    lm[27] = ponto(0.46, 0.92, 0.1); lm[28] = ponto(0.54, 0.92, 0.1);
    expect(avaliarEnquadramento(landmarksParaGuia(lm)).mensagem).toMatch(/Afaste-se: o corpo precisa aparecer inteiro/);
  });

  it('as outras mensagens do guia continuam: pés cortados e corpo pequeno', () => {
    const cortado = costas();
    cortado[27] = ponto(0.46, 0.995); cortado[28] = ponto(0.54, 0.995);
    expect(avaliarEnquadramento(landmarksParaGuia(cortado)).ok).toBe(false);
    const pequeno = costas();
    pequeno[27] = ponto(0.46, 0.5); pequeno[28] = ponto(0.54, 0.5);
    expect(avaliarEnquadramento(landmarksParaGuia(pequeno)).mensagem).toMatch(/Aproxime-se/);
  });
});


describe('foto que abriu mas veio pela metade (faixa lisa embaixo)', () => {
  // Imagem de `l` linhas por `c` colunas; `cor(linha, coluna)` devolve [r, g, b].
  const imagem = (c: number, l: number, cor: (linha: number, coluna: number) => [number, number, number]) => {
    const px = new Uint8ClampedArray(c * l * 4);
    for (let y = 0; y < l; y++) for (let x = 0; x < c; x++) { const [r, g, b] = cor(y, x); px.set([r, g, b, 255], (y * c + x) * 4); }
    return px;
  };
  // Cada pixel diferente de todos os vizinhos: nenhuma linha é lisa.
  const ruido = (y: number, x: number): [number, number, number] => [(x * 53 + y * 17) % 256, (x * 29 + y * 71) % 256, (x * 97 + y * 13) % 256];

  it('as constantes da amostra e do critério', () => {
    expect([COLUNAS_DA_AMOSTRA, LINHAS_DA_AMOSTRA, TOLERANCIA_DE_COR, FRACAO_LISA_NO_FIM, FRACAO_LISA_DANIFICADA]).toEqual([32, 64, 3, 0.25, 0.9]);
  });

  it('imagem toda de uma cor (arquivo danificado, tudo cinza): 100% lisa e é recusada como danificada', () => {
    const px = imagem(8, 8, () => [128, 128, 128]);
    expect(fracaoLisaNoFim(px, 8, 8)).toBe(1);
    expect(estadoDaAmostra(px, 8, 8)).toBe('danificada');
  });

  it('metade de baixo preta (arquivo cortado): 50% e parece incompleta, mas entra com aviso', () => {
    const px = imagem(8, 8, (y, x) => (y < 4 ? ruido(y, x) : [0, 0, 0]));
    expect(fracaoLisaNoFim(px, 8, 8)).toBe(0.5);
    expect(estadoDaAmostra(px, 8, 8)).toBe('incompleta');
  });

  it('foto comum, sem faixa lisa: 0 e normal', () => {
    const px = imagem(8, 8, ruido);
    expect(fracaoLisaNoFim(px, 8, 8)).toBe(0);
    expect(estadoDaAmostra(px, 8, 8)).toBe('normal');
  });

  it('o limite do aviso é de 25% da altura: 16 de 64 linhas avisam, 15 não', () => {
    const com = (lisas: number) => imagem(4, 64, (y, x) => (y >= 64 - lisas ? [0, 0, 0] : ruido(y, x)));
    expect(estadoDaAmostra(com(16), 4, 64)).toBe('incompleta');
    expect(fracaoLisaNoFim(com(16), 4, 64)).toBe(0.25);
    expect(estadoDaAmostra(com(15), 4, 64)).toBe('normal');
  });

  it('o limite da recusa é de 90% da altura: 9 de 10 linhas recusam, 8 só avisam', () => {
    const com = (lisas: number) => imagem(4, 10, (y, x) => (y >= 10 - lisas ? [0, 0, 0] : ruido(y, x)));
    expect(fracaoLisaNoFim(com(9), 4, 10)).toBe(0.9);
    expect(estadoDaAmostra(com(9), 4, 10)).toBe('danificada');
    expect(estadoDaAmostra(com(8), 4, 10)).toBe('incompleta');
  });

  it('no tamanho real da amostra, 58 de 64 linhas lisas recusam e 57 só avisam', () => {
    const com = (lisas: number) => imagem(COLUNAS_DA_AMOSTRA, LINHAS_DA_AMOSTRA, (y, x) => (y >= LINHAS_DA_AMOSTRA - lisas ? [0, 0, 0] : ruido(y, x)));
    expect(estadoDaAmostra(com(58))).toBe('danificada');
    expect(estadoDaAmostra(com(57))).toBe('incompleta');
  });

  it('parede lisa e grande embaixo de uma foto real (60% da altura) só avisa, não recusa', () => {
    const px = imagem(8, 10, (y, x) => (y >= 4 ? [230, 230, 230] : ruido(y, x)));
    expect(fracaoLisaNoFim(px, 8, 10)).toBe(0.6);
    expect(estadoDaAmostra(px, 8, 10)).toBe('incompleta');
  });

  it('uma linha com um pixel diferente interrompe a faixa', () => {
    const px = imagem(8, 8, (y, x) => (y === 6 && x === 3 ? [200, 0, 0] : y < 4 ? ruido(y, x) : [10, 10, 10]));
    // Só a última linha (7) é lisa; a linha 6 tem um pixel de outra cor.
    expect(fracaoLisaNoFim(px, 8, 8)).toBe(1 / 8);
    expect(estadoDaAmostra(px, 8, 8)).toBe('normal');
  });

  it('a tolerância é de 3 por canal: 3 ainda é a mesma cor, 4 já não é', () => {
    const lisa = (dif: number) => imagem(8, 8, (y, x) => (y < 4 ? ruido(y, x) : x === 5 ? [100 + dif, 100, 100] : [100, 100, 100]));
    expect(fracaoLisaNoFim(lisa(3), 8, 8)).toBe(0.5);
    expect(fracaoLisaNoFim(lisa(4), 8, 8)).toBe(0);
  });

  it('a tolerância vale para cada canal separadamente (verde e azul também)', () => {
    const px = (canal: 0 | 1 | 2, dif: number) => imagem(8, 8, (y, x) => {
      if (y < 4) return ruido(y, x);
      const c: [number, number, number] = [100, 100, 100];
      if (x === 2) c[canal] += dif;
      return c;
    });
    for (const canal of [0, 1, 2] as const) {
      expect(fracaoLisaNoFim(px(canal, 3), 8, 8)).toBe(0.5);
      expect(fracaoLisaNoFim(px(canal, 4), 8, 8)).toBe(0);
    }
  });

  it('só conta como faixa a cor igual à da última linha: um fundo liso de outra cor por cima não entra', () => {
    const px = imagem(8, 8, (y) => (y >= 6 ? [0, 0, 0] : y >= 3 ? [255, 255, 255] : [(y * 80) % 256, 10, 200]));
    expect(fracaoLisaNoFim(px, 8, 8)).toBe(2 / 8);
  });

  it('entradas vazias ou curtas não dão aviso', () => {
    expect(fracaoLisaNoFim(new Uint8ClampedArray(0), 8, 8)).toBe(0);
    expect(fracaoLisaNoFim(new Uint8ClampedArray(16), 8, 8)).toBe(0);
    expect(fracaoLisaNoFim(new Uint8ClampedArray(64), 0, 4)).toBe(0);
    expect(fracaoLisaNoFim(new Uint8ClampedArray(64), 4, 0)).toBe(0);
    expect(estadoDaAmostra(new Uint8ClampedArray(0))).toBe('normal');
  });

  describe('avaliarFotoAberta (amostra no canvas)', () => {
    afterEach(() => { vi.restoreAllMocks(); });
    const amostra = (data: Uint8ClampedArray, extra: { semContexto?: boolean; falha?: boolean } = {}) => {
      const desenhos: unknown[][] = [];
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => (extra.semContexto ? null : {
        drawImage: (...a: unknown[]) => { desenhos.push(a); },
        getImageData: () => { if (extra.falha) throw new Error('canvas sujo'); return { data } as ImageData; },
      } as unknown as CanvasRenderingContext2D));
      return desenhos;
    };

    it('desenha a foto numa amostra de 32 x 64 e diz "incompleta" quando a faixa de baixo é lisa', () => {
      const img = document.createElement('img');
      const desenhos = amostra(imagem(COLUNAS_DA_AMOSTRA, LINHAS_DA_AMOSTRA, (y, x) => (y < 32 ? ruido(y, x) : [0, 0, 0])));
      expect(avaliarFotoAberta(img)).toBe('incompleta');
      expect(desenhos).toHaveLength(1);
      expect(desenhos[0]).toEqual([img, 0, 0, 32, 64]);
    });

    it('foto toda lisa (JPEG danificado que abre cinza) é "danificada"', () => {
      amostra(imagem(COLUNAS_DA_AMOSTRA, LINHAS_DA_AMOSTRA, () => [128, 128, 128]));
      expect(avaliarFotoAberta(document.createElement('img'))).toBe('danificada');
    });

    it('foto comum é normal', () => {
      amostra(imagem(COLUNAS_DA_AMOSTRA, LINHAS_DA_AMOSTRA, ruido));
      expect(avaliarFotoAberta(document.createElement('img'))).toBe('normal');
    });

    it('sem canvas ou com o navegador recusando ler os pixels, não opina (normal)', () => {
      amostra(new Uint8ClampedArray(0), { semContexto: true });
      expect(avaliarFotoAberta(document.createElement('img'))).toBe('normal');
      vi.restoreAllMocks();
      amostra(imagem(COLUNAS_DA_AMOSTRA, LINHAS_DA_AMOSTRA, () => [0, 0, 0]), { falha: true });
      expect(avaliarFotoAberta(document.createElement('img'))).toBe('normal');
    });
  });
});
