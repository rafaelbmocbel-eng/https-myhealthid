import { useCallback, useState } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { excluirAvaliacaoPostural, type ResultadoDaExclusao } from '@/lib/angular/excluirAvaliacao';
import { chaveDoHistorico } from '@/hooks/useHistoricoDeSessoes';

/** Atualiza tudo o que mostra a avaliação: o histórico, o cartão do perfil, o registro cronológico e o laudo aberto da sessão. */
export function atualizarListasDaAvaliacao(qc: QueryClient, pacienteId: string, sessaoId: string) {
  void qc.invalidateQueries({ queryKey: chaveDoHistorico(pacienteId) });
  void qc.invalidateQueries({ queryKey: ['exames-posturais', pacienteId] });
  void qc.invalidateQueries({ queryKey: ['notas-prontuario'] });
  void qc.invalidateQueries({ queryKey: ['timeline_completa', pacienteId] });
  qc.removeQueries({ queryKey: ['laudo-postural', pacienteId, sessaoId] });
}

/**
 * Exclui uma avaliação postural inteira (notas das posições, laudo e fotos). As listas são atualizadas depois de qualquer tentativa, até
 * quando falha: uma falha no meio pode ter apagado as fotos, e a tela não deve continuar mostrando o que já não está completo.
 */
export function useExcluirAvaliacaoPostural(pacienteId: string) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [excluindo, setExcluindo] = useState(false);
  const excluir = useCallback(async (sessaoId: string): Promise<ResultadoDaExclusao> => {
    setExcluindo(true);
    try {
      const resultado = await excluirAvaliacaoPostural({ pacienteId, sessaoId, userId: user?.id });
      atualizarListasDaAvaliacao(qc, pacienteId, sessaoId);
      return resultado;
    } finally {
      setExcluindo(false);
    }
  }, [pacienteId, qc, user?.id]);
  return { excluir, excluindo };
}
