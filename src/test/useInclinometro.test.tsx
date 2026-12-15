import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useInclinometro } from '@/hooks/useInclinometro';

const G = 9.81;
const rad = (g: number) => (g * Math.PI) / 180;
const leitura = (lado: number, cima: number) => {
  const plano = G * Math.cos(rad(cima));
  return { x: -plano * Math.sin(rad(lado)), y: plano * Math.cos(rad(lado)), z: -G * Math.sin(rad(cima)) };
};

class MovimentoFalso extends Event {
  accelerationIncludingGravity: { x: number | null; y: number | null; z: number | null } | null;
  constructor(tipo: string, init: { accelerationIncludingGravity?: { x: number | null; y: number | null; z: number | null } | null } = {}) {
    super(tipo);
    this.accelerationIncludingGravity = init.accelerationIncludingGravity ?? null;
  }
}
const mexer = (a: { x: number | null; y: number | null; z: number | null } | null) => act(() => {
  window.dispatchEvent(new MovimentoFalso('devicemotion', { accelerationIncludingGravity: a }));
});

describe('sensor de inclinação do celular (hook)', () => {
  beforeEach(() => { vi.stubGlobal('DeviceMotionEvent', MovimentoFalso); });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('navegador sem o sensor: estado "indisponivel" e nenhuma leitura', async () => {
    vi.stubGlobal('DeviceMotionEvent', undefined);
    const { result } = renderHook(() => useInclinometro());
    await act(async () => { await result.current.ativar(); });
    expect(result.current.estado).toBe('indisponivel');
    expect(result.current.graus).toBeNull();
    expect(result.current.elevacao).toBeNull();
  });

  it('lê a inclinação de lado e a elevação da câmera do mesmo evento', async () => {
    const { result } = renderHook(() => useInclinometro());
    await act(async () => { await result.current.ativar(); });
    expect(result.current.estado).toBe('ativo');
    mexer(leitura(3, 4));
    expect(result.current.graus).toBeCloseTo(3, 6);
    expect(result.current.elevacao).toBeCloseTo(4, 6);
  });

  it('suaviza cada leitura em 25% do salto, nos dois eixos', async () => {
    const { result } = renderHook(() => useInclinometro());
    await act(async () => { await result.current.ativar(); });
    mexer(leitura(0, 0));
    mexer(leitura(8, -4));
    expect(result.current.graus).toBeCloseTo(2, 6);
    expect(result.current.elevacao).toBeCloseTo(-1, 6);
  });

  it('celular deitado: as duas leituras somem e a média recomeça do zero na leitura seguinte', async () => {
    const { result } = renderHook(() => useInclinometro());
    await act(async () => { await result.current.ativar(); });
    mexer(leitura(10, 6));
    mexer({ x: 0.1, y: 0.2, z: 9.8 });
    expect(result.current.graus).toBeNull();
    expect(result.current.elevacao).toBeNull();
    mexer(leitura(2, 1));
    expect(result.current.graus).toBeCloseTo(2, 6);
    expect(result.current.elevacao).toBeCloseTo(1, 6);
  });

  it('evento sem aceleração ou com eixo faltando é ignorado e não apaga a última leitura', async () => {
    const { result } = renderHook(() => useInclinometro());
    await act(async () => { await result.current.ativar(); });
    mexer(leitura(5, 2));
    mexer(null);
    mexer({ x: 1, y: null, z: 2 });
    expect(result.current.graus).toBeCloseTo(5, 6);
    expect(result.current.elevacao).toBeCloseTo(2, 6);
  });

  it('o iPhone pede permissão: negada vira "negado" e concedida liga o sensor', async () => {
    const pedido = vi.fn().mockResolvedValueOnce('denied').mockResolvedValueOnce('granted');
    vi.stubGlobal('DeviceMotionEvent', Object.assign(class extends MovimentoFalso {}, { requestPermission: pedido }));
    const { result } = renderHook(() => useInclinometro());
    await act(async () => { await result.current.ativar(); });
    expect(result.current.estado).toBe('negado');
    mexer(leitura(3, 3));
    expect(result.current.graus).toBeNull();
    await act(async () => { await result.current.ativar(); });
    expect(result.current.estado).toBe('ativo');
    mexer(leitura(3, 3));
    expect(result.current.graus).toBeCloseTo(3, 6);
  });

  it('pedido de permissão que dá erro (sem toque do usuário) vira "negado"', async () => {
    vi.stubGlobal('DeviceMotionEvent', Object.assign(class extends MovimentoFalso {}, { requestPermission: vi.fn().mockRejectedValue(new Error('sem gesto')) }));
    const { result } = renderHook(() => useInclinometro());
    await act(async () => { await result.current.ativar(); });
    expect(result.current.estado).toBe('negado');
  });

  it('ativar duas vezes não deixa dois ouvintes: a leitura é suavizada uma vez só por evento', async () => {
    const { result } = renderHook(() => useInclinometro());
    await act(async () => { await result.current.ativar(); });
    await act(async () => { await result.current.ativar(); });
    mexer(leitura(0, 0));
    mexer(leitura(8, 0));
    expect(result.current.graus).toBeCloseTo(2, 6);
  });

  it('parar zera as leituras e para de ouvir; sair da tela também solta o ouvinte', async () => {
    const { result, unmount } = renderHook(() => useInclinometro());
    await act(async () => { await result.current.ativar(); });
    mexer(leitura(4, 4));
    act(() => { result.current.parar(); });
    expect(result.current.estado).toBe('inativo');
    expect(result.current.graus).toBeNull();
    expect(result.current.elevacao).toBeNull();
    mexer(leitura(4, 4));
    expect(result.current.graus).toBeNull();

    // depois de parar, a média recomeça: a primeira leitura vale inteira nos dois eixos
    await act(async () => { await result.current.ativar(); });
    mexer(leitura(8, 8));
    expect(result.current.graus).toBeCloseTo(8, 6);
    expect(result.current.elevacao).toBeCloseTo(8, 6);

    const solto = vi.spyOn(window, 'removeEventListener');
    unmount();
    expect(solto).toHaveBeenCalledWith('devicemotion', expect.any(Function));
  });
});
