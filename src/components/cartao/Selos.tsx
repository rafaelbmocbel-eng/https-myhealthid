import type { ReactNode } from 'react';
import { NOME_DA_CLASSIFICACAO, type ChaveDaClassificacao } from '@/lib/cartaoCuidado';
import type { TomDoTexto } from '@/lib/cartaoDaEquipe';
import { cn } from '@/lib/utils';

export const TEXTO_SUAVE = 'text-[#566074] dark:text-muted-foreground';

const COR_DO_TOM: Record<TomDoTexto, string> = {
  bom: 'bg-[#E4F4EC] text-[#1B7F4E] dark:bg-emerald-900/30 dark:text-emerald-300',
  atencao: 'bg-[#FDF1D6] text-[#8A5A00] dark:bg-amber-900/30 dark:text-amber-200',
  perigo: 'bg-[#FBE4E4] text-[#A32626] dark:bg-red-900/30 dark:text-red-300',
  info: 'bg-[#E6EEF8] text-[#1D4F91] dark:bg-blue-900/30 dark:text-blue-200',
  neutro: 'bg-[#EEF0F4] text-[#566074] dark:bg-white/10 dark:text-muted-foreground',
};

const COR_DA_CLASSIFICACAO: Record<ChaveDaClassificacao, string> = {
  inicio: COR_DO_TOM.neutro,
  bronze: 'bg-[#F7E5D6] text-[#8A4B16] dark:bg-orange-900/30 dark:text-orange-200',
  prata: 'bg-[#E9EDF3] text-[#4A5568] dark:bg-white/10 dark:text-slate-200',
  ouro: 'bg-[#FFF1C9] text-[#7A5600] dark:bg-yellow-900/30 dark:text-yellow-200',
  platina: 'bg-[#E1ECFA] text-[#1D4F91] dark:bg-blue-900/30 dark:text-blue-200',
  diamante: 'bg-[#DDF3F4] text-[#0E6E73] dark:bg-teal-900/30 dark:text-teal-200',
};

export function Selo({ tom, children, className }: { tom: TomDoTexto; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-block whitespace-nowrap rounded-full px-2.5 py-[5px] text-xs font-semibold', COR_DO_TOM[tom], className)}>
      {children}
    </span>
  );
}

export function SeloDaClassificacao({ classificacao, className }: { classificacao: ChaveDaClassificacao; className?: string }) {
  return (
    <span className={cn('inline-block whitespace-nowrap rounded-full px-2.5 py-[5px] text-xs font-semibold', COR_DA_CLASSIFICACAO[classificacao], className)}>
      {NOME_DA_CLASSIFICACAO[classificacao]}
    </span>
  );
}
