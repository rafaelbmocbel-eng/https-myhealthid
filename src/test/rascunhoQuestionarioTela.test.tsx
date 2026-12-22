import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { guardarRascunho, lerRascunho } from '@/lib/rascunhoQuestionario';

type Registro = Record<string, unknown>;

const h = vi.hoisted(() => ({
  respondidos: [] as Registro[],
  inseridos: [] as Registro[],
  sucesso: vi.fn(),
  erro: vi.fn(),
}));

vi.mock('sonner', () => ({ toast: { success: h.sucesso, error: h.erro } }));
vi.mock('@/hooks/useWellnessAccess', () => ({
  useWellnessAccess: () => ({ isFree: true, isInTrial: false, isLoading: false, isError: false }),
}));
vi.mock('@/components/paciente/AnamneseNutricionalCard', () => ({ default: () => <div /> }));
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
        if (tabela === 'questionarios_clinicos') return { data: h.respondidos, error: null };
        return { data: null, error: null };
      };
      for (const m of ['select', 'eq', 'order', 'limit']) b[m] = () => b;
      b.maybeSingle = () => Promise.resolve(resolver());
      b.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(resolver()).then(ok, ko);
      b.insert = (linha: Registro) => { h.inseridos.push(linha); return Promise.resolve({ error: null }); };
      return b;
    },
  },
}));

import QuestionariosClinicosSection from '@/components/paciente/QuestionariosClinicosSection';

const DIA = 24 * 60 * 60 * 1000;

function montar(propriedades: { variante?: 'funil' | 'plano'; abrirInicial?: string | null; pacienteId?: string } = {}) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={cliente}>
      <MemoryRouter>
        <QuestionariosClinicosSection
          pacienteId={propriedades.pacienteId ?? 'pac-1'}
          variante={propriedades.variante ?? 'plano'}
          abrirInicial={propriedades.abrirInicial ?? null}
          aoAbrirInicial={() => undefined}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const tocar = (rotulo: string) => fireEvent.click(screen.getByRole('button', { name: rotulo }));
const abrirPhq4 = async () => fireEvent.click(await screen.findByRole('button', { name: /Como você tem se sentido/ }));
const fechar = () => fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));

/** Responde as primeiras `quantas` perguntas do PHQ-4 com "Vários dias". */
async function responderPhq4(quantas: number) {
  for (let n = 1; n <= quantas; n += 1) {
    await screen.findByText(`Pergunta ${n} de 4`);
    tocar('Vários dias');
  }
}

beforeEach(() => {
  window.localStorage.clear();
  // Com "reduzir movimento" o avanço ao tocar não espera.
  window.matchMedia = ((consulta: string) => ({
    matches: consulta.includes('prefers-reduced-motion'),
    media: consulta,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    onchange: null,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  // O controle deslizante do PSFS mede o próprio tamanho; o jsdom não tem ResizeObserver.
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  h.respondidos = [];
  h.inseridos = [];
  h.sucesso.mockReset();
  h.erro.mockReset();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('guardar enquanto responde', () => {
  it('guarda a cada resposta neste aparelho, mostra "Guardado neste aparelho" e não envia nada', async () => {
    montar();
    await abrirPhq4();
    await screen.findByText('Pergunta 1 de 4');
    expect(screen.queryByText('Guardado neste aparelho')).toBeNull();

    await responderPhq4(2);
    await screen.findByText('Pergunta 3 de 4');
    expect(screen.getByText('Guardado neste aparelho')).toBeTruthy();
    expect(lerRascunho('pac-1', 'phq4', new Date())?.respostas).toEqual({ q1: 1, q2: 1 });
    expect(h.inseridos).toHaveLength(0);
  });

  it('o rascunho é da conta da pessoa: outra conta no mesmo aparelho começa do zero', async () => {
    guardarRascunho('pac-1', 'phq4', { respostas: { q1: 1, q2: 1 }, atividades: null }, new Date());
    montar({ pacienteId: 'pac-2' });
    await abrirPhq4();
    expect(await screen.findByText('Pergunta 1 de 4')).toBeTruthy();
    expect(screen.queryByText('Continuando de onde você parou.')).toBeNull();
  });
});

describe('fechar e voltar', () => {
  it('fechar guarda e avisa; o cartão passa a dizer "Continuar" e onde a pessoa parou', async () => {
    montar();
    await abrirPhq4();
    await responderPhq4(2);
    await screen.findByText('Pergunta 3 de 4');
    fechar();

    await waitFor(() => expect(screen.queryByText('Pergunta 3 de 4')).toBeNull());
    expect(screen.queryByText('Sair do questionário?')).toBeNull();
    expect(h.sucesso).toHaveBeenCalledWith('Respostas guardadas. Você continua de onde parou.');
    const cartao = screen.getByRole('button', { name: /Como você tem se sentido/ });
    expect(cartao.textContent).toContain('Você parou na pergunta 3 de 4. · PHQ-4 · 1 min');
    expect(cartao.textContent).toContain('Continuar');
    expect(cartao.textContent).not.toContain('Responder');
  });

  it('ao voltar, abre na primeira pergunta sem resposta, com "Continuando de onde você parou"', async () => {
    montar();
    await abrirPhq4();
    await responderPhq4(2);
    fechar();
    await waitFor(() => expect(screen.queryByText('Pergunta 3 de 4')).toBeNull());

    await abrirPhq4();
    expect(await screen.findByText('Pergunta 3 de 4')).toBeTruthy();
    expect(screen.getByText('Continuando de onde você parou.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Pergunta anterior/ }));
    await screen.findByText('Pergunta 2 de 4');
    expect(screen.getByRole('button', { name: 'Vários dias' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('"Começar de novo" apaga o rascunho e volta para a pergunta 1', async () => {
    montar();
    await abrirPhq4();
    await responderPhq4(2);
    fechar();
    await waitFor(() => expect(screen.queryByText('Pergunta 3 de 4')).toBeNull());
    await abrirPhq4();
    await screen.findByText('Pergunta 3 de 4');

    fireEvent.click(screen.getByRole('button', { name: 'Começar de novo' }));
    expect(await screen.findByText('Pergunta 1 de 4')).toBeTruthy();
    expect(screen.queryByText('Continuando de onde você parou.')).toBeNull();
    expect(lerRascunho('pac-1', 'phq4', new Date())).toBeNull();
    expect(h.sucesso).toHaveBeenCalledWith('Começando do zero.');
  });

  it('só abrir e fechar de novo não renova a validade do rascunho', async () => {
    const salvoEm = new Date(Date.now() - 1 * DIA);
    guardarRascunho('pac-1', 'phq4', { respostas: { q1: 1, q2: 1 }, atividades: null }, salvoEm);
    montar();
    await abrirPhq4();
    await screen.findByText('Pergunta 3 de 4');
    fechar();
    await waitFor(() => expect(screen.queryByText('Pergunta 3 de 4')).toBeNull());
    expect(lerRascunho('pac-1', 'phq4', new Date())?.salvoEm).toBe(salvoEm.toISOString());
  });

  it('com todas as perguntas respondidas, reabre na conferência final', async () => {
    guardarRascunho('pac-1', 'phq4', { respostas: { q1: 1, q2: 1, q3: 1, q4: 1 }, atividades: null }, new Date());
    montar();
    await abrirPhq4();
    expect(await screen.findByText('Tudo pronto para enviar')).toBeTruthy();
  });
});

describe('enviar e prazo', () => {
  it('ao enviar, o rascunho some e o cartão não existe mais', async () => {
    montar();
    await abrirPhq4();
    await responderPhq4(4);
    fireEvent.click(await screen.findByRole('button', { name: /Enviar respostas/ }));
    await waitFor(() => expect(h.inseridos).toHaveLength(1));
    expect(lerRascunho('pac-1', 'phq4', new Date())).toBeNull();
    expect(window.localStorage.length).toBe(0);
  });

  it('rascunho com mais de 3 dias é ignorado: o cartão volta a "Responder" e começa na pergunta 1', async () => {
    guardarRascunho('pac-1', 'phq4', { respostas: { q1: 1, q2: 1 }, atividades: null }, new Date(Date.now() - 4 * DIA));
    montar();
    const cartao = await screen.findByRole('button', { name: /Como você tem se sentido/ });
    expect(cartao.textContent).toContain('Responder');
    expect(cartao.textContent).not.toContain('Você parou');
    fireEvent.click(cartao);
    expect(await screen.findByText('Pergunta 1 de 4')).toBeTruthy();
  });
});

describe('abrir direto pelo link do Início', () => {
  it('também continua do rascunho', async () => {
    guardarRascunho('pac-1', 'phq4', { respostas: { q1: 1, q2: 1 }, atividades: null }, new Date());
    montar({ variante: 'funil', abrirInicial: 'phq4' });
    expect(await screen.findByText('Pergunta 3 de 4')).toBeTruthy();
    expect(screen.getByText('Continuando de onde você parou.')).toBeTruthy();
  });
});

describe('PSFS: atividades escritas', () => {
  it('guarda o que foi escrito e restaura ao voltar', async () => {
    montar();
    fireEvent.click(await screen.findByRole('button', { name: /Escolha o que importa para você/ }));
    const campo = await screen.findByPlaceholderText(/Atividade 1/);
    fireEvent.change(campo, { target: { value: 'Subir escadas' } });
    expect(await screen.findByText('Guardado neste aparelho')).toBeTruthy();
    fechar();
    await waitFor(() => expect(screen.queryByPlaceholderText(/Atividade 1/)).toBeNull());
    expect(h.sucesso).toHaveBeenCalledWith('Respostas guardadas. Você continua de onde parou.');

    fireEvent.click(await screen.findByRole('button', { name: /Escolha o que importa para você/ }));
    const reaberto = await screen.findByPlaceholderText(/Atividade 1/);
    expect((reaberto as HTMLInputElement).value).toBe('Subir escadas');
    expect(screen.getByText('Continuando de onde você parou.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Começar de novo' }));
    await waitFor(() => expect((screen.getByPlaceholderText(/Atividade 1/) as HTMLInputElement).value).toBe(''));
  });

  it('abrir o PSFS e fechar sem escrever nada não guarda nem avisa', async () => {
    montar();
    fireEvent.click(await screen.findByRole('button', { name: /Escolha o que importa para você/ }));
    await screen.findByPlaceholderText(/Atividade 1/);
    fechar();
    await waitFor(() => expect(screen.queryByPlaceholderText(/Atividade 1/)).toBeNull());
    expect(h.sucesso).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
  });
});
