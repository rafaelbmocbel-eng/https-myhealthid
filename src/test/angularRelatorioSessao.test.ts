import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/utils/pdfLogoHelper', () => ({ addLogoToDoc: vi.fn(async () => {}) }));

interface Escrita { pagina: number; texto: string; x: number; y: number; tam: number; larg: number; alinhamento: string; estilo: string }
interface Caixa { pagina: number; x: number; y: number; w: number; h: number; estilo: string }
interface Figura { pagina: number; x: number; y: number; w: number; h: number; dados: string }
interface Circulo { pagina: number; x: number; y: number; r: number; cor: string }
/** Retângulo sem canto arredondado, com a cor de preenchimento da hora: o jsPDF devolve a cor em hexadecimal arredondada. */
interface Retangulo { pagina: number; x: number; y: number; w: number; h: number; cor: string }
const escritas: Escrita[] = [];
const caixas: Caixa[] = [];
const figuras: Figura[] = [];
const circulos: Circulo[] = [];
const retangulos: Retangulo[] = [];

interface DocPdf {
  text: (txt: string | string[], x: number, y: number, op?: { align?: string }) => unknown;
  roundedRect: (x: number, y: number, w: number, h: number, rx: number, ry: number, estilo?: string) => unknown;
  rect: (x: number, y: number, w: number, h: number, estilo?: string) => unknown;
  addImage: (dados: string, formato: string, x: number, y: number, w: number, h: number, ...resto: unknown[]) => unknown;
  circle: (x: number, y: number, r: number, estilo?: string) => unknown;
  getFillColor: () => string;
  getCurrentPageInfo: () => { pageNumber: number };
  getFontSize: () => number;
  getFont: () => { fontStyle: string };
  getTextWidth: (txt: string) => number;
}

// Embrulha o jsPDF para anotar texto, caixas e fotos com a página e as coordenadas: o conteúdo do PDF gerado não é texto legível no teste.
vi.mock('jspdf', async (importarOriginal) => {
  const original = await importarOriginal<{ default: new (...args: unknown[]) => DocPdf }>();
  const Real = original.default;
  function Embrulhado(this: unknown, ...args: unknown[]) {
    const doc = new Real(...args);
    const pagina = () => doc.getCurrentPageInfo().pageNumber;
    const text = doc.text.bind(doc);
    doc.text = (txt, x, y, op) => {
      const linha = Array.isArray(txt) ? txt.join(' ') : String(txt);
      escritas.push({ pagina: pagina(), texto: linha, x, y, tam: doc.getFontSize(), larg: doc.getTextWidth(linha), alinhamento: op?.align ?? 'left', estilo: doc.getFont().fontStyle });
      return text(txt, x, y, op);
    };
    const roundedRect = doc.roundedRect.bind(doc);
    doc.roundedRect = (x, y, w, h, rx, ry, estilo) => {
      caixas.push({ pagina: pagina(), x, y, w, h, estilo: estilo ?? '' });
      return roundedRect(x, y, w, h, rx, ry, estilo);
    };
    const rect = doc.rect.bind(doc);
    doc.rect = (x, y, w, h, estilo) => {
      retangulos.push({ pagina: pagina(), x, y, w, h, cor: doc.getFillColor() });
      return rect(x, y, w, h, estilo);
    };
    const addImage = doc.addImage.bind(doc);
    doc.addImage = (dados, formato, x, y, w, h, ...resto) => {
      figuras.push({ pagina: pagina(), x, y, w, h, dados });
      return addImage(dados, formato, x, y, w, h, ...resto);
    };
    const circle = doc.circle.bind(doc);
    doc.circle = (x, y, r, estilo) => {
      circulos.push({ pagina: pagina(), x, y, r, cor: doc.getFillColor() });
      return circle(x, y, r, estilo);
    };
    return doc;
  }
  Object.assign(Embrulhado, Real);
  Embrulhado.prototype = Real.prototype;
  return { ...original, default: Embrulhado };
});

import { addLogoToDoc } from '@/utils/pdfLogoHelper';
import { seguro, gerarRelatorioAngular, type DadosRelatorioAngular } from '../lib/angular/relatorio';
import {
  FRASE_NIVEL_AUSENTE, FRASE_RODAPE_SESSAO, LARGURA_MAX_FOTO_PDF, NOTA_MEMBROS_SUPERIORES, TITULO_RESUMO_POR_REGIAO,
  fraseDoMetodo, gerarRelatorioSessao, paresMembrosSuperiores,
  type DadosRelatorioSessao, type VistaDoRelatorioSessao,
} from '../lib/angular/relatorioSessao';
import { LEGENDA_DO_RESUMO, TEXTO_DA_CONFERENCIA, TEXTO_DA_CONFERENCIA_SEM_ALERTA, TITULO_DA_CONFERENCIA } from '../lib/angular/resumoPorRegiao';
import { LEGENDA_DO_QUADRO } from '../lib/angular/quadroDoResumo';
import type { MedidaSalva } from '../lib/angular/comparar';

// JPEG 1x1 válido; o teste troca a altura e a largura declaradas no cabeçalho para dar proporção à foto (o jsPDF só lê o cabeçalho).
const JPEG_1X1 = '/9j/4AAQSkZJRgABAQAAAAAAAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AH//Z';
function foto(largura: number, altura: number): string {
  const bytes = Buffer.from(JPEG_1X1, 'base64');
  const i = bytes.indexOf(Buffer.from([0xff, 0xc0]));
  bytes.writeUInt16BE(altura, i + 5);
  bytes.writeUInt16BE(largura, i + 7);
  return `data:image/jpeg;base64,${bytes.toString('base64')}`;
}

const lerPdf = (blob: Blob) => new Promise<string>((ok) => {
  const leitor = new FileReader();
  leitor.onload = () => ok(Buffer.from(leitor.result as ArrayBuffer).toString('latin1'));
  leitor.readAsArrayBuffer(blob);
});
const paginasDoPdf = (bruto: string) => (bruto.match(/\/Type \/Page\b/g) ?? []).length;

const m = (id: string, graus: number, extra: Partial<MedidaSalva> = {}): MedidaSalva => ({ id, graus, ...extra });
const pontos = (sugeridas: string[], ajustadas: string[], soMao: string[]) => ({ sugeridas, ajustadas, soMao });
const vista = (posicao: VistaDoRelatorioSessao['posicao'], vistaNome: string, medidas: MedidaSalva[], extra: Partial<VistaDoRelatorioSessao> = {}): VistaDoRelatorioSessao =>
  ({ posicao, vistaNome, medidas, metodo: 'marcacao_manual', ...extra });
const base = { paciente: 'Maria da Conceição', profissional: 'Dr. Rafael', data: '05/10/2026' };

async function gerar(vistas: VistaDoRelatorioSessao[], extra: Partial<DadosRelatorioSessao> = {}) {
  escritas.length = 0; caixas.length = 0; figuras.length = 0; retangulos.length = 0;
  const r = await gerarRelatorioSessao({ ...base, vistas, ...extra });
  const bruto = await lerPdf(r.blob);
  const texto = escritas.map((e) => e.texto).join(' ');
  return { ...r, bruto, texto, paginas: paginasDoPdf(bruto), escritas: [...escritas], caixas: [...caixas], figuras: [...figuras], retangulos: [...retangulos] };
}

// Os títulos de seção e de posição são os únicos textos em 10,5 pt.
const titulos = (r: { escritas: Escrita[] }) => r.escritas.filter((e) => e.tam === 10.5).map((e) => e.texto);
const FRENTE_COM_MEMBROS: MedidaSalva[] = [
  m('ombros', 2.1, { texto: 'Linha dos ombros: 2,1° com a horizontal, lado direito mais alto.' }),
  m('braco-d', 6.2, { sentido: 'cotovelo afastado do tronco' }),
  m('braco-e', 3.1, { sentido: 'cotovelo afastado do tronco' }),
  m('carregamento-d', 11.5, { sentido: 'valgo' }),
  m('carregamento-e', 8, { sentido: 'varo' }),
  m('punho-d', 4.4),
  m('punho-e', 2.2),
];
const PERFIL_D = [m('cva', 48.3), m('braco-d', 5, { sentido: 'cotovelo à frente do ombro' }), m('cotovelo-perfil', 12.2)];
const PERFIL_E = [m('cva', 50.1), m('braco-e', 3.3, { sentido: 'cotovelo à frente do ombro' }), m('cotovelo-perfil', 9.8)];
const COSTAS = [m('ombros', 1, { texto: 'Linha dos ombros: 1,0° com a horizontal, lado esquerdo mais alto.' }), m('braco-d', 4.1, { sentido: 'cotovelo junto do tronco' }), m('braco-e', 4.9, { sentido: 'cotovelo junto do tronco' })];

const quatroPosicoes = (largura = 600, altura = 800): VistaDoRelatorioSessao[] => [
  vista('frente', 'Frente', FRENTE_COM_MEMBROS, { imagem: foto(largura, altura), metodo: 'automatica_conferida', pontos: pontos(['ombros', 'braco-d', 'braco-e'], ['ombros', 'braco-d', 'braco-e'], ['carregamento-d', 'carregamento-e', 'punho-d', 'punho-e']), notaNivel: 'foto nivelada em 1,8° (correção aplicada).' }),
  vista('perfil_d', 'Perfil direito', PERFIL_D, { imagem: foto(largura, altura), metodo: 'automatica_conferida', pontos: pontos(['braco-d', 'cotovelo-perfil'], [], ['cva']) }),
  vista('perfil_e', 'Perfil esquerdo', PERFIL_E, { imagem: foto(altura, largura), metodo: 'automatica_conferida' }),
  vista('costas', 'Costas', COSTAS, { imagem: foto(largura, altura) }),
];

beforeEach(() => { escritas.length = 0; caixas.length = 0; figuras.length = 0; circulos.length = 0; retangulos.length = 0; });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

// ---------------------------------------------------------------------------
describe('textos puros', () => {
  it('seguro troca o que a Helvetica do PDF não desenha e deixa o resto como está', () => {
    expect(seguro('a → b “x” ‘y’ ≥ 3 ≤ 4 − 5 – 6 — 7 · 8 ≈ 9 ‑ 10 ′ ″')).toBe('a > b "x" \'y\' >= 3 <= 4 - 5 - 6 - 7 - 8 ~ 9 - 10 \' "');
    expect(seguro('Ângulo 12,5° à direita: ação')).toBe('Ângulo 12,5° à direita: ação');
  });

  it('método automático nunca diz que o profissional conferiu os pontos e diz a verdade sobre quantas medidas vieram do modelo, quantas foram ajustadas e quantas foram marcadas à mão', () => {
    const sem = fraseDoMetodo('automatica_conferida');
    expect(sem).toContain('Pontos sugeridos por detecção automática (confirmar na foto)');
    expect(sem).toContain('O modelo marca o centro da articulação, não o ponto ósseo.');
    expect(sem).not.toMatch(/conferid|ajustada|só à mão/i);
    expect(fraseDoMetodo('automatica_conferida', pontos(['ombros', 'quadris', 'braco-d'], ['ombros'], ['punho-d', 'carregamento-d'])))
      .toBe('Pontos sugeridos por detecção automática (confirmar na foto) em 3 medidas, 1 ajustada à mão; 2 medidas marcadas só à mão. O modelo marca o centro da articulação, não o ponto ósseo.');
    expect(fraseDoMetodo('automatica_conferida', pontos(['ombros', 'quadris'], [], [])))
      .toBe('Pontos sugeridos por detecção automática (confirmar na foto) em 2 medidas, nenhuma ajustada à mão. Os pontos dos ombros ficaram onde o modelo os sugeriu, sem ajuste para a margem superior. O modelo marca o centro da articulação, não o ponto ósseo.');
    expect(fraseDoMetodo('automatica_conferida', pontos(['quadris', 'braco-d'], [], [])))
      .toBe('Pontos sugeridos por detecção automática (confirmar na foto) em 2 medidas, nenhuma ajustada à mão. O modelo marca o centro da articulação, não o ponto ósseo.');
    expect(fraseDoMetodo('automatica_conferida', pontos(['ombros', 'quadris'], ['ombros'], []))).not.toMatch(/margem superior/);
    const PONTOS_OMBROS = 'Os pontos dos ombros ficaram onde o modelo os sugeriu, sem ajuste para a margem superior.';
    const PONTOS_CABECA = 'Os pontos da cabeça ficaram onde o modelo os sugeriu, sem ajuste para o lóbulo da orelha.';
    expect(fraseDoMetodo('automatica_conferida', pontos(['cabeca', 'quadris'], [], []))).toContain(PONTOS_CABECA);
    expect(fraseDoMetodo('automatica_conferida', pontos(['cabeca', 'quadris'], [], []))).not.toContain(PONTOS_OMBROS);
    expect(fraseDoMetodo('automatica_conferida', pontos(['ombros', 'cabeca'], [], []))).toContain(`${PONTOS_OMBROS} ${PONTOS_CABECA}`);
    expect(fraseDoMetodo('automatica_conferida', pontos(['cabeca'], ['cabeca'], []))).not.toMatch(/ficaram onde o modelo/);
    expect(fraseDoMetodo('automatica_conferida', pontos(['quadris'], [], ['cabeca']))).not.toMatch(/ficaram onde o modelo/);
    expect(fraseDoMetodo('automatica_conferida', pontos([], [], ['ombros']))).not.toMatch(/margem superior/);
    expect(fraseDoMetodo('automatica_conferida', pontos(['ombros'], ['ombros'], ['punho-d'])))
      .toContain('em 1 medida, 1 ajustada à mão; 1 medida marcada só à mão.');
    expect(fraseDoMetodo('automatica_conferida', pontos(['a', 'b', 'c'], ['a', 'b', 'c'], [])))
      .toContain('em 3 medidas, 3 ajustadas à mão.');
  });

  it('método manual diz que foi marcado à mão e não fala em detecção', () => {
    expect(fraseDoMetodo('marcacao_manual', pontos(['ombros'], ['ombros'], []))).toBe('Pontos marcados manualmente pelo profissional.');
  });
});

// ---------------------------------------------------------------------------
describe('membros superiores: pares direito x esquerdo (valores calculados à mão)', () => {
  it('frente: D menos E com uma casa; lados opostos (valgo e varo), lado só de um membro e unidades diferentes não se subtraem', () => {
    const g = paresMembrosSuperiores([
      { posicao: 'frente', medidas: [
        m('braco-d', 6.2, { sentido: 'cotovelo afastado do tronco' }), m('braco-e', 3.1, { sentido: 'cotovelo afastado do tronco' }),
        m('carregamento-d', 11.5, { sentido: 'valgo' }), m('carregamento-e', 8, { sentido: 'varo' }),
        m('punho-d', 4.4),
        m('punho-d', 1, { unidade: 'cm' }),
      ] },
    ]);
    expect(g).toHaveLength(1);
    expect(g[0].titulo).toBe('Frente');
    const [braco, carregamento, punho] = g[0].linhas;
    expect(braco.nome).toBe('Alinhamento do braço');
    expect(braco.diferenca).toBe(3.1);
    expect(braco.motivoSemDiferenca).toBeNull();
    expect(carregamento.nome).toBe('Ângulo de carregamento do cotovelo (estimativa por foto)');
    expect(carregamento.diferenca).toBeNull();
    expect(carregamento.motivoSemDiferenca).toBe('sentidos diferentes');
    expect(punho.direito?.graus).toBe(1);
    expect(punho.esquerdo).toBeNull();
    expect(punho.diferenca).toBeNull();
    expect(punho.motivoSemDiferenca).toBe('falta um dos lados');
  });

  it('unidades diferentes entre D e E: sem diferença', () => {
    const g = paresMembrosSuperiores([{ posicao: 'frente', medidas: [m('punho-d', 4, { unidade: 'cm' }), m('punho-e', 4)] }]);
    expect(g[0].linhas[0].diferenca).toBeNull();
    expect(g[0].linhas[0].motivoSemDiferenca).toBe('unidades diferentes');
  });

  it('diferença arredondada em uma casa sem ruído de ponto flutuante e com sinal de E maior que D', () => {
    const g = paresMembrosSuperiores([{ posicao: 'costas', medidas: [m('braco-d', 0.3), m('braco-e', 0.1), m('punho-d', 4.1), m('punho-e', 4.9)] }]);
    expect(g[0].titulo).toBe('Costas');
    expect(g[0].linhas.map((l) => l.diferenca)).toEqual([0.2, -0.8]);
  });

  it('perfil: o direito vem da foto do perfil direito e o esquerdo da foto do perfil esquerdo, inclusive o cotovelo de perfil (id sem lado)', () => {
    const g = paresMembrosSuperiores([
      { posicao: 'perfil_d', medidas: PERFIL_D },
      { posicao: 'perfil_e', medidas: PERFIL_E },
    ]);
    expect(g).toHaveLength(1);
    expect(g[0].titulo).toBe('Perfil direito (foto do lado direito) e perfil esquerdo (foto do lado esquerdo)');
    const [braco, cotovelo] = g[0].linhas;
    expect([braco.direito?.graus, braco.esquerdo?.graus, braco.diferenca]).toEqual([5, 3.3, 1.7]);
    expect(cotovelo.nome).toBe('Flexão/extensão do cotovelo');
    expect([cotovelo.direito?.graus, cotovelo.esquerdo?.graus, cotovelo.diferenca]).toEqual([12.2, 9.8, 2.4]);
  });

  it('medida do lado oposto dentro da foto de perfil não vira o lado da foto', () => {
    const g = paresMembrosSuperiores([{ posicao: 'perfil_d', medidas: [m('braco-e', 7), m('braco-d', 2)] }]);
    expect(g[0].linhas).toHaveLength(1);
    expect(g[0].linhas[0].direito?.graus).toBe(2);
    expect(g[0].linhas[0].esquerdo).toBeNull();
  });

  it('perfil sem lado informado nunca se pareia com perfil direito ou esquerdo: fica em grupo próprio', () => {
    const g = paresMembrosSuperiores([
      { posicao: 'perfil_d', medidas: [m('braco-d', 5)] },
      { posicao: 'perfil_sem_lado', medidas: [m('braco-e', 2)] },
    ]);
    expect(g.map((x) => x.titulo)).toEqual(['Perfil direito (foto do lado direito) e perfil esquerdo (foto do lado esquerdo)', 'Perfil (lado não informado)']);
    expect(g[0].linhas[0].esquerdo).toBeNull();
    expect(g[0].linhas[0].diferenca).toBeNull();
    expect(g[1].linhas[0].direito).toBeNull();
    expect(g[1].linhas[0].diferenca).toBeNull();
  });

  it('só entram medidas de membro superior; desníveis, joelho e cabeça ficam de fora, e sem membros não há grupo', () => {
    const g = paresMembrosSuperiores([
      { posicao: 'frente', medidas: [m('ombros', 2), m('cotovelos', 1), m('escapulas', 3), m('joelho-d', 5), m('joelho-e', 4), m('cabeca', 2), m('pelve', 1)] },
      { posicao: 'costas', medidas: [] },
    ]);
    expect(g).toEqual([]);
  });

  it('ordem dos grupos: frente, costas, perfil, perfil sem lado; grupo vazio não aparece', () => {
    const g = paresMembrosSuperiores([
      { posicao: 'perfil_sem_lado', medidas: [m('braco-d', 1), m('braco-e', 1)] },
      { posicao: 'costas', medidas: [m('braco-d', 1), m('braco-e', 1)] },
      { posicao: 'perfil_e', medidas: [m('braco-e', 1)] },
      { posicao: 'frente', medidas: [m('braco-d', 1), m('braco-e', 1)] },
    ]);
    expect(g.map((x) => x.titulo.split(' ')[0])).toEqual(['Frente', 'Costas', 'Perfil', 'Perfil']);
    expect(g[3].titulo).toBe('Perfil (lado não informado)');
  });
});

// ---------------------------------------------------------------------------
describe('PDF da sessão: uma posição', () => {
  const frente = [m('ombros', 2.1, { texto: 'Linha dos ombros: 2,1° com a horizontal, lado direito mais alto.' }), m('cotovelos', 1.4, { texto: 'Linha dos cotovelos: 1,4° com a horizontal, lado esquerdo mais alto.' })];

  it('1 página, seções esperadas, nome com "sessao" e nenhuma foto nem tabela de membros superiores', async () => {
    const r = await gerar([vista('frente', 'Frente', frente)]);
    expect(r.nome).toBe('Analise_angular_sessao_MARIA_DA_CONCEICAO_2026-10-05.pdf');
    expect(r.blob.size).toBeGreaterThan(1000);
    expect(r.paginas).toBe(1);
    expect(titulos(r)).toEqual(['Posições feitas e não feitas', 'Resumo por região (da cabeça aos pés)', 'Frente', 'Como foi medido', 'Possíveis grupos musculares e incômodos (hipóteses)']);
    expect(r.texto).toContain('A avaliação do fisioterapeuta é necessária');
    expect(r.texto).toContain('Nenhuma região acima do erro do método tem hipótese de grupo muscular a levantar.');
    expect(r.texto).toContain('Dentro do erro do método (3°), sem hipótese: Ombros (frente).');
    expect(r.texto).toContain('Análise angular da sessão');
    expect(r.texto).toContain('1 posição feita - 05/10/2026 - Dr. Rafael');
    expect(r.texto).toContain('Página 1 de 1');
    expect(r.figuras).toHaveLength(0);
    expect(r.bruto).not.toContain('Membros superiores');
  });

  it('as posições não feitas aparecem como não feitas', async () => {
    const r = await gerar([vista('frente', 'Frente', frente)]);
    const linhas = r.escritas.filter((e) => e.texto === 'Não feita nesta sessão');
    expect(linhas).toHaveLength(3);
    expect(r.escritas.filter((e) => e.texto.startsWith('Feita -')).map((e) => e.texto)).toEqual(['Feita - 2 medidas - marcação manual - sem foto neste relatório']);
    expect(r.texto).toContain('Foto não incluída neste relatório');
  });

  it('sem avaliação anterior não há colunas Antes e Variação; com avaliação anterior elas aparecem com a data', async () => {
    const sem = await gerar([vista('frente', 'Frente', frente)]);
    expect(sem.escritas.some((e) => e.texto === 'Variação' || e.texto.startsWith('Antes'))).toBe(false);
    const com = await gerar([vista('frente', 'Frente', frente, { anterior: { data: '01/09/2026', medidas: [m('ombros', 3.4, { texto: 'lado direito mais alto' })] } })]);
    expect(com.escritas.some((e) => e.texto === 'Antes (01/09/2026)')).toBe(true);
    expect(com.escritas.some((e) => e.texto === 'Variação')).toBe(true);
  });

  it('uma posição com muitas medidas continua em outra página repetindo o cabeçalho da tabela, sem passar do limite do conteúdo', async () => {
    const muitas = Array.from({ length: 45 }, (_, i) => m('livre', 10 + i, { texto: `Ângulo livre ${i}: ${10 + i},0°.` })).map((x, i) => ({ ...x, id: `livre-${i}` }));
    const r = await gerar([vista('frente', 'Frente', muitas)]);
    // 45 linhas de pelo menos 6,4 mm passam de 280 mm: não cabem em uma página de 250 mm de conteúdo.
    const paginasDaTabela = r.escritas.filter((e) => e.texto === 'Medida').map((e) => e.pagina);
    expect(paginasDaTabela.length).toBeGreaterThanOrEqual(2);
    expect(r.escritas.find((e) => e.texto === 'livre-0')?.pagina).toBe(paginasDaTabela[0]);
    expect(r.escritas.find((e) => e.texto === 'livre-44')?.pagina).toBe(paginasDaTabela[paginasDaTabela.length - 1]);
    expect(Math.max(...r.escritas.filter((e) => e.y < 271).map((e) => e.y))).toBeLessThanOrEqual(268);
  });

  it('sessão sem nenhuma posição e posição sem medidas não quebram e dizem isso', async () => {
    const vazia = await gerar([]);
    expect(vazia.paginas).toBe(1);
    expect(vazia.texto).toContain('Nenhuma posição registrada nesta sessão.');
    expect(vazia.texto).toContain('0 posições feitas');
    const semMedidas = await gerar([vista('costas', 'Costas', [])]);
    expect(semMedidas.texto).toContain('Sem medidas registradas');
    expect(semMedidas.texto).toContain('Nenhuma medida registrada nesta posição.');
    expect(semMedidas.texto).toContain('0 posições feitas');
  });

  it('nome vazio da posição usa o rótulo padrão', async () => {
    const r = await gerar([vista('perfil_sem_lado', '  ', frente)]);
    expect(titulos(r)).toContain('Perfil (lado não informado)');
    expect(r.escritas.some((e) => e.texto.startsWith('Feita -') && e.tam === 8.5)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe('PDF da sessão: quatro posições', () => {
  it('sem fotos e uma medida cada: 2 páginas (o conteúdo de 4 blocos passa de uma página e nunca de duas)', async () => {
    const r = await gerar([
      vista('frente', 'Frente', [m('ombros', 2)]), vista('perfil_d', 'Perfil direito', [m('cva', 48)]),
      vista('perfil_e', 'Perfil esquerdo', [m('cva', 50)]), vista('costas', 'Costas', [m('ombros', 1)]),
    ]);
    expect(r.paginas).toBe(2);
    expect(r.escritas.filter((e) => /^Página \d de \d$/.test(e.texto)).map((e) => e.texto)).toEqual(['Página 1 de 2', 'Página 2 de 2']);
    expect(r.escritas.filter((e) => e.texto === 'Não feita nesta sessão')).toHaveLength(0);
    expect(r.texto).toContain('4 posições feitas');
  });

  it('com foto de 95 mm e seis medidas por posição: de 3 a 6 páginas, número de páginas igual ao do arquivo e nas legendas', async () => {
    const seis = Array.from({ length: 6 }, (_, i) => m(`livre-${i}`, 10 + i));
    const r = await gerar(['frente', 'perfil_d', 'perfil_e', 'costas'].map((p) => vista(p as 'frente', p, seis, { imagem: foto(600, 800) })));
    expect(r.paginas).toBeGreaterThanOrEqual(3);
    expect(r.paginas).toBeLessThanOrEqual(6);
    expect(r.escritas.filter((e) => /^Página \d+ de \d+$/.test(e.texto)).map((e) => e.texto)).toEqual(Array.from({ length: r.paginas }, (_, i) => `Página ${i + 1} de ${r.paginas}`));
  });

  it('seções: posições, resumo por região, um bloco por posição, membros superiores; sem miniaturas, sem "Leitura" e sem tabela por posição quando não há avaliação anterior', async () => {
    const r = await gerar(quatroPosicoes());
    const t = titulos(r);
    expect(t.slice(0, 2)).toEqual(['Posições feitas e não feitas', 'Resumo por região (da cabeça aos pés)']);
    expect(t).not.toContain('Fotos da sessão');
    expect(t).not.toContain('Leitura');
    expect(t.filter((x) => ['Frente', 'Perfil direito', 'Perfil esquerdo', 'Costas'].includes(x))).toEqual(['Frente', 'Perfil direito', 'Perfil esquerdo', 'Costas']);
    expect(t.filter((x) => x === 'Como foi medido')).toHaveLength(4);
    expect(t.slice(-2)).toEqual(['Membros superiores', 'Possíveis grupos musculares e incômodos (hipóteses)']);
    expect(r.escritas.some((e) => e.texto === 'Diferença (D - E)')).toBe(true);
    expect(r.escritas.some((e) => e.texto === 'Variação')).toBe(false);
  });

  it('as posições saem na ordem de fotografar, qualquer que seja a ordem dos dados', async () => {
    const r = await gerar([...quatroPosicoes()].reverse());
    expect(titulos(r).filter((x) => ['Frente', 'Perfil direito', 'Perfil esquerdo', 'Costas'].includes(x))).toEqual(['Frente', 'Perfil direito', 'Perfil esquerdo', 'Costas']);
  });

  it('fotos sem repetição: cada foto aparece uma vez só, sob o título da sua posição, e entra no arquivo uma vez só', async () => {
    const r = await gerar(quatroPosicoes());
    expect(r.figuras).toHaveLength(4);
    const posicaoDe = (nome: string) => r.escritas.find((e) => e.tam === 10.5 && e.texto === nome)!;
    ['Frente', 'Perfil direito', 'Perfil esquerdo', 'Costas'].forEach((nome, i) => {
      const titulo = posicaoDe(nome);
      const f = r.figuras[i];
      expect(f.pagina, nome).toBe(titulo.pagina);
      expect(f.y, nome).toBeGreaterThan(titulo.y);
      // A foto é a primeira coisa depois do título: nenhum texto de 8 a 10 pt entre os dois.
      expect(r.escritas.filter((e) => e.pagina === titulo.pagina && e.y > titulo.y && e.y < f.y), nome).toHaveLength(0);
    });
    expect(r.bruto.match(/\/Subtype \/Image/g)?.length ?? 0).toBeLessThanOrEqual(4);
    expect(r.escritas.filter((e) => e.tam === 8 && e.alinhamento === 'center')).toHaveLength(0);
  });

  it('as fotos não passam de 95 mm de altura e mantêm a proporção', async () => {
    const r = await gerar(quatroPosicoes());
    const grandes = r.figuras.filter((f) => f.h > 60);
    expect(grandes).toHaveLength(4);
    for (const f of grandes) expect(f.h).toBeLessThanOrEqual(95);
    const retrato = grandes[0];
    expect(retrato.w / retrato.h).toBeCloseTo(600 / 800, 3);
    const paisagem = grandes[2];
    expect(paisagem.w / paisagem.h).toBeCloseTo(800 / 600, 3);
  });

  it('método e correção de nível por posição, cada um no bloco da sua posição', async () => {
    const r = await gerar(quatroPosicoes());
    const indices = (nome: string) => r.escritas.findIndex((e) => e.tam === 10.5 && e.texto === nome);
    const bloco = (de: string, ate: string) => r.escritas.slice(indices(de), indices(ate)).map((e) => e.texto).join(' ');
    const frente = bloco('Frente', 'Perfil direito');
    expect(frente).toContain('Método: Pontos sugeridos por detecção automática (confirmar na foto) em 3 medidas, 3 ajustadas à mão; 4 medidas marcadas só à mão.');
    expect(frente).toContain('Correção de nível: foto nivelada em 1,8° (correção aplicada).');
    const perfilD = bloco('Perfil direito', 'Perfil esquerdo');
    expect(perfilD).toContain('em 2 medidas, nenhuma ajustada à mão; 1 medida marcada só à mão.');
    expect(perfilD).toContain(`Correção de nível: ${FRASE_NIVEL_AUSENTE}`);
    expect(perfilD).not.toContain('foto nivelada');
    const perfilE = bloco('Perfil esquerdo', 'Costas');
    expect(perfilE).toContain('Pontos sugeridos por detecção automática');
    expect(perfilE).not.toContain('ajustada');
    const costas = bloco('Costas', 'Membros superiores');
    expect(costas).toContain('Método: Pontos marcados manualmente pelo profissional.');
    expect(costas).not.toContain('detecção automática');
  });

  it('quem lê não entende que tudo veio do modelo: ombros e quadris sugeridos e aceitos, carregamento, punho e escápula só à mão', async () => {
    const r = await gerar([vista('frente', 'Frente', FRENTE_COM_MEMBROS, {
      metodo: 'automatica_conferida', pontos: pontos(['ombros', 'quadris'], [], ['carregamento-d', 'carregamento-e', 'punho-d', 'punho-e', 'escapulas']),
    })]);
    expect(r.texto).toContain('em 2 medidas, nenhuma ajustada à mão; 5 medidas marcadas só à mão.');
    // "nenhuma medida ajustada" sozinho, sem dizer que há medidas só à mão, era o texto que enganava.
    expect(r.texto).not.toContain('nenhuma medida ajustada à mão');
    // O resumo da posição também não diz só "detecção automática".
    expect(r.escritas.some((e) => e.tam === 8.5 && e.texto.startsWith('Feita -') && e.texto.includes('detecção automática e marcação manual'))).toBe(true);
    // A nota da tabela direito x esquerdo não atribui ao modelo os pontos marcados à mão.
    const nota = r.escritas.map((e) => e.texto).join(' ');
    expect(nota).toContain('Pontos sugeridos pela detecção automática');
    expect(nota).toContain('os demais foram marcados à mão');
    expect(nota).not.toContain('e o modelo marca o centro da articulação');
  });

  it('resumo das posições: só detecção automática, só marcação manual ou as duas, conforme os pontos', async () => {
    const r = await gerar([
      vista('frente', 'Frente', [m('ombros', 2)], { metodo: 'automatica_conferida', pontos: pontos(['ombros'], [], []) }),
      vista('perfil_d', 'Perfil direito', [m('cva', 48), m('braco-d', 5)], { metodo: 'automatica_conferida', pontos: pontos(['braco-d'], [], ['cva']) }),
      vista('perfil_e', 'Perfil esquerdo', [m('cva', 50)], { metodo: 'automatica_conferida' }),
      vista('costas', 'Costas', [m('ombros', 1)]),
    ]);
    const linhas = r.escritas.filter((e) => e.tam === 8.5 && e.texto.startsWith('Feita -')).map((e) => e.texto);
    expect(linhas).toEqual([
      'Feita - 1 medida - detecção automática - sem foto neste relatório',
      'Feita - 2 medidas - detecção automática e marcação manual - sem foto neste relatório',
      'Feita - 1 medida - detecção automática - sem foto neste relatório',
      'Feita - 1 medida - marcação manual - sem foto neste relatório',
    ]);
  });

  it('membros superiores: Direito, Esquerdo e a diferença D - E de cada plano, com a ressalva de ângulo projetado', async () => {
    const r = await gerar(quatroPosicoes());
    const i = r.escritas.findIndex((e) => e.tam === 10.5 && e.texto === 'Membros superiores');
    const secao = r.escritas.slice(i).map((e) => e.texto).join(' ');
    for (const esperado of ['Direito', 'Esquerdo', 'Diferença (D - E)', '+3,1°', '+2,2°', '-0,8°', '+1,7°', '+2,4°', 'sentidos diferentes', 'Frente', 'Costas']) expect(secao).toContain(esperado);
    // Valgo (11,5°) e varo (8,0°) são lados opostos: nada de 3,5.
    expect(secao).not.toMatch(/[+-]3,5/);
    expect(secao).toContain('Ângulos projetados no plano da foto');
    expect(secao).toContain('estimativa a confirmar');
    expect(NOTA_MEMBROS_SUPERIORES).toContain('estimativa a confirmar');
    // A tabela cabe numa página e fica inteira em uma só.
    expect(r.escritas.filter((e) => e.texto === 'Diferença (D - E)')).toHaveLength(1);
  });

  it('duas posições por página: a primeira vem inteira (95 mm) no alto e a segunda encolhe (de 70 a 95 mm) para caber, com o "Como foi medido", no que sobra', async () => {
    const r = await gerar(quatroPosicoes());
    const grandes = r.figuras.filter((f) => f.h > 60);
    expect(grandes).toHaveLength(4);
    for (const f of grandes) {
      expect(f.h).toBeGreaterThanOrEqual(70);
      expect(f.h).toBeLessThanOrEqual(95);
    }
    expect(grandes[1].pagina).toBe(grandes[0].pagina);
    expect(grandes[3].pagina).toBe(grandes[2].pagina);
    expect(grandes[0].h).toBe(95);
    expect(grandes[2].h).toBe(95);
    expect(grandes[1].h).toBeLessThan(95);
    expect(grandes[3].h).toBeLessThan(95);
    // A foto de cada posição não fica separada do "Como foi medido" dela.
    const metodos = r.escritas.filter((e) => e.tam === 10.5 && e.texto === 'Como foi medido');
    grandes.forEach((f, i) => {
      expect(metodos[i].pagina).toBe(f.pagina);
      expect(metodos[i].y).toBeGreaterThan(f.y + f.h);
    });
  });

  it('com uma foto só e poucas medidas, a foto vem inteira, de 95 mm, na primeira página', async () => {
    const r = await gerar([vista('frente', 'Frente', [m('ombros', 2)], { imagem: foto(600, 800) })]);
    expect(r.figuras).toHaveLength(1);
    expect(r.figuras[0].h).toBe(95);
    expect(r.figuras[0].pagina).toBe(1);
  });

  it('perfil sem lado ao lado de perfil direito: nada de diferença entre eles', async () => {
    const r = await gerar([
      vista('perfil_d', 'Perfil direito', [m('braco-d', 5, { sentido: 'cotovelo à frente do ombro' })]),
      vista('perfil_sem_lado', 'Perfil (lado não informado)', [m('braco-e', 2, { sentido: 'cotovelo à frente do ombro' })]),
    ]);
    expect(r.texto).toContain('Perfil (lado não informado)');
    expect(r.texto).not.toMatch(/\+3,0°/);
    expect(r.escritas.filter((e) => e.tam === 8.5 && e.texto.startsWith('Feita -'))).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
describe('PDF da sessão: comparação com a avaliação anterior', () => {
  const agora = [
    m('ombros', 2.1, { texto: 'Linha dos ombros: 2,1° com a horizontal, lado direito mais alto.' }),
    m('cotovelos', 1.4, { texto: 'Linha dos cotovelos: 1,4° com a horizontal, lado esquerdo mais alto.' }),
    m('braco-d', 6.2, { sentido: 'cotovelo afastado do tronco' }),
    m('joelho-d', 7),
    m('joelho-e', 5),
  ];
  const antes = [
    m('ombros', 3.4, { texto: 'Linha dos ombros: 3,4°, lado direito mais alto.' }),
    m('cotovelos', 2, { texto: 'Linha dos cotovelos: 2,0°, lado direito mais alto.' }),
    m('braco-d', 2, { unidade: 'cm' }),
    m('joelho-d', 5),
    m('punho-e', 3),
  ];

  it('variação é só agora menos antes; lado trocado e unidade diferente não se subtraem; falta de um lado é explicada', async () => {
    const r = await gerar([vista('frente', 'Frente', agora, { anterior: { data: '01/09/2026', medidas: antes } })]);
    const celulas = r.escritas.map((e) => e.texto);
    expect(celulas).toContain('-1,3°');
    expect(celulas).toContain('+2,0°');
    expect(celulas).toContain('lado mudou');
    expect(celulas).toContain('unidades diferentes');
    expect(celulas).toContain('não marcada antes');
    expect(r.texto).toContain('Marcadas só na avaliação anterior (não marcadas agora): Alinhamento antebraço-mão esquerdo.');
    // 1,4 - 2,0 e 1,4 + 2,0 seriam as contas erradas do cotovelo (lado direito para lado esquerdo).
    expect(r.texto).not.toMatch(/[+-]0,6°/);
    expect(r.texto).not.toMatch(/[+-]3,4°/);
    expect(r.texto).toContain('não indica melhora nem piora');
  });

  const AVISO_NIVEL = 'Frente: na avaliação anterior a foto foi nivelada (correção de 1,8°); nesta não consta correção de nível. Os ângulos podem não ser comparáveis.';

  it('os avisos de comparabilidade da posição saem sob a tabela dela, antes do "Como foi medido", no mesmo texto da tela', async () => {
    const r = await gerar([vista('frente', 'Frente', agora, { anterior: { data: '01/09/2026', medidas: antes }, avisos: [AVISO_NIVEL, 'Frente: outro aviso de comparação.'] })]);
    const i = (texto: string) => r.escritas.findIndex((e) => e.texto === texto || e.texto.startsWith(texto));
    expect(r.texto).toContain(AVISO_NIVEL);
    expect(r.texto).toContain('Frente: outro aviso de comparação.');
    const iAviso = i('Frente: na avaliação anterior a foto foi nivelada');
    expect(iAviso).toBeGreaterThan(i('Variação'));
    expect(iAviso).toBeGreaterThan(i('A variação é só a diferença numérica'));
    expect(iAviso).toBeLessThan(r.escritas.findIndex((e) => e.tam === 10.5 && e.texto === 'Como foi medido'));
    expect(r.escritas.findIndex((e) => e.texto === 'Frente: outro aviso de comparação.')).toBeGreaterThan(iAviso);
  });

  it('sem aviso (posições comparáveis), nada além das notas de sempre: o PDF não inventa aviso', async () => {
    const sem = await gerar([vista('frente', 'Frente', agora, { anterior: { data: '01/09/2026', medidas: antes } })]);
    const vazio = await gerar([vista('frente', 'Frente', agora, { anterior: { data: '01/09/2026', medidas: antes }, avisos: [] })], { avisosGerais: [] });
    expect(sem.texto).not.toMatch(/podem não ser comparáveis|só nesta avaliação|ainda não foi feita nesta|perfil sem lado/i);
    expect(vazio.texto).toBe(sem.texto);
  });

  it('posição que só existe nesta avaliação também ganha o aviso sob a tabela, mesmo sem colunas Antes e Variação', async () => {
    const r = await gerar([vista('frente', 'Frente', agora, { avisos: ['Frente: só nesta avaliação; a anterior não tem essa posição.'] })]);
    expect(r.escritas.some((e) => e.texto === 'Variação')).toBe(false);
    expect(r.texto).toContain('Frente: só nesta avaliação; a anterior não tem essa posição.');
  });

  it('avisos gerais (posição que estava na anterior e não foi feita agora, perfil antigo sem lado, formatos diferentes) saem logo abaixo do quadro das posições', async () => {
    const gerais = ['Costas: estava na avaliação anterior e ainda não foi feita nesta.', 'Perfil sem lado informado (avaliação antiga) não é comparado com perfil direito ou esquerdo: não dá para saber de que lado foi a foto.'];
    const r = await gerar([vista('frente', 'Frente', agora)], { avisosGerais: gerais });
    for (const g of gerais) expect(r.texto).toContain(g.slice(0, 60));
    const iResumo = r.escritas.findIndex((e) => e.tam === 10.5 && e.texto === 'Posições feitas e não feitas');
    const iAviso = r.escritas.findIndex((e) => e.texto.startsWith('Costas: estava na avaliação anterior'));
    const iFrente = r.escritas.findIndex((e) => e.tam === 10.5 && e.texto === 'Frente');
    expect(iAviso).toBeGreaterThan(iResumo);
    expect(iAviso).toBeLessThan(iFrente);
  });

  it('avaliação anterior sem data: o cabeçalho fica só "Antes" (não passa da coluna) e a falta da data vai numa nota abaixo da tabela', async () => {
    const dados = (data: string) => [vista('frente', 'Frente', agora, { anterior: { data, medidas: antes } })];
    const sem = await gerar(dados(''));
    const cabecalho = sem.escritas.find((e) => e.tam === 8.5 && e.texto.startsWith('Antes'))!;
    const variacao = sem.escritas.find((e) => e.tam === 8.5 && e.texto === 'Variação')!;
    expect(cabecalho.texto).toBe('Antes');
    expect(cabecalho.x + cabecalho.larg).toBeLessThan(variacao.x);
    const aviso = sem.escritas.find((e) => e.texto === 'Data da avaliação anterior não informada.')!;
    expect(aviso).toBeDefined();
    expect(aviso.pagina > cabecalho.pagina || (aviso.pagina === cabecalho.pagina && aviso.y > cabecalho.y)).toBe(true);
    expect(sem.texto).not.toContain('data não informada)');

    const com = await gerar(dados('01/09/2026'));
    expect(com.escritas.some((e) => e.texto === 'Antes (01/09/2026)')).toBe(true);
    expect(com.texto).not.toContain('Data da avaliação anterior não informada');
  });
});

// ---------------------------------------------------------------------------
describe('PDF da sessão: marca "estimativa: confirme"', () => {
  const MARCA = 'estimativa: confirme';
  const frente = [
    m('ombros', 2.1, { texto: 'Linha dos ombros: 2,1° com a horizontal, lado direito mais alto.' }),
    m('quadris', 1.9, { texto: 'Linha dos quadris: 1,9° com a horizontal, lado direito mais alto.' }),
    m('pelve', 1.2, { texto: 'Linha da pelve: 1,2° com a horizontal, lado esquerdo mais alto.' }),
    m('linha-joelhos', 0.8, { texto: 'Linha dos joelhos: 0,8° com a horizontal, lado esquerdo mais alto.' }),
    m('joelho-d', 6, { texto: 'Joelho direito: 174,0°, valgo.' }),
    m('braco-d', 6.2, { texto: 'Braço direito: 6,2° com a vertical.' }),
  ];
  const perfil = [m('joelho', 4, { texto: 'Joelho: 176,0°, flexão.' }), m('cva', 48, { texto: 'Ângulo craniovertebral: 48,0°.' }), m('pelve-perfil', 8, { texto: 'Inclinação pélvica: 8,0°, anterior.' })];

  it('no resumo por região, só as medidas que pedem confirmação levam a marca sob o nome', async () => {
    const r = await gerar([vista('frente', 'Frente', frente), vista('perfil_d', 'Perfil direito', perfil)]);
    const iResumo = r.escritas.findIndex((e) => e.tam === 10.5 && e.texto === 'Resumo por região (da cabeça aos pés)');
    const iFrente = r.escritas.findIndex((e) => e.tam === 10.5 && e.texto === 'Frente');
    const noResumo = r.escritas.slice(iResumo, iFrente);
    const marcas = noResumo.flatMap((e, i) => (e.texto === MARCA ? [i] : []));
    // Ângulo craniovertebral, braço, pelve, quadris, linha dos joelhos (frente) e joelho (perfil); ombros, joelho de frente e pelve de perfil ficam sem marca.
    expect(marcas).toHaveLength(6);
    // O nome da medida são as linhas logo antes da marca, na mesma coluna.
    const nomeAntesDaMarca = (i: number) => {
      const linhas: string[] = [];
      for (let k = i - 1; k >= 0 && noResumo[k].x === noResumo[i].x && noResumo[k].pagina === noResumo[i].pagina && noResumo[k].tam === 8.5; k--) linhas.unshift(noResumo[k].texto);
      return linhas.join(' ');
    };
    expect(marcas.map(nomeAntesDaMarca)).toEqual(['Ângulo craniovertebral', 'Alinhamento do braço (D / E)', 'Desnível da pelve (cristas)', 'Linha dos quadris', 'Linha dos joelhos', 'Ângulo do joelho (perfil)']);
  });

  it('o resumo não repete as frases da leitura (a "Leitura" saiu do relatório): só o número, a palavra do lado e a marca de confirmação', async () => {
    const r = await gerar([vista('frente', 'Frente', frente), vista('perfil_d', 'Perfil direito', perfil)]);
    expect(r.texto).not.toContain('com a horizontal, lado');
    expect(r.texto).not.toContain('Joelho direito: 174,0°, valgo.');
    expect(r.texto).not.toContain(`(${MARCA})`);
    expect(r.texto).toContain('Desnível dos ombros');
    expect(r.escritas.some((e) => e.texto === '2,1°')).toBe(true);
    expect(r.escritas.some((e) => e.texto === 'alinhado')).toBe(true);
  });

  it('na tabela dos membros superiores, braço, punho e carregamento levam a marca, e cotovelo de perfil também', async () => {
    const r = await gerar(quatroPosicoes());
    const i = r.escritas.findIndex((e) => e.tam === 10.5 && e.texto === 'Membros superiores');
    const marcas = r.escritas.slice(i).filter((e) => e.texto === MARCA);
    // Frente: braço, carregamento, punho; costas: braço; perfil: braço e cotovelo de perfil.
    expect(marcas).toHaveLength(6);
  });
});

const alto = (graus: number, lado: 'direito' | 'esquerdo') => `Linha: ${String(graus).replace('.', ',')}° com a horizontal, lado ${lado} mais alto.`;
// Frente × costas e perfil D × perfil E: o ângulo craniovertebral, os ombros, a cifose e os quadris passam de 3° de diferença; a pelve fica exatamente em 3,0°.
const comAlertas = (): VistaDoRelatorioSessao[] => [
  vista('frente', 'Frente', [m('ombros', 5, { texto: alto(5, 'direito') }), m('pelve', 2, { texto: alto(2, 'direito') }), m('quadris', 6, { texto: alto(6, 'direito') }), m('linha-tornozelos', 1, { texto: alto(1, 'esquerdo') })], { imagem: foto(600, 800) }),
  vista('perfil_d', 'Perfil direito', [m('cva', 52.7), m('curvas-coluna', 25.7)], { imagem: foto(600, 800) }),
  vista('perfil_e', 'Perfil esquerdo', [m('cva', 46.1), m('curvas-coluna', 35.7)], { imagem: foto(600, 800) }),
  vista('costas', 'Costas', [m('ombros', 1, { texto: alto(1, 'esquerdo') }), m('pelve', 1, { texto: alto(1, 'esquerdo') }), m('quadris', 1, { texto: alto(1, 'esquerdo') })], { imagem: foto(600, 800) }),
];

// ---------------------------------------------------------------------------
describe('PDF da sessão: resumo por região e conferência entre as vistas', () => {
  const junto = (t: string) => t.replace(/\s+/g, ' ');
  const FAIXAS = ['Cabeça e pescoço', 'Ombros e braços', 'Tronco e coluna', 'Pelve e quadril', 'Joelhos', 'Tornozelos e pés'];

  const doResumo = (r: { escritas: Escrita[] }) => {
    const ini = r.escritas.findIndex((e) => e.tam === 10.5 && e.texto === TITULO_RESUMO_POR_REGIAO);
    const fim = r.escritas.findIndex((e, k) => k > ini && e.tam === 10.5);
    return { ini, fim, tudo: r.escritas.slice(ini, fim) };
  };

  it('o resumo vem depois das posições feitas e antes das fotos, e a conferência vem logo depois dele', async () => {
    const r = await gerar(comAlertas());
    expect(titulos(r).slice(0, 4)).toEqual(['Posições feitas e não feitas', TITULO_RESUMO_POR_REGIAO, TITULO_DA_CONFERENCIA, 'Frente']);
    expect(titulos(r).filter((t) => t === TITULO_RESUMO_POR_REGIAO)).toHaveLength(1);
  });

  it('as colunas são Medida, uma por posição com medidas (na ordem de fotografar) e Referência', async () => {
    const r = await gerar(comAlertas());
    const cab = r.escritas.find((e) => e.tam === 8.5 && e.texto === 'Medida')!;
    const linha = r.escritas.filter((e) => e.pagina === cab.pagina && e.y === cab.y).sort((a, b) => a.x - b.x).map((e) => e.texto);
    expect(linha).toEqual(['Medida', 'Frente', 'Perfil D', 'Perfil E', 'Costas', 'Referência']);

    const so = await gerar([vista('costas', 'Costas', [m('ombros', 1, { texto: alto(1, 'esquerdo') })]), vista('frente', 'Frente', [m('ombros', 2, { texto: alto(2, 'direito') })]), vista('perfil_d', 'Perfil direito', [])]);
    const cab2 = so.escritas.find((e) => e.tam === 8.5 && e.texto === 'Medida')!;
    expect(so.escritas.filter((e) => e.pagina === cab2.pagina && e.y === cab2.y).sort((a, b) => a.x - b.x).map((e) => e.texto)).toEqual(['Medida', 'Frente', 'Costas', 'Referência']);
  });

  it('uma nota antiga de perfil (sem lado) vira a coluna "Perfil" e nunca é conferida com os perfis D e E', async () => {
    const r = await gerar([vista('perfil_sem_lado', 'Perfil', [m('cva', 40)]), vista('perfil_d', 'Perfil direito', [m('cva', 50)]), vista('perfil_e', 'Perfil esquerdo', [m('cva', 50.5)])]);
    const cab = r.escritas.find((e) => e.tam === 8.5 && e.texto === 'Medida')!;
    expect(r.escritas.filter((e) => e.pagina === cab.pagina && e.y === cab.y).sort((a, b) => a.x - b.x).map((e) => e.texto)).toEqual(['Medida', 'Perfil D', 'Perfil E', 'Perfil', 'Referência']);
    expect(r.escritas.filter((e) => e.texto === '!')).toHaveLength(0);
  });

  it('as faixas de região vêm da cabeça aos pés e cada medida aparece uma vez só, na ordem da região', async () => {
    const r = await gerar(comAlertas());
    const { tudo } = doResumo(r);
    expect(tudo.filter((e) => e.tam === 8 && FAIXAS.includes(e.texto)).map((e) => e.texto)).toEqual(['Cabeça e pescoço', 'Ombros e braços', 'Tronco e coluna', 'Pelve e quadril', 'Tornozelos e pés']);

    const texto = junto(tudo.map((e) => e.texto).join(' '));
    const nomes = ['Ângulo craniovertebral', 'Desnível dos ombros', 'Cifose torácica (superfície)', 'Desnível da pelve (cristas)', 'Linha dos quadris', 'Linha dos tornozelos'];
    const posicoes = nomes.map((n) => texto.indexOf(n));
    expect(posicoes.every((p) => p >= 0)).toBe(true);
    expect([...posicoes].sort((a, b) => a - b)).toEqual(posicoes);
    for (const n of nomes) expect(texto.split(n).length - 1, n).toBe(1);
    // A medida das duas posições (ombros, de frente e de costas) é uma linha só, com os dois números.
    expect(tudo.some((e) => e.tam === 8.5 && e.texto === '5,0°')).toBe(true);
    expect(tudo.some((e) => e.tam === 8.5 && e.texto === '1,0°')).toBe(true);
  });

  it('dentro de 3° a célula diz "alinhado" e mantém o número; acima dele, traz o lado', async () => {
    const r = await gerar(comAlertas());
    const { tudo } = doResumo(r);
    const sub = (numero: string) => {
      const n = tudo.find((e) => e.tam === 8.5 && e.texto === numero)!;
      expect(n, numero).toBeDefined();
      return tudo.find((e) => e.tam === 7 && e.pagina === n.pagina && Math.abs(e.x - n.x) < 0.01 && e.y > n.y + 0.5 && e.y < n.y + 5)?.texto;
    };
    expect(sub('5,0°')).toBe('D mais alto');
    expect(sub('6,0°')).toBe('D mais alto');
    expect(sub('2,0°')).toBe('alinhado');
    expect(tudo.filter((e) => e.tam === 7 && e.texto === 'alinhado').length).toBeGreaterThanOrEqual(5);
    expect(r.texto).not.toMatch(/valgo|varo|à frente do ombro \(|lado direito mais alto/);
  });

  it('a medida que difere entre duas vistas ganha a marca "!" nas duas células e a caixa de conferência a lista da cabeça aos pés, com o nome em negrito', async () => {
    const r = await gerar(comAlertas());
    expect(r.escritas.filter((e) => e.texto === '!' && e.tam === 6)).toHaveLength(8);

    const iTitulo = r.escritas.findIndex((e) => e.tam === 10.5 && e.texto === TITULO_DA_CONFERENCIA);
    const iFrente = r.escritas.findIndex((e) => e.tam === 10.5 && e.texto === 'Frente');
    const caixa = r.escritas.slice(iTitulo, iFrente).filter((e) => e.tam === 8.2);
    expect(junto(caixa.map((e) => e.texto).join(' '))).toContain(seguro(TEXTO_DA_CONFERENCIA));
    const rotulos = caixa.filter((e) => e.texto.endsWith(': ')).map((e) => e.texto.slice(0, -2));
    expect(rotulos).toEqual(['Ângulo craniovertebral', 'Desnível dos ombros', 'Cifose torácica (superfície)', 'Linha dos quadris']);
    expect(junto(caixa.map((e) => e.texto).join(' ')).match(/passa do erro do método \(cerca de 3°\)\./g)).toHaveLength(4);
    expect(junto(caixa.map((e) => e.texto).join(' '))).not.toContain('Desnível da pelve');
    expect(junto(caixa.map((e) => e.texto).join(' '))).toContain('perfil D 52,7° × perfil E 46,1°. A diferença (6,6°) passa do erro do método (cerca de 3°).');
  });

  it('sem medida que apareça em duas vistas, não há caixa de conferência; a legenda e o resumo continuam', async () => {
    for (const vistas of [
      [vista('frente', 'Frente', [m('ombros', 5, { texto: alto(5, 'direito') })])],
      [vista('frente', 'Frente', [m('ombros', 5, { texto: alto(5, 'direito') })]), vista('perfil_d', 'Perfil direito', [m('cva', 50)])],
      [vista('perfil_d', 'Perfil direito', [m('cva', 50)]), vista('costas', 'Costas', [m('ombros', 1, { texto: alto(1, 'esquerdo') })])],
    ]) {
      const r = await gerar(vistas);
      expect(titulos(r)).not.toContain(TITULO_DA_CONFERENCIA);
      expect(r.texto).not.toContain('compara sozinho');
      expect(titulos(r)).toContain(TITULO_RESUMO_POR_REGIAO);
      expect(junto(r.texto)).toContain(seguro(LEGENDA_DO_RESUMO));
    }
  });

  it('comparadas e sem diferença acima do erro do método: a caixa diz isso e nenhuma célula fica marcada; 3,0° ainda não passa, 3,1° passa', async () => {
    const limite = await gerar([vista('frente', 'Frente', [m('ombros', 2, { texto: alto(2, 'direito') })]), vista('costas', 'Costas', [m('ombros', 1, { texto: alto(1, 'esquerdo') })])]);
    expect(titulos(limite)).toContain(TITULO_DA_CONFERENCIA);
    expect(junto(limite.texto)).toContain(seguro(TEXTO_DA_CONFERENCIA_SEM_ALERTA));
    expect(junto(limite.texto)).not.toContain(seguro(TEXTO_DA_CONFERENCIA));
    expect(limite.escritas.filter((e) => e.texto === '!')).toHaveLength(0);

    const passou = await gerar([vista('frente', 'Frente', [m('ombros', 2, { texto: alto(2, 'direito') })]), vista('costas', 'Costas', [m('ombros', 1.1, { texto: alto(1.1, 'esquerdo') })])]);
    expect(junto(passou.texto)).toContain(seguro(TEXTO_DA_CONFERENCIA));
    expect(junto(passou.texto)).not.toContain(seguro(TEXTO_DA_CONFERENCIA_SEM_ALERTA));
    expect(passou.escritas.filter((e) => e.texto === '!')).toHaveLength(2);
  });

  it('a referência do ângulo craniovertebral depende da idade: adulto só tem o corte de 45,5°; criança ou idade não informada traz também o estudo de meninas de 7 anos', async () => {
    const perfil = [vista('perfil_d', 'Perfil direito', [m('cva', 48.3)])];
    const adulto = await gerar(perfil, { idadeAnos: 34 });
    expect(junto(adulto.texto)).toContain('Adulto: abaixo de 45,5° = cabeça à frente de moderada a grave [1].');
    expect(junto(adulto.texto)).toContain('[1] Mostafaee N e col. Physiother Theory Pract 2024;40(2):377-385 (doi 10.1080/09593985.2022.2117581)');
    expect(adulto.texto).not.toContain('Stolinski');
    expect(adulto.texto).not.toContain('meninas de 7 anos');
    expect(adulto.texto).not.toContain('[2]');

    for (const extra of [{ idadeAnos: 8 }, {}]) {
      const r = await gerar(perfil, extra);
      const t = junto(r.texto);
      expect(t).toContain('Estudo (foto, meninas de 7 anos): mediana 58° (percentis 3 a 97: 45° a 71°) [1]. Adulto: abaixo de 45,5° = cabeça à frente de moderada a grave [2].');
      expect(t.indexOf('[1] Stolinski L e col.')).toBeGreaterThan(0);
      expect(t.indexOf('[2] Mostafaee N e col.')).toBeGreaterThan(t.indexOf('[1] Stolinski L e col.'));
    }
  });

  it('as fontes são numeradas na ordem em que aparecem na tabela (da cabeça aos pés) e só entram as que foram citadas', async () => {
    const dados = [
      vista('frente', 'Frente', [m('joelho-d', 174, { sentido: 'valgo' }), m('joelho-e', 176, { sentido: 'valgo' })]),
      vista('perfil_d', 'Perfil direito', [m('curvas-coluna', 25.7), m('cva', 52.7)]),
    ];
    const r = await gerar(dados, { idadeAnos: 8 });
    const t = junto(r.texto);
    const ordem = ['[1] Stolinski L e col.', '[2] Mostafaee N e col.', '[3] O número do app é a dobra', '[4] Heath CH, Staheli LT.'].map((f) => t.indexOf(f));
    expect(ordem.every((i) => i > 0)).toBe(true);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
    expect(t).not.toContain('[5]');
    expect(t).toContain('Sem referência comparável [3].');
    expect(t).toContain('Criança: o valgo muda com a idade [4].');
    // As notas vêm depois da tabela e da legenda, e antes da primeira posição.
    expect(t.indexOf(seguro(LEGENDA_DO_RESUMO))).toBeLessThan(ordem[0]);
    const iHeath = r.escritas.findIndex((e) => e.texto.startsWith('[4] Heath CH'));
    expect(iHeath).toBeGreaterThan(0);
    expect(iHeath).toBeLessThan(r.escritas.findIndex((e) => e.tam === 10.5 && e.texto === 'Frente'));

    const sem = await gerar([vista('frente', 'Frente', [m('ombros', 2, { texto: alto(2, 'direito') })])], { idadeAnos: 8 });
    expect(sem.texto).not.toMatch(/\[\d\]/);
  });

  it('o rodapé com as ressalvas, a frase da coluna Referência e a numeração saem em todas as páginas', async () => {
    const r = await gerar(comAlertas(), { idadeAnos: 8 });
    expect(r.paginas).toBeGreaterThan(2);
    for (let p = 1; p <= r.paginas; p++) {
      const rodape = r.escritas.filter((e) => e.pagina === p && e.tam === 7.2 && e.y > 271 && e.y < 284);
      expect(junto(rodape.map((e) => e.texto).join(' ')), `página ${p}`).toBe(seguro(FRASE_RODAPE_SESSAO));
      expect(r.escritas.some((e) => e.pagina === p && e.texto === `Página ${p} de ${r.paginas}`), `página ${p}`).toBe(true);
    }
    expect(FRASE_RODAPE_SESSAO).toContain('a coluna Referência traz o ideal geométrico e, só quando há fonte publicada, a faixa do estudo');
    expect(FRASE_RODAPE_SESSAO).not.toMatch(/valores? de refer[êe]ncia|miniatura/i);
  });
});

// ---------------------------------------------------------------------------
describe('PDF da sessão: quadro com o resultado e os grupos musculares sob cada medida do resumo', () => {
  const junto = (t: string) => t.replace(/\s+/g, ' ');
  // O jsPDF devolve a cor com até 1 de diferença por canal (248,250,253 volta como #f7f9fc): a comparação tem folga de 2.
  const quaseIgual = (hex: string, [r, g, b]: [number, number, number]) => {
    const n = Number.parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255].every((v, i) => Math.abs(v - [r, g, b][i]) <= 2);
  };
  const FUNDO_DO_QUADRO: [number, number, number] = [248, 250, 253];
  const FUNDO_DE_ALERTA: [number, number, number] = [255, 241, 200];
  const BARRAS: [string, [number, number, number]][] = [['acentuado', [186, 52, 36]], ['leve', [176, 112, 0]], ['sem nível', [150, 165, 185]]];
  const nomeDaBarra = (hex: string) => BARRAS.find(([, cor]) => quaseIgual(hex, cor))?.[0] ?? hex;
  const TENSOS_DO_OMBRO_DIREITO = 'Trapézio superior e elevador da escápula do lado direito';
  const FRACOS_DO_OMBRO_DIREITO = 'Trapézio inferior e serrátil anterior do lado direito';

  // Frente e costas leem os ombros e a cabeça do mesmo lado (um nível em cada posição); de frente, os joelhos são um valgo e um varo; os perfis trazem o ângulo craniovertebral e a cifose.
  const comQuadros = (): VistaDoRelatorioSessao[] => [
    vista('frente', 'Frente', [m('ombros', 7.2, { texto: alto(7.2, 'direito') }), m('cabeca', 8.2, { texto: alto(8.2, 'esquerdo') }), m('joelho-d', 168, { sentido: 'valgo' }), m('joelho-e', 191, { sentido: 'varo' })]),
    vista('perfil_d', 'Perfil direito', [m('cva', 40), m('curvas-coluna', 52, { texto: 'Cifose torácica (estimativa de superfície): 52,0°.' })]),
    vista('perfil_e', 'Perfil esquerdo', [m('cva', 41)]),
    vista('costas', 'Costas', [m('ombros', 5.6, { texto: alto(5.6, 'direito') }), m('cabeca', 3.8, { texto: alto(3.8, 'esquerdo') })]),
  ];

  /** Cada quadro tem um fundo e uma barra na ponta; o que foi escrito entre o topo e o fim do fundo, na ordem em que foi desenhado, é o conteúdo dele. */
  const quadros = (r: { retangulos: Retangulo[]; escritas: Escrita[] }) => r.retangulos
    .filter((q) => quaseIgual(q.cor, FUNDO_DO_QUADRO) && Math.abs(q.x - 14.3) < 0.01 && q.w > 100)
    .map((fundo) => ({
      ...fundo,
      barra: nomeDaBarra(r.retangulos.find((q) => q.pagina === fundo.pagina && Math.abs(q.x - 14.3) < 0.01 && q.w === 1.3 && q.y === fundo.y)?.cor ?? '#000000'),
      textos: r.escritas.filter((e) => e.pagina === fundo.pagina && e.y > fundo.y && e.y <= fundo.y + fundo.h).map((e) => e.texto),
    }));
  const comTitulo = (lista: ReturnType<typeof quadros>, titulo: string) => lista.find((q) => q.textos.includes(titulo))!;

  it('sob a medida vem um quadro: de onde vem a leitura, o resultado em palavras, o nível de cada posição e os grupos musculares', async () => {
    const r = await gerar(comQuadros(), { idadeAnos: 34 });
    const lista = quadros(r);
    expect(comTitulo(lista, 'Ombro direito mais alto').textos).toEqual([
      'Frente e Costas', 'Ombro direito mais alto', 'esquerdo mais baixo', 'Frente: Acentuado', 'Costas: Leve',
      'Tensos', TENSOS_DO_OMBRO_DIREITO, 'Fracos', FRACOS_DO_OMBRO_DIREITO,
    ]);
    // O ângulo craniovertebral dos dois perfis diz a mesma coisa nos dois: um item só, com um nível só.
    const cabecaDePerfil = comTitulo(lista, 'Cabeça para a frente');
    expect(cabecaDePerfil.textos.slice(0, 3)).toEqual(['Perfil D e Perfil E', 'Cabeça para a frente', 'Acentuado']);
    expect(cabecaDePerfil.textos.filter((t) => t === 'Tensos' || t === 'Fracos')).toEqual(['Tensos', 'Fracos']);
    expect(lista).toHaveLength(5);
  });

  it('a barra do quadro tem a cor do nível mais alto: vermelha no acentuado, amarela no leve, cinza quando a foto não classifica', async () => {
    const r = await gerar(comQuadros(), { idadeAnos: 34 });
    const lista = quadros(r);
    expect(comTitulo(lista, 'Ombro direito mais alto').barra).toBe('acentuado');
    expect(comTitulo(lista, 'Cabeça para a frente').barra).toBe('acentuado');
    expect(comTitulo(lista, 'Joelho em valgo').barra).toBe('acentuado');
    // A cifose só tem hipótese se o exame confirmar e a foto não separa o normal do alterado: sem nível.
    const cifose = lista.find((q) => q.textos.includes('Só se o exame confirmar a alteração:'))!;
    expect(cifose.barra).toBe('sem nível');
    expect(cifose.textos[0]).toBe('Perfil D');

    const leve = await gerar([vista('costas', 'Costas', [m('ombros', 5.6, { texto: alto(5.6, 'direito') })])], { idadeAnos: 34 });
    expect(quadros(leve).map((q) => q.barra)).toEqual(['leve']);
  });

  it('o item sem grupos com apoio em estudo diz isso no lugar dos grupos, e o par de joelhos ganha um item para cada lado', async () => {
    const r = await gerar(comQuadros(), { idadeAnos: 34 });
    const joelhos = comTitulo(quadros(r), 'Joelho em valgo');
    expect(joelhos.textos).toEqual([
      'Joelho D · Frente'.replace(' · ', ' - '), 'Joelho em valgo', 'joelho para dentro', 'Acentuado',
      'Tensos', 'Adutores, tensor da fáscia lata e banda iliotibial', 'Fracos', 'Glúteo médio, glúteo máximo e rotadores externos do quadril',
      'Joelho E - Frente', 'Joelho em varo', 'joelho para fora', 'Acentuado',
      'Sem hipótese com apoio em estudo (joelho em varo).',
    ]);
    expect(r.escritas.filter((e) => e.texto === 'Sem hipótese com apoio em estudo (joelho em varo).')).toHaveLength(1);
  });

  it('lados diferentes entre as posições ficam em itens separados no mesmo quadro, e cada um traz os músculos do seu lado', async () => {
    const r = await gerar([
      vista('frente', 'Frente', [m('ombros', 7.2, { texto: alto(7.2, 'direito') })]),
      vista('costas', 'Costas', [m('ombros', 5.6, { texto: alto(5.6, 'esquerdo') })]),
    ], { idadeAnos: 34 });
    const lista = quadros(r);
    expect(lista).toHaveLength(1);
    const t = lista[0].textos;
    expect(t.filter((x) => x === 'Frente' || x === 'Costas')).toEqual(['Frente', 'Costas']);
    expect(t.filter((x) => /^Ombro .* mais alto$/.test(x))).toEqual(['Ombro direito mais alto', 'Ombro esquerdo mais alto']);
    expect(t).toContain('Trapézio superior e elevador da escápula do lado direito');
    expect(t).toContain('Trapézio superior e elevador da escápula do lado esquerdo');
    expect(t).not.toContain('Frente e Costas');
    expect(lista[0].barra).toBe('acentuado');
  });

  it('medida alinhada, medida sem laudo (braço, cotovelo) e posição sem medida do laudo não ganham quadro, e a legenda do quadro não sai', async () => {
    const r = await gerar([
      vista('frente', 'Frente', [m('ombros', 2, { texto: alto(2, 'direito') }), m('braco-d', 6.2, { sentido: 'cotovelo afastado do tronco' }), m('cotovelos', 5, { texto: alto(5, 'direito') })]),
      vista('costas', 'Costas', [m('ombros', 1, { texto: alto(1, 'esquerdo') })]),
    ], { idadeAnos: 34 });
    expect(quadros(r)).toEqual([]);
    expect(junto(r.texto)).not.toContain('Quadro sob uma medida');
    expect(junto(r.texto)).toContain(seguro(LEGENDA_DO_RESUMO));
  });

  it('a legenda do quadro vem logo depois da legenda do resumo e explica a barra e que são hipóteses da foto', async () => {
    const r = await gerar(comQuadros(), { idadeAnos: 34 });
    const t = junto(r.texto);
    expect(t).toContain(seguro(LEGENDA_DO_QUADRO));
    expect(t.indexOf(seguro(LEGENDA_DO_RESUMO))).toBeLessThan(t.indexOf(seguro(LEGENDA_DO_QUADRO)));
    expect(t.indexOf(seguro(LEGENDA_DO_QUADRO))).toBeLessThan(r.escritas.find((e) => e.tam === 10.5 && e.texto === 'Frente')!.texto.length + t.indexOf('Frente', t.indexOf(seguro(LEGENDA_DO_QUADRO))));
    expect(t.match(/Quadro sob uma medida/g)).toHaveLength(1);
  });

  it('o quadro fica logo abaixo da medida de que fala, na mesma página, e o fundo da célula de alerta termina onde o quadro começa', async () => {
    const r = await gerar([
      vista('frente', 'Frente', [m('ombros', 7.2, { texto: alto(7.2, 'direito') })]),
      vista('costas', 'Costas', [m('ombros', 1, { texto: alto(1, 'esquerdo') })]),
    ], { idadeAnos: 34 });
    const [q] = quadros(r);
    const nome = r.escritas.filter((e) => e.pagina === q.pagina && e.tam === 8.5 && e.x < 20 && e.y < q.y).sort((a, b) => b.y - a.y)[0];
    expect(nome.texto).toBe('Desnível dos ombros');
    expect(q.y - nome.y).toBeGreaterThan(0);
    expect(q.y - nome.y).toBeLessThan(12);
    const alertas = r.retangulos.filter((a) => quaseIgual(a.cor, FUNDO_DE_ALERTA) && a.pagina === q.pagina);
    expect(alertas).toHaveLength(2);
    for (const a of alertas) {
      expect(a.y + a.h, 'o fundo do alerta não cobre o quadro').toBeLessThanOrEqual(q.y + 0.01);
      expect(q.y - (a.y + a.h), 'e vai até a base da linha da medida').toBeLessThan(1);
    }
  });

  // Todas as linhas do resumo com laudo, nas quatro posições: a tabela passa de uma página, e os avisos antes dela mudam a altura em que ela começa.
  const nivelDe = (id: string, graus: number, lado: 'direito' | 'esquerdo') => m(id, graus, { texto: alto(graus, lado) });
  const inteira = (): VistaDoRelatorioSessao[] => [
    vista('frente', 'Frente', [
      nivelDe('cabeca', 8.2, 'esquerdo'), nivelDe('ombros', 7.2, 'direito'), nivelDe('cotovelos', 5.2, 'direito'), nivelDe('quadris', 6.8, 'direito'),
      m('joelho-d', 168, { sentido: 'valgo' }), m('joelho-e', 191, { sentido: 'varo' }), nivelDe('linha-joelhos', 4.1, 'direito'), nivelDe('linha-tornozelos', 5.5, 'esquerdo'),
      m('tronco', 5, { texto: 'Tronco a 5,0° da vertical, pescoço desviado para a esquerda da imagem.' }),
    ]),
    vista('perfil_d', 'Perfil direito', [
      m('cva', 40), m('protracao-ombro', 52), m('tronco-perfil', 4.2), m('curvas-coluna', 52, { texto: 'Cifose torácica (estimativa de superfície): 52,0°.' }),
      m('curvas-coluna-lordose', 34, { texto: 'Lordose lombar (estimativa de superfície): 34,0°.' }), m('pelve-perfil', 14, { sentido: 'anterior' }),
      m('quadril-perfil', 168, { sentido: 'flexão' }), m('joelho', 172, { sentido: 'flexão' }), m('tornozelo-perfil', 98, { sentido: 'flexão plantar' }),
    ]),
    vista('perfil_e', 'Perfil esquerdo', [m('cva', 41), m('protracao-ombro', 51), m('tronco-perfil', 4.4), m('pelve-perfil', 13, { sentido: 'posterior' }), m('joelho', 174, { sentido: 'hiperextensão' })]),
    vista('costas', 'Costas', [
      nivelDe('cabeca', 3.8, 'esquerdo'), nivelDe('ombros', 5.6, 'direito'), nivelDe('escapulas', 6.1, 'direito'), nivelDe('pelve', 5, 'esquerdo'), nivelDe('quadris', 4.4, 'esquerdo'),
      m('joelho-d', 174, { sentido: 'varo' }), m('joelho-e', 176.8, { sentido: 'valgo' }), nivelDe('linha-joelhos', 4.6, 'esquerdo'), nivelDe('linha-tornozelos', 2.1, 'direito'),
      m('retrope-d', 6.2, { sentido: 'valgo' }), m('retrope-e', 4.4, { sentido: 'varo' }),
    ]),
  ];
  const comAvisos = (n: number) => ({ idadeAnos: 34, avisosGerais: Array.from({ length: n }, (_, i) => `Aviso geral ${i + 1} do relatório.`) });

  it('com o quadro, a linha da tabela não é cortada entre duas páginas e nada passa do limite da página, em várias alturas de início', async () => {
    let comVariasPaginas = 0;
    const paginasVistas = new Set<number>();
    for (let n = 0; n <= 40; n += 2) {
      const r = await gerar(inteira(), comAvisos(n));
      const lista = quadros(r);
      expect(lista.length, `n=${n}`).toBeGreaterThan(8);
      for (const q of lista) {
        expect(q.y, `n=${n}: o quadro começa abaixo do topo da página`).toBeGreaterThanOrEqual(18);
        expect(q.y + q.h, `n=${n}: o quadro passou do limite da página`).toBeLessThanOrEqual(268.01);
        paginasVistas.add(q.pagina);
      }
      // Todo texto de quadro (a origem da leitura abre cada item) está dentro de um fundo de quadro da mesma página.
      const origens = r.escritas.filter((e) => e.tam === 6.4 && e.x === 19);
      expect(origens.length, `n=${n}: cada quadro abre com a origem da leitura`).toBeGreaterThanOrEqual(lista.length);
      for (const o of origens) {
        expect(lista.filter((q) => q.pagina === o.pagina && o.y > q.y && o.y <= q.y + q.h), `n=${n}: "${o.texto}" fora de um quadro`).toHaveLength(1);
      }
      if (new Set(lista.map((q) => q.pagina)).size > 1) comVariasPaginas++;
    }
    expect(comVariasPaginas, 'os quadros atravessaram páginas em alguns casos').toBeGreaterThan(0);
    expect(paginasVistas.size).toBeGreaterThan(1);
  });

  it('o resumo vem inteiro mesmo com os quadros: o título, a primeira faixa e a primeira medida ficam na mesma página, qualquer que seja a altura em que ele começa', async () => {
    const paginasDoTitulo = new Set<number>();
    for (let n = 0; n <= 40; n++) {
      const r = await gerar(inteira(), comAvisos(n));
      const titulo = r.escritas.find((e) => e.tam === 10.5 && e.texto === TITULO_RESUMO_POR_REGIAO)!;
      const faixa = r.escritas.find((e) => e.tam === 8 && e.texto === 'Cabeça e pescoço' && (e.pagina > titulo.pagina || (e.pagina === titulo.pagina && e.y > titulo.y)))!;
      const primeiraMedida = r.escritas.find((e) => e.tam === 8.5 && e.texto === 'Ângulo craniovertebral' && (e.pagina > titulo.pagina || (e.pagina === titulo.pagina && e.y > titulo.y)))!;
      expect(faixa.pagina, `n=${n}: a faixa foi para outra página`).toBe(titulo.pagina);
      expect(primeiraMedida.pagina, `n=${n}: a primeira medida foi para outra página`).toBe(titulo.pagina);
      paginasDoTitulo.add(titulo.pagina);
    }
    expect(paginasDoTitulo.size, 'o título do resumo caiu em páginas diferentes').toBeGreaterThan(1);
  });

  it('o detalhe das hipóteses não repete o que o quadro diz: sem "Podem estar tensos" nem "fracos", e o que só o detalhe traz continua', async () => {
    const r = await gerar(comQuadros(), { idadeAnos: 34 });
    const iDetalhes = r.escritas.findIndex((e) => e.tam === 10.5 && e.texto === 'Possíveis grupos musculares e incômodos (hipóteses)');
    expect(iDetalhes).toBeGreaterThan(0);
    const detalhes = junto(r.escritas.slice(iDetalhes).map((e) => e.texto).join(' '));
    expect(detalhes).not.toContain('Podem estar tensos ou encurtados');
    expect(detalhes).not.toContain('Podem estar fracos ou inibidos');
    expect(detalhes).toContain('Possíveis incômodos');
    expect(detalhes).toContain('O que a pesquisa mostra');
    expect(detalhes).toContain('Fontes');
    // Ombros de frente e de costas dizem o mesmo: o título do detalhe junta as duas posições e o texto sai uma vez.
    expect(detalhes).toContain('Frente: Ombros 7,2° (acentuado) - Costas: Ombros 5,6° (leve)');
    expect(detalhes.match(/Frente: Ombros/g)).toHaveLength(1);
    expect(detalhes).not.toMatch(/Costas: Ombros 5,6° \(leve\)\s+Frente/);
  });

  it('a palavra de baixo da célula de alerta usa a coluna inteira e não quebra no meio ("hiperextensão")', async () => {
    const r = await gerar([
      vista('perfil_d', 'Perfil direito', [m('joelho', 172, { sentido: 'flexão', texto: 'Joelho: 172,0° em flexão.' })]),
      vista('perfil_e', 'Perfil esquerdo', [m('joelho', 192, { sentido: 'hiperextensão', texto: 'Joelho: 192,0° em hiperextensão.' })]),
    ], { idadeAnos: 34 });
    expect(r.escritas.filter((e) => e.texto === '!' && e.tam === 6)).toHaveLength(2);
    expect(r.escritas.some((e) => e.tam === 7 && e.texto === 'hiperextensão')).toBe(true);
    expect(r.escritas.some((e) => e.tam === 7 && /^hiperextens/.test(e.texto) && e.texto !== 'hiperextensão')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe('PDF da sessão: palavras que o relatório não pode ter', () => {
  // "ideal" e "faixa" saíram da lista: a coluna Referência traz o ideal geométrico (0°, 90° ou 180°) e diz "Sem faixa validada" onde não há fonte.
  const PROIBIDAS = /\b(normal|normais|anormal|alterad[oa]s?|bom|boa|ruim|ruins|patol[óo]gic[oa]s?|saud[áa]ve[li]s?|d[ée]ficit|melhorou|piorou)\b/i;
  const comparativo = (v: VistaDoRelatorioSessao) => ({ ...v, anterior: { data: '01/09/2026', medidas: v.medidas.map((x) => ({ ...x, graus: x.graus + 1 })) } });

  it('1 e 4 posições, com e sem avaliação anterior: sem "conferidos pelo profissional", sem classificação e sem referência de normalidade', async () => {
    const um = await gerar([vista('frente', 'Frente', FRENTE_COM_MEMBROS, { metodo: 'automatica_conferida' })]);
    const quatro = await gerar(quatroPosicoes());
    const comparados = await gerar(quatroPosicoes().map(comparativo));
    for (const r of [um, quatro, comparados]) {
      expect(r.texto).not.toMatch(/conferid/i);
      expect(r.bruto).not.toMatch(/conferid/i);
      expect(r.texto).not.toMatch(PROIBIDAS);
      expect(r.texto).not.toMatch(/\b(refer[êe]ncia de normalidade|valor ideal)\b/i);
      expect(r.texto).toContain('Sem faixa validada');
      expect(r.texto).toContain('repita nas mesmas condições: mesma distância, altura da câmera e roupa');
      expect(r.texto).toContain('Estimativa por foto');
    }
    expect(quatro.texto).toContain('Pontos sugeridos por detecção automática');
  });

  it('o rodapé com as ressalvas está em todas as páginas', async () => {
    const r = await gerar(quatroPosicoes());
    expect(r.paginas).toBeGreaterThan(1);
    for (let p = 1; p <= r.paginas; p++) {
      const daPagina = r.escritas.filter((e) => e.pagina === p && e.y > 271).map((e) => e.texto).join(' ');
      expect(daPagina).toContain('Estimativa por foto');
      expect(daPagina).toContain(`Página ${p} de ${r.paginas}`);
    }
  });
});

// ---------------------------------------------------------------------------
describe('PDF da sessão: posição sem foto', () => {
  it('foto ausente, nula, ilegível ou de formato que o PDF não lê: o bloco sai sem foto e o resto do relatório não se perde', async () => {
    const r = await gerar([
      vista('frente', 'Frente', FRENTE_COM_MEMBROS, { imagem: foto(600, 800) }),
      vista('perfil_d', 'Perfil direito', PERFIL_D, { imagem: null }),
      vista('perfil_e', 'Perfil esquerdo', PERFIL_E, { imagem: 'data:image/jpeg;base64,AAAA' }),
      vista('costas', 'Costas', COSTAS, { imagem: 'data:image/webp;base64,UklGRg==' }),
    ]);
    expect(r.paginas).toBeGreaterThanOrEqual(2);
    expect(r.figuras.length).toBeGreaterThan(0);
    expect(r.figuras.every((f) => f.dados === r.figuras[0].dados)).toBe(true);
    expect(r.texto).toContain('Foto não incluída neste relatório');
    expect(r.texto.match(/Não foi possível incluir a foto neste relatório\./g)).toHaveLength(2);
    expect(r.escritas.filter((e) => e.tam === 8.5 && e.texto.endsWith('sem foto neste relatório'))).toHaveLength(3);
    expect(titulos(r)).toEqual(expect.arrayContaining(['Frente', 'Perfil direito', 'Perfil esquerdo', 'Costas', 'Membros superiores']));
    // A única foto que entrou aparece uma vez só.
    expect(r.figuras).toHaveLength(1);
  });

  it('todas as posições sem foto: sem imagem no arquivo e o resumo por região continua inteiro', async () => {
    const r = await gerar(quatroPosicoes().map((v) => ({ ...v, imagem: undefined })));
    expect(r.figuras).toHaveLength(0);
    expect(r.bruto).not.toContain('/Subtype /Image');
    expect(titulos(r)).toContain('Resumo por região (da cabeça aos pés)');
  });
});

// ---------------------------------------------------------------------------
describe('PDF da sessão: a foto vai reduzida para o arquivo não ficar pesado', () => {
  interface CanvasFalso { width: number; height: number; getContext: () => unknown; toDataURL: ReturnType<typeof vi.fn> }
  function simularNavegador(naturalWidth: number, naturalHeight: number, reduzida: string, falhaAoCarregar = false) {
    class ImagemFalsa {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = naturalWidth;
      naturalHeight = naturalHeight;
      set src(_: string) {
        queueMicrotask(() => {
          if (falhaAoCarregar) this.onerror?.();
          else this.onload?.();
        });
      }
    }
    vi.stubGlobal('Image', ImagemFalsa);
    const canvas: CanvasFalso = { width: 0, height: 0, getContext: () => ({ fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() }), toDataURL: vi.fn(() => reduzida) };
    const original = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => (tag === 'canvas' ? canvas : original(tag))) as typeof document.createElement);
    return canvas;
  }

  it('a largura máxima das fotos do PDF é menor que a das fotos que a tela monta (1100 px)', () => {
    expect(LARGURA_MAX_FOTO_PDF).toBeLessThan(1100);
    expect(LARGURA_MAX_FOTO_PDF).toBeGreaterThanOrEqual(600);
  });

  it('foto mais larga que o limite é reduzida em JPEG, na mesma proporção, e é a reduzida que entra no PDF', async () => {
    const reduzida = foto(LARGURA_MAX_FOTO_PDF, Math.round(LARGURA_MAX_FOTO_PDF * 1.5));
    const canvas = simularNavegador(1600, 2400, reduzida);
    const r = await gerar([vista('frente', 'Frente', [m('ombros', 2)], { imagem: foto(1600, 2400) })]);
    expect(canvas.width).toBe(LARGURA_MAX_FOTO_PDF);
    expect(canvas.height).toBe(Math.round(LARGURA_MAX_FOTO_PDF * 1.5));
    expect(canvas.toDataURL.mock.calls[0][0]).toBe('image/jpeg');
    expect(r.figuras).toHaveLength(1);
    expect(r.figuras[0].dados).toBe(reduzida);
  });

  it('foto que já cabe no limite entra como veio, sem passar pelo canvas', async () => {
    const original = foto(LARGURA_MAX_FOTO_PDF, 1000);
    const canvas = simularNavegador(LARGURA_MAX_FOTO_PDF, 1000, foto(10, 10));
    const r = await gerar([vista('frente', 'Frente', [m('ombros', 2)], { imagem: original })]);
    expect(canvas.toDataURL).not.toHaveBeenCalled();
    expect(r.figuras[0].dados).toBe(original);
  });

  it('se o navegador não consegue reduzir, a foto original entra no PDF', async () => {
    const grande = foto(1600, 2400);
    const canvas = simularNavegador(1600, 2400, foto(10, 10), true);
    const r = await gerar([vista('frente', 'Frente', [m('ombros', 2)], { imagem: grande })]);
    expect(canvas.toDataURL).not.toHaveBeenCalled();
    expect(r.figuras[0].dados).toBe(grande);
  });
});

// ---------------------------------------------------------------------------
describe('PDF da sessão: página, margens e sobreposição', () => {
  interface Retangulo { x: number; y: number; w: number; h: number }
  const tocam = (a: Retangulo, b: Retangulo, folga = 0.05) =>
    a.x < b.x + b.w - folga && b.x < a.x + a.w - folga && a.y < b.y + b.h - folga && b.y < a.y + a.h - folga;
  // Caixa aproximada do texto na Helvetica: 70% do corpo acima da linha de base e 20% abaixo.
  const retanguloDoTexto = (e: Escrita): Retangulo => {
    const corpo = e.tam * 0.3528;
    const x = e.alinhamento === 'center' ? e.x - e.larg / 2 : e.alinhamento === 'right' ? e.x - e.larg : e.x;
    return { x, y: e.y - corpo * 0.7, w: e.larg, h: corpo * 0.9 };
  };

  // Medidas compridas, com sentido, para obrigar quebra de linha em várias células.
  const cheio = (): VistaDoRelatorioSessao[] => {
    const longa = Array.from({ length: 14 }, (_, i) => m(`livre-${i}`, 3 + i, { texto: `Ângulo livre número ${i}: ${3 + i},0° entre os três pontos marcados na foto, com o lado do desvio descrito por extenso.` }));
    return [
      vista('frente', 'Frente', [...FRENTE_COM_MEMBROS, ...longa], { imagem: foto(600, 800), metodo: 'automatica_conferida', pontos: pontos(['ombros', 'braco-d'], ['ombros'], ['carregamento-d', 'carregamento-e', 'punho-d', 'punho-e']), notaNivel: 'foto nivelada em 2,3° (correção aplicada nos pontos e nas retas), conforme o sensor do celular na hora da captura.', anterior: { data: '01/09/2026', medidas: [m('ombros', 3.4, { texto: 'Linha dos ombros: 3,4°, lado esquerdo mais alto.' }), m('braco-d', 8, { sentido: 'cotovelo afastado do tronco' })] } }),
      vista('perfil_d', 'Perfil direito', [...PERFIL_D, ...longa.slice(0, 3)], { imagem: foto(600, 800), metodo: 'automatica_conferida' }),
      vista('perfil_e', 'Perfil esquerdo', PERFIL_E, { imagem: foto(800, 450) }),
      vista('costas', 'Costas', [...COSTAS, ...longa.slice(0, 8)], { imagem: foto(600, 800), anterior: { data: '01/09/2026', medidas: COSTAS } }),
    ];
  };

  const cenarios: [string, () => VistaDoRelatorioSessao[]][] = [
    ['4 posições com foto', () => quatroPosicoes()],
    ['4 posições com muitas medidas, notas longas, retrato e paisagem', cheio],
    ['4 posições sem foto', () => quatroPosicoes().map((v) => ({ ...v, imagem: null }))],
    ['1 posição com foto', () => [quatroPosicoes()[0]]],
    ['4 posições com avisos longos em cada uma', () => quatroPosicoes().map((v) => ({
      ...v,
      anterior: { data: '', medidas: v.medidas.map((x) => ({ ...x, graus: x.graus + 1 })) },
      avisos: [`${v.vistaNome}: nesta avaliação a foto foi nivelada (correção de 1,8°); na anterior não consta correção de nível. Os ângulos podem não ser comparáveis.`, `${v.vistaNome}: segundo aviso de comparação, escrito para ocupar mais de uma linha da página e testar a quebra do texto corrido sob a tabela da posição.`],
    }))],
  ];

  const conferirPaginas = (r: Awaited<ReturnType<typeof gerar>>) => {
    const rodape = r.escritas.filter((e) => e.y > 271);
    const conteudo = r.escritas.filter((e) => e.y <= 271);

    // O rodapé só tem a frase de ressalvas e a numeração.
    expect(rodape.length).toBeGreaterThanOrEqual(r.paginas * 2);
    for (const e of conteudo) expect(e.y).toBeLessThanOrEqual(268);
    for (const f of r.figuras) expect(f.y + f.h).toBeLessThanOrEqual(268);
    for (const c of r.caixas.filter((x) => x.estilo === 'FD')) expect(c.y + c.h).toBeLessThanOrEqual(268);

    for (let p = 1; p <= r.paginas; p++) {
      const textos = r.escritas.filter((e) => e.pagina === p).map((e) => ({ e, r: retanguloDoTexto(e) }));
      // Texto contra texto.
      for (let i = 0; i < textos.length; i++) {
        for (let j = i + 1; j < textos.length; j++) {
          if (tocam(textos[i].r, textos[j].r)) throw new Error(`página ${p}: "${textos[i].e.texto}" encosta em "${textos[j].e.texto}"`);
        }
      }
      // Fotos contra fotos e contra texto.
      const fotosDaPagina = r.figuras.filter((f) => f.pagina === p);
      for (let i = 0; i < fotosDaPagina.length; i++) {
        for (let j = i + 1; j < fotosDaPagina.length; j++) expect(tocam(fotosDaPagina[i], fotosDaPagina[j])).toBe(false);
        for (const t of textos) if (tocam(fotosDaPagina[i], t.r)) throw new Error(`página ${p}: foto encosta em "${t.e.texto}"`);
      }
      // Caixas brancas (tabelas, caixas de texto, resumo, molduras de foto) contra caixas.
      const brancas = r.caixas.filter((c) => c.pagina === p && c.estilo === 'FD');
      for (let i = 0; i < brancas.length; i++) {
        for (let j = i + 1; j < brancas.length; j++) if (tocam(brancas[i], brancas[j])) throw new Error(`página ${p}: duas caixas se sobrepõem`);
      }
      // Barra e texto do título de seção ficam fora de qualquer caixa.
      const barras = r.caixas.filter((c) => c.pagina === p && c.w === 1.4 && c.h === 5);
      const titulosDaPagina = textos.filter((t) => t.e.tam === 10.5);
      expect(barras).toHaveLength(titulosDaPagina.length);
      for (const alvo of [...barras, ...titulosDaPagina.map((t) => t.r)]) {
        for (const c of brancas) if (tocam(alvo, c, 0.01)) throw new Error(`página ${p}: título dentro de uma caixa`);
      }
    }
  
  };

  it.each(cenarios)('%s: o conteúdo termina antes do rodapé, nada se sobrepõe e as fotos ficam dentro da página', async (_nome, dados) => {
    conferirPaginas(await gerar(dados()));
  });

  it('com alertas, idade de criança, referências longas e foto em retrato e paisagem: nada se sobrepõe nem passa da margem', async () => {
    const dados = comAlertas();
    dados[2] = { ...dados[2], imagem: foto(800, 450) };
    const r = await gerar(dados, { idadeAnos: 8 });
    conferirPaginas(r);
    for (const e of r.escritas.filter((x) => x.y < 271 && x.alinhamento === 'left')) expect(e.x + e.larg, e.texto.slice(0, 30)).toBeLessThanOrEqual(196.05);
  });

  it('o cabeçalho de continuação só aparece a partir da segunda página e nada além dele fica acima do conteúdo', async () => {
    const r = await gerar(cheio());
    expect(r.paginas).toBeGreaterThan(2);
    const cabecalhos = r.escritas.filter((e) => e.texto.startsWith('Análise angular da sessão - '));
    expect(cabecalhos.map((e) => e.pagina)).toEqual(Array.from({ length: r.paginas - 1 }, (_, i) => i + 2));
    const noAlto = r.escritas.filter((e) => e.pagina > 1 && e.y < 16);
    expect(noAlto).toHaveLength(r.paginas - 1);
  });

  it('a caixa "Como foi medido" não é partida entre duas páginas quando cabe numa, qualquer que seja o ponto em que cairia', async () => {
    // Cada linha extra do resumo empurra o resto 6,4 mm: de 20 a 60 linhas a caixa passa por todas as alturas possíveis do fim de uma página.
    for (let k = 20; k <= 60; k++) {
      const sem = Array.from({ length: k }, (_, i) => m(`livre-${i}`, 5 + i));
      const r = await gerar([vista('frente', 'Frente', sem, { imagem: foto(600, 800) })]);
      const tituloMetodo = r.escritas.find((e) => e.tam === 10.5 && e.texto === 'Como foi medido');
      const linhasMetodo = r.escritas.filter((e) => e.tam === 8.2);
      expect(linhasMetodo.length, `${k} linhas no resumo`).toBeGreaterThanOrEqual(2);
      expect(new Set([tituloMetodo?.pagina, ...linhasMetodo.map((e) => e.pagina)]).size, `${k} linhas no resumo`).toBe(1);
      // A foto e a caixa do método ficam juntas: o título "Frente", a foto e o "Como foi medido" na mesma página.
      const tituloFoto = r.escritas.find((e) => e.tam === 10.5 && e.texto === 'Frente');
      expect(new Set([tituloFoto?.pagina, r.figuras[0].pagina, tituloMetodo?.pagina]).size, `${k} linhas no resumo`).toBe(1);
    }
  });

  it('a caixa "Conferência entre as vistas" não é partida entre duas páginas quando cabe numa, qualquer que seja o ponto em que cairia', async () => {
    for (let k = 10; k <= 40; k++) {
      const sem = Array.from({ length: k }, (_, i) => m(`livre-${i}`, 5 + i));
      const r = await gerar([
        vista('frente', 'Frente', [m('ombros', 5, { texto: 'Linha dos ombros: 5,0° com a horizontal, lado direito mais alto.' }), m('quadris', 6, { texto: 'Linha dos quadris: 6,0° com a horizontal, lado direito mais alto.' }), ...sem]),
        vista('costas', 'Costas', [m('ombros', 1, { texto: 'Linha dos ombros: 1,0° com a horizontal, lado esquerdo mais alto.' }), m('quadris', 1, { texto: 'Linha dos quadris: 1,0° com a horizontal, lado esquerdo mais alto.' })]),
      ]);
      const iTitulo = r.escritas.findIndex((e) => e.tam === 10.5 && e.texto === 'Conferência entre as vistas (o app compara sozinho)');
      const iFrente = r.escritas.findIndex((e) => e.tam === 10.5 && e.texto === 'Frente');
      const caixa = r.escritas.slice(iTitulo, iFrente).filter((e) => e.tam === 8.2 || e.tam === 10.5);
      expect(caixa.length, `${k} linhas no resumo`).toBeGreaterThan(4);
      expect(new Set(caixa.map((e) => e.pagina)).size, `${k} linhas no resumo`).toBe(1);
    }
  });

  it('cada posição abre com seu título uma vez só, mesmo com várias páginas', async () => {
    const r = await gerar(cheio());
    for (const nome of ['Frente', 'Perfil direito', 'Perfil esquerdo', 'Costas']) expect(titulos(r).filter((t) => t === nome)).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
describe('cabeçalho com nome comprido do paciente e do profissional', () => {
  const NOME_82 = 'MARIA APARECIDA DOS SANTOS OLIVEIRA DE ALMEIDA PEREIRA LIMA ALBUQUERQUE CAVALCANTI';
  const NOME_160 = `${NOME_82} ${NOME_82.replace('MARIA', 'ANA')}`;
  const PROFISSIONAL_LONGO = 'Dr. Rafael Augusto Cavalcanti de Albuquerque Montenegro Pereira da Silva Santos Oliveira · CREFITO 123456-F';
  const BORDA_DIREITA = 210 - 14;
  const unica = [vista('frente', 'Frente', [m('ombros', 2)])];

  interface Retangulo { x: number; y: number; w: number; h: number }
  // Alinhado à direita (numeração das páginas) ou ao centro, o x da escrita não é a borda esquerda do texto.
  const esquerdaDoTexto = (e: Escrita) => (e.alinhamento === 'right' ? e.x - e.larg : e.alinhamento === 'center' ? e.x - e.larg / 2 : e.x);
  const direitaDoTexto = (e: Escrita) => esquerdaDoTexto(e) + e.larg;
  const caixaDoTexto = (e: Escrita): Retangulo => ({ x: esquerdaDoTexto(e), y: e.y - e.tam * 0.3528 * 0.7, w: e.larg, h: e.tam * 0.3528 * 0.9 });
  const tocam = (a: Retangulo, b: Retangulo) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const logo = (): Retangulo => {
    const chamada = vi.mocked(addLogoToDoc).mock.calls.at(-1)!;
    return { x: chamada[1], y: chamada[2], w: chamada[3], h: chamada[3] };
  };

  it('nome de 82 caracteres cabe: a fonte diminui, o texto fica inteiro, não passa da margem direita nem encosta na logo', async () => {
    const r = await gerar(unica, { paciente: NOME_82 });
    const nome = r.escritas.find((e) => e.texto === NOME_82)!;
    expect(nome, 'o nome inteiro numa linha só').toBeDefined();
    expect(nome.tam).toBeLessThan(11.5);
    expect(nome.tam).toBeGreaterThanOrEqual(8.5);
    expect(nome.x + nome.larg).toBeLessThanOrEqual(logo().x - 2);
    for (const e of r.escritas.filter((x) => x.pagina === 1)) {
      expect(direitaDoTexto(e), e.texto).toBeLessThanOrEqual(BORDA_DIREITA + 0.01);
      expect(tocam(caixaDoTexto(e), logo()), `"${e.texto}" encosta na logo`).toBe(false);
    }
  });

  it('nome mais comprido ainda: quebra em duas linhas, na fonte mínima, e o resto do cabeçalho desce sem se sobrepor', async () => {
    const r = await gerar(unica, { paciente: NOME_160 });
    const pedacos = r.escritas.filter((e) => e.pagina === 1 && NOME_160.includes(e.texto.replace(/\.\.\.$/, '')) && e.texto.length > 20);
    expect(pedacos).toHaveLength(2);
    expect(pedacos.map((e) => e.texto).join(' ')).toBe(NOME_160);
    for (const p of pedacos) {
      expect(p.tam).toBe(8.5);
      expect(p.x + p.larg).toBeLessThanOrEqual(logo().x - 2);
    }
    const doPagina = r.escritas.filter((e) => e.pagina === 1 && e.y < 80).map((e) => ({ e, c: caixaDoTexto(e) }));
    for (let i = 0; i < doPagina.length; i++) {
      for (let j = i + 1; j < doPagina.length; j++) {
        if (tocam(doPagina[i].c, doPagina[j].c)) throw new Error(`"${doPagina[i].e.texto}" encosta em "${doPagina[j].e.texto}"`);
      }
    }
  });

  it('nome absurdo (sem espaços e de 300 letras): nunca passa da margem, termina em reticências', async () => {
    const r = await gerar(unica, { paciente: 'A'.repeat(300) });
    for (const e of r.escritas.filter((x) => x.pagina === 1)) expect(direitaDoTexto(e), e.texto).toBeLessThanOrEqual(BORDA_DIREITA + 0.01);
    const linhasDoNome = r.escritas.filter((e) => e.pagina === 1 && /^A+(\.\.\.)?$/.test(e.texto));
    expect(linhasDoNome.length).toBeGreaterThanOrEqual(1);
    expect(linhasDoNome[linhasDoNome.length - 1].texto).toMatch(/\.\.\.$/);
    for (const e of linhasDoNome) expect(e.larg, 'cada linha do nome fica nos 160 mm antes da logo').toBeLessThanOrEqual(160.01);
  });

  it('profissional com nome e CREFITO compridos: a linha de baixo encolhe ou quebra, dentro da página e sem tocar na logo', async () => {
    const r = await gerar(unica, { paciente: NOME_82, profissional: PROFISSIONAL_LONGO });
    const subtitulo = r.escritas.filter((e) => e.pagina === 1 && e.tam <= 9 && e.y > 24 && e.y < 45 && /posição feita|Rafael|CREFITO|Santos/.test(e.texto));
    expect(subtitulo.length).toBeGreaterThanOrEqual(1);
    expect(subtitulo.map((e) => e.texto).join(' ')).toContain('CREFITO 123456-F');
    expect(subtitulo.map((e) => e.texto).join(' ')).toContain('05/10/2026');
    for (const e of subtitulo) expect(direitaDoTexto(e), e.texto).toBeLessThanOrEqual(BORDA_DIREITA + 0.01);
    for (const e of r.escritas.filter((x) => x.pagina === 1)) expect(tocam(caixaDoTexto(e), logo()), `"${e.texto}" encosta na logo`).toBe(false);
  });

  it('cabeçalho de continuação (páginas seguintes) também cabe na página e continua numa linha só', async () => {
    const muitas = Array.from({ length: 45 }, (_, i) => m(`livre-${i}`, 10 + i, { texto: `Ângulo livre ${i}: ${10 + i},0°.` }));
    for (const paciente of [NOME_82, NOME_160, 'A'.repeat(300)]) {
      const r = await gerar([vista('frente', 'Frente', muitas)], { paciente });
      expect(r.paginas).toBeGreaterThanOrEqual(2);
      const continuacao = r.escritas.filter((e) => e.pagina > 1 && e.texto.startsWith('Análise angular da sessão - '));
      expect(continuacao).toHaveLength(r.paginas - 1);
      for (const e of continuacao) expect(direitaDoTexto(e), e.texto.slice(0, 40)).toBeLessThanOrEqual(BORDA_DIREITA + 0.01);
      expect(r.escritas.filter((e) => e.pagina > 1 && e.y < 16)).toHaveLength(r.paginas - 1);
      expect(continuacao.every((e) => e.texto.endsWith(' - 05/10/2026'))).toBe(true);
    }
  });

  it('o relatório de uma vista usa o mesmo cabeçalho: nome de 82 caracteres não passa da margem nem toca na logo', async () => {
    escritas.length = 0;
    await gerarRelatorioAngular({ paciente: NOME_82, profissional: PROFISSIONAL_LONGO, data: '05/10/2026', vistaNome: 'frente', metodo: 'marcacao_manual', medidas: [m('ombros', 2.1, { texto: 'Linha dos ombros: 2,1° com a horizontal, lado direito mais alto.' })] });
    const cabecalho = escritas.filter((e) => e.y < 45);
    expect(cabecalho.length).toBeGreaterThanOrEqual(3);
    for (const e of cabecalho) {
      expect(direitaDoTexto(e), e.texto).toBeLessThanOrEqual(BORDA_DIREITA + 0.01);
      expect(tocam(caixaDoTexto(e), logo()), `"${e.texto}" encosta na logo`).toBe(false);
    }
    expect(escritas.find((e) => e.texto === NOME_82)?.tam).toBeLessThan(11.5);
  });

  it('nomes curtos continuam como eram: nome em 11,5 pt e a linha do profissional inteira numa linha', async () => {
    const r = await gerar(unica);
    const nome = r.escritas.find((e) => e.texto === 'MARIA DA CONCEICAO')!;
    expect(nome.tam).toBe(11.5);
    expect(r.escritas.some((e) => e.texto === '1 posição feita - 05/10/2026 - Dr. Rafael' && e.tam === 9)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe('relatório de uma vista (gerarRelatorioAngular) depois da refatoração', () => {
  const dados = { paciente: 'Maria da Conceição', data: '05/10/2026', vistaNome: 'frente', medidas: [m('ombros', 2.1, { texto: 'Linha dos ombros: 2,1° com a horizontal, lado direito mais alto.' })] };

  it('método automático diz "sugeridos por detecção automática" e não diz que foram conferidos pelo profissional', async () => {
    escritas.length = 0;
    const r = await gerarRelatorioAngular({ ...dados, metodo: 'automatica_conferida' });
    const texto = escritas.map((e) => e.texto).join(' ');
    expect(texto).toContain('Pontos sugeridos por detecção automática (confirmar na foto).');
    expect(texto).not.toMatch(/conferid/i);
    expect(await lerPdf(r.blob)).not.toMatch(/conferid/i);
  });

  it('a tabela marca com asterisco as medidas que pedem conferência, como o relatório da sessão, e a legenda explica', async () => {
    escritas.length = 0;
    await gerarRelatorioAngular({
      ...dados, metodo: 'automatica_conferida',
      medidas: [m('ombros', 4.1, { texto: 'Linha dos ombros: 4,1° com a horizontal, lado direito mais alto.' }), m('quadris', 3.9, { texto: 'Linha dos quadris: 3,9° com a horizontal, lado direito mais alto.' })],
    });
    expect(escritas.filter((e) => e.tam === 9.4).map((e) => e.texto)).toEqual(['4,1°', '3,9° *']);
    const texto = escritas.map((e) => e.texto).join(' ');
    expect(texto).toContain('* Estimativa: confirme a marcação na foto.');
    expect(texto).not.toContain('(estimativa: confirme)');
  });

  it('sem nenhuma medida que peça conferência, a legenda do asterisco não aparece', async () => {
    escritas.length = 0;
    await gerarRelatorioAngular({ ...dados, metodo: 'marcacao_manual', medidas: [m('ombros', 4.1, { texto: 'Linha dos ombros: 4,1° com a horizontal, lado direito mais alto.' })] });
    expect(escritas.map((e) => e.texto).join(' ')).not.toContain('Estimativa: confirme');
  });

  it('dentro de 3° a tabela diz "Alinhado" e mantém o número; acima de 3° mantém o lado, e a legenda explica o erro do método', async () => {
    escritas.length = 0;
    await gerarRelatorioAngular({
      ...dados, metodo: 'marcacao_manual',
      medidas: [m('ombros', 2.1, { texto: 'Linha dos ombros: 2,1° com a horizontal, lado direito mais alto.' }), m('pelve', 4.2, { texto: 'Linha da pelve: 4,2° com a horizontal, lado esquerdo mais alto.' })],
    });
    expect(escritas.filter((e) => e.tam === 9.4).map((e) => e.texto)).toEqual(['2,1°', '4,2° *']);
    expect(escritas.filter((e) => e.tam === 8.2).map((e) => e.texto)).toEqual(['Alinhado', 'Crista ilíaca esquerda mais alta']);
    const texto = escritas.map((e) => e.texto).join(' ');
    expect(texto).not.toContain('Ombro direito mais alto');
    expect(texto).toContain('Alinhado: até 3° do ideal (erro do método).');
  });

  it('sem nenhuma medida alinhada, a legenda do erro do método não aparece', async () => {
    escritas.length = 0;
    await gerarRelatorioAngular({ ...dados, metodo: 'marcacao_manual', medidas: [m('ombros', 4.1, { texto: 'Linha dos ombros: 4,1° com a horizontal, lado direito mais alto.' })] });
    expect(escritas.map((e) => e.texto).join(' ')).not.toContain('erro do método');
  });

  it('os avisos de comparabilidade saem sob a tabela de comparação, antes do aviso do fisioterapeuta, sem encostar em nada', async () => {
    const AVISO = 'Frente: na avaliação anterior a foto foi nivelada (correção de 1,8°); nesta não consta correção de nível. Os ângulos podem não ser comparáveis.';
    const dadosComAnterior = { ...dados, metodo: 'marcacao_manual' as const, anterior: { data: '', medidas: [m('ombros', 3.4, { texto: 'lado direito mais alto' })] } };
    escritas.length = 0;
    await gerarRelatorioAngular({ ...dadosComAnterior, avisos: [AVISO, 'Frente: segundo aviso curto.'] });
    expect(escritas.map((e) => e.texto).join(' ')).toContain(AVISO);
    const tabela = escritas.find((e) => e.tam === 8.5 && e.texto === 'Variação')!;
    const primeira = escritas.find((e) => e.texto.startsWith('Data da avaliação anterior'))!;
    const diferenca = escritas.find((e) => e.texto.startsWith('A variação é a diferença entre os dois números'))!;
    const aviso = escritas.find((e) => e.texto.startsWith('Frente: na avaliação anterior'))!;
    const segundo = escritas.find((e) => e.texto === 'Frente: segundo aviso curto.')!;
    const caixaDoFisio = escritas.find((e) => e.texto === 'A avaliação do fisioterapeuta é necessária')!;
    expect(diferenca.y).toBeGreaterThan(primeira.y);
    expect(aviso.y).toBeGreaterThan(diferenca.y);
    expect(segundo.y).toBeGreaterThan(aviso.y);
    expect(aviso.y).toBeGreaterThan(tabela.y);
    expect(caixaDoFisio.pagina).toBe(segundo.pagina);
    expect(segundo.y).toBeLessThan(caixaDoFisio.y - 3.6);
    for (const e of escritas.filter((x) => /^(Frente:|Data da avaliação|A variação é)/.test(x.texto))) expect(e.x + e.larg, e.texto.slice(0, 30)).toBeLessThanOrEqual(196.01);
    expect(escritas.some((e) => e.tam === 10.5 && e.texto === 'Leitura')).toBe(false);

    escritas.length = 0;
    await gerarRelatorioAngular({ ...dadosComAnterior, anterior: { data: '01/09/2026', medidas: dadosComAnterior.anterior.medidas } });
    expect(escritas.map((e) => e.texto).join(' ')).not.toContain('podem não ser comparáveis');
  });

  it('sem avaliação anterior os avisos vão para a legenda da tabela, e não há tabela de comparação', async () => {
    escritas.length = 0;
    await gerarRelatorioAngular({ ...dados, metodo: 'marcacao_manual', avisos: ['Aviso solto da tela.'] });
    expect(escritas.some((e) => e.texto === 'Aviso solto da tela.')).toBe(true);
    expect(escritas.some((e) => e.texto === 'Variação')).toBe(false);
    expect(escritas.some((e) => e.texto.startsWith('Comparação com a avaliação'))).toBe(false);
  });

  it('com avaliação anterior a tabela de comparação vem na segunda parte do relatório, com a data, o agora, o antes e a variação', async () => {
    escritas.length = 0;
    await gerarRelatorioAngular({
      ...dados, metodo: 'marcacao_manual',
      medidas: [m('ombros', 4.1, { texto: 'Linha dos ombros: 4,1° com a horizontal, lado direito mais alto.' })],
      anterior: { data: '01/09/2026', medidas: [m('ombros', 5.6, { texto: 'Linha dos ombros: 5,6° com a horizontal, lado direito mais alto.' })] },
    });
    const titulo = escritas.find((e) => e.tam === 10.5 && e.texto === 'Comparação com a avaliação de 01/09/2026');
    expect(titulo).toBeDefined();
    const linha = escritas.filter((e) => e.pagina === titulo!.pagina && e.y > titulo!.y && e.y < titulo!.y + 20).map((e) => e.texto);
    expect(linha).toEqual(expect.arrayContaining(['Medida', 'Agora', 'Antes (01/09/2026)', 'Variação', '4,1°', '5,6°', '-1,5°']));
  });

  it('avaliação anterior sem data: o cabeçalho fica "Antes" e a nota abaixo da tabela diz que a data não foi informada', async () => {
    escritas.length = 0;
    await gerarRelatorioAngular({ ...dados, metodo: 'marcacao_manual', anterior: { data: '', medidas: [m('ombros', 3.4, { texto: 'lado direito mais alto' })] } });
    const cabecalho = escritas.find((e) => e.tam === 8.5 && e.texto.startsWith('Antes'))!;
    const variacao = escritas.find((e) => e.tam === 8.5 && e.texto === 'Variação')!;
    expect(cabecalho.texto).toBe('Antes');
    expect(cabecalho.x + cabecalho.larg).toBeLessThan(variacao.x);
    const aviso = escritas.find((e) => e.texto === 'Data da avaliação anterior não informada.')!;
    expect(aviso.y).toBeGreaterThan(cabecalho.y);
    escritas.length = 0;
    await gerarRelatorioAngular({ ...dados, metodo: 'marcacao_manual', anterior: { data: '01/09/2026', medidas: [m('ombros', 3.4, { texto: 'lado direito mais alto' })] } });
    expect(escritas.some((e) => e.texto === 'Antes (01/09/2026)')).toBe(true);
    expect(escritas.some((e) => e.texto.includes('Data da avaliação anterior'))).toBe(false);
  });

  it('o método diz quantas medidas vieram do modelo, quantas foram ajustadas e quantas foram marcadas só à mão', async () => {
    escritas.length = 0;
    await gerarRelatorioAngular({ ...dados, metodo: 'automatica_conferida', pontos: pontos(['ombros', 'quadris'], ['ombros'], ['punho-d']) });
    const texto = escritas.map((e) => e.texto).join(' ');
    expect(texto).toContain('Pontos sugeridos por detecção automática (confirmar na foto) em 2 medidas, 1 ajustada à mão; 1 medida marcada só à mão.');
    expect(texto).not.toMatch(/conferid/i);
  });

  it('método manual segue dizendo que foi marcado à mão, e o nome e a página única não mudam', async () => {
    escritas.length = 0;
    const r = await gerarRelatorioAngular({ ...dados, metodo: 'marcacao_manual' });
    expect(escritas.map((e) => e.texto).join(' ')).toContain('Pontos marcados manualmente pelo profissional.');
    expect(r.nome).toBe('Analise_angular_MARIA_DA_CONCEICAO_2026-10-05.pdf');
    expect(paginasDoPdf(await lerPdf(r.blob))).toBe(1);
  });
});

// ---------------------------------------------------------------------------
describe('PDFs: grupos musculares, incômodos e o aviso de que o fisioterapeuta avalia', () => {
  const AVISO = 'A avaliação do fisioterapeuta é necessária';
  const TITULO_SECAO = 'Possíveis grupos musculares e incômodos (hipóteses)';
  const TITULO_DETALHES = 'Detalhes das hipóteses: incômodos, condutas e fontes';
  const textoTodo = () => escritas.map((e) => e.texto).join(' ');
  const depoisDe = (a: Escrita, b: Escrita) => a.pagina > b.pagina || (a.pagina === b.pagina && a.y > b.y);
  const forasDoRodape = (lista: Escrita[]) => lista.filter((e) => !/^(Pontos marcados|Estimativa por foto|Página \d|Análise angular da sessão ·)/.test(e.texto));
  const base1 = { paciente: 'Maria da Conceição', data: '05/10/2026', metodo: 'marcacao_manual' as const };
  const perfil = [
    m('cva', 40, { texto: 'Ângulo craniovertebral: 40,0° com a horizontal.' }),
    m('joelho', 172, { sentido: 'hiperextensão', texto: 'Ângulo do joelho: 172,0° em hiperextensão.' }),
  ];

  it('uma posição com hipótese: os grupos entram na tabela e os detalhes (incômodos, condutas, fontes) e o aviso vêm depois, antes do rodapé', async () => {
    escritas.length = 0;
    const r = await gerarRelatorioAngular({ ...base1, vistaNome: 'perfil direito', medidas: perfil, posicaoDoLaudo: 'perfil_d', idadeAnos: 34 });
    const texto = textoTodo();
    expect(texto).toContain(TITULO_DETALHES);
    expect(texto).not.toContain(TITULO_SECAO);
    expect(texto).toContain('Hipóteses tiradas só da foto, para o fisioterapeuta conferir no exame físico. Não são diagnóstico.');
    expect(texto).toContain('Cabeça para a frente 40,0° (acentuado)');
    expect(texto).toContain('Músculos que podem estar envolvidos');
    expect(texto).toContain('Flexores profundos do pescoço (longo do pescoço e longo da cabeça)');
    expect(texto).not.toContain('Podem estar tensos ou encurtados');
    expect(texto).not.toContain('Podem estar fracos ou inibidos');
    expect(texto).toContain('Possíveis incômodos');
    expect(texto).toContain('Músculos: pesquisa limitada. Incômodos: pesquisa conflitante.');
    expect(texto).toContain('Falla 2004; Jull 2009; Sheikhhoseini 2018; Mahmoud 2019; Prins 2008');
    expect(texto).not.toContain('Abaixo de 18 anos');
    expect(texto).toContain(AVISO);
    const achar = (t: string, tam: number) => escritas.find((e) => e.texto === t && e.tam === tam)!;
    expect(depoisDe(achar(TITULO_DETALHES, 10.5), achar('Resultados', 10.5))).toBe(true);
    expect(depoisDe(escritas.find((e) => e.texto === AVISO)!, achar(TITULO_DETALHES, 10.5))).toBe(true);
    const rodape = escritas.find((e) => e.texto.startsWith('Pontos marcados manualmente'))!;
    const ultimaDoAviso = escritas.filter((e) => e.tam === 8.1).pop()!;
    expect(ultimaDoAviso.pagina).toBe(rodape.pagina);
    expect(ultimaDoAviso.y).toBeLessThan(rodape.y - 3);
    expect(paginasDoPdf(await lerPdf(r.blob))).toBeGreaterThanOrEqual(1);
  });

  it('menor de idade ou idade desconhecida: a nota de menores entra, e o texto dela nunca passa da margem', async () => {
    for (const idade of [9, null]) {
      escritas.length = 0;
      await gerarRelatorioAngular({ ...base1, vistaNome: 'perfil direito', medidas: perfil, posicaoDoLaudo: 'perfil_d', idadeAnos: idade });
      expect(textoTodo()).toContain('Abaixo de 18 anos');
      for (const e of forasDoRodape(escritas)) expect(e.x + e.larg, e.texto.slice(0, 30)).toBeLessThanOrEqual(196.01);
    }
  });

  it('sem a posição da foto (análise livre) não há seção de hipóteses nem coluna de músculos, mas o aviso continua', async () => {
    escritas.length = 0;
    await gerarRelatorioAngular({ ...base1, vistaNome: 'perfil direito', medidas: perfil });
    expect(textoTodo()).not.toContain(TITULO_SECAO);
    expect(textoTodo()).not.toContain(TITULO_DETALHES);
    expect(textoTodo()).not.toContain('Músculos que podem estar envolvidos');
    expect(textoTodo()).toContain(AVISO);
  });

  it('tudo dentro do erro do método: a tabela diz "Alinhado" e a página não repete isso em notas nem abre a seção de hipóteses, mas o aviso continua', async () => {
    escritas.length = 0;
    await gerarRelatorioAngular({ ...base1, vistaNome: 'frente', medidas: [m('ombros', 1.2, { texto: 'Ombros 1,2°.' })], posicaoDoLaudo: 'frente', idadeAnos: 30 });
    const texto = textoTodo();
    expect(texto).toContain('Alinhado');
    expect(texto).not.toContain('Nenhuma região acima do erro do método tem hipótese de grupo muscular a levantar.');
    expect(texto).not.toContain('Dentro do erro do método (3°), sem hipótese');
    expect(texto).not.toContain(TITULO_SECAO);
    expect(texto).not.toContain(TITULO_DETALHES);
    expect(texto).toContain(AVISO);
  });

  it('muitas regiões: o bloco não é partido entre páginas, nada passa da margem e o aviso não encosta no rodapé', async () => {
    const muitas = [
      m('cva', 40, { texto: 'a' }), m('protracao-ombro', 22, { texto: 'b' }), m('pelve-perfil', 14, { sentido: 'anterior', texto: 'c' }),
      m('cifose', 50, { texto: 'd' }), m('lordose', 45, { texto: 'e' }), m('joelho', 172, { sentido: 'hiperextensão', texto: 'f' }),
    ];
    escritas.length = 0;
    caixas.length = 0;
    const r = await gerarRelatorioAngular({ ...base1, vistaNome: 'perfil direito', medidas: muitas, posicaoDoLaudo: 'perfil_d', idadeAnos: 30 });
    expect(paginasDoPdf(await lerPdf(r.blob))).toBeGreaterThanOrEqual(2);
    for (const e of forasDoRodape(escritas)) expect(e.x + e.larg, e.texto.slice(0, 30)).toBeLessThanOrEqual(196.01);
    const caixasDosBlocos = caixas.filter((c) => c.estilo === 'FD' && c.w > 150 && c.h > 20 && c.h < 120);
    for (const c of caixasDosBlocos) expect(c.y + c.h, `caixa na página ${c.pagina}`).toBeLessThanOrEqual(284);
    const rodape = escritas.find((e) => e.texto.startsWith('Pontos marcados manualmente'))!;
    const ultimaDoAviso = escritas.filter((e) => e.tam === 8.1).pop()!;
    expect(ultimaDoAviso.pagina).toBe(rodape.pagina);
    expect(ultimaDoAviso.y).toBeLessThan(rodape.y - 3);
  });

  it('sessão: bloco por leitura, posição no nome, regiões sem hipótese citadas com a posição, e o aviso no fim', async () => {
    const frente = [m('cabeca', 2, { texto: 'Cabeça 2°.' }), m('ombros', 4.5, { texto: 'Ombros 4,5°.' }), m('joelho-d', 168, { sentido: 'valgo', texto: 'Joelho D.' }), m('joelho-e', 191, { sentido: 'varo', texto: 'Joelho E.' })];
    const r = await gerar([vista('frente', 'Frente', frente), vista('perfil_d', 'Perfil direito', perfil)], { idadeAnos: 9 });
    const t = titulos(r);
    expect(t[t.length - 1]).toBe(TITULO_SECAO);
    expect(r.texto).toContain('Frente: Ombros 4,5° (leve)');
    expect(r.texto).toContain('Frente: Joelho direito 168,0° (acentuado)');
    expect(r.texto).toContain('Perfil direito: Cabeça para a frente 40,0° (sem classificação)');
    expect(r.texto).toContain('Dentro do erro do método (3°), sem hipótese: Cabeça (frente).');
    expect(r.texto).toContain('Sem hipótese de grupo muscular com apoio em estudo (joelho em varo): Joelho esquerdo (frente).');
    expect(r.texto).toContain('Abaixo de 18 anos');
    const iAviso = r.escritas.findIndex((e) => e.texto === AVISO);
    expect(iAviso).toBeGreaterThan(r.escritas.findIndex((e) => e.tam === 10.5 && e.texto === TITULO_SECAO));
    for (const e of forasDoRodape(r.escritas).filter((x) => x.alinhamento !== 'right')) expect(e.x + e.larg, e.texto.slice(0, 30)).toBeLessThanOrEqual(196.01);
    const rodape = r.escritas.find((e) => e.texto.startsWith('Estimativa por foto'))!;
    const noAviso = r.escritas.filter((e) => e.tam === 8.1);
    for (const e of noAviso) expect(e.y, 'aviso acima do rodapé').toBeLessThan(rodape.y - 1);
  });

  it('quanto mais linhas na tabela, o aviso passa para a página seguinte em vez de encostar no rodapé', async () => {
    const paginasVistas = new Set<number>();
    for (let n = 1; n <= 14; n++) {
      const medidas = [m('ombros', 1.1, { texto: 'Ombros 1,1°.' }), ...Array.from({ length: n }, (_, i) => m(`livre-${i}`, 10 + i, { texto: `Medida livre ${i}: ${10 + i}° com a horizontal.` }))];
      escritas.length = 0;
      await gerarRelatorioAngular({ ...base1, vistaNome: 'frente', medidas, posicaoDoLaudo: 'frente', idadeAnos: 30 });
      const rodape = escritas.find((e) => e.texto.startsWith('Pontos marcados manualmente'))!;
      const doAviso = escritas.filter((e) => e.tam === 8.1);
      expect(doAviso.length, `n=${n}`).toBeGreaterThan(0);
      for (const e of doAviso) {
        paginasVistas.add(e.pagina);
        if (e.pagina === rodape.pagina) expect(e.y, `n=${n}`).toBeLessThan(rodape.y - 3);
      }
    }
    expect(paginasVistas.size).toBeGreaterThanOrEqual(1);
  });

  it('sessão: adulto não recebe a nota de menores; idade não informada recebe', async () => {
    const r1 = await gerar([vista('perfil_d', 'Perfil direito', perfil)], { idadeAnos: 34 });
    expect(r1.texto).toContain('Cabeça para a frente 40,0° (acentuado)');
    expect(r1.texto).not.toContain('Abaixo de 18 anos');
    const r2 = await gerar([vista('perfil_d', 'Perfil direito', perfil)]);
    expect(r2.texto).toContain('Abaixo de 18 anos');
  });

  it('sessão sem medida do laudo (só membros superiores) não tem a seção, mas traz o aviso', async () => {
    const r = await gerar([vista('frente', 'Frente', [m('cotovelo-d', 10, { texto: 'Cotovelo.' })])]);
    expect(r.texto).not.toContain(TITULO_SECAO);
    expect(r.texto).toContain(AVISO);
  });

  it('o perfil de nota antiga (sem lado) e a análise livre não entram nas hipóteses', async () => {
    const r = await gerar([vista('perfil_sem_lado', 'Perfil', perfil)], { idadeAnos: 30 });
    expect(r.texto).not.toContain(TITULO_SECAO);
    expect(r.texto).toContain(AVISO);
  });
});

// ---------------------------------------------------------------------------
describe('PDFs: hipóteses musculares da cabeça aos pés, uma faixa por região', () => {
  const TITULO_SECAO = 'Possíveis grupos musculares e incômodos (hipóteses)';
  const TITULO_DETALHES = 'Detalhes das hipóteses: incômodos, condutas e fontes';
  const NOMES_DE_REGIAO = ['Cabeça e pescoço', 'Ombros e braços', 'Tronco e coluna', 'Pelve e quadril', 'Joelhos', 'Tornozelos e pés', 'Corpo todo (fio de prumo)', 'Outras medidas'];
  const base1 = { paciente: 'Maria da Conceição', data: '05/10/2026', metodo: 'marcacao_manual' as const };
  const daSecao = (lista: Escrita[], titulo = TITULO_SECAO) => lista.slice(lista.findIndex((e) => e.tam === 10.5 && e.texto === titulo));
  // Caixas de largura inteira desenhadas do título da seção em diante (os blocos e o aviso): antes dele vêm a leitura, as tabelas e as fotos.
  const caixasDaSecao = (lista: Caixa[], titulo: Escrita) => lista.filter((c) => c.estilo === 'FD' && c.w === 182 && (c.pagina > titulo.pagina || (c.pagina === titulo.pagina && c.y >= titulo.y)));
  // Faixa de região: 8 pt em negrito a 18 mm; título de bloco: 8,8 pt a 20 mm. A tabela-resumo também tem faixas de região, por isso só se lê depois do título da seção.
  const ehFaixa = (e: Escrita) => e.tam === 8 && e.x === 18 && NOMES_DE_REGIAO.includes(e.texto);
  const ehBloco = (e: Escrita) => e.tam === 8.8 && e.x === 20 && /^(Frente|Costas|Perfil direito|Perfil esquerdo): /.test(e.texto);
  const roteiro = (lista: Escrita[]) => daSecao(lista).filter((e) => ehFaixa(e) || ehBloco(e)).map((e) => (ehFaixa(e) ? `# ${e.texto}` : e.texto));
  // Menor de 18 anos não tem nível para o ângulo craniovertebral: a ordem e os nomes são os mesmos, só o parêntese final muda.
  // O título de duas posições juntas pode passar a largura da linha: o PDF quebra depois de "(sem" e o resto vem numa linha à parte, que o roteiro não lê.
  const semNivel = (linhas: string[]) => linhas.map((t) => t.replace(/ \((leve|acentuado|sem classificação)\)/g, '').replace(/ \(sem$/, ''));

  const COMPLETA = [
    vista('costas', 'Costas', [m('pelve', 6, { texto: 'Pelve 6°.' }), m('ombros', 5, { texto: 'Ombros 5°.' })]),
    vista('perfil_e', 'Perfil esquerdo', [m('cva', 41, { texto: 'CVA 41°.' })]),
    vista('frente', 'Frente', [m('joelho-d', 168, { sentido: 'valgo', texto: 'Joelho D.' }), m('ombros', 4.5, { texto: 'Ombros 4,5°.' }), m('cabeca', 6, { texto: 'Cabeça 6°.' })]),
    vista('perfil_d', 'Perfil direito', [m('joelho', 172, { sentido: 'hiperextensão', texto: 'Joelho de lado.' }), m('cva', 40, { texto: 'CVA 40°.' })]),
  ];
  // Os dois perfis da cabeça e a frente e as costas dos ombros dizem o mesmo (mesma hipótese e mesmo texto): o detalhe sai uma vez só, com as medidas de cada posição no título.
  const ESPERADO = [
    '# Cabeça e pescoço',
    'Frente: Cabeça 6,0° (leve)',
    'Perfil direito: Cabeça para a frente 40,0° (acentuado) - Perfil esquerdo: Cabeça para a frente 41,0° (acentuado)',
    '# Ombros e braços',
    'Frente: Ombros 4,5° (leve) - Costas: Ombros 5,0° (leve)',
    '# Pelve e quadril',
    'Costas: Pelve 6,0° (leve)',
    '# Joelhos',
    'Frente: Joelho direito 168,0° (acentuado)',
    'Perfil direito: Joelho de lado 172,0° (acentuado)',
  ];

  it('sessão: uma faixa por região da cabeça aos pés, cada uma antes dos seus blocos, qualquer que seja a ordem em que as posições chegam', async () => {
    const r = await gerar(COMPLETA, { idadeAnos: 30 });
    expect(roteiro(r.escritas)).toEqual(ESPERADO);
    const invertida = await gerar([...COMPLETA].reverse().map((v) => ({ ...v, medidas: [...v.medidas].reverse() })), { idadeAnos: 30 });
    expect(roteiro(invertida.escritas)).toEqual(ESPERADO);
  });

  it('sessão: a faixa é um retângulo azul-claro de 6,4 mm na largura do texto, e o bloco começa logo abaixo dela', async () => {
    const r = await gerar(COMPLETA, { idadeAnos: 30 });
    const secao = daSecao(r.escritas);
    const faixa = secao.find(ehFaixa)!;
    const retangulo = r.caixas.find((c) => c.estilo === 'F' && c.pagina === faixa.pagina && c.h === 6.4 && Math.abs(c.y + 4.3 - faixa.y) < 0.01)!;
    expect(retangulo).toBeDefined();
    expect(retangulo.x).toBe(14);
    expect(retangulo.w).toBe(182);
    const primeiroBloco = secao.find(ehBloco)!;
    expect(primeiroBloco.pagina).toBe(faixa.pagina);
    expect(primeiroBloco.y - faixa.y).toBeGreaterThan(7);
    expect(primeiroBloco.y - faixa.y).toBeLessThan(10);
  });

  it('sessão: as frases das regiões sem bloco seguem a mesma ordem, misturando as posições', async () => {
    const r = await gerar([
      vista('costas', 'Costas', [m('ombros', 1, { texto: 'Ombros 1°.' })]),
      vista('perfil_d', 'Perfil direito', [m('joelho', 168, { sentido: 'flexão', texto: 'Joelho.' }), m('cva', 50, { texto: 'CVA 50°.' })]),
      vista('frente', 'Frente', [m('joelho-e', 191, { sentido: 'varo', texto: 'Joelho E.' }), m('ombros', 2, { texto: 'Ombros 2°.' }), m('cabeca', 1, { texto: 'Cabeça 1°.' })]),
    ], { idadeAnos: 30 });
    expect(r.texto).toContain('Dentro do erro do método (3°), sem hipótese: Cabeça (frente), Ombros (frente), Ombros (costas).');
    const i = (t: string) => r.texto.indexOf(t);
    expect(i('Cabeça para a frente (perfil direito)')).toBeGreaterThan(-1);
    expect(i('Cabeça para a frente (perfil direito)')).toBeLessThan(i('Joelho esquerdo (frente)'));
    expect(i('Joelho esquerdo (frente)')).toBeLessThan(i('Joelho de lado (perfil direito)'));
  });

  it('sessão: a faixa nunca fica sozinha no fim da página, em qualquer altura em que a seção comece', async () => {
    const vistasDaVez = (n: number) => COMPLETA.map((v) => (v.posicao === 'perfil_e'
      ? { ...v, medidas: [...v.medidas, ...Array.from({ length: n }, (_, i) => m(`livre-${i}`, 10 + i, { texto: `Medida livre ${i}.` }))] }
      : v));
    let comFaixaNoTopo = 0;
    let comMaisDeUmaPagina = 0;
    // A idade muda a altura dos blocos (a nota de menores entra) e a quantidade de linhas muda onde a seção começa: juntas, cobrem as alturas de página.
    for (const [n, idade] of Array.from({ length: 25 }, (_, i) => i).flatMap((i) => [[i, 30], [i, 9]] as const)) {
      const r = await gerar(vistasDaVez(n), { idadeAnos: idade });
      expect(semNivel(roteiro(r.escritas)), `n=${n}, idade ${idade}`).toEqual(semNivel(ESPERADO));
      const secao = daSecao(r.escritas);
      expect(secao[0].pagina, `n=${n}, idade ${idade}: o título da seção vai junto da primeira faixa`).toBe(secao.find(ehFaixa)!.pagina);
      for (const c of caixasDaSecao(r.caixas, secao[0])) {
        expect(c.y + c.h, `n=${n}, idade ${idade}: caixa na página ${c.pagina} passou do fim do conteúdo`).toBeLessThanOrEqual(268.01);
      }
      for (const [k, e] of secao.entries()) {
        if (!ehFaixa(e)) continue;
        const proxima = secao.slice(k + 1).find(ehBloco)!;
        expect(proxima.pagina, `n=${n}, faixa "${e.texto}" na página ${e.pagina}`).toBe(e.pagina);
        if (e.y < 30) comFaixaNoTopo++;
      }
      if (new Set(secao.map((x) => x.pagina)).size > 1) comMaisDeUmaPagina++;
    }
    expect(comFaixaNoTopo, 'alguma faixa caiu no topo de uma página nova').toBeGreaterThan(0);
    expect(comMaisDeUmaPagina, 'a seção atravessou páginas em alguns casos').toBeGreaterThan(0);
  });

  it('uma posição: as faixas também saem da cabeça aos pés, mesmo com as medidas fora de ordem', async () => {
    const medidas = [
      m('cva', 40, { texto: 'a' }), m('pelve-perfil', 14, { sentido: 'anterior', texto: 'c' }), m('cifose', 50, { texto: 'd' }),
      m('protracao-ombro', 22, { texto: 'b' }), m('lordose', 45, { texto: 'e' }), m('joelho', 172, { sentido: 'hiperextensão', texto: 'f' }),
    ];
    escritas.length = 0;
    await gerarRelatorioAngular({ ...base1, vistaNome: 'perfil direito', medidas, posicaoDoLaudo: 'perfil_d', idadeAnos: 30 });
    const secao = daSecao(escritas, TITULO_DETALHES);
    const faixas = secao.filter(ehFaixa).map((e) => e.texto);
    expect(faixas).toEqual(['Cabeça e pescoço', 'Ombros e braços', 'Tronco e coluna', 'Pelve e quadril', 'Joelhos']);
    const blocos = secao.filter((e) => e.tam === 8.8 && e.x === 20).map((e) => e.texto);
    expect(blocos.map((t) => t.replace(/ \d.*$/, ''))).toEqual(['Cabeça para a frente', 'Ombro para a frente', 'Curva torácica', 'Curva lombar', 'Inclinação da pelve', 'Joelho de lado']);
  });

  it('uma posição: a faixa vai junto do primeiro bloco do grupo, em qualquer altura da página', async () => {
    // O que vem acima das hipóteses desloca o ponto onde elas começam: a altura da foto (de 27 a 118 mm, de 3 em 3 mm), as linhas da tabela de medidas
    // (6,4 mm cada) e as linhas do rodapé do método (3,3 mm cada, que também mudam o fim da página). A idade muda a altura dos blocos.
    // Juntas, fazem cada bloco que abre uma região cair em todas as folgas possíveis, inclusive nos 5,4 mm em que só a conta da faixa o empurra para a página seguinte.
    const NOTA_DO_METODO = 'Observação do profissional sobre o método de marcação. ';
    const semFoto = Array.from({ length: 17 }, (_, i) => [i, 0] as const);
    const comFoto = [0, 5, 10, 15].flatMap((i) => Array.from({ length: 31 }, (_, f) => [i, 90 + f * 10] as const));
    const combinacoes = [...semFoto, ...comFoto].flatMap(([i, px]) => [30, 9].flatMap((idade) => [0, 3].map((rep) => [i, idade, rep, px] as const)));
    for (const [n, idade, rep, px] of combinacoes) {
      const medidas = [
        m('cva', 40, { texto: 'a' }), m('protracao-ombro', 22, { texto: 'b' }), m('cifose', 50, { texto: 'd' }), m('lordose', 45, { texto: 'e' }),
        m('pelve-perfil', 14, { sentido: 'anterior', texto: 'c' }), m('joelho', 172, { sentido: 'hiperextensão', texto: 'f' }),
        ...Array.from({ length: n }, (_, i) => m(`livre-${i}`, 10 + i, { texto: `Medida livre ${i}: ${10 + i}° com a horizontal.` })),
      ];
      escritas.length = 0;
      caixas.length = 0;
      await gerarRelatorioAngular({ ...base1, vistaNome: 'perfil direito', medidas, posicaoDoLaudo: 'perfil_d', idadeAnos: idade, notaExtra: NOTA_DO_METODO.repeat(rep) || undefined, imagem: px ? { url: foto(600, px), w: 600, h: px } : undefined });
      const secao = daSecao(escritas, TITULO_DETALHES);
      const quando = `n=${n}, idade ${idade}, rodapé ${rep}, foto ${px}`;
      expect(secao[0].pagina, `${quando}: o título da seção vai junto da primeira faixa`).toBe(secao.find(ehFaixa)!.pagina);
      // O rodapé do método começa 4 mm abaixo do fim do conteúdo; nenhuma caixa pode invadi-lo.
      const fimDoConteudo = escritas.find((e) => e.texto.startsWith('Pontos marcados manualmente'))!.y - 4;
      for (const c of caixasDaSecao(caixas, secao[0])) {
        expect(c.y + c.h, `${quando}: caixa na página ${c.pagina} passou do fim do conteúdo`).toBeLessThanOrEqual(fimDoConteudo + 0.01);
      }
      for (const [k, e] of secao.entries()) {
        if (!ehFaixa(e)) continue;
        const proxima = secao.slice(k + 1).find((x) => x.tam === 8.8 && x.x === 20)!;
        expect(proxima.pagina, `${quando}, faixa "${e.texto}" na página ${e.pagina}`).toBe(e.pagina);
      }
    }
  }, 60_000);

  it('sem hipótese nenhuma não há faixa de região', async () => {
    const r = await gerar([vista('frente', 'Frente', [m('ombros', 1.2, { texto: 'Ombros 1,2°.' })])], { idadeAnos: 30 });
    expect(daSecao(r.escritas).filter(ehFaixa)).toEqual([]);
    expect(r.texto).toContain('Nenhuma região acima do erro do método tem hipótese de grupo muscular a levantar.');
  });
});

// ---------------------------------------------------------------------------
describe('PDF de uma posição: resultado direto, desenho do lado e músculos na primeira tabela (frente, costas e os dois perfis)', () => {
  const base1 = { paciente: 'Maria da Conceição', data: '05/10/2026', metodo: 'marcacao_manual' as const };
  // O jsPDF devolve a cor arredondada (240,138,36 volta como #ef8923): a ponta branca é a que se reconhece com certeza.
  const BRANCO = '#ffffff';
  const TITULO_DETALHES = 'Detalhes das hipóteses: incômodos, condutas e fontes';
  const FRASES_DO_CATALOGO = /do lado mais alto|do lado da inclinação|para onde a cabeça inclina/;

  // Frente e costas: lados diferentes em cada linha de altura, uma linha alinhada e um joelho em valgo.
  const NIVEIS = [
    m('cabeca', 6, { texto: 'Inclinação da cabeça: 6,0°, lado direito mais alto.' }),
    m('ombros', 6.4, { texto: 'Linha dos ombros: 6,4° com a horizontal, lado direito mais alto.' }),
    m('pelve', 9, { texto: 'Linha da pelve: 9,0° com a horizontal, lado esquerdo mais alto.' }),
    m('quadris', 2.1, { texto: 'Linha dos quadris: 2,1° com a horizontal, lado direito mais alto.' }),
    m('joelho-d', 168, { sentido: 'valgo', texto: 'Ângulo do joelho direito: 168,0° em valgo.' }),
  ];
  const PERFIL = [
    m('cva', 40, { texto: 'Ângulo craniovertebral: 40,0° com a horizontal.' }),
    m('cabeca-anterior', 8, { sentido: 'cabeça à frente do ombro', texto: 'Cabeça à frente do ombro: 8,0°.' }),
    m('protracao-ombro', 22, { texto: 'Protração do ombro: 22,0°.' }),
    m('tronco-perfil', 10, { texto: 'Inclinação do tronco: 10,0°.' }),
    m('curvas-coluna', 50, { texto: 'Curvas da coluna: 50,0°. Não é o ângulo de Cobb.' }),
    m('pelve-perfil', 14, { sentido: 'anterior', texto: 'Inclinação pélvica: 14,0° anterior.' }),
    m('quadril-perfil', 160, { sentido: 'flexão', texto: 'Ângulo do quadril: 160,0° em flexão.' }),
    m('joelho', 172, { sentido: 'hiperextensão', texto: 'Ângulo do joelho: 172,0° em hiperextensão.' }),
  ];

  async function gerarUma(extra: Partial<DadosRelatorioAngular>) {
    escritas.length = 0; caixas.length = 0; figuras.length = 0; circulos.length = 0;
    const r = await gerarRelatorioAngular({ ...base1, vistaNome: 'frente', medidas: [], ...extra });
    const lista = [...escritas];
    const x = (t: string) => lista.find((e) => e.tam === 8.3 && e.texto === t)?.x ?? Number.NaN;
    const colunaValor = x('Valor'), colunaResultado = x('Resultado'), colunaMusculos = x('Músculos que podem estar envolvidos');
    const textosEm = (de: number, ate: number, tam?: number) => lista.filter((e) => e.x >= de && e.x < ate && (tam === undefined || e.tam === tam));
    return {
      ...r, escritas: lista, circulos: [...circulos], figuras: [...figuras], texto: lista.map((e) => e.texto).join(' '),
      colunaValor, colunaResultado, colunaMusculos,
      valores: lista.filter((e) => e.tam === 9.4).map((e) => e.texto),
      niveis: textosEm(colunaValor, colunaResultado, 7).map((e) => e.texto),
      resultados: lista.filter((e) => e.tam === 8.2).map((e) => e.texto),
      apoios: textosEm(colunaResultado, colunaMusculos, 7).map((e) => e.texto),
      musculos: textosEm(colunaMusculos, 200).map((e) => e.texto).join(' '),
      rotulos: textosEm(colunaMusculos, 200, 6.9).map((e) => e.texto),
    };
  }

  // O desenho do desnível: dois círculos (a ponta da esquerda e a da direita), o mais alto da página é o laranja.
  const iconesDoPdf = (lista: Circulo[]) => {
    const pares: { laranjaNa: 'esquerda' | 'direita'; laranjaMaisAlta: boolean }[] = [];
    for (let i = 0; i + 1 < lista.length; i += 2) {
      const [esq, dir] = [lista[i], lista[i + 1]];
      expect(esq.x, 'a primeira ponta é a da esquerda').toBeLessThan(dir.x);
      const laranjaNaEsquerda = esq.cor.toLowerCase() !== BRANCO;
      expect(laranjaNaEsquerda !== (dir.cor.toLowerCase() !== BRANCO), 'uma ponta só é laranja, a outra é branca').toBe(true);
      pares.push({ laranjaNa: laranjaNaEsquerda ? 'esquerda' : 'direita', laranjaMaisAlta: laranjaNaEsquerda ? esq.y < dir.y : dir.y < esq.y });
    }
    return pares;
  };
  const letrasDoDesenho = (lista: Escrita[]) => lista.filter((e) => e.tam === 5.6);

  it('frente: a primeira tabela diz o lado mais alto e o mais baixo, o nível e os grupos musculares, no lado certo', async () => {
    const r = await gerarUma({ medidas: NIVEIS, posicaoDoLaudo: 'frente', idadeAnos: 30 });
    expect(r.escritas.some((e) => e.tam === 10.5 && e.texto === 'Resultados')).toBe(true);
    expect(r.escritas.some((e) => e.tam === 6.8 && e.texto === 'hipóteses, a conferir no exame físico')).toBe(true);
    expect(r.valores).toEqual(['6,0°', '6,4°', '9,0° *', '2,1° *', '168,0°']);
    expect(r.niveis).toEqual(['Leve', 'Acentuado', 'Acentuado', 'Acentuado']);
    expect(r.resultados).toEqual(['Inclinada para a esquerda', 'Ombro direito mais alto', 'Crista ilíaca esquerda mais alta', 'Alinhado', 'Joelho em valgo']);
    expect(r.apoios).toEqual(['orelha direita mais alta', 'esquerdo mais baixo', 'direita mais baixa', 'joelho para dentro']);
    expect(r.rotulos.filter((t) => t === 'Tensos')).toHaveLength(4);
    expect(r.rotulos.filter((t) => t === 'Fracos')).toHaveLength(3);
    expect(r.musculos).toContain('Trapézio superior e elevador da escápula do lado direito');
    expect(r.musculos).toContain('Trapézio inferior e serrátil anterior do lado direito');
    expect(r.musculos).toContain('Quadrado lombar do lado esquerdo');
    expect(r.musculos).toContain('elevador da escápula, do lado esquerdo');
    expect(r.musculos).toContain('Adutores, tensor da fáscia lata e banda iliotibial');
  });

  it('frente: as frases de lado do catálogo não sobram em nenhum lugar do PDF, nem nos detalhes', async () => {
    const r = await gerarUma({ medidas: NIVEIS, posicaoDoLaudo: 'frente', idadeAnos: 30 });
    expect(r.texto).not.toMatch(FRASES_DO_CATALOGO);
    expect(r.texto).toContain(TITULO_DETALHES);
    expect(r.texto).toContain('Tensão no pescoço e na parte de cima das costas do lado direito');
    expect(r.texto).toContain('Tensão no pescoço e no ombro do lado esquerdo');
  });

  it('frente: a linha alinhada não leva músculos, e a legenda explica o "Alinhado", o desenho e os músculos', async () => {
    const r = await gerarUma({ medidas: NIVEIS, posicaoDoLaudo: 'frente', idadeAnos: 30 });
    const alinhado = r.escritas.find((e) => e.tam === 8.2 && e.texto === 'Alinhado')!;
    const naMesmaLinha = r.escritas.filter((e) => e.pagina === alinhado.pagina && e.x >= r.colunaMusculos && Math.abs(e.y - alinhado.y) < 3);
    expect(naMesmaLinha.map((e) => e.texto)).toEqual([]);
    expect(r.texto).toContain('Alinhado: até 3° do ideal (erro do método).');
    expect(r.texto).toContain('D e E: lado direito e esquerdo do cliente.');
    expect(r.texto).toContain('* Estimativa: confirme a marcação na foto.');
    expect(r.texto).toContain('Músculos: hipóteses tiradas só da foto');
  });

  it('frente: o desenho do desnível põe o D à esquerda de quem olha e a bolinha laranja na ponta mais alta', async () => {
    const r = await gerarUma({ medidas: NIVEIS, posicaoDoLaudo: 'frente', idadeAnos: 30 });
    // cabeça (lóbulo direito mais alto), ombros (direito) e pelve (esquerdo): quadris está alinhado e não ganha desenho
    expect(iconesDoPdf(r.circulos)).toEqual([
      { laranjaNa: 'esquerda', laranjaMaisAlta: true }, { laranjaNa: 'esquerda', laranjaMaisAlta: true }, { laranjaNa: 'direita', laranjaMaisAlta: true },
    ]);
    const letras = letrasDoDesenho(r.escritas);
    expect(letras.map((e) => e.texto)).toEqual(['D', 'E', 'D', 'E', 'D', 'E']);
    for (let i = 0; i < letras.length; i += 2) expect(letras[i].x).toBeLessThan(letras[i + 1].x);
  });

  it('costas: o desenho inverte (o E fica à esquerda de quem olha) e a bolinha laranja segue o lado do cliente, não o da foto', async () => {
    const r = await gerarUma({ vistaNome: 'costas', medidas: NIVEIS, posicaoDoLaudo: 'costas', idadeAnos: 30 });
    expect(r.resultados).toEqual(['Inclinada para a esquerda', 'Ombro direito mais alto', 'Crista ilíaca esquerda mais alta', 'Alinhado', 'Joelho em valgo']);
    expect(iconesDoPdf(r.circulos)).toEqual([
      { laranjaNa: 'direita', laranjaMaisAlta: true }, { laranjaNa: 'direita', laranjaMaisAlta: true }, { laranjaNa: 'esquerda', laranjaMaisAlta: true },
    ]);
    const letras = letrasDoDesenho(r.escritas);
    expect(letras.map((e) => e.texto)).toEqual(['E', 'D', 'E', 'D', 'E', 'D']);
    for (let i = 0; i < letras.length; i += 2) expect(letras[i].x).toBeLessThan(letras[i + 1].x);
    expect(r.texto).toContain('Vista costas');
    expect(r.musculos).toContain('Trapézio superior e elevador da escápula do lado direito');
  });

  it('o texto de cada linha é o mesmo em frente e em costas: só o desenho muda', async () => {
    const frente = await gerarUma({ medidas: NIVEIS, posicaoDoLaudo: 'frente', idadeAnos: 30 });
    const costas = await gerarUma({ vistaNome: 'costas', medidas: NIVEIS, posicaoDoLaudo: 'costas', idadeAnos: 30 });
    expect(costas.valores).toEqual(frente.valores);
    expect(costas.niveis).toEqual(frente.niveis);
    expect(costas.apoios).toEqual(frente.apoios);
    expect(costas.musculos).toBe(frente.musculos);
  });

  it.each([
    ['perfil_d', 'perfil direito', 'Vista perfil direito'],
    ['perfil_e', 'perfil esquerdo', 'Vista perfil esquerdo'],
  ] as const)('%s: resultado direto onde a medida tem sentido, "-" onde só descreve, sem desenho do lado', async (posicao, vistaNome, subtitulo) => {
    const r = await gerarUma({ vistaNome, medidas: PERFIL, posicaoDoLaudo: posicao, idadeAnos: 30 });
    expect(r.texto).toContain(subtitulo);
    expect(r.resultados).toEqual(['Cabeça para a frente', 'Cabeça à frente do ombro', 'Inclinação anterior', 'Quadril em flexão', 'Joelho em hiperextensão']);
    expect(r.apoios).toEqual(['EIAS mais baixa que a EIPS', 'coxa à frente do tronco', 'atrás da linha quadril-tornozelo']);
    const tracos = r.escritas.filter((e) => e.tam === 8.4 && e.texto === '-');
    expect(tracos.filter((e) => e.x < r.colunaMusculos), 'sem resultado direto: protração, tronco e curvas da coluna').toHaveLength(3);
    expect(tracos.filter((e) => e.x >= r.colunaMusculos), 'sem texto de laudo: cabeça à frente do ombro e quadril').toHaveLength(2);
    expect(r.circulos).toEqual([]);
    expect(letrasDoDesenho(r.escritas)).toEqual([]);
    expect(r.texto).not.toContain('D e E: lado direito e esquerdo do cliente.');
    expect(r.valores).toEqual(['40,0° *', '8,0° *', '22,0°', '10,0°', '50,0°', '14,0°', '160,0° *', '172,0° *']);
  });

  it('perfil: as medidas que só descrevem entram com a ressalva "só se o exame confirmar", e a que tem laudo sem hipótese diz isso', async () => {
    const r = await gerarUma({ vistaNome: 'perfil direito', medidas: PERFIL, posicaoDoLaudo: 'perfil_d', idadeAnos: 30 });
    expect(r.escritas.filter((e) => e.texto === 'Só se o exame confirmar a alteração:')).toHaveLength(3);
    expect(r.escritas.filter((e) => e.texto === 'Sem hipótese definida'), 'só o tronco de lado tem laudo sem hipótese').toHaveLength(1);
    expect(r.musculos).toContain('Flexores profundos do pescoço (longo do pescoço e longo da cabeça) e trapézio inferior');
    expect(r.musculos).toContain('Gastrocnêmio e sóleo');
  });

  it('perfil: só a ressalva do método vai para "Observações das medidas"; o que a tabela já diz não se repete', async () => {
    const r = await gerarUma({ vistaNome: 'perfil direito', medidas: PERFIL, posicaoDoLaudo: 'perfil_d', idadeAnos: 30 });
    expect(r.escritas.some((e) => e.tam === 10.5 && e.texto === 'Observações das medidas')).toBe(true);
    expect(r.texto).toContain('Curvas da coluna: 50,0°. Não é o ângulo de Cobb.');
    for (const repetida of ['Protração do ombro: 22,0°.', 'Inclinação do tronco: 10,0°.', 'Ângulo do quadril: 160,0° em flexão.']) expect(r.texto, repetida).not.toContain(repetida);
  });

  it('análise livre (sem a posição da foto): a tabela se chama "Medidas", só tem Medida e Valor, e a leitura vem da própria ferramenta', async () => {
    const livre = [m('cobb', 21.4, { texto: 'Ângulo entre as duas retas (tipo Cobb): 21,4°. Medido na foto sobre as retas marcadas; não substitui o Cobb da radiografia.' })];
    const r = await gerarUma({ vistaNome: 'livre', tituloDaAnalise: 'Análise livre', medidas: livre });
    expect(r.escritas.some((e) => e.tam === 10.5 && e.texto === 'Medidas')).toBe(true);
    expect(r.escritas.some((e) => e.tam === 10.5 && e.texto === 'Resultados')).toBe(false);
    expect(r.escritas.some((e) => e.tam === 8.3 && e.texto === 'Resultado')).toBe(false);
    expect(r.texto).not.toContain('Músculos que podem estar envolvidos');
    expect(r.escritas.some((e) => e.tam === 10.5 && e.texto === 'Leitura')).toBe(true);
    expect(r.texto).toContain('Ângulo entre as duas retas (tipo Cobb): 21,4°.');
  });

  it('a tabela comprida passa para a página seguinte entre uma linha e outra, com o cabeçalho de novo, e nenhuma medida some', async () => {
    const muitas = [NIVEIS[1], ...Array.from({ length: 39 }, (_, i) => m(`livre-${i}`, 10 + i, { texto: `Medida livre ${i}: ${10 + i}° com a horizontal.` }))];
    const r = await gerarUma({ medidas: muitas, posicaoDoLaudo: 'frente', idadeAnos: 30 });
    const continuacoes = r.escritas.filter((e) => e.tam === 10.5 && e.texto === 'Resultados (continuação)');
    expect(continuacoes.length).toBeGreaterThanOrEqual(1);
    expect(continuacoes.every((e) => e.pagina > 1)).toBe(true);
    const cabecalhos = r.escritas.filter((e) => e.tam === 8.3 && e.texto === 'Valor');
    expect(cabecalhos).toHaveLength(continuacoes.length + 1);
    expect(r.valores).toHaveLength(40);
    expect(new Set(r.valores.slice(1)).size, 'nenhuma linha repetida pela quebra de página').toBe(39);
  });

  it('a foto ocupa o que a tabela deixa: grande com poucas linhas, no mínimo de 62 mm com a tabela comprida', async () => {
    const imagem = { url: foto(600, 800), w: 600, h: 800 };
    const curta = await gerarUma({ medidas: NIVEIS, posicaoDoLaudo: 'frente', idadeAnos: 30, imagem });
    expect(curta.figuras).toHaveLength(1);
    expect(curta.figuras[0].h).toBeGreaterThan(62);
    expect(curta.figuras[0].h).toBeLessThanOrEqual(118);
    const comprida = await gerarUma({ medidas: [NIVEIS[1], ...Array.from({ length: 39 }, (_, i) => m(`livre-${i}`, 10 + i))], posicaoDoLaudo: 'frente', idadeAnos: 30, imagem });
    expect(comprida.figuras[0].h).toBeCloseTo(62, 5);
  });

  it('tudo dentro do erro do método: a coluna de músculos some, a tabela usa a largura toda e a página não abre seção de hipóteses nem frase de "nenhuma região"', async () => {
    const r = await gerarUma({ medidas: [m('ombros', 2, { texto: 'Linha dos ombros: 2,0°, lado direito mais alto.' })], posicaoDoLaudo: 'frente', idadeAnos: 30 });
    expect(r.escritas.some((e) => e.tam === 8.3 && e.texto === 'Resultado')).toBe(true);
    expect(r.escritas.some((e) => e.texto === 'Músculos que podem estar envolvidos')).toBe(false);
    expect(r.texto).not.toContain(TITULO_DETALHES);
    expect(r.texto).not.toContain('Nenhuma região acima do erro do método tem hipótese de grupo muscular a levantar.');
    expect(r.texto).not.toContain('Possíveis grupos musculares e incômodos (hipóteses)');
  });

  // Braços e cotovelos não têm texto de laudo; os tornozelos têm laudo, mas ele não traz hipótese de músculos.
  const SEM_LAUDO = [
    m('ombros', 6.4, { texto: 'Linha dos ombros: 6,4° com a horizontal, lado direito mais alto.' }),
    m('braco-d', 9.3, { sentido: 'afastado do tronco', texto: 'Braço direito: 9,3° com a vertical (reta ombro–cotovelo), cotovelo afastado do tronco.' }),
    m('cotovelos', 3.7, { texto: 'Linha dos cotovelos: 3,7° com a horizontal, lado esquerdo mais alto.' }),
    m('linha-tornozelos', 3.4, { texto: 'Linha dos tornozelos: 3,4° com a horizontal, lado direito mais alto.' }),
  ];

  it('frente: braços e cotovelos (sem texto de laudo) vão em texto normal e com "-" nos músculos; o título em negrito é só de quem tem laudo', async () => {
    const r = await gerarUma({ medidas: SEM_LAUDO, posicaoDoLaudo: 'frente', idadeAnos: 30 });
    const estiloDo = (titulo: string) => r.escritas.find((e) => e.tam === 8.2 && e.texto === titulo)?.estilo;
    expect(r.resultados).toEqual(['Ombro direito mais alto', 'Cotovelo afastado do tronco', 'Cotovelo esquerdo mais alto', 'Tornozelo direito mais alto']);
    expect(estiloDo('Ombro direito mais alto'), 'tem laudo: destaque').toBe('bold');
    expect(estiloDo('Tornozelo direito mais alto'), 'tem laudo, mesmo sem hipótese: destaque').toBe('bold');
    expect(estiloDo('Cotovelo afastado do tronco'), 'sem laudo: sem destaque').toBe('normal');
    expect(estiloDo('Cotovelo esquerdo mais alto'), 'sem laudo: sem destaque').toBe('normal');
    const tracosDosMusculos = r.escritas.filter((e) => e.tam === 8.4 && e.texto === '-' && e.x >= r.colunaMusculos);
    expect(tracosDosMusculos, 'um "-" para o braço e outro para os cotovelos').toHaveLength(2);
    expect(r.escritas.filter((e) => e.texto === 'Sem hipótese definida'), 'só os tornozelos: têm laudo e ele não traz hipótese').toHaveLength(1);
    expect(r.niveis, 'sem laudo não se inventa Leve nem Acentuado').toEqual(['Acentuado', 'Leve']);
  });

  it('frente: o valor, o lado e a estimativa dos braços e cotovelos continuam na tabela', async () => {
    const r = await gerarUma({ medidas: SEM_LAUDO, posicaoDoLaudo: 'frente', idadeAnos: 30 });
    expect(r.valores).toEqual(['6,4°', '9,3° *', '3,7° *', '3,4°']);
    expect(r.apoios).toContain('esquerdo mais baixo');
  });

  it('a medida alinhada (dentro do erro) continua cinza e sem "-" nos músculos, tenha laudo ou não', async () => {
    const r = await gerarUma({ medidas: [SEM_LAUDO[0], m('cotovelos', 2, { texto: 'Linha dos cotovelos: 2,0° com a horizontal, lado esquerdo mais alto.' })], posicaoDoLaudo: 'frente', idadeAnos: 30 });
    const alinhado = r.escritas.find((e) => e.tam === 8.2 && e.texto === 'Alinhado')!;
    expect(alinhado.estilo).toBe('normal');
    const naMesmaLinha = r.escritas.filter((e) => e.pagina === alinhado.pagina && e.x >= r.colunaMusculos && Math.abs(e.y - alinhado.y) < 3);
    expect(naMesmaLinha.map((e) => e.texto)).toEqual([]);
  });

  it('análise livre (sem a posição da foto): nenhuma medida é "sem laudo", então não há "-" nos músculos nem texto fora do normal', async () => {
    const r = await gerarUma({ vistaNome: 'livre', tituloDaAnalise: 'Análise livre', medidas: [m('cobb', 21.4, { texto: 'Ângulo entre as duas retas (tipo Cobb): 21,4°.' })] });
    expect(r.escritas.filter((e) => e.tam === 8.4 && e.texto === '-')).toEqual([]);
  });

  it('página dos detalhes: sem as notas "Dentro do erro do método…" e "Sem hipótese de grupo muscular…", que a tabela já diz', async () => {
    const medidas = [...NIVEIS, m('joelho-e', 191, { sentido: 'varo', texto: 'Ângulo do joelho esquerdo: 191,0° em varo.' })];
    const r = await gerarUma({ medidas, posicaoDoLaudo: 'frente', idadeAnos: 30 });
    expect(r.texto).toContain(TITULO_DETALHES);
    expect(r.texto, 'a tabela já diz que os quadris estão alinhados').not.toContain('Dentro do erro do método (3°), sem hipótese');
    expect(r.texto, 'a tabela já diz o motivo do joelho em varo').not.toContain('Sem hipótese de grupo muscular com apoio em estudo');
    expect(r.musculos).toContain('Sem hipótese com apoio em estudo (joelho em varo).');
    expect(r.escritas.filter((e) => e.texto === 'Alinhado' && e.tam === 8.2)).toHaveLength(1);
  });

  it('região só com incômodos: a tabela os mostra no lugar dos músculos e a página dos detalhes não os repete', async () => {
    const r = await gerarUma({ medidas: [m('linha-joelhos', 6, { texto: 'Linha dos joelhos: 6,0° com a horizontal, lado direito mais alto.' })], posicaoDoLaudo: 'frente', idadeAnos: 30 });
    expect(r.rotulos).toEqual(['Incômodo']);
    expect(r.texto).toContain(TITULO_DETALHES);
    expect(r.texto).not.toContain('Possíveis incômodos');
    expect(r.texto).toContain('O que a pesquisa mostra');
    expect(r.texto).toContain('Fontes');
  });

  it('região com tensos e fracos: o incômodo, que a tabela não mostra, continua na página dos detalhes', async () => {
    const r = await gerarUma({ medidas: [NIVEIS[1]], posicaoDoLaudo: 'frente', idadeAnos: 30 });
    expect(r.rotulos).toEqual(['Tensos', 'Fracos']);
    expect(r.texto).toContain('Possíveis incômodos');
    expect(r.texto).toContain('Tensão no pescoço e na parte de cima das costas do lado direito');
  });
});
