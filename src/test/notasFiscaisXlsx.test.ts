import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { montarPlanilha } from '@/lib/notasFiscais/planilha';
import { TIPO_DO_XLSX, gerarPlanilhaXlsx, letraDaColuna, numeroDaData, xmlSeguro } from '@/lib/notasFiscais/xlsx';
import { cobranca, dadosDeDezembro, dezembro } from './helpers/notasFiscaisFixture';

const opcoes = { incluirCpf: false, somenteFaltando: false, geradaEm: '2026-12-27' };

// O Blob do jsdom não tem .arrayBuffer(): lê pelo FileReader, como o navegador faria ao abrir o arquivo.
function lerBlob(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((ok, falha) => {
    const leitor = new FileReader();
    leitor.onload = () => ok(leitor.result as ArrayBuffer);
    leitor.onerror = () => falha(leitor.error);
    leitor.readAsArrayBuffer(blob);
  });
}

async function abrir(itens = dezembro(), extra: Partial<typeof opcoes> = {}) {
  const modelo = montarPlanilha(dadosDeDezembro(itens), { ...opcoes, ...extra });
  const blob = await gerarPlanilhaXlsx(modelo);
  const zip = await JSZip.loadAsync(await lerBlob(blob));
  const texto = async (nome: string) => {
    const arquivo = zip.file(nome);
    if (!arquivo) throw new Error(`faltou ${nome} no arquivo`);
    return arquivo.async('string');
  };
  return { blob, zip, modelo, texto };
}

const analisar = (xml: string) => new DOMParser().parseFromString(xml, 'application/xml');

/** Lê as células de uma aba: referência → { estilo, tipo, valor }. */
function celulas(xml: string) {
  const doc = analisar(xml);
  const mapa = new Map<string, { s: number; t: string | null; v: string }>();
  doc.querySelectorAll('c').forEach((c) => {
    const texto = c.getAttribute('t') === 'inlineStr' ? (c.querySelector('is > t')?.textContent ?? '') : (c.querySelector('v')?.textContent ?? '');
    mapa.set(c.getAttribute('r') as string, { s: Number(c.getAttribute('s')), t: c.getAttribute('t'), v: texto });
  });
  return mapa;
}

describe('colunas e datas do Excel', () => {
  it('conta as colunas em letras', () => {
    expect([1, 2, 11, 12, 26, 27, 28, 52, 53, 702, 703].map(letraDaColuna)).toEqual(['A', 'B', 'K', 'L', 'Z', 'AA', 'AB', 'AZ', 'BA', 'ZZ', 'AAA']);
  });

  it('guarda a data como o Excel guarda: dias desde 30/12/1899', () => {
    expect(numeroDaData('1900-03-01')).toBe(61);
    expect(numeroDaData('2000-01-01')).toBe(36526);
    expect(numeroDaData('2026-12-27')).toBe(46383);
    expect(numeroDaData('2026-12-28')! - numeroDaData('2026-12-27')!).toBe(1);
  });

  it('data que não existe fica em branco em vez de virar outra data', () => {
    for (const ruim of ['', '2026-02-30', '2026-13-01', '27/12/2026', '2026-12-27T00:00:00', 'ontem']) expect(numeroDaData(ruim)).toBeNull();
  });
});

describe('texto seguro para o arquivo', () => {
  it('protege os sinais do XML', () => {
    expect(xmlSeguro('Ana & <Bia> "Lima"')).toBe('Ana &amp; &lt;Bia&gt; &quot;Lima&quot;');
  });

  it('tira só os caracteres que o arquivo não aceita e guarda acento, emoji, tabulação e quebra de linha', () => {
    expect(xmlSeguro('a\u0000b\u0008c\u000bd\u000ce\uFFFEf\uFFFFg')).toBe('abcdefg');
    expect(xmlSeguro('Ação – São João 😀\tok\nok')).toBe('Ação – São João 😀\tok\nok');
    expect(xmlSeguro('metade\uD83Dsolta')).toBe('metadesolta');
  });
});

describe('arquivo .xlsx da planilha', () => {
  it('devolve um arquivo do tipo certo, que se abre como zip, com as partes do formato', async () => {
    const { blob, zip } = await abrir();
    expect(blob.type).toBe(TIPO_DO_XLSX);
    expect(blob.size).toBeGreaterThan(1000);
    expect(Object.keys(zip.files).filter((n) => !zip.files[n].dir).sort()).toEqual([
      '[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml',
      'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml',
    ]);
  });

  it('as partes são XML bem formado, sem sobra de texto "undefined" ou "NaN"', async () => {
    const { zip, texto } = await abrir();
    for (const nome of Object.keys(zip.files).filter((n) => !zip.files[n].dir)) {
      const xml = await texto(nome);
      expect(analisar(xml).querySelector('parsererror'), nome).toBeNull();
      expect(xml, nome).not.toMatch(/undefined|NaN|\[object/);
    }
  });

  it('a pasta de trabalho tem as duas abas e o filtro cobre o cabeçalho e as 8 cobranças', async () => {
    const { texto } = await abrir();
    const doc = analisar(await texto('xl/workbook.xml'));
    expect([...doc.querySelectorAll('sheet')].map((s) => s.getAttribute('name'))).toEqual(['Cobranças', 'Resumo']);
    expect(doc.querySelector('definedName')?.textContent).toBe("'Cobranças'!$A$4:$K$12");
    const folha = analisar(await texto('xl/worksheets/sheet1.xml'));
    expect(folha.querySelector('autoFilter')?.getAttribute('ref')).toBe('A4:K12');
    expect(folha.querySelector('dimension')?.getAttribute('ref')).toBe('A1:K13');
  });

  it('título, subtítulo, cabeçalho na linha 4, uma linha por cobrança e o total no fim', async () => {
    const { texto, modelo } = await abrir();
    const c = celulas(await texto('xl/worksheets/sheet1.xml'));
    expect(c.get('A1')?.v).toBe('Clínica Exemplo · Controle de notas fiscais');
    expect(c.get('A2')?.v).toBe('Dezembro de 2026 · cobranças pagas · gerada em 27/12/2026');
    expect(['A4', 'B4', 'C4', 'D4', 'E4', 'F4', 'G4', 'H4', 'I4', 'J4', 'K4'].map((r) => c.get(r)?.v)).toEqual(modelo.colunas.map((k) => k.titulo));
    expect(c.get('A5')?.v).toBe(String(numeroDaData('2026-12-02')));
    expect(c.get('C5')?.v).toBe('Heitor Matos');
    expect(c.get('E5')?.v).toBe('1200');
    expect(c.get('H5')?.v).toBe('Nota emitida');
    expect(c.get('I5')?.v).toBe('1037');
    expect(c.get('J5')?.v).toBe(String(numeroDaData('2026-12-03')));
    expect(c.get('C12')?.v).toBe('Ana Souza');
    expect(c.get('H12')?.v).toBe('Falta nota');
    expect(c.get('A13')?.v).toBe('Total');
    expect(c.get('E13')?.v).toBe('4850');
    expect(c.has('A14')).toBe(false);
  });

  it('datas e valores são números com formato (dd/mm/aaaa e 2 casas), e o número da nota é texto', async () => {
    const { texto } = await abrir();
    const c = celulas(await texto('xl/worksheets/sheet1.xml'));
    const estilos = analisar(await texto('xl/styles.xml'));
    const formatoDe = (ref: string) => Number(estilos.querySelectorAll('cellXfs > xf')[c.get(ref)!.s].getAttribute('numFmtId'));
    expect(c.get('A5')?.t).toBeNull();
    expect(estilos.querySelector('numFmt')?.getAttribute('formatCode')).toBe('dd/mm/yyyy');
    expect(formatoDe('A5')).toBe(Number(estilos.querySelector('numFmt')?.getAttribute('numFmtId')));
    // Formato próprio de data só vale a partir do número 164; abaixo disso o Excel usa os que já vêm de fábrica.
    expect(Number(estilos.querySelector('numFmt')?.getAttribute('numFmtId'))).toBeGreaterThanOrEqual(164);
    expect(formatoDe('J5')).toBe(formatoDe('A5'));
    expect(formatoDe('E5')).toBe(4);
    expect(formatoDe('E13')).toBe(4);
    expect(c.get('I5')?.t).toBe('inlineStr');
    expect(formatoDe('I5')).toBe(49);
    expect(c.get('B5')?.t).toBeNull();
  });

  it('a situação ganha cor e o total tem fundo próprio', async () => {
    const { texto } = await abrir();
    const c = celulas(await texto('xl/worksheets/sheet1.xml'));
    const estilos = analisar(await texto('xl/styles.xml'));
    const preenchimento = (ref: string) => {
      const xf = estilos.querySelectorAll('cellXfs > xf')[c.get(ref)!.s];
      return estilos.querySelectorAll('fills > fill')[Number(xf.getAttribute('fillId'))].querySelector('fgColor')?.getAttribute('rgb') ?? null;
    };
    expect(preenchimento('H5')).toBe('FFE1F4EA');
    expect(preenchimento('H12')).toBe('FFFFF1D6');
    expect(preenchimento('H7')).toBe('FFECEEF2');
    expect(preenchimento('A13')).toBe('FFF6F7FA');
    expect(preenchimento('C5')).toBeNull();
    expect(preenchimento('A4')).toBe('FFEEF1F6');
  });

  it('o estilo de cada célula existe, e as contagens do styles.xml batem', async () => {
    const { zip, texto } = await abrir();
    const estilos = analisar(await texto('xl/styles.xml'));
    const xfs = estilos.querySelectorAll('cellXfs > xf');
    const contagem = (pai: string, filho: string) => {
      const no = estilos.querySelector(pai)!;
      expect(Number(no.getAttribute('count')), pai).toBe(no.querySelectorAll(`:scope > ${filho}`).length);
      return no.querySelectorAll(`:scope > ${filho}`).length;
    };
    const fontes = contagem('fonts', 'font');
    const fundos = contagem('fills', 'fill');
    const bordas = contagem('borders', 'border');
    expect(contagem('cellXfs', 'xf')).toBe(xfs.length);
    xfs.forEach((xf) => {
      expect(Number(xf.getAttribute('fontId'))).toBeLessThan(fontes);
      expect(Number(xf.getAttribute('fillId'))).toBeLessThan(fundos);
      expect(Number(xf.getAttribute('borderId'))).toBeLessThan(bordas);
    });
    for (const aba of ['xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml']) {
      celulas(await texto(aba)).forEach((celula, ref) => expect(celula.s, `${aba} ${ref}`).toBeLessThan(xfs.length));
    }
    expect(estilos.querySelectorAll('fills > fill')[0].querySelector('patternFill')?.getAttribute('patternType')).toBe('none');
    expect(estilos.querySelectorAll('fills > fill')[1].querySelector('patternFill')?.getAttribute('patternType')).toBe('gray125');
    expect(zip.file('xl/sharedStrings.xml')).toBeNull();
  });

  it('a primeira aba congela o cabeçalho, esconde as grades e cabe na largura da folha', async () => {
    const { texto } = await abrir();
    const folha = analisar(await texto('xl/worksheets/sheet1.xml'));
    const painel = folha.querySelector('pane');
    expect(painel?.getAttribute('state')).toBe('frozen');
    expect(painel?.getAttribute('ySplit')).toBe('4');
    expect(painel?.getAttribute('topLeftCell')).toBe('A5');
    expect(folha.querySelector('sheetView')?.getAttribute('showGridLines')).toBe('0');
    expect(folha.querySelector('pageSetup')?.getAttribute('orientation')).toBe('landscape');
    expect(folha.querySelector('pageSetup')?.getAttribute('fitToWidth')).toBe('1');
    expect(folha.querySelector('pageSetUpPr')?.getAttribute('fitToPage')).toBe('1');
    expect([...folha.querySelectorAll('col')].map((c) => Number(c.getAttribute('width')))).toEqual([17, 10, 18, 22, 13, 18, 16, 17, 11, 14, 28]);
    expect(folha.querySelector('row[r="4"]')?.getAttribute('ht')).toBe('32');
  });

  it('os blocos da aba seguem a ordem que o Excel exige', async () => {
    const { texto } = await abrir();
    const folha = analisar(await texto('xl/worksheets/sheet1.xml'));
    expect([...folha.documentElement.children].map((n) => n.tagName)).toEqual([
      'sheetPr', 'dimension', 'sheetViews', 'sheetFormatPr', 'cols', 'sheetData', 'autoFilter', 'pageMargins', 'pageSetup',
    ]);
    const resumo = analisar(await texto('xl/worksheets/sheet2.xml'));
    expect([...resumo.documentElement.children].map((n) => n.tagName)).toEqual(['dimension', 'sheetViews', 'sheetFormatPr', 'cols', 'sheetData', 'pageMargins']);
  });

  it('com o CPF ligado, a coluna entra depois do cliente, como texto, e o filtro vai até a coluna L', async () => {
    const itens = dezembro().map((c, i) => ({ ...c, cpf: i === 0 ? '52998224725' : null }));
    const { texto } = await abrir(itens, { incluirCpf: true });
    const folha = analisar(await texto('xl/worksheets/sheet1.xml'));
    const c = celulas(await texto('xl/worksheets/sheet1.xml'));
    expect(c.get('D4')?.v).toBe('CPF');
    expect(c.get('D5')?.v).toBe('529.982.247-25');
    expect(c.get('D5')?.t).toBe('inlineStr');
    const estilos = analisar(await texto('xl/styles.xml'));
    expect(Number(estilos.querySelectorAll('cellXfs > xf')[c.get('D5')!.s].getAttribute('numFmtId'))).toBe(49);
    expect(c.get('D6')?.t).toBeNull();
    expect(c.get('D6')?.v).toBe('');
    expect(c.get('E4')?.v).toBe('Serviço');
    expect(c.get('F13')?.v).toBe('4850');
    expect(folha.querySelector('autoFilter')?.getAttribute('ref')).toBe('A4:L12');
    expect(folha.querySelectorAll('col')).toHaveLength(12);
  });

  it('com o CPF desligado, nenhum CPF vai para o arquivo, mesmo que o servidor tenha mandado', async () => {
    const itens = dezembro().map((c) => ({ ...c, cpf: '52998224725' }));
    const { zip, texto } = await abrir(itens, { incluirCpf: false });
    for (const nome of Object.keys(zip.files).filter((n) => !zip.files[n].dir)) {
      const xml = await texto(nome);
      expect(xml, nome).not.toContain('52998224725');
      expect(xml, nome).not.toContain('529.982.247-25');
      expect(xml, nome).not.toContain('CPF');
    }
  });

  it('texto que parece fórmula continua sendo só texto, e os sinais do XML não quebram o arquivo', async () => {
    const itens = [
      cobranca({ cliente: '=SOMA(A1:A9)', servico: '@cmd|"/c calc"', profissional: 'Ana & <Bia>', observacao: '+1+1', situacao: 'emitida', numero_nota: '=1+1', data_emissao: '2026-12-10' }),
      cobranca({ cliente: 'Maria "Lu" Souza', servico: 'Sessão\ncom quebra', situacao: 'falta' }),
    ];
    const { texto } = await abrir(itens);
    const bruto = await texto('xl/worksheets/sheet1.xml');
    expect(analisar(bruto).querySelector('parsererror')).toBeNull();
    expect(bruto).not.toMatch(/<f[ >]/);
    const c = celulas(bruto);
    expect(c.get('C5')).toMatchObject({ t: 'inlineStr', v: '=SOMA(A1:A9)' });
    expect(c.get('D5')).toMatchObject({ t: 'inlineStr', v: '@cmd|"/c calc"' });
    expect(c.get('G5')?.v).toBe('Ana & <Bia>');
    expect(c.get('I5')).toMatchObject({ t: 'inlineStr', v: '=1+1' });
    expect(c.get('K5')?.v).toBe('+1+1');
    expect(c.get('C6')?.v).toBe('Maria "Lu" Souza');
    expect(c.get('D6')?.v).toBe('Sessão\ncom quebra');
  });

  it('sem nenhuma cobrança o arquivo ainda abre: só o cabeçalho e o total, sem filtro', async () => {
    const { texto } = await abrir([]);
    const folha = analisar(await texto('xl/worksheets/sheet1.xml'));
    const pasta = analisar(await texto('xl/workbook.xml'));
    expect(folha.querySelector('autoFilter')).toBeNull();
    expect(pasta.querySelector('definedName')).toBeNull();
    const c = celulas(await texto('xl/worksheets/sheet1.xml'));
    expect(c.get('A5')?.v).toBe('Total');
    expect(c.get('E5')?.v).toBe('0');
    expect(folha.querySelector('dimension')?.getAttribute('ref')).toBe('A1:K5');
  });

  it('a aba Resumo traz as três tabelas, cada uma com o seu total', async () => {
    const { texto } = await abrir();
    const c = celulas(await texto('xl/worksheets/sheet2.xml'));
    expect(c.get('A1')?.v).toBe('Resumo de dezembro de 2026');
    expect(c.get('A3')?.v).toBe('Situação das notas');
    expect([c.get('A4')?.v, c.get('B4')?.v, c.get('C4')?.v]).toEqual(['Situação', 'Cobranças', 'Valor (R$)']);
    expect([c.get('A5')?.v, c.get('B5')?.v, c.get('C5')?.v]).toEqual(['Nota emitida', '4', '3200']);
    expect([c.get('A6')?.v, c.get('B6')?.v, c.get('C6')?.v]).toEqual(['Falta nota', '3', '1500']);
    expect([c.get('A7')?.v, c.get('B7')?.v, c.get('C7')?.v]).toEqual(['Não precisa', '1', '150']);
    expect([c.get('A8')?.v, c.get('B8')?.v, c.get('C8')?.v]).toEqual(['Total', '8', '4850']);
    expect(c.get('A10')?.v).toBe('Por forma de pagamento');
    expect([c.get('A11')?.v, c.get('A12')?.v, c.get('A13')?.v, c.get('A14')?.v]).toEqual(['Forma', 'Pix', 'Cartão', 'Dinheiro']);
    expect([c.get('A15')?.v, c.get('B15')?.v, c.get('C15')?.v]).toEqual(['Total', '8', '4850']);
    expect(c.get('A17')?.v).toBe('Por profissional');
    expect([c.get('A19')?.v, c.get('B19')?.v, c.get('C19')?.v]).toEqual(['Helena Prado', '5', '2850']);
    expect([c.get('A20')?.v, c.get('B20')?.v, c.get('C20')?.v]).toEqual(['Marcos Vidal', '3', '2000']);
    expect([c.get('A21')?.v, c.get('B21')?.v, c.get('C21')?.v]).toEqual(['Total', '8', '4850']);
  });

  it('o total e o resumo batem com a soma das linhas da primeira aba', async () => {
    const { texto } = await abrir();
    const a = celulas(await texto('xl/worksheets/sheet1.xml'));
    const b = celulas(await texto('xl/worksheets/sheet2.xml'));
    const soma = ['E5', 'E6', 'E7', 'E8', 'E9', 'E10', 'E11', 'E12'].reduce((s, r) => s + Number(a.get(r)!.v), 0);
    expect(soma).toBe(Number(a.get('E13')!.v));
    expect(soma).toBe(Number(b.get('C8')!.v));
  });
});
