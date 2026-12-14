import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { tabela } from '@/lib/dosagem/db';
import { novaSessaoId } from '@/lib/angular/sessao';
import {
  TIPO_NOTA_LAUDO, lerDadosDoLaudo, type DadosDoLaudo, type LaudoLiberado, type RevisaoDoLaudo,
} from '@/lib/angular/laudoPostural';

interface NotaDoLaudo { id: string; dados: DadosDoLaudo }

const chave = (pacienteId: string | null, sessaoId: string) => ['laudo-postural', pacienteId, sessaoId];

function descricaoLiberada(l: LaudoLiberado): string {
  return l.itens.map((i) => `${i.regiao}${i.valor ? ` (${i.valor})` : ''}: ${i.achado}`).join('\n');
}

/**
 * A nota do laudo de uma sessão (uma por sessão, ligada pelo `referencia_id`). Guarda a revisão do profissional e, depois de
 * liberar, o que o cliente vê. O rascunho não tem descrição: só o laudo liberado aparece no portal do cliente.
 */
export function useLaudoDaSessao(o: { pacienteId: string | null; sessaoId: string; userId: string | undefined }) {
  const { pacienteId, sessaoId, userId } = o;
  const qc = useQueryClient();

  const consulta = useQuery({
    queryKey: chave(pacienteId, sessaoId),
    enabled: !!pacienteId && !!sessaoId,
    queryFn: async (): Promise<NotaDoLaudo | null> => {
      const { data, error } = await tabela('notas_prontuario').select('id, dados_extras')
        .eq('paciente_id', pacienteId).eq('tipo', TIPO_NOTA_LAUDO).eq('referencia_id', sessaoId)
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      const dados = data ? lerDadosDoLaudo(data.dados_extras) : null;
      return data && dados ? { id: data.id as string, dados } : null;
    },
  });

  const salvar = useMutation({
    mutationFn: async (e: { revisao: RevisaoDoLaudo; liberado?: LaudoLiberado | null }) => {
      if (!pacienteId || !userId) throw new Error('sem_paciente');
      const atual = consulta.data;
      const liberado = e.liberado === undefined ? (atual?.dados.liberado ?? null) : e.liberado;
      const dados: DadosDoLaudo = { esquema: 1, sessao_id: sessaoId, revisao: e.revisao, liberado };
      const campos = {
        titulo: liberado ? 'Laudo postural' : 'Laudo postural (em revisão)',
        descricao: liberado ? descricaoLiberada(liberado) : null,
        dados_extras: dados,
      };
      if (atual) {
        const { error } = await tabela('notas_prontuario').update(campos).eq('id', atual.id).eq('paciente_id', pacienteId);
        if (error) throw error;
        return { id: atual.id, dados };
      }
      const id = novaSessaoId();
      const { error } = await tabela('notas_prontuario').insert({
        id, paciente_id: pacienteId, terapeuta_id: userId, tipo: TIPO_NOTA_LAUDO, referencia_id: sessaoId, ...campos,
      });
      if (error) throw error;
      return { id, dados };
    },
    onSuccess: (nota) => { qc.setQueryData(chave(pacienteId, sessaoId), nota); },
  });

  return { nota: consulta.data ?? null, carregando: consulta.isLoading, erroAoCarregar: consulta.isError, salvar };
}
