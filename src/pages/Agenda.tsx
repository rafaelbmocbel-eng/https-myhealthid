import React, { useState, useEffect, useRef, useCallback, useMemo, lazy, Suspense } from 'react';
import {
  format, startOfWeek, endOfWeek, startOfMonth, endOfMonth,
  addDays, addWeeks, addMonths, subWeeks, subMonths, subDays,
  isSameDay, isToday, parseISO, getHours, getMinutes, setHours, setMinutes,
  differenceInMinutes, eachDayOfInterval, isSameMonth,
} from '@/lib/dateSafe';
import { ptBR } from 'date-fns/locale';
import {
  ChevronLeft, ChevronRight, Plus, Users, X, Loader2, Trash2, Save,
  Lock, Clock, CheckCircle2, AlertCircle, Calendar, CalendarDays, MessageCircle,
  Smartphone, CreditCard, Info, DollarSign, Repeat, Mic, ClipboardCheck, MoreHorizontal, ChevronDown,
  CalendarSearch, DoorOpen,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import NumberField from '@/components/ui/number-field';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Textarea } from '@/components/ui/textarea';
import AppLayout from '@/components/AppLayout';
import { useAuth } from '@/contexts/AuthContext';
import { useAgenda, Agendamento, Paciente } from '@/hooks/useAgenda';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { cn, normalizarBusca } from '@/lib/utils';
import { useAgendamentoNotifications } from '@/hooks/useAgendamentoNotifications';
import { supabase } from '@/integrations/supabase/client';
import { clearDraft } from '@/lib/draftStorage';
import { useToast } from '@/hooks/use-toast';
import { getPatientColor } from '@/utils/agendaUtils';
import { gerarNotaConduta } from '@/utils/prontuarioAutoNotes';
import { gerarEvolucaoSessaoConcluida } from '@/utils/evolucaoAutoNotes';
import { PacienteSelect } from '@/components/paciente/PacienteSelect';
import LembreteEncerramento from '@/components/agenda/LembreteEncerramento';
import { shareConfirmacaoSessao } from '@/utils/whatsapp';
import { MyIDFreshnessDot } from '@/components/agenda/MyIDFreshnessDot';
import { useMyIDFreshnessMap, getFreshnessInfo } from '@/hooks/useMyIDFreshness';
import EncontrarVagas from '@/components/agenda/EncontrarVagas';
import { useEquipe, MembroEquipe } from '@/hooks/useEquipe';
import { useLocaisParaAgenda } from '@/hooks/useLocaisDaClinica';
import { SeletorDeLocal } from '@/components/agenda/SeletorDeLocal';
import { AtalhoAgendaClinica } from '@/components/agenda/AtalhoAgendaClinica';
import { AtalhoAssistente } from '@/components/agenda/AtalhoAssistente';
import { BarraDePendentes } from '@/components/agenda/BarraDePendentes';
import { AgendaEsqueleto } from '@/components/agenda/AgendaEsqueleto';
import { PuxarParaAtualizar } from '@/components/PuxarParaAtualizar';
import { useHaptics } from '@/hooks/useHaptics';
import { useToqueGrosso } from '@/hooks/useToqueGrosso';
import { useCelularEstreito, useMediaQuery } from '@/hooks/useMediaQuery';
import { useClinicaContext } from '@/hooks/useClinicaContext';
import { useListaEspera, useSalaEspera } from '@/hooks/useListaEspera';
import { FolhaAtalhosAgenda, type AtalhoDaFolha } from '@/components/agenda/FolhaAtalhosAgenda';
import { AvisoToqueLongo, type AvisoToqueLongoHandle } from '@/components/agenda/AvisoToqueLongo';
import { useDeslizarDias } from '@/hooks/useDeslizarDias';
import { TOQUE_LONGO_MS } from '@/lib/gestosAgenda';
import CobrancaAoConcluir from '@/components/cobranca/CobrancaAoConcluir';
import { campoLocal, localInicial, precisaEscolherLocal } from '@/lib/clinica/locais';

// Painéis auxiliares — lazy para manter o chunk principal da Agenda menor
const FechaExpedienteDrawer = lazy(() => import('@/components/agenda/FechaExpedienteDrawer'));
const AgendaPatientStats = lazy(() => import('@/components/agenda/AgendaPatientStats'));
const ListaEspera = lazy(() => import('@/components/agenda/ListaEspera'));
const SalaEsperaVirtual = lazy(() => import('@/components/agenda/SalaEsperaVirtual'));
const BloqueioEmLote = lazy(() => import('@/components/agenda/BloqueioEmLote'));

type ViewMode = 'dia' | 'semana' | 'mes' | 'controle';

const ControleAtendimento = lazy(() => import('@/components/paciente/ControleAtendimento'));
const VoiceAssessmentLazy = lazy(() => import('@/components/voice/VoiceAssessment'));

// Slot duration in minutes
const SLOT_MINUTES = 60;
const SLOT_HEIGHT = 80; // px per 60min slot

// Cores dos status com variante dark: — antes usavam fundo claro fixo (bg-*-50)
// que "estourava" no tema escuro. As classes dark: não mudam o tema claro.
const STATUS_CONFIG: Record<string, { bg: string; border: string; text: string; icon: React.ReactNode; label: string }> = {
  confirmado: { bg: 'bg-emerald-50 dark:bg-emerald-950/40', border: 'border-emerald-400 dark:border-emerald-700', text: 'text-emerald-800 dark:text-emerald-200', icon: <CheckCircle2 className="h-3 w-3" />, label: 'Confirmado' },
  pendente: { bg: 'bg-amber-50 dark:bg-amber-950/40', border: 'border-amber-400 dark:border-amber-700', text: 'text-amber-800 dark:text-amber-200', icon: <AlertCircle className="h-3 w-3" />, label: 'Pendente' },
  bloqueado: { bg: 'bg-slate-100 dark:bg-slate-800/50', border: 'border-slate-400 dark:border-slate-600', text: 'text-slate-600 dark:text-slate-300', icon: <Lock className="h-3 w-3" />, label: 'Bloqueado' },
  concluido: { bg: 'bg-blue-50 dark:bg-blue-950/40', border: 'border-blue-400 dark:border-blue-700', text: 'text-blue-800 dark:text-blue-200', icon: <CheckCircle2 className="h-3 w-3" />, label: 'Concluído' },
  cancelado: { bg: 'bg-red-50 dark:bg-red-950/40', border: 'border-red-300 dark:border-red-800', text: 'text-red-700 dark:text-red-300', icon: <X className="h-3 w-3" />, label: 'Cancelado' },
  faltou: { bg: 'bg-orange-50 dark:bg-orange-950/40', border: 'border-orange-400 dark:border-orange-700', text: 'text-orange-800 dark:text-orange-200', icon: <Clock className="h-3 w-3" />, label: 'Faltou' },
};

const TIPO_LABELS: Record<string, string> = {
  primeira_consulta: 'Primeira Consulta',
  retorno: 'Retorno',
  reavaliacao: 'Reavaliação',
  bloqueio: 'Bloqueio',
  outro: 'Outro',
};

// Generate 60-minute slots from start to end hour
function generateSlots(startHour: number, endHour: number) {
  const slots: { hour: number; minute: number; label: string }[] = [];
  let h = startHour, m = 0;
  while (h < endHour || (h === endHour && m === 0)) {
    slots.push({ hour: h, minute: m, label: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` });
    m += SLOT_MINUTES;
    if (m >= 60) { h += Math.floor(m / 60); m = m % 60; }
    if (h > endHour) break;
  }
  return slots;
}

interface ModalState { open: boolean; agendamento?: Agendamento; dataInicio?: Date; }
interface FormData {
  paciente_id: string; titulo: string;
  data_inicio: string; data_fim: string;
  status: string; tipo_atendimento: string; observacoes: string;
  recorrencia: 'none' | 'semanal' | 'quinzenal' | 'mensal' | 'dias_semana';
  recorrencia_semanas: number;
  recorrencia_dias: number[]; // 0=dom, 1=seg, ..., 6=sáb
  membro_equipe_id: string;
  local_id: string;
}

// Mini calendar component
function MiniCalendar({
  current, selected, onChange, agendamentos, toque = false,
}: {
  current: Date; selected: Date; onChange: (d: Date) => void; agendamentos: Agendamento[];
  /** No celular: dias de 40 px e setas de 44 px, para o dedo. Sem o cartão em volta (o balão já tem borda). */
  toque?: boolean;
}) {
  const [nav, setNav] = useState(new Date(current));
  const start = startOfMonth(nav);
  const end = endOfMonth(nav);
  const gridStart = startOfWeek(start, { weekStartsOn: 1 });
  const gridEnd = endOfWeek(end, { weekStartsOn: 1 });
  const days = eachDayOfInterval({ start: gridStart, end: gridEnd });

  const hasAg = (d: Date) => agendamentos.some(ag => isSameDay(parseISO(ag.data_inicio), d));

  return (
    <div className={cn('w-full select-none', toque ? 'p-1' : 'clinical-card p-4')}>
      <div className="flex items-center justify-between mb-3">
        <button aria-label="Mês anterior" title="Mês anterior" onClick={() => setNav(d => subMonths(d, 1))}
          className={cn('rounded hover:bg-accent', toque ? 'grid h-11 w-11 place-items-center' : 'p-1')}>
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className={cn('font-semibold capitalize', toque ? 'text-base' : 'text-xs')}>
          {format(nav, 'MMMM yyyy', { locale: ptBR })}
        </span>
        <button aria-label="Próximo mês" title="Próximo mês" onClick={() => setNav(d => addMonths(d, 1))}
          className={cn('rounded hover:bg-accent', toque ? 'grid h-11 w-11 place-items-center' : 'p-1')}>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 mb-1">
        {['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((d, i) => (
          <div key={i} className={cn('font-medium text-muted-foreground text-center py-1', toque ? 'text-xs' : 'text-[10px]')}>{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5">
        {days.map((day, i) => {
          const inMonth = isSameMonth(day, nav);
          const active = isSameDay(day, selected);
          const today = isToday(day);
          const dot = hasAg(day);
          return (
            <button
              key={i}
              onClick={() => onChange(day)}
              className={cn(
                'relative mx-auto flex flex-col items-center justify-center rounded-full font-medium transition-all',
                toque ? 'h-10 w-10 text-sm' : 'h-7 w-7 text-[11px]',
                !inMonth && 'opacity-30',
                active && 'bg-primary text-primary-foreground',
                !active && today && 'ring-1 ring-primary text-primary',
                !active && !today && 'hover:bg-accent text-foreground',
              )}
            >
              {format(day, 'd')}
              {dot && !active && (
                <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2 h-1 w-1 rounded-full bg-primary" />
              )}
            </button>
          );
        })}
      </div>
      <div className="mt-3 pt-3 border-t">
        <button
          onClick={() => { onChange(new Date()); setNav(new Date()); }}
          className={cn('text-primary hover:underline w-full text-center', toque ? 'min-h-11 text-sm font-medium' : 'text-[11px]')}
        >
          Ir para hoje
        </button>
      </div>
    </div>
  );
}

// Lembra o último dia visualizado dentro da mesma aba/sessão (sessionStorage),
// mas reabre em "hoje" sempre que a aba é uma sessão nova.
const AGENDA_DATE_SESSION_KEY = 'agenda:lastDate';

function getInitialAgendaDate(): Date {
  try {
    const saved = window.sessionStorage.getItem(AGENDA_DATE_SESSION_KEY);
    if (saved) {
      const parsed = new Date(saved);
      if (!isNaN(parsed.getTime())) return parsed;
    }
  } catch {
    // sessionStorage indisponível (ex: modo privado) — segue com a data atual
  }
  return new Date();
}

export default function Agenda() {
  const { user, loading: authLoading } = useAuth();
  const { agendamentos, pacientes, config, loading, erro, createAgendamento, createBatchAgendamentos, updateAgendamento, updateFutureAgendamentos, deleteAgendamento, deleteFutureAgendamentos, createPaciente, refresh } = useAgenda();
  const { pendingCount, clearCount, refetch: refetchNotifications } = useAgendamentoNotifications();
  const { data: myidFreshnessMap } = useMyIDFreshnessMap(
    Array.from(new Set((agendamentos || []).map((a: any) => a.paciente_id).filter(Boolean) as string[])),
  );
  const { toast } = useToast();

  const [viewMode, setViewMode] = useState<ViewMode>(window.innerWidth < 768 ? 'dia' : 'semana');
  const [currentDate, setCurrentDate] = useState(getInitialAgendaDate);
  const [showBloqueioLote, setShowBloqueioLote] = useState(false);
  const [showFechaExpediente, setShowFechaExpediente] = useState(false);
  const [modal, setModal] = useState<ModalState>({ open: false });
  const [showNewPaciente, setShowNewPaciente] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [submittingPac, setSubmittingPac] = useState(false);
  const [newPacNome, setNewPacNome] = useState('');
  const [newPacEmail, setNewPacEmail] = useState('');
  const [newPacTel, setNewPacTel] = useState('');
  const [nowMinutes, setNowMinutes] = useState(() => getHours(new Date()) * 60 + getMinutes(new Date()));
  const [paymentModal, setPaymentModal] = useState<{ open: boolean; patientId: string; agendamentoId?: string; valor: string; data: string; sessaoId?: string }>({
    open: false, patientId: '', valor: '0', data: format(new Date(), 'yyyy-MM-dd')
  });
  const [savingPayment, setSavingPayment] = useState(false);
  const [cobranca, setCobranca] = useState<{ agendamentoId: string; pacienteId: string; telefone: string | null } | null>(null);
  // Trava de duplo-clique nos botões dos agendamentos pendentes (recusar/confirmar).
  const [pendenteBusy, setPendenteBusy] = useState<string | null>(null);
  const { vibrate } = useHaptics();
  const runPendente = async (id: string, fn: (id: string) => any) => {
    if (pendenteBusy) return;
    vibrate('tick');
    setPendenteBusy(id);
    try { await fn(id); } finally { setPendenteBusy(null); }
  };
  const [voiceSessionModal, setVoiceSessionModal] = useState<{ open: boolean; agendamento?: Agendamento }>({ open: false });
  const gridRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const toqueGrosso = useToqueGrosso();
  const [calAberto, setCalAberto] = useState(false);
  const navigate = useNavigate();
  const { papel: papelNaClinica } = useClinicaContext();
  const { data: listaDeEspera } = useListaEspera();
  const { aguardando: naSalaDeEspera } = useSalaEspera();
  // No celular os atalhos ficam numa folha de baixo e, quando o aparelho é largo o bastante, a data sobe para a linha das setas.
  const celular = useCelularEstreito();
  const larguraDaDataNaLinha = useMediaQuery('(min-width: 375px)');
  const [folhaDeAtalhosAberta, setFolhaDeAtalhosAberta] = useState(false);
  const [vagasAberto, setVagasAberto] = useState(false);
  const [listaDeEsperaAberta, setListaDeEsperaAberta] = useState(false);
  const [salaDeEsperaAberta, setSalaDeEsperaAberta] = useState(false);
  const avisoToqueLongoRef = useRef<AvisoToqueLongoHandle>(null);
  const [headerHeight, setHeaderHeight] = useState(52);
  const [searchParams, setSearchParams] = useSearchParams();
  const prefillHandledRef = useRef(false);
  const [expandedSlots, setExpandedSlots] = useState<Set<string>>(new Set());
  // Turma: ao arrastar o dedo sobre as bolinhas, mostra quem é cada aluno.
  const [bolhaAluno, setBolhaAluno] = useState<{ nome: string; status: string; x: number; y: number } | null>(null);
  const deslizouNaTurmaRef = useRef(false);
  const inicioToqueTurmaRef = useRef<string | null>(null);
  const mostrarAlunoEm = (x: number, y: number) => {
    const alvo = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest('[data-aluno-nome]') as HTMLElement | null;
    if (!alvo) return;
    const r = alvo.getBoundingClientRect();
    const id = alvo.dataset.alunoId || '';
    if (inicioToqueTurmaRef.current && id !== inicioToqueTurmaRef.current) deslizouNaTurmaRef.current = true;
    setBolhaAluno({ nome: alvo.dataset.alunoNome || '', status: alvo.dataset.alunoStatus || '', x: r.left + r.width / 2, y: r.top });
  };
  const [batchStatusRunning, setBatchStatusRunning] = useState(false);
  const [turmaPacSearch, setTurmaPacSearch] = useState('');
  const [turmaModal, setTurmaModal] = useState<{
    open: boolean;
    selectedPacientes: string[];
    titulo: string;
    data_inicio: string;
    data_fim: string;
    tipo_atendimento: string;
  }>({ open: false, selectedPacientes: [], titulo: '', data_inicio: '', data_fim: '', tipo_atendimento: 'retorno' });

  // Drag-and-drop state
  const [dragging, setDragging] = useState<{
    ag: Agendamento;
    startY: number;
    startX: number;
    origStartMin: number;
    durationMin: number;
    dayIndex: number;
    offsetY: number;
  } | null>(null);
  const [dragDelta, setDragDelta] = useState({ dy: 0, dx: 0 });
  // Long-press: no celular, exige SEGURAR ~0,5s parado pra "pegar" o card (evita
  // mover clientes sem querer ao rolar/deslizar a agenda).
  const longPressRef = useRef<number | null>(null);
  const [aguardandoLongPress, setAguardandoLongPress] = useState<string | null>(null);

  // Drag confirmation state
  const [pendingDrag, setPendingDrag] = useState<{
    ag: Agendamento;
    newStart: string;
    newEnd: string;
    label: string;
  } | null>(null);

  // Agendamento sem paciente (o paciente foi apagado ou nunca foi escolhido): ao
  // confirmar presença/falta pergunta quem é, em vez de só dar erro.
  const [vincular, setVincular] = useState<{ ag: Agendamento; status: 'atendido' | 'faltou'; pacienteId: string; serie: boolean; salvando: boolean } | null>(null);

  // Recurrence edit modal state
  const [recurrenceEditModal, setRecurrenceEditModal] = useState<{
    open: boolean;
    action: 'save' | 'delete' | 'drag' | 'status';
    agendamento: Agendamento;
    payload?: {
      paciente_id?: string;
      titulo?: string;
      data_inicio?: string;
      data_fim?: string;
      status?: Agendamento['status'];
      tipo_atendimento?: string;
      observacoes?: string;
      membro_equipe_id?: string | null;
      local_id?: string | null;
    };
    /** Callback executed for single-scope status changes (confirmar/recusar) */
    singleCallback?: () => Promise<void>;
  } | null>(null);


  // Current time indicator update
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setNowMinutes(getHours(now) * 60 + getMinutes(now));
    };
    tick();
    const id = setInterval(tick, 60000);
    return () => clearInterval(id);
  }, []);

  // Find next upcoming confirmed appointment
  const proximaSessao = useMemo(() => {
    const now = new Date();
    return agendamentos
      .filter(ag => ag.status === 'confirmado' && parseISO(ag.data_inicio) > now)
      .sort((a, b) => parseISO(a.data_inicio).getTime() - parseISO(b.data_inicio).getTime())[0];
  }, [agendamentos]);

  const tempoAteProxima = useMemo(() => {
    if (!proximaSessao) return null;
    const diff = differenceInMinutes(parseISO(proximaSessao.data_inicio), new Date());
    if (diff < 0) return 'Agora';
    if (diff < 60) return `${diff} min`;
    const h = Math.floor(diff / 60);
    const m = diff % 60;
    return `${h}h ${m}m`;
  }, [proximaSessao, nowMinutes]);

  // Measure header height for precise overlay alignment.
  // Uses ResizeObserver (not a one-time effect) because headerRef only mounts
  // after the `if (loading) return` skeleton above is bypassed — a one-shot
  // measurement would run against a null ref and leave headerHeight stuck at
  // the fallback, desyncing the appointment overlay from the slot grid.
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const measure = () => {
      const h = el.getBoundingClientRect().height;
      if (h > 0) setHeaderHeight(h);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [loading, viewMode, celular]);

  // Auto-scroll to current time on day/week view
  useEffect(() => {
    if (viewMode !== 'mes' && gridRef.current) {
      const top = ((nowMinutes - startHour * 60) / SLOT_MINUTES) * SLOT_HEIGHT - 100;
      gridRef.current.scrollTop = Math.max(0, top);
    }
  }, [viewMode]);

  // Lembra o último dia visualizado nesta aba/sessão (ver getInitialAgendaDate)
  useEffect(() => {
    try {
      window.sessionStorage.setItem(AGENDA_DATE_SESSION_KEY, currentDate.toISOString());
    } catch {
      // sessionStorage indisponível — não é crítico
    }
  }, [currentDate]);

  // Extended range 5h-22h for early/late appointments
  const startHour = 5;
  const endHour = 22;
  const slots = generateSlots(startHour, endHour);

  // Days in view
  const getDays = (): Date[] => {
    if (viewMode === 'dia') return [currentDate];
    if (viewMode === 'mes') {
      const start = startOfWeek(startOfMonth(currentDate), { weekStartsOn: 1 });
      const end = endOfWeek(endOfMonth(currentDate), { weekStartsOn: 1 });
      return eachDayOfInterval({ start, end });
    }
    const start = startOfWeek(currentDate, { weekStartsOn: 1 });
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  };
  const days = getDays();

  // Drag-and-drop handlers — using refs to avoid stale closures
  const draggingRef = useRef(dragging);
  draggingRef.current = dragging;
  const dragDeltaRef = useRef(dragDelta);
  dragDeltaRef.current = dragDelta;
  // Marca que ACABOU de arrastar (com movimento real) para suprimir o "click
  // fantasma" que abriria a edição por engano logo após soltar o card.
  const justDraggedRef = useRef(false);
  const daysRef = useRef(days);
  daysRef.current = days;

  // Criar agendamento por LONG-PRESS num horário vazio (celular): segurar ~0,5s
  // abre o "novo" naquele horário. Passar o dedo / rolar NÃO cria nada (cancela).
  // No desktop, o clique do mouse continua abrindo direto.
  const cellPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cellPressPosRef = useRef<{ x: number; y: number } | null>(null);
  const cellPointerIsTouchRef = useRef(false);

  const handleCellPressStart = (e: React.PointerEvent, slotStart: Date) => {
    cellPointerIsTouchRef.current = e.pointerType !== 'mouse';
    if (!cellPointerIsTouchRef.current) return; // desktop: o onClick cuida
    cellPressPosRef.current = { x: e.clientX, y: e.clientY };
    if (cellPressTimerRef.current) clearTimeout(cellPressTimerRef.current);
    const r = e.currentTarget.getBoundingClientRect();
    avisoToqueLongoRef.current?.mostrar({
      x: e.clientX, y: e.clientY,
      rect: { left: r.left, top: r.top, width: r.width, height: r.height },
      rotulo: format(slotStart, viewMode === 'semana' ? 'EEE HH:mm' : 'HH:mm', { locale: ptBR }),
    });
    cellPressTimerRef.current = setTimeout(() => {
      cellPressTimerRef.current = null;
      avisoToqueLongoRef.current?.esconder();
      try { navigator.vibrate?.(30); } catch { /* aparelho sem vibração */ }
      openNew(slotStart);
    }, TOQUE_LONGO_MS);
  };
  const handleCellPressMove = (e: React.PointerEvent) => {
    if (!cellPressTimerRef.current || !cellPressPosRef.current) return;
    const dx = Math.abs(e.clientX - cellPressPosRef.current.x);
    const dy = Math.abs(e.clientY - cellPressPosRef.current.y);
    if (dx > 10 || dy > 10) {
      clearTimeout(cellPressTimerRef.current);
      cellPressTimerRef.current = null;
      avisoToqueLongoRef.current?.esconder();
    }
  };
  const handleCellPressEnd = () => {
    if (cellPressTimerRef.current) { clearTimeout(cellPressTimerRef.current); cellPressTimerRef.current = null; }
    avisoToqueLongoRef.current?.esconder();
  };

  // Deslizar a grade para os lados troca o dia/semana/mês (só toque). navPrev/navNext moram depois
  // dos retornos antecipados, então a troca chega por uma ref.
  const trocarPeriodoRef = useRef<(direcao: 1 | -1) => void>(() => undefined);
  useDeslizarDias(gridRef, {
    ativo: !authLoading && !!user && !loading && !(erro && agendamentos.length === 0) && viewMode !== 'controle',
    aoTrocar: (direcao) => trocarPeriodoRef.current(direcao),
    bloqueado: () => !!draggingRef.current,
  });

  const handleDragStart = useCallback((e: React.MouseEvent | React.TouchEvent, ag: Agendamento, dayIdx: number) => {
    const isTouch = 'touches' in e;
    const clientY = isTouch ? e.touches[0].clientY : (e as React.MouseEvent).clientY;
    const clientX = isTouch ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
    const start = parseISO(ag.data_inicio);
    const end = parseISO(ag.data_fim);
    const origStartMin = getHours(start) * 60 + getMinutes(start);
    const durationMin = differenceInMinutes(end, start);

    const iniciar = () => {
      setAguardandoLongPress(null);
      setDragging({ ag, startY: clientY, startX: clientX, origStartMin, durationMin, dayIndex: dayIdx, offsetY: 0 });
      setDragDelta({ dy: 0, dx: 0 });
    };

    // Mouse (desktop): arrastar é deliberado — começa na hora.
    if (!isTouch) {
      e.preventDefault();
      e.stopPropagation();
      iniciar();
      return;
    }

    // Celular: só "pega" o card depois de SEGURAR ~0,5s parado. Se o dedo rolar
    // antes disso, é rolagem (cancela e não move ninguém). NÃO damos preventDefault
    // agora, pra a rolagem normal continuar funcionando até a ativação.
    e.stopPropagation();
    setAguardandoLongPress(ag.id);
    const TOL = 10;   // px de tolerância antes de considerar "rolagem"
    const HOLD = 500; // ms segurando pra ativar
    const cancelar = () => {
      if (longPressRef.current) { clearTimeout(longPressRef.current); longPressRef.current = null; }
      setAguardandoLongPress(null);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
    const onMove = (ev: TouchEvent) => {
      const t = ev.touches[0];
      if (!t) return;
      if (Math.abs(t.clientY - clientY) > TOL || Math.abs(t.clientX - clientX) > TOL) cancelar();
    };
    const onEnd = () => cancelar();
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', onEnd);
    longPressRef.current = window.setTimeout(() => {
      cancelar();
      try { (navigator as any).vibrate?.(15); } catch { /* nb */ }
      iniciar();
    }, HOLD);
  }, []);

  // Para onde o cartão cai se soltar agora (encaixe de 15 em 15 min). Usado ao soltar e no aviso
  // que acompanha o dedo, para os dois dizerem sempre o mesmo horário.
  const calcularDestinoArraste = (d: NonNullable<typeof dragging>, delta: { dy: number; dx: number }) => {
    const pxPerMin = SLOT_HEIGHT / SLOT_MINUTES;
    const minutesDelta = Math.round(delta.dy / pxPerMin / 15) * 15;
    const newStartMin = Math.max(startHour * 60, Math.min(endHour * 60 - d.durationMin, d.origStartMin + minutesDelta));

    let newDayIndex = d.dayIndex;
    if (viewMode === 'semana' && gridRef.current) {
      const colWidth = (gridRef.current.clientWidth - 48) / daysRef.current.length;
      const dayShift = Math.round(delta.dx / colWidth);
      newDayIndex = Math.max(0, Math.min(daysRef.current.length - 1, d.dayIndex + dayShift));
    }

    const newDay = viewMode === 'semana' ? daysRef.current[newDayIndex] : parseISO(d.ag.data_inicio);
    const newStart = setMinutes(setHours(new Date(newDay), Math.floor(newStartMin / 60)), newStartMin % 60);
    const newEnd = new Date(newStart.getTime() + d.durationMin * 60000);
    return { newStart, newEnd, newStartMin, newDayIndex };
  };
  const calcularDestinoRef = useRef(calcularDestinoArraste);
  calcularDestinoRef.current = calcularDestinoArraste;

  useEffect(() => {
    if (!dragging) return;
    let autoScrollId: number | null = null;
    const EDGE_ZONE = 60; // px from top/bottom edge to trigger auto-scroll
    const SCROLL_SPEED = 8; // px per frame

    const startAutoScroll = (clientY: number) => {
      if (autoScrollId) cancelAnimationFrame(autoScrollId);
      const container = gridRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const distFromTop = clientY - rect.top;
      const distFromBottom = rect.bottom - clientY;

      let scrollDir = 0;
      if (distFromTop < EDGE_ZONE) scrollDir = -1; // scroll up
      else if (distFromBottom < EDGE_ZONE) scrollDir = 1; // scroll down
      
      if (scrollDir !== 0) {
        const speed = scrollDir * SCROLL_SPEED * (1 + (EDGE_ZONE - Math.min(distFromTop, distFromBottom)) / EDGE_ZONE);
        const tick = () => {
          if (!gridRef.current || !draggingRef.current) return;
          gridRef.current.scrollTop += speed;
          // Update drag delta to account for scroll movement
          const d = draggingRef.current;
          d.startY -= speed;
          autoScrollId = requestAnimationFrame(tick);
        };
        autoScrollId = requestAnimationFrame(tick);
      }
    };

    const handleMove = (e: MouseEvent | TouchEvent) => {
      e.preventDefault();
      const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
      const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
      const dy = clientY - draggingRef.current!.startY;
      const dx = clientX - draggingRef.current!.startX;
      setDragDelta({ dy, dx });
      startAutoScroll(clientY);
    };
    const handleUp = () => {
      if (autoScrollId) cancelAnimationFrame(autoScrollId);
      autoScrollId = null;
      const d = draggingRef.current;
      const delta = dragDeltaRef.current;
      if (!d) return;
      // Houve movimento real? Então suprime o click sintético que viria em
      // seguida (senão o modal de edição abre sozinho após arrastar no celular).
      if (Math.abs(delta.dy) > 6 || Math.abs(delta.dx) > 6) {
        justDraggedRef.current = true;
        setTimeout(() => { justDraggedRef.current = false; }, 400);
      }
      const origStart = parseISO(d.ag.data_inicio);
      const { newStart, newEnd } = calcularDestinoRef.current(d, delta);

      setDragging(null);
      setDragDelta({ dy: 0, dx: 0 });

      if (newStart.getTime() === origStart.getTime()) return;

      const overlapping = countOverlapping(newStart.toISOString(), newEnd.toISOString(), d.ag.id);
      if (overlapping >= config.vagas_por_horario) {
        toast({
          title: '⚠️ Horário lotado!',
          description: `Máximo de ${config.vagas_por_horario} pacientes neste horário. Arrastar bloqueado.`,
          variant: 'destructive'
        });
        return;
      }

      const label = `${format(newStart, "dd/MM 'às' HH:mm")} – ${format(newEnd, 'HH:mm')}`;
      setPendingDrag({
        ag: d.ag,
        newStart: newStart.toISOString(),
        newEnd: newEnd.toISOString(),
        label,
      });
    };
    window.addEventListener('mousemove', handleMove, { passive: false });
    window.addEventListener('mouseup', handleUp);
    window.addEventListener('touchmove', handleMove, { passive: false });
    window.addEventListener('touchend', handleUp);
    return () => {
      if (autoScrollId) cancelAnimationFrame(autoScrollId);
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
      window.removeEventListener('touchmove', handleMove);
      window.removeEventListener('touchend', handleUp);
    };
  }, [dragging, viewMode, updateAgendamento]);

  const { membros: equipe } = useEquipe();
  const { locais: todosLocais, disponiveis: locaisAgenda } = useLocaisParaAgenda();

  const [form, setForm] = useState<FormData>({
    paciente_id: '', titulo: '',
    data_inicio: '', data_fim: '',
    status: 'confirmado', tipo_atendimento: 'retorno', observacoes: '',
    recorrencia: 'none', recorrencia_semanas: 4, recorrencia_dias: [],
    membro_equipe_id: '',
    local_id: '',
  });

  // Com um único local possível, um agendamento novo já nasce nele, mesmo que a lista de locais tenha chegado depois de abrir o formulário.
  useEffect(() => {
    if (!modal.open || modal.agendamento) return;
    const unico = localInicial(locaisAgenda);
    if (unico) setForm(f => (f.local_id ? f : { ...f, local_id: unico }));
  }, [modal, locaisAgenda]);

  // ── Draft persistence for appointment form ─────────────────────
  const AGENDA_DRAFT_KEY = 'agenda:form';

  // A agenda abre sempre no calendário. Não há recuperação de rascunho: se um
  // novo horário for iniciado e não finalizado, ele é simplesmente descartado,
  // sem nenhuma mensagem.

  const openNew = (date?: Date, membroId?: string) => {
    const base = date || new Date();
    const end = new Date(base.getTime() + config.duracao_padrao * 60000);
    setForm({
      paciente_id: '', titulo: '',
      data_inicio: format(base, "yyyy-MM-dd'T'HH:mm"),
      data_fim: format(end, "yyyy-MM-dd'T'HH:mm"),
      status: 'confirmado', tipo_atendimento: 'retorno', observacoes: '',
      recorrencia: 'none', recorrencia_semanas: 4, recorrencia_dias: [],
      membro_equipe_id: membroId || '',
      local_id: localInicial(locaisAgenda),
    });
    setModal({ open: true });
  };

  // Pré-preenche modal quando vindo de outro módulo: /agenda?novo=1&paciente=<id>
  useEffect(() => {
    if (prefillHandledRef.current) return;
    if (loading) return;
    if (searchParams.get('novo') !== '1') return;
    const pacienteId = searchParams.get('paciente') || '';
    prefillHandledRef.current = true;
    openNew(new Date());
    if (pacienteId) {
      const semConsultasAnteriores = !agendamentos.some(ag => ag.paciente_id === pacienteId);
      setForm(f => ({
        ...f,
        paciente_id: pacienteId,
        tipo_atendimento: semConsultasAnteriores ? 'primeira_consulta' : f.tipo_atendimento,
      }));
    }
    // limpa params para não reabrir
    const next = new URLSearchParams(searchParams);
    next.delete('novo');
    next.delete('paciente');
    setSearchParams(next, { replace: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, searchParams, setSearchParams]);

  if (!authLoading && !user) return <Navigate to="/auth" replace />;

  const navPrev = () => {
    if (viewMode === 'dia') setCurrentDate(d => subDays(d, 1));
    else if (viewMode === 'mes') setCurrentDate(d => subMonths(d, 1));
    else setCurrentDate(d => subWeeks(d, 1));
  };
  const navNext = () => {
    if (viewMode === 'dia') setCurrentDate(d => addDays(d, 1));
    else if (viewMode === 'mes') setCurrentDate(d => addMonths(d, 1));
    else setCurrentDate(d => addWeeks(d, 1));
  };

  trocarPeriodoRef.current = (direcao) => {
    vibrate('tick');
    if (direcao > 0) navNext(); else navPrev();
  };

  const getAgForDay = (day: Date) => agendamentos.filter(ag => isSameDay(parseISO(ag.data_inicio), day));

  // Position an agendamento on the slot grid
  const getAgPos = (ag: Agendamento) => {
    const start = parseISO(ag.data_inicio);
    const end = parseISO(ag.data_fim);
    const startMinFromRef = (getHours(start) - startHour) * 60 + getMinutes(start);
    const durMin = differenceInMinutes(end, start);
    const top = (startMinFromRef / SLOT_MINUTES) * SLOT_HEIGHT;
    const height = Math.max((durMin / SLOT_MINUTES) * SLOT_HEIGHT, 28);
    return { top, height };
  };

  // Colunas lado a lado para horários que se cruzam (mesmo algoritmo das agendas
  // do Google/Outlook): agrupa quem se sobrepõe, distribui em colunas e deixa
  // cada item se ESTICAR para a direita enquanto não houver conflito ali — antes
  // todos ficavam com a mesma largura (25% com 4 colunas), mesmo com espaço livre.
  // Recebe itens genéricos para a turma entrar como um bloco só.
  type ItemLayout = { id: string; inicio: number; fim: number };
  const getOverlapLayout = (itens: ItemLayout[]) => {
    const layout: Record<string, { col: number; span: number; totalCols: number }> = {};
    if (itens.length === 0) return layout;
    const sorted = [...itens].sort((a, b) => a.inicio - b.inicio || (b.fim - b.inicio) - (a.fim - a.inicio));
    const cruza = (a: ItemLayout, b: ItemLayout) => a.inicio < b.fim && a.fim > b.inicio;

    // 1. Grupos: uma nova sequência começa quando o item não cruza com nada aberto.
    const grupos: ItemLayout[][] = [];
    let atual: ItemLayout[] = [];
    let fimAtual = -Infinity;
    for (const it of sorted) {
      if (atual.length && it.inicio >= fimAtual) { grupos.push(atual); atual = []; fimAtual = -Infinity; }
      atual.push(it);
      fimAtual = Math.max(fimAtual, it.fim);
    }
    if (atual.length) grupos.push(atual);

    // 2. Colunas (primeira livre) + 3. esticar para a direita enquanto couber.
    for (const grupo of grupos) {
      const colunas: ItemLayout[][] = [];
      const colDe = new Map<string, number>();
      for (const it of grupo) {
        let c = colunas.findIndex(col => !col.some(o => cruza(o, it)));
        if (c < 0) { colunas.push([]); c = colunas.length - 1; }
        colunas[c].push(it);
        colDe.set(it.id, c);
      }
      for (const it of grupo) {
        const c = colDe.get(it.id)!;
        let span = 1;
        while (c + span < colunas.length && !colunas[c + span].some(o => cruza(o, it))) span++;
        layout[it.id] = { col: c, span, totalCols: colunas.length };
      }
    }
    return layout;
  };

  // Count how many active appointments overlap with a given time range
  const countOverlapping = (startISO: string, endISO: string, excludeId?: string) => {
    const s = new Date(startISO).getTime();
    const e = new Date(endISO).getTime();
    return agendamentos.filter(ag => {
      if (ag.id === excludeId) return false;
      if (ag.status === 'cancelado' || ag.status === 'faltou') return false;
      const as = parseISO(ag.data_inicio).getTime();
      const ae = parseISO(ag.data_fim).getTime();
      return s < ae && e > as;
    }).length;
  };

  // Em tela de toque, enquanto o cartão está no dedo: para onde ele cai e se o horário está cheio.
  const avisoDoArraste = (() => {
    if (!toqueGrosso || !dragging) return null;
    const destino = calcularDestinoArraste(dragging, dragDelta);
    if (destino.newStart.getTime() === parseISO(dragging.ag.data_inicio).getTime()) return null;
    const lotado = countOverlapping(destino.newStart.toISOString(), destino.newEnd.toISOString(), dragging.ag.id) >= config.vagas_por_horario;
    return { ...destino, lotado };
  })();

  const openEdit = (ag: Agendamento) => {
    setForm({
      paciente_id: ag.paciente_id || '',
      titulo: ag.titulo || '',
      data_inicio: format(parseISO(ag.data_inicio), "yyyy-MM-dd'T'HH:mm"),
      data_fim: format(parseISO(ag.data_fim), "yyyy-MM-dd'T'HH:mm"),
      status: ag.status,
      tipo_atendimento: ag.tipo_atendimento || 'retorno',
      observacoes: ag.observacoes || '',
      recorrencia: 'none',
      recorrencia_semanas: 4,
      recorrencia_dias: [],
      membro_equipe_id: (ag as any).membro_equipe_id || '',
      local_id: ag.local_id || '',
    });
    setModal({ open: true, agendamento: ag });
  };

  const ehBloqueio = form.paciente_id === 'bloqueio' || form.tipo_atendimento === 'bloqueio';

  const handleSave = async () => {
    // Evita sessão com duração zero/negativa (some ou vira sliver de 28px na grade).
    if (new Date(form.data_fim).getTime() <= new Date(form.data_inicio).getTime()) {
      toast({ title: 'Horário inválido', description: 'O término precisa ser depois do início.', variant: 'destructive' });
      return;
    }
    const pacienteIdFinal = form.paciente_id === 'bloqueio' ? undefined : (form.paciente_id || undefined);
    if (!pacienteIdFinal && form.paciente_id !== 'bloqueio' && form.tipo_atendimento !== 'bloqueio' && !form.titulo.trim()) {
      toast({ title: 'Escolha o paciente', description: 'Sem paciente não dá para confirmar a sessão. Para reservar um horário, escolha "Bloqueio" ou escreva um título.', variant: 'destructive' });
      return;
    }
    if (precisaEscolherLocal(locaisAgenda, ehBloqueio ? 'bloqueio' : form.tipo_atendimento, form.local_id)) {
      toast({ title: 'Escolha o setor', description: 'Você atende em mais de um setor: diga em qual deles este atendimento acontece.', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    const pac = pacientes.find(p => p.id === pacienteIdFinal);
    const payload: any = {
      paciente_id: pacienteIdFinal,
      titulo: form.titulo || (pac ? `${pac.nome} ${pac.sobrenome}` : form.tipo_atendimento === 'bloqueio' ? 'Bloqueado' : 'Agendamento'),
      data_inicio: new Date(form.data_inicio).toISOString(),
      data_fim: new Date(form.data_fim).toISOString(),
      status: form.status as Agendamento['status'],
      tipo_atendimento: form.tipo_atendimento,
      observacoes: form.observacoes,
      membro_equipe_id: form.membro_equipe_id || null,
      ...campoLocal(form.local_id, modal.agendamento?.local_id),
    };

    if (modal.agendamento) {
      // Check if this is a recurring appointment
      if (modal.agendamento.recorrencia_grupo_id) {
        setRecurrenceEditModal({ open: true, action: 'save', agendamento: modal.agendamento, payload });
        setSubmitting(false);
        return;
      }
      // Editar existente
      const overlapping = countOverlapping(payload.data_inicio, payload.data_fim, modal.agendamento.id);
      if (overlapping >= config.vagas_por_horario) {
        toast({ title: '⚠️ Horário lotado!', description: `Limites de ${config.vagas_por_horario} excedidos para nova hora.`, variant: 'destructive' });
        setSubmitting(false);
        return;
      }

      // Se o usuário ativou recorrência ao editar um agendamento que ainda não é recorrente,
      // atualiza o atual e cria as ocorrências futuras na mesma série.
      if (form.recorrencia !== 'none') {
        const grupoId = crypto.randomUUID();
        await updateAgendamento(modal.agendamento.id, { ...payload, recorrencia_grupo_id: grupoId });

        const baseStart = new Date(form.data_inicio);
        const baseEnd = new Date(form.data_fim);
        const durMs = baseEnd.getTime() - baseStart.getTime();
        const totalWeeks = form.recorrencia_semanas;
        const extras: Omit<Agendamento, 'id'>[] = [];

        if (form.recorrencia === 'dias_semana') {
          const dias = [...form.recorrencia_dias].sort((a, b) => a - b);
          if (dias.length === 0) {
            toast({ title: 'Selecione ao menos um dia da semana', variant: 'destructive' });
            setSubmitting(false);
            return;
          }
          const startDay = new Date(baseStart);
          startDay.setHours(0, 0, 0, 0);
          for (let d = 1; d < totalWeeks * 7; d++) {
            const cursor = new Date(startDay);
            cursor.setDate(cursor.getDate() + d);
            if (!dias.includes(cursor.getDay())) continue;
            const newStart = new Date(cursor);
            newStart.setHours(baseStart.getHours(), baseStart.getMinutes(), 0, 0);
            const newEnd = new Date(newStart.getTime() + durMs);
            extras.push({ ...payload, data_inicio: newStart.toISOString(), data_fim: newEnd.toISOString(), recorrencia_grupo_id: grupoId } as Omit<Agendamento, 'id'>);
          }
        } else if (form.recorrencia === 'mensal') {
          // Mensal: 1 sessão por mês, no MESMO dia do mês (addMonths). O campo
          // "quantos meses" define o total; a base já é o 1º mês, então +N-1.
          const meses = Math.max(1, totalWeeks);
          for (let i = 1; i < meses; i++) {
            const newStart = addMonths(baseStart, i);
            const newEnd = addMonths(baseEnd, i);
            extras.push({ ...payload, data_inicio: newStart.toISOString(), data_fim: newEnd.toISOString(), recorrencia_grupo_id: grupoId } as Omit<Agendamento, 'id'>);
          }
        } else {
          const intervalDays = form.recorrencia === 'semanal' ? 7 : 14;
          const totalSlots = Math.floor((totalWeeks * 7) / intervalDays);
          for (let i = 1; i <= totalSlots; i++) {
            const newStart = new Date(baseStart);
            newStart.setDate(newStart.getDate() + (intervalDays * i));
            const newEnd = new Date(baseEnd);
            newEnd.setDate(newEnd.getDate() + (intervalDays * i));
            extras.push({ ...payload, data_inicio: newStart.toISOString(), data_fim: newEnd.toISOString(), recorrencia_grupo_id: grupoId } as Omit<Agendamento, 'id'>);
          }
        }

        if (extras.length > 0) await createBatchAgendamentos(extras);
        toast({ title: `✅ Recorrência criada!`, description: `${extras.length + 1} sessões nesta série.` });
      } else {
        await updateAgendamento(modal.agendamento.id, payload);
      }
    } else {
      // Check capacity before creating
      const overlapping = countOverlapping(payload.data_inicio, payload.data_fim);
      if (overlapping >= config.vagas_por_horario) {
        toast({ title: '⚠️ Horário lotado!', description: `Máximo de ${config.vagas_por_horario} pacientes neste horário. Já há ${overlapping} agendados.`, variant: 'destructive' });
        setSubmitting(false);
        return;
      }

      if (form.recorrencia !== 'none') {
        const grupoId = crypto.randomUUID();
        const totalWeeks = form.recorrencia_semanas;
        const baseStart = new Date(form.data_inicio);
        const baseEnd = new Date(form.data_fim);
        const durMs = baseEnd.getTime() - baseStart.getTime();
        const allItems: Omit<Agendamento, 'id'>[] = [];

        if (form.recorrencia === 'dias_semana') {
          const dias = [...form.recorrencia_dias].sort((a, b) => a - b);
          if (dias.length === 0) {
            toast({ title: 'Selecione ao menos um dia da semana', variant: 'destructive' });
            setSubmitting(false);
            return;
          }
          // Itera dia a dia por totalWeeks*7 dias a partir do início
          const startDay = new Date(baseStart);
          startDay.setHours(0, 0, 0, 0);
          for (let d = 0; d < totalWeeks * 7; d++) {
            const cursor = new Date(startDay);
            cursor.setDate(cursor.getDate() + d);
            if (!dias.includes(cursor.getDay())) continue;
            const newStart = new Date(cursor);
            newStart.setHours(baseStart.getHours(), baseStart.getMinutes(), 0, 0);
            // só inclui datas >= baseStart
            if (newStart.getTime() < baseStart.getTime()) continue;
            const newEnd = new Date(newStart.getTime() + durMs);
            allItems.push({
              ...payload,
              data_inicio: newStart.toISOString(),
              data_fim: newEnd.toISOString(),
              recorrencia_grupo_id: grupoId,
            } as Omit<Agendamento, 'id'>);
          }
        } else if (form.recorrencia === 'mensal') {
          // Mensal: 1 sessão por mês no mesmo dia do mês. "meses" = total de sessões.
          const meses = Math.max(1, totalWeeks);
          for (let i = 0; i < meses; i++) {
            const newStart = addMonths(baseStart, i);
            const newEnd = addMonths(baseEnd, i);
            allItems.push({
              ...payload,
              data_inicio: newStart.toISOString(),
              data_fim: newEnd.toISOString(),
              recorrencia_grupo_id: grupoId,
            } as Omit<Agendamento, 'id'>);
          }
        } else {
          const intervalDays = form.recorrencia === 'semanal' ? 7 : 14;
          const totalSlots = Math.floor((totalWeeks * 7) / intervalDays);
          for (let i = 0; i <= totalSlots; i++) {
            const newStart = new Date(baseStart);
            newStart.setDate(newStart.getDate() + (intervalDays * i));
            const newEnd = new Date(baseEnd);
            newEnd.setDate(newEnd.getDate() + (intervalDays * i));
            allItems.push({
              ...payload,
              data_inicio: newStart.toISOString(),
              data_fim: newEnd.toISOString(),
              recorrencia_grupo_id: grupoId,
            } as Omit<Agendamento, 'id'>);
          }
        }

        if (allItems.length === 0) {
          toast({ title: 'Nenhuma sessão gerada', description: 'Verifique os dias e o período.', variant: 'destructive' });
          setSubmitting(false);
          return;
        }

        await createBatchAgendamentos(allItems);
        toast({ title: `✅ ${allItems.length} sessões agendadas!`, description: `Recorrência por ${totalWeeks} semanas.` });
      } else {
        await createAgendamento(payload as Omit<Agendamento, 'id'>);
      }
    }

    setModal({ open: false });
    setSubmitting(false);
    void clearDraft(AGENDA_DRAFT_KEY);
  };

  const handleDelete = async () => {
    if (!modal.agendamento) return;
    // Check if recurring
    if (modal.agendamento.recorrencia_grupo_id) {
      setRecurrenceEditModal({ open: true, action: 'delete', agendamento: modal.agendamento });
      return;
    }
    setSubmitting(true);
    await deleteAgendamento(modal.agendamento.id);
    setConfirmDelete(false);
    setModal({ open: false });
    setSubmitting(false);
  };

  const handleRecurrenceAction = async (scope: 'single' | 'future') => {
    if (!recurrenceEditModal) return;
    setSubmitting(true);
    const { action, agendamento, payload, singleCallback } = recurrenceEditModal;

    if (action === 'status') {
      if (scope === 'single') {
        // Execute the original single-item callback (confirmar/recusar logic)
        if (singleCallback) await singleCallback();
      } else if (payload?.status) {
        // Apply status change to this and all future recurring appointments
        await updateFutureAgendamentos(
          agendamento.recorrencia_grupo_id!,
          agendamento.data_inicio,
          { status: payload.status },
        );
      }
    } else if (action === 'save' || action === 'drag') {
      if (scope === 'single') {
        await updateAgendamento(agendamento.id, payload || {});
      } else if (payload) {
        const commonPayload: Partial<Agendamento> = {
          paciente_id: payload.paciente_id,
          titulo: payload.titulo,
          status: payload.status,
          tipo_atendimento: payload.tipo_atendimento,
          observacoes: payload.observacoes,
          membro_equipe_id: payload.membro_equipe_id,
          ...('local_id' in payload ? { local_id: payload.local_id } : {}),
        };

        await updateFutureAgendamentos(
          agendamento.recorrencia_grupo_id!,
          agendamento.data_inicio,
          commonPayload,
          payload.data_inicio && payload.data_fim
            ? {
                oldStart: agendamento.data_inicio,
                oldEnd: agendamento.data_fim,
                newStart: payload.data_inicio,
                newEnd: payload.data_fim,
              }
            : undefined,
        );
      }
    } else if (action === 'delete') {
      if (scope === 'single') {
        await deleteAgendamento(agendamento.id);
      } else {
        await deleteFutureAgendamentos(agendamento.recorrencia_grupo_id!, agendamento.data_inicio);
      }
    }

    setRecurrenceEditModal(null);
    setPendingDrag(null);
    setModal({ open: false });
    setSubmitting(false);
  };

  const handleCreatePaciente = async () => {
    if (!newPacNome.trim() || submittingPac) return;
    setSubmittingPac(true);
    try {
      const [nome, ...rest] = newPacNome.trim().split(' ');
      const novo = await createPaciente({ nome, sobrenome: rest.join(' '), email: newPacEmail, telefone: newPacTel });
      if (novo) { setForm(f => ({ ...f, paciente_id: novo.id })); setShowNewPaciente(false); setNewPacNome(''); setNewPacEmail(''); setNewPacTel(''); }
    } finally {
      setSubmittingPac(false);
    }
  };

  const dataNaLinha = celular && larguraDaDataNaLinha && viewMode !== 'controle';
  // Na vista Dia do celular o título já diz o dia: o cabeçalho "QUARTA 23" da grade só gasta altura.
  const semCabecalhoDoDia = celular && viewMode === 'dia';
  const headerLabelCurto = () => {
    if (viewMode === 'dia') return format(currentDate, 'EEEEEE, d MMM', { locale: ptBR });
    if (viewMode === 'mes') return format(currentDate, 'MMM yyyy', { locale: ptBR });
    const start = startOfWeek(currentDate, { weekStartsOn: 1 });
    const end = endOfWeek(currentDate, { weekStartsOn: 1 });
    if (start.getMonth() === end.getMonth()) return `${format(start, 'd')} – ${format(end, 'd MMM', { locale: ptBR })}`;
    return `${format(start, 'd MMM', { locale: ptBR })} – ${format(end, 'd MMM', { locale: ptBR })}`;
  };
  const headerLabel = () => {
    if (viewMode === 'dia') return format(currentDate, "EEEE, d 'de' MMMM yyyy", { locale: ptBR });
    if (viewMode === 'mes') return format(currentDate, "MMMM 'de' yyyy", { locale: ptBR });
    const start = startOfWeek(currentDate, { weekStartsOn: 1 });
    const end = endOfWeek(currentDate, { weekStartsOn: 1 });
    return `${format(start, 'd MMM', { locale: ptBR })} – ${format(end, 'd MMM yyyy', { locale: ptBR })}`;
  };

  const pendentes = agendamentos.filter(ag => ag.status === 'pendente');

  const executeConfirmar = async (id: string) => {
    const ag = agendamentos.find(a => a.id === id);
    await updateAgendamento(id, { status: 'confirmado' });

    // Auto-create controle_sessoes record to guarantee billing
    if (ag?.paciente_id) {
      const { data: existing } = await supabase
        .from('controle_sessoes')
        .select('id')
        .eq('agendamento_id', id)
        .maybeSingle();

      if (!existing) {
        const duracaoMin = differenceInMinutes(parseISO(ag.data_fim), parseISO(ag.data_inicio));
        // Faturamento: se este insert falhar, a sessão fica confirmada mas o
        // registro de cobrança some — avisar em vez de engolir o erro.
        const { error: sessaoErr } = await supabase.from('controle_sessoes').insert({
          paciente_id: ag.paciente_id,
          agendamento_id: id,
          terapeuta_id: user!.id,
          data_sessao: ag.data_inicio,
          tipo_atendimento: ag.tipo_atendimento || 'retorno',
          duracao_minutos: duracaoMin || 45,
          status: 'realizada',
          valor_cobrado: 0,
        });
        if (sessaoErr) {
          toast({ title: 'Sessão confirmada, mas o registro de cobrança falhou', description: sessaoErr.message + ' — registre a sessão manualmente no financeiro.', variant: 'destructive' });
        }
      }
    }

    // Notify patient about confirmation
    if (ag?.paciente_id) {
      const dataFormatada = format(parseISO(ag.data_inicio), "d MMM 'às' HH:mm", { locale: ptBR });
      await supabase.from('notificacoes').insert({
        terapeuta_id: user!.id,
        tipo: 'consulta',
        titulo: '✅ Consulta confirmada!',
        descricao: `Sua sessão de ${dataFormatada} foi confirmada. Até lá!`,
        rota: '/agenda',
        metadata: { paciente_id: ag.paciente_id, agendamento_id: id, para_paciente: true },
      });

      const { data: prot } = await supabase
        .from('protocolos')
        .select('id, titulo, objetivo_geral')
        .eq('paciente_id', ag.paciente_id)
        .eq('status', 'ativo')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (prot?.titulo) {
        await gerarNotaConduta({
          pacienteId: ag.paciente_id,
          terapeutaId: user.id,
          diretrizTitulo: prot.titulo,
          observacoes: 'Sessão confirmada. Diretriz vigente mantida no prontuário.',
          protocoloId: prot.id,
        });
      }

      if (prot?.objetivo_geral) {
        await supabase.from('studio_notas').insert({
          paciente_id: ag.paciente_id,
          terapeuta_id: user?.id,
          conteudo: `Presença Confirmada - Conduta: ${prot.objetivo_geral}`,
          tipo: 'observacao',
          data_nota: new Date().toISOString()
        });
      }
    }

    refetchNotifications();
    toast({ title: '✅ Agendamento confirmado!' });
  };

  const handleConfirmar = async (id: string) => {
    const ag = agendamentos.find(a => a.id === id);
    if (!ag) return;
    if (ag.recorrencia_grupo_id) {
      setRecurrenceEditModal({
        open: true,
        action: 'status',
        agendamento: ag,
        payload: { status: 'confirmado' },
        singleCallback: () => executeConfirmar(id),
      });
      return;
    }
    await executeConfirmar(id);
  };

  const handleConfirmarWhatsApp = async (id: string) => {
    const ag = agendamentos.find(a => a.id === id);
    if (!ag) return;
    const pac = pacientes.find(p => p.id === ag.paciente_id);
    if (!pac?.telefone) {
      toast({ title: 'Sem telefone', description: 'Este paciente não tem telefone cadastrado.', variant: 'destructive' });
      return;
    }
    // Recorrente: a confirmação ainda depende do profissional escolher o escopo
    // (apenas esta / esta e futuras). NÃO envia o WhatsApp nem mostra sucesso
    // antes disso — senão o paciente recebe "confirmado" antes de o status mudar.
    if (ag.recorrencia_grupo_id) {
      await handleConfirmar(id); // abre o modal de escopo
      toast({ title: 'Escolha o escopo', description: 'Confirme se vale só para esta sessão ou para as futuras; depois envie o WhatsApp.' });
      return;
    }
    // 1. Confirma o agendamento (avulso)
    await handleConfirmar(id);
    // 2. Abre WhatsApp com mensagem pronta
    const dataFmt = format(parseISO(ag.data_inicio), "EEEE, d 'de' MMM 'às' HH:mm", { locale: ptBR });
    const nome = `${pac.nome} ${pac.sobrenome || ''}`.trim();
    await shareConfirmacaoSessao(nome, pac.telefone, dataFmt);
    toast({ title: '✅ Confirmado + WhatsApp aberto', description: 'Mensagem pronta para envio.' });
  };

  const executeRecusar = async (id: string) => {
    const ag = agendamentos.find(a => a.id === id);
    await updateAgendamento(id, { status: 'cancelado' });

    if (ag?.paciente_id) {
      const dataFormatada = format(parseISO(ag.data_inicio), "d MMM 'às' HH:mm", { locale: ptBR });
      await supabase.from('notificacoes').insert({
        terapeuta_id: user!.id,
        tipo: 'consulta',
        titulo: '❌ Horário não disponível',
        descricao: `Sua solicitação para ${dataFormatada} não pôde ser atendida. Tente outro horário.`,
        rota: '/agenda',
        metadata: { paciente_id: ag.paciente_id, agendamento_id: id, para_paciente: true },
      });
    }

    refetchNotifications();
    toast({ title: '❌ Agendamento recusado.' });
  };

  const handleRecusar = async (id: string) => {
    const ag = agendamentos.find(a => a.id === id);
    if (!ag) return;
    if (ag.recorrencia_grupo_id) {
      setRecurrenceEditModal({
        open: true,
        action: 'status',
        agendamento: ag,
        payload: { status: 'cancelado' },
        singleCallback: () => executeRecusar(id),
      });
      return;
    }
    await executeRecusar(id);
  };

  const handleBatchStatus = async (group: Agendamento[], status: 'atendido' | 'faltou') => {
    const valid = group.filter(ag => ag.paciente_id && ag.status === 'confirmado');
    if (valid.length === 0) return;
    setBatchStatusRunning(true);
    try {
      await Promise.all(valid.map(ag => handleSessaoStatus(ag, status, { semCobranca: true })));
      if (status === 'atendido') {
        toast({ title: 'Sessões concluídas', description: 'A cobrança de cada uma aparece em "Pacotes e cobranças", na tela Hoje.' });
      }
    } finally {
      setBatchStatusRunning(false);
    }
  };

  const handleCreateTurma = async () => {
    if (!user || turmaModal.selectedPacientes.length === 0) return;
    setSubmitting(true);
    try {
      const payloads = turmaModal.selectedPacientes.map(pid => {
        const pac = pacientes.find(p => p.id === pid);
        return {
          paciente_id: pid,
          titulo: turmaModal.titulo || undefined,
          data_inicio: new Date(turmaModal.data_inicio).toISOString(),
          data_fim: new Date(turmaModal.data_fim).toISOString(),
          status: 'confirmado' as Agendamento['status'],
          tipo_atendimento: turmaModal.tipo_atendimento,
          terapeuta_id: user.id,
          observacoes: turmaModal.titulo ? `Turma: ${turmaModal.titulo}` : undefined,
        };
      });
      await createBatchAgendamentos(payloads as any);
      setTurmaModal({ open: false, selectedPacientes: [], titulo: '', data_inicio: '', data_fim: '', tipo_atendimento: 'retorno' });
      toast({ title: `✅ ${payloads.length} agendamentos criados!`, description: 'Sessão de turma agendada com sucesso.' });
    } catch {
      toast({ title: 'Erro ao criar turma', variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const confirmarVinculo = async () => {
    if (!vincular || !vincular.pacienteId || !user) return;
    const { ag, status, pacienteId, serie } = vincular;
    const pac = pacientes.find(p => p.id === pacienteId);
    if (!pac) return;
    setVincular({ ...vincular, salvando: true });
    try {
      const nome = `${pac.nome} ${pac.sobrenome || ''}`.trim();
      // Só troca o título quando ele ainda é o genérico — não apaga um título escolhido.
      const atualizar = async (filtro: (q: any) => any) => {
        const base = () => supabase.from('agendamentos').update({ paciente_id: pacienteId }).eq('terapeuta_id', user.id).is('paciente_id', null);
        const { error } = await filtro(base());
        if (error) throw error;
        const tit = () => supabase.from('agendamentos').update({ titulo: nome }).eq('terapeuta_id', user.id).eq('paciente_id', pacienteId).eq('titulo', 'Agendamento');
        await filtro(tit());
      };
      if (serie && ag.recorrencia_grupo_id) await atualizar((q) => q.eq('recorrencia_grupo_id', ag.recorrencia_grupo_id));
      else await atualizar((q) => q.eq('id', ag.id));
      await refresh();
      setVincular(null);
      await handleSessaoStatus({ ...ag, paciente_id: pacienteId, titulo: ag.titulo === 'Agendamento' ? nome : ag.titulo }, status);
    } catch (e: any) {
      toast({ title: 'Não foi possível vincular o paciente', description: e?.message, variant: 'destructive' });
      setVincular((v) => (v ? { ...v, salvando: false } : v));
    }
  };

  const handleSessaoStatus = async (ag: Agendamento, status: 'atendido' | 'faltou' | 'pendente', opcoes?: { semCobranca?: boolean }) => {
    if (!user) return;
    vibrate('tick');
    try {
      if (status === 'pendente') {
        const { error } = await supabase.from('controle_sessoes').delete().eq('agendamento_id', ag.id);
        if (error) throw error;
        await updateAgendamento(ag.id, { status: 'confirmado' });
      } else {
        if (!ag.paciente_id) {
          setVincular({ ag, status, pacienteId: '', serie: !!ag.recorrencia_grupo_id, salvando: false });
          return;
        }
        // Check if a session record already exists for this appointment
        const { data: existing } = await supabase
          .from('controle_sessoes')
          .select('id')
          .eq('agendamento_id', ag.id)
          .maybeSingle();

        if (existing) {
          // Update existing record
          const { error } = await supabase.from('controle_sessoes')
            .update({
              status: status === 'atendido' ? 'realizada' : 'falta',
            })
            .eq('id', existing.id);
          if (error) throw error;
        } else {
          // Insert new record
          const { error } = await supabase.from('controle_sessoes').insert({
            paciente_id: ag.paciente_id,
            agendamento_id: ag.id,
            terapeuta_id: user.id,
            data_sessao: ag.data_inicio,
            status: status === 'atendido' ? 'realizada' : 'falta',
            valor_cobrado: 0,
          });
          if (error) throw error;
        }
        await updateAgendamento(ag.id, { status: status === 'atendido' ? 'concluido' : 'faltou' });

        // ── Auto-generate prontuário note on session status change ──
        if (ag.paciente_id) {
          try {
            const pac = pacientes.find(p => p.id === ag.paciente_id);
            const pacNome = pac ? `${pac.nome} ${pac.sobrenome}`.trim() : 'Paciente';
            const dataFormatted = format(parseISO(ag.data_inicio), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR });
            const tipo = ag.tipo_atendimento || 'Retorno';
            const duracao = differenceInMinutes(parseISO(ag.data_fim), parseISO(ag.data_inicio));

            if (status === 'atendido') {
              // Auto-generate evolution note
              await gerarEvolucaoSessaoConcluida({
                pacienteId: ag.paciente_id,
                terapeutaId: user.id,
                dataAtendimento: ag.data_inicio,
                tipoAtendimento: tipo,
                duracaoMinutos: duracao,
                agendamentoId: ag.id,
              });
            } else if (status === 'faltou') {
              await supabase.from('notas_prontuario').insert({
                paciente_id: ag.paciente_id,
                terapeuta_id: user.id,
                tipo: 'sessao_falta',
                titulo: `Falta — Sessão ${tipo} ${dataFormatted}`,
                descricao: `❌ PACIENTE NÃO COMPARECEU\n\n📅 Data prevista: ${dataFormatted}\n🏷️ Tipo: ${tipo}\n👤 Paciente: ${pacNome}\n\nRegistro automático de ausência para controle de adesão ao tratamento.`,
                dados_extras: { agendamento_id: ag.id, tipo },
                referencia_id: ag.id,
              });
            }
          } catch (noteErr) {
            console.warn('Nota de prontuário não registrada:', noteErr);
          }
        }
      }
      toast({ title: `Status atualizado: ${status === 'atendido' ? 'Atendido ✅' : status === 'faltou' ? 'Faltou ❌' : 'Pendente ⏳'}` });
      if (status === 'atendido' && ag.paciente_id && !opcoes?.semCobranca) {
        const telefone = pacientes.find(p => p.id === ag.paciente_id)?.telefone ?? null;
        setCobranca({ agendamentoId: ag.id, pacienteId: ag.paciente_id, telefone });
      }
    } catch (error: any) {
      toast({ title: 'Erro ao atualizar status', description: error.message, variant: 'destructive' });
    }
  };

  const handleAddWalkIn = async (pacienteId: string) => {
    await handleAddWalkInComHorario(pacienteId, format(new Date(), 'HH:mm'), 'outro');
  };

  const handleAddWalkInComHorario = async (pacienteId: string, horario: string, tipo: string) => {
    if (!user) return;
    try {
      const [h, m] = horario.split(':').map(Number);
      const inicio = new Date();
      inicio.setHours(h, m, 0, 0);
      const fim = new Date(inicio.getTime() + config.duracao_padrao * 60000);
      const { data: novoAg, error } = await supabase.from('agendamentos').insert({
        terapeuta_id: user.id,
        paciente_id: pacienteId,
        data_inicio: inicio.toISOString(),
        data_fim: fim.toISOString(),
        status: 'confirmado',
        tipo_atendimento: tipo || 'outro',
        observacoes: 'Atendimento sem agendamento prévio (encaixe).',
      }).select().single();
      if (error) throw error;

      await handleSessaoStatus(novoAg as Agendamento, 'atendido');
      await refresh();
    } catch (error: any) {
      toast({ title: 'Erro ao registrar atendimento', description: error.message, variant: 'destructive' });
    }
  };

  const statsToday = agendamentos.filter(ag => isToday(parseISO(ag.data_inicio)));

  const abrirTurma = () => {
    setTurmaModal({
      open: true,
      selectedPacientes: [],
      titulo: '',
      data_inicio: format(currentDate, "yyyy-MM-dd'T'HH:mm"),
      data_fim: format(new Date(currentDate.getTime() + config.duracao_padrao * 60000), "yyyy-MM-dd'T'HH:mm"),
      tipo_atendimento: 'retorno',
    });
  };

  if (loading) return <AgendaEsqueleto />;

  // Falha ao carregar (rede/servidor): não mostrar um dia "vazio" — oferecer retry.
  if (erro && agendamentos.length === 0) return (
    <AppLayout>
      <div className="container py-16 text-center text-muted-foreground">
        <CalendarDays className="h-12 w-12 mx-auto mb-3 opacity-30" />
        <p className="font-medium">Não consegui carregar a agenda</p>
        <p className="text-sm mt-1">Verifique sua conexão e tente de novo.</p>
        <Button variant="outline" className="mt-4" onClick={() => refresh()}>Tentar de novo</Button>
      </div>
    </AppLayout>
  );

  const agoraDoExpediente = new Date();
  const pendentesHoje = agendamentos.filter(ag =>
    ag.paciente_id &&
    isToday(parseISO(ag.data_inicio)) &&
    (ag.status === 'confirmado' || ag.status === 'pendente') &&
    parseISO(ag.data_fim) <= agoraDoExpediente,
  ).length;

  const atalhosDaFolha: AtalhoDaFolha[] = [
    { chave: 'vagas', rotulo: 'Vagas', icone: <CalendarSearch className="h-5 w-5" />, aoEscolher: () => setVagasAberto(true) },
    { chave: 'lista-de-espera', rotulo: 'Lista de espera', icone: <Users className="h-5 w-5" />, selo: listaDeEspera.length, corDoSelo: 'ambar', aoEscolher: () => setListaDeEsperaAberta(true) },
    { chave: 'sala-de-espera', rotulo: 'Sala de espera', icone: <DoorOpen className="h-5 w-5" />, selo: naSalaDeEspera.length, corDoSelo: 'verde', aoEscolher: () => setSalaDeEsperaAberta(true) },
    { chave: 'fechar-expediente', rotulo: 'Fechar expediente', icone: <ClipboardCheck className="h-5 w-5" />, selo: pendentesHoje, corDoSelo: 'ambar', aoEscolher: () => setShowFechaExpediente(true) },
    { chave: 'turma', rotulo: 'Turma', icone: <Users className="h-5 w-5" />, aoEscolher: abrirTurma },
    { chave: 'bloqueios', rotulo: 'Férias e bloqueios', icone: <Lock className="h-5 w-5" />, aoEscolher: () => setShowBloqueioLote(true) },
  ];
  if (papelNaClinica === 'dono' || papelNaClinica === 'recepcao') {
    atalhosDaFolha.push({ chave: 'agenda-da-clinica', rotulo: 'Agenda da clínica', icone: <Users className="h-5 w-5" />, aoEscolher: () => navigate('/agenda-clinica') });
  }

  return (
    <AppLayout>
      <PuxarParaAtualizar aoAtualizar={refresh} />
      <AvisoToqueLongo ref={avisoToqueLongoRef} />
      {dragging && avisoDoArraste && (
        <div
          aria-hidden="true"
          data-testid="aviso-do-arraste"
          className={cn(
            'pointer-events-none fixed z-[70] -translate-x-1/2 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold text-white shadow-lg',
            avisoDoArraste.lotado ? 'bg-destructive' : 'bg-primary',
          )}
          style={{
            left: Math.min(Math.max(dragging.startX + dragDelta.dx, 90), window.innerWidth - 90),
            top: Math.max(8, dragging.startY + dragDelta.dy - 76),
          }}
        >
          {avisoDoArraste.lotado
            ? `Horário lotado · máx. ${config.vagas_por_horario}`
            : `${format(avisoDoArraste.newStart, "dd/MM 'às' HH:mm")} – ${format(avisoDoArraste.newEnd, 'HH:mm')}`}
        </div>
      )}
      <div className="flex flex-col h-screen overflow-hidden">
        {/* Top toolbar */}
        {/* No celular os grupos viram linhas (setas + Agendar, data, Dia/Semana/Mês, atalhos); do tablet para cima segue a barra de uma linha. */}
        <div className="border-b bg-card px-4 py-3 flex flex-wrap items-center gap-x-2 gap-y-3 md:gap-3 justify-between shrink-0">
          <div className="contents md:flex md:items-center md:gap-2">
            <div className={cn('flex items-center md:contents', dataNaLinha ? 'gap-1' : 'gap-2')}>
              <Button variant="outline" size="icon" className="h-10 w-10 md:h-8 md:w-8" aria-label="Anterior" title="Anterior" onClick={navPrev}><ChevronLeft className="h-4 w-4" /></Button>
              <Button variant="ghost" size="sm" className={cn('h-10 text-sm md:h-8 md:text-xs', dataNaLinha && 'w-[46px] px-0')} onClick={() => setCurrentDate(new Date())}>Hoje</Button>
              <Button variant="outline" size="icon" className="h-10 w-10 md:h-8 md:w-8" aria-label="Próximo" title="Próximo" onClick={navNext}><ChevronRight className="h-4 w-4" /></Button>
            </div>
            {toqueGrosso && viewMode !== 'controle' ? (
              <Popover open={calAberto} onOpenChange={setCalAberto}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-label={`${headerLabel()}. Abrir calendário`}
                    className={cn(
                      '-my-1 flex items-center py-1 text-left font-bold',
                      dataNaLinha
                        ? 'order-1 min-w-0 flex-1 basis-0 gap-1 text-[17px]'
                        : 'order-2 basis-full gap-1.5 text-lg md:order-none md:basis-auto md:ml-1 md:text-sm md:font-semibold',
                    )}
                  >
                    <span className={cn('first-letter:uppercase', dataNaLinha && 'min-w-0 truncate')}>{dataNaLinha ? headerLabelCurto() : headerLabel()}</span>
                    <ChevronDown className={cn('shrink-0 text-muted-foreground transition-transform', dataNaLinha ? 'h-4 w-4' : 'h-5 w-5', calAberto && 'rotate-180')} aria-hidden="true" />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" collisionPadding={12} className="w-[min(22rem,calc(100vw-1.5rem))] p-3">
                  <MiniCalendar
                    toque
                    current={currentDate}
                    selected={currentDate}
                    onChange={(d) => { setCurrentDate(d); setCalAberto(false); }}
                    agendamentos={agendamentos}
                  />
                </PopoverContent>
              </Popover>
            ) : (
              <span
                className={cn(
                  'font-bold first-letter:uppercase',
                  dataNaLinha
                    ? 'order-1 min-w-0 flex-1 basis-0 truncate text-[17px]'
                    : 'order-2 basis-full text-lg md:order-none md:basis-auto md:ml-1 md:text-sm md:font-semibold',
                )}
              >
                {dataNaLinha ? headerLabelCurto() : headerLabel()}
              </span>
            )}
            <AtalhoAgendaClinica className="hidden md:inline-flex h-8 text-xs" />
            <AtalhoAssistente className="hidden md:inline-flex h-8 text-xs" />
          </div>
          <div className="contents md:flex md:flex-wrap md:items-center md:gap-2">
            <div className="order-3 basis-full flex items-center gap-2 md:order-none md:basis-auto md:contents">
              <div className="flex min-w-0 flex-1 gap-0.5 rounded-xl bg-muted/50 p-0.5 text-sm md:flex-none md:text-xs">
                {(['dia', 'semana', 'mes', 'controle'] as ViewMode[]).map(v => (
                  <button key={v} onClick={() => setViewMode(v)}
                    className={cn('flex-1 md:flex-none px-2.5 md:px-3 py-2 md:py-1.5 rounded-lg font-medium transition-all capitalize text-center',
                      viewMode === v ? 'bg-background text-foreground shadow-sm ring-1 ring-border/40' : 'text-muted-foreground hover:text-foreground')}>
                    {v === 'dia' ? 'Dia' : v === 'semana' ? 'Semana' : v === 'mes' ? 'Mês' : 'Controle'}
                  </button>
                ))}
              </div>
              {celular && (
                <Button
                  variant="outline"
                  size="icon"
                  className="relative h-10 w-10 shrink-0"
                  aria-label={pendentesHoje > 0 ? `Atalhos da agenda. ${pendentesHoje} para fechar expediente` : 'Atalhos da agenda'}
                  onClick={() => setFolhaDeAtalhosAberta(true)}
                >
                  <MoreHorizontal className="h-5 w-5" />
                  {pendentesHoje > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white" aria-hidden="true">
                      {pendentesHoje}
                    </span>
                  )}
                </Button>
              )}
            </div>
            <Button
              size="sm"
              aria-label={dataNaLinha ? 'Agendar' : undefined}
              className={cn(
                'order-1 ml-auto md:order-none md:ml-0 bg-primary text-primary-foreground gap-1 h-10 md:h-9 px-3 rounded-xl shadow-md text-sm',
                dataNaLinha && 'order-2 ml-0 w-10 shrink-0 px-0',
              )}
              onClick={() => openNew()}
            >
              <Plus className="h-4 w-4" /> {!dataNaLinha && <span>Agendar</span>}
            </Button>
            <div className={cn('order-4 w-[calc(100%+2rem)] flex gap-2 overflow-x-auto scrollbar-none -mx-4 px-4 pt-2 -mt-2 pb-0.5 [&>*]:shrink-0 sm:w-full sm:flex-wrap sm:overflow-visible sm:mx-0 sm:px-0 md:order-none md:contents', celular && 'hidden')}>
            <EncontrarVagas
              aberto={vagasAberto}
              onAbertoChange={setVagasAberto}
              agendamentos={agendamentos as any}
              pacientes={pacientes as any}
              config={config as any}
              equipe={equipe}
              onAgendar={(inicio, membroId) => openNew(inicio, membroId)}
              onAbrir={(ag) => openEdit(ag as any)}
            />
            <Suspense fallback={null}>
              <ListaEspera aberto={listaDeEsperaAberta} onAbertoChange={setListaDeEsperaAberta} />
              <SalaEsperaVirtual aberto={salaDeEsperaAberta} onAbertoChange={setSalaDeEsperaAberta} />
            </Suspense>
            {/* Botão Fechar Expediente */}
            <Button
              variant="outline"
              size="sm"
              className={cn(
                'h-10 md:h-9 gap-1.5 rounded-full md:rounded-md text-sm md:text-xs relative',
                pendentesHoje > 0 && 'border-amber-400 text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950/30',
              )}
              onClick={() => setShowFechaExpediente(true)}
              title="Fechar expediente — confirmar atendimentos do dia"
            >
              <ClipboardCheck className="h-4 w-4 md:h-3.5 md:w-3.5" />
              <span>Fechar expediente</span>
              {pendentesHoje > 0 && (
                <span className="absolute -top-1.5 -right-1.5 h-4 w-4 rounded-full bg-amber-500 text-white text-[9px] font-bold flex items-center justify-center">
                  {pendentesHoje}
                </span>
              )}
            </Button>
            <Button variant="outline" size="sm" className="md:hidden h-10 gap-1.5 rounded-full text-sm" onClick={abrirTurma}>
              <Users className="h-4 w-4" /> Turma
            </Button>
            <Button variant="outline" size="sm" className="md:hidden h-10 gap-1.5 rounded-full text-sm" onClick={() => setShowBloqueioLote(true)}>
              <Lock className="h-4 w-4" /> Férias e bloqueios
            </Button>
            <AtalhoAgendaClinica className="md:hidden h-10 rounded-full text-sm" />
            </div>
            {/* Ações menos frequentes no menu ⋯ (topo mais limpo); no celular viram atalhos na tira acima */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" className="hidden md:inline-flex h-9 w-9" aria-label="Mais ações">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onClick={abrirTurma}>
                  <Users className="h-4 w-4 mr-2 text-primary" /> Turma (múltiplos alunos)
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setShowBloqueioLote(true)}>
                  <Lock className="h-4 w-4 mr-2" /> Férias / bloqueio de dias
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {celular && (
          <FolhaAtalhosAgenda aberta={folhaDeAtalhosAberta} aoMudar={setFolhaDeAtalhosAberta} atalhos={atalhosDaFolha} />
        )}

        {/* Painel de agendamentos pendentes */}
        {pendentes.length > 0 && (
          <>
          <BarraDePendentes
            pendentes={pendentes.map(ag => {
              const pac = pacientes.find(p => p.id === ag.paciente_id);
              const inicio = parseISO(ag.data_inicio);
              return {
                id: ag.id,
                nome: pac ? `${pac.nome} ${pac.sobrenome}` : ag.titulo || 'Auto-agendamento',
                hora: format(inicio, 'HH:mm'),
                quando: format(inicio, "EEEE, d 'de' MMM 'às' HH:mm", { locale: ptBR }),
                ponto: ag.paciente_id ? <MyIDFreshnessDot info={getFreshnessInfo(myidFreshnessMap, ag.paciente_id)} size="sm" /> : undefined,
              };
            })}
            ocupadoId={pendenteBusy}
            onConfirmar={(id) => runPendente(id, handleConfirmar)}
            onConfirmarWhatsApp={(id) => runPendente(id, handleConfirmarWhatsApp)}
            onRecusar={(id) => runPendente(id, handleRecusar)}
          />
          <div className="hidden sm:block border-b bg-amber-50 dark:bg-amber-950/30 px-4 py-3 shrink-0">
            <div className="flex items-center gap-2 mb-2">
              <AlertCircle className="h-4 w-4 text-amber-600" />
              <span className="text-sm font-bold text-amber-800 dark:text-amber-200">
                {pendentes.length} agendamento{pendentes.length > 1 ? 's' : ''} pendente{pendentes.length > 1 ? 's' : ''}
              </span>
            </div>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {pendentes.map(ag => {
                const pac = pacientes.find(p => p.id === ag.paciente_id);
                const dataInicio = parseISO(ag.data_inicio);
                return (
                  <div key={ag.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white dark:bg-card rounded-lg border border-amber-200 dark:border-amber-800 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-foreground truncate flex items-center gap-1.5">
                        {ag.paciente_id && (
                          <MyIDFreshnessDot info={getFreshnessInfo(myidFreshnessMap, ag.paciente_id)} size="sm" />
                        )}
                        {pac ? `${pac.nome} ${pac.sobrenome}` : ag.titulo || 'Auto-agendamento'}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {format(dataInicio, "EEEE, d 'de' MMM 'às' HH:mm", { locale: ptBR })}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                      <Button size="sm" variant="outline" disabled={pendenteBusy === ag.id} className="h-8 text-xs border-red-300 text-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => runPendente(ag.id, handleRecusar)}>
                        <X className="h-3 w-3 mr-1" /> Recusar
                      </Button>
                      <Button size="sm" variant="outline" disabled={pendenteBusy === ag.id} className="h-8 text-xs" onClick={() => runPendente(ag.id, handleConfirmar)}>
                        <CheckCircle2 className="h-3 w-3 mr-1" /> Confirmar
                      </Button>
                      <Button size="sm" disabled={pendenteBusy === ag.id} className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white" onClick={() => runPendente(ag.id, handleConfirmarWhatsApp)} title="Confirma e abre WhatsApp com mensagem pronta">
                        <MessageCircle className="h-3 w-3 mr-1" /> Confirmar + WhatsApp
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          </>
        )}

        {/* Lembrete de encerramento do expediente — abre o drawer */}
        <LembreteEncerramento
          agendamentos={agendamentos}
          pacientes={pacientes}
          config={config}
          onMarcarConcluido={(id) => {
            const ag = agendamentos.find(a => a.id === id);
            if (ag) handleSessaoStatus(ag, 'atendido');
          }}
          onMarcarFaltou={(id) => {
            const ag = agendamentos.find(a => a.id === id);
            if (ag) handleSessaoStatus(ag, 'faltou');
          }}
          onAddWalkIn={handleAddWalkIn}
          onOpenDrawer={() => setShowFechaExpediente(true)}
        />

        {/* Drawer de controle de encerramento do expediente — monta só quando aberto */}
        {showFechaExpediente && (
          <Suspense fallback={null}>
            <FechaExpedienteDrawer
              open={showFechaExpediente}
              onClose={() => setShowFechaExpediente(false)}
              agendamentos={agendamentos}
              pacientes={pacientes}
              duracaoPadrao={config.duracao_padrao}
              onSessaoStatus={(ag, status) => handleSessaoStatus(ag, status)}
              onAddWalkIn={handleAddWalkInComHorario}
            />
          </Suspense>
        )}

        <div className="flex flex-1 overflow-hidden">
          {/* Left: mini calendar + stats */}
          <div className="hidden lg:flex flex-col w-56 shrink-0 border-r bg-background overflow-y-auto p-3 gap-3">
            <MiniCalendar
              current={currentDate}
              selected={currentDate}
              onChange={(d) => { setCurrentDate(d); setViewMode('dia'); }}
              agendamentos={agendamentos}
            />

            {/* Proxima Sessão Widget */}
            {proximaSessao && (
              <div className="clinical-card !p-0 border-l-4 border-l-primary bg-gradient-to-br from-card to-primary/5 shadow-md animate-pulse-subtle">
                <div className="p-3">
                  <div className="flex justify-between items-center mb-2">
                    <Badge variant="outline" className="text-[9px] font-bold uppercase tracking-wider bg-primary/10 text-primary border-none">Próxima Sessão</Badge>
                    <span className="text-[10px] font-black text-primary">{tempoAteProxima}</span>
                  </div>
                  <div className="flex items-center gap-2 mb-3">
                    <div className="h-8 w-8 rounded-full bg-primary flex items-center justify-center text-white font-bold text-xs ring-2 ring-background">
                      {proximaSessao.pacientes?.nome?.[0]}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate leading-tight">{proximaSessao.pacientes ? `${proximaSessao.pacientes.nome} ${proximaSessao.pacientes.sobrenome}` : proximaSessao.titulo}</div>
                      <div className="text-[10px] text-muted-foreground">{format(parseISO(proximaSessao.data_inicio), 'HH:mm')} • {proximaSessao.tipo_atendimento ? TIPO_LABELS[proximaSessao.tipo_atendimento] : 'Sessão'}</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Button size="sm" variant="outline" className="h-7 text-[10px] gap-1 px-2 border-emerald-200 text-emerald-700 bg-emerald-50 hover:bg-emerald-100"
                      onClick={() => {
                        if (proximaSessao.pacientes?.telefone) {
                          const digits = proximaSessao.pacientes.telefone.replace(/\D/g, '');
                          // Não duplicar o DDI: só prefixa 55 se o número não vier com país.
                          const tel = digits.startsWith('55') ? digits : `55${digits}`;
                          const msg = encodeURIComponent(`Olá ${proximaSessao.pacientes.nome}, tudo bem? Estou aguardando você para nossa sessão hoje às ${format(parseISO(proximaSessao.data_inicio), 'HH:mm')}. Até já!`);
                          window.open(`https://wa.me/${tel}?text=${msg}`, '_blank');
                        }
                      }}>
                      <MessageCircle className="h-3 w-3" /> WhatsApp
                    </Button>
                    <Button size="sm" className="h-7 text-[10px] gap-1 px-2 bg-primary text-white"
                      onClick={() => {
                        if (proximaSessao.paciente_id) {
                          window.location.href = `/pacientes/${proximaSessao.paciente_id}?service=metodo_identidade`;
                        }
                      }}>
                      <Users className="h-3 w-3" /> Perfil
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* Today stats */}
            <div className="clinical-card p-3 space-y-2">
              <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Hoje</div>
              <div className="grid grid-cols-2 gap-2">
                <div className="text-center">
                  <div className="text-xl font-black text-primary">{statsToday.length}</div>
                  <div className="text-[10px] text-muted-foreground">Total</div>
                </div>
                <div className="text-center">
                  <div className="text-xl font-black text-emerald-600">{statsToday.filter(a => a.status === 'confirmado').length}</div>
                  <div className="text-[10px] text-muted-foreground">Confirmados</div>
                </div>
              </div>
            </div>

            {/* Legend */}
            <div className="clinical-card p-3">
              <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Legenda</div>
              <div className="space-y-1.5">
                {Object.entries(STATUS_CONFIG).map(([k, v]) => (
                  <div key={k} className="flex items-center gap-2 text-xs">
                    <div className={cn('h-3 w-3 rounded border', v.bg, v.border)} />
                    <span className="text-muted-foreground">{v.label}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Equipe legend */}
            {equipe.length > 0 && (
              <div className="clinical-card p-3">
                <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Equipe</div>
                <div className="space-y-1.5">
                  {equipe.filter(m => m.ativo).map(m => (
                    <div key={m.id} className="flex items-center gap-2 text-xs">
                      <div className="h-3 w-3 rounded-full" style={{ backgroundColor: m.cor }} />
                      <span className="text-muted-foreground">{m.nome}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: calendar grid or controle view */}
          {viewMode === 'controle' ? (
            <div className="flex-1 overflow-auto p-4">
              <Suspense fallback={<div className="flex items-center justify-center h-40"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>}>
                <ControleAtendimento embedded />
              </Suspense>
            </div>
          ) : (
          <div className="flex-1 overflow-auto [@media(pointer:coarse)]:touch-pan-y [@media(pointer:coarse)]:touch-pinch-zoom" ref={gridRef}>

            {/* ===== MONTH VIEW ===== */}
            {viewMode === 'mes' && (() => {
              const monthDays = days;
              const weekRows: Date[][] = [];
              for (let i = 0; i < monthDays.length; i += 7) weekRows.push(monthDays.slice(i, i + 7));
              return (
                <div className="sm:min-w-[400px]">
                  {/* Day-of-week header */}
                  <div className="grid grid-cols-7 border-b sticky top-0 bg-card/95 backdrop-blur z-10">
                    {['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map(d => (
                      <div key={d} className="text-[11px] font-semibold text-muted-foreground text-center py-2 border-r last:border-r-0">{d}</div>
                    ))}
                  </div>
                  {weekRows.map((week, wi) => (
                    <div key={wi} className="grid grid-cols-7 border-b" style={{ minHeight: 110 }}>
                      {week.map((day, di) => {
                        const dayAgs = getAgForDay(day);
                        const inMonth = isSameMonth(day, currentDate);
                        const active = isToday(day);
                        return (
                          <div
                            key={di}
                            className={cn(
                              'border-r last:border-r-0 p-1.5 cursor-pointer hover:bg-accent/10 transition-colors',
                              !inMonth && 'opacity-40',
                              active && 'bg-primary/5',
                            )}
                            onClick={() => { setCurrentDate(day); setViewMode('dia'); }}
                          >
                            <div className={cn(
                              'text-xs font-bold w-6 h-6 flex items-center justify-center rounded-full mb-1',
                              active ? 'bg-primary text-primary-foreground' : 'text-foreground',
                            )}>
                              {format(day, 'd')}
                            </div>
                            <div className="space-y-0.5">
                              {dayAgs.slice(0, 3).map(ag => {
                                const sc = STATUS_CONFIG[ag.status] || STATUS_CONFIG.confirmado;
                                const pac = ag.pacientes;
                                const label = ag.titulo
                                  || (pac ? `${pac.nome} ${pac.sobrenome}` : null)
                                  || 'Agendamento';
                                return (
                                  <div
                                    key={ag.id}
                                    onClick={e => { e.stopPropagation(); openEdit(ag); }}
                                    className={cn('text-[10px] font-semibold px-1 py-0.5 rounded truncate border-l-2', sc.bg, sc.border, sc.text)}
                                  >
                                    {format(parseISO(ag.data_inicio), 'HH:mm')} {label}
                                  </div>
                                );
                              })}
                              {dayAgs.length > 3 && (
                                <div className="text-[10px] text-muted-foreground pl-1">+{dayAgs.length - 3} mais</div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              );
            })()}

            {/* ===== DAY / WEEK VIEW ===== */}
            {viewMode !== 'mes' && (
              <div className="sm:min-w-[400px] relative" style={{ display: 'grid', gridTemplateColumns: `48px repeat(${days.length}, 1fr)` }}>
                {/* Day headers */}
                {!semCabecalhoDoDia && <div ref={headerRef} className="border-b border-r bg-card sticky top-0 z-30" />}
                {!semCabecalhoDoDia && days.map(day => (
                  <div
                    key={day.toISOString()}
                    onClick={() => { if (viewMode === 'semana') { setCurrentDate(day); setViewMode('dia'); } }}
                    className={cn(
                      'border-b border-r text-center py-2 sticky top-0 z-30 bg-card/95 backdrop-blur',
                      viewMode === 'semana' && 'cursor-pointer hover:bg-accent/20 transition-colors',
                      isToday(day) ? 'bg-primary/5' : ''
                    )}
                  >
                    <div className={cn('text-[10px] font-semibold uppercase text-muted-foreground', isToday(day) && 'text-primary')}>
                      {viewMode === 'semana' ? (
                        <>
                          <span className="sm:hidden">{format(day, 'EEE', { locale: ptBR }).slice(0, 3)}</span>
                          <span className="hidden sm:inline">{format(day, 'EEE', { locale: ptBR })}</span>
                        </>
                      ) : format(day, 'EEE', { locale: ptBR })}
                    </div>
                    <div className={cn(
                      'text-base font-black mx-auto mt-0.5 w-8 h-8 flex items-center justify-center rounded-full',
                      isToday(day) ? 'bg-primary text-primary-foreground' : 'text-foreground'
                    )}>
                      {format(day, 'd')}
                    </div>
                  </div>
                ))}

                {/* Slot rows - grid background */}
                {slots.map((slot, si) => (
                  <React.Fragment key={`slot-${si}`}>
                    {/* Time label — segurar aqui também cria no horário (long-press) */}
                    <div
                      className="border-b border-r text-right pr-2 text-[10px] text-muted-foreground bg-background sticky left-0 cursor-pointer"
                      style={{ height: SLOT_HEIGHT, paddingTop: 6 }}
                      onPointerDown={(e) => handleCellPressStart(e, setMinutes(setHours(new Date(days[0]), slot.hour), slot.minute))}
                      onPointerMove={handleCellPressMove}
                      onPointerUp={handleCellPressEnd}
                      onPointerCancel={handleCellPressEnd}
                      onPointerLeave={handleCellPressEnd}
                      onClick={() => { if (!cellPointerIsTouchRef.current) openNew(setMinutes(setHours(new Date(days[0]), slot.hour), slot.minute)); }}
                    >
                      {slot.label}
                    </div>

                    {/* Day cells - background only */}
                    {days.map((day, di) => {
                      const slotStart = setMinutes(setHours(new Date(day), slot.hour), slot.minute);

                      // Current time indicator
                      const slotMinStart = slot.hour * 60 + slot.minute;
                      const slotMinEnd = slotMinStart + SLOT_MINUTES;
                      const showNowLine = isToday(day) && nowMinutes >= slotMinStart && nowMinutes < slotMinEnd;
                      const nowLineTop = ((nowMinutes - slotMinStart) / SLOT_MINUTES) * SLOT_HEIGHT;

                      return (
                        <div
                          key={`cell-${si}-${di}`}
                          className="border-b border-r relative cursor-pointer hover:bg-accent/10 transition-colors group"
                          style={{ height: SLOT_HEIGHT }}
                          onPointerDown={(e) => handleCellPressStart(e, slotStart)}
                          onPointerMove={handleCellPressMove}
                          onPointerUp={handleCellPressEnd}
                          onPointerCancel={handleCellPressEnd}
                          onPointerLeave={handleCellPressEnd}
                          onClick={() => { if (!cellPointerIsTouchRef.current) openNew(slotStart); }}
                        >
                          {showNowLine && (
                            <div className="absolute left-0 right-0 z-20 pointer-events-none" style={{ top: nowLineTop }}>
                              <div className="flex items-center">
                                <div className="h-2.5 w-2.5 rounded-full bg-destructive shrink-0 -ml-1.5" />
                                <div className="flex-1 h-px bg-destructive" />
                              </div>
                            </div>
                          )}
                          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                            <Plus className="h-3 w-3 text-muted-foreground/50" />
                          </div>
                        </div>
                      );
                    })}
                  </React.Fragment>
                ))}

                {/* Appointments overlay - positioned absolutely per day column */}
                {/* We use a second grid layer on top for absolute positioning */}
                <div
                  className="pointer-events-none"
                  style={{
                    display: 'grid',
                    gridTemplateColumns: `48px repeat(${days.length}, 1fr)`,
                    position: 'absolute',
                    top: 0, left: 0, right: 0,
                    // offset by header height
                    marginTop: semCabecalhoDoDia ? 0 : `${headerHeight}px`,
                  }}
                >
                  {/* Empty time-label column */}
                  <div />
                  {days.map((day, di) => {
                    const dayAgs = getAgForDay(day);
                    const totalHeight = slots.length * SLOT_HEIGHT;
                    // Uma "turma" é um conjunto de agendamentos NO MESMO HORÁRIO de início
                    // (ex.: 8 alunos às 09:00). NÃO é uma cadeia de sessões consecutivas que
                    // apenas se encostam no tempo. Antes, o agrupamento usava sobreposição
                    // transitiva (09:00↔09:30↔10:00↔10:30↔11:00), então uma manhã cheia de
                    // atendimentos de 1h colapsava num único cartão rotulado pelo mais cedo —
                    // e quem era das 10h/11h aparecia "caindo" nas 9h. Agrupamos por horário
                    // de início: só vira cartão de turma quando 4+ começam no MESMO horário.
                    const STACK_THRESHOLD = 4;
                    const activeAgs = dayAgs.filter(ag => ag.status !== 'cancelado');

                    const porHorarioInicio = new Map<string, Agendamento[]>();
                    activeAgs.forEach(ag => {
                      const key = parseISO(ag.data_inicio).toISOString();
                      const arr = porHorarioInicio.get(key);
                      if (arr) arr.push(ag); else porHorarioInicio.set(key, [ag]);
                    });

                    const denseGroups: Map<string, Agendamento[]> = new Map();
                    const normalAgs: Agendamento[] = [];
                    porHorarioInicio.forEach((grupo, key) => {
                      if (grupo.length >= STACK_THRESHOLD) denseGroups.set(key, grupo);
                      else normalAgs.push(...grupo);
                    });

                    // Turma entra na divisão como UM bloco (id turma:<horário>), então os
                    // atendimentos no mesmo intervalo ficam ao lado dela, não por baixo.
                    const overlapLayout = getOverlapLayout([
                      ...normalAgs.map(ag => ({ id: ag.id, inicio: parseISO(ag.data_inicio).getTime(), fim: parseISO(ag.data_fim).getTime() })),
                      ...Array.from(denseGroups.entries()).map(([key, g]) => {
                        const ini = Math.min(...g.map(x => parseISO(x.data_inicio).getTime()));
                        const fim = Math.max(...g.map(x => parseISO(x.data_fim).getTime()));
                        return { id: `turma:${key}`, inicio: ini, fim };
                      }),
                    ]);

                    return (
                      <div key={`overlay-${di}`} className="relative pointer-events-none" style={{ height: totalHeight, overflow: 'hidden' }}>
                        {dragging && avisoDoArraste && avisoDoArraste.newDayIndex === di && (
                          <div
                            data-testid="destino-do-arraste"
                            className={cn(
                              'absolute inset-x-0 z-[5] border-y-2',
                              avisoDoArraste.lotado ? 'border-destructive bg-destructive/15' : 'border-primary bg-primary/15',
                            )}
                            style={{
                              top: ((avisoDoArraste.newStartMin - startHour * 60) / SLOT_MINUTES) * SLOT_HEIGHT,
                              height: (dragging.durationMin / SLOT_MINUTES) * SLOT_HEIGHT,
                            }}
                          />
                        )}
                        {/* Normal appointments (1-3 overlap) — side-by-side columns */}
                        {normalAgs.map(ag => {
                          const pos = getAgPos(ag);
                          const membro = equipe.find(m => m.id === (ag as any).membro_equipe_id);
                          const memberColor = membro ? {
                            backgroundColor: membro.cor + '18',
                            borderColor: membro.cor + '60',
                            color: membro.cor,
                            borderLeftColor: membro.cor,
                          } : (ag.paciente_id ? getPatientColor(ag.paciente_id) : null);
                          const layout = overlapLayout[ag.id] || { col: 0, span: 1, totalCols: 1 };
                          const colWidth = 100 / layout.totalCols;
                          const leftPct = layout.col * colWidth;
                          // Cartão estreito (menos de ~1/3 da largura): mostra só o essencial.
                          const larguraFrac = layout.span / layout.totalCols;
                          const estreito = larguraFrac < 0.34;
                          const nomeCompleto = ag.titulo
                            || (ag.pacientes ? `${ag.pacientes.nome} ${ag.pacientes.sobrenome}` : null)
                            || (ag.paciente_id ? (() => { const p = pacientes.find(x => x.id === ag.paciente_id); return p ? `${p.nome} ${p.sobrenome}` : null; })() : null)
                            || 'Agendamento';
                          const primeiroNome = (ag.pacientes?.nome || nomeCompleto).split(' ')[0];
                          const isDraggingThis = dragging?.ag.id === ag.id;
                          const sc = STATUS_CONFIG[ag.status] || STATUS_CONFIG.confirmado;
                          const faltaRegistrar = ag.status === 'confirmado' && parseISO(ag.data_fim) < new Date();
                          let etiquetaToque: string | null = null;
                          if (faltaRegistrar) etiquetaToque = estreito ? 'Registrar' : 'Falta registrar';
                          else if (ag.status === 'concluido') etiquetaToque = 'Atendido';
                          else if (ag.status === 'faltou') etiquetaToque = 'Faltou';

                          return (
                            <div
                              key={ag.id}
                              onClick={e => { if (!dragging && !justDraggedRef.current) { e.stopPropagation(); openEdit(ag); } }}
                              onMouseDown={e => { e.stopPropagation(); handleDragStart(e, ag, di); }}
                              onTouchStart={e => { e.stopPropagation(); handleDragStart(e, ag, di); }}
                              data-sem-puxar
                              className={cn(
                                'toque absolute rounded-md border border-l-[3px] overflow-hidden cursor-grab select-none pointer-events-auto',
                                estreito ? 'px-1 py-0.5' : 'px-2 py-1',
                                'hover:brightness-[0.98] hover:shadow-sm transition-all z-10',
                                isDraggingThis && 'opacity-50 shadow-lg ring-2 ring-primary/40 cursor-grabbing',
                                aguardandoLongPress === ag.id && !isDraggingThis && 'ring-2 ring-primary/50 scale-[1.02] shadow-md transition-transform',
                                !memberColor && (sc.bg + ' ' + sc.border + ' ' + sc.text)
                              )}
                              style={{
                                top: pos.top,
                                // 2px de respiro: cartões seguidos (15h e 16h) não grudam.
                                height: Math.max(pos.height - 2, 26),
                                left: `${leftPct}%`,
                                width: `calc(${colWidth * layout.span}% - 2px)`,
                                ...(memberColor ? {
                                  backgroundColor: memberColor.backgroundColor,
                                  borderColor: memberColor.borderColor,
                                  color: memberColor.color,
                                  borderLeftColor: memberColor.borderLeftColor,
                                } : {}),
                                ...(isDraggingThis ? { transform: `translate(${dragDelta.dx}px, ${dragDelta.dy}px)`, zIndex: 50, transition: 'none' } : {}),
                              }}
                            >
                              {estreito ? (
                                // Estreito: nome em cima, horário embaixo — sem ícones que
                                // comiam o espaço (antes aparecia só "0" ou nada).
                                <div className="leading-tight">
                                  <div className="text-[10px] font-semibold truncate">{primeiroNome}</div>
                                  {pos.height > 30 && (
                                    <div className="text-[9px] opacity-75 tabular-nums">{format(parseISO(ag.data_inicio), 'HH:mm')}</div>
                                  )}
                                </div>
                              ) : (
                                <div className="flex items-center gap-0.5 text-[10px] font-medium truncate tracking-tight">
                                  {ag.recorrencia_grupo_id && <Repeat className="h-2.5 w-2.5 shrink-0 opacity-60" />}
                                  {sc.icon}
                                  {ag.paciente_id && (
                                    <MyIDFreshnessDot info={getFreshnessInfo(myidFreshnessMap, ag.paciente_id)} />
                                  )}
                                  <span className="truncate">
                                    {format(parseISO(ag.data_inicio), 'HH:mm')}{' '}
                                    {larguraFrac < 0.5 ? primeiroNome : nomeCompleto}
                                  </span>
                                </div>
                              )}
                              {pos.height > 40 && !estreito && (
                                <div className="text-[10px] opacity-80 truncate mt-0.5">
                                  {ag.tipo_atendimento ? TIPO_LABELS[ag.tipo_atendimento] : ''}
                                </div>
                              )}
                              {/* Em tela de toque os mini botões saem: a janela do atendimento já tem Atendido, Faltou e Pagar em botões grandes. */}
                              {pos.height > 55 && ag.status === 'confirmado' && parseISO(ag.data_fim) < new Date() && (
                                <div className="flex gap-0.5 mt-0.5 [@media(pointer:coarse)]:hidden">
                                  <button title="Atendido" className="text-[8px] h-5 w-5 flex items-center justify-center rounded bg-emerald-500 text-white hover:bg-emerald-600 transition-colors font-bold shadow-sm" onClick={(e) => { e.stopPropagation(); handleSessaoStatus(ag, 'atendido'); }}><CheckCircle2 className="h-3 w-3" /></button>
                                  <button title="Faltou" className="text-[8px] h-5 w-5 flex items-center justify-center rounded bg-orange-500 text-white hover:bg-orange-600 transition-colors font-bold shadow-sm" onClick={(e) => { e.stopPropagation(); handleSessaoStatus(ag, 'faltou'); }}><X className="h-3 w-3" /></button>
                                  <button title="Pagar" className="text-[8px] h-5 w-5 flex items-center justify-center rounded bg-amber-500 text-white hover:bg-amber-600 transition-colors font-bold shadow-sm" onClick={(e) => { e.stopPropagation(); setPaymentModal({ open: true, patientId: ag.paciente_id || '', agendamentoId: ag.id, valor: '0', data: format(new Date(), 'yyyy-MM-dd') }); }}><DollarSign className="h-3 w-3" /></button>
                                </div>
                              )}
                              {viewMode === 'dia' && etiquetaToque && pos.height > 40 && (
                                <span className={cn(
                                  'mt-0.5 inline-block rounded-full px-2 text-[10px] font-bold leading-4 [@media(pointer:fine)]:hidden',
                                  faltaRegistrar && 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200',
                                  !faltaRegistrar && ag.status === 'concluido' && 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200',
                                  !faltaRegistrar && ag.status === 'faltou' && 'bg-orange-100 text-orange-800 dark:bg-orange-900/50 dark:text-orange-200',
                                )}>{etiquetaToque}</span>
                              )}
                              {viewMode !== 'dia' && faltaRegistrar && (
                                <span
                                  title="Falta registrar"
                                  aria-label="Falta registrar"
                                  className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-amber-500 [@media(pointer:fine)]:hidden"
                                />
                              )}
                            </div>
                          );
                        })}

                        {/* Cartão Turma — grid de avatares com presença em lote */}
                        {Array.from(denseGroups.entries()).map(([turmaKey, group], gi) => {
                          const sorted = [...group].sort((a, b) => parseISO(a.data_inicio).getTime() - parseISO(b.data_inicio).getTime());
                          const earliest = sorted[0];
                          const pos = getAgPos(earliest);
                          const isExpanded = expandedSlots.has(`${di}-${gi}`);
                          const lt = overlapLayout[`turma:${turmaKey}`] || { col: 0, span: 1, totalCols: 1 };
                          const ltCol = 100 / lt.totalCols;

                          // Detecta nome da turma — se todos compartilham o mesmo título
                          const titulos = [...new Set(sorted.map(ag => ag.titulo).filter(Boolean))];
                          const turmaNome = titulos.length === 1 ? titulos[0]! : null;

                          const isPast = parseISO(earliest.data_fim) < new Date();
                          const nAtendidos = sorted.filter(ag => ag.status === 'concluido').length;
                          const nFaltaram = sorted.filter(ag => ag.status === 'faltou').length;
                          const nPendentes = sorted.filter(ag => ag.status === 'confirmado').length;

                          return (
                            <div
                              key={`dense-${di}-${gi}`}
                              className="absolute pointer-events-auto"
                              // Ocupa só o próprio horário e a sua coluna. Fechado, não passa da
                              // hora de término (antes cobria os atendimentos seguintes); aberto,
                              // flutua por cima com sombra, e fecha com um toque no cabeçalho.
                              style={{
                                top: pos.top,
                                left: `${lt.col * ltCol}%`,
                                width: `calc(${ltCol * lt.span}% - 2px)`,
                                height: isExpanded ? undefined : Math.max(pos.height - 2, 44),
                                zIndex: isExpanded ? 40 : 15,
                              }}
                            >
                              <div className={cn(
                                'rounded-lg border overflow-hidden',
                                // Fechado: coluna que cabe exatamente na hora da turma — o cabeçalho
                                // fica fixo e as bolinhas encolhem para caber (antes eram cortadas).
                                isExpanded ? 'bg-card ring-2 ring-primary/20 shadow-xl' : 'bg-card/95 shadow-sm h-full flex flex-col'
                              )}>
                                {/* Header da turma */}
                                <div
                                  className="flex items-center justify-between px-2 py-1 shrink-0 bg-primary/10 border-b cursor-pointer hover:bg-primary/15 transition-colors gap-1"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setExpandedSlots(prev => {
                                      const next = new Set(prev);
                                      const key = `${di}-${gi}`;
                                      if (next.has(key)) next.delete(key); else next.add(key);
                                      return next;
                                    });
                                  }}
                                >
                                  {/* Uma linha só: nome/horário e, ao lado, a contagem de presença. */}
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="text-[10px] font-bold text-primary flex items-center gap-1 truncate">
                                      <Users className="h-3 w-3 shrink-0" />
                                      <span className="truncate">{turmaNome || `${sorted.length} alunos`} • {format(parseISO(earliest.data_inicio), 'HH:mm')}–{format(parseISO(earliest.data_fim), 'HH:mm')}</span>
                                    </span>
                                    {isPast && (
                                      <span className="text-[9px] text-muted-foreground shrink-0 tabular-nums">
                                        ✓{nAtendidos} ✗{nFaltaram}{nPendentes > 0 && ` ⏳${nPendentes}`}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0" onClick={e => e.stopPropagation()}>
                                    {isPast && nPendentes > 0 && (
                                      <>
                                        <button
                                          title={`Marcar ${nPendentes} alunos presentes`}
                                          disabled={batchStatusRunning}
                                          className="h-5 px-1.5 text-[9px] font-bold bg-emerald-500 text-white rounded hover:bg-emerald-600 transition-colors disabled:opacity-50"
                                          onClick={() => handleBatchStatus(sorted, 'atendido')}
                                        >
                                          ✓ Todos
                                        </button>
                                        <button
                                          title={`Marcar ${nPendentes} alunos como faltaram`}
                                          disabled={batchStatusRunning}
                                          className="h-5 px-1.5 text-[9px] font-bold bg-orange-500 text-white rounded hover:bg-orange-600 transition-colors disabled:opacity-50"
                                          onClick={() => handleBatchStatus(sorted, 'faltou')}
                                        >
                                          ✗ Falt.
                                        </button>
                                      </>
                                    )}
                                    <span className="text-[9px] text-muted-foreground ml-0.5">
                                      {isExpanded ? '▲' : '▼'}
                                    </span>
                                  </div>
                                </div>

                                {/* Avatares numa linha só. Arrastar o dedo por cima mostra o nome de
                                    cada aluno num balão; toque rápido abre o atendimento. */}
                                <div
                                  className={cn('px-2 py-1 flex flex-nowrap items-center gap-1 overflow-x-auto overflow-y-hidden', !isExpanded && 'flex-1 min-h-0')}
                                  style={{ touchAction: 'pan-y' }}
                                  data-sem-deslizar
                                  onTouchStart={e => e.stopPropagation()}
                                  onPointerDown={e => {
                                    e.stopPropagation();
                                    deslizouNaTurmaRef.current = false;
                                    const alvo = (e.target as HTMLElement).closest('[data-aluno-id]') as HTMLElement | null;
                                    inicioToqueTurmaRef.current = alvo?.dataset.alunoId || null;
                                    if (e.pointerType !== 'mouse') {
                                      try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch { /* captura implícita inexistente — segue */ }
                                      mostrarAlunoEm(e.clientX, e.clientY);
                                    }
                                  }}
                                  onPointerMove={e => mostrarAlunoEm(e.clientX, e.clientY)}
                                  onPointerUp={e => { if (e.pointerType !== 'mouse') setTimeout(() => setBolhaAluno(null), 900); }}
                                  onPointerCancel={() => setBolhaAluno(null)}
                                  onPointerLeave={e => { if (e.pointerType === 'mouse') setBolhaAluno(null); }}
                                >
                                  {sorted.map(ag => {
                                    const pac = pacientes.find(p => p.id === ag.paciente_id);
                                    const nome = pac
                                      ? `${pac.nome} ${pac.sobrenome}`
                                      : ag.titulo || 'Aluno';
                                    const initials = pac
                                      ? `${(pac.nome || '')[0] || ''}${(pac.sobrenome || '')[0] || ''}`.toUpperCase()
                                      : (ag.titulo?.[0] || 'A').toUpperCase();
                                    const isAtendido = ag.status === 'concluido';
                                    const isFaltou = ag.status === 'faltou';
                                    const color = ag.paciente_id ? getPatientColor(ag.paciente_id) : null;

                                    return (
                                      <button
                                        key={ag.id}
                                        data-aluno-id={ag.id}
                                        data-aluno-nome={nome}
                                        data-aluno-status={STATUS_CONFIG[ag.status]?.label || ag.status}
                                        aria-label={`${nome} — ${STATUS_CONFIG[ag.status]?.label || ag.status}`}
                                        className={cn(
                                          // Até 28px; encolhe com a altura disponível (mín. 18px) sem cortar.
                                          'h-full max-h-7 min-h-[18px] aspect-square shrink-0 rounded-full flex items-center justify-center text-[9px] font-bold border-2 transition-all relative hover:shadow-md select-none',
                                          isAtendido ? 'border-emerald-400' :
                                          isFaltou ? 'border-red-300 opacity-55' :
                                          'border-border hover:border-primary/50'
                                        )}
                                        style={{
                                          backgroundColor: color?.backgroundColor || 'hsl(var(--muted))',
                                          color: color?.color || 'hsl(var(--muted-foreground))',
                                          ...(isAtendido ? { boxShadow: '0 0 0 1px rgb(74 222 128 / 0.5)' } : {}),
                                        }}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          // Se o dedo deslizou por outras bolinhas, foi só "espiar" os nomes.
                                          if (deslizouNaTurmaRef.current) { deslizouNaTurmaRef.current = false; return; }
                                          openEdit(ag);
                                        }}
                                      >
                                        {initials}
                                        {(isAtendido || isFaltou) && (
                                          <span className={cn(
                                            'absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border border-card flex items-center justify-center text-[7px] leading-none text-white',
                                            isAtendido ? 'bg-emerald-500' : 'bg-red-400',
                                          )}>{isAtendido ? '✓' : '✗'}</span>
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>

                                {/* Lista expandida — detalhes de cada aluno */}
                                {isExpanded && (
                                  <div className="divide-y max-h-60 overflow-y-auto border-t">
                                    {sorted.map(ag => {
                                      const membroDense = equipe.find(m => m.id === (ag as any).membro_equipe_id);
                                      const denseColor = membroDense ? {
                                        backgroundColor: membroDense.cor + '18',
                                        borderLeftColor: membroDense.cor,
                                        color: membroDense.cor,
                                      } : (ag.paciente_id ? getPatientColor(ag.paciente_id) : null);
                                      const sc = STATUS_CONFIG[ag.status] || STATUS_CONFIG.confirmado;
                                      const nome = ag.pacientes
                                        ? `${ag.pacientes.nome} ${ag.pacientes.sobrenome}`
                                        : (pacientes.find(p => p.id === ag.paciente_id) ? (() => { const p = pacientes.find(x => x.id === ag.paciente_id)!; return `${p.nome} ${p.sobrenome}`; })() : ag.titulo || 'Aluno');

                                      return (
                                        <div
                                          key={ag.id}
                                          className="flex items-center gap-2 px-2 py-1.5 hover:bg-accent/30 cursor-pointer transition-colors border-l-4"
                                          style={{
                                            borderLeftColor: denseColor?.borderLeftColor || 'transparent',
                                            backgroundColor: denseColor ? denseColor.backgroundColor + '80' : undefined,
                                          }}
                                          onClick={(e) => { e.stopPropagation(); openEdit(ag); }}
                                        >
                                          <div className={cn('flex items-center gap-0.5 shrink-0', sc.text)}>
                                            {sc.icon}
                                          </div>
                                          {ag.paciente_id && (
                                            <MyIDFreshnessDot info={getFreshnessInfo(myidFreshnessMap, ag.paciente_id)} />
                                          )}
                                          <span className="text-[10px] font-semibold truncate flex-1" style={denseColor ? { color: denseColor.color } : {}}>
                                            {nome}
                                          </span>
                                          {isPast && ag.status === 'confirmado' && (
                                            <div className="flex gap-0.5 shrink-0" onClick={e => e.stopPropagation()}>
                                              <button className="h-5 w-5 flex items-center justify-center rounded bg-emerald-500 text-white text-[9px] hover:bg-emerald-600 transition-colors" onClick={() => handleSessaoStatus(ag, 'atendido')}>✓</button>
                                              <button className="h-5 w-5 flex items-center justify-center rounded bg-orange-500 text-white text-[9px] hover:bg-orange-600 transition-colors" onClick={() => handleSessaoStatus(ag, 'faltou')}>✗</button>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          )}
        </div>
      </div>

      {/* Balão com o nome do aluno da turma (acompanha o dedo) */}
      {bolhaAluno && (
        <div
          className="fixed z-[70] pointer-events-none -translate-x-1/2 -translate-y-full rounded-lg bg-foreground text-background px-2.5 py-1.5 shadow-lg text-center"
          style={{ left: bolhaAluno.x, top: bolhaAluno.y - 8 }}
          role="status"
        >
          <div className="text-xs font-bold whitespace-nowrap">{bolhaAluno.nome}</div>
          <div className="text-[10px] opacity-75 whitespace-nowrap">{bolhaAluno.status}</div>
        </div>
      )}

      {/* Modal de Agendamento */}
      <Dialog open={modal.open} onOpenChange={open => !open && setModal({ open: false })}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-primary" />
              {modal.agendamento ? 'Editar Agendamento' : 'Novo Agendamento'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {/* Recurring indicator */}
            {modal.agendamento?.recorrencia_grupo_id && (
              <div className="flex items-center gap-2 text-xs bg-accent/30 border border-border rounded-lg px-3 py-2">
                <Repeat className="icon-sm text-primary" />
                <span className="font-medium text-muted-foreground">Agendamento recorrente — alterações podem afetar toda a série</span>
              </div>
            )}

            {/* ===== AÇÕES RÁPIDAS DE STATUS (só para edição de sessões passadas confirmadas) ===== */}
            {modal.agendamento && modal.agendamento.paciente_id && ['confirmado'].includes(modal.agendamento.status) && parseISO(modal.agendamento.data_fim) < new Date() && (
              <div className="bg-muted/40 rounded-xl p-3 border border-border space-y-2 animate-in fade-in slide-in-from-top-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Ação Rápida</p>
                <div className="grid grid-cols-3 gap-2">
                  <Button
                    size="sm"
                    className="h-10 bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 text-xs font-bold"
                    onClick={async () => { await handleSessaoStatus(modal.agendamento!, 'atendido'); setModal({ open: false }); }}
                  >
                    <CheckCircle2 className="h-4 w-4" /> Atendido
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-10 border-orange-300 text-orange-700 hover:bg-orange-50 gap-1.5 text-xs font-bold"
                    onClick={async () => { await handleSessaoStatus(modal.agendamento!, 'faltou'); setModal({ open: false }); }}
                  >
                    <X className="h-4 w-4" /> Faltou
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-10 border-amber-300 text-amber-700 hover:bg-amber-50 gap-1.5 text-xs font-bold"
                    onClick={() => {
                      setPaymentModal({
                        open: true,
                        patientId: modal.agendamento!.paciente_id || '',
                        agendamentoId: modal.agendamento!.id,
                        valor: '0',
                        data: format(new Date(), 'yyyy-MM-dd')
                      });
                    }}
                  >
                    <DollarSign className="h-4 w-4" /> Pagar
                  </Button>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full h-10 border-violet-300 text-violet-700 hover:bg-violet-50 dark:border-violet-700 dark:text-violet-400 gap-2 text-xs font-bold"
                  onClick={() => { setVoiceSessionModal({ open: true, agendamento: modal.agendamento }); setModal({ open: false }); }}
                >
                  <Mic className="h-4 w-4" /> Registrar sessão (voz / SOAP)
                </Button>
              </div>
            )}

            {/* Ações rápidas para Concluído/Faltou (reverter) */}
            {modal.agendamento && ['concluido', 'faltou'].includes(modal.agendamento.status) && (
              <div className="bg-muted/40 rounded-xl p-3 border border-border animate-in fade-in">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    {STATUS_CONFIG[modal.agendamento.status]?.icon}
                    <span className="text-xs font-bold">{STATUS_CONFIG[modal.agendamento.status]?.label}</span>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs text-muted-foreground hover:text-foreground"
                    onClick={async () => { await handleSessaoStatus(modal.agendamento!, 'pendente'); setModal({ open: false }); }}
                  >
                    ↩ Reverter para Confirmado
                  </Button>
                </div>
              </div>
            )}

            {/* Paciente */}
            <div className="space-y-2">
              <Label>Paciente</Label>
              <div className="flex gap-2 mt-1.5">
                <PacienteSelect
                  pacientes={pacientes}
                  value={form.paciente_id}
                  onValueChange={v => {
                    setForm(f => ({ ...f, paciente_id: v }));
                  }}
                  allowBlock
                />
                <Button type="button" variant="outline" size="icon" onClick={() => setShowNewPaciente(!showNewPaciente)}>
                  <Users className="h-4 w-4" />
                </Button>
              </div>
              {form.paciente_id && form.paciente_id !== 'bloqueio' && (() => {
                const pac = pacientes.find(p => p.id === form.paciente_id);
                return (
                  <div className="rounded-xl border border-border/60 bg-muted/30 p-3 space-y-3 animate-in fade-in slide-in-from-top-2">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="h-10 w-10 rounded-full bg-primary/15 flex items-center justify-center text-primary shrink-0">
                          <Users className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-foreground truncate">{pac?.nome} {pac?.sobrenome}</p>
                          <Badge variant="outline" className="mt-1 gap-1.5 text-[10px] font-medium">
                            <CheckCircle2 className="h-3 w-3" />
                            Paciente ativo
                          </Badge>
                        </div>
                      </div>
                      <Button variant="ghost" size="sm" className="h-7 text-[10px] text-primary shrink-0" asChild>
                        <a href={`/pacientes/${form.paciente_id}?service=metodo_identidade`} target="_blank" rel="noreferrer">
                          Ver prontuário →
                        </a>
                      </Button>
                    </div>

                    <Suspense fallback={null}>
                      <AgendaPatientStats pacienteId={form.paciente_id} />
                    </Suspense>
                  </div>
                );
              })()}
              {showNewPaciente && (
                <div className="mt-2 p-3 border rounded-lg space-y-2 bg-accent/20">
                  <p className="text-xs font-semibold text-muted-foreground">Cadastrar novo paciente</p>
                  <Input placeholder="Nome completo *" value={newPacNome} onChange={e => setNewPacNome(e.target.value)} />
                  <Input placeholder="E-mail" value={newPacEmail} onChange={e => setNewPacEmail(e.target.value)} />
                  <Input placeholder="Telefone" value={newPacTel} onChange={e => setNewPacTel(e.target.value)} />
                  <Button size="sm" className="w-full gap-1.5" onClick={handleCreatePaciente} disabled={submittingPac || !newPacNome.trim()}>
                    {submittingPac && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Cadastrar
                  </Button>
                </div>
              )}
            </div>

            {/* Tipo */}
            <div>
              <Label>Tipo de atendimento</Label>
              <Select value={form.tipo_atendimento} onValueChange={v => setForm(f => ({ ...f, tipo_atendimento: v }))}>
                <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(TIPO_LABELS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            {/* Profissional da equipe */}
            {equipe.length > 0 && (
              <div>
                <Label>Profissional</Label>
                <div className="flex gap-1.5 flex-wrap mt-1.5">
                  <button
                    type="button"
                    onClick={() => setForm(f => ({ ...f, membro_equipe_id: '' }))}
                    className={cn(
                      'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all',
                      !form.membro_equipe_id
                        ? 'border-primary bg-primary/10 text-primary ring-1 ring-primary/30'
                        : 'bg-card border-border text-muted-foreground hover:bg-accent/30',
                    )}
                  >
                    Nenhum
                  </button>
                  {equipe.filter(m => m.ativo).map(m => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setForm(f => ({ ...f, membro_equipe_id: m.id }))}
                      className={cn(
                        'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all',
                        form.membro_equipe_id === m.id
                          ? 'ring-1 ring-offset-1'
                          : 'bg-card border-border text-muted-foreground hover:bg-accent/30',
                      )}
                      style={form.membro_equipe_id === m.id ? {
                        backgroundColor: m.cor + '18',
                        borderColor: m.cor,
                        color: m.cor,
                        // @ts-expect-error -- CSS custom property not in CSSProperties type
                        '--tw-ring-color': m.cor,
                      } : {}}
                    >
                      <div className="h-3 w-3 rounded-full shrink-0" style={{ backgroundColor: m.cor }} />
                      {m.nome}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Setor (só clínica com setores cadastrados) */}
            <SeletorDeLocal
              disponiveis={locaisAgenda}
              todos={todosLocais}
              valor={form.local_id}
              aoMudar={(id) => setForm(f => ({ ...f, local_id: id }))}
              exigido={!ehBloqueio}
            />

            {/* Horário + Duração rápida */}
            <div className="space-y-3">
              <div>
                <Label>Início</Label>
                <Input type="datetime-local" className="mt-1.5" value={form.data_inicio} onChange={e => {
                  const start = new Date(e.target.value);
                  const end = new Date(start.getTime() + config.duracao_padrao * 60000);
                  setForm(f => ({ ...f, data_inicio: e.target.value, data_fim: format(end, "yyyy-MM-dd'T'HH:mm") }));
                }} />
              </div>
              <div>
                <Label className="mb-1.5 block">Duração</Label>
                <div className="flex gap-1.5 flex-wrap">
                  {[30, 45, 50, 60, 90].map(mins => {
                    const currentDuration = form.data_inicio && form.data_fim
                      ? differenceInMinutes(new Date(form.data_fim), new Date(form.data_inicio))
                      : config.duracao_padrao;
                    const isActive = currentDuration === mins;
                    return (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => {
                          if (!form.data_inicio) return;
                          const start = new Date(form.data_inicio);
                          const end = new Date(start.getTime() + mins * 60000);
                          setForm(f => ({ ...f, data_fim: format(end, "yyyy-MM-dd'T'HH:mm") }));
                        }}
                        className={cn(
                          'px-3 py-1.5 rounded-lg text-xs font-bold border transition-all',
                          isActive
                            ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                            : 'bg-card text-muted-foreground border-border hover:border-primary/40 hover:text-foreground',
                        )}
                      >
                        {mins}min
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2">
                  <Label className="text-[10px] text-muted-foreground">Término</Label>
                  <Input type="datetime-local" className="mt-1 h-8 text-xs" value={form.data_fim} onChange={e => setForm(f => ({ ...f, data_fim: e.target.value }))} />
                </div>
              </div>
            </div>

            {/* Status */}
            <div>
              <Label>Status</Label>
              <div className="flex gap-1.5 flex-wrap mt-1.5">
                {Object.entries(STATUS_CONFIG).map(([k, v]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setForm(f => ({ ...f, status: k }))}
                    className={cn(
                      'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all',
                      form.status === k
                        ? cn(v.bg, v.border, v.text, 'ring-1 ring-offset-1', `ring-current`)
                        : 'bg-card border-border text-muted-foreground hover:bg-accent/30',
                    )}
                  >
                    {v.icon} {v.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Recorrência — disponível ao adicionar e ao editar */}
            {(() => {
              const isExistingRecurring = !!modal.agendamento?.recorrencia_grupo_id;
              const diasLabels = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
              const diasFull = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
              return (
                <div className="space-y-3 p-3 bg-muted/30 rounded-lg border">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold flex items-center gap-1.5">
                      <Repeat className="h-4 w-4" /> Repetir agendamento
                    </Label>
                    {isExistingRecurring && (
                      <span className="text-[10px] text-muted-foreground">Já é uma série recorrente</span>
                    )}
                  </div>
                  {isExistingRecurring ? (
                    <p className="text-[11px] text-muted-foreground">
                      Este agendamento faz parte de uma série. Para alterar a recorrência, exclua a série e crie uma nova.
                    </p>
                  ) : (
                    <>
                      {/* Plano semanal — atalho 1x/2x/3x/4x na semana baseado na data de início */}
                      {(() => {
                        const startStr = form.data_inicio;
                        if (!startStr) return null;
                        const startDate = new Date(startStr);
                        if (isNaN(startDate.getTime())) return null;
                        const d0 = startDate.getDay();
                        const patterns: Record<number, number[]> = {
                          1: [d0],
                          2: [d0, (d0 + 3) % 7],
                          3: [d0, (d0 + 2) % 7, (d0 + 4) % 7],
                          4: [d0, (d0 + 1) % 7, (d0 + 3) % 7, (d0 + 4) % 7],
                        };
                        const sorted = (arr: number[]) => [...arr].sort((a, b) => a - b);
                        const currentSig = sorted(form.recorrencia_dias).join(',');
                        const aplicar = (n: number) => {
                          const dias = sorted(patterns[n]);
                          setForm(f => ({
                            ...f,
                            recorrencia: 'dias_semana',
                            recorrencia_dias: dias,
                            recorrencia_semanas: f.recorrencia_semanas && f.recorrencia_semanas > 0 ? f.recorrencia_semanas : 4,
                          }));
                        };
                        return (
                          <div>
                            <Label className="text-xs font-bold">Plano semanal</Label>
                            <p className="text-[10px] text-muted-foreground mb-1.5">
                              Gere automaticamente os dias da semana a partir da data de início.
                            </p>
                            <div className="flex gap-1.5 flex-wrap">
                              {[1, 2, 3, 4].map(n => {
                                const sig = sorted(patterns[n]).join(',');
                                const active = form.recorrencia === 'dias_semana' && currentSig === sig;
                                const recommended = n === 3;
                                return (
                                  <button
                                    key={n}
                                    type="button"
                                    onClick={() => aplicar(n)}
                                    className={cn(
                                      'h-9 px-3 rounded-lg text-xs font-bold border transition relative',
                                      active
                                        ? 'bg-primary text-primary-foreground border-primary'
                                        : 'bg-background text-foreground border-border hover:border-primary/50',
                                    )}
                                  >
                                    {n}x / semana
                                    {recommended && !active && (
                                      <span className="absolute -top-1.5 -right-1.5 bg-primary text-primary-foreground text-[8px] px-1 rounded-full">
                                        padrão
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}

                      <Select value={form.recorrencia} onValueChange={v => setForm(f => ({ ...f, recorrencia: v as any }))}>
                        <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Sessão única</SelectItem>
                          <SelectItem value="semanal">Semanal (mesmo dia/horário)</SelectItem>
                          <SelectItem value="quinzenal">Quinzenal</SelectItem>
                          <SelectItem value="mensal">Mensal</SelectItem>
                          <SelectItem value="dias_semana">Dias específicos da semana</SelectItem>
                        </SelectContent>
                      </Select>

                      {form.recorrencia === 'dias_semana' && (
                        <div>
                          <Label className="text-xs font-bold">Dias de atendimento</Label>
                          <div className="flex gap-1.5 mt-1.5 flex-wrap">
                            {diasLabels.map((lbl, idx) => {
                              const active = form.recorrencia_dias.includes(idx);
                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => setForm(f => ({
                                    ...f,
                                    recorrencia_dias: active
                                      ? f.recorrencia_dias.filter(d => d !== idx)
                                      : [...f.recorrencia_dias, idx],
                                  }))}
                                  title={diasFull[idx]}
                                  className={`h-9 w-9 rounded-full text-xs font-bold border transition ${
                                    active
                                      ? 'bg-primary text-primary-foreground border-primary'
                                      : 'bg-background text-muted-foreground border-border hover:border-primary/50'
                                  }`}
                                >
                                  {lbl}
                                </button>
                              );
                            })}
                          </div>
                          <p className="text-[10px] text-muted-foreground mt-1.5">
                            Selecione um ou mais dias da semana (ex: seg, qua, sex)
                          </p>
                        </div>
                      )}

                      {form.recorrencia !== 'none' && (
                        <div>
                          <Label className="text-xs font-bold">{form.recorrencia === 'mensal' ? 'Por quantos meses?' : 'Por quantas semanas?'}</Label>
                          <NumberField inputMode="numeric" min={1} max={52} emptyValue={1} className="mt-1.5" value={form.recorrencia_semanas} onValueChange={(n) => setForm(f => ({ ...f, recorrencia_semanas: n }))} />
                          <p className="text-[10px] text-muted-foreground mt-1">
                            {form.recorrencia === 'dias_semana'
                              ? `Aprox. ${form.recorrencia_dias.length * form.recorrencia_semanas} sessões serão criadas`
                              : form.recorrencia === 'mensal'
                                ? `Serão criadas ${Math.max(1, form.recorrencia_semanas)} sessões (1 por mês, no mesmo dia)`
                                : `Serão criadas ${Math.floor((form.recorrencia_semanas * 7) / (form.recorrencia === 'semanal' ? 7 : 14)) + 1} sessões no total`}
                          </p>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })()}

            {/* Observações */}
            <div>
              <Label>Observações</Label>
              <Textarea className="mt-1.5" placeholder="Notas sobre o atendimento..." value={form.observacoes} onChange={e => setForm(f => ({ ...f, observacoes: e.target.value }))} rows={2} />
            </div>

            {/* Actions */}
            <div data-rodape-folha className="flex gap-2 pt-1">
              <Button className="flex-1 bg-primary text-primary-foreground gap-2" onClick={handleSave} disabled={submitting}>
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {modal.agendamento ? 'Salvar' : 'Agendar'}
              </Button>
              {modal.agendamento && (
                confirmDelete && !modal.agendamento.recorrencia_grupo_id ? (
                  <>
                    <Button variant="destructive" className="gap-1" onClick={handleDelete} disabled={submitting}>
                      {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Sim, excluir
                    </Button>
                    <Button variant="outline" onClick={() => setConfirmDelete(false)} disabled={submitting}>Voltar</Button>
                  </>
                ) : (
                  <Button variant="destructive" size="icon" aria-label="Excluir agendamento" title="Excluir agendamento"
                    onClick={() => { if (modal.agendamento?.recorrencia_grupo_id) handleDelete(); else setConfirmDelete(true); }}
                    disabled={submitting}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )
              )}
              <Button variant="outline" size="icon" aria-label="Fechar" onClick={() => { setConfirmDelete(false); setModal({ open: false }); }}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog >
      <CobrancaAoConcluir
        agendamentoId={cobranca?.agendamentoId ?? null}
        pacienteId={cobranca?.pacienteId ?? null}
        telefone={cobranca?.telefone ?? null}
        onFechar={() => setCobranca(null)}
      />
      {/* Modal de Pagamento Direto na Agenda */}
      <Dialog open={paymentModal.open} onOpenChange={(o) => setPaymentModal(prev => ({ ...prev, open: o }))}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <DollarSign className="h-5 w-5 text-emerald-600" />
              Baixar Pagamento
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Valor do Pagamento</Label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">R$</span>
                <Input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  className="pl-9"
                  value={paymentModal.valor}
                  onChange={e => setPaymentModal(prev => ({ ...prev, valor: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Data do Recebimento</Label>
              <Input
                type="date"
                value={paymentModal.data}
                onChange={e => setPaymentModal(prev => ({ ...prev, data: e.target.value }))}
              />
            </div>
            <Button
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold h-11"
              disabled={savingPayment}
              onClick={async () => {
                if (savingPayment) return;
                setSavingPayment(true);
                try {
                  // Check if session already exists for this appointment
                  let sessaoId = paymentModal.sessaoId;
                  if (!sessaoId && paymentModal.agendamentoId) {
                    const { data: existing } = await supabase
                      .from('controle_sessoes')
                      .select('id')
                      .eq('agendamento_id', paymentModal.agendamentoId)
                      .maybeSingle();
                    sessaoId = existing?.id;
                  }

                  if (sessaoId) {
                    const { error } = await supabase.from('controle_sessoes')
                      .update({
                        status: 'realizada',
                        valor_cobrado: Number(paymentModal.valor),
                        data_sessao: new Date(paymentModal.data).toISOString(),
                      })
                      .eq('id', sessaoId);
                    if (error) throw error;
                  } else {
                    const { error } = await supabase.from('controle_sessoes').insert({
                      paciente_id: paymentModal.patientId,
                      agendamento_id: paymentModal.agendamentoId,
                      terapeuta_id: user?.id,
                      data_sessao: new Date(paymentModal.data).toISOString(),
                      status: 'realizada',
                      valor_cobrado: Number(paymentModal.valor),
                    });
                    if (error) throw error;
                  }

                  if (paymentModal.agendamentoId) {
                    await updateAgendamento(paymentModal.agendamentoId, { status: 'concluido' });
                  }

                  toast({ title: 'Pagamento registrado! 💵', description: `${(Number(paymentModal.valor) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} recebido com sucesso.` });
                  setPaymentModal(prev => ({ ...prev, open: false }));
                } catch (err: any) {
                  toast({ title: 'Erro ao salvar', description: err.message, variant: 'destructive' });
                } finally {
                  setSavingPayment(false);
                }
              }}
            >
              {savingPayment ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Confirmar Recebimento'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Drag confirmation dialog */}
      <AlertDialog open={!!pendingDrag} onOpenChange={(open) => { if (!open) setPendingDrag(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar alteração de horário?</AlertDialogTitle>
            <AlertDialogDescription>
              Deseja mover este agendamento para <strong>{pendingDrag?.label}</strong>?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={async () => {
              if (!pendingDrag) return;
              if (pendingDrag.ag.recorrencia_grupo_id) {
                setRecurrenceEditModal({
                  open: true,
                  action: 'drag',
                  agendamento: pendingDrag.ag,
                  payload: {
                    data_inicio: pendingDrag.newStart,
                    data_fim: pendingDrag.newEnd,
                  },
                });
                return;
              }
              await updateAgendamento(pendingDrag.ag.id, {
                data_inicio: pendingDrag.newStart,
                data_fim: pendingDrag.newEnd,
              });
              setPendingDrag(null);
              toast({ title: '✅ Horário atualizado!' });
            }}>
              Confirmar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Recurrence edit/delete scope dialog */}
      <AlertDialog open={!!recurrenceEditModal?.open} onOpenChange={(open) => { if (!open) setRecurrenceEditModal(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {recurrenceEditModal?.action === 'delete' ? 'Excluir agendamento recorrente' : 'Editar agendamento recorrente'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              Este agendamento faz parte de uma série recorrente. O que deseja fazer?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col sm:flex-row gap-2">
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <Button
              variant="outline"
              onClick={() => handleRecurrenceAction('single')}
              disabled={submitting}
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
              {recurrenceEditModal?.action === 'delete' ? 'Excluir apenas este' : 'Alterar apenas este'}
            </Button>
            <Button
              variant={recurrenceEditModal?.action === 'delete' ? 'destructive' : 'default'}
              onClick={() => handleRecurrenceAction('future')}
              disabled={submitting}
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
              {recurrenceEditModal?.action === 'delete' ? 'Excluir este e futuros' : 'Alterar este e futuros'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {showBloqueioLote && (
        <Suspense fallback={null}>
          <BloqueioEmLote
            open={showBloqueioLote}
            onOpenChange={setShowBloqueioLote}
            onCriar={async (items) => {
              await createBatchAgendamentos(items as any[]);
              refresh();
            }}
          />
        </Suspense>
      )}

      {/* Modal de criação de sessão para turma */}
      <Dialog open={turmaModal.open} onOpenChange={(o) => setTurmaModal(prev => ({ ...prev, open: o }))}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Users className="h-5 w-5 text-primary" />
              Nova Sessão de Turma
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Nome da Turma (opcional)</Label>
              <Input
                placeholder="ex: Turma Manhã, Personal Segunda-Feira..."
                value={turmaModal.titulo}
                onChange={e => setTurmaModal(prev => ({ ...prev, titulo: e.target.value }))}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Início</Label>
                <Input
                  type="datetime-local"
                  value={turmaModal.data_inicio}
                  onChange={e => {
                    const di = e.target.value;
                    const dur = config.duracao_padrao || 60;
                    const df = format(new Date(new Date(di).getTime() + dur * 60000), "yyyy-MM-dd'T'HH:mm");
                    setTurmaModal(prev => ({ ...prev, data_inicio: di, data_fim: df }));
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Fim</Label>
                <Input
                  type="datetime-local"
                  value={turmaModal.data_fim}
                  onChange={e => setTurmaModal(prev => ({ ...prev, data_fim: e.target.value }))}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Tipo de Atendimento</Label>
              <Select
                value={turmaModal.tipo_atendimento}
                onValueChange={v => setTurmaModal(prev => ({ ...prev, tipo_atendimento: v }))}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(TIPO_LABELS).map(([k, v]) => (
                    <SelectItem key={k} value={k}>{v}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs">Alunos / Pacientes</Label>
                <span className="text-[10px] text-muted-foreground font-medium">
                  {turmaModal.selectedPacientes.length} selecionados
                </span>
              </div>
              <Input
                placeholder="Buscar por nome..."
                value={turmaPacSearch}
                onChange={e => setTurmaPacSearch(e.target.value)}
                className="h-8 text-xs"
              />
              <div className="border rounded-lg max-h-48 overflow-y-auto divide-y">
                {pacientes
                  .filter(p => {
                    const q = normalizarBusca(turmaPacSearch);
                    return !q || normalizarBusca(`${p.nome} ${p.sobrenome}`).includes(q);
                  })
                  .map(p => {
                    const selected = turmaModal.selectedPacientes.includes(p.id);
                    const color = getPatientColor(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        className={cn(
                          'w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-accent/30 transition-colors text-sm',
                          selected && 'bg-primary/5'
                        )}
                        onClick={() => setTurmaModal(prev => ({
                          ...prev,
                          selectedPacientes: selected
                            ? prev.selectedPacientes.filter(id => id !== p.id)
                            : [...prev.selectedPacientes, p.id],
                        }))}
                      >
                        <div
                          className="w-6 h-6 rounded-full flex items-center justify-center text-[9px] font-bold shrink-0"
                          style={{ backgroundColor: color.backgroundColor, color: color.color }}
                        >
                          {(p.nome?.[0] || '').toUpperCase()}{(p.sobrenome?.[0] || '').toUpperCase()}
                        </div>
                        <span className="flex-1 truncate font-medium">{p.nome} {p.sobrenome}</span>
                        <div className={cn(
                          'w-4 h-4 rounded border-2 flex items-center justify-center shrink-0',
                          selected ? 'bg-primary border-primary' : 'border-muted-foreground/40'
                        )}>
                          {selected && <span className="text-[9px] text-primary-foreground font-bold">✓</span>}
                        </div>
                      </button>
                    );
                  })
                }
                {pacientes.filter(p => {
                  const q = normalizarBusca(turmaPacSearch);
                  return !q || normalizarBusca(`${p.nome} ${p.sobrenome}`).includes(q);
                }).length === 0 && (
                  <p className="text-xs text-muted-foreground text-center py-4">Nenhum paciente encontrado</p>
                )}
              </div>
            </div>

            {turmaModal.selectedPacientes.length > 0 && (
              <div className="bg-primary/5 border border-primary/20 rounded-lg px-3 py-2 text-xs text-primary font-medium">
                Serão criados {turmaModal.selectedPacientes.length} agendamento{turmaModal.selectedPacientes.length > 1 ? 's' : ''} simultâneos{turmaModal.titulo ? ` para a turma "${turmaModal.titulo}"` : ''}.
              </div>
            )}
          </div>

          <div className="flex gap-2 pt-2 border-t">
            <Button variant="outline" className="flex-1" onClick={() => setTurmaModal(prev => ({ ...prev, open: false }))}>
              Cancelar
            </Button>
            <Button
              className="flex-1 gap-1.5"
              onClick={handleCreateTurma}
              disabled={submitting || turmaModal.selectedPacientes.length === 0 || !turmaModal.data_inicio || !turmaModal.data_fim}
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Users className="h-4 w-4" />}
              Criar Sessão de Turma
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ===== REGISTRAR SESSÃO — SOAP rápido por voz ===== */}
      <Dialog open={!!vincular} onOpenChange={(o) => { if (!o && !vincular?.salvando) setVincular(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Quem é o paciente deste horário?</DialogTitle>
          </DialogHeader>
          {vincular && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Este agendamento ({format(parseISO(vincular.ag.data_inicio), "dd/MM 'às' HH:mm", { locale: ptBR })}) está sem paciente ligado — por isso não dá para registrar {vincular.status === 'atendido' ? 'o atendimento' : 'a falta'}.
                Escolha o paciente e seguimos.
              </p>
              <PacienteSelect
                pacientes={pacientes}
                value={vincular.pacienteId}
                onValueChange={(v) => setVincular((cur) => (cur ? { ...cur, pacienteId: v } : cur))}
              />
              {vincular.ag.recorrencia_grupo_id && (
                <label className="flex items-start gap-2 text-xs cursor-pointer">
                  <input type="checkbox" className="mt-0.5" checked={vincular.serie}
                    onChange={(e) => setVincular((cur) => (cur ? { ...cur, serie: e.target.checked } : cur))} />
                  <span>Ligar este paciente a <strong>todos os horários da série</strong> que também estão sem paciente.</span>
                </label>
              )}
              <div className="flex justify-end gap-2">
                <Button variant="ghost" disabled={vincular.salvando} onClick={() => setVincular(null)}>Cancelar</Button>
                <Button disabled={!vincular.pacienteId || vincular.salvando} onClick={confirmarVinculo} className="gap-1.5">
                  {vincular.salvando && <Loader2 className="h-4 w-4 animate-spin" />}
                  Vincular e {vincular.status === 'atendido' ? 'confirmar atendimento' : 'registrar falta'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={voiceSessionModal.open} onOpenChange={(o) => setVoiceSessionModal(prev => ({ ...prev, open: o }))}>
        <DialogContent className="max-w-3xl max-h-[92dvh] overflow-y-auto p-0">
          <DialogHeader className="px-5 pt-5 pb-3 border-b">
            <DialogTitle className="flex items-center gap-2 text-violet-700 dark:text-violet-400">
              <Mic className="h-5 w-5" />
              Registrar sessão
              {voiceSessionModal.agendamento && (() => {
                const pac = pacientes.find(p => p.id === voiceSessionModal.agendamento!.paciente_id);
                return pac ? <span className="text-foreground font-normal text-sm">— {pac.nome} {pac.sobrenome}</span> : null;
              })()}
            </DialogTitle>
          </DialogHeader>
          {voiceSessionModal.open && voiceSessionModal.agendamento && (
            <Suspense fallback={<div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}>
              <VoiceAssessmentLazy
                serviceType="identidade"
                pacienteId={voiceSessionModal.agendamento.paciente_id}
                patientName={(() => {
                  const pac = pacientes.find(p => p.id === voiceSessionModal.agendamento!.paciente_id);
                  return pac ? `${pac.nome} ${pac.sobrenome}` : voiceSessionModal.agendamento.titulo || undefined;
                })()}
                onAssessmentComplete={() => setVoiceSessionModal({ open: false })}
              />
            </Suspense>
          )}
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
