// Convidar amigos e familiares: o servidor decide quem pode convidar, calcula quando o bônus entra e guarda os limites
// (funções bonus_convites_*). Aqui ficam só os textos e a forma de mostrar a lista; nenhum valor de bônus mora neste arquivo.

import { dataSemAno, type ResumoDosConvites } from '@/lib/bonusDoCliente';
import type { TipoDeConvite } from '@/lib/convitePublico';

export type { ResumoDosConvites, TipoDeConvite };
export type SituacaoDoConvite = 'aguardando' | 'em_fila' | 'concluido' | 'vencido' | 'cancelado';
export type MotivoSemConvite = 'vinculo_encerrado' | 'programa_desligado' | 'convites_desligados' | 'sem_sessao';

export interface ConvidadoDaLista {
  id: string;
  nome: string | null;
  tipo: TipoDeConvite;
  situacao: SituacaoDoConvite;
  entrou_em: string;
  valido_ate: string;
  concluido_em: string | null;
  valor: number | null;
  mes_previsto: string | null;
}

export interface ConvitesDoCliente {
  ativo: boolean;
  recompensas?: { amigo: number; familiar: number; convidado: number };
  quando?: 'atendida' | 'atendida_paga';
  por_mes?: number;
  validade_dias?: number;
  disponivel?: boolean;
  motivo?: MotivoSemConvite;
  codigo?: string;
  usados_no_mes?: number;
  convidados?: ConvidadoDaLista[];
}

export const AVISO_DA_LISTA = 'Você vê só o primeiro nome (se a pessoa deixar) e se ela já veio. Nunca dados de saúde.';
export const AVISO_DO_LINK = 'O link é só seu. Quem receber vê o seu primeiro nome, nada além disso.';

export function linkDoConvite(base: string, codigo: string, tipo: TipoDeConvite): string {
  const raiz = base.replace(/\/+$/, '');
  return `${raiz}/convite/${codigo}${tipo === 'familiar' ? '?t=familiar' : ''}`;
}

export function linkDeExibicao(base: string, codigo: string): string {
  return `${base.replace(/^https?:\/\//, '').replace(/\/+$/, '')}/convite/${codigo}`;
}

export function mensagemDoConvite(tipo: TipoDeConvite, bonusDoConvidado: number, link: string): string {
  const abertura = tipo === 'familiar'
    ? 'Oi! Eu cuido da minha saúde aqui e queria convidar você, que é da família.'
    : 'Oi! Eu cuido da minha saúde aqui e queria te convidar.';
  const ganho = bonusDoConvidado > 0
    ? `Pelo meu link você ganha ${bonusDoConvidado.toLocaleString('pt-BR')} bônus na sua primeira sessão: ${link}`
    : `Pelo meu link você faz o seu cadastro: ${link}`;
  return `${abertura} ${ganho}`;
}

export function enderecoDoWhatsapp(mensagem: string): string {
  return `https://wa.me/?text=${encodeURIComponent(mensagem)}`;
}

export function textoDoUsoDoMes(usados: number, porMes: number): string {
  return `${usados.toLocaleString('pt-BR')} de ${porMes.toLocaleString('pt-BR')} ${porMes === 1 ? 'convite premiado' : 'convites premiados'}`;
}

export function porcentagemDoMes(usados: number, porMes: number): number {
  if (porMes <= 0) return 100;
  return Math.max(0, Math.min(100, Math.round((usados / porMes) * 100)));
}

export function chegouAoLimite(c: Pick<ConvitesDoCliente, 'usados_no_mes' | 'por_mes'>): boolean {
  return (c.por_mes ?? 0) > 0 && (c.usados_no_mes ?? 0) >= (c.por_mes ?? 0);
}

export const AVISO_DO_LIMITE = 'Você chegou ao limite do mês. Quem fizer a primeira sessão agora conta no mês seguinte.';

export function textoDoQuando(quando: ConvitesDoCliente['quando']): string {
  return quando === 'atendida_paga'
    ? 'Quando a pessoa fizer e pagar a primeira sessão, vocês dois ganham bônus.'
    : 'Quando a pessoa fizer a primeira sessão, vocês dois ganham bônus.';
}

const MOTIVOS: Record<MotivoSemConvite, string> = {
  sem_sessao: 'Os convites ficam liberados depois da sua primeira sessão. Assim que ela for feita, o seu link aparece aqui.',
  vinculo_encerrado: 'Os convites ficam disponíveis enquanto você está em acompanhamento. Fale com a equipe para voltar.',
  programa_desligado: 'Os bônus estão desligados agora, então os convites também.',
  convites_desligados: 'Os convites estão desligados agora.',
};

export function textoDoMotivo(motivo: MotivoSemConvite | undefined): string {
  return motivo ? MOTIVOS[motivo] : 'Os convites não estão disponíveis agora.';
}

export function somaDosConvitesGanhos(lista: ConvidadoDaLista[], limite?: number): number {
  return lista
    .filter(c => c.situacao === 'concluido')
    .slice(0, limite ?? lista.length)
    .reduce((soma, c) => soma + (c.valor ?? 0), 0);
}

export interface LinhaDoConvidado {
  id: string;
  inicial: string;
  titulo: string;
  tipo: string;
  detalhe: string;
  selo: { texto: string; tom: 'ganho' | 'espera' | 'fila' | 'apagado' };
}

const NOME_DO_TIPO: Record<TipoDeConvite, string> = { amigo: 'amigo', familiar: 'familiar' };

export function linhaDoConvidado(c: ConvidadoDaLista): LinhaDoConvidado {
  const titulo = c.nome ?? 'Convidado';
  const base = { id: c.id, inicial: c.nome ? c.nome.charAt(0).toUpperCase() : '?', titulo, tipo: NOME_DO_TIPO[c.tipo] };
  if (c.situacao === 'concluido') {
    const valor = c.valor ?? 0;
    return { ...base, detalhe: 'fez a 1ª sessão', selo: { texto: valor > 0 ? `+${valor.toLocaleString('pt-BR')}` : 'feito', tom: 'ganho' } };
  }
  if (c.situacao === 'em_fila') {
    const mes = c.mes_previsto ?? 'no mês seguinte';
    return { ...base, detalhe: `fez a 1ª sessão · conta em ${mes}`, selo: { texto: `em ${mes}`, tom: 'fila' } };
  }
  if (c.situacao === 'vencido') {
    return { ...base, detalhe: `não fez a 1ª sessão até ${dataSemAno(c.valido_ate)}`, selo: { texto: 'venceu', tom: 'apagado' } };
  }
  return {
    ...base,
    detalhe: `entrou · falta a 1ª sessão · vale até ${dataSemAno(c.valido_ate)}`,
    selo: { texto: 'aguardando', tom: 'espera' },
  };
}

export function textoDoConvidar(resumo: ResumoDosConvites | undefined): string | null {
  if (!resumo?.ativo) return null;
  const maior = Math.max(resumo.amigo, resumo.familiar);
  if (maior <= 0) return 'Convide quem você gosta.';
  return `Convide alguém e ganhe +${maior.toLocaleString('pt-BR')} também.`;
}
