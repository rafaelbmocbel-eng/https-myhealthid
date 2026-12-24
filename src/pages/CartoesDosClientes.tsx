import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import AppLayout from '@/components/AppLayout';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Selo, SeloDoNivel, TEXTO_SUAVE } from '@/components/cartao/Selos';
import { useCartoesDosClientes, useEntregaDeBeneficio } from '@/hooks/useCartaoDaEquipe';
import { NOME_DO_NIVEL, soOMes } from '@/lib/cartaoCuidado';
import {
  BENEFICIOS_VISIVEIS, FILTROS_DOS_CARTOES, ORDEM_DOS_NIVEIS, POR_PAGINA_DOS_CARTOES, beneficiosParaEntregar,
  contarFiltros, contarPorNivel, filtrarCartoes, nomeDoItem, profissionaisDaLista, situacaoDoMes, textoDaSequenciaDoItem,
  textoDoPacoteNaLinha, textoDoRodapeDosCartoes, textoDoUltimoCarimbo, type EscopoDosCartoes, type FiltroDosCartoes,
  type ItemDoCartao,
} from '@/lib/cartaoDaEquipe';
import { iniciais } from '@/lib/clientesSumidos';
import { cn } from '@/lib/utils';

function Quadro({ chave, quantidade, meses }: { chave: (typeof ORDEM_DOS_NIVEIS)[number]; quantidade: number; meses: number | null }) {
  const legenda = meses === null ? 'Ainda sem mês completo' : `${meses} ${meses === 1 ? 'mês seguido' : 'meses seguidos'}`;
  return (
    <div role="group" aria-label={chave === 'sem_nivel' ? 'Sem nível' : NOME_DO_NIVEL[chave]} className="flex flex-col gap-1.5 rounded-2xl border border-border bg-card px-5 py-[18px]">
      <SeloDoNivel nivel={chave === 'sem_nivel' ? null : chave} className="self-start" />
      <span className="text-[38px] font-extrabold leading-[1.1] tracking-tight tabular-nums">{quantidade}</span>
      <span className={cn('text-[13px]', TEXTO_SUAVE)}>{legenda}</span>
    </div>
  );
}

function Carimbos({ item }: { item: ItemDoCartao }) {
  if (item.situacao === 'pausa') {
    return (
      <div className="flex flex-col gap-0.5">
        <span className="text-sm">Pausado</span>
        <span className={cn('text-xs', TEXTO_SUAVE)}>{textoDoUltimoCarimbo(item)}</span>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-0.5">
      <span className="flex items-center gap-1.5">
        <span className="flex gap-0.5" aria-hidden>
          {Array.from({ length: item.meta }, (_, i) => (
            <span
              key={i}
              className={cn('h-3 w-3 rounded-full', i < item.total ? 'bg-[#F2C45A]' : 'border border-dashed border-[#AEB6C4]')}
            />
          ))}
        </span>
        <span className="text-sm tabular-nums">{item.total}/{item.meta}</span>
      </span>
      <span className={cn('text-xs', TEXTO_SUAVE)}>{textoDoUltimoCarimbo(item)}</span>
    </div>
  );
}

function PacoteNaLinha({ item }: { item: ItemDoCartao }) {
  const t = textoDoPacoteNaLinha(item.pacote);
  return (
    <div className="flex flex-col items-start gap-1">
      {t.barra && (
        <div className="flex flex-col gap-1">
          <span className="text-sm font-bold">restam {t.barra.restantes} de {t.barra.total}</span>
          <span className="h-1 w-20 overflow-hidden rounded-full bg-[#E7EAF0] dark:bg-white/15" aria-hidden>
            <span
              className="block h-full rounded-full bg-[#203760] dark:bg-[#8FB2F0]"
              style={{ width: `${t.barra.total > 0 ? Math.min(100, (t.barra.restantes / t.barra.total) * 100) : 0}%` }}
            />
          </span>
        </div>
      )}
      {t.chip && <Selo tom={t.tom}>{t.chip}</Selo>}
      {t.detalhe && <span className={cn('text-xs', TEXTO_SUAVE)}>{t.detalhe}</span>}
      {t.semCobranca && <Selo tom="perigo">{t.semCobranca}</Selo>}
    </div>
  );
}

export default function CartoesDosClientes() {
  const navigate = useNavigate();
  const [escopo, setEscopo] = useState<EscopoDosCartoes>('meus');
  const meus = useCartoesDosClientes('meus');
  const clinica = useCartoesDosClientes('clinica', escopo === 'clinica');
  const { marcar } = useEntregaDeBeneficio();
  const atual = escopo === 'clinica' ? clinica : meus;
  const { data, isPending, isError, refetch } = atual;
  const podeVerAClinica = meus.data?.clinica_toda === true;

  const [filtro, setFiltro] = useState<FiltroDosCartoes>('todos');
  const [profissionalId, setProfissionalId] = useState('');
  const [busca, setBusca] = useState('');
  const [visiveis, setVisiveis] = useState(POR_PAGINA_DOS_CARTOES);
  const [todosOsBeneficios, setTodosOsBeneficios] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const itens = useMemo(() => data?.itens ?? [], [data]);
  const niveis = useMemo(() => contarPorNivel(itens), [itens]);
  const filtros = useMemo(() => contarFiltros(itens), [itens]);
  const profissionais = useMemo(() => profissionaisDaLista(itens), [itens]);
  const filtrados = useMemo(
    () => filtrarCartoes(itens, { filtro, profissionalId, busca }),
    [itens, filtro, profissionalId, busca],
  );
  const pagina = filtrados.slice(0, visiveis);
  const paraEntregar = useMemo(
    () => (data ? beneficiosParaEntregar(filtrarCartoes(itens, { filtro: 'todos', profissionalId, busca: '' }), data.mes) : []),
    [data, itens, profissionalId],
  );
  const beneficiosMostrados = todosOsBeneficios ? paraEntregar : paraEntregar.slice(0, BENEFICIOS_VISIVEIS);
  const mesesDoNivel = (chave: (typeof ORDEM_DOS_NIVEIS)[number]) =>
    chave === 'sem_nivel' ? null : data?.niveis.find(n => n.chave === chave)?.meses ?? null;

  const trocarEscopo = (novo: EscopoDosCartoes) => {
    setEscopo(novo);
    setFiltro('todos');
    setProfissionalId('');
    setBusca('');
    setVisiveis(POR_PAGINA_DOS_CARTOES);
  };
  const escolherFiltro = (novo: FiltroDosCartoes) => { setFiltro(novo); setVisiveis(POR_PAGINA_DOS_CARTOES); };

  const entregar = async (b: ReturnType<typeof beneficiosParaEntregar>[number]) => {
    const chaveDaLinha = `${b.paciente_id}:${b.chave}`;
    setOcupado(chaveDaLinha);
    try {
      await marcar.mutateAsync({ pacienteId: b.paciente_id, beneficio: b.chave });
      toast.success(`${b.titulo}, de ${nomeDoItem(b)}, marcado como entregue.`);
    } catch (e) {
      console.error('[CartoesDosClientes] marcar benefício falhou:', e);
      toast.error('Não consegui marcar como entregue. Nada foi gravado. Tente de novo em instantes.');
    } finally {
      setOcupado(null);
    }
  };

  return (
    <AppLayout>
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <h1 className="h-page">Cartões dos clientes</h1>
            <p className={cn('m-0 max-w-[62ch] text-[15px] leading-normal', TEXTO_SUAVE)}>
              Quem está em cada nível, quem pode perder a sequência e quais benefícios estão para entregar. Os números vêm dos registros do app, não de anotação manual.
            </p>
          </div>
          {podeVerAClinica && (
            <div role="group" aria-label="Quais clientes mostrar" className="flex rounded-2xl bg-[#EEF1F6] p-1 dark:bg-white/10">
              {([['meus', 'Meus clientes'], ['clinica', 'Clínica toda']] as [EscopoDosCartoes, string][]).map(([chave, rotulo]) => (
                <button
                  key={chave}
                  type="button"
                  aria-pressed={escopo === chave}
                  onClick={() => trocarEscopo(chave)}
                  className={cn(
                    'min-h-10 rounded-xl px-4 text-sm font-semibold',
                    escopo === chave ? 'bg-card text-foreground shadow-sm' : 'text-[#566074] dark:text-muted-foreground',
                  )}
                >
                  {rotulo}
                </button>
              ))}
            </div>
          )}
        </header>

        {isError && (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
            <span>Não consegui carregar os cartões agora. Confira a conexão e tente de novo.</span>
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
            <div role="group" aria-label="Clientes em cada nível" className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(170px,100%),1fr))]">
              {ORDEM_DOS_NIVEIS.map(chave => (
                <Quadro key={chave} chave={chave} quantidade={niveis[chave]} meses={mesesDoNivel(chave)} />
              ))}
            </div>

            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar a lista">
                {FILTROS_DOS_CARTOES.map(([chave, rotulo]) => (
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
                    {rotulo} <span className={cn('tabular-nums', filtro === chave ? 'opacity-85' : TEXTO_SUAVE)}>{filtros[chave]}</span>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-3">
                {profissionais.length > 1 && (
                  <select
                    aria-label="Filtrar por profissional"
                    value={profissionalId}
                    onChange={e => { setProfissionalId(e.target.value); setVisiveis(POR_PAGINA_DOS_CARTOES); }}
                    className="min-h-10 rounded-xl border border-[#C9CFDA] bg-card px-3 text-sm"
                  >
                    <option value="">Todos os profissionais</option>
                    {profissionais.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
                  </select>
                )}
                <input
                  type="search"
                  aria-label="Buscar cliente"
                  placeholder="Buscar cliente"
                  value={busca}
                  onChange={e => { setBusca(e.target.value); setVisiveis(POR_PAGINA_DOS_CARTOES); }}
                  className="min-h-10 w-60 max-w-full rounded-xl border border-[#C9CFDA] bg-card px-3.5 text-sm"
                />
              </div>
            </div>

            {data.truncado && (
              <p role="status" className="m-0 rounded-xl bg-[#FDF1D6] px-4 py-3 text-sm text-[#8A5A00] dark:bg-amber-900/30 dark:text-amber-200">
                A clínica tem {data.total_clientes} clientes e esta página mostra os 500 primeiros, por ordem alfabética. Use a busca para achar os outros.
              </p>
            )}

            <section aria-label="Cartões de cuidado dos clientes" className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card">
              {itens.length === 0 ? (
                <p className="m-0 p-8 text-center text-sm">
                  {escopo === 'clinica'
                    ? 'Ainda não há clientes da clínica que você possa ver aqui.'
                    : 'Você ainda não tem clientes ativos. Os cartões aparecem aqui assim que houver cliente cadastrado.'}
                </p>
              ) : filtrados.length === 0 ? (
                <p className="m-0 p-8 text-center text-sm">Nenhum cliente encontrado com este filtro ou esta busca.</p>
              ) : (
                <>
                  <div className="relative overflow-x-auto">
                    <table className="table w-full min-w-[760px] border-collapse text-left">
                      <caption className="sr-only">Cartão de cuidado de cada cliente</caption>
                      <thead>
                        <tr className="bg-[#F3F5F8] text-xs font-semibold uppercase tracking-[0.06em] text-[#566074] dark:bg-white/5 dark:text-muted-foreground">
                          <th scope="col" className="w-[22%] px-3.5 py-3">Cliente</th>
                          <th scope="col" className="w-[14%] px-3.5 py-3">Nível</th>
                          <th scope="col" className="w-[17%] px-3.5 py-3">{soOMes(data.mes)}</th>
                          <th scope="col" className="w-[19%] px-3.5 py-3">Pacote</th>
                          <th scope="col" className="w-[16%] px-3.5 py-3">Situação</th>
                          <th scope="col" className="w-[12%] px-3.5 py-3"><span className="sr-only">Ações</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {pagina.map(item => {
                          const situacao = situacaoDoMes(item);
                          return (
                            <tr key={item.paciente_id} className="border-b border-[#E7EAF0] align-middle last:border-b-0 dark:border-border">
                              <th scope="row" className="px-3.5 py-3 font-normal">
                                <div className="flex items-center gap-2.5">
                                  <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-[#E6EEF8] text-[13px] font-bold text-[#203760] dark:bg-white/10 dark:text-white" aria-hidden>
                                    {iniciais(item)}
                                  </span>
                                  <span className="flex min-w-0 flex-col">
                                    <span className="text-sm font-semibold">{nomeDoItem(item)}</span>
                                    {item.profissional_nome && <span className={cn('text-xs', TEXTO_SUAVE)}>{item.profissional_nome}</span>}
                                  </span>
                                </div>
                              </th>
                              <td className="px-3.5 py-3">
                                <div className="flex flex-col items-start gap-1">
                                  <SeloDoNivel nivel={item.nivel} />
                                  <span className={cn('text-xs', TEXTO_SUAVE)}>{textoDaSequenciaDoItem(item)}</span>
                                </div>
                              </td>
                              <td className="px-3.5 py-3"><Carimbos item={item} /></td>
                              <td className="px-3.5 py-3"><PacoteNaLinha item={item} /></td>
                              <td className="px-3.5 py-3">
                                <div className="flex flex-col items-start gap-1">
                                  <Selo tom={situacao.tom}>{situacao.texto}</Selo>
                                  {situacao.detalhe && <span className={cn('text-xs', TEXTO_SUAVE)}>{situacao.detalhe}</span>}
                                </div>
                              </td>
                              <td className="px-3.5 py-3">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="min-h-10 rounded-[10px] border-[1.5px] border-[#203760] px-3 text-[13px] font-semibold text-[#203760] dark:border-white/40 dark:text-white"
                                  aria-label={`Ver o cartão de ${nomeDoItem(item)}`}
                                  onClick={() => navigate(`/pacientes/${item.paciente_id}`)}
                                >
                                  Ver cartão
                                </Button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E7EAF0] px-3.5 py-3 dark:border-border">
                    <span className={cn('text-[13px]', TEXTO_SUAVE)}>{textoDoRodapeDosCartoes(pagina.length, filtrados.length)}</span>
                    {filtrados.length > pagina.length && (
                      <Button type="button" variant="outline" className="min-h-10 rounded-[10px] border-[#C9CFDA] px-4 text-[13px] font-semibold" onClick={() => setVisiveis(v => v + POR_PAGINA_DOS_CARTOES)}>
                        Mostrar mais {POR_PAGINA_DOS_CARTOES}
                      </Button>
                    )}
                  </div>
                </>
              )}
            </section>

            <section aria-label="Benefícios para entregar" className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
              <div className="flex flex-col gap-1">
                <h2 className="text-[17px] font-bold tracking-tight">Benefícios para entregar</h2>
                <p className={cn('m-0 max-w-[62ch] text-[13px] leading-normal', TEXTO_SUAVE)}>
                  Quem alcançou o nível e ainda não recebeu o benefício deste mês. Marcar como entregue evita entregar duas vezes.
                </p>
              </div>
              {paraEntregar.length === 0 ? (
                <p className={cn('m-0 text-sm', TEXTO_SUAVE)}>Nenhum benefício para entregar neste mês.</p>
              ) : (
                <>
                  <ul className="m-0 grid list-none gap-x-8 gap-y-5 p-0 [grid-template-columns:repeat(auto-fill,minmax(min(260px,100%),1fr))]">
                    {beneficiosMostrados.map(b => (
                      <li key={`${b.paciente_id}:${b.chave}`} className="flex flex-col items-start gap-2 border-b border-[#E7EAF0] pb-4 dark:border-border">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-[15px] font-bold">{nomeDoItem(b)}</span>
                          <SeloDoNivel nivel={b.nivel} />
                        </span>
                        <span className={cn('text-sm', TEXTO_SUAVE)}>{b.titulo}</span>
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11 rounded-[10px] border-[1.5px] border-[#203760] px-4 text-[13px] font-semibold text-[#203760] dark:border-white/40 dark:text-white"
                          disabled={ocupado === `${b.paciente_id}:${b.chave}`}
                          aria-label={`Marcar como entregue: ${b.titulo}, de ${nomeDoItem(b)}`}
                          onClick={() => void entregar(b)}
                        >
                          Marcar como entregue
                        </Button>
                      </li>
                    ))}
                  </ul>
                  {paraEntregar.length > BENEFICIOS_VISIVEIS && (
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-10 self-start rounded-[10px] border-[#C9CFDA] px-4 text-[13px] font-semibold"
                      onClick={() => setTodosOsBeneficios(v => !v)}
                    >
                      {todosOsBeneficios ? 'Mostrar menos' : `Ver todos (${paraEntregar.length})`}
                    </Button>
                  )}
                </>
              )}
            </section>
          </>
        )}
      </div>
    </AppLayout>
  );
}

