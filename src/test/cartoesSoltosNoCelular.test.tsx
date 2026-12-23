// Dinamometria (início) e Exportar dados: no celular os cartões dos passos viram seções soltas e as listas ficam num só bloco
// branco (uma caixa por vez); do tablet para cima nada muda. O jsdom não aplica CSS, então o teste confere as classes que
// ligam o visual do celular (max-sm:) e as que mantêm o do computador.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const PACIENTES = [
  { id: 'c1', nome: 'Ana', sobrenome: 'Moura', data_nascimento: null, sexo: null, genero: null },
  { id: 'c2', nome: 'Bruno', sobrenome: 'Camargo', data_nascimento: null, sexo: null, genero: null },
];

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'T1', email: 'prof@exemplo.com' }, loading: false }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/integrations/supabase/client', () => {
  const cadeia: unknown = new Proxy({}, {
    get: (_alvo, prop) => {
      if (prop === 'then') return (resolve: (v: unknown) => void) => resolve({ data: PACIENTES, error: null });
      return () => cadeia;
    },
  });
  return { supabase: { from: () => cadeia } };
});

import DinamometriaInicio from '@/pages/DinamometriaInicio';
import ExportarDados from '@/pages/ExportarDados';

function abrir(tela: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}><MemoryRouter>{tela}</MemoryRouter></QueryClientProvider>,
  );
}

afterEach(() => cleanup());

const cartaoDoPasso = (titulo: string) => {
  const el = screen.getByText(titulo).closest('div.rounded-lg');
  if (!el) throw new Error(`cartão de "${titulo}" não encontrado`);
  return el as HTMLElement;
};

describe('Dinamometria, início: opção B no celular', () => {
  it('os três cartões de passo viram seções soltas no celular e seguem cartões no computador', async () => {
    abrir(<DinamometriaInicio />);
    await screen.findByText('Ana Moura');
    for (const titulo of ['Célula de carga', 'Paciente', 'Como usar']) {
      const c = cartaoDoPasso(titulo);
      expect(c.className).toContain('max-sm:border-0');
      expect(c.className).toContain('max-sm:bg-transparent');
      expect(c.className).toContain('max-sm:shadow-none');
      expect(c.className).toContain('max-sm:p-0');
      expect(c.className).toMatch(/(^|\s)border(\s|$)/);
      expect(c.className).toContain('bg-card');
    }
  });

  it('a lista de pacientes e o "Cadastrar paciente novo" ficam no mesmo bloco, sem caixa própria no celular', async () => {
    abrir(<DinamometriaInicio />);
    const linha = await screen.findByRole('button', { name: /Ana Moura/ });
    const lista = linha.parentElement as HTMLElement;
    const bloco = lista.parentElement as HTMLElement;
    const novo = screen.getByRole('link', { name: /Cadastrar paciente novo/ });
    expect(bloco.contains(novo)).toBe(true);
    expect(bloco.className).toContain('max-sm:bg-card');
    expect(bloco.className).toContain('max-sm:overflow-hidden');
    expect(lista.className).toContain('max-sm:border-0');
    expect(lista.className).toContain('max-sm:rounded-none');
    expect(lista.className).toContain('divide-y');
    expect(linha.className).toContain('max-sm:px-4');
    expect(novo.className).toContain('max-sm:border-t');
    expect(novo.className).toContain('max-sm:w-full');
  });

  it('Teste de força e Treino viram duas linhas de um só bloco, com seta à direita', async () => {
    abrir(<DinamometriaInicio />);
    await screen.findByText('Ana Moura');
    const teste = screen.getByText('Teste de força').closest('button') as HTMLElement;
    const treino = screen.getByText('Treino').closest('button') as HTMLElement;
    expect(teste.parentElement).toBe(treino.parentElement);
    const bloco = teste.parentElement as HTMLElement;
    expect(bloco.className).toContain('max-sm:divide-y');
    expect(bloco.className).toContain('max-sm:bg-card');
    expect(bloco.className).toContain('sm:grid-cols-2');
    for (const b of [teste, treino]) {
      expect(b.className).toContain('max-sm:border-0');
      expect(b.className).toContain('max-sm:rounded-none');
      expect(b.className).toContain('border-2');
      expect(b.querySelector('.lucide-chevron-right')).not.toBeNull();
      expect(b).toBeDisabled();
    }
  });

  it('nenhum conteúdo foi trocado: os textos dos passos e das opções continuam todos', async () => {
    abrir(<DinamometriaInicio />);
    await screen.findByText('Ana Moura');
    expect(screen.getByText('Bruno Camargo')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Buscar paciente pelo nome')).toBeInTheDocument();
    expect(screen.getByText(/Avaliação por articulação/)).toBeInTheDocument();
    expect(screen.getByText(/Isometria com alvo/)).toBeInTheDocument();
  });
});

describe('Exportar todos os dados: opção B no celular', () => {
  it('o cartão em volta some no celular e o aviso "Não incluso" é a única caixa', async () => {
    abrir(<ExportarDados />);
    const cartao = (await screen.findByText('O que está incluído')).closest('div.rounded-lg') as HTMLElement;
    expect(cartao.className).toContain('max-sm:border-0');
    expect(cartao.className).toContain('max-sm:bg-transparent');
    expect(cartao.className).toContain('max-sm:shadow-none');
    expect(cartao.className).toMatch(/(^|\s)border(\s|$)/);
    const nota = screen.getByText(/Não incluso:/).closest('div.rounded-xl') as HTMLElement;
    expect(nota).not.toBeNull();
    expect(cartao.contains(nota)).toBe(true);
    expect(screen.getByRole('button', { name: /Exportar tudo \(ZIP\)/ })).toBeInTheDocument();
  });
});
