import {
  POSICOES_DA_NOTA, ROTULO_POSICAO_DA_NOTA, explicacaoDaLinhaSessao, grau, mudancaDeReferencia, nomeDaMedidaSalva, parearMedidas, sentidoDe, temReferenciaAntiga,
  type MedidaSalva, type MotivoSemDiferenca, type PosicaoDaNota, type Sentido, type UnidadeMedida,
} from './comparar';
import { ERRO_DO_METODO_GRAUS } from './laudoPostural';
import { idealDaMedida } from './leituraDasMedidas';
import { NOME_SEM_REGIAO, agruparPorRegiao } from './regioes';
import type { SessaoAgrupada } from './sessao';
import { faixaDaVariacao, type FaixaDaVariacao } from './variacao';

/*
 * Evolução de UMA medida ao longo das avaliações do cliente: a mesma medida, na mesma posição, em cada avaliação em que foi marcada.
 * Funções puras. Não classifica nada como melhora ou piora: mostra os valores, o lado quando se sabe, a variação sobre a anterior e
 * avisa quando os pontos foram marcados com referências diferentes.
 */

const FUSO = 'America/Sao_Paulo';

export interface OpcaoDeMedida {
  /** `posicao:medida`, único na lista. */
  chave: string;
  /** Id da medida (serve para a ordem da cabeça aos pés). */
  id: string;
  posicao: PosicaoDaNota;
  nome: string;
  rotuloDaPosicao: string;
  /** Em quantas avaliações a medida aparece. */
  avaliacoes: number;
}

export interface GrupoDeOpcoes { regiao: string; opcoes: OpcaoDeMedida[] }

export const chaveDaMedida = (posicao: PosicaoDaNota, medidaId: string) => `${posicao}:${medidaId}`;

/** As medidas que aparecem em duas ou mais avaliações (só essas têm evolução), da cabeça aos pés e agrupadas por região. */
export function opcoesDeEvolucao(sessoes: readonly SessaoAgrupada[]): GrupoDeOpcoes[] {
  const contagem = new Map<string, OpcaoDeMedida>();
  for (const posicao of POSICOES_DA_NOTA) {
    for (const sessao of sessoes) {
      const p = sessao.posicoes[posicao];
      if (!p) continue;
      for (const id of new Set(p.medidas.map((m) => m.id))) {
        const chave = chaveDaMedida(posicao, id);
        const atual = contagem.get(chave);
        if (atual) atual.avaliacoes += 1;
        else contagem.set(chave, { chave, id, posicao, nome: nomeDaMedidaSalva(id), rotuloDaPosicao: ROTULO_POSICAO_DA_NOTA[posicao], avaliacoes: 1 });
      }
    }
  }
  const comEvolucao = [...contagem.values()].filter((o) => o.avaliacoes >= 2);
  return agruparPorRegiao(comEvolucao).map((g) => ({ regiao: g.regiao?.nome ?? NOME_SEM_REGIAO, opcoes: g.itens }));
}

export const rotuloDaOpcao = (o: Pick<OpcaoDeMedida, 'nome' | 'rotuloDaPosicao'>) => `${o.nome} · ${o.rotuloDaPosicao}`;

export interface VariacaoDoPonto {
  /** Valor menos o da avaliação anterior, na unidade da medida; null quando não dá para subtrair (veja `motivo`). */
  diferenca: number | null;
  unidade?: UnidadeMedida;
  motivo?: MotivoSemDiferenca;
  /** Por que não há diferença numérica; null quando é só a subtração. */
  explicacao: string | null;
  faixa: FaixaDaVariacao | null;
}

export interface PontoDaEvolucao {
  sessaoId: string;
  quando: string;
  /** Rótulo do eixo: "25/12"; "25/12 14:30" quando duas avaliações caem no mesmo dia; com o ano se a série passa de um ano. */
  rotulo: string;
  /** Como foi gravado (sem sinal). */
  valor: number;
  unidade?: UnidadeMedida;
  lado: Sentido | null;
  /** "2,0° · direito mais alto". */
  texto: string;
  /** Posição no eixo do gráfico (com sinal quando o eixo mostra o lado); null = fora do gráfico (unidade diferente da última avaliação). */
  y: number | null;
  versaoDosPontos: number | null;
  comFoto: boolean;
  /** A medida foi marcada com a definição antiga dos pontos (ombros, pelve ou cabeça de antes da mudança). */
  metodoAntigo: boolean;
  /** Contra a avaliação anterior da série; null no primeiro ponto. */
  variacao: VariacaoDoPonto | null;
  /** Frase quando esta avaliação e a anterior usaram referências diferentes para a mesma medida. */
  referenciaDiferente: string | null;
}

export interface EixoDoGrafico {
  /** O eixo mostra o lado: acima do zero um lado, abaixo o outro. */
  comLado: boolean;
  acima: string | null;
  abaixo: string | null;
  /** Valor de alinhamento (0, 90 ou 180) quando a medida tem um; desenha a linha de referência e a faixa do erro do método. */
  ideal: number | null;
  /** Meia largura da faixa em torno do ideal (o erro do método, em graus); null sem ideal ou fora de graus. */
  faixa: number | null;
  minimo: number;
  maximo: number;
  marcas: number[];
  unidade?: UnidadeMedida;
}

export interface EvolucaoDaMedida {
  opcao: OpcaoDeMedida;
  /** Do mais antigo para o mais recente. */
  pontos: PontoDaEvolucao[];
  eixo: EixoDoGrafico;
  /** Por que o gráfico não mostra o lado, quando isso pode confundir; null caso contrário. */
  avisoDoEixo: string | null;
}

// ---------------------------------------------------------------------------
// Escala do eixo
// ---------------------------------------------------------------------------

const arredondar = (n: number) => Math.round(n * 1e6) / 1e6;

/** Passo "bonito" (1, 2, 5 × 10^k) que cabe `alvo` vezes no intervalo. */
function passoBonito(intervalo: number, alvo: number): number {
  const bruto = intervalo / alvo;
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  const f = bruto / potencia;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * potencia;
}

/**
 * Limites e marcas do eixo vertical: abrangem todos os valores e os que precisam aparecer (o ideal e a faixa do erro).
 * `naoNegativo`: o eixo não passa de zero para baixo (valores gravados sem sinal não são negativos).
 */
export function escalaDoGrafico(valores: readonly number[], obrigatorios: readonly number[] = [], naoNegativo = false): { minimo: number; maximo: number; marcas: number[] } {
  const todos = [...valores, ...obrigatorios].filter((v) => Number.isFinite(v));
  if (todos.length === 0) return { minimo: 0, maximo: 4, marcas: [0, 1, 2, 3, 4] };
  let menor = Math.min(...todos), maior = Math.max(...todos);
  if (menor === maior) { menor -= 1; maior += 1; }
  const folga = (maior - menor) * 0.1;
  menor -= folga; maior += folga;
  if (naoNegativo && menor < 0) menor = 0;
  const passo = passoBonito(maior - menor, 4);
  const minimo = arredondar(Math.floor(menor / passo) * passo);
  const maximo = arredondar(Math.ceil(maior / passo) * passo);
  const marcas: number[] = [];
  for (let v = minimo; v <= maximo + passo / 1000; v += passo) marcas.push(arredondar(v));
  return { minimo, maximo, marcas };
}

// ---------------------------------------------------------------------------
// Série de uma medida
// ---------------------------------------------------------------------------

const instante = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
};

const dia = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit' });
const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit' });
const anoCurto = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: FUSO, year: '2-digit' });

/** Rótulos do eixo horizontal: a data; com a hora quando duas avaliações caem no mesmo dia; com o ano quando a série passa de um ano. */
export function rotulosDoEixo(quandos: readonly string[]): string[] {
  const validos = quandos.filter((q) => instante(q) !== null);
  const anos = new Set(validos.map(anoCurto));
  const diaCompleto = (q: string) => `${dia(q)}/${anoCurto(q)}`;
  const dias = validos.map(diaCompleto);
  return quandos.map((q) => {
    if (instante(q) === null) return '—';
    const d = anos.size > 1 ? diaCompleto(q) : dia(q);
    return dias.filter((x) => x === diaCompleto(q)).length > 1 ? `${d} ${hora(q)}` : d;
  });
}

const rotuloDoPolo = (categoria: string, lado: string) => {
  switch (categoria) {
    case 'alto': return `${lado} mais alto`;
    case 'desvio': return `desvio para a ${lado}`;
    case 'sobe': return `sobe para a ${lado}`;
    default: return lado;
  }
};

const OPOSTO: Record<string, string> = {
  direito: 'esquerdo', esquerdo: 'direito', 'direita da imagem': 'esquerda da imagem', 'esquerda da imagem': 'direita da imagem',
};

// Nos tipos de lado com par conhecido, o lado de cima é sempre o mesmo, para a leitura não mudar de uma medida para outra; nos demais, é o lado da última avaliação.
const LADO_DE_CIMA: Record<string, string> = { alto: 'direito', desvio: 'direita da imagem', sobe: 'direita da imagem' };

const AVISO_SEM_LADO = 'O gráfico mostra só o tamanho do valor: o lado (direito ou esquerdo, à frente ou atrás) de cada avaliação está na tabela.';

interface Medido { sessao: SessaoAgrupada; medida: MedidaSalva; versao: number | null; comFoto: boolean }

function medidosDaSerie(sessoes: readonly SessaoAgrupada[], posicao: PosicaoDaNota, medidaId: string): Medido[] {
  const lista: { m: Medido; t: number; i: number }[] = [];
  sessoes.forEach((sessao, i) => {
    const p = sessao.posicoes[posicao];
    const medida = p?.medidas.find((m) => m.id === medidaId);
    if (!p || !medida) return;
    lista.push({ m: { sessao, medida, versao: typeof p.versaoDosPontos === 'number' ? p.versaoDosPontos : null, comFoto: !!p.foto }, t: instante(sessao.iniciadaEm) ?? 0, i });
  });
  // Do mais antigo para o mais novo; na mesma hora, a que veio antes na lista (a lista vem do mais novo para o mais antigo) é a mais nova.
  return lista.sort((x, y) => x.t - y.t || y.i - x.i).map((x) => x.m);
}

/**
 * O eixo mostra o lado só quando a medida é "de nível" (ideal 0) e todas as avaliações dizem o lado de forma comparável: aí o lado A fica
 * acima do zero e o lado B abaixo, e uma troca de lado aparece como a linha cruzando o zero. Nas medidas que são o próprio ângulo
 * (90° ou 180° de ideal) o valor já é o ângulo, e nas sem ideal não há como "centrar": o gráfico mostra o valor e o lado fica na tabela.
 */
function lerPolos(ideal: number | undefined, medidos: readonly Medido[], lados: readonly (Sentido | null)[]): { acima: string; abaixo: string | null; positivo: string } | null {
  if (ideal !== 0) return null;
  const comLado = lados.filter((s): s is Sentido => !!s);
  if (comLado.length === 0) return null;
  if (medidos.some((x, i) => x.medida.graus !== 0 && !lados[i])) return null;
  const categorias = new Set(comLado.map((s) => s.categoria));
  const nomes = new Set(comLado.map((s) => s.lado));
  if (categorias.size !== 1 || nomes.size > 2) return null;
  const categoria = comLado[0].categoria;
  const positivo = LADO_DE_CIMA[categoria] ?? comLado[comLado.length - 1].lado;
  const abaixo = [...nomes].find((n) => n !== positivo) ?? OPOSTO[positivo] ?? null;
  return { acima: rotuloDoPolo(categoria, positivo), abaixo: abaixo ? rotuloDoPolo(categoria, abaixo) : 'lado oposto', positivo };
}

/** A evolução de uma medida: um ponto por avaliação em que ela foi marcada, com variação, lado e avisos. Null se a medida não aparece em duas avaliações. */
export function evolucaoDaMedida(sessoes: readonly SessaoAgrupada[], opcao: Pick<OpcaoDeMedida, 'posicao' | 'id'>): EvolucaoDaMedida | null {
  const medidos = medidosDaSerie(sessoes, opcao.posicao, opcao.id);
  if (medidos.length < 2) return null;
  const lados = medidos.map((x) => sentidoDe(x.medida));
  const ideal = idealDaMedida(opcao.id);
  const polos = lerPolos(ideal, medidos, lados);
  const unidade = medidos[medidos.length - 1].medida.unidade;
  const emGrausDaSerie = !unidade;
  const rotulos = rotulosDoEixo(medidos.map((x) => x.sessao.iniciadaEm));

  const pontos: PontoDaEvolucao[] = medidos.map((x, i) => {
    const { medida } = x;
    const lado = lados[i];
    const noGrafico = medida.unidade === unidade;
    const sinal = polos && lado && lado.lado !== polos.positivo ? -1 : 1;
    const anterior = i > 0 ? medidos[i - 1] : null;
    let variacao: VariacaoDoPonto | null = null;
    let referenciaDiferente: string | null = null;
    if (anterior) {
      const linha = parearMedidas([anterior.medida], [medida])[0];
      variacao = { diferenca: linha.diferenca, unidade: linha.unidade, motivo: linha.motivo, explicacao: explicacaoDaLinhaSessao(linha), faixa: faixaDaVariacao(linha.diferenca, linha.unidade) };
      const mudou = mudancaDeReferencia(opcao.id, anterior.versao, x.versao);
      if (mudou && anterior.versao !== null && x.versao !== null) {
        const daAnterior = anterior.versao < x.versao ? mudou.antes : mudou.agora;
        const destaAvaliacao = anterior.versao < x.versao ? mudou.agora : mudou.antes;
        referenciaDiferente = `A anterior usou ${daAnterior}; esta, ${destaAvaliacao}. A diferença pode não refletir mudança real.`;
      }
    }
    return {
      sessaoId: x.sessao.id, quando: x.sessao.iniciadaEm, rotulo: rotulos[i], valor: medida.graus, unidade: medida.unidade, lado,
      texto: `${grau(medida.graus, medida.unidade)}${lado ? ` · ${lado.rotulo}` : ''}`,
      y: noGrafico ? sinal * medida.graus : null,
      versaoDosPontos: x.versao, comFoto: x.comFoto, metodoAntigo: temReferenciaAntiga(opcao.id, x.versao), variacao, referenciaDiferente,
    };
  });

  const faixa = ideal !== undefined && emGrausDaSerie ? ERRO_DO_METODO_GRAUS : null;
  const escala = escalaDoGrafico(
    pontos.flatMap((p) => (p.y === null ? [] : [p.y])),
    faixa !== null && ideal !== undefined ? [polos || ideal !== 0 ? ideal - faixa : 0, ideal + faixa] : [],
    !polos,
  );
  const todosNoGrafico = pontos.every((p) => p.y !== null);
  return {
    opcao: { ...opcao, chave: chaveDaMedida(opcao.posicao, opcao.id), nome: nomeDaMedidaSalva(opcao.id), rotuloDaPosicao: ROTULO_POSICAO_DA_NOTA[opcao.posicao], avaliacoes: medidos.length },
    pontos,
    eixo: { comLado: !!polos, acima: polos?.acima ?? null, abaixo: polos?.abaixo ?? null, ideal: ideal ?? null, faixa, ...escala, unidade },
    avisoDoEixo: !polos && lados.some(Boolean) ? AVISO_SEM_LADO : !todosNoGrafico ? 'Alguma avaliação usou outra unidade de medida e ficou fora do gráfico; ela continua na tabela.' : null,
  };
}
