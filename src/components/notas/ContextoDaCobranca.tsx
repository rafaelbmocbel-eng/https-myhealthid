import { reais } from '@/lib/clinica/agendaClinica';
import { formatarDia } from '@/lib/notasFiscais/meses';
import { nomeDoCliente } from '@/lib/notasFiscais/regras';
import { rotuloDaForma } from '@/lib/notasFiscais/planilha';
import type { CobrancaDoMes } from '@/lib/notasFiscais/tipos';

/** Quem pagou, o quê e quanto: a cobrança em que a pessoa está mexendo, dentro das folhas. */
export default function ContextoDaCobranca({ cobranca, mostrarProfissional }: { cobranca: CobrancaDoMes; mostrarProfissional: boolean }) {
  const detalhes = [formatarDia(cobranca.data), rotuloDaForma(cobranca.forma), mostrarProfissional ? cobranca.profissional : null]
    .filter(Boolean).join(' · ');
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl bg-muted/60 p-3">
      <div className="min-w-0">
        <p className="break-words text-sm font-semibold">{nomeDoCliente(cobranca)}</p>
        <p className="break-words text-xs text-muted-foreground">{cobranca.servico}</p>
        <p className="text-xs text-muted-foreground">{detalhes}</p>
      </div>
      <p className="shrink-0 text-sm font-bold tabular-nums">{reais(cobranca.valor)}</p>
    </div>
  );
}
