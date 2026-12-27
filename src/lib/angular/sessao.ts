import type { OpcoesAnalise } from './analise';
import { arquivadaDesde, lerMarcaDeArquivo, type MarcaDeArquivo } from './arquivada';
import { ehResultadoAposentado, type RefCompasso, type OlharPara, type UnidadePrumo } from './medidas';
import {
  POSICOES_DA_NOTA, type MedidaSalva, type PosicaoDaNota, type PosicaoParaComparar, type SessaoParaComparar,
} from './comparar';
import {
  ESQUEMA_ANALISE_FOTO, ROTULO_VISTA_SESSAO, VERSAO_DOS_PONTOS, VISTAS_DA_SESSAO, vistaDaSessao,
  type LadoPerfil, type PosicaoPostural, type SessaoGravada, type VistaBase, type VistaSessao,
} from './tiposSessao';

/*
 * Sessão de avaliação postural em foto: uma nota do prontuário por posição, ligadas por
 * `dados_extras.sessao.id`. Funções puras (sem React nem Supabase) para montar o `dados_extras`,
 * ler notas de qualquer época, agrupar por sessão e escolher a avaliação anterior.
 * Nota sem `sessao` (esquema 1) é uma sessão de uma posição; perfil sem lado nunca é D nem E.
 * A análise livre (vista "livre") é uma nota avulsa: lida como qualquer nota, mas nunca é posição da postura e nunca entra nas sessões.
 */

export type MetodoAnalise = 'automatica_conferida' | 'marcacao_manual';

/** `dados_extras` de uma nota de análise em foto, no esquema 2: só acrescenta campos ao que já existia. */
export interface DadosExtrasFoto {
  vista: VistaBase;
  /** Só no perfil. Perfil sem este campo é "lado não informado" (nota antiga). */
  lado_perfil?: LadoPerfil;
  medidas: MedidaSalva[];
  metodo: MetodoAnalise;
  nivel_graus: number | null;
  escala_cm_por_px: number | null;
  opcoes: OpcoesAnalise;
  esquema: number;
  sessao?: SessaoGravada;
  /** Ids das medidas cujos pontos o profissional moveu ou refez depois da sugestão automática. */
  pontos_ajustados?: string[];
  /** Versão da definição dos pontos dos ombros e da pelve (ver VERSAO_DOS_PONTOS). Nota sem o campo é a versão 1. */
  versao_pontos?: number;
  /** Só na análise livre (`vista: 'livre'`): o que o profissional disse estar analisando, texto limpo de até NOME_LIVRE_MAX caracteres. */
  nome_livre?: string;
  /** Caminho, na pasta privada dos exames do cliente, da foto com as marcações desta posição. Só existe se a foto subiu ao salvar. */
  foto?: string;
}

/** Tamanho máximo do nome da análise livre. */
export const NOME_LIVRE_MAX = 80;

/**
 * Nome da análise livre como vai para a nota: espaços repetidos e quebras viram um espaço, caracteres de controle e invisíveis
 * (espaço de largura zero, marcas de direção do texto, hífen condicional) saem, as pontas são cortadas e o texto fica com no máximo
 * NOME_LIVRE_MAX caracteres (contados por caractere, sem partir um emoji ao meio). Vazio quando não sobra nada visível.
 */
export function limparNomeLivre(nome: unknown): string {
  if (typeof nome !== 'string') return '';
  const limpo = nome
    .replace(/\s+/g, ' ')
    // eslint-disable-next-line no-control-regex -- tirar caracteres de controle é o objetivo
    .replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(limpo).slice(0, NOME_LIVRE_MAX).join('').trimEnd();
}

export interface EntradaDadosExtras {
  vista: VistaBase;
  lado?: LadoPerfil | null;
  medidas: MedidaSalva[];
  metodo: MetodoAnalise;
  nivelGraus: number | null;
  escalaCmPorPx: number | null;
  opcoes: OpcoesAnalise;
  sessao?: SessaoGravada | null;
  pontosAjustados?: readonly string[] | null;
  /** Nome da análise livre; só vai para a nota quando a vista é "livre" e sobra texto depois de limpo. */
  nomeLivre?: string | null;
  /** Caminho da foto marcada guardada na pasta privada do cliente; só vai para a nota quando a foto subiu. */
  foto?: string | null;
}

const hex2 = (n: number) => n.toString(16).padStart(2, '0');

/** uuid v4 (vai para `referencia_id`, coluna uuid). Usa crypto.randomUUID e, sem ela, getRandomValues ou Math.random. */
export function novaSessaoId(): string {
  const c = (globalThis as { crypto?: Partial<Crypto> }).crypto;
  if (c && typeof c.randomUUID === 'function') {
    try {
      return c.randomUUID();
    } catch {
      // Página sem contexto seguro pode negar randomUUID: segue para a alternativa abaixo.
    }
  }
  const bytes = new Uint8Array(16);
  let sorteado = false;
  if (c && typeof c.getRandomValues === 'function') {
    try {
      c.getRandomValues(bytes);
      sorteado = true;
    } catch {
      // Sem permissão para getRandomValues: cai no Math.random, suficiente para um id de agrupamento.
    }
  }
  if (!sorteado) {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const h = Array.from(bytes, hex2).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** As quatro posições na ordem sugerida de fotografar (cópia: quem recebe pode alterar). */
export function previstasPadrao(): VistaSessao[] {
  return [...VISTAS_DA_SESSAO];
}

/**
 * Monta o `dados_extras` do esquema 2. `lado_perfil` só vai no perfil, `sessao` só quando há sessão,
 * `pontos_ajustados` só quando o chamador sabe quais foram (lista vazia = nenhum ajustado) e `nome_livre` só na análise livre com nome.
 */
export function montarDadosExtras(e: EntradaDadosExtras): DadosExtrasFoto {
  const nomeLivre = e.vista === 'livre' ? limparNomeLivre(e.nomeLivre) : '';
  return {
    vista: e.vista,
    ...(e.vista === 'perfil' && (e.lado === 'D' || e.lado === 'E') ? { lado_perfil: e.lado } : {}),
    medidas: e.medidas,
    metodo: e.metodo,
    nivel_graus: e.nivelGraus,
    escala_cm_por_px: e.escalaCmPorPx,
    opcoes: e.opcoes,
    esquema: ESQUEMA_ANALISE_FOTO,
    versao_pontos: VERSAO_DOS_PONTOS,
    ...(e.sessao ? { sessao: { id: e.sessao.id, ordem: e.sessao.ordem, previstas: [...e.sessao.previstas], iniciadaEm: e.sessao.iniciadaEm } } : {}),
    ...(e.pontosAjustados ? { pontos_ajustados: [...e.pontosAjustados] } : {}),
    ...(nomeLivre ? { nome_livre: nomeLivre } : {}),
    ...(e.foto ? { foto: e.foto } : {}),
  };
}

// ---------------------------------------------------------------------------
// Leitura tolerante
// ---------------------------------------------------------------------------

export interface DadosLidos {
  /** 1 quando a nota não traz esquema (anterior à sessão). */
  esquema: number;
  vista: VistaBase | null;
  ladoPerfil: LadoPerfil | null;
  /** Posição na avaliação; null se a nota não tem vista (por exemplo, nota de vídeo). */
  posicao: PosicaoDaNota | null;
  /** Só as medidas bem formadas. */
  medidas: MedidaSalva[];
  metodo: MetodoAnalise | null;
  nivelGraus: number | null;
  escalaCmPorPx: number | null;
  opcoes: Partial<OpcoesAnalise>;
  sessao: SessaoGravada | null;
  /** null = a nota não diz quais pontos foram ajustados; [] = nenhum. */
  pontosAjustados: string[] | null;
  /** Versão da definição dos pontos dos ombros e da pelve; 1 quando a nota não traz o campo (anterior à mudança). */
  versaoDosPontos: number;
  /** Nome da análise livre; só existe quando a vista é "livre" e a nota traz um nome. */
  nomeLivre?: string;
  /** Caminho da foto marcada desta posição na pasta privada do cliente; só existe quando a nota traz um. */
  foto?: string;
  /** Só existe quando a avaliação foi arquivada (a marca fica em todas as notas dela). */
  arquivada?: MarcaDeArquivo;
}

const ehObjeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const ehVistaSessao = (v: unknown): v is VistaSessao => v === 'livre' || VISTAS_DA_SESSAO.includes(v as PosicaoPostural);
const instante = (iso: unknown): number | null => {
  if (typeof iso !== 'string') return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
};

const REFS_COMPASSO: readonly RefCompasso[] = ['baixo', 'cima', 'esquerda', 'direita'];
const UNIDADES_PRUMO: readonly UnidadePrumo[] = ['graus', 'cm', 'pct'];
const OLHA_PARA: readonly OlharPara[] = ['esquerda', 'direita'];

function lerMedida(v: unknown): MedidaSalva | null {
  if (!ehObjeto(v)) return null;
  const graus = numero(v.graus);
  if (typeof v.id !== 'string' || !v.id || graus === null || ehResultadoAposentado(v.id)) return null;
  const m: MedidaSalva = { id: v.id, graus };
  if (typeof v.texto === 'string') m.texto = v.texto;
  if (v.unidade === 'cm' || v.unidade === '%') m.unidade = v.unidade;
  if (typeof v.sentido === 'string' && v.sentido) m.sentido = v.sentido;
  return m;
}

function lerOpcoes(v: unknown): Partial<OpcoesAnalise> {
  if (!ehObjeto(v)) return {};
  const o: Partial<OpcoesAnalise> = {};
  if (REFS_COMPASSO.includes(v.compassoRef as RefCompasso)) o.compassoRef = v.compassoRef as RefCompasso;
  if (UNIDADES_PRUMO.includes(v.unidadePrumo as UnidadePrumo)) o.unidadePrumo = v.unidadePrumo as UnidadePrumo;
  if (OLHA_PARA.includes(v.olhaPara as OlharPara)) o.olhaPara = v.olhaPara as OlharPara;
  return o;
}

function lerSessao(v: unknown): SessaoGravada | null {
  if (!ehObjeto(v) || typeof v.id !== 'string' || !v.id.trim()) return null;
  const ordem = numero(v.ordem);
  return {
    id: v.id,
    ordem: ordem !== null && ordem >= 1 ? Math.trunc(ordem) : 1,
    previstas: Array.isArray(v.previstas) ? [...new Set(v.previstas.filter(ehVistaSessao))] : [],
    iniciadaEm: typeof v.iniciadaEm === 'string' ? v.iniciadaEm : '',
  };
}

/**
 * Lê o `dados_extras` de uma nota de qualquer época (esquema 1 sem sessão, esquema 2, perfil sem lado,
 * campos desconhecidos). Nunca lança: o que não estiver bem formado vira vazio ou null.
 */
export function lerDadosExtras(bruto: unknown): DadosLidos {
  const o = ehObjeto(bruto) ? bruto : {};
  const vista: VistaBase | null = o.vista === 'frente' || o.vista === 'perfil' || o.vista === 'costas' || o.vista === 'livre' ? o.vista : null;
  const ladoPerfil: LadoPerfil | null = vista === 'perfil' && (o.lado_perfil === 'D' || o.lado_perfil === 'E') ? o.lado_perfil : null;
  // A análise livre não é posição da postura: sem posição, as sessões e as comparações da postura não a enxergam (como a nota de vídeo).
  let posicao: PosicaoDaNota | null = null;
  if (vista && vista !== 'livre') posicao = vista === 'perfil' && !ladoPerfil ? 'perfil_sem_lado' : vistaDaSessao(vista, ladoPerfil);
  const esquema = numero(o.esquema);
  const escala = numero(o.escala_cm_por_px);
  const versaoPontos = numero(o.versao_pontos);
  const nomeLivre = vista === 'livre' ? limparNomeLivre(o.nome_livre) : '';
  const arquivada = lerMarcaDeArquivo(bruto);
  return {
    esquema: esquema !== null && esquema >= 1 ? Math.trunc(esquema) : 1,
    vista,
    ladoPerfil,
    posicao,
    medidas: Array.isArray(o.medidas) ? o.medidas.flatMap((m) => lerMedida(m) ?? []) : [],
    metodo: o.metodo === 'automatica_conferida' || o.metodo === 'marcacao_manual' ? o.metodo : null,
    nivelGraus: numero(o.nivel_graus),
    escalaCmPorPx: escala !== null && escala > 0 ? escala : null,
    opcoes: lerOpcoes(o.opcoes),
    sessao: lerSessao(o.sessao),
    pontosAjustados: Array.isArray(o.pontos_ajustados) ? o.pontos_ajustados.filter((p): p is string => typeof p === 'string') : null,
    versaoDosPontos: versaoPontos !== null && versaoPontos >= 1 ? Math.trunc(versaoPontos) : 1,
    ...(nomeLivre ? { nomeLivre } : {}),
    ...(typeof o.foto === 'string' && o.foto.trim() ? { foto: o.foto } : {}),
    ...(arquivada ? { arquivada } : {}),
  };
}

// ---------------------------------------------------------------------------
// Texto da nota
// ---------------------------------------------------------------------------

/** "Análise angular — vista perfil direito". A ordem e as posições previstas ficam em `dados_extras.sessao`: um total no título envelheceria quando a pessoa pulasse ou refizesse posições. */
export function tituloDaNota(posicao: VistaSessao): string {
  if (posicao === 'livre') return tituloDaAnaliseLivre();
  return `Análise angular — vista ${ROTULO_VISTA_SESSAO[posicao].toLowerCase()}`;
}

/** A análise livre não tem vista: "Análise angular — análise livre: <nome>" e, sem nome (ou só espaços), "Análise angular — análise livre". */
export function tituloDaAnaliseLivre(nomeLivre?: string | null): string {
  const nome = limparNomeLivre(nomeLivre);
  return `Análise angular — ${ROTULO_VISTA_SESSAO.livre.toLowerCase()}${nome ? `: ${nome}` : ''}`;
}

// Medidas que a tela e o PDF marcam com "estimativa: confirme". Cotovelo, braço, carregamento, punho e escápula: o erro do modelo de pose
// nesses pontos não foi medido. Pelve e quadris (frente e costas) têm confiabilidade ruim ou heterogênea em pose e o joelho de perfil teve erro
// grande em foto parada (docs/analise-angular-medidas.md); a linha dos joelhos usa os mesmos centros articulares do modelo, sem validação em foto.
// A anteriorização da cabeça usa o centro da orelha e do ombro no lugar do tragus e do acrômio, sem validação em foto. O ângulo craniovertebral
// também troca o tragus pela orelha do modelo, e o C7 sugerido sai do contorno das costas: ponto de partida a conferir, não a vértebra.
// O quadril e o tornozelo de perfil (tronco × coxa e perna × pé) usam os mesmos centros articulares do modelo e, no tornozelo, o calcanhar e a ponta do pé:
// os estudos acham o maior erro nas articulações de baixo e nenhum mediu o modelo em foto parada de perfil.
// O joelho de frente e de costas (`joelho-d`, `joelho-e`) e a pelve de perfil ficam de fora.
const PARA_CONFIRMAR = /^((cotovelos?|braco|carregamento|punho|escapulas?)(-|$)|(quadris|pelve|pelve-cm|linha-joelhos|joelho|quadril-perfil|tornozelo-perfil|cabeca-anterior|cabeca-anterior-cm|cva)$)/;

export const ROTULO_CONFIRMAR = 'estimativa: confirme';

/** A medida pede conferência: o texto da tela e do PDF diz "estimativa: confirme". */
export const ehMedidaParaConfirmar = (id: string) => PARA_CONFIRMAR.test(id);

export const FRASE_REFERENCIA_PADRAO = 'Os ângulos usam a horizontal e a vertical da imagem como referência.';

/**
 * Como os pontos de uma posição foram marcados, por medida (o que se marca na foto, mesmo que dê mais de um número, como o fio de prumo):
 * sugeridas pelo modelo, dessas as que o profissional depois ajustou à mão, e as marcadas à mão desde o início.
 */
export interface PontosDaPosicao {
  sugeridas: readonly string[];
  ajustadas: readonly string[];
  soMao: readonly string[];
  /** Das sugeridas, as que saíram do contorno do corpo na foto (margem superior do ombro, curvas das costas); ausente quando nenhuma saiu. */
  pelaSilhueta?: readonly string[];
}

/**
 * Separa as medidas com resultado na posição. Só entram medidas que aparecem no resultado (uma sugestão deixada incompleta fica de fora),
 * e "ajustada" só vale para medida que também foi sugerida.
 */
export function classificarPontos(medidas: readonly string[], sugeridas: readonly string[], ajustadas: readonly string[], pelaSilhueta: readonly string[] = []): PontosDaPosicao {
  const ids = [...new Set(medidas)];
  const doModelo = ids.filter((id) => sugeridas.includes(id));
  const doContorno = doModelo.filter((id) => pelaSilhueta.includes(id));
  return {
    sugeridas: doModelo, ajustadas: doModelo.filter((id) => ajustadas.includes(id)), soMao: ids.filter((id) => !sugeridas.includes(id)),
    ...(doContorno.length ? { pelaSilhueta: doContorno } : {}),
  };
}

export interface EntradaDescricao {
  /** Uma linha por medida, como já aparece na tela. */
  medidasTexto: string;
  metodo: MetodoAnalise;
  /** Frase sobre a correção de nível; sem ela vale a frase padrão de referência da imagem. */
  nivelNota?: string | null;
  /** Como os pontos foram marcados. Não informar quando a tela não sabe. */
  pontos?: PontosDaPosicao | null;
}

/** Medidas cujos pontos dos ombros (ou da cabeça) o modelo sugere num lugar diferente do ponto pedido (margem do ombro, lóbulo). */
const MEDIDAS_COM_PONTO_DO_OMBRO = ['ombros'];
const MEDIDAS_COM_PONTO_DA_CABECA = ['cabeca'];
/** O modelo não marca a crista ilíaca: a pelve só entra na nota depois de o profissional levar os pontos até ela. */
const MEDIDA_COM_PONTO_ESTIMADO = 'pelve';
/** O modelo não marca a coluna: os cinco pontos das curvas saem do contorno das costas na foto. */
const MEDIDA_DA_COLUNA = 'curvas-coluna';
/** O modelo também não marca o C7: no ângulo craniovertebral ele sai do mesmo contorno. */
const MEDIDA_DO_C7 = 'cva';

/**
 * Frase do método de uma posição: diz em quantas medidas o modelo sugeriu os pontos, quantas dessas o profissional ajustou à mão e quantas
 * ele marcou só à mão. Não afirma que alguém conferiu os pontos: isso o aplicativo não verifica.
 */
export function fraseDosPontos(metodo: MetodoAnalise, pontos?: PontosDaPosicao | null): string {
  if (metodo !== 'automatica_conferida') return 'Pontos marcados manualmente.';
  const base = 'Pontos sugeridos por detecção automática (confirmar na foto)';
  if (!pontos) return `${base}.`;
  const n = pontos.sugeridas.length, a = pontos.ajustadas.length, mao = pontos.soMao.length;
  const ajuste = a === 0 ? 'nenhuma ajustada à mão' : `${a} ${a === 1 ? 'ajustada' : 'ajustadas'} à mão`;
  const soMao = mao > 0 ? `; ${mao} ${mao === 1 ? 'medida marcada' : 'medidas marcadas'} só à mão` : '';
  const semAjuste = (ids: readonly string[], doContorno?: boolean) =>
    ids.some((id) => pontos.sugeridas.includes(id) && !pontos.ajustadas.includes(id) && (doContorno === undefined || !!pontos.pelaSilhueta?.includes(id) === doContorno));
  const ombrosDoContorno = semAjuste(MEDIDAS_COM_PONTO_DO_OMBRO, true) ? ' Os pontos dos ombros ficaram onde o contorno do corpo na foto indicou a margem superior (estimativa), sem ajuste à mão.' : '';
  const ombrosDoModelo = semAjuste(MEDIDAS_COM_PONTO_DO_OMBRO, false) ? ' Os pontos dos ombros ficaram onde o modelo os sugeriu, sem ajuste para a margem superior.' : '';
  const cabeca = semAjuste(MEDIDAS_COM_PONTO_DA_CABECA) ? ' Os pontos da cabeça ficaram onde o modelo os sugeriu, sem ajuste para o lóbulo da orelha.' : '';
  const pelve = pontos.sugeridas.includes(MEDIDA_COM_PONTO_ESTIMADO) ? ' Na pelve, o modelo não marca a crista ilíaca: os pontos partiram de uma estimativa pelas proporções do corpo e a posição final é a marcada à mão pelo profissional.' : '';
  const coluna = semAjuste([MEDIDA_DA_COLUNA], true) ? ' Os pontos da coluna ficaram onde o contorno das costas na foto indicou as curvas (estimativa de superfície), sem ajuste à mão.' : '';
  const c7 = semAjuste([MEDIDA_DO_C7], true) ? ' No ângulo craniovertebral, o C7 ficou onde o contorno das costas na foto indicou (estimativa) e a orelha, onde o modelo a sugeriu, sem ajuste à mão.' : '';
  return `${base} em ${n} ${n === 1 ? 'medida' : 'medidas'}, ${ajuste}${soMao}.${ombrosDoContorno}${ombrosDoModelo}${cabeca}${pelve}${coluna}${c7}`;
}

/** Texto do prontuário. Não afirma que o profissional conferiu os pontos: isso o aplicativo não verifica. */
export function descricaoDaNota(e: EntradaDescricao): string {
  const medidas = e.medidasTexto.trim();
  const corpo = `${fraseDosPontos(e.metodo, e.pontos)} ${e.nivelNota?.trim() || FRASE_REFERENCIA_PADRAO} A foto não é armazenada.`;
  return medidas ? `${medidas}\n${corpo}` : corpo;
}

// ---------------------------------------------------------------------------
// Agrupar notas em sessões e escolher a anterior
// ---------------------------------------------------------------------------

/** Linha de `notas_prontuario` como a consulta do histórico devolve. */
export interface NotaDeAnalise {
  id: string;
  created_at: string;
  dados_extras: unknown;
  /** Quem fez a nota; só vem quando a consulta pede a coluna (a exclusão e os avisos de "feita por outro profissional" dependem disso). */
  terapeuta_id?: string | null;
}

export interface PosicaoNaSessao extends PosicaoParaComparar {
  posicao: PosicaoDaNota;
  notaId: string;
  /** Profissional que salvou a posição; ausente quando a consulta não trouxe a coluna. */
  terapeutaId?: string;
  criadaEm: string;
  nivelGraus: number | null;
  metodo: MetodoAnalise | null;
  pontosAjustados: string[] | null;
  /** Ordem gravada na nota (1, 2, 3...); null em nota sem sessão. */
  ordem: number | null;
  /** Foto marcada guardada ao salvar a posição (caminho na pasta privada do cliente); ausente em nota sem foto. */
  foto?: string;
}

export interface SessaoAgrupada extends SessaoParaComparar {
  /** `sessao.id` da nota ou, em nota antiga, o id da própria nota. */
  id: string;
  /** Nota sem `dados_extras.sessao`: sessão de uma posição só. */
  legada: boolean;
  esquema: number;
  /** ISO do início da sessão; em nota antiga, o `created_at` da nota. Vazio se nenhuma data for válida. */
  iniciadaEm: string;
  previstas: VistaSessao[];
  posicoes: Partial<Record<PosicaoDaNota, PosicaoNaSessao>>;
  /** Quando a avaliação foi arquivada (a marca mais antiga entre as das notas); ausente nas avaliações em uso. */
  arquivadaEm?: string;
}

interface Item {
  nota: NotaDeAnalise;
  dados: DadosLidos;
  posicao: PosicaoDaNota;
  criada: number;
}

function montarSessao(id: string, itens: Item[]): SessaoAgrupada {
  const cronologicos = [...itens].sort((x, y) => x.criada - y.criada);
  const posicoes: Partial<Record<PosicaoDaNota, PosicaoNaSessao>> = {};
  for (const { nota, dados, posicao } of cronologicos) {
    posicoes[posicao] = {
      posicao, notaId: nota.id, criadaEm: nota.created_at, medidas: dados.medidas, nivelGraus: dados.nivelGraus,
      metodo: dados.metodo, pontosAjustados: dados.pontosAjustados, ordem: dados.sessao?.ordem ?? null, versaoDosPontos: dados.versaoDosPontos,
      ...(dados.foto ? { foto: dados.foto } : {}),
      ...(nota.terapeuta_id ? { terapeutaId: nota.terapeuta_id } : {}),
    };
  }
  let inicio: { iso: string; t: number } | null = null;
  for (const { nota, dados } of cronologicos) {
    const bruto = [dados.sessao?.iniciadaEm, nota.created_at].find((c): c is string => instante(c) !== null);
    const t = instante(bruto);
    if (bruto !== undefined && t !== null && (!inicio || t < inicio.t)) inicio = { iso: bruto, t };
  }
  const guia = cronologicos.find((i) => i.dados.sessao?.previstas.length);
  const arquivadaEm = arquivadaDesde(itens.map((i) => i.dados.arquivada));
  return {
    id,
    legada: itens.every((i) => !i.dados.sessao),
    esquema: Math.min(...itens.map((i) => i.dados.esquema)),
    iniciadaEm: inicio?.iso ?? '',
    previstas: guia?.dados.sessao?.previstas ?? [],
    posicoes,
    ...(arquivadaEm ? { arquivadaEm } : {}),
  };
}

const ultimaNota = (s: SessaoAgrupada) => Math.max(0, ...Object.values(s.posicoes).map((p) => instante(p?.criadaEm) ?? 0));

/** Mais recente primeiro: início da sessão, depois a última nota gravada, depois o id (para a ordem não variar). */
function maisRecentesPrimeiro(sessoes: readonly SessaoAgrupada[]): SessaoAgrupada[] {
  return [...sessoes].sort((x, y) =>
    (instante(y.iniciadaEm) ?? 0) - (instante(x.iniciadaEm) ?? 0)
    || ultimaNota(y) - ultimaNota(x)
    || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
}

/**
 * Agrupa as notas por `sessao.id` (mais recente primeiro). Nota sem sessão é uma sessão de uma posição, com o id da nota.
 * Ficam de fora as notas sem vista (vídeo) e as sem nenhuma medida válida. Se a mesma posição aparecer duas vezes na
 * sessão, vale a nota mais recente.
 */
export function agruparPorSessao(notas: readonly NotaDeAnalise[]): SessaoAgrupada[] {
  const grupos = new Map<string, Item[]>();
  for (const nota of notas) {
    const dados = lerDadosExtras(nota.dados_extras);
    if (!dados.posicao || dados.medidas.length === 0) continue;
    const id = dados.sessao?.id ?? nota.id;
    const itens = grupos.get(id) ?? [];
    itens.push({ nota, dados, posicao: dados.posicao, criada: instante(nota.created_at) ?? 0 });
    grupos.set(id, itens);
  }
  return maisRecentesPrimeiro([...grupos].map(([id, itens]) => montarSessao(id, itens)));
}

/** As posições feitas na sessão, na ordem de POSICOES_DA_NOTA. */
export function posicoesDaSessao(s: Pick<SessaoAgrupada, 'posicoes'>): PosicaoNaSessao[] {
  return POSICOES_DA_NOTA.flatMap((p) => s.posicoes[p] ?? []);
}

/** Sessões que têm a posição, da mais recente para a mais antiga; `excluirSessaoId` tira a que está em andamento. */
export function sessoesComPosicao(sessoes: readonly SessaoAgrupada[], posicao: PosicaoDaNota, excluirSessaoId?: string): SessaoAgrupada[] {
  return maisRecentesPrimeiro(sessoes.filter((s) => !!s.posicoes[posicao] && s.id !== excluirSessaoId));
}

/** A sessão mais recente que tem a posição (a anterior padrão para comparar); null se nenhuma tiver. */
export function escolherAnterior(sessoes: readonly SessaoAgrupada[], posicao: PosicaoDaNota, excluirSessaoId?: string): SessaoAgrupada | null {
  return sessoesComPosicao(sessoes, posicao, excluirSessaoId)[0] ?? null;
}

/** "12/03/2026" no fuso de Brasília; vazio se a data não for válida. */
export function dataDaSessao(iso: string): string {
  const t = instante(iso);
  if (t === null) return '';
  return new Date(t).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** "12/03/2026 · 3 posições": o que distingue duas avaliações na lista de escolha. */
export function rotuloDaSessao(s: Pick<SessaoAgrupada, 'iniciadaEm' | 'posicoes'>): string {
  const n = posicoesDaSessao(s).length;
  return `${dataDaSessao(s.iniciadaEm) || 'Data não informada'} · ${n} ${n === 1 ? 'posição' : 'posições'}`;
}
