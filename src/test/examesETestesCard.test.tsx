import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { ReactElement } from 'react';
import { criarBancoFalso, type BancoFalso, type Linha } from './helpers/bancoFalso';
import { FONTES_VAZIAS } from '@/lib/resumoClinico/tipos';

const h = vi.hoisted(() => ({
  falso: null as unknown as BancoFalso,
  usuario: 'prof-1',
  levar: vi.fn(),
  invocar: vi.fn(),
  posturais: { exames: { data: [] as unknown[] }, avaliacoes: [] as unknown[], arquivadas: [] as unknown[], sessoes: [] as unknown[], carregando: false, erro: false },
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: (t: string) => h.falso.from(t), functions: { invoke: (...a: unknown[]) => h.invocar(...a) } },
}));
vi.mock('@/lib/dosagem/db', () => ({ tabela: (t: string) => h.falso.from(t) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: h.usuario } }) }));
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), h.toast) }));
vi.mock('@/hooks/useLaudoDaSessao', () => ({
  levarParaAvaliacao: (...a: unknown[]) => h.levar(...a),
  useFotosDoLaudo: () => ({ data: undefined }),
}));
vi.mock('@/hooks/useAvaliacoesPosturais', () => ({ useAvaliacoesPosturais: () => h.posturais }));
vi.mock('@/components/presencial/ExamesPosturaisCard', () => ({
  CorpoDaAvaliacao: ({ podeComparar }: { podeComparar: boolean }) => <div data-testid="corpo-postural">{podeComparar ? 'pode comparar' : 'sem comparar'}</div>,
  default: () => null,
}));

import ExamesETestesCard from '@/components/presencial/ExamesETestesCard';

const CHAVE = ['fontes-clinicas', 'pac-1', 'prof-1'];
const OUTRAS = [['fontes-clinicas', 'pac-2', 'prof-1'], ['fontes-clinicas', 'pac-10', 'prof-1']];

function novoCliente(): QueryClient {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  for (const chave of [CHAVE, ...OUTRAS]) qc.setQueryData(chave, { fontes: FONTES_VAZIAS, falhas: [], cortes: [] });
  return qc;
}
const invalidada = (qc: QueryClient, chave: readonly unknown[]) => qc.getQueryState(chave)?.isInvalidated === true;
async function esperarInvalidada(qc: QueryClient) {
  await waitFor(() => expect(invalidada(qc, CHAVE)).toBe(true));
  for (const outra of OUTRAS) expect(invalidada(qc, outra), outra.join('/')).toBe(false);
}
async function esperarSemInvalidar(qc: QueryClient) {
  await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
  expect(invalidada(qc, CHAVE)).toBe(false);
}

function LocalAtual() {
  const local = useLocation();
  return <p data-testid="local-atual">{local.pathname + local.search}</p>;
}

const montar = (qc: QueryClient, ui: ReactElement = <ExamesETestesCard pacienteId="pac-1" />) => {
  render(<QueryClientProvider client={qc}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);
  return qc;
};

function preparar(tabelas: Record<string, Linha[]> = {}) {
  h.falso = criarBancoFalso({ exames_presenciais: [], notas_prontuario: [], ...tabelas });
}

beforeAll(() => {
  class EventoDePonteiro extends MouseEvent {
    pointerType: string; pointerId: number;
    constructor(tipo: string, init: PointerEventInit = {}) { super(tipo, init); this.pointerType = init.pointerType ?? 'mouse'; this.pointerId = init.pointerId ?? 1; }
  }
  Object.defineProperty(window, 'PointerEvent', { configurable: true, writable: true, value: EventoDePonteiro });
  Object.assign(Element.prototype, { hasPointerCapture: () => false, setPointerCapture: () => {}, releasePointerCapture: () => {} });
  Element.prototype.scrollIntoView = vi.fn();
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
});

beforeEach(() => {
  h.usuario = 'prof-1';
  h.levar.mockReset();
  h.levar.mockResolvedValue({ avaliacaoId: 'av-1' });
  h.invocar.mockReset();
  h.toast.success.mockReset(); h.toast.error.mockReset(); h.toast.warning.mockReset();
  h.posturais = { exames: { data: [] }, avaliacoes: [], arquivadas: [], sessoes: [], carregando: false, erro: false };
  preparar();
});
afterEach(() => cleanup());

const bio = (extra: Linha = {}): Linha => ({
  id: 'e-bio', paciente_id: 'pac-1', terapeuta_id: 'prof-1', tipo: 'bioimpedancia', data_exame: '2026-11-18', created_at: '2026-11-18T12:00:00+00:00',
  dados: { peso_kg: 68.2, gordura_pct: 31.4, agua_corporal_l: 38, observacoes: 'Aparelho 2' }, resumo: 'Bioimpedância: peso 68,2 kg', visivel_paciente: false, revisao: null, ...extra,
});
const pisada = (extra: Linha = {}): Linha => ({
  id: 'e-pis', paciente_id: 'pac-1', terapeuta_id: 'prof-2', tipo: 'teste_pisada', data_exame: '2026-11-20', created_at: '2026-11-20T12:00:00+00:00',
  dados: { pisada_direita: 'neutra', pisada_esquerda: 'neutra', tipo_arco: 'normal' }, resumo: 'Pisada neutra', visivel_paciente: false, revisao: null, ...extra,
});
const dina = (extra: Linha = {}): Linha => ({
  id: 'e-din', paciente_id: 'pac-1', terapeuta_id: 'prof-1', tipo: 'dinamometria', data_exame: '2026-12-14', created_at: '2026-12-14T12:00:00+00:00',
  dados: { resultado: 'Extensão: direito 28,4 kgf, esquerdo 22,1 kgf', analise: { versao: 1 } }, resumo: 'Dinamometria (joelho); extensão D 28,4 / E 22,1 kgf (simetria 78%)', visivel_paciente: false, revisao: null, ...extra,
});
const video = (extra: Linha = {}): Linha => ({
  id: 'n-vid', paciente_id: 'pac-1', terapeuta_id: 'prof-1', tipo: 'analise_angular', titulo: 'Análise angular — Marcha', created_at: '2026-12-20T15:00:00+00:00',
  descricao: '• Cadência: 108 passos por minuto\n• Passo direito: 0,62 m\nMétodo: vídeo', dados_extras: { metodo: 'video_gesto' }, ...extra,
});
const RESUMO_DA_BIO = 'peso 68,2 kg · % de gordura 31,4 %';
const revisaoSalva = (linhas: Linha[]) => ({ v: 1, por: 'prof-1', em: '2026-12-15T10:00:00Z', linhas });

const itens = () => screen.queryAllByTestId('exame-do-hub');
const abrirItem = async (titulo: RegExp | string) => {
  const botao = (await screen.findAllByRole('button', { expanded: false })).find((b) => within(b).queryByText(titulo) !== null) as HTMLElement;
  fireEvent.click(botao);
  return botao.closest('[data-testid="exame-do-hub"]') as HTMLElement;
};

describe('Exames e testes: a lista única', () => {
  it('junta exames, vídeo e avaliação por foto, do mais recente ao mais antigo, com o selo de cada um', async () => {
    preparar({ exames_presenciais: [bio(), dina({ revisao: revisaoSalva([{ chave: 'a', titulo: 'Extensão', texto: 'D 28,4', original: 'D 28,4', usar: true, laudo: true, historico: false, levadoEm: null }]) }), pisada({ visivel_paciente: true })], notas_prontuario: [video()] });
    h.posturais.avaliacoes = [{ id: 's1', quando: '2026-12-27T12:00:00.000Z', sessao: null, laudo: null }];
    montar(novoCliente());
    await waitFor(() => expect(itens()).toHaveLength(5));
    expect(itens().map((i) => i.getAttribute('data-origem') + ':' + i.getAttribute('data-categoria'))).toEqual([
      'postural:biofotogrametria', 'video:video', 'exame:dinamometria', 'exame:pisada_e_baropodometria', 'exame:bioimpedancia',
    ]);
    const selos = (i: number) => within(itens()[i]).queryAllByText(/aguardando|No laudo|histórico|Só no|Sem laudo/i).map((e) => e.textContent);
    expect(selos(1)).toEqual(['Aguardando sua revisão']);
    expect(selos(2)).toEqual(['No laudo do cliente']);
    expect(selos(3)).toEqual(['No laudo do cliente']);
    expect(selos(4)).toEqual(['Aguardando sua revisão']);
    expect(screen.getByLabelText('5 no total')).toBeInTheDocument();
  });

  it('os filtros mostram a contagem e o "Aguardando revisão" deixa só o que falta revisar', async () => {
    preparar({ exames_presenciais: [bio(), pisada({ revisao: revisaoSalva([]) })] });
    montar(novoCliente());
    await waitFor(() => expect(itens()).toHaveLength(2));
    const filtros = screen.getAllByTestId('filtro-do-hub').map((f) => f.textContent);
    expect(filtros).toEqual(['Todos 2', 'Aguardando revisão 1', 'Bioimpedância 1', 'Pisada e baropodometria 1']);
    fireEvent.click(screen.getByRole('button', { name: /Aguardando revisão/ }));
    expect(itens()).toHaveLength(1);
    expect(within(itens()[0]).getByText('Bioimpedância')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Todos/ }));
    expect(itens()).toHaveLength(2);
  });

  it('sem nada registrado, convida a adicionar; o botão "Adicionar exame" fica sempre à vista', async () => {
    montar(novoCliente());
    expect(await screen.findByText(/Nenhum exame ou teste registrado ainda/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Adicionar exame/ })).toBeInTheDocument();
    expect(screen.queryByTestId('filtro-do-hub')).toBeNull();
  });

  it('avisa que o cliente só vê o que for confirmado e que os planos de IA usam o resultado inteiro', async () => {
    montar(novoCliente());
    const nota = await screen.findByTestId('nota-do-cartao');
    expect(nota).toHaveTextContent('O cliente só vê, e o histórico clínico só recebe, o que você confirmar.');
    expect(nota).toHaveTextContent('Os planos de IA continuam usando o resultado inteiro.');
  });

  it('a avaliação por foto mantém "Evolução e comparação", o corpo próprio e o atalho das arquivadas', async () => {
    h.posturais.avaliacoes = [
      { id: 's1', quando: '2026-12-27T12:00:00.000Z', sessao: null, laudo: null },
    ];
    h.posturais.arquivadas = [{ id: 's0', quando: '2026-11-01T12:00:00.000Z', sessao: null, laudo: null }];
    montar(novoCliente());
    const item = await waitFor(() => { const i = itens(); expect(i).toHaveLength(1); return i[0]; });
    expect(screen.getByRole('link', { name: /Evolução e comparação/ })).toHaveAttribute('href', '/analise-angular?paciente=pac-1&modo=estatistica');
    expect(await screen.findByTestId('atalho-das-arquivadas')).toHaveTextContent('1 avaliação arquivada');
    fireEvent.click(within(item).getByRole('button', { expanded: false }));
    expect(screen.getByTestId('corpo-postural')).toBeInTheDocument();
  });
});

describe('Exames e testes: o que cada exame mostra ao abrir', () => {
  it('exame sem revisão: as linhas do exame, o aviso de que o cliente não vê nada e o botão de revisar', async () => {
    preparar({ exames_presenciais: [bio()] });
    montar(novoCliente());
    const item = await abrirItem('Bioimpedância');
    expect(within(item).getByText(/Ainda sem revisão: o cliente não vê nada deste exame/)).toBeInTheDocument();
    expect(within(item).getAllByTestId('linha-do-resumo').map((l) => l.querySelector('p')?.textContent)).toEqual(['Resumo', 'Água e nutrientes', 'Observações']);
    expect(within(item).getByRole('button', { name: /Revisar e levar/ })).toBeInTheDocument();
  });

  it('exame liberado inteiro antes da revisão por linha: avisa que o cliente vê tudo', async () => {
    preparar({ exames_presenciais: [dina({ visivel_paciente: true })] });
    montar(novoCliente());
    const item = await abrirItem('Dinamometria');
    expect(within(item).getByText(/O cliente vê este exame inteiro/)).toBeInTheDocument();
    expect(within(item).getByRole('link', { name: /Abrir análise/ })).toHaveAttribute('href', '/pacientes/pac-1/dinamometria');
  });

  it('exame revisado: cada linha mostra para onde foi', async () => {
    const linhas = [
      { chave: 'grupo:resumo', titulo: 'Resumo', texto: 'peso 68,2 kg', original: 'peso 68,2 kg', usar: true, laudo: true, historico: true, levadoEm: '2026-12-15T10:00:00Z' },
      { chave: 'grupo:agua-e-nutrientes', titulo: 'Água e nutrientes', texto: 'água corporal 38 L', original: 'água corporal 38 L', usar: true, laudo: false, historico: true, levadoEm: null },
      { chave: 'grupo:observacoes', titulo: 'Observações', texto: 'Aparelho 2', original: 'Aparelho 2', usar: false, laudo: true, historico: true, levadoEm: null },
    ];
    preparar({ exames_presenciais: [bio({ revisao: revisaoSalva(linhas) })] });
    montar(novoCliente());
    const item = await abrirItem('Bioimpedância');
    const destinos = within(item).getAllByTestId('linha-do-resumo').map((l) => within(l).queryAllByText(/Laudo do cliente|Histórico|Só no seu registro/).map((e) => e.textContent));
    expect(destinos).toEqual([['Laudo do cliente', 'Histórico clínico'], ['Histórico: falta levar'], ['Só no seu registro']]);
    expect(within(item).getByRole('button', { name: /Revisar de novo/ })).toBeInTheDocument();
  });

  it('exame de outro profissional da equipe: só leitura, sem revisar nem excluir', async () => {
    preparar({ exames_presenciais: [pisada()] });
    montar(novoCliente());
    const item = await abrirItem('Teste de pisada');
    expect(within(item).getByText(/Registrado por outro profissional da equipe/)).toBeInTheDocument();
    expect(within(item).queryByRole('button', { name: /Revisar/ })).toBeNull();
    expect(within(item).queryByRole('button', { name: /Excluir exame/ })).toBeNull();
  });

  it('análise em vídeo: as linhas da análise, sem botão de excluir', async () => {
    preparar({ notas_prontuario: [video()] });
    montar(novoCliente());
    const item = await abrirItem('Análise em vídeo');
    expect(within(item).getAllByTestId('linha-do-resumo').map((l) => l.textContent)).toEqual([
      expect.stringContaining('Cadência'), expect.stringContaining('Passo direito'), expect.stringContaining('Método'),
    ]);
    expect(within(item).getByRole('button', { name: /Revisar e levar/ })).toBeInTheDocument();
    expect(within(item).queryByRole('button', { name: /Excluir exame/ })).toBeNull();
  });
});

describe('Exames e testes: adicionar exame', () => {
  it('a folha oferece as seis opções (radiografia e "outro exame" ficam para a etapa 2) e o link de colar texto', async () => {
    montar(novoCliente());
    fireEvent.click(await screen.findByRole('button', { name: /Adicionar exame/ }));
    const folha = await screen.findByRole('dialog', { name: 'Adicionar exame' });
    expect(within(folha).getAllByRole('button').filter((b) => b.getAttribute('aria-label') !== 'Fechar').map((b) => b.querySelector('span.font-bold, span[class*="font-bold"]')?.textContent ?? b.textContent)).toEqual([
      'Biofotogrametria', 'Vídeo', 'Dinamometria', 'Eletromiografia', 'Bioimpedância', 'Pisada e baropodometria',
      'Colar o texto de um laudo de dinamometria ou eletromiografia',
    ]);
    expect(within(folha).queryByText(/Radiografia|Outro exame/)).toBeNull();
  });

  it('bioimpedância: registra aguardando revisão (escondido do cliente) e avisa a linha do tempo', async () => {
    const qc = montar(novoCliente());
    fireEvent.click(await screen.findByRole('button', { name: /Adicionar exame/ }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Adicionar exame' })).getByRole('button', { name: /^Bioimpedância/ }));
    const folha = await screen.findByRole('dialog', { name: 'Bioimpedância' });
    const peso = await within(folha).findByText(/^Peso/);
    fireEvent.change(peso.parentElement?.querySelector('input') as HTMLInputElement, { target: { value: '70' } });
    fireEvent.click(within(folha).getByRole('button', { name: /Registrar exame/ }));
    await esperarInvalidada(qc);
    const [gravado] = h.falso.tabelas.exames_presenciais;
    expect(gravado).toMatchObject({ paciente_id: 'pac-1', terapeuta_id: 'prof-1', tipo: 'bioimpedancia', dados: { peso_kg: 70 }, visivel_paciente: false });
    expect(h.toast.success).toHaveBeenCalledWith('Exame registrado. Ele aguarda a sua revisão.');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Bioimpedância' })).toBeNull());
    expect(await screen.findByText('Aguardando sua revisão')).toBeInTheDocument();
  });

  it('se o banco recusa registrar, nada é invalidado e o formulário continua aberto', async () => {
    h.falso.falharEscritaQuando((op) => op.tabela === 'exames_presenciais', 'sem permissão');
    const qc = montar(novoCliente());
    fireEvent.click(await screen.findByRole('button', { name: /Adicionar exame/ }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Adicionar exame' })).getByRole('button', { name: /^Bioimpedância/ }));
    const folha = await screen.findByRole('dialog', { name: 'Bioimpedância' });
    const peso = await within(folha).findByText(/^Peso/);
    fireEvent.change(peso.parentElement?.querySelector('input') as HTMLInputElement, { target: { value: '70' } });
    fireEvent.click(within(folha).getByRole('button', { name: /Registrar exame/ }));
    await esperarSemInvalidar(qc);
    expect(h.falso.tabelas.exames_presenciais).toHaveLength(0);
    expect(h.toast.error).toHaveBeenCalledWith('sem permissão');
    expect(screen.getByRole('dialog', { name: 'Bioimpedância' })).toBeInTheDocument();
  });

  it('formulário sem nenhum campo preenchido não grava', async () => {
    montar(novoCliente());
    fireEvent.click(await screen.findByRole('button', { name: /Adicionar exame/ }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Adicionar exame' })).getByRole('button', { name: /^Bioimpedância/ }));
    const folha = await screen.findByRole('dialog', { name: 'Bioimpedância' });
    fireEvent.click(await within(folha).findByRole('button', { name: /Registrar exame/ }));
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('Preencha ao menos um campo'));
    expect(h.falso.tabelas.exames_presenciais).toHaveLength(0);
  });

  it('pisada e baropodometria: o formulário pede o tipo antes dos campos', async () => {
    montar(novoCliente());
    fireEvent.click(await screen.findByRole('button', { name: /Adicionar exame/ }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Adicionar exame' })).getByRole('button', { name: /^Pisada e baropodometria/ }));
    const folha = await screen.findByRole('dialog', { name: 'Pisada e baropodometria' });
    expect(within(folha).queryByRole('button', { name: /Registrar exame/ })).toBeNull();
    fireEvent.pointerDown(within(folha).getByRole('combobox'), { button: 0, ctrlKey: false, pointerType: 'mouse' });
    fireEvent.click(await screen.findByRole('option', { name: 'Baropodometria' }));
    const campo = await within(folha).findByPlaceholderText(/Cole aqui|Cole abaixo|resultado/i);
    fireEvent.change(campo, { target: { value: 'Pico de pressão no antepé direito' } });
    fireEvent.click(within(folha).getByRole('button', { name: /Registrar exame/ }));
    await waitFor(() => expect(h.falso.tabelas.exames_presenciais).toHaveLength(1));
    expect(h.falso.tabelas.exames_presenciais[0]).toMatchObject({ tipo: 'baropodometria', visivel_paciente: false });
  });

  it('o atalho de colar o texto abre dinamometria e eletromiografia', async () => {
    montar(novoCliente());
    fireEvent.click(await screen.findByRole('button', { name: /Adicionar exame/ }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Adicionar exame' })).getByRole('button', { name: /Colar o texto de um laudo/ }));
    const folha = await screen.findByRole('dialog', { name: 'Colar o texto de um laudo' });
    fireEvent.pointerDown(within(folha).getByRole('combobox'), { button: 0, ctrlKey: false, pointerType: 'mouse' });
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual(['Dinamometria', 'Eletromiografia']);
  });

  it.each([
    ['Biofotogrametria', '/analise-angular?paciente=pac-1'],
    ['Vídeo', '/analise-angular?paciente=pac-1&modo=marcha'],
    ['Dinamometria', '/pacientes/pac-1/dinamometria'],
    ['Eletromiografia', '/eletromiografia?paciente=pac-1'],
  ])('"%s" leva à ferramenta certa, já com o cliente, e fecha a folha', async (nome, caminho) => {
    montar(novoCliente(), <><ExamesETestesCard pacienteId="pac-1" /><LocalAtual /></>);
    fireEvent.click(await screen.findByRole('button', { name: /Adicionar exame/ }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Adicionar exame' })).getByRole('button', { name: new RegExp(`^${nome}`) }));
    expect(screen.getByTestId('local-atual').textContent).toBe(caminho);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

describe('Exames e testes: excluir um exame', () => {
  it('pede confirmação, exclui, avisa a linha do tempo e some da lista', async () => {
    preparar({ exames_presenciais: [bio()] });
    const qc = montar(novoCliente());
    const item = await abrirItem('Bioimpedância');
    fireEvent.click(within(item).getByRole('button', { name: /Excluir exame/ }));
    const confirmacao = within(item).getByTestId('confirmar-exclusao-exame');
    expect(confirmacao).toHaveTextContent('Não dá para desfazer.');
    expect(h.falso.tabelas.exames_presenciais).toHaveLength(1);
    fireEvent.click(within(confirmacao).getByRole('button', { name: /Excluir exame/ }));
    await esperarInvalidada(qc);
    expect(h.falso.tabelas.exames_presenciais).toHaveLength(0);
    await waitFor(() => expect(itens()).toHaveLength(0));
  });

  it('"Cancelar" não exclui', async () => {
    preparar({ exames_presenciais: [bio()] });
    montar(novoCliente());
    const item = await abrirItem('Bioimpedância');
    fireEvent.click(within(item).getByRole('button', { name: /Excluir exame/ }));
    fireEvent.click(within(item).getByRole('button', { name: 'Cancelar' }));
    expect(within(item).queryByTestId('confirmar-exclusao-exame')).toBeNull();
    expect(h.falso.tabelas.exames_presenciais).toHaveLength(1);
  });

  it('se o banco recusa excluir, nada é invalidado e o exame continua', async () => {
    preparar({ exames_presenciais: [bio()] });
    h.falso.falharEscritaQuando((op) => op.tabela === 'exames_presenciais', 'sem permissão');
    const qc = montar(novoCliente());
    const item = await abrirItem('Bioimpedância');
    fireEvent.click(within(item).getByRole('button', { name: /Excluir exame/ }));
    fireEvent.click(within(within(item).getByTestId('confirmar-exclusao-exame')).getByRole('button', { name: /Excluir exame/ }));
    await esperarSemInvalidar(qc);
    expect(h.falso.tabelas.exames_presenciais).toHaveLength(1);
    expect(h.toast.error).toHaveBeenCalledWith('sem permissão');
  });
});

describe('Exames e testes: revisar linha por linha', () => {
  const abrirRevisao = async () => {
    const item = await abrirItem('Bioimpedância');
    fireEvent.click(within(item).getByRole('button', { name: /Revisar (e levar|de novo)/ }));
    return screen.findByRole('dialog', { name: 'Bioimpedância' });
  };
  const linhaDe = (folha: HTMLElement, titulo: string) => within(folha).getAllByTestId('linha-do-exame').find((l) => within(l).queryByText(titulo, { selector: 'p' }) !== null) as HTMLElement;

  it('começa com as medidas ligadas e as observações desligadas, e o quadro mostra a conta', async () => {
    preparar({ exames_presenciais: [bio()] });
    montar(novoCliente());
    const folha = await abrirRevisao();
    expect(within(folha).getByText(/Só o que você confirmar sai desta tela/)).toBeInTheDocument();
    expect(within(linhaDe(folha, 'Resumo')).getByRole('switch', { name: 'Pode usar: Resumo' })).toBeChecked();
    expect(within(linhaDe(folha, 'Água e nutrientes')).getByRole('switch')).toBeChecked();
    expect(within(linhaDe(folha, 'Observações')).getByRole('switch')).not.toBeChecked();
    expect(within(linhaDe(folha, 'Observações')).getByText('Fica só no seu registro')).toBeInTheDocument();
    expect(within(within(folha).getByTestId('resumo-da-revisao')).getAllByRole('listitem').map((l) => l.textContent)).toEqual([
      '2 linhas vão para o laudo do cliente', '2 linhas vão para o histórico clínico', '1 linha fica só no seu registro',
    ]);
  });

  it('confirmar e levar: grava a revisão, acrescenta no histórico clínico só o que foi escolhido e marca como levado', async () => {
    preparar({ exames_presenciais: [bio()] });
    const qc = montar(novoCliente());
    const folha = await abrirRevisao();
    // "Água e nutrientes" vai só para o laudo do cliente; o texto de "Resumo" é editado.
    fireEvent.click(within(linhaDe(folha, 'Água e nutrientes')).getByRole('button', { name: 'Histórico clínico' }));
    fireEvent.click(within(linhaDe(folha, 'Resumo')).getByRole('button', { name: /Editar o texto/ }));
    fireEvent.change(within(linhaDe(folha, 'Resumo')).getByRole('textbox'), { target: { value: 'peso 68 kg' } });
    expect(within(linhaDe(folha, 'Resumo')).getByText('Texto editado por você')).toBeInTheDocument();
    fireEvent.click(within(folha).getByRole('button', { name: 'Confirmar e levar' }));

    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith('Revisão salva. 1 linha entrou no histórico clínico.'));
    expect(h.levar).toHaveBeenCalledTimes(1);
    expect(h.levar).toHaveBeenCalledWith('pac-1', 'prof-1', '• Bioimpedância (18/11/2026) · Resumo: peso 68 kg');
    const [salvo] = h.falso.tabelas.exames_presenciais;
    expect(salvo.visivel_paciente).toBe(false);
    expect(salvo.revisao).toMatchObject({ v: 1, por: 'prof-1' });
    expect(salvo.revisao.linhas.map((l: Linha) => [l.chave, l.usar, l.laudo, l.historico, Boolean(l.levadoEm)])).toEqual([
      ['grupo:resumo', true, true, true, true],
      ['grupo:agua-e-nutrientes', true, true, false, false],
      ['grupo:observacoes', false, true, true, false],
    ]);
    expect(salvo.revisao.linhas[0]).toMatchObject({ texto: 'peso 68 kg', original: expect.stringContaining('peso 68,2 kg') });
    await esperarInvalidada(qc);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Bioimpedância' })).toBeNull());
    expect(within(itens()[0]).getByText('No laudo do cliente')).toBeInTheDocument();
    expect(within(itens()[0]).getByText('No histórico clínico')).toBeInTheDocument();
  });

  it('sem avaliação do profissional, a revisão fica salva e o histórico fica pendente, com o motivo', async () => {
    h.levar.mockResolvedValue({ erro: 'sem_avaliacao' });
    preparar({ exames_presenciais: [bio()] });
    montar(novoCliente());
    const folha = await abrirRevisao();
    fireEvent.click(within(folha).getByRole('button', { name: 'Confirmar e levar' }));
    await waitFor(() => expect(h.toast.warning).toHaveBeenCalledWith(expect.stringContaining('ainda não tem avaliação presencial')));
    expect(h.levar).toHaveBeenCalledTimes(1);
    const linhas = h.falso.tabelas.exames_presenciais[0].revisao.linhas as Linha[];
    expect(linhas.filter((l) => l.levadoEm)).toHaveLength(0);
    // O selo do exame e o de cada uma das duas linhas que ficaram sem entrar no histórico.
    await waitFor(() => expect(within(itens()[0]).getAllByText('Histórico: falta levar')).toHaveLength(3));
  });

  it('a avaliação mais recente ser de outro profissional também deixa o histórico pendente', async () => {
    h.levar.mockResolvedValue({ erro: 'avaliacao_de_outro' });
    preparar({ exames_presenciais: [bio()] });
    montar(novoCliente());
    fireEvent.click(within(await abrirRevisao()).getByRole('button', { name: 'Confirmar e levar' }));
    await waitFor(() => expect(h.toast.warning).toHaveBeenCalledWith(expect.stringContaining('de outro profissional')));
  });

  it('com o histórico desligado em todas as linhas, nada é levado à avaliação', async () => {
    preparar({ exames_presenciais: [bio()] });
    montar(novoCliente());
    const folha = await abrirRevisao();
    for (const titulo of ['Resumo', 'Água e nutrientes']) fireEvent.click(within(linhaDe(folha, titulo)).getByRole('button', { name: 'Histórico clínico' }));
    fireEvent.click(within(folha).getByRole('button', { name: 'Confirmar e levar' }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith('Revisão salva.'));
    expect(h.levar).not.toHaveBeenCalled();
  });

  it('"Deixar para depois" fecha sem gravar nada', async () => {
    preparar({ exames_presenciais: [bio()] });
    montar(novoCliente());
    const folha = await abrirRevisao();
    fireEvent.click(within(linhaDe(folha, 'Resumo')).getByRole('switch'));
    fireEvent.click(within(folha).getByRole('button', { name: 'Deixar para depois' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Bioimpedância' })).toBeNull());
    expect(h.falso.tabelas.exames_presenciais[0].revisao).toBeNull();
    expect(h.falso.escritas()).toHaveLength(0);
    expect(h.levar).not.toHaveBeenCalled();
  });

  it('se o banco recusa gravar a revisão, avisa, não leva nada ao histórico e mantém a tela aberta', async () => {
    preparar({ exames_presenciais: [bio()] });
    h.falso.falharEscritaQuando((op) => op.tabela === 'exames_presenciais', 'sem permissão');
    const qc = montar(novoCliente());
    fireEvent.click(within(await abrirRevisao()).getByRole('button', { name: 'Confirmar e levar' }));
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('sem permissão'));
    expect(h.levar).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Bioimpedância' })).toBeInTheDocument();
    await esperarInvalidada(qc);
  });

  it('exame liberado inteiro antes: a revisão avisa e passa o cliente a ver só as linhas do laudo', async () => {
    preparar({ exames_presenciais: [bio({ visivel_paciente: true })] });
    montar(novoCliente());
    const folha = await abrirRevisao();
    expect(within(folha).getByTestId('aviso-liberado-inteiro')).toHaveTextContent('o cliente passa a ver só as linhas que você levar para o laudo');
    fireEvent.click(within(folha).getByRole('button', { name: 'Confirmar e levar' }));
    await waitFor(() => expect(h.falso.tabelas.exames_presenciais[0].revisao).not.toBeNull());
  });

  it('exame que mudou depois da revisão mostra o texto de hoje e deixa usar', async () => {
    const salva = revisaoSalva([{ chave: 'grupo:resumo', titulo: 'Resumo', texto: 'peso 60 kg', original: 'peso 60 kg', usar: true, laudo: true, historico: false, levadoEm: null }]);
    preparar({ exames_presenciais: [bio({ revisao: salva })] });
    montar(novoCliente());
    const folha = await abrirRevisao();
    const aviso = within(folha).getByTestId('exame-mudou');
    expect(aviso).toHaveTextContent('O exame foi recalculado depois da sua revisão e hoje diz');
    fireEvent.click(within(aviso).getByRole('button', { name: 'Usar o texto atual' }));
    expect(within(folha).queryByTestId('exame-mudou')).toBeNull();
    expect(within(linhaDe(folha, 'Resumo')).getByText(/peso 68,2 kg/)).toBeInTheDocument();
  });

  it('linha já levada ao histórico não pode ser desligada de lá nem é levada de novo', async () => {
    const salva = revisaoSalva([
      { chave: 'grupo:resumo', titulo: 'Resumo', texto: RESUMO_DA_BIO, original: RESUMO_DA_BIO, usar: true, laudo: true, historico: true, levadoEm: '2026-12-15T10:00:00Z' },
    ]);
    preparar({ exames_presenciais: [bio({ revisao: salva })] });
    montar(novoCliente());
    const folha = await abrirRevisao();
    expect(within(linhaDe(folha, 'Resumo')).getByRole('button', { name: 'Histórico clínico' })).toBeDisabled();
    expect(within(linhaDe(folha, 'Resumo')).getByText(/Já entrou no histórico clínico em 15\/12\/2026/)).toBeInTheDocument();
    fireEvent.click(within(folha).getByRole('button', { name: 'Confirmar e levar' }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalled());
    expect(h.levar).not.toHaveBeenCalledWith('pac-1', 'prof-1', expect.stringContaining('Resumo'));
  });

  it('a dinamometria abre a análise completa a partir da revisão', async () => {
    preparar({ exames_presenciais: [dina()] });
    montar(novoCliente());
    const item = await abrirItem('Dinamometria');
    fireEvent.click(within(item).getByRole('button', { name: /Revisar e levar/ }));
    const folha = await screen.findByRole('dialog', { name: 'Dinamometria' });
    expect(within(folha).getByRole('link', { name: /Abrir a análise completa da dinamometria/ })).toHaveAttribute('href', '/pacientes/pac-1/dinamometria');
  });

  it('análise em vídeo: a revisão fica em dados_extras, junto do resto, sem apagar nada', async () => {
    preparar({ notas_prontuario: [video({ dados_extras: { metodo: 'video_gesto', cadencia: 108 } })] });
    montar(novoCliente());
    const item = await abrirItem('Análise em vídeo');
    fireEvent.click(within(item).getByRole('button', { name: /Revisar e levar/ }));
    const folha = await screen.findByRole('dialog', { name: 'Análise em vídeo' });
    fireEvent.click(within(within(folha).getAllByTestId('linha-do-exame')[0]).getByRole('switch'));
    fireEvent.click(within(folha).getByRole('button', { name: 'Confirmar e levar' }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalled());
    const extras = h.falso.tabelas.notas_prontuario[0].dados_extras;
    expect(extras).toMatchObject({ metodo: 'video_gesto', cadencia: 108, revisao: { v: 1, por: 'prof-1' } });
    expect(extras.revisao.linhas[0]).toMatchObject({ usar: true, laudo: true, historico: true });
    expect(h.levar).toHaveBeenCalledWith('pac-1', 'prof-1', expect.stringMatching(/^• Análise em vídeo \(20\/12\/2026\) · /));
  });
});
