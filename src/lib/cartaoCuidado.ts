// Cartão de cuidado: o servidor (função cartao_cuidado) calcula os carimbos, a sequência e o nível.
// Aqui ficam só os textos e as regras de apresentação. Para mudar os benefícios ou os nomes dos níveis, é neste arquivo.

export type TipoDeCarimbo = 'sessao' | 'checkin' | 'treino' | 'myid';
export type ChaveDoNivel = 'bronze' | 'prata' | 'ouro' | 'platina' | 'diamante';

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
}

export const NOME_DO_NIVEL: Record<ChaveDoNivel, string> = {
  bronze: 'Bronze',
  prata: 'Prata',
  ouro: 'Ouro',
  platina: 'Platina',
  diamante: 'Diamante',
};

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
  const falta = cartao.proximo_nivel && cartao.meses_para_proximo
    ? ` ${cartao.meses_para_proximo === 1 ? 'Falta' : 'Faltam'} ${mais(cartao.meses_para_proximo, 'mês', 'meses')} para chegar ao ${NOME_DO_NIVEL[cartao.proximo_nivel]}.`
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
  chave: ChaveDoNivel;
  nome: string;
  meses: number;
  estado: 'feito' | 'atual' | 'a-conquistar';
}

export function etapasDoCaminho(cartao: CartaoDeCuidado): EtapaDoCaminho[] {
  const atual = cartao.nivel ? cartao.niveis.findIndex(n => n.chave === cartao.nivel) : -1;
  return cartao.niveis.map((n, i) => ({
    chave: n.chave,
    nome: NOME_DO_NIVEL[n.chave],
    meses: n.meses,
    estado: i < atual ? 'feito' : i === atual ? 'atual' : 'a-conquistar',
  }));
}

/** Largura (em % da faixa inteira) da linha dourada: 20% por etapa, e o meio do trecho conforme os meses. */
export function larguraDaLinhaDoCaminho(cartao: CartaoDeCuidado): number {
  const meses = cartao.niveis.map(n => n.meses);
  const seq = cartao.sequencia;
  if (meses.length < 2 || seq < meses[0]) return 0;
  const ultimo = meses.length - 1;
  if (seq >= meses[ultimo]) return ultimo * 20;
  let i = 0;
  while (i < ultimo - 1 && seq >= meses[i + 1]) i += 1;
  const fracao = (seq - meses[i]) / (meses[i + 1] - meses[i]);
  return Math.round((i + fracao) * 20 * 10) / 10;
}

export function textoDoCaminho(cartao: CartaoDeCuidado): string {
  const proximo = cartao.proximo_nivel
    ? cartao.niveis.find(n => n.chave === cartao.proximo_nivel)
    : undefined;
  const chegada = proximo
    ? proximo.meses === 1
      ? `O ${NOME_DO_NIVEL[proximo.chave]} chega com o seu primeiro mês completo.`
      : `O ${NOME_DO_NIVEL[proximo.chave]} chega aos ${proximo.meses}.`
    : '';
  if (!cartao.nivel) {
    return `Você ainda está começando. ${chegada}`.trim();
  }
  const sequencia = `com ${cartao.sequencia} ${cartao.sequencia === 1 ? 'mês seguido' : 'meses seguidos'}`;
  if (!proximo) {
    return `Você chegou ao ${NOME_DO_NIVEL[cartao.nivel]}, o nível mais alto, ${sequencia}.`;
  }
  return `Você está no ${NOME_DO_NIVEL[cartao.nivel]}, ${sequencia}. ${chegada}`;
}

export interface SituacaoDoBeneficio extends BeneficioDoCartao {
  liberado: boolean;
  nomeDoNivel: string;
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
      nomeDoNivel: NOME_DO_NIVEL[b.nivel],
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
