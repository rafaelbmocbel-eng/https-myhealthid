import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { criarBancoFalso } from './helpers/bancoFalso';
import type { Landmark } from '@/lib/angular/pose';
import { TempoEsgotadoDaPose, MSG_POSE_DEMOROU } from '@/lib/angular/falhaDaPose';

// Trocar a foto de uma posição ou da análise livre quando já há pontos (a pergunta, a escolha mais nova que passa na frente, a câmera),
// e o que a tela faz quando o modelo de pose falha, de ponta a ponta na página.

const h = vi.hoisted(() => ({
  banco: null as unknown,
  sucesso: vi.fn(), erro: vi.fn(), aviso: vi.fn(), info: vi.fn(),
  detectar: vi.fn(), preparar: vi.fn(),
  corpo: null as null | unknown[],
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: (t: string) => (h.banco as { from: (t: string) => unknown }).from(t), rpc: () => Promise.resolve({ data: null, error: null }) },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'prof-1' }, profile: { nome: 'Rafael', sobrenome: 'Lima', crefito: '1234-F' } }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/hooks/useProntuarioSeguranca', () => {
  const lista = [{ id: 'p1', nome: 'Mateus', sobrenome: 'Souza' }];
  return { usePacientesLista: () => ({ data: lista }), usePacienteDosagem: (id: string | null) => ({ data: lista.find((p) => p.id === id) }) };
});
vi.mock('@/components/paciente/PacienteSelect', () => ({ PacienteSelect: () => null }));
vi.mock('@/components/angular/MarchaVideo', () => ({ default: () => null }));
vi.mock('@/components/angular/PontoAPontoVideo', () => ({ default: () => null }));
vi.mock('@/components/angular/CorridaVideo', () => ({ default: () => null }));
vi.mock('@/components/angular/ExportarSocialDialog', () => ({ default: () => null }));
vi.mock('@/components/angular/CameraNivel', () => ({
  default: (p: { progresso?: string; ultima?: string; ocupado?: boolean; onCapturar: (f: File, i: number | null) => void; onFechar: () => void }) => (
    <div role="dialog" aria-label="Câmera falsa">
      <p data-testid="camera-progresso">{p.progresso ?? 'avulsa'}</p>
      <p data-testid="camera-ocupado">{p.ocupado ? 'ocupado' : 'livre'}</p>
      {p.ultima && <p data-testid="camera-ultima">{p.ultima}</p>}
      <button type="button" onClick={() => p.onCapturar(new File(['x'], 'c.jpg', { type: 'image/jpeg' }), 2)}>Capturar</button>
      <button type="button" onClick={p.onFechar}>Fechar a câmera</button>
    </div>
  ),
}));
vi.mock('@/lib/angular/detector', () => ({
  detectarPose: (...a: unknown[]) => h.detectar(...a),
  detectarPoseComSilhueta: async (...a: unknown[]) => ({ landmarks: await h.detectar(...a), silhueta: null }),
}));
vi.mock('@/lib/angular/fotoSessao', async (original) => ({ ...(await original<typeof import('@/lib/angular/fotoSessao')>()), prepararFoto: (...a: unknown[]) => h.preparar(...a) }));
vi.mock('sonner', () => ({ toast: { success: h.sucesso, error: h.erro, warning: h.aviso, info: h.info } }));

import AnaliseAngular from '@/pages/AnaliseAngular';

vi.setConfig({ testTimeout: 30_000 });

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
Element.prototype.scrollIntoView = vi.fn();

const L = (x: number, y: number, visibility = 0.9): Landmark => ({ x, y, visibility });
const base = (): Landmark[] => Array.from({ length: 33 }, () => L(0.5, 0.5));
// De frente o lado direito do paciente aparece à esquerda da imagem: ombro D em (400, 450) px e E em (600, 480) numa foto de 1000 x 1500.
const corpoFrente = (): Landmark[] => {
  const lm = base();
  lm[0] = L(0.5, 0.12);
  lm[7] = L(0.53, 0.1); lm[8] = L(0.47, 0.1);
  lm[11] = L(0.6, 0.32); lm[12] = L(0.4, 0.3);
  lm[13] = L(0.65, 0.45); lm[14] = L(0.35, 0.45);
  lm[15] = L(0.67, 0.6); lm[16] = L(0.33, 0.6);
  lm[23] = L(0.56, 0.55); lm[24] = L(0.44, 0.55);
  lm[25] = L(0.55, 0.72); lm[26] = L(0.45, 0.72);
  lm[27] = L(0.55, 0.92); lm[28] = L(0.45, 0.92);
  return lm;
};

const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0];
const arquivo = () => new File([new Uint8Array(JPEG)], 'foto.jpg', { type: 'image/jpeg' });

function renderizar(modo = '') {
  h.banco = criarBancoFalso({ notas_prontuario: [] });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }} initialEntries={[`/analise-angular${modo ? `?modo=${modo}` : ''}`]}><AnaliseAngular /></MemoryRouter>
    </QueryClientProvider>,
  );
}

const imagemNaTela = () => document.querySelector('image')?.getAttribute('href');
const abrirPergunta = () => waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeNull());
const campoDaPosicao = () => screen.getByLabelText(/Escolher da galeria:/) as HTMLInputElement;
const campoDaLivre = () => screen.getByLabelText('Escolher da galeria: análise livre') as HTMLInputElement;
const svgDaFoto = () => document.querySelector('svg[viewBox="0 0 1000 1500"]') as SVGSVGElement;

/** Escolhe a foto da posição que está na tela (ainda sem foto) e espera o modelo sugerir os pontos. */
async function carregarFoto() {
  h.corpo = corpoFrente();
  const antes = h.preparar.mock.calls.length;
  fireEvent.change(campoDaPosicao(), { target: { files: [arquivo()] } });
  await waitFor(() => expect(h.preparar.mock.calls.length).toBe(antes + 1));
  await waitFor(() => expect(screen.getByTestId('avisos-marcacao')).toBeInTheDocument());
}

// Gestos: o jsdom não tem PointerEvent, DOMPoint nem a matriz do SVG. A conta é a identidade: o toque cai no ponto da foto de mesmo (x, y).
function prepararGestos() {
  class PointerEventFalso extends MouseEvent {
    pointerId: number;
    constructor(tipo: string, init: MouseEventInit & { pointerId?: number } = {}) { super(tipo, init); this.pointerId = init.pointerId ?? 1; }
  }
  vi.stubGlobal('PointerEvent', PointerEventFalso);
  vi.stubGlobal('DOMPoint', class { x: number; y: number; constructor(x = 0, y = 0) { this.x = x; this.y = y; } matrixTransform() { return { x: this.x, y: this.y }; } });
  (SVGElement.prototype as unknown as { getScreenCTM: () => unknown }).getScreenCTM = () => ({ inverse: () => ({}) });
  (Element.prototype as unknown as { setPointerCapture: () => void }).setPointerCapture = () => {};
}
const tocar = (x: number, y: number) => {
  fireEvent.pointerDown(svgDaFoto(), { clientX: x, clientY: y, pointerId: 1 });
  fireEvent.pointerUp(svgDaFoto(), { clientX: x, clientY: y, pointerId: 1 });
};
const coluna = () => within(screen.getByRole('navigation', { name: 'Ferramentas de medida' }));
const ferramenta = (nome: string) => fireEvent.click(coluna().getByRole('button', { name: nome }));

// Duas retas: uma horizontal e outra a 45°.
const PONTOS_COBB: [number, number][] = [[100, 100], [300, 100], [100, 300], [300, 500]];
function marcarCobb() {
  prepararGestos();
  ferramenta('Ângulo entre retas (tipo Cobb)');
  for (const [x, y] of PONTOS_COBB) tocar(x, y);
}

/** Análise livre com a foto na tela e uma medida marcada (a troca da foto, então, pergunta). */
async function prepararAnaliseLivre() {
  renderizar('livre');
  const antes = h.preparar.mock.calls.length;
  fireEvent.change(campoDaLivre(), { target: { files: [arquivo()] } });
  await waitFor(() => expect(h.preparar.mock.calls.length).toBe(antes + 1));
  await waitFor(() => expect(svgDaFoto()).not.toBeNull());
  marcarCobb();
}

beforeEach(() => {
  [h.sucesso, h.erro, h.aviso, h.info].forEach((f) => f.mockReset());
  h.corpo = corpoFrente();
  let n = 0;
  h.preparar.mockReset().mockImplementation(async () => ({ url: `blob:foto-${++n}`, w: 1000, h: 1500, img: document.createElement('img') }));
  h.detectar.mockReset().mockImplementation(async () => h.corpo);
  Object.assign(URL, { createObjectURL: () => 'blob:teste', revokeObjectURL: () => {} });
  localStorage.clear();
  // O jsdom não desenha: sem contexto, a amostra da foto não opina (foto normal).
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('trocar a foto de uma posição com pontos', () => {
  it('se uma escolha mais nova passou na frente, confirmar a pergunta antiga NÃO coloca a foto antiga e solta o endereço dela', async () => {
    const revogar = vi.spyOn(URL, 'revokeObjectURL');
    renderizar();
    await carregarFoto();
    expect(imagemNaTela()).toBe('blob:foto-1');

    fireEvent.change(campoDaPosicao(), { target: { files: [arquivo()] } });
    await abrirPergunta();
    expect(h.preparar).toHaveBeenCalledTimes(2);

    h.preparar.mockImplementationOnce(() => new Promise(() => {}));
    fireEvent.change(campoDaPosicao(), { target: { files: [arquivo()] } });
    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(3));

    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Trocar a foto' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(revogar).toHaveBeenCalledWith('blob:foto-2');
    expect(imagemNaTela()).toBe('blob:foto-1');
  });

  it('a pergunta de trocar a foto tem os botões "Cancelar" e "Trocar a foto"', async () => {
    renderizar();
    await carregarFoto();
    fireEvent.change(campoDaPosicao(), { target: { files: [arquivo()] } });
    await abrirPergunta();
    const pergunta = within(screen.getByRole('alertdialog'));
    expect(pergunta.queryByRole('button', { name: 'Trocar a foto' })).not.toBeNull();
    expect(pergunta.queryByRole('button', { name: 'Cancelar' })).not.toBeNull();
  });

  it('com a foto na tela, a área de trocar tem a galeria com o nome da posição', async () => {
    renderizar();
    await carregarFoto();
    const area = within(screen.getByTestId('trocar-a-foto'));
    expect(area.queryByLabelText('Escolher da galeria: Frente')).not.toBeNull();
  });
});

describe('a câmera em sequência espera a foto entrar', () => {
  const abrirCamera = async () => {
    renderizar();
    fireEvent.click(within(screen.getByTestId('caixa-da-foto')).getByRole('button', { name: 'Tirar a foto no app' }));
    await screen.findByRole('dialog', { name: 'Câmera falsa' });
    expect(screen.getByTestId('camera-progresso')).toHaveTextContent('Posição 1 de 4');
  };

  it('só segue para a próxima posição, e só então diz "guardada.", quando a foto entrou; enquanto prepara fica ocupada', async () => {
    await abrirCamera();
    let abrir: (f: unknown) => void = () => {};
    h.preparar.mockImplementationOnce(() => new Promise((ok) => { abrir = ok; }));
    fireEvent.click(screen.getByRole('button', { name: 'Capturar' }));
    await waitFor(() => expect(screen.getByTestId('camera-ocupado')).toHaveTextContent('ocupado'));
    expect(screen.getByTestId('camera-progresso')).toHaveTextContent('Posição 1 de 4');
    expect(screen.queryByTestId('camera-ultima')).toBeNull();
    await act(async () => { abrir({ url: 'blob:c1', w: 1000, h: 1500, img: document.createElement('img') }); });
    await waitFor(() => expect(screen.getByTestId('camera-progresso')).toHaveTextContent('Posição 2 de 4'));
    expect(screen.getByTestId('camera-ocupado')).toHaveTextContent('livre');
    expect(screen.getByTestId('camera-ultima')).toHaveTextContent('Frente guardada.');
  });

  it('duas capturas chegando juntas (toque duplo) guardam uma foto só: a segunda é ignorada enquanto a primeira prepara', async () => {
    await abrirCamera();
    let abrir: (f: unknown) => void = () => {};
    h.preparar.mockImplementationOnce(() => new Promise((ok) => { abrir = ok; }));
    fireEvent.click(screen.getByRole('button', { name: 'Capturar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Capturar' }));
    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(1));
    await act(async () => { abrir({ url: 'blob:c1', w: 1000, h: 1500, img: document.createElement('img') }); });
    await waitFor(() => expect(screen.getByTestId('camera-progresso')).toHaveTextContent('Posição 2 de 4'));
    expect(h.preparar).toHaveBeenCalledTimes(1);
  });

  it('foto da câmera que não abre: avisa a causa (sem mandar "usar Tirar a foto"), fica na mesma posição e não diz "guardada."', async () => {
    await abrirCamera();
    h.preparar.mockRejectedValueOnce(new Error('imagem ilegível'));
    fireEvent.click(screen.getByRole('button', { name: 'Capturar' }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledTimes(1));
    expect(String(h.erro.mock.lastCall?.[0])).not.toContain('Tirar a foto');
    await waitFor(() => expect(screen.getByTestId('camera-ocupado')).toHaveTextContent('livre'));
    expect(screen.getByTestId('camera-progresso')).toHaveTextContent('Posição 1 de 4');
    expect(screen.queryByTestId('camera-ultima')).toBeNull();
  });

  it('depois de uma foto que não abriu, a captura seguinte na mesma posição entra e segue', async () => {
    await abrirCamera();
    h.preparar.mockRejectedValueOnce(new Error('imagem ilegível'));
    fireEvent.click(screen.getByRole('button', { name: 'Capturar' }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId('camera-ocupado')).toHaveTextContent('livre'));
    fireEvent.click(screen.getByRole('button', { name: 'Capturar' }));
    await waitFor(() => expect(screen.getByTestId('camera-progresso')).toHaveTextContent('Posição 2 de 4'));
    expect(screen.getByTestId('camera-ultima')).toHaveTextContent('Frente guardada.');
  });
});

describe('o modelo de pose falha', () => {
  it('ao carregar a foto a falha do modelo é silenciosa (sem aviso de erro); o aviso fica só no painel', async () => {
    h.detectar.mockReset().mockRejectedValue(new Error('offline'));
    renderizar();
    await carregarFoto();
    expect(screen.getByTestId('avisos-marcacao')).toHaveTextContent('talvez sem internet');
    expect(h.erro).not.toHaveBeenCalled();
  });

  it('"Sugerir os pontos do fio" com o modelo demorando mostra a frase de demora (não a de "não achei o corpo")', async () => {
    h.detectar.mockReset().mockRejectedValue(new TempoEsgotadoDaPose());
    renderizar();
    await carregarFoto();
    ferramenta('Fio de prumo (frente e costas)');
    fireEvent.click(screen.getByRole('button', { name: /Sugerir os pontos do fio/ }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(MSG_POSE_DEMOROU));
  });
});

describe('análise livre: trocar a foto', () => {
  it('se uma escolha mais nova passou na frente, confirmar a pergunta antiga NÃO coloca a foto antiga e solta o endereço dela', async () => {
    const revogar = vi.spyOn(URL, 'revokeObjectURL');
    await prepararAnaliseLivre();
    expect(imagemNaTela()).toBe('blob:foto-1');

    fireEvent.change(campoDaLivre(), { target: { files: [arquivo()] } });
    await abrirPergunta();
    expect(h.preparar).toHaveBeenCalledTimes(2);

    h.preparar.mockImplementationOnce(() => new Promise(() => {}));
    fireEvent.change(campoDaLivre(), { target: { files: [arquivo()] } });
    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(3));

    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Trocar a foto' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(revogar).toHaveBeenCalledWith('blob:foto-2');
    expect(imagemNaTela()).toBe('blob:foto-1');
  });

  it('"Tirar a foto" da caixa vazia abre a câmera', async () => {
    renderizar('livre');
    fireEvent.click(within(screen.getByTestId('caixa-da-foto')).getByRole('button', { name: 'Tirar a foto no app' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Câmera falsa' })).not.toBeNull());
  });

  it('"Tirar a foto" da área de trocar, com pontos, pergunta e depois abre a câmera', async () => {
    await prepararAnaliseLivre();
    fireEvent.click(within(screen.getByTestId('trocar-a-foto')).getByRole('button', { name: 'Tirar a foto no app' }));
    await abrirPergunta();
    expect(screen.queryByRole('dialog', { name: 'Câmera falsa' })).toBeNull();
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Tirar outra foto' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Câmera falsa' })).not.toBeNull());
  });

  it('ao trocar a foto, a área de trocar mostra "Preparando a foto…" e desliga o campo', async () => {
    await prepararAnaliseLivre();
    h.preparar.mockImplementationOnce(() => new Promise(() => {}));
    const area = within(screen.getByTestId('trocar-a-foto'));
    fireEvent.change(area.getByLabelText('Escolher da galeria: análise livre'), { target: { files: [arquivo()] } });
    await waitFor(() => expect(area.queryByText('Preparando a foto…')).not.toBeNull());
    expect((area.getByLabelText('Escolher da galeria: análise livre') as HTMLInputElement).disabled).toBe(true);
  });
});
