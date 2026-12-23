import { useState, useEffect, useLayoutEffect, useMemo, Fragment } from 'react';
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
import AppSidebar from './AppSidebar';
import MobileBottomNav from './MobileBottomNav';
import BalaoDoAssistente from './assistente/BalaoDoAssistente';
import QuickActions from './QuickActions';
import ThemeToggle from './ThemeToggle';
import NotificationCenter from './NotificationCenter';
import TrialBanner from './TrialBanner';
import AudioHealthBanner from './AudioHealthBanner';
import LogoIcon from './LogoIcon';
import MenuDoApp from './MenuDoApp';

import { ArrowLeft, ChevronLeft, ChevronRight, Menu } from 'lucide-react';
import { cn } from '@/lib/utils';
import { registrarCabecalhoComSeta, telaPedeSetaDeVoltar } from '@/lib/voltarDaTela';

interface AppLayoutProps {
  children: React.ReactNode;
  title?: string;
}

// Cada página monta o próprio AppLayout. Se o estado nascesse como "computador", o primeiro quadro de toda
// troca de página no celular sairia com o menu escuro e o conteúdo espremido, deslizando por 300 ms.
const larguraDaJanela = () => (typeof window === 'undefined' ? 1280 : window.innerWidth);

export default function AppLayout({ children }: AppLayoutProps) {
  const [collapsed, setCollapsed] = useState(() => larguraDaJanela() < 1024);
  const [isMobile, setIsMobile] = useState(() => larguraDaJanela() < 768);
  const [menuAberto, setMenuAberto] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const mostrarSetaDeVoltar = isMobile && telaPedeSetaDeVoltar(location.pathname);
  // Páginas "imersivas" (estilo app/WhatsApp): ocupam toda a altura útil, sem
  // rodapé nem respiro ocioso. O conteúdo controla a própria rolagem.
  const immersive = useMemo(() => location.pathname === '/crm', [location.pathname]);
  const breadcrumbs = useMemo(() => getProfessionalBreadcrumbs(location.pathname), [location.pathname]);

  useEffect(() => registrarCabecalhoComSeta(), []);

  const voltar = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate('/hoje');
  };

  useLayoutEffect(() => {
    let rafId: number;
    const check = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const mobile = window.innerWidth < 768;
        const tablet = window.innerWidth >= 768 && window.innerWidth < 1024;
        setIsMobile(mobile);
        if (mobile || tablet) setCollapsed(true);
      });
    };
    check();
    window.addEventListener('resize', check, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', check);
    };
  }, []);

  const sidebarCollapsed = isMobile ? true : collapsed;
  const sidebarW = isMobile ? 0 : sidebarCollapsed ? 72 : 224;

  return (
    <div className={cn('app-toque min-h-screen min-h-[100dvh] bg-background relative overflow-x-clip', immersive && 'h-[100dvh] overflow-hidden')}>
      {/* Background decoration — hidden on mobile to avoid GPU overdraw */}
      <div className="hidden md:block absolute top-0 right-0 w-[50vw] h-[50vh] bg-primary/5 rounded-full blur-[120px] -translate-y-1/2 translate-x-1/2 pointer-events-none" />
      <div className="hidden md:block absolute bottom-0 left-0 w-[30vw] h-[30vh] bg-accent/5 rounded-full blur-[100px] translate-y-1/2 -translate-x-1/2 pointer-events-none" />

      {/* Desktop sidebar — always visible */}
      {!isMobile && (
        <AppSidebar
          collapsed={sidebarCollapsed}
          onToggle={() => setCollapsed(c => !c)}
        />
      )}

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
          ...(immersive && isMobile ? { paddingBottom: 'calc(4.25rem + env(safe-area-inset-bottom))' } : {}),
        }}
      >
        {/* Header */}
        <header
          className="sticky top-0 z-20 flex h-14 md:h-16 items-center bg-background/60 backdrop-blur-md px-4 md:px-8 gap-4 border-b border-border/50"
          style={{ paddingTop: 'env(safe-area-inset-top)' }}
        >
          {isMobile ? (
            <>
              <button
                type="button"
                onClick={() => setMenuAberto(true)}
                aria-label="Abrir o menu"
                aria-haspopup="dialog"
                className="flex h-10 w-10 items-center justify-center rounded-full tap-pop"
              >
                <LogoIcon size={32} />
              </button>
              {mostrarSetaDeVoltar && (
                <button
                  type="button"
                  onClick={voltar}
                  aria-label="Voltar"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border/60 bg-card/80 text-foreground tap-pop"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
              )}
            </>
          ) : (
            <button
              onClick={() => setCollapsed(c => !c)}
              aria-label={collapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
              className="h-10 w-10 rounded-xl bg-card/80 flex items-center justify-center text-muted-foreground hover:text-primary hover:bg-primary/5 border border-border/50 transition-all hover:shadow-sm"
            >
              {collapsed
                ? <ChevronRight className="h-5 w-5" />
                : <ChevronLeft className="h-5 w-5" />
              }
            </button>
          )}
          {!isMobile && breadcrumbs.length > 0 && (
            <Breadcrumb className="min-w-0 overflow-hidden">
              <BreadcrumbList className="flex-nowrap text-sm">
                {breadcrumbs.map((crumb, i, arr) => (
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
                  isMobile ? 'pb-24' : 'pb-12 px-6 lg:px-8 pt-6',
                ),
          )}
          style={{ touchAction: 'pan-y' }}
        >
          {children}
        </main>
      </div>

      {/* Mobile bottom navigation */}
      {isMobile && <MobileBottomNav />}
      {isMobile && <MenuDoApp open={menuAberto} onOpenChange={setMenuAberto} />}

      {/* Assistente da agenda: balão no canto, por texto ou voz */}
      <BalaoDoAssistente />
    </div>
  );
}
