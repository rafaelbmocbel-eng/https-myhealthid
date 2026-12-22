import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
vi.mock('@/hooks/useWellnessAccess', () => ({
  useWellnessAccess: () => ({ tipoConta: 'free', isPremium: false, isFree: true, proximaCobranca: null, isLoading: false, isError: false }),
}));
vi.mock('@/components/paciente/ProtectedPatientRoute', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/paciente/PacienteLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: vi.fn() } } }));

import PacientePlano from '@/pages/paciente/PacientePlano';

afterEach(() => cleanup());

describe('Plano do cliente', () => {
  it('não traz um "Voltar" próprio: quem mostra o "Voltar" da tela é o layout do portal', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <PacientePlano />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByRole('heading', { name: 'Plano Wellness' })).toBeInTheDocument();
    expect(screen.queryAllByText('Voltar')).toHaveLength(0);
  });
});
