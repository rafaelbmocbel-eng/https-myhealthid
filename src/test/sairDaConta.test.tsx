import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({ signOut: vi.fn(async () => undefined), navigate: vi.fn() }));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ signOut: h.signOut }) }));
vi.mock('react-router-dom', async () => ({
  ...(await vi.importActual<typeof import('react-router-dom')>('react-router-dom')),
  useNavigate: () => h.navigate,
}));

import SairDaConta from '@/components/paciente/SairDaConta';

function abrir(aberto: boolean, aoMudar = vi.fn()) {
  render(
    <MemoryRouter>
      <SairDaConta open={aberto} onOpenChange={aoMudar} />
    </MemoryRouter>,
  );
  return aoMudar;
}

afterEach(() => {
  cleanup();
  h.signOut.mockClear();
  h.navigate.mockClear();
});

describe('Sair da conta (portal do cliente)', () => {
  it('fechado, não mostra nada nem sai', () => {
    abrir(false);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(h.signOut).not.toHaveBeenCalled();
  });

  it('pergunta antes de sair e "Cancelar" mantém a sessão', () => {
    const aoMudar = abrir(true);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.getByText('Sair da conta?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(aoMudar).toHaveBeenCalledWith(false);
    expect(h.signOut).not.toHaveBeenCalled();
  });

  it('confirmando, sai e volta para a entrada do portal', async () => {
    abrir(true);
    fireEvent.click(screen.getByRole('button', { name: 'Sair da conta' }));
    await waitFor(() => expect(h.navigate).toHaveBeenCalledWith('/paciente/login'));
    expect(h.signOut).toHaveBeenCalledTimes(1);
  });
});
