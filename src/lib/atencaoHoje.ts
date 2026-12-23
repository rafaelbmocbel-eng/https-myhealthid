import { ptBR } from 'date-fns/locale';
import { differenceInCalendarDays, format } from '@/lib/dateSafe';
import { classificarMyID100 } from '@/utils/myid/lossTable';
import { MCID_MYID, classificarVariacao, detectarEstagnacao } from '@/utils/myid/estagnacao';

export type MotivoAtencao = 'alerta' | 'piorou' | 'faltou' | 'sem' | 'parou';
export type PrazoAtencao = 'hoje' | 'semana' | 'acompanhar';

// Cortes que mantêm a lista útil: sem eles, quem sumiu há meses (82 na clínica em dez/2026) lotaria o painel,
// e esses clientes aparecem na tela "Clientes que sumiram" (docs/cartao-de-cuidado.md).
export const LIMITES_ATENCAO = {
  diasSemSessaoMin: 30,
  diasSemSessaoMax: 90,
  diasFaltouMax: 60,
  diasMyidMax: 120,
  diasDispensa: 7,
  cartoesVisiveis: 10,
} as const;

const NOTA_EXCELENTE = 85;

const ORDEM_DOS_MOTIVOS: MotivoAtencao[] = ['alerta', 'piorou', 'faltou', 'sem', 'parou'];

const PRAZO_DO_MOTIVO: Record<MotivoAtencao, PrazoAtencao> = {
  alerta: 'hoje',
  piorou: 'semana',
  faltou: 'semana',
  sem: 'acompanhar',
  parou: 'acompanhar',
};

const ORDEM_DOS_PRAZOS: Record<PrazoAtencao, number> = { hoje: 0, semana: 1, acompanhar: 2 };

export interface PacienteDaLista {
  id: string;
  nome: string | null;
  sobrenome: string | null;
}

export interface AvaliacaoDaLista {
  id: string;
  paciente_id: string;
  created_at: string;
  myid_score: number | null;
  red_flags: unknown;
}

export interface AgendamentoDaLista {
  id: string;
  paciente_id: string;
  data_inicio: string;
  status: string | null;
}

export interface SessaoDoControle {
  paciente_id: string;
  data_sessao: string;
  status: string | null;
}

export interface DispensaDaLista {
  paciente_id: string;
  motivos: string[];
  expira_em: string;
}

export interface EntradaDaLista {
  pacientes: PacienteDaLista[];
  avaliacoes: AvaliacaoDaLista[];
  agendamentos: AgendamentoDaLista[];
  sessoes: SessaoDoControle[];
}

export interface MotivoDoCliente {
  tipo: MotivoAtencao;
  prazo: PrazoAtencao;
  titulo: string;
  detalhe: string;
  /** Identifica o fato que gerou o motivo; "Já vi" só vale enquanto os fatos forem os mesmos. */
  assinatura: string;
  quando: number;
}

export interface ClienteEmAtencao {
  pacienteId: string;
  nome: string;
  iniciais: string;
  motivos: MotivoDoCliente[];
  principal: MotivoDoCliente;
  prazo: PrazoAtencao;
  meta: string[];
  acao: 'abrir' | 'remarcar';
}

interface NotaDoMyID {
  id: string;
  nota: number;
  em: Date;
  sinais: string[];
}

const STATUS_SEM_SESSAO_MARCADA = new Set(['cancelado', 'faltou', 'bloqueado']);
const STATUS_SESSAO_FEITA = new Set(['concluido', 'confirmado']);

function ddmm(d: Date): string {
  return format(d, 'dd/MM');
}

function rotuloDaFaixa(nota: number, temSinal: boolean): string {
  const nome = classificarMyID100(nota, false, temSinal).nome;
  if (nome === 'ATENÇÃO PRIORITÁRIA') return 'Atenção prioritária';
  return nome.charAt(0) + nome.slice(1).toLowerCase();
}

function sinaisMarcados(redFlags: unknown): string[] {
  if (!Array.isArray(redFlags)) return [];
  return redFlags.filter((s): s is string => typeof s === 'string' && s.trim().length > 0);
}

function plural(n: number, um: string, varios: string): string {
  return n === 1 ? um : varios;
}

function notasDoCliente(avaliacoes: AvaliacaoDaLista[]): NotaDoMyID[] {
  return avaliacoes
    .filter(a => a.myid_score !== null && a.myid_score !== undefined)
    .map(a => ({
      id: a.id,
      nota: Math.round(Number(a.myid_score)),
      em: new Date(a.created_at),
      sinais: sinaisMarcados(a.red_flags),
    }))
    .filter(n => Number.isFinite(n.nota) && !Number.isNaN(n.em.getTime()))
    .sort((a, b) => a.em.getTime() - b.em.getTime());
}

function motivosDoMyID(notas: NotaDoMyID[], agora: Date): MotivoDoCliente[] {
  const ultima = notas[notas.length - 1];
  if (!ultima) return [];
  const diasDesdeUltima = differenceInCalendarDays(agora, ultima.em);
  if (diasDesdeUltima > LIMITES_ATENCAO.diasMyidMax) return [];

  const motivos: MotivoDoCliente[] = [];

  if (ultima.sinais.length > 0) {
    const quando = diasDesdeUltima === 0 ? 'de hoje' : diasDesdeUltima === 1 ? 'de ontem' : `de ${ddmm(ultima.em)}`;
    const faixaMostradaPeloAlerta = ultima.nota >= 70 ? ` A nota ficou em ${ultima.nota}, mas a faixa mostra Moderado por causa do alerta.` : '';
    motivos.push({
      tipo: 'alerta',
      prazo: PRAZO_DO_MOTIVO.alerta,
      titulo: `Marcou sinal de alerta no MyID ${quando}`,
      detalhe: `${ultima.sinais.join('; ')}.${faixaMostradaPeloAlerta}`,
      assinatura: `alerta:${ultima.id}`,
      quando: ultima.em.getTime(),
    });
  }

  if (notas.length >= 2) {
    const anterior = notas[notas.length - 2];
    const delta = ultima.nota - anterior.nota;
    if (classificarVariacao(delta).direcao === 'piora') {
      const dias = differenceInCalendarDays(ultima.em, anterior.em);
      motivos.push({
        tipo: 'piorou',
        prazo: PRAZO_DO_MOTIVO.piorou,
        titulo: 'Piorou desde a última avaliação',
        detalhe: `A nota caiu de ${anterior.nota} para ${ultima.nota} em ${dias} ${plural(dias, 'dia', 'dias')}.`,
        assinatura: `piorou:${ultima.id}`,
        quando: ultima.em.getTime(),
      });
    }
  }

  if (notas.length >= 3 && ultima.nota < NOTA_EXCELENTE) {
    const registros = notas.map((n, i) => ({
      numero_avaliacao: i + 1,
      delta_id_final: i === 0 ? 0 : n.nota - notas[i - 1].nota,
    }));
    if (detectarEstagnacao(registros)) {
      const tres = notas.slice(-3);
      const dias = differenceInCalendarDays(tres[2].em, tres[0].em);
      motivos.push({
        tipo: 'parou',
        prazo: PRAZO_DO_MOTIVO.parou,
        titulo: 'Parou de evoluir',
        detalhe: `As últimas 3 avaliações variaram menos de ${MCID_MYID} pontos (${tres[0].nota}, ${tres[1].nota} e ${tres[2].nota}) em ${dias} ${plural(dias, 'dia', 'dias')}. Pode ser hora de rever o plano.`,
        assinatura: `parou:${ultima.id}`,
        quando: ultima.em.getTime(),
      });
    }
  }

  return motivos;
}

function motivosDaAgenda(
  agendamentos: AgendamentoDaLista[],
  sessoes: SessaoDoControle[],
  agora: Date,
): { motivos: MotivoDoCliente[]; ultimaSessao: Date | null } {
  const hora = agora.getTime();
  let temSessaoMarcada = false;
  let ultimaFeita: Date | null = null;
  let ultimaFalta: { id: string; em: Date } | null = null;

  for (const a of agendamentos) {
    const em = new Date(a.data_inicio);
    if (Number.isNaN(em.getTime())) continue;
    const status = (a.status ?? '').toLowerCase();
    if (em.getTime() > hora) {
      if (!STATUS_SEM_SESSAO_MARCADA.has(status)) temSessaoMarcada = true;
      continue;
    }
    if (STATUS_SESSAO_FEITA.has(status) && (!ultimaFeita || em > ultimaFeita)) ultimaFeita = em;
    if (status === 'faltou' && (!ultimaFalta || em > ultimaFalta.em)) ultimaFalta = { id: a.id, em };
  }
  // O controle de sessões também registra presença ("realizada") e falta ("falta"), às vezes sem agendamento na agenda.
  for (const s of sessoes) {
    const em = new Date(s.data_sessao);
    if (Number.isNaN(em.getTime()) || em.getTime() > hora) continue;
    const status = (s.status ?? '').toLowerCase();
    if (status === 'realizada' && (!ultimaFeita || em > ultimaFeita)) ultimaFeita = em;
    if (status === 'falta' && (!ultimaFalta || em > ultimaFalta.em)) ultimaFalta = { id: `controle-${em.toISOString()}`, em };
  }

  const motivos: MotivoDoCliente[] = [];
  if (temSessaoMarcada) return { motivos, ultimaSessao: ultimaFeita };

  const faltouDepoisDaUltimaSessao = !!ultimaFalta && (!ultimaFeita || ultimaFalta.em > ultimaFeita);
  if (ultimaFalta && faltouDepoisDaUltimaSessao) {
    const dias = differenceInCalendarDays(agora, ultimaFalta.em);
    if (dias <= LIMITES_ATENCAO.diasFaltouMax) {
      const diaDaSemana = format(ultimaFalta.em, 'EEEE', { locale: ptBR }).toLowerCase();
      const feita = ultimaFeita
        ? ` A última sessão feita foi há ${differenceInCalendarDays(agora, ultimaFeita)} dias.`
        : '';
      motivos.push({
        tipo: 'faltou',
        prazo: PRAZO_DO_MOTIVO.faltou,
        titulo: 'Faltou e não remarcou',
        detalhe: `Faltou em ${ddmm(ultimaFalta.em)} (${diaDaSemana}) e não tem nova sessão marcada.${feita}`,
        assinatura: `faltou:${ultimaFalta.id}`,
        quando: ultimaFalta.em.getTime(),
      });
    }
  }

  if (ultimaFeita) {
    const dias = differenceInCalendarDays(agora, ultimaFeita);
    if (dias >= LIMITES_ATENCAO.diasSemSessaoMin && dias <= LIMITES_ATENCAO.diasSemSessaoMax) {
      motivos.push({
        tipo: 'sem',
        prazo: PRAZO_DO_MOTIVO.sem,
        titulo: `Sem sessão há ${dias} dias`,
        detalhe: `Tratamento ativo e nenhuma sessão marcada. A última foi em ${ddmm(ultimaFeita)}.`,
        assinatura: `sem:${format(ultimaFeita, 'yyyy-MM-dd')}`,
        quando: ultimaFeita.getTime(),
      });
    }
  }

  return { motivos, ultimaSessao: ultimaFeita };
}

function porPaciente<T extends { paciente_id: string }>(itens: T[]): Map<string, T[]> {
  const mapa = new Map<string, T[]>();
  for (const item of itens) {
    const lista = mapa.get(item.paciente_id);
    if (lista) lista.push(item);
    else mapa.set(item.paciente_id, [item]);
  }
  return mapa;
}

function iniciaisDe(nome: string | null, sobrenome: string | null): string {
  const n = (nome ?? '').trim();
  const s = (sobrenome ?? '').trim();
  return ((n[0] ?? '') + (s[0] ?? n[1] ?? '')).toUpperCase() || '?';
}

export function montarListaDeAtencao(entrada: EntradaDaLista, agora: Date): ClienteEmAtencao[] {
  const avaliacoes = porPaciente(entrada.avaliacoes);
  const agenda = porPaciente(entrada.agendamentos);
  const sessoes = porPaciente(entrada.sessoes);
  const lista: ClienteEmAtencao[] = [];

  for (const p of entrada.pacientes) {
    const notas = notasDoCliente(avaliacoes.get(p.id) ?? []);
    const doMyID = motivosDoMyID(notas, agora);
    const daAgenda = motivosDaAgenda(agenda.get(p.id) ?? [], sessoes.get(p.id) ?? [], agora);
    const motivos = [...doMyID, ...daAgenda.motivos].sort(
      (a, b) => ORDEM_DOS_MOTIVOS.indexOf(a.tipo) - ORDEM_DOS_MOTIVOS.indexOf(b.tipo),
    );
    if (motivos.length === 0) continue;

    const principal = motivos[0];
    const ultimaNota = notas[notas.length - 1];
    const temSinal = !!ultimaNota && ultimaNota.sinais.length > 0;
    const meta: string[] = [];
    if (ultimaNota) {
      const rotulo = rotuloDaFaixa(ultimaNota.nota, temSinal);
      if (principal.tipo === 'faltou' || principal.tipo === 'sem') {
        meta.push(`Último MyID ${ultimaNota.nota} · ${rotulo}`);
      } else {
        meta.push(`MyID ${ultimaNota.nota} · ${rotulo}`);
      }
    }
    if (principal.tipo === 'alerta') {
      const dias = differenceInCalendarDays(agora, new Date(principal.quando));
      meta.push(dias <= 0 ? 'Respondeu hoje' : `Respondeu há ${dias} ${plural(dias, 'dia', 'dias')}`);
    } else if (principal.tipo === 'piorou' && notas.length >= 2) {
      const delta = ultimaNota.nota - notas[notas.length - 2].nota;
      meta.push(`${delta < 0 ? '−' : '+'}${Math.abs(delta)} pontos`);
    } else if (principal.tipo === 'faltou' || principal.tipo === 'sem') {
      meta.push('Sem sessão marcada');
    } else if (principal.tipo === 'parou') {
      const dias = differenceInCalendarDays(ultimaNota.em, notas[notas.length - 3].em);
      meta.push(`3 avaliações em ${dias} ${plural(dias, 'dia', 'dias')}`);
    }
    if (motivos.length > 1) {
      meta.push(`Também: ${motivos.slice(1).map(m => m.titulo.charAt(0).toLowerCase() + m.titulo.slice(1)).join('; ')}`);
    }

    lista.push({
      pacienteId: p.id,
      nome: `${p.nome ?? ''} ${p.sobrenome ?? ''}`.trim() || 'Cliente sem nome',
      iniciais: iniciaisDe(p.nome, p.sobrenome),
      motivos,
      principal,
      prazo: principal.prazo,
      meta,
      acao: principal.tipo === 'faltou' ? 'remarcar' : 'abrir',
    });
  }

  return lista.sort((a, b) => {
    const porPrazo = ORDEM_DOS_PRAZOS[a.prazo] - ORDEM_DOS_PRAZOS[b.prazo];
    if (porPrazo !== 0) return porPrazo;
    const porRecencia = b.principal.quando - a.principal.quando;
    if (porRecencia !== 0) return porRecencia;
    return a.nome.localeCompare(b.nome, 'pt-BR');
  });
}

/** "Já vi" esconde por 7 dias, mas só enquanto não aparecer nenhum motivo novo para o cliente. */
export function dispensaAindaVale(
  cliente: ClienteEmAtencao,
  dispensa: DispensaDaLista | undefined,
  agora: Date,
): boolean {
  if (!dispensa) return false;
  const expira = new Date(dispensa.expira_em);
  if (Number.isNaN(expira.getTime()) || expira.getTime() <= agora.getTime()) return false;
  return cliente.motivos.every(m => dispensa.motivos.includes(m.assinatura));
}

export function separarDispensados(
  lista: ClienteEmAtencao[],
  dispensas: DispensaDaLista[],
  agora: Date,
): { visiveis: ClienteEmAtencao[]; escondidos: ClienteEmAtencao[] } {
  const porCliente = new Map(dispensas.map(d => [d.paciente_id, d]));
  const visiveis: ClienteEmAtencao[] = [];
  const escondidos: ClienteEmAtencao[] = [];
  for (const c of lista) {
    if (dispensaAindaVale(c, porCliente.get(c.pacienteId), agora)) escondidos.push(c);
    else visiveis.push(c);
  }
  return { visiveis, escondidos };
}

export const ROTULO_DO_PRAZO: Record<PrazoAtencao, string> = {
  hoje: 'Ver hoje',
  semana: 'Ver esta semana',
  acompanhar: 'Acompanhar',
};

export const ROTULO_DO_FILTRO: Record<MotivoAtencao, string> = {
  alerta: 'Sinal de alerta',
  piorou: 'Piorou',
  faltou: 'Faltou',
  sem: 'Sem sessão',
  parou: 'Parou de evoluir',
};

export const ORDEM_DOS_FILTROS: MotivoAtencao[] = ORDEM_DOS_MOTIVOS;
