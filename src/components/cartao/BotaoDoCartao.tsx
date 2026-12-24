import { Award } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { SemAcessoAoCartao, useCartaoDaEquipe } from '@/hooks/useCartaoDaEquipe';
import { textoDoBotaoDoCartao } from '@/lib/cartaoDaEquipe';
import { cn } from '@/lib/utils';

interface Props {
  pacienteId: string;
  aoAbrir: () => void;
  /** "caixinha" fica na grade do perfil; "barra" é o botão pequeno, sempre visível, ao lado da barra de resumo. */
  variante: 'caixinha' | 'barra';
}

const COR_DO_BOTAO = 'border-amber-300/80 bg-amber-50/60 dark:border-amber-700/40 dark:bg-amber-950/20';

export default function BotaoDoCartao({ pacienteId, aoAbrir, variante }: Props) {
  const { data, isPending, isError, error } = useCartaoDaEquipe(pacienteId);
  const semAcesso = isError && error instanceof SemAcessoAoCartao;

  if (variante === 'barra') {
    if (semAcesso) return null;
    return (
      <button
        type="button"
        onClick={aoAbrir}
        aria-label={data ? `Abrir o cartão de cuidado: ${textoDoBotaoDoCartao(data).valor}` : 'Abrir o cartão de cuidado'}
        className={cn(
          'flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100/70 focus:outline-none focus:ring-2 focus:ring-amber-500/40 dark:text-amber-300 dark:hover:bg-amber-900/30',
          COR_DO_BOTAO,
        )}
      >
        <Award className="h-3.5 w-3.5" aria-hidden />
        <span>Cartão{data?.nivel ? ` · ${textoDoBotaoDoCartao(data).valor.split(' · ')[0]}` : ''}</span>
      </button>
    );
  }

  const conteudo = (valor: string, sub: string) => (
    <>
      <div className="h-7 w-7 shrink-0 rounded-lg bg-amber-100 dark:bg-amber-900/50 flex items-center justify-center">
        <Award className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" aria-hidden />
      </div>
      <div className="min-w-0">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">Cartão de cuidado</div>
        <div className="text-sm font-bold tracking-tight">{valor}</div>
        <div className="text-[10px] text-muted-foreground">{sub}</div>
      </div>
    </>
  );

  if (semAcesso) {
    return (
      <div className="flex items-center gap-2.5 rounded-xl border border-dashed border-border p-3 opacity-80">
        {conteudo('Só quem atende vê', 'profissional responsável')}
      </div>
    );
  }

  if (isPending && !isError) {
    return (
      <div className={cn('flex items-center gap-2.5 rounded-xl border p-3', COR_DO_BOTAO)} aria-busy="true" aria-label="Carregando o cartão de cuidado">
        <Skeleton className="h-7 w-7 rounded-lg" />
        <div className="flex flex-col gap-1.5"><Skeleton className="h-2.5 w-24" /><Skeleton className="h-3.5 w-28" /></div>
      </div>
    );
  }

  const texto = data ? textoDoBotaoDoCartao(data) : { valor: 'Não carregou', sub: 'toque para tentar de novo' };
  return (
    <button
      type="button"
      onClick={aoAbrir}
      aria-label={`Abrir o cartão de cuidado: ${texto.valor}, ${texto.sub}`}
      className={cn(
        'flex items-center gap-2.5 rounded-xl border p-3 text-left transition-all hover:bg-amber-50 hover:shadow-sm hover:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 dark:hover:bg-amber-950/40',
        COR_DO_BOTAO,
      )}
    >
      {conteudo(texto.valor, texto.sub)}
    </button>
  );
}
