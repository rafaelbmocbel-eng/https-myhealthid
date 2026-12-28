import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

type Args = Record<string, unknown>;

const h = vi.hoisted(() => ({
  vendas: [] as Array<Record<string, unknown>>,
  sessoes: [] as Array<Record<string, unknown>>,
  notas: [] as Array<Record<string, unknown>>,
  contexto: { papel: 'dono' } as null | { papel: 'dono' | 'profissional' | 'recepcao' },
  rpc: vi.fn(),
  tabelas: [] as string[],
  colunas: [] as string[],
  falhaNasNotas: false,
  falhaNasSessoes: false,
}));

vi.mock('@/integrations/supabase/client', () => {
  const cadeia: Record<string, unknown> = new Proxy({}, {
    get: (_a, prop) => {
      if (prop === 'then') return (ok: (v: unknown) => unknown) => Promise.resolve({ data: h.vendas, error: null }).then(ok);
      if (prop === 'select') return (colunas: string) => { h.colunas.push(colunas); return cadeia; };
      return () => cadeia;
    },
  });
  return { supabase: { from: (tabela: string) => { h.tabelas.push(tabela); return cadeia; }, rpc: (...a: unknown[]) => h.rpc(...a) } };
});
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/useClinicaContext', () => ({ useClinicaContext: () => ({ contexto: h.contexto, loading: false }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/components/clinica/BotaoEnviarCobranca', () => ({ default: () => <button type="button">Enviar cobrança</button> }));

import CaixaDoDia from '@/components/clinica/CaixaDoDia';

function venda(id: string, extra: Record<string, unknown>) {
  return {
    id, numero: 100, servico: 'Sessão avulsa', cliente_nome: 'Cliente Um', valor_total: 150, forma_pagamento: 'pix',
    status: 'confirmado', created_at: '2026-12-27T10:00:00-03:00', data_venda: '2026-12-27T10:00:00-03:00',
    motivo_cancelamento: null, ...extra,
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
      <MemoryRouter initialEntries={['/agenda-clinica']}>
        <Routes>
          <Route path="/agenda-clinica" element={<CaixaDoDia />} />
          <Route path="/notas-fiscais" element={<p>Tela de Notas fiscais</p>} />
        </Routes>
        <Local />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const linhaDe = (cliente: string) => screen.getByText(new RegExp(cliente)).closest('div.rounded-xl') as HTMLElement;
const idsPedidos = () => h.rpc.mock.calls.filter((c) => c[0] === 'notas_das_vendas').flatMap((c) => (c[1] as Args).p_ids as string[]);

beforeEach(() => {
  h.contexto = { papel: 'dono' };
  h.falhaNasNotas = false;
  h.falhaNasSessoes = false;
  h.sessoes = [];
  h.tabelas = [];
  h.colunas = [];
  h.vendas = [
    venda('v-falta', { cliente_nome: 'Ana Souza', numero: 301 }),
    venda('v-nota', { cliente_nome: 'Bruno Lima', numero: 302 }),
    venda('v-nao', { cliente_nome: 'Carla Dias', numero: 303 }),
    venda('v-pendente', { cliente_nome: 'Diego Rocha', numero: 304, status: 'pendente' }),
    venda('v-cancelada', { cliente_nome: 'Elisa Torres', numero: 305, status: 'cancelado', motivo_cancelamento: 'lançada em duplicidade' }),
    venda('v-zero', { cliente_nome: 'Fábio Nunes', numero: 306, valor_total: 0 }),
  ];
  h.notas = [
    { venda_id: 'v-nota', situacao: 'emitida', numero_nota: '1042', data_emissao: '2026-12-21', motivo: null },
    { venda_id: 'v-nao', situacao: 'nao_precisa', numero_nota: null, data_emissao: null, motivo: 'ja_coberta' },
  ];
  h.rpc.mockReset();
  h.rpc.mockImplementation(async (nome: string, args: Args) => {
    if (nome === 'caixa_sessoes_do_dia') {
      return h.falhaNasSessoes ? { data: null, error: { message: 'so_administrador_ou_recepcao' } } : { data: h.sessoes, error: null };
    }
    if (nome !== 'notas_das_vendas') return { data: null, error: { message: `função inesperada: ${nome}` } };
    if (h.falhaNasNotas) return { data: null, error: { message: 'so_o_administrador' } };
    return { data: h.notas.filter((n) => (args.p_ids as string[]).includes(n.venda_id as string)), error: null };
  });
});

afterEach(() => cleanup());

describe('Caixa do dia: situação da nota de cada venda paga', () => {
  it('mostra Falta nota, Com nota e Não precisa nas vendas pagas, ao lado de "Cancelar"', async () => {
    montar();
    await waitFor(() => expect(within(linhaDe('Ana Souza')).getByText('Falta nota')).toBeInTheDocument());
    expect(within(linhaDe('Bruno Lima')).getByText('Com nota')).toBeInTheDocument();
    expect(within(linhaDe('Carla Dias')).getByText('Não precisa')).toBeInTheDocument();
    expect(within(linhaDe('Ana Souza')).getByText('Pago')).toBeInTheDocument();
    expect(within(linhaDe('Ana Souza')).getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();
  });

  it('só vendas pagas e com valor entram: a receber, cancelada e valor zero ficam sem etiqueta e nem são consultadas', async () => {
    montar();
    await waitFor(() => expect(within(linhaDe('Ana Souza')).getByText('Falta nota')).toBeInTheDocument());
    for (const cliente of ['Diego Rocha', 'Elisa Torres', 'Fábio Nunes']) {
      expect(within(linhaDe(cliente)).queryByText(/Falta nota|Com nota|Não precisa/)).toBeNull();
    }
    expect(idsPedidos().sort()).toEqual(['v-falta', 'v-nao', 'v-nota']);
    expect(within(linhaDe('Diego Rocha')).getByRole('button', { name: 'Confirmar pagamento' })).toBeInTheDocument();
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

  it('o mês do atalho é o da data da venda, mesmo que o registro tenha sido feito hoje', async () => {
    h.vendas = [venda('v-antiga', { cliente_nome: 'Ana Souza', numero: 301, data_venda: '2026-11-30T22:00:00-03:00' })];
    montar();
    const atalho = await within(await screen.findByRole('region', { name: 'Caixa do dia' })).findByRole('link', { name: /Nota fiscal: Falta nota/ });
    expect(atalho).toHaveAttribute('href', '/notas-fiscais?mes=2026-11');
  });

  it('se a data da venda vier ilegível, a etiqueta aparece do mesmo jeito, só sem o atalho', async () => {
    h.vendas = [venda('v-sem-data', { cliente_nome: 'Ana Souza', numero: 301, data_venda: 'sem data' })];
    montar();
    await waitFor(() => expect(within(linhaDe('Ana Souza')).getByText('Falta nota')).toBeInTheDocument());
    expect(within(linhaDe('Ana Souza')).queryByRole('link')).toBeNull();
  });

  it('pede ao banco a data da venda, que é por onde o servidor define o mês da nota', async () => {
    montar();
    await waitFor(() => expect(within(linhaDe('Ana Souza')).getByText('Falta nota')).toBeInTheDocument());
    expect(h.colunas.some((c) => c.split(',').map((x) => x.trim()).includes('data_venda'))).toBe(true);
  });

  it('o botão antigo "Emitir nota", que nunca funcionou, não aparece mais e a tabela do emissor nem é lida', async () => {
    montar();
    await waitFor(() => expect(within(linhaDe('Ana Souza')).getByText('Falta nota')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /Emitir nota/ })).toBeNull();
    expect(screen.queryByText(/Emitir nota/)).toBeNull();
    expect(h.tabelas).toContain('vendas');
    expect(h.tabelas).not.toContain('notas_fiscais');
  });

  it.each([['profissional'], ['recepcao']] as const)('quem é da equipe (%s) não vê a etiqueta e o servidor das notas nem é consultado', async (papel) => {
    h.contexto = { papel };
    montar();
    await screen.findByText('Ana Souza', { exact: false });
    expect(screen.queryByText(/Falta nota|Com nota|Não precisa/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Emitir nota/ })).toBeNull();
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('caixa_sessoes_do_dia'));
    expect(idsPedidos()).toEqual([]);
    expect(within(linhaDe('Ana Souza')).getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();
  });

  it('se o servidor falhar, a lista do caixa continua igual, só sem as etiquetas', async () => {
    h.falhaNasNotas = true;
    montar();
    await screen.findByText('Ana Souza', { exact: false });
    await waitFor(() => expect(idsPedidos().length).toBeGreaterThan(0));
    expect(screen.queryByText('Falta nota')).toBeNull();
    expect(within(linhaDe('Ana Souza')).getByText('Pago')).toBeInTheDocument();
    expect(within(linhaDe('Ana Souza')).getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();
  });

  it('sem nenhuma venda paga, o servidor das notas não é consultado', async () => {
    h.vendas = [venda('v-pendente', { cliente_nome: 'Diego Rocha', numero: 304, status: 'pendente' })];
    montar();
    await screen.findByText('Diego Rocha', { exact: false });
    expect(idsPedidos()).toEqual([]);
  });
});
