// Parte 3 de "menos cartões dentro de cartões", blocos 3 e 4 (portal do cliente): no celular, "Questionários do plano" e
// "Histórico Clínico Estratégico" deixam de ser um cartão com várias caixas dentro. O cartão de fora some e as linhas viram um
// bloco só, separadas por filetes. A pergunta do plano nutricional entra no mesmo bloco dos questionários. O jsdom não aplica CSS,
// então o teste confere as classes max-sm: (celular) e as que mantêm o visual do computador.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({ gratuito: false }));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
vi.mock('@/hooks/useWellnessAccess', () => ({
  useWellnessAccess: () => ({ isFree: h.gratuito, isInTrial: false, isLoading: false, isError: false }),
}));
vi.mock('react-router-dom', async (importar) => ({
  ...(await importar<typeof import('react-router-dom')>()),
  useNavigate: () => vi.fn(),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (tabela: string) => {
      const b: Record<string, unknown> = {};
      const resolver = () => {
        if (tabela === 'myid_avaliacoes') {
          return { data: { resultado_processado: { scores: { D: 1, EFI: 9, P: 8, I: 1, R: 9, C: 9, AF: 9, HID: 9, NUT: 9, ERG: 9, N: 1 } } }, error: null };
        }
        if (tabela === 'pacientes') return { data: { id: 'pac-1', historico_clinico: null, terapeuta_id: 'prof-1' }, error: null };
        if (tabela === 'questionarios_clinicos') return { data: [], error: null };
        return { data: null, error: null };
      };
      for (const m of ['select', 'eq', 'order', 'limit', 'update']) b[m] = () => b;
      b.maybeSingle = () => Promise.resolve(resolver());
      b.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(resolver()).then(ok, ko);
      return b;
    },
    functions: { invoke: () => Promise.resolve({ data: null, error: null }) },
  },
}));

import QuestionariosClinicosSection from '@/components/paciente/QuestionariosClinicosSection';
import HistoricoClinicoCard from '@/components/paciente/HistoricoClinicoCard';

beforeAll(() => {
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
});

beforeEach(() => {
  window.localStorage.clear();
  h.gratuito = false;
});

function montar(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);
}

const CARTAO_DE_FORA = ['max-sm:rounded-none', 'max-sm:border-0', 'max-sm:bg-transparent', 'max-sm:p-0', 'max-sm:shadow-none'];
const BLOCO = ['max-sm:overflow-hidden', 'max-sm:rounded-lg', 'max-sm:border', 'max-sm:bg-card', 'max-sm:divide-y', 'max-sm:space-y-0'];

describe('Questionários do plano: no celular, um bloco só e o cartão de fora some', () => {
  it('os questionários e a pergunta do plano nutricional ficam no mesmo bloco, separados por filetes', async () => {
    montar(<QuestionariosClinicosSection pacienteId="pac-1" variante="plano" abrirInicial={null} aoAbrirInicial={() => undefined} />);
    const nutricao = await screen.findByText('Perguntas do plano nutricional');
    const titulo = screen.getByText('Questionários do plano');
    const cartao = titulo.closest('div[class*="rounded-lg"][class*="border"]') as HTMLElement;
    for (const c of CARTAO_DE_FORA) expect(cartao.className, c).toContain(c);
    for (const c of ['rounded-lg', 'border', 'bg-card', 'shadow-xs']) expect(cartao.className.split(/\s+/), c).toContain(c);

    const bloco = nutricao.closest('div[class*="max-sm:divide-y"]') as HTMLElement;
    for (const c of BLOCO) expect(bloco.className, c).toContain(c);
    expect(bloco.className).toContain('space-y-2');
    const linhas = within(bloco).getAllByRole('button');
    expect(linhas.length).toBeGreaterThanOrEqual(2);
    expect(within(bloco).getByText('Perguntas do plano nutricional')).toBeInTheDocument();
    for (const linha of linhas.filter((l) => l.className.includes('rounded-xl'))) {
      for (const c of ['max-sm:rounded-none', 'max-sm:border-0', 'max-sm:px-4']) expect(linha.className, c).toContain(c);
    }
  });

  it('a pergunta do plano nutricional perde a própria caixa no celular e segue com a do computador', async () => {
    montar(<QuestionariosClinicosSection pacienteId="pac-1" variante="plano" abrirInicial={null} aoAbrirInicial={() => undefined} />);
    const nutricao = await screen.findByText('Perguntas do plano nutricional');
    const caixa = nutricao.closest('div[class*="overflow-hidden"][class*="rounded-lg"]') as HTMLElement;
    for (const c of ['max-sm:rounded-none', 'max-sm:border-0', 'max-sm:bg-transparent', 'max-sm:shadow-none']) expect(caixa.className, c).toContain(c);
    for (const c of ['rounded-lg', 'border', 'bg-card', 'shadow-xs']) expect(caixa.className.split(/\s+/), c).toContain(c);
  });

  it('sem plano (gratuito) a pergunta nutricional não aparece e o convite Premium continua em caixa', async () => {
    h.gratuito = true;
    montar(<QuestionariosClinicosSection pacienteId="pac-1" variante="plano" abrirInicial={null} aoAbrirInicial={() => undefined} />);
    await screen.findByText('Questionários do plano');
    expect(screen.queryByText('Perguntas do plano nutricional')).toBeNull();
    const convite = (await screen.findByText('Premium')).closest('button') as HTMLElement;
    expect(convite.className).toContain('rounded-xl');
    expect(convite.className).not.toContain('max-sm:');
  });
});

describe('Histórico Clínico Estratégico: no celular, as seis seções viram um bloco só', () => {
  it('o cartão de fora some e as seções ficam separadas por filetes', async () => {
    montar(<HistoricoClinicoCard />);
    const titulo = await screen.findByText('Histórico Clínico Estratégico');
    const cartao = titulo.closest('div[class*="rounded-lg"][class*="border"]') as HTMLElement;
    for (const c of CARTAO_DE_FORA) expect(cartao.className, c).toContain(c);
    for (const c of ['rounded-lg', 'border', 'bg-card', 'shadow-xs']) expect(cartao.className.split(/\s+/), c).toContain(c);

    const doencas = screen.getByText('Doenças crônicas');
    const lista = doencas.closest('div[class*="max-sm:divide-y"]') as HTMLElement;
    for (const c of BLOCO) expect(lista.className, c).toContain(c);
    expect(lista.className).toContain('space-y-2');

    const secoes = Array.from(lista.children) as HTMLElement[];
    expect(secoes).toHaveLength(6);
    for (const s of secoes) {
      for (const c of ['max-sm:rounded-none', 'max-sm:border-0']) expect(s.className, c).toContain(c);
      for (const c of ['border', 'rounded-lg', 'px-4']) expect(s.className.split(/\s+/), c).toContain(c);
    }
  });

  it('o botão de enviar e os nomes das seções continuam lá', async () => {
    montar(<HistoricoClinicoCard />);
    for (const nome of ['Doenças crônicas', 'Cirurgias e internações']) expect(await screen.findByText(nome)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Enviar para meu profissional|Salvar meu histórico/ })).toBeInTheDocument();
  });
});
