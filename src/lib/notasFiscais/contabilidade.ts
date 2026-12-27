// O app não sabe qual é o regime nem o município de cada pessoa: quem decide se precisa de nota, e como emitir, é a contabilidade.
// O texto é genérico de propósito, para qualquer profissional mandar do jeito que está.
export const MENSAGEM_PARA_A_CONTABILIDADE = {
  abertura: 'Oi! Quero controlar e emitir nota fiscal de serviço da minha clínica. Pode me ajudar com estas dúvidas?',
  perguntas: [
    'Na minha cidade, a nota sai pelo emissor nacional ou pelo site da prefeitura?',
    'Qual código de serviço e qual ISS valem para o que eu faço?',
    'A nota sai no CNPJ da clínica ou de cada profissional?',
    'Emite por sessão ou na venda do pacote? E como fica o convênio?',
    'Preciso de certificado digital (e-CNPJ) para emitir?',
  ],
  fechamento: 'Posso te mandar todo mês uma planilha das cobranças para você conferir?',
} as const;

export function textoDaMensagemParaACopiar(): string {
  const { abertura, perguntas, fechamento } = MENSAGEM_PARA_A_CONTABILIDADE;
  return [
    abertura,
    perguntas.map((p, i) => `${i + 1}. ${p}`).join('\n'),
    fechamento,
  ].join('\n\n');
}
