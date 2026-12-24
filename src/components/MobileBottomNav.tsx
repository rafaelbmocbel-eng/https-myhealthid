import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { MoreHorizontal, LogOut, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { useAgendamentoNotifications } from '@/hooks/useAgendamentoNotifications';
import { useVitrineNotifications } from '@/hooks/useVitrineNotifications';
import { useChancelaPendentes } from '@/hooks/useChancelaPendentes';
import { useTrocasPendentes } from '@/hooks/useBonusDaEquipe';
import { useItensDoMenu, itemEstaAtivo, type ItemDoMenu } from '@/hooks/useItensDoMenu';
import { useHaptics } from '@/hooks/useHaptics';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';

// As quatro abas fixas da barra. O resto do menu (Vitrine, Configurações etc.) fica na aba "Mais".
const HREFS_NA_BARRA = ['/hoje', '/agenda', '/pacientes', '/crm/inbox'];

function Contador({ n, cor }: { n: number; cor: string }) {
  return (
    <span
      className="absolute -top-1.5 -right-2 flex items-center justify-center h-4 min-w-4 px-1 text-[10px] font-bold rounded-full text-white"
      style={{ background: cor }}
    >
      {n > 9 ? '9+' : n}
    </span>
  );
}

export default function MobileBottomNav() {
  const location = useLocation();
  const navigate = useNavigate();
  const { signOut } = useAuth();
  const { pendingCount } = useAgendamentoNotifications();
  const { pendingCount: vitrinePending } = useVitrineNotifications();
  const chancelaPendentes = useChancelaPendentes();
  const trocasPendentes = useTrocasPendentes();
  const itens = useItensDoMenu();
  const { vibrate } = useHaptics();
  const [maisAberto, setMaisAberto] = useState(false);

  const ativo = (item: ItemDoMenu) => itemEstaAtivo(item, location.pathname, location.search);
  const naBarra = itens.filter(i => HREFS_NA_BARRA.includes(i.href));
  const noMais = itens.filter(i => !HREFS_NA_BARRA.includes(i.href));
  const maisAtivo = noMais.some(ativo);
  const trocasNoMais = noMais.some(i => i.bonusBadge) ? trocasPendentes : 0;
  const contadorDoMais = vitrinePending + chancelaPendentes + trocasNoMais;

  const contadorDoItem = (item: ItemDoMenu) => {
    if (item.vitrineBadge) return { n: vitrinePending, cor: 'hsl(142 70% 40%)' };
    if (item.chancelaBadge) return { n: chancelaPendentes, cor: 'hsl(32 90% 50%)' };
    if (item.bonusBadge) return { n: trocasPendentes, cor: 'hsl(42 90% 40%)' };
    return { n: 0, cor: '' };
  };

  const sair = async () => {
    setMaisAberto(false);
    await signOut();
    navigate('/');
  };

  const classeDaAba = (ligada: boolean) => cn(
    'relative flex w-full flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl tap-pop transition-colors duration-200',
    ligada ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
  );

  const Indicador = ({ ligada }: { ligada: boolean }) => (
    <span
      className={cn(
        'absolute -top-1.5 left-1/2 -translate-x-1/2 h-[3px] rounded-full transition-all duration-300',
        ligada ? 'w-10 opacity-100' : 'w-0 opacity-0',
      )}
      style={{ background: 'var(--gradient-gold)' }}
    />
  );

  return (
    <>
      <nav
        aria-label="Navegação principal"
        className="fixed bottom-0 left-0 right-0 z-40 md:hidden bg-background/95 backdrop-blur-xl border-t border-border shadow-[0_-4px_20px_-8px_rgba(0,0,0,0.08)]"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <ul className="flex items-stretch justify-around px-1 pt-1.5 pb-1.5">
          {naBarra.map(item => {
            const Icon = item.icon;
            const ligada = ativo(item);
            const mostraContador = item.hasBadge && pendingCount > 0;
            return (
              <li key={item.href} className="flex-1">
                <Link
                  to={item.href}
                  aria-current={ligada ? 'page' : undefined}
                  onClick={() => { if (!ligada) vibrate('tick'); }}
                  className={classeDaAba(ligada)}
                >
                  <Indicador ligada={ligada} />
                  <div className={cn('relative flex items-center justify-center transition-all duration-200', ligada && 'bg-primary/12 rounded-xl px-3.5 py-1')}>
                    <Icon
                      className={cn('h-5 w-5 transition-transform duration-200', ligada && 'scale-110')}
                      fill={ligada ? 'currentColor' : 'none'}
                      fillOpacity={ligada ? 0.15 : 0}
                    />
                    {mostraContador && <Contador n={pendingCount} cor="hsl(0 85% 55%)" />}
                  </div>
                  <span className={cn('text-[11px] leading-none font-medium', ligada && 'font-semibold')}>{item.label}</span>
                </Link>
              </li>
            );
          })}
          <li className="flex-1">
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={maisAberto}
              onClick={() => { vibrate('tick'); setMaisAberto(true); }}
              className={classeDaAba(maisAtivo)}
            >
              <Indicador ligada={maisAtivo} />
              <div className={cn('relative flex items-center justify-center transition-all duration-200', maisAtivo && 'bg-primary/12 rounded-xl px-3.5 py-1')}>
                <MoreHorizontal className="h-5 w-5" />
                {contadorDoMais > 0 && <Contador n={contadorDoMais} cor="hsl(32 90% 50%)" />}
              </div>
              <span className={cn('text-[11px] leading-none font-medium', maisAtivo && 'font-semibold')}>Mais</span>
            </button>
          </li>
        </ul>
      </nav>

      <Sheet open={maisAberto} onOpenChange={setMaisAberto}>
        <SheetContent
          side="bottom"
          className="md:hidden rounded-t-3xl px-4 pt-5 max-h-[85dvh] overflow-y-auto"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 1rem)' }}
        >
          <SheetTitle className="text-lg font-bold">Mais</SheetTitle>
          <SheetDescription className="sr-only">Outras áreas do app e saída da conta.</SheetDescription>
          <ul className="mt-3 flex flex-col rounded-2xl border border-border bg-card overflow-hidden">
            {noMais.map(item => {
              const Icon = item.icon;
              const { n, cor } = contadorDoItem(item);
              const ligada = ativo(item);
              return (
                <li key={item.href} className="border-t border-border first:border-t-0">
                  <Link
                    to={item.href}
                    onClick={() => setMaisAberto(false)}
                    aria-current={ligada ? 'page' : undefined}
                    className={cn(
                      'flex min-h-14 items-center gap-3 px-4 text-base font-medium transition-colors active:bg-muted',
                      ligada ? 'text-primary' : 'text-foreground',
                    )}
                  >
                    <Icon className="h-5 w-5 shrink-0" />
                    <span className="flex-1">{item.label}</span>
                    {n > 0 && (
                      <span className="flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold text-white" style={{ background: cor }}>
                        {n > 9 ? '9+' : n}
                      </span>
                    )}
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/60" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            onClick={sair}
            className="mt-3 flex min-h-14 w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 text-base font-medium text-destructive transition-colors active:bg-destructive/5"
          >
            <LogOut className="h-5 w-5 shrink-0" />
            Sair da conta
          </button>
        </SheetContent>
      </Sheet>
    </>
  );
}
