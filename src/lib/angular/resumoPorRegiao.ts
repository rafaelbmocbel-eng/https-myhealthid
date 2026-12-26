import { grau, sentidoDe, type MedidaSalva, type PosicaoDaNota } from './comparar';
import { CORTE_CVA_ADULTO, ERRO_DO_METODO_GRAUS, IDADE_ADULTA } from './laudoPostural';
import { emGraus, estaAlinhada, idealDaMedida, palavraDoSentido } from './leituraDasMedidas';
import { nomeDoResultado } from './medidas';
import { NOME_SEM_REGIAO, ordemAnatomica, regiaoDaMedida } from './regioes';
import { ehMedidaParaConfirmar } from './sessao';

/*
 * Tabela-resumo do PDF da sessão: uma linha por medida, da cabeça aos pés, e uma coluna por posição da foto. Direito e esquerdo ficam na mesma
 * linha ("178,3° / 179,7°"). Cada linha traz a palavra do lado ("D mais alto", "alinhado") e a referência: o ideal geométrico (0°, 90° ou 180°,
 * com o erro do método de 3°) e, só onde existe fonte verificada, a faixa publicada. Sem fonte, a coluna diz "Sem faixa validada".
 * O módulo também compara a mesma medida entre as vistas (frente × costas, perfil D × perfil E) e aponta o que difere mais que o erro do método.
 * Nada aqui classifica a postura: só mostra o número, o lado e o que a literatura publicou.
 */

export type TomDaCelula = 'vazio' | 'normal' | 'alinhado' | 'alerta';

/** As posições que viram coluna do resumo: as quatro da postura e o perfil de nota antiga. A análise livre (uma foto avulsa) não entra. */
export type PosicaoDeFoto = Exclude<PosicaoDaNota, 'livre'>;

export interface CelulaDoResumo {
  /** "3,4°", "178,3° / 179,7°" (direito / esquerdo) ou "—" quando a posição não tem a medida. */
  texto: string;
  /** A palavra do lado sob o número: "D mais alto", "alinhado", "alinhado / valgo". */
  sub?: string;
  tom: TomDaCelula;
}

export interface LinhaDoResumo {
  chave: string;
  nome: string;
  /** Uma célula por coluna do resumo, na ordem de `colunas`. */
  celulas: CelulaDoResumo[];
  referencia: string;
  /** A medida sai com "estimativa: confirme" (os pontos vêm do modelo, que não marca o ponto ósseo). */
  pedeConfirmar: boolean;
}

export interface GrupoDoResumo { titulo: string; linhas: LinhaDoResumo[] }

export interface AlertaDeConferencia {
  /** Linha do resumo a que o alerta se refere. */
  chave: string;
  posicoes: [PosicaoDeFoto, PosicaoDeFoto];
  /** O nome da medida (com o lado, nos pares): o PDF o põe em negrito. */
  rotulo: string;
  /** O resto da frase: as duas leituras, a diferença e o que fazer. */
  detalhe: string;
  /** `${rotulo}: ${detalhe}` */
  texto: string;
}

export interface FonteDoResumo { numero: number; texto: string }

export interface ResumoPorRegiao {
  /** As posições com medidas, na ordem das colunas. */
  colunas: PosicaoDeFoto[];
  grupos: GrupoDoResumo[];
  conferencia: { comparadas: number; alertas: AlertaDeConferencia[] };
  /** Fontes citadas na coluna Referência, numeradas na ordem em que aparecem na tabela. */
  fontes: FonteDoResumo[];
}

export interface VistaParaResumo {
  posicao: PosicaoDaNota;
  medidas: readonly MedidaSalva[];
}

export interface OpcoesDoResumo {
  /** Idade em anos; sem ela vale o texto para criança e adulto. */
  idadeAnos?: number | null;
}

export const TITULO_DA_CONFERENCIA = 'Conferência entre as vistas (o app compara sozinho)';

export const TEXTO_DA_CONFERENCIA = `O app compara as mesmas medidas em fotos diferentes: frente com costas e perfil direito com perfil esquerdo. Quando a diferença passa do erro do método (cerca de ${ERRO_DO_METODO_GRAUS}°), a medida fica em amarelo na tabela. A causa pode ser uma mudança real entre as fotos, a câmera inclinada ou pontos marcados em lugares diferentes: confira antes de concluir.`;

export const TEXTO_DA_CONFERENCIA_SEM_ALERTA = `Nenhuma diferença acima do erro do método (cerca de ${ERRO_DO_METODO_GRAUS}°) nas medidas que aparecem em duas vistas.`;

export const LEGENDA_DO_RESUMO = `D e E são o lado direito e o lado esquerdo do paciente. "Alinhado" quer dizer a até ${ERRO_DO_METODO_GRAUS}° do ideal, que é o erro do método; o número continua na tabela. Onde a coluna Referência diz "Sem faixa validada", não há faixa de normalidade com fonte verificada: o app mostra só o número e o lado, sem classificar.`;

const SEM_FAIXA = 'Sem faixa validada.';

/** As fontes da coluna Referência. O texto de cada uma só diz o que a fonte mediu, para ninguém ler mais do que ela afirma. */
const FONTES: Record<string, string> = {
  stolinski: 'Stolinski L e col. Scoliosis Spinal Disord 2017;12:38 (doi 10.1186/s13013-017-0146-7). Foto de perfil de crianças de 7 a 10 anos; ângulo entre a horizontal e a reta C7–tragus. Os valores citados são os das meninas de 7 anos.',
  mostafaee: 'Mostafaee N e col. Physiother Theory Pract 2024;40(2):377-385 (doi 10.1080/09593985.2022.2117581). Foto de adultos de 20 a 50 anos; 45,5° é o corte que separa cabeça à frente leve da moderada a grave.',
  curvas: 'O número do app é a dobra no ápice entre dois trechos da curva, marcada sobre a pele. Os estudos medem o ângulo entre as tangentes no começo e no fim da curva, que dá um número maior: por isso não se comparam.',
  heath: 'Heath CH, Staheli LT. J Pediatr Orthop 1993;13(2):259-262 (PMID 8459023). Em crianças de 2 a 11 anos, o valgo clínico de até 12° está dentro do esperado para a idade. É o ângulo entre fêmur e tíbia no exame, que não é o mesmo ângulo medido na foto.',
};

const CVA_ADULTO = `Adulto: abaixo de ${String(CORTE_CVA_ADULTO).replace('.', ',')}° = cabeça à frente de moderada a grave [[mostafaee]].`;
const CVA_CRIANCA = 'Estudo (foto, meninas de 7 anos): mediana 58° (percentis 3 a 97: 45° a 71°) [[stolinski]].';

const referenciaDoCva = (o: OpcoesDoResumo) => {
  if (typeof o.idadeAnos === 'number' && o.idadeAnos >= IDADE_ADULTA) return CVA_ADULTO;
  return `${CVA_CRIANCA} ${CVA_ADULTO}`;
};

const ALINHADO_NIVEL = `Alinhado = 0° (nível). Até ${ERRO_DO_METODO_GRAUS}° é o erro do método.`;
const ALINHADO_ZERO = `Alinhado = 0°. Até ${ERRO_DO_METODO_GRAUS}° é o erro do método.`;
const SEM_REFERENCIA_COMPARAVEL = 'Sem referência comparável [[curvas]].';

interface EspecDaLinha {
  chave: string;
  nome: string;
  /** Resultados que podem ocupar a linha: vale o primeiro que a posição tiver (a cifose tem dois ids por causa das notas antigas). */
  ids?: string[];
  /** Direito e esquerdo do paciente na mesma linha, com o nome de cada um para os alertas. */
  par?: { ids: [string, string]; rotulos: [string, string] };
  /** Outros resultados que a linha absorve e que não ganham linha própria. */
  absorve?: string[];
  /** Sem texto aqui, a referência sai do ideal da medida e, sem ideal, vale "Sem faixa validada". */
  referencia?: string | ((o: OpcoesDoResumo) => string);
}

/** Nas linhas de cada região, na ordem do catálogo. Resultado que não está aqui ganha uma linha própria, com o nome do catálogo. */
const ESPECS: readonly EspecDaLinha[] = [
  { chave: 'cabeca', nome: 'Inclinação da cabeça', ids: ['cabeca'], referencia: ALINHADO_ZERO },
  {
    chave: 'cabeca-ombros', nome: 'Cabeça × ombros (D / E)', absorve: ['cabeca-ombros'],
    par: { ids: ['cabeca-ombros-angulo-dir', 'cabeca-ombros-angulo-esq'], rotulos: ['Cabeça × ombros, lado D', 'Cabeça × ombros, lado E'] },
    referencia: `90° / 90° = cabeça centrada e paralela aos ombros. Até ${ERRO_DO_METODO_GRAUS}° é o erro do método.`,
  },
  { chave: 'cabeca-anterior', nome: 'Cabeça à frente do ombro', ids: ['cabeca-anterior'], referencia: `Alinhado = 0° (orelha sobre o ombro). ${SEM_FAIXA}` },
  { chave: 'cva', nome: 'Ângulo craniovertebral', ids: ['cva'], referencia: referenciaDoCva },
  { chave: 'ombros', nome: 'Desnível dos ombros', ids: ['ombros'], referencia: ALINHADO_NIVEL },
  { chave: 'escapulas', nome: 'Desnível das escápulas', ids: ['escapulas'], referencia: ALINHADO_NIVEL },
  { chave: 'protracao-ombro', nome: 'Protração do ombro (C7–acrômio)', ids: ['protracao-ombro'], referencia: SEM_FAIXA },
  {
    chave: 'braco', nome: 'Alinhamento do braço (D / E)', par: { ids: ['braco-d', 'braco-e'], rotulos: ['Braço D', 'Braço E'] },
    referencia: `Alinhado = 0° (braço na vertical). ${SEM_FAIXA}`,
  },
  { chave: 'cotovelos', nome: 'Desnível dos cotovelos', ids: ['cotovelos'], referencia: ALINHADO_NIVEL },
  { chave: 'cotovelo-perfil', nome: 'Flexão/extensão do cotovelo', ids: ['cotovelo-perfil'], referencia: `Alinhado = 0° (braço estendido). ${SEM_FAIXA}` },
  { chave: 'carregamento', nome: 'Ângulo de carregamento do cotovelo (D / E)', par: { ids: ['carregamento-d', 'carregamento-e'], rotulos: ['Carregamento D', 'Carregamento E'] }, referencia: SEM_FAIXA },
  { chave: 'punho', nome: 'Antebraço × mão (D / E)', par: { ids: ['punho-d', 'punho-e'], rotulos: ['Punho D', 'Punho E'] }, referencia: SEM_FAIXA },
  { chave: 'tronco', nome: 'Alinhamento do tronco', ids: ['tronco'], referencia: ALINHADO_ZERO },
  { chave: 'tronco-perfil', nome: 'Inclinação do tronco (perfil)', ids: ['tronco-perfil'], referencia: `Alinhado = 0° (ombro sobre o quadril). Até ${ERRO_DO_METODO_GRAUS}° é o erro do método.` },
  { chave: 'cifose', nome: 'Cifose torácica (superfície)', ids: ['curvas-coluna', 'cifose'], referencia: SEM_REFERENCIA_COMPARAVEL },
  { chave: 'lordose', nome: 'Lordose lombar (superfície)', ids: ['curvas-coluna-lordose', 'lordose'], referencia: SEM_REFERENCIA_COMPARAVEL },
  { chave: 'pelve', nome: 'Desnível da pelve (cristas)', ids: ['pelve'], referencia: ALINHADO_NIVEL },
  { chave: 'quadris', nome: 'Linha dos quadris', ids: ['quadris'], referencia: ALINHADO_NIVEL },
  { chave: 'pelve-perfil', nome: 'Inclinação pélvica (perfil)', ids: ['pelve-perfil'], referencia: SEM_FAIXA },
  {
    chave: 'quadril-perfil', nome: 'Ângulo do quadril (tronco × coxa)', ids: ['quadril-perfil'],
    referencia: `Alinhado = 180° (coxa no prolongamento do tronco). Até ${ERRO_DO_METODO_GRAUS}° é o erro do método.`,
  },
  {
    chave: 'joelho-frente', nome: 'Joelho (D / E)', par: { ids: ['joelho-d', 'joelho-e'], rotulos: ['Joelho D', 'Joelho E'] },
    referencia: `Alinhado = 180°. Até ${ERRO_DO_METODO_GRAUS}° é o erro do método. Criança: o valgo muda com a idade [[heath]].`,
  },
  { chave: 'angulo-q', nome: 'Ângulo Q (D / E)', par: { ids: ['angulo-q-d', 'angulo-q-e'], rotulos: ['Ângulo Q D', 'Ângulo Q E'] }, referencia: SEM_FAIXA },
  { chave: 'linha-joelhos', nome: 'Linha dos joelhos', ids: ['linha-joelhos'], referencia: ALINHADO_NIVEL },
  { chave: 'joelho', nome: 'Ângulo do joelho (perfil)', ids: ['joelho'], referencia: `Alinhado = 180° (joelho estendido). Até ${ERRO_DO_METODO_GRAUS}° é o erro do método.` },
  { chave: 'perna-vertical', nome: 'Perna contra a vertical (perfil)', ids: ['perna-vertical'], referencia: `Alinhado = 0° (perna na vertical). ${SEM_FAIXA}` },
  { chave: 'linha-tornozelos', nome: 'Linha dos tornozelos', ids: ['linha-tornozelos'], referencia: ALINHADO_NIVEL },
  { chave: 'retrope', nome: 'Retropé (D / E)', par: { ids: ['retrope-d', 'retrope-e'], rotulos: ['Retropé D', 'Retropé E'] }, referencia: SEM_FAIXA },
  { chave: 'tornozelo-perfil', nome: 'Ângulo do tornozelo (perna × pé)', ids: ['tornozelo-perfil'], referencia: `Neutro = 90°. Até ${ERRO_DO_METODO_GRAUS}° é o erro do método.` },
];

const REFERENCIA_PELO_IDEAL: Record<number, string> = {
  0: ALINHADO_ZERO,
  90: `Neutro = 90°. Até ${ERRO_DO_METODO_GRAUS}° é o erro do método.`,
  180: `Alinhado = 180°. Até ${ERRO_DO_METODO_GRAUS}° é o erro do método.`,
};

const referenciaPadrao = (id: string): string => {
  const ideal = idealDaMedida(id);
  return (ideal !== undefined && REFERENCIA_PELO_IDEAL[ideal]) || SEM_FAIXA;
};

const umaCasa = (n: number) => Math.round(n * 10) / 10;

const NOME_DA_POSICAO: Record<PosicaoDeFoto, string> = {
  frente: 'frente', costas: 'costas', perfil_d: 'perfil D', perfil_e: 'perfil E', perfil_sem_lado: 'perfil',
};

/** As posições aparecem nesta ordem, que é a de fotografar. */
const ORDEM_DAS_COLUNAS: readonly PosicaoDeFoto[] = ['frente', 'perfil_d', 'perfil_e', 'costas', 'perfil_sem_lado'];

// ---------------------------------------------------------------------------
// Células
// ---------------------------------------------------------------------------

const palavraDa = (m: MedidaSalva) => palavraDoSentido({ id: m.id, valor: m.graus, unidade: m.unidade, sentido: m.sentido, texto: m.texto });

const celulaVazia = (): CelulaDoResumo => ({ texto: '—', tom: 'vazio' });

function celulaDeUma(m: MedidaSalva | undefined): CelulaDoResumo {
  if (!m) return celulaVazia();
  const palavra = palavraDa(m);
  return { texto: grau(m.graus, m.unidade), ...(palavra ? { sub: palavra } : {}), tom: estaAlinhada(m.id, m.graus, m.unidade) ? 'alinhado' : 'normal' };
}

function celulaDoPar(d: MedidaSalva | undefined, e: MedidaSalva | undefined): CelulaDoResumo {
  if (!d && !e) return celulaVazia();
  const palavras = [d, e].map((m) => (m ? palavraDa(m) ?? '' : '—'));
  const todasAlinhadas = [d, e].every((m) => !m || estaAlinhada(m.id, m.graus, m.unidade));
  const sub = palavras.some((p) => p && p !== '—') ? palavras.map((p) => p || '—').join(' / ') : undefined;
  return { texto: [d, e].map((m) => (m ? grau(m.graus, m.unidade) : '—')).join(' / '), ...(sub ? { sub } : {}), tom: todasAlinhadas ? 'alinhado' : 'normal' };
}

// ---------------------------------------------------------------------------
// Conferência entre as vistas
// ---------------------------------------------------------------------------

// Cada palavra do lado vira um sinal para dois valores do mesmo lado do ideal poderem ser comparados (valgo e varo, por exemplo, não se subtraem sem sinal).
const SENTIDO_POSITIVO = new Set([
  'valgo', 'flexão', 'dorsiflexão', 'cabeça à frente do ombro', 'joelho à frente', 'cotovelo à frente', 'afastado do tronco', 'mão para fora', 'cabeça para o lado direito', 'anterior',
]);
const SENTIDO_NEGATIVO = new Set([
  'varo', 'extensão', 'hiperextensão', 'flexão plantar', 'cabeça atrás do ombro', 'joelho atrás', 'cotovelo atrás', 'junto do tronco', 'mão para dentro', 'cabeça para o lado esquerdo', 'posterior',
]);

function sinalDoSentido(m: MedidaSalva): 1 | -1 | null {
  const s = sentidoDe(m);
  if (!s) return null;
  if (s.categoria === 'alto') return s.lado === 'direito' ? 1 : -1;
  if (s.categoria !== 'informado') return null;
  if (SENTIDO_POSITIVO.has(s.lado)) return 1;
  if (SENTIDO_NEGATIVO.has(s.lado)) return -1;
  return null;
}

/** Estes dois ângulos já trazem o sinal no valor: 93,6° e 86,4° ficam em lados opostos de 90°. */
const SINAL_NO_VALOR = new Set(['cabeca-ombros-angulo-dir', 'cabeca-ombros-angulo-esq']);

/**
 * O quanto a medida está do ideal, com sinal (valgo +, varo −; direito mais alto +, esquerdo mais alto −), para comparar a mesma medida em duas fotos.
 * Sem ideal (cifose, ângulo craniovertebral), é o próprio valor. Null quando o lado não está claro: sem lado não há como saber se os dois desvios são do mesmo lado.
 */
function desvioComSinal(m: MedidaSalva): number | null {
  if (!emGraus(m.unidade)) return null;
  const ideal = idealDaMedida(m.id);
  const sinal = sinalDoSentido(m);
  if (ideal === undefined) return sinal === null ? m.graus : sinal * m.graus;
  if (SINAL_NO_VALOR.has(m.id)) return m.graus - ideal;
  const desvio = Math.abs(m.graus - ideal);
  if (desvio === 0) return 0;
  return sinal === null ? null : sinal * desvio;
}

/** "178,3° (alinhado)" ou "176,1° (varo, 3,9° de desvio)": o valor e o que ele diz, para o texto do alerta. */
function descricaoNoAlerta(m: MedidaSalva): string {
  const valor = grau(m.graus, m.unidade);
  if (estaAlinhada(m.id, m.graus, m.unidade)) return `${valor} (alinhado)`;
  const ideal = idealDaMedida(m.id);
  const desvio = ideal !== undefined && ideal !== 0 && emGraus(m.unidade) ? `${grau(umaCasa(Math.abs(m.graus - ideal)))} de desvio` : null;
  const partes = [palavraDa(m), desvio].filter((p): p is string => !!p);
  return partes.length ? `${valor} (${partes.join(', ')})` : valor;
}

interface ParDeVistas {
  a: PosicaoDeFoto;
  b: PosicaoDeFoto;
  /** Resultados que aparecem nas duas fotos e dizem a mesma coisa nelas. */
  ids: readonly string[];
}

/**
 * Frente e costas medem o mesmo corpo: as linhas de nível, o joelho, o braço e os dois ângulos da cabeça devem coincidir. O alinhamento do tronco fica de fora
 * (o lado dele é o da imagem, que se inverte de frente para as costas) e o punho também (a mão muda de posição).
 * Os dois perfis mostram lados opostos do corpo: só entram as medidas que valem para o corpo todo (cabeça, coluna, tronco) ou que se esperam parecidas
 * entre os lados; o braço fica de fora, porque cada foto mostra um braço diferente.
 */
const PARES_DE_VISTAS: readonly ParDeVistas[] = [
  {
    a: 'frente', b: 'costas',
    ids: ['cabeca', 'cabeca-ombros-angulo-dir', 'cabeca-ombros-angulo-esq', 'ombros', 'braco-d', 'braco-e', 'cotovelos', 'pelve', 'quadris', 'joelho-d', 'joelho-e', 'linha-joelhos', 'linha-tornozelos'],
  },
  {
    a: 'perfil_d', b: 'perfil_e',
    ids: ['cabeca-anterior', 'cva', 'protracao-ombro', 'cotovelo-perfil', 'tronco-perfil', 'curvas-coluna', 'curvas-coluna-lordose', 'cifose', 'lordose', 'pelve-perfil', 'quadril-perfil', 'joelho', 'perna-vertical', 'tornozelo-perfil'],
  },
];

// ---------------------------------------------------------------------------
// Montagem
// ---------------------------------------------------------------------------

interface LinhaEmMontagem {
  chave: string;
  nome: string;
  ids: string[];
  par: EspecDaLinha['par'];
  referencia: string;
  ordem: number;
  entrada: number;
}

const medidaDaPosicao = (porPosicao: Map<PosicaoDaNota, Map<string, MedidaSalva>>, posicao: PosicaoDaNota, ids: readonly string[]) => {
  const medidas = porPosicao.get(posicao);
  for (const id of ids) {
    const m = medidas?.get(id);
    if (m) return m;
  }
  return undefined;
};

/**
 * Monta o resumo por região das posições da sessão. Só entram as posições com medidas; cada medida vai para a linha do catálogo acima, e o que o
 * catálogo não conhece (centímetros, fio de prumo) ganha uma linha própria na região de origem.
 */
export function resumoPorRegiao(vistas: readonly VistaParaResumo[], opcoes: OpcoesDoResumo = {}): ResumoPorRegiao {
  const porPosicao = new Map<PosicaoDaNota, Map<string, MedidaSalva>>();
  for (const v of vistas) {
    if (!v.medidas.length) continue;
    const mapa = porPosicao.get(v.posicao) ?? new Map<string, MedidaSalva>();
    for (const m of v.medidas) mapa.set(m.id, m);
    porPosicao.set(v.posicao, mapa);
  }
  const colunas = ORDEM_DAS_COLUNAS.filter((p) => porPosicao.has(p));
  const presentes = new Set<string>();
  for (const mapa of porPosicao.values()) for (const id of mapa.keys()) presentes.add(id);

  const usados = new Set<string>();
  const emMontagem: LinhaEmMontagem[] = [];
  const doEspec = (e: EspecDaLinha, n: number): LinhaEmMontagem | null => {
    const ids = e.par ? [...e.par.ids] : [...(e.ids ?? [])];
    if (!ids.some((id) => presentes.has(id))) return null;
    for (const id of [...ids, ...(e.absorve ?? [])]) usados.add(id);
    const referencia = typeof e.referencia === 'function' ? e.referencia(opcoes) : e.referencia ?? referenciaPadrao(ids[0]);
    return { chave: e.chave, nome: e.nome, ids, par: e.par, referencia, ordem: ordemAnatomica(ids[0]), entrada: n };
  };
  ESPECS.forEach((e, n) => {
    const l = doEspec(e, n);
    if (l) emMontagem.push(l);
  });
  let n = ESPECS.length;
  for (const id of presentes) {
    if (usados.has(id)) continue;
    emMontagem.push({ chave: id, nome: nomeDoResultado(id) ?? id, ids: [id], par: undefined, referencia: referenciaPadrao(id), ordem: ordemAnatomica(id), entrada: n++ });
  }
  emMontagem.sort((x, y) => (x.ordem === y.ordem ? x.entrada - y.entrada : x.ordem < y.ordem ? -1 : 1));

  const linhas: LinhaDoResumo[] = emMontagem.map((l) => ({
    chave: l.chave,
    nome: l.nome,
    referencia: l.referencia,
    pedeConfirmar: ehMedidaParaConfirmar(l.ids[0]),
    celulas: colunas.map((p) => (l.par
      ? celulaDoPar(medidaDaPosicao(porPosicao, p, [l.par.ids[0]]), medidaDaPosicao(porPosicao, p, [l.par.ids[1]]))
      : celulaDeUma(medidaDaPosicao(porPosicao, p, l.ids)))),
  }));

  // Conferência: a mesma medida em duas vistas; o que difere mais que o erro do método vira alerta e pinta as duas células da linha.
  const indiceDaLinha = new Map<string, number>();
  emMontagem.forEach((l, i) => l.ids.forEach((id) => indiceDaLinha.set(id, i)));
  const rotuloDo = (id: string, nome: string, par: EspecDaLinha['par']) => (par ? par.rotulos[par.ids.indexOf(id)] ?? nome : nome);
  const achados: { alerta: AlertaDeConferencia; linha: number; par: number; lado: number }[] = [];
  let comparadas = 0;
  for (const [par, { a, b, ids }] of PARES_DE_VISTAS.entries()) {
    if (!porPosicao.has(a) || !porPosicao.has(b)) continue;
    for (const id of ids) {
      const ma = porPosicao.get(a)!.get(id), mb = porPosicao.get(b)!.get(id);
      if (!ma || !mb) continue;
      const va = desvioComSinal(ma), vb = desvioComSinal(mb);
      if (va === null || vb === null) continue;
      comparadas++;
      const diferenca = umaCasa(Math.abs(va - vb));
      if (diferenca <= ERRO_DO_METODO_GRAUS) continue;
      const i = indiceDaLinha.get(id);
      if (i === undefined) continue;
      const linha = emMontagem[i];
      for (const p of [a, b]) {
        const c = colunas.indexOf(p);
        if (c >= 0) linhas[i].celulas[c] = { ...linhas[i].celulas[c], tom: 'alerta' };
      }
      const rotulo = rotuloDo(id, linha.nome, linha.par);
      const detalhe = `${NOME_DA_POSICAO[a]} ${descricaoNoAlerta(ma)} × ${NOME_DA_POSICAO[b]} ${descricaoNoAlerta(mb)}. A diferença (${grau(diferenca)}) passa do erro do método (cerca de ${ERRO_DO_METODO_GRAUS}°).`;
      achados.push({ alerta: { chave: linha.chave, posicoes: [a, b], rotulo, detalhe, texto: `${rotulo}: ${detalhe}` }, linha: i, par, lado: linha.ids.indexOf(id) });
    }
  }
  // Da cabeça aos pés, como a tabela: a ordem das linhas manda; na mesma linha, frente × costas antes dos perfis e direito antes do esquerdo.
  achados.sort((x, y) => x.linha - y.linha || x.par - y.par || x.lado - y.lado);
  const alertas = achados.map((x) => x.alerta);

  // Grupos por região, na ordem da tabela; as fontes são numeradas pela primeira vez em que aparecem.
  const grupos: GrupoDoResumo[] = [];
  linhas.forEach((linha, i) => {
    const regiao = regiaoDaMedida(emMontagem[i].ids[0]);
    const titulo = regiao?.nome ?? NOME_SEM_REGIAO;
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.titulo === titulo) ultimo.linhas.push(linha);
    else grupos.push({ titulo, linhas: [linha] });
  });
  const numeroDaFonte = new Map<string, number>();
  const fontes: FonteDoResumo[] = [];
  for (const g of grupos) {
    for (const linha of g.linhas) {
      linha.referencia = linha.referencia.replace(/\[\[(\w+)\]\]/g, (_, chave: string) => {
        if (!FONTES[chave]) return '';
        let numero = numeroDaFonte.get(chave);
        if (numero === undefined) {
          numero = numeroDaFonte.size + 1;
          numeroDaFonte.set(chave, numero);
          fontes.push({ numero, texto: FONTES[chave] });
        }
        return `[${numero}]`;
      });
    }
  }

  return { colunas, grupos, conferencia: { comparadas, alertas }, fontes };
}
