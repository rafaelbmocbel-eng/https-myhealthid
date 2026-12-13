import { supabase } from '@/integrations/supabase/client';

type Rpc = { rpc: (nome: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: Error | null }> };

/** As funções da clínica ainda não estão nos tipos gerados do banco; este acesso devolve só o que elas precisam. */
export const bancoDaClinica = () => supabase as unknown as Rpc;
