import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { CartaoDeCuidado } from '@/lib/cartaoCuidado';

// As funções do cartão nasceram numa migração e ainda não estão nos tipos gerados do Supabase.
interface BancoDoCartao {
  rpc(
    funcao: 'cartao_cuidado',
    argumentos: { p_paciente_id: string },
  ): PromiseLike<{ data: CartaoDeCuidado | null; error: { message: string } | null }>;
  rpc(
    funcao: 'cartao_pausar' | 'cartao_retomar',
    argumentos: { p_paciente_id: string },
  ): PromiseLike<{ error: { message: string } | null }>;
}
const bancoDoCartao = supabase as unknown as BancoDoCartao;

export const CHAVE_DO_CARTAO = 'cartao-cuidado';

export function useCartaoCuidado(pacienteId: string | undefined) {
  return useQuery({
    queryKey: [CHAVE_DO_CARTAO, pacienteId],
    enabled: !!pacienteId,
    staleTime: 60_000,
    queryFn: async (): Promise<CartaoDeCuidado> => {
      const { data, error } = await bancoDoCartao.rpc('cartao_cuidado', { p_paciente_id: pacienteId as string });
      if (error) throw new Error(error.message);
      if (!data) throw new Error('O servidor não devolveu o cartão.');
      return data;
    },
  });
}

export function usePausaDoCartao(pacienteId: string | undefined) {
  const queryClient = useQueryClient();
  const trocar = (funcao: 'cartao_pausar' | 'cartao_retomar') => async () => {
    const { error } = await bancoDoCartao.rpc(funcao, { p_paciente_id: pacienteId as string });
    if (error) throw new Error(error.message);
  };
  const aoTerminar = () => queryClient.invalidateQueries({ queryKey: [CHAVE_DO_CARTAO, pacienteId] });
  const pausar = useMutation({ mutationFn: trocar('cartao_pausar'), onSuccess: aoTerminar });
  const retomar = useMutation({ mutationFn: trocar('cartao_retomar'), onSuccess: aoTerminar });
  return { pausar, retomar };
}
