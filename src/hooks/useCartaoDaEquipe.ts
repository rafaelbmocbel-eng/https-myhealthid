import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import type { CartaoDaEquipe, EscopoDosCartoes, ListaDeCartoes } from '@/lib/cartaoDaEquipe';

// As funções do cartão da equipe nasceram numa migração e ainda não estão nos tipos gerados do Supabase.
type Resposta<T> = PromiseLike<{ data: T | null; error: { message: string; code?: string } | null }>;
interface BancoDoCartaoDaEquipe {
  rpc(funcao: 'cartao_cuidado_da_equipe', argumentos: { p_paciente_id: string }): Resposta<CartaoDaEquipe>;
  rpc(funcao: 'cartoes_dos_clientes', argumentos: { p_escopo: EscopoDosCartoes }): Resposta<ListaDeCartoes>;
  rpc(
    funcao: 'marcar_beneficio_entregue' | 'desfazer_beneficio_entregue',
    argumentos: { p_paciente_id: string; p_beneficio: string },
  ): Resposta<{ entregue: boolean; mes: string }>;
}
const banco = supabase as unknown as BancoDoCartaoDaEquipe;

export const CHAVE_DO_CARTAO_DA_EQUIPE = 'cartao-da-equipe';
export const CHAVE_DOS_CARTOES = 'cartoes-dos-clientes';

/** O servidor recusou porque este cartão não é de quem pediu (colega, recepção ou outra clínica). */
export class SemAcessoAoCartao extends Error {
  constructor() {
    super('Este cartão não está disponível para você.');
    this.name = 'SemAcessoAoCartao';
  }
}

function erroDoServidor(erro: { message: string; code?: string }): Error {
  if (erro.code === '42501') return new SemAcessoAoCartao();
  return new Error(erro.message);
}

/** sempreAtual: ao abrir o cartão, busca de novo mesmo que a última resposta seja de menos de um minuto. */
export function useCartaoDaEquipe(pacienteId: string | undefined, opcoes: { sempreAtual?: boolean } = {}) {
  return useQuery({
    queryKey: [CHAVE_DO_CARTAO_DA_EQUIPE, pacienteId],
    enabled: !!pacienteId,
    staleTime: 60_000,
    refetchOnMount: opcoes.sempreAtual ? 'always' : true,
    retry: (tentativas, erro) => !(erro instanceof SemAcessoAoCartao) && tentativas < 2,
    queryFn: async (): Promise<CartaoDaEquipe> => {
      const { data, error } = await banco.rpc('cartao_cuidado_da_equipe', { p_paciente_id: pacienteId as string });
      if (error) throw erroDoServidor(error);
      if (!data) throw new Error('O servidor não devolveu o cartão.');
      return data;
    },
  });
}

export function useCartoesDosClientes(escopo: EscopoDosCartoes, ativo = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [CHAVE_DOS_CARTOES, user?.id, escopo],
    enabled: !!user && ativo,
    staleTime: 60_000,
    queryFn: async (): Promise<ListaDeCartoes> => {
      const { data, error } = await banco.rpc('cartoes_dos_clientes', { p_escopo: escopo });
      if (error) throw erroDoServidor(error);
      if (!data) throw new Error('O servidor não devolveu os cartões.');
      return data;
    },
  });
}

export function useEntregaDeBeneficio() {
  const queryClient = useQueryClient();
  const trocar = (funcao: 'marcar_beneficio_entregue' | 'desfazer_beneficio_entregue') =>
    async ({ pacienteId, beneficio }: { pacienteId: string; beneficio: string }) => {
      const { error } = await banco.rpc(funcao, { p_paciente_id: pacienteId, p_beneficio: beneficio });
      if (error) throw erroDoServidor(error);
    };
  const aoTerminar = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: [CHAVE_DO_CARTAO_DA_EQUIPE] }),
    queryClient.invalidateQueries({ queryKey: [CHAVE_DOS_CARTOES] }),
  ]);
  const marcar = useMutation({ mutationFn: trocar('marcar_beneficio_entregue'), onSuccess: aoTerminar });
  const desfazer = useMutation({ mutationFn: trocar('desfazer_beneficio_entregue'), onSuccess: aoTerminar });
  return { marcar, desfazer };
}
