import { useClinicaContext } from '@/hooks/useClinicaContext';

/**
 * Só o administrador de uma clínica vê a equipe. Quem atende sozinho (sem clínica) não tem equipe para acompanhar,
 * por isso aqui, diferente das notas fiscais, o modo solo NÃO conta.
 */
export function useEhAdministradorDaClinica(): boolean {
  const { contexto, loading } = useClinicaContext();
  return !loading && contexto?.papel === 'dono';
}
