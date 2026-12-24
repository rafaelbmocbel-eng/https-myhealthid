import { forwardRef, Fragment } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, User } from 'lucide-react';
import LogoIcon from '@/components/LogoIcon';
import { useAuth } from '@/contexts/AuthContext';
import { useChancelaPendentes } from '@/hooks/useChancelaPendentes';
import { useTrocasPendentes } from '@/hooks/useBonusDaEquipe';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useAgendamentoNotifications } from '@/hooks/useAgendamentoNotifications';
import { useItensDoMenu, itemEstaAtivo } from '@/hooks/useItensDoMenu';
import { useVitrineNotifications } from '@/hooks/useVitrineNotifications';

interface AppSidebarProps {
  collapsed: boolean;
  onToggle: () => void;
  onNavClick?: () => void;
}

const AppSidebar = forwardRef<HTMLElement, AppSidebarProps>(function AppSidebar({ collapsed, onToggle, onNavClick }, ref) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, profile, signOut } = useAuth();
  const { pendingCount, clearCount } = useAgendamentoNotifications();
  const { pendingCount: vitrinePending } = useVitrineNotifications();

  const chancelaPendentes = useChancelaPendentes();
  const trocasPendentes = useTrocasPendentes();
  const visibleItems = useItensDoMenu();
  const isActive = (item: Parameters<typeof itemEstaAtivo>[0]) => itemEstaAtivo(item, location.pathname, location.search);

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  return (
    <aside
      ref={ref}
      className={cn(
        'fixed left-0 top-0 h-screen z-40 flex flex-col transition-all duration-300',
        collapsed ? 'w-[72px]' : 'w-56',
      )}
      style={{
        background: 'linear-gradient(180deg, hsl(213 55% 18%) 0%, hsl(213 55% 12%) 100%)',
        boxShadow: '4px 0 30px hsl(213 55% 10% / 0.4)',
      }}
    >
      {/* Logo */}
      <div className={cn(
        "flex items-center shrink-0 px-4",
        collapsed ? "justify-center h-[72px]" : "justify-start h-20"
      )}>
        <Link to="/hoje" className="flex items-center gap-3 min-w-1 group">
          <LogoIcon size={collapsed ? 36 : 40} glow={!collapsed} className="shrink-0" />
          {!collapsed && (
            <div className="min-w-0 flex flex-col justify-center">
              <div className="text-[13px] font-bold leading-[1.1] text-white tracking-[0.15em] uppercase">
                My Health
              </div>
              <div className="text-[11px] font-bold leading-[1.1] tracking-[0.25em]" style={{ color: 'hsl(190 85% 50%)' }}>
                ID
              </div>
            </div>
          )}
        </Link>
      </div>

      {/* Nav Items */}
      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
        {visibleItems.map((item, idx) => {
          const Icon = item.icon;
          const active = isActive(item);
          const showBadge = item.hasBadge && pendingCount > 0;
          const showVitrineBadge = item.vitrineBadge && vitrinePending > 0;
          const showChancelaBadge = item.chancelaBadge && chancelaPendentes > 0;
          const showBonusBadge = item.bonusBadge && trocasPendentes > 0;
          const needsSep = item.separatorAfter && idx < visibleItems.length - 1;

          const handleClick = () => {
            onNavClick?.();
            if (item.hasBadge && active) clearCount();
          };

          const linkEl = (
            <Link
              to={item.href}
              onClick={handleClick}
              className={cn(
                'relative flex items-center gap-3 rounded-xl text-sm font-medium transition-all duration-200 group',
                collapsed ? 'justify-center h-12 w-12 mx-auto' : 'px-4 py-3 w-full',
                active
                  ? 'text-primary-foreground'
                  : 'text-white/60 hover:text-white hover:bg-white/10',
              )}
              style={active ? {
                background: 'linear-gradient(135deg, hsl(190 85% 50%), hsl(210 80% 40%))',
                color: 'hsl(213 55% 14%)',
                fontWeight: 700,
                boxShadow: '0 4px 16px hsl(190 85% 50% / 0.4)',
              } : {}}
            >
              <Icon className={cn('shrink-0', collapsed ? 'h-5 w-5' : 'h-4 w-4')} />
              {!collapsed && <span className="truncate">{item.label}</span>}
              {showBadge && (
                <span
                  className={cn(
                    'flex items-center justify-center text-[10px] font-bold rounded-full shrink-0 animate-pulse',
                    collapsed
                      ? 'absolute -top-0.5 -right-0.5 h-4 w-4 text-white'
                      : 'ml-auto h-5 min-w-5 px-1 text-white',
                  )}
                  style={{ background: 'hsl(0 85% 55%)' }}
                >
                  {pendingCount > 9 ? '9+' : pendingCount}
                </span>
              )}
              {showVitrineBadge && (
                <span
                  className={cn(
                    'flex items-center justify-center text-[10px] font-bold rounded-full shrink-0 animate-pulse',
                    collapsed
                      ? 'absolute -top-0.5 -right-0.5 h-4 w-4 text-white'
                      : 'ml-auto h-5 min-w-5 px-1 text-white',
                  )}
                  style={{ background: 'hsl(142 70% 40%)' }}
                >
                  {vitrinePending > 9 ? '9+' : vitrinePending}
                </span>
              )}
              {showChancelaBadge && (
                <span
                  className={cn(
                    'flex items-center justify-center text-[10px] font-bold rounded-full shrink-0',
                    collapsed
                      ? 'absolute -top-0.5 -right-0.5 h-4 w-4 text-white'
                      : 'ml-auto h-5 min-w-5 px-1 text-white',
                  )}
                  style={{ background: 'hsl(32 90% 50%)' }}
                  aria-label={`${chancelaPendentes} aguardando chancela`}
                >
                  {chancelaPendentes > 9 ? '9+' : chancelaPendentes}
                </span>
              )}
              {showBonusBadge && (
                <span
                  className={cn(
                    'flex items-center justify-center text-[10px] font-bold rounded-full shrink-0',
                    collapsed
                      ? 'absolute -top-0.5 -right-0.5 h-4 w-4'
                      : 'ml-auto h-5 min-w-5 px-1',
                  )}
                  style={{ background: 'hsl(42 90% 62%)', color: 'hsl(222 45% 16%)' }}
                  aria-label={`${trocasPendentes} ${trocasPendentes === 1 ? 'troca para entregar' : 'trocas para entregar'}`}
                >
                  {trocasPendentes > 9 ? '9+' : trocasPendentes}
                </span>
              )}
            </Link>
          );

          const el = collapsed ? (
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>{linkEl}</TooltipTrigger>
              <TooltipContent side="right" className="font-medium">
                {item.label}
                {showBadge && ` (${pendingCount} pendente${pendingCount > 1 ? 's' : ''})`}
                {showVitrineBadge && ` (${vitrinePending} solicitaç${vitrinePending > 1 ? 'ões' : 'ão'})`}
                {showChancelaBadge && ` (${chancelaPendentes} aguardando chancela)`}
                {showBonusBadge && ` (${trocasPendentes} ${trocasPendentes === 1 ? 'troca para entregar' : 'trocas para entregar'})`}
              </TooltipContent>
            </Tooltip>
          ) : linkEl;

          return (
            <Fragment key={item.href}>
              {el}
              {needsSep && (
                <div className="mx-2 my-2 h-px bg-white/10" aria-hidden />
              )}
            </Fragment>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="shrink-0 px-3 pb-5 space-y-1">
        {user && (
          <>
            {!collapsed && (
              <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-white/10 mb-1">
                <div
                  className="h-8 w-8 rounded-lg flex items-center justify-center shrink-0"
                  style={{ background: 'linear-gradient(135deg, hsl(190 85% 50%), hsl(210 80% 40%))' }}
                >
                  <User className="h-4 w-4" style={{ color: 'hsl(213 55% 14%)' }} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate text-white">{profile?.nome || 'Terapeuta'}</div>
                  <div className="text-[10px] text-white/50 truncate">{user.email}</div>
                </div>
              </div>
            )}
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <button
                  onClick={handleSignOut}
                  className={cn(
                    'flex items-center gap-2 w-full rounded-xl text-sm font-medium text-white/50 hover:text-red-400 hover:bg-red-500/10 transition-all duration-200',
                    collapsed ? 'justify-center h-12 w-12 mx-auto' : 'px-4 py-3',
                  )}
                >
                  <LogOut className="h-4 w-4 shrink-0" />
                  {!collapsed && <span>Sair</span>}
                </button>
              </TooltipTrigger>
              {collapsed && <TooltipContent side="right">Sair</TooltipContent>}
            </Tooltip>
          </>
        )}
        {!user && !collapsed && (
          <Link
            to="/auth"
            className="flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-medium text-white/60 hover:text-white hover:bg-white/10 transition-all"
          >
            <User className="h-4 w-4" />
            <span>Entrar</span>
          </Link>
        )}
      </div>
    </aside>
  );
});

export default AppSidebar;
