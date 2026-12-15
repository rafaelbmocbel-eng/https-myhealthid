import { avaliarEnquadramento, extremosDoCorpo, type Landmark } from '@/lib/angular/pose';

export type EstadoDoItem = 'ok' | 'ajustar' | 'sem-leitura';
export interface ItemDoGuia { estado: EstadoDoItem; mensagem: string }
export type EstadoDoSensor = 'inativo' | 'ativo' | 'negado' | 'indisponivel';

/**
 * Limites do guia: escolhas de projeto, não valores medidos nem publicados. O estudo de validação do SAPO (Ferreira et al., 2010,
 * PMID 20668624) usou câmera reta em tripé fixo a 1,63 m, a 1,9 e a 2,52 m do paciente e cerca de 0,5 m de folga acima e abaixo do
 * corpo; ele não diz para colocar a câmera na altura do quadril, nem dá tolerância de inclinação.
 */
/** Inclinação de lado (a foto ainda é girada de volta pelo sensor depois, então este limite é o mais folgado dos dois). */
export const TOLERANCIA_DE_LADO = 1;
/** Câmera apontando para cima ou para baixo: entorta as retas verticais (fio de prumo) e muda as proporções; não tem como corrigir depois. */
export const TOLERANCIA_PARA_CIMA_OU_BAIXO = 2;
/** Diferença aceita entre a linha da câmera e o quadril, como fração da altura do corpo no quadro (0,10 = cerca de 17 cm em 1,70 m). */
export const TOLERANCIA_DA_ALTURA = 0.1;
/** Acima disso a mensagem diz "bastante" em vez de "um pouco". */
const ALTURA_BASTANTE = 0.2;
const QUADRIL = [23, 24];

export const DICA_DA_DISTANCIA = 'Fique a cerca de 2 a 3 m do paciente, com o corpo inteiro dentro da moldura.';

const um = (n: number) => Math.abs(n).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/**
 * `lado`: inclinação do celular de lado (positivo = girado no sentido horário, visto de frente para a tela).
 * `elevacao`: para onde a câmera aponta (positivo = para cima). Os dois vêm do sensor e são null com o celular deitado.
 */
export function avaliarNivel(lado: number | null, elevacao: number | null, sensor: EstadoDoSensor = 'ativo'): ItemDoGuia {
  if (lado === null || elevacao === null) {
    if (sensor === 'indisponivel') return { estado: 'sem-leitura', mensagem: 'Este aparelho não informa a inclinação. Use um tripé reto e a linha da moldura como referência.' };
    if (sensor === 'negado') return { estado: 'sem-leitura', mensagem: 'O nível está desligado: o celular não deixou ler a inclinação.' };
    return { estado: 'sem-leitura', mensagem: 'Segure o celular em pé para o nível aparecer.' };
  }
  const ajustes: string[] = [];
  if (Math.abs(lado) > TOLERANCIA_DE_LADO) ajustes.push(`${lado > 0 ? 'Gire o celular para a esquerda' : 'Gire o celular para a direita'} (${um(lado)}°).`);
  if (Math.abs(elevacao) > TOLERANCIA_PARA_CIMA_OU_BAIXO) ajustes.push(`${elevacao > 0 ? 'Aponte a câmera um pouco para baixo' : 'Aponte a câmera um pouco para cima'} (${um(elevacao)}°).`);
  if (ajustes.length) return { estado: 'ajustar', mensagem: ajustes.join(' ') };
  return { estado: 'ok', mensagem: 'Celular reto.' };
}

/** `lm`: undefined = o modelo do corpo não está disponível (sem internet); null = o modelo não achou o corpo. */
export function avaliarDistancia(lm: Landmark[] | null | undefined): ItemDoGuia {
  if (lm === undefined) return { estado: 'sem-leitura', mensagem: DICA_DA_DISTANCIA };
  const e = avaliarEnquadramento(lm);
  if (e.ok) return { estado: 'ok', mensagem: 'Corpo inteiro e centralizado.' };
  return { estado: 'ajustar', mensagem: e.mensagem };
}

/** Altura (0 a 1, de cima para baixo) média dos quadris que o modelo enxerga bem, ou null. */
export function alturaDoQuadril(lm: Landmark[] | null | undefined): number | null {
  if (!lm) return null;
  const ys = QUADRIL.filter((i) => (lm[i]?.visibility ?? 0) >= 0.5).map((i) => lm[i].y);
  return ys.length ? ys.reduce((s, v) => s + v, 0) / ys.length : null;
}

/**
 * Altura da câmera: com a câmera reta (sem apontar para cima nem para baixo), o centro do quadro é a altura dela. O quadril do paciente
 * deve ficar nessa linha. Só vale com o nível bom; fora dele a linha do centro não é a altura da câmera.
 */
export function avaliarAltura(lm: Landmark[] | null | undefined, elevacao: number | null): ItemDoGuia {
  if (!lm) return { estado: 'sem-leitura', mensagem: 'A altura da câmera é conferida quando o corpo aparecer no quadro.' };
  const extremos = extremosDoCorpo(lm);
  if ('mensagem' in extremos) return { estado: 'sem-leitura', mensagem: 'A altura da câmera é conferida depois de enquadrar o corpo inteiro.' };
  const quadril = alturaDoQuadril(lm);
  if (quadril === null) return { estado: 'sem-leitura', mensagem: 'Não vi o quadril do paciente. Deixe-o aparecer no quadro.' };
  if (elevacao === null || Math.abs(elevacao) > TOLERANCIA_PARA_CIMA_OU_BAIXO) {
    return { estado: 'sem-leitura', mensagem: 'A altura da câmera só é conferida com o celular em pé e reto (veja o nível).' };
  }
  const diferenca = (quadril - 0.5) / (extremos.base - extremos.topo);
  if (Math.abs(diferenca) <= TOLERANCIA_DA_ALTURA) return { estado: 'ok', mensagem: 'Câmera na altura do quadril.' };
  const quanto = Math.abs(diferenca) > ALTURA_BASTANTE ? 'bastante' : 'um pouco';
  if (diferenca > 0) return { estado: 'ajustar', mensagem: `Desça o celular ${quanto}: a câmera está acima do quadril.` };
  return { estado: 'ajustar', mensagem: `Suba o celular ${quanto}: a câmera está abaixo do quadril.` };
}

export interface GuiaDeCaptura {
  nivel: ItemDoGuia;
  distancia: ItemDoGuia;
  altura: ItemDoGuia;
  /** Os três em ordem: nada a ajustar. */
  pronto: boolean;
  /** Onde o quadril aparece no quadro (0 a 1), para marcar na tela. null se não deu para ver. */
  quadrilY: number | null;
}

export function avaliarGuiaDeCaptura(entrada: { lm: Landmark[] | null | undefined; lado: number | null; elevacao: number | null; sensor?: EstadoDoSensor }): GuiaDeCaptura {
  const { lm, lado, elevacao, sensor } = entrada;
  const nivel = avaliarNivel(lado, elevacao, sensor);
  const distancia = avaliarDistancia(lm);
  const altura = avaliarAltura(lm, elevacao);
  return {
    nivel, distancia, altura,
    pronto: nivel.estado === 'ok' && distancia.estado === 'ok' && altura.estado === 'ok',
    quadrilY: alturaDoQuadril(lm),
  };
}
