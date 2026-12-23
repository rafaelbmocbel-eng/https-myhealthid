import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

export interface AtalhoDaFolha {
  chave: string;
  rotulo: string;
  icone: ReactNode;
  /** Contagem que aparece numa bolinha à direita. Zero ou ausente: sem bolinha. */
  selo?: number;
  corDoSelo?: 'ambar' | 'verde';
  aoEscolher: () => void;
}

interface Props {
  aberta: boolean;
  aoMudar: (aberta: boolean) => void;
  atalhos: AtalhoDaFolha[];
}

/** No celular estreito, os atalhos da Agenda ficam numa folha de baixo, em linhas grandes, em vez de uma tira de botões. */
export function FolhaAtalhosAgenda({ aberta, aoMudar, atalhos }: Props) {
  return (
    <Sheet open={aberta} onOpenChange={aoMudar}>
      <SheetContent side="bottom" className="max-h-[88dvh] overflow-y-auto rounded-t-2xl px-4 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-3 data-[state=open]:duration-300">
        <SheetHeader className="text-left">
          <SheetTitle>Atalhos da agenda</SheetTitle>
          <SheetDescription className="sr-only">Escolha uma ferramenta da agenda.</SheetDescription>
        </SheetHeader>
        <ul className="mt-2 flex flex-col">
          {atalhos.map((a, i) => (
            <li key={a.chave} className={cn(i > 0 && 'border-t border-border/60')}>
              <button
                type="button"
                onClick={() => { aoMudar(false); a.aoEscolher(); }}
                className="flex min-h-14 w-full items-center gap-3 rounded-lg px-1.5 text-left text-base font-medium"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center text-foreground/80" aria-hidden="true">{a.icone}</span>
                <span className="min-w-0 flex-1 truncate">{a.rotulo}</span>
                {!!a.selo && a.selo > 0 && (
                  <span
                    className={cn(
                      'flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-bold text-white',
                      a.corDoSelo === 'verde' ? 'bg-emerald-500' : 'bg-amber-500',
                    )}
                    aria-label={`${a.selo} ${a.selo === 1 ? 'item' : 'itens'}`}
                  >
                    {a.selo}
                  </span>
                )}
                <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </SheetContent>
    </Sheet>
  );
}
