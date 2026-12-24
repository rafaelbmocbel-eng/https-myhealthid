import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { TEXTO_SUAVE } from '@/components/cartao/Selos';
import { useAcoesDeTroca, useTrocasDaEquipe } from '@/hooks/useBonusDaEquipe';
import {
  MOTIVO_MAXIMO_DA_RECUSA, custoEstimadoDoMes, dataCurtaDoBonus, filtrarTrocas, formatarReaisCurto, textoDoErroDaEquipe,
  textoDoItemNaTroca, textoDoPedidoEm, textoDoPrazoDaTroca, textoDosMaisEntregues, textoDeQuemEntregou,
  type TrocaParaEntregar, type TrocasDaEquipe,
} from '@/lib/bonusDaEquipe';
import { textoDeBonus } from '@/lib/bonusDoCliente';
import { iniciais } from '@/lib/clientesSumidos';
import { cn } from '@/lib/utils';

function hojeEmTexto(agora: Date): string {
  const d = (n: number) => String(n).padStart(2, '0');
  return `${agora.getFullYear()}-${d(agora.getMonth() + 1)}-${d(agora.getDate())}`;
}

function Bloco({ rotulo, valor, legenda, destaque }: { rotulo: string; valor: string; legenda: string; destaque?: boolean }) {
  return (
    <div className={cn('flex flex-col gap-0.5 rounded-2xl border bg-card px-5 py-4', destaque ? 'border-[#E0B13C]' : 'border-border')}>
      <span className={cn('text-[11px] font-semibold uppercase tracking-[0.06em]', TEXTO_SUAVE)}>{rotulo}</span>
      <span className="text-[28px] font-extrabold leading-tight tracking-tight tabular-nums">{valor}</span>
      <span className={cn('text-xs', TEXTO_SUAVE)}>{legenda}</span>
    </div>
  );
}

function Resumo({ dados }: { dados: TrocasDaEquipe }) {
  const r = dados.resumo;
  const custo = custoEstimadoDoMes(r);
  const itens = [
    <Bloco
      key="entregar"
      destaque={r.para_entregar > 0}
      rotulo="Trocas para entregar"
      valor={String(r.para_entregar)}
      legenda={r.para_entregar === 1 ? 'pedida e ainda não entregue' : 'pedidas e ainda não entregues'}
    />,
    ...(r.em_circulacao !== null ? [
      <Bloco key="circulacao" rotulo="Bônus em circulação" valor={r.em_circulacao.toLocaleString('pt-BR')} legenda="saldo somado de todos os clientes" />,
    ] : []),
    <Bloco
      key="entregues"
      rotulo="Entregues neste mês"
      valor={String(r.entregues_no_mes)}
      legenda={textoDosMaisEntregues(r.por_item)}
    />,
    ...(custo !== null && r.valor_do_bonus !== null ? [
      <Bloco
        key="custo"
        rotulo="Custo estimado do mês"
        valor={formatarReaisCurto(custo)}
        legenda={`${textoDeBonus(r.bonus_entregues_no_mes)} entregues · 1 bônus ≈ ${formatarReaisCurto(r.valor_do_bonus)}`}
      />,
    ] : []),
  ];
  return (
    <div role="group" aria-label="Resumo das trocas" className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(210px,100%),1fr))]">
      {itens}
    </div>
  );
}

function AvisoDoPrograma({ dados }: { dados: TrocasDaEquipe }) {
  const mensagem = !dados.programa_existe
    ? (dados.e_dono ? 'O programa de bônus ainda não foi criado.' : 'O administrador ainda não criou o programa de bônus.')
    : (dados.e_dono ? 'O programa de bônus está desligado. Os clientes não ganham nem trocam bônus.' : 'O programa de bônus está desligado.');
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E0B13C] bg-[#FFF8E1] p-4 text-sm text-[#5C4300] dark:bg-yellow-900/20 dark:text-yellow-100">
      <span>{mensagem}</span>
      {dados.e_dono && (
        <Button asChild variant="outline" size="sm" className="min-h-10">
          <Link to="/configuracoes/bonus">Abrir as regras dos bônus</Link>
        </Button>
      )}
    </div>
  );
}

export default function TrocasDeBonus() {
  const { data, isPending, isError, refetch } = useTrocasDaEquipe();
  const { entregar, recusar } = useAcoesDeTroca();
  const [busca, setBusca] = useState('');
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [recusando, setRecusando] = useState<TrocaParaEntregar | null>(null);
  const [motivo, setMotivo] = useState('');
  const agora = useMemo(() => new Date(), []);
  const hoje = hojeEmTexto(agora);

  const pendentes = useMemo(() => filtrarTrocas(data?.pendentes ?? [], busca), [data, busca]);

  const entregue = async (t: TrocaParaEntregar) => {
    setOcupado(t.id);
    try {
      await entregar.mutateAsync(t.id);
      toast.success(`${t.item_nome}, de ${t.paciente_nome}, marcado como entregue.`);
    } catch (e) {
      console.error('[TrocasDeBonus] entregar falhou:', e);
      toast.error(textoDoErroDaEquipe(e instanceof Error ? e.message : undefined));
    } finally {
      setOcupado(null);
    }
  };

  const confirmarRecusa = async () => {
    if (!recusando) return;
    const t = recusando;
    setOcupado(t.id);
    try {
      await recusar.mutateAsync({ trocaId: t.id, motivo });
      toast.success(`Pedido recusado. Os ${textoDeBonus(t.custo)} voltaram para ${t.paciente_nome}.`);
      setRecusando(null);
      setMotivo('');
    } catch (e) {
      console.error('[TrocasDeBonus] recusar falhou:', e);
      toast.error(textoDoErroDaEquipe(e instanceof Error ? e.message : undefined));
    } finally {
      setOcupado(null);
    }
  };

  if (isError) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
        <span>Não consegui carregar as trocas agora. Confira a conexão e tente de novo.</span>
        <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => void refetch()}>Tentar de novo</Button>
      </div>
    );
  }

  if (isPending || !data) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true" aria-label="Carregando as trocas">
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {!data.programa_ativo && <AvisoDoPrograma dados={data} />}
      <Resumo dados={data} />

      <section aria-label="Trocas para entregar" className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex flex-wrap items-end justify-between gap-3 px-5 pb-3 pt-5">
          <div className="flex flex-col gap-1">
            <h2 className="text-[17px] font-bold tracking-tight">Trocas para entregar</h2>
            <p className={cn('m-0 max-w-[62ch] text-[13.5px] leading-normal', TEXTO_SUAVE)}>
              Confira o código com o cliente e marque quando entregar. Só então os bônus saem do saldo dele de vez.
            </p>
          </div>
          <input
            type="search"
            aria-label="Buscar por cliente ou código"
            placeholder="Buscar por cliente ou código"
            value={busca}
            onChange={e => setBusca(e.target.value)}
            className="min-h-10 w-64 max-w-full rounded-xl border border-[#C9CFDA] bg-card px-3.5 text-sm"
          />
        </div>

        {data.pendentes.length === 0 ? (
          <p className="m-0 border-t border-border p-8 text-center text-sm">Nenhuma troca esperando entrega. Quando um cliente pedir, ela aparece aqui.</p>
        ) : pendentes.length === 0 ? (
          <p className="m-0 border-t border-border p-8 text-center text-sm">Nenhum pedido encontrado com esta busca.</p>
        ) : (
          <div className="overflow-x-auto border-t border-border">
            <table className="table w-full min-w-[820px] border-collapse text-left">
              <caption className="sr-only">Pedidos de troca de bônus que esperam entrega</caption>
              <thead>
                <tr className="bg-[#F3F5F8] text-xs font-semibold uppercase tracking-[0.06em] text-[#566074] dark:bg-white/5 dark:text-muted-foreground">
                  <th scope="col" className="px-4 py-3">Cliente</th>
                  <th scope="col" className="px-4 py-3">Troca</th>
                  <th scope="col" className="px-4 py-3">Bônus</th>
                  <th scope="col" className="px-4 py-3">Pedido</th>
                  <th scope="col" className="px-4 py-3">Código</th>
                  <th scope="col" className="px-4 py-3"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody>
                {pendentes.map(t => {
                  const linhaOcupada = ocupado === t.id;
                  return (
                    <tr key={t.id} className="border-t border-border align-middle">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span aria-hidden className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-[#E6EEF8] text-xs font-bold text-[#203760] dark:bg-white/10 dark:text-white">
                            {iniciais({ nome: t.paciente_nome, sobrenome: null })}
                          </span>
                          <span className="flex min-w-0 flex-col">
                            <span className="text-sm font-bold">{t.paciente_nome}</span>
                            {t.profissional_nome && <span className={cn('text-xs', TEXTO_SUAVE)}>{t.profissional_nome}</span>}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col">
                          <span className="text-sm font-bold">{t.item_nome}</span>
                          <span className={cn('text-xs', TEXTO_SUAVE)}>{textoDoItemNaTroca(t)}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-sm font-bold tabular-nums text-[#7A5600] dark:text-[#F2C45A]">{t.custo.toLocaleString('pt-BR')}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col">
                          <span className="text-sm tabular-nums">{textoDoPedidoEm(t.pedido_em, agora)}</span>
                          <span className={cn('text-xs', TEXTO_SUAVE)}>{textoDoPrazoDaTroca(t.valido_ate, hoje)}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono text-base font-extrabold tracking-[0.18em] text-[#203760] dark:text-white" aria-label={`Código ${t.codigo.split('').join(' ')}`}>{t.codigo}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-2">
                          <Button
                            type="button"
                            disabled={linhaOcupada}
                            aria-label={`Marcar ${t.item_nome} de ${t.paciente_nome} como entregue`}
                            className="min-h-10 rounded-xl bg-[#203760] px-4 text-sm font-semibold text-white hover:bg-[#203760]/90"
                            onClick={() => void entregue(t)}
                          >
                            Entregue
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={linhaOcupada}
                            aria-label={`Recusar ${t.item_nome} de ${t.paciente_nome}`}
                            className="min-h-10 rounded-xl px-4 text-sm font-semibold"
                            onClick={() => { setMotivo(''); setRecusando(t); }}
                          >
                            Recusar
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-label="Entregues há pouco" className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card">
        <h2 className="px-5 pb-3 pt-5 text-[17px] font-bold tracking-tight">Entregues há pouco</h2>
        {data.recentes.length === 0 ? (
          <p className="m-0 border-t border-border p-6 text-center text-sm">Ainda não há entregas registradas.</p>
        ) : (
          <ul className="m-0 list-none border-t border-border p-0">
            {data.recentes.map(t => (
              <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-5 py-3 last:border-b-0">
                <span className="min-w-0 flex-1 text-sm"><strong>{t.paciente_nome}</strong> · {t.item_nome}</span>
                <span className={cn('text-[13px]', TEXTO_SUAVE)}>
                  {t.resolvido_em ? `${dataCurtaDoBonus(t.resolvido_em)} · ` : ''}{textoDeQuemEntregou(t)}
                </span>
                {data.e_dono && <span className="text-sm font-bold tabular-nums text-[#A32626] dark:text-red-300">−{t.custo.toLocaleString('pt-BR')}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <AlertDialog open={recusando !== null} onOpenChange={aberto => { if (!aberto) setRecusando(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Recusar esta troca?</AlertDialogTitle>
            <AlertDialogDescription>
              {recusando
                ? `${recusando.item_nome}, pedido por ${recusando.paciente_nome}. Os ${textoDeBonus(recusando.custo)} voltam para o saldo do cliente.`
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-semibold">Motivo (opcional)</span>
            <input
              type="text"
              value={motivo}
              maxLength={MOTIVO_MAXIMO_DA_RECUSA}
              onChange={e => setMotivo(e.target.value)}
              className="min-h-11 rounded-xl border border-[#C9CFDA] bg-card px-3.5 text-sm"
            />
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Voltar</AlertDialogCancel>
            <Button
              type="button"
              disabled={ocupado !== null}
              className="min-h-11 bg-[#A32626] text-white hover:bg-[#A32626]/90"
              onClick={() => void confirmarRecusa()}
            >
              Recusar troca
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
