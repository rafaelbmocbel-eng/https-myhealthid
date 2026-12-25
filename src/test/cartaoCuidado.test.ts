import { describe, it, expect } from 'vitest';
import {
  BENEFICIOS, MESES_DO_NIVEL, NOME_DA_CLASSIFICACAO, comArtigo, dataCurta, etapasDoCaminho, larguraDaLinhaDoCaminho,
  lugaresDoCartao, nomeDoMes, porcentagemAteAProxima, porcentagemDoMes, resumoParaAtalho, situacaoDosBeneficios, soOMes,
  textoDaSequencia, textoDeQuantoFalta, textoDoCaminho, textoDoPrazoDoBeneficio, textoDoProgresso, textoDosDiasRestantes,
  textoDosMesesSeguidos, ultimoDiaDoMes, type CartaoDeCuidado, type ChaveDaClassificacao,
} from '@/lib/cartaoCuidado';

const NIVEIS = [
  { chave: 'bronze', meses: 1 }, { chave: 'prata', meses: 3 }, { chave: 'ouro', meses: 6 },
  { chave: 'platina', meses: 9 }, { chave: 'diamante', meses: 12 },
] as CartaoDeCuidado['niveis'];

const ESCADA: CartaoDeCuidado['classificacoes'] = [
  { chave: 'inicio', pontos: 0 }, { chave: 'bronze', pontos: 1 }, { chave: 'prata', pontos: 10 },
  { chave: 'ouro', pontos: 20 }, { chave: 'platina', pontos: 40 }, { chave: 'diamante', pontos: 60 },
];

/** O mesmo que o servidor devolve para um total de pontos: classificação, próxima e quanto falta. */
function comPontos(pontos: number): Pick<CartaoDeCuidado, 'pontos' | 'classificacao' | 'proxima_classificacao' | 'pontos_para_proxima' | 'classificacoes'> {
  const i = ESCADA.reduce((achado, d, n) => (d.pontos <= pontos ? n : achado), 0);
  const proxima = ESCADA[i + 1];
  return {
    pontos, classificacao: ESCADA[i].chave, proxima_classificacao: proxima?.chave ?? null,
    pontos_para_proxima: proxima ? proxima.pontos - pontos : null, classificacoes: ESCADA,
  };
}

function cartao(extra: Partial<CartaoDeCuidado> = {}): CartaoDeCuidado {
  return {
    mes: '2026-12-01', meta: 6, dias_de_pausa: 10, total: 4,
    carimbos: [
      { tipo: 'sessao', data: '2026-12-03' }, { tipo: 'checkin', data: '2026-12-07' },
      { tipo: 'treino', data: '2026-12-10' }, { tipo: 'sessao', data: '2026-12-17' },
    ],
    mes_completo: false, dias_restantes: 8, sequencia: 4, nivel: 'prata', proximo_nivel: 'ouro', meses_para_proximo: 2,
    pausado: false, niveis: NIVEIS, ...comPontos(17), ...extra,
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
  it('mês em andamento: diz quantos meses faltam para o próximo benefício', () => {
    expect(textoDoProgresso(cartao())).toBe(
      'Complete os 6 carimbos até 31/12 para manter a sua sequência. Faltam 2 meses seguidos para liberar: Prioridade para escolher horário.',
    );
  });
  it('quem ainda não tem sequência "começa" em vez de "manter"', () => {
    expect(textoDoProgresso(cartao({ sequencia: 0, nivel: null, proximo_nivel: 'bronze', meses_para_proximo: 1 }))).toBe(
      'Complete os 6 carimbos até 31/12 para começar a sua sequência. Faltam 3 meses seguidos para liberar: Relatório de evolução do mês.',
    );
  });
  it('fala de 1 mês no singular', () => {
    expect(textoDoProgresso(cartao({ sequencia: 5 }))).toContain('Falta 1 mês seguido para liberar: Prioridade');
  });
  it('mês completo e cartão pausado têm textos próprios', () => {
    expect(textoDoProgresso(cartao({ mes_completo: true, total: 6 }))).toContain('Cartão completo.');
    expect(textoDoProgresso(cartao({ pausado: true }))).toContain('O cartão está pausado.');
  });
  it('com todos os benefícios liberados não promete mais nada', () => {
    expect(textoDoProgresso(cartao({ nivel: 'diamante', proximo_nivel: null, meses_para_proximo: null, sequencia: 14 }))).toBe(
      'Complete os 6 carimbos até 31/12 para manter a sua sequência.',
    );
  });
});

describe('classificação pelos pontos', () => {
  it('o artigo certo: a Prata e a Platina são femininas', () => {
    expect(comArtigo('prata', 'para')).toBe('para a Prata');
    expect(comArtigo('platina', 'a')).toBe('à Platina');
    expect(comArtigo('ouro', 'para')).toBe('para o Ouro');
    expect(comArtigo('inicio', 'em')).toBe('no Início');
    expect(comArtigo('prata', 'em')).toBe('na Prata');
    expect(comArtigo('bronze', 'a')).toBe('ao Bronze');
  });
  it('os nomes são os seis degraus, do Início ao Diamante', () => {
    const chaves = Object.keys(NOME_DA_CLASSIFICACAO) as ChaveDaClassificacao[];
    expect(chaves.map(c => NOME_DA_CLASSIFICACAO[c])).toEqual(['Início', 'Bronze', 'Prata', 'Ouro', 'Platina', 'Diamante']);
  });
  it('diz quantos pontos faltam para a próxima, no singular e no plural, e no topo', () => {
    expect(textoDeQuantoFalta(cartao())).toBe('Faltam 3 pontos para o Ouro.');
    expect(textoDeQuantoFalta(cartao(comPontos(19)))).toBe('Falta 1 ponto para o Ouro.');
    expect(textoDeQuantoFalta(cartao(comPontos(0)))).toBe('Falta 1 ponto para o Bronze.');
    expect(textoDeQuantoFalta(cartao(comPontos(5)))).toBe('Faltam 5 pontos para a Prata.');
    expect(textoDeQuantoFalta(cartao(comPontos(75)))).toBe('Você chegou ao Diamante, a classificação mais alta.');
  });
  it('a barra mostra quanto do trecho atual já foi feito (no topo, cheia)', () => {
    expect([0, 1, 5, 10, 15, 19, 20, 59, 60, 90].map(p => porcentagemAteAProxima(cartao(comPontos(p))))).toEqual(
      [0, 0, 44.4, 0, 50, 90, 0, 95, 100, 100],
    );
  });
});

describe('caminho da classificação', () => {
  it('marca feito, atual e a conquistar nos seis degraus', () => {
    expect(etapasDoCaminho(cartao()).map(e => e.estado)).toEqual(['feito', 'feito', 'atual', 'a-conquistar', 'a-conquistar', 'a-conquistar']);
    expect(etapasDoCaminho(cartao(comPontos(0))).map(e => e.estado)).toEqual(['atual', ...Array(5).fill('a-conquistar')]);
    expect(etapasDoCaminho(cartao(comPontos(70))).map(e => e.estado)).toEqual(['feito', 'feito', 'feito', 'feito', 'feito', 'atual']);
  });
  it('cada degrau traz o nome e os pontos de corte', () => {
    expect(etapasDoCaminho(cartao()).map(e => [e.nome, e.pontos])).toEqual([
      ['Início', 0], ['Bronze', 1], ['Prata', 10], ['Ouro', 20], ['Platina', 40], ['Diamante', 60],
    ]);
  });
  it('a linha dourada anda conforme os pontos, trecho a trecho (6 degraus, 1/6 cada)', () => {
    const largura = (pontos: number) => larguraDaLinhaDoCaminho(cartao(comPontos(pontos)));
    expect([0, 1, 5, 10, 15, 20, 40, 60, 100].map(largura)).toEqual([0, 16.7, 24.1, 33.3, 41.7, 50, 66.7, 83.3, 83.3]);
  });
  it('explica onde o cliente está e o que vem depois', () => {
    expect(textoDoCaminho(cartao())).toBe('Você está na Prata, com 17 pontos. Faltam 3 pontos para o Ouro. Os pontos já ganhos ficam com você.');
    expect(textoDoCaminho(cartao(comPontos(1)))).toBe('Você está no Bronze, com 1 ponto. Faltam 9 pontos para a Prata. Os pontos já ganhos ficam com você.');
    expect(textoDoCaminho(cartao(comPontos(0)))).toBe('Você está no Início. Cada carimbo vale 1 ponto e o primeiro leva você ao Bronze.');
    expect(textoDoCaminho(cartao(comPontos(64)))).toBe(
      'Você chegou ao Diamante, a classificação mais alta, com 64 pontos. Os pontos já ganhos ficam com você.',
    );
  });
});

describe('benefícios', () => {
  it('libera o que a sequência já alcançou e diz quantos meses faltam para o resto', () => {
    const b = situacaoDosBeneficios(cartao());
    expect(b.map(x => [x.chave, x.liberado, x.faltam])).toEqual([
      ['relatorio', true, 0], ['prioridade', false, 2], ['reavaliacao', false, 5],
    ]);
    expect(b.map(x => x.meses)).toEqual([3, 6, 9]);
  });
  it('sem sequência nenhum benefício está liberado; no topo todos estão', () => {
    expect(situacaoDosBeneficios(cartao({ sequencia: 0, nivel: null })).every(x => !x.liberado)).toBe(true);
    expect(situacaoDosBeneficios(cartao({ sequencia: 12 })).every(x => x.liberado)).toBe(true);
  });
  it('a classificação alta não libera benefício: quem manda é a sequência', () => {
    const semSequencia = situacaoDosBeneficios(cartao({ sequencia: 0, nivel: null, ...comPontos(70) }));
    expect(semSequencia.every(x => !x.liberado)).toBe(true);
  });
  it('há três benefícios e o prazo vai no singular quando falta 1 mês', () => {
    expect(BENEFICIOS).toHaveLength(3);
    expect(textoDoPrazoDoBeneficio(1)).toBe('Em 1 mês');
    expect(textoDoPrazoDoBeneficio(5)).toBe('Em 5 meses');
  });
  it('os meses seguidos de cada marca da sequência e o texto no singular e no plural', () => {
    expect(MESES_DO_NIVEL).toEqual({ bronze: 1, prata: 3, ouro: 6, platina: 9, diamante: 12 });
    expect(textoDosMesesSeguidos(1)).toBe('1 mês seguido');
    expect(textoDosMesesSeguidos(3)).toBe('3 meses seguidos');
  });
});

describe('resumo do atalho', () => {
  it('mostra o andamento, o mês completo e a pausa', () => {
    expect(resumoParaAtalho(cartao())).toBe('4 de 6 carimbos em dezembro');
    expect(resumoParaAtalho(cartao({ mes_completo: true, total: 6 }))).toBe('Cartão de dezembro completo');
    expect(resumoParaAtalho(cartao({ pausado: true }))).toBe('Cartão pausado. A sua sequência está guardada.');
  });
});
