import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

type Registro = Record<string, unknown>;

const h = vi.hoisted(() => ({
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

function tocar(rotulo: string) {
  fireEvent.click(screen.getByRole('button', { name: rotulo }));
}

/** Responde as nove perguntas, uma por tela; `excecoes` troca a resposta de perguntas específicas. */
async function responderNove(rotulo: string, excecoes: Record<number, string> = {}) {
  for (let n = 1; n <= 9; n += 1) {
    await screen.findByText(`Pergunta ${n} de 9`);
    tocar(excecoes[n] ?? rotulo);
  }
}

async function abrirPhq9() {
  fireEvent.click(await screen.findByRole('button', { name: /Um olhar mais atento ao seu bem-estar/ }));
  await screen.findByText('Pergunta 1 de 9');
}

async function enviar() {
  fireEvent.click(await screen.findByRole('button', { name: /Enviar respostas/ }));
}

beforeEach(() => {
  // Com "reduzir movimento" o avanço ao tocar não espera, e os testes não gastam 260 ms por pergunta.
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
  window.localStorage.clear();
  h.respondidos = [PHQ4_COM_HUMOR];
  h.inseridos = [];
  h.sucesso.mockReset();
  h.erro.mockReset();
  h.navigate.mockReset();
});
afterEach(cleanup);

describe('PHQ-9 por tela', () => {
  it('depois do PHQ-4 com humor rebaixado, abre na primeira pergunta com a instrução oficial', async () => {
    montar();
    await abrirPhq9();
    expect(screen.getByText(/Durante as últimas 2 semanas, com que frequência/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Pouco interesse/ })).toBeTruthy();
    expect(screen.queryByText(/Se sentir “para baixo”/)).toBeNull();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0');
  });

  it('sem PHQ-4 respondido, o PHQ-9 não é oferecido', async () => {
    h.respondidos = [];
    montar();
    await screen.findByText('Questionários do plano');
    expect(screen.queryByText(/PHQ-9/)).toBeNull();
  });

  it('tocar na resposta avança; "Pergunta anterior" volta e mantém a resposta marcada', async () => {
    montar();
    await abrirPhq9();
    tocar('Vários dias');
    await screen.findByText('Pergunta 2 de 9');
    expect(screen.getByRole('heading', { name: /Se sentir “para baixo”/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Pergunta anterior/ }));
    await screen.findByText('Pergunta 1 de 9');
    expect(screen.getByRole('button', { name: 'Vários dias' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Nenhuma vez' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('as nove perguntas vêm na ordem oficial', async () => {
    montar();
    await abrirPhq9();
    for (let n = 0; n < 9; n += 1) {
      await screen.findByText(`Pergunta ${n + 1} de 9`);
      expect(screen.getByRole('heading', { name: new RegExp(TEXTO_PERGUNTA[n].replace(/[“”/]/g, '.')) })).toBeTruthy();
      tocar('Nenhuma vez');
    }
  });

  it('tudo zero: vai direto à conferência, guarda só as nove perguntas e mostra o resultado', async () => {
    montar();
    await abrirPhq9();
    await responderNove('Nenhuma vez');
    await screen.findByText('Tudo pronto para enviar');
    expect(screen.queryByText(/grau de dificuldade/)).toBeNull();
    await enviar();

    await waitFor(() => expect(h.inseridos).toHaveLength(1));
    const linha = h.inseridos[0] as { instrumento: string; escore: number; classificacao: string; respostas: { valores: Record<string, number> } };
    expect(linha).toMatchObject({ instrumento: 'phq9', escore: 0, classificacao: 'humor_minimo' });
    expect(Object.keys(linha.respostas.valores)).toEqual(['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9']);

    expect(await screen.findByText('Respostas enviadas · PHQ-9')).toBeTruthy();
    expect(screen.getByText('Sintomas mínimos ou ausentes')).toBeTruthy();
    expect(screen.getByText('de 27')).toBeTruthy();
    expect(screen.queryByText('Agradecemos por você ter contado isso')).toBeNull();
    expect(screen.queryByText(/CVV/)).toBeNull();
    expect(h.sucesso).not.toHaveBeenCalled();
  });

  it('com sintoma, a pergunta de dificuldade vira uma pergunta extra obrigatória, guardada mas fora da nota', async () => {
    montar();
    await abrirPhq9();
    await responderNove('Nenhuma vez', { 2: 'Mais da metade dos dias' });
    await screen.findByText(/Pergunta extra/);
    expect(screen.queryByText('Tudo pronto para enviar')).toBeNull();
    expect(screen.getByText(/grau de dificuldade/)).toBeTruthy();

    tocar('Muita dificuldade');
    await screen.findByText('Tudo pronto para enviar');
    await enviar();
    await waitFor(() => expect(h.inseridos).toHaveLength(1));
    const linha = h.inseridos[0] as { escore: number; respostas: { valores: Record<string, number> } };
    expect(linha.escore).toBe(2);
    expect(linha.respostas.valores.q10).toBe(2);
  });

  it('voltar da conferência leva à última pergunta e dá para corrigir', async () => {
    montar();
    await abrirPhq9();
    await responderNove('Nenhuma vez');
    await screen.findByText('Tudo pronto para enviar');
    fireEvent.click(screen.getByRole('button', { name: 'Voltar e conferir' }));
    await screen.findByText('Pergunta 9 de 9');
    tocar('Vários dias');
    await screen.findByText(/Pergunta extra/);
  });

  it('resposta acima de zero na pergunta 9: o acolhimento aparece na hora, antes de enviar, e depois o questionário segue', async () => {
    montar();
    await abrirPhq9();
    await responderNove('Nenhuma vez', { 9: 'Vários dias' });

    expect(await screen.findByText('Agradecemos por você ter contado isso')).toBeTruthy();
    expect(h.inseridos).toHaveLength(0);
    const ligar = screen.getByRole('link', { name: /Ligar para o CVV \(188\)/ });
    expect(ligar.getAttribute('href')).toBe('tel:188');

    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await waitFor(() => expect(screen.queryByText('Agradecemos por você ter contado isso')).toBeNull());
    await screen.findByText(/Pergunta extra/);
    tocar('Nenhuma dificuldade');
    await enviar();

    expect(await screen.findByText('Respostas enviadas · PHQ-9')).toBeTruthy();
    expect(h.inseridos).toHaveLength(1);
    expect(screen.queryByText('Agradecemos por você ter contado isso')).toBeNull();
  });

  it('o acolhimento aparece para qualquer resposta acima de zero na pergunta 9', async () => {
    for (const rotulo of ['Mais da metade dos dias', 'Quase todos os dias']) {
      montar();
      await abrirPhq9();
      await responderNove('Nenhuma vez', { 9: rotulo });
      expect(await screen.findByText('Agradecemos por você ter contado isso')).toBeTruthy();
      cleanup();
      window.localStorage.clear();
    }
  });

  it('"Nenhuma vez" na pergunta 9 não mostra o acolhimento', async () => {
    montar();
    await abrirPhq9();
    await responderNove('Nenhuma vez');
    await screen.findByText('Tudo pronto para enviar');
    expect(screen.queryByText('Agradecemos por você ter contado isso')).toBeNull();
  });

  it('quem parar no meio depois da pergunta 9 já viu o apoio, e o rascunho não repete o acolhimento ao voltar', async () => {
    montar();
    await abrirPhq9();
    await responderNove('Nenhuma vez', { 9: 'Vários dias' });
    fireEvent.click(await screen.findByRole('button', { name: 'Continuar' }));
    await screen.findByText(/Pergunta extra/);
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(screen.queryByText(/Pergunta extra/)).toBeNull());

    fireEvent.click(await screen.findByRole('button', { name: /Continuar/ }));
    await screen.findByText(/Pergunta extra/);
    expect(screen.queryByText('Agradecemos por você ter contado isso')).toBeNull();
  });
});

describe('resultado depois de enviar o PHQ-9', () => {
  it('faixa moderada: mostra a nota, o significado e leva a um profissional de Psicologia', async () => {
    montar();
    await abrirPhq9();
    // 4 perguntas "mais da metade dos dias" (2) + 2 "vários dias" (1) + 3 zeros = 10
    await responderNove('Nenhuma vez', {
      1: 'Mais da metade dos dias', 2: 'Mais da metade dos dias', 3: 'Mais da metade dos dias',
      4: 'Mais da metade dos dias', 5: 'Mais da metade dos dias',
    });
    await screen.findByText(/Pergunta extra/);
    tocar('Alguma dificuldade');
    await enviar();

    expect(await screen.findByText('Sintomas moderados')).toBeTruthy();
    expect(screen.getByText('10')).toBeTruthy();
    expect(screen.getByText(/pode avaliar com você e indicar o melhor cuidado/)).toBeTruthy();
    expect(screen.getByText(/Não é um diagnóstico/)).toBeTruthy();
    expect(screen.queryByText(/ligue para o CVV/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Encontrar um profissional de Psicologia/ }));
    expect(h.navigate).toHaveBeenCalledWith('/paciente/profissionais?categoria=Psicologia&origem=mapa');
  });

  it('faixa grave: mostra o aviso com CVV 188 e SAMU 192', async () => {
    montar();
    await abrirPhq9();
    await responderNove('Quase todos os dias', { 9: 'Nenhuma vez' });
    await screen.findByText(/Pergunta extra/);
    tocar('Extrema dificuldade');
    await enviar();

    expect(await screen.findByText('Sintomas graves')).toBeTruthy();
    expect(screen.getByText('24')).toBeTruthy();
    expect(screen.getByText(/ligue para o CVV no/)).toBeTruthy();
    expect(screen.getByText('188')).toBeTruthy();
    expect(screen.getByText('192')).toBeTruthy();
  });

  it('com resposta anterior, mostra "Na última vez" com a data e a nota', async () => {
    h.respondidos = [
      PHQ4_COM_HUMOR,
      { instrumento: 'phq9', escore: 15, classificacao: 'humor_mod_grave', respostas: { valores: {} }, created_at: '2026-12-01T12:00:00' },
    ];
    montar();
    fireEvent.click(await screen.findByRole('button', { name: /Respondidos \(/ }));
    fireEvent.click(await screen.findByRole('button', { name: /PHQ-9.*Refazer/ }));
    await screen.findByText('Pergunta 1 de 9');
    await responderNove('Nenhuma vez');
    await enviar();

    expect(await screen.findByText(/Na última vez, em .*, você tinha 15 pontos\./)).toBeTruthy();
  });

  it('sem resposta anterior, não mostra "Na última vez"', async () => {
    montar();
    await abrirPhq9();
    await responderNove('Nenhuma vez');
    await enviar();
    await screen.findByText('Respostas enviadas · PHQ-9');
    expect(screen.queryByText(/Na última vez/)).toBeNull();
  });

  it('faixa mínima leva ao mapa e oferece fechar', async () => {
    montar();
    await abrirPhq9();
    await responderNove('Nenhuma vez');
    await enviar();
    await screen.findByText('Respostas enviadas · PHQ-9');
    expect(screen.queryByRole('button', { name: /Encontrar um profissional/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ver meu mapa' }));
    expect(h.navigate).toHaveBeenCalledWith('/paciente/mapa');
  });
});

describe('sair do questionário no meio', () => {
  it('sem nenhuma resposta, fecha direto', async () => {
    montar();
    await abrirPhq9();
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(screen.queryByText('Pergunta 1 de 9')).toBeNull());
    expect(screen.queryByText('Sair do questionário?')).toBeNull();
  });

  it('com respostas, fecha sem perguntar e guarda: o aviso "vão se perder" não aparece', async () => {
    montar();
    await abrirPhq9();
    tocar('Vários dias');
    await screen.findByText('Pergunta 2 de 9');

    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(screen.queryByText('Pergunta 2 de 9')).toBeNull());
    expect(screen.queryByText('Sair do questionário?')).toBeNull();
    expect(h.sucesso).toHaveBeenCalledWith('Respostas guardadas. Você continua de onde parou.');
    expect(h.inseridos).toHaveLength(0);
  });

  it('se o aparelho não deixar guardar, volta o aviso: continuar mantém tudo e sair descarta', async () => {
    montar();
    await abrirPhq9();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqueado'); });
    tocar('Vários dias');
    await screen.findByText('Pergunta 2 de 9');

    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(await screen.findByText('Sair do questionário?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar respondendo' }));
    await waitFor(() => expect(screen.queryByText('Sair do questionário?')).toBeNull());
    expect(screen.getByText('Pergunta 2 de 9')).toBeTruthy();
    expect(screen.queryByText('Guardado neste aparelho')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sair e perder as respostas' }));
    await waitFor(() => expect(screen.queryByText('Pergunta 2 de 9')).toBeNull());
    expect(h.inseridos).toHaveLength(0);
    vi.restoreAllMocks();
  });
});
