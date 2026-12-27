import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Download, FileText, Loader2, Table2 } from 'lucide-react';
import AppLayout from '@/components/AppLayout';
import AnotarNotaDialog from '@/components/notas/AnotarNotaDialog';
import BaixarPlanilhaDialog from '@/components/notas/BaixarPlanilhaDialog';
import ComoFunciona from '@/components/notas/ComoFunciona';
import FaleComAContabilidade from '@/components/notas/FaleComAContabilidade';
import LinhaDaCobranca from '@/components/notas/LinhaDaCobranca';
import NaoPrecisaDialog from '@/components/notas/NaoPrecisaDialog';
import TotalDoMes from '@/components/notas/TotalDoMes';
import { TOM_DA_SITUACAO } from '@/components/notas/tons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useClinicaContext } from '@/hooks/useClinicaContext';
import { useEhDonoFiscal } from '@/hooks/useEhDonoFiscal';
import { useDesfazerNota, useNotasDoMes } from '@/hooks/useNotasFiscais';
import { mensagemDeErro, reais } from '@/lib/clinica/agendaClinica';
import { hojeLocalISO } from '@/lib/dataLocal';
import { lerMesDaUrl, mesParaUrl, nomeDoMes, primeiroDiaDoMes, rotuloDoMes, somarMeses } from '@/lib/notasFiscais/meses';
import {
  ABAS_DAS_NOTAS, agruparPorSituacao, contarPorAba, detalheDoGrupo, filtrarPorProfissional, itensDaAba, profissionaisDoMes,
  resumirNotas, rodapeDasCobrancasAReceber, type AbaDasNotas,
} from '@/lib/notasFiscais/regras';
import type { CobrancaDoMes } from '@/lib/notasFiscais/tipos';
import { cn } from '@/lib/utils';

const SEM_COBRANCAS: CobrancaDoMes[] = [];
const CHAVE_DO_COMO_FUNCIONA = 'notas-fiscais:como-funciona-visto';
const PRIMEIRO_MES = '2000-01-01';

function jaViuComoFunciona(): boolean {
  try {
    return window.localStorage.getItem(CHAVE_DO_COMO_FUNCIONA) === '1';
  } catch {
    // Armazenamento bloqueado (aba privada): o aviso abre de novo na próxima vez, sem problema.
    return false;
  }
}

function guardarQueViuComoFunciona(): void {
  try {
    window.localStorage.setItem(CHAVE_DO_COMO_FUNCIONA, '1');
  } catch {
    // Armazenamento bloqueado: só não lembra que a pessoa já leu.
  }
}

/** Controle das notas fiscais do mês: o que foi cobrado, o que já tem nota e a planilha para a contabilidade. */
export default function NotasFiscais() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [params, setParams] = useSearchParams();
  const { loading: carregandoContexto } = useClinicaContext();
  const donoFiscal = useEhDonoFiscal();
  const hoje = hojeLocalISO();
  const mesAtual = primeiroDiaDoMes(hoje);
  const mes = lerMesDaUrl(params.get('mes'), hoje);

  const { data, isLoading, error, refetch } = useNotasDoMes(mes);
  const desfazer = useDesfazerNota();

  const [escolhaDoProfissional, setEscolhaDoProfissional] = useState<string | null>(null);
  const [aba, setAba] = useState<AbaDasNotas>('todas');
  const [anotando, setAnotando] = useState<CobrancaDoMes | null>(null);
  const [semNota, setSemNota] = useState<CobrancaDoMes | null>(null);
  const [planilhaAberta, setPlanilhaAberta] = useState(false);
  const [duvidaAberta, setDuvidaAberta] = useState(false);
  const [escolhaDoComoFunciona, setEscolhaDoComoFunciona] = useState<boolean | null>(null);
  const [viuComoFunciona, setViuComoFunciona] = useState(jaViuComoFunciona);
  const [desfazendoId, setDesfazendoId] = useState<string | null>(null);

  const doMes = data?.itens ?? SEM_COBRANCAS;
  const clinicaToda = data?.clinica_toda ?? false;
  const profissionais = useMemo(() => profissionaisDoMes(doMes), [doMes]);
  const profissional = profissionais.find((p) => p.id === escolhaDoProfissional) ?? null;
  const doRecorte = useMemo(() => filtrarPorProfissional(doMes, profissional?.id ?? null), [doMes, profissional]);
  const resumo = useMemo(() => resumirNotas(doRecorte), [doRecorte]);
  const contagens = useMemo(() => contarPorAba(doRecorte), [doRecorte]);
  const grupos = useMemo(() => agruparPorSituacao(itensDaAba(doRecorte, aba)), [doRecorte, aba]);

  const semCobrancasNoMes = !!data && doMes.length === 0;
  const comoFuncionaAberto = escolhaDoComoFunciona ?? (semCobrancasNoMes && !viuComoFunciona);
  const mostrarProfissional = clinicaToda;

  const irParaMes = (novo: string) => {
    setParams(novo === mesAtual ? {} : { mes: mesParaUrl(novo) }, { replace: true });
  };

  const entendi = () => {
    guardarQueViuComoFunciona();
    setViuComoFunciona(true);
    setEscolhaDoComoFunciona(false);
  };

  const desfazerSemNota = async (c: CobrancaDoMes) => {
    setDesfazendoId(c.venda_id);
    try {
      await desfazer.mutateAsync(c.venda_id);
      toast({ title: 'Voltou para “Falta nota”' });
    } catch (err) {
      toast({ title: 'Não foi possível desfazer', description: mensagemDeErro(err), variant: 'destructive' });
    } finally {
      setDesfazendoId(null);
    }
  };

  if (carregandoContexto) {
    return (
      <AppLayout>
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Carregando" /></div>
      </AppLayout>
    );
  }

  if (!donoFiscal) {
    return (
      <AppLayout>
        <div className="mx-auto max-w-3xl space-y-4 px-4 py-4">
          <PageHeader icon={<FileText className="h-5 w-5" />} title="Notas fiscais do mês" back />
          <div role="status" className="space-y-3 rounded-xl border bg-card p-4">
            <p className="text-sm font-semibold">Esta página é do administrador da clínica.</p>
            <p className="text-sm text-muted-foreground">As notas fiscais são controladas por quem administra a clínica, ou por quem atende sozinho.</p>
            <Button type="button" variant="outline" className="h-11" onClick={() => navigate('/hoje')}>Voltar para Hoje</Button>
          </div>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-4">
        <PageHeader icon={<FileText className="h-5 w-5" />} title="Notas fiscais do mês" back />

        <div className="flex items-center justify-between gap-2">
          <Button type="button" variant="outline" size="icon" className="h-11 w-11" aria-label="Mês anterior"
            disabled={somarMeses(mes, -1) < PRIMEIRO_MES} onClick={() => irParaMes(somarMeses(mes, -1))}>
            <ChevronLeft className="h-5 w-5" />
          </Button>
          <p className="text-[15px] font-semibold" aria-live="polite">{rotuloDoMes(mes)}</p>
          <Button type="button" variant="outline" size="icon" className="h-11 w-11" aria-label="Próximo mês"
            disabled={mes >= mesAtual} onClick={() => irParaMes(somarMeses(mes, 1))}>
            <ChevronRight className="h-5 w-5" />
          </Button>
        </div>

        {clinicaToda && profissionais.length > 0 && (
          <div className="space-y-1">
            <Label htmlFor="notas-profissional" className="text-xs font-medium text-muted-foreground">Profissional</Label>
            <Select value={profissional?.id ?? 'todos'} onValueChange={(v) => setEscolhaDoProfissional(v === 'todos' ? null : v)}>
              <SelectTrigger id="notas-profissional" className="h-11 rounded-xl text-sm font-medium"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os profissionais</SelectItem>
                {profissionais.map((p) => <SelectItem key={p.id} value={p.id}>{p.nome}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}

        <ComoFunciona
          aberto={comoFuncionaAberto}
          onAlternar={() => setEscolhaDoComoFunciona(!comoFuncionaAberto)}
          onEntendi={entendi}
          onNaoSei={() => setDuvidaAberta(true)}
        />

        {isLoading && <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Carregando as cobranças" /></div>}

        {error && !isLoading && (
          <div role="alert" className="space-y-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4">
            <p className="text-sm font-semibold">Não foi possível abrir as notas deste mês.</p>
            <p className="text-sm text-muted-foreground">{mensagemDeErro(error)}</p>
            <Button type="button" variant="outline" className="h-11" onClick={() => refetch()}>Tentar de novo</Button>
          </div>
        )}

        {semCobrancasNoMes && (
          <>
            <section aria-label="Nenhuma cobrança" className="flex flex-col items-center gap-3 rounded-xl border bg-card p-5 text-center">
              <span aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><FileText className="h-7 w-7" /></span>
              <h2 className="text-[17px] font-bold">Nenhuma cobrança paga em {nomeDoMes(mes)}</h2>
              <p className="text-sm text-muted-foreground">Quando você registrar uma cobrança, ela aparece aqui para você acompanhar a nota.</p>
              <ol className="w-full list-decimal space-y-1.5 pl-6 text-left text-sm leading-snug">
                <li>Marque a sessão como <b>Atendida</b> na Agenda.</li>
                <li>Responda <b>Como foi a cobrança?</b></li>
                <li>Volte aqui e anote o número da nota.</li>
              </ol>
              <Button type="button" className="h-11 w-full" onClick={() => navigate('/agenda')}>Ir para a Agenda</Button>
              <Button type="button" variant="outline" className="h-11 w-full" onClick={() => navigate('/minhas-vendas')}>Registrar uma venda</Button>
            </section>
            <FaleComAContabilidade comoCartao />
            {data && data.a_receber.qtd > 0 && (
              <p className="text-xs leading-relaxed text-muted-foreground">{rodapeDasCobrancasAReceber(data.a_receber.qtd)}</p>
            )}
          </>
        )}

        {data && doMes.length > 0 && (
          <>
            {doRecorte.length === 0 ? (
              <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">Este profissional não tem cobranças pagas neste mês.</p>
            ) : (
              <>
                <TotalDoMes mes={mes} resumo={resumo} />

                <div role="tablist" aria-label="Filtrar cobranças" className="grid grid-cols-4 gap-1.5">
                  {ABAS_DAS_NOTAS.map((a) => {
                    const ligada = a.id === aba;
                    return (
                      <button
                        key={a.id} type="button" role="tab" aria-selected={ligada} onClick={() => setAba(a.id)}
                        className={cn(
                          'flex h-14 flex-col items-center justify-center gap-0.5 rounded-xl border text-center transition-colors',
                          ligada ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted/60',
                        )}
                      >
                        <span className="text-base font-bold leading-none tabular-nums">{contagens[a.id]}</span>
                        <span className="text-xs font-medium leading-none">{a.rotulo}</span>
                      </button>
                    );
                  })}
                </div>

                {grupos.length === 0 && (
                  <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">
                    {aba === 'falta' ? 'Nenhuma nota faltando neste mês.' : 'Nenhuma cobrança nesta aba.'}
                  </p>
                )}

                {grupos.map((g) => (
                  <section key={g.situacao} aria-label={g.rotulo} className="space-y-2.5">
                    <h2 className="flex flex-wrap items-center gap-2 text-[13px] font-bold">
                      <i aria-hidden="true" className={cn('h-2.5 w-2.5 rounded-[3px]', TOM_DA_SITUACAO[g.situacao].ponto)} />
                      {g.rotulo}
                      <span className="font-medium text-muted-foreground">· {detalheDoGrupo(g)}</span>
                    </h2>
                    <ul className="space-y-2.5">
                      {g.itens.map((c) => (
                        <LinhaDaCobranca
                          key={c.venda_id} cobranca={c} mostrarProfissional={mostrarProfissional} desfazendo={desfazendoId === c.venda_id}
                          onAnotar={setAnotando} onSemNota={setSemNota} onDesfazer={desfazerSemNota}
                        />
                      ))}
                    </ul>
                  </section>
                ))}
              </>
            )}

            <section aria-label="Planilha para a contabilidade" className="space-y-2.5 rounded-xl border border-primary/20 bg-primary/5 p-4">
              <h2 className="flex items-center gap-2.5 text-[15px] font-bold text-primary"><Table2 className="h-5 w-5" aria-hidden="true" />Planilha para a contabilidade</h2>
              <p className="text-sm leading-snug">Reúne as cobranças pagas de {nomeDoMes(mes)} com a situação de cada nota.</p>
              <Button type="button" className="h-12 w-full gap-2" onClick={() => setPlanilhaAberta(true)}>
                <Download aria-hidden="true" />Baixar planilha de {nomeDoMes(mes)}
              </Button>
            </section>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {rodapeDasCobrancasAReceber(profissional ? 0 : data.a_receber.qtd)}
              {profissional && data.a_receber.qtd > 0 ? ` Há ${reais(data.a_receber.valor)} em “A receber” na clínica toda.` : ''}
            </p>
          </>
        )}
      </div>

      <AnotarNotaDialog cobranca={anotando} mostrarProfissional={mostrarProfissional} onClose={() => setAnotando(null)} />
      <NaoPrecisaDialog cobranca={semNota} mostrarProfissional={mostrarProfissional} onClose={() => setSemNota(null)} />
      <BaixarPlanilhaDialog
        aberto={planilhaAberta} onClose={() => setPlanilhaAberta(false)} mes={mes} itens={doRecorte} profissional={profissional} clinicaToda={clinicaToda}
      />
      <Dialog open={duvidaAberta} onOpenChange={setDuvidaAberta}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Antes de emitir: fale com a contabilidade</DialogTitle>
            <DialogDescription className="sr-only">Mensagem pronta para você copiar e mandar à sua contabilidade.</DialogDescription>
          </DialogHeader>
          <FaleComAContabilidade comoCartao={false} />
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
