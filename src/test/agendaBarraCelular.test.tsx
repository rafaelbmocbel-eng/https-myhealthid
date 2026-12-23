import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const h = vi.hoisted(() => ({
  papel: 'dono' as string,
  usuario: { id: 'u1' },
  criar: vi.fn(),
  toast: vi.fn(),
  locais: [] as Array<{ id: string; clinica_id: string; nome: string; endereco: string | null; ativo: boolean }>,
}));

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
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: h.usuario, loading: false, authReady: true }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/hooks/useAgendamentoNotifications', () => ({
  useAgendamentoNotifications: () => ({ pendingCount: 0, clearCount: vi.fn(), refetch: vi.fn() }),
}));
vi.mock('@/hooks/useMyIDFreshness', () => ({
  useMyIDFreshnessMap: () => ({ data: undefined }),
  getFreshnessInfo: () => null,
}));
vi.mock('@/hooks/useClinicaContext', () => ({ useClinicaContext: () => ({ papel: h.papel }) }));
vi.mock('@/hooks/useEquipe', () => ({ useEquipe: () => ({ membros: [] }) }));
vi.mock('@/hooks/useLocaisDaClinica', () => ({
  useLocaisParaAgenda: () => ({ clinicaId: h.locais.length ? 'c1' : null, locais: h.locais, disponiveis: h.locais }),
}));
vi.mock('@/hooks/useAgenda', () => ({
  useAgenda: () => ({
    agendamentos: [],
    pacientes: [{ id: 'p1', nome: 'Maria', sobrenome: 'Souza', email: null, telefone: null }],
    config: { horario_inicio: '06:00:00', horario_fim: '20:00:00', duracao_padrao: 60, dias_semana: { seg: true, ter: true, qua: true, qui: true, sex: true, sab: false, dom: false }, intervalo_entre_sessoes: 0, vagas_por_horario: 1, turnos: {} },
    loading: false,
    erro: null,
    createAgendamento: h.criar,
    createBatchAgendamentos: vi.fn(),
    updateAgendamento: vi.fn(),
    updateFutureAgendamentos: vi.fn(),
    deleteAgendamento: vi.fn(),
    deleteFutureAgendamentos: vi.fn(),
    createPaciente: vi.fn(),
    refresh: vi.fn(),
  }),
}));

import Agenda from '@/pages/Agenda';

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
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
  h.papel = 'dono';
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const classesDoTexto = async (nome: RegExp) => {
  const botao = await screen.findByRole('button', { name: nome }, { timeout: 5000 });
  const rotulo = Array.from(botao.querySelectorAll('span')).find(s => nome.test(s.textContent ?? ''));
  return rotulo?.className ?? '';
};

describe('Agenda no celular: barra de cima sem botão cortado', () => {
  it('os atalhos têm nome escrito em qualquer largura (nada de rótulo escondido por tela pequena)', async () => {
    montar();
    for (const nome of ['Vagas', 'Lista de espera', 'Sala de espera', 'Fechar expediente']) {
      const classes = await classesDoTexto(new RegExp(nome));
      expect(classes, nome).not.toMatch(/(^|\s)hidden(\s|$)/);
      expect(classes, nome).not.toMatch(/sm:inline/);
    }
  });

  it('Turma e Férias e bloqueios são atalhos na tira, não só no menu ⋯', () => {
    montar();
    expect(screen.getByRole('button', { name: /^Turma$/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Férias e bloqueios/ })).toBeInTheDocument();
  });

  it('o atalho Turma abre a janela de nova sessão de turma', async () => {
    montar();
    fireEvent.click(screen.getByRole('button', { name: /^Turma$/ }));
    expect(await screen.findByText('Nova Sessão de Turma', {}, { timeout: 5000 })).toBeInTheDocument();
  });

  it('Agenda da clínica entra na tira para o administrador e some para quem não é da clínica', () => {
    montar();
    expect(screen.getAllByRole('link', { name: /Agenda da clínica/ }).length).toBeGreaterThan(0);
    cleanup();
    h.papel = 'profissional';
    montar();
    expect(screen.queryByRole('link', { name: /Agenda da clínica/ })).toBeNull();
  });

  it('o assistente fica fora da tira do celular (o balão já leva até ele)', () => {
    montar();
    const link = screen.getByRole('link', { name: 'Assistente da agenda' });
    expect(link.className).toMatch(/hidden/);
    expect(link.className).toMatch(/md:inline-flex/);
  });

  it('as quatro vistas e a data continuam na barra', () => {
    montar();
    ['Dia', 'Semana', 'Mês', 'Controle'].forEach(v => expect(screen.getByRole('button', { name: v })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Próximo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Hoje$/ })).toBeInTheDocument();
  });
});
