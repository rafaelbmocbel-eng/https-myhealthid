import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { dataBR, fmt, type Criterios, type Lado } from '@/lib/dinamometria/analise';
import {
  ROTULO_VEREDITO, fraseDaSimetria, fraseDoMusculo, pctTxt,
  type ComparacaoRegiao, type Veredito,
} from '@/lib/dinamometria/comparacao';

const COR: Record<Lado, string> = { D: '#2A78D6', E: '#EB6834' };
const TINTA: Record<Veredito, string> = {
  melhorou: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  igual: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  piorou: 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
};
const PONTO: Record<Veredito, string> = { melhorou: 'bg-emerald-500', igual: 'bg-slate-400', piorou: 'bg-amber-500' };

// A comparação de uma articulação em palavras: um quadro por lado (cada joelho) e o que mudou na diferença entre os lados.
export default function ComparacaoDosLados({ comp, c }: { comp: ComparacaoRegiao; c: Criterios }) {
  const u = comp.unidade;
  return (
    <div className="space-y-4">
      <ul className="space-y-1 text-sm">
        {comp.resumo.map((linha) => <li key={linha} className="flex gap-2"><span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />{linha}</li>)}
      </ul>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {comp.lados.map((lado) => (
          <Card key={lado.lado} className="p-4 space-y-3" aria-label={lado.titulo}>
            <p className="font-semibold text-sm flex items-center gap-2"><i className="h-3 w-3 rounded-sm" style={{ background: COR[lado.lado] }} />{lado.titulo}</p>
            {lado.musculos.map((m) => (
              <div key={m.slot} className="space-y-1">
                <p className="text-xs font-semibold text-muted-foreground">{m.musculo}</p>
                <div className="flex items-end justify-between gap-2">
                  <p className="text-2xl font-bold leading-none">{fmt(m.ultimo.valor, 1)} <span className="text-xs font-normal text-muted-foreground">{u}</span></p>
                  <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap', TINTA[m.veredito])}>{ROTULO_VEREDITO[m.veredito]} {pctTxt(m.pct)}</span>
                </div>
                <p className="text-xs text-muted-foreground">Era {fmt(m.primeiro.valor, 1)} {u} em {dataBR(m.primeiro.data)}.{m.melhor.id !== m.ultimo.id && m.melhor.valor > m.ultimo.valor ? ` Melhor resultado: ${fmt(m.melhor.valor, 1)} ${u} em ${dataBR(m.melhor.data)}.` : ''}</p>
              </div>
            ))}
          </Card>
        ))}
      </div>
      <div className="space-y-1.5">
        <p className="font-semibold text-sm">O que mudou</p>
        <ul className="space-y-1.5 text-sm">
          {comp.lados.flatMap((lado) => lado.musculos.map((m) => (
            <li key={m.slot} className="flex gap-2"><i aria-hidden className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', PONTO[m.veredito])} /><span>{lado.titulo} · {fraseDoMusculo(m, u, c)}</span></li>
          )))}
        </ul>
      </div>
      {comp.simetrias.length > 0 && (
        <div className="space-y-1.5">
          <p className="font-semibold text-sm">Diferença entre os lados</p>
          <ul className="space-y-1.5 text-sm">
            {comp.simetrias.map((s) => (
              <li key={s.grupo} className="flex gap-2"><i aria-hidden className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', PONTO[s.veredito])} /><span>{fraseDaSimetria(s, c)}</span></li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
