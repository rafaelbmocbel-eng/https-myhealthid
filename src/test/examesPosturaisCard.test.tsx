import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const h = vi.hoisted(() => ({ linhas: [] as unknown[] }));
vi.mock('@/lib/dosagem/db', () => {
  const q: Record<string, unknown> = {};
  q.select = () => q; q.eq = () => q;
  q.order = () => Promise.resolve({ data: h.linhas, error: null });
  return { tabela: () => q };
});
vi.mock('@/hooks/useLaudoDaSessao', () => ({ useFotosDoLaudo: () => ({ data: undefined }) }));

import ExamesPosturaisCard from '@/components/presencial/ExamesPosturaisCard';

const liberado = { liberadoEm: '2026-12-10T10:00:00Z', itens: [{ posicao: 'frente', vista: 'Frente', regiao: 'Pelve', valor: '6,1°', nivel: 'acentuado', achado: 'Pelve inclinada.', conduta: 'Fortalecer glúteo médio.' }] };
const linhas = [
  { id: 'n1', created_at: '2026-12-10T09:00:00Z', dados_extras: { sessao_id: 's1', revisao: { 'frente:pelve': { estado: 'confirmado', mostrarCliente: true } }, liberado } },
  { id: 'n2', created_at: '2026-12-12T09:00:00Z', dados_extras: { sessao_id: 's2', revisao: {}, liberado: null } },
];

function montar(doCliente: boolean) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><ExamesPosturaisCard pacienteId="p1" doCliente={doCliente} /></QueryClientProvider>);
}

afterEach(() => { cleanup(); h.linhas = []; });

describe('Exames posturais no histórico', () => {
  it('o cliente vê só o laudo liberado', async () => {
    h.linhas = linhas;
    montar(true);
    const botoes = await screen.findAllByRole('button', { name: /Avaliação postural por foto/ });
    expect(botoes).toHaveLength(1);
    fireEvent.click(botoes[0]);
    expect(screen.getByText('Pelve inclinada.')).toBeInTheDocument();
  });

  it('o profissional vê também o que está em revisão', async () => {
    h.linhas = linhas;
    montar(false);
    expect(await screen.findAllByRole('button', { name: /Avaliação postural por foto/ })).toHaveLength(2);
    expect(screen.getByText(/Em revisão/)).toBeInTheDocument();
    expect(screen.getByText(/Liberado ao cliente/)).toBeInTheDocument();
  });

  it('o cliente sem laudo liberado não vê o cartão', async () => {
    h.linhas = [linhas[1]];
    montar(true);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('exames-posturais')).toBeNull();
  });
});
