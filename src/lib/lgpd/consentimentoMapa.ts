// Consentimento específico para o cliente compartilhar o resumo do próprio mapa com um profissional da vitrine, junto do
// pedido de contato. É um consentimento à parte do termo do cadastro (que prevê "nova autorização específica do titular").
// Regra de redação: docs/lgpd-cuidado-interdisciplinar.md. O fundamento é o cuidado do cliente, nunca "dados para a clínica".
// A versão também está na função do banco solicitacoes_conexao_mapa_guarda (migração 20261221130000_pedido_de_contato_com_mapa.sql);
// src/test/consentimentoMapa.test.ts barra qualquer diferença entre elas.
export const CONSENTIMENTO_MAPA_VERSAO = '1.0';

export const CONSENTIMENTO_MAPA_TITULO = 'Compartilhar o seu mapa com este profissional';

export const CONSENTIMENTO_MAPA_ITENS: { titulo: string; texto: string }[] = [
  {
    titulo: 'É opcional',
    texto: 'Você pode pedir contato sem marcar nada. O pedido vale do mesmo jeito.',
  },
  {
    titulo: 'O que vai',
    texto:
      'Só o que você marcar: um resumo do seu mapa (corpo, mente, vida e contexto), os resultados dos seus questionários e as metas que você escolheu. Não vão as suas respostas uma a uma, nem o seu histórico clínico.',
  },
  {
    titulo: 'Para quê',
    texto:
      'Para este profissional entender como você está antes de responder e, se aceitar o seu pedido, cuidar de você enxergando a pessoa inteira, e não apenas a queixa.',
  },
  {
    titulo: 'Quem vê',
    texto: 'Só o profissional que recebe o seu pedido.',
  },
  {
    titulo: 'Base legal',
    texto:
      'São dados de saúde, tratados com o seu consentimento específico (LGPD, art. 11, inciso I). O mapa é uma triagem para orientar o cuidado. Não é um diagnóstico.',
  },
  {
    titulo: 'Como retirar',
    texto:
      'Você pode parar de compartilhar quando quiser, em Encontrar profissional, no pedido enviado. O resumo deixa de aparecer para o profissional. Se ele recusar o pedido, ou se você excluir a sua conta, o resumo é apagado.',
  },
];

export const CONSENTIMENTO_MAPA_CURTO =
  'Autorizo o envio, a este profissional, das partes do meu mapa que marquei acima, para que ele conheça como estou antes de responder ao meu pedido e para o meu cuidado em saúde. Posso retirar esta autorização quando quiser.';
