import { linkFalarSobrePlanoClinica } from '@/lib/assinatura/contato';
import { useState } from 'react';
import { ArrowLeft, Check } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatarReais } from '@/lib/clinica/vagas';
import {
  descreverModulos,
  ehPlanoDeClinica,
  valorDoPeriodo,
  type Periodo,
  type PlanoDaAssinatura,
} from '@/lib/assinatura/planoProfissional';

interface Props {
  planos: PlanoDaAssinatura[];
  planoAtualId: string | null;
  periodoInicial?: Periodo;
  onEscolher: (plano: PlanoDaAssinatura, periodo: Periodo) => void;
  onVoltar: () => void;
}

export default function EscolherPlano({ planos, planoAtualId, periodoInicial = 'mensal', onEscolher, onVoltar }: Props) {
  const [periodo, setPeriodo] = useState<Periodo>(periodoInicial);

  return (
    <div className="space-y-5">
      <Button type="button" variant="ghost" size="sm" className="-ml-2 gap-1.5" onClick={onVoltar}>
        <ArrowLeft className="icon-xs" /> Voltar
      </Button>

      <div>
        <h2 className="h-section">Escolher o plano</h2>
        <p className="text-caption mt-1">Mensal ou anual (2 meses grátis).</p>
      </div>

      <div role="group" aria-label="Período" className="inline-flex rounded-xl border bg-muted/40 p-1 text-sm">
        {([['mensal', 'Mensal'], ['anual', 'Anual · 2 meses grátis']] as const).map(([valor, rotulo]) => (
          <button
            key={valor}
            type="button"
            aria-pressed={periodo === valor}
            onClick={() => setPeriodo(valor)}
            className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${periodo === valor ? 'bg-background shadow-sm' : 'text-muted-foreground'}`}
          >
            {rotulo}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {planos.map((plano, i) => {
          const clinica = ehPlanoDeClinica(plano);
          const anterior = i > 0 ? planos[i - 1] : null;
          const preco = valorDoPeriodo(plano.preco_mensal, periodo);
          const atual = plano.id === planoAtualId;
          return (
            <article
              key={plano.id}
              aria-label={`Plano ${plano.nome}`}
              className={`relative rounded-2xl border p-5 ${plano.destaque ? 'border-primary/60 bg-card shadow-sm ring-1 ring-primary/20' : 'border-border/50 bg-card/60'}`}
            >
              {plano.destaque && <Badge className="absolute -top-3 left-4">Mais escolhido</Badge>}
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="h-card text-base">{plano.nome}</h3>
                {atual && <span className="text-micro">Seu plano atual</span>}
              </div>
              <p className="mt-2 flex items-baseline gap-1">
                <span className="text-2xl font-bold">{formatarReais(preco)}</span>
                <span className="text-caption">/{periodo === 'anual' ? 'ano' : 'mês'}</span>
              </p>
              {plano.limite_ia_mensal > 0 && (
                <p className="mt-1 flex items-center gap-1.5 text-sm"><Check className="icon-xs text-primary" /> {plano.limite_ia_mensal} análises de IA por mês</p>
              )}
              {clinica && plano.profissionais_inclusos !== null && (
                <p className="mt-1 text-sm">
                  Valor fixo com até {plano.profissionais_inclusos} profissionais.
                  {plano.preco_profissional_extra != null && <> Cada profissional a mais: {formatarReais(plano.preco_profissional_extra)} por mês.</>}
                </p>
              )}
              <p className="mt-2 text-caption">{descreverModulos(plano, anterior)}</p>
              {clinica ? (
                <Button asChild variant="outline" className="mt-4 w-full">
                  <a href={linkFalarSobrePlanoClinica(plano.nome)}>Falar com a gente</a>
                </Button>
              ) : (
                <Button
                  type="button"
                  className="mt-4 w-full"
                  variant={plano.destaque ? 'default' : 'outline'}
                  onClick={() => onEscolher(plano, periodo)}
                >
                  Escolher {plano.nome}
                </Button>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
