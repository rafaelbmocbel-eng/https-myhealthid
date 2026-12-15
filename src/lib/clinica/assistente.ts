import { format, isValid, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';

/** O que o servidor guardou da proposta: é isto, e só isto, que a pessoa confirma. A IA não escreve nesse resumo. */
export interface ResumoDaProposta {
  cliente_nome?: string | null;
  profissional_nome?: string | null;
  local_nome?: string | null;
  inicio?: string | null;
  fim?: string | null;
  tipo?: string | null;
}

export interface PropostaDoAssistente {
  id: string;
  resumo: ResumoDaProposta;
  expira_em: string | null;
}

export interface RespostaDoAssistente {
  resposta: string;
  acoes: PropostaDoAssistente[];
  falhou?: boolean;
}

export interface MensagemDoChat {
  id: number;
  role: 'user' | 'assistant';
  texto: string;
  /** Resposta que não é do assistente de verdade: aviso de limite, queda da IA, rede. */
  erro?: boolean;
  acoes?: PropostaDoAssistente[];
}

export const MAX_LETRAS_DO_PEDIDO = 2000;
export const MAX_TURNOS_ENVIADOS = 10;
export const MAX_LETRAS_POR_TURNO = 1000;

export const EXEMPLOS_DE_PEDIDO = [
  'Quem está marcado amanhã?',
  'Horários livres desta semana',
  'Tem algum cliente com o nome Maria Silva?',
  'Marcar a Maria Silva na quarta de manhã',
];

const TIPOS: Record<string, string> = {
  primeira_consulta: 'Primeira consulta',
  retorno: 'Retorno',
  reavaliacao: 'Reavaliação',
  outro: 'Outro',
};

export function tipoLegivel(tipo: string | null | undefined): string {
  return (tipo && TIPOS[tipo]) || 'Retorno';
}

function dataEHora(inicio: string | null | undefined, fim: string | null | undefined): string {
  const i = inicio ? parseISO(inicio) : null;
  if (!i || !isValid(i)) return 'Horário não informado';
  const dia = format(i, "EEEE, dd/MM 'às' HH:mm", { locale: ptBR });
  const f = fim ? parseISO(fim) : null;
  const diaComMaiuscula = dia.charAt(0).toUpperCase() + dia.slice(1);
  return f && isValid(f) ? `${diaComMaiuscula} até ${format(f, 'HH:mm')}` : diaComMaiuscula;
}

/** As linhas do cartão de confirmação. O setor só aparece quando a marcação tem setor. */
export function linhasDaProposta(r: ResumoDaProposta): { rotulo: string; valor: string }[] {
  const linhas = [
    { rotulo: 'Cliente', valor: r.cliente_nome || 'Cliente' },
    { rotulo: 'Profissional', valor: r.profissional_nome || 'Profissional' },
    { rotulo: 'Quando', valor: dataEHora(r.inicio, r.fim) },
  ];
  if (r.local_nome) linhas.push({ rotulo: 'Setor', valor: r.local_nome });
  linhas.push({ rotulo: 'Tipo', valor: tipoLegivel(r.tipo) });
  return linhas;
}

/** Quanto tempo a proposta ainda vale. Depois do prazo o servidor também recusa; aqui só avisamos antes. */
export function validadeDaProposta(expiraEm: string | null | undefined, agora: Date): { vencida: boolean; texto: string } {
  const f = expiraEm ? parseISO(expiraEm) : null;
  if (!f || !isValid(f)) return { vencida: false, texto: '' };
  if (f.getTime() <= agora.getTime()) return { vencida: true, texto: 'Venceu. Peça de novo ao assistente.' };
  return { vencida: false, texto: `Vale até ${format(f, 'HH:mm')}` };
}

const MENSAGENS_DA_CONFIRMACAO: [string, string][] = [
  ['acao_ja_decidida', 'Essa proposta já foi decidida.'],
  ['proposta_expirada', 'A proposta venceu. Peça de novo ao assistente.'],
  ['horario_indisponivel', 'Esse horário não está mais livre. Peça outro horário ao assistente.'],
  ['cliente_ocupado', 'O cliente já tem outra consulta nesse horário.'],
  ['local_obrigatorio', 'O setor da proposta não vale mais. Peça de novo ao assistente.'],
  ['local_invalido', 'O setor da proposta não vale mais. Peça de novo ao assistente.'],
  ['profissional_fora_do_local', 'O setor da proposta não vale mais. Peça de novo ao assistente.'],
  ['cliente_invalido', 'Esse cliente não pode ser marcado agora (confira se ele aceitou o termo).'],
  ['profissional_invalido', 'Esse profissional não atende mais na clínica.'],
  ['so_administrador_ou_recepcao', 'Só o administrador e a recepção podem confirmar.'],
  ['acao_invalida', 'Essa proposta não existe mais. Peça de novo ao assistente.'],
  ['nao_autenticado', 'Entre de novo para continuar.'],
];

/** O erro é um dos recusos conhecidos do banco (repetir não adianta) e não uma falha de rede. */
export function erroDeConfirmacaoConhecido(erro: unknown): boolean {
  const texto = typeof erro === 'string' ? erro : String((erro as { message?: unknown } | null)?.message ?? '');
  return MENSAGENS_DA_CONFIRMACAO.some(([codigo]) => texto.includes(codigo));
}

/** Texto em português para o código que o banco devolveu (ou para o erro, quando ele veio como exceção). */
export function mensagemDaConfirmacao(codigoOuErro: unknown): string {
  const texto = typeof codigoOuErro === 'string' ? codigoOuErro : String((codigoOuErro as { message?: unknown } | null)?.message ?? '');
  const achado = MENSAGENS_DA_CONFIRMACAO.find(([codigo]) => texto.includes(codigo));
  return achado ? achado[1] : 'Não consegui concluir agora. Tente de novo.';
}

/** O que vai junto do pedido: só falas de pessoa e respostas de verdade do assistente, nunca os avisos de erro. */
export function historicoParaEnviar(mensagens: MensagemDoChat[]): { role: 'user' | 'assistant'; content: string }[] {
  return mensagens
    .filter((m) => !m.erro && m.texto.trim())
    .map((m) => ({ role: m.role, content: m.texto.trim().slice(0, MAX_LETRAS_POR_TURNO) }))
    .slice(-MAX_TURNOS_ENVIADOS);
}
