import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ rpc: vi.fn(), entregar: vi.fn(), baixar: vi.fn(), toast: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: h.rpc } }));
vi.mock('@/lib/pdf/entrega', () => ({ entregarPdf: h.entregar, baixarBlob: h.baixar, nomeDocumento: (n: string) => n.toUpperCase() }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));

import BaixarMeuHistorico from '@/components/paciente/BaixarMeuHistorico';

const historico = {
  gerado_em: '2026-12-16T15:30:00Z', cliente: { nome: 'CLARA' },
  notas: [], diagnosticos: [], atestados: [], prescricoes: [], documentos: [], historia_de_vida: [], testes_funcionais: [],
  sinais_vitais: [], antropometria: [], exames: [], evolucao_myid: [], termos_aceitos: [],
};

afterEach(() => { cleanup(); Object.values(h).forEach((f) => f.mockReset()); });

describe('Levar meu histórico (portal do cliente)', () => {
  it('explica que é uma cópia que vale em qualquer lugar', () => {
    render(<BaixarMeuHistorico />);
    expect(screen.getByText(/mesmo que não usem o My Health ID/)).toBeInTheDocument();
    expect(screen.getByText(/O original continua guardado/)).toBeInTheDocument();
    expect(screen.getByText(/Fotos e arquivos de exames/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/para a cl[ií]nica/i);
  });

  it('PDF: busca o histórico no servidor e entrega o arquivo', async () => {
    h.rpc.mockResolvedValue({ data: historico, error: null });
    render(<BaixarMeuHistorico />);
    fireEvent.click(screen.getByRole('button', { name: /Baixar em PDF/ }));
    await waitFor(() => expect(h.entregar).toHaveBeenCalled());
    expect(h.rpc).toHaveBeenCalledWith('meu_historico_clinico');
    const entrega = h.entregar.mock.calls[0][0] as { nome: string; blob: Blob };
    expect(entrega.nome).toBe('meu-historico-clinico-2026-12-16.pdf');
    expect(entrega.blob.type).toBe('application/pdf');
  });

  it('arquivo para computador: baixa o mesmo conteúdo em JSON', async () => {
    h.rpc.mockResolvedValue({ data: historico, error: null });
    render(<BaixarMeuHistorico />);
    fireEvent.click(screen.getByRole('button', { name: /Arquivo para computador/ }));
    await waitFor(() => expect(h.baixar).toHaveBeenCalled());
    const [blob, nome] = h.baixar.mock.calls[0] as [Blob, string];
    expect(nome).toBe('meu-historico-clinico-2026-12-16.json');
    expect(blob.type).toBe('application/json');
    const conteudo = await new Promise<string>((ok) => {
      const leitor = new FileReader();
      leitor.onload = () => ok(String(leitor.result));
      leitor.readAsText(blob);
    });
    expect(JSON.parse(conteudo)).toMatchObject({ cliente: { nome: 'CLARA' } });
  });

  it('se o servidor falha, avisa sem baixar nada e libera os botões', async () => {
    h.rpc.mockResolvedValue({ data: null, error: { message: 'sem_cadastro' } });
    render(<BaixarMeuHistorico />);
    fireEvent.click(screen.getByRole('button', { name: /Baixar em PDF/ }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' })));
    expect(h.entregar).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Baixar em PDF/ })).not.toBeDisabled();
  });
});
