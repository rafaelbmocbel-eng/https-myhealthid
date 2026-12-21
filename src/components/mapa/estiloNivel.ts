import { AlertCircle, AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { NivelEixo } from '@/utils/myid/mapaCliente';

// Cor e ícone acompanham o texto do nível: a cor sozinha não pode ser a informação.
export const ESTILO_NIVEL: Record<NivelEixo, { icone: typeof CheckCircle2; faixa: string; selo: string }> = {
  verde: {
    icone: CheckCircle2,
    faixa: 'border-emerald-500/30 bg-emerald-500/5',
    selo: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
  },
  amarelo: {
    icone: AlertTriangle,
    faixa: 'border-amber-500/40 bg-amber-500/5',
    selo: 'bg-amber-500/15 text-amber-900 dark:text-amber-300',
  },
  vermelho: {
    icone: AlertCircle,
    faixa: 'border-rose-500/40 bg-rose-500/5',
    selo: 'bg-rose-500/15 text-rose-900 dark:text-rose-300',
  },
};
