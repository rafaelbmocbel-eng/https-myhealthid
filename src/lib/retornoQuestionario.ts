import { INSTRUMENTOS, type InstrumentoId } from '@/lib/instrumentosClinicos';
import {
  CATEGORIA_DO_INSTRUMENTO,
  SEM_NUMERO,
  nivelDoResultado,
  type CategoriaProfissional,
} from '@/utils/myid/mapaCliente';

// Retorno que o cliente vê logo depois de enviar um questionário: nota, faixa, o que isso significa e o próximo passo.
// Textos do PHQ-9 aprovados pelo Rafael em 21/12/2026 numa tela de exemplo. Os dos outros questionários ainda não foram
// escritos: eles mostram só a faixa e a frase de triagem até o Rafael revisar o texto de cada um.

export interface FaixaDoRetorno {
  classificacao: string;
  /** Maior nota que ainda cai nesta faixa. */
  ate: number;
  /** Classe de cor da faixa na barra e no rótulo. */
  cor: string;
  texto: string;
  /** Mostra o aviso com CVV e SAMU. */
  ajuda?: boolean;
}

export const TEXTO_TRIAGEM = 'Isto é uma triagem para orientar o cuidado. Não é um diagnóstico.';

export const FAIXAS_DO_RETORNO: Partial<Record<InstrumentoId, FaixaDoRetorno[]>> = {
  phq9: [
    {
      classificacao: 'humor_minimo',
      ate: 4,
      cor: 'bg-emerald-500',
      texto:
        'Você marcou poucos ou nenhum dos sinais que esta triagem observa. Isso é um bom sinal. Se algo ainda pesa para você, vale conversar com um profissional mesmo assim.',
    },
    {
      classificacao: 'humor_leve',
      ate: 9,
      cor: 'bg-lime-400',
      texto:
        'Você marcou alguns sinais de humor rebaixado, em intensidade leve. Observe como você se sente nas próximas semanas e cuide do sono, do movimento e de quem importa para você. Se isso continuar ou piorar, converse com um profissional.',
    },
    {
      classificacao: 'humor_moderado',
      ate: 14,
      cor: 'bg-amber-400',
      texto:
        'Você marcou vários sinais de humor rebaixado, em intensidade moderada. Isso não é um diagnóstico, mas merece atenção: um profissional de Psicologia pode avaliar com você e indicar o melhor cuidado.',
    },
    {
      classificacao: 'humor_mod_grave',
      ate: 19,
      cor: 'bg-orange-500',
      ajuda: true,
      texto:
        'Suas respostas mostram sinais importantes de humor rebaixado. Isso não é um diagnóstico, mas recomendamos procurar um profissional em breve para conversar sobre como você está.',
    },
    {
      classificacao: 'humor_grave',
      ate: 27,
      cor: 'bg-red-500',
      ajuda: true,
      texto:
        'Suas respostas mostram muitos sinais de humor rebaixado, em intensidade alta. Isso não é um diagnóstico, mas recomendamos procurar um profissional o quanto antes para conversar sobre como você está.',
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

/** Trechos da barra de faixas; a soma dos tamanhos é sempre o maior escore mais 1 (a nota 0 conta). */
export function segmentosDaBarra(instrumento: InstrumentoId): SegmentoDaBarra[] {
  const faixas = FAIXAS_DO_RETORNO[instrumento];
  if (!faixas) return [];
  let anterior = -1;
  return faixas.map((f) => {
    const tamanho = f.ate - anterior;
    anterior = f.ate;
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

/** Resultado que põe o mapa em atenção e tem categoria de profissional leva a "Encontrar profissional"; o resto leva ao mapa. */
export function passoDoRetorno(instrumento: InstrumentoId, classificacao: string): PassoDoRetorno {
  const categoria = CATEGORIA_DO_INSTRUMENTO[instrumento];
  if (categoria && nivelDoResultado(instrumento, classificacao)) return { tipo: 'profissional', categoria };
  return { tipo: 'mapa' };
}

export function mostraNumero(instrumento: InstrumentoId): boolean {
  return INSTRUMENTOS[instrumento].escoreMax !== undefined && !SEM_NUMERO.has(instrumento);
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
