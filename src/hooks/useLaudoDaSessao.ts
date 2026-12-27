import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { tabela } from '@/lib/dosagem/db';
import { FILTRO_SO_PROFISSIONAL } from '@/utils/voiceAssessment/origemAvaliacao';
import { novaSessaoId } from '@/lib/angular/sessao';
import type { PosicaoPostural } from '@/lib/angular/tiposSessao';
import {
  BUCKET_EXAMES, TIPO_NOTA_LAUDO, acrescentarNaAvaliacao, lerDadosDoLaudo,
  type DadosDoLaudo, type LaudoLiberado, type RevisaoDoLaudo,
} from '@/lib/angular/laudoPostural';
import { guardarFotoPostural } from '@/lib/angular/fotosPosturais';

export type FotosDaSessao = Partial<Record<PosicaoPostural, string | null>>;

interface NotaDoLaudo { id: string; dados: DadosDoLaudo; criadaEm?: string }

/**
 * Guarda na pasta privada do cliente as fotos marcadas que ainda não foram guardadas. Uma foto que falha não impede salvar
 * a revisão: ela fica de fora e é tentada de novo no próximo salvamento.
 */
async function guardarFotos(pacienteId: string, sessaoId: string, locais: FotosDaSessao, jaGuardadas: DadosDoLaudo['fotos']) {
  const fotos: NonNullable<DadosDoLaudo['fotos']> = { ...(jaGuardadas ?? {}) };
  for (const [posicao, url] of Object.entries(locais) as [PosicaoPostural, string | null][]) {
    if (!url || fotos[posicao]) continue;
    const caminho = await guardarFotoPostural(pacienteId, sessaoId, posicao, url);
    if (caminho) fotos[posicao] = caminho;
  }
  return Object.keys(fotos).length ? fotos : undefined;
}

const chave = (pacienteId: string | null, sessaoId: string) => ['laudo-postural', pacienteId, sessaoId];

function descricaoLiberada(l: LaudoLiberado): string {
  return l.itens.map((i) => `${i.regiao}${i.valor ? ` (${i.valor})` : ''}: ${i.achado}`).join('\n');
}

/**
 * A nota do laudo de uma sessão (uma por sessão, ligada pelo `referencia_id`). Guarda a revisão do profissional e, depois de
 * liberar, o que o cliente vê. O rascunho não tem descrição: só o laudo liberado aparece no portal do cliente.
 */
export function useLaudoDaSessao(o: {
  pacienteId: string | null; sessaoId: string; userId: string | undefined; fotosLocais?: FotosDaSessao;
}) {
  const { pacienteId, sessaoId, userId, fotosLocais } = o;
  const qc = useQueryClient();

  const consulta = useQuery({
    queryKey: chave(pacienteId, sessaoId),
    enabled: !!pacienteId && !!sessaoId,
    queryFn: async (): Promise<NotaDoLaudo | null> => {
      const { data, error } = await tabela('notas_prontuario').select('id, dados_extras, created_at')
        .eq('paciente_id', pacienteId).eq('tipo', TIPO_NOTA_LAUDO).eq('referencia_id', sessaoId)
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      const dados = data ? lerDadosDoLaudo(data.dados_extras) : null;
      return data && dados ? { id: data.id as string, dados, criadaEm: data.created_at as string } : null;
    },
  });

  const salvar = useMutation({
    mutationFn: async (e: { revisao: RevisaoDoLaudo; liberado?: LaudoLiberado | null }) => {
      if (!pacienteId || !userId) throw new Error('sem_paciente');
      const atual = consulta.data;
      const liberado = e.liberado === undefined ? (atual?.dados.liberado ?? null) : e.liberado;
      const fotos = fotosLocais ? await guardarFotos(pacienteId, sessaoId, fotosLocais, atual?.dados.fotos) : atual?.dados.fotos;
      // A marca de avaliação arquivada não vem da tela de revisão: sem levá-la junto, salvar a revisão tiraria a avaliação do arquivo.
      const dados: DadosDoLaudo = {
        esquema: 1, sessao_id: sessaoId, revisao: e.revisao, liberado, ...(fotos ? { fotos } : {}), ...(atual?.dados.arquivada ? { arquivada: atual.dados.arquivada } : {}),
      };
      const campos = {
        titulo: liberado ? 'Laudo postural' : 'Laudo postural (em revisão)',
        // A coluna não aceita nulo; o rascunho fica sem texto até liberar.
        descricao: liberado ? descricaoLiberada(liberado) : '',
        dados_extras: dados,
      };
      if (atual) {
        const { error } = await tabela('notas_prontuario').update(campos).eq('id', atual.id).eq('paciente_id', pacienteId);
        if (error) throw error;
        return { ...atual, dados };
      }
      const id = novaSessaoId();
      const { error } = await tabela('notas_prontuario').insert({
        id, paciente_id: pacienteId, terapeuta_id: userId, tipo: TIPO_NOTA_LAUDO, referencia_id: sessaoId, ...campos,
      });
      if (error) throw error;
      return { id, dados };
    },
    onSuccess: (nota) => {
      qc.setQueryData(chave(pacienteId, sessaoId), nota);
      // A lista de avaliações (perfil e Análise estatística) mostra a situação do laudo: refaz para ela não ficar com o estado antigo.
      if (pacienteId) void qc.invalidateQueries({ queryKey: ['exames-posturais', pacienteId] });
    },
  });

  return { nota: consulta.data ?? null, carregando: consulta.isLoading, erroAoCarregar: consulta.isError, salvar };
}

/** Endereços temporários (1 h) das fotos guardadas de um laudo. O acesso é decidido pelas regras da pasta privada. */
export function useFotosDoLaudo(fotos: DadosDoLaudo['fotos'] | undefined) {
  const caminhos = Object.entries(fotos ?? {}).filter((x): x is [string, string] => !!x[1]);
  return useQuery({
    queryKey: ['laudo-postural-fotos', caminhos],
    enabled: caminhos.length > 0,
    staleTime: 50 * 60 * 1000,
    queryFn: async (): Promise<Partial<Record<PosicaoPostural, string>>> => {
      const { data, error } = await supabase.storage.from(BUCKET_EXAMES).createSignedUrls(caminhos.map((c) => c[1]), 3600);
      if (error) throw error;
      const porCaminho = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
      const out: Partial<Record<PosicaoPostural, string>> = {};
      for (const [posicao, caminho] of caminhos) {
        const url = porCaminho.get(caminho);
        if (url) out[posicao as PosicaoPostural] = url;
      }
      return out;
    },
  });
}

export type ErroAoLevar = 'sem_avaliacao' | 'avaliacao_de_outro' | 'falhou';

/**
 * Acrescenta uma linha na avaliação presencial mais recente do cliente (seção "Achados de exames"). Só quem fez a avaliação
 * pode mudá-la; nesse caso devolve `avaliacao_de_outro` em vez de falhar calado.
 */
export async function levarParaAvaliacao(pacienteId: string, userId: string, linha: string): Promise<{ avaliacaoId: string } | { erro: ErroAoLevar }> {
  const { data, error } = await supabase.from('avaliacoes_voz').select('id, resultado, terapeuta_id')
    .eq('paciente_id', pacienteId).or(FILTRO_SO_PROFISSIONAL)
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error) return { erro: 'falhou' };
  if (!data) return { erro: 'sem_avaliacao' };
  if (data.terapeuta_id !== userId) return { erro: 'avaliacao_de_outro' };
  const resultado = acrescentarNaAvaliacao(data.resultado, linha);
  const { data: salvas, error: e2 } = await supabase.from('avaliacoes_voz')
    // @ts-expect-error -- resultado é json livre e o tipo gerado não aceita Record<string, unknown>
    .update({ resultado }).eq('id', data.id).select('id');
  if (e2) return { erro: 'falhou' };
  if (!salvas?.length) return { erro: 'avaliacao_de_outro' };
  return { avaliacaoId: data.id };
}
