import type { ContextoDesenho, ItemDesenho, TextoDaEtiqueta } from './desenho';
import { larguraDoTexto, rotuloValor } from './estilo';
import { ETIQUETAS_DA_MEDIDA, estaAlinhada, palavraDoSentido, type AncoraDaEtiqueta } from './leituraDasMedidas';
import { encontroCabecaOmbros, type Medida, type OlharPara, type Ponto, type UnidadeResultado, type Vista } from './medidas';
import type { LadoPerfil } from './tiposSessao';

/*
 * Etiquetas da foto: cada medida ganha uma caixa escura nas margens, com o nome da região, o número e a palavra do lado, ligada por uma linha ao
 * ponto da foto. Tamanhos em "pixels do desenho aprovado" (quadro de 390 px de largura), convertidos para a foto por `unidadeDaEtiqueta`, então
 * a etiqueta sai com a mesma proporção na tela, no PDF e no PNG.
 */

export type LadoDaEtiqueta = 'esq' | 'dir';

export interface PedidoDeEtiqueta {
  /** Medida de origem: é por ela que a medida ativa destaca as etiquetas. */
  grupo: string;
  nome: string;
  valor: string;
  sentido?: string;
  /** Ponto da foto onde a linha termina. */
  ancora: Ponto;
  /** Linhas de nível: a linha toca a ponta do lado em que a etiqueta ficar, e não o meio da reta. */
  pontas?: [Ponto, Ponto];
  /** Lado já decidido (perfil); sem ele vale o lado da âncora em relação ao eixo do corpo. */
  lado?: LadoDaEtiqueta;
}

export interface ResultadoDaEtiqueta {
  id: string;
  medidaId: string;
  valor: number;
  unidade: UnidadeResultado;
  texto: string;
  sentido?: string;
  ponto?: number;
}

const LARGURA_DO_QUADRO = 390;
const LARGURA_MAXIMA = { frente: 118, perfil: 150 };
const LARGURA_MINIMA = 62;
const FONTE_NOME = 9;
const FONTE_VALOR = 12.5;
const FONTE_SENTIDO = 9.5;
const ALTURA_DE_2_LINHAS = 33;
const ALTURA_DE_3_LINHAS = 46;
const BORDA_DA_FOTO = 6;
const VAO = 4;
const MARGEM_INTERNA = 7;
const ESPACO_ANTES_DA_PALAVRA = 5;
const FONTE_MINIMA = 0.62;

const COR = {
  fundo: 'rgba(13,22,32,0.88)', borda: 'rgba(255,255,255,0.3)', guia: 'rgba(255,255,255,0.8)',
  nome: '#aebccb', valor: '#ffffff', sentido: '#d3dce6',
  seloFundo: 'rgba(13,22,32,0.85)', seloBorda: 'rgba(255,255,255,0.5)', seloLegenda: '#cbd5e1',
};

/** Pixels da foto por pixel do desenho aprovado: acompanha o tamanho do rótulo escolhido no estilo. */
export const unidadeDaEtiqueta = (c: ContextoDesenho) => c.k * (c.estilo.tamanhoRotulo / 40) * (1000 / LARGURA_DO_QUADRO);

const meio = (a: Ponto, b: Ponto): Ponto => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

function pontoDaAncora(ancora: AncoraDaEtiqueta, p: Ponto[]): Ponto | null {
  if (typeof ancora === 'number') return p[ancora] ?? null;
  if (ancora === 'encontro') return encontroCabecaOmbros(p)?.encontro ?? (p.length >= 4 ? meio(p[2], p[3]) : null);
  if (ancora === 'media') return p.length ? { x: p.reduce((s, q) => s + q.x, 0) / p.length, y: p.reduce((s, q) => s + q.y, 0) / p.length } : null;
  if (!p.length) return null;
  return p.length >= 2 ? meio(p[0], p[1]) : p[0];
}

/** Perfil: de que lado da imagem ficam as costas (e a frente) de quem olha para `olhaPara`. */
function ladoDaFace(face: 'costas' | 'frente', olhaPara: OlharPara | undefined): LadoDaEtiqueta | undefined {
  if (!olhaPara) return undefined;
  return (face === 'costas') === (olhaPara === 'direita') ? 'esq' : 'dir';
}

/**
 * Os pedidos de etiqueta de uma medida completa, com o texto já pronto. `resultados` são os da medida (o principal e os extras).
 * Medida que não tem etiqueta na tabela (fio de prumo, ferramentas) não gera pedido.
 */
export function pedidosDaMedida(m: Medida, p: Ponto[], resultados: ResultadoDaEtiqueta[], o: { casas: 0 | 1; vista: Vista; olhaPara?: OlharPara }): PedidoDeEtiqueta[] {
  const pedidos: PedidoDeEtiqueta[] = [];
  const formatar = (r: ResultadoDaEtiqueta) => rotuloValor(Math.abs(r.valor), r.unidade, o.casas);
  for (const e of ETIQUETAS_DA_MEDIDA[m.id] ?? []) {
    const rs = (e.resultados ?? [m.id]).map((id) => resultados.find((r) => r.id === id));
    if (rs.some((r) => !r)) continue;
    const [r0, r1] = rs as ResultadoDaEtiqueta[];
    const ancora = pontoDaAncora(e.ancora, p);
    if (!ancora) continue;
    let valor: string;
    let sentido: string | undefined;
    if (r1) {
      valor = `D ${formatar(r0)} · E ${formatar(r1)}`;
      if (estaAlinhada(r0.id, r0.valor, r0.unidade) && estaAlinhada(r1.id, r1.valor, r1.unidade)) sentido = 'alinhado';
    } else {
      valor = formatar(r0);
      // Com escala marcada, a diferença em cm vai antes do ângulo, como no rótulo de antes.
      const emCm = r0.id === m.id && r0.unidade !== 'cm' ? resultados.find((r) => r.medidaId === m.id && r.unidade === 'cm' && r.ponto === undefined) : undefined;
      if (emCm) valor = `${formatar(emCm)} · ${valor}`;
      sentido = palavraDoSentido(r0);
    }
    pedidos.push({
      grupo: m.id, nome: e.nome, valor, sentido, ancora,
      ...(e.ancora === 'extremo' && p.length >= 2 ? { pontas: [p[0], p[1]] as [Ponto, Ponto] } : {}),
      ...(o.vista === 'perfil' && e.face ? { lado: ladoDaFace(e.face, o.olhaPara) } : {}),
    });
  }
  return pedidos;
}

interface EtiquetaMedida extends PedidoDeEtiqueta {
  lado: LadoDaEtiqueta;
  largura: number;
  altura: number;
  tresLinhas: boolean;
  fonteNome: number;
  fonteValor: number;
  fonteSentido: number;
  larguraDoValor: number;
  y: number;
  yDesejado: number;
}

/** Tamanho da caixa: duas linhas (nome; número e palavra do lado) e, se não couber na largura máxima, a palavra do lado numa terceira. */
function medir(p: PedidoDeEtiqueta, u: number, larguraMaxima: number): Omit<EtiquetaMedida, 'lado' | 'y' | 'yDesejado'> {
  const margens = 2 * MARGEM_INTERNA * u;
  let fator = 1;
  const larguras = () => ({
    nome: larguraDoTexto(p.nome, FONTE_NOME * u * fator),
    valor: larguraDoTexto(p.valor, FONTE_VALOR * u * fator),
    sentido: p.sentido ? larguraDoTexto(p.sentido, FONTE_SENTIDO * u * fator) : 0,
  });
  let l = larguras();
  let tresLinhas = false;
  let largura = Math.max(l.nome, l.valor + (p.sentido ? ESPACO_ANTES_DA_PALAVRA * u + l.sentido : 0)) + margens;
  if (largura > larguraMaxima) {
    tresLinhas = !!p.sentido;
    largura = Math.max(l.nome, l.valor, l.sentido) + margens;
    if (largura > larguraMaxima) {
      fator = Math.max(FONTE_MINIMA, (larguraMaxima - margens) / (largura - margens));
      l = larguras();
      largura = larguraMaxima;
    }
  }
  return {
    ...p, largura: Math.max(largura, LARGURA_MINIMA * u), altura: (tresLinhas ? ALTURA_DE_3_LINHAS : ALTURA_DE_2_LINHAS) * u, tresLinhas,
    fonteNome: FONTE_NOME * u * fator, fonteValor: FONTE_VALOR * u * fator, fonteSentido: FONTE_SENTIDO * u * fator, larguraDoValor: l.valor,
  };
}

/** Empilha as caixas de uma coluna sem sobrepor: cada uma o mais perto possível da altura do seu ponto, com um vão entre elas. */
function empilhar(coluna: EtiquetaMedida[], topo: number, base: number, vao: number): void {
  const ordem = [...coluna].sort((a, b) => a.yDesejado - b.yDesejado);
  const colocar = (v: number) => {
    let limite = topo;
    for (const ch of ordem) { ch.y = Math.max(ch.yDesejado, limite); limite = ch.y + ch.altura + v; }
    let teto = base;
    for (let i = ordem.length - 1; i >= 0; i--) {
      if (ordem[i].y + ordem[i].altura > teto) ordem[i].y = teto - ordem[i].altura;
      teto = ordem[i].y - v;
    }
  };
  colocar(vao);
  if (ordem.length > 1 && ordem[0].y < topo) {
    const soma = ordem.reduce((s, ch) => s + ch.altura, 0);
    colocar(Math.max(0, (base - topo - soma) / (ordem.length - 1)));
  }
  for (const ch of ordem) ch.y = Math.max(ch.y, 0);
}

export interface OpcoesDeEtiquetas {
  vista: Vista;
  /** x do eixo do corpo: as âncoras de um lado e do outro dele vão para colunas diferentes. */
  eixoX: number;
}

/**
 * Posiciona as etiquetas nas duas margens da foto. O lado vem da âncora (esquerda ou direita do eixo do corpo) ou do pedido (perfil); o que está
 * no meio (linhas de nível, cabeça × ombros, tronco) vai para a coluna com menos altura ocupada. Em cada coluna as caixas ficam na altura do
 * seu ponto, empurradas só o necessário para não se tocarem. Cada uma leva uma linha até a âncora (a ponta da reta, nas linhas de nível).
 */
export function posicionarEtiquetas(pedidos: PedidoDeEtiqueta[], c: ContextoDesenho, o: OpcoesDeEtiquetas): ItemDesenho[] {
  if (!pedidos.length) return [];
  const u = unidadeDaEtiqueta(c);
  const larguraMaxima = Math.min((o.vista === 'perfil' ? LARGURA_MAXIMA.perfil : LARGURA_MAXIMA.frente) * u, c.w * 0.4);
  const folgaDoEixo = c.w * 0.03;
  const caixas = pedidos.map((pedido) => ({ pedido, medida: medir(pedido, u, larguraMaxima), lado: pedido.lado ?? null as LadoDaEtiqueta | null }));
  for (const caixa of caixas) {
    if (!caixa.lado && Math.abs(caixa.pedido.ancora.x - o.eixoX) > folgaDoEixo) caixa.lado = caixa.pedido.ancora.x < o.eixoX ? 'esq' : 'dir';
  }
  const ocupada = { esq: 0, dir: 0 };
  for (const caixa of caixas) if (caixa.lado) ocupada[caixa.lado] += caixa.medida.altura + VAO * u;
  // O que está no meio entra de cima para baixo na coluna mais vazia: a ordem da foto decide, e o resultado é o mesmo a cada execução.
  for (const caixa of [...caixas].sort((a, b) => a.pedido.ancora.y - b.pedido.ancora.y)) {
    if (caixa.lado) continue;
    caixa.lado = ocupada.esq <= ocupada.dir ? 'esq' : 'dir';
    ocupada[caixa.lado] += caixa.medida.altura + VAO * u;
  }
  const colunas: Record<LadoDaEtiqueta, EtiquetaMedida[]> = { esq: [], dir: [] };
  for (const { pedido, medida, lado } of caixas) {
    const coluna = lado ?? 'dir';
    let ancora = pedido.ancora;
    if (pedido.pontas) ancora = (pedido.pontas[0].x <= pedido.pontas[1].x) === (coluna === 'esq') ? pedido.pontas[0] : pedido.pontas[1];
    colunas[coluna].push({ ...medida, ancora, lado: coluna, y: 0, yDesejado: ancora.y - medida.altura / 2 });
  }
  const topo = (o.vista === 'perfil' ? 40 : 54) * u;
  const base = c.h - BORDA_DA_FOTO * u;
  empilhar(colunas.esq, topo, base, VAO * u);
  empilhar(colunas.dir, topo, base, VAO * u);
  const margem = MARGEM_INTERNA * u;
  const itens: ItemDesenho[] = [];
  for (const ch of [...colunas.esq, ...colunas.dir]) {
    const x = ch.lado === 'esq' ? BORDA_DA_FOTO * u : c.w - BORDA_DA_FOTO * u - ch.largura;
    const textos: TextoDaEtiqueta[] = [
      { texto: ch.nome, x: x + margem, y: ch.y + 12 * u, fonte: ch.fonteNome, negrito: false, cor: COR.nome, alinhar: 'inicio' },
      { texto: ch.valor, x: x + margem, y: ch.y + 26 * u, fonte: ch.fonteValor, negrito: true, cor: COR.valor, alinhar: 'inicio' },
    ];
    if (ch.sentido) {
      const naLinhaDoValor = !ch.tresLinhas;
      textos.push({
        texto: ch.sentido, fonte: ch.fonteSentido, negrito: false, cor: COR.sentido, alinhar: 'inicio',
        x: naLinhaDoValor ? x + margem + ch.larguraDoValor + ESPACO_ANTES_DA_PALAVRA * u : x + margem,
        y: ch.y + (naLinhaDoValor ? 26 : 39) * u,
      });
    }
    itens.push({
      tipo: 'etiqueta', x, y: ch.y, largura: ch.largura, altura: ch.altura, raio: 7 * u,
      fundo: COR.fundo, borda: COR.borda, larguraBorda: Math.max(u, 1),
      guia: { de: { x: ch.lado === 'esq' ? x + ch.largura : x, y: ch.y + ch.altura / 2 }, ate: ch.ancora, cor: COR.guia, largura: Math.max(u, 1) },
      textos, grupo: ch.grupo,
    });
  }
  return itens;
}

/**
 * Selos de quem é quem na foto: de frente e de costas, os círculos D e E nos cantos de cima (o lado direito do paciente aparece à esquerda da
 * imagem de frente e à direita de costas); no perfil, uma pílula com o lado e para onde o paciente olha.
 */
export function selosDaVista(c: ContextoDesenho, o: { vista: Vista; lado?: LadoPerfil; olhaPara?: OlharPara }): ItemDesenho[] {
  const u = unidadeDaEtiqueta(c);
  const selo = (cx: number, letra: string): ItemDesenho => ({
    tipo: 'etiqueta', x: cx - 13 * u, y: 11 * u, largura: 26 * u, altura: 26 * u, raio: 13 * u,
    fundo: COR.seloFundo, borda: COR.seloBorda, larguraBorda: Math.max(u, 1),
    textos: [
      { texto: letra, x: cx, y: 29 * u, fonte: 14 * u, negrito: true, cor: COR.valor, alinhar: 'centro' },
      { texto: 'do paciente', x: cx, y: 47 * u, fonte: 8 * u, negrito: false, cor: COR.seloLegenda, alinhar: 'centro' },
    ],
  });
  if (o.vista === 'frente' || o.vista === 'costas') {
    const esquerda = o.vista === 'frente' ? 'D' : 'E';
    return [selo(36 * u, esquerda), selo(c.w - 36 * u, esquerda === 'D' ? 'E' : 'D')];
  }
  if (o.vista !== 'perfil') return [];
  const lado = o.lado === 'D' ? 'direito' : o.lado === 'E' ? 'esquerdo' : '';
  const olha = o.olhaPara ? `olha para a ${o.olhaPara} ${o.olhaPara === 'direita' ? '→' : '←'}` : '';
  const texto = ['Perfil' + (lado ? ` ${lado}` : ''), olha].filter(Boolean).join(' · ');
  const fonte = 11 * u;
  const largura = larguraDoTexto(texto, fonte) + 24 * u;
  return [{
    tipo: 'etiqueta', x: (c.w - largura) / 2, y: 10 * u, largura, altura: 22 * u, raio: 11 * u,
    fundo: COR.seloFundo, borda: COR.seloBorda, larguraBorda: Math.max(u, 1),
    textos: [{ texto, x: c.w / 2, y: 25 * u, fonte, negrito: false, cor: COR.valor, alinhar: 'centro' }],
  }];
}
