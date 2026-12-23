import { Skeleton } from '@/components/ui/skeleton';

interface Props {
  label: string;
  value: number;
  accent?: boolean;
  /** Enquanto os números não chegam, mostra uma barra cinza em vez de um zero que parece dado de verdade. */
  carregando?: boolean;
}

export function StatChip({ label, value, accent, carregando }: Props) {
  return (
    <div className={`rounded-xl px-2 py-2 sm:py-2.5 text-center border ${
      accent
        ? 'bg-primary/5 border-primary/15'
        : 'bg-card border-border/40'
    } shadow-xs`}>
      {carregando ? (
        <Skeleton className="mx-auto h-5 w-10 sm:h-6" data-testid="stat-carregando" />
      ) : (
        <div
          className={`kpi-hero text-xl sm:text-2xl leading-none ${accent ? 'text-gradient-gold' : 'text-foreground'}`}
        >
          {value}
        </div>
      )}
      <div className="text-[9px] sm:text-[10px] font-semibold tracking-[0.18em] uppercase text-muted-foreground mt-1">
        {label}
      </div>
    </div>
  );
}
