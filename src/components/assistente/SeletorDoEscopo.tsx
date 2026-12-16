import { cn } from '@/lib/utils';
import { ROTULO_DO_ESCOPO, type EscopoDoAssistente } from '@/lib/clinica/assistente';

interface Props {
  escopos: EscopoDoAssistente[];
  escopo: EscopoDoAssistente;
  aoEscolher: (escopo: EscopoDoAssistente) => void;
  className?: string;
}

/** Só aparece para quem tem mais de uma agenda (o administrador que também atende). */
export default function SeletorDoEscopo({ escopos, escopo, aoEscolher, className }: Props) {
  if (escopos.length < 2) return null;
  return (
    <div role="radiogroup" aria-label="Com qual agenda o assistente fala" className={cn('flex gap-1 rounded-lg bg-muted p-1', className)}>
      {escopos.map((e) => (
        <button
          key={e}
          type="button"
          role="radio"
          aria-checked={e === escopo}
          onClick={() => aoEscolher(e)}
          className={cn(
            'flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors',
            e === escopo ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {ROTULO_DO_ESCOPO[e]}
        </button>
      ))}
    </div>
  );
}
