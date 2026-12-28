import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import type { SessaoCobrada } from '@/lib/vendas/sessoesNasVendas';

type Retorno<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;

// A função nasceu numa migração e ainda não está nos tipos gerados do Supabase.
interface BancoDasMinhasVendas {
  rpc(funcao: 'minhas_sessoes_cobradas', argumentos: { p_inicio: string; p_fim: string }): Retorno<SessaoCobrada[]>;
}
const bancoDasMinhasVendas = supabase as unknown as BancoDasMinhasVendas;

/** A chave das vendas do mês é só esta; as sessões ficam logo abaixo dela, então invalidar esta chave refaz as duas listas. */
export const CHAVE_DAS_MINHAS_VENDAS = 'minhas-vendas';

/**
 * Sessões avulsas já pagas, só as do próprio profissional, com o dinheiro recebido entre `desde` (inclusive) e `ate` (exclusive).
 * Convênio e sessões de pacote não vêm: o primeiro fica fora de propósito e o segundo já está na venda do pacote.
 */
export function useSessoesDasMinhasVendas(desde: Date, ate: Date) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [CHAVE_DAS_MINHAS_VENDAS, 'sessoes', user?.id, desde.toISOString(), ate.toISOString()],
    enabled: !!user,
    queryFn: async (): Promise<SessaoCobrada[]> => {
      const { data, error } = await bancoDasMinhasVendas.rpc('minhas_sessoes_cobradas', {
        p_inicio: desde.toISOString(),
        p_fim: ate.toISOString(),
      });
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}
