// Cobrança ao concluir a sessão e avisos de pacote.
// O servidor (funções cobranca_da_sessao, registrar_cobranca_sessao e pacotes_e_cobrancas) decide o que vale.
// Aqui ficam os tipos, a leitura do valor digitado, os textos e a montagem da lista da tela Hoje.

import { format, parseISO } from '@/lib/dateSafe';
import { ptBR } from 'date-fns/locale';

export type EstadoDaCobranca = 'pendente' | 'pacote' | 'registrada';
export type ModoDaCobranca = 'avulsa' | 'pacote' | 'convenio' | 'sem_cobranca';
export type FormaDePagamento = 'pix' | 'cartao' | 'dinheiro';
export type MotivoSemCobranca = 'avaliacao_gratuita' | 'cortesia' | 'reposicao';
export type TipoDoAviso = 'acabando' | 'vencido' | 'sem_cobranca';
export type FiltroDosAvisos = 'todos' | TipoDoAviso;

export interface PacoteDaSessao {
  id: string;
  nome: string;
  total: number;
  restantes: number;
  valido_ate: string | null;
}

export interface PrecoPadrao {
  valor_sessao: number | null;
  pacote_sessoes: number | null;
  valor_pacote: number | null;
}

export interface CobrancaDaSessao {
  estado: EstadoDaCobranca;
  cliente: string | null;
  profissional: string | null;
  tipo_atendimento: string | null;
  data_inicio: string;
  pacote: PacoteDaSessao | null;
  preco: PrecoPadrao | null;
}

export interface ItemDoAviso {
  tipo: TipoDoAviso;
  paciente_id: string;
  nome: string | null;
  sobrenome: string | null;
  telefone: string | null;
  profissional_id: string;
  profissional_nome: string | null;
  alvo: string;
  pacote_nome: string | null;
  restantes: number | null;
  total: number | null;
  valido_ate: string | null;
  agendamento_id: string | null;
  sessao_em: string | null;
  tipo_atendimento: string | null;
  ultima_sessao: string | null;
  proxima_sessao: string | null;
  pediu_renovacao_em: string | null;
}

export interface ListaDosAvisos {
  clinica_toda: boolean;
  itens: ItemDoAviso[];
}

export interface PacoteDoCliente {
  id: string;
  total: number;
  restantes: number;
  valido_ate: string | null;
  vencido: boolean;
  profissional: string | null;
}

/** Até quantas sessões restantes o pacote já é "acabando". Igual ao servidor. */
export const SESSOES_PARA_AVISAR = 2;
/** Por quantos dias "Já vi" esconde um aviso. Igual ao servidor. */
export const DIAS_DO_JA_VI = 7;

export const ROTULO_DA_FORMA: Record<FormaDePagamento, string> = {
  pix: 'Pix',
  dinheiro: 'Dinheiro',
  cartao: 'Cartão',
};
export const ORDEM_DAS_FORMAS: FormaDePagamento[] = ['pix', 'dinheiro', 'cartao'];

export const ROTULO_DO_MOTIVO: Record<MotivoSemCobranca, string> = {
  avaliacao_gratuita: 'Avaliação gratuita',
  cortesia: 'Cortesia',
  reposicao: 'Reposição de falta',
};
export const ORDEM_DOS_MOTIVOS: MotivoSemCobranca[] = ['avaliacao_gratuita', 'cortesia', 'reposicao'];

export const ROTULO_DO_FILTRO: Record<FiltroDosAvisos, string> = {
  todos: 'Todos',
  acabando: 'Pacote acabando',
  vencido: 'Pacote vencido',
  sem_cobranca: 'Sessão sem cobrança',
};
export const ORDEM_DOS_FILTROS: TipoDoAviso[] = ['acabando', 'vencido', 'sem_cobranca'];

/** Lê o valor como a pessoa digita: "180", "180,50", "1.600,00" ou "1600.5". Devolve null se não for número. */
export function lerValor(texto: string | null | undefined): number | null {
  const limpo = (texto ?? '').replace(/R\$/gi, '').replace(/\s/g, '');
  if (!limpo) return null;
  let normal = limpo;
  if (limpo.includes(',')) normal = limpo.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(limpo)) normal = limpo.replace(/\./g, '');
  if (!/^\d+(\.\d+)?$/.test(normal)) return null;
  const n = Number(normal);
  return Number.isFinite(n) ? n : null;
}

/** Mostra um número no campo de valor: 1600 vira "1600,00". */
export function textoDoValor(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '';
  return n.toFixed(2).replace('.', ',');
}

export interface FormularioDaCobranca {
  modo: ModoDaCobranca | null;
  valor: string;
  forma: FormaDePagamento;
  sessoes: string;
  valorDoPacote: string;
  plano: string;
  motivo: MotivoSemCobranca | null;
  guardarComoPadrao: boolean;
}

export interface ArgumentosDaCobranca {
  p_agendamento: string;
  p_modo: ModoDaCobranca;
  p_valor: number | null;
  p_forma: FormaDePagamento | null;
  p_detalhe: string | null;
  p_sessoes: number | null;
  p_salvar_padrao: boolean;
}

export type ResultadoDaMontagem = { ok: true; args: ArgumentosDaCobranca } | { ok: false; erro: string };

export function formularioInicial(preco: PrecoPadrao | null | undefined): FormularioDaCobranca {
  return {
    modo: null,
    valor: textoDoValor(preco?.valor_sessao),
    forma: 'pix',
    sessoes: preco?.pacote_sessoes ? String(preco.pacote_sessoes) : '10',
    valorDoPacote: textoDoValor(preco?.valor_pacote),
    plano: '',
    motivo: null,
    guardarComoPadrao: true,
  };
}

/** Confere o que foi preenchido e monta os argumentos da função do servidor. */
export function montarArgumentos(agendamentoId: string, f: FormularioDaCobranca): ResultadoDaMontagem {
  if (!f.modo) return { ok: false, erro: 'Escolha como foi a cobrança.' };
  const base = { p_agendamento: agendamentoId, p_modo: f.modo, p_salvar_padrao: f.guardarComoPadrao };

  if (f.modo === 'avulsa') {
    const valor = lerValor(f.valor);
    if (valor === null || valor <= 0) return { ok: false, erro: 'Digite o valor da sessão.' };
    if (valor > 100000) return { ok: false, erro: 'Esse valor parece alto demais para uma sessão. Confira.' };
    return { ok: true, args: { ...base, p_valor: valor, p_forma: f.forma, p_detalhe: null, p_sessoes: null } };
  }

  if (f.modo === 'pacote') {
    const sessoes = Number(f.sessoes);
    if (!Number.isInteger(sessoes) || sessoes < 1 || sessoes > 200) return { ok: false, erro: 'Digite quantas sessões tem o pacote.' };
    const valor = lerValor(f.valorDoPacote);
    if (valor === null || valor <= 0) return { ok: false, erro: 'Digite o valor do pacote.' };
    return { ok: true, args: { ...base, p_valor: valor, p_forma: f.forma, p_detalhe: null, p_sessoes: sessoes } };
  }

  if (f.modo === 'convenio') {
    const plano = f.plano.trim().slice(0, 80);
    return { ok: true, args: { ...base, p_valor: null, p_forma: null, p_detalhe: plano || null, p_sessoes: null, p_salvar_padrao: false } };
  }

  if (!f.motivo) return { ok: false, erro: 'Escolha o motivo.' };
  return { ok: true, args: { ...base, p_valor: null, p_forma: null, p_detalhe: f.motivo, p_sessoes: null, p_salvar_padrao: false } };
}

/** Texto do erro que o servidor devolve, em português simples. */
export function erroDaCobranca(mensagem: string | null | undefined): string {
  const m = mensagem ?? '';
  if (m.includes('ja_tem_pacote_ativo')) return 'Este cliente ainda tem um pacote com sessões. Use "Sessão avulsa" ou espere o pacote acabar.';
  if (m.includes('ja_registrada')) return 'Esta sessão já tem cobrança registrada.';
  if (m.includes('sessao_nao_concluida')) return 'Só dá para registrar a cobrança de uma sessão concluída.';
  if (m.includes('sessao_de_outro_profissional')) return 'Você não tem acesso a esta sessão.';
  if (m.includes('valor_invalido')) return 'O valor digitado não foi aceito. Confira.';
  return 'Não consegui registrar a cobrança. Tente de novo.';
}

export function primeiroNome(nomeCompleto: string | null | undefined): string {
  const primeiro = (nomeCompleto ?? '').trim().split(/\s+/)[0] ?? '';
  if (!primeiro) return '';
  return primeiro.charAt(0).toUpperCase() + primeiro.slice(1).toLowerCase();
}

export function nomeDoItem(i: Pick<ItemDoAviso, 'nome' | 'sobrenome'>): string {
  return `${i.nome ?? ''} ${i.sobrenome ?? ''}`.trim() || 'Cliente';
}

export function iniciaisDoItem(i: Pick<ItemDoAviso, 'nome' | 'sobrenome'>): string {
  const a = (i.nome ?? '').trim().charAt(0);
  const b = (i.sobrenome ?? '').trim().charAt(0);
  return `${a}${b}`.toUpperCase() || '?';
}

export function textoRestantes(restantes: number, total: number): string {
  return `${restantes} de ${total}`;
}

/** Mensagem pronta de WhatsApp. O profissional pode mudar antes de enviar. */
export function mensagemDeRenovacao(args: { cliente: string | null; restantes: number; vencido?: boolean }): string {
  const nome = primeiroNome(args.cliente);
  const abertura = nome ? `Oi, ${nome}!` : 'Oi!';
  if (args.vencido) {
    const sobrou = args.restantes === 1 ? 'ainda sobrou 1 sessão' : `ainda sobraram ${args.restantes} sessões`;
    return `${abertura} Seu pacote venceu e ${sobrou}. Quer combinar como usar? Posso reservar os horários para você.`;
  }
  const resta = args.restantes === 1 ? 'resta 1' : `restam ${args.restantes}`;
  return `${abertura} Seu pacote está nas últimas sessões (${resta}). Quer renovar para continuar sem pausa? Posso reservar já os próximos horários.`;
}

/** Link do WhatsApp com a mensagem pronta. Devolve null se o telefone não serve. */
export function linkDoWhatsapp(telefone: string | null | undefined, texto: string): string | null {
  let digitos = (telefone ?? '').replace(/\D/g, '');
  if (digitos.length === 10 || digitos.length === 11) digitos = `55${digitos}`;
  if (!/^55\d{10,11}$/.test(digitos)) return null;
  return `https://wa.me/${digitos}?text=${encodeURIComponent(texto)}`;
}

function dia(valor: string | null | undefined, padrao = 'dd/MM'): string {
  if (!valor) return '';
  return format(parseISO(valor), padrao, { locale: ptBR });
}

export function contarPorTipo(itens: ItemDoAviso[]): Record<TipoDoAviso, number> {
  const n: Record<TipoDoAviso, number> = { acabando: 0, vencido: 0, sem_cobranca: 0 };
  for (const i of itens) n[i.tipo] += 1;
  return n;
}

export function filtrarAvisos(itens: ItemDoAviso[], filtro: FiltroDosAvisos): ItemDoAviso[] {
  return filtro === 'todos' ? itens : itens.filter(i => i.tipo === filtro);
}

function juntar(partes: string[]): string {
  if (partes.length <= 1) return partes.join('');
  return `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}`;
}

/** Frase do cabeçalho do bloco: "3 pacotes acabando, 1 vencido e 3 sessões sem cobrança registrada". */
export function resumoDosAvisos(itens: ItemDoAviso[]): string {
  const n = contarPorTipo(itens);
  const partes: string[] = [];
  if (n.acabando) partes.push(n.acabando === 1 ? '1 pacote acabando' : `${n.acabando} pacotes acabando`);
  if (n.vencido) partes.push(n.vencido === 1 ? '1 vencido' : `${n.vencido} vencidos`);
  if (n.sem_cobranca) partes.push(n.sem_cobranca === 1 ? '1 sessão sem cobrança registrada' : `${n.sem_cobranca} sessões sem cobrança registrada`);
  return partes.length ? juntar(partes) : 'Nenhum pacote acabando e nenhuma sessão sem cobrança';
}

export type AcaoDoAviso = 'renovar' | 'falar' | 'registrar';

export interface CartaoDoAviso {
  chave: string;
  tipo: TipoDoAviso;
  nome: string;
  iniciais: string;
  chip: string;
  titulo: string;
  texto: string;
  tags: string[];
  acao: AcaoDoAviso;
  rotuloDaAcao: string;
}

/** Tudo o que o cartão do bloco "Pacotes e cobranças" mostra para um item. */
export function cartaoDoAviso(i: ItemDoAviso, clinicaToda: boolean): CartaoDoAviso {
  const nome = nomeDoItem(i);
  const comum = { chave: `${i.tipo}:${i.alvo}`, tipo: i.tipo, nome, iniciais: iniciaisDoItem(i) };
  const tags: string[] = [];
  if (clinicaToda && i.profissional_nome) tags.push(i.profissional_nome);

  if (i.tipo === 'acabando') {
    const restantes = i.restantes ?? 0;
    const partes: string[] = [];
    partes.push(i.proxima_sessao ? `Próxima sessão marcada para ${dia(i.proxima_sessao)}.` : 'Sem sessão marcada depois da última.');
    if (i.ultima_sessao) partes.push(`Última sessão em ${dia(i.ultima_sessao)}.`);
    if (i.valido_ate) partes.push(`O pacote vale até ${dia(i.valido_ate, 'dd/MM/yyyy')}.`);
    if (i.pacote_nome) tags.push(i.pacote_nome);
    if (i.pediu_renovacao_em) tags.push(`Pediu renovação em ${dia(i.pediu_renovacao_em)}`);
    return {
      ...comum,
      chip: `Resta ${textoRestantes(restantes, i.total ?? restantes)}`,
      titulo: i.pediu_renovacao_em ? 'O cliente pediu para renovar' : 'Boa hora para oferecer a renovação',
      texto: partes.join(' '),
      tags,
      acao: 'renovar',
      rotuloDaAcao: 'Oferecer renovação',
    };
  }

  if (i.tipo === 'vencido') {
    const restantes = i.restantes ?? 0;
    const partes: string[] = [];
    partes.push(i.valido_ate && i.ultima_sessao
      ? `O pacote venceu em ${dia(i.valido_ate)} e a última sessão foi em ${dia(i.ultima_sessao)}.`
      : i.valido_ate ? `O pacote venceu em ${dia(i.valido_ate)}.` : 'O pacote já venceu.');
    partes.push('Vale chamar para usar o saldo ou combinar o que fazer com ele.');
    if (!i.proxima_sessao) tags.push('Sem sessão marcada');
    return {
      ...comum,
      chip: 'Pacote vencido',
      titulo: restantes === 1 ? 'Sobrou 1 sessão que o cliente já pagou' : `Sobraram ${restantes} sessões que o cliente já pagou`,
      texto: partes.join(' '),
      tags,
      acao: 'falar',
      rotuloDaAcao: 'Falar com o cliente',
    };
  }

  if (i.tipo_atendimento && i.sessao_em) tags.push(`${rotuloDoAtendimento(i.tipo_atendimento)} · ${dia(i.sessao_em, 'HH:mm')}`);
  return {
    ...comum,
    chip: 'Sessão sem cobrança',
    titulo: i.sessao_em ? `Atendida em ${dia(i.sessao_em)} sem pacote, venda ou convênio` : 'Atendida sem pacote, venda ou convênio',
    texto: 'Registre como foi: avulsa, pacote, convênio ou sem cobrança. Ela sai da lista assim que for registrada.',
    tags,
    acao: 'registrar',
    rotuloDaAcao: 'Registrar cobrança',
  };
}

export function rotuloDoAtendimento(tipo: string | null | undefined): string {
  const t = (tipo ?? '').trim().toLowerCase();
  if (!t) return 'Sessão';
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Texto curto do pacote para o aviso ao concluir a sessão. */
export function avisoDoPacote(p: Pick<PacoteDaSessao, 'restantes' | 'total'>): string {
  if (p.restantes <= 0) return `Última sessão do pacote usada (${p.total} de ${p.total}).`;
  return `Resta ${textoRestantes(p.restantes, p.total)} no pacote.`;
}

export function pacoteAcabando(p: Pick<PacoteDaSessao, 'restantes'> | null | undefined): boolean {
  return !!p && p.restantes <= SESSOES_PARA_AVISAR;
}
