import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import {
  dataDoCliente, nomeCompletoDoCliente, textoDoMotivo, type ClienteParecido,
} from '@/lib/clinica/clientesParecidos';

interface Props {
  aberto: boolean;
  nomeDigitado: string;
  candidatos: ClienteParecido[];
  onContinuar: () => void;
  onCancelar: () => void;
}

/** Antes de cadastrar de novo: mostra quem já existe na clínica com nome igual ou parecido, só com dados para reconhecer a pessoa. */
export default function AvisoClientesParecidos({ aberto, nomeDigitado, candidatos, onContinuar, onCancelar }: Props) {
  const temIgual = candidatos.some((c) => c.nivel === 'igual');
  return (
    <AlertDialog open={aberto} onOpenChange={(o) => { if (!o) onCancelar(); }}>
      <AlertDialogContent className="max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {temIgual ? 'Já existe cliente com esse nome' : 'Existe cliente com nome parecido'}
          </AlertDialogTitle>
          <AlertDialogDescription>
            Você está cadastrando <strong>{nomeDigitado}</strong>. Confira se é a mesma pessoa antes de cadastrar de novo.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="max-h-[50vh] space-y-2 overflow-y-auto" aria-label="Clientes com nome igual ou parecido">
          {candidatos.map((c) => {
            const nascimento = dataDoCliente(c.data_nascimento);
            return (
              <li key={c.id} className="rounded-lg border p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{nomeCompletoDoCliente(c)}</span>
                  <Badge variant={c.nivel === 'igual' ? 'default' : 'secondary'}>{textoDoMotivo(c.motivo)}</Badge>
                  {!c.ativo && <Badge variant="outline">Inativo</Badge>}
                </div>
                <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 text-xs text-muted-foreground">
                  <dt>Telefone</dt>
                  <dd>{c.telefone || 'não informado'}</dd>
                  <dt>Nascimento</dt>
                  <dd>{nascimento ?? 'não informado'}</dd>
                  <dt>Atendido por</dt>
                  <dd>{c.profissional_nome || 'não informado'}</dd>
                </dl>
              </li>
            );
          })}
        </ul>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={(e) => { e.preventDefault(); onCancelar(); }}>Voltar e conferir</AlertDialogCancel>
          <AlertDialogAction onClick={(e) => { e.preventDefault(); onContinuar(); }}>É outra pessoa, cadastrar</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
