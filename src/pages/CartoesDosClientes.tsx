import { useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import AppLayout from '@/components/AppLayout';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import ConvitesDosClientes from '@/components/cartao/ConvitesDosClientes';
import EntregarRelatorio, { type AlvoDoRelatorio } from '@/components/cartao/EntregarRelatorio';
import GavetaDoCartao from '@/components/cartao/GavetaDoCartao';
import RankingDePontos from '@/components/cartao/RankingDePontos';
import TrocasDeBonus from '@/components/cartao/TrocasDeBonus';
import { Selo, SeloDaClassificacao, TEXTO_SUAVE } from '@/components/cartao/Selos';
import { useCartoesDosClientes, useEntregaDeBeneficio } from '@/hooks/useCartaoDaEquipe';
import { useTrocasPendentes } from '@/hooks/useBonusDaEquipe';
import { NOME_DA_CLASSIFICACAO, soOMes, textoDosMesesSeguidos, type ChaveDaClassificacao } from '@/lib/cartaoCuidado';
import {
  BENEFICIOS_VISIVEIS, FILTROS_DOS_CARTOES, ORDEM_DAS_CLASSIFICACOES, ORDENS_DO_RANKING, ORDENS_DOS_CARTOES, POR_PAGINA_DOS_CARTOES,
  beneficiosParaEntregar, contarFiltros, contarPorClassificacao, filtrarCartoes, nomeDoItem, ordenarCartoes, profissionaisDaLista,
  resumoDosCartoes, situacaoDoMes, textoDaSequenciaDoItem, textoDoPacoteNaLinha, textoDoRodapeDosCartoes, textoDoUltimoCarimbo,
  type EscopoDosCartoes, type FiltroDosCartoes, type ItemDoCartao, type OrdemDosCartoes, type VisaoDosCartoes,
} from '@/lib/cartaoDaEquipe';
import { iniciais } from '@/lib/clientesSumidos';
import { CHAVE_DO_RELATORIO } from '@/lib/relatorioDeEvolucao';
import { cn } from '@/lib/utils';

function Quadro({ chave, quantidade, pontos }: { chave: ChaveDaClassificacao; quantidade: number; pontos: number }) {
  const legenda = pontos <= 0 ? 'ainda sem ponto' : `a partir de ${pontos} ${pontos === 1 ? 'ponto' : 'pontos'}`;
  return (
    <div role="group" aria-label={NOME_DA_CLASSIFICACAO[chave]} className="flex min-w-0 flex-col gap-1.5 rounded-2xl border border-border bg-card px-3 py-3.5 sm:px-5 sm:py-[18px]">
      <SeloDaClassificacao classificacao={chave} className="self-start" />
      <span className="text-[30px] font-extrabold leading-[1.1] tracking-tight tabular-nums sm:text-[38px]">{quantidade}</span>
      <span className={cn('text-xs leading-snug sm:text-[13px]', TEXTO_SUAVE)}>{legenda}</span>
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

function CartaoDoResumo({ rotulo, valor, legenda }: { rotulo: string; valor: string; legenda: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-2xl border border-border bg-card px-5 py-4">
      <span className={cn('text-[11px] font-semibold uppercase tracking-[0.06em]', TEXTO_SUAVE)}>{rotulo}</span>
      <span className="text-[28px] font-extrabold leading-tight tracking-tight tabular-nums">{valor}</span>
      <span className={cn('text-xs', TEXTO_SUAVE)}>{legenda}</span>
    </div>
  );
}

function Alternador<T extends string>({ rotulo, opcoes, valor, aoEscolher }: {
  rotulo: string;
  opcoes: [T, ReactNode][];
  valor: T;
  aoEscolher: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={rotulo} className="flex rounded-2xl bg-[#EEF1F6] p-1 dark:bg-white/10">
      {opcoes.map(([chave, nome]) => (
        <button
          key={chave}
          type="button"
          aria-pressed={valor === chave}
          onClick={() => aoEscolher(chave)}
          className={cn(
            'min-h-10 rounded-xl px-4 text-sm font-semibold',
            valor === chave ? 'bg-card text-foreground shadow-sm' : 'text-[#566074] dark:text-muted-foreground',
          )}
        >
          {nome}
        </button>
      ))}
    </div>
  );
}

const TITULOS_DAS_VISOES: Record<VisaoDosCartoes, string> = {
  lista: 'Cartões dos clientes',
  ranking: 'Ranking de pontos',
  trocas: 'Trocas e bônus',
  convites: 'Convites dos clientes',
};

const TEXTOS_DAS_VISOES: Record<VisaoDosCartoes, string> = {
  lista: 'Quem está em cada classificação, quem pode perder a sequência, quantos pontos cada cliente tem e quais benefícios estão para entregar. Os números vêm dos registros do app, não de anotação manual.',
  ranking: 'Quem mais vem ao cuidado. Cada carimbo do cartão vale 1 ponto (até 6 por mês). Só a equipe vê esta tela: o cliente não vê a posição de ninguém.',
  trocas: 'O que os clientes pediram com os bônus e ainda não foi entregue. Quem atende e a recepção entregam; o saldo de cada cliente só aparece para o administrador e o profissional responsável.',
  convites: 'Quem convidou quem, como o convite entrou e em que ponto está. A equipe não precisa fazer nada para o bônus sair: o servidor paga quando a 1ª sessão é marcada como atendida.',
};

export default function CartoesDosClientes() {
  const [parametros, setParametros] = useSearchParams();
  const visaoPedida = parametros.get('visao');
  const visao: VisaoDosCartoes = visaoPedida === 'ranking' || visaoPedida === 'trocas' || visaoPedida === 'convites' ? visaoPedida : 'lista';
  const dosCartoes = visao === 'lista' || visao === 'ranking';
  const trocasPendentes = useTrocasPendentes();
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
  const [ordem, setOrdem] = useState<OrdemDosCartoes>('pontos');
  const [metricaDoRanking, setMetricaDoRanking] = useState<OrdemDosCartoes>('pontos');
  const [cartaoDoCliente, setCartaoDoCliente] = useState<{ id: string; nome: string } | null>(null);
  const [todosOsBeneficios, setTodosOsBeneficios] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const itens = useMemo(() => data?.itens ?? [], [data]);
  const porClassificacao = useMemo(() => contarPorClassificacao(itens), [itens]);
  const filtros = useMemo(() => contarFiltros(itens), [itens]);
  const profissionais = useMemo(() => profissionaisDaLista(itens), [itens]);
  const filtrados = useMemo(
    () => filtrarCartoes(itens, { filtro, profissionalId, busca }),
    [itens, filtro, profissionalId, busca],
  );
  const ordenados = useMemo(() => ordenarCartoes(filtrados, ordem), [filtrados, ordem]);
  const pagina = ordenados.slice(0, visiveis);
  const resumo = useMemo(() => resumoDosCartoes(itens), [itens]);
  const doRanking = useMemo(
    () => ordenarCartoes(filtrarCartoes(itens, { filtro: 'todos', profissionalId, busca: '' }), metricaDoRanking),
    [itens, profissionalId, metricaDoRanking],
  );
  const paraEntregar = useMemo(
    () => (data ? beneficiosParaEntregar(filtrarCartoes(itens, { filtro: 'todos', profissionalId, busca: '' }), data.mes, data.niveis) : []),
    [data, itens, profissionalId],
  );
  const beneficiosMostrados = todosOsBeneficios ? paraEntregar : paraEntregar.slice(0, BENEFICIOS_VISIVEIS);
  const pontosDaClassificacao = (chave: ChaveDaClassificacao) =>
    data?.classificacoes.find(c => c.chave === chave)?.pontos ?? 0;

  const trocarEscopo = (novo: EscopoDosCartoes) => {
    setEscopo(novo);
    setFiltro('todos');
    setProfissionalId('');
    setBusca('');
    setVisiveis(POR_PAGINA_DOS_CARTOES);
  };
  const escolherFiltro = (novo: FiltroDosCartoes) => { setFiltro(novo); setVisiveis(POR_PAGINA_DOS_CARTOES); };
  const trocarVisao = (nova: VisaoDosCartoes) => {
    setVisiveis(POR_PAGINA_DOS_CARTOES);
    setParametros(anteriores => {
      const proximos = new URLSearchParams(anteriores);
      if (nova === 'lista') proximos.delete('visao');
      else proximos.set('visao', nova);
      return proximos;
    }, { replace: true });
  };
  const abrirCartao = (item: ItemDoCartao) => setCartaoDoCliente({ id: item.paciente_id, nome: nomeDoItem(item) });

  const [relatorio, setRelatorio] = useState<AlvoDoRelatorio | null>(null);
  const abrirRelatorio = (b: ReturnType<typeof beneficiosParaEntregar>[number]) => setRelatorio({
    pacienteId: b.paciente_id,
    nomeDoCliente: nomeDoItem(b),
    profissionalNome: b.profissional_nome,
    tituloDoRelatorio: b.titulo,
    reenvio: false,
  });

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
            <h1 className="h-page">{TITULOS_DAS_VISOES[visao]}</h1>
            <p className={cn('m-0 max-w-[62ch] text-[15px] leading-normal', TEXTO_SUAVE)}>{TEXTOS_DAS_VISOES[visao]}</p>
          </div>
          <div className="flex flex-col items-start gap-2 sm:items-end">
            {podeVerAClinica && dosCartoes && (
              <Alternador<EscopoDosCartoes>
                rotulo="Quais clientes mostrar"
                opcoes={[['meus', 'Meus clientes'], ['clinica', 'Clínica toda']]}
                valor={escopo}
                aoEscolher={trocarEscopo}
              />
            )}
            <Alternador<VisaoDosCartoes>
              rotulo="Como mostrar"
              opcoes={[
                ['lista', 'Lista'],
                ['ranking', 'Ranking de pontos'],
                ['trocas', (
                  <span className="flex items-center gap-2">
                    Trocas e bônus
                    {trocasPendentes > 0 && (
                      <span
                        className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#F2C45A] px-1.5 text-xs font-bold text-[#172745]"
                        aria-label={`${trocasPendentes} ${trocasPendentes === 1 ? 'troca para entregar' : 'trocas para entregar'}`}
                      >
                        {trocasPendentes}
                      </span>
                    )}
                  </span>
                )],
                ['convites', 'Convites'],
              ]}
              valor={visao}
              aoEscolher={trocarVisao}
            />
          </div>
        </header>

        {dosCartoes && isError && (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
            <span>Não consegui carregar os cartões agora. Confira a conexão e tente de novo.</span>
            <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => void refetch()}>Tentar de novo</Button>
          </div>
        )}

        {dosCartoes && isPending && !isError && (
          <div className="flex flex-col gap-4" aria-busy="true" aria-label="Carregando">
            <Skeleton className="h-28 w-full rounded-2xl" />
            <Skeleton className="h-64 w-full rounded-2xl" />
          </div>
        )}

        {visao === 'trocas' && <TrocasDeBonus />}

        {visao === 'convites' && <ConvitesDosClientes />}

        {data && visao === 'ranking' && (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <Alternador<OrdemDosCartoes>
                rotulo="Ordenar o ranking por"
                opcoes={ORDENS_DOS_CARTOES.filter(([chave]) => ORDENS_DO_RANKING.includes(chave)).map(([chave, nome]) => [
                  chave,
                  chave === 'pontos' ? 'Pontos no total' : chave === 'carimbos' ? `Carimbos em ${soOMes(data.mes).toLowerCase()}` : nome,
                ] as [OrdemDosCartoes, string])}
                valor={metricaDoRanking}
                aoEscolher={m => { setMetricaDoRanking(m); setVisiveis(POR_PAGINA_DOS_CARTOES); }}
              />
              {profissionais.length > 1 && (
                <select
                  aria-label="Filtrar por profissional"
                  value={profissionalId}
                  onChange={e => { setProfissionalId(e.target.value); setVisiveis(POR_PAGINA_DOS_CARTOES); }}
                  className="min-h-10 rounded-xl border border-[#C9CFDA] bg-card px-3 text-sm sm:ml-auto"
                >
                  <option value="">Todos os profissionais</option>
                  {profissionais.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </select>
              )}
            </div>
            {data.truncado && (
              <p role="status" className="m-0 rounded-xl bg-[#FDF1D6] px-4 py-3 text-sm text-[#8A5A00] dark:bg-amber-900/30 dark:text-amber-200">
                A clínica tem {data.total_clientes} clientes e o ranking mostra os 500 primeiros, por ordem alfabética.
              </p>
            )}
            <RankingDePontos
              itens={doRanking}
              ordem={metricaDoRanking}
              niveis={data.niveis}
              visiveis={visiveis}
              porPagina={POR_PAGINA_DOS_CARTOES}
              aoMostrarMais={() => setVisiveis(v => v + POR_PAGINA_DOS_CARTOES)}
              aoVer={abrirCartao}
            />
          </>
        )}

        {data && visao === 'lista' && (
          <>
            <section aria-labelledby="titulo-das-classificacoes" className="flex flex-col gap-3">
              <h2 id="titulo-das-classificacoes" className="text-[15px] font-bold tracking-tight">Clientes em cada classificação</h2>
              <div role="group" aria-label="Clientes em cada classificação" className="grid grid-cols-3 gap-2 sm:gap-4 sm:[grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
                {ORDEM_DAS_CLASSIFICACOES.map(chave => (
                  <Quadro key={chave} chave={chave} quantidade={porClassificacao[chave]} pontos={pontosDaClassificacao(chave)} />
                ))}
              </div>
            </section>

            <div role="group" aria-label="Resumo do mês" className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr))]">
              <CartaoDoResumo
                rotulo={`Carimbos em ${soOMes(data.mes).toLowerCase()}`}
                valor={resumo.carimbos.toLocaleString('pt-BR')}
                legenda={`de ${resumo.clientes} ${resumo.clientes === 1 ? 'cliente' : 'clientes'} · média ${resumo.mediaDeCarimbos}`}
              />
              <CartaoDoResumo
                rotulo="Com mês completo"
                valor={String(resumo.completos)}
                legenda={`${resumo.porcentagemDosCompletos}% dos clientes`}
              />
              <CartaoDoResumo rotulo="Podem perder a sequência" valor={String(resumo.emRisco)} legenda="faltam carimbos e o mês acaba" />
              <CartaoDoResumo
                rotulo={escopo === 'clinica' ? 'Pontos da clínica' : 'Pontos dos meus clientes'}
                valor={resumo.pontos.toLocaleString('pt-BR')}
                legenda="carimbos somados no total"
              />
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
                <label className="flex items-center gap-2 text-sm sm:ml-auto">
                  <span className={TEXTO_SUAVE}>Ordenar por</span>
                  <select
                    aria-label="Ordenar por"
                    value={ordem}
                    onChange={e => { setOrdem(e.target.value as OrdemDosCartoes); setVisiveis(POR_PAGINA_DOS_CARTOES); }}
                    className="min-h-10 rounded-xl border-2 border-[#B7860B] bg-card px-3 text-sm font-semibold"
                  >
                    {ORDENS_DOS_CARTOES.map(([chave, nome]) => <option key={chave} value={chave}>{nome}</option>)}
                  </select>
                </label>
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
                    <table className="table w-full min-w-[840px] border-collapse text-left">
                      <caption className="sr-only">Cartão de cuidado de cada cliente</caption>
                      <thead>
                        <tr className="bg-[#F3F5F8] text-xs font-semibold uppercase tracking-[0.06em] text-[#566074] dark:bg-white/5 dark:text-muted-foreground">
                          <th scope="col" className="w-[20%] px-3.5 py-3">Cliente</th>
                          <th scope="col" className="w-[13%] px-3.5 py-3">Classificação</th>
                          <th scope="col" className="w-[9%] bg-[#FFF3CC] px-3.5 py-3 text-[#7A5600] dark:bg-yellow-900/20 dark:text-yellow-200">Pontos</th>
                          <th scope="col" className="w-[15%] px-3.5 py-3">{soOMes(data.mes)}</th>
                          <th scope="col" className="w-[17%] px-3.5 py-3">Pacote</th>
                          <th scope="col" className="w-[14%] px-3.5 py-3">Situação</th>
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
                                  <span className="hidden h-9 w-9 flex-none items-center justify-center rounded-full bg-[#E6EEF8] text-[13px] font-bold text-[#203760] sm:flex dark:bg-white/10 dark:text-white" aria-hidden>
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
                                  <SeloDaClassificacao classificacao={item.classificacao} />
                                  <span className={cn('text-xs', TEXTO_SUAVE)}>{textoDaSequenciaDoItem(item)}</span>
                                </div>
                              </td>
                              <td className="px-3.5 py-3 text-[17px] font-extrabold tabular-nums">{item.pontos.toLocaleString('pt-BR')}</td>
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
                                  onClick={() => abrirCartao(item)}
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
                    <span className={cn('text-[13px]', TEXTO_SUAVE)}>{textoDoRodapeDosCartoes(pagina.length, ordenados.length, ordem)}</span>
                    {ordenados.length > pagina.length && (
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
                  Quem alcançou a sequência do benefício e ainda não recebeu neste mês. Marcar como entregue evita entregar duas vezes.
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
                          <Selo tom="neutro">{textoDosMesesSeguidos(b.meses)}</Selo>
                        </span>
                        <span className={cn('text-sm', TEXTO_SUAVE)}>{b.titulo}</span>
                        {b.chave === CHAVE_DO_RELATORIO ? (
                          <Button
                            type="button"
                            className="min-h-11 rounded-[10px] bg-[#203760] px-4 text-[13px] font-semibold text-white hover:bg-[#1A2D50]"
                            aria-label={`Entregar relatório: ${b.titulo}, de ${nomeDoItem(b)}`}
                            onClick={() => abrirRelatorio(b)}
                          >
                            Entregar relatório
                          </Button>
                        ) : (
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
                        )}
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
      {relatorio && <EntregarRelatorio alvo={relatorio} aoFechar={() => setRelatorio(null)} />}
      <GavetaDoCartao
        pacienteId={cartaoDoCliente?.id ?? null}
        nomeDoCliente={cartaoDoCliente?.nome}
        aoFechar={() => setCartaoDoCliente(null)}
        comVerTodos={false}
      />
    </AppLayout>
  );
}

