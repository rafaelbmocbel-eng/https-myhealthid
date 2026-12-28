import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import EtiquetaDaNotaDaVenda from '@/components/notas/EtiquetaDaNotaDaVenda';
import { Badge } from '@/components/ui/badge';
import { reais } from '@/lib/clinica/agendaClinica';
import { situacaoDaVenda } from '@/lib/notasFiscais/regras';
import type { NotaAnotada } from '@/lib/notasFiscais/tipos';
import { detalhesDaSessao, type LinhaDeSessao } from '@/lib/vendas/sessoesNasVendas';

interface Props {
  linha: LinhaDeSessao;
  /** Só o dono fiscal controla as notas; quem é da equipe vê a linha sem a etiqueta. */
  mostrarNota: boolean;
  nota: NotaAnotada | undefined;
}

/**
 * Sessão avulsa já paga, na lista do mês do profissional. Já nasce paga e não tem número de venda; a linha é só para ver:
 * não há "Confirmar pagamento" nem cancelamento.
 */
export default function LinhaDaSessaoEmMinhasVendas({ linha, mostrarNota, nota }: Props) {
  const quando = new Date(linha.data_venda);
  const dia = Number.isNaN(quando.getTime()) ? '' : format(quando, 'dd/MM', { locale: ptBR });
  return (
    <div className="flex items-start gap-3 p-3 rounded-lg border" data-testid="sessao-em-minhas-vendas">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold truncate">{linha.servico}</p>
        <p className="text-[11px] text-muted-foreground">{detalhesDaSessao(linha, dia)}</p>
        {linha.porOutraPessoa && <p className="text-[10px] text-muted-foreground">Registrada por outra pessoa da equipe</p>}
      </div>
      <div className="flex flex-col items-end gap-1 shrink-0">
        <p className="text-sm font-bold">{reais(Number(linha.valor_total) || 0)}</p>
        <Badge variant="outline" className="text-[9px] bg-emerald-500/15 text-emerald-700 border-emerald-500/30">Pago</Badge>
        {mostrarNota && <EtiquetaDaNotaDaVenda dataVenda={linha.data_venda} situacao={situacaoDaVenda(nota)} />}
      </div>
    </div>
  );
}
