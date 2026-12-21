// Acolhimento para quando o cliente responde algo diferente de "nenhuma vez" ao item 9 do PHQ-9
// (pensamentos sobre morrer ou se machucar). Texto proposto e aprovado pelo Rafael em 21/12/2026 numa tela de exemplo.
// Regras de redação: acolher sem alarme, sem diagnóstico, sem marcar gênero e dar caminhos concretos.
// O mesmo bloco de ajuda (CVV, SAMU, CAPS/UPA) serve para os avisos de urgência dos outros questionários.
export const CVV_TELEFONE = '188';
export const SAMU_TELEFONE = '192';
export const CAMINHO_PSICOLOGIA = '/paciente/profissionais?categoria=Psicologia';

export type RespostaItem9 = 0 | 1 | 2 | 3;

export function respostaItem9Valida(resposta: unknown): resposta is RespostaItem9 {
  return typeof resposta === 'number' && Number.isInteger(resposta) && resposta >= 0 && resposta <= 3;
}

export function precisaAcolhimento(resposta: unknown): boolean {
  return respostaItem9Valida(resposta) && resposta > 0;
}

// "Mais da metade dos dias" (2) ou "quase todos os dias" (3).
export function acolhimentoReforcado(resposta: unknown): boolean {
  return respostaItem9Valida(resposta) && resposta >= 2;
}

export const ACOLHIMENTO_ITEM9 = {
  titulo: 'Agradecemos por você ter contado isso',
  abertura:
    'Você marcou que, nas últimas duas semanas, teve pensamentos de que seria melhor morrer ou de se machucar. Isso pesa, e foi importante você ter dito.',
  limite:
    'Este questionário não é um diagnóstico e não diz o que vai acontecer. Mas você não precisa passar por isso sem apoio.',
  reforco: 'Como esses pensamentos têm aparecido com frequência, vale procurar um profissional de saúde ainda esta semana.',
  subtitulo: 'O que você pode fazer agora',
  confianca: 'Conversar hoje com alguém de confiança e contar como você está.',
  cvvAntes: 'Ligar para o CVV, no ',
  cvvDepois: '. É gratuito, atende 24 horas e também tem chat e e-mail em cvv.org.br.',
  servico: 'Procurar um serviço de saúde: um CAPS ou uma UPA 24 horas.',
  urgenteAntes: 'Se você sentir que pode se machucar agora, ligue ',
  urgenteDepois: ' (SAMU) ou vá à UPA mais próxima. Se puder, peça para alguém ficar com você.',
  botaoCvv: `Ligar para o CVV (${CVV_TELEFONE})`,
  botaoProfissional: 'Encontrar um profissional',
  botaoContinuar: 'Continuar',
} as const;
