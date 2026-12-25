import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { criarBancoFalso } from './helpers/bancoFalso';
import { LIMITE_BYTES_DA_FOTO, OPCOES_DO_AVISO, TempoEsgotadoAoAbrir, mensagemDaRecusa } from '@/lib/angular/arquivoDeImagem';
import { TempoEsgotadoDaPose, MSG_POSE_DEMOROU } from '@/lib/angular/falhaDaPose';
import { mensagemDaCamera } from '@/lib/angular/erroDaCamera';
import { AVISO_FOTO_DA_GALERIA } from '@/components/angular/textosSessao';

// Escolha de foto nas quatro posições da Análise angular, de ponta a ponta na tela (a câmera de verdade; só o modelo de pose e o
// preparo da foto são falsos). Cobre: as duas ações escritas, o rótulo que não é a caixa toda, as mensagens por causa, o aviso de
// preparo, a escolha antiga que não passa por cima da nova e o plano B da galeria quando a câmera é negada.

const h = vi.hoisted(() => ({ erro: vi.fn(), info: vi.fn(), aviso: vi.fn(), sucesso: vi.fn(), detectar: vi.fn(), preparar: vi.fn(), banco: null as unknown }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: (t: string) => (h.banco as { from: (t: string) => unknown }).from(t), rpc: () => Promise.resolve({ data: null, error: null }) },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'prof-1' }, profile: { nome: 'Rafael', sobrenome: 'Lima', crefito: '1234-F' } }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/hooks/useProntuarioSeguranca', () => ({ usePacientesLista: () => ({ data: [] }), usePacienteDosagem: () => ({ data: undefined }) }));
vi.mock('@/components/paciente/PacienteSelect', () => ({ PacienteSelect: () => null }));
vi.mock('@/components/angular/MarchaVideo', () => ({ default: () => null }));
vi.mock('@/components/angular/PontoAPontoVideo', () => ({ default: () => null }));
vi.mock('@/components/angular/CorridaVideo', () => ({ default: () => null }));
vi.mock('@/components/angular/ExportarSocialDialog', () => ({ default: () => null }));
vi.mock('@/hooks/useInclinometro', () => ({ useInclinometro: () => ({ graus: 2, ativar: async () => {} }) }));
vi.mock('@/lib/angular/detector', () => ({
  detectarPose: (...a: unknown[]) => h.detectar(...a),
  detectarPoseComSilhueta: async (...a: unknown[]) => ({ landmarks: await h.detectar(...a), silhueta: null }),
}));
vi.mock('@/lib/angular/fotoSessao', async (original) => ({ ...(await original<typeof import('@/lib/angular/fotoSessao')>()), prepararFoto: (...a: unknown[]) => h.preparar(...a) }));
vi.mock('sonner', () => ({ toast: { success: h.sucesso, error: h.erro, warning: h.aviso, info: h.info } }));

import AnaliseAngular from '@/pages/AnaliseAngular';

// A primeira tela da página carrega muita coisa: com a máquina cheia o padrão de 5 s não basta para o primeiro teste.
vi.setConfig({ testTimeout: 30_000 });

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
Element.prototype.scrollIntoView = vi.fn();

const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0];
const jpeg = (nome = 'foto.jpg', tipo = 'image/jpeg') => new File([new Uint8Array(JPEG)], nome, { type: tipo });
const aba = (nome: RegExp) => screen.getByRole('tab', { name: nome });
const estadoDaAba = (nome: RegExp) => aba(nome).getAttribute('data-estado');
const POSICOES: [string, RegExp][] = [['Frente', /Frente/], ['Perfil direito', /Perfil direito/], ['Perfil esquerdo', /Perfil esquerdo/], ['Costas', /Costas/]];

function renderizar() {
  h.banco = criarBancoFalso({ notas_prontuario: [] });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }} initialEntries={['/analise-angular']}><AnaliseAngular /></MemoryRouter>
    </QueryClientProvider>,
  );
}

const campoDaGaleria = () => screen.getByLabelText(/Escolher da galeria:/) as HTMLInputElement;
const hrefDaFoto = () => document.querySelector('image')?.getAttribute('href');

function observarValor(campo: HTMLInputElement) {
  const zerou = vi.fn();
  Object.defineProperty(campo, 'value', { configurable: true, get: () => '', set: (v: string) => zerou(v) });
  return zerou;
}

beforeEach(() => {
  [h.erro, h.info, h.aviso, h.sucesso].forEach((f) => f.mockReset());
  let n = 0;
  h.preparar.mockReset().mockImplementation(async () => ({ url: `blob:foto-${++n}`, w: 1000, h: 1500, img: document.createElement('img') }));
  h.detectar.mockReset().mockResolvedValue(null);
  Object.assign(URL, { createObjectURL: () => 'blob:teste', revokeObjectURL: () => {} });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('as quatro posições: duas ações escritas em cada uma', () => {
  it.each(POSICOES)('%s: a caixa tem "Escolher da galeria" e "Tirar a foto" separados, e a foto escolhida entra só nessa posição', async (nome, regex) => {
    renderizar();
    fireEvent.click(aba(regex));
    const caixa = within(screen.getByTestId('caixa-da-foto'));
    expect(caixa.getByText('Escolher da galeria')).toBeInTheDocument();
    expect(caixa.getByText('Tirar a foto')).toBeInTheDocument();
    expect(caixa.getByRole('button', { name: 'Tirar a foto no app' })).toBeInTheDocument();

    expect(screen.queryByLabelText(`Escolher da galeria: ${nome}`)).not.toBeNull();
    fireEvent.change(screen.getByLabelText(`Escolher da galeria: ${nome}`), { target: { files: [jpeg(`${nome}.jpg`)] } });
    await waitFor(() => expect(estadoDaAba(regex)).toBe('marcando'));
    expect(h.preparar).toHaveBeenCalledTimes(1);
    expect((h.preparar.mock.calls[0][0] as File).name).toBe(`${nome}.jpg`);
    for (const [, outra] of POSICOES) if (outra !== regex) expect(estadoDaAba(outra)).toBe('sem_foto');
    expect(h.erro).not.toHaveBeenCalled();
  });

  it('o campo da galeria é de imagem, sem capture e sem multiple', () => {
    renderizar();
    const campo = campoDaGaleria();
    expect(campo.getAttribute('accept')).toBe('image/*');
    expect(campo.hasAttribute('capture')).toBe(false);
    expect(campo.multiple).toBe(false);
  });
});

describe('a caixa da foto não abre seletor por engano', () => {
  it('a caixa não é um rótulo: só o botão "Escolher da galeria" é; tocar no texto da caixa não aciona o campo', () => {
    renderizar();
    const caixa = screen.getByTestId('caixa-da-foto');
    expect(caixa.tagName).not.toBe('LABEL');
    expect(caixa.closest('label')).toBeNull();
    expect(caixa.querySelectorAll('input[type="file"]')).toHaveLength(1);
    const campo = campoDaGaleria();
    const cliques = vi.fn();
    campo.addEventListener('click', cliques);
    fireEvent.click(screen.getByTestId('instrucao-posicao'));
    fireEvent.click(caixa);
    expect(cliques).not.toHaveBeenCalled();
    fireEvent.click(campo.closest('label')!);
    expect(cliques).toHaveBeenCalledTimes(1);
  });

  it('os botões vêm antes das instruções (ficam acima da barra de baixo do celular) e há o aviso da foto da galeria', () => {
    renderizar();
    const botoes = screen.getByTestId('botoes-de-foto');
    const instrucao = screen.getByTestId('instrucao-posicao');
    expect(botoes.compareDocumentPosition(instrucao) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId('aviso-galeria')).toHaveTextContent(AVISO_FOTO_DA_GALERIA);
    expect(AVISO_FOTO_DA_GALERIA).toContain('inclinação');
    expect(AVISO_FOTO_DA_GALERIA).toContain('referência de nível');
  });

  it('com a foto na tela, trocar tem as mesmas duas ações, escritas, numa área própria (não são só ícones)', async () => {
    renderizar();
    fireEvent.change(campoDaGaleria(), { target: { files: [jpeg()] } });
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('marcando'));
    expect(screen.queryByTestId('caixa-da-foto')).toBeNull();
    const area = within(screen.getByTestId('trocar-a-foto'));
    expect(area.getByText('Trocar a foto desta posição')).toBeInTheDocument();
    expect(area.getByText('Escolher da galeria')).toBeInTheDocument();
    expect(area.getByText('Tirar a foto')).toBeInTheDocument();
    expect(area.getByLabelText('Escolher da galeria: Frente')).toBeInTheDocument();
    expect(area.getByRole('button', { name: 'Tirar a foto no app' })).toBeInTheDocument();
    const barra = within(screen.getByRole('toolbar', { name: 'Ações da foto' }));
    expect(barra.queryByLabelText('Trocar a foto')).toBeNull();
    expect(barra.queryByRole('button', { name: 'Tirar a foto no app' })).toBeNull();
  });
});

describe('mesma foto duas vezes', () => {
  it('escolher a mesma foto duas vezes na mesma posição funciona: o campo é zerado depois de cada leitura', async () => {
    renderizar();
    const zerou = observarValor(campoDaGaleria());
    fireEvent.change(campoDaGaleria(), { target: { files: [jpeg('igual.jpg')] } });
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('marcando'));
    expect(zerou).toHaveBeenCalledTimes(1);

    const outroCampo = campoDaGaleria();
    const zerouDeNovo = observarValor(outroCampo);
    fireEvent.change(outroCampo, { target: { files: [jpeg('igual.jpg')] } });
    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(2));
    expect(zerouDeNovo).toHaveBeenCalledWith('');
    expect(hrefDaFoto()).toBe('blob:foto-2');
  });
});

describe('mensagens que dizem a causa', () => {
  async function escolhaRecusada(arquivo: File) {
    renderizar();
    fireEvent.change(campoDaGaleria(), { target: { files: [arquivo] } });
  }

  it('PDF: "não é uma imagem", sem tentar abrir', async () => {
    await escolhaRecusada(new File(['%PDF'], 'laudo.pdf', { type: 'application/pdf' }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('nao_e_imagem'), OPCOES_DO_AVISO));
    expect(h.preparar).not.toHaveBeenCalled();
    expect(estadoDaAba(/Frente/)).toBe('sem_foto');
  });

  it('vídeo: diz que é vídeo e aponta a aba de vídeo', async () => {
    await escolhaRecusada(new File(['x'], 'clipe.mp4', { type: 'video/mp4' }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(expect.stringContaining('é um vídeo, não uma foto'), OPCOES_DO_AVISO));
  });

  it('arquivo vazio: diz que está vazio', async () => {
    await escolhaRecusada(new File([], 'foto.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('vazio'), OPCOES_DO_AVISO));
  });

  it('arquivo grande demais: diz o tamanho', async () => {
    const f = jpeg('enorme.jpg');
    Object.defineProperty(f, 'size', { value: LIMITE_BYTES_DA_FOTO + 12 * 1024 * 1024 });
    await escolhaRecusada(f);
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(expect.stringContaining('(62 MB)'), OPCOES_DO_AVISO));
    expect(h.preparar).not.toHaveBeenCalled();
  });

  it('arquivo que não dá para ler: "não consegui ler o arquivo"', async () => {
    const f = jpeg();
    Object.defineProperty(f, 'arrayBuffer', { value: () => Promise.reject(new DOMException('x', 'NotReadableError')) });
    await escolhaRecusada(f);
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('nao_consegui_ler'), OPCOES_DO_AVISO));
  });

  it('HEIC que o aparelho não abre: a frase diz o formato e o que fazer; a foto não entra', async () => {
    h.preparar.mockRejectedValueOnce(new Error('imagem ilegível'));
    await escolhaRecusada(new File([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 104, 101, 105, 99, 0, 0, 0, 0])], 'IMG_0001.HEIC', { type: '' }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('heic', { comCamera: true }), OPCOES_DO_AVISO));
    expect(estadoDaAba(/Frente/)).toBe('sem_foto');
    expect(String(h.erro.mock.lastCall?.[0])).toContain('HEIC');
    expect(String(h.erro.mock.lastCall?.[0])).toContain('JPEG ou PNG');
    expect(String(h.erro.mock.lastCall?.[0])).toContain('Tirar a foto');
  });

  it('imagem danificada: frase própria, diferente da de HEIC e da de "não é imagem"', async () => {
    h.preparar.mockRejectedValueOnce(new Error('imagem ilegível'));
    await escolhaRecusada(jpeg('quebrada.jpg'));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('ilegivel', { comCamera: true }), OPCOES_DO_AVISO));
  });

  it('foto que demora demais para abrir: frase de demora', async () => {
    h.preparar.mockRejectedValueOnce(new TempoEsgotadoAoAbrir());
    await escolhaRecusada(jpeg('lenta.jpg'));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('demorou'), OPCOES_DO_AVISO));
  });

  it('JPEG sem tipo e sem extensão (como vem de alguns gerenciadores de arquivos) é aceito pelo conteúdo', async () => {
    renderizar();
    fireEvent.change(campoDaGaleria(), { target: { files: [jpeg('IMG_0001', '')] } });
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('marcando'));
    expect(h.erro).not.toHaveBeenCalled();
    expect((h.preparar.mock.calls[0][0] as File).type).toBe('image/jpeg');
  });

  it('PNG com application/octet-stream e extensão .png é aceito', async () => {
    renderizar();
    fireEvent.change(campoDaGaleria(), { target: { files: [new File([new Uint8Array([1, 2, 3, 4])], 'print.png', { type: 'application/octet-stream' })] } });
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('marcando'));
    expect(h.erro).not.toHaveBeenCalled();
  });

  it('várias fotos de uma vez: usa a primeira e avisa', async () => {
    renderizar();
    fireEvent.change(campoDaGaleria(), { target: { files: [jpeg('a.jpg'), jpeg('b.jpg')] } });
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('marcando'));
    expect(h.preparar).toHaveBeenCalledTimes(1);
    expect((h.preparar.mock.calls[0][0] as File).name).toBe('a.jpg');
    expect(h.info).toHaveBeenCalledWith(expect.stringContaining('2 fotos'), OPCOES_DO_AVISO);
  });
});

describe('foto grande: preparo avisado e escolha antiga que não passa por cima da nova', () => {
  it('enquanto a foto é preparada, aparece "Preparando a foto…" e as duas ações ficam desligadas; ao terminar, a foto entra', async () => {
    let concluir: (f: unknown) => void = () => {};
    h.preparar.mockImplementationOnce(() => new Promise((ok) => { concluir = ok; }));
    renderizar();
    fireEvent.change(campoDaGaleria(), { target: { files: [jpeg('grande.jpg')] } });
    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText('Preparando a foto…')).not.toBeNull());
    expect(screen.getByRole('status')).toHaveTextContent('Preparando a foto…');
    expect(campoDaGaleria()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Tirar a foto no app' })).toBeDisabled();
    expect(estadoDaAba(/Frente/)).toBe('sem_foto');

    await act(async () => { concluir({ url: 'blob:grande', w: 2000, h: 1500, img: document.createElement('img') }); });
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('marcando'));
    expect(screen.queryByText('Preparando a foto…')).toBeNull();
    expect(hrefDaFoto()).toBe('blob:grande');
  });

  it('o aviso de preparo é só da posição que está preparando', async () => {
    h.preparar.mockImplementationOnce(() => new Promise(() => {}));
    renderizar();
    fireEvent.change(campoDaGaleria(), { target: { files: [jpeg()] } });
    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText('Preparando a foto…')).toBeInTheDocument());
    fireEvent.click(aba(/Costas/));
    expect(screen.queryByText('Preparando a foto…')).toBeNull();
    expect(campoDaGaleria()).toBeEnabled();
  });

  it('duas escolhas seguidas na mesma posição: vale a ÚLTIMA, mesmo que a primeira (lenta) termine depois', async () => {
    const revogadas: string[] = [];
    Object.assign(URL, { revokeObjectURL: (u: string) => { revogadas.push(u); } });
    const pendentes: ((f: unknown) => void)[] = [];
    h.preparar.mockReset().mockImplementation(() => new Promise((ok) => { pendentes.push(ok); }));
    renderizar();
    const campo = campoDaGaleria();
    fireEvent.change(campo, { target: { files: [jpeg('grande.jpg')] } });
    await waitFor(() => expect(pendentes).toHaveLength(1));
    // O campo está desligado enquanto prepara; o evento direto simula o toque duplo que passou na frente.
    fireEvent.change(campo, { target: { files: [jpeg('pequena.jpg')] } });
    await waitFor(() => expect(pendentes).toHaveLength(2));

    await act(async () => { pendentes[1]({ url: 'blob:pequena', w: 1600, h: 1200, img: document.createElement('img') }); });
    await waitFor(() => expect(hrefDaFoto()).toBe('blob:pequena'));
    await act(async () => { pendentes[0]({ url: 'blob:grande', w: 2000, h: 1500, img: document.createElement('img') }); });
    expect(hrefDaFoto()).toBe('blob:pequena');
    expect(revogadas).toContain('blob:grande');
    expect(revogadas).not.toContain('blob:pequena');
    expect(screen.queryByText('Preparando a foto…')).toBeNull();
  });
});

describe('foto de nuvem: a leitura do arquivo também é avisada', () => {
  it('enquanto o arquivo é lido, só a posição escolhida mostra "Preparando a foto…" e desliga as ações; a foto entra quando a leitura termina', async () => {
    const f = jpeg('nuvem.jpg');
    let liberar: (b: ArrayBuffer) => void = () => {};
    Object.defineProperty(f, 'arrayBuffer', { value: () => new Promise<ArrayBuffer>((ok) => { liberar = ok; }) });
    renderizar();
    fireEvent.change(campoDaGaleria(), { target: { files: [f] } });
    await waitFor(() => expect(screen.queryByText('Preparando a foto…')).not.toBeNull());
    expect(h.preparar).not.toHaveBeenCalled();
    expect(campoDaGaleria()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Tirar a foto no app' })).toBeDisabled();

    fireEvent.click(aba(/Costas/));
    expect(screen.queryByText('Preparando a foto…')).toBeNull();
    expect(campoDaGaleria()).toBeEnabled();
    fireEvent.click(aba(/Frente/));
    expect(screen.queryByText('Preparando a foto…')).not.toBeNull();

    await act(async () => { liberar(new Uint8Array(JPEG).buffer); });
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('marcando'));
    expect(screen.queryByText('Preparando a foto…')).toBeNull();
    expect(h.preparar).toHaveBeenCalledTimes(1);
  });

  it('a leitura é da posição escolhida: em Costas o aviso aparece em Costas, não em Frente', async () => {
    const f = jpeg('costas.jpg');
    let liberar: (b: ArrayBuffer) => void = () => {};
    Object.defineProperty(f, 'arrayBuffer', { value: () => new Promise<ArrayBuffer>((ok) => { liberar = ok; }) });
    renderizar();
    fireEvent.click(aba(/Costas/));
    fireEvent.change(screen.getByLabelText('Escolher da galeria: Costas'), { target: { files: [f] } });
    await waitFor(() => expect(screen.queryByText('Preparando a foto…')).not.toBeNull());
    expect(screen.getByLabelText('Escolher da galeria: Costas')).toBeDisabled();
    fireEvent.click(aba(/Frente/));
    expect(screen.queryByText('Preparando a foto…')).toBeNull();
    expect(screen.getByLabelText('Escolher da galeria: Frente')).toBeEnabled();
    await act(async () => { liberar(new Uint8Array(JPEG).buffer); });
    await waitFor(() => expect(estadoDaAba(/Costas/)).toBe('marcando'));
    expect(estadoDaAba(/Frente/)).toBe('sem_foto');
  });

  it('com a foto na tela, o botão de trocar também avisa a leitura do arquivo novo (e só na posição dele)', async () => {
    renderizar();
    fireEvent.change(campoDaGaleria(), { target: { files: [jpeg('primeira.jpg')] } });
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('marcando'));
    const f = jpeg('segunda.jpg');
    let liberar: (b: ArrayBuffer) => void = () => {};
    Object.defineProperty(f, 'arrayBuffer', { value: () => new Promise<ArrayBuffer>((ok) => { liberar = ok; }) });
    const area = within(screen.getByTestId('trocar-a-foto'));
    fireEvent.change(area.getByLabelText('Escolher da galeria: Frente'), { target: { files: [f] } });
    await waitFor(() => expect(area.queryByText('Preparando a foto…')).not.toBeNull());
    expect(area.getByLabelText('Escolher da galeria: Frente')).toBeDisabled();
    expect(area.getByRole('button', { name: 'Tirar a foto no app' })).toBeDisabled();
    await act(async () => { liberar(new Uint8Array(JPEG).buffer); });
    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(area.queryByText('Preparando a foto…')).toBeNull());
    expect(area.getByLabelText('Escolher da galeria: Frente')).toBeEnabled();
  });

  it('arquivo recusado depois da leitura: o aviso de preparo some e a posição continua sem foto', async () => {
    renderizar();
    fireEvent.change(campoDaGaleria(), { target: { files: [new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })] } });
    await waitFor(() => expect(h.erro).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Preparando a foto…')).toBeNull();
    expect(campoDaGaleria()).toBeEnabled();
  });
});

describe('a foto não se perde quando o modelo de pose falha', () => {
  it('modelo que demora demais: a foto fica na tela, o painel diz a causa (sem "o modelo não marcou nada") e o Automático volta', async () => {
    h.detectar.mockRejectedValue(new TempoEsgotadoDaPose());
    renderizar();
    fireEvent.change(campoDaGaleria(), { target: { files: [jpeg()] } });
    await waitFor(() => expect(screen.getByTestId('avisos-marcacao')).toBeInTheDocument());
    expect(estadoDaAba(/Frente/)).toBe('marcando');
    expect(hrefDaFoto()).toBe('blob:foto-1');
    const painel = screen.getByTestId('avisos-marcacao');
    expect(painel).toHaveTextContent(MSG_POSE_DEMOROU);
    expect(painel).not.toHaveTextContent('O modelo não marcou nenhuma medida');
    const automatico = screen.getByTitle('Marcar automaticamente as medidas que ainda não têm pontos');
    expect(automatico).toBeEnabled();

    fireEvent.click(automatico);
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(MSG_POSE_DEMOROU));
    expect(automatico).toBeEnabled();
    expect(hrefDaFoto()).toBe('blob:foto-1');
  });

  it('modelo sem internet: a foto fica e o aviso é o de falta de modelo', async () => {
    h.detectar.mockRejectedValue(new Error('offline'));
    renderizar();
    fireEvent.change(campoDaGaleria(), { target: { files: [jpeg()] } });
    await waitFor(() => expect(screen.getByTestId('avisos-marcacao')).toHaveTextContent('talvez sem internet'));
    expect(estadoDaAba(/Frente/)).toBe('marcando');
    expect(screen.getByTestId('avisos-marcacao')).not.toHaveTextContent('O modelo não marcou nenhuma medida');
  });

  it('modelo que roda e não acha corpo: a frase "O modelo não marcou nenhuma medida" continua, porque ele rodou', async () => {
    renderizar();
    fireEvent.change(campoDaGaleria(), { target: { files: [jpeg()] } });
    await waitFor(() => expect(screen.getByTestId('avisos-marcacao')).toHaveTextContent('O modelo não marcou nenhuma medida nesta foto.'));
  });
});

describe('câmera negada: o plano B é a galeria, dentro do próprio diálogo', () => {
  const negar = (nome: string) => Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: () => Promise.reject(Object.assign(new Error('x'), { name: nome })) } });

  it('permissão negada: o diálogo diz a causa, oferece a galeria, e a foto escolhida vai para a posição e segue a sequência', async () => {
    negar('NotAllowedError');
    renderizar();
    fireEvent.click(screen.getByRole('button', { name: 'Tirar a foto no app' }));
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByText('Posição 1 de 4: Frente')).toBeInTheDocument();
    await waitFor(() => expect(within(dialogo).queryByText(mensagemDaCamera({ name: 'NotAllowedError' }))).not.toBeNull());
    const campo = within(dialogo).getByLabelText('Escolher da galeria: Frente');

    fireEvent.change(campo, { target: { files: [jpeg('da-galeria.jpg')] } });
    // Com o diálogo da câmera aberto, a página atrás fica escondida para leitores de tela: a aba só é achada com `hidden`.
    await waitFor(() => expect(screen.getByRole('tab', { name: /Frente/, hidden: true }).getAttribute('data-estado')).toBe('marcando'));
    expect((h.preparar.mock.calls[0][0] as File).name).toBe('da-galeria.jpg');
    expect(await within(screen.getByRole('dialog')).findByText('Posição 2 de 4: Perfil direito')).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByLabelText('Escolher da galeria: Perfil direito')).toBeInTheDocument();
  });

  const abrirDialogo = async () => {
    renderizar();
    fireEvent.click(screen.getByRole('button', { name: 'Tirar a foto no app' }));
    const dialogo = await screen.findByRole('dialog');
    const campo = await within(dialogo).findByLabelText('Escolher da galeria: Frente');
    return { dialogo, campo };
  };
  const abaPorTras = (nome: RegExp) => screen.getByRole('tab', { name: nome, hidden: true }).getAttribute('data-estado');

  it('foto da galeria que passa na escolha mas não abre: avisa a causa, fica na mesma posição, NÃO diz "guardada." e a posição segue sem foto', async () => {
    negar('NotAllowedError');
    const { dialogo, campo } = await abrirDialogo();
    h.preparar.mockRejectedValueOnce(new Error('imagem ilegível'));
    fireEvent.change(campo, { target: { files: [jpeg('quebrada.jpg')] } });
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('ilegivel'), OPCOES_DO_AVISO));
    expect(String(h.erro.mock.lastCall?.[0])).not.toContain('Tirar a foto');
    expect(within(screen.getByRole('dialog')).getByText('Posição 1 de 4: Frente')).toBeInTheDocument();
    expect(within(dialogo).queryByText(/guardada/)).toBeNull();
    expect(abaPorTras(/Frente/)).toBe('sem_foto');
    expect(within(dialogo).queryByText('Preparando a foto…')).toBeNull();
    expect((within(dialogo).getByLabelText('Escolher da galeria: Frente') as HTMLInputElement).disabled).toBe(false);
  });

  it('HEIC que não abre dentro da câmera: a frase diz o formato mas não manda "usar Tirar a foto" (o botão da câmera é o que falhou) e a sequência não anda', async () => {
    negar('NotFoundError');
    const { dialogo, campo } = await abrirDialogo();
    h.preparar.mockRejectedValueOnce(new Error('imagem ilegível'));
    fireEvent.change(campo, { target: { files: [new File([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 104, 101, 105, 99, 0, 0, 0, 0])], 'IMG_1.HEIC', { type: 'image/heic' })] } });
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('heic'), OPCOES_DO_AVISO));
    expect(String(h.erro.mock.lastCall?.[0])).not.toContain('Tirar a foto');
    expect(within(dialogo).queryByText(/guardada/)).toBeNull();
    expect(within(screen.getByRole('dialog')).getByText('Posição 1 de 4: Frente')).toBeInTheDocument();
  });

  it('depois de uma foto que não abriu, uma boa na mesma posição entra, diz "Frente guardada." e segue para a próxima', async () => {
    negar('NotAllowedError');
    const { dialogo, campo } = await abrirDialogo();
    h.preparar.mockRejectedValueOnce(new Error('imagem ilegível'));
    fireEvent.change(campo, { target: { files: [jpeg('quebrada.jpg')] } });
    await waitFor(() => expect(h.erro).toHaveBeenCalledTimes(1));
    fireEvent.change(within(dialogo).getByLabelText('Escolher da galeria: Frente'), { target: { files: [jpeg('boa.jpg')] } });
    expect(await within(screen.getByRole('dialog')).findByText('Posição 2 de 4: Perfil direito')).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByText('Frente guardada.')).toBeInTheDocument();
    expect(abaPorTras(/Frente/)).toBe('marcando');
  });

  it('foto da galeria quase toda lisa (JPEG danificado que abre cinza) é recusada: aviso de foto danificada, a sequência não anda e a posição segue sem foto', async () => {
    negar('NotAllowedError');
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: () => {}, getImageData: () => ({ data: new Uint8ClampedArray(32 * 64 * 4).fill(128) }) } as unknown as CanvasRenderingContext2D);
    const { dialogo, campo } = await abrirDialogo();
    fireEvent.change(campo, { target: { files: [jpeg('cinza.jpg')] } });
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('danificada'), OPCOES_DO_AVISO));
    expect(within(dialogo).queryByText(/guardada/)).toBeNull();
    expect(within(screen.getByRole('dialog')).getByText('Posição 1 de 4: Frente')).toBeInTheDocument();
    expect(abaPorTras(/Frente/)).toBe('sem_foto');
  });

  it('durante o preparo da foto o diálogo diz "Preparando a foto…" e desliga a galeria; só ao terminar segue para a próxima posição', async () => {
    negar('NotAllowedError');
    const { dialogo, campo } = await abrirDialogo();
    let abrir: (f: unknown) => void = () => {};
    h.preparar.mockImplementationOnce(() => new Promise((ok) => { abrir = ok; }));
    fireEvent.change(campo, { target: { files: [jpeg('lenta.jpg')] } });
    await waitFor(() => expect(within(dialogo).queryByText('Preparando a foto…')).not.toBeNull());
    expect((within(dialogo).getByLabelText('Escolher da galeria: Frente') as HTMLInputElement).disabled).toBe(true);
    expect(within(dialogo).getByText('Posição 1 de 4: Frente')).toBeInTheDocument();
    expect(within(dialogo).queryByText(/guardada/)).toBeNull();
    await act(async () => { abrir({ url: 'blob:lenta', w: 1000, h: 1500, img: document.createElement('img') }); });
    expect(await within(screen.getByRole('dialog')).findByText('Posição 2 de 4: Perfil direito')).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).queryByText('Preparando a foto…')).toBeNull();
    expect(within(screen.getByRole('dialog')).getByText('Frente guardada.')).toBeInTheDocument();
  });

  it('fechar a câmera enquanto a foto é preparada: a foto entra na posição e a câmera não reabre para a próxima', async () => {
    negar('NotAllowedError');
    const { dialogo, campo } = await abrirDialogo();
    let abrir: (f: unknown) => void = () => {};
    h.preparar.mockImplementationOnce(() => new Promise((ok) => { abrir = ok; }));
    fireEvent.change(campo, { target: { files: [jpeg('lenta.jpg')] } });
    await waitFor(() => expect(within(dialogo).queryByText('Preparando a foto…')).not.toBeNull());
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Terminar as fotos' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await act(async () => { abrir({ url: 'blob:lenta', w: 1000, h: 1500, img: document.createElement('img') }); });
    await act(async () => { await new Promise((ok) => setTimeout(ok, 40)); });
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('marcando'));
    expect(h.erro).not.toHaveBeenCalled();
  });

  it('o plano B respeita a mesma validação: PDF dentro da câmera é recusado e a posição não muda', async () => {
    negar('NotFoundError');
    renderizar();
    fireEvent.click(screen.getByRole('button', { name: 'Tirar a foto no app' }));
    const dialogo = await screen.findByRole('dialog');
    const entrada = await within(dialogo).findByLabelText('Escolher da galeria: Frente');
    fireEvent.change(entrada, { target: { files: [new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })] } });
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(mensagemDaRecusa('nao_e_imagem'), OPCOES_DO_AVISO));
    expect(h.preparar).not.toHaveBeenCalled();
    expect(within(dialogo).getByText('Posição 1 de 4: Frente')).toBeInTheDocument();
  });
});
