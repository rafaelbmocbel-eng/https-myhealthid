import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import type { LocalClinica } from '@/lib/clinica/locais';

interface Props {
  /** Setores que o profissional pode escolher (ativos e ligados a ele). */
  disponiveis: LocalClinica[];
  /** Todos os setores da clínica: serve para mostrar o setor atual de um agendamento antigo que já não está entre as opções. */
  todos: LocalClinica[];
  valor: string;
  aoMudar: (localId: string) => void;
  /** Bloqueio de agenda não exige setor. */
  exigido: boolean;
}

/** Escolha do setor do atendimento na Agenda. Só aparece em clínica com setores cadastrados. */
export function SeletorDeLocal({ disponiveis, todos, valor, aoMudar, exigido }: Props) {
  if (disponiveis.length === 0) return null;
  const atual = valor && !disponiveis.some((l) => l.id === valor) ? todos.find((l) => l.id === valor) : undefined;
  const opcoes = atual ? [...disponiveis, atual] : disponiveis;
  return (
    <div>
      <Label>Setor{exigido && disponiveis.length > 1 ? ' *' : ''}</Label>
      <div className="flex gap-1.5 flex-wrap mt-1.5" role="group" aria-label="Setor do atendimento">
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
