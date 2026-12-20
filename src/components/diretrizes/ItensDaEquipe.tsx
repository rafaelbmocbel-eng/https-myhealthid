import { useState } from 'react';
import { Star } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { KitDeDestaques } from '@/hooks/useEquipeIntegrada';
import { AREAS_PROFISSIONAIS, NOME_DA_AREA, ROTULO_DA_AREA, areasSugeridas, dataCurta, podeDestacar } from '@/lib/equipe/visaoIntegrada';
import type { AreaEquipe, AreaProfissional, ItemDaEquipe } from '@/lib/equipe/visaoIntegrada';

// Peças que as visões da aba Diretrizes dividem: a etiqueta da área e a linha de um registro.
const COR_DA_AREA: Record<AreaEquipe, string> = {
  fisioterapia: 'bg-teal-100 text-teal-900 dark:bg-teal-950/60 dark:text-teal-200',
  nutricao: 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200',
  medicina: 'bg-blue-100 text-blue-900 dark:bg-blue-950/60 dark:text-blue-200',
  odontologia: 'bg-violet-100 text-violet-900 dark:bg-violet-950/60 dark:text-violet-200',
  psicologia: 'bg-pink-100 text-pink-900 dark:bg-pink-950/60 dark:text-pink-200',
  educacao_fisica: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
  cliente: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
};

export function ChipDaArea({ area }: { area: AreaEquipe }) {
  return (
    <span className={cn('inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[10px] font-semibold leading-none', COR_DA_AREA[area])}>
      {ROTULO_DA_AREA[area]}
    </span>
  );
}

interface LinhaProps {
  item: ItemDaEquipe;
  // A etiqueta da área é redundante quando a tela já é de uma área só.
  mostrarArea?: boolean;
  // Sem ele a linha só mostra o registro; com ele mostra o destaque e deixa o autor marcar.
  kit?: KitDeDestaques;
}

export function LinhaDoItem({ item, mostrarArea = true, kit }: LinhaProps) {
  const [aberto, setAberto] = useState(false);
  const [editando, setEditando] = useState(false);
  const [escolhidas, setEscolhidas] = useState<AreaProfissional[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [falhou, setFalhou] = useState(false);

  const repetido = item.texto === item.titulo;
  const longo = !repetido && item.texto.length > 110;
  const data = dataCurta(item.data);

  const destaque = kit?.destaques.get(item.id);
  // Só o autor marca o que escreveu e já liberou; a marcação de outra pessoa ele não mexe.
  const meuKit = kit && podeDestacar(item, kit.visualizadorId) && (!destaque || destaque.marcadoPor === kit.visualizadorId) ? kit : null;
  const opcoes = AREAS_PROFISSIONAIS.filter((a) => a !== item.area);

  const abrirEdicao = () => {
    setEscolhidas(destaque ? destaque.areas.filter((a) => opcoes.includes(a)) : areasSugeridas(item));
    setFalhou(false);
    setEditando(true);
  };

  const alternar = (area: AreaProfissional) => {
    setEscolhidas((atuais) => (atuais.includes(area) ? atuais.filter((a) => a !== area) : [...atuais, area]));
  };

  const executar = async (acao: () => Promise<void>) => {
    setSalvando(true);
    setFalhou(false);
    try {
      await acao();
      setEditando(false);
    } catch {
      // O motivo já foi para o banco/rede; a pessoa só precisa saber que não gravou e pode tentar de novo.
      setFalhou(true);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <li className="flex flex-col gap-1 rounded-lg border border-border/60 bg-background px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {mostrarArea && <ChipDaArea area={item.area} />}
        <span className="min-w-0 flex-1 text-xs font-semibold text-foreground">{item.titulo}</span>
        {!item.liberado && (
          <span className="shrink-0 rounded-full border border-dashed border-border px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">Rascunho seu</span>
        )}
        {data && <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{data}</span>}
      </div>
      {!repetido && <p className={cn('text-xs text-muted-foreground', longo && !aberto && 'line-clamp-2')}>{item.texto}</p>}
      {longo && (
        <button type="button" onClick={() => setAberto((v) => !v)} className="self-start text-[11px] font-semibold text-primary hover:underline">
          {aberto ? 'Ver menos' : 'Ver mais'}
        </button>
      )}

      {destaque && (
        <p className="flex items-center gap-1 text-[11px] font-semibold text-primary">
          <Star className="h-3 w-3 shrink-0" aria-hidden />
          <span>{`Importante para ${destaque.areas.map((a) => ROTULO_DA_AREA[a]).join(', ')}`}</span>
        </p>
      )}

      {meuKit && !editando && (
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          <button type="button" onClick={abrirEdicao} disabled={salvando} className="text-[11px] font-semibold text-primary hover:underline">
            {destaque ? 'Editar destaque' : 'Destacar para outras áreas'}
          </button>
          {destaque && (
            <button
              type="button"
              disabled={salvando}
              onClick={() => executar(() => meuKit.remover(item))}
              className="text-[11px] font-semibold text-muted-foreground hover:underline"
            >
              Tirar destaque
            </button>
          )}
        </div>
      )}

      {meuKit && editando && (
        <fieldset className="space-y-2 rounded-md border border-border/60 bg-muted/30 p-2">
          <legend className="px-1 text-[11px] font-semibold text-foreground">Importante para quais áreas?</legend>
          <p className="text-[11px] text-muted-foreground">
            {destaque
              ? 'Você decide quem deve ver este registro com prioridade.'
              : 'Deixei marcadas as áreas que costumam precisar deste tipo de registro. Você decide.'}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {opcoes.map((a) => {
              const marcada = escolhidas.includes(a);
              return (
                <button
                  key={a}
                  type="button"
                  aria-pressed={marcada}
                  onClick={() => alternar(a)}
                  className={cn(
                    'inline-flex h-7 items-center rounded-full border px-2.5 text-[11px] font-semibold transition-colors',
                    marcada ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-foreground hover:bg-muted/40',
                  )}
                >
                  {NOME_DA_AREA[a]}
                </button>
              );
            })}
          </div>
          {escolhidas.length === 0 && <p className="text-[11px] text-muted-foreground">Marque ao menos uma área.</p>}
          {!meuKit.emEquipe && (
            <p className="text-[11px] text-muted-foreground">Hoje você é o único profissional da clínica: a marcação passa a valer quando outro profissional entrar.</p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={salvando || escolhidas.length === 0}
              onClick={() => executar(() => meuKit.salvar(item, AREAS_PROFISSIONAIS.filter((a) => escolhidas.includes(a))))}
              className="inline-flex h-7 items-center rounded-md bg-primary px-3 text-[11px] font-semibold text-primary-foreground disabled:opacity-50"
            >
              {salvando ? 'Salvando…' : 'Salvar'}
            </button>
            <button
              type="button"
              disabled={salvando}
              onClick={() => setEditando(false)}
              className="inline-flex h-7 items-center rounded-md border border-border px-3 text-[11px] font-semibold text-foreground disabled:opacity-50"
            >
              Cancelar
            </button>
          </div>
        </fieldset>
      )}

      {falhou && (
        <p role="alert" className="text-[11px] text-destructive">Não consegui gravar o destaque agora. Tente de novo.</p>
      )}
    </li>
  );
}
