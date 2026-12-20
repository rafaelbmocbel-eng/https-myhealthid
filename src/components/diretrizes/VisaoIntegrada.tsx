import { useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { useEquipeIntegrada } from '@/hooks/useEquipeIntegrada';
import type { PerfilProfissional } from '@/hooks/useLenteAtiva';
import {
  NOME_DA_AREA, NOME_DO_ASSUNTO, ROTULO_DA_AREA, dataCurta,
} from '@/lib/equipe/visaoIntegrada';
import type { AreaEquipe, CoberturaDaArea, ItemDaEquipe } from '@/lib/equipe/visaoIntegrada';

const COR_DA_AREA: Record<AreaEquipe, string> = {
  fisioterapia: 'bg-teal-100 text-teal-900 dark:bg-teal-950/60 dark:text-teal-200',
  nutricao: 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200',
  medicina: 'bg-blue-100 text-blue-900 dark:bg-blue-950/60 dark:text-blue-200',
  odontologia: 'bg-violet-100 text-violet-900 dark:bg-violet-950/60 dark:text-violet-200',
  psicologia: 'bg-pink-100 text-pink-900 dark:bg-pink-950/60 dark:text-pink-200',
  educacao_fisica: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
  cliente: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
};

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

function ChipDaArea({ area }: { area: AreaEquipe }) {
  return (
    <span className={cn('inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[10px] font-semibold leading-none', COR_DA_AREA[area])}>
      {ROTULO_DA_AREA[area]}
    </span>
  );
}

function LinhaDoItem({ item }: { item: ItemDaEquipe }) {
  const [aberto, setAberto] = useState(false);
  const longo = item.texto.length > 110;
  const data = dataCurta(item.data);
  return (
    <li className="flex flex-col gap-1 rounded-lg border border-border/60 bg-background px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <ChipDaArea area={item.area} />
        <span className="min-w-0 flex-1 text-xs font-semibold text-foreground">{item.titulo}</span>
        {!item.liberado && (
          <span className="shrink-0 rounded-full border border-dashed border-border px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">Rascunho seu</span>
        )}
        {data && <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{data}</span>}
      </div>
      {item.texto !== item.titulo && (
        <p className={cn('text-xs text-muted-foreground', longo && !aberto && 'line-clamp-2')}>{item.texto}</p>
      )}
      {longo && item.texto !== item.titulo && (
        <button type="button" onClick={() => setAberto((v) => !v)} className="self-start text-[11px] font-semibold text-primary hover:underline">
          {aberto ? 'Ver menos' : 'Ver mais'}
        </button>
      )}
    </li>
  );
}

function CartaoDaArea({ c }: { c: CoberturaDaArea }) {
  const tem = c.quantos > 0;
  return (
    <li className={cn('flex flex-col gap-1 rounded-lg border px-3 py-2', tem ? 'border-border/60 bg-background' : 'border-dashed border-border bg-muted/30')}>
      <div className="flex items-center justify-between gap-2">
        <ChipDaArea area={c.area} />
        {tem && <span className="text-[11px] tabular-nums text-muted-foreground">{c.quantos} {c.quantos === 1 ? 'registro' : 'registros'}</span>}
      </div>
      <p className={cn('text-xs', tem ? 'text-foreground' : 'text-muted-foreground')}>
        {tem ? `Último em ${dataCurta(c.ultimaData) || 'data não informada'}` : `Sem avaliação de ${NOME_DA_AREA[c.area]} ainda`}
      </p>
    </li>
  );
}

function GrupoDoAssunto({ titulo, itens }: { titulo: string; itens: ItemDaEquipe[] }) {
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
            {mostrados.map((i) => <LinhaDoItem key={i.id} item={i} />)}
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
}

export default function VisaoIntegrada({ pacienteId }: Props) {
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
          {cobertura.areas.map((c) => <CartaoDaArea key={c.area} c={c} />)}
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
            {equipe.paraVoce.map((i) => <LinhaDoItem key={i.id} item={i} />)}
          </ul>
        )}
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-foreground">Por assunto</h3>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {equipe.porAssunto.map((g) => <GrupoDoAssunto key={g.assunto} titulo={NOME_DO_ASSUNTO[g.assunto]} itens={g.itens} />)}
        </div>
      </div>

      <p className="text-[11px] text-muted-foreground">
        Aqui aparece o que cada profissional já liberou; os seus rascunhos aparecem só para você.
        {equipe.emEquipe && ' O que os colegas da clínica registraram aparece depois que o cliente aceita o atendimento em equipe.'}
      </p>
    </section>
  );
}
