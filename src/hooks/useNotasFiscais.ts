import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useEhDonoFiscal } from '@/hooks/useEhDonoFiscal';
import type {
  MotivoSemNota, NotaAnotada, NotasDoMes, PlanilhaDoMes, ResumoDasNotasPendentes,
} from '@/lib/notasFiscais/tipos';

type Retorno<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;
type RetornoSemDados = PromiseLike<{ error: { message: string } | null }>;

// As funções nasceram numa migração e ainda não estão nos tipos gerados do Supabase.
interface BancoDasNotas {
  rpc(funcao: 'notas_do_mes', argumentos: { p_mes: string }): Retorno<NotasDoMes>;
  rpc(funcao: 'nota_anotar', argumentos: { p_venda: string; p_numero: string; p_data_emissao: string; p_observacao: string | null }): RetornoSemDados;
  rpc(funcao: 'nota_nao_precisa', argumentos: { p_venda: string; p_motivo: MotivoSemNota }): RetornoSemDados;
  rpc(funcao: 'nota_desfazer', argumentos: { p_venda: string }): RetornoSemDados;
  rpc(funcao: 'notas_das_vendas', argumentos: { p_ids: string[] }): Retorno<NotaAnotada[]>;
  rpc(funcao: 'notas_pendentes_resumo'): Retorno<ResumoDasNotasPendentes>;
  rpc(
    funcao: 'notas_planilha',
    argumentos: { p_mes: string; p_profissional: string | null; p_somente_faltando: boolean; p_incluir_cpf: boolean },
  ): Retorno<PlanilhaDoMes>;
}
const bancoDasNotas = supabase as unknown as BancoDasNotas;

// Não pode ser 'notas-fiscais': esse nome já é da emissão automática, que é outra coisa.
export const CHAVE_DAS_NOTAS = 'notas-controle';
export const CHAVE_DAS_NOTAS_DAS_VENDAS = 'notas-controle-das-vendas';
export const CHAVE_DAS_NOTAS_PENDENTES = 'notas-controle-pendentes';

/** Chamada por quem mexe em dinheiro (cobrar sessão, receber, lote do convênio) e por quem anota a nota: a lista do mês e o lembrete refazem a conta. */
export function invalidarAsNotas(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: [CHAVE_DAS_NOTAS] });
  queryClient.invalidateQueries({ queryKey: [CHAVE_DAS_NOTAS_DAS_VENDAS] });
  queryClient.invalidateQueries({ queryKey: [CHAVE_DAS_NOTAS_PENDENTES] });
}

export function useNotasDoMes(mes: string) {
  const { user } = useAuth();
  const donoFiscal = useEhDonoFiscal();
  return useQuery({
    queryKey: [CHAVE_DAS_NOTAS, user?.id, mes],
    enabled: !!user && donoFiscal,
    staleTime: 30_000,
    retry: false,
    queryFn: async (): Promise<NotasDoMes> => {
      const { data, error } = await bancoDasNotas.rpc('notas_do_mes', { p_mes: mes });
      if (error) throw new Error(error.message);
      if (!data) throw new Error('O servidor não devolveu as notas do mês.');
      return data;
    },
  });
}

export interface DadosDaNota {
  vendaId: string;
  numero: string;
  data: string;
  observacao: string | null;
}

export function useAnotarNota() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dados: DadosDaNota): Promise<void> => {
      const { error } = await bancoDasNotas.rpc('nota_anotar', {
        p_venda: dados.vendaId, p_numero: dados.numero, p_data_emissao: dados.data, p_observacao: dados.observacao,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => invalidarAsNotas(queryClient),
  });
}

export function useMarcarSemNota() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dados: { vendaId: string; motivo: MotivoSemNota }): Promise<void> => {
      const { error } = await bancoDasNotas.rpc('nota_nao_precisa', { p_venda: dados.vendaId, p_motivo: dados.motivo });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => invalidarAsNotas(queryClient),
  });
}

export function useDesfazerNota() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (vendaId: string): Promise<void> => {
      const { error } = await bancoDasNotas.rpc('nota_desfazer', { p_venda: vendaId });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => invalidarAsNotas(queryClient),
  });
}

const POR_CHAMADA = 500;

/** Situação anotada das vendas (para a etiqueta em Minhas vendas). O servidor aceita 500 por chamada. */
export function useAnotacoesDasVendas(vendaIds: string[]) {
  const { user } = useAuth();
  const donoFiscal = useEhDonoFiscal();
  const chave = [...vendaIds].sort().join(',');
  return useQuery({
    queryKey: [CHAVE_DAS_NOTAS_DAS_VENDAS, user?.id, chave],
    enabled: !!user && donoFiscal && vendaIds.length > 0,
    staleTime: 30_000,
    queryFn: async (): Promise<Map<string, NotaAnotada>> => {
      const mapa = new Map<string, NotaAnotada>();
      for (let i = 0; i < vendaIds.length; i += POR_CHAMADA) {
        const { data, error } = await bancoDasNotas.rpc('notas_das_vendas', { p_ids: vendaIds.slice(i, i + POR_CHAMADA) });
        if (error) throw new Error(error.message);
        for (const nota of data ?? []) mapa.set(nota.venda_id, nota);
      }
      return mapa;
    },
  });
}

export function useNotasPendentes() {
  const { user } = useAuth();
  const donoFiscal = useEhDonoFiscal();
  return useQuery({
    queryKey: [CHAVE_DAS_NOTAS_PENDENTES, user?.id],
    enabled: !!user && donoFiscal,
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<ResumoDasNotasPendentes> => {
      const { data, error } = await bancoDasNotas.rpc('notas_pendentes_resumo');
      if (error) throw new Error(error.message);
      return data ?? { iniciou: false, meses: [] };
    },
  });
}

export interface PedidoDaPlanilha {
  mes: string;
  profissionalId: string | null;
  somenteFaltando: boolean;
  incluirCpf: boolean;
}

/** Pede ao servidor as linhas da planilha. É aqui que o servidor anota quem baixou e quando. */
export async function buscarPlanilha(pedido: PedidoDaPlanilha): Promise<PlanilhaDoMes> {
  const { data, error } = await bancoDasNotas.rpc('notas_planilha', {
    p_mes: pedido.mes,
    p_profissional: pedido.profissionalId,
    p_somente_faltando: pedido.somenteFaltando,
    p_incluir_cpf: pedido.incluirCpf,
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error('O servidor não devolveu a planilha.');
  return data;
}
