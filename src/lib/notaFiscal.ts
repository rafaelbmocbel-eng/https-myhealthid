import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface NotaFiscal {
  id: string;
  venda_id: string;
  status: 'processando' | 'autorizada' | 'erro' | 'cancelada' | 'cancelamento_pendente';
  numero: string | null;
  url_pdf: string | null;
  mensagem: string | null;
  ambiente: string;
  created_at: string;
}

export interface ServicoFiscal { codigo: string; descricao: string }

/**
 * Sugestão de código de tributação nacional (lista da LC 116) por área. Só ponto de partida: o contador confirma.
 */
export const SERVICOS_SUGERIDOS: Array<{ area: string; rotulo: string; sugestao: ServicoFiscal }> = [
  { area: 'fisioterapeuta', rotulo: 'Fisioterapia', sugestao: { codigo: '040801', descricao: 'Fisioterapia' } },
  { area: 'terapeuta_ocupacional', rotulo: 'Terapia ocupacional', sugestao: { codigo: '040801', descricao: 'Terapia ocupacional' } },
  { area: 'nutricionista', rotulo: 'Nutrição', sugestao: { codigo: '041001', descricao: 'Nutrição' } },
  { area: 'educador_fisico', rotulo: 'Educação física', sugestao: { codigo: '060401', descricao: 'Atividade física orientada' } },
  { area: 'psicologo', rotulo: 'Psicologia', sugestao: { codigo: '041601', descricao: 'Psicologia' } },
  { area: 'medico', rotulo: 'Medicina', sugestao: { codigo: '040101', descricao: 'Consulta médica' } },
  { area: 'padrao', rotulo: 'Outros serviços (padrão)', sugestao: { codigo: '', descricao: '' } },
];

export const ROTULO_NOTA: Record<NotaFiscal['status'], string> = {
  processando: 'Nota em processamento',
  autorizada: 'Nota emitida',
  erro: 'Nota recusada',
  cancelada: 'Nota cancelada',
  cancelamento_pendente: 'Cancelamento em andamento',
};

/** A nota que vale para cada venda: a mais recente. */
export function notaAtualPorVenda(notas: NotaFiscal[]): Map<string, NotaFiscal> {
  const mapa = new Map<string, NotaFiscal>();
  for (const n of [...notas].sort((a, b) => a.created_at.localeCompare(b.created_at))) mapa.set(n.venda_id, n);
  return mapa;
}

export function useNotasDasVendas(vendaIds: string[]) {
  const chave = [...vendaIds].sort().join(',');
  return useQuery({
    queryKey: ['notas-fiscais', chave],
    enabled: vendaIds.length > 0,
    queryFn: async () => {
      const { data, error } = await (supabase as unknown as {
        from: (t: string) => { select: (c: string) => { in: (col: string, v: string[]) => Promise<{ data: unknown; error: Error | null }> } };
      }).from('notas_fiscais')
        .select('id, venda_id, status, numero, url_pdf, mensagem, ambiente, created_at')
        .in('venda_id', vendaIds);
      if (error) throw error;
      return notaAtualPorVenda((data as NotaFiscal[] | null) ?? []);
    },
  });
}

/** Erro do servidor de nota fiscal em português. */
export function mensagemDaNota(codigo: string): string {
  const mapa: Record<string, string> = {
    integracao_pendente: 'A ligação com o emissor de notas ainda está sendo finalizada. Por enquanto a nota não pode ser emitida pelo app.',
    cadastro_fiscal_incompleto: 'Complete o cadastro fiscal (CNPJ e inscrição municipal) e ative a emissão em Minhas vendas → Nota fiscal.',
    emissor_sem_chave: 'Falta cadastrar a chave do emissor de notas (Focus NFe).',
    servico_sem_codigo: 'Falta o código de serviço desta área no cadastro fiscal.',
    venda_nao_paga: 'Só dá para emitir nota de venda paga.',
    nota_ja_emitida: 'Esta venda já tem nota.',
    documento_invalido: 'CPF ou CNPJ do cliente inválido.',
    justificativa_curta: 'Explique o motivo do cancelamento (pelo menos 15 letras).',
    nota_nao_autorizada: 'Só dá para cancelar nota já emitida.',
    so_o_administrador: 'Só o administrador pode fazer isso.',
    sem_acesso: 'Sem permissão para esta venda.',
    falha_no_emissor: 'O emissor de notas não respondeu. Tente de novo em alguns minutos.',
  };
  return mapa[codigo] ?? codigo;
}

export async function chamarNotaFiscal(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { data, error } = await supabase.functions.invoke<Record<string, unknown>>('emitir-nota-fiscal', { body });
  if (error) {
    let codigo = error.message;
    const ctx = (error as { context?: { json?: () => Promise<{ error?: string }> } }).context;
    if (ctx?.json) {
      try {
        codigo = (await ctx.json())?.error ?? codigo;
      } catch {
        // corpo sem JSON: fica a mensagem genérica
      }
    }
    throw new Error(mensagemDaNota(codigo));
  }
  return data ?? {};
}
