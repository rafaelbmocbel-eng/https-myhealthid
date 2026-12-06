import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { OPCOES_ANALISE_PADRAO } from '@/lib/angular/analise';
import { OPCOES_DO_AVISO, mensagemDaRecusa } from '@/lib/angular/arquivoDeImagem';

const h = vi.hoisted(() => ({ erro: vi.fn(), preparar: vi.fn(), detectar: vi.fn() }));
vi.mock('sonner', () => ({ toast: { error: h.erro, warning: vi.fn(), success: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/angular/detector', () => ({ detectarPose: (...a: unknown[]) => h.detectar(...a) }));
vi.mock('@/lib/angular/fotoSessao', async (original) => ({ ...(await original<typeof import('@/lib/angular/fotoSessao')>()), prepararFoto: (...a: unknown[]) => h.preparar(...a) }));

import ComparadorFotos, { type FotoAnalisada } from '@/components/angular/ComparadorFotos';

const foto = (pontos: FotoAnalisada['analise']['pontos'], extra: Partial<FotoAnalisada> = {}): FotoAnalisada => ({
  analise: { vista: 'frente', largura: 1200, altura: 1600, imagem: new Image(), pontos, giro: null, cmPorPx: null, opcoes: OPCOES_ANALISE_PADRAO },
  url: 'blob:foto', ...extra,
});
const COM_PONTOS = foto({ ombros: [{ x: 100, y: 100 }, { x: 300, y: 110 }] });
const SEM_PONTOS = foto({});
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0];
const jpeg = (nome = 'foto.jpg') => new File([new Uint8Array(JPEG)], nome, { type: 'image/jpeg' });

let revogadas: string[];
beforeEach(() => {
  h.erro.mockReset();
  h.detectar.mockReset().mockResolvedValue(null);
  let n = 0;
  h.preparar.mockReset().mockImplementation(async () => ({ url: `blob:nova-${++n}`, w: 1500, h: 2000, img: document.createElement('img') }));
  revogadas = [];
  Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: (u: string) => { revogadas.push(u); } });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

describe('Comparador: painel vazio', () => {
  it('cada painel vazio mostra as duas ações escritas, e o botão de baixo se chama "Marcar" (não "Escolher", que não abria seletor)', () => {
    render(<ComparadorFotos vista="frente" />);
    for (const rotulo of ['Pré', 'Pós']) {
      expect(screen.getByLabelText(`Escolher da galeria: ${rotulo}`)).toBeInTheDocument();
    }
    expect(screen.getAllByText('Escolher da galeria')).toHaveLength(2);
    expect(screen.getAllByText('Tirar a foto')).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Tirar a foto no app' })).toHaveLength(2);
    expect(screen.queryAllByRole('button', { name: 'Escolher' })).toHaveLength(0);
    expect(screen.getAllByRole('button', { name: 'Marcar' })).toHaveLength(2);
  });

  it('o campo da galeria é de imagem, sem capture e sem multiple', () => {
    render(<ComparadorFotos vista="frente" />);
    const campo = screen.getByLabelText('Escolher da galeria: Pré');
    expect(campo.getAttribute('accept')).toBe('image/*');
    expect(campo.hasAttribute('capture')).toBe(false);
    expect((campo as HTMLInputElement).multiple).toBe(false);
  });

  it('foto escolhida passa pelo preparo (redução a 2000 px, o mesmo das posições) e entra no painel certo', async () => {
    render(<ComparadorFotos vista="frente" />);
    fireEvent.change(screen.getByLabelText('Escolher da galeria: Pós'), { target: { files: [jpeg('depois.jpg')] } });
    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(1));
    expect((h.preparar.mock.calls[0][0] as File).name).toBe('depois.jpg');
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Marcar' })).toHaveAttribute('aria-selected', 'true'));
    // A foto entrou no painel Pós (o modo Marcar mostra só ele): agora a ação é trocar, e a foto fica no painel certo ao voltar a comparar.
    expect(screen.getByLabelText('Trocar a foto: escolher da galeria')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Comparar' }));
    expect(screen.getByLabelText('Escolher da galeria: Pré')).toBeInTheDocument();
    expect(screen.queryByLabelText('Escolher da galeria: Pós')).toBeNull();
    expect(screen.getByLabelText('Trocar a foto Pós: escolher da galeria')).toBeInTheDocument();
    expect(h.erro).not.toHaveBeenCalled();
  });

  it('PDF é recusado com a causa e JPEG sem tipo e sem extensão é aceito pelo conteúdo', async () => {
    render(<ComparadorFotos vista="frente" />);
    fireEvent.change(screen.getByLabelText('Escolher da galeria: Pós'), { target: { files: [new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })] } });
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('nao_e_imagem'), OPCOES_DO_AVISO));
    expect(h.preparar).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Escolher da galeria: Pré'), { target: { files: [new File([new Uint8Array(JPEG)], 'IMG_0007', { type: '' })] } });
    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(1));
    expect((h.preparar.mock.calls[0][0] as File).type).toBe('image/jpeg');
  });

  it('foto que não abre avisa a causa e o painel continua vazio', async () => {
    h.preparar.mockRejectedValueOnce(new Error('imagem ilegível'));
    render(<ComparadorFotos vista="frente" />);
    fireEvent.change(screen.getByLabelText('Escolher da galeria: Pré'), { target: { files: [jpeg()] } });
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('ilegivel', { comCamera: true }), OPCOES_DO_AVISO));
    expect(screen.getByLabelText('Escolher da galeria: Pré')).toBeInTheDocument();
  });

  it('durante o preparo o painel mostra "Preparando a foto…" e desliga as duas ações', async () => {
    let concluir: (f: unknown) => void = () => {};
    h.preparar.mockImplementationOnce(() => new Promise((ok) => { concluir = ok; }));
    render(<ComparadorFotos vista="frente" />);
    fireEvent.change(screen.getByLabelText('Escolher da galeria: Pré'), { target: { files: [jpeg()] } });
    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(within(screen.getByTestId('painel-0')).queryByText('Preparando a foto…')).not.toBeNull());
    expect(within(screen.getByTestId('painel-1')).queryByText('Preparando a foto…')).toBeNull();
    expect(screen.queryAllByRole('status')).toHaveLength(1);
    expect(screen.getByLabelText('Escolher da galeria: Pré')).toBeDisabled();
    expect(within(screen.getByTestId('painel-0')).getByRole('button', { name: 'Tirar a foto no app' })).toBeDisabled();
    expect(screen.getByLabelText('Escolher da galeria: Pós')).toBeEnabled();
    await act(async () => { concluir({ url: 'blob:a', w: 100, h: 100, img: document.createElement('img') }); });
    await waitFor(() => expect(screen.queryByText('Preparando a foto…')).toBeNull());
  });
});

describe('Comparador: leitura do arquivo (foto de nuvem)', () => {
  it('enquanto o arquivo é lido, só o painel escolhido mostra "Preparando a foto…" e desliga as ações; a foto entra quando a leitura termina', async () => {
    const f = jpeg('nuvem.jpg');
    let liberar: (b: ArrayBuffer) => void = () => {};
    Object.defineProperty(f, 'arrayBuffer', { value: () => new Promise<ArrayBuffer>((ok) => { liberar = ok; }) });
    render(<ComparadorFotos vista="frente" />);
    fireEvent.change(screen.getByLabelText('Escolher da galeria: Pós'), { target: { files: [f] } });
    await waitFor(() => expect(within(screen.getByTestId('painel-1')).queryByText('Preparando a foto…')).not.toBeNull());
    expect(within(screen.getByTestId('painel-0')).queryByText('Preparando a foto…')).toBeNull();
    expect(h.preparar).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Escolher da galeria: Pós')).toBeDisabled();
    expect(screen.getByLabelText('Escolher da galeria: Pré')).toBeEnabled();
    await act(async () => { liberar(new Uint8Array(JPEG).buffer); });
    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText('Preparando a foto…')).toBeNull());
  });
});

describe('Comparador: leitura do arquivo nos botões de trocar a foto', () => {
  function arquivoLento() {
    const f = jpeg('nuvem.jpg');
    const gancho = { liberar: (_b: ArrayBuffer) => {} };
    Object.defineProperty(f, 'arrayBuffer', { value: () => new Promise<ArrayBuffer>((ok) => { gancho.liberar = ok; }) });
    return { f, gancho };
  }

  it('no modo Comparar, o botão de trocar do painel desliga enquanto o arquivo é lido e volta quando a foto entra', async () => {
    render(<ComparadorFotos vista="frente" atual={SEM_PONTOS} />);
    const trocar = screen.getByLabelText('Trocar a foto Pós: escolher da galeria');
    const { f, gancho } = arquivoLento();
    fireEvent.change(trocar, { target: { files: [f] } });
    await waitFor(() => expect(trocar).toBeDisabled());
    expect(h.preparar).not.toHaveBeenCalled();
    await act(async () => { gancho.liberar(new Uint8Array(JPEG).buffer); });
    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByLabelText('Trocar a foto: escolher da galeria')).toBeEnabled());
  });

  it('no modo Marcar, os dois botões da barra desligam enquanto o arquivo é lido e voltam quando a foto entra', async () => {
    render(<ComparadorFotos vista="frente" atual={SEM_PONTOS} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Marcar' }));
    const barra = within(screen.getByRole('toolbar', { name: 'Ações da foto' }));
    const trocar = barra.getByLabelText('Trocar a foto: escolher da galeria');
    const { f, gancho } = arquivoLento();
    fireEvent.change(trocar, { target: { files: [f] } });
    await waitFor(() => expect(trocar).toBeDisabled());
    expect(barra.getByRole('button', { name: 'Tirar a foto no app' })).toBeDisabled();
    expect(h.preparar).not.toHaveBeenCalled();
    await act(async () => { gancho.liberar(new Uint8Array(JPEG).buffer); });
    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(trocar).toBeEnabled());
    expect(barra.getByRole('button', { name: 'Tirar a foto no app' })).toBeEnabled();
  });
});

describe('Comparador: trocar a foto de um painel', () => {
  it('com pontos marcados pergunta antes; cancelar mantém a foto e os pontos e solta o endereço da foto nova', async () => {
    render(<ComparadorFotos vista="frente" atual={COM_PONTOS} />);
    expect(screen.getByRole('tab', { name: 'Comparar' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.change(screen.getByLabelText('Trocar a foto Pós: escolher da galeria'), { target: { files: [jpeg('nova.jpg')] } });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeNull());
    const pergunta = screen.getByRole('alertdialog');
    expect(within(pergunta).getByText('Trocar a foto Pós?')).toBeInTheDocument();
    expect(within(pergunta).getByText(/Os pontos marcados nesta foto serão apagados/)).toBeInTheDocument();
    fireEvent.click(within(pergunta).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(revogadas).toContain('blob:nova-1');
    expect(screen.getByRole('tab', { name: 'Comparar' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('diferenca-ombros')).toBeInTheDocument();
    expect(h.detectar).not.toHaveBeenCalled();
  });

  it('confirmar troca a foto, apaga os pontos dela e abre o modo Marcar', async () => {
    render(<ComparadorFotos vista="frente" atual={COM_PONTOS} />);
    fireEvent.change(screen.getByLabelText('Trocar a foto Pós: escolher da galeria'), { target: { files: [jpeg('nova.jpg')] } });
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Trocar a foto' }));
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Marcar' })).toHaveAttribute('aria-selected', 'true'));
    expect(revogadas).not.toContain('blob:nova-1');
    await waitFor(() => expect(h.detectar).toHaveBeenCalledTimes(1));
  });

  it('sem pontos marcados troca direto, sem perguntar', async () => {
    render(<ComparadorFotos vista="frente" atual={SEM_PONTOS} />);
    fireEvent.change(screen.getByLabelText('Trocar a foto Pós: escolher da galeria'), { target: { files: [jpeg('nova.jpg')] } });
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Marcar' })).toHaveAttribute('aria-selected', 'true'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('o botão de trocar tem 44 px, foco visível e nome que diz a ação; as duas ações do modo Marcar têm nomes e tamanho certos', async () => {
    render(<ComparadorFotos vista="frente" atual={SEM_PONTOS} />);
    const campo = screen.getByLabelText('Trocar a foto Pós: escolher da galeria');
    const classes = campo.closest('label')!.className;
    expect(classes).toContain('min-h-11');
    expect(classes).toContain('focus-within:ring-2');
    fireEvent.click(screen.getByRole('tab', { name: 'Marcar' }));
    const barra = within(screen.getByRole('toolbar', { name: 'Ações da foto' }));
    expect(barra.getByLabelText('Trocar a foto: escolher da galeria').closest('label')!.className).toContain('min-h-11');
    expect(barra.getByRole('button', { name: 'Tirar a foto no app' }).className).toContain('min-h-11');
  });
});
