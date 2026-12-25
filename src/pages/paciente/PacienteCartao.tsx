import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Activity, CalendarCheck, Check, ClipboardCheck, Dumbbell, FileText, Lock, PauseCircle, type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import PacienteLayout from '@/components/paciente/PacienteLayout';
import ProtectedPatientRoute from '@/components/paciente/ProtectedPatientRoute';
import PortalSkeleton from '@/components/paciente/PortalSkeleton';
import PortalErrorState from '@/components/paciente/PortalErrorState';
import BonusDoCliente from '@/components/paciente/BonusDoCliente';
import ConvidarAmigos from '@/components/paciente/ConvidarAmigos';
import { Button } from '@/components/ui/button';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { usePacientePortal } from '@/hooks/usePacientePortal';
import { useCartaoCuidado, usePausaDoCartao } from '@/hooks/useCartaoCuidado';
import { useBonusDoCliente } from '@/hooks/useBonusDoCliente';
import {
  FORMAS_DE_GANHAR, NOME_DA_CLASSIFICACAO, NOME_DO_CARIMBO, dataCurta, etapasDoCaminho, larguraDaLinhaDoCaminho,
  lugaresDoCartao, nomeDoMes, porcentagemAteAProxima, porcentagemDoMes, situacaoDosBeneficios, soOMes, textoDaSequencia,
  textoDeQuantoFalta, textoDoCaminho, textoDoPrazoDoBeneficio, textoDoProgresso, textoDosDiasRestantes, textoDosPontos,
  ultimoDiaDoMes,
  type CartaoDeCuidado, type TipoDeCarimbo,
} from '@/lib/cartaoCuidado';
import { cn } from '@/lib/utils';

const ICONE_DO_CARIMBO: Record<TipoDeCarimbo, LucideIcon> = {
  sessao: CalendarCheck,
  checkin: ClipboardCheck,
  treino: Dumbbell,
  myid: Activity,
};

const OURO = 'bg-[#F2C45A]';
const TEXTO_SUAVE = 'text-[#566074] dark:text-muted-foreground';

function CartaoDoMes({ cartao }: { cartao: CartaoDeCuidado }) {
  const lugares = lugaresDoCartao(cartao);
  const fim = ultimoDiaDoMes(cartao.mes);
  const mes = soOMes(cartao.mes);
  const PilulaIcone = cartao.pausado ? PauseCircle : CalendarCheck;
  let lateral = textoDosDiasRestantes(cartao.dias_restantes);
  if (cartao.pausado) lateral = 'Pausado';
  else if (cartao.mes_completo) lateral = 'Mês garantido';

  return (
    <section
      aria-label="Seu cartão deste mês"
      className="flex flex-col gap-[22px] rounded-[22px] bg-[linear-gradient(160deg,#203760_0%,#172745_100%)] p-5 text-white shadow-[0_8px_24px_rgba(23,39,69,0.22)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs font-semibold uppercase tracking-[0.08em] text-white/80">Sua classificação</span>
          <span className="text-[30px] font-extrabold leading-[1.1] tracking-tight text-[#F2C45A]">
            {NOME_DA_CLASSIFICACAO[cartao.classificacao]}
          </span>
          <span className="text-[13px] font-semibold text-white/90">{textoDosPontos(cartao.pontos)}</span>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-white/40 px-3 py-[7px] text-[13px] font-semibold">
          <PilulaIcone className="h-4 w-4 text-[#F2C45A]" aria-hidden />
          {cartao.pausado ? 'Cartão pausado' : textoDaSequencia(cartao.sequencia)}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div
          role="progressbar"
          aria-label="Pontos até a próxima classificação"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={porcentagemAteAProxima(cartao)}
          className="h-2 overflow-hidden rounded-full bg-white/20"
        >
          <div className={cn('h-full rounded-full', OURO)} style={{ width: `${porcentagemAteAProxima(cartao)}%` }} />
        </div>
        <p className="m-0 text-[13px] leading-normal text-white/90">{textoDeQuantoFalta(cartao)} Cada carimbo vale 1 ponto.</p>
      </div>

      <ul aria-label={`Carimbos de ${mes.toLowerCase()}`} className={cn('grid grid-cols-3 gap-x-2 gap-y-5', cartao.pausado && 'opacity-70')}>
        {lugares.map((carimbo, i) => {
          const Icone = carimbo ? ICONE_DO_CARIMBO[carimbo.tipo] : null;
          return (
            <li key={i} className="flex flex-col items-center gap-1.5">
              {carimbo && Icone ? (
                <div className={cn('flex h-14 w-14 items-center justify-center rounded-full', OURO)}>
                  <Icone className="h-[26px] w-[26px] text-[#172745]" aria-hidden />
                </div>
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-dashed border-white/55 text-lg font-bold text-white/85">
                  {i + 1}
                </div>
              )}
              <span className={cn('text-[13px] font-semibold', !carimbo && 'text-white/85')}>
                {carimbo ? NOME_DO_CARIMBO[carimbo.tipo] : 'A ganhar'}
              </span>
              <span className="text-xs text-white/80">{carimbo ? dataCurta(carimbo.data) : `até ${fim}`}</span>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-base font-bold">{cartao.total} de {cartao.meta} carimbos</span>
          <span className="text-[13px] text-white/85">{lateral}</span>
        </div>
        <div
          role="progressbar"
          aria-label={`Carimbos de ${mes.toLowerCase()}`}
          aria-valuemin={0}
          aria-valuemax={cartao.meta}
          aria-valuenow={cartao.total}
          className="h-2 overflow-hidden rounded-full bg-white/20"
        >
          <div className={cn('h-full rounded-full', OURO)} style={{ width: `${porcentagemDoMes(cartao)}%` }} />
        </div>
        <p className="m-0 text-[13px] leading-normal text-white/90">{textoDoProgresso(cartao)}</p>
      </div>
    </section>
  );
}

function ComoGanhar({ meta }: { meta: number }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[17px] font-bold tracking-tight">Como ganhar carimbos</h2>
      <ul className="grid grid-cols-2 gap-2.5">
        {FORMAS_DE_GANHAR.map(forma => {
          const Icone = ICONE_DO_CARIMBO[forma.tipo];
          return (
            <li key={forma.tipo} className="flex flex-col gap-2 rounded-[14px] border border-border bg-card p-3.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#E6EEF8] text-[#203760] dark:bg-white/10 dark:text-white">
                <Icone className="h-5 w-5" aria-hidden />
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-bold">{forma.titulo}</span>
                <span className={cn('text-[13px] leading-snug', TEXTO_SUAVE)}>{forma.como}</span>
              </div>
            </li>
          );
        })}
      </ul>
      <p className={cn('m-0 text-[13px] leading-normal', TEXTO_SUAVE)}>
        O carimbo aparece assim que a atividade é concluída e vale 1 ponto. O cartão guarda no máximo {meta} por mês.
      </p>
    </section>
  );
}

function Caminho({ cartao }: { cartao: CartaoDeCuidado }) {
  const etapas = etapasDoCaminho(cartao);
  const borda = `${50 / etapas.length}%`;
  return (
    <section className="flex flex-col gap-3.5">
      <h2 className="text-[17px] font-bold tracking-tight">Seu caminho</h2>
      <ol className="relative m-0 flex list-none items-start p-0">
        <div className="absolute top-3.5 h-1 rounded-full bg-border" style={{ left: borda, right: borda }} aria-hidden />
        <div
          className={cn('absolute top-3.5 h-1 rounded-full', OURO)}
          style={{ left: borda, width: `${larguraDaLinhaDoCaminho(cartao)}%` }}
          aria-hidden
        />
        {etapas.map(etapa => (
          <li
            key={etapa.chave}
            aria-current={etapa.estado === 'atual' ? 'step' : undefined}
            className="relative flex min-w-0 flex-1 flex-col items-center gap-1.5"
          >
            {etapa.estado === 'a-conquistar' ? (
              <div className="h-8 w-8 rounded-full border-2 border-[#AEB6C4] bg-card" />
            ) : (
              <div
                className={cn(
                  'flex h-8 w-8 items-center justify-center rounded-full',
                  etapa.estado === 'atual' ? cn(OURO, 'shadow-[0_0_0_4px_#FBE9B5]') : 'bg-[#203760]',
                )}
              >
                <Check
                  className={cn('h-4 w-4', etapa.estado === 'atual' ? 'text-[#172745]' : 'text-white')}
                  strokeWidth={3}
                  aria-hidden
                />
              </div>
            )}
            <span className={cn('text-[11px] tracking-tight sm:text-[13px] sm:tracking-normal', etapa.estado === 'a-conquistar' ? cn('font-semibold', TEXTO_SUAVE) : 'font-bold')}>
              {etapa.nome}
            </span>
            <span className={cn('text-[11px] sm:text-xs', TEXTO_SUAVE)}>
              <span className="sm:hidden">{etapa.pontos} {etapa.pontos === 1 ? 'pt' : 'pts'}</span>
              <span className="hidden sm:inline">{etapa.pontos} {etapa.pontos === 1 ? 'ponto' : 'pontos'}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className={cn('m-0 text-[13px] leading-normal', TEXTO_SUAVE)}>{textoDoCaminho(cartao)}</p>
    </section>
  );
}

function Beneficios({ cartao }: { cartao: CartaoDeCuidado }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[17px] font-bold tracking-tight">Benefícios da sequência</h2>
      <ul className="flex flex-col gap-2.5">
        {situacaoDosBeneficios(cartao).map(b => (
          <li key={b.chave} className="flex min-h-[44px] items-center gap-3 rounded-[14px] border border-border bg-card px-3.5 py-3">
            <div
              className={cn(
                'flex h-9 w-9 flex-none items-center justify-center rounded-[10px]',
                b.liberado ? 'bg-[#E4F4EC] text-[#1B7F4E] dark:bg-emerald-900/30 dark:text-emerald-300' : 'bg-[#EEF0F4] dark:bg-white/10',
                !b.liberado && TEXTO_SUAVE,
              )}
            >
              {b.liberado ? <FileText className="h-5 w-5" aria-hidden /> : <Lock className="h-5 w-5" aria-hidden />}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm font-bold">{b.titulo}</span>
              <span className={cn('text-[13px]', TEXTO_SUAVE)}>{b.meses} meses seguidos</span>
            </div>
            <span
              className={cn(
                'flex-none rounded-full px-2.5 py-[5px] text-xs',
                b.liberado
                  ? 'bg-[#E4F4EC] font-bold text-[#1B7F4E] dark:bg-emerald-900/30 dark:text-emerald-300'
                  : cn('bg-[#EEF0F4] font-semibold dark:bg-white/10', TEXTO_SUAVE),
              )}
            >
              {b.liberado ? 'Liberado' : textoDoPrazoDoBeneficio(b.faltam)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

type AbaDoCartao = 'cartao' | 'bonus' | 'convidar';

function AbasDoCartao({ aba, comConvidar, aoEscolher }: { aba: AbaDoCartao; comConvidar: boolean; aoEscolher: (nova: AbaDoCartao) => void }) {
  const abas: [AbaDoCartao, string][] = [['cartao', 'Meu cartão'], ['bonus', 'Bônus']];
  if (comConvidar) abas.push(['convidar', 'Convidar']);
  return (
    <div role="tablist" aria-label="Seções do cartão" className="flex border-b border-border">
      {abas.map(([chave, nome]) => (
        <button
          key={chave}
          type="button"
          role="tab"
          id={`aba-${chave}`}
          aria-selected={aba === chave}
          aria-controls="painel-do-cartao"
          onClick={() => aoEscolher(chave)}
          className={cn(
            'min-h-[48px] flex-1 border-b-[3px] text-sm font-semibold',
            aba === chave ? 'border-[#F2C45A] text-foreground' : cn('border-transparent', TEXTO_SUAVE),
          )}
        >
          {nome}
        </button>
      ))}
    </div>
  );
}

export default function PacienteCartao() {
  const { paciente, isLoading: carregandoPaciente, isError: erroDoPaciente, refetch: tentarPaciente } = usePacientePortal();
  const { data: cartao, isPending, isError, refetch } = useCartaoCuidado(paciente?.id);
  const { pausar, retomar } = usePausaDoCartao(paciente?.id);
  const { data: bonus } = useBonusDoCliente(paciente?.id);
  const [parametros, setParametros] = useSearchParams();
  const [confirmando, setConfirmando] = useState(false);
  const temBonus = bonus?.ativo === true;
  const temConvites = temBonus && bonus?.convites?.ativo === true;
  const pedida = parametros.get('aba');
  let aba: AbaDoCartao = 'cartao';
  if (temBonus && pedida === 'bonus') aba = 'bonus';
  else if (temConvites && pedida === 'convidar') aba = 'convidar';

  const escolherAba = (nova: AbaDoCartao) => {
    setParametros(anteriores => {
      const proximos = new URLSearchParams(anteriores);
      if (nova === 'cartao') proximos.delete('aba');
      else proximos.set('aba', nova);
      return proximos;
    }, { replace: true });
  };

  const trocarPausa = async (acao: 'pausar' | 'retomar') => {
    try {
      if (acao === 'pausar') await pausar.mutateAsync();
      else await retomar.mutateAsync();
      setConfirmando(false);
      toast.success(acao === 'pausar' ? 'Cartão pausado. A sua sequência está guardada.' : 'Cartão retomado. Os carimbos voltam a contar.');
    } catch (e) {
      console.error('[PacienteCartao] não consegui trocar a pausa:', e);
      toast.error('Não consegui trocar a pausa agora. Tente de novo em instantes.');
    }
  };

  let conteudo: JSX.Element;
  if (carregandoPaciente || (!!paciente && isPending && !isError)) {
    conteudo = <PortalSkeleton cards={3} />;
  } else if (erroDoPaciente || isError || !paciente || !cartao) {
    conteudo = (
      <PortalErrorState
        mensagem="Não consegui abrir o seu cartão agora. Confira a conexão e tente de novo."
        onRetry={() => { void tentarPaciente(); void refetch(); }}
      />
    );
  } else {
    const trocando = pausar.isPending || retomar.isPending;
    conteudo = (
      <div className="mx-auto flex max-w-md flex-col gap-7 p-4 pb-8 md:max-w-xl md:p-6">
        <header className="flex flex-col gap-1">
          <h1 className="h-page">Cartão de cuidado</h1>
          <p className={cn('m-0 text-sm', TEXTO_SUAVE)}>{nomeDoMes(cartao.mes)}</p>
        </header>

        {temBonus && <AbasDoCartao aba={aba} comConvidar={temConvites} aoEscolher={escolherAba} />}

        <div
          role={temBonus ? 'tabpanel' : undefined}
          id="painel-do-cartao"
          aria-labelledby={temBonus ? `aba-${aba}` : undefined}
          className="flex flex-col gap-7"
        >
        {aba === 'convidar' ? (
          <ConvidarAmigos pacienteId={paciente.id} />
        ) : aba === 'bonus' && bonus ? (
          <BonusDoCliente pacienteId={paciente.id} bonus={bonus} aoConvidar={temConvites ? () => escolherAba('convidar') : undefined} />
        ) : (
        <>
        <CartaoDoMes cartao={cartao} />
        <ComoGanhar meta={cartao.meta} />
        <Caminho cartao={cartao} />
        <Beneficios cartao={cartao} />

        <section className="flex flex-col gap-3 rounded-2xl border border-[#BFE0EA] bg-[#E9F5F9] p-[18px] dark:border-accent/30 dark:bg-accent/10">
          <div className="flex flex-col gap-1">
            <h2 className="text-[15px] font-bold">
              {cartao.pausado ? 'Seu cartão está pausado' : 'Vai viajar ou está se recuperando de uma lesão?'}
            </h2>
            <p className="m-0 text-[13.5px] leading-normal text-[#3F4A5E] dark:text-muted-foreground">
              {cartao.pausado
                ? 'A sua sequência está guardada. Quando voltar, retome o cartão para os carimbos voltarem a contar.'
                : 'Pause o cartão. A sua sequência fica guardada até você voltar.'}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={trocando}
            className="min-h-[44px] self-start rounded-xl border-[1.5px] border-[#203760] bg-white px-[18px] text-sm font-semibold text-[#203760] hover:bg-white/90 dark:border-white/40 dark:bg-transparent dark:text-white"
            onClick={() => { if (cartao.pausado) void trocarPausa('retomar'); else setConfirmando(true); }}
          >
            {cartao.pausado ? 'Retomar o cartão' : 'Pausar o cartão'}
          </Button>
        </section>
        </>
        )}
        </div>

        <AlertDialog open={confirmando} onOpenChange={setConfirmando}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Pausar o cartão?</AlertDialogTitle>
              <AlertDialogDescription>
                Os meses em que o cartão ficar pausado por {cartao.dias_de_pausa} dias ou mais não entram na conta e também não
                quebram a sua sequência. Você retoma quando quiser.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Voltar</AlertDialogCancel>
              <AlertDialogAction
                disabled={trocando}
                onClick={(evento) => { evento.preventDefault(); void trocarPausa('pausar'); }}
              >
                Pausar
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
  }

  return (
    <ProtectedPatientRoute>
      <PacienteLayout>{conteudo}</PacienteLayout>
    </ProtectedPatientRoute>
  );
}
