import { useMemo } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ClipboardList, Loader2, Users, Wallet } from 'lucide-react';
import AppLayout from '@/components/AppLayout';
import CombinadoDePagamento from '@/components/equipe/CombinadoDePagamento';
import PrimeirosPassos from '@/components/equipe/PrimeirosPassos';
import {
  AvatarDaPessoa, BarraDeProgresso, Mini, NavegadorDeMes, LinhaDeValor, SecaoDaEquipe, Segmentos,
} from '@/components/equipe/pecas';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { useClinicaContext } from '@/hooks/useClinicaContext';
import { useEhAdministradorDaClinica } from '@/hooks/useEhAdministradorDaClinica';
import { useFichaDaPessoa, useResumoDoTermo } from '@/hooks/useEquipeDaClinica';
import { mensagemDeErro, reais } from '@/lib/clinica/agendaClinica';
import { hojeLocalISO } from '@/lib/dataLocal';
import {
  rotuloDaSemana, textoDeDesde, textoDoDiaDoAceite, textoDosProximos7, valorDeFaltas,
} from '@/lib/equipeDaClinica/apresentacao';
import {
  TIPOS_DE_PERIODO, lerPeriodoDaUrl, palavraDoPeriodo, periodoParaUrl, rotuloDoPeriodo, type TipoDePeriodo,
} from '@/lib/equipeDaClinica/periodos';
import {
  faltaAlgumPasso, lembreteDeHorarios, nomeDaPessoa, ocupacaoDaAgenda, parteDoRecebido, passosDaPessoa, percentualDeFaltas,
  perfilDaPessoa, rotuloDoPapel, somarValores, ticketMedio,
} from '@/lib/equipeDaClinica/regras';
import { primeiroDiaDoMes, somarMeses } from '@/lib/notasFiscais/meses';

const PRIMEIRO_MES = '2000-01-01';

/** A ficha de uma pessoa da equipe: agenda, clientes, quantidade de registros e dinheiro. O conteúdo do prontuário não aparece. */
export default function EquipeDaPessoa() {
  const navigate = useNavigate();
  const { userId } = useParams<{ userId: string }>();
  const [params, setParams] = useSearchParams();
  const { loading: carregandoContexto } = useClinicaContext();
  const administrador = useEhAdministradorDaClinica();
  const hoje = hojeLocalISO();
  const mesAtual = primeiroDiaDoMes(hoje);
  const periodo = useMemo(() => lerPeriodoDaUrl(params.get('p'), params.get('mes'), hoje), [params, hoje]);

  const { data: ficha, isLoading, error, refetch } = useFichaDaPessoa(userId, periodo);
  const termo = useResumoDoTermo(null);

  const busca = params.toString() ? `?${params.toString()}` : '';
  const voltar = `/equipe-da-clinica${busca}`;
  const escolherTipo = (tipo: TipoDePeriodo) => setParams(periodoParaUrl(tipo, periodo.mes ?? mesAtual, hoje), { replace: true });
  const irParaMes = (novo: string) => setParams(periodoParaUrl('mes', novo, hoje), { replace: true });

  const passos = useMemo(() => {
    if (!ficha) return [];
    return passosDaPessoa(
      { ...ficha.pessoa, clientes_ativos: ficha.clientes.ativos },
      textoDoDiaDoAceite(ficha.pessoa.aceito_em, hoje),
      termo.data?.aceitaram ?? null,
    );
  }, [ficha, termo.data, hoje]);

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

  const nome = ficha ? nomeDaPessoa(ficha.pessoa) : '';
  const ehDono = ficha?.pessoa.papel === 'dono';
  const recebido = ficha ? somarValores([ficha.dinheiro.vendas_valor, ficha.dinheiro.sessoes_valor]) : 0;
  const parte = ficha ? parteDoRecebido(recebido, ficha.dinheiro.recebido_clinica) : null;
  const ticket = ficha ? ticketMedio(ficha.dinheiro) : null;
  const pctFaltas = ficha ? percentualDeFaltas(ficha.agenda.feitas, ficha.agenda.faltas) : null;
  const ocupacao = ficha ? ocupacaoDaAgenda(ficha.agenda.proximos7.marcadas, ficha.agenda.proximos7.livres) : null;
  const perfil = ficha ? perfilDaPessoa(ficha.pessoa.perfil) : null;
  const desde = ficha ? textoDeDesde(ficha.pessoa.aceito_em) : null;
  const semanas = ficha?.agenda.por_semana ?? [];
  const maiorSemana = Math.max(1, ...semanas.map((s) => s.feitas));

  return (
    <AppLayout>
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-4">
        <Link to={voltar} className="inline-flex min-h-9 items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />Equipe da clínica
        </Link>

        {isLoading && <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Carregando a ficha" /></div>}

        {error && !isLoading && (
          <div role="alert" className="space-y-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4">
            <p className="text-sm font-semibold">Não foi possível abrir esta ficha.</p>
            <p className="text-sm text-muted-foreground">{mensagemDeErro(error)}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" className="h-11" onClick={() => refetch()}>Tentar de novo</Button>
              <Button type="button" variant="ghost" className="h-11" onClick={() => navigate(voltar)}>Voltar para a equipe</Button>
            </div>
          </div>
        )}

        {ficha && (
          <>
            <div className="flex items-center gap-3">
              <AvatarDaPessoa nome={ficha.pessoa.nome} indice={ehDono ? 0 : 1} grande />
              <div className="min-w-0">
                <h1 className="truncate text-lg font-bold leading-tight">{nome}</h1>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                  <Badge variant={ehDono ? 'default' : 'secondary'} className="text-[10px]">{rotuloDoPapel(ficha.pessoa.papel)}</Badge>
                  <span className="text-[11px] text-muted-foreground">{[perfil, desde].filter(Boolean).join(' · ')}</span>
                </div>
              </div>
            </div>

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

            {faltaAlgumPasso(passos) && (
              <PrimeirosPassos
                passos={passos}
                ehAdministrador={ehDono}
                lembrete={lembreteDeHorarios(ficha.pessoa.nome)}
                onConfigurarHorarios={() => navigate('/configuracoes')}
                onPassarClientes={() => navigate('/clinica')}
              />
            )}

            <SecaoDaEquipe titulo="Agenda" icone={<CalendarDays className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}>
              <div className="grid grid-cols-4 gap-2">
                <Mini rotulo="Feitas" valor={String(ficha.agenda.feitas)} />
                <Mini rotulo="Faltas" valor={valorDeFaltas(ficha.agenda.faltas, pctFaltas)} />
                <Mini rotulo="Canceladas" valor={String(ficha.agenda.canceladas)} />
                <Mini rotulo="Por fazer" valor={String(ficha.agenda.a_fazer)} />
              </div>
              {ficha.agenda.sem_baixa > 0 && (
                <p className="rounded-lg bg-amber-50 p-2 text-[11px] leading-snug text-amber-900 dark:bg-amber-950/30 dark:text-amber-200" data-testid="sem-baixa">
                  {ficha.agenda.sem_baixa === 1
                    ? '1 consulta de dias anteriores está sem baixa (feita ou falta).'
                    : `${ficha.agenda.sem_baixa} consultas de dias anteriores estão sem baixa (feita ou falta).`}
                  {' '}Os números ficam menores até a baixa ser dada.
                </p>
              )}
              {semanas.length > 1 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium">Consultas feitas por semana</p>
                  <div className="flex items-end gap-2" role="img" aria-label={`Consultas feitas por semana: ${semanas.map((s) => `${rotuloDaSemana(s.inicio, s.fim)}: ${s.feitas}`).join('; ')}`}>
                    {semanas.map((s) => (
                      <div key={s.inicio} className="flex flex-1 flex-col items-center justify-end gap-1">
                        <span className="text-[10px] font-semibold">{s.feitas}</span>
                        <div className="w-full rounded-t bg-primary/80" style={{ height: Math.max(2, Math.round((s.feitas / maiorSemana) * 48)) }} />
                        <span className="text-[9px] text-muted-foreground">{rotuloDaSemana(s.inicio, s.fim)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="space-y-1.5 rounded-lg bg-muted/50 p-2.5">
                {ocupacao !== null ? (
                  <>
                    <div className="flex justify-between gap-2 text-xs">
                      <span className="font-medium">Próximos 7 dias</span>
                      <span className="text-right font-semibold">{textoDosProximos7(ficha.agenda.proximos7.marcadas, ficha.agenda.proximos7.livres)}</span>
                    </div>
                    <BarraDeProgresso pct={ocupacao} rotulo="Ocupação da agenda nos próximos 7 dias" />
                    <p className="text-[10px] text-muted-foreground">Agenda {ocupacao}% ocupada.</p>
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {ficha.pessoa.tem_horarios
                      ? 'Nenhuma consulta marcada nem horário livre nos próximos 7 dias.'
                      : 'Sem horários de atendimento configurados: não aparece em Horários livres.'}
                  </p>
                )}
              </div>
              <Button asChild variant="outline" className="h-11 w-full gap-2">
                <Link to="/agenda-clinica"><CalendarDays className="h-4 w-4" aria-hidden="true" />Abrir a agenda da clínica</Link>
              </Button>
            </SecaoDaEquipe>

            <SecaoDaEquipe titulo="Clientes" icone={<Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}>
              <div className="grid grid-cols-3 gap-2">
                <Mini rotulo="Ativos" valor={String(ficha.clientes.ativos)} />
                <Mini rotulo={`Novos ${palavraDoPeriodo(periodo.tipo)}`} valor={String(ficha.clientes.novos)} />
                <Mini rotulo="Que sumiram" valor={String(ficha.clientes.sumidos)} />
              </div>
              {ficha.clientes.ativos > 0 && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span>Aceitaram o termo atual</span>
                    <span className="font-semibold">{ficha.clientes.com_termo} de {ficha.clientes.ativos}</span>
                  </div>
                  <BarraDeProgresso
                    pct={Math.round((ficha.clientes.com_termo / ficha.clientes.ativos) * 100)}
                    cor="hsl(var(--accent))"
                    rotulo="Clientes que aceitaram o termo atual"
                  />
                  <p className="text-[10px] text-muted-foreground">Quem aceitou pode ser atendido por outros profissionais da equipe.</p>
                </div>
              )}
              <div className="flex gap-2">
                <Button asChild variant="outline" className="h-11 flex-1 text-xs">
                  <Link to={`/equipe-da-clinica/aceite-do-termo?prof=${ficha.pessoa.user_id}`}>Pedir o aceite</Link>
                </Button>
                <Button asChild variant="outline" className="h-11 flex-1 text-xs">
                  <Link to="/clinica">Passar clientes</Link>
                </Button>
              </div>
            </SecaoDaEquipe>

            <SecaoDaEquipe
              titulo="Avaliações e registros"
              icone={<ClipboardList className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
              nota="Só quantidades. O conteúdo continua só com a equipe que cuida de cada cliente."
            >
              <div className="grid grid-cols-3 gap-2">
                <Mini rotulo="Avaliações feitas" valor={String(ficha.registros.avaliacoes)} />
                <Mini rotulo="Exames e testes" valor={String(ficha.registros.exames)} />
                <Mini rotulo="Evoluções escritas" valor={String(ficha.registros.evolucoes)} />
              </div>
              <p className="text-[11px] text-muted-foreground">Avaliações = 1ª consulta e reavaliação que aconteceram na agenda.</p>
            </SecaoDaEquipe>

            <SecaoDaEquipe titulo="Dinheiro" icone={<Wallet className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}>
              <div className="rounded-xl border border-primary/30 bg-primary/5 p-3">
                <p className="text-[11px] text-muted-foreground">Recebido {palavraDoPeriodo(periodo.tipo)}</p>
                <p className="text-xl font-bold" data-testid="recebido-da-pessoa">{reais(recebido)}</p>
                {parte !== null && <p className="text-[11px] text-muted-foreground">{parte}% de tudo que a equipe recebeu</p>}
              </div>
              <div className="space-y-1.5">
                <LinhaDeValor rotulo={`Vendas confirmadas (${ficha.dinheiro.vendas_qtd})`} valor={reais(ficha.dinheiro.vendas_valor)} />
                <LinhaDeValor rotulo={`Sessões cobradas na hora (${ficha.dinheiro.sessoes_qtd})`} valor={reais(ficha.dinheiro.sessoes_valor)} />
                <LinhaDeValor rotulo={ficha.dinheiro.pendentes_qtd > 0 ? `A receber (${ficha.dinheiro.pendentes_qtd})` : 'A receber'} valor={reais(ficha.dinheiro.a_receber)} />
                <LinhaDeValor rotulo="Ticket médio" valor={ticket === null ? '—' : reais(ticket)} />
                <LinhaDeValor rotulo="Vendas canceladas" valor={String(ficha.dinheiro.vendas_canceladas)} />
              </div>
              <p className="text-[10px] leading-snug text-muted-foreground">Convênio fica de fora. Sessões cobradas na hora e vendas não se somam duas vezes.</p>
            </SecaoDaEquipe>

            {!ehDono && (
              <CombinadoDePagamento
                key={JSON.stringify(ficha.combinado)}
                userId={ficha.pessoa.user_id}
                nome={nome}
                combinado={ficha.combinado}
                recebido={recebido}
                clientesNovos={ficha.clientes.novos}
                periodoEhMes={periodo.tipo === 'mes'}
              />
            )}
          </>
        )}
      </div>
    </AppLayout>
  );
}
