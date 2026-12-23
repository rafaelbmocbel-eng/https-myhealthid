import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowDown, Check, Loader2 } from 'lucide-react';
import { useHaptics } from '@/hooks/useHaptics';
import { cn } from '@/lib/utils';

const LIMITE = 64;
const MAXIMO = 96;
const RESISTENCIA = 0.5;
const INICIO_DO_GESTO = 10;
const ESPERA_MAXIMA_MS = 8000;
const ESPERA_MINIMA_MS = 600;

// Áreas em que o dedo tem outro trabalho: digitar, deslizar controle, arrastar atendimento.
const NAO_PUXA = 'input, textarea, select, [contenteditable="true"], [role="slider"], [role="dialog"], [data-sem-puxar], canvas';

type Fase = 'parado' | 'puxando' | 'atualizando' | 'feito';

interface Props {
  /** Trabalho extra além de buscar de novo tudo o que está na tela. */
  aoAtualizar?: () => unknown;
}

function podeComecar(alvo: EventTarget | null): boolean {
  if (document.querySelector('[role="dialog"]')) return false;
  let el = alvo instanceof Element ? alvo : null;
  if (el?.closest(NAO_PUXA)) return false;
  for (; el; el = el.parentElement) {
    if (el.scrollTop > 0) return false;
  }
  return window.scrollY <= 0;
}

/** Puxar a tela para baixo, já no topo, busca tudo de novo. Só em tela de toque. */
export function PuxarParaAtualizar({ aoAtualizar }: Props) {
  const qc = useQueryClient();
  const { vibrate } = useHaptics();
  const [fase, setFase] = useState<Fase>('parado');
  const [deslocamento, setDeslocamento] = useState(0);
  const [pronto, setPronto] = useState(false);

  const aoAtualizarRef = useRef(aoAtualizar);
  aoAtualizarRef.current = aoAtualizar;
  const vibrarRef = useRef(vibrate);
  vibrarRef.current = vibrate;
  const qcRef = useRef(qc);
  qcRef.current = qc;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia?.('(pointer: coarse)').matches) return;

    let inicio: { x: number; y: number } | null = null;
    let ativo = false;
    let posicao = 0;
    let ocupado = false;
    let tempoDoFim: ReturnType<typeof setTimeout> | null = null;

    const zerar = () => {
      inicio = null;
      ativo = false;
      posicao = 0;
    };

    const atualizar = async () => {
      ocupado = true;
      vibrarRef.current('tick');
      setPronto(false);
      setDeslocamento(LIMITE);
      setFase('atualizando');
      const busca = Promise.allSettled([
        qcRef.current.refetchQueries({ type: 'active' }),
        Promise.resolve(aoAtualizarRef.current?.()),
      ]);
      const espera = (ms: number) => new Promise<void>(ok => setTimeout(ok, ms));
      await Promise.race([Promise.all([busca, espera(ESPERA_MINIMA_MS)]), espera(ESPERA_MAXIMA_MS)]);
      setFase('feito');
      setDeslocamento(LIMITE);
      tempoDoFim = setTimeout(() => {
        setFase('parado');
        setDeslocamento(0);
        ocupado = false;
      }, 500);
    };

    const aoTocar = (e: TouchEvent) => {
      if (ocupado || e.touches.length !== 1 || !podeComecar(e.target)) return;
      inicio = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };

    const aoMover = (e: TouchEvent) => {
      if (!inicio) return;
      if (e.touches.length !== 1 || e.defaultPrevented) {
        if (ativo) { setFase('parado'); setDeslocamento(0); setPronto(false); }
        zerar();
        return;
      }
      const dy = e.touches[0].clientY - inicio.y;
      const dx = e.touches[0].clientX - inicio.x;
      if (!ativo) {
        if (dy < 0 || (Math.abs(dx) > INICIO_DO_GESTO && Math.abs(dx) > dy)) { zerar(); return; }
        if (dy < INICIO_DO_GESTO) return;
        ativo = true;
        setFase('puxando');
      }
      posicao = Math.min(MAXIMO, (dy - INICIO_DO_GESTO) * RESISTENCIA);
      setDeslocamento(posicao);
      setPronto(posicao >= LIMITE);
      if (e.cancelable) e.preventDefault();
    };

    const aoSoltar = () => {
      if (!inicio) return;
      const passou = ativo && posicao >= LIMITE;
      const estavaAtivo = ativo;
      zerar();
      if (passou) { void atualizar(); return; }
      if (estavaAtivo) { setFase('parado'); setDeslocamento(0); setPronto(false); }
    };

    document.addEventListener('touchstart', aoTocar, { passive: true });
    document.addEventListener('touchmove', aoMover, { passive: false });
    document.addEventListener('touchend', aoSoltar);
    document.addEventListener('touchcancel', aoSoltar);
    return () => {
      document.removeEventListener('touchstart', aoTocar);
      document.removeEventListener('touchmove', aoMover);
      document.removeEventListener('touchend', aoSoltar);
      document.removeEventListener('touchcancel', aoSoltar);
      if (tempoDoFim) clearTimeout(tempoDoFim);
    };
  }, []);

  if (fase === 'parado') return null;

  const arrastando = fase === 'puxando';
  return (
    <div className="pointer-events-none fixed inset-x-0 top-14 z-30 flex justify-center md:top-16" data-testid="puxar-indicador">
      <div
        role="status"
        className="grid h-9 w-9 place-items-center rounded-full border border-border bg-background text-primary shadow-lg"
        style={{
          transform: `translateY(${deslocamento - 44}px)`,
          opacity: Math.min(1, deslocamento / 28),
          transition: arrastando ? 'none' : 'transform 200ms ease, opacity 200ms ease',
        }}
      >
        {fase === 'atualizando' && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
        {fase === 'feito' && <Check className="h-5 w-5 text-emerald-600" aria-hidden />}
        {arrastando && <ArrowDown className={cn('h-5 w-5 transition-transform duration-150', pronto && 'rotate-180')} aria-hidden />}
        <span className="sr-only">
          {fase === 'atualizando' ? 'Atualizando' : fase === 'feito' ? 'Atualizado' : pronto ? 'Solte para atualizar' : 'Continue puxando'}
        </span>
      </div>
    </div>
  );
}
