import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { agruparPorSessao, type NotaDeAnalise } from '@/lib/angular/sessao';
import { tabela } from '@/lib/dosagem/db';

export const chaveDoHistorico = (pacienteId: string) => ['analise-angular-historico', pacienteId];

/** Quantas notas de análise angular o histórico pede: a lista mistura vídeo e foto, e cada sessão usa até quatro notas. */
export const LIMITE_DO_HISTORICO = 300;

/**
 * Sessões anteriores do paciente, da mais recente para a mais antiga. A consulta é só por tipo; o agrupamento por sessão
 * (e o descarte das notas de vídeo, que não têm vista) acontece aqui no navegador. `sessoes` são as avaliações em uso: as arquivadas
 * ficam de fora para a escolha da avaliação anterior, a comparação e a evolução não as enxergarem. `arquivadas` são só as arquivadas e
 * `todas` são as duas juntas (a lista de avaliações precisa das duas para casar cada sessão com o seu laudo).
 */
export function useHistoricoDeSessoes(pacienteId: string) {
  const { data = [], isLoading, isError } = useQuery({
    queryKey: chaveDoHistorico(pacienteId),
    enabled: !!pacienteId,
    queryFn: async () => {
      const { data: linhas, error } = await tabela('notas_prontuario').select('id, created_at, dados_extras, terapeuta_id')
        .eq('paciente_id', pacienteId).eq('tipo', 'analise_angular').order('created_at', { ascending: false }).limit(LIMITE_DO_HISTORICO);
      if (error) throw error;
      return (linhas ?? []) as NotaDeAnalise[];
    },
  });
  const todas = useMemo(() => agruparPorSessao(data), [data]);
  const sessoes = useMemo(() => todas.filter((s) => !s.arquivadaEm), [todas]);
  const arquivadas = useMemo(() => todas.filter((s) => !!s.arquivadaEm), [todas]);
  return { sessoes, arquivadas, todas, carregando: isLoading, erro: isError };
}
