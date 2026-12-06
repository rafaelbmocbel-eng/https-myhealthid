import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { OPCOES_DO_AVISO, TEMPO_MAX_ABRIR_FOTO_MS, mensagemDaRecusa, mensagemDeVariosArquivos } from '@/lib/angular/arquivoDeImagem';

const h = vi.hoisted(() => ({ erro: vi.fn(), info: vi.fn(), lancar: false }));
vi.mock('sonner', () => ({ toast: { error: h.erro, info: h.info, success: vi.fn(), warning: vi.fn() } }));
vi.mock('@/lib/angular/arquivoDeImagem', async (original) => {
  const real = await original<typeof import('@/lib/angular/arquivoDeImagem')>();
  return { ...real, lerArquivoEscolhido: (...a: Parameters<typeof real.lerArquivoEscolhido>) => (h.lancar ? Promise.reject(new Error('quebrou')) : real.lerArquivoEscolhido(...a)) };
});

import { BotoesDeFoto, EscolherDaGaleria } from '@/components/angular/EntradaDeFoto';

const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0];
const jpeg = (nome = 'foto.jpg', tipo = 'image/jpeg') => new File([new Uint8Array(JPEG)], nome, { type: tipo });

/** O campo de arquivo com o `value` observado: diz se e quando foi zerado. */
function observarValor(campo: HTMLInputElement) {
  const zerou = vi.fn();
  Object.defineProperty(campo, 'value', { configurable: true, get: () => '', set: (v: string) => zerou(v) });
  return zerou;
}

beforeEach(() => { h.erro.mockReset(); h.info.mockReset(); h.lancar = false; });
afterEach(cleanup);

function galeria(aoEscolher = vi.fn(), extra: { desabilitado?: boolean } = {}) {
  render(<EscolherDaGaleria rotuloAria="Escolher da galeria: Frente" aoEscolher={aoEscolher} {...extra}>Escolher da galeria</EscolherDaGaleria>);
  return { aoEscolher, campo: screen.getByLabelText('Escolher da galeria: Frente') as HTMLInputElement };
}

describe('EscolherDaGaleria: o campo', () => {
  it('é um campo de arquivo de imagem, sem capture (a galeria precisa aparecer), sem multiple e fora da tela só visualmente', () => {
    const { campo } = galeria();
    expect(campo.type).toBe('file');
    expect(campo.getAttribute('accept')).toBe('image/*');
    expect(campo.hasAttribute('capture')).toBe(false);
    expect(campo.multiple).toBe(false);
    expect(campo.className).toContain('sr-only');
    expect(campo.className).not.toMatch(/\bhidden\b/);
  });

  it('o campo fica DENTRO do rótulo com cara de botão: tocar no rótulo aciona o campo, sem código no meio', () => {
    const { campo } = galeria();
    const rotulo = campo.closest('label')!;
    expect(rotulo).toBeTruthy();
    expect(rotulo).toHaveTextContent('Escolher da galeria');
    const cliques = vi.fn();
    campo.addEventListener('click', cliques);
    fireEvent.click(rotulo);
    expect(cliques).toHaveBeenCalledTimes(1);
  });

  it('alvo de toque de 44 px e anel de foco visível quando o campo recebe o foco', () => {
    const { campo } = galeria();
    const classes = campo.closest('label')!.className;
    expect(classes).toContain('min-h-11');
    expect(classes).toContain('min-w-11');
    expect(classes).toContain('focus-within:ring-2');
    expect(campo.closest('label')).not.toHaveAttribute('aria-disabled');
  });

  it('desabilitado: o campo fica desligado e o rótulo diz que está desabilitado e não recebe toque', () => {
    const { campo } = galeria(vi.fn(), { desabilitado: true });
    expect(campo).toBeDisabled();
    const rotulo = campo.closest('label')!;
    expect(rotulo).toHaveAttribute('aria-disabled', 'true');
    // A classe inteira (o botão padrão já traz `disabled:pointer-events-none`, que só vale para botão de verdade).
    expect(rotulo.classList.contains('pointer-events-none')).toBe(true);
    expect(rotulo.classList.contains('opacity-50')).toBe(true);
  });
});

describe('EscolherDaGaleria: a escolha', () => {
  it('foto boa: entrega uma cópia do arquivo e só depois de copiar zera o campo', async () => {
    const f = jpeg('IMG_0001', '');
    let liberar: (b: ArrayBuffer) => void = () => {};
    Object.defineProperty(f, 'arrayBuffer', { value: () => new Promise<ArrayBuffer>((ok) => { liberar = ok; }) });
    const { campo, aoEscolher } = galeria();
    const zerou = observarValor(campo);
    fireEvent.change(campo, { target: { files: [f] } });

    // Enquanto os bytes não foram copiados, o campo continua como está (zerar antes arriscaria perder o arquivo).
    await Promise.resolve();
    expect(zerou).not.toHaveBeenCalled();
    expect(aoEscolher).not.toHaveBeenCalled();

    liberar(new Uint8Array(JPEG).buffer);
    await waitFor(() => expect(aoEscolher).toHaveBeenCalledTimes(1));
    expect(zerou).toHaveBeenCalledTimes(1);
    expect(zerou).toHaveBeenCalledWith('');
    const recebido = aoEscolher.mock.calls[0][0] as File;
    expect(recebido).not.toBe(f);
    expect(recebido.name).toBe('IMG_0001');
    expect(recebido.type).toBe('image/jpeg');
    expect(h.erro).not.toHaveBeenCalled();
    expect(h.info).not.toHaveBeenCalled();
  });

  it('escolher a mesma foto duas vezes entrega as duas (o campo é zerado a cada escolha)', async () => {
    const { campo, aoEscolher } = galeria();
    const zerou = observarValor(campo);
    fireEvent.change(campo, { target: { files: [jpeg()] } });
    await waitFor(() => expect(aoEscolher).toHaveBeenCalledTimes(1));
    fireEvent.change(campo, { target: { files: [jpeg()] } });
    await waitFor(() => expect(aoEscolher).toHaveBeenCalledTimes(2));
    expect(zerou).toHaveBeenCalledTimes(2);
  });

  it('arquivo recusado: avisa a causa (com duração longa), não entrega nada e zera o campo', async () => {
    const { campo, aoEscolher } = galeria();
    const zerou = observarValor(campo);
    fireEvent.change(campo, { target: { files: [new File(['%PDF'], 'laudo.pdf', { type: 'application/pdf' })] } });
    await waitFor(() => expect(h.erro).toHaveBeenCalledTimes(1));
    expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('nao_e_imagem', { video: false }), OPCOES_DO_AVISO);
    expect(aoEscolher).not.toHaveBeenCalled();
    expect(zerou).toHaveBeenCalledWith('');
  });

  it('a frase de recusa só sugere "Tirar a foto" quando o botão avisa que existe (comCamera); o padrão, sem o botão, não sugere', async () => {
    const grande = () => { const f = new File(['x'], 'grande.jpg', { type: 'image/jpeg' }); Object.defineProperty(f, 'size', { value: 60 * 1024 * 1024 }); return f; };
    const { campo } = galeria();
    fireEvent.change(campo, { target: { files: [grande()] } });
    await waitFor(() => expect(h.erro).toHaveBeenCalledTimes(1));
    expect(h.erro).toHaveBeenLastCalledWith(mensagemDaRecusa('grande_demais', { tamanho: 60 * 1024 * 1024 }), OPCOES_DO_AVISO);
    expect(String(h.erro.mock.lastCall?.[0])).not.toContain('Tirar a foto');
    cleanup();
    render(<EscolherDaGaleria rotuloAria="Escolher da galeria: Frente" comCamera aoEscolher={vi.fn()}>Escolher da galeria</EscolherDaGaleria>);
    fireEvent.change(screen.getByLabelText('Escolher da galeria: Frente'), { target: { files: [grande()] } });
    await waitFor(() => expect(h.erro).toHaveBeenCalledTimes(2));
    expect(h.erro).toHaveBeenLastCalledWith(mensagemDaRecusa('grande_demais', { tamanho: 60 * 1024 * 1024, comCamera: true }), OPCOES_DO_AVISO);
    expect(String(h.erro.mock.lastCall?.[0])).toContain('Tirar a foto');
  });

  it('vídeo escolhido no campo de foto: o aviso diz que é vídeo', async () => {
    const { campo } = galeria();
    fireEvent.change(campo, { target: { files: [new File(['x'], 'v.mp4', { type: 'video/mp4' })] } });
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('nao_e_imagem', { video: true }), OPCOES_DO_AVISO));
  });

  it('arquivo vazio: avisa que está vazio', async () => {
    const { campo, aoEscolher } = galeria();
    fireEvent.change(campo, { target: { files: [new File([], 'a.jpg', { type: 'image/jpeg' })] } });
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('vazio'), OPCOES_DO_AVISO));
    expect(aoEscolher).not.toHaveBeenCalled();
  });

  it('arquivo que não pôde ser lido: avisa "não consegui ler"', async () => {
    const f = jpeg();
    Object.defineProperty(f, 'arrayBuffer', { value: () => Promise.reject(new DOMException('x', 'NotReadableError')) });
    const { campo, aoEscolher } = galeria();
    fireEvent.change(campo, { target: { files: [f] } });
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('nao_consegui_ler'), OPCOES_DO_AVISO));
    expect(aoEscolher).not.toHaveBeenCalled();
  });

  it('falha inesperada ao ler: avisa "não consegui ler" e zera o campo (nada falha em silêncio)', async () => {
    h.lancar = true;
    const { campo, aoEscolher } = galeria();
    const zerou = observarValor(campo);
    fireEvent.change(campo, { target: { files: [jpeg()] } });
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('nao_consegui_ler'), OPCOES_DO_AVISO));
    expect(zerou).toHaveBeenCalledWith('');
    expect(aoEscolher).not.toHaveBeenCalled();
  });

  it('cancelar o seletor (nenhum arquivo) não avisa nem entrega nada', async () => {
    const { campo, aoEscolher } = galeria();
    fireEvent.change(campo, { target: { files: [] } });
    await new Promise((ok) => setTimeout(ok, 20));
    expect(aoEscolher).not.toHaveBeenCalled();
    expect(h.erro).not.toHaveBeenCalled();
    expect(h.info).not.toHaveBeenCalled();
  });

  it('várias fotos de uma vez: usa só a primeira e avisa quantas foram escolhidas', async () => {
    const { campo, aoEscolher } = galeria();
    fireEvent.change(campo, { target: { files: [jpeg('a.jpg'), jpeg('b.jpg'), jpeg('c.jpg')] } });
    await waitFor(() => expect(aoEscolher).toHaveBeenCalledTimes(1));
    expect((aoEscolher.mock.calls[0][0] as File).name).toBe('a.jpg');
    expect(h.info).toHaveBeenCalledTimes(1);
    expect(h.info).toHaveBeenCalledWith(mensagemDeVariosArquivos(3), OPCOES_DO_AVISO);
  });

  it('JPEG com tipo vazio e extensão .jpg entra (foi o que o guarda antigo recusava)', async () => {
    const { campo, aoEscolher } = galeria();
    fireEvent.change(campo, { target: { files: [jpeg('foto.jpg', '')] } });
    await waitFor(() => expect(aoEscolher).toHaveBeenCalledTimes(1));
    expect((aoEscolher.mock.calls[0][0] as File).type).toBe('image/jpeg');
    expect(h.erro).not.toHaveBeenCalled();
  });
});

describe('EscolherDaGaleria: aviso de leitura (foto de nuvem pode demorar para ser lida)', () => {
  function comLeitura() {
    const aoLer = vi.fn();
    const aoEscolher = vi.fn();
    render(<EscolherDaGaleria rotuloAria="Escolher da galeria: Frente" aoEscolher={aoEscolher} aoLer={aoLer}>Escolher da galeria</EscolherDaGaleria>);
    return { aoLer, aoEscolher, campo: screen.getByLabelText('Escolher da galeria: Frente') as HTMLInputElement };
  }

  it('foto boa: avisa que começou a ler e que terminou, nessa ordem, antes de entregar a foto', async () => {
    const { aoLer, aoEscolher, campo } = comLeitura();
    aoEscolher.mockImplementation(() => expect(aoLer).toHaveBeenLastCalledWith(false));
    fireEvent.change(campo, { target: { files: [jpeg()] } });
    expect(aoLer).toHaveBeenCalledTimes(1);
    expect(aoLer).toHaveBeenLastCalledWith(true);
    await waitFor(() => expect(aoEscolher).toHaveBeenCalledTimes(1));
    expect(aoLer.mock.calls).toEqual([[true], [false]]);
  });

  it('arquivo recusado: a leitura termina e o aviso de leitura desliga', async () => {
    const { aoLer, campo } = comLeitura();
    fireEvent.change(campo, { target: { files: [new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })] } });
    await waitFor(() => expect(h.erro).toHaveBeenCalledTimes(1));
    expect(aoLer.mock.calls).toEqual([[true], [false]]);
  });

  it('falha inesperada ao ler: a leitura termina e o aviso de leitura desliga', async () => {
    h.lancar = true;
    const { aoLer, campo } = comLeitura();
    fireEvent.change(campo, { target: { files: [jpeg()] } });
    await waitFor(() => expect(h.erro).toHaveBeenCalledTimes(1));
    expect(aoLer.mock.calls).toEqual([[true], [false]]);
  });

  it('leitura que nunca termina: passado o limite o aviso desliga, o campo é zerado e a causa aparece (os botões não ficam presos)', async () => {
    vi.useFakeTimers();
    try {
      const { aoLer, aoEscolher, campo } = comLeitura();
      const zerou = observarValor(campo);
      const preso = jpeg('nuvem.jpg');
      Object.defineProperty(preso, 'arrayBuffer', { value: () => new Promise<ArrayBuffer>(() => {}), configurable: true });
      fireEvent.change(campo, { target: { files: [preso] } });
      await vi.advanceTimersByTimeAsync(TEMPO_MAX_ABRIR_FOTO_MS - 1);
      expect(aoLer.mock.calls).toEqual([[true]]);
      expect(zerou).not.toHaveBeenCalled();
      expect(h.erro).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(aoLer.mock.calls).toEqual([[true], [false]]);
      expect(zerou).toHaveBeenCalledWith('');
      expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('nao_consegui_ler'), OPCOES_DO_AVISO);
      expect(aoEscolher).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('cancelar o seletor (nenhum arquivo) não liga o aviso de leitura', async () => {
    const { aoLer, campo } = comLeitura();
    fireEvent.change(campo, { target: { files: [] } });
    await new Promise((ok) => setTimeout(ok, 20));
    expect(aoLer).not.toHaveBeenCalled();
  });
});

describe('BotoesDeFoto', () => {
  function botoes(extra: Partial<React.ComponentProps<typeof BotoesDeFoto>> = {}) {
    const aoEscolherArquivo = vi.fn();
    const aoTirarFoto = vi.fn();
    render(<BotoesDeFoto nome="Frente" aoEscolherArquivo={aoEscolherArquivo} aoTirarFoto={aoTirarFoto} {...extra} />);
    return { aoEscolherArquivo, aoTirarFoto };
  }

  it('mostra duas ações separadas e escritas: "Escolher da galeria" e "Tirar a foto"', () => {
    botoes();
    expect(screen.getByText('Escolher da galeria')).toBeInTheDocument();
    expect(screen.getByText('Tirar a foto')).toBeInTheDocument();
    expect(screen.getByLabelText('Escolher da galeria: Frente')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tirar a foto no app' })).toBeInTheDocument();
  });

  it('cada nome acessível começa com o texto que se vê no botão (WCAG 2.5.3, rótulo no nome)', () => {
    botoes();
    const galeria = screen.getByLabelText('Escolher da galeria: Frente');
    const textoDaGaleria = galeria.closest('label')!.textContent!.trim();
    expect(textoDaGaleria).toBe('Escolher da galeria');
    expect(galeria.getAttribute('aria-label')!.startsWith(textoDaGaleria)).toBe(true);
    const camera = screen.getByRole('button', { name: 'Tirar a foto no app' });
    const textoDaCamera = camera.textContent!.trim();
    expect(textoDaCamera).toBe('Tirar a foto');
    expect(camera.getAttribute('aria-label')!.startsWith(textoDaCamera)).toBe(true);
  });

  it('o nome da foto vai no nome do botão da galeria', () => {
    botoes({ nome: 'Perfil direito' });
    expect(screen.getByLabelText('Escolher da galeria: Perfil direito')).toBeInTheDocument();
  });

  it('as duas ações têm pelo menos 44 px de altura', () => {
    botoes();
    expect(screen.getByLabelText('Escolher da galeria: Frente').closest('label')!.className).toContain('min-h-11');
    expect(screen.getByRole('button', { name: 'Tirar a foto no app' }).className).toContain('min-h-11');
  });

  it('"Tirar a foto" abre a câmera e NÃO aciona o campo da galeria; o rótulo da galeria aciona só o campo', () => {
    const { aoTirarFoto } = botoes();
    const campo = screen.getByLabelText('Escolher da galeria: Frente');
    const cliques = vi.fn();
    campo.addEventListener('click', cliques);
    fireEvent.click(screen.getByRole('button', { name: 'Tirar a foto no app' }));
    expect(aoTirarFoto).toHaveBeenCalledTimes(1);
    expect(cliques).not.toHaveBeenCalled();
    fireEvent.click(campo.closest('label')!);
    expect(cliques).toHaveBeenCalledTimes(1);
    expect(aoTirarFoto).toHaveBeenCalledTimes(1);
  });

  it('escolher um arquivo entrega o arquivo pronto a quem pediu', async () => {
    const { aoEscolherArquivo } = botoes();
    fireEvent.change(screen.getByLabelText('Escolher da galeria: Frente'), { target: { files: [jpeg()] } });
    await waitFor(() => expect(aoEscolherArquivo).toHaveBeenCalledTimes(1));
  });

  it('preparando: as duas ações ficam desligadas e o aviso "Preparando a foto…" aparece', () => {
    botoes({ preparando: true });
    expect(screen.getByLabelText('Escolher da galeria: Frente')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Tirar a foto no app' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Preparando a foto…');
  });

  it('repassa o aviso de leitura a quem guarda o estado: começou e terminou, nessa ordem, antes de entregar a foto', async () => {
    const aoLer = vi.fn();
    const { aoEscolherArquivo } = botoes({ aoLer });
    aoEscolherArquivo.mockImplementation(() => expect(aoLer).toHaveBeenLastCalledWith(false));
    fireEvent.change(screen.getByLabelText('Escolher da galeria: Frente'), { target: { files: [jpeg()] } });
    expect(aoLer).toHaveBeenCalledTimes(1);
    expect(aoLer).toHaveBeenLastCalledWith(true);
    await waitFor(() => expect(aoEscolherArquivo).toHaveBeenCalledTimes(1));
    expect(aoLer.mock.calls).toEqual([[true], [false]]);
  });

  it('sem preparo: as duas ações ficam ligadas e não há aviso', () => {
    botoes();
    expect(screen.getByLabelText('Escolher da galeria: Frente')).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Tirar a foto no app' })).toBeEnabled();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('os botões de foto sabem que a câmera existe: a recusa por tamanho sugere "Tirar a foto"', async () => {
    botoes();
    const grande = new File(['x'], 'grande.jpg', { type: 'image/jpeg' });
    Object.defineProperty(grande, 'size', { value: 60 * 1024 * 1024 });
    fireEvent.change(screen.getByLabelText('Escolher da galeria: Frente'), { target: { files: [grande] } });
    await waitFor(() => expect(h.erro).toHaveBeenCalledTimes(1));
    expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('grande_demais', { tamanho: 60 * 1024 * 1024, comCamera: true }), OPCOES_DO_AVISO);
    expect(String(h.erro.mock.lastCall?.[0])).toContain('Tirar a foto');
  });

  it('em fundo claro (caixa da posição) os dois botões ficam lado a lado, duas colunas; em fundo escuro (painel estreito) ficam um sobre o outro', () => {
    const { unmount } = render(<BotoesDeFoto nome="Frente" aoEscolherArquivo={vi.fn()} aoTirarFoto={vi.fn()} />);
    const claro = screen.getByTestId('botoes-de-foto').firstElementChild!;
    expect(claro.className).toContain('grid-cols-2');
    expect(claro.className).not.toContain('grid-cols-1');
    unmount();
    render(<BotoesDeFoto escuro nome="Frente" aoEscolherArquivo={vi.fn()} aoTirarFoto={vi.fn()} />);
    const escuro = screen.getByTestId('botoes-de-foto').firstElementChild!;
    expect(escuro.className).toContain('grid-cols-1');
    expect(escuro.className).not.toContain('grid-cols-2');
  });

  it('sobre fundo preto os botões usam bordas e texto claros', () => {
    botoes({ escuro: true });
    expect(screen.getByRole('button', { name: 'Tirar a foto no app' }).className).toContain('text-white');
    expect(screen.getByLabelText('Escolher da galeria: Frente').closest('label')!.className).toContain('text-white');
  });

  it('sobre fundo claro não leva classes de texto branco', () => {
    botoes();
    expect(screen.getByRole('button', { name: 'Tirar a foto no app' }).className).not.toContain('text-white');
  });
});
