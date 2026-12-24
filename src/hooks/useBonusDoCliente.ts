import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { BonusDoCliente, LancamentoDoExtrato, PedidoDeTroca } from '@/lib/bonusDoCliente';

// As funções do bônus nasceram numa migração e ainda não estão nos tipos gerados do Supabase.
type Resposta<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;
interface BancoDoBonus {
  rpc(funcao: 'bonus_do_cliente', argumentos: { p_paciente_id: string }): Resposta<BonusDoCliente>;
  rpc(funcao: 'bonus_extrato_do_cliente', argumentos: { p_paciente_id: string; p_limite: number }): Resposta<LancamentoDoExtrato[]>;
  rpc(
    funcao: 'bonus_pedir_troca',
    argumentos: { p_paciente_id: string; p_item_id: string },
  ): Resposta<PedidoDeTroca & { saldo: number }>;
  rpc(funcao: 'bonus_cancelar_troca', argumentos: { p_troca_id: string }): Resposta<{ status: string; saldo: number }>;
}
const banco = supabase as unknown as BancoDoBonus;

export const CHAVE_DO_BONUS = 'bonus-do-cliente';
export const CHAVE_DO_EXTRATO = 'bonus-extrato-do-cliente';

/** Falha do servidor com o código que ele escreveu na mensagem (saldo_insuficiente, limite_do_periodo...). */
export class ErroDoBonus extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroDoBonus';
  }
}

export function useBonusDoCliente(pacienteId: string | undefined) {
  return useQuery({
    queryKey: [CHAVE_DO_BONUS, pacienteId],
    enabled: !!pacienteId,
    staleTime: 30_000,
    retry: 1,
    queryFn: async (): Promise<BonusDoCliente> => {
      const { data, error } = await banco.rpc('bonus_do_cliente', { p_paciente_id: pacienteId as string });
      if (error) throw new ErroDoBonus(error.message);
      return data ?? { ativo: false };
    },
  });
}

export function useExtratoDoBonus(pacienteId: string | undefined, aberto: boolean) {
  return useQuery({
    queryKey: [CHAVE_DO_EXTRATO, pacienteId],
    enabled: !!pacienteId && aberto,
    staleTime: 30_000,
    queryFn: async (): Promise<LancamentoDoExtrato[]> => {
      const { data, error } = await banco.rpc('bonus_extrato_do_cliente', { p_paciente_id: pacienteId as string, p_limite: 100 });
      if (error) throw new ErroDoBonus(error.message);
      return data ?? [];
    },
  });
}

export function useTrocasDoBonus(pacienteId: string | undefined) {
  const queryClient = useQueryClient();
  const atualizar = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: [CHAVE_DO_BONUS, pacienteId] }),
    queryClient.invalidateQueries({ queryKey: [CHAVE_DO_EXTRATO, pacienteId] }),
  ]);
  const pedir = useMutation({
    mutationFn: async (itemId: string) => {
      const { data, error } = await banco.rpc('bonus_pedir_troca', { p_paciente_id: pacienteId as string, p_item_id: itemId });
      if (error) throw new ErroDoBonus(error.message);
      if (!data) throw new ErroDoBonus('O servidor não devolveu o pedido.');
      return data;
    },
    onSettled: atualizar,
  });
  const cancelar = useMutation({
    mutationFn: async (trocaId: string) => {
      const { error } = await banco.rpc('bonus_cancelar_troca', { p_troca_id: trocaId });
      if (error) throw new ErroDoBonus(error.message);
    },
    onSettled: atualizar,
  });
  return { pedir, cancelar };
}
