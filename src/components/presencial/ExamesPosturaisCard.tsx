import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, BarChart3, ChevronDown, PersonStanding, Plus } from 'lucide-react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { FRASE_DO_LAUDO, nPosicoes, resumoDaAvaliacao, type Avaliacao, type ExamePostural } from '@/lib/angular/avaliacoes';
import { MOTIVO_DE_NAO_ARQUIVAR } from '@/lib/angular/arquivarAvaliacao';
import { dataDaSessao } from '@/lib/angular/sessao';
import { ROTULO_VISTA_SESSAO, type PosicaoPostural } from '@/lib/angular/tiposSessao';
import type { DadosDoLaudo } from '@/lib/angular/laudoPostural';
import { useFotosDoLaudo } from '@/hooks/useLaudoDaSessao';
import { useAvaliacoesPosturais } from '@/hooks/useAvaliacoesPosturais';
import DetalheDaAvaliacao from '@/components/angular/DetalheDaAvaliacao';
import { ArquivarAvaliacao } from '@/components/angular/ArquivarAvaliacaoPostural';
import { ExcluirAvaliacao } from '@/components/angular/ExcluirAvaliacaoPostural';
import LaudoPosturalCliente from '@/components/paciente/LaudoPosturalCliente';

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

/** O que se abre numa avaliação por foto: as posições e o laudo, mais comparar, arquivar e excluir. Também é usado no cartão "Exames e testes". */
export function CorpoDaAvaliacao({ avaliacao, pacienteId, podeComparar }: { avaliacao: Avaliacao; pacienteId: string; podeComparar: boolean }) {
  return (
    <div className="space-y-3 border-t border-border/50 p-3">
      <DetalheDaAvaliacao avaliacao={avaliacao} />
      <div className="flex flex-wrap items-start gap-2 border-t border-border/50 pt-3">
        {podeComparar && (
          <Button asChild variant="outline" size="sm" className="h-9 gap-1.5">
            <Link to={`/analise-angular?paciente=${pacienteId}&modo=estatistica&agora=${encodeURIComponent(avaliacao.id)}`}><BarChart3 className="h-3.5 w-3.5" /> Comparar com outra avaliação</Link>
          </Button>
        )}
        <ArquivarAvaliacao avaliacao={avaliacao} pacienteId={pacienteId} />
        <ExcluirAvaliacao avaliacao={avaliacao} pacienteId={pacienteId} motivoDaTrava={MOTIVO_DE_NAO_ARQUIVAR} />
      </div>
    </div>
  );
}

function UmaAvaliacao({ avaliacao, pacienteId, podeComparar }: { avaliacao: Avaliacao; pacienteId: string; podeComparar: boolean }) {
  const [aberta, setAberta] = useState(false);
  const resumo = resumoDaAvaliacao(avaliacao);
  const data = dataDaSessao(avaliacao.quando) || 'data não informada';
  const linha = [resumo.posicoes ? nPosicoes(resumo.posicoes) : null, FRASE_DO_LAUDO[resumo.laudo]].filter(Boolean).join(' · ');

  return (
    <li className="rounded-xl border border-border/60" data-testid="avaliacao-postural">
      <button type="button" aria-expanded={aberta} className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left" onClick={() => setAberta((a) => !a)}>
        <span>
          <span className="block text-sm font-semibold">Biofotogrametria · {data}</span>
          <span className="block text-[11px] text-muted-foreground">{linha}</span>
        </span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 transition-transform', aberta && 'rotate-180')} />
      </button>
      {aberta && <CorpoDaAvaliacao avaliacao={avaliacao} pacienteId={pacienteId} podeComparar={podeComparar} />}
    </li>
  );
}

/**
 * Exames posturais por foto do cliente. Ficam no histórico de exames, separados dos exames presenciais: não alimentam a
 * avaliação nem os planos. O que for importante o profissional leva, achado por achado, para a avaliação presencial.
 * O profissional vê cada avaliação por foto (as posições salvas com a foto marcada e as medidas, mais o laudo); o cliente vê
 * só o laudo que o profissional liberou.
 */
export default function ExamesPosturaisCard({ pacienteId, doCliente = false }: { pacienteId: string; doCliente?: boolean }) {
  // Só o profissional lê as notas de análise: para o cliente a consulta delas fica desligada.
  const { exames, avaliacoes, arquivadas, carregando, erro } = useAvaliacoesPosturais(pacienteId, doCliente);

  // O cliente vê todo laudo liberado, arquivado ou não: arquivar só organiza a lista do profissional.
  const lista = (exames.data ?? []).filter((e) => !doCliente || e.dados.liberado);
  if (doCliente && !exames.isLoading && !exames.isError && lista.length === 0) return null;
  const vazio = !carregando && !erro && (doCliente ? lista.length === 0 : avaliacoes.length === 0 && arquivadas.length === 0);
  const todasArquivadas = !doCliente && !carregando && !erro && avaliacoes.length === 0 && arquivadas.length > 0;
  const comMedidas = avaliacoes.filter((a) => (a.sessao ? resumoDaAvaliacao(a).posicoes : 0) > 0).length;

  return (
    <Card data-testid="exames-posturais">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <PersonStanding className="h-4 w-4 text-primary" />
            <h3 className="text-sm font-semibold">{doCliente ? 'Avaliação postural' : 'Avaliação postural (biofotogrametria)'}</h3>
          </div>
          {!doCliente && (
            <div className="flex flex-wrap items-center gap-2">
              {avaliacoes.length + arquivadas.length > 0 && (
                <Button asChild variant="outline" size="sm" className="h-9 gap-1.5">
                  <Link to={`/analise-angular?paciente=${pacienteId}&modo=estatistica`}><BarChart3 className="h-3.5 w-3.5" /> Evolução e comparação</Link>
                </Button>
              )}
              <Button asChild variant="outline" size="sm" className="h-9 gap-1.5">
                <Link to={`/analise-angular?paciente=${pacienteId}`}><Plus className="h-3.5 w-3.5" /> Nova avaliação</Link>
              </Button>
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        {carregando && <p className="text-xs text-muted-foreground">Carregando…</p>}
        {erro && <p className="text-xs text-destructive">Não consegui carregar os exames posturais.</p>}
        {vazio && <p className="text-xs text-muted-foreground">{doCliente ? 'Nenhuma avaliação postural por foto com laudo ainda.' : 'Nenhuma avaliação postural por foto salva ainda. Em "Nova avaliação", escolha este paciente e salve cada posição.'}</p>}
        {todasArquivadas && <p className="text-xs text-muted-foreground">Todas as avaliações deste cliente estão arquivadas.</p>}
        {doCliente && lista.length > 0 && <ul className="space-y-2">{lista.map((e) => <UmExame key={e.id} exame={e} />)}</ul>}
        {!doCliente && avaliacoes.length > 0 && (
          <ul className="space-y-2">
            {avaliacoes.map((a) => <UmaAvaliacao key={a.id} avaliacao={a} pacienteId={pacienteId} podeComparar={comMedidas >= 2 && !!a.sessao} />)}
          </ul>
        )}
        {!doCliente && !carregando && !erro && arquivadas.length > 0 && (
          <Button asChild variant="ghost" size="sm" className="h-auto min-h-10 w-full justify-start gap-1.5 whitespace-normal px-2 py-2 text-left text-xs text-muted-foreground" data-testid="atalho-das-arquivadas">
            <Link to={`/analise-angular?paciente=${pacienteId}&modo=estatistica`}>
              <Archive className="h-3.5 w-3.5 shrink-0" />
              {arquivadas.length === 1 ? '1 avaliação arquivada. Para ver, abra "Evolução e comparação".' : `${arquivadas.length} avaliações arquivadas. Para ver, abra "Evolução e comparação".`}
            </Link>
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
