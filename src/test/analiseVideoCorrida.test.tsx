import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { criarBancoFalso, type BancoFalso } from './helpers/bancoFalso';
import type { VideoCarregado } from '../lib/angular/analiseVideo/carregarVideo';

const h = vi.hoisted(() => ({ banco: null as unknown as BancoFalso, ler: vi.fn() }));

vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: (t: string) => h.banco.from(t), rpc: (n: string, a?: Record<string, unknown>) => h.banco.rpc(n, a) } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'prof-1' }, profile: { nome: 'Rafael', sobrenome: 'Lima', crefito: '1234-F' } }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/hooks/useProntuarioSeguranca', () => ({
  usePacientesLista: () => ({ data: [] }),
  usePacienteDosagem: () => ({ data: undefined }),
}));
vi.mock('@/components/paciente/PacienteSelect', () => ({ PacienteSelect: () => <select aria-label="Paciente" /> }));
vi.mock('@/components/angular/ExportarSocialDialog', () => ({ default: () => null }));
vi.mock('@/components/angular/CameraNivel', () => ({ default: () => null }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
vi.mock('@/lib/dosagem/db', () => ({ tabela: vi.fn() }));
vi.mock('@/utils/pdfBranding', () => ({ carregarBrandingClinica: async () => ({}) }));
vi.mock('@/lib/pdf/entrega', () => ({ entregarPdf: vi.fn(), baixarBlob: vi.fn() }));
vi.mock('@/lib/angular/analiseVideo/rascunho', () => ({ apagarRascunho: async () => true, lerRascunho: async () => null, salvarRascunho: async () => true }));
vi.mock('@/lib/angular/analiseVideo/carregarVideo', async (original) => ({
  ...(await original<typeof import('@/lib/angular/analiseVideo/carregarVideo')>()),
  lerMetadadosDoVideo: h.ler,
  estimarFps: async () => null,
}));

import AnaliseAngular from '@/pages/AnaliseAngular';
import ApresentacaoCorrida from '@/components/angular/video/ApresentacaoCorrida';
import { O_QUE_A_CORRIDA_ENTREGA, PARA_GRAVAR_A_CORRIDA } from '@/components/angular/video/textosCorrida';
import { trechoMaximoS } from '@/lib/angular/analiseVideo/tempo';
import { termoProibido } from '@/lib/angular/movimento/vocabulario';
import { REFERENCIAS } from '@/lib/angular/video/referencias';
import { AVISO_CORRIDA_SEM_PONTO_DE_CORTE, PASSADAS_A_GRAVAR_POR_PE_NA_CORRIDA, TAXA_A_GRAVAR_NA_CORRIDA_FPS, modeloDoGesto } from '@/lib/angular/video/modelos';
import { TAXA_MINIMA_DO_TEMPO_DE_CONTATO_FPS, protocolosDoGesto } from '@/lib/angular/movimento/protocolos';

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
Element.prototype.scrollIntoView = vi.fn();

const video = (): VideoCarregado => ({ url: 'blob:corrida', arquivo: new File(['v'], 'corrida.webm', { type: 'video/webm' }), nome: 'corrida.webm', tamanho: 5000, duracao: 6, largura: 640, altura: 480 });

beforeEach(() => {
  h.banco = criarBancoFalso({});
  h.ler.mockReset().mockImplementation(async () => video());
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: vi.fn() });
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: vi.fn(() => 'blob:x') });
  localStorage.clear();
});
afterEach(cleanup);

function abrirAnaliseEmVideo() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }} initialEntries={['/analise-angular?modo=marcha']}><AnaliseAngular /></MemoryRouter>
    </QueryClientProvider>,
  );
}

const abaDeVideo = (nome: string) => within(screen.getByRole('tablist', { name: 'Tipo de análise em vídeo' })).getByRole('tab', { name: nome });
const escolherVideo = () => fireEvent.change(screen.getByTestId('entrada-video'), { target: { files: [new File(['v'], 'corrida.webm', { type: 'video/webm' })] } });

describe('a opção Corrida na análise em vídeo', () => {
  it('fica ao lado de Ponto a ponto e Gesto automático, sem trocar o nome de nenhuma, e a análise abre em Ponto a ponto', () => {
    abrirAnaliseEmVideo();
    const abas = within(screen.getByRole('tablist', { name: 'Tipo de análise em vídeo' })).getAllByRole('tab');
    expect(abas.map((a) => a.textContent)).toEqual(['Ponto a ponto', 'Gesto automático', 'Corrida']);
    expect(abaDeVideo('Ponto a ponto')).toHaveAttribute('aria-selected', 'true');
    expect(abaDeVideo('Gesto automático')).toHaveAttribute('aria-selected', 'false');
    expect(abaDeVideo('Corrida')).toHaveAttribute('aria-selected', 'false');
    expect(screen.queryByTestId('apresentacao-corrida')).toBeNull();
  });

  it('as três abas têm alvo de toque de 44 px, ficam em três colunas e são botões de tipo "button"', () => {
    abrirAnaliseEmVideo();
    const lista = screen.getByRole('tablist', { name: 'Tipo de análise em vídeo' });
    expect(lista.className).toMatch(/grid-cols-3/);
    for (const aba of within(lista).getAllByRole('tab')) {
      expect(aba.className).toMatch(/min-h-11/);
      expect(aba).toHaveAttribute('type', 'button');
    }
  });

  it('as abas e o texto novo não usam a cor "text-muted-foreground": medida com axe, ela dá de 3,9 a 4,3:1 no tema claro, abaixo dos 4,5:1 do AA', () => {
    abrirAnaliseEmVideo();
    fireEvent.click(abaDeVideo('Corrida'));
    expect(screen.getByRole('tablist', { name: 'Tipo de análise em vídeo' }).outerHTML).not.toMatch(/text-muted-foreground/);
    expect(screen.getByTestId('apresentacao-corrida').outerHTML).not.toMatch(/text-muted-foreground/);
  });

  it('Corrida mostra o texto antes do envio do vídeo e marca só ela como selecionada', () => {
    abrirAnaliseEmVideo();
    fireEvent.click(abaDeVideo('Corrida'));
    expect(abaDeVideo('Corrida')).toHaveAttribute('aria-selected', 'true');
    expect(abaDeVideo('Ponto a ponto')).toHaveAttribute('aria-selected', 'false');
    expect(abaDeVideo('Gesto automático')).toHaveAttribute('aria-selected', 'false');
    const card = screen.getByRole('region', { name: 'Análise de corrida' });
    expect(card).toBe(screen.getByTestId('apresentacao-corrida'));
    expect(screen.getByTestId('entrada-video')).toBeInTheDocument();
    expect(card.compareDocumentPosition(screen.getByTestId('entrada-video')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('Gesto automático e Ponto a ponto não mostram o texto da corrida', () => {
    abrirAnaliseEmVideo();
    fireEvent.click(abaDeVideo('Gesto automático'));
    expect(screen.queryByTestId('apresentacao-corrida')).toBeNull();
    expect(screen.getByTestId('entrada-video')).toBeInTheDocument();
    fireEvent.click(abaDeVideo('Corrida'));
    expect(screen.getByTestId('apresentacao-corrida')).toBeInTheDocument();
    fireEvent.click(abaDeVideo('Ponto a ponto'));
    expect(screen.queryByTestId('apresentacao-corrida')).toBeNull();
    expect(screen.getByTestId('entrada-video')).toBeInTheDocument();
  });

  it('o envio da corrida não repete a dica de salto e ombro do Gesto automático', () => {
    abrirAnaliseEmVideo();
    fireEvent.click(abaDeVideo('Gesto automático'));
    expect(screen.getByTestId('entrada-video').closest('label')).toHaveTextContent(/de frente, no salto e no ombro/);
    fireEvent.click(abaDeVideo('Corrida'));
    expect(screen.getByTestId('entrada-video').closest('label')).not.toHaveTextContent(/salto/);
    expect(screen.getByTestId('entrada-video').closest('label')).toHaveTextContent(/Câmera parada, de lado, com o corpo inteiro no quadro/);
  });

  it('o envio do Ponto a ponto tem a dica curta de lado, sem a dica de salto e ombro do Gesto automático (lacuna J23 da prova de mutação)', () => {
    abrirAnaliseEmVideo();
    const rotulo = screen.getByTestId('entrada-video').closest('label');
    expect(rotulo).toHaveTextContent(/Câmera parada, de lado, com o corpo inteiro no quadro/);
    expect(rotulo).not.toHaveTextContent(/salto/);
  });

  it('o título do texto da corrida é "Análise de corrida", comparado por texto e não só por consulta (lacuna J29)', () => {
    abrirAnaliseEmVideo();
    fireEvent.click(abaDeVideo('Corrida'));
    expect(screen.getByTestId('apresentacao-corrida').querySelector('h2')?.textContent).toBe('Análise de corrida');
  });

  it('a aba que o texto da corrida cita ("D × E") existe na análise em vídeo (lacuna J28)', () => {
    const fonte = readFileSync('src/components/angular/video/AnaliseVideo.tsx', 'utf8');
    const texto = readFileSync('src/components/angular/video/textosCorrida.ts', 'utf8');
    const aba = /\(aba ([^)]+)\)/.exec(texto)?.[1];
    expect(aba).toBe('D × E');
    expect(fonte).toContain(`nome: '${aba}'`);
  });

  it('depois de escolher o vídeo, a análise já está no gesto Corrida e o botão principal é rastrear (não só medir)', async () => {
    abrirAnaliseEmVideo();
    fireEvent.click(abaDeVideo('Corrida'));
    escolherVideo();
    await waitFor(() => expect(screen.getByRole('radiogroup', { name: 'Modelo de gesto' })).toBeInTheDocument());
    expect(screen.getByTestId('modelo-corrida')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('modelo-marcha')).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByTestId('apresentacao-corrida')).toBeNull();
    const ordem = [...document.querySelectorAll('button[data-testid^="botao-"]')].map((b) => b.getAttribute('data-testid'));
    expect(ordem).toEqual(['botao-rastrear', 'botao-so-medir']);
  });

  it('Gesto automático continua abrindo no modelo da marcha', async () => {
    abrirAnaliseEmVideo();
    fireEvent.click(abaDeVideo('Gesto automático'));
    escolherVideo();
    await waitFor(() => expect(screen.getByRole('radiogroup', { name: 'Modelo de gesto' })).toBeInTheDocument());
    expect(screen.getByTestId('modelo-marcha')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('modelo-corrida')).toHaveAttribute('aria-checked', 'false');
  });
});

describe('o texto antes do envio do vídeo de corrida', () => {
  it('é uma região com título de nível 2 e as duas listas com subtítulos', () => {
    render(<ApresentacaoCorrida />);
    const regiao = screen.getByRole('region', { name: 'Análise de corrida' });
    expect(within(regiao).getByRole('heading', { level: 2, name: 'Análise de corrida' })).toBeInTheDocument();
    expect(within(regiao).getByRole('heading', { level: 3, name: 'Para gravar' })).toBeInTheDocument();
    expect(within(regiao).getByRole('heading', { level: 3, name: 'O que você recebe' })).toBeInTheDocument();
    expect(within(regiao).getAllByRole('list')).toHaveLength(2);
  });

  it('diz o que a corrida pede: câmera parada, de lado, corpo inteiro, esteira ou trecho reto, 10 passadas de cada pé, mais quadros por segundo e a taxa Máxima com o trecho de até 10 s', () => {
    render(<ApresentacaoCorrida />);
    const texto = screen.getByTestId('apresentacao-corrida').textContent ?? '';
    expect(texto).toMatch(/Câmera parada, de lado, com o corpo inteiro no quadro/);
    expect(texto).toMatch(/Em esteira ou em um trecho reto/);
    expect(texto).toContain(`Pelo menos ${PASSADAS_A_GRAVAR_POR_PE_NA_CORRIDA} passadas de cada pé`);
    expect(texto).toMatch(/Quanto mais quadros por segundo, melhor/);
    expect(texto).toContain(`escolha a taxa Máxima (${TAXA_A_GRAVAR_NA_CORRIDA_FPS} quadros por segundo): a essa taxa o aplicativo analisa trechos de até ${trechoMaximoS(TAXA_A_GRAVAR_NA_CORRIDA_FPS)} s, então escolha o trecho`);
    expect(PARA_GRAVAR_A_CORRIDA).toHaveLength(5);
  });

  it('CI-05: a tela de envio, o gesto e o laudo pedem o mesmo número de passadas de cada pé e o mesmo trecho a 120 quadros por segundo', () => {
    expect(PASSADAS_A_GRAVAR_POR_PE_NA_CORRIDA).toBe(10);
    expect(TAXA_A_GRAVAR_NA_CORRIDA_FPS).toBe(120);
    expect(trechoMaximoS(TAXA_A_GRAVAR_NA_CORRIDA_FPS)).toBe(10);
    const envio = PARA_GRAVAR_A_CORRIDA.join(' ');
    const gesto = modeloDoGesto('corrida').gravacao.join(' ');
    const laudo = (protocolosDoGesto('corrida')[0].gravacao.lateral ?? []).join(' ');
    for (const texto of [envio, gesto, laudo]) {
      expect(texto).toMatch(new RegExp(`[Pp]elo menos ${PASSADAS_A_GRAVAR_POR_PE_NA_CORRIDA} passadas de cada pé|[Gg]rave pelo menos ${PASSADAS_A_GRAVAR_POR_PE_NA_CORRIDA} passadas de cada pé`));
      expect(texto).not.toMatch(/\b8 passadas/);
    }
    for (const texto of [envio, laudo]) expect(texto).toMatch(/trechos de até 10 s/);
    expect(laudo).toContain('taxa Máxima');
  });

  it('diz o que o aplicativo entrega: cadência, tempo de contato, tempo de voo, ângulos, comparação entre os pés e o laudo em versão beta', () => {
    render(<ApresentacaoCorrida />);
    const texto = screen.getByTestId('apresentacao-corrida').textContent ?? '';
    expect(texto).toMatch(/Cadência, tempo de contato no solo e tempo de voo/);
    expect(texto).toMatch(/Ângulos no contato: joelho, tíbia e tronco/);
    expect(texto).toMatch(/Comparação entre o pé direito e o esquerdo/);
    expect(texto).toMatch(/Laudo da corrida na aba Laudo, em versão beta/);
    expect(O_QUE_A_CORRIDA_ENTREGA).toHaveLength(4);
  });

  it('reusa o aviso de que os números descrevem e não diagnosticam, o mesmo do modelo da corrida', () => {
    render(<ApresentacaoCorrida />);
    const aviso = screen.getByTestId('aviso-corrida-descreve');
    expect(aviso).toHaveTextContent(AVISO_CORRIDA_SEM_PONTO_DE_CORTE);
    expect(aviso).toHaveTextContent(/os números descrevem, não diagnosticam/);
    expect(modeloDoGesto('corrida').avisos).toContain(AVISO_CORRIDA_SEM_PONTO_DE_CORTE);
  });

  it('o corte de quadros por segundo do texto é o do protocolo do laudo (nenhum número solto)', () => {
    render(<ApresentacaoCorrida />);
    expect(TAXA_MINIMA_DO_TEMPO_DE_CONTATO_FPS).toBe(100);
    expect(screen.getByTestId('apresentacao-corrida')).toHaveTextContent(`com ${TAXA_MINIMA_DO_TEMPO_DE_CONTATO_FPS} quadros por segundo ou mais`);
  });

  it('o que o texto promete existe no gesto e no laudo: métricas, passadas mínimas, protocolo da vista lateral e o selo beta da aba', () => {
    const corrida = modeloDoGesto('corrida');
    const metricas = corrida.metricas.map((m) => m.metrica);
    for (const m of ['cadencia', 'tempo_contato', 'tempo_voo', 'flexao_joelho_contato', 'angulo_tibia_contato', 'inclinacao_tronco_contato', 'assimetria_tempo_contato']) expect(metricas).toContain(m);
    expect(corrida.vista).toBe('lateral');
    expect(corrida.gravacao.join(' ')).toMatch(/pelo menos 10 passadas de cada pé/);
    expect(corrida.gravacao.join(' ')).toMatch(/Quanto mais quadros por segundo, melhor/);
    expect(protocolosDoGesto('corrida').map((p) => p.nome)).toEqual(['Corrida — vista lateral']);
  });

  it('CI-06: a referência da corrida sem ponto de corte (tempo de contato) diz que os cortes ainda não existem, sem a palavra "anormal"', () => {
    const ref = REFERENCIAS.find((r) => r.chave === 'tempo_contato.corrida');
    const texto = (ref?.contexto ?? []).map((c) => c.texto).join(' ');
    expect(texto).toContain('os cortes para classificar a cinemática ou prever lesão ainda não existem');
    expect(termoProibido(texto)).toBeNull();
    expect(AVISO_CORRIDA_SEM_PONTO_DE_CORTE).toContain('para classificar a cinemática da corrida ou prever lesão');
    expect(termoProibido(AVISO_CORRIDA_SEM_PONTO_DE_CORTE)).toBeNull();
  });

  it('não usa veredito nem palavra de diagnóstico própria, e só tem os caracteres do texto comum', () => {
    render(<ApresentacaoCorrida />);
    const texto = screen.getByTestId('apresentacao-corrida').textContent ?? '';
    expect(termoProibido(texto)).toBeNull();
    expect(texto).not.toMatch(/\b(certo|errado|normal|anormal|perfeito|perfeita|falha|bom|boa|ruim)\b/i);
    expect(texto.replace(AVISO_CORRIDA_SEM_PONTO_DE_CORTE, '')).not.toMatch(/diagnóstico de|diagnostica/i);
    expect(texto).not.toMatch(new RegExp('[^\\x20-\\x7E\\u00A0-\\u00FF\\u2022]'));
  });
});
