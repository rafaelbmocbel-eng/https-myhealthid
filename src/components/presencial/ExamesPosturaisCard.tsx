import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, PersonStanding } from 'lucide-react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { tabela } from '@/lib/dosagem/db';
import { ROTULO_VISTA_SESSAO, type PosicaoPostural } from '@/lib/angular/tiposSessao';
import { TIPO_NOTA_LAUDO, lerDadosDoLaudo, resumoDaRevisaoSalva, type DadosDoLaudo } from '@/lib/angular/laudoPostural';
import { useFotosDoLaudo } from '@/hooks/useLaudoDaSessao';
import LaudoPosturalCliente from '@/components/paciente/LaudoPosturalCliente';

interface ExamePostural { id: string; criadaEm: string; dados: DadosDoLaudo }

function UmExame({ exame, doCliente }: { exame: ExamePostural; doCliente: boolean }) {
  const [aberto, setAberto] = useState(false);
  const { dados } = exame;
  const liberado = dados.liberado;
  // O cliente vê só as fotos das posições que têm achado liberado; o profissional vê todas.
  const posicoesDoCliente = new Set(liberado?.itens.map((i) => i.posicao));
  const fotos = Object.fromEntries(
    Object.entries(dados.fotos ?? {}).filter(([p]) => !doCliente || posicoesDoCliente.has(p as PosicaoPostural)),
  ) as DadosDoLaudo['fotos'];
  const { data: urls } = useFotosDoLaudo(aberto ? fotos : undefined);
  const r = resumoDaRevisaoSalva(dados.revisao);
  const data = new Date(exame.criadaEm).toLocaleDateString('pt-BR');

  return (
    <li className="rounded-xl border border-border/60">
      <button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left" onClick={() => setAberto((a) => !a)}>
        <span>
          <span className="block text-sm font-semibold">Avaliação postural por foto · {data}</span>
          <span className="block text-[11px] text-muted-foreground">
            {doCliente
              ? `${liberado?.itens.length ?? 0} ${liberado?.itens.length === 1 ? 'achado' : 'achados'} confirmado(s) pelo seu profissional`
              : `${liberado ? 'Liberado ao cliente' : 'Em revisão'} · ${r.confirmados} confirmado(s), ${r.descartados} não confirmado(s), ${r.naAvaliacao} na avaliação`}
          </span>
        </span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 transition-transform', aberto && 'rotate-180')} />
      </button>
      {aberto && (
        <div className="space-y-2 border-t border-border/50 p-3">
          {Object.keys(fotos ?? {}).length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(fotos ?? {}) as PosicaoPostural[]).map((p) => (
                <figure key={p} className="space-y-1">
                  {urls?.[p]
                    ? <img src={urls[p]} alt={`Foto ${ROTULO_VISTA_SESSAO[p].toLowerCase()} com as marcações`} className="w-full rounded-lg border border-border/60" />
                    : <div className="aspect-[3/4] w-full animate-pulse rounded-lg bg-muted" />}
                  <figcaption className="text-[11px] text-muted-foreground">{ROTULO_VISTA_SESSAO[p]}</figcaption>
                </figure>
              ))}
            </div>
          )}
          {liberado
            ? <LaudoPosturalCliente dadosExtras={dados} />
            : <p className="text-xs text-muted-foreground">Ainda não liberado ao cliente. A revisão por região fica na Análise angular, aba "Laudo por região".</p>}
        </div>
      )}
    </li>
  );
}

/**
 * Exames posturais por foto do cliente. Ficam no histórico de exames, separados dos exames presenciais: não alimentam a
 * avaliação nem os planos. O que for importante o profissional leva, achado por achado, para a avaliação presencial.
 */
export default function ExamesPosturaisCard({ pacienteId, doCliente = false }: { pacienteId: string; doCliente?: boolean }) {
  const { data: exames, isLoading, isError } = useQuery({
    queryKey: ['exames-posturais', pacienteId],
    queryFn: async (): Promise<ExamePostural[]> => {
      const { data, error } = await tabela('notas_prontuario').select('id, created_at, dados_extras')
        .eq('paciente_id', pacienteId).eq('tipo', TIPO_NOTA_LAUDO).order('created_at', { ascending: false });
      if (error) throw error;
      return ((data ?? []) as { id: string; created_at: string; dados_extras: unknown }[])
        .map((n) => ({ id: n.id, criadaEm: n.created_at, dados: lerDadosDoLaudo(n.dados_extras) }))
        .filter((n): n is ExamePostural => !!n.dados);
    },
  });

  const lista = (exames ?? []).filter((e) => !doCliente || e.dados.liberado);
  if (!isLoading && !isError && lista.length === 0 && doCliente) return null;

  return (
    <Card data-testid="exames-posturais">
      <CardHeader className="pb-2">
        <div className="flex items-center gap-2">
          <PersonStanding className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-semibold">Avaliação postural</h3>
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        {isLoading && <p className="text-xs text-muted-foreground">Carregando…</p>}
        {isError && <p className="text-xs text-destructive">Não consegui carregar os exames posturais.</p>}
        {!isLoading && !isError && lista.length === 0 && <p className="text-xs text-muted-foreground">Nenhuma avaliação postural por foto com laudo ainda.</p>}
        {lista.length > 0 && <ul className="space-y-2">{lista.map((e) => <UmExame key={e.id} exame={e} doCliente={doCliente} />)}</ul>}
      </CardContent>
    </Card>
  );
}
