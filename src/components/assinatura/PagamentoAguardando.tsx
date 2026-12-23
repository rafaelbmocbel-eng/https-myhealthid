import { linkFalarSobrePagamento } from '@/lib/assinatura/contato';
import { Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Link } from 'react-router-dom';
import {
  dataCurta,
  horaCurta,
  reaisCompleto,
  type PlanoDaAssinatura,
} from '@/lib/assinatura/planoProfissional';
import type { PedidoDePlano } from '@/hooks/useAssinaturaProfissional';

interface Props {
  pedido: PedidoDePlano;
  plano: PlanoDaAssinatura | null;
}

export default function PagamentoAguardando({ pedido, plano }: Props) {
  const avisadoEm = new Date(pedido.avisado_em);
  return (
    <section aria-label="Pagamento aguardando confirmação" className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5">
      <p className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-200">
        <Clock className="icon-xs" /> Aguardando confirmação
      </p>
      <h3 className="h-card text-base">Recebemos o seu aviso de pagamento</h3>
      <dl className="mt-3 space-y-1.5 text-sm">
        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Plano</dt><dd className="font-medium">{plano?.nome ?? 'Plano'} · {pedido.periodo === 'anual' ? 'anual' : 'mensal'}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Valor</dt><dd className="font-medium">{reaisCompleto(pedido.valor)}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Avisado em</dt><dd className="font-medium">{dataCurta(avisadoEm)} às {horaCurta(avisadoEm)}</dd></div>
      </dl>
      <p className="mt-3 text-sm">
        Confirmamos em até 1 dia útil. Quando o plano estiver ativo, você recebe um aviso aqui no app. Enquanto isso, nada muda no seu uso.
      </p>
      <Button asChild className="mt-4 w-full"><Link to="/hoje">Voltar ao app</Link></Button>
      <p className="mt-3 text-center text-caption">
        Pagou errado ou quer desfazer este aviso?{' '}
        <a className="font-semibold underline" href={linkFalarSobrePagamento()}>Fale com a gente</a>
      </p>
    </section>
  );
}
