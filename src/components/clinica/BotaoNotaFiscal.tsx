import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FileText, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { chamarNotaFiscal, ROTULO_NOTA, type NotaFiscal } from '@/lib/notaFiscal';
import { cn } from '@/lib/utils';

/** Nota fiscal de uma venda paga: emitir, acompanhar e abrir o PDF. */
export default function BotaoNotaFiscal({ vendaId, nota, clienteNome }: { vendaId: string; nota?: NotaFiscal; clienteNome?: string | null }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [documento, setDocumento] = useState('');
  const [email, setEmail] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const atualizarListas = () => qc.invalidateQueries({ queryKey: ['notas-fiscais'] });

  const emitir = async () => {
    setOcupado(true);
    try {
      await chamarNotaFiscal({ acao: 'emitir', venda_id: vendaId, documento, email });
      toast({ title: 'Nota enviada ao emissor', description: 'Em instantes ela aparece como emitida.' });
      setAberto(false);
      atualizarListas();
    } catch (err) {
      toast({ title: 'Nota não emitida', description: err instanceof Error ? err.message : String(err), variant: 'destructive' });
    } finally {
      setOcupado(false);
    }
  };

  const consultar = async () => {
    if (!nota) return;
    setOcupado(true);
    try {
      await chamarNotaFiscal({ acao: 'consultar', nota_id: nota.id });
      atualizarListas();
    } catch (err) {
      toast({ title: 'Não foi possível atualizar', description: err instanceof Error ? err.message : String(err), variant: 'destructive' });
    } finally {
      setOcupado(false);
    }
  };

  if (nota && nota.status !== 'erro' && nota.status !== 'cancelada') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px]">
        {nota.status === 'autorizada' && nota.url_pdf ? (
          <a href={nota.url_pdf} target="_blank" rel="noopener noreferrer" className="text-primary underline inline-flex items-center gap-1">
            <FileText className="h-3 w-3" />Nota{nota.numero ? ` nº ${nota.numero}` : ''}
          </a>
        ) : (
          <span className={cn(nota.status === 'autorizada' ? 'text-emerald-700' : 'text-muted-foreground')}>{ROTULO_NOTA[nota.status]}</span>
        )}
        {nota.status !== 'autorizada' && (
          <Button size="icon" variant="ghost" className="h-5 w-5" aria-label="Atualizar situação da nota" disabled={ocupado} onClick={consultar}>
            <RefreshCw className={cn('h-3 w-3', ocupado && 'animate-spin')} />
          </Button>
        )}
      </span>
    );
  }

  return (
    <>
      {nota?.status === 'erro' && nota.mensagem && (
        <span className="text-[10px] text-destructive" title={nota.mensagem}>Nota recusada</span>
      )}
      <Button size="sm" variant="outline" className="h-6 px-2 text-[10px] gap-1" onClick={() => setAberto(true)}>
        <FileText className="h-3 w-3" />{nota?.status === 'erro' ? 'Emitir de novo' : 'Emitir nota'}
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Emitir nota fiscal</DialogTitle>
            <DialogDescription>{clienteNome || 'Cliente'}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="nf-doc">CPF ou CNPJ do cliente (opcional)</Label>
              <Input id="nf-doc" inputMode="numeric" value={documento} onChange={(e) => setDocumento(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="nf-email">E-mail para receber a nota (opcional)</Label>
              <Input id="nf-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setAberto(false)}>Fechar</Button>
            <Button onClick={emitir} disabled={ocupado}>
              {ocupado && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}Emitir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
