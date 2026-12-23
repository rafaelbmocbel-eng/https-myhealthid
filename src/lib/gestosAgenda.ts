/** Tempo segurando até o toque longo valer. O anel do aviso usa o mesmo número. */
export const TOQUE_LONGO_MS = 500;

/** Toque que começa tão perto da borda é do gesto de "voltar" do celular, não da Agenda. */
export const BORDA_IGNORADA_PX = 24;
const TRAVA_DO_EIXO_PX = 10;
const FRACAO_DA_LARGURA_PARA_TROCAR = 0.25;
const DESLIZE_RAPIDO_PX_POR_MS = 0.5;
const DESLIZE_RAPIDO_MINIMO_PX = 30;

export type Eixo = 'horizontal' | 'vertical' | null;

/** Depois de 10 px de movimento, vale o lado para onde o dedo mais andou. Rolar a agenda é vertical. */
export function decidirEixo(dx: number, dy: number): Eixo {
  if (Math.abs(dx) < TRAVA_DO_EIXO_PX && Math.abs(dy) < TRAVA_DO_EIXO_PX) return null;
  return Math.abs(dx) >= Math.abs(dy) * 1.25 ? 'horizontal' : 'vertical';
}

export function comecouNaBorda(x: number, larguraDaTela: number): boolean {
  return x < BORDA_IGNORADA_PX || x > larguraDaTela - BORDA_IGNORADA_PX;
}

/**
 * 1 = vai para o próximo (dedo foi para a esquerda), -1 = volta ao anterior, 0 = a agenda
 * volta ao lugar. Troca se passou de um quarto da largura ou se foi um deslize rápido.
 */
export function decidirTroca(dx: number, larguraPx: number, duracaoMs: number): 1 | -1 | 0 {
  const distancia = Math.abs(dx);
  if (distancia === 0) return 0;
  const rapido = distancia >= DESLIZE_RAPIDO_MINIMO_PX && distancia / Math.max(1, duracaoMs) >= DESLIZE_RAPIDO_PX_POR_MS;
  if (distancia > larguraPx * FRACAO_DA_LARGURA_PARA_TROCAR || rapido) return dx < 0 ? 1 : -1;
  return 0;
}

// Onde o dedo tem outro trabalho: digitar, deslizar controle, correr a fila de alunos de uma turma.
const NAO_DESLIZA = 'input, textarea, select, [contenteditable="true"], [role="slider"], canvas, [data-sem-deslizar]';

export function alvoIgnoraDeslize(alvo: EventTarget | null): boolean {
  return alvo instanceof Element && !!alvo.closest(NAO_DESLIZA);
}

/** Janela, confirmação ou calendário aberto: o dedo é deles. */
export function haJanelaAberta(): boolean {
  return !!document.querySelector('[role="dialog"], [role="alertdialog"], [data-radix-popper-content-wrapper]');
}
