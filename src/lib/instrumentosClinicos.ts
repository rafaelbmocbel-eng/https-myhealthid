// Instrumentos clínicos validados (versões em português) + motor adaptativo.
// O MyID é o triador: cada instrumento só é recomendado quando a dimensão
// correspondente indica necessidade — nada de bateria fixa duplicando perguntas.
// Escores e classificações seguem os pontos de corte da literatura.

export type InstrumentoId = 'parq' | 'psfs' | 'sbst' | 'isi' | 'phq4' | 'ipaq' | 'pss10' | 'nmq' | 'whoqol';

export interface PerguntaInstrumento {
  id: string;
  texto: string;
  opcoes: { valor: number; rotulo: string }[];
}

export interface Instrumento {
  id: InstrumentoId;
  nome: string;
  sigla: string;
  descricao: string;
  tempoEstimado: string;
  perguntas: PerguntaInstrumento[];
  /** PSFS usa atividades livres em vez de perguntas fechadas */
  atividadesLivres?: boolean;
  /** Maior escore possível, quando o escore é uma soma ou média com teto (mostra "11 de 28"). */
  escoreMax?: number;
  pontuar: (respostas: Record<string, number>) => { escore: number; classificacao: string };
}

const SIM_NAO = [
  { valor: 1, rotulo: 'Sim' },
  { valor: 0, rotulo: 'Não' },
];

const CONCORDO = [
  { valor: 1, rotulo: 'Concordo' },
  { valor: 0, rotulo: 'Discordo' },
];

const FREQ_0_3 = [
  { valor: 0, rotulo: 'Nenhum dia' },
  { valor: 1, rotulo: 'Vários dias' },
  { valor: 2, rotulo: 'Mais da metade dos dias' },
  { valor: 3, rotulo: 'Quase todos os dias' },
];

// PSS-10: 0 Nunca … 4 Sempre (itens 4,5,7,8 invertidos)
const PSS_ESC = [
  { valor: 0, rotulo: 'Nunca' },
  { valor: 1, rotulo: 'Quase nunca' },
  { valor: 2, rotulo: 'Às vezes' },
  { valor: 3, rotulo: 'Com frequência' },
  { valor: 4, rotulo: 'Muito frequentemente' },
];

// IPAQ (triagem): dias por semana em faixas
const DIAS_SEM = [
  { valor: 0, rotulo: 'Nenhum dia' },
  { valor: 1, rotulo: '1 a 2 dias' },
  { valor: 2, rotulo: '3 a 4 dias' },
  { valor: 3, rotulo: '5 dias ou mais' },
];
const HORAS_SENTADO = [
  { valor: 0, rotulo: 'Menos de 4h' },
  { valor: 1, rotulo: '4 a 6h' },
  { valor: 2, rotulo: '6 a 8h' },
  { valor: 3, rotulo: 'Mais de 8h' },
];

// WHOQOL-bref — âncoras 1..5 por tipo de pergunta (itens 3,4,26 invertidos).
const WQ_AVAL = [
  { valor: 1, rotulo: 'Muito ruim' }, { valor: 2, rotulo: 'Ruim' }, { valor: 3, rotulo: 'Nem ruim nem boa' }, { valor: 4, rotulo: 'Boa' }, { valor: 5, rotulo: 'Muito boa' },
];
const WQ_SATISF = [
  { valor: 1, rotulo: 'Muito insatisfeito(a)' }, { valor: 2, rotulo: 'Insatisfeito(a)' }, { valor: 3, rotulo: 'Nem satisfeito nem insatisfeito' }, { valor: 4, rotulo: 'Satisfeito(a)' }, { valor: 5, rotulo: 'Muito satisfeito(a)' },
];
const WQ_QUANTO = [
  { valor: 1, rotulo: 'Nada' }, { valor: 2, rotulo: 'Muito pouco' }, { valor: 3, rotulo: 'Mais ou menos' }, { valor: 4, rotulo: 'Bastante' }, { valor: 5, rotulo: 'Extremamente' },
];
const WQ_FREQ_NEG = [
  { valor: 1, rotulo: 'Nunca' }, { valor: 2, rotulo: 'Algumas vezes' }, { valor: 3, rotulo: 'Frequentemente' }, { valor: 4, rotulo: 'Muito frequentemente' }, { valor: 5, rotulo: 'Sempre' },
];

export const INSTRUMENTOS: Record<InstrumentoId, Instrumento> = {
  parq: {
    id: 'parq',
    nome: 'Prontidão para Atividade Física',
    sigla: 'PAR-Q+',
    descricao: 'Sete perguntas de segurança antes de começar ou intensificar exercícios.',
    tempoEstimado: '1 min',
    perguntas: [
      { id: 'q1', texto: 'Algum médico já disse que você tem um problema de coração OU pressão alta?', opcoes: SIM_NAO },
      { id: 'q2', texto: 'Você sente dor no peito em repouso, nas atividades do dia a dia ou quando faz atividade física?', opcoes: SIM_NAO },
      { id: 'q3', texto: 'Você perde o equilíbrio por tontura OU perdeu a consciência nos últimos 12 meses?', opcoes: SIM_NAO },
      { id: 'q4', texto: 'Você já foi diagnosticado com alguma outra condição crônica de saúde (além de coração ou pressão)?', opcoes: SIM_NAO },
      { id: 'q5', texto: 'Você toma atualmente medicamentos receitados para alguma condição crônica?', opcoes: SIM_NAO },
      { id: 'q6', texto: 'Você tem (ou teve nos últimos 12 meses) algum problema em osso, articulação ou músculo que possa piorar com atividade física?', opcoes: SIM_NAO },
      { id: 'q7', texto: 'Algum médico já disse que você só deve fazer atividade física com supervisão médica?', opcoes: SIM_NAO },
    ],
    pontuar: (r) => {
      const sims = Object.values(r).reduce((s, v) => s + (v || 0), 0);
      return sims === 0
        ? { escore: 0, classificacao: 'liberado' }
        : { escore: sims, classificacao: 'requer_atencao' };
    },
  },

  psfs: {
    id: 'psfs',
    escoreMax: 10,
    nome: 'Escala Funcional Específica do Paciente',
    sigla: 'PSFS',
    descricao: 'Escolha 3 atividades importantes para você que estão difíceis de fazer e dê uma nota de 0 (incapaz) a 10 (consigo como antes).',
    tempoEstimado: '2 min',
    atividadesLivres: true,
    perguntas: [],
    pontuar: (r) => {
      const notas = ['a1', 'a2', 'a3'].map(k => r[k]).filter(v => typeof v === 'number');
      const media = notas.length ? notas.reduce((s, v) => s + v, 0) / notas.length : 0;
      const escore = Math.round(media * 10) / 10;
      const classificacao = escore >= 7 ? 'boa_funcao' : escore >= 4 ? 'funcao_moderada' : 'funcao_reduzida';
      return { escore, classificacao };
    },
  },

  sbst: {
    id: 'sbst',
    escoreMax: 9,
    nome: 'START Back — risco da dor',
    sigla: 'SBST',
    descricao: 'Nove perguntas sobre como a dor afetou você nas últimas 2 semanas.',
    tempoEstimado: '2 min',
    perguntas: [
      { id: 'q1', texto: 'Minha dor se espalhou pela(s) perna(s) nas últimas 2 semanas.', opcoes: CONCORDO },
      { id: 'q2', texto: 'Eu tive dor no ombro ou no pescoço em algum momento nas últimas 2 semanas.', opcoes: CONCORDO },
      { id: 'q3', texto: 'Eu só caminhei distâncias curtas por causa da minha dor.', opcoes: CONCORDO },
      { id: 'q4', texto: 'Nas últimas 2 semanas, me vesti mais devagar do que o normal por causa da dor.', opcoes: CONCORDO },
      { id: 'q5', texto: 'Não é seguro uma pessoa com a minha condição ser fisicamente ativa.', opcoes: CONCORDO },
      { id: 'q6', texto: 'Preocupações passaram pela minha cabeça na maior parte do tempo.', opcoes: CONCORDO },
      { id: 'q7', texto: 'Sinto que minha dor é terrível e que nunca vai melhorar.', opcoes: CONCORDO },
      { id: 'q8', texto: 'Em geral, deixei de gostar de coisas que eu costumava gostar.', opcoes: CONCORDO },
      {
        id: 'q9', texto: 'De modo geral, quanto a sua dor te incomodou nas últimas 2 semanas?',
        opcoes: [
          { valor: 0, rotulo: 'Nada' }, { valor: 0, rotulo: 'Pouco' }, { valor: 0, rotulo: 'Moderado' },
          { valor: 1, rotulo: 'Muito' }, { valor: 1, rotulo: 'Extremamente' },
        ],
      },
    ],
    pontuar: (r) => {
      const total = ['q1','q2','q3','q4','q5','q6','q7','q8','q9'].reduce((s, k) => s + (r[k] || 0), 0);
      if (total <= 3) return { escore: total, classificacao: 'baixo_risco' };
      const psicossocial = ['q5','q6','q7','q8','q9'].reduce((s, k) => s + (r[k] || 0), 0);
      return { escore: total, classificacao: psicossocial >= 4 ? 'alto_risco' : 'medio_risco' };
    },
  },

  isi: {
    id: 'isi',
    escoreMax: 28,
    nome: 'Índice de Gravidade de Insônia',
    sigla: 'ISI',
    descricao: 'Sete perguntas sobre o seu sono nas últimas 2 semanas.',
    tempoEstimado: '2 min',
    perguntas: [
      { id: 'q1', texto: 'Dificuldade para pegar no sono:', opcoes: [
        { valor: 0, rotulo: 'Nenhuma' }, { valor: 1, rotulo: 'Leve' }, { valor: 2, rotulo: 'Moderada' },
        { valor: 3, rotulo: 'Grave' }, { valor: 4, rotulo: 'Muito grave' } ] },
      { id: 'q2', texto: 'Dificuldade para manter o sono (acordar no meio da noite):', opcoes: [
        { valor: 0, rotulo: 'Nenhuma' }, { valor: 1, rotulo: 'Leve' }, { valor: 2, rotulo: 'Moderada' },
        { valor: 3, rotulo: 'Grave' }, { valor: 4, rotulo: 'Muito grave' } ] },
      { id: 'q3', texto: 'Acordar muito cedo sem conseguir voltar a dormir:', opcoes: [
        { valor: 0, rotulo: 'Nenhuma' }, { valor: 1, rotulo: 'Leve' }, { valor: 2, rotulo: 'Moderada' },
        { valor: 3, rotulo: 'Grave' }, { valor: 4, rotulo: 'Muito grave' } ] },
      { id: 'q4', texto: 'Quão satisfeito(a) você está com o seu sono atual?', opcoes: [
        { valor: 0, rotulo: 'Muito satisfeito' }, { valor: 1, rotulo: 'Satisfeito' }, { valor: 2, rotulo: 'Neutro' },
        { valor: 3, rotulo: 'Insatisfeito' }, { valor: 4, rotulo: 'Muito insatisfeito' } ] },
      { id: 'q5', texto: 'Quanto o seu problema de sono interfere no seu dia a dia (cansaço, humor, concentração)?', opcoes: [
        { valor: 0, rotulo: 'Nada' }, { valor: 1, rotulo: 'Um pouco' }, { valor: 2, rotulo: 'Moderadamente' },
        { valor: 3, rotulo: 'Muito' }, { valor: 4, rotulo: 'Extremamente' } ] },
      { id: 'q6', texto: 'Quanto você acha que os outros percebem que seu sono prejudica sua qualidade de vida?', opcoes: [
        { valor: 0, rotulo: 'Nada' }, { valor: 1, rotulo: 'Um pouco' }, { valor: 2, rotulo: 'Moderadamente' },
        { valor: 3, rotulo: 'Muito' }, { valor: 4, rotulo: 'Extremamente' } ] },
      { id: 'q7', texto: 'Quão preocupado(a) você está com o seu problema de sono atual?', opcoes: [
        { valor: 0, rotulo: 'Nada' }, { valor: 1, rotulo: 'Um pouco' }, { valor: 2, rotulo: 'Moderadamente' },
        { valor: 3, rotulo: 'Muito' }, { valor: 4, rotulo: 'Extremamente' } ] },
    ],
    pontuar: (r) => {
      const total = ['q1','q2','q3','q4','q5','q6','q7'].reduce((s, k) => s + (r[k] || 0), 0);
      const classificacao = total <= 7 ? 'sem_insonia' : total <= 14 ? 'insonia_subliminar'
        : total <= 21 ? 'insonia_moderada' : 'insonia_grave';
      return { escore: total, classificacao };
    },
  },

  phq4: {
    id: 'phq4',
    escoreMax: 12,
    nome: 'Bem-estar emocional',
    sigla: 'PHQ-4',
    descricao: 'Quatro perguntas rápidas sobre como você se sentiu nas últimas 2 semanas.',
    tempoEstimado: '1 min',
    perguntas: [
      { id: 'q1', texto: 'Pouco interesse ou prazer em fazer as coisas.', opcoes: FREQ_0_3 },
      { id: 'q2', texto: 'Sentir-se para baixo, deprimido(a) ou sem esperança.', opcoes: FREQ_0_3 },
      { id: 'q3', texto: 'Sentir-se nervoso(a), ansioso(a) ou muito tenso(a).', opcoes: FREQ_0_3 },
      { id: 'q4', texto: 'Não conseguir parar ou controlar as preocupações.', opcoes: FREQ_0_3 },
    ],
    pontuar: (r) => {
      const total = ['q1','q2','q3','q4'].reduce((s, k) => s + (r[k] || 0), 0);
      const classificacao = total <= 2 ? 'normal' : total <= 5 ? 'leve' : total <= 8 ? 'moderado' : 'grave';
      return { escore: total, classificacao };
    },
  },

  // Escala de Estresse Percebido (Cohen) — 10 itens. Itens 4,5,7,8 invertidos.
  // Total 0–40: 0–13 baixo, 14–26 moderado, 27–40 alto.
  pss10: {
    id: 'pss10',
    escoreMax: 40,
    nome: 'Estresse Percebido',
    sigla: 'PSS-10',
    descricao: 'Dez perguntas sobre como você se sentiu no último mês.',
    tempoEstimado: '3 min',
    perguntas: [
      { id: 'q1', texto: 'No último mês, com que frequência você ficou chateado(a) por causa de algo que aconteceu inesperadamente?', opcoes: PSS_ESC },
      { id: 'q2', texto: 'Sentiu que não conseguia controlar as coisas importantes da sua vida?', opcoes: PSS_ESC },
      { id: 'q3', texto: 'Sentiu-se nervoso(a) e estressado(a)?', opcoes: PSS_ESC },
      { id: 'q4', texto: 'Sentiu-se confiante na sua capacidade de lidar com seus problemas pessoais?', opcoes: PSS_ESC },
      { id: 'q5', texto: 'Sentiu que as coisas estavam acontecendo do seu jeito?', opcoes: PSS_ESC },
      { id: 'q6', texto: 'Percebeu que não conseguia dar conta de tudo o que tinha para fazer?', opcoes: PSS_ESC },
      { id: 'q7', texto: 'Conseguiu controlar as irritações da sua vida?', opcoes: PSS_ESC },
      { id: 'q8', texto: 'Sentiu que tinha as coisas sob controle?', opcoes: PSS_ESC },
      { id: 'q9', texto: 'Ficou irritado(a) por coisas que estavam fora do seu controle?', opcoes: PSS_ESC },
      { id: 'q10', texto: 'Sentiu que as dificuldades se acumulavam a ponto de você não conseguir superá-las?', opcoes: PSS_ESC },
    ],
    pontuar: (r) => {
      const inv = (v: number) => 4 - (v || 0);
      const total =
        (r.q1 || 0) + (r.q2 || 0) + (r.q3 || 0) + inv(r.q4) + inv(r.q5) +
        (r.q6 || 0) + inv(r.q7) + inv(r.q8) + (r.q9 || 0) + (r.q10 || 0);
      const classificacao = total <= 13 ? 'estresse_baixo' : total <= 26 ? 'estresse_moderado' : 'estresse_alto';
      return { escore: total, classificacao };
    },
  },

  // Questionário Nórdico de Sintomas Musculoesqueléticos (NMQ) — presença de
  // dor/desconforto por região nos últimos 12 meses. Escore = nº de regiões.
  nmq: {
    id: 'nmq',
    nome: 'Sintomas Musculoesqueléticos',
    sigla: 'Nórdico',
    descricao: 'Nos últimos 12 meses, você teve dor, formigamento ou desconforto em cada região?',
    tempoEstimado: '2 min',
    perguntas: [
      { id: 'pescoco', texto: 'Pescoço', opcoes: SIM_NAO },
      { id: 'ombros', texto: 'Ombros', opcoes: SIM_NAO },
      { id: 'cotovelos', texto: 'Cotovelos', opcoes: SIM_NAO },
      { id: 'punhos', texto: 'Punhos / mãos', opcoes: SIM_NAO },
      { id: 'torax', texto: 'Parte superior das costas (torácica)', opcoes: SIM_NAO },
      { id: 'lombar', texto: 'Parte inferior das costas (lombar)', opcoes: SIM_NAO },
      { id: 'quadril', texto: 'Quadril / coxas', opcoes: SIM_NAO },
      { id: 'joelhos', texto: 'Joelhos', opcoes: SIM_NAO },
      { id: 'tornozelos', texto: 'Tornozelos / pés', opcoes: SIM_NAO },
    ],
    pontuar: (r) => {
      const n = Object.values(r).reduce((s, v) => s + (v || 0), 0);
      const classificacao = n === 0 ? 'sem_queixa' : n <= 2 ? 'localizado' : 'difuso';
      return { escore: n, classificacao };
    },
  },

  // Nível de Atividade Física — triagem baseada no IPAQ curto (estimativa por
  // faixas; a versão contínua completa calcula METs por minuto).
  ipaq: {
    id: 'ipaq',
    nome: 'Nível de Atividade Física',
    sigla: 'IPAQ (triagem)',
    descricao: 'Quatro perguntas sobre sua semana típica de atividade física.',
    tempoEstimado: '2 min',
    perguntas: [
      { id: 'vig', texto: 'Em quantos dias você faz atividade VIGOROSA (correr, nadar forte, carregar peso)?', opcoes: DIAS_SEM },
      { id: 'mod', texto: 'Em quantos dias você faz atividade MODERADA (pedalar leve, dança, faxina pesada)?', opcoes: DIAS_SEM },
      { id: 'cam', texto: 'Em quantos dias você caminha por pelo menos 10 minutos seguidos?', opcoes: DIAS_SEM },
      { id: 'sent', texto: 'Em um dia comum, quanto tempo você passa sentado(a)?', opcoes: HORAS_SENTADO },
    ],
    pontuar: (r) => {
      // Proxy simples: vigorosa pesa mais; tempo sentado reduz.
      const ativ = (r.vig || 0) * 3 + (r.mod || 0) * 2 + (r.cam || 0);
      const classificacao =
        (r.vig || 0) >= 2 || ativ >= 9 ? 'ativo'
        : ativ >= 4 ? 'pouco_ativo'
        : 'sedentario';
      return { escore: ativ, classificacao };
    },
  },

  // WHOQOL-bref (OMS) — 26 itens, 4 domínios (físico, psicológico, relações
  // sociais, ambiente) + 2 gerais. Itens q3, q4 e q26 são invertidos. Escore
  // resumido = média dos 24 itens de domínio transformada para 0–100.
  // Obs.: redação dos itens segue a versão em português do WHOQOL-bref — revise
  // com a versão oficial antes de uso clínico formal.
  whoqol: {
    id: 'whoqol',
    escoreMax: 100,
    nome: 'Qualidade de Vida',
    sigla: 'WHOQOL-bref',
    descricao: '26 perguntas sobre como você tem se sentido nas duas últimas semanas.',
    tempoEstimado: '8 min',
    perguntas: [
      { id: 'q1', texto: 'Como você avaliaria sua qualidade de vida?', opcoes: WQ_AVAL },
      { id: 'q2', texto: 'Quão satisfeito(a) você está com a sua saúde?', opcoes: WQ_SATISF },
      { id: 'q3', texto: 'Em que medida a dor (física) impede você de fazer o que precisa?', opcoes: WQ_QUANTO },
      { id: 'q4', texto: 'O quanto você precisa de tratamento médico para levar a vida diária?', opcoes: WQ_QUANTO },
      { id: 'q5', texto: 'O quanto você aproveita a vida?', opcoes: WQ_QUANTO },
      { id: 'q6', texto: 'Em que medida você acha que a sua vida tem sentido?', opcoes: WQ_QUANTO },
      { id: 'q7', texto: 'O quanto você consegue se concentrar?', opcoes: WQ_QUANTO },
      { id: 'q8', texto: 'Quão seguro(a) você se sente na sua vida diária?', opcoes: WQ_QUANTO },
      { id: 'q9', texto: 'Quão saudável é o seu ambiente físico (clima, barulho, poluição)?', opcoes: WQ_QUANTO },
      { id: 'q10', texto: 'Você tem energia suficiente para o seu dia a dia?', opcoes: WQ_QUANTO },
      { id: 'q11', texto: 'Você é capaz de aceitar a sua aparência física?', opcoes: WQ_QUANTO },
      { id: 'q12', texto: 'Você tem dinheiro suficiente para satisfazer suas necessidades?', opcoes: WQ_QUANTO },
      { id: 'q13', texto: 'Quão disponíveis estão as informações que você precisa no dia a dia?', opcoes: WQ_QUANTO },
      { id: 'q14', texto: 'Em que medida você tem oportunidades de lazer?', opcoes: WQ_QUANTO },
      { id: 'q15', texto: 'Quão bem você é capaz de se locomover?', opcoes: WQ_AVAL },
      { id: 'q16', texto: 'Quão satisfeito(a) você está com o seu sono?', opcoes: WQ_SATISF },
      { id: 'q17', texto: 'Quão satisfeito(a) com sua capacidade de fazer as atividades do dia a dia?', opcoes: WQ_SATISF },
      { id: 'q18', texto: 'Quão satisfeito(a) com sua capacidade para o trabalho?', opcoes: WQ_SATISF },
      { id: 'q19', texto: 'Quão satisfeito(a) você está consigo mesmo(a)?', opcoes: WQ_SATISF },
      { id: 'q20', texto: 'Quão satisfeito(a) com suas relações pessoais?', opcoes: WQ_SATISF },
      { id: 'q21', texto: 'Quão satisfeito(a) com sua vida sexual?', opcoes: WQ_SATISF },
      { id: 'q22', texto: 'Quão satisfeito(a) com o apoio dos seus amigos?', opcoes: WQ_SATISF },
      { id: 'q23', texto: 'Quão satisfeito(a) com as condições do lugar onde mora?', opcoes: WQ_SATISF },
      { id: 'q24', texto: 'Quão satisfeito(a) com o acesso aos serviços de saúde?', opcoes: WQ_SATISF },
      { id: 'q25', texto: 'Quão satisfeito(a) com o seu meio de transporte?', opcoes: WQ_SATISF },
      { id: 'q26', texto: 'Com que frequência você tem sentimentos negativos (mau humor, ansiedade, desânimo)?', opcoes: WQ_FREQ_NEG },
    ],
    pontuar: (r) => {
      const inv = (v: number) => 6 - (v || 0); // itens q3, q4, q26
      // 24 itens de domínio (exclui q1/q2 gerais)
      const itens: number[] = [];
      for (let i = 3; i <= 26; i++) {
        const v = r[`q${i}`] || 0;
        itens.push(i === 3 || i === 4 || i === 26 ? inv(v) : v);
      }
      const respondidos = itens.filter((v) => v > 0);
      const media = respondidos.length ? respondidos.reduce((s, v) => s + v, 0) / respondidos.length : 0;
      const escore = Math.round(((media - 1) / 4) * 100); // 0–100 (maior = melhor)
      const classificacao = escore < 50 ? 'qv_baixa' : escore < 70 ? 'qv_moderada' : 'qv_boa';
      return { escore, classificacao };
    },
  },
};

export const CLASSIFICACAO_LABEL: Record<string, string> = {
  liberado: 'Liberado para exercício',
  requer_atencao: 'Requer atenção antes do treino',
  boa_funcao: 'Boa função nas atividades',
  funcao_moderada: 'Função moderada',
  funcao_reduzida: 'Função reduzida',
  baixo_risco: 'Baixo risco',
  medio_risco: 'Médio risco',
  alto_risco: 'Alto risco',
  sem_insonia: 'Sem insônia significativa',
  insonia_subliminar: 'Insônia leve',
  insonia_moderada: 'Insônia moderada',
  insonia_grave: 'Insônia grave',
  normal: 'Dentro do esperado',
  leve: 'Sintomas leves',
  moderado: 'Sintomas moderados',
  grave: 'Sintomas graves',
  // PSS-10
  estresse_baixo: 'Estresse baixo',
  estresse_moderado: 'Estresse moderado',
  estresse_alto: 'Estresse alto',
  // Nórdico
  sem_queixa: 'Sem queixas musculoesqueléticas',
  localizado: 'Sintomas localizados',
  difuso: 'Sintomas em várias regiões',
  // IPAQ
  ativo: 'Fisicamente ativo',
  pouco_ativo: 'Pouco ativo',
  sedentario: 'Sedentário',
  // WHOQOL-bref
  qv_baixa: 'Qualidade de vida baixa',
  qv_moderada: 'Qualidade de vida moderada',
  qv_boa: 'Qualidade de vida boa',
};

// ── Motor adaptativo: o MyID decide quais instrumentos pedir ────────────────
// Semântica dos scores (0-10): D/P/I/N altos = pior; R/AF/ERG/HID/NUT/C/EFI
// baixos = pior (mesma regra de gerar-dicas-paciente).
export function instrumentosRecomendados(scores: Record<string, number> | null): InstrumentoId[] {
  const lista: InstrumentoId[] = ['parq', 'psfs']; // núcleo premium: segurança + metas
  if (!scores) return lista;
  const n = (k: string) => Number(scores[k]);
  const alto = (k: string) => !Number.isNaN(n(k)) && n(k) >= 6; // D/P/I/N: alto = pior
  const baixo = (k: string) => !Number.isNaN(n(k)) && n(k) <= 5; // R/AF/ERG/C: baixo = pior
  if (n('D') >= 6) lista.push('sbst');
  if (n('R') <= 5) lista.push('isi');
  if (n('P') >= 6) lista.push('phq4');
  // Novos instrumentos
  if (baixo('AF')) lista.push('ipaq');                 // pouco movimento
  if (alto('P') || alto('I')) lista.push('pss10');     // emoções / mudanças (estresse)
  if (alto('D') || baixo('ERG')) lista.push('nmq');    // dor / postura
  if (baixo('C')) lista.push('whoqol');                // vida pessoal / qualidade de vida
  // remove duplicados preservando ordem
  return Array.from(new Set(lista));
}

export const MOTIVO_RECOMENDACAO: Record<InstrumentoId, string> = {
  parq: 'Segurança antes de qualquer treino',
  psfs: 'Define as SUAS metas para o plano',
  sbst: 'Seu MyID indicou dor relevante — isto calibra a conduta',
  isi: 'Seu MyID indicou sono prejudicado — isto aprofunda a avaliação',
  phq4: 'Seu MyID indicou sobrecarga emocional — isto ajuda a cuidar de você',
  ipaq: 'Seu MyID indicou pouco movimento — mede seu nível de atividade física',
  pss10: 'Seu MyID indicou tensão/mudanças — mede seu estresse percebido',
  nmq: 'Seu MyID indicou dor/postura — mapeia sintomas por região do corpo',
  whoqol: 'Visão geral da sua qualidade de vida em várias áreas',
};

/** Quantos questionários o funil mostra de cada vez; o resto fica em "Para depois". */
export const LIMITE_FUNIL = 3;

/**
 * Ordem do funil: segurança primeiro (PAR-Q+), depois as metas da pessoa (PSFS) e, por último,
 * os clínicos do mais para o menos grave segundo o próprio MyID. Empates mantêm a ordem recebida.
 */
export function ordenarFunil(ids: InstrumentoId[], scores: Record<string, number> | null): InstrumentoId[] {
  const nota = (k: string): number | null => {
    const v = Number(scores?.[k]);
    return scores && scores[k] != null && !Number.isNaN(v) ? v : null;
  };
  const demanda = (k: string) => nota(k) ?? 0; // D, P, I: maior = pior
  const capacidade = (k: string) => { const v = nota(k); return v == null ? 0 : 10 - v; }; // R, AF, ERG, C: menor = pior
  const gravidade: Partial<Record<InstrumentoId, number>> = {
    sbst: demanda('D'),
    isi: capacidade('R'),
    phq4: demanda('P'),
    pss10: Math.max(demanda('P'), demanda('I')),
    nmq: Math.max(demanda('D'), capacidade('ERG')),
    ipaq: capacidade('AF'),
    whoqol: capacidade('C'),
  };
  const fixos: InstrumentoId[] = ['parq', 'psfs'];
  const peso = (id: InstrumentoId) => {
    const i = fixos.indexOf(id);
    return i >= 0 ? 100 - i : gravidade[id] ?? 0;
  };
  return ids
    .map((id, ordem) => ({ id, ordem }))
    .sort((a, b) => peso(b.id) - peso(a.id) || a.ordem - b.ordem)
    .map((x) => x.id);
}

/** Separa o que o funil mostra agora do que fica para depois, na ordem de ordenarFunil. */
export function dividirFunil(
  recomendados: InstrumentoId[],
  respondidos: ReadonlySet<string>,
  scores: Record<string, number> | null,
): { agora: InstrumentoId[]; depois: InstrumentoId[]; respondidos: InstrumentoId[] } {
  const ordenados = ordenarFunil(recomendados, scores);
  const pendentes = ordenados.filter((id) => !respondidos.has(id));
  return {
    agora: pendentes.slice(0, LIMITE_FUNIL),
    depois: pendentes.slice(LIMITE_FUNIL),
    respondidos: ordenados.filter((id) => respondidos.has(id)),
  };
}
