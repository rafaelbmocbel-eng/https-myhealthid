import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import type { ChavePixDaPlataforma } from '@/lib/assinatura/pix';
import {
  extensaoDoComprovante,
  mensagemErroAssinatura,
  problemaDoComprovante,
  type AssinaturaDoUsuario,
  type PlanoDaAssinatura,
  type Periodo,
} from '@/lib/assinatura/planoProfissional';

export interface PedidoDePlano {
  id: string;
  plano_id: string;
  periodo: Periodo;
  valor: number;
  status: 'aguardando' | 'confirmado' | 'recusado';
  avisado_em: string;
  decidido_em: string | null;
  motivo_recusa: string | null;
  comprovante_path: string | null;
}

interface Resposta<T> {
  data: T | null;
  error: { message: string } | null;
}

interface LinhaDeAssinatura {
  id: string;
  plano_id: string;
  status: string;
  origem: string | null;
  data_inicio: string | null;
  data_fim: string | null;
}

// As tabelas e funções novas nasceram numa migração e ainda não estão nos tipos gerados do Supabase.
interface BancoDeAssinatura {
  from(tabela: 'planos'): {
    select(colunas: string): PromiseLike<Resposta<PlanoDaAssinatura[]>>;
  };
  from(tabela: 'assinaturas'): {
    select(colunas: string): { eq(coluna: string, valor: string): PromiseLike<Resposta<LinhaDeAssinatura[]>> };
  };
  from(tabela: 'pedidos_pagamento_plano'): {
    select(colunas: string): {
      eq(coluna: string, valor: string): {
        order(coluna: string, opcoes: { ascending: boolean }): { limit(n: number): PromiseLike<Resposta<PedidoDePlano[]>> };
      };
    };
  };
  rpc(funcao: 'pix_para_assinatura'): PromiseLike<Resposta<ChavePixDaPlataforma | null>>;
  rpc(
    funcao: 'avisar_pagamento_plano',
    argumentos: { p_plano_id: string; p_periodo: Periodo; p_aceitou_termos: boolean; p_comprovante_path: string | null },
  ): PromiseLike<Resposta<string>>;
}
const banco = supabase as unknown as BancoDeAssinatura;

export const CHAVES_DA_ASSINATURA = {
  planos: ['assinatura-planos'] as const,
  assinaturas: (uid: string | undefined) => ['assinatura-minhas', uid] as const,
  pedidos: (uid: string | undefined) => ['assinatura-pedidos', uid] as const,
  pix: ['assinatura-pix'] as const,
};

const COLUNAS_DO_PLANO = 'id, nome, descricao, modulos, preco_mensal, limite_ia_mensal, destaque, ordem, profissionais_inclusos, preco_profissional_extra';

/** Planos que o banco deixa ler (só os ativos), do mais barato ao mais caro, como na página de preços. */
export function usePlanosDaAssinatura() {
  return useQuery({
    queryKey: CHAVES_DA_ASSINATURA.planos,
    queryFn: async (): Promise<PlanoDaAssinatura[]> => {
      const { data, error } = await banco.from('planos').select(COLUNAS_DO_PLANO);
      if (error) throw new Error(error.message);
      return [...(data ?? [])].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
    },
    staleTime: 5 * 60_000,
  });
}

export function useMinhasAssinaturas(planos: PlanoDaAssinatura[] | undefined) {
  const { user } = useAuth();
  const uid = user?.id;
  return useQuery({
    queryKey: [...CHAVES_DA_ASSINATURA.assinaturas(uid), planos?.length ?? 0],
    enabled: !!uid && !!planos,
    queryFn: async (): Promise<AssinaturaDoUsuario[]> => {
      const { data, error } = await banco
        .from('assinaturas')
        .select('id, plano_id, status, origem, data_inicio, data_fim')
        .eq('user_id', uid as string);
      if (error) throw new Error(error.message);
      const porId = new Map((planos ?? []).map((p) => [p.id, p]));
      return (data ?? []).map((a) => ({ ...a, plano: porId.get(a.plano_id) ?? null }));
    },
  });
}

export function useMeusPedidosDePlano() {
  const { user } = useAuth();
  const uid = user?.id;
  return useQuery({
    queryKey: CHAVES_DA_ASSINATURA.pedidos(uid),
    enabled: !!uid,
    queryFn: async (): Promise<PedidoDePlano[]> => {
      const { data, error } = await banco
        .from('pedidos_pagamento_plano')
        .select('id, plano_id, periodo, valor, status, avisado_em, decidido_em, motivo_recusa, comprovante_path')
        .eq('user_id', uid as string)
        .order('avisado_em', { ascending: false })
        .limit(20);
      if (error) throw new Error(error.message);
      return (data ?? []).map((p) => ({ ...p, valor: Number(p.valor) }));
    },
  });
}

/** Chave Pix da plataforma. Vem nula enquanto o administrador não a configurar. */
export function usePixDaAssinatura(ligado: boolean) {
  return useQuery({
    queryKey: CHAVES_DA_ASSINATURA.pix,
    enabled: ligado,
    queryFn: async (): Promise<ChavePixDaPlataforma | null> => {
      const { data, error } = await banco.rpc('pix_para_assinatura');
      if (error) throw new Error(error.message);
      return data ?? null;
    },
    staleTime: 60_000,
  });
}

export interface AvisoDePagamento {
  planoId: string;
  periodo: Periodo;
  aceitouTermos: boolean;
  comprovante: File | null;
}

/** "Já paguei": envia o comprovante (se houver) e cria o pedido que o administrador vai conferir. */
export function useAvisarPagamento() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (aviso: AvisoDePagamento): Promise<string> => {
      const uid = user?.id;
      if (!uid) throw new Error(mensagemErroAssinatura('nao_autenticado'));

      let caminho: string | null = null;
      if (aviso.comprovante) {
        const problema = problemaDoComprovante(aviso.comprovante);
        if (problema) throw new Error(problema);
        const nome = `${crypto.randomUUID()}.${extensaoDoComprovante(aviso.comprovante.type)}`;
        caminho = `${uid}/${nome}`;
        const envio = await supabase.storage
          .from('comprovantes-assinatura')
          .upload(caminho, aviso.comprovante, { contentType: aviso.comprovante.type, upsert: false });
        if (envio.error) throw new Error(mensagemErroAssinatura('comprovante_invalido'));
      }

      const { data, error } = await banco.rpc('avisar_pagamento_plano', {
        p_plano_id: aviso.planoId,
        p_periodo: aviso.periodo,
        p_aceitou_termos: aviso.aceitouTermos,
        p_comprovante_path: caminho,
      });
      if (error) throw new Error(mensagemErroAssinatura(error.message));
      return data as string;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['assinatura-pedidos'] });
    },
  });
}
