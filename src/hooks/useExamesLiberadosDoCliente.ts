import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { exameLiberadoDaLinhaDoBanco, ordenarLiberados, type ExameLiberadoDoCliente } from '@/lib/examesHub';

export const chaveDosExamesLiberados = (pacienteId: string) => ['exames-liberados-do-cliente', pacienteId] as const;

type Rpc = (nome: string) => Promise<{ data: unknown; error: { message: string } | null }>;

/**
 * Os resultados que o profissional confirmou para o laudo do cliente. A função do banco devolve só as linhas confirmadas: o cliente nunca lê
 * o exame inteiro, só o que passou pela revisão.
 */
export function useExamesLiberadosDoCliente(pacienteId: string | undefined) {
  return useQuery({
    queryKey: chaveDosExamesLiberados(pacienteId ?? ''),
    enabled: !!pacienteId,
    queryFn: async (): Promise<ExameLiberadoDoCliente[]> => {
      // A função exames_liberados_do_cliente ainda não está nos tipos gerados do Supabase.
      const { data, error } = await (supabase as unknown as { rpc: Rpc }).rpc('exames_liberados_do_cliente');
      if (error) throw new Error(error.message);
      // A função devolve os exames de todos os cadastros do cliente; a tela mostra os do cadastro que está aberto, como os outros cartões.
      const doCadastro = (Array.isArray(data) ? data : []).filter((l) => (l as { paciente_id?: unknown } | null)?.paciente_id === pacienteId);
      return ordenarLiberados(doCadastro.flatMap((l) => exameLiberadoDaLinhaDoBanco(l) ?? []));
    },
  });
}
