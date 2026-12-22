// "Agora não" no cartão de questionário do Início: esconde por alguns dias, só neste aparelho (sem banco de dados).
export type CartaoAdiavel = 'responder' | 'refazer';
export type Adiados = Partial<Record<CartaoAdiavel, string>>;

export const DIAS_DE_ADIAMENTO = 7;
const DIA_MS = 24 * 60 * 60 * 1000;

const chave = (pacienteId: string) => `myid:proximo-passo-adiado:${pacienteId}`;

export function estaAdiado(adiados: Adiados, cartao: CartaoAdiavel, agora: Date): boolean {
  const ate = adiados[cartao];
  if (!ate) return false;
  const t = Date.parse(ate);
  return Number.isFinite(t) && t > agora.getTime();
}

export function lerAdiados(pacienteId: string): Adiados {
  try {
    const bruto = window.localStorage.getItem(chave(pacienteId));
    if (!bruto) return {};
    const lido = JSON.parse(bruto) as Record<string, unknown>;
    const adiados: Adiados = {};
    if (typeof lido.responder === 'string') adiados.responder = lido.responder;
    if (typeof lido.refazer === 'string') adiados.refazer = lido.refazer;
    return adiados;
  } catch {
    // Sem armazenamento (janela privada, dados bloqueados) ou valor ilegível: o cartão simplesmente volta a aparecer.
    return {};
  }
}

/** Devolve os adiamentos já com este; se o aparelho não guardar, o adiamento vale até a tela ser fechada. */
export function adiarCartao(pacienteId: string, cartao: CartaoAdiavel, agora: Date, atuais: Adiados): Adiados {
  const novos: Adiados = { ...atuais, [cartao]: new Date(agora.getTime() + DIAS_DE_ADIAMENTO * DIA_MS).toISOString() };
  try {
    window.localStorage.setItem(chave(pacienteId), JSON.stringify(novos));
  } catch {
    // Sem armazenamento: o adiamento vale só enquanto a tela estiver aberta.
  }
  return novos;
}
