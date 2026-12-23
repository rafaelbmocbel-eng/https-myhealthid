import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { useDeslizarDias } from '@/hooks/useDeslizarDias';

type TipoDeToque = 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel';

// jsdom não monta toque de verdade: um Event comum com as listas que o hook lê.
function tocar(alvo: Element, tipo: TipoDeToque, x: number, y: number, t: number, dedos = 1) {
  const ev = new Event(tipo, { bubbles: true, cancelable: true });
  const ponto = { clientX: x, clientY: y };
  const lista = tipo === 'touchend' || tipo === 'touchcancel' ? [] : Array.from({ length: dedos }, () => ponto);
  Object.defineProperty(ev, 'touches', { value: lista });
  Object.defineProperty(ev, 'changedTouches', { value: [ponto] });
  // O navegador manda 0 só quando não há relógio; mantém acima do mínimo que o hook trata como "agora".
  Object.defineProperty(ev, 'timeStamp', { value: 1000 + t });
  alvo.dispatchEvent(ev);
  return ev;
}

function deslizar(alvo: Element, deX: number, paraX: number, y: number, duracao: number) {
  tocar(alvo, 'touchstart', deX, y, 0);
  const passos = 6;
  let ultimo: Event | null = null;
  for (let i = 1; i <= passos; i++) {
    ultimo = tocar(alvo, 'touchmove', deX + ((paraX - deX) * i) / passos, y + (i === passos ? 0 : 0), (duracao * i) / passos);
  }
  tocar(alvo, 'touchend', paraX, y, duracao);
  return ultimo as Event;
}

function Grade({ aoTrocar, bloqueado = () => false, ativo = true }: { aoTrocar: (d: 1 | -1) => void; bloqueado?: () => boolean; ativo?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useDeslizarDias(ref, { ativo, aoTrocar, bloqueado });
  return (
    <div ref={ref} data-testid="grade">
      <div data-testid="conteudo">
        <input data-testid="campo" />
        <div data-sem-deslizar data-testid="fila"><span data-testid="aluno">A</span></div>
        <button data-testid="botao">x</button>
      </div>
    </div>
  );
}

let toqueGrosso = true;
let reduzMovimento = false;
const matchMediaOriginal = window.matchMedia;

beforeEach(() => {
  toqueGrosso = true;
  reduzMovimento = false;
  window.innerWidth = 390;
  window.matchMedia = ((query: string) => ({
    matches: query.includes('pointer: coarse') ? toqueGrosso : query.includes('prefers-reduced-motion') ? reduzMovimento : false,
    media: query, onchange: null,
    addListener: () => undefined, removeListener: () => undefined,
    addEventListener: () => undefined, removeEventListener: () => undefined, dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.body.innerHTML = '';
  window.matchMedia = matchMediaOriginal;
  window.innerWidth = 1024;
});

describe('useDeslizarDias', () => {
  it('com mouse (sem toque) não liga nada', () => {
    toqueGrosso = false;
    const aoTrocar = vi.fn();
    render(<Grade aoTrocar={aoTrocar} />);
    act(() => { deslizar(screen.getByTestId('grade'), 330, 90, 300, 200); vi.advanceTimersByTime(500); });
    expect(aoTrocar).not.toHaveBeenCalled();
  });

  it('para a esquerda vai ao próximo; para a direita volta ao anterior', () => {
    const aoTrocar = vi.fn();
    render(<Grade aoTrocar={aoTrocar} />);
    const grade = screen.getByTestId('grade');
    act(() => { deslizar(grade, 330, 90, 300, 400); vi.advanceTimersByTime(500); });
    expect(aoTrocar).toHaveBeenLastCalledWith(1);
    act(() => { deslizar(grade, 90, 330, 300, 400); vi.advanceTimersByTime(500); });
    expect(aoTrocar).toHaveBeenLastCalledWith(-1);
    expect(aoTrocar).toHaveBeenCalledTimes(2);
  });

  it('a grade acompanha o dedo, sai para o lado, o período troca e tudo volta ao normal', () => {
    const aoTrocar = vi.fn();
    render(<Grade aoTrocar={aoTrocar} />);
    const grade = screen.getByTestId('grade');
    const conteudo = screen.getByTestId('conteudo');

    tocar(grade, 'touchstart', 330, 300, 0);
    tocar(grade, 'touchmove', 300, 300, 30);
    tocar(grade, 'touchmove', 130, 300, 100);
    expect(conteudo.style.transform).toBe('translateX(-200px)');
    expect(Number(conteudo.style.opacity)).toBeLessThan(1);
    expect(grade.style.overflowX).toBe('hidden');
    expect(aoTrocar).not.toHaveBeenCalled();

    tocar(grade, 'touchend', 130, 300, 120);
    expect(aoTrocar).not.toHaveBeenCalled();
    expect(conteudo.style.transform).toBe('translateX(-390px)');

    act(() => { vi.advanceTimersByTime(160); });
    expect(aoTrocar).toHaveBeenCalledWith(1);
    expect(conteudo.style.transform).toBe('');

    act(() => { vi.advanceTimersByTime(400); });
    expect(conteudo.style.transform).toBe('');
    expect(conteudo.style.opacity).toBe('');
    expect(conteudo.style.transition).toBe('');
    expect(grade.style.overflowX).toBe('');
  });

  it('com "reduzir movimento" troca na hora, sem animação', () => {
    reduzMovimento = true;
    const aoTrocar = vi.fn();
    render(<Grade aoTrocar={aoTrocar} />);
    act(() => { deslizar(screen.getByTestId('grade'), 330, 90, 300, 200); });
    expect(aoTrocar).toHaveBeenCalledWith(1);
    expect(screen.getByTestId('conteudo').style.transform).toBe('');
  });

  it('deslize curto e devagar volta ao lugar sem trocar', () => {
    const aoTrocar = vi.fn();
    render(<Grade aoTrocar={aoTrocar} />);
    const conteudo = screen.getByTestId('conteudo');
    act(() => { deslizar(screen.getByTestId('grade'), 200, 160, 300, 900); });
    expect(aoTrocar).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(300); });
    expect(conteudo.style.transform).toBe('');
    expect(conteudo.style.opacity).toBe('');
  });

  it('um deslize rápido e curto (80 px em 100 ms) troca', () => {
    const aoTrocar = vi.fn();
    render(<Grade aoTrocar={aoTrocar} />);
    act(() => { deslizar(screen.getByTestId('grade'), 330, 250, 300, 100); vi.advanceTimersByTime(500); });
    expect(aoTrocar).toHaveBeenCalledWith(1);
  });

  it('arrastar para cima ou para baixo é rolagem: não troca e não segura o movimento', () => {
    const aoTrocar = vi.fn();
    render(<Grade aoTrocar={aoTrocar} />);
    const grade = screen.getByTestId('grade');
    tocar(grade, 'touchstart', 200, 500, 0);
    const mover = tocar(grade, 'touchmove', 196, 380, 100);
    tocar(grade, 'touchend', 196, 380, 120);
    act(() => { vi.advanceTimersByTime(500); });
    expect(aoTrocar).not.toHaveBeenCalled();
    expect(mover.defaultPrevented).toBe(false);
    expect(screen.getByTestId('conteudo').style.transform).toBe('');
  });

  it('o deslize de lado segura a rolagem do navegador (preventDefault)', () => {
    render(<Grade aoTrocar={vi.fn()} />);
    const grade = screen.getByTestId('grade');
    tocar(grade, 'touchstart', 330, 300, 0);
    const mover = tocar(grade, 'touchmove', 250, 300, 50);
    expect(mover.defaultPrevented).toBe(true);
  });

  it('começar a menos de 24 px da borda é do gesto de voltar do celular: ignora', () => {
    const aoTrocar = vi.fn();
    render(<Grade aoTrocar={aoTrocar} />);
    const grade = screen.getByTestId('grade');
    act(() => { deslizar(grade, 8, 260, 300, 300); vi.advanceTimersByTime(500); });
    act(() => { deslizar(grade, 384, 130, 300, 300); vi.advanceTimersByTime(500); });
    expect(aoTrocar).not.toHaveBeenCalled();
    expect(screen.getByTestId('conteudo').style.transform).toBe('');
  });

  it('dois dedos (pinça) não contam', () => {
    const aoTrocar = vi.fn();
    render(<Grade aoTrocar={aoTrocar} />);
    const grade = screen.getByTestId('grade');
    tocar(grade, 'touchstart', 330, 300, 0, 2);
    tocar(grade, 'touchmove', 90, 300, 100, 2);
    tocar(grade, 'touchend', 90, 300, 120);
    act(() => { vi.advanceTimersByTime(500); });
    expect(aoTrocar).not.toHaveBeenCalled();
  });

  it('um segundo dedo no meio do deslize cancela e devolve a grade', () => {
    const aoTrocar = vi.fn();
    render(<Grade aoTrocar={aoTrocar} />);
    const grade = screen.getByTestId('grade');
    tocar(grade, 'touchstart', 330, 300, 0);
    tocar(grade, 'touchmove', 200, 300, 60);
    tocar(grade, 'touchmove', 190, 300, 80, 2);
    tocar(grade, 'touchend', 190, 300, 100);
    act(() => { vi.advanceTimersByTime(500); });
    expect(aoTrocar).not.toHaveBeenCalled();
    expect(screen.getByTestId('conteudo').style.transform).toBe('');
  });

  it('cartão em arrasto (bloqueado) não deixa trocar de dia', () => {
    const aoTrocar = vi.fn();
    render(<Grade aoTrocar={aoTrocar} bloqueado={() => true} />);
    act(() => { deslizar(screen.getByTestId('grade'), 330, 90, 300, 300); vi.advanceTimersByTime(500); });
    expect(aoTrocar).not.toHaveBeenCalled();
  });

  it('se o cartão for pego no meio do gesto, o deslize é largado', () => {
    let bloqueado = false;
    const aoTrocar = vi.fn();
    render(<Grade aoTrocar={aoTrocar} bloqueado={() => bloqueado} />);
    const grade = screen.getByTestId('grade');
    tocar(grade, 'touchstart', 330, 300, 0);
    tocar(grade, 'touchmove', 300, 300, 20);
    bloqueado = true;
    tocar(grade, 'touchmove', 100, 300, 60);
    tocar(grade, 'touchend', 100, 300, 80);
    act(() => { vi.advanceTimersByTime(500); });
    expect(aoTrocar).not.toHaveBeenCalled();
  });

  it('janela, confirmação ou calendário aberto: o dedo é deles', () => {
    const aoTrocar = vi.fn();
    render(<Grade aoTrocar={aoTrocar} />);
    for (const marca of ['<div role="dialog"></div>', '<div role="alertdialog"></div>', '<div data-radix-popper-content-wrapper></div>']) {
      document.body.insertAdjacentHTML('beforeend', marca);
      act(() => { deslizar(screen.getByTestId('grade'), 330, 90, 300, 300); vi.advanceTimersByTime(500); });
    }
    expect(aoTrocar).not.toHaveBeenCalled();
  });

  it('campo de texto e a fila de alunos da turma (data-sem-deslizar) ficam com o dedo', () => {
    const aoTrocar = vi.fn();
    render(<Grade aoTrocar={aoTrocar} />);
    act(() => { deslizar(screen.getByTestId('campo'), 330, 90, 300, 300); vi.advanceTimersByTime(500); });
    act(() => { deslizar(screen.getByTestId('aluno'), 330, 90, 300, 300); vi.advanceTimersByTime(500); });
    expect(aoTrocar).not.toHaveBeenCalled();
  });

  it('um deslize que começa em cima de um botão ou cartão ainda troca o dia', () => {
    const aoTrocar = vi.fn();
    render(<Grade aoTrocar={aoTrocar} />);
    act(() => { deslizar(screen.getByTestId('botao'), 330, 90, 300, 300); vi.advanceTimersByTime(500); });
    expect(aoTrocar).toHaveBeenCalledWith(1);
  });

  it('o clique que o navegador solta depois do deslize é barrado por 0,4 s, e depois volta a valer', () => {
    render(<Grade aoTrocar={vi.fn()} />);
    const botao = screen.getByTestId('botao');
    const cliques = vi.fn();
    botao.addEventListener('click', cliques);
    act(() => { deslizar(screen.getByTestId('grade'), 330, 90, 300, 300); });
    botao.click();
    expect(cliques).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(600); });
    botao.click();
    expect(cliques).toHaveBeenCalledTimes(1);
  });

  it('desligado (ativo=false) não escuta; ao desmontar devolve a grade ao normal', () => {
    const aoTrocar = vi.fn();
    const { rerender, unmount } = render(<Grade aoTrocar={aoTrocar} ativo={false} />);
    act(() => { deslizar(screen.getByTestId('grade'), 330, 90, 300, 300); vi.advanceTimersByTime(500); });
    expect(aoTrocar).not.toHaveBeenCalled();

    rerender(<Grade aoTrocar={aoTrocar} ativo />);
    const grade = screen.getByTestId('grade');
    tocar(grade, 'touchstart', 330, 300, 0);
    tocar(grade, 'touchmove', 200, 300, 50);
    expect(screen.getByTestId('conteudo').style.transform).not.toBe('');
    const conteudo = screen.getByTestId('conteudo');
    unmount();
    expect(conteudo.style.transform).toBe('');
    expect(grade.style.overflowX).toBe('');
  });

  it('touchcancel no meio do deslize devolve a grade sem trocar', () => {
    const aoTrocar = vi.fn();
    render(<Grade aoTrocar={aoTrocar} />);
    const grade = screen.getByTestId('grade');
    tocar(grade, 'touchstart', 330, 300, 0);
    tocar(grade, 'touchmove', 150, 300, 50);
    tocar(grade, 'touchcancel', 150, 300, 60);
    act(() => { vi.advanceTimersByTime(400); });
    expect(aoTrocar).not.toHaveBeenCalled();
    expect(screen.getByTestId('conteudo').style.transform).toBe('');
  });
});
