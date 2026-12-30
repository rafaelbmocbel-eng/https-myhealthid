import jsPDF from 'jspdf';
import '@/lib/pdf/patchJsPdf';
import { molduraEmTodasPaginas } from '@/lib/pdf/moldura';
import { nomeDocumento } from '@/lib/pdf/entrega';
import { POSICOES_DA_NOTA, ROTULO_POSICAO_DA_NOTA, grau, parearMedidas, sentidoDe, variacaoTexto, type LinhaPareada, type MedidaSalva, type PosicaoDaNota, type UnidadeMedida } from './comparar';
import { nomeDoResultado } from './medidas';
import {
  LEGENDA_DO_RESUMO, TEXTO_DA_CONFERENCIA, TEXTO_DA_CONFERENCIA_SEM_ALERTA, TITULO_DA_CONFERENCIA, resumoPorRegiao, type CelulaDoResumo, type LinhaDoResumo, type PosicaoDeFoto, type TomDaCelula,
} from './resumoPorRegiao';
import { LEGENDA_DO_QUADRO, NOME_DA_COLUNA, itensDoQuadro, leiturasPorPosicao, nivelDoQuadro, type ItemDoQuadro } from './quadroDoResumo';
import { ROTULO_SO_SE_O_EXAME_CONFIRMAR, type NivelDaLinha } from './resultadoDireto';
import { ROTULO_CONFIRMAR, ehMedidaParaConfirmar, fraseDosPontos, type PontosDaPosicao } from './sessao';
import { VISTAS_DA_SESSAO, paresDireitoEsquerdo, type ParDireitoEsquerdo, type PosicaoPostural } from './tiposSessao';
import { TEXTO_SECAO_MUSCULOS, TEXTO_SECAO_MUSCULOS_VAZIA, juntarBlocosIguais, notasDaSecaoDeMusculos, secaoDeMusculos } from './laudoPostural';
import {
  ALTURA_FAIXA_DE_REGIAO, AZUL, BORDA, CAB, COR_ACENTUADO, COR_CONDICIONAL, COR_LEVE, TITULO_SECAO_MUSCULOS, ajustarLinha, cabecalhoDoRelatorio, desenharAvisoDaAvaliacao, desenharBlocoMusculos, desenharFaixaDeRegiao, prepararAvisoDaAvaliacao, prepararBlocoMusculos,
  seguro, tituloDeSecao, type Cor,
} from './relatorio';

/** As quatro posições da sessão mais o perfil de nota antiga, que nunca teve o lado gravado. */
export type PosicaoDoRelatorio = PosicaoDaNota;

export type MetodoDoRelatorio = 'automatica_conferida' | 'marcacao_manual';

export interface VistaDoRelatorioSessao {
  posicao: PosicaoDoRelatorio;
  /** Nome para mostrar, ex.: "Perfil direito". */
  vistaNome: string;
  medidas: MedidaSalva[];
  /** A mesma posição na avaliação anterior; com ela o bloco ganha as colunas "Antes" e "Variação". `data` (dd/mm/aaaa) vem vazia quando a data dessa avaliação não é conhecida. */
  anterior?: { data: string; medidas: MedidaSalva[] } | null;
  /** Foto já com as marcações (data URL JPEG ou PNG). A foto não vai para o prontuário: só entra aqui se estiver na memória. */
  imagem?: string | null;
  metodo: MetodoDoRelatorio;
  /** Como os pontos da posição foram marcados (sugeridos pelo modelo, ajustados à mão, só à mão); omitir quando a tela não sabe. */
  pontos?: PontosDaPosicao;
  /** Frase sobre a correção de nível desta foto; sem ela o relatório diz que não houve correção. */
  notaNivel?: string;
  /** Avisos de comparabilidade desta posição com a avaliação anterior (os que `compararSessoes` devolve e a tela mostra); omitir quando não há. */
  avisos?: string[];
}

export interface DadosRelatorioSessao {
  paciente: string;
  profissional?: string;
  logoUrl?: string;
  /** dd/mm/aaaa */
  data: string;
  vistas: VistaDoRelatorioSessao[];
  /** Avisos da comparação que não pertencem a nenhuma posição do relatório (posição só da avaliação anterior, formatos diferentes, perfil sem lado). */
  avisosGerais?: string[];
  /** Idade do paciente em anos, para os cortes e avisos que mudam em menores de 18; omitir quando não se sabe. */
  idadeAnos?: number | null;
}

/** Largura (px) a que as fotos devem chegar ao PDF: quatro fotos maiores deixam o arquivo pesado para mandar no WhatsApp. A tela deve montar a foto já nesta largura (`imagemParaPdf(analise, estilo, LARGURA_MAX_FOTO_PDF)`); aqui ela só é reduzida de novo se vier maior. */
export const LARGURA_MAX_FOTO_PDF = 800;

export const FRASE_RODAPE_SESSAO = 'Estimativa por foto, não é diagnóstico nem substitui a avaliação do profissional. Para acompanhar a evolução, repita nas mesmas condições: mesma distância, altura da câmera e roupa. O relatório mostra a medida, o lado e a variação numérica; a coluna Referência traz o ideal geométrico e, só quando há fonte publicada, a faixa do estudo.';

export const TITULO_RESUMO_POR_REGIAO = 'Resumo por região (da cabeça aos pés)';

export const NOTA_MEMBROS_SUPERIORES = 'Ângulos projetados no plano da foto, que é em duas dimensões: estimativa a confirmar. Pontos sugeridos pela detecção automática são o centro da articulação que o modelo marca, não o ponto ósseo; os demais foram marcados à mão. A diferença é direito menos esquerdo, só aritmética: não classifica nenhum dos lados.';

const ROTULO_POSICAO = ROTULO_POSICAO_DA_NOTA;
const ORDEM_POSICOES = POSICOES_DA_NOTA;

// ---------------------------------------------------------------------------
// Textos e agrupamentos puros (testáveis sem PDF)
// ---------------------------------------------------------------------------

/** Frase do método de uma posição. Não afirma que o profissional conferiu os pontos: o aplicativo não verifica isso. */
export function fraseDoMetodo(metodo: MetodoDoRelatorio, pontos?: PontosDaPosicao): string {
  if (metodo !== 'automatica_conferida') return 'Pontos marcados manualmente pelo profissional.';
  return `${fraseDosPontos(metodo, pontos)} O modelo marca o centro da articulação, não o ponto ósseo.`;
}

export const FRASE_NIVEL_AUSENTE = 'sem correção de nível aplicada; os ângulos usam a horizontal e a vertical da foto como referência.';

export interface LinhaMembroSuperior {
  nome: string;
  direito: MedidaSalva | null;
  esquerdo: MedidaSalva | null;
  /** direito − esquerdo, uma casa; null quando falta um lado, as unidades diferem ou o sentido é oposto. */
  diferenca: number | null;
  unidade?: UnidadeMedida;
  /** Por que não há diferença numérica; null quando é só a subtração. */
  motivoSemDiferenca: string | null;
}

export interface GrupoMembroSuperior { titulo: string; linhas: LinhaMembroSuperior[] }

// Ids (sem o sufixo -d/-e) das medidas dos membros superiores. "cotovelos" e "ombros" (desníveis entre os dois lados) não entram: já são uma comparação D x E.
const MEMBRO_SUPERIOR = /^(braco|antebraco|cotovelo|carregamento|punho|mao|ombro|escapula)(-|$)/;
// Medidas de perfil sem sufixo de lado no id: o lado é o da foto (perfil direito ou esquerdo).
const LADO_PELA_FOTO_NO_PERFIL = new Set(['cotovelo-perfil']);

const membrosSuperiores = (medidas: readonly MedidaSalva[] | undefined) => (medidas ?? []).filter((m) => MEMBRO_SUPERIOR.test(m.id));

function nomeDoPar(base: string): string {
  const nome = nomeDoResultado(`${base}-d`) ?? nomeDoResultado(`${base}-e`) ?? nomeDoResultado(base);
  return nome ? nome.replace(/\s+(direito|esquerdo)\b/i, '') : base;
}

function linhaDoPar(par: ParDireitoEsquerdo<MedidaSalva>): LinhaMembroSuperior {
  const { direito, esquerdo } = par;
  const base = { nome: nomeDoPar(par.base), direito, esquerdo };
  if (!direito || !esquerdo) return { ...base, diferenca: null, unidade: (direito ?? esquerdo)?.unidade, motivoSemDiferenca: 'falta um dos lados' };
  if (direito.unidade !== esquerdo.unidade) return { ...base, diferenca: null, motivoSemDiferenca: 'unidades diferentes' };
  // Mesma regra do comparador: valores sem sinal com sentidos opostos (ex.: valgo e varo) não se subtraem.
  const sd = sentidoDe(direito), se = sentidoDe(esquerdo);
  if (sd && se && sd.categoria === se.categoria && sd.lado !== se.lado) {
    return { ...base, diferenca: null, unidade: direito.unidade, motivoSemDiferenca: 'sentidos diferentes' };
  }
  return { ...base, diferenca: par.diferenca, unidade: direito.unidade, motivoSemDiferenca: null };
}

const grupoDe = (titulo: string, medidas: readonly MedidaSalva[]): GrupoMembroSuperior => ({ titulo, linhas: paresDireitoEsquerdo(medidas).map(linhaDoPar) });

/**
 * Pares direito x esquerdo dos membros superiores, por plano: frente, costas e perfil.
 * No perfil o direito vem da foto de perfil direito e o esquerdo da foto de perfil esquerdo, porque cada foto mostra um lado só.
 * O perfil sem lado informado só se pareia com ele mesmo. Só aritmética: nada é classificado.
 */
export function paresMembrosSuperiores(vistas: readonly Pick<VistaDoRelatorioSessao, 'posicao' | 'medidas'>[]): GrupoMembroSuperior[] {
  const da = (p: PosicaoDoRelatorio) => vistas.find((v) => v.posicao === p);
  const doLadoNoPerfil = (v: Pick<VistaDoRelatorioSessao, 'medidas'> | undefined, s: 'd' | 'e') =>
    membrosSuperiores(v?.medidas).flatMap((m) => {
      if (m.id.endsWith(`-${s}`)) return [m];
      return LADO_PELA_FOTO_NO_PERFIL.has(m.id) ? [{ ...m, id: `${m.id}-${s}` }] : [];
    });
  const grupos = [
    grupoDe('Frente', membrosSuperiores(da('frente')?.medidas)),
    grupoDe('Costas', membrosSuperiores(da('costas')?.medidas)),
    grupoDe('Perfil direito (foto do lado direito) e perfil esquerdo (foto do lado esquerdo)', [...doLadoNoPerfil(da('perfil_d'), 'd'), ...doLadoNoPerfil(da('perfil_e'), 'e')]),
    grupoDe('Perfil (lado não informado)', membrosSuperiores(da('perfil_sem_lado')?.medidas)),
  ];
  return grupos.filter((g) => g.linhas.length > 0);
}

// ---------------------------------------------------------------------------
// Foto para o PDF
// ---------------------------------------------------------------------------

function carregarImagem(url: string): Promise<HTMLImageElement> {
  return new Promise((ok, falha) => {
    const img = new Image();
    const limite = setTimeout(() => falha(new Error('tempo esgotado ao carregar a foto')), 8000);
    img.onload = () => { clearTimeout(limite); ok(img); };
    img.onerror = () => { clearTimeout(limite); falha(new Error('foto ilegível')); };
    img.src = url;
  });
}

/** Foto reduzida a `larguraMax` px de largura em JPEG; null quando não há como reduzir ou ela já é menor (vale a original). */
export async function reduzirFoto(url: string, larguraMax: number): Promise<string | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
  try {
    const img = await carregarImagem(url);
    const w0 = img.naturalWidth, h0 = img.naturalHeight;
    if (!w0 || !h0 || w0 <= larguraMax) return null;
    const esc = larguraMax / w0;
    const cv = document.createElement('canvas');
    cv.width = Math.round(w0 * esc); cv.height = Math.round(h0 * esc);
    const c = cv.getContext('2d');
    if (!c) return null;
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, cv.width, cv.height);
    c.drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/jpeg', 0.85);
  } catch {
    return null; // sem como reduzir: o PDF usa a foto como veio
  }
}

interface FotoPronta { url: string; formato: string; proporcao: number }

async function prepararFoto(doc: jsPDF, url: string | null | undefined): Promise<FotoPronta | null> {
  if (!url) return null;
  try {
    let dados = url;
    let p = doc.getImageProperties(dados);
    if (p.width > LARGURA_MAX_FOTO_PDF) {
      const menor = await reduzirFoto(dados, LARGURA_MAX_FOTO_PDF);
      if (menor) { dados = menor; p = doc.getImageProperties(dados); }
    }
    if (!(p.width > 0) || !(p.height > 0)) return null;
    return { url: dados, formato: p.fileType, proporcao: p.width / p.height };
  } catch {
    return null; // foto ilegível: a posição sai no relatório sem ela
  }
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

const W = 210, M = 14, LARG = W - 2 * M;
const TOPO = 18;
/** O conteúdo termina aqui; abaixo ficam o filete e o rodapé de todas as páginas. */
const LIMITE = 268;
/** Maior caixa que ainda cabe numa página inteira, já com o título da seção. */
const ALTURA_MAX_CAIXA = LIMITE - TOPO - 5;
const ALTURA_FOTO = 95;
/** A foto só encolhe para caber no que resta da página até este tamanho; abaixo disso o bloco vai para a página seguinte. */
const ALTURA_FOTO_MIN = 70;
/** Respiro acima de cada título de seção (fora do topo da página). */
const RESPIRO_TITULO = 4.5;
const ALT_CAB = 7;
const ALT_MIN = 6.4;
const LH = 3.9;
const LH_SUB = 3.1;
const CINZA = 110;
/** Largura (mm) de cada coluna de posição na tabela-resumo: dá para "178,3° / 179,7°" (direito / esquerdo) em frente e costas. */
const LARGURA_DA_COLUNA: Record<PosicaoDeFoto, number> = { frente: 26, perfil_d: 21, perfil_e: 21, costas: 26, perfil_sem_lado: 21 };
const LARGURA_MIN_MEDIDA = 35;
const LARGURA_MAX_REFERENCIA = 64;
const FUNDO_ALERTA: [number, number, number] = [255, 241, 200];
const COR_DA_MARCA_DE_ALERTA: [number, number, number] = [200, 110, 0];
/** Cinza do número por tom: o que está alinhado esmaece, para o olho achar o que não está; "—" some. */
const CINZA_DO_TOM: Record<TomDaCelula, number> = { vazio: 150, normal: 20, alinhado: 95, alerta: 20 };
const TAM_RESUMO = 8.5;
const LH_RESUMO = 3.7;
const TAM_REFERENCIA = 7;
const LH_REFERENCIA = 3;

interface OpcoesDaCelula {
  sub?: string;
  /** Largura em que a linha de baixo quebra; sem ela vale a do número. */
  larguraSub?: number;
  negrito?: boolean; tam?: number; lh?: number; cinza?: number; alerta?: boolean;
}

/** `x` e `w` são onde o texto começa e a largura em que ele quebra; `x0` e `w0`, a coluna inteira, para pintar o fundo de uma célula em destaque. */
interface Coluna { titulo: string; x: number; w: number; x0?: number; w0?: number }
interface Celula {
  linhas: string[];
  sub?: string[];
  negrito?: boolean;
  /** Corpo e entrelinha menores, para a tabela-resumo; sem isto valem 9 pt e `LH`. */
  tam?: number;
  lh?: number;
  /** Cinza do texto (0 preto, 255 branco); sem isto, 20. */
  cinza?: number;
  /** Fundo amarelo e a marca "!" no canto: a medida que difere entre duas vistas. */
  alerta?: boolean;
}

/** Um resultado do quadro sob a medida, já quebrado em linhas e com a altura que ocupa. */
interface ItemMedido {
  origem: string;
  titulo: string[];
  apoio: string[];
  niveis: ItemDoQuadro['niveis'];
  condicional: boolean;
  musculos: { rotulo: string; linhas: string[] }[];
  /** Frase sem grupos ("Sem hipótese definida"). */
  semGrupos: string[];
  altura: number;
}
/** O quadro que fica sob a medida na tabela-resumo: um item por leitura diferente. */
interface Quadro { itens: ItemMedido[]; altura: number; nivel: NivelDaLinha | null }

type LinhaTabela = { faixa: string } | { celulas: Celula[]; quadro?: Quadro };

/** A linha sem o quadro: é a altura das células e a do fundo amarelo das medidas que diferem entre as vistas. */
const alturaDasCelulas = (l: { celulas: Celula[] }) => {
  const miolo = Math.max(...l.celulas.map((c) => 4.4 + (c.linhas.length - 1) * (c.lh ?? LH) + (c.sub?.length ? 3 + (c.sub.length - 1) * LH_SUB : 0)));
  return Math.max(ALT_MIN, miolo + 2);
};
const alturaDaLinha = (l: LinhaTabela) => {
  if ('faixa' in l) return 6;
  return alturaDasCelulas(l) + (l.quadro?.altura ?? 0);
};

const FUNDO_DO_QUADRO: Cor = [248, 250, 253];
const COR_SEM_NIVEL: Cor = [150, 165, 185];
const COR_DO_NIVEL: Record<NivelDaLinha, Cor> = { acentuado: COR_ACENTUADO, leve: COR_LEVE };
/** Colunas do quadro: o resultado à esquerda e os grupos musculares à direita, ambos dentro da largura do texto. */
const X_RESULTADO = M + 5, L_RESULTADO = 54, X_MUSCULOS = M + 62, L_MUSCULOS = LARG - 62 - 3;
/** O texto dos grupos começa depois do rótulo mais largo ("Incômodo"). */
const RECUO_DO_ROTULO = 14;
/** Altura de uma linha de texto de `tam` pt no quadro, em mm. */
const alturaDaLinhaDoQuadro = (tam: number) => tam * 0.3528 * 1.22;

/** Um parágrafo da caixa de texto: só linhas, ou um rótulo em negrito seguido da primeira linha (as demais começam na margem). */
type Paragrafo = string[] | { rotulo: string; linhas: string[] };
const linhasDo = (p: Paragrafo) => (Array.isArray(p) ? p : p.linhas);

/** Altura da caixa de texto: o texto começa 5 mm abaixo do topo, `lh` entre linhas, 1,6 mm entre parágrafos e 2,8 mm de folga embaixo. */
const alturaDaCaixa = (ps: Paragrafo[], lh: number) => 5 + (ps.reduce((s, p) => s + linhasDo(p).length, 0) - 1) * lh + (ps.length - 1) * 1.6 + 2.8;

interface CoresDaCaixa { fundo: [number, number, number]; borda: [number, number, number]; barra: [number, number, number] }
const CORES_NORMAIS: CoresDaCaixa = { fundo: [247, 249, 252], borda: BORDA, barra: AZUL };
const CORES_DE_ALERTA: CoresDaCaixa = { fundo: [255, 248, 225], borda: [226, 190, 96], barra: COR_DA_MARCA_DE_ALERTA };

const dataArquivo = (br: string) => br.split('/').reverse().join('-');
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export async function gerarRelatorioSessao(d: DadosRelatorioSessao): Promise<{ blob: Blob; nome: string }> {
  const paciente = nomeDocumento(d.paciente);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const vistas = d.vistas
    .map((v, i) => ({ v: { ...v, vistaNome: v.vistaNome?.trim() || ROTULO_POSICAO[v.posicao] }, i }))
    .sort((a, b) => ORDEM_POSICOES.indexOf(a.v.posicao) - ORDEM_POSICOES.indexOf(b.v.posicao) || a.i - b.i)
    .map(({ v }) => v);
  const fotos = await Promise.all(vistas.map((v) => prepararFoto(doc, v.imagem)));

  const t = (txt: string, x: number, yy: number, op?: Parameters<jsPDF['text']>[3]) => doc.text(seguro(txt), x, yy, op);
  const quebrar = (txt: string, largura: number, tamanho: number, negrito = false) => {
    doc.setFont('helvetica', negrito ? 'bold' : 'normal'); doc.setFontSize(tamanho);
    return doc.splitTextToSize(seguro(txt), largura) as string[];
  };

  /** Frase com o rótulo em negrito na frente: a primeira linha cabe ao lado dele, as outras usam a largura toda. */
  const quebrarComRotulo = (rotulo: string, detalhe: string, largura: number, tamanho: number): Paragrafo => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(tamanho);
    const lugarDoRotulo = doc.getTextWidth(`${seguro(rotulo)}: `);
    doc.setFont('helvetica', 'normal');
    const palavras = seguro(detalhe).split(/\s+/).filter(Boolean);
    const linhas: string[] = [];
    let atual = '';
    for (const palavra of palavras) {
      const tentativa = atual ? `${atual} ${palavra}` : palavra;
      const limite = linhas.length === 0 ? largura - lugarDoRotulo : largura;
      if (atual && doc.getTextWidth(tentativa) > limite) { linhas.push(atual); atual = palavra; } else { atual = tentativa; }
    }
    if (atual) linhas.push(atual);
    return { rotulo, linhas };
  };

  const feitas = vistas.filter((v) => v.medidas.length > 0);
  const subtitulo = `${plural(feitas.length, 'posição feita', 'posições feitas')} · ${d.data}${d.profissional ? ` · ${d.profissional}` : ''}`;
  let y = await cabecalhoDoRelatorio(doc, { titulo: 'Análise angular da sessão', paciente, subtitulo, logoUrl: d.logoUrl });

  const novaPagina = () => { doc.addPage(); y = TOPO; };
  /** Abre página nova se `h` não couber no que resta; no topo de uma página não faz nada (nada caberia melhor). */
  const garantir = (h: number) => { if (y + h > LIMITE && y > TOPO + 0.5) novaPagina(); };
  /** Título de seção com `h` mm do conteúdo que o segue na mesma página e um respiro acima dele (a não ser no topo da página). */
  const secao = (txt: string, h: number, comRespiro = true) => {
    garantir((comRespiro ? RESPIRO_TITULO : 0) + 5 + h);
    if (comRespiro && y > TOPO + 0.5) y += RESPIRO_TITULO;
    tituloDeSecao(doc, txt, y);
    y += 5;
  };

  // Texto corrido (rodapés de tabela, avisos): quebra linha a linha, sem caixa.
  const nota = (txt: string, tamanho = 7.6) => {
    const linhas = quebrar(txt, LARG, tamanho);
    for (const ln of linhas) {
      garantir(3.4);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(tamanho); doc.setTextColor(CINZA);
      doc.text(ln, M, y + 2);
      y += 3.4;
    }
    doc.setTextColor(20);
    y += 2;
  };

  // Caixa com barra azul, no estilo da "Leitura" do relatório de uma vista. Quem a chama abre a seção com a altura da caixa inteira (`secao`), então ela só continua na página seguinte se for maior que uma página.
  const caixaDeTexto = (paragrafos: Paragrafo[], tamanho: number, lh: number, cores: CoresDaCaixa = CORES_NORMAIS) => {
    let i = 0;
    while (i < paragrafos.length) {
      garantir(alturaDaCaixa([paragrafos[i]], lh));
      let j = i + 1;
      while (j < paragrafos.length && y + alturaDaCaixa(paragrafos.slice(i, j + 1), lh) <= LIMITE) j++;
      const grupo = paragrafos.slice(i, j);
      const altBox = alturaDaCaixa(grupo, lh);
      doc.setFillColor(...cores.fundo); doc.setDrawColor(...cores.borda); doc.setLineWidth(0.3);
      doc.roundedRect(M, y, LARG, altBox, 2.2, 2.2, 'FD');
      doc.setFillColor(...cores.barra); doc.roundedRect(M, y, 1.4, altBox, 0.7, 0.7, 'F');
      doc.setFont('helvetica', 'normal'); doc.setFontSize(tamanho); doc.setTextColor(20);
      let yy = y + 5;
      for (const p of grupo) {
        const linhas = linhasDo(p);
        linhas.forEach((ln, q) => {
          if (q === 0 && !Array.isArray(p)) {
            doc.setFont('helvetica', 'bold');
            const rotulo = `${seguro(p.rotulo)}: `;
            const lugarDoRotulo = doc.getTextWidth(rotulo);
            doc.text(rotulo, M + 6, yy);
            doc.setFont('helvetica', 'normal');
            doc.text(ln, M + 6 + lugarDoRotulo, yy);
            return;
          }
          doc.text(ln, M + 6, yy + q * lh);
        });
        yy += linhas.length * lh + 1.6;
      }
      y += altBox + 3;
      i = j;
      if (i < paragrafos.length) novaPagina();
    }
  };

  /** Círculo âmbar com "!" (a Helvetica não desenha o triângulo de aviso), centrado em (cx, cy). */
  const marcaDeAlerta = (cx: number, cy: number) => {
    doc.setFillColor(...COR_DA_MARCA_DE_ALERTA); doc.circle(cx, cy, 1.2, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(6); doc.setTextColor(255);
    doc.text('!', cx, cy + 0.8, { align: 'center' });
  };

  /** Quebra em linhas o que um item do quadro diz e mede a altura que ele ocupa (a maior das duas colunas, mais a folga de cima e de baixo). */
  const medirItemDoQuadro = (it: ItemDoQuadro): ItemMedido => {
    const titulo = it.titulo ? quebrar(it.titulo, L_RESULTADO, 7.8, true) : [];
    const apoio = it.apoio ? quebrar(it.apoio, L_RESULTADO, 7) : [];
    const musculos = it.musculos.map((p) => ({ rotulo: p.rotulo, linhas: quebrar(p.texto, L_MUSCULOS - RECUO_DO_ROTULO, 7.3) }));
    doc.setFont('helvetica', 'italic'); doc.setFontSize(7);
    const semGrupos = it.semGrupos ? (doc.splitTextToSize(seguro(it.semGrupos), L_MUSCULOS) as string[]) : [];
    const resultado = alturaDaLinhaDoQuadro(6.4) + 0.3 + titulo.length * alturaDaLinhaDoQuadro(7.8) + (apoio.length + it.niveis.length) * alturaDaLinhaDoQuadro(7);
    const grupos = (it.condicional ? alturaDaLinhaDoQuadro(6.8) : 0) + musculos.reduce((n, p) => n + p.linhas.length * alturaDaLinhaDoQuadro(7.3), 0) + semGrupos.length * alturaDaLinhaDoQuadro(7);
    return { origem: it.origem, titulo, apoio, niveis: it.niveis, condicional: it.condicional, musculos, semGrupos, altura: Math.max(resultado, grupos) + 3.2 };
  };

  /** O quadro sob a medida: barra do nível à esquerda, de onde vem a leitura, o resultado em palavras e, à direita, os grupos musculares. */
  const desenharQuadro = (q: Quadro, y0: number) => {
    doc.setFillColor(...FUNDO_DO_QUADRO); doc.rect(M + 0.3, y0, LARG - 0.6, q.altura - 0.3, 'F');
    doc.setFillColor(...(q.nivel ? COR_DO_NIVEL[q.nivel] : COR_SEM_NIVEL)); doc.rect(M + 0.3, y0, 1.3, q.altura - 0.3, 'F');
    let yi = y0 + 0.4;
    q.itens.forEach((it, n) => {
      if (n > 0) { doc.setDrawColor(226, 232, 240); doc.setLineWidth(0.15); doc.line(M + 5, yi, W - M - 3, yi); }
      let ye = yi + 1.2;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(6.4); doc.setTextColor(95, 110, 135);
      t(it.origem, X_RESULTADO, ye + 1.6);
      ye += alturaDaLinhaDoQuadro(6.4) + 0.3;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7.8); doc.setTextColor(20);
      for (const ln of it.titulo) { t(ln, X_RESULTADO, ye + 2.2); ye += alturaDaLinhaDoQuadro(7.8); }
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(100);
      for (const ln of it.apoio) { t(ln, X_RESULTADO, ye + 2); ye += alturaDaLinhaDoQuadro(7); }
      for (const nv of it.niveis) {
        doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(...COR_DO_NIVEL[nv.nivel]);
        t(nv.texto, X_RESULTADO, ye + 2); ye += alturaDaLinhaDoQuadro(7);
      }
      let yd = yi + 1.2;
      if (it.condicional) {
        doc.setFont('helvetica', 'italic'); doc.setFontSize(6.8); doc.setTextColor(...COR_CONDICIONAL);
        t(ROTULO_SO_SE_O_EXAME_CONFIRMAR, X_MUSCULOS, yd + 2); yd += alturaDaLinhaDoQuadro(6.8);
      }
      for (const parte of it.musculos) {
        doc.setFont('helvetica', 'bold'); doc.setFontSize(6.9); doc.setTextColor(...AZUL);
        t(parte.rotulo, X_MUSCULOS, yd + 2);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(7.3); doc.setTextColor(30);
        parte.linhas.forEach((ln, q2) => t(ln, X_MUSCULOS + RECUO_DO_ROTULO, yd + 2 + q2 * alturaDaLinhaDoQuadro(7.3)));
        yd += parte.linhas.length * alturaDaLinhaDoQuadro(7.3);
      }
      if (it.semGrupos.length) {
        doc.setFont('helvetica', 'italic'); doc.setFontSize(7); doc.setTextColor(110);
        for (const ln of it.semGrupos) { t(ln, X_MUSCULOS, yd + 2); yd += alturaDaLinhaDoQuadro(7); }
      }
      yi += it.altura;
    });
    doc.setTextColor(20);
  };

  const tabela = (colunas: Coluna[], linhas: LinhaTabela[]) => {
    const alturas = linhas.map(alturaDaLinha);
    let i = 0;
    while (i < linhas.length) {
      garantir(ALT_CAB + alturas[i] + (i + 1 < linhas.length && 'faixa' in linhas[i] ? alturas[i + 1] : 0));
      let j = i, soma = 0;
      while (j < linhas.length && y + ALT_CAB + soma + alturas[j] <= LIMITE) { soma += alturas[j]; j++; }
      // Faixa de grupo nunca fica sozinha no fim da página.
      if (j - i > 1 && 'faixa' in linhas[j - 1]) { j--; soma -= alturas[j]; }
      if (j === i) { soma = alturas[i]; j = i + 1; }
      const alt = ALT_CAB + soma;
      doc.setFillColor(255, 255, 255); doc.setDrawColor(...BORDA); doc.setLineWidth(0.3);
      doc.roundedRect(M, y, LARG, alt, 2.2, 2.2, 'FD');
      doc.setFillColor(...CAB); doc.roundedRect(M, y, LARG, ALT_CAB, 2.2, 2.2, 'F'); doc.rect(M, y + ALT_CAB - 2.2, LARG, 2.2, 'F');
      doc.setDrawColor(...BORDA); doc.line(M, y + ALT_CAB, W - M, y + ALT_CAB);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(...AZUL);
      for (const c of colunas) t(c.titulo, c.x, y + 4.7);
      let yy = y + ALT_CAB;
      for (let k = i; k < j; k++) {
        const l = linhas[k];
        if (k > i) { doc.setDrawColor(...BORDA); doc.setLineWidth(0.15); doc.line(M + 2, yy, W - M - 2, yy); }
        if ('faixa' in l) {
          doc.setFillColor(...CAB); doc.rect(M + 0.3, yy + 0.2, LARG - 0.6, alturas[k] - 0.4, 'F');
          doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...AZUL);
          t(l.faixa, M + 4, yy + 4.1);
        } else {
          const alturaCelulas = alturaDasCelulas(l);
          l.celulas.forEach((c, n) => {
            const { x, x0, w0 } = colunas[n];
            const lh = c.lh ?? LH;
            if (c.alerta && x0 !== undefined && w0 !== undefined) {
              doc.setFillColor(...FUNDO_ALERTA); doc.rect(x0 + 0.2, yy + 0.2, w0 - 0.4, alturaCelulas - 0.4, 'F');
              marcaDeAlerta(x0 + w0 - 2.2, yy + 2.6);
            }
            doc.setFont('helvetica', c.negrito ? 'bold' : 'normal'); doc.setFontSize(c.tam ?? 9); doc.setTextColor(c.cinza ?? 20);
            c.linhas.forEach((ln, q) => doc.text(ln, x, yy + 4.4 + q * lh));
            if (c.sub?.length) {
              doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(CINZA);
              const base = yy + 4.4 + (c.linhas.length - 1) * lh + 3;
              c.sub.forEach((ln, q) => doc.text(ln, x, base + q * LH_SUB));
            }
          });
          if (l.quadro) desenharQuadro(l.quadro, yy + alturaCelulas);
        }
        yy += alturas[k];
      }
      doc.setTextColor(20);
      y += alt;
      i = j;
      if (i < linhas.length) novaPagina();
    }
    y += 3;
  };

  const celula = (txt: string, largura: number, o: OpcoesDaCelula = {}): Celula => ({
    linhas: quebrar(txt, largura, o.tam ?? 9, o.negrito),
    ...(o.sub ? { sub: quebrar(o.sub, o.larguraSub ?? largura, 7) } : {}),
    ...(o.negrito ? { negrito: true } : {}),
    ...(o.tam ? { tam: o.tam } : {}),
    ...(o.lh ? { lh: o.lh } : {}),
    ...(o.cinza !== undefined ? { cinza: o.cinza } : {}),
    ...(o.alerta ? { alerta: true } : {}),
  });

  const rotuloDoSentido = (m: MedidaSalva | null) => (m ? sentidoDe(m)?.rotulo : undefined);

  // --- Posições feitas e não feitas ---------------------------------------
  const linhasResumo = ORDEM_POSICOES.flatMap((p) => {
    const i = vistas.findIndex((v) => v.posicao === p);
    if (i < 0) return p === 'perfil_sem_lado' ? [] : [{ p, v: null, i }];
    return [{ p, v: vistas[i], i }];
  });
  const altResumo = linhasResumo.length * 6 + 3;
  secao('Posições feitas e não feitas', vistas.length ? altResumo : 8, false);
  if (!vistas.length) {
    nota('Nenhuma posição registrada nesta sessão.');
  } else {
    doc.setFillColor(255, 255, 255); doc.setDrawColor(...BORDA); doc.setLineWidth(0.3);
    doc.roundedRect(M, y, LARG, altResumo, 2.2, 2.2, 'FD');
    linhasResumo.forEach(({ p, v, i }, k) => {
      const yy = y + 1.5 + k * 6;
      const feita = !!v && v.medidas.length > 0;
      doc.setDrawColor(...AZUL); doc.setLineWidth(0.4);
      if (feita) { doc.setFillColor(...AZUL); doc.circle(M + 5, yy + 3, 1.3, 'FD'); } else { doc.setFillColor(255, 255, 255); doc.circle(M + 5, yy + 3, 1.3, 'FD'); }
      doc.setFont('helvetica', feita ? 'bold' : 'normal'); doc.setFontSize(9); doc.setTextColor(feita ? 20 : CINZA);
      t(ROTULO_POSICAO[p], M + 10, yy + 4);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(feita ? 60 : CINZA);
      if (!v) {
        t('Não feita nesta sessão', M + 62, yy + 4);
      } else if (!feita) {
        t('Sem medidas registradas', M + 62, yy + 4);
      } else {
        let metodo = 'marcação manual';
        if (v.metodo === 'automatica_conferida') metodo = v.pontos?.soMao.length ? 'detecção automática e marcação manual' : 'detecção automática';
        t(`Feita · ${plural(v.medidas.length, 'medida', 'medidas')} · ${metodo}${fotos[i] ? '' : ' · sem foto neste relatório'}`, M + 62, yy + 4);
      }
    });
    doc.setTextColor(20);
    y += altResumo + 3;
    for (const aviso of d.avisosGerais ?? []) nota(aviso);
  }

  // --- Resumo por região --------------------------------------------------
  const resumo = resumoPorRegiao(vistas.map((v) => ({ posicao: v.posicao, medidas: v.medidas })), { idadeAnos: d.idadeAnos });
  if (resumo.grupos.length) {
    const larguras = resumo.colunas.map((p) => LARGURA_DA_COLUNA[p]);
    const somaDados = larguras.reduce((n, w) => n + w, 0);
    const larguraRef = Math.min(LARGURA_MAX_REFERENCIA, LARG - LARGURA_MIN_MEDIDA - somaDados);
    const colunas: Coluna[] = [];
    let x = M;
    for (const [titulo, largura] of [['Medida', LARG - somaDados - larguraRef], ...resumo.colunas.map((p, i): [string, number] => [NOME_DA_COLUNA[p], larguras[i]]), ['Referência', larguraRef]] as [string, number][]) {
      colunas.push({ titulo, x: x + 1.6, w: largura - 2.6, x0: x, w0: largura });
      x += largura;
    }
    // A marca "!" ocupa o canto do número; a palavra de baixo ("hiperextensão") passa por baixo dela e usa a coluna inteira.
    const celulaDoResumo = (c: CelulaDoResumo, largura: number) => {
      const alerta = c.tom === 'alerta';
      return celula(c.texto, alerta ? largura - 3.2 : largura, { tam: TAM_RESUMO, lh: LH_RESUMO, sub: c.sub, larguraSub: largura, cinza: CINZA_DO_TOM[c.tom], alerta });
    };
    const leituras = leiturasPorPosicao(vistas.map((v) => ({ posicao: v.posicao, medidas: v.medidas })), d.idadeAnos ?? null);
    const quadroDaLinha = (l: LinhaDoResumo): Quadro | undefined => {
      const itens = itensDoQuadro(l, resumo.colunas, leituras);
      if (!itens.length) return undefined;
      const medidos = itens.map(medirItemDoQuadro);
      return { itens: medidos, altura: medidos.reduce((n, i) => n + i.altura, 0) + 0.8, nivel: nivelDoQuadro(itens) };
    };
    const linhas = resumo.grupos.flatMap((g): LinhaTabela[] => [
      { faixa: g.titulo },
      ...g.linhas.map((l): LinhaTabela => ({
        celulas: [
          celula(l.nome, colunas[0].w, { tam: TAM_RESUMO, lh: LH_RESUMO, sub: l.pedeConfirmar ? ROTULO_CONFIRMAR : undefined }),
          ...l.celulas.map((c, i) => celulaDoResumo(c, colunas[i + 1].w)),
          celula(l.referencia, colunas[colunas.length - 1].w - 1.2, { tam: TAM_REFERENCIA, lh: LH_REFERENCIA, cinza: 70 }),
        ],
        quadro: quadroDaLinha(l),
      })),
    ]);
    const inicio = linhas.slice(0, 3).reduce((n, l) => n + alturaDaLinha(l), 0);
    secao(TITULO_RESUMO_POR_REGIAO, ALT_CAB + inicio);
    tabela(colunas, linhas);

    if (resumo.conferencia.comparadas > 0) {
      const { alertas } = resumo.conferencia;
      const paragrafos: Paragrafo[] = alertas.length
        ? [quebrar(TEXTO_DA_CONFERENCIA, LARG - 12, 8.2), ...alertas.map((a) => quebrarComRotulo(a.rotulo, a.detalhe, LARG - 12, 8.2))]
        : [quebrar(TEXTO_DA_CONFERENCIA_SEM_ALERTA, LARG - 12, 8.2)];
      secao(TITULO_DA_CONFERENCIA, Math.min(alturaDaCaixa(paragrafos, 3.7), ALTURA_MAX_CAIXA));
      caixaDeTexto(paragrafos, 8.2, 3.7, alertas.length ? CORES_DE_ALERTA : CORES_NORMAIS);
    }
    nota(LEGENDA_DO_RESUMO);
    if (linhas.some((l) => 'quadro' in l && l.quadro)) nota(LEGENDA_DO_QUADRO);
    for (const f of resumo.fontes) nota(`[${f.numero}] ${f.texto}`);
  }

  // --- Um bloco por posição ------------------------------------------------
  vistas.forEach((v, idx) => {
    const foto = fotos[idx];
    const comAntes = !!v.anterior;
    const pares = comAntes ? parearMedidas(v.anterior?.medidas ?? [], v.medidas) : [];
    const linhas = pares.filter((l) => l.depois);
    const soAntes = pares.filter((l) => !l.depois && l.antes);
    const dataAnterior = v.anterior?.data?.trim() ?? '';
    const primeirasLinhas = linhas.length ? Math.min(linhas.length, 3) * ALT_MIN : 8;
    const comoFoiMedido = [
      quebrar(`Método: ${fraseDoMetodo(v.metodo, v.pontos)}`, LARG - 12, 8.2),
      quebrar(`Correção de nível: ${v.notaNivel?.trim() || FRASE_NIVEL_AUSENTE}`, LARG - 12, 8.2),
    ];
    const alturaComo = RESPIRO_TITULO + 5 + alturaDaCaixa(comoFoiMedido, 3.7);

    // A foto fica junto do que vem logo depois dela: as primeiras linhas da comparação com a avaliação anterior ou, sem ela, o "Como foi medido".
    // Se a foto inteira não cabe no que resta da página mas uma foto menor cabe, ela encolhe em vez de deixar a página vazia.
    const junto = comAntes ? ALT_CAB + primeirasLinhas : alturaComo;
    let fotoH = foto ? Math.min(ALTURA_FOTO, LARG / foto.proporcao) : 0;
    if (foto) {
      const resto = LIMITE - y - RESPIRO_TITULO - 5 - junto - 7;
      if (y > TOPO + 0.5 && fotoH > resto && resto >= ALTURA_FOTO_MIN) fotoH = Math.floor(resto * 10) / 10;
    }
    secao(v.vistaNome, (foto ? fotoH + 7 : 6) + junto);

    if (foto) {
      const h = fotoH, w = h * foto.proporcao;
      const x = M + (LARG - w) / 2;
      doc.setFillColor(255, 255, 255); doc.setDrawColor(...BORDA); doc.setLineWidth(0.4);
      doc.roundedRect(x - 1.5, y, w + 3, h + 3, 2.5, 2.5, 'FD');
      doc.addImage(foto.url, foto.formato, x, y + 1.5, w, h, `foto-${idx}`, 'FAST');
      y += h + 7;
    } else {
      nota(v.imagem ? 'Não foi possível incluir a foto neste relatório.' : 'Foto não incluída neste relatório (a foto não fica guardada no prontuário).');
    }

    if (!v.medidas.length) {
      nota('Nenhuma medida registrada nesta posição.', 8.5);
    } else if (comAntes) {
      const colunas: Coluna[] = [{ titulo: 'Medida', x: M + 4, w: 80 }, { titulo: 'Agora', x: M + 88, w: 29 }, { titulo: dataAnterior ? `Antes (${dataAnterior})` : 'Antes', x: M + 120, w: 32 }, { titulo: 'Variação', x: M + 154, w: 26 }];
      tabela(colunas, linhas.map((l) => {
        const agora = l.depois!;
        return {
          celulas: [
            celula(l.nome, colunas[0].w - 2, { sub: ehMedidaParaConfirmar(l.id) ? ROTULO_CONFIRMAR : undefined }),
            celula(grau(agora.graus, agora.unidade), colunas[1].w - 2, { sub: rotuloDoSentido(agora) }),
            celula(l.antes ? grau(l.antes.graus, l.antes.unidade) : '—', colunas[2].w - 2, { sub: rotuloDoSentido(l.antes) }),
            variacaoDaLinha(l, colunas[3].w - 2, celula),
          ],
        };
      }));
      if (!dataAnterior) nota('Data da avaliação anterior não informada.');
      nota('A variação é só a diferença numérica entre as duas avaliações (agora menos antes): não indica melhora nem piora. Se o lado mudou ou as unidades são diferentes, ela não é calculada.');
      if (soAntes.length) {
        nota(`Marcadas só na avaliação anterior (não marcadas agora): ${soAntes.map((l) => l.nome).join('; ')}.`);
      }
    }
    for (const aviso of v.avisos ?? []) nota(aviso);

    secao('Como foi medido', alturaDaCaixa(comoFoiMedido, 3.7));
    caixaDeTexto(comoFoiMedido, 8.2, 3.7);
  });

  // --- Membros superiores --------------------------------------------------
  const grupos = paresMembrosSuperiores(vistas);
  if (grupos.length) {
    const colunas: Coluna[] = [
      { titulo: 'Medida', x: M + 4, w: 78 }, { titulo: 'Direito', x: M + 86, w: 31 }, { titulo: 'Esquerdo', x: M + 120, w: 31 }, { titulo: 'Diferença (D - E)', x: M + 154, w: 26 },
    ];
    const linhas = grupos.flatMap((g): LinhaTabela[] => [
      { faixa: g.titulo },
      ...g.linhas.map((l): LinhaTabela => ({
        celulas: [
          celula(l.nome, colunas[0].w - 2, { sub: ehMedidaParaConfirmar(l.direito?.id ?? l.esquerdo?.id ?? '') ? ROTULO_CONFIRMAR : undefined }),
          celula(l.direito ? grau(l.direito.graus, l.direito.unidade) : '—', colunas[1].w - 2, { sub: rotuloDoSentido(l.direito) }),
          celula(l.esquerdo ? grau(l.esquerdo.graus, l.esquerdo.unidade) : '—', colunas[2].w - 2, { sub: rotuloDoSentido(l.esquerdo) }),
          celula(l.diferenca === null ? '—' : variacaoTexto(l.diferenca, l.unidade), colunas[3].w - 2, { negrito: l.diferenca !== null, sub: l.motivoSemDiferenca ?? undefined }),
        ],
      })),
    ]);
    // A tabela costuma caber numa página: fica junta, em vez de abrir no fim de uma e continuar na outra.
    secao('Membros superiores', Math.min(ALT_CAB + linhas.reduce((s, l) => s + alturaDaLinha(l), 0), ALTURA_MAX_CAIXA));
    tabela(colunas, linhas);
    nota(NOTA_MEMBROS_SUPERIORES);
  }

  // --- Hipóteses de grupos musculares e incômodos ----------------------------
  const posturais = vistas.flatMap((v) => (VISTAS_DA_SESSAO as readonly string[]).includes(v.posicao) ? [{ posicao: v.posicao as PosicaoPostural, medidas: v.medidas }] : []);
  const muscular = secaoDeMusculos(posturais, d.idadeAnos ?? null);
  // Os grupos (tensos e fracos) já estão no quadro do resumo; aqui ficam incômodos, condutas e fontes, uma vez só para as posições que dizem o mesmo.
  const blocosMusculares = juntarBlocosIguais(muscular.blocos);
  const notasMusculares = notasDaSecaoDeMusculos(muscular, true);
  if (blocosMusculares.length || notasMusculares.length) {
    const prontos = blocosMusculares.map((b) => prepararBlocoMusculos(doc, b, LARG - 12, false, { semMusculos: true }));
    // Frase de abertura (5,4), faixa, primeiro bloco e o respiro de baixo têm de caber junto do título.
    secao(TITULO_SECAO_MUSCULOS, prontos[0] ? 5.4 + Math.min(ALTURA_FAIXA_DE_REGIAO + prontos[0].altura + 3, ALTURA_MAX_CAIXA) : 8 + 6);
    nota(prontos.length ? TEXTO_SECAO_MUSCULOS : TEXTO_SECAO_MUSCULOS_VAZIA);
    let regiaoAtual = '';
    for (const [n, p] of prontos.entries()) {
      const regiao = blocosMusculares[n].regiao;
      const abreRegiao = regiao !== regiaoAtual;
      // A faixa da região nunca fica sozinha no fim da página: ela e o primeiro bloco do grupo vão juntos.
      garantir((abreRegiao ? ALTURA_FAIXA_DE_REGIAO : 0) + p.altura + 3);
      if (abreRegiao) { y = desenharFaixaDeRegiao(doc, regiao, M, y, LARG); regiaoAtual = regiao; }
      doc.setFillColor(247, 249, 252); doc.setDrawColor(...BORDA); doc.setLineWidth(0.3);
      doc.roundedRect(M, y, LARG, p.altura, 2.2, 2.2, 'FD');
      doc.setFillColor(...AZUL); doc.roundedRect(M, y, 1.4, p.altura, 0.7, 0.7, 'F');
      desenharBlocoMusculos(doc, p, M + 6, y);
      y += p.altura + 3;
    }
    for (const n of notasMusculares) nota(n);
  }

  // --- Aviso: o relatório da foto não dispensa o fisioterapeuta ---------------
  const aviso = prepararAvisoDaAvaliacao(doc, LARG - 8);
  garantir(aviso.altura + RESPIRO_TITULO + 2);
  if (y > TOPO + 0.5) y += RESPIRO_TITULO;
  y = desenharAvisoDaAvaliacao(doc, aviso, M, y, LARG) + 3;

  // --- Rodapé e numeração em todas as páginas ------------------------------
  const rodape = quebrar(FRASE_RODAPE_SESSAO, LARG, 7.2);
  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    doc.setDrawColor(...BORDA); doc.setLineWidth(0.25); doc.line(M, 271.5, W - M, 271.5);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.2); doc.setTextColor(CINZA);
    rodape.forEach((ln, q) => doc.text(ln, M, 275.5 + q * 3.2));
    doc.text(`Página ${p} de ${total}`, W - M, 286, { align: 'right' });
    if (p > 1) {
      const cont = ajustarLinha(doc, (nome) => `Análise angular da sessão · ${nome} · ${d.data}`, paciente, { largura: LARG, tamanho: 7.2, minimo: 6 });
      doc.setFontSize(cont.tamanho);
      doc.text(cont.texto, M, 12.5);
    }
  }
  doc.setTextColor(20);

  molduraEmTodasPaginas(doc);
  const nomeArquivo = paciente.replace(/[^\w]+/g, '_').replace(/^_+|_+$/g, '') || 'PACIENTE';
  return { blob: doc.output('blob'), nome: `Analise_angular_sessao_${nomeArquivo}_${dataArquivo(d.data)}.pdf` };
}

/** Células "Variação" de uma linha: a subtração, ou "—" com o motivo curto por baixo. */
function variacaoDaLinha(l: LinhaPareada, largura: number, celula: (txt: string, largura: number, o?: { sub?: string; negrito?: boolean }) => Celula): Celula {
  if (l.diferenca !== null) return celula(variacaoTexto(l.diferenca, l.unidade), largura, { negrito: true });
  const motivos: Record<NonNullable<LinhaPareada['motivo']>, string> = {
    'falta-antes': 'não marcada antes',
    'falta-depois': 'não marcada agora',
    'unidades-diferentes': 'unidades diferentes',
    'lado-trocado': 'lado mudou',
  };
  return celula('—', largura, { sub: l.motivo ? motivos[l.motivo] : undefined });
}
