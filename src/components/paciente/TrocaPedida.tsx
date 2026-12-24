import { CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { textoDaReserva, textoDoPedido, type PedidoDeTroca } from '@/lib/bonusDoCliente';
import { cn } from '@/lib/utils';

const TEXTO_SUAVE = 'text-[#566074] dark:text-muted-foreground';

interface Props {
  pedido: PedidoDeTroca | null;
  saldo: number;
  ocupado: boolean;
  aoCancelar: (pedido: PedidoDeTroca) => void;
  aoFechar: () => void;
}

/** A tela "Troca pedida": o código que o cliente mostra para a equipe e o que acontece com os bônus reservados. */
export default function TrocaPedida({ pedido, saldo, ocupado, aoCancelar, aoFechar }: Props) {
  const texto = pedido ? textoDoPedido(pedido) : null;
  return (
    <Sheet open={pedido !== null} onOpenChange={aberto => { if (!aberto) aoFechar(); }}>
      <SheetContent side="bottom" className="mx-auto flex max-h-[92dvh] max-w-md flex-col gap-5 overflow-y-auto rounded-t-[22px] p-5 pb-6 md:max-w-xl">
        {pedido && texto && (
          <>
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-[#E4F4EC] text-[#1B7F4E] dark:bg-emerald-900/30 dark:text-emerald-300">
                <CheckCircle2 className="h-5 w-5" aria-hidden />
              </span>
              <SheetTitle className="text-xl font-bold tracking-tight">Troca pedida</SheetTitle>
            </div>

            <div className="flex flex-col gap-1">
              <p className="m-0 text-[15px] font-bold">{texto.titulo}</p>
              <SheetDescription className={cn('m-0 text-[13px]', TEXTO_SUAVE)}>Mostre este código para a equipe:</SheetDescription>
            </div>

            <div
              role="group"
              aria-label={`Código do pedido: ${pedido.codigo.split('').join(' ')}`}
              className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-[#E0B13C] bg-[#F7F8FB] px-4 py-6 dark:bg-white/5"
            >
              <span className="text-[44px] font-extrabold leading-none tracking-[0.18em] text-[#203760] dark:text-white" aria-hidden>
                {pedido.codigo}
              </span>
              <span className={cn('text-[13px]', TEXTO_SUAVE)}>{texto.validade}</span>
            </div>

            <ol className="m-0 flex list-none flex-wrap items-center gap-2 p-0 text-xs font-semibold" aria-label="Andamento do pedido">
              <li className="rounded-full bg-[#E4F4EC] px-2.5 py-[5px] text-[#1B7F4E] dark:bg-emerald-900/30 dark:text-emerald-300">1 Pedido feito</li>
              <li className={cn('rounded-full bg-[#EEF0F4] px-2.5 py-[5px] dark:bg-white/10', TEXTO_SUAVE)}>2 Entregue pela equipe</li>
            </ol>

            <p className={cn('m-0 text-[13.5px] leading-normal', TEXTO_SUAVE)}>{textoDaReserva(pedido, saldo)}</p>

            <div className="mt-auto flex flex-col gap-2.5">
              <Button
                type="button"
                variant="outline"
                disabled={ocupado}
                className="min-h-[44px] rounded-xl border-[1.5px] border-[#A32626] bg-white text-sm font-semibold text-[#A32626] hover:bg-white/90 dark:bg-transparent dark:text-red-300"
                onClick={() => aoCancelar(pedido)}
              >
                Cancelar pedido
              </Button>
              <Button type="button" className="min-h-[44px] rounded-xl bg-[#203760] text-sm font-semibold text-white hover:bg-[#203760]/90" onClick={aoFechar}>
                Fechar
              </Button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
