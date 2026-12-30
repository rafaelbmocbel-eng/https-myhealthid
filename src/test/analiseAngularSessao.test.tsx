import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { criarBancoFalso, type BancoFalso } from './helpers/bancoFalso';
import type { Landmark } from '@/lib/angular/pose';
import { silhuetaDaMascara, type Silhueta } from '@/lib/angular/silhueta';
import { espelhar, silhuetaDePerfil } from './helpers/corpoDePerfil';

const h = vi.hoisted(() => ({
  banco: null as unknown as BancoFalso,
  sucesso: vi.fn(),
  erro: vi.fn(),
  aviso: vi.fn(),
  info: vi.fn(),
  detectar: vi.fn(),
  preparar: vi.fn(),
  gerarSessao: vi.fn(),
  gerarPosicao: vi.fn(),
  entregar: vi.fn(),
  corpo: null as null | Landmark[],
  silhueta: null as null | Silhueta,
  limites: [] as number[],
  perderRespostaDoInsert: false,
  rlsBloqueiaUpdate: false,
  upload: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (t: string) => {
      const q = h.banco.from(t) as { limit: (n: number) => unknown; insert: (p: unknown) => unknown; update: (p: unknown) => unknown; then: PromiseLike<unknown>['then'] };
      const original = q.limit.bind(q);
      q.limit = (n: number) => { h.limites.push(n); return original(n); };
      // O banco falso não tem chave primária nem RLS: aqui o insert repetido dá 23505 e o insert pode gravar e perder a resposta.
      const inserir = q.insert.bind(q);
      q.insert = (p: unknown) => {
        inserir(p);
        const executar = q.then.bind(q);
        q.then = ((ok: never, falha: never) => {
          const linhas = (h.banco.tabelas[t] ?? []) as { id?: string }[];
          const id = (p as { id?: string }).id;
          if (id && linhas.some((l) => l.id === id)) {
            h.banco.operacoes.push({ tabela: t, tipo: 'insert', payload: p, filtros: [] });
            return Promise.resolve({ data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "notas_prontuario_pkey"' } }).then(ok, falha);
          }
          const perderResposta = (r: unknown) => {
            if (!h.perderRespostaDoInsert) return r;
            h.perderRespostaDoInsert = false;
            return { data: null, error: { message: 'Failed to fetch' } };
          };
          return executar(perderResposta as never).then(ok, falha);
        }) as typeof q.then;
        return q;
      };
      const atualizar = q.update.bind(q);
      q.update = (p: unknown) => {
        atualizar(p);
        if (h.rlsBloqueiaUpdate) {
          q.then = ((ok: never, falha: never) => {
            h.banco.operacoes.push({ tabela: t, tipo: 'update', payload: p, filtros: [] });
            return Promise.resolve({ data: [], error: null }).then(ok, falha);
          }) as typeof q.then;
        }
        return q;
      };
      return q;
    },
    rpc: (n: string, a?: Record<string, unknown>) => h.banco.rpc(n, a),
    storage: { from: (bucket: string) => ({ upload: (...a: unknown[]) => h.upload(bucket, ...a) }) },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'prof-1' }, profile: { nome: 'Rafael', sobrenome: 'Lima', crefito: '1234-F' } }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/hooks/useProntuarioSeguranca', () => {
  const lista = [{ id: 'p1', nome: 'Mateus', sobrenome: 'Souza', idade: 9 }, { id: 'p2', nome: 'Ana', sobrenome: 'Lima' }];
  return {
    usePacientesLista: () => ({ data: lista }),
    usePacienteDosagem: (id: string | null) => ({ data: lista.find((p) => p.id === id) }),
  };
});
vi.mock('@/components/paciente/PacienteSelect', () => ({
  PacienteSelect: ({ pacientes, value, onValueChange }: { pacientes: { id: string; nome: string }[]; value: string; onValueChange: (v: string) => void }) => (
    <select aria-label="Paciente" value={value} onChange={(e) => onValueChange(e.target.value)}>
      <option value="">Nenhum</option>
      {pacientes.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
    </select>
  ),
}));
vi.mock('@/components/angular/MarchaVideo', () => ({ default: () => null }));
vi.mock('@/components/angular/PontoAPontoVideo', () => ({ default: () => null }));
vi.mock('@/components/angular/ExportarSocialDialog', () => ({ default: () => null }));
vi.mock('@/components/angular/CameraNivel', () => ({
  default: (p: { posicao?: string; instrucao?: string; progresso?: string; ultima?: string; onCapturar: (f: File, i: number | null) => void; onPular?: () => void; onFechar: () => void }) => (
    <div role="dialog" aria-label="Câmera falsa">
      <p data-testid="camera-titulo">{p.progresso ?? 'avulsa'}: {p.posicao}</p>
      <p data-testid="camera-instrucao">{p.instrucao}</p>
      {p.ultima && <p data-testid="camera-ultima">{p.ultima}</p>}
      <button type="button" onClick={() => p.onCapturar(new File(['x'], 'c.jpg', { type: 'image/jpeg' }), 2)}>Capturar</button>
      {p.onPular && <button type="button" onClick={p.onPular}>Pular na câmera</button>}
      <button type="button" onClick={p.onFechar}>Fechar a câmera</button>
    </div>
  ),
}));
vi.mock('@/lib/angular/detector', () => ({
  detectarPose: (...a: unknown[]) => h.detectar(...a),
  detectarPoseComSilhueta: async (...a: unknown[]) => ({ landmarks: await h.detectar(...a), silhueta: h.silhueta }),
}));
vi.mock('@/lib/angular/fotoSessao', async (original) => ({ ...(await original<typeof import('@/lib/angular/fotoSessao')>()), prepararFoto: (...a: unknown[]) => h.preparar(...a) }));
vi.mock('sonner', () => ({ toast: { success: h.sucesso, error: h.erro, warning: h.aviso, info: h.info } }));
vi.mock('@/lib/pdf/entrega', async (original) => ({ ...(await original<typeof import('@/lib/pdf/entrega')>()), entregarPdf: (...a: unknown[]) => h.entregar(...a) }));
vi.mock('@/lib/angular/relatorioSessao', async (original) => ({ ...(await original<typeof import('@/lib/angular/relatorioSessao')>()), gerarRelatorioSessao: (...a: unknown[]) => h.gerarSessao(...a) }));
vi.mock('@/lib/angular/relatorio', async (original) => ({ ...(await original<typeof import('@/lib/angular/relatorio')>()), gerarRelatorioAngular: (...a: unknown[]) => h.gerarPosicao(...a) }));

import AnaliseAngular from '@/pages/AnaliseAngular';
import { LIMITE_DO_HISTORICO } from '@/hooks/useSessaoDoPaciente';
import { VERSAO_DOS_PONTOS } from '@/lib/angular/tiposSessao';

// ---------------------------------------------------------------------------
// Corpos de teste (pontos do modelo em 0 a 1, com a foto falsa de 1000 x 1500 px). Valores escolhidos para dar contas fáceis à mão.
// ---------------------------------------------------------------------------

const L = (x: number, y: number, visibility = 0.9): Landmark => ({ x, y, visibility });
const base = (): Landmark[] => Array.from({ length: 33 }, () => L(0.5, 0.5));

// De frente o lado direito do paciente aparece à ESQUERDA da imagem. Ombro D em (400, 450) px e E em (600, 480): 30 px em 200 px = 8,5°, direito mais alto.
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

// O modelo trocou direito e esquerdo em todos os pares: o ombro e o quadril "direitos" (12 e 24) caíram à direita da imagem.
const corpoFrenteTrocado = (): Landmark[] => {
  const lm = corpoFrente();
  for (const [e, d] of [[7, 8], [11, 12], [13, 14], [15, 16], [23, 24], [25, 26], [27, 28]]) [lm[e], lm[d]] = [lm[d], lm[e]];
  return lm;
};

// Só o lado fotografado aparece (visibilidade alta); o outro lado do corpo fica atrás.
const corpoPerfil = (lado: 'D' | 'E'): Landmark[] => {
  const lm: Landmark[] = base().map((p) => ({ ...p, visibility: 0.1 }));
  const i = lado === 'D' ? { orelha: 8, ombro: 12, cotovelo: 14, punho: 16, quadril: 24, joelho: 26, tornozelo: 28 } : { orelha: 7, ombro: 11, cotovelo: 13, punho: 15, quadril: 23, joelho: 25, tornozelo: 27 };
  const olhaPara = lado === 'D' ? 1 : -1;
  lm[0] = L(0.5 + 0.04 * olhaPara, 0.12);
  lm[i.orelha] = L(0.5, 0.1); lm[i.ombro] = L(0.5, 0.3); lm[i.cotovelo] = L(0.52, 0.45); lm[i.punho] = L(0.55, 0.6);
  lm[i.quadril] = L(0.5, 0.55); lm[i.joelho] = L(0.52, 0.73); lm[i.tornozelo] = L(0.5, 0.92);
  return lm;
};

// O mesmo perfil, agora com o calcanhar atrás e a ponta do pé à frente de quem olha (30 e 32 no direito, 29 e 31 no esquerdo).
const corpoPerfilComPes = (lado: 'D' | 'E'): Landmark[] => {
  const lm = corpoPerfil(lado);
  const olhaPara = lado === 'D' ? 1 : -1;
  lm[lado === 'D' ? 30 : 29] = L(0.5 - 0.03 * olhaPara, 0.96);
  lm[lado === 'D' ? 32 : 31] = L(0.5 + 0.12 * olhaPara, 0.96);
  return lm;
};

// ---------------------------------------------------------------------------
// Ajuda
// ---------------------------------------------------------------------------

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
Element.prototype.scrollIntoView = vi.fn();
// O jsdom não tem as URLs de objeto: a tela as revoga ao trocar de foto e ao sair.
Object.assign(URL, { createObjectURL: () => 'blob:teste', revokeObjectURL: () => {} });

const ctxFalso = () => new Proxy({ measureText: () => ({ width: 10 }) } as Record<string, unknown>, { get: (t, p: string) => (p in t ? t[p] : () => undefined), set: () => true });

// Troca o paciente da URL sem passar pelo seletor (como o botão voltar do navegador).
function IrParaOutroPaciente() {
  const navegar = useNavigate();
  return <button type="button" onClick={() => navegar('/analise-angular?paciente=p2', { replace: true })}>mudar a URL para p2</button>;
}

function renderizar(paciente = '', notas: Record<string, unknown>[] = []) {
  h.banco = criarBancoFalso({ notas_prontuario: notas as never });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }} initialEntries={[`/analise-angular${paciente ? `?paciente=${paciente}` : ''}`]}><AnaliseAngular /><IrParaOutroPaciente /></MemoryRouter>
    </QueryClientProvider>,
  );
}

const arquivo = () => new File(['x'], 'foto.jpg', { type: 'image/jpeg' });
const aba = (nome: RegExp) => screen.getByRole('tab', { name: nome });
const estadoDaAba = (nome: RegExp) => aba(nome).getAttribute('data-estado');
const notasGravadas = () => (h.banco.tabelas.notas_prontuario ?? []) as Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
const operacoes = (tipo: string) => h.banco.operacoes.filter((o) => o.tabela === 'notas_prontuario' && o.tipo === tipo);

/** Escolhe a foto da posição que está na tela (ainda sem foto) e espera o modelo terminar de sugerir. */
async function carregarFoto(corpo: Landmark[] | null = corpoFrente()) {
  h.corpo = corpo;
  const antes = h.preparar.mock.calls.length;
  fireEvent.change(screen.getByLabelText(/Escolher da galeria:/), { target: { files: [arquivo()] } });
  await waitFor(() => expect(h.preparar.mock.calls.length).toBe(antes + 1));
  await waitFor(() => expect(screen.getByTestId('avisos-marcacao')).toBeInTheDocument());
}

const entradaTrocarFoto = () => screen.getByLabelText(/Escolher da galeria:/) as HTMLInputElement;
const textoDaLista = () => screen.getByText('Resultado', { selector: 'p' }).closest('div')!.textContent ?? '';

// Gestos: o jsdom não tem PointerEvent, DOMPoint nem a matriz do SVG. A conta é a identidade: o clique cai no ponto da foto de mesmo (x, y).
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
const svgDaFoto = () => document.querySelector('svg[viewBox="0 0 1000 1500"]') as SVGSVGElement;
const tocar = (x: number, y: number) => {
  fireEvent.pointerDown(svgDaFoto(), { clientX: x, clientY: y, pointerId: 1 });
  fireEvent.pointerUp(svgDaFoto(), { clientX: x, clientY: y, pointerId: 1 });
};
// A lista vai da cabeça aos pés e a ferramenta ativa de início é a primeira dela (a cabeça): quem marca os ombros à mão escolhe a ferramenta antes.
const escolherFerramenta = (nome: string) =>
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Ferramentas de medida' })).getByRole('button', { name: nome }));

// Arrasta o primeiro ponto da cabeça, o lóbulo da orelha direita (como o dedo do profissional): a posição deixa de estar salva.
function arrastarUmPonto() {
  const ponto = svgDaFoto().querySelector('[data-ponto="cabeca:0"]')!;
  fireEvent.pointerDown(ponto, { clientX: 410, clientY: 460, pointerId: 1 });
  fireEvent.pointerMove(svgDaFoto(), { clientX: 450, clientY: 470, pointerId: 1 });
  fireEvent.pointerUp(svgDaFoto(), { clientX: 450, clientY: 470, pointerId: 1 });
}

// Segura toda escrita no banco até liberar() (rede lenta): dá tempo de mexer na tela com o salvamento em voo.
function segurarEscrita() {
  let liberar: () => void = () => {};
  const portao = new Promise<void>((ok) => { liberar = ok; });
  let preso = false;
  h.banco.antesDeEscrever(async () => { preso = true; await portao; });
  return { liberar: () => liberar(), estaPreso: () => preso };
}

const apagarNota = async (id: string) => {
  await (h.banco.from('notas_prontuario') as unknown as { delete: () => { eq: (c: string, v: string) => PromiseLike<unknown> } }).delete().eq('id', id);
};
const idsDosInserts = () => operacoes('insert').map((o) => (o.payload as { id: string }).id);
const fecharAPagina = () => { const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); return ev.defaultPrevented; };

async function salvarUmaVez() {
  fireEvent.click(screen.getByTestId('salvar-posicao'));
  await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('salva'));
  return notasGravadas()[0].id as string;
}

async function comecarNovaSessao() {
  fireEvent.click(screen.getByRole('button', { name: /Resumo da sessão/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Começar uma nova sessão' }));
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Começar nova sessão' }));
  await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('sem_foto'));
}

beforeEach(() => {
  h.sucesso.mockReset(); h.erro.mockReset(); h.aviso.mockReset(); h.info.mockReset(); h.entregar.mockReset(); h.limites = []; h.perderRespostaDoInsert = false; h.rlsBloqueiaUpdate = false;
  h.corpo = corpoFrente();
  h.silhueta = null;
  h.upload.mockReset().mockResolvedValue({ error: null });
  let n = 0;
  h.preparar.mockReset().mockImplementation(async () => ({ url: `blob:foto-${++n}`, w: 1000, h: 1500, img: document.createElement('img') }));
  h.detectar.mockReset().mockImplementation(async () => h.corpo);
  h.gerarSessao.mockReset().mockResolvedValue({ blob: new Blob(['pdf']), nome: 'Analise_angular_sessao_MATEUS.pdf' });
  h.gerarPosicao.mockReset().mockResolvedValue({ blob: new Blob(['pdf']), nome: 'Analise_angular_MATEUS.pdf' });
  localStorage.clear();
  // O jsdom não desenha: sem contexto, a foto marcada para o PDF fica de fora (os testes de PDF com foto trocam isto).
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

// ---------------------------------------------------------------------------
// Testes
// ---------------------------------------------------------------------------

describe('sessão com várias posições', () => {
  it('abre com as quatro posições, a instrução certa em cada uma e nada marcado', () => {
    renderizar();
    for (const nome of [/Frente/, /Perfil direito/, /Perfil esquerdo/, /Costas/]) expect(estadoDaAba(nome)).toBe('sem_foto');
    expect(screen.getByTestId('progresso-sessao')).toHaveTextContent('0 de 4 posições');
    expect(screen.getByTestId('instrucao-posicao')).toHaveTextContent('Peça para ficar de frente para a câmera');
    fireEvent.click(aba(/Perfil direito/));
    expect(screen.getByTestId('instrucao-posicao')).toHaveTextContent('Peça para ficar de perfil, com o lado direito voltado para a câmera.');
    fireEvent.click(aba(/Perfil esquerdo/));
    expect(screen.getByTestId('instrucao-posicao')).toHaveTextContent('Peça para ficar de perfil, com o lado esquerdo voltado para a câmera.');
    fireEvent.click(aba(/Costas/));
    expect(screen.getByTestId('instrucao-posicao')).toHaveTextContent('Peça para ficar de costas para a câmera');
  });

  it('Automático no perfil sem cotovelo e punho visíveis: o ângulo craniovertebral (só a orelha) NÃO fica como ferramenta ativa e nada entra em modo de marcar', async () => {
    renderizar();
    fireEvent.click(aba(/Perfil direito/));
    const corpo = corpoPerfil('D');
    corpo[14] = { ...corpo[14], visibility: 0.1 };
    corpo[16] = { ...corpo[16], visibility: 0.1 };
    await carregarFoto(corpo);
    const coluna = within(screen.getByRole('navigation', { name: 'Ferramentas de medida' }));
    expect(coluna.getByRole('button', { name: 'Ângulo craniovertebral' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByTestId('aviso-marcando')).toBeNull();
    expect(coluna.getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
  });

  it('duas posições preenchidas: trocar de aba não perde nada e não roda a marcação automática de novo', async () => {
    renderizar();
    await carregarFoto(corpoFrente());
    expect(h.detectar).toHaveBeenCalledTimes(1);
    expect(textoDaLista()).toContain('Linha dos ombros: 8,5° com a horizontal, lado direito mais alto.');
    expect(estadoDaAba(/Frente/)).toBe('marcando');

    fireEvent.click(aba(/Perfil direito/));
    await carregarFoto(corpoPerfil('D'));
    expect(h.detectar).toHaveBeenCalledTimes(2);
    expect(estadoDaAba(/Perfil direito/)).toBe('marcando');
    expect(screen.getByTestId('progresso-sessao')).toHaveTextContent('2 de 4 posições');

    fireEvent.click(aba(/Frente/));
    expect(textoDaLista()).toContain('Linha dos ombros: 8,5° com a horizontal, lado direito mais alto.');
    fireEvent.click(aba(/Perfil direito/));
    fireEvent.click(aba(/Frente/));
    fireEvent.click(aba(/Costas/));
    expect(estadoDaAba(/Costas/)).toBe('sem_foto');
    expect(h.detectar).toHaveBeenCalledTimes(2);
    expect(estadoDaAba(/Frente/)).toBe('marcando');
    expect(estadoDaAba(/Perfil direito/)).toBe('marcando');
  });

  it('a foto de cada posição é reduzida ao carregar (o arquivo vai para o preparador de fotos)', async () => {
    renderizar();
    await carregarFoto();
    expect(h.preparar).toHaveBeenCalledTimes(1);
    expect((h.preparar.mock.calls[0][0] as File).name).toBe('foto.jpg');
  });

  it('trocar a foto de uma posição com pontos pede confirmação: cancelar mantém tudo, confirmar troca só essa posição', async () => {
    const revogar = vi.spyOn(URL, 'revokeObjectURL');
    renderizar();
    await carregarFoto();
    fireEvent.click(aba(/Perfil direito/));
    await carregarFoto(corpoPerfil('D'));
    fireEvent.click(aba(/Frente/));

    // A foto nova é aberta ANTES da pergunta: foto que não abre não apaga nada nem pergunta à toa.
    fireEvent.change(entradaTrocarFoto(), { target: { files: [arquivo()] } });
    const pergunta = await screen.findByRole('alertdialog');
    expect(within(pergunta).getByText('Trocar a foto desta posição?')).toBeInTheDocument();
    expect(h.preparar).toHaveBeenCalledTimes(3);
    expect(document.querySelector('image')?.getAttribute('href')).toBe('blob:foto-1');
    fireEvent.click(within(pergunta).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(h.preparar).toHaveBeenCalledTimes(3);
    expect(revogar).toHaveBeenCalledWith('blob:foto-3');
    expect(document.querySelector('image')?.getAttribute('href')).toBe('blob:foto-1');
    expect(textoDaLista()).toContain('Linha dos ombros');

    fireEvent.change(entradaTrocarFoto(), { target: { files: [arquivo()] } });
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Trocar a foto' }));
    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(4));
    await waitFor(() => expect(document.querySelector('image')?.getAttribute('href')).toBe('blob:foto-4'));
    expect(revogar).not.toHaveBeenCalledWith('blob:foto-4');
    expect(estadoDaAba(/Perfil direito/)).toBe('marcando');
  });

  it('trocar por uma foto que não abre, numa posição com pontos, avisa a causa, não pergunta nada e mantém foto e pontos', async () => {
    renderizar();
    await carregarFoto();
    h.preparar.mockRejectedValueOnce(new Error('imagem ilegível'));
    fireEvent.change(entradaTrocarFoto(), { target: { files: [arquivo()] } });
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith(expect.stringContaining('Não consegui abrir essa imagem.'), expect.anything()));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(textoDaLista()).toContain('Linha dos ombros');
    expect(document.querySelector('image')?.getAttribute('href')).toBe('blob:foto-1');
  });

  it('trocar a foto de uma posição sem pontos não pergunta nada', async () => {
    renderizar();
    await carregarFoto(null);
    h.corpo = corpoFrente();
    fireEvent.change(entradaTrocarFoto(), { target: { files: [arquivo()] } });
    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('pular a posição leva à próxima sem foto e, ao pular todas, abre o resumo', async () => {
    renderizar();
    fireEvent.click(screen.getByTestId('pular-posicao'));
    expect(estadoDaAba(/Frente/)).toBe('pulada');
    expect(aba(/Perfil direito/)).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByTestId('pular-posicao'));
    fireEvent.click(screen.getByTestId('pular-posicao'));
    expect(aba(/Costas/)).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByTestId('pular-posicao'));
    expect(screen.getByTestId('resumo-sessao')).toBeInTheDocument();
    expect(estadoDaAba(/Costas/)).toBe('pulada');
  });
});

describe('ferramentas livres na coluna de ícones', () => {
  it('ângulo livre, compasso, reta, Cobb e régua vêm primeiro (não ficam escondidos depois de dezenas de medidas de postura)', async () => {
    renderizar('p1');
    await carregarFoto();
    const coluna = within(screen.getByRole('navigation', { name: 'Ferramentas de medida' }));
    const nomes = coluna.getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(nomes.slice(0, 6)).toEqual([
      'Ângulo livre (3 pontos)', 'Compasso (vértice e dois braços)', 'Compasso com referência', 'Ângulo de uma reta', 'Ângulo entre retas (tipo Cobb)', 'Régua (distância)',
    ]);
    expect(nomes.length).toBeGreaterThan(20);
    expect(within(screen.getByRole('group', { name: 'Ferramentas' })).getAllByRole('button')).toHaveLength(6);
  });

  it('tocar em "Ângulo entre retas (tipo Cobb)" ativa a ferramenta e mostra a instrução dela', async () => {
    renderizar('p1');
    await carregarFoto();
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Ferramentas de medida' })).getByRole('button', { name: 'Ângulo entre retas (tipo Cobb)' }));
    expect(screen.getByText(/Ferramenta ativa:/).closest('p')!.textContent).toContain('Ângulo entre retas (tipo Cobb)');
    expect(screen.getByText(/Marque as duas retas/)).toBeInTheDocument();
  });
});

describe('marcação automática', () => {
  it('mostra o que o modelo achou: quantas medidas marcou e as que não conseguiu, com o motivo', async () => {
    const corpo = corpoFrente();
    corpo[14] = L(0.35, 0.45, 0.1);
    renderizar();
    await carregarFoto(corpo);
    const painel = screen.getByTestId('avisos-marcacao');
    expect(painel).toHaveTextContent(/Marquei \d+ medida\(s\) com o modelo de pose/);
    expect(painel).toHaveTextContent('Não marquei:');
    expect(painel).toHaveTextContent('Alinhamento do braço direito: não achei o cotovelo direito');
    expect(painel).toHaveTextContent('Desnível dos cotovelos: não achei o cotovelo direito');
  });

  it('no perfil o modelo marca o quadril e o joelho; sem os pés na foto, o tornozelo vai para o painel "Não marquei" com o motivo', async () => {
    renderizar();
    fireEvent.click(aba(/Perfil direito/));
    await carregarFoto(corpoPerfil('D'));
    const painel = screen.getByTestId('avisos-marcacao');
    expect(painel).toHaveTextContent('Ângulo do tornozelo (perna × pé): não achei o calcanhar direito e o pé direito');
    expect(painel).not.toHaveTextContent('Ângulo do quadril (tronco × coxa): não achei');
    expect(painel).not.toHaveTextContent('Ângulo do joelho: não achei');
  });

  it('com os pés na foto, o tornozelo também vem marcado e sai do painel "Não marquei"', async () => {
    renderizar();
    fireEvent.click(aba(/Perfil esquerdo/));
    await carregarFoto(corpoPerfilComPes('E'));
    expect(screen.getByTestId('avisos-marcacao')).not.toHaveTextContent('Ângulo do tornozelo (perna × pé): não achei');
    expect(screen.getByTestId('avisos-marcacao')).not.toHaveTextContent('Ângulo do tornozelo (perna × pé): o calcanhar');
    expect(textoDaLista()).toContain('Ângulo do tornozelo (perna × pé)');
    expect(textoDaLista()).toContain('Ângulo do quadril (ombro–quadril–joelho)');
  });

  it('sem corpo na foto, avisa na tela e não marca nada', async () => {
    renderizar();
    await carregarFoto(null);
    expect(screen.getByTestId('avisos-marcacao')).toHaveTextContent('Não achei o corpo na foto. Marque os pontos à mão.');
    expect(screen.getByTestId('avisos-marcacao')).toHaveTextContent('O modelo não marcou nenhuma medida nesta foto.');
    expect(textoDaLista()).toContain('Complete uma medida para ver o resultado.');
  });

  it('se o modelo falhar (sem internet), a foto fica na tela com o aviso e a marcação à mão', async () => {
    renderizar();
    h.detectar.mockRejectedValue(new Error('offline'));
    await carregarFoto();
    expect(screen.getByTestId('avisos-marcacao')).toHaveTextContent(/Não consegui carregar a marcação automática agora/);
    expect(estadoDaAba(/Frente/)).toBe('marcando');
  });

  it('direito e esquerdo trocados pelo modelo: avisa e o botão "Inverter D/E" refaz as medidas com os lados certos', async () => {
    renderizar();
    await carregarFoto(corpoFrenteTrocado());
    expect(screen.getByTestId('avisos-marcacao')).toHaveTextContent('O modelo pode ter trocado direito e esquerdo');
    expect(textoDaLista()).toContain('lado esquerdo mais alto');
    fireEvent.click(screen.getByRole('button', { name: 'Inverter D/E' }));
    await waitFor(() => expect(textoDaLista()).toContain('lado direito mais alto'));
    expect(screen.getByTestId('avisos-marcacao')).not.toHaveTextContent('O modelo pode ter trocado direito e esquerdo');
    expect(screen.getByRole('button', { name: 'Desfazer a inversão D/E' })).toBeInTheDocument();
    expect(h.detectar).toHaveBeenCalledTimes(1);
  });

  it('perfil: usa o lado da posição e avisa "confira o lado" quando o outro lado aparece melhor', async () => {
    renderizar();
    fireEvent.click(aba(/Perfil direito/));
    const lm = corpoPerfil('D');
    for (const i of [11, 13, 15, 23, 25, 27]) lm[i] = L(0.5, 0.5, 0.95);
    for (const i of [12, 14, 16, 24, 26, 28]) lm[i] = { ...lm[i], visibility: 0.3 };
    await carregarFoto(lm);
    expect(screen.getByTestId('avisos-marcacao')).toHaveTextContent('Confira o lado: nesta foto de perfil direito o modelo enxergou melhor o lado esquerdo do corpo.');
  });

  it('se o profissional já marcou uma medida enquanto o modelo trabalhava, a sugestão da foto recém-carregada não a sobrescreve', async () => {
    prepararGestos();
    renderizar();
    let liberar: (lm: Landmark[]) => void = () => {};
    h.detectar.mockImplementation(() => new Promise<Landmark[]>((ok) => { liberar = ok; }));
    fireEvent.change(screen.getByLabelText(/Escolher da galeria:/), { target: { files: [arquivo()] } });
    await waitFor(() => expect(h.detectar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(svgDaFoto()).not.toBeNull());
    escolherFerramenta('Desnível dos ombros');
    tocar(100, 100);
    tocar(300, 100);
    expect(textoDaLista()).toContain('Linha dos ombros nivelada (0,0°).');
    liberar(corpoFrente());
    await waitFor(() => expect(textoDaLista()).toContain('Linha dos quadris'));
    expect(textoDaLista()).toContain('Linha dos ombros nivelada (0,0°).');
    expect(textoDaLista()).not.toContain('Linha dos ombros: 8,5°');
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('o botão Automático só preenche medidas sem pontos e pergunta antes de trocar as que já têm', async () => {
    prepararGestos();
    renderizar();
    await carregarFoto(null);
    // Ombros marcados à mão, nivelados (100,100) e (300,100); o Automático acharia 8,5°.
    escolherFerramenta('Desnível dos ombros');
    tocar(100, 100);
    tocar(300, 100);
    expect(textoDaLista()).toContain('Linha dos ombros nivelada (0,0°).');

    h.corpo = corpoFrente();
    fireEvent.click(screen.getByRole('button', { name: /Automático/ }));
    const pergunta = await screen.findByRole('alertdialog');
    expect(within(pergunta).getByText('Trocar os pontos já marcados?')).toBeInTheDocument();
    expect(pergunta).toHaveTextContent('Desnível dos ombros');
    expect(textoDaLista()).toContain('Linha dos quadris');
    expect(textoDaLista()).toContain('Linha dos ombros nivelada (0,0°).');

    fireEvent.click(within(pergunta).getByRole('button', { name: 'Manter os meus pontos' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(textoDaLista()).toContain('Linha dos ombros nivelada (0,0°).');

    fireEvent.click(screen.getByRole('button', { name: /Automático/ }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Trocar pelos sugeridos' }));
    await waitFor(() => expect(textoDaLista()).toContain('Linha dos ombros: 8,5° com a horizontal, lado direito mais alto.'));
  });
});

describe('foto marcada guardada nos exames do paciente', () => {
  // O jsdom não desenha: com contexto e toDataURL falsos a foto marcada existe e a subida para a pasta privada acontece.
  const fazerOCanvasDesenhar = () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ctxFalso() as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(() => 'data:image/jpeg;base64,AAAA');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ blob: async () => new Blob(['jpeg']) } as Response);
  };
  const salvarAPosicao = async () => {
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(notasGravadas()).toHaveLength(1));
  };

  it('salvar sobe a foto marcada para a pasta privada do paciente ANTES da nota e grava o caminho na nota', async () => {
    fazerOCanvasDesenhar();
    let notasQuandoSubiu = -1;
    h.upload.mockImplementation(async () => { notasQuandoSubiu = notasGravadas().length; return { error: null }; });
    renderizar('p1');
    await carregarFoto();
    await salvarAPosicao();
    const nota = notasGravadas()[0];
    const caminho = `p1/postural/${nota.referencia_id}/frente.jpg`;
    expect(h.upload).toHaveBeenCalledTimes(1);
    expect(h.upload).toHaveBeenCalledWith('exames-clientes', caminho, expect.any(Blob), { contentType: 'image/jpeg', upsert: true });
    expect(notasQuandoSubiu).toBe(0);
    expect(nota.dados_extras.foto).toBe(caminho);
    expect(h.aviso).not.toHaveBeenCalled();
  });

  it('salvar de novo (Atualizar) sobe a foto outra vez no mesmo caminho e a nota continua apontando para ele', async () => {
    fazerOCanvasDesenhar();
    renderizar('p1');
    await carregarFoto();
    await salvarAPosicao();
    const caminho = notasGravadas()[0].dados_extras.foto as string;
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(operacoes('update')).toHaveLength(1));
    expect(h.upload).toHaveBeenCalledTimes(2);
    expect(h.upload.mock.calls.map((c) => c[1])).toEqual([caminho, caminho]);
    expect((operacoes('update')[0].payload as { dados_extras: { foto: string } }).dados_extras.foto).toBe(caminho);
  });

  it.each([
    ['a pasta recusa a foto', () => h.upload.mockResolvedValue({ error: { message: 'sem permissão' } })],
    ['a rede cai na subida', () => h.upload.mockRejectedValue(new Error('Failed to fetch'))],
  ])('%s: as medidas são salvas sem foto e o aviso diz como tentar de novo', async (_nome, falhar) => {
    fazerOCanvasDesenhar();
    falhar();
    renderizar('p1');
    await carregarFoto();
    await salvarAPosicao();
    expect(Object.keys(notasGravadas()[0].dados_extras)).not.toContain('foto');
    expect(h.sucesso).toHaveBeenCalledWith('Posição salva nos exames de Mateus.');
    expect(h.aviso).toHaveBeenCalledWith('As medidas foram salvas, mas a foto com as marcações não subiu. Salve de novo para tentar outra vez.');
  });

  it('quando o navegador não consegue desenhar a foto marcada, nada sobe e nenhum aviso aparece (só as medidas)', async () => {
    renderizar('p1');
    await carregarFoto();
    await salvarAPosicao();
    expect(h.upload).not.toHaveBeenCalled();
    expect(Object.keys(notasGravadas()[0].dados_extras)).not.toContain('foto');
    expect(h.aviso).not.toHaveBeenCalled();
  });

  it('sem paciente nada é guardado: o salvar fica desligado e nenhuma foto sobe', async () => {
    fazerOCanvasDesenhar();
    renderizar();
    await carregarFoto();
    expect(screen.getByTestId('salvar-posicao')).toBeDisabled();
    expect(h.upload).not.toHaveBeenCalled();
  });

  it('a barra do paciente diz onde fica guardado: nos exames do paciente escolhido, ou nada sem paciente', async () => {
    renderizar();
    expect(screen.getByTestId('aviso-do-paciente')).toHaveTextContent('Escolha o paciente para guardar a avaliação nos exames dele. Sem paciente você mede e baixa o PDF, mas nada fica guardado.');
    cleanup();
    renderizar('p1');
    expect(screen.getByTestId('aviso-do-paciente')).toHaveTextContent('As posições que você salvar ficam nos exames deste paciente, com a foto marcada e as medidas.');
    await carregarFoto();
    expect(screen.getByTestId('aviso-do-salvar')).toHaveTextContent('Ao salvar, as medidas e a foto com as marcações ficam nos exames de Mateus.');
  });
});

describe('salvar no prontuário', () => {
  it('salvar duas vezes grava UMA nota: a segunda vez atualiza a mesma nota, e o botão passa a dizer "Atualizar"', async () => {
    renderizar('p1');
    await carregarFoto();
    const botao = screen.getByTestId('salvar-posicao');
    expect(botao).toHaveTextContent('Salvar esta posição');
    fireEvent.click(botao);
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('salva'));
    expect(operacoes('insert')).toHaveLength(1);
    expect(notasGravadas()).toHaveLength(1);
    expect(screen.getByTestId('salvar-posicao')).toHaveTextContent('Atualizar esta posição');

    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(operacoes('update')).toHaveLength(1));
    expect(operacoes('insert')).toHaveLength(1);
    expect(notasGravadas()).toHaveLength(1);
    const id = notasGravadas()[0].id;
    expect(operacoes('update')[0].filtros).toContainEqual(['eq', 'id', id]);
    expect(h.sucesso).toHaveBeenCalledWith('Posição salva nos exames de Mateus.');
    expect(h.sucesso).toHaveBeenCalledWith('Posição atualizada nos exames de Mateus.');
  });

  it('atualizar uma posição de avaliação já arquivada mantém a marca (a regravação troca o conteúdo da nota inteiro)', async () => {
    renderizar('p1');
    await carregarFoto();
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('salva'));
    expect(notasGravadas()[0].dados_extras).not.toHaveProperty('arquivada');
    // Outra tela arquivou a avaliação depois de a posição ser salva.
    notasGravadas()[0].dados_extras = { ...notasGravadas()[0].dados_extras, arquivada: { em: '2026-12-23T10:00:00.000Z', por: 'prof-1' } };
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(operacoes('update')).toHaveLength(1));
    expect(notasGravadas()).toHaveLength(1);
    expect(notasGravadas()[0].dados_extras.arquivada).toEqual({ em: '2026-12-23T10:00:00.000Z', por: 'prof-1' });
    expect((operacoes('update')[0].payload as { dados_extras: Record<string, unknown> }).dados_extras.arquivada).toEqual({ em: '2026-12-23T10:00:00.000Z', por: 'prof-1' });
    expect(notasGravadas()[0].dados_extras.medidas).toBeDefined();
  });

  it('se a leitura da nota (que guarda a marca de arquivo) falhar, nada é regravado; ao tentar de novo, a marca continua lá', async () => {
    const marca = { em: '2026-12-23T10:00:00.000Z', por: 'prof-1' };
    renderizar('p1');
    await carregarFoto();
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('salva'));
    notasGravadas()[0].dados_extras = { ...notasGravadas()[0].dados_extras, arquivada: marca };

    h.banco.falharLeituraQuando((op) => op.tabela === 'notas_prontuario' && op.filtros.some((f) => f[0] === 'eq' && f[1] === 'id'), 'sem conexão');
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith('sem conexão'));
    expect(operacoes('update')).toHaveLength(0);
    expect(notasGravadas()[0].dados_extras.arquivada).toEqual(marca);

    h.banco.falharLeituraQuando(null);
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(operacoes('update')).toHaveLength(1));
    expect(notasGravadas()[0].dados_extras.arquivada).toEqual(marca);
  });

  it('atualizar uma posição que nunca foi arquivada não inventa marca nenhuma', async () => {
    renderizar('p1');
    await carregarFoto();
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('salva'));
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(operacoes('update')).toHaveLength(1));
    expect(Object.keys((operacoes('update')[0].payload as { dados_extras: Record<string, unknown> }).dados_extras)).not.toContain('arquivada');
  });

  it('a nota leva título com a posição, o esquema 2, a sessão, o id da sessão em referencia_id e só as medidas (nada da foto)', async () => {
    renderizar('p1');
    await carregarFoto();
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(notasGravadas()).toHaveLength(1));
    const nota = notasGravadas()[0];
    expect(nota).toMatchObject({ paciente_id: 'p1', terapeuta_id: 'prof-1', tipo: 'analise_angular', titulo: 'Análise angular — vista frente' });
    expect(nota.dados_extras).toMatchObject({ vista: 'frente', esquema: 2, versao_pontos: VERSAO_DOS_PONTOS, metodo: 'automatica_conferida', pontos_ajustados: [], nivel_graus: null });
    expect(nota.dados_extras.lado_perfil).toBeUndefined();
    expect(nota.dados_extras.sessao).toMatchObject({ ordem: 1, previstas: ['frente', 'perfil_d', 'perfil_e', 'costas'] });
    expect(nota.dados_extras.sessao.id).toBe(nota.referencia_id);
    expect(nota.dados_extras.medidas.find((m: { id: string }) => m.id === 'ombros')).toMatchObject({ graus: 8.5 });
    expect(nota.descricao).toContain('Pontos sugeridos por detecção automática (confirmar na foto) em 11 medidas, nenhuma ajustada à mão. Os pontos dos ombros ficaram onde o modelo os sugeriu, sem ajuste para a margem superior. Os pontos da cabeça ficaram onde o modelo os sugeriu, sem ajuste para o lóbulo da orelha.');
    expect(nota.descricao).not.toContain('só à mão');
    expect(nota.descricao).not.toMatch(/conferid/i);
    expect(JSON.stringify(nota)).not.toContain('blob:');
  });

  it('"Salvar e ir para a próxima" grava e vai para a próxima posição sem foto; ao terminar, abre o resumo', async () => {
    renderizar('p1');
    await carregarFoto();
    fireEvent.click(screen.getByTestId('salvar-e-proxima'));
    await waitFor(() => expect(aba(/Perfil direito/)).toHaveAttribute('aria-selected', 'true'));
    expect(estadoDaAba(/Frente/)).toBe('salva');
    expect(notasGravadas()).toHaveLength(1);
    expect(screen.getByTestId('instrucao-posicao')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('pular-posicao'));
    fireEvent.click(screen.getByTestId('pular-posicao'));
    expect(aba(/Costas/)).toHaveAttribute('aria-selected', 'true');
    await carregarFoto(corpoFrente());
    expect(screen.getByTestId('salvar-e-proxima')).toHaveTextContent('Salvar e ver o resumo');
    fireEvent.click(screen.getByTestId('salvar-e-proxima'));
    await screen.findByTestId('resumo-sessao');
    expect(notasGravadas()).toHaveLength(2);
    expect(notasGravadas()[0].titulo).toBe('Análise angular — vista frente');
    expect(notasGravadas()[1].titulo).toBe('Análise angular — vista costas');
  });

  it('perfil direito e perfil esquerdo gravam o lado do perfil, a mesma sessão e o "olha para" de cada lado', async () => {
    renderizar('p1');
    fireEvent.click(aba(/Perfil direito/));
    await carregarFoto(corpoPerfil('D'));
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(notasGravadas()).toHaveLength(1));
    fireEvent.click(aba(/Perfil esquerdo/));
    await carregarFoto(corpoPerfil('E'));
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(notasGravadas()).toHaveLength(2));
    const [d, e] = notasGravadas();
    expect(d.dados_extras).toMatchObject({ vista: 'perfil', lado_perfil: 'D', esquema: 2 });
    expect(e.dados_extras).toMatchObject({ vista: 'perfil', lado_perfil: 'E', esquema: 2 });
    expect(d.dados_extras.opcoes.olhaPara).toBe('direita');
    expect(e.dados_extras.opcoes.olhaPara).toBe('esquerda');
    expect(d.titulo).toBe('Análise angular — vista perfil direito');
    expect(e.titulo).toBe('Análise angular — vista perfil esquerdo');
    expect(d.dados_extras.sessao.id).toBe(e.dados_extras.sessao.id);
    expect(d.referencia_id).toBe(e.referencia_id);
    expect([d.dados_extras.sessao.ordem, e.dados_extras.sessao.ordem]).toEqual([2, 3]);
    expect(d.id).not.toBe(e.id);
  });

  it('com posições puladas, as previstas contam só as que ficam na sessão e o título não leva "(n de total)"', async () => {
    renderizar('p1');
    fireEvent.click(screen.getByTestId('pular-posicao'));
    fireEvent.click(screen.getByTestId('pular-posicao'));
    fireEvent.click(screen.getByTestId('pular-posicao'));
    fireEvent.click(aba(/Frente/));
    expect(estadoDaAba(/Frente/)).toBe('pulada');
    await carregarFoto();
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(notasGravadas()).toHaveLength(1));
    expect(notasGravadas()[0].titulo).toBe('Análise angular — vista frente');
    expect(notasGravadas()[0].dados_extras.sessao.previstas).toEqual(['frente', 'costas']);
  });

  it('sem paciente, salvar fica desligado com o motivo, mas a análise e o PDF da posição funcionam', async () => {
    renderizar();
    await carregarFoto();
    expect(screen.getByTestId('salvar-posicao')).toBeDisabled();
    expect(screen.getByTestId('salvar-e-proxima')).toBeDisabled();
    expect(screen.getByText(/Escolha um paciente no topo para guardar nos exames dele/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /PDF desta posição/ }));
    await waitFor(() => expect(h.gerarPosicao).toHaveBeenCalledTimes(1));
    expect(h.gerarPosicao.mock.calls[0][0]).toMatchObject({ paciente: 'Paciente', vistaNome: 'frente', metodo: 'automatica_conferida', anterior: null, posicaoDoLaudo: 'frente', idadeAnos: null });
    expect(h.gerarPosicao.mock.calls[0][0].medidas.length).toBeGreaterThan(0);
    expect(h.entregar).toHaveBeenCalledWith(expect.objectContaining({ pacienteId: null }));
    expect(h.banco.operacoes.filter((o) => o.tipo === 'insert')).toHaveLength(0);
  });

  it('medida ajustada à mão: arrastar um ponto sugerido vai para pontos_ajustados e para o texto da nota', async () => {
    prepararGestos();
    renderizar('p1');
    await carregarFoto();
    const ponto = svgDaFoto().querySelector('[data-ponto="cabeca:0"]')!;
    fireEvent.pointerDown(ponto, { clientX: 410, clientY: 460, pointerId: 1 });
    fireEvent.pointerMove(svgDaFoto(), { clientX: 450, clientY: 470, pointerId: 1 });
    fireEvent.pointerUp(svgDaFoto(), { clientX: 450, clientY: 470, pointerId: 1 });
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(notasGravadas()).toHaveLength(1));
    const nota = notasGravadas()[0];
    // O primeiro ponto da lista é o lóbulo da orelha, da linha da cabeça.
    expect(nota.dados_extras.pontos_ajustados).toEqual(['cabeca']);
    expect(nota.descricao).toContain('Pontos sugeridos por detecção automática (confirmar na foto) em 11 medidas, 1 ajustada à mão.');
  });

  it('um ponto marcado à mão (sem sugestão) grava "marcados manualmente" e nenhum ponto ajustado', async () => {
    prepararGestos();
    renderizar('p1');
    await carregarFoto(null);
    escolherFerramenta('Desnível dos ombros');
    tocar(100, 100);
    tocar(300, 130);
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(notasGravadas()).toHaveLength(1));
    const nota = notasGravadas()[0];
    expect(nota.dados_extras.metodo).toBe('marcacao_manual');
    expect(nota.dados_extras.pontos_ajustados).toBeUndefined();
    expect(nota.descricao).toContain('Pontos marcados manualmente.');
    expect(nota.dados_extras.medidas).toEqual([expect.objectContaining({ id: 'ombros', graus: 8.5 })]);
  });

  it('posição com medida marcada à mão e o resto sugerido: a nota e os PDFs contam as duas coisas, sem atribuir tudo ao modelo', async () => {
    prepararGestos();
    renderizar('p1');
    let liberar: (lm: Landmark[]) => void = () => {};
    h.detectar.mockImplementation(() => new Promise<Landmark[]>((ok) => { liberar = ok; }));
    fireEvent.change(screen.getByLabelText(/Escolher da galeria:/), { target: { files: [arquivo()] } });
    await waitFor(() => expect(h.detectar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(svgDaFoto()).not.toBeNull());
    escolherFerramenta('Desnível dos ombros');
    tocar(100, 100);
    tocar(300, 100);
    liberar(corpoFrente());
    await waitFor(() => expect(textoDaLista()).toContain('Linha dos quadris'));
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(notasGravadas()).toHaveLength(1));
    const nota = notasGravadas()[0];
    expect(nota.descricao).toContain('Pontos sugeridos por detecção automática (confirmar na foto) em 10 medidas, nenhuma ajustada à mão; 1 medida marcada só à mão.');
    expect(nota.dados_extras.pontos_ajustados).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: /PDF desta posição/ }));
    await waitFor(() => expect(h.gerarPosicao).toHaveBeenCalledTimes(1));
    expect(h.gerarPosicao.mock.calls[0][0].pontos).toMatchObject({ ajustadas: [], soMao: ['ombros'] });
    expect(h.gerarPosicao.mock.calls[0][0].pontos.sugeridas).toHaveLength(10);

    fireEvent.click(screen.getByRole('button', { name: /Resumo da sessão/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Gerar PDF da sessão/ }));
    await waitFor(() => expect(h.gerarSessao).toHaveBeenCalledTimes(1));
    expect(h.gerarSessao.mock.calls[0][0].vistas[0].pontos).toMatchObject({ ajustadas: [], soMao: ['ombros'] });
  });

  it('uma falha ao gravar mostra o erro, não marca a posição como salva e deixa tentar de novo', async () => {
    renderizar('p1');
    await carregarFoto();
    h.banco.falharEscritaQuando(() => true, 'sem conexão');
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith('sem conexão'));
    expect(estadoDaAba(/Frente/)).toBe('marcando');
    expect(screen.getByTestId('salvar-posicao')).toHaveTextContent('Salvar esta posição');
    h.banco.falharEscritaQuando(null);
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('salva'));
    expect(notasGravadas()).toHaveLength(1);
  });
});

describe('salvar sem enganar: nota sumida, resposta perdida e edição durante a gravação', () => {
  const ATUALIZADA = 'Posição atualizada nos exames de Mateus.';
  const REGRAVADA = 'A nota anterior desta posição não foi encontrada no prontuário; gravei de novo.';

  it('nota excluída no prontuário: "Atualizar" não diz que atualizou, grava a posição de novo com o mesmo id e avisa', async () => {
    renderizar('p1');
    await carregarFoto();
    const id = await salvarUmaVez();
    await apagarNota(id);
    expect(notasGravadas()).toHaveLength(0);

    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(h.aviso).toHaveBeenCalledWith(REGRAVADA));
    expect(notasGravadas()).toHaveLength(1);
    expect(notasGravadas()[0].id).toBe(id);
    expect(idsDosInserts()).toEqual([id, id]);
    expect(h.sucesso).not.toHaveBeenCalledWith(ATUALIZADA);
    expect(estadoDaAba(/Frente/)).toBe('salva');
    expect(screen.getByTestId('salvar-posicao')).toHaveTextContent('Atualizar esta posição');
  });

  it('nota excluída e a regravação falha: mostra o erro e a posição deixa de constar como salva (a página volta a avisar)', async () => {
    renderizar('p1');
    await carregarFoto();
    const id = await salvarUmaVez();
    await apagarNota(id);
    h.banco.falharEscritaQuando((op) => op.tipo === 'insert', 'sem conexão');

    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith('sem conexão'));
    expect(h.sucesso).not.toHaveBeenCalledWith(ATUALIZADA);
    expect(h.aviso).not.toHaveBeenCalledWith(REGRAVADA);
    expect(estadoDaAba(/Frente/)).toBe('marcando');
    expect(fecharAPagina()).toBe(true);

    h.banco.falharEscritaQuando(null);
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('salva'));
    expect(notasGravadas()).toHaveLength(1);
    expect(notasGravadas()[0].id).toBe(id);
  });

  it('o banco recusa o update de uma nota que existe (nota de outro profissional): não vira "atualizada" nem duplica a nota', async () => {
    renderizar('p1');
    await carregarFoto();
    await salvarUmaVez();
    h.rlsBloqueiaUpdate = true;

    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith('Não consegui atualizar esta posição: a nota anterior existe, mas você não pode alterá-la.'));
    expect(h.sucesso).not.toHaveBeenCalledWith(ATUALIZADA);
    expect(notasGravadas()).toHaveLength(1);
    expect(estadoDaAba(/Frente/)).toBe('marcando');
    expect(operacoes('insert')).toHaveLength(2);
  });

  it('resposta do insert perdida: o novo "Salvar" reaproveita o id da nota e não cria uma segunda nota igual', async () => {
    renderizar('p1');
    await carregarFoto();
    h.perderRespostaDoInsert = true;
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith('Failed to fetch'));
    expect(notasGravadas()).toHaveLength(1);
    expect(estadoDaAba(/Frente/)).toBe('marcando');
    expect(screen.getByTestId('salvar-posicao')).toHaveTextContent('Salvar esta posição');

    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('salva'));
    expect(notasGravadas()).toHaveLength(1);
    const ids = idsDosInserts();
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
    expect(operacoes('update')).toHaveLength(1);
    expect(h.sucesso).toHaveBeenCalledWith('Posição salva nos exames de Mateus.');
    expect(h.aviso).not.toHaveBeenCalled();
  });

  it('falha comum no insert: a nova tentativa usa o mesmo id da nota', async () => {
    renderizar('p1');
    await carregarFoto();
    h.banco.falharEscritaQuando(() => true, 'sem conexão');
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith('sem conexão'));
    h.banco.falharEscritaQuando(null);
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('salva'));
    const ids = idsDosInserts();
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
    expect(notasGravadas()).toHaveLength(1);
  });

  it('o id guardado de uma tentativa que falhou não passa para a sessão nova', async () => {
    renderizar('p1');
    await carregarFoto();
    h.perderRespostaDoInsert = true;
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith('Failed to fetch'));
    const idDaTentativa = notasGravadas()[0].id;

    await comecarNovaSessao();
    await carregarFoto();
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('salva'));
    expect(notasGravadas()).toHaveLength(2);
    expect(notasGravadas()[1].id).not.toBe(idDaTentativa);
    expect(notasGravadas()[0].dados_extras.sessao.id).not.toBe(notasGravadas()[1].dados_extras.sessao.id);
    expect(operacoes('update')).toHaveLength(0);
  });

  it('ponto arrastado enquanto a gravação está em voo: a nota fica guardada, mas a posição continua "marcando" e a página avisa', async () => {
    prepararGestos();
    renderizar('p1');
    await carregarFoto();
    const escrita = segurarEscrita();
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(escrita.estaPreso()).toBe(true));
    arrastarUmPonto();
    escrita.liberar();
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledWith('Posição salva nos exames de Mateus.'));
    expect(notasGravadas()).toHaveLength(1);
    expect(estadoDaAba(/Frente/)).toBe('marcando');
    expect(fecharAPagina()).toBe(true);
    expect(screen.getByTestId('salvar-posicao')).toHaveTextContent('Atualizar esta posição');

    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('salva'));
    expect(operacoes('update')).toHaveLength(1);
    expect(operacoes('insert')).toHaveLength(1);
    expect(notasGravadas()[0].dados_extras.pontos_ajustados).toEqual(['cabeca']);
    expect(fecharAPagina()).toBe(false);
  });

  it('sessão recomeçada com a gravação em voo: a nota gravada não vai parar na sessão nova', async () => {
    renderizar('p1');
    await carregarFoto();
    const escrita = segurarEscrita();
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(escrita.estaPreso()).toBe(true));
    await comecarNovaSessao();
    escrita.liberar();
    await waitFor(() => expect(notasGravadas()).toHaveLength(1));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledWith('Posição salva nos exames de Mateus.'));
    expect(estadoDaAba(/Frente/)).toBe('sem_foto');

    await carregarFoto();
    expect(screen.getByTestId('salvar-posicao')).toHaveTextContent('Salvar esta posição');
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(notasGravadas()).toHaveLength(2));
    expect(operacoes('update')).toHaveLength(0);
    expect(notasGravadas()[0].dados_extras.sessao.id).not.toBe(notasGravadas()[1].dados_extras.sessao.id);
  });

  it('"Salvar e ir para a próxima": se a pessoa foi para outra aba enquanto gravava, a tela fica onde ela está', async () => {
    renderizar('p1');
    await carregarFoto();
    const escrita = segurarEscrita();
    fireEvent.click(screen.getByTestId('salvar-e-proxima'));
    await waitFor(() => expect(escrita.estaPreso()).toBe(true));
    fireEvent.click(aba(/Costas/));
    escrita.liberar();
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('salva'));
    expect(aba(/Costas/)).toHaveAttribute('aria-selected', 'true');
    expect(aba(/Perfil direito/)).toHaveAttribute('aria-selected', 'false');
  });

  it('"Salvar e ir para a próxima": se a pessoa abriu o resumo enquanto gravava, o resumo continua aberto', async () => {
    renderizar('p1');
    await carregarFoto();
    const escrita = segurarEscrita();
    fireEvent.click(screen.getByTestId('salvar-e-proxima'));
    await waitFor(() => expect(escrita.estaPreso()).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: /Resumo da sessão/ }));
    expect(await screen.findByTestId('resumo-sessao')).toBeInTheDocument();
    escrita.liberar();
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('salva'));
    expect(screen.getByTestId('resumo-sessao')).toBeInTheDocument();
    expect(aba(/Perfil direito/)).toHaveAttribute('aria-selected', 'false');
  });

  it('"Salvar e ir para a próxima": se a sessão recomeçou enquanto gravava, a sessão nova não é movida', async () => {
    renderizar('p1');
    await carregarFoto();
    const escrita = segurarEscrita();
    fireEvent.click(screen.getByTestId('salvar-e-proxima'));
    await waitFor(() => expect(escrita.estaPreso()).toBe(true));
    await comecarNovaSessao();
    escrita.liberar();
    await waitFor(() => expect(notasGravadas()).toHaveLength(1));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalled());
    expect(aba(/Frente/)).toHaveAttribute('aria-selected', 'true');
  });
});

describe('foto ainda em preparo', () => {
  const fotoAntiga = () => ({ url: 'blob:antiga', w: 1000, h: 1500, img: document.createElement('img') });
  async function iniciarPreparoLento() {
    let concluir: (f: ReturnType<typeof fotoAntiga>) => void = () => {};
    h.preparar.mockImplementationOnce(() => new Promise((ok) => { concluir = ok; }));
    fireEvent.change(screen.getByLabelText(/Escolher da galeria:/), { target: { files: [arquivo()] } });
    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(1));
    return () => act(async () => { concluir(fotoAntiga()); });
  }

  it('sessão recomeçada antes de a foto ficar pronta: a foto é descartada (não aparece na sessão nova) e a URL é revogada', async () => {
    const revogar = vi.spyOn(URL, 'revokeObjectURL');
    renderizar('p1');
    const terminar = await iniciarPreparoLento();
    await comecarNovaSessao();
    await terminar();
    expect(estadoDaAba(/Frente/)).toBe('sem_foto');
    expect(document.querySelector('svg[viewBox="0 0 1000 1500"]')).toBeNull();
    expect(h.detectar).not.toHaveBeenCalled();
    expect(revogar).toHaveBeenCalledWith('blob:antiga');
  });

  it('página fechada antes de a foto ficar pronta: a URL é revogada e o modelo não roda', async () => {
    const revogar = vi.spyOn(URL, 'revokeObjectURL');
    const { unmount } = renderizar('p1');
    const terminar = await iniciarPreparoLento();
    unmount();
    await terminar();
    expect(revogar).toHaveBeenCalledWith('blob:antiga');
    expect(h.detectar).not.toHaveBeenCalled();
  });

  it('com a sessão a mesma, a foto que ficou pronta entra na posição e a URL não é revogada', async () => {
    const revogar = vi.spyOn(URL, 'revokeObjectURL');
    renderizar('p1');
    const terminar = await iniciarPreparoLento();
    await terminar();
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('marcando'));
    expect(document.querySelector('image')?.getAttribute('href')).toBe('blob:antiga');
    expect(revogar).not.toHaveBeenCalledWith('blob:antiga');
  });
});

describe('sentido do olhar no perfil', () => {
  it('em qualquer ferramenta do perfil o seletor "O paciente olha para a" está na tela, e vale para o que for salvo', async () => {
    renderizar('p1');
    fireEvent.click(aba(/Perfil direito/));
    await carregarFoto(corpoPerfil('D'));
    expect(screen.queryByTestId('cartao-prumo')).toBeNull();
    expect(screen.getByText('O paciente olha para a')).toBeInTheDocument();
    const esquerda = screen.getByRole('button', { name: /Esquerda da imagem/ });
    const direita = screen.getByRole('button', { name: /Direita da imagem/ });
    expect(direita).toHaveAttribute('aria-pressed', 'true');
    expect(esquerda).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(esquerda);
    expect(screen.getByRole('button', { name: /Esquerda da imagem/ })).toHaveAttribute('aria-pressed', 'true');
    expect(estadoDaAba(/Perfil direito/)).toBe('marcando');
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(notasGravadas()).toHaveLength(1));
    expect(notasGravadas()[0].dados_extras.opcoes.olhaPara).toBe('esquerda');
  });

  it('aparece também no perfil esquerdo e não aparece na frente nem nas costas', async () => {
    renderizar();
    fireEvent.click(aba(/Perfil esquerdo/));
    await carregarFoto(corpoPerfil('E'));
    expect(screen.getByRole('button', { name: /Esquerda da imagem/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(aba(/Frente/));
    await carregarFoto(corpoFrente());
    expect(screen.queryByText('O paciente olha para a')).toBeNull();
    fireEvent.click(aba(/Costas/));
    await carregarFoto(corpoFrente());
    expect(screen.queryByText('O paciente olha para a')).toBeNull();
  });

  it('com o fio de prumo ativo continua um só seletor, e ele manda no fio também', async () => {
    renderizar();
    fireEvent.click(aba(/Perfil direito/));
    await carregarFoto(corpoPerfil('D'));
    fireEvent.click(screen.getByRole('button', { name: 'Fio de prumo (perfil)' }));
    expect(screen.getByTestId('cartao-prumo')).toBeInTheDocument();
    expect(screen.getAllByText('O paciente olha para a')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /Esquerda da imagem/ }));
    expect(screen.getByRole('button', { name: /Esquerda da imagem/ })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('trocar o paciente', () => {
  it('com a sessão em andamento pede confirmação e, ao confirmar, reinicia a sessão', async () => {
    renderizar('p1');
    await carregarFoto();
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('salva'));

    fireEvent.change(screen.getByLabelText('Paciente'), { target: { value: 'p2' } });
    const pergunta = await screen.findByRole('alertdialog');
    expect(within(pergunta).getByText('Trocar o paciente?')).toBeInTheDocument();
    fireEvent.click(within(pergunta).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByLabelText('Paciente')).toHaveValue('p1');
    expect(estadoDaAba(/Frente/)).toBe('salva');

    fireEvent.change(screen.getByLabelText('Paciente'), { target: { value: 'p2' } });
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Trocar e reiniciar' }));
    await waitFor(() => expect(screen.getByLabelText('Paciente')).toHaveValue('p2'));
    expect(estadoDaAba(/Frente/)).toBe('sem_foto');
    expect(screen.getByTestId('progresso-sessao')).toHaveTextContent('0 de 4 posições');

    await carregarFoto();
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(notasGravadas()).toHaveLength(2));
    expect(notasGravadas()[1].paciente_id).toBe('p2');
    expect(notasGravadas()[1].dados_extras.sessao.id).not.toBe(notasGravadas()[0].dados_extras.sessao.id);
    expect(operacoes('update')).toHaveLength(0);
  });

  it('tirar o paciente também pede confirmação quando há trabalho na sessão', async () => {
    renderizar('p1');
    await carregarFoto();
    fireEvent.click(screen.getByRole('button', { name: 'Tirar paciente' }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
  });

  it('se a URL mudar de paciente por fora do seletor, uma nota já salva nunca é atualizada nem gravada no outro paciente', async () => {
    renderizar('p1');
    await carregarFoto();
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('salva'));
    fireEvent.click(screen.getByRole('button', { name: 'mudar a URL para p2' }));
    await waitFor(() => expect(screen.getByText(/Esta sessão já tem posições salvas de outro paciente/)).toBeInTheDocument());
    expect(screen.getByTestId('salvar-posicao')).toBeDisabled();
    expect(screen.getByTestId('salvar-e-proxima')).toBeDisabled();
    expect(operacoes('insert')).toHaveLength(1);
    expect(operacoes('update')).toHaveLength(0);
  });

  it('escolher o primeiro paciente de uma análise avulsa não pergunta nem perde a foto', async () => {
    renderizar();
    await carregarFoto();
    fireEvent.change(screen.getByLabelText('Paciente'), { target: { value: 'p1' } });
    await waitFor(() => expect(screen.getByLabelText('Paciente')).toHaveValue('p1'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(estadoDaAba(/Frente/)).toBe('marcando');
    expect(screen.getByTestId('salvar-posicao')).toBeEnabled();
  });

  it('sem nada a perder, trocar o paciente não pergunta', async () => {
    renderizar('p1');
    fireEvent.change(screen.getByLabelText('Paciente'), { target: { value: 'p2' } });
    await waitFor(() => expect(screen.getByLabelText('Paciente')).toHaveValue('p2'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

describe('fechar a página', () => {
  const fechar = () => { const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); return ev.defaultPrevented; };

  it('avisa quando há marcação não salva e deixa de avisar depois de salvar', async () => {
    renderizar('p1');
    expect(fechar()).toBe(false);
    await carregarFoto();
    expect(fechar()).toBe(true);
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('salva'));
    expect(fechar()).toBe(false);
  });
});

describe('câmera do app em sequência', () => {
  it('depois de cada foto segue para a próxima posição com a instrução certa, sem reabrir; pular e terminar funcionam', async () => {
    renderizar();
    fireEvent.click(screen.getByRole('button', { name: /Tirar a foto no app/ }));
    expect(await screen.findByTestId('camera-titulo')).toHaveTextContent('Posição 1 de 4: Frente');
    expect(screen.getByTestId('camera-instrucao')).toHaveTextContent('Peça para ficar de frente para a câmera');

    fireEvent.click(screen.getByRole('button', { name: 'Capturar' }));
    await waitFor(() => expect(screen.getByTestId('camera-titulo')).toHaveTextContent('Posição 2 de 4: Perfil direito'));
    expect(screen.getByTestId('camera-instrucao')).toHaveTextContent('Peça para ficar de perfil, com o lado direito voltado para a câmera.');
    expect(screen.getByTestId('camera-ultima')).toHaveTextContent('Frente guardada.');
    expect(aba(/Perfil direito/)).toHaveAttribute('aria-selected', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Capturar' }));
    await waitFor(() => expect(screen.getByTestId('camera-titulo')).toHaveTextContent('Posição 3 de 4: Perfil esquerdo'));
    expect(screen.getByTestId('camera-instrucao')).toHaveTextContent('Peça para ficar de perfil, com o lado esquerdo voltado para a câmera.');

    fireEvent.click(screen.getByRole('button', { name: 'Pular na câmera' }));
    await waitFor(() => expect(screen.getByTestId('camera-titulo')).toHaveTextContent('Posição 3 de 3: Costas'));
    fireEvent.click(screen.getByRole('button', { name: 'Capturar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Câmera falsa' })).toBeNull());

    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(estadoDaAba(/Costas/)).toBe('marcando'));
    expect(estadoDaAba(/Frente/)).toBe('marcando');
    expect(estadoDaAba(/Perfil direito/)).toBe('marcando');
    expect(estadoDaAba(/Perfil esquerdo/)).toBe('pulada');
    expect(aba(/Frente/)).toHaveAttribute('aria-selected', 'true');
  });

  it('pular a primeira posição na câmera: ao terminar, a tela abre na primeira posição fotografada, não na pulada', async () => {
    renderizar();
    fireEvent.click(screen.getByRole('button', { name: /Tirar a foto no app/ }));
    await screen.findByTestId('camera-titulo');
    fireEvent.click(screen.getByRole('button', { name: 'Pular na câmera' }));
    await waitFor(() => expect(screen.getByTestId('camera-titulo')).toHaveTextContent('Perfil direito'));
    fireEvent.click(screen.getByRole('button', { name: 'Capturar' }));
    await waitFor(() => expect(screen.getByTestId('camera-titulo')).toHaveTextContent('Perfil esquerdo'));
    fireEvent.click(screen.getByRole('button', { name: 'Capturar' }));
    await waitFor(() => expect(screen.getByTestId('camera-titulo')).toHaveTextContent('Costas'));
    fireEvent.click(screen.getByRole('button', { name: 'Capturar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Câmera falsa' })).toBeNull());
    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(3));
    expect(estadoDaAba(/Frente/)).toBe('pulada');
    expect(aba(/Perfil direito/)).toHaveAttribute('aria-selected', 'true');
    expect(aba(/Frente/)).toHaveAttribute('aria-selected', 'false');
  });

  it('pular todas as posições na câmera: fecha e deixa a tela onde estava, sem voltar para a primeira da lista', async () => {
    renderizar();
    fireEvent.click(screen.getByRole('button', { name: /Tirar a foto no app/ }));
    await screen.findByTestId('camera-titulo');
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole('button', { name: 'Pular na câmera' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Câmera falsa' })).toBeNull());
    for (const nome of [/Frente/, /Perfil direito/, /Perfil esquerdo/, /Costas/]) expect(estadoDaAba(nome)).toBe('pulada');
    expect(aba(/Costas/)).toHaveAttribute('aria-selected', 'true');
    expect(h.preparar).not.toHaveBeenCalled();
  });

  it('a nota de uma foto da câmera do app diz "pelo sensor do celular", sem o "por o" que o cliente leria', async () => {
    renderizar('p1');
    fireEvent.click(screen.getByRole('button', { name: /Tirar a foto no app/ }));
    await screen.findByTestId('camera-titulo');
    fireEvent.click(screen.getByRole('button', { name: 'Capturar' }));
    await waitFor(() => expect(screen.getByTestId('camera-titulo')).toHaveTextContent('Perfil direito'));
    fireEvent.click(screen.getByRole('button', { name: 'Fechar a câmera' }));
    fireEvent.click(aba(/Frente/));
    await waitFor(() => expect(screen.getByTestId('avisos-marcacao')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(notasGravadas()).toHaveLength(1));
    expect(notasGravadas()[0].descricao).toContain('Foto nivelada pelo sensor do celular ao fotografar (correção de 2,0°)');
    expect(notasGravadas()[0].descricao).not.toMatch(/\bpor o\b/);
  });

  it('para trocar a foto de uma posição, a câmera abre só para ela e fecha depois da foto', async () => {
    renderizar();
    await carregarFoto();
    fireEvent.click(aba(/Frente/));
    fireEvent.click(screen.getByRole('button', { name: 'Tirar a foto no app' }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Tirar outra foto' }));
    expect(await screen.findByTestId('camera-titulo')).toHaveTextContent('avulsa: Frente');
    expect(screen.queryByRole('button', { name: 'Pular na câmera' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Capturar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Câmera falsa' })).toBeNull());
    await waitFor(() => expect(h.preparar).toHaveBeenCalledTimes(2));
  });
});

describe('resumo da sessão', () => {
  it('lista as posições com as medidas e a tabela direito x esquerdo dos membros superiores (só aritmética)', async () => {
    renderizar();
    await carregarFoto(corpoFrente());
    fireEvent.click(screen.getByRole('button', { name: /Resumo da sessão/ }));
    const resumo = await screen.findByTestId('resumo-sessao');
    expect(within(screen.getByTestId('resumo-frente')).getByText('Linha dos ombros: 8,5° com a horizontal, lado direito mais alto.')).toBeInTheDocument();
    expect(screen.getByTestId('resumo-perfil_d')).toHaveTextContent('Ainda sem medidas nesta posição.');
    const tabela = within(screen.getByTestId('tabela-membros-superiores'));
    expect(tabela.getByText('Frente')).toBeInTheDocument();
    const linha = tabela.getByText('Alinhamento do braço').closest('tr')!;
    expect(linha).toHaveTextContent('12,5°');
    expect(linha).toHaveTextContent('14,4°');
    expect(linha).toHaveTextContent('−1,9°');
    expect(linha).toHaveTextContent('estimativa: confirme');
    expect(resumo).toHaveTextContent('Estimativa por foto: para comparar entre avaliações, repita na mesma distância, altura da câmera e roupa.');
    expect(resumo.textContent).not.toMatch(/normal|alterad|melhor|pior/i);
  });

  it('na tela e no resumo, quadris, linha dos joelhos, e joelho, quadril e tornozelo de perfil saem com "estimativa: confirme", e ombros, tornozelos e perna não', async () => {
    renderizar();
    await carregarFoto(corpoFrente());
    const linhaDaMedida = (raiz: HTMLElement, nome: string) => within(raiz).getByText((_, el) => el?.tagName === 'LI' && (el.textContent ?? '').startsWith(nome));
    const naTela = screen.getByText('Resultado', { selector: 'p' }).closest('div') as HTMLElement;
    expect(linhaDaMedida(naTela, 'Linha dos quadris')).toHaveTextContent('(estimativa: confirme)');
    expect(linhaDaMedida(naTela, 'Linha dos joelhos')).toHaveTextContent('(estimativa: confirme)');
    expect(linhaDaMedida(naTela, 'Linha dos ombros')).not.toHaveTextContent('estimativa: confirme');
    expect(linhaDaMedida(naTela, 'Linha dos tornozelos')).not.toHaveTextContent('estimativa: confirme');

    fireEvent.click(aba(/Perfil direito/));
    await carregarFoto(corpoPerfilComPes('D'));
    fireEvent.click(screen.getByRole('button', { name: /Resumo da sessão/ }));
    await screen.findByTestId('resumo-sessao');
    const frente = screen.getByTestId('resumo-frente');
    expect(linhaDaMedida(frente, 'Linha dos quadris')).toHaveTextContent('(estimativa: confirme)');
    expect(linhaDaMedida(frente, 'Linha dos joelhos')).toHaveTextContent('(estimativa: confirme)');
    expect(linhaDaMedida(frente, 'Linha dos ombros')).not.toHaveTextContent('estimativa: confirme');
    const perfil = screen.getByTestId('resumo-perfil_d');
    expect(linhaDaMedida(perfil, 'Ângulo quadril–joelho–tornozelo')).toHaveTextContent('(estimativa: confirme)');
    expect(linhaDaMedida(perfil, 'Ângulo do quadril (ombro–quadril–joelho)')).toHaveTextContent('(estimativa: confirme)');
    expect(linhaDaMedida(perfil, 'Ângulo do tornozelo (perna × pé)')).toHaveTextContent('(estimativa: confirme)');
    expect(linhaDaMedida(perfil, 'Perna:')).not.toHaveTextContent('estimativa: confirme');
    expect(linhaDaMedida(perfil, 'Tronco (ombro–quadril)')).not.toHaveTextContent('estimativa: confirme');
  });

  it('"Gerar PDF da sessão" chama o gerador com as posições preenchidas e respeita o interruptor "Incluir as fotos"', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ctxFalso() as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(() => 'data:image/jpeg;base64,AAAA');
    renderizar('p1');
    await carregarFoto(corpoFrente());
    fireEvent.click(aba(/Perfil direito/));
    await carregarFoto(corpoPerfil('D'));
    fireEvent.click(screen.getByRole('button', { name: /Resumo da sessão/ }));
    await screen.findByTestId('resumo-sessao');
    expect(screen.getByLabelText('Incluir a comparação com a avaliação anterior (ainda não há)'), 'sem avaliação anterior a comparação fica desligada').toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Gerar PDF da sessão/ }));
    await waitFor(() => expect(h.gerarSessao).toHaveBeenCalledTimes(1));
    const dados = h.gerarSessao.mock.calls[0][0];
    expect(dados.paciente).toBe('Mateus Souza');
    expect(dados.idadeAnos).toBe(9);
    expect(dados.profissional).toBe('Rafael Lima · CREFITO 1234-F');
    expect(dados.data).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    expect(dados.vistas.map((v: { posicao: string }) => v.posicao)).toEqual(['frente', 'perfil_d']);
    expect(dados.vistas.map((v: { vistaNome: string }) => v.vistaNome)).toEqual(['Frente', 'Perfil direito']);
    for (const v of dados.vistas) {
      expect(v.medidas.length).toBeGreaterThan(0);
      expect(v.metodo).toBe('automatica_conferida');
      expect(v.pontos.sugeridas.length).toBeGreaterThan(0);
      expect(v.pontos.ajustadas).toEqual([]);
      expect(v.pontos.soMao).toEqual([]);
      expect(v.imagem).toBe('data:image/jpeg;base64,AAAA');
      expect(v.anterior).toBeNull();
      expect(v.avisos).toBeUndefined();
    }
    expect(dados.avisosGerais).toBeUndefined();
    await waitFor(() => expect(h.entregar).toHaveBeenCalledWith(expect.objectContaining({ nome: 'Analise_angular_sessao_MATEUS.pdf', pacienteId: 'p1' })));

    fireEvent.click(screen.getByLabelText('Incluir as fotos'));
    fireEvent.click(screen.getByRole('button', { name: /Gerar PDF da sessão/ }));
    await waitFor(() => expect(h.gerarSessao).toHaveBeenCalledTimes(2));
    expect(h.gerarSessao.mock.calls[1][0].vistas.every((v: { imagem: string | null }) => v.imagem === null)).toBe(true);
  });

  it('o PDF e o resumo de uma posição só (sessão de uma posição) funcionam', async () => {
    renderizar();
    await carregarFoto(corpoFrente());
    fireEvent.click(screen.getByRole('button', { name: /Resumo da sessão/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Gerar PDF da sessão/ }));
    await waitFor(() => expect(h.gerarSessao).toHaveBeenCalledTimes(1));
    expect(h.gerarSessao.mock.calls[0][0].vistas.map((v: { posicao: string }) => v.posicao)).toEqual(['frente']);
    expect(h.gerarSessao.mock.calls[0][0].paciente).toBe('Paciente');
  });

  it('sem nenhuma medida o PDF da sessão fica desligado', async () => {
    renderizar();
    fireEvent.click(screen.getByRole('button', { name: /Resumo da sessão/ }));
    expect(await screen.findByRole('button', { name: /Gerar PDF da sessão/ })).toBeDisabled();
  });

  it('"Começar uma nova sessão" pede confirmação e esvazia a sessão', async () => {
    renderizar();
    await carregarFoto();
    fireEvent.click(screen.getByRole('button', { name: /Resumo da sessão/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Começar uma nova sessão' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Começar nova sessão' }));
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('sem_foto'));
  });
});

describe('atalho "PDF da sessão (4 posições)" na tela de cada posição', () => {
  const botaoDaSessao = () => screen.getByRole('button', { name: /PDF da sessão \(4 posições\)/ });
  const botaoDaPosicao = () => screen.getByRole('button', { name: /PDF desta posição/ });
  const comFotosNoPdf = () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ctxFalso() as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(() => 'data:image/jpeg;base64,AAAA');
  };
  const posicoesDoPdf = (chamada: number) => h.gerarSessao.mock.calls[chamada][0].vistas.map((v: { posicao: string }) => v.posicao);
  const pdfPronto = { blob: new Blob(['pdf']), nome: 'Analise_angular_sessao_MATEUS.pdf' };

  it('aparece logo depois de "PDF desta posição" e antes de "Baixar imagem", nas quatro posições', async () => {
    renderizar('p1');
    const corpos: [RegExp, Landmark[]][] = [[/Frente/, corpoFrente()], [/Perfil direito/, corpoPerfil('D')], [/Perfil esquerdo/, corpoPerfil('E')], [/Costas/, corpoFrente()]];
    for (const [nome, corpo] of corpos) {
      fireEvent.click(aba(nome));
      await carregarFoto(corpo);
      expect(botaoDaPosicao().nextElementSibling).toBe(botaoDaSessao());
      expect(botaoDaSessao().nextElementSibling).toHaveTextContent('Baixar imagem');
      expect(botaoDaSessao()).toBeEnabled();
    }
  });

  it('gera o mesmo PDF da sessão que o resumo gera (mesmos dados), e não o PDF de uma posição só', async () => {
    comFotosNoPdf();
    renderizar('p1');
    await carregarFoto(corpoFrente());
    fireEvent.click(aba(/Perfil direito/));
    await carregarFoto(corpoPerfil('D'));

    fireEvent.click(botaoDaSessao());
    await waitFor(() => expect(h.gerarSessao).toHaveBeenCalledTimes(1));
    expect(h.gerarPosicao).not.toHaveBeenCalled();
    const dados = h.gerarSessao.mock.calls[0][0];
    expect(posicoesDoPdf(0)).toEqual(['frente', 'perfil_d']);
    await waitFor(() => expect(h.entregar).toHaveBeenCalledWith(expect.objectContaining({ nome: 'Analise_angular_sessao_MATEUS.pdf', pacienteId: 'p1', titulo: 'Análise angular da sessão' })));
    await waitFor(() => expect(botaoDaSessao()).toBeEnabled());

    fireEvent.click(screen.getByRole('button', { name: /Resumo da sessão/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Gerar PDF da sessão/ }));
    await waitFor(() => expect(h.gerarSessao).toHaveBeenCalledTimes(2));
    expect(h.gerarSessao.mock.calls[1][0]).toEqual(dados);
  });

  it('o PDF de uma posição só continua gerando só a posição da tela', async () => {
    renderizar('p1');
    await carregarFoto(corpoFrente());
    fireEvent.click(botaoDaPosicao());
    await waitFor(() => expect(h.gerarPosicao).toHaveBeenCalledTimes(1));
    expect(h.gerarSessao).not.toHaveBeenCalled();
  });

  it('respeita a caixinha "Incluir a foto com as marcações" que está na mesma tela', async () => {
    comFotosNoPdf();
    renderizar('p1');
    await carregarFoto(corpoFrente());
    fireEvent.click(botaoDaSessao());
    await waitFor(() => expect(h.gerarSessao).toHaveBeenCalledTimes(1));
    expect(h.gerarSessao.mock.calls[0][0].vistas.map((v: { imagem: string | null }) => v.imagem)).toEqual(['data:image/jpeg;base64,AAAA']);
    await waitFor(() => expect(botaoDaSessao()).toBeEnabled());

    fireEvent.click(screen.getByLabelText('Incluir a foto com as marcações'));
    fireEvent.click(botaoDaSessao());
    await waitFor(() => expect(h.gerarSessao).toHaveBeenCalledTimes(2));
    expect(h.gerarSessao.mock.calls[1][0].vistas.map((v: { imagem: string | null }) => v.imagem)).toEqual([null]);
  });

  it('fica desligado enquanto nenhuma posição tem medidas e liga quando outra posição tem, mesmo que a desta tela não tenha', async () => {
    renderizar('p1');
    await carregarFoto(null);
    expect(botaoDaPosicao()).toBeDisabled();
    expect(botaoDaSessao()).toBeDisabled();

    fireEvent.click(aba(/Perfil direito/));
    await carregarFoto(corpoPerfil('D'));
    expect(botaoDaSessao()).toBeEnabled();

    fireEvent.click(aba(/Frente/));
    expect(botaoDaPosicao()).toBeDisabled();
    expect(botaoDaSessao()).toBeEnabled();
    fireEvent.click(botaoDaSessao());
    await waitFor(() => expect(h.gerarSessao).toHaveBeenCalledTimes(1));
    expect(posicoesDoPdf(0)).toEqual(['perfil_d']);
  });

  it('sem paciente também funciona, só que sem o vínculo com o cadastro', async () => {
    renderizar();
    await carregarFoto(corpoFrente());
    fireEvent.click(botaoDaSessao());
    await waitFor(() => expect(h.gerarSessao).toHaveBeenCalledTimes(1));
    expect(h.gerarSessao.mock.calls[0][0].paciente).toBe('Paciente');
    await waitFor(() => expect(h.entregar).toHaveBeenCalledWith(expect.objectContaining({ pacienteId: null })));
  });

  it('enquanto gera, os dois botões de PDF ficam desligados e só o que foi tocado mostra o círculo girando', async () => {
    renderizar('p1');
    await carregarFoto(corpoFrente());
    const girando = (b: HTMLElement) => b.querySelector('svg.animate-spin') !== null;

    let liberarSessao: (r: typeof pdfPronto) => void = () => {};
    h.gerarSessao.mockImplementation(() => new Promise<typeof pdfPronto>((ok) => { liberarSessao = ok; }));
    fireEvent.click(botaoDaSessao());
    await waitFor(() => expect(botaoDaSessao()).toBeDisabled());
    expect(botaoDaPosicao()).toBeDisabled();
    expect(girando(botaoDaSessao())).toBe(true);
    expect(girando(botaoDaPosicao())).toBe(false);
    liberarSessao(pdfPronto);
    await waitFor(() => expect(botaoDaSessao()).toBeEnabled());
    expect(girando(botaoDaSessao())).toBe(false);

    let liberarPosicao: (r: typeof pdfPronto) => void = () => {};
    h.gerarPosicao.mockImplementation(() => new Promise<typeof pdfPronto>((ok) => { liberarPosicao = ok; }));
    fireEvent.click(botaoDaPosicao());
    await waitFor(() => expect(botaoDaPosicao()).toBeDisabled());
    expect(botaoDaSessao()).toBeDisabled();
    expect(girando(botaoDaPosicao())).toBe(true);
    expect(girando(botaoDaSessao())).toBe(false);
    liberarPosicao(pdfPronto);
    await waitFor(() => expect(botaoDaPosicao()).toBeEnabled());
    expect(girando(botaoDaPosicao())).toBe(false);
  });

  it('se o PDF falhar, avisa e deixa tentar de novo (o círculo para de girar)', async () => {
    renderizar('p1');
    await carregarFoto(corpoFrente());
    h.gerarSessao.mockRejectedValueOnce(new Error('sem memória'));
    fireEvent.click(botaoDaSessao());
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith('Não consegui gerar o PDF.'));
    await waitFor(() => expect(botaoDaSessao()).toBeEnabled());
    expect(botaoDaSessao().querySelector('svg.animate-spin')).toBeNull();
    expect(h.entregar).not.toHaveBeenCalled();

    fireEvent.click(botaoDaSessao());
    await waitFor(() => expect(h.gerarSessao).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(h.entregar).toHaveBeenCalledTimes(1));
  });
});

describe('comparar com a avaliação anterior', () => {
  const meds = (graus: number, texto: string, id = 'ombros') => [{ id, graus, texto }];
  const extras = (vista: string, medidas: unknown[], mais: Record<string, unknown> = {}) => ({ vista, medidas, metodo: 'marcacao_manual', nivel_graus: null, escala_cm_por_px: null, opcoes: {}, ...mais });
  const nota = (id: string, created_at: string, dados_extras: unknown) => ({ id, created_at, paciente_id: 'p1', terapeuta_id: 'prof-1', tipo: 'analise_angular', titulo: 'x', descricao: 'x', dados_extras });
  const sessao = (id: string, iniciadaEm: string) => ({ id, ordem: 1, previstas: ['frente', 'perfil_d'], iniciadaEm });
  // A caixinha diz com qual avaliação a comparação do PDF é feita.
  const COMPARAR_COM_ABRIL = 'Incluir a comparação com a avaliação de 01/04/2026';
  const AVISO_DE_NIVEL = 'Frente: na avaliação anterior a foto foi nivelada (correção de 1,8°); nesta não consta correção de nível. Os ângulos podem não ser comparáveis.';
  const AVISO_DO_PERFIL = 'Perfil direito: estava na avaliação anterior e ainda não foi feita nesta.';
  // Anterior que, comparada, gera os dois tipos de aviso: o da posição (nível) e o geral (posição que só estava nela).
  const ANTERIOR_COM_AVISOS = [
    nota('a1', '2026-04-01T12:00:00Z', extras('frente', meds(6, 'Linha dos ombros: 6,0° com a horizontal, lado direito mais alto.'), { esquema: 2, versao_pontos: 2, nivel_graus: 1.8, sessao: sessao('s-9', '2026-04-01T12:00:00.000Z') })),
    nota('a2', '2026-04-01T12:05:00Z', extras('perfil', meds(3, 'Inclinação do tronco: 3,0°.', 'tronco-perfil'), { esquema: 2, lado_perfil: 'D', sessao: sessao('s-9', '2026-04-01T12:00:00.000Z') })),
  ];
  const botaoDaPosicaoPdf = () => screen.getByRole('button', { name: /PDF desta posição/ });
  const botaoDaSessaoPdf = () => screen.getByRole('button', { name: /PDF da sessão \(4 posições\)/ });
  const NOTAS = [
    nota('n1', '2026-02-01T12:00:00Z', extras('frente', meds(5, 'Linha dos ombros: 5,0° com a horizontal, lado direito mais alto.'))),
    nota('n2', '2026-03-01T12:00:00Z', extras('frente', meds(6, 'Linha dos ombros: 6,0° com a horizontal, lado direito mais alto.'), { esquema: 2, sessao: sessao('s-1', '2026-03-01T12:00:00.000Z') })),
    nota('n3', '2026-03-01T12:05:00Z', extras('perfil', meds(3, 'Inclinação do tronco: 3,0°.', 'tronco-perfil'), { esquema: 2, lado_perfil: 'D', sessao: sessao('s-1', '2026-03-01T12:00:00.000Z') })),
    nota('n4', '2026-01-10T12:00:00Z', extras('perfil', meds(4, 'Inclinação do tronco: 4,0°.', 'tronco-perfil'))),
    nota('v1', '2026-03-05T12:00:00Z', { metodo: 'video_gesto', gesto: 'agachamento', capturas: [] }),
  ];

  it('oferece as avaliações com data e número de posições, usa a mais recente e mostra antes, agora e variação sem classificar', async () => {
    renderizar('p1', NOTAS);
    await carregarFoto(corpoFrente());
    const cartao = within(await screen.findByTestId('comparar-anterior'));
    const seletor = await cartao.findByLabelText('Avaliação anterior');
    await waitFor(() => expect(within(seletor).getAllByRole('option')).toHaveLength(2));
    expect(within(seletor).getAllByRole('option').map((o) => o.textContent)).toEqual(['01/03/2026 · 2 posições (mais recente)', '01/02/2026 · 1 posição']);
    const linha = cartao.getByText('Desnível dos ombros').closest('tr')!;
    expect(linha).toHaveTextContent('6,0°');
    expect(linha).toHaveTextContent('8,5°');
    expect(linha).toHaveTextContent('+2,5°');

    fireEvent.change(seletor, { target: { value: 'n1' } });
    await waitFor(() => expect(cartao.getByText('Desnível dos ombros').closest('tr')).toHaveTextContent('+3,5°'));
    expect(cartao.getByText('Desnível dos ombros').closest('tr')).toHaveTextContent('5,0°');
    expect(screen.getByTestId('comparar-anterior').textContent).not.toMatch(/melhorou|piorou|normal|alterad/i);
  });

  it('o PDF da sessão leva os mesmos avisos de comparabilidade que a tela mostra: nível diferente na posição e posição que só estava na anterior', async () => {
    const ANTERIOR = [
      nota('a1', '2026-04-01T12:00:00Z', extras('frente', meds(6, 'Linha dos ombros: 6,0° com a horizontal, lado direito mais alto.'), { esquema: 2, versao_pontos: 2, nivel_graus: 1.8, sessao: sessao('s-9', '2026-04-01T12:00:00.000Z') })),
      nota('a2', '2026-04-01T12:05:00Z', extras('perfil', meds(3, 'Inclinação do tronco: 3,0°.', 'tronco-perfil'), { esquema: 2, lado_perfil: 'D', sessao: sessao('s-9', '2026-04-01T12:00:00.000Z') })),
    ];
    renderizar('p1', ANTERIOR);
    await carregarFoto(corpoFrente());
    fireEvent.click(screen.getByRole('button', { name: /Resumo da sessão/ }));
    const bloco = within(await screen.findByTestId('comparacao-sessao'));
    await bloco.findByText(/Comparando com a avaliação de 01\/04\/2026/);
    fireEvent.click(screen.getByLabelText(COMPARAR_COM_ABRIL));
    fireEvent.click(screen.getByRole('button', { name: /Gerar PDF da sessão/ }));
    await waitFor(() => expect(h.gerarSessao).toHaveBeenCalledTimes(1));
    const dados = h.gerarSessao.mock.calls[0][0];
    const avisoDaPosicao = 'Frente: na avaliação anterior a foto foi nivelada (correção de 1,8°); nesta não consta correção de nível. Os ângulos podem não ser comparáveis.';
    const avisoGeral = 'Perfil direito: estava na avaliação anterior e ainda não foi feita nesta.';
    expect(dados.vistas[0].avisos).toEqual([avisoDaPosicao]);
    expect(dados.avisosGerais).toEqual([avisoGeral]);
    // São as frases que a tela mostra.
    expect(within(screen.getByTestId('comparacao-frente')).getByText(avisoDaPosicao)).toBeInTheDocument();
    expect(bloco.getByText(avisoGeral)).toBeInTheDocument();
    expect(dados.vistas[0].anterior.data).toBe('01/04/2026');
  });

  it('o atalho da tela da posição gera o PDF da sessão com a mesma comparação (e os mesmos avisos) do botão do resumo', async () => {
    const ANTERIOR = [
      nota('a1', '2026-04-01T12:00:00Z', extras('frente', meds(6, 'Linha dos ombros: 6,0° com a horizontal, lado direito mais alto.'), { esquema: 2, versao_pontos: 2, nivel_graus: 1.8, sessao: sessao('s-9', '2026-04-01T12:00:00.000Z') })),
      nota('a2', '2026-04-01T12:05:00Z', extras('perfil', meds(3, 'Inclinação do tronco: 3,0°.', 'tronco-perfil'), { esquema: 2, lado_perfil: 'D', sessao: sessao('s-9', '2026-04-01T12:00:00.000Z') })),
    ];
    renderizar('p1', ANTERIOR);
    await carregarFoto(corpoFrente());
    await within(await screen.findByTestId('comparar-anterior')).findByText(/Frente: na avaliação anterior a foto foi nivelada/);
    fireEvent.click(screen.getByLabelText(COMPARAR_COM_ABRIL));
    fireEvent.click(screen.getByRole('button', { name: /PDF da sessão \(4 posições\)/ }));
    await waitFor(() => expect(h.gerarSessao).toHaveBeenCalledTimes(1));
    const dados = h.gerarSessao.mock.calls[0][0];
    expect(dados.vistas[0].anterior.data).toBe('01/04/2026');
    expect(dados.vistas[0].avisos).toHaveLength(1);
    expect(dados.avisosGerais).toEqual(['Perfil direito: estava na avaliação anterior e ainda não foi feita nesta.']);

    fireEvent.click(screen.getByRole('button', { name: /Resumo da sessão/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Gerar PDF da sessão/ }));
    await waitFor(() => expect(h.gerarSessao).toHaveBeenCalledTimes(2));
    expect(h.gerarSessao.mock.calls[1][0]).toEqual(dados);
  });

  it('o atalho segue a avaliação anterior que o resumo escolheria, e não a que a posição da tela usaria sozinha', async () => {
    const DE_MARCO = nota('b1', '2026-03-01T12:00:00Z', extras('frente', meds(6, 'Linha dos ombros: 6,0° com a horizontal, lado direito mais alto.'), { esquema: 2, versao_pontos: 2, sessao: sessao('s-8', '2026-03-01T12:00:00.000Z') }));
    const DE_ABRIL = nota('b2', '2026-04-01T12:00:00Z', extras('perfil', meds(3, 'Inclinação do tronco: 3,0°.', 'tronco-perfil'), { esquema: 2, lado_perfil: 'D', sessao: sessao('s-9', '2026-04-01T12:00:00.000Z') }));
    renderizar('p1', [DE_MARCO, DE_ABRIL]);
    await carregarFoto(corpoFrente());
    fireEvent.click(aba(/Perfil direito/));
    await carregarFoto(corpoPerfil('D'));
    fireEvent.click(aba(/Frente/));
    await screen.findByTestId('comparar-anterior');
    // Sozinha, a frente se compararia com a avaliação de março (a única que tem a frente); o PDF da sessão usa a de abril, como o resumo.
    // A caixinha diz as duas, para a pessoa não achar que o PDF da sessão compara com a de março.
    fireEvent.click(screen.getByLabelText('Incluir a comparação com a avaliação de 01/03/2026 (o PDF da sessão usa a avaliação de 01/04/2026)'));
    fireEvent.click(screen.getByRole('button', { name: /PDF da sessão \(4 posições\)/ }));
    await waitFor(() => expect(h.gerarSessao).toHaveBeenCalledTimes(1));
    const dados = h.gerarSessao.mock.calls[0][0];
    const vista = (posicao: string) => dados.vistas.find((v: { posicao: string }) => v.posicao === posicao);
    expect(vista('frente').anterior).toBeNull();
    expect(vista('perfil_d').anterior.data).toBe('01/04/2026');

    fireEvent.click(screen.getByRole('button', { name: /Resumo da sessão/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Gerar PDF da sessão/ }));
    await waitFor(() => expect(h.gerarSessao).toHaveBeenCalledTimes(2));
    expect(h.gerarSessao.mock.calls[1][0]).toEqual(dados);
  });

  it('o PDF desta posição leva os mesmos avisos que a tela mostra na comparação da posição, e nenhum quando é comparável', async () => {
    const aviso = 'Frente: na avaliação anterior a foto foi nivelada (correção de 1,8°); nesta não consta correção de nível. Os ângulos podem não ser comparáveis.';
    renderizar('p1', [nota('a1', '2026-04-01T12:00:00Z', extras('frente', meds(6, 'Linha dos ombros: 6,0° com a horizontal, lado direito mais alto.'), { esquema: 2, versao_pontos: 2, nivel_graus: 1.8, sessao: sessao('s-9', '2026-04-01T12:00:00.000Z') }))]);
    await carregarFoto(corpoFrente());
    const cartao = within(await screen.findByTestId('comparar-anterior'));
    expect(await cartao.findByText(aviso)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(COMPARAR_COM_ABRIL));
    fireEvent.click(screen.getByRole('button', { name: /PDF desta posição/ }));
    await waitFor(() => expect(h.gerarPosicao).toHaveBeenCalledTimes(1));
    expect(h.gerarPosicao.mock.calls[0][0].avisos).toEqual([aviso]);
    expect(h.gerarPosicao.mock.calls[0][0].anterior).toMatchObject({ data: '01/04/2026' });
  });

  it('avaliação anterior gravada antes da mudança de referência dos ombros: a tela e o PDF desta posição avisam com as mesmas palavras', async () => {
    const aviso = 'Frente: o desnível dos ombros foi marcado com referências diferentes (na anterior: o centro do ombro sugerido pelo modelo; nesta: a margem superior do ombro). A diferença pode não refletir mudança real.';
    renderizar('p1', [nota('a1', '2026-04-01T12:00:00Z', extras('frente', meds(6, 'Linha dos ombros: 6,0° com a horizontal, lado direito mais alto.'), { esquema: 2, sessao: sessao('s-9', '2026-04-01T12:00:00.000Z') }))]);
    await carregarFoto(corpoFrente());
    const cartao = within(await screen.findByTestId('comparar-anterior'));
    expect(await cartao.findByText(aviso)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(COMPARAR_COM_ABRIL));
    fireEvent.click(screen.getByRole('button', { name: /PDF desta posição/ }));
    await waitFor(() => expect(h.gerarPosicao).toHaveBeenCalledTimes(1));
    expect(h.gerarPosicao.mock.calls[0][0].avisos).toEqual([aviso]);
  });

  it('o PDF desta posição, sem aviso a dar, leva a comparação e não leva a lista de avisos', async () => {
    renderizar('p1', [nota('a1', '2026-04-01T12:00:00Z', extras('frente', meds(6, 'Linha dos ombros: 6,0° com a horizontal, lado direito mais alto.'), { esquema: 2, versao_pontos: 2, sessao: sessao('s-9', '2026-04-01T12:00:00.000Z') }))]);
    await carregarFoto(corpoFrente());
    await within(await screen.findByTestId('comparar-anterior')).findByLabelText('Avaliação anterior');
    fireEvent.click(screen.getByLabelText(COMPARAR_COM_ABRIL));
    fireEvent.click(screen.getByRole('button', { name: /PDF desta posição/ }));
    await waitFor(() => expect(h.gerarPosicao).toHaveBeenCalledTimes(1));
    expect(h.gerarPosicao.mock.calls[0][0].anterior).toMatchObject({ data: '01/04/2026' });
    expect(h.gerarPosicao.mock.calls[0][0].avisos).toBeUndefined();
  });

  it('a comparação nos PDFs começa desligada: com avaliação anterior, os dois saem sem ela e sem os avisos dela, e a comparação da tela continua igual', async () => {
    renderizar('p1', ANTERIOR_COM_AVISOS);
    await carregarFoto(corpoFrente());
    await within(await screen.findByTestId('comparar-anterior')).findByText(AVISO_DE_NIVEL);
    const caixinha = screen.getByLabelText(COMPARAR_COM_ABRIL);
    expect(caixinha).not.toBeChecked();
    expect(caixinha).toBeEnabled();

    fireEvent.click(botaoDaPosicaoPdf());
    await waitFor(() => expect(h.gerarPosicao).toHaveBeenCalledTimes(1));
    expect(h.gerarPosicao.mock.calls[0][0].anterior).toBeNull();
    expect(h.gerarPosicao.mock.calls[0][0].avisos).toBeUndefined();
    await waitFor(() => expect(botaoDaSessaoPdf()).toBeEnabled());

    fireEvent.click(botaoDaSessaoPdf());
    await waitFor(() => expect(h.gerarSessao).toHaveBeenCalledTimes(1));
    const dados = h.gerarSessao.mock.calls[0][0];
    for (const v of dados.vistas) {
      expect(v.anterior, v.posicao).toBeNull();
      expect(v.avisos, v.posicao).toBeUndefined();
    }
    expect(dados.avisosGerais).toBeUndefined();
    await waitFor(() => expect(botaoDaSessaoPdf()).toBeEnabled());

    fireEvent.click(screen.getByRole('button', { name: /Resumo da sessão/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Gerar PDF da sessão/ }));
    await waitFor(() => expect(h.gerarSessao).toHaveBeenCalledTimes(2));
    expect(h.gerarSessao.mock.calls[1][0], 'o botão do resumo gera o mesmo PDF').toEqual(dados);
    const bloco = within(screen.getByTestId('comparacao-sessao'));
    expect(bloco.getByText(/Comparando com a avaliação de 01\/04\/2026/), 'a comparação do resumo na tela não depende da caixinha').toBeInTheDocument();
    expect(bloco.getByText(AVISO_DO_PERFIL)).toBeInTheDocument();
  });

  it('marcando a caixinha, o PDF da posição leva a comparação e os avisos; desmarcando, volta a sair sem', async () => {
    renderizar('p1', ANTERIOR_COM_AVISOS);
    await carregarFoto(corpoFrente());
    await within(await screen.findByTestId('comparar-anterior')).findByText(AVISO_DE_NIVEL);

    fireEvent.click(screen.getByLabelText(COMPARAR_COM_ABRIL));
    expect(screen.getByLabelText(COMPARAR_COM_ABRIL)).toBeChecked();
    fireEvent.click(botaoDaPosicaoPdf());
    await waitFor(() => expect(h.gerarPosicao).toHaveBeenCalledTimes(1));
    expect(h.gerarPosicao.mock.calls[0][0]).toMatchObject({ anterior: { data: '01/04/2026' }, avisos: [AVISO_DE_NIVEL] });
    await waitFor(() => expect(botaoDaPosicaoPdf()).toBeEnabled());

    fireEvent.click(screen.getByLabelText(COMPARAR_COM_ABRIL));
    expect(screen.getByLabelText(COMPARAR_COM_ABRIL)).not.toBeChecked();
    fireEvent.click(botaoDaPosicaoPdf());
    await waitFor(() => expect(h.gerarPosicao).toHaveBeenCalledTimes(2));
    expect(h.gerarPosicao.mock.calls[1][0].anterior).toBeNull();
    expect(h.gerarPosicao.mock.calls[1][0].avisos).toBeUndefined();
  });

  it('a caixinha é uma só: marcada na tela da posição, aparece marcada no resumo, e o PDF da sessão leva a comparação (desmarcada lá, sai sem)', async () => {
    renderizar('p1', ANTERIOR_COM_AVISOS);
    await carregarFoto(corpoFrente());
    await within(await screen.findByTestId('comparar-anterior')).findByText(AVISO_DE_NIVEL);
    fireEvent.click(screen.getByLabelText(COMPARAR_COM_ABRIL));

    fireEvent.click(screen.getByRole('button', { name: /Resumo da sessão/ }));
    await screen.findByTestId('resumo-sessao');
    expect(screen.getByLabelText(COMPARAR_COM_ABRIL)).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: /Gerar PDF da sessão/ }));
    await waitFor(() => expect(h.gerarSessao).toHaveBeenCalledTimes(1));
    expect(h.gerarSessao.mock.calls[0][0].vistas[0].anterior.data).toBe('01/04/2026');
    expect(h.gerarSessao.mock.calls[0][0].avisosGerais).toEqual([AVISO_DO_PERFIL]);
    await waitFor(() => expect(screen.getByRole('button', { name: /Gerar PDF da sessão/ })).toBeEnabled());

    fireEvent.click(screen.getByLabelText(COMPARAR_COM_ABRIL));
    fireEvent.click(screen.getByRole('button', { name: /Gerar PDF da sessão/ }));
    await waitFor(() => expect(h.gerarSessao).toHaveBeenCalledTimes(2));
    expect(h.gerarSessao.mock.calls[1][0].vistas[0].anterior).toBeNull();
    expect(h.gerarSessao.mock.calls[1][0].avisosGerais).toBeUndefined();
  });

  it('sem paciente não há avaliação anterior para escolher e a caixinha nem aparece', async () => {
    renderizar();
    await carregarFoto(corpoFrente());
    expect(screen.queryByLabelText(/Incluir a comparação/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Resumo da sessão/ }));
    await screen.findByTestId('resumo-sessao');
    expect(screen.queryByLabelText(/Incluir a comparação/)).toBeNull();
  });

  it('paciente sem avaliação anterior: a caixinha fica desligada e diz que ainda não há', async () => {
    renderizar('p1');
    await carregarFoto(corpoFrente());
    const caixinha = await screen.findByLabelText('Incluir a comparação com a avaliação anterior (ainda não há)');
    expect(caixinha).toBeDisabled();
    expect(caixinha).not.toBeChecked();
  });

  it('trocar de paciente desliga a caixinha: a comparação de um paciente não vai marcada para o outro', async () => {
    renderizar('p1', ANTERIOR_COM_AVISOS);
    await carregarFoto(corpoFrente());
    await within(await screen.findByTestId('comparar-anterior')).findByText(AVISO_DE_NIVEL);
    fireEvent.click(screen.getByLabelText(COMPARAR_COM_ABRIL));
    expect(screen.getByLabelText(COMPARAR_COM_ABRIL)).toBeChecked();

    fireEvent.change(screen.getByLabelText('Paciente'), { target: { value: 'p2' } });
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Trocar e reiniciar' }));
    await waitFor(() => expect(screen.getByLabelText('Paciente')).toHaveValue('p2'));
    fireEvent.change(screen.getByLabelText('Paciente'), { target: { value: 'p1' } });
    await waitFor(() => expect(screen.getByLabelText('Paciente')).toHaveValue('p1'));
    await carregarFoto(corpoFrente());
    await within(await screen.findByTestId('comparar-anterior')).findByText(AVISO_DE_NIVEL);
    expect(screen.getByLabelText(COMPARAR_COM_ABRIL)).not.toBeChecked();
  });

  it('"Começar uma nova sessão" desliga a caixinha', async () => {
    renderizar('p1', ANTERIOR_COM_AVISOS);
    await carregarFoto(corpoFrente());
    await within(await screen.findByTestId('comparar-anterior')).findByText(AVISO_DE_NIVEL);
    fireEvent.click(screen.getByLabelText(COMPARAR_COM_ABRIL));

    fireEvent.click(screen.getByRole('button', { name: /Resumo da sessão/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Começar uma nova sessão' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Começar nova sessão' }));
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('sem_foto'));
    await carregarFoto(corpoFrente());
    await within(await screen.findByTestId('comparar-anterior')).findByText(AVISO_DE_NIVEL);
    expect(screen.getByLabelText(COMPARAR_COM_ABRIL)).not.toBeChecked();
  });

  it('o PDF desta posição leva a posição da foto e a idade do paciente, para as hipóteses de músculos', async () => {
    renderizar('p1');
    await carregarFoto(corpoFrente());
    fireEvent.click(screen.getByRole('button', { name: /PDF desta posição/ }));
    await waitFor(() => expect(h.gerarPosicao).toHaveBeenCalledTimes(1));
    expect(h.gerarPosicao.mock.calls[0][0]).toMatchObject({ paciente: 'Mateus Souza', posicaoDoLaudo: 'frente', idadeAnos: 9 });
  });

  it('o perfil de nota antiga (sem lado) nunca é oferecido para perfil direito ou esquerdo, e a tela explica', async () => {
    renderizar('p1', NOTAS);
    fireEvent.click(aba(/Perfil direito/));
    await carregarFoto(corpoPerfil('D'));
    const cartao = within(await screen.findByTestId('comparar-anterior'));
    const seletor = await cartao.findByLabelText('Avaliação anterior');
    await waitFor(() => expect(within(seletor).getAllByRole('option')).toHaveLength(1));
    expect(within(seletor).getByRole('option')).toHaveTextContent('01/03/2026 · 2 posições');
    expect(cartao.getByText(/análises antigas de perfil sem o lado informado/)).toBeInTheDocument();

    fireEvent.click(aba(/Perfil esquerdo/));
    await carregarFoto(corpoPerfil('E'));
    expect(await screen.findByText(/Ainda não há análise angular de perfil esquerdo registrada/)).toBeInTheDocument();
  });

  it('no resumo, compara a sessão toda com a avaliação anterior mais recente, posição por posição', async () => {
    renderizar('p1', NOTAS);
    await carregarFoto(corpoFrente());
    fireEvent.click(aba(/Perfil direito/));
    await carregarFoto(corpoPerfil('D'));
    fireEvent.click(screen.getByRole('button', { name: /Resumo da sessão/ }));
    const bloco = within(await screen.findByTestId('comparacao-sessao'));
    expect(await bloco.findByText(/Comparando com a avaliação de 01\/03\/2026/)).toBeInTheDocument();
    expect(bloco.getByTestId('comparacao-frente')).toHaveTextContent('+2,5°');
    expect(bloco.getByTestId('comparacao-perfil_d')).toBeInTheDocument();
    expect(bloco.getAllByText(/Não estava marcada na avaliação anterior/, { selector: 'span' }).length).toBeGreaterThan(0);
  });

  it('a sessão em andamento não aparece como "avaliação anterior" de si mesma depois de salva', async () => {
    renderizar('p1', NOTAS);
    await carregarFoto(corpoFrente());
    await within(await screen.findByTestId('comparar-anterior')).findByLabelText('Avaliação anterior');
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(estadoDaAba(/Frente/)).toBe('salva'));
    const seletor = await within(screen.getByTestId('comparar-anterior')).findByLabelText('Avaliação anterior');
    await waitFor(() => expect(within(seletor).getAllByRole('option')).toHaveLength(2));
  });

  it('a consulta do histórico é só do tipo e do paciente e pede bem mais que 20 notas (a lista mistura vídeo e foto)', async () => {
    renderizar('p1', NOTAS);
    await carregarFoto();
    await waitFor(() => expect(h.banco.operacoes.some((o) => o.tipo === 'select' && o.tabela === 'notas_prontuario')).toBe(true));
    const consulta = h.banco.operacoes.find((o) => o.tipo === 'select' && o.tabela === 'notas_prontuario')!;
    expect(consulta.filtros).toContainEqual(['eq', 'tipo', 'analise_angular']);
    expect(consulta.filtros).toContainEqual(['eq', 'paciente_id', 'p1']);
    expect(h.limites.length).toBeGreaterThan(0);
    expect(Math.min(...h.limites)).toBeGreaterThanOrEqual(100);
    expect(LIMITE_DO_HISTORICO).toBeGreaterThan(20);
  });
});

describe('pontos estimados: ombros pelo contorno do corpo e pelve por conferir', () => {
  beforeEach(() => { prepararGestos(); });

  // Máscara de 200 x 300 (a proporção da foto de 1000 x 1500): tronco entre 25% e 75% da largura, com a borda de cima 50 px (da foto) acima do
  // centro de cada ombro do modelo (ombro D em y = 450 e E em y = 480, na foto).
  const silhuetaDoTronco = (): Silhueta => {
    const larg = 200, alt = 300;
    const v = new Float32Array(larg * alt);
    for (let j = 0; j < alt; j++) {
      for (let i = 0; i < larg; i++) {
        const topo = i < larg / 2 ? 80 : 86;
        v[j * larg + i] = i >= 50 && i < 150 && j >= topo ? 1 : 0;
      }
    }
    return silhuetaDaMascara(v, larg, alt)!;
  };

  const alca = (medida: string, i: number) => svgDaFoto().querySelector(`[data-ponto="${medida}:${i}"]`) as SVGGElement;
  const estimada = (medida: string, i: number) => alca(medida, i).getAttribute('data-estimado') === 'sim';
  const centro = (medida: string, i: number) => {
    const c = alca(medida, i).querySelector('circle')!;
    return { x: Number(c.getAttribute('cx')), y: Number(c.getAttribute('cy')) };
  };
  function arrastarAlca(medida: string, i: number, dx: number, dy: number) {
    const { x, y } = centro(medida, i);
    fireEvent.pointerDown(alca(medida, i), { clientX: x, clientY: y, pointerId: 1 });
    fireEvent.pointerMove(svgDaFoto(), { clientX: x + dx / 2, clientY: y + dy / 2, pointerId: 1 });
    fireEvent.pointerMove(svgDaFoto(), { clientX: x + dx, clientY: y + dy, pointerId: 1 });
    fireEvent.pointerUp(svgDaFoto(), { clientX: x + dx, clientY: y + dy, pointerId: 1 });
  }
  const medidasGravadas = (nota: Record<string, any>) => (nota.dados_extras.medidas as { id: string }[]).map((m) => m.id); // eslint-disable-line @typescript-eslint/no-explicit-any

  it('Automático na frente: a pelve chega como estimativa (alças ocas), sem número, e o Resultado diz o que falta', async () => {
    renderizar('p1');
    await carregarFoto();
    expect(estimada('pelve', 0)).toBe(true);
    expect(estimada('pelve', 1)).toBe(true);
    expect(screen.getByTestId('pendente-pelve')).toHaveTextContent('Desnível da pelve: falta conferir os 2 pontos (arraste cada um até a crista ilíaca; o número aparece depois).');
    expect(textoDaLista()).not.toMatch(/Desnível da pelve: \d/);
    expect(textoDaLista()).toContain('Linha dos ombros: 8,5° com a horizontal, lado direito mais alto.');
  });

  it('salvar com a pelve por conferir não grava a pelve; levar os dois pontos à crista grava o número e diz que a posição final é a marcada à mão', async () => {
    renderizar('p1');
    await carregarFoto();
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(notasGravadas()).toHaveLength(1));
    const primeira = notasGravadas()[0];
    expect(medidasGravadas(primeira)).not.toContain('pelve');
    expect(medidasGravadas(primeira)).toContain('ombros');
    expect(primeira.descricao).not.toContain('Na pelve');

    arrastarAlca('pelve', 0, 4, -10);
    expect(estimada('pelve', 0)).toBe(false);
    expect(screen.getByTestId('pendente-pelve')).toHaveTextContent('falta conferir 1 ponto (arraste o ponto até a crista ilíaca');
    arrastarAlca('pelve', 1, -4, 10);
    expect(screen.queryByTestId('pendente-pelve')).toBeNull();
    expect(textoDaLista()).toMatch(/pelve/i);

    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(operacoes('update')).toHaveLength(1));
    const nota = (operacoes('update')[0].payload as { dados_extras: { medidas: { id: string }[] }; descricao: string });
    expect(nota.dados_extras.medidas.map((m) => m.id)).toContain('pelve');
    expect(nota.descricao).toContain('Na pelve, o modelo não marca a crista ilíaca: os pontos partiram de uma estimativa pelas proporções do corpo e a posição final é a marcada à mão pelo profissional.');
  });

  const linhasEstimadas = () => screen.queryAllByTestId('pontos-estimados').map((e) => e.closest('li')?.textContent ?? '');

  it('com a silhueta do corpo, os ombros vão para a borda de cima e o Resultado avisa "estimativa: confira os pontos" até as medidas serem ajustadas', async () => {
    h.silhueta = silhuetaDoTronco();
    renderizar('p1');
    await carregarFoto();
    // O centro do ombro do modelo está em y = 450 (D) e 480 (E); a borda de cima, 50 px acima.
    expect(Math.abs(centro('ombros', 0).y - 400)).toBeLessThanOrEqual(3);
    expect(Math.abs(centro('ombros', 1).y - 430)).toBeLessThanOrEqual(3);
    // Só a linha dos ombros vem do contorno; as medidas da cabeça usam os lóbulos das orelhas e não ficam por conferir.
    const antes = linhasEstimadas();
    expect(antes).toHaveLength(1);
    expect(antes.filter((t) => t.startsWith('Linha dos ombros: 8,5° com a horizontal, lado direito mais alto.'))).toHaveLength(1);
    expect(antes.filter((t) => t.startsWith('Cabeça'))).toHaveLength(0);

    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(notasGravadas()).toHaveLength(1));
    expect(notasGravadas()[0].descricao).toContain('Os pontos dos ombros ficaram onde o contorno do corpo na foto indicou a margem superior (estimativa), sem ajuste à mão.');

    // O ombro arrastado deixa de ser estimativa: o aviso da linha dos ombros sai.
    arrastarAlca('ombros', 0, 0, 6);
    expect(linhasEstimadas()).toHaveLength(0);
  });

  it('ajustar um lóbulo da orelha não mexe na linha dos ombros, que segue por conferir', async () => {
    h.silhueta = silhuetaDoTronco();
    renderizar('p1');
    await carregarFoto();
    arrastarAlca('cabeca', 0, 0, 6);
    const depois = linhasEstimadas();
    expect(depois).toHaveLength(1);
    expect(depois[0]).toContain('Linha dos ombros');
  });

  it('sem a silhueta (o modelo não devolveu o contorno), os ombros ficam no centro da articulação e nada é marcado como estimativa de contorno', async () => {
    renderizar('p1');
    await carregarFoto();
    expect(centro('ombros', 0).y).toBeCloseTo(450, 0);
    expect(centro('ombros', 1).y).toBeCloseTo(480, 0);
    expect(screen.queryByTestId('pontos-estimados')).toBeNull();
    fireEvent.click(screen.getByTestId('salvar-posicao'));
    await waitFor(() => expect(notasGravadas()).toHaveLength(1));
    expect(notasGravadas()[0].descricao).not.toContain('contorno do corpo');
  });

  it('o Automático de novo, na mesma foto, não detecta o corpo outra vez e mantém o que já foi conferido', async () => {
    h.silhueta = silhuetaDoTronco();
    renderizar('p1');
    await carregarFoto();
    arrastarAlca('pelve', 0, 4, -10);
    arrastarAlca('pelve', 1, -4, 10);
    expect(h.detectar).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /Automático/ }));
    await waitFor(() => expect(h.sucesso.mock.calls.length + h.info.mock.calls.length).toBeGreaterThan(0));
    expect(h.detectar).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('pendente-pelve')).toBeNull();
    expect(estimada('pelve', 0)).toBe(false);
  });

  describe('curvas da coluna no perfil: cinco pontos pelo contorno das costas', () => {
    // Máscara de 200 x 300 (a proporção da foto): o ombro do modelo (y = 450) cai na linha 90 e o quadril (y = 825), na 165. O paciente olha para a
    // direita, então as costas ficam à esquerda do tronco do modelo (x = 500); o corpo desenhado é o de helpers/corpoDePerfil.
    const costas = (): Silhueta => silhuetaDePerfil({ largura: 200, altura: 300, ombro: 90, quadril: 165, costasEm: 70, espessura: 40, cifose: 0.12, lordose: 0.09, gluteo: 0.11 });
    const abrirPerfilDireito = async () => {
      renderizar('p1');
      fireEvent.click(aba(/Perfil direito/));
      await carregarFoto(corpoPerfil('D'));
    };
    const alcasDaColuna = () => [0, 1, 2, 3, 4].map((i) => centro('curvas-coluna', i));
    const FRASE = 'Os pontos da coluna ficaram onde o contorno das costas na foto indicou as curvas (estimativa de superfície), sem ajuste à mão.';
    const FRASE_CVA = 'No ângulo craniovertebral, o C7 ficou onde o contorno das costas na foto indicou (estimativa) e a orelha, onde o modelo a sugeriu, sem ajuste à mão.';

    it('com a silhueta, o Automático marca os cinco pontos sobre o contorno das costas e as duas curvas saem como estimativa a conferir', async () => {
      h.silhueta = costas();
      await abrirPerfilDireito();
      const pontos = alcasDaColuna();
      for (let i = 1; i < 5; i++) expect(pontos[i].y).toBeGreaterThan(pontos[i - 1].y);
      for (const p of pontos) expect(p.x).toBeLessThan(500);
      const linhas = linhasEstimadas();
      expect(linhas).toHaveLength(3);
      expect(linhas.filter((t) => t.startsWith('Cifose torácica'))).toHaveLength(1);
      expect(linhas.filter((t) => t.startsWith('Lordose lombar'))).toHaveLength(1);
      expect(linhas.filter((t) => t.startsWith('Ângulo craniovertebral'))).toHaveLength(1);
      for (const t of linhas) expect(t).toContain('(estimativa: confira os pontos)');
      expect(textoDaLista()).toMatch(/Cifose torácica \(estimativa de superfície\): \d+,\d° de desvio/);
    });

    it('o ângulo craniovertebral ganha o C7 do mesmo contorno (logo acima do ombro), com a orelha no lugar do tragus', async () => {
      h.silhueta = costas();
      await abrirPerfilDireito();
      const tragus = centro('cva', 0), c7 = centro('cva', 1);
      const ombro = centro('curvas-coluna', 0);
      expect(c7.x).toBeCloseTo(ombro.x, 6);
      expect(c7.y).toBeCloseTo(ombro.y, 6);
      expect(c7.y).toBeGreaterThan(tragus.y);
      expect(c7.x).toBeLessThan(tragus.x);
    });

    it('salvar com os pontos como vieram diz na nota que a coluna veio do contorno; ajustar um ponto tira o aviso e a frase', async () => {
      h.silhueta = costas();
      await abrirPerfilDireito();
      fireEvent.click(screen.getByTestId('salvar-posicao'));
      await waitFor(() => expect(notasGravadas()).toHaveLength(1));
      expect(medidasGravadas(notasGravadas()[0])).toContain('curvas-coluna');
      expect(notasGravadas()[0].descricao).toContain(FRASE);
      expect(notasGravadas()[0].descricao).toContain(FRASE_CVA);

      arrastarAlca('curvas-coluna', 1, 8, 0);
      expect(linhasEstimadas().map((t) => t.split(':')[0])).toEqual(['Ângulo craniovertebral']);
      arrastarAlca('cva', 1, 6, 0);
      expect(linhasEstimadas()).toHaveLength(0);
      fireEvent.click(screen.getByTestId('salvar-posicao'));
      await waitFor(() => expect(operacoes('update')).toHaveLength(1));
      const nota = operacoes('update')[0].payload as { descricao: string };
      expect(nota.descricao).not.toContain('Os pontos da coluna');
      expect(nota.descricao).not.toContain('No ângulo craniovertebral');
    });

    it('arrastar o C7 do ângulo craniovertebral leva junto o primeiro ponto da coluna (é o mesmo ponto do corpo): as duas medidas passam a ser do profissional', async () => {
      h.silhueta = costas();
      await abrirPerfilDireito();
      const antes = centro('curvas-coluna', 0);
      arrastarAlca('cva', 1, 6, 0);
      const depois = centro('curvas-coluna', 0);
      expect(depois.x).not.toBeCloseTo(antes.x, 1);
      expect(centro('cva', 1).x).toBeCloseTo(depois.x, 6);
      expect(centro('cva', 1).y).toBeCloseTo(depois.y, 6);
      expect(linhasEstimadas()).toHaveLength(0);
      fireEvent.click(screen.getByTestId('salvar-posicao'));
      await waitFor(() => expect(notasGravadas()).toHaveLength(1));
      expect(notasGravadas()[0].descricao).not.toContain(FRASE);
      expect(notasGravadas()[0].descricao).not.toContain('No ângulo craniovertebral');
    });

    it('arrastar só a orelha deixa o C7 como estimativa: a frase do ângulo craniovertebral continua e a da coluna também', async () => {
      h.silhueta = costas();
      await abrirPerfilDireito();
      arrastarAlca('cva', 0, 0, 5);
      expect(linhasEstimadas().map((t) => t.split(':')[0]).sort()).toEqual(['Cifose torácica (estimativa de superfície)', 'Lordose lombar (estimativa de superfície)']);
    });

    it('sem a silhueta, a coluna fica à mão e o painel "Não marquei" diz o motivo', async () => {
      await abrirPerfilDireito();
      expect(screen.getByTestId('avisos-marcacao')).toHaveTextContent('sem o contorno do corpo na foto; marque os 5 pontos à mão');
      expect(alca('curvas-coluna', 0)).toBeNull();
      expect(linhasEstimadas()).toHaveLength(0);
    });

    it('um braço atrás das costas deixa um degrau no contorno: o motivo aparece no painel e nenhum ponto da coluna é marcado', async () => {
      const s = costas();
      const dados = Uint8Array.from(s.dados);
      for (let j = 110; j < 130; j++) for (let i = 20; i < 40; i++) dados[j * s.largura + i] = 255;
      h.silhueta = { ...s, dados };
      await abrirPerfilDireito();
      expect(screen.getByTestId('avisos-marcacao')).toHaveTextContent('o contorno das costas tem um degrau (braço, mão ou cabelo fora do corpo): marque à mão');
      expect(alca('curvas-coluna', 0)).toBeNull();
    });

    it('no perfil esquerdo (paciente olhando para a esquerda, foto no espelho) as costas são lidas na borda da direita', async () => {
      h.silhueta = espelhar(costas());
      renderizar('p1');
      fireEvent.click(aba(/Perfil esquerdo/));
      await carregarFoto(corpoPerfil('E'));
      const pontos = alcasDaColuna();
      for (let i = 1; i < 5; i++) expect(pontos[i].y).toBeGreaterThan(pontos[i - 1].y);
      for (const p of pontos) expect(p.x).toBeGreaterThan(500);
      expect(linhasEstimadas()).toHaveLength(3);
      expect(centro('cva', 1).x).toBeGreaterThan(500);
    });
  });
});
