import { useNavigate, useLocation } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useIsMobile } from '@/hooks/use-mobile';
import { telaPedeSetaDeVoltar, useHaCabecalhoComSeta } from '@/lib/voltarDaTela';

/**
 * Seta flutuante de voltar para as telas de celular que não têm o cabeçalho do app
 * (páginas públicas). Nas telas do profissional a seta fica dentro do cabeçalho (AppLayout).
 * Volta no histórico, como o gesto de voltar do sistema.
 */
export default function GlobalBackButton() {
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();
  const haCabecalhoComSeta = useHaCabecalhoComSeta();

  if (!isMobile) return null;
  if (haCabecalhoComSeta) return null;
  if (!telaPedeSetaDeVoltar(location.pathname)) return null;
  if (typeof window !== 'undefined' && window.history.length <= 1) return null;

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  return (
    <button
      type="button"
      onClick={handleBack}
      aria-label="Voltar"
      className="md:hidden fixed left-3 z-40 flex items-center justify-center h-10 w-10 rounded-full bg-card/90 backdrop-blur-sm border border-border shadow-md text-foreground active:scale-95 transition-transform"
      style={{ top: 'calc(env(safe-area-inset-top, 0px) + 0.75rem)' }}
    >
      <ArrowLeft className="h-5 w-5" />
    </button>
  );
}
