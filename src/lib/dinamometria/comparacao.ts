// Comparação de vários exames de dinamometria: escolha por período, e o que mudou em cada lado (cada joelho, por
// exemplo) e na diferença entre os lados, em frases que o cliente entende. Só cálculo e texto; a tela e o PDF usam isto.

import { SLOTS, UF, REGIOES, fmt, dataBR, lsi, stLSI, type Avaliacao, type Criterios, type Lado, type Slot, type Status, type Unidade } from './analise';

export interface ExameDaRegiao { id: string; data: string; av: Avaliacao }
export interface ExameComMovimentos { id: string; data: string; movs: Avaliacao[] }

// ───────── Período ─────────
export type PeriodoId = 'todos' | '3m' | '6m' | '12m' | 'datas';
export const PERIODOS: { id: PeriodoId; rotulo: string }[] = [
  { id: 'todos', rotulo: 'Todos os exames' },
  { id: '3m', rotulo: 'Últimos 3 meses' },
  { id: '6m', rotulo: 'Últimos 6 meses' },
  { id: '12m', rotulo: 'Último ano' },
  { id: 'datas', rotulo: 'Escolher datas' },
];
// fora: exames que a pessoa desmarcou dentro do período.
export interface FiltroPeriodo { periodo: PeriodoId; de: string; ate: string; fora: string[] }
export const FILTRO_TODOS: FiltroPeriodo = { periodo: 'todos', de: '', ate: '', fora: [] };

const MESES_DO_PERIODO: Partial<Record<PeriodoId, number>> = { '3m': 3, '6m': 6, '12m': 12 };
const doisDigitos = (n: number) => String(n).padStart(2, '0');
export const isoDeHoje = (hoje: Date) => `${hoje.getFullYear()}-${doisDigitos(hoje.getMonth() + 1)}-${doisDigitos(hoje.getDate())}`;

// Data de N meses atrás; se o dia não existir no mês de destino (31 de maio − 3 meses), vale o último dia daquele mês.
function mesesAntes(hoje: Date, meses: number): string {
  const total = hoje.getFullYear() * 12 + hoje.getMonth() - meses;
  const ano = Math.floor(total / 12), mes = total % 12;
  const ultimo = new Date(ano, mes + 1, 0).getDate();
  return `${ano}-${doisDigitos(mes + 1)}-${doisDigitos(Math.min(hoje.getDate(), ultimo))}`;
}

// Intervalo [de, ate] (datas ISO, inclusive); null = sem limite daquele lado.
export function intervaloDoPeriodo(f: FiltroPeriodo, hoje: Date = new Date()): { de: string | null; ate: string | null } {
  const meses = MESES_DO_PERIODO[f.periodo];
  if (meses) return { de: mesesAntes(hoje, meses), ate: isoDeHoje(hoje) };
  if (f.periodo === 'datas') return { de: f.de || null, ate: f.ate || null };
  return { de: null, ate: null };
}

// Datas invertidas (início depois do fim) não casam com exame nenhum (nenhum dia é ao mesmo tempo depois do início e antes do fim); a tela usa isto para avisar.
export const datasInvertidas = (f: FiltroPeriodo) => f.periodo === 'datas' && !!f.de && !!f.ate && f.de > f.ate;

export function examesDoPeriodo<T extends { data: string }>(regs: T[], f: FiltroPeriodo, hoje: Date = new Date()): T[] {
  const { de, ate } = intervaloDoPeriodo(f, hoje);
  return regs.filter((r) => {
    const dia = r.data.slice(0, 10);
    return (!de || dia >= de) && (!ate || dia <= ate);
  });
}

// O que vai para a comparação: os exames do período, menos os que a pessoa desmarcou.
export function examesEscolhidos<T extends { id: string; data: string }>(regs: T[], f: FiltroPeriodo, hoje: Date = new Date()): T[] {
  return examesDoPeriodo(regs, f, hoje).filter((r) => !f.fora.includes(r.id));
}

export function examesDaRegiao(regs: ExameComMovimentos[], regiao: string): ExameDaRegiao[] {
  return regs.flatMap((r) => {
    const av = r.movs.find((m) => m.regiao === regiao);
    return av ? [{ id: r.id, data: r.data, av }] : [];
  });
}

// ───────── Comparação ─────────
export type Veredito = 'melhorou' | 'igual' | 'piorou';
export const ROTULO_VEREDITO: Record<Veredito, string> = { melhorou: 'Melhorou', igual: 'Praticamente igual', piorou: 'Diminuiu' };
export const STATUS_VEREDITO: Record<Veredito, Status> = { melhorou: ['ok', 'Melhorou'], igual: ['info', 'Praticamente igual'], piorou: ['warn', 'Diminuiu'] };

export interface PontoDeForca { id: string; data: string; valor: number }
export interface MudancaDoMusculo {
  slot: Slot; lado: Lado; grupo: 'ag' | 'an'; musculo: string;
  pontos: PontoDeForca[];
  primeiro: PontoDeForca; ultimo: PontoDeForca; melhor: PontoDeForca;
  dif: number; pct: number; veredito: Veredito;
}
export interface MudancaDoLado { lado: Lado; titulo: string; musculos: MudancaDoMusculo[] }

export interface PontoDeSimetria { id: string; data: string; v: number; fraco: Lado }
export interface MudancaDaSimetria {
  grupo: 'ag' | 'an'; musculo: string;
  pontos: PontoDeSimetria[];
  primeiro: PontoDeSimetria; ultimo: PontoDeSimetria;
  veredito: Veredito;
  statusAtual: Status;
}

export interface LinhaDoExame {
  id: string; data: string;
  valores: Partial<Record<Slot, number>>;
  simetria: Partial<Record<'ag' | 'an', PontoDeSimetria>>;
}

export interface ComparacaoRegiao {
  regiao: string; nome: string; unidade: Unidade;
  exames: LinhaDoExame[];
  lados: MudancaDoLado[];
  simetrias: MudancaDaSimetria[];
  resumo: string[];
}

const nomeLado = (l: Lado) => (l === 'D' ? 'direito' : 'esquerdo');
const sinal = (n: number) => (n > 0 ? '+' : '');
export const pctTxt = (n: number) => `${sinal(n)}${fmt(n, 0)}%`;

export function veredito(pct: number, c: Criterios): Veredito {
  if (pct >= c.mudanca) return 'melhorou';
  if (pct <= -c.mudanca) return 'piorou';
  return 'igual';
}

// Simetria: a mudança só conta quando passa da metade da folga que o critério dá para dizer que os lados estão
// equilibrados (com 90% de simetria adequada, a folga é de 10 pontos e a mudança real começa em 5 pontos).
export const tolerarSimetria = (c: Criterios) => (100 - c.lsiAdequado) / 2;
export function vereditoDaSimetria(de: number, para: number, c: Criterios): Veredito {
  const dif = para - de;
  const tol = tolerarSimetria(c);
  if (dif >= tol) return 'melhorou';
  if (dif <= -tol) return 'piorou';
  return 'igual';
}

const porData = (a: { data: string }, b: { data: string }) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0);

// Compara os exames de UMA articulação. Menos de dois exames: não há o que comparar.
export function compararRegiao(regiao: string, exames: ExameDaRegiao[], c: Criterios): ComparacaoRegiao | null {
  const ordenados = exames.map((e, i) => ({ e, i })).sort((a, b) => porData(a.e, b.e) || a.i - b.i).map((x) => x.e);
  if (ordenados.length < 2) return null;
  const R = REGIOES[regiao] || REGIOES.joelho;
  const u = c.unidade;
  const conv = (n: number) => n / UF[u];

  const linhas: LinhaDoExame[] = ordenados.map(({ id, data, av }) => {
    const valores: Partial<Record<Slot, number>> = {};
    for (const k of SLOTS) {
      const p = av.slots[k]?.metricas.pico;
      if (p != null && p > 0) valores[k] = conv(p);
    }
    const simetria: LinhaDoExame['simetria'] = {};
    for (const g of ['ag', 'an'] as const) {
      const L = lsi(av.sujeito, av.slots[`${g}D` as Slot]?.metricas.pico, av.slots[`${g}E` as Slot]?.metricas.pico);
      if (L) simetria[g] = { id, data, v: L.v, fraco: L.fraco };
    }
    return { id, data, valores, simetria };
  });

  const lados: MudancaDoLado[] = (['D', 'E'] as Lado[]).map((lado) => {
    const musculos: MudancaDoMusculo[] = [];
    for (const grupo of ['ag', 'an'] as const) {
      const slot = `${grupo}${lado}` as Slot;
      const pontos: PontoDeForca[] = linhas.flatMap((l) => (l.valores[slot] == null ? [] : [{ id: l.id, data: l.data, valor: l.valores[slot] as number }]));
      if (pontos.length < 2) continue;
      const primeiro = pontos[0], ultimo = pontos[pontos.length - 1];
      const melhor = pontos.reduce((a, b) => (b.valor > a.valor ? b : a));
      const pct = ((ultimo.valor - primeiro.valor) / primeiro.valor) * 100;
      musculos.push({ slot, lado, grupo, musculo: grupo === 'ag' ? R.ag : R.an, pontos, primeiro, ultimo, melhor, dif: ultimo.valor - primeiro.valor, pct, veredito: veredito(pct, c) });
    }
    return { lado, titulo: `${R.l} ${nomeLado(lado)}`, musculos };
  }).filter((l) => l.musculos.length);

  const simetrias: MudancaDaSimetria[] = [];
  for (const grupo of ['ag', 'an'] as const) {
    const pontos = linhas.flatMap((l) => (l.simetria[grupo] ? [l.simetria[grupo] as PontoDeSimetria] : []));
    if (pontos.length < 2) continue;
    const primeiro = pontos[0], ultimo = pontos[pontos.length - 1];
    simetrias.push({ grupo, musculo: grupo === 'ag' ? R.ag : R.an, pontos, primeiro, ultimo, veredito: vereditoDaSimetria(primeiro.v, ultimo.v, c), statusAtual: stLSI(ultimo.v, c) });
  }

  const comp: ComparacaoRegiao = { regiao, nome: R.l, unidade: u, exames: linhas, lados, simetrias, resumo: [] };
  comp.resumo = resumoDaComparacao(comp);
  return comp;
}

export function compararTodasAsRegioes(regs: ExameComMovimentos[], c: Criterios): ComparacaoRegiao[] {
  const regioes = Array.from(new Set(regs.flatMap((r) => r.movs.map((m) => m.regiao))));
  return regioes.flatMap((r) => { const x = compararRegiao(r, examesDaRegiao(regs, r), c); return x ? [x] : []; });
}

// ───────── Frases para o cliente ─────────
const valorTxt = (n: number, u: Unidade) => `${fmt(n, 1)} ${u}`;

export function fraseDoMusculo(m: MudancaDoMusculo, u: Unidade, c: Criterios): string {
  const de = `${valorTxt(m.primeiro.valor, u)} em ${dataBR(m.primeiro.data)}`;
  const para = `${valorTxt(m.ultimo.valor, u)} em ${dataBR(m.ultimo.data)}`;
  const mud = fmt(Math.abs(m.pct), 0);
  if (m.veredito === 'melhorou') return `${m.musculo}: de ${de} para ${para}. A força aumentou ${mud}%.`;
  if (m.veredito === 'piorou') return `${m.musculo}: de ${de} para ${para}. A força diminuiu ${mud}%.`;
  return `${m.musculo}: de ${de} para ${para}. A força ficou praticamente igual (variação de ${mud}%, abaixo de ${fmt(c.mudanca, 0)}%, o que o teste considera mudança real).`;
}

const ladoMaisFraco = (p: PontoDeSimetria) => `o lado ${nomeLado(p.fraco)} tinha ${fmt(p.v, 0)}% da força do outro`;

export function fraseDaSimetria(s: MudancaDaSimetria, c: Criterios): string {
  const antes = `em ${dataBR(s.primeiro.data)} ${ladoMaisFraco(s.primeiro)}`;
  const agora = `em ${dataBR(s.ultimo.data)}, ${ladoMaisFraco(s.ultimo)}`;
  const fecho = s.veredito === 'melhorou' ? 'Os lados ficaram mais parecidos.' : s.veredito === 'piorou' ? 'A diferença entre os lados aumentou.' : 'A diferença entre os lados quase não mudou.';
  const bom = s.ultimo.v >= c.lsiAdequado ? ' Hoje os dois lados estão equilibrados.' : '';
  return `${s.musculo}: ${antes}; ${agora}. ${fecho}${bom}`;
}

function resumoDaComparacao(comp: ComparacaoRegiao): string[] {
  const todos = comp.lados.flatMap((l) => l.musculos.map((m) => ({ m, lado: l })));
  const out: string[] = [];
  const n = comp.exames.length;
  out.push(`Comparamos ${n} avaliações de ${comp.nome.toLowerCase()}, de ${dataBR(comp.exames[0].data)} a ${dataBR(comp.exames[n - 1].data)}.`);
  const dito: Record<Veredito, string> = { melhorou: 'aumentou', igual: 'ficou praticamente igual', piorou: 'diminuiu' };
  const conta = (v: Veredito) => todos.filter((x) => x.m.veredito === v).length;
  if (todos.length === 1) out.push(`No músculo medido, a força ${dito[todos[0].m.veredito]}.`);
  else if (todos.length > 1) {
    const partes = (['melhorou', 'igual', 'piorou'] as Veredito[]).filter((v) => conta(v) > 0).map((v) => `${dito[v]} em ${conta(v)}`);
    out.push(`Dos ${todos.length} músculos medidos, a força ${partes.join(', ').replace(/, ([^,]*)$/, ' e $1')}.`);
  }
  const maior = todos.filter((x) => x.m.veredito === 'melhorou').sort((a, b) => b.m.pct - a.m.pct)[0];
  if (maior) out.push(`O maior ganho foi no ${maior.m.musculo.toLowerCase()} do ${maior.lado.titulo.toLowerCase()} (${pctTxt(maior.m.pct)}).`);
  const queda = todos.filter((x) => x.m.veredito === 'piorou').sort((a, b) => a.m.pct - b.m.pct)[0];
  if (queda) out.push(`A maior queda foi no ${queda.m.musculo.toLowerCase()} do ${queda.lado.titulo.toLowerCase()} (${pctTxt(queda.m.pct)}); vale conversar com o seu fisioterapeuta sobre o motivo.`);
  return out;
}

// Rótulo curto da data para os gráficos: sem o ano, a não ser que a comparação passe de um ano para outro (ou `comAno`).
export function rotulosDeData(datas: string[], comAno = false): string[] {
  const anos = new Set(datas.map((d) => d.slice(0, 4)));
  return datas.map((d) => { const br = dataBR(d); return comAno || anos.size > 1 ? `${br.slice(0, 6)}${br.slice(8)}` : br.slice(0, 5); });
}
