import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';

interface BancoDoDono {
  rpc(funcao: 'eh_super_admin'): PromiseLike<{ data: boolean | null; error: { message: string } | null }>;
}
const banco = supabase as unknown as BancoDoDono;

export const CHAVE_EH_SUPER_ADMIN = ['eh-super-admin'] as const;

/**
 * Quem decide se a conta é a do dono do produto é o banco (tabela fechada donos_do_app): o navegador não guarda
 * lista de e-mails. Serve para liberar atalhos no app (chancela, planos, menu); o servidor confere de novo em tudo
 * que importa. `carregando` deixa as guardas de plano esperarem a resposta em vez de mostrar a tela de plano ao dono.
 */
export function useDonoDoApp(): { ehDono: boolean; carregando: boolean } {
  const { user } = useAuth();
  const { data, isLoading } = useQuery({
    queryKey: [...CHAVE_EH_SUPER_ADMIN, user?.id ?? null],
    enabled: !!user?.id,
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: async (): Promise<boolean> => {
      const { data: ehDono, error } = await banco.rpc('eh_super_admin');
      if (error) return false;
      return ehDono === true;
    },
  });
  return { ehDono: data === true, carregando: !!user?.id && isLoading };
}

export function useIsSuperAdmin(): boolean {
  return useDonoDoApp().ehDono;
}
