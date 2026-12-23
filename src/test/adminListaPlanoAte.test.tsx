import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

// Administração: cada aba do painel do dono mostra só a sua parte; a seção Receitas e vencimentos fica logo depois de
// "Pagamentos a confirmar" (em "tudo"), e a lista de profissionais ganha a coluna "Plano até" e o filtro "Vencendo".

const h = vi.hoisted(() => ({
  dados: null as unknown,
  invoke: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: (...args: unknown[]) => h.invoke(...args) }, rpc: (...args: unknown[]) => h.rpc(...args) },
}));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/hooks/useAdminMetrics', () => ({
  useAdminMetrics: () => ({ data: h.dados, isLoading: false, error: null, refetch: vi.fn(), isFetching: false }),
  atualizarPlano: vi.fn(), removerPlano: vi.fn(), concederPlano: vi.fn(), revogarCortesia: vi.fn(), grandfatherTodos: vi.fn(),
  criarLinkParceiro: vi.fn(), revogarLinkParceiro: vi.fn(), traduzirBibliotecaBatch: vi.fn(),
}));
vi.mock('@/components/admin/PremiumClienteCard', () => ({ default: () => null }));
vi.mock('@/components/admin/ClinicasVagasCard', () => ({ default: () => null }));
vi.mock('@/components/admin/PagamentosPlanoCard', () => ({
  default: () => <div data-testid="pagamentos-a-confirmar" />,
  ID_DOS_PAGAMENTOS_A_CONFIRMAR: 'pagamentos-a-confirmar',
}));
vi.mock('@/components/admin/ReceitasVencimentosCard', () => ({ default: () => <div data-testid="receitas-vencimentos" /> }));
vi.mock('recharts', () => {
  const Vazio = () => null;
  return {
    ResponsiveContainer: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
    LineChart: Vazio, Line: Vazio, BarChart: Vazio, Bar: Vazio, XAxis: Vazio, YAxis: Vazio, CartesianGrid: Vazio, Tooltip: Vazio, Legend: Vazio, Cell: Vazio,
  };
});

import Admin, { type AbaDoPainel } from '@/pages/Admin';

// Hoje, nos testes: 23/12/2026 ao meio-dia em Brasília.
const AGORA = new Date('2026-12-23T15:00:00Z');
const emDias = (n: number) => new Date(AGORA.getTime() + n * 86_400_000).toISOString();

const prof = (parcial: Record<string, unknown>) => ({
  id: 'p', nome: 'Ana Moura', email: 'ana@exemplo.invalid', telefone: '', especialidade: 'fisioterapeuta', especialidade_texto: '', crefito: '',
  cidade: '', uf: '', clinica: '', plano: 'Profissional', status_assinatura: 'ativa', cadastrado_em: '2026-01-10T12:00:00Z',
  origem: 'pix_manual', data_fim: emDias(20), periodo: 'mensal', ultima_atividade: emDias(-1), ...parcial,
});

function metricas() {
  return {
    gerado_em: AGORA.toISOString(),
    resumo: { mrr_total: 0, mrr_profissionais: 0, mrr_alunos: 0, clinicas_ativas: 0, clinicas_total: 0, profissionais_ativos: 0, profissionais_total: 9, alunos_ativos: 0, alunos_total: 0, inadimplentes: 0, receita_vendas_12m: 0 },
    clinicas: { total: 0, ativas: 0, lista: [] },
    profissionais: { total: 9, ativos: 5, por_especialidade: [{ especialidade: 'fisioterapeuta', total: 9 }] },
    profissionais_lista: [
      prof({ id: 'ana', nome: 'Ana Moura', data_fim: emDias(20) }),
      prof({ id: 'bea', nome: 'Beatriz Lemos', email: 'bea@exemplo.invalid', data_fim: emDias(3) }),
      prof({ id: 'mar', nome: 'Marcos Teles', email: 'marcos@exemplo.invalid', plano: 'Essencial', data_fim: emDias(-2) }),
      prof({ id: 'hel', nome: 'Helena Prado', email: 'helena@exemplo.invalid', plano: 'Essencial', periodo: 'anual', data_fim: emDias(364) }),
      prof({ id: 'ant', nome: 'Paulo Antigo', email: 'paulo@exemplo.invalid', data_fim: emDias(-10) }),
      prof({ id: 'luc', nome: 'Lucas Brandão', email: 'lucas@exemplo.invalid', status_assinatura: 'trial', origem: 'trial_signup', periodo: null, data_fim: emDias(6) }),
      prof({ id: 'par', nome: 'Parceira de Vendas', email: 'parceira@exemplo.invalid', status_assinatura: 'ativa', origem: 'cortesia', periodo: null, data_fim: null }),
      prof({ id: 'fun', nome: 'Fundadora Um', email: 'fundadora@exemplo.invalid', origem: 'fundador', periodo: null, data_fim: null }),
      prof({ id: 'sem', nome: 'Sem Plano Ainda', email: 'sem@exemplo.invalid', plano: '—', status_assinatura: 'sem assinatura', origem: null, periodo: null, data_fim: null }),
    ],
    assinaturas_profissionais: { por_status: {}, mrr: 0, por_plano: [] },
    assinaturas_alunos: { por_status: {}, mrr: 0, inadimplentes: 0 },
    evolucao_mensal: [],
    vendas: { receita_12m: 0, por_forma_pagamento: [] },
    planos: [],
    formas_pagamento: [],
    cortesias: [],
    parceiro_links: [],
  };
}

function montar(aba: AbaDoPainel = 'tudo') {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={cliente}>
      <MemoryRouter>
        <Admin aba={aba} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const linhaDe = (nome: string) => {
  const celula = screen.getAllByText(nome).find((e) => e.closest('tr'));
  if (!celula) throw new Error(`linha de ${nome} não encontrada`);
  return celula.closest('tr') as HTMLElement;
};
const nomesNaLista = () => {
  const tabela = screen.getByText('Plano até').closest('table');
  if (!tabela) throw new Error('tabela de profissionais não encontrada');
  return within(tabela).getAllByRole('row').slice(1).map((l) => within(l).getAllByRole('cell')[0].querySelector('div')?.textContent ?? '');
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AGORA);
  h.dados = metricas();
  h.invoke.mockReset();
  h.rpc.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('o que cada aba do painel mostra', () => {
  it('em "tudo", a seção Receitas e vencimentos fica logo depois de "Pagamentos a confirmar" e antes dos indicadores', () => {
    montar();
    const pagamentos = screen.getByTestId('pagamentos-a-confirmar');
    const receitas = screen.getByTestId('receitas-vencimentos');
    expect(pagamentos.compareDocumentPosition(receitas) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const indicador = screen.getByText(/^Vendas \(/);
    expect(receitas.compareDocumentPosition(indicador) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('aba Visão geral: indicadores e gráficos, sem a lista de profissionais nem os cartões de pagamento', () => {
    montar('visao-geral');
    expect(screen.getByText(/^Vendas \(/)).toBeTruthy();
    expect(screen.queryByText('Plano até')).toBeNull();
    expect(screen.queryByTestId('pagamentos-a-confirmar')).toBeNull();
    expect(screen.queryByTestId('receitas-vencimentos')).toBeNull();
  });

  it('aba Profissionais: a lista com "Plano até" e as ferramentas, sem os indicadores', () => {
    montar('profissionais');
    expect(screen.getByText('Plano até')).toBeTruthy();
    expect(screen.queryByText(/^Vendas \(/)).toBeNull();
    expect(screen.queryByTestId('receitas-vencimentos')).toBeNull();
  });

  it('abas Receitas e Pagamentos mostram só o próprio cartão e não esperam as métricas gerais', () => {
    const receitas = montar('receitas');
    expect(screen.getByTestId('receitas-vencimentos')).toBeTruthy();
    expect(screen.queryByTestId('pagamentos-a-confirmar')).toBeNull();
    expect(h.invoke).not.toHaveBeenCalled();
    receitas.unmount();
    montar('pagamentos');
    expect(screen.getByTestId('pagamentos-a-confirmar')).toBeTruthy();
    expect(screen.queryByTestId('receitas-vencimentos')).toBeNull();
    expect(h.invoke).not.toHaveBeenCalled();
  });
});

describe('coluna "Plano até"', () => {
  it('mostra a data e quantos dias faltam para quem paga por Pix', () => {
    montar();
    expect(screen.getByText('Plano até')).toBeTruthy();
    const ana = within(linhaDe('Ana Moura')).getByTestId('plano-ate');
    expect(within(ana).getByText('12/01/2027')).toBeTruthy();
    expect(within(ana).getByText('em 20 dias')).toBeTruthy();
    const helena = within(linhaDe('Helena Prado')).getByTestId('plano-ate');
    expect(within(helena).getByText('22/12/2027')).toBeTruthy();
    expect(within(helena).getByText('em 364 dias')).toBeTruthy();
  });

  it('avisa em âmbar quem vence em até 7 dias e em vermelho quem está na carência', () => {
    montar();
    const beatriz = within(linhaDe('Beatriz Lemos')).getByTestId('plano-ate');
    expect(within(beatriz).getByText('vence em 3 dias').className).toMatch(/amber/);
    const marcos = within(linhaDe('Marcos Teles')).getByTestId('plano-ate');
    expect(within(marcos).getByText('venceu 21/12')).toBeTruthy();
    expect(within(marcos).getByText('na carência, acesso até 24/12').className).toMatch(/destructive/);
  });

  it('plano vencido além da carência, teste, cortesia, fundador e sem plano', () => {
    montar();
    expect(within(within(linhaDe('Paulo Antigo')).getByTestId('plano-ate')).getByText('voltou para a base grátis')).toBeTruthy();
    expect(within(within(linhaDe('Lucas Brandão')).getByTestId('plano-ate')).getByText('expira em 6 dias')).toBeTruthy();
    expect(within(linhaDe('Parceira de Vendas')).getByText('sem data de fim')).toBeTruthy();
    expect(within(linhaDe('Fundadora Um')).getByText('sem data de fim')).toBeTruthy();
    expect(within(linhaDe('Sem Plano Ainda')).queryByTestId('plano-ate')).toBeNull();
  });

  it('o plano de quem paga mostra mensal ou anual; teste, cortesia e fundador não', () => {
    montar();
    expect(within(linhaDe('Ana Moura')).getByText(/· mensal/)).toBeTruthy();
    expect(within(linhaDe('Helena Prado')).getByText(/· anual/)).toBeTruthy();
    expect(within(linhaDe('Lucas Brandão')).queryByText(/· (mensal|anual)/)).toBeNull();
    expect(within(linhaDe('Parceira de Vendas')).queryByText(/· (mensal|anual)/)).toBeNull();
  });

  it('quem já cancelou não mostra mensal/anual ao lado do plano, mesmo com um Pix antigo confirmado', () => {
    const dados = metricas();
    dados.profissionais_lista.push(prof({ id: 'can', nome: 'Carla Cancelada', email: 'carla@exemplo.invalid', status_assinatura: 'cancelada', periodo: 'mensal', data_fim: emDias(-40) }));
    h.dados = dados;
    montar();
    expect(within(linhaDe('Carla Cancelada')).queryByText(/· (mensal|anual)/)).toBeNull();
  });

  it('o aviso de teste "expira em 6d" na coluna Situação continua como era', () => {
    montar();
    expect(within(linhaDe('Lucas Brandão')).getByText('expira em 6d')).toBeTruthy();
  });
});

describe('filtro "Vencendo"', () => {
  it('conta a carência e quem vence em até 30 dias, só entre os pagos por Pix', () => {
    montar();
    expect(screen.getByRole('button', { name: 'Vencendo (3)' })).toBeTruthy();
  });

  it('ao tocar, a lista fica só com quem está vencendo', () => {
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Vencendo (3)' }));
    expect(nomesNaLista().sort()).toEqual(['Ana Moura', 'Beatriz Lemos', 'Marcos Teles']);
  });

  it('os outros filtros e contagens continuam iguais', () => {
    montar();
    expect(screen.getByRole('button', { name: 'Todos (9)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pagantes (5)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Trial (1)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cortesia (1)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Fundador (1)' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Pagantes (5)' }));
    expect(nomesNaLista()).toHaveLength(5);
  });

  it('sem ninguém vencendo, o filtro mostra zero e a lista vazia', () => {
    const dados = metricas();
    dados.profissionais_lista = dados.profissionais_lista.filter((p) => p.id === 'hel' || p.id === 'luc');
    h.dados = dados;
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Vencendo (0)' }));
    expect(screen.getByText('Nenhum profissional encontrado.')).toBeTruthy();
  });
});
