/** Sem `navigator.mediaDevices.getUserMedia` (navegador antigo, página sem HTTPS ou WebView sem câmera). */
export const SEM_SUPORTE_DE_CAMERA = 'SemSuporteDeCamera';

/** Frase da causa quando a câmera do app não abre. Os nomes dos erros são os do `getUserMedia`; todas as frases apontam a galeria como saída. */
export function mensagemDaCamera(erro: unknown): string {
  const nome = typeof erro === 'object' && erro !== null && 'name' in erro ? String((erro as { name: unknown }).name) : '';
  switch (nome) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'A câmera está bloqueada. Libere o acesso à câmera nas configurações do navegador ou do app, ou escolha a foto da galeria.';
    case 'NotFoundError':
      return 'Não achei uma câmera neste aparelho. Escolha a foto da galeria.';
    case 'NotReadableError':
      return 'A câmera está em uso por outro app. Feche o outro app ou escolha a foto da galeria.';
    case SEM_SUPORTE_DE_CAMERA:
      return 'Este navegador não abre a câmera pelo app. Escolha a foto da galeria.';
    default:
      return 'Não consegui abrir a câmera. Tente de novo ou escolha a foto da galeria.';
  }
}
