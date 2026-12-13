import { Link } from 'react-router-dom';
import { Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useClinicaContext } from '@/hooks/useClinicaContext';

/** Atalho para a agenda de todos os profissionais: só para o administrador e a recepção da clínica. */
export function AtalhoAgendaClinica({ className }: { className?: string }) {
  const { papel } = useClinicaContext();
  if (papel !== 'dono' && papel !== 'recepcao') return null;
  return (
    <Button asChild size="sm" variant="outline" className={className}>
      <Link to="/agenda-clinica"><Users className="h-4 w-4 mr-1.5" />Agenda da clínica</Link>
    </Button>
  );
}
