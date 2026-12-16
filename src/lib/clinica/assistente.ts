import { format, isValid, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';

/** O que o servidor guardou da proposta: é isto, e só isto, que a pessoa confirma. A IA não escreve nesse resumo. */
export interface ResumoDaProposta {
  /** Sem este campo (propostas antigas) a proposta é de marcação. */
  acao?: string | null;
  cliente_nome?: string | null;
  profissional_nome?: string | null;
  /** Remarcação para outro profissional: de quem a consulta sai. */
  profissional_anterior_nome?: string | null;
  local_nome?: string | null;
  inicio?: string | null;
  fim?: string | null;
  inicio_anterior?: string | null;
  fim_anterior?: string | null;
  tipo?: string | null;
  /** Só no assistente do profissional: a consulta faz parte de uma série e a mudança vale só para esta sessão. */
  em_serie?: boolean | null;
}

/** Quem está falando com o assistente: a equipe da clínica (administrador e recepção) ou o profissional, só com a própria agenda. */
export type EscopoDoAssistente = 'clinica' | 'proprio';

export function escopoDoAssistente(papel: string | null | undefined): EscopoDoAssistente {
  return papel === 'dono' || papel === 'recepcao' ? 'clinica' : 'proprio';
}

/**
 * Com quais agendas a pessoa pode falar, a primeira é a que abre sozinha. O administrador que também atende tem as duas: os clientes antigos dele
 * (que ainda não aceitaram o termo da equipe) só aparecem na agenda própria, e a clínica toda só na agenda da clínica.
 */
export function escoposDoAssistente(papel: string | null | undefined, donoAtende: boolean | null | undefined): EscopoDoAssistente[] {
  if (papel === 'dono' && donoAtende === true) return ['proprio', 'clinica'];
  return [escopoDoAssistente(papel)];
}

export const ROTULO_DO_ESCOPO: Record<EscopoDoAssistente, string> = {
  proprio: 'Minha agenda',
  clinica: 'Clínica toda',
};

export const AVISO_DA_SERIE = 'Consulta de uma série: muda só esta sessão, as outras continuam como estão.';

/** O cartão avisa quando remarcar ou cancelar mexe numa sessão de série (as outras ficam como estão). */
export function avisoDaSerie(r: ResumoDaProposta): string | null {
  const acao = acaoDaProposta(r);
  return r.em_serie === true && acao !== 'marcar' ? AVISO_DA_SERIE : null;
}

export type AcaoDoAssistente = 'marcar' | 'remarcar' | 'cancelar';

export function acaoDaProposta(r: ResumoDaProposta): AcaoDoAssistente {
  return r.acao === 'remarcar' || r.acao === 'cancelar' ? r.acao : 'marcar';
}

/** Os textos do cartão de cada tipo de proposta. */
export interface TextosDaProposta {
  regiao: string;
  pendente: string;
  feita: string;
  botao: string;
  sucesso: string;
}

const TEXTOS: Record<AcaoDoAssistente, TextosDaProposta> = {
  marcar: {
    regiao: 'Marcação preparada pelo assistente',
    pendente: 'Marcação preparada, falta você confirmar',
    feita: 'Marcado',
    botao: 'Confirmar marcação',
    sucesso: 'A consulta já está na agenda.',
  },
  remarcar: {
    regiao: 'Remarcação preparada pelo assistente',
    pendente: 'Remarcação preparada, falta você confirmar',
    feita: 'Remarcado',
    botao: 'Confirmar remarcação',
    sucesso: 'A consulta foi remarcada na agenda.',
  },
  cancelar: {
    regiao: 'Cancelamento preparado pelo assistente',
    pendente: 'Cancelamento preparado, falta você confirmar',
    feita: 'Cancelado',
    botao: 'Confirmar cancelamento',
    sucesso: 'A consulta foi cancelada na agenda.',
  },
};

export function textosDaProposta(acao: AcaoDoAssistente): TextosDaProposta {
  return TEXTOS[acao];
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
  'Remarcar a consulta da Maria Silva para quinta à tarde',
  'Cancelar a consulta de amanhã às 9h do João',
];

export const EXEMPLOS_DO_PROFISSIONAL = [
  'Quem eu atendo amanhã?',
  'Meus horários livres desta semana',
  'Tenho algum cliente com o nome Maria Silva?',
  'Marcar a Maria Silva na quarta de manhã',
  'Remarcar a consulta da Maria Silva para quinta à tarde',
  'Cancelar a consulta de amanhã às 9h do João',
];

/** Os textos da página do assistente, de cada escopo. */
export interface TextosDaPagina {
  titulo: string;
  voltarPara: string;
  voltarRotulo: string;
  introducao: string;
  placeholder: string;
  rodape: string;
  exemplos: string[];
}

const TEXTOS_DA_PAGINA: Record<EscopoDoAssistente, TextosDaPagina> = {
  clinica: {
    titulo: 'Assistente da clínica',
    voltarPara: '/agenda-clinica',
    voltarRotulo: 'Voltar para a agenda da clínica',
    introducao: 'Peça em uma frase. Eu acho clientes, vejo a agenda e os horários livres e preparo marcações, remarcações e cancelamentos, mas nada muda na agenda até você confirmar.',
    placeholder: 'Ex.: marcar a Maria Silva com a Beatriz na quarta de manhã',
    rodape: 'O assistente só vê nomes, horários, profissionais e setores, nunca prontuário nem valores. Nada é marcado, remarcado nem cancelado sem o seu clique em Confirmar.',
    exemplos: EXEMPLOS_DE_PEDIDO,
  },
  proprio: {
    titulo: 'Assistente da agenda',
    voltarPara: '/agenda',
    voltarRotulo: 'Voltar para a agenda',
    introducao: 'Peça em uma frase. Eu acho os seus clientes, vejo a sua agenda e os seus horários livres e preparo marcações, remarcações e cancelamentos, mas nada muda na agenda até você confirmar.',
    placeholder: 'Ex.: marcar a Maria Silva na quarta de manhã',
    rodape: 'O assistente só vê a sua agenda e os seus clientes, e só nomes, horários e setores: nunca prontuário nem valores. Nada é marcado, remarcado nem cancelado sem o seu clique em Confirmar.',
    exemplos: EXEMPLOS_DO_PROFISSIONAL,
  },
};

export function textosDaPagina(escopo: EscopoDoAssistente): TextosDaPagina {
  return TEXTOS_DA_PAGINA[escopo];
}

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

/** As linhas do cartão de confirmação. O setor só aparece quando a consulta tem setor. */
export function linhasDaProposta(r: ResumoDaProposta): { rotulo: string; valor: string }[] {
  const acao = acaoDaProposta(r);
  if (acao === 'remarcar') {
    const linhasDaRemarcacao = [
      { rotulo: 'Cliente', valor: r.cliente_nome || 'Cliente' },
      {
        rotulo: 'Profissional',
        valor: r.profissional_anterior_nome
          ? `${r.profissional_anterior_nome} → ${r.profissional_nome || 'Profissional'}`
          : r.profissional_nome || 'Profissional',
      },
      { rotulo: 'De', valor: dataEHora(r.inicio_anterior, r.fim_anterior) },
      { rotulo: 'Para', valor: dataEHora(r.inicio, r.fim) },
    ];
    if (r.local_nome) linhasDaRemarcacao.push({ rotulo: 'Setor', valor: r.local_nome });
    return linhasDaRemarcacao;
  }
  if (acao === 'cancelar') {
    const linhasDoCancelamento = [
      { rotulo: 'Cliente', valor: r.cliente_nome || 'Cliente' },
      { rotulo: 'Profissional', valor: r.profissional_nome || 'Profissional' },
      { rotulo: 'Quando', valor: dataEHora(r.inicio, r.fim) },
    ];
    if (r.local_nome) linhasDoCancelamento.push({ rotulo: 'Setor', valor: r.local_nome });
    return linhasDoCancelamento;
  }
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
  ['so_profissional', 'Só o profissional dono da agenda pode confirmar.'],
  ['consulta_mudou', 'A consulta mudou depois que a proposta foi preparada. Peça de novo ao assistente.'],
  ['consulta_invalida', 'Essa consulta não existe mais na agenda. Peça de novo ao assistente.'],
  ['consulta_nao_alteravel', 'Essa consulta já foi cancelada ou concluída, ou teve falta. Não dá para mexer nela por aqui.'],
  ['consulta_sem_cliente', 'Esse compromisso não tem cliente. Mexa nele direto na Agenda.'],
  ['consulta_ja_passou', 'Essa consulta já passou. Mexa nela direto na Agenda.'],
  ['sem_mudanca', 'A consulta já está nesse horário, com esse profissional.'],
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

export interface OpcaoDaResposta {
  numero: number;
  texto: string;
}

const LINHA_NUMERADA = /^\s*(?:[-*•]\s+)?\**(\d{1,2})[.)]\**\s+(\S.*?)\s*$/;
const MAX_OPCOES = 8;
const MAX_LETRAS_DA_OPCAO = 200;

/**
 * As possibilidades que o assistente listou na resposta ("1. Quinta, 17/12, às 09:00", "2. …"), para a pessoa tocar em vez de digitar.
 * Só vale uma lista de verdade: numerada a partir do 1, em ordem, com pelo menos duas linhas. Qualquer outra coisa não vira botão.
 */
export function opcoesDaResposta(texto: string): OpcaoDaResposta[] {
  const achadas: OpcaoDaResposta[] = [];
  for (const linha of texto.split('\n')) {
    const m = LINHA_NUMERADA.exec(linha);
    if (!m) continue;
    const limpo = m[2].replace(/\*\*|__|`/g, '').trim().slice(0, MAX_LETRAS_DA_OPCAO);
    if (limpo) achadas.push({ numero: Number(m[1]), texto: limpo });
  }
  if (achadas.length < 2 || achadas.some((o, i) => o.numero !== i + 1)) return [];
  return achadas.slice(0, MAX_OPCOES);
}

/** O que o toque numa possibilidade envia: o número e o texto, para o pedido ser entendido sozinho. */
export function pedidoDaOpcao(o: OpcaoDaResposta): string {
  return `Opção ${o.numero}: ${o.texto}`;
}

/** O que vai junto do pedido: só falas de pessoa e respostas de verdade do assistente, nunca os avisos de erro. */
export function historicoParaEnviar(mensagens: MensagemDoChat[]): { role: 'user' | 'assistant'; content: string }[] {
  return mensagens
    .filter((m) => !m.erro && m.texto.trim())
    .map((m) => ({ role: m.role, content: m.texto.trim().slice(0, MAX_LETRAS_POR_TURNO) }))
    .slice(-MAX_TURNOS_ENVIADOS);
}
