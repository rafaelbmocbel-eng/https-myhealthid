import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useToast } from '@/hooks/use-toast';
import { useMarcarSemNota } from '@/hooks/useNotasFiscais';
import { mensagemDeErro } from '@/lib/clinica/agendaClinica';
import { MOTIVOS_SEM_NOTA, nomeDoCliente, validarMotivo } from '@/lib/notasFiscais/regras';
import type { CobrancaDoMes } from '@/lib/notasFiscais/tipos';
import ContextoDaCobranca from './ContextoDaCobranca';

interface Props {
  cobranca: CobrancaDoMes | null;
  mostrarProfissional: boolean;
  onClose: () => void;
}

export default function NaoPrecisaDialog({ cobranca, mostrarProfissional, onClose }: Props) {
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
  const marcar = useMarcarSemNota();
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    const conferido = validarMotivo(motivo);
    if (conferido.ok === false) {
      setErro(conferido.erro);
      return;
    }
    try {
      await marcar.mutateAsync({ vendaId: cobranca.venda_id, motivo: conferido.motivo });
      toast({ title: 'Marcada como “Não precisa”' });
      onClose();
    } catch (err) {
      toast({ title: 'Não foi possível marcar', description: mensagemDeErro(err), variant: 'destructive' });
    }
  };

  return (
    <form onSubmit={salvar} className="space-y-4" noValidate>
      <DialogHeader>
        <DialogTitle>Esta cobrança não precisa de nota</DialogTitle>
        <DialogDescription className="sr-only">
          Escolha por que a cobrança de {nomeDoCliente(cobranca)} não precisa de nota fiscal.
        </DialogDescription>
      </DialogHeader>

      <ContextoDaCobranca cobranca={cobranca} mostrarProfissional={mostrarProfissional} />

      <RadioGroup
        value={motivo} aria-label="Motivo" aria-invalid={!!erro} className="gap-2"
        onValueChange={(valor) => { setMotivo(valor); setErro(null); }}
      >
        {MOTIVOS_SEM_NOTA.map((m) => (
          <label
            key={m.id} htmlFor={`motivo-${m.id}`}
            className="flex min-h-[52px] cursor-pointer items-center gap-3 rounded-xl border bg-background px-3.5 py-2 text-sm font-medium has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5"
          >
            <RadioGroupItem id={`motivo-${m.id}`} value={m.id} className="h-5 w-5" />
            {m.rotulo}
          </label>
        ))}
      </RadioGroup>
      {erro && <p role="alert" className="text-xs text-destructive">{erro}</p>}

      <p className="text-xs leading-relaxed text-muted-foreground">
        Quem decide se precisa de nota é você e a sua contabilidade. O app só guarda o motivo e quem marcou.
      </p>

      <div className="flex flex-col gap-2">
        <Button type="submit" className="h-11 w-full" disabled={marcar.isPending}>
          {marcar.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          Salvar
        </Button>
        <Button type="button" variant="ghost" className="h-11 w-full" onClick={onClose} disabled={marcar.isPending}>Cancelar</Button>
      </div>
    </form>
  );
}
