import { forwardRef, useImperativeHandle, useState } from 'react';
import { TOQUE_LONGO_MS } from '@/lib/gestosAgenda';

export interface DadosDoToqueLongo {
  x: number;
  y: number;
  rect: { left: number; top: number; width: number; height: number };
  rotulo: string;
}

export interface AvisoToqueLongoHandle {
  mostrar: (dados: DadosDoToqueLongo) => void;
  esconder: () => void;
}

const RAIO = 20;
const VOLTA = 2 * Math.PI * RAIO;

/**
 * Enquanto o dedo segura um horário vazio: o horário acende, uma etiqueta diz qual é e um anel
 * enche até o toque longo valer. Fica num componente à parte, com estado próprio, para a Agenda
 * inteira não redesenhar a cada toque.
 */
export const AvisoToqueLongo = forwardRef<AvisoToqueLongoHandle>(function AvisoToqueLongo(_, ref) {
  const [dados, setDados] = useState<DadosDoToqueLongo | null>(null);
  useImperativeHandle(ref, () => ({ mostrar: setDados, esconder: () => setDados(null) }), []);
  if (!dados) return null;

  const largura = typeof window === 'undefined' ? 390 : window.innerWidth;
  const esquerdaDaEtiqueta = Math.min(Math.max(dados.x, 70), largura - 70);
  const topoDaEtiqueta = Math.max(8, dados.y - 74);

  return (
    <div className="pointer-events-none fixed inset-0 z-[60]" aria-hidden="true" data-testid="aviso-toque-longo">
      <div
        className="absolute rounded-md border-2 border-dashed border-primary/60 bg-primary/10"
        style={{ left: dados.rect.left, top: dados.rect.top, width: dados.rect.width, height: dados.rect.height }}
      />
      <div
        className="absolute -translate-x-1/2 whitespace-nowrap rounded-full bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground shadow-lg"
        style={{ left: esquerdaDaEtiqueta, top: topoDaEtiqueta }}
      >
        Novo · {dados.rotulo}
      </div>
      <svg
        className="absolute -translate-x-1/2 -translate-y-1/2 -rotate-90"
        style={{ left: dados.x, top: dados.y, width: 52, height: 52 }}
        viewBox="0 0 52 52"
      >
        <circle cx="26" cy="26" r={RAIO} fill="none" strokeWidth="5" className="stroke-primary/20" />
        <circle
          cx="26" cy="26" r={RAIO} fill="none" strokeWidth="5" strokeLinecap="round"
          className="stroke-primary agenda-anel-encher"
          style={{ strokeDasharray: VOLTA, animationDuration: `${TOQUE_LONGO_MS}ms`, ['--volta' as string]: VOLTA }}
        />
      </svg>
    </div>
  );
});
