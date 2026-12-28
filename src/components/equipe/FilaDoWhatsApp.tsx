import { Loader2, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { mensagemPedidoDeAceite } from '@/components/clinica/AtendimentoEmEquipeCard';
import {
  filaAcabou, nomeDoCliente, primeiroNomeDoCliente, proximoDaFila, telefoneParaMostrar, textoDaFila, textoDoFimDaFila,
  type FilaDoWhatsApp as Fila,
} from '@/lib/equipeDaClinica/aceite';

interface Props {
  /** Nulo com a fila fechada. */
  fila: Fila | null;
  /** Quantos WhatsApp já foram abertos nesta rodada. */
  abertos: number;
  ocupado: boolean;
  /** Endereço do perfil do cliente, que vai dentro da mensagem. */
  link: string;
  onAbrir: () => void;
  onPular: () => void;
  onFechar: () => void;
}

/**
 * Um cliente por vez: o navegador só deixa abrir um WhatsApp a cada toque, então a fila espera você enviar a mensagem
 * lá, voltar aqui e tocar de novo.
 */
export default function FilaDoWhatsApp({ fila, abertos, ocupado, link, onAbrir, onPular, onFechar }: Props) {
  const acabou = fila ? filaAcabou(fila) : false;
  const cliente = fila ? proximoDaFila(fila) : null;

  return (
    <Dialog open={fila !== null} onOpenChange={(aberto) => { if (!aberto) onFechar(); }}>
      <DialogContent className="max-w-md" data-testid="fila-do-whatsapp">
        {fila && acabou && (
          <>
            <DialogHeader>
              <DialogTitle>Fila terminada</DialogTitle>
              <DialogDescription>{textoDoFimDaFila(abertos)}</DialogDescription>
            </DialogHeader>
            <p className="text-xs text-muted-foreground">
              Os pedidos aparecem na lista como "Pedido hoje". Quando o cliente aceitar o termo no perfil dele, ele passa para a aba "Já aceitaram".
            </p>
            <Button type="button" className="h-11 w-full" onClick={onFechar}>Voltar para a lista</Button>
          </>
        )}

        {fila && !acabou && cliente && (
          <>
            <DialogHeader>
              <DialogTitle>Pedir o aceite pelo WhatsApp</DialogTitle>
              <DialogDescription>Cliente {textoDaFila(fila)}</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="rounded-xl border p-3">
                <p className="text-sm font-semibold" data-testid="cliente-da-fila">{nomeDoCliente(cliente) || 'Cliente sem nome'}</p>
                <p className="text-xs text-muted-foreground">{telefoneParaMostrar(cliente.telefone)}</p>
              </div>
              <p className="rounded-xl bg-muted/60 p-3 text-xs leading-relaxed" data-testid="mensagem-da-fila">
                {mensagemPedidoDeAceite(primeiroNomeDoCliente(cliente), link)}
              </p>
              <Button type="button" className="h-12 w-full gap-2" disabled={ocupado} onClick={onAbrir}>
                {ocupado
                  ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  : <MessageCircle className="h-4 w-4" aria-hidden="true" />}
                Abrir o WhatsApp
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="outline" className="h-11 flex-1" disabled={ocupado} onClick={onPular}>Pular este cliente</Button>
                <Button type="button" variant="ghost" className="h-11 flex-1" onClick={onFechar}>Parar por aqui</Button>
              </div>
              <p className="text-[11px] leading-snug text-muted-foreground">
                O WhatsApp abre com a mensagem pronta. Toque em enviar lá e volte aqui para o próximo.
              </p>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
