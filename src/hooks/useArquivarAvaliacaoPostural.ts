import { useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { alterarArquivoDaAvaliacao, type AcaoDeArquivo, type ResultadoDoArquivamento } from '@/lib/angular/arquivarAvaliacao';
import { atualizarListasDaAvaliacao } from '@/hooks/useExcluirAvaliacaoPostural';

/**
 * Arquiva ou restaura uma avaliação postural inteira (as notas das posições e a do laudo). As listas são atualizadas depois de qualquer
 * tentativa, até quando falha: uma falha no meio pode ter regravado parte das notas, e a tela não deve ficar com o estado antigo.
 */
export function useArquivarAvaliacaoPostural(pacienteId: string) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [ocupado, setOcupado] = useState(false);
  const alterar = useCallback(async (sessaoId: string, acao: AcaoDeArquivo): Promise<ResultadoDoArquivamento> => {
    setOcupado(true);
    try {
      const resultado = await alterarArquivoDaAvaliacao({ pacienteId, sessaoId, userId: user?.id, acao });
      atualizarListasDaAvaliacao(qc, pacienteId, sessaoId, 'reler');
      return resultado;
    } finally {
      setOcupado(false);
    }
  }, [pacienteId, qc, user?.id]);
  const arquivar = useCallback((sessaoId: string) => alterar(sessaoId, 'arquivar'), [alterar]);
  const restaurar = useCallback((sessaoId: string) => alterar(sessaoId, 'restaurar'), [alterar]);
  return { arquivar, restaurar, ocupado };
}
