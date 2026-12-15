import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export const TAMANHO_MAXIMO_DO_ENDERECO = 200;

/** O endereço único da clínica. A equipe toda lê; só o administrador altera (regra no banco). */
export function useEnderecoDaClinica(clinicaId: string | undefined) {
  return useQuery<string>({
    queryKey: ['clinica-endereco', clinicaId ?? null],
    enabled: !!clinicaId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('clinicas').select('endereco').eq('id', clinicaId!).maybeSingle();
      if (error) throw error;
      return data?.endereco ?? '';
    },
  });
}

function mensagemDoErro(e: { code?: string; message?: string }): string {
  if (e.code === '23514') return `O endereço pode ter até ${TAMANHO_MAXIMO_DO_ENDERECO} letras.`;
  if (e.code === '42501') return 'Só o administrador da clínica pode fazer isso.';
  return e.message || 'Não consegui salvar agora. Tente de novo.';
}

export function useSalvarEnderecoDaClinica(clinicaId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (endereco: string) => {
      const { error } = await supabase.from('clinicas').update({ endereco: endereco.trim() || null }).eq('id', clinicaId);
      if (error) throw new Error(mensagemDoErro(error));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['clinica-endereco', clinicaId] }),
  });
}
