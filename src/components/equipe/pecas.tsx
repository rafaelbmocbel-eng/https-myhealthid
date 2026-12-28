// Peças pequenas das telas da Equipe da clínica. Seguem o mesmo estilo das telas de Notas fiscais e Minhas vendas.
import type { ReactNode } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { iniciaisDaPessoa, type TomDaEtiqueta } from '@/lib/equipeDaClinica/regras';
import { cn } from '@/lib/utils';

const TONS_DO_AVATAR = [
  'bg-primary/10 text-primary',
  'bg-accent/15 text-accent',
  'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
  'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  'bg-muted text-muted-foreground',
];

export function Kpi({ rotulo, valor, destaque, nota }: { rotulo: string; valor: string; destaque?: boolean; nota?: string | null }) {
  return (
    <div className={cn('rounded-xl border p-3', destaque && 'border-primary/30 bg-primary/5')}>
      <p className="text-[11px] text-muted-foreground">{rotulo}</p>
      <p className="mt-0.5 break-words text-base font-bold">{valor}</p>
      {nota && <p className="text-[10px] text-muted-foreground">{nota}</p>}
    </div>
  );
}

export function AvatarDaPessoa({ nome, indice, grande }: { nome: string | null; indice: number; grande?: boolean }) {
  return (
    <div
      className={cn(
        'grid shrink-0 place-items-center rounded-full font-bold',
        grande ? 'h-12 w-12 text-base' : 'h-10 w-10 text-sm',
        TONS_DO_AVATAR[indice % TONS_DO_AVATAR.length],
      )}
      aria-hidden="true"
    >
      {iniciaisDaPessoa(nome)}
    </div>
  );
}

const TONS_DA_ETIQUETA: Record<TomDaEtiqueta, string> = {
  neutro: 'border-transparent bg-muted text-muted-foreground',
  aviso: 'border-amber-500/30 bg-amber-500/15 text-amber-800 dark:text-amber-300',
  ok: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  info: 'border-primary/20 bg-primary/10 text-primary',
};

export function EtiquetaDaEquipe({ tom = 'neutro', children }: { tom?: TomDaEtiqueta; children: ReactNode }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium', TONS_DA_ETIQUETA[tom])}>
      {children}
    </span>
  );
}

export function Mini({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex min-w-0 flex-col justify-between gap-0.5">
      <p className="text-[10px] leading-tight text-muted-foreground">{rotulo}</p>
      <p className="break-words text-sm font-bold">{valor}</p>
    </div>
  );
}

export function BarraDeProgresso({ pct, cor = 'hsl(var(--primary))', rotulo }: { pct: number; cor?: string; rotulo: string }) {
  const limitado = Math.min(100, Math.max(0, pct));
  return (
    <div className="h-1.5 overflow-hidden rounded bg-muted" role="progressbar" aria-label={rotulo} aria-valuemin={0} aria-valuemax={100} aria-valuenow={limitado}>
      <div className="h-full" style={{ width: `${Math.max(limitado, limitado > 0 ? 3 : 0)}%`, background: cor }} />
    </div>
  );
}

export function AvisoComAcao({ children, rotuloDaAcao, onAcao }: { children: ReactNode; rotuloDaAcao?: string | null; onAcao?: () => void }) {
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
      <p className="min-w-0 flex-1">{children}</p>
      {rotuloDaAcao && onAcao && (
        <Button type="button" size="sm" variant="outline" className="h-8 shrink-0 px-3 text-[11px]" onClick={onAcao}>{rotuloDaAcao}</Button>
      )}
    </div>
  );
}

export function Segmentos<T extends string>({ itens, ativo, onEscolher, rotulo }: {
  itens: ReadonlyArray<{ id: T; rotulo: string }>; ativo: T; onEscolher: (id: T) => void; rotulo: string;
}) {
  return (
    <div className="grid gap-1 rounded-xl bg-muted p-1" style={{ gridTemplateColumns: `repeat(${itens.length}, minmax(0, 1fr))` }} role="tablist" aria-label={rotulo}>
      {itens.map((i) => (
        <button
          key={i.id}
          type="button"
          role="tab"
          aria-selected={i.id === ativo}
          onClick={() => onEscolher(i.id)}
          className={cn(
            'min-h-10 rounded-lg px-2 py-1.5 text-center text-xs transition-colors',
            i.id === ativo ? 'bg-background font-semibold shadow-sm' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {i.rotulo}
        </button>
      ))}
    </div>
  );
}

export function NavegadorDeMes({ rotulo, anteriorDesligado, proximoDesligado, onAnterior, onProximo }: {
  rotulo: string; anteriorDesligado?: boolean; proximoDesligado?: boolean; onAnterior: () => void; onProximo: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <Button type="button" variant="outline" size="icon" className="h-11 w-11" aria-label="Mês anterior" disabled={anteriorDesligado} onClick={onAnterior}>
        <ChevronLeft className="h-5 w-5" />
      </Button>
      <p className="text-[15px] font-semibold" aria-live="polite">{rotulo}</p>
      <Button type="button" variant="outline" size="icon" className="h-11 w-11" aria-label="Próximo mês" disabled={proximoDesligado} onClick={onProximo}>
        <ChevronRight className="h-5 w-5" />
      </Button>
    </div>
  );
}

export function SecaoDaEquipe({ titulo, icone, children, nota }: { titulo: string; icone?: ReactNode; children: ReactNode; nota?: string }) {
  return (
    <Card className="space-y-3 p-4">
      <h2 className="flex items-center gap-1.5 text-sm font-semibold">{icone}{titulo}</h2>
      {children}
      {nota && <p className="text-[10px] leading-snug text-muted-foreground">{nota}</p>}
    </Card>
  );
}

export function LinhaDeValor({ rotulo, valor, forte }: { rotulo: string; valor: string; forte?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2 text-xs">
      <span className="text-muted-foreground">{rotulo}</span>
      <span className={cn('text-right font-semibold', forte && 'text-sm')}>{valor}</span>
    </div>
  );
}
