import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronRight, LogOut } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { useAgendamentoNotifications } from '@/hooks/useAgendamentoNotifications';
import { useVitrineNotifications } from '@/hooks/useVitrineNotifications';
import { useChancelaPendentes } from '@/hooks/useChancelaPendentes';
import { useItensDoMenu, itemEstaAtivo, type ItemDoMenu } from '@/hooks/useItensDoMenu';
import LogoIcon from '@/components/LogoIcon';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Menu completo do celular, aberto pelo logo no topo: todas as áreas que o plano do usuário libera. */
export default function MenuDoApp({ open, onOpenChange }: Props) {
  const location = useLocation();
  const navigate = useNavigate();
  const { signOut } = useAuth();
  const { pendingCount: agendaPendente } = useAgendamentoNotifications();
  const { pendingCount: vitrinePendente } = useVitrineNotifications();
  const chancelaPendentes = useChancelaPendentes();
  const itens = useItensDoMenu();

  const contadorDoItem = (item: ItemDoMenu) => {
    if (item.hasBadge) return { n: agendaPendente, cor: 'hsl(0 85% 55%)' };
    if (item.vitrineBadge) return { n: vitrinePendente, cor: 'hsl(142 70% 40%)' };
    if (item.chancelaBadge) return { n: chancelaPendentes, cor: 'hsl(32 90% 50%)' };
    return { n: 0, cor: '' };
  };

  const sair = async () => {
    onOpenChange(false);
    await signOut();
    navigate('/');
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        className="md:hidden w-[88vw] max-w-sm overflow-y-auto px-4 pt-5"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 1rem)' }}
      >
        <div className="flex items-center gap-3 pr-12">
          <LogoIcon size={36} />
          <SheetTitle className="text-lg font-bold">My Health ID</SheetTitle>
        </div>
        <SheetDescription className="sr-only">Todas as áreas do app e saída da conta.</SheetDescription>
        <nav aria-label="Menu completo" className="mt-4">
          <ul className="flex flex-col overflow-hidden rounded-2xl border border-border bg-card">
            {itens.map(item => {
              const Icon = item.icon;
              const { n, cor } = contadorDoItem(item);
              const ligado = itemEstaAtivo(item, location.pathname, location.search);
              return (
                <li key={item.href} className="border-t border-border first:border-t-0">
                  <Link
                    to={item.href}
                    onClick={() => onOpenChange(false)}
                    aria-current={ligado ? 'page' : undefined}
                    className={cn(
                      'flex min-h-14 items-center gap-3 px-4 text-base font-medium transition-colors active:bg-muted',
                      ligado ? 'bg-primary/8 text-primary' : 'text-foreground',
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
        </nav>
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
  );
}
