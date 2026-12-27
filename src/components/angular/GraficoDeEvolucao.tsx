import { useEffect, useRef, useState } from 'react';
import { ERRO_DO_METODO_GRAUS } from '@/lib/angular/laudoPostural';
import type { EvolucaoDaMedida } from '@/lib/angular/evolucao';

const MARGEM = { topo: 14, direita: 14, base: 30, esquerda: 50 };
const AFASTAMENTO_LATERAL = 16;
const ESPACO_MINIMO_ENTRE_ROTULOS = 46;

const COR = {
  linha: 'hsl(var(--primary))',
  grade: 'hsl(var(--border))',
  texto: 'hsl(var(--muted-foreground))',
  fundo: 'hsl(var(--card))',
};

const numero = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/**
 * O gráfico de uma medida ao longo das avaliações, desenhado em SVG com o tamanho real da caixa (o texto não encolhe no celular).
 * Pontos de avaliações seguidas ficam à mesma distância, sem importar o intervalo de dias. Quando a medida tem alinhamento (0°, 90° ou 180°),
 * a linha pontilhada marca esse valor e a faixa em volta é o erro do método. Ponto vazado = pontos marcados pelo método antigo.
 */
export default function GraficoDeEvolucao({ evolucao }: { evolucao: EvolucaoDaMedida }) {
  const caixa = useRef<HTMLDivElement>(null);
  const [largura, setLargura] = useState(640);
  useEffect(() => {
    const el = caixa.current;
    if (!el) return undefined;
    const medir = () => setLargura(Math.max(280, Math.round(el.clientWidth) || 640));
    medir();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { pontos, eixo, opcao } = evolucao;
  const sufixo = eixo.unidade === 'cm' ? ' cm' : eixo.unidade === '%' ? '%' : '°';
  const altura = Math.round(Math.min(340, Math.max(230, largura * 0.52)));
  const larguraUtil = largura - MARGEM.esquerda - MARGEM.direita;
  const alturaUtil = altura - MARGEM.topo - MARGEM.base;
  const x = (i: number) => MARGEM.esquerda + AFASTAMENTO_LATERAL + (pontos.length <= 1 ? (larguraUtil - 2 * AFASTAMENTO_LATERAL) / 2 : (i * (larguraUtil - 2 * AFASTAMENTO_LATERAL)) / (pontos.length - 1));
  const y = (v: number) => MARGEM.topo + ((eixo.maximo - v) / (eixo.maximo - eixo.minimo)) * alturaUtil;

  const desenhados = pontos.flatMap((p, i) => (p.y === null ? [] : [{ p, i, cx: x(i), cy: y(p.y) }]));
  const salto = Math.max(1, Math.ceil(ESPACO_MINIMO_ENTRE_ROTULOS / ((larguraUtil - 2 * AFASTAMENTO_LATERAL) / Math.max(1, pontos.length - 1))));
  const mostrarRotulo = (i: number) => i === pontos.length - 1 || (i % salto === 0 && pontos.length - 1 - i >= salto);

  const faixa = eixo.ideal !== null && eixo.faixa !== null
    ? { topo: y(Math.min(eixo.ideal + eixo.faixa, eixo.maximo)), base: y(Math.max(eixo.ideal - eixo.faixa, eixo.minimo)) }
    : null;
  const alturaDaFaixa = faixa ? faixa.base - faixa.topo : 0;
  const descricao = `Gráfico da evolução de ${opcao.nome}, ${opcao.rotuloDaPosicao}: ${pontos.length} avaliações. ${pontos.map((p) => `${p.rotulo}: ${p.texto}`).join('; ')}.`;
  const comMetodoAntigo = pontos.some((p) => p.metodoAntigo && p.y !== null);

  return (
    <div className="space-y-2">
      <div ref={caixa} className="w-full">
        <svg width={largura} height={altura} viewBox={`0 0 ${largura} ${altura}`} role="img" aria-label={descricao} className="block max-w-full" data-testid="grafico-de-evolucao">
          {faixa && alturaDaFaixa > 0 && <rect x={MARGEM.esquerda} y={faixa.topo} width={larguraUtil} height={alturaDaFaixa} fill={COR.linha} opacity={0.1} data-testid="faixa-do-erro" />}
          {eixo.marcas.map((m) => (
            <g key={m}>
              <line x1={MARGEM.esquerda} x2={largura - MARGEM.direita} y1={y(m)} y2={y(m)} stroke={COR.grade} strokeWidth={eixo.comLado && m === 0 ? 1.5 : 1} />
              <text x={MARGEM.esquerda - 6} y={y(m) + 4} textAnchor="end" fontSize={11} fill={COR.texto}>{`${numero(m)}${sufixo}`}</text>
            </g>
          ))}
          {eixo.ideal !== null && (
            <g>
              <line x1={MARGEM.esquerda} x2={largura - MARGEM.direita} y1={y(eixo.ideal)} y2={y(eixo.ideal)} stroke={COR.linha} strokeWidth={1} strokeDasharray="4 4" opacity={0.7} />
              <text x={MARGEM.esquerda + 6} y={y(eixo.ideal) - 4} fontSize={11} fill={COR.texto}>{`${numero(eixo.ideal)}° = alinhado`}</text>
            </g>
          )}
          {faixa && alturaDaFaixa > 0 && (
            <text x={largura - MARGEM.direita - 4} y={alturaDaFaixa >= 16 ? faixa.topo + 12 : faixa.topo - 4} textAnchor="end" fontSize={11} fill={COR.texto}>{`erro do método (${ERRO_DO_METODO_GRAUS}°)`}</text>
          )}
          {eixo.comLado && eixo.acima && <text x={MARGEM.esquerda + 6} y={MARGEM.topo + 12} fontSize={11} fontWeight={600} fill={COR.texto}>{`↑ ${eixo.acima}`}</text>}
          {eixo.comLado && eixo.abaixo && <text x={MARGEM.esquerda + 6} y={MARGEM.topo + alturaUtil - 6} fontSize={11} fontWeight={600} fill={COR.texto}>{`↓ ${eixo.abaixo}`}</text>}
          {desenhados.length > 1 && <polyline points={desenhados.map((d) => `${d.cx},${d.cy}`).join(' ')} fill="none" stroke={COR.linha} strokeWidth={2} strokeLinejoin="round" />}
          {desenhados.map(({ p, cx, cy }) => (
            <circle key={p.sessaoId} cx={cx} cy={cy} r={5.5} stroke={COR.linha} strokeWidth={2} fill={p.metodoAntigo ? COR.fundo : COR.linha}
              data-testid="ponto-da-evolucao" data-sessao={p.sessaoId} data-metodo-antigo={p.metodoAntigo ? 'sim' : 'nao'}>
              <title>{`${p.rotulo}: ${p.texto}`}</title>
            </circle>
          ))}
          {pontos.map((p, i) => mostrarRotulo(i) && (
            <text key={p.sessaoId} x={x(i)} y={altura - 10} textAnchor="middle" fontSize={11} fill={COR.texto}>{p.rotulo}</text>
          ))}
        </svg>
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground" aria-label="Legenda do gráfico">
        <li className="flex items-center gap-1.5"><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5" fill={COR.linha} stroke={COR.linha} strokeWidth="2" /></svg>medida na avaliação</li>
        {comMetodoAntigo && <li className="flex items-center gap-1.5"><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5" fill={COR.fundo} stroke={COR.linha} strokeWidth="2" /></svg>pontos marcados pelo método antigo</li>}
        {faixa && <li className="flex items-center gap-1.5"><svg width="14" height="14" aria-hidden="true"><rect x="1" y="3" width="12" height="8" fill={COR.linha} opacity="0.2" /></svg>{`erro do método (${ERRO_DO_METODO_GRAUS}°)`}</li>}
      </ul>
    </div>
  );
}
