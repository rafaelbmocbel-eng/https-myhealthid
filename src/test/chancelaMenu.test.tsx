import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';

const h = vi.hoisted(() => ({ ehEquipe: false, pendentes: 0 }));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u-1', email: 'prof@exemplo.com' }, profile: { nome: 'Prof' }, signOut: vi.fn() }),
}));
vi.mock('@/hooks/useIsSuperAdmin', () => ({
  useIsSuperAdmin: () => false,
  useDonoDoApp: () => ({ ehDono: false, carregando: false }),
}));
vi.mock('@/hooks/useAgendamentoNotifications', () => ({ useAgendamentoNotifications: () => ({ pendingCount: 0, clearCount: vi.fn() }) }));
vi.mock('@/hooks/useServicosAtivos', () => ({ useServicosAtivos: () => ({ servicos: {} }) }));
vi.mock('@/hooks/useVitrineNotifications', () => ({ useVitrineNotifications: () => ({ pendingCount: 0 }) }));
vi.mock('@/hooks/usePlanoAtivo', () => ({ usePlanoAtivo: () => ({ data: null }), temAcessoModulo: () => true }));
vi.mock('@/hooks/useEquipeCientifica', () => ({ useEquipeCientifica: () => ({ ehEquipe: h.ehEquipe, loading: false }) }));
vi.mock('@/hooks/useChancelaPendentes', () => ({ useChancelaPendentes: () => (h.ehEquipe ? h.pendentes : 0) }));
vi.mock('@/hooks/useBonusDaEquipe', () => ({ useTrocasPendentes: () => 0 }));
vi.mock('@/hooks/useClinicaContext', () => ({ useClinicaContext: () => ({ contexto: null }) }));

import AppSidebar from '@/components/AppSidebar';

function renderizar(rota = '/hoje') {
  return render(
    <MemoryRouter initialEntries={[rota]}>
      <TooltipProvider>
        <AppSidebar collapsed={false} onToggle={() => {}} />
      </TooltipProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  h.ehEquipe = false;
  h.pendentes = 0;
});
afterEach(() => cleanup());

describe('Menu lateral: Exercícios, Chancela e Admin ficam em Configurações', () => {
  it('o menu não tem mais Exercícios, Chancela nem Admin', () => {
    h.ehEquipe = true;
    renderizar();
    expect(screen.queryByRole('link', { name: /Exercícios/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Chancela/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Admin/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Configurações/ })).toHaveAttribute('href', '/configuracoes');
  });

  it('planos aguardando chancela aparecem no item Configurações, só para a equipe', () => {
    h.ehEquipe = true;
    h.pendentes = 3;
    const { unmount } = renderizar();
    expect(screen.getByLabelText('3 aguardando chancela')).toHaveTextContent('3');
    unmount();

    h.ehEquipe = false;
    renderizar();
    expect(screen.queryByLabelText(/aguardando chancela/)).not.toBeInTheDocument();
  });

  it('muitos pendentes viram 9+', () => {
    h.ehEquipe = true;
    h.pendentes = 14;
    renderizar();
    expect(screen.getByLabelText('14 aguardando chancela')).toHaveTextContent('9+');
  });
});
