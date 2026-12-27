import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { useAnotarNota, useDesfazerNota } from '@/hooks/useNotasFiscais';
import { mensagemDeErro } from '@/lib/clinica/agendaClinica';
import { hojeLocalISO } from '@/lib/dataLocal';
import {
  LIMITE_NUMERO_DA_NOTA, LIMITE_OBSERVACAO, PRIMEIRO_DIA_VALIDO, formularioDaNota, nomeDoCliente, validarFormularioDaNota,
  type ErrosDoFormularioDaNota,
} from '@/lib/notasFiscais/regras';
import type { CobrancaDoMes } from '@/lib/notasFiscais/tipos';
import ContextoDaCobranca from './ContextoDaCobranca';

interface Props {
  cobranca: CobrancaDoMes | null;
  mostrarProfissional: boolean;
  onClose: () => void;
}

export default function AnotarNotaDialog({ cobranca, mostrarProfissional, onClose }: Props) {
  return (
    <Dialog open={!!cobranca} onOpenChange={(aberto) => { if (!aberto) onClose(); }}>
      <DialogContent className="max-w-md">
        {cobranca && <Formulario key={cobranca.venda_id} cobranca={cobranca} mostrarProfissional={mostrarProfissional} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function Formulario({ cobranca, mostrarProfissional, onClose }: { cobranca: CobrancaDoMes; mostrarProfissional: boolean; onClose: () => void }) {
  const { toast } = useToast();
  const anotar = useAnotarNota();
  const desfazer = useDesfazerNota();
  const hoje = hojeLocalISO();
  const corrigindo = cobranca.situacao === 'emitida';
  const [campos, setCampos] = useState(() => formularioDaNota(cobranca, hoje));
  const [erros, setErros] = useState<ErrosDoFormularioDaNota>({});
  const [confirmandoRemocao, setConfirmandoRemocao] = useState(false);
  const ocupado = anotar.isPending || desfazer.isPending;

  const mudar = (campo: keyof typeof campos, valor: string) => {
    setCampos((atual) => ({ ...atual, [campo]: valor }));
    setErros((atual) => ({ ...atual, [campo]: undefined }));
  };

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    const conferido = validarFormularioDaNota(campos, hoje);
    if (conferido.ok === false) {
      setErros(conferido.erros);
      return;
    }
    try {
      await anotar.mutateAsync({
        vendaId: cobranca.venda_id,
        numero: conferido.valores.numero,
        data: conferido.valores.data,
        observacao: conferido.valores.observacao,
      });
      toast({ title: corrigindo ? 'Nota corrigida' : 'Nota anotada' });
      onClose();
    } catch (err) {
      toast({ title: 'Não foi possível anotar a nota', description: mensagemDeErro(err), variant: 'destructive' });
    }
  };

  const remover = async () => {
    try {
      await desfazer.mutateAsync(cobranca.venda_id);
      toast({ title: 'Anotação removida', description: 'A cobrança voltou para “Falta nota”.' });
      onClose();
    } catch (err) {
      toast({ title: 'Não foi possível remover', description: mensagemDeErro(err), variant: 'destructive' });
    }
  };

  return (
    <form onSubmit={salvar} className="space-y-4" noValidate>
      <DialogHeader>
        <DialogTitle>{corrigindo ? 'Corrigir nota emitida' : 'Anotar nota emitida'}</DialogTitle>
        <DialogDescription className="sr-only">
          Digite o número e a data da nota que você emitiu para a cobrança de {nomeDoCliente(cobranca)}.
        </DialogDescription>
      </DialogHeader>

      <ContextoDaCobranca cobranca={cobranca} mostrarProfissional={mostrarProfissional} />

      <div className="space-y-1.5">
        <Label htmlFor="nota-numero">Número da nota</Label>
        <Input
          id="nota-numero" value={campos.numero} autoFocus autoComplete="off" placeholder="Ex.: 1043" className="h-11"
          maxLength={LIMITE_NUMERO_DA_NOTA * 2} aria-invalid={!!erros.numero} aria-describedby="nota-numero-ajuda"
          onChange={(e) => mudar('numero', e.target.value)}
        />
        <p id="nota-numero-ajuda" className={erros.numero ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'} role={erros.numero ? 'alert' : undefined}>
          {erros.numero ?? 'Como aparece na nota que você emitiu.'}
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="nota-data">Data em que a nota foi emitida</Label>
        <Input
          id="nota-data" type="date" value={campos.data} min={PRIMEIRO_DIA_VALIDO} max={hoje} className="h-11"
          aria-invalid={!!erros.data} aria-describedby={erros.data ? 'nota-data-erro' : undefined}
          onChange={(e) => mudar('data', e.target.value)}
        />
        {erros.data && <p id="nota-data-erro" role="alert" className="text-xs text-destructive">{erros.data}</p>}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="nota-observacao">Observação (opcional)</Label>
        <Textarea
          id="nota-observacao" value={campos.observacao} rows={2} placeholder="Ex.: emitida pela contabilidade"
          maxLength={LIMITE_OBSERVACAO + 50} aria-invalid={!!erros.observacao} aria-describedby={erros.observacao ? 'nota-observacao-erro' : undefined}
          onChange={(e) => mudar('observacao', e.target.value)}
        />
        {erros.observacao && <p id="nota-observacao-erro" role="alert" className="text-xs text-destructive">{erros.observacao}</p>}
      </div>

      <div className="flex flex-col gap-2">
        <Button type="submit" className="h-11 w-full" disabled={ocupado}>
          {anotar.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          Salvar
        </Button>
        <Button type="button" variant="ghost" className="h-11 w-full" onClick={onClose} disabled={ocupado}>Cancelar</Button>
      </div>

      {corrigindo && (
        <div className="border-t pt-3">
          {confirmandoRemocao ? (
            <div className="space-y-2" role="group" aria-label="Confirmar a remoção">
              <p className="text-sm">Remover esta anotação? A cobrança volta para “Falta nota”.</p>
              <div className="flex gap-2">
                <Button type="button" variant="destructive" className="h-11 flex-1" onClick={remover} disabled={ocupado}>
                  {desfazer.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  Remover
                </Button>
                <Button type="button" variant="outline" className="h-11 flex-1" onClick={() => setConfirmandoRemocao(false)} disabled={ocupado}>Voltar</Button>
              </div>
            </div>
          ) : (
            <Button type="button" variant="ghost" className="h-11 w-full text-destructive hover:text-destructive" onClick={() => setConfirmandoRemocao(true)} disabled={ocupado}>
              Remover esta anotação
            </Button>
          )}
        </div>
      )}

      <p className="text-xs leading-relaxed text-muted-foreground">
        O app não emite nem confere a nota: só guarda o número e a data que você digitar.
      </p>
    </form>
  );
}
