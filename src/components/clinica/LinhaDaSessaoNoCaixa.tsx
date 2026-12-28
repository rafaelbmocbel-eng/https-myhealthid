import { format } from 'date-fns';
import EtiquetaDaNotaDaVenda from '@/components/notas/EtiquetaDaNotaDaVenda';
import { Badge } from '@/components/ui/badge';
import { reais } from '@/lib/clinica/agendaClinica';
import { textoDaSessao, type SessaoDoCaixa } from '@/lib/clinica/caixaDoDia';
import { situacaoDaVenda } from '@/lib/notasFiscais/regras';
import type { NotaAnotada } from '@/lib/notasFiscais/tipos';

interface Props {
  sessao: SessaoDoCaixa;
  /** Só o administrador controla as notas; a recepção vê a linha sem a etiqueta. */
  mostrarNota: boolean;
  nota: NotaAnotada | undefined;
}

/**
 * Sessão avulsa cobrada na hora. Já nasce paga e não tem número de venda; nesta etapa a linha é só para ver:
 * não há "Confirmar" nem "Cancelar".
 */
export default function LinhaDaSessaoNoCaixa({ sessao, mostrarNota, nota }: Props) {
  const hora = Number.isNaN(new Date(sessao.recebido_em).getTime()) ? '' : format(new Date(sessao.recebido_em), 'HH:mm');
  return (
    <div className="rounded-xl border bg-card p-3 text-xs space-y-1" data-testid="sessao-do-caixa">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold truncate">{sessao.cliente_nome || 'Sem nome'}</span>
        <span className="font-bold">{reais(Number(sessao.valor || 0))}</span>
      </div>
      <div className="flex items-center justify-between gap-2 text-muted-foreground">
        <span className="truncate">{textoDaSessao(sessao, hora)}</span>
        <Badge variant="default" className="text-[9px] h-4 shrink-0">Pago</Badge>
      </div>
      {mostrarNota && (
        <div className="flex gap-1 pt-1 flex-wrap">
          <EtiquetaDaNotaDaVenda dataVenda={sessao.recebido_em} situacao={situacaoDaVenda(nota)} />
        </div>
      )}
    </div>
  );
}
