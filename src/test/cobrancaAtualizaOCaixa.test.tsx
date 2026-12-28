import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

// Depois que a cobrança de uma sessão é registrada, o Caixa do dia, a Agenda da clínica e "Minhas vendas" precisam buscar de novo.
// Sem isso, o dinheiro acabou de entrar e a tela continua mostrando "Sem venda" e o total antigo por alguns minutos.

const h = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { rpc: (nome: string, args?: Record<string, unknown>) => h.rpc(nome, args) },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));

import { useRegistrarCobranca } from '@/hooks/useCobranca';
import { CHAVE_DAS_MINHAS_VENDAS } from '@/hooks/useSessoesDasMinhasVendas';
import { CHAVE_DO_CAIXA } from '@/hooks/useSessoesDoCaixa';
import type { ArgumentosDaCobranca } from '@/lib/cobranca';

const AVULSA: ArgumentosDaCobranca = {
  p_agendamento: 'a1000000-0000-4000-8000-000000000001',
  p_modo: 'avulsa',
  p_valor: 180,
  p_forma: 'pix',
  p_detalhe: null,
  p_sessoes: null,
  p_salvar_padrao: false,
};

function montar() {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  cliente.setQueryData([CHAVE_DO_CAIXA], []);
  cliente.setQueryData([CHAVE_DO_CAIXA, 'sessoes', 'user-1'], []);
  cliente.setQueryData(['clinica-agenda', '2026-12-28', '2027-01-04'], []);
  cliente.setQueryData([CHAVE_DAS_MINHAS_VENDAS, 'user-1', '2026-12-01T00:00:00.000Z'], []);
  cliente.setQueryData([CHAVE_DAS_MINHAS_VENDAS, 'sessoes', 'user-1', '2026-11-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z'], []);
  cliente.setQueryData(['assunto-sem-relacao'], []);
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={cliente}>{children}</QueryClientProvider>;
  return { cliente, wrapper };
}

const invalidada = (cliente: QueryClient, chave: unknown[]) => cliente.getQueryState(chave)?.isInvalidated === true;

describe('registrar a cobrança de uma sessão atualiza o Caixa do dia, a Agenda da clínica e Minhas vendas', () => {
  beforeEach(() => {
    h.rpc.mockReset();
  });

  it('depois do registro, as vendas do caixa, as sessões do caixa e a agenda da clínica são buscadas de novo', async () => {
    h.rpc.mockResolvedValue({ data: { estado: 'registrada', modo: 'avulsa', pacote_id: null, venda_id: null }, error: null });
    const { cliente, wrapper } = montar();
    const { result } = renderHook(() => useRegistrarCobranca(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(AVULSA);
    });

    expect(h.rpc).toHaveBeenCalledWith('registrar_cobranca_sessao', AVULSA);
    await waitFor(() => expect(invalidada(cliente, [CHAVE_DO_CAIXA])).toBe(true));
    expect(invalidada(cliente, [CHAVE_DO_CAIXA, 'sessoes', 'user-1'])).toBe(true);
    expect(invalidada(cliente, ['clinica-agenda', '2026-12-28', '2027-01-04'])).toBe(true);
    expect(invalidada(cliente, ['assunto-sem-relacao'])).toBe(false);
  });

  it('as vendas do mês e as sessões cobradas de "Minhas vendas" também são buscadas de novo', async () => {
    h.rpc.mockResolvedValue({ data: { estado: 'registrada', modo: 'avulsa', pacote_id: null, venda_id: null }, error: null });
    const { cliente, wrapper } = montar();
    const { result } = renderHook(() => useRegistrarCobranca(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(AVULSA);
    });

    await waitFor(() => expect(invalidada(cliente, [CHAVE_DAS_MINHAS_VENDAS, 'user-1', '2026-12-01T00:00:00.000Z'])).toBe(true));
    expect(invalidada(cliente, [CHAVE_DAS_MINHAS_VENDAS, 'sessoes', 'user-1', '2026-11-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z'])).toBe(true);
  });

  it('se o servidor recusar (por exemplo, "ja_registrada"), nada é refeito: não houve dinheiro novo', async () => {
    h.rpc.mockResolvedValue({ data: null, error: { message: 'ja_registrada' } });
    const { cliente, wrapper } = montar();
    const { result } = renderHook(() => useRegistrarCobranca(), { wrapper });

    await act(async () => {
      await expect(result.current.mutateAsync(AVULSA)).rejects.toThrow('ja_registrada');
    });

    expect(invalidada(cliente, [CHAVE_DO_CAIXA])).toBe(false);
    expect(invalidada(cliente, [CHAVE_DO_CAIXA, 'sessoes', 'user-1'])).toBe(false);
    expect(invalidada(cliente, ['clinica-agenda', '2026-12-28', '2027-01-04'])).toBe(false);
    expect(invalidada(cliente, [CHAVE_DAS_MINHAS_VENDAS, 'user-1', '2026-12-01T00:00:00.000Z'])).toBe(false);
    expect(invalidada(cliente, [CHAVE_DAS_MINHAS_VENDAS, 'sessoes', 'user-1', '2026-11-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z'])).toBe(false);
  });
});
