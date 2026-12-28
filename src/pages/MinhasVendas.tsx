import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { addMonths, format, isSameMonth, subMonths } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { ChevronLeft, ChevronRight, Loader2, Plus, Search, ShoppingCart, TrendingDown, TrendingUp } from 'lucide-react';
import AppLayout from '@/components/AppLayout';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import BotaoEnviarCobranca from '@/components/clinica/BotaoEnviarCobranca';
import LinhaDaSessaoEmMinhasVendas from '@/components/clinica/LinhaDaSessaoEmMinhasVendas';
import EtiquetaDaNotaDaVenda from '@/components/notas/EtiquetaDaNotaDaVenda';
import { useEhDonoFiscal } from '@/hooks/useEhDonoFiscal';
import { useAnotacoesDasVendas } from '@/hooks/useNotasFiscais';
import { CHAVE_DAS_MINHAS_VENDAS, useSessoesDasMinhasVendas } from '@/hooks/useSessoesDasMinhasVendas';
import { precisaDeNota, situacaoDaVenda } from '@/lib/notasFiscais/regras';
import VendaRapidaDialog, { type AlvoDaVenda } from '@/components/clinica/VendaRapidaDialog';
import { FORMAS_PAGAMENTO, mensagemDeErro, reais } from '@/lib/clinica/agendaClinica';
import { resumoDeOndeVeio } from '@/lib/clinica/caixaDoDia';
import {
  contaComoVenda, intervaloDoMes, resumirVendas, variacao, type VendaDoMes,
} from '@/lib/vendas/resumoDoMes';
import { ehSessao, juntarVendasESessoes } from '@/lib/vendas/sessoesNasVendas';
import { cn } from '@/lib/utils';

const ROTULO_STATUS: Record<string, string> = {
  confirmado: 'Pago', pendente: 'A receber', cancelado: 'Cancelada', recusado: 'Recusada',
};

function rotuloForma(id: string): string {
  return FORMAS_PAGAMENTO.find((f) => f.id === id)?.rotulo ?? id;
}

interface ClienteOpcao { id: string; nome: string; sobrenome: string | null }

/** Cada profissional acompanha o que vendeu no mês e registra uma venda nova. */
export default function MinhasVendas() {
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [mes, setMes] = useState(() => new Date());
  const [escolhendoCliente, setEscolhendoCliente] = useState(false);
  const [busca, setBusca] = useState('');
  const [alvo, setAlvo] = useState<AlvoDaVenda | null>(null);

  const { inicio, fim } = intervaloDoMes(mes);
  const inicioAnterior = subMonths(inicio, 1);
  const ehMesAtual = isSameMonth(mes, new Date());

  const { data: vendas = [], isLoading: carregandoVendas } = useQuery({
    queryKey: [CHAVE_DAS_MINHAS_VENDAS, user?.id, inicio.toISOString()],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('vendas')
        .select('id, numero, servico, cliente_nome, valor_total, forma_pagamento, status, data_venda, clinica_id, registrado_por')
        .eq('terapeuta_id', user!.id)
        .gte('data_venda', inicioAnterior.toISOString())
        .lt('data_venda', fim.toISOString())
        .order('data_venda', { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as VendaDoMes[];
    },
  });

  const sessoesCobradas = useSessoesDasMinhasVendas(inicioAnterior, fim);
  const { data: sessoes = [] } = sessoesCobradas;
  const isLoading = carregandoVendas || sessoesCobradas.isLoading;

  const { data: clientes = [] } = useQuery({
    queryKey: ['minhas-vendas-clientes', user?.id],
    enabled: !!user && escolhendoCliente,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pacientes')
        .select('id, nome, sobrenome')
        .eq('terapeuta_id', user!.id)
        .order('nome')
        .limit(1000);
      if (error) throw error;
      return (data ?? []) as ClienteOpcao[];
    },
  });

  // A sessão avulsa já paga entra como uma venda paga: o mês, o ticket médio, o "por serviço" e a comparação contam as duas.
  const linhas = useMemo(() => juntarVendasESessoes(vendas, sessoes), [vendas, sessoes]);
  const doMes = useMemo(() => linhas.filter((v) => new Date(v.data_venda) >= inicio), [linhas, inicio]);
  const resumo = useMemo(() => resumirVendas(doMes), [doMes]);
  const ondeVeio = resumoDeOndeVeio(
    doMes.filter((l) => !ehSessao(l) && contaComoVenda(l.status)).length,
    doMes.filter(ehSessao).length,
  );
  const donoFiscal = useEhDonoFiscal();
  const { data: notas } = useAnotacoesDasVendas(useMemo(() => doMes.filter(precisaDeNota).map((v) => v.id), [doMes]));

  // No mês corrente, compara com o mês anterior até o mesmo dia; nos meses fechados, mês inteiro contra mês inteiro.
  const resumoAnterior = useMemo(() => {
    const limite = ehMesAtual ? subMonths(new Date(), 1) : inicio;
    return resumirVendas(linhas.filter((v) => {
      const d = new Date(v.data_venda);
      return d < inicio && d <= limite;
    }));
  }, [linhas, inicio, ehMesAtual]);

  const totalMes = resumo.recebido + resumo.aReceber;
  const totalAnterior = resumoAnterior.recebido + resumoAnterior.aReceber;
  const delta = variacao(totalMes, totalAnterior);

  const nomeProfissional = `${profile?.nome ?? ''} ${profile?.sobrenome ?? ''}`.trim() || 'Você';

  const filtrados = useMemo(() => {
    const t = busca.trim().toLowerCase();
    const lista = t
      ? clientes.filter((c) => `${c.nome} ${c.sobrenome ?? ''}`.toLowerCase().includes(t))
      : clientes;
    return lista.slice(0, 30);
  }, [clientes, busca]);

  const venderPara = (pacienteId: string | null, clienteNome: string) => {
    setEscolhendoCliente(false);
    setBusca('');
    setAlvo({
      terapeutaId: user!.id,
      profissionalNome: nomeProfissional,
      pacienteId,
      clienteNome,
      agendamentoId: null,
      servicoSugerido: '',
    });
  };

  const confirmarPagamento = async (v: VendaDoMes) => {
    const { error } = await supabase.from('vendas').update({ status: 'confirmado' }).eq('id', v.id);
    if (error) {
      toast({ title: 'Não foi possível confirmar', description: mensagemDeErro(error), variant: 'destructive' });
      return;
    }
    toast({ title: 'Pagamento confirmado ✅' });
    qc.invalidateQueries({ queryKey: [CHAVE_DAS_MINHAS_VENDAS] });
  };

  return (
    <AppLayout>
      <div className="max-w-3xl mx-auto px-4 py-4 space-y-4">
        <PageHeader icon={<ShoppingCart className="h-5 w-5" />} title="Minhas vendas" back />

        <div className="flex items-center justify-between gap-2">
          <Button variant="outline" size="icon" aria-label="Mês anterior" onClick={() => setMes((m) => subMonths(m, 1))}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <p className="text-sm font-semibold capitalize">{format(inicio, 'MMMM yyyy', { locale: ptBR })}</p>
          <Button variant="outline" size="icon" aria-label="Próximo mês" disabled={ehMesAtual} onClick={() => setMes((m) => addMonths(m, 1))}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        <Button className="w-full gap-2" onClick={() => setEscolhendoCliente(true)}>
          <Plus className="h-4 w-4" />Nova venda
        </Button>

        {isLoading ? (
          <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : (
          <>
            {sessoesCobradas.isError && (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
                <p className="min-w-0 flex-1">Não consegui carregar as sessões cobradas deste mês. Os valores abaixo podem estar menores do que o real.</p>
                <Button size="sm" variant="outline" className="h-7 shrink-0 px-2 text-[11px]" disabled={sessoesCobradas.isFetching} onClick={() => sessoesCobradas.refetch()}>
                  Tentar de novo
                </Button>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" aria-label="Resumo do mês">
              <Kpi rotulo="Vendido no mês" valor={reais(totalMes)} destaque />
              <Kpi rotulo="Recebido" valor={reais(resumo.recebido)} />
              <Kpi rotulo="A receber" valor={reais(resumo.aReceber)} />
              <Kpi rotulo="Vendas · ticket médio" valor={`${resumo.quantidade} · ${reais(resumo.ticketMedio)}`} nota={ondeVeio} />
            </div>

            <p className="text-xs text-muted-foreground flex items-center gap-1.5">
              {delta === null ? (
                <>Sem vendas no mês anterior para comparar.</>
              ) : (
                <>
                  {delta >= 0
                    ? <TrendingUp className="h-3.5 w-3.5 text-emerald-600" />
                    : <TrendingDown className="h-3.5 w-3.5 text-destructive" />}
                  <span className={cn('font-semibold', delta >= 0 ? 'text-emerald-700' : 'text-destructive')}>
                    {delta >= 0 ? '+' : ''}{delta}%
                  </span>
                  {ehMesAtual ? 'em relação ao mês passado até o mesmo dia' : 'em relação ao mês anterior'}{' '}
                  ({reais(totalAnterior)})
                </>
              )}
            </p>

            {resumo.porServico.length > 0 && (
              <section className="rounded-xl border p-3 space-y-2">
                <h2 className="text-sm font-semibold">Por serviço</h2>
                {resumo.porServico.slice(0, 6).map((s) => (
                  <div key={s.servico} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="truncate">{s.servico} <span className="text-muted-foreground">· {s.quantidade}</span></span>
                      <span className="font-semibold">{reais(s.total)}</span>
                    </div>
                    <div className="h-1.5 rounded bg-muted overflow-hidden">
                      <div className="h-full bg-primary" style={{ width: `${totalMes ? Math.max(4, (s.total / totalMes) * 100) : 0}%` }} />
                    </div>
                  </div>
                ))}
              </section>
            )}

            <section className="space-y-2" aria-label="Vendas do mês">
              <h2 className="text-sm font-semibold">Vendas do mês</h2>
              {doMes.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground border rounded-xl border-dashed text-sm">
                  Nenhuma venda ou sessão cobrada neste mês. Toque em “Nova venda” para registrar.
                </div>
              ) : doMes.map((v) => {
                if (ehSessao(v)) {
                  return (
                    <LinhaDaSessaoEmMinhasVendas
                      key={`sessao-${v.id}`}
                      linha={v}
                      mostrarNota={donoFiscal && !!notas && precisaDeNota(v)}
                      nota={notas?.get(v.id)}
                    />
                  );
                }
                const daClinica = !!v.clinica_id;
                const pelaRecepcao = daClinica && !!v.registrado_por && v.registrado_por !== user?.id;
                return (
                  <div key={`venda-${v.id}`} className={cn('flex items-start gap-3 p-3 rounded-lg border', !contaComoVenda(v.status) && 'opacity-60')}>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold truncate">{v.servico}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {[v.cliente_nome, rotuloForma(v.forma_pagamento), format(new Date(v.data_venda), 'dd/MM', { locale: ptBR }), v.numero ? `nº ${v.numero}` : null]
                          .filter(Boolean).join(' · ')}
                      </p>
                      {pelaRecepcao && <p className="text-[10px] text-muted-foreground">Registrada pela recepção</p>}
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <p className="text-sm font-bold">{reais(Number(v.valor_total) || 0)}</p>
                      <Badge variant="outline" className={cn(
                        'text-[9px]',
                        v.status === 'confirmado' && 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30',
                        v.status === 'pendente' && 'bg-amber-500/15 text-amber-700 border-amber-500/30',
                      )}>
                        {ROTULO_STATUS[v.status] ?? v.status}
                      </Badge>
                      {v.status === 'pendente' && <BotaoEnviarCobranca vendaId={v.id} />}
                      {donoFiscal && notas && precisaDeNota(v) && <EtiquetaDaNotaDaVenda dataVenda={v.data_venda} situacao={situacaoDaVenda(notas.get(v.id))} />}
                      {v.status === 'pendente' && !daClinica && (
                        <Button variant="ghost" size="sm" className="h-6 px-2 text-[11px]" onClick={() => confirmarPagamento(v)}>
                          Confirmar pagamento
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
              {doMes.some((v) => v.clinica_id && v.status === 'pendente') && (
                <p className="text-[11px] text-muted-foreground">
                  Nas vendas da clínica, a confirmação do pagamento e o cancelamento ficam com a recepção ou a administração.
                </p>
              )}
            </section>
          </>
        )}
      </div>

      <Dialog open={escolhendoCliente} onOpenChange={(o) => { setEscolhendoCliente(o); if (!o) setBusca(''); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Vender para quem?</DialogTitle>
            <DialogDescription>Escolha o cliente ou use o nome digitado.</DialogDescription>
          </DialogHeader>
          <div className="relative">
            <Search className="h-4 w-4 absolute left-2.5 top-2.5 text-muted-foreground" />
            <Input aria-label="Buscar cliente" className="pl-8" placeholder="Nome do cliente" value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus />
          </div>
          <div className="max-h-64 overflow-y-auto space-y-1">
            {filtrados.map((c) => {
              const nome = `${c.nome} ${c.sobrenome ?? ''}`.trim();
              return (
                <button key={c.id} type="button" className="w-full text-left text-sm px-2 py-1.5 rounded hover:bg-accent" onClick={() => venderPara(c.id, nome)}>
                  {nome}
                </button>
              );
            })}
            {busca.trim() && (
              <button type="button" className="w-full text-left text-sm px-2 py-1.5 rounded hover:bg-accent text-primary" onClick={() => venderPara(null, busca.trim())}>
                Vender para “{busca.trim()}” (sem cadastro)
              </button>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <VendaRapidaDialog
        alvo={alvo}
        onClose={() => setAlvo(null)}
        onSalvo={() => qc.invalidateQueries({ queryKey: [CHAVE_DAS_MINHAS_VENDAS] })}
      />
    </AppLayout>
  );
}

function Kpi({ rotulo, valor, destaque, nota }: { rotulo: string; valor: string; destaque?: boolean; nota?: string | null }) {
  return (
    <div className={cn('rounded-xl border p-3', destaque && 'bg-primary/5 border-primary/30')}>
      <p className="text-[11px] text-muted-foreground">{rotulo}</p>
      <p className="text-base font-bold mt-0.5 break-words">{valor}</p>
      {nota && <p className="text-[10px] text-muted-foreground">{nota}</p>}
    </div>
  );
}
