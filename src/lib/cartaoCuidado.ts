// Cartão de cuidado: o servidor (função cartao_cuidado) calcula os carimbos, a sequência, os pontos e a classificação.
// Aqui ficam só os textos e as regras de apresentação. Para mudar os benefícios ou os nomes, é neste arquivo.
// Duas escadas, de propósito: a CLASSIFICAÇÃO (Início a Diamante) vem dos PONTOS acumulados e todo cliente tem uma;
// a SEQUÊNCIA (meses completos seguidos) é o que libera os benefícios. O "nivel" do servidor é o da sequência.

export type TipoDeCarimbo = 'sessao' | 'checkin' | 'treino' | 'myid';
export type ChaveDoNivel = 'bronze' | 'prata' | 'ouro' | 'platina' | 'diamante';
export type ChaveDaClassificacao = 'inicio' | ChaveDoNivel;

export interface DegrauDaClassificacao {
  chave: ChaveDaClassificacao;
  pontos: number;
}

export interface CarimboDoMes {
  tipo: TipoDeCarimbo;
  data: string;
}

export interface CartaoDeCuidado {
  mes: string;
  meta: number;
  dias_de_pausa: number;
  total: number;
  carimbos: CarimboDoMes[];
  mes_completo: boolean;
  dias_restantes: number;
  sequencia: number;
  nivel: ChaveDoNivel | null;
  proximo_nivel: ChaveDoNivel | null;
  meses_para_proximo: number | null;
  pausado: boolean;
  niveis: { chave: ChaveDoNivel; meses: number }[];
  pontos: number;
  classificacao: ChaveDaClassificacao;
  proxima_classificacao: ChaveDaClassificacao | null;
  pontos_para_proxima: number | null;
  classificacoes: DegrauDaClassificacao[];
}

export const NOME_DO_NIVEL: Record<ChaveDoNivel, string> = {
  bronze: 'Bronze',
  prata: 'Prata',
  ouro: 'Ouro',
  platina: 'Platina',
  diamante: 'Diamante',
};

/** Meses seguidos de cada marca da sequência. Os mesmos números de _cartao_niveis() no banco (há teste que compara). */
export const MESES_DO_NIVEL: Record<ChaveDoNivel, number> = {
  bronze: 1, prata: 3, ouro: 6, platina: 9, diamante: 12,
};

export function textoDosMesesSeguidos(meses: number): string {
  return `${meses} ${meses === 1 ? 'mês seguido' : 'meses seguidos'}`;
}

export const NOME_DA_CLASSIFICACAO: Record<ChaveDaClassificacao, string> = {
  inicio: 'Início',
  ...NOME_DO_NIVEL,
};

const CLASSIFICACOES_FEMININAS: ChaveDaClassificacao[] = ['prata', 'platina'];

/** O nome com a preposição certa: "para a Prata", "ao Ouro", "na Platina", "no Início". */
export function comArtigo(chave: ChaveDaClassificacao, preposicao: 'para' | 'a' | 'em' | 'de'): string {
  const nome = NOME_DA_CLASSIFICACAO[chave];
  const feminino = CLASSIFICACOES_FEMININAS.includes(chave);
  const juntas = { para: ['para o', 'para a'], a: ['ao', 'à'], em: ['no', 'na'], de: ['do', 'da'] } as const;
  return `${juntas[preposicao][feminino ? 1 : 0]} ${nome}`;
}

export const NOME_DO_CARIMBO: Record<TipoDeCarimbo, string> = {
  sessao: 'Sessão',
  checkin: 'Check-in',
  treino: 'Treino',
  myid: 'MyID',
};

export const FORMAS_DE_GANHAR: { tipo: TipoDeCarimbo; titulo: string; como: string }[] = [
  { tipo: 'sessao', titulo: 'Sessão concluída', como: '1 por sessão' },
  { tipo: 'checkin', titulo: 'Check-in da semana', como: '1 por check-in' },
  { tipo: 'treino', titulo: 'Treino feito', como: '1 por semana de treino' },
  { tipo: 'myid', titulo: 'MyID refeito', como: '1 ao refazer o MyID' },
];

export interface BeneficioDoCartao {
  chave: string;
  titulo: string;
  nivel: ChaveDoNivel;
}

// Promessas feitas ao cliente. O cartão só mostra quando ficam liberadas: a entrega é combinada com a equipe.
export const BENEFICIOS: BeneficioDoCartao[] = [
  { chave: 'relatorio', titulo: 'Relatório de evolução do mês', nivel: 'prata' },
  { chave: 'prioridade', titulo: 'Prioridade para escolher horário', nivel: 'ouro' },
  { chave: 'reavaliacao', titulo: 'Reavaliação completa incluída', nivel: 'platina' },
];

const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

function partesDaData(iso: string): { ano: number; mes: number; dia: number } {
  const [ano, mes, dia] = iso.slice(0, 10).split('-').map(Number);
  return { ano, mes, dia };
}

function mais(n: number, singular: string, plural: string): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

/** "2026-12-01" vira "Dezembro". */
export function soOMes(isoMes: string): string {
  return MESES[partesDaData(isoMes).mes - 1];
}

/** "2026-12-01" vira "Dezembro de 2026". */
export function nomeDoMes(isoMes: string): string {
  return `${soOMes(isoMes)} de ${partesDaData(isoMes).ano}`;
}

/** "2026-12-03" vira "03/12", sem passar por fuso horário. */
export function dataCurta(iso: string): string {
  const { mes, dia } = partesDaData(iso);
  return `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}`;
}

/** Último dia do mês do cartão, como "31/12". */
export function ultimoDiaDoMes(isoMes: string): string {
  const { ano, mes } = partesDaData(isoMes);
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${ultimo}/${String(mes).padStart(2, '0')}`;
}

export function textoDosDiasRestantes(dias: number): string {
  if (dias <= 0) return 'Último dia';
  if (dias === 1) return 'Falta 1 dia';
  return `Faltam ${dias} dias`;
}

export function textoDaSequencia(sequencia: number): string {
  if (sequencia <= 0) return 'Comece a sua sequência';
  return `${sequencia} ${sequencia === 1 ? 'mês seguido' : 'meses seguidos'}`;
}

/** Os 6 lugares do cartão, em ordem: carimbo ganho ou null para o que ainda falta. */
export function lugaresDoCartao(cartao: CartaoDeCuidado): (CarimboDoMes | null)[] {
  return Array.from({ length: cartao.meta }, (_, i) => cartao.carimbos[i] ?? null);
}

export function porcentagemDoMes(cartao: CartaoDeCuidado): number {
  if (cartao.meta <= 0) return 0;
  return Math.min(100, Math.round((cartao.total / cartao.meta) * 1000) / 10);
}

export function textoDoProgresso(cartao: CartaoDeCuidado): string {
  const fim = ultimoDiaDoMes(cartao.mes);
  const proximo = situacaoDosBeneficios(cartao).find(b => !b.liberado);
  const falta = proximo
    ? ` ${proximo.faltam === 1 ? 'Falta' : 'Faltam'} ${textoDosMesesSeguidos(proximo.faltam)} para liberar: ${proximo.titulo}.`
    : '';
  if (cartao.pausado) {
    return 'O cartão está pausado. Este mês não entra na conta e a sua sequência fica guardada.';
  }
  if (cartao.mes_completo) {
    return `Cartão completo. Este mês já conta na sua sequência.${falta}`;
  }
  const verbo = cartao.sequencia > 0 ? 'manter' : 'começar';
  return `Complete os ${cartao.meta} carimbos até ${fim} para ${verbo} a sua sequência.${falta}`;
}

export interface EtapaDoCaminho {
  chave: ChaveDaClassificacao;
  nome: string;
  pontos: number;
  estado: 'feito' | 'atual' | 'a-conquistar';
}

export function etapasDoCaminho(cartao: Pick<CartaoDeCuidado, 'classificacao' | 'classificacoes'>): EtapaDoCaminho[] {
  const atual = cartao.classificacoes.findIndex(d => d.chave === cartao.classificacao);
  return cartao.classificacoes.map((d, i) => ({
    chave: d.chave,
    nome: NOME_DA_CLASSIFICACAO[d.chave],
    pontos: d.pontos,
    estado: i < atual ? 'feito' : i === atual ? 'atual' : 'a-conquistar',
  }));
}

/** Quanto do trecho atual da escada já foi feito, de 0 a 100 (no topo, 100). */
export function porcentagemAteAProxima(cartao: Pick<CartaoDeCuidado, 'pontos' | 'classificacao' | 'classificacoes'>): number {
  const i = cartao.classificacoes.findIndex(d => d.chave === cartao.classificacao);
  const proximo = cartao.classificacoes[i + 1];
  if (i < 0 || !proximo) return 100;
  const de = cartao.classificacoes[i].pontos;
  return Math.max(0, Math.min(100, Math.round(((cartao.pontos - de) / (proximo.pontos - de)) * 1000) / 10));
}

/** Largura (em % da faixa inteira) da linha dourada: o centro do primeiro degrau até o ponto em que a pessoa está. */
export function larguraDaLinhaDoCaminho(cartao: Pick<CartaoDeCuidado, 'pontos' | 'classificacao' | 'classificacoes'>): number {
  const n = cartao.classificacoes.length;
  const i = cartao.classificacoes.findIndex(d => d.chave === cartao.classificacao);
  if (n < 2 || i < 0) return 0;
  const fracao = i === n - 1 ? 0 : porcentagemAteAProxima(cartao) / 100;
  return Math.round((i + fracao) * (100 / n) * 10) / 10;
}

export function textoDosPontos(pontos: number): string {
  return `${pontos} ${pontos === 1 ? 'ponto' : 'pontos'}`;
}

/** "Faltam 3 pontos para o Ouro." ou, no topo, que a pessoa já está na classificação mais alta. */
export function textoDeQuantoFalta(cartao: Pick<CartaoDeCuidado, 'classificacao' | 'proxima_classificacao' | 'pontos_para_proxima'>): string {
  if (!cartao.proxima_classificacao || cartao.pontos_para_proxima == null) {
    return `Você chegou ${comArtigo(cartao.classificacao, 'a')}, a classificação mais alta.`;
  }
  const faltam = cartao.pontos_para_proxima;
  return `${faltam === 1 ? 'Falta' : 'Faltam'} ${textoDosPontos(faltam)} ${comArtigo(cartao.proxima_classificacao, 'para')}.`;
}

export function textoDoCaminho(cartao: CartaoDeCuidado): string {
  const onde = comArtigo(cartao.classificacao, 'em');
  if (!cartao.proxima_classificacao) {
    return `Você chegou ${comArtigo(cartao.classificacao, 'a')}, a classificação mais alta, com ${textoDosPontos(cartao.pontos)}. Os pontos já ganhos ficam com você.`;
  }
  if (cartao.pontos <= 0) {
    return `Você está ${onde}. Cada carimbo vale 1 ponto e o primeiro leva você ${comArtigo(cartao.proxima_classificacao, 'a')}.`;
  }
  return `Você está ${onde}, com ${textoDosPontos(cartao.pontos)}. ${textoDeQuantoFalta(cartao)} Os pontos já ganhos ficam com você.`;
}

export interface SituacaoDoBeneficio extends BeneficioDoCartao {
  liberado: boolean;
  meses: number;
  faltam: number;
}

export function situacaoDosBeneficios(cartao: CartaoDeCuidado): SituacaoDoBeneficio[] {
  return BENEFICIOS.map(b => {
    const exigido = cartao.niveis.find(n => n.chave === b.nivel);
    const meses = exigido?.meses ?? 0;
    const liberado = cartao.sequencia >= meses;
    return {
      ...b,
      liberado,
      meses,
      faltam: liberado ? 0 : meses - cartao.sequencia,
    };
  });
}

export function textoDoPrazoDoBeneficio(faltam: number): string {
  return `Em ${mais(faltam, 'mês', 'meses')}`;
}

export function resumoParaAtalho(cartao: CartaoDeCuidado): string {
  if (cartao.pausado) return 'Cartão pausado. A sua sequência está guardada.';
  const mes = soOMes(cartao.mes).toLowerCase();
  if (cartao.mes_completo) return `Cartão de ${mes} completo`;
  return `${cartao.total} de ${cartao.meta} carimbos em ${mes}`;
}
