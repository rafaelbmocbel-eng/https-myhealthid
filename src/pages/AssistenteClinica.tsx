import { Link } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import AppLayout from '@/components/AppLayout';
import { Button } from '@/components/ui/button';
import { useClinicaContext } from '@/hooks/useClinicaContext';
import ConversaDoAssistente from '@/components/assistente/ConversaDoAssistente';
import { escopoDoAssistente, textosDaPagina } from '@/lib/clinica/assistente';

/**
 * Conversa com o assistente da agenda, em tela cheia. O administrador e a recepção falam com a agenda da clínica; o profissional (de clínica ou
 * autônomo) fala só com a própria agenda e os próprios clientes. Ele acha clientes, olha a agenda e os horários livres e prepara
 * marcações, remarcações e cancelamentos para você confirmar. O mesmo assistente aparece como balão em todas as outras telas.
 */
export default function AssistenteClinica() {
  const { papel, loading } = useClinicaContext();

  if (loading) {
    return <AppLayout><div className="flex items-center justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div></AppLayout>;
  }

  const escopo = escopoDoAssistente(papel);
  const textos = textosDaPagina(escopo);

  return (
    <AppLayout>
      <div className="px-4 py-4 space-y-4 max-w-2xl mx-auto">
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="icon" className="h-8 w-8"><Link to={textos.voltarPara} aria-label={textos.voltarRotulo}><ArrowLeft className="h-4 w-4" /></Link></Button>
          <h1 className="text-lg font-black">{textos.titulo}</h1>
        </div>
        <ConversaDoAssistente escopo={escopo} />
      </div>
    </AppLayout>
  );
}
