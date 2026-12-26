import { sentidoDoTexto } from './comparar';
import { ERRO_DO_METODO_GRAUS } from './laudoPostural';

/*
 * Como cada medida da "Postura em foto" é lida na foto e nas tabelas: o nome curto da etiqueta, onde a linha dela toca o corpo e a palavra do
 * lado ("D mais alto", "valgo", "alinhado"). É só camada de exibição: o texto, o `sentido` e o que vai para o prontuário não mudam, porque o
 * comparador pareia as avaliações por essas palavras.
 */

const LADOS = ['d', 'e'] as const;
const dosDoisLados = (base: string) => LADOS.map((s) => `${base}-${s}`);
const todos = (ids: string[], valor: number): [string, number][] => ids.map((id) => [id, valor]);

/**
 * Valor ideal em graus das medidas que têm um alinhamento geométrico: 0 (nível ou vertical), 90 ou 180 (reta). Dentro do erro do método
 * (`ERRO_DO_METODO_GRAUS`) a leitura vira "alinhado". Fora desta lista não há "alinhado": ângulo craniovertebral, curvas da coluna, inclinação
 * pélvica, retropé, protração, carregamento, punho e fio de prumo não têm um ideal geométrico com fonte.
 */
const IDEAL_DA_MEDIDA: Record<string, number> = Object.fromEntries([
  ...todos(['cabeca', 'cabeca-ombros', 'ombros', 'escapulas', 'cotovelos', 'pelve', 'quadris', 'linha-joelhos', 'linha-tornozelos', 'tronco', 'tronco-perfil',
    'cabeca-anterior', 'cotovelo-perfil', 'perna-vertical', ...dosDoisLados('braco')], 0),
  ...todos([...dosDoisLados('joelho'), 'joelho', 'quadril-perfil'], 180),
  ...todos(['tornozelo-perfil', 'cabeca-ombros-angulo-dir', 'cabeca-ombros-angulo-esq'], 90),
]);

export const idealDaMedida = (id: string): number | undefined => IDEAL_DA_MEDIDA[id];

const umaCasa = (n: number) => Math.round(n * 10) / 10;

/** Quanto o valor está longe do ideal, em graus; null se a medida não tem ideal. O valor entra em módulo (alguns resultados têm sinal). */
export function desvioDoIdeal(id: string, valor: number): number | null {
  const ideal = IDEAL_DA_MEDIDA[id];
  if (ideal === undefined || !Number.isFinite(valor)) return null;
  return Math.abs(Math.abs(valor) - ideal);
}

/** O resultado é um ângulo: sem unidade (registros antigos) ou em graus. Centímetros e porcentagem nunca são ângulo. */
export const emGraus = (unidade?: string) => !unidade || unidade === 'graus';

/** A medida está dentro do erro do método em relação ao ideal? Só vale para graus (cm e % nunca são "alinhado"). */
export function estaAlinhada(id: string, valor: number, unidade?: string): boolean {
  if (!emGraus(unidade)) return false;
  const desvio = desvioDoIdeal(id, valor);
  return desvio !== null && umaCasa(desvio) <= ERRO_DO_METODO_GRAUS;
}

const MEDIDAS_DE_NIVEL = new Set(['ombros', 'cotovelos', 'pelve', 'quadris', 'linha-joelhos', 'linha-tornozelos', 'escapulas']);

const SENTIDO_CURTO: Record<string, string> = {
  'afastado do tronco': 'afastado', 'junto do tronco': 'junto',
  'cabeça à frente do ombro': 'à frente', 'cabeça atrás do ombro': 'atrás',
  'mão para fora': 'para fora', 'mão para dentro': 'para dentro',
};

export interface ResultadoParaLeitura {
  id: string;
  valor: number;
  unidade?: string;
  sentido?: string;
  texto?: string;
}

/**
 * A palavra que acompanha o número na etiqueta e nas tabelas: "alinhado" quando o desvio do ideal cabe no erro do método (o número
 * continua visível); senão o lado ("D mais alto", "para E", "valgo", "à frente"...). Sem lado a dizer, undefined.
 */
export function palavraDoSentido(r: ResultadoParaLeitura): string | undefined {
  if (estaAlinhada(r.id, r.valor, r.unidade)) return 'alinhado';
  if (MEDIDAS_DE_NIVEL.has(r.id) || r.id === 'cabeca') {
    const s = sentidoDoTexto(r.texto);
    if (!s || s.categoria !== 'alto') return undefined;
    const direitoMaisAlto = s.lado === 'direito';
    // Lóbulo direito mais alto = cabeça inclinada para o lado esquerdo do paciente, e vice-versa.
    if (r.id === 'cabeca') return direitoMaisAlto ? 'para E' : 'para D';
    return direitoMaisAlto ? 'D mais alto' : 'E mais alto';
  }
  if (r.id === 'tronco' || r.id === 'tronco-perfil') return 'desviado';
  if (!r.sentido) return undefined;
  return SENTIDO_CURTO[r.sentido] ?? r.sentido;
}

export const FRASE_ALINHADO = `alinhado (até ${ERRO_DO_METODO_GRAUS}° é o erro do método)`;

// O fim da frase que cada medida escreve para dizer o lado do desvio (ver `calcular` em medidas.ts). Quando a medida está dentro do erro
// do método, esse trecho dá lugar a "alinhado". Há um teste que roda o cálculo de verdade nos dois sentidos para pegar qualquer mudança de redação.
const FIM_COM_LADO: RegExp[] = [
  /, lado (?:direito|esquerdo) mais alto\.$/,
  /, pescoço desviado para a (?:direita|esquerda) da imagem\.$/,
  /, orelha (?:à frente|atrás) do ombro\.$/,
  /, cotovelo (?:afastado do tronco|junto do tronco|à frente do ombro|atrás do ombro)\.$/,
  /, cabeça inclinada para o lado (?:direito|esquerdo) do paciente \(lóbulo (?:direito|esquerdo) mais baixo em relação aos ombros\)\.$/,
  /, em (?:valgo|varo) \(joelho para (?:dentro|fora) da linha quadril–tornozelo\)\.$/,
  /, em (?:flexão|extensão) \(coxa (?:à frente|atrás) do prolongamento do tronco\)\.$/,
  /, em (?:flexão|hiperextensão) \(joelho (?:à frente|atrás) da linha quadril–tornozelo\)\.$/,
  /, joelho (?:à frente|atrás) do tornozelo\.$/,
  /, em (?:dorsiflexão|flexão plantar) \([^)]*\)\.$/,
];
const COTOVELO_COM_LADO = / de (?:flexão|hiperextensão) (\(0° = braço estendido\))\.$/;
// Palavras que dizem um lado: se sobrar alguma depois da troca, o texto fica como veio (melhor sem "alinhado" do que contraditório).
const DIZ_UM_LADO = /valgo|varo|flexão|extensão|à frente|atrás|afastado|junto do|mais alto|mais baixo|desviad|inclinad/i;
// Textos que já dizem que está alinhado (valor zero) ou que são um aviso, e não uma leitura.
const NAO_MEXER = /nivelad|paralela|^Cotovelo estendido|confira/i;
const SEM_FRASE_ALINHADO = new Set(['cabeca-ombros-angulo-dir', 'cabeca-ombros-angulo-esq']);

/**
 * A frase da medida como aparece nas listas da tela: dentro do erro do método (3°), o trecho que dizia o lado do desvio ("em valgo",
 * "à frente do ombro", "lado direito mais alto"...) dá lugar a "alinhado", e o número continua no texto. Fora do erro, ou sem ideal, é a
 * frase de sempre. O texto guardado no prontuário não muda: só o que se mostra.
 */
export function textoParaExibir(m: { id: string; graus: number; unidade?: string; texto?: string }): string | undefined {
  const texto = m.texto;
  if (!texto || SEM_FRASE_ALINHADO.has(m.id) || !estaAlinhada(m.id, m.graus, m.unidade) || NAO_MEXER.test(texto)) return texto;
  const fecho = `, ${FRASE_ALINHADO}.`;
  for (const fim of FIM_COM_LADO) if (fim.test(texto)) return texto.replace(fim, fecho);
  const cotovelo = texto.match(COTOVELO_COM_LADO);
  if (cotovelo) return texto.replace(COTOVELO_COM_LADO, ` ${cotovelo[1]}${fecho}`);
  if (DIZ_UM_LADO.test(texto) || !texto.endsWith('.')) return texto;
  return `${texto.slice(0, -1)}${fecho}`;
}

/** Onde a linha da etiqueta toca a medida. */
export type AncoraDaEtiqueta =
  /** Índice do ponto marcado (vértice de um ângulo, ápice de uma curva). */
  | number
  /** Meio da reta entre os dois primeiros pontos. */
  | 'meio'
  /** Ponta da reta mais perto da etiqueta (linhas de nível, que têm um ponto de cada lado do corpo). */
  | 'extremo'
  /** Onde a linha da cabeça encontra a linha dos ombros. */
  | 'encontro'
  /** Centro de todos os pontos marcados. */
  | 'media';

export interface EspecDaEtiqueta {
  /** Nome curto, no alto da etiqueta. */
  nome: string;
  /** Ids dos resultados mostrados: um só (padrão: o da medida) ou o direito e o esquerdo na mesma etiqueta. */
  resultados?: [string] | [string, string];
  ancora: AncoraDaEtiqueta;
  /** Foto de perfil: o lado do corpo onde a etiqueta fica, as costas ou a frente de quem olha. Nas outras vistas vale o lado do ponto. */
  face?: 'costas' | 'frente';
}

/** As etiquetas de cada medida (a chave é o id da medida). O fio de prumo não tem: o desvio de cada ponto continua escrito ao lado dele. */
export const ETIQUETAS_DA_MEDIDA: Record<string, EspecDaEtiqueta[]> = {
  cabeca: [{ nome: 'Cabeça', ancora: 'extremo' }],
  'cabeca-ombros': [{ nome: 'Cabeça × ombros', resultados: ['cabeca-ombros-angulo-dir', 'cabeca-ombros-angulo-esq'], ancora: 'encontro' }],
  ombros: [{ nome: 'Ombros', ancora: 'extremo' }],
  escapulas: [{ nome: 'Escápulas', ancora: 'extremo' }],
  'braco-d': [{ nome: 'Braço D', ancora: 'meio', face: 'frente' }],
  'braco-e': [{ nome: 'Braço E', ancora: 'meio', face: 'frente' }],
  cotovelos: [{ nome: 'Cotovelos', ancora: 'extremo' }],
  'cotovelo-perfil': [{ nome: 'Cotovelo', ancora: 1, face: 'frente' }],
  'carregamento-d': [{ nome: 'Carregamento D', ancora: 1 }],
  'carregamento-e': [{ nome: 'Carregamento E', ancora: 1 }],
  'punho-d': [{ nome: 'Punho D', ancora: 1 }],
  'punho-e': [{ nome: 'Punho E', ancora: 1 }],
  tronco: [{ nome: 'Tronco', ancora: 'meio' }],
  pelve: [{ nome: 'Pelve', ancora: 'extremo' }],
  quadris: [{ nome: 'Quadris', ancora: 'extremo' }],
  'joelho-d': [{ nome: 'Joelho D', ancora: 1 }],
  'joelho-e': [{ nome: 'Joelho E', ancora: 1 }],
  'angulo-q-d': [{ nome: 'Ângulo Q D', ancora: 1 }],
  'angulo-q-e': [{ nome: 'Ângulo Q E', ancora: 1 }],
  'linha-joelhos': [{ nome: 'Linha dos joelhos', ancora: 'extremo' }],
  'linha-tornozelos': [{ nome: 'Tornozelos', ancora: 'extremo' }],
  'retrope-d': [{ nome: 'Retropé D', ancora: 1 }],
  'retrope-e': [{ nome: 'Retropé E', ancora: 1 }],
  'cabeca-anterior': [{ nome: 'Cabeça × ombro', ancora: 'meio', face: 'frente' }],
  cva: [{ nome: 'Craniovertebral (C7–orelha)', ancora: 1, face: 'costas' }],
  'protracao-ombro': [{ nome: 'Protração do ombro', ancora: 'meio', face: 'frente' }],
  'tronco-perfil': [{ nome: 'Tronco', ancora: 'meio', face: 'costas' }],
  'curvas-coluna': [
    { nome: 'Cifose torácica', ancora: 1, face: 'costas' },
    { nome: 'Lordose lombar', resultados: ['curvas-coluna-lordose'], ancora: 3, face: 'costas' },
  ],
  cifose: [{ nome: 'Cifose torácica', ancora: 'media', face: 'costas' }],
  lordose: [{ nome: 'Lordose lombar', ancora: 'media', face: 'costas' }],
  'pelve-perfil': [{ nome: 'Inclinação pélvica', ancora: 'meio', face: 'costas' }],
  'quadril-perfil': [{ nome: 'Quadril', ancora: 1, face: 'costas' }],
  joelho: [{ nome: 'Joelho', ancora: 1, face: 'frente' }],
  'perna-vertical': [{ nome: 'Perna × vertical', ancora: 'meio', face: 'frente' }],
  'tornozelo-perfil': [{ nome: 'Tornozelo', ancora: 1, face: 'frente' }],
};
