import { compararMedidas, grau, sentidoDoTexto, type MedidaSalva } from './comparar';
import { emGraus, estaAlinhada } from './leituraDasMedidas';
import { hipoteseComLado, type LadoDoCorpo } from './laudoMusculos';
import { CORTE_CVA_ADULTO, baseDaMedida, catalogoDa, montarItens, type ItemDoLaudo } from './laudoPostural';
import { SENTIDO } from './medidas';
import { regiaoDaMedida } from './regioes';
import { ehMedidaParaConfirmar } from './sessao';
import type { PosicaoPostural } from './tiposSessao';

/*
 * O resultado de cada medida dito direto, para a primeira tabela do PDF de uma posição: de que lado está o desnível (o mais alto e o mais
 * baixo), o que o ângulo quer dizer (valgo, flexão, cabeça à frente...) e os grupos musculares que podem estar envolvidos. É só camada de
 * exibição: as palavras vêm do texto e do `sentido` que cada medida já grava, e os músculos vêm do laudo; nada aqui entra no prontuário.
 */

export interface ResultadoDaMedida {
  titulo: string;
  /** Segunda linha, menor: o outro lado ("direito mais baixo") ou o que a palavra significa ("joelho para dentro"). */
  apoio: string | null;
  /** Para o desenho do desnível: o lado que está mais alto; null quando a medida não é de altura. */
  alto: LadoDoCorpo | null;
  /** O lado a escrever nos grupos musculares ("do lado esquerdo"); null quando a medida não tem lado de quem foi medido. */
  ladoDosMusculos: LadoDoCorpo | null;
}

const outroLado = (l: LadoDoCorpo): LadoDoCorpo => (l === 'direito' ? 'esquerdo' : 'direito');
const concordar = (l: LadoDoCorpo, feminino: boolean) => (feminino ? (l === 'direito' ? 'direita' : 'esquerda') : l);
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const semLado = (titulo: string, apoio: string | null = null): ResultadoDaMedida => ({ titulo, apoio, alto: null, ladoDosMusculos: null });

export const TITULO_ALINHADO = 'Alinhado';

/** Quem fica "mais alto" em cada linha de nível; o resultado em cm (`ombros-cm`) usa o sujeito da medida em graus. */
const SUJEITO_DO_NIVEL: Record<string, { nome: string; feminino: boolean }> = {
  ombros: { nome: 'Ombro', feminino: false },
  escapulas: { nome: 'Escápula', feminino: true },
  cotovelos: { nome: 'Cotovelo', feminino: false },
  pelve: { nome: 'Crista ilíaca', feminino: true },
  quadris: { nome: 'Quadril', feminino: false },
  'linha-joelhos': { nome: 'Joelho', feminino: false },
  'linha-tornozelos': { nome: 'Tornozelo', feminino: false },
};

type Leitura = readonly [titulo: string, apoio: string | null];

/**
 * O que cada palavra do `sentido` quer dizer, pela medida (id sem o lado: "braco-d" é "braco"). As palavras vêm de `SENTIDO`, que o
 * comparador também usa. Fora desta tabela (fio de prumo, por exemplo) a palavra sai como veio, com maiúscula.
 */
const LEITURA_DO_SENTIDO: Record<string, Record<string, Leitura>> = {
  braco: {
    [SENTIDO.afastadoDoTronco]: ['Cotovelo afastado do tronco', null],
    [SENTIDO.juntoDoTronco]: ['Cotovelo junto do tronco', null],
    [SENTIDO.cotoveloAFrente]: ['Cotovelo à frente do ombro', null],
    [SENTIDO.cotoveloAtras]: ['Cotovelo atrás do ombro', null],
  },
  'cotovelo-perfil': {
    [SENTIDO.flexao]: ['Cotovelo em flexão', null],
    [SENTIDO.hiperextensao]: ['Cotovelo em hiperextensão', null],
  },
  carregamento: {
    [SENTIDO.valgo]: ['Cotovelo em valgo', 'antebraço para fora'],
    [SENTIDO.varo]: ['Cotovelo em varo', 'antebraço para dentro'],
  },
  punho: {
    [SENTIDO.maoParaFora]: ['Mão desviada para fora', null],
    [SENTIDO.maoParaDentro]: ['Mão desviada para dentro', null],
  },
  'cabeca-anterior': {
    [SENTIDO.cabecaAFrente]: ['Cabeça à frente do ombro', null],
    [SENTIDO.cabecaAtras]: ['Cabeça atrás do ombro', null],
  },
  'pelve-perfil': {
    anterior: ['Inclinação anterior', 'EIAS mais baixa que a EIPS'],
    posterior: ['Inclinação posterior', 'EIAS mais alta que a EIPS'],
  },
  'quadril-perfil': {
    [SENTIDO.flexao]: ['Quadril em flexão', 'coxa à frente do tronco'],
    [SENTIDO.extensao]: ['Quadril em extensão', 'coxa atrás do tronco'],
  },
  joelho: {
    [SENTIDO.valgo]: ['Joelho em valgo', 'joelho para dentro'],
    [SENTIDO.varo]: ['Joelho em varo', 'joelho para fora'],
    [SENTIDO.flexao]: ['Joelho em flexão', 'à frente da linha quadril–tornozelo'],
    [SENTIDO.hiperextensao]: ['Joelho em hiperextensão', 'atrás da linha quadril–tornozelo'],
  },
  'perna-vertical': {
    [SENTIDO.joelhoAFrente]: ['Joelho à frente do tornozelo', null],
    [SENTIDO.joelhoAtras]: ['Joelho atrás do tornozelo', null],
  },
  retrope: {
    [SENTIDO.valgo]: ['Calcanhar em valgo', 'calcanhar para fora'],
    [SENTIDO.varo]: ['Calcanhar em varo', 'calcanhar para dentro'],
  },
  'tornozelo-perfil': {
    [SENTIDO.dorsiflexao]: ['Tornozelo em dorsiflexão', null],
    [SENTIDO.flexaoPlantar]: ['Tornozelo em flexão plantar', null],
  },
};

function leituraDoSentido(id: string, sentido: string): Leitura {
  return LEITURA_DO_SENTIDO[baseDaMedida(id)]?.[sentido] ?? [maiuscula(sentido), null];
}

function resultadoDeAltura(id: string, alto: LadoDoCorpo): ResultadoDaMedida {
  if (id === 'cabeca') {
    // Lóbulo direito mais alto = cabeça inclinada para o lado esquerdo do cliente, e vice-versa (o mesmo "para E / para D" da etiqueta da foto).
    const inclina = outroLado(alto);
    return { titulo: `Inclinada para a ${concordar(inclina, true)}`, apoio: `orelha ${concordar(alto, true)} mais alta`, alto, ladoDosMusculos: inclina };
  }
  const sujeito = SUJEITO_DO_NIVEL[id.replace(/-cm$/, '')];
  if (!sujeito) return { titulo: `Lado ${alto} mais alto`, apoio: `lado ${outroLado(alto)} mais baixo`, alto, ladoDosMusculos: alto };
  const { nome, feminino } = sujeito;
  return {
    titulo: `${nome} ${concordar(alto, feminino)} mais ${feminino ? 'alta' : 'alto'}`,
    apoio: `${concordar(outroLado(alto), feminino)} mais ${feminino ? 'baixa' : 'baixo'}`,
    alto, ladoDosMusculos: alto,
  };
}

/**
 * O resultado dito direto, ou null quando a medida não tem lado nem sentido para dizer (ferramentas livres, curvas da coluna, protração...).
 * Dentro do erro do método (3°) é "Alinhado", sem lado. O tronco só diz o lado da foto: de que lado do cliente é, a medida não sabe.
 */
export function resultadoDaMedida(m: MedidaSalva): ResultadoDaMedida | null {
  if (estaAlinhada(m.id, m.graus, m.unidade)) return semLado(TITULO_ALINHADO);
  const s = sentidoDoTexto(m.texto);
  if (s?.categoria === 'alto') return resultadoDeAltura(m.id, s.lado === 'direito' ? 'direito' : 'esquerdo');
  if (s) return semLado(`${s.categoria === 'sobe' ? 'Sobe' : 'Inclinado'} para a ${s.lado.replace(' da imagem', '')} da foto`);
  if (m.sentido) return semLado(...leituraDoSentido(m.id, m.sentido));
  if (m.id === 'cva' && emGraus(m.unidade) && m.graus < CORTE_CVA_ADULTO) return semLado('Cabeça para a frente');
  return null;
}

export const ROTULO_TENSOS_CURTO = 'Tensos';
export const ROTULO_FRACOS_CURTO = 'Fracos';
export const ROTULO_INCOMODO_CURTO = 'Incômodo';
export const TEXTO_SEM_HIPOTESE_DEFINIDA = 'Sem hipótese definida';
/** Abre os grupos musculares quando a foto não separa normal de alterado: eles só entram em questão se o exame físico confirmar. */
export const ROTULO_SO_SE_O_EXAME_CONFIRMAR = 'Só se o exame confirmar a alteração:';
/** A região que o laudo não consegue ler com apoio em estudo; `motivo` vem do laudo ("joelho em varo"). */
export const textoSemHipotese = (motivo: string) => `Sem hipótese com apoio em estudo (${motivo}).`;

export interface MusculosDaLinha {
  /** A foto não separa normal de alterado nesta medida: os grupos só entram em questão se o exame físico confirmar a alteração. */
  condicional: boolean;
  partes: { rotulo: string; texto: string }[];
  /** Por que a região não tem hipótese com apoio em estudo ("joelho em varo"); as partes vêm vazias. */
  semHipotese: string | null;
}

/** Os grupos da tabela: tensos e fracos; só quando a região tem apenas incômodos, eles ocupam o lugar (os incômodos ficam nos detalhes). */
export function musculosDoItem(item: ItemDoLaudo | undefined, lado: LadoDoCorpo | null): MusculosDaLinha | null {
  const d = item?.musculos;
  if (!d) return null;
  if (d.tipo === 'sem_hipotese') return { condicional: false, partes: [], semHipotese: d.motivo };
  if (d.tipo !== 'hipotese') return null;
  const h = hipoteseComLado(d.hipotese, lado);
  const partes: MusculosDaLinha['partes'] = [];
  if (h.tensos.length) partes.push({ rotulo: ROTULO_TENSOS_CURTO, texto: h.tensos.join('; ') });
  if (h.fracos.length) partes.push({ rotulo: ROTULO_FRACOS_CURTO, texto: h.fracos.join('; ') });
  if (!partes.length && h.incomodos.length) partes.push({ rotulo: ROTULO_INCOMODO_CURTO, texto: h.incomodos.join('; ') });
  return { condicional: d.condicional !== null, partes, semHipotese: null };
}

export type NivelDaLinha = 'leve' | 'acentuado';

export interface LinhaDoResultado {
  id: string;
  /** Nome da medida sem o parêntese do fim; o parêntese vai em `nota` ("estimativa de superfície, não é Cobb"). */
  nome: string;
  nota: string | null;
  valor: string;
  /** Só "leve" e "acentuado" aparecem; dentro do erro, sem classificação e medidas sem laudo ficam null. */
  nivel: NivelDaLinha | null;
  alinhado: boolean;
  resultado: ResultadoDaMedida | null;
  estimativa: boolean;
  emCm: boolean;
  musculos: MusculosDaLinha | null;
  /** Medida com texto de laudo, em região de postura, que poderia ter hipótese e não tem: o PDF diz "Sem hipótese definida" (só com a posição da foto). */
  semHipoteseDefinida: boolean;
  /**
   * Medida sem texto de laudo (braços, cotovelos...): não tem nível nem hipótese de músculos, e o PDF não a destaca como achado
   * (resultado em texto normal, traço nos músculos). Só com a posição da foto: na análise livre nenhuma medida tem laudo.
   */
  semLaudo: boolean;
  /** Frase da medida que a tabela não diz sozinha (ressalva do método, ferramenta livre); null quando o valor e o resultado bastam. */
  observacao: string | null;
}

const NOME_COM_PARENTESE = /^(.*?)\s*(\([^)]*\))\s*$/;
const MAIS_DE_UMA_FRASE = /[.!?]\s+[A-ZÀ-Ý]/;

/**
 * Medida de laudo diz tudo na tabela (valor, resultado e músculos); só a ressalva que vem depois da primeira frase ("Não é o ângulo de Cobb")
 * precisa de lugar. Ferramenta livre não tem texto de laudo: a frase que ela grava é a leitura.
 */
function observacaoDaLinha(m: MedidaSalva, resultado: ResultadoDaMedida | null): string | null {
  if (!m.texto || resultado) return null;
  if (!catalogoDa(m.id)) return m.texto;
  return MAIS_DE_UMA_FRASE.test(m.texto) ? m.texto : null;
}

/** Uma linha por medida da posição, na ordem em que vieram. Com `posicao` (foto de uma vista) traz nível e grupos musculares; sem ela (análise livre), só o valor e o lado. */
export function linhasDoResultado(medidas: MedidaSalva[], o: { posicao?: PosicaoPostural; idadeAnos?: number | null }): LinhaDoResultado[] {
  const itens = o.posicao ? montarItens([{ posicao: o.posicao, medidas }], o.idadeAnos ?? null, {}) : [];
  return compararMedidas(medidas, []).flatMap((l) => {
    const m = l.atual;
    if (!m) return [];
    const partes = NOME_COM_PARENTESE.exec(l.nome);
    const item = itens.find((i) => i.medida.id === l.id);
    const resultado = resultadoDaMedida(m);
    const alinhado = resultado?.titulo === TITULO_ALINHADO;
    const nivel = item?.classificacao.nivel;
    const musculos = musculosDoItem(item, resultado?.ladoDosMusculos ?? null);
    const regiao = regiaoDaMedida(l.id);
    const poderiaTerHipotese = !!item && !alinhado && emGraus(m.unidade) && !!regiao && regiao.id !== 'corpo' && item.musculos.tipo !== 'dentro_do_erro';
    return [{
      id: l.id,
      nome: partes?.[1] ? partes[1] : l.nome,
      nota: partes?.[1] ? partes[2] : null,
      valor: grau(m.graus, m.unidade),
      nivel: nivel === 'leve' || nivel === 'acentuado' ? nivel : null,
      alinhado, resultado,
      estimativa: ehMedidaParaConfirmar(l.id),
      emCm: m.unidade === 'cm',
      musculos,
      semHipoteseDefinida: poderiaTerHipotese && !musculos,
      semLaudo: !!o.posicao && !item,
      observacao: observacaoDaLinha(m, resultado),
    }];
  });
}
