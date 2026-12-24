import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  estadoDoItem, porcentagemDoItem, textoDeBonus, textoDoLimite, textoDoQueFalta,
  type ItemDeTroca,
} from '@/lib/bonusDoCliente';
import { cn } from '@/lib/utils';

const TEXTO_SUAVE = 'text-[#566074] dark:text-muted-foreground';

interface Props {
  itens: ItemDeTroca[];
  saldo: number;
  ocupado: boolean;
  aoTrocar: (item: ItemDeTroca) => void;
  aoVoltar: () => void;
}

function Item({ item, saldo, ocupado, aoTrocar }: { item: ItemDeTroca; saldo: number; ocupado: boolean; aoTrocar: (item: ItemDeTroca) => void }) {
  const estado = estadoDoItem(item, saldo);
  const limite = textoDoLimite(item);
  return (
    <li className={cn('flex flex-col gap-2.5 rounded-2xl border bg-card p-4', estado === 'pode' ? 'border-[#E0B13C]' : 'border-border')}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="text-[15px] font-bold leading-snug">{item.nome}</h3>
          {item.descricao && <p className={cn('m-0 text-[13px] leading-snug', TEXTO_SUAVE)}>{item.descricao}</p>}
        </div>
        <div className="flex flex-none flex-col items-end leading-tight">
          <span className="text-[22px] font-extrabold tabular-nums text-[#7A5600] dark:text-[#F2C45A]">{item.custo.toLocaleString('pt-BR')}</span>
          <span className={cn('text-xs', TEXTO_SUAVE)}>bônus</span>
        </div>
      </div>

      {estado === 'faltam' && (
        <div className="flex flex-col gap-1.5">
          <div
            role="progressbar"
            aria-label={`Quanto falta para ${item.nome}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={porcentagemDoItem(item, saldo)}
            className="h-2 overflow-hidden rounded-full bg-[#E7EAF0] dark:bg-white/15"
          >
            <div className="h-full rounded-full bg-[#F2C45A]" style={{ width: `${porcentagemDoItem(item, saldo)}%` }} />
          </div>
          <span className={cn('text-xs', TEXTO_SUAVE)}>{textoDoQueFalta(item, saldo)}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={cn('text-xs', TEXTO_SUAVE)}>{limite ?? ''}</span>
        {estado === 'pode' && (
          <Button
            type="button"
            disabled={ocupado}
            aria-label={`Trocar ${textoDeBonus(item.custo)} por ${item.nome}`}
            className="min-h-[44px] min-w-[104px] rounded-xl bg-[#F2C45A] px-5 text-sm font-bold text-[#172745] hover:bg-[#F2C45A]/90"
            onClick={() => aoTrocar(item)}
          >
            Trocar
          </Button>
        )}
        {estado === 'limite' && (
          <span className="rounded-full bg-[#EEF0F4] px-2.5 py-[5px] text-xs font-semibold text-[#566074] dark:bg-white/10 dark:text-muted-foreground">
            Já usado neste período
          </span>
        )}
      </div>
    </li>
  );
}

export default function BonusTrocar({ itens, saldo, ocupado, aoTrocar, aoVoltar }: Props) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={aoVoltar} className="-ml-2 flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-[#203760] dark:text-white">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Voltar
        </button>
        <span className="rounded-full bg-[#FFF1C9] px-3 py-1.5 text-[13px] font-bold text-[#7A5600] dark:bg-yellow-900/30 dark:text-yellow-200">
          Você tem {saldo.toLocaleString('pt-BR')}
        </span>
      </div>
      <h2 className="text-xl font-bold tracking-tight">Trocar bônus</h2>
      {itens.length === 0 ? (
        <p className={cn('m-0 rounded-2xl border border-dashed border-border p-4 text-sm', TEXTO_SUAVE)}>
          Ainda não há itens para trocar. A sua equipe vai incluir em breve.
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {itens.map(item => <Item key={item.id} item={item} saldo={saldo} ocupado={ocupado} aoTrocar={aoTrocar} />)}
        </ul>
      )}
    </div>
  );
}
