import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({ papel: 'admin' as string | null, trocas: 0, navegar: vi.fn() }));

vi.mock('react-router-dom', async () => {
  const real = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...real, useNavigate: () => h.navegar };
});
vi.mock('@/hooks/useClinicaContext', () => ({
  useClinicaContext: () => ({ contexto: h.papel ? { papel: h.papel } : null }),
}));
vi.mock('@/hooks/useBonusDaEquipe', () => ({ useTrocasPendentes: () => h.trocas }));

import CartoesDeCuidadoNaHoje from '@/components/hoje/CartoesDeCuidadoNaHoje';

function montar() {
  return render(<MemoryRouter><CartoesDeCuidadoNaHoje /></MemoryRouter>);
}

beforeEach(() => { h.papel = 'admin'; h.trocas = 0; h.navegar.mockReset(); });
afterEach(() => cleanup());

describe('Cartão "Cartões de cuidado" na tela Hoje', () => {
  it('mostra o título e abre a página dos cartões dos clientes', () => {
    montar();
    expect(screen.getByText('Classificação, pontos e trocas de bônus')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cartões de cuidado' }));
    expect(h.navegar).toHaveBeenCalledWith('/cartoes-dos-clientes');
  });

  it('sem troca esperando não mostra o selo dourado', () => {
    montar();
    expect(screen.queryByText('0')).toBeNull();
    expect(screen.getByRole('button').getAttribute('aria-label')).toBe('Cartões de cuidado');
  });

  it('com trocas esperando mostra o mesmo número do menu e avisa no nome do botão', () => {
    h.trocas = 5;
    montar();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cartões de cuidado: 5 trocas de bônus para entregar' })).toBeInTheDocument();
  });

  it('uma troca só fala no singular e acima de 99 vira 99+', () => {
    h.trocas = 1;
    const { unmount } = montar();
    expect(screen.getByRole('button', { name: 'Cartões de cuidado: 1 troca de bônus para entregar' })).toBeInTheDocument();
    unmount();
    h.trocas = 130;
    montar();
    expect(screen.getByText('99+')).toBeInTheDocument();
  });

  it('a recepção não vê os cartões: o mesmo lugar vira "Trocas de bônus" e abre só as trocas', () => {
    h.papel = 'recepcao';
    h.trocas = 2;
    montar();
    expect(screen.queryByText('Cartões de cuidado')).toBeNull();
    expect(screen.getByText('Pedidos dos clientes para entregar')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Trocas de bônus: 2 trocas de bônus para entregar' }));
    expect(h.navegar).toHaveBeenCalledWith('/trocas-de-bonus');
  });

  it('quem não tem clínica (profissional autônomo) vê os cartões', () => {
    h.papel = null;
    montar();
    expect(screen.getByRole('button', { name: 'Cartões de cuidado' })).toBeInTheDocument();
  });
});
