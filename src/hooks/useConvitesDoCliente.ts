import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { ConvitesDoCliente } from '@/lib/convitesDoCliente';

// As funções dos convites nasceram numa migração e ainda não estão nos tipos gerados do Supabase.
type Resposta<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;
interface BancoDosConvites {
  rpc(funcao: 'bonus_convites_do_cliente', argumentos: { p_paciente_id: string }): Resposta<ConvitesDoCliente>;
}
const banco = supabase as unknown as BancoDosConvites;

export const CHAVE_DOS_CONVITES = 'convites-do-cliente';

export function useConvitesDoCliente(pacienteId: string | undefined, habilitado: boolean) {
  return useQuery({
    queryKey: [CHAVE_DOS_CONVITES, pacienteId],
    enabled: !!pacienteId && habilitado,
    staleTime: 30_000,
    retry: 1,
    queryFn: async (): Promise<ConvitesDoCliente> => {
      const { data, error } = await banco.rpc('bonus_convites_do_cliente', { p_paciente_id: pacienteId as string });
      if (error) throw new Error(error.message);
      return data ?? { ativo: false };
    },
  });
}
