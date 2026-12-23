import { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { toast } from 'sonner';
import AppLayout from '@/components/AppLayout';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { EnvioNaoIniciou, useAcoesDosSumidos, useClientesSumidos } from '@/hooks/useClientesSumidos';
import {
  LIMITE_DO_TEXTO, POR_PAGINA, TEXTO_PADRAO_DE_RETORNO, contarPorFaixa, dataComAno, filtrarSumidos, iniciais,
  motivoDeNaoChamar, nomeCompleto, previaDaMensagem, primeiroNome, problemaNoTexto, situacaoDoCliente,
  textoDoBotaoDeChamar, textoDoRodape, textoDosDiasSemSessao, type ClienteSumido, type FiltroDosSumidos,
  type TomDaSituacao,
} from '@/lib/clientesSumidos';
import { cn } from '@/lib/utils';

const TEXTO_SUAVE = 'text-[#566074] dark:text-muted-foreground';

const COR_DA_SITUACAO: Record<TomDaSituacao, string> = {
  alerta: 'bg-[#FDF1D6] text-[#8A5A00] dark:bg-amber-900/30 dark:text-amber-200',
  sequencia: 'bg-[#FDF1D6] text-[#8A5A00] dark:bg-amber-900/30 dark:text-amber-200',
  pacote: 'bg-[#E6EEF8] text-[#1D4F91] dark:bg-blue-900/30 dark:text-blue-200',
  neutro: 'bg-[#EEF0F4] text-[#566074] dark:bg-white/10 dark:text-muted-foreground',
};

function Indicador({ titulo, valor, selo, tom }: { titulo: string; valor: number; selo: string; tom: 'bom' | 'atencao' | 'neutro' }) {
  const cor = {
    bom: 'bg-[#E4F4EC] text-[#1B7F4E] dark:bg-emerald-900/30 dark:text-emerald-300',
    atencao: 'bg-[#FDF1D6] text-[#8A5A00] dark:bg-amber-900/30 dark:text-amber-200',
    neutro: 'bg-[#EEF0F4] text-[#566074] dark:bg-white/10 dark:text-muted-foreground',
  }[tom];
  return (
    <div className="flex flex-col gap-1.5 rounded-2xl border border-border bg-card px-5 py-[18px]">
      <span className={cn('text-sm', TEXTO_SUAVE)}>{titulo}</span>
      <span className="text-[38px] font-extrabold leading-[1.1] tracking-tight tabular-nums">{valor}</span>
      <span className={cn('self-start rounded-full px-2.5 py-1 text-xs font-semibold', cor)}>{selo}</span>
    </div>
  );
}

export default function ClientesSumidos() {
  const { data, isPending, isError, refetch } = useClientesSumidos();
  const { darAlta, desfazerAlta, chamar } = useAcoesDosSumidos();
  const [filtro, setFiltro] = useState<FiltroDosSumidos>('todos');
  const [busca, setBusca] = useState('');
  const [visiveis, setVisiveis] = useState(POR_PAGINA);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [texto, setTexto] = useState(TEXTO_PADRAO_DE_RETORNO);
  const [editando, setEditando] = useState(false);
  const [paraChamar, setParaChamar] = useState<string[] | null>(null);
  const [paraAlta, setParaAlta] = useState<ClienteSumido | null>(null);

  const sumidos = useMemo(() => data?.sumidos ?? [], [data]);
  const faixas = useMemo(() => contarPorFaixa(sumidos), [sumidos]);
  const filtrados = useMemo(() => filtrarSumidos(sumidos, filtro, busca), [sumidos, filtro, busca]);
  const pagina = filtrados.slice(0, visiveis);
  const chamaveisNaPagina = pagina.filter(c => c.pode_chamar);

  const marcadosQuePodem = sumidos.filter(c => marcados.has(c.paciente_id) && c.pode_chamar);
  const idsParaChamar = paraChamar ?? [];
  const alvosDoDialogo = sumidos.filter(c => idsParaChamar.includes(c.paciente_id));
  const problema = problemaNoTexto(texto);
  const nomeDaPrevia = primeiroNome(alvosDoDialogo[0] ?? marcadosQuePodem[0] ?? { nome: 'Ana' });
  const enviando = chamar.isPending;

  const escolherFiltro = (novo: FiltroDosSumidos) => { setFiltro(novo); setVisiveis(POR_PAGINA); };
  const alternar = (id: string) => setMarcados(atual => {
    const novo = new Set(atual);
    if (novo.has(id)) novo.delete(id);
    else novo.add(id);
    return novo;
  });
  const todosMarcados = chamaveisNaPagina.length > 0 && chamaveisNaPagina.every(c => marcados.has(c.paciente_id));
  const alternarTodos = () => setMarcados(atual => {
    const novo = new Set(atual);
    for (const c of chamaveisNaPagina) {
      if (todosMarcados) novo.delete(c.paciente_id);
      else novo.add(c.paciente_id);
    }
    return novo;
  });

  const enviar = async () => {
    if (!paraChamar) return;
    try {
      const resultado = await chamar.mutateAsync({ ids: paraChamar, texto });
      setParaChamar(null);
      if (resultado.total === 0) {
        toast.error('Ninguém podia receber agora: sem telefone ou já chamado nos últimos 30 dias.');
        return;
      }
      setMarcados(new Set());
      toast.success(
        resultado.total === 1
          ? 'Mensagem saindo para 1 cliente.'
          : `Mensagens saindo para ${resultado.total} clientes, uma a cada 5 segundos.`,
      );
      if (resultado.recusados.length > 0) {
        toast.message(`${resultado.recusados.length} ${resultado.recusados.length === 1 ? 'cliente ficou' : 'clientes ficaram'} de fora: sem telefone ou já chamados nos últimos 30 dias.`);
      }
    } catch (e) {
      console.error('[ClientesSumidos] chamar de volta falhou:', e);
      setParaChamar(null);
      if (e instanceof EnvioNaoIniciou) toast.error('Não consegui começar o envio. Nada foi enviado. Tente de novo em instantes.');
      else toast.error('Não consegui preparar a mensagem. Nada foi enviado. Tente de novo em instantes.');
    }
  };

  const confirmarAlta = async () => {
    const cliente = paraAlta;
    if (!cliente) return;
    try {
      await darAlta.mutateAsync(cliente.paciente_id);
      setParaAlta(null);
      setMarcados(atual => { const novo = new Set(atual); novo.delete(cliente.paciente_id); return novo; });
      toast.success(`${primeiroNome(cliente)} saiu da lista.`, {
        action: { label: 'Desfazer', onClick: () => desfazerAlta.mutate(cliente.paciente_id) },
      });
    } catch (e) {
      console.error('[ClientesSumidos] alta falhou:', e);
      toast.error('Não consegui dar a alta agora. Tente de novo em instantes.');
    }
  };

  const botaoDeChamar = (c: ClienteSumido) => {
    const motivo = motivoDeNaoChamar(c);
    return (
      <Button
        type="button"
        size="sm"
        className="min-h-10 rounded-[10px] bg-[#203760] px-3 text-[13px] font-semibold text-white hover:bg-[#172745] disabled:opacity-50"
        disabled={!!motivo}
        title={motivo ?? undefined}
        aria-label={`Chamar ${nomeCompleto(c)} de volta${motivo ? `. ${motivo}` : ''}`}
        onClick={() => setParaChamar([c.paciente_id])}
      >
        Chamar de volta
      </Button>
    );
  };

  return (
    <AppLayout>
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6">
        <header className="flex flex-col gap-1.5">
          <h1 className="h-page">Clientes que sumiram</h1>
          <p className={cn('m-0 max-w-[62ch] text-[15px] leading-normal', TEXTO_SUAVE)}>
            Clientes cadastrados e ativos que não fazem sessão há mais de 30 dias. Chame de volta quem ainda faz sentido e dê alta a quem já terminou.
          </p>
        </header>

        {isError && (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
            <span>Não consegui carregar a lista agora. Confira a conexão e tente de novo.</span>
            <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => void refetch()}>Tentar de novo</Button>
          </div>
        )}

        {isPending && !isError && (
          <div className="flex flex-col gap-4" aria-busy="true" aria-label="Carregando">
            <Skeleton className="h-28 w-full rounded-2xl" />
            <Skeleton className="h-64 w-full rounded-2xl" />
          </div>
        )}

        {data && (
          <>
            <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr))]">
              <Indicador titulo="Sessão nos últimos 30 dias" valor={data.em_dia} selo="Em dia" tom="bom" />
              <Indicador titulo="Sem sessão há 31 a 90 dias" valor={faixas.ate90} selo="Melhor hora de chamar" tom="atencao" />
              <Indicador titulo="Sem sessão há mais de 90 dias" valor={faixas.mais90} selo="Alguns podem ter recebido alta" tom="neutro" />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar a lista">
                {([
                  ['todos', 'Todos', faixas.todos],
                  ['ate90', '31 a 90 dias', faixas.ate90],
                  ['mais90', 'Mais de 90 dias', faixas.mais90],
                  ['perderam', 'Perderam a sequência do cartão', faixas.perderam],
                ] as [FiltroDosSumidos, string, number][]).map(([chave, rotulo, qtd]) => (
                  <button
                    key={chave}
                    type="button"
                    aria-pressed={filtro === chave}
                    onClick={() => escolherFiltro(chave)}
                    className={cn(
                      'min-h-10 rounded-full border px-4 text-sm font-semibold',
                      filtro === chave
                        ? 'border-[#203760] bg-[#203760] text-white'
                        : 'border-[#C9CFDA] bg-card text-foreground hover:bg-muted',
                    )}
                  >
                    {rotulo} <span className={cn('tabular-nums', filtro === chave ? 'opacity-85' : TEXTO_SUAVE)}>{qtd}</span>
                  </button>
                ))}
              </div>
              <input
                type="search"
                aria-label="Buscar cliente"
                placeholder="Buscar cliente"
                value={busca}
                onChange={e => { setBusca(e.target.value); setVisiveis(POR_PAGINA); }}
                className="min-h-10 w-60 max-w-full rounded-xl border border-[#C9CFDA] bg-card px-3.5 text-sm"
              />
            </div>

            <div className="flex flex-wrap items-start gap-5">
              <section aria-label="Lista de clientes" className="min-w-0 flex-[999_1_620px] overflow-hidden rounded-2xl border border-border bg-card">
                {sumidos.length === 0 ? (
                  <p className="m-0 p-8 text-center text-sm">Ninguém sumiu. Todos os clientes ativos com sessão feita vieram nos últimos 30 dias.</p>
                ) : filtrados.length === 0 ? (
                  <p className="m-0 p-8 text-center text-sm">Nenhum cliente encontrado com este filtro ou esta busca.</p>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="table w-full border-collapse text-left">
                        <caption className="sr-only">Clientes que não fazem sessão há mais de 30 dias</caption>
                        <thead>
                          <tr className="bg-[#F3F5F8] text-xs font-semibold uppercase tracking-[0.06em] text-[#566074] dark:bg-white/5 dark:text-muted-foreground">
                            <th scope="col" className="w-[5%] px-3.5 py-3">
                              <input
                                type="checkbox"
                                aria-label="Selecionar todos os clientes desta página que podem receber"
                                checked={todosMarcados}
                                disabled={chamaveisNaPagina.length === 0}
                                onChange={alternarTodos}
                                className="m-0 h-5 w-5 accent-[#203760]"
                              />
                            </th>
                            <th scope="col" className="w-[24%] px-3.5 py-3">Cliente</th>
                            <th scope="col" className="w-[16%] px-3.5 py-3">Última sessão</th>
                            <th scope="col" className="w-[28%] px-3.5 py-3">Situação</th>
                            <th scope="col" className="w-[27%] px-3.5 py-3">Ações</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pagina.map(c => {
                            const situacao = situacaoDoCliente(c);
                            const marcado = marcados.has(c.paciente_id);
                            const motivo = motivoDeNaoChamar(c);
                            const fundo = marcado ? 'bg-[#F1F6FC] dark:bg-primary/10' : '';
                            return (
                              <tr key={c.paciente_id} className="border-b border-[#E7EAF0] align-middle last:border-b-0 dark:border-border">
                                <td className={cn('px-3.5 py-3', fundo)}>
                                  <input
                                    type="checkbox"
                                    aria-label={`Selecionar ${nomeCompleto(c)}`}
                                    checked={marcado}
                                    disabled={!c.pode_chamar}
                                    onChange={() => alternar(c.paciente_id)}
                                    className="m-0 h-5 w-5 accent-[#203760]"
                                  />
                                </td>
                                <th scope="row" className={cn('px-3.5 py-3 font-normal', fundo)}>
                                  <div className="flex items-center gap-2.5">
                                    <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-[#E6EEF8] text-[13px] font-bold text-[#203760] dark:bg-white/10 dark:text-white" aria-hidden>
                                      {iniciais(c)}
                                    </span>
                                    <span className="text-sm font-semibold">{nomeCompleto(c)}</span>
                                  </div>
                                </th>
                                <td className={cn('px-3.5 py-3', fundo)}>
                                  <div className="flex flex-col gap-0.5 tabular-nums">
                                    <span className="text-sm">{dataComAno(c.ultima_sessao)}</span>
                                    <span className={cn('text-[13px]', TEXTO_SUAVE)}>{textoDosDiasSemSessao(c.dias)}</span>
                                  </div>
                                </td>
                                <td className={cn('px-3.5 py-3', fundo)}>
                                  <div className="flex flex-col items-start gap-1">
                                    <span className={cn('inline-block rounded-full px-2.5 py-[5px] text-xs font-semibold', COR_DA_SITUACAO[situacao.tom])}>
                                      {situacao.texto}
                                    </span>
                                    {motivo && <span className={cn('text-xs', TEXTO_SUAVE)}>{motivo}</span>}
                                  </div>
                                </td>
                                <td className={cn('px-3.5 py-3', fundo)}>
                                  <div className="flex flex-wrap gap-2">
                                    {botaoDeChamar(c)}
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      className="min-h-10 rounded-[10px] border-[#C9CFDA] px-3 text-[13px] font-semibold"
                                      aria-label={`Dar alta a ${nomeCompleto(c)}`}
                                      onClick={() => setParaAlta(c)}
                                    >
                                      Alta
                                    </Button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E7EAF0] px-3.5 py-3 dark:border-border">
                      <span className={cn('text-[13px]', TEXTO_SUAVE)}>{textoDoRodape(pagina.length, filtrados.length)}</span>
                      {filtrados.length > pagina.length && (
                        <Button type="button" variant="outline" className="min-h-10 rounded-[10px] border-[#C9CFDA] px-4 text-[13px] font-semibold" onClick={() => setVisiveis(v => v + POR_PAGINA)}>
                          Mostrar mais {POR_PAGINA}
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </section>

              <aside aria-label="Mensagem de retorno" className="flex min-w-0 flex-[1_1_320px] flex-col gap-4 rounded-2xl border border-border bg-card p-5">
                <h2 className="text-[17px] font-bold tracking-tight">Mensagem de retorno</h2>
                <p className={cn('m-0 text-[13px] leading-normal', TEXTO_SUAVE)}>
                  {marcadosQuePodem.length === 0
                    ? 'Marque os clientes na lista para chamar vários de uma vez, ou use o botão de cada linha.'
                    : `Para ${marcadosQuePodem.length === 1 ? 'o cliente selecionado' : `os ${marcadosQuePodem.length} clientes selecionados`}.`}
                </p>

                {editando ? (
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="texto-de-retorno" className="text-sm font-semibold">Texto da mensagem</label>
                    <Textarea
                      id="texto-de-retorno"
                      value={texto}
                      rows={5}
                      maxLength={LIMITE_DO_TEXTO + 200}
                      onChange={e => setTexto(e.target.value)}
                      aria-invalid={!!problema}
                      aria-describedby="ajuda-do-texto"
                    />
                    <p id="ajuda-do-texto" className={cn('m-0 text-xs', problema ? 'text-destructive' : TEXTO_SUAVE)}>
                      {problema ?? 'Escreva {nome} onde o nome do cliente deve entrar.'}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl bg-muted/50 p-3.5 text-sm leading-relaxed">
                    {previaDaMensagem(texto, nomeDaPrevia).map((p, i) => p.destaque
                      ? <span key={i} className="rounded-md bg-[#FBE9B5] px-1.5 py-px font-semibold text-[#5C3D00]">{p.texto}</span>
                      : <span key={i}>{p.texto}</span>)}
                  </div>
                )}
                <p className={cn('m-0 text-[13px] leading-normal', TEXTO_SUAVE)}>O nome de cada cliente entra no lugar de {nomeDaPrevia}.</p>

                <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                  {[
                    'Vai pelo canal de mensagens do app e fica registrada na conversa do cliente.',
                    'Só vai para quem está cadastrado e ativo.',
                    'No máximo 1 mensagem a cada 30 dias para cada cliente.',
                  ].map(linha => (
                    <li key={linha} className="flex items-start gap-2.5 text-[13px] leading-normal text-[#3F4A5E] dark:text-muted-foreground">
                      <Check className="mt-px h-[18px] w-[18px] flex-none text-[#1B7F4E]" strokeWidth={2.5} aria-hidden />
                      <span>{linha}</span>
                    </li>
                  ))}
                </ul>

                <Button
                  type="button"
                  className="min-h-11 w-full rounded-xl bg-[#203760] text-[15px] font-bold text-white hover:bg-[#172745] disabled:opacity-50"
                  disabled={marcadosQuePodem.length === 0 || !!problema}
                  onClick={() => setParaChamar(marcadosQuePodem.map(c => c.paciente_id))}
                >
                  {textoDoBotaoDeChamar(marcadosQuePodem.length)}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 w-full rounded-xl border-[1.5px] border-[#203760] text-sm font-semibold text-[#203760] dark:border-white/40 dark:text-white"
                  onClick={() => setEditando(v => !v)}
                >
                  {editando ? 'Ver como fica' : 'Editar o texto'}
                </Button>
                <p className={cn('m-0 text-center text-[13px] leading-normal', TEXTO_SUAVE)}>Você confirma antes de enviar.</p>
              </aside>
            </div>
          </>
        )}

        <AlertDialog open={paraChamar !== null} onOpenChange={aberto => { if (!aberto && !enviando) setParaChamar(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {idsParaChamar.length === 1 ? 'Chamar 1 cliente de volta?' : `Chamar ${idsParaChamar.length} clientes de volta?`}
              </AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="flex flex-col gap-3 text-sm">
                  <span>A mensagem sai agora, uma a cada 5 segundos, e fica registrada na conversa de cada cliente. Não dá para cancelar depois de enviar.</span>
                  <span className="rounded-xl bg-muted/50 p-3 leading-relaxed text-foreground">
                    {previaDaMensagem(texto, nomeDaPrevia).map((p, i) => p.destaque
                      ? <strong key={i}>{p.texto}</strong>
                      : <span key={i}>{p.texto}</span>)}
                  </span>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={enviando}>Voltar</AlertDialogCancel>
              <AlertDialogAction disabled={enviando} onClick={(evento) => { evento.preventDefault(); void enviar(); }}>
                {enviando ? 'Enviando…' : 'Enviar agora'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog open={paraAlta !== null} onOpenChange={aberto => { if (!aberto && !darAlta.isPending) setParaAlta(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Dar alta a {paraAlta ? nomeCompleto(paraAlta) : ''}?</AlertDialogTitle>
              <AlertDialogDescription>
                O cliente sai desta lista. O cadastro e o histórico continuam como estão, e você pode desfazer logo depois.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={darAlta.isPending}>Voltar</AlertDialogCancel>
              <AlertDialogAction disabled={darAlta.isPending} onClick={(evento) => { evento.preventDefault(); void confirmarAlta(); }}>
                Dar alta
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </AppLayout>
  );
}
