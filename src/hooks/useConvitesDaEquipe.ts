import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { CHAVE_DOS_CARTOES } from '@/hooks/useCartaoDaEquipe';
import { erroDoServidor } from '@/hooks/useBonusDaEquipe';
import type { ClienteDaBusca, ConviteNaGaveta, ConvitesDaEquipe, ModoDaBusca } from '@/lib/convitesDaEquipe';
import type { TipoDeConvite } from '@/lib/convitesDoCliente';

// As funções dos convites nasceram numa migração e ainda não estão nos tipos gerados do Supabase.
type Resposta<T> = PromiseLike<{ data: T | null; error: { message: string; code?: string } | null }>;
interface BancoDosConvitesDaEquipe {
  rpc(funcao: 'bonus_convites_da_equipe'): Resposta<ConvitesDaEquipe>;
  rpc(funcao: 'bonus_convite_da_equipe', argumentos: { p_paciente_id: string }): Resposta<ConviteNaGaveta>;
  rpc(funcao: 'bonus_convite_buscar', argumentos: { p_busca: string; p_modo: ModoDaBusca }): Resposta<ClienteDaBusca[]>;
  rpc(funcao: 'bonus_convite_registrar_indicacao', argumentos: { p_convidado: string; p_convidador: string; p_tipo: TipoDeConvite; p_motivo: string }): Resposta<{ id: string }>;
  rpc(funcao: 'bonus_convite_cancelar', argumentos: { p_convite: string; p_motivo: string }): Resposta<{ situacao: string }>;
}
const banco = supabase as unknown as BancoDosConvitesDaEquipe;

export const CHAVE_DOS_CONVITES_DA_EQUIPE = 'bonus-convites-da-equipe';
export const CHAVE_DO_CONVITE_NA_GAVETA = 'bonus-convite-na-gaveta';
const CHAVE_DA_BUSCA_DE_CONVITE = 'bonus-convite-busca';

export function useConvitesDaEquipe(ativo = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [CHAVE_DOS_CONVITES_DA_EQUIPE, user?.id],
    enabled: !!user && ativo,
    staleTime: 30_000,
    retry: false,
    queryFn: async (): Promise<ConvitesDaEquipe> => {
      const { data, error } = await banco.rpc('bonus_convites_da_equipe');
      if (error) throw erroDoServidor(error);
      if (!data) throw new Error('O servidor não devolveu os convites.');
      return data;
    },
  });
}

/** Por quem o cliente foi indicado e quantos ele já convidou. Falha silenciosa: sem convites ligados ou sem permissão, o bloco só não aparece. */
export function useConviteNaGaveta(pacienteId: string | undefined) {
  return useQuery({
    queryKey: [CHAVE_DO_CONVITE_NA_GAVETA, pacienteId],
    enabled: !!pacienteId,
    staleTime: 30_000,
    retry: false,
    queryFn: async (): Promise<ConviteNaGaveta> => {
      const { data, error } = await banco.rpc('bonus_convite_da_equipe', { p_paciente_id: pacienteId as string });
      if (error) throw erroDoServidor(error);
      return data ?? { ativo: false };
    },
  });
}

/** Só pergunta ao servidor com pelo menos 2 letras; o servidor devolve no máximo 8 clientes, só com nome e profissional. */
export function useBuscaParaConvite(busca: string, modo: ModoDaBusca, ativo = true) {
  const termo = busca.trim();
  return useQuery({
    queryKey: [CHAVE_DA_BUSCA_DE_CONVITE, modo, termo],
    enabled: ativo && termo.length >= 2,
    staleTime: 15_000,
    retry: false,
    queryFn: async (): Promise<ClienteDaBusca[]> => {
      const { data, error } = await banco.rpc('bonus_convite_buscar', { p_busca: termo, p_modo: modo });
      if (error) throw erroDoServidor(error);
      return data ?? [];
    },
  });
}

function useAoMudarUmConvite() {
  const queryClient = useQueryClient();
  return () => Promise.all([
    queryClient.invalidateQueries({ queryKey: [CHAVE_DOS_CONVITES_DA_EQUIPE] }),
    queryClient.invalidateQueries({ queryKey: [CHAVE_DO_CONVITE_NA_GAVETA] }),
    queryClient.invalidateQueries({ queryKey: [CHAVE_DA_BUSCA_DE_CONVITE] }),
    queryClient.invalidateQueries({ queryKey: [CHAVE_DOS_CARTOES] }),
  ]);
}

export function useRegistrarIndicacao() {
  const aoTerminar = useAoMudarUmConvite();
  return useMutation({
    mutationFn: async (dados: { convidadoId: string; convidadorId: string; tipo: TipoDeConvite; motivo: string }) => {
      const { data, error } = await banco.rpc('bonus_convite_registrar_indicacao', {
        p_convidado: dados.convidadoId, p_convidador: dados.convidadorId, p_tipo: dados.tipo, p_motivo: dados.motivo.trim(),
      });
      if (error) throw erroDoServidor(error);
      return data;
    },
    onSettled: aoTerminar,
  });
}

export function useCancelarConvite() {
  const aoTerminar = useAoMudarUmConvite();
  return useMutation({
    mutationFn: async ({ conviteId, motivo }: { conviteId: string; motivo: string }) => {
      const { error } = await banco.rpc('bonus_convite_cancelar', { p_convite: conviteId, p_motivo: motivo.trim() });
      if (error) throw erroDoServidor(error);
    },
    onSettled: aoTerminar,
  });
}
