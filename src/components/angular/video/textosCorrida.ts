import { trechoMaximoS } from '@/lib/angular/analiseVideo/tempo';
import { TAXA_MINIMA_DO_TEMPO_DE_CONTATO_FPS } from '@/lib/angular/movimento/protocolos';
import { PASSADAS_A_GRAVAR_POR_PE_NA_CORRIDA, TAXA_A_GRAVAR_NA_CORRIDA_FPS } from '@/lib/angular/video/modelos';

// Os pedidos de gravação repetem o que `modelos.ts` (gesto "corrida") e o protocolo do laudo já dizem, em frases curtas; os números (passadas, quadros por segundo, trecho) vêm de lá.
export const PARA_GRAVAR_A_CORRIDA = [
  'Câmera parada, de lado, com o corpo inteiro no quadro.',
  'Em esteira ou em um trecho reto.',
  `Pelo menos ${PASSADAS_A_GRAVAR_POR_PE_NA_CORRIDA} passadas de cada pé.`,
  `Quanto mais quadros por segundo, melhor: use a câmera lenta do celular. O laudo só compara o tempo de contato entre os pés com ${TAXA_MINIMA_DO_TEMPO_DE_CONTATO_FPS} quadros por segundo ou mais.`,
  `Na tela seguinte, escolha a taxa Máxima (${TAXA_A_GRAVAR_NA_CORRIDA_FPS} quadros por segundo): a essa taxa o aplicativo analisa trechos de até ${trechoMaximoS(TAXA_A_GRAVAR_NA_CORRIDA_FPS)} s, então escolha o trecho.`,
];

export const O_QUE_A_CORRIDA_ENTREGA = [
  'Cadência, tempo de contato no solo e tempo de voo.',
  'Ângulos no contato: joelho, tíbia e tronco.',
  'Comparação entre o pé direito e o esquerdo (aba D × E).',
  'Laudo da corrida na aba Laudo, em versão beta.',
];
