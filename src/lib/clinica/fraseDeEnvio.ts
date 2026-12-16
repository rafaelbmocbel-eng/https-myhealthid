// A frase que encerra o pedido falado ("por favor, faça isso"): ao ouvir isso no fim da fala, o assistente para de gravar e envia o pedido
// sem a pessoa tocar em botão. A frase só vale no FIM: dita no meio de um pedido, ela é parte do pedido.
const SEPARADORES = String.raw`[^\p{L}\p{N}]`;
const VERBO = String.raw`(?:fa[cç]a|faz|pode\s+fazer)\s+isso`;
const FRASE = String.raw`(?:por\s+favor[\s,;:.!?-]*${VERBO}|${VERBO}[\s,;:.!?-]*por\s+favor)`;
// O grupo 1 é o que vem antes da frase (início do texto ou um separador); o fim aceita só pontuação e espaços.
const NO_FIM = new RegExp(`(^|${SEPARADORES})${FRASE}${SEPARADORES}*$`, 'iu');

export const FRASE_DE_ENVIO_EXEMPLO = 'por favor, faça isso';

export function temFraseDeEnvio(texto: string): boolean {
  return NO_FIM.test(texto);
}

/** O pedido sem a frase final. Sem a frase, devolve o texto como veio (só sem as sobras de espaço). */
export function semFraseDeEnvio(texto: string): string {
  const t = texto.trim();
  const m = NO_FIM.exec(t);
  if (!m) return t;
  return t.slice(0, m.index).replace(/[\s,;:-]+$/u, '').trim();
}
