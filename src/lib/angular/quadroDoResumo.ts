import type { MedidaSalva, PosicaoDaNota } from './comparar';
import type { PosicaoDeFoto } from './resumoPorRegiao';
import { TEXTO_SEM_HIPOTESE_DEFINIDA, linhasDoResultado, textoSemHipotese, type LinhaDoResultado, type NivelDaLinha } from './resultadoDireto';
import { VISTAS_DA_SESSAO, type PosicaoPostural } from './tiposSessao';

/*
 * O quadro que o PDF da sessão põe sob cada medida do resumo por região: o resultado em palavras (qual lado está mais alto ou mais baixo), o nível
 * e os grupos musculares que podem estar envolvidos. As palavras são as da primeira tabela do PDF de uma posição (vêm de `linhasDoResultado`).
 * A mesma leitura em duas posições (frente e costas, por exemplo) vira um item só, que diz de onde veio; leituras diferentes ficam separadas.
 * Só texto e regra: quem desenha e quebra linha é o PDF.
 */

/** Nome da posição no cabeçalho do resumo e na origem de cada item do quadro. */
export const NOME_DA_COLUNA: Record<PosicaoDeFoto, string> = { frente: 'Frente', perfil_d: 'Perfil D', perfil_e: 'Perfil E', costas: 'Costas', perfil_sem_lado: 'Perfil' };

/** Frase da legenda do resumo quando há pelo menos um quadro desenhado. */
export const LEGENDA_DO_QUADRO = 'Quadro sob uma medida: o resultado em palavras (qual lado está mais alto ou mais baixo), o nível e os grupos musculares que podem estar envolvidos. A barra à esquerda é vermelha no nível acentuado, amarela no leve e cinza quando a foto não classifica. São hipóteses tiradas só da foto, para o fisioterapeuta conferir no exame físico; não são diagnóstico.';

export interface ItemDoQuadro {
  /** De onde vem a leitura: as posições ("Frente e Costas") e, nas linhas de par, o lado antes ("Joelho D · Frente"). */
  origem: string;
  /** O resultado em palavras ("Ombro direito mais alto"); null quando a medida só tem grupos musculares. */
  titulo: string | null;
  /** Segunda linha do resultado ("esquerdo mais baixo"). */
  apoio: string | null;
  /** Uma palavra só quando todas as posições do item dizem o mesmo; senão uma linha por posição ("Frente: Acentuado"). */
  niveis: { texto: string; nivel: NivelDaLinha }[];
  /** Os grupos só entram em questão se o exame físico confirmar a alteração. */
  condicional: boolean;
  musculos: { rotulo: string; texto: string }[];
  /** Sem grupos: por que não há hipótese ("Sem hipótese com apoio em estudo (joelho em varo)." ou "Sem hipótese definida"). */
  semGrupos: string | null;
}

/** O que cada posição da sessão leu em cada medida (id da medida → linha do resultado). */
export type LeiturasPorPosicao = ReadonlyMap<PosicaoDeFoto, ReadonlyMap<string, LinhaDoResultado>>;

const ehPosicaoDaSessao = (p: PosicaoDaNota): p is PosicaoPostural => (VISTAS_DA_SESSAO as readonly string[]).includes(p);

/**
 * As leituras de cada posição da sessão. O perfil de nota antiga (sem lado) e a análise livre ficam de fora, como nas hipóteses musculares: não
 * têm laudo. Duas vistas da mesma posição valem como uma só e a medida repetida fica com a última, como na tabela do resumo.
 */
export function leiturasPorPosicao(vistas: readonly { posicao: PosicaoDaNota; medidas: readonly MedidaSalva[] }[], idadeAnos: number | null): LeiturasPorPosicao {
  const medidas = new Map<PosicaoPostural, Map<string, MedidaSalva>>();
  for (const v of vistas) {
    if (!ehPosicaoDaSessao(v.posicao)) continue;
    const doLugar = medidas.get(v.posicao) ?? new Map<string, MedidaSalva>();
    for (const m of v.medidas) doLugar.set(m.id, m);
    medidas.set(v.posicao, doLugar);
  }
  const leituras = new Map<PosicaoDeFoto, Map<string, LinhaDoResultado>>();
  for (const [posicao, doLugar] of medidas) {
    leituras.set(posicao, new Map(linhasDoResultado([...doLugar.values()], { posicao, idadeAnos }).map((r) => [r.id, r])));
  }
  return leituras;
}

/**
 * A medida tem o que dizer abaixo do número: um resultado com lado ou sentido, grupos musculares, o motivo de não haver hipótese ou
 * "Sem hipótese definida". Fica sem quadro o que está alinhado (a célula já diz) e o que não tem texto de laudo (braços, cotovelos...).
 */
const temAlgoADizer = (r: LinhaDoResultado) => !r.semLaudo && (
  (!!r.resultado && !r.alinhado) || !!r.musculos?.partes.length || !!r.musculos?.semHipotese || r.semHipoteseDefinida
);

interface Leitura {
  rotulo: string | null;
  posicoes: { nome: string; nivel: NivelDaLinha | null }[];
  linha: LinhaDoResultado;
}

/** Duas posições leem igual quando o resultado, os grupos e a frase sem hipótese são os mesmos; o nível não conta (vai por posição). */
const chaveDaLeitura = (l: Leitura) => JSON.stringify([l.rotulo, l.linha.resultado?.titulo ?? null, l.linha.resultado?.apoio ?? null, l.linha.musculos, l.linha.semHipoteseDefinida]);

const juntarComE = (nomes: string[]) => (nomes.length < 2 ? nomes.join('') : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`);

const PALAVRA_DO_NIVEL: Record<NivelDaLinha, string> = { leve: 'Leve', acentuado: 'Acentuado' };

function itemDaLeitura(l: Leitura): ItemDoQuadro {
  const { linha: r } = l;
  const mus = r.musculos;
  const todasDizemIgual = l.posicoes.every((p) => p.nivel === l.posicoes[0].nivel);
  const niveis = todasDizemIgual
    ? (l.posicoes[0].nivel ? [{ texto: PALAVRA_DO_NIVEL[l.posicoes[0].nivel], nivel: l.posicoes[0].nivel }] : [])
    : l.posicoes.flatMap((p) => (p.nivel ? [{ texto: `${p.nome}: ${PALAVRA_DO_NIVEL[p.nivel]}`, nivel: p.nivel }] : []));
  const comGrupos = !!mus && mus.partes.length > 0;
  let semGrupos: string | null = null;
  if (!comGrupos && mus?.semHipotese) semGrupos = textoSemHipotese(mus.semHipotese);
  else if (!comGrupos && r.semHipoteseDefinida) semGrupos = TEXTO_SEM_HIPOTESE_DEFINIDA;
  return {
    origem: [l.rotulo, juntarComE(l.posicoes.map((p) => p.nome))].filter(Boolean).join(' · '),
    titulo: r.resultado && !r.alinhado ? r.resultado.titulo : null,
    apoio: r.resultado && !r.alinhado ? r.resultado.apoio : null,
    niveis,
    condicional: comGrupos && !!mus?.condicional,
    musculos: comGrupos ? mus.partes.map((p) => ({ rotulo: p.rotulo, texto: p.texto })) : [],
    semGrupos,
  };
}

/**
 * Os itens do quadro de uma linha do resumo, na ordem das posições da tabela; vazio quando a linha não tem nada a dizer.
 * Nas linhas de par (joelho D / E) cada lado é lido à parte e o item diz de que lado é; nas demais vale a primeira medida da linha que a posição tem,
 * a mesma que vira o número da célula.
 */
export function itensDoQuadro(linha: { ids: readonly string[]; par?: { ids: readonly [string, string]; rotulos: readonly [string, string] } }, colunas: readonly PosicaoDeFoto[], leituras: LeiturasPorPosicao): ItemDoQuadro[] {
  const grupos: { rotulo: string | null; ids: readonly string[] }[] = linha.par
    ? linha.par.ids.map((id, k) => ({ rotulo: linha.par!.rotulos[k], ids: [id] }))
    : [{ rotulo: null, ids: linha.ids }];
  const juntas: Leitura[] = [];
  for (const g of grupos) {
    for (const posicao of colunas) {
      const doLugar = leituras.get(posicao);
      const lida = doLugar ? g.ids.map((id) => doLugar.get(id)).find((x) => !!x) : undefined;
      if (!lida || !temAlgoADizer(lida)) continue;
      const nova: Leitura = { rotulo: g.rotulo, posicoes: [{ nome: NOME_DA_COLUNA[posicao], nivel: lida.nivel }], linha: lida };
      const igual = juntas.find((j) => chaveDaLeitura(j) === chaveDaLeitura(nova));
      if (igual) igual.posicoes.push(...nova.posicoes);
      else juntas.push(nova);
    }
  }
  return juntas.map(itemDaLeitura);
}

/** O nível mais alto entre os itens (para a cor da barra do quadro); null quando nenhum item tem nível. */
export function nivelDoQuadro(itens: readonly ItemDoQuadro[]): NivelDaLinha | null {
  const niveis = itens.flatMap((i) => i.niveis.map((n) => n.nivel));
  if (niveis.includes('acentuado')) return 'acentuado';
  return niveis.includes('leve') ? 'leve' : null;
}
