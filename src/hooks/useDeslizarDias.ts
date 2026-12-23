import { useEffect, useRef, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import {
  alvoIgnoraDeslize, comecouNaBorda, decidirEixo, decidirTroca, haJanelaAberta,
} from '@/lib/gestosAgenda';

interface Opcoes {
  /** Só liga quando a grade está na tela (não no carregamento, nem na aba Controle). */
  ativo: boolean;
  /** 1 = próximo dia/semana/mês, -1 = anterior. */
  aoTrocar: (direcao: 1 | -1) => void;
  /** Verdadeiro quando um cartão está sendo segurado ou arrastado: aí o dedo é dele. */
  bloqueado: () => boolean;
}

interface Gesto {
  x: number;
  y: number;
  inicio: number;
  naBorda: boolean;
  largura: number;
  horizontal: boolean;
  dx: number;
}

const SAIDA_MS = 140;
const ENTRADA_MS = 200;

/**
 * Deslizar a grade para os lados troca o dia (ou a semana, ou o mês) só em tela de toque.
 * A grade acompanha o dedo; se passar de um quarto da largura ou for um deslize rápido, sai
 * para o lado e o novo período entra do lado oposto. Senão, volta sozinha.
 */
export function useDeslizarDias(ref: RefObject<HTMLElement>, { ativo, aoTrocar, bloqueado }: Opcoes) {
  const aoTrocarRef = useRef(aoTrocar);
  aoTrocarRef.current = aoTrocar;
  const bloqueadoRef = useRef(bloqueado);
  bloqueadoRef.current = bloqueado;

  useEffect(() => {
    const el = ref.current;
    if (!ativo || !el || !window.matchMedia?.('(pointer: coarse)').matches) return;

    let gesto: Gesto | null = null;
    let animando = false;
    let ignorarCliqueAte = 0;
    const timers: number[] = [];

    const conteudo = () => Array.from(el.children) as HTMLElement[];
    const aplicar = (transform: string, opacidade: string, transicao: string) => {
      conteudo().forEach(c => {
        c.style.transition = transicao;
        c.style.transform = transform;
        c.style.opacity = opacidade;
      });
    };
    const limpar = () => {
      conteudo().forEach(c => {
        c.style.transition = '';
        c.style.transform = '';
        c.style.opacity = '';
        c.style.willChange = '';
      });
      el.style.overflowX = '';
      animando = false;
    };
    const reduzMovimento = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const esperar = (fn: () => void, ms: number) => { timers.push(window.setTimeout(fn, ms)); };

    const aoTocar = (e: TouchEvent) => {
      gesto = null;
      if (animando || e.touches.length !== 1) return;
      if (bloqueadoRef.current() || alvoIgnoraDeslize(e.target) || haJanelaAberta()) return;
      const t = e.touches[0];
      gesto = {
        x: t.clientX, y: t.clientY, inicio: e.timeStamp,
        naBorda: comecouNaBorda(t.clientX, window.innerWidth),
        largura: el.clientWidth || window.innerWidth, horizontal: false, dx: 0,
      };
    };

    const aoMover = (e: TouchEvent) => {
      if (!gesto) return;
      if (e.touches.length !== 1 || bloqueadoRef.current()) {
        if (gesto.horizontal) { aplicar('', '', 'transform 160ms ease-out, opacity 160ms'); esperar(limpar, 180); }
        gesto = null;
        return;
      }
      const t = e.touches[0];
      const dx = t.clientX - gesto.x;
      const dy = t.clientY - gesto.y;
      if (!gesto.horizontal) {
        const eixo = decidirEixo(dx, dy);
        if (!eixo) return;
        if (eixo === 'vertical' || gesto.naBorda) { gesto = null; return; }
        gesto.horizontal = true;
        el.style.overflowX = 'hidden';
        conteudo().forEach(c => { c.style.willChange = 'transform'; });
      }
      gesto.dx = dx;
      if (e.cancelable) e.preventDefault();
      const fracao = Math.min(Math.abs(dx) / gesto.largura, 1);
      aplicar(`translateX(${dx}px)`, String(1 - fracao * 0.45), 'none');
    };

    const aoSoltar = (e: TouchEvent) => {
      const g = gesto;
      gesto = null;
      if (!g || !g.horizontal) return;
      const toque = e.changedTouches?.[0];
      const dx = toque ? toque.clientX - g.x : g.dx;
      const troca = decidirTroca(dx, g.largura, e.timeStamp - g.inicio);
      ignorarCliqueAte = performance.now() + 400;

      if (troca === 0) {
        if (reduzMovimento()) { limpar(); return; }
        animando = true;
        aplicar('', '', 'transform 200ms cubic-bezier(.2,.8,.2,1), opacity 200ms');
        esperar(limpar, 220);
        return;
      }
      if (reduzMovimento()) {
        flushSync(() => aoTrocarRef.current(troca));
        limpar();
        return;
      }
      animando = true;
      aplicar(`translateX(${-troca * g.largura}px)`, '0', `transform ${SAIDA_MS}ms ease-in, opacity ${SAIDA_MS}ms ease-in`);
      esperar(() => {
        flushSync(() => aoTrocarRef.current(troca));
        aplicar(`translateX(${troca * g.largura * 0.3}px)`, '0.3', 'none');
        void el.offsetWidth;
        aplicar('', '', `transform ${ENTRADA_MS}ms ease-out, opacity ${ENTRADA_MS}ms ease-out`);
        esperar(limpar, ENTRADA_MS + 30);
      }, SAIDA_MS + 10);
    };

    const aoCancelar = () => {
      const g = gesto;
      gesto = null;
      if (g?.horizontal) { animando = true; aplicar('', '', 'transform 200ms ease-out, opacity 200ms'); esperar(limpar, 220); }
    };

    // Depois de deslizar, o navegador pode soltar um clique no horário embaixo do dedo.
    const barrarClique = (e: MouseEvent) => {
      if (performance.now() < ignorarCliqueAte) { e.stopPropagation(); e.preventDefault(); }
    };

    el.addEventListener('touchstart', aoTocar, { passive: true });
    el.addEventListener('touchmove', aoMover, { passive: false });
    el.addEventListener('touchend', aoSoltar);
    el.addEventListener('touchcancel', aoCancelar);
    el.addEventListener('click', barrarClique, true);
    return () => {
      el.removeEventListener('touchstart', aoTocar);
      el.removeEventListener('touchmove', aoMover);
      el.removeEventListener('touchend', aoSoltar);
      el.removeEventListener('touchcancel', aoCancelar);
      el.removeEventListener('click', barrarClique, true);
      timers.forEach(t => window.clearTimeout(t));
      limpar();
    };
  }, [ref, ativo]);
}
