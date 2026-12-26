/*
 * Região do corpo de cada medida da postura e a ordem da cabeça aos pés. É a única tabela dessa ordem: o catálogo `MEDIDAS` é
 * ordenado por ela quando é montado, então a lista da tela, o comparador de fotos e o PDF seguem a mesma sequência.
 * Ferramentas livres e referências da foto (nível, escala, altura) não têm região e vêm depois.
 */

export type RegiaoId = 'cabeca' | 'ombros' | 'tronco' | 'pelve' | 'joelhos' | 'tornozelos' | 'corpo';

export interface Regiao { id: RegiaoId; nome: string }

/** Da cabeça aos pés. O fio de prumo olha o corpo todo e fecha a lista. */
export const REGIOES: readonly Regiao[] = [
  { id: 'cabeca', nome: 'Cabeça e pescoço' },
  { id: 'ombros', nome: 'Ombros e braços' },
  { id: 'tronco', nome: 'Tronco e coluna' },
  { id: 'pelve', nome: 'Pelve e quadril' },
  { id: 'joelhos', nome: 'Joelhos' },
  { id: 'tornozelos', nome: 'Tornozelos e pés' },
  { id: 'corpo', nome: 'Corpo todo (fio de prumo)' },
];

/** Nome do grupo das medidas sem região (ferramentas livres), quando aparecem junto das da postura. */
export const NOME_SEM_REGIAO = 'Outras medidas';

/**
 * Ids das medidas de cada região, na ordem de leitura. Dentro da região, as de frente e costas vêm antes das de perfil.
 * Resultados com id composto (`ombros-cm`, `cabeca-ombros-angulo-dir`, `prumo-perfil-orelha-graus`) herdam a região e o lugar da medida de origem.
 */
const MEDIDAS_DA_REGIAO: Record<RegiaoId, readonly string[]> = {
  cabeca: ['cabeca', 'cabeca-ombros', 'cabeca-anterior', 'cva'],
  ombros: ['ombros', 'escapulas', 'protracao-ombro', 'braco-d', 'braco-e', 'cotovelos', 'cotovelo-perfil', 'carregamento-d', 'carregamento-e', 'punho-d', 'punho-e'],
  tronco: ['tronco', 'tronco-perfil', 'curvas-coluna', 'cifose', 'lordose'],
  pelve: ['pelve', 'quadris', 'pelve-perfil', 'quadril-perfil'],
  joelhos: ['joelho-d', 'joelho-e', 'angulo-q-d', 'angulo-q-e', 'linha-joelhos', 'joelho', 'perna-vertical'],
  tornozelos: ['linha-tornozelos', 'retrope-d', 'retrope-e', 'tornozelo-perfil'],
  corpo: ['prumo-frente', 'prumo-perfil'],
};

interface Posicao { regiao: RegiaoId; ordem: number }

const POSICAO_DA_MEDIDA = new Map<string, Posicao>();
for (const r of REGIOES) {
  for (const id of MEDIDAS_DA_REGIAO[r.id]) POSICAO_DA_MEDIDA.set(id, { regiao: r.id, ordem: POSICAO_DA_MEDIDA.size });
}

/** Ids de medida que têm região, na ordem da cabeça aos pés (para conferir o catálogo em teste). */
export const MEDIDAS_COM_REGIAO: readonly string[] = [...POSICAO_DA_MEDIDA.keys()];

// Os ids mais longos primeiro: "cabeca-ombros-angulo-dir" é da "cabeca-ombros", não da "cabeca".
const PREFIXOS = [...POSICAO_DA_MEDIDA.keys()].sort((a, b) => b.length - a.length);

function posicaoDe(id: string): Posicao | null {
  const exata = POSICAO_DA_MEDIDA.get(id);
  if (exata) return exata;
  const pai = PREFIXOS.find((p) => id.startsWith(`${p}-`));
  return pai ? POSICAO_DA_MEDIDA.get(pai) ?? null : null;
}

/** Região do resultado ou da medida; null nas ferramentas livres e nas referências da foto. */
export function regiaoDaMedida(id: string): Regiao | null {
  const p = posicaoDe(id);
  return p ? REGIOES.find((r) => r.id === p.regiao) ?? null : null;
}

/** Lugar na ordem da cabeça aos pés; quem não tem região fica depois de todos (Infinity). */
export const ordemAnatomica = (id: string): number => posicaoDe(id)?.ordem ?? Number.POSITIVE_INFINITY;

/** Ordena da cabeça aos pés. Estável: quem não tem região mantém a ordem de entrada, depois dos que têm. */
export function ordenarCabecaAosPes<T extends { id: string }>(itens: readonly T[]): T[] {
  return itens
    .map((item, i) => ({ item, i, o: ordemAnatomica(item.id) }))
    .sort((a, b) => (a.o === b.o ? a.i - b.i : a.o < b.o ? -1 : 1))
    .map((x) => x.item);
}

export interface GrupoDeRegiao<T> { regiao: Regiao | null; itens: T[] }

/** Agrupa por região, na ordem em que os itens vêm (que deve ser a da cabeça aos pés); quem não tem região forma o último grupo. */
export function agruparPorRegiao<T extends { id: string }>(itens: readonly T[]): GrupoDeRegiao<T>[] {
  const grupos: GrupoDeRegiao<T>[] = [];
  for (const item of ordenarCabecaAosPes(itens)) {
    const regiao = regiaoDaMedida(item.id);
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.regiao?.id === regiao?.id) ultimo.itens.push(item);
    else grupos.push({ regiao, itens: [item] });
  }
  return grupos;
}
