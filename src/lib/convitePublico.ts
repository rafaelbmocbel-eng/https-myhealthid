export type TipoDeConvite = 'amigo' | 'familiar';

export interface ConviteRecebido {
  codigo: string;
  tipo: TipoDeConvite;
  primeiroNome: string;
  bonus: number;
}

export interface RespostaDoConvite {
  valido: boolean;
  primeiro_nome?: string;
  slug?: string;
  bonus_convidado?: number;
}

export function tipoDoLink(busca: string): TipoDeConvite {
  return new URLSearchParams(busca).get('t') === 'familiar' ? 'familiar' : 'amigo';
}

export function codigoDoLink(bruto: string | undefined): string {
  return (bruto ?? '').trim().toUpperCase().slice(0, 12);
}

export function conviteDaResposta(
  resposta: RespostaDoConvite | null | undefined,
  codigo: string,
  tipo: TipoDeConvite,
): { convite: ConviteRecebido; slug: string } | null {
  if (!resposta || resposta.valido !== true || !resposta.slug || !resposta.primeiro_nome) return null;
  return {
    slug: resposta.slug,
    convite: {
      codigo,
      tipo,
      primeiroNome: resposta.primeiro_nome,
      bonus: Math.max(0, Math.round(resposta.bonus_convidado ?? 0)),
    },
  };
}

export function corpoDoConvite(convite: ConviteRecebido, nomeVisivel: boolean) {
  return { codigo: convite.codigo, tipo: convite.tipo, avisar: nomeVisivel };
}

export function textoDoNomeVisivel(primeiroNome: string): string {
  return `Quero que ${primeiroNome} veja o meu primeiro nome na lista de convidados. (opcional)`;
}

export function textoDoBonus(bonus: number): string {
  if (bonus <= 0) return 'Você entra pelo convite e cuida da saúde com a nossa equipe.';
  return `Você ganha ${bonus} bônus depois da sua primeira sessão.`;
}
