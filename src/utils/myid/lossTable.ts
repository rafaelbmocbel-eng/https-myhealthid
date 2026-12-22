// ═══════════════════════════════════════════════════════════
// MyID-100 v2.0 — Tabela de Perdas Não-Lineares
// Cada dimensão subtrai pontos de 100 (saúde perfeita)
// ═══════════════════════════════════════════════════════════

export interface BandaPerda {
  min: number;
  max: number;
  perda: number;
}

export interface DimensionLossConfig {
  peso_maximo: number;
  bandas: BandaPerda[];
  gatilho_critico?: number;
}

// Pesos calibrados por evidência (Oswestry/BPI, fear-avoidance model de Vlaeyen & Linton,
// STarT Back Tool, modelo biopsicossocial de Waddell): dor e fatores psicossociais
// (cabeça e emoções, sono) pesam mais que dimensões de hábito/comportamento (alimentação,
// hidratação), e "atividades do dia"/"sinais do corpo" pesam menos por serem mais
// consequência/sinal de alerta do que fator de risco independente.
export const TABELA_PERDAS: Record<string, DimensionLossConfig> = {
  D: {
    peso_maximo: 18,
    bandas: [
      { min: 0.0, max: 1.0, perda: 0 },
      { min: 1.0, max: 3.0, perda: 2.7 },
      { min: 3.0, max: 5.0, perda: 7.2 },
      { min: 5.0, max: 7.0, perda: 12.6 },
      { min: 7.0, max: 10.01, perda: 18 },
    ],
  },
  EFI: {
    peso_maximo: 8,
    bandas: [
      { min: 0.0, max: 2.0, perda: 0 },
      { min: 2.0, max: 4.0, perda: 2.7 },
      { min: 4.0, max: 6.0, perda: 5.3 },
      { min: 6.0, max: 8.0, perda: 6.9 },
      { min: 8.0, max: 10.01, perda: 8 },
    ],
  },
  P: {
    peso_maximo: 16,
    bandas: [
      { min: 0.0, max: 3.0, perda: 0 },
      { min: 3.0, max: 5.0, perda: 4.8 },
      { min: 5.0, max: 7.0, perda: 9.6 },
      { min: 7.0, max: 10.01, perda: 16 },
    ],
  },
  I: {
    peso_maximo: 5,
    bandas: [
      { min: 0.0, max: 0.5, perda: 0 },
      { min: 0.5, max: 1.5, perda: 2 },
      { min: 1.5, max: 2.5, perda: 4 },
      { min: 2.5, max: 10.01, perda: 5 },
    ],
  },
  R: {
    peso_maximo: 14,
    bandas: [
      { min: 0.0, max: 2.0, perda: 0 },
      { min: 2.0, max: 4.0, perda: 4.7 },
      { min: 4.0, max: 6.0, perda: 9.3 },
      { min: 6.0, max: 8.0, perda: 12.1 },
      { min: 8.0, max: 10.01, perda: 14 },
    ],
    gatilho_critico: 6.0,
  },
  C: {
    peso_maximo: 11,
    bandas: [
      { min: 0.0, max: 2.0, perda: 0 },
      { min: 2.0, max: 4.0, perda: 4.4 },
      { min: 4.0, max: 6.0, perda: 7.7 },
      { min: 6.0, max: 10.01, perda: 11 },
    ],
  },
  AF: {
    peso_maximo: 10,
    bandas: [
      { min: 0.0, max: 2.0, perda: 0 },
      { min: 2.0, max: 4.0, perda: 3.8 },
      { min: 4.0, max: 6.0, perda: 7.5 },
      { min: 6.0, max: 10.01, perda: 10 },
    ],
    gatilho_critico: 7.0,
  },
  HID: {
    peso_maximo: 6,
    bandas: [
      { min: 0.0, max: 2.0, perda: 0 },
      { min: 2.0, max: 4.0, perda: 2 },
      { min: 4.0, max: 6.0, perda: 4 },
      { min: 6.0, max: 10.01, perda: 6 },
    ],
  },
  NUT: {
    peso_maximo: 7,
    bandas: [
      { min: 0.0, max: 2.0, perda: 0 },
      { min: 2.0, max: 4.0, perda: 2.3 },
      { min: 4.0, max: 6.0, perda: 4.7 },
      { min: 6.0, max: 10.01, perda: 7 },
    ],
  },
  ERG: {
    peso_maximo: 8,
    bandas: [
      { min: 0.0, max: 2.0, perda: 0 },
      { min: 2.0, max: 4.0, perda: 3.2 },
      { min: 4.0, max: 6.0, perda: 6.4 },
      { min: 6.0, max: 10.01, perda: 8 },
    ],
    gatilho_critico: 8.0,
  },
  N: {
    peso_maximo: 2,
    bandas: [
      { min: 0.0, max: 1.0, perda: 0 },
      { min: 1.0, max: 2.0, perda: 0.8 },
      { min: 2.0, max: 3.0, perda: 1.6 },
      { min: 3.0, max: 10.01, perda: 2 },
    ],
    gatilho_critico: 6.0,
  },
};

// Medication penalties/bonuses
export const PENALIDADES_MEDICAMENTOS: Record<string, number> = {
  corticoide: -5,
  opioide: -4,
  ainh_cronico: -2,
  ansiolitico: -2,
  // Sem bônus (decisão do Rafael): tomar um remédio não é sinal de saúde — com
  // bônus, quem tomava amitriptilina ganhava nota. Continuam listados para o
  // profissional; só uso crônico de corticoide/opioide/AINE/relaxante desconta.
  antidepressivo_ssri: 0,
  antidepressivo_tricyclico: 0,
  antidepressivo_outro: 0,
  gabapentina: 0,
  ainh_esporadico: 0,
  suplementacao: 0,
};

export interface PerdaCalculada {
  score_bruto: number;
  perda_pontos: number;
  percentual_perda: number;
  banda: string;
  interpretacao: string;
  gatilho_critico: boolean;
}

export interface DriverPrimario {
  dimensao: string;
  score_bruto: number;
  perda_pontos: number;
  percentual_impacto: number;
  motivo: string;
}

export interface MyID100Result {
  pontuacao_inicial: 100;
  total_perdas: number;
  pontuacao_final: number;
  classificacao: string;
  cor: string;
  emoji: string;
  gatilhos_criticos_ativados: string[];
  driver_primario: DriverPrimario | null;
}

// Soma de todos os pesos_maximo = 105 (D18+EFI8+P16+I5+R14+C11+AF10+HID6+NUT7+ERG8+N2)
const TOTAL_MAX_LOSS = 105;

// Limiares alinhados às perdas REAIS de cada banda (perda_pontos vai de 0 ao
// peso_maximo da dimensão). Antes estavam calibrados para pesos antigos e o rótulo
// mais grave era inatingível (ex.: EFI perde no máx 8, mas "Limitação severa"
// exigia >=15 → uma limitação máxima aparecia como "leve"). Cada chave é o valor
// de perda da banda correspondente (ver TABELA_PERDAS acima).
const INTERPRETACAO_MAP: Record<string, Record<string, string>> = {
  D: { '0': 'Sem dor', '2.7': 'Dor leve', '7.2': 'Dor moderada', '12.6': 'Dor moderada-alta', '18': 'Dor severa' },
  EFI: { '0': 'Função normal', '2.7': 'Limitação leve', '5.3': 'Limitação moderada', '6.9': 'Limitação significativa', '8': 'Limitação severa' },
  P: { '0': 'Estável', '4.8': 'Kinesiofobia leve', '9.6': 'Kinesiofobia moderada', '16': 'Kinesiofobia alta' },
  I: { '0': 'Sem mudanças', '2': 'Mudanças leves', '4': 'Mudanças moderadas', '5': 'Mudanças recentes significativas' },
  R: { '0': 'Regulação ótima', '4.7': 'Desregulação leve', '9.3': 'Desregulação moderada', '12.1': 'Desregulação severa', '14': 'Desregulação crítica' },
  C: { '0': 'Contexto favorável', '4.4': 'Estresse contextual leve', '7.7': 'Estressor moderado', '11': 'Contexto adverso' },
  AF: { '0': 'Ativo', '3.8': 'Atividade insuficiente', '7.5': 'Inatividade moderada', '10': 'Inatividade crítica' },
  HID: { '0': 'Hidratação ótima', '2': 'Hidratação razoável', '4': 'Hidratação inadequada', '6': 'Desidratação' },
  NUT: { '0': 'Nutrição ótima', '2.3': 'Nutrição razoável', '4.7': 'Nutrição inadequada', '7': 'Déficit nutricional' },
  ERG: { '0': 'Ergonomia boa', '3.2': 'Ergonomia razoável', '6.4': 'Ergonomia ruim', '8': 'Ergonomia crítica' },
  N: { '0': 'Ruído mínimo', '0.8': 'Ruído leve', '1.6': 'Ruído moderado', '2': 'Ruído alto' },
};

// O rótulo vem da FAIXA em que a gravidade caiu (1ª faixa = 1º rótulo...).
// Antes comparava a perda interpolada com a perda "cheia" da faixa: dentro da
// faixa a perda interpolada é menor e o rótulo saía um nível abaixo (ex.: medo de
// movimento na faixa leve aparecia como "Estável").
function getInterpretacao(dim: string, indiceBanda: number): string {
  const map = INTERPRETACAO_MAP[dim];
  if (!map) return '';
  // Ordena pelas chaves numéricas: objetos JS põem chaves inteiras ('0', '18') antes.
  const rotulos = Object.entries(map).sort((x, y) => Number(x[0]) - Number(y[0])).map(([, d]) => d);
  return rotulos[Math.max(0, Math.min(rotulos.length - 1, indiceBanda))] || '';
}

// As bandas continuam sendo a fonte de calibração (mesmos pesos, mesmos limiares).
// Em vez de aplicar a perda "em degrau" (valor fixo dentro da faixa), interpolamos
// linearmente entre o ponto médio de cada faixa — isso elimina os saltos abruptos
// entre faixas adjacentes sem alterar a calibração original: nos pontos médios das
// faixas o valor interpolado é exatamente igual ao valor da tabela original.
function interpolarPerda(config: DimensionLossConfig, scoreBruto: number): number {
  const SCORE_MAX = 10;
  const ancoras = config.bandas.map(b => ({
    x: (b.min + Math.min(b.max, SCORE_MAX)) / 2,
    y: b.perda,
  }));

  if (scoreBruto <= ancoras[0].x) return ancoras[0].y;

  for (let i = 0; i < ancoras.length - 1; i++) {
    const atual = ancoras[i];
    const proxima = ancoras[i + 1];
    if (scoreBruto <= proxima.x) {
      const t = (scoreBruto - atual.x) / (proxima.x - atual.x);
      return atual.y + t * (proxima.y - atual.y);
    }
  }

  return ancoras[ancoras.length - 1].y;
}

/** Calculate the loss for a single dimension based on its raw score (0-10) */
export function calcularPerdaDimensao(dimensao: string, scoreBruto: number): PerdaCalculada {
  const config = TABELA_PERDAS[dimensao];
  if (!config) {
    return { score_bruto: scoreBruto, perda_pontos: 0, percentual_perda: 0, banda: '?', interpretacao: '', gatilho_critico: false };
  }

  const banda = config.bandas.find(b => scoreBruto >= b.min && scoreBruto < b.max)
    || config.bandas[config.bandas.length - 1];

  const perdaInterpolada = Math.round(interpolarPerda(config, scoreBruto) * 10) / 10;

  const gatilhoCritico = config.gatilho_critico !== undefined && scoreBruto >= config.gatilho_critico;

  return {
    score_bruto: scoreBruto,
    perda_pontos: perdaInterpolada,
    percentual_perda: (perdaInterpolada / TOTAL_MAX_LOSS) * 100,
    banda: `${banda.min}-${banda.max}`,
    interpretacao: getInterpretacao(dimensao, config.bandas.indexOf(banda)),
    gatilho_critico: gatilhoCritico,
  };
}

/** Calculate medication bonus/penalty */
export function calcularPerdaMedicamentos(meds: {
  daily_nsaid?: boolean;
  antidepressant?: boolean;
  antidepressant_type?: string;
  muscle_relaxant?: boolean;
  corticoid?: boolean;
  supplementation?: boolean;
  opioide?: boolean;
  gabapentina?: boolean;
}): { perda_pontos: number; medicamentos: string[] } {
  let penalty = 0;
  const medicamentos: string[] = [];

  if (meds.corticoid) { penalty += PENALIDADES_MEDICAMENTOS.corticoide; medicamentos.push('Corticóide'); }
  if (meds.daily_nsaid) { penalty += PENALIDADES_MEDICAMENTOS.ainh_cronico; medicamentos.push('AINE diário'); }
  if (meds.muscle_relaxant) { penalty += PENALIDADES_MEDICAMENTOS.ansiolitico; medicamentos.push('Relaxante muscular'); }
  if (meds.antidepressant) {
    const tipo = meds.antidepressant_type || 'ssri';
    const bonus = tipo === 'tricyclic'
      ? PENALIDADES_MEDICAMENTOS.antidepressivo_tricyclico
      : tipo === 'ssri'
        ? PENALIDADES_MEDICAMENTOS.antidepressivo_ssri
        : PENALIDADES_MEDICAMENTOS.antidepressivo_outro;
    penalty += bonus;
    medicamentos.push(tipo === 'tricyclic' ? 'Antidepressivo tricíclico' : 'Antidepressivo');
  }
  if (meds.supplementation) { penalty += PENALIDADES_MEDICAMENTOS.suplementacao; medicamentos.push('Suplementação'); }
  if (meds.opioide) { penalty += PENALIDADES_MEDICAMENTOS.opioide; medicamentos.push('Opioide'); }
  if (meds.gabapentina) { penalty += PENALIDADES_MEDICAMENTOS.gabapentina; medicamentos.push('Gabapentina'); }

  return { perda_pontos: penalty, medicamentos };
}

// Cada sinal de alerta tira 3 pontos da nota (no máximo 15). A tela de perdas e o
// cálculo usam estas mesmas constantes, para a lista sempre fechar com a nota.
export const PERDA_POR_ALERTA = 3;
export const PERDA_MAXIMA_ALERTAS = 15;

export function perdaPorAlertas(quantidade: number): number {
  return Math.min(Math.max(0, quantidade) * PERDA_POR_ALERTA, PERDA_MAXIMA_ALERTAS);
}

/** Soma tudo o que a nota desconta: dimensões + sinais de alerta + medicação (med < 0 desconta; > 0 devolve). */
export function totalPerdasMyID(perdas: Record<string, PerdaCalculada>, alertasAtivos: number, med: number): number {
  const dimensoes = Object.values(perdas).reduce((soma, p) => soma + p.perda_pontos, 0);
  return dimensoes + perdaPorAlertas(alertasAtivos) - med;
}

// Resultados salvos antes da troca de nomes (jun–out/2026) ainda trazem "CRÍTICO".
// Só vale para quem tem nota MyID-100: no formato antigo (ID Final, 0–50) "CRÍTICO"
// era outra faixa e não pode ser trocado.
const NOMES_ANTIGOS_MYID100: Record<string, string> = {
  'CRÍTICO SEVERO': 'ATENÇÃO PRIORITÁRIA',
  'CRÍTICO': 'ATENÇÃO',
};

export function nomeAtualDaClassificacao(nome: string | null | undefined, temNotaMyID100: boolean): string {
  if (!nome) return '';
  if (!temNotaMyID100) return nome;
  return NOMES_ANTIGOS_MYID100[nome.trim().toUpperCase()] ?? nome;
}

/** Main MyID-100 classification */
export function classificarMyID100(score: number, temGatilhoCritico?: boolean, temSinalDeAlerta?: boolean): {
  nome: string; cor: string; emoji: string;
} {
  // Nomes suavizados para o paciente (evitar "crítico" — gera preocupação
  // exacerbada). A severidade segue sinalizada pela cor e pela nota.
  if (score <= 29) {
    return { nome: 'ATENÇÃO PRIORITÁRIA', cor: '#7F1D1D', emoji: '🔴' };
  } else if (score <= 49) {
    return { nome: 'ATENÇÃO', cor: '#DC2626', emoji: '🟠' };
  } else if (score <= 69) {
    return { nome: 'MODERADO', cor: '#F59E0B', emoji: '🟠' };
  } else if (temSinalDeAlerta === true) {
    // Febre, dor noturna, perda de peso etc. pedem avaliação clínica: com sinal de
    // alerta marcado a nota não pode aparecer como "BOM" nem "EXCELENTE" (verde).
    return { nome: 'MODERADO', cor: '#F59E0B', emoji: '🟠' };
  } else if (score <= 84) {
    // Se há gatilho crítico ativo e score está em BOM, rebaixar para MODERADO
    if (temGatilhoCritico === true) {
      return { nome: 'MODERADO', cor: '#F59E0B', emoji: '🟠' };
    }
    return { nome: 'BOM', cor: '#FBBF24', emoji: '🟡' };
  } else {
    return { nome: 'EXCELENTE', cor: '#10B981', emoji: '🟢' };
  }
}

/** Identify the primary driver (dimension causing most loss) */
export function identificarDriver(perdas: Record<string, PerdaCalculada>): DriverPrimario | null {
  let maxPerda = 0;
  let driver: DriverPrimario | null = null;

  for (const [dimensao, dados] of Object.entries(perdas)) {
    if (dimensao === 'MED') continue;
    const pesoAjustado = dados.perda_pontos * (dados.gatilho_critico ? 1.5 : 1);

    if (pesoAjustado > maxPerda) {
      maxPerda = pesoAjustado;
      driver = {
        dimensao,
        score_bruto: dados.score_bruto,
        perda_pontos: dados.perda_pontos,
        percentual_impacto: dados.percentual_perda,
        motivo: dados.gatilho_critico
          ? 'Maior perda de pontos + gatilho crítico'
          : 'Maior perda de pontos',
      };
    }
  }

  return driver;
}

/** Identify the top 3 co-drivers (dimensions with highest weighted loss) */
export function identificarCoDrivers(perdas: Record<string, PerdaCalculada>): DriverPrimario[] {
  const ranking: Array<{ dimensao: string; pesoAjustado: number; dados: PerdaCalculada }> = [];

  for (const [dimensao, dados] of Object.entries(perdas)) {
    if (dimensao === 'MED' || dados.perda_pontos === 0) continue;
    const pesoAjustado = dados.perda_pontos * (dados.gatilho_critico ? 1.5 : 1);
    ranking.push({ dimensao, pesoAjustado, dados });
  }

  ranking.sort((a, b) => b.pesoAjustado - a.pesoAjustado);

  return ranking.slice(0, 3).map(item => ({
    dimensao: item.dimensao,
    score_bruto: item.dados.score_bruto,
    perda_pontos: item.dados.perda_pontos,
    percentual_impacto: item.dados.percentual_perda,
    motivo: item.dados.gatilho_critico
      ? 'Maior perda de pontos + gatilho crítico'
      : 'Maior perda de pontos',
  }));
}

// ── Dimension Labels ──
export const DIMENSION_LABELS: Record<string, string> = {
  D: 'Dor',
  EFI: 'Funcionalidade',
  P: 'Psicológico',
  I: 'Inércia',
  R: 'Regulação',
  C: 'Contexto',
  AF: 'Atividade Física',
  HID: 'Hidratação',
  NUT: 'Nutrição',
  ERG: 'Ergonomia',
  N: 'Ruído Sistêmico',
  MED: 'Medicação',
};

// ── Dimension Colors ──
export const DIMENSION_COLORS: Record<string, string> = {
  D: '#EF4444',
  EFI: '#F97316',
  P: '#F59E0B',
  I: '#FCD34D',
  R: '#8B5CF6',
  C: '#6366F1',
  AF: '#3B82F6',
  HID: '#0EA5E9',
  NUT: '#06B6D4',
  ERG: '#14B8A6',
  N: '#64748B',
  MED: '#10B981',
};

// ── Classification Text Templates ──
export const TEMPLATES_INTERPRETACAO: Record<string, { titulo: string; descricao: string; recomendacao: string }> = {
  EXCELENTE: {
    titulo: '🟢 SAÚDE EXCELENTE',
    descricao: 'Seu perfil de saúde está em ótimo estado. Foco em manutenção e prevenção.',
    recomendacao: 'Continue com seus hábitos saudáveis. Reavaliação em 6-12 meses.',
  },
  BOM: {
    titulo: '🟡 BOA SAÚDE',
    descricao: 'Seu perfil é bom, mas há espaço para otimização.',
    recomendacao: 'Tratamento conservador. Ajustes em estilo de vida podem trazer melhorias significativas.',
  },
  MODERADO: {
    titulo: '🟠 SOBRECARGA MODERADA',
    descricao: 'Seu sistema está sob sobrecarga moderada. Intervenção ativa é recomendada.',
    recomendacao: 'Tratamento fisioterapêutico + ajustes de estilo de vida. Prognóstico bom com adesão.',
  },
  // Chaves realmente retornadas por classificarMyID100 (nomes suavizados para o
  // paciente). Antes faltavam → o caso mais grave ficava sem recomendação ou
  // caía no texto de "moderado", subestimando a severidade.
  'ATENÇÃO': {
    titulo: '🟠 REQUER ATENÇÃO',
    descricao: 'Seu sistema está sob sobrecarga importante. Intervenção ativa e acompanhamento próximo são recomendados.',
    recomendacao: 'Abordagem multidisciplinar (fisio + apoio psicológico quando indicado). Foco no seu driver primário. Acompanhamento presencial recomendado.',
  },
  'ATENÇÃO PRIORITÁRIA': {
    titulo: '🔴 ATENÇÃO PRIORITÁRIA',
    descricao: 'Sinais de sobrecarga em várias frentes. Cuidar disso é prioridade agora.',
    recomendacao: 'Intervenção multidisciplinar prioritária e acompanhamento presencial. Se houver sinais de alerta, procure avaliação médica.',
  },
  CRÍTICO: {
    titulo: '🔴 SITUAÇÃO CRÍTICA',
    descricao: 'Seu sistema está em sobrecarga crítica. Intervenção urgente é necessária.',
    recomendacao: 'Abordagem multidisciplinar urgente (fisio + psico + médico). Foco no driver primário.',
  },
  'CRÍTICO SEVERO': {
    titulo: '🆘 SITUAÇÃO CRÍTICA SEVERA',
    descricao: 'Seu sistema está em colapso funcional. Sobrecarga crítica em múltiplas dimensões.',
    recomendacao: 'Intervenção multidisciplinar urgente e prioritária. Avaliação médica imediata recomendada.',
  },
};

/** Dimensões de CAPACIDADE (maior = melhor). As demais (D, P, I, N) são demanda/carga (maior = pior). */
export const DIMENSOES_CAPACIDADE = new Set(['R', 'C', 'AF', 'HID', 'NUT', 'ERG', 'EFI']);

/** Quanto a dimensão pesa contra o paciente (0 = ótimo, 10 = pior), qualquer que seja a direção. */
export function gravidadeDimensao(key: string, valor: number): number {
  return DIMENSOES_CAPACIDADE.has(key) ? 10 - valor : valor;
}

/**
 * Como cada dimensão é MOSTRADA (modelo do Rafael):
 * - "reserva" (anéis internos: o que sustenta) → nota, maior = melhor.
 * - "carga" (anéis externos: o que pesa) → intensidade, maior = pior.
 * Funcionalidade (EFI) é calculada como nota, mas aparece no grupo de cargas
 * como "limitação" (10 − EFI). Em qualquer caso, quanto pior, mais o MyID perde.
 */
export type GrupoExibicao = 'reserva' | 'carga';
export function grupoExibicao(key: string): GrupoExibicao {
  return ['R', 'C', 'AF', 'HID', 'NUT', 'ERG'].includes(key) ? 'reserva' : 'carga';
}
export function valorExibido(key: string, bruto: number): number {
  const v = key === 'EFI' ? 10 - bruto : bruto;
  return Math.max(0, Math.min(10, v));
}
