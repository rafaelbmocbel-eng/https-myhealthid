import { reais } from '@/lib/clinica/agendaClinica';
import { ORDEM_DAS_SITUACOES, ROTULO_DA_SITUACAO, pluralizar, rotuloDoTotal, type ResumoDasNotas } from '@/lib/notasFiscais/regras';
import type { SituacaoDaNota } from '@/lib/notasFiscais/tipos';
import { TOM_DA_SITUACAO } from './tons';

// Na barra, o que já tem nota vem primeiro; na legenda, o que falta (que pede ação) vem primeiro.
const ORDEM_DA_BARRA: readonly SituacaoDaNota[] = ['emitida', 'falta', 'nao_precisa'];

export default function TotalDoMes({ mes, resumo }: { mes: string; resumo: ResumoDasNotas }) {
  const descricaoDaBarra = ORDEM_DA_BARRA.map((s) => `${ROTULO_DA_SITUACAO[s]} ${reais(resumo.porSituacao[s].valor)}`).join(', ');
  return (
    <section aria-label="Resumo do mês" className="space-y-3 rounded-xl border bg-card p-4">
      <div>
        <p className="text-xs text-muted-foreground">{rotuloDoTotal(mes)}</p>
        <p className="text-[26px] font-bold leading-tight tabular-nums">{reais(resumo.valor)}</p>
        <p className="text-xs text-muted-foreground">{pluralizar(resumo.quantidade, 'cobrança', 'cobranças')}</p>
      </div>
      <div role="img" aria-label={descricaoDaBarra} className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
        {ORDEM_DA_BARRA.filter((s) => resumo.porSituacao[s].valor > 0).map((s) => (
          <span key={s} className={TOM_DA_SITUACAO[s].ponto} style={{ flexGrow: resumo.porSituacao[s].valor, flexBasis: 0 }} />
        ))}
      </div>
      <ul className="space-y-0.5">
        {ORDEM_DAS_SITUACOES.map((s) => (
          <li key={s} className="flex min-h-7 items-center justify-between text-[13px]">
            <span className="flex items-center gap-2">
              <i aria-hidden="true" className={`h-2.5 w-2.5 rounded-[3px] ${TOM_DA_SITUACAO[s].ponto}`} />
              {ROTULO_DA_SITUACAO[s]} · {resumo.porSituacao[s].qtd}
            </span>
            <b className="tabular-nums">{reais(resumo.porSituacao[s].valor)}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}
