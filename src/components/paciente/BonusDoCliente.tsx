import { useState } from 'react';
import { Award, Check, CircleDollarSign, Heart, Star, Ticket, UserPlus, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import BonusExtrato from '@/components/paciente/BonusExtrato';
import BonusTrocar from '@/components/paciente/BonusTrocar';
import TrocaPedida from '@/components/paciente/TrocaPedida';
import { useExtratoDoBonus, useTrocasDoBonus } from '@/hooks/useBonusDoCliente';
import {
  formasDeGanharBonus, proximaMeta, textoDaProximaMeta, textoDeBonus, textoDoErroDaTroca, textoDoPedido,
  textoDoRodapeDosBonus, textoDoVencimento,
  type BonusDoCliente as Bonus, type FormaDeGanharBonus, type ItemDeTroca, type PedidoDeTroca,
} from '@/lib/bonusDoCliente';
import { TEXTO_DO_GRUPO_DE_TESTE } from '@/lib/bonusDaEquipe';
import { textoDoConvidar } from '@/lib/convitesDoCliente';
import { cn } from '@/lib/utils';

const TEXTO_SUAVE = 'text-[#566074] dark:text-muted-foreground';
const OURO = 'bg-[#F2C45A]';

const ICONE_DA_FORMA: Record<FormaDeGanharBonus['chave'], { Icone: LucideIcon; cor: string }> = {
  carimbo: { Icone: Star, cor: 'bg-[#FFF1C9] text-[#7A5600] dark:bg-yellow-900/30 dark:text-yellow-200' },
  mes_completo: { Icone: Check, cor: 'bg-[#E4F4EC] text-[#1B7F4E] dark:bg-emerald-900/30 dark:text-emerald-300' },
  pagamento: { Icone: CircleDollarSign, cor: 'bg-[#E6EEF8] text-[#1D4F91] dark:bg-blue-900/30 dark:text-blue-200' },
  mes_sem_faltar: { Icone: Heart, cor: 'bg-[#FBE4E4] text-[#A32626] dark:bg-red-900/30 dark:text-red-300' },
  nivel: { Icone: Award, cor: 'bg-[#E8DDF5] text-[#5B2E91] dark:bg-purple-900/30 dark:text-purple-200' },
  convite: { Icone: UserPlus, cor: 'bg-[#E4F4EC] text-[#1B7F4E] dark:bg-emerald-900/30 dark:text-emerald-300' },
};

type Vista = 'inicio' | 'trocar' | 'extrato';

function Saldo({ bonus, aoTrocar, aoExtrato }: { bonus: Bonus; aoTrocar: () => void; aoExtrato: () => void }) {
  const meta = proximaMeta(bonus);
  const vence = textoDoVencimento(bonus.vencem);
  const reservado = bonus.reservado ?? 0;
  return (
    <section
      aria-label="Seus bônus"
      className="flex flex-col gap-3.5 rounded-[22px] bg-[linear-gradient(160deg,#203760_0%,#172745_100%)] p-5 text-white shadow-[0_8px_24px_rgba(23,39,69,0.22)]"
    >
      <span className="text-xs font-semibold uppercase tracking-[0.08em] text-white/80">Seus bônus</span>
      <div className="flex items-baseline gap-2">
        <span className="text-[56px] font-extrabold leading-none tabular-nums tracking-tight text-[#F2C45A]">{(bonus.saldo ?? 0).toLocaleString('pt-BR')}</span>
        <span className="text-lg text-white/85">bônus</span>
      </div>
      {vence && <span className="text-[13px] text-white/90">{vence}</span>}
      {reservado > 0 && <span className="text-[13px] text-white/90">{textoDeBonus(reservado)} reservados em pedidos abertos</span>}
      <p className="m-0 text-[13.5px] leading-normal text-white/90">{textoDaProximaMeta(meta)}</p>
      {meta && (
        <div
          role="progressbar"
          aria-label="Caminho até a próxima meta"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={meta.porcentagem}
          className="h-2 overflow-hidden rounded-full bg-white/20"
        >
          <div className={cn('h-full rounded-full', OURO)} style={{ width: `${meta.porcentagem}%` }} />
        </div>
      )}
      <div className="flex gap-2.5">
        <Button type="button" className="min-h-[44px] flex-1 rounded-xl bg-[#F2C45A] text-sm font-bold text-[#172745] hover:bg-[#F2C45A]/90" onClick={aoTrocar}>
          Trocar
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-[44px] flex-1 rounded-xl border-white/50 bg-transparent text-sm font-semibold text-white hover:bg-white/10 hover:text-white"
          onClick={aoExtrato}
        >
          Extrato
        </Button>
      </div>
    </section>
  );
}

function PedidosAbertos({ pedidos, aoAbrir }: { pedidos: PedidoDeTroca[]; aoAbrir: (pedido: PedidoDeTroca) => void }) {
  if (pedidos.length === 0) return null;
  return (
    <section className="flex flex-col gap-3" aria-label="Pedidos para retirar">
      <h2 className="text-[17px] font-bold tracking-tight">Pedidos para retirar</h2>
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
        {pedidos.map(p => {
          const t = textoDoPedido(p);
          return (
            <li key={p.id} className="flex min-h-[44px] items-center gap-3 rounded-[14px] border border-[#E0B13C] bg-card px-3.5 py-3">
              <span className="flex h-9 w-9 flex-none items-center justify-center rounded-[10px] bg-[#FFF1C9] text-[#7A5600] dark:bg-yellow-900/30 dark:text-yellow-200">
                <Ticket className="h-5 w-5" aria-hidden />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-bold">{p.item_nome}</span>
                <span className={cn('text-[13px]', TEXTO_SUAVE)}>{t.validade}</span>
              </span>
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] flex-none rounded-xl border-[1.5px] border-[#203760] px-3.5 text-[13px] font-semibold text-[#203760] dark:border-white/40 dark:text-white"
                aria-label={`Ver o código de ${p.item_nome}`}
                onClick={() => aoAbrir(p)}
              >
                Ver código
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ComoGanharBonus({ bonus }: { bonus: Bonus }) {
  const formas = formasDeGanharBonus(bonus);
  if (formas.length === 0) return null;
  return (
    <section className="flex flex-col gap-3" aria-label="Como ganhar bônus">
      <h2 className="text-[17px] font-bold tracking-tight">Como ganhar bônus</h2>
      <ul className="m-0 flex list-none flex-col rounded-2xl border border-border bg-card p-0">
        {formas.map(f => {
          const { Icone, cor } = ICONE_DA_FORMA[f.chave];
          return (
            <li key={f.chave} className="flex items-center gap-3 border-b border-[#E7EAF0] px-4 py-3 last:border-b-0 dark:border-border">
              <span className={cn('flex h-9 w-9 flex-none items-center justify-center rounded-full', cor)}>
                <Icone className="h-4 w-4" aria-hidden />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-bold leading-snug">{f.titulo}</span>
                <span className={cn('text-[13px]', TEXTO_SUAVE)}>{f.detalhe}</span>
              </span>
              <span className="flex-none text-[15px] font-bold tabular-nums text-[#1B7F4E] dark:text-emerald-300">{f.valor}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function AvisoDoGrupoDeTeste() {
  return (
    <section aria-label="Grupo de teste" className="rounded-2xl border border-[#E0B13C] bg-[#FFF8E1] px-4 py-3.5 text-[13.5px] leading-normal text-[#5C4300] dark:bg-yellow-900/20 dark:text-yellow-100">
      <strong>Grupo de teste.</strong> {TEXTO_DO_GRUPO_DE_TESTE}
    </section>
  );
}

function ConvidarAgora({ bonus, aoConvidar }: { bonus: Bonus; aoConvidar: () => void }) {
  return (
    <section className="flex flex-col gap-2.5 rounded-2xl border border-[#E0B13C] bg-[#FFF8E1] p-[18px] dark:bg-yellow-900/20" aria-label="Convidar alguém">
      <h2 className="text-[17px] font-bold tracking-tight">Convide quem você gosta</h2>
      <p className={cn('m-0 text-[13.5px] leading-normal', TEXTO_SUAVE)}>{textoDoConvidar(bonus.convites)}</p>
      <Button
        type="button"
        variant="outline"
        className="min-h-[44px] self-start rounded-xl border-[1.5px] border-[#203760] bg-white px-[18px] text-sm font-semibold text-[#203760] hover:bg-white/90 dark:border-white/40 dark:bg-transparent dark:text-white"
        onClick={aoConvidar}
      >
        Convidar
      </Button>
    </section>
  );
}

/** A aba "Bônus" do cartão: saldo, como ganhar, trocar por itens da clínica, o código do pedido e o extrato. */
export default function BonusDoCliente({ pacienteId, bonus, aoConvidar }: { pacienteId: string; bonus: Bonus; aoConvidar?: () => void }) {
  const [vista, setVista] = useState<Vista>('inicio');
  const [aberto, setAberto] = useState<{ pedido: PedidoDeTroca; saldo: number | null } | null>(null);
  const { pedir, cancelar } = useTrocasDoBonus(pacienteId);
  const extrato = useExtratoDoBonus(pacienteId, vista === 'extrato');
  const saldo = bonus.saldo ?? 0;
  const ocupado = pedir.isPending || cancelar.isPending;

  const trocar = async (item: ItemDeTroca) => {
    try {
      const { saldo: saldoDepois, ...pedido } = await pedir.mutateAsync(item.id);
      setAberto({ pedido, saldo: saldoDepois });
    } catch (e) {
      console.error('[BonusDoCliente] não consegui pedir a troca:', e);
      toast.error(textoDoErroDaTroca(e instanceof Error ? e.message : undefined));
    }
  };

  const cancelarPedido = async (pedido: PedidoDeTroca) => {
    try {
      await cancelar.mutateAsync(pedido.id);
      setAberto(null);
      toast.success('Pedido cancelado. Os bônus voltaram para o seu saldo.');
    } catch (e) {
      console.error('[BonusDoCliente] não consegui cancelar o pedido:', e);
      toast.error(textoDoErroDaTroca(e instanceof Error ? e.message : undefined));
    }
  };

  let corpo: JSX.Element;
  if (vista === 'trocar') {
    corpo = <BonusTrocar itens={bonus.itens ?? []} saldo={saldo} ocupado={ocupado} aoTrocar={item => void trocar(item)} aoVoltar={() => setVista('inicio')} />;
  } else if (vista === 'extrato') {
    corpo = (
      <BonusExtrato
        bonus={bonus}
        lancamentos={extrato.data}
        carregando={extrato.isPending}
        erro={extrato.isError}
        aoTentarDeNovo={() => void extrato.refetch()}
        aoVoltar={() => setVista('inicio')}
      />
    );
  } else {
    corpo = (
      <div className="flex flex-col gap-7">
        {bonus.piloto && <AvisoDoGrupoDeTeste />}
        <Saldo bonus={bonus} aoTrocar={() => setVista('trocar')} aoExtrato={() => setVista('extrato')} />
        <PedidosAbertos pedidos={bonus.pedidos ?? []} aoAbrir={pedido => setAberto({ pedido, saldo: null })} />
        <ComoGanharBonus bonus={bonus} />
        {aoConvidar && bonus.convites?.ativo && <ConvidarAgora bonus={bonus} aoConvidar={aoConvidar} />}
        <p className={cn('m-0 text-center text-[13px] leading-normal', TEXTO_SUAVE)}>{textoDoRodapeDosBonus(bonus)}</p>
      </div>
    );
  }

  return (
    <>
      {corpo}
      <TrocaPedida pedido={aberto?.pedido ?? null} saldo={aberto?.saldo ?? saldo} ocupado={ocupado} aoCancelar={p => void cancelarPedido(p)} aoFechar={() => setAberto(null)} />
    </>
  );
}
