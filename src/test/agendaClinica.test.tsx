import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({
  papel: 'recepcao' as string | null,
  rpcs: [] as Array<{ nome: string; args?: Record<string, unknown> }>,
  inseridos: [] as Array<Record<string, unknown>>,
  atualizados: [] as Array<{ valor: Record<string, unknown>; id: unknown }>,
  agenda: [] as unknown[],
}));

vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/hooks/useClinicaContext', () => ({ useClinicaContext: () => ({ papel: h.papel, loading: false }) }));
vi.mock('@/hooks/useMinhaClinica', () => ({
  useMinhaClinica: () => ({
    isLoading: false,
    data: {
      clinica: { id: 'c1', nome: 'Clínica', ativa: true, sou_dono: false, limite: 5, dono_atende: false },
      convites: [],
      membros: [
        { id: 'm0', user_id: 'dono', papel: 'dono', status: 'ativo', perfil: null, nome: 'Rafael', email: null },
        { id: 'm1', user_id: 'fisio', papel: 'profissional', status: 'ativo', perfil: 'fisioterapeuta', nome: 'Bruno Fisio', email: null },
        { id: 'm2', user_id: 'nutri', papel: 'profissional', status: 'ativo', perfil: 'nutricionista', nome: 'Ana Nutri', email: null },
        { id: 'm3', user_id: 'recep', papel: 'recepcao', status: 'ativo', perfil: null, nome: 'Carla Recepção', email: null },
      ],
    },
  }),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (nome: string, args?: Record<string, unknown>) => {
      h.rpcs.push({ nome, args });
      if (nome === 'clinica_agenda') return Promise.resolve({ data: h.agenda, error: null });
      if (nome === 'clinica_clientes') return Promise.resolve({ data: [{ id: 'pac-1', nome: 'Maria', sobrenome: 'Silva', telefone: '61999990000' }], error: null });
      return Promise.resolve({ data: null, error: null });
    },
    from: () => ({
      insert: (row: Record<string, unknown>) => { h.inseridos.push(row); return Promise.resolve({ error: null }); },
      update: (valor: Record<string, unknown>) => ({
        eq: (_c: string, id: unknown) => { h.atualizados.push({ valor, id }); return Promise.resolve({ error: null }); },
      }),
    }),
  },
}));

import AgendaClinica from '@/pages/AgendaClinica';
import { conflitos, montarHorario, profissionaisQueAtendem, type ItemAgendaClinica } from '@/lib/clinica/agendaClinica';

const hoje = new Date();
const as = (h: number, m = 0) => new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate(), h, m).toISOString();
const item = (id: string, terapeuta: string, ini: string, fim: string, extra: Partial<ItemAgendaClinica> = {}): ItemAgendaClinica => ({
  id, terapeuta_id: terapeuta, profissional_nome: null, paciente_id: null, cliente_nome: null, cliente_telefone: null,
  titulo: `Cliente ${id}`, data_inicio: ini, data_fim: fim, status: 'confirmado', tipo_atendimento: 'retorno', observacoes: null,
  local_id: null, ...extra,
});

function renderizar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter><AgendaClinica /></MemoryRouter></QueryClientProvider>);
}

beforeEach(() => {
  h.papel = 'recepcao';
  h.rpcs = [];
  h.inseridos = [];
  h.atualizados = [];
  h.agenda = [item('a1', 'fisio', as(9), as(10), { cliente_nome: 'João Souza', paciente_id: 'p9', cliente_telefone: '6188887777' })];
});
afterEach(cleanup);

describe('regras da agenda da clínica', () => {
  it('só quem atende recebe marcação: a recepção e o administrador que não atende ficam fora', () => {
    const lista = profissionaisQueAtendem({
      clinica: { id: 'c', nome: 'c', ativa: true, sou_dono: true, limite: 3, dono_atende: false },
      convites: [],
      membros: [
        { id: '1', user_id: 'd', papel: 'dono', status: 'ativo', perfil: null, nome: 'Dono', email: null },
        { id: '2', user_id: 'p', papel: 'profissional', status: 'ativo', perfil: 'fisioterapeuta', nome: 'Prof', email: null },
        { id: '3', user_id: 'r', papel: 'recepcao', status: 'ativo', perfil: null, nome: 'Recep', email: null },
      ],
    });
    expect(lista.map((p) => p.user_id)).toEqual(['p']);
  });

  it('o administrador que atende recebe marcação', () => {
    const lista = profissionaisQueAtendem({
      clinica: { id: 'c', nome: 'c', ativa: true, sou_dono: true, limite: 3, dono_atende: true },
      convites: [],
      membros: [{ id: '1', user_id: 'd', papel: 'dono', status: 'ativo', perfil: null, nome: 'Dono', email: null }],
    });
    expect(lista.map((p) => p.user_id)).toEqual(['d']);
  });

  it('conflito só com o mesmo profissional, ignorando cancelados e a própria marcação', () => {
    const itens = [
      item('x', 'fisio', as(9), as(10)),
      item('y', 'fisio', as(9, 30), as(10), { status: 'cancelado' }),
      item('z', 'nutri', as(9), as(10)),
    ];
    expect(conflitos(itens, 'fisio', as(9, 30), as(10, 30)).map((c) => c.id)).toEqual(['x']);
    expect(conflitos(itens, 'fisio', as(9, 30), as(10, 30), 'x')).toEqual([]);
    expect(conflitos(itens, 'fisio', as(10), as(11))).toEqual([]);
  });

  it('monta o horário pela duração e recusa dado inválido', () => {
    const r = montarHorario('2026-12-14', '14:30', 50)!;
    expect(new Date(r.fim).getTime() - new Date(r.inicio).getTime()).toBe(50 * 60_000);
    expect(new Date(r.inicio).getHours()).toBe(14);
    expect(montarHorario('2026-12-14', '', 50)).toBeNull();
  });
});

describe('tela Agenda da clínica', () => {
  it('a recepção vê uma coluna por profissional que atende, com as marcações do dia', async () => {
    renderizar();
    const fisio = await screen.findByRole('region', { name: 'Agenda de Bruno Fisio' });
    expect(within(fisio).getByText('João Souza')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Agenda de Ana Nutri' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Agenda de Carla Recepção' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Agenda de Rafael' })).toBeNull();
    expect(h.rpcs[0].nome).toBe('clinica_agenda');
  });

  it('o filtro mostra só a agenda do profissional escolhido', async () => {
    renderizar();
    await screen.findByRole('region', { name: 'Agenda de Bruno Fisio' });
    fireEvent.click(screen.getByRole('tab', { name: 'Ana Nutri' }));
    expect(screen.queryByRole('region', { name: 'Agenda de Bruno Fisio' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Agenda de Ana Nutri' })).toBeInTheDocument();
  });

  it('marca para o profissional da coluna com cliente da clínica', async () => {
    renderizar();
    await screen.findByRole('region', { name: 'Agenda de Ana Nutri' });
    fireEvent.click(screen.getByRole('button', { name: 'Marcar para Ana Nutri' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Buscar cliente' }), { target: { value: 'Mar' } });
    fireEvent.click(await screen.findByRole('button', { name: /Maria Silva/ }));
    fireEvent.change(screen.getByLabelText('Hora'), { target: { value: '15:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Marcar' }));
    await waitFor(() => expect(h.inseridos).toHaveLength(1));
    expect(h.inseridos[0]).toMatchObject({ terapeuta_id: 'nutri', paciente_id: 'pac-1', titulo: 'Maria Silva', status: 'confirmado' });
    expect(new Date(String(h.inseridos[0].data_inicio)).getHours()).toBe(15);
  });

  it('avisa do choque de horário com o mesmo profissional', async () => {
    renderizar();
    await screen.findByRole('region', { name: 'Agenda de Bruno Fisio' });
    fireEvent.click(screen.getByRole('button', { name: 'Marcar para Bruno Fisio' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Nome do cliente sem cadastro' }), { target: { value: 'Pedro' } });
    fireEvent.change(screen.getByLabelText('Hora'), { target: { value: '09:30' } });
    expect(screen.getByText(/Esse horário já tem João Souza/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Marcar mesmo assim' })).toBeInTheDocument();
  });

  it('cancelar muda o status (não apaga)', async () => {
    renderizar();
    const fisio = await screen.findByRole('region', { name: 'Agenda de Bruno Fisio' });
    fireEvent.click(within(fisio).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(h.atualizados).toEqual([{ valor: { status: 'cancelado' }, id: 'a1' }]));
  });

  it('profissional comum não usa esta tela', () => {
    h.papel = 'profissional';
    renderizar();
    expect(screen.getByText(/Esta tela é do administrador e da recepção/)).toBeInTheDocument();
    expect(h.rpcs).toHaveLength(0);
  });
});
