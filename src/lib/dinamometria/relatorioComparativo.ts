import jsPDF from 'jspdf';
import '@/lib/pdf/patchJsPdf';
import { nomeDocumento } from '@/lib/pdf/entrega';
import { molduraEmTodasPaginas } from '@/lib/pdf/moldura';
import { addLogoToDoc } from '@/utils/pdfLogoHelper';
import { REGIOES, SLOTS, dataBR, fmt, nomeSlot, type Criterios, type Lado, type Slot, type Sujeito, type Unidade } from './analise';
import {
  ROTULO_VEREDITO, STATUS_VEREDITO, fraseDaSimetria, fraseDoMusculo, pctTxt, rotulosDeData, veredito,
  type ComparacaoRegiao, type MudancaDoLado, type Veredito,
} from './comparacao';
import { AZUL, bolinha, graficoPNG, hexRgb, linhaSujeito, nomeArquivo, seguro, type Serie } from './relatorio';

const COR: Record<Lado, string> = { D: '#2A78D6', E: '#EB6834' };
const COR_VEREDITO: Record<Veredito, string> = { melhorou: '#15803D', igual: '#5B6B7F', piorou: '#A16207' };
const TOM_VEREDITO: Record<Veredito, { bg: string; fg: string }> = {
  melhorou: { bg: '#E3F5EA', fg: '#15803D' }, igual: { bg: '#EEF2F7', fg: '#5B6B7F' }, piorou: { bg: '#FFF3D1', fg: '#A16207' },
};

export interface DadosComparativo {
  paciente: string; profissional?: string; logoUrl?: string;
  c: Criterios;
  sujeito?: Sujeito | null;
  comparacoes: ComparacaoRegiao[];
}

const W = 210, M = 16, LARG = W - 2 * M, FIM = 282, TOPO_PAGINA = 18;

// O documento e a posição vertical andam juntos: cada bloco escreve onde `y` está e avança.
interface Ctx { doc: jsPDF; y: number; c: Criterios; u: Unidade }

const t = (x: Ctx, txt: string, px: number, py: number, op?: Parameters<jsPDF['text']>[3]) => x.doc.text(seguro(txt), px, py, op);
// Abre página nova se o bloco de altura `h` não couber no que sobrou; devolve true quando virou a página.
function cabe(x: Ctx, h: number): boolean {
  if (x.y + h <= FIM) return false;
  x.doc.addPage(); x.y = TOPO_PAGINA;
  return true;
}
const linhas = (x: Ctx, txt: string, larg: number) => x.doc.splitTextToSize(seguro(txt), larg) as string[];
function paragrafo(x: Ctx, txt: string, px: number, larg: number, alt = 4.6) {
  const ls = linhas(x, txt, larg);
  x.doc.text(ls, px, x.y);
  x.y += ls.length * alt;
}

function pilulaDireita(x: Ctx, txt: string, v: Veredito, xDir: number, yBase: number) {
  const { doc } = x, tom = TOM_VEREDITO[v], h = 4.6;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7.6);
  const w = doc.getTextWidth(seguro(txt)) + 3.6, px = xDir - w;
  doc.setFillColor(...hexRgb(tom.bg)); doc.roundedRect(px, yBase - h + 1.1, w, h, h / 2, h / 2, 'F');
  doc.setTextColor(...hexRgb(tom.fg)); doc.text(seguro(txt), px + 1.8, yBase);
  doc.setTextColor(20); doc.setFont('helvetica', 'normal');
}

// As datas de todas as avaliações comparadas, em ordem, cada uma numa etiqueta; quebram de linha quando não cabem.
function avaliacoesComparadas(x: Ctx, comp: ComparacaoRegiao) {
  const { doc } = x, h = 5.4, gap = 2, pad = 2.4, alturaLinha = h + 1.8;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8.8);
  const larguras = comp.exames.map((e) => doc.getTextWidth(seguro(dataBR(e.data))) + 2 * pad);
  const posicoes: { px: number; linha: number }[] = [];
  let px = M, linha = 0;
  larguras.forEach((w) => {
    if (px > M && px + w > M + LARG) { px = M; linha++; }
    posicoes.push({ px, linha });
    px += w + gap;
  });
  tituloDeBloco(x, 'Avaliações comparadas', 6 + (linha + 1) * alturaLinha + 4);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8.8);
  const y0 = x.y - 1.6;
  comp.exames.forEach((e, i) => {
    const { px: ex, linha: ln } = posicoes[i];
    const yy = y0 + ln * alturaLinha;
    doc.setFillColor(...hexRgb('#EEF2F7')); doc.roundedRect(ex, yy, larguras[i], h, h / 2, h / 2, 'F');
    doc.setTextColor(...hexRgb(AZUL)); t(x, dataBR(e.data), ex + pad, yy + h - 1.5);
  });
  doc.setTextColor(20); doc.setFont('helvetica', 'normal');
  x.y = y0 + (linha + 1) * alturaLinha + 3;
}

// Um quadro por lado (joelho direito, joelho esquerdo): a força de agora de cada músculo e quanto mudou desde a primeira avaliação.
function cartoesPorLado(x: Ctx, lados: MudancaDoLado[]) {
  const { doc, u } = x, gap = 6, larg = (LARG - gap) / 2, altMusculo = 25, topo = 9;
  const altura = topo + Math.max(...lados.map((l) => l.musculos.length)) * altMusculo + 1;
  cabe(x, altura + 3);
  lados.forEach((lado, i) => {
    const x0 = M + i * (larg + gap), y0 = x.y;
    doc.setDrawColor(215); doc.setLineWidth(0.3); doc.roundedRect(x0, y0 - 2, larg, altura, 2, 2, 'S');
    doc.setFillColor(...hexRgb(COR[lado.lado])); doc.roundedRect(x0 + 3, y0 + 1.4, 3, 3, 0.6, 0.6, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(20); t(x, lado.titulo, x0 + 8, y0 + 4);
    lado.musculos.forEach((m, k) => {
      const yy = y0 + topo + k * altMusculo;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9.2); doc.setTextColor(80); t(x, m.musculo, x0 + 4, yy);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.8); doc.setTextColor(110); t(x, `em ${dataBR(m.ultimo.data)}`, x0 + larg - 3, yy, { align: 'right' });
      doc.setFontSize(16); doc.setTextColor(20); t(x, fmt(m.ultimo.valor, 1), x0 + 4, yy + 8.6);
      const wNum = doc.getTextWidth(seguro(fmt(m.ultimo.valor, 1)));
      doc.setFontSize(8.6); doc.setFont('helvetica', 'normal'); doc.setTextColor(100); t(x, ` ${u}`, x0 + 4 + wNum, yy + 8.6);
      pilulaDireita(x, `${ROTULO_VEREDITO[m.veredito]} ${pctTxt(m.pct)}`, m.veredito, x0 + larg - 3, yy + 8.2);
      doc.setFontSize(7.8); doc.setTextColor(110);
      t(x, `Primeira avaliação: ${fmt(m.primeiro.valor, 1)} ${u} em ${dataBR(m.primeiro.data)}`, x0 + 4, yy + 13.4);
      if (m.melhor.id !== m.ultimo.id && m.melhor.valor > m.ultimo.valor) {
        t(x, `Melhor resultado: ${fmt(m.melhor.valor, 1)} ${u} em ${dataBR(m.melhor.data)}`, x0 + 4, yy + 17.2);
      }
    });
  });
  doc.setTextColor(20); doc.setLineWidth(0.2);
  x.y += altura + 3;
}

function tituloDeBloco(x: Ctx, titulo: string, alturaMinima: number) {
  cabe(x, alturaMinima);
  x.doc.setFont('helvetica', 'bold'); x.doc.setFontSize(10.5); x.doc.setTextColor(...hexRgb(AZUL));
  t(x, titulo, M, x.y);
  x.doc.setTextColor(20); x.doc.setFont('helvetica', 'normal');
  x.y += 5.5;
}

function oQueMudou(x: Ctx, comp: ComparacaoRegiao) {
  tituloDeBloco(x, 'O que mudou', 16);
  x.doc.setFontSize(9.2);
  for (const lado of comp.lados) {
    for (const m of lado.musculos) {
      const frase = `${lado.titulo} · ${fraseDoMusculo(m, x.u, x.c)}`;
      const ls = linhas(x, frase, LARG - 6);
      cabe(x, ls.length * 4.4 + 2);
      bolinha(x.doc, STATUS_VEREDITO[m.veredito], M + 1.6, x.y - 1.2, 1.5);
      x.doc.text(ls, M + 6, x.y);
      x.y += ls.length * 4.4 + 1.8;
    }
  }
  x.y += 2;
}

// Dois gráficos lado a lado (um por grupo muscular), com a força de cada lado em cada avaliação.
function graficos(x: Ctx, comp: ComparacaoRegiao) {
  const { doc, u } = x;
  const R = REGIOES[comp.regiao] || REGIOES.joelho;
  const rotulos = rotulosDeData(comp.exames.map((e) => e.data), true);
  // Datas com ano em letra legível: no máximo ~6 por gráfico, sempre com a última, sem encostar a penúltima nela.
  const passo = Math.max(1, Math.ceil(rotulos.length / 6)), ultimo = rotulos.length - 1;
  const xTicks: [number, string][] = rotulos.map((r, i) => [i, i === ultimo || (i % passo === 0 && ultimo - i >= passo) ? r : '']);
  const grupos = (['ag', 'an'] as const).flatMap((g) => {
    const series: Serie[] = (['D', 'E'] as Lado[]).map((lado) => ({
      nome: lado === 'D' ? 'Direito' : 'Esquerdo', cor: COR[lado],
      pts: comp.exames.flatMap((e, i) => { const v = e.valores[`${g}${lado}` as Slot]; return v == null ? [] : [[i, v] as [number, number]]; }),
    }));
    return series.some((s) => s.pts.length >= 2) ? [{ nome: g === 'ag' ? R.ag : R.an, series }] : [];
  });
  if (!grupos.length) return;
  const gap = 6, larg = (LARG - gap) / 2, Wpx = 380, Hpx = 204, alt = (larg * Hpx) / Wpx;
  tituloDeBloco(x, 'Como a força andou em cada avaliação', alt + 14);
  const y0 = x.y;
  grupos.forEach((g, i) => {
    const x0 = M + i * (larg + gap);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.2); doc.setTextColor(40); t(x, `${g.nome} (${u})`, x0, y0);
    let lx = x0 + larg;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
    for (const s of [...g.series].reverse()) {
      const w = doc.getTextWidth(s.nome);
      lx -= w; doc.setTextColor(90); t(x, s.nome, lx, y0);
      lx -= 4; doc.setFillColor(...hexRgb(s.cor)); doc.roundedRect(lx, y0 - 2.6, 2.8, 2.8, 0.5, 0.5, 'F');
      lx -= 4;
    }
    const png = graficoPNG(g.series, { xFmt: () => '', yFmt: (v) => fmt(v, 0), xTicks, pontos: true, W: Wpx, H: Hpx });
    if (png) doc.addImage(png, 'PNG', x0, y0 + 1.5, larg, alt, undefined, 'FAST');
  });
  doc.setTextColor(20);
  x.y = y0 + alt + 9;
}

function tabelaDasAvaliacoes(x: Ctx, comp: ComparacaoRegiao) {
  const { doc, c } = x;
  const slots = SLOTS.filter((k) => comp.exames.some((e) => e.valores[k] != null));
  const gruposComSimetria = (['ag', 'an'] as const).filter((g) => comp.exames.some((e) => e.simetria[g]));
  const R = REGIOES[comp.regiao] || REGIOES.joelho;
  const colunas = [
    { rotulo: 'Data', tipo: 'data' as const },
    ...slots.map((k) => ({ rotulo: nomeSlot(comp.regiao, k), tipo: 'forca' as const, slot: k })),
    ...gruposComSimetria.map((g) => ({ rotulo: `Lados: ${g === 'ag' ? R.ag : R.an}`, tipo: 'simetria' as const, grupo: g })),
  ];
  const wData = 24, wCol = (LARG - wData) / Math.max(1, colunas.length - 1);
  const xCol = (i: number) => (i === 0 ? M : M + wData + (i - 1) * wCol);
  const cabecalho = () => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8.2); doc.setTextColor(90);
    colunas.forEach((col, i) => { const ls = linhas(x, col.rotulo, (i === 0 ? wData : wCol) - 2); doc.text(ls, xCol(i), x.y); });
    const nl = Math.max(...colunas.map((col, i) => linhas(x, col.rotulo, (i === 0 ? wData : wCol) - 2).length));
    x.y += (nl - 1) * 3.5 + 1.6; doc.setDrawColor(215); doc.line(M, x.y, W - M, x.y); x.y += 5;
    doc.setTextColor(20);
  };
  tituloDeBloco(x, 'Todas as avaliações', 40);
  cabecalho();
  const anterior: Partial<Record<Slot, number>> = {};
  for (const e of comp.exames) {
    if (cabe(x, 10)) cabecalho();
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(20);
    t(x, dataBR(e.data), xCol(0), x.y);
    colunas.forEach((col, i) => {
      if (col.tipo === 'forca') {
        const v = e.valores[col.slot];
        if (v == null) { doc.setTextColor(150); t(x, '-', xCol(i), x.y); doc.setTextColor(20); return; }
        doc.setFont('helvetica', 'bold'); t(x, fmt(v, 1), xCol(i), x.y); doc.setFont('helvetica', 'normal');
        const ant = anterior[col.slot];
        if (ant != null) {
          const pct = ((v - ant) / ant) * 100;
          doc.setFontSize(7.2); doc.setTextColor(...hexRgb(COR_VEREDITO[veredito(pct, c)])); t(x, pctTxt(pct), xCol(i), x.y + 3.4);
          doc.setFontSize(9); doc.setTextColor(20);
        }
        anterior[col.slot] = v;
      } else if (col.tipo === 'simetria') {
        const s = e.simetria[col.grupo];
        if (!s) { doc.setTextColor(150); t(x, '-', xCol(i), x.y); doc.setTextColor(20); return; }
        doc.setFont('helvetica', 'bold'); t(x, `${fmt(s.v, 0)}%`, xCol(i), x.y); doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2); doc.setTextColor(110); t(x, `${s.fraco === 'D' ? 'direito' : 'esquerdo'} mais fraco`, xCol(i), x.y + 3.4);
        doc.setFontSize(9); doc.setTextColor(20);
      }
    });
    x.y += 8.6;
  }
  doc.setFontSize(7.6); doc.setTextColor(110);
  cabe(x, 12);
  x.y += 1;
  paragrafo(x, `Valores em ${x.u}. A porcentagem abaixo de cada valor é a mudança desde a avaliação anterior. "Lados" é a força do lado mais fraco em relação ao mais forte: 100% é igualdade; a partir de ${fmt(c.lsiAdequado, 0)}% os lados são considerados equilibrados.`, M, LARG, 3.4);
  doc.setTextColor(20);
  x.y += 4;
}

function blocoDaSimetria(x: Ctx, comp: ComparacaoRegiao) {
  if (!comp.simetrias.length) return;
  tituloDeBloco(x, 'Diferença entre os lados', 18);
  x.doc.setFontSize(9.2);
  for (const s of comp.simetrias) {
    const ls = linhas(x, fraseDaSimetria(s, x.c), LARG - 6);
    cabe(x, ls.length * 4.4 + 2);
    bolinha(x.doc, STATUS_VEREDITO[s.veredito], M + 1.6, x.y - 1.2, 1.5);
    x.doc.text(ls, M + 6, x.y);
    x.y += ls.length * 4.4 + 1.8;
  }
  x.y += 2;
}

export async function gerarRelatorioComparativo(d: DadosComparativo, apenasGerar = false): Promise<{ blob: Blob; nome: string } | void> {
  if (!d.comparacoes.length) throw new Error('Escolha pelo menos duas avaliações da mesma articulação para comparar.');
  // Nome do cliente nos documentos: MAIÚSCULO e sem acento.
  d = { ...d, paciente: nomeDocumento(d.paciente) };
  const { c } = d;
  const u = c.unidade;
  const datas = d.comparacoes.flatMap((r) => r.exames.map((e) => e.data)).sort();
  const de = datas[0], ate = datas[datas.length - 1];
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const x: Ctx = { doc, y: 16, c, u };

  try { await addLogoToDoc(doc, W - M - 16, 9, 16, d.logoUrl); } catch { /* logo é opcional no relatório */ }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(19); doc.setTextColor(20); t(x, 'Comparação da sua força', M, x.y + 3);
  x.y += 10; doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); doc.setTextColor(70);
  t(x, `${d.paciente} · de ${dataBR(de)} a ${dataBR(ate)}`, M, x.y);
  if (d.sujeito) { x.y += 5; t(x, linhaSujeito(d.sujeito), M, x.y); }
  if (d.profissional) { x.y += 5; t(x, `Avaliador: ${d.profissional}`, M, x.y); }
  x.y += 2; doc.setDrawColor(210); doc.line(M, x.y, W - M, x.y);
  x.y += 7;

  doc.setFontSize(9.4); doc.setTextColor(60);
  paragrafo(x, `Este relatório mostra como a sua força mudou entre as avaliações feitas de ${dataBR(de)} a ${dataBR(ate)}, com o lado direito e o esquerdo separados. A força é medida em ${u}: quanto maior o número, mais força. Só dizemos que a força mudou de verdade quando a diferença passa de ${fmt(c.mudanca, 0)}%; abaixo disso é a variação normal de um teste para o outro.`, M, LARG, 4.4);
  doc.setTextColor(20); x.y += 5;

  for (const comp of d.comparacoes) {
    cabe(x, 60);
    doc.setFillColor(243, 245, 247); doc.rect(M, x.y - 4.6, LARG, 7, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5); doc.setTextColor(20); t(x, comp.nome, M + 2, x.y);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.6); doc.setTextColor(100);
    t(x, `${comp.exames.length} avaliações`, W - M - 2, x.y, { align: 'right' });
    doc.setTextColor(20); x.y += 7;

    doc.setFontSize(9.6);
    for (const linha of comp.resumo) {
      const ls = linhas(x, linha, LARG - 5);
      cabe(x, ls.length * 4.6 + 2);
      doc.setFillColor(...hexRgb(AZUL)); doc.circle(M + 1.4, x.y - 1.2, 0.9, 'F');
      doc.text(ls, M + 5, x.y);
      x.y += ls.length * 4.6 + 1.2;
    }
    x.y += 3;

    avaliacoesComparadas(x, comp);
    cartoesPorLado(x, comp.lados);
    oQueMudou(x, comp);
    graficos(x, comp);
    tabelaDasAvaliacoes(x, comp);
    blocoDaSimetria(x, comp);
    x.y += 4;
  }

  cabe(x, 34);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(20); t(x, 'O que isso significa para você', M, x.y); x.y += 6;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.8);
  paragrafo(x, 'Força que aumenta mostra que o tratamento e os exercícios estão funcionando. Força que diminui, ou lados cada vez mais diferentes, pedem atenção: converse com o seu fisioterapeuta, que vai ajustar os exercícios. Cada pessoa evolui no seu ritmo, e o que vale é a sua própria linha do tempo, não a de outra pessoa.', M, LARG);
  x.y += 3; doc.setFontSize(8); doc.setTextColor(110);
  cabe(x, 12);
  paragrafo(x, 'Este relatório compara avaliações de força feitas com dinamômetro e não substitui a consulta com o profissional que acompanha você. Os valores mudam também com o cansaço, a dor e o horário em que o teste é feito.', M, LARG, 3.6);

  molduraEmTodasPaginas(doc);
  const nome = nomeArquivo(d.paciente, 'Comparacao_de_forca', ate);
  if (apenasGerar) return { blob: doc.output('blob'), nome };
  doc.save(nome);
}
