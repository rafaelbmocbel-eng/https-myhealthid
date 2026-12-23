import { useId, useState } from 'react';
import { CheckCircle2, ChevronRight, Circle } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export interface PassoDoInicio {
  done: boolean;
  label: string;
  sub: string;
  path: string;
  curto?: string;
}

interface Props {
  nucleo: PassoDoInicio[];
  extras: PassoDoInicio[];
  onAbrir: (path: string) => void;
}

function resumoDosExtras(extras: PassoDoInicio[]): string {
  const nomes = extras.filter((e) => !e.done).map((e) => e.curto ?? e.label.toLowerCase());
  if (nomes.length === 0) return 'Tudo feito por aqui';
  const texto = nomes.length === 1 ? nomes[0] : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function Linha({ passo, daVez, comApoio, onAbrir }: { passo: PassoDoInicio; daVez: boolean; comApoio: boolean; onAbrir: (path: string) => void }) {
  return (
    <button
      type="button"
      disabled={passo.done}
      onClick={() => { if (!passo.done) onAbrir(passo.path); }}
      className={cn(
        'w-full min-h-[44px] flex items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-colors',
        passo.done ? 'cursor-default' : 'hover:bg-muted/60 active:scale-[0.98]',
      )}
    >
      {passo.done
        ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" aria-hidden="true" />
        : <Circle className={cn('h-5 w-5 shrink-0', daVez ? 'text-primary' : 'text-muted-foreground/40')} aria-hidden="true" />}
      <div className="min-w-0 flex-1">
        <p className={cn('text-sm font-semibold', passo.done ? 'font-medium text-muted-foreground' : 'text-foreground')}>
          {passo.label}
        </p>
        {!passo.done && comApoio && (
          <p className="line-clamp-2 text-[11px] leading-snug text-muted-foreground">{passo.sub}</p>
        )}
      </div>
      {daVez && <ChevronRight className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />}
    </button>
  );
}

export default function PrimeirosPassosCard({ nucleo, extras, onAbrir }: Props) {
  const [aberto, setAberto] = useState(false);
  const idExtras = useId();
  const feitos = nucleo.filter((p) => p.done).length;
  const daVez = nucleo.findIndex((p) => !p.done);
  const pendentes = extras.filter((e) => !e.done).length;

  return (
    <Card className="border-primary/20 bg-primary/[0.03]">
      <CardContent className="p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-wider text-primary">Seus primeiros passos</p>
          <span
            className="whitespace-nowrap text-xs font-bold tabular-nums text-primary"
            aria-label={`${feitos} de ${nucleo.length} passos concluídos`}
          >
            {feitos} de {nucleo.length}
          </span>
        </div>
        <div className="mb-1.5 mt-2.5 flex gap-1" aria-hidden="true">
          {nucleo.map((p, i) => (
            <div
              key={p.label}
              className={cn(
                'h-1.5 flex-1 rounded-full',
                p.done ? 'bg-emerald-500' : i === daVez ? 'bg-primary/40' : 'bg-muted-foreground/20',
              )}
            />
          ))}
        </div>
        <div>
          {nucleo.map((p, i) => (
            <Linha key={p.label} passo={p} daVez={i === daVez} comApoio={i === daVez} onAbrir={onAbrir} />
          ))}
        </div>

        {extras.length > 0 && (
          <div className="mt-1.5 border-t border-border/70">
            <button
              type="button"
              aria-expanded={aberto}
              aria-controls={idExtras}
              onClick={() => setAberto((v) => !v)}
              className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-muted/60"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">
                  Mais para fazer
                  {pendentes > 0 && (
                    <span className="ml-2 inline-block min-w-5 rounded-full bg-muted px-1.5 text-center text-xs font-bold tabular-nums text-muted-foreground">
                      {pendentes}
                    </span>
                  )}
                </p>
                <p className="text-xs leading-snug text-muted-foreground">{resumoDosExtras(extras)}</p>
              </div>
              <ChevronRight
                className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', aberto && 'rotate-90')}
                aria-hidden="true"
              />
            </button>
            {aberto && (
              <div id={idExtras}>
                {extras.map((p) => (
                  <Linha key={p.label} passo={p} daVez={false} comApoio onAbrir={onAbrir} />
                ))}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
