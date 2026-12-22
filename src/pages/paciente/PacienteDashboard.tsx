import { useEffect, useState, lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import {
  CalendarDays, ChevronRight,
  Trophy, Star, Flame, ClipboardList, Fingerprint, Loader2, Sparkles, Clock,
  CheckCircle2, Circle, ClipboardCheck,
} from 'lucide-react';
import { format, parseISO, differenceInDays } from '@/lib/dateSafe';
import { ptBR } from 'date-fns/locale';
import { motion } from 'framer-motion';
import PacienteLayout from '@/components/paciente/PacienteLayout';
import ProtectedPatientRoute from '@/components/paciente/ProtectedPatientRoute';
import PortalSkeleton from '@/components/paciente/PortalSkeleton';
import PortalErrorState from '@/components/paciente/PortalErrorState';
const PatientIntegratedDashboard = lazy(() => import('@/components/paciente/PatientIntegratedDashboard'));
const MyIDResult = lazy(() => import('@/components/myid/MyIDResult').then(m => ({ default: m.MyIDResult })));
const JornadaPacienteCard = lazy(() => import('@/components/paciente/JornadaPacienteCard'));
const PlanoPersonalizadoSection = lazy(() => import('@/pages/paciente/PacientePlanoIA').then(m => ({ default: m.PlanoPersonalizadoSection })));
import EvolucaoAoVivoResultado from '@/components/paciente/EvolucaoAoVivoResultado';
import MyIDPDFButton from '@/components/paciente/MyIDPDFButton';
import BloqueioPortalCard from '@/components/paciente/BloqueioPortalCard';
import { usePacienteNotifications } from '@/hooks/usePacienteNotifications';
import ReacaoPosSessaoCard from '@/components/paciente/ReacaoPosSessaoCard';
import { useWellnessAccess } from '@/hooks/useWellnessAccess';
import { CAMINHO_CHECKIN, useCheckinSerie } from '@/hooks/useCheckinSemanal';
import { NIVEL_LIMITES } from '@/hooks/useRecompensas';
import { calcularPerdaDimensao } from '@/utils/myid/lossTable';
import { scoresDoResultado } from '@/utils/myid/scores';
import { INSTRUMENTOS } from '@/lib/instrumentosClinicos';
import {
  TEXTO_DO_QUESTIONARIO, cartaoDeRefazer, cartaoDeResponder, montarFunilDoInicio,
  type CartaoDeQuestionario, type FunilDoInicio, type LinhaComRespostas,
} from '@/lib/proximoPassoQuestionario';
import { adiarCartao, estaAdiado, lerAdiados, type Adiados, type CartaoAdiavel } from '@/lib/adiamentoDoCartao';
import { frasesDosRascunhos } from '@/lib/rascunhoQuestionario';
import CartaoQuestionarioDoInicio from '@/components/paciente/CartaoQuestionarioDoInicio';
import { CAMINHO_MAPA, caminhoParaResponder } from '@/utils/myid/mapaCliente';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

interface PacienteInfo {
  id: string;
  nome: string;
  sobrenome: string;
}

interface Agendamento {
  id: string;
  data_inicio: string;
  data_fim: string;
  titulo: string | null;
  status: string;
  tipo_atendimento: string | null;
}

// Escala ÚNICA de níveis — a mesma do banco (calcular_nivel_paciente) e das
// Recompensas: bronze 0 · prata 200 · ouro 500 · platina 1000 · diamante 2000.
// Limiares vêm da MESMA fonte das Recompensas (NIVEL_LIMITES) — uma escala só.
function getLevel(xp: number) {
  if (xp >= NIVEL_LIMITES.diamante) return { label: 'Diamante', color: 'text-cyan-500',   icon: Trophy, next: null };
  if (xp >= NIVEL_LIMITES.platina)  return { label: 'Platina',  color: 'text-slate-400',  icon: Trophy, next: NIVEL_LIMITES.diamante };
  if (xp >= NIVEL_LIMITES.ouro)     return { label: 'Ouro',     color: 'text-yellow-600', icon: Trophy, next: NIVEL_LIMITES.platina };
  if (xp >= NIVEL_LIMITES.prata)    return { label: 'Prata',    color: 'text-slate-500',  icon: Star,   next: NIVEL_LIMITES.ouro };
  return                              { label: 'Bronze',   color: 'text-amber-700',  icon: Flame,  next: NIVEL_LIMITES.prata };
}

const fadeUp = {
  hidden: { opacity: 0, y: 14 },
  visible: (i: number) => ({
    opacity: 1, y: 0,
    transition: { delay: i * 0.06, duration: 0.35, ease: 'easeOut' as const },
  }),
};

function V({ i, children }: { i: number; children: React.ReactNode }) {
  return (
    <motion.div variants={fadeUp} initial="hidden" animate="visible" custom={i}>
      {children}
    </motion.div>
  );
}

export default function PacienteDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [paciente, setPaciente] = useState<PacienteInfo | null>(null);
  const [proximasConsultas, setProximasConsultas] = useState<Agendamento[]>([]);
  const [stats, setStats] = useState({ avaliacoes: 0, consultas: 0, diarios: 0, pendentes: 0, vocais: 0 });
  const [loading, setLoading] = useState(true);
  const [semVinculo, setSemVinculo] = useState(false);
  const [erroCarregar, setErroCarregar] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [showMyIdPrompt, setShowMyIdPrompt] = useState(false);
  const [myIdPromptType, setMyIdPromptType] = useState<'first' | 'monthly'>('first');
  const [historiaContada, setHistoriaContada] = useState(false);
  const [myidConcluido, setMyidConcluido] = useState(false);
  const [lastMyId, setLastMyId] = useState<any>(null);
  const [nDicas, setNDicas] = useState(0);
  // Início em 3 abas: Passos (o que fazer) · Jornada (gamificação IA) · Resultados.
  const [aba, setAba] = useState<'passos' | 'jornada' | 'resultados'>('passos');
  const [abaTocada, setAbaTocada] = useState(false);
  // Sub-abas dentro da Jornada: as metas do dia OU os planos personalizados.
  const [focos, setFocos] = useState<{ oportunidade: string; atencao: string | null } | null>(null);
  const [funilInicio, setFunilInicio] = useState<FunilDoInicio | null>(null);
  const [adiados, setAdiados] = useState<Adiados>({});

  const notifications = usePacienteNotifications(user?.id);
  const { isFree, isInTrial, trialDiasRestantes, emCarencia, bloqueadoClinico, diasRestantesCarencia } = useWellnessAccess();
  const [profissional, setProfissional] = useState<{ nome?: string; whatsapp?: string }>({});

  // Nº de exames presenciais do cliente (bioimpedância, pisada, dinamometria) —
  // para o passo "Exames presenciais" do checklist.
  const { data: nExames = 0 } = useQuery({
    queryKey: ['exames-presenciais-count', paciente?.id],
    enabled: !!paciente?.id,
    queryFn: async () => {
      const { count } = await (supabase as any).from('exames_presenciais')
        .select('id', { count: 'exact', head: true }).eq('paciente_id', paciente!.id);
      return count || 0;
    },
  });

  // Check-in semanal: o Início só o oferece quando a consulta deu certo (sem a tabela, some).
  const checkin = useCheckinSerie(paciente?.id);

  // "Agora não" nos cartões de questionário: guardado só neste aparelho.
  useEffect(() => {
    if (paciente?.id) setAdiados(lerAdiados(paciente.id));
  }, [paciente?.id]);

  useEffect(() => {
    if (!user) return;

    const fetchData = async () => {
      setErroCarregar(false);
      try {
        const { data: pac, error: pacError } = await supabase
          .from('pacientes')
          .select('id, nome, sobrenome, terapeuta_id, cadastro_status, xp_total, historico_clinico')
          .eq('user_id', user.id)
          .maybeSingle();
        if (pacError) throw pacError;

        // Cliente autocadastrado ainda sem vínculo com um profissional: em vez de
        // um dashboard vazio e mudo, mostramos um convite para se conectar.
        if (!pac) { setSemVinculo(true); return; }

        if ((pac as any).cadastro_status === 'pendente_paciente') {
          navigate('/paciente/completar-cadastro', { replace: true });
          return;
        }

        setPaciente(pac);

        if (pac.terapeuta_id) {
          const { data: prof } = await supabase
            .from('profiles')
            .select('nome, sobrenome, telefone')
            .eq('user_id', pac.terapeuta_id)
            .maybeSingle();
          if (prof) setProfissional({ nome: [prof.nome, prof.sobrenome].filter(Boolean).join(' '), whatsapp: prof.telefone ?? undefined });
        }

        const now = new Date().toISOString();

        const [agendaRes, avalRes, sessaoRes, diarioRes, pendentesRes, lastMyIdRes, avalVozRes, historiaRes, dicasRes, questClinRes, identidadeRes] = await Promise.all([
          supabase.from('agendamentos')
            .select('id, data_inicio, data_fim, titulo, status, tipo_atendimento')
            .eq('paciente_id', pac.id)
            .gte('data_inicio', now)
            .in('status', ['confirmado', 'pendente'])
            .order('data_inicio', { ascending: true })
            .limit(3),
          supabase.from('avaliacoes_identidade')
            .select('id', { count: 'exact', head: true })
            .eq('paciente_id', pac.id),
          supabase.from('controle_sessoes')
            .select('id', { count: 'exact', head: true })
            .eq('paciente_id', pac.id)
            .eq('status', 'realizada'),
          supabase.from('daily_logs')
            .select('id', { count: 'exact', head: true })
            .eq('paciente_id', pac.id),
          supabase.from('myid_avaliacoes')
            .select('id', { count: 'exact', head: true })
            .eq('paciente_id', pac.id)
            .neq('status', 'concluido'),
          supabase.from('myid_avaliacoes')
            .select('id, updated_at, resultado_processado, respostas_brutas, terapeuta_id')
            .eq('paciente_id', pac.id)
            .eq('status', 'concluido')
            .order('updated_at', { ascending: false })
            .limit(1),
          supabase.from('avaliacoes_voz')
            .select('id', { count: 'exact', head: true })
            .eq('paciente_id', pac.id),
          supabase.from('avaliacoes_voz')
            .select('resultado')
            .eq('paciente_id', pac.id)
            .order('created_at', { ascending: false })
            .limit(20),
          (supabase as any).from('paciente_dicas')
            .select('dicas')
            .eq('paciente_id', pac.id)
            .maybeSingle(),
          (supabase as any).from('questionarios_clinicos')
            .select('instrumento, escore, classificacao, respostas, created_at')
            .eq('paciente_id', pac.id)
            .order('created_at', { ascending: false }),
          // Fallback do MyID importado do app antigo: pode estar só aqui.
          (supabase as any).from('avaliacoes_identidade')
            .select('id, myid_score, myid_analysis, terapeuta_id, created_at')
            .eq('paciente_id', pac.id)
            .order('created_at', { ascending: false })
            .limit(1),
        ]);

        setProximasConsultas(agendaRes.data || []);
        setStats({
          avaliacoes: avalRes.count || 0,
          consultas: sessaoRes.count || 0,
          diarios: diarioRes.count || 0,
          pendentes: pendentesRes.count || 0,
          vocais: avalVozRes.count || 0,
        });
        setHistoriaContada((historiaRes.data || []).some((r: any) => r?.resultado?._meta?.origem === 'portal_paciente_historia'));
        setNDicas(Array.isArray((dicasRes.data as any)?.dicas) ? (dicasRes.data as any).dicas.length : 0);

        const completedMyIds = lastMyIdRes.data || [];
        // Pacientes migrados do app antigo podem ter o MyID SÓ em
        // avaliacoes_identidade — usamos como fallback para o resultado completo.
        const aiRow = (identidadeRes.data || [])[0] || null;
        let effectiveLast: any = completedMyIds[0] || null;
        if (!effectiveLast && aiRow) {
          const an = (aiRow.myid_analysis || {}) as any;
          effectiveLast = {
            id: aiRow.id,
            terapeuta_id: aiRow.terapeuta_id,
            respostas_brutas: {},
            resultado_processado: {
              ...(an && typeof an === 'object' ? an : {}),
              MyID_score: an.MyID_score ?? an.myidScore ?? aiRow.myid_score,
            },
          };
        }
        const temMyid = completedMyIds.length > 0 || !!aiRow;
        setMyidConcluido(temMyid);
        setLastMyId(effectiveLast);

        // Focos da avaliação (mesma lógica do painel MyID): maior oportunidade
        // e ponto de atenção — mostrados DENTRO do card "Sua avaliação gerou..."
        const sc = scoresDoResultado(effectiveLast?.resultado_processado);
        if (sc) {
          const fatores = [
            { label: 'Melhorar o sono', p: calcularPerdaDimensao('R', 10 - sc.R).perda_pontos },
            { label: 'Beber mais água', p: calcularPerdaDimensao('HID', 10 - sc.HID).perda_pontos },
            { label: 'Mais movimento', p: calcularPerdaDimensao('AF', 10 - sc.AF).perda_pontos },
            { label: 'Ajustar a alimentação', p: calcularPerdaDimensao('NUT', 10 - sc.NUT).perda_pontos },
            { label: 'Reduzir a ansiedade', p: calcularPerdaDimensao('P', sc.P).perda_pontos },
            { label: 'Vencer a inércia', p: calcularPerdaDimensao('I', sc.I).perda_pontos },
            { label: 'Reduzir a dor', p: calcularPerdaDimensao('D', sc.D).perda_pontos },
            { label: 'Melhorar a rotina', p: calcularPerdaDimensao('C', 10 - sc.C).perda_pontos },
            { label: 'Cuidar da postura', p: calcularPerdaDimensao('ERG', 10 - sc.ERG).perda_pontos },
          ].filter(f => f.p > 0).sort((a, b) => b.p - a.p);
          if (fatores.length > 0) {
            setFocos({
              oportunidade: fatores[0].label,
              atencao: fatores.length > 1 ? fatores[fatores.length - 1].label : null,
            });
          }

          // Mesma fila do "Seu mapa" (inclui o PHQ-9 depois de um PHQ-4 que indica humor mais baixo).
          setFunilInicio(montarFunilDoInicio(sc, (questClinRes.data as LinhaComRespostas[] | null) ?? []));
        }
        // Prompt do MyID: "primeira vez" só se NÃO houver MyID em nenhuma das
        // tabelas (senão o migrado seria mandado refazer). Reavaliação mensal
        // só quando temos a data (myid_avaliacoes).
        if (!temMyid) {
          setShowMyIdPrompt(true);
          setMyIdPromptType('first');
        } else if (completedMyIds.length > 0) {
          const daysSince = differenceInDays(new Date(), new Date(completedMyIds[0].updated_at));
          if (daysSince >= 30) {
            setShowMyIdPrompt(true);
            setMyIdPromptType('monthly');
          }
        }
      } catch (e) {
        console.error('[PacienteDashboard] fetchData error:', e);
        setErroCarregar(true);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [user, navigate, reloadKey]);

  // XP agora vem SÓ da carteira real (pacientes.xp_total), creditada pela
  // função ganhar_xp em missões/metas/diário/treino/desafios — sem recomputo
  // local nem sobrescrita concorrente.
  const xp = (paciente as any)?.xp_total || 0;
  const level = getLevel(xp);
  const LevelIcon = level.icon;

  const getGreeting = () => {
    const h = new Date().getHours();
    if (h < 12) return 'Bom dia';
    if (h < 18) return 'Boa tarde';
    return 'Boa noite';
  };

  // Checklist "Primeiros passos".
  //  - Histórico CLÍNICO = perguntas de doenças/cirurgias/traumas → alimenta o avatar.
  //  - Histórico de SAÚDE = relato da dor atual (voz/texto), o "contar sua história".
  // Só conta quando foi ENVIADO para revisão — rascunho auto-salvo não gera achados.
  const historicoFeito = !!(paciente as any)?.historico_clinico?.ultimo_envio;
  const cadastroCompleto = (paciente as any)?.cadastro_status !== 'pendente_paciente';
  const questSemPlano = isFree && !isInTrial;
  const proxQuestionario = funilInicio?.pendentes[0] ?? null;
  const questionariosOk = myidConcluido && stats.pendentes === 0 && !proxQuestionario;

  // Núcleo (o que o cliente faz sozinho) — só ele decide se o onboarding acabou.
  const passosNucleo = [
    { done: cadastroCompleto, label: 'Cadastro completo', sub: 'Seus dados básicos', path: '/paciente/perfil' },
    { done: myidConcluido, label: 'Avaliação MyID', sub: 'Descubra seu perfil de saúde', path: '/paciente/questionarios' },
    { done: historicoFeito, label: 'Histórico clínico', sub: 'Doenças, cirurgias e traumas — monta seu avatar', path: '/paciente/questionarios?foco=historico' },
    { done: historiaContada, label: 'Histórico de saúde', sub: 'Conte sua dor atual, por voz ou texto', path: '/paciente/historia' },
  ];
  // Extras — aparecem no checklist, mas não travam o "completo" (exames são feitos
  // com o profissional; no free os questionários moram no "Seu mapa").
  const mostrarCheckin = checkin.disponivel;
  const checkinFeito = checkin.respondeuEstaSemana;
  const passosExtras = [
    { done: questionariosOk, label: 'Questionários', sub: proxQuestionario ? `Próximo: ${INSTRUMENTOS[proxQuestionario].sigla} — ${TEXTO_DO_QUESTIONARIO[proxQuestionario].titulo}` : (questSemPlano ? 'Veja o seu mapa e o que responder' : 'PAR-Q+, nutricional e físico'), path: questSemPlano ? CAMINHO_MAPA : '/paciente/questionarios?foco=plano' },
    { done: nExames > 0, label: 'Exames presenciais', sub: 'Bioimpedância, pisada, dinamometria — com seu profissional', path: '/paciente/exames' },
    ...(mostrarCheckin ? [{ done: checkinFeito, label: 'Check-in da semana', sub: '30 segundos: acompanhe sua evolução', path: CAMINHO_CHECKIN }] : []),
  ];
  const onboardingSteps = [...passosNucleo, ...passosExtras];
  const onboardingCompleto = passosNucleo.every(s => s.done);
  const proxPasso = onboardingSteps.findIndex(s => !s.done);

  // PRÓXIMA MELHOR AÇÃO — um único próximo passo, lido do estado do cliente, pra
  // ele nunca ficar sem saber o que fazer. Ordem: onboarding → contexto do dia.
  const agora = new Date();
  const comoQuestionario = (c: CartaoDeQuestionario) => ({
    titulo: c.titulo, sub: c.sub, cta: c.cta, path: caminhoParaResponder(c.instrumento), questionario: c,
  });
  const proximaAcao: { titulo: string; sub: string; cta: string; path: string; questionario?: CartaoDeQuestionario } | null = (() => {
    if (!cadastroCompleto) return { titulo: 'Complete seu cadastro', sub: 'Seus dados básicos para começar', cta: 'Completar', path: '/paciente/perfil' };
    if (!myidConcluido) return { titulo: 'Comece por aqui', sub: 'Descubra seu perfil de saúde com o MyID', cta: 'Fazer meu MyID', path: '/paciente/questionarios' };
    if (!historicoFeito) return { titulo: 'Falta pouco!', sub: 'Conte seu histórico clínico — é o que monta seu avatar', cta: 'Contar histórico', path: '/paciente/questionarios?foco=historico' };
    if (!historiaContada) return { titulo: 'Conte o que te incomoda', sub: 'Sua dor atual, por voz ou texto', cta: 'Contar minha história', path: '/paciente/historia' };
    const prox = proximasConsultas[0];
    if (prox) {
      const horas = (parseISO(prox.data_inicio).getTime() - Date.now()) / 3600000;
      if (horas > 0 && horas < 24) return { titulo: 'Sua consulta é em breve', sub: format(parseISO(prox.data_inicio), "EEE, d 'de' MMM · HH:mm", { locale: ptBR }), cta: 'Ver na agenda', path: '/paciente/agenda' };
    }
    // O que o MyID indicou vem antes do diário: a pessoa acabou de responder o MyID e o diário volta quando a fila do mapa acabar.
    const rascunhos = paciente ? frasesDosRascunhos(paciente.id, agora) : {};
    const doMapa = funilInicio && !estaAdiado(adiados, 'responder', agora) ? cartaoDeResponder(funilInicio, rascunhos) : null;
    if (doMapa) return comoQuestionario(doMapa);
    if (!notifications.diarioHoje) return { titulo: 'Como você está hoje?', sub: 'Registre seu dia em menos de 1 minuto', cta: 'Registrar', path: '/paciente/diario' };
    if (showMyIdPrompt && myIdPromptType === 'monthly') return { titulo: 'Hora de atualizar seu MyID', sub: 'Já faz um mês — veja como você evoluiu', cta: 'Atualizar', path: '/paciente/questionarios' };
    if (mostrarCheckin && !checkinFeito) return { titulo: 'Faça seu check-in da semana', sub: '30 segundos: acompanhe sua evolução', cta: 'Fazer check-in', path: CAMINHO_CHECKIN };
    const refazer = funilInicio && !estaAdiado(adiados, 'refazer', agora) ? cartaoDeRefazer(funilInicio, agora, rascunhos) : null;
    if (refazer) return comoQuestionario(refazer);
    return null; // tudo em dia → celebração
  })();

  const adiarQuestionario = (tipo: CartaoAdiavel) => {
    if (!paciente) return;
    setAdiados(adiarCartao(paciente.id, tipo, new Date(), adiados));
    toast('Combinado. Volto a perguntar em 7 dias.');
  };

  const cartaoQuestionario = proximaAcao?.questionario ?? null;

  // Onboarding pronto → o Início abre direto na Jornada (uso diário). Enquanto
  // há passos, abre em "Passos". Respeita a escolha manual do usuário.
  useEffect(() => {
    if (!abaTocada) setAba(onboardingCompleto ? 'jornada' : 'passos');
  }, [onboardingCompleto, abaTocada]);

  if (loading) {
    return (
      <ProtectedPatientRoute>
        <PacienteLayout>
          <PortalSkeleton />
        </PacienteLayout>
      </ProtectedPatientRoute>
    );
  }

  if (erroCarregar) {
    return (
      <ProtectedPatientRoute>
        <PacienteLayout>
          <PortalErrorState onRetry={() => { setErroCarregar(false); setLoading(true); setReloadKey((k) => k + 1); }} mensagem="Não consegui carregar seu início. Verifique sua internet e tente de novo." />
        </PacienteLayout>
      </ProtectedPatientRoute>
    );
  }

  if (semVinculo) {
    return (
      <ProtectedPatientRoute>
        <PacienteLayout>
          <div className="p-6 max-w-md mx-auto min-h-[60vh] flex flex-col items-center justify-center text-center gap-4">
            <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center">
              <Sparkles className="h-6 w-6 text-primary" />
            </div>
            <div>
              <h1 className="text-lg font-bold">Bem-vindo(a)! 👋</h1>
              <p className="text-sm text-muted-foreground mt-1">
                Você ainda não está conectado(a) a um profissional. Encontre o seu para começar sua avaliação e seu acompanhamento.
              </p>
            </div>
            <Button onClick={() => navigate('/paciente/profissionais')} className="gap-1.5">
              <Sparkles className="h-4 w-4" /> Encontrar meu profissional
            </Button>
          </div>
        </PacienteLayout>
      </ProtectedPatientRoute>
    );
  }

  return (
    <ProtectedPatientRoute>
      <PacienteLayout>
        <div className="p-4 md:p-6 max-w-2xl mx-auto space-y-4">

          {/* Hero — saudação, nível e streak */}
          <V i={0}>
            <div className="relative overflow-hidden rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-primary to-primary-dark text-white shadow-md">
              <span className="pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-[hsl(42,75%,60%)]/25 blur-2xl" aria-hidden />
              <div className="relative flex items-center gap-3">
                <div className="w-12 h-12 rounded-full p-[2px] shrink-0 bg-gradient-to-tr from-[hsl(42,75%,62%)] to-white/40">
                  <div className="w-full h-full rounded-full bg-primary flex items-center justify-center">
                    <span className="text-sm font-bold text-white">
                      {(paciente?.nome?.[0] || '?').toUpperCase()}{(paciente?.sobrenome?.[0] || '').toUpperCase()}
                    </span>
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-medium text-white/70">{getGreeting()}</p>
                  <h1 className="font-display text-2xl sm:text-3xl text-white truncate leading-tight">
                    {paciente?.nome || '...'}
                  </h1>
                </div>
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 backdrop-blur-sm shrink-0 self-start">
                  <LevelIcon className="h-4 w-4 text-[hsl(42,85%,72%)]" />
                  <span className="text-[11px] font-semibold text-white">{level.label} · {xp} XP</span>
                </div>
              </div>
              {notifications.streak > 1 && (
                <div className="relative mt-3 flex items-center gap-1.5">
                  <Flame className="h-3.5 w-3.5 text-[hsl(28,90%,62%)]" />
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-white/80">
                    {notifications.streak} dias de foco
                  </span>
                </div>
              )}
            </div>
          </V>

          {/* PRÓXIMA MELHOR AÇÃO — um card no topo que sempre diz o que fazer
              agora, para o cliente não se perder entre as abas. */}
          {cartaoQuestionario ? (
            <CartaoQuestionarioDoInicio
              cartao={cartaoQuestionario}
              onAbrir={() => navigate(caminhoParaResponder(cartaoQuestionario.instrumento))}
              onAdiar={() => adiarQuestionario(cartaoQuestionario.tipo)}
            />
          ) : proximaAcao ? (
            <button
              onClick={() => navigate(proximaAcao.path)}
              className="w-full rounded-2xl bg-primary text-primary-foreground p-4 flex items-center gap-3 text-left shadow-sm active:scale-[0.99]"
            >
              <div className="w-10 h-10 rounded-xl bg-primary-foreground/15 flex items-center justify-center shrink-0">
                <Sparkles className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider opacity-80">Seu próximo passo</p>
                <p className="text-sm font-bold leading-tight">{proximaAcao.titulo}</p>
                <p className="text-xs opacity-90 leading-tight mt-0.5">{proximaAcao.sub}</p>
              </div>
              <span className="text-xs font-bold shrink-0 whitespace-nowrap">{proximaAcao.cta} →</span>
            </button>
          ) : checkin.isLoading ? null : (
            <div className="w-full rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/20 p-4 flex items-center gap-3">
              <span className="text-2xl shrink-0">🔥</span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-emerald-800 dark:text-emerald-300">Você está em dia!</p>
                <p className="text-xs text-emerald-700 dark:text-emerald-400">
                  {notifications.streak > 1 ? `${notifications.streak} dias de foco — continue assim!` : 'Tudo certo por hoje. Continue assim!'}
                </p>
              </div>
            </div>
          )}

          {/* Início em 3 abas: Passos (o que fazer) · Jornada (gamificação da IA,
              completa para free e premium) · Resultados (MyID, avatar, planos —
              as regras de tier ficam nos próprios blocos). */}
          <Tabs value={aba} onValueChange={(v) => { setAbaTocada(true); setAba(v as typeof aba); }}>
            <TabsList className="w-full grid grid-cols-3">
              <TabsTrigger value="passos">Passos</TabsTrigger>
              <TabsTrigger value="jornada">Jornada</TabsTrigger>
              <TabsTrigger value="resultados">Resultados</TabsTrigger>
            </TabsList>
          </Tabs>

          {/* JORNADA — sub-abas: metas do dia OU planos personalizados */}
          {aba === 'jornada' && (
            <>
              {paciente && (
                <Suspense fallback={<div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}>
                  <JornadaPacienteCard pacienteId={paciente.id} />
                </Suspense>
              )}
              {/* Atalho simples para o plano (que "mora" em "Plano de tratamento") —
                  sem sub-aba dedicada só para redirecionar. */}
              <button
                onClick={() => navigate('/paciente/exercicios')}
                className="w-full rounded-xl border border-dashed p-3 text-center text-xs font-medium text-muted-foreground hover:bg-muted/40 transition-colors"
              >
                Ver meus planos personalizados (treino, nutrição) →
              </button>
            </>
          )}

          {/* Onboarding — primeiros passos (some quando tudo feito) */}
          {aba === 'passos' && !onboardingCompleto && (
            <V i={1}>
              <Card className="border-primary/20 bg-primary/[0.03]">
                <CardContent className="p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-primary mb-3">
                    Seus primeiros passos
                  </p>
                  <div className="space-y-3">
                    {onboardingSteps.map((step, idx) => {
                      const isNext = idx === proxPasso;
                      return (
                        <button
                          key={idx}
                          disabled={step.done}
                          onClick={() => !step.done && navigate(step.path)}
                          className={cn(
                            'w-full flex items-center gap-3 text-left transition-all rounded-xl px-3 py-2.5',
                            step.done
                              ? 'opacity-50 cursor-default'
                              : isNext
                              ? 'bg-primary/8 hover:bg-primary/12 active:scale-[0.98]'
                              : 'hover:bg-muted/60 active:scale-[0.98]',
                          )}
                        >
                          {step.done
                            ? <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" />
                            : <Circle className={cn('h-5 w-5 shrink-0', isNext ? 'text-primary' : 'text-muted-foreground/40')} />
                          }
                          <div className="flex-1 min-w-0">
                            <p className={cn('text-sm font-semibold truncate', step.done ? 'line-through text-muted-foreground' : 'text-foreground')}>
                              {step.label}
                            </p>
                            {!step.done && (
                              <p className="text-[11px] text-muted-foreground truncate">{step.sub}</p>
                            )}
                          </div>
                          {isNext && <ChevronRight className="h-4 w-4 text-primary shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            </V>
          )}

          {/* Check-in antes do MyID é permitido, mas só como atalho secundário: o MyID
              continua sendo o primeiro passo (a próxima ação acima não muda). */}
          {aba === 'passos' && mostrarCheckin && !myidConcluido && !checkinFeito && (
            <V i={2}>
              <button
                onClick={() => navigate(CAMINHO_CHECKIN)}
                className="w-full rounded-xl border border-border/60 bg-card p-3 flex items-center gap-3 text-left hover:bg-muted/40 transition-colors active:scale-[0.99]"
              >
                <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                  <ClipboardCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-foreground">Check-in da semana (30 s)</p>
                  <p className="text-[11px] text-muted-foreground">Você já pode fazer agora; o MyID continua sendo o seu primeiro passo</p>
                </div>
                <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
              </button>
            </V>
          )}

          {/* O card "Sua avaliação gerou isto" (próximo questionário / jornada /
              treino) saiu daqui: era redundante. Questionários e exames já são
              passos do checklist acima; a Jornada e os planos ficam na aba
              Jornada. */}

          {/* Sem terapeuta vinculado: convite ao marketplace (fluxo aprovado —
              premium terá o avatar montado por um profissional) */}
          {aba === 'passos' && paciente && !(paciente as any).terapeuta_id && (
            <V i={1}>
              <button
                onClick={() => navigate('/paciente/profissionais')}
                className="w-full rounded-2xl border border-[hsl(var(--gold)/0.35)] bg-[hsl(var(--gold)/0.06)] p-4 flex items-center gap-3 hover:bg-[hsl(var(--gold)/0.12)] transition-colors text-left active:scale-[0.99]"
              >
                <div className="w-10 h-10 rounded-xl bg-gradient-gold flex items-center justify-center shadow-xs shrink-0">
                  <Sparkles className="h-5 w-5 text-white" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-foreground">Conecte-se a um profissional</p>
                  <p className="text-[11px] text-muted-foreground">
                    Um profissional monta seu Avatar Clínico, revisa sua avaliação e acompanha você de perto
                  </p>
                </div>
                <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
              </button>
            </V>
          )}

          {/* Bloqueio total */}
          {bloqueadoClinico && (
            <V i={2}>
              <BloqueioPortalCard
                whatsappProfissional={profissional.whatsapp}
                nomeProfissional={profissional.nome}
              />
            </V>
          )}

          {/* Período de carência */}
          {emCarencia && (
            <V i={2}>
              <Card className="border-amber-200 dark:border-amber-800/40 bg-amber-50 dark:bg-amber-950/40">
                <CardContent className="p-4 flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-900/25 flex items-center justify-center shrink-0">
                    <Clock className="h-4 w-4 text-amber-700" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-amber-900">
                      Período de carência — {diasRestantesCarencia ?? 0} {diasRestantesCarencia === 1 ? 'dia' : 'dias'} restantes
                    </p>
                    <p className="text-[11px] text-amber-800/80 mt-0.5">
                      Seu pacote terminou. O portal segue aberto para acompanhamento, mas seu profissional não pode adicionar novas atividades.
                    </p>
                  </div>
                </CardContent>
              </Card>
            </V>
          )}

          {/* Reação pós-sessão — feedback imediato (alta prioridade) */}
          {paciente && (
            <V i={3}>
              <ReacaoPosSessaoCard pacienteId={paciente.id} />
            </V>
          )}

          {/* Próxima sessão */}
          {proximasConsultas.length > 0 && (
            <V i={4}>
              <button
                onClick={() => navigate('/paciente/agenda')}
                className="w-full rounded-2xl border border-[hsl(var(--gold)/0.35)] bg-[hsl(var(--gold)/0.06)] p-4 flex items-center justify-between gap-3 hover:bg-[hsl(var(--gold)/0.12)] transition-colors text-left active:scale-[0.99]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-gradient-gold flex items-center justify-center shadow-xs shrink-0">
                    <CalendarDays className="h-5 w-5 text-white" />
                  </div>
                  <div className="min-w-0">
                    <p className="eyebrow-gold mb-0.5">Próxima Sessão</p>
                    <p className="text-sm font-semibold text-foreground truncate">
                      {format(parseISO(proximasConsultas[0].data_inicio), "EEE, d MMM · HH:mm", { locale: ptBR })}
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-muted-foreground/50 shrink-0" />
              </button>
            </V>
          )}

          {/* Questionários pendentes */}
          {aba === 'passos' && stats.pendentes > 0 && (
            <V i={5}>
              <Card
                className="border-primary/30 bg-primary/5 cursor-pointer hover:shadow-sm transition-shadow"
                onClick={() => navigate('/paciente/questionarios')}
              >
                <CardContent className="p-3 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                    <ClipboardList className="h-4 w-4 text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-foreground">
                      {stats.pendentes} questionário{stats.pendentes > 1 ? 's' : ''} pendente{stats.pendentes > 1 ? 's' : ''}
                    </p>
                    <p className="text-[10px] text-muted-foreground">Toque para responder</p>
                  </div>
                  <ChevronRight className="h-4 w-4 text-primary" />
                </CardContent>
              </Card>
            </V>
          )}

          {/* Prompt MyID — reavaliação mensal (1ª vez já fica coberta pelo checklist de onboarding) */}
          {aba === 'passos' && showMyIdPrompt && stats.pendentes === 0 && (myIdPromptType === 'monthly' || onboardingCompleto) && (
            <V i={6}>
              <Card className="border-0 shadow-md overflow-hidden"
                style={{ background: 'linear-gradient(135deg, hsl(var(--accent)) 0%, hsl(var(--primary)) 100%)' }}
              >
                <CardContent className="p-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                      <Sparkles className="h-5 w-5 text-primary-foreground" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="text-sm font-black text-primary-foreground">
                        {myIdPromptType === 'first' ? 'Descubra seu MyID!' : 'Hora de atualizar seu MyID!'}
                      </h3>
                      <p className="text-[11px] text-primary-foreground/70 mt-0.5">
                        {myIdPromptType === 'first'
                          ? 'Responda seu primeiro questionário MyID para conhecer seu perfil de saúde e receber orientações personalizadas.'
                          : 'Já faz mais de 30 dias desde sua última avaliação. Atualize para acompanhar sua evolução!'}
                      </p>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="mt-2 h-7 text-xs font-bold bg-white/20 hover:bg-white/30 text-primary-foreground border-0"
                        onClick={() => navigate('/paciente/questionarios')}
                      >
                        <Fingerprint className="h-3.5 w-3.5 mr-1" />
                        {myIdPromptType === 'first' ? 'Responder agora' : 'Atualizar MyID'}
                        <ChevronRight className="h-3.5 w-3.5 ml-1" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </V>
          )}

          {/* Dashboard MyID (gráfico + evolução) */}
          <V i={7}>
            {aba === 'resultados' && paciente && (
              <Suspense fallback={
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              }>
                <PatientIntegratedDashboard pacienteId={paciente.id} serviceType="identidade" />
              </Suspense>
            )}
          </V>

          {/* Meu resultado completo — já ABERTO logo abaixo do gráfico MyID
              (versão completa/em linguagem simples do que o gráfico resume) */}
          {aba === 'resultados' && myidConcluido && paciente && lastMyId?.resultado_processado && (
            <V i={7}>
              <div className="space-y-1">
                <p className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
                  <Fingerprint className="h-3.5 w-3.5" /> Meu resultado completo
                </p>
                <div className="bg-card p-4 rounded-xl border shadow-sm">
                  <EvolucaoAoVivoResultado pacienteId={paciente.id} />
                  <Suspense fallback={<div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}>
                    <MyIDResult
                      result={lastMyId.resultado_processado}
                      rawData={lastMyId.respostas_brutas}
                      pacienteId={paciente.id}
                      terapeutaId={lastMyId.terapeuta_id}
                      avaliacaoId={lastMyId.id}
                    />
                  </Suspense>
                </div>
              </div>
            </V>
          )}

          {/* Recompensas — parte da Jornada */}
          {aba === 'jornada' && (
          <V i={12}>
            <button
              onClick={() => navigate('/paciente/recompensas')}
              className="w-full flex items-center gap-3 p-4 rounded-xl border border-border/40 bg-gradient-to-r from-amber-50 to-yellow-50 hover:shadow-md transition-shadow text-left active:scale-[0.99]"
            >
              <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/25 flex items-center justify-center">
                <Trophy className="w-5 h-5 text-amber-700" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-sm">Suas recompensas</div>
                <div className="text-[11px] text-muted-foreground">Troque XP por benefícios reais</div>
              </div>
              <ChevronRight className="w-4 h-4 text-muted-foreground" />
            </button>
          </V>
          )}

          {/* Upgrade Wellness — mostrado depois do valor, não antes */}
          {aba === 'resultados' && isFree && (
            <V i={12}>
              <Card
                className="border-0 shadow-md overflow-hidden cursor-pointer"
                style={{ background: 'linear-gradient(135deg, hsl(var(--primary)) 0%, hsl(var(--accent)) 100%)' }}
                onClick={() => navigate('/paciente/plano')}
              >
                <CardContent className="p-4 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                    <Sparkles className="h-5 w-5 text-primary-foreground" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="text-sm font-black text-primary-foreground">
                      {isInTrial
                        ? `Trial Premium ativo — ${trialDiasRestantes} ${trialDiasRestantes === 1 ? 'dia restante' : 'dias restantes'}`
                        : 'Desbloqueie tudo com Wellness Premium'}
                    </h3>
                    <p className="text-[11px] text-primary-foreground/75 mt-0.5">
                      {isInTrial
                        ? 'Você tem acesso completo. Assine para continuar após o trial.'
                        : 'Exercícios, protocolos, missões completas e 1 consulta/mês.'}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 text-primary-foreground/80 shrink-0" />
                </CardContent>
              </Card>
            </V>
          )}

          {/* PDF MyID */}
          {aba === 'resultados' && (
          <V i={13}>
            <MyIDPDFButton />
          </V>
          )}

          {/* Outras consultas */}
          {aba === 'resultados' && proximasConsultas.length > 1 && (
            <V i={14}>
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-sm font-bold text-foreground">Outras consultas</h2>
                <button onClick={() => navigate('/paciente/agenda')} className="text-[10px] font-semibold text-primary flex items-center gap-0.5">
                  Ver agenda <ChevronRight className="h-3 w-3" />
                </button>
              </div>
              <div className="space-y-1.5">
                {proximasConsultas.slice(1).map((ag) => (
                  <Card key={ag.id} className="hover:shadow-sm transition-shadow">
                    <CardContent className="p-2.5 flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                        <CalendarDays className="h-4 w-4 text-primary" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-foreground truncate">
                          {ag.titulo || ag.tipo_atendimento || 'Consulta'}
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          {format(parseISO(ag.data_inicio), "EEE, d MMM · HH:mm", { locale: ptBR })}
                        </p>
                      </div>
                      <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-full ${
                        ag.status === 'confirmado' ? 'bg-emerald-100 dark:bg-emerald-900/25 text-emerald-700 dark:text-emerald-300' : 'bg-amber-100 dark:bg-amber-900/25 text-amber-700 dark:text-amber-300'
                      }`}>
                        {ag.status === 'confirmado' ? '✓' : '⏳'}
                      </span>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </V>
          )}

        </div>
      </PacienteLayout>
    </ProtectedPatientRoute>
  );
}
