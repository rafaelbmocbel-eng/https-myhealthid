import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useEhAdministradorDaClinica } from '@/hooks/useEhAdministradorDaClinica';
import {
  POR_PAGINA_DO_ACEITE, type AbaDoAceite, type FiltroDoAceite,
} from '@/lib/equipeDaClinica/aceite';
import type { ArgumentosDoCombinado } from '@/lib/equipeDaClinica/combinado';
import type { PeriodoDaEquipe } from '@/lib/equipeDaClinica/periodos';
import {
  lerFicha, lerListaDoAceite, lerResumoDaEquipe, lerResumoDoTermo,
  type FichaDaPessoa, type ListaDoAceite, type ResumoDaEquipe, type ResumoDoTermo,
} from '@/lib/equipeDaClinica/tipos';

type Retorno = PromiseLike<{ data: unknown; error: { message: string } | null }>;

// As funções nasceram em migrações e ainda não estão nos tipos gerados do Supabase.
interface BancoDaEquipe {
  rpc(funcao: 'clinica_equipe_resumo', argumentos: { p_inicio: string; p_fim: string; p_com_agenda_proxima: boolean }): Retorno;
  rpc(funcao: 'clinica_equipe_ficha', argumentos: { p_user: string; p_inicio: string; p_fim: string }): Retorno;
  rpc(funcao: 'clinica_definir_combinado', argumentos: ArgumentosDoCombinado): Retorno;
  rpc(funcao: 'clinica_termo_resumo', argumentos: { p_profissional: string | null }): Retorno;
  rpc(
    funcao: 'clinica_clientes_termo',
    argumentos: { p_aba: AbaDoAceite; p_filtro: FiltroDoAceite; p_profissional: string | null; p_limite: number; p_deslocamento: number },
  ): Retorno;
  rpc(funcao: 'clinica_registrar_pedido_aceite', argumentos: { p_paciente_ids: string[] }): Retorno;
}
const bancoDaEquipe = supabase as unknown as BancoDaEquipe;

export const CHAVE_DA_EQUIPE = 'equipe-da-clinica';
export const CHAVE_DO_TERMO = 'equipe-termo';

const MENSAGEM_DE_RESPOSTA_ESTRANHA = 'O servidor devolveu uma resposta que a tela não entendeu. Tente de novo.';

/** Cartões da tela Equipe: uma linha por pessoa, no período escolhido. Os próximos 7 dias só são pedidos quando a tela os mostra. */
export function useResumoDaEquipe(periodo: PeriodoDaEquipe, comAgendaProxima: boolean) {
  const { user } = useAuth();
  const administrador = useEhAdministradorDaClinica();
  return useQuery({
    queryKey: [CHAVE_DA_EQUIPE, 'resumo', user?.id, periodo.inicio, periodo.fim, comAgendaProxima],
    enabled: !!user && administrador,
    staleTime: 30_000,
    retry: false,
    queryFn: async (): Promise<ResumoDaEquipe> => {
      const { data, error } = await bancoDaEquipe.rpc('clinica_equipe_resumo', {
        p_inicio: periodo.inicio, p_fim: periodo.fim, p_com_agenda_proxima: comAgendaProxima,
      });
      if (error) throw new Error(error.message);
      const lido = lerResumoDaEquipe(data);
      if (!lido) throw new Error(MENSAGEM_DE_RESPOSTA_ESTRANHA);
      return lido;
    },
  });
}

/** O mesmo período, só para comparar (a tela não mostra pessoas deste resumo, só o total). Fica desligado em "Hoje". */
export function useResumoParaComparar(periodo: { inicio: string; fim: string } | null) {
  const { user } = useAuth();
  const administrador = useEhAdministradorDaClinica();
  return useQuery({
    queryKey: [CHAVE_DA_EQUIPE, 'comparar', user?.id, periodo?.inicio, periodo?.fim],
    enabled: !!user && administrador && periodo !== null,
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<ResumoDaEquipe> => {
      if (!periodo) throw new Error('Sem período para comparar.');
      const { data, error } = await bancoDaEquipe.rpc('clinica_equipe_resumo', {
        p_inicio: periodo.inicio, p_fim: periodo.fim, p_com_agenda_proxima: false,
      });
      if (error) throw new Error(error.message);
      const lido = lerResumoDaEquipe(data);
      if (!lido) throw new Error(MENSAGEM_DE_RESPOSTA_ESTRANHA);
      return lido;
    },
  });
}

export function useFichaDaPessoa(userId: string | undefined, periodo: PeriodoDaEquipe) {
  const { user } = useAuth();
  const administrador = useEhAdministradorDaClinica();
  return useQuery({
    queryKey: [CHAVE_DA_EQUIPE, 'ficha', user?.id, userId, periodo.inicio, periodo.fim],
    enabled: !!user && administrador && !!userId,
    staleTime: 30_000,
    retry: false,
    queryFn: async (): Promise<FichaDaPessoa> => {
      if (!userId) throw new Error('Pessoa não informada.');
      const { data, error } = await bancoDaEquipe.rpc('clinica_equipe_ficha', {
        p_user: userId, p_inicio: periodo.inicio, p_fim: periodo.fim,
      });
      if (error) throw new Error(error.message);
      const lida = lerFicha(data);
      if (!lida) throw new Error(MENSAGEM_DE_RESPOSTA_ESTRANHA);
      return lida;
    },
  });
}

/** Salva (ou apaga, com "nenhum") o combinado de pagamento de uma pessoa. A conferência dos campos é refeita no servidor. */
export function useDefinirCombinado() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (argumentos: ArgumentosDoCombinado): Promise<void> => {
      const { error } = await bancoDaEquipe.rpc('clinica_definir_combinado', argumentos);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [CHAVE_DA_EQUIPE] }),
  });
}

export function useResumoDoTermo(profissional: string | null) {
  const { user } = useAuth();
  const administrador = useEhAdministradorDaClinica();
  return useQuery({
    queryKey: [CHAVE_DO_TERMO, 'resumo', user?.id, profissional],
    enabled: !!user && administrador,
    staleTime: 30_000,
    retry: false,
    queryFn: async (): Promise<ResumoDoTermo> => {
      const { data, error } = await bancoDaEquipe.rpc('clinica_termo_resumo', { p_profissional: profissional });
      if (error) throw new Error(error.message);
      const lido = lerResumoDoTermo(data);
      if (!lido) throw new Error(MENSAGEM_DE_RESPOSTA_ESTRANHA);
      return lido;
    },
  });
}

/** A lista do aceite, de 30 em 30. O total vem do servidor, então "ver mais" aparece só quando ainda tem. */
export function useClientesDoTermo(aba: AbaDoAceite, filtro: FiltroDoAceite, profissional: string | null) {
  const { user } = useAuth();
  const administrador = useEhAdministradorDaClinica();
  return useInfiniteQuery({
    queryKey: [CHAVE_DO_TERMO, 'lista', user?.id, aba, filtro, profissional],
    enabled: !!user && administrador,
    staleTime: 30_000,
    retry: false,
    initialPageParam: 0,
    queryFn: async ({ pageParam }): Promise<ListaDoAceite> => {
      const { data, error } = await bancoDaEquipe.rpc('clinica_clientes_termo', {
        p_aba: aba, p_filtro: filtro, p_profissional: profissional, p_limite: POR_PAGINA_DO_ACEITE, p_deslocamento: pageParam,
      });
      if (error) throw new Error(error.message);
      const lida = lerListaDoAceite(data);
      if (!lida) throw new Error(MENSAGEM_DE_RESPOSTA_ESTRANHA);
      return lida;
    },
    getNextPageParam: (ultima, todas) => {
      const carregados = todas.reduce((t, p) => t + p.itens.length, 0);
      return ultima.itens.length > 0 && carregados < ultima.total ? carregados : undefined;
    },
  });
}

/** Anota que o pedido foi aberto no WhatsApp para estes clientes. Devolve quantos foram anotados (quem já aceitou ou ficou sem telefone não entra). */
export function useRegistrarPedidoDeAceite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (pacienteIds: string[]): Promise<number> => {
      const { data, error } = await bancoDaEquipe.rpc('clinica_registrar_pedido_aceite', { p_paciente_ids: pacienteIds });
      if (error) throw new Error(error.message);
      return typeof data === 'number' ? data : 0;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [CHAVE_DO_TERMO] }),
  });
}
