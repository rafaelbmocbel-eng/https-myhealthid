import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/components/AppSidebar', () => ({ default: () => <aside data-testid="menu-lateral" /> }));
vi.mock('@/components/MobileBottomNav', () => ({ default: () => <nav data-testid="barra-de-baixo" /> }));
vi.mock('@/components/QuickActions', () => ({ default: () => <div data-testid="acoes-do-topo" /> }));
vi.mock('@/components/ThemeToggle', () => ({ default: () => null }));
vi.mock('@/components/NotificationCenter', () => ({ default: () => null }));
vi.mock('@/components/TrialBanner', () => ({ default: () => null }));
vi.mock('@/components/AudioHealthBanner', () => ({ default: () => null }));
vi.mock('@/components/AppFooter', () => ({ default: () => null }));
vi.mock('@/components/assistente/BalaoDoAssistente', () => ({
  default: () => <button type="button" aria-label="Abrir o assistente" />,
}));

import AppLayout from '@/components/AppLayout';

const larguraOriginal = window.innerWidth;

function abrir(caminho: string) {
  return render(
    <MemoryRouter initialEntries={[caminho]}>
      <AppLayout><p>conteúdo da página</p></AppLayout>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  window.innerWidth = 375;
});
afterEach(() => {
  cleanup();
  window.innerWidth = larguraOriginal;
});

describe('AppLayout no celular', () => {
  it.each(['/agenda', '/hoje', '/clinica', '/pacientes', '/crm'])(
    '%s: não há mais o botão "+" de ações rápidas e o balão do assistente continua',
    async (caminho) => {
      abrir(caminho);
      await waitFor(() => expect(screen.queryByTestId('menu-lateral')).toBeNull());
      expect(screen.queryByRole('button', { name: /ações rápidas/i })).toBeNull();
      expect(screen.queryByRole('button', { name: /fechar ações/i })).toBeNull();
      expect(screen.queryByText('Novo Paciente')).toBeNull();
      expect(screen.getByRole('button', { name: 'Abrir o assistente' })).toBeInTheDocument();
    },
  );

  it('a barra de baixo segue aparecendo fora da tela inicial', async () => {
    abrir('/agenda');
    await waitFor(() => expect(screen.getByTestId('barra-de-baixo')).toBeInTheDocument());
  });
});
