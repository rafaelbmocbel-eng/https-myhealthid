import { useMemo } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { EditorDaFoto } from '@/components/angular/EditorDaFoto';
import { useVisaoDaFoto } from '@/hooks/useVisaoDaFoto';
import { resumoDoItem, useSessaoPostural, type AcoesDaSessao, type EstadoSessao, type FotoDaPosicao } from '@/hooks/useSessaoPostural';
import { ESTILO_PADRAO } from '@/lib/angular/estilo';
import { medidasDaVista, type Medida, type Ponto } from '@/lib/angular/medidas';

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

const POSICAO = 'perfil_d' as const;
const P = (x: number, y: number): Ponto => ({ x, y });
const disponiveis = medidasDaVista('perfil');
const nomeDe = (id: string) => disponiveis.find((m: Medida) => m.id === id)!.nome;

// O estado real da sessão (o mesmo reducer da tela) dentro do editor de verdade.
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
const totalDePontos = () => Object.values(pontosDoEstado()).reduce((n, l) => n + l.length, 0);
const ativa = () => vivo.estado.itens[POSICAO].ativa;
const alca = (medida: string, indice: number) => document.querySelector(`[data-ponto="${medida}:${indice}"]`) as SVGGElement;
const todasAsAlcas = () => Array.from(document.querySelectorAll('[data-ponto]')).map((g) => g.getAttribute('data-ponto')!);

function tocarNoVazio(x: number, y: number) {
  fireEvent.pointerDown(svg(), { clientX: x, clientY: y, pointerId: 1 });
  fireEvent.pointerUp(svg(), { clientX: x, clientY: y, pointerId: 1 });
}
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
const escolherFerramenta = (id: string) => fireEvent.click(screen.getByRole('button', { name: nomeDe(id) }));

/**
 * O que o Automático deixa no Perfil: a orelha do ângulo craniovertebral SEM o C7 (1 de 2 pontos), o ombro da protração e do tronco
 * empilhados no mesmo lugar, e um cotovelo completo. A medida ativa é a protração (a primeira completa).
 */
function perfilComOCvaIncompleto() {
  const foto: FotoDaPosicao = { url: 'blob:perfil', w: 1000, h: 1500, img: document.createElement('img') };
  act(() => { vivo.acoes.definirFoto(POSICAO, foto); });
  act(() => {
    vivo.acoes.aplicarSugestao({
      posicao: POSICAO, img: foto.img, modo: 'todas', ativar: 'protracao-ombro',
      pontos: {
        cva: [P(480, 300)],
        'protracao-ombro': [P(500, 420), P(470, 330)],
        'tronco-perfil': [P(500, 420), P(520, 900)],
        'cotovelo-perfil': [P(560, 600), P(540, 760), P(520, 900)],
        'pelve-perfil': [P(510, 880), P(520, 1000)],
      },
    });
  });
}

beforeEach(() => { prepararGestos(); URL.revokeObjectURL = () => undefined; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('editar pontos da foto: arrastar nunca cria ponto', () => {
  it('depois do Automático nenhuma ferramenta incompleta fica ativa, nem a orelha do CVA sozinha', () => {
    render(<Anfitriao />);
    perfilComOCvaIncompleto();
    expect(ativa()).toBe('protracao-ombro');
    expect(screen.queryByTestId('aviso-marcando')).toBeNull();
  });

  it('a área de toque tem 20 px na medida ativa e 16 px nas outras (medida na tela, não na foto)', () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    const caixa = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ width: 500, height: 750, x: 0, y: 0, top: 0, left: 0, right: 500, bottom: 750, toJSON: () => ({}) });
    render(<Anfitriao />);
    perfilComOCvaIncompleto();
    const areaDeToque = (medida: string, indice: number) => Number(alca(medida, indice).querySelector('circle')!.getAttribute('r'));
    // A foto tem 1000 de largura e aparece com 500 px: 1 px de tela vale 2 unidades da foto.
    expect(areaDeToque('protracao-ombro', 0)).toBe(40);
    expect(areaDeToque('tronco-perfil', 1)).toBe(32);
    caixa.mockRestore();
  });

  it('40 arrastos seguidos, passando pela orelha do CVA (1 de 2), movem o ponto pedido e nunca criam ponto', () => {
    render(<Anfitriao />);
    perfilComOCvaIncompleto();
    const antes = totalDePontos();
    const alvos = todasAsAlcas().map((a) => { const [m, i] = a.split(':'); return { m, i: Number(i) }; });
    expect(alvos.some((a) => a.m === 'cva')).toBe(true);
    for (let n = 0; n < 40; n++) {
      const { m, i } = alvos[n % alvos.length];
      const de = pontosDoEstado()[m][i];
      const para = P(de.x + 30, de.y + 20);
      arrastarAlca(m, i, para);
      expect(totalDePontos()).toBe(antes);
      expect(pontosDoEstado()[m][i]).toEqual(para);
      expect(screen.queryByTestId('aviso-marcando')).toBeNull();
    }
    expect(pontosDoEstado().cva).toHaveLength(1);
  });

  it('arrastar a orelha do CVA incompleto não a torna a ferramenta ativa; o toque no vazio seguinte não cria o C7', () => {
    render(<Anfitriao />);
    perfilComOCvaIncompleto();
    arrastarAlca('cva', 0, P(490, 310));
    expect(ativa()).toBe('protracao-ombro');
    tocarNoVazio(200, 200);
    expect(pontosDoEstado().cva).toHaveLength(1);
    expect(totalDePontos()).toBe(10);
  });

  it('arrastar o ponto de uma medida completa de outra ferramenta a torna a ativa, e continua sem criar ponto', () => {
    render(<Anfitriao />);
    perfilComOCvaIncompleto();
    arrastarAlca('cotovelo-perfil', 1, P(600, 780));
    expect(ativa()).toBe('cotovelo-perfil');
    tocarNoVazio(200, 200);
    expect(totalDePontos()).toBe(10);
  });

  it('toque no vazio e toque sobre um ponto existente, com tudo completo, não criam ponto', () => {
    render(<Anfitriao />);
    perfilComOCvaIncompleto();
    tocarNoVazio(100, 100);
    tocarNaAlca('pelve-perfil', 1);
    tocarNaAlca('cva', 0);
    expect(totalDePontos()).toBe(10);
  });

  it('as alças de todas as medidas ficam tocáveis o tempo todo, também com uma ferramenta vazia escolhida', () => {
    render(<Anfitriao />);
    perfilComOCvaIncompleto();
    escolherFerramenta('prumo-perfil');
    expect(screen.getByTestId('aviso-marcando')).toBeInTheDocument();
    const grupos = Array.from(document.querySelectorAll('[data-ponto]')) as SVGGElement[];
    expect(grupos).toHaveLength(10);
    expect(grupos.every((g) => g.style.pointerEvents !== 'none')).toBe(true);
  });
});

describe('editar pontos da foto: marcar só quando o profissional escolhe marcar', () => {
  it('escolher a ferramenta vazia liga o marcar: o toque no vazio cria o ponto 1, 2, ... e ao completar volta ao normal', () => {
    render(<Anfitriao />);
    perfilComOCvaIncompleto();
    escolherFerramenta('joelho');
    expect(screen.getByTestId('aviso-marcando')).toHaveTextContent('Marcando o ponto 1 de 3');
    tocarNoVazio(300, 1100);
    expect(pontosDoEstado().joelho).toEqual([P(300, 1100)]);
    expect(screen.getByTestId('aviso-marcando')).toHaveTextContent('Marcando o ponto 2 de 3');
    tocarNoVazio(310, 1250);
    tocarNoVazio(300, 1400);
    expect(pontosDoEstado().joelho).toHaveLength(3);
    expect(screen.queryByTestId('aviso-marcando')).toBeNull();
    tocarNoVazio(700, 700);
    expect(pontosDoEstado().joelho).toHaveLength(3);
  });

  it('marcando, encostar num ponto que já existe e soltar sem mexer MARCA o ponto ali (como antes)', () => {
    render(<Anfitriao />);
    perfilComOCvaIncompleto();
    escolherFerramenta('joelho');
    tocarNaAlca('pelve-perfil', 1);
    expect(pontosDoEstado().joelho).toEqual([P(520, 1000)]);
    expect(pontosDoEstado()['pelve-perfil'][1]).toEqual(P(520, 1000));
  });

  it('marcando, encostar num ponto existente e arrastar mais que a folga MOVE esse ponto e não marca nada', () => {
    render(<Anfitriao />);
    perfilComOCvaIncompleto();
    escolherFerramenta('joelho');
    const antes = totalDePontos();
    arrastarAlca('cotovelo-perfil', 0, P(640, 640));
    expect(pontosDoEstado()['cotovelo-perfil'][0]).toEqual(P(640, 640));
    expect(totalDePontos()).toBe(antes);
    expect(ativa()).toBe('joelho');
  });

  it('marcando, um tremor pequeno do dedo (até a folga) sobre um ponto existente ainda é toque para marcar', () => {
    render(<Anfitriao />);
    perfilComOCvaIncompleto();
    escolherFerramenta('joelho');
    const p = pontosDoEstado()['cotovelo-perfil'][1];
    fireEvent.pointerDown(alca('cotovelo-perfil', 1), { clientX: p.x, clientY: p.y, pointerId: 1 });
    fireEvent.pointerMove(svg(), { clientX: p.x + 5, clientY: p.y + 5, pointerId: 1 });
    fireEvent.pointerUp(svg(), { clientX: p.x + 5, clientY: p.y + 5, pointerId: 1 });
    expect(pontosDoEstado().joelho).toEqual([P(p.x + 5, p.y + 5)]);
    expect(pontosDoEstado()['cotovelo-perfil'][1]).toEqual(p);
  });

  it('o aviso sobre a foto não pega toque (nunca cobre um ponto de verdade)', () => {
    render(<Anfitriao />);
    perfilComOCvaIncompleto();
    escolherFerramenta('joelho');
    expect(screen.getByTestId('aviso-marcando')).toHaveClass('pointer-events-none');
  });

  it('Limpar a medida e depois tocar no vazio recomeça a marcar essa medida (o profissional pediu para limpar)', () => {
    render(<Anfitriao />);
    perfilComOCvaIncompleto();
    fireEvent.click(screen.getByRole('button', { name: 'Limpar a medida' }));
    expect(pontosDoEstado()['protracao-ombro']).toEqual([]);
    tocarNoVazio(250, 250);
    expect(pontosDoEstado()['protracao-ombro']).toEqual([P(250, 250)]);
  });
});

describe('editar pontos da foto: pontos empilhados', () => {
  it('o ombro da protração e do tronco, no mesmo lugar, andam juntos: nenhuma linha fica parada', () => {
    render(<Anfitriao />);
    perfilComOCvaIncompleto();
    arrastarAlca('protracao-ombro', 0, P(530, 440));
    expect(pontosDoEstado()['protracao-ombro'][0]).toEqual(P(530, 440));
    expect(pontosDoEstado()['tronco-perfil'][0]).toEqual(P(530, 440));
  });

  it('o mesmo vale se o toque pega a alça do tronco, e depois da primeira vez deixam de ser cópias', () => {
    render(<Anfitriao />);
    perfilComOCvaIncompleto();
    arrastarAlca('tronco-perfil', 0, P(505, 415));
    expect(pontosDoEstado()['protracao-ombro'][0]).toEqual(P(505, 415));
    arrastarAlca('protracao-ombro', 0, P(560, 450));
    expect(pontosDoEstado()['tronco-perfil'][0]).toEqual(P(560, 450));
  });

  it('um ponto que não está no mesmo lugar não vai junto', () => {
    render(<Anfitriao />);
    perfilComOCvaIncompleto();
    arrastarAlca('pelve-perfil', 0, P(515, 890));
    expect(pontosDoEstado()['tronco-perfil'][1]).toEqual(P(520, 900));
    expect(pontosDoEstado()['cotovelo-perfil'][2]).toEqual(P(520, 900));
  });
});
