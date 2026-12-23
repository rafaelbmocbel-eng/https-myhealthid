// Parte 2 de "menos cartões dentro de cartões": no celular o Histórico de testes (Dinamometria) e os Detalhes por tabela
// (Exportar dados) viram seção solta com um só bloco branco (opção B), e o "Atualizar por área" da Base Científica mantém o
// cartão e troca as caixas por linhas com fio (opção A). O jsdom não aplica CSS, então o teste confere as classes que ligam o
// visual do celular (max-sm:) e as que mantêm o do computador.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const PACIENTES = [
  { id: 'c1', nome: 'Ana', sobrenome: 'Moura', data_nascimento: null, sexo: null, genero: null },
];

const EXAMES = [
  {
    id: 'e1', data_exame: '2026-12-15', created_at: '2026-12-15T14:00:00Z', resumo: '',
    dados: { analise: { versao: 2, movimentos: [{ regiao: 'joelho', slots: {} }] }, resultado: 'Joelho: o quadríceps esquerdo tem 18% menos força que o direito.\n\nFadiga parecida nos dois lados.' },
  },
  {
    id: 'e2', data_exame: '2026-11-03', created_at: '2026-11-03T14:00:00Z', resumo: '',
    dados: { analise: { versao: 2, movimentos: [{ regiao: 'joelho', slots: {} }, { regiao: 'quadril', slots: {} }] }, resultado: 'Primeira avaliação.' },
  },
];
const TREINOS = [
  { id: 't1', created_at: '2026-12-10T13:00:00Z', titulo: 'Treino · Joelho · 70% do alvo', descricao: 'Isometria com alvo\nTempo no alvo: 82%' },
];

const TABELAS: Record<string, unknown[]> = {
  pacientes: PACIENTES,
  exames_presenciais: EXAMES,
  notas_prontuario: TREINOS,
  profiles: [{ id: 'T1', nome: 'Profissional' }],
};

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'T1', email: 'prof@exemplo.com' }, loading: false }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/hooks/useEquipeCientifica', () => ({ useEquipeCientifica: () => ({ ehEquipe: true, loading: false }) }));
vi.mock('@/integrations/supabase/client', () => {
  const cadeia = (tabela: string): unknown => new Proxy({}, {
    get: (_alvo, prop) => {
      if (prop === 'then') {
        return (resolve: (v: unknown) => void) => resolve({ data: TABELAS[tabela] ?? [], error: null, count: tabela === 'evidence_library' ? 4213 : null });
      }
      return () => cadeia(tabela);
    },
  });
  return { supabase: { from: (tabela: string) => cadeia(tabela) } };
});

import DinamometriaInicio from '@/pages/DinamometriaInicio';
import ExportarDados from '@/pages/ExportarDados';
import BaseCientifica from '@/pages/BaseCientifica';

function abrir(tela: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}><MemoryRouter>{tela}</MemoryRouter></QueryClientProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
});
afterEach(() => cleanup());

describe('Dinamometria, Histórico de testes: opção B no celular', () => {
  async function abrirHistorico() {
    abrir(<DinamometriaInicio />);
    fireEvent.click(await screen.findByRole('button', { name: /Ana Moura/ }));
    await screen.findByText('Treino · Joelho · 70% do alvo');
  }

  it('o cartão do histórico vira seção solta no celular e segue cartão no computador', async () => {
    await abrirHistorico();
    const cartao = screen.getByText('Histórico de testes').closest('div.rounded-lg') as HTMLElement;
    expect(cartao.className).toContain('max-sm:border-0');
    expect(cartao.className).toContain('max-sm:bg-transparent');
    expect(cartao.className).toContain('max-sm:shadow-none');
    expect(cartao.className).toContain('max-sm:p-0');
    expect(cartao.className).toMatch(/(^|\s)border(\s|$)/);
    expect(cartao.className).toContain('bg-card');
  });

  it('testes e treinos ficam no mesmo bloco branco, sem caixa própria no celular', async () => {
    await abrirHistorico();
    const teste = screen.getByText('Teste de força · Joelho').closest('button') as HTMLElement;
    const treino = screen.getByText('Treino · Joelho · 70% do alvo').closest('button') as HTMLElement;
    const caixaTeste = teste.parentElement as HTMLElement;
    const caixaTreino = treino.parentElement as HTMLElement;
    expect(caixaTeste.parentElement).toBe(caixaTreino.parentElement);
    const bloco = caixaTeste.parentElement as HTMLElement;
    expect(bloco.className).toContain('max-sm:bg-card');
    expect(bloco.className).toContain('max-sm:overflow-hidden');
    expect(bloco.className).toContain('max-sm:divide-y');
    expect(bloco.className).toContain('max-sm:space-y-0');
    expect(bloco.className).toContain('space-y-2');
    for (const caixa of [caixaTeste, caixaTreino]) {
      expect(caixa.className).toContain('max-sm:border-0');
      expect(caixa.className).toContain('max-sm:rounded-none');
      expect(caixa.className).toContain('rounded-xl');
      expect(caixa.className).toMatch(/(^|\s)border(\s|$)/);
    }
    for (const botao of [teste, treino]) {
      expect(botao.className).toContain('max-sm:px-4');
      expect(botao.className).toContain('p-3');
    }
  });

  it('abrir um exame mostra o laudo e os botões de sempre, com o recuo de 16 px no celular', async () => {
    await abrirHistorico();
    fireEvent.click(screen.getByText('Teste de força · Joelho').closest('button') as HTMLElement);
    expect(screen.getByText('Laudo')).toBeInTheDocument();
    expect(screen.getByText(/o quadríceps esquerdo tem 18% menos força/)).toBeInTheDocument();
    expect(screen.getByText('Ver resultado completo e PDF')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Excluir exame/ })).toBeInTheDocument();
    const painel = screen.getByText('Laudo').parentElement as HTMLElement;
    expect(painel.className).toContain('max-sm:px-4');
    expect(painel.className).toContain('border-t');

    fireEvent.click(screen.getByText('Treino · Joelho · 70% do alvo').closest('button') as HTMLElement);
    expect(screen.getByRole('button', { name: /Excluir treino/ })).toBeInTheDocument();
    const painelTreino = screen.getByText('Tempo no alvo: 82%').parentElement as HTMLElement;
    expect(painelTreino.className).toContain('max-sm:px-4');
  });
});

describe('Exportar todos os dados, Detalhes por tabela: opção B no celular', () => {
  const criar = URL.createObjectURL;
  const revogar = URL.revokeObjectURL;
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:teste');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });
  afterEach(() => {
    URL.createObjectURL = criar;
    URL.revokeObjectURL = revogar;
    vi.restoreAllMocks();
  });

  async function exportar() {
    abrir(<ExportarDados />);
    fireEvent.click(await screen.findByRole('button', { name: /Exportar tudo \(ZIP\)/ }));
    await screen.findByText('Detalhes por tabela');
    await waitFor(() => expect(screen.getByText(/Concluído/)).toBeInTheDocument(), { timeout: 15000 });
  }

  it('o cartão some no celular e a lista vira o único bloco, ainda rolando por dentro', async () => {
    await exportar();
    const cartao = screen.getByText('Detalhes por tabela').closest('div.rounded-lg') as HTMLElement;
    expect(cartao.className).toContain('max-sm:border-0');
    expect(cartao.className).toContain('max-sm:bg-transparent');
    expect(cartao.className).toContain('max-sm:shadow-none');
    expect(cartao.className).toContain('max-sm:p-0');
    expect(cartao.className).toMatch(/(^|\s)border(\s|$)/);

    const lista = screen.getByText('profiles').closest('div.max-h-96') as HTMLElement;
    expect(lista).not.toBeNull();
    expect(cartao.contains(lista)).toBe(true);
    expect(lista.className).toContain('overflow-auto');
    expect(lista.className).not.toContain('max-sm:overflow-hidden');
    expect(lista.className).toContain('max-sm:bg-card');
    expect(lista.className).toContain('max-sm:rounded-lg');
    expect(lista.className).toContain('divide-y');
    expect(lista.className).toMatch(/(^|\s)border(\s|$)/);
  });

  it('uma linha aparece como "1 linha"; as outras seguem no plural', async () => {
    await exportar();
    const linhaProfiles = screen.getByText('profiles').closest('div.flex.items-center.justify-between') as HTMLElement;
    expect(linhaProfiles.textContent).toContain('1 linha');
    expect(linhaProfiles.textContent).not.toContain('1 linhas');
    const linhaVazia = screen.getByText('config_agenda').closest('div.flex.items-center.justify-between') as HTMLElement;
    expect(linhaVazia.textContent).toContain('0 linhas');
    expect(screen.queryByText(/(^|\s)1 linhas/)).toBeNull();
  });
});

describe('Base Científica, Atualizar por área: opção A no celular', () => {
  it('o cartão continua e as sete caixas viram linhas com fio no celular', async () => {
    abrir(<BaseCientifica />);
    const botoes = await screen.findAllByTitle(/Carga inicial completa/);
    expect(botoes).toHaveLength(7);

    const primeira = botoes[0].parentElement?.parentElement as HTMLElement;
    const lista = primeira.parentElement as HTMLElement;
    expect(lista.className).toContain('max-sm:gap-0');
    expect(lista.className).toContain('max-sm:divide-y');
    expect(lista.className).toContain('max-sm:border-t');
    expect(lista.className).toContain('sm:grid-cols-2');
    expect(lista.className).toContain('gap-2');

    for (const b of botoes) {
      const linha = b.parentElement?.parentElement as HTMLElement;
      expect(linha.parentElement).toBe(lista);
      expect(linha.className).toContain('max-sm:border-0');
      expect(linha.className).toContain('max-sm:rounded-none');
      expect(linha.className).toContain('max-sm:px-0');
      expect(linha.className).toContain('rounded-xl');
      expect(linha.className).toContain('p-3');
      expect(linha.className).toMatch(/(^|\s)border(\s|$)/);
    }

    const cartao = lista.closest('div.rounded-lg') as HTMLElement;
    expect(cartao.className).toContain('p-5');
    expect(cartao.className).not.toContain('max-sm:border-0');
    expect(cartao.className).not.toContain('max-sm:bg-transparent');
  });

  it('nada mudou nos botões e nos textos: baixar, atualizar e gerar exercícios por área', async () => {
    abrir(<BaseCientifica />);
    await screen.findAllByTitle(/Carga inicial completa/);
    expect(screen.getByText('Atualizar por área · ✨ Gerar exercícios')).toBeInTheDocument();
    expect(screen.getAllByTitle('Atualizar (últimos 10 dias)')).toHaveLength(7);
    expect(screen.getAllByTitle(/Gerar exercícios terapêuticos por IA/)).toHaveLength(7);
    expect(screen.getByRole('link', { name: /Revisar e liberar exercícios gerados/ })).toBeInTheDocument();
  });
});
