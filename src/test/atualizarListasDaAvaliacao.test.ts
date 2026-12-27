import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';

vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => ({}), storage: { from: () => ({}) } } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'prof-1' } }) }));

import { atualizarListasDaAvaliacao } from '@/hooks/useExcluirAvaliacaoPostural';

const LAUDO = ['laudo-postural', 'p1', 's1'];
const LAUDO_DE_OUTRA_SESSAO = ['laudo-postural', 'p1', 's2'];
const LISTAS = [
  ['analise-angular-historico', 'p1'],
  ['exames-posturais', 'p1', 'equipe'],
  ['exames-posturais', 'p1', 'cliente'],
  ['notas-prontuario', 'prof-1', 'p1'],
  ['timeline_completa', 'p1'],
];
const DE_OUTRO_PACIENTE = [['analise-angular-historico', 'p2'], ['exames-posturais', 'p2', 'equipe'], ['timeline_completa', 'p2']];

function memoria() {
  const qc = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  for (const k of [LAUDO, LAUDO_DE_OUTRA_SESSAO, ...LISTAS, ...DE_OUTRO_PACIENTE]) qc.setQueryData(k, { guardado: k.join('/') });
  return qc;
}
const pedeParaLerDeNovo = (qc: QueryClient, k: unknown[]) => qc.getQueryState(k)?.isInvalidated === true;

describe('atualizarListasDaAvaliacao: o que muda na memória do app depois de arquivar, restaurar ou excluir', () => {
  it('arquivar e restaurar pedem para ler de novo as listas e o laudo aberto, sem apagar nada da memória', () => {
    const qc = memoria();
    atualizarListasDaAvaliacao(qc, 'p1', 's1', 'reler');
    for (const k of [LAUDO, ...LISTAS]) {
      expect(qc.getQueryData(k), k.join('/')).toBeDefined();
      expect(pedeParaLerDeNovo(qc, k), k.join('/')).toBe(true);
    }
  });

  it('excluir tira o laudo da memória (ele deixou de existir) e pede para ler de novo as listas', () => {
    const qc = memoria();
    atualizarListasDaAvaliacao(qc, 'p1', 's1');
    expect(qc.getQueryData(LAUDO)).toBeUndefined();
    for (const k of LISTAS) expect(pedeParaLerDeNovo(qc, k), k.join('/')).toBe(true);
  });

  it('só mexe no laudo da sessão em questão e nas listas do paciente em questão', () => {
    const qc = memoria();
    atualizarListasDaAvaliacao(qc, 'p1', 's1', 'reler');
    expect(pedeParaLerDeNovo(qc, LAUDO_DE_OUTRA_SESSAO)).toBe(false);
    for (const k of DE_OUTRO_PACIENTE) expect(pedeParaLerDeNovo(qc, k), k.join('/')).toBe(false);

    atualizarListasDaAvaliacao(qc, 'p1', 's1');
    expect(qc.getQueryData(LAUDO_DE_OUTRA_SESSAO)).toBeDefined();
    for (const k of DE_OUTRO_PACIENTE) expect(pedeParaLerDeNovo(qc, k), k.join('/')).toBe(false);
  });
});
