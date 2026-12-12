import { describe, expect, it } from 'vitest';
import { copiasDoPonto, devePassarAAtiva, medidaCompleta, primeiraCompleta } from '@/lib/angular/edicaoDePontos';
import { MEDIDAS, type Medida, type Ponto } from '@/lib/angular/medidas';
import { estadoInicial, itemVazio, reducerSessao, type FotoDaPosicao } from '@/hooks/useSessaoPostural';

const medida = (id: string): Medida => MEDIDAS.find((m) => m.id === id)!;
const P = (x: number, y: number): Ponto => ({ x, y });

describe('copiasDoPonto', () => {
  it('acha os pontos de OUTRAS medidas que estão exatamente no mesmo lugar', () => {
    const pontos = {
      cotovelos: [P(100, 200), P(300, 200)],
      'cotovelo-perfil': [P(10, 10), P(100, 200), P(5, 5)],
      pelve: [P(100.4, 200.4), P(400, 400)],
    };
    expect(copiasDoPonto(pontos, 'cotovelos', 0)).toEqual([{ medida: 'cotovelo-perfil', indice: 1 }, { medida: 'pelve', indice: 0 }]);
  });

  it('meio pixel de diferença ainda é o mesmo ponto; mais que isso não é', () => {
    const base = { a: [P(100, 100)] };
    expect(copiasDoPonto({ ...base, b: [P(100.5, 99.5)] }, 'a', 0)).toEqual([{ medida: 'b', indice: 0 }]);
    expect(copiasDoPonto({ ...base, b: [P(100.51, 100)] }, 'a', 0)).toEqual([]);
    expect(copiasDoPonto({ ...base, b: [P(100, 99.49)] }, 'a', 0)).toEqual([]);
  });

  it('dois pontos da MESMA medida no mesmo lugar não andam juntos', () => {
    expect(copiasDoPonto({ retropé: [P(50, 50), P(50, 50)] }, 'retropé', 0)).toEqual([]);
  });

  it('ponto que não existe não tem cópias', () => {
    expect(copiasDoPonto({ a: [P(1, 1)] }, 'a', 3)).toEqual([]);
    expect(copiasDoPonto({}, 'a', 0)).toEqual([]);
  });
});

describe('medidaCompleta e devePassarAAtiva', () => {
  const cva = medida('cva');
  const protracao = medida('protracao-ombro');
  const cotovelo = medida('cotovelo-perfil');
  const completas = { 'protracao-ombro': [P(1, 1), P(2, 2)], 'cotovelo-perfil': [P(1, 1), P(2, 2), P(3, 3)] };

  it('o ângulo craniovertebral só com a orelha (1 de 2) está incompleto', () => {
    expect(medidaCompleta(cva, { cva: [P(1, 1)] })).toBe(false);
    expect(medidaCompleta(cva, { cva: [P(1, 1), P(2, 2)] })).toBe(true);
    expect(medidaCompleta(cva, {})).toBe(false);
  });

  it('arrastar o ponto de uma medida incompleta que não é a ativa NÃO a torna ativa', () => {
    expect(devePassarAAtiva(cva, protracao, { ...completas, cva: [P(1, 1)] })).toBe(false);
  });

  it('medida completa passa a ser a ativa ao arrastar, quando a ativa também está completa', () => {
    expect(devePassarAAtiva(cotovelo, protracao, completas)).toBe(true);
  });

  it('no meio de uma marcação (ativa incompleta) arrastar outra medida, completa ou não, não troca a ativa', () => {
    const marcando = { ...completas, 'protracao-ombro': [P(1, 1)] };
    expect(devePassarAAtiva(cotovelo, protracao, marcando)).toBe(false);
    expect(devePassarAAtiva(cva, protracao, { ...marcando, cva: [P(1, 1), P(2, 2)] })).toBe(false);
  });

  it('a que já é a ativa continua ativa, mesmo incompleta', () => {
    expect(devePassarAAtiva(cva, cva, { cva: [P(1, 1)] })).toBe(true);
  });

  it('medida desconhecida nunca vira ativa', () => {
    expect(devePassarAAtiva(undefined, cva, {})).toBe(false);
  });
});

describe('primeiraCompleta', () => {
  it('pula a medida incompleta e fica com a primeira completa, na ordem em que vieram', () => {
    const sugeridos = { cva: [P(1, 1)], 'protracao-ombro': [P(1, 1), P(2, 2)], 'tronco-perfil': [P(3, 3), P(4, 4)] };
    expect(primeiraCompleta(sugeridos)).toBe('protracao-ombro');
  });

  it('sem nenhuma completa, devolve null', () => {
    expect(primeiraCompleta({ cva: [P(1, 1)] })).toBeNull();
    expect(primeiraCompleta({})).toBeNull();
  });

  it('ignora medida que não existe no catálogo', () => {
    expect(primeiraCompleta({ inexistente: [P(1, 1), P(2, 2)], cva: [P(1, 1), P(2, 2)] })).toBe('cva');
  });
});

describe('a sugestão automática não deixa uma medida incompleta ativa', () => {
  const foto = (): FotoDaPosicao => ({ url: 'blob:x', w: 1000, h: 1500, img: document.createElement('img') });
  const comFoto = () => {
    const f = foto();
    const base = estadoInicial('s1', '2026-12-07T00:00:00.000Z');
    return { f, e: reducerSessao(base, { tipo: 'foto', posicao: 'perfil_d', foto: f, inclinacao: null }) };
  };

  it('com ativar = null a medida ativa não muda', () => {
    const { f, e } = comFoto();
    const depois = reducerSessao(e, { tipo: 'sugestao', posicao: 'perfil_d', img: f.img, pontos: { cva: [P(1, 1)] }, modo: 'vazias', ativar: null });
    expect(depois.itens.perfil_d.ativa).toBe(itemVazio('perfil_d').ativa);
    expect(depois.itens.perfil_d.pontos.cva).toEqual([P(1, 1)]);
  });

  it('com a medida pedida entre as aplicadas, ela fica ativa', () => {
    const { f, e } = comFoto();
    const pontos = { cva: [P(1, 1)], 'protracao-ombro': [P(1, 1), P(2, 2)] };
    const depois = reducerSessao(e, { tipo: 'sugestao', posicao: 'perfil_d', img: f.img, pontos, modo: 'vazias', ativar: 'protracao-ombro' });
    expect(depois.itens.perfil_d.ativa).toBe('protracao-ombro');
  });

  it('sem o campo, continua a primeira aplicada (quem chama de outro jeito não muda)', () => {
    const { f, e } = comFoto();
    const pontos = { cva: [P(1, 1)], 'protracao-ombro': [P(1, 1), P(2, 2)] };
    const depois = reducerSessao(e, { tipo: 'sugestao', posicao: 'perfil_d', img: f.img, pontos, modo: 'vazias' });
    expect(depois.itens.perfil_d.ativa).toBe('cva');
  });

  it('sugestão sem nenhuma medida aplicada não mexe na ativa', () => {
    const { f, e } = comFoto();
    const antes = reducerSessao(e, { tipo: 'ativar', posicao: 'perfil_d', medida: 'tronco-perfil' });
    const depois = reducerSessao(antes, { tipo: 'sugestao', posicao: 'perfil_d', img: f.img, pontos: {}, modo: 'vazias', ativar: null });
    expect(depois.itens.perfil_d.ativa).toBe('tronco-perfil');
  });
});
