import { useState, useLayoutEffect, useCallback, useMemo, Fragment } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { getProfessionalBreadcrumbs } from '@/lib/breadcrumbs';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { MessageSquare, GitBranch, Zap, BarChart3 } from 'lucide-react';
import AppSidebar from './AppSidebar';
import MobileBottomNav from './MobileBottomNav';
import MobileQuickActionsFab from './MobileQuickActionsFab';
import BalaoDoAssistente from './assistente/BalaoDoAssistente';
import QuickActions from './QuickActions';
import ThemeToggle from './ThemeToggle';
import NotificationCenter from './NotificationCenter';
import TrialBanner from './TrialBanner';
import AudioHealthBanner from './AudioHealthBanner';
import AppFooter from './AppFooter';

import { ChevronLeft, ChevronRight, Menu } from 'lucide-react';
import { cn } from '@/lib/utils';
import { AnimatePresence, motion } from 'framer-motion';

interface AppLayoutProps {
  children: React.ReactNode;
  title?: string;
}

export default function AppLayout({ children }: AppLayoutProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  // Esconde o "+" de ações rápidas onde ele atrapalha: em Pacientes e no CRM/Zap
  // (o FAB cobre o campo de mensagem do chat e suas ações não servem ali).
  const hideQuickActionsFab = location.pathname.startsWith('/pacientes') || location.pathname.startsWith('/crm');
  const isHomePage = useMemo(() => location.pathname === '/hoje', [location.pathname]);
  // Páginas "imersivas" (estilo app/WhatsApp): ocupam toda a altura útil, sem
  // rodapé nem respiro ocioso. O conteúdo controla a própria rolagem.
  const immersive = useMemo(() => location.pathname === '/crm', [location.pathname]);
  const breadcrumbs = useMemo(() => getProfessionalBreadcrumbs(location.pathname), [location.pathname]);

  useLayoutEffect(() => {
    let rafId: number;
    const check = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const mobile = window.innerWidth < 768;
        const tablet = window.innerWidth >= 768 && window.innerWidth < 1024;
        setIsMobile(mobile);
        if (mobile) {
          setCollapsed(true);
          setMobileOpen(false);
        } else if (tablet) {
          setCollapsed(true);
        }
      });
    };
    check();
    window.addEventListener('resize', check, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', check);
    };
  }, []);

  const handleNavClick = useCallback(() => {
    if (isMobile) setMobileOpen(false);
  }, [isMobile]);

  const sidebarCollapsed = isMobile ? true : collapsed;
  const sidebarW = isMobile ? 0 : sidebarCollapsed ? 72 : 224;

  return (
    <div className={cn('min-h-screen min-h-[100dvh] bg-background relative', immersive && 'h-[100dvh] overflow-hidden')}>
      {/* Background decoration — hidden on mobile to avoid GPU overdraw */}
      <div className="hidden md:block absolute top-0 right-0 w-[50vw] h-[50vh] bg-primary/5 rounded-full blur-[120px] -translate-y-1/2 translate-x-1/2 pointer-events-none" />
      <div className="hidden md:block absolute bottom-0 left-0 w-[30vw] h-[30vh] bg-accent/5 rounded-full blur-[100px] translate-y-1/2 -translate-x-1/2 pointer-events-none" />

      {/* Desktop sidebar — always visible */}
      {!isMobile && (
        <AppSidebar
          collapsed={sidebarCollapsed}
          onToggle={() => setCollapsed(c => !c)}
          onNavClick={undefined}
        />
      )}

      {/* Mobile sidebar overlay */}
      <AnimatePresence>
        {isMobile && mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-black/50 z-40 backdrop-blur-sm"
              onClick={() => setMobileOpen(false)}
            />
            <motion.div
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: 'tween', duration: 0.22, ease: 'easeOut' }}
              className="fixed left-0 top-0 h-screen z-50"
            >
              <AppSidebar
                collapsed={false}
                onToggle={() => setMobileOpen(false)}
                onNavClick={handleNavClick}
              />
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Main content offset by sidebar width */}
      <div
        className={cn(
          'flex flex-col transition-[margin-left] duration-300 ease-in-out relative z-10',
          immersive ? 'h-[100dvh] overflow-hidden' : 'min-h-[100dvh]',
        )}
        style={{
          marginLeft: sidebarW,
          // Reserva o espaço da barra de navegação fixa (mobile) para o chat
          // terminar exatamente acima dela, sem sobra.
          ...(immersive && isMobile ? { paddingBottom: 'calc(3.5rem + env(safe-area-inset-bottom))' } : {}),
        }}
      >
        {/* Header */}
        <header
          className="sticky top-0 z-20 flex h-14 md:h-16 items-center bg-background/60 backdrop-blur-md px-4 md:px-8 gap-4 border-b border-border/50"
          style={{ paddingTop: 'env(safe-area-inset-top)' }}
        >
          {isMobile ? (
            <button
              onClick={() => setMobileOpen(true)}
              className="h-10 w-10 rounded-xl bg-card/80 flex items-center justify-center text-muted-foreground hover:text-primary hover:bg-primary/5 border border-border/50 transition-all hover:shadow-md active:scale-95"
            >
              <Menu className="h-5 w-5" />
            </button>
          ) : (
            <button
              onClick={() => setCollapsed(c => !c)}
              className="h-10 w-10 rounded-xl bg-card/80 flex items-center justify-center text-muted-foreground hover:text-primary hover:bg-primary/5 border border-border/50 transition-all hover:shadow-md active:scale-95"
            >
              {collapsed
                ? <ChevronRight className="h-5 w-5" />
                : <ChevronLeft className="h-5 w-5" />
              }
            </button>
          )}
          {breadcrumbs.length > 0 && (
            <Breadcrumb className="min-w-0 overflow-hidden">
              <BreadcrumbList className="flex-nowrap text-xs md:text-sm">
                {(isMobile ? breadcrumbs.slice(-2) : breadcrumbs).map((crumb, i, arr) => (
                  <Fragment key={crumb.path ?? crumb.label}>
                    {i > 0 && <BreadcrumbSeparator />}
                    <BreadcrumbItem className={i === arr.length - 1 ? 'min-w-0 truncate' : 'shrink-0'}>
                      {crumb.path ? (
                        <BreadcrumbLink asChild>
                          <Link to={crumb.path} className="truncate">{crumb.label}</Link>
                        </BreadcrumbLink>
                      ) : (
                        <BreadcrumbPage className="truncate">{crumb.label}</BreadcrumbPage>
                      )}
                    </BreadcrumbItem>
                  </Fragment>
                ))}
              </BreadcrumbList>
            </Breadcrumb>
          )}
          <div className="ml-auto flex items-center gap-1 md:gap-2">
            <NotificationCenter />
            <ThemeToggle />
            {!isMobile && <QuickActions />}
          </div>
        </header>

        <TrialBanner />
        <AudioHealthBanner />

        <main
          className={cn(
            immersive
              ? 'flex-1 min-h-0 overflow-hidden'
              : cn(
                  'flex-1 px-2 pt-3 transition-all duration-500 overflow-x-clip sm:px-4',
                  isMobile ? (isHomePage ? 'pb-4' : 'pb-24') : 'pb-12 px-6 lg:px-8 pt-6',
                ),
          )}
          style={{ touchAction: 'pan-y' }}
        >
          {children}
          {!immersive && <AppFooter />}
        </main>
      </div>

      {/* Mobile bottom navigation */}
      {isMobile && !mobileOpen && !isHomePage && <MobileBottomNav />}

      {/* Ações rápidas (FAB) no celular — no desktop elas ficam no header (QuickActions) */}
      {isMobile && !mobileOpen && !hideQuickActionsFab && <MobileQuickActionsFab />}

      {/* Assistente da agenda: balão no canto, por texto ou voz */}
      {!(isMobile && mobileOpen) && <BalaoDoAssistente acimaDoFab={isMobile && !hideQuickActionsFab} />}
    </div>
  );
}
