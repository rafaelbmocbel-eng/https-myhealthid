import { useState, type FocusEvent } from 'react';
import { CheckCircle2, CircleDashed, CircleEqual, Contrast } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  ROTULO_DA_EVOLUCAO,
  dicaDoGrafico,
  fraseDaMudanca,
  frasePodeRefazer,
  graficoDoInstrumento,
  type EvolucaoDoResultado,
  type TipoDaEvolucao,
} from '@/lib/evolucaoQuestionario';
import { ALTURA, LARGURA, desenharGrafico } from '@/lib/graficoEvolucao';
import { dataCurta, numeroBR } from '@/lib/formatoQuestionario';
import { INSTRUMENTOS, rotuloParaCliente } from '@/lib/instrumentosClinicos';
import { TEXTO_TRIAGEM, faixaDoRetorno, mostraNumero, passoDoRetorno } from '@/lib/retornoQuestionario';
import type { CategoriaProfissional } from '@/utils/myid/mapaCliente';

// As cores das faixas são as mesmas da tela de retorno; o gráfico usa a versão "fill" delas (classes literais, para o Tailwind achar).
const PREENCHIMENTO: Record<string, string> = {
  'bg-emerald-500': 'fill-emerald-500',
  'bg-lime-400': 'fill-lime-400',
  'bg-amber-400': 'fill-amber-400',
  'bg-orange-500': 'fill-orange-500',
  'bg-red-500': 'fill-red-500',
};

const ESTILO_DA_ETIQUETA: Record<TipoDaEvolucao, string> = {
  melhorou: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200',
  parecido: 'bg-muted text-muted-foreground',
  dificil: 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200',
  primeira: 'bg-muted text-muted-foreground',
};

const ICONE_DA_ETIQUETA: Record<TipoDaEvolucao, typeof CheckCircle2> = {
  melhorou: CheckCircle2,
  parecido: CircleEqual,
  dificil: Contrast,
  primeira: CircleDashed,
};

export function EtiquetaDaEvolucao({ tipo }: { tipo: TipoDaEvolucao }) {
  const Icone = ICONE_DA_ETIQUETA[tipo];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full py-0.5 pl-1.5 pr-2.5 text-xs font-semibold ${ESTILO_DA_ETIQUETA[tipo]}`}>
      <Icone className="h-3.5 w-3.5" aria-hidden="true" />
      {ROTULO_DA_EVOLUCAO[tipo]}
    </span>
  );
}

/** Linha pequena da lista: traço cinza e ponto final em destaque. Só para quem tem nota. */
export function Tracinho({ evolucao }: { evolucao: EvolucaoDoResultado }) {
  const notas = evolucao.pontos.map((p) => p.escore).filter((n): n is number => n != null);
  if (graficoDoInstrumento(evolucao.instrumento) !== 'nota' || notas.length < 2) return null;
  const W = 58;
  const H = 24;
  const pad = 5;
  let min = Math.min(...notas);
  let max = Math.max(...notas);
  if (max === min) { max += 1; min -= 1; }
  const tempos = evolucao.pontos.map((p) => new Date(p.data).getTime());
  const t0 = tempos[0];
  const t1 = tempos[tempos.length - 1];
  const x = (t: number) => pad + (t1 === t0 ? 0 : ((t - t0) / (t1 - t0)) * (W - 2 * pad));
  const y = (v: number) => pad + (1 - (v - min) / (max - min)) * (H - 2 * pad);
  const pares = evolucao.pontos.map((p, i) => `${x(tempos[i]).toFixed(1)},${y(p.escore ?? 0).toFixed(1)}`);
  const ultimo = evolucao.pontos[evolucao.pontos.length - 1];
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="shrink-0" aria-hidden="true">
      <polyline points={pares.join(' ')} fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="stroke-muted-foreground" />
      <circle cx={x(t1).toFixed(1)} cy={y(ultimo.escore ?? 0).toFixed(1)} r={4} className="fill-primary" />
    </svg>
  );
}

function descricaoDoPonto(evolucao: EvolucaoDoResultado, i: number): string {
  const p = evolucao.pontos[i];
  const faixa = rotuloParaCliente(p.classificacao);
  const nota = p.escore != null && mostraNumero(evolucao.instrumento)
    ? `${numeroBR(p.escore)} de ${INSTRUMENTOS[evolucao.instrumento].escoreMax}`
    : null;
  return `${dataCurta(p.data)}: ${nota ? `${nota}, ` : ''}${faixa}`;
}

function Grafico({ evolucao }: { evolucao: EvolucaoDoResultado }) {
  const [ativo, setAtivo] = useState<number | null>(null);
  const desenho = desenharGrafico(evolucao);
  if (!desenho) return null;
  const sigla = INSTRUMENTOS[evolucao.instrumento].sigla;
  const escolhido = ativo != null ? desenho.pontos[ativo] : null;
  // O balão fica sempre dentro do gráfico: encostado à direita nos pontos da direita, à esquerda nos da esquerda.
  const porcento = escolhido ? (escolhido.cx / LARGURA) * 100 : 50;
  const posicao = porcento > 60
    ? { classe: '', estilo: { right: `${Math.max(0, 100 - porcento - 4)}%` } }
    : porcento < 40
      ? { classe: '', estilo: { left: `${Math.max(0, porcento - 4)}%` } }
      : { classe: '-translate-x-1/2', estilo: { left: `${porcento}%` } };
  const ativar = (i: number) => () => setAtivo(i);
  const limpar = () => setAtivo(null);
  const desativar = (e: FocusEvent<SVGGElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setAtivo(null);
  };

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${LARGURA} ${ALTURA}`}
        role="img"
        aria-label={`Gráfico de linha com as respostas de ${sigla} ao longo do tempo. Os mesmos valores estão na tabela abaixo.`}
        className="block h-auto w-full overflow-visible"
      >
        {desenho.faixas.map((f) => {
          const cor = faixaDoRetorno(evolucao.instrumento, f.classificacao)?.cor ?? 'bg-emerald-500';
          return (
            <g key={f.classificacao}>
              <rect x={8} y={f.y} width={LARGURA - 18} height={f.altura} rx={4} fillOpacity={0.14} className={PREENCHIMENTO[cor] ?? 'fill-muted'} />
              <text x={f.rotulo.x} y={f.rotulo.y} textAnchor={f.rotulo.ancora} fontSize={11} fontWeight={600} className="fill-muted-foreground">
                {f.nome}
              </text>
            </g>
          );
        })}
        {desenho.pontos.length > 1 && (
          <polyline points={desenho.linha} fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="stroke-primary" />
        )}
        <line x1={8} x2={LARGURA - 10} y1={desenho.baseY} y2={desenho.baseY} strokeWidth={1} className="stroke-border" />
        {desenho.pontos.map((p) => (
          <g key={p.indice}>
            <g
              tabIndex={0}
              role="button"
              aria-label={descricaoDoPonto(evolucao, p.indice)}
              className="cursor-pointer outline-none [&:focus-visible_.ponto]:stroke-ring [&:focus-visible_.ponto]:stroke-[3.5]"
              onClick={ativar(p.indice)}
              onMouseEnter={ativar(p.indice)}
              onMouseLeave={limpar}
              onFocus={ativar(p.indice)}
              onBlur={desativar}
            >
              <circle cx={p.cx} cy={p.cy} r={22} fill="transparent" />
              <circle cx={p.cx} cy={p.cy} r={p.ultimo ? 6.5 : 5} strokeWidth={2} className="ponto fill-primary stroke-background" />
            </g>
            {p.valor && (
              <text x={p.valor.x} y={p.valor.y} textAnchor="middle" fontSize={p.ultimo ? 15 : 12} fontWeight={p.ultimo ? 700 : 500} className="fill-foreground">
                {p.valor.texto}
              </text>
            )}
            {p.data && (
              <text x={p.data.x} y={ALTURA - 8} textAnchor={p.data.ancora} fontSize={11} className="fill-muted-foreground">
                {dataCurta(evolucao.pontos[p.indice].data)}
              </text>
            )}
          </g>
        ))}
      </svg>
      {escolhido && (
        <div
          role="status"
          className={`pointer-events-none absolute z-10 -translate-y-full whitespace-nowrap rounded-lg bg-foreground px-2.5 py-1.5 text-xs leading-snug text-background ${posicao.classe}`}
          style={{ ...posicao.estilo, top: `${((escolhido.cy - 26) / ALTURA) * 100}%` }}
        >
          {descricaoDoPonto(evolucao, escolhido.indice)}
        </div>
      )}
    </div>
  );
}

interface DetalheProps {
  evolucao: EvolucaoDoResultado;
  onProfissional: (categoria: CategoriaProfissional) => void;
  agora?: Date;
}

/** Conteúdo da folha que abre ao tocar numa linha do mapa. */
export default function DetalheDaEvolucao({ evolucao, onProfissional, agora = new Date() }: DetalheProps) {
  const inst = INSTRUMENTOS[evolucao.instrumento];
  const max = inst.escoreMax;
  const ultimo = evolucao.pontos[evolucao.pontos.length - 1];
  const passo = passoDoRetorno(evolucao.instrumento, ultimo.classificacao);
  const respostas = [...evolucao.pontos].reverse();

  return (
    <div className="space-y-4">
      <p className="text-[15px] leading-relaxed text-foreground">
        <EtiquetaDaEvolucao tipo={evolucao.tipo} />{' '}
        {fraseDaMudanca(evolucao, agora).map((t, i) => (
          t.negrito ? <strong key={i} className="font-semibold">{t.texto}</strong> : <span key={i}>{t.texto}</span>
        ))}
      </p>

      <Grafico evolucao={evolucao} />
      <p className="text-xs text-muted-foreground">{dicaDoGrafico(evolucao.instrumento)}</p>

      <table className="table w-full border-collapse text-sm">
        <caption className="pb-1 text-left text-xs font-semibold text-muted-foreground">Suas respostas</caption>
        <tbody>
          {respostas.map((p, k) => {
            const cor = faixaDoRetorno(evolucao.instrumento, p.classificacao)?.cor ?? 'bg-muted';
            return (
              <tr key={k} className={`border-t border-border ${k === 0 ? 'font-semibold' : ''}`}>
                <th scope="row" className="py-1.5 pr-3 text-left font-[inherit]">{dataCurta(p.data, agora)}</th>
                <td className="whitespace-nowrap py-1.5 pr-3 text-right tabular-nums">
                  {p.escore != null && mostraNumero(evolucao.instrumento) ? `${numeroBR(p.escore)} de ${max}` : ''}
                </td>
                <td className="py-1.5">
                  <span className={`mr-2 inline-block h-2.5 w-2.5 rounded-full align-baseline ${cor}`} aria-hidden="true" />
                  {rotuloParaCliente(p.classificacao)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {passo.tipo === 'profissional' && (
        <Button className="min-h-[48px] w-full" onClick={() => onProfissional(passo.categoria)}>
          Encontrar um profissional de {passo.categoria}
        </Button>
      )}

      <p className="rounded-xl bg-muted/60 px-3 py-2.5 text-[13px] text-foreground">
        {frasePodeRefazer(evolucao, agora)}
      </p>
      <p className="text-xs text-muted-foreground">{TEXTO_TRIAGEM}</p>
    </div>
  );
}

