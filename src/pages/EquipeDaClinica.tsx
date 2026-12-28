import { useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarDays, Loader2, TrendingDown, TrendingUp, Users } from 'lucide-react';
import AppLayout from '@/components/AppLayout';
import CartaoDaPessoa, { CartaoDaRecepcao } from '@/components/equipe/CartaoDaPessoa';
import {
  AvisoComAcao, Kpi, NavegadorDeMes, Segmentos,
} from '@/components/equipe/pecas';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { useAuth } from '@/contexts/AuthContext';
import { useClinicaContext } from '@/hooks/useClinicaContext';
import { useEhAdministradorDaClinica } from '@/hooks/useEhAdministradorDaClinica';
import {
  useResumoDaEquipe, useResumoDoTermo, useResumoParaComparar,
} from '@/hooks/useEquipeDaClinica';
import { mensagemDeErro, reais } from '@/lib/clinica/agendaClinica';
import { hojeLocalISO } from '@/lib/dataLocal';
import {
  comparacaoDoPeriodo, corDaDivisao, textoDeFaltas, textoDosProximos7,
} from '@/lib/equipeDaClinica/apresentacao';
import {
  TIPOS_DE_PERIODO, lerPeriodoDaUrl, periodoParaComparar, periodoParaUrl, rotuloDoPeriodo, type TipoDePeriodo,
} from '@/lib/equipeDaClinica/periodos';
import {
  alertasDaEquipe, nomeDaPessoa, ordenarPorRecebido, partesDoRecebido, recebidoDaPessoa, totaisDaEquipe, type AlertaDaEquipe,
} from '@/lib/equipeDaClinica/regras';
import { primeiroDiaDoMes, somarMeses } from '@/lib/notasFiscais/meses';
import { cn } from '@/lib/utils';

const PRIMEIRO_MES = '2000-01-01';

/** Visão do administrador sobre a equipe: o que cada pessoa fez no período. Só números; o prontuário dos clientes não aparece. */
export default function EquipeDaClinica() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const { loading: carregandoContexto } = useClinicaContext();
  const administrador = useEhAdministradorDaClinica();
  const hoje = hojeLocalISO();
  const mesAtual = primeiroDiaDoMes(hoje);
  const periodo = useMemo(() => lerPeriodoDaUrl(params.get('p'), params.get('mes'), hoje), [params, hoje]);
  const comparacao = useMemo(() => periodoParaComparar(periodo, hoje), [periodo, hoje]);

  const resumo = useResumoDaEquipe(periodo, true);
  const anterior = useResumoParaComparar(comparacao?.periodo ?? null);
  const termo = useResumoDoTermo(null);

  const pessoas = useMemo(() => ordenarPorRecebido(resumo.data?.pessoas ?? []), [resumo.data]);
  const partes = useMemo(() => partesDoRecebido(pessoas), [pessoas]);
  const totais = useMemo(() => totaisDaEquipe(pessoas), [pessoas]);
  const totaisAnteriores = useMemo(() => (anterior.data ? totaisDaEquipe(anterior.data.pessoas) : null), [anterior.data]);
  const frase = useMemo(
    () => (comparacao ? comparacaoDoPeriodo(totais, totaisAnteriores, comparacao.texto) : null),
    [comparacao, totais, totaisAnteriores],
  );
  const alertas = useMemo(() => alertasDaEquipe(pessoas, termo.data ?? null), [pessoas, termo.data]);

  const busca = params.toString() ? `?${params.toString()}` : '';
  const escolherTipo = (tipo: TipoDePeriodo) => {
    setParams(periodoParaUrl(tipo, periodo.mes ?? mesAtual, hoje), { replace: true });
  };
  const irParaMes = (novo: string) => {
    setParams(periodoParaUrl('mes', novo, hoje), { replace: true });
  };
  const agir = (a: AlertaDaEquipe) => {
    if (a.acao === 'ver_pessoa' && a.userId) navigate(`/equipe-da-clinica/${a.userId}${busca}`);
    else if (a.acao === 'pedir_aceite') navigate('/equipe-da-clinica/aceite-do-termo');
    else if (a.acao === 'abrir_horarios') navigate('/configuracoes');
  };

  if (carregandoContexto) {
    return (
      <AppLayout>
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Carregando" /></div>
      </AppLayout>
    );
  }

  if (!administrador) {
    return (
      <AppLayout>
        <div className="mx-auto max-w-3xl space-y-4 px-4 py-4">
          <PageHeader icon={<Users className="h-5 w-5" />} title="Equipe da clínica" back />
          <div role="status" className="space-y-3 rounded-xl border bg-card p-4">
            <p className="text-sm font-semibold">Esta página é do administrador da clínica.</p>
            <p className="text-sm text-muted-foreground">Só quem administra a clínica acompanha o trabalho da equipe.</p>
            <Button type="button" variant="outline" className="h-11" onClick={() => navigate('/hoje')}>Voltar para Hoje</Button>
          </div>
        </div>
      </AppLayout>
    );
  }

  const dados = resumo.data;
  const semGente = !!dados && dados.pessoas.length === 0 && dados.recepcao.length === 0;
  const recebidoZerado = totais.recebido <= 0;

  return (
    <AppLayout>
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-4">
        <PageHeader
          icon={<Users className="h-5 w-5" />}
          title="Equipe da clínica"
          subtitle="O que cada pessoa fez no período. Só números: o histórico clínico dos clientes não aparece aqui."
          back
        />

        <Segmentos itens={TIPOS_DE_PERIODO.map((t) => ({ id: t.tipo, rotulo: t.rotulo }))} ativo={periodo.tipo} onEscolher={escolherTipo} rotulo="Período" />

        {periodo.tipo === 'mes' && periodo.mes ? (
          <NavegadorDeMes
            rotulo={rotuloDoPeriodo(periodo)}
            anteriorDesligado={somarMeses(periodo.mes, -1) < PRIMEIRO_MES}
            proximoDesligado={periodo.mes >= mesAtual}
            onAnterior={() => irParaMes(somarMeses(periodo.mes ?? mesAtual, -1))}
            onProximo={() => irParaMes(somarMeses(periodo.mes ?? mesAtual, 1))}
          />
        ) : (
          <p className="text-center text-[15px] font-semibold" aria-live="polite">{rotuloDoPeriodo(periodo)}</p>
        )}

        {resumo.isLoading && (
          <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Carregando a equipe" /></div>
        )}

        {resumo.error && !resumo.isLoading && (
          <div role="alert" className="space-y-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4">
            <p className="text-sm font-semibold">Não foi possível abrir a equipe.</p>
            <p className="text-sm text-muted-foreground">{mensagemDeErro(resumo.error)}</p>
            <Button type="button" variant="outline" className="h-11" onClick={() => resumo.refetch()}>Tentar de novo</Button>
          </div>
        )}

        {semGente && (
          <section aria-label="Equipe vazia" className="space-y-3 rounded-xl border bg-card p-5 text-center">
            <p className="text-sm font-semibold">Ainda não há pessoas na equipe.</p>
            <p className="text-sm text-muted-foreground">Convide profissionais e a recepção em Minha Clínica. Quando aceitarem, elas aparecem aqui.</p>
            <Button asChild className="h-11"><Link to="/clinica">Ir para Minha Clínica</Link></Button>
          </section>
        )}

        {dados && !semGente && (
          <>
            <div className="grid grid-cols-2 gap-2" aria-label="Resumo do período">
              <Kpi rotulo="Recebido pela equipe" valor={reais(totais.recebido)} destaque nota="vendas + sessões cobradas" />
              <Kpi rotulo="Consultas feitas" valor={String(totais.feitas)} nota={textoDeFaltas(totais.faltas, totais.pctFaltas)} />
              <Kpi rotulo="Clientes novos" valor={String(totais.novos)} />
              <Kpi rotulo="Avaliações feitas" valor={String(totais.avaliacoes)} nota="1ª consulta e reavaliação" />
            </div>

            {frase && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground" data-testid="comparacao-do-periodo">
                {frase.tom === 'desce'
                  ? <TrendingDown className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                  : <TrendingUp className={cn('h-3.5 w-3.5', frase.tom === 'sobe' ? 'text-emerald-600' : 'text-muted-foreground')} aria-hidden="true" />}
                <span>
                  <span className={cn('font-semibold', frase.tom === 'sobe' && 'text-emerald-700 dark:text-emerald-400', frase.tom === 'desce' && 'text-amber-700 dark:text-amber-400')}>{frase.variacao}</span>
                  {' '}{frase.resto}
                </span>
              </p>
            )}

            {totais.proximos7 && (
              <div className="flex items-center gap-2 rounded-xl border p-3 text-xs" data-testid="proximos-7-dias">
                <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <p><span className="font-semibold">Próximos 7 dias:</span> {textoDosProximos7(totais.proximos7.marcadas, totais.proximos7.livres)}</p>
              </div>
            )}

            <section className="space-y-3 rounded-xl border p-3" aria-label="Quanto cada um recebeu">
              <h2 className="text-sm font-semibold">Quanto cada um recebeu</h2>
              {recebidoZerado ? (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Nada recebido neste período. Quando houver vendas confirmadas ou sessões cobradas na hora, a divisão aparece aqui.
                </p>
              ) : (
                <>
                  <div className="flex h-3 overflow-hidden rounded-full bg-muted" role="img" aria-label="Divisão do recebido entre as pessoas">
                    {pessoas.map((p, i) => (partes[p.user_id] > 0
                      ? <div key={p.user_id} style={{ width: `${partes[p.user_id]}%`, background: corDaDivisao(i) }} />
                      : null))}
                  </div>
                  <div className="space-y-1.5">
                    {pessoas.map((p, i) => (
                      <div key={p.user_id} className="flex items-center gap-2 text-xs">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: partes[p.user_id] > 0 ? corDaDivisao(i) : 'hsl(var(--muted-foreground) / 0.4)' }} />
                        <span className="min-w-0 flex-1 truncate">{nomeDaPessoa(p)}</span>
                        <span className="w-9 text-right font-semibold">{partes[p.user_id]}%</span>
                        <span className="w-24 text-right text-muted-foreground">{reais(recebidoDaPessoa(p))}</span>
                      </div>
                    ))}
                  </div>
                  <p className="text-[10px] leading-snug text-muted-foreground">
                    Vendas confirmadas + sessões cobradas na hora, de cada profissional. Convênio fica de fora.
                  </p>
                </>
              )}
            </section>

            {alertas.length > 0 && (
              <section className="space-y-2" aria-label="Atenção">
                <h2 className="text-sm font-semibold">Precisa da sua atenção</h2>
                {alertas.map((a) => (
                  <AvisoComAcao key={a.id} rotuloDaAcao={a.rotuloDaAcao} onAcao={() => agir(a)}>{a.texto}</AvisoComAcao>
                ))}
              </section>
            )}

            <section className="space-y-2" aria-label="Pessoas">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Pessoas da clínica</h2>
                <span className="text-[11px] text-muted-foreground">Ordem: quem recebeu mais</span>
              </div>
              {pessoas.map((p, i) => (
                <CartaoDaPessoa
                  key={p.user_id}
                  pessoa={p}
                  indice={i}
                  parte={partes[p.user_id] ?? 0}
                  ehVoce={p.user_id === user?.id}
                  para={`/equipe-da-clinica/${p.user_id}${busca}`}
                />
              ))}
              {dados.recepcao.map((r, i) => <CartaoDaRecepcao key={r.user_id} pessoa={r} indice={pessoas.length + i} />)}
            </section>

            <p className="pb-2 text-center text-[10px] text-muted-foreground">
              Toque em uma pessoa para ver a agenda, os clientes, as avaliações e o dinheiro dela.
            </p>
          </>
        )}
      </div>
    </AppLayout>
  );
}
