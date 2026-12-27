import { useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import { TEXTO_NAO_CLASSIFICA, variacaoTexto } from '@/lib/angular/comparar';
import { evolucaoDaMedida, opcoesDeEvolucao, rotuloDaOpcao, type EvolucaoDaMedida as Evolucao, type OpcaoDeMedida } from '@/lib/angular/evolucao';
import type { SessaoAgrupada } from '@/lib/angular/sessao';
import { LEGENDA_DO_MARCADOR, ROTULO_DA_FAIXA } from '@/lib/angular/variacao';
import GraficoDeEvolucao from '@/components/angular/GraficoDeEvolucao';

function Selo({ children, aviso = false }: { children: string; aviso?: boolean }) {
  return (
    <span className={cn('inline-block rounded-full px-2 py-0.5 text-[11px] font-medium', aviso ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200' : 'bg-muted text-muted-foreground')}>{children}</span>
  );
}

function TabelaDaEvolucao({ evolucao }: { evolucao: Evolucao }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs tabular-nums" data-testid="historico-da-medida">
        <thead>
          <tr className="text-left text-muted-foreground">
            <th scope="col" className="py-1 pr-2 font-medium">Data</th>
            <th scope="col" className="px-2 font-medium">Valor</th>
            <th scope="col" className="pl-2 font-medium">Variação sobre a anterior</th>
          </tr>
        </thead>
        <tbody>
          {evolucao.pontos.map((p) => (
            <tr key={p.sessaoId} className="border-t border-border/50 align-top" data-sessao={p.sessaoId}>
              <th scope="row" className="py-1.5 pr-2 text-left font-medium">{p.rotulo}</th>
              <td className="space-y-1 px-2 py-1.5">
                <span className="block">{p.texto}</span>
                <span className="flex flex-wrap gap-1">
                  <Selo>{p.comFoto ? 'Com foto guardada' : 'Sem foto guardada'}</Selo>
                  {p.metodoAntigo && <Selo>Pontos do método antigo</Selo>}
                  {p.referenciaDiferente && <Selo aviso>pontos com referência diferente</Selo>}
                </span>
                {p.referenciaDiferente && <span className="block text-[11px] font-normal text-muted-foreground">{p.referenciaDiferente}</span>}
              </td>
              <td className="py-1.5 pl-2">
                {p.variacao === null ? <span className="text-muted-foreground">primeira avaliação</span> : (
                  <>
                    <span className="font-medium">{variacaoTexto(p.variacao.diferenca, p.variacao.unidade)}</span>
                    {p.variacao.faixa && <span className="ml-1.5 inline-block whitespace-nowrap"><Selo aviso={p.variacao.faixa === 'acima_do_erro'}>{ROTULO_DA_FAIXA[p.variacao.faixa]}</Selo></span>}
                    {p.variacao.explicacao && <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">{p.variacao.explicacao}</span>}
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Escolhe a medida que mais se repete; na dúvida, a primeira da cabeça aos pés. */
function medidaPadrao(opcoes: readonly OpcaoDeMedida[]): OpcaoDeMedida | undefined {
  return opcoes.reduce<OpcaoDeMedida | undefined>((melhor, o) => (!melhor || o.avaliacoes > melhor.avaliacoes ? o : melhor), undefined);
}

/**
 * A evolução de uma medida: o gráfico e a tabela com um ponto por avaliação. Só entram as medidas marcadas em duas ou mais avaliações,
 * na mesma posição. O app mostra os números, o lado e os avisos de referência; não diz que melhorou ou piorou.
 */
export default function EvolucaoDaMedidaSecao({ sessoes }: { sessoes: SessaoAgrupada[] }) {
  const grupos = useMemo(() => opcoesDeEvolucao(sessoes), [sessoes]);
  const todas = useMemo(() => grupos.flatMap((g) => g.opcoes), [grupos]);
  const [chave, setChave] = useState('');
  const escolhida = todas.find((o) => o.chave === chave) ?? medidaPadrao(todas);
  const evolucao = useMemo(() => (escolhida ? evolucaoDaMedida(sessoes, escolhida) : null), [sessoes, escolhida]);

  return (
    <section className="space-y-3 rounded-2xl border border-border/60 bg-card p-3 sm:p-4" aria-labelledby="titulo-evolucao-medida" data-testid="evolucao-da-medida">
      <div>
        <h2 id="titulo-evolucao-medida" className="text-sm font-semibold">Evolução de uma medida</h2>
        <p className="text-[12px] text-muted-foreground">A mesma medida, na mesma posição, em cada avaliação em que ela foi marcada.</p>
      </div>
      {!escolhida || !evolucao ? (
        <p className="text-xs text-muted-foreground">Nenhuma medida foi marcada em duas ou mais avaliações ainda. Quando a mesma medida for marcada de novo, a evolução aparece aqui.</p>
      ) : (
        <>
          <label className="block space-y-1">
            <span className="text-[12px] font-medium text-muted-foreground">Medida (só as que aparecem em duas ou mais avaliações)</span>
            <select value={escolhida.chave} onChange={(e) => setChave(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm">
              {grupos.map((g) => (
                <optgroup key={g.regiao} label={g.regiao}>
                  {g.opcoes.map((o) => <option key={o.chave} value={o.chave}>{rotuloDaOpcao(o)}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <GraficoDeEvolucao evolucao={evolucao} />
          <TabelaDaEvolucao evolucao={evolucao} />
          <div className="space-y-1.5 text-[11px] text-muted-foreground">
            {evolucao.eixo.comLado && evolucao.eixo.acima && (
              <p>O gráfico mostra o lado: acima do 0°, {evolucao.eixo.acima}; abaixo, {evolucao.eixo.abaixo}. Se o lado mudar entre duas avaliações, a linha cruza o 0° e a tabela deixa a variação em branco, como a comparação já faz hoje.</p>
            )}
            {evolucao.avisoDoEixo && <p>{evolucao.avisoDoEixo}</p>}
            <p>{LEGENDA_DO_MARCADOR}</p>
            <p>{TEXTO_NAO_CLASSIFICA}</p>
          </div>
        </>
      )}
    </section>
  );
}
