import { emGraus } from './leituraDasMedidas';
import { ERRO_DO_METODO_GRAUS } from './laudoPostural';

/*
 * Marcador "dentro de 3°" / "maior que 3°" da diferença entre duas avaliações. É o mesmo erro do método que o laudo usa para dizer
 * "alinhado" (ERRO_DO_METODO_GRAUS): uma diferença menor que o erro de repetir a medida na foto não se distingue de ruído de medida.
 * O marcador NÃO diz que a postura mudou, melhorou ou piorou: só diz se a diferença cabe no erro do método.
 */

export type FaixaDaVariacao = 'dentro_do_erro' | 'acima_do_erro';

/** A diferença (em graus, como a tabela mostra: uma casa) cabe no erro do método? Só vale em graus; em cm e % não há erro publicado, então null. */
export function faixaDaVariacao(diferenca: number | null | undefined, unidade?: string): FaixaDaVariacao | null {
  if (diferenca === null || diferenca === undefined || !Number.isFinite(diferenca) || !emGraus(unidade)) return null;
  return Math.round(Math.abs(diferenca) * 10) / 10 <= ERRO_DO_METODO_GRAUS ? 'dentro_do_erro' : 'acima_do_erro';
}

export const ROTULO_DA_FAIXA: Record<FaixaDaVariacao, string> = {
  dentro_do_erro: `dentro de ${ERRO_DO_METODO_GRAUS}°`,
  acima_do_erro: `maior que ${ERRO_DO_METODO_GRAUS}°`,
};

export const LEGENDA_DO_MARCADOR = `${ROTULO_DA_FAIXA.dentro_do_erro} = a diferença cabe no erro do método da foto. ${ROTULO_DA_FAIXA.acima_do_erro} = passou desse erro, mas isso ainda não prova que a postura mudou: confira se as duas fotos foram feitas do mesmo jeito.`;
