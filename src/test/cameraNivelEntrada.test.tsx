import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { mensagemDaCamera } from '@/lib/angular/erroDaCamera';
import { OPCOES_DO_AVISO, mensagemDaRecusa } from '@/lib/angular/arquivoDeImagem';

const h = vi.hoisted(() => ({ erro: vi.fn() }));
vi.mock('sonner', () => ({ toast: { error: h.erro, info: vi.fn(), success: vi.fn(), warning: vi.fn() } }));
vi.mock('@/hooks/useInclinometro', () => ({ useInclinometro: () => ({ graus: null, ativar: async () => {} }) }));
vi.mock('@/lib/angular/detector', () => ({ detectarPose: async () => null }));

import CameraNivel from '@/components/angular/CameraNivel';

const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0];
const jpeg = (nome = 'foto.jpg') => new File([new Uint8Array(JPEG)], nome, { type: 'image/jpeg' });
const erroDe = (name: string) => Object.assign(new Error('x'), { name });

function definirCamera(getUserMedia: (() => Promise<unknown>) | undefined) {
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: getUserMedia ? { getUserMedia } : undefined });
}

beforeEach(() => {
  h.erro.mockReset();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function abrir(extra: Partial<React.ComponentProps<typeof CameraNivel>> = {}) {
  const onCapturar = vi.fn();
  const onFechar = vi.fn();
  render(<CameraNivel onCapturar={onCapturar} onFechar={onFechar} posicao="Frente" {...extra} />);
  return { onCapturar, onFechar };
}

describe('câmera do app que não abre: a frase diz a causa e a galeria é a saída', () => {
  const casos: [string, () => Promise<unknown> | undefined, string][] = [
    ['permissão negada', () => Promise.reject(erroDe('NotAllowedError')), mensagemDaCamera(erroDe('NotAllowedError'))],
    ['sem câmera', () => Promise.reject(erroDe('NotFoundError')), mensagemDaCamera(erroDe('NotFoundError'))],
    ['câmera em uso', () => Promise.reject(erroDe('NotReadableError')), mensagemDaCamera(erroDe('NotReadableError'))],
    ['falha qualquer', () => Promise.reject(erroDe('AbortError')), mensagemDaCamera(erroDe('AbortError'))],
  ];

  it.each(casos)('%s: mostra a frase da causa e o botão "Escolher da galeria"', async (_nome, getUserMedia, esperada) => {
    definirCamera(getUserMedia as () => Promise<unknown>);
    abrir();
    await waitFor(() => expect(screen.queryByText(esperada)).not.toBeNull());
    expect(screen.getByLabelText('Escolher da galeria: Frente')).toBeInTheDocument();
    expect(screen.getByText('Escolher da galeria')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tirar foto/ })).toBeDisabled();
  });

  it('navegador sem getUserMedia: frase própria e galeria', async () => {
    definirCamera(undefined);
    abrir();
    await waitFor(() => expect(screen.queryByText(mensagemDaCamera(erroDe('SemSuporteDeCamera')))).not.toBeNull());
    expect(screen.getByLabelText('Escolher da galeria: Frente')).toBeInTheDocument();
  });

  it('escolher uma foto da galeria dentro da câmera entrega a foto como uma captura, sem inclinação do sensor', async () => {
    definirCamera(() => Promise.reject(erroDe('NotAllowedError')));
    const { onCapturar } = abrir();
    const campo = await screen.findByLabelText('Escolher da galeria: Frente');
    expect(campo.getAttribute('accept')).toBe('image/*');
    expect(campo.hasAttribute('capture')).toBe(false);
    fireEvent.change(campo, { target: { files: [jpeg('minha.jpg')] } });
    await waitFor(() => expect(onCapturar).toHaveBeenCalledTimes(1));
    const [arquivo, inclinacao] = onCapturar.mock.calls[0] as [File, number | null];
    expect(arquivo.name).toBe('minha.jpg');
    expect(arquivo.type).toBe('image/jpeg');
    expect(inclinacao).toBeNull();
  });

  it('a galeria da câmera usa a mesma validação: PDF é recusado com a causa e nada é entregue', async () => {
    definirCamera(() => Promise.reject(erroDe('NotFoundError')));
    const { onCapturar } = abrir();
    const campo = await screen.findByLabelText('Escolher da galeria: Frente');
    fireEvent.change(campo, { target: { files: [new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })] } });
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('nao_e_imagem'), OPCOES_DO_AVISO));
    expect(onCapturar).not.toHaveBeenCalled();
  });

  it('a recusa dentro da câmera não manda usar "Tirar a foto": o botão que falhou é o da própria câmera', async () => {
    definirCamera(() => Promise.reject(erroDe('NotAllowedError')));
    abrir();
    const campo = await screen.findByLabelText('Escolher da galeria: Frente');
    const grande = new File(['x'], 'grande.jpg', { type: 'image/jpeg' });
    Object.defineProperty(grande, 'size', { value: 60 * 1024 * 1024 });
    fireEvent.change(campo, { target: { files: [grande] } });
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('grande_demais', { tamanho: 60 * 1024 * 1024 }), OPCOES_DO_AVISO));
    expect(String(h.erro.mock.lastCall?.[0])).not.toContain('Tirar a foto');
  });

  it('com a foto sendo preparada (ocupado), captura, galeria e pular ficam desligados, o fechar continua ligado e aparece "Preparando a foto…"', async () => {
    definirCamera(() => Promise.reject(erroDe('NotAllowedError')));
    abrir({ onPular: vi.fn(), progresso: 'Posição 1 de 4', ocupado: true, ultima: 'Frente guardada.' });
    const campo = await screen.findByLabelText('Escolher da galeria: Frente');
    expect((campo as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByRole('button', { name: /Tirar foto/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Pular/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Terminar as fotos' })).toBeEnabled();
    expect(screen.queryByText('Preparando a foto…')).not.toBeNull();
    expect(screen.queryByText('Frente guardada.')).toBeNull();
  });

  it('sem estar ocupado, a galeria e o pular estão ligados, não há aviso de preparo e a confirmação da última foto aparece', async () => {
    definirCamera(() => Promise.reject(erroDe('NotAllowedError')));
    abrir({ onPular: vi.fn(), progresso: 'Posição 2 de 4', ultima: 'Frente guardada.' });
    const campo = await screen.findByLabelText('Escolher da galeria: Frente');
    expect((campo as HTMLInputElement).disabled).toBe(false);
    expect(screen.getByRole('button', { name: /Pular/ })).toBeEnabled();
    expect(screen.queryByText('Preparando a foto…')).toBeNull();
    expect(screen.queryByText('Frente guardada.')).not.toBeNull();
  });

  it('com a câmera pronta e ocupado, "Tirar foto" fica desligado', async () => {
    definirCamera(() => Promise.resolve({ getTracks: () => [{ stop: vi.fn() }] }));
    const { rerender } = render(<CameraNivel onCapturar={vi.fn()} onFechar={vi.fn()} posicao="Frente" />);
    await waitFor(() => expect(screen.getByRole('button', { name: /Tirar foto/ })).toBeEnabled());
    rerender(<CameraNivel onCapturar={vi.fn()} onFechar={vi.fn()} posicao="Frente" ocupado />);
    expect(screen.getByRole('button', { name: /Tirar foto/ })).toBeDisabled();
  });

  it('sem nome de posição, o botão da galeria tem o nome simples', async () => {
    definirCamera(() => Promise.reject(erroDe('NotFoundError')));
    abrir({ posicao: undefined });
    expect(await screen.findByLabelText('Escolher da galeria')).toBeInTheDocument();
  });

  it('com a câmera quebrada, "Pular" continua disponível: pular a posição é uma escolha do profissional', async () => {
    definirCamera(() => Promise.reject(erroDe('NotAllowedError')));
    const onPular = vi.fn();
    abrir({ onPular, progresso: 'Posição 1 de 4' });
    await screen.findByLabelText('Escolher da galeria: Frente');
    const pular = screen.getByRole('button', { name: /Pular/ });
    expect(pular).toBeEnabled();
    fireEvent.click(pular);
    expect(onPular).toHaveBeenCalledTimes(1);
  });
});

describe('câmera que abre', () => {
  it('com a câmera pronta não há botão de galeria no diálogo e "Tirar foto" fica ligado', async () => {
    const parar = vi.fn();
    definirCamera(() => Promise.resolve({ getTracks: () => [{ stop: parar }] }));
    abrir();
    await waitFor(() => expect(screen.getByRole('button', { name: /Tirar foto/ })).toBeEnabled());
    expect(screen.queryByLabelText(/Escolher da galeria/)).toBeNull();
    expect(screen.queryByText(/bloqueada|Não achei|em uso|Não consegui abrir/)).toBeNull();
  });

  it('enquanto a câmera ainda abre (sem erro), o botão da galeria não aparece e não pisca na tela', () => {
    definirCamera(() => new Promise(() => {}));
    abrir();
    expect(screen.queryByLabelText(/Escolher da galeria/)).toBeNull();
  });
});
