import { MODULOS_KEYS } from '@/lib/modulosPlano';

export const DIAS_PARA_RENOVAR = 5;
export const DIAS_DE_CARENCIA = 3;
export const MESES_COBRADOS_NO_ANUAL = 10;
export const ORIGEM_PIX = 'pix_manual';
export const TAMANHO_MAXIMO_COMPROVANTE = 5 * 1024 * 1024;
export const TIPOS_DE_COMPROVANTE = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

/** Os termos de contratação são texto jurídico: só entram com a aprovação do dono do produto e do jurídico. */
export const TEXTO_DOS_TERMOS = '[texto a definir com o jurídico]';

const DIA_EM_MS = 86_400_000;
const FUSO = 'America/Sao_Paulo';

export type Periodo = 'mensal' | 'anual';

export interface PlanoDaAssinatura {
  id: string;
  nome: string;
  modulos: string[];
  preco_mensal: number;
  limite_ia_mensal: number;
  descricao?: string | null;
  destaque?: boolean;
  ordem?: number;
  profissionais_inclusos: number | null;
  preco_profissional_extra?: number | null;
}

export interface AssinaturaDoUsuario {
  id: string;
  plano_id: string;
  status: string;
  origem: string | null;
  data_inicio: string | null;
  data_fim: string | null;
  plano: PlanoDaAssinatura | null;
}

export type SituacaoDoPlano =
  | { tipo: 'teste'; plano: PlanoDaAssinatura; fim: Date; diasRestantes: number }
  | { tipo: 'base_gratis'; acabouEm: Date | null; eraTeste: boolean }
  | { tipo: 'ativo'; plano: PlanoDaAssinatura; ate: Date; diasRestantes: number; vencendo: boolean; renovacaoLiberada: boolean; comCarencia: boolean; carenciaAte: Date }
  | { tipo: 'carencia'; plano: PlanoDaAssinatura; venceuEm: Date; carenciaAte: Date; diasDeCarencia: number }
  | { tipo: 'sem_fim'; plano: PlanoDaAssinatura };

/** Mesma regra da função assinatura_vigente do banco: a carência só vale para plano pago por Pix. */
export function assinaturaVigente(a: Pick<AssinaturaDoUsuario, 'status' | 'origem' | 'data_fim'>, agora: Date): boolean {
  if (a.status !== 'ativa' && a.status !== 'trial') return false;
  if (!a.data_fim) return true;
  const fim = new Date(a.data_fim).getTime();
  const carencia = a.status === 'ativa' && a.origem === ORIGEM_PIX ? DIAS_DE_CARENCIA * DIA_EM_MS : 0;
  return fim + carencia > agora.getTime();
}

export function diasAte(fim: Date, agora: Date): number {
  return Math.max(0, Math.ceil((fim.getTime() - agora.getTime()) / DIA_EM_MS));
}

/** O banco só deixa ler planos ativos: quem está num plano antigo e desativado continua com o plano, mas sem o nome dele. */
export const PLANO_DESCONHECIDO: PlanoDaAssinatura = {
  id: '',
  nome: 'Seu plano',
  modulos: [],
  preco_mensal: 0,
  limite_ia_mensal: 0,
  profissionais_inclusos: null,
};

/** Escolhe a assinatura que vale agora (a paga antes do teste, a mais cara antes da mais barata) e diz em que pé ela está. */
export function resolverSituacao(assinaturas: AssinaturaDoUsuario[], agora: Date = new Date()): SituacaoDoPlano {
  const vigentes = assinaturas
    .filter((a) => assinaturaVigente(a, agora))
    .sort((x, y) => {
      const px = x.status === 'ativa' ? 0 : 1;
      const py = y.status === 'ativa' ? 0 : 1;
      if (px !== py) return px - py;
      return (y.plano?.preco_mensal ?? 0) - (x.plano?.preco_mensal ?? 0);
    });
  const atual = vigentes[0];

  if (!atual) {
    const comFim = assinaturas.filter((a) => a.data_fim);
    if (comFim.length === 0) return { tipo: 'base_gratis', acabouEm: null, eraTeste: false };
    const ultima = comFim.reduce((a, b) => (new Date(b.data_fim as string) > new Date(a.data_fim as string) ? b : a));
    return { tipo: 'base_gratis', acabouEm: new Date(ultima.data_fim as string), eraTeste: ultima.status === 'trial' };
  }

  const plano = atual.plano ?? PLANO_DESCONHECIDO;
  if (!atual.data_fim) return { tipo: 'sem_fim', plano };

  const fim = new Date(atual.data_fim);
  if (atual.status === 'trial') return { tipo: 'teste', plano, fim, diasRestantes: diasAte(fim, agora) };

  if (fim.getTime() <= agora.getTime()) {
    const carenciaAte = new Date(fim.getTime() + DIAS_DE_CARENCIA * DIA_EM_MS);
    return { tipo: 'carencia', plano, venceuEm: fim, carenciaAte, diasDeCarencia: DIAS_DE_CARENCIA };
  }

  const diasRestantes = diasAte(fim, agora);
  const vencendo = diasRestantes <= DIAS_PARA_RENOVAR;
  const comCarencia = atual.origem === ORIGEM_PIX;
  return {
    tipo: 'ativo',
    plano,
    ate: fim,
    diasRestantes,
    vencendo,
    renovacaoLiberada: vencendo,
    comCarencia,
    carenciaAte: new Date(fim.getTime() + DIAS_DE_CARENCIA * DIA_EM_MS),
  };
}

/** Anual cobra 10 meses (2 meses grátis). */
export function valorDoPeriodo(precoMensal: number, periodo: Periodo): number {
  const meses = periodo === 'anual' ? MESES_COBRADOS_NO_ANUAL : 1;
  return Math.round(precoMensal * meses * 100) / 100;
}

/** Sempre com centavos (R$ 347,00): é o valor que a pessoa vai digitar ou conferir no banco. */
export function reaisCompleto(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function rotuloDoPeriodo(periodo: Periodo): string {
  return periodo === 'anual' ? 'Anual (12 meses)' : 'Mensal';
}

export function ehPlanoDeClinica(plano: Pick<PlanoDaAssinatura, 'modulos' | 'profissionais_inclusos'>): boolean {
  return plano.profissionais_inclusos !== null || plano.modulos.includes('multi_profissional');
}

const formatarNoFuso = (d: Date, opcoes: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, ...opcoes }).format(d);

export function dataCurta(d: Date): string {
  return formatarNoFuso(d, { day: '2-digit', month: '2-digit' });
}

export function dataCompleta(d: Date): string {
  return formatarNoFuso(d, { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function horaCurta(d: Date): string {
  return formatarNoFuso(d, { hour: '2-digit', minute: '2-digit' });
}

/** "hoje às 14:32", "ontem às 09:10" ou "12/12 às 09:10". */
export function quandoAvisou(avisadoEm: Date, agora: Date = new Date()): string {
  const diaDe = (d: Date) => formatarNoFuso(d, { day: '2-digit', month: '2-digit', year: 'numeric' });
  const hora = horaCurta(avisadoEm);
  if (diaDe(avisadoEm) === diaDe(agora)) return `hoje às ${hora}`;
  if (diaDe(avisadoEm) === diaDe(new Date(agora.getTime() - DIA_EM_MS))) return `ontem às ${hora}`;
  return `${dataCurta(avisadoEm)} às ${hora}`;
}

const ROTULO_CURTO: Record<string, string> = {
  agenda: 'agenda',
  pacientes: 'pacientes',
  myid: 'MyID',
  portal_paciente: 'portal do paciente',
  eventos: 'eventos',
  prontuario: 'prontuário',
  crm: 'CRM',
  funil_vendas: 'funil de vendas',
  pacotes_sessoes: 'pacotes de sessões',
  financeiro_avancado: 'financeiro avançado',
  relatorios: 'relatórios',
  multi_profissional: 'vários profissionais na mesma clínica',
  painel_dono: 'painel do dono',
  comissoes: 'comissões',
  aplicacoes: 'aplicações clínicas',
};

function juntarEmFrase(itens: string[]): string {
  if (itens.length <= 1) return itens.join('');
  return `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`;
}

const primeiraMaiuscula = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** "Agenda, pacientes e MyID" para o primeiro plano; "Tudo do Essencial, mais CRM e relatórios" para os seguintes. */
export function descreverModulos(plano: Pick<PlanoDaAssinatura, 'modulos'>, anterior: Pick<PlanoDaAssinatura, 'nome' | 'modulos'> | null): string {
  const ordenar = (lista: string[]) => MODULOS_KEYS.filter((k) => lista.includes(k)).concat(lista.filter((k) => !MODULOS_KEYS.includes(k)));
  const rotulo = (k: string) => ROTULO_CURTO[k] ?? k;
  if (!anterior) return primeiraMaiuscula(juntarEmFrase(ordenar(plano.modulos).map(rotulo)));
  const novos = ordenar(plano.modulos.filter((k) => !anterior.modulos.includes(k))).map(rotulo);
  if (novos.length === 0) return `Tudo do ${anterior.nome}`;
  return `Tudo do ${anterior.nome}, mais ${juntarEmFrase(novos)}`;
}

export const LIBERADO_NA_BASE_GRATIS = ['Agenda e pacientes', 'Avaliação MyID', 'Prontuário eletrônico'];
export const FECHADO_NA_BASE_GRATIS = ['Portal do paciente', 'Aplicações clínicas', 'CRM, funil e financeiro avançado'];

export interface ComprovanteEscolhido {
  type: string;
  size: number;
}

/** Devolve o motivo em português simples quando o arquivo não serve; null quando serve. */
export function problemaDoComprovante(arquivo: ComprovanteEscolhido): string | null {
  if (!TIPOS_DE_COMPROVANTE.includes(arquivo.type)) return 'Envie uma foto (JPG, PNG ou WebP) ou um PDF.';
  if (arquivo.size > TAMANHO_MAXIMO_COMPROVANTE) return 'O arquivo passa de 5 MB. Envie um menor.';
  if (arquivo.size <= 0) return 'O arquivo está vazio.';
  return null;
}

export function extensaoDoComprovante(tipo: string): string {
  if (tipo === 'image/png') return 'png';
  if (tipo === 'image/webp') return 'webp';
  if (tipo === 'application/pdf') return 'pdf';
  return 'jpg';
}

const MENSAGENS_DE_ERRO: Record<string, string> = {
  nao_autenticado: 'Entre de novo para continuar.',
  termos_nao_aceitos: 'Marque que você leu e aceita os termos para continuar.',
  periodo_invalido: 'Escolha o plano de novo.',
  plano_invalido: 'Esse plano não está mais disponível. Escolha de novo.',
  plano_de_clinica: 'O plano da clínica é combinado com a gente. Toque em “Falar com a gente”.',
  pix_nao_configurado: 'O pagamento por Pix ainda não está disponível. Fale com a gente.',
  comprovante_invalido: 'Não consegui usar o comprovante. Envie de novo ou avise sem ele.',
  ja_ha_pagamento_aguardando: 'Você já tem um pagamento aguardando confirmação.',
  so_o_administrador_do_sistema: 'Só o administrador do sistema faz isso.',
  pedido_invalido: 'Não achei esse pedido. Atualize a lista.',
  pedido_ja_decidido: 'Esse pedido já foi decidido. Atualize a lista.',
  assinatura_sem_data_de_fim: 'Essa pessoa já tem um plano sem data de fim. Não há o que ativar.',
  motivo_invalido: 'Escreva o motivo (até 300 letras).',
  chave_invalida: 'Confira a chave Pix.',
  recebedor_invalido: 'O nome do recebedor precisa ter de 1 a 25 letras.',
  cidade_invalida: 'A cidade precisa ter de 1 a 15 letras.',
};

export function mensagemErroAssinatura(mensagem: string): string {
  const texto = mensagem || '';
  for (const [codigo, explicacao] of Object.entries(MENSAGENS_DE_ERRO)) {
    if (texto.includes(codigo)) return explicacao;
  }
  return 'Não deu certo agora. Tente de novo em instantes.';
}
