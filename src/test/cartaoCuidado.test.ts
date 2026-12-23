import { describe, it, expect } from 'vitest';
import {
  BENEFICIOS, dataCurta, etapasDoCaminho, larguraDaLinhaDoCaminho, lugaresDoCartao, nomeDoMes, porcentagemDoMes,
  resumoParaAtalho, situacaoDosBeneficios, soOMes, textoDaSequencia, textoDoCaminho, textoDoPrazoDoBeneficio,
  textoDoProgresso, textoDosDiasRestantes, ultimoDiaDoMes, type CartaoDeCuidado,
} from '@/lib/cartaoCuidado';

const NIVEIS = [
  { chave: 'bronze', meses: 1 }, { chave: 'prata', meses: 3 }, { chave: 'ouro', meses: 6 },
  { chave: 'platina', meses: 9 }, { chave: 'diamante', meses: 12 },
] as CartaoDeCuidado['niveis'];

function cartao(extra: Partial<CartaoDeCuidado> = {}): CartaoDeCuidado {
  return {
    mes: '2026-12-01', meta: 6, dias_de_pausa: 10, total: 4,
    carimbos: [
      { tipo: 'sessao', data: '2026-12-03' }, { tipo: 'checkin', data: '2026-12-07' },
      { tipo: 'treino', data: '2026-12-10' }, { tipo: 'sessao', data: '2026-12-17' },
    ],
    mes_completo: false, dias_restantes: 8, sequencia: 4, nivel: 'prata', proximo_nivel: 'ouro', meses_para_proximo: 2,
    pausado: false, niveis: NIVEIS, ...extra,
  };
}

describe('datas do cartão', () => {
  it('escreve o mês e as datas sem depender de fuso horário', () => {
    expect(nomeDoMes('2026-12-01')).toBe('Dezembro de 2026');
    expect(soOMes('2026-03-01')).toBe('Março');
    expect(dataCurta('2026-12-03')).toBe('03/12');
    expect(dataCurta('2026-01-31T23:30:00-03:00')).toBe('31/01');
  });
  it('acha o último dia do mês, inclusive fevereiro de ano bissexto', () => {
    expect(ultimoDiaDoMes('2026-12-01')).toBe('31/12');
    expect(ultimoDiaDoMes('2026-02-01')).toBe('28/02');
    expect(ultimoDiaDoMes('2028-02-01')).toBe('29/02');
    expect(ultimoDiaDoMes('2026-04-01')).toBe('30/04');
  });
  it('fala dos dias que faltam no singular e no plural', () => {
    expect(textoDosDiasRestantes(8)).toBe('Faltam 8 dias');
    expect(textoDosDiasRestantes(1)).toBe('Falta 1 dia');
    expect(textoDosDiasRestantes(0)).toBe('Último dia');
  });
});

describe('carimbos do mês', () => {
  it('sempre devolve 6 lugares: os ganhos primeiro e o resto vazio', () => {
    const lugares = lugaresDoCartao(cartao());
    expect(lugares).toHaveLength(6);
    expect(lugares.slice(0, 4).every(l => l !== null)).toBe(true);
    expect(lugares.slice(4)).toEqual([null, null]);
  });
  it('calcula a porcentagem da barra', () => {
    expect(porcentagemDoMes(cartao())).toBe(66.7);
    expect(porcentagemDoMes(cartao({ total: 6 }))).toBe(100);
    expect(porcentagemDoMes(cartao({ total: 9 }))).toBe(100);
    expect(porcentagemDoMes(cartao({ total: 0, carimbos: [] }))).toBe(0);
  });
  it('conta a sequência no singular e no plural', () => {
    expect(textoDaSequencia(4)).toBe('4 meses seguidos');
    expect(textoDaSequencia(1)).toBe('1 mês seguido');
    expect(textoDaSequencia(0)).toBe('Comece a sua sequência');
  });
});

describe('texto do progresso', () => {
  it('mês em andamento, com nível e próximo nível', () => {
    expect(textoDoProgresso(cartao())).toBe(
      'Complete os 6 carimbos até 31/12 para manter a sua sequência. Faltam 2 meses para chegar ao Ouro.',
    );
  });
  it('quem ainda não tem sequência "começa" em vez de "manter"', () => {
    expect(textoDoProgresso(cartao({ sequencia: 0, nivel: null, proximo_nivel: 'bronze', meses_para_proximo: 1 }))).toBe(
      'Complete os 6 carimbos até 31/12 para começar a sua sequência. Falta 1 mês para chegar ao Bronze.',
    );
  });
  it('mês completo e cartão pausado têm textos próprios', () => {
    expect(textoDoProgresso(cartao({ mes_completo: true, total: 6 }))).toContain('Cartão completo.');
    expect(textoDoProgresso(cartao({ pausado: true }))).toContain('O cartão está pausado.');
  });
  it('no último nível não promete próximo nível', () => {
    expect(textoDoProgresso(cartao({ nivel: 'diamante', proximo_nivel: null, meses_para_proximo: null, sequencia: 14 }))).toBe(
      'Complete os 6 carimbos até 31/12 para manter a sua sequência.',
    );
  });
});

describe('caminho dos níveis', () => {
  it('marca feito, atual e a conquistar', () => {
    expect(etapasDoCaminho(cartao()).map(e => e.estado)).toEqual(['feito', 'atual', 'a-conquistar', 'a-conquistar', 'a-conquistar']);
    expect(etapasDoCaminho(cartao({ nivel: null, sequencia: 0 })).map(e => e.estado)).toEqual(Array(5).fill('a-conquistar'));
    expect(etapasDoCaminho(cartao({ nivel: 'diamante', sequencia: 13 })).map(e => e.estado)).toEqual(['feito', 'feito', 'feito', 'feito', 'atual']);
  });
  it('a linha dourada anda conforme os meses seguidos, trecho a trecho', () => {
    const largura = (sequencia: number) => larguraDaLinhaDoCaminho(cartao({ sequencia }));
    expect([0, 1, 2, 3, 4, 6, 9, 10, 12, 20].map(largura)).toEqual([0, 0, 10, 20, 26.7, 40, 60, 66.7, 80, 80]);
  });
  it('explica onde o cliente está e o que vem depois', () => {
    expect(textoDoCaminho(cartao())).toBe('Você está no Prata, com 4 meses seguidos. O Ouro chega aos 6.');
    expect(textoDoCaminho(cartao({ nivel: 'bronze', sequencia: 1, proximo_nivel: 'prata', meses_para_proximo: 2 }))).toBe(
      'Você está no Bronze, com 1 mês seguido. O Prata chega aos 3.',
    );
    expect(textoDoCaminho(cartao({ nivel: null, sequencia: 0, proximo_nivel: 'bronze', meses_para_proximo: 1 }))).toBe(
      'Você ainda está começando. O Bronze chega com o seu primeiro mês completo.',
    );
    expect(textoDoCaminho(cartao({ nivel: 'diamante', sequencia: 14, proximo_nivel: null, meses_para_proximo: null }))).toBe(
      'Você chegou ao Diamante, o nível mais alto, com 14 meses seguidos.',
    );
  });
});

describe('benefícios', () => {
  it('libera o que o nível já alcançou e diz quantos meses faltam para o resto', () => {
    const b = situacaoDosBeneficios(cartao());
    expect(b.map(x => [x.chave, x.liberado, x.faltam])).toEqual([
      ['relatorio', true, 0], ['prioridade', false, 2], ['reavaliacao', false, 5],
    ]);
    expect(b[0].nomeDoNivel).toBe('Prata');
  });
  it('sem sequência nenhum benefício está liberado; no topo todos estão', () => {
    expect(situacaoDosBeneficios(cartao({ sequencia: 0, nivel: null })).every(x => !x.liberado)).toBe(true);
    expect(situacaoDosBeneficios(cartao({ sequencia: 12 })).every(x => x.liberado)).toBe(true);
  });
  it('há três benefícios e o prazo vai no singular quando falta 1 mês', () => {
    expect(BENEFICIOS).toHaveLength(3);
    expect(textoDoPrazoDoBeneficio(1)).toBe('Em 1 mês');
    expect(textoDoPrazoDoBeneficio(5)).toBe('Em 5 meses');
  });
});

describe('resumo do atalho', () => {
  it('mostra o andamento, o mês completo e a pausa', () => {
    expect(resumoParaAtalho(cartao())).toBe('4 de 6 carimbos em dezembro');
    expect(resumoParaAtalho(cartao({ mes_completo: true, total: 6 }))).toBe('Cartão de dezembro completo');
    expect(resumoParaAtalho(cartao({ pausado: true }))).toBe('Cartão pausado. A sua sequência está guardada.');
  });
});
