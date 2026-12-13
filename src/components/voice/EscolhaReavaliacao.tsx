import { useQuery } from '@tanstack/react-query';
import { History, RefreshCw, Replace } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { format, parseISO } from '@/lib/dateSafe';
import { ptBR } from 'date-fns/locale';
import { rotuloPerfil } from '@/lib/chancela';
import { FILTRO_SO_PROFISSIONAL } from '@/utils/voiceAssessment/origemAvaliacao';
import { cn } from '@/lib/utils';
import type { Database } from '@/integrations/supabase/types';

type PerfilDaColuna = NonNullable<Database['public']['Tables']['avaliacoes_voz']['Row']['perfil_profissional']>;

export type ModoReavaliacao = 'atualizar' | 'substituir';

export interface AvaliacaoAnterior {
  id: string;
  created_at: string;
  resultado: Record<string, unknown> | null;
  queixa_principal: string | null;
  classificacao_severidade: string | null;
}

/** A avaliação mais recente deste cliente feita pela MESMA área (profissão): é ela que a reavaliação atualiza. */
export function useAvaliacaoAnteriorDaArea(pacienteId: string | undefined, perfil: string | null | undefined, ignorarId?: string | null) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['avaliacao-anterior-da-area', pacienteId, perfil, ignorarId ?? null],
    enabled: !!user && !!pacienteId && !!perfil,
    queryFn: async (): Promise<AvaliacaoAnterior | null> => {
      let q = supabase
        .from('avaliacoes_voz')
        .select('id, created_at, resultado, queixa_principal, classificacao_severidade')
        .eq('paciente_id', pacienteId!)
        .eq('perfil_profissional', perfil as PerfilDaColuna)
        .or(FILTRO_SO_PROFISSIONAL)
        .order('created_at', { ascending: false })
        .limit(1);
      if (ignorarId) q = q.neq('id', ignorarId);
      const { data, error } = await q.maybeSingle();
      if (error) throw error;
      return (data as AvaliacaoAnterior | null) ?? null;
    },
  });
}

const LIMITE_RESUMO = 8000;

/**
 * Texto da avaliação anterior para a IA comparar. Vai só o que é clínico (sem _meta e sem a transcrição inteira, que
 * estourariam o tempo da análise); o corte por tamanho protege o mesmo limite.
 */
export function resumoDaAvaliacaoAnterior(av: AvaliacaoAnterior): string {
  const r = (av.resultado ?? {}) as Record<string, unknown>;
  const campos = [
    'queixa_principal', 'resumo_clinico', 'dor', 'funcionalidade', 'fatores_psicossociais', 'red_flags',
    'hipoteses_diagnosticas', 'soap', 'testes_especiais', 'achados_exame_fisico', 'classificacao_severidade',
  ];
  const parte: Record<string, unknown> = {};
  for (const c of campos) if (r[c] != null) parte[c] = r[c];
  const diretriz = r.diretriz_tratamento as Record<string, { titulo?: string; objetivo?: string }> | undefined;
  if (diretriz) {
    parte.diretriz_tratamento_resumo = Object.fromEntries(
      Object.entries(diretriz)
        .filter(([, f]) => f && typeof f === 'object')
        .map(([k, f]) => [k, [f.titulo, f.objetivo].filter(Boolean).join(' — ')]),
    );
  }
  const condutas = (r._secoes as { condutas_profissional?: string } | undefined)?.condutas_profissional;
  if (condutas) parte.condutas_profissional = condutas;
  const texto = JSON.stringify(parte);
  return texto.length > LIMITE_RESUMO ? `${texto.slice(0, LIMITE_RESUMO)}…` : texto;
}

interface Props {
  anterior: AvaliacaoAnterior;
  perfil: string;
  modo: ModoReavaliacao;
  onModo: (m: ModoReavaliacao) => void;
}

export default function EscolhaReavaliacao({ anterior, perfil, modo, onModo }: Props) {
  const data = format(parseISO(anterior.created_at), 'dd/MM/yyyy', { locale: ptBR });
  const opcoes: Array<{ id: ModoReavaliacao; icon: React.ReactNode; titulo: string; texto: string }> = [
    {
      id: 'atualizar',
      icon: <RefreshCw className="h-4 w-4" />,
      titulo: 'Atualizar a partir da anterior',
      texto: 'A IA usa a avaliação anterior como base e mostra o que melhorou, piorou, é novo ou se manteve.',
    },
    {
      id: 'substituir',
      icon: <Replace className="h-4 w-4" />,
      titulo: 'Substituir (começar do zero)',
      texto: 'A nova avaliação passa a ser a atual sem partir da anterior.',
    },
  ];
  return (
    <div className="rounded-xl border border-primary/20 bg-primary/[0.03] p-3 mt-4" role="radiogroup" aria-label="Como usar a avaliação anterior">
      <p className="text-xs font-bold flex items-center gap-1.5 mb-1">
        <History className="h-3.5 w-3.5 text-primary" /> Reavaliação — {rotuloPerfil(perfil) || 'mesma área'} já avaliou em {data}
      </p>
      {anterior.queixa_principal && (
        <p className="text-[11px] text-muted-foreground mb-2 line-clamp-2">Queixa anterior: {anterior.queixa_principal}</p>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        {opcoes.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={modo === o.id}
            onClick={() => onModo(o.id)}
            className={cn(
              'text-left rounded-lg border p-2.5 transition-colors',
              modo === o.id ? 'border-primary bg-primary/10' : 'bg-card hover:bg-muted/50',
            )}
          >
            <span className="flex items-center gap-1.5 text-xs font-semibold">{o.icon}{o.titulo}</span>
            <span className="block text-[11px] text-muted-foreground mt-0.5">{o.texto}</span>
          </button>
        ))}
      </div>
      <p className="text-[10px] text-muted-foreground mt-2">Nos dois casos a avaliação anterior continua gravada no histórico.</p>
    </div>
  );
}

export interface ComparacaoAnterior {
  resumo?: string;
  melhorou?: string[];
  piorou?: string[];
  novos?: string[];
  sem_mudanca?: string[];
}

/** O bloco "o que mudou desde a avaliação anterior" que a IA devolve na reavaliação. */
export function ComparacaoAnteriorCard({ comparacao, desde }: { comparacao: ComparacaoAnterior; desde?: string | null }) {
  const grupos: Array<{ titulo: string; itens?: string[]; cls: string }> = [
    { titulo: 'Melhorou', itens: comparacao.melhorou, cls: 'text-emerald-700 dark:text-emerald-300' },
    { titulo: 'Piorou', itens: comparacao.piorou, cls: 'text-red-700 dark:text-red-300' },
    { titulo: 'Novo', itens: comparacao.novos, cls: 'text-amber-700 dark:text-amber-300' },
    { titulo: 'Sem mudança', itens: comparacao.sem_mudanca, cls: 'text-muted-foreground' },
  ];
  const temAlgo = !!comparacao.resumo || grupos.some((g) => g.itens?.length);
  if (!temAlgo) return null;
  return (
    <div className="rounded-xl border border-primary/20 bg-primary/[0.03] p-3">
      <p className="text-xs font-bold flex items-center gap-1.5 mb-1">
        <History className="h-3.5 w-3.5 text-primary" /> O que mudou desde a avaliação anterior
        {desde ? <span className="font-normal text-muted-foreground">({format(parseISO(desde), 'dd/MM/yyyy', { locale: ptBR })})</span> : null}
      </p>
      {comparacao.resumo && <p className="text-[12px] text-foreground/80 mb-2">{comparacao.resumo}</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {grupos.filter((g) => g.itens?.length).map((g) => (
          <div key={g.titulo}>
            <p className={cn('text-[11px] font-semibold', g.cls)}>{g.titulo}</p>
            <ul className="list-disc pl-4 text-[11px] text-foreground/75 space-y-0.5">
              {g.itens!.map((item, i) => <li key={i}>{item}</li>)}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
