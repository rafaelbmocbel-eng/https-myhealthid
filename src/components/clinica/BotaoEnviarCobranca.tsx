import { useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { linkWhatsapp, mensagemDeErro } from '@/lib/clinica/agendaClinica';

interface Resposta { enviado?: boolean; mensagem?: string; telefone?: string | null; error?: string }

async function lerErro(error: unknown): Promise<string> {
  const ctx = (error as { context?: { json?: () => Promise<Resposta> } } | null)?.context;
  if (ctx?.json) {
    try {
      const corpo = await ctx.json();
      if (corpo?.error) return corpo.error;
    } catch {
      // corpo sem JSON: cai na mensagem genérica abaixo
    }
  }
  return error instanceof Error ? error.message : String(error);
}

/**
 * Manda ao cliente o valor, o Pix e o link de cartão da clínica. Sai pelo WhatsApp ligado ao app; se não houver
 * número ligado (ou o cliente não tiver telefone), abre o WhatsApp do aparelho com a mensagem pronta.
 */
export default function BotaoEnviarCobranca({ vendaId, onEnviado }: { vendaId: string; onEnviado?: () => void }) {
  const { toast } = useToast();
  const [enviando, setEnviando] = useState(false);

  const enviar = async () => {
    setEnviando(true);
    try {
      const { data, error } = await supabase.functions.invoke<Resposta>('enviar-cobranca', { body: { venda_id: vendaId } });
      if (error) throw new Error(await lerErro(error));
      if (data?.enviado) {
        toast({ title: 'Cobrança enviada pelo WhatsApp ✅' });
        onEnviado?.();
        return;
      }
      if (data?.mensagem) {
        window.open(linkWhatsapp(data.telefone, data.mensagem), '_blank', 'noopener');
        toast({ title: 'Abrimos o WhatsApp com a cobrança pronta', description: 'Confira o número e toque em enviar.' });
        return;
      }
      throw new Error('falha_ao_enviar');
    } catch (err) {
      toast({ title: 'Não foi possível enviar a cobrança', description: mensagemDeErro(err), variant: 'destructive' });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Button size="sm" variant="outline" className="h-6 px-2 text-[10px] gap-1" disabled={enviando} onClick={enviar}>
      {enviando ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}Enviar cobrança
    </Button>
  );
}
