import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { EquipeClinica } from '@/hooks/useMinhaClinica';

export const TAMANHO_MAXIMO_DO_NOME = 80;

export function normalizarNomeDaClinica(texto: string): string {
  return texto.replace(/\s+/g, ' ').trim();
}

function mensagemDoErro(e: { code?: string; message?: string }): string {
  if (e.code === '23514') return `O nome precisa ter de 1 a ${TAMANHO_MAXIMO_DO_NOME} letras.`;
  if (e.code === '42501') return 'Só o administrador da clínica pode mudar o nome.';
  return e.message || 'Não consegui salvar agora. Tente de novo.';
}

/** Muda o nome da clínica. Só o administrador consegue (regra no banco): para os outros o banco não altera linha nenhuma. */
export function useSalvarNomeDaClinica(clinicaId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (nome: string) => {
      const limpo = normalizarNomeDaClinica(nome);
      if (!limpo) throw new Error('Escreva o nome da clínica.');
      const { data, error } = await supabase.from('clinicas').update({ nome: limpo }).eq('id', clinicaId).select('id');
      if (error) throw new Error(mensagemDoErro(error));
      if (!data || data.length === 0) throw new Error('Só o administrador da clínica pode mudar o nome.');
      return limpo;
    },
    onSuccess: (limpo) => {
      qc.setQueriesData<EquipeClinica>({ queryKey: ['minha-clinica'] }, (antes) => (antes ? { ...antes, clinica: { ...antes.clinica, nome: limpo } } : antes));
      return qc.invalidateQueries({ queryKey: ['minha-clinica'] });
    },
  });
}
