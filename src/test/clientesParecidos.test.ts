import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: h.rpc } }));

import {
  buscarClientesParecidos, dataDoCliente, ESPERA_MAXIMA_MS, esquecerQuemAtendeSozinho, nomeCompletoDoCliente, textoDoMotivo,
} from '@/lib/clinica/clientesParecidos';

const linha = (id: string, extra: Record<string, unknown> = {}) => ({
  id, nome: 'MARIA', sobrenome: 'SILVA', telefone: null, data_nascimento: null, ativo: true,
  profissional_nome: null, cadastro_status: 'completo', nivel: 'igual', motivo: 'igual', ...extra,
});

beforeEach(() => {
  h.rpc.mockReset();
  esquecerQuemAtendeSozinho();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('buscarClientesParecidos', () => {
  it('pergunta ao servidor com o nome, o sobrenome e o limite, sem ignorar ninguém', async () => {
    h.rpc.mockResolvedValue({ data: [], error: null });
    await buscarClientesParecidos('u1', 'Maria', 'Silva');
    expect(h.rpc).toHaveBeenCalledTimes(1);
    expect(h.rpc).toHaveBeenCalledWith('clinica_clientes_parecidos', { p_nome: 'Maria', p_sobrenome: 'Silva', p_ignorar: null, p_limite: 10 });
  });

  it('manda o cliente a ignorar quando for pedido', async () => {
    h.rpc.mockResolvedValue({ data: [], error: null });
    await buscarClientesParecidos('u1', 'Maria', 'Silva', 'c-9');
    expect(h.rpc.mock.calls[0][1]).toMatchObject({ p_ignorar: 'c-9' });
  });

  it('devolve o que o servidor achou, na ordem em que veio', async () => {
    h.rpc.mockResolvedValue({ data: [linha('a'), linha('b', { nivel: 'parecido', motivo: 'iniciais' })], error: null });
    const r = await buscarClientesParecidos('u1', 'Maria', 'Silva');
    expect(r.map((c) => c.id)).toEqual(['a', 'b']);
  });

  it('nome em branco não chama o servidor', async () => {
    expect(await buscarClientesParecidos('u1', '  ', '')).toEqual([]);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it('quem atende sozinho: o servidor recusa uma vez e a tela não pergunta mais para esse usuário', async () => {
    h.rpc.mockResolvedValue({ data: null, error: { message: 'so_equipe_da_clinica', code: '42501' } });
    expect(await buscarClientesParecidos('solo', 'Maria', 'Silva')).toEqual([]);
    expect(await buscarClientesParecidos('solo', 'Ana', 'Lima')).toEqual([]);
    expect(h.rpc).toHaveBeenCalledTimes(1);
    await buscarClientesParecidos('outro', 'Maria', 'Silva');
    expect(h.rpc).toHaveBeenCalledTimes(2);
  });

  it('reconhece a recusa pelo código, mesmo com outra mensagem', async () => {
    h.rpc.mockResolvedValue({ data: null, error: { message: 'permission denied for function', code: '42501' } });
    await buscarClientesParecidos('solo', 'Maria', 'Silva');
    await buscarClientesParecidos('solo', 'Maria', 'Silva');
    expect(h.rpc).toHaveBeenCalledTimes(1);
  });

  it('reconhece a recusa pela mensagem, mesmo sem código', async () => {
    h.rpc.mockResolvedValue({ data: null, error: { message: 'so_equipe_da_clinica' } });
    await buscarClientesParecidos('solo', 'Maria', 'Silva');
    await buscarClientesParecidos('solo', 'Maria', 'Silva');
    expect(h.rpc).toHaveBeenCalledTimes(1);
  });

  it('outro erro do servidor: segue sem aviso, deixa um registro e tenta de novo na próxima vez', async () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    h.rpc.mockResolvedValue({ data: null, error: { message: 'falha qualquer', code: 'XX000' } });
    expect(await buscarClientesParecidos('u1', 'Maria', 'Silva')).toEqual([]);
    expect(aviso).toHaveBeenCalledTimes(1);
    await buscarClientesParecidos('u1', 'Maria', 'Silva');
    expect(h.rpc).toHaveBeenCalledTimes(2);
  });

  it('falha de rede (a chamada estoura): segue sem aviso', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    h.rpc.mockRejectedValue(new Error('Failed to fetch'));
    expect(await buscarClientesParecidos('u1', 'Maria', 'Silva')).toEqual([]);
  });

  it('resposta que não é lista: segue sem aviso', async () => {
    h.rpc.mockResolvedValue({ data: { id: 'x' }, error: null });
    expect(await buscarClientesParecidos('u1', 'Maria', 'Silva')).toEqual([]);
    h.rpc.mockResolvedValue({ data: null, error: null });
    expect(await buscarClientesParecidos('u1', 'Maria', 'Silva')).toEqual([]);
  });

  it('descarta linhas sem identificador', async () => {
    h.rpc.mockResolvedValue({ data: [linha('a'), { nome: 'SEM ID' }, null], error: null });
    const r = await buscarClientesParecidos('u1', 'Maria', 'Silva');
    expect(r.map((c) => c.id)).toEqual(['a']);
  });

  it('servidor lento: depois de 4 segundos o cadastro segue sem aviso', async () => {
    vi.useFakeTimers();
    h.rpc.mockReturnValue(new Promise(() => undefined));
    const resposta = buscarClientesParecidos('u1', 'Maria', 'Silva');
    await vi.advanceTimersByTimeAsync(ESPERA_MAXIMA_MS - 1);
    let terminou = false;
    void resposta.then(() => { terminou = true; });
    await vi.advanceTimersByTimeAsync(0);
    expect(terminou).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await resposta).toEqual([]);
    expect(ESPERA_MAXIMA_MS).toBe(4000);
  });

  it('resposta a tempo não deixa relógio pendurado', async () => {
    vi.useFakeTimers();
    h.rpc.mockResolvedValue({ data: [linha('a')], error: null });
    const r = await buscarClientesParecidos('u1', 'Maria', 'Silva');
    expect(r).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('textos', () => {
  it('cada motivo tem uma frase simples; motivo novo cai numa frase geral', () => {
    expect(textoDoMotivo('igual')).toBe('Mesmo nome');
    expect(textoDoMotivo('outra_ordem')).toBe('Mesmos nomes em outra ordem');
    expect(textoDoMotivo('grafia_parecida')).toBe('Escrita parecida');
    expect(textoDoMotivo('nome_a_mais_ou_a_menos')).toBe('Falta ou sobra um nome');
    expect(textoDoMotivo('iniciais')).toBe('Inicial no lugar do nome');
    expect(textoDoMotivo('qualquer_outro')).toBe('Nome parecido');
  });

  it('a data de nascimento sai em dia/mês/ano sem mudar de dia', () => {
    expect(dataDoCliente('1980-05-10')).toBe('10/05/1980');
    expect(dataDoCliente('1980-05-10T00:00:00+00:00')).toBe('10/05/1980');
    expect(dataDoCliente('2001-01-01')).toBe('01/01/2001');
    expect(dataDoCliente(null)).toBeNull();
    expect(dataDoCliente('')).toBeNull();
    expect(dataDoCliente('10/05/1980')).toBeNull();
  });

  it('o nome completo não deixa espaço sobrando', () => {
    expect(nomeCompletoDoCliente({ nome: 'MARIA', sobrenome: 'SILVA' })).toBe('MARIA SILVA');
    expect(nomeCompletoDoCliente({ nome: 'ANA', sobrenome: '' })).toBe('ANA');
  });
});
