import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { tabela } from '@/lib/dosagem/db';
import { juntarAvaliacoes, separarArquivadas, type ExamePostural } from '@/lib/angular/avaliacoes';
import { TIPO_NOTA_LAUDO, lerDadosDoLaudo } from '@/lib/angular/laudoPostural';
import { useHistoricoDeSessoes } from '@/hooks/useHistoricoDeSessoes';

/** O prefixo `['exames-posturais', pacienteId]` é o que as telas invalidam depois de excluir ou salvar. */
export const chaveDosExamesPosturais = (pacienteId: string, doCliente = false) => ['exames-posturais', pacienteId, doCliente ? 'cliente' : 'equipe'];

/**
 * As notas de laudo postural do cliente. A equipe também pede quem fez cada nota (para avisar que só o autor exclui); o cliente não precisa
 * dessa informação e ela não vai na consulta dele.
 */
export function useExamesPosturais(pacienteId: string, doCliente = false) {
  return useQuery({
    queryKey: chaveDosExamesPosturais(pacienteId, doCliente),
    enabled: !!pacienteId,
    queryFn: async (): Promise<ExamePostural[]> => {
      const { data, error } = await tabela('notas_prontuario').select(doCliente ? 'id, created_at, dados_extras' : 'id, created_at, dados_extras, terapeuta_id')
        .eq('paciente_id', pacienteId).eq('tipo', TIPO_NOTA_LAUDO).order('created_at', { ascending: false });
      if (error) throw error;
      return ((data ?? []) as { id: string; created_at: string; dados_extras: unknown; terapeuta_id?: string | null }[]).flatMap((n): ExamePostural[] => {
        const dados = lerDadosDoLaudo(n.dados_extras);
        return dados ? [{ id: n.id, criadaEm: n.created_at, autorId: n.terapeuta_id ?? null, dados }] : [];
      });
    },
  });
}

/**
 * Avaliações por foto do cliente (posições salvas + laudo), da mais recente para a mais antiga. O cliente só enxerga o laudo: as notas de
 * análise nunca são pedidas para ele (a consulta do histórico fica desligada sem o id).
 *
 * `avaliacoes` são as em uso e `arquivadas` as que o profissional arquivou (basta uma nota da avaliação ter a marca). `sessoes` são as
 * sessões das avaliações em uso, na ordem do histórico: é o que a comparação e a evolução recebem. `exames` continua com todos os laudos,
 * arquivados ou não: arquivar não muda o que o cliente vê.
 */
export function useAvaliacoesPosturais(pacienteId: string, doCliente = false) {
  const exames = useExamesPosturais(pacienteId, doCliente);
  const historico = useHistoricoDeSessoes(doCliente ? '' : pacienteId);
  const separadas = useMemo(() => separarArquivadas(juntarAvaliacoes(historico.todas, exames.data ?? [])), [historico.todas, exames.data]);
  const sessoes = useMemo(() => {
    const arquivadas = new Set(separadas.arquivadas.map((a) => a.id));
    return historico.todas.filter((s) => !arquivadas.has(s.id));
  }, [historico.todas, separadas.arquivadas]);
  return {
    exames, avaliacoes: separadas.ativas, arquivadas: separadas.arquivadas, sessoes,
    carregando: exames.isLoading || (!doCliente && historico.carregando),
    erro: exames.isError || (!doCliente && historico.erro),
  };
}
