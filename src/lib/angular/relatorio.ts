import jsPDF from 'jspdf';
import '@/lib/pdf/patchJsPdf';
import { molduraEmTodasPaginas } from '@/lib/pdf/moldura';
import { nomeDocumento } from '@/lib/pdf/entrega';
import { addLogoToDoc } from '@/utils/pdfLogoHelper';
import { compararMedidas, grau, variacaoTexto, type MedidaSalva } from './comparar';
import type { LadoDoCorpo } from './laudoMusculos';
import { ROTULO_CONFIRMAR, fraseDosPontos, type PontosDaPosicao } from './sessao';
import { AVISO_AVALIACAO_TEXTO, AVISO_AVALIACAO_TITULO, ERRO_DO_METODO_GRAUS, ROTULO_NIVEL, TEXTO_SECAO_MUSCULOS, TEXTO_SECAO_MUSCULOS_VAZIA, linhasDoBloco, notasDaSecaoDeMusculos, secaoDeMusculos, type BlocoDeMusculos } from './laudoPostural';
import { TEXTO_SEM_HIPOTESE_DEFINIDA, linhasDoResultado, resultadoDaMedida, type LinhaDoResultado } from './resultadoDireto';
import type { PosicaoPostural } from './tiposSessao';

export const AZUL: [number, number, number] = [30, 58, 95];
export const CAB: [number, number, number] = [230, 237, 245];
export const BORDA: [number, number, number] = [208, 214, 222];
export const DOURADO: [number, number, number] = [234, 170, 20];

/** Troca os caracteres que a Helvetica do PDF não desenha por equivalentes simples. */
export const seguro = (s: string) => String(s).replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/−/g, '-').replace(/–/g, '-').replace(/—/g, '-').replace(/·/g, '-').replace(/→/g, '>').replace(/≈/g, '~').replace(/[‐‑]/g, '-').replace(/[“”″]/g, '"').replace(/[‘’′]/g, "'");

/** A fonte padrão do PDF (Helvetica) só desenha Latin-1: texto digitado fora dela (emoji, ideogramas) sairia como lixo e é omitido aqui. */
export const soLatin1 = (s: string) => seguro(s).replace(/[^\u0020-\u007e\u00a0-\u00ff]/g, '').replace(/\s+/g, ' ').trim().replace(/:$/, '').trim();

const PASSO_DA_FONTE = 0.5;
/** Largura do nome do paciente: termina antes da logo (que começa em x = 180 mm). */
const LARGURA_ATE_A_LOGO = 160;
/** Largura útil da página, entre as margens. */
const LARGURA_DA_PAGINA = 210 - 2 * 14;

function reduzirAteCaber(doc: jsPDF, txt: string, largura: number, tamanho: number, minimo: number): number {
  let tam = tamanho;
  doc.setFontSize(tam);
  while (tam > minimo && doc.getTextWidth(txt) > largura) {
    tam = Math.max(minimo, Math.round((tam - PASSO_DA_FONTE) * 10) / 10);
    doc.setFontSize(tam);
  }
  return tam;
}

/** Corta o fim do texto até caber em `largura`, trocando o que sobrou por "..."; a fonte atual do documento vale para a medida. */
function cortarAoCaber(doc: jsPDF, txt: string, largura: number): string {
  if (doc.getTextWidth(txt) <= largura) return txt;
  let corte = txt.trimEnd();
  while (corte.length > 1 && doc.getTextWidth(`${corte}...`) > largura) corte = corte.slice(0, -1).trimEnd();
  return `${corte}...`;
}

/**
 * Texto em até `linhasMax` linhas de `largura` mm, com a fonte e o negrito que o documento já está usando. Primeiro reduz o corpo
 * (de `tamanho` até `minimo`) para caber em uma linha; se ainda não couber, quebra no corpo mínimo e o que passar de `linhasMax`
 * linhas (ou uma palavra sem espaços maior que a linha) termina em "...". O documento fica com o corpo devolvido.
 */
export function ajustarTexto(doc: jsPDF, txt: string, o: { largura: number; tamanho: number; minimo: number; linhasMax?: number }): { linhas: string[]; tamanho: number } {
  const linhasMax = o.linhasMax ?? 2;
  const seguroTxt = seguro(txt);
  const tamanho = reduzirAteCaber(doc, seguroTxt, o.largura, o.tamanho, o.minimo);
  if (doc.getTextWidth(seguroTxt) <= o.largura) return { linhas: [seguroTxt], tamanho };
  const quebradas = doc.splitTextToSize(seguroTxt, o.largura) as string[];
  const linhas = quebradas.slice(0, linhasMax);
  if (quebradas.length > linhasMax) linhas[linhasMax - 1] = `${linhas[linhasMax - 1]}...`;
  return { linhas: linhas.map((ln) => cortarAoCaber(doc, ln, o.largura)), tamanho };
}

/**
 * Uma linha só: reduz o corpo até o mínimo e, se mesmo assim não couber, corta a parte variável (o nome) com "...", mantendo o resto
 * da linha (a data) à vista.
 */
export function ajustarLinha(doc: jsPDF, montar: (variavel: string) => string, variavel: string, o: { largura: number; tamanho: number; minimo: number }): { texto: string; tamanho: number } {
  const tamanho = reduzirAteCaber(doc, seguro(montar(variavel)), o.largura, o.tamanho, o.minimo);
  let corte = variavel.trimEnd();
  let texto = seguro(montar(corte));
  while (doc.getTextWidth(texto) > o.largura && corte.length > 1) {
    corte = corte.slice(0, -1).trimEnd();
    texto = seguro(montar(`${corte}...`));
  }
  return { texto, tamanho };
}

/**
 * Cabeçalho comum dos relatórios angulares: logo, título, paciente e filete dourado. Devolve o y onde o conteúdo começa.
 * Nome do paciente e linha de baixo (data e profissional) encolhem e, se preciso, quebram: nada passa da página nem encosta na logo.
 */
export async function cabecalhoDoRelatorio(doc: jsPDF, o: { titulo: string; paciente: string; subtitulo: string; logoUrl?: string }): Promise<number> {
  const W = 210, M = 14;
  let y = 18;
  try { await addLogoToDoc(doc, W - M - 16, 10, 16, o.logoUrl); } catch { /* logo é opcional */ }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.setTextColor(...AZUL); doc.text(seguro(o.titulo), M, y); y += 7;
  doc.setTextColor(20);
  const nome = ajustarTexto(doc, o.paciente, { largura: LARGURA_ATE_A_LOGO, tamanho: 11.5, minimo: 8.5 });
  nome.linhas.forEach((ln, i) => doc.text(ln, M, y + i * 4));
  y += 5 + (nome.linhas.length - 1) * 4;
  doc.setFont('helvetica', 'normal'); doc.setTextColor(90);
  const subtitulo = ajustarTexto(doc, o.subtitulo, { largura: LARGURA_DA_PAGINA, tamanho: 9, minimo: 7 });
  subtitulo.linhas.forEach((ln, i) => doc.text(ln, M, y + i * 3.6));
  y += 4 + (subtitulo.linhas.length - 1) * 3.6;
  doc.setDrawColor(...DOURADO); doc.setLineWidth(0.5); doc.line(M, y, M + 28, y);
  doc.setDrawColor(...BORDA); doc.setLineWidth(0.25); doc.line(M + 28, y, W - M, y); y += 7;
  doc.setTextColor(20);
  return y;
}

/** Título de seção: barrinha azul e texto em negrito na linha de base `y`. */
export function tituloDeSecao(doc: jsPDF, txt: string, y: number) {
  const M = 14;
  doc.setFillColor(...AZUL); doc.roundedRect(M, y - 3.6, 1.4, 5, 0.7, 0.7, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(...AZUL); doc.text(seguro(txt), M + 4, y); doc.setTextColor(20);
}

const LARGURA_ROTULO = 40;
export const TITULO_SECAO_MUSCULOS = 'Possíveis grupos musculares e incômodos (hipóteses)';

/** Altura da faixa com o nome da região, mais o respiro que a separa do primeiro bloco do grupo. */
export const ALTURA_FAIXA_DE_REGIAO = 6.4 + 2;

/** Faixa clara com o nome da região, no estilo das faixas de região da tabela-resumo da sessão; devolve o y logo abaixo dela. */
export function desenharFaixaDeRegiao(doc: jsPDF, nome: string, x: number, y: number, largura: number): number {
  doc.setFillColor(...CAB); doc.roundedRect(x, y, largura, 6.4, 1.4, 1.4, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...AZUL);
  doc.text(seguro(nome), x + 4, y + 4.3);
  doc.setTextColor(20);
  return y + ALTURA_FAIXA_DE_REGIAO;
}

export interface BlocoDeMusculosPronto {
  titulo: string[];
  condicional: string[];
  linhas: { rotulo: string[]; texto: string[]; apoio: boolean }[];
  altura: number;
}

/**
 * Quebra o bloco de hipóteses na largura dada (já descontada a margem da caixa) e calcula a altura que ele ocupa.
 * `semMusculos` deixa de fora as linhas de tensos e fracos (o PDF de uma posição já as mostrou na tabela de resultados).
 */
export function prepararBlocoMusculos(doc: jsPDF, b: BlocoDeMusculos, largura: number, comVista: boolean, opcoes: { semMusculos?: boolean } = {}): BlocoDeMusculosPronto {
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8.8);
  const titulo = doc.splitTextToSize(seguro(`${comVista ? `${b.vista}: ` : ''}${b.medidas.join(' · ')}`), largura) as string[];
  const rotulos = linhasDoBloco(b, opcoes).map((l) => ({ ...l, rotulo: doc.splitTextToSize(seguro(l.rotulo), LARGURA_ROTULO - 3) as string[] }));
  doc.setFont('helvetica', 'italic'); doc.setFontSize(7.8);
  const condicional = b.condicional ? doc.splitTextToSize(seguro(b.condicional), largura) as string[] : [];
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
  const linhas = rotulos.map((l) => ({
    rotulo: l.rotulo,
    texto: doc.splitTextToSize(seguro(l.texto), largura - LARGURA_ROTULO) as string[],
    apoio: l.apoio,
  }));
  const altura = 1 + titulo.length * 4 + (condicional.length ? condicional.length * 3.5 + 1 : 0)
    + linhas.reduce((soma, l) => soma + Math.max(l.texto.length, l.rotulo.length) * 3.6 + 1, 0) + 1;
  return { titulo, condicional, linhas, altura };
}

/** Desenha o bloco com o topo em `y`; devolve o y logo abaixo dele. */
export function desenharBlocoMusculos(doc: jsPDF, p: BlocoDeMusculosPronto, x: number, y: number): number {
  let yy = y + 1;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8.8); doc.setTextColor(...AZUL);
  for (const ln of p.titulo) { yy += 4; doc.text(ln, x, yy - 0.8); }
  if (p.condicional.length) {
    doc.setFont('helvetica', 'italic'); doc.setFontSize(7.8); doc.setTextColor(150, 90, 0);
    for (const ln of p.condicional) { yy += 3.5; doc.text(ln, x, yy - 0.7); }
    yy += 1;
  }
  for (const l of p.linhas) {
    const n = Math.max(l.texto.length, l.rotulo.length);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...AZUL);
    l.rotulo.forEach((ln, q) => doc.text(ln, x, yy + 3 + q * 3.6));
    doc.setFont('helvetica', 'normal'); doc.setTextColor(l.apoio ? 95 : 20);
    l.texto.forEach((ln, q) => doc.text(ln, x + LARGURA_ROTULO, yy + 3 + q * 3.6));
    yy += n * 3.6 + 1;
  }
  doc.setTextColor(20);
  return yy + 1;
}

/** Aviso fixo de que o laudo da foto não dispensa o exame do fisioterapeuta: sai em todo relatório angular. */
export function prepararAvisoDaAvaliacao(doc: jsPDF, largura: number): { texto: string[]; altura: number } {
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.1);
  const texto = doc.splitTextToSize(seguro(AVISO_AVALIACAO_TEXTO), largura) as string[];
  return { texto, altura: 10 + texto.length * 3.7 };
}

export function desenharAvisoDaAvaliacao(doc: jsPDF, aviso: { texto: string[]; altura: number }, x: number, y: number, largura: number): number {
  doc.setFillColor(255, 247, 224); doc.setDrawColor(...DOURADO); doc.setLineWidth(0.5);
  doc.roundedRect(x, y, largura, aviso.altura, 2.2, 2.2, 'FD');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(...AZUL);
  doc.text(seguro(AVISO_AVALIACAO_TITULO), x + 4, y + 5.6);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.1); doc.setTextColor(20);
  aviso.texto.forEach((ln, q) => doc.text(ln, x + 4, y + 10.2 + q * 3.7));
  return y + aviso.altura;
}

export interface DadosRelatorioAngular {
  paciente: string;
  profissional?: string;
  logoUrl?: string;
  /** dd/mm/aaaa */
  data: string;
  vistaNome: string;
  /** Análise livre (sem vista): este texto ocupa o lugar de "Vista <vistaNome>" no subtítulo, por exemplo "Análise livre: elevação do braço direito". */
  tituloDaAnalise?: string;
  medidas: MedidaSalva[];
  metodo: 'automatica_conferida' | 'marcacao_manual';
  /** Como os pontos foram marcados (sugeridos pelo modelo, ajustados à mão, só à mão); omitir quando não se sabe. */
  pontos?: PontosDaPosicao;
  /** `data` (dd/mm/aaaa) vem vazia quando a data da avaliação anterior não é conhecida. */
  anterior?: { data: string; medidas: MedidaSalva[] } | null;
  /** Avisos de comparabilidade com a avaliação anterior (os mesmos que a tela mostra); saem sob a tabela. */
  avisos?: string[];
  /** Foto com as marcações já desenhadas (data URL JPEG), se o profissional quiser incluí-la. */
  imagem?: { url: string; w: number; h: number } | null;
  /** Frase extra para o rodapé (ex.: correção de nível aplicada). */
  notaExtra?: string;
  /** Posição da foto, para levantar as hipóteses de grupos musculares; sem ela (análise livre) o relatório não traz essa seção. */
  posicaoDoLaudo?: PosicaoPostural;
  /** Idade do paciente em anos, para os cortes e avisos que mudam em menores de 18; omitir quando não se sabe. */
  idadeAnos?: number | null;
}

const dataArquivo = (br: string) => br.split('/').reverse().join('-');

type Cor = [number, number, number];

const LARANJA: Cor = [240, 138, 36];
const COR_LEVE: Cor = [176, 112, 0];
const COR_ACENTUADO: Cor = [186, 52, 36];
const COR_CONDICIONAL: Cor = [150, 90, 0];
const FAIXA_ACENTUADO: Cor = [200, 70, 45];

const PAG_W = 210, PAG_M = 14, PAG_LARG = PAG_W - 2 * PAG_M;
/** Até onde o conteúdo desce na página (o rodapé de método tem o seu lugar mais abaixo, só na última página). */
const LIMITE_Y = 283;
const PRIMEIRO_Y = 18;
const ALTURA_DO_CABECALHO = 9.2;
const LARGURA_DO_ICONE = 11.5;
const RECUO_DOS_ROTULOS = 1.8;
const FOTO_MAX = 118, FOTO_MIN = 62;

const alturaDaLinha = (tam: number) => tam * 0.3528 * 1.2;
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

interface Faixa { x: number; w: number }
interface Colunas { medida: Faixa; valor: Faixa; resultado: Faixa | null; musculos: Faixa | null }

/** A tabela só ganha a coluna que tem o que dizer: sem lado em nenhuma linha não há "Resultado"; sem hipótese em nenhuma, não há "Músculos". */
function colunasDaTabela(comResultado: boolean, comMusculos: boolean): Colunas {
  if (comResultado && comMusculos) return { medida: { x: 17, w: 31 }, valor: { x: 49, w: 19 }, resultado: { x: 69, w: 55 }, musculos: { x: 126, w: 67 } };
  if (comResultado) return { medida: { x: 17, w: 46 }, valor: { x: 64, w: 24 }, resultado: { x: 90, w: 104 }, musculos: null };
  if (comMusculos) return { medida: { x: 17, w: 40 }, valor: { x: 58, w: 24 }, resultado: null, musculos: { x: 84, w: 110 } };
  return { medida: { x: 17, w: 100 }, valor: { x: 120, w: 60 }, resultado: null, musculos: null };
}

interface Trecho {
  txt: string;
  estilo: 'normal' | 'bold' | 'italic';
  tam: number;
  cor: Cor | number;
  /** Escrito à esquerda da primeira linha do trecho, que fica recuada (grupos "Tensos" e "Fracos"). */
  rotulo?: string;
  /** Usa a largura toda da célula, sem o recuo dos rótulos. */
  semRecuo?: boolean;
}

interface LinhaEscrita { t: string; estilo: Trecho['estilo']; tam: number; cor: Cor | number; x: number; rotulo?: string }
interface Celula { x: number; linhas: LinhaEscrita[]; altura: number }

/** Quebra cada trecho na largura da célula e devolve as linhas prontas para desenhar e a altura que ocupam. */
function montarCelula(doc: jsPDF, trechos: Trecho[], x: number, largura: number, recuo = 0): Celula {
  const linhas: LinhaEscrita[] = [];
  let altura = 0;
  for (const tr of trechos) {
    doc.setFont('helvetica', tr.estilo);
    doc.setFontSize(tr.tam);
    const recuoDoTrecho = tr.semRecuo ? 0 : recuo;
    const partes = doc.splitTextToSize(seguro(tr.txt), largura - recuoDoTrecho) as string[];
    partes.forEach((t, k) => {
      linhas.push({ t, estilo: tr.estilo, tam: tr.tam, cor: tr.cor, x: x + recuoDoTrecho, ...(k === 0 && tr.rotulo ? { rotulo: tr.rotulo } : {}) });
      altura += alturaDaLinha(tr.tam);
    });
  }
  return { x, linhas, altura };
}

function celulaDeMusculos(doc: jsPDF, l: LinhaDoResultado, faixa: Faixa): Celula {
  const mus = l.musculos;
  if (mus && mus.partes.length) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.9);
    const recuo = Math.max(...mus.partes.map((p) => doc.getTextWidth(seguro(p.rotulo)))) + RECUO_DOS_ROTULOS;
    const trechos: Trecho[] = [
      ...(mus.condicional ? [{ txt: 'Só se o exame confirmar a alteração:', estilo: 'italic' as const, tam: 6.8, cor: COR_CONDICIONAL, semRecuo: true }] : []),
      ...mus.partes.map((p) => ({ txt: p.texto, estilo: 'normal' as const, tam: 7.3, cor: 30, rotulo: p.rotulo })),
    ];
    return montarCelula(doc, trechos, faixa.x, faixa.w, recuo);
  }
  if (mus?.semHipotese) return montarCelula(doc, [{ txt: `Sem hipótese com apoio em estudo (${mus.semHipotese}).`, estilo: 'italic', tam: 7, cor: 110 }], faixa.x, faixa.w);
  if (l.semHipoteseDefinida) return montarCelula(doc, [{ txt: TEXTO_SEM_HIPOTESE_DEFINIDA, estilo: 'italic', tam: 7, cor: 135 }], faixa.x, faixa.w);
  return montarCelula(doc, [], faixa.x, faixa.w);
}

interface LinhaPronta { dados: LinhaDoResultado; altura: number; medida: Celula; valor: Celula; resultado: Celula | null; musculos: Celula | null }

function prepararLinha(doc: jsPDF, l: LinhaDoResultado, col: Colunas, comIcone: boolean): LinhaPronta {
  const apagada = l.alinhado;
  const medida = montarCelula(doc, [
    { txt: l.nome, estilo: 'normal', tam: 8.4, cor: apagada ? 110 : 20 },
    ...(l.nota ? [{ txt: l.nota, estilo: 'normal' as const, tam: 6.8, cor: 125 }] : []),
  ], col.medida.x, col.medida.w);
  const valor = montarCelula(doc, [
    { txt: `${l.valor}${l.estimativa ? ' *' : ''}`, estilo: 'bold', tam: 9.4, cor: apagada ? 110 : 20 },
    ...(l.nivel ? [{ txt: ROTULO_NIVEL[l.nivel], estilo: 'bold' as const, tam: 7, cor: l.nivel === 'acentuado' ? COR_ACENTUADO : COR_LEVE }] : []),
  ], col.valor.x, col.valor.w);

  let resultado: Celula | null = null;
  if (col.resultado) {
    const r = l.resultado;
    const recuo = comIcone ? LARGURA_DO_ICONE : 0;
    const trechos: Trecho[] = r
      ? [
        { txt: r.titulo, estilo: apagada ? 'normal' : 'bold', tam: 8.2, cor: apagada ? 120 : 20 },
        ...(r.apoio ? [{ txt: r.apoio, estilo: 'normal' as const, tam: 7, cor: 100 }] : []),
      ]
      : [{ txt: '-', estilo: 'normal', tam: 8.4, cor: 150 }];
    resultado = montarCelula(doc, trechos, col.resultado.x + recuo, col.resultado.w - recuo);
  }
  const musculos = col.musculos ? celulaDeMusculos(doc, l, col.musculos) : null;

  const maior = Math.max(medida.altura, valor.altura, resultado?.altura ?? 0, musculos?.altura ?? 0);
  return { dados: l, altura: Math.max(7, maior + 3.4), medida, valor, resultado, musculos };
}

function desenharCelula(doc: jsPDF, c: Celula, y: number) {
  let yy = y + 1.7;
  for (const ln of c.linhas) {
    const base = yy + ln.tam * 0.3528 * 0.82;
    if (ln.rotulo) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.9);
      doc.setTextColor(...AZUL);
      doc.text(seguro(ln.rotulo), c.x, base);
    }
    doc.setFont('helvetica', ln.estilo);
    doc.setFontSize(ln.tam);
    if (typeof ln.cor === 'number') doc.setTextColor(ln.cor);
    else doc.setTextColor(...ln.cor);
    doc.text(ln.t, ln.x, base);
    yy += alturaDaLinha(ln.tam);
  }
}

/** Reta inclinada entre dois pontos: o lado mais alto leva a bolinha laranja. Em frente o D do cliente fica à esquerda de quem olha; em costas, à direita. */
function desenharIconeDeLado(doc: jsPDF, x: number, y: number, alto: LadoDoCorpo, vista: 'frente' | 'costas') {
  const esquerdaDoDesenho = vista === 'costas' ? 'E' : 'D';
  const altoNaEsquerda = (alto === 'direito') === (esquerdaDoDesenho === 'D');
  const xa = x + 1.5, xb = x + 8.5, meio = y + 2.7, dy = 1.5;
  const ya = altoNaEsquerda ? meio - dy : meio + dy;
  const yb = altoNaEsquerda ? meio + dy : meio - dy;
  const branco: Cor = [255, 255, 255];
  doc.setDrawColor(...AZUL);
  doc.setLineWidth(0.45);
  doc.line(xa, ya, xb, yb);
  doc.setLineWidth(0.35);
  doc.setFillColor(...(altoNaEsquerda ? LARANJA : branco));
  doc.circle(xa, ya, 1.05, 'FD');
  doc.setFillColor(...(altoNaEsquerda ? branco : LARANJA));
  doc.circle(xb, yb, 1.05, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.6);
  doc.setTextColor(100);
  doc.text(esquerdaDoDesenho, xa, y + 7.3, { align: 'center' });
  doc.text(esquerdaDoDesenho === 'D' ? 'E' : 'D', xb, y + 7.3, { align: 'center' });
}

function desenharLinha(doc: jsPDF, p: LinhaPronta, col: Colunas, y: number, primeira: boolean, vista: 'frente' | 'costas' | null) {
  if (!primeira) {
    doc.setDrawColor(...BORDA);
    doc.setLineWidth(0.15);
    doc.line(PAG_M + 2, y, PAG_W - PAG_M - 2, y);
  }
  if (p.dados.nivel) {
    doc.setFillColor(...(p.dados.nivel === 'acentuado' ? FAIXA_ACENTUADO : DOURADO));
    doc.roundedRect(PAG_M + 0.9, y + 0.9, 1.1, p.altura - 1.8, 0.5, 0.5, 'F');
  }
  for (const c of [p.medida, p.valor, p.resultado, p.musculos]) {
    if (c) desenharCelula(doc, c, y);
  }
  const alto = p.dados.resultado?.alto;
  if (alto && vista && col.resultado) desenharIconeDeLado(doc, col.resultado.x, y + 1.3, alto, vista);
  doc.setTextColor(20);
}

function desenharCabecalhoDaTabela(doc: jsPDF, y: number, col: Colunas) {
  doc.setFillColor(...CAB);
  doc.roundedRect(PAG_M, y, PAG_LARG, ALTURA_DO_CABECALHO, 2.2, 2.2, 'F');
  doc.rect(PAG_M, y + ALTURA_DO_CABECALHO - 2.2, PAG_LARG, 2.2, 'F');
  doc.setDrawColor(...BORDA);
  doc.setLineWidth(0.3);
  doc.line(PAG_M, y + ALTURA_DO_CABECALHO, PAG_W - PAG_M, y + ALTURA_DO_CABECALHO);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.3);
  doc.setTextColor(...AZUL);
  doc.text('Medida', col.medida.x, y + 5.6);
  doc.text('Valor', col.valor.x, y + 5.6);
  if (col.resultado) doc.text('Resultado', col.resultado.x, y + 5.6);
  if (col.musculos) {
    doc.text('Músculos que podem estar envolvidos', col.musculos.x, y + 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(95);
    doc.text('hipóteses, a conferir no exame físico', col.musculos.x, y + 7.2);
  }
}

/** As frases sob a tabela: só explicam o que aparece nela (sem desenho de lado, não falam de D e E). */
function textosDaLegenda(linhas: LinhaDoResultado[], comIcone: boolean, comGruposMusculares: boolean): string[] {
  const alinhado = linhas.some((l) => l.alinhado) ? `Alinhado: até ${ERRO_DO_METODO_GRAUS}° do ideal (erro do método).` : '';
  const desenho = comIcone ? 'D e E: lado direito e esquerdo do cliente. No desenho, a bolinha laranja é o lado mais alto; ele não mostra o tamanho do desnível.' : '';
  return [
    [alinhado, desenho].filter(Boolean).join(' '),
    linhas.some((l) => l.estimativa) ? `* ${maiuscula(ROTULO_CONFIRMAR)} a marcação na foto.` : '',
    linhas.some((l) => l.emCm) ? 'cm: estimativa pela escala marcada na foto; vale para pontos à mesma distância da câmera.' : '',
    comGruposMusculares ? 'Músculos: hipóteses tiradas só da foto (tensos ou encurtados; fracos ou inibidos), para o fisioterapeuta conferir no exame físico; não são diagnóstico. Incômodos, condutas e fontes estão nos detalhes a seguir.' : '',
  ].filter(Boolean);
}

export const TITULO_DETALHES_DAS_HIPOTESES = 'Detalhes das hipóteses: incômodos, condutas e fontes';

export async function gerarRelatorioAngular(d: DadosRelatorioAngular): Promise<{ blob: Blob; nome: string }> {
  const paciente = nomeDocumento(d.paciente);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const novaPagina = () => {
    doc.addPage();
    return PRIMEIRO_Y;
  };
  const vista = d.posicaoDoLaudo === 'frente' || d.posicaoDoLaudo === 'costas' ? d.posicaoDoLaudo : null;

  const subtitulo = `${d.tituloDaAnalise ? soLatin1(d.tituloDaAnalise) : `Vista ${d.vistaNome}`} · ${d.data}${d.profissional ? ` · ${d.profissional}` : ''}`;
  let y = await cabecalhoDoRelatorio(doc, { titulo: 'Análise angular', paciente, subtitulo, logoUrl: d.logoUrl });
  const titulo = (txt: string) => {
    tituloDeSecao(doc, txt, y);
    y += 5;
  };

  // A tabela é montada antes da foto: o tamanho da foto depende da altura que ela e a legenda ocupam.
  const linhas = linhasDoResultado(d.medidas, { posicao: d.posicaoDoLaudo, idadeAnos: d.idadeAnos });
  const colunas = colunasDaTabela(linhas.some((l) => l.resultado), linhas.some((l) => l.musculos));
  // Análise livre (só ferramentas): a tabela segue sendo "Medidas", sem coluna de resultado nem de músculos.
  const nomeDaTabela = colunas.resultado || colunas.musculos ? 'Resultados' : 'Medidas';
  const comIcone = !!vista && !!colunas.resultado && linhas.some((l) => l.resultado?.alto);
  const prontas = linhas.map((l) => prepararLinha(doc, l, colunas, comIcone));
  const alturaDaTabela = ALTURA_DO_CABECALHO + prontas.reduce((s, p) => s + p.altura, 0) + 1;

  const avisosNaLegenda = d.anterior ? [] : d.avisos ?? [];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  const legenda = [...textosDaLegenda(linhas, comIcone, linhas.some((l) => l.musculos?.partes.length)), ...avisosNaLegenda]
    .flatMap((t) => doc.splitTextToSize(seguro(t), PAG_LARG) as string[]);
  const alturaDaLegenda = legenda.length * 3.15;

  if (d.imagem) {
    const prop = d.imagem.w / d.imagem.h;
    const sobra = LIMITE_Y - 2 - y - 8 - 5 - alturaDaTabela - 5 - alturaDaLegenda;
    const h = Math.max(FOTO_MIN, Math.min(FOTO_MAX, PAG_LARG / prop, sobra)), w = h * prop;
    const x = PAG_M + (PAG_LARG - w) / 2;
    doc.setFillColor(255, 255, 255); doc.setDrawColor(...BORDA); doc.setLineWidth(0.4);
    doc.roundedRect(x - 1.5, y - 1.5, w + 3, h + 3, 2.5, 2.5, 'FD');
    doc.addImage(d.imagem.url, 'JPEG', x, y, w, h, undefined, 'FAST');
    y += h + 8;
  }

  // Tabela de resultados: se não couber, passa para a página seguinte entre uma linha e outra, com o cabeçalho de novo.
  titulo(nomeDaTabela);
  const grupos: LinhaPronta[][] = [[]];
  let espaco = LIMITE_Y - y - ALTURA_DO_CABECALHO - 1;
  for (const p of prontas) {
    if (p.altura > espaco && grupos[grupos.length - 1].length) {
      grupos.push([]);
      espaco = LIMITE_Y - (PRIMEIRO_Y + 6) - ALTURA_DO_CABECALHO - 1;
    }
    grupos[grupos.length - 1].push(p);
    espaco -= p.altura;
  }
  grupos.forEach((g, gi) => {
    if (gi > 0) {
      y = novaPagina();
      titulo(`${nomeDaTabela} (continuação)`);
    }
    const altura = ALTURA_DO_CABECALHO + g.reduce((s, p) => s + p.altura, 0) + 1;
    doc.setFillColor(255, 255, 255); doc.setDrawColor(...BORDA); doc.setLineWidth(0.3);
    doc.roundedRect(PAG_M, y, PAG_LARG, altura, 2.2, 2.2, 'FD');
    desenharCabecalhoDaTabela(doc, y, colunas);
    let yy = y + ALTURA_DO_CABECALHO;
    g.forEach((p, i) => {
      desenharLinha(doc, p, colunas, yy, i === 0, vista);
      yy += p.altura;
    });
    y += altura + 5;
  });

  if (y + alturaDaLegenda > LIMITE_Y) y = novaPagina();
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.2); doc.setTextColor(100);
  for (const ln of legenda) {
    doc.text(ln, PAG_M, y);
    y += 3.15;
  }
  y += 3;
  doc.setTextColor(20);

  // Rodapé de método: reserva o lugar dele no fim da última página.
  const rodape = doc.splitTextToSize(seguro(`${d.metodo === 'automatica_conferida' ? fraseDosPontos(d.metodo, d.pontos) : 'Pontos marcados manualmente pelo profissional.'} ${d.notaExtra ?? 'Os ângulos usam a horizontal e a vertical da foto como referência e valem para acompanhar a evolução entre fotos feitas do mesmo jeito.'} Medida de acompanhamento, não é diagnóstico.`), PAG_LARG) as string[];
  const limite = LIMITE_Y - rodape.length * 3.3;
  const garantir = (h: number) => {
    if (y + h > limite) y = novaPagina();
  };

  // Frases que a tabela não diz sozinha: ressalvas do método (curvas da coluna, ordem dos pontos do pé) e a leitura das ferramentas livres.
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.8);
  const frases = linhas.flatMap((l) => (l.observacao ? [doc.splitTextToSize(seguro(l.observacao), PAG_LARG - 12) as string[]] : []));
  if (frases.length) {
    const altBox = frases.reduce((s, q) => s + q.length * 4 + 1.6, 0) + 5;
    garantir(altBox + 8);
    titulo(linhas.some((l) => l.resultado) ? 'Observações das medidas' : 'Leitura');
    doc.setFillColor(247, 249, 252); doc.setDrawColor(...BORDA); doc.setLineWidth(0.3);
    doc.roundedRect(PAG_M, y, PAG_LARG, altBox, 2.2, 2.2, 'FD');
    doc.setFillColor(...AZUL); doc.roundedRect(PAG_M, y, 1.4, altBox, 0.7, 0.7, 'F');
    let yy = y + 5.2;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.8); doc.setTextColor(20);
    for (const q of frases) {
      doc.text(q, PAG_M + 6, yy);
      yy += q.length * 4 + 1.6;
    }
    y += altBox + 5;
  }

  // Comparação com a avaliação anterior: a tabela de sempre (Agora, Antes, Variação), depois dos resultados.
  if (d.anterior) {
    const dataAnterior = d.anterior.data?.trim() ?? '';
    const comparadas = compararMedidas(d.medidas, d.anterior.medidas).flatMap((l) => (l.atual ? [{ ...l, atual: l.atual }] : []));
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
    const nomes = comparadas.map((l) => doc.splitTextToSize(seguro(l.nome), 70) as string[]);
    const alturas = nomes.map((n) => (n.length > 1 ? 3.9 * n.length + 1.4 : 5));
    const alturaCab = 6.4;
    const altTab = alturaCab + alturas.reduce((s, a) => s + a, 0);
    doc.setFontSize(7.4);
    const notas = [...(dataAnterior ? [] : ['Data da avaliação anterior não informada.']), 'A variação é a diferença entre os dois números; não mostra o lado, que está nos resultados de cada avaliação. Se o lado mudou, ela não é calculada.', ...(d.avisos ?? [])]
      .flatMap((n) => doc.splitTextToSize(seguro(n), PAG_LARG) as string[]);
    garantir(5 + altTab + 4 + notas.length * 3.3 + 2);
    titulo(dataAnterior ? `Comparação com a avaliação de ${dataAnterior}` : 'Comparação com a avaliação anterior');
    const cols = [PAG_M + 4, 92, 120, 152];
    doc.setFillColor(255, 255, 255); doc.setDrawColor(...BORDA); doc.setLineWidth(0.3);
    doc.roundedRect(PAG_M, y, PAG_LARG, altTab, 2.2, 2.2, 'FD');
    doc.setFillColor(...CAB); doc.roundedRect(PAG_M, y, PAG_LARG, alturaCab, 2.2, 2.2, 'F'); doc.rect(PAG_M, y + alturaCab - 2.2, PAG_LARG, 2.2, 'F');
    doc.setDrawColor(...BORDA); doc.line(PAG_M, y + alturaCab, PAG_W - PAG_M, y + alturaCab);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(...AZUL);
    const t = (txt: string, x: number, yy: number) => doc.text(seguro(txt), x, yy);
    t('Medida', cols[0], y + 4.7); t('Agora', cols[1], y + 4.7);
    t(dataAnterior ? `Antes (${dataAnterior})` : 'Antes', cols[2], y + 4.7); t('Variação', cols[3], y + 4.7);
    let topo = y + alturaCab;
    comparadas.forEach((l, i) => {
      if (i > 0) {
        doc.setDrawColor(...BORDA); doc.setLineWidth(0.15);
        doc.line(PAG_M + 2, topo, PAG_W - PAG_M - 2, topo);
      }
      const base = topo + 3.8;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(20);
      nomes[i].forEach((ln, k) => doc.text(ln, cols[0], base + k * 3.9));
      t(grau(l.atual.graus, l.atual.unidade), cols[1], base);
      t(grau(l.anterior?.graus, l.atual.unidade), cols[2], base);
      doc.setFont('helvetica', 'bold');
      t(variacaoTexto(l.variacao, l.atual.unidade), cols[3], base);
      topo += alturas[i];
    });
    y += altTab + 4;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.4); doc.setTextColor(100);
    for (const ln of notas) {
      doc.text(ln, PAG_M, y);
      y += 3.3;
    }
    y += 1.5;
    doc.setTextColor(20);
  }

  // Detalhes das hipóteses: os músculos já estão na tabela, aqui ficam incômodos, condutas e fontes, com o lado escrito.
  const muscular = d.posicaoDoLaudo
    ? secaoDeMusculos([{ posicao: d.posicaoDoLaudo, medidas: d.medidas }], d.idadeAnos ?? null, { ladoDoItem: (i) => resultadoDaMedida(i.medida)?.ladoDosMusculos ?? null })
    : null;
  const notasMusculares = muscular ? notasDaSecaoDeMusculos(muscular, false) : [];
  if (muscular && (muscular.blocos.length || notasMusculares.length)) {
    const blocos = muscular.blocos.map((b) => prepararBlocoMusculos(doc, b, PAG_LARG - 12, false, { semMusculos: true }));
    // Título (2 + 5), frase de abertura (4) e o primeiro grupo (faixa, bloco e o respiro de baixo) têm de caber juntos.
    garantir(2 + 5 + 4 + (blocos[0] ? ALTURA_FAIXA_DE_REGIAO + blocos[0].altura + 3 : 7));
    y += 2;
    titulo(blocos.length ? TITULO_DETALHES_DAS_HIPOTESES : TITULO_SECAO_MUSCULOS);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.8); doc.setTextColor(100);
    doc.text(seguro(blocos.length ? TEXTO_SECAO_MUSCULOS : TEXTO_SECAO_MUSCULOS_VAZIA), PAG_M, y);
    y += 4;
    let regiaoAtual = '';
    for (const [n, p] of blocos.entries()) {
      const regiao = muscular.blocos[n].regiao;
      const abreRegiao = regiao !== regiaoAtual;
      garantir((abreRegiao ? ALTURA_FAIXA_DE_REGIAO : 0) + p.altura + 3);
      if (abreRegiao) {
        y = desenharFaixaDeRegiao(doc, regiao, PAG_M, y, PAG_LARG);
        regiaoAtual = regiao;
      }
      doc.setFillColor(247, 249, 252); doc.setDrawColor(...BORDA); doc.setLineWidth(0.3);
      doc.roundedRect(PAG_M, y, PAG_LARG, p.altura, 2.2, 2.2, 'FD');
      doc.setFillColor(...AZUL); doc.roundedRect(PAG_M, y, 1.4, p.altura, 0.7, 0.7, 'F');
      desenharBlocoMusculos(doc, p, PAG_M + 6, y);
      y += p.altura + 3;
    }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.6); doc.setTextColor(100);
    for (const nota of notasMusculares) {
      const ls = doc.splitTextToSize(seguro(nota), PAG_LARG) as string[];
      garantir(ls.length * 3.4 + 1);
      for (const ln of ls) {
        doc.text(ln, PAG_M, y + 2);
        y += 3.4;
      }
      y += 1;
    }
    doc.setTextColor(20);
  }
  const aviso = prepararAvisoDaAvaliacao(doc, PAG_LARG - 8);
  garantir(aviso.altura + 3);
  y += 3;
  desenharAvisoDaAvaliacao(doc, aviso, PAG_M, y, PAG_LARG);

  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.4); doc.setTextColor(110);
  doc.text(rodape, PAG_M, 287 - rodape.length * 3.3);

  molduraEmTodasPaginas(doc);
  return { blob: doc.output('blob'), nome: `Analise_angular_${paciente.replace(/[^\w]+/g, '_')}_${dataArquivo(d.data)}.pdf` };
}
