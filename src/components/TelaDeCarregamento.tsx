import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';

// A tela azul vale só para a abertura do app. Depois que ela sai da tela, as esperas seguintes
// (trocar de página) voltam à rodinha discreta de sempre; a folga evita trocar de azul para
// claro entre duas esperas seguidas da mesma abertura.
const FOLGA_DA_ABERTURA_MS = 800;
let abriu = false;

function Abertura() {
  useEffect(() => () => { window.setTimeout(() => { abriu = true; }, FOLGA_DA_ABERTURA_MS); }, []);
  return (
    <div className="abertura" role="status" aria-label="Carregando o My Health ID">
      <img src="/pwa-icon-512.png?v=3" width={140} height={140} alt="" />
      <div className="abertura-nome">
        <p>My Health <b>ID</b></p>
        <i className="abertura-barra" />
      </div>
    </div>
  );
}

export default function TelaDeCarregamento({ spinner = 'h-6 w-6' }: { spinner?: string }) {
  const [naAbertura] = useState(() => !abriu);
  if (naAbertura) return <Abertura />;
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <Loader2 className={`${spinner} animate-spin text-primary`} />
    </div>
  );
}
