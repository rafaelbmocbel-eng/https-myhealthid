import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { tabela } from '@/lib/dosagem/db';
import { useAvaliacoesPosturais } from '@/hooks/useAvaliacoesPosturais';
import {
  ehNotaDeVideo, examesLiberadosDoCliente, itemDaAvaliacaoPostural, itemDaNotaDeVideo, itemDoExame, ordenarItens,
  type ExameLiberadoDoCliente, type ExamePresencialDoHub, type ItemDoHub, type NotaDeVideoDoHub,
} from '@/lib/examesHub';

/** Começa com `['exames-presenciais', pacienteId]`: as telas de dinamometria e eletromiografia já invalidam esse prefixo ao salvar. */
export const chaveDosExamesDoHub = (pacienteId: string) => ['exames-presenciais', pacienteId, 'hub'] as const;
export const chaveDasNotasDeVideo = (pacienteId: string) => ['notas-de-video', pacienteId] as const;

const COLUNAS_DO_EXAME = 'id, tipo, data_exame, dados, resumo, visivel_paciente, revisao, created_at, terapeuta_id';
const METODOS_DE_VIDEO = ['video_gesto', 'video_ponto_a_ponto'];

/** Os exames presenciais do cliente que o profissional pode ler (os dele e, depois do aceite do termo, os da equipe). */
export function useExamesPresenciaisDoHub(pacienteId: string) {
  return useQuery({
    queryKey: chaveDosExamesDoHub(pacienteId),
    enabled: !!pacienteId,
    // Ao voltar de uma ferramenta (dinamometria, eletromiografia) a lista tem de trazer o exame novo.
    staleTime: 0,
    queryFn: async (): Promise<ExamePresencialDoHub[]> => {
      const { data, error } = await tabela('exames_presenciais').select(COLUNAS_DO_EXAME)
        .eq('paciente_id', pacienteId)
        .order('data_exame', { ascending: false }).order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as ExamePresencialDoHub[];
    },
  });
}

/** As análises em vídeo guardadas como nota do prontuário (a de foto tem o próprio fluxo, o laudo postural). */
export function useNotasDeVideo(pacienteId: string) {
  return useQuery({
    queryKey: chaveDasNotasDeVideo(pacienteId),
    enabled: !!pacienteId,
    staleTime: 0,
    queryFn: async (): Promise<NotaDeVideoDoHub[]> => {
      const { data, error } = await tabela('notas_prontuario').select('id, titulo, descricao, created_at, dados_extras, terapeuta_id')
        .eq('paciente_id', pacienteId).eq('tipo', 'analise_angular')
        .in('dados_extras->>metodo', METODOS_DE_VIDEO)
        .order('created_at', { ascending: false }).limit(200);
      if (error) throw error;
      return ((data ?? []) as NotaDeVideoDoHub[]).filter(ehNotaDeVideo);
    },
  });
}

/**
 * Tudo o que o profissional registrou de exame e teste do cliente, numa lista só e do mais recente ao mais antigo: exames presenciais,
 * análises em vídeo e avaliações posturais por foto (as arquivadas ficam fora, como no cartão antigo).
 */
export function useExamesDoHub(pacienteId: string) {
  const presenciais = useExamesPresenciaisDoHub(pacienteId);
  const videos = useNotasDeVideo(pacienteId);
  const posturais = useAvaliacoesPosturais(pacienteId);

  const itens = useMemo<ItemDoHub[]>(() => ordenarItens([
    ...(presenciais.data ?? []).map(itemDoExame),
    ...(videos.data ?? []).map(itemDaNotaDeVideo),
    ...posturais.avaliacoes.map(itemDaAvaliacaoPostural),
  ]), [presenciais.data, videos.data, posturais.avaliacoes]);

  return {
    itens,
    presenciais: presenciais.data ?? [],
    videos: videos.data ?? [],
    posturais,
    carregando: presenciais.isLoading || videos.isLoading || posturais.carregando,
    erro: presenciais.isError || videos.isError || !!posturais.erro,
  };
}

/**
 * O que o cliente lê dos exames revisados, calculado com os dados do profissional (mesma regra da função do banco). Serve ao espelho do portal.
 * Os exames liberados inteiros antes da revisão por linha continuam no cartão antigo, que o cliente também lê direto.
 */
export function useExamesQueOClienteVe(pacienteId: string) {
  const presenciais = useExamesPresenciaisDoHub(pacienteId);
  const videos = useNotasDeVideo(pacienteId);
  const itens = useMemo<ExameLiberadoDoCliente[]>(
    () => examesLiberadosDoCliente(presenciais.data ?? [], videos.data ?? []),
    [presenciais.data, videos.data],
  );
  return { itens, carregando: presenciais.isLoading || videos.isLoading, erro: presenciais.isError || videos.isError };
}
