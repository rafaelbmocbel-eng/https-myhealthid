import { useState } from 'react';
import { CreditCard, Loader2, Paperclip } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import {
  useAdminPagamentosPlano,
  useConfirmarPagamentoDePlano,
  useDefinirPix,
  usePixDoAdministrador,
  useRecusarPagamentoDePlano,
  type PagamentoAConfirmar,
} from '@/hooks/useAdminPagamentosPlano';
import { dataCompleta, quandoAvisou, reaisCompleto } from '@/lib/assinatura/planoProfissional';

const MOTIVO_MAXIMO = 300;

async function abrirComprovante(caminho: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from('comprovantes-assinatura').createSignedUrl(caminho, 300);
  if (error || !data) return null;
  window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  return data.signedUrl;
}

function LinhaDePagamento({ pagamento }: { pagamento: PagamentoAConfirmar }) {
  const { toast } = useToast();
  const confirmar = useConfirmarPagamentoDePlano();
  const recusar = useRecusarPagamentoDePlano();
  const [confirmando, setConfirmando] = useState(false);
  const [recusando, setRecusando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const periodo = pagamento.periodo === 'anual' ? 'anual' : 'mensal';

  const aoConfirmar = () => {
    confirmar.mutate(pagamento.id, {
      onSuccess: (fim) => toast({ title: 'Plano ativado', description: `${pagamento.nome}: ${pagamento.plano_nome} vale até ${dataCompleta(new Date(fim))}.` }),
      onError: (e) => toast({ title: 'Não foi possível ativar', description: e.message, variant: 'destructive' }),
    });
    setConfirmando(false);
  };

  const aoRecusar = () => {
    recusar.mutate(
      { pedidoId: pagamento.id, motivo: motivo.trim() },
      {
        onSuccess: () => {
          toast({ title: 'Pagamento recusado', description: `${pagamento.nome} recebeu o motivo no app.` });
          setRecusando(false);
          setMotivo('');
        },
        onError: (e) => toast({ title: 'Não foi possível recusar', description: e.message, variant: 'destructive' }),
      },
    );
  };

  const verComprovante = async () => {
    if (!pagamento.comprovante_path) return;
    const url = await abrirComprovante(pagamento.comprovante_path);
    if (!url) toast({ title: 'Não consegui abrir o comprovante', description: 'Tente de novo em instantes.', variant: 'destructive' });
  };

  return (
    <div className="space-y-2 rounded-lg border border-border/50 p-3" data-testid="linha-pagamento-plano">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-semibold">{pagamento.nome}</span>
            {pagamento.renovacao && <Badge variant="secondary" className="text-[10px]">Renovação</Badge>}
          </div>
          {pagamento.email && <div className="truncate text-[11px] text-muted-foreground">{pagamento.email}</div>}
        </div>
        <div className="text-right">
          <div className="text-sm font-semibold">{reaisCompleto(pagamento.valor)}</div>
          <div className="text-[11px] text-muted-foreground">{pagamento.plano_nome} · {periodo}</div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
        <span>Avisou {quandoAvisou(new Date(pagamento.avisado_em))}</span>
        {pagamento.comprovante_path ? (
          <button type="button" className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2" onClick={verComprovante}>
            <Paperclip className="h-3 w-3" /> Ver comprovante
          </button>
        ) : (
          <span>sem comprovante</span>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => setConfirmando(true)} disabled={confirmar.isPending}>
          {confirmar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Confirmar e ativar'}
        </Button>
        <Button size="sm" variant="outline" onClick={() => setRecusando(true)} disabled={recusar.isPending}>Recusar</Button>
      </div>

      <AlertDialog open={confirmando} onOpenChange={setConfirmando}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Você viu este Pix no extrato?</AlertDialogTitle>
            <AlertDialogDescription>
              {pagamento.nome} avisou o Pix de {reaisCompleto(pagamento.valor)} ({pagamento.plano_nome}, {periodo}). Ao confirmar, o plano ativa agora
              ({pagamento.periodo === 'anual' ? '12 meses' : '1 mês'}) e a pessoa recebe um aviso no app.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Ainda não</AlertDialogCancel>
            <AlertDialogAction onClick={aoConfirmar}>Confirmar e ativar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={recusando} onOpenChange={setRecusando}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Recusar o pagamento de {pagamento.nome}</DialogTitle>
            <DialogDescription>A pessoa vê este motivo no app. Escreva de um jeito que ela entenda o que fazer.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1">
            <Label htmlFor={`motivo-${pagamento.id}`}>Motivo</Label>
            <Textarea
              id={`motivo-${pagamento.id}`}
              value={motivo}
              maxLength={MOTIVO_MAXIMO}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ex.: Não encontramos o Pix de R$ 347,00 na conta."
            />
            <p className="text-[11px] text-muted-foreground">{motivo.trim().length} de {MOTIVO_MAXIMO} letras</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRecusando(false)}>Cancelar</Button>
            <Button onClick={aoRecusar} disabled={motivo.trim().length === 0 || recusar.isPending}>
              {recusar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Recusar pagamento'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ChavePix() {
  const { toast } = useToast();
  const { data, isLoading, isError } = usePixDoAdministrador();
  const definir = useDefinirPix();
  const [chave, setChave] = useState<string | null>(null);
  const [recebedor, setRecebedor] = useState<string | null>(null);
  const [cidade, setCidade] = useState<string | null>(null);

  const valorChave = chave ?? data?.chave ?? '';
  const valorRecebedor = recebedor ?? data?.recebedor ?? '';
  const valorCidade = cidade ?? data?.cidade ?? 'SAO PAULO';
  const valido = valorChave.trim().length > 0 && valorChave.trim().length <= 77
    && valorRecebedor.trim().length > 0 && valorRecebedor.trim().length <= 25
    && valorCidade.trim().length > 0 && valorCidade.trim().length <= 15;
  const mudou = valorChave !== (data?.chave ?? '') || valorRecebedor !== (data?.recebedor ?? '') || valorCidade !== (data?.cidade ?? 'SAO PAULO');

  const salvar = () => {
    definir.mutate(
      { chave: valorChave.trim(), recebedor: valorRecebedor.trim(), cidade: valorCidade.trim() },
      {
        onSuccess: () => {
          toast({ title: 'Chave Pix salva', description: 'Os profissionais já veem este Pix na tela de pagamento.' });
          setChave(null);
          setRecebedor(null);
          setCidade(null);
        },
        onError: (e) => toast({ title: 'Não foi possível salvar', description: e.message, variant: 'destructive' }),
      },
    );
  };

  return (
    <div className="space-y-2" data-testid="chave-pix-plataforma">
      <div className="flex items-center gap-2">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Chave Pix para receber</div>
        {!isLoading && !isError && (
          <Badge variant={data ? 'secondary' : 'destructive'} className="text-[10px]">{data ? 'Configurada' : 'Não configurada'}</Badge>
        )}
      </div>
      {isError && <p className="text-xs text-destructive">Não foi possível carregar a chave Pix.</p>}
      {!data && !isLoading && !isError && (
        <p className="text-[11px] text-muted-foreground">Enquanto não houver chave, o profissional não consegue pagar por Pix.</p>
      )}
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="text-[11px] text-muted-foreground sm:col-span-3">
          Chave Pix
          <Input aria-label="Chave Pix" className="mt-1 h-9" value={valorChave} maxLength={77} onChange={(e) => setChave(e.target.value)} autoComplete="off" />
        </label>
        <label className="text-[11px] text-muted-foreground sm:col-span-2">
          Nome do recebedor (até 25 letras, sem acento)
          <Input aria-label="Nome do recebedor" className="mt-1 h-9" value={valorRecebedor} maxLength={25} onChange={(e) => setRecebedor(e.target.value)} autoComplete="off" />
        </label>
        <label className="text-[11px] text-muted-foreground">
          Cidade (até 15 letras)
          <Input aria-label="Cidade do recebedor" className="mt-1 h-9" value={valorCidade} maxLength={15} onChange={(e) => setCidade(e.target.value)} autoComplete="off" />
        </label>
      </div>
      <Button size="sm" onClick={salvar} disabled={!valido || !mudou || definir.isPending}>
        {definir.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Salvar chave Pix'}
      </Button>
    </div>
  );
}

export default function PagamentosPlanoCard() {
  const { data, isLoading, error } = useAdminPagamentosPlano();
  const total = data?.length ?? 0;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm">
          <CreditCard className="h-4 w-4 text-primary" /> Pagamentos a confirmar
          {total > 0 && <Badge className="text-[10px]" aria-label={`${total} aguardando`}>{total}</Badge>}
        </CardTitle>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Confira no extrato do banco e ative com um toque. Ao confirmar, o plano ativa por 1 mês (12 no anual). Se a pessoa renova antes de vencer,
          a contagem continua do vencimento atual. A pessoa recebe um aviso no app, também quando você recusa (com o motivo).
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          {isLoading && <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>}
          {error && <p className="text-xs text-destructive">Não foi possível carregar os pagamentos.</p>}
          {data && data.length === 0 && <p className="text-xs text-muted-foreground">Nenhum pagamento aguardando confirmação.</p>}
          {data?.map((p) => <LinhaDePagamento key={p.id} pagamento={p} />)}
        </div>
        <ChavePix />
      </CardContent>
    </Card>
  );
}
