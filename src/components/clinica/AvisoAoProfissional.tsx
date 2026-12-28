import { Eye } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { AVISO_AO_PROFISSIONAL } from '@/lib/equipeDaClinica/aviso';

/** Fica no alto de Minha Clínica para quem não é o administrador: diz, sem rodeio, o que a administração enxerga. */
export function AvisoAoProfissional() {
  return (
    <Card className="flex items-start gap-3 p-4" role="note" aria-label="Aviso ao profissional" data-testid="aviso-ao-profissional">
      <Eye className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      <p className="text-sm">{AVISO_AO_PROFISSIONAL}</p>
    </Card>
  );
}
