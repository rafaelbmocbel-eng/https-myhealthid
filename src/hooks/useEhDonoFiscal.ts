import { useClinicaContext } from '@/hooks/useClinicaContext';

/** Só o administrador da clínica, ou quem atende sozinho, controla as notas (mesma regra do servidor). */
export function useEhDonoFiscal(): boolean {
  const { contexto, loading } = useClinicaContext();
  if (loading) return false;
  return !contexto || contexto.papel === 'dono';
}
