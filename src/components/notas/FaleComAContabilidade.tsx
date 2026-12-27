import { Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { MENSAGEM_PARA_A_CONTABILIDADE, textoDaMensagemParaACopiar } from '@/lib/notasFiscais/contabilidade';

/** Mensagem genérica para a pessoa levar à contabilidade: o app não sabe o município nem o regime de ninguém. */
export default function FaleComAContabilidade({ comoCartao }: { comoCartao: boolean }) {
  const { toast } = useToast();

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(textoDaMensagemParaACopiar());
      toast({ title: 'Mensagem copiada', description: 'Cole no WhatsApp ou no e-mail da sua contabilidade.' });
    } catch {
      // Sem permissão ou sem navigator.clipboard (página sem https): o aviso pede para copiar à mão.
      toast({ title: 'Não consegui copiar', description: 'Selecione o texto da mensagem e copie à mão.', variant: 'destructive' });
    }
  };

  const { abertura, perguntas, fechamento } = MENSAGEM_PARA_A_CONTABILIDADE;
  const conteudo = (
    <>
      <p className="text-sm leading-snug">
        Quem decide se a clínica precisa de nota, e como emitir, é a contabilidade. Copie a mensagem e mande por WhatsApp ou e-mail.
      </p>
      <div className="space-y-1.5 rounded-xl bg-muted/70 px-3.5 py-3 text-[13px] leading-relaxed">
        <p>{abertura}</p>
        <ol className="list-decimal space-y-1 pl-5">
          {perguntas.map((p) => <li key={p}>{p}</li>)}
        </ol>
        <p>{fechamento}</p>
      </div>
      <Button type="button" variant="outline" className="h-11 w-full gap-2" onClick={copiar}>
        <Copy aria-hidden="true" />Copiar mensagem
      </Button>
    </>
  );
  if (!comoCartao) return <div className="space-y-3">{conteudo}</div>;
  return (
    <section aria-label="Fale com a contabilidade" className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="text-[15px] font-bold">Antes de emitir: fale com a contabilidade</h2>
      {conteudo}
    </section>
  );
}
