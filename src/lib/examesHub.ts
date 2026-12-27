// Exames e testes num lugar só: regras puras (sem React nem Supabase).
//
// O profissional revisa cada exame linha por linha e decide o que pode ser usado: no laudo que o cliente lê e/ou no histórico clínico
// (seção "Achados de exames" da avaliação). A revisão guarda uma CÓPIA do texto confirmado em exames_presenciais.revisao (ou em
// notas_prontuario.dados_extras.revisao, no vídeo). O banco só entrega ao cliente as linhas com `usar` e `laudo` ligados
// (função exames_liberados_do_cliente); `linhasDoCliente` abaixo repete a mesma regra para a tela do profissional mostrar o que o cliente vê.

import { gruposDoExame, resumoCurto, tipoExame, type CampoExame } from '@/lib/examesPresenciais';
import { resumoDaRevisaoSalva, type RevisaoDoLaudo } from '@/lib/angular/laudoPostural';
import { resumoDaAvaliacao, situacaoDoLaudo, type Avaliacao } from '@/lib/angular/avaliacoes';

// ───────── Tipos ─────────

export interface LinhaProposta {
  /** Estável entre reaberturas da revisão: é por ela que a decisão salva volta para a mesma linha. */
  chave: string;
  titulo: string;
  texto: string;
  /** Linha que costuma poder ser usada (medida objetiva). Texto livre, observações e interpretações começam desligados. */
  usarPadrao: boolean;
}

export interface LinhaRevisada {
  chave: string;
  titulo: string;
  /** O que o cliente lê e o que entra no histórico: a cópia confirmada (e editada) pelo profissional. */
  texto: string;
  /** O texto proposto pelo exame quando a revisão foi feita; serve para saber se foi editado e se o exame mudou depois. */
  original: string;
  usar: boolean;
  laudo: boolean;
  historico: boolean;
  /** Quando a linha entrou na avaliação (histórico clínico). Nunca é desfeito: o app só acrescenta, não reescreve a avaliação. */
  levadoEm: string | null;
}

export interface RevisaoDoExame {
  v: 1;
  por: string;
  em: string;
  linhas: LinhaRevisada[];
}

export interface LinhaEmRevisao extends LinhaRevisada {
  /** O texto que o exame propõe hoje para esta linha; null quando o exame não a propõe mais. */
  proposto: string | null;
  /** O exame propõe hoje um texto diferente do que foi proposto na revisão (o exame foi recalculado depois). */
  mudou: boolean;
  /** A linha está salva na revisão, mas o exame não a propõe mais. */
  ausente: boolean;
}

export interface ResumoDaRevisao {
  laudo: number;
  historico: number;
  /** Linhas que não vão para o laudo nem para o histórico. */
  soRegistro: number;
  /** Linhas do histórico que ainda não entraram na avaliação. */
  historicoPendentes: number;
}

// ───────── Texto ─────────

function ehObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function limpo(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

export function slug(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

function primeiraMaiuscula(texto: string): string {
  return texto ? texto.charAt(0).toUpperCase() + texto.slice(1) : texto;
}

// Números saem com vírgula, como o cliente lê no laudo e o profissional no histórico.
function comUnidade(c: CampoExame, v: unknown): string {
  const unidade = c.unidade && c.tipo === 'number' ? ` ${c.unidade}` : '';
  const texto = String(v).trim();
  return `${c.tipo === 'number' ? texto.replace('.', ',') : texto}${unidade}`;
}

function preenchido(v: unknown): boolean {
  return v !== undefined && v !== null && String(v).trim() !== '';
}

/** Chaves repetidas ganham sufixo, para duas linhas parecidas não virarem a mesma decisão. */
function chavesUnicas(linhas: LinhaProposta[]): LinhaProposta[] {
  const usadas = new Map<string, number>();
  return linhas.map((l) => {
    const n = (usadas.get(l.chave) ?? 0) + 1;
    usadas.set(l.chave, n);
    return n === 1 ? l : { ...l, chave: `${l.chave}-${n}` };
  });
}

// ───────── Linhas que cada exame propõe para a revisão ─────────

export interface ExameParaLinhas {
  tipo: string;
  dados: Record<string, unknown> | null;
  resumo: string | null;
}

function linhasPorCampo(tipo: string, dados: Record<string, unknown>): LinhaProposta[] {
  const t = tipoExame(tipo);
  if (!t) return [];
  const linhas: LinhaProposta[] = [];
  for (const c of t.campos) {
    const v = dados[c.key];
    if (!preenchido(v)) continue;
    linhas.push({
      chave: `campo:${c.key}`,
      titulo: c.label,
      texto: comUnidade(c, v),
      usarPadrao: c.tipo === 'number' || c.tipo === 'select',
    });
  }
  return linhas;
}

function linhasDaBioimpedancia(dados: Record<string, unknown>): LinhaProposta[] {
  const t = tipoExame('bioimpedancia');
  if (!t) return [];
  const linhas: LinhaProposta[] = [];
  for (const g of gruposDoExame(t)) {
    const preenchidos = g.campos.filter((c) => preenchido(dados[c.key]));
    if (!preenchidos.length) continue;
    const soTexto = preenchidos.every((c) => c.tipo === 'text' || c.tipo === 'textarea');
    const partes = soTexto
      ? preenchidos.map((c) => comUnidade(c, dados[c.key]))
      : preenchidos.map((c) => `${c.label.toLowerCase()} ${comUnidade(c, dados[c.key])}`);
    linhas.push({
      chave: `grupo:${slug(g.grupo)}`,
      titulo: g.grupo,
      texto: partes.join(' · '),
      usarPadrao: !soTexto,
    });
  }
  return linhas;
}

// "Dinamometria (joelho); extensão D 28,4 / E 27,1 kgf (simetria 95%); razão I/Q: D 60%, E 62%" → uma linha por parte.
// Várias regiões vêm separadas por " | ".
function linhasDoResumoDaDinamometria(resumo: string): LinhaProposta[] {
  const linhas: LinhaProposta[] = [];
  for (const bloco of resumo.split(' | ')) {
    const partes = bloco.split('; ').map((p) => p.trim()).filter(Boolean);
    if (!partes.length) continue;
    const cabecalho = /^Dinamometria \((.+)\)$/.exec(partes[0]);
    const regiao = cabecalho ? primeiraMaiuscula(cabecalho[1]) : 'Dinamometria';
    const corpo = cabecalho ? partes.slice(1) : partes;
    for (const parte of corpo) {
      const corte = parte.search(/[:\d]/);
      const prefixo = corte > 0 ? parte.slice(0, corte) : parte;
      linhas.push({
        chave: `forca:${slug(regiao)}:${slug(prefixo) || 'linha'}`,
        titulo: regiao,
        texto: parte,
        usarPadrao: true,
      });
    }
  }
  return linhas;
}

function linhaDeTexto(chave: string, titulo: string, texto: unknown, usarPadrao: boolean): LinhaProposta[] {
  const t = limpo(texto);
  return t ? [{ chave, titulo, texto: t, usarPadrao }] : [];
}

/** As linhas que o exame oferece para a revisão, com a decisão inicial sugerida. */
export function linhasDoExame(e: ExameParaLinhas): LinhaProposta[] {
  const dados = e.dados ?? {};
  const t = tipoExame(e.tipo);
  let linhas: LinhaProposta[];

  if (e.tipo === 'bioimpedancia') {
    linhas = linhasDaBioimpedancia(dados);
  } else if (e.tipo === 'dinamometria' && ehObjeto(dados.analise) && limpo(e.resumo)) {
    linhas = [
      ...linhasDoResumoDaDinamometria(limpo(e.resumo)),
      ...linhaDeTexto('interpretacao', 'Interpretação do laudo', dados.resultado, false),
      ...linhaDeTexto('observacoes', 'Observações', dados.observacoes, false),
    ];
  } else if (e.tipo === 'eletromiografia' && t?.resumoDeDados?.(dados)) {
    linhas = [
      ...linhaDeTexto('medicao', 'Medição', resumoCurto(e.tipo, dados), true),
      ...linhaDeTexto('interpretacao', 'Texto do laudo', dados.resultado, false),
      ...linhaDeTexto('observacoes', 'Observações', dados.observacoes, false),
    ];
  } else if (t) {
    linhas = linhasPorCampo(e.tipo, dados);
  } else {
    linhas = linhaDeTexto('resumo', 'Resumo', e.resumo, false);
  }

  if (!linhas.length) linhas = linhaDeTexto('resumo', 'Resumo', e.resumo, false);
  return chavesUnicas(linhas);
}

/** Linhas da análise em vídeo, a partir do texto que a nota do prontuário guarda ("• Título: valores"). Nenhuma começa ligada: são hipóteses. */
export function linhasDaNotaDeVideo(descricao: string | null | undefined): LinhaProposta[] {
  const linhas: LinhaProposta[] = [];
  for (const bruta of (descricao ?? '').split('\n')) {
    const linha = bruta.trim();
    if (!linha) continue;
    if (!linha.startsWith('•')) {
      linhas.push({ chave: 'metodo', titulo: 'Como foi feita', texto: linha, usarPadrao: false });
      continue;
    }
    const corpo = linha.replace(/^•\s*/, '');
    const corte = corpo.indexOf(': ');
    const titulo = corte > 0 ? corpo.slice(0, corte).trim() : 'Medida';
    const texto = corte > 0 ? corpo.slice(corte + 2).trim() : corpo;
    if (!texto) continue;
    linhas.push({ chave: `medida:${slug(titulo) || 'linha'}`, titulo, texto, usarPadrao: false });
  }
  return chavesUnicas(linhas);
}

// ───────── Revisão salva ─────────

/** Lê a revisão guardada no banco com cuidado: o JSON pode estar incompleto ou ser de outra versão. Só devolve null quando não há revisão. */
export function lerRevisao(valor: unknown): RevisaoDoExame | null {
  if (!ehObjeto(valor)) return null;
  const brutas = Array.isArray(valor.linhas) ? valor.linhas : [];
  const linhas: LinhaRevisada[] = [];
  for (const b of brutas) {
    if (!ehObjeto(b) || typeof b.chave !== 'string' || !b.chave) continue;
    const texto = typeof b.texto === 'string' ? b.texto : '';
    linhas.push({
      chave: b.chave,
      titulo: typeof b.titulo === 'string' ? b.titulo : '',
      texto,
      original: typeof b.original === 'string' ? b.original : texto,
      usar: b.usar === true,
      laudo: b.laudo === true,
      historico: b.historico === true,
      levadoEm: typeof b.levadoEm === 'string' && b.levadoEm ? b.levadoEm : null,
    });
  }
  return { v: 1, por: typeof valor.por === 'string' ? valor.por : '', em: typeof valor.em === 'string' ? valor.em : '', linhas };
}

/** Junta o que o exame propõe hoje com a decisão salva (se houver), na ordem do exame; linhas salvas que o exame não propõe mais vão ao fim. */
export function montarLinhas(propostas: LinhaProposta[], salva: RevisaoDoExame | null): LinhaEmRevisao[] {
  const guardadas = new Map((salva?.linhas ?? []).map((l) => [l.chave, l]));
  const vistas = new Set<string>();
  const linhas: LinhaEmRevisao[] = propostas.map((p) => {
    vistas.add(p.chave);
    const g = guardadas.get(p.chave);
    if (!g) {
      return {
        chave: p.chave, titulo: p.titulo, texto: p.texto, original: p.texto,
        usar: p.usarPadrao, laudo: true, historico: true, levadoEm: null, proposto: p.texto, mudou: false, ausente: false,
      };
    }
    return { ...g, titulo: g.titulo || p.titulo, proposto: p.texto, mudou: g.original !== p.texto, ausente: false };
  });
  for (const g of salva?.linhas ?? []) {
    if (!vistas.has(g.chave)) linhas.push({ ...g, proposto: null, mudou: false, ausente: true });
  }
  return linhas;
}

function temTexto(l: Pick<LinhaRevisada, 'texto'>): boolean {
  return l.texto.trim() !== '';
}

export function vaiParaOLaudo(l: LinhaRevisada): boolean {
  return l.usar && l.laudo && temTexto(l);
}

export function vaiParaOHistorico(l: LinhaRevisada): boolean {
  return l.usar && l.historico && temTexto(l);
}

export function resumoDaRevisao(linhas: LinhaRevisada[]): ResumoDaRevisao {
  let laudo = 0;
  let historico = 0;
  let soRegistro = 0;
  let historicoPendentes = 0;
  for (const l of linhas) {
    const noLaudo = vaiParaOLaudo(l);
    const noHistorico = vaiParaOHistorico(l);
    if (noLaudo) laudo += 1;
    if (noHistorico) historico += 1;
    if (noHistorico && !l.levadoEm) historicoPendentes += 1;
    if (!noLaudo && !noHistorico) soRegistro += 1;
  }
  return { laudo, historico, soRegistro, historicoPendentes };
}

/** As três frases do quadro "Levar o que foi confirmado". */
export function frasesDoResumo(r: ResumoDaRevisao): { laudo: string; historico: string; soRegistro: string } {
  const vai = (n: number, destino: string) => (n === 0 ? `Nenhuma linha vai para ${destino}` : n === 1 ? `1 linha vai para ${destino}` : `${n} linhas vão para ${destino}`);
  return {
    laudo: vai(r.laudo, 'o laudo do cliente'),
    historico: vai(r.historico, 'o histórico clínico'),
    soRegistro: r.soRegistro === 0 ? 'Nenhuma linha fica só no seu registro' : r.soRegistro === 1 ? '1 linha fica só no seu registro' : `${r.soRegistro} linhas ficam só no seu registro`,
  };
}

/** As linhas do histórico que ainda não entraram na avaliação. */
export function linhasParaLevar(linhas: LinhaRevisada[]): LinhaRevisada[] {
  return linhas.filter((l) => vaiParaOHistorico(l) && !l.levadoEm);
}

/** O que vai para o banco: só os campos da revisão, sem as marcas que a tela usa. */
export function paraGravar(linhas: LinhaEmRevisao[], por: string, agora: Date = new Date()): RevisaoDoExame {
  return {
    v: 1,
    por,
    em: agora.toISOString(),
    linhas: linhas.map((l) => ({
      chave: l.chave, titulo: l.titulo, texto: l.texto.trim(), original: l.original,
      usar: l.usar, laudo: l.laudo, historico: l.historico, levadoEm: l.levadoEm,
    })),
  };
}

/** Mesma regra do banco (função exames_liberados_do_cliente): do que foi revisado, o cliente lê só as linhas usadas E levadas ao laudo. */
export function linhasDoCliente(revisao: unknown): { titulo: string; texto: string }[] {
  const r = lerRevisao(revisao);
  if (!r) return [];
  return r.linhas.filter(vaiParaOLaudo).map((l) => ({ titulo: l.titulo, texto: l.texto.trim() }));
}

// ───────── Datas e frase do histórico ─────────

/** "2026-12-02" ou "2026-12-02T10:00:00Z" → "02/12/2026" (a data do exame não desloca o dia pelo fuso). */
export function dataCurta(valor: string): string {
  const puro = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor.trim());
  if (puro) return `${puro[3]}/${puro[2]}/${puro[1]}`;
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
}

/** A linha que entra na seção "Achados de exames" da avaliação. Sem quebra de linha: a avaliação separa os achados por linha e evita repetir a mesma. */
export function linhaParaOHistorico(o: { exame: string; data: string; titulo: string; texto: string }): string {
  const data = dataCurta(o.data);
  const corpo = o.texto.replace(/\s*\n+\s*/g, ' ').trim();
  const titulo = o.titulo.trim();
  const achado = titulo && titulo.toLowerCase() !== o.exame.toLowerCase() ? `${titulo}: ${corpo}` : corpo;
  return `• ${o.exame}${data ? ` (${data})` : ''} · ${achado}`;
}

// ───────── Lista do cartão ─────────

export type TomDoSelo = 'espera' | 'ok' | 'aviso' | 'neutro';

export interface Selo {
  id: 'aguardando' | 'laudo' | 'historico' | 'historico_pendente' | 'so_registro' | 'sem_laudo';
  rotulo: string;
  tom: TomDoSelo;
  detalhe?: string;
}

const SELO_AGUARDANDO: Selo = { id: 'aguardando', rotulo: 'Aguardando sua revisão', tom: 'espera' };

/** Selos de um exame presencial ou de uma análise em vídeo, conforme a revisão e a liberação. */
export function selosDoExame(e: { revisao: unknown; liberadoInteiro: boolean }): Selo[] {
  const revisao = lerRevisao(e.revisao);
  if (!revisao) {
    if (e.liberadoInteiro) {
      return [{ id: 'laudo', rotulo: 'No laudo do cliente', tom: 'ok', detalhe: 'O cliente vê o exame inteiro: ele foi liberado antes da revisão por linha. Revise para escolher o que ele vê.' }];
    }
    return [SELO_AGUARDANDO];
  }
  const r = resumoDaRevisao(revisao.linhas);
  const selos: Selo[] = [];
  if (r.laudo > 0) selos.push({ id: 'laudo', rotulo: 'No laudo do cliente', tom: 'ok' });
  if (r.historico - r.historicoPendentes > 0) selos.push({ id: 'historico', rotulo: 'No histórico clínico', tom: 'ok' });
  if (r.historicoPendentes > 0) selos.push({ id: 'historico_pendente', rotulo: 'Histórico: falta levar', tom: 'aviso', detalhe: 'Linhas confirmadas para o histórico que ainda não entraram na avaliação.' });
  if (!selos.length) selos.push({ id: 'so_registro', rotulo: 'Só no seu registro', tom: 'neutro' });
  return selos;
}

/** Selos de uma avaliação postural (a revisão dela continua sendo o laudo por região). */
export function selosDaAvaliacaoPostural(a: Avaliacao): Selo[] {
  const situacao = situacaoDoLaudo(a.laudo);
  const selos: Selo[] = [];
  if (situacao === 'liberado') selos.push({ id: 'laudo', rotulo: 'No laudo do cliente', tom: 'ok' });
  else if (situacao === 'em_revisao') selos.push(SELO_AGUARDANDO);
  else selos.push({ id: 'sem_laudo', rotulo: 'Sem laudo ainda', tom: 'neutro' });
  const revisao = a.laudo?.dados.revisao as RevisaoDoLaudo | undefined;
  if (revisao && resumoDaRevisaoSalva(revisao).naAvaliacao > 0) selos.push({ id: 'historico', rotulo: 'No histórico clínico', tom: 'ok' });
  return selos;
}

export type CategoriaDoExame = 'biofotogrametria' | 'video' | 'dinamometria' | 'eletromiografia' | 'bioimpedancia' | 'pisada_e_baropodometria' | 'outro';

export const ROTULO_DA_CATEGORIA: Record<CategoriaDoExame, string> = {
  biofotogrametria: 'Biofotogrametria',
  video: 'Vídeo',
  dinamometria: 'Dinamometria',
  eletromiografia: 'Eletromiografia',
  bioimpedancia: 'Bioimpedância',
  pisada_e_baropodometria: 'Pisada e baropodometria',
  outro: 'Outros',
};

export function categoriaDoTipo(tipo: string): CategoriaDoExame {
  if (tipo === 'dinamometria' || tipo === 'eletromiografia' || tipo === 'bioimpedancia') return tipo;
  if (tipo === 'teste_pisada' || tipo === 'baropodometria') return 'pisada_e_baropodometria';
  return 'outro';
}

export interface ItemDoHub {
  /** Única na lista: origem + id. */
  chave: string;
  origem: 'exame' | 'video' | 'postural';
  id: string;
  categoria: CategoriaDoExame;
  titulo: string;
  /** "aaaa-mm-dd" para mostrar e ordenar; o criadoEm desempata. */
  data: string;
  criadoEm: string;
  resumo: string;
  selos: Selo[];
  aguardando: boolean;
  /** Quem registrou. Só o autor revisa, exclui ou muda; os colegas da clínica apenas leem. */
  autorId: string | null;
}

export interface ExamePresencialDoHub {
  id: string;
  tipo: string;
  data_exame: string;
  created_at: string;
  dados: Record<string, unknown> | null;
  resumo: string | null;
  visivel_paciente: boolean;
  revisao: unknown;
  terapeuta_id?: string | null;
}

export interface NotaDeVideoDoHub {
  id: string;
  titulo: string | null;
  descricao: string | null;
  created_at: string;
  dados_extras: Record<string, unknown> | null;
  terapeuta_id?: string | null;
}

function dataISOLocal(valor: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(valor.trim())) return valor.trim();
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

export function itemDoExame(e: ExamePresencialDoHub): ItemDoHub {
  const t = tipoExame(e.tipo);
  const selos = selosDoExame({ revisao: e.revisao, liberadoInteiro: e.visivel_paciente });
  const resumo = (e.dados ? resumoCurto(e.tipo, e.dados) : '') || e.resumo || '';
  return {
    chave: `exame:${e.id}`, origem: 'exame', id: e.id, categoria: categoriaDoTipo(e.tipo),
    titulo: t?.nome ?? 'Exame', data: dataISOLocal(e.data_exame) || dataISOLocal(e.created_at), criadoEm: e.created_at,
    resumo, selos, aguardando: selos.some((s) => s.id === 'aguardando'), autorId: e.terapeuta_id ?? null,
  };
}

const METODOS_DE_VIDEO = ['video_gesto', 'video_ponto_a_ponto'];

export function ehNotaDeVideo(n: { dados_extras: Record<string, unknown> | null }): boolean {
  const metodo = n.dados_extras?.metodo;
  return typeof metodo === 'string' && METODOS_DE_VIDEO.includes(metodo);
}

export function itemDaNotaDeVideo(n: NotaDeVideoDoHub): ItemDoHub {
  const selos = selosDoExame({ revisao: n.dados_extras?.revisao, liberadoInteiro: false });
  const nome = (n.titulo ?? '').replace(/^Análise angular\s*[—-]\s*/i, '').trim();
  const primeira = linhasDaNotaDeVideo(n.descricao).find((l) => l.chave !== 'metodo');
  const resumo = [nome ? primeiraMaiuscula(nome) : '', primeira ? `${primeira.titulo}: ${primeira.texto}` : ''].filter(Boolean).join(' · ');
  return {
    chave: `video:${n.id}`, origem: 'video', id: n.id, categoria: 'video', titulo: 'Análise em vídeo',
    data: dataISOLocal(n.created_at), criadoEm: n.created_at, resumo, selos, aguardando: selos.some((s) => s.id === 'aguardando'),
    autorId: n.terapeuta_id ?? null,
  };
}

export function itemDaAvaliacaoPostural(a: Avaliacao): ItemDoHub {
  const r = resumoDaAvaliacao(a);
  const selos = selosDaAvaliacaoPostural(a);
  const partes = [`${r.posicoes} ${r.posicoes === 1 ? 'posição' : 'posições'}`, `${r.fotos} ${r.fotos === 1 ? 'foto' : 'fotos'}`];
  return {
    chave: `postural:${a.id}`, origem: 'postural', id: a.id, categoria: 'biofotogrametria', titulo: 'Biofotogrametria',
    data: dataISOLocal(a.quando), criadoEm: a.quando, resumo: partes.join(' · '), selos, aguardando: selos.some((s) => s.id === 'aguardando'),
    autorId: a.laudo?.autorId ?? null,
  };
}

/** Mais recentes primeiro; no mesmo dia, o registrado por último. */
export function ordenarItens(itens: ItemDoHub[]): ItemDoHub[] {
  return [...itens].sort((a, b) => (a.data === b.data ? b.criadoEm.localeCompare(a.criadoEm) : b.data.localeCompare(a.data)));
}

export type FiltroDoHub = 'todos' | 'aguardando' | CategoriaDoExame;

export function filtrarItens(itens: ItemDoHub[], filtro: FiltroDoHub): ItemDoHub[] {
  if (filtro === 'todos') return itens;
  if (filtro === 'aguardando') return itens.filter((i) => i.aguardando);
  return itens.filter((i) => i.categoria === filtro);
}

/** Os filtros que fazem sentido para esta lista: "Todos", "Aguardando revisão" (com a contagem) e só os tipos que existem. */
export function filtrosDoHub(itens: ItemDoHub[]): { id: FiltroDoHub; rotulo: string; quantos: number }[] {
  const filtros: { id: FiltroDoHub; rotulo: string; quantos: number }[] = [{ id: 'todos', rotulo: 'Todos', quantos: itens.length }];
  const aguardando = itens.filter((i) => i.aguardando).length;
  if (aguardando > 0) filtros.push({ id: 'aguardando', rotulo: 'Aguardando revisão', quantos: aguardando });
  for (const categoria of Object.keys(ROTULO_DA_CATEGORIA) as CategoriaDoExame[]) {
    const quantos = itens.filter((i) => i.categoria === categoria).length;
    if (quantos > 0) filtros.push({ id: categoria, rotulo: ROTULO_DA_CATEGORIA[categoria], quantos });
  }
  return filtros;
}

/** As linhas de um exame presencial já com a decisão salva (se houver). */
export function linhasEmRevisaoDoExame(e: ExamePresencialDoHub): LinhaEmRevisao[] {
  return montarLinhas(linhasDoExame({ tipo: e.tipo, dados: e.dados, resumo: e.resumo }), lerRevisao(e.revisao));
}

/** As linhas de uma análise em vídeo já com a decisão salva (se houver). */
export function linhasEmRevisaoDaNotaDeVideo(n: NotaDeVideoDoHub): LinhaEmRevisao[] {
  return montarLinhas(linhasDaNotaDeVideo(n.descricao), lerRevisao(n.dados_extras?.revisao));
}

// ───────── Adicionar exame ─────────

export interface OpcaoDeExame {
  id: string;
  nome: string;
  ajuda: string;
  /** Abre a ferramenta própria, com o cliente já escolhido; ou o formulário simples da própria tela. */
  destino: { tipo: 'rota'; caminho: (pacienteId: string) => string } | { tipo: 'formulario'; exames: string[] };
}

const enc = encodeURIComponent;

export const OPCOES_DE_EXAME: OpcaoDeExame[] = [
  { id: 'biofotogrametria', nome: 'Biofotogrametria', ajuda: 'Postura em foto: ângulos e laudo por região', destino: { tipo: 'rota', caminho: (p) => `/analise-angular?paciente=${enc(p)}` } },
  { id: 'video', nome: 'Vídeo', ajuda: 'Marcha e gestos analisados por vídeo', destino: { tipo: 'rota', caminho: (p) => `/analise-angular?paciente=${enc(p)}&modo=marcha` } },
  { id: 'dinamometria', nome: 'Dinamometria', ajuda: 'Força muscular: importar o arquivo do dinamômetro', destino: { tipo: 'rota', caminho: (p) => `/pacientes/${enc(p)}/dinamometria` } },
  { id: 'eletromiografia', nome: 'Eletromiografia', ajuda: 'Atividade do músculo com o sensor sem fio', destino: { tipo: 'rota', caminho: (p) => `/eletromiografia?paciente=${enc(p)}` } },
  { id: 'bioimpedancia', nome: 'Bioimpedância', ajuda: 'Composição corporal: preencher ou ler pela foto do aparelho', destino: { tipo: 'formulario', exames: ['bioimpedancia'] } },
  { id: 'pisada', nome: 'Pisada e baropodometria', ajuda: 'Tipo de pisada, arco plantar e pressão plantar', destino: { tipo: 'formulario', exames: ['teste_pisada', 'baropodometria'] } },
];

/** Para colar o texto de um laudo feito em outro aparelho (dinamometria e eletromiografia); as ferramentas próprias ficam nas opções acima. */
export const EXAMES_PARA_COLAR_TEXTO = ['dinamometria', 'eletromiografia'];

// ───────── O que o cliente vê ─────────

export interface ExameLiberadoDoCliente {
  /** Única na lista: origem + id. */
  chave: string;
  origem: 'exame' | 'nota';
  id: string;
  tipo: string;
  titulo: string;
  /** "aaaa-mm-dd" */
  data: string;
  linhas: { titulo: string; texto: string }[];
}

/** O nome do exame como o cliente o lê. */
export function tituloDoExameParaOCliente(tipo: string): string {
  if (tipo === 'video') return 'Análise em vídeo';
  return tipoExame(tipo)?.nome ?? 'Exame';
}

/** Do mais recente para o mais antigo; no mesmo dia, pela ordem do id (a mesma do banco). */
export function ordenarLiberados(itens: ExameLiberadoDoCliente[]): ExameLiberadoDoCliente[] {
  return [...itens].sort((a, b) => (a.data === b.data ? a.id.localeCompare(b.id) : b.data.localeCompare(a.data)));
}

function exameLiberado(origem: 'exame' | 'nota', id: string, tipo: string, data: string, revisao: unknown): ExameLiberadoDoCliente | null {
  const linhas = linhasDoCliente(revisao);
  if (linhas.length === 0) return null;
  return { chave: `${origem}:${id}`, origem, id, tipo, titulo: tituloDoExameParaOCliente(tipo), data, linhas };
}

/**
 * O que o cliente lê dos exames revisados, calculado com os dados do profissional: a mesma regra da função exames_liberados_do_cliente do banco
 * (só exame revisado, só as linhas levadas ao laudo). Serve ao espelho do portal, que mostra ao profissional o que o cliente vê.
 */
export function examesLiberadosDoCliente(presenciais: ExamePresencialDoHub[], videos: NotaDeVideoDoHub[]): ExameLiberadoDoCliente[] {
  const itens: ExameLiberadoDoCliente[] = [];
  for (const e of presenciais) {
    const x = exameLiberado('exame', e.id, e.tipo, dataISOLocal(e.data_exame) || dataISOLocal(e.created_at), e.revisao);
    if (x) itens.push(x);
  }
  for (const n of videos) {
    const x = exameLiberado('nota', n.id, 'video', dataISOLocal(n.created_at), n.dados_extras?.revisao);
    if (x) itens.push(x);
  }
  return ordenarLiberados(itens);
}

/** Lê uma linha devolvida pela função do banco; o que vier torto é descartado. */
export function exameLiberadoDaLinhaDoBanco(valor: unknown): ExameLiberadoDoCliente | null {
  if (!ehObjeto(valor) || typeof valor.id !== 'string' || typeof valor.tipo !== 'string') return null;
  const linhas = (Array.isArray(valor.linhas) ? valor.linhas : []).flatMap((l): { titulo: string; texto: string }[] => {
    if (!ehObjeto(l) || typeof l.texto !== 'string' || l.texto.trim() === '') return [];
    return [{ titulo: typeof l.titulo === 'string' ? l.titulo : '', texto: l.texto.trim() }];
  });
  if (linhas.length === 0) return null;
  const origem = valor.origem === 'nota' ? 'nota' : 'exame';
  return {
    chave: `${origem}:${valor.id}`, origem, id: valor.id, tipo: valor.tipo, titulo: tituloDoExameParaOCliente(valor.tipo),
    data: typeof valor.data_exame === 'string' ? dataISOLocal(valor.data_exame) : '', linhas,
  };
}

/** "2 resultados confirmados pelo seu profissional" */
export function frasesDosResultados(n: number): string {
  return n === 1 ? '1 resultado confirmado pelo seu profissional' : `${n} resultados confirmados pelo seu profissional`;
}
