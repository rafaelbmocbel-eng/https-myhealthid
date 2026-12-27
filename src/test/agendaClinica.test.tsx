import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({
  papel: 'recepcao' as string | null,
  rpcs: [] as Array<{ nome: string; args?: Record<string, unknown> }>,
  inseridos: [] as Array<Record<string, unknown>>,
  vendas: [] as Array<Record<string, unknown>>,
  caixa: [] as unknown[],
  atualizados: [] as Array<{ valor: Record<string, unknown>; id: unknown }>,
  agenda: [] as unknown[],
}));

vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/hooks/useClinicaContext', () => ({
  useClinicaContext: () => ({ papel: h.papel, contexto: h.papel ? { papel: h.papel } : null, loading: false }),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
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
    from: (tabela: string) => {
      const consulta: Record<string, unknown> = {};
      for (const m of ['select', 'not', 'gte', 'order']) consulta[m] = () => consulta;
      consulta.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: h.caixa, error: null }).then(ok);
      return {
        ...consulta,
        insert: (row: Record<string, unknown>) => {
          if (tabela === 'vendas') { h.vendas.push(row); return Promise.resolve({ error: null }); }
          h.inseridos.push(row);
          const r = Promise.resolve({ error: null });
          return Object.assign(r, { select: () => ({ single: () => Promise.resolve({ data: { id: 'novo-ag' }, error: null }) }) });
        },
        update: (valor: Record<string, unknown>) => ({
          eq: (_c: string, id: unknown) => { h.atualizados.push({ valor, id }); return Promise.resolve({ error: null }); },
        }),
      };
    },
  },
}));

import AgendaClinica from '@/pages/AgendaClinica';
import { conflitos, lerValor, linkWhatsapp, montarHorario, profissionaisQueAtendem, situacaoDaConfirmacao, type ItemAgendaClinica } from '@/lib/clinica/agendaClinica';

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
  h.vendas = [];
  h.caixa = [];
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

  it('lê valores em reais', () => {
    expect(lerValor('150')).toBe(150);
    expect(lerValor('1.250,50')).toBe(1250.5);
    expect(lerValor('R$ 80,00')).toBe(80);
    expect(lerValor('0')).toBeNull();
    expect(lerValor('abc')).toBeNull();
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

  it('Receber registra a venda ligada ao atendimento e ao profissional', async () => {
    renderizar();
    const fisio = await screen.findByRole('region', { name: 'Agenda de Bruno Fisio' });
    expect(within(fisio).getByText('Sem venda')).toBeInTheDocument();
    fireEvent.click(within(fisio).getByRole('button', { name: 'Receber' }));
    fireEvent.change(screen.getByLabelText('Valor (R$)'), { target: { value: '150,00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }));
    await waitFor(() => expect(h.vendas).toHaveLength(1));
    expect(h.vendas[0]).toMatchObject({
      terapeuta_id: 'fisio', paciente_id: 'p9', agendamento_id: 'a1', valor_total: 150, status: 'confirmado', forma_pagamento: 'pix',
    });
  });

  it('atendimento já pago mostra o valor e não oferece Receber', async () => {
    h.agenda = [item('a2', 'fisio', as(9), as(10), { venda_total: 200, venda_pendente: false })];
    renderizar();
    const fisio = await screen.findByRole('region', { name: 'Agenda de Bruno Fisio' });
    expect(within(fisio).getByText(/Pago R\$\s?200,00/)).toBeInTheDocument();
    expect(within(fisio).queryByRole('button', { name: 'Receber' })).toBeNull();
  });

  it('marcar com cobrança na chegada cria a venda pendente ligada à marcação nova', async () => {
    renderizar();
    await screen.findByRole('region', { name: 'Agenda de Ana Nutri' });
    fireEvent.click(screen.getByRole('button', { name: 'Marcar para Ana Nutri' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Nome do cliente sem cadastro' }), { target: { value: 'Pedro' } });
    fireEvent.change(screen.getByLabelText('Hora'), { target: { value: '16:00' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Na chegada' }));
    expect(screen.getByRole('button', { name: 'Marcar' })).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox', { name: 'Valor da cobrança' }), { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: 'Marcar' }));
    await waitFor(() => expect(h.vendas).toHaveLength(1));
    expect(h.vendas[0]).toMatchObject({ terapeuta_id: 'nutri', agendamento_id: 'novo-ag', valor_total: 120, status: 'pendente', cliente_nome: 'Pedro' });
  });

  it('caixa do dia soma o recebido e o pendente, sem contar cancelada', async () => {
    h.caixa = [
      { id: 'v1', numero: 7, cliente_nome: 'A', servico: 'Retorno', valor_total: 100, forma_pagamento: 'pix', status: 'confirmado', created_at: as(9), motivo_cancelamento: null },
      { id: 'v2', numero: 8, cliente_nome: 'B', servico: 'Retorno', valor_total: 50, forma_pagamento: 'dinheiro', status: 'pendente', created_at: as(10), motivo_cancelamento: null },
      { id: 'v3', numero: 9, cliente_nome: 'C', servico: 'Retorno', valor_total: 999, forma_pagamento: 'pix', status: 'cancelado', created_at: as(11), motivo_cancelamento: 'duplicada' },
    ];
    renderizar();
    fireEvent.click(await screen.findByRole('tab', { name: 'Caixa do dia' }));
    const caixa = await screen.findByRole('region', { name: 'Caixa do dia' });
    expect(within(caixa).getByText('Recebido hoje').nextSibling?.textContent).toMatch(/100,00/);
    expect(within(caixa).getByText('A receber').nextSibling?.textContent).toMatch(/50,00/);
    expect(within(caixa).getByText('Motivo: duplicada')).toBeInTheDocument();
  });

  it('cancelar venda exige motivo', async () => {
    h.caixa = [{ id: 'v1', numero: 7, cliente_nome: 'A', servico: 'Retorno', valor_total: 100, forma_pagamento: 'pix', status: 'confirmado', created_at: as(9), motivo_cancelamento: null }];
    renderizar();
    fireEvent.click(await screen.findByRole('tab', { name: 'Caixa do dia' }));
    const caixa = await screen.findByRole('region', { name: 'Caixa do dia' });
    fireEvent.click(within(caixa).getByRole('button', { name: 'Cancelar' }));
    const confirmar = screen.getByRole('button', { name: 'Cancelar venda' });
    expect(confirmar).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox', { name: 'Motivo do cancelamento' }), { target: { value: 'lançada em duplicidade' } });
    fireEvent.click(confirmar);
    await waitFor(() => expect(h.atualizados).toEqual([{ valor: { status: 'cancelado', motivo_cancelamento: 'lançada em duplicidade' }, id: 'v1' }]));
  });

  it('a aba de atendidos sem venda é só do administrador', async () => {
    renderizar();
    await screen.findByRole('tab', { name: 'Caixa do dia' });
    expect(screen.queryByRole('tab', { name: 'Atendidos sem venda' })).toBeNull();
  });

  it('profissional comum não usa esta tela', () => {
    h.papel = 'profissional';
    renderizar();
    expect(screen.getByText(/Esta tela é do administrador e da recepção/)).toBeInTheDocument();
    expect(h.rpcs).toHaveLength(0);
  });
});

describe('fase 2: pacote, confirmação e cobrança', () => {
  it('a recepção vende um pacote pelo profissional numa chamada só ao banco', async () => {
    renderizar();
    const coluna = await screen.findByRole('region', { name: 'Agenda de Bruno Fisio' });
    fireEvent.click(within(coluna).getByRole('button', { name: 'Pacote' }));
    fireEvent.change(screen.getByLabelText('Sessões'), { target: { value: '8' } });
    fireEvent.change(screen.getByLabelText('Valor total (R$)'), { target: { value: '800,00' } });
    expect(screen.getByText(/R\$\s?100,00 por sessão/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Cobrar depois' }));
    fireEvent.click(screen.getByRole('button', { name: 'Vender pacote' }));
    await waitFor(() => expect(h.rpcs.some((r) => r.nome === 'clinica_vender_pacote')).toBe(true));
    const chamada = h.rpcs.find((r) => r.nome === 'clinica_vender_pacote')!;
    expect(chamada.args).toMatchObject({ p_terapeuta: 'fisio', p_paciente: 'p9', p_sessoes: 8, p_valor: 800, p_pago: false });
    expect(h.vendas).toHaveLength(0);
  });

  it('cliente com pacote ativo não recebe a oferta de outro pacote', async () => {
    h.agenda = [item('a1', 'fisio', as(9), as(10), { paciente_id: 'p9', tem_pacote: true })];
    renderizar();
    const coluna = await screen.findByRole('region', { name: 'Agenda de Bruno Fisio' });
    expect(within(coluna).queryByRole('button', { name: 'Pacote' })).toBeNull();
  });

  it('mostra se o cliente confirmou pelo WhatsApp', async () => {
    h.agenda = [item('a1', 'fisio', as(9), as(10), { confirmacao_enviada_em: as(8), confirmado_pelo_paciente_em: null })];
    renderizar();
    expect(await screen.findByText('Confirmação enviada, sem resposta')).toBeInTheDocument();
    expect(situacaoDaConfirmacao(item('b', 'f', as(9), as(10), { confirmado_pelo_paciente_em: as(8) }))?.rotulo).toBe('Cliente confirmou');
    expect(situacaoDaConfirmacao(item('c', 'f', as(9), as(10)))).toBeNull();
  });

  it('link do WhatsApp põe o código do Brasil e a mensagem', () => {
    expect(linkWhatsapp('(61) 99999-0000', 'Olá & tchau')).toBe('https://wa.me/5561999990000?text=Ol%C3%A1%20%26%20tchau');
    expect(linkWhatsapp(null, 'x')).toBe('https://wa.me/?text=x');
  });
});
