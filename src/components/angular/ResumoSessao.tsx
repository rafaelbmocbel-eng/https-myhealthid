import { Fragment, useState, type ReactNode } from 'react';
import { FileDown, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { grau, variacaoTexto, type ComparacaoPosicao, type ComparacaoSessoes, type LinhaSessao, type MedidaSalva } from '@/lib/angular/comparar';
import { textoParaExibir } from '@/lib/angular/leituraDasMedidas';
import { nomeDoResultado } from '@/lib/angular/medidas';
import { NOME_SEM_REGIAO, agruparPorRegiao, type GrupoDeRegiao } from '@/lib/angular/regioes';
import { NOTA_MEMBROS_SUPERIORES, type GrupoMembroSuperior } from '@/lib/angular/relatorioSessao';
import { dataDaSessao, rotuloDaSessao, type SessaoAgrupada } from '@/lib/angular/sessao';
import { ROTULO_VISTA_SESSAO, type VistaSessao } from '@/lib/angular/tiposSessao';
import { LEGENDA_DO_MARCADOR, ROTULO_DA_FAIXA, faixaDaVariacao } from '@/lib/angular/variacao';
import type { EstadoDaAba } from '@/hooks/useSessaoPostural';
import { DICA_COMPARAR, ROTULO_CONFIRMAR, ROTULO_PONTOS_ESTIMADOS, ehMedidaParaConfirmar, rotuloDaComparacaoNoPdf } from '@/components/angular/textosSessao';

/** `pontosEstimados`: os pontos ainda são o que o contorno do corpo indicou, sem ajuste do profissional (só na tela da sessão, nunca no que é gravado). */
export function TextoDaMedida({ m, pontosEstimados = false }: { m: Pick<MedidaSalva, 'id' | 'texto' | 'graus' | 'unidade'>; pontosEstimados?: boolean }) {
  return (
    <>
      {textoParaExibir(m) ?? `${nomeDoResultado(m.id) ?? m.id}: ${grau(m.graus, m.unidade)}`}
      {ehMedidaParaConfirmar(m.id) && <span className="text-muted-foreground"> ({ROTULO_CONFIRMAR})</span>}
      {pontosEstimados && <span className="text-muted-foreground" data-testid="pontos-estimados"> ({ROTULO_PONTOS_ESTIMADOS})</span>}
    </>
  );
}

function LinhaDaComparacao({ l, marcador }: { l: LinhaSessao; marcador: boolean }) {
  const faixa = marcador ? faixaDaVariacao(l.diferenca, l.unidade) : null;
  return (
    <tr className="border-t border-border/50 align-top">
      <td className="py-1.5 pr-2">
        {nomeDoResultado(l.id) ?? l.nome}
        {l.explicacao && <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">{l.explicacao}</span>}
      </td>
      <td className="px-2">{grau(l.antes?.graus, l.antes?.unidade ?? l.depois?.unidade)}{l.sentidoAntes && <span className="block text-[10px] text-muted-foreground">{l.sentidoAntes.rotulo}</span>}</td>
      <td className="px-2">{grau(l.depois?.graus, l.depois?.unidade ?? l.antes?.unidade)}{l.sentidoDepois && <span className="block text-[10px] text-muted-foreground">{l.sentidoDepois.rotulo}</span>}</td>
      <td className="pl-2 font-medium">
        {variacaoTexto(l.diferenca, l.unidade)}
        {faixa && (
          <span data-testid="faixa-da-variacao" data-faixa={faixa} className={cn('mt-0.5 block w-fit whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-medium', faixa === 'dentro_do_erro' ? 'bg-muted text-muted-foreground' : 'bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200')}>
            {ROTULO_DA_FAIXA[faixa]}
          </span>
        )}
      </td>
    </tr>
  );
}

function LinhasDaPosicao({ c, agrupar, marcador }: { c: ComparacaoPosicao; agrupar: boolean; marcador: boolean }) {
  const grupos: GrupoDeRegiao<LinhaSessao>[] = agrupar ? agruparPorRegiao(c.linhas) : [{ regiao: null, itens: c.linhas }];
  return (
    <div className="space-y-1.5" data-testid={`comparacao-${c.posicao}`}>
      <p className="text-xs font-semibold">{c.rotulo}</p>
      {c.situacao !== 'ambas' ? null : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs tabular-nums">
            <thead><tr className="text-left text-muted-foreground"><th className="py-1 pr-2 font-medium">Medida</th><th className="px-2 font-medium">Antes</th><th className="px-2 font-medium">Agora</th><th className="pl-2 font-medium">Variação</th></tr></thead>
            <tbody>
              {grupos.map((g) => (
                <Fragment key={g.regiao?.id ?? 'sem-regiao'}>
                  {agrupar && (
                    <tr className="bg-muted/40"><th colSpan={4} scope="colgroup" className="px-1 py-1 text-left text-[11px] font-semibold text-muted-foreground">{g.regiao?.nome ?? NOME_SEM_REGIAO}</th></tr>
                  )}
                  {g.itens.map((l) => <LinhaDaComparacao key={l.id} l={l} marcador={marcador} />)}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {c.avisos.map((a) => <p key={a.texto} className="rounded-lg bg-muted/50 p-2 text-[11px] text-muted-foreground">{a.texto}</p>)}
    </div>
  );
}

/**
 * Comparação com a avaliação anterior, posição por posição. Mostra só números, lados e avisos neutros: nada de melhor ou pior.
 * `agrupar`: as medidas por região, da cabeça aos pés. `marcador`: diz, em cada variação, se ela cabe no erro do método da foto (3°).
 */
export function TabelaComparacao({ comparacao, agrupar = false, marcador = false }: { comparacao: ComparacaoSessoes; agrupar?: boolean; marcador?: boolean }) {
  if (comparacao.posicoes.length === 0) return <p className="text-xs text-muted-foreground">Ainda não há medida para comparar.</p>;
  return (
    <div className="space-y-3">
      {comparacao.posicoes.map((c) => <LinhasDaPosicao key={c.posicao} c={c} agrupar={agrupar} marcador={marcador} />)}
      {comparacao.avisos.map((a) => <p key={a.texto} className="rounded-lg bg-muted/50 p-2 text-[11px] text-muted-foreground">{a.texto}</p>)}
      {marcador && <p className="text-[11px] text-muted-foreground" data-testid="legenda-do-marcador">{LEGENDA_DO_MARCADOR}</p>}
      <p className="text-[11px] text-muted-foreground">O número não mostra o lado (direito ou esquerdo, anterior ou posterior, varo ou valgo, à frente ou atrás do fio): veja a leitura de cada avaliação. Se o lado mudou entre as avaliações, a variação não é calculada. {comparacao.textoNaoClassifica}</p>
    </div>
  );
}

/** Escolha da avaliação anterior: cada opção traz a data e quantas posições tem, para duas avaliações do mesmo dia não se confundirem. */
export function SeletorDeAnterior({ sessoes, valor, aoMudar, rotulo = 'Avaliação anterior', rotuloDe = rotuloDaSessao, marcarMaisRecente = true }: {
  sessoes: SessaoAgrupada[];
  /** Id escolhido; vazio = a mais recente da lista. */
  valor: string;
  aoMudar: (id: string) => void;
  rotulo?: string;
  /** Texto de cada opção; o padrão é a data e a quantidade de posições. */
  rotuloDe?: (s: SessaoAgrupada) => string;
  /** Escreve "(mais recente)" na primeira opção; desligue quando a lista já tirou a mais recente. */
  marcarMaisRecente?: boolean;
}) {
  const efetivo = valor && sessoes.some((s) => s.id === valor) ? valor : (sessoes[0]?.id ?? '');
  return (
    <select value={efetivo} onChange={(e) => aoMudar(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm" aria-label={rotulo}>
      {sessoes.map((s, i) => <option key={s.id} value={s.id}>{rotuloDe(s)}{marcarMaisRecente && i === 0 ? ' (mais recente)' : ''}</option>)}
    </select>
  );
}

/**
 * Caixinha dos PDFs: a comparação só entra quando marcada, e o texto diz com qual avaliação ela é feita. Sem avaliação anterior fica desligada.
 * `daSessao` é a avaliação do PDF da sessão quando ela pode ser outra que a da posição (na tela de uma posição); sem ela, é a mesma.
 */
export function CaixinhaDaComparacao({ anterior, daSessao = anterior, marcada, aoMudar }: { anterior: SessaoAgrupada | null; daSessao?: SessaoAgrupada | null; marcada: boolean; aoMudar: (v: boolean) => void }) {
  const temAnterior = !!(anterior ?? daSessao);
  return (
    <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <input type="checkbox" checked={temAnterior && marcada} disabled={!temAnterior} onChange={(e) => aoMudar(e.target.checked)} /> {rotuloDaComparacaoNoPdf(anterior, daSessao)}
    </label>
  );
}

export interface PosicaoDoResumo {
  posicao: VistaSessao;
  estado: EstadoDaAba;
  medidas: MedidaSalva[];
}

/**
 * Resumo da sessão: todas as posições com suas medidas, a tabela direito x esquerdo dos membros superiores, a comparação
 * com a avaliação anterior e o PDF. Também serve para uma sessão de uma posição só.
 */
export default function ResumoSessao({
  posicoes, membros, anteriores, anteriorId, anterior, comparacao, comFoto, aoMudarComFoto, comComparacao, aoMudarComComparacao, aoEscolherAnterior, aoIr, aoGerarPdf, gerando, temPaciente, aoNovaSessao, laudo,
}: {
  posicoes: PosicaoDoResumo[];
  membros: GrupoMembroSuperior[];
  anteriores: SessaoAgrupada[];
  anteriorId: string;
  anterior: SessaoAgrupada | null;
  comparacao: ComparacaoSessoes | null;
  comFoto: boolean;
  aoMudarComFoto: (v: boolean) => void;
  /** Liga a comparação com `anterior` no PDF da sessão; começa desligada. */
  comComparacao: boolean;
  aoMudarComComparacao: (v: boolean) => void;
  aoEscolherAnterior: (id: string) => void;
  aoIr: (p: VistaSessao) => void;
  aoGerarPdf: () => void;
  gerando: boolean;
  temPaciente: boolean;
  /** Recomeça a sessão do zero (fotos e pontos descartados; o que foi salvo continua no prontuário). */
  aoNovaSessao?: () => void;
  /** Laudo por região, numa aba ao lado das medidas. */
  laudo?: ReactNode;
}) {
  const feitas = posicoes.filter((p) => p.medidas.length > 0);
  const [aba, setAba] = useState<'medidas' | 'laudo'>('medidas');
  const abas = laudo && feitas.length > 0 ? (
    <div role="tablist" aria-label="Resumo ou laudo" className="grid grid-cols-2 gap-1 rounded-2xl bg-muted p-1">
      {([['medidas', 'Medidas'], ['laudo', 'Laudo por região']] as const).map(([id, rotulo]) => (
        <button key={id} type="button" role="tab" aria-selected={aba === id} onClick={() => setAba(id)}
          className={cn('min-h-11 rounded-xl px-2 text-sm font-semibold', aba === id ? 'bg-background shadow-sm' : 'text-foreground/70')}>{rotulo}</button>
      ))}
    </div>
  ) : null;
  if (abas && aba === 'laudo') {
    return <div className="space-y-3" data-testid="resumo-sessao">{abas}{laudo}</div>;
  }
  return (
    <div className="space-y-3" data-testid="resumo-sessao">
      {abas}
      <div className="space-y-2 rounded-2xl border border-border/60 bg-card p-3">
        <p className="text-sm font-semibold">Medidas da sessão</p>
        <ul className="space-y-2">
          {posicoes.map((p) => (
            <li key={p.posicao} className="rounded-xl border border-border/50 p-2.5" data-testid={`resumo-${p.posicao}`}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">{ROTULO_VISTA_SESSAO[p.posicao]}</p>
                <span className={cn('text-[11px]', p.estado === 'salva' ? 'font-semibold text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground')}>
                  {p.estado === 'salva' ? 'salva ✓' : p.estado === 'pulada' ? 'pulada' : p.medidas.length ? 'não salva' : 'sem medidas'}
                </span>
              </div>
              {p.medidas.length > 0
                ? (
                  <ul className="mt-1 space-y-0.5 text-xs tabular-nums">
                    {agruparPorRegiao(p.medidas).map((g) => (
                      <Fragment key={g.regiao?.id ?? 'sem-regiao'}>
                        {g.regiao && <li className="pt-1 text-[10px] font-semibold uppercase tracking-wide text-primary">{g.regiao.nome}</li>}
                        {g.itens.map((m) => <li key={m.id}><TextoDaMedida m={m} /></li>)}
                      </Fragment>
                    ))}
                  </ul>
                )
                : <p className="mt-1 text-xs text-muted-foreground">{p.estado === 'pulada' ? 'Posição pulada nesta sessão.' : 'Ainda sem medidas nesta posição.'}</p>}
              <Button type="button" variant="ghost" size="sm" className="mt-1 h-10 px-2 text-xs" onClick={() => aoIr(p.posicao)}>
                {p.medidas.length > 0 ? 'Abrir esta posição' : 'Fazer esta posição'}
              </Button>
            </li>
          ))}
        </ul>
      </div>

      {membros.length > 0 && (
        <div className="space-y-2 rounded-2xl border border-border/60 bg-card p-3" data-testid="tabela-membros-superiores">
          <p className="text-sm font-semibold">Membros superiores: direito e esquerdo</p>
          {membros.map((g) => (
            <div key={g.titulo} className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">{g.titulo}</p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs tabular-nums">
                  <thead><tr className="text-left text-muted-foreground"><th className="py-1 pr-2 font-medium">Medida</th><th className="px-2 font-medium">Direito</th><th className="px-2 font-medium">Esquerdo</th><th className="pl-2 font-medium">Diferença (D − E)</th></tr></thead>
                  <tbody>
                    {g.linhas.map((l) => (
                      <tr key={l.nome} className="border-t border-border/50 align-top">
                        <td className="py-1.5 pr-2">{l.nome}{ehMedidaParaConfirmar(l.direito?.id ?? l.esquerdo?.id ?? '') && <span className="block text-[10px] text-muted-foreground">{ROTULO_CONFIRMAR}</span>}</td>
                        <td className="px-2">{grau(l.direito?.graus, l.direito?.unidade)}{l.direito?.sentido && <span className="block text-[10px] text-muted-foreground">{l.direito.sentido}</span>}</td>
                        <td className="px-2">{grau(l.esquerdo?.graus, l.esquerdo?.unidade)}{l.esquerdo?.sentido && <span className="block text-[10px] text-muted-foreground">{l.esquerdo.sentido}</span>}</td>
                        <td className="pl-2 font-medium">{variacaoTexto(l.diferenca, l.unidade)}{l.motivoSemDiferenca && <span className="block text-[10px] font-normal text-muted-foreground">{l.motivoSemDiferenca}</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
          <p className="text-[11px] text-muted-foreground">{NOTA_MEMBROS_SUPERIORES}</p>
        </div>
      )}

      {temPaciente && (
        <div className="space-y-2 rounded-2xl border border-border/60 bg-card p-3" data-testid="comparacao-sessao">
          <p className="text-sm font-semibold">Comparar com avaliação anterior</p>
          {anteriores.length === 0 ? (
            <p className="text-xs text-muted-foreground">Ainda não há avaliação anterior de análise angular em foto registrada para este paciente.</p>
          ) : (
            <>
              <SeletorDeAnterior sessoes={anteriores} valor={anteriorId} aoMudar={aoEscolherAnterior} />
              {anterior && <p className="text-[11px] text-muted-foreground">Comparando com a avaliação de {dataDaSessao(anterior.iniciadaEm) || 'data não informada'}.</p>}
              {comparacao && (feitas.length === 0 ? <p className="text-xs text-muted-foreground">Complete uma medida para comparar.</p> : <TabelaComparacao comparacao={comparacao} />)}
            </>
          )}
        </div>
      )}

      <div className="space-y-2 rounded-2xl border border-border/60 bg-card p-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" onClick={aoGerarPdf} disabled={feitas.length === 0 || gerando} className="min-h-11 gap-1.5">
            {gerando ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />} Gerar PDF da sessão
          </Button>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground"><input type="checkbox" checked={comFoto} onChange={(e) => aoMudarComFoto(e.target.checked)} /> Incluir as fotos</label>
          {temPaciente && <CaixinhaDaComparacao anterior={anterior} marcada={comComparacao} aoMudar={aoMudarComComparacao} />}
        </div>
        <p className="text-[11px] text-muted-foreground">{DICA_COMPARAR} Serve para acompanhar a evolução; não define diagnóstico.</p>
      </div>

      {aoNovaSessao && (
        <Button type="button" variant="outline" className="min-h-11 w-full" onClick={aoNovaSessao}>Começar uma nova sessão</Button>
      )}
    </div>
  );
}
