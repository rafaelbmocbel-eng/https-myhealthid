import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const h = vi.hoisted(() => ({ chamadas: [] as Array<Record<string, unknown>>, resposta: { data: {}, error: null } as { data: unknown; error: unknown } }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    functions: {
      invoke: (_nome: string, { body }: { body: Record<string, unknown> }) => {
        h.chamadas.push(body);
        return Promise.resolve(h.resposta);
      },
    },
  },
}));
const toast = vi.fn();
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));

import BotaoNotaFiscal from '@/components/clinica/BotaoNotaFiscal';
import { mensagemDaNota, notaAtualPorVenda, SERVICOS_SUGERIDOS, type NotaFiscal } from '@/lib/notaFiscal';

const nota = (p: Partial<NotaFiscal>): NotaFiscal => ({
  id: 'n1', venda_id: 'v1', status: 'autorizada', numero: '42', url_pdf: 'https://x/nota.pdf', mensagem: null,
  ambiente: 'homologacao', created_at: '2026-12-13T10:00:00Z', ...p,
});
const renderizar = (ui: React.ReactElement) =>
  render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

describe('nota fiscal', () => {
  it('nota emitida vira link do PDF', () => {
    renderizar(<BotaoNotaFiscal vendaId="v1" nota={nota({})} />);
    expect(screen.getByRole('link', { name: /Nota nº 42/ })).toHaveAttribute('href', 'https://x/nota.pdf');
  });

  it('emitir manda a venda, o CPF e o e-mail ao servidor', async () => {
    h.chamadas = [];
    h.resposta = { data: { nota: { id: 'n9' } }, error: null };
    renderizar(<BotaoNotaFiscal vendaId="v7" clienteNome="Maria" />);
    fireEvent.click(screen.getByRole('button', { name: /Emitir nota/ }));
    fireEvent.change(screen.getByLabelText(/CPF ou CNPJ/), { target: { value: '123.456.789-09' } });
    fireEvent.change(screen.getByLabelText(/E-mail/), { target: { value: 'm@x.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Emitir' }));
    await waitFor(() => expect(h.chamadas).toHaveLength(1));
    expect(h.chamadas[0]).toEqual({ acao: 'emitir', venda_id: 'v7', documento: '123.456.789-09', email: 'm@x.com' });
  });

  it('nota recusada oferece emitir de novo', () => {
    renderizar(<BotaoNotaFiscal vendaId="v1" nota={nota({ status: 'erro', mensagem: 'CNPJ não habilitado' })} />);
    expect(screen.getByText('Nota recusada')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Emitir de novo/ })).toBeInTheDocument();
  });

  it('vale a nota mais recente de cada venda', () => {
    const mapa = notaAtualPorVenda([
      nota({ id: 'b', status: 'autorizada', created_at: '2026-12-13T11:00:00Z' }),
      nota({ id: 'a', status: 'erro', created_at: '2026-12-13T10:00:00Z' }),
    ]);
    expect(mapa.get('v1')?.id).toBe('b');
  });

  it('explica em português quando a integração ainda não terminou', () => {
    expect(mensagemDaNota('integracao_pendente')).toMatch(/ainda está sendo finalizada/);
    expect(SERVICOS_SUGERIDOS.find((s) => s.area === 'fisioterapeuta')?.sugestao.codigo).toBe('040801');
  });
});
