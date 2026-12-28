import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2, ShieldCheck } from 'lucide-react';
import AppLayout from '@/components/AppLayout';
import { mensagemPedidoDeAceite } from '@/components/clinica/AtendimentoEmEquipeCard';
import FilaDoWhatsApp from '@/components/equipe/FilaDoWhatsApp';
import LinhaDoAceite from '@/components/equipe/LinhaDoAceite';
import { BarraDeProgresso, Mini, Segmentos } from '@/components/equipe/pecas';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { useClinicaContext } from '@/hooks/useClinicaContext';
import { useEhAdministradorDaClinica } from '@/hooks/useEhAdministradorDaClinica';
import { useClientesDoTermo, useRegistrarPedidoDeAceite, useResumoDoTermo } from '@/hooks/useEquipeDaClinica';
import { mensagemDeErro } from '@/lib/clinica/agendaClinica';
import {
  MARCAR_DE_UMA_VEZ, DIAS_SEM_PEDIR_DE_NOVO, andamentoDoAceite, avancarFila, filtroValidoNaAba, filtrosDaAba, juntarPaginas,
  lerAbaDoAceite, lerFiltroDoAceite, lerProfissionalDoAceite, montarFila, opcoesDeProfissional, paramsDoAceite, primeiroNomeDoCliente,
  proximoDaFila, selecaoInicial, selecaoQueSobrou, textoDeMostrando, textoDoBotaoDePedir,
  type AbaDoAceite, type FiltroDoAceite, type FilaDoWhatsApp as Fila,
} from '@/lib/equipeDaClinica/aceite';
import { getBaseUrl } from '@/utils/linkUrls';
import { shareViaWhatsApp } from '@/utils/whatsapp';
import { cn } from '@/lib/utils';

function textoDosPedidosRecentes(n: number): string {
  return n === 1 ? '1 pedido enviado nos últimos 7 dias.' : `${n} pedidos enviados nos últimos 7 dias.`;
}

/** O administrador pede, pelo WhatsApp, que os clientes ativos aceitem o termo atual: um cliente por vez, com a mensagem que o app já usa. */
export default function PedirAceiteDoTermo() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const [params, setParams] = useSearchParams();
  const { loading: carregandoContexto } = useClinicaContext();
  const administrador = useEhAdministradorDaClinica();

  const aba = lerAbaDoAceite(params.get('aba'));
  const filtro = filtroValidoNaAba(aba, lerFiltroDoAceite(params.get('filtro')));
  const profissional = lerProfissionalDoAceite(params.get('prof'));

  const resumoQuery = useResumoDoTermo(profissional);
  const listaQuery = useClientesDoTermo(aba, filtro, profissional);
  const registrar = useRegistrarPedidoDeAceite();

  const [marcados, setMarcados] = useState<Set<string>>(() => new Set());
  const [fila, setFila] = useState<Fila | null>(null);
  const [abertos, setAbertos] = useState(0);
  const [abrindo, setAbrindo] = useState(false);

  const resumo = resumoQuery.data ?? null;
  const paginas = listaQuery.data?.pages;
  const itens = useMemo(() => juntarPaginas(paginas ?? []), [paginas]);
  const total = paginas && paginas.length > 0 ? paginas[paginas.length - 1].total : 0;
  const marcadosValidos = useMemo(() => selecaoQueSobrou(marcados, itens), [marcados, itens]);
  const agora = new Date();
  const link = `${getBaseUrl()}/paciente/perfil`;
  const previa = mensagemPedidoDeAceite('{nome}', link).replace('{nome}', '[nome do cliente]');
  const opcoes = useMemo(() => opcoesDeProfissional(resumo, aba, user?.id, profissional), [resumo, aba, user?.id, profissional]);
  const filtros = filtrosDaAba(aba, resumo);
  const faltam = aba === 'faltam';
  const primeiros = selecaoInicial(itens, agora);
  const erro = resumoQuery.error ?? listaQuery.error;

  const ir = (novaAba: AbaDoAceite, novoFiltro: FiltroDoAceite, novoProfissional: string | null) => {
    setParams(paramsDoAceite(novaAba, novoFiltro, novoProfissional), { replace: true });
    setMarcados(new Set());
  };

  const alternar = (id: string) => {
    setMarcados((atuais) => {
      const novos = new Set(atuais);
      if (novos.has(id)) novos.delete(id);
      else novos.add(id);
      return novos;
    });
  };

  const iniciarFila = () => {
    setFila(montarFila(itens, marcadosValidos));
    setAbertos(0);
  };

  const fecharFila = () => setFila(null);

  const pular = () => setFila((f) => (f ? avancarFila(f) : f));

  const abrirWhatsApp = async () => {
    const cliente = fila ? proximoDaFila(fila) : null;
    if (!cliente || !cliente.telefone || abrindo) return;
    const resultado = await shareViaWhatsApp(cliente.telefone, mensagemPedidoDeAceite(primeiroNomeDoCliente(cliente), link));
    if (!resultado.success) {
      toast({ title: 'Não consegui abrir o WhatsApp', description: resultado.error ?? 'Confira o telefone do cliente.', variant: 'destructive' });
      return;
    }
    setAbrindo(true);
    try {
      await registrar.mutateAsync([cliente.paciente_id]);
    } catch (err) {
      toast({ title: 'O WhatsApp abriu, mas o pedido não ficou anotado', description: mensagemDeErro(err), variant: 'destructive' });
    } finally {
      setAbrindo(false);
    }
    setAbertos((n) => n + 1);
    setMarcados((atuais) => {
      const novos = new Set(atuais);
      novos.delete(cliente.paciente_id);
      return novos;
    });
    setFila((f) => (f ? avancarFila(f) : f));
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
          <PageHeader icon={<ShieldCheck className="h-5 w-5" />} title="Pedir o aceite do termo" back />
          <div role="status" className="space-y-3 rounded-xl border bg-card p-4">
            <p className="text-sm font-semibold">Esta página é do administrador da clínica.</p>
            <p className="text-sm text-muted-foreground">Só quem administra a clínica pede o aceite do termo aos clientes.</p>
            <Button type="button" variant="outline" className="h-11" onClick={() => navigate('/hoje')}>Voltar para Hoje</Button>
          </div>
        </div>
      </AppLayout>
    );
  }

  const andamento = resumo ? andamentoDoAceite(resumo) : null;
  const rotuloFaltam = resumo ? `Faltam aceitar (${resumo.faltam})` : 'Faltam aceitar';
  const rotuloAceitaram = resumo ? `Já aceitaram (${resumo.aceitaram})` : 'Já aceitaram';
  const vazio = !listaQuery.isLoading && !listaQuery.error && itens.length === 0;
  const textoVazio = faltam && filtro === 'todos'
    ? 'Todos os clientes ativos já aceitaram o termo atual.'
    : 'Nenhum cliente nesta lista.';

  return (
    <AppLayout>
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-4">
        <PageHeader
          icon={<ShieldCheck className="h-5 w-5" />}
          title="Pedir o aceite do termo"
          subtitle="Quem ainda não aceitou o termo atual não pode ser atendido por outro profissional da equipe."
          back="/equipe-da-clinica"
        />

        {erro && (
          <div role="alert" className="space-y-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4">
            <p className="text-sm font-semibold">Não foi possível abrir a lista.</p>
            <p className="text-sm text-muted-foreground">{mensagemDeErro(erro)}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" className="h-11" onClick={() => { resumoQuery.refetch(); listaQuery.refetch(); }}>Tentar de novo</Button>
              {profissional && (
                <Button type="button" variant="ghost" className="h-11" onClick={() => ir(aba, filtro, null)}>Ver todos os profissionais</Button>
              )}
            </div>
          </div>
        )}

        <Card className="space-y-3 p-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold">Já aceitaram o termo atual</h2>
            <span className="text-sm font-bold" data-testid="andamento-do-aceite">{andamento ? andamento.texto : '—'}</span>
          </div>
          {resumoQuery.isLoading && <div className="flex justify-center py-2"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando o resumo" /></div>}
          {andamento && (
            <BarraDeProgresso pct={andamento.pct} cor="hsl(var(--accent))" rotulo="Clientes que já aceitaram o termo atual" />
          )}
          {resumo && (
            <>
              <div className="grid grid-cols-3 gap-2">
                <Mini rotulo="Ativos sem aceite" valor={String(resumo.faltam)} />
                <Mini rotulo="Desses, com telefone" valor={String(resumo.faltam_com_telefone)} />
                <Mini rotulo="Com consulta marcada" valor={String(resumo.faltam_com_consulta)} />
              </div>
              {resumo.pedidos_ultimos_7_dias > 0 && (
                <p className="text-[11px] text-muted-foreground">{textoDosPedidosRecentes(resumo.pedidos_ultimos_7_dias)}</p>
              )}
            </>
          )}
          <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/50 p-2.5 text-xs">
            <span>Quem já aceitou pode ser passado para outro profissional.</span>
            <Button asChild size="sm" variant="outline" className="h-8 shrink-0 px-3 text-[11px]"><Link to="/clinica">Passar</Link></Button>
          </div>
        </Card>

        <Segmentos
          itens={[{ id: 'faltam' as AbaDoAceite, rotulo: rotuloFaltam }, { id: 'aceitaram' as AbaDoAceite, rotulo: rotuloAceitaram }]}
          ativo={aba}
          onEscolher={(nova) => ir(nova, filtro, profissional)}
          rotulo="Quem mostrar"
        />

        {opcoes.length > 2 && (
          <div className="space-y-1">
            <Label htmlFor="aceite-profissional" className="text-xs font-medium">Profissional</Label>
            <select
              id="aceite-profissional"
              className="h-11 w-full rounded-xl border bg-background px-3 text-sm"
              value={profissional ?? ''}
              onChange={(e) => ir(aba, filtro, lerProfissionalDoAceite(e.target.value))}
            >
              {opcoes.map((o) => <option key={o.id ?? 'todos'} value={o.id ?? ''}>{o.rotulo}</option>)}
            </select>
          </div>
        )}

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtros da lista">
          {filtros.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={f.id === filtro}
              onClick={() => ir(aba, f.id, profissional)}
              className={cn(
                'min-h-9 rounded-full border px-3 text-xs transition-colors',
                f.id === filtro ? 'border-primary bg-primary/10 font-semibold text-primary' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {f.rotulo}{f.contagem !== null ? ` (${f.contagem})` : ''}
            </button>
          ))}
        </div>

        {faltam && (
          <div className="rounded-xl border p-3">
            <p className="mb-1 text-[11px] font-semibold">Mensagem que vai no WhatsApp (a que o app já usa hoje)</p>
            <p className="text-xs leading-relaxed text-muted-foreground" data-testid="mensagem-do-pedido">{previa}</p>
          </div>
        )}

        <Card className="p-4">
          <div className="mb-1 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Clientes</h2>
            {faltam && (marcadosValidos.size > 0
              ? <Button type="button" variant="ghost" size="sm" className="h-9 text-xs" onClick={() => setMarcados(new Set())}>Limpar seleção</Button>
              : (
                <Button type="button" variant="outline" size="sm" className="h-9 text-xs" disabled={primeiros.length === 0} onClick={() => setMarcados(new Set(primeiros))}>
                  Marcar os {MARCAR_DE_UMA_VEZ} primeiros
                </Button>
              ))}
          </div>

          {listaQuery.isLoading && <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Carregando a lista" /></div>}
          {vazio && <p className="py-6 text-center text-sm text-muted-foreground">{textoVazio}</p>}

          {itens.length > 0 && (
            <ul className="divide-y" aria-label="Clientes">
              {itens.map((c) => (
                <LinhaDoAceite key={c.paciente_id} cliente={c} aba={aba} marcado={marcadosValidos.has(c.paciente_id)} agora={agora} onAlternar={alternar} />
              ))}
            </ul>
          )}

          {itens.length > 0 && (
            <p className="mt-3 text-center text-[11px] text-muted-foreground">
              {textoDeMostrando(itens.length, total)}
              {listaQuery.hasNextPage && (
                <>
                  {' · '}
                  <button type="button" className="font-semibold text-primary underline-offset-2 hover:underline" disabled={listaQuery.isFetchingNextPage} onClick={() => listaQuery.fetchNextPage()}>
                    {listaQuery.isFetchingNextPage ? 'carregando…' : 'ver mais'}
                  </button>
                </>
              )}
            </p>
          )}
        </Card>

        {faltam && (
          <p className="text-[11px] leading-snug text-muted-foreground">
            Quem recebeu o pedido há menos de {DIAS_SEM_PEDIR_DE_NOVO} dias vem desmarcado, para ninguém receber duas vezes seguidas.
          </p>
        )}

        {faltam && marcadosValidos.size > 0 && (
          <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 -mx-4 border-t bg-background/95 px-4 py-3 backdrop-blur md:bottom-0">
            <Button type="button" className="h-12 w-full" onClick={iniciarFila}>{textoDoBotaoDePedir(marcadosValidos.size)}</Button>
            <p className="mt-1.5 text-center text-[10px] text-muted-foreground">
              O WhatsApp abre com a mensagem pronta. Você toca em enviar e volta para o próximo.
            </p>
          </div>
        )}
      </div>

      <FilaDoWhatsApp fila={fila} abertos={abertos} ocupado={abrindo} link={link} onAbrir={abrirWhatsApp} onPular={pular} onFechar={fecharFila} />
    </AppLayout>
  );
}
