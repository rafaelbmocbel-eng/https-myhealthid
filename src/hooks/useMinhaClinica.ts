import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

export interface MembroClinica { id: string; user_id: string; papel: string; status: string; perfil: string | null; nome: string | null; email: string | null }
export interface ConviteClinica { id: string; email: string; papel: string; token: string; expira_em: string }
export interface EquipeClinica {
  clinica: {
    id: string; nome: string; ativa: boolean; sou_dono: boolean;
    /** Vagas de profissional contratadas. */
    limite: number;
    vagas_em_uso?: number;
    vagas_reservadas?: number;
    /** Só o administrador recebe; falso quando o plano Clínica não está em dia. */
    plano_ativo?: boolean | null;
    /** Só o administrador recebe: vagas que o plano incluía na criação e valor mensal de cada profissional extra. */
    vagas_incluidas?: number | null;
    preco_vaga_extra?: number | null;
    /** Falso quando o administrador tem conta só administrativa. Ausente (servidor antigo) = atende. */
    dono_atende?: boolean;
  };
  membros: MembroClinica[];
  convites: ConviteClinica[];
}

/**
 * A clínica do login (como administrador ou membro), com equipe e convites; nulo para quem atende sozinho. Uma consulta só,
 * em cache: a Agenda e a tela Minha Clínica usam a mesma resposta.
 */
export function useMinhaClinica() {
  const { user, authReady } = useAuth();
  return useQuery<EquipeClinica | null>({
    queryKey: ['minha-clinica', user?.id ?? null],
    enabled: authReady && !!user,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as unknown as { rpc: (nome: string) => Promise<{ data: unknown; error: Error | null }> }).rpc('minha_clinica_equipe');
      if (error) throw error;
      return (data as EquipeClinica | null) || null;
    },
  });
}
