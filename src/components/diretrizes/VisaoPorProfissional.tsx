import { useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { useEquipeIntegrada } from '@/hooks/useEquipeIntegrada';
import type { KitDeDestaques } from '@/hooks/useEquipeIntegrada';
import { AREAS_PROFISSIONAIS, NOME_DA_AREA, NOME_DO_GRUPO, areaInicial, dataCurta, registrosDaArea } from '@/lib/equipe/visaoIntegrada';
import type { AreaProfissional, GrupoDeRegistro, ItemDaEquipe } from '@/lib/equipe/visaoIntegrada';
import { LinhaDoItem } from '@/components/diretrizes/ItensDaEquipe';

const ITENS_POR_GRUPO = 5;

function Grupo({ grupo, itens, kit }: { grupo: GrupoDeRegistro; itens: ItemDaEquipe[]; kit: KitDeDestaques }) {
  const [todos, setTodos] = useState(false);
  const mostrados = todos ? itens : itens.slice(0, ITENS_POR_GRUPO);
  return (
    <Card>
      <CardContent className="space-y-2 p-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-foreground">{NOME_DO_GRUPO[grupo]}</h4>
          <span className="text-[11px] tabular-nums text-muted-foreground">{itens.length}</span>
        </div>
        <ul className="space-y-1.5">
          {mostrados.map((i) => <LinhaDoItem key={i.id} item={i} mostrarArea={false} kit={kit} />)}
        </ul>
        {itens.length > ITENS_POR_GRUPO && (
          <button type="button" onClick={() => setTodos((v) => !v)} className="text-[11px] font-semibold text-primary hover:underline">
            {todos ? 'Mostrar menos' : `Ver todos (${itens.length})`}
          </button>
        )}
      </CardContent>
    </Card>
  );
}

interface Props {
  pacienteId: string;
  // Área escolhida (guardada por quem hospeda a visão, para a visão integrada poder abrir direto numa área).
  area: AreaProfissional | null;
  onMudarArea: (area: AreaProfissional) => void;
}

export default function VisaoPorProfissional({ pacienteId, area, onMudarArea }: Props) {
  const equipe = useEquipeIntegrada(pacienteId);

  if (equipe.carregando) {
    return <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" /></div>;
  }

  if (equipe.erro) {
    return (
      <p role="alert" className="rounded-lg border border-border/60 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        Não consegui carregar os registros agora. Tente de novo em instantes.
      </p>
    );
  }

  const escolhida = area ?? areaInicial(equipe.perfil, equipe.cobertura.areas);
  const registros = registrosDaArea(equipe.visiveis, escolhida);

  return (
    <section className="space-y-3">
      {equipe.falhas.length > 0 && (
        <p role="status" className="flex items-start gap-2 rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>Não consegui ler {equipe.falhas.join(', ')}. O restante está certo, mas pode faltar algo aqui.</span>
        </p>
      )}

      <div role="group" aria-label="Escolher a área" className="flex flex-wrap gap-1.5">
        {AREAS_PROFISSIONAIS.map((a) => {
          const quantos = equipe.cobertura.areas.find((c) => c.area === a)?.quantos ?? 0;
          const ativa = a === escolhida;
          return (
            <button
              key={a}
              type="button"
              aria-pressed={ativa}
              onClick={() => onMudarArea(a)}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors',
                ativa ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-foreground hover:bg-muted/40',
                !ativa && quantos === 0 && 'border-dashed text-muted-foreground',
              )}
            >
              {NOME_DA_AREA[a]}
              <span className={cn('tabular-nums', ativa ? 'text-primary-foreground/80' : 'text-muted-foreground')}>{quantos}</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-sm font-semibold text-foreground">{NOME_DA_AREA[escolhida]}</h3>
        {registros.total > 0 && (
          <span className="text-xs tabular-nums text-muted-foreground">
            {registros.total} {registros.total === 1 ? 'registro' : 'registros'} · último em {dataCurta(registros.ultimaData) || 'data não informada'}
          </span>
        )}
      </div>

      {registros.total === 0 ? (
        <p className="rounded-lg border border-dashed border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
          Sem avaliação de {NOME_DA_AREA[escolhida]} ainda. Quando alguém registrar e liberar, aparece aqui.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {registros.grupos.map((g) => <Grupo key={g.grupo} grupo={g.grupo} itens={g.itens} kit={equipe.kitDeDestaques} />)}
        </div>
      )}
    </section>
  );
}
