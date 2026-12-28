import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import type { SessaoDoCaixa } from '@/lib/clinica/caixaDoDia';

type Retorno<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;

// A função nasceu numa migração e ainda não está nos tipos gerados do Supabase.
interface BancoDoCaixa {
  rpc(funcao: 'caixa_sessoes_do_dia'): Retorno<SessaoDoCaixa[]>;
}
const bancoDoCaixa = supabase as unknown as BancoDoCaixa;

/** A chave das vendas do caixa é só esta; as sessões ficam logo abaixo dela, então invalidar esta chave refaz as duas listas. */
export const CHAVE_DO_CAIXA = 'caixa-do-dia';

/**
 * Sessões avulsas pagas hoje. O servidor decide o que cada pessoa vê: o administrador recebe as da clínica
 * toda; a recepção, só as que ela mesma registrou hoje.
 */
export function useSessoesDoCaixa() {
  const { user } = useAuth();
  return useQuery({
    queryKey: [CHAVE_DO_CAIXA, 'sessoes', user?.id],
    enabled: !!user,
    queryFn: async (): Promise<SessaoDoCaixa[]> => {
      const { data, error } = await bancoDoCaixa.rpc('caixa_sessoes_do_dia');
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}
