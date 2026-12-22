// "Seu mapa": leitura do cliente em três eixos (corpo, mente, vida e contexto), montada
// a partir do MyID e dos questionários que ele já respondeu. É triagem para orientar o
// cuidado e indicar o tipo de profissional; não é diagnóstico e não muda a nota do MyID.
import { INSTRUMENTOS, rotuloParaCliente, type InstrumentoId } from '@/lib/instrumentosClinicos';
import { montarEvolucoes, type EvolucaoDoResultado } from '@/lib/evolucaoQuestionario';

export type EixoId = 'corpo' | 'mente' | 'vida';
export type NivelEixo = 'verde' | 'amarelo' | 'vermelho';
export type CategoriaProfissional = 'Fisioterapia' | 'Psicologia' | 'Nutrição' | 'Educação Física';

export const CAMINHO_MAPA = '/paciente/mapa';
export const ORIGEM_MAPA = 'mapa';

/** Parâmetro do endereço do mapa que abre um questionário direto (usado pelo "Seu próximo passo" do Início). */
export const PARAM_RESPONDER = 'responder';

export function caminhoParaResponder(instrumento: InstrumentoId): string {
  return `${CAMINHO_MAPA}?${PARAM_RESPONDER}=${instrumento}`;
}

export function caminhoProfissionais(categoria: CategoriaProfissional): string {
  return `/paciente/profissionais?categoria=${encodeURIComponent(categoria)}&origem=${ORIGEM_MAPA}`;
}

export const ROTULO_NIVEL: Record<NivelEixo, string> = {
  verde: 'Tudo bem',
  amarelo: 'Atenção',
  vermelho: 'Prioridade',
};

const TITULO_EIXO: Record<EixoId, string> = {
  corpo: 'Corpo',
  mente: 'Mente',
  vida: 'Vida e contexto',
};

// D, P, I e N são "demanda" (maior = pior); as demais são "capacidade" (menor = pior).
const DEMANDA = new Set(['D', 'P', 'I', 'N']);

const EIXO_DA_DIMENSAO: Record<string, EixoId> = {
  D: 'corpo', EFI: 'corpo', R: 'corpo', N: 'corpo',
  P: 'mente',
  C: 'vida', I: 'vida', AF: 'vida', HID: 'vida', NUT: 'vida', ERG: 'vida',
};

const NOME_DA_DIMENSAO: Record<string, string> = {
  D: 'Dor',
  EFI: 'Função no dia a dia',
  R: 'Sono, energia e humor',
  N: 'Saúde interna e hormonal',
  P: 'Medo, crenças e confiança',
  C: 'Trabalho, família e dinheiro',
  I: 'Mudanças recentes',
  AF: 'Atividade física',
  HID: 'Hidratação',
  NUT: 'Alimentação',
  ERG: 'Postura e ambiente de trabalho',
};

// Mesmos cortes que o app usa para chamar um questionário: alto (6 ou mais) nas
// dimensões de demanda e baixo (5 ou menos) nas de capacidade.
function emAtencao(dim: string, nota: number): boolean {
  return DEMANDA.has(dim) ? nota >= 6 : nota <= 5;
}

function gravidade(dim: string, nota: number): number {
  return DEMANDA.has(dim) ? nota : 10 - nota;
}

const GRAVIDADE_PRIORIDADE = 8;

// Resultado de questionário que, sozinho, põe o eixo em atenção ou prioridade.
const SINAIS: { instrumento: InstrumentoId; eixo: EixoId; classes: Record<string, NivelEixo> }[] = [
  { instrumento: 'parq', eixo: 'corpo', classes: { requer_atencao: 'amarelo' } },
  { instrumento: 'isi', eixo: 'corpo', classes: { insonia_moderada: 'amarelo', insonia_grave: 'vermelho' } },
  { instrumento: 'nmq', eixo: 'corpo', classes: { difuso: 'amarelo' } },
  { instrumento: 'sbst', eixo: 'mente', classes: { alto_risco: 'amarelo' } },
  { instrumento: 'phq4', eixo: 'mente', classes: { moderado: 'amarelo', grave: 'vermelho' } },
  { instrumento: 'phq9', eixo: 'mente', classes: { humor_moderado: 'amarelo', humor_mod_grave: 'vermelho', humor_grave: 'vermelho' } },
  { instrumento: 'pss10', eixo: 'mente', classes: { estresse_alto: 'amarelo' } },
  { instrumento: 'ipaq', eixo: 'vida', classes: { sedentario: 'amarelo' } },
  { instrumento: 'whoqol', eixo: 'vida', classes: { qv_baixa: 'amarelo' } },
];

/** Nível que o resultado de um questionário dá ao eixo do mapa; null quando não muda o eixo. */
export function nivelDoResultado(instrumento: InstrumentoId, classificacao: string): NivelEixo | null {
  return SINAIS.find((s) => s.instrumento === instrumento)?.classes[classificacao] ?? null;
}

/** Categoria de profissional que cada questionário indica; os que não aparecem aqui não indicam categoria. */
export const CATEGORIA_DO_INSTRUMENTO: Partial<Record<InstrumentoId, CategoriaProfissional>> = {
  nmq: 'Fisioterapia',
  sbst: 'Fisioterapia',
  phq4: 'Psicologia',
  phq9: 'Psicologia',
  pss10: 'Psicologia',
  isi: 'Psicologia',
  ipaq: 'Educação Física',
};

/** Questionários em que o número da soma não diz nada ao cliente: só a faixa aparece. */
export const SEM_NUMERO: ReadonlySet<InstrumentoId> = new Set<InstrumentoId>(['parq', 'nmq', 'ipaq']);

const PESO_NIVEL: Record<NivelEixo, number> = { verde: 0, amarelo: 1, vermelho: 2 };
const GRAVIDADE_DO_NIVEL: Record<NivelEixo, number> = { verde: 0, amarelo: 5.5, vermelho: 8.5 };

function maior(a: NivelEixo, b: NivelEixo): NivelEixo {
  return PESO_NIVEL[b] > PESO_NIVEL[a] ? b : a;
}

export interface EntradaQuestionario {
  instrumento: string;
  escore: number | null;
  classificacao: string | null;
  respostas?: unknown;
  created_at?: string | null;
}

export interface EixoMapa {
  id: EixoId;
  titulo: string;
  nivel: NivelEixo;
  rotuloNivel: string;
  atencao: string[];
}

export interface ResultadoDoMapa {
  id: InstrumentoId;
  sigla: string;
  nome: string;
  escore: number | null;
  escoreMax: number | null;
  classificacao: string;
}

export interface MetaDoCliente {
  nome: string;
  nota: number;
}

export interface MapaCliente {
  eixos: EixoMapa[];
  resultados: ResultadoDoMapa[];
  metas: MetaDoCliente[];
  /**
   * Histórico de cada questionário, para o cliente ver a própria evolução. Fica fora de `resultados` de propósito:
   * o resumo compartilhado com o profissional copia `resultados` inteiro, e a evolução não vai junto.
   */
  evolucoes: Partial<Record<InstrumentoId, EvolucaoDoResultado>>;
  /** Categorias da vitrine indicadas pelo mapa, da mais para a menos prioritária. */
  categorias: CategoriaProfissional[];
  alertasMarcados: boolean;
}

export function alertasMarcados(resultado: unknown): boolean {
  const r = resultado as { redFlagsDetected?: unknown; red_flags_detected?: unknown } | null | undefined;
  return (r?.redFlagsDetected ?? r?.red_flags_detected) === true;
}

function numero(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function metasDoPsfs(respostas: unknown): MetaDoCliente[] {
  const lista = (respostas as { atividades?: unknown } | null | undefined)?.atividades;
  if (!Array.isArray(lista)) return [];
  const metas: MetaDoCliente[] = [];
  for (const a of lista) {
    const nome = typeof a?.nome === 'string' ? a.nome.trim() : '';
    const nota = numero(a?.nota);
    if (nome && nota != null) metas.push({ nome, nota });
  }
  return metas;
}

const ORDEM_RESULTADOS: InstrumentoId[] = ['sbst', 'isi', 'phq4', 'phq9', 'pss10', 'nmq', 'ipaq', 'whoqol', 'psfs', 'parq'];

/** Monta o mapa. Sem as notas do MyID não há mapa (devolve null). */
export function montarMapa(entrada: {
  scores: Record<string, unknown> | null;
  alertasMarcados: boolean;
  /** Do mais recente para o mais antigo; vale o primeiro de cada instrumento. */
  questionarios: EntradaQuestionario[];
}): MapaCliente | null {
  if (!entrada.scores) return null;

  const ultimos = new Map<string, EntradaQuestionario>();
  for (const q of entrada.questionarios) {
    if (!ultimos.has(q.instrumento)) ultimos.set(q.instrumento, q);
  }

  const nivel: Record<EixoId, NivelEixo> = { corpo: 'verde', mente: 'verde', vida: 'verde' };
  const atencao: Record<EixoId, string[]> = { corpo: [], mente: [], vida: [] };
  const gravidadeDaDimensao = new Map<string, number>();

  for (const [dim, eixo] of Object.entries(EIXO_DA_DIMENSAO)) {
    const nota = numero(entrada.scores[dim]);
    if (nota == null || !emAtencao(dim, nota)) continue;
    const g = gravidade(dim, nota);
    gravidadeDaDimensao.set(dim, g);
    nivel[eixo] = maior(nivel[eixo], g >= GRAVIDADE_PRIORIDADE ? 'vermelho' : 'amarelo');
    atencao[eixo].push(NOME_DA_DIMENSAO[dim]);
  }

  const gravidadeDoInstrumento = new Map<InstrumentoId, number>();
  for (const sinal of SINAIS) {
    const classe = ultimos.get(sinal.instrumento)?.classificacao;
    const n = classe ? sinal.classes[classe] : undefined;
    if (!n || !classe) continue;
    nivel[sinal.eixo] = maior(nivel[sinal.eixo], n);
    atencao[sinal.eixo].push(`${INSTRUMENTOS[sinal.instrumento].sigla}: ${rotuloParaCliente(classe)}`);
    gravidadeDoInstrumento.set(sinal.instrumento, GRAVIDADE_DO_NIVEL[n]);
  }

  if (entrada.alertasMarcados) {
    nivel.corpo = 'vermelho';
    atencao.corpo.unshift('Sinais de alerta marcados no MyID');
  }

  const eixos: EixoMapa[] = (['corpo', 'mente', 'vida'] as const).map((id) => ({
    id,
    titulo: TITULO_EIXO[id],
    nivel: nivel[id],
    rotuloNivel: ROTULO_NIVEL[nivel[id]],
    atencao: atencao[id],
  }));

  const resultados: ResultadoDoMapa[] = [];
  for (const id of ORDEM_RESULTADOS) {
    const q = ultimos.get(id);
    if (!q?.classificacao) continue;
    const inst = INSTRUMENTOS[id];
    resultados.push({
      id,
      sigla: inst.sigla,
      nome: inst.nome,
      escore: SEM_NUMERO.has(id) ? null : numero(q.escore),
      escoreMax: inst.escoreMax ?? null,
      classificacao: rotuloParaCliente(q.classificacao),
    });
  }

  const metas = metasDoPsfs(ultimos.get('psfs')?.respostas);

  return {
    eixos,
    resultados,
    metas,
    evolucoes: montarEvolucoes(entrada.questionarios),
    categorias: categoriasIndicadas(gravidadeDaDimensao, gravidadeDoInstrumento),
    alertasMarcados: entrada.alertasMarcados,
  };
}

const ORDEM_CATEGORIAS: CategoriaProfissional[] = ['Fisioterapia', 'Psicologia', 'Nutrição', 'Educação Física'];

function categoriasIndicadas(
  dimensoes: Map<string, number>,
  instrumentos: Map<InstrumentoId, number>,
): CategoriaProfissional[] {
  const g = (dims: string[], insts: InstrumentoId[]): number =>
    Math.max(0, ...dims.map((d) => dimensoes.get(d) ?? 0), ...insts.map((i) => instrumentos.get(i) ?? 0));
  const instrumentosDe = (categoria: CategoriaProfissional): InstrumentoId[] =>
    (Object.keys(CATEGORIA_DO_INSTRUMENTO) as InstrumentoId[]).filter((i) => CATEGORIA_DO_INSTRUMENTO[i] === categoria);
  const gravidadePorCategoria: Record<CategoriaProfissional, number> = {
    Fisioterapia: g(['D', 'EFI', 'ERG'], instrumentosDe('Fisioterapia')),
    Psicologia: g(['P'], instrumentosDe('Psicologia')),
    Nutrição: g(['NUT', 'HID'], instrumentosDe('Nutrição')),
    'Educação Física': g(['AF'], instrumentosDe('Educação Física')),
  };
  return ORDEM_CATEGORIAS
    .map((categoria, ordem) => ({ categoria, ordem, g: gravidadePorCategoria[categoria] }))
    .filter((x) => x.g > 0)
    .sort((a, b) => b.g - a.g || a.ordem - b.ordem)
    .map((x) => x.categoria);
}

// ── Compartilhar o mapa com um profissional (pedido de contato) ─────────────
// O resumo vai junto do pedido, só com as partes que o cliente marcou. Não leva respostas uma a uma
// nem o histórico clínico. O formato é conferido pelo banco (mapa_compartilhado_valido).
export type ParteMapa = 'mapa' | 'resultados' | 'metas';

export const PARTES_MAPA: ParteMapa[] = ['mapa', 'resultados', 'metas'];

export const ROTULO_PARTE: Record<ParteMapa, string> = {
  mapa: 'Meu mapa (corpo, mente e vida)',
  resultados: 'Resultados dos questionários',
  metas: 'Minhas metas',
};

export interface MapaCompartilhado {
  gerado_em: string;
  eixos?: EixoMapa[];
  resultados?: ResultadoDoMapa[];
  metas?: MetaDoCliente[];
}

/** Partes que existem de fato no mapa (não há o que compartilhar de questionário que ainda não foi respondido). */
export function partesDisponiveis(mapa: MapaCliente): ParteMapa[] {
  const partes: ParteMapa[] = ['mapa'];
  if (mapa.resultados.length > 0) partes.push('resultados');
  if (mapa.metas.length > 0) partes.push('metas');
  return partes;
}

export function montarMapaCompartilhado(
  mapa: MapaCliente,
  partes: readonly ParteMapa[],
  agora: Date = new Date(),
): MapaCompartilhado | null {
  const escolhidas = new Set(partes);
  const disponiveis = new Set(partesDisponiveis(mapa));
  const usar = (p: ParteMapa) => escolhidas.has(p) && disponiveis.has(p);
  if (!PARTES_MAPA.some(usar)) return null;
  const resumo: MapaCompartilhado = { gerado_em: agora.toISOString() };
  if (usar('mapa')) resumo.eixos = mapa.eixos.map((e) => ({ ...e, atencao: [...e.atencao] }));
  if (usar('resultados')) resumo.resultados = mapa.resultados.map((r) => ({ ...r }));
  if (usar('metas')) resumo.metas = mapa.metas.map((m) => ({ ...m }));
  return resumo;
}

const NIVEIS: NivelEixo[] = ['verde', 'amarelo', 'vermelho'];
const EIXOS: EixoId[] = ['corpo', 'mente', 'vida'];

const texto = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Lê o resumo guardado no pedido sem confiar no formato: o que vier fora do esperado é ignorado. */
export function lerMapaCompartilhado(bruto: unknown): MapaCompartilhado | null {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return null;
  const r = bruto as Record<string, unknown>;
  const resumo: MapaCompartilhado = { gerado_em: texto(r.gerado_em) };

  if (Array.isArray(r.eixos)) {
    resumo.eixos = r.eixos.flatMap((e): EixoMapa[] => {
      const item = e as Record<string, unknown> | null;
      const id = item?.id as EixoId;
      const nivel = item?.nivel as NivelEixo;
      if (!EIXOS.includes(id) || !NIVEIS.includes(nivel)) return [];
      const atencao = Array.isArray(item?.atencao) ? (item.atencao as unknown[]).map(texto).filter(Boolean) : [];
      return [{ id, nivel, titulo: TITULO_EIXO[id], rotuloNivel: ROTULO_NIVEL[nivel], atencao }];
    });
  }

  if (Array.isArray(r.resultados)) {
    resumo.resultados = r.resultados.flatMap((x): ResultadoDoMapa[] => {
      const item = x as Record<string, unknown> | null;
      const sigla = texto(item?.sigla);
      const classificacao = texto(item?.classificacao);
      if (!item || !sigla || !classificacao) return [];
      return [{
        id: item.id as InstrumentoId,
        sigla,
        nome: texto(item.nome),
        escore: numero(item.escore),
        escoreMax: numero(item.escoreMax),
        classificacao,
      }];
    });
  }

  if (Array.isArray(r.metas)) {
    resumo.metas = r.metas.flatMap((x): MetaDoCliente[] => {
      const item = x as Record<string, unknown> | null;
      const nome = texto(item?.nome).trim();
      const nota = numero(item?.nota);
      return nome && nota != null ? [{ nome, nota }] : [];
    });
  }

  return resumo.eixos || resumo.resultados || resumo.metas ? resumo : null;
}

/** Partes presentes no resumo, na ordem em que aparecem para o profissional. */
export function partesDoResumo(resumo: MapaCompartilhado): ParteMapa[] {
  const partes: ParteMapa[] = [];
  if (resumo.eixos) partes.push('mapa');
  if (resumo.resultados) partes.push('resultados');
  if (resumo.metas) partes.push('metas');
  return partes;
}
