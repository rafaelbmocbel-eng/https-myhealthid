import AppLayout from '@/components/AppLayout';
import { Skeleton } from '@/components/ui/skeleton';

const HORAS = ['08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00'];
const BLOCOS: Record<number, string> = { 1: 'h-12 w-[46%]', 3: 'h-14 w-[92%]', 5: 'h-12 w-[60%] ml-auto' };

/** Grade da Agenda em cinza enquanto carrega, no lugar da rodinha no meio da tela vazia. */
export function AgendaEsqueleto() {
  return (
    <AppLayout>
      <div className="flex flex-col gap-4 p-4" role="status" aria-busy="true">
        <span className="sr-only">Carregando a agenda</span>
        <div className="flex items-center gap-2">
          <Skeleton className="h-10 w-10 rounded-full" />
          <Skeleton className="h-10 w-16 rounded-full" />
          <Skeleton className="h-10 w-10 rounded-full" />
          <Skeleton className="ml-auto h-10 w-28 rounded-full" />
        </div>
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-10 w-full rounded-xl" />
        <div className="flex flex-col">
          {HORAS.map((hora, i) => (
            <div key={hora} className="flex h-16 gap-2 border-t border-border/50">
              <span className="w-10 shrink-0 pt-1 text-[10px] text-muted-foreground/60">{hora}</span>
              <div className="flex-1 pt-1">
                {BLOCOS[i] && <Skeleton className={`rounded-md ${BLOCOS[i]}`} />}
              </div>
            </div>
          ))}
        </div>
      </div>
    </AppLayout>
  );
}
