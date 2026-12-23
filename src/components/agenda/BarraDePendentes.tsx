import { useEffect, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, ChevronRight, MessageCircle, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';

export interface PendenteDaBarra {
  id: string;
  nome: string;
  hora: string;
  quando: string;
  ponto?: ReactNode;
}

interface Props {
  pendentes: PendenteDaBarra[];
  ocupadoId: string | null;
  onConfirmar: (id: string) => void;
  onConfirmarWhatsApp: (id: string) => void;
  onRecusar: (id: string) => void;
}

/** No celular estreito o aviso de pendentes é uma barra de uma linha; os botões grandes ficam numa folha de baixo. */
export function BarraDePendentes({ pendentes, ocupadoId, onConfirmar, onConfirmarWhatsApp, onRecusar }: Props) {
  const [aberta, setAberta] = useState(false);
  const total = pendentes.length;

  useEffect(() => {
    if (total === 0) setAberta(false);
  }, [total]);

  if (total === 0) return null;

  const primeiro = pendentes[0];
  const complemento = total === 1 ? ` · ${primeiro.hora}` : ` e mais ${total - 1}`;

  return (
    <div className="sm:hidden border-b bg-amber-50 dark:bg-amber-950/30 px-4 py-2 shrink-0">
      <button
        type="button"
        onClick={() => setAberta(true)}
        className="flex w-full items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-100/70 px-3 py-2 text-left text-amber-900 dark:border-amber-800 dark:bg-amber-900/30 dark:text-amber-100"
      >
        <AlertCircle className="h-5 w-5 shrink-0 text-amber-600" aria-hidden />
        <span className="shrink-0 text-sm font-bold">{total === 1 ? '1 pendente' : `${total} pendentes`}</span>
        <span className="flex min-w-0 flex-1 text-sm opacity-85">
          <span className="truncate">{primeiro.nome}</span>
          <span className="shrink-0 whitespace-pre">{complemento}</span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 opacity-70" aria-hidden />
      </button>

      <Sheet open={aberta} onOpenChange={setAberta}>
        <SheetContent side="bottom" className="max-h-[88dvh] overflow-y-auto rounded-t-2xl pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
          <SheetHeader className="text-left">
            <SheetTitle>{total === 1 ? '1 agendamento pendente' : `${total} agendamentos pendentes`}</SheetTitle>
            <SheetDescription className="sr-only">Confirme ou recuse cada pedido de horário.</SheetDescription>
          </SheetHeader>
          <ul className="mt-4 flex flex-col gap-4">
            {pendentes.map(p => (
              <li key={p.id} className="flex flex-col gap-2 rounded-2xl border border-amber-200 bg-card p-3 dark:border-amber-800">
                <div className="flex flex-col px-1">
                  <span className="flex items-center gap-1.5 text-base font-semibold">{p.ponto}{p.nome}</span>
                  <span className="text-sm text-muted-foreground">{p.quando}</span>
                </div>
                <Button
                  disabled={ocupadoId === p.id}
                  className="h-12 w-full gap-2 bg-emerald-600 text-base font-bold text-white hover:bg-emerald-700"
                  onClick={() => onConfirmarWhatsApp(p.id)}
                  title="Confirma e abre WhatsApp com mensagem pronta"
                >
                  <MessageCircle className="h-5 w-5" aria-hidden /> Confirmar + WhatsApp
                </Button>
                <Button
                  variant="outline"
                  disabled={ocupadoId === p.id}
                  className="h-12 w-full gap-2 text-base font-bold"
                  onClick={() => onConfirmar(p.id)}
                >
                  <CheckCircle2 className="h-5 w-5" aria-hidden /> Confirmar
                </Button>
                <Button
                  variant="outline"
                  disabled={ocupadoId === p.id}
                  className="h-12 w-full gap-2 border-red-300 text-base font-bold text-red-600 hover:bg-red-50 hover:text-red-700"
                  onClick={() => onRecusar(p.id)}
                >
                  <X className="h-5 w-5" aria-hidden /> Recusar
                </Button>
              </li>
            ))}
          </ul>
        </SheetContent>
      </Sheet>
    </div>
  );
}
