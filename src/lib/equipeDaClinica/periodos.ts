// Os períodos da tela "Equipe da clínica". Os dias viajam como 'AAAA-MM-DD' (dia do Brasil, o mesmo que o servidor usa);
// a conta com dias é feita em UTC só para somar, então nada aqui depende do fuso do aparelho.
import { formatarDia, lerMesDaUrl, mesParaUrl, nomeDoMes, primeiroDiaDoMes, rotuloDoMes, somarMeses } from '@/lib/notasFiscais/meses';

export type TipoDePeriodo = 'hoje' | 'sete_dias' | 'mes';

export interface PeriodoDaEquipe {
  tipo: TipoDePeriodo;
  inicio: string;
  fim: string;
  /** 'AAAA-MM-01' quando o período é um mês; nulo nos demais. */
  mes: string | null;
}

export const TIPOS_DE_PERIODO: ReadonlyArray<{ tipo: TipoDePeriodo; rotulo: string }> = [
  { tipo: 'hoje', rotulo: 'Hoje' },
  { tipo: 'sete_dias', rotulo: '7 dias' },
  { tipo: 'mes', rotulo: 'Mês' },
];

const DIA = /^(\d{4})-(\d{2})-(\d{2})$/;

export function somarDias(dia: string, n: number): string {
  const m = DIA.exec(dia);
  if (!m) throw new Error(`Dia inválido: ${dia}`);
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + n));
  const mes = String(d.getUTCMonth() + 1).padStart(2, '0');
  const diaDoMes = String(d.getUTCDate()).padStart(2, '0');
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${mes}-${diaDoMes}`;
}

export function ultimoDiaDoMes(mes: string): string {
  return somarDias(somarMeses(primeiroDiaDoMes(mes), 1), -1);
}

function diaDoMes(dia: string): number {
  const m = DIA.exec(dia);
  if (!m) throw new Error(`Dia inválido: ${dia}`);
  return Number(m[3]);
}

/** Hoje, os 7 dias que terminam hoje, ou o mês inteiro (o mês é 'AAAA-MM-01', ou qualquer dia dele). */
export function periodoDaEquipe(tipo: TipoDePeriodo, mes: string, hoje: string): PeriodoDaEquipe {
  if (tipo === 'hoje') return { tipo, inicio: hoje, fim: hoje, mes: null };
  if (tipo === 'sete_dias') return { tipo, inicio: somarDias(hoje, -6), fim: hoje, mes: null };
  const primeiro = primeiroDiaDoMes(mes);
  return { tipo, inicio: primeiro, fim: ultimoDiaDoMes(primeiro), mes: primeiro };
}

export interface ComparacaoDePeriodo {
  periodo: PeriodoDaEquipe;
  /** 'em relação a novembro, até o dia 28' */
  texto: string;
}

/**
 * Período de antes, do mesmo tamanho, para dizer se subiu ou desceu. Hoje não compara (um dia só diz pouco).
 * No mês em andamento compara com o mês passado só até o mesmo dia; assim os dois lados têm a mesma quantidade de dias.
 */
export function periodoParaComparar(periodo: PeriodoDaEquipe, hoje: string): ComparacaoDePeriodo | null {
  if (periodo.tipo === 'hoje') return null;
  if (periodo.tipo === 'sete_dias') {
    return {
      periodo: { tipo: 'sete_dias', inicio: somarDias(periodo.inicio, -7), fim: somarDias(periodo.fim, -7), mes: null },
      texto: 'em relação aos 7 dias anteriores',
    };
  }
  const mesAnterior = somarMeses(primeiroDiaDoMes(periodo.inicio), -1);
  const ultimoDoAnterior = ultimoDiaDoMes(mesAnterior);
  const nome = nomeDoMes(mesAnterior);
  if (primeiroDiaDoMes(hoje) !== primeiroDiaDoMes(periodo.inicio)) {
    return { periodo: { tipo: 'mes', inicio: mesAnterior, fim: ultimoDoAnterior, mes: mesAnterior }, texto: `em relação a ${nome}` };
  }
  const ate = Math.min(diaDoMes(hoje), diaDoMes(ultimoDoAnterior));
  return {
    periodo: { tipo: 'mes', inicio: mesAnterior, fim: somarDias(mesAnterior, ate - 1), mes: mesAnterior },
    texto: `em relação a ${nome}, até o dia ${ate}`,
  };
}

/** 'Hoje, 28/12' · '22/12 a 28/12' · 'Dezembro 2026' */
export function rotuloDoPeriodo(periodo: PeriodoDaEquipe): string {
  if (periodo.tipo === 'hoje') return `Hoje, ${formatarDia(periodo.inicio)}`;
  if (periodo.tipo === 'sete_dias') return `${formatarDia(periodo.inicio)} a ${formatarDia(periodo.fim)}`;
  return rotuloDoMes(periodo.inicio);
}

/** Em que o período termina, por extenso, para frases como "Feitas neste mês". */
export function palavraDoPeriodo(tipo: TipoDePeriodo): string {
  if (tipo === 'hoje') return 'hoje';
  if (tipo === 'sete_dias') return 'nos 7 dias';
  return 'no mês';
}

// ── Endereço da página: ?p=hoje | ?p=7dias | ?mes=AAAA-MM (sem nada = mês atual) ──────────────────────────────

export function lerPeriodoDaUrl(p: string | null, mes: string | null, hoje: string): PeriodoDaEquipe {
  if (p === 'hoje') return periodoDaEquipe('hoje', hoje, hoje);
  if (p === '7dias') return periodoDaEquipe('sete_dias', hoje, hoje);
  return periodoDaEquipe('mes', lerMesDaUrl(mes, hoje), hoje);
}

export function periodoParaUrl(tipo: TipoDePeriodo, mes: string, hoje: string): Record<string, string> {
  if (tipo === 'hoje') return { p: 'hoje' };
  if (tipo === 'sete_dias') return { p: '7dias' };
  const primeiro = primeiroDiaDoMes(mes);
  return primeiro === primeiroDiaDoMes(hoje) ? {} : { mes: mesParaUrl(primeiro) };
}
