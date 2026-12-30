import { lerMarcaDeArquivo, type MarcaDeArquivo } from './arquivada';
import type { MedidaSalva } from './comparar';
import { FONTES, MUSCULOS, ROTULO_EVIDENCIA, hipoteseComLado, temHipotese, type HipoteseMuscular, type LadoDoCorpo } from './laudoMusculos';
import { NOME_SEM_REGIAO, ordemAnatomica, regiaoDaMedida } from './regioes';
import { ROTULO_VISTA_SESSAO, VISTAS_DA_SESSAO, type PosicaoPostural } from './tiposSessao';

/*
 * Laudo postural por região: classifica cada medida da sessão, sugere hipóteses e testes físicos e guarda a revisão do
 * profissional. Tudo aqui é hipótese tirada da foto: só vira conclusão depois de confirmado no exame físico, e o cliente
 * só vê o que o profissional confirmou e marcou para ele. Fontes e decisões em docs/laudo-postural-referencias.md.
 */

/**
 * Erro do método adotado pela clínica para ângulos medidos em foto. Não há erro publicado para cada uma das nossas medidas;
 * a menor mudança detectável entre duas fotos em adolescentes foi de 2,6° a 10,3° conforme o ângulo (Heitz 2018).
 */
export const ERRO_DO_METODO_GRAUS = 3;

/** Corte do ângulo craniovertebral entre leve e moderado a grave, em adultos de 20 a 50 anos (Mostafaee 2024). */
export const CORTE_CVA_ADULTO = 45.5;
export const IDADE_ADULTA = 18;

export type NivelDoLaudo = 'dentro_do_erro' | 'leve' | 'acentuado' | 'sem_classificacao';
export type CriterioDoNivel = 'referencia' | 'clinica';

export interface Classificacao {
  nivel: NivelDoLaudo;
  /** De onde vem o nível: corte publicado ou critério da clínica. Null quando não classifica. */
  criterio: CriterioDoNivel | null;
  /** Desvio usado na classificação, em graus; null quando não se aplica. */
  desvio: number | null;
  explicacao: string;
}

export const ROTULO_NIVEL: Record<NivelDoLaudo, string> = {
  dentro_do_erro: 'Dentro do erro',
  leve: 'Leve',
  acentuado: 'Acentuado',
  sem_classificacao: 'Sem classificação',
};

export const ROTULO_CRITERIO: Record<CriterioDoNivel, string> = {
  referencia: 'referência publicada',
  clinica: 'critério da clínica',
};

type ComoClassifica = 'desvio_de_zero' | 'desvio_da_reta' | 'cva' | 'descritivo';

interface Causa { tipo: 'comum' | 'investigar'; texto: string }

export interface RegiaoDoCatalogo {
  regiao: string;
  como: ComoClassifica;
  /** Por que não classifica (só nas descritivas). */
  porQueNaoClassifica?: string;
  causas: Causa[];
  testes: string;
  conduta: string;
}

/** Texto-padrão por medida (id sem o sufixo de lado). Rascunho para o profissional revisar; ele pode reescrever caso a caso. */
export const CATALOGO: Record<string, RegiaoDoCatalogo> = {
  cabeca: {
    regiao: 'Cabeça', como: 'desvio_de_zero',
    causas: [
      { tipo: 'comum', texto: 'Uso de tela com a cabeça de lado' },
      { tipo: 'comum', texto: 'Encurtamento do trapézio superior ou do ECM' },
      { tipo: 'investigar', texto: 'Diferença de visão ou audição entre os lados' },
    ],
    testes: 'amplitude de movimento cervical; comprimento do trapézio superior e do ECM',
    conduta: 'alongamento cervical e orientação de postura nas telas',
  },
  ombros: {
    regiao: 'Ombros', como: 'desvio_de_zero',
    causas: [
      { tipo: 'comum', texto: 'Dominância do membro (lado que escreve)' },
      { tipo: 'comum', texto: 'Mochila ou bolsa em um ombro só' },
    ],
    testes: 'palpação da altura dos acrômios em pé',
    conduta: 'reavaliar na próxima foto; orientar o uso de mochila nas duas alças',
  },
  escapulas: {
    regiao: 'Escápulas', como: 'desvio_de_zero',
    causas: [
      { tipo: 'comum', texto: 'Mesmo padrão do desnível dos ombros' },
      { tipo: 'comum', texto: 'Dominância do membro' },
    ],
    testes: 'palpação do ângulo inferior; deslizamento lateral da escápula',
    conduta: 'reavaliar na próxima foto',
  },
  pelve: {
    regiao: 'Pelve', como: 'desvio_de_zero',
    causas: [
      { tipo: 'comum', texto: 'Apoio em uma perna só na hora da foto' },
      { tipo: 'investigar', texto: 'Diferença de comprimento dos membros' },
    ],
    testes: 'palpação das cristas ilíacas e EIAS; medida do comprimento dos membros com fita',
    conduta: 'repetir a foto com apoio nas duas pernas antes de concluir',
  },
  quadris: {
    regiao: 'Quadris', como: 'desvio_de_zero',
    causas: [{ tipo: 'comum', texto: 'Apoio em uma perna só na hora da foto' }],
    testes: 'palpação das cristas ilíacas e do trocânter',
    conduta: 'confirmar com a medida da pelve pelas cristas',
  },
  tronco: {
    regiao: 'Tronco', como: 'desvio_de_zero',
    causas: [
      { tipo: 'comum', texto: 'Postura assimétrica na hora da foto' },
      { tipo: 'investigar', texto: 'Escoliose' },
    ],
    testes: 'teste de Adams com escoliômetro (encaminhar a partir de 7°)',
    conduta: 'se o teste de Adams for positivo, encaminhar para avaliação da coluna',
  },
  'linha-joelhos': {
    regiao: 'Altura dos joelhos', como: 'desvio_de_zero',
    causas: [
      { tipo: 'comum', texto: 'Apoio em uma perna só na hora da foto' },
      { tipo: 'investigar', texto: 'Diferença de comprimento dos membros' },
    ],
    testes: 'medida do comprimento dos membros com fita',
    conduta: 'repetir a foto com apoio nas duas pernas antes de concluir',
  },
  'linha-tornozelos': {
    regiao: 'Altura dos tornozelos', como: 'desvio_de_zero',
    causas: [{ tipo: 'comum', texto: 'Posição dos pés na hora da foto' }],
    testes: 'conferir a posição dos pés e repetir a foto',
    conduta: 'repetir a foto com os pés alinhados',
  },
  joelho: {
    regiao: 'Joelho', como: 'desvio_da_reta',
    causas: [
      { tipo: 'comum', texto: 'Em crianças, o valgo faz parte do crescimento' },
      { tipo: 'comum', texto: 'Fraqueza de glúteo médio' },
      { tipo: 'comum', texto: 'Pé caindo para dentro (pronação)' },
      { tipo: 'investigar', texto: 'Dor no joelho ou piora entre avaliações' },
    ],
    testes: 'agachamento em uma perna; força de glúteo médio (Trendelenburg); queda do navicular',
    conduta: 'fortalecer glúteo médio e reavaliar os pés',
  },
  'joelho-perfil': {
    regiao: 'Joelho de lado', como: 'desvio_da_reta',
    causas: [
      { tipo: 'comum', texto: 'Frouxidão ligamentar, comum em crianças' },
      { tipo: 'comum', texto: 'Hábito de travar o joelho em pé' },
      { tipo: 'investigar', texto: 'Hipermobilidade em outras articulações' },
    ],
    testes: 'goniometria do joelho; escore de Beighton (crianças: 5 ou mais)',
    conduta: 'treino de controle do joelho em pé',
  },
  'tronco-perfil': {
    regiao: 'Tronco de lado', como: 'desvio_de_zero',
    causas: [{ tipo: 'comum', texto: 'Postura na hora da foto' }],
    testes: 'observar a postura sentado e em pé por alguns minutos',
    conduta: 'reavaliar na próxima foto',
  },
  cva: {
    regiao: 'Cabeça para a frente', como: 'cva',
    causas: [
      { tipo: 'comum', texto: 'Muito tempo olhando para baixo (celular, tablet)' },
      { tipo: 'comum', texto: 'Mochila pesada' },
      { tipo: 'comum', texto: 'Fraqueza dos flexores profundos do pescoço' },
    ],
    testes: 'amplitude cervical; resistência dos flexores profundos do pescoço',
    conduta: 'exercício de queixo para trás; mochila com até 10% do peso do corpo em crianças',
  },
  'protracao-ombro': {
    regiao: 'Ombro para a frente', como: 'descritivo',
    porQueNaoClassifica: 'o ângulo do ombro não separou os graus de gravidade no estudo de referência',
    causas: [{ tipo: 'comum', texto: 'Peitoral encurtado; postura sentada' }],
    testes: 'comprimento do peitoral menor',
    conduta: 'alongamento do peitoral se o teste confirmar',
  },
  'pelve-perfil': {
    regiao: 'Inclinação da pelve', como: 'descritivo',
    porQueNaoClassifica: 'o normal não é 0° e não há corte publicado em foto',
    causas: [
      { tipo: 'comum', texto: 'Encurtamento dos flexores do quadril' },
      { tipo: 'comum', texto: 'Abdômen fraco' },
    ],
    testes: 'teste de Thomas; força do abdômen',
    conduta: 'fortalecer abdômen e alongar flexores do quadril se os testes confirmarem',
  },
  cifose: {
    regiao: 'Curva torácica', como: 'descritivo',
    porQueNaoClassifica: 'estimativa de superfície, não é o Cobb da radiografia',
    causas: [{ tipo: 'comum', texto: 'Postura sentada prolongada' }],
    testes: 'flexibilidade torácica; observar se a curva corrige ao endireitar',
    conduta: 'reavaliar na próxima foto',
  },
  lordose: {
    regiao: 'Curva lombar', como: 'descritivo',
    porQueNaoClassifica: 'estimativa de superfície, não é o Cobb da radiografia',
    causas: [{ tipo: 'comum', texto: 'Inclinação da pelve para a frente' }],
    testes: 'teste de Thomas; força do abdômen',
    conduta: 'reavaliar na próxima foto',
  },
  retrope: {
    regiao: 'Calcanhar', como: 'descritivo',
    porQueNaoClassifica: 'o normal é um pé levemente pronado, não 0°, e não há corte publicado em foto',
    causas: [
      { tipo: 'comum', texto: 'Pé plano flexível, comum até a adolescência' },
      { tipo: 'comum', texto: 'Calçado sem apoio' },
      { tipo: 'investigar', texto: 'Dor no pé ou cansaço fácil ao andar' },
    ],
    testes: 'queda do navicular (10 mm ou mais em adultos); ficar na ponta dos pés e ver se o calcanhar corrige',
    conduta: 'fortalecer a musculatura do pé e avaliar o calçado',
  },
};

const SUFIXO_LADO = /-(d|e)$/;

/** Id da medida sem o lado: "joelho-d" vira "joelho"; "joelho" do perfil continua "joelho". */
export function baseDaMedida(id: string): string {
  return id.replace(SUFIXO_LADO, '');
}

export function ladoDaMedida(id: string): 'direito' | 'esquerdo' | null {
  const m = SUFIXO_LADO.exec(id);
  if (!m) return null;
  return m[1] === 'd' ? 'direito' : 'esquerdo';
}

/** Chave do catálogo da medida: o joelho de perfil (sem lado) tem texto próprio, diferente do joelho de frente (com lado). */
function chaveDoCatalogo(id: string): string | undefined {
  if (id === 'joelho') return 'joelho-perfil';
  if (id === 'joelho-perfil') return undefined;
  // Curvas da coluna (5 pontos) usam o texto da cifose e o da lordose, que já descrevem a mesma estimativa de superfície.
  if (id === 'curvas-coluna') return 'cifose';
  if (id === 'curvas-coluna-lordose') return 'lordose';
  return baseDaMedida(id);
}

export function catalogoDa(id: string): RegiaoDoCatalogo | undefined {
  const chave = chaveDoCatalogo(id);
  return chave ? CATALOGO[chave] : undefined;
}

const f1 = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function porDesvio(desvio: number): Classificacao {
  const d = Math.round(desvio * 10) / 10;
  if (d <= ERRO_DO_METODO_GRAUS) {
    return { nivel: 'dentro_do_erro', criterio: 'clinica', desvio: d, explicacao: `${f1(d)}° está dentro do erro do método (${ERRO_DO_METODO_GRAUS}°).` };
  }
  if (d <= 2 * ERRO_DO_METODO_GRAUS) {
    return { nivel: 'leve', criterio: 'clinica', desvio: d, explicacao: `${f1(d)}° passa do erro do método (${ERRO_DO_METODO_GRAUS}°) e fica até o dobro dele.` };
  }
  return { nivel: 'acentuado', criterio: 'clinica', desvio: d, explicacao: `${f1(d)}° passa do dobro do erro do método (${2 * ERRO_DO_METODO_GRAUS}°).` };
}

/** Classifica uma medida. Só ângulos em graus; o resto fica sem classificação. */
export function classificar(m: Pick<MedidaSalva, 'id' | 'graus' | 'unidade'>, idadeAnos: number | null): Classificacao {
  const cat = catalogoDa(m.id);
  const semClasse = (explicacao: string): Classificacao => ({ nivel: 'sem_classificacao', criterio: null, desvio: null, explicacao });
  if (!cat) return semClasse('Medida sem texto de laudo.');
  if (m.unidade || !Number.isFinite(m.graus)) return semClasse('Só ângulos em graus são classificados.');
  if (cat.como === 'descritivo') return semClasse(`Sem classificação: ${cat.porQueNaoClassifica}.`);
  if (cat.como === 'desvio_de_zero') return porDesvio(Math.abs(m.graus));
  if (cat.como === 'desvio_da_reta') return porDesvio(Math.abs(180 - m.graus));
  if (idadeAnos === null || idadeAnos < IDADE_ADULTA) {
    return semClasse('Sem classificação: o corte publicado (45,5°) vale para adultos; não há corte validado para menores de 18 anos.');
  }
  if (m.graus < CORTE_CVA_ADULTO) {
    return { nivel: 'acentuado', criterio: 'referencia', desvio: null, explicacao: `${f1(m.graus)}° está abaixo do corte de ${f1(CORTE_CVA_ADULTO)}° (moderado a grave em adultos).` };
  }
  return semClasse(`${f1(m.graus)}° está acima do corte de ${f1(CORTE_CVA_ADULTO)}°: no máximo leve em adultos.`);
}

export type EstadoDaRevisao = 'pendente' | 'confirmado' | 'descartado';

export interface RevisaoDoItem {
  estado: EstadoDaRevisao;
  /** Textos reescritos pelo profissional; vazios usam a sugestão. */
  achado?: string;
  causa?: string;
  conduta?: string;
  mostrarCliente: boolean;
  revisadoEm?: string;
  /** Quando o achado foi levado para a avaliação presencial (evita levar duas vezes). */
  naAvaliacao?: { avaliacaoId: string; em: string };
}

/** Revisão de uma sessão, por chave `posicao:id da medida`. */
export type RevisaoDoLaudo = Record<string, RevisaoDoItem>;

export const REVISAO_PENDENTE: RevisaoDoItem = { estado: 'pendente', mostrarCliente: false };

/** O que o laudo diz dos grupos musculares e incômodos de uma medida. */
export type DecisaoMuscular =
  | { tipo: 'hipotese'; chave: string; hipotese: HipoteseMuscular; nota: string; condicional: string | null }
  | { tipo: 'dentro_do_erro' }
  | { tipo: 'sem_hipotese'; motivo: string }
  | { tipo: 'nenhuma' };

export interface ItemDoLaudo {
  chave: string;
  posicao: PosicaoPostural;
  medida: MedidaSalva;
  regiao: string;
  classificacao: Classificacao;
  sugestao: { achado: string; causas: Causa[]; testes: string; conduta: string };
  musculos: DecisaoMuscular;
  revisao: RevisaoDoItem;
}

export const chaveDoItem = (posicao: PosicaoPostural, id: string) => `${posicao}:${id}`;

function nomeDaRegiao(cat: RegiaoDoCatalogo, id: string): string {
  const lado = ladoDaMedida(id);
  return lado ? `${cat.regiao} ${lado}` : cat.regiao;
}

function achadoSugerido(m: MedidaSalva): string {
  const t = m.texto?.trim();
  if (t) return t;
  return `${f1(m.graus)}°${m.sentido ? `, ${m.sentido}` : ''}.`;
}

const NENHUMA: DecisaoMuscular = { tipo: 'nenhuma' };

/**
 * Decide se a medida ganha hipótese de músculos e incômodos. Dentro do erro do método não há hipótese; quando a foto não separa
 * normal de alterado (medidas descritivas) a hipótese vem condicionada ao exame físico; o sentido da medida (valgo, varo,
 * flexão, anterior...) escolhe a leitura quando ela muda.
 */
function decidirMusculos(m: MedidaSalva, cat: RegiaoDoCatalogo, c: Classificacao, idadeAnos: number | null): DecisaoMuscular {
  const base = chaveDoCatalogo(m.id);
  if (!base || m.unidade) return NENHUMA;
  if (c.nivel === 'dentro_do_erro') return { tipo: 'dentro_do_erro' };
  const chave = m.sentido && MUSCULOS[`${base}:${m.sentido}`] ? `${base}:${m.sentido}` : base;
  const h = MUSCULOS[chave];
  if (!h) return NENHUMA;
  if (h.semHipotese) return { tipo: 'sem_hipotese', motivo: h.semHipotese };
  if (!temHipotese(h)) return NENHUMA;
  if (cat.como === 'cva' && m.graus >= CORTE_CVA_ADULTO) {
    return { tipo: 'sem_hipotese', motivo: `ângulo craniovertebral acima do corte de ${f1(CORTE_CVA_ADULTO)}°` };
  }
  const menor = idadeAnos === null || idadeAnos < IDADE_ADULTA;
  const nota = menor && h.notaMenores ? `${h.nota} ${h.notaMenores}` : h.nota;
  const condicional = cat.como === 'descritivo'
    ? `A foto não separa normal de alterado nesta medida (${cat.porQueNaoClassifica}). Estes grupos só entram em questão se o exame físico confirmar a alteração.`
    : null;
  return { tipo: 'hipotese', chave, hipotese: h, nota, condicional };
}

/** Itens do laudo na ordem das posições e das medidas; medidas sem texto de laudo (ferramentas, referências) ficam de fora. */
export function montarItens(
  posicoes: readonly { posicao: PosicaoPostural; medidas: readonly MedidaSalva[] }[],
  idadeAnos: number | null,
  revisao: RevisaoDoLaudo,
): ItemDoLaudo[] {
  const itens: ItemDoLaudo[] = [];
  for (const p of posicoes) {
    for (const m of p.medidas) {
      const cat = catalogoDa(m.id);
      if (!cat) continue;
      const chave = chaveDoItem(p.posicao, m.id);
      const classificacao = classificar(m, idadeAnos);
      itens.push({
        chave, posicao: p.posicao, medida: m, regiao: nomeDaRegiao(cat, m.id),
        classificacao,
        sugestao: { achado: achadoSugerido(m), causas: cat.causas, testes: cat.testes, conduta: cat.conduta },
        musculos: decidirMusculos(m, cat, classificacao, idadeAnos),
        revisao: revisao[chave] ?? REVISAO_PENDENTE,
      });
    }
  }
  return itens;
}

export const ROTULO_TENSOS = 'Podem estar tensos ou encurtados';
export const ROTULO_FRACOS = 'Podem estar fracos ou inibidos';
export const ROTULO_INCOMODOS = 'Possíveis incômodos';
export const ROTULO_SE_CONFIRMAR = 'Se o exame confirmar';
export const ROTULO_PESQUISA = 'O que a pesquisa mostra';
export const ROTULO_FONTES = 'Fontes';

export const AVISO_AVALIACAO_TITULO = 'A avaliação do fisioterapeuta é necessária';
export const AVISO_AVALIACAO_TEXTO = 'Este relatório vem só de uma foto. Os grupos musculares e os incômodos listados são possibilidades para o fisioterapeuta conferir, não são diagnóstico. Só o exame físico presencial (testes de comprimento, força e movimento) confirma se há tensão, fraqueza ou dor e define o que fazer. Procure o fisioterapeuta antes de começar qualquer alongamento ou exercício, e procure avaliação presencial se houver dor que não passa, formigamento ou fraqueza.';

export interface BlocoDeMusculos {
  vista: string;
  /** Região do corpo das medidas do bloco ("Cabeça e pescoço", "Joelhos"...); as medidas fora da lista de regiões ficam em "Outras medidas". */
  regiao: string;
  /** Uma entrada por medida do bloco, com o valor e o nível: "Joelho direito 176,3° (leve)". */
  medidas: string[];
  condicional: string | null;
  hipotese: HipoteseMuscular;
  nota: string;
}

export interface RegiaoSemHipotese { regiao: string; vista: string; motivo: string }

export interface SecaoDeMusculos {
  blocos: BlocoDeMusculos[];
  dentroDoErro: { regiao: string; vista: string }[];
  semHipotese: RegiaoSemHipotese[];
}

const valorDaMedida = (m: MedidaSalva) => (m.unidade ? '' : ` ${f1(m.graus)}°`);

interface Marcada<T> { id: string; posicao: PosicaoPostural; valor: T }

/** Da cabeça aos pés, como o catálogo; na mesma medida, na ordem das posições da sessão (frente antes de costas, perfil direito antes do esquerdo). */
function compararLugar(a: Marcada<unknown>, b: Marcada<unknown>): number {
  const oa = ordemAnatomica(a.id);
  const ob = ordemAnatomica(b.id);
  if (oa !== ob) return oa < ob ? -1 : 1;
  return VISTAS_DA_SESSAO.indexOf(a.posicao) - VISTAS_DA_SESSAO.indexOf(b.posicao);
}

/** Ordena pelo lugar da medida; quem empata fica na ordem em que veio. */
function daCabecaAosPes<T>(itens: readonly Marcada<T>[]): Marcada<T>[] {
  return itens.map((x, i) => ({ x, i })).sort((a, b) => compararLugar(a.x, b.x) || a.i - b.i).map(({ x }) => x);
}

export interface GrupoDoLaudo { id: string; nome: string; itens: ItemDoLaudo[] }

/**
 * Os achados da revisão agrupados por região do corpo, da cabeça aos pés, como o PDF; dentro da região, a mesma medida vem na ordem das
 * posições da sessão. É só a ordem da tela: a chave de cada revisão segue a de `montarItens` (`posição:medida`). O laudo liberado ao
 * cliente sai na mesma ordem, mas quem a aplica é `montarLaudoLiberado`.
 */
export function agruparItensPorRegiao(itens: readonly ItemDoLaudo[]): GrupoDoLaudo[] {
  const grupos: GrupoDoLaudo[] = [];
  for (const { valor: item } of daCabecaAosPes(itens.map((i) => ({ id: i.medida.id, posicao: i.posicao, valor: i })))) {
    const regiao = regiaoDaMedida(item.medida.id);
    const id = regiao?.id ?? 'sem-regiao';
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.id === id) ultimo.itens.push(item);
    else grupos.push({ id, nome: regiao?.nome ?? NOME_SEM_REGIAO, itens: [item] });
  }
  return grupos;
}

interface BlocoEmMontagem { posicao: PosicaoPostural; vista: string; medidas: Marcada<string>[]; condicional: string | null; hipotese: HipoteseMuscular; nota: string }

/**
 * Hipóteses de grupos musculares e incômodos da sessão, para os PDFs, da cabeça aos pés (a mesma ordem do resumo por região):
 * medidas com a mesma leitura (os dois joelhos, por exemplo) ficam num bloco só, e cada bloco leva o nome da região para o PDF
 * abrir um grupo por região. As frases das regiões sem bloco seguem a mesma ordem. Não depende da revisão do profissional: é o
 * que a foto permite levantar.
 */
export interface OpcoesDaSecaoDeMusculos {
  /**
   * O lado do corpo a escrever no lugar de "do lado mais alto" e parecidas ("do lado esquerdo"); null quando a medida não tem lado.
   * Sem esta opção as hipóteses saem como estão no catálogo. Itens com lados diferentes não dividem o mesmo bloco.
   */
  ladoDoItem?: (item: ItemDoLaudo) => LadoDoCorpo | null;
}

export function secaoDeMusculos(
  posicoes: readonly { posicao: PosicaoPostural; medidas: readonly MedidaSalva[] }[],
  idadeAnos: number | null,
  opcoes: OpcoesDaSecaoDeMusculos = {},
): SecaoDeMusculos {
  const emMontagem = new Map<string, BlocoEmMontagem>();
  const dentroDoErro: Marcada<SecaoDeMusculos['dentroDoErro'][number]>[] = [];
  const semHipotese: Marcada<RegiaoSemHipotese>[] = [];
  for (const i of montarItens(posicoes, idadeAnos, {})) {
    const d = i.musculos;
    const vista = ROTULO_VISTA_SESSAO[i.posicao];
    const lugar = { id: i.medida.id, posicao: i.posicao };
    if (d.tipo === 'dentro_do_erro') dentroDoErro.push({ ...lugar, valor: { regiao: i.regiao, vista } });
    if (d.tipo === 'sem_hipotese') semHipotese.push({ ...lugar, valor: { regiao: i.regiao, vista, motivo: d.motivo } });
    if (d.tipo !== 'hipotese') continue;
    const medida = { ...lugar, valor: `${i.regiao}${valorDaMedida(i.medida)} (${ROTULO_NIVEL[i.classificacao.nivel].toLowerCase()})` };
    const lado = opcoes.ladoDoItem?.(i) ?? null;
    const k = `${i.posicao}|${d.chave}|${lado ?? ''}`;
    const existente = emMontagem.get(k);
    if (existente) existente.medidas.push(medida);
    else emMontagem.set(k, { posicao: i.posicao, vista, medidas: [medida], condicional: d.condicional, hipotese: hipoteseComLado(d.hipotese, lado), nota: d.nota });
  }
  const blocos = daCabecaAosPes([...emMontagem.values()].map((b) => {
    const medidas = daCabecaAosPes(b.medidas);
    const bloco: BlocoDeMusculos = {
      vista: b.vista, regiao: regiaoDaMedida(medidas[0].id)?.nome ?? NOME_SEM_REGIAO, medidas: medidas.map((x) => x.valor),
      condicional: b.condicional, hipotese: b.hipotese, nota: b.nota,
    };
    return { id: medidas[0].id, posicao: b.posicao, valor: bloco };
  }));
  return { blocos: blocos.map((x) => x.valor), dentroDoErro: daCabecaAosPes(dentroDoErro).map((x) => x.valor), semHipotese: daCabecaAosPes(semHipotese).map((x) => x.valor) };
}

/**
 * Junta os blocos de posições diferentes que dizem o mesmo (mesma região, ressalva, nota e hipótese: a cabeça inclinada na frente e nas costas,
 * por exemplo), para o PDF da sessão não repetir o texto. O bloco novo não tem vista própria (`vista` vazia): cada entrada de `medidas` traz as
 * medidas de uma posição com o nome dela ("Frente: Cabeça 8,2° (acentuado)"). A ordem é a da primeira aparição, então cada região continua junta.
 */
export function juntarBlocosIguais(blocos: readonly BlocoDeMusculos[]): BlocoDeMusculos[] {
  const grupos: { modelo: BlocoDeMusculos; medidasPorVista: Map<string, string[]> }[] = [];
  for (const b of blocos) {
    let grupo = grupos.find(({ modelo: m }) => m.regiao === b.regiao && m.condicional === b.condicional && m.nota === b.nota && JSON.stringify(m.hipotese) === JSON.stringify(b.hipotese));
    if (!grupo) {
      grupo = { modelo: b, medidasPorVista: new Map() };
      grupos.push(grupo);
    }
    grupo.medidasPorVista.set(b.vista, [...(grupo.medidasPorVista.get(b.vista) ?? []), ...b.medidas]);
  }
  return grupos.map(({ modelo, medidasPorVista }) => ({
    ...modelo,
    vista: '',
    medidas: [...medidasPorVista].map(([vista, medidas]) => `${vista}: ${medidas.join(' · ')}`),
  }));
}

export const TEXTO_SECAO_MUSCULOS = 'Hipóteses tiradas só da foto, para o fisioterapeuta conferir no exame físico. Não são diagnóstico.';
export const TEXTO_SECAO_MUSCULOS_VAZIA = 'Nenhuma região acima do erro do método tem hipótese de grupo muscular a levantar.';

/** Frases sobre as regiões que ficaram sem bloco; `comVista` acrescenta a posição ao nome (relatório da sessão). */
export function notasDaSecaoDeMusculos(s: SecaoDeMusculos, comVista: boolean): string[] {
  const nome = (r: { regiao: string; vista: string }) => (comVista ? `${r.regiao} (${r.vista.toLowerCase()})` : r.regiao);
  const notas: string[] = [];
  if (s.dentroDoErro.length) notas.push(`Dentro do erro do método (${ERRO_DO_METODO_GRAUS}°), sem hipótese: ${s.dentroDoErro.map(nome).join(', ')}.`);
  const porMotivo = new Map<string, string[]>();
  for (const r of s.semHipotese) porMotivo.set(r.motivo, [...(porMotivo.get(r.motivo) ?? []), nome(r)]);
  for (const [motivo, nomes] of porMotivo) notas.push(`Sem hipótese de grupo muscular com apoio em estudo (${motivo}): ${nomes.join(', ')}.`);
  return notas;
}

/**
 * Linhas rotuladas de um bloco, na ordem em que o laudo mostra; listas vazias não geram linha. `semMusculos` tira as linhas de tensos
 * e fracos, para o PDF que já mostrou esses grupos na tabela de resultados e usa o bloco só para incômodos, condutas e fontes. Na
 * região que só tem incômodos a tabela os mostra no lugar dos músculos, então esse PDF também não os repete aqui.
 */
export function linhasDoBloco(b: Pick<BlocoDeMusculos, 'hipotese' | 'nota'>, opcoes: { semMusculos?: boolean } = {}): { rotulo: string; texto: string; apoio: boolean }[] {
  const h = b.hipotese;
  const linhas: { rotulo: string; texto: string; apoio: boolean }[] = [];
  const incomodosJaNaTabela = !!opcoes.semMusculos && !h.tensos.length && !h.fracos.length;
  if (h.tensos.length && !opcoes.semMusculos) linhas.push({ rotulo: ROTULO_TENSOS, texto: h.tensos.join('; '), apoio: false });
  if (h.fracos.length && !opcoes.semMusculos) linhas.push({ rotulo: ROTULO_FRACOS, texto: h.fracos.join('; '), apoio: false });
  if (h.incomodos.length && !incomodosJaNaTabela) linhas.push({ rotulo: ROTULO_INCOMODOS, texto: h.incomodos.join('; '), apoio: false });
  const conduta = [h.alongar.length && `Alongar: ${h.alongar.join('; ')}.`, h.fortalecer.length && `Fortalecer: ${h.fortalecer.join('; ')}.`].filter(Boolean);
  if (conduta.length) linhas.push({ rotulo: ROTULO_SE_CONFIRMAR, texto: conduta.join(' '), apoio: false });
  const forca = [h.tensos.length + h.fracos.length > 0 && `Músculos: ${ROTULO_EVIDENCIA[h.evidenciaMusculos]}.`, h.incomodos.length > 0 && `Incômodos: ${ROTULO_EVIDENCIA[h.evidenciaIncomodos]}.`].filter(Boolean);
  linhas.push({ rotulo: ROTULO_PESQUISA, texto: `${forca.join(' ')} ${b.nota}`, apoio: true });
  if (h.fontes.length) linhas.push({ rotulo: ROTULO_FONTES, texto: h.fontes.map((id) => FONTES[id].rotulo).join('; '), apoio: true });
  return linhas;
}

export interface ResumoDaRevisao {
  total: number;
  revisados: number;
  pendentes: number;
  descartados: number;
  vaoParaOCliente: number;
}

export function resumoDaRevisao(itens: readonly ItemDoLaudo[]): ResumoDaRevisao {
  let pendentes = 0;
  let descartados = 0;
  let vaoParaOCliente = 0;
  for (const i of itens) {
    if (i.revisao.estado === 'pendente') pendentes++;
    else if (i.revisao.estado === 'descartado') descartados++;
    else if (i.revisao.mostrarCliente) vaoParaOCliente++;
  }
  return { total: itens.length, revisados: itens.length - pendentes, pendentes, descartados, vaoParaOCliente };
}

/** Idade em anos completos na data de referência; null se a data de nascimento faltar ou for inválida. */
export function idadeEmAnos(nascimento: string | null | undefined, em: Date = new Date()): number | null {
  if (!nascimento) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(nascimento);
  if (!m) return null;
  const [a, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  let idade = em.getFullYear() - a;
  if (em.getMonth() + 1 < mes || (em.getMonth() + 1 === mes && em.getDate() < dia)) idade--;
  return idade >= 0 && idade < 130 ? idade : null;
}

export interface ItemLiberado {
  posicao: PosicaoPostural;
  vista: string;
  regiao: string;
  valor: string;
  nivel: NivelDoLaudo;
  achado: string;
  causa?: string;
  conduta: string;
}

export interface LaudoLiberado {
  liberadoEm: string;
  itens: ItemLiberado[];
}

/**
 * O que o cliente vê: só os itens confirmados no exame físico e marcados para ele, com o texto final do profissional, da cabeça
 * aos pés (a ordem da tela do laudo e dos PDFs; na mesma medida, frente, perfil direito, perfil esquerdo e costas). Fica gravado
 * nessa ordem, qualquer que seja a de entrada: o cartão do cliente e o texto da nota só leem a lista como está.
 */
export function montarLaudoLiberado(itens: readonly ItemDoLaudo[], agora: Date = new Date()): LaudoLiberado {
  const vao = itens.filter((i) => i.revisao.estado === 'confirmado' && i.revisao.mostrarCliente);
  const ordenados = daCabecaAosPes(vao.map((i) => ({ id: i.medida.id, posicao: i.posicao, valor: i }))).map((x) => x.valor);
  return {
    liberadoEm: agora.toISOString(),
    itens: ordenados.map((i) => {
      const causa = i.revisao.causa?.trim();
      return {
        posicao: i.posicao,
        vista: ROTULO_VISTA_SESSAO[i.posicao],
        regiao: i.regiao,
        valor: i.medida.unidade ? '' : `${f1(i.medida.graus)}°`,
        nivel: i.classificacao.nivel,
        achado: i.revisao.achado?.trim() || i.sugestao.achado,
        ...(causa ? { causa } : {}),
        conduta: i.revisao.conduta?.trim() || i.sugestao.conduta,
      };
    }),
  };
}

export const TIPO_NOTA_LAUDO = 'laudo_postural';

/** `dados_extras` da nota do laudo: a revisão (rascunho do profissional) e, depois de liberar, o que o cliente vê. */
export interface DadosDoLaudo {
  esquema: 1;
  sessao_id: string;
  revisao: RevisaoDoLaudo;
  liberado: LaudoLiberado | null;
  /** Caminho no bucket `exames-clientes` da foto com marcações de cada posição. */
  fotos?: Partial<Record<PosicaoPostural, string>>;
  /** Só existe quando a avaliação foi arquivada; arquivar não muda o que o cliente vê do laudo liberado. */
  arquivada?: MarcaDeArquivo;
}

export const BUCKET_EXAMES = 'exames-clientes';

export function caminhoDaFotoPostural(pacienteId: string, sessaoId: string, posicao: PosicaoPostural): string {
  return `${pacienteId}/postural/${sessaoId}/${posicao}.jpg`;
}

/** Lê o `dados_extras` de uma nota do laudo de qualquer jeito que venha; devolve null se não for um laudo. */
export function lerDadosDoLaudo(v: unknown): DadosDoLaudo | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Partial<DadosDoLaudo>;
  if (typeof o.sessao_id !== 'string') return null;
  const revisao = o.revisao && typeof o.revisao === 'object' ? o.revisao : {};
  const lib = o.liberado;
  const liberado = lib && typeof lib === 'object' && Array.isArray(lib.itens) && typeof lib.liberadoEm === 'string' ? lib : null;
  const fotos = o.fotos && typeof o.fotos === 'object' ? o.fotos : undefined;
  const arquivada = lerMarcaDeArquivo(v);
  return { esquema: 1, sessao_id: o.sessao_id, revisao, liberado, ...(fotos ? { fotos } : {}), ...(arquivada ? { arquivada } : {}) };
}

/**
 * O que o portal do cliente mostra do prontuário postural: a análise angular crua nunca (é hipótese sem revisão), e o laudo
 * só depois de liberado pelo profissional.
 */
export function notaVisivelParaCliente(n: { tipo?: string | null; dados_extras?: unknown }): boolean {
  if (n.tipo === 'analise_angular') return false;
  if (n.tipo === TIPO_NOTA_LAUDO) return !!lerDadosDoLaudo(n.dados_extras)?.liberado;
  return true;
}

/** Seção da avaliação presencial que recebe os achados de exames levados pelo profissional. */
export const SECAO_ACHADOS_EXAMES = 'achados_exames';

/** A linha que entra na avaliação presencial quando o profissional leva um achado confirmado. */
export function linhaParaAvaliacao(item: ItemDoLaudo, dataDoExame: Date): string {
  const r = item.revisao;
  const valor = item.medida.unidade ? '' : ` ${f1(item.medida.graus)}°`;
  const nivel = item.classificacao.nivel === 'sem_classificacao' ? '' : ` (${ROTULO_NIVEL[item.classificacao.nivel].toLowerCase()})`;
  const partes = [
    `• Avaliação postural por foto (${dataDoExame.toLocaleDateString('pt-BR')}) · ${item.regiao}${valor}${nivel}, confirmado no exame físico: ${r.achado?.trim() || item.sugestao.achado}`,
    r.causa?.trim() && `Causa: ${r.causa.trim()}`,
    `Conduta: ${r.conduta?.trim() || item.sugestao.conduta}`,
  ];
  return partes.filter(Boolean).join(' ');
}

/** Devolve o `resultado` da avaliação com a linha acrescentada à seção de achados de exames (sem repetir a mesma linha). */
export function acrescentarNaAvaliacao(resultado: unknown, linha: string): Record<string, unknown> {
  const r = resultado && typeof resultado === 'object' && !Array.isArray(resultado) ? { ...(resultado as Record<string, unknown>) } : {};
  const secoes = r._secoes && typeof r._secoes === 'object' ? { ...(r._secoes as Record<string, unknown>) } : {};
  const editadas = secoes.editadas && typeof secoes.editadas === 'object' ? { ...(secoes.editadas as Record<string, unknown>) } : {};
  const atual = typeof editadas[SECAO_ACHADOS_EXAMES] === 'string' ? (editadas[SECAO_ACHADOS_EXAMES] as string).trim() : '';
  if (!atual.split('\n').includes(linha)) editadas[SECAO_ACHADOS_EXAMES] = atual ? `${atual}\n${linha}` : linha;
  secoes.editadas = editadas;
  r._secoes = secoes;
  return r;
}

/** Contagem da revisão guardada, para listar o exame no histórico sem remontar os itens. */
export function resumoDaRevisaoSalva(revisao: RevisaoDoLaudo) {
  const itens = Object.values(revisao);
  return {
    confirmados: itens.filter((i) => i.estado === 'confirmado').length,
    descartados: itens.filter((i) => i.estado === 'descartado').length,
    naAvaliacao: itens.filter((i) => !!i.naAvaliacao).length,
  };
}
