import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { OPCOES_ANALISE_PADRAO } from '@/lib/angular/analise';
import { OPCOES_DO_AVISO, mensagemDaRecusa } from '@/lib/angular/arquivoDeImagem';

// Trocar a foto dos painéis do Comparador: a pergunta quando há pontos (e a escolha mais nova que passa na frente), a câmera do app
// (com a pergunta antes de abrir) e a galeria do editor indo para o painel que está sendo editado.

const h = vi.hoisted(() => ({ erro: vi.fn(), preparar: vi.fn(), detectar: vi.fn(), giros: [] as unknown[], inclinacaoDaCamera: 5 }));
vi.mock('sonner', () => ({ toast: { error: h.erro, warning: vi.fn(), success: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/angular/detector', () => ({ detectarPose: (...a: unknown[]) => h.detectar(...a) }));
vi.mock('@/lib/angular/fotoSessao', async (original) => ({ ...(await original<typeof import('@/lib/angular/fotoSessao')>()), prepararFoto: (...a: unknown[]) => h.preparar(...a) }));
vi.mock('@/lib/angular/compararPaineis', async (original) => {
  const real = await original<typeof import('@/lib/angular/compararPaineis')>();
  return { ...real, analiseDoPainel: (...a: Parameters<typeof real.analiseDoPainel>) => { h.giros.push(a[0].giroBase); return real.analiseDoPainel(...a); } };
});
vi.mock('@/components/angular/CameraNivel', () => ({
  default: (p: { onCapturar: (f: File, i: number | null) => void; onFechar: () => void }) => (
    <div role="dialog" aria-label="Câmera falsa">
      <button type="button" onClick={() => p.onCapturar(new File(['x'], 'c.jpg', { type: 'image/jpeg' }), h.inclinacaoDaCamera)}>Capturar</button>
      <button type="button" onClick={() => p.onCapturar(new File(['x'], 'g.jpg', { type: 'image/jpeg' }), null)}>Capturar sem inclinação</button>
      <button type="button" onClick={p.onFechar}>Fechar a câmera</button>
    </div>
  ),
}));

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
  h.giros = [];
  h.inclinacaoDaCamera = 5;
  h.detectar.mockReset().mockResolvedValue(null);
  let n = 0;
  h.preparar.mockReset().mockImplementation(async () => ({ url: `blob:nova-${++n}`, w: 1500, h: 2000, img: document.createElement('img') }));
  revogadas = [];
  Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: (u: string) => { revogadas.push(u); } });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

describe('trocar a foto de um painel com pontos', () => {
  it('se uma escolha mais nova passou na frente, confirmar a pergunta antiga NÃO coloca a foto antiga e solta o endereço dela', async () => {
    render(<ComparadorFotos vista="frente" atual={COM_PONTOS} />);
    const campo = () => screen.getByLabelText('Trocar a foto Pós: escolher da galeria');
    fireEvent.change(campo(), { target: { files: [jpeg('a.jpg')] } });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeNull());
    expect(h.preparar).toHaveBeenCalledTimes(1);

    h.preparar.mockImplementationOnce(() => new Promise(() => {}));
    fireEvent.change(campo(), { target: { files: [jpeg('b.jpg')] } });
    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(2));

    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Trocar a foto' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(revogadas).toContain('blob:nova-1');
    expect(screen.getByRole('tab', { name: 'Comparar' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByTestId('diferenca-ombros')).not.toBeNull();
  });

  it('a pergunta diz qual painel (Pós) e avisa que os pontos serão apagados', async () => {
    render(<ComparadorFotos vista="frente" atual={COM_PONTOS} />);
    fireEvent.change(screen.getByLabelText('Trocar a foto Pós: escolher da galeria'), { target: { files: [jpeg()] } });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeNull());
    const pergunta = within(screen.getByRole('alertdialog'));
    expect(pergunta.queryByText('Trocar a foto Pós?')).not.toBeNull();
    expect(pergunta.queryByText(/Os pontos marcados nesta foto serão apagados/)).not.toBeNull();
  });
});

describe('a câmera do app no Comparador', () => {
  it('a foto da câmera entra com a inclinação do celular (giro = -5)', async () => {
    render(<ComparadorFotos vista="frente" />);
    fireEvent.click(within(screen.getByTestId('painel-0')).getByRole('button', { name: 'Tirar a foto no app' }));
    fireEvent.click(screen.getByRole('button', { name: 'Capturar' }));
    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(h.giros).toContain(-5));
  });

  it('painel sem pontos abre a câmera direto, sem perguntar', async () => {
    render(<ComparadorFotos vista="frente" atual={SEM_PONTOS} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Marcar' }));
    fireEvent.click(within(screen.getByRole('toolbar', { name: 'Ações da foto' })).getByRole('button', { name: 'Tirar a foto no app' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Câmera falsa' })).not.toBeNull();
  });

  it('painel com pontos pergunta ANTES de abrir a câmera; cancelar não abre a câmera e mantém a foto e os pontos', async () => {
    render(<ComparadorFotos vista="frente" atual={COM_PONTOS} />);
    fireEvent.click(within(screen.getByTestId('painel-1')).getByRole('button', { name: 'Marcar' }));
    fireEvent.click(within(screen.getByRole('toolbar', { name: 'Ações da foto' })).getByRole('button', { name: 'Tirar a foto no app' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeNull());
    const pergunta = within(screen.getByRole('alertdialog'));
    expect(pergunta.queryByText(/serão apagados quando a nova foto for tirada/)).not.toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Câmera falsa' })).toBeNull();
    fireEvent.click(pergunta.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.queryByRole('dialog', { name: 'Câmera falsa' })).toBeNull();
    expect(h.preparar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('tab', { name: 'Comparar' }));
    expect(screen.queryByTestId('diferenca-ombros')).not.toBeNull();
  });

  it('confirmar a pergunta abre a câmera e a foto tirada entra direto, sem uma segunda pergunta', async () => {
    render(<ComparadorFotos vista="frente" atual={COM_PONTOS} />);
    fireEvent.click(within(screen.getByTestId('painel-1')).getByRole('button', { name: 'Marcar' }));
    fireEvent.click(within(screen.getByRole('toolbar', { name: 'Ações da foto' })).getByRole('button', { name: 'Tirar a foto no app' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeNull());
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Tirar outra foto' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Câmera falsa' })).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Capturar' }));
    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Câmera falsa' })).toBeNull());
    expect(screen.queryByRole('alertdialog')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Comparar' }));
    expect(screen.queryByTestId('diferenca-ombros')).toBeNull();
  });

  it('a foto da câmera que não abre avisa a causa sem mandar "usar Tirar a foto" (o botão que falhou é o da câmera)', async () => {
    h.preparar.mockRejectedValueOnce(new Error('imagem ilegível'));
    render(<ComparadorFotos vista="frente" />);
    fireEvent.click(within(screen.getByTestId('painel-0')).getByRole('button', { name: 'Tirar a foto no app' }));
    fireEvent.click(screen.getByRole('button', { name: 'Capturar sem inclinação' }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('ilegivel'), OPCOES_DO_AVISO));
    expect(String(h.erro.mock.lastCall?.[0])).not.toContain('Tirar a foto');
  });
});

describe('a galeria do editor (modo Marcar) vai para o painel que está sendo editado', () => {
  it('a galeria da barra troca a foto do painel editado (o Pré, ainda vazio) e a foto do Pós fica como estava', async () => {
    render(<ComparadorFotos vista="frente" atual={SEM_PONTOS} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Marcar' }));
    const barra = within(screen.getByRole('toolbar', { name: 'Ações da foto' }));
    fireEvent.change(barra.getByLabelText('Trocar a foto: escolher da galeria'), { target: { files: [jpeg()] } });
    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('tab', { name: 'Comparar' }));
    await waitFor(() => expect(screen.queryByLabelText('Trocar a foto Pré: escolher da galeria')).not.toBeNull());
    expect(screen.queryByLabelText('Escolher da galeria: Pré')).toBeNull();
    expect(screen.queryByLabelText('Trocar a foto Pós: escolher da galeria')).not.toBeNull();
  });

  it('a câmera da barra abre para o painel editado (o Pré, ainda vazio) e a foto do Pós fica como estava', async () => {
    render(<ComparadorFotos vista="frente" atual={SEM_PONTOS} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Marcar' }));
    const barra = within(screen.getByRole('toolbar', { name: 'Ações da foto' }));
    fireEvent.click(barra.getByRole('button', { name: 'Tirar a foto no app' }));
    fireEvent.click(screen.getByRole('button', { name: 'Capturar' }));
    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('tab', { name: 'Comparar' }));
    await waitFor(() => expect(screen.queryByLabelText('Trocar a foto Pré: escolher da galeria')).not.toBeNull());
    expect(screen.queryByLabelText('Escolher da galeria: Pré')).toBeNull();
    expect(screen.queryByLabelText('Trocar a foto Pós: escolher da galeria')).not.toBeNull();
  });

  it('as recusas dos botões só com ícone (modo Comparar e barra do Marcar) não mandam "usar Tirar a foto"', async () => {
    render(<ComparadorFotos vista="frente" atual={COM_PONTOS} />);
    fireEvent.change(screen.getByLabelText('Trocar a foto Pós: escolher da galeria'), { target: { files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] } });
    await waitFor(() => expect(h.erro).toHaveBeenCalledTimes(1));
    h.preparar.mockRejectedValueOnce(new Error('imagem ilegível'));
    fireEvent.change(screen.getByLabelText('Trocar a foto Pós: escolher da galeria'), { target: { files: [jpeg()] } });
    await waitFor(() => expect(h.erro).toHaveBeenCalledTimes(2));
    expect(h.erro).toHaveBeenLastCalledWith(mensagemDaRecusa('ilegivel'), OPCOES_DO_AVISO);
    expect(String(h.erro.mock.lastCall?.[0])).not.toContain('Tirar a foto');
  });
});

describe('o painel vazio e os botões de trocar', () => {
  it('o painel vazio é escuro: o botão da galeria tem contorno branco', () => {
    render(<ComparadorFotos vista="frente" />);
    const rotulo = screen.getByLabelText('Escolher da galeria: Pré').closest('label')!;
    expect(rotulo.className).toContain('border-white/50');
    expect(rotulo.className).toContain('text-white');
  });

  it('no painel estreito do Comparador os dois botões ficam um sobre o outro (uma coluna), para o texto caber na própria caixa', () => {
    render(<ComparadorFotos vista="frente" />);
    const grade = within(screen.getByTestId('painel-0')).getByTestId('botoes-de-foto').firstElementChild!;
    expect(grade.className).toContain('grid-cols-1');
    expect(grade.className).not.toContain('grid-cols-2');
  });

  it('painel sem foto não tem o botão de trocar a foto; só o painel com foto tem', () => {
    render(<ComparadorFotos vista="frente" atual={COM_PONTOS} />);
    expect(screen.queryByLabelText('Trocar a foto Pré: escolher da galeria')).toBeNull();
    expect(screen.queryByLabelText('Escolher da galeria: Pré')).not.toBeNull();
    expect(screen.queryByLabelText('Trocar a foto Pós: escolher da galeria')).not.toBeNull();
  });

  it('os botões só com ícone de trocar a foto têm a dica "Trocar a foto" ao passar o mouse, no modo Comparar e na barra do Marcar', () => {
    render(<ComparadorFotos vista="frente" atual={COM_PONTOS} />);
    expect(screen.getByLabelText('Trocar a foto Pós: escolher da galeria').closest('label')!.getAttribute('title')).toBe('Trocar a foto');
    fireEvent.click(screen.getByRole('tab', { name: 'Marcar' }));
    const barra = within(screen.getByRole('toolbar', { name: 'Ações da foto' }));
    expect(barra.getByLabelText('Trocar a foto: escolher da galeria').closest('label')!.getAttribute('title')).toBe('Trocar a foto');
  });

  it('"Marcar" e o botão de trocar têm a mesma altura mínima de 44 px, na mesma linha', () => {
    render(<ComparadorFotos vista="frente" atual={COM_PONTOS} />);
    const marcar = within(screen.getByTestId('painel-1')).getByRole('button', { name: 'Marcar' });
    const trocar = screen.getByLabelText('Trocar a foto Pós: escolher da galeria').closest('label')!;
    expect(marcar.className).toContain('min-h-11');
    expect(marcar.className).not.toMatch(/(^|\s)h-10(\s|$)/);
    expect(trocar.className).toContain('min-h-11');
  });
});
