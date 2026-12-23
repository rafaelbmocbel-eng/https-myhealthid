import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const h = vi.hoisted(() => {
  const config = {
    horario_inicio: '06:00:00', horario_fim: '20:00:00', duracao_padrao: 60,
    dias_semana: { seg: true, ter: true, qua: true, qui: true, sex: true, sab: false, dom: false },
    intervalo_entre_sessoes: 0, vagas_por_horario: 2, turnos: {},
  };
  const pacientes = [
    { id: 'p1', nome: 'Ana', sobrenome: 'Moura', email: null, telefone: null },
    { id: 'p2', nome: 'Helena', sobrenome: 'Prado', email: null, telefone: null },
    { id: 'p3', nome: 'Otávio', sobrenome: 'Lima', email: null, telefone: null },
  ];
  return {
    config,
    pacientes,
    agendamentos: [] as Array<Record<string, unknown>>,
    atualizar: vi.fn(),
    refresh: vi.fn(),
    loading: false,
    toast: vi.fn(),
  };
});

vi.mock('@/integrations/supabase/client', () => {
  const consulta: Record<string, unknown> = {};
  const cadeia = new Proxy(consulta, {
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
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));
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
    agendamentos: h.agendamentos,
    pacientes: h.pacientes,
    config: h.config,
    loading: h.loading,
    erro: null,
    createAgendamento: vi.fn(),
    createBatchAgendamentos: vi.fn(),
    updateAgendamento: h.atualizar,
    updateFutureAgendamentos: vi.fn(),
    deleteAgendamento: vi.fn(),
    deleteFutureAgendamentos: vi.fn(),
    createPaciente: vi.fn(),
    refresh: h.refresh,
  }),
}));

import Agenda from '@/pages/Agenda';

const hoje = (hora: number) => new Date(2026, 11, 22, hora, 0, 0).toISOString();
const atendimento = (id: string, pac: string, ini: number, status: string) => ({
  id, paciente_id: pac, terapeuta_id: 'u1', titulo: null, data_inicio: hoje(ini), data_fim: hoje(ini + 1),
  status, tipo_atendimento: 'fisioterapia', pacientes: h.pacientes.find(p => p.id === pac),
});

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

const vibrar = vi.fn();
const matchMediaOriginal = window.matchMedia;

beforeEach(() => {
  h.loading = false;
  h.refresh.mockReset();
  vibrar.mockClear();
  Object.defineProperty(navigator, 'vibrate', { value: vibrar, configurable: true, writable: true });
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 22, 17, 30, 0));
  h.agendamentos = [
    atendimento('a1', 'p1', 9, 'confirmado'),
    atendimento('a2', 'p3', 11, 'concluido'),
    atendimento('a3', 'p2', 13, 'pendente'),
  ];
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); window.innerWidth = 1024; window.matchMedia = matchMediaOriginal; });

const abrirComoCelular = () => { window.innerWidth = 390; };

describe('Agenda no celular: grade que cabe na tela', () => {
  it('a grade do dia não tem largura mínima abaixo de 640px (senão o cartão da direita sai pela borda)', () => {
    const { container } = montar();
    const grade = Array.from(container.querySelectorAll<HTMLElement>('div')).find(d => d.style.gridTemplateColumns.startsWith('48px'));
    expect(grade).toBeTruthy();
    expect(grade!.className).toMatch(/sm:min-w-\[400px\]/);
    expect(grade!.className).not.toMatch(/(^|\s)min-w-\[400px\]/);
  });
});

describe('Agenda no celular: cartões sem mini botões', () => {
  it('quem já passou e falta registrar recebe a etiqueta "Falta registrar" (só em tela de toque)', () => {
    abrirComoCelular();
    montar();
    const etiqueta = screen.getByText('Falta registrar');
    expect(etiqueta.className).toMatch(/\[@media\(pointer:fine\)\]:hidden/);
  });

  it('quem já foi atendido mostra a etiqueta "Atendido"', () => {
    abrirComoCelular();
    montar();
    const etiqueta = screen.getByText('Atendido', { selector: 'span.rounded-full' });
    expect(etiqueta.className).toMatch(/\[@media\(pointer:fine\)\]:hidden/);
  });

  it('os três mini botões (Atendido, Faltou, Pagar) ficam escondidos em tela de toque e continuam para o mouse', () => {
    montar();
    for (const titulo of ['Atendido', 'Faltou', 'Pagar']) {
      const botao = screen.getByTitle(titulo);
      expect(botao.parentElement!.className, titulo).toMatch(/\[@media\(pointer:coarse\)\]:hidden/);
    }
  });

  it('na vista Semana o cartão estreito mostra só um pontinho âmbar em quem falta registrar', () => {
    montar();
    const pontos = screen.getAllByLabelText('Falta registrar');
    expect(pontos).toHaveLength(1);
    expect(pontos[0].className).toMatch(/bg-amber-500/);
    expect(pontos[0].className).toMatch(/\[@media\(pointer:fine\)\]:hidden/);
  });

  it('tocar no cartão abre a janela do atendimento com Atendido, Faltou e Pagar em botões grandes', async () => {
    abrirComoCelular();
    montar();
    fireEvent.click(screen.getByText('Falta registrar'));
    const janela = await screen.findByRole('dialog');
    expect(within(janela).getByText('Editar Agendamento')).toBeInTheDocument();
    expect(within(janela).getByText('Ação Rápida')).toBeInTheDocument();
    for (const nome of [/Atendido/, /Faltou/, /Pagar/]) {
      expect(within(janela).getAllByRole('button', { name: nome }).length).toBeGreaterThan(0);
    }
  });
});

describe('Agenda no celular: aviso de pendentes em barra de uma linha', () => {
  it('mostra uma barra com a contagem e o nome de quem pediu o horário', () => {
    montar();
    const barra = screen.getByRole('button', { name: /1 pendente/ });
    expect(barra).toHaveTextContent('Helena Prado');
    expect(barra).toHaveTextContent('13:00');
    expect(barra.parentElement!.className).toMatch(/sm:hidden/);
  });

  it('o aviso completo continua para telas largas (a partir de 640px)', () => {
    montar();
    const aviso = screen.getByText('1 agendamento pendente', { selector: 'span' });
    expect(aviso.closest('div.hidden')?.className).toMatch(/sm:block/);
  });

  it('tocar na barra abre a folha com Confirmar + WhatsApp, Confirmar e Recusar', async () => {
    montar();
    fireEvent.click(screen.getByRole('button', { name: /1 pendente/ }));
    const folha = await screen.findByRole('dialog');
    expect(within(folha).getByText('1 agendamento pendente')).toBeInTheDocument();
    expect(within(folha).getByRole('button', { name: /Confirmar \+ WhatsApp/ })).toBeInTheDocument();
    expect(within(folha).getByRole('button', { name: /^Confirmar$/ })).toBeInTheDocument();
    expect(within(folha).getByRole('button', { name: /Recusar/ })).toBeInTheDocument();
  });

  it('sem pendentes a barra não aparece', () => {
    h.agendamentos = h.agendamentos.filter(a => a.status !== 'pendente');
    montar();
    expect(screen.queryByRole('button', { name: /pendente/ })).toBeNull();
  });
});

describe('Agenda: sensação de toque', () => {
  it('enquanto carrega mostra a grade em cinza e não a rodinha no meio da tela vazia', () => {
    h.loading = true;
    const { container } = montar();
    expect(screen.getByText('Carregando a agenda')).toBeInTheDocument();
    expect(container.querySelector('.animate-spin')).toBeNull();
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(5);
  });

  it('o cartão de atendimento responde ao toque e não inicia o puxar para atualizar', () => {
    abrirComoCelular();
    montar();
    const cartao = screen.getByText('Falta registrar').closest('[data-sem-puxar]') as HTMLElement | null;
    expect(cartao).not.toBeNull();
    expect(cartao!.className).toMatch(/(^|\s)toque(\s|$)/);
  });

  it('Confirmar um pendente dá uma vibração leve', async () => {
    montar();
    fireEvent.click(screen.getByRole('button', { name: /1 pendente/ }));
    const folha = await screen.findByRole('dialog');
    fireEvent.click(within(folha).getByRole('button', { name: /^Confirmar$/ }));
    expect(vibrar).toHaveBeenCalledWith(10);
  });

  it('Recusar um pendente dá uma vibração leve', async () => {
    montar();
    fireEvent.click(screen.getByRole('button', { name: /1 pendente/ }));
    const folha = await screen.findByRole('dialog');
    fireEvent.click(within(folha).getByRole('button', { name: /Recusar/ }));
    expect(vibrar).toHaveBeenCalledWith(10);
  });

  it('marcar Atendido num cartão dá uma vibração leve', () => {
    montar();
    fireEvent.click(screen.getByTitle('Atendido'));
    expect(vibrar).toHaveBeenCalledWith(10);
  });

  it('puxar a tela para baixo, no topo, atualiza a agenda', async () => {
    window.matchMedia = ((query: string) => ({
      matches: query.includes('coarse'), media: query, onchange: null,
      addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    })) as typeof window.matchMedia;
    const { container } = montar();
    const alvo = container.querySelector('h1, header, div') as HTMLElement;
    const dedo = (tipo: string, y: number) => {
      const ev = new Event(tipo, { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'touches', { value: tipo === 'touchend' ? [] : [{ clientX: 120, clientY: y }] });
      act(() => { alvo.dispatchEvent(ev); });
    };
    dedo('touchstart', 100);
    for (let y = 120; y <= 320; y += 20) dedo('touchmove', y);
    dedo('touchend', 320);
    await waitFor(() => expect(h.refresh).toHaveBeenCalledTimes(1));
  });
});

describe('Agenda: letra mínima no celular', () => {
  const abreviados = () => [...document.querySelectorAll('span.sm\\:hidden')].map(e => e.textContent ?? '').filter(x => /^(seg|ter|qua|qui|sex|sáb|dom)$/.test(x));
  const inteiros = () => [...document.querySelectorAll('span.hidden.sm\\:inline')].map(e => e.textContent ?? '').filter(x => /^(segunda|terça|quarta|quinta|sexta|sábado|domingo)$/.test(x));

  it('na vista Semana cada dia tem a versão de 3 letras (celular) e o nome inteiro (a partir de 640px)', () => {
    montar();
    expect(abreviados().sort()).toEqual(['dom', 'qua', 'qui', 'sex', 'seg', 'sáb', 'ter'].sort());
    expect(inteiros().sort()).toEqual(['domingo', 'quarta', 'quinta', 'sexta', 'segunda', 'sábado', 'terça'].sort());
  });

  it('na vista Dia o nome do dia continua inteiro, sem versão abreviada', () => {
    abrirComoCelular();
    montar();
    expect(abreviados()).toHaveLength(0);
  });
});
