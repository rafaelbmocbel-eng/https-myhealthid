import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const h = vi.hoisted(() => {
  const config = {
    horario_inicio: '06:00:00', horario_fim: '20:00:00', duracao_padrao: 60,
    dias_semana: { seg: true, ter: true, qua: true, qui: true, sex: true, sab: false, dom: false },
    intervalo_entre_sessoes: 0, vagas_por_horario: 2, turnos: {},
  };
  const pacientes = [{ id: 'p1', nome: 'Ana', sobrenome: 'Moura', email: null, telefone: null }];
  return { config, pacientes, agendamentos: [] as Array<Record<string, unknown>> };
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
vi.mock('@/hooks/useClinicaContext', () => ({ useClinicaContext: () => ({ papel: 'profissional' }) }));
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

// O jsdom não traz PointerEvent: sem isso o tipo do ponteiro (mouse/toque) e a posição se perdem.
class PointerEventDeTeste extends MouseEvent {
  readonly pointerType: string;
  constructor(tipo: string, init: MouseEventInit & { pointerType?: string } = {}) {
    super(tipo, init);
    this.pointerType = init.pointerType ?? '';
  }
}

beforeEach(() => {
  window.sessionStorage.clear();
  vi.stubGlobal('PointerEvent', PointerEventDeTeste);
  toque = true;
  window.innerWidth = 390;
  window.matchMedia = ((query: string) => ({
    matches: query.includes('pointer: coarse') ? toque : false,
    media: query, onchange: null,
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

const botaoDaData = () => screen.queryByRole('button', { name: /Abrir calendário/ });
const celulaVazia = () => document.querySelector<HTMLElement>('div.cursor-pointer.group');

describe('Agenda, gesto C: tocar na data abre o calendário', () => {
  it('em tela de toque a data vira um botão que diz o que faz', () => {
    montar();
    const botao = botaoDaData();
    expect(botao).toBeInTheDocument();
    expect(botao).toHaveAccessibleName(/terça-feira, 22 de dezembro 2026\. Abrir calendário/i);
  });

  it('com mouse a data continua só texto, sem botão', () => {
    toque = false;
    montar();
    expect(botaoDaData()).not.toBeInTheDocument();
    expect(screen.getAllByText(/terça-feira, 22 de dezembro 2026/i).length).toBeGreaterThan(0);
  });

  it('o calendário abre com os dias grandes e marca os dias com atendimento', async () => {
    montar();
    fireEvent.click(botaoDaData()!);
    const balao = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-radix-popper-content-wrapper]');
      expect(el).toBeTruthy();
      return el!;
    });
    expect(within(balao).getByText(/dezembro 2026/i)).toBeInTheDocument();
    const dia = within(balao).getAllByRole('button', { name: '30' }).at(-1)!;
    expect(dia.className).toMatch(/h-10 w-10/);
    expect(within(balao).getByRole('button', { name: /Ir para hoje/ }).className).toMatch(/min-h-11/);
  });

  it('escolher um dia fecha o calendário e abre aquele dia', async () => {
    montar();
    fireEvent.click(botaoDaData()!);
    const balao = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-radix-popper-content-wrapper]');
      expect(el).toBeTruthy();
      return el!;
    });
    fireEvent.click(within(balao).getAllByRole('button', { name: '30' }).at(-1)!);
    await waitFor(() => expect(document.querySelector('[data-radix-popper-content-wrapper]')).toBeNull());
    expect(botaoDaData()).toHaveAccessibleName(/quarta-feira, 30 de dezembro 2026/i);
  });
});

describe('Agenda, gesto B1: segurar um horário vazio', () => {
  const dedo = (el: HTMLElement, tipo: 'pointerDown' | 'pointerMove' | 'pointerUp', x: number, y: number) => {
    fireEvent[tipo](el, { pointerType: 'touch', clientX: x, clientY: y });
  };

  it('ao pôr o dedo aparece o aviso "Novo · HH:mm" com o anel; ao soltar antes do tempo ele some', () => {
    montar();
    const cel = celulaVazia()!;
    expect(screen.queryByTestId('aviso-toque-longo')).not.toBeInTheDocument();
    dedo(cel, 'pointerDown', 200, 300);
    const aviso = screen.getByTestId('aviso-toque-longo');
    expect(aviso).toHaveTextContent(/Novo · \d{2}:\d{2}/);
    expect(aviso.querySelectorAll('circle')).toHaveLength(2);
    expect(aviso.className).toMatch(/pointer-events-none/);
    dedo(cel, 'pointerUp', 200, 300);
    expect(screen.queryByTestId('aviso-toque-longo')).not.toBeInTheDocument();
  });

  it('mexer o dedo mais de 10 px (é rolagem) apaga o aviso', () => {
    montar();
    const cel = celulaVazia()!;
    dedo(cel, 'pointerDown', 200, 300);
    expect(screen.getByTestId('aviso-toque-longo')).toBeInTheDocument();
    dedo(cel, 'pointerMove', 202, 306);
    expect(screen.getByTestId('aviso-toque-longo')).toBeInTheDocument();
    dedo(cel, 'pointerMove', 202, 330);
    expect(screen.queryByTestId('aviso-toque-longo')).not.toBeInTheDocument();
  });

  it('com mouse não aparece aviso nenhum', () => {
    montar();
    fireEvent.pointerDown(celulaVazia()!, { pointerType: 'mouse', clientX: 200, clientY: 300 });
    expect(screen.queryByTestId('aviso-toque-longo')).not.toBeInTheDocument();
  });

  it('o anel enche no mesmo tempo do toque longo (500 ms)', () => {
    montar();
    dedo(celulaVazia()!, 'pointerDown', 200, 300);
    const anel = screen.getByTestId('aviso-toque-longo').querySelector<SVGCircleElement>('circle.agenda-anel-encher')!;
    expect(anel.style.animationDuration).toBe('500ms');
  });
});

describe('Agenda, gesto B2: arrastar um cartão mostra para onde ele vai', () => {
  const outroAtendimento = (id: string, hora: number) => ({
    id, paciente_id: 'p1', terapeuta_id: 'u1', titulo: null,
    data_inicio: new Date(2026, 11, 22, hora, 0, 0).toISOString(), data_fim: new Date(2026, 11, 22, hora + 1, 0, 0).toISOString(),
    status: 'confirmado', tipo_atendimento: 'fisioterapia', pacientes: h.pacientes[0],
  });
  const pegarCartao = () => {
    const cartao = document.querySelector<HTMLElement>('[data-sem-puxar]')!;
    fireEvent.mouseDown(cartao, { clientX: 200, clientY: 300 });
  };
  const moverPara = (dy: number) => fireEvent.mouseMove(window, { clientX: 200, clientY: 300 + dy });

  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
  });

  it('em tela de toque, arrastar 1 hora para baixo mostra o novo horário e a faixa de destino de 1 hora', () => {
    montar();
    pegarCartao();
    expect(screen.queryByTestId('aviso-do-arraste')).not.toBeInTheDocument();
    moverPara(80);
    expect(screen.getByTestId('aviso-do-arraste')).toHaveTextContent('22/12 às 10:00 – 11:00');
    expect(screen.getByTestId('aviso-do-arraste').className).toMatch(/bg-primary/);
    expect(screen.getByTestId('destino-do-arraste').style.height).toBe('80px');
  });

  it('o horário encaixa de 15 em 15 minutos', () => {
    montar();
    pegarCartao();
    moverPara(42);
    expect(screen.getByTestId('aviso-do-arraste')).toHaveTextContent('22/12 às 09:30 – 10:30');
  });

  it('sobre um horário cheio o aviso fica vermelho e diz o limite', () => {
    h.agendamentos = [...h.agendamentos, outroAtendimento('a2', 11), outroAtendimento('a3', 11)];
    montar();
    pegarCartao();
    moverPara(160);
    const aviso = screen.getByTestId('aviso-do-arraste');
    expect(aviso).toHaveTextContent('Horário lotado · máx. 2');
    expect(aviso.className).toMatch(/bg-destructive/);
    expect(screen.getByTestId('destino-do-arraste').className).toMatch(/border-destructive/);
  });

  it('um horário com vaga sobrando não fica vermelho', () => {
    h.agendamentos = [...h.agendamentos, outroAtendimento('a2', 11)];
    montar();
    pegarCartao();
    moverPara(160);
    expect(screen.getByTestId('aviso-do-arraste').className).not.toMatch(/bg-destructive/);
  });

  it('voltar ao horário de origem apaga o aviso e a faixa', () => {
    montar();
    pegarCartao();
    moverPara(80);
    expect(screen.getByTestId('aviso-do-arraste')).toBeInTheDocument();
    moverPara(0);
    expect(screen.queryByTestId('aviso-do-arraste')).not.toBeInTheDocument();
    expect(screen.queryByTestId('destino-do-arraste')).not.toBeInTheDocument();
  });

  it('soltar o cartão apaga o aviso e segue para a pergunta de confirmação', async () => {
    montar();
    pegarCartao();
    moverPara(80);
    fireEvent.mouseUp(window);
    expect(screen.queryByTestId('aviso-do-arraste')).not.toBeInTheDocument();
    expect(await screen.findByText(/Confirmar alteração de horário/)).toBeInTheDocument();
    expect(screen.getByText(/22\/12 às 10:00 – 11:00/)).toBeInTheDocument();
  });

  it('com mouse (sem tela de toque) o arraste continua como era: sem aviso nem faixa', () => {
    toque = false;
    montar();
    pegarCartao();
    moverPara(80);
    expect(screen.queryByTestId('aviso-do-arraste')).not.toBeInTheDocument();
    expect(screen.queryByTestId('destino-do-arraste')).not.toBeInTheDocument();
  });
});

describe('Agenda: arquivos dos gestos', () => {
  const ler = (...partes: string[]) => readFileSync(resolve(__dirname, '..', ...partes), 'utf8');
  const agenda = ler('pages', 'Agenda.tsx');

  it('a grade deixa só a rolagem vertical e o zoom com o navegador, em tela de toque', () => {
    expect(agenda).toMatch(/\[@media\(pointer:coarse\)\]:touch-pan-y/);
    expect(agenda).toMatch(/\[@media\(pointer:coarse\)\]:touch-pinch-zoom/);
  });

  it('a fila de alunos da turma tem a marca que o deslizar respeita', () => {
    expect(agenda).toMatch(/data-sem-deslizar/);
  });

  it('o deslizar fica bloqueado enquanto um cartão está sendo arrastado', () => {
    expect(agenda).toMatch(/useDeslizarDias\(gridRef,[\s\S]*bloqueado: \(\) => !!draggingRef\.current/);
  });

  it('o aviso do arraste só existe em tela de toque e usa o mesmo cálculo de quando se solta', () => {
    expect(agenda).toMatch(/if \(!toqueGrosso \|\| !dragging\) return null;/);
    expect(agenda).toMatch(/calcularDestinoRef\.current\(d, delta\)/);
  });

  it('o anel do toque longo respeita "reduzir movimento"', () => {
    const css = ler('index.css');
    expect(css).toMatch(/@keyframes agenda-anel-encher/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.agenda-anel-encher\s*\{\s*animation: none/);
  });
});
