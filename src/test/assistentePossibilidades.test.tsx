import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const h = vi.hoisted(() => ({
  convites: [] as Array<{ mensagem: string; historico: Array<{ role: string; content: string }> }>,
  respostas: [] as Array<string>,
  opcoesDaVoz: [] as Array<{ perfil?: unknown } | undefined>,
}));

vi.mock('@/hooks/useSpeechToText', () => ({
  useSpeechToText: (opcoes?: { perfil?: unknown }) => {
    h.opcoesDaVoz.push(opcoes);
    return { isListening: false, isTranscribing: false, isSupported: true, liveText: '', liveIndisponivel: false, startListening: vi.fn(), stopListening: vi.fn() };
  },
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: () => Promise.resolve({ data: null, error: null }),
    functions: {
      invoke: async (_nome: string, opcoes: { body: { mensagem: string; historico: Array<{ role: string; content: string }> } }) => {
        h.convites.push(opcoes.body);
        const texto = h.respostas.shift() ?? `Entendi: ${opcoes.body.mensagem}`;
        return { data: { resposta: texto, acoes: [] }, error: null };
      },
    },
  },
}));

import ConversaDoAssistente from '@/components/assistente/ConversaDoAssistente';
import { opcoesDaResposta, pedidoDaOpcao } from '@/lib/clinica/assistente';
import { ESPERA_DA_FRASE_ESCRITA_MS } from '@/lib/clinica/fraseDeEnvio';
import { PERFIL_DITADO, PERFIL_PEDIDO } from '@/lib/transcricaoAoVivo';

const HORARIOS = [
  'Tenho estes horários livres na quinta, 17/12:',
  '1. Quinta, 17/12, às 09:00',
  '2. Quinta, 17/12, às 10:00',
  '3. Quinta, 17/12, às 14:30',
  'Qual você prefere?',
].join('\n');

function abrir() {
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={consultas}>
      <ConversaDoAssistente escopo="proprio" />
    </QueryClientProvider>,
  );
}
const caixa = () => screen.getByRole('textbox', { name: 'O que você precisa?' }) as HTMLTextAreaElement;
const escrever = (valor: string) => fireEvent.change(caixa(), { target: { value: valor } });
const enviarPeloBotao = () => fireEvent.click(screen.getByRole('button', { name: 'Enviar pedido' }));

beforeEach(() => {
  h.convites = [];
  h.respostas = [];
  h.opcoesDaVoz = [];
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('opcoesDaResposta: as possibilidades que o assistente listou', () => {
  it('pega as linhas numeradas, na ordem, ignorando o texto em volta', () => {
    expect(opcoesDaResposta(HORARIOS)).toEqual([
      { numero: 1, texto: 'Quinta, 17/12, às 09:00' },
      { numero: 2, texto: 'Quinta, 17/12, às 10:00' },
      { numero: 3, texto: 'Quinta, 17/12, às 14:30' },
    ]);
  });

  it('aceita ")" depois do número, marcador de lista e negrito da IA, e tira o negrito', () => {
    expect(opcoesDaResposta('1) **Maria Silva** (final 1234)\n- 2. Maria Souza (final 9876)')).toEqual([
      { numero: 1, texto: 'Maria Silva (final 1234)' },
      { numero: 2, texto: 'Maria Souza (final 9876)' },
    ]);
  });

  it('uma linha só, lista que não começa no 1 ou que pula número não vira botão', () => {
    expect(opcoesDaResposta('1. Só uma')).toEqual([]);
    expect(opcoesDaResposta('2. Segunda\n3. Terceira')).toEqual([]);
    expect(opcoesDaResposta('1. Primeira\n3. Terceira')).toEqual([]);
    expect(opcoesDaResposta('1. Primeira\n2. Segunda\n1. De novo')).toEqual([]);
  });

  it('texto comum, datas e horários no meio da frase não viram botão', () => {
    expect(opcoesDaResposta('Marcação preparada para 17.12 às 9h, falta confirmar.')).toEqual([]);
    expect(opcoesDaResposta('Tenho 2 horários: 09:00 e 10:00.')).toEqual([]);
    expect(opcoesDaResposta('')).toEqual([]);
  });

  it('guarda no máximo 8 possibilidades e corta textos enormes', () => {
    const muitas = Array.from({ length: 12 }, (_, i) => `${i + 1}. Horário ${i + 1}`).join('\n');
    expect(opcoesDaResposta(muitas)).toHaveLength(8);
    const longa = opcoesDaResposta(`1. ${'a'.repeat(500)}\n2. curta`);
    expect(longa[0].texto).toHaveLength(200);
  });

  it('o toque envia o número e o texto, para o pedido fazer sentido sozinho', () => {
    expect(pedidoDaOpcao({ numero: 2, texto: 'Quinta, 17/12, às 10:00' })).toBe('Opção 2: Quinta, 17/12, às 10:00');
  });
});

describe('possibilidades na conversa', () => {
  it('a resposta com lista numerada mostra um botão por possibilidade, e tocar envia a escolhida junto da conversa', async () => {
    h.respostas = [HORARIOS, 'Preparei a marcação das 10:00. Falta confirmar.'];
    abrir();
    escrever('Marcar a Maria na quinta');
    enviarPeloBotao();
    const grupo = await screen.findByRole('group', { name: 'Possibilidades' });
    const botoes = within(grupo).getAllByRole('button');
    expect(botoes.map((b) => b.textContent)).toEqual([
      '1. Quinta, 17/12, às 09:00',
      '2. Quinta, 17/12, às 10:00',
      '3. Quinta, 17/12, às 14:30',
    ]);
    expect(grupo).toHaveTextContent('Toque na que você quer, ou diga o número.');

    fireEvent.click(botoes[1]);
    await waitFor(() => expect(h.convites).toHaveLength(2));
    expect(h.convites[1].mensagem).toBe('Opção 2: Quinta, 17/12, às 10:00');
    expect(h.convites[1].historico).toEqual([
      { role: 'user', content: 'Marcar a Maria na quinta' },
      { role: 'assistant', content: HORARIOS },
    ]);
    await screen.findByText('Preparei a marcação das 10:00. Falta confirmar.');
  });

  it('só a última resposta oferece botões: depois que a conversa segue, os de antes somem', async () => {
    h.respostas = [HORARIOS, 'Preparei a marcação das 09:00. Falta confirmar.'];
    abrir();
    escrever('Marcar a Maria na quinta');
    enviarPeloBotao();
    const grupo = await screen.findByRole('group', { name: 'Possibilidades' });
    fireEvent.click(within(grupo).getAllByRole('button')[0]);
    await screen.findByText('Preparei a marcação das 09:00. Falta confirmar.');
    expect(screen.queryByRole('group', { name: 'Possibilidades' })).toBeNull();
  });

  it('resposta sem lista não tem botões', async () => {
    h.respostas = ['Qual dia você quer?'];
    abrir();
    escrever('Marcar a Maria');
    enviarPeloBotao();
    await screen.findByText('Qual dia você quer?');
    expect(screen.queryByRole('group', { name: 'Possibilidades' })).toBeNull();
  });

  it('falar o número também funciona: o pedido "a 2" vai com a lista na conversa, sem depender do botão', async () => {
    h.respostas = [HORARIOS, 'ok'];
    abrir();
    escrever('Marcar a Maria na quinta');
    enviarPeloBotao();
    await screen.findByRole('group', { name: 'Possibilidades' });
    escrever('a 2');
    enviarPeloBotao();
    await waitFor(() => expect(h.convites).toHaveLength(2));
    expect(h.convites[1].mensagem).toBe('a 2');
    expect(h.convites[1].historico[1]).toEqual({ role: 'assistant', content: HORARIOS });
  });
});

describe('pedido escrito ou ditado pelo teclado, terminado com "por favor, faça isso"', () => {
  beforeEach(() => vi.useFakeTimers());

  const passar = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

  it('o assistente começa sozinho, sem a frase no pedido, depois de uma pequena pausa', async () => {
    abrir();
    escrever('Marcar a Maria na quarta de manhã, por favor, faça isso');
    await passar(ESPERA_DA_FRASE_ESCRITA_MS - 100);
    expect(h.convites).toHaveLength(0);
    await passar(200);
    expect(h.convites).toHaveLength(1);
    expect(h.convites[0].mensagem).toBe('Marcar a Maria na quarta de manhã');
    expect(caixa().value).toBe('');
  });

  it('a frase dita por último ("faça isso por favor") também vale', async () => {
    abrir();
    escrever('Cancelar a consulta do João amanhã faça isso por favor');
    await passar(ESPERA_DA_FRASE_ESCRITA_MS + 50);
    expect(h.convites.map((c) => c.mensagem)).toEqual(['Cancelar a consulta do João amanhã']);
  });

  it('quem continua escrevendo depois da frase não é cortado', async () => {
    abrir();
    escrever('Marcar a Maria, por favor, faça isso');
    await passar(800);
    escrever('Marcar a Maria, por favor, faça isso amanhã às 9h');
    await passar(ESPERA_DA_FRASE_ESCRITA_MS * 2);
    expect(h.convites).toHaveLength(0);
    expect(caixa().value).toBe('Marcar a Maria, por favor, faça isso amanhã às 9h');
  });

  it('só a frase, sem pedido, não envia nada', async () => {
    abrir();
    escrever('por favor, faça isso');
    await passar(ESPERA_DA_FRASE_ESCRITA_MS * 2);
    expect(h.convites).toHaveLength(0);
  });

  it('texto comum, sem a frase, só sai pelo botão ou pelo Enter', async () => {
    abrir();
    escrever('Quem eu atendo amanhã?');
    await passar(ESPERA_DA_FRASE_ESCRITA_MS * 3);
    expect(h.convites).toHaveLength(0);
    fireEvent.keyDown(caixa(), { key: 'Enter' });
    await passar(0);
    expect(h.convites.map((c) => c.mensagem)).toEqual(['Quem eu atendo amanhã?']);
  });

  it('enviar pelo botão antes da pausa não envia duas vezes', async () => {
    abrir();
    escrever('Marcar a Maria na quarta, por favor, faça isso');
    enviarPeloBotao();
    await passar(ESPERA_DA_FRASE_ESCRITA_MS * 2);
    expect(h.convites).toHaveLength(1);
  });
});

describe('voz do assistente', () => {
  it('grava com o corte curto de pedido, para a frase final ser ouvida logo (e não só depois de vários segundos)', () => {
    abrir();
    expect(h.opcoesDaVoz.length).toBeGreaterThan(0);
    expect(h.opcoesDaVoz[0]?.perfil).toBe(PERFIL_PEDIDO);
    expect(PERFIL_PEDIDO.minSeg).toBeLessThan(PERFIL_DITADO.minSeg);
    expect(PERFIL_PEDIDO.primeiroMinSeg ?? PERFIL_PEDIDO.minSeg).toBeLessThanOrEqual(2);
  });
});
