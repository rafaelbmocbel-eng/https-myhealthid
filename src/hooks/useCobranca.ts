import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { invalidarAsNotas } from '@/hooks/useNotasFiscais';
import { CHAVE_DAS_MINHAS_VENDAS } from '@/hooks/useSessoesDasMinhasVendas';
import { CHAVE_DO_CAIXA } from '@/hooks/useSessoesDoCaixa';
import type {
  ArgumentosDaCobranca, CobrancaDaSessao, ListaDosAvisos, PacoteDoCliente,
} from '@/lib/cobranca';

export interface ResultadoDoRegistro {
  estado: 'registrada';
  modo: 'avulsa' | 'pacote' | 'convenio' | 'sem_cobranca';
  pacote_id: string | null;
  venda_id: string | null;
}

export interface ResultadoDoPedido {
  avisado: boolean;
  motivo?: 'ja_avisou';
}

type Retorno<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;

// As funções nasceram numa migração e ainda não estão nos tipos gerados do Supabase.
interface BancoDaCobranca {
  rpc(funcao: 'cobranca_da_sessao', argumentos: { p_agendamento: string }): Retorno<CobrancaDaSessao>;
  rpc(funcao: 'registrar_cobranca_sessao', argumentos: ArgumentosDaCobranca): Retorno<ResultadoDoRegistro>;
  rpc(funcao: 'pacotes_e_cobrancas'): Retorno<ListaDosAvisos>;
  rpc(funcao: 'dispensar_aviso_pacote', argumentos: { p_tipo: 'pacote' | 'sessao'; p_alvo: string }): PromiseLike<{ error: { message: string } | null }>;
  rpc(funcao: 'meu_pacote', argumentos: { p_paciente_id: string }): Retorno<PacoteDoCliente>;
  rpc(funcao: 'pedir_renovacao_pacote', argumentos: { p_paciente_id: string }): Retorno<ResultadoDoPedido>;
}
const bancoDaCobranca = supabase as unknown as BancoDaCobranca;

export const CHAVE_DOS_AVISOS = 'pacotes-e-cobrancas';
export const CHAVE_DA_COBRANCA = 'cobranca-da-sessao';
export const CHAVE_DO_MEU_PACOTE = 'meu-pacote';

export async function buscarCobrancaDaSessao(agendamentoId: string): Promise<CobrancaDaSessao> {
  const { data, error } = await bancoDaCobranca.rpc('cobranca_da_sessao', { p_agendamento: agendamentoId });
  if (error) throw new Error(error.message);
  if (!data) throw new Error('O servidor não devolveu a cobrança.');
  return data;
}

export function useCobrancaDaSessao(agendamentoId: string | null) {
  return useQuery({
    queryKey: [CHAVE_DA_COBRANCA, agendamentoId],
    enabled: !!agendamentoId,
    staleTime: 0,
    retry: false,
    queryFn: () => buscarCobrancaDaSessao(agendamentoId as string),
  });
}

export function useRegistrarCobranca() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (args: ArgumentosDaCobranca): Promise<ResultadoDoRegistro> => {
      const { data, error } = await bancoDaCobranca.rpc('registrar_cobranca_sessao', args);
      if (error) throw new Error(error.message);
      if (!data) throw new Error('O servidor não confirmou o registro.');
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [CHAVE_DOS_AVISOS] });
      queryClient.invalidateQueries({ queryKey: [CHAVE_DA_COBRANCA] });
      queryClient.invalidateQueries({ queryKey: ['pacotes-sessoes'] });
      queryClient.invalidateQueries({ queryKey: ['patient-session-stats'] });
      queryClient.invalidateQueries({ queryKey: [CHAVE_DO_CAIXA] });
      queryClient.invalidateQueries({ queryKey: [CHAVE_DAS_MINHAS_VENDAS] });
      queryClient.invalidateQueries({ queryKey: ['clinica-agenda'] });
      invalidarAsNotas(queryClient);
    },
  });
}

export function usePacotesECobrancas() {
  const { user } = useAuth();
  return useQuery({
    queryKey: [CHAVE_DOS_AVISOS, user?.id],
    enabled: !!user,
    staleTime: 60_000,
    queryFn: async (): Promise<ListaDosAvisos> => {
      const { data, error } = await bancoDaCobranca.rpc('pacotes_e_cobrancas');
      if (error) throw new Error(error.message);
      return data ?? { clinica_toda: false, itens: [] };
    },
  });
}

export function useDispensarAviso() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (alvo: { tipo: 'pacote' | 'sessao'; id: string }) => {
      const { error } = await bancoDaCobranca.rpc('dispensar_aviso_pacote', { p_tipo: alvo.tipo, p_alvo: alvo.id });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [CHAVE_DOS_AVISOS] }),
  });
}

export function useMeuPacote(pacienteId: string | undefined) {
  return useQuery({
    queryKey: [CHAVE_DO_MEU_PACOTE, pacienteId],
    enabled: !!pacienteId,
    staleTime: 60_000,
    queryFn: async (): Promise<PacoteDoCliente | null> => {
      const { data, error } = await bancoDaCobranca.rpc('meu_pacote', { p_paciente_id: pacienteId as string });
      if (error) throw new Error(error.message);
      return data ?? null;
    },
  });
}

export function usePedirRenovacao(pacienteId: string | undefined) {
  return useMutation({
    mutationFn: async (): Promise<ResultadoDoPedido> => {
      const { data, error } = await bancoDaCobranca.rpc('pedir_renovacao_pacote', { p_paciente_id: pacienteId as string });
      if (error) throw new Error(error.message);
      return data ?? { avisado: false };
    },
  });
}
