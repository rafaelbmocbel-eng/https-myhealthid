import { useState } from 'react';
import { cn } from '@/lib/utils';
import { ROTULO_DA_AREA, dataCurta } from '@/lib/equipe/visaoIntegrada';
import type { AreaEquipe, ItemDaEquipe } from '@/lib/equipe/visaoIntegrada';

// Peças que as visões da aba Diretrizes dividem: a etiqueta da área e a linha de um registro.
const COR_DA_AREA: Record<AreaEquipe, string> = {
  fisioterapia: 'bg-teal-100 text-teal-900 dark:bg-teal-950/60 dark:text-teal-200',
  nutricao: 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200',
  medicina: 'bg-blue-100 text-blue-900 dark:bg-blue-950/60 dark:text-blue-200',
  odontologia: 'bg-violet-100 text-violet-900 dark:bg-violet-950/60 dark:text-violet-200',
  psicologia: 'bg-pink-100 text-pink-900 dark:bg-pink-950/60 dark:text-pink-200',
  educacao_fisica: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
  cliente: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
};

export function ChipDaArea({ area }: { area: AreaEquipe }) {
  return (
    <span className={cn('inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[10px] font-semibold leading-none', COR_DA_AREA[area])}>
      {ROTULO_DA_AREA[area]}
    </span>
  );
}

interface LinhaProps {
  item: ItemDaEquipe;
  // A etiqueta da área é redundante quando a tela já é de uma área só.
  mostrarArea?: boolean;
}

export function LinhaDoItem({ item, mostrarArea = true }: LinhaProps) {
  const [aberto, setAberto] = useState(false);
  const repetido = item.texto === item.titulo;
  const longo = !repetido && item.texto.length > 110;
  const data = dataCurta(item.data);
  return (
    <li className="flex flex-col gap-1 rounded-lg border border-border/60 bg-background px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {mostrarArea && <ChipDaArea area={item.area} />}
        <span className="min-w-0 flex-1 text-xs font-semibold text-foreground">{item.titulo}</span>
        {!item.liberado && (
          <span className="shrink-0 rounded-full border border-dashed border-border px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">Rascunho seu</span>
        )}
        {data && <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{data}</span>}
      </div>
      {!repetido && <p className={cn('text-xs text-muted-foreground', longo && !aberto && 'line-clamp-2')}>{item.texto}</p>}
      {longo && (
        <button type="button" onClick={() => setAberto((v) => !v)} className="self-start text-[11px] font-semibold text-primary hover:underline">
          {aberto ? 'Ver menos' : 'Ver mais'}
        </button>
      )}
    </li>
  );
}
