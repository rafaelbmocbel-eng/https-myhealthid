import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/utils/pdfLogoHelper', () => ({ addLogoToDoc: vi.fn(async () => {}) }));

interface Escrita { pagina: number; txt: string; x: number; y: number; align?: string }
interface Imagem { pagina: number; formato: string; x: number; y: number; w: number; h: number }
const escritas: Escrita[] = [];
const imagens: Imagem[] = [];
const retangulos: { pagina: number; x: number; y: number; w: number; h: number }[] = [];
const paginasDoUltimo = { n: 0 };
interface DocPdf {
  text: (txt: string | string[], x: number, y: number, op?: { align?: string }) => unknown;
  addImage: (...args: unknown[]) => unknown;
  getCurrentPageInfo: () => { pageNumber: number };
  getNumberOfPages: () => number;
  roundedRect: (...args: number[]) => unknown;
  output: (tipo: string) => unknown;
}

// Embrulha o jsPDF para anotar cada texto (página e posição) e cada imagem: o conteúdo do PDF não é texto legível no teste.
vi.mock('jspdf', async (importarOriginal) => {
  const original = await importarOriginal<{ default: new (...args: unknown[]) => DocPdf }>();
  const Real = original.default;
  function Embrulhado(this: unknown, ...args: unknown[]) {
    const doc = new Real(...args);
    const text = doc.text.bind(doc);
    doc.text = (txt, x, y, op) => {
      for (const l of Array.isArray(txt) ? txt : [txt]) escritas.push({ pagina: doc.getCurrentPageInfo().pageNumber, txt: String(l), x, y, align: op?.align });
      return text(txt, x, y, op);
    };
    // O jsdom não tem canvas de verdade: a imagem do gráfico é só anotada, não embutida.
    doc.addImage = (...a: unknown[]) => { imagens.push({ pagina: doc.getCurrentPageInfo().pageNumber, formato: String(a[1]), x: Number(a[2]), y: Number(a[3]), w: Number(a[4]), h: Number(a[5]) }); return doc; };
    const roundedRect = doc.roundedRect.bind(doc);
    doc.roundedRect = (...a: number[]) => { retangulos.push({ pagina: doc.getCurrentPageInfo().pageNumber, x: a[0], y: a[1], w: a[2], h: a[3] }); return roundedRect(...a); };
    const output = doc.output.bind(doc);
    doc.output = (tipo: string) => { paginasDoUltimo.n = doc.getNumberOfPages(); return output(tipo); };
    return doc;
  }
  Object.assign(Embrulhado, Real);
  Embrulhado.prototype = Real.prototype;
  return { ...original, default: Embrulhado };
});

import { CRITERIOS_PADRAO, G, SLOTS, metricasDePico, type Avaliacao, type Slot } from '../lib/dinamometria/analise';
import { compararRegiao, type ComparacaoRegiao } from '../lib/dinamometria/comparacao';
import { gerarRelatorioComparativo, type DadosComparativo } from '../lib/dinamometria/relatorioComparativo';

type Picos = Partial<Record<Slot, number>>;
function av(picos: Picos, regiao = 'joelho'): Avaliacao {
  const slots: Avaliacao['slots'] = {};
  for (const k of SLOTS) {
    const p = picos[k];
    if (p != null) slots[k] = { arquivo: 'teste', metricas: { ...(metricasDePico([1]) as NonNullable<ReturnType<typeof metricasDePico>>), pico: p * G } };
  }
  return { versao: 1, regiao, braco: null, sujeito: { idade: 30, sexo: 'M', peso: 80, dominante: 'D', acometido: 'N' }, slots };
}
const exame = (id: string, data: string, picos: Picos, regiao = 'joelho') => ({ id, data, av: av(picos, regiao) });

const TRES = [
  exame('e1', '2026-03-10', { agD: 30, agE: 24, anD: 20, anE: 18 }),
  exame('e2', '2026-06-10', { agD: 33, agE: 30, anD: 20, anE: 14 }),
  exame('e3', '2026-11-15', { agD: 36, agE: 35, anD: 21, anE: 15 }),
];
const joelho = (exames = TRES) => compararRegiao('joelho', exames, CRITERIOS_PADRAO) as ComparacaoRegiao;
const dados = (comparacoes: ComparacaoRegiao[]): DadosComparativo => ({ paciente: 'João da Silva', profissional: 'Rafael · CREFITO 1', c: CRITERIOS_PADRAO, sujeito: TRES[0].av.sujeito, comparacoes });
const gerar = async (d: DadosComparativo) => (await gerarRelatorioComparativo(d, true)) as { blob: Blob; nome: string };
const textos = () => escritas.map((e) => e.txt);
const tem = (re: RegExp) => textos().some((t) => re.test(t));
// O PDF quebra as frases longas em linhas; juntas, voltam a ser a frase. O ponto do meio vira hífen no PDF (fonte padrão).
const corpo = () => textos().join(' ');

// Textos que o gráfico escreveria no canvas (rótulos dos eixos): o jsdom não desenha, então anotamos o que seria escrito.
const textosDoCanvas: string[] = [];
function canvasFalso() {
  const ctx = new Proxy({}, { get: (_, nome) => (nome === 'fillText' ? (txt: string) => { textosDoCanvas.push(String(txt)); } : () => ({ width: 10 })), set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AAAA');
}

beforeEach(() => { escritas.length = 0; imagens.length = 0; retangulos.length = 0; textosDoCanvas.length = 0; vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); });
afterEach(() => { vi.restoreAllMocks(); });

describe('dinamometria: PDF "Comparação da sua força"', () => {
  it('gera o arquivo com o nome do cliente em maiúsculo e sem acento, e a data da última avaliação no nome', async () => {
    const r = await gerar(dados([joelho()]));
    expect(r.blob.size).toBeGreaterThan(1000);
    expect(r.nome).toBe('Comparacao_de_forca_JOAO_DA_SILVA_2026-11-15.pdf');
    expect(tem(/^Comparação da sua força$/)).toBe(true);
    expect(tem(/^JOAO DA SILVA - de 10\/03\/2026 a 15\/11\/2026$/)).toBe(true);
    expect(tem(/Avaliador: Rafael/)).toBe(true);
  });

  it('traz um quadro por joelho, com cada músculo, o valor de agora e a mudança desde o início', async () => {
    await gerar(dados([joelho()]));
    expect(tem(/^Joelho direito$/)).toBe(true);
    expect(tem(/^Joelho esquerdo$/)).toBe(true);
    // Cada músculo aparece nos dois quadros: o do joelho direito (coluna da esquerda) e o do esquerdo (coluna da direita).
    for (const nome of ['Quadríceps', 'Posteriores']) {
      expect(escritas.filter((e) => e.txt === nome).map((e) => e.x).sort((a, b) => a - b).slice(0, 2)).toEqual([20, 112]);
    }
    const dir = escritas.find((e) => e.txt === 'Joelho direito')!, esq = escritas.find((e) => e.txt === 'Joelho esquerdo')!;
    expect(dir.y).toBe(esq.y);
    expect(dir.x).toBeLessThan(esq.x);
    // Quadríceps D foi de 30 para 36 (+20%); quadríceps E de 24 para 35 (+46%); posteriores E de 18 para 15 (−17%).
    expect(tem(/^Melhorou \+20%$/)).toBe(true);
    expect(tem(/^Melhorou \+46%$/)).toBe(true);
    expect(tem(/^Diminuiu -17%$/)).toBe(true);
    expect(tem(/^Praticamente igual \+5%$/)).toBe(true);
    // O número grande de cada quadro é o valor da última avaliação: coluna do joelho direito (x = 20) e do esquerdo (x = 112).
    const grande = (txt: string, x: number) => escritas.some((e) => e.txt === txt && e.x === x);
    expect(grande('36,0', 20)).toBe(true); // quadríceps D
    expect(grande('35,0', 112)).toBe(true); // quadríceps E
    expect(grande('21,0', 20)).toBe(true); // posteriores D
    expect(grande('15,0', 112)).toBe(true); // posteriores E
  });

  it('lista as datas de todas as avaliações comparadas, em ordem, antes dos quadros', async () => {
    await gerar(dados([joelho()]));
    const lista = textos();
    const i = lista.indexOf('Avaliações comparadas');
    expect(i).toBeGreaterThan(-1);
    expect(lista.slice(i + 1, i + 4)).toEqual(['10/03/2026', '10/06/2026', '15/11/2026']);
    expect(i).toBeLessThan(lista.indexOf('Joelho direito'));
  });

  it('com muitas avaliações as datas quebram de linha e nenhuma passa da margem', async () => {
    const muitas = Array.from({ length: 14 }, (_, i) => exame(`m${i}`, `2026-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 27) + 1).padStart(2, '0')}`, { agD: 30 + i, agE: 28 + i }));
    await gerar(dados([joelho(muitas)]));
    const i = textos().indexOf('Avaliações comparadas');
    const datas = escritas.slice(i + 1, i + 15);
    expect(datas.every((e) => /^\d{2}\/\d{2}\/\d{4}$/.test(e.txt))).toBe(true);
    expect(datas).toHaveLength(14);
    expect(new Set(datas.map((e) => e.y)).size).toBeGreaterThan(1);
    // Cada etiqueta (data + 2,4 mm de folga de cada lado) fica dentro dos 194 mm da margem direita.
    for (const e of datas) expect(e.x).toBeLessThanOrEqual(194 - 2.4 * 2 - 15);
    const ordenadas = [...datas].sort((a, b) => a.y - b.y || a.x - b.x).map((e) => e.txt);
    expect(ordenadas).toEqual(datas.map((e) => e.txt));
  });

  it('o bloco das datas fica inteiro na mesma página, esteja a seção da articulação no começo ou no fim dela', async () => {
    const datas = (n: number, ano: number) => Array.from({ length: n }, (_, i) => `${ano}-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 27) + 1).padStart(2, '0')}`);
    for (const n of [2, 9, 15, 16, 17, 18, 24]) {
      escritas.length = 0;
      const ombro = compararRegiao('ombro', datas(20, 2025).map((d, i) => exame(`o${i}`, d, { agD: 10 + i, agE: 9 + i }, 'ombro')), CRITERIOS_PADRAO) as ComparacaoRegiao;
      await gerar(dados([joelho(datas(n, 2024).map((d, i) => exame(`j${i}`, d, { agD: 30 + i, agE: 28 + i, anD: 20 + i / 2, anE: 19 + i / 2 }))), ombro]));
      const titulos = escritas.filter((e) => e.txt === 'Avaliações comparadas');
      expect(titulos).toHaveLength(2);
      for (const tit of titulos) {
        const i = escritas.indexOf(tit);
        const etiquetas = escritas.slice(i + 1).filter((e) => /^\d{2}\/\d{2}\/\d{4}$/.test(e.txt)).slice(0, tit === titulos[0] ? n : 20);
        expect(etiquetas.every((e) => e.pagina === tit.pagina && e.y <= 284), `n=${n}`).toBe(true);
      }
    }
  });

  it('cada quadro diz a data do valor de agora e a data da primeira avaliação', async () => {
    await gerar(dados([joelho()]));
    expect(escritas.filter((e) => e.txt === 'em 15/11/2026' && e.align === 'right')).toHaveLength(4);
    expect(textos().filter((t) => t === 'Primeira avaliação: 30,0 kgf em 10/03/2026')).toHaveLength(1);
    expect(textos().filter((t) => t === 'Primeira avaliação: 24,0 kgf em 10/03/2026')).toHaveLength(1);
    expect(textos().filter((t) => t === 'Primeira avaliação: 20,0 kgf em 10/03/2026')).toHaveLength(1);
    expect(textos().filter((t) => t === 'Primeira avaliação: 18,0 kgf em 10/03/2026')).toHaveLength(1);
  });

  it('os gráficos marcam as datas das avaliações, com o ano', async () => {
    canvasFalso();
    await gerar(dados([joelho()]));
    const rotulos = textosDoCanvas.filter((t) => /^\d{2}\/\d{2}\/\d{2}$/.test(t));
    // Dois gráficos, três avaliações cada.
    expect(rotulos).toEqual(['10/03/26', '10/06/26', '15/11/26', '10/03/26', '10/06/26', '15/11/26']);
  });

  it('com muitas avaliações o gráfico mostra poucas datas, sempre a última e nunca duas coladas', async () => {
    canvasFalso();
    const muitas = Array.from({ length: 14 }, (_, i) => exame(`m${i}`, `2026-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 27) + 1).padStart(2, '0')}`, { agD: 30 + i, agE: 28 + i }));
    const comp = joelho(muitas);
    await gerar(dados([comp]));
    const rotulos = textosDoCanvas.filter((t) => /^\d{2}\/\d{2}\/\d{2}$/.test(t));
    const ultima = comp.exames[comp.exames.length - 1].data;
    const br = ultima.slice(8, 10) + '/' + ultima.slice(5, 7) + '/' + ultima.slice(2, 4);
    expect(rotulos.length).toBeLessThanOrEqual(6 + 1);
    expect(rotulos[rotulos.length - 1]).toBe(br);
    expect(new Set(rotulos).size).toBe(rotulos.length);
  });

  it('o "melhor resultado" só aparece quando o melhor não é o último', async () => {
    await gerar(dados([joelho()]));
    // Posteriores E: melhor foi o primeiro exame (18,0); os outros músculos terminaram no melhor valor.
    expect(textos().filter((t) => t.startsWith('Melhor resultado:'))).toEqual(['Melhor resultado: 18,0 kgf em 10/03/2026']);
  });

  it('o melhor resultado é o maior do período, mesmo no meio dele', async () => {
    await gerar(dados([joelho([exame('a', '2026-01-01', { agD: 30 }), exame('b', '2026-02-01', { agD: 40 }), exame('c', '2026-03-01', { agD: 36 })])]));
    expect(textos().filter((t) => t.startsWith('Melhor resultado:'))).toEqual(['Melhor resultado: 40,0 kgf em 01/02/2026']);
  });

  it('explica o que mudou em frases, com as datas e a mesma regra de mudança real da tela', async () => {
    await gerar(dados([joelho()]));
    expect(corpo()).toContain('Joelho direito - Quadríceps: de 30,0 kgf em 10/03/2026 para 36,0 kgf em 15/11/2026. A força aumentou 20%.');
    expect(corpo()).toContain('Joelho esquerdo - Posteriores: de 18,0 kgf em 10/03/2026 para 15,0 kgf em 15/11/2026. A força diminuiu 17%.');
    expect(corpo()).toContain('passa de 15%');
  });

  it('a tabela lista toda avaliação, na ordem das datas, com a mudança desde a anterior', async () => {
    await gerar(dados([joelho()]));
    // As linhas da tabela começam na margem esquerda (x = 16); as etiquetas das datas, mais acima, começam um pouco depois.
    const datas = escritas.filter((e) => /^\d{2}\/\d{2}\/\d{4}$/.test(e.txt) && e.x === 16);
    expect(datas.map((e) => e.txt)).toEqual(['10/03/2026', '10/06/2026', '15/11/2026']);
    expect(datas[0].y).toBeLessThan(datas[1].y);
    expect(datas[1].y).toBeLessThan(datas[2].y);
    // Quadríceps D: 30 → 33 (+10%) → 36 (+9%).
    expect(tem(/^\+10%$/)).toBe(true);
    expect(tem(/^\+9%$/)).toBe(true);
    expect(tem(/^Quadríceps D$/)).toBe(true);
    expect(corpo()).toContain('Lados: Quadríceps');
    // Quadríceps: 24/30 = 80% na primeira avaliação, 35/36 = 97% na última.
    expect(tem(/^80%$/)).toBe(true);
    expect(tem(/^97%$/)).toBe(true);
    expect(tem(/^esquerdo mais fraco$/)).toBe(true);
  });

  it('diz quem é o lado mais fraco e como a diferença entre os lados mudou', async () => {
    await gerar(dados([joelho()]));
    expect(tem(/^Diferença entre os lados$/)).toBe(true);
    // Quadríceps: 24/30 = 80% (E mais fraco) → 35/36 = 97% (E mais fraco): os lados ficaram mais parecidos e estão equilibrados.
    expect(corpo()).toContain('Quadríceps: em 10/03/2026 o lado esquerdo tinha 80% da força do outro; em 15/11/2026, o lado esquerdo tinha 97% da força do outro. Os lados ficaram mais parecidos. Hoje os dois lados estão equilibrados.');
  });

  it('desenha um gráfico por grupo muscular, lado a lado e dentro das margens', async () => {
    canvasFalso();
    await gerar(dados([joelho()]));
    expect(imagens).toHaveLength(2);
    expect(imagens.every((i) => i.formato === 'PNG')).toBe(true);
    expect(imagens[0].pagina).toBe(imagens[1].pagina);
    expect(imagens[0].y).toBe(imagens[1].y);
    expect(imagens[0].x).toBeLessThan(imagens[1].x);
    for (const i of imagens) { expect(i.x).toBeGreaterThanOrEqual(16); expect(i.x + i.w).toBeLessThanOrEqual(194.01); }
    expect(tem(/^Quadríceps \(kgf\)$/)).toBe(true);
    expect(tem(/^Posteriores \(kgf\)$/)).toBe(true);
  });

  it('sem canvas (aparelho sem suporte) o PDF sai igual, só sem os gráficos', async () => {
    const r = await gerar(dados([joelho()]));
    expect(imagens).toHaveLength(0);
    expect(r.blob.size).toBeGreaterThan(1000);
  });

  it('só um grupo muscular medido: um gráfico só', async () => {
    canvasFalso();
    const so = [exame('a', '2026-01-01', { agD: 30, agE: 30 }), exame('b', '2026-02-01', { agD: 33, agE: 31 })];
    await gerar(dados([joelho(so)]));
    expect(imagens).toHaveLength(1);
    expect(textos().filter((t) => t === 'Posteriores')).toHaveLength(0);
    expect(corpo()).not.toContain('Lados: Posteriores');
  });

  it('com muitas avaliações a tabela continua na página seguinte, repete o cabeçalho e nada passa do rodapé', async () => {
    const muitas = Array.from({ length: 30 }, (_, i) => exame(`m${i}`, `2025-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 27) + 1).padStart(2, '0')}`, { agD: 30 + i, agE: 28 + i, anD: 20 + i / 2, anE: 19 + i / 2 }));
    const comp = joelho(muitas);
    await gerar(dados([comp]));
    expect(paginasDoUltimo.n).toBeGreaterThan(1);
    const linhasDeData = escritas.filter((e) => /^\d{2}\/\d{2}\/\d{4}$/.test(e.txt) && e.x === 16);
    expect(linhasDeData).toHaveLength(30);
    const paginasComTabela = new Set(linhasDeData.map((e) => e.pagina));
    expect(paginasComTabela.size).toBeGreaterThan(1);
    // Cada página que tem linhas da tabela começa com o cabeçalho ("Data").
    const cabecalhos = escritas.filter((e) => e.txt === 'Data');
    expect(new Set(cabecalhos.map((e) => e.pagina))).toEqual(paginasComTabela);
    // Nenhum texto abaixo da área útil (o rodapé da moldura fica em 292 mm).
    expect(Math.max(...escritas.map((e) => e.y))).toBeLessThanOrEqual(284);
  });

  it('a moldura da marca aparece em todas as páginas', async () => {
    const muitas = Array.from({ length: 30 }, (_, i) => exame(`m${i}`, `2025-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 27) + 1).padStart(2, '0')}`, { agD: 30 + i, agE: 28 + i, anD: 20 + i / 2, anE: 19 + i / 2 }));
    const ombro = compararRegiao('ombro', [exame('a', '2026-05-01', { agD: 10 }, 'ombro'), exame('b', '2026-11-01', { agD: 12 }, 'ombro')], CRITERIOS_PADRAO) as ComparacaoRegiao;
    await gerar(dados([joelho(muitas), ombro]));
    expect(paginasDoUltimo.n).toBeGreaterThan(2);
    for (let p = 1; p <= paginasDoUltimo.n; p++) {
      // O A4 do jsPDF mede 297,0001 mm, não 297: a conferência tem folga de 0,01 mm.
      expect(retangulos.filter((r) => r.pagina === p && r.x === 5 && r.y === 5 && Math.abs(r.w - 200) < 0.01 && Math.abs(r.h - 287) < 0.01)).toHaveLength(1);
    }
  });

  it('duas articulações viram duas seções; a que só tem uma avaliação nem entra', async () => {
    const ombro = compararRegiao('ombro', [exame('a', '2026-01-01', { agD: 10, agE: 10 }, 'ombro'), exame('b', '2026-03-01', { agD: 14, agE: 10 }, 'ombro')], CRITERIOS_PADRAO) as ComparacaoRegiao;
    await gerar(dados([joelho(), ombro]));
    expect(tem(/^Joelho direito$/)).toBe(true);
    expect(tem(/^Ombro \(rotações\) direito$/)).toBe(true);
    expect(textos().filter((t) => t === '3 avaliações')).toHaveLength(1);
    expect(textos().filter((t) => t === '2 avaliações')).toHaveLength(1);
    expect(tem(/^JOAO DA SILVA - de 01\/01\/2026 a 15\/11\/2026$/)).toBe(true);
  });

  it('usa a unidade dos critérios no texto e nos valores', async () => {
    const c = { ...CRITERIOS_PADRAO, unidade: 'N' as const };
    const comp = compararRegiao('joelho', TRES, c) as ComparacaoRegiao;
    await gerar({ ...dados([comp]), c });
    expect(corpo()).toContain('A força é medida em N:');
    expect(tem(/^Quadríceps \(N\)$/)).toBe(true);
    expect(tem(/^Quadríceps \(kgf\)$/)).toBe(false);
    expect(tem(/^Melhor resultado: .* N em 10\/03\/2026$/)).toBe(true);
  });

  it('sem nada para comparar, avisa em vez de gerar um PDF vazio', async () => {
    await expect(gerarRelatorioComparativo(dados([]), true)).rejects.toThrow('Escolha pelo menos duas avaliações da mesma articulação para comparar.');
  });

  it('fecha com a explicação em linguagem simples e o aviso de que não substitui a consulta', async () => {
    await gerar(dados([joelho()]));
    expect(tem(/^O que isso significa para você$/)).toBe(true);
    expect(corpo()).toContain('não substitui a consulta com o profissional');
  });
});
