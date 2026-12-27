import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { criarBancoFalso, type BancoFalso, type Linha } from './helpers/bancoFalso';

const h = vi.hoisted(() => ({ banco: null as unknown as BancoFalso }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: (t: string) => h.banco.from(t), storage: { from: () => ({}) } } }));

import { useHistoricoDeSessoes } from '@/hooks/useHistoricoDeSessoes';
import { useAvaliacoesPosturais } from '@/hooks/useAvaliacoesPosturais';

afterEach(cleanup);

const PREVISTAS = ['frente', 'perfil_d', 'perfil_e', 'costas'];
const EU = 'prof-1';
const MARCA = { em: '2026-12-23T10:00:00.000Z', por: EU };

const posicao = (id: string, sessao: string, quando: string, vista: 'frente' | 'costas', arquivada = false): Linha => ({
  id, paciente_id: 'p1', tipo: 'analise_angular', terapeuta_id: EU, referencia_id: sessao, created_at: quando,
  dados_extras: {
    vista, esquema: 2, metodo: 'marcacao_manual', versao_pontos: 3,
    medidas: [{ id: 'ombros', graus: 3, texto: 'Linha dos ombros: 3,0°.' }],
    sessao: { id: sessao, ordem: 1, previstas: PREVISTAS, iniciadaEm: quando },
    ...(arquivada ? { arquivada: MARCA } : {}),
  },
});
const laudo = (id: string, sessao: string, arquivada = false, liberado = false): Linha => ({
  id, paciente_id: 'p1', tipo: 'laudo_postural', terapeuta_id: EU, referencia_id: sessao, created_at: '2026-12-21T13:00:00.000Z',
  dados_extras: {
    esquema: 1, sessao_id: sessao, revisao: {}, liberado: liberado ? { liberadoEm: '2026-12-21T14:00:00.000Z', itens: [] } : null,
    ...(arquivada ? { arquivada: MARCA } : {}),
  },
});

function montar<T>(notas: Linha[], usar: () => T) {
  h.banco = criarBancoFalso({ notas_prontuario: notas });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return renderHook(usar, { wrapper });
}

// s1: em uso. s2: arquivada (todas as notas marcadas). s3: só o laudo ficou marcado. s4: só uma posição ficou marcada.
const NOTAS: Linha[] = [
  posicao('s1-frente', 's1', '2026-12-24T12:00:00.000Z', 'frente'), laudo('s1-laudo', 's1'),
  posicao('s2-frente', 's2', '2026-12-22T12:00:00.000Z', 'frente', true), posicao('s2-costas', 's2', '2026-12-22T12:05:00.000Z', 'costas', true), laudo('s2-laudo', 's2', true, true),
  posicao('s3-frente', 's3', '2026-12-20T12:00:00.000Z', 'frente'), laudo('s3-laudo', 's3', true),
  posicao('s4-frente', 's4', '2026-12-18T12:00:00.000Z', 'frente', true), posicao('s4-costas', 's4', '2026-12-18T12:05:00.000Z', 'costas'),
];

describe('useHistoricoDeSessoes: avaliações em uso e arquivadas', () => {
  it('"sessoes" tem só as avaliações em uso; "arquivadas" só as arquivadas; "todas" as duas, da mais recente para a mais antiga', async () => {
    const { result } = montar(NOTAS, () => useHistoricoDeSessoes('p1'));
    await waitFor(() => expect(result.current.carregando).toBe(false));
    expect(result.current.sessoes.map((s) => s.id)).toEqual(['s1', 's3']);
    expect(result.current.arquivadas.map((s) => s.id)).toEqual(['s2', 's4']);
    expect(result.current.todas.map((s) => s.id)).toEqual(['s1', 's2', 's3', 's4']);
  });

  it('a sessão arquivada diz desde quando, e a em uso não diz nada', async () => {
    const { result } = montar(NOTAS, () => useHistoricoDeSessoes('p1'));
    await waitFor(() => expect(result.current.carregando).toBe(false));
    expect(result.current.arquivadas.find((s) => s.id === 's2')?.arquivadaEm).toBe(MARCA.em);
    expect(result.current.sessoes.find((s) => s.id === 's1')?.arquivadaEm).toBeUndefined();
  });

  it('uma posição marcada basta: a avaliação inteira sai das em uso, com todas as posições', async () => {
    const { result } = montar(NOTAS, () => useHistoricoDeSessoes('p1'));
    await waitFor(() => expect(result.current.carregando).toBe(false));
    const s4 = result.current.arquivadas.find((s) => s.id === 's4');
    expect(Object.keys(s4?.posicoes ?? {}).sort()).toEqual(['costas', 'frente']);
    expect(result.current.sessoes.some((s) => s.id === 's4')).toBe(false);
  });

  it('sem nenhuma arquivada, tudo continua em "sessoes" e "arquivadas" fica vazio', async () => {
    const { result } = montar(NOTAS.filter((n) => n.id === 's1-frente'), () => useHistoricoDeSessoes('p1'));
    await waitFor(() => expect(result.current.carregando).toBe(false));
    expect(result.current.sessoes.map((s) => s.id)).toEqual(['s1']);
    expect(result.current.arquivadas).toEqual([]);
  });

  it('sem cliente escolhido, nada é consultado', () => {
    const { result } = montar(NOTAS, () => useHistoricoDeSessoes(''));
    expect(result.current.sessoes).toEqual([]);
    expect(result.current.arquivadas).toEqual([]);
    expect(h.banco.operacoes).toHaveLength(0);
  });
});

describe('useAvaliacoesPosturais: o que a equipe e o cliente enxergam', () => {
  it('a equipe recebe as avaliações em uso e as arquivadas separadas, casando cada sessão com o seu laudo', async () => {
    const { result } = montar(NOTAS, () => useAvaliacoesPosturais('p1'));
    await waitFor(() => expect(result.current.carregando).toBe(false));
    expect(result.current.avaliacoes.map((a) => a.id)).toEqual(['s1']);
    expect(result.current.arquivadas.map((a) => a.id)).toEqual(['s2', 's3', 's4']);
    expect(result.current.avaliacoes[0].laudo?.id).toBe('s1-laudo');
    expect(result.current.arquivadas.find((a) => a.id === 's2')?.laudo?.id).toBe('s2-laudo');
  });

  it('só o laudo marcado já arquiva a avaliação (mesmo com as posições sem marca)', async () => {
    const { result } = montar(NOTAS, () => useAvaliacoesPosturais('p1'));
    await waitFor(() => expect(result.current.carregando).toBe(false));
    const s3 = result.current.arquivadas.find((a) => a.id === 's3');
    expect(s3?.arquivadaEm).toBe(MARCA.em);
    expect(result.current.avaliacoes.some((a) => a.id === 's3')).toBe(false);
  });

  it('as sessões da comparação e da evolução são só as das avaliações em uso, na ordem do histórico', async () => {
    const { result } = montar(NOTAS, () => useAvaliacoesPosturais('p1'));
    await waitFor(() => expect(result.current.carregando).toBe(false));
    expect(result.current.sessoes.map((s) => s.id)).toEqual(['s1']);
  });

  it('"exames" continua com todos os laudos, arquivados ou não: arquivar não muda o que o cliente vê', async () => {
    const { result } = montar(NOTAS, () => useAvaliacoesPosturais('p1'));
    await waitFor(() => expect(result.current.carregando).toBe(false));
    expect((result.current.exames.data ?? []).map((e) => e.id).sort()).toEqual(['s1-laudo', 's2-laudo', 's3-laudo']);
  });

  it('no portal do cliente os laudos vêm todos, sem pedir as notas de análise nem quem as fez', async () => {
    const { result } = montar(NOTAS, () => useAvaliacoesPosturais('p1', true));
    await waitFor(() => expect(result.current.carregando).toBe(false));
    expect((result.current.exames.data ?? []).map((e) => e.id).sort()).toEqual(['s1-laudo', 's2-laudo', 's3-laudo']);
    expect((result.current.exames.data ?? []).find((e) => e.id === 's2-laudo')?.dados.liberado).not.toBeNull();
    expect((result.current.exames.data ?? []).every((e) => e.autorId === null)).toBe(true);
    const consultas = h.banco.operacoes.filter((o) => o.tabela === 'notas_prontuario');
    expect(consultas).toHaveLength(1);
    expect(consultas[0].filtros).toContainEqual(['eq', 'tipo', 'laudo_postural']);
  });

  it('para a equipe, cada laudo diz quem o fez (é isso que trava arquivar e excluir para os outros)', async () => {
    const { result } = montar(NOTAS, () => useAvaliacoesPosturais('p1'));
    await waitFor(() => expect(result.current.carregando).toBe(false));
    expect((result.current.exames.data ?? []).every((e) => e.autorId === EU)).toBe(true);
  });

  it('sem nenhuma avaliação, tudo vazio e sem erro', async () => {
    const { result } = montar([], () => useAvaliacoesPosturais('p1'));
    await waitFor(() => expect(result.current.carregando).toBe(false));
    expect(result.current.avaliacoes).toEqual([]);
    expect(result.current.arquivadas).toEqual([]);
    expect(result.current.sessoes).toEqual([]);
    expect(result.current.erro).toBe(false);
  });
});
