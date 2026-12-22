import { eixoDoGrafico, type EvolucaoDoResultado, type FaixaDoEixo } from '@/lib/evolucaoQuestionario';
import { numeroBR } from '@/lib/formatoQuestionario';
import { rotuloParaCliente } from '@/lib/instrumentosClinicos';

// Posições do gráfico de linha da evolução (viewBox fixo). Sem React: a tela só desenha o que sai daqui.

export const LARGURA = 340;
export const ALTURA = 228;
const ML = 8;
const MR = 10;
const MT = 28;
const MB = 30;

export interface Retangulo {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FaixaDesenhada {
  classificacao: string;
  nome: string;
  y: number;
  altura: number;
  rotulo: { x: number; y: number; ancora: 'start' | 'end' };
}

export interface PontoDesenhado {
  indice: number;
  cx: number;
  cy: number;
  ultimo: boolean;
  /** Valor escrito junto do ponto (só no primeiro e no último, e só quando há nota). */
  valor: { texto: string; x: number; y: number; retangulo: Retangulo } | null;
  data: { x: number; ancora: 'start' | 'middle' | 'end' } | null;
}

export interface GraficoDesenhado {
  faixas: FaixaDesenhada[];
  pontos: PontoDesenhado[];
  linha: string;
  baseY: number;
}

const LARGURA_POR_LETRA = 6.2;
const ALTURA_DO_ROTULO = 15;
const DISTANCIA_MINIMA_ENTRE_DATAS = 52;

function bate(r: Retangulo, obstaculos: Retangulo[]): number {
  let n = 0;
  for (const o of obstaculos) {
    if (r.x < o.x + o.w && r.x + r.w > o.x && r.y < o.y + o.h && r.y + r.h > o.y) n += 1;
  }
  return n;
}

export function desenharGrafico(e: EvolucaoDoResultado): GraficoDesenhado | null {
  const eixo = eixoDoGrafico(e);
  if (!eixo) return null;
  const { pontos: dados } = e;
  const tempos = dados.map((p) => new Date(p.data).getTime());
  const t0 = tempos[0];
  const t1 = tempos[tempos.length - 1];
  const px0 = ML + 16;
  const largura = LARGURA - ML - MR - 28;
  const X = (t: number) => px0 + (t1 === t0 ? largura / 2 : ((t - t0) / (t1 - t0)) * largura);
  const Y = (v: number) => MT + (1 - (v - eixo.min) / (eixo.max - eixo.min)) * (ALTURA - MT - MB);

  const pontos: PontoDesenhado[] = dados.map((p, i) => {
    const cx = X(tempos[i]);
    const cy = Y(eixo.valor(p));
    const ultimo = i === dados.length - 1;
    let valor: PontoDesenhado['valor'] = null;
    if (eixo.porNota && (i === 0 || ultimo) && p.escore != null) {
      const texto = numeroBR(p.escore);
      const w = texto.length * (ultimo ? 9 : 7) + 4;
      const h = ultimo ? 18 : 14;
      const acima = cy - 14 - h > MT - 20;
      const y = acima ? cy - 12 : cy + 24;
      valor = { texto, x: cx, y, retangulo: { x: cx - w / 2, y: y - h + 2, w, h } };
    }
    return { indice: i, cx, cy, ultimo, valor, data: null };
  });

  // Datas sob o eixo: sempre a primeira e a última; as do meio só quando há espaço.
  const ultimoX = pontos[pontos.length - 1].cx;
  let ultimaMostrada = -1e9;
  pontos.forEach((p, i) => {
    const ehPrimeiro = i === 0;
    const sobra = p.ultimo || (p.cx - ultimaMostrada >= DISTANCIA_MINIMA_ENTRE_DATAS && ultimoX - p.cx >= DISTANCIA_MINIMA_ENTRE_DATAS);
    if (!ehPrimeiro && !sobra) return;
    const varios = pontos.length > 1;
    p.data = { x: p.cx, ancora: ehPrimeiro && varios ? 'start' : (p.ultimo && varios ? 'end' : 'middle') };
    ultimaMostrada = p.cx;
  });

  // Obstáculos para os nomes das faixas: os pontos, os valores escritos e a própria linha.
  const obstaculos: Retangulo[] = [];
  for (const p of pontos) {
    obstaculos.push({ x: p.cx - 10, y: p.cy - 10, w: 20, h: 20 });
    if (p.valor) obstaculos.push(p.valor.retangulo);
  }
  for (let k = 0; k < pontos.length - 1; k += 1) {
    const a = pontos[k];
    const b = pontos[k + 1];
    const passos = Math.max(1, Math.ceil(Math.abs(b.cx - a.cx)));
    for (let m = 0; m <= passos; m += 3) {
      const f = m / passos;
      obstaculos.push({ x: a.cx + (b.cx - a.cx) * f - 3, y: a.cy + (b.cy - a.cy) * f - 3, w: 6, h: 6 });
    }
  }

  const faixas = eixo.faixas.map((f: FaixaDoEixo): FaixaDesenhada => {
    const topo = Y(f.ate);
    const base = Y(f.de);
    const altura = Math.max(0, base - topo - 2);
    const nome = rotuloParaCliente(f.classificacao);
    const w = nome.length * LARGURA_POR_LETRA + 6;
    const esquerda = ML + 8;
    const direita = LARGURA - MR - 8 - w;
    const candidatos: { x: number; y: number; ancora: 'start' | 'end' }[] = [
      { x: esquerda, y: topo + 4, ancora: 'start' },
      { x: esquerda, y: topo + altura - ALTURA_DO_ROTULO - 4, ancora: 'start' },
      { x: direita, y: topo + 4, ancora: 'end' },
      { x: direita, y: topo + altura - ALTURA_DO_ROTULO - 4, ancora: 'end' },
    ];
    let melhor = candidatos[0];
    let menos = Number.POSITIVE_INFINITY;
    for (const c of candidatos) {
      const hits = bate({ x: c.x - 3, y: c.y, w, h: ALTURA_DO_ROTULO }, obstaculos);
      if (hits < menos) { menos = hits; melhor = c; }
    }
    return {
      classificacao: f.classificacao,
      nome,
      y: topo,
      altura,
      rotulo: { x: melhor.ancora === 'start' ? melhor.x : melhor.x + w - 6, y: melhor.y + 11, ancora: melhor.ancora },
    };
  });

  return {
    faixas,
    pontos,
    linha: pontos.map((p) => `${p.cx.toFixed(1)},${p.cy.toFixed(1)}`).join(' '),
    baseY: ALTURA - MB + 4,
  };
}

export const LIMITES_DO_GRAFICO = { ml: ML, mr: MR, mt: MT, mb: MB };
