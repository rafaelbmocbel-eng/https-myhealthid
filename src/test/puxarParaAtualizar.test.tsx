import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PuxarParaAtualizar } from '@/components/PuxarParaAtualizar';

const matchMediaOriginal = window.matchMedia;
let qc: QueryClient;
let refetch: ReturnType<typeof vi.spyOn>;
const vibrar = vi.fn();

function ligarToque(ligado: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: ligado && query.includes('coarse'),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

function montar(aoAtualizar?: () => unknown, extra?: React.ReactNode) {
  return render(
    <QueryClientProvider client={qc}>
      <div id="rolavel">
        <input aria-label="campo" />
        <div data-sem-puxar data-testid="cartao">cartão</div>
        <p data-testid="texto">texto</p>
      </div>
      {extra}
      <PuxarParaAtualizar aoAtualizar={aoAtualizar} />
    </QueryClientProvider>,
  );
}

function dedo(tipo: 'touchstart' | 'touchmove' | 'touchend', alvo: Element | Document, x = 100, y = 100) {
  const ev = new Event(tipo, { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'touches', { value: tipo === 'touchend' ? [] : [{ clientX: x, clientY: y }] });
  act(() => { alvo.dispatchEvent(ev); });
  return ev;
}

function puxar(alvo: Element, ate: number, x = 100) {
  dedo('touchstart', alvo, x, 100);
  for (let y = 100; y <= 100 + ate; y += 20) dedo('touchmove', alvo, x, y);
  dedo('touchmove', alvo, x, 100 + ate);
  dedo('touchend', alvo);
}

beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  refetch = vi.spyOn(qc, 'refetchQueries').mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'vibrate', { value: vibrar, configurable: true, writable: true });
  vibrar.mockClear();
  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true, writable: true });
  ligarToque(true);
});
afterEach(() => {
  cleanup();
  window.matchMedia = matchMediaOriginal;
});

describe('Puxar para atualizar', () => {
  it('puxar o bastante e soltar busca tudo de novo, roda a ação extra e vibra de leve', async () => {
    const extra = vi.fn();
    montar(extra);
    puxar(screen.getByTestId('texto'), 220);
    expect(await screen.findByText('Atualizando')).toBeInTheDocument();
    expect(refetch).toHaveBeenCalledWith({ type: 'active' });
    expect(extra).toHaveBeenCalledTimes(1);
    expect(vibrar).toHaveBeenCalledWith(10);
    expect(await screen.findByText('Atualizado', {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it('enquanto puxa mostra o indicador e avisa quando já dá para soltar', () => {
    montar();
    const alvo = screen.getByTestId('texto');
    dedo('touchstart', alvo, 100, 100);
    dedo('touchmove', alvo, 100, 150);
    expect(screen.getByText('Continue puxando')).toBeInTheDocument();
    dedo('touchmove', alvo, 100, 300);
    expect(screen.getByText('Solte para atualizar')).toBeInTheDocument();
  });

  it('puxão curto não atualiza e o indicador some', () => {
    montar();
    puxar(screen.getByTestId('texto'), 60);
    expect(refetch).not.toHaveBeenCalled();
    expect(screen.queryByTestId('puxar-indicador')).toBeNull();
  });

  it('não atualiza se a tela já foi rolada para baixo', () => {
    window.scrollY = 120;
    montar();
    puxar(screen.getByTestId('texto'), 220);
    expect(refetch).not.toHaveBeenCalled();
  });

  it('não atualiza se uma área rolável sob o dedo não está no topo (grade da Agenda, listas)', () => {
    montar();
    const rolavel = document.getElementById('rolavel')!;
    Object.defineProperty(rolavel, 'scrollTop', { value: 80, configurable: true });
    puxar(screen.getByTestId('texto'), 220);
    expect(refetch).not.toHaveBeenCalled();
  });

  it('não começa em campo de digitar nem em atendimento arrastável', () => {
    montar();
    puxar(screen.getByLabelText('campo'), 220);
    puxar(screen.getByTestId('cartao'), 220);
    expect(refetch).not.toHaveBeenCalled();
  });

  it('não atualiza com uma janela aberta', () => {
    montar(undefined, <div role="dialog" />);
    puxar(screen.getByTestId('texto'), 220);
    expect(refetch).not.toHaveBeenCalled();
  });

  it('gesto de lado (rolar a faixa de atalhos) não conta como puxar', () => {
    montar();
    const alvo = screen.getByTestId('texto');
    dedo('touchstart', alvo, 100, 100);
    dedo('touchmove', alvo, 180, 112);
    dedo('touchmove', alvo, 260, 200);
    dedo('touchend', alvo);
    expect(refetch).not.toHaveBeenCalled();
  });

  it('se outro código já tratou o movimento (arrastar atendimento), desiste', () => {
    montar();
    const alvo = screen.getByTestId('texto');
    dedo('touchstart', alvo, 100, 100);
    dedo('touchmove', alvo, 100, 140);
    const ev = new Event('touchmove', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'touches', { value: [{ clientX: 100, clientY: 260 }] });
    ev.preventDefault();
    act(() => { alvo.dispatchEvent(ev); });
    dedo('touchend', alvo);
    expect(refetch).not.toHaveBeenCalled();
    expect(screen.queryByTestId('puxar-indicador')).toBeNull();
  });

  it('com mouse (sem tela de toque) o gesto não existe', () => {
    cleanup();
    ligarToque(false);
    montar();
    puxar(screen.getByTestId('texto'), 220);
    expect(refetch).not.toHaveBeenCalled();
  });

  it('com dois dedos não atualiza', () => {
    montar();
    const alvo = screen.getByTestId('texto');
    const ev = new Event('touchstart', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'touches', { value: [{ clientX: 100, clientY: 100 }, { clientX: 150, clientY: 100 }] });
    act(() => { alvo.dispatchEvent(ev); });
    dedo('touchmove', alvo, 100, 300);
    dedo('touchend', alvo);
    expect(refetch).not.toHaveBeenCalled();
  });
});
