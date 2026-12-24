// Convites de clientes vistos pela equipe: a aba Convites, a linha na gaveta do cartão e o registro de quem indicou.
// Quem decide o que cada pessoa pode ver ou fazer é o servidor (a recepção recebe os valores vazios); aqui só se apresenta e se confere.

import type { TomDoTexto } from '@/lib/cartaoDaEquipe';
import type { SituacaoDoConvite, TipoDeConvite } from '@/lib/convitesDoCliente';

export type OrigemDoConvite = 'link' | 'equipe';

export interface ConviteDaEquipe {
  id: string;
  convidador_id: string;
  convidador_nome: string | null;
  convidado_id: string;
  convidado_nome: string | null;
  tipo: TipoDeConvite;
  origem: OrigemDoConvite;
  situacao: SituacaoDoConvite;
  criado_em: string;
  valido_ate: string;
  primeira_sessao_em: string | null;
  concluido_em: string | null;
  valor_convidador: number | null;
  valor_convidado: number | null;
  registrado_por_nome: string | null;
  motivo: string | null;
}

export interface ResumoDosConvitesDaEquipe {
  criados_no_mes: number;
  primeiras_sessoes_no_mes: number;
  bonus_pagos_no_mes: number | null;
  custo_por_cliente_novo: number | null;
}

export interface ConvitesDaEquipe {
  programa_existe: boolean;
  programa_ativo: boolean;
  convites_ativo: boolean;
  e_dono: boolean;
  pode_ver_valores: boolean;
  convites: ConviteDaEquipe[];
  resumo: ResumoDosConvitesDaEquipe;
}

export interface IndicacaoDoCliente {
  id: string;
  convidador_id: string;
  convidador_nome: string;
  tipo: TipoDeConvite;
  origem: OrigemDoConvite;
  situacao: SituacaoDoConvite;
  valido_ate: string;
  registrado_por_nome: string | null;
  motivo: string | null;
}

export interface ConviteNaGaveta {
  ativo: boolean;
  indicado_por?: IndicacaoDoCliente | null;
  convidou?: { total: number; feitas: number; aguardando: number } | null;
  pode_registrar?: boolean;
}

export interface ClienteDaBusca {
  id: string;
  nome: string;
  profissional_nome: string | null;
}

export type ModoDaBusca = 'convidado' | 'convidador';

export const NOME_DO_TIPO: Record<TipoDeConvite, string> = { amigo: 'Amigo', familiar: 'Familiar' };

const doisDigitos = (n: number) => String(n).padStart(2, '0');

/** "02/12": a data como a clínica vive (horário de Brasília), sem depender do fuso do computador. */
export function dataCurtaDoConvite(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const partes = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' }).formatToParts(d);
  const dia = partes.find(p => p.type === 'day')?.value ?? '';
  const mes = partes.find(p => p.type === 'month')?.value ?? '';
  return `${dia}/${mes}`;
}

/** Datas "puras" do banco (valido_ate: 2027-02-12) viram "12/02" sem passar por fuso. */
export function dataCurtaDoPrazo(dia: string): string {
  const [, mes, d] = dia.slice(0, 10).split('-').map(Number);
  if (!mes || !d) return '';
  return `${doisDigitos(d)}/${doisDigitos(mes)}`;
}

export function nomeNaLinha(nome: string | null): string {
  return nome && nome.trim() !== '' ? nome : 'Cliente de outro profissional';
}

export function iniciaisDoNome(nome: string | null): string {
  const partes = (nome ?? '').split(/\s+/).filter(Boolean);
  if (partes.length === 0) return '?';
  const primeira = partes[0][0];
  const ultima = partes.length > 1 ? partes[partes.length - 1][0] : '';
  return (primeira + ultima).toUpperCase();
}

export function textoDeComoEntrou(c: Pick<ConviteDaEquipe, 'origem' | 'registrado_por_nome'>): string {
  if (c.origem === 'link') return 'link';
  return c.registrado_por_nome ? `registrado pela equipe (${c.registrado_por_nome})` : 'registrado pela equipe';
}

export interface SituacaoNaLinha {
  texto: string;
  tom: TomDoTexto;
}

export function situacaoDoConvite(c: Pick<ConviteDaEquipe, 'situacao' | 'valido_ate'>): SituacaoNaLinha {
  switch (c.situacao) {
    case 'concluido': return { texto: '1ª sessão feita', tom: 'bom' };
    case 'em_fila': return { texto: '1ª sessão feita · bônus no mês seguinte', tom: 'info' };
    case 'aguardando': return { texto: `aguardando · vale até ${dataCurtaDoPrazo(c.valido_ate)}`, tom: 'atencao' };
    case 'vencido': return { texto: `venceu em ${dataCurtaDoPrazo(c.valido_ate)}`, tom: 'neutro' };
    default: return { texto: 'cancelado', tom: 'neutro' };
  }
}

export function podeCancelarConvite(c: Pick<ConviteDaEquipe, 'situacao'>): boolean {
  return c.situacao === 'aguardando' || c.situacao === 'em_fila';
}

/** "+100 e +50": o que cada lado recebeu. Convite que ainda não pagou mostra um traço. */
export function textoDoBonusDoConvite(c: Pick<ConviteDaEquipe, 'valor_convidador' | 'valor_convidado'>): string {
  const partes = [c.valor_convidador, c.valor_convidado]
    .filter((v): v is number => typeof v === 'number' && v > 0)
    .map(v => `+${v.toLocaleString('pt-BR')}`);
  return partes.length > 0 ? partes.join(' e ') : '—';
}

export const CONVITES_VISIVEIS = 5;

export function textoDoRodapeDosConvites(mostrados: number, total: number): string {
  if (total === 0) return 'Nenhum convite ainda';
  if (mostrados >= total) return `${total} ${total === 1 ? 'convite' : 'convites'}`;
  return `Mostrando ${mostrados} de ${total} convites`;
}

export function aindaAguardando(lista: Pick<ConviteDaEquipe, 'situacao'>[]): number {
  return lista.filter(c => c.situacao === 'aguardando' || c.situacao === 'em_fila').length;
}

export interface CustoDosConvites {
  bonusPorCliente: number;
  valorDoBonus: number;
}

/** Os dois números por trás de "R$ 30 por cliente novo": quantos bônus cada um custou e quanto vale 1 bônus (definido pelo administrador). */
export function contaDoCustoPorCliente(resumo: ResumoDosConvitesDaEquipe): CustoDosConvites | null {
  const { bonus_pagos_no_mes: pagos, custo_por_cliente_novo: custo, primeiras_sessoes_no_mes: primeiras } = resumo;
  if (pagos === null || custo === null || primeiras <= 0 || pagos <= 0) return null;
  return { bonusPorCliente: Math.round(pagos / primeiras), valorDoBonus: (custo * primeiras) / pagos };
}

export const MOTIVO_MINIMO_DO_CONVITE = 3;
export const MOTIVO_MAXIMO_DO_CONVITE = 120;

export function validarIndicacao(convidado: ClienteDaBusca | null, convidador: ClienteDaBusca | null, motivo: string): Record<string, string> {
  const erros: Record<string, string> = {};
  if (!convidado) erros.convidado = 'Escolha o cliente novo, que veio por indicação.';
  if (!convidador) erros.convidador = 'Escolha quem indicou.';
  if (convidado && convidador && convidado.id === convidador.id) erros.convidador = 'Quem indicou precisa ser outra pessoa.';
  const m = motivo.trim();
  if (m.length < MOTIVO_MINIMO_DO_CONVITE || m.length > MOTIVO_MAXIMO_DO_CONVITE) {
    erros.motivo = `Escreva o motivo, de ${MOTIVO_MINIMO_DO_CONVITE} a ${MOTIVO_MAXIMO_DO_CONVITE} letras. Ele fica guardado com o seu nome.`;
  }
  return erros;
}

export function validarCancelamento(motivo: string): Record<string, string> {
  const m = motivo.trim();
  if (m.length < MOTIVO_MINIMO_DO_CONVITE || m.length > MOTIVO_MAXIMO_DO_CONVITE) {
    return { motivo: `Escreva o motivo, de ${MOTIVO_MINIMO_DO_CONVITE} a ${MOTIVO_MAXIMO_DO_CONVITE} letras.` };
  }
  return {};
}

export function textoDeIndicadoPor(i: Pick<IndicacaoDoCliente, 'tipo' | 'origem'>): string {
  const como = i.origem === 'link' ? 'pelo link' : 'registrado pela equipe';
  return `(${NOME_DO_TIPO[i.tipo].toLowerCase()}, ${como})`;
}

/** "Entrou em 14/12 · falta a 1ª sessão · vale até 12/02": o ponto em que o convite está, para quem abre o cartão. */
export function detalheDeIndicadoPor(i: Pick<IndicacaoDoCliente, 'situacao' | 'valido_ate'>, entrou: string | null): string {
  const partes: string[] = [];
  if (entrou) partes.push(`Entrou em ${entrou}`);
  if (i.situacao === 'aguardando') partes.push('falta a 1ª sessão', `vale até ${dataCurtaDoPrazo(i.valido_ate)}`);
  else if (i.situacao === 'em_fila') partes.push('1ª sessão feita', 'bônus no mês seguinte');
  else if (i.situacao === 'concluido') partes.push('1ª sessão feita');
  else if (i.situacao === 'vencido') partes.push(`venceu em ${dataCurtaDoPrazo(i.valido_ate)}`);
  else partes.push('cancelado');
  return partes.join(' · ');
}

export function textoDoConvidou(c: { total: number; feitas: number; aguardando: number }): string {
  if (c.total === 0) return 'ainda não convidou ninguém';
  const feitas = c.feitas === 1 ? '1 com a 1ª sessão feita' : `${c.feitas} com a 1ª sessão feita`;
  const espera = c.aguardando === 1 ? '1 aguardando' : `${c.aguardando} aguardando`;
  return `convidou ${c.total}, ${feitas}, ${espera}`;
}
