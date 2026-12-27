import { Loader2, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { reais } from '@/lib/clinica/agendaClinica';
import { formatarDia } from '@/lib/notasFiscais/meses';
import { nomeDoCliente, rotuloDoMotivo } from '@/lib/notasFiscais/regras';
import { rotuloDaForma } from '@/lib/notasFiscais/planilha';
import type { CobrancaDoMes } from '@/lib/notasFiscais/tipos';
import EtiquetaDaNota from './EtiquetaDaNota';

interface Props {
  cobranca: CobrancaDoMes;
  mostrarProfissional: boolean;
  desfazendo: boolean;
  onAnotar: (c: CobrancaDoMes) => void;
  onSemNota: (c: CobrancaDoMes) => void;
  onDesfazer: (c: CobrancaDoMes) => void;
}

export default function LinhaDaCobranca({ cobranca: c, mostrarProfissional, desfazendo, onAnotar, onSemNota, onDesfazer }: Props) {
  const cliente = nomeDoCliente(c);
  const detalhes = [formatarDia(c.data), rotuloDaForma(c.forma), mostrarProfissional ? c.profissional : null].filter(Boolean).join(' · ');
  return (
    <li className="space-y-3 rounded-xl border bg-card p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{cliente}</p>
          <p className="truncate text-xs text-muted-foreground">{c.servico}</p>
          <p className="text-xs text-muted-foreground">{detalhes}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <p className="text-sm font-bold tabular-nums">{reais(c.valor)}</p>
          <EtiquetaDaNota situacao={c.situacao} />
        </div>
      </div>

      {c.situacao === 'falta' && (
        <div className="flex gap-2">
          <Button type="button" className="h-11 flex-1 gap-2" aria-label={`Anotar nota de ${cliente}`} onClick={() => onAnotar(c)}>
            <Pencil aria-hidden="true" />Anotar nota
          </Button>
          <Button type="button" variant="outline" className="h-11 flex-1" aria-label={`Marcar “Não precisa” para ${cliente}`} onClick={() => onSemNota(c)}>
            Não precisa
          </Button>
        </div>
      )}

      {c.situacao === 'emitida' && (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] font-semibold text-emerald-800 dark:text-emerald-300">
              Nota nº {c.numero_nota}
              {c.data_emissao ? ` · emitida em ${formatarDia(c.data_emissao)}` : ''}
            </p>
            <Button type="button" variant="ghost" className="h-11 px-3" aria-label={`Editar a nota de ${cliente}`} onClick={() => onAnotar(c)}>
              Editar
            </Button>
          </div>
          {c.observacao && <p className="text-xs text-muted-foreground">Observação: {c.observacao}</p>}
        </div>
      )}

      {c.situacao === 'nao_precisa' && (
        <div className="flex items-center justify-between gap-2">
          <p className="text-[13px] text-slate-600 dark:text-slate-300">Motivo: {rotuloDoMotivo(c.motivo)}</p>
          <Button type="button" variant="ghost" className="h-11 px-3" aria-label={`Desfazer “Não precisa” de ${cliente}`} disabled={desfazendo} onClick={() => onDesfazer(c)}>
            {desfazendo && <Loader2 className="animate-spin" aria-hidden="true" />}
            Desfazer
          </Button>
        </div>
      )}
    </li>
  );
}
