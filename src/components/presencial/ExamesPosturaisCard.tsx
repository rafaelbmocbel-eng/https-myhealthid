import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, PersonStanding, Plus } from 'lucide-react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { tabela } from '@/lib/dosagem/db';
import { ROTULO_POSICAO_DA_NOTA } from '@/lib/angular/comparar';
import { dataDaSessao, posicoesDaSessao, type SessaoAgrupada } from '@/lib/angular/sessao';
import { ROTULO_VISTA_SESSAO, type PosicaoPostural } from '@/lib/angular/tiposSessao';
import { TIPO_NOTA_LAUDO, lerDadosDoLaudo, resumoDaRevisaoSalva, type DadosDoLaudo } from '@/lib/angular/laudoPostural';
import { useFotosDoLaudo } from '@/hooks/useLaudoDaSessao';
import { useHistoricoDeSessoes } from '@/hooks/useHistoricoDeSessoes';
import LaudoPosturalCliente from '@/components/paciente/LaudoPosturalCliente';

interface ExamePostural { id: string; criadaEm: string; dados: DadosDoLaudo }

/** Uma avaliação por foto do profissional: as posições salvas (medidas e foto) e, se existir, o laudo da mesma sessão. */
interface Avaliacao { id: string; quando: string; sessao: SessaoAgrupada | null; laudo: ExamePostural | null }

const nPosicoes = (n: number) => `${n} ${n === 1 ? 'posição' : 'posições'}`;

/** O laudo liberado, como o cliente o vê: só as fotos das posições que têm achado liberado. */
function UmExame({ exame }: { exame: ExamePostural }) {
  const [aberto, setAberto] = useState(false);
  const { dados } = exame;
  const liberado = dados.liberado;
  const posicoesDoCliente = new Set(liberado?.itens.map((i) => i.posicao));
  const fotos = Object.fromEntries(
    Object.entries(dados.fotos ?? {}).filter(([p]) => posicoesDoCliente.has(p as PosicaoPostural)),
  ) as DadosDoLaudo['fotos'];
  const { data: urls } = useFotosDoLaudo(aberto ? fotos : undefined);
  const data = new Date(exame.criadaEm).toLocaleDateString('pt-BR');

  return (
    <li className="rounded-xl border border-border/60">
      <button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left" onClick={() => setAberto((a) => !a)}>
        <span>
          <span className="block text-sm font-semibold">Avaliação postural por foto · {data}</span>
          <span className="block text-[11px] text-muted-foreground">
            {`${liberado?.itens.length ?? 0} ${liberado?.itens.length === 1 ? 'achado' : 'achados'} confirmado(s) pelo seu profissional`}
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
          {liberado && <LaudoPosturalCliente dadosExtras={dados} />}
        </div>
      )}
    </li>
  );
}

/** Quanto do laudo já foi feito, em uma frase curta para a linha da avaliação. */
function situacaoDoLaudo(laudo: ExamePostural | null): string {
  if (!laudo) return 'sem laudo ainda';
  return laudo.dados.liberado ? 'laudo liberado ao cliente' : 'laudo em revisão';
}

function UmaAvaliacao({ avaliacao }: { avaliacao: Avaliacao }) {
  const [aberta, setAberta] = useState(false);
  const { sessao, laudo } = avaliacao;
  const posicoes = useMemo(() => (sessao ? posicoesDaSessao(sessao) : []), [sessao]);
  // A foto da posição vem da nota que a salvou; o laudo traz as suas se a posição ainda não tinha foto na nota.
  const fotos = useMemo(() => {
    const juntas: Partial<Record<PosicaoPostural, string>> = { ...(laudo?.dados.fotos ?? {}) };
    for (const p of posicoes) if (p.foto && p.posicao !== 'perfil_sem_lado') juntas[p.posicao as PosicaoPostural] = p.foto;
    return juntas;
  }, [posicoes, laudo]);
  const { data: urls } = useFotosDoLaudo(aberta ? fotos : undefined);
  const data = dataDaSessao(avaliacao.quando) || 'data não informada';
  const resumo = [posicoes.length ? nPosicoes(posicoes.length) : null, situacaoDoLaudo(laudo)].filter(Boolean).join(' · ');
  const laudoResumo = laudo ? resumoDaRevisaoSalva(laudo.dados.revisao) : null;

  return (
    <li className="rounded-xl border border-border/60" data-testid="avaliacao-postural">
      <button type="button" aria-expanded={aberta} className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left" onClick={() => setAberta((a) => !a)}>
        <span>
          <span className="block text-sm font-semibold">Biofotogrametria · {data}</span>
          <span className="block text-[11px] text-muted-foreground">{resumo}</span>
        </span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 transition-transform', aberta && 'rotate-180')} />
      </button>
      {aberta && (
        <div className="space-y-3 border-t border-border/50 p-3">
          {posicoes.map((p) => {
            const foto = p.posicao !== 'perfil_sem_lado' ? urls?.[p.posicao as PosicaoPostural] : undefined;
            const temFoto = p.posicao !== 'perfil_sem_lado' && !!fotos[p.posicao as PosicaoPostural];
            const nome = ROTULO_POSICAO_DA_NOTA[p.posicao];
            return (
              <section key={p.posicao} className="space-y-1.5" aria-label={nome}>
                <p className="text-xs font-semibold">{nome}</p>
                <div className="grid gap-2 sm:grid-cols-[minmax(0,160px)_minmax(0,1fr)]">
                  {temFoto && (foto
                    ? <img src={foto} alt={`Foto ${nome.toLowerCase()} com as marcações`} className="w-full rounded-lg border border-border/60" />
                    : <div className="aspect-[3/4] w-full animate-pulse rounded-lg bg-muted" />)}
                  <ul className={cn('space-y-1 text-xs', !temFoto && 'sm:col-span-2')}>
                    {p.medidas.map((m) => <li key={m.id}>{m.texto ?? `${m.id}: ${m.graus}`}</li>)}
                  </ul>
                </div>
              </section>
            );
          })}
          {laudo && (
            <div className="space-y-1.5 border-t border-border/50 pt-2">
              <p className="text-xs font-semibold">Laudo por região</p>
              {laudo.dados.liberado
                ? <LaudoPosturalCliente dadosExtras={laudo.dados} />
                : (
                  <p className="text-xs text-muted-foreground">
                    Em revisão: {laudoResumo?.confirmados ?? 0} confirmado(s), {laudoResumo?.descartados ?? 0} não confirmado(s), {laudoResumo?.naAvaliacao ?? 0} na avaliação.
                    {' '}A revisão por região fica na Análise angular, aba "Laudo por região".
                  </p>
                )}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function juntarAvaliacoes(sessoes: readonly SessaoAgrupada[], laudos: readonly ExamePostural[]): Avaliacao[] {
  const usados = new Set<string>();
  const lista: Avaliacao[] = sessoes.map((s) => {
    const laudo = laudos.find((l) => l.dados.sessao_id === s.id) ?? null;
    if (laudo) usados.add(laudo.id);
    return { id: s.id, quando: s.iniciadaEm || laudo?.criadaEm || '', sessao: s, laudo };
  });
  // Laudo cuja sessão não tem nota de análise (nota apagada, por exemplo) continua aparecendo.
  for (const l of laudos) if (!usados.has(l.id)) lista.push({ id: l.dados.sessao_id, quando: l.criadaEm, sessao: null, laudo: l });
  const instante = (a: Avaliacao) => Date.parse(a.quando) || 0;
  return lista.sort((x, y) => instante(y) - instante(x));
}

/**
 * Exames posturais por foto do cliente. Ficam no histórico de exames, separados dos exames presenciais: não alimentam a
 * avaliação nem os planos. O que for importante o profissional leva, achado por achado, para a avaliação presencial.
 * O profissional vê cada avaliação por foto (as posições salvas com a foto marcada e as medidas, mais o laudo); o cliente vê
 * só o laudo que o profissional liberou.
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
  // Só o profissional lê as notas de análise: o cliente nunca as pede (a consulta fica desligada sem o id).
  const { sessoes, carregando: carregandoSessoes } = useHistoricoDeSessoes(doCliente ? '' : pacienteId);
  const avaliacoes = useMemo(() => juntarAvaliacoes(sessoes, exames ?? []), [sessoes, exames]);

  const lista = (exames ?? []).filter((e) => !doCliente || e.dados.liberado);
  if (doCliente && !isLoading && !isError && lista.length === 0) return null;
  const carregando = isLoading || (!doCliente && carregandoSessoes);
  const vazio = !carregando && !isError && (doCliente ? lista.length === 0 : avaliacoes.length === 0);

  return (
    <Card data-testid="exames-posturais">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <PersonStanding className="h-4 w-4 text-primary" />
            <h3 className="text-sm font-semibold">{doCliente ? 'Avaliação postural' : 'Avaliação postural (biofotogrametria)'}</h3>
          </div>
          {!doCliente && (
            <Button asChild variant="outline" size="sm" className="h-9 gap-1.5">
              <Link to={`/analise-angular?paciente=${pacienteId}`}><Plus className="h-3.5 w-3.5" /> Nova avaliação</Link>
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        {carregando && <p className="text-xs text-muted-foreground">Carregando…</p>}
        {isError && <p className="text-xs text-destructive">Não consegui carregar os exames posturais.</p>}
        {vazio && <p className="text-xs text-muted-foreground">{doCliente ? 'Nenhuma avaliação postural por foto com laudo ainda.' : 'Nenhuma avaliação postural por foto salva ainda. Em "Nova avaliação", escolha este paciente e salve cada posição.'}</p>}
        {doCliente && lista.length > 0 && <ul className="space-y-2">{lista.map((e) => <UmExame key={e.id} exame={e} />)}</ul>}
        {!doCliente && avaliacoes.length > 0 && <ul className="space-y-2">{avaliacoes.map((a) => <UmaAvaliacao key={a.id} avaliacao={a} />)}</ul>}
      </CardContent>
    </Card>
  );
}
