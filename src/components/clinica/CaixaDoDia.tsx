import { useState } from 'react';
import BotaoEnviarCobranca from '@/components/clinica/BotaoEnviarCobranca';
import LinhaDaSessaoNoCaixa from '@/components/clinica/LinhaDaSessaoNoCaixa';
import EtiquetaDaNotaDaVenda from '@/components/notas/EtiquetaDaNotaDaVenda';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, startOfDay } from 'date-fns';
import { Loader2, Wallet } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useEhDonoFiscal } from '@/hooks/useEhDonoFiscal';
import { useAnotacoesDasVendas } from '@/hooks/useNotasFiscais';
import { CHAVE_DO_CAIXA, useSessoesDoCaixa } from '@/hooks/useSessoesDoCaixa';
import { cn } from '@/lib/utils';
import { mensagemDeErro, reais } from '@/lib/clinica/agendaClinica';
import {
  idsParaAsEtiquetas, juntarNoCaixa, resumoDeOndeVeio, rotuloDaForma, totaisDoCaixa, type VendaDoCaixa,
} from '@/lib/clinica/caixaDoDia';
import { precisaDeNota, situacaoDaVenda } from '@/lib/notasFiscais/regras';

/**
 * Caixa do dia: o que entrou hoje, com as vendas da clínica e as sessões avulsas cobradas na hora numa lista só,
 * da mais nova para a mais antiga. A Recepção só recebe do banco o que ela mesma registrou hoje; o administrador
 * recebe o que a clínica toda registrou. Cancelar venda exige motivo (o banco recusa sem) e a venda nunca é apagada;
 * a sessão cobrada na hora só aparece (não tem número de venda nem botão de cancelar).
 */
export default function CaixaDoDia() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [cancelando, setCancelando] = useState<VendaDoCaixa | null>(null);
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);

  const { data: vendas = [], isLoading, error } = useQuery({
    queryKey: [CHAVE_DO_CAIXA],
    queryFn: async () => {
      const { data, error: e } = await supabase
        .from('vendas')
        .select('id, numero, cliente_nome, servico, valor_total, forma_pagamento, status, created_at, data_venda, motivo_cancelamento')
        .not('clinica_id', 'is', null)
        .gte('created_at', startOfDay(new Date()).toISOString())
        .order('created_at', { ascending: false });
      if (e) throw e;
      return (data ?? []) as unknown as VendaDoCaixa[];
    },
  });
  const sessoesDoDia = useSessoesDoCaixa();
  const sessoes = sessoesDoDia.data ?? [];

  const totais = totaisDoCaixa(vendas, sessoes);
  const linhas = juntarNoCaixa(vendas, sessoes);
  const ondeVeio = resumoDeOndeVeio(totais.qtdVendasPagas, totais.qtdSessoesPagas);
  const donoFiscal = useEhDonoFiscal();
  const { data: notas } = useAnotacoesDasVendas(idsParaAsEtiquetas(vendas, sessoes));

  const atualizar = async (v: VendaDoCaixa, campos: Record<string, unknown>, ok: string) => {
    setSalvando(true);
    try {
      const { error: e } = await supabase.from('vendas').update(campos).eq('id', v.id);
      if (e) throw e;
      toast({ title: ok });
      qc.invalidateQueries({ queryKey: [CHAVE_DO_CAIXA] });
      qc.invalidateQueries({ queryKey: ['clinica-agenda'] });
      return true;
    } catch (err) {
      toast({ title: 'Não foi possível atualizar', description: mensagemDeErro(err), variant: 'destructive' });
      return false;
    } finally {
      setSalvando(false);
    }
  };

  if (isLoading || sessoesDoDia.isLoading) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  if (error) return <p className="text-sm text-destructive">{mensagemDeErro(error)}</p>;

  return (
    <section aria-label="Caixa do dia" className="space-y-3">
      {sessoesDoDia.isError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          <p className="min-w-0 flex-1">Não consegui carregar as sessões cobradas hoje. O “Recebido hoje” abaixo está sem elas e pode estar menor do que o real.</p>
          <Button size="sm" variant="outline" className="h-7 shrink-0 px-2 text-[11px]" disabled={sessoesDoDia.isFetching} onClick={() => sessoesDoDia.refetch()}>
            Tentar de novo
          </Button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl border bg-card p-3">
          <p className="text-[11px] text-muted-foreground">Recebido hoje</p>
          <p className="text-lg font-black">{reais(totais.recebido)}</p>
          {ondeVeio && <p className="text-[10px] text-muted-foreground">{ondeVeio}</p>}
        </div>
        <div className="rounded-2xl border bg-card p-3">
          <p className="text-[11px] text-muted-foreground">A receber</p>
          <p className="text-lg font-black">{reais(totais.aReceber)}</p>
        </div>
      </div>
      {totais.porForma.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {totais.porForma.map((f) => <Badge key={f.id} variant="secondary">{f.rotulo}: {reais(f.total)}</Badge>)}
        </div>
      )}

      {linhas.length === 0 ? (
        <div className="text-center py-8 text-sm text-muted-foreground">
          <Wallet className="h-8 w-8 mx-auto mb-2 opacity-40" />
          Nenhuma venda ou sessão cobrada hoje.
        </div>
      ) : (
        <div className="space-y-2">
          {linhas.map((linha) => {
            if (linha.tipo === 'sessao') {
              return (
                <LinhaDaSessaoNoCaixa
                  key={linha.chave}
                  sessao={linha.sessao}
                  mostrarNota={donoFiscal && !!notas}
                  nota={notas?.get(linha.sessao.sessao_id)}
                />
              );
            }
            const v = linha.venda;
            const cancelada = v.status === 'cancelado';
            return (
              <div key={linha.chave} className={cn('rounded-xl border bg-card p-3 text-xs space-y-1', cancelada && 'opacity-60')}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold truncate">{v.numero ? `Nº ${v.numero} · ` : ''}{v.cliente_nome || 'Sem nome'}</span>
                  <span className={cn('font-bold', cancelada && 'line-through')}>{reais(Number(v.valor_total || 0))}</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-muted-foreground">
                  <span className="truncate">{v.servico} · {rotuloDaForma(v.forma_pagamento)} · {format(new Date(v.created_at), 'HH:mm')}</span>
                  <Badge variant={v.status === 'confirmado' ? 'default' : 'secondary'} className="text-[9px] h-4 shrink-0">
                    {cancelada ? 'Cancelada' : v.status === 'confirmado' ? 'Pago' : 'Pendente'}
                  </Badge>
                </div>
                {cancelada && v.motivo_cancelamento && <p className="text-muted-foreground italic">Motivo: {v.motivo_cancelamento}</p>}
                {!cancelada && (
                  <div className="flex gap-1 pt-1 flex-wrap">
                    {v.status === 'pendente' && (
                      <Button size="sm" variant="outline" className="h-6 px-2 text-[10px]" disabled={salvando}
                        onClick={() => atualizar(v, { status: 'confirmado' }, 'Pagamento confirmado ✅')}>
                        Confirmar pagamento
                      </Button>
                    )}
                    {v.status === 'pendente' && <BotaoEnviarCobranca vendaId={v.id} />}
                    {donoFiscal && notas && precisaDeNota(v) && <EtiquetaDaNotaDaVenda dataVenda={v.data_venda} situacao={situacaoDaVenda(notas.get(v.id))} />}
                    <Button size="sm" variant="ghost" className="h-6 px-2 text-[10px] text-destructive" disabled={salvando}
                      onClick={() => { setMotivo(''); setCancelando(v); }}>
                      Cancelar
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Dialog open={!!cancelando} onOpenChange={(o) => { if (!o) setCancelando(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Cancelar venda</DialogTitle>
            <DialogDescription>A venda continua no histórico como cancelada, com o motivo e quem cancelou.</DialogDescription>
          </DialogHeader>
          <Textarea rows={3} placeholder="Motivo (ex.: lançada em duplicidade)" value={motivo} onChange={(e) => setMotivo(e.target.value)} aria-label="Motivo do cancelamento" />
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setCancelando(null)}>Voltar</Button>
            <Button variant="destructive" disabled={salvando || motivo.trim().length < 5}
              onClick={async () => {
                if (cancelando && await atualizar(cancelando, { status: 'cancelado', motivo_cancelamento: motivo.trim() }, 'Venda cancelada')) {
                  setCancelando(null);
                }
              }}>
              Cancelar venda
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
