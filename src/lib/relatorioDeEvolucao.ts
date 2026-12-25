// Entrega do "Relatório de evolução do mês" (benefício do cartão): regras e textos, sem tela.

export const CHAVE_DO_RELATORIO = 'relatorio';

/** A evolução é a diferença entre avaliações, então com uma só não há o que mostrar. */
export const MINIMO_DE_AVALIACOES = 2;

export function relatorioPodeSerMontado(avaliacoes: number): boolean {
  return avaliacoes >= MINIMO_DE_AVALIACOES;
}

export function textoDasAvaliacoes(avaliacoes: number): string {
  return `${avaliacoes} ${avaliacoes === 1 ? 'avaliação' : 'avaliações'} do MyID`;
}

export function avisoDeAvaliacoesInsuficientes(avaliacoes: number): string {
  const tem = avaliacoes === 0 ? 'não tem avaliação do MyID' : `tem só ${textoDasAvaliacoes(avaliacoes)}`;
  return `Este cliente ${tem}. O relatório mostra a evolução entre avaliações, então precisa de pelo menos ${MINIMO_DE_AVALIACOES}.`;
}

/** WhatsApp pede o número com DDI; quando vem só DDD + número, entra o 55 do Brasil. */
export function foneParaWhatsapp(telefone: string): string {
  const digitos = telefone.replace(/\D/g, '');
  if (digitos.length >= 12) return digitos;
  return digitos.length >= 10 ? `55${digitos}` : digitos;
}

export function foneServeParaWhatsapp(fone: string): boolean {
  return fone.length >= 12;
}

export function primeiroNomeDoCliente(nome: string): string {
  const primeiro = nome.trim().split(/\s+/)[0] ?? '';
  return primeiro ? `${primeiro.charAt(0).toLocaleUpperCase('pt-BR')}${primeiro.slice(1).toLocaleLowerCase('pt-BR')}` : '';
}

function comInicialMinuscula(texto: string): string {
  return `${texto.charAt(0).toLocaleLowerCase('pt-BR')}${texto.slice(1)}`;
}

/** "Entregar o relatório de evolução de dezembro" (ou "Reenviar ..."). */
export function tituloDaEntrega(tituloDoRelatorio: string, reenvio: boolean): string {
  return `${reenvio ? 'Reenviar' : 'Entregar'} o ${comInicialMinuscula(tituloDoRelatorio)}`;
}

/** Texto que acompanha o PDF. Sem dado de saúde: só o nome e o aviso de que o relatório está pronto. */
export function mensagemDoRelatorio(nomeDoCliente: string, tituloDoRelatorio: string): string {
  const primeiro = primeiroNomeDoCliente(nomeDoCliente);
  const abertura = primeiro ? `Oi, ${primeiro}! 💙` : 'Oi! 💙';
  return `${abertura} O seu ${comInicialMinuscula(tituloDoRelatorio)} está pronto. Segue em PDF.`;
}

/** Nome do arquivo que chega ao cliente: sem acento nem espaço e sem o nome dele. */
export function nomeDoArquivoDoRelatorio(tituloDoRelatorio: string): string {
  const base = tituloDoRelatorio
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return `${base || 'Relatorio_de_evolucao'}.pdf`;
}

/** Motivo do envio recusado, em palavras de quem usa. O texto cru do servidor fica só no console. */
export function motivoDoEnvioRecusado(motivoDoServidor: string): string {
  if (/credenciais|n[ãa]o configurad/i.test(motivoDoServidor)) {
    return 'O WhatsApp da clínica ainda não está ligado nas configurações.';
  }
  return 'O WhatsApp não aceitou o envio agora.';
}
