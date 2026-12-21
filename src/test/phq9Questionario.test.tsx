import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

type Registro = Record<string, unknown>;

const h = vi.hoisted(() => ({
  liberado: true,
  respondidos: [] as Registro[],
  inseridos: [] as Registro[],
  sucesso: vi.fn(),
  erro: vi.fn(),
  navigate: vi.fn(),
}));

vi.mock('sonner', () => ({ toast: { success: h.sucesso, error: h.erro } }));
vi.mock('@/hooks/useWellnessAccess', () => ({
  useWellnessAccess: () => ({ isFree: true, isInTrial: false, isLoading: false, isError: false }),
}));
vi.mock('@/components/paciente/AnamneseNutricionalCard', () => ({ default: () => <div /> }));
vi.mock('react-router-dom', async (importar) => ({
  ...(await importar<typeof import('react-router-dom')>()),
  useNavigate: () => h.navigate,
}));
vi.mock('@/lib/instrumentosClinicos', async (importar) => {
  const real = await importar<typeof import('@/lib/instrumentosClinicos')>();
  return {
    ...real,
    instrumentosRecomendados: (scores: Record<string, number> | null, contexto = {}) =>
      real.instrumentosRecomendados(scores, { ...contexto, incluirAguardandoLiberacao: h.liberado }),
  };
});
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

const PHQ4_COM_HUMOR = {
  instrumento: 'phq4', escore: 8, classificacao: 'moderado',
  respostas: { valores: { q1: 2, q2: 2, q3: 2, q4: 2 } }, created_at: '2026-12-01',
};

function montar() {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={cliente}>
      <MemoryRouter><QuestionariosClinicosSection pacienteId="pac-1" variante="plano" /></MemoryRouter>
    </QueryClientProvider>,
  );
}

const TEXTO_PERGUNTA = [
  'Pouco interesse', 'Se sentir “para baixo”', 'Dificuldade para pegar no sono', 'Se sentir cansado/a',
  'Falta de apetite', 'Se sentir mal consigo', 'Dificuldade para se concentrar', 'Lentidão para se movimentar',
  'Pensar em se ferir',
];

function responder(numero: number, rotulo: string) {
  const texto = screen.getByText((conteudo) => conteudo.startsWith(`${numero}. `));
  fireEvent.click(within(texto.parentElement as HTMLElement).getByRole('button', { name: rotulo }));
}

function responderTodas(rotulo: string, excecoes: Record<number, string> = {}) {
  for (let n = 1; n <= 9; n += 1) responder(n, excecoes[n] ?? rotulo);
}

async function abrirPhq9() {
  fireEvent.click(await screen.findByRole('button', { name: /Questionário sobre a Saúde do Paciente/ }));
  await screen.findByText(/Durante as últimas 2 semanas/);
}

beforeEach(() => {
  h.liberado = true;
  h.respondidos = [PHQ4_COM_HUMOR];
  h.inseridos = [];
  h.sucesso.mockReset();
  h.erro.mockReset();
  h.navigate.mockReset();
});
afterEach(cleanup);

describe('PHQ-9 na tela de questionários', () => {
  it('antes da liberação, nenhum cliente vê o PHQ-9', async () => {
    h.liberado = false;
    montar();
    await screen.findByText('Questionários do plano');
    expect(screen.queryByText(/PHQ-9/)).toBeNull();
  });

  it('depois do PHQ-4 com humor rebaixado, oferece o PHQ-9 com a instrução oficial', async () => {
    montar();
    await abrirPhq9();
    expect(screen.getByText(/Durante as últimas 2 semanas, com que frequência/)).toBeTruthy();
    expect(screen.getAllByText(/^\d+\. /)).toHaveLength(9);
  });

  it('sem PHQ-4 respondido, o PHQ-9 não é oferecido', async () => {
    h.respondidos = [];
    montar();
    await screen.findByText('Questionários do plano');
    expect(screen.queryByText(/PHQ-9/)).toBeNull();
  });

  it('a pergunta de dificuldade só aparece depois de marcar algum sintoma', async () => {
    montar();
    await abrirPhq9();
    expect(screen.queryByText(/grau de dificuldade/)).toBeNull();
    responder(1, 'Nenhuma vez');
    expect(screen.queryByText(/grau de dificuldade/)).toBeNull();
    responder(4, 'Vários dias');
    expect(screen.getByText(/grau de dificuldade/)).toBeTruthy();
    responder(4, 'Nenhuma vez');
    expect(screen.queryByText(/grau de dificuldade/)).toBeNull();
  });

  it('tudo zero: guarda só as nove perguntas, nota 0, sem acolhimento', async () => {
    montar();
    await abrirPhq9();
    responderTodas('Nenhuma vez');
    fireEvent.click(screen.getByRole('button', { name: /Enviar respostas/ }));
    await waitFor(() => expect(h.inseridos).toHaveLength(1));
    const linha = h.inseridos[0] as { instrumento: string; escore: number; classificacao: string; respostas: { valores: Record<string, number> } };
    expect(linha).toMatchObject({ instrumento: 'phq9', escore: 0, classificacao: 'humor_minimo' });
    expect(Object.keys(linha.respostas.valores)).toEqual(['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9']);
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Agradecemos por você ter contado isso')).toBeNull();
  });

  it('com sintomas, a pergunta de dificuldade é obrigatória e entra guardada, mas fora da nota', async () => {
    montar();
    await abrirPhq9();
    responderTodas('Nenhuma vez', { 2: 'Mais da metade dos dias' });
    fireEvent.click(screen.getByRole('button', { name: /Enviar respostas/ }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith('Responda todas as perguntas'));
    expect(h.inseridos).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Muita dificuldade' }));
    fireEvent.click(screen.getByRole('button', { name: /Enviar respostas/ }));
    await waitFor(() => expect(h.inseridos).toHaveLength(1));
    const linha = h.inseridos[0] as { escore: number; respostas: { valores: Record<string, number> } };
    expect(linha.escore).toBe(2);
    expect(linha.respostas.valores.q10).toBe(2);
  });

  it('faltando resposta, avisa e não grava', async () => {
    montar();
    await abrirPhq9();
    responder(1, 'Nenhuma vez');
    fireEvent.click(screen.getByRole('button', { name: /Enviar respostas/ }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith('Responda todas as perguntas'));
    expect(h.inseridos).toHaveLength(0);
  });

  it('resposta acima de zero na pergunta 9: grava e mostra o acolhimento antes do resultado', async () => {
    montar();
    await abrirPhq9();
    responderTodas('Nenhuma vez', { 9: 'Vários dias' });
    responder(1, 'Nenhuma vez');
    fireEvent.click(screen.getByRole('button', { name: 'Nenhuma dificuldade' }));
    fireEvent.click(screen.getByRole('button', { name: /Enviar respostas/ }));

    expect(await screen.findByText('Agradecemos por você ter contado isso')).toBeTruthy();
    expect(h.inseridos).toHaveLength(1);
    expect(h.sucesso).not.toHaveBeenCalled();
    const ligar = screen.getByRole('link', { name: /Ligar para o CVV \(188\)/ });
    expect(ligar.getAttribute('href')).toBe('tel:188');

    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText('Agradecemos por você ter contado isso')).toBeNull());
  });

  it('o acolhimento aparece para qualquer resposta acima de zero na pergunta 9', async () => {
    for (const rotulo of ['Mais da metade dos dias', 'Quase todos os dias']) {
      h.inseridos = [];
      montar();
      await abrirPhq9();
      responderTodas('Nenhuma vez', { 9: rotulo });
      fireEvent.click(screen.getByRole('button', { name: 'Nenhuma dificuldade' }));
      fireEvent.click(screen.getByRole('button', { name: /Enviar respostas/ }));
      expect(await screen.findByText('Agradecemos por você ter contado isso')).toBeTruthy();
      cleanup();
    }
  });

  it('a lista de perguntas da tela é a oficial, na ordem', async () => {
    montar();
    await abrirPhq9();
    const textos = screen.getAllByText(/^\d+\. /).map((e) => e.textContent ?? '');
    TEXTO_PERGUNTA.forEach((trecho, i) => expect(textos[i]).toContain(trecho));
  });
});
