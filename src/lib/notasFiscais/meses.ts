// Os meses viajam como texto 'AAAA-MM-01' (primeiro dia), do mesmo jeito que o servidor fala: nada aqui depende do fuso do aparelho.
const NOMES_DOS_MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

const MES_NA_URL = /^(\d{4})-(0[1-9]|1[0-2])$/;
const DIA = /^(\d{4})-(\d{2})-(\d{2})$/;

function partes(mes: string): { ano: number; mes: number } {
  const m = DIA.exec(mes);
  if (!m) throw new Error(`Mês inválido: ${mes}`);
  return { ano: Number(m[1]), mes: Number(m[2]) };
}

function montar(ano: number, mes: number): string {
  return `${String(ano).padStart(4, '0')}-${String(mes).padStart(2, '0')}-01`;
}

/** '2026-12-17' → '2026-12-01'. */
export function primeiroDiaDoMes(dia: string): string {
  const { ano, mes } = partes(dia);
  return montar(ano, mes);
}

export function somarMeses(mes: string, n: number): string {
  const { ano, mes: m } = partes(mes);
  const indice = ano * 12 + (m - 1) + n;
  return montar(Math.floor(indice / 12), (indice % 12) + 1);
}

export function compararMeses(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** 'dezembro' */
export function nomeDoMes(mes: string): string {
  return NOMES_DOS_MESES[partes(mes).mes - 1];
}

/** 'Dezembro 2026' (título do seletor de mês). */
export function rotuloDoMes(mes: string): string {
  const nome = nomeDoMes(mes);
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)} ${partes(mes).ano}`;
}

/** 'dezembro de 2026' */
export function mesPorExtenso(mes: string): string {
  return `${nomeDoMes(mes)} de ${partes(mes).ano}`;
}

const DIA_NO_BRASIL = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });

/** Mês ('AAAA-MM-01') em que uma venda caiu no fuso do Brasil, o mesmo que o servidor usa, seja qual for o fuso do aparelho. */
export function mesDaVenda(dataVenda: string): string | null {
  const instante = new Date(dataVenda);
  if (Number.isNaN(instante.getTime())) return null;
  return primeiroDiaDoMes(DIA_NO_BRASIL.format(instante));
}

/** 'Dezembro de 2026' (começo de frase, para o título da planilha). */
export function mesPorExtensoComMaiuscula(mes: string): string {
  const texto = mesPorExtenso(mes);
  return `${texto.charAt(0).toUpperCase()}${texto.slice(1)}`;
}

/** 'AAAA-MM' para o endereço da página. */
export function mesParaUrl(mes: string): string {
  return mes.slice(0, 7);
}

/** Lê '?mes=AAAA-MM'. Vazio, estranho ou depois do mês atual vale o mês atual. */
export function lerMesDaUrl(texto: string | null, hoje: string): string {
  const atual = primeiroDiaDoMes(hoje);
  const m = texto ? MES_NA_URL.exec(texto) : null;
  if (!m) return atual;
  const ano = Number(m[1]);
  if (ano < 2000) return atual;
  const mes = montar(ano, Number(m[2]));
  return mes > atual ? atual : mes;
}

/** '2026-12-23' → '23/12' */
export function formatarDia(dia: string): string {
  const m = DIA.exec(dia);
  return m ? `${m[3]}/${m[2]}` : dia;
}

/** '2026-12-23' → '23/12/2026' */
export function formatarData(dia: string): string {
  const m = DIA.exec(dia);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : dia;
}

/** Data de verdade no calendário (31/02 não existe). */
export function ehDiaDoCalendario(dia: string): boolean {
  const m = DIA.exec(dia);
  if (!m) return false;
  const [ano, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const data = new Date(Date.UTC(ano, mes - 1, d));
  return data.getUTCFullYear() === ano && data.getUTCMonth() === mes - 1 && data.getUTCDate() === d;
}
