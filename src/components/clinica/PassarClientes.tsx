import { useEffect, useState } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useCargaDaEquipe } from '@/hooks/useCargaDaEquipe';
import type { EquipeClinica } from '@/hooks/useMinhaClinica';
import { bancoDaClinica } from '@/lib/clinica/banco';
import {
  LIMITE_POR_VEZ, TAMANHO_DA_PAGINA, lerResultado, mensagemErroPassar, nomeDaPessoa, nomeDoCliente, pessoasQueRecebem,
  textoDaCarga, textoDoResultado, textoDoResumo, type ClienteDoProfissional,
} from '@/lib/clinica/passarClientes';

type Modo = 'todos' | 'escolher';

function useAtrasado<T>(valor: T, ms: number): T {
  const [atrasado, setAtrasado] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setAtrasado(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return atrasado;
}

interface Props { equipe: EquipeClinica; meuUserId?: string }

/** O administrador passa clientes (todos ou os escolhidos) de um profissional para outro; as consultas futuras vão junto. */
export function PassarClientes({ equipe, meuUserId }: Props) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const clinicaId = equipe.clinica.id;
  const { data: carga = [], isLoading: carregando, isError: falhouCarga } = useCargaDaEquipe(clinicaId, true);

  const [de, setDe] = useState('');
  const [para, setPara] = useState('');
  const [modo, setModo] = useState<Modo>('todos');
  const [busca, setBusca] = useState('');
  const [escolhidos, setEscolhidos] = useState<Map<string, number>>(new Map());
  const buscaAplicada = useAtrasado(busca.trim(), 300);

  const idsNaCarga = carga.map((c) => c.user_id);
  const origens = carga.filter((c) => c.clientes > 0);
  const origem = origens.find((c) => c.user_id === de) ?? null;
  const deValido = origem?.user_id ?? '';
  const destinos = pessoasQueRecebem(equipe.membros, equipe.clinica.dono_atende !== false, deValido);
  const paraValido = destinos.some((m) => m.user_id === para) ? para : '';
  const nome = (userId: string) => nomeDaPessoa(userId, equipe.membros, idsNaCarga, meuUserId);

  const lista = useInfiniteQuery({
    queryKey: ['clinica-clientes-do-profissional', clinicaId, deValido, buscaAplicada],
    enabled: modo === 'escolher' && !!deValido,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await bancoDaClinica().rpc('clinica_clientes_do_profissional', {
        p_de: deValido, p_busca: buscaAplicada || null, p_limite: TAMANHO_DA_PAGINA, p_deslocamento: pageParam,
      });
      if (error) throw error;
      return Array.isArray(data) ? (data as ClienteDoProfissional[]) : [];
    },
    getNextPageParam: (ultima, todas) => (ultima.length === TAMANHO_DA_PAGINA ? todas.length * TAMANHO_DA_PAGINA : undefined),
  });
  const carregados = lista.data?.pages.flat() ?? [];

  const total = modo === 'todos' ? (origem?.clientes ?? 0) : escolhidos.size;
  const consultas = modo === 'todos'
    ? (origem?.consultas_futuras ?? 0)
    : [...escolhidos.values()].reduce((soma, n) => soma + n, 0);
  const passaDemais = modo === 'escolher' && total > LIMITE_POR_VEZ;

  const trocarOrigem = (userId: string) => { setDe(userId); setEscolhidos(new Map()); setBusca(''); };
  const alternar = (c: ClienteDoProfissional) => {
    setEscolhidos((atual) => {
      const novo = new Map(atual);
      if (novo.has(c.id)) novo.delete(c.id);
      else novo.set(c.id, c.consultas_futuras);
      return novo;
    });
  };
  const marcarCarregados = () => {
    setEscolhidos((atual) => {
      const novo = new Map(atual);
      carregados.forEach((c) => novo.set(c.id, c.consultas_futuras));
      return novo;
    });
  };

  const atualizar = () => {
    qc.invalidateQueries({ queryKey: ['clinica-carga'] });
    qc.invalidateQueries({ queryKey: ['clinica-clientes-do-profissional'] });
    qc.invalidateQueries({
      predicate: (q) => typeof q.queryKey[0] === 'string' && /^(pacientes|agendamentos)/.test(q.queryKey[0]),
    });
  };

  const passar = useMutation({
    mutationFn: async () => {
      const { data, error } = await bancoDaClinica().rpc('clinica_passar_clientes', {
        p_de: deValido, p_para: paraValido, p_clientes: modo === 'escolher' ? [...escolhidos.keys()] : null,
      });
      if (error) throw error;
      return lerResultado(data);
    },
    onSuccess: (r) => {
      toast({ title: 'Clientes passados', description: textoDoResultado(r, nome(paraValido)) });
      setEscolhidos(new Map());
      setBusca('');
      atualizar();
    },
    onError: (e: Error) => {
      toast({ title: 'Não foi possível passar os clientes', description: mensagemErroPassar(e.message), variant: 'destructive' });
      atualizar();
    },
  });

  const pronto = !!paraValido && total > 0 && !passaDemais && !passar.isPending;
  const confirmar = () => {
    if (!pronto) return;
    if (confirm(`${textoDoResumo(total, consultas, nome(deValido), nome(paraValido))} Confirmar?`)) passar.mutate();
  };

  return (
    <Card className="p-4 space-y-3" data-testid="passar-clientes">
      <h2 className="text-sm font-bold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
        <ArrowRightLeft className="h-4 w-4" /> Passar clientes
      </h2>
      <p className="text-xs text-muted-foreground">
        Use quando um profissional sai ou quando a agenda precisa ser redistribuída. O cliente passa a ser de outro profissional e as consultas futuras vão junto.
        O histórico já registrado continua com quem o escreveu, e o financeiro de antes fica onde está.
      </p>

      {carregando && <div className="flex justify-center py-4" data-testid="carregando-carga"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>}
      {falhouCarga && <p role="alert" className="text-xs text-destructive">Não foi possível carregar os clientes de cada profissional. Recarregue a página.</p>}
      {!carregando && !falhouCarga && origens.length === 0 && (
        <p className="text-sm text-muted-foreground" data-testid="sem-clientes-para-passar">Ninguém tem clientes para passar agora.</p>
      )}

      {origens.length > 0 && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-medium" htmlFor="passar-de">Passar de</label>
              <Select value={deValido} onValueChange={trocarOrigem}>
                <SelectTrigger id="passar-de" aria-label="Passar de"><SelectValue placeholder="Escolha quem passa" /></SelectTrigger>
                <SelectContent>
                  {origens.map((o) => (
                    <SelectItem key={o.user_id} value={o.user_id}>{nome(o.user_id)} — {textoDaCarga(o.clientes, o.consultas_futuras)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium" htmlFor="passar-para">Para</label>
              <Select value={paraValido} onValueChange={setPara} disabled={!deValido}>
                <SelectTrigger id="passar-para" aria-label="Para"><SelectValue placeholder="Escolha quem recebe" /></SelectTrigger>
                <SelectContent>
                  {destinos.map((m) => <SelectItem key={m.user_id} value={m.user_id}>{nome(m.user_id)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          {!!deValido && destinos.length === 0 && (
            <p role="status" className="text-xs text-muted-foreground" data-testid="sem-destino">
              Não há outro profissional ativo na clínica para receber. Convide um profissional primeiro.
            </p>
          )}

          {!!deValido && (
            <>
              <div role="group" aria-label="Quais clientes" className="flex gap-2">
                <Button size="sm" variant={modo === 'todos' ? 'default' : 'outline'} aria-pressed={modo === 'todos'} onClick={() => setModo('todos')}>
                  Todos os clientes
                </Button>
                <Button size="sm" variant={modo === 'escolher' ? 'default' : 'outline'} aria-pressed={modo === 'escolher'} onClick={() => setModo('escolher')}>
                  Escolher clientes
                </Button>
              </div>

              {modo === 'escolher' && (
                <div className="space-y-2" data-testid="escolher-clientes">
                  <Input placeholder="Buscar por nome ou telefone" aria-label="Buscar cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
                  {lista.isLoading && <div className="flex justify-center py-3" data-testid="carregando-lista"><Loader2 className="h-4 w-4 animate-spin text-primary" /></div>}
                  {lista.isError && <p role="alert" className="text-xs text-destructive">Não foi possível carregar os clientes. Tente de novo.</p>}
                  {!lista.isLoading && !lista.isError && carregados.length === 0 && (
                    <p className="text-xs text-muted-foreground" data-testid="nenhum-cliente">Nenhum cliente encontrado.</p>
                  )}
                  {carregados.length > 0 && (
                    <div className="max-h-72 overflow-y-auto rounded-lg border border-border/60 divide-y divide-border/40">
                      {carregados.map((c) => (
                        <label key={c.id} className="flex items-center gap-3 p-2 text-sm cursor-pointer">
                          <Checkbox checked={escolhidos.has(c.id)} onCheckedChange={() => alternar(c)} aria-label={nomeDoCliente(c)} />
                          <span className="flex-1 min-w-0">
                            <span className="block truncate">{nomeDoCliente(c)}</span>
                            <span className="block text-[11px] text-muted-foreground truncate">
                              {[c.telefone, c.consultas_futuras > 0 ? `${c.consultas_futuras} ${c.consultas_futuras === 1 ? 'consulta futura' : 'consultas futuras'}` : null]
                                .filter(Boolean).join(' · ')}
                            </span>
                          </span>
                        </label>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="outline" onClick={marcarCarregados} disabled={carregados.length === 0}>Marcar os da lista</Button>
                    <Button size="sm" variant="ghost" onClick={() => setEscolhidos(new Map())} disabled={escolhidos.size === 0}>Limpar escolha</Button>
                    {lista.hasNextPage && (
                      <Button size="sm" variant="ghost" onClick={() => lista.fetchNextPage()} disabled={lista.isFetchingNextPage}>
                        {lista.isFetchingNextPage && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                        Mostrar mais
                      </Button>
                    )}
                  </div>
                  {passaDemais && (
                    <p role="alert" className="text-xs text-destructive" data-testid="aviso-limite">
                      Escolha até {LIMITE_POR_VEZ} clientes por vez. Para passar todos, use "Todos os clientes".
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/30 p-3">
                <p className="text-xs" data-testid="resumo-da-passagem">
                  {total === 0
                    ? 'Escolha ao menos um cliente.'
                    : textoDoResumo(total, consultas, nome(deValido), paraValido ? nome(paraValido) : 'quem receber')}
                </p>
                <Button size="sm" onClick={confirmar} disabled={!pronto}>
                  {passar.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                  Passar clientes
                </Button>
              </div>
            </>
          )}
        </>
      )}
    </Card>
  );
}
