// Equipe da clínica: totais, partes do recebido, avisos e etiquetas de cada pessoa. O que entra em cada número é decidido no servidor
// (veja a migração 20261228160000); aqui só se soma, compara e se escolhe o que mostrar.
import { variacao } from '@/lib/vendas/resumoDoMes';
import { resumoDoCombinado } from './combinado';
import type { FichaDaPessoa, PessoaDaEquipe, ResumoDoTermo } from './tipos';

/** Soma em centavos, para 0,10 + 0,20 não virar 0,30000000000000004. Devolve em reais. */
export function somarValores(valores: ReadonlyArray<number | null | undefined>): number {
  const centavos = valores.reduce<number>((t, v) => t + (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) : 0), 0);
  return centavos / 100;
}

/** O que a pessoa recebeu no período: vendas confirmadas + sessões cobradas na hora. */
export function recebidoDaPessoa(p: Pick<PessoaDaEquipe, 'vendas_valor' | 'sessoes_valor'>): number {
  return somarValores([p.vendas_valor, p.sessoes_valor]);
}

/** Faltas sobre as consultas que tinham dia marcado e já aconteceram (feitas + faltas). Nulo quando não há nenhuma. */
export function percentualDeFaltas(feitas: number, faltas: number): number | null {
  const base = feitas + faltas;
  return base > 0 ? Math.round((faltas / base) * 100) : null;
}

export interface TotaisDaEquipe {
  recebido: number;
  aReceber: number;
  feitas: number;
  faltas: number;
  pctFaltas: number | null;
  novos: number;
  avaliacoes: number;
  /** Soma dos próximos 7 dias de todos; nulo quando a tela não pediu. */
  proximos7: { marcadas: number; livres: number } | null;
}

export function totaisDaEquipe(pessoas: readonly PessoaDaEquipe[]): TotaisDaEquipe {
  const feitas = pessoas.reduce((t, p) => t + p.feitas, 0);
  const faltas = pessoas.reduce((t, p) => t + p.faltas, 0);
  const comProximos = pessoas.filter((p) => p.proximos7 !== null);
  return {
    recebido: somarValores(pessoas.map(recebidoDaPessoa)),
    aReceber: somarValores(pessoas.map((p) => p.a_receber)),
    feitas,
    faltas,
    pctFaltas: percentualDeFaltas(feitas, faltas),
    novos: pessoas.reduce((t, p) => t + p.clientes_novos, 0),
    avaliacoes: pessoas.reduce((t, p) => t + p.avaliacoes, 0),
    proximos7: comProximos.length === 0 ? null : {
      marcadas: comProximos.reduce((t, p) => t + (p.proximos7?.marcadas ?? 0), 0),
      livres: comProximos.reduce((t, p) => t + (p.proximos7?.livres ?? 0), 0),
    },
  };
}

/** Quem recebeu mais vem primeiro; empatados ficam na ordem em que o servidor mandou (o administrador primeiro). */
export function ordenarPorRecebido(pessoas: readonly PessoaDaEquipe[]): PessoaDaEquipe[] {
  return pessoas
    .map((p, i) => ({ p, i, valor: Math.round(recebidoDaPessoa(p) * 100) }))
    .sort((a, b) => b.valor - a.valor || b.p.feitas - a.p.feitas || a.i - b.i)
    .map((x) => x.p);
}

/**
 * Parte de cada pessoa no que a equipe recebeu, em % inteiros que sempre fecham 100 (maior resto).
 * Sem nada recebido, todos ficam com 0.
 */
export function partesDoRecebido(pessoas: readonly PessoaDaEquipe[]): Record<string, number> {
  const valores = pessoas.map((p) => ({ id: p.user_id, centavos: Math.max(0, Math.round(recebidoDaPessoa(p) * 100)) }));
  const total = valores.reduce((t, v) => t + v.centavos, 0);
  const partes: Record<string, number> = {};
  if (total === 0) {
    for (const v of valores) partes[v.id] = 0;
    return partes;
  }
  const exatas = valores.map((v, i) => ({ i, id: v.id, exata: (v.centavos / total) * 100 }));
  const base = exatas.map((e) => ({ ...e, inteiro: Math.floor(e.exata), resto: e.exata - Math.floor(e.exata) }));
  let faltam = 100 - base.reduce((t, e) => t + e.inteiro, 0);
  const porResto = [...base].sort((a, b) => b.resto - a.resto || a.i - b.i);
  for (const e of porResto) {
    if (faltam <= 0) break;
    if (e.resto > 0) { e.inteiro += 1; faltam -= 1; }
  }
  for (const e of base) partes[e.id] = e.inteiro;
  return partes;
}

/** Quanto por cento do que a equipe recebeu foi desta pessoa; nulo quando a equipe não recebeu nada. */
export function parteDoRecebido(recebido: number, recebidoDaEquipe: number): number | null {
  if (recebidoDaEquipe <= 0) return null;
  return Math.min(100, Math.max(0, Math.round((recebido / recebidoDaEquipe) * 100)));
}

/** O que foi recebido dividido pelas vendas confirmadas e sessões cobradas; nulo sem nenhuma. O que ainda é "a receber" fica de fora. */
export function ticketMedio(d: Pick<FichaDaPessoa['dinheiro'], 'vendas_qtd' | 'vendas_valor' | 'sessoes_qtd' | 'sessoes_valor'>): number | null {
  const quantidade = d.vendas_qtd + d.sessoes_qtd;
  if (quantidade <= 0) return null;
  const centavos = Math.round(somarValores([d.vendas_valor, d.sessoes_valor]) * 100);
  return Math.round(centavos / quantidade) / 100;
}

/** "Agenda 60% ocupada." Nulo quando não há horário nem consulta nos próximos 7 dias. */
export function ocupacaoDaAgenda(marcadas: number, livres: number): number | null {
  const total = marcadas + livres;
  return total > 0 ? Math.round((marcadas / total) * 100) : null;
}

// ── Comparação com o período de antes ────────────────────────────────────────────────────────────────────────────

export type TomDaVariacao = 'sobe' | 'desce' | 'igual';

export interface VariacaoDoNumero {
  texto: string;
  tom: TomDaVariacao;
}

/** "+9%", "−5%" ou "igual". Nulo quando o período de antes não tinha nada para comparar. */
export function variacaoDoNumero(atual: number, anterior: number): VariacaoDoNumero | null {
  const v = variacao(atual, anterior);
  if (v === null) return null;
  if (v === 0) return { texto: 'igual', tom: 'igual' };
  return v > 0 ? { texto: `+${v}%`, tom: 'sobe' } : { texto: `−${Math.abs(v)}%`, tom: 'desce' };
}

// ── Nomes ────────────────────────────────────────────────────────────────────────────────────────────────────

export function nomeDaPessoa(p: Pick<PessoaDaEquipe, 'nome'>): string {
  return p.nome?.trim() || 'Profissional sem nome';
}

export function primeiroNomeDaPessoa(nome: string | null): string {
  return (nome ?? '').trim().split(/\s+/)[0] ?? '';
}

export function iniciaisDaPessoa(nome: string | null): string {
  const partes = (nome ?? '').replace(/\(.*\)/, '').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return '?';
  const ultima = partes.length > 1 ? partes[partes.length - 1][0] : '';
  return (partes[0][0] + ultima).toUpperCase();
}

export function rotuloDoPapel(papel: 'dono' | 'profissional'): string {
  return papel === 'dono' ? 'Administrador' : 'Profissional';
}

export const PERFIL_DA_PESSOA: Record<string, string> = {
  fisioterapeuta: 'Fisioterapeuta', medico: 'Médico(a)', psicologo: 'Psicólogo(a)',
  nutricionista: 'Nutricionista', educador_fisico: 'Educador Físico', terapeuta_ocupacional: 'T. Ocupacional',
  dentista: 'Dentista',
};

export function perfilDaPessoa(perfil: string | null): string | null {
  return perfil ? (PERFIL_DA_PESSOA[perfil] ?? perfil) : null;
}

// ── Etiquetas de cada pessoa ───────────────────────────────────────────────────────────────────────────────────

export type TomDaEtiqueta = 'neutro' | 'aviso' | 'ok' | 'info';

export interface Etiqueta {
  id: string;
  tom: TomDaEtiqueta;
  texto: string;
}

/** De quantos faltas por cento a etiqueta passa de cinza para amarela. */
export const FALTAS_PARA_ATENCAO = 20;
/** Quem entrou há até esses dias ainda aparece como "entrou". */
export const DIAS_DE_NOVATO = 7;

export function textoDoTermoDaPessoa(comTermo: number, ativos: number): string {
  return ativos === 1
    ? `Termo novo: ${comTermo} de 1 cliente aceitou`
    : `Termo novo: ${comTermo} de ${ativos} clientes aceitaram`;
}

export function textoDeEntrada(dias: number): string {
  if (dias <= 0) return 'Entrou hoje';
  return dias === 1 ? 'Entrou há 1 dia' : `Entrou há ${dias} dias`;
}

export function etiquetasDaPessoa(p: PessoaDaEquipe): Etiqueta[] {
  const lista: Etiqueta[] = [];
  if (p.entrou_ha_dias !== null && p.entrou_ha_dias <= DIAS_DE_NOVATO) {
    lista.push({ id: 'entrou', tom: 'info', texto: textoDeEntrada(p.entrou_ha_dias) });
  }
  if (!p.tem_horarios) lista.push({ id: 'sem-horarios', tom: 'aviso', texto: 'Sem horários de atendimento' });
  const faltas = percentualDeFaltas(p.feitas, p.faltas);
  if (faltas !== null) {
    lista.push({ id: 'faltas', tom: faltas >= FALTAS_PARA_ATENCAO ? 'aviso' : 'neutro', texto: `${faltas}% de faltas` });
  }
  if (p.proximos7) {
    if (p.proximos7.livres > 0) {
      lista.push({ id: 'livres', tom: 'ok', texto: p.proximos7.livres === 1 ? '1 horário livre' : `${p.proximos7.livres} horários livres` });
    } else if (p.tem_horarios && p.proximos7.marcadas > 0) {
      lista.push({ id: 'agenda-cheia', tom: 'info', texto: 'Agenda cheia nos próximos 7 dias' });
    }
  }
  if (!p.registro_preenchido) lista.push({ id: 'sem-registro', tom: 'aviso', texto: 'Sem registro profissional' });
  else if (!p.verificado) lista.push({ id: 'sem-verificar', tom: 'aviso', texto: 'Registro sem verificar' });
  if (p.clientes_ativos > 0 && p.clientes_com_termo < p.clientes_ativos) {
    lista.push({ id: 'termo', tom: 'aviso', texto: textoDoTermoDaPessoa(p.clientes_com_termo, p.clientes_ativos) });
  }
  if (p.papel === 'profissional') lista.push({ id: 'combinado', tom: 'neutro', texto: resumoDoCombinado(p.combinado).etiqueta });
  return lista;
}

// ── "Precisa da sua atenção" ─────────────────────────────────────────────────────────────────────────────────

export type AcaoDoAlerta = 'ver_pessoa' | 'pedir_aceite' | 'abrir_horarios';

export interface AlertaDaEquipe {
  id: string;
  texto: string;
  acao: AcaoDoAlerta | null;
  rotuloDaAcao: string | null;
  /** Para onde "Ver" leva. */
  userId?: string;
}

const MAXIMO_DE_ALERTAS_POR_TIPO = 3;

function textoDeConsultas(n: number): string {
  return n === 1 ? '1 consulta' : `${n} consultas`;
}

export function alertasDaEquipe(pessoas: readonly PessoaDaEquipe[], termo: ResumoDoTermo | null): AlertaDaEquipe[] {
  const alertas: AlertaDaEquipe[] = [];

  const semHorarios = pessoas.filter((p) => !p.tem_horarios);
  if (semHorarios.length > MAXIMO_DE_ALERTAS_POR_TIPO) {
    alertas.push({
      id: 'sem-horarios', acao: null, rotuloDaAcao: null,
      texto: `${semHorarios.length} pessoas ainda não configuraram os horários de atendimento. Enquanto isso, não dá para marcar consulta com elas.`,
    });
  } else {
    for (const p of semHorarios) {
      alertas.push(p.papel === 'dono'
        ? {
          id: `sem-horarios-${p.user_id}`, acao: 'abrir_horarios', rotuloDaAcao: 'Configurar',
          texto: 'Você ainda não configurou os seus horários de atendimento. Enquanto isso, a recepção não consegue marcar consulta com você.',
        }
        : {
          id: `sem-horarios-${p.user_id}`, acao: 'ver_pessoa', rotuloDaAcao: 'Ver', userId: p.user_id,
          texto: `${nomeDaPessoa(p)} ainda não configurou os horários de atendimento. Enquanto isso, não dá para marcar consulta com essa pessoa.`,
        });
    }
  }

  const semBaixa = pessoas.filter((p) => p.sem_baixa > 0);
  for (const p of semBaixa.slice(0, MAXIMO_DE_ALERTAS_POR_TIPO)) {
    const quem = p.papel === 'dono' ? 'Você tem' : `${nomeDaPessoa(p)} tem`;
    alertas.push({
      id: `sem-baixa-${p.user_id}`, acao: 'ver_pessoa', rotuloDaAcao: 'Ver', userId: p.user_id,
      texto: `${quem} ${textoDeConsultas(p.sem_baixa)} de dias anteriores sem baixa (feita ou falta). Os números ficam menores até a baixa ser dada.`,
    });
  }

  if (termo && termo.faltam > 0) {
    alertas.push({
      id: 'termo', acao: 'pedir_aceite', rotuloDaAcao: 'Pedir o aceite',
      texto: termo.faltam === 1
        ? '1 cliente ainda não aceitou o termo novo. Sem o aceite, não dá para passar o cliente para outro profissional.'
        : `${termo.faltam} clientes ainda não aceitaram o termo novo. Sem o aceite, não dá para passar o cliente para outro profissional.`,
    });
  }
  return alertas;
}

// ── Primeiros passos de quem entrou na equipe ──────────────────────────────────────────────────────────────

export type IdDoPasso = 'convite' | 'registro' | 'horarios' | 'verificado' | 'clientes';

export interface PassoDaPessoa {
  id: IdDoPasso;
  titulo: string;
  feito: boolean;
  detalhe: string | null;
}

/** Os passos que faltam (ou já foram) até a pessoa estar atendendo na clínica. O administrador só tem os do seu cadastro. */
export function passosDaPessoa(
  pessoa: Pick<PessoaDaEquipe, 'papel' | 'tem_horarios' | 'registro_preenchido' | 'verificado'> & { clientes_ativos: number },
  quandoAceitou: string | null,
  clientesQueJaAceitaram: number | null,
): PassoDaPessoa[] {
  const passos: PassoDaPessoa[] = [];
  if (pessoa.papel === 'profissional') {
    passos.push({ id: 'convite', titulo: 'Aceitou o convite', feito: true, detalhe: quandoAceitou });
  }
  passos.push({ id: 'registro', titulo: 'Registro profissional preenchido', feito: pessoa.registro_preenchido, detalhe: null });
  passos.push({
    id: 'horarios', titulo: 'Configurar os horários de atendimento', feito: pessoa.tem_horarios,
    detalhe: pessoa.tem_horarios ? null
      : 'Em Configurações › Agenda › Horários por Dia. Sem isso, a pessoa não aparece em Horários livres e não dá para marcar consulta com ela.',
  });
  if (pessoa.papel === 'profissional') {
    passos.push({
      id: 'verificado', titulo: 'Registro profissional verificado', feito: pessoa.verificado,
      detalhe: pessoa.verificado ? null
        : 'Quem verifica é o dono do My Health ID, no painel dele. Sem a verificação, a pessoa não consegue gerar plano de treino nem plano alimentar com a IA.',
    });
    const recebeu = pessoa.clientes_ativos > 0;
    passos.push({
      id: 'clientes', titulo: 'Receber os primeiros clientes', feito: recebeu,
      detalhe: recebeu ? null : clientesQueJaAceitaram && clientesQueJaAceitaram > 0
        ? `O cliente só pode passar para essa pessoa depois de aceitar o termo atual. Hoje, ${clientesQueJaAceitaram === 1 ? '1 cliente já aceitou e pode ser passado' : `${clientesQueJaAceitaram} clientes já aceitaram e podem ser passados`}.`
        : 'O cliente só pode passar para essa pessoa depois de aceitar o termo atual.',
    });
  }
  return passos;
}

/** O bloco "Primeiros passos" some quando tudo foi feito. */
export function faltaAlgumPasso(passos: readonly PassoDaPessoa[]): boolean {
  return passos.some((p) => !p.feito);
}

/** Texto para o administrador copiar e mandar para quem ainda não configurou os horários. */
export function lembreteDeHorarios(nome: string | null): string {
  const primeiro = primeiroNomeDaPessoa(nome);
  return `Olá${primeiro ? `, ${primeiro}` : ''}! Para aparecer na agenda da clínica, falta configurar os seus horários de atendimento em Configurações › Agenda › Horários por Dia. Depois disso, a equipe já consegue marcar consultas com você.`;
}
