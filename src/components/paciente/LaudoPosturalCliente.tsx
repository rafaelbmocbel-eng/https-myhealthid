import { lerDadosDoLaudo, ROTULO_NIVEL } from '@/lib/angular/laudoPostural';

/**
 * Laudo postural liberado pelo profissional, como o cliente lê: só o que foi confirmado no exame físico, na ordem em que foi liberado
 * (da cabeça aos pés). Cada achado diz de qual foto veio, porque achados de fotos diferentes ficam um ao lado do outro.
 */
export default function LaudoPosturalCliente({ dadosExtras }: { dadosExtras: unknown }) {
  const laudo = lerDadosDoLaudo(dadosExtras)?.liberado;
  if (!laudo) return null;
  return (
    <div className="space-y-2" data-testid="laudo-postural-cliente">
      {laudo.itens.length === 0 ? (
        <p className="text-xs text-muted-foreground">Seu profissional revisou a avaliação e não marcou achados para mostrar aqui.</p>
      ) : (
        <ul className="space-y-2">
          {laudo.itens.map((i) => (
            <li key={`${i.posicao}-${i.regiao}`} className="rounded-xl border border-border/60 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">{i.regiao}</p>
                <span className="text-xs text-muted-foreground">{[i.valor, i.nivel !== 'sem_classificacao' ? ROTULO_NIVEL[i.nivel] : ''].filter(Boolean).join(' · ')}</span>
              </div>
              {i.vista && <p className="text-[11px] text-muted-foreground">Foto de {i.vista.toLowerCase()}</p>}
              <p className="mt-1 text-[13px]">{i.achado}</p>
              {i.causa && <p className="mt-1 text-[13px]"><span className="font-semibold">O que o exame mostrou:</span> {i.causa}</p>}
              <p className="mt-1 text-[13px]"><span className="font-semibold">O que fazer:</span> {i.conduta}</p>
            </li>
          ))}
        </ul>
      )}
      <p className="text-[11px] text-muted-foreground">Achados da foto confirmados pelo seu profissional no exame físico. Não é diagnóstico isolado: em caso de dor ou piora, fale com ele.</p>
    </div>
  );
}
