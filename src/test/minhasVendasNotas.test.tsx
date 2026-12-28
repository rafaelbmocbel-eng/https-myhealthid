import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

type Args = Record<string, unknown>;

const h = vi.hoisted(() => ({
  vendas: [] as Array<Record<string, unknown>>,
  notas: [] as Array<Record<string, unknown>>,
  contexto: null as null | { papel: 'dono' | 'profissional' | 'recepcao' },
  rpc: vi.fn(),
  falhaNasNotas: false,
}));

vi.mock('@/integrations/supabase/client', () => {
  const cadeia: Record<string, unknown> = new Proxy({}, {
    get: (_a, prop) => {
      if (prop === 'then') return (ok: (v: unknown) => unknown) => Promise.resolve({ data: h.vendas, error: null }).then(ok);
      return () => cadeia;
    },
  });
  return { supabase: { from: () => cadeia, rpc: (...a: unknown[]) => h.rpc(...a) } };
});
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1' }, profile: { nome: 'Helena', sobrenome: 'Prado' }, loading: false, authReady: true }),
}));
vi.mock('@/hooks/useClinicaContext', () => ({ useClinicaContext: () => ({ contexto: h.contexto, loading: false }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/components/clinica/BotaoEnviarCobranca', () => ({ default: () => <button type="button">Enviar cobrança</button> }));
vi.mock('@/components/clinica/VendaRapidaDialog', () => ({ default: () => null }));

import MinhasVendas from '@/pages/MinhasVendas';

function venda(id: string, extra: Record<string, unknown>) {
  return {
    id, numero: 100, servico: 'Sessão avulsa', cliente_nome: 'Cliente Um', valor_total: 150, forma_pagamento: 'pix',
    status: 'confirmado', data_venda: '2026-12-20T15:00:00-03:00', clinica_id: null, registrado_por: 'u1', ...extra,
  };
}

function Local() {
  const { pathname, search } = useLocation();
  return <p data-testid="local">{pathname}{search}</p>;
}

function montar() {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={cliente}>
      <MemoryRouter initialEntries={['/minhas-vendas']}>
        <Routes>
          <Route path="/minhas-vendas" element={<MinhasVendas />} />
          <Route path="/notas-fiscais" element={<p>Tela de Notas fiscais</p>} />
        </Routes>
        <Local />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const linhaDe = (cliente: string) => screen.getByText(new RegExp(cliente)).closest('div.rounded-lg') as HTMLElement;
const idsPedidos = () => h.rpc.mock.calls.filter((c) => c[0] === 'notas_das_vendas').flatMap((c) => (c[1] as Args).p_ids as string[]);

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-27T15:00:00-03:00'));
});

beforeEach(() => {
  h.contexto = null;
  h.falhaNasNotas = false;
  h.vendas = [
    venda('v-falta', { cliente_nome: 'Ana Souza', numero: 301 }),
    venda('v-nota', { cliente_nome: 'Bruno Lima', numero: 302 }),
    venda('v-nao', { cliente_nome: 'Carla Dias', numero: 303 }),
    venda('v-pendente', { cliente_nome: 'Diego Rocha', numero: 304, status: 'pendente' }),
    venda('v-cancelada', { cliente_nome: 'Elisa Torres', numero: 305, status: 'cancelado' }),
    venda('v-zero', { cliente_nome: 'Fábio Nunes', numero: 306, valor_total: 0 }),
  ];
  h.notas = [
    { venda_id: 'v-nota', situacao: 'emitida', numero_nota: '1042', data_emissao: '2026-12-21', motivo: null },
    { venda_id: 'v-nao', situacao: 'nao_precisa', numero_nota: null, data_emissao: null, motivo: 'ja_coberta' },
  ];
  h.rpc.mockReset();
  h.rpc.mockImplementation(async (nome: string, args: Args) => {
    if (nome === 'minhas_sessoes_cobradas') return { data: [], error: null };
    if (nome !== 'notas_das_vendas') return { data: null, error: { message: `função inesperada: ${nome}` } };
    if (h.falhaNasNotas) return { data: null, error: { message: 'so_o_administrador' } };
    return { data: h.notas.filter((n) => (args.p_ids as string[]).includes(n.venda_id as string)), error: null };
  });
});

afterEach(() => cleanup());

describe('Minhas vendas: situação da nota de cada venda paga', () => {
  it('mostra Falta nota, Com nota e Não precisa nas vendas pagas, ao lado do "Pago"', async () => {
    montar();
    await waitFor(() => expect(within(linhaDe('Ana Souza')).getByText('Falta nota')).toBeInTheDocument());
    expect(within(linhaDe('Bruno Lima')).getByText('Com nota')).toBeInTheDocument();
    expect(within(linhaDe('Carla Dias')).getByText('Não precisa')).toBeInTheDocument();
    expect(within(linhaDe('Ana Souza')).getByText('Pago')).toBeInTheDocument();
  });

  it('só vendas pagas e com valor entram: a receber, cancelada e valor zero ficam sem etiqueta e nem são consultadas', async () => {
    montar();
    await waitFor(() => expect(within(linhaDe('Ana Souza')).getByText('Falta nota')).toBeInTheDocument());
    for (const cliente of ['Diego Rocha', 'Elisa Torres', 'Fábio Nunes']) {
      expect(within(linhaDe(cliente)).queryByText(/Falta nota|Com nota|Não precisa/)).toBeNull();
    }
    expect(idsPedidos().sort()).toEqual(['v-falta', 'v-nao', 'v-nota']);
  });

  it('a etiqueta é um atalho para o mês da venda em Notas fiscais', async () => {
    montar();
    await waitFor(() => expect(within(linhaDe('Ana Souza')).getByText('Falta nota')).toBeInTheDocument());
    const atalho = within(linhaDe('Ana Souza')).getByRole('link', { name: 'Nota fiscal: Falta nota. Abrir Notas fiscais do mês' });
    expect(atalho).toHaveAttribute('href', '/notas-fiscais?mes=2026-12');
    fireEvent.click(atalho);
    expect(await screen.findByText('Tela de Notas fiscais')).toBeInTheDocument();
    expect(screen.getByTestId('local').textContent).toBe('/notas-fiscais?mes=2026-12');
  });

  it('o botão antigo "Emitir nota", que nunca funcionou, não aparece mais', async () => {
    montar();
    await waitFor(() => expect(within(linhaDe('Ana Souza')).getByText('Falta nota')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /Emitir nota/ })).toBeNull();
    expect(screen.queryByText(/Emitir nota/)).toBeNull();
  });

  it('o administrador da clínica também vê a etiqueta', async () => {
    h.contexto = { papel: 'dono' };
    montar();
    await waitFor(() => expect(within(linhaDe('Ana Souza')).getByText('Falta nota')).toBeInTheDocument());
  });

  it.each([['profissional'], ['recepcao']] as const)('quem é da equipe (%s) não vê a etiqueta e o servidor nem é consultado', async (papel) => {
    h.contexto = { papel };
    montar();
    await screen.findByText('Ana Souza', { exact: false });
    expect(screen.queryByText('Falta nota')).toBeNull();
    expect(screen.queryByRole('button', { name: /Emitir nota/ })).toBeNull();
    expect(idsPedidos()).toEqual([]);
  });

  it('se o servidor falhar, a lista de vendas continua igual, só sem as etiquetas', async () => {
    h.falhaNasNotas = true;
    montar();
    await screen.findByText('Ana Souza', { exact: false });
    await waitFor(() => expect(idsPedidos().length).toBeGreaterThan(0));
    expect(screen.queryByText('Falta nota')).toBeNull();
    expect(within(linhaDe('Ana Souza')).getByText('Pago')).toBeInTheDocument();
  });
});
