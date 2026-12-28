import type { ReactNode } from 'react';
import { Check, Copy, Settings, ShieldCheck, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import type { PassoDaPessoa } from '@/lib/equipeDaClinica/regras';
import { cn } from '@/lib/utils';
import { SecaoDaEquipe } from './pecas';

interface Props {
  passos: PassoDaPessoa[];
  ehAdministrador: boolean;
  /** Texto pronto para o administrador mandar a quem falta configurar os horários. */
  lembrete: string;
  onConfigurarHorarios: () => void;
  onPassarClientes: () => void;
}

function Passo({ feito, titulo, detalhe, children }: { feito: boolean; titulo: string; detalhe: string | null; children?: ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      {feito ? (
        <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-500 text-white"><Check className="h-3 w-3" aria-hidden="true" /></span>
      ) : (
        <span className="mt-0.5 h-5 w-5 shrink-0 rounded-full border-2 border-amber-400" aria-hidden="true" />
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <p className={cn('text-sm', feito ? 'text-muted-foreground' : 'font-semibold')}>
          {titulo}
          <span className="sr-only">{feito ? ' (feito)' : ' (falta fazer)'}</span>
        </p>
        {detalhe && <p className="text-[11px] leading-snug text-muted-foreground">{detalhe}</p>}
        {children}
      </div>
    </li>
  );
}

/** O que falta para a pessoa começar a atender na clínica. Some quando tudo foi feito. */
export default function PrimeirosPassos({ passos, ehAdministrador, lembrete, onConfigurarHorarios, onPassarClientes }: Props) {
  const { toast } = useToast();

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(lembrete);
      toast({ title: 'Lembrete copiado', description: 'Cole na conversa com a pessoa.' });
    } catch {
      // Sem permissão para a área de transferência (navegador antigo ou aba sem foco): o texto fica visível abaixo para copiar à mão.
      toast({ title: 'Não consegui copiar', description: 'Selecione o texto do lembrete abaixo e copie.', variant: 'destructive' });
    }
  };

  const faltaHorarios = passos.some((p) => p.id === 'horarios' && !p.feito);

  return (
    <>
      <SecaoDaEquipe titulo="Primeiros passos" icone={<ShieldCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}>
        <ol className="space-y-3" aria-label="Primeiros passos">
          {passos.map((p) => (
            <Passo key={p.id} feito={p.feito} titulo={p.titulo} detalhe={p.detalhe}>
              {p.id === 'horarios' && !p.feito && (ehAdministrador
                ? (
                  <Button type="button" size="sm" variant="outline" className="h-9 gap-1.5 text-xs" onClick={onConfigurarHorarios}>
                    <Settings className="h-3.5 w-3.5" aria-hidden="true" />Configurar meus horários
                  </Button>
                )
                : (
                  <Button type="button" size="sm" variant="outline" className="h-9 gap-1.5 text-xs" onClick={copiar}>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />Copiar lembrete
                  </Button>
                ))}
              {p.id === 'clientes' && !p.feito && (
                <Button type="button" size="sm" variant="outline" className="h-9 gap-1.5 text-xs" onClick={onPassarClientes}>
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />Passar clientes
                </Button>
              )}
            </Passo>
          ))}
        </ol>
      </SecaoDaEquipe>

      {faltaHorarios && !ehAdministrador && (
        <div className="rounded-xl border bg-card p-3 text-xs">
          <p className="mb-1 font-semibold">Lembrete para copiar</p>
          <p className="select-all leading-snug text-muted-foreground" data-testid="texto-do-lembrete">{lembrete}</p>
        </div>
      )}
    </>
  );
}
