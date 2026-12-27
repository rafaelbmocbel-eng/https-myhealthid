import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

type Registro = Record<string, unknown>;

const h = vi.hoisted(() => ({
  user: { id: 'user-1' },
  paciente: null as Registro | null,
  myidRows: [] as Registro[],
  vozRows: [] as Registro[],
  questionarios: [] as Registro[],
  agendamentos: [] as Registro[],
  serie: [] as Registro[],
  notificacoes: { diarioHoje: true, streak: 0, pendingQuestionarios: 0, pendingPagamentos: 0, proximaConsulta: false },
  navigate: vi.fn(),
  avisos: [] as string[],
  rpc: vi.fn(),
}));

vi.mock('sonner', () => ({ toast: (msg: string) => { h.avisos.push(msg); } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: h.user }) }));
vi.mock('@/components/paciente/PacienteLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/paciente/ProtectedPatientRoute', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/paciente/ReacaoPosSessaoCard', () => ({ default: () => null }));
vi.mock('@/components/paciente/EvolucaoAoVivoResultado', () => ({ default: () => null }));
vi.mock('@/components/paciente/MyIDPDFButton', () => ({ default: () => null }));
vi.mock('@/components/paciente/BloqueioPortalCard', () => ({ default: () => null }));
vi.mock('@/components/paciente/JornadaPacienteCard', () => ({ default: () => null }));
vi.mock('@/components/paciente/PatientIntegratedDashboard', () => ({ default: () => null }));
vi.mock('@/hooks/usePacienteNotifications', () => ({ usePacienteNotifications: () => h.notificacoes }));
vi.mock('@/hooks/useWellnessAccess', () => ({
  useWellnessAccess: () => ({ isFree: false, isInTrial: false, trialDiasRestantes: 0, emCarencia: false, bloqueadoClinico: false, diasRestantesCarencia: null }),
}));
vi.mock('react-router-dom', async (importar) => ({
  ...(await importar<typeof import('react-router-dom')>()),
  useNavigate: () => h.navigate,
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (...a: unknown[]) => h.rpc(...a),
    from: (tabela: string) => {
      let head = false;
      const b: Record<string, unknown> = {};
      b.select = (_colunas: string, opcoes?: { head?: boolean }) => { head = !!opcoes?.head; return b; };
      for (const m of ['eq', 'neq', 'gte', 'in', 'order', 'limit']) b[m] = () => b;
      const resolver = (): unknown => {
        if (tabela === 'pacientes') return { data: h.paciente, error: null };
        if (tabela === 'checkins_semanais') return { data: [...h.serie], error: null };
        if (head) return { count: 0, data: null, error: null };
        if (tabela === 'myid_avaliacoes') return { data: h.myidRows, error: null };
        if (tabela === 'avaliacoes_voz') return { data: h.vozRows, error: null };
        if (tabela === 'agendamentos') return { data: h.agendamentos, error: null };
        if (tabela === 'questionarios_clinicos') return { data: h.questionarios, error: null };
        if (tabela === 'profiles' || tabela === 'paciente_dicas') return { data: null, error: null };
        return { data: [], error: null };
      };
      b.maybeSingle = () => Promise.resolve(resolver());
      b.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(resolver()).then(ok, ko);
      return b;
    },
  },
}));

import PacienteDashboard from '@/pages/paciente/PacienteDashboard';
import { guardarRascunho } from '@/lib/rascunhoQuestionario';

// Quarta-feira, 04/11/2026. A semana atual começa na segunda 02/11.
const AGORA = '2026-11-04T15:00:00Z';
const SEMANA = '2026-11-02';

const BASE = { D: 1, P: 1, I: 1, N: 1, R: 9, AF: 9, C: 9, ERG: 9, HID: 9, NUT: 9, EFI: 9 };
const SONO_BAIXO = { ...BASE, R: 4 };
const HUMOR_ALTO = { ...BASE, P: 8 };

// Só a função dos exames confirmados responde; as outras funções do banco seguem fora deste ensaio, como antes de ele ter `rpc`.
const respostaDoRpc = (exames: Registro[]) => (nome: string) => Promise.resolve(
  nome === 'exames_liberados_do_cliente' ? { data: exames, error: null } : { data: null, error: { message: 'fora deste ensaio' } },
);

const feito = (instrumento: string, classificacao: string, escore: number, created_at: string, respostas: unknown = {}): Registro => ({
  instrumento, classificacao, escore, created_at, respostas,
});
const PARQ = feito('parq', 'liberado', 0, '2026-10-20T12:00:00Z');
const PSFS = feito('psfs', 'boa_funcao', 8, '2026-10-20T12:00:00Z');

function montar(scores: Record<string, number>, questionarios: Registro[]) {
  h.paciente = {
    id: 'pac-1', nome: 'Ana', sobrenome: 'Lima', terapeuta_id: 'prof-1', cadastro_status: 'completo', xp_total: 0,
    historico_clinico: { ultimo_envio: '2026-10-01T00:00:00Z' },
  };
  h.myidRows = [{ id: 'm1', updated_at: '2026-10-30T12:00:00Z', resultado_processado: { scores }, respostas_brutas: {}, terapeuta_id: 'prof-1' }];
  h.vozRows = [{ resultado: { _meta: { origem: 'portal_paciente_historia' } } }];
  h.questionarios = questionarios;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(AGORA));
  window.localStorage.clear();
  h.agendamentos = [];
  h.serie = [{ semana: SEMANA, origem: 'portal', fadiga: 4, sono: 4, dor_muscular: 4, estresse: 4, humor: 4, urina: null, psr: null }];
  h.notificacoes = { diarioHoje: true, streak: 0, pendingQuestionarios: 0, pendingPagamentos: 0, proximaConsulta: false };
  h.navigate.mockReset();
  h.avisos = [];
  h.rpc.mockReset();
  h.rpc.mockImplementation(respostaDoRpc([]));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderizar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <PacienteDashboard />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

const cartaoDoTopo = async () => (await screen.findByRole('region', { name: 'Seu próximo passo' }));
const assentar = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });

describe('Início: questionário do mapa como próximo passo', () => {
  it('mostra o próximo questionário da fila, com a frase aprovada, e "Responder" abre o questionário no mapa', async () => {
    montar(SONO_BAIXO, [PARQ, PSFS]);
    renderizar();
    const cartao = await cartaoDoTopo();
    expect(within(cartao).getByText('Entenda melhor o seu sono')).toBeInTheDocument();
    expect(within(cartao).getByText('ISI · 7 perguntas · 2 min. Perguntas sobre como você tem dormido.')).toBeInTheDocument();
    expect(within(cartao).getByText('Falta 1 no seu mapa')).toBeInTheDocument();
    fireEvent.click(within(cartao).getByRole('button', { name: 'Responder →' }));
    expect(h.navigate).toHaveBeenCalledWith('/paciente/mapa?responder=isi');
    expect(screen.queryByText('Você está em dia!')).toBeNull();
  });

  it('vem antes do diário do dia e antes do check-in da semana', async () => {
    montar(SONO_BAIXO, [PARQ, PSFS]);
    h.notificacoes = { ...h.notificacoes, diarioHoje: false };
    h.serie = [];
    renderizar();
    const cartao = await cartaoDoTopo();
    expect(within(cartao).getByText('Entenda melhor o seu sono')).toBeInTheDocument();
    expect(screen.queryByText('Como você está hoje?')).toBeNull();
    expect(screen.queryByText('Faça seu check-in da semana')).toBeNull();
  });

  it('a consulta nas próximas 24 horas continua à frente', async () => {
    montar(SONO_BAIXO, [PARQ, PSFS]);
    const emCincoHoras = new Date(Date.parse(AGORA) + 5 * 3600000).toISOString();
    h.agendamentos = [{ id: 'a1', data_inicio: emCincoHoras, data_fim: emCincoHoras, titulo: 'Retorno', status: 'confirmado', tipo_atendimento: null }];
    renderizar();
    expect(await screen.findByText('Sua consulta é em breve')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Seu próximo passo' })).toBeNull();
  });

  it('o PHQ-9 aparece depois de um PHQ-4 que indica humor mais baixo', async () => {
    const phq4 = feito('phq4', 'moderado', 7, '2026-10-21T12:00:00Z', { valores: { q1: 2, q2: 2, q3: 1, q4: 2 } });
    montar(HUMOR_ALTO, [PARQ, PSFS, phq4, feito('pss10', 'estresse_moderado', 18, '2026-10-21T12:00:00Z')]);
    renderizar();
    const cartao = await cartaoDoTopo();
    expect(within(cartao).getByText('Um olhar mais atento ao seu bem-estar')).toBeInTheDocument();
    expect(within(cartao).getByText('PHQ-9 · 2 min. Aprofunda o que você respondeu no PHQ-4.')).toBeInTheDocument();
  });

  it('"Agora não" esconde o cartão por 7 dias: o próximo passo vira o diário e a escolha fica neste aparelho', async () => {
    montar(SONO_BAIXO, [PARQ, PSFS]);
    h.notificacoes = { ...h.notificacoes, diarioHoje: false };
    renderizar();
    fireEvent.click(within(await cartaoDoTopo()).getByRole('button', { name: 'Agora não' }));
    expect(h.avisos).toEqual(['Combinado. Volto a perguntar em 7 dias.']);
    expect(await screen.findByText('Como você está hoje?')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Seu próximo passo' })).toBeNull();
    expect(window.localStorage.getItem('myid:proximo-passo-adiado:pac-1')).toContain('responder');
  });

  it('depois de "Agora não", abrir o Início de novo ainda mostra o diário; passados 7 dias o questionário volta', async () => {
    montar(SONO_BAIXO, [PARQ, PSFS]);
    h.notificacoes = { ...h.notificacoes, diarioHoje: false };
    const primeira = renderizar();
    fireEvent.click(within(await cartaoDoTopo()).getByRole('button', { name: 'Agora não' }));
    await screen.findByText('Como você está hoje?');
    primeira.unmount();

    renderizar();
    expect(await screen.findByText('Como você está hoje?')).toBeInTheDocument();
    cleanup();

    vi.setSystemTime(new Date(Date.parse(AGORA) + 8 * 24 * 3600000));
    h.serie = [];
    renderizar();
    expect(within(await cartaoDoTopo()).getByText('Entenda melhor o seu sono')).toBeInTheDocument();
  });

  it('com tudo respondido e o prazo vencido, sugere refazer por último e "Refazer" abre o questionário', async () => {
    montar(SONO_BAIXO, [PARQ, PSFS, feito('isi', 'insonia_moderada', 16, '2026-09-25T12:00:00Z')]);
    renderizar();
    const cartao = await cartaoDoTopo();
    expect(within(cartao).getByText('Já dá para refazer o ISI')).toBeInTheDocument();
    expect(within(cartao).getByText('Sua última resposta foi em 25/09. Refazer mostra se mudou.')).toBeInTheDocument();
    expect(within(cartao).queryByText(/no seu mapa/)).toBeNull();
    fireEvent.click(within(cartao).getByRole('button', { name: 'Refazer →' }));
    expect(h.navigate).toHaveBeenCalledWith('/paciente/mapa?responder=isi');
  });

  it('o check-in da semana vem antes da sugestão de refazer', async () => {
    montar(SONO_BAIXO, [PARQ, PSFS, feito('isi', 'insonia_moderada', 16, '2026-09-25T12:00:00Z')]);
    h.serie = [];
    renderizar();
    expect(await screen.findByText('Faça seu check-in da semana')).toBeInTheDocument();
    expect(screen.queryByText('Já dá para refazer o ISI')).toBeNull();
  });

  it('"Agora não" na sugestão de refazer leva ao "Você está em dia!"', async () => {
    montar(SONO_BAIXO, [PARQ, PSFS, feito('isi', 'insonia_moderada', 16, '2026-09-25T12:00:00Z')]);
    renderizar();
    fireEvent.click(within(await cartaoDoTopo()).getByRole('button', { name: 'Agora não' }));
    expect(await screen.findByText('Você está em dia!')).toBeInTheDocument();
    expect(window.localStorage.getItem('myid:proximo-passo-adiado:pac-1')).toContain('refazer');
  });

  it('antes do prazo, ou na melhor faixa, continua "Você está em dia!"', async () => {
    montar(SONO_BAIXO, [PARQ, PSFS, feito('isi', 'insonia_moderada', 16, '2026-10-25T12:00:00Z')]);
    const antes = renderizar();
    expect(await screen.findByText('Você está em dia!')).toBeInTheDocument();
    antes.unmount();

    montar(SONO_BAIXO, [PARQ, PSFS, feito('isi', 'sem_insonia', 3, '2026-09-01T12:00:00Z')]);
    renderizar();
    expect(await screen.findByText('Você está em dia!')).toBeInTheDocument();
  });

  it('um "Agora não" do questionário não esconde a sugestão de refazer de outro, e cada cliente tem o seu', async () => {
    window.localStorage.setItem('myid:proximo-passo-adiado:pac-2', JSON.stringify({ responder: '2030-01-01T00:00:00.000Z' }));
    montar(SONO_BAIXO, [PARQ, PSFS]);
    renderizar();
    await assentar();
    expect(within(await cartaoDoTopo()).getByText('Entenda melhor o seu sono')).toBeInTheDocument();
  });

  it('antes de terminar os primeiros passos, a lista mostra o próximo questionário com a frase nova', async () => {
    montar(SONO_BAIXO, [PARQ, PSFS]);
    h.paciente = { ...(h.paciente as Registro), historico_clinico: null };
    renderizar();
    fireEvent.click(await screen.findByRole('button', { name: /Mais para fazer/ }));
    const item = (await screen.findByText('Questionários')).closest('button') as HTMLButtonElement;
    await waitFor(() => expect(item).toHaveTextContent('Próximo: ISI — Entenda melhor o seu sono'));
    expect(item.textContent).not.toMatch(/Gravidade/);
  });
});

describe('Início: o passo "Exames presenciais"', () => {
  const abrirOPasso = async () => {
    fireEvent.click(await screen.findByRole('button', { name: /Mais para fazer/ }));
    return (await screen.findByText('Exames presenciais')).closest('button') as HTMLButtonElement;
  };

  it('sem nenhum exame confirmado, o passo continua para fazer', async () => {
    montar(SONO_BAIXO, [PARQ, PSFS]);
    h.paciente = { ...(h.paciente as Registro), historico_clinico: null };
    renderizar();
    const passo = await abrirOPasso();
    await assentar();
    expect(passo).toBeEnabled();
  });

  it('com um resultado confirmado pelo profissional, o passo fica feito', async () => {
    montar(SONO_BAIXO, [PARQ, PSFS]);
    h.paciente = { ...(h.paciente as Registro), historico_clinico: null };
    h.rpc.mockImplementation(respostaDoRpc([
      { origem: 'exame', id: 'e1', paciente_id: 'pac-1', tipo: 'dinamometria', data_exame: '2026-10-28', linhas: [{ titulo: 'Extensão', texto: 'D 28,4 / E 27,1 kgf' }] },
    ]));
    renderizar();
    const passo = await abrirOPasso();
    await waitFor(() => expect(passo).toBeDisabled());
  });

  it('o resultado confirmado de outro cadastro não conta para este cliente', async () => {
    montar(SONO_BAIXO, [PARQ, PSFS]);
    h.paciente = { ...(h.paciente as Registro), historico_clinico: null };
    h.rpc.mockImplementation(respostaDoRpc([
      { origem: 'exame', id: 'e9', paciente_id: 'pac-9', tipo: 'dinamometria', data_exame: '2026-10-28', linhas: [{ titulo: 'Extensão', texto: 'D 28,4' }] },
    ]));
    renderizar();
    const passo = await abrirOPasso();
    await assentar();
    expect(passo).toBeEnabled();
  });
});

describe('Início: questionário começado e guardado', () => {
  it('o cartão diz "Continuar" e em que pergunta a pessoa parou; o link abre o mesmo questionário', async () => {
    montar(SONO_BAIXO, [PARQ, PSFS]);
    guardarRascunho('pac-1', 'isi', { respostas: { q1: 2, q2: 1, q3: 1 }, atividades: null }, new Date());
    renderizar();
    const cartao = await cartaoDoTopo();
    expect(within(cartao).getByText('ISI · você parou na pergunta 4 de 7. Suas respostas estão guardadas.')).toBeInTheDocument();
    expect(within(cartao).getByText('Entenda melhor o seu sono')).toBeInTheDocument();
    expect(within(cartao).getByText('Falta 1 no seu mapa')).toBeInTheDocument();
    fireEvent.click(within(cartao).getByRole('button', { name: 'Continuar →' }));
    expect(h.navigate).toHaveBeenCalledWith('/paciente/mapa?responder=isi');
  });

  it('rascunho com mais de 3 dias não aparece: volta o "Responder"', async () => {
    montar(SONO_BAIXO, [PARQ, PSFS]);
    guardarRascunho('pac-1', 'isi', { respostas: { q1: 2, q2: 1, q3: 1 }, atividades: null }, new Date(Date.now() - 1000));
    vi.setSystemTime(new Date(Date.parse(AGORA) + 4 * 24 * 3600000));
    renderizar();
    const cartao = await cartaoDoTopo();
    expect(within(cartao).getByRole('button', { name: 'Responder →' })).toBeInTheDocument();
    expect(within(cartao).queryByText(/Você parou|você parou/)).toBeNull();
  });
});
