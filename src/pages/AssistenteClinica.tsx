import { Link } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import AppLayout from '@/components/AppLayout';
import { Button } from '@/components/ui/button';
import ConversaDoAssistente from '@/components/assistente/ConversaDoAssistente';
import SeletorDoEscopo from '@/components/assistente/SeletorDoEscopo';
import { textosDaPagina } from '@/lib/clinica/assistente';
import { useEscopoDoAssistente } from '@/lib/clinica/escopoEscolhido';

/**
 * Conversa com o assistente da agenda, em tela cheia. O administrador e a recepção falam com a agenda da clínica; o profissional (de clínica ou
 * autônomo) fala só com a própria agenda e os próprios clientes; o administrador que também atende escolhe entre as duas. Ele acha clientes, olha a agenda e os horários livres e prepara
 * marcações, remarcações e cancelamentos para você confirmar. O mesmo assistente aparece como balão em todas as outras telas.
 */
export default function AssistenteClinica() {
  const { escopo, escopos, podeEscolher, escolher, carregando: loading } = useEscopoDoAssistente();

  if (loading) {
    return <AppLayout><div className="flex items-center justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div></AppLayout>;
  }

  const textos = textosDaPagina(escopo);

  return (
    <AppLayout>
      <div className="px-4 py-4 space-y-4 max-w-2xl mx-auto">
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="icon" className="hidden h-8 w-8 md:inline-flex"><Link to={textos.voltarPara} aria-label={textos.voltarRotulo}><ArrowLeft className="h-4 w-4" /></Link></Button>
          <h1 className="text-lg font-black">{textos.titulo}</h1>
        </div>
        {podeEscolher && <SeletorDoEscopo escopos={escopos} escopo={escopo} aoEscolher={escolher} />}
        <ConversaDoAssistente key={escopo} escopo={escopo} enviarEscopo={podeEscolher} />
      </div>
    </AppLayout>
  );
}
