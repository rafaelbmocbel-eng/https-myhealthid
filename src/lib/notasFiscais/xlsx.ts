import { ehDiaDoCalendario } from './meses';
import type { ColunaDaPlanilha, LinhaDaPlanilha, LinhaDoResumo, ModeloDaPlanilha } from './planilha';
import type { SituacaoDaNota } from './tipos';

export const TIPO_DO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// Planilha escrita à mão (formato OOXML) com o JSZip que o app já tem: uma biblioteca de planilhas só para isto seria
// bem mais código para baixar. Texto vai como "inlineStr" e nada vira fórmula, mesmo que comece com "=".
const NAVY = '203760';
const TEXTO = '151B28';
const MUDO = '5B6475';
const LINHA = 'DBDFE6';
const FUNDO_DO_CABECALHO = 'EEF1F6';
const FUNDO_DO_TOTAL = 'F6F7FA';

const TOM_NA_PLANILHA: Record<SituacaoDaNota, { fundo: string; letra: string }> = {
  emitida: { fundo: 'E1F4EA', letra: '1B6B45' },
  falta: { fundo: 'FFF1D6', letra: '8A4B00' },
  nao_precisa: { fundo: 'ECEEF2', letra: '4A5262' },
};

const FORMATO_DATA = 164;
const FORMATO_VALOR = 4;
const FORMATO_TEXTO = 49;

interface Estilo {
  tamanho: number;
  negrito: boolean;
  cor: string;
  fundo?: string;
  borda?: boolean;
  formato?: number;
  alinhar?: 'left' | 'right';
  quebrar?: boolean;
}

/** Cada combinação de fonte, cor, borda e formato vira um número de estilo; repetida, usa o mesmo número. */
class Estilos {
  private readonly fontes = ['<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>'];
  private readonly fundos = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  private readonly bordas = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
  private readonly estilos = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  private readonly conhecidos = new Map<string, number>();

  private indiceDe(lista: string[], xml: string): number {
    const i = lista.indexOf(xml);
    if (i >= 0) return i;
    lista.push(xml);
    return lista.length - 1;
  }

  idDe(e: Estilo): number {
    const chave = JSON.stringify(e);
    const existente = this.conhecidos.get(chave);
    if (existente !== undefined) return existente;
    const fonte = this.indiceDe(this.fontes,
      `<font>${e.negrito ? '<b/>' : ''}<sz val="${e.tamanho}"/><color rgb="FF${e.cor}"/><name val="Calibri"/><family val="2"/></font>`);
    const fundo = e.fundo
      ? this.indiceDe(this.fundos, `<fill><patternFill patternType="solid"><fgColor rgb="FF${e.fundo}"/><bgColor indexed="64"/></patternFill></fill>`)
      : 0;
    const lado = (nome: string) => `<${nome} style="thin"><color rgb="FF${LINHA}"/></${nome}>`;
    const borda = e.borda
      ? this.indiceDe(this.bordas, `<border>${lado('left')}${lado('right')}${lado('top')}${lado('bottom')}<diagonal/></border>`)
      : 0;
    const alinhamento = e.alinhar
      ? `<alignment horizontal="${e.alinhar}" vertical="center"${e.quebrar ? ' wrapText="1"' : ''} indent="1"/>`
      : '';
    const xf = `<xf numFmtId="${e.formato ?? 0}" fontId="${fonte}" fillId="${fundo}" borderId="${borda}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"${alinhamento ? ` applyAlignment="1">${alinhamento}</xf>` : '/>'}`;
    const id = this.indiceDe(this.estilos, xf);
    this.conhecidos.set(chave, id);
    return id;
  }

  xml(): string {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      + `<numFmts count="1"><numFmt numFmtId="${FORMATO_DATA}" formatCode="dd/mm/yyyy"/></numFmts>`
      + `<fonts count="${this.fontes.length}">${this.fontes.join('')}</fonts>`
      + `<fills count="${this.fundos.length}">${this.fundos.join('')}</fills>`
      + `<borders count="${this.bordas.length}">${this.bordas.join('')}</borders>`
      + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
      + `<cellXfs count="${this.estilos.length}">${this.estilos.join('')}</cellXfs>`
      + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
      + '</styleSheet>';
  }
}

/** Tira o que o XML não aceita (controles) e protege o que ele usa como sinal. */
export function xmlSeguro(texto: string): string {
  let limpo = '';
  for (const ch of texto) {
    const c = ch.codePointAt(0) as number;
    const aceito = c === 9 || c === 10 || c === 13 || (c >= 32 && c < 0xd800) || (c > 0xdfff && c !== 0xfffe && c !== 0xffff);
    if (aceito) limpo += ch;
  }
  return limpo.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** 1 → A, 26 → Z, 27 → AA */
export function letraDaColuna(n: number): string {
  let resto = n;
  let letra = '';
  while (resto > 0) {
    const m = (resto - 1) % 26;
    letra = String.fromCharCode(65 + m) + letra;
    resto = Math.floor((resto - 1) / 26);
  }
  return letra;
}

/** 'AAAA-MM-DD' → número de dias desde 30/12/1899, que é como o Excel guarda uma data. */
export function numeroDaData(dia: string): number | null {
  if (!ehDiaDoCalendario(dia)) return null;
  const [ano, mes, d] = dia.split('-').map(Number);
  return (Date.UTC(ano, mes - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000;
}

type Valor = { tipo: 'texto'; texto: string } | { tipo: 'numero'; numero: number } | { tipo: 'vazio' };

function celula(coluna: number, linha: number, estilo: number, valor: Valor): string {
  const ref = `${letraDaColuna(coluna)}${linha}`;
  if (valor.tipo === 'vazio') return `<c r="${ref}" s="${estilo}"/>`;
  if (valor.tipo === 'numero') return `<c r="${ref}" s="${estilo}"><v>${valor.numero}</v></c>`;
  return `<c r="${ref}" s="${estilo}" t="inlineStr"><is><t xml:space="preserve">${xmlSeguro(valor.texto)}</t></is></c>`;
}

function linhaXml(numero: number, celulas: string[], altura?: number): string {
  return `<row r="${numero}"${altura ? ` ht="${altura}" customHeight="1"` : ''}>${celulas.join('')}</row>`;
}

function valorDaColuna(coluna: ColunaDaPlanilha, linha: LinhaDaPlanilha): Valor {
  const bruto = linha[coluna.chave];
  if (coluna.tipo === 'data') {
    const numero = typeof bruto === 'string' ? numeroDaData(bruto) : null;
    return numero === null ? { tipo: 'vazio' } : { tipo: 'numero', numero };
  }
  if (coluna.tipo === 'inteiro' || coluna.tipo === 'valor') return typeof bruto === 'number' ? { tipo: 'numero', numero: bruto } : { tipo: 'vazio' };
  return typeof bruto === 'string' && bruto !== '' ? { tipo: 'texto', texto: bruto } : { tipo: 'vazio' };
}

const FOLHA = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';

function folhaDasCobrancas(modelo: ModeloDaPlanilha, estilos: Estilos): string {
  const { colunas, linhas } = modelo;
  const ultimaColuna = letraDaColuna(colunas.length);
  const cabecalho = 4;
  const primeira = cabecalho + 1;
  const ultima = cabecalho + linhas.length;
  const total = ultima + 1;

  const titulo = estilos.idDe({ tamanho: 14, negrito: true, cor: TEXTO });
  const subtitulo = estilos.idDe({ tamanho: 10, negrito: false, cor: MUDO });
  const xmlLinhas: string[] = [
    linhaXml(1, [celula(1, 1, titulo, { tipo: 'texto', texto: modelo.titulo })]),
    linhaXml(2, [celula(1, 2, subtitulo, { tipo: 'texto', texto: modelo.subtitulo })]),
  ];

  xmlLinhas.push(linhaXml(cabecalho, colunas.map((c, i) => celula(i + 1, cabecalho, estilos.idDe({
    tamanho: 11, negrito: true, cor: NAVY, fundo: FUNDO_DO_CABECALHO, borda: true, quebrar: true,
    alinhar: c.tipo === 'inteiro' || c.tipo === 'valor' ? 'right' : 'left',
  }), { tipo: 'texto', texto: c.titulo })), 32));

  linhas.forEach((linha, n) => {
    const numero = primeira + n;
    xmlLinhas.push(linhaXml(numero, colunas.map((c, i) => {
      const base: Estilo = { tamanho: 11, negrito: false, cor: TEXTO, borda: true, alinhar: 'left', quebrar: true };
      let estilo: Estilo = base;
      if (c.tipo === 'data') estilo = { ...base, formato: FORMATO_DATA };
      else if (c.tipo === 'inteiro') estilo = { ...base, alinhar: 'right' };
      else if (c.tipo === 'valor') estilo = { ...base, alinhar: 'right', formato: FORMATO_VALOR };
      else if (c.tipo === 'situacao') estilo = { ...base, negrito: true, cor: TOM_NA_PLANILHA[linha.situacaoId].letra, fundo: TOM_NA_PLANILHA[linha.situacaoId].fundo };
      else if (c.chave === 'numeroDaNota' || c.chave === 'cpf') estilo = { ...base, formato: FORMATO_TEXTO };
      return celula(i + 1, numero, estilos.idDe(estilo), valorDaColuna(c, linha));
    })));
  });

  const colunaDoValor = colunas.findIndex((c) => c.tipo === 'valor') + 1;
  xmlLinhas.push(linhaXml(total, colunas.map((_, i) => {
    const ehValor = i + 1 === colunaDoValor;
    const estilo = estilos.idDe({
      tamanho: 11, negrito: true, cor: TEXTO, fundo: FUNDO_DO_TOTAL, borda: true, alinhar: ehValor ? 'right' : 'left',
      ...(ehValor ? { formato: FORMATO_VALOR } : {}),
    });
    if (i === 0) return celula(1, total, estilo, { tipo: 'texto', texto: 'Total' });
    if (ehValor) return celula(i + 1, total, estilo, { tipo: 'numero', numero: modelo.total });
    return celula(i + 1, total, estilo, { tipo: 'vazio' });
  })));

  const larguras = colunas.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.largura}" customWidth="1"/>`).join('');
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + `<worksheet ${FOLHA}>`
    + '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>'
    + `<dimension ref="A1:${ultimaColuna}${total}"/>`
    + `<sheetViews><sheetView showGridLines="0" workbookViewId="0" tabSelected="1"><pane ySplit="${cabecalho}" topLeftCell="A${primeira}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${primeira}" sqref="A${primeira}"/></sheetView></sheetViews>`
    + '<sheetFormatPr defaultRowHeight="15"/>'
    + `<cols>${larguras}</cols>`
    + `<sheetData>${xmlLinhas.join('')}</sheetData>`
    + (linhas.length > 0 ? `<autoFilter ref="A${cabecalho}:${ultimaColuna}${ultima}"/>` : '')
    + '<pageMargins left="0.5" right="0.5" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>'
    + '<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>'
    + '</worksheet>';
}

function folhaDoResumo(modelo: ModeloDaPlanilha, estilos: Estilos): string {
  const { resumo } = modelo;
  const xmlLinhas: string[] = [];
  let linha = 1;
  xmlLinhas.push(linhaXml(linha, [celula(1, linha, estilos.idDe({ tamanho: 14, negrito: true, cor: TEXTO }), { tipo: 'texto', texto: modelo.tituloDoResumo })]));
  linha = 3;

  const tabela = (titulo: string, primeiraColuna: string, itens: LinhaDoResumo[], tingir: boolean) => {
    xmlLinhas.push(linhaXml(linha, [celula(1, linha, estilos.idDe({ tamanho: 12, negrito: true, cor: NAVY }), { tipo: 'texto', texto: titulo })]));
    linha += 1;
    xmlLinhas.push(linhaXml(linha, [primeiraColuna, 'Cobranças', 'Valor (R$)'].map((texto, i) => celula(i + 1, linha, estilos.idDe({
      tamanho: 11, negrito: true, cor: NAVY, fundo: FUNDO_DO_CABECALHO, borda: true, alinhar: i === 0 ? 'left' : 'right',
    }), { tipo: 'texto', texto }))));
    for (const item of itens) {
      linha += 1;
      const tom = tingir && item.situacaoId ? TOM_NA_PLANILHA[item.situacaoId] : null;
      const comum: Estilo = { tamanho: 11, negrito: false, cor: TEXTO, borda: true, alinhar: 'right' };
      xmlLinhas.push(linhaXml(linha, [
        celula(1, linha, estilos.idDe(tom ? { ...comum, alinhar: 'left', negrito: true, cor: tom.letra, fundo: tom.fundo } : { ...comum, alinhar: 'left' }), { tipo: 'texto', texto: item.rotulo }),
        celula(2, linha, estilos.idDe(comum), { tipo: 'numero', numero: item.qtd }),
        celula(3, linha, estilos.idDe({ ...comum, formato: FORMATO_VALOR }), { tipo: 'numero', numero: item.valor }),
      ]));
    }
    linha += 1;
    const base: Estilo = { tamanho: 11, negrito: true, cor: TEXTO, fundo: FUNDO_DO_TOTAL, borda: true, alinhar: 'right' };
    xmlLinhas.push(linhaXml(linha, [
      celula(1, linha, estilos.idDe({ ...base, alinhar: 'left' }), { tipo: 'texto', texto: 'Total' }),
      celula(2, linha, estilos.idDe(base), { tipo: 'numero', numero: resumo.total.qtd }),
      celula(3, linha, estilos.idDe({ ...base, formato: FORMATO_VALOR }), { tipo: 'numero', numero: resumo.total.valor }),
    ]));
    linha += 2;
  };

  tabela('Situação das notas', 'Situação', resumo.situacoes, true);
  tabela('Por forma de pagamento', 'Forma', resumo.formas, false);
  tabela('Por profissional', 'Profissional', resumo.profissionais, false);

  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + `<worksheet ${FOLHA}>`
    + `<dimension ref="A1:C${linha - 2}"/>`
    + '<sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews>'
    + '<sheetFormatPr defaultRowHeight="15"/>'
    + '<cols><col min="1" max="1" width="34" customWidth="1"/><col min="2" max="2" width="13" customWidth="1"/><col min="3" max="3" width="15" customWidth="1"/></cols>'
    + `<sheetData>${xmlLinhas.join('')}</sheetData>`
    + '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>'
    + '</worksheet>';
}

function pastaDeTrabalho(modelo: ModeloDaPlanilha): string {
  const ultimaColuna = letraDaColuna(modelo.colunas.length);
  const ultima = 4 + modelo.linhas.length;
  const filtro = modelo.linhas.length > 0
    ? `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'Cobranças'!$A$4:$${ultimaColuna}$${ultima}</definedName></definedNames>`
    : '';
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    + '<bookViews><workbookView activeTab="0"/></bookViews>'
    + '<sheets><sheet name="Cobranças" sheetId="1" r:id="rId1"/><sheet name="Resumo" sheetId="2" r:id="rId2"/></sheets>'
    + filtro
    + '</workbook>';
}

const TIPOS_DAS_PARTES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
  + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
  + '<Default Extension="xml" ContentType="application/xml"/>'
  + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
  + '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
  + '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
  + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
  + '</Types>';

const RELACOES_DO_PACOTE = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
  + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
  + '</Relationships>';

const RELACOES_DA_PASTA = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
  + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
  + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>'
  + '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
  + '</Relationships>';

/** Monta o arquivo .xlsx (abas "Cobranças" e "Resumo") a partir do modelo pronto. */
export async function gerarPlanilhaXlsx(modelo: ModeloDaPlanilha): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const estilos = new Estilos();
  const cobrancas = folhaDasCobrancas(modelo, estilos);
  const resumo = folhaDoResumo(modelo, estilos);
  const zip = new JSZip();
  zip.file('[Content_Types].xml', TIPOS_DAS_PARTES);
  zip.file('_rels/.rels', RELACOES_DO_PACOTE);
  zip.file('xl/workbook.xml', pastaDeTrabalho(modelo));
  zip.file('xl/_rels/workbook.xml.rels', RELACOES_DA_PASTA);
  zip.file('xl/styles.xml', estilos.xml());
  zip.file('xl/worksheets/sheet1.xml', cobrancas);
  zip.file('xl/worksheets/sheet2.xml', resumo);
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return new Blob([bytes], { type: TIPO_DO_XLSX });
}
