import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { criarBancoFalso, type BancoFalso } from './helpers/bancoFalso';

const h = vi.hoisted(() => ({ banco: null as unknown as BancoFalso }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: (t: string) => h.banco.from(t), storage: { from: () => ({}) } } }));

import { useLaudoDaSessao } from '@/hooks/useLaudoDaSessao';
import { montarItens, montarLaudoLiberado } from '@/lib/angular/laudoPostural';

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

  const ARQUIVADA = { em: '2026-12-23T10:00:00.000Z', por: 'prof-1' };
  const laudoGuardado = (extra: Record<string, unknown> = {}) => ({
    id: 'l1', paciente_id: 'p1', tipo: 'laudo_postural', terapeuta_id: 'prof-1', referencia_id: 's1', created_at: '2026-12-21T12:00:00.000Z',
    dados_extras: { esquema: 1, sessao_id: 's1', revisao: {}, liberado: null, ...extra },
  });

  it('salvar a revisão de um laudo de avaliação arquivada mantém a marca, e liberar também', async () => {
    const { hook } = montar({ notas_prontuario: [laudoGuardado({ arquivada: ARQUIVADA })] });
    await waitFor(() => expect(hook.result.current.nota?.id).toBe('l1'));
    expect(hook.result.current.nota?.dados.arquivada).toEqual(ARQUIVADA);
    const revisao = { 'frente:ombros': { estado: 'confirmado' as const, mostrarCliente: true, revisadoEm: '2026-12-24T10:00:00.000Z' } };
    await act(async () => { await hook.result.current.salvar.mutateAsync({ revisao }); });
    expect(h.banco.tabelas.notas_prontuario[0].dados_extras).toMatchObject({ arquivada: ARQUIVADA, revisao });
    await act(async () => { await hook.result.current.salvar.mutateAsync({ revisao, liberado: { liberadoEm: '2026-12-24T11:00:00.000Z', itens: [] } }); });
    expect(h.banco.tabelas.notas_prontuario[0].dados_extras).toMatchObject({ arquivada: ARQUIVADA, liberado: { liberadoEm: '2026-12-24T11:00:00.000Z' } });
    expect(hook.result.current.nota?.dados.arquivada).toEqual(ARQUIVADA);
  });

  it('salvar a revisão de um laudo em uso não cria marca de arquivada', async () => {
    const { hook } = montar({ notas_prontuario: [laudoGuardado()] });
    await waitFor(() => expect(hook.result.current.nota?.id).toBe('l1'));
    await act(async () => { await hook.result.current.salvar.mutateAsync({ revisao: {} }); });
    expect(Object.keys(h.banco.tabelas.notas_prontuario[0].dados_extras)).not.toContain('arquivada');
    expect(hook.result.current.nota?.dados).not.toHaveProperty('arquivada');
  });

  it('ao liberar, o texto da nota lista os achados na ordem do laudo, da cabeça aos pés, e o laudo guardado tem a mesma ordem', async () => {
    const { hook } = montar({ notas_prontuario: [laudoGuardado()] });
    await waitFor(() => expect(hook.result.current.nota?.id).toBe('l1'));
    const medida = (id: string, graus: number, texto: string) => ({ id, graus, texto });
    const itens = montarItens([
      { posicao: 'frente', medidas: [medida('pelve', 4, 'Pelve inclinada.'), medida('cabeca', 4, 'Cabeça de lado.')] },
      { posicao: 'costas', medidas: [medida('ombros', 2, 'Ombro mais alto.')] },
    ], 30, Object.fromEntries(['frente:pelve', 'frente:cabeca', 'costas:ombros'].map((c) => [c, { estado: 'confirmado' as const, mostrarCliente: true }])));
    await act(async () => { await hook.result.current.salvar.mutateAsync({ revisao: {}, liberado: montarLaudoLiberado(itens, new Date('2026-12-27T12:00:00Z')) }); });
    const nota = h.banco.tabelas.notas_prontuario[0];
    expect(nota.titulo).toBe('Laudo postural');
    expect(nota.descricao).toBe('Cabeça (4,0°): Cabeça de lado.\nOmbros (2,0°): Ombro mais alto.\nPelve (4,0°): Pelve inclinada.');
    expect((nota.dados_extras as { liberado: { itens: { regiao: string }[] } }).liberado.itens.map((i) => i.regiao)).toEqual(['Cabeça', 'Ombros', 'Pelve']);
  });

  it('se o salvamento falhar, a lista não é refeita à toa', async () => {
    const { invalidar, hook } = montar();
    await waitFor(() => expect(hook.result.current.carregando).toBe(false));
    h.banco.falharEscritaQuando(() => true, 'sem permissão');
    await act(async () => { await hook.result.current.salvar.mutateAsync({ revisao: {} }).catch(() => undefined); });
    expect(invalidar).not.toHaveBeenCalled();
  });
});
