import type { ReactNode } from 'react';
import { linkFalarSobrePlanoClinica } from '@/lib/assinatura/contato';
import { AlertTriangle, Check, Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import {
  dataCompleta,
  dataCurta,
  DIAS_DE_CARENCIA,
  DIAS_PARA_RENOVAR,
  ehPlanoDeClinica,
  FECHADO_NA_BASE_GRATIS,
  LIBERADO_NA_BASE_GRATIS,
  reaisCompleto,
  valorDoPeriodo,
  type Periodo,
  type SituacaoDoPlano,
} from '@/lib/assinatura/planoProfissional';
import type { PedidoDePlano } from '@/hooks/useAssinaturaProfissional';

const DIAS_DO_TESTE = 14;

type Tom = 'amber' | 'neutro' | 'verde' | 'vermelho';
const CLASSES_DO_SELO: Record<Tom, string> = {
  amber: 'bg-amber-500/20 text-amber-800 dark:text-amber-200',
  neutro: 'bg-muted text-muted-foreground',
  verde: 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-200',
  vermelho: 'bg-destructive/15 text-destructive',
};

export function Selo({ tom, children }: { tom: Tom; children: ReactNode }) {
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${CLASSES_DO_SELO[tom]}`}>{children}</span>;
}

const rotuloDoPeriodo = (p: Periodo | null) => (p === 'anual' ? 'anual' : p === 'mensal' ? 'mensal' : null);

function textoDosDias(dias: number): string {
  if (dias <= 0) return 'hoje';
  return dias === 1 ? 'em 1 dia' : `em ${dias} dias`;
}

interface Props {
  situacao: SituacaoDoPlano;
  /** Período do último pagamento confirmado do plano atual (null quando não há). */
  periodo: Periodo | null;
  usoIa: { uso: number; limite: number } | null;
  pedidos: PedidoDePlano[];
  nomesDosPlanos: Record<string, string>;
  aguardandoConfirmacao: boolean;
  onEscolher: () => void;
  onRenovar: () => void;
}

export default function ResumoDoPlano({ situacao, periodo, usoIa, pedidos, nomesDosPlanos, aguardandoConfirmacao, onEscolher, onRenovar }: Props) {
  const acao = (rotulo: string, aoClicar: () => void, desabilitado = false) =>
    aguardandoConfirmacao ? null : (
      <Button type="button" className="w-full" onClick={aoClicar} disabled={desabilitado}>{rotulo}</Button>
    );

  const trocar = aguardandoConfirmacao ? null : (
    <button type="button" className="mx-auto block text-sm font-medium text-primary underline underline-offset-2" onClick={onEscolher}>
      Trocar de plano
    </button>
  );

  return (
    <div className="space-y-5">
      <div className="clinical-card space-y-3">
        {situacao.tipo === 'teste' && (
          <>
            <Selo tom="amber">Em teste</Selo>
            <h3 className="h-card text-base">{situacao.plano.nome} · teste grátis</h3>
            <p className="text-lg font-semibold">
              {situacao.diasRestantes <= 0 ? 'O teste acaba hoje' : situacao.diasRestantes === 1 ? 'Falta 1 dia' : `Faltam ${situacao.diasRestantes} dias`}
            </p>
            <Progress value={Math.min(100, Math.round((situacao.diasRestantes / DIAS_DO_TESTE) * 100))} aria-label="Dias que faltam do teste" />
            <p className="text-sm text-muted-foreground">
              Quando o teste acabar, você continua com a base grátis: agenda, pacientes, MyID e prontuário.
            </p>
            {acao('Escolher meu plano', onEscolher)}
          </>
        )}

        {situacao.tipo === 'base_gratis' && (
          <>
            <Selo tom="neutro">Base grátis</Selo>
            <h3 className="h-card text-base">
              {situacao.acabouEm
                ? `${situacao.eraTeste ? 'Seu teste acabou' : 'Seu plano acabou'} em ${dataCurta(situacao.acabouEm)}`
                : 'Você está na base grátis'}
            </h3>
            <p className="text-sm text-muted-foreground">Seus pacientes e prontuários continuam aqui. Nada foi apagado.</p>
            <div>
              <p className="mb-1 text-micro">Continua liberado</p>
              <ul className="space-y-1 text-sm">
                {LIBERADO_NA_BASE_GRATIS.map((t) => (
                  <li key={t} className="flex items-center gap-2"><Check className="icon-xs text-emerald-600" /> {t}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="mb-1 text-micro">Precisa de plano</p>
              <ul className="space-y-1 text-sm text-muted-foreground">
                {FECHADO_NA_BASE_GRATIS.map((t) => (
                  <li key={t} className="flex items-center gap-2"><Lock className="icon-xs" /> {t}</li>
                ))}
              </ul>
            </div>
            {acao('Escolher meu plano', onEscolher)}
          </>
        )}

        {situacao.tipo === 'ativo' && (
          <>
            <Selo tom="verde">Ativo</Selo>
            <h3 className="h-card text-base">{situacao.plano.nome}{rotuloDoPeriodo(periodo) ? ` · ${rotuloDoPeriodo(periodo)}` : ''}</h3>
            {situacao.vencendo && (
              <div role="alert" className="flex gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                <AlertTriangle className="icon-sm mt-0.5 shrink-0 text-amber-600" />
                <div>
                  <p className="font-semibold">Seu plano vence {textoDosDias(situacao.diasRestantes)}</p>
                  <p className="text-muted-foreground">
                    Renove por Pix para não perder o portal do paciente e as aplicações clínicas. Este aviso também aparece no topo do app.
                  </p>
                </div>
              </div>
            )}
            <p className="text-lg font-semibold">{situacao.vencendo ? 'Vence em' : 'Ativo até'} {dataCompleta(situacao.ate)}</p>
            {!ehPlanoDeClinica(situacao.plano) && (
              <p className="flex justify-between text-sm"><span className="text-muted-foreground">Valor para renovar</span><span className="font-medium">{reaisCompleto(valorDoPeriodo(situacao.plano.preco_mensal, periodo ?? 'mensal'))}</span></p>
            )}
            {ehPlanoDeClinica(situacao.plano) ? (
              <Button asChild variant="outline" className="w-full"><a href={linkFalarSobrePlanoClinica(situacao.plano.nome)}>Falar com a gente</a></Button>
            ) : (
              acao('Renovar por Pix', onRenovar, !situacao.renovacaoLiberada)
            )}
            {!situacao.vencendo && !ehPlanoDeClinica(situacao.plano) && (
              <p className="text-caption">
                O botão de renovar libera {DIAS_PARA_RENOVAR} dias antes do vencimento. Se não renovar, o plano vale até {dataCurta(situacao.ate)}
                {situacao.comCarencia ? ` (mais ${DIAS_DE_CARENCIA} dias de carência)` : ''} e depois o app volta à base grátis.
              </p>
            )}
            {situacao.vencendo && situacao.comCarencia && (
              <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
                <p className="font-semibold text-destructive">Se vencer sem renovar</p>
                <p className="text-muted-foreground">
                  Você tem {DIAS_DE_CARENCIA} dias de carência, até {dataCurta(situacao.carenciaAte)}. Depois disso, o app volta à base grátis.
                  Seus pacientes e prontuários não são apagados.
                </p>
              </div>
            )}
            {!ehPlanoDeClinica(situacao.plano) && trocar}
          </>
        )}

        {situacao.tipo === 'carencia' && (
          <>
            <Selo tom="vermelho">Vencido</Selo>
            <h3 className="h-card text-base">{situacao.plano.nome}</h3>
            <div role="alert" className="flex gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
              <AlertTriangle className="icon-sm mt-0.5 shrink-0 text-destructive" />
              <div>
                <p className="font-semibold">Seu plano venceu em {dataCurta(situacao.venceuEm)}</p>
                <p className="text-muted-foreground">
                  Você tem até {dataCompleta(situacao.carenciaAte)} para renovar. Depois disso, o app volta à base grátis.
                  Seus pacientes e prontuários não são apagados.
                </p>
              </div>
            </div>
            {ehPlanoDeClinica(situacao.plano) ? (
              <Button asChild variant="outline" className="w-full"><a href={linkFalarSobrePlanoClinica(situacao.plano.nome)}>Falar com a gente</a></Button>
            ) : (
              acao('Renovar por Pix', onRenovar)
            )}
          </>
        )}

        {situacao.tipo === 'sem_fim' && (
          <>
            <Selo tom="verde">Ativo</Selo>
            <h3 className="h-card text-base">{situacao.plano.nome}</h3>
            <p className="text-sm text-muted-foreground">Seu plano não tem data de fim.</p>
          </>
        )}
      </div>

      {usoIa && usoIa.limite > 0 && (
        <div className="clinical-card space-y-2">
          <p className="h-card text-sm">Uso de IA neste mês</p>
          <Progress value={Math.min(100, Math.round((usoIa.uso / usoIa.limite) * 100))} aria-label="Uso de IA neste mês" />
          <p className="text-sm">Análises {usoIa.uso} de {usoIa.limite}</p>
        </div>
      )}

      {pedidos.length > 0 && (
        <div className="clinical-card space-y-2">
          <p className="h-card text-sm">Pagamentos</p>
          <ul className="divide-y text-sm">
            {pedidos.map((p) => (
              <li key={p.id} className="space-y-1 py-2 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-3">
                  <span>{dataCompleta(new Date(p.avisado_em))} · Pix {reaisCompleto(p.valor)} · {nomesDosPlanos[p.plano_id] ?? 'Plano'}</span>
                  {p.status === 'confirmado' && <Selo tom="verde">Confirmado</Selo>}
                  {p.status === 'aguardando' && <Selo tom="amber">Aguardando</Selo>}
                  {p.status === 'recusado' && <Selo tom="vermelho">Recusado</Selo>}
                </div>
                {p.status === 'recusado' && p.motivo_recusa && <p className="text-caption">Motivo: {p.motivo_recusa}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
