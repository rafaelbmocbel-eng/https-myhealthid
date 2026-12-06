import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ExportarSocialDialog from '@/components/angular/ExportarSocialDialog';
import type { AnaliseParaExportar } from '@/lib/angular/analise';
import { OPCOES_DO_AVISO, mensagemDaRecusa } from '@/lib/angular/arquivoDeImagem';
import { lerAvatar } from '@/lib/social/perfis';

const mocks = vi.hoisted(() => ({ erro: vi.fn(), renderizar: vi.fn() }));

vi.mock('sonner', () => ({ toast: { error: mocks.erro, success: vi.fn(), info: vi.fn() } }));
vi.mock('@/utils/pdfBranding', () => ({ carregarBrandingClinica: async () => ({}) }));
vi.mock('@/lib/social/exportar', async (original) => ({
  ...(await original<typeof import('@/lib/social/exportar')>()),
  canvasParaPng: async () => new Blob(['png'], { type: 'image/png' }),
  canvasParaPngSincrono: () => new Blob(['png'], { type: 'image/png' }),
}));
vi.mock('@/lib/social/desenhar', async (original) => ({
  ...(await original<typeof import('@/lib/social/desenhar')>()),
  carregarMarcaDoApp: async () => null,
  carregarSeloDaClinica: async () => null,
  renderizarArteSocial: mocks.renderizar,
}));

const arte = (): AnaliseParaExportar => ({
  titulo: 'Pós operatório', legenda: '3ª semana',
  paineis: [{ rotulo: 'Pré', data: '11/10/2026', imagem: document.createElement('canvas'), largura: 1200, altura: 1600 }],
  medidas: [{ nome: 'Elevação do ombro', valor: '118°' }],
});

const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0];
const jpeg = (nome = 'avatar.jpg', tipo = 'image/jpeg') => new File([new Uint8Array(JPEG)], nome, { type: tipo });
const abrir = async () => {
  render(<ExportarSocialDialog aberto aoFechar={() => undefined} arte={arte()} />);
  await screen.findByTestId('previa-arte-social');
};
const campo = () => screen.getByLabelText(/escolher a foto do avatar/i) as HTMLInputElement;

let imagemAbre: boolean;
beforeEach(() => {
  localStorage.clear();
  mocks.erro.mockReset();
  mocks.renderizar.mockReturnValue({ canvas: document.createElement('canvas'), layout: {} });
  imagemAbre = true;
  vi.stubGlobal('Image', class {
    onload: (() => void) | null = null; onerror: (() => void) | null = null; naturalWidth = 400; naturalHeight = 300;
    set src(_v: string) { queueMicrotask(() => (imagemAbre ? this.onload?.() : this.onerror?.())); }
  });
  Object.assign(URL, { createObjectURL: () => 'blob:avatar', revokeObjectURL: () => {} });
  // O jsdom não desenha: qualquer método do contexto vira uma função vazia, `measureText` devolve uma largura e os degradês aceitam paradas de cor.
  const contexto = new Proxy({ measureText: () => ({ width: 10 }) } as Record<string, unknown>, { get: (t, p: string) => (p in t ? t[p] : () => ({ addColorStop: () => undefined })), set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(contexto as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,QVZBVEFS');
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('avatar da arte para o Instagram: mesma escolha de arquivo das fotos', () => {
  it('o campo é de imagem, sem capture, dentro de um botão de 44 px com nome que diz a ação', async () => {
    await abrir();
    expect(campo().getAttribute('accept')).toBe('image/*');
    expect(campo().hasAttribute('capture')).toBe(false);
    expect(campo().closest('label')!.className).toContain('min-h-11');
    expect(campo().closest('label')!.className).toContain('focus-within:ring-2');
    expect(campo().getAttribute('aria-label')).toBe('Escolher avatar: escolher a foto do avatar');
    expect(screen.getByText('Escolher avatar')).toBeInTheDocument();
  });

  it('JPEG com tipo vazio entra como avatar e o botão passa a dizer "Trocar avatar"', async () => {
    await abrir();
    fireEvent.change(campo(), { target: { files: [jpeg('IMG_0001', '')] } });
    await waitFor(() => expect(lerAvatar()).toBe('data:image/jpeg;base64,QVZBVEFS'));
    expect(screen.getByText('Trocar avatar')).toBeInTheDocument();
    expect(campo().getAttribute('aria-label')).toBe('Trocar avatar: escolher a foto do avatar');
    expect(mocks.erro).not.toHaveBeenCalled();
  });

  it('PDF é recusado com a causa e nenhum avatar é guardado', async () => {
    await abrir();
    fireEvent.change(campo(), { target: { files: [new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })] } });
    await waitFor(() => expect(mocks.erro).toHaveBeenCalledWith(mensagemDaRecusa('nao_e_imagem'), OPCOES_DO_AVISO));
    expect(lerAvatar()).toBeNull();
  });

  it('imagem que não abre avisa a causa (não só "não consegui abrir") e não guarda avatar', async () => {
    imagemAbre = false;
    await abrir();
    fireEvent.change(campo(), { target: { files: [jpeg()] } });
    await waitFor(() => expect(mocks.erro).toHaveBeenCalledWith(mensagemDaRecusa('ilegivel'), OPCOES_DO_AVISO));
    expect(String(mocks.erro.mock.lastCall?.[0])).not.toContain('Tirar a foto');
    expect(lerAvatar()).toBeNull();
  });

  it('HEIC que o aparelho não abre: a frase diz o formato', async () => {
    imagemAbre = false;
    await abrir();
    fireEvent.change(campo(), { target: { files: [new File([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 104, 101, 105, 99, 0, 0, 0, 0])], 'IMG_9.HEIC', { type: '' })] } });
    await waitFor(() => expect(mocks.erro).toHaveBeenCalledWith(mensagemDaRecusa('heic'), OPCOES_DO_AVISO));
    expect(String(mocks.erro.mock.lastCall?.[0])).not.toContain('Tirar a foto');
  });

  it('arquivo vazio é recusado como vazio', async () => {
    await abrir();
    fireEvent.change(campo(), { target: { files: [new File([], 'a.jpg', { type: 'image/jpeg' })] } });
    await waitFor(() => expect(mocks.erro).toHaveBeenCalledWith(mensagemDaRecusa('vazio'), OPCOES_DO_AVISO));
  });
});
