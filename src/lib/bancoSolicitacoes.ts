import { supabase } from '@/integrations/supabase/client';

// Os tipos gerados do Supabase ainda não conhecem as colunas do mapa em solicitacoes_conexao.
interface RespostaBanco { data: unknown; error: { message?: string } | null }
interface Consulta extends PromiseLike<RespostaBanco> {
  select(colunas: string): Consulta;
  eq(coluna: string, valor: unknown): Consulta;
  not(coluna: string, operador: string, valor: unknown): Consulta;
  update(dados: Record<string, unknown>): Consulta;
}

export const bancoSolicitacoes = supabase as unknown as { from(tabela: string): Consulta };
