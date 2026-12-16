import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { REGIOES, dataBR } from '@/lib/dinamometria/analise';
import { PERIODOS, datasInvertidas, examesDoPeriodo, type FiltroPeriodo, type PeriodoId } from '@/lib/dinamometria/comparacao';

export interface ExameParaEscolher { id: string; data: string; regioes: string[] }

// Escolha dos exames que entram na comparação: um período (ou todos) e, dentro dele, marcar e desmarcar cada exame.
export default function SeletorDeExames({ exames, filtro, onChange, hoje, rodape }: {
  exames: ExameParaEscolher[];
  filtro: FiltroPeriodo;
  onChange: (f: FiltroPeriodo) => void;
  hoje?: Date;
  rodape?: ReactNode;
}) {
  const noPeriodo = examesDoPeriodo(exames, filtro, hoje);
  const marcados = noPeriodo.filter((e) => !filtro.fora.includes(e.id));
  const invertidas = datasInvertidas(filtro);
  const trocarPeriodo = (periodo: PeriodoId) => onChange({ ...filtro, periodo, fora: [] });
  const alternar = (id: string, marcar: boolean) => onChange({ ...filtro, fora: marcar ? filtro.fora.filter((x) => x !== id) : [...filtro.fora, id] });

  return (
    <Card className="p-4 space-y-3">
      <div>
        <p className="font-semibold text-sm">Quais exames comparar?</p>
        <p className="text-xs text-muted-foreground">Escolha o período e, se quiser, tire algum exame da comparação. Os gráficos, a tabela e o laudo abaixo usam só os exames marcados.</p>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Período">
        {PERIODOS.map((p) => (
          <button key={p.id} type="button" aria-pressed={p.id === filtro.periodo} onClick={() => trocarPeriodo(p.id)}
            className={cn('rounded-full border px-3 py-1 text-sm', p.id === filtro.periodo ? 'border-primary bg-primary/10 font-medium' : 'border-border text-muted-foreground hover:bg-muted')}>
            {p.rotulo}
          </button>
        ))}
      </div>
      {filtro.periodo === 'datas' && (
        <div className="grid grid-cols-2 gap-3 max-w-md">
          <div className="space-y-1">
            <Label htmlFor="dinamometria-de" className="text-xs">De</Label>
            <Input id="dinamometria-de" type="date" value={filtro.de} max={filtro.ate || undefined} onChange={(e) => onChange({ ...filtro, de: e.target.value, fora: [] })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="dinamometria-ate" className="text-xs">Até</Label>
            <Input id="dinamometria-ate" type="date" value={filtro.ate} min={filtro.de || undefined} onChange={(e) => onChange({ ...filtro, ate: e.target.value, fora: [] })} />
          </div>
        </div>
      )}
      {invertidas && <p role="alert" className="text-xs text-destructive">A data de início é depois da data de fim. Ajuste as datas para ver os exames.</p>}
      {!invertidas && !noPeriodo.length && <p className="text-sm text-muted-foreground">Nenhum exame neste período.</p>}
      {noPeriodo.length > 0 && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground" aria-live="polite">{marcados.length} de {noPeriodo.length} {noPeriodo.length === 1 ? 'exame marcado' : 'exames marcados'}</p>
            <div className="flex gap-1.5">
              <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => onChange({ ...filtro, fora: [] })} disabled={!filtro.fora.length}>Marcar todos</Button>
              <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => onChange({ ...filtro, fora: noPeriodo.map((e) => e.id) })} disabled={!marcados.length}>Desmarcar todos</Button>
            </div>
          </div>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-72 overflow-y-auto">
            {noPeriodo.map((e) => {
              const marcado = !filtro.fora.includes(e.id);
              return (
                <li key={e.id}>
                  <label className={cn('flex items-center gap-2.5 rounded-lg border px-3 py-2 text-sm cursor-pointer', marcado ? 'border-primary/40 bg-primary/5' : 'border-border text-muted-foreground')}>
                    <Checkbox checked={marcado} onCheckedChange={(v) => alternar(e.id, v === true)} aria-label={`Exame de ${dataBR(e.data)}`} />
                    <span className="font-medium text-foreground">{dataBR(e.data)}</span>
                    <span className="truncate">{e.regioes.map((r) => REGIOES[r]?.l ?? r).join(', ')}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {rodape && <div className="border-t border-border/60 pt-3">{rodape}</div>}
    </Card>
  );
}
