import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const h = vi.hoisted(() => ({
  rpc: vi.fn(),
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (nome: string, args?: unknown) => h.rpc(nome, args) } }));

import { useCargaDaEquipe } from '@/hooks/useCargaDaEquipe';

const contexto = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
);

beforeEach(() => { h.rpc.mockReset(); });
afterEach(() => { cleanup(); });

describe('useCargaDaEquipe', () => {
  it('traz a carga de cada pessoa da clínica', async () => {
    const carga = [{ user_id: 'u-b', clientes: 3, consultas_futuras: 2 }];
    h.rpc.mockResolvedValue({ data: carga, error: null });
    const { result } = renderHook(() => useCargaDaEquipe('c1', true), { wrapper: contexto });
    await waitFor(() => expect(result.current.data).toEqual(carga));
    expect(h.rpc).toHaveBeenCalledWith('clinica_carga_da_equipe', undefined);
  });

  it('resposta sem lista vira lista vazia', async () => {
    h.rpc.mockResolvedValue({ data: null, error: null });
    const { result } = renderHook(() => useCargaDaEquipe('c1', true), { wrapper: contexto });
    await waitFor(() => expect(result.current.data).toEqual([]));
  });

  it('erro do servidor vira erro da consulta', async () => {
    h.rpc.mockResolvedValue({ data: null, error: new Error('so_o_administrador') });
    const { result } = renderHook(() => useCargaDaEquipe('c1', true), { wrapper: contexto });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });

  it('não consulta quando não é o administrador', async () => {
    renderHook(() => useCargaDaEquipe('c1', false), { wrapper: contexto });
    await new Promise((r) => setTimeout(r, 30));
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it('não consulta enquanto a clínica não é conhecida', async () => {
    renderHook(() => useCargaDaEquipe(undefined, true), { wrapper: contexto });
    await new Promise((r) => setTimeout(r, 30));
    expect(h.rpc).not.toHaveBeenCalled();
  });
});
