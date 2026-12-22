// Questionário no "Seu próximo passo" do Início: o próximo da fila do mapa e, por último, a sugestão de refazer.
// Usa a mesma regra do "Seu mapa" (instrumentosRecomendados + dividirFunil, com o PHQ-4 abrindo o PHQ-9).
import { INSTRUMENTOS, dividirFunil, instrumentosRecomendados, type InstrumentoId, type Instrumento } from '@/lib/instrumentosClinicos';
import { ehMelhorFaixa, montarEvolucoes, type EvolucaoDoResultado, type LinhaDoHistorico } from '@/lib/evolucaoQuestionario';
import { dataCurta } from '@/lib/formatoQuestionario';
import { capitalizar, type FrasesDosRascunhos } from '@/lib/rascunhoQuestionario';

/** Frases aprovadas pelo Rafael (22/12/2026): o título convida, o apoio diz do que se trata. Usadas no Início e nos cartões do mapa. */
export const TEXTO_DO_QUESTIONARIO: Record<InstrumentoId, { titulo: string; apoio: string }> = {
  parq: { titulo: 'Antes de se exercitar', apoio: 'Perguntas de segurança, rápidas.' },
  psfs: { titulo: 'Escolha o que importa para você', apoio: 'Você indica atividades que quer melhorar.' },
  sbst: { titulo: 'Entenda melhor a sua dor', apoio: 'Ajuda a ver como a dor pesa no seu dia.' },
  isi: { titulo: 'Entenda melhor o seu sono', apoio: 'Perguntas sobre como você tem dormido.' },
  phq4: { titulo: 'Como você tem se sentido?', apoio: 'Quatro perguntas rápidas sobre humor e preocupação.' },
  phq9: { titulo: 'Um olhar mais atento ao seu bem-estar', apoio: 'Aprofunda o que você respondeu no PHQ-4.' },
  pss10: { titulo: 'Veja como está o seu estresse', apoio: 'Perguntas sobre as últimas semanas.' },
  nmq: { titulo: 'Mostre onde o corpo incomoda', apoio: 'Você marca as regiões. Ajuda a achar o ponto certo.' },
  ipaq: { titulo: 'Veja o quanto você se movimenta', apoio: 'Perguntas sobre a sua semana.' },
  whoqol: { titulo: 'Uma visão geral da sua qualidade de vida', apoio: 'É o mais longo. Dá para fazer com calma.' },
};

export interface LinhaComRespostas extends LinhaDoHistorico {
  respostas?: unknown;
}

export interface FunilDoInicio {
  /** O que o mapa ainda pede, na ordem do mapa (o primeiro é o próximo). */
  pendentes: InstrumentoId[];
  /** Recomendados que a pessoa já respondeu: só destes sai a sugestão de refazer. */
  respondidos: InstrumentoId[];
  evolucoes: Partial<Record<InstrumentoId, EvolucaoDoResultado>>;
}

function tempoDaLinha(l: LinhaComRespostas): number {
  const t = l.created_at ? new Date(l.created_at).getTime() : NaN;
  return Number.isFinite(t) ? t : -Infinity;
}

export function montarFunilDoInicio(
  scores: Record<string, number> | null,
  linhas: readonly LinhaComRespostas[],
): FunilDoInicio | null {
  if (!scores) return null;
  const ultimos = new Map<string, LinhaComRespostas>();
  for (const l of linhas) {
    const atual = ultimos.get(l.instrumento);
    if (!atual || tempoDaLinha(l) > tempoDaLinha(atual)) ultimos.set(l.instrumento, l);
  }
  const recomendados = instrumentosRecomendados(scores, {
    phq4: ultimos.get('phq4'),
    respondidos: new Set(ultimos.keys()),
  });
  const feitos = new Set<string>(recomendados.filter((id) => ultimos.has(id)));
  const grupos = dividirFunil(recomendados, feitos, scores);
  return {
    pendentes: [...grupos.agora, ...grupos.depois],
    respondidos: grupos.respondidos,
    evolucoes: montarEvolucoes(linhas),
  };
}

export interface CartaoDeQuestionario {
  tipo: 'responder' | 'refazer';
  instrumento: InstrumentoId;
  titulo: string;
  sub: string;
  /** "Faltam 3 no seu mapa"; nulo no refazer. */
  fila: string | null;
  cta: 'Responder' | 'Refazer' | 'Continuar';
}

/** Só diz o número de perguntas quando ele é fixo (sem perguntas condicionais nem atividades livres). */
function numeroDePerguntas(inst: Instrumento): number | null {
  if (inst.atividadesLivres || inst.perguntas.some((p) => p.condicao)) return null;
  return inst.perguntas.length;
}

/** Fecha a frase do rascunho; a das atividades já diz que está guardada. */
function comGuardado(frase: string): string {
  return frase.endsWith('guardadas') ? `${frase}.` : `${frase}. Suas respostas estão guardadas.`;
}

/** `rascunhos`: o que a pessoa já começou e guardou neste aparelho; o cartão passa a dizer "Continuar". */
export function cartaoDeResponder(funil: FunilDoInicio, rascunhos: FrasesDosRascunhos = {}): CartaoDeQuestionario | null {
  const id = funil.pendentes[0];
  if (!id) return null;
  const inst = INSTRUMENTOS[id];
  const texto = TEXTO_DO_QUESTIONARIO[id];
  const n = numeroDePerguntas(inst);
  const detalhe = n ? `${inst.sigla} · ${n} perguntas · ${inst.tempoEstimado}` : `${inst.sigla} · ${inst.tempoEstimado}`;
  const faltam = funil.pendentes.length;
  const frase = rascunhos[id];
  return {
    tipo: 'responder',
    instrumento: id,
    titulo: texto.titulo,
    sub: frase ? `${inst.sigla} · ${comGuardado(frase)}` : `${detalhe}. ${texto.apoio}`,
    fila: faltam === 1 ? 'Falta 1 no seu mapa' : `Faltam ${faltam} no seu mapa`,
    cta: frase ? 'Continuar' : 'Responder',
  };
}

/** O que já passou do prazo de refazer e não estava na melhor faixa; o mais atrasado primeiro. */
export function cartaoDeRefazer(funil: FunilDoInicio, agora: Date, rascunhos: FrasesDosRascunhos = {}): CartaoDeQuestionario | null {
  const vencidas = funil.respondidos
    .map((id) => funil.evolucoes[id])
    .filter((e): e is EvolucaoDoResultado => {
      if (!e) return false;
      const ultimo = e.pontos[e.pontos.length - 1];
      return new Date(e.refazerDesde).getTime() <= agora.getTime() && !ehMelhorFaixa(e.instrumento, ultimo.classificacao);
    })
    .sort((a, b) => a.refazerDesde.localeCompare(b.refazerDesde));
  const e = vencidas[0];
  if (!e) return null;
  const sigla = INSTRUMENTOS[e.instrumento].sigla;
  const ultimo = e.pontos[e.pontos.length - 1];
  const frase = rascunhos[e.instrumento];
  return {
    tipo: 'refazer',
    instrumento: e.instrumento,
    titulo: `Já dá para refazer o ${sigla}`,
    sub: frase ? capitalizar(comGuardado(frase)) : `Sua última resposta foi em ${dataCurta(ultimo.data, agora)}. Refazer mostra se mudou.`,
    fila: null,
    cta: frase ? 'Continuar' : 'Refazer',
  };
}
