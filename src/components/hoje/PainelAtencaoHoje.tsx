import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CalendarX, CheckCircle2, Clock, Minus, TrendingDown, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useAtencaoHoje } from '@/hooks/useAtencaoHoje';
import {
  LIMITES_ATENCAO,
  ORDEM_DOS_FILTROS,
  ROTULO_DO_FILTRO,
  ROTULO_DO_PRAZO,
  type ClienteEmAtencao,
  type MotivoAtencao,
  type PrazoAtencao,
} from '@/lib/atencaoHoje';
import { cn } from '@/lib/utils';

const ICONE_DO_MOTIVO: Record<MotivoAtencao, LucideIcon> = {
  alerta: AlertTriangle,
  piorou: TrendingDown,
  faltou: CalendarX,
  sem: Clock,
  parou: Minus,
};

const COR_DO_PRAZO: Record<PrazoAtencao, string> = {
  hoje: 'bg-destructive/10 text-destructive',
  semana: 'bg-warning/15 text-amber-900 dark:text-amber-200',
  acompanhar: 'bg-primary/10 text-primary',
};

type Filtro = 'todos' | MotivoAtencao;

function rotaDoCliente(c: ClienteEmAtencao): string {
  if (c.acao === 'remarcar') return `/agenda?novo=1&paciente=${c.pacienteId}`;
  const olhaOMyID = c.principal.tipo === 'alerta' || c.principal.tipo === 'piorou' || c.principal.tipo === 'parou';
  return olhaOMyID ? `/pacientes/${c.pacienteId}?tab=identidade&sub=myid` : `/pacientes/${c.pacienteId}`;
}

function pluralClientes(n: number): string {
  return n === 1 ? 'cliente' : 'clientes';
}

export default function PainelAtencaoHoje() {
  const navigate = useNavigate();
  const {
    carregando, erro, tentarDeNovo, totalAtivos, visiveis, escondidos,
    dispensar, dispensando, erroAoDispensar, desfazerTodos, desfazendo,
  } = useAtencaoHoje();
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [verTodos, setVerTodos] = useState(false);
  const [regrasAbertas, setRegrasAbertas] = useState(false);

  const contagem = useMemo(() => {
    const por: Record<MotivoAtencao, number> = { alerta: 0, piorou: 0, faltou: 0, sem: 0, parou: 0 };
    for (const c of visiveis) {
      for (const m of c.motivos) por[m.tipo] += 1;
    }
    return por;
  }, [visiveis]);

  const filtrados = useMemo(
    () => (filtro === 'todos' ? visiveis : visiveis.filter(c => c.motivos.some(m => m.tipo === filtro))),
    [visiveis, filtro],
  );
  const mostrados = verTodos ? filtrados : filtrados.slice(0, LIMITES_ATENCAO.cartoesVisiveis);
  const escondidosPorLimite = filtrados.length - mostrados.length;

  if (carregando) {
    return (
      <section aria-label="Quem precisa de atenção hoje" className="shrink-0">
        <Skeleton className="h-24 w-full rounded-2xl" />
      </section>
    );
  }

  if (erro) {
    return (
      <section aria-label="Quem precisa de atenção hoje" className="shrink-0 rounded-2xl border border-border/40 bg-card px-4 py-3 flex flex-wrap items-center gap-3 text-sm">
        <span className="text-muted-foreground">Não consegui montar a lista de quem precisa de atenção agora.</span>
        <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={tentarDeNovo}>Tentar de novo</Button>
      </section>
    );
  }

  const chips: { id: Filtro; rotulo: string; n: number }[] = [
    { id: 'todos', rotulo: 'Todos', n: visiveis.length },
    ...ORDEM_DOS_FILTROS.map(tipo => ({ id: tipo as Filtro, rotulo: ROTULO_DO_FILTRO[tipo], n: contagem[tipo] })),
  ];

  const vazio = visiveis.length === 0;
  const resumo = `${visiveis.length} de ${totalAtivos} ${pluralClientes(totalAtivos)} ativos.`;

  const linkDasRegras = (
    <Button type="button" variant="link" className="min-h-11 px-1 font-semibold underline" onClick={() => setRegrasAbertas(true)}>
      Como a lista é montada
    </Button>
  );
  const linkDosSumidos = (
    <Button type="button" variant="link" className="min-h-11 px-1 font-semibold underline" onClick={() => navigate('/clientes-que-sumiram')}>
      Clientes que sumiram
    </Button>
  );
  const linhaDosEscondidos = escondidos.length > 0 && (
    <>
      <span>
        {escondidos.length} {pluralClientes(escondidos.length)} {escondidos.length === 1 ? 'escondido' : 'escondidos'} por {LIMITES_ATENCAO.diasDispensa} dias.
      </span>
      <Button type="button" variant="link" className="min-h-11 px-1 underline" disabled={desfazendo} onClick={desfazerTodos}>
        Desfazer
      </Button>
    </>
  );

  return (
    <section aria-labelledby="atencao-hoje-titulo" className="shrink-0 flex flex-col gap-3">
      {vazio ? (
        <div className="rounded-2xl border border-border/40 bg-card px-4 py-1 flex flex-wrap items-center gap-x-3 gap-y-0 text-sm text-muted-foreground" aria-live="polite">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-primary" aria-hidden />
          <h2 id="atencao-hoje-titulo" className="font-semibold text-foreground">Quem precisa de atenção hoje</h2>
          <span>Ninguém precisa de atenção agora.</span>
          <span className="ml-auto flex flex-wrap items-center gap-x-3">
            {linhaDosEscondidos}
            {linkDosSumidos}
            {linkDasRegras}
          </span>
        </div>
      ) : (
        <header className="flex flex-col gap-1">
          <h2 id="atencao-hoje-titulo" className="text-lg sm:text-xl font-bold leading-tight text-foreground">
            Quem precisa de atenção hoje
          </h2>
          <p className="text-sm text-muted-foreground max-w-[64ch]">
            <strong className="text-foreground">{resumo}</strong>{' '}
            A lista organiza o que o cliente respondeu e o que aconteceu na agenda. Quem decide a conduta é você.
          </p>
        </header>
      )}

      {visiveis.length > 0 && (
        <div className="flex gap-2 overflow-x-auto sm:flex-wrap sm:overflow-visible -mx-3 px-3 sm:mx-0 sm:px-0 pb-1" role="group" aria-label="Filtrar por motivo">
          {chips.map(c => (
            <button
              key={c.id}
              type="button"
              aria-pressed={filtro === c.id}
              onClick={() => { setFiltro(c.id); setVerTodos(false); }}
              className={cn(
                'min-h-11 px-4 shrink-0 rounded-full border text-sm font-semibold inline-flex items-center gap-2 transition-colors',
                filtro === c.id
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-card text-primary border-border hover:bg-primary/5',
              )}
            >
              {c.rotulo}
              <span className="tabular-nums font-medium">{c.n}</span>
            </button>
          ))}
        </div>
      )}

      {visiveis.length > 0 && filtrados.length === 0 && (
        <div className="rounded-2xl border border-dashed border-border bg-card px-4 py-5 text-center text-sm text-muted-foreground">
          Ninguém com esse motivo agora.
        </div>
      )}

      {mostrados.length > 0 && (
        <ul className="flex flex-col gap-3">
          {mostrados.map(c => {
            const Icone = ICONE_DO_MOTIVO[c.principal.tipo];
            return (
              <li key={c.pacienteId} className="rounded-2xl border border-border bg-card p-4 sm:px-6 sm:py-5 flex flex-wrap items-start gap-4">
                <div aria-hidden className="h-11 w-11 shrink-0 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-sm">
                  {c.iniciais}
                </div>
                <div className="flex-1 basis-64 min-w-0 flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-base font-bold text-foreground">{c.nome}</span>
                    <span className={cn('inline-flex items-center min-h-6 px-2.5 rounded-full text-xs font-semibold', COR_DO_PRAZO[c.prazo])}>
                      {ROTULO_DO_PRAZO[c.prazo]}
                    </span>
                  </div>
                  <div className="flex items-start gap-2 text-sm font-semibold text-primary">
                    <Icone className="h-4 w-4 shrink-0 mt-0.5" aria-hidden />
                    <span>{c.principal.titulo}</span>
                  </div>
                  <p className="text-sm leading-relaxed text-muted-foreground max-w-[68ch] [text-wrap:pretty]">
                    {c.principal.detalhe}
                  </p>
                  {c.meta.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-1">
                      {c.meta.map(texto => (
                        <span key={texto} className="inline-flex items-center min-h-7 px-2.5 rounded-lg bg-muted text-xs font-medium text-foreground/80">
                          {texto}
                        </span>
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
                    disabled={dispensando === c.pacienteId}
                    onClick={() => dispensar(c)}
                  >
                    Já vi
                  </Button>
                  <Button
                    type="button"
                    className="min-h-11 flex-1 sm:flex-none"
                    aria-label={`${c.acao === 'remarcar' ? 'Remarcar' : 'Abrir cliente'}: ${c.nome}`}
                    onClick={() => navigate(rotaDoCliente(c))}
                  >
                    {c.acao === 'remarcar' ? 'Remarcar' : 'Abrir cliente'}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {escondidosPorLimite > 0 && (
        <Button type="button" variant="outline" className="min-h-11 self-start" onClick={() => setVerTodos(true)}>
          Ver todos ({filtrados.length})
        </Button>
      )}
      {verTodos && filtrados.length > LIMITES_ATENCAO.cartoesVisiveis && (
        <Button type="button" variant="ghost" className="min-h-11 self-start" onClick={() => setVerTodos(false)}>
          Mostrar só os {LIMITES_ATENCAO.cartoesVisiveis} primeiros
        </Button>
      )}

      {erroAoDispensar && (
        <p role="alert" className="text-sm text-destructive">Não consegui guardar o "Já vi". Tente de novo.</p>
      )}

      {!vazio && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground" aria-live="polite">
          {linhaDosEscondidos}
          {linkDosSumidos}
          {linkDasRegras}
        </div>
      )}

      <Dialog open={regrasAbertas} onOpenChange={setRegrasAbertas}>
        <DialogContent className="max-w-xl max-h-[85dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Como a lista é montada</DialogTitle>
            <DialogDescription>
              Só entram clientes ativos seus. Os motivos usam o que o app já guarda: não pede nada novo ao cliente.
            </DialogDescription>
          </DialogHeader>
          <ul className="flex flex-col gap-3 text-sm">
            <li><strong>Sinal de alerta ({ROTULO_DO_PRAZO.hoje}).</strong> O último MyID tem pelo menos 1 sinal de alerta marcado, nos últimos {LIMITES_ATENCAO.diasMyidMax} dias.</li>
            <li><strong>Piorou ({ROTULO_DO_PRAZO.semana}).</strong> A nota do MyID caiu 8 pontos ou mais desde a avaliação anterior, o mesmo corte da tela de evolução.</li>
            <li><strong>Faltou ({ROTULO_DO_PRAZO.semana}).</strong> Faltou na última sessão, nos últimos {LIMITES_ATENCAO.diasFaltouMax} dias, e não há sessão marcada depois.</li>
            <li><strong>Sem sessão ({ROTULO_DO_PRAZO.acompanhar}).</strong> Entre {LIMITES_ATENCAO.diasSemSessaoMin} e {LIMITES_ATENCAO.diasSemSessaoMax} dias sem sessão e sem nova sessão marcada. Quem sumiu há mais tempo fica em "Clientes que sumiram".</li>
            <li><strong>Parou de evoluir ({ROTULO_DO_PRAZO.acompanhar}).</strong> As últimas 3 avaliações variaram menos de 8 pontos e a nota ainda não é Excelente.</li>
          </ul>
          <ul className="flex flex-col gap-2 text-sm text-muted-foreground border-t border-border pt-3">
            <li>Primeiro "{ROTULO_DO_PRAZO.hoje}", depois "{ROTULO_DO_PRAZO.semana}" e "{ROTULO_DO_PRAZO.acompanhar}". Dentro de cada grupo, o que mudou há menos tempo fica em cima.</li>
            <li>Com mais de um motivo, o cliente aparece uma vez só, com o mais urgente no título.</li>
            <li>"Já vi" esconde o cliente por {LIMITES_ATENCAO.diasDispensa} dias. Ele volta antes se aparecer um motivo novo.</li>
          </ul>
        </DialogContent>
      </Dialog>
    </section>
  );
}
