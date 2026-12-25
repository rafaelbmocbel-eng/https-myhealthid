import { useEffect, useState } from 'react';
import { Info } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { TEXTO_SUAVE } from '@/components/cartao/Selos';
import { useAcoesDoPiloto, useBuscaDoPiloto, usePilotoDoBonus } from '@/hooks/useBonusDaEquipe';
import {
  CLIENTES_VISIVEIS_NO_PILOTO, NOMES_DA_CLASSIFICACAO, iniciaisNoPiloto, nomeNoPiloto, textoDoErroDaEquipe,
  type CandidatoAoPiloto, type ClienteDoPiloto, type ProgramaDeBonus, type RascunhoDoPrograma,
} from '@/lib/bonusDaEquipe';
import { dataComAno } from '@/lib/bonusDoCliente';
import { cn } from '@/lib/utils';

const CARTAO = 'rounded-2xl border border-border bg-card';
const AVISO_AMARELO = 'rounded-2xl border border-[#E0B13C] bg-[#FFF8E1] text-[#5C4300] dark:bg-yellow-900/20 dark:text-yellow-100';
const ETIQUETA = 'flex-none rounded-full px-3 py-1 text-xs font-semibold';

function Iniciais({ cliente }: { cliente: Pick<ClienteDoPiloto, 'nome' | 'sobrenome'> }) {
  return (
    <span aria-hidden className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-[#E6EEF8] text-xs font-bold text-[#203760] dark:bg-white/10 dark:text-white">
      {iniciaisNoPiloto(cliente)}
    </span>
  );
}

const MODOS: [boolean, string][] = [[false, 'Todos os clientes'], [true, 'Só os clientes do piloto']];

/** A chave do topo: bônus para todos ou só para o piloto, junto com o liga/desliga do programa. */
export function QuemParticipa({ programa, rascunho, aoMudarPiloto, aoMudarLigado }: {
  programa: ProgramaDeBonus;
  rascunho: RascunhoDoPrograma;
  aoMudarPiloto: (soPiloto: boolean) => void;
  aoMudarLigado: (ligado: boolean) => void;
}) {
  const naoSalvo = rascunho.so_piloto !== (programa.so_piloto ?? false);
  return (
    <section aria-label="Quem participa do bônus" className={cn(CARTAO, 'flex flex-col gap-4 p-5')}>
      <div className="flex flex-col gap-1">
        <h2 className="text-[17px] font-bold tracking-tight">Quem participa do bônus</h2>
        <p className={cn('m-0 max-w-[62ch] text-[13.5px] leading-normal', TEXTO_SUAVE)}>
          Você pode abrir o bônus para todos ou testar primeiro com um grupo pequeno.
        </p>
      </div>

      <div role="group" aria-label="Quem participa do bônus" className="flex self-start rounded-2xl bg-[#EEF1F6] p-1 dark:bg-white/10">
        {MODOS.map(([soPiloto, nome]) => (
          <button
            key={nome}
            type="button"
            aria-pressed={rascunho.so_piloto === soPiloto}
            onClick={() => aoMudarPiloto(soPiloto)}
            className={cn(
              'min-h-11 rounded-xl px-3.5 text-sm font-semibold',
              rascunho.so_piloto === soPiloto ? 'bg-card text-foreground shadow-sm' : 'text-[#566074] dark:text-muted-foreground',
            )}
          >
            {nome}
          </button>
        ))}
      </div>

      {rascunho.so_piloto && (
        <div className={cn(AVISO_AMARELO, 'flex items-start gap-2.5 px-4 py-3 text-[13.5px] leading-normal')}>
          <Info aria-hidden className="mt-0.5 h-4 w-4 flex-none" />
          <p className="m-0">
            No piloto, <strong>só quem você escolher</strong> vê a aba Bônus e ganha bônus. Todos os outros clientes seguem como hoje: cartão, pontos e classificação <strong>não mudam</strong>.
          </p>
        </div>
      )}
      {naoSalvo && <p role="status" className={cn('m-0 text-[13px]', TEXTO_SUAVE)}>Ainda não salvo: a mudança só vale depois de Salvar regras.</p>}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-bold">Programa de bônus</span>
          <span className={cn('text-[13px] leading-snug', TEXTO_SUAVE)}>
            {programa.ativo
              ? `Ligado${programa.desde ? ` em ${dataComAno(programa.desde)}` : ''}. O bônus só conta dali em diante.`
              : 'Desligado: ninguém ganha nem troca bônus e a aba Bônus não aparece para o cliente. Ao ligar, só vale o que acontecer dali em diante.'}
          </span>
        </span>
        <Switch checked={rascunho.ativo} onCheckedChange={aoMudarLigado} aria-label="Programa de bônus ligado" />
      </div>
    </section>
  );
}

function SaidaDoPiloto({ cliente, aoConfirmar, aoFechar }: { cliente: ClienteDoPiloto | null; aoConfirmar: () => void; aoFechar: () => void }) {
  return (
    <AlertDialog open={cliente !== null} onOpenChange={aberto => { if (!aberto) aoFechar(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{cliente ? `Tirar ${nomeNoPiloto(cliente)} do piloto?` : 'Tirar do piloto?'}</AlertDialogTitle>
          <AlertDialogDescription>
            O cliente deixa de ver a aba Bônus e para de ganhar. O saldo fica guardado e volta se ele voltar para o piloto. As sessões que acontecerem fora do piloto não geram bônus depois.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11">Voltar</AlertDialogCancel>
          <AlertDialogAction className="min-h-11" onClick={aoConfirmar}>Tirar do piloto</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function situacaoDoPiloto(programa: ProgramaDeBonus): { texto: string; tom: string } {
  if (!(programa.so_piloto ?? false)) return { texto: 'Vale ao salvar', tom: 'bg-[#EEF1F6] text-[#566074] dark:bg-white/10 dark:text-muted-foreground' };
  if (!programa.ativo) return { texto: 'Programa desligado', tom: 'bg-[#EEF1F6] text-[#566074] dark:bg-white/10 dark:text-muted-foreground' };
  return { texto: 'Piloto ativo', tom: 'bg-[#FFF1C9] text-[#7A5600] dark:bg-yellow-900/30 dark:text-yellow-200' };
}

/** Quem está no piloto, com o dia em que entrou e o saldo. Dá para tirar a qualquer momento. */
export function ClientesDoPiloto({ programa }: { programa: ProgramaDeBonus }) {
  const lista = usePilotoDoBonus();
  const { tirar } = useAcoesDoPiloto();
  const [verTodos, setVerTodos] = useState(false);
  const [saindo, setSaindo] = useState<ClienteDoPiloto | null>(null);
  const situacao = situacaoDoPiloto(programa);

  const confirmarSaida = async () => {
    const cliente = saindo;
    setSaindo(null);
    if (!cliente) return;
    try {
      await tirar.mutateAsync(cliente.paciente_id);
      toast.success(`${nomeNoPiloto(cliente)} saiu do piloto. O saldo fica guardado.`);
    } catch (e) {
      console.error('[PilotoDoBonus] tirar do piloto falhou:', e);
      toast.error(textoDoErroDaEquipe(e instanceof Error ? e.message : undefined));
    }
  };

  const total = lista.data?.total ?? 0;
  const clientes = lista.data?.clientes ?? [];
  const visiveis = verTodos ? clientes : clientes.slice(0, CLIENTES_VISIVEIS_NO_PILOTO);

  return (
    <section aria-label="Clientes do piloto" className={cn(CARTAO, 'overflow-hidden')}>
      <div className="flex flex-col gap-1 px-5 pb-3 pt-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-[17px] font-bold tracking-tight">Clientes do piloto</h2>
          <span className={cn(ETIQUETA, situacao.tom)}>{situacao.texto}</span>
        </div>
        <p className={cn('m-0 text-[13.5px] leading-normal', TEXTO_SUAVE)}>
          {lista.data
            ? `${total === 1 ? '1 cliente' : `${total} clientes`}. Cada um começa a ganhar bônus no dia em que entra.`
            : 'Cada cliente começa a ganhar bônus no dia em que entra.'}
        </p>
      </div>

      {lista.isPending && !lista.isError && (
        <div className="flex flex-col gap-2 border-t border-border p-5" aria-busy="true" aria-label="Carregando o piloto">
          <Skeleton className="h-12 w-full rounded-xl" />
          <Skeleton className="h-12 w-full rounded-xl" />
        </div>
      )}

      {lista.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-3 border-t border-border p-5 text-sm">
          <span>Não consegui abrir a lista do piloto agora. Confira a conexão e tente de novo.</span>
          <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => void lista.refetch()}>Tentar de novo</Button>
        </div>
      )}

      {lista.data && clientes.length === 0 && (
        <p className="m-0 border-t border-border p-6 text-center text-sm leading-normal">
          Ninguém no piloto ainda. Procure os clientes pelo nome e marque quem entra: enquanto a lista estiver vazia, ninguém ganha bônus.
        </p>
      )}

      {lista.data && clientes.length > 0 && (
        <>
          <div className="hidden grid-cols-[minmax(0,1fr)_110px_70px_140px] gap-3 border-t border-border bg-[#F3F5F8] px-5 py-3 text-xs font-semibold uppercase tracking-[0.06em] text-[#566074] dark:bg-white/5 dark:text-muted-foreground sm:grid">
            <span>Cliente</span>
            <span>Entrou em</span>
            <span>Saldo</span>
            <span className="sr-only">Ação</span>
          </div>
          <ul className="m-0 list-none border-t border-border p-0 sm:border-t-0">
            {visiveis.map(c => (
              <li key={c.paciente_id} className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-3 last:border-b-0 sm:grid sm:grid-cols-[minmax(0,1fr)_110px_70px_140px]">
                <span className="flex min-w-0 flex-1 basis-48 items-center gap-3 sm:flex-none sm:basis-auto">
                  <Iniciais cliente={c} />
                  <span className="flex min-w-0 flex-col">
                    <span className="break-words text-sm font-bold sm:truncate">{nomeNoPiloto(c)}</span>
                    {c.profissional_nome && <span className={cn('truncate text-xs', TEXTO_SUAVE)}>{c.profissional_nome}</span>}
                    <span className={cn('text-xs tabular-nums sm:hidden', TEXTO_SUAVE)}>Entrou em {dataComAno(c.desde)} · saldo {c.saldo.toLocaleString('pt-BR')}</span>
                  </span>
                </span>
                <span className="hidden text-sm tabular-nums sm:block">{dataComAno(c.desde)}</span>
                <span className="hidden text-sm font-bold tabular-nums text-[#7A5600] dark:text-[#F2C45A] sm:block">{c.saldo.toLocaleString('pt-BR')}</span>
                <Button
                  type="button"
                  variant="outline"
                  className="ml-auto min-h-11 flex-none rounded-xl sm:ml-0"
                  disabled={tirar.isPending}
                  aria-label={`Tirar ${nomeNoPiloto(c)} do piloto`}
                  onClick={() => setSaindo(c)}
                >
                  Tirar do piloto
                </Button>
              </li>
            ))}
          </ul>
          {total > CLIENTES_VISIVEIS_NO_PILOTO && (
            <p className={cn('m-0 border-t border-border px-5 py-3.5 text-[13px]', TEXTO_SUAVE)}>
              {verTodos ? `Mostrando todos os ${total}` : `Mostrando ${visiveis.length} de ${total}`}
              {' · '}
              <button type="button" className="font-semibold text-[#203760] underline-offset-2 hover:underline dark:text-white" onClick={() => setVerTodos(v => !v)}>
                {verTodos ? 'ver menos' : 'ver todos'}
              </button>
            </p>
          )}
        </>
      )}

      <SaidaDoPiloto cliente={saindo} aoConfirmar={() => void confirmarSaida()} aoFechar={() => setSaindo(null)} />
    </section>
  );
}

const ATRASO_DA_BUSCA_MS = 300;

function useTextoAtrasado(texto: string): string {
  const [calmo, setCalmo] = useState(texto);
  useEffect(() => {
    const espera = setTimeout(() => setCalmo(texto), ATRASO_DA_BUSCA_MS);
    return () => clearTimeout(espera);
  }, [texto]);
  return calmo;
}

function LinhaDoCandidato({ candidato, marcado, aoMarcar }: { candidato: CandidatoAoPiloto; marcado: boolean; aoMarcar: (v: boolean) => void }) {
  const nome = nomeNoPiloto(candidato);
  const classificacao = candidato.classificacao ? NOMES_DA_CLASSIFICACAO[candidato.classificacao] ?? candidato.classificacao : null;
  return (
    <li>
      <label className="flex min-h-14 cursor-pointer items-center gap-3 border-b border-border px-1 py-2 last:border-b-0">
        <Checkbox checked={marcado} onCheckedChange={v => aoMarcar(v === true)} aria-label={`Marcar ${nome}`} />
        <Iniciais cliente={candidato} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-bold">{nome}</span>
          {candidato.profissional_nome && <span className={cn('truncate text-xs', TEXTO_SUAVE)}>{candidato.profissional_nome}</span>}
        </span>
        {classificacao && <span className={cn(ETIQUETA, 'bg-[#EEF1F6] text-[#566074] dark:bg-white/10 dark:text-muted-foreground')}>{classificacao}</span>}
      </label>
    </li>
  );
}

/** Busca pelo nome e marca quem entra. Quem foi marcado fica na lista mesmo se a busca mudar. */
export function AdicionarAoPiloto() {
  const [busca, setBusca] = useState('');
  const [marcados, setMarcados] = useState<Record<string, CandidatoAoPiloto>>({});
  const calma = useTextoAtrasado(busca);
  const resultado = useBuscaDoPiloto(calma);
  const { adicionar } = useAcoesDoPiloto();
  const termo = busca.trim();

  const achados = termo.length >= 2 ? resultado.data ?? [] : [];
  const fixados = Object.values(marcados).filter(m => !achados.some(a => a.paciente_id === m.paciente_id));
  const lista = [...fixados, ...achados];
  const qtd = Object.keys(marcados).length;

  const marcar = (candidato: CandidatoAoPiloto, v: boolean) => {
    setMarcados(atual => {
      const proximo = { ...atual };
      if (v) proximo[candidato.paciente_id] = candidato;
      else delete proximo[candidato.paciente_id];
      return proximo;
    });
  };

  const adicionarMarcados = async () => {
    try {
      const resposta = await adicionar.mutateAsync(Object.keys(marcados));
      const n = resposta?.adicionados ?? qtd;
      toast.success(n === 1 ? '1 cliente entrou no piloto. Começa a ganhar bônus a partir de hoje.' : `${n} clientes entraram no piloto. Começam a ganhar bônus a partir de hoje.`);
      setMarcados({});
    } catch (e) {
      console.error('[PilotoDoBonus] adicionar ao piloto falhou:', e);
      toast.error(textoDoErroDaEquipe(e instanceof Error ? e.message : undefined));
    }
  };

  return (
    <section aria-label="Adicionar clientes ao piloto" className={cn(CARTAO, 'flex flex-col gap-3 p-5')}>
      <div className="flex flex-col gap-1">
        <h2 className="text-[17px] font-bold tracking-tight">Adicionar clientes ao piloto</h2>
        <p className={cn('m-0 text-[13.5px] leading-normal', TEXTO_SUAVE)}>Procure pelo nome e marque quem entra.</p>
      </div>
      <input
        type="search"
        value={busca}
        onChange={e => setBusca(e.target.value)}
        aria-label="Buscar cliente"
        placeholder="Buscar cliente…"
        autoComplete="off"
        className="min-h-11 rounded-xl border border-[#C9CFDA] bg-card px-3.5 text-sm"
      />

      {termo.length < 2 && fixados.length === 0 && <p className={cn('m-0 text-[13px]', TEXTO_SUAVE)}>Digite pelo menos 2 letras do nome.</p>}
      {termo.length >= 2 && resultado.isFetching && lista.length === 0 && <p role="status" className={cn('m-0 text-[13px]', TEXTO_SUAVE)}>Procurando…</p>}
      {termo.length >= 2 && resultado.isError && (
        <p role="alert" className="m-0 text-[13px] text-[#A32626] dark:text-red-300">Não consegui buscar agora. Tente de novo em instantes.</p>
      )}
      {termo.length >= 2 && !resultado.isFetching && !resultado.isError && lista.length === 0 && (
        <p className={cn('m-0 text-[13px] leading-normal', TEXTO_SUAVE)}>
          Nenhum cliente encontrado. Só aparecem clientes da sua equipe que já aceitaram o termo atual e ainda não estão no piloto.
        </p>
      )}

      {lista.length > 0 && (
        <ul className="m-0 flex list-none flex-col border-t border-border p-0">
          {lista.map(c => (
            <LinhaDoCandidato key={c.paciente_id} candidato={c} marcado={c.paciente_id in marcados} aoMarcar={v => marcar(c, v)} />
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <span className={cn('text-[13px] tabular-nums', TEXTO_SUAVE)}>{qtd === 1 ? '1 marcado' : `${qtd} marcados`}</span>
        <Button type="button" className="min-h-11 rounded-xl px-5 font-semibold" disabled={qtd === 0 || adicionar.isPending} onClick={() => void adicionarMarcados()}>
          Adicionar ao piloto
        </Button>
      </div>
    </section>
  );
}

export function ComoOPilotoTermina() {
  return (
    <section aria-label="Como o piloto termina" className={cn(AVISO_AMARELO, 'p-5')}>
      <h2 className="text-[17px] font-bold tracking-tight">Como o piloto termina</h2>
      <ul className="mb-0 mt-2 flex list-disc flex-col gap-2 pl-5 text-[13.5px] leading-normal">
        <li>
          Trocar para <strong>Todos os clientes</strong> abre o bônus para todos a partir daquele dia. Quem estava no piloto <strong>mantém o que já ganhou</strong>.
        </li>
        <li>
          <strong>Tirar um cliente do piloto</strong> guarda o saldo dele e para de contar. Ele deixa de ver a aba Bônus. Se voltar, o saldo volta.
        </li>
        <li>
          <strong>Convites ficam desligados</strong> enquanto o piloto estiver ativo. Primeiro testamos o bônus; os convites vêm depois.
        </li>
      </ul>
    </section>
  );
}
