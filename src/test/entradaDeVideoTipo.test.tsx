import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import type { VideoCarregado } from '../lib/angular/analiseVideo/carregarVideo';

const mocks = vi.hoisted(() => ({ ler: vi.fn() }));

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, profile: null }) }));
vi.mock('@/lib/dosagem/db', () => ({ tabela: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/utils/pdfBranding', () => ({ carregarBrandingClinica: async () => ({}) }));
vi.mock('@/lib/pdf/entrega', () => ({ entregarPdf: vi.fn(), baixarBlob: vi.fn() }));
vi.mock('@/lib/angular/analiseVideo/rascunho', () => ({ apagarRascunho: async () => true, lerRascunho: async () => null, salvarRascunho: async () => true }));
vi.mock('@/lib/angular/analiseVideo/carregarVideo', async (original) => ({
  ...(await original<typeof import('@/lib/angular/analiseVideo/carregarVideo')>()),
  lerMetadadosDoVideo: mocks.ler,
  estimarFps: async () => null,
}));

const { default: AnaliseVideo } = await import('../components/angular/video/AnaliseVideo');

const video = (): VideoCarregado => ({ url: 'blob:v', arquivo: new File(['v'], 'v.mp4', { type: 'video/mp4' }), nome: 'v.mp4', tamanho: 5000, duracao: 6, largura: 640, altura: 480 });

beforeEach(() => {
  mocks.ler.mockReset().mockImplementation(async () => video());
  vi.mocked(toast.error).mockReset();
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: vi.fn() });
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: vi.fn(() => 'blob:x') });
});
afterEach(cleanup);

const escolher = (f: File) => fireEvent.change(screen.getByTestId('entrada-video'), { target: { files: [f] } });

describe('vídeo: o tipo vazio ou genérico decide pela extensão (mesma regra da foto)', () => {
  it('mp4 que chega com tipo vazio é aberto', async () => {
    render(<AnaliseVideo paciente={null} entrada="gesto" />);
    escolher(new File(['v'], 'agachamento.mp4', { type: '' }));
    await waitFor(() => expect(mocks.ler).toHaveBeenCalledTimes(1));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('mov com application/octet-stream é aberto', async () => {
    render(<AnaliseVideo paciente={null} entrada="gesto" />);
    escolher(new File(['v'], 'IMG_0100.MOV', { type: 'application/octet-stream' }));
    await waitFor(() => expect(mocks.ler).toHaveBeenCalledTimes(1));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('foto escolhida no campo de vídeo continua recusada, com a mesma mensagem de antes', async () => {
    render(<AnaliseVideo paciente={null} entrada="gesto" />);
    escolher(new File(['x'], 'foto.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Escolha um arquivo de vídeo.'));
    expect(mocks.ler).not.toHaveBeenCalled();
  });

  it('tipo vazio com nome de foto também é recusado', async () => {
    render(<AnaliseVideo paciente={null} entrada="gesto" />);
    escolher(new File(['x'], 'foto.jpg', { type: '' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Escolha um arquivo de vídeo.'));
    expect(mocks.ler).not.toHaveBeenCalled();
  });
});
