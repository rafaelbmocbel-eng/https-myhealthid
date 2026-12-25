import { useState } from 'react';
import { Activity, CalendarCheck, Check, ClipboardCheck, Dumbbell, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import BonusNaGaveta from '@/components/cartao/BonusNaGaveta';
import EntregarRelatorio, { type AlvoDoRelatorio } from '@/components/cartao/EntregarRelatorio';
import ConviteNaGaveta from '@/components/cartao/ConviteNaGaveta';
import { Selo, TEXTO_SUAVE } from '@/components/cartao/Selos';
import { SemAcessoAoCartao, useCartaoDaEquipe, useEntregaDeBeneficio } from '@/hooks/useCartaoDaEquipe';
import {
  NOME_DA_CLASSIFICACAO, comArtigo, dataCurta, etapasDoCaminho, larguraDaLinhaDoCaminho, lugaresDoCartao, nomeDoMes,
  textoDaSequencia, textoDosMesesSeguidos, type TipoDeCarimbo,
} from '@/lib/cartaoCuidado';
import {
  barraDosMeses, descricaoDoCarimbo, textoDaProximaMarcaDaSequencia, textoDoBeneficio, textoDoPacoteNoPerfil,
  textoDoResumoDoMes, tituloDoBeneficio, tituloDoCarimbo, type CartaoDaEquipe, type MesNaBarra,
} from '@/lib/cartaoDaEquipe';
import { nomeCompleto } from '@/lib/clientesSumidos';
import { CHAVE_DO_RELATORIO } from '@/lib/relatorioDeEvolucao';
import { cn } from '@/lib/utils';

const ICONE_DO_CARIMBO: Record<TipoDeCarimbo, LucideIcon> = {
  sessao: CalendarCheck,
  checkin: ClipboardCheck,
  treino: Dumbbell,
  myid: Activity,
};

const OURO = 'bg-[#F2C45A]';
const CARTAO = 'rounded-2xl border border-border bg-card p-5';

function ClassificacaoDoCliente({ cartao }: { cartao: CartaoDaEquipe }) {
  const etapas = etapasDoCaminho(cartao);
  const borda = `${50 / etapas.length}%`;
  const subDosPontos = cartao.proxima_classificacao && cartao.pontos_para_proxima != null
    ? `${cartao.pontos_para_proxima === 1 ? 'falta' : 'faltam'} ${cartao.pontos_para_proxima} ${comArtigo(cartao.proxima_classificacao, 'para')}`
    : 'classificação mais alta';
  return (
    <section
      aria-label="Classificação do cliente"
      className="flex flex-col gap-5 rounded-[22px] bg-[linear-gradient(160deg,#203760_0%,#172745_100%)] p-5 text-white shadow-[0_8px_24px_rgba(23,39,69,0.22)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs font-semibold uppercase tracking-[0.08em] text-white/80">Classificação</span>
          <span className="text-[30px] font-extrabold leading-[1.1] tracking-tight text-[#F2C45A]">
            {NOME_DA_CLASSIFICACAO[cartao.classificacao]}
          </span>
        </div>
        <span className="rounded-full border border-white/40 px-3 py-[7px] text-[13px] font-semibold">
          {cartao.pausado ? 'Cartão pausado' : textoDaSequencia(cartao.sequencia)}
        </span>
      </div>
      <dl className="m-0 grid grid-cols-2 gap-2.5">
        <div className="flex flex-col gap-0.5 rounded-[14px] bg-white/10 px-3 py-2.5">
          <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/80">Pontos</dt>
          <dd className="m-0 text-[26px] font-extrabold leading-tight tabular-nums text-[#F2C45A]">{cartao.pontos.toLocaleString('pt-BR')}</dd>
          <dd className="m-0 text-[11px] text-white/75">{subDosPontos}</dd>
        </div>
        <div className="flex flex-col gap-0.5 rounded-[14px] bg-white/10 px-3 py-2.5">
          <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/80">Este mês</dt>
          <dd className="m-0 text-[26px] font-extrabold leading-tight tabular-nums">
            {cartao.total}<span className="text-sm font-semibold text-white/80"> de {cartao.meta}</span>
          </dd>
          <dd className="m-0 text-[11px] text-white/75">{cartao.pausado ? 'cartão em pausa' : cartao.mes_completo ? 'mês completo' : cartao.faltam === 1 ? 'falta 1' : `faltam ${cartao.faltam}`}</dd>
        </div>
      </dl>
      <ol className="relative m-0 flex list-none items-start p-0" aria-label="Caminho da classificação">
        <div className="absolute top-[7px] h-[3px] rounded-full bg-white/25" style={{ left: borda, right: borda }} aria-hidden />
        <div
          className={cn('absolute top-[7px] h-[3px] rounded-full', OURO)}
          style={{ left: borda, width: `${larguraDaLinhaDoCaminho(cartao)}%` }}
          aria-hidden
        />
        {etapas.map(etapa => (
          <li
            key={etapa.chave}
            aria-current={etapa.estado === 'atual' ? 'step' : undefined}
            className="relative flex min-w-0 flex-1 flex-col items-center gap-1"
          >
            <span
              className={cn(
                'h-[17px] w-[17px] rounded-full',
                etapa.estado === 'a-conquistar' ? 'bg-[#566074]' : OURO,
                etapa.estado === 'atual' && 'shadow-[0_0_0_3px_rgba(242,196,90,0.35)]',
              )}
              aria-hidden
            />
            <span className={cn('text-xs', etapa.estado === 'atual' ? 'font-bold' : 'font-semibold text-white/85')}>{etapa.nome}</span>
            <span className="text-[11px] text-white/65">{etapa.pontos} {etapa.pontos === 1 ? 'pt' : 'pts'}</span>
          </li>
        ))}
      </ol>
      <p className="m-0 text-[13px] leading-normal text-white/90">{textoDaProximaMarcaDaSequencia(cartao)}</p>
    </section>
  );
}

function MesDoCliente({ cartao }: { cartao: CartaoDaEquipe }) {
  const lugares = lugaresDoCartao(cartao);
  const porcentagem = cartao.meta > 0 ? Math.min(100, (cartao.total / cartao.meta) * 100) : 0;
  const resumo = textoDoResumoDoMes(cartao);
  return (
    <section aria-label="Carimbos do mês" className={cn(CARTAO, 'flex flex-col gap-3')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[17px] font-bold tracking-tight">{nomeDoMes(cartao.mes)}</h3>
        <Selo tom={cartao.mes_completo ? 'bom' : cartao.pausado ? 'neutro' : 'info'}>{resumo}</Selo>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-[28px] font-extrabold leading-none tabular-nums">
          {cartao.total}<span className={cn('ml-1 text-base font-semibold', TEXTO_SUAVE)}>de {cartao.meta}</span>
        </span>
        <Progress value={porcentagem} aria-label={`${cartao.total} de ${cartao.meta} carimbos`} className="h-2 flex-1 bg-[#E7EAF0] dark:bg-white/15 [&>div]:bg-[#203760] dark:[&>div]:bg-[#8FB2F0]" />
      </div>
      <ul className="m-0 flex list-none flex-col p-0">
        {lugares.map((carimbo, i) => {
          const Icone = carimbo ? ICONE_DO_CARIMBO[carimbo.tipo] : null;
          return (
            <li key={i} className="flex items-center gap-3 border-b border-[#E7EAF0] py-2.5 last:border-b-0 dark:border-border">
              {carimbo && Icone ? (
                <>
                  <span className={cn('flex h-8 w-8 flex-none items-center justify-center rounded-full', OURO)}>
                    <Icone className="h-4 w-4 text-[#172745]" aria-hidden />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-semibold">{tituloDoCarimbo(carimbo.tipo)}</span>
                    <span className={cn('text-xs', TEXTO_SUAVE)}>{descricaoDoCarimbo(carimbo.tipo)}</span>
                  </span>
                  <time dateTime={carimbo.data} className={cn('text-[13px] tabular-nums', TEXTO_SUAVE)}>{dataCurta(carimbo.data)}</time>
                </>
              ) : (
                <>
                  <span className="h-8 w-8 flex-none rounded-full border-2 border-dashed border-[#AEB6C4]" aria-hidden />
                  <span className={cn('text-sm', TEXTO_SUAVE)}>Carimbo livre</span>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <p className={cn('m-0 text-xs leading-normal', TEXTO_SUAVE)}>
        Cada carimbo vem de um registro do app. Ninguém marca à mão, nem o cliente nem a equipe.
      </p>
    </section>
  );
}

function Beneficios({ cartao }: { cartao: CartaoDaEquipe }) {
  const { marcar, desfazer } = useEntregaDeBeneficio();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [relatorio, setRelatorio] = useState<AlvoDoRelatorio | null>(null);

  const abrirRelatorio = (reenvio: boolean) => setRelatorio({
    pacienteId: cartao.paciente.id,
    nomeDoCliente: nomeCompleto(cartao.paciente),
    profissionalNome: cartao.paciente.profissional_nome,
    tituloDoRelatorio: tituloDoBeneficio(CHAVE_DO_RELATORIO, cartao.mes),
    reenvio,
  });

  const entregar = async (chave: string) => {
    setOcupado(chave);
    try {
      await marcar.mutateAsync({ pacienteId: cartao.paciente.id, beneficio: chave });
      toast.success(`${tituloDoBeneficio(chave, cartao.mes)} marcado como entregue.`, {
        action: { label: 'Desfazer', onClick: () => desfazer.mutate({ pacienteId: cartao.paciente.id, beneficio: chave }) },
      });
    } catch (e) {
      console.error('[CartaoNoPerfil] marcar benefício falhou:', e);
      toast.error('Não consegui marcar como entregue. Nada foi gravado. Tente de novo em instantes.');
    } finally {
      setOcupado(null);
    }
  };

  const desfazerEntrega = async (chave: string) => {
    setOcupado(chave);
    try {
      await desfazer.mutateAsync({ pacienteId: cartao.paciente.id, beneficio: chave });
    } catch (e) {
      console.error('[CartaoNoPerfil] desfazer benefício falhou:', e);
      toast.error('Não consegui desfazer agora. Tente de novo em instantes.');
    } finally {
      setOcupado(null);
    }
  };

  return (
    <section aria-label="Benefícios" className={cn(CARTAO, 'flex flex-col gap-3')}>
      <div className="flex flex-col gap-1">
        <h3 className="text-[17px] font-bold tracking-tight">Benefícios</h3>
        <p className={cn('m-0 text-[13px] leading-normal', TEXTO_SUAVE)}>O app só mostra quando o cliente alcança a sequência de meses. A entrega é da equipe.</p>
      </div>
      <ul className="m-0 flex list-none flex-col p-0">
        {cartao.beneficios.map(b => {
          const texto = textoDoBeneficio(b, cartao.mes);
          return (
            <li key={b.chave} className="flex flex-col items-start gap-2 border-b border-[#E7EAF0] py-3.5 first:pt-1 last:border-b-0 dark:border-border">
              <div className="flex flex-wrap gap-2">
                <Selo tom="neutro">{textoDosMesesSeguidos(b.meses)}</Selo>
                <Selo tom={texto.tom}>{texto.selo}</Selo>
              </div>
              <span className="text-sm font-bold">{tituloDoBeneficio(b.chave, cartao.mes)}</span>
              <span className={cn('text-[13px] leading-normal', TEXTO_SUAVE)}>{texto.texto}</span>
              {texto.botao && (
                <Button
                  type="button"
                  variant="outline"
                  className={cn(
                    'min-h-11 rounded-[10px] border-[1.5px] border-[#203760] px-4 text-[13px] font-semibold dark:border-white/40',
                    b.chave === CHAVE_DO_RELATORIO && !b.entregue
                      ? 'bg-[#203760] text-white hover:bg-[#1A2D50] hover:text-white'
                      : 'text-[#203760] dark:text-white',
                  )}
                  disabled={ocupado === b.chave}
                  onClick={() => {
                    if (b.chave === CHAVE_DO_RELATORIO) { abrirRelatorio(b.entregue); return; }
                    void (b.entregue ? desfazerEntrega(b.chave) : entregar(b.chave));
                  }}
                >
                  {texto.botao}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {relatorio && <EntregarRelatorio alvo={relatorio} aoFechar={() => setRelatorio(null)} />}
    </section>
  );
}

function CaixaDoMes({ mes }: { mes: MesNaBarra }) {
  const base = 'flex h-10 w-full items-center justify-center rounded-[10px] text-xs font-bold';
  let corpo = <span className={cn(base, 'border border-dashed border-[#AEB6C4]')} />;
  if (mes.estado === 'completo') {
    corpo = <span className={cn(base, 'bg-[#203760] text-white')}><Check className="h-4 w-4" strokeWidth={3} aria-hidden /></span>;
  } else if (mes.estado === 'atual') {
    corpo = <span className={cn(base, 'border-2 border-[#C99A1B] text-[#7A5600] dark:text-[#F2C45A]')}>{mes.texto}</span>;
  } else if (mes.estado === 'pausa') {
    corpo = (
      <span
        className={cn(base, 'border border-[#AEB6C4] bg-[repeating-linear-gradient(135deg,#E7EAF0_0,#E7EAF0_4px,#F6F7F9_4px,#F6F7F9_8px)] dark:bg-[repeating-linear-gradient(135deg,#3A4458_0,#3A4458_4px,#1E2533_4px,#1E2533_8px)]')}
      />
    );
  }
  const descricao = {
    completo: 'mês completo',
    atual: `mês atual, ${mes.texto}`,
    pausa: 'em pausa',
    incompleto: 'incompleto',
  }[mes.estado];
  return (
    <li className="flex flex-col items-center gap-1.5" aria-label={`${mes.rotulo}: ${descricao}`}>
      {corpo}
      <span className={cn('text-xs', TEXTO_SUAVE)} aria-hidden>{mes.rotulo}</span>
    </li>
  );
}

function UltimosMeses({ cartao }: { cartao: CartaoDaEquipe }) {
  const meses = barraDosMeses(cartao.meses, cartao.meta);
  return (
    <section aria-label="Os últimos 12 meses" className={cn(CARTAO, 'flex flex-col gap-3.5')}>
      <div className="flex flex-col gap-1">
        <h3 className="text-[17px] font-bold tracking-tight">Os últimos 12 meses</h3>
        <p className={cn('m-0 text-[13px]', TEXTO_SUAVE)}>Mês incompleto quebra a sequência. Mês em pausa não conta nem quebra.</p>
      </div>
      <ol className="m-0 grid list-none grid-cols-6 gap-x-2 gap-y-3 p-0">
        {meses.map(m => <CaixaDoMes key={m.mes} mes={m} />)}
      </ol>
      <ul className={cn('m-0 flex list-none flex-wrap gap-x-4 gap-y-1.5 p-0 text-[13px]', TEXTO_SUAVE)}>
        <li className="flex items-center gap-1.5"><span className="h-3.5 w-3.5 rounded-[4px] bg-[#203760]" aria-hidden />Mês completo ({cartao.meta} carimbos)</li>
        <li className="flex items-center gap-1.5"><span className="h-3.5 w-3.5 rounded-[4px] border-2 border-[#C99A1B]" aria-hidden />Mês atual</li>
        <li className="flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-[4px] border border-[#AEB6C4] bg-[repeating-linear-gradient(135deg,#E7EAF0_0,#E7EAF0_3px,#F6F7F9_3px,#F6F7F9_6px)] dark:bg-[repeating-linear-gradient(135deg,#3A4458_0,#3A4458_3px,#1E2533_3px,#1E2533_6px)]" aria-hidden />
          Pausa de {cartao.dias_de_pausa} dias ou mais
        </li>
        <li className="flex items-center gap-1.5"><span className="h-3.5 w-3.5 rounded-[4px] border border-dashed border-[#AEB6C4]" aria-hidden />Incompleto</li>
      </ul>
    </section>
  );
}

function CreditoDeSessoes({ cartao }: { cartao: CartaoDaEquipe }) {
  const pacote = textoDoPacoteNoPerfil(cartao.pacote);
  const porcentagem = pacote.numero && pacote.numero.total > 0
    ? Math.min(100, (pacote.numero.restantes / pacote.numero.total) * 100)
    : 0;
  return (
    <section aria-label="Crédito de sessões" className={cn(CARTAO, 'flex flex-col gap-3')}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h3 className="text-[17px] font-bold tracking-tight">Crédito de sessões: pacote</h3>
          <p className={cn('m-0 max-w-[62ch] text-[13px] leading-normal', TEXTO_SUAVE)}>
            Este é o saldo que vale para fazer sessões. Os carimbos e os pontos do cartão não dão sessão grátis nem desconto.
          </p>
        </div>
        <Selo tom={pacote.tom}>{pacote.selo}</Selo>
      </div>
      {pacote.numero && (
        <div className="flex items-center gap-3">
          <span className="text-[28px] font-extrabold leading-none tabular-nums">
            {pacote.numero.restantes}<span className={cn('ml-1 text-base font-semibold', TEXTO_SUAVE)}>de {pacote.numero.total} restantes</span>
          </span>
          <Progress
            value={porcentagem}
            aria-label={`${pacote.numero.restantes} de ${pacote.numero.total} sessões restantes`}
            className="h-2 flex-1 bg-[#E7EAF0] dark:bg-white/15 [&>div]:bg-[#203760] dark:[&>div]:bg-[#8FB2F0]"
          />
        </div>
      )}
      <p className="m-0 text-sm leading-normal">{pacote.descricao}</p>
      {pacote.semCobranca && (
        <p className="m-0 rounded-xl bg-[#FBE4E4] px-3 py-2 text-[13px] font-semibold text-[#A32626] dark:bg-red-900/30 dark:text-red-300">
          {pacote.semCobranca}
        </p>
      )}
    </section>
  );
}

/** O corpo do cartão do cliente para a equipe, em uma coluna só (vive dentro da gaveta aberta pelo botão do perfil). */
export default function CartaoNoPerfil({ pacienteId }: { pacienteId: string }) {
  const { data, isPending, isError, error, refetch } = useCartaoDaEquipe(pacienteId, { sempreAtual: true });
  const semAcesso = error instanceof SemAcessoAoCartao;

  return (
    <div className="flex flex-col gap-4">
      {isPending && !isError && (
        <div className="flex flex-col gap-4" aria-busy="true" aria-label="Carregando o cartão">
          <Skeleton className="h-56 rounded-[22px]" />
          <Skeleton className="h-56 rounded-2xl" />
          <Skeleton className="h-40 rounded-2xl" />
        </div>
      )}

      {isError && semAcesso && (
        <p className={cn('m-0 rounded-2xl border border-dashed border-border p-4 text-sm', TEXTO_SUAVE)}>
          O cartão deste cliente é visto só pelo profissional que atende e pelo administrador da clínica.
        </p>
      )}

      {isError && !semAcesso && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
          <span>Não consegui carregar o cartão agora. Confira a conexão e tente de novo.</span>
          <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => void refetch()}>Tentar de novo</Button>
        </div>
      )}

      {data && (
        <>
          <ClassificacaoDoCliente cartao={data} />
          <BonusNaGaveta pacienteId={pacienteId} />
          <ConviteNaGaveta pacienteId={pacienteId} nome={nomeCompleto(data.paciente)} />
          <MesDoCliente cartao={data} />
          <Beneficios cartao={data} />
          <UltimosMeses cartao={data} />
          <CreditoDeSessoes cartao={data} />
          <p className={cn('m-0 text-xs leading-normal', TEXTO_SUAVE)}>
            Quem vê: o profissional que atende este cliente e o administrador da clínica. O cliente vê o dele no app.
          </p>
        </>
      )}
    </div>
  );
}
