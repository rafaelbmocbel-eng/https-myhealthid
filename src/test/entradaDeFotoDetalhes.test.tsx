import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';
import { MENSAGEM_FOTO_INCOMPLETA, lerArquivoEscolhido } from '@/lib/angular/arquivoDeImagem';
import { mensagemDaCamera } from '@/lib/angular/erroDaCamera';

// Detalhes da entrada de foto que os outros testes não afirmavam: a cópia leva os bytes lidos, nome e estilo dos botões, o contador do
// preparo, o StrictMode, a frase da câmera com erro nulo e o texto literal do aviso de foto incompleta.

const h = vi.hoisted(() => ({ preparar: vi.fn(), avaliar: vi.fn() }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), info: vi.fn(), success: vi.fn(), warning: vi.fn() } }));
vi.mock('@/hooks/useInclinometro', () => ({ useInclinometro: () => ({ graus: null, ativar: async () => {} }) }));
vi.mock('@/lib/angular/detector', () => ({ detectarPose: async () => null }));
vi.mock('@/lib/angular/fotoSessao', async (original) => ({ ...(await original<typeof import('@/lib/angular/fotoSessao')>()), prepararFoto: (...a: unknown[]) => h.preparar(...a), avaliarFotoAberta: (...a: unknown[]) => h.avaliar(...a) }));

import { BotoesDeFoto } from '@/components/angular/EntradaDeFoto';
import CameraNivel from '@/components/angular/CameraNivel';
import { usePreparoDeFotos } from '@/hooks/usePreparoDeFotos';

beforeEach(() => {
  h.preparar.mockReset().mockResolvedValue({ url: 'blob:a', w: 10, h: 10, img: document.createElement('img') });
  h.avaliar.mockReset().mockReturnValue('normal');
  Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const lerComFileReader = (b: Blob) => new Promise<Uint8Array>((ok, falha) => {
  const l = new FileReader();
  l.onload = () => ok(new Uint8Array(l.result as ArrayBuffer));
  l.onerror = () => falha(l.error);
  l.readAsArrayBuffer(b);
});

describe('a cópia do arquivo escolhido', () => {
  it('leva os bytes que foram lidos e copiados para a memória, não uma referência ao arquivo original', async () => {
    const lidos = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 7, 7, 7, 7, 7, 7, 7, 7]);
    const original = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 1, 1, 1, 1, 1, 1, 1])], 'a.jpg', { type: 'image/jpeg' });
    Object.defineProperty(original, 'arrayBuffer', { value: async () => lidos.buffer });
    const r = await lerArquivoEscolhido([original]);
    expect(r.tipo).toBe('ok');
    if (r.tipo !== 'ok') return;
    expect(r.arquivo).not.toBe(original);
    expect(Array.from(await lerComFileReader(r.arquivo))).toEqual(Array.from(lidos));
  });

  it('campo sem lista de arquivos (nulo ou indefinido) conta como nenhuma escolha, sem rejeitar', async () => {
    await expect(lerArquivoEscolhido(null)).resolves.toEqual({ tipo: 'nenhum' });
    await expect(lerArquivoEscolhido(undefined)).resolves.toEqual({ tipo: 'nenhum' });
  });
});

describe('os botões de foto', () => {
  it('o botão da câmera tem o nome acessível "Tirar a foto no app" e o texto visível "Tirar a foto"', () => {
    render(<BotoesDeFoto nome="Frente" aoEscolherArquivo={vi.fn()} aoTirarFoto={vi.fn()} />);
    const botao = screen.queryByRole('button', { name: 'Tirar a foto no app' });
    expect(botao).not.toBeNull();
    expect(botao!.getAttribute('aria-label')).toBe('Tirar a foto no app');
    expect(botao!.textContent?.trim()).toBe('Tirar a foto');
  });

  it('fora do fundo escuro a galeria é o botão principal (cor cheia) e a câmera é de contorno; no escuro os dois ficam com contorno branco', () => {
    const { unmount } = render(<BotoesDeFoto nome="Frente" aoEscolherArquivo={vi.fn()} aoTirarFoto={vi.fn()} />);
    const galeria = screen.getByLabelText('Escolher da galeria: Frente').closest('label')!;
    expect(galeria.className).toContain('bg-primary');
    expect(screen.getByRole('button', { name: 'Tirar a foto no app' }).className).not.toContain('bg-primary');
    unmount();
    render(<BotoesDeFoto escuro nome="Frente" aoEscolherArquivo={vi.fn()} aoTirarFoto={vi.fn()} />);
    const galeriaEscura = screen.getByLabelText('Escolher da galeria: Frente').closest('label')!;
    expect(galeriaEscura.className).not.toContain('bg-primary');
    expect(galeriaEscura.className).toContain('border-white/50');
  });
});

describe('o hook de preparo das fotos', () => {
  it('o contador nunca fica negativo: um "terminou" solto não come o próximo "começou"', () => {
    const { result } = renderHook(() => usePreparoDeFotos());
    act(() => { result.current.lendo('frente', false); });
    expect(result.current.preparando('frente')).toBe(false);
    act(() => { result.current.lendo('frente', true); });
    expect(result.current.preparando('frente')).toBe(true);
  });

  it('dentro do StrictMode (efeitos montam, desmontam e montam de novo) a foto ainda é preparada e entregue', async () => {
    const { result } = renderHook(() => usePreparoDeFotos(), { wrapper: StrictMode });
    let resposta: Awaited<ReturnType<typeof result.current.preparar>> = null;
    await act(async () => { resposta = await result.current.preparar('frente', new File(['x'], 'a.jpg', { type: 'image/jpeg' })); });
    expect(resposta).not.toBeNull();
    expect(h.preparar).toHaveBeenCalledTimes(1);
  });
});

describe('a câmera que não abre', () => {
  it('erro nulo ou sem nome não quebra a frase da câmera (não lança e devolve a frase genérica)', () => {
    expect(() => mensagemDaCamera(null)).not.toThrow();
    expect(mensagemDaCamera(null)).toBe('Não consegui abrir a câmera. Tente de novo ou escolha a foto da galeria.');
    expect(mensagemDaCamera(undefined)).toBe('Não consegui abrir a câmera. Tente de novo ou escolha a foto da galeria.');
  });

  it('com a câmera negada, o plano B da galeria tem o nome da posição no nome acessível', async () => {
    const erro = Object.assign(new Error('x'), { name: 'NotAllowedError' });
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: () => Promise.reject(erro) } });
    render(<CameraNivel onCapturar={vi.fn()} onFechar={vi.fn()} posicao="Frente" />);
    await waitFor(() => expect(screen.queryByText(mensagemDaCamera(erro))).not.toBeNull());
    expect(screen.queryByLabelText('Escolher da galeria: Frente')).not.toBeNull();
  });
});

describe('o aviso de foto incompleta', () => {
  it('diz o que houve e o que fazer (texto literal, não só a constante)', () => {
    expect(MENSAGEM_FOTO_INCOMPLETA).toContain('faixa lisa');
    expect(MENSAGEM_FOTO_INCOMPLETA).toContain('ocupando grande parte dela');
    expect(MENSAGEM_FOTO_INCOMPLETA).not.toMatch(/\b(boa|bom|certo|errado|normal|perfeito|falha|ruim)\b/i);
    expect(MENSAGEM_FOTO_INCOMPLETA).toContain('Pode estar cortada ou incompleta');
    expect(MENSAGEM_FOTO_INCOMPLETA).toContain('confira antes de marcar os pontos');
  });
});
