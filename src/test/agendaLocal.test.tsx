import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const h = vi.hoisted(() => ({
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

const local = (id: string, nome: string) => ({ id, clinica_id: 'c1', nome, endereco: null, ativo: true });

const arvore = (qc: QueryClient) => (
  <QueryClientProvider client={qc}>
    <MemoryRouter initialEntries={['/agenda?novo=1&paciente=p1']}>
      <Agenda />
    </MemoryRouter>
  </QueryClientProvider>
);

const abrirNovoAtendimento = async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tela = render(arvore(qc));
  const dialogo = await screen.findByRole('dialog');
  return { dialogo, tela, qc };
};

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
  h.criar.mockReset();
  h.criar.mockResolvedValue({ id: 'a1' });
  h.toast.mockReset();
  h.locais = [];
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Agenda: campo Setor do atendimento', () => {
  it('quem trabalha sozinho não vê o campo e o agendamento não leva local_id', async () => {
    const { dialogo } = await abrirNovoAtendimento();
    expect(within(dialogo).queryByRole('group', { name: 'Setor do atendimento' })).toBeNull();
    fireEvent.click(within(dialogo).getByRole('button', { name: /^Agendar$/ }));
    await waitFor(() => expect(h.criar).toHaveBeenCalledTimes(1));
    expect(Object.keys(h.criar.mock.calls[0][0])).not.toContain('local_id');
  });

  it('com dois setores, não salva sem escolher e depois grava o setor escolhido', async () => {
    h.locais = [local('l1', 'Centro'), local('l2', 'Zona Sul')];
    const { dialogo } = await abrirNovoAtendimento();
    const grupo = within(dialogo).getByRole('group', { name: 'Setor do atendimento' });
    expect(within(grupo).getByRole('button', { name: 'Centro' })).toBeInTheDocument();

    fireEvent.click(within(dialogo).getByRole('button', { name: /^Agendar$/ }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Escolha o setor' })));
    expect(h.criar).not.toHaveBeenCalled();

    fireEvent.click(within(grupo).getByRole('button', { name: 'Zona Sul' }));
    fireEvent.click(within(dialogo).getByRole('button', { name: /^Agendar$/ }));
    await waitFor(() => expect(h.criar).toHaveBeenCalledTimes(1));
    expect(h.criar.mock.calls[0][0]).toMatchObject({ local_id: 'l2' });
  });

  it('com um único setor, o atendimento novo já nasce nele', async () => {
    h.locais = [local('l1', 'Centro')];
    const { dialogo } = await abrirNovoAtendimento();
    fireEvent.click(within(dialogo).getByRole('button', { name: /^Agendar$/ }));
    await waitFor(() => expect(h.criar).toHaveBeenCalledTimes(1));
    expect(h.toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Escolha o setor' }));
    expect(h.criar.mock.calls[0][0]).toMatchObject({ local_id: 'l1' });
  });

  it('se a lista de setores chega depois de abrir o formulário e há um só, ele entra sozinho', async () => {
    const { dialogo, tela, qc } = await abrirNovoAtendimento();
    expect(within(dialogo).queryByRole('group', { name: 'Setor do atendimento' })).toBeNull();
    h.locais = [local('l1', 'Centro')];
    tela.rerender(arvore(qc));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /^Agendar$/ }));
    await waitFor(() => expect(h.criar).toHaveBeenCalledTimes(1));
    expect(h.criar.mock.calls[0][0]).toMatchObject({ local_id: 'l1' });
  });

  it('bloqueio de horário não exige setor, nem o rótulo leva asterisco', async () => {
    h.locais = [local('l1', 'Centro'), local('l2', 'Zona Sul')];
    const { dialogo } = await abrirNovoAtendimento();
    expect(within(dialogo).getByText('Setor *')).toBeInTheDocument();

    fireEvent.click(within(dialogo).getAllByRole('combobox')[0]);
    fireEvent.click(await screen.findByText('— Bloqueio de horário —'));

    await waitFor(() => expect(within(screen.getByRole('dialog')).getByText('Setor')).toBeInTheDocument());
    expect(within(screen.getByRole('dialog')).queryByText('Setor *')).toBeNull();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Agendar$/ }));
    await waitFor(() => expect(h.criar).toHaveBeenCalledTimes(1));
    expect(h.toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Escolha o setor' }));
    expect(Object.keys(h.criar.mock.calls[0][0])).not.toContain('local_id');
  });
});
