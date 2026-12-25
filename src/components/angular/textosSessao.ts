import type { VistaSessao } from '@/lib/angular/tiposSessao';

/** O que pedir ao paciente em cada posição (vale para a tela e para a câmera do app). */
export const INSTRUCAO_DA_POSICAO: Record<VistaSessao, string> = {
  frente: 'Peça para ficar de frente para a câmera, com os braços soltos ao lado do corpo.',
  perfil_d: 'Peça para ficar de perfil, com o lado direito voltado para a câmera.',
  perfil_e: 'Peça para ficar de perfil, com o lado esquerdo voltado para a câmera.',
  costas: 'Peça para ficar de costas para a câmera, com os braços soltos ao lado do corpo.',
  livre: 'Escolha uma foto do movimento ou da postura que quer medir: de qualquer ângulo, do corpo todo ou só de uma parte.',
};

/** Só a câmera do app grava a inclinação do celular; foto da galeria entra sem ela (useSessaoPostural, inclinacao nula). */
export const AVISO_FOTO_DA_GALERIA = 'Foto da galeria não traz a inclinação do celular. Se a câmera estava torta, marque a referência de nível depois.';

export const DICA_COMPARAR = 'Estimativa por foto: para comparar entre avaliações, repita na mesma distância, altura da câmera e roupa.';

/** Onde o profissional leva os pontos de uma medida provisória (só a pelve por enquanto), para a frase de orientação. */
export const ONDE_ARRASTAR: Record<string, string> = { pelve: 'a crista ilíaca' };

/** Resultado cujos pontos ainda são o que o contorno do corpo indicou, sem o profissional ter movido nenhum (margem superior do ombro). */
export const ROTULO_PONTOS_ESTIMADOS = 'estimativa: confira os pontos';

export { ehMedidaParaConfirmar, ROTULO_CONFIRMAR } from '@/lib/angular/sessao';
