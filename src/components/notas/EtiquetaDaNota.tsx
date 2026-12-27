import { cn } from '@/lib/utils';
import { ROTULO_DA_SITUACAO } from '@/lib/notasFiscais/regras';
import type { SituacaoDaNota } from '@/lib/notasFiscais/tipos';
import { TOM_DA_SITUACAO } from './tons';

/** A situação sai em palavras e em cor: quem não enxerga a cor lê "Falta nota". */
export default function EtiquetaDaNota({ situacao, className }: { situacao: SituacaoDaNota; className?: string }) {
  const tom = TOM_DA_SITUACAO[situacao];
  return (
    <span className={cn('inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold', tom.caixa, className)}>
      <i aria-hidden="true" className={cn('h-2 w-2 rounded-full', tom.ponto)} />
      {ROTULO_DA_SITUACAO[situacao]}
    </span>
  );
}
