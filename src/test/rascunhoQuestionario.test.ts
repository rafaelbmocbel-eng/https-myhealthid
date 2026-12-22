import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DIAS_DE_VALIDADE_DO_RASCUNHO, apagarRascunho, apagarTodosOsRascunhos, atividadesVazias, capitalizar, fraseDoRascunho,
  guardarRascunho, lerRascunho, posicaoDasRespostas, temConteudo,
} from '@/lib/rascunhoQuestionario';
import { INSTRUMENTOS } from '@/lib/instrumentosClinicos';

const AGORA = new Date('2026-11-04T15:00:00Z');
const dias = (n: number) => new Date(AGORA.getTime() + n * 24 * 60 * 60 * 1000);

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('guardar e ler o rascunho', () => {
  it('guarda as respostas e devolve o mesmo conteúdo', () => {
    expect(guardarRascunho('p1', 'isi', { respostas: { q1: 2, q2: 1, q3: 1 }, atividades: null }, AGORA)).toBe(true);
    const r = lerRascunho('p1', 'isi', AGORA);
    expect(r?.respostas).toEqual({ q1: 2, q2: 1, q3: 1 });
    expect(r?.salvoEm).toBe(AGORA.toISOString());
  });

  it('cada pessoa e cada questionário têm o seu', () => {
    guardarRascunho('p1', 'isi', { respostas: { q1: 2 }, atividades: null }, AGORA);
    expect(lerRascunho('p2', 'isi', AGORA)).toBeNull();
    expect(lerRascunho('p1', 'pss10', AGORA)).toBeNull();
  });

  it('vale por 3 dias e depois some sozinho', () => {
    guardarRascunho('p1', 'isi', { respostas: { q1: 2 }, atividades: null }, AGORA);
    expect(DIAS_DE_VALIDADE_DO_RASCUNHO).toBe(3);
    expect(lerRascunho('p1', 'isi', dias(2.9))).not.toBeNull();
    expect(lerRascunho('p1', 'isi', dias(3))).toBeNull();
    expect(window.localStorage.length).toBe(0);
  });

  it('sem nenhuma resposta, não guarda nada e apaga o que havia', () => {
    guardarRascunho('p1', 'isi', { respostas: { q1: 2 }, atividades: null }, AGORA);
    guardarRascunho('p1', 'isi', { respostas: {}, atividades: null }, AGORA);
    expect(lerRascunho('p1', 'isi', AGORA)).toBeNull();
  });

  it('apagar remove só o rascunho pedido', () => {
    guardarRascunho('p1', 'isi', { respostas: { q1: 2 }, atividades: null }, AGORA);
    guardarRascunho('p1', 'pss10', { respostas: { q1: 1 }, atividades: null }, AGORA);
    apagarRascunho('p1', 'isi');
    expect(lerRascunho('p1', 'isi', AGORA)).toBeNull();
    expect(lerRascunho('p1', 'pss10', AGORA)).not.toBeNull();
  });

  it('sair da conta apaga todos os rascunhos, sem tocar no resto do aparelho', () => {
    window.localStorage.setItem('myid:proximo-passo-adiado:p1', '{}');
    guardarRascunho('p1', 'isi', { respostas: { q1: 2 }, atividades: null }, AGORA);
    guardarRascunho('p2', 'pss10', { respostas: { q1: 1 }, atividades: null }, AGORA);
    apagarTodosOsRascunhos();
    expect(lerRascunho('p1', 'isi', AGORA)).toBeNull();
    expect(lerRascunho('p2', 'pss10', AGORA)).toBeNull();
    expect(window.localStorage.getItem('myid:proximo-passo-adiado:p1')).toBe('{}');
  });
});

describe('rascunho que não serve', () => {
  it('valor ilegível ou de outra versão é descartado', () => {
    window.localStorage.setItem('myid:rascunho-questionario:p1:isi', '{nao é json');
    expect(lerRascunho('p1', 'isi', AGORA)).toBeNull();
    expect(window.localStorage.getItem('myid:rascunho-questionario:p1:isi')).toBeNull();

    window.localStorage.setItem('myid:rascunho-questionario:p1:isi', JSON.stringify({ v: 99, respostas: { q1: 1 }, salvoEm: AGORA.toISOString() }));
    expect(lerRascunho('p1', 'isi', AGORA)).toBeNull();
  });

  it('pergunta que não existe e opção fora da lista são ignoradas', () => {
    window.localStorage.setItem('myid:rascunho-questionario:p1:isi', JSON.stringify({
      v: 1, salvoEm: AGORA.toISOString(), respostas: { q1: 2, q2: 17, q3: -1, q4: 1.5, inventada: 1, q5: '1' },
    }));
    expect(lerRascunho('p1', 'isi', AGORA)?.respostas).toEqual({ q1: 2 });
  });

  it('só com lixo, não sobra rascunho', () => {
    window.localStorage.setItem('myid:rascunho-questionario:p1:isi', JSON.stringify({
      v: 1, salvoEm: AGORA.toISOString(), respostas: { q2: 17 },
    }));
    expect(lerRascunho('p1', 'isi', AGORA)).toBeNull();
  });

  it('sem armazenamento no aparelho, não quebra e avisa que não guardou', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqueado'); });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bloqueado'); });
    expect(guardarRascunho('p1', 'isi', { respostas: { q1: 2 }, atividades: null }, AGORA)).toBe(false);
    expect(lerRascunho('p1', 'isi', AGORA)).toBeNull();
    expect(() => apagarRascunho('p1', 'isi')).not.toThrow();
    expect(() => apagarTodosOsRascunhos()).not.toThrow();
  });
});

describe('PSFS: atividades escritas pela pessoa', () => {
  it('guarda os nomes e as notas', () => {
    const atividades = [{ nome: 'Subir escadas', nota: 3 }, { nome: '', nota: 5 }, { nome: '', nota: 5 }];
    expect(guardarRascunho('p1', 'psfs', { respostas: {}, atividades }, AGORA)).toBe(true);
    expect(lerRascunho('p1', 'psfs', AGORA)?.atividades).toEqual(atividades);
  });

  it('com as 3 atividades em branco, só mexer na nota não conta como rascunho', () => {
    const atividades = atividadesVazias().map((a) => ({ ...a, nota: 8 }));
    expect(temConteudo(INSTRUMENTOS.psfs, { respostas: {}, atividades })).toBe(false);
    guardarRascunho('p1', 'psfs', { respostas: {}, atividades }, AGORA);
    expect(lerRascunho('p1', 'psfs', AGORA)).toBeNull();
  });

  it('nota fora de 0 a 10 volta para dentro e texto enorme é cortado', () => {
    window.localStorage.setItem('myid:rascunho-questionario:p1:psfs', JSON.stringify({
      v: 1, salvoEm: AGORA.toISOString(), respostas: {},
      atividades: [{ nome: 'x'.repeat(500), nota: 40 }, { nome: 'Correr', nota: -3 }, 'lixo'],
    }));
    const r = lerRascunho('p1', 'psfs', AGORA);
    expect(r?.atividades?.[0].nome).toHaveLength(200);
    expect(r?.atividades?.[0].nota).toBe(10);
    expect(r?.atividades?.[1].nota).toBe(0);
    expect(r?.atividades?.[2]).toEqual({ nome: '', nota: 5 });
  });

  it('a frase do cartão não conta perguntas', () => {
    const r = { respostas: {}, atividades: [{ nome: 'Correr', nota: 4 }, { nome: '', nota: 5 }, { nome: '', nota: 5 }], salvoEm: AGORA.toISOString() };
    expect(fraseDoRascunho('psfs', r)).toBe('suas atividades estão guardadas');
  });
});

describe('onde a pessoa parou', () => {
  const rascunho = (respostas: Record<string, number>) => ({ respostas, atividades: null, salvoEm: AGORA.toISOString() });

  it('reabre na primeira pergunta sem resposta', () => {
    expect(posicaoDasRespostas(INSTRUMENTOS.isi, {})).toEqual({ passo: 0, conferindo: false });
    expect(posicaoDasRespostas(INSTRUMENTOS.isi, { q1: 2, q2: 1, q3: 1 })).toEqual({ passo: 3, conferindo: false });
    expect(posicaoDasRespostas(INSTRUMENTOS.isi, { q1: 2, q3: 1 })).toEqual({ passo: 1, conferindo: false });
  });

  it('com tudo respondido, reabre na conferência final', () => {
    const tudo = Object.fromEntries(INSTRUMENTOS.isi.perguntas.map((p) => [p.id, 0]));
    expect(posicaoDasRespostas(INSTRUMENTOS.isi, tudo)).toEqual({ passo: 6, conferindo: true });
  });

  it('a pergunta extra do PHQ-9 só entra quando algum item é maior que zero', () => {
    const nove = Object.fromEntries(['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9'].map((k) => [k, 0]));
    expect(posicaoDasRespostas(INSTRUMENTOS.phq9, nove)).toEqual({ passo: 8, conferindo: true });
    expect(posicaoDasRespostas(INSTRUMENTOS.phq9, { ...nove, q2: 1 })).toEqual({ passo: 9, conferindo: false });
  });

  it('frases dos cartões', () => {
    expect(fraseDoRascunho('isi', rascunho({ q1: 2, q2: 1, q3: 1 }))).toBe('você parou na pergunta 4 de 7');
    expect(fraseDoRascunho('isi', rascunho({ q1: 2 }))).toBe('você parou na pergunta 2 de 7');
    const tudo = Object.fromEntries(INSTRUMENTOS.isi.perguntas.map((p) => [p.id, 0]));
    expect(fraseDoRascunho('isi', rascunho(tudo))).toBe('falta só enviar');
    const nove = Object.fromEntries(['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9'].map((k) => [k, 0]));
    expect(fraseDoRascunho('phq9', rascunho({ ...nove, q2: 1 }))).toBe('falta uma pergunta');
    expect(capitalizar('você parou na pergunta 4 de 7')).toBe('Você parou na pergunta 4 de 7');
  });
});
