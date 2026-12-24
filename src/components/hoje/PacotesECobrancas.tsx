import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import CobrancaAoConcluir from '@/components/cobranca/CobrancaAoConcluir';
import RenovacaoDialog, { type AlvoDaRenovacao } from '@/components/cobranca/RenovacaoDialog';
import { useDispensarAviso, usePacotesECobrancas } from '@/hooks/useCobranca';
import {
  cartaoDoAviso, contarPorTipo, DIAS_DO_JA_VI, filtrarAvisos, nomeDoItem, ORDEM_DOS_FILTROS, resumoDosAvisos,
  ROTULO_DO_FILTRO, type FiltroDosAvisos, type ItemDoAviso, type TipoDoAviso,
} from '@/lib/cobranca';
import { cn } from '@/lib/utils';

const CARTOES_VISIVEIS = 5;

const COR_DO_CHIP: Record<TipoDoAviso, string> = {
  acabando: 'bg-warning/15 text-amber-900 dark:text-amber-200',
  vencido: 'bg-destructive/10 text-destructive',
  sem_cobranca: 'bg-primary/10 text-primary',
};

function alvoDaRenovacao(i: ItemDoAviso): AlvoDaRenovacao {
  return {
    pacienteId: i.paciente_id,
    cliente: nomeDoItem(i),
    telefone: i.telefone,
    restantes: i.restantes ?? 0,
    total: i.total,
    vencido: i.tipo === 'vencido',
    ultimoPacote: i.pacote_nome,
  };
}

/** Bloco da tela Hoje: pacotes acabando, pacotes vencidos e sessões concluídas sem cobrança registrada. */
export default function PacotesECobrancas() {
  const { data, isLoading, isError, refetch } = usePacotesECobrancas();
  const dispensar = useDispensarAviso();
  const [filtro, setFiltro] = useState<FiltroDosAvisos>('todos');
  const [verTodos, setVerTodos] = useState(false);
  const [renovar, setRenovar] = useState<AlvoDaRenovacao | null>(null);
  const [registrando, setRegistrando] = useState<ItemDoAviso | null>(null);

  const itens = useMemo(() => data?.itens ?? [], [data]);
  const contagem = useMemo(() => contarPorTipo(itens), [itens]);
  const filtrados = useMemo(() => filtrarAvisos(itens, filtro), [itens, filtro]);
  const mostrados = verTodos ? filtrados : filtrados.slice(0, CARTOES_VISIVEIS);
  const clinicaToda = data?.clinica_toda ?? false;

  if (isLoading) {
    return <Skeleton className="h-24 w-full rounded-2xl shrink-0" />;
  }

  if (isError) {
    return (
      <section aria-label="Pacotes e cobranças" className="shrink-0 rounded-2xl border border-border/40 bg-card px-4 py-3 flex flex-wrap items-center gap-3 text-sm">
        <span className="text-muted-foreground">Não consegui montar a lista de pacotes e cobranças agora.</span>
        <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => refetch()}>Tentar de novo</Button>
      </section>
    );
  }

  if (itens.length === 0) return null;

  const chips: { id: FiltroDosAvisos; n: number }[] = [
    { id: 'todos', n: itens.length },
    ...ORDEM_DOS_FILTROS.map(t => ({ id: t as FiltroDosAvisos, n: contagem[t] })),
  ];

  return (
    <section aria-labelledby="pacotes-cobrancas-titulo" className="shrink-0 flex flex-col gap-3">
      <header className="flex flex-col gap-1">
        <h2 id="pacotes-cobrancas-titulo" className="text-lg sm:text-xl font-bold leading-tight text-foreground">
          Pacotes e cobranças
        </h2>
        <p className="text-sm text-muted-foreground max-w-[68ch]">
          <strong className="text-foreground">{resumoDosAvisos(itens)}.</strong>{' '}
          Renovar na hora certa mantém o cliente em tratamento. Registrar a cobrança mantém o caixa certo.
        </p>
        <p className="text-xs text-muted-foreground">
          {clinicaToda ? 'Você vê a clínica toda.' : 'Você vê os seus clientes. Administrador e recepção veem a clínica toda.'}
        </p>
      </header>

      <div className="flex gap-2 overflow-x-auto sm:flex-wrap sm:overflow-visible -mx-3 px-3 sm:mx-0 sm:px-0 pb-1" role="group" aria-label="Filtrar pacotes e cobranças">
        {chips.map(c => (
          <button
            key={c.id}
            type="button"
            aria-pressed={filtro === c.id}
            onClick={() => { setFiltro(c.id); setVerTodos(false); }}
            className={cn(
              'min-h-11 px-4 shrink-0 rounded-full border text-sm font-semibold inline-flex items-center gap-2 transition-colors',
              filtro === c.id ? 'bg-primary text-primary-foreground border-primary' : 'bg-card text-primary border-border hover:bg-primary/5',
            )}
          >
            {ROTULO_DO_FILTRO[c.id]}
            <span className="tabular-nums font-medium">{c.n}</span>
          </button>
        ))}
      </div>

      {filtrados.length === 0 && (
        <div className="rounded-2xl border border-dashed border-border bg-card px-4 py-5 text-center text-sm text-muted-foreground">
          Nada neste filtro agora.
        </div>
      )}

      <ul className="flex flex-col gap-3">
        {mostrados.map(item => {
          const c = cartaoDoAviso(item, clinicaToda);
          const abrir = () => {
            if (c.acao === 'registrar') setRegistrando(item);
            else setRenovar(alvoDaRenovacao(item));
          };
          return (
            <li key={c.chave} className="rounded-2xl border border-border bg-card p-4 sm:px-6 sm:py-5 flex flex-wrap items-start gap-4">
              <div aria-hidden className="h-11 w-11 shrink-0 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-sm">
                {c.iniciais}
              </div>
              <div className="flex-1 basis-64 min-w-0 flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-base font-bold text-foreground">{c.nome}</span>
                  <span className={cn('inline-flex items-center min-h-6 px-2.5 rounded-full text-xs font-semibold', COR_DO_CHIP[c.tipo])}>
                    {c.chip}
                  </span>
                </div>
                <div className="text-sm font-semibold text-primary">{c.titulo}</div>
                <p className="text-sm leading-relaxed text-muted-foreground max-w-[68ch] [text-wrap:pretty]">{c.texto}</p>
                {c.tags.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-1">
                    {c.tags.map(t => (
                      <span key={t} className="inline-flex items-center min-h-7 px-2.5 rounded-lg bg-muted text-xs font-medium text-foreground/80">{t}</span>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:self-center w-full sm:w-auto">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 flex-1 sm:flex-none"
                  aria-label={`Já vi: ${c.nome}`}
                  disabled={dispensar.isPending}
                  onClick={() => dispensar.mutate({ tipo: item.tipo === 'sem_cobranca' ? 'sessao' : 'pacote', id: item.alvo })}
                >
                  Já vi
                </Button>
                <Button type="button" className="min-h-11 flex-1 sm:flex-none" aria-label={`${c.rotuloDaAcao}: ${c.nome}`} onClick={abrir}>
                  {c.rotuloDaAcao}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>

      {filtrados.length > CARTOES_VISIVEIS && !verTodos && (
        <Button type="button" variant="outline" className="min-h-11 self-start" onClick={() => setVerTodos(true)}>
          Ver todos ({filtrados.length})
        </Button>
      )}
      {verTodos && filtrados.length > CARTOES_VISIVEIS && (
        <Button type="button" variant="ghost" className="min-h-11 self-start" onClick={() => setVerTodos(false)}>
          Mostrar só os {CARTOES_VISIVEIS} primeiros
        </Button>
      )}

      {dispensar.isError && (
        <p role="alert" className="text-sm text-destructive">Não consegui guardar o "Já vi". Tente de novo.</p>
      )}
      <p className="text-xs text-muted-foreground">“Já vi” esconde o aviso por {DIAS_DO_JA_VI} dias, como no painel de atenção.</p>

      <RenovacaoDialog alvo={renovar} onFechar={() => setRenovar(null)} />
      <CobrancaAoConcluir
        agendamentoId={registrando?.agendamento_id ?? null}
        pacienteId={registrando?.paciente_id ?? null}
        telefone={registrando?.telefone ?? null}
        onFechar={() => setRegistrando(null)}
      />
    </section>
  );
}
