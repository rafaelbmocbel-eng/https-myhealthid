import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import PdfProntoDialog from "@/components/PdfProntoDialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { Suspense } from "react";
import ProfessionalGuard from "./components/PatientGuard";
import ModuloGuard from "./components/planos/ModuloGuard";
import ProtectedPatientRoute from "./components/paciente/ProtectedPatientRoute";
import PortalErrorBoundary from "./components/paciente/PortalErrorBoundary";
import ScrollToTop from "./components/ScrollToTop";
import RouteRestorer from "./components/RouteRestorer";
import AvisoContaExcluida from "./components/AvisoContaExcluida";
import PwaUpdateNotifier from "./components/PwaUpdateNotifier";
import GlobalBackButton from "./components/GlobalBackButton";
import { lazyWithRetry } from "./lib/lazyWithRetry";
import { AuthProvider } from "./contexts/AuthContext";
import { LayoutConfigProvider } from "./contexts/LayoutConfigContext";
import { isAuthLockTimeoutError } from "./lib/authLock";
import TelaDeCarregamento from "./components/TelaDeCarregamento";

// ALL pages lazy-loaded for optimal code-splitting.
// lazyWithRetry tolerates chunk-load errors (stale chunk after a deploy, network
// blip) instead of throwing straight into a white screen.
const Index = lazyWithRetry(() => import("./pages/Index"));
const LandingPublica = lazyWithRetry(() => import("./pages/LandingPublica"));
const LandingProfissional = lazyWithRetry(() => import("./pages/LandingProfissional"));
const DemoMyID = lazyWithRetry(() => import("./pages/DemoMyID"));
const Privacidade = lazyWithRetry(() => import("./pages/Privacidade"));
const Termos = lazyWithRetry(() => import("./pages/Termos"));
const Auth = lazyWithRetry(() => import("./pages/Auth"));
const EscolherAcesso = lazyWithRetry(() => import("./pages/EscolherAcesso"));
const NotFound = lazyWithRetry(() => import("./pages/NotFound"));
const MyIDResponder = lazyWithRetry(() => import("./pages/MyIDResponder"));
const MyIDView = lazyWithRetry(() => import("./pages/MyIDView"));
const DashboardPreview = lazyWithRetry(() => import("./pages/DashboardPreview"));

const Agenda = lazyWithRetry(() => import("./pages/Agenda"));
const Pacientes = lazyWithRetry(() => import("./pages/Pacientes"));
const ControleCassi = lazyWithRetry(() => import("./pages/ControleCassi"));
const Dinamometria = lazyWithRetry(() => import("./pages/Dinamometria"));
const Dosagem = lazyWithRetry(() => import("./pages/Dosagem"));
const AnaliseAngular = lazyWithRetry(() => import("./pages/AnaliseAngular"));
const Eletromiografia = lazyWithRetry(() => import("./pages/Eletromiografia"));
const DinamometriaInicio = lazyWithRetry(() => import("./pages/DinamometriaInicio"));
const DinamometriaTreino = lazyWithRetry(() => import("./pages/DinamometriaTreino"));
const ReferenciasDinamometria = lazyWithRetry(() => import("./pages/ReferenciasDinamometria"));
const Aplicacoes = lazyWithRetry(() => import("./pages/Aplicacoes"));
const PacientePerfil = lazyWithRetry(() => import("./pages/PacientePerfil"));
const AvaliacaoPublica = lazyWithRetry(() => import("./pages/AvaliacaoPublica"));
const AgendaPublica = lazyWithRetry(() => import("./pages/AgendaPublica"));
const Configuracoes = lazyWithRetry(() => import("./pages/Configuracoes"));
const MinhaClinica = lazyWithRetry(() => import("./pages/MinhaClinica"));
const AgendaClinica = lazyWithRetry(() => import("./pages/AgendaClinica"));
const AssistenteClinica = lazyWithRetry(() => import("./pages/AssistenteClinica"));
const MinhasVendas = lazyWithRetry(() => import("./pages/MinhasVendas"));
const NotasFiscais = lazyWithRetry(() => import("./pages/NotasFiscais"));
const EquipeDaClinica = lazyWithRetry(() => import("./pages/EquipeDaClinica"));
const EquipeDaPessoa = lazyWithRetry(() => import("./pages/EquipeDaPessoa"));
const PedirAceiteDoTermo = lazyWithRetry(() => import("./pages/PedirAceiteDoTermo"));
const AceitarConviteClinica = lazyWithRetry(() => import("./pages/AceitarConviteClinica"));
const LayoutEditor = lazyWithRetry(() => import("./pages/LayoutEditor"));
const EditarPaciente = lazyWithRetry(() => import("./pages/EditarPaciente"));
const CrmHub = lazyWithRetry(() => import("./pages/CrmHub"));
const FunilPublico = lazyWithRetry(() => import("./pages/FunilPublico"));
const ParceiroResumo = lazyWithRetry(() => import("./pages/ParceiroResumo"));
const Eventos = lazyWithRetry(() => import("./pages/Eventos"));
const EventoPublico = lazyWithRetry(() => import("./pages/EventoPublico"));
const TreinoPublico = lazyWithRetry(() => import("./pages/TreinoPublico"));
const CadastroCliente = lazyWithRetry(() => import("./pages/CadastroCliente"));
const ConvitePublico = lazyWithRetry(() => import("./pages/ConvitePublico"));
const CompletarCadastro = lazyWithRetry(() => import("./pages/CompletarCadastro"));
const Precos = lazyWithRetry(() => import("./pages/Precos"));
const RecuperarSenha = lazyWithRetry(() => import("./pages/RecuperarSenha"));
const NovaSenha = lazyWithRetry(() => import("./pages/NovaSenha"));
const BaseCientifica = lazyWithRetry(() => import("./pages/BaseCientifica"));
const BibliotecaExercicios = lazyWithRetry(() => import("./pages/BibliotecaExercicios"));
const CatalogoEvidencia = lazyWithRetry(() => import("./pages/CatalogoEvidencia"));
const ChancelaEquipe = lazyWithRetry(() => import("./pages/ChancelaEquipe"));
const Hoje = lazyWithRetry(() => import("./pages/Hoje"));
const ClientesSumidos = lazyWithRetry(() => import("./pages/ClientesSumidos"));
const CartoesDosClientes = lazyWithRetry(() => import("./pages/CartoesDosClientes"));
const TrocasDeBonus = lazyWithRetry(() => import("./pages/TrocasDeBonus"));
const ConfiguracoesBonus = lazyWithRetry(() => import("./pages/ConfiguracoesBonus"));
const ExportarDados = lazyWithRetry(() => import("./pages/ExportarDados"));
const Vitrine = lazyWithRetry(() => import("./pages/Vitrine"));
const AuthConfirm = lazyWithRetry(() => import("./pages/AuthConfirm"));

// Vitrine pública do marketplace de terapeutas
const PortalLanding = lazyWithRetry(() => import("./pages/paciente/PortalLanding"));
const VitrinePublica = lazyWithRetry(() => import("./pages/paciente/VitrinePublica"));
const PerfilPublicoTerapeuta = lazyWithRetry(() => import("./pages/paciente/PerfilPublicoTerapeuta"));

// Patient portal (lazy + retry para tolerar chunk-load errors / deploys)
const PacienteLogin = lazyWithRetry(() => import("./pages/paciente/PacienteLogin"));
const PortalGate = lazyWithRetry(() => import("./pages/paciente/PortalGate"));
const PacienteDashboard = lazyWithRetry(() => import("./pages/paciente/PacienteDashboard"));
const PacienteAgenda = lazyWithRetry(() => import("./pages/paciente/PacienteAgenda"));
const PacienteQuestionarios = lazyWithRetry(() => import("./pages/paciente/PacienteQuestionarios"));
const CompletarCadastroPortal = lazyWithRetry(() => import("./pages/paciente/CompletarCadastroPortal"));
const PacientePerfilPage = lazyWithRetry(() => import("./pages/paciente/PacientePerfil"));
const PacienteDiario = lazyWithRetry(() => import("./pages/paciente/PacienteDiario"));
const PacienteCheckin = lazyWithRetry(() => import("./pages/paciente/PacienteCheckin"));
const PacienteMapa = lazyWithRetry(() => import("./pages/paciente/PacienteMapa"));
const PacienteEvolucao = lazyWithRetry(() => import("./pages/paciente/PacienteEvolucao"));
const PacienteExercicios = lazyWithRetry(() => import("./pages/paciente/PacienteExercicios"));
const PacientePlanoIA = lazyWithRetry(() => import("./pages/paciente/PacientePlanoIA"));
const PacienteAvatar = lazyWithRetry(() => import("./pages/paciente/PacienteAvatar"));
const PacienteTreinoCompleto = lazyWithRetry(() => import("./pages/paciente/PacienteTreinoCompleto"));
const PacienteDicas = lazyWithRetry(() => import("./pages/paciente/PacienteDicas"));
const PacientePagamentos = lazyWithRetry(() => import("./pages/paciente/PacientePagamentos"));
const PacienteSaude = lazyWithRetry(() => import("./pages/paciente/PacienteSaude"));
const PacienteExames = lazyWithRetry(() => import("./pages/paciente/PacienteExames"));
const PacienteEventos = lazyWithRetry(() => import("./pages/paciente/PacienteEventos"));
const PacienteChat = lazyWithRetry(() => import("./pages/paciente/PacienteChat"));
const PacientePlano = lazyWithRetry(() => import("./pages/paciente/PacientePlano"));
const PacienteHistoria = lazyWithRetry(() => import("./pages/paciente/PacienteHistoria"));
const PacienteRecompensas = lazyWithRetry(() => import("./pages/paciente/PacienteRecompensas"));
const PacienteCartao = lazyWithRetry(() => import("./pages/paciente/PacienteCartao"));
const PacienteProfissionais = lazyWithRetry(() => import("./pages/paciente/PacienteProfissionais"));
const WellnessCadastro = lazyWithRetry(() => import("./pages/WellnessCadastro"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Cache padrão: 30s "fresh" + 5min em memória → navegação instantânea entre páginas.
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      retry: (failureCount, error) => {
        if (isAuthLockTimeoutError(error)) return failureCount < 5;
        return failureCount < 2;
      },
      retryDelay: (attemptIndex, error) => {
        if (isAuthLockTimeoutError(error)) {
          return Math.min(500 * 2 ** (attemptIndex - 1), 5000);
        }
        return Math.min(1000 * (attemptIndex + 1), 3000);
      },
      refetchOnWindowFocus: false,
      refetchOnReconnect: 'always',
    },
    mutations: {
      retry: (failureCount, error) => isAuthLockTimeoutError(error) && failureCount < 2,
      retryDelay: (attemptIndex) => Math.min(500 * 2 ** (attemptIndex - 1), 3000),
    },
  },
});

function LazyFallback() {
  return <TelaDeCarregamento />;
}

// Prefetch de rotas mais usadas em idle, para navegação instantânea.
if (typeof window !== "undefined") {
  const w = window as Window & { requestIdleCallback?: (cb: () => void) => void };
  const idle = (cb: () => void) =>
    typeof w.requestIdleCallback === "function" ? w.requestIdleCallback(cb) : window.setTimeout(cb, 1500);
  idle(() => {
    void import("./pages/Agenda");
    void import("./pages/Pacientes");
    void import("./pages/PacientePerfil");
    void import("./components/AppLayout");
  });
}

const App = () => (
  <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <PdfProntoDialog />
        <PwaUpdateNotifier />
        <BrowserRouter>
          <ScrollToTop />
          <AuthProvider>
            <LayoutConfigProvider>
            <RouteRestorer />
            <AvisoContaExcluida />
            <GlobalBackButton />
            <Suspense fallback={<LazyFallback />}>
              <Routes>
                <Route path="/" element={<LandingPublica />} />
                <Route path="/inicio-app" element={<ProfessionalGuard><Index /></ProfessionalGuard>} />
                <Route path="/index" element={<Navigate to="/inicio-app" replace />} />
                <Route path="/inicio" element={<Navigate to="/inicio-app" replace />} />
                <Route path="/auth" element={<Auth />} />
                <Route path="/entrar" element={<EscolherAcesso />} />
                {/* Site do PROFISSIONAL (marketing + funcionalidades) — entrada própria,
                    separada da home do cliente. O login em si fica em /auth. */}
                <Route path="/profissional" element={<LandingProfissional />} />
                <Route path="/pro" element={<Navigate to="/profissional" replace />} />
                <Route path="/privacidade" element={<Privacidade />} />
                <Route path="/termos" element={<Termos />} />
                <Route path="/auth/confirm" element={<AuthConfirm />} />
                <Route path="/recuperar-senha" element={<RecuperarSenha />} />
                <Route path="/nova-senha" element={<NovaSenha />} />
                <Route path="/precos" element={<Precos />} />
                <Route path="/demo" element={<DemoMyID />} />
                <Route path="/avaliacoes" element={<Navigate to="/pacientes" replace />} />
                <Route path="/studio-personal-id" element={<Navigate to="/pacientes" replace />} />
                <Route path="/agenda" element={<ProfessionalGuard><Agenda /></ProfessionalGuard>} />
                <Route path="/hoje" element={<ProfessionalGuard><Hoje /></ProfessionalGuard>} />
                <Route path="/clientes-que-sumiram" element={<ProfessionalGuard><ClientesSumidos /></ProfessionalGuard>} />
                <Route path="/cartoes-dos-clientes" element={<ProfessionalGuard><CartoesDosClientes /></ProfessionalGuard>} />
                <Route path="/trocas-de-bonus" element={<ProfessionalGuard><TrocasDeBonus /></ProfessionalGuard>} />
                <Route path="/configuracoes/bonus" element={<ProfessionalGuard><ConfiguracoesBonus /></ProfessionalGuard>} />
                <Route path="/pacientes" element={<ProfessionalGuard><Pacientes /></ProfessionalGuard>} />
                <Route path="/controle-cassi" element={<ProfessionalGuard><ControleCassi /></ProfessionalGuard>} />
                <Route path="/pendencias" element={<Navigate to="/inicio-app" replace />} />
                <Route path="/vitrine" element={<ProfessionalGuard><ModuloGuard modulo="funil_vendas"><Vitrine /></ModuloGuard></ProfessionalGuard>} />
                <Route path="/pacientes/:id" element={<ProfessionalGuard><PacientePerfil /></ProfessionalGuard>} />
                <Route path="/aplicacoes" element={<ProfessionalGuard><ModuloGuard modulo="aplicacoes"><Aplicacoes /></ModuloGuard></ProfessionalGuard>} />
                <Route path="/pacientes/:id/dinamometria" element={<ProfessionalGuard><ModuloGuard modulo="aplicacoes"><Dinamometria /></ModuloGuard></ProfessionalGuard>} />
                <Route path="/pacientes/:id/dinamometria/treino" element={<ProfessionalGuard><ModuloGuard modulo="aplicacoes"><DinamometriaTreino /></ModuloGuard></ProfessionalGuard>} />
                <Route path="/dinamometria" element={<ProfessionalGuard><ModuloGuard modulo="aplicacoes"><DinamometriaInicio /></ModuloGuard></ProfessionalGuard>} />
                <Route path="/dosagem" element={<ProfessionalGuard><ModuloGuard modulo="aplicacoes"><Dosagem /></ModuloGuard></ProfessionalGuard>} />
                <Route path="/analise-angular" element={<ProfessionalGuard><ModuloGuard modulo="aplicacoes"><AnaliseAngular /></ModuloGuard></ProfessionalGuard>} />
                <Route path="/eletromiografia" element={<ProfessionalGuard><ModuloGuard modulo="aplicacoes"><Eletromiografia /></ModuloGuard></ProfessionalGuard>} />
                <Route path="/protocolos" element={<Navigate to="/pacientes" replace />} />

                <Route path="/avaliacao/:token" element={<AvaliacaoPublica />} />
                <Route path="/agenda/:token" element={<AgendaPublica />} />
                <Route path="/myid/responder/:token" element={<MyIDResponder />} />
                <Route path="/myid/ver/:token" element={<MyIDView />} />
                <Route path="/funil/:slug" element={<FunilPublico />} />
                <Route path="/parceiro/:token" element={<ParceiroResumo />} />
                <Route path="/relatorios" element={<Navigate to="/pacientes" replace />} />
                
                <Route path="/crm" element={<ProfessionalGuard><ModuloGuard modulo="crm"><CrmHub /></ModuloGuard></ProfessionalGuard>} />
                <Route path="/crm/inbox" element={<Navigate to="/crm?tab=inbox" replace />} />
                <Route path="/crm/automacoes" element={<Navigate to="/crm?tab=automacoes" replace />} />
                <Route path="/crm/pipeline" element={<Navigate to="/crm?tab=pipeline" replace />} />
                <Route path="/crm/cadencias" element={<Navigate to="/crm?tab=cadencias" replace />} />
                <Route path="/crm/metricas" element={<Navigate to="/crm?tab=metricas" replace />} />
                <Route path="/crm/trafego" element={<Navigate to="/crm?tab=trafego" replace />} />
                <Route path="/eventos" element={<ProfessionalGuard><ModuloGuard modulo="eventos"><Eventos /></ModuloGuard></ProfessionalGuard>} />
                <Route path="/evento/:eventoId" element={<EventoPublico />} />
                <Route path="/treino/:token" element={<TreinoPublico />} />
                <Route path="/cadastro/:slug" element={<CadastroCliente />} />
                <Route path="/convite/:codigo" element={<ConvitePublico />} />
                <Route path="/portaldocliente/completar/:token" element={<CompletarCadastro />} />
                <Route path="/configuracoes" element={<ProfessionalGuard><Configuracoes /></ProfessionalGuard>} />
                <Route path="/clinica" element={<ProfessionalGuard><MinhaClinica /></ProfessionalGuard>} />
                <Route path="/agenda-clinica" element={<ProfessionalGuard><AgendaClinica /></ProfessionalGuard>} />
                <Route path="/equipe-da-clinica" element={<ProfessionalGuard><EquipeDaClinica /></ProfessionalGuard>} />
                <Route path="/equipe-da-clinica/aceite-do-termo" element={<ProfessionalGuard><PedirAceiteDoTermo /></ProfessionalGuard>} />
                <Route path="/equipe-da-clinica/:userId" element={<ProfessionalGuard><EquipeDaPessoa /></ProfessionalGuard>} />
                <Route path="/assistente" element={<ProfessionalGuard><AssistenteClinica /></ProfessionalGuard>} />
                <Route path="/assistente-clinica" element={<ProfessionalGuard><AssistenteClinica /></ProfessionalGuard>} />
                <Route path="/minhas-vendas" element={<ProfessionalGuard><MinhasVendas /></ProfessionalGuard>} />
                <Route path="/notas-fiscais" element={<ProfessionalGuard><NotasFiscais /></ProfessionalGuard>} />
                <Route path="/clinica/convite/:token" element={<AceitarConviteClinica />} />
                <Route path="/configuracoes/exportar" element={<ProfessionalGuard><ExportarDados /></ProfessionalGuard>} />
                <Route path="/configuracoes/layout" element={<ProfessionalGuard><LayoutEditor /></ProfessionalGuard>} />
                <Route path="/editarpaciente" element={<ProfessionalGuard><EditarPaciente /></ProfessionalGuard>} />
                <Route path="/financeiro" element={<Navigate to="/pacientes?tab=financeiro" replace />} />
                <Route path="/base-cientifica" element={<ProfessionalGuard><BaseCientifica /></ProfessionalGuard>} />
                <Route path="/exercicios" element={<ProfessionalGuard><BibliotecaExercicios /></ProfessionalGuard>} />
                <Route path="/catalogo-evidencia" element={<ProfessionalGuard><CatalogoEvidencia /></ProfessionalGuard>} />
                <Route path="/chancela" element={<ProfessionalGuard><ChancelaEquipe /></ProfessionalGuard>} />

                {/* Portal do paciente — marketplace público */}
                <Route path="/portaldocliente" element={<Navigate to="/paciente/login" replace />} />
                <Route path="/portaldocliente/vitrine" element={<VitrinePublica />} />
                <Route path="/referencias/dinamometria" element={<ReferenciasDinamometria />} />
                <Route path="/portaldocliente/terapeuta/:id" element={<PerfilPublicoTerapeuta />} />
                {/* Endereço público curto da vitrine (divulgação no site) */}
                <Route path="/profissionais" element={<VitrinePublica />} />
                <Route path="/profissionais/:id" element={<PerfilPublicoTerapeuta />} />

                {/* Portal do paciente — auth + app */}
                <Route path="/paciente/login" element={<PortalErrorBoundary><PacienteLogin /></PortalErrorBoundary>} />
                <Route path="/portaldocliente/:token" element={<PortalErrorBoundary><PortalGate /></PortalErrorBoundary>} />
                <Route path="/paciente/completar-cadastro" element={<PortalErrorBoundary><CompletarCadastroPortal /></PortalErrorBoundary>} />
                <Route path="/paciente/dashboard" element={<ProtectedPatientRoute><PacienteDashboard /></ProtectedPatientRoute>} />
                <Route path="/paciente/diario" element={<ProtectedPatientRoute><PacienteDiario /></ProtectedPatientRoute>} />
                <Route path="/paciente/checkin" element={<ProtectedPatientRoute><PacienteCheckin /></ProtectedPatientRoute>} />
                <Route path="/paciente/mapa" element={<ProtectedPatientRoute><PacienteMapa /></ProtectedPatientRoute>} />
                <Route path="/paciente/evolucao" element={<ProtectedPatientRoute><PacienteEvolucao /></ProtectedPatientRoute>} />
                <Route path="/paciente/exercicios" element={<ProtectedPatientRoute><PacienteExercicios /></ProtectedPatientRoute>} />
                <Route path="/paciente/avatar" element={<ProtectedPatientRoute><PacienteAvatar /></ProtectedPatientRoute>} />
                <Route path="/paciente/plano-ia" element={<ProtectedPatientRoute><PacientePlanoIA /></ProtectedPatientRoute>} />
                <Route path="/paciente/treino-completo" element={<ProtectedPatientRoute><PacienteTreinoCompleto /></ProtectedPatientRoute>} />
                <Route path="/paciente/dicas" element={<ProtectedPatientRoute><PacienteDicas /></ProtectedPatientRoute>} />
                <Route path="/paciente/agenda" element={<ProtectedPatientRoute><PacienteAgenda /></ProtectedPatientRoute>} />
                <Route path="/paciente/questionarios" element={<ProtectedPatientRoute><PacienteQuestionarios /></ProtectedPatientRoute>} />
                <Route path="/paciente/pagamentos" element={<ProtectedPatientRoute><PacientePagamentos /></ProtectedPatientRoute>} />
                <Route path="/paciente/saude" element={<ProtectedPatientRoute><PacienteSaude /></ProtectedPatientRoute>} />
                <Route path="/paciente/exames" element={<ProtectedPatientRoute><PacienteExames /></ProtectedPatientRoute>} />
                <Route path="/paciente/eventos" element={<ProtectedPatientRoute><PacienteEventos /></ProtectedPatientRoute>} />
                <Route path="/paciente/chat" element={<ProtectedPatientRoute><PacienteChat /></ProtectedPatientRoute>} />
                <Route path="/paciente/perfil" element={<ProtectedPatientRoute><PacientePerfilPage /></ProtectedPatientRoute>} />
                <Route path="/paciente/plano" element={<ProtectedPatientRoute><PacientePlano /></ProtectedPatientRoute>} />
                <Route path="/paciente/historia" element={<ProtectedPatientRoute><PacienteHistoria /></ProtectedPatientRoute>} />
                <Route path="/paciente/recompensas" element={<ProtectedPatientRoute><PacienteRecompensas /></ProtectedPatientRoute>} />
                <Route path="/paciente/cartao" element={<ProtectedPatientRoute><PacienteCartao /></ProtectedPatientRoute>} />
                <Route path="/paciente/profissionais" element={<ProtectedPatientRoute><PacienteProfissionais /></ProtectedPatientRoute>} />

                {/* Wellness public signup (freemium) */}
                <Route path="/wellness/cadastro" element={<WellnessCadastro />} />

                {/* Preview público do dashboard (mock, sem auth) */}
                <Route path="/preview/dashboard" element={<DashboardPreview />} />


                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
            </LayoutConfigProvider>
          </AuthProvider>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  </ThemeProvider>
);

export default App;
