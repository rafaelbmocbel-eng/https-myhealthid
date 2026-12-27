import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import { ROTULO_POSICAO_DA_NOTA } from '@/lib/angular/comparar';
import { fotosDaAvaliacao, type Avaliacao } from '@/lib/angular/avaliacoes';
import { resumoDaRevisaoSalva } from '@/lib/angular/laudoPostural';
import { posicoesDaSessao } from '@/lib/angular/sessao';
import type { PosicaoPostural } from '@/lib/angular/tiposSessao';
import { useFotosDoLaudo } from '@/hooks/useLaudoDaSessao';
import LaudoPosturalCliente from '@/components/paciente/LaudoPosturalCliente';

/**
 * O que uma avaliação guardou: cada posição com a foto marcada e as medidas, e o laudo da mesma sessão. As fotos (endereços temporários da
 * pasta privada) só são pedidas quando este bloco aparece, isto é, quando a avaliação é aberta.
 */
export default function DetalheDaAvaliacao({ avaliacao }: { avaliacao: Avaliacao }) {
  const { sessao, laudo } = avaliacao;
  const posicoes = useMemo(() => (sessao ? posicoesDaSessao(sessao) : []), [sessao]);
  const fotos = useMemo(() => fotosDaAvaliacao({ sessao, laudo }), [sessao, laudo]);
  const { data: urls } = useFotosDoLaudo(fotos);
  const laudoResumo = laudo ? resumoDaRevisaoSalva(laudo.dados.revisao) : null;

  return (
    <div className="space-y-3">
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
      {posicoes.length === 0 && !laudo && <p className="text-xs text-muted-foreground">Esta avaliação não tem mais nada guardado.</p>}
    </div>
  );
}
