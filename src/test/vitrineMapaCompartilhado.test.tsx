import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

type Registro = Record<string, unknown>;

const h = vi.hoisted(() => ({
  pedidos: [] as Registro[],
  mapas: [] as Registro[],
  mapasErro: false,
}));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'prof-1' } }) }));
vi.mock('@/hooks/usePlanoAtivo', () => ({ usePlanoAtivo: () => ({ data: { status: 'ativa', data_fim: null } }) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (nome: string) => Promise.resolve(nome === 'minhas_solicitacoes_conexao' ? { data: h.pedidos, error: null } : { data: null, error: null }),
    from: (tabela: string) => {
      const b: Record<string, unknown> = {};
      const resolver = () => {
        if (tabela === 'solicitacoes_conexao') {
          return h.mapasErro ? { data: null, error: { message: 'coluna não existe' } } : { data: h.mapas, error: null };
        }
        return { data: null, error: null };
      };
      for (const m of ['select', 'eq', 'not', 'update']) b[m] = () => b;
      b.maybeSingle = () => Promise.resolve(resolver());
      b.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(resolver()).then(ok, ko);
      return b;
    },
  },
}));

import VitrineConfig from '@/components/configuracoes/VitrineConfig';

const pedido = (id: string, nome: string): Registro => ({
  id, paciente_user_id: `user-${id}`, status: 'pendente', mensagem: null,
  created_at: '2026-12-21T10:00:00Z', paciente_nome: nome, paciente_email: null,
});

function montar() {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={cliente}>
      <MemoryRouter><VitrineConfig /></MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  h.pedidos = [pedido('a', 'Cliente com mapa'), pedido('b', 'Cliente sem mapa')];
  h.mapas = [{
    id: 'a',
    mapa_compartilhado: {
      gerado_em: '2026-12-21T09:00:00Z',
      eixos: [
        { id: 'corpo', nivel: 'amarelo', atencao: ['Dor'] },
        { id: 'mente', nivel: 'verde', atencao: [] },
        { id: 'vida', nivel: 'verde', atencao: [] },
      ],
      metas: [{ nome: 'subir escada', nota: 4 }],
    },
  }];
  h.mapasErro = false;
});
afterEach(cleanup);

describe('mapa compartilhado no pedido, visto pelo profissional', () => {
  it('só o pedido que veio com mapa mostra o resumo, e diz o que não foi compartilhado', async () => {
    montar();
    const resumo = await screen.findByText('Mapa compartilhado pelo cliente');
    expect(screen.getAllByText('Mapa compartilhado pelo cliente')).toHaveLength(1);

    const cartao = resumo.closest('details') as HTMLElement;
    expect(within(cartao).getByText(/Compartilhado pelo cliente: mapa e metas\. O histórico clínico não foi compartilhado\./)).toBeTruthy();
    expect(within(cartao).getByText('Corpo')).toBeTruthy();
    expect(within(cartao).getByText('Atenção')).toBeTruthy();
    expect(within(cartao).getByText('Dor')).toBeTruthy();
    expect(within(cartao).getByText('subir escada')).toBeTruthy();
    expect(within(cartao).getByText(/não um diagnóstico/)).toBeTruthy();

    const semMapa = screen.getByText('Cliente sem mapa').closest('div') as HTMLElement;
    expect(within(semMapa).queryByText('Mapa compartilhado pelo cliente')).toBeNull();
  });

  it('se o resumo vier fora do formato, o pedido aparece normal, sem resumo', async () => {
    h.mapas = [{ id: 'a', mapa_compartilhado: { qualquer: 'coisa' } }];
    montar();
    await screen.findByText('Cliente com mapa');
    await waitFor(() => expect(screen.queryByText('Mapa compartilhado pelo cliente')).toBeNull());
  });

  it('se a leitura do resumo falhar, os pedidos continuam aparecendo', async () => {
    h.mapasErro = true;
    montar();
    expect(await screen.findByText('Cliente com mapa')).toBeTruthy();
    expect(screen.getByText('Cliente sem mapa')).toBeTruthy();
    expect(screen.queryByText('Mapa compartilhado pelo cliente')).toBeNull();
  });
});
