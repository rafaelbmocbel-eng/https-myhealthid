import { Activity, Check, ClipboardList, Clock, Dumbbell, FileText, Footprints, Lock, PersonStanding, Scale, Video, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CategoriaDoExame, Selo } from '@/lib/examesHub';

/** O ícone e a cor de cada tipo de exame, iguais na lista, na folha de "Adicionar exame" e na revisão. */
const VISUAL_DA_CATEGORIA: Record<CategoriaDoExame, { Icone: LucideIcon; classe: string }> = {
  biofotogrametria: { Icone: PersonStanding, classe: 'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-300' },
  video: { Icone: Video, classe: 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-300' },
  dinamometria: { Icone: Dumbbell, classe: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300' },
  eletromiografia: { Icone: Activity, classe: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300' },
  bioimpedancia: { Icone: Scale, classe: 'border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-300' },
  pisada_e_baropodometria: { Icone: Footprints, classe: 'border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-300' },
  outro: { Icone: FileText, classe: 'border-border bg-muted text-muted-foreground' },
};

export function IconeDoExame({ categoria, className }: { categoria: CategoriaDoExame; className?: string }) {
  const { Icone, classe } = VISUAL_DA_CATEGORIA[categoria];
  return (
    <span className={cn('flex h-11 w-11 flex-none items-center justify-center rounded-xl border', classe, className)} aria-hidden>
      <Icone className="h-5 w-5" />
    </span>
  );
}

const ESTILO_DO_SELO: Record<Selo['id'], { Icone: LucideIcon; classe: string }> = {
  laudo: { Icone: Check, classe: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300' },
  aguardando: { Icone: Clock, classe: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200' },
  historico: { Icone: ClipboardList, classe: 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300' },
  historico_pendente: { Icone: ClipboardList, classe: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200' },
  so_registro: { Icone: Lock, classe: 'border-border bg-muted/60 text-muted-foreground' },
  sem_laudo: { Icone: FileText, classe: 'border-border bg-muted/60 text-muted-foreground' },
};

/** O selo de situação do exame: o texto diz o que o cliente e o histórico recebem; a cor só reforça. */
export function SeloDoExame({ selo }: { selo: Selo }) {
  const { Icone, classe } = ESTILO_DO_SELO[selo.id];
  return (
    <span title={selo.detalhe} className={cn('inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-semibold leading-none', classe)} data-selo={selo.id}>
      <Icone className="h-3.5 w-3.5" aria-hidden />
      {selo.rotulo}
    </span>
  );
}
