import { describe, it, expect } from 'vitest';
import {
  avisoDeVencimento, dataComAno, dataSemAno, estadoDoItem, filtrarExtrato, formasDeGanharBonus, linhaDoExtrato,
  porcentagemDoItem, proximaMeta, sinalDoValor, textoDaProximaMeta, textoDaReserva, textoDeBonus, textoDoAtalhoDeBonus,
  textoDoErroDaTroca, textoDoLimite, textoDoPedido, textoDoQueFalta, textoDoRodapeDosBonus, textoDoVencimento,
  type BonusDoCliente, type ItemDeTroca, type LancamentoDoExtrato, type PedidoDeTroca,
} from '@/lib/bonusDoCliente';

function item(extra: Partial<ItemDeTroca> = {}): ItemDeTroca {
  return {
    id: 'i1', nome: 'Café', descricao: null, tipo: 'brinde', custo: 30, desconto_pct: null, quem_entrega: 'recepcao',
    limite_qtd: null, limite_periodo: null, faltam: 0, no_limite: false, ...extra,
  };
}

function bonus(extra: Partial<BonusDoCliente> = {}): BonusDoCliente {
  return {
    ativo: true, saldo: 185, reservado: 0, vencem: { quando: '2027-02-15', quantidade: 30 }, validade_meses: 12, pedido_validade_dias: 7, meta: 6,
    regras: { carimbo: 5, mes_completo: 20, mes_sem_faltar: 15, pagamento: 5, max_pagamentos_mes: 8, niveis: { bronze: 50, prata: 100, ouro: 200, platina: 300, diamante: 500 } },
    itens: [item(), item({ id: 'i2', nome: 'Sessão de fidelidade', custo: 300 }), item({ id: 'i3', nome: 'Aula de pilates', custo: 400 })],
    pedidos: [],
    ...extra,
  };
}

describe('datas e números do bônus', () => {
  it('escreve a data sem passar pelo fuso horário', () => {
    expect(dataComAno('2027-02-15')).toBe('15/02/2027');
    expect(dataSemAno('2027-02-15')).toBe('15/02');
    expect(dataSemAno('2027-01-01T00:00:00Z')).toBe('01/01');
  });

  it('a palavra bônus não muda no plural e o milhar usa ponto', () => {
    expect(textoDeBonus(1)).toBe('1 bônus');
    expect(textoDeBonus(1200)).toBe('1.200 bônus');
  });

  it('usa o sinal de menos de verdade nas saídas', () => {
    expect(sinalDoValor(5)).toBe('+5');
    expect(sinalDoValor(-30)).toBe('−30');
    expect(sinalDoValor(0)).toBe('0');
  });
});

describe('vencimento', () => {
  it('diz quantos vencem e quando', () => {
    expect(textoDoVencimento({ quando: '2027-02-15', quantidade: 30 })).toBe('30 vencem em 15/02/2027');
    expect(textoDoVencimento({ quando: '2027-02-15', quantidade: 1 })).toBe('1 vence em 15/02/2027');
    expect(textoDoVencimento(null)).toBeNull();
    expect(textoDoVencimento({ quando: '2027-02-15', quantidade: 0 })).toBeNull();
  });

  it('o aviso convida a trocar antes', () => {
    expect(avisoDeVencimento({ quando: '2027-02-15', quantidade: 30 })).toBe('30 bônus vencem em 15/02/2027. Troque antes por um item do catálogo.');
    expect(avisoDeVencimento({ quando: '2027-02-15', quantidade: 1 })).toContain('1 bônus vence em 15/02/2027');
    expect(avisoDeVencimento(undefined)).toBeNull();
  });
});

describe('catálogo de trocas', () => {
  it('o item cabe no saldo, falta ou já está no limite do período', () => {
    expect(estadoDoItem(item({ custo: 30 }), 30)).toBe('pode');
    expect(estadoDoItem(item({ custo: 31 }), 30)).toBe('faltam');
    expect(estadoDoItem(item({ custo: 10, no_limite: true }), 500)).toBe('limite');
  });

  it('a barra de progresso fica entre 0 e 100', () => {
    expect(porcentagemDoItem(item({ custo: 300 }), 185)).toBe(62);
    expect(porcentagemDoItem(item({ custo: 300 }), 900)).toBe(100);
    expect(porcentagemDoItem(item({ custo: 300 }), -5)).toBe(0);
    expect(porcentagemDoItem(item({ custo: 0 }), 0)).toBe(100);
  });

  it('diz quanto falta e o limite do período', () => {
    expect(textoDoQueFalta(item({ custo: 300 }), 185)).toBe('faltam 115 bônus');
    expect(textoDoLimite({ limite_qtd: 1, limite_periodo: 'mes' })).toBe('1 por mês');
    expect(textoDoLimite({ limite_qtd: 2, limite_periodo: 'trimestre' })).toBe('2 por trimestre');
    expect(textoDoLimite({ limite_qtd: 1, limite_periodo: 'semestre' })).toBe('1 por semestre');
    expect(textoDoLimite({ limite_qtd: null, limite_periodo: null })).toBeNull();
  });

  it('a próxima meta é o item mais barato que ainda não cabe no saldo', () => {
    const meta = proximaMeta(bonus());
    expect(meta?.item.nome).toBe('Sessão de fidelidade');
    expect(meta?.faltam).toBe(115);
    expect(textoDaProximaMeta(meta)).toBe('Próxima meta: Sessão de fidelidade (300 bônus). Faltam 115.');
  });

  it('ignora o item parado no limite e some quando tudo cabe', () => {
    const preso = bonus({ itens: [item({ custo: 300, no_limite: true }), item({ id: 'i9', nome: 'Pilates', custo: 400 })] });
    expect(proximaMeta(preso)?.item.nome).toBe('Pilates');
    const rico = bonus({ saldo: 900 });
    expect(proximaMeta(rico)).toBeNull();
    expect(textoDaProximaMeta(null)).toBe('Você já pode trocar por qualquer item do catálogo.');
  });
});

describe('como ganhar', () => {
  it('lista só o que a clínica deixou ligado, na ordem do cliente', () => {
    const formas = formasDeGanharBonus(bonus());
    expect(formas.map(f => f.chave)).toEqual(['carimbo', 'mes_completo', 'pagamento', 'mes_sem_faltar', 'nivel']);
    expect(formas[0]).toMatchObject({ titulo: 'Cada carimbo do cartão', detalhe: 'até 6 por mês', valor: '+5' });
    expect(formas[1]).toMatchObject({ titulo: 'Fechar o mês (6 carimbos)', valor: '+20' });
    expect(formas[2]).toMatchObject({ titulo: 'Pagar em dia', detalhe: 'até 8 por mês', valor: '+5' });
    expect(formas[4].valor).toBe('+50 a +500');
    expect(formas[4].titulo).toBe('Meses seguidos com o cartão completo');
    expect(formas[4].detalhe).toBe('1 mês 50 · 3 meses 100 · 6 meses 200 · 9 meses 300 · 12 meses 500');
  });

  it('valor zero esconde a forma de ganhar', () => {
    const base = bonus();
    const regras = { ...base.regras!, pagamento: 0, mes_sem_faltar: 0, niveis: { bronze: 0, prata: 0, ouro: 0, platina: 0, diamante: 0 } };
    expect(formasDeGanharBonus({ ...base, regras }).map(f => f.chave)).toEqual(['carimbo', 'mes_completo']);
  });

  it('sem regras devolvidas pelo servidor não inventa nada', () => {
    expect(formasDeGanharBonus({ ativo: true })).toEqual([]);
  });

  it('um único valor de nível aparece sem faixa', () => {
    const base = bonus();
    const regras = { ...base.regras!, niveis: { bronze: 50, prata: 0, ouro: 0, platina: 0, diamante: 0 } };
    expect(formasDeGanharBonus({ ...base, regras }).at(-1)?.valor).toBe('+50');
  });

  it('o rodapé lembra que bônus não é dinheiro e quanto tempo valem', () => {
    expect(textoDoRodapeDosBonus({ validade_meses: 12 })).toBe('Bônus não são dinheiro e não passam para outra pessoa. Valem 12 meses.');
    expect(textoDoRodapeDosBonus({ validade_meses: 1 })).toContain('Valem 1 mês.');
  });
});

describe('pedido de troca', () => {
  const pedido: PedidoDeTroca = {
    id: 't1', item_nome: 'Sessão de fidelidade', item_tipo: 'sessao', desconto_pct: null, custo: 300, codigo: 'K7P2',
    valido_ate: '2027-01-27', pedido_dia: '2027-01-20',
  };

  it('mostra o item, o custo e até quando o código vale', () => {
    expect(textoDoPedido(pedido)).toEqual({ titulo: 'Sessão de fidelidade · 300 bônus', validade: 'vale até 27/01 (7 dias)' });
    expect(textoDoPedido({ ...pedido, valido_ate: '2027-01-21' }).validade).toBe('vale até 21/01 (1 dia)');
  });

  it('explica a reserva e como os bônus voltam', () => {
    expect(textoDaReserva(pedido, 155)).toBe('Os 300 bônus ficam reservados até a equipe entregar. Seu saldo agora: 155. Se o pedido vencer ou você cancelar, eles voltam.');
  });
});

describe('mensagens de erro da troca', () => {
  it('traduz o código que o servidor escreve', () => {
    expect(textoDoErroDaTroca('saldo_insuficiente')).toContain('ainda não tem bônus suficientes');
    expect(textoDoErroDaTroca('limite_do_periodo')).toContain('neste período');
    expect(textoDoErroDaTroca('item_indisponivel')).toContain('não está mais disponível');
    expect(textoDoErroDaTroca('muitos_pedidos')).toContain('5 pedidos abertos');
    expect(textoDoErroDaTroca('programa_desligado')).toContain('desligados');
    expect(textoDoErroDaTroca('troca_ja_resolvida')).toContain('já foi resolvido');
  });

  it('erro desconhecido diz que nada foi gasto', () => {
    expect(textoDoErroDaTroca('algo estranho')).toContain('Nada foi gasto');
    expect(textoDoErroDaTroca(undefined)).toContain('Nada foi gasto');
  });
});

describe('extrato', () => {
  const lancamentos: LancamentoDoExtrato[] = [
    { tipo: 'troca', regra: null, valor: -30, descricao: 'Troca: Café', data: '2027-01-20', anulado: false, situacao: 'pedido', motivo: null, feito_por: null },
    { tipo: 'ganho', regra: 'carimbo', valor: 5, descricao: 'Carimbo de janeiro', data: '2027-01-18', anulado: false, situacao: null, motivo: null, feito_por: null },
    { tipo: 'troca', regra: null, valor: -30, descricao: 'Troca: Café', data: '2027-01-10', anulado: true, situacao: 'cancelado', motivo: null, feito_por: null },
    { tipo: 'vencimento', regra: null, valor: -10, descricao: 'Bônus vencidos', data: '2027-01-05', anulado: false, situacao: null, motivo: null, feito_por: null },
    { tipo: 'ajuste', regra: null, valor: 20, descricao: 'Ajuste da equipe', data: '2027-01-04', anulado: false, situacao: null, motivo: null, feito_por: null },
  ];

  it('o texto antigo "Nível Prata alcançado" vira a marca de meses seguidos; os outros textos ficam como estão', () => {
    const nivel = (descricao: string): LancamentoDoExtrato => ({
      tipo: 'ganho', regra: 'nivel', valor: 100, descricao, data: '2027-01-18', anulado: false, situacao: null, motivo: null, feito_por: null,
    });
    expect(linhaDoExtrato(nivel('Nível Bronze alcançado')).titulo).toBe('1 mês seguido com o cartão completo');
    expect(linhaDoExtrato(nivel('Nível Prata alcançado')).titulo).toBe('3 meses seguidos com o cartão completo');
    expect(linhaDoExtrato(nivel('Nível Diamante alcançado')).titulo).toBe('12 meses seguidos com o cartão completo');
    expect(linhaDoExtrato(nivel('Bônus de boas-vindas')).titulo).toBe('Bônus de boas-vindas');
    expect(linhaDoExtrato({ ...lancamentos[1], descricao: 'Nível Prata alcançado' }).titulo).toBe('Nível Prata alcançado');
  });

  it('filtra ganhos (só o que entrou e valeu) e trocas', () => {
    expect(filtrarExtrato(lancamentos, 'tudo')).toHaveLength(5);
    expect(filtrarExtrato(lancamentos, 'ganhos').map(l => l.tipo)).toEqual(['ganho', 'ajuste']);
    expect(filtrarExtrato(lancamentos, 'trocas')).toHaveLength(2);
  });

  it('a linha mostra sinal, data e situação da troca', () => {
    expect(linhaDoExtrato(lancamentos[0])).toMatchObject({ valor: '−30', tom: 'gasto', detalhe: '20/01 · aguardando a equipe' });
    expect(linhaDoExtrato(lancamentos[1])).toMatchObject({ valor: '+5', tom: 'ganho', detalhe: '18/01' });
  });

  it('o pedido cancelado fica apagado e diz que devolveu os bônus', () => {
    const linha = linhaDoExtrato(lancamentos[2]);
    expect(linha.tom).toBe('apagado');
    expect(linha.detalhe).toBe('10/01 · cancelada, bônus devolvidos');
  });

  it('bônus vencidos aparecem como saída com a explicação', () => {
    expect(linhaDoExtrato(lancamentos[3])).toMatchObject({ valor: '−10', tom: 'gasto', detalhe: '05/01 · passaram da validade' });
  });
});

describe('atalho na Jornada', () => {
  it('mostra o saldo só com o programa ligado', () => {
    expect(textoDoAtalhoDeBonus(bonus({ saldo: 185 }))).toBe('185 bônus para trocar');
    expect(textoDoAtalhoDeBonus({ ativo: false })).toBeNull();
    expect(textoDoAtalhoDeBonus(undefined)).toBeNull();
  });
});
