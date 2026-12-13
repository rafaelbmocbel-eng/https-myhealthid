import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import type { LocalClinica } from '@/lib/clinica/locais';

interface Props {
  /** Locais que o profissional pode escolher (ativos e ligados a ele). */
  disponiveis: LocalClinica[];
  /** Todos os locais da clínica: serve para mostrar o local atual de um agendamento antigo que já não está entre as opções. */
  todos: LocalClinica[];
  valor: string;
  aoMudar: (localId: string) => void;
  /** Bloqueio de agenda não exige local. */
  exigido: boolean;
}

/** Escolha do local do atendimento na Agenda. Só aparece em clínica com locais cadastrados. */
export function SeletorDeLocal({ disponiveis, todos, valor, aoMudar, exigido }: Props) {
  if (disponiveis.length === 0) return null;
  const atual = valor && !disponiveis.some((l) => l.id === valor) ? todos.find((l) => l.id === valor) : undefined;
  const opcoes = atual ? [...disponiveis, atual] : disponiveis;
  return (
    <div>
      <Label>Local{exigido && disponiveis.length > 1 ? ' *' : ''}</Label>
      <div className="flex gap-1.5 flex-wrap mt-1.5" role="group" aria-label="Local do atendimento">
        {opcoes.map((l) => (
          <button
            key={l.id}
            type="button"
            aria-pressed={valor === l.id}
            onClick={() => aoMudar(valor === l.id ? '' : l.id)}
            className={cn(
              'px-3 py-1.5 rounded-lg text-xs font-medium border transition-all',
              valor === l.id
                ? 'border-primary bg-primary/10 text-primary ring-1 ring-primary/30'
                : 'bg-card border-border text-muted-foreground hover:bg-accent/30',
            )}
          >
            {l.nome}{l.ativo ? '' : ' (desativado)'}
          </button>
        ))}
      </div>
    </div>
  );
}
