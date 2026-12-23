import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import type { ListaDeSumidos } from '@/lib/clientesSumidos';

export interface RecusadoNoChamado {
  paciente_id: string;
  motivo: 'fora_da_lista' | 'sem_telefone' | 'contatado_nos_ultimos_30_dias';
}

export interface ResultadoDoChamado {
  campanha_id: string | null;
  total: number;
  recusados: RecusadoNoChamado[];
}

// As funções nasceram numa migração e ainda não estão nos tipos gerados do Supabase.
interface BancoDosSumidos {
  rpc(funcao: 'clientes_sumidos'): PromiseLike<{ data: ListaDeSumidos | null; error: { message: string } | null }>;
  rpc(
    funcao: 'dar_alta_cliente' | 'desfazer_alta_cliente',
    argumentos: { p_paciente: string },
  ): PromiseLike<{ error: { message: string } | null }>;
  rpc(
    funcao: 'chamar_clientes_de_volta',
    argumentos: { p_paciente_ids: string[]; p_texto: string },
  ): PromiseLike<{ data: ResultadoDoChamado | null; error: { message: string } | null }>;
}
const bancoDosSumidos = supabase as unknown as BancoDosSumidos;

export const CHAVE_DOS_SUMIDOS = 'clientes-sumidos';

export class EnvioNaoIniciou extends Error {
  constructor() {
    super('A campanha foi criada, mas o envio não começou.');
    this.name = 'EnvioNaoIniciou';
  }
}

export function useClientesSumidos() {
  const { user } = useAuth();
  return useQuery({
    queryKey: [CHAVE_DOS_SUMIDOS, user?.id],
    enabled: !!user,
    staleTime: 60_000,
    queryFn: async (): Promise<ListaDeSumidos> => {
      const { data, error } = await bancoDosSumidos.rpc('clientes_sumidos');
      if (error) throw new Error(error.message);
      return data ?? { em_dia: 0, sumidos: [] };
    },
  });
}

async function criarEIniciarEnvio(ids: string[], texto: string): Promise<ResultadoDoChamado> {
  const { data, error } = await bancoDosSumidos.rpc('chamar_clientes_de_volta', { p_paciente_ids: ids, p_texto: texto });
  if (error) throw new Error(error.message);
  if (!data) throw new Error('O servidor não respondeu.');
  if (!data.campanha_id) return data;

  const { error: erroDoEnvio } = await supabase.functions.invoke('agente-broadcast', { body: { broadcast_id: data.campanha_id } });
  if (erroDoEnvio) {
    try {
      await supabase.from('agente_broadcasts').update({ status: 'cancelado' }).eq('id', data.campanha_id);
    } catch (e) {
      // Se nem o cancelamento passar, a campanha fica parada; o servidor libera os clientes dela depois de 1 dia.
      console.error('[useClientesSumidos] não consegui cancelar a campanha parada:', e);
    }
    throw new EnvioNaoIniciou();
  }
  return data;
}

export function useAcoesDosSumidos() {
  const queryClient = useQueryClient();
  const atualizar = () => queryClient.invalidateQueries({ queryKey: [CHAVE_DOS_SUMIDOS] });

  const trocarAlta = (funcao: 'dar_alta_cliente' | 'desfazer_alta_cliente') => async (pacienteId: string) => {
    const { error } = await bancoDosSumidos.rpc(funcao, { p_paciente: pacienteId });
    if (error) throw new Error(error.message);
  };

  const darAlta = useMutation({ mutationFn: trocarAlta('dar_alta_cliente'), onSuccess: atualizar });
  const desfazerAlta = useMutation({ mutationFn: trocarAlta('desfazer_alta_cliente'), onSuccess: atualizar });
  const chamar = useMutation({
    mutationFn: ({ ids, texto }: { ids: string[]; texto: string }) => criarEIniciarEnvio(ids, texto),
    onSettled: atualizar,
  });
  return { darAlta, desfazerAlta, chamar };
}
