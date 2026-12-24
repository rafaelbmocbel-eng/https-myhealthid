import { useState } from 'react';
import {
  ArrowLeft, Award, Check, CircleDollarSign, Gift, Heart, Hourglass, Settings2, Smile, Star, UserPlus, type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  FILTROS_DO_EXTRATO, avisoDeVencimento, filtrarExtrato, linhaDoExtrato,
  type BonusDoCliente, type FiltroDoExtrato, type LancamentoDoExtrato, type LinhaDoExtrato,
} from '@/lib/bonusDoCliente';
import { cn } from '@/lib/utils';

const TEXTO_SUAVE = 'text-[#566074] dark:text-muted-foreground';

interface Props {
  bonus: BonusDoCliente;
  lancamentos: LancamentoDoExtrato[] | undefined;
  carregando: boolean;
  erro: boolean;
  aoTentarDeNovo: () => void;
  aoVoltar: () => void;
}

function iconeDaLinha(l: LinhaDoExtrato): { Icone: LucideIcon; cor: string } {
  if (l.tipo === 'troca') return { Icone: Gift, cor: 'bg-[#FBE4E4] text-[#A32626] dark:bg-red-900/30 dark:text-red-300' };
  if (l.tipo === 'ajuste') return { Icone: Settings2, cor: 'bg-[#E6EEF8] text-[#1D4F91] dark:bg-blue-900/30 dark:text-blue-200' };
  if (l.tipo === 'vencimento') return { Icone: Hourglass, cor: 'bg-[#EEF0F4] text-[#566074] dark:bg-white/10 dark:text-muted-foreground' };
  if (l.regra === 'mes_completo') return { Icone: Check, cor: 'bg-[#E4F4EC] text-[#1B7F4E] dark:bg-emerald-900/30 dark:text-emerald-300' };
  if (l.regra === 'pagamento') return { Icone: CircleDollarSign, cor: 'bg-[#E6EEF8] text-[#1D4F91] dark:bg-blue-900/30 dark:text-blue-200' };
  if (l.regra === 'mes_sem_faltar') return { Icone: Heart, cor: 'bg-[#FBE4E4] text-[#A32626] dark:bg-red-900/30 dark:text-red-300' };
  if (l.regra === 'convite') return { Icone: UserPlus, cor: 'bg-[#E4F4EC] text-[#1B7F4E] dark:bg-emerald-900/30 dark:text-emerald-300' };
  if (l.regra === 'boas_vindas') return { Icone: Smile, cor: 'bg-[#E8DDF5] text-[#5B2E91] dark:bg-purple-900/30 dark:text-purple-200' };
  if (l.regra === 'nivel') return { Icone: Award, cor: 'bg-[#E8DDF5] text-[#5B2E91] dark:bg-purple-900/30 dark:text-purple-200' };
  return { Icone: Star, cor: 'bg-[#FFF1C9] text-[#7A5600] dark:bg-yellow-900/30 dark:text-yellow-200' };
}

const COR_DO_VALOR: Record<LinhaDoExtrato['tom'], string> = {
  ganho: 'text-[#1B7F4E] dark:text-emerald-300',
  gasto: 'text-[#A32626] dark:text-red-300',
  apagado: 'text-[#8A93A5] line-through dark:text-muted-foreground',
};

export default function BonusExtrato({ bonus, lancamentos, carregando, erro, aoTentarDeNovo, aoVoltar }: Props) {
  const [filtro, setFiltro] = useState<FiltroDoExtrato>('tudo');
  const aviso = avisoDeVencimento(bonus.vencem);
  const linhas = filtrarExtrato(lancamentos ?? [], filtro).map(linhaDoExtrato);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={aoVoltar} className="-ml-2 flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-[#203760] dark:text-white">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Voltar
        </button>
        <span className="rounded-full bg-[#FFF1C9] px-3 py-1.5 text-[13px] font-bold text-[#7A5600] dark:bg-yellow-900/30 dark:text-yellow-200">
          Saldo {(bonus.saldo ?? 0).toLocaleString('pt-BR')}
        </span>
      </div>
      <h2 className="text-xl font-bold tracking-tight">Extrato</h2>

      <div role="group" aria-label="Filtrar o extrato" className="flex gap-2">
        {FILTROS_DO_EXTRATO.map(([chave, nome]) => (
          <button
            key={chave}
            type="button"
            aria-pressed={filtro === chave}
            onClick={() => setFiltro(chave)}
            className={cn(
              'min-h-[40px] rounded-full px-4 text-[13px] font-semibold',
              filtro === chave ? 'bg-[#203760] text-white' : 'bg-[#EEF0F4] text-[#566074] dark:bg-white/10 dark:text-muted-foreground',
            )}
          >
            {nome}
          </button>
        ))}
      </div>

      {aviso && (
        <p role="status" className="m-0 rounded-xl bg-[#FDF1D6] px-4 py-3 text-[13px] leading-normal text-[#8A5A00] dark:bg-amber-900/30 dark:text-amber-200">
          {aviso}
        </p>
      )}

      {carregando && !erro && (
        <div className="flex flex-col gap-2" aria-busy="true" aria-label="Carregando o extrato">
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-14 w-full rounded-xl" />
        </div>
      )}

      {erro && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
          <span>Não consegui abrir o extrato agora.</span>
          <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={aoTentarDeNovo}>Tentar de novo</Button>
        </div>
      )}

      {!carregando && !erro && linhas.length === 0 && (
        <p className={cn('m-0 rounded-2xl border border-dashed border-border p-4 text-sm', TEXTO_SUAVE)}>
          {filtro === 'tudo' ? 'Ainda não há movimentos. Os bônus aparecem aqui assim que você ganhar o primeiro.' : 'Nada para mostrar neste filtro.'}
        </p>
      )}

      {linhas.length > 0 && (
        <ul className="m-0 flex list-none flex-col rounded-2xl border border-border bg-card p-0">
          {linhas.map((l, i) => {
            const { Icone, cor } = iconeDaLinha(l);
            return (
              <li key={i} className="flex items-center gap-3 border-b border-[#E7EAF0] px-4 py-3 last:border-b-0 dark:border-border">
                <span className={cn('flex h-9 w-9 flex-none items-center justify-center rounded-full', cor)}>
                  <Icone className="h-4 w-4" aria-hidden />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-semibold leading-snug">{l.titulo}</span>
                  <span className={cn('text-xs', TEXTO_SUAVE)}>{l.detalhe}</span>
                </span>
                <span className={cn('flex-none text-[15px] font-bold tabular-nums', COR_DO_VALOR[l.tom])}>{l.valor}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
