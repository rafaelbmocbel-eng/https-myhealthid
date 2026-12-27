import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { criarBancoFalso, type BancoFalso } from './helpers/bancoFalso';

const h = vi.hoisted(() => ({ banco: null as unknown as BancoFalso }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: (t: string) => h.banco.from(t), storage: { from: () => ({}) } } }));

import { useLaudoDaSessao } from '@/hooks/useLaudoDaSessao';

afterEach(cleanup);

function montar(inicial: Record<string, Array<Record<string, unknown>>> = { notas_prontuario: [] }) {
  h.banco = criarBancoFalso(inicial);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidar = vi.spyOn(qc, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  const hook = renderHook(() => useLaudoDaSessao({ pacienteId: 'p1', sessaoId: 's1', userId: 'prof-1' }), { wrapper });
  return { qc, invalidar, hook };
}

describe('Salvar o laudo atualiza a lista de avaliações', () => {
  it('ao criar o laudo, a lista de avaliações do cliente refaz a consulta (para mostrar "Laudo em revisão" sem esperar)', async () => {
    const { invalidar, hook } = montar();
    await waitFor(() => expect(hook.result.current.carregando).toBe(false));
    await act(async () => { await hook.result.current.salvar.mutateAsync({ revisao: {} }); });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['exames-posturais', 'p1'] });
    expect(h.banco.tabelas.notas_prontuario).toHaveLength(1);
  });

  it('ao liberar um laudo que já existia, também refaz', async () => {
    const { invalidar, hook } = montar({
      notas_prontuario: [{ id: 'l1', paciente_id: 'p1', tipo: 'laudo_postural', terapeuta_id: 'prof-1', referencia_id: 's1', created_at: '2026-12-21T12:00:00.000Z', dados_extras: { esquema: 1, sessao_id: 's1', revisao: {}, liberado: null } }],
    });
    await waitFor(() => expect(hook.result.current.nota?.id).toBe('l1'));
    await act(async () => { await hook.result.current.salvar.mutateAsync({ revisao: {}, liberado: { liberadoEm: '2026-12-21T13:00:00.000Z', itens: [] } }); });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['exames-posturais', 'p1'] });
    expect(h.banco.tabelas.notas_prontuario).toHaveLength(1);
  });

  it('se o salvamento falhar, a lista não é refeita à toa', async () => {
    const { invalidar, hook } = montar();
    await waitFor(() => expect(hook.result.current.carregando).toBe(false));
    h.banco.falharEscritaQuando(() => true, 'sem permissão');
    await act(async () => { await hook.result.current.salvar.mutateAsync({ revisao: {} }).catch(() => undefined); });
    expect(invalidar).not.toHaveBeenCalled();
  });
});
