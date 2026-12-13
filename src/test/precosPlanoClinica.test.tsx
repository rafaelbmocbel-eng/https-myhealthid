import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const h = vi.hoisted(() => ({ planos: [] as unknown[] }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => {
      const consulta = { select: () => consulta, eq: () => consulta, order: () => Promise.resolve({ data: h.planos, error: null }) };
      return consulta;
    },
  },
}));

import Precos from '@/pages/Precos';

const plano = (extra: Record<string, unknown>) => ({
  id: 'p', nome: 'Essencial', descricao: null, modulos: ['agenda'], preco_mensal: 147, limite_ia_mensal: 30, destaque: false, ordem: 1, ...extra,
});

const abrir = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter><Precos /></MemoryRouter></QueryClientProvider>);
};

beforeEach(() => {
  h.planos = [plano({}), plano({ id: 'c', nome: 'Clínica', preco_mensal: 450, ordem: 3, modulos: ['multi_profissional'] })];
});
afterEach(cleanup);

describe('Preços: plano Clínica', () => {
  it('a resposta sobre o plano Clínica usa o mesmo valor do cartão, sem número escrito à mão', async () => {
    abrir();
    expect(await screen.findByText(/R\$\s*450 por profissional ativo, com mínimo de 2/)).toBeInTheDocument();
    expect(screen.queryByText(/397/)).toBeNull();
  });

  it('se o valor do plano mudar, a resposta acompanha', async () => {
    h.planos = [plano({ id: 'c', nome: 'Clínica', preco_mensal: 520, ordem: 3 })];
    abrir();
    expect(await screen.findByText(/R\$\s*520 por profissional ativo/)).toBeInTheDocument();
  });

  it('sem o plano Clínica cadastrado, a resposta não inventa valor', async () => {
    h.planos = [plano({})];
    abrir();
    expect(await screen.findByText(/O valor é por profissional ativo, com mínimo de 2/)).toBeInTheDocument();
  });
});
