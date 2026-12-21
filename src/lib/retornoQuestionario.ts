import { INSTRUMENTOS, type InstrumentoId } from '@/lib/instrumentosClinicos';
import {
  CATEGORIA_DO_INSTRUMENTO,
  SEM_NUMERO,
  nivelDoResultado,
  type CategoriaProfissional,
} from '@/utils/myid/mapaCliente';

// Retorno que o cliente vê logo depois de enviar um questionário: nota, faixa, o que isso significa e o próximo passo.
// Textos aprovados pelo Rafael em 21/12/2026 (PHQ-9 na tela de exemplo; os demais na página de revisão dos textos).
// Regra dele: nada que assuste ("crítico", "grave", "alto risco") e nada de diagnóstico. As faixas do PHQ-9 ficaram como ele aprovou.

export interface FaixaDoRetorno {
  classificacao: string;
  /**
   * Maior nota inteira que ainda cai nesta faixa. Só entra quando a faixa depende apenas da nota total e a escala é de números
   * inteiros; sem isso a barra de faixas não é desenhada.
   */
  ate?: number;
  /** Classe de cor da faixa na barra e no rótulo. */
  cor: string;
  texto: string;
  /** Mostra o aviso com CVV e SAMU. */
  ajuda?: boolean;
}

export const TEXTO_TRIAGEM = 'Isto é uma triagem para orientar o cuidado. Não é um diagnóstico.';

const VERDE = 'bg-emerald-500';
const VERDE_CLARO = 'bg-lime-400';
const AMARELO = 'bg-amber-400';
const LARANJA = 'bg-orange-500';
const VERMELHO = 'bg-red-500';

export const FAIXAS_DO_RETORNO: Partial<Record<InstrumentoId, FaixaDoRetorno[]>> = {
  phq9: [
    {
      classificacao: 'humor_minimo',
      ate: 4,
      cor: VERDE,
      texto:
        'Você marcou poucos ou nenhum dos sinais que esta triagem observa. Isso é um bom sinal. Se algo ainda pesa para você, vale conversar com um profissional mesmo assim.',
    },
    {
      classificacao: 'humor_leve',
      ate: 9,
      cor: VERDE_CLARO,
      texto:
        'Você marcou alguns sinais de humor rebaixado, em intensidade leve. Observe como você se sente nas próximas semanas e cuide do sono, do movimento e de quem importa para você. Se isso continuar ou piorar, converse com um profissional.',
    },
    {
      classificacao: 'humor_moderado',
      ate: 14,
      cor: AMARELO,
      texto:
        'Você marcou vários sinais de humor rebaixado, em intensidade moderada. Isso não é um diagnóstico, mas merece atenção: um profissional de Psicologia pode avaliar com você e indicar o melhor cuidado.',
    },
    {
      classificacao: 'humor_mod_grave',
      ate: 19,
      cor: LARANJA,
      ajuda: true,
      texto:
        'Suas respostas mostram sinais importantes de humor rebaixado. Isso não é um diagnóstico, mas recomendamos procurar um profissional em breve para conversar sobre como você está.',
    },
    {
      classificacao: 'humor_grave',
      ate: 27,
      cor: VERMELHO,
      ajuda: true,
      texto:
        'Suas respostas mostram muitos sinais de humor rebaixado, em intensidade alta. Isso não é um diagnóstico, mas recomendamos procurar um profissional o quanto antes para conversar sobre como você está.',
    },
  ],

  phq4: [
    {
      classificacao: 'normal',
      ate: 2,
      cor: VERDE,
      texto:
        'Você marcou poucos ou nenhum sinal de ansiedade ou de humor para baixo nas últimas 2 semanas. Isso é um bom sinal. Continue cuidando do que faz bem para você.',
    },
    {
      classificacao: 'leve',
      ate: 5,
      cor: VERDE_CLARO,
      texto:
        'Você marcou alguns sinais de ansiedade ou de humor para baixo, em intensidade leve. É comum passar por fases assim. Observe como você se sente nas próximas semanas e cuide do sono, do movimento e de quem importa para você. Se continuar ou piorar, converse com um profissional.',
    },
    {
      classificacao: 'moderado',
      ate: 8,
      cor: AMARELO,
      texto:
        'Você marcou vários sinais de ansiedade ou de humor para baixo, em intensidade moderada. Isso não é um diagnóstico, mas merece atenção: um profissional de Psicologia pode avaliar com você e indicar o melhor cuidado. O app também vai oferecer o PHQ-9, que olha o humor com mais detalhe.',
    },
    {
      classificacao: 'grave',
      ate: 12,
      cor: LARANJA,
      ajuda: true,
      texto:
        'Você marcou muitos sinais de ansiedade ou de humor para baixo, com bastante frequência. Isso não é um diagnóstico, mas vale procurar um profissional em breve para conversar sobre como você está. O app também vai oferecer o PHQ-9, que olha o humor com mais detalhe.',
    },
  ],

  pss10: [
    {
      classificacao: 'estresse_baixo',
      ate: 13,
      cor: VERDE,
      texto:
        'Você marcou pouco estresse no último mês e sentiu que consegue lidar com o que aparece. Isso é um bom sinal. Mantenha o que está funcionando: sono, pausas e movimento.',
    },
    {
      classificacao: 'estresse_moderado',
      ate: 26,
      cor: AMARELO,
      texto:
        'Você marcou um nível moderado de estresse no último mês. É comum, e o estresse pesa no corpo: tensão muscular, sono ruim e mais dor. Pausas, movimento e conversar com alguém de confiança ajudam. Se continuar, vale conversar com um profissional.',
    },
    {
      classificacao: 'estresse_alto',
      ate: 40,
      cor: LARANJA,
      texto:
        'Você marcou um nível alto de estresse no último mês, com a sensação de que as coisas estão difíceis de controlar. Isso não é um diagnóstico, mas merece atenção: um profissional de Psicologia pode cuidar disso com você.',
    },
  ],

  isi: [
    {
      classificacao: 'sem_insonia',
      ate: 7,
      cor: VERDE,
      texto:
        'Pelas suas respostas, o sono não está sendo um problema importante nas últimas 2 semanas. Isso é um bom sinal. Horários regulares ajudam a proteger o sono.',
    },
    {
      classificacao: 'insonia_subliminar',
      ate: 14,
      cor: VERDE_CLARO,
      texto:
        'Você marcou alguns sinais de dificuldade com o sono, em intensidade leve. Pequenos hábitos costumam ajudar: horários regulares, menos telas à noite, menos cafeína à tarde e um quarto escuro e silencioso. Se durar mais algumas semanas, converse com um profissional.',
    },
    {
      classificacao: 'insonia_moderada',
      ate: 21,
      cor: AMARELO,
      texto:
        'Você marcou sinais de dificuldade com o sono em intensidade moderada. Dormir mal por muito tempo pesa na dor, no humor e na energia. Vale conversar com um profissional de saúde sobre o seu sono.',
    },
    {
      classificacao: 'insonia_grave',
      ate: 28,
      cor: LARANJA,
      texto:
        'Você marcou bastante dificuldade com o sono. Isso afeta o dia a dia e vale atenção em breve: procure um profissional de saúde para avaliar o seu sono com você.',
    },
  ],

  // A faixa do SBST depende da nota total e das 5 perguntas emocionais, não só do total: sem barra.
  sbst: [
    {
      classificacao: 'baixo_risco',
      cor: VERDE,
      texto:
        'Pelas suas respostas, a chance de a dor se prolongar é baixa. Em geral, ela melhora com orientação simples e com manter-se ativo, no seu ritmo.',
    },
    {
      classificacao: 'medio_risco',
      cor: AMARELO,
      texto:
        'Pelas suas respostas, a dor pode demorar um pouco mais para melhorar, porque está limitando algumas atividades. Um fisioterapeuta ou médico pode avaliar com você e orientar exercícios e um plano para voltar às atividades aos poucos.',
    },
    {
      classificacao: 'alto_risco',
      cor: LARANJA,
      texto:
        'Pelas suas respostas, a dor pode demorar mais para melhorar. Além da dor no corpo, preocupação, medo ou desânimo por causa dela podem estar pesando, e cuidar do corpo e da cabeça juntos costuma funcionar melhor. Um fisioterapeuta ou médico pode avaliar com você, e um profissional de Psicologia pode ajudar com a parte emocional.',
    },
  ],

  nmq: [
    {
      classificacao: 'sem_queixa',
      cor: VERDE,
      texto:
        'Você não marcou dor, formigamento ou desconforto em nenhuma região do corpo nos últimos 12 meses. Ótimo. Variar de postura e manter-se ativo ajuda a continuar assim.',
    },
    {
      classificacao: 'localizado',
      cor: AMARELO,
      texto:
        'Você marcou sintomas em 1 ou 2 regiões do corpo nos últimos 12 meses. Observe o que piora e o que alivia. Se atrapalhar o dia a dia ou se repetir, um fisioterapeuta ou médico pode avaliar com você.',
    },
    {
      classificacao: 'difuso',
      cor: LARANJA,
      texto:
        'Você marcou sintomas em várias regiões do corpo nos últimos 12 meses. Quando há queixas em muitos lugares, vale olhar o conjunto, e não cada ponto separado. Um fisioterapeuta ou médico pode avaliar com você.',
    },
  ],

  ipaq: [
    {
      classificacao: 'ativo',
      cor: VERDE,
      texto:
        'Pelas suas respostas, você se movimenta bem na semana. Manter essa rotina protege o corpo, o humor e o sono. Se passa muito tempo sentado, faça pausas curtas para se levantar.',
    },
    {
      classificacao: 'pouco_ativo',
      cor: AMARELO,
      texto:
        'Pelas suas respostas, você se movimenta pouco na semana. Dá para começar pequeno: caminhadas curtas na maior parte dos dias e aumentar aos poucos.',
    },
    {
      classificacao: 'sedentario',
      cor: LARANJA,
      texto:
        'Pelas suas respostas, você se movimenta muito pouco na semana. Isso pesa no corpo, no humor e no sono, mas dá para começar devagar. Um profissional de Educação Física pode montar um começo seguro para você.',
    },
  ],

  whoqol: [
    {
      classificacao: 'qv_baixa',
      ate: 49,
      cor: LARANJA,
      texto:
        'Pelas suas respostas, sua qualidade de vida está pedindo cuidado neste momento. Isso não é um julgamento nem um diagnóstico: mostra que vale olhar com carinho para o que pesa, como saúde, humor, relações e rotina. Conversar com um profissional pode ajudar a achar por onde começar.',
    },
    {
      classificacao: 'qv_moderada',
      ate: 69,
      cor: AMARELO,
      texto:
        'Você avalia sua qualidade de vida em um nível intermediário. Algumas áreas da vida podem estar pesando mais do que outras. Ver o resultado no mapa ajuda a pensar por onde começar.',
    },
    {
      classificacao: 'qv_boa',
      ate: 100,
      cor: VERDE,
      texto:
        'Pelas suas respostas, você avalia sua qualidade de vida como boa. Isso é um bom sinal. Cuidar do sono, do movimento e das relações ajuda a manter.',
    },
  ],

  // A nota do PSFS é uma média com decimais (maior = melhor): aparece o número, sem a barra de faixas.
  psfs: [
    {
      classificacao: 'funcao_reduzida',
      cor: LARANJA,
      texto:
        'Suas atividades importantes estão difíceis hoje. Isso é um ponto de partida, não um limite: refazer mais adiante mostra o progresso. Um profissional de saúde pode ajudar a escolher o primeiro passo.',
    },
    {
      classificacao: 'funcao_moderada',
      cor: AMARELO,
      texto:
        'Você consegue fazer suas atividades importantes, mas com dificuldade. Refazer mais adiante mostra se está melhorando. Um profissional pode ajudar a decidir o que voltar a fazer primeiro.',
    },
    {
      classificacao: 'boa_funcao',
      cor: VERDE,
      texto:
        'Suas atividades importantes estão, na maior parte, dentro do que você consegue. Isso é um bom sinal. Guarde essas três atividades: ao refazer mais adiante, você vê se continuam assim.',
    },
  ],

  parq: [
    {
      classificacao: 'liberado',
      cor: VERDE,
      texto:
        'Você respondeu "não" a todas as perguntas de segurança. Pelas suas respostas, não há motivo para um cuidado especial antes de começar a se exercitar. Comece com calma e aumente aos poucos. Se sentir dor no peito, tontura forte ou falta de ar fora do normal durante o exercício, pare e procure atendimento.',
    },
    {
      classificacao: 'requer_atencao',
      cor: AMARELO,
      texto:
        'Você respondeu "sim" a pelo menos uma pergunta de segurança. Isso não proíbe o exercício, mas pede cuidado: antes de começar ou de aumentar o ritmo, converse com um profissional de saúde ou de Educação Física qualificado, levando as perguntas em que você marcou "sim".',
    },
  ],
};

export function faixaDoRetorno(instrumento: InstrumentoId, classificacao: string): FaixaDoRetorno | null {
  return FAIXAS_DO_RETORNO[instrumento]?.find((f) => f.classificacao === classificacao) ?? null;
}

export interface SegmentoDaBarra {
  classificacao: string;
  cor: string;
  /** Quantas notas cabem neste trecho (a largura é proporcional a isso). */
  tamanho: number;
}

/** Trechos da barra de faixas; a soma dos tamanhos é sempre o maior escore mais 1 (a nota 0 conta). Vazio quando não há barra. */
export function segmentosDaBarra(instrumento: InstrumentoId): SegmentoDaBarra[] {
  const faixas = FAIXAS_DO_RETORNO[instrumento];
  if (!faixas || faixas.some((f) => f.ate === undefined)) return [];
  let anterior = -1;
  return faixas.map((f) => {
    const ate = f.ate as number;
    const tamanho = ate - anterior;
    anterior = ate;
    return { classificacao: f.classificacao, cor: f.cor, tamanho };
  });
}

/** Posição (0 a 100) da marca da nota na barra. */
export function posicaoNaBarra(instrumento: InstrumentoId, escore: number): number | null {
  const max = INSTRUMENTOS[instrumento].escoreMax;
  if (max === undefined || !Number.isFinite(escore)) return null;
  const n = Math.min(Math.max(escore, 0), max);
  return ((n + 0.5) / (max + 1)) * 100;
}

export type PassoDoRetorno = { tipo: 'profissional'; categoria: CategoriaProfissional } | { tipo: 'mapa' };

// Resultados que não mexem no mapa mas, para o Rafael, já merecem o botão do profissional (dor que pode demorar mais).
const PROFISSIONAL_ALEM_DO_MAPA: Partial<Record<InstrumentoId, readonly string[]>> = {
  sbst: ['medio_risco'],
};

/** Resultado que põe o mapa em atenção (ou está na lista acima) leva a "Encontrar profissional"; o resto leva ao mapa. */
export function passoDoRetorno(instrumento: InstrumentoId, classificacao: string): PassoDoRetorno {
  const categoria = CATEGORIA_DO_INSTRUMENTO[instrumento];
  const indicado = nivelDoResultado(instrumento, classificacao) !== null
    || (PROFISSIONAL_ALEM_DO_MAPA[instrumento]?.includes(classificacao) ?? false);
  if (categoria && indicado) return { tipo: 'profissional', categoria };
  return { tipo: 'mapa' };
}

export function mostraNumero(instrumento: InstrumentoId): boolean {
  return INSTRUMENTOS[instrumento].escoreMax !== undefined && !SEM_NUMERO.has(instrumento);
}

/** Número com vírgula decimal, como o cliente lê ("6,3"). */
export function numeroBR(n: number): string {
  return String(Math.round(n * 10) / 10).replace('.', ',');
}

/** "01/12", ou "01/12/2025" quando não é do ano atual. */
export function dataCurta(iso: string | null | undefined, agora: Date = new Date()): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const dia = String(d.getDate()).padStart(2, '0');
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  return d.getFullYear() === agora.getFullYear() ? `${dia}/${mes}` : `${dia}/${mes}/${d.getFullYear()}`;
}
