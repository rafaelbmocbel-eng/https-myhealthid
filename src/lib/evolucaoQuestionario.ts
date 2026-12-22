import { INSTRUMENTOS, rotuloParaCliente, type InstrumentoId } from '@/lib/instrumentosClinicos';
import { dataCurta } from '@/lib/formatoQuestionario';

// Evolução de cada questionário no "Seu mapa" (decisões do Rafael, 22/12/2026): o cliente vê se mudou desde a vez anterior,
// em três palavras que não assustam, e abre um gráfico com as datas. Este arquivo só calcula; não importa mapaCliente nem
// retornoQuestionario porque o mapa importa este (evita ciclo).

export type TipoDeMudanca = 'melhorou' | 'parecido' | 'dificil';
export type TipoDaEvolucao = 'primeira' | TipoDeMudanca;

export const ROTULO_DA_EVOLUCAO: Record<TipoDaEvolucao, string> = {
  primeira: 'Primeira resposta',
  melhorou: 'Melhorou',
  parecido: 'Parecido',
  dificil: 'Mais difícil que antes',
};

interface RegraDeEvolucao {
  /** Faixas da melhor para a pior. */
  faixas: readonly string[];
  /** "nota": o gráfico usa a nota no eixo; "faixa": usa a posição da faixa (quando a nota sozinha não decide a faixa). */
  grafico: 'nota' | 'faixa';
  /** Limites das faixas no eixo da nota, do menor valor ao maior (um a mais que as faixas). Só no gráfico por nota. */
  cortes?: readonly number[];
  menorMelhor: boolean;
  /** Sugestão de quando refazer; só aparece como frase, sem lembrete. */
  diasParaRefazer: number;
}

// Sem PAR-Q+: é uma triagem de segurança para exercício, não algo que "melhora".
const REGRAS: Partial<Record<InstrumentoId, RegraDeEvolucao>> = {
  phq9: {
    faixas: ['humor_minimo', 'humor_leve', 'humor_moderado', 'humor_mod_grave', 'humor_grave'],
    grafico: 'nota', cortes: [0, 4.5, 9.5, 14.5, 19.5, 27], menorMelhor: true, diasParaRefazer: 28,
  },
  phq4: {
    faixas: ['normal', 'leve', 'moderado', 'grave'],
    grafico: 'nota', cortes: [0, 2.5, 5.5, 8.5, 12], menorMelhor: true, diasParaRefazer: 28,
  },
  pss10: {
    faixas: ['estresse_baixo', 'estresse_moderado', 'estresse_alto'],
    grafico: 'nota', cortes: [0, 13.5, 26.5, 40], menorMelhor: true, diasParaRefazer: 28,
  },
  isi: {
    faixas: ['sem_insonia', 'insonia_subliminar', 'insonia_moderada', 'insonia_grave'],
    grafico: 'nota', cortes: [0, 7.5, 14.5, 21.5, 28], menorMelhor: true, diasParaRefazer: 28,
  },
  whoqol: {
    faixas: ['qv_boa', 'qv_moderada', 'qv_baixa'],
    grafico: 'nota', cortes: [0, 49.5, 69.5, 100], menorMelhor: false, diasParaRefazer: 90,
  },
  psfs: {
    faixas: ['boa_funcao', 'funcao_moderada', 'funcao_reduzida'],
    grafico: 'nota', cortes: [0, 4, 7, 10], menorMelhor: false, diasParaRefazer: 28,
  },
  sbst: {
    faixas: ['baixo_risco', 'medio_risco', 'alto_risco'],
    grafico: 'faixa', menorMelhor: true, diasParaRefazer: 28,
  },
  nmq: {
    faixas: ['sem_queixa', 'localizado', 'difuso'],
    grafico: 'faixa', menorMelhor: true, diasParaRefazer: 90,
  },
  ipaq: {
    faixas: ['ativo', 'pouco_ativo', 'sedentario'],
    grafico: 'faixa', menorMelhor: true, diasParaRefazer: 90,
  },
};

/** Nome curto da área, para a linha da lista (o nome completo do questionário vai na folha). */
export const AREA_DO_INSTRUMENTO: Record<InstrumentoId, string> = {
  phq9: 'Humor',
  phq4: 'Humor e ansiedade',
  pss10: 'Estresse',
  isi: 'Sono',
  sbst: 'Dor',
  nmq: 'Corpo',
  ipaq: 'Movimento',
  whoqol: 'Vida',
  psfs: 'Atividades',
  parq: 'Exercício',
};

/** Subtítulo da folha. Troca o nome oficial quando ele assusta (ISI: "Índice de Gravidade de Insônia"). */
const SUBTITULO_PARA_CLIENTE: Partial<Record<InstrumentoId, string>> = {
  isi: 'Como está o seu sono',
  sbst: 'Como está a sua dor',
};

export function subtituloParaCliente(instrumento: InstrumentoId): string {
  return SUBTITULO_PARA_CLIENTE[instrumento] ?? INSTRUMENTOS[instrumento].nome;
}

export interface LinhaDoHistorico {
  instrumento: string;
  escore: number | null;
  classificacao: string | null;
  created_at?: string | null;
}

export interface PontoDaEvolucao {
  /** ISO. */
  data: string;
  escore: number | null;
  classificacao: string;
}

export interface EvolucaoDoResultado {
  instrumento: InstrumentoId;
  /** Do mais antigo ao mais recente. */
  pontos: PontoDaEvolucao[];
  tipo: TipoDaEvolucao;
  /** ISO: a partir de quando a frase "você pode refazer" vale. */
  refazerDesde: string;
}

/** O gráfico mostra no máximo as últimas respostas, para os pontos não se amontoarem. */
export const MAX_PONTOS_DA_EVOLUCAO = 10;

const DIA_MS = 24 * 60 * 60 * 1000;

function numero(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function temRegraDeEvolucao(instrumento: string): instrumento is InstrumentoId {
  return instrumento in REGRAS;
}

export function graficoDoInstrumento(instrumento: InstrumentoId): 'nota' | 'faixa' | null {
  return REGRAS[instrumento]?.grafico ?? null;
}

export function menorEMelhor(instrumento: InstrumentoId): boolean {
  return REGRAS[instrumento]?.menorMelhor ?? true;
}

/** Mudança entre duas faixas do mesmo questionário. Só a mudança de faixa conta; a nota dentro da faixa é "parecido". */
export function mudancaEntreFaixas(instrumento: InstrumentoId, de: string, para: string): TipoDeMudanca {
  const faixas = REGRAS[instrumento]?.faixas ?? [];
  const rDe = faixas.indexOf(de);
  const rPara = faixas.indexOf(para);
  if (rDe < 0 || rPara < 0 || rDe === rPara) return 'parecido';
  return rPara < rDe ? 'melhorou' : 'dificil';
}

/** A melhor faixa do questionário (a primeira da lista, da melhor para a pior). */
export function ehMelhorFaixa(instrumento: InstrumentoId, classificacao: string): boolean {
  const faixas = REGRAS[instrumento]?.faixas ?? [];
  return faixas.length > 0 && faixas[0] === classificacao;
}

/** Cada questionário com mais de uma resposta vira uma evolução; com uma só, "primeira resposta". Linhas sem data ou faixa são ignoradas. */
export function montarEvolucoes(linhas: readonly LinhaDoHistorico[]): Partial<Record<InstrumentoId, EvolucaoDoResultado>> {
  const porInstrumento = new Map<InstrumentoId, { ponto: PontoDaEvolucao; ordem: number; t: number }[]>();

  linhas.forEach((l, ordem) => {
    if (!temRegraDeEvolucao(l.instrumento) || !l.classificacao || !l.created_at) return;
    const regra = REGRAS[l.instrumento] as RegraDeEvolucao;
    const t = new Date(l.created_at).getTime();
    if (Number.isNaN(t) || !regra.faixas.includes(l.classificacao)) return;
    const escore = numero(l.escore);
    if (regra.grafico === 'nota' && escore == null) return;
    const lista = porInstrumento.get(l.instrumento) ?? [];
    lista.push({ ponto: { data: new Date(t).toISOString(), escore, classificacao: l.classificacao }, ordem, t });
    porInstrumento.set(l.instrumento, lista);
  });

  const evolucoes: Partial<Record<InstrumentoId, EvolucaoDoResultado>> = {};
  for (const [instrumento, lista] of porInstrumento) {
    // As linhas chegam da mais nova para a mais antiga: no mesmo instante, a de índice maior é a mais antiga.
    lista.sort((a, b) => a.t - b.t || b.ordem - a.ordem);
    const pontos = lista.map((x) => x.ponto).slice(-MAX_PONTOS_DA_EVOLUCAO);
    const ultimo = pontos[pontos.length - 1];
    const anterior = pontos[pontos.length - 2];
    const regra = REGRAS[instrumento] as RegraDeEvolucao;
    evolucoes[instrumento] = {
      instrumento,
      pontos,
      tipo: anterior ? mudancaEntreFaixas(instrumento, anterior.classificacao, ultimo.classificacao) : 'primeira',
      refazerDesde: new Date(new Date(ultimo.data).getTime() + regra.diasParaRefazer * DIA_MS).toISOString(),
    };
  }
  return evolucoes;
}

export function temHistorico(e: EvolucaoDoResultado | undefined): e is EvolucaoDoResultado {
  return !!e && e.pontos.length > 1;
}

/** Linha curta da lista do mapa. */
export function linhaDaEvolucao(e: EvolucaoDoResultado, agora: Date = new Date()): string {
  const ultimo = e.pontos[e.pontos.length - 1];
  const anterior = e.pontos[e.pontos.length - 2];
  if (e.tipo === 'primeira' || !anterior) return fraseDeRefazer(e, agora, 'para ver se mudou');
  const quando = dataCurta(anterior.data, agora);
  if (e.tipo === 'parecido') return `Mesma faixa desde ${quando}.`;
  return `Desde ${quando}: ${rotuloParaCliente(anterior.classificacao)} para ${rotuloParaCliente(ultimo.classificacao)}.`;
}

/** "Refaça a partir de 17/01 para ver se mudou." ou, passada a data, "Você já pode refazer ...". */
export function fraseDeRefazer(e: EvolucaoDoResultado, agora: Date, finalidade: string): string {
  if (new Date(e.refazerDesde).getTime() <= agora.getTime()) return `Você já pode refazer ${finalidade}.`;
  return `Refaça a partir de ${dataCurta(e.refazerDesde, agora)} ${finalidade}.`;
}

/** "Você pode refazer a partir de 17/01." ou, passada a data, "Você já pode refazer." */
export function frasePodeRefazer(e: EvolucaoDoResultado, agora: Date = new Date()): string {
  const motivo = 'Refazer mostra se a mudança continua.';
  if (new Date(e.refazerDesde).getTime() <= agora.getTime()) return `Você já pode refazer. ${motivo}`;
  return `Você pode refazer a partir de ${dataCurta(e.refazerDesde, agora)}. ${motivo}`;
}

export interface TrechoDaFrase {
  texto: string;
  negrito?: boolean;
}

/** Frase do topo da folha. As faixas vão em negrito. */
export function fraseDaMudanca(e: EvolucaoDoResultado, agora: Date = new Date()): TrechoDaFrase[] {
  const ultimo = e.pontos[e.pontos.length - 1];
  const anterior = e.pontos[e.pontos.length - 2];
  if (!anterior) return [{ texto: 'Esta é a sua primeira resposta. Refazer mais adiante mostra a evolução.' }];
  const de = rotuloParaCliente(anterior.classificacao);
  const para = rotuloParaCliente(ultimo.classificacao);
  const quando = dataCurta(ultimo.data, agora);
  if (e.tipo === 'parecido') {
    return [{ texto: 'Você continua na mesma faixa: ' }, { texto: para, negrito: true }, { texto: '.' }];
  }
  const base: TrechoDaFrase[] = [
    { texto: e.tipo === 'melhorou' ? `Em ${quando} você saiu de ` : `Em ${quando} você foi de ` },
    { texto: de, negrito: true },
    { texto: ' para ' },
    { texto: para, negrito: true },
    { texto: '.' },
  ];
  if (e.tipo === 'dificil') {
    base.push({ texto: ' Isso acontece. Se continuar pesando, vale conversar com um profissional de saúde.' });
  }
  return base;
}

export interface FaixaDoEixo {
  classificacao: string;
  de: number;
  ate: number;
}

export interface EixoDoGrafico {
  porNota: boolean;
  /** Da faixa de menor valor no eixo para a de maior. Só as faixas até a pior em que a pessoa esteve. */
  faixas: FaixaDoEixo[];
  min: number;
  max: number;
  /** Posição do ponto no eixo (a nota, ou o índice da faixa quando o gráfico é por faixa). */
  valor: (p: PontoDaEvolucao) => number;
}

/** Eixo do gráfico. Não desenha as faixas piores que a pessoa nunca atingiu, para não assustar. */
export function eixoDoGrafico(e: EvolucaoDoResultado): EixoDoGrafico | null {
  const regra = REGRAS[e.instrumento];
  if (!regra || e.pontos.length === 0) return null;
  const { faixas, grafico, cortes, menorMelhor } = regra;
  const porNota = grafico === 'nota' && !!cortes;
  const piorRank = Math.max(...e.pontos.map((p) => faixas.indexOf(p.classificacao)));

  // Ordem no eixo: da menor para a maior posição.
  const crescente = porNota && !menorMelhor ? [...faixas].reverse() : [...faixas];
  const visiveis: FaixaDoEixo[] = [];
  crescente.forEach((classificacao, i) => {
    if (faixas.indexOf(classificacao) > piorRank) return;
    const de = porNota ? (cortes as readonly number[])[i] : i - 0.5;
    const ate = porNota ? (cortes as readonly number[])[i + 1] : i + 0.5;
    visiveis.push({ classificacao, de, ate });
  });
  if (visiveis.length === 0) return null;
  return {
    porNota,
    faixas: visiveis,
    min: visiveis[0].de,
    max: visiveis[visiveis.length - 1].ate,
    valor: (p) => (porNota ? (p.escore ?? 0) : faixas.indexOf(p.classificacao)),
  };
}

/** Mensagem do eixo sob o gráfico. */
export function dicaDoGrafico(instrumento: InstrumentoId): string {
  const regra = REGRAS[instrumento];
  if (regra?.grafico === 'faixa') return 'Cada ponto mostra a faixa da resposta. As cores indicam o grupo.';
  return `${regra?.menorMelhor ? 'Nota menor é melhor' : 'Nota maior é melhor'}. As faixas coloridas mostram em que grupo cada nota cai.`;
}
