import { EMAIL_SUPORTE } from '@/lib/contaCliente';

/** O plano da clínica não se compra sozinho: as vagas são combinadas e liberadas à mão. */
export function linkFalarSobrePlanoClinica(nomeDoPlano: string): string {
  const assunto = `Plano ${nomeDoPlano} — quero conhecer`;
  const corpo = `Olá! Tenho interesse no plano ${nomeDoPlano} do My Health ID e queria combinar as vagas de profissional.`;
  return `mailto:${EMAIL_SUPORTE}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
}

export function linkFalarSobrePagamento(): string {
  const assunto = 'Pagamento do meu plano';
  const corpo = 'Olá! Preciso de ajuda com o pagamento do meu plano do My Health ID.';
  return `mailto:${EMAIL_SUPORTE}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
}
