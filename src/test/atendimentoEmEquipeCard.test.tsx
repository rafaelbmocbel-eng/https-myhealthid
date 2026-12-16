import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const h = vi.hoisted(() => ({ insert: vi.fn(), whats: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getUser: () => Promise.resolve({ data: { user: { id: 'u1' } } }) },
    from: () => ({ insert: h.insert }),
  },
}));
vi.mock('@/utils/whatsapp', () => ({ shareViaWhatsApp: h.whats }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import AtendimentoEmEquipeCard, { mensagemPedidoDeAceite } from '@/components/clinica/AtendimentoEmEquipeCard';

function montar(cliente: Parameters<typeof AtendimentoEmEquipeCard>[0]['cliente'], aoAtualizar = vi.fn()) {
  render(<QueryClientProvider client={new QueryClient()}><AtendimentoEmEquipeCard cliente={cliente} aoAtualizar={aoAtualizar} /></QueryClientProvider>);
  return aoAtualizar;
}

afterEach(() => { cleanup(); h.insert.mockReset(); h.whats.mockReset(); });

describe('Atendimento em equipe no perfil do cliente', () => {
  it('cliente já na equipe mostra só a confirmação', () => {
    montar({ id: 'p1', nome: 'Ana', clinica_id: 'c1', lgpd_versao: '1.1' });
    expect(screen.getByText(/Atendimento em equipe\./)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('cliente que já está na clínica mas não aceitou o termo atual ainda pede o aceite', () => {
    montar({ id: 'p1', nome: 'Ana', clinica_id: 'c1', lgpd_versao: '1.0' });
    expect(screen.getByText(/Só você vê o prontuário/)).toBeInTheDocument();
    expect(screen.queryByText(/Atendimento em equipe\./)).toBeNull();
    expect(screen.getByRole('button', { name: /Aceitou comigo agora/ })).toBeInTheDocument();
  });

  it('cliente antigo: registrar o aceite exige a confirmação e grava o termo atual', async () => {
    h.insert.mockResolvedValue({ error: null });
    const aoAtualizar = montar({ id: 'p1', nome: 'Ana Souza', clinica_id: null, lgpd_versao: '1.0', user_id: null });
    expect(screen.getByText(/Só você vê o prontuário/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /WhatsApp/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Aceitou comigo agora/ }));
    const registrar = screen.getByRole('button', { name: /Registrar aceite/ });
    expect(registrar).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(registrar);
    await waitFor(() => expect(aoAtualizar).toHaveBeenCalled());
    expect(h.insert).toHaveBeenCalledWith(expect.objectContaining({ paciente_id: 'p1', terapeuta_id: 'u1', versao: '1.1', aceito: true, tipo: 'lgpd' }));
  });

  it('com portal, pede o aceite pelo WhatsApp', async () => {
    h.whats.mockResolvedValue({ success: true });
    montar({ id: 'p1', nome: 'Ana Souza', telefone: '11999999999', clinica_id: null, user_id: 'x' });
    fireEvent.click(screen.getByRole('button', { name: /Pedir aceite pelo WhatsApp/ }));
    await waitFor(() => expect(h.whats).toHaveBeenCalled());
    expect(h.whats.mock.calls[0][1]).toMatch(/^Olá, Ana! .*\/paciente\/perfil$/);
  });

  it('a mensagem não diz que os dados são da clínica', () => {
    expect(mensagemPedidoDeAceite('Ana', 'L')).not.toMatch(/cl[ií]nica/i);
  });
});
