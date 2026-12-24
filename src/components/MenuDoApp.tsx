import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { useAgendamentoNotifications } from '@/hooks/useAgendamentoNotifications';
import { useVitrineNotifications } from '@/hooks/useVitrineNotifications';
import { useChancelaPendentes } from '@/hooks/useChancelaPendentes';
import { useTrocasPendentes } from '@/hooks/useBonusDaEquipe';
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
  const trocasPendentes = useTrocasPendentes();
  const itens = useItensDoMenu();

  const contadorDoItem = (item: ItemDoMenu) => {
    if (item.hasBadge) return { n: agendaPendente, cor: 'hsl(0 85% 55%)', texto: '#fff' };
    if (item.vitrineBadge) return { n: vitrinePendente, cor: 'hsl(142 70% 40%)', texto: '#fff' };
    if (item.chancelaBadge) return { n: chancelaPendentes, cor: 'hsl(32 90% 50%)', texto: '#fff' };
    if (item.bonusBadge) return { n: trocasPendentes, cor: 'hsl(42 90% 62%)', texto: 'hsl(222 45% 16%)' };
    return { n: 0, cor: '', texto: '' };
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
        className="md:hidden w-[88vw] max-w-sm overflow-y-auto border-0 p-0 text-white [&>button:last-child]:border-white/20 [&>button:last-child]:bg-white/10 [&>button:last-child]:text-white [&>button:last-child]:hover:bg-white/20"
        style={{
          background: 'linear-gradient(180deg, hsl(213 55% 18%) 0%, hsl(213 55% 12%) 100%)',
          boxShadow: '4px 0 30px hsl(213 55% 10% / 0.4)',
        }}
      >
        <div className="flex min-h-full flex-col px-4 pt-5" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 1rem)' }}>
          <div className="flex items-center gap-3 px-2 pr-12">
            <LogoIcon size={36} glow />
            <SheetTitle className="text-lg font-bold tracking-tight text-white">My Health ID</SheetTitle>
          </div>
          <SheetDescription className="sr-only">Todas as áreas do app e saída da conta.</SheetDescription>
          <nav aria-label="Menu completo" className="mt-6">
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {itens.map(item => {
                const Icon = item.icon;
                const { n, cor, texto } = contadorDoItem(item);
                const ligado = itemEstaAtivo(item, location.pathname, location.search);
                return (
                  <li key={item.href}>
                    <Link
                      to={item.href}
                      onClick={() => onOpenChange(false)}
                      aria-current={ligado ? 'page' : undefined}
                      className={cn(
                        'relative flex min-h-12 items-center gap-3 rounded-xl px-4 text-[15px] transition-colors',
                        ligado
                          ? 'bg-white/[0.12] font-semibold text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)] before:absolute before:bottom-2.5 before:left-0 before:top-2.5 before:w-[3px] before:rounded-full before:bg-[hsl(190_85%_55%)]'
                          : 'font-medium text-white/70 active:bg-white/10',
                      )}
                    >
                      <Icon className={cn('h-[18px] w-[18px] shrink-0', ligado ? 'text-[hsl(190_85%_60%)]' : 'text-white/55')} />
                      <span className="flex-1">{item.label}</span>
                      {n > 0 && (
                        <span className="flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold" style={{ background: cor, color: texto }}>
                          {n > 9 ? '9+' : n}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <div className="mt-auto pt-5">
            <div className="mb-2 h-px bg-white/10" aria-hidden />
            <button
              type="button"
              onClick={sair}
              className="flex min-h-12 w-full items-center gap-3 rounded-xl px-4 text-[15px] font-medium text-white/60 transition-colors active:bg-red-500/15 active:text-red-300"
            >
              <LogOut className="h-[18px] w-[18px] shrink-0" />
              Sair da conta
            </button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
