import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { PagamentoRecebido, VencimentoDoPlano } from '@/lib/assinatura/receitas';

interface Resposta<T> {
  data: T | null;
  error: { message: string } | null;
}

// As funções do administrador nasceram numa migração e ainda não estão nos tipos gerados do Supabase.
interface BancoDeReceitas {
  rpc(funcao: 'admin_vencimentos_plano'): PromiseLike<Resposta<VencimentoDoPlano[]>>;
  rpc(funcao: 'admin_pagamentos_recebidos', argumentos: { p_meses: number }): PromiseLike<Resposta<PagamentoRecebido[]>>;
}
const banco = supabase as unknown as BancoDeReceitas;

export const CHAVE_DAS_RECEITAS = ['admin-receitas'] as const;
const MESES_BUSCADOS = 12;

export function useVencimentosDoPlano() {
  return useQuery({
    queryKey: [...CHAVE_DAS_RECEITAS, 'vencimentos'],
    queryFn: async (): Promise<VencimentoDoPlano[]> => {
      const { data, error } = await banco.rpc('admin_vencimentos_plano');
      if (error) throw new Error(error.message);
      return (data ?? []).map((v) => ({ ...v, valor_renovacao: Number(v.valor_renovacao) }));
    },
    staleTime: 60_000,
  });
}

export function usePagamentosRecebidos() {
  return useQuery({
    queryKey: [...CHAVE_DAS_RECEITAS, 'pagamentos'],
    queryFn: async (): Promise<PagamentoRecebido[]> => {
      const { data, error } = await banco.rpc('admin_pagamentos_recebidos', { p_meses: MESES_BUSCADOS });
      if (error) throw new Error(error.message);
      return (data ?? []).map((p) => ({ ...p, valor: Number(p.valor) }));
    },
    staleTime: 60_000,
  });
}
