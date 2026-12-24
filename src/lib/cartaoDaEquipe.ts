// Cartão de cuidado visto pela equipe (perfil do cliente e página "Cartões dos clientes").
// Quem calcula carimbos, nível, situação do mês e pacote é o servidor (funções cartao_cuidado_da_equipe e cartoes_dos_clientes);
// aqui só se conta, filtra e escreve os textos. Os números do "pode perder a sequência" moram em _cartao_situacao, no banco.
import {
  BENEFICIOS, NOME_DO_CARIMBO, NOME_DO_NIVEL, soOMes,
  type CartaoDeCuidado, type ChaveDoNivel, type TipoDeCarimbo,
} from '@/lib/cartaoCuidado';
import { nomeCompleto, semAcento } from '@/lib/clientesSumidos';

export type SituacaoDoMes = 'completo' | 'andamento' | 'risco' | 'pausa' | 'comecando';
export type SituacaoDoPacote = 'em_dia' | 'acabando' | 'vencido' | 'convenio' | 'sem_pacote';
export type TomDoTexto = 'bom' | 'atencao' | 'perigo' | 'info' | 'neutro';
export type FiltroDosCartoes = 'todos' | 'risco' | 'pausa' | 'beneficio' | 'pacote' | 'sem_cobranca';
export type EscopoDosCartoes = 'meus' | 'clinica';

export interface PacoteDoItem {
  situacao: SituacaoDoPacote;
  restantes: number | null;
  total: number | null;
  valido_ate: string | null;
  sem_cobranca: number;
}

export interface ItemDoCartao {
  paciente_id: string;
  nome: string;
  sobrenome: string | null;
  profissional_id: string | null;
  profissional_nome: string | null;
  sequencia: number;
  pontos: number;
  nivel: ChaveDoNivel | null;
  total: number;
  meta: number;
  faltam: number;
  mes_completo: boolean;
  pausado: boolean;
  pausado_desde: string | null;
  situacao: SituacaoDoMes;
  ultimo_carimbo: { data: string; tipo: TipoDeCarimbo } | null;
  pacote: PacoteDoItem;
  beneficios_pendentes: string[];
}

export interface ListaDeCartoes {
  escopo: EscopoDosCartoes;
  clinica_toda: boolean;
  mes: string;
  meta: number;
  dias_restantes: number;
  total_clientes: number;
  truncado: boolean;
  niveis: { chave: ChaveDoNivel; meses: number }[];
  itens: ItemDoCartao[];
}

export interface MesDoCartao {
  mes: string;
  total: number;
  completo: boolean;
  pausado: boolean;
}

export interface BeneficioDaEquipe {
  chave: string;
  nivel: ChaveDoNivel;
  meses: number;
  liberado: boolean;
  liberado_em: string | null;
  entregue: boolean;
  entregue_em: string | null;
  entregue_por: string | null;
  ultima_entrega: string | null;
}

export interface PacoteDoPerfil extends PacoteDoItem {
  paciente_id: string;
  restantes: number | null;
  pacote_nome: string | null;
  profissional_nome: string | null;
}

export interface CartaoDaEquipe extends CartaoDeCuidado {
  meses: MesDoCartao[];
  alcancados: Partial<Record<ChaveDoNivel, string>>;
  pausado_desde: string | null;
  situacao: SituacaoDoMes;
  faltam: number;
  pontos: number;
  paciente: {
    id: string;
    nome: string;
    sobrenome: string | null;
    profissional_id: string | null;
    profissional_nome: string | null;
    cliente_desde: string;
  };
  beneficios: BeneficioDaEquipe[];
  pacote: PacoteDoPerfil;
}

export const POR_PAGINA_DOS_CARTOES = 20;
export const BENEFICIOS_VISIVEIS = 6;

export const FILTROS_DOS_CARTOES: [FiltroDosCartoes, string][] = [
  ['todos', 'Todos'],
  ['risco', 'Podem perder a sequência'],
  ['pausa', 'Cartão em pausa'],
  ['beneficio', 'Benefício para entregar'],
  ['pacote', 'Pacote acabando'],
  ['sem_cobranca', 'Sessão sem cobrança'],
];

export const ORDEM_DOS_NIVEIS: ('sem_nivel' | ChaveDoNivel)[] = ['sem_nivel', 'bronze', 'prata', 'ouro', 'platina', 'diamante'];

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function partes(iso: string): { ano: number; mes: number; dia: number } {
  const [ano, mes, dia] = iso.slice(0, 10).split('-').map(Number);
  return { ano, mes, dia };
}

function mais(n: number, singular: string, plural: string): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

function dataCurta(iso: string): string {
  const { mes, dia } = partes(iso);
  return `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}`;
}

function dataComAno(iso: string): string {
  const { ano } = partes(iso);
  return `${dataCurta(iso)}/${ano}`;
}

/** "2026-12-01" mais 1 mês vira "2027-01-01". */
function somarMeses(isoMes: string, n: number): string {
  const { ano, mes } = partes(isoMes);
  const indice = ano * 12 + (mes - 1) + n;
  const novoAno = Math.floor(indice / 12);
  const novoMes = (indice % 12) + 1;
  return `${novoAno}-${String(novoMes).padStart(2, '0')}-01`;
}

function listaComE(nomes: string[]): string {
  if (nomes.length <= 1) return nomes.join('');
  return `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;
}

export function nomeDoItem(item: Pick<ItemDoCartao, 'nome' | 'sobrenome'>): string {
  return nomeCompleto(item);
}

export function chaveDoNivel(item: Pick<ItemDoCartao, 'nivel'>): 'sem_nivel' | ChaveDoNivel {
  return item.nivel ?? 'sem_nivel';
}

export function nomeDoNivelDoItem(item: Pick<ItemDoCartao, 'nivel'>): string {
  return item.nivel ? NOME_DO_NIVEL[item.nivel] : 'Sem nível';
}

export function textoDaSequenciaDoItem(item: Pick<ItemDoCartao, 'sequencia'>): string {
  if (item.sequencia <= 0) return 'sem sequência';
  return mais(item.sequencia, 'mês seguido', 'meses seguidos');
}

export function contarPorNivel(itens: ItemDoCartao[]): Record<'sem_nivel' | ChaveDoNivel, number> {
  const contagem: Record<'sem_nivel' | ChaveDoNivel, number> = {
    sem_nivel: 0, bronze: 0, prata: 0, ouro: 0, platina: 0, diamante: 0,
  };
  for (const item of itens) contagem[chaveDoNivel(item)] += 1;
  return contagem;
}

export function batePeloFiltro(item: ItemDoCartao, filtro: FiltroDosCartoes): boolean {
  switch (filtro) {
    case 'todos': return true;
    case 'risco': return item.situacao === 'risco';
    case 'pausa': return item.situacao === 'pausa';
    case 'beneficio': return item.beneficios_pendentes.length > 0;
    case 'pacote': return item.pacote.situacao === 'acabando' || item.pacote.situacao === 'vencido';
    case 'sem_cobranca': return item.pacote.sem_cobranca > 0;
  }
}

export function contarFiltros(itens: ItemDoCartao[]): Record<FiltroDosCartoes, number> {
  const contagem: Record<FiltroDosCartoes, number> = { todos: 0, risco: 0, pausa: 0, beneficio: 0, pacote: 0, sem_cobranca: 0 };
  for (const [filtro] of FILTROS_DOS_CARTOES) {
    contagem[filtro] = itens.filter(i => batePeloFiltro(i, filtro)).length;
  }
  return contagem;
}

export function profissionaisDaLista(itens: ItemDoCartao[]): { id: string; nome: string }[] {
  const vistos = new Map<string, string>();
  for (const item of itens) {
    if (item.profissional_id && !vistos.has(item.profissional_id)) {
      vistos.set(item.profissional_id, item.profissional_nome ?? 'Profissional sem nome');
    }
  }
  return [...vistos.entries()]
    .map(([id, nome]) => ({ id, nome }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

export function filtrarCartoes(
  itens: ItemDoCartao[],
  { filtro, profissionalId, busca }: { filtro: FiltroDosCartoes; profissionalId: string; busca: string },
): ItemDoCartao[] {
  const termo = semAcento(busca.trim());
  return itens.filter(item => {
    if (!batePeloFiltro(item, filtro)) return false;
    if (profissionalId && item.profissional_id !== profissionalId) return false;
    if (termo && !semAcento(nomeDoItem(item)).includes(termo)) return false;
    return true;
  });
}

export type OrdemDosCartoes = 'pontos' | 'meses' | 'carimbos' | 'nome';
export type VisaoDosCartoes = 'lista' | 'ranking' | 'trocas' | 'convites';

export const ORDENS_DOS_CARTOES: [OrdemDosCartoes, string][] = [
  ['pontos', 'Pontos'],
  ['meses', 'Meses seguidos'],
  ['carimbos', 'Carimbos do mês'],
  ['nome', 'Nome'],
];

/** O ranking só ordena por números: ordem alfabética não é ranking. */
export const ORDENS_DO_RANKING: OrdemDosCartoes[] = ['pontos', 'meses', 'carimbos'];

function porNome(a: ItemDoCartao, b: ItemDoCartao): number {
  return nomeDoItem(a).localeCompare(nomeDoItem(b), 'pt-BR') || a.paciente_id.localeCompare(b.paciente_id);
}

/** Quem tem o maior número vem primeiro; no empate vale o desempate natural de cada ordem e, por fim, o nome. */
export function ordenarCartoes(itens: ItemDoCartao[], ordem: OrdemDosCartoes): ItemDoCartao[] {
  const comparar: Record<OrdemDosCartoes, (a: ItemDoCartao, b: ItemDoCartao) => number> = {
    pontos: (a, b) => b.pontos - a.pontos || b.sequencia - a.sequencia || porNome(a, b),
    meses: (a, b) => b.sequencia - a.sequencia || b.pontos - a.pontos || porNome(a, b),
    carimbos: (a, b) => b.total - a.total || b.pontos - a.pontos || porNome(a, b),
    nome: porNome,
  };
  return [...itens].sort(comparar[ordem]);
}

export interface ResumoDosCartoes {
  clientes: number;
  carimbos: number;
  mediaDeCarimbos: string;
  completos: number;
  porcentagemDosCompletos: number;
  emRisco: number;
  pontos: number;
}

export function resumoDosCartoes(itens: ItemDoCartao[]): ResumoDosCartoes {
  const clientes = itens.length;
  const carimbos = itens.reduce((soma, i) => soma + i.total, 0);
  const completos = itens.filter(i => i.mes_completo).length;
  return {
    clientes,
    carimbos,
    mediaDeCarimbos: (clientes > 0 ? carimbos / clientes : 0).toFixed(1).replace('.', ','),
    completos,
    porcentagemDosCompletos: clientes > 0 ? Math.round((completos / clientes) * 100) : 0,
    emRisco: itens.filter(i => i.situacao === 'risco').length,
    pontos: itens.reduce((soma, i) => soma + i.pontos, 0),
  };
}

export function textoDosPontos(pontos: number): string {
  return `${pontos.toLocaleString('pt-BR')} ${pontos === 1 ? 'ponto' : 'pontos'}`;
}

/** O número que o ranking mostra para cada cliente, conforme a ordem escolhida. */
export function valorDoRanking(item: ItemDoCartao, ordem: OrdemDosCartoes): number {
  if (ordem === 'meses') return item.sequencia;
  if (ordem === 'carimbos') return item.total;
  return item.pontos;
}

export function textoDoValorDoRanking(item: ItemDoCartao, ordem: OrdemDosCartoes): string {
  if (ordem === 'meses') return mais(item.sequencia, 'mês', 'meses');
  if (ordem === 'carimbos') return `${item.total} de ${item.meta}`;
  return `${item.pontos.toLocaleString('pt-BR')} pts`;
}

export function textoSecundarioDoRanking(item: ItemDoCartao, ordem: OrdemDosCartoes): string {
  if (ordem === 'pontos') return textoDaSequenciaDoItem(item);
  return `${item.pontos.toLocaleString('pt-BR')} pts`;
}

/** Largura (0 a 100) da barra: pontos e meses se medem contra o maior da lista, carimbos contra a meta do mês. */
export function larguraDaBarraDoRanking(item: ItemDoCartao, ordem: OrdemDosCartoes, maior: number): number {
  const teto = ordem === 'carimbos' ? item.meta : maior;
  if (teto <= 0) return 0;
  return Math.max(0, Math.min(100, (valorDoRanking(item, ordem) / teto) * 100));
}

export function maiorDoRanking(itens: ItemDoCartao[], ordem: OrdemDosCartoes): number {
  return itens.reduce((maior, i) => Math.max(maior, valorDoRanking(i, ordem)), 0);
}

export function proximoNivelDoItem(
  item: Pick<ItemDoCartao, 'sequencia'>,
  niveis: ListaDeCartoes['niveis'],
): { chave: ChaveDoNivel; faltam: number } | null {
  const proximo = [...niveis].sort((a, b) => a.meses - b.meses).find(n => n.meses > item.sequencia);
  return proximo ? { chave: proximo.chave, faltam: proximo.meses - item.sequencia } : null;
}

export interface DestaqueDoRanking {
  paciente_id: string;
  texto: string;
}

/** Quem tem a sequência mais longa (cartão em pausa não entra: a pausa guarda a sequência, não a mantém). */
export function maisConstantes(itens: ItemDoCartao[], niveis: ListaDeCartoes['niveis'], limite = 3): DestaqueDoRanking[] {
  return itens
    .filter(i => i.sequencia >= 1 && !i.pausado)
    .sort((a, b) => b.sequencia - a.sequencia || b.pontos - a.pontos || porNome(a, b))
    .slice(0, limite)
    .map(item => {
      const proximo = proximoNivelDoItem(item, niveis);
      const desde = `${nomeDoItem(item)} está há ${mais(item.sequencia, 'mês seguido', 'meses seguidos')}`;
      if (proximo) {
        const quanto = proximo.faltam === 1 ? 'falta 1 mês' : `faltam ${proximo.faltam} meses`;
        return { paciente_id: item.paciente_id, texto: `${desde} e ${quanto} para o ${NOME_DO_NIVEL[proximo.chave]}.` };
      }
      return { paciente_id: item.paciente_id, texto: `${desde} e já chegou ao ${item.nivel ? NOME_DO_NIVEL[item.nivel] : 'nível mais alto'}.` };
    });
}

/** Quem está mais perto do próximo nível (menos meses completos faltando). */
export function quaseLa(itens: ItemDoCartao[], niveis: ListaDeCartoes['niveis'], limite = 3): DestaqueDoRanking[] {
  return itens
    .flatMap(item => {
      const proximo = item.sequencia >= 1 && !item.pausado ? proximoNivelDoItem(item, niveis) : null;
      return proximo ? [{ item, proximo }] : [];
    })
    .sort((a, b) =>
      a.proximo.faltam - b.proximo.faltam || b.item.total - a.item.total || b.item.pontos - a.item.pontos || porNome(a.item, b.item))
    .slice(0, limite)
    .map(({ item, proximo }) => ({
      paciente_id: item.paciente_id,
      texto: `${nomeDoItem(item)} chega ao ${NOME_DO_NIVEL[proximo.chave]} com mais ${mais(proximo.faltam, 'mês completo', 'meses completos')}.`,
    }));
}

/** O que o botão do perfil mostra: "Prata · 4 de 6" e quanto falta no mês. */
export function textoDoBotaoDoCartao(
  cartao: Pick<CartaoDaEquipe, 'nivel' | 'total' | 'meta' | 'pausado' | 'mes_completo' | 'faltam'>,
): { valor: string; sub: string } {
  const nivel = cartao.nivel ? NOME_DO_NIVEL[cartao.nivel] : 'Sem nível';
  if (cartao.pausado) return { valor: `${nivel} · em pausa`, sub: 'cartão em pausa' };
  if (cartao.mes_completo) return { valor: `${nivel} · ${cartao.total} de ${cartao.meta}`, sub: 'mês completo' };
  return {
    valor: `${nivel} · ${cartao.total} de ${cartao.meta}`,
    sub: cartao.faltam === 1 ? 'falta 1 neste mês' : `faltam ${cartao.faltam} neste mês`,
  };
}

/** "atualizado às 14:32" ou, enquanto busca de novo, "atualizando…". */
export function textoDaAtualizacao(atualizadoEm: number | undefined, atualizando: boolean): string {
  if (atualizando) return 'atualizando…';
  if (!atualizadoEm) return '';
  const hora = new Date(atualizadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `atualizado às ${hora}`;
}

export function situacaoDoMes(item: ItemDoCartao): { texto: string; tom: TomDoTexto; detalhe: string | null } {
  const faltam = item.faltam === 1 ? 'falta 1' : `faltam ${item.faltam}`;
  switch (item.situacao) {
    case 'completo': return { texto: 'Mês completo', tom: 'bom', detalhe: null };
    case 'andamento': return { texto: 'Em andamento', tom: 'info', detalhe: faltam };
    case 'risco': return { texto: 'Pode perder a sequência', tom: 'atencao', detalhe: faltam };
    case 'comecando': return { texto: 'Começando', tom: 'neutro', detalhe: faltam };
    case 'pausa': return {
      texto: 'Cartão em pausa',
      tom: 'neutro',
      detalhe: item.pausado_desde ? `desde ${dataCurta(item.pausado_desde)}` : null,
    };
  }
}

export function textoDoUltimoCarimbo(item: Pick<ItemDoCartao, 'ultimo_carimbo'>): string {
  if (!item.ultimo_carimbo) return 'nenhum carimbo ainda';
  return `último: ${dataCurta(item.ultimo_carimbo.data)} ${NOME_DO_CARIMBO[item.ultimo_carimbo.tipo]}`;
}

export function textoDasSessoesSemCobranca(n: number): string {
  return n === 1 ? '1 sessão sem cobrança' : `${n} sessões sem cobrança`;
}

export interface TextoDoPacoteNaLinha {
  chip: string | null;
  tom: TomDoTexto;
  barra: { restantes: number; total: number } | null;
  detalhe: string | null;
  semCobranca: string | null;
}

export function textoDoPacoteNaLinha(pacote: PacoteDoItem): TextoDoPacoteNaLinha {
  const semCobranca = pacote.sem_cobranca > 0 ? textoDasSessoesSemCobranca(pacote.sem_cobranca) : null;
  const restantes = pacote.restantes ?? 0;
  const total = pacote.total ?? 0;
  switch (pacote.situacao) {
    case 'em_dia':
      return {
        chip: null, tom: 'neutro', barra: { restantes, total }, semCobranca,
        detalhe: pacote.valido_ate ? `vale até ${dataComAno(pacote.valido_ate)}` : null,
      };
    case 'acabando':
      return {
        chip: `Acabando: ${restantes === 1 ? 'resta 1' : `restam ${restantes}`}`, tom: 'atencao', barra: null, semCobranca,
        detalhe: 'oferecer renovação',
      };
    case 'vencido':
      return {
        chip: 'Pacote vencido', tom: 'perigo', barra: null, semCobranca,
        detalhe: pacote.valido_ate
          ? `venceu em ${dataCurta(pacote.valido_ate)} e ${restantes === 1 ? 'sobrava 1' : `sobravam ${restantes}`}`
          : null,
      };
    case 'convenio':
      return { chip: 'Convênio', tom: 'neutro', barra: null, detalhe: null, semCobranca };
    case 'sem_pacote':
      return { chip: 'Sem pacote', tom: 'neutro', barra: null, detalhe: null, semCobranca };
  }
}

const COMPLEMENTO_DA_ORDEM: Record<OrdemDosCartoes, string> = {
  pontos: ', dos que têm mais pontos para os que têm menos',
  meses: ', dos que têm mais meses seguidos para os que têm menos',
  carimbos: ', dos que têm mais carimbos neste mês para os que têm menos',
  nome: ', em ordem alfabética',
};

export function textoDoRodapeDosCartoes(mostrando: number, total: number, ordem: OrdemDosCartoes = 'pontos'): string {
  return `Mostrando ${mostrando} de ${total} ${total === 1 ? 'cliente' : 'clientes'}${COMPLEMENTO_DA_ORDEM[ordem]}`;
}

export function tituloDoBeneficio(chave: string, mesIso: string): string {
  const base = BENEFICIOS.find(b => b.chave === chave)?.titulo ?? chave;
  if (chave === 'relatorio') return `${base.replace(/ do mês$/, '')} de ${soOMes(mesIso).toLowerCase()}`;
  return base;
}

export interface BeneficioParaEntregar {
  paciente_id: string;
  nome: string;
  sobrenome: string | null;
  chave: string;
  titulo: string;
  nivel: ChaveDoNivel;
  nomeDoNivel: string;
}

/** Quem alcançou o nível do benefício e ainda não recebeu neste mês (uma linha por cliente e benefício). */
export function beneficiosParaEntregar(itens: ItemDoCartao[], mesIso: string): BeneficioParaEntregar[] {
  const lista: BeneficioParaEntregar[] = [];
  for (const item of itens) {
    for (const chave of item.beneficios_pendentes) {
      const beneficio = BENEFICIOS.find(b => b.chave === chave);
      if (!beneficio) continue;
      lista.push({
        paciente_id: item.paciente_id,
        nome: item.nome,
        sobrenome: item.sobrenome,
        chave,
        titulo: tituloDoBeneficio(chave, mesIso),
        nivel: beneficio.nivel,
        nomeDoNivel: NOME_DO_NIVEL[beneficio.nivel],
      });
    }
  }
  return lista;
}

export interface MesNaBarra {
  mes: string;
  rotulo: string;
  estado: 'completo' | 'atual' | 'pausa' | 'incompleto';
  texto: string | null;
}

/** Os 12 meses do mais antigo ao mais novo. O mês atual, se ainda incompleto, mostra "4/6". */
export function barraDosMeses(meses: MesDoCartao[], meta: number): MesNaBarra[] {
  const ordenados = [...meses].sort((a, b) => a.mes.localeCompare(b.mes));
  const ultimo = ordenados.length - 1;
  return ordenados.map((m, i) => {
    const rotulo = MESES_CURTOS[partes(m.mes).mes - 1];
    if (m.completo) return { mes: m.mes, rotulo, estado: 'completo', texto: null };
    if (i === ultimo) return { mes: m.mes, rotulo, estado: 'atual', texto: `${m.total}/${meta}` };
    if (m.pausado) return { mes: m.mes, rotulo, estado: 'pausa', texto: null };
    return { mes: m.mes, rotulo, estado: 'incompleto', texto: null };
  });
}

/** "restam 8 dias", "resta 1 dia" ou "último dia", para a etiqueta do mês no perfil. */
export function textoDosDiasQueRestam(dias: number): string {
  if (dias <= 0) return 'último dia';
  if (dias === 1) return 'resta 1 dia';
  return `restam ${dias} dias`;
}

export function textoDoResumoDoMes(cartao: Pick<CartaoDaEquipe, 'pausado' | 'mes_completo' | 'faltam' | 'dias_restantes'>): string {
  if (cartao.pausado) return 'Cartão em pausa';
  if (cartao.mes_completo) return 'Mês completo';
  const faltam = cartao.faltam === 1 ? 'Falta 1' : `Faltam ${cartao.faltam}`;
  return `${faltam} · ${textoDosDiasQueRestam(cartao.dias_restantes)}`;
}

export function textoDoProximoNivel(cartao: Pick<CartaoDaEquipe, 'pausado' | 'proximo_nivel' | 'nivel' | 'meses_para_proximo' | 'mes' | 'mes_completo' | 'sequencia'>): string {
  if (cartao.pausado) return 'Cartão em pausa: o mês não entra na conta e a sequência fica guardada.';
  if (!cartao.proximo_nivel) {
    return cartao.nivel ? `Chegou ao ${NOME_DO_NIVEL[cartao.nivel]}, o nível mais alto.` : '';
  }
  const faltam = cartao.meses_para_proximo ?? 1;
  const primeiro = cartao.mes_completo ? 1 : 0;
  const nomes = Array.from({ length: faltam }, (_, i) => soOMes(somarMeses(cartao.mes, primeiro + i)).toLowerCase());
  const alvo = NOME_DO_NIVEL[cartao.proximo_nivel];
  if (cartao.sequencia <= 0) return `Chega ao ${alvo} com o primeiro mês completo: ${listaComE(nomes)}.`;
  return `Chega ao ${alvo} com mais ${mais(faltam, 'mês completo', 'meses completos')}: ${listaComE(nomes)}.`;
}

export interface TextoDoBeneficio {
  selo: string;
  tom: TomDoTexto;
  texto: string;
  botao: string | null;
}

export function textoDoBeneficio(b: BeneficioDaEquipe, mesAtual: string): TextoDoBeneficio {
  const mes = soOMes(mesAtual).toLowerCase();
  if (!b.liberado) {
    return { selo: 'Ainda não', tom: 'neutro', texto: `Libera com ${b.meses} meses seguidos.`, botao: null };
  }
  if (b.entregue) {
    const quando = b.entregue_em ? ` em ${dataCurta(b.entregue_em)}` : '';
    const quem = b.entregue_por ? ` por ${b.entregue_por}` : '';
    return { selo: 'Entregue', tom: 'bom', texto: `Entregue${quando}${quem}. Vale para ${mes}.`, botao: 'Desfazer' };
  }
  const desde = b.liberado_em ? `Liberado em ${soOMes(b.liberado_em).toLowerCase()}. ` : '';
  return {
    selo: 'Liberado',
    tom: 'bom',
    texto: `${desde}${soOMes(mesAtual)} ainda não foi entregue.`,
    botao: `Marcar ${mes} como entregue`,
  };
}

export interface TextoDoPacoteNoPerfil {
  selo: string;
  tom: TomDoTexto;
  numero: { restantes: number; total: number } | null;
  descricao: string;
  semCobranca: string | null;
}

export function textoDoPacoteNoPerfil(p: PacoteDoPerfil): TextoDoPacoteNoPerfil {
  const semCobranca = p.sem_cobranca > 0
    ? `${textoDasSessoesSemCobranca(p.sem_cobranca)}. Registre a cobrança em "Pacotes e cobranças", na tela Hoje.`
    : null;
  if (p.situacao === 'convenio') {
    return { selo: 'Convênio', tom: 'neutro', numero: null, descricao: 'Atendimento por convênio: não há pacote de sessões.', semCobranca };
  }
  if (p.situacao === 'sem_pacote') {
    return { selo: 'Sem pacote', tom: 'neutro', numero: null, descricao: 'Este cliente não tem pacote de sessões ativo.', semCobranca };
  }
  const nome = p.pacote_nome ?? 'Pacote de sessões';
  const quemVendeu = p.profissional_nome ? `, vendido por ${p.profissional_nome}` : '';
  const validade = p.valido_ate ? ` Válido até ${dataComAno(p.valido_ate)}.` : '';
  const selo = p.situacao === 'vencido' ? 'Pacote vencido' : p.situacao === 'acabando' ? 'Pacote acabando' : 'Pacote ativo';
  const tom: TomDoTexto = p.situacao === 'vencido' ? 'perigo' : p.situacao === 'acabando' ? 'atencao' : 'bom';
  return {
    selo,
    tom,
    numero: { restantes: p.restantes ?? 0, total: p.total ?? 0 },
    descricao: `${nome}${quemVendeu}.${validade} Está ligado ao profissional que vendeu.`,
    semCobranca,
  };
}

export function descricaoDoCarimbo(tipo: TipoDeCarimbo): string {
  const textos: Record<TipoDeCarimbo, string> = {
    sessao: 'Concluída na agenda',
    checkin: 'Respondido no app do cliente',
    treino: 'Marcado como feito no app',
    myid: 'Concluído no app do cliente',
  };
  return textos[tipo];
}

export function tituloDoCarimbo(tipo: TipoDeCarimbo): string {
  const textos: Record<TipoDeCarimbo, string> = {
    sessao: 'Sessão',
    checkin: 'Check-in da semana',
    treino: 'Treino da semana',
    myid: 'MyID refeito',
  };
  return textos[tipo];
}
