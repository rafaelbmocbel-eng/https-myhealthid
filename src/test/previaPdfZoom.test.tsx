import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

// O pdfjs não roda no jsdom: um documento de duas páginas de mentira basta para a prévia desenhar as imagens.
vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: {},
  getDocument: () => ({
    promise: Promise.resolve({
      numPages: 2,
      getPage: async () => ({ getViewport: ({ scale }: { scale: number }) => ({ width: 100 * scale, height: 140 * scale }), render: () => ({ promise: Promise.resolve() }) }),
    }),
  }),
}));
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({ default: 'worker.js' }));

import PreviaPdfDialog from '@/components/dinamometria/PreviaPdfDialog';
import { limitarZoom, proximoZoom, rolagemAposZoom, ZOOM_MAX, ZOOM_MIN } from '@/lib/dinamometria/zoomPrevia';

// O Blob do jsdom não tem arrayBuffer(); a prévia só repassa os bytes ao pdfjs (que aqui é de mentira).
const arquivo = (nome = 'a.pdf') => ({ blob: { arrayBuffer: async () => new ArrayBuffer(8) } as unknown as Blob, nome });

async function abrir(a = arquivo()) {
  const r = render(<PreviaPdfDialog arquivo={a} titulo="Prévia · teste" onClose={() => {}} />);
  await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(2));
  return r;
}
const pct = () => screen.getByLabelText('Zoom atual').textContent;
const mais = () => screen.getByRole('button', { name: 'Aumentar zoom' }) as HTMLButtonElement;
const menos = () => screen.getByRole('button', { name: 'Diminuir zoom' }) as HTMLButtonElement;
const ajustar = () => screen.getByRole('button', { name: 'Ajustar à tela' }) as HTMLButtonElement;
const larguraDasPaginas = () => (screen.getByTestId('paginas-da-previa') as HTMLElement).style.width;
const rolador = () => screen.getByTestId('rolador-da-previa') as HTMLElement;
// O bloqueio de rolagem do diálogo (react-remove-scroll) lê changedTouches[0]; sem ele o jsdom acusa erro a cada toque.
const toques = (t: { clientX: number; clientY: number }[]) => ({ touches: t, changedTouches: t });

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AAAA');
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('prévia do PDF: contas do zoom', () => {
  it('o zoom fica entre 100% e 400%', () => {
    expect([ZOOM_MIN, ZOOM_MAX]).toEqual([1, 4]);
    expect(limitarZoom(0.3)).toBe(1);
    expect(limitarZoom(9)).toBe(4);
    expect(limitarZoom(2.2)).toBe(2.2);
  });

  it('os botões andam de 25% em 25%, mesmo vindo de um zoom quebrado feito com os dedos', () => {
    expect(proximoZoom(1, 1)).toBe(1.25);
    expect(proximoZoom(1.1, 1)).toBe(1.25);
    expect(proximoZoom(1.4, 1)).toBe(1.5);
    expect(proximoZoom(1.4, -1)).toBe(1.25);
    expect(proximoZoom(2, -1)).toBe(1.75);
    expect(proximoZoom(1.25, -1)).toBe(1);
    expect(proximoZoom(1, -1)).toBe(1);
    expect(proximoZoom(4, 1)).toBe(4);
    expect(proximoZoom(3.9, 1)).toBe(4);
    expect(proximoZoom(1.4999999999, 1)).toBe(1.75);
    expect(proximoZoom(1.5000000001, -1)).toBe(1.25);
  });

  it('a rolagem mantém parado o ponto que estava sob o dedo', () => {
    expect(rolagemAposZoom(0, 100, 1, 2)).toBe(100);
    expect(rolagemAposZoom(50, 100, 1, 2)).toBe(200);
    expect(rolagemAposZoom(200, 100, 2, 1)).toBe(50);
    expect(rolagemAposZoom(37, 80, 1.5, 1.5)).toBe(37);
  });
});

describe('prévia do PDF: zoom na tela', () => {
  it('abre em 100%, com os botões de zoom e as duas páginas', async () => {
    await abrir();
    expect(pct()).toBe('100%');
    expect(larguraDasPaginas()).toBe('100%');
    expect(menos().disabled).toBe(true);
    expect(mais().disabled).toBe(false);
    expect(ajustar().disabled).toBe(true);
    expect(screen.getByText(/Use \+ e − \(ou dois dedos\) para dar zoom/)).toBeTruthy();
  });

  it('+ aumenta de 25% em 25% até 400%, e as páginas acompanham', async () => {
    await abrir();
    fireEvent.click(mais());
    expect(pct()).toBe('125%');
    expect(larguraDasPaginas()).toBe('125%');
    expect(menos().disabled).toBe(false);
    expect(ajustar().disabled).toBe(false);
    for (let i = 0; i < 20; i++) if (!mais().disabled) fireEvent.click(mais());
    expect(pct()).toBe('400%');
    expect(larguraDasPaginas()).toBe('400%');
    expect(mais().disabled).toBe(true);
  });

  it('− diminui e para em 100%; "Ajustar à tela" volta direto para 100%', async () => {
    await abrir();
    for (let i = 0; i < 4; i++) fireEvent.click(mais());
    expect(pct()).toBe('200%');
    fireEvent.click(menos());
    expect(pct()).toBe('175%');
    fireEvent.click(ajustar());
    expect(pct()).toBe('100%');
    expect(larguraDasPaginas()).toBe('100%');
    expect(menos().disabled).toBe(true);
  });

  it('a área da prévia rola para os lados e para baixo (e deixa só o gesto de arrastar para o navegador)', async () => {
    await abrir();
    expect(rolador().className).toContain('overflow-auto');
    expect(rolador().style.touchAction).toBe('pan-x pan-y');
  });

  it('o zoom aproxima do centro da parte que está na tela', async () => {
    await abrir();
    const el = rolador();
    let esq = 50, topo = 0;
    Object.defineProperty(el, 'clientWidth', { value: 200, configurable: true });
    Object.defineProperty(el, 'clientHeight', { value: 400, configurable: true });
    Object.defineProperty(el, 'scrollLeft', { get: () => esq, set: (v: number) => { esq = v; }, configurable: true });
    Object.defineProperty(el, 'scrollTop', { get: () => topo, set: (v: number) => { topo = v; }, configurable: true });
    fireEvent.click(mais());
    // Centro da tela em (100, 200): 1 → 1,25 leva a rolagem de (50, 0) para ((50+100)·1,25−100, (0+200)·1,25−200).
    expect(esq).toBeCloseTo(87.5, 6);
    expect(topo).toBeCloseTo(50, 6);
  });

  it('Ctrl + roda do mouse dá zoom; a roda sozinha só rola', async () => {
    await abrir();
    fireEvent.wheel(rolador(), { deltaY: -100 });
    expect(pct()).toBe('100%');
    fireEvent.wheel(rolador(), { deltaY: -100, ctrlKey: true });
    expect(pct()).toBe('110%');
    fireEvent.wheel(rolador(), { deltaY: -100, ctrlKey: true });
    expect(pct()).toBe('121%');
    fireEvent.wheel(rolador(), { deltaY: 100, ctrlKey: true });
    expect(pct()).toBe('110%');
    for (let i = 0; i < 40; i++) fireEvent.wheel(rolador(), { deltaY: 100, ctrlKey: true });
    expect(pct()).toBe('100%');
  });

  it('a pinça com dois dedos acompanha a distância entre eles, de 100% a 400%', async () => {
    await abrir();
    const dedos = (a: number, b: number) => [{ clientX: a, clientY: 100 }, { clientX: b, clientY: 100 }];
    fireEvent.touchStart(rolador(), toques(dedos(100, 200)));
    fireEvent.touchMove(rolador(), toques(dedos(75, 225)));
    expect(pct()).toBe('150%');
    fireEvent.touchMove(rolador(), toques(dedos(0, 300)));
    expect(pct()).toBe('300%');
    fireEvent.touchMove(rolador(), toques(dedos(-400, 700)));
    expect(pct()).toBe('400%');
    fireEvent.touchMove(rolador(), toques(dedos(95, 105)));
    expect(pct()).toBe('100%');
  });

  it('a pinça mantém parado o ponto entre os dois dedos', async () => {
    await abrir();
    const el = rolador();
    let esq = 50, topo = 0;
    Object.defineProperty(el, 'scrollLeft', { get: () => esq, set: (v: number) => { esq = v; }, configurable: true });
    Object.defineProperty(el, 'scrollTop', { get: () => topo, set: (v: number) => { topo = v; }, configurable: true });
    const dedos = (a: number, b: number) => [{ clientX: a, clientY: 100 }, { clientX: b, clientY: 100 }];
    fireEvent.touchStart(el, toques(dedos(100, 200)));
    fireEvent.touchMove(el, toques(dedos(50, 250)));
    expect(pct()).toBe('200%');
    // Ponto entre os dedos em (150, 100): 1 → 2 leva a rolagem de (50, 0) para ((50+150)·2−150, (0+100)·2−100).
    expect(esq).toBeCloseTo(250, 6);
    expect(topo).toBeCloseTo(100, 6);
  });

  it('com um dedo só (rolar a página) o zoom não muda', async () => {
    await abrir();
    fireEvent.touchStart(rolador(), toques([{ clientX: 10, clientY: 10 }]));
    fireEvent.touchMove(rolador(), toques([{ clientX: 10, clientY: 300 }]));
    expect(pct()).toBe('100%');
  });

  it('largar um dos dedos encerra a pinça: o dedo que sobra não muda mais o zoom', async () => {
    await abrir();
    const dedos = (a: number, b: number) => [{ clientX: a, clientY: 100 }, { clientX: b, clientY: 100 }];
    fireEvent.touchStart(rolador(), toques(dedos(100, 200)));
    fireEvent.touchMove(rolador(), toques(dedos(50, 250)));
    expect(pct()).toBe('200%');
    fireEvent.touchEnd(rolador(), toques([{ clientX: 50, clientY: 100 }]));
    fireEvent.touchMove(rolador(), toques([{ clientX: 10, clientY: 100 }]));
    expect(pct()).toBe('200%');
  });

  it('abrir outro arquivo volta o zoom para 100%', async () => {
    const r = await abrir(arquivo('a.pdf'));
    fireEvent.click(mais());
    fireEvent.click(mais());
    expect(pct()).toBe('150%');
    r.rerender(<PreviaPdfDialog arquivo={arquivo('b.pdf')} titulo="Prévia · outro" onClose={() => {}} />);
    await waitFor(() => expect(pct()).toBe('100%'));
    expect(larguraDasPaginas()).toBe('100%');
  });
});
