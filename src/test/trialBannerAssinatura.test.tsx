import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// Aviso no topo do app: durante o teste vira "Assinar agora"; plano pago perto de vencer vira "Renovar". Os dois abrem Meu plano.

const DIA = 86_400_000;
const h = vi.hoisted(() => ({ plano: null as unknown }));
vi.mock('@/hooks/usePlanoAtivo', () => ({ usePlanoAtivo: () => ({ data: h.plano }) }));

import TrialBanner from '@/components/TrialBanner';

const plano = (parcial: Record<string, unknown>) => ({
  plano_id: 'p', plano_nome: 'Profissional', modulos: [], preco_mensal: 347, limite_ia_mensal: 200, uso_ia_atual: 0, status: 'trial', data_fim: null, ...parcial,
});
const emDias = (n: number) => new Date(Date.now() + n * DIA).toISOString();

const montar = () => render(<MemoryRouter><TrialBanner /></MemoryRouter>);

beforeEach(() => {
  localStorage.clear();
  h.plano = null;
});

describe('aviso do plano no topo do app', () => {
  it('no teste, "Assinar agora" abre Meu plano e não a página pública de preços', () => {
    h.plano = plano({ status: 'trial', data_fim: emDias(9.5) });
    montar();
    expect(screen.getByText('Trial Profissional')).toBeTruthy();
    expect(screen.getByText(/10 dias restantes/)).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Assinar agora' }) as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/configuracoes?secao=ia');
  });

  it('plano pago perto de vencer: "Renovar" abre Meu plano', () => {
    h.plano = plano({ status: 'ativa', data_fim: emDias(2.5) });
    montar();
    expect(screen.getByText('Plano Profissional')).toBeTruthy();
    expect(screen.getByText(/vence em 3 dias/)).toBeTruthy();
    expect((screen.getByRole('link', { name: 'Renovar' }) as HTMLAnchorElement).getAttribute('href')).toBe('/configuracoes?secao=ia');
  });

  it('plano pago vencido (na carência): diz que venceu', () => {
    h.plano = plano({ status: 'ativa', data_fim: emDias(-1) });
    montar();
    expect(screen.getByText(/venceu, renove para não perder os recursos/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Renovar' })).toBeTruthy();
  });

  it('plano pago longe do fim, plano sem data de fim e sem plano: não aparece', () => {
    h.plano = plano({ status: 'ativa', data_fim: emDias(20) });
    const { container, unmount } = montar();
    expect(container.textContent).toBe('');
    unmount();

    h.plano = plano({ status: 'ativa', data_fim: null });
    const segundo = montar();
    expect(segundo.container.textContent).toBe('');
    segundo.unmount();

    h.plano = null;
    expect(montar().container.textContent).toBe('');
  });

  it('o "x" esconde o aviso pelo resto do dia', () => {
    h.plano = plano({ status: 'ativa', data_fim: emDias(2) });
    const { container } = montar();
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(container.textContent).toBe('');
  });
});
