import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { scoresDoResultado } from '@/utils/myid/scores';
import {
  alertasMarcados,
  montarMapa,
  type EntradaQuestionario,
  type MapaCliente,
} from '@/utils/myid/mapaCliente';

interface ErroBanco { message?: string }
interface RespostaBanco { data: unknown; error: ErroBanco | null }
interface Consulta extends PromiseLike<RespostaBanco> {
  select(colunas: string): Consulta;
  eq(coluna: string, valor: unknown): Consulta;
  order(coluna: string, opcoes: { ascending: boolean }): Consulta;
  limit(quantas: number): Consulta;
  maybeSingle(): PromiseLike<RespostaBanco>;
}
// Os tipos gerados do Supabase ainda não conhecem questionarios_clinicos nem avaliacoes_identidade.
const bancoSemTipos = supabase as unknown as { from(tabela: string): Consulta };

export interface DadosMapa {
  /** null quando o cliente ainda não concluiu o MyID. */
  mapa: MapaCliente | null;
}

async function carregarMapa(pacienteId: string): Promise<DadosMapa> {
  const [myid, identidade, questionarios] = await Promise.all([
    bancoSemTipos.from('myid_avaliacoes').select('resultado_processado')
      .eq('paciente_id', pacienteId).eq('status', 'concluido')
      .order('updated_at', { ascending: false }).limit(1).maybeSingle(),
    // MyID importado do app antigo pode estar só em avaliacoes_identidade.
    bancoSemTipos.from('avaliacoes_identidade').select('myid_analysis')
      .eq('paciente_id', pacienteId).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    bancoSemTipos.from('questionarios_clinicos').select('instrumento, respostas, escore, classificacao, created_at')
      .eq('paciente_id', pacienteId).order('created_at', { ascending: false }),
  ]);
  if (myid.error) throw myid.error;
  if (questionarios.error) throw questionarios.error;

  const resultado = (myid.data as { resultado_processado?: unknown } | null)?.resultado_processado;
  const analise = (identidade.data as { myid_analysis?: unknown } | null)?.myid_analysis;
  const scoresMyid = scoresDoResultado(resultado);
  const fonte = scoresMyid ? resultado : analise;
  const scores = scoresMyid || scoresDoResultado(analise);

  return {
    mapa: montarMapa({
      scores,
      alertasMarcados: alertasMarcados(fonte),
      questionarios: (questionarios.data as EntradaQuestionario[] | null) ?? [],
    }),
  };
}

/** Mapa do cliente (corpo, mente, vida) a partir do MyID e dos questionários já respondidos. */
export function useMapaCliente(pacienteId: string | null | undefined) {
  const query = useQuery({
    queryKey: ['mapa-cliente', pacienteId],
    enabled: !!pacienteId,
    staleTime: 30_000,
    queryFn: () => carregarMapa(pacienteId!),
  });
  return {
    mapa: query.data?.mapa ?? null,
    carregando: !!pacienteId && query.isPending,
    erro: query.isError,
    refazer: query.refetch,
  };
}
