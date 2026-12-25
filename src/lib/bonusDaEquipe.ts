// Bônus do cliente visto pela equipe e pelo administrador: trocas para entregar, saldo na gaveta do cartão e regras do programa.
// Quem decide o que cada pessoa pode ver ou fazer é o servidor; aqui só se apresenta e se confere o que o formulário envia.

import type { LancamentoDoExtrato, TipoDeItem, PeriodoDoLimite, SituacaoDaTroca } from '@/lib/bonusDoCliente';

export interface TrocaParaEntregar {
  id: string;
  paciente_id: string;
  paciente_nome: string;
  profissional_nome: string | null;
  item_nome: string;
  item_tipo: TipoDeItem;
  desconto_pct: number | null;
  quem_entrega: string;
  custo: number;
  codigo: string;
  pedido_em: string;
  valido_ate: string;
}

export interface TrocaEntregue {
  id: string;
  paciente_nome: string;
  item_nome: string;
  item_tipo: TipoDeItem;
  desconto_pct: number | null;
  custo: number;
  status: SituacaoDaTroca;
  resolvido_em: string | null;
  resolvido_por: string | null;
  papel: 'recepcao' | 'profissional' | null;
}

export interface ResumoDasTrocas {
  para_entregar: number;
  entregues_no_mes: number;
  bonus_entregues_no_mes: number;
  por_item: Record<string, number>;
  em_circulacao: number | null;
  valor_do_bonus: number | null;
}

export interface TrocasDaEquipe {
  programa_existe: boolean;
  programa_ativo: boolean;
  e_dono: boolean;
  pendentes: TrocaParaEntregar[];
  recentes: TrocaEntregue[];
  resumo: ResumoDasTrocas;
}

export interface BonusNaGaveta {
  ativo: boolean;
  saldo?: number;
  reservado?: number;
  vencem?: { quando: string; quantidade: number } | null;
  pedidos?: { id: string; item_nome: string; custo: number; codigo: string; valido_ate: string }[];
  pode_ajustar?: boolean;
  extrato?: LancamentoDoExtrato[];
  // Os campos do piloto vieram depois: um servidor mais antigo não os devolve, e vale "sem piloto".
  programa_ligado?: boolean;
  piloto?: ParticipacaoNoPiloto;
}

/** Onde o cliente está no piloto do bônus. `modo` = o programa só vale para quem está no piloto; `pode_gerir` = só o administrador. */
export interface ParticipacaoNoPiloto {
  modo: boolean;
  participa: boolean;
  desde: string | null;
  pode_gerir: boolean;
}

export interface ClienteDoPiloto {
  paciente_id: string;
  nome: string;
  sobrenome: string | null;
  profissional_nome: string | null;
  desde: string;
  saldo: number;
}

export interface PilotoDoBonus {
  total: number;
  clientes: ClienteDoPiloto[];
}

export interface CandidatoAoPiloto {
  paciente_id: string;
  nome: string;
  sobrenome: string | null;
  profissional_nome: string | null;
  classificacao: string | null;
}

export interface ProgramaDeBonus {
  id: string;
  ativo: boolean;
  desde: string | null;
  validade_meses: number;
  teto_mensal: number;
  desconto_maximo_pct: number;
  pedido_validade_dias: number;
  valor_do_bonus: number;
  v_carimbo: number;
  v_mes_completo: number;
  v_mes_sem_faltar: number;
  v_pagamento: number;
  max_pagamentos_mes: number;
  v_nivel_bronze: number;
  v_nivel_prata: number;
  v_nivel_ouro: number;
  v_nivel_platina: number;
  v_nivel_diamante: number;
  meta: number;
  // O piloto veio depois: um servidor mais antigo não devolve, e vale "sem piloto".
  so_piloto?: boolean;
  aberto_a_todos_desde?: string | null;
  piloto_total?: number;
  // Os campos de convite vieram depois: um servidor mais antigo não os devolve, e valem os padrões de PADRAO_DOS_CONVITES.
  convites_ativo?: boolean;
  v_convite_amigo?: number;
  v_convite_familiar?: number;
  v_convite_convidado?: number;
  convite_quando?: QuandoOConviteConta;
  convites_por_mes?: number;
  convite_validade_dias?: number;
  convite_exige_sessao?: boolean;
}

export type QuandoOConviteConta = 'atendida' | 'atendida_paga';

export const PADRAO_DOS_CONVITES = {
  convites_ativo: false,
  v_convite_amigo: 100,
  v_convite_familiar: 100,
  v_convite_convidado: 50,
  convite_quando: 'atendida' as QuandoOConviteConta,
  convites_por_mes: 5,
  convite_validade_dias: 60,
  convite_exige_sessao: true,
};

export interface ItemDoCatalogo {
  id: string;
  nome: string;
  descricao: string | null;
  tipo: TipoDeItem;
  custo: number;
  desconto_pct: number | null;
  quem_entrega: string;
  limite_qtd: number | null;
  limite_periodo: PeriodoDoLimite | null;
  ativo: boolean;
  ordem: number;
}

export interface ProgramaComCatalogo {
  programa: ProgramaDeBonus;
  itens: ItemDoCatalogo[];
}

function partes(iso: string): { ano: number; mes: number; dia: number } {
  const [ano, mes, dia] = iso.slice(0, 10).split('-').map(Number);
  return { ano, mes, dia };
}

const doisDigitos = (n: number) => String(n).padStart(2, '0');

export function dataCurtaDoBonus(iso: string): string {
  const { mes, dia } = partes(iso);
  return `${doisDigitos(dia)}/${doisDigitos(mes)}`;
}

function diasDe(iso: string): number {
  const { ano, mes, dia } = partes(iso);
  return Math.round(Date.UTC(ano, mes - 1, dia) / 86_400_000);
}

/** Até quando o código vale, em palavras que a recepção entende de relance. */
export function textoDoPrazoDaTroca(validoAte: string, hoje: string): string {
  const falta = diasDe(validoAte) - diasDe(hoje);
  if (falta < 0) return 'vencido';
  if (falta === 0) return 'vale só hoje';
  if (falta === 1) return 'vale até amanhã';
  return `vale até ${dataCurtaDoBonus(validoAte)}`;
}

/** A data do pedido, escrita para quem confere o código com o cliente: "hoje 09:12", "ontem 18:40", "22/12". */
export function textoDoPedidoEm(pedidoEm: string, agora: Date): string {
  const quando = new Date(pedidoEm);
  if (Number.isNaN(quando.getTime())) return '';
  const dia = (d: Date) => `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;
  const hora = `${doisDigitos(quando.getHours())}:${doisDigitos(quando.getMinutes())}`;
  const diferenca = diasDe(dia(agora)) - diasDe(dia(quando));
  if (diferenca === 0) return `hoje ${hora}`;
  if (diferenca === 1) return `ontem ${hora}`;
  return dataCurtaDoBonus(dia(quando));
}

export function textoDoItemNaTroca(t: Pick<TrocaParaEntregar, 'item_tipo' | 'desconto_pct' | 'quem_entrega'>): string {
  if (t.item_tipo === 'desconto' && t.desconto_pct) return `${t.desconto_pct}% na próxima cobrança`;
  return `entrega: ${t.quem_entrega.toLowerCase()}`;
}

export function textoDeQuemEntregou(t: Pick<TrocaEntregue, 'resolvido_por' | 'papel'>): string {
  if (!t.resolvido_por) return 'entregue pela equipe';
  const papel = t.papel === 'recepcao' ? ' (recepção)' : '';
  return `entregue por ${t.resolvido_por}${papel}`;
}

export function formatarReais(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** R$ sem centavos para valores grandes ("R$ 410"), com centavos quando há (R$ 0,20). */
export function formatarReaisCurto(valor: number): string {
  const inteiro = Math.abs(valor - Math.round(valor)) < 0.005;
  return valor.toLocaleString('pt-BR', {
    style: 'currency', currency: 'BRL', minimumFractionDigits: inteiro ? 0 : 2, maximumFractionDigits: inteiro ? 0 : 2,
  });
}

export function custoEstimadoDoMes(resumo: Pick<ResumoDasTrocas, 'bonus_entregues_no_mes' | 'valor_do_bonus'>): number | null {
  if (resumo.valor_do_bonus === null) return null;
  return resumo.bonus_entregues_no_mes * resumo.valor_do_bonus;
}

/** "9 Café, 6 Desconto de 10%": os itens mais entregues do mês. */
export function textoDosMaisEntregues(porItem: Record<string, number>, limite = 3): string {
  const lista = Object.entries(porItem).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR')).slice(0, limite);
  if (lista.length === 0) return 'nenhuma entrega neste mês';
  return lista.map(([nome, n]) => `${n} ${nome}`).join(' · ');
}

export function filtrarTrocas(trocas: TrocaParaEntregar[], busca: string): TrocaParaEntregar[] {
  const termo = busca.trim().toLocaleLowerCase('pt-BR');
  if (!termo) return trocas;
  const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const alvo = semAcento(termo);
  return trocas.filter(t => semAcento(`${t.paciente_nome} ${t.codigo} ${t.item_nome}`.toLocaleLowerCase('pt-BR')).includes(alvo));
}

export const MOTIVO_MAXIMO_DA_RECUSA = 120;

const ERROS_DA_EQUIPE: Record<string, string> = {
  troca_ja_resolvida: 'Esta troca já foi resolvida por outra pessoa. Atualize a lista.',
  pedido_vencido: 'O código deste pedido já venceu e os bônus voltaram para o cliente.',
  so_o_dono_do_programa: 'Só o administrador do programa pode fazer isso.',
  so_administrador: 'Só o administrador da clínica define as regras dos bônus.',
  so_profissional: 'Só profissionais podem definir as regras dos bônus.',
  saldo_insuficiente: 'O cliente não tem tantos bônus para tirar.',
  motivo_obrigatorio: 'Escreva o motivo, de 5 a 200 letras. Ele fica no extrato do cliente.',
  valor_invalido: 'Confira os números: algum valor está fora do que o programa aceita.',
  desconto_acima_do_maximo: 'O desconto passa do máximo por sessão definido nas regras gerais.',
  programa_desligado: 'O programa de bônus está desligado.',
  item_inexistente: 'Este item não existe mais. Atualize a tela.',
  programa_inexistente: 'O programa de bônus ainda não foi criado.',
  dados_invalidos: 'Os dados enviados não são válidos. Confira os campos.',
  mesma_pessoa: 'Quem foi indicado e quem indicou precisam ser pessoas diferentes.',
  convidador_inexistente: 'Não encontrei o cliente que indicou. Atualize a tela e escolha de novo.',
  convite_indisponivel: 'Este cliente não pode convidar agora: confira se ele já fez uma sessão e tem vínculo ativo.',
  outra_equipe: 'Os dois clientes precisam ser da mesma clínica ou do mesmo profissional.',
  ja_convidado: 'Este cliente já entrou por um convite. Não dá para registrar outro.',
  ja_fez_sessao: 'Este cliente já fez uma sessão. A indicação só pode ser registrada antes da primeira.',
  ja_convidou_de_volta: 'Esta pessoa já convidou quem você escolheu. Não vale convite de volta.',
  convite_inexistente: 'Este convite não existe mais. Atualize a tela.',
  convite_ja_resolvido: 'Este convite já foi resolvido e não pode mais ser cancelado.',
  sem_acesso: 'Você não tem acesso a este cliente para fazer isso.',
  tipo_invalido: 'Escolha se foi um amigo ou um familiar.',
  troca_pendente: 'Este cliente tem um pedido de troca esperando. Entregue ou recuse o pedido antes de tirar do piloto.',
  convites_so_sem_piloto: 'Enquanto o piloto estiver valendo, os convites ficam desligados. Primeiro se testa o bônus.',
  cliente_fora_da_equipe: 'Algum cliente escolhido não é da sua equipe ou ainda não aceitou o termo atual. Atualize a busca.',
  nao_esta_no_piloto: 'Este cliente já não está no piloto. Atualize a tela.',
};

export function textoDoErroDaEquipe(mensagem: string | undefined): string {
  const chave = Object.keys(ERROS_DA_EQUIPE).find(k => mensagem?.includes(k));
  return chave ? ERROS_DA_EQUIPE[chave] : 'Não consegui concluir agora. Nada foi alterado. Tente de novo em instantes.';
}

export const TIPOS_DE_ITEM: [TipoDeItem, string][] = [['brinde', 'Brinde'], ['desconto', 'Desconto'], ['sessao', 'Sessão ou aula']];
export const PERIODOS_DO_LIMITE: [PeriodoDoLimite, string][] = [['mes', 'por mês'], ['trimestre', 'por trimestre'], ['semestre', 'por semestre']];

export function textoDoLimiteDoItem(item: Pick<ItemDoCatalogo, 'limite_qtd' | 'limite_periodo'>): string {
  if (!item.limite_qtd || !item.limite_periodo) return 'sem limite';
  const periodo = PERIODOS_DO_LIMITE.find(([chave]) => chave === item.limite_periodo)?.[1] ?? '';
  return `${item.limite_qtd} ${periodo}`;
}

// ── Formulários do administrador ──

/** Valores digitados: ficam como texto até o servidor receber. */
export interface RascunhoDoPrograma {
  ativo: boolean;
  so_piloto: boolean;
  convites_ativo: boolean;
  convite_quando: QuandoOConviteConta;
  convite_exige_sessao: boolean;
  validade_meses: string;
  teto_mensal: string;
  desconto_maximo_pct: string;
  pedido_validade_dias: string;
  valor_do_bonus: string;
  v_carimbo: string;
  v_mes_completo: string;
  v_mes_sem_faltar: string;
  v_pagamento: string;
  max_pagamentos_mes: string;
  v_nivel_bronze: string;
  v_nivel_prata: string;
  v_nivel_ouro: string;
  v_nivel_platina: string;
  v_nivel_diamante: string;
  v_convite_amigo: string;
  v_convite_familiar: string;
  v_convite_convidado: string;
  convites_por_mes: string;
  convite_validade_dias: string;
}

export type CampoDoPrograma = Exclude<keyof RascunhoDoPrograma, 'ativo' | 'so_piloto' | 'convites_ativo' | 'convite_quando' | 'convite_exige_sessao'>;

/** Faixa que o servidor aceita em cada campo (a mesma das restrições da tabela). */
export const LIMITES_DO_PROGRAMA: Record<CampoDoPrograma, { min: number; max: number; rotulo: string; decimal?: boolean }> = {
  validade_meses: { min: 1, max: 36, rotulo: 'Validade dos bônus' },
  teto_mensal: { min: 0, max: 10000, rotulo: 'Teto de ganho por mês' },
  desconto_maximo_pct: { min: 0, max: 100, rotulo: 'Desconto máximo por sessão' },
  pedido_validade_dias: { min: 1, max: 60, rotulo: 'Validade do pedido de troca' },
  valor_do_bonus: { min: 0, max: 1000, rotulo: 'Valor de 1 bônus', decimal: true },
  v_carimbo: { min: 0, max: 1000, rotulo: 'Carimbo do cartão' },
  v_mes_completo: { min: 0, max: 1000, rotulo: 'Mês completo' },
  v_mes_sem_faltar: { min: 0, max: 1000, rotulo: 'Mês sem faltar' },
  v_pagamento: { min: 0, max: 1000, rotulo: 'Pagamento em dia' },
  max_pagamentos_mes: { min: 0, max: 100, rotulo: 'Máximo de pagamentos por mês' },
  v_nivel_bronze: { min: 0, max: 5000, rotulo: 'Sequência de 1 mês' },
  v_nivel_prata: { min: 0, max: 5000, rotulo: 'Sequência de 3 meses' },
  v_nivel_ouro: { min: 0, max: 5000, rotulo: 'Sequência de 6 meses' },
  v_nivel_platina: { min: 0, max: 5000, rotulo: 'Sequência de 9 meses' },
  v_nivel_diamante: { min: 0, max: 5000, rotulo: 'Sequência de 12 meses' },
  v_convite_amigo: { min: 0, max: 1000, rotulo: 'Bônus de quem convida um amigo' },
  v_convite_familiar: { min: 0, max: 1000, rotulo: 'Bônus de quem convida um familiar' },
  v_convite_convidado: { min: 0, max: 1000, rotulo: 'Bônus de boas-vindas do convidado' },
  convites_por_mes: { min: 1, max: 50, rotulo: 'Convites premiados por mês' },
  convite_validade_dias: { min: 7, max: 365, rotulo: 'Validade do convite' },
};

const CAMPOS_DO_PROGRAMA = Object.keys(LIMITES_DO_PROGRAMA) as CampoDoPrograma[];

function comoTexto(n: number): string {
  return String(n).replace('.', ',');
}

export function rascunhoDoPrograma(p: ProgramaDeBonus): RascunhoDoPrograma {
  const r = {
    ativo: p.ativo,
    so_piloto: p.so_piloto ?? false,
    convites_ativo: p.convites_ativo ?? PADRAO_DOS_CONVITES.convites_ativo,
    convite_quando: p.convite_quando ?? PADRAO_DOS_CONVITES.convite_quando,
    convite_exige_sessao: p.convite_exige_sessao ?? PADRAO_DOS_CONVITES.convite_exige_sessao,
  } as RascunhoDoPrograma;
  for (const campo of CAMPOS_DO_PROGRAMA) {
    const valor = p[campo] ?? (PADRAO_DOS_CONVITES as Record<string, unknown>)[campo];
    r[campo] = comoTexto(Number(valor));
  }
  return r;
}

/** Aceita "0,20" e "0.20". Vazio, letra ou número quebrado dá NaN. */
export function lerNumero(texto: string, decimal = false): number {
  const limpo = texto.trim().replace(',', '.');
  if (limpo === '') return Number.NaN;
  if (!/^\d+(\.\d+)?$/.test(limpo)) return Number.NaN;
  const n = Number(limpo);
  if (!decimal && !Number.isInteger(n)) return Number.NaN;
  return n;
}

export type ErrosDoFormulario = Record<string, string>;

export function validarPrograma(r: RascunhoDoPrograma): ErrosDoFormulario {
  const erros: ErrosDoFormulario = {};
  for (const campo of CAMPOS_DO_PROGRAMA) {
    const { min, max, rotulo, decimal } = LIMITES_DO_PROGRAMA[campo];
    const n = lerNumero(r[campo], decimal);
    if (Number.isNaN(n) || n < min || n > max) {
      erros[campo] = `${rotulo}: informe ${decimal ? 'um valor' : 'um número inteiro'} de ${comoTexto(min)} a ${comoTexto(max)}.`;
    }
  }
  return erros;
}

export function programaParaEnvio(r: RascunhoDoPrograma): Record<string, number | boolean | string> {
  const dados: Record<string, number | boolean | string> = {
    ativo: r.ativo, so_piloto: r.so_piloto, convites_ativo: r.so_piloto ? false : r.convites_ativo,
    convite_quando: r.convite_quando, convite_exige_sessao: r.convite_exige_sessao,
  };
  for (const campo of CAMPOS_DO_PROGRAMA) dados[campo] = lerNumero(r[campo], LIMITES_DO_PROGRAMA[campo].decimal);
  return dados;
}

export function programaMudou(original: ProgramaDeBonus, r: RascunhoDoPrograma): boolean {
  const base = rascunhoDoPrograma(original);
  return (Object.keys(base) as (keyof RascunhoDoPrograma)[]).some(k => base[k] !== r[k]);
}

/** Ligar o programa de novo (estava desligado) grava hoje como o início: pede confirmação antes. */
export function estaLigandoAgora(original: ProgramaDeBonus, r: RascunhoDoPrograma): boolean {
  return r.ativo && !original.ativo;
}

/** Passar de "todos os clientes" para "só o piloto" com o programa já valendo: quem está fora deixa de ver e de ganhar. */
export function estaFechandoNoPiloto(original: ProgramaDeBonus, r: RascunhoDoPrograma): boolean {
  return original.ativo && !(original.so_piloto ?? false) && r.so_piloto;
}

/** Passar de "só o piloto" para "todos os clientes": o bônus abre para quem estava fora, a partir de hoje. */
export function estaAbrindoParaTodos(original: ProgramaDeBonus, r: RascunhoDoPrograma): boolean {
  return (original.so_piloto ?? false) && !r.so_piloto;
}

/** Ligar os convites (estavam desligados) abre o link público e a aba Convidar dos clientes: pede confirmação antes. */
export function estaLigandoConvites(original: ProgramaDeBonus, r: RascunhoDoPrograma): boolean {
  return r.convites_ativo && !(original.convites_ativo ?? false);
}

export interface RascunhoDoItem {
  id: string | null;
  nome: string;
  descricao: string;
  tipo: TipoDeItem;
  custo: string;
  desconto_pct: string;
  quem_entrega: string;
  limite_qtd: string;
  limite_periodo: PeriodoDoLimite | '';
  ativo: boolean;
}

export function itemEmBranco(): RascunhoDoItem {
  return { id: null, nome: '', descricao: '', tipo: 'brinde', custo: '', desconto_pct: '', quem_entrega: 'Recepção', limite_qtd: '', limite_periodo: '', ativo: true };
}

export function rascunhoDoItem(i: ItemDoCatalogo): RascunhoDoItem {
  return {
    id: i.id, nome: i.nome, descricao: i.descricao ?? '', tipo: i.tipo, custo: String(i.custo),
    desconto_pct: i.desconto_pct === null ? '' : String(i.desconto_pct), quem_entrega: i.quem_entrega,
    limite_qtd: i.limite_qtd === null ? '' : String(i.limite_qtd), limite_periodo: i.limite_periodo ?? '', ativo: i.ativo,
  };
}

export function validarItem(r: RascunhoDoItem, descontoMaximo: number): ErrosDoFormulario {
  const erros: ErrosDoFormulario = {};
  if (r.nome.trim().length < 2 || r.nome.trim().length > 60) erros.nome = 'Dê um nome de 2 a 60 letras.';
  const custo = lerNumero(r.custo);
  if (Number.isNaN(custo) || custo < 1 || custo > 100000) erros.custo = 'Informe quantos bônus o item custa, de 1 a 100.000.';
  if (r.tipo === 'desconto') {
    const pct = lerNumero(r.desconto_pct);
    if (Number.isNaN(pct) || pct < 1) erros.desconto_pct = 'Informe a porcentagem do desconto.';
    else if (pct > descontoMaximo) erros.desconto_pct = `O desconto máximo por sessão é ${descontoMaximo}%. Mude nas regras gerais, se quiser mais.`;
  }
  if (r.quem_entrega.trim().length < 2 || r.quem_entrega.trim().length > 30) erros.quem_entrega = 'Diga quem entrega (por exemplo, Recepção).';
  const temQtd = r.limite_qtd.trim() !== '';
  if (temQtd) {
    const qtd = lerNumero(r.limite_qtd);
    if (Number.isNaN(qtd) || qtd < 1 || qtd > 100) erros.limite_qtd = 'O limite precisa ser um número de 1 a 100.';
    if (r.limite_periodo === '') erros.limite_periodo = 'Escolha o período do limite.';
  } else if (r.limite_periodo !== '') {
    erros.limite_qtd = 'Informe quantas vezes por período, ou tire o período.';
  }
  if (r.descricao.trim().length > 120) erros.descricao = 'A descrição pode ter até 120 letras.';
  return erros;
}

export function itemParaEnvio(r: RascunhoDoItem): Record<string, unknown> {
  const temLimite = r.limite_qtd.trim() !== '' && r.limite_periodo !== '';
  return {
    ...(r.id ? { id: r.id } : {}),
    nome: r.nome.trim(),
    descricao: r.descricao.trim() === '' ? null : r.descricao.trim(),
    tipo: r.tipo,
    custo: lerNumero(r.custo),
    desconto_pct: r.tipo === 'desconto' ? lerNumero(r.desconto_pct) : null,
    quem_entrega: r.quem_entrega.trim(),
    limite_qtd: temLimite ? lerNumero(r.limite_qtd) : null,
    limite_periodo: temLimite ? r.limite_periodo : null,
    ativo: r.ativo,
  };
}

// ── "Quanto isso custa": contas de exemplo para o administrador ajustar os valores com segurança ──

export interface CenarioDeCusto {
  titulo: string;
  detalhe: string;
  principal: string;
  secundario: string;
}

/** Quanto um cliente muito fiel ganha em um mês, já com o teto mensal (o nível e os ajustes ficam fora do teto). */
export function ganhoDoClienteFiel(p: Pick<ProgramaDeBonus, 'v_carimbo' | 'v_mes_completo' | 'v_mes_sem_faltar' | 'v_pagamento' | 'max_pagamentos_mes' | 'teto_mensal' | 'meta'>, pagamentosNoMes = 4): number {
  const pagamentos = Math.min(pagamentosNoMes, p.max_pagamentos_mes);
  const bruto = p.meta * p.v_carimbo + p.v_mes_completo + p.v_mes_sem_faltar + pagamentos * p.v_pagamento;
  return Math.min(bruto, p.teto_mensal);
}

export function cenariosDeCusto(p: ProgramaDeBonus, itens: ItemDoCatalogo[]): CenarioDeCusto[] {
  const ganho = ganhoDoClienteFiel(p);
  const pagamentos = Math.min(4, p.max_pagamentos_mes);
  const cenarios: CenarioDeCusto[] = [{
    titulo: 'Cliente muito fiel, por mês',
    detalhe: `${p.meta} carimbos + mês completo + sem faltar + ${pagamentos} ${pagamentos === 1 ? 'pagamento' : 'pagamentos'}`,
    principal: `${ganho.toLocaleString('pt-BR')} bônus`,
    secundario: `≈ ${formatarReaisCurto(ganho * p.valor_do_bonus)}`,
  }];
  const maisCaro = itens.filter(i => i.ativo).sort((a, b) => b.custo - a.custo)[0];
  if (maisCaro && ganho > 0) {
    const meses = Math.ceil(maisCaro.custo / ganho);
    cenarios.push({
      titulo: `Tempo para ${maisCaro.nome.toLocaleLowerCase('pt-BR')}`,
      detalhe: `cliente fiel, ${ganho.toLocaleString('pt-BR')} bônus por mês`,
      principal: meses <= 1 ? '~1 mês' : `~${meses} meses`,
      secundario: `${maisCaro.custo.toLocaleString('pt-BR')} bônus`,
    });
  }
  return cenarios;
}

export interface ContaDosConvites {
  porConvite: number;
  doConvidador: number;
  doConvidado: number;
  porMes: number;
  doConviteMaisCaro: number;
  piorCasoPorCliente: number;
}

/** Quanto custa, em bônus, um convite que deu certo. Amigo e familiar podem valer diferente: a conta usa o mais caro dos dois. */
export function contaDosConvites(amigo: number, familiar: number, convidado: number, porMes: number): ContaDosConvites {
  const doConvidador = Math.max(amigo, familiar);
  const porConvite = doConvidador + convidado;
  return { porConvite, doConvidador, doConvidado: convidado, porMes, doConviteMaisCaro: porConvite, piorCasoPorCliente: porConvite * porMes };
}

export const CLIENTES_NO_EXEMPLO_DE_CONVITES = 10;

export function cenariosDeConvites(conta: ContaDosConvites, valorDoBonus: number): CenarioDeCusto[] {
  const reais = (bonus: number) => `≈ ${formatarReaisCurto(bonus * valorDoBonus)}`;
  const mil = (n: number) => n.toLocaleString('pt-BR');
  return [
    {
      titulo: 'Um convite que deu certo',
      detalhe: `${mil(conta.doConvidador)} para quem convidou + ${mil(conta.doConvidado)} para o convidado = ${mil(conta.porConvite)} bônus`,
      principal: reais(conta.porConvite),
      secundario: '',
    },
    {
      titulo: `${CLIENTES_NO_EXEMPLO_DE_CONVITES} clientes trazem 1 pessoa cada, no mês`,
      detalhe: `${mil(conta.porConvite * CLIENTES_NO_EXEMPLO_DE_CONVITES)} bônus`,
      principal: reais(conta.porConvite * CLIENTES_NO_EXEMPLO_DE_CONVITES),
      secundario: '',
    },
    {
      titulo: 'Pior caso por cliente, por mês',
      detalhe: `${conta.porMes} ${conta.porMes === 1 ? 'convite premiado' : 'convites premiados'} × ${mil(conta.porConvite)} bônus`,
      principal: reais(conta.piorCasoPorCliente),
      secundario: '',
    },
  ];
}

// ── Ajuste manual na gaveta do cartão ──

export type SentidoDoAjuste = 'mais' | 'menos';

export function validarAjuste(valor: string, motivo: string): ErrosDoFormulario {
  const erros: ErrosDoFormulario = {};
  const n = lerNumero(valor);
  if (Number.isNaN(n) || n < 1 || n > 5000) erros.valor = 'Informe uma quantidade de 1 a 5.000 bônus.';
  const m = motivo.trim();
  if (m.length < 5 || m.length > 200) erros.motivo = 'Escreva o motivo, de 5 a 200 letras. Ele fica no extrato.';
  return erros;
}

export function valorDoAjuste(sentido: SentidoDoAjuste, valor: string): number {
  const n = lerNumero(valor);
  return sentido === 'menos' ? -n : n;
}

/** Nome e sobrenome do jeito que aparecem nas listas do piloto. */
export function nomeNoPiloto(c: Pick<ClienteDoPiloto, 'nome' | 'sobrenome'>): string {
  return [c.nome, c.sobrenome].map(parte => (parte ?? '').trim()).filter(Boolean).join(' ');
}

/** Duas letras para o círculo ao lado do nome (primeira do nome e primeira do sobrenome). */
export function iniciaisNoPiloto(c: Pick<ClienteDoPiloto, 'nome' | 'sobrenome'>): string {
  const primeira = (s: string | null) => (s ?? '').trim().charAt(0).toUpperCase();
  return `${primeira(c.nome)}${primeira(c.sobrenome)}` || '?';
}

export const NOMES_DA_CLASSIFICACAO: Record<string, string> = {
  inicio: 'Início', bronze: 'Bronze', prata: 'Prata', ouro: 'Ouro', platina: 'Platina', diamante: 'Diamante',
};

/** "No piloto desde 26/12" para a etiqueta do perfil. */
export function textoDoPilotoDesde(desde: string | null): string {
  return desde ? `No piloto desde ${dataCurtaDoBonus(desde)}` : 'No piloto';
}

export const TEXTO_DO_GRUPO_DE_TESTE = 'Você está num grupo pequeno que testa o bônus. As regras podem mudar durante o teste.';

/** Quantos clientes a lista mostra antes de "ver todos". */
export const CLIENTES_VISIVEIS_NO_PILOTO = 5;
