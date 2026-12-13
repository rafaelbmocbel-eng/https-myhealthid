import { useQuery } from '@tanstack/react-query';
import { bancoDaClinica } from '@/lib/clinica/banco';
import type { CargaDaPessoa } from '@/lib/clinica/passarClientes';

/**
 * Quantos clientes e consultas futuras cada pessoa da clínica tem, incluindo quem já saiu mas ainda é responsável por cliente.
 * Só o administrador consegue ler (o servidor recusa os outros).
 */
export function useCargaDaEquipe(clinicaId: string | undefined, ativo: boolean) {
  return useQuery<CargaDaPessoa[]>({
    queryKey: ['clinica-carga', clinicaId ?? null],
    enabled: ativo && !!clinicaId,
    staleTime: 15_000,
    queryFn: async () => {
      const { data, error } = await bancoDaClinica().rpc('clinica_carga_da_equipe');
      if (error) throw error;
      return Array.isArray(data) ? (data as CargaDaPessoa[]) : [];
    },
  });
}
