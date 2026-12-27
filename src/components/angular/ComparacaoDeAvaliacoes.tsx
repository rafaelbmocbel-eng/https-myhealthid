import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { rotulosDasAvaliacoes } from '@/lib/angular/avaliacoes';
import { compararSessoes, type PosicaoDaNota } from '@/lib/angular/comparar';
import { posicoesDaSessao, type SessaoAgrupada } from '@/lib/angular/sessao';
import { SeletorDeAnterior, TabelaComparacao } from '@/components/angular/ResumoSessao';

/**
 * Duas avaliações lado a lado, posição por posição: o que mudou em cada medida, agrupado da cabeça aos pés, com o marcador de quanto a
 * diferença pesa perto do erro do método. Nunca diz que melhorou ou piorou. `agoraInicial` vem do botão "Comparar com outra avaliação".
 */
export default function ComparacaoDeAvaliacoes({ sessoes, agoraInicial }: { sessoes: SessaoAgrupada[]; agoraInicial?: string }) {
  const [agoraId, setAgoraId] = useState(agoraInicial ?? '');
  const [anteriorId, setAnteriorId] = useState('');
  const [posicaoId, setPosicaoId] = useState<PosicaoDaNota | ''>('');
  const secaoRef = useRef<HTMLElement>(null);

  // Veio de "Comparar com outra avaliação": leva a comparação para a vista, já com aquela avaliação em "Agora".
  useEffect(() => {
    if (agoraInicial) secaoRef.current?.scrollIntoView?.({ block: 'start' });
  }, [agoraInicial]);

  const rotulos = useMemo(
    () => rotulosDasAvaliacoes(sessoes.map((s) => ({ id: s.id, quando: s.iniciadaEm, posicoes: posicoesDaSessao(s).length }))),
    [sessoes],
  );
  const rotuloDe = (s: SessaoAgrupada) => rotulos[s.id] ?? s.id;

  const agora = sessoes.find((s) => s.id === agoraId) ?? sessoes[0];
  const outras = sessoes.filter((s) => s.id !== agora?.id);
  // A anterior padrão é a avaliação logo antes da escolhida em "Agora"; se não houver, a primeira das outras.
  const padrao = agora ? (sessoes[sessoes.indexOf(agora) + 1] ?? outras[0]) : undefined;
  const anterior = outras.find((s) => s.id === anteriorId) ?? padrao;
  const comparacao = useMemo(() => (agora && anterior ? compararSessoes(agora, anterior) : null), [agora, anterior]);
  const ativa = comparacao?.posicoes.find((p) => p.posicao === posicaoId) ?? comparacao?.posicoes[0];

  return (
    <section ref={secaoRef} className="scroll-mt-20 space-y-3 rounded-2xl border border-border/60 bg-card p-3 sm:p-4" aria-labelledby="titulo-comparacao-avaliacoes" data-testid="comparacao-de-avaliacoes">
      <div>
        <h2 id="titulo-comparacao-avaliacoes" className="text-sm font-semibold">Comparar duas avaliações</h2>
        <p className="text-[12px] text-muted-foreground">Escolha a avaliação de agora e a de antes. A tabela mostra a diferença de cada medida, posição por posição.</p>
      </div>
      {sessoes.length < 2 || !agora || !anterior || !comparacao ? (
        <p className="text-xs text-muted-foreground">Para comparar, o cliente precisa ter pelo menos duas avaliações com medidas. Quando a segunda for salva, ela aparece aqui.</p>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <span className="text-[12px] font-medium text-muted-foreground">Agora</span>
              <SeletorDeAnterior sessoes={sessoes} valor={agora.id} aoMudar={setAgoraId} rotulo="Agora" rotuloDe={rotuloDe} />
            </div>
            <div className="space-y-1">
              <span className="text-[12px] font-medium text-muted-foreground">Antes</span>
              <SeletorDeAnterior sessoes={outras} valor={anterior.id} aoMudar={setAnteriorId} rotulo="Antes" rotuloDe={rotuloDe} marcarMaisRecente={false} />
            </div>
          </div>
          {comparacao.posicoes.length > 1 && (
            <div role="tablist" aria-label="Posição comparada" className="flex flex-wrap gap-1.5 rounded-2xl bg-muted/60 p-1.5">
              {comparacao.posicoes.map((p) => (
                <button key={p.posicao} type="button" role="tab" aria-selected={ativa?.posicao === p.posicao} onClick={() => setPosicaoId(p.posicao)}
                  className={cn('min-h-10 rounded-xl px-3 text-[13px] font-semibold', ativa?.posicao === p.posicao ? 'bg-background shadow-sm' : 'text-foreground/70 hover:text-foreground')}>
                  {p.rotulo}
                </button>
              ))}
            </div>
          )}
          <TabelaComparacao comparacao={{ ...comparacao, posicoes: ativa ? [ativa] : [] }} agrupar marcador />
        </>
      )}
    </section>
  );
}
