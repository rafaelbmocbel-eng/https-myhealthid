import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { mensagemErroAssinatura, type Periodo } from '@/lib/assinatura/planoProfissional';
import type { ChavePixDaPlataforma } from '@/lib/assinatura/pix';
import { CHAVE_DAS_RECEITAS } from '@/hooks/useReceitasVencimentos';

export interface PagamentoAConfirmar {
  id: string;
  nome: string;
  email: string | null;
  plano_nome: string;
  periodo: Periodo;
  valor: number;
  avisado_em: string;
  comprovante_path: string | null;
  renovacao: boolean;
}

interface Resposta<T> {
  data: T | null;
  error: { message: string } | null;
}

// As funções do administrador nasceram numa migração e ainda não estão nos tipos gerados do Supabase.
interface BancoDoAdministrador {
  rpc(funcao: 'admin_pagamentos_plano'): PromiseLike<Resposta<PagamentoAConfirmar[]>>;
  rpc(funcao: 'admin_confirmar_pagamento_plano', argumentos: { p_pedido_id: string }): PromiseLike<Resposta<string>>;
  rpc(funcao: 'admin_recusar_pagamento_plano', argumentos: { p_pedido_id: string; p_motivo: string }): PromiseLike<Resposta<null>>;
  rpc(funcao: 'admin_pix_config'): PromiseLike<Resposta<ChavePixDaPlataforma | null>>;
  rpc(funcao: 'admin_definir_pix', argumentos: { p_chave: string; p_recebedor: string; p_cidade: string }): PromiseLike<Resposta<null>>;
}
const banco = supabase as unknown as BancoDoAdministrador;

const CHAVE_DA_FILA = ['admin-pagamentos-plano'] as const;
const CHAVE_DO_PIX = ['admin-pix-config'] as const;

export function useAdminPagamentosPlano(ligado = true) {
  return useQuery({
    queryKey: CHAVE_DA_FILA,
    enabled: ligado,
    queryFn: async (): Promise<PagamentoAConfirmar[]> => {
      const { data, error } = await banco.rpc('admin_pagamentos_plano');
      if (error) throw new Error(error.message);
      return (data ?? []).map((p) => ({ ...p, valor: Number(p.valor) }));
    },
    staleTime: 30_000,
  });
}

/** Quantos pagamentos esperam confirmação (0 quando não é o administrador). */
export function useAdminPagamentosPendentes(ehAdministrador: boolean): number {
  const { data } = useAdminPagamentosPlano(ehAdministrador);
  return ehAdministrador ? data?.length ?? 0 : 0;
}

export function useConfirmarPagamentoDePlano() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (pedidoId: string): Promise<string> => {
      const { data, error } = await banco.rpc('admin_confirmar_pagamento_plano', { p_pedido_id: pedidoId });
      if (error) throw new Error(mensagemErroAssinatura(error.message));
      return data as string;
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: CHAVE_DA_FILA });
      void qc.invalidateQueries({ queryKey: CHAVE_DAS_RECEITAS });
    },
  });
}

export function useRecusarPagamentoDePlano() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ pedidoId, motivo }: { pedidoId: string; motivo: string }): Promise<void> => {
      const { error } = await banco.rpc('admin_recusar_pagamento_plano', { p_pedido_id: pedidoId, p_motivo: motivo });
      if (error) throw new Error(mensagemErroAssinatura(error.message));
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: CHAVE_DA_FILA });
      void qc.invalidateQueries({ queryKey: CHAVE_DAS_RECEITAS });
    },
  });
}

export function usePixDoAdministrador(ligado = true) {
  return useQuery({
    queryKey: CHAVE_DO_PIX,
    enabled: ligado,
    queryFn: async (): Promise<ChavePixDaPlataforma | null> => {
      const { data, error } = await banco.rpc('admin_pix_config');
      if (error) throw new Error(error.message);
      return data ?? null;
    },
  });
}

export function useDefinirPix() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (config: ChavePixDaPlataforma): Promise<void> => {
      const { error } = await banco.rpc('admin_definir_pix', {
        p_chave: config.chave,
        p_recebedor: config.recebedor,
        p_cidade: config.cidade,
      });
      if (error) throw new Error(mensagemErroAssinatura(error.message));
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: CHAVE_DO_PIX });
      void qc.invalidateQueries({ queryKey: ['assinatura-pix'] });
    },
  });
}
