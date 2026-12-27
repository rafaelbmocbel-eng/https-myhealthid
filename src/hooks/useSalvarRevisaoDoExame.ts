import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { tabela } from '@/lib/dosagem/db';
import { invalidarFontesClinicas } from '@/hooks/useFontesClinicas';
import { levarParaAvaliacao, type ErroAoLevar } from '@/hooks/useLaudoDaSessao';
import { chaveDasNotasDeVideo } from '@/hooks/useExamesDoHub';
import {
  linhaParaOHistorico, linhasParaLevar, paraGravar,
  type ItemDoHub, type LinhaEmRevisao, type NotaDeVideoDoHub, type RevisaoDoExame,
} from '@/lib/examesHub';

export interface PedidoDeRevisao {
  item: ItemDoHub;
  /** A nota de vídeo como veio da lista: a revisão se junta ao resto de `dados_extras` sem apagar nada. */
  notaDeVideo?: NotaDeVideoDoHub;
  linhas: LinhaEmRevisao[];
}

export interface ResultadoDaRevisao {
  /** Linhas que entraram agora na avaliação (histórico clínico). */
  levadas: number;
  /** Linhas do histórico que ficaram para trás porque a avaliação não pôde receber. */
  faltaLevar: number;
  erroAoLevar: ErroAoLevar | null;
}

/** Só o autor muda o exame; sem linha devolvida o banco não alterou nada. */
async function gravarRevisao(pedido: PedidoDeRevisao, revisao: RevisaoDoExame): Promise<void> {
  const { item } = pedido;
  if (item.origem === 'exame') {
    const { data, error } = await tabela('exames_presenciais').update({ revisao }).eq('id', item.id).select('id');
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error('Não consegui salvar: este exame só pode ser revisado por quem o registrou.');
    return;
  }
  const extras = { ...(pedido.notaDeVideo?.dados_extras ?? {}), revisao };
  const { data, error } = await tabela('notas_prontuario').update({ dados_extras: extras }).eq('id', item.id).select('id');
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error('Não consegui salvar: esta análise só pode ser revisada por quem a registrou.');
}

/**
 * Confirmar e levar: (1) guarda a revisão, que é o que trava o que o cliente lê; (2) acrescenta na avaliação as linhas do histórico que ainda
 * não entraram (a avaliação só recebe, nunca é reescrita, e uma linha igual não é repetida); (3) marca as que entraram. Se o passo 2 falhar,
 * a revisão já está salva e as linhas ficam pendentes para a próxima tentativa.
 */
export function useSalvarRevisaoDoExame(pacienteId: string) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (pedido: PedidoDeRevisao): Promise<ResultadoDaRevisao> => {
      if (!user) throw new Error('Sem sessão. Entre de novo para salvar.');
      const revisao = paraGravar(pedido.linhas, user.id);
      await gravarRevisao(pedido, revisao);

      const pendentes = linhasParaLevar(revisao.linhas);
      const levadas: string[] = [];
      let erroAoLevar: ErroAoLevar | null = null;
      for (const l of pendentes) {
        const linha = linhaParaOHistorico({ exame: pedido.item.titulo, data: pedido.item.data, titulo: l.titulo, texto: l.texto });
        const r = await levarParaAvaliacao(pacienteId, user.id, linha);
        if ('erro' in r) {
          erroAoLevar = r.erro;
          break;
        }
        levadas.push(l.chave);
      }

      if (levadas.length > 0) {
        const quando = new Date().toISOString();
        const comMarcas: RevisaoDoExame = { ...revisao, linhas: revisao.linhas.map((l) => (levadas.includes(l.chave) ? { ...l, levadoEm: quando } : l)) };
        try {
          await gravarRevisao(pedido, comMarcas);
        } catch {
          // A linha já está na avaliação; sem a marca, a próxima confirmação tenta de novo e a avaliação não repete a mesma linha.
        }
      }
      return { levadas: levadas.length, faltaLevar: pendentes.length - levadas.length, erroAoLevar };
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['exames-presenciais', pacienteId] });
      void qc.invalidateQueries({ queryKey: chaveDasNotasDeVideo(pacienteId) });
      void invalidarFontesClinicas(qc, pacienteId);
    },
  });
}
