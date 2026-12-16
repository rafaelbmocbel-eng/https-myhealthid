import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cloneElement, createElement, type ReactElement } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { criarBancoFalso, type BancoFalso, type Linha } from './helpers/bancoFalso';

const h = vi.hoisted(() => ({
  banco: null as unknown as BancoFalso,
  gerar: vi.fn(),
  erro: vi.fn(),
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: (t: string) => h.banco.from(t), rpc: (n: string, a?: Record<string, unknown>) => h.banco.rpc(n, a), functions: { invoke: vi.fn() } } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'prof-1' }, profile: { nome: 'Rafael', sobrenome: 'Mocbel', crefito: '123' } }) }));
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: (...a: unknown[]) => h.erro(...a), message: vi.fn(), warning: vi.fn() }) }));
vi.mock('@/lib/dinamometria/relatorioComparativo', () => ({ gerarRelatorioComparativo: (...a: unknown[]) => h.gerar(...a) }));
// A prévia desenha o PDF com o pdfjs, que o jsdom não roda; aqui basta saber que ela abriu com o título certo.
vi.mock('@/components/dinamometria/PreviaPdfDialog', () => ({
  default: ({ arquivo, titulo }: { arquivo: { nome: string } | null; titulo: string }) => (arquivo ? createElement('div', { role: 'dialog', 'aria-label': 'Prévia do PDF' }, `${titulo} · ${arquivo.nome}`) : null),
}));
// No jsdom o contêiner não tem tamanho e o Recharts reclama a cada gráfico; com um tamanho fixo ele desenha em silêncio.
vi.mock('recharts', async (importarOriginal) => ({
  ...(await importarOriginal<Record<string, unknown>>()),
  ResponsiveContainer: ({ children }: { children: ReactElement }) => cloneElement(children, { width: 480, height: 220 }),
}));
// O jsdom não tem ResizeObserver (os gráficos da página precisam dele).
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });

import Dinamometria from '@/pages/Dinamometria';
import { G, metricasDePico, SLOTS, type Slot } from '@/lib/dinamometria/analise';

type Picos = Partial<Record<Slot, number>>;
function exameDoBanco(id: string, data: string, picos: Picos, regiao = 'joelho'): Linha {
  const slots: Record<string, unknown> = {};
  for (const k of SLOTS) {
    const p = picos[k];
    if (p != null) slots[k] = { arquivo: 'teste', metricas: { ...metricasDePico([1]), pico: p * G } };
  }
  return {
    id, paciente_id: 'p1', tipo: 'dinamometria', data_exame: data, created_at: `${data}T10:00:00Z`,
    dados: { analise: { versao: 2, sujeito: { idade: 30, sexo: 'M', peso: 80, dominante: 'D', acometido: 'N' }, movimentos: [{ regiao, braco: 36, slots }] }, observacoes: '' },
  };
}

const EXAMES = [
  exameDoBanco('e1', '2026-03-10', { agD: 30, agE: 24, anD: 20, anE: 18 }),
  exameDoBanco('e2', '2026-07-10', { agD: 33, agE: 30, anD: 20, anE: 14 }),
  exameDoBanco('e3', '2026-09-20', { agD: 35, agE: 33, anD: 21, anE: 14.5 }),
  exameDoBanco('e4', '2026-11-15', { agD: 36, agE: 35, anD: 21, anE: 15 }),
];

async function abrirEvolucao(exames: Linha[] = EXAMES) {
  h.banco = criarBancoFalso({
    pacientes: [{ id: 'p1', nome: 'Gustavo', sobrenome: 'Souza Mello', data_nascimento: '2002-01-01', sexo: 'M', genero: null } as Linha],
    exames_presenciais: exames,
  } as never);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <TooltipProvider>
        <MemoryRouter initialEntries={['/dinamometria/p1']}>
          <Routes><Route path="/dinamometria/:id" element={<Dinamometria />} /></Routes>
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  );
  fireEvent.mouseDown(await screen.findByRole('tab', { name: 'Evolução' }), { button: 0, ctrlKey: false });
}

const periodo = (nome: string) => fireEvent.click(screen.getByRole('button', { name: nome }));
const caixa = (data: string) => screen.getByRole('checkbox', { name: `Exame de ${data}` });
const contagem = () => screen.getByText(/exames? marcados?$/).textContent;
// A tabela "Histórico" da aba: uma linha por exame escolhido.
const linhasDoHistorico = () => {
  const titulo = screen.getByText(/^Histórico · Joelho/);
  const tabela = titulo.closest('[class*="p-4"]')!.querySelector('table')!;
  return Array.from(tabela.querySelectorAll('tbody tr')).map((tr) => (tr as HTMLTableRowElement).cells[0].textContent);
};

beforeEach(() => {
  h.gerar.mockReset(); h.erro.mockReset();
  h.gerar.mockResolvedValue({ blob: new Blob(['pdf']), nome: 'Comparacao_de_forca_X.pdf' });
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 16, 12, 0, 0));
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('dinamometria (tela): comparar exames por período', () => {
  it('abre com todos os exames marcados e a comparação do primeiro ao último, um quadro por joelho', async () => {
    await abrirEvolucao();
    expect(await screen.findByText('Quais exames comparar?')).toBeTruthy();
    expect(contagem()).toBe('4 de 4 exames marcados');
    for (const d of ['10/03/2026', '10/07/2026', '20/09/2026', '15/11/2026']) expect((caixa(d) as HTMLElement).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('Comparamos 4 avaliações de joelho, de 10/03/2026 a 15/11/2026.')).toBeTruthy();
    const direito = screen.getByLabelText('Joelho direito'), esquerdo = screen.getByLabelText('Joelho esquerdo');
    // Quadríceps D: 30 → 36 (+20%); quadríceps E: 24 → 35 (+46%).
    expect(within(direito).getByText('Melhorou +20%')).toBeTruthy();
    expect(within(esquerdo).getByText('Melhorou +46%')).toBeTruthy();
    expect(within(direito).getByText('Era 30,0 kgf em 10/03/2026.')).toBeTruthy();
    expect(linhasDoHistorico()).toEqual(['15/11/2026', '20/09/2026', '10/07/2026', '10/03/2026']);
  });

  it('"Últimos 3 meses" deixa só os exames dos três meses até hoje, e a comparação, o histórico e o laudo seguem isso', async () => {
    await abrirEvolucao();
    await screen.findByText('Quais exames comparar?');
    periodo('Últimos 3 meses');
    expect(contagem()).toBe('2 de 2 exames marcados');
    expect(screen.queryByRole('checkbox', { name: 'Exame de 10/03/2026' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Exame de 10/07/2026' })).toBeNull();
    expect(screen.getByText('Comparamos 2 avaliações de joelho, de 20/09/2026 a 15/11/2026.')).toBeTruthy();
    expect(linhasDoHistorico()).toEqual(['15/11/2026', '20/09/2026']);
    fireEvent.click(screen.getByRole('button', { name: /Ver laudo comparativo/ }));
    await waitFor(() => expect(h.gerar).toHaveBeenCalledTimes(1));
    const dados = h.gerar.mock.calls[0][0] as { comparacoes: { exames: { id: string }[] }[] };
    expect(dados.comparacoes[0].exames.map((e) => e.id)).toEqual(['e3', 'e4']);
  });

  it('"Últimos 6 meses" pega também o de julho; "Último ano" e "Todos os exames" pegam todos', async () => {
    await abrirEvolucao();
    await screen.findByText('Quais exames comparar?');
    periodo('Últimos 6 meses');
    expect(contagem()).toBe('3 de 3 exames marcados');
    expect(screen.queryByRole('checkbox', { name: 'Exame de 10/03/2026' })).toBeNull();
    periodo('Último ano');
    expect(contagem()).toBe('4 de 4 exames marcados');
    periodo('Últimos 3 meses');
    periodo('Todos os exames');
    expect(contagem()).toBe('4 de 4 exames marcados');
  });

  it('trocar de período recomeça com tudo marcado (o que foi desmarcado antes não fica escondido)', async () => {
    await abrirEvolucao();
    await screen.findByText('Quais exames comparar?');
    fireEvent.click(caixa('15/11/2026'));
    expect(contagem()).toBe('3 de 4 exames marcados');
    periodo('Último ano');
    expect(contagem()).toBe('4 de 4 exames marcados');
  });

  it('desmarcar um exame tira ele da comparação; "Marcar todos" traz de volta', async () => {
    await abrirEvolucao();
    await screen.findByText('Quais exames comparar?');
    fireEvent.click(caixa('10/07/2026'));
    expect(contagem()).toBe('3 de 4 exames marcados');
    expect(caixa('10/07/2026').getAttribute('aria-checked')).toBe('false');
    expect(linhasDoHistorico()).toEqual(['15/11/2026', '20/09/2026', '10/03/2026']);
    expect(screen.getByText('Comparamos 3 avaliações de joelho, de 10/03/2026 a 15/11/2026.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Marcar todos' }));
    expect(contagem()).toBe('4 de 4 exames marcados');
    expect(linhasDoHistorico()).toHaveLength(4);
  });

  it('o primeiro exame desmarcado muda o ponto de partida da comparação', async () => {
    await abrirEvolucao();
    await screen.findByText('Quais exames comparar?');
    fireEvent.click(caixa('10/03/2026'));
    // Sem o de março, o quadríceps D parte de 33 e vai a 36: +9% (praticamente igual).
    expect(within(screen.getByLabelText('Joelho direito')).getByText('Praticamente igual +9%')).toBeTruthy();
    expect(within(screen.getByLabelText('Joelho direito')).getByText('Era 33,0 kgf em 10/07/2026.')).toBeTruthy();
  });

  it('com menos de dois exames marcados avisa e desativa o botão do laudo', async () => {
    await abrirEvolucao();
    await screen.findByText('Quais exames comparar?');
    const botao = () => screen.getByRole('button', { name: /Ver laudo comparativo/ }) as HTMLButtonElement;
    expect(botao().disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Desmarcar todos' }));
    expect(contagem()).toBe('0 de 4 exames marcados');
    expect(screen.getByText('Marque pelo menos dois exames desta articulação para comparar.')).toBeTruthy();
    expect(screen.getByText('Marque pelo menos dois exames da mesma articulação para gerar o laudo.')).toBeTruthy();
    expect(botao().disabled).toBe(true);
    fireEvent.click(caixa('15/11/2026'));
    expect(screen.getByText('Marque pelo menos dois exames desta articulação para comparar.')).toBeTruthy();
    expect(botao().disabled).toBe(true);
    fireEvent.click(caixa('20/09/2026'));
    expect(screen.queryByText('Marque pelo menos dois exames desta articulação para comparar.')).toBeNull();
    expect(botao().disabled).toBe(false);
  });

  it('"Escolher datas" filtra pelas datas, inclusive os extremos, e avisa quando o início vem depois do fim', async () => {
    await abrirEvolucao();
    await screen.findByText('Quais exames comparar?');
    periodo('Escolher datas');
    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2026-07-10' } });
    fireEvent.change(screen.getByLabelText('Até'), { target: { value: '2026-09-20' } });
    expect(contagem()).toBe('2 de 2 exames marcados');
    expect(caixa('10/07/2026')).toBeTruthy();
    expect(caixa('20/09/2026')).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: 'Exame de 10/03/2026' })).toBeNull();
    // Datas invertidas: o campo "Até" nem aceita antes do início (min), mas o valor digitado ainda precisa dar aviso.
    fireEvent.change(screen.getByLabelText('Até'), { target: { value: '2026-03-01' } });
    expect((await screen.findByRole('alert')).textContent).toMatch(/data de início é depois da data de fim/);
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
  });

  it('período sem nenhum exame diz isso', async () => {
    await abrirEvolucao();
    await screen.findByText('Quais exames comparar?');
    periodo('Escolher datas');
    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2026-12-01' } });
    expect(screen.getByText('Nenhum exame neste período.')).toBeTruthy();
  });

  it('o laudo comparativo recebe os exames marcados, a unidade e o profissional, e a prévia abre', async () => {
    await abrirEvolucao();
    await screen.findByText('Quais exames comparar?');
    fireEvent.click(caixa('10/07/2026'));
    fireEvent.click(screen.getByRole('button', { name: /Ver laudo comparativo/ }));
    await waitFor(() => expect(h.gerar).toHaveBeenCalledTimes(1));
    const [dados, apenasGerar] = h.gerar.mock.calls[0] as [{ paciente: string; profissional: string; c: { unidade: string }; sujeito: { idade: number }; comparacoes: { regiao: string; exames: { id: string }[] }[] }, boolean];
    expect(apenasGerar).toBe(true);
    expect(dados.paciente).toBe('Gustavo Souza Mello');
    expect(dados.profissional).toBe('Rafael Mocbel · CREFITO 123');
    expect(dados.c.unidade).toBe('kgf');
    expect(dados.sujeito.idade).toBe(30);
    expect(dados.comparacoes.map((c) => c.regiao)).toEqual(['joelho']);
    expect(dados.comparacoes[0].exames.map((e) => e.id)).toEqual(['e1', 'e3', 'e4']);
    expect((await screen.findByRole('dialog', { name: 'Prévia do PDF' })).textContent).toBe('Prévia · comparação da força · Comparacao_de_forca_X.pdf');
  });

  it('se o PDF falhar, mostra o motivo e o botão volta a funcionar', async () => {
    h.gerar.mockRejectedValueOnce(new Error('Sem memória para o PDF'));
    await abrirEvolucao();
    await screen.findByText('Quais exames comparar?');
    fireEvent.click(screen.getByRole('button', { name: /Ver laudo comparativo/ }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith('Sem memória para o PDF'));
    await waitFor(() => expect((screen.getByRole('button', { name: /Ver laudo comparativo/ }) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.queryByRole('dialog', { name: 'Prévia do PDF' })).toBeNull();
  });

  it('com mais de uma articulação, o PDF leva todas que têm dois exames e a tela mostra a escolhida', async () => {
    await abrirEvolucao([
      ...EXAMES,
      exameDoBanco('o1', '2026-05-01', { agD: 10, agE: 11, anD: 8, anE: 8 }, 'ombro'),
      exameDoBanco('o2', '2026-11-01', { agD: 12, agE: 10, anD: 8.2, anE: 9 }, 'ombro'),
    ]);
    await screen.findByText('Quais exames comparar?');
    expect(screen.getByText('No PDF: Joelho, Ombro (rotações)')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ombro (rotações)' }));
    expect(screen.getByText(/^Comparação · Ombro \(rotações\)$/)).toBeTruthy();
    expect(screen.getByLabelText('Ombro (rotações) direito')).toBeTruthy();
    // Desmarcando um dos dois exames do ombro, ele sai do PDF; a nota continua visível mesmo com o ombro na tela.
    fireEvent.click(caixa('01/05/2026'));
    expect(screen.getByText('No PDF: Joelho')).toBeTruthy();
    expect(screen.getByText('Marque pelo menos dois exames desta articulação para comparar.')).toBeTruthy();
  });

  it('com um exame só não há o que escolher: sem o seletor e com a explicação de antes', async () => {
    await abrirEvolucao([EXAMES[0]]);
    expect(await screen.findByText('A evolução aparece a partir da segunda avaliação da mesma articulação.')).toBeTruthy();
    expect(screen.queryByText('Quais exames comparar?')).toBeNull();
  });

  it('os rótulos do gráfico e da tabela trazem o ano quando os exames passam de um ano para outro', async () => {
    await abrirEvolucao([exameDoBanco('a1', '2025-12-20', { agD: 30, agE: 30 }), exameDoBanco('a2', '2026-03-10', { agD: 33, agE: 31 })]);
    await screen.findByText('Quais exames comparar?');
    expect(linhasDoHistorico()).toEqual(['10/03/2026', '20/12/2025']);
    expect(screen.getByText('Comparamos 2 avaliações de joelho, de 20/12/2025 a 10/03/2026.')).toBeTruthy();
  });
});
