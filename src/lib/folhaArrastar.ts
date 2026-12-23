import type { PointerEvent as PointerEventReact } from 'react';

// Folha que sobe de baixo (formulários do profissional no celular): arrastar a
// alça ou o título para baixo fecha. Só toque e caneta; com mouse nada acontece.
export const DISTANCIA_PARA_FECHAR_PX = 110;
const DISTANCIA_MINIMA_RAPIDO_PX = 40;
const VELOCIDADE_RAPIDA_PX_POR_MS = 0.5;
const LARGURA_MAXIMA_FOLHA_PX = 639;
const ESPERA_RESPOSTA_DO_FECHAR_MS = 120;
const DURACAO_VOLTA_MS = 220;

export function decidirFechar(distanciaPx: number, duracaoMs: number): boolean {
  if (distanciaPx >= DISTANCIA_PARA_FECHAR_PX) return true;
  return distanciaPx >= DISTANCIA_MINIMA_RAPIDO_PX && duracaoMs > 0 && distanciaPx / duracaoMs >= VELOCIDADE_RAPIDA_PX_POR_MS;
}

export function folhaAtiva(dialogo: HTMLElement | null): boolean {
  if (!dialogo || !dialogo.hasAttribute('data-folha') || dialogo.hasAttribute('data-padding-proprio')) return false;
  if (!document.body.classList.contains('app-profissional')) return false;
  return window.matchMedia(`(max-width: ${LARGURA_MAXIMA_FOLHA_PX}px)`).matches;
}

const CONTROLES = 'button, a, input, textarea, select, label, [role="button"], [role="combobox"], [contenteditable="true"]';

export function iniciarArrasto(evento: PointerEventReact<HTMLElement>): void {
  if (evento.pointerType === 'mouse' || !evento.isPrimary) return;
  const pega = evento.currentTarget;
  const dialogo = pega.closest<HTMLElement>('[data-folha]');
  if (!dialogo || !folhaAtiva(dialogo)) return;
  if ((evento.target as HTMLElement).closest(CONTROLES)) return;

  const inicioY = evento.clientY;
  const inicioMs = evento.timeStamp;
  const rolagemInicial = dialogo.scrollTop;
  const idDoToque = evento.pointerId;
  let distancia = 0;

  pega.setPointerCapture(idDoToque);
  dialogo.style.transition = 'none';

  const voltar = () => {
    dialogo.style.transition = `transform ${DURACAO_VOLTA_MS}ms ease-out`;
    dialogo.style.transform = '';
    window.setTimeout(() => {
      dialogo.style.transition = '';
    }, DURACAO_VOLTA_MS);
  };

  const mover = (e: PointerEvent) => {
    const delta = e.clientY - inicioY;
    if (delta >= 0) {
      distancia = delta;
      dialogo.style.transform = `translateY(${delta}px)`;
      return;
    }
    // Para cima o gesto vira rolagem, porque a alça e o título bloqueiam a rolagem nativa.
    distancia = 0;
    dialogo.style.transform = '';
    dialogo.scrollTop = rolagemInicial - delta;
  };

  const terminar = (e: PointerEvent) => {
    pega.removeEventListener('pointermove', mover);
    pega.removeEventListener('pointerup', terminar);
    pega.removeEventListener('pointercancel', terminar);
    if (pega.hasPointerCapture(idDoToque)) pega.releasePointerCapture(idDoToque);

    if (e.type !== 'pointercancel' && decidirFechar(distancia, e.timeStamp - inicioMs)) {
      // O X passa pela mesma regra de qualquer fechamento (por exemplo, "descartar alterações?").
      // A animação de saída parte da posição em que o dedo soltou.
      dialogo.querySelector<HTMLButtonElement>('button[aria-label="Fechar"]')?.click();
      window.setTimeout(() => {
        if (dialogo.isConnected && dialogo.getAttribute('data-state') === 'open') voltar();
      }, ESPERA_RESPOSTA_DO_FECHAR_MS);
      return;
    }
    voltar();
  };

  pega.addEventListener('pointermove', mover);
  pega.addEventListener('pointerup', terminar);
  pega.addEventListener('pointercancel', terminar);
}
