import { useMemo } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { startOfDay, endOfDay, format, isToday, isTomorrow } from '@/lib/dateSafe';
import { ptBR } from 'date-fns/locale';
import {
  CalendarDays, MessageCircle, ArrowRight, Clock, type LucideIcon,
} from 'lucide-react';
import { useHomeAtalhos } from '@/hooks/useHomeAtalhos';
import { useChancelaPendentes } from '@/hooks/useChancelaPendentes';

import AppLayout from '@/components/AppLayout';
import OnboardingGuide from '@/components/onboarding/OnboardingGuide';
import PainelAtencaoHoje from '@/components/hoje/PainelAtencaoHoje';
import CartoesDeCuidadoNaHoje from '@/components/hoje/CartoesDeCuidadoNaHoje';
import NotasFiscaisNaHoje from '@/components/hoje/NotasFiscaisNaHoje';
import PacotesECobrancas from '@/components/hoje/PacotesECobrancas';
import { StatChip } from '@/components/hoje/StatChip';
import { PuxarParaAtualizar } from '@/components/PuxarParaAtualizar';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { contarEventosDeHoje } from '@/lib/eventosHoje';
import { cn } from '@/lib/utils';

function pulseRing(level?: 'high' | 'low') {
  if (!level) return '';
  return level === 'high' ? 'ring-2 ring-destructive/60 animate-pulse-urgent' : 'ring-2 ring-warning/50 animate-pulse-soft';
}

export default function Hoje() {
  const { user, profile, loading, authReady } = useAuth();
  const navigate = useNavigate();
  const { itens: atalhos } = useHomeAtalhos();
  const chancelaPendentes = useChancelaPendentes();

  const firstName = useMemo(() => (profile?.nome || '').split(' ')[0] || 'Olá', [profile]);
  const initials = useMemo(() => {
    const n = profile?.nome || '';
    const s = profile?.sobrenome || '';
    return ((n[0] || '') + (s[0] || '')).toUpperCase() || 'EU';
  }, [profile]);

  const greeting = useMemo(() => {
    const h = new Date().getHours();
    if (h < 12) return 'Bom dia';
    if (h < 18) return 'Boa tarde';
    return 'Boa noite';
  }, []);

  const today = new Date();
  const todayLabel = format(today, "EEEE, d 'de' MMMM", { locale: ptBR });

  const { data: stats, isError: statsErro } = useQuery({
    queryKey: ['hoje-stats', user?.id],
    queryFn: async () => {
      const pac = await supabase.from('pacientes')
        .select('id', { count: 'exact', head: true })
        .eq('terapeuta_id', user!.id).eq('ativo', true);
      const aval = await supabase.from('avaliacoes_identidade')
        .select('id', { count: 'exact', head: true })
        .eq('terapeuta_id', user!.id);
      const hoje = await supabase.from('agendamentos')
        .select('id', { count: 'exact', head: true })
        .eq('terapeuta_id', user!.id)
        .gte('data_inicio', startOfDay(today).toISOString())
        .lte('data_inicio', endOfDay(today).toISOString());
      return {
        pacientes: pac.count || 0,
        avaliacoes: aval.count || 0,
        hoje: hoje.count || 0,
      };
    },
    enabled: authReady && !!user,
    staleTime: 60_000,
  });

  const { data: proximasList = [] } = useQuery({
    queryKey: ['hoje-proxima-sessao', user?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from('agendamentos')
        .select('id, data_inicio, titulo, paciente_id, pacientes(nome, sobrenome)')
        .eq('terapeuta_id', user!.id)
        .gte('data_inicio', new Date().toISOString())
        .order('data_inicio', { ascending: true })
        .limit(5);
      return data || [];
    },
    enabled: authReady && !!user,
    staleTime: 30_000,
  });
  const proxima = proximasList[0] ?? null;

  // Pulse indicators — necessidades por módulo
  const { data: alerts } = useQuery({
    queryKey: ['hoje-alerts', user?.id],
    queryFn: async () => {
      const [wa, eventosHoje] = await Promise.all([
        supabase
          .from('whatsapp_conversas')
          .select('nao_lidas')
          .eq('terapeuta_id', user!.id)
          .gt('nao_lidas', 0),
        contarEventosDeHoje(supabase, user!.id),
      ]);
      const whatsappUnread = (wa.data || []).reduce((s, r) => s + (r.nao_lidas || 0), 0);
      return {
        whatsapp: whatsappUnread,
        eventosHoje,
        agendaHoje: stats?.hoje ?? 0,
      };
    },
    enabled: authReady && !!user,
    staleTime: 30_000,
  });

  // Urgência: 'high' = vermelho pulsando rápido | 'low' = âmbar pulsando suave | undefined = normal
  const urgency = (n: number, highAt = 5): 'high' | 'low' | undefined => {
    if (!n) return undefined;
    return n >= highAt ? 'high' : 'low';
  };

  if (!loading && !user) return <Navigate to="/auth" replace />;

  const proximaDate = proxima?.data_inicio ? new Date(proxima.data_inicio) : null;
  const proximaQuando = proximaDate
    ? isToday(proximaDate)
      ? `Hoje · ${format(proximaDate, 'HH:mm')}`
      : isTomorrow(proximaDate)
        ? `Amanhã · ${format(proximaDate, 'HH:mm')}`
        : format(proximaDate, "EEE d 'de' MMM · HH:mm", { locale: ptBR })
    : null;
  const proximaPaciente = proxima?.pacientes
    ? `${proxima.pacientes.nome || ''} ${proxima.pacientes.sobrenome || ''}`.trim()
    : proxima?.titulo || 'Sessão agendada';

  const carregandoNumeros = !stats && !statsErro;
  const nHoje = stats?.hoje ?? 0;
  const agendaSub = nHoje === 0
    ? 'Nenhuma sessão hoje'
    : `${nHoje} ${nHoje === 1 ? 'sessão' : 'sessões'} hoje`;

  return (
    <AppLayout>
      <PuxarParaAtualizar />
      <div className="md:h-[100dvh] md:overflow-hidden flex flex-col">
        <div className="flex-1 min-h-0 overflow-y-auto max-w-md sm:max-w-3xl lg:max-w-6xl w-full mx-auto px-3 sm:px-6 lg:px-10 pt-2 sm:pt-3 pb-2 sm:pb-3 flex flex-col gap-2 sm:gap-3">

          {/* Greeting */}
          <header className="flex items-center gap-3 sm:gap-4 shrink-0">
            <div className="relative shrink-0">
              <div
                className="absolute inset-0 rounded-full -m-[2px]"
                style={{ background: 'var(--gradient-gold)' }}
                aria-hidden
              />
              <div className="relative h-10 w-10 sm:h-12 sm:w-12 lg:h-14 lg:w-14 rounded-full bg-gradient-to-br from-primary to-primary-dark text-primary-foreground flex items-center justify-center text-sm sm:text-base lg:text-lg font-bold ring-2 ring-background">
                {initials}
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <div className="eyebrow-gold text-[10px] sm:text-[11px]">
                {todayLabel}
              </div>
              <div className="font-display italic text-lg sm:text-2xl lg:text-3xl font-semibold leading-tight truncate text-foreground">
                {greeting}, {firstName}
              </div>
            </div>
          </header>

          {/* Primeiros passos — banner compacto, some sozinho quando concluído */}
          <div className="shrink-0">
            <OnboardingGuide />
          </div>

          <PacotesECobrancas />

          {/* Desktop/Tablet: 2-column main area | Mobile: stacked */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 sm:gap-3 shrink-0">

            {/* LEFT column on lg — Próxima sessão + Stats */}
            <div className="lg:col-span-5 space-y-2 sm:space-y-3">
              {/* Próxima sessão */}
              <button
                onClick={() => navigate('/inicio-app')}
                className="w-full text-left rounded-2xl px-3 sm:px-4 py-2 sm:py-2.5 relative overflow-hidden
                           text-white shadow-sm hover:shadow-md transition active:scale-[0.99]
                           flex items-center gap-2.5 sm:gap-3"
                style={{ background: 'var(--gradient-gold)' }}
              >
                <div className="h-8 w-8 sm:h-10 sm:w-10 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center shrink-0">
                  <Clock className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[9px] sm:text-[10px] font-semibold tracking-[0.2em] uppercase opacity-85 leading-none">
                    Próxima sessão
                  </div>
                  <div className="mt-0.5 text-sm sm:text-base font-semibold leading-tight truncate">
                    {proxima ? proximaPaciente : 'Nenhuma sessão à vista'}
                  </div>
                </div>
                {proxima && proximaQuando ? (
                  <div className="text-[11px] sm:text-sm font-semibold opacity-95 whitespace-nowrap shrink-0">
                    {proximaQuando}
                  </div>
                ) : null}
                <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4 opacity-80 shrink-0" />
              </button>

              {/* Stats inline */}
              <section className="grid grid-cols-3 gap-2">
                <StatChip label="Hoje" value={stats?.hoje ?? 0} accent carregando={carregandoNumeros} />
                <StatChip label="Pacientes" value={stats?.pacientes ?? 0} carregando={carregandoNumeros} />
                <StatChip label="Avaliações" value={stats?.avaliacoes ?? 0} carregando={carregandoNumeros} />
              </section>
            </div>

            {/* RIGHT column on lg — Tiles principais */}
            <section className="lg:col-span-7 grid grid-cols-2 gap-2 sm:gap-3">
              <button
                onClick={() => navigate('/agenda')}
                className="h-28 sm:h-32 lg:h-full lg:min-h-[150px] rounded-2xl p-3.5 sm:p-4 text-left flex flex-col justify-between relative overflow-hidden
                           bg-gradient-to-br from-primary to-primary-dark text-primary-foreground shadow-md
                           hover:shadow-lg transition active:scale-[0.98]"
              >
                <span className="pointer-events-none absolute -right-7 -top-7 h-20 w-20 rounded-full bg-white/10 blur-xl" aria-hidden />
                <div className="flex items-center justify-between">
                  <div className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl bg-white/15 backdrop-blur flex items-center justify-center">
                    <CalendarDays className="h-4 w-4 sm:h-5 sm:w-5" />
                  </div>
                  <ArrowRight className="h-4 w-4 opacity-70" />
                </div>
                <div>
                  <div className="text-[9px] sm:text-[10px] font-semibold tracking-[0.18em] uppercase opacity-75">Minha agenda</div>
                  <div className="text-lg sm:text-xl lg:text-2xl font-bold leading-tight">Agenda</div>
                  {carregandoNumeros
                    ? <Skeleton className="mt-1 h-3 w-24 bg-white/25" />
                    : <div className="text-[11px] sm:text-xs opacity-85 mt-0.5 truncate">{agendaSub}</div>}
                </div>
              </button>

              <button
                onClick={() => navigate('/crm?tab=inbox')}
                className={cn(
                  "h-28 sm:h-32 lg:h-full lg:min-h-[150px] rounded-2xl p-3.5 sm:p-4 text-left flex flex-col justify-between relative overflow-hidden",
                  "bg-card border border-border/40 shadow-sm hover:shadow-md transition active:scale-[0.98]",
                  pulseRing(urgency(alerts?.whatsapp ?? 0, 5)),
                )}
              >
                <div className="flex items-center justify-between">
                  <div className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl bg-accent/10 flex items-center justify-center text-accent">
                    <MessageCircle className="h-4 w-4 sm:h-5 sm:w-5" />
                  </div>
                  {alerts?.whatsapp ? (
                    <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold flex items-center justify-center shadow-sm">
                      {alerts.whatsapp > 99 ? '99+' : alerts.whatsapp}
                    </span>
                  ) : (
                    <ArrowRight className="h-4 w-4 text-muted-foreground/50" />
                  )}
                </div>
                <div>
                  <div className="text-[9px] sm:text-[10px] font-semibold tracking-[0.18em] uppercase text-muted-foreground">Atendimento</div>
                  <div className="text-lg sm:text-xl lg:text-2xl font-bold leading-tight text-foreground">Zap &amp; CRM</div>
                  <div className="text-[11px] sm:text-xs text-muted-foreground mt-0.5 truncate">WhatsApp · Pipeline · Tráfego</div>
                </div>
              </button>
            </section>
          </div>

          <NotasFiscaisNaHoje />

          <div className="shrink-0">
            <CartoesDeCuidadoNaHoje />
          </div>

          {/* Upcoming sessions (2nd+) + Atalhos */}
          {(proximasList.length > 1 || atalhos.length > 0) && (
            <section className="flex-1 min-h-[12rem] flex flex-col gap-2 sm:gap-3 overflow-y-auto">

              {/* Próximas sessões (da 2ª em diante) */}
              {proximasList.length > 1 && (
                <div className="space-y-1.5 shrink-0">
                  <SectionLabel>Próximas sessões</SectionLabel>
                  <div className="space-y-1">
                    {proximasList.slice(1, 4).map(s => {
                      const d = new Date(s.data_inicio);
                      const pac = s.pacientes;
                      const nome = pac
                        ? `${pac.nome || ''} ${pac.sobrenome || ''}`.trim()
                        : (s.titulo || 'Sessão agendada');
                      const quando = isToday(d)
                        ? `Hoje · ${format(d, 'HH:mm')}`
                        : isTomorrow(d)
                          ? `Amanhã · ${format(d, 'HH:mm')}`
                          : format(d, "EEE d · HH:mm", { locale: ptBR });
                      return (
                        <button
                          key={s.id}
                          onClick={() => navigate('/agenda')}
                          className="w-full flex items-center gap-3 px-3 py-2 rounded-xl bg-card border border-border/40 shadow-xs hover:shadow-sm hover:border-border transition-all text-left active:scale-[0.99]"
                        >
                          <div className="h-7 w-7 rounded-lg bg-primary/8 flex items-center justify-center shrink-0">
                            <CalendarDays className="h-3.5 w-3.5 text-primary" />
                          </div>
                          <span className="flex-1 text-xs font-semibold truncate text-foreground">{nome}</span>
                          <span className="text-[10px] font-medium text-muted-foreground whitespace-nowrap shrink-0">{quando}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Atalhos configuráveis */}
              {atalhos.length > 0 && (
                <div className="flex-1 min-h-0 flex flex-col gap-1.5">
                  <SectionLabel>Atalhos</SectionLabel>
                  <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 auto-rows-min content-start">
                    {atalhos.map(a => (
                      <PillBtn
                        key={a.id}
                        icon={a.icon}
                        label={a.label}
                        urgency={a.id === 'dashboard' ? urgency((alerts?.whatsapp ?? 0) + (proxima ? 1 : 0), 5) : undefined}
                        badge={a.id === 'chancela' ? chancelaPendentes : undefined}
                        onClick={() => navigate(a.to)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          <PainelAtencaoHoje />
        </div>
      </div>
    </AppLayout>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-1 text-[10px] font-semibold tracking-[0.2em] uppercase text-muted-foreground">
      {children}
    </div>
  );
}

function PillBtn({
  icon: Icon, label, onClick, badge, urgency,
}: {
  icon: LucideIcon; label: string; onClick: () => void;
  badge?: number; urgency?: 'high' | 'low';
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "min-h-[3.25rem] rounded-2xl bg-card border border-border/40 px-3 sm:px-4 flex items-center gap-2.5 sm:gap-3 relative",
        "shadow-xs hover:shadow-md hover:border-border hover:-translate-y-0.5 transition-all active:scale-[0.98]",
        pulseRing(urgency),
      )}
    >
      <div className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl bg-primary/8 flex items-center justify-center text-primary shrink-0 relative">
        <Icon className="h-4 w-4 sm:h-4 sm:w-4" />
        {badge ? (
          <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-destructive text-destructive-foreground text-[9px] font-bold flex items-center justify-center shadow-sm">
            {badge > 9 ? '9+' : badge}
          </span>
        ) : null}
      </div>
      <span className="text-xs sm:text-sm font-semibold truncate">{label}</span>
    </button>
  );
}
