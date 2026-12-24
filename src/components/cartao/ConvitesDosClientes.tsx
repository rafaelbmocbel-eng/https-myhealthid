import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import RegistrarIndicacao from '@/components/cartao/RegistrarIndicacao';
import { Selo, TEXTO_SUAVE } from '@/components/cartao/Selos';
import { useCancelarConvite, useConvitesDaEquipe } from '@/hooks/useConvitesDaEquipe';
import { formatarReaisCurto, textoDoErroDaEquipe } from '@/lib/bonusDaEquipe';
import {
  CONVITES_VISIVEIS, MOTIVO_MAXIMO_DO_CONVITE, NOME_DO_TIPO, aindaAguardando, contaDoCustoPorCliente, dataCurtaDoConvite,
  iniciaisDoNome, nomeNaLinha, podeCancelarConvite, situacaoDoConvite, textoDeComoEntrou, textoDoBonusDoConvite,
  textoDoRodapeDosConvites, validarCancelamento, type ConviteDaEquipe, type ConvitesDaEquipe,
} from '@/lib/convitesDaEquipe';
import { cn } from '@/lib/utils';

function Bloco({ rotulo, valor, legenda }: { rotulo: string; valor: string; legenda: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-2xl border border-border bg-card px-5 py-4">
      <span className={cn('text-[11px] font-semibold uppercase tracking-[0.06em]', TEXTO_SUAVE)}>{rotulo}</span>
      <span className="text-[28px] font-extrabold leading-tight tracking-tight tabular-nums">{valor}</span>
      <span className={cn('text-xs', TEXTO_SUAVE)}>{legenda}</span>
    </div>
  );
}

function Resumo({ dados }: { dados: ConvitesDaEquipe }) {
  const r = dados.resumo;
  const espera = aindaAguardando(dados.convites);
  const conta = contaDoCustoPorCliente(r);
  return (
    <div role="group" aria-label="Resumo dos convites" className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(210px,100%),1fr))]">
      <Bloco rotulo="Convites usados neste mês" valor={String(r.criados_no_mes)} legenda="cadastros pelo link ou pela equipe" />
      <Bloco
        rotulo="Chegaram à 1ª sessão"
        valor={String(r.primeiras_sessoes_no_mes)}
        legenda={`neste mês · ${espera} ainda aguardando`}
      />
      {r.bonus_pagos_no_mes !== null && (
        <Bloco rotulo="Bônus pagos em convites" valor={r.bonus_pagos_no_mes.toLocaleString('pt-BR')} legenda="somando quem convidou e os convidados" />
      )}
      {dados.pode_ver_valores && (
        <Bloco
          rotulo="Custo por cliente novo"
          valor={r.custo_por_cliente_novo === null ? '—' : formatarReaisCurto(r.custo_por_cliente_novo)}
          legenda={conta
            ? `${conta.bonusPorCliente.toLocaleString('pt-BR')} bônus × ${formatarReaisCurto(conta.valorDoBonus)} (o administrador define)`
            : 'aparece quando o primeiro convite do mês pagar'}
        />
      )}
    </div>
  );
}

function Pessoa({ nome }: { nome: string | null }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-[#E6EEF8] text-[13px] font-bold text-[#203760] dark:bg-white/10 dark:text-white" aria-hidden>
        {iniciaisDoNome(nome)}
      </span>
      <span className="text-sm font-semibold">{nomeNaLinha(nome)}</span>
    </span>
  );
}

function CancelarConvite({ convite, aoFechar }: { convite: ConviteDaEquipe | null; aoFechar: () => void }) {
  const cancelar = useCancelarConvite();
  const idDoMotivo = useId();
  const [motivo, setMotivo] = useState('');
  const [tentou, setTentou] = useState(false);
  const erros = validarCancelamento(motivo);

  const fechar = () => {
    setMotivo('');
    setTentou(false);
    aoFechar();
  };

  const gravar = async () => {
    setTentou(true);
    if (!convite || Object.keys(erros).length > 0) return;
    try {
      await cancelar.mutateAsync({ conviteId: convite.id, motivo });
      toast.success('Convite cancelado.');
      fechar();
    } catch (e) {
      console.error('[ConvitesDosClientes] cancelar falhou:', e);
      toast.error(textoDoErroDaEquipe(e instanceof Error ? e.message : undefined));
    }
  };

  return (
    <Dialog open={convite !== null} onOpenChange={o => { if (!o) fechar(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Cancelar este convite?</DialogTitle>
          <DialogDescription>
            {convite ? `${nomeNaLinha(convite.convidador_nome)} convidou ${nomeNaLinha(convite.convidado_nome)}. ` : ''}
            Use só para um registro errado. Ninguém ganha bônus por ele e o motivo fica guardado com o seu nome.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1.5 text-sm">
          <label htmlFor={idDoMotivo} className="font-semibold">Motivo (obrigatório)</label>
          <input
            id={idDoMotivo}
            type="text"
            value={motivo}
            maxLength={MOTIVO_MAXIMO_DO_CONVITE}
            onChange={e => setMotivo(e.target.value)}
            aria-invalid={tentou && erros.motivo ? true : undefined}
            className="min-h-11 rounded-xl border border-[#C9CFDA] bg-card px-3.5 text-sm"
          />
          {tentou && erros.motivo && <span role="alert" className="text-[13px] text-[#A32626] dark:text-red-300">{erros.motivo}</span>}
        </div>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="outline" className="min-h-11" onClick={fechar}>Voltar</Button>
          <Button type="button" className="min-h-11" disabled={cancelar.isPending} onClick={() => void gravar()}>Cancelar o convite</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Tabela({ dados, aoCancelar }: { dados: ConvitesDaEquipe; aoCancelar: (c: ConviteDaEquipe) => void }) {
  const [todos, setTodos] = useState(false);
  const lista = dados.convites;
  const mostrados = todos ? lista : lista.slice(0, CONVITES_VISIVEIS);
  const comValores = dados.pode_ver_valores;

  return (
    <section aria-label="Convites dos clientes" className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card">
      <div className="flex flex-col gap-1 px-5 pb-3 pt-5">
        <h2 className="text-[17px] font-bold tracking-tight">Convites</h2>
        <p className={cn('m-0 max-w-[62ch] text-[13px] leading-normal', TEXTO_SUAVE)}>
          Quem convidou quem, como o convite entrou e em que ponto está. O bônus só sai quando a 1ª sessão é marcada como atendida.
        </p>
      </div>
      {lista.length === 0 ? (
        <p className="m-0 border-t border-border p-8 text-center text-sm">
          Ainda não há convites. Quando um cliente convidar alguém pelo link, ou a equipe registrar uma indicação, aparece aqui.
        </p>
      ) : (
        <>
          <div className="relative overflow-x-auto border-t border-border">
            <table className="table w-full min-w-[820px] border-collapse text-left">
              <caption className="sr-only">Convites feitos pelos clientes</caption>
              <thead>
                <tr className="bg-[#F3F5F8] text-xs font-semibold uppercase tracking-[0.06em] text-[#566074] dark:bg-white/5 dark:text-muted-foreground">
                  <th scope="col" className="px-4 py-3">Quem convidou</th>
                  <th scope="col" className="px-4 py-3">Convidado</th>
                  <th scope="col" className="px-4 py-3">Tipo</th>
                  <th scope="col" className="px-4 py-3">Como entrou</th>
                  <th scope="col" className="px-4 py-3">Situação</th>
                  <th scope="col" className="px-4 py-3">Entrou em</th>
                  {comValores && <th scope="col" className="px-4 py-3">Bônus</th>}
                  {comValores && <th scope="col" className="px-4 py-3"><span className="sr-only">Ações</span></th>}
                </tr>
              </thead>
              <tbody>
                {mostrados.map(c => {
                  const situacao = situacaoDoConvite(c);
                  return (
                    <tr key={c.id} className="border-t border-[#E7EAF0] align-middle dark:border-border">
                      <th scope="row" className="px-4 py-3 font-normal"><Pessoa nome={c.convidador_nome} /></th>
                      <td className="px-4 py-3"><Pessoa nome={c.convidado_nome} /></td>
                      <td className="px-4 py-3 text-sm">{NOME_DO_TIPO[c.tipo]}</td>
                      <td className={cn('px-4 py-3 text-sm', TEXTO_SUAVE)}>{textoDeComoEntrou(c)}</td>
                      <td className="px-4 py-3"><Selo tom={situacao.tom} className="whitespace-normal">{situacao.texto}</Selo></td>
                      <td className="px-4 py-3 text-sm tabular-nums">{dataCurtaDoConvite(c.criado_em)}</td>
                      {comValores && <td className="px-4 py-3 text-sm font-bold tabular-nums text-[#7A5600] dark:text-[#F2C45A]">{textoDoBonusDoConvite(c)}</td>}
                      {comValores && (
                        <td className="px-4 py-3 text-right">
                          {podeCancelarConvite(c) && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="min-h-10 rounded-[10px]"
                              aria-label={`Cancelar o convite de ${nomeNaLinha(c.convidado_nome)}`}
                              onClick={() => aoCancelar(c)}
                            >
                              Cancelar
                            </Button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E7EAF0] px-4 py-3 dark:border-border">
            <span className={cn('text-[13px]', TEXTO_SUAVE)}>{textoDoRodapeDosConvites(mostrados.length, lista.length)}</span>
            {lista.length > CONVITES_VISIVEIS && (
              <Button type="button" variant="outline" className="min-h-10 rounded-[10px] border-[#C9CFDA] px-4 text-[13px] font-semibold" onClick={() => setTodos(v => !v)}>
                {todos ? 'Ver menos' : 'Ver todos'}
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function AvisoDosConvites({ dados }: { dados: ConvitesDaEquipe }) {
  const mensagem = !dados.programa_existe
    ? (dados.e_dono ? 'O programa de bônus ainda não foi criado.' : 'O administrador ainda não criou o programa de bônus.')
    : !dados.programa_ativo
      ? (dados.e_dono ? 'O programa de bônus está desligado. Sem ele, os convites não valem.' : 'O programa de bônus está desligado.')
      : (dados.e_dono ? 'Os convites estão desligados. O link não vale e a aba Convidar não aparece para os clientes.' : 'Os convites estão desligados.');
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

/** A aba Convites: quem convidou quem e em que ponto está. Também é a tela da recepção, que vê as pessoas mas não os valores. */
export default function ConvitesDosClientes() {
  const { data, isPending, isError, refetch } = useConvitesDaEquipe();
  const [registrando, setRegistrando] = useState(false);
  const [cancelando, setCancelando] = useState<ConviteDaEquipe | null>(null);

  if (isPending && !isError) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true" aria-label="Carregando os convites">
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
        <span>Não consegui carregar os convites agora. Confira a conexão e tente de novo.</span>
        <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => void refetch()}>Tentar de novo</Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {!data.convites_ativo && <AvisoDosConvites dados={data} />}
      {data.convites_ativo && (
        <>
          <Resumo dados={data} />
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E0B13C] bg-[#FFFBEF] p-4 dark:bg-yellow-900/10">
            <p className="m-0 max-w-[62ch] text-sm leading-normal">
              <strong>Veio por alguém e não usou o link?</strong>{' '}
              <span className={TEXTO_SUAVE}>Registre quem indicou, antes da 1ª sessão do cliente novo.</span>
            </p>
            <Button type="button" className="min-h-11 rounded-xl font-semibold" onClick={() => setRegistrando(true)}>Registrar quem indicou</Button>
          </div>
        </>
      )}
      {data.convites_ativo && <Tabela dados={data} aoCancelar={setCancelando} />}
      <p className={cn('m-0 max-w-[70ch] text-xs leading-normal', TEXTO_SUAVE)}>
        {data.pode_ver_valores
          ? 'Só a equipe do cliente e o administrador veem o convite completo. Quem convidou vê apenas o primeiro nome do convidado, e só se ele deixar.'
          : 'Você vê quem convidou quem para ajudar no registro. Os valores dos bônus ficam com o administrador e o profissional responsável.'}
      </p>
      <RegistrarIndicacao aberto={registrando} aoFechar={() => setRegistrando(false)} />
      <CancelarConvite convite={cancelando} aoFechar={() => setCancelando(null)} />
    </div>
  );
}
