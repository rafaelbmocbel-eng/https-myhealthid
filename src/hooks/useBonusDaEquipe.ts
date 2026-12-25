import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { CHAVE_DO_CARTAO_DA_EQUIPE, CHAVE_DOS_CARTOES, SemAcessoAoCartao } from '@/hooks/useCartaoDaEquipe';
import type { BonusNaGaveta, CandidatoAoPiloto, PilotoDoBonus, ProgramaComCatalogo, TrocasDaEquipe } from '@/lib/bonusDaEquipe';

// As funções do bônus nasceram numa migração e ainda não estão nos tipos gerados do Supabase.
type Resposta<T> = PromiseLike<{ data: T | null; error: { message: string; code?: string } | null }>;
interface BancoDoBonusDaEquipe {
  rpc(funcao: 'bonus_trocas_contagem'): Resposta<number>;
  rpc(funcao: 'bonus_trocas_da_equipe'): Resposta<TrocasDaEquipe>;
  rpc(funcao: 'bonus_entregar_troca', argumentos: { p_troca_id: string }): Resposta<{ status: string }>;
  rpc(funcao: 'bonus_recusar_troca', argumentos: { p_troca_id: string; p_motivo: string | null }): Resposta<{ status: string }>;
  rpc(funcao: 'bonus_do_cliente_da_equipe', argumentos: { p_paciente_id: string }): Resposta<BonusNaGaveta>;
  rpc(funcao: 'bonus_ajustar', argumentos: { p_paciente_id: string; p_valor: number; p_motivo: string }): Resposta<{ saldo: number }>;
  rpc(funcao: 'bonus_programa_obter'): Resposta<ProgramaComCatalogo>;
  rpc(funcao: 'bonus_programa_salvar', argumentos: { p_dados: Record<string, unknown> }): Resposta<ProgramaComCatalogo>;
  rpc(funcao: 'bonus_item_salvar', argumentos: { p_item: Record<string, unknown> }): Resposta<{ id: string; itens: ProgramaComCatalogo['itens'] }>;
  rpc(funcao: 'bonus_piloto_listar'): Resposta<PilotoDoBonus>;
  rpc(funcao: 'bonus_piloto_buscar', argumentos: { p_busca: string }): Resposta<CandidatoAoPiloto[]>;
  rpc(funcao: 'bonus_piloto_adicionar', argumentos: { p_pacientes: string[] }): Resposta<{ adicionados: number; total: number }>;
  rpc(funcao: 'bonus_piloto_tirar', argumentos: { p_paciente: string }): Resposta<{ total: number }>;
}
const banco = supabase as unknown as BancoDoBonusDaEquipe;

export const CHAVE_DA_CONTAGEM_DE_TROCAS = 'bonus-trocas-contagem';
export const CHAVE_DAS_TROCAS = 'bonus-trocas-da-equipe';
export const CHAVE_DO_BONUS_NA_GAVETA = 'bonus-na-gaveta';
export const CHAVE_DO_PROGRAMA_DE_BONUS = 'bonus-programa';
export const CHAVE_DO_PILOTO_DO_BONUS = 'bonus-piloto';
export const CHAVE_DA_BUSCA_DO_PILOTO = 'bonus-piloto-busca';

/** O servidor recusou por regra (não é o dono do programa, saldo curto...). A mensagem traz o código da regra. */
export class RecusaDoBonus extends Error {
  readonly code: string | undefined;
  constructor(mensagem: string, code?: string) {
    super(mensagem);
    this.name = 'RecusaDoBonus';
    this.code = code;
  }
}

export function erroDoServidor(erro: { message: string; code?: string }): Error {
  if (erro.code === '42501' && !/so_|dono|cliente_fora_da_equipe/.test(erro.message)) return new SemAcessoAoCartao();
  return new RecusaDoBonus(erro.message, erro.code);
}

/** Quantas trocas esperam entrega (para o aviso do menu). Falhou ou sem permissão: zero, sem barulho. */
export function useTrocasPendentes(): number {
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: [CHAVE_DA_CONTAGEM_DE_TROCAS, user?.id],
    enabled: !!user,
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<number> => {
      const { data: n, error } = await banco.rpc('bonus_trocas_contagem');
      if (error) throw erroDoServidor(error);
      return typeof n === 'number' ? n : 0;
    },
  });
  return data ?? 0;
}

export function useTrocasDaEquipe(ativo = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [CHAVE_DAS_TROCAS, user?.id],
    enabled: !!user && ativo,
    staleTime: 30_000,
    queryFn: async (): Promise<TrocasDaEquipe> => {
      const { data, error } = await banco.rpc('bonus_trocas_da_equipe');
      if (error) throw erroDoServidor(error);
      if (!data) throw new Error('O servidor não devolveu as trocas.');
      return data;
    },
  });
}

export function useAcoesDeTroca() {
  const queryClient = useQueryClient();
  const aoTerminar = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: [CHAVE_DAS_TROCAS] }),
    queryClient.invalidateQueries({ queryKey: [CHAVE_DA_CONTAGEM_DE_TROCAS] }),
    queryClient.invalidateQueries({ queryKey: [CHAVE_DO_BONUS_NA_GAVETA] }),
    queryClient.invalidateQueries({ queryKey: ['bonus-do-cliente'] }),
  ]);
  const entregar = useMutation({
    mutationFn: async (trocaId: string) => {
      const { error } = await banco.rpc('bonus_entregar_troca', { p_troca_id: trocaId });
      if (error) throw erroDoServidor(error);
    },
    onSettled: aoTerminar,
  });
  const recusar = useMutation({
    mutationFn: async ({ trocaId, motivo }: { trocaId: string; motivo: string }) => {
      const { error } = await banco.rpc('bonus_recusar_troca', { p_troca_id: trocaId, p_motivo: motivo.trim() === '' ? null : motivo.trim() });
      if (error) throw erroDoServidor(error);
    },
    onSettled: aoTerminar,
  });
  return { entregar, recusar };
}

/** O saldo do cliente na gaveta do cartão. Falha silenciosa: sem programa ou sem permissão, o bloco só não aparece. */
export function useBonusNaGaveta(pacienteId: string | undefined) {
  return useQuery({
    queryKey: [CHAVE_DO_BONUS_NA_GAVETA, pacienteId],
    enabled: !!pacienteId,
    staleTime: 30_000,
    retry: false,
    queryFn: async (): Promise<BonusNaGaveta> => {
      const { data, error } = await banco.rpc('bonus_do_cliente_da_equipe', { p_paciente_id: pacienteId as string });
      if (error) throw erroDoServidor(error);
      return data ?? { ativo: false };
    },
  });
}

export function useAjusteDeBonus(pacienteId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ valor, motivo }: { valor: number; motivo: string }) => {
      const { data, error } = await banco.rpc('bonus_ajustar', { p_paciente_id: pacienteId as string, p_valor: valor, p_motivo: motivo.trim() });
      if (error) throw erroDoServidor(error);
      return data;
    },
    onSettled: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: [CHAVE_DO_BONUS_NA_GAVETA, pacienteId] }),
      queryClient.invalidateQueries({ queryKey: [CHAVE_DO_CARTAO_DA_EQUIPE, pacienteId] }),
      queryClient.invalidateQueries({ queryKey: [CHAVE_DOS_CARTOES] }),
      queryClient.invalidateQueries({ queryKey: [CHAVE_DAS_TROCAS] }),
    ]),
  });
}

/** Regras e catálogo. Quem abre cria o programa (desligado) se ainda não existir; quem não é o administrador recebe a recusa. */
export function useProgramaDeBonus(ativo = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [CHAVE_DO_PROGRAMA_DE_BONUS, user?.id],
    enabled: !!user && ativo,
    staleTime: 30_000,
    retry: false,
    queryFn: async (): Promise<ProgramaComCatalogo> => {
      const { data, error } = await banco.rpc('bonus_programa_obter');
      if (error) throw erroDoServidor(error);
      if (!data) throw new Error('O servidor não devolveu o programa.');
      return data;
    },
  });
}

export function useSalvarPrograma() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dados: Record<string, unknown>) => {
      const { data, error } = await banco.rpc('bonus_programa_salvar', { p_dados: dados });
      if (error) throw erroDoServidor(error);
      if (!data) throw new Error('O servidor não devolveu o programa.');
      return data;
    },
    onSettled: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: [CHAVE_DO_PROGRAMA_DE_BONUS] }),
      queryClient.invalidateQueries({ queryKey: [CHAVE_DAS_TROCAS] }),
      queryClient.invalidateQueries({ queryKey: ['bonus-do-cliente'] }),
    ]),
  });
}

export function useSalvarItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (item: Record<string, unknown>) => {
      const { data, error } = await banco.rpc('bonus_item_salvar', { p_item: item });
      if (error) throw erroDoServidor(error);
      return data;
    },
    onSettled: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: [CHAVE_DO_PROGRAMA_DE_BONUS] }),
      queryClient.invalidateQueries({ queryKey: ['bonus-do-cliente'] }),
    ]),
  });
}

/** Quem está no piloto do bônus (só o administrador; para os outros a recusa chega como erro). */
export function usePilotoDoBonus(ativo = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [CHAVE_DO_PILOTO_DO_BONUS, user?.id],
    enabled: !!user && ativo,
    staleTime: 15_000,
    retry: false,
    queryFn: async (): Promise<PilotoDoBonus> => {
      const { data, error } = await banco.rpc('bonus_piloto_listar');
      if (error) throw erroDoServidor(error);
      if (!data) throw new Error('O servidor não devolveu a lista do piloto.');
      return data;
    },
  });
}

/** Clientes da equipe que ainda não estão no piloto, pelo nome. Menos de 2 letras não busca. */
export function useBuscaDoPiloto(busca: string) {
  const { user } = useAuth();
  const termo = busca.trim();
  return useQuery({
    queryKey: [CHAVE_DA_BUSCA_DO_PILOTO, user?.id, termo],
    enabled: !!user && termo.length >= 2,
    staleTime: 10_000,
    retry: false,
    queryFn: async (): Promise<CandidatoAoPiloto[]> => {
      const { data, error } = await banco.rpc('bonus_piloto_buscar', { p_busca: termo });
      if (error) throw erroDoServidor(error);
      return data ?? [];
    },
  });
}

export function useAcoesDoPiloto() {
  const queryClient = useQueryClient();
  const aoTerminar = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: [CHAVE_DO_PILOTO_DO_BONUS] }),
    queryClient.invalidateQueries({ queryKey: [CHAVE_DA_BUSCA_DO_PILOTO] }),
    queryClient.invalidateQueries({ queryKey: [CHAVE_DO_PROGRAMA_DE_BONUS] }),
    queryClient.invalidateQueries({ queryKey: [CHAVE_DO_BONUS_NA_GAVETA] }),
    queryClient.invalidateQueries({ queryKey: [CHAVE_DAS_TROCAS] }),
    queryClient.invalidateQueries({ queryKey: ['bonus-do-cliente'] }),
  ]);
  const adicionar = useMutation({
    mutationFn: async (pacientes: string[]) => {
      const { data, error } = await banco.rpc('bonus_piloto_adicionar', { p_pacientes: pacientes });
      if (error) throw erroDoServidor(error);
      return data;
    },
    onSettled: aoTerminar,
  });
  const tirar = useMutation({
    mutationFn: async (paciente: string) => {
      const { data, error } = await banco.rpc('bonus_piloto_tirar', { p_paciente: paciente });
      if (error) throw erroDoServidor(error);
      return data;
    },
    onSettled: aoTerminar,
  });
  return { adicionar, tirar };
}
