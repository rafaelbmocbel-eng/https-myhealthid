import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { OPCOES_ANALISE_PADRAO } from '@/lib/angular/analise';
import type { Ponto } from '@/lib/angular/medidas';

const h = vi.hoisted(() => ({ sugestao: {} as Record<string, { x: number; y: number }[]> }));
vi.mock('@/lib/angular/detector', () => ({ detectarPose: vi.fn().mockResolvedValue([{ x: 0.5, y: 0.5 }]) }));
vi.mock('@/lib/angular/pose', async (original) => ({
  ...(await original<typeof import('@/lib/angular/pose')>()),
  sugerirPontos: () => ({ sugeridos: h.sugestao, avisos: [], descartados: [], origens: {} }),
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), warning: vi.fn(), success: vi.fn() } }));

import ComparadorFotos, { type FotoAnalisada } from '@/components/angular/ComparadorFotos';

const P = (x: number, y: number): Ponto => ({ x, y });
const FOTO_VAZIA: FotoAnalisada = {
  analise: { vista: 'frente', largura: 1200, altura: 1600, imagem: new Image(), pontos: {}, giro: null, cmPorPx: null, opcoes: OPCOES_ANALISE_PADRAO },
  url: 'blob:foto',
};
const ferramenta = (nome: string) => within(screen.getByRole('navigation', { name: 'Ferramentas de medida' })).getByRole('button', { name: nome });

beforeEach(() => { vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} }); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

describe('comparador, Automático: a ferramenta ativa nunca fica no meio de uma marcação', () => {
  it('quando a primeira medida sugerida está incompleta, a ativa vira a primeira COMPLETA e nada entra em modo de marcar', async () => {
    h.sugestao = { 'braco-d': [P(110, 120)], ombros: [P(100, 100), P(300, 130)] };
    render(<ComparadorFotos vista="frente" atual={FOTO_VAZIA} outra={FOTO_VAZIA} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Marcar' }));
    fireEvent.click(screen.getByTitle('Marcar os pontos automaticamente'));
    await waitFor(() => expect(ferramenta('Desnível dos ombros')).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.queryByTestId('aviso-marcando')).toBeNull();
  });
});
