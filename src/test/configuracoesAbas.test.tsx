import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const h = vi.hoisted(() => ({ superAdmin: false, ehEquipe: false, pendentes: 0 }));

vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => ({}) } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'x@y.z' }, loading: false }) }));
vi.mock('@/hooks/useAgenda', () => ({ useAgenda: () => ({ config: {}, saveConfig: vi.fn(), loading: false }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/hooks/useIsSuperAdmin', () => ({
  useIsSuperAdmin: () => h.superAdmin,
  useDonoDoApp: () => ({ ehDono: h.superAdmin, carregando: false }),
}));
vi.mock('@/hooks/useEquipeCientifica', () => ({ useEquipeCientifica: () => ({ ehEquipe: h.ehEquipe, loading: false }) }));
vi.mock('@/hooks/useChancelaPendentes', () => ({ useChancelaPendentes: () => h.pendentes }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/components/NotificationPreferences', () => ({ default: () => null }));
vi.mock('@/components/AiCreditsBanner', () => ({ default: () => null }));
vi.mock('@/components/equipe/EquipeManager', () => ({ default: () => null }));
vi.mock('@/components/configuracoes/ConfigClinica', () => ({ default: () => null }));
vi.mock('@/components/configuracoes/TurnosEditor', () => ({ default: () => null }));
vi.mock('@/components/configuracoes/AusenciasManager', () => ({ default: () => null }));
vi.mock('@/components/configuracoes/PerfilProfissionalCard', () => ({ default: () => null }));
vi.mock('@/components/configuracoes/AtalhosHomeEditor', () => ({ default: () => null }));
vi.mock('@/components/configuracoes/NotificacoesInteligentes', () => ({ default: () => null }));
vi.mock('@/components/configuracoes/BackfillMyIdEfi', () => ({ default: () => null }));
vi.mock('@/components/configuracoes/RecompensasManager', () => ({ default: () => null }));
vi.mock('@/components/configuracoes/VitrineConfig', () => ({ default: () => null }));

import Configuracoes from '@/pages/Configuracoes';

function montar() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/configuracoes']}>
        <Routes>
          <Route path="/configuracoes" element={<Configuracoes />} />
          <Route path="/exercicios" element={<p>tela exercícios</p>} />
          <Route path="/chancela" element={<p>tela chancela</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => { cleanup(); h.superAdmin = false; h.ehEquipe = false; h.pendentes = 0; });

describe('Configurações: Exercícios, Chancela e sem Admin', () => {
  it('Exercícios aparece para todos e abre a tela de exercícios', () => {
    montar();
    expect(screen.queryByRole('button', { name: /Chancela/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Admin/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Exercícios/ }));
    expect(screen.getByText('tela exercícios')).toBeInTheDocument();
  });

  it('a equipe científica vê Chancela com os pendentes', () => {
    h.ehEquipe = true;
    h.pendentes = 4;
    montar();
    expect(screen.getByLabelText('4 aguardando chancela')).toHaveTextContent('4');
    fireEvent.click(screen.getByRole('button', { name: /Chancela/ }));
    expect(screen.getByText('tela chancela')).toBeInTheDocument();
  });

  it('nem o dono do produto vê Admin aqui: o painel dele fica em outro endereço, com duas etapas', () => {
    h.superAdmin = true;
    montar();
    expect(screen.queryByRole('button', { name: /Admin/ })).toBeNull();
    expect(screen.queryByText('Administração do produto')).toBeNull();
  });
});
