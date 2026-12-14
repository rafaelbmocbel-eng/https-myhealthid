import { forwardRef, Fragment } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useClinicaContext } from '@/hooks/useClinicaContext';
import {
  CalendarDays, Users,
  Settings, LogOut, User, MessageCircle,
  Sun, DollarSign, Store, Dumbbell, ClipboardList, TrendingUp, LayoutGrid, ShoppingCart, ShieldCheck, Building2, type LucideIcon,
} from 'lucide-react';
import LogoIcon from '@/components/LogoIcon';
import { useAuth } from '@/contexts/AuthContext';
import { useIsSuperAdmin } from '@/hooks/useIsSuperAdmin';
import { useEquipeCientifica } from '@/hooks/useEquipeCientifica';
import { useChancelaPendentes } from '@/hooks/useChancelaPendentes';
import { ROTA_CHANCELA } from '@/lib/chancela';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useAgendamentoNotifications } from '@/hooks/useAgendamentoNotifications';
import { useServicosAtivos } from '@/hooks/useServicosAtivos';
import { usePlanoAtivo, temAcessoModulo } from '@/hooks/usePlanoAtivo';
import { useVitrineNotifications } from '@/hooks/useVitrineNotifications';

type ServiceKey = 'eventos';

// UMA home só: "Hoje". O painel clínico completo (/inicio-app) é alcançado
// pelos tiles da própria Hoje — não concorre mais no menu.
const NAV_ITEMS: { label: string; href: string; icon: LucideIcon; hasBadge?: boolean; vitrineBadge?: boolean; chancelaBadge?: boolean; serviceKey?: ServiceKey; modulo?: string; separatorAfter?: boolean; match?: string; queryFlag?: string; queryExclude?: string }[] = [
  { label: 'Hoje', href: '/hoje', icon: Sun },
  { label: 'Agenda', href: '/agenda', icon: CalendarDays, hasBadge: true, modulo: 'agenda' },
  // Pacientes só fica ativo quando NÃO está na sub-aba financeira (senão colidia
  // com o item "Financeiro", que abre /pacientes?tab=financeiro).
  { label: 'Pacientes', href: '/pacientes', icon: Users, modulo: 'pacientes', queryExclude: 'tab=financeiro' },
  { label: 'Exercícios', href: '/exercicios', icon: Dumbbell },
  { label: 'Aplicações', href: '/aplicacoes', icon: LayoutGrid, modulo: 'aplicacoes' },
  // Zap navega pra /crm/inbox (redireciona pra /crm?tab=inbox → pathname /crm).
  { label: 'Zap', href: '/crm/inbox', icon: MessageCircle, separatorAfter: true, modulo: 'crm', match: '/crm' },
  { label: 'Financeiro', href: '/pacientes?tab=financeiro', icon: DollarSign, modulo: 'financeiro_avancado', match: '/pacientes', queryFlag: 'tab=financeiro' },
  { label: 'Minhas vendas', href: '/minhas-vendas', icon: ShoppingCart },
  // Aparece para quem tem o plano Clínica e para quem já é da equipe de uma clínica (sem plano próprio).
  { label: 'Minha clínica', href: '/clinica', icon: Building2, modulo: 'multi_profissional' },
  { label: 'Controle CASSI', href: '/controle-cassi', icon: ClipboardList },
  { label: 'Vitrine', href: '/vitrine', icon: Store, vitrineBadge: true, separatorAfter: true, modulo: 'funil_vendas' },
  { label: 'Configurações', href: '/configuracoes', icon: Settings },
];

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
  const { servicos } = useServicosAtivos();
  const { pendingCount: vitrinePending } = useVitrineNotifications();

  const isSuperAdmin = useIsSuperAdmin();
  const { ehEquipe } = useEquipeCientifica();
  const chancelaPendentes = useChancelaPendentes();
  const { data: plano } = usePlanoAtivo();
  const { contexto: contextoClinica } = useClinicaContext();
  const itensDoPlano = NAV_ITEMS.filter(item =>
    (!item.serviceKey || servicos[item.serviceKey]) &&
    // Esconde funcionalidades que o plano do usuário não libera (gating).
    (!item.modulo || isSuperAdmin || temAcessoModulo(plano, item.modulo) || (item.href === '/clinica' && !!contextoClinica))
  );
  // Fila de chancela: só a equipe científica MyHealthID vê; entra antes de "Configurações".
  const itemChancela: typeof NAV_ITEMS[number] = { label: 'Chancela', href: ROTA_CHANCELA, icon: ShieldCheck, chancelaBadge: true };
  const idxConfig = itensDoPlano.findIndex(item => item.href === '/configuracoes');
  const posicaoChancela = idxConfig < 0 ? itensDoPlano.length : idxConfig;
  const comChancela = ehEquipe
    ? [...itensDoPlano.slice(0, posicaoChancela), itemChancela, ...itensDoPlano.slice(posicaoChancela)]
    : itensDoPlano;
  const visibleItems = [
    ...comChancela,
    // Painel administrativo (vendas/uso) — só o dono do produto vê.
    ...(isSuperAdmin ? [{ label: 'Admin', href: '/admin', icon: TrendingUp } as typeof NAV_ITEMS[number]] : []),
  ];

  const isActive = (item: { href: string; match?: string; queryFlag?: string; queryExclude?: string }) => {
    const base = item.match ?? item.href;
    const pathOk = base === '/' ? location.pathname === '/' : location.pathname.startsWith(base);
    if (!pathOk) return false;
    if (item.queryFlag && !location.search.includes(item.queryFlag)) return false;
    if (item.queryExclude && location.search.includes(item.queryExclude)) return false;
    return true;
  };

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
