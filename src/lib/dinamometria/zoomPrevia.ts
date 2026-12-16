export const ZOOM_MIN = 1;
export const ZOOM_MAX = 4;
const PASSO = 0.25;
export const limitarZoom = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
// Próximo degrau de 25% (para cima ou para baixo), mesmo vindo de um zoom quebrado feito com os dedos.
export const proximoZoom = (z: number, dir: 1 | -1) => limitarZoom(dir > 0 ? Math.floor(z / PASSO + 1e-6) * PASSO + PASSO : Math.ceil(z / PASSO - 1e-6) * PASSO - PASSO);
// Posição de rolagem que mantém o mesmo ponto da página sob o dedo (ou no centro) quando o zoom muda de `de` para `para`.
export const rolagemAposZoom = (rolagem: number, ponto: number, de: number, para: number) => (rolagem + ponto) * (para / de) - ponto;
