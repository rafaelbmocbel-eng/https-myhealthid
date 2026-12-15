import { Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Atalho da Agenda para o assistente, que prepara marcações, remarcações e cancelamentos para o profissional confirmar. */
export function AtalhoAssistente({ className }: { className?: string }) {
  return (
    <Button asChild size="sm" variant="outline" className={className}>
      <Link to="/assistente" aria-label="Assistente da agenda" title="Assistente da agenda"><Sparkles className="h-4 w-4 sm:mr-1.5" /><span className="hidden sm:inline">Assistente</span></Link>
    </Button>
  );
}
