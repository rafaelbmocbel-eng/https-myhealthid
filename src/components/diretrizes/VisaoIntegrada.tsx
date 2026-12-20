import { useState } from 'react';
import { AlertTriangle, ChevronRight, Loader2 } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { useEquipeIntegrada } from '@/hooks/useEquipeIntegrada';
import type { KitDeDestaques } from '@/hooks/useEquipeIntegrada';
import type { PerfilProfissional } from '@/hooks/useLenteAtiva';
import { NOME_DA_AREA, NOME_DO_ASSUNTO, dataCurta } from '@/lib/equipe/visaoIntegrada';
import type { AreaProfissional, CoberturaDaArea, ItemDaEquipe } from '@/lib/equipe/visaoIntegrada';
import { ChipDaArea, LinhaDoItem } from '@/components/diretrizes/ItensDaEquipe';

const NOME_DA_PROFISSAO: Record<PerfilProfissional, string> = {
  fisioterapeuta: 'fisioterapeuta',
  terapeuta_ocupacional: 'terapeuta ocupacional',
  nutricionista: 'nutricionista',
  medico: 'médico',
  dentista: 'dentista',
  psicologo: 'psicólogo',
  educador_fisico: 'educador físico',
};

const ITENS_POR_ASSUNTO = 3;

function CartaoDaArea({ c, onAbrir }: { c: CoberturaDaArea; onAbrir?: (area: AreaProfissional) => void }) {
  const tem = c.quantos > 0;
  const conteudo = (
    <>
      <div className="flex items-center justify-between gap-2">
        <ChipDaArea area={c.area} />
        {tem && <span className="text-[11px] tabular-nums text-muted-foreground">{c.quantos} {c.quantos === 1 ? 'registro' : 'registros'}</span>}
      </div>
      <p className={cn('flex items-center justify-between gap-1 text-xs', tem ? 'text-foreground' : 'text-muted-foreground')}>
        <span>{tem ? `Último em ${dataCurta(c.ultimaData) || 'data não informada'}` : `Sem avaliação de ${NOME_DA_AREA[c.area]} ainda`}</span>
        {tem && onAbrir && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />}
      </p>
    </>
  );
  const classes = cn('flex flex-col gap-1 rounded-lg border px-3 py-2 text-left', tem ? 'border-border/60 bg-background' : 'border-dashed border-border bg-muted/30');
  return (
    <li>
      {tem && onAbrir ? (
        <button type="button" onClick={() => onAbrir(c.area)} aria-label={`Ver tudo de ${NOME_DA_AREA[c.area]}`} className={cn(classes, 'w-full transition-colors hover:bg-muted/40')}>
          {conteudo}
        </button>
      ) : (
        <div className={classes}>{conteudo}</div>
      )}
    </li>
  );
}

function GrupoDoAssunto({ titulo, itens, kit }: { titulo: string; itens: ItemDaEquipe[]; kit: KitDeDestaques }) {
  const [todos, setTodos] = useState(false);
  const mostrados = todos ? itens : itens.slice(0, ITENS_POR_ASSUNTO);
  return (
    <Card>
      <CardContent className="space-y-2 p-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-foreground">{titulo}</h4>
          {itens.length > 0 && <span className="text-[11px] tabular-nums text-muted-foreground">{itens.length}</span>}
        </div>
        {itens.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nada registrado ainda.</p>
        ) : (
          <ul className="space-y-1.5">
            {mostrados.map((i) => <LinhaDoItem key={i.id} item={i} kit={kit} />)}
          </ul>
        )}
        {itens.length > ITENS_POR_ASSUNTO && (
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
  // Leva à visão "por profissional" já na área escolhida. Sem ele, os cartões da área não são botões.
  onAbrirArea?: (area: AreaProfissional) => void;
}

export default function VisaoIntegrada({ pacienteId, onAbrirArea }: Props) {
  const equipe = useEquipeIntegrada(pacienteId);

  if (equipe.carregando) {
    return <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" /></div>;
  }

  if (equipe.erro) {
    return (
      <p role="alert" className="rounded-lg border border-border/60 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        Não consegui carregar a visão integrada agora. Tente de novo em instantes.
      </p>
    );
  }

  const { cobertura } = equipe;
  const profissao = equipe.perfil ? NOME_DA_PROFISSAO[equipe.perfil] : null;

  return (
    <section className="space-y-5">
      {equipe.falhas.length > 0 && (
        <p role="status" className="flex items-start gap-2 rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>Não consegui ler {equipe.falhas.join(', ')}. O restante está certo, mas pode faltar algo aqui.</span>
        </p>
      )}

      <div className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h3 className="text-sm font-semibold text-foreground">Quem já avaliou este cliente</h3>
          <span className="text-xs font-semibold tabular-nums text-muted-foreground">{cobertura.comRegistro} de {cobertura.areas.length} áreas</span>
        </div>
        <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
          {cobertura.areas.map((c) => <CartaoDaArea key={c.area} c={c} onAbrir={onAbrirArea} />)}
        </ul>
      </div>

      <div className="space-y-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">{profissao ? `Para você, ${profissao}` : 'Do restante da equipe'}</h3>
          <p className="text-xs text-muted-foreground">O que outras áreas registraram e pode mudar a sua conduta.</p>
        </div>
        {equipe.paraVoce.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            Nenhuma outra área registrou algo que mude a sua conduta ainda.
          </p>
        ) : (
          <ul className="grid grid-cols-1 gap-1.5 md:grid-cols-2">
            {equipe.paraVoce.map((i) => <LinhaDoItem key={i.id} item={i} kit={equipe.kitDeDestaques} />)}
          </ul>
        )}
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-foreground">Por assunto</h3>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {equipe.porAssunto.map((g) => <GrupoDoAssunto key={g.assunto} titulo={NOME_DO_ASSUNTO[g.assunto]} itens={g.itens} kit={equipe.kitDeDestaques} />)}
        </div>
      </div>

      <p className="text-[11px] text-muted-foreground">
        Aqui aparece o que cada profissional já liberou; os seus rascunhos aparecem só para você.
        {equipe.emEquipe && ' O que os colegas da clínica registraram aparece depois que o cliente aceita o atendimento em equipe.'}
      </p>
    </section>
  );
}
