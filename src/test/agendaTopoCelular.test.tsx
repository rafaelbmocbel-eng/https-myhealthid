import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const h = vi.hoisted(() => {
  const config = {
    horario_inicio: '06:00:00', horario_fim: '20:00:00', duracao_padrao: 60,
    dias_semana: { seg: true, ter: true, qua: true, qui: true, sex: true, sab: false, dom: false },
    intervalo_entre_sessoes: 0, vagas_por_horario: 2, turnos: {},
  };
  const pacientes = [{ id: 'p1', nome: 'Ana', sobrenome: 'Moura', email: null, telefone: null }];
  return { config, pacientes, agendamentos: [] as Array<Record<string, unknown>>, papel: 'profissional' as 'profissional' | 'dono' | 'recepcao' };
});

vi.mock('@/integrations/supabase/client', () => {
  const cadeia: unknown = new Proxy({}, {
    get: (_a, prop) => {
      if (prop === 'then') return (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
      return () => cadeia;
    },
  });
  return {
    supabase: {
      from: () => cadeia,
      rpc: () => Promise.resolve({ data: null, error: null }),
      channel: () => {
        const canal: Record<string, unknown> = {};
        canal.on = () => canal;
        canal.subscribe = () => canal;
        return canal;
      },
      removeChannel: () => undefined,
      auth: { getSession: () => Promise.resolve({ data: { session: null } }) },
    },
  };
});
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, loading: false, authReady: true }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/hooks/useAgendamentoNotifications', () => ({
  useAgendamentoNotifications: () => ({ pendingCount: 0, clearCount: vi.fn(), refetch: vi.fn() }),
}));
vi.mock('@/hooks/useMyIDFreshness', () => ({
  useMyIDFreshnessMap: () => ({ data: undefined }),
  getFreshnessInfo: () => ({ status: 'none', diasDesde: null, ultimaData: null }),
}));
vi.mock('@/hooks/useClinicaContext', () => ({ useClinicaContext: () => ({ papel: h.papel }) }));
vi.mock('@/hooks/useEquipe', () => ({ useEquipe: () => ({ membros: [] }) }));
vi.mock('@/hooks/useLocaisDaClinica', () => ({
  useLocaisParaAgenda: () => ({ clinicaId: null, locais: [], disponiveis: [] }),
}));
vi.mock('@/hooks/useAgenda', () => ({
  useAgenda: () => ({
    agendamentos: h.agendamentos, pacientes: h.pacientes, config: h.config, loading: false, erro: null,
    createAgendamento: vi.fn(), createBatchAgendamentos: vi.fn(), updateAgendamento: vi.fn(),
    updateFutureAgendamentos: vi.fn(), deleteAgendamento: vi.fn(), deleteFutureAgendamentos: vi.fn(),
    createPaciente: vi.fn(), refresh: vi.fn(),
  }),
}));

import Agenda from '@/pages/Agenda';

const matchMediaOriginal = window.matchMedia;
let toque = true;
let largura = 390;

function avaliar(consulta: string): boolean {
  if (consulta.includes('pointer: coarse')) return toque;
  const max = /max-width:\s*(\d+)px/.exec(consulta);
  if (max) return largura <= Number(max[1]);
  const min = /min-width:\s*(\d+)px/.exec(consulta);
  if (min) return largura >= Number(min[1]);
  return false;
}

function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/agenda']}>
        <Agenda />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  window.sessionStorage.clear();
  toque = true;
  largura = 390;
  h.papel = 'profissional';
  window.innerWidth = 390;
  window.matchMedia = ((consulta: string) => ({
    matches: avaliar(consulta),
    media: consulta, onchange: null,
    addListener: () => undefined, removeListener: () => undefined,
    addEventListener: () => undefined, removeEventListener: () => undefined, dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  vi.stubGlobal('ResizeObserver', class { observe() { /* sem medição no jsdom */ } unobserve() { /* idem */ } disconnect() { /* idem */ } });
  Element.prototype.scrollIntoView = vi.fn();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 22, 17, 30, 0));
  h.agendamentos = [{
    id: 'a1', paciente_id: 'p1', terapeuta_id: 'u1', titulo: null,
    data_inicio: new Date(2026, 11, 22, 9, 0, 0).toISOString(), data_fim: new Date(2026, 11, 22, 10, 0, 0).toISOString(),
    status: 'confirmado', tipo_atendimento: 'fisioterapia', pacientes: h.pacientes[0],
  }];
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); window.innerWidth = 1024; window.matchMedia = matchMediaOriginal; });

const botaoDosAtalhos = () => screen.queryByRole('button', { name: /^Atalhos da agenda/ });
const tiraDeAtalhos = () => document.querySelector<HTMLElement>('div.order-4');
const cabecalhosDaGrade = () => document.querySelectorAll('.sticky.top-0.z-30');

describe('Topo da Agenda no celular, ideia 1: atalhos numa folha', () => {
  it('no celular a tira de atalhos some e aparece o botão ⋯ ao lado de Dia/Semana/Mês', () => {
    montar();
    expect(botaoDosAtalhos()).toBeInTheDocument();
    expect(tiraDeAtalhos()).toHaveClass('hidden');
  });

  it('o botão ⋯ mostra quantos atendimentos faltam fechar no expediente', () => {
    montar();
    expect(botaoDosAtalhos()).toHaveAccessibleName('Atalhos da agenda. 1 para fechar expediente');
    expect(botaoDosAtalhos()).toHaveTextContent('1');
  });

  it('tocar no ⋯ abre a folha com os seis atalhos do profissional, em linhas', () => {
    montar();
    fireEvent.click(botaoDosAtalhos()!);
    const folha = screen.getByRole('dialog', { name: 'Atalhos da agenda' });
    const linhas = within(folha).getAllByRole('button').map(b => b.textContent?.trim()).filter(Boolean);
    expect(linhas).toEqual(['Vagas', 'Lista de espera', 'Sala de espera', 'Fechar expediente1', 'Turma', 'Férias e bloqueios']);
  });

  it('para administrador e recepção a folha traz também a Agenda da clínica', () => {
    h.papel = 'dono';
    montar();
    fireEvent.click(botaoDosAtalhos()!);
    const folha = screen.getByRole('dialog', { name: 'Atalhos da agenda' });
    expect(within(folha).getByRole('button', { name: /Agenda da clínica/ })).toBeInTheDocument();
  });

  it('escolher Vagas fecha a folha e abre o painel de vagas', async () => {
    montar();
    fireEvent.click(botaoDosAtalhos()!);
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Atalhos da agenda' })).getByRole('button', { name: 'Vagas' }));
    expect(await screen.findByText('Encontrar vagas')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Atalhos da agenda' })).not.toBeInTheDocument();
  });

  it('escolher Lista de espera e Sala de espera abre cada painel', async () => {
    montar();
    fireEvent.click(botaoDosAtalhos()!);
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Atalhos da agenda' })).getByRole('button', { name: 'Lista de espera' }));
    expect(await screen.findByRole('heading', { name: /Lista de espera/ })).toBeInTheDocument();
  });

  it('escolher Sala de espera abre o painel da sala', async () => {
    montar();
    fireEvent.click(botaoDosAtalhos()!);
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Atalhos da agenda' })).getByRole('button', { name: 'Sala de espera' }));
    expect(await screen.findByText(/Sala de espera — hoje/)).toBeInTheDocument();
  });

  it('escolher Turma e Férias e bloqueios abre as mesmas janelas de antes', async () => {
    montar();
    fireEvent.click(botaoDosAtalhos()!);
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Atalhos da agenda' })).getByRole('button', { name: 'Turma' }));
    expect(await screen.findByText('Nova Sessão de Turma', {}, { timeout: 5000 })).toBeInTheDocument();
  });

  it('escolher Férias e bloqueios abre o bloqueio em lote', async () => {
    montar();
    fireEvent.click(botaoDosAtalhos()!);
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Atalhos da agenda' })).getByRole('button', { name: 'Férias e bloqueios' }));
    expect(await screen.findByText('Bloqueio em lote')).toBeInTheDocument();
  });

  it('escolher Fechar expediente abre o fechamento do dia', async () => {
    montar();
    fireEvent.click(botaoDosAtalhos()!);
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Atalhos da agenda' })).getByRole('button', { name: /Fechar expediente/ }));
    expect(await screen.findByText('Fechar expediente', { selector: 'h2' }, { timeout: 5000 })).toBeInTheDocument();
  });

  it('em tablet (640 a 767 px) e computador nada muda: a tira continua e não há botão ⋯', () => {
    largura = 700;
    montar();
    expect(botaoDosAtalhos()).not.toBeInTheDocument();
    expect(tiraDeAtalhos()).not.toHaveClass('hidden');
    expect(screen.getByRole('button', { name: /Fechar expediente/ })).toBeInTheDocument();
  });
});

describe('Topo da Agenda no celular, ideia 2: data na linha das setas', () => {
  it('com 390 px a data vira título curto e o botão Agendar vira só o +', () => {
    montar();
    const data = screen.getByRole('button', { name: /Abrir calendário/ });
    expect(data).toHaveTextContent(/^ter, 22 dez$/i);
    expect(data).toHaveAccessibleName(/terça-feira, 22 de dezembro 2026\. Abrir calendário/i);
    const agendar = screen.getByRole('button', { name: 'Agendar' });
    expect(agendar).not.toHaveTextContent('Agendar');
  });

  it('o título muda de forma em cada vista', () => {
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Semana' }));
    expect(screen.getByRole('button', { name: /Abrir calendário/ })).toHaveTextContent('21 – 27 dez');
    fireEvent.click(screen.getByRole('button', { name: 'Mês' }));
    expect(screen.getByRole('button', { name: /Abrir calendário/ })).toHaveTextContent(/^dez 2026$/i);
  });

  it('semana que cruza o mês mostra os dois meses', () => {
    vi.setSystemTime(new Date(2026, 11, 30, 12, 0, 0));
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Semana' }));
    expect(screen.getByRole('button', { name: /Abrir calendário/ })).toHaveTextContent('28 dez – 3 jan');
  });

  it('abaixo de 375 px (Fold fechada) a data continua em linha própria, com o texto de antes', () => {
    largura = 344;
    montar();
    expect(screen.getByRole('button', { name: /Abrir calendário/ })).toHaveTextContent(/terça-feira, 22 de dezembro 2026/i);
    expect(screen.getByRole('button', { name: /Agendar/ })).toHaveTextContent('Agendar');
  });

  it('na vista Controle a data fica como antes', () => {
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Controle' }));
    expect(screen.queryByRole('button', { name: /Abrir calendário/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Agendar/ })).toHaveTextContent('Agendar');
  });

  it('com mouse e janela estreita o título curto aparece, mas sem botão de calendário', () => {
    toque = false;
    montar();
    expect(screen.queryByRole('button', { name: /Abrir calendário/ })).not.toBeInTheDocument();
    expect(screen.getByText(/^ter, 22 dez$/i)).toBeInTheDocument();
  });

  it('no computador o título e o botão Agendar são os de sempre', () => {
    largura = 1280;
    toque = false;
    montar();
    expect(screen.getAllByText(/terça-feira, 22 de dezembro 2026/i).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Agendar/ })).toHaveTextContent('Agendar');
  });

  it('tocar no título curto ainda abre o calendário e escolher um dia troca a data', async () => {
    montar();
    fireEvent.click(screen.getByRole('button', { name: /Abrir calendário/ }));
    const balao = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-radix-popper-content-wrapper]');
      expect(el).toBeTruthy();
      return el!;
    });
    fireEvent.click(within(balao).getAllByRole('button', { name: '30' }).at(-1)!);
    await waitFor(() => expect(screen.getByRole('button', { name: /Abrir calendário/ })).toHaveTextContent(/^qua, 30 dez$/i));
  });
});

describe('Topo da Agenda no celular, ideia 4: sem o cabeçalho do dia repetido', () => {
  it('na vista Dia do celular não há cabeçalho "TER 22" e o atendimento continua na grade', () => {
    montar();
    expect(cabecalhosDaGrade()).toHaveLength(0);
    expect(screen.getAllByText(/Ana Moura/).length).toBeGreaterThan(0);
  });

  it('a camada dos atendimentos começa no topo da grade, sem folga de cabeçalho', () => {
    montar();
    const camada = document.querySelector<HTMLElement>('div.pointer-events-none[style*="grid-template-columns"]');
    expect(camada).toBeTruthy();
    expect(camada!.style.marginTop).toMatch(/^0(px)?$/);
  });

  it('na vista Semana o cabeçalho de cada dia continua, porque ali ele marca as colunas', () => {
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Semana' }));
    expect(cabecalhosDaGrade().length).toBeGreaterThan(0);
  });

  it('voltar da Semana para o Dia tira o cabeçalho de novo', () => {
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Semana' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dia' }));
    expect(cabecalhosDaGrade()).toHaveLength(0);
  });

  it('em tablet e computador a vista Dia mantém o cabeçalho do dia', () => {
    largura = 1280;
    toque = false;
    montar();
    expect(cabecalhosDaGrade().length).toBeGreaterThan(0);
  });
});
