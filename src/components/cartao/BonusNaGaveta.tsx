import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { TEXTO_SUAVE } from '@/components/cartao/Selos';
import { useAjusteDeBonus, useBonusNaGaveta } from '@/hooks/useBonusDaEquipe';
import {
  textoDoErroDaEquipe, textoDoPrazoDaTroca, validarAjuste, valorDoAjuste, type SentidoDoAjuste,
} from '@/lib/bonusDaEquipe';
import { linhaDoExtrato, textoDeBonus, textoDoVencimento, type LancamentoDoExtrato } from '@/lib/bonusDoCliente';
import { cn } from '@/lib/utils';

function hojeEmTexto(): string {
  const agora = new Date();
  const d = (n: number) => String(n).padStart(2, '0');
  return `${agora.getFullYear()}-${d(agora.getMonth() + 1)}-${d(agora.getDate())}`;
}

function LinhaDoExtrato({ lancamento }: { lancamento: LancamentoDoExtrato }) {
  const linha = linhaDoExtrato(lancamento);
  const quem = lancamento.feito_por ? `por ${lancamento.feito_por}` : null;
  const motivo = lancamento.motivo ? `motivo: ${lancamento.motivo}` : null;
  const complemento = [quem, motivo].filter(Boolean).join(' · ');
  return (
    <li className="flex items-start gap-3 border-b border-border px-3.5 py-2.5 last:border-b-0">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cn('text-[13.5px] font-semibold leading-snug', linha.anulado && 'line-through opacity-60')}>{linha.titulo}</span>
        <span className={cn('text-xs', TEXTO_SUAVE)}>{linha.detalhe}</span>
        {complemento && <span className={cn('text-xs', TEXTO_SUAVE)}>{complemento}</span>}
      </span>
      <span
        className={cn(
          'flex-none text-sm font-bold tabular-nums',
          linha.tom === 'ganho' && 'text-[#1B7F4E] dark:text-emerald-300',
          linha.tom === 'gasto' && 'text-[#A32626] dark:text-red-300',
          linha.tom === 'apagado' && 'text-[#8A93A5] line-through',
        )}
      >
        {linha.valor}
      </span>
    </li>
  );
}

function Ajuste({ pacienteId, aberto, aoFechar }: { pacienteId: string; aberto: boolean; aoFechar: () => void }) {
  const ajuste = useAjusteDeBonus(pacienteId);
  const [sentido, setSentido] = useState<SentidoDoAjuste>('mais');
  const [valor, setValor] = useState('');
  const [motivo, setMotivo] = useState('');
  const [tentou, setTentou] = useState(false);
  const erros = validarAjuste(valor, motivo);
  const mostrar = (campo: string) => (tentou ? erros[campo] : undefined);

  const fechar = () => {
    setSentido('mais');
    setValor('');
    setMotivo('');
    setTentou(false);
    aoFechar();
  };

  const salvar = async () => {
    setTentou(true);
    if (Object.keys(erros).length > 0) return;
    try {
      const resposta = await ajuste.mutateAsync({ valor: valorDoAjuste(sentido, valor), motivo });
      toast.success(resposta ? `Ajuste feito. Novo saldo: ${resposta.saldo.toLocaleString('pt-BR')} bônus.` : 'Ajuste feito.');
      fechar();
    } catch (e) {
      console.error('[BonusNaGaveta] ajuste falhou:', e);
      toast.error(textoDoErroDaEquipe(e instanceof Error ? e.message : undefined));
    }
  };

  return (
    <Dialog open={aberto} onOpenChange={o => { if (!o) fechar(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Ajustar bônus</DialogTitle>
          <DialogDescription>
            Use só para corrigir algo. O motivo fica no extrato do cliente, com o seu nome e a data.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div role="group" aria-label="O que fazer" className="flex rounded-2xl bg-[#EEF1F6] p-1 dark:bg-white/10">
            {([['mais', 'Dar bônus'], ['menos', 'Tirar bônus']] as [SentidoDoAjuste, string][]).map(([chave, nome]) => (
              <button
                key={chave}
                type="button"
                aria-pressed={sentido === chave}
                onClick={() => setSentido(chave)}
                className={cn(
                  'min-h-11 flex-1 rounded-xl px-3 text-sm font-semibold',
                  sentido === chave ? 'bg-card text-foreground shadow-sm' : 'text-[#566074] dark:text-muted-foreground',
                )}
              >
                {nome}
              </button>
            ))}
          </div>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-semibold">Quantos bônus</span>
            <input
              type="text"
              inputMode="numeric"
              value={valor}
              onChange={e => setValor(e.target.value)}
              aria-invalid={mostrar('valor') ? true : undefined}
              className="min-h-11 rounded-xl border border-[#C9CFDA] bg-card px-3.5 text-sm"
            />
            {mostrar('valor') && <span role="alert" className="text-[13px] text-[#A32626] dark:text-red-300">{erros.valor}</span>}
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-semibold">Motivo (obrigatório)</span>
            <textarea
              rows={3}
              value={motivo}
              maxLength={200}
              onChange={e => setMotivo(e.target.value)}
              aria-invalid={mostrar('motivo') ? true : undefined}
              className="rounded-xl border border-[#C9CFDA] bg-card px-3.5 py-2.5 text-sm"
            />
            {mostrar('motivo') && <span role="alert" className="text-[13px] text-[#A32626] dark:text-red-300">{erros.motivo}</span>}
          </label>
        </div>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="outline" className="min-h-11" onClick={fechar}>Cancelar</Button>
          <Button type="button" className="min-h-11" disabled={ajuste.isPending} onClick={() => void salvar()}>Salvar ajuste</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** O saldo de bônus do cliente dentro da gaveta do cartão. Sem programa ligado ou sem permissão, o bloco não aparece. */
export default function BonusNaGaveta({ pacienteId }: { pacienteId: string }) {
  const { data } = useBonusNaGaveta(pacienteId);
  const [ajustando, setAjustando] = useState(false);
  if (!data || !data.ativo || data.saldo === undefined) return null;

  const vence = textoDoVencimento(data.vencem);
  const pedidos = data.pedidos ?? [];
  const extrato = data.extrato ?? [];
  const hoje = hojeEmTexto();

  return (
    <section aria-label="Bônus do cliente" className="flex flex-col gap-3 rounded-2xl border border-[#E0B13C] bg-[#FFF8E1] p-5 dark:bg-yellow-900/20">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[#7A5600] dark:text-yellow-200">Bônus</span>
          <span className="text-[34px] font-extrabold leading-none tabular-nums text-[#5C4300] dark:text-[#F2C45A]">{data.saldo.toLocaleString('pt-BR')}</span>
          {vence && <span className={cn('text-[13px]', TEXTO_SUAVE)}>{vence}</span>}
          {(data.reservado ?? 0) > 0 && <span className={cn('text-[13px]', TEXTO_SUAVE)}>{textoDeBonus(data.reservado ?? 0)} reservados em pedidos</span>}
        </div>
        {data.pode_ajustar && (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 flex-none rounded-xl border-[1.5px] border-[#203760] bg-white text-sm font-semibold text-[#203760] hover:bg-white/90 dark:border-white/40 dark:bg-transparent dark:text-white"
            onClick={() => setAjustando(true)}
          >
            Ajustar bônus
          </Button>
        )}
      </div>

      {pedidos.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <h3 className="text-[13px] font-bold">Esperando entrega</h3>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {pedidos.map(p => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 text-[13px]">
                <span className="font-semibold">{p.item_nome}</span>
                <span className="font-mono font-bold tracking-[0.14em]">{p.codigo}</span>
                <span className={TEXTO_SUAVE}>{textoDoPrazoDaTroca(p.valido_ate, hoje)}</span>
              </li>
            ))}
          </ul>
          <p className={cn('m-0 text-xs', TEXTO_SUAVE)}>Quem entrega marca em Cartões dos clientes, aba Trocas e bônus.</p>
        </div>
      )}

      {extrato.length > 0 && (
        <details className="rounded-xl bg-card">
          <summary className="min-h-11 cursor-pointer list-none px-3.5 py-3 text-sm font-semibold">
            Ver extrato <span className={cn('font-normal', TEXTO_SUAVE)}>(últimos {extrato.length})</span>
          </summary>
          <ul className="m-0 list-none border-t border-border p-0">
            {extrato.map((l, i) => <LinhaDoExtrato key={`${l.data}-${i}`} lancamento={l} />)}
          </ul>
        </details>
      )}

      <p className={cn('m-0 text-xs leading-normal', TEXTO_SUAVE)}>
        Todo ajuste manual pede o motivo e fica no extrato com o nome de quem fez.
      </p>
      <Ajuste pacienteId={pacienteId} aberto={ajustando} aoFechar={() => setAjustando(false)} />
    </section>
  );
}
