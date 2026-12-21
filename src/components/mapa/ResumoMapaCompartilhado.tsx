import SeloNivel from '@/components/mapa/SeloNivel';
import { ROTULO_PARTE, partesDoResumo, type MapaCompartilhado, type ParteMapa } from '@/utils/myid/mapaCliente';

const NOME_NA_FRASE: Record<ParteMapa, string> = {
  mapa: 'mapa',
  resultados: 'resultados dos questionários',
  metas: 'metas',
};

function juntar(itens: string[]): string {
  if (itens.length <= 1) return itens.join('');
  return `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`;
}

interface Props {
  resumo: MapaCompartilhado;
  /** Prévia para o cliente, antes de enviar. Sem isto, é a visão do profissional que recebeu o pedido. */
  previa?: boolean;
}

/** O que foi compartilhado do mapa, igual para o cliente (prévia antes de enviar) e para o profissional (no pedido). */
export default function ResumoMapaCompartilhado({ resumo, previa = false }: Props) {
  const partes = juntar(partesDoResumo(resumo).map((p) => NOME_NA_FRASE[p]));
  return (
    <div className="space-y-3 text-xs">
      <p className="text-muted-foreground">
        {previa
          ? `O profissional verá: ${partes}. O seu histórico clínico não será compartilhado.`
          : `Compartilhado pelo cliente: ${partes}. O histórico clínico não foi compartilhado.`}
      </p>

      {resumo.eixos && resumo.eixos.length > 0 && (
        <section aria-label={ROTULO_PARTE.mapa}>
          <ul className="space-y-1.5">
            {resumo.eixos.map((eixo) => (
              <li key={eixo.id} className="rounded-lg bg-muted/40 px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">{eixo.titulo}</span>
                  <SeloNivel nivel={eixo.nivel} />
                </div>
                {eixo.atencao.length > 0 && (
                  <ul className="mt-1 space-y-0.5 text-muted-foreground">
                    {eixo.atencao.map((linha) => <li key={linha}>{linha}</li>)}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {resumo.metas && resumo.metas.length > 0 && (
        <section aria-label={ROTULO_PARTE.metas}>
          <p className="mb-1 font-semibold text-foreground">Metas da pessoa</p>
          <ul className="space-y-1">
            {resumo.metas.map((meta) => (
              <li key={meta.nome} className="flex items-baseline justify-between gap-3 rounded-lg bg-muted/40 px-3 py-1.5">
                <span className="min-w-0 flex-1 text-foreground">{meta.nome}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">hoje {meta.nota} de 10</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {resumo.resultados && resumo.resultados.length > 0 && (
        <section aria-label={ROTULO_PARTE.resultados}>
          <p className="mb-1 font-semibold text-foreground">Resultados brutos</p>
          <dl className="space-y-1">
            {resumo.resultados.map((r) => (
              <div key={r.sigla} className="flex items-baseline justify-between gap-3 rounded-lg bg-muted/40 px-3 py-1.5">
                <dt className="min-w-0 flex-1 text-muted-foreground">
                  <span className="font-semibold text-foreground">{r.sigla}</span>{r.nome ? ` · ${r.nome}` : ''}
                </dt>
                <dd className="shrink-0 text-right text-foreground">
                  {r.escore != null && r.escoreMax != null && <span className="tabular-nums">{r.escore} de {r.escoreMax} · </span>}
                  <span className="font-medium">{r.classificacao}</span>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <p className="text-[11px] text-muted-foreground">
        {previa ? 'Resumo montado pelo app a partir do que você respondeu. ' : 'Resumo montado pelo app a partir do que o cliente respondeu. '}
        É uma triagem para orientar o cuidado, não um diagnóstico.
      </p>
    </div>
  );
}
