// Como a Equipe da clínica mostra os números: cores da divisão, valores curtos e a frase de comparação com o período de antes.
import { reais } from '@/lib/clinica/agendaClinica';
import { variacaoDoNumero, type TomDaVariacao, type TotaisDaEquipe } from './regras';

export const CORES_DA_DIVISAO = ['hsl(var(--primary))', 'hsl(var(--accent))', 'hsl(var(--primary) / 0.45)'];

export function corDaDivisao(indice: number): string {
  return CORES_DA_DIVISAO[indice % CORES_DA_DIVISAO.length];
}

/** R$ 5.320 (sem centavos) para os cartões; os totais e a ficha mostram os centavos. */
export function reaisCurto(n: number): string {
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
}

export interface FraseDeComparacao {
  tom: TomDaVariacao;
  /** '+9%' */
  variacao: string;
  /** 'no recebido em relação a novembro, até o dia 28 (R$ 16.900,00)' */
  resto: string;
}

/**
 * Diz se subiu ou desceu em relação ao período de antes. Compara o recebido; se antes não houve nada recebido
 * (clínica que ainda não registra cobranças), compara as consultas feitas. Sem base de comparação, não diz nada.
 */
export function comparacaoDoPeriodo(
  atual: Pick<TotaisDaEquipe, 'recebido' | 'feitas'>,
  anterior: Pick<TotaisDaEquipe, 'recebido' | 'feitas'> | null,
  quando: string,
): FraseDeComparacao | null {
  if (!anterior) return null;
  const recebido = variacaoDoNumero(atual.recebido, anterior.recebido);
  if (recebido) {
    return { tom: recebido.tom, variacao: recebido.texto, resto: `no recebido ${quando} (${reais(anterior.recebido)})` };
  }
  const consultas = variacaoDoNumero(atual.feitas, anterior.feitas);
  if (consultas) {
    return { tom: consultas.tom, variacao: consultas.texto, resto: `nas consultas feitas ${quando} (${anterior.feitas})` };
  }
  return null;
}

export function textoDosProximos7(marcadas: number, livres: number): string {
  const consultas = marcadas === 1 ? '1 consulta marcada' : `${marcadas} consultas marcadas`;
  const horarios = livres === 1 ? '1 horário livre' : `${livres} horários livres`;
  return `${consultas} · ${horarios}`;
}

/** '21 faltas (8%)', '1 falta' ou 'Nenhuma falta'. */
export function textoDeFaltas(faltas: number, pct: number | null): string {
  if (faltas <= 0) return 'Nenhuma falta';
  const quantas = faltas === 1 ? '1 falta' : `${faltas} faltas`;
  return pct === null ? quantas : `${quantas} (${pct}%)`;
}

/** Só o número para o cartãozinho "Faltas": '0', '3' ou '3 (8%)'. */
export function valorDeFaltas(faltas: number, pct: number | null): string {
  if (faltas <= 0) return '0';
  return pct === null ? String(faltas) : `${faltas} (${pct}%)`;
}

/** Os dias de cada semana na barra: 1–7, 8–14. As pontas vêm do servidor como AAAA-MM-DD. */
export function rotuloDaSemana(inicio: string, fim: string): string {
  const dia = (d: string) => String(Number(d.slice(8, 10)));
  return inicio === fim ? dia(inicio) : `${dia(inicio)}–${dia(fim)}`;
}

const DIA_NO_BRASIL = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });

/** O dia de um instante no fuso do Brasil, como AAAA-MM-DD; nulo se o texto não for uma data. */
export function diaNoBrasil(instante: string | null): string | null {
  if (!instante) return null;
  const quando = new Date(instante);
  return Number.isNaN(quando.getTime()) ? null : DIA_NO_BRASIL.format(quando);
}

/** 'na clínica desde 02/09/2026'; sem data (o administrador), nada. */
export function textoDeDesde(aceitoEm: string | null): string | null {
  const dia = diaNoBrasil(aceitoEm);
  if (!dia) return null;
  const [ano, mes, d] = dia.split('-');
  return `na clínica desde ${d}/${mes}/${ano}`;
}

/** 'Hoje, 28/12' se foi hoje; senão a data inteira, 02/09/2026. */
export function textoDoDiaDoAceite(aceitoEm: string | null, hoje: string): string | null {
  const dia = diaNoBrasil(aceitoEm);
  if (!dia) return null;
  const [ano, mes, d] = dia.split('-');
  return dia === hoje ? `Hoje, ${d}/${mes}` : `${d}/${mes}/${ano}`;
}
