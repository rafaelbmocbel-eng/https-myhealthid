import { createContext, useContext, useMemo, useState } from 'react';
import { Loader2, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { usePagamentosRecebidos, useVencimentosDoPlano } from '@/hooks/useReceitasVencimentos';
import { abrirComprovante } from '@/lib/assinatura/comprovante';
import { ID_DOS_PAGAMENTOS_A_CONFIRMAR } from '@/components/admin/PagamentosPlanoCard';
import { dataCompleta, dataCurta, horaCurta } from '@/lib/assinatura/planoProfissional';
import {
  acessoAte,
  agruparPagamentosPorMes,
  agruparVencimentos,
  contarPagamentos,
  filtrarPagamentos,
  periodoCurto,
  quandoVence,
  quandoVenceu,
  reaisResumo,
  resumirMes,
  resumirVencimentos,
  serieRecebidoPorMes,
  type FiltroDePagamentos,
  type MesDePagamentos,
  type PagamentoRecebido,
  type VencimentoComFaixa,
} from '@/lib/assinatura/receitas';

type Aba = 'vencimentos' | 'pagamentos';

const MESES_ABERTOS = 2;

const CHIP = {
  ok: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300',
  aviso: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  perigo: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300',
  neutro: 'bg-muted text-muted-foreground',
} as const;

function Chip({ tom, children }: { tom: keyof typeof CHIP; children: React.ReactNode }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${CHIP[tom]}`}>{children}</span>;
}

function Numero({ rotulo, valor, detalhe, tom, destaque, testId }: {
  rotulo: string;
  valor: string;
  detalhe: string;
  tom?: 'aviso' | 'perigo';
  destaque?: boolean;
  testId: string;
}) {
  const corDoValor = tom === 'perigo' ? 'text-destructive' : tom === 'aviso' ? 'text-amber-700 dark:text-amber-400' : '';
  return (
    <div className={`flex flex-col gap-0.5 rounded-xl border bg-card px-3.5 py-3 ${destaque ? 'border-primary' : 'border-border'}`} data-testid={testId}>
      <span className="text-xs font-semibold text-muted-foreground">{rotulo}</span>
      <span className={`text-xl font-bold tabular-nums sm:text-2xl ${corDoValor}`}>{valor}</span>
      <span className="text-xs text-muted-foreground">{detalhe}</span>
    </div>
  );
}

function plural(n: number, singular: string, pluralDe: string): string {
  return `${n} ${n === 1 ? singular : pluralDe}`;
}

function GraficoDeBarras({ barras }: { barras: ReturnType<typeof serieRecebidoPorMes> }) {
  const descricao = barras.map((b) => `${b.rotulo} ${b.total > 0 ? reaisResumo(b.total) : 'R$ 0'}`).join(', ');
  return (
    <div className="flex flex-col gap-2" data-testid="grafico-recebido">
      <b className="text-[13px]">Recebido por mês (Pix confirmados)</b>
      <div role="img" aria-label={`Recebido por mês: ${descricao}`} className="grid h-[150px] grid-cols-6 items-end gap-2.5 border-b border-border px-1.5">
        {barras.map((b) => (
          <div key={b.mes} className="flex h-full flex-col items-center justify-end gap-1" data-testid={`barra-${b.mes}`}>
            <em className="text-[11.5px] font-semibold not-italic tabular-nums">{b.total > 0 ? reaisResumo(b.total).replace(/^R\$\s*/, '') : '—'}</em>
            <i
              className={`block w-full max-w-[44px] rounded-t-md border border-b-0 ${b.atual ? 'border-primary bg-primary' : 'border-border bg-muted'}`}
              style={{ height: `${Math.max(b.altura, 1)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-6 gap-2.5 px-1.5 text-center text-xs text-muted-foreground" aria-hidden="true">
        {barras.map((b) => <span key={b.mes}>{b.rotulo}</span>)}
      </div>
    </div>
  );
}

function irParaPagamentosAConfirmar() {
  const alvo = document.getElementById(ID_DOS_PAGAMENTOS_A_CONFIRMAR);
  if (!alvo) return;
  alvo.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// No painel do dono os pagamentos ficam em outra aba: quem monta a tela diz como chegar lá. Sem isso, rola até o cartão na mesma página.
const AbrirPagamentosContext = createContext<(() => void) | null>(null);

function LinhaDeVencimento({ item, agora }: { item: VencimentoComFaixa; agora: Date }) {
  const abrirPagamentos = useContext(AbrirPagamentosContext) ?? irParaPagamentosAConfirmar;
  const emCarencia = item.faixa === 'carencia';
  const tomDoPrazo = emCarencia ? 'perigo' : item.faixa === 'sete_dias' ? 'aviso' : 'neutro';
  // No celular, cada pessoa é um cartão de 2 colunas (nome e prazo / plano e valor / data e aviso / botão).
  // A partir de sm, vira uma linha de 6 colunas; o contêiner da data usa `contents` no celular para o prazo subir para o canto do nome.
  const solta = 'sm:col-auto sm:row-auto';
  return (
    <div
      className={`grid grid-cols-2 gap-x-3 gap-y-1 rounded-lg border bg-card px-3 py-2.5 text-[13.5px] sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,.7fr)_minmax(0,1.2fr)_minmax(0,.9fr)] sm:items-center sm:gap-y-0 ${emCarencia ? 'border-destructive' : 'border-border'}`}
      data-testid="linha-vencimento"
    >
      <div className={`col-start-1 row-start-1 min-w-0 ${solta}`}>
        <b className="block truncate font-semibold">{item.nome}</b>
        <span className="block truncate text-[11.5px] text-muted-foreground">{item.email ?? 'sem e-mail'}</span>
      </div>
      <div className={`col-start-1 row-start-2 ${solta}`}>{item.plano_nome} · {periodoCurto(item.periodo)}</div>
      <div className="contents sm:flex sm:flex-wrap sm:items-center sm:gap-1.5">
        <span className={`col-start-1 row-start-3 text-muted-foreground sm:text-foreground ${solta}`}>{emCarencia ? `Venceu ${dataCurta(item.fim)}` : dataCurta(item.fim)}</span>
        <span className={`col-start-2 row-start-1 justify-self-end sm:justify-self-auto ${solta}`}>
          <Chip tom={tomDoPrazo}>{emCarencia ? quandoVenceu(item.fim, agora) : quandoVence(item.fim, agora)}</Chip>
        </span>
      </div>
      <div className={`col-start-2 row-start-2 justify-self-end font-semibold tabular-nums sm:justify-self-auto sm:text-right ${solta}`}>{reaisResumo(item.valor_renovacao)}</div>
      <div className={`col-start-2 row-start-3 flex flex-col items-end gap-0.5 sm:items-start ${solta}`}>
        {item.avisou_pagamento ? <Chip tom="ok">Avisou o Pix</Chip> : <Chip tom="neutro">Não avisou pagamento</Chip>}
        {emCarencia && <span className="text-xs text-muted-foreground">Acesso até {dataCurta(acessoAte(item.fim))}</span>}
      </div>
      <div className={`col-span-2 row-start-4 mt-1 sm:mt-0 ${solta} ${item.avisou_pagamento ? '' : 'hidden sm:block'}`}>
        {item.avisou_pagamento && (
          <Button type="button" size="sm" className="h-8 w-full px-2.5 text-xs sm:h-7 sm:w-auto" onClick={abrirPagamentos}>
            Abrir pagamento
          </Button>
        )}
      </div>
    </div>
  );
}

function GrupoDeVencimentos({ titulo, tom, detalhe, itens, agora, testId }: {
  titulo: string;
  tom: keyof typeof CHIP;
  detalhe: string;
  itens: VencimentoComFaixa[];
  agora: Date;
  testId: string;
}) {
  if (itens.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5" data-testid={testId}>
      <h4 className="flex flex-wrap items-center gap-2 text-[13px] font-semibold">
        <Chip tom={tom}>{titulo}</Chip>
        <small className="text-xs font-medium text-muted-foreground">{detalhe}</small>
      </h4>
      {itens.map((item) => <LinhaDeVencimento key={item.assinatura_id} item={item} agora={agora} />)}
    </div>
  );
}

function AbaVencimentos({ agora }: { agora: Date }) {
  const { data, isLoading, error } = useVencimentosDoPlano();
  const grupos = useMemo(() => agruparVencimentos(data ?? [], agora), [data, agora]);

  if (isLoading) return <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-primary" aria-label="Carregando vencimentos" /></div>;
  if (error) return <p className="text-xs text-destructive">Não foi possível carregar os vencimentos.</p>;

  const total = grupos.carencia.length + grupos.seteDias.length + grupos.trintaDias.length;
  const resumo = resumirVencimentos(grupos);
  const detalheDoGrupo = (itens: VencimentoComFaixa[]) => `${plural(itens.length, 'profissional', 'profissionais')} · ${reaisResumo(itens.reduce((s, i) => s + i.valor_renovacao, 0))}`;

  return (
    <div className="flex flex-col gap-4">
      {total === 0 && <p className="text-xs text-muted-foreground" data-testid="sem-vencimentos">Ninguém com plano pago por Pix vence nos próximos 30 dias nem está na carência.</p>}
      <GrupoDeVencimentos titulo="Na carência" tom="perigo" detalhe="vencido, mas o acesso ainda funciona por 3 dias" itens={grupos.carencia} agora={agora} testId="grupo-carencia" />
      <GrupoDeVencimentos titulo="Vencem em até 7 dias" tom="aviso" detalhe={detalheDoGrupo(grupos.seteDias)} itens={grupos.seteDias} agora={agora} testId="grupo-sete-dias" />
      <GrupoDeVencimentos titulo="Em 8 a 30 dias" tom="neutro" detalhe={detalheDoGrupo(grupos.trintaDias)} itens={grupos.trintaDias} agora={agora} testId="grupo-trinta-dias" />
      <p className="text-xs text-muted-foreground">
        Quem tem plano de cortesia ou de fundador não entra aqui, porque não tem data de fim.
        {resumo.ateTrintaDias.quantidade > 0 && ' O valor de cada pessoa é o da renovação, no mesmo plano e período.'}
      </p>
    </div>
  );
}

function CelulaDoComprovante({ pagamento }: { pagamento: PagamentoRecebido }) {
  const { toast } = useToast();
  if (!pagamento.comprovante_path) return <span className="text-muted-foreground">sem comprovante</span>;
  const caminho = pagamento.comprovante_path;
  const abrir = async () => {
    const url = await abrirComprovante(caminho);
    if (!url) toast({ title: 'Não consegui abrir o comprovante', description: 'Tente de novo em instantes.', variant: 'destructive' });
  };
  return (
    <button type="button" onClick={() => { void abrir(); }} className="text-[12.5px] font-semibold text-primary hover:underline">
      Ver comprovante
    </button>
  );
}

function LinhaDePagamentoRecebido({ pagamento }: { pagamento: PagamentoRecebido }) {
  const decidido = new Date(pagamento.decidido_em);
  const recusado = pagamento.status === 'recusado';
  return (
    <tr className="align-top border-b border-border/60" data-testid="linha-pagamento-recebido">
      <td className="px-2.5 py-2 tabular-nums whitespace-nowrap">{dataCurta(decidido)} · {horaCurta(decidido)}</td>
      <td className="px-2.5 py-2">
        {pagamento.nome}
        {pagamento.renovacao && !recusado && <small className="block text-[11.5px] text-muted-foreground">renovação</small>}
        {recusado && <small className="block text-[11.5px] text-destructive">recusado{pagamento.motivo_recusa ? `: ${pagamento.motivo_recusa}` : ''}</small>}
      </td>
      <td className="px-2.5 py-2">{pagamento.plano_nome} · {periodoCurto(pagamento.periodo)}</td>
      <td className={`px-2.5 py-2 text-right tabular-nums ${recusado ? 'text-muted-foreground line-through' : ''}`}>{reaisResumo(pagamento.valor)}</td>
      <td className="px-2.5 py-2 tabular-nums whitespace-nowrap">{pagamento.valido_ate && !recusado ? dataCompleta(new Date(pagamento.valido_ate)) : '—'}</td>
      <td className="px-2.5 py-2"><CelulaDoComprovante pagamento={pagamento} /></td>
    </tr>
  );
}

function cabecalhoDoMes(mes: MesDePagamentos, filtro: FiltroDePagamentos): { quantidade: number; total: string | null } {
  return {
    quantidade: mes.pagamentos.length,
    total: filtro === 'recusados' ? null : reaisResumo(mes.totalConfirmado),
  };
}

function AbaPagamentos() {
  const { data, isLoading, error } = usePagamentosRecebidos();
  const [filtro, setFiltro] = useState<FiltroDePagamentos>('confirmados');
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  const contagem = useMemo(() => contarPagamentos(data ?? []), [data]);
  const meses = useMemo(() => agruparPagamentosPorMes(filtrarPagamentos(data ?? [], filtro)), [data, filtro]);

  if (isLoading) return <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-primary" aria-label="Carregando pagamentos" /></div>;
  if (error) return <p className="text-xs text-destructive">Não foi possível carregar os pagamentos recebidos.</p>;

  const filtros: Array<[FiltroDePagamentos, string]> = [
    ['confirmados', `Confirmados (${contagem.confirmados})`],
    ['recusados', `Recusados (${contagem.recusados})`],
    ['todos', `Todos (${contagem.todos})`],
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtro de situação">
        {filtros.map(([chave, rotulo]) => (
          <button
            key={chave}
            type="button"
            aria-pressed={filtro === chave}
            onClick={() => setFiltro(chave)}
            className={`rounded-full border px-2.5 py-1 text-[11.5px] ${filtro === chave ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:bg-muted'}`}
          >
            {rotulo}
          </button>
        ))}
      </div>

      {meses.length === 0 && <p className="text-xs text-muted-foreground" data-testid="sem-pagamentos">Nenhum pagamento nesta lista ainda.</p>}

      {meses.length > 0 && (
        <div className="overflow-x-auto">
          <table className="table w-full min-w-[720px] border-collapse text-[13.5px]">
            <thead>
              <tr className="border-b border-border text-left text-[11.5px] font-semibold text-muted-foreground">
                <th className="px-2.5 py-1.5">Confirmado em</th>
                <th className="px-2.5 py-1.5">Profissional</th>
                <th className="px-2.5 py-1.5">Plano</th>
                <th className="px-2.5 py-1.5 text-right">Valor</th>
                <th className="px-2.5 py-1.5">Cobre até</th>
                <th className="px-2.5 py-1.5">Comprovante</th>
              </tr>
            </thead>
            <tbody>
              {meses.map((mes, indice) => {
                const recolhido = indice >= MESES_ABERTOS && !abertos[mes.mes];
                const { quantidade, total } = cabecalhoDoMes(mes, filtro);
                return (
                  <MesNaTabela
                    key={mes.mes}
                    mes={mes}
                    quantidade={quantidade}
                    total={total}
                    recolhido={recolhido}
                    podeRecolher={indice >= MESES_ABERTOS}
                    aoAlternar={() => setAbertos((atual) => ({ ...atual, [mes.mes]: !atual[mes.mes] }))}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        “Cobre até” é a data de vencimento que ficou valendo depois da confirmação. Em “Recusados” aparece o motivo que você escreveu.
      </p>
    </div>
  );
}

function MesNaTabela({ mes, quantidade, total, recolhido, podeRecolher, aoAlternar }: {
  mes: MesDePagamentos;
  quantidade: number;
  total: string | null;
  recolhido: boolean;
  podeRecolher: boolean;
  aoAlternar: () => void;
}) {
  return (
    <>
      <tr className="bg-muted/60 text-[13px] font-bold" data-testid={`mes-${mes.mes}`}>
        <td colSpan={3} className="px-2.5 py-2">
          {mes.titulo} · {plural(quantidade, 'pagamento', 'pagamentos')}
          {podeRecolher && (
            <button type="button" onClick={aoAlternar} aria-expanded={!recolhido} className="ml-3 text-[12.5px] font-semibold text-primary hover:underline">
              {recolhido ? `Ver ${mes.titulo.split(' ')[0].toLowerCase()}` : 'Recolher'}
            </button>
          )}
        </td>
        <td colSpan={3} className="px-2.5 py-2 text-right tabular-nums">{total}</td>
      </tr>
      {!recolhido && mes.pagamentos.map((p) => <LinhaDePagamentoRecebido key={p.id} pagamento={p} />)}
    </>
  );
}

export default function ReceitasVencimentosCard({ aoAbrirPagamentos }: { aoAbrirPagamentos?: () => void } = {}) {
  const [aba, setAba] = useState<Aba>('vencimentos');
  const agora = useMemo(() => new Date(), []);
  const vencimentos = useVencimentosDoPlano();
  const pagamentos = usePagamentosRecebidos();

  const grupos = useMemo(() => agruparVencimentos(vencimentos.data ?? [], agora), [vencimentos.data, agora]);
  const resumoDeVencimentos = resumirVencimentos(grupos);
  const mes = useMemo(() => resumirMes(pagamentos.data ?? [], agora), [pagamentos.data, agora]);
  const barras = useMemo(() => serieRecebidoPorMes(pagamentos.data ?? [], agora), [pagamentos.data, agora]);

  const abas: Array<[Aba, string]> = [['vencimentos', 'Vencimentos'], ['pagamentos', 'Pagamentos recebidos']];

  return (
    <AbrirPagamentosContext.Provider value={aoAbrirPagamentos ?? null}>
      <Card data-testid="receitas-vencimentos">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-sm"><Wallet className="h-4 w-4 text-primary" /> Receitas e vencimentos</CardTitle>
            <div role="tablist" aria-label="Abas da seção" className="inline-flex gap-0.5 rounded-lg border border-border bg-muted/40 p-0.5">
              {abas.map(([chave, rotulo]) => (
                <button
                  key={chave}
                  type="button"
                  role="tab"
                  aria-selected={aba === chave}
                  onClick={() => setAba(chave)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${aba === chave ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  {rotulo}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <Numero
              testId="numero-recebido"
              destaque
              rotulo={`Recebido em ${mes.nome}`}
              valor={reaisResumo(mes.total)}
              detalhe={`${plural(mes.quantidade, 'pagamento', 'pagamentos')} · ${mes.nomeDoMesAnterior}: ${reaisResumo(mes.totalDoMesAnterior)}`}
            />
            <Numero
              testId="numero-sete-dias"
              tom="aviso"
              rotulo="Vencem em 7 dias"
              valor={String(resumoDeVencimentos.seteDias.quantidade)}
              detalhe={`${reaisResumo(resumoDeVencimentos.seteDias.valor)} se renovarem`}
            />
            <Numero
              testId="numero-trinta-dias"
              rotulo="A vencer em 30 dias"
              valor={String(resumoDeVencimentos.ateTrintaDias.quantidade)}
              detalhe={`${reaisResumo(resumoDeVencimentos.ateTrintaDias.valor)} se todos renovarem`}
            />
            <Numero
              testId="numero-carencia"
              tom="perigo"
              rotulo="Na carência"
              valor={String(resumoDeVencimentos.carencia.quantidade)}
              detalhe="vencido, ainda com acesso"
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <GraficoDeBarras barras={barras} />
            <div className="flex flex-col gap-2">
              <b className="text-[13px]">Como ler estes números</b>
              <p className="text-[12.5px] text-muted-foreground">
                <b className="text-foreground">Recebido</b> é o Pix que você confirmou, no mês em que confirmou. O plano anual entra inteiro nesse mês.
              </p>
              <p className="text-[12.5px] text-muted-foreground">
                <b className="text-foreground">MRR</b>, nos indicadores da Visão geral, é uma estimativa por mês. Continua lá, sem mudar.
              </p>
            </div>
          </div>

          <div role="tabpanel">
            {aba === 'vencimentos' ? <AbaVencimentos agora={agora} /> : <AbaPagamentos />}
          </div>
        </CardContent>
      </Card>
    </AbrirPagamentosContext.Provider>
  );
}
