import jsPDF from 'jspdf';
import '@/lib/pdf/patchJsPdf';
import { nomeDocumento } from '@/lib/pdf/entrega';
import { formatarData, linhasDoCliente, montarSecoes, titulosDasSecoesVazias, type MeuHistorico } from './meuHistorico';

const MARGEM = 16;
const LARGURA = 210 - MARGEM * 2;
const TOPO = 20;
const BASE = 280;
const AZUL: [number, number, number] = [28, 55, 83];
const TEXTO: [number, number, number] = [25, 35, 50];
const SUAVE: [number, number, number] = [110, 120, 135];
const LINHA: [number, number, number] = [214, 218, 224];

interface Cursor { doc: jsPDF; y: number }

function espaco(c: Cursor, altura: number) {
  if (c.y + altura > BASE) {
    c.doc.addPage();
    c.y = TOPO;
  }
}

function paragrafo(c: Cursor, texto: string, opcoes: { tamanho?: number; negrito?: boolean; cor?: [number, number, number]; recuo?: number; depois?: number } = {}) {
  const { tamanho = 10, negrito = false, cor = TEXTO, recuo = 0, depois = 1.5 } = opcoes;
  c.doc.setFont('helvetica', negrito ? 'bold' : 'normal');
  c.doc.setFontSize(tamanho);
  c.doc.setTextColor(...cor);
  const altura = tamanho * 0.42;
  const linhas = c.doc.splitTextToSize(texto, LARGURA - recuo) as string[];
  for (const linha of linhas) {
    espaco(c, altura + 1);
    c.doc.text(linha, MARGEM + recuo, c.y);
    c.y += altura + 0.9;
  }
  c.y += depois;
}

function titulo(c: Cursor, texto: string) {
  espaco(c, 16);
  c.y += 3;
  paragrafo(c, texto, { tamanho: 13, negrito: true, cor: AZUL, depois: 0.5 });
  c.doc.setDrawColor(...LINHA);
  c.doc.setLineWidth(0.3);
  c.doc.line(MARGEM, c.y - 0.5, MARGEM + LARGURA, c.y - 0.5);
  c.y += 3;
}

export function montarPdfDoHistorico(h: MeuHistorico): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const c: Cursor = { doc, y: TOPO };
  const nome = nomeDocumento([h.cliente?.nome, h.cliente?.sobrenome].filter(Boolean).join(' '));
  const geradoEm = formatarData(h.gerado_em);

  paragrafo(c, 'Meu histórico clínico', { tamanho: 20, negrito: true, cor: AZUL, depois: 1 });
  paragrafo(c, nome || 'Cliente', { tamanho: 13, depois: 1 });
  paragrafo(c, `Cópia gerada em ${geradoEm} pelo My Health ID, a pedido do próprio cliente.`, { tamanho: 9, cor: SUAVE, depois: 4 });
  paragrafo(c,
    'Esta é uma cópia do que está registrado sobre você no My Health ID. Você pode levá-la a qualquer profissional ou serviço de saúde, '
    + 'mesmo que não usem o My Health ID. Cada registro mostra a data e quem o fez. O original continua guardado onde você foi atendido. '
    + 'Fotos e arquivos de exames não vão neste documento: peça-os a quem o atendeu.',
    { tamanho: 9.5, depois: 3 });

  const dados = linhasDoCliente(h.cliente ?? {});
  if (dados.length > 0) {
    titulo(c, 'Seus dados');
    for (const l of dados) paragrafo(c, `${l.rotulo}: ${l.valor}`, { tamanho: 10, depois: 0.3 });
  }

  const secoes = montarSecoes(h);
  for (const secao of secoes) {
    titulo(c, secao.titulo);
    for (const item of secao.itens) {
      espaco(c, 18);
      paragrafo(c, [item.data, item.titulo].filter(Boolean).join(' — '), { tamanho: 10.5, negrito: true, depois: 0.4 });
      for (const l of item.linhas) paragrafo(c, `${l.rotulo}: ${l.valor}`, { tamanho: 10, recuo: 3, depois: 0.3 });
      if (item.autor) paragrafo(c, `Registrado por ${item.autor}`, { tamanho: 8.5, cor: SUAVE, recuo: 3, depois: 0.3 });
      c.y += 3;
    }
  }

  if (secoes.length === 0) paragrafo(c, 'Ainda não há registros clínicos no seu histórico.', { tamanho: 10.5, depois: 3 });
  const vazias = titulosDasSecoesVazias(h);
  if (secoes.length > 0 && vazias.length > 0) {
    c.y += 2;
    paragrafo(c, `Sem registros em: ${vazias.join(', ')}.`, { tamanho: 8.5, cor: SUAVE });
  }

  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setDrawColor(...LINHA);
    doc.setLineWidth(0.2);
    doc.line(MARGEM, 286, MARGEM + LARGURA, 286);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...SUAVE);
    doc.text(`Cópia do histórico registrado no My Health ID · ${geradoEm}`, MARGEM, 291);
    doc.text(`Página ${i} de ${total}`, MARGEM + LARGURA, 291, { align: 'right' });
  }
  return doc;
}

export function gerarPdfDoHistorico(h: MeuHistorico): Blob {
  return montarPdfDoHistorico(h).output('blob');
}
