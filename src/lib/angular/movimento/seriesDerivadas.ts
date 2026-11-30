import { CONF_MINIMA, type Lado, type TrilhaPose } from '../video/tipos';
import { pontoDoQuadro } from '../video/trilha';
import { mediana, validos } from './estatistica';
import { processarSerie, type SerieProcessada } from './incerteza';
import { FRACAO_MINIMA_VALIDOS } from './medidasPorRepeticao';
import { ROTULO_LADO } from './vocabulario';

/*
 * Séries por quadro das medidas que não são ângulos (deslocamentos normalizados), com o sinal documentado em protocolos.ts.
 * Cada função devolve a série BRUTA (null onde falta ponto) e a referência em pixels usada para normalizar, que serve para
 * converter a medida em cm quando o profissional informa a escala. A suavização e a incerteza ficam em `processarSerie`.
 */

export interface SerieBruta {
  bruto: (number | null)[];
  refPx: number | null;
  /** Aviso para o laudo quando a série precisou de uma referência de reserva. */
  aviso?: string;
}

/** Série processada de um deslocamento, com a referência (px) que o normaliza. */
export interface Fonte extends SerieProcessada { refPx: number | null; aviso?: string }

const sfx = (lado: Lado) => lado.toLowerCase();

export const comoFonte = (s: SerieBruta, fps: number, suavizacaoS: number): Fonte => ({
  ...processarSerie(s.bruto, fps, suavizacaoS), refPx: s.refPx, ...(s.aviso ? { aviso: s.aviso } : {}),
});

/** Comprimento do pé (calcanhar–ponta) em pixels: a mediana no vídeo, porque o pé é rígido e o ruído de um quadro não deve mexer na escala. */
export function comprimentoDoPe(trilha: TrilhaPose, lado: Lado): number | null {
  const d: number[] = [];
  for (const q of trilha.quadros) {
    const c = pontoDoQuadro(q, `calcanhar_${sfx(lado)}`, CONF_MINIMA), p = pontoDoQuadro(q, `pe_${sfx(lado)}`, CONF_MINIMA);
    if (c && p) {
      const l = Math.hypot(p.x - c.x, p.y - c.y);
      if (l > 0) d.push(l);
    }
  }
  return mediana(d);
}

/** Fração mínima de quadros em que a perna precisa ter os três pontos: a perna distante da câmera costuma ter poucos quadros bons, e a mediana deles seria a escala errada. */
export const FRACAO_MINIMA_QUADROS_COM_PERNA = 0.5;

/**
 * Comprimento da perna (quadril–joelho mais joelho–tornozelo) em pixels: a mediana no vídeo, porque a perna é rígida no comprimento e o ruído
 * de um quadro não deve mexer na escala. Com `lado`, só aquela perna; sem ele, todas as pernas do vídeo (as duas, quadro a quadro).
 * Null quando menos da metade dos quadros tem os três pontos de alguma das pernas (com `lado`, daquela perna): com poucos quadros a mediana é a
 * de quadros ao acaso, e a escala errada entraria em todas as medidas em % do comprimento da perna sem aviso. O comprimento de um quadro tem de
 * ser maior que zero, então a mediana também é.
 */
export function comprimentoDaPerna(trilha: TrilhaPose, lado?: Lado): number | null {
  const d: number[] = [];
  let quadrosComPerna = 0;
  for (const q of trilha.quadros) {
    let comPerna = false;
    for (const l of lado ? [lado] : (['D', 'E'] as const)) {
      const h = pontoDoQuadro(q, `quadril_${sfx(l)}`, CONF_MINIMA), j = pontoDoQuadro(q, `joelho_${sfx(l)}`, CONF_MINIMA), t = pontoDoQuadro(q, `tornozelo_${sfx(l)}`, CONF_MINIMA);
      if (!h || !j || !t) continue;
      const comprimento = Math.hypot(j.x - h.x, j.y - h.y) + Math.hypot(t.x - j.x, t.y - j.y);
      if (comprimento > 0) {
        d.push(comprimento);
        comPerna = true;
      }
    }
    if (comPerna) quadrosComPerna++;
  }
  if (quadrosComPerna < FRACAO_MINIMA_QUADROS_COM_PERNA * trilha.quadros.length) return null;
  return mediana(d);
}

const semComprimentoDaPerna = (medida: string): string =>
  `${medida} ficou sem valor: os três pontos da perna (quadril, joelho e tornozelo) aparecem em menos de ${Math.round(FRACAO_MINIMA_QUADROS_COM_PERNA * 100)}% dos quadros, e sem o comprimento da perna não há escala. Confira os pontos da perna, em especial os da mais distante da câmera.`;

interface ReferenciaDoQuadril { nome: string; aviso?: string }

/**
 * Quadril de referência do vídeo inteiro: o ponto médio dos dois quadris, se ele está utilizável em pelo menos 70% dos quadros; senão o
 * melhor dos quadris de reserva (o que está utilizável em mais quadros; empate fica com o primeiro). A escolha é uma só para o vídeo:
 * trocar de ponto de um quadro para o outro põe um degrau na série, porque os dois quadris ficam separados na imagem e o do lado distante
 * da câmera é o que mais perde a confiança. Sem o ponto escolhido o quadro fica sem valor. A reserva traz um aviso para o laudo.
 */
function quadrilDeReferencia(trilha: TrilhaPose, reservas: readonly string[], medida: string, qualReserva: string): ReferenciaDoQuadril {
  const n = trilha.quadros.length;
  const quadrosUsaveis = (nome: string): number => trilha.quadros.filter((q) => pontoDoQuadro(q, nome, CONF_MINIMA)).length;
  const comMedio = quadrosUsaveis('quadril_medio');
  if (n === 0 || comMedio >= FRACAO_MINIMA_VALIDOS * n) return { nome: 'quadril_medio' };
  const reserva = reservas.reduce((melhor, nome) => (quadrosUsaveis(nome) > quadrosUsaveis(melhor) ? nome : melhor));
  const pct = Math.floor((100 * comMedio) / n);
  return {
    nome: reserva,
    aviso: `${medida} usou ${qualReserva} como referência no vídeo inteiro: o ponto médio dos dois quadris tem detecção confiável em ${pct}% dos quadros (o mínimo é ${Math.round(FRACAO_MINIMA_VALIDOS * 100)}%). Confira os pontos dos quadris, em especial o do lado mais distante da câmera.`,
  };
}

/** Pontos reais da trilha por trás do quadril de referência: o ponto médio depende dos dois quadris, e a reserva, de um só. */
const pontosDoQuadril = (nome: string): string[] => (nome === 'quadril_medio' ? ['quadril_d', 'quadril_e'] : [nome]);

/** Pontos reais de que a posição do tornozelo de um pé depende neste vídeo: o quadril de referência que `brutoPosicaoTornozelo` escolhe e o tornozelo do pé. */
export const pontosDaPosicaoDoTornozelo = (trilha: TrilhaPose, lado: Lado): string[] => [
  ...pontosDoQuadril(quadrilDeReferencia(trilha, [`quadril_${sfx(lado)}`], '', '').nome), `tornozelo_${sfx(lado)}`,
];

/** Pontos reais de que a oscilação vertical da pelve depende neste vídeo: o quadril de referência que `brutoOscilacaoVertical` escolhe. */
export const pontosDaOscilacaoVertical = (trilha: TrilhaPose): string[] => pontosDoQuadril(quadrilDeReferencia(trilha, ['quadril_d', 'quadril_e'], '', '').nome);

/** Série sem nenhum valor porque não há comprimento da perna; o aviso só sai se há quadros (a trilha vazia já tem o seu). */
const semEscala = (trilha: TrilhaPose, medida: string): SerieBruta => ({
  bruto: trilha.quadros.map(() => null), refPx: null, ...(trilha.quadros.length ? { aviso: semComprimentoDaPerna(medida) } : {}),
});

/**
 * Posição do tornozelo em relação ao quadril: (x do tornozelo − x do quadril) × direção ÷ comprimento da perna × 100. Positivo = tornozelo à
 * frente do quadril, na direção do corredor. O quadril é o ponto médio dos dois quadris (utilizável em pelo menos 70% dos quadros) ou, se não é,
 * o quadril do mesmo lado em todos os quadros, com aviso (ver `quadrilDeReferencia`). Substituto do sobrepasso sem validação: o centro de massa
 * não é medido em vídeo. Só observação medida.
 */
export function brutoPosicaoTornozelo(trilha: TrilhaPose, lado: Lado, direcao: 1 | -1): SerieBruta {
  const comprimento = comprimentoDaPerna(trilha, lado);
  if (comprimento === null) return semEscala(trilha, `A posição do tornozelo do pé ${ROTULO_LADO[lado]}`);
  const referencia = quadrilDeReferencia(trilha, [`quadril_${sfx(lado)}`], 'A posição do tornozelo', 'o quadril do mesmo lado do pé');
  const bruto = trilha.quadros.map((q) => {
    const quadril = pontoDoQuadro(q, referencia.nome, CONF_MINIMA);
    const tornozelo = pontoDoQuadro(q, `tornozelo_${sfx(lado)}`, CONF_MINIMA);
    return quadril && tornozelo ? ((direcao * (tornozelo.x - quadril.x)) / comprimento) * 100 : null;
  });
  return { bruto, refPx: comprimento, ...(referencia.aviso ? { aviso: referencia.aviso } : {}) };
}

/**
 * Oscilação vertical da pelve: −y do quadril de referência ÷ comprimento da perna × 100, em % do comprimento da perna e crescendo para cima.
 * O ponto é o médio dos dois quadris (utilizável em pelo menos 70% dos quadros) ou, se não é, o quadril utilizável em mais quadros, em todos
 * os quadros e com aviso (ver `quadrilDeReferencia`). A medida lida dela é a amplitude (maior menos menor valor) na passada, então o nível
 * fixo da série não importa. O comprimento é a mediana de todas as pernas do vídeo. Só observação medida.
 */
export function brutoOscilacaoVertical(trilha: TrilhaPose): SerieBruta {
  const comprimento = comprimentoDaPerna(trilha);
  if (comprimento === null) return semEscala(trilha, 'A oscilação vertical da pelve');
  const referencia = quadrilDeReferencia(trilha, ['quadril_d', 'quadril_e'], 'A oscilação vertical da pelve', 'o quadril com mais quadros confiáveis');
  const bruto = trilha.quadros.map((q) => {
    const quadril = pontoDoQuadro(q, referencia.nome, CONF_MINIMA);
    return quadril ? (-quadril.y / comprimento) * 100 : null;
  });
  return { bruto, refPx: comprimento, ...(referencia.aviso ? { aviso: referencia.aviso } : {}) };
}

/**
 * Avanço do joelho: (x do joelho − x da ponta do pé) × direção ÷ comprimento do pé × 100. Positivo = joelho à frente da ponta do pé.
 * Só observação medida: nenhum limite é aplicado.
 */
export function brutoAvanco(trilha: TrilhaPose, lado: Lado, direcao: 1 | -1): SerieBruta {
  const comprimento = comprimentoDoPe(trilha, lado);
  const bruto = trilha.quadros.map((q) => {
    if (comprimento === null) return null;
    const j = pontoDoQuadro(q, `joelho_${sfx(lado)}`, CONF_MINIMA), p = pontoDoQuadro(q, `pe_${sfx(lado)}`, CONF_MINIMA);
    return j && p ? ((direcao * (j.x - p.x)) / comprimento) * 100 : null;
  });
  return { bruto, refPx: comprimento };
}

/**
 * Profundidade: distância vertical do quadril abaixo do joelho ÷ comprimento da coxa × 100, média dos lados com pontos.
 * 0 = quadril na altura do joelho; positivo = abaixo; negativo = acima.
 */
export function brutoProfundidade(trilha: TrilhaPose): SerieBruta {
  const coxas: number[] = [];
  const bruto = trilha.quadros.map((q) => {
    const porLado: number[] = [];
    for (const lado of ['D', 'E'] as const) {
      const h = pontoDoQuadro(q, `quadril_${sfx(lado)}`, CONF_MINIMA), j = pontoDoQuadro(q, `joelho_${sfx(lado)}`, CONF_MINIMA);
      if (!h || !j) continue;
      const coxa = Math.hypot(h.x - j.x, h.y - j.y);
      if (coxa > 0) {
        porLado.push(((h.y - j.y) / coxa) * 100);
        coxas.push(coxa);
      }
    }
    return porLado.length ? porLado.reduce((s, v) => s + v, 0) / porLado.length : null;
  });
  return { bruto, refPx: mediana(coxas) };
}

/** Sentido do lado direito do paciente na imagem: +1 se o quadril D fica à direita do E (paciente de costas), −1 se à esquerda (de frente). */
export function sentidoDoLadoDireito(trilha: TrilhaPose): 1 | -1 {
  let soma = 0;
  for (const q of trilha.quadros) {
    const d = pontoDoQuadro(q, 'quadril_d', CONF_MINIMA), e = pontoDoQuadro(q, 'quadril_e', CONF_MINIMA);
    if (d && e) soma += d.x - e.x;
  }
  return soma >= 0 ? 1 : -1;
}

/**
 * Deslocamento lateral da pelve: (x do ponto médio dos quadris − x do ponto médio dos tornozelos) ÷ distância horizontal entre os
 * tornozelos × 100, positivo para o lado direito do paciente. Frames com os tornozelos praticamente alinhados ficam sem valor,
 * porque a divisão deixa de ter sentido.
 */
export function brutoDesvioPelve(trilha: TrilhaPose): SerieBruta {
  const sentido = sentidoDoLadoDireito(trilha);
  const baseMin = Math.max(1, 0.01 * trilha.largura);
  const bases: number[] = [];
  const bruto = trilha.quadros.map((q) => {
    const hd = pontoDoQuadro(q, 'quadril_d', CONF_MINIMA), he = pontoDoQuadro(q, 'quadril_e', CONF_MINIMA);
    const td = pontoDoQuadro(q, 'tornozelo_d', CONF_MINIMA), te = pontoDoQuadro(q, 'tornozelo_e', CONF_MINIMA);
    if (!hd || !he || !td || !te) return null;
    const base = Math.abs(td.x - te.x);
    if (!(base >= baseMin)) return null;
    bases.push(base);
    return ((sentido * ((hd.x + he.x) / 2 - (td.x + te.x) / 2)) / base) * 100;
  });
  return { bruto, refPx: mediana(bases) };
}

/** Posição vertical (y da imagem, em pixels) do ponto médio dos quadris: cresce quando a pelve desce. */
export function brutoAlturaPelve(trilha: TrilhaPose): SerieBruta {
  const bruto = trilha.quadros.map((q) => pontoDoQuadro(q, 'quadril_medio', CONF_MINIMA)?.y ?? null);
  return { bruto, refPx: null };
}

/** Distância vertical entre o ponto médio dos quadris e o dos tornozelos, em pixels: a referência da descida da pelve. */
export function brutoQuadrilTornozelo(trilha: TrilhaPose): SerieBruta {
  const bruto = trilha.quadros.map((q) => {
    const h = pontoDoQuadro(q, 'quadril_medio', CONF_MINIMA), t = pontoDoQuadro(q, 'tornozelo_medio', CONF_MINIMA);
    return h && t ? t.y - h.y : null;
  });
  return { bruto, refPx: mediana(validos(bruto).filter((v) => v > 0)) };
}
