import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({ equipe: { ehEquipe: true, loading: false } }));

vi.mock('@/hooks/useEquipeCientifica', () => ({ useEquipeCientifica: () => h.equipe }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), info: vi.fn() }) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => {
      const b: Record<string, unknown> = {};
      for (const m of ['select', 'order', 'limit', 'contains', 'eq', 'gte', 'in', 'not', 'range']) b[m] = () => b;
      b.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve({ data: [], count: 0, error: null }).then(ok, ko);
      return b;
    },
    functions: { invoke: vi.fn(async () => ({ data: {}, error: null })) },
  },
}));

import BaseCientifica from '@/pages/BaseCientifica';

const TITULO_GERAR = /Gerar exercícios terapêuticos por IA/;

describe('Base Científica: gerar exercícios por IA é da equipe científica', () => {
  beforeEach(() => { h.equipe = { ehEquipe: true, loading: false }; });
  afterEach(() => { cleanup(); });

  const abrir = async () => {
    render(<MemoryRouter><BaseCientifica /></MemoryRouter>);
    await screen.findByText(/Atualizar por área/);
  };

  it('a equipe científica vê um botão de gerar por área', async () => {
    await abrir();
    await waitFor(() => expect(screen.getAllByTitle(TITULO_GERAR).length).toBeGreaterThan(0));
  });

  it('o profissional comum não vê o botão (a função recusaria com 403)', async () => {
    h.equipe = { ehEquipe: false, loading: false };
    await abrir();
    expect(screen.queryAllByTitle(TITULO_GERAR)).toHaveLength(0);
    expect(screen.getAllByTitle('Atualizar (últimos 10 dias)').length).toBeGreaterThan(0);
  });
});
