import { useMutation, useQueryClient } from '@tanstack/react-query';
import { tabela } from '@/lib/dosagem/db';
import { invalidarFontesClinicas } from '@/hooks/useFontesClinicas';

/** Exclui um exame presencial. O banco só deixa quem o registrou apagar: sem linha devolvida, nada foi excluído. */
export function useExcluirExamePresencial(pacienteId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await tabela('exames_presenciais').delete().eq('id', id).select('id');
      if (error) throw new Error(error.message);
      if (!data?.length) throw new Error('Só quem registrou o exame pode excluí-lo.');
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['exames-presenciais', pacienteId] });
      void invalidarFontesClinicas(qc, pacienteId);
    },
  });
}
