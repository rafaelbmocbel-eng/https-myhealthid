import { useMemo } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { EditorDaFoto } from '@/components/angular/EditorDaFoto';
import { useVisaoDaFoto } from '@/hooks/useVisaoDaFoto';
import { resumoDoItem, useSessaoPostural, type AcoesDaSessao, type EstadoSessao, type FotoDaPosicao } from '@/hooks/useSessaoPostural';
import { ESTILO_PADRAO } from '@/lib/angular/estilo';
import { medidasDaVista, type Ponto } from '@/lib/angular/medidas';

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

const POSICAO = 'frente' as const;
const P = (x: number, y: number): Ponto => ({ x, y });
const disponiveis = medidasDaVista('frente');

const vivo: { estado: EstadoSessao; acoes: AcoesDaSessao } = {} as never;

function Anfitriao() {
  const { estado, acoes } = useSessaoPostural();
  vivo.estado = estado; vivo.acoes = acoes;
  const visao = useVisaoDaFoto();
  const item = estado.itens[POSICAO];
  const medidaAtiva = useMemo(() => disponiveis.find((m) => m.id === item.ativa) ?? disponiveis[0], [item.ativa]);
  if (!item.foto) return null;
  const resumo = resumoDoItem(item, POSICAO, estado.compassoRef, estado.unidadePrumo);
  return (
    <EditorDaFoto posicao={POSICAO} foto={item.foto} item={item} resumo={resumo} disponiveis={disponiveis} medidaAtiva={medidaAtiva} acoes={acoes}
      estilo={ESTILO_PADRAO} aoMudarEstilo={() => undefined} visao={visao} baixando={false} aoBaixar={() => undefined} />
  );
}

const svg = () => document.querySelector('svg[viewBox="0 0 1000 1500"]') as SVGSVGElement;
const pontosDoEstado = () => vivo.estado.itens[POSICAO].pontos;
const alca = (medida: string, indice: number) => document.querySelector(`[data-ponto="${medida}:${indice}"]`) as SVGGElement;
const estimada = (medida: string, indice: number) => alca(medida, indice).getAttribute('data-estimado') === 'sim';
const bolinhaDaFerramenta = (nome: string) => screen.getByRole('button', { name: nome }).querySelector('[data-estado]')?.getAttribute('data-estado') ?? null;

function tocarNaAlca(medida: string, indice: number) {
  const p = pontosDoEstado()[medida][indice];
  fireEvent.pointerDown(alca(medida, indice), { clientX: p.x, clientY: p.y, pointerId: 1 });
  fireEvent.pointerUp(svg(), { clientX: p.x, clientY: p.y, pointerId: 1 });
}
function arrastarAlca(medida: string, indice: number, para: Ponto) {
  const p = pontosDoEstado()[medida][indice];
  fireEvent.pointerDown(alca(medida, indice), { clientX: p.x, clientY: p.y, pointerId: 1 });
  fireEvent.pointerMove(svg(), { clientX: (p.x + para.x) / 2, clientY: (p.y + para.y) / 2, pointerId: 1 });
  fireEvent.pointerMove(svg(), { clientX: para.x, clientY: para.y, pointerId: 1 });
  fireEvent.pointerUp(svg(), { clientX: para.x, clientY: para.y, pointerId: 1 });
}

/** O Automático da frente: ombros pelo contorno e a pelve como estimativa, com a pelve na ferramenta ativa. */
function sugestaoDaFrente() {
  const foto: FotoDaPosicao = { url: 'blob:frente', w: 1000, h: 1500, img: document.createElement('img') };
  act(() => { vivo.acoes.definirFoto(POSICAO, foto); });
  act(() => {
    vivo.acoes.aplicarSugestao({
      posicao: POSICAO, img: foto.img, modo: 'todas', ativar: 'pelve', pelaSilhueta: ['ombros'],
      pontos: { ombros: [P(300, 400), P(700, 410)], pelve: [P(330, 900), P(670, 900)] },
    });
  });
}

beforeEach(() => { prepararGestos(); URL.revokeObjectURL = () => undefined; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('pelve estimada na tela: alças ocas, orientação e número só depois de conferir', () => {
  it('recém sugerida: alças ocas, etiqueta na reta, bolinha âmbar na ferramenta e a orientação do que fazer', () => {
    render(<Anfitriao />);
    sugestaoDaFrente();
    expect(estimada('pelve', 0)).toBe(true);
    expect(estimada('pelve', 1)).toBe(true);
    expect(estimada('ombros', 0)).toBe(false);
    expect(screen.getByText('Pelve: arraste até a crista')).toBeTruthy();
    expect(bolinhaDaFerramenta('Desnível da pelve')).toBe('a-conferir');
    expect(bolinhaDaFerramenta('Desnível dos ombros')).toBe('feita');
    expect(screen.getByText(/Os 2 pontos são só um ponto de partida, estimado pelo modelo\./)).toBeTruthy();
    expect(screen.getByText(/até a crista ilíaca; o número só aparece depois\./)).toBeTruthy();
    expect(screen.queryByText(/Medida completa/)).toBeNull();
  });

  it('tocar na alça sem arrastar não confere o ponto', () => {
    render(<Anfitriao />);
    sugestaoDaFrente();
    tocarNaAlca('pelve', 0);
    expect(estimada('pelve', 0)).toBe(true);
    expect(vivo.estado.itens[POSICAO].conferidos.pelve).toBeUndefined();
  });

  it('arrastar um ponto o torna sólido e a orientação passa a pedir só o outro; o número ainda não aparece', () => {
    render(<Anfitriao />);
    sugestaoDaFrente();
    arrastarAlca('pelve', 0, P(340, 880));
    expect(estimada('pelve', 0)).toBe(false);
    expect(estimada('pelve', 1)).toBe(true);
    expect(screen.getByText(/Falta conferir 1 ponto: ele ainda é só a estimativa do modelo\./)).toBeTruthy();
    expect(screen.getByText(/Arraste o ponto até a crista ilíaca/)).toBeTruthy();
    expect(screen.getByText('Pelve: arraste até a crista')).toBeTruthy();
    expect(bolinhaDaFerramenta('Desnível da pelve')).toBe('a-conferir');
  });

  it('com os dois pontos levados à crista, a estimativa some: bolinha verde, orientação de medida completa e o ângulo na reta', () => {
    render(<Anfitriao />);
    sugestaoDaFrente();
    arrastarAlca('pelve', 0, P(340, 880));
    arrastarAlca('pelve', 1, P(660, 900));
    expect(estimada('pelve', 0)).toBe(false);
    expect(estimada('pelve', 1)).toBe(false);
    expect(screen.queryByText('Pelve: arraste até a crista')).toBeNull();
    expect(screen.getByText(/Medida completa\. Arraste um ponto para ajustar\./)).toBeTruthy();
    expect(bolinhaDaFerramenta('Desnível da pelve')).toBe('feita');
    // Queda de 20 px em 320 px de largura: 3,6°.
    expect(screen.getAllByText(/3,6/).length).toBeGreaterThan(0);
  });

  it('arrastar o ombro não mexe na conferência da pelve', () => {
    render(<Anfitriao />);
    sugestaoDaFrente();
    arrastarAlca('ombros', 0, P(300, 395));
    expect(estimada('pelve', 0)).toBe(true);
    expect(estimada('pelve', 1)).toBe(true);
    expect(vivo.estado.itens[POSICAO].ajustadas).toEqual(['ombros']);
  });

  it('limpar a pelve tira a estimativa; marcar de novo à mão não vem com alça oca', () => {
    render(<Anfitriao />);
    sugestaoDaFrente();
    act(() => { vivo.acoes.limpar(POSICAO, 'pelve'); });
    expect(document.querySelector('[data-ponto^="pelve:"]')).toBeNull();
    expect(screen.queryByText('Pelve: arraste até a crista')).toBeNull();
    act(() => { vivo.acoes.marcar(POSICAO, 'pelve', P(320, 905)); });
    expect(estimada('pelve', 0)).toBe(false);
  });
});
