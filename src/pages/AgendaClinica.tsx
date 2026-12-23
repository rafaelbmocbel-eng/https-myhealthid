import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { addDays, format, startOfDay } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { CalendarDays, ChevronLeft, ChevronRight, Loader2, Plus, Phone, AlertTriangle, ArrowLeft, Search, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import AppLayout from '@/components/AppLayout';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useMinhaClinica } from '@/hooks/useMinhaClinica';
import { useClinicaContext } from '@/hooks/useClinicaContext';
import { useLocaisDaClinica } from '@/hooks/useLocaisDaClinica';
import { rotuloPerfil } from '@/lib/chancela';
import { cn } from '@/lib/utils';
import {
  conflitos, erroDeHorarioOcupado, FORMAS_PAGAMENTO, lerValor, mensagemDeErro, montarHorario, nomeDoCliente,
  profissionaisQueAtendem, reais, ROTULO_STATUS, situacaoDaConfirmacao, TIPOS_ATENDIMENTO, type FormaPagamento,
  type ItemAgendaClinica,
} from '@/lib/clinica/agendaClinica';
import { duracaoEmMinutos, type HorarioLivre } from '@/lib/clinica/horariosLivres';
import {
  campoLocalSeMudou, localInicial, locaisDoHorario, locaisParaAgendar, nomeDoLocal, precisaEscolherLocal,
} from '@/lib/clinica/locais';
import { SeletorDeLocal } from '@/components/agenda/SeletorDeLocal';
import HorariosLivres from '@/components/clinica/HorariosLivres';
import VendaRapidaDialog, { type AlvoDaVenda } from '@/components/clinica/VendaRapidaDialog';
import CaixaDoDia from '@/components/clinica/CaixaDoDia';
import VenderPacoteDialog, { type AlvoDoPacote } from '@/components/clinica/VenderPacoteDialog';
import AtendidosSemVenda from '@/components/clinica/AtendidosSemVenda';

type Rpc = (nome: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
const rpc: Rpc = (nome, args) => (supabase as unknown as { rpc: Rpc }).rpc(nome, args);

interface ClienteDaClinica { id: string; nome: string | null; sobrenome: string | null; telefone: string | null }

interface Formulario {
  id: string | null;
  terapeutaId: string;
  cliente: ClienteDaClinica | null;
  nomeAvulso: string;
  data: string;
  hora: string;
  duracao: number;
  tipo: string;
  observacoes: string;
  cobranca: 'nenhuma' | 'na_chegada' | 'pago';
  valor: string;
  forma: FormaPagamento;
  /** Setor escolhido ('' = nenhum ainda; com um único setor possível o formulário já usa esse). No banco é "local". */
  localId: string;
  /** Setor que a marcação já tinha ao remarcar; serve para só mexer no setor se a pessoa mudar. */
  localAnterior: string | null;
  /** Marcação feita por um horário livre da busca: o servidor confere o horário, o setor e o cliente ao gravar. */
  vaga: { inicio: string; fim: string; profissionalNome: string; locais: string[] } | null;
}

const DURACOES = [30, 40, 45, 50, 60, 90];

function useClientesDaClinica(busca: string, ativo: boolean) {
  const [termo, setTermo] = useState(busca);
  useEffect(() => {
    const t = setTimeout(() => setTermo(busca), 300);
    return () => clearTimeout(t);
  }, [busca]);
  return useQuery({
    queryKey: ['clinica-clientes-busca', termo],
    enabled: ativo && termo.trim().length >= 2,
    queryFn: async () => {
      const { data, error } = await rpc('clinica_clientes', { p_busca: termo.trim(), p_limite: 20 });
      if (error) throw new Error(error.message);
      return (data as ClienteDaClinica[]) ?? [];
    },
  });
}

export default function AgendaClinica() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { papel, loading: carregandoPapel } = useClinicaContext();
  const { data: equipe, isLoading: carregandoEquipe } = useMinhaClinica();
  const profissionais = useMemo(() => profissionaisQueAtendem(equipe), [equipe]);
  const podeAgendar = papel === 'dono' || papel === 'recepcao';

  const [dia, setDia] = useState(() => startOfDay(new Date()));
  const [filtro, setFiltro] = useState<string | null>(null);
  const [form, setForm] = useState<Formulario | null>(null);
  const [busca, setBusca] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [aba, setAba] = useState<'agenda' | 'livres' | 'caixa' | 'sem_venda'>('agenda');
  const [receber, setReceber] = useState<AlvoDaVenda | null>(null);
  const [pacote, setPacote] = useState<AlvoDoPacote | null>(null);
  const [filtroSetor, setFiltroSetor] = useState('');

  const { data: dadosLocais } = useLocaisDaClinica(equipe?.clinica.ativa ? equipe.clinica.id : undefined);
  const todosLocais = useMemo(() => dadosLocais?.locais ?? [], [dadosLocais]);
  const vinculos = useMemo(() => dadosLocais?.vinculos ?? [], [dadosLocais]);
  const setoresAtivos = useMemo(() => todosLocais.filter((l) => l.ativo), [todosLocais]);
  const setorFiltrado = setoresAtivos.length > 1 && setoresAtivos.some((l) => l.id === filtroSetor) ? filtroSetor : '';

  const chave = ['clinica-agenda', dia.toISOString()];
  const { data: itens = [], isLoading, error } = useQuery({
    queryKey: chave,
    enabled: podeAgendar,
    queryFn: async () => {
      const { data, error: e } = await rpc('clinica_agenda', {
        p_inicio: dia.toISOString(),
        p_fim: addDays(dia, 1).toISOString(),
      });
      if (e) throw new Error(e.message);
      return (data as ItemAgendaClinica[]) ?? [];
    },
  });

  const { data: clientes = [], isFetching: buscandoClientes } = useClientesDaClinica(busca, !!form && !form.cliente);

  const colunas = filtro ? profissionais.filter((p) => p.user_id === filtro) : profissionais;
  const doProfissional = (id: string) => itens.filter((a) => a.terapeuta_id === id && (!setorFiltrado || a.local_id === setorFiltrado));

  const novo = (terapeutaId?: string) => {
    setBusca('');
    setForm({
      id: null,
      terapeutaId: terapeutaId || filtro || profissionais[0]?.user_id || '',
      cliente: null,
      nomeAvulso: '',
      data: format(dia, 'yyyy-MM-dd'),
      hora: '08:00',
      duracao: 50,
      tipo: 'retorno',
      observacoes: '',
      cobranca: 'nenhuma',
      valor: '',
      forma: 'pix',
      localId: '',
      localAnterior: null,
      vaga: null,
    });
  };

  const marcarHorarioLivre = (h: HorarioLivre, setorDoFiltro: string) => {
    const ini = new Date(h.inicio);
    const locaisDoHorarioLivre = h.locais ?? [];
    setBusca('');
    setForm({
      id: null,
      terapeutaId: h.profissional_id,
      cliente: null,
      nomeAvulso: '',
      data: format(ini, 'yyyy-MM-dd'),
      hora: format(ini, 'HH:mm'),
      duracao: duracaoEmMinutos(h),
      tipo: 'retorno',
      observacoes: '',
      cobranca: 'nenhuma',
      valor: '',
      forma: 'pix',
      localId: setorDoFiltro && locaisDoHorarioLivre.includes(setorDoFiltro) ? setorDoFiltro : '',
      localAnterior: null,
      vaga: { inicio: h.inicio, fim: h.fim, profissionalNome: h.profissional_nome || 'Profissional', locais: locaisDoHorarioLivre },
    });
  };

  const remarcar = (a: ItemAgendaClinica) => {
    const ini = new Date(a.data_inicio);
    setBusca('');
    setForm({
      id: a.id,
      terapeutaId: a.terapeuta_id,
      cliente: a.paciente_id ? { id: a.paciente_id, nome: a.cliente_nome, sobrenome: null, telefone: a.cliente_telefone } : null,
      nomeAvulso: a.paciente_id ? '' : a.titulo || '',
      data: format(ini, 'yyyy-MM-dd'),
      hora: format(ini, 'HH:mm'),
      duracao: Math.max(10, Math.round((new Date(a.data_fim).getTime() - ini.getTime()) / 60_000)),
      tipo: a.tipo_atendimento || 'retorno',
      observacoes: a.observacoes || '',
      cobranca: 'nenhuma',
      valor: '',
      forma: 'pix',
      localId: a.local_id ?? '',
      localAnterior: a.local_id,
      vaga: null,
    });
  };

  const membroDoProfissional = (userId: string) => equipe?.membros.find((m) => m.user_id === userId)?.id ?? null;
  // Horário livre: vale o que o servidor listou. Marcação manual: os setores ativos em que o profissional atende.
  const locaisDoForm = !form
    ? []
    : form.vaga
      ? locaisDoHorario(todosLocais, form.vaga.locais)
      : locaisParaAgendar(todosLocais, vinculos, membroDoProfissional(form.terapeutaId));
  const localDoForm = form ? form.localId || localInicial(locaisDoForm) : '';
  const faltaSetor = !!form && precisaEscolherLocal(locaisDoForm, form.tipo, localDoForm);

  const horario = !form ? null : form.vaga ? { inicio: form.vaga.inicio, fim: form.vaga.fim } : montarHorario(form.data, form.hora, form.duracao);
  const choques = form && horario && !form.vaga ? conflitos(itens, form.terapeutaId, horario.inicio, horario.fim, form.id) : [];
  const nomeCliente = form?.cliente
    ? [form.cliente.nome, form.cliente.sobrenome].filter(Boolean).join(' ')
    : form?.nomeAvulso.trim() || '';

  const valorCobranca = form && form.cobranca !== 'nenhuma' ? lerValor(form.valor) : null;
  const cobrancaIncompleta = !!form && form.cobranca !== 'nenhuma' && valorCobranca === null;

  const atualizar = () => {
    qc.invalidateQueries({ queryKey: ['clinica-agenda'] });
    qc.invalidateQueries({ queryKey: ['clinica-horarios-livres'] });
  };

  const salvar = async () => {
    if (!form || !horario || !form.terapeutaId || !nomeCliente || cobrancaIncompleta || faltaSetor) return;
    if (form.vaga && !form.cliente) return;
    setSalvando(true);
    try {
      const dados = {
        terapeuta_id: form.terapeutaId,
        paciente_id: form.cliente?.id ?? null,
        titulo: nomeCliente,
        data_inicio: horario.inicio,
        data_fim: horario.fim,
        tipo_atendimento: form.tipo,
        observacoes: form.observacoes.trim() || null,
        ...campoLocalSeMudou(localDoForm, form.localAnterior),
      };
      let agendamentoId = form.id;
      if (form.id) {
        const { error: e } = await supabase.from('agendamentos').update(dados).eq('id', form.id);
        if (e) throw e;
      } else if (form.vaga && form.cliente) {
        const { data: criado, error: e } = await rpc('clinica_agendar_para', {
          p_profissional: form.terapeutaId,
          p_cliente: form.cliente.id,
          p_inicio: form.vaga.inicio,
          ...(localDoForm ? { p_local: localDoForm } : {}),
          p_tipo: form.tipo,
          p_observacoes: form.observacoes.trim() || null,
        });
        if (e) throw new Error(e.message);
        agendamentoId = typeof criado === 'string' ? criado : null;
      } else {
        const { data: criado, error: e } = await supabase.from('agendamentos').insert({ ...dados, status: 'confirmado' }).select('id').single();
        if (e) throw e;
        agendamentoId = criado?.id ?? null;
      }
      if (form.cobranca !== 'nenhuma' && valorCobranca !== null && agendamentoId) {
        const tipoRotulo = TIPOS_ATENDIMENTO.find((t) => t.id === form.tipo)?.rotulo ?? 'Atendimento';
        const { error: ev } = await supabase.from('vendas').insert({
          terapeuta_id: form.terapeutaId,
          paciente_id: form.cliente?.id ?? null,
          cliente_nome: nomeCliente,
          agendamento_id: agendamentoId,
          servico: tipoRotulo,
          quantidade: 1,
          valor_unitario: valorCobranca,
          valor_total: valorCobranca,
          forma_pagamento: form.forma,
          status: form.cobranca === 'pago' ? 'confirmado' : 'pendente',
        });
        if (ev) {
          toast({ title: 'Marcado, mas a cobrança não foi registrada', description: mensagemDeErro(ev), variant: 'destructive' });
        }
        qc.invalidateQueries({ queryKey: ['caixa-do-dia'] });
      }
      toast({ title: form.id ? 'Remarcado ✅' : 'Marcado ✅', description: `${nomeCliente} — ${format(new Date(horario.inicio), "dd/MM 'às' HH:mm")}` });
      setForm(null);
      atualizar();
    } catch (err) {
      toast({ title: 'Não foi possível salvar', description: mensagemDeErro(err), variant: 'destructive' });
      if (erroDeHorarioOcupado(err)) {
        setForm(null);
        atualizar();
      }
    } finally {
      setSalvando(false);
    }
  };

  const mudarStatus = async (a: ItemAgendaClinica, status: 'cancelado' | 'confirmado') => {
    const { error: e } = await supabase.from('agendamentos').update({ status }).eq('id', a.id);
    if (e) {
      toast({ title: 'Não foi possível atualizar', description: mensagemDeErro(e), variant: 'destructive' });
      return;
    }
    toast({ title: status === 'cancelado' ? 'Marcação cancelada' : 'Marcação reativada' });
    atualizar();
  };

  if (carregandoPapel || carregandoEquipe) {
    return <AppLayout><div className="flex items-center justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div></AppLayout>;
  }

  if (!podeAgendar) {
    return (
      <AppLayout>
      <div className="max-w-md mx-auto px-4 py-16 text-center space-y-3">
        <CalendarDays className="h-10 w-10 text-primary/40 mx-auto" />
        <p className="font-bold">Agenda da clínica</p>
        <p className="text-sm text-muted-foreground">
          Esta tela é do administrador e da recepção da clínica, para marcar pelos profissionais. Crie ou entre numa clínica em Minha Clínica.
        </p>
        <Button asChild variant="outline"><Link to="/clinica">Ir para Minha Clínica</Link></Button>
      </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
    <div className="px-4 py-4 space-y-4 max-w-full">
      <div className="flex items-center gap-2 flex-wrap">
        <Button asChild variant="ghost" size="icon" className="hidden h-8 w-8 md:inline-flex"><Link to="/agenda" aria-label="Voltar para a agenda"><ArrowLeft className="h-4 w-4" /></Link></Button>
        <h1 className="text-lg font-black">Agenda da clínica</h1>
        <Button asChild size="sm" variant="outline" className="ml-auto gap-1.5">
          <Link to="/assistente-clinica"><Sparkles className="h-4 w-4" /> Assistente</Link>
        </Button>
        <Button size="sm" className="gap-1.5" onClick={() => novo()} disabled={profissionais.length === 0}>
          <Plus className="h-4 w-4" /> Marcar
        </Button>
      </div>

      <div className="flex gap-1 rounded-xl bg-muted/50 p-0.5 text-xs w-fit" role="tablist" aria-label="Seção">
        {([['agenda', 'Agenda'], ['livres', 'Horários livres'], ['caixa', 'Caixa do dia'], ...(papel === 'dono' ? [['sem_venda', 'Atendidos sem venda']] : [])] as Array<[typeof aba, string]>).map(([id, rotulo]) => (
          <button key={id} role="tab" aria-selected={aba === id} onClick={() => setAba(id)}
            className={cn('px-3 py-1.5 rounded-lg font-medium', aba === id ? 'bg-background shadow-sm ring-1 ring-border/40' : 'text-muted-foreground')}>
            {rotulo}
          </button>
        ))}
      </div>

      {aba === 'livres' && <HorariosLivres profissionais={profissionais} locais={todosLocais} onEscolher={marcarHorarioLivre} />}
      {aba === 'caixa' && <CaixaDoDia />}
      {aba === 'sem_venda' && <AtendidosSemVenda onReceber={setReceber} />}

      {aba === 'agenda' && (<>
      <div className="flex items-center gap-2 flex-wrap">
        <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setDia((d) => addDays(d, -1))} aria-label="Dia anterior"><ChevronLeft className="h-4 w-4" /></Button>
        <Button variant="outline" size="sm" className="h-8" onClick={() => setDia(startOfDay(new Date()))}>Hoje</Button>
        <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setDia((d) => addDays(d, 1))} aria-label="Próximo dia"><ChevronRight className="h-4 w-4" /></Button>
        <Input
          type="date"
          className="h-8 w-auto"
          value={format(dia, 'yyyy-MM-dd')}
          onChange={(e) => { if (e.target.value) setDia(startOfDay(new Date(`${e.target.value}T00:00`))); }}
          aria-label="Escolher dia"
        />
        <span className="text-sm font-semibold capitalize">{format(dia, "EEEE, d 'de' MMMM", { locale: ptBR })}</span>
      </div>

      {profissionais.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum profissional atendendo na clínica ainda. Convide os profissionais em Minha Clínica.</p>
      ) : (
        <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Profissional">
          <button
            role="tab"
            aria-selected={filtro === null}
            onClick={() => setFiltro(null)}
            className={cn('shrink-0 rounded-full border px-3 py-1 text-xs font-semibold', filtro === null ? 'bg-primary text-primary-foreground border-primary' : 'bg-card')}
          >
            Todos
          </button>
          {profissionais.map((p) => (
            <button
              key={p.user_id}
              role="tab"
              aria-selected={filtro === p.user_id}
              onClick={() => setFiltro(p.user_id)}
              className={cn('shrink-0 rounded-full border px-3 py-1 text-xs font-semibold', filtro === p.user_id ? 'bg-primary text-primary-foreground border-primary' : 'bg-card')}
            >
              {p.nome}
            </button>
          ))}
        </div>
      )}

      {setoresAtivos.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Setor">
          <button
            role="tab"
            aria-selected={setorFiltrado === ''}
            onClick={() => setFiltroSetor('')}
            className={cn('shrink-0 rounded-full border px-3 py-1 text-xs font-semibold', setorFiltrado === '' ? 'bg-primary text-primary-foreground border-primary' : 'bg-card')}
          >
            Todos os setores
          </button>
          {setoresAtivos.map((l) => (
            <button
              key={l.id}
              role="tab"
              aria-selected={setorFiltrado === l.id}
              onClick={() => setFiltroSetor(l.id)}
              className={cn('shrink-0 rounded-full border px-3 py-1 text-xs font-semibold', setorFiltrado === l.id ? 'bg-primary text-primary-foreground border-primary' : 'bg-card')}
            >
              {l.nome}
            </button>
          ))}
        </div>
      )}

      {error && <p className="text-sm text-destructive">{mensagemDeErro(error)}</p>}
      {isLoading ? (
        <div className="flex items-center justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {colunas.map((p) => {
            const lista = doProfissional(p.user_id);
            return (
              <section key={p.user_id} aria-label={`Agenda de ${p.nome}`} className={cn('rounded-2xl border bg-card p-3 space-y-2', colunas.length > 1 ? 'min-w-[240px] w-[240px] shrink-0' : 'flex-1')}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate">{p.nome}</p>
                    {p.perfil && <p className="text-[10px] text-muted-foreground">{rotuloPerfil(p.perfil)}</p>}
                  </div>
                  <Button size="icon" variant="outline" className="h-7 w-7 shrink-0" onClick={() => novo(p.user_id)} aria-label={`Marcar para ${p.nome}`}>
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </div>
                {lista.length === 0 ? (
                  <p className="text-xs text-muted-foreground italic">{setorFiltrado ? 'Nada marcado neste setor.' : 'Livre o dia todo.'}</p>
                ) : lista.map((a) => {
                  const cancelado = a.status === 'cancelado' || a.status === 'faltou';
                  const setorDaMarcacao = nomeDoLocal(todosLocais, a.local_id);
                  return (
                    <div key={a.id} className={cn('rounded-xl border p-2 text-xs space-y-1', cancelado && 'opacity-60')}>
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold">{format(new Date(a.data_inicio), 'HH:mm')}–{format(new Date(a.data_fim), 'HH:mm')}</span>
                        <Badge variant="secondary" className="text-[9px] h-4">{ROTULO_STATUS[a.status] ?? a.status}</Badge>
                      </div>
                      <p className={cn('font-semibold truncate', cancelado && 'line-through')}>{nomeDoCliente(a)}</p>
                      {setorDaMarcacao && <p className="text-[10px] font-medium text-muted-foreground">Setor {setorDaMarcacao}</p>}
                      {(() => {
                        const conf = situacaoDaConfirmacao(a);
                        if (!conf || cancelado) return null;
                        return (
                          <p className={cn('text-[10px]', conf.tom === 'ok' ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300')}>
                            {conf.rotulo}
                          </p>
                        );
                      })()}
                      {a.cliente_telefone && (
                        <a href={`tel:${a.cliente_telefone}`} className="flex items-center gap-1 text-muted-foreground"><Phone className="h-3 w-3" />{a.cliente_telefone}</a>
                      )}
                      {!cancelado && a.status !== 'bloqueado' && (
                        <p className="text-[10px]">
                          {a.venda_total != null ? (
                            <span className={a.venda_pendente ? 'text-amber-700 dark:text-amber-300 font-semibold' : 'text-emerald-700 dark:text-emerald-300 font-semibold'}>
                              {a.venda_pendente ? 'A receber' : 'Pago'} {reais(Number(a.venda_total))}
                            </span>
                          ) : a.tem_pacote ? (
                            <span className="text-muted-foreground">Pacote ativo</span>
                          ) : (
                            <span className="text-muted-foreground">Sem venda</span>
                          )}
                        </p>
                      )}
                      {a.status !== 'bloqueado' && (
                        <div className="flex gap-1 pt-1 flex-wrap">
                          {!cancelado && a.venda_total == null && (
                            <Button size="sm" className="h-6 px-2 text-[10px]" onClick={() => setReceber({
                              terapeutaId: a.terapeuta_id,
                              profissionalNome: p.nome,
                              pacienteId: a.paciente_id,
                              clienteNome: nomeDoCliente(a),
                              agendamentoId: a.id,
                              servicoSugerido: TIPOS_ATENDIMENTO.find((t) => t.id === a.tipo_atendimento)?.rotulo ?? 'Atendimento',
                            })}>Receber</Button>
                          )}
                          {!cancelado && a.paciente_id && !a.tem_pacote && (
                            <Button size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={() => setPacote({
                              terapeutaId: a.terapeuta_id,
                              profissionalNome: p.nome,
                              pacienteId: a.paciente_id!,
                              clienteNome: nomeDoCliente(a),
                            })}>Pacote</Button>
                          )}
                          <Button size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={() => remarcar(a)}>Remarcar</Button>
                          {cancelado ? (
                            <Button size="sm" variant="ghost" className="h-6 px-2 text-[10px]" onClick={() => mudarStatus(a, 'confirmado')}>Reativar</Button>
                          ) : (
                            <Button size="sm" variant="ghost" className="h-6 px-2 text-[10px] text-destructive" onClick={() => mudarStatus(a, 'cancelado')}>Cancelar</Button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>
            );
          })}
        </div>
      )}

      </>)}

      <VenderPacoteDialog
        alvo={pacote}
        onClose={() => setPacote(null)}
        onSalvo={() => {
          qc.invalidateQueries({ queryKey: ['clinica-agenda'] });
          qc.invalidateQueries({ queryKey: ['caixa-do-dia'] });
        }}
      />
      <VendaRapidaDialog
        alvo={receber}
        onClose={() => setReceber(null)}
        onSalvo={() => {
          qc.invalidateQueries({ queryKey: ['clinica-agenda'] });
          qc.invalidateQueries({ queryKey: ['caixa-do-dia'] });
          qc.invalidateQueries({ queryKey: ['clinica-atendidos-sem-venda'] });
        }}
      />

      <Dialog open={!!form} onOpenChange={(o) => { if (!o) setForm(null); }}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{form?.id ? 'Remarcar' : 'Marcar atendimento'}</DialogTitle>
            <DialogDescription>A marcação vai para a agenda do profissional escolhido.</DialogDescription>
          </DialogHeader>
          {form && (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>Profissional</Label>
                <Select value={form.terapeutaId} disabled={!!form.vaga} onValueChange={(v) => setForm({ ...form, terapeutaId: v, localId: '' })}>
                  <SelectTrigger aria-label="Profissional"><SelectValue placeholder="Escolha" /></SelectTrigger>
                  <SelectContent>
                    {profissionais.map((p) => <SelectItem key={p.user_id} value={p.user_id}>{p.nome}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              <SeletorDeLocal
                disponiveis={locaisDoForm}
                todos={todosLocais}
                valor={localDoForm}
                aoMudar={(id) => setForm({ ...form, localId: id })}
                exigido
              />
              {faltaSetor && <p className="-mt-1 text-[10px] text-muted-foreground">Esse profissional atende em mais de um setor: escolha o setor para marcar.</p>}

              <div className="space-y-1">
                <Label>Cliente</Label>
                {form.cliente ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
                    <span className="truncate">{nomeCliente}</span>
                    <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => setForm({ ...form, cliente: null })} aria-label="Trocar cliente"><X className="h-3.5 w-3.5" /></Button>
                  </div>
                ) : (
                  <>
                    <div className="relative">
                      <Search className="h-4 w-4 absolute left-2.5 top-2.5 text-muted-foreground" />
                      <Input className="pl-8" placeholder="Buscar por nome ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar cliente" />
                    </div>
                    {busca.trim().length >= 2 && (
                      <div className="rounded-lg border max-h-40 overflow-y-auto">
                        {buscandoClientes ? (
                          <p className="text-xs text-muted-foreground p-2">Buscando...</p>
                        ) : clientes.length === 0 ? (
                          <p className="text-xs text-muted-foreground p-2">Nenhum cliente da clínica com esse nome.</p>
                        ) : clientes.map((c) => (
                          <button key={c.id} className="w-full text-left px-3 py-1.5 text-sm hover:bg-muted" onClick={() => setForm({ ...form, cliente: c, nomeAvulso: '' })}>
                            {[c.nome, c.sobrenome].filter(Boolean).join(' ')}
                            {c.telefone && <span className="text-xs text-muted-foreground"> · {c.telefone}</span>}
                          </button>
                        ))}
                      </div>
                    )}
                    {!form.vaga && (
                      <Input placeholder="Ou só o nome (cliente sem cadastro)" value={form.nomeAvulso} onChange={(e) => setForm({ ...form, nomeAvulso: e.target.value })} aria-label="Nome do cliente sem cadastro" />
                    )}
                    {form.vaga && <p className="text-[10px] text-muted-foreground">Para marcar por um horário livre, o cliente precisa estar cadastrado na clínica.</p>}
                  </>
                )}
              </div>

              {form.vaga && (
                <div className="rounded-lg border px-3 py-2 text-sm" aria-label="Horário escolhido">
                  <p className="font-semibold capitalize">{format(new Date(form.vaga.inicio), "EEEE, d 'de' MMMM", { locale: ptBR })}</p>
                  <p>{format(new Date(form.vaga.inicio), 'HH:mm')}–{format(new Date(form.vaga.fim), 'HH:mm')} · {form.vaga.profissionalNome}</p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                {!form.vaga && (<>
                <div className="space-y-1">
                  <Label>Dia</Label>
                  <Input type="date" value={form.data} onChange={(e) => setForm({ ...form, data: e.target.value })} aria-label="Dia" />
                </div>
                <div className="space-y-1">
                  <Label>Hora</Label>
                  <Input type="time" step={300} value={form.hora} onChange={(e) => setForm({ ...form, hora: e.target.value })} aria-label="Hora" />
                </div>
                <div className="space-y-1">
                  <Label>Duração</Label>
                  <Select value={String(form.duracao)} onValueChange={(v) => setForm({ ...form, duracao: Number(v) })}>
                    <SelectTrigger aria-label="Duração"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {[...new Set([...DURACOES, form.duracao])].sort((a, b) => a - b).map((d) => <SelectItem key={d} value={String(d)}>{d} min</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                </>)}
                <div className="space-y-1">
                  <Label>Tipo</Label>
                  <Select value={form.tipo} onValueChange={(v) => setForm({ ...form, tipo: v })}>
                    <SelectTrigger aria-label="Tipo"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {TIPOS_ATENDIMENTO.map((t) => <SelectItem key={t.id} value={t.id}>{t.rotulo}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1">
                <Label>Observação (opcional)</Label>
                <Textarea rows={2} value={form.observacoes} onChange={(e) => setForm({ ...form, observacoes: e.target.value })} placeholder="Ex.: convênio, primeira vez, trazer exames" />
                <p className="text-[10px] text-muted-foreground">Só informação de agenda. Nada clínico aqui.</p>
              </div>

              {!form.id && (
                <div className="space-y-2 rounded-xl border p-2.5">
                  <Label>Cobrança</Label>
                  <div className="grid grid-cols-3 gap-1" role="radiogroup" aria-label="Cobrança">
                    {([['nenhuma', 'Depois'], ['na_chegada', 'Na chegada'], ['pago', 'Já pago']] as const).map(([id, rotulo]) => (
                      <Button key={id} type="button" size="sm" role="radio" aria-checked={form.cobranca === id}
                        variant={form.cobranca === id ? 'default' : 'outline'} className="h-7 text-[11px]"
                        onClick={() => setForm({ ...form, cobranca: id })}>{rotulo}</Button>
                    ))}
                  </div>
                  {form.cobranca !== 'nenhuma' && (
                    <div className="grid grid-cols-2 gap-2">
                      <Input inputMode="decimal" placeholder="Valor (R$)" value={form.valor} onChange={(e) => setForm({ ...form, valor: e.target.value })} aria-label="Valor da cobrança" />
                      <Select value={form.forma} onValueChange={(v) => setForm({ ...form, forma: v as FormaPagamento })}>
                        <SelectTrigger aria-label="Forma de pagamento"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {FORMAS_PAGAMENTO.map((f) => <SelectItem key={f.id} value={f.id}>{f.rotulo}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>
              )}

              {choques.length > 0 && (
                <p className="flex items-start gap-1.5 text-xs rounded-lg bg-amber-500/10 text-amber-800 dark:text-amber-200 px-2 py-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  Esse horário já tem {choques.map((c) => `${nomeDoCliente(c)} (${format(new Date(c.data_inicio), 'HH:mm')})`).join(', ')} com este profissional.
                </p>
              )}
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setForm(null)}>Fechar</Button>
            <Button onClick={salvar} disabled={salvando || !form?.terapeutaId || !nomeCliente || !horario || cobrancaIncompleta || faltaSetor}>
              {salvando && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
              {form?.id ? 'Salvar remarcação' : choques.length ? 'Marcar mesmo assim' : 'Marcar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
    </AppLayout>
  );
}
