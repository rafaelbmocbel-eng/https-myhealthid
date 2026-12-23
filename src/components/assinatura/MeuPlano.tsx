import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePlanoAtivo } from '@/hooks/usePlanoAtivo';
import {
  useMeusPedidosDePlano,
  useMinhasAssinaturas,
  usePlanosDaAssinatura,
} from '@/hooks/useAssinaturaProfissional';
import {
  ehPlanoDeClinica,
  resolverSituacao,
  type Periodo,
  type PlanoDaAssinatura,
} from '@/lib/assinatura/planoProfissional';
import EscolherPlano from './EscolherPlano';
import PagarComPix from './PagarComPix';
import PagamentoAguardando from './PagamentoAguardando';
import ResumoDoPlano from './ResumoDoPlano';

type Etapa = { nome: 'resumo' } | { nome: 'escolher' } | { nome: 'pagar'; plano: PlanoDaAssinatura; periodo: Periodo };

/** Configurações › Meu plano: situação do plano, escolha, pagamento por Pix e aviso de pagamento. */
export default function MeuPlano() {
  const planosQ = usePlanosDaAssinatura();
  const assinaturasQ = useMinhasAssinaturas(planosQ.data);
  const pedidosQ = useMeusPedidosDePlano();
  const { data: planoDoBanco } = usePlanoAtivo();
  const [etapa, setEtapa] = useState<Etapa>({ nome: 'resumo' });

  if (planosQ.isLoading || assinaturasQ.isLoading || pedidosQ.isLoading) {
    return <p className="flex items-center gap-2 text-caption"><Loader2 className="icon-xs animate-spin" /> Carregando seu plano…</p>;
  }

  if (planosQ.isError || assinaturasQ.isError || pedidosQ.isError || !planosQ.data) {
    return (
      <div className="clinical-card space-y-3">
        <p className="text-sm">Não consegui carregar o seu plano agora.</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => { void planosQ.refetch(); void assinaturasQ.refetch(); void pedidosQ.refetch(); }}
        >
          Tentar de novo
        </Button>
      </div>
    );
  }

  const planos = planosQ.data;
  const pedidos = pedidosQ.data ?? [];
  const situacao = resolverSituacao(assinaturasQ.data ?? []);
  const aguardando = pedidos.find((p) => p.status === 'aguardando') ?? null;
  const nomesDosPlanos = Object.fromEntries(planos.map((p) => [p.id, p.nome]));
  const planoAtualId = 'plano' in situacao && situacao.plano.id ? situacao.plano.id : null;
  const periodoDaRenovacao: Periodo | null =
    pedidos.find((p) => p.status === 'confirmado' && p.plano_id === planoAtualId)?.periodo ?? null;
  const usoIa = planoDoBanco ? { uso: planoDoBanco.uso_ia_atual, limite: planoDoBanco.limite_ia_mensal } : null;

  const renovar = () => {
    const doCatalogo = planos.find((p) => p.id === planoAtualId);
    if (!doCatalogo || ehPlanoDeClinica(doCatalogo)) {
      setEtapa({ nome: 'escolher' });
      return;
    }
    setEtapa({ nome: 'pagar', plano: doCatalogo, periodo: periodoDaRenovacao ?? 'mensal' });
  };

  if (etapa.nome === 'escolher') {
    return (
      <EscolherPlano
        planos={planos}
        planoAtualId={planoAtualId}
        periodoInicial={periodoDaRenovacao ?? 'mensal'}
        onVoltar={() => setEtapa({ nome: 'resumo' })}
        onEscolher={(plano, periodo) => setEtapa({ nome: 'pagar', plano, periodo })}
      />
    );
  }

  if (etapa.nome === 'pagar') {
    return (
      <PagarComPix
        plano={etapa.plano}
        periodo={etapa.periodo}
        onVoltar={() => setEtapa({ nome: 'escolher' })}
        onAvisado={() => setEtapa({ nome: 'resumo' })}
      />
    );
  }

  return (
    <div className="space-y-5">
      {aguardando && <PagamentoAguardando pedido={aguardando} plano={planos.find((p) => p.id === aguardando.plano_id) ?? null} />}
      <ResumoDoPlano
        situacao={situacao}
        periodo={periodoDaRenovacao}
        usoIa={usoIa}
        pedidos={pedidos}
        nomesDosPlanos={nomesDosPlanos}
        aguardandoConfirmacao={!!aguardando}
        onEscolher={() => setEtapa({ nome: 'escolher' })}
        onRenovar={renovar}
      />
    </div>
  );
}
