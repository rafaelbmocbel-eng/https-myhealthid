import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

// Quem é o dono do produto vem do banco (eh_super_admin); o navegador não guarda lista de e-mails.

const h = vi.hoisted(() => ({ user: { id: 'u1' } as { id: string } | null, rpc: vi.fn() }));

vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...a: unknown[]) => h.rpc(...a) } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: h.user, loading: false }) }));

import { useDonoDoApp, useIsSuperAdmin } from '@/hooks/useIsSuperAdmin';

const envolver = () => {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => <QueryClientProvider client={cliente}>{children}</QueryClientProvider>;
};

beforeEach(() => {
  h.user = { id: 'u1' };
  h.rpc.mockReset();
});

describe('useDonoDoApp / useIsSuperAdmin', () => {
  it('enquanto o banco não responde: não é dono e está carregando (as guardas de plano esperam)', async () => {
    h.rpc.mockReturnValue(new Promise(() => undefined));
    const { result } = renderHook(() => useDonoDoApp(), { wrapper: envolver() });
    expect(result.current).toEqual({ ehDono: false, carregando: true });
  });

  it('o banco diz que é o dono', async () => {
    h.rpc.mockResolvedValue({ data: true, error: null });
    const { result } = renderHook(() => useDonoDoApp(), { wrapper: envolver() });
    await waitFor(() => expect(result.current).toEqual({ ehDono: true, carregando: false }));
    expect(h.rpc).toHaveBeenCalledWith('eh_super_admin');
  });

  it('o banco diz que não é, devolve algo estranho ou dá erro: nunca é dono', async () => {
    for (const resposta of [{ data: false, error: null }, { data: 'true', error: null }, { data: null, error: { message: 'x' } }]) {
      h.rpc.mockReset().mockResolvedValue(resposta);
      const { result, unmount } = renderHook(() => useIsSuperAdmin(), { wrapper: envolver() });
      await waitFor(() => expect(h.rpc).toHaveBeenCalled());
      await new Promise((r) => setTimeout(r, 0));
      expect(result.current).toBe(false);
      unmount();
    }
  });

  it('sem login, nem pergunta ao banco', () => {
    h.user = null;
    const { result } = renderHook(() => useDonoDoApp(), { wrapper: envolver() });
    expect(result.current).toEqual({ ehDono: false, carregando: false });
    expect(h.rpc).not.toHaveBeenCalled();
  });
});
