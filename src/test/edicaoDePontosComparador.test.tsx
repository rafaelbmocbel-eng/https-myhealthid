import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import ComparadorFotos, { type FotoAnalisada } from '@/components/angular/ComparadorFotos';
import { OPCOES_ANALISE_PADRAO } from '@/lib/angular/analise';
import type { Ponto } from '@/lib/angular/medidas';

vi.mock('@/lib/angular/detector', () => ({ detectarPose: vi.fn().mockRejectedValue(new Error('offline')) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), warning: vi.fn(), success: vi.fn() } }));

// O jsdom não tem PointerEvent, DOMPoint nem a matriz do SVG. A conta é a identidade: o clique cai no ponto da foto de mesmo (x, y).
function prepararGestos() {
  class PointerEventFalso extends MouseEvent {
    pointerId: number;
    constructor(tipo: string, init: MouseEventInit & { pointerId?: number } = {}) { super(tipo, init); this.pointerId = init.pointerId ?? 1; }
  }
  vi.stubGlobal('PointerEvent', PointerEventFalso);
  vi.stubGlobal('DOMPoint', class { x: number; y: number; constructor(x = 0, y = 0) { this.x = x; this.y = y; } matrixTransform() { return { x: this.x, y: this.y }; } });
  (SVGElement.prototype as unknown as { getScreenCTM: () => unknown }).getScreenCTM = () => ({ inverse: () => ({}) });
  (Element.prototype as unknown as { setPointerCapture: () => void }).setPointerCapture = () => {};
}

const P = (x: number, y: number): Ponto => ({ x, y });
const foto = (pontos: FotoAnalisada['analise']['pontos']): FotoAnalisada => ({
  analise: { vista: 'frente', largura: 1200, altura: 1600, imagem: new Image(), pontos, giro: null, cmPorPx: null, opcoes: OPCOES_ANALISE_PADRAO },
  url: 'blob:foto',
});
// O cotovelo do braço e o da linha dos cotovelos estão no mesmo lugar, como o Automático deixa.
const PRE = foto({ ombros: [P(100, 100), P(300, 130)], cotovelos: [P(120, 400), P(300, 420)], 'braco-d': [P(110, 120), P(120, 400), P(125, 700)] });

const svgDaFoto = () => document.querySelector('svg[viewBox="0 0 1200 1600"]') as SVGSVGElement;
const alcas = () => Array.from(document.querySelectorAll('[data-ponto]')) as SVGGElement[];
const posicaoDaAlca = (id: string) => {
  const c = document.querySelector(`[data-ponto="${id}"] circle`)!;
  return { x: Number(c.getAttribute('cx')), y: Number(c.getAttribute('cy')) };
};
const alca = (id: string) => document.querySelector(`[data-ponto="${id}"]`) as SVGGElement;
function arrastar(id: string, para: Ponto) {
  const de = posicaoDaAlca(id);
  fireEvent.pointerDown(alca(id), { clientX: de.x, clientY: de.y, pointerId: 1 });
  fireEvent.pointerMove(svgDaFoto(), { clientX: para.x, clientY: para.y, pointerId: 1 });
  fireEvent.pointerUp(svgDaFoto(), { clientX: para.x, clientY: para.y, pointerId: 1 });
}
const escolher = (nome: string) => fireEvent.click(within(screen.getByRole('navigation', { name: 'Ferramentas de medida' })).getByRole('button', { name: nome }));
const abrirMarcar = () => { render(<ComparadorFotos vista="frente" atual={PRE} outra={PRE} />); fireEvent.click(screen.getByRole('tab', { name: 'Marcar' })); };

beforeEach(() => { prepararGestos(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

describe('comparador, modo Marcar: editar pontos', () => {
  it('40 arrastos seguidos movem o ponto pedido e nunca criam ponto', () => {
    abrirMarcar();
    const ids = alcas().map((g) => g.getAttribute('data-ponto')!);
    expect(ids.length).toBe(7);
    for (let n = 0; n < 40; n++) {
      const id = ids[n % ids.length];
      const de = posicaoDaAlca(id);
      const para = P(de.x + 25, de.y + 15);
      arrastar(id, para);
      expect(alcas()).toHaveLength(7);
      expect(posicaoDaAlca(id)).toEqual(para);
    }
  });

  it('com uma ferramenta vazia escolhida (marcando), as alças das outras medidas continuam tocáveis e arrastar uma não cria ponto', () => {
    abrirMarcar();
    escolher('Desnível da pelve');
    expect(screen.getByTestId('aviso-marcando')).toHaveTextContent('Marcando o ponto 1 de 2');
    expect(alcas()).toHaveLength(7);
    for (let n = 1; n <= 10; n++) arrastar('ombros:0', P(100 + n * 12, 100 + n * 7));
    expect(alcas()).toHaveLength(7);
    expect(posicaoDaAlca('ombros:0')).toEqual(P(100 + 10 * 12, 100 + 10 * 7));
    expect(screen.getByTestId('aviso-marcando')).toHaveTextContent('Marcando o ponto 1 de 2');
  });

  it('marcando, encostar num ponto existente e soltar sem mexer marca o ponto ali; no vazio também', () => {
    abrirMarcar();
    escolher('Desnível da pelve');
    const de = posicaoDaAlca('ombros:1');
    fireEvent.pointerDown(alca('ombros:1'), { clientX: de.x, clientY: de.y, pointerId: 1 });
    fireEvent.pointerUp(svgDaFoto(), { clientX: de.x, clientY: de.y, pointerId: 1 });
    expect(alcas()).toHaveLength(8);
    expect(screen.getByTestId('aviso-marcando')).toHaveTextContent('Marcando o ponto 2 de 2');
    fireEvent.pointerDown(svgDaFoto(), { clientX: 600, clientY: 800, pointerId: 1 });
    fireEvent.pointerUp(svgDaFoto(), { clientX: 600, clientY: 800, pointerId: 1 });
    expect(alcas()).toHaveLength(9);
    expect(screen.queryByTestId('aviso-marcando')).toBeNull();
    fireEvent.pointerDown(svgDaFoto(), { clientX: 700, clientY: 900, pointerId: 1 });
    fireEvent.pointerUp(svgDaFoto(), { clientX: 700, clientY: 900, pointerId: 1 });
    expect(alcas()).toHaveLength(9);
  });

  it('o cotovelo da linha dos cotovelos e o do braço, no mesmo lugar, andam juntos', () => {
    abrirMarcar();
    arrastar('cotovelos:0', P(140, 420));
    expect(posicaoDaAlca('cotovelos:0')).toEqual(P(140, 420));
    expect(posicaoDaAlca('braco-d:1')).toEqual(P(140, 420));
    expect(posicaoDaAlca('braco-d:0')).toEqual(P(110, 120));
  });

  it('arrastar com a ferramenta ativa completa não liga o marcar nem mostra o aviso', () => {
    abrirMarcar();
    escolher('Desnível dos ombros');
    arrastar('braco-d:2', P(130, 720));
    expect(screen.queryByTestId('aviso-marcando')).toBeNull();
    expect(alcas()).toHaveLength(7);
  });
});
