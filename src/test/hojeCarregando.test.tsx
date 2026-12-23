import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const h = vi.hoisted(() => ({
  porta: null as null | Promise<void>,
  contagem: { hoje: 3, pacientes: 128, avaliacoes: 41 },
  falhar: false,
}));

vi.mock('@/integrations/supabase/client', () => {
  const tabela = (nome: string) => {
    const cadeia: Record<string, unknown> = new Proxy({}, {
      get: (_a, prop) => {
        if (prop === 'then') {
          return (ok: (v: unknown) => unknown, falha?: (e: unknown) => unknown) => {
            const contar = nome === 'pacientes' ? h.contagem.pacientes : nome === 'avaliacoes_identidade' ? h.contagem.avaliacoes : h.contagem.hoje;
            const espera = nome === 'pacientes' && h.porta ? h.porta : Promise.resolve();
            return espera.then(() => {
              if (h.falhar) throw new Error('sem rede');
              return { data: [], count: contar, error: null };
            }).then(ok, falha);
          };
        }
        return () => cadeia;
      },
    });
    return cadeia;
  };
  return { supabase: { from: tabela, rpc: () => Promise.resolve({ data: null, error: null }) } };
});
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1' }, profile: { nome: 'Rafa', sobrenome: 'T' }, loading: false, authReady: true }),
}));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/hooks/useHomeAtalhos', () => ({ useHomeAtalhos: () => ({ itens: [] }) }));
vi.mock('@/hooks/useChancelaPendentes', () => ({ useChancelaPendentes: () => 0 }));
vi.mock('@/components/onboarding/OnboardingGuide', () => ({ default: () => null }));
vi.mock('@/components/hoje/PainelAtencaoHoje', () => ({ default: () => null }));
vi.mock('@/lib/eventosHoje', () => ({ contarEventosDeHoje: () => Promise.resolve(0) }));

import Hoje from '@/pages/Hoje';
import { StatChip } from '@/components/hoje/StatChip';

function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter><Hoje /></MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => { cleanup(); h.porta = null; h.falhar = false; });

describe('StatChip', () => {
  it('com número mostra o número', () => {
    render(<StatChip label="Pacientes" value={128} />);
    expect(screen.getByText('128')).toBeInTheDocument();
    expect(screen.queryByTestId('stat-carregando')).toBeNull();
  });

  it('carregando mostra uma barra cinza no lugar do número, e não um zero', () => {
    render(<StatChip label="Pacientes" value={0} carregando />);
    expect(screen.getByTestId('stat-carregando')).toBeInTheDocument();
    expect(screen.queryByText('0')).toBeNull();
    expect(screen.getByText('Pacientes')).toBeInTheDocument();
  });
});

describe('Hoje: números enquanto carregam', () => {
  it('mostra barras cinzas e não "0" nem "Nenhuma sessão hoje" até os números chegarem', async () => {
    let abrir: () => void = () => {};
    h.porta = new Promise<void>(resolve => { abrir = resolve; });
    montar();
    expect(screen.getAllByTestId('stat-carregando')).toHaveLength(3);
    expect(screen.queryByText('Nenhuma sessão hoje')).toBeNull();
    expect(screen.queryByText('0')).toBeNull();
    abrir();
    expect(await screen.findByText('128')).toBeInTheDocument();
    expect(screen.getByText('41')).toBeInTheDocument();
    expect(screen.getByText('3 sessões hoje')).toBeInTheDocument();
    expect(screen.queryAllByTestId('stat-carregando')).toHaveLength(0);
  });

  it('se a busca falhar, não fica carregando para sempre', async () => {
    h.falhar = true;
    montar();
    await waitFor(() => expect(screen.queryAllByTestId('stat-carregando')).toHaveLength(0));
  });
});
