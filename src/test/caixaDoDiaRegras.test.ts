import { describe, expect, it } from 'vitest';
import { mensagemDeErro } from '@/lib/clinica/agendaClinica';
import {
  diaDaSessaoSeForOutro, idsParaAsEtiquetas, juntarNoCaixa, resumoDeOndeVeio, rotuloDaForma, textoDaSessao, totaisDoCaixa,
  type SessaoDoCaixa, type VendaDoCaixa,
} from '@/lib/clinica/caixaDoDia';

function venda(id: string, extra: Partial<VendaDoCaixa> = {}): VendaDoCaixa {
  return {
    id, numero: 1, cliente_nome: 'Cliente Teste', servico: 'Venda rápida', valor_total: 100, forma_pagamento: 'pix', status: 'confirmado',
    created_at: '2026-12-28T12:00:00-03:00', data_venda: '2026-12-28T12:00:00-03:00', motivo_cancelamento: null, ...extra,
  };
}

function sessao(id: string, extra: Partial<SessaoDoCaixa> = {}): SessaoDoCaixa {
  return {
    sessao_id: id, agendamento_id: `ag-${id}`, paciente_id: `pa-${id}`, cliente_nome: 'Cliente Teste', terapeuta_id: 'u-prof', profissional_nome: 'Marcos Teste',
    valor: 180, forma: 'pix', recebido_em: '2026-12-28T11:05:00-03:00', data_sessao: '2026-12-28T10:30:00-03:00', ...extra,
  };
}

// O dia inventado do desenho que o Rafael aprovou: 1 venda paga, 1 venda a receber e 3 sessões cobradas na hora.
const VENDAS_DO_DESENHO = [
  venda('v41', { numero: 41, valor_total: 900, forma_pagamento: 'pix', created_at: '2026-12-28T09:12:00-03:00' }),
  venda('v42', { numero: 42, valor_total: 150, forma_pagamento: 'cartao', status: 'pendente', created_at: '2026-12-28T10:40:00-03:00' }),
];
const SESSOES_DO_DESENHO = [
  sessao('s1', { valor: 180, forma: 'pix', recebido_em: '2026-12-28T11:05:00-03:00' }),
  sessao('s2', { valor: 150, forma: 'dinheiro', recebido_em: '2026-12-28T14:20:00-03:00' }),
  sessao('s3', { valor: 200, forma: 'cartao', recebido_em: '2026-12-28T16:45:00-03:00' }),
];

describe('Caixa do dia: nome da forma de pagamento', () => {
  it('usa o nome da lista para as formas conhecidas', () => {
    expect(rotuloDaForma('pix')).toBe('Pix');
    expect(rotuloDaForma('cartao')).toBe('Cartão');
    expect(rotuloDaForma('dinheiro')).toBe('Dinheiro');
    expect(rotuloDaForma('link')).toBe('Link de pagamento');
  });

  it('sessão sem forma gravada aparece como "Forma não informada", seja nula, vazia ou com o texto do servidor', () => {
    expect(rotuloDaForma(null)).toBe('Forma não informada');
    expect(rotuloDaForma(undefined)).toBe('Forma não informada');
    expect(rotuloDaForma('  ')).toBe('Forma não informada');
    expect(rotuloDaForma('nao_informada')).toBe('Forma não informada');
  });

  it('uma forma que não está na lista vira texto legível, sem sumir', () => {
    expect(rotuloDaForma('cheque_pre')).toBe('Cheque pre');
    expect(rotuloDaForma('cortesia')).toBe('Cortesia');
  });
});

describe('Caixa do dia: vendas e sessões na mesma lista', () => {
  it('põe a mais nova primeiro, misturando vendas e sessões', () => {
    const linhas = juntarNoCaixa(VENDAS_DO_DESENHO, SESSOES_DO_DESENHO);
    expect(linhas.map((l) => l.chave)).toEqual(['s-s3', 's-s2', 's-s1', 'v-v42', 'v-v41']);
    expect(linhas.map((l) => l.tipo)).toEqual(['sessao', 'sessao', 'sessao', 'venda', 'venda']);
  });

  it('a sessão conta pela hora em que o dinheiro entrou, e a venda pela hora em que foi registrada', () => {
    const linhas = juntarNoCaixa(
      [venda('v-tarde', { created_at: '2026-12-28T15:00:00-03:00' })],
      [sessao('s-cedo', { recebido_em: '2026-12-28T08:00:00-03:00', data_sessao: '2026-12-28T09:00:00-03:00' })],
    );
    expect(linhas.map((l) => l.chave)).toEqual(['v-v-tarde', 's-s-cedo']);
  });

  it('com a mesma hora, a ordem é sempre a mesma (não pula de lugar quando a lista é refeita)', () => {
    const mesmaHora = '2026-12-28T12:00:00-03:00';
    const a = juntarNoCaixa([venda('b', { created_at: mesmaHora })], [sessao('a', { recebido_em: mesmaHora })]);
    const b = juntarNoCaixa([venda('b', { created_at: mesmaHora })], [sessao('a', { recebido_em: mesmaHora })].reverse());
    expect(a.map((l) => l.chave)).toEqual(b.map((l) => l.chave));
    expect(a.map((l) => l.chave)).toEqual(['s-a', 'v-b']);
  });

  it('uma hora ilegível vai para o fim da lista em vez de quebrar a tela', () => {
    const linhas = juntarNoCaixa([venda('v-ruim', { created_at: 'sem hora' })], [sessao('s-ok')]);
    expect(linhas.map((l) => l.chave)).toEqual(['s-s-ok', 'v-v-ruim']);
  });

  it('vendas canceladas continuam na lista (aparecem riscadas), só não entram nas contas', () => {
    const linhas = juntarNoCaixa([venda('v-c', { status: 'cancelado' })], []);
    expect(linhas).toHaveLength(1);
  });

  it('sem nada, a lista é vazia', () => {
    expect(juntarNoCaixa([], [])).toEqual([]);
  });
});

describe('Caixa do dia: totais', () => {
  it('no dia do desenho: Recebido hoje 1.430, A receber 150 e as formas somam venda e sessão juntas', () => {
    const t = totaisDoCaixa(VENDAS_DO_DESENHO, SESSOES_DO_DESENHO);
    expect(t.recebido).toBe(1430);
    expect(t.aReceber).toBe(150);
    expect(t.qtdVendasPagas).toBe(1);
    expect(t.qtdSessoesPagas).toBe(3);
    expect(t.porForma).toEqual([
      { id: 'pix', rotulo: 'Pix', total: 1080 },
      { id: 'cartao', rotulo: 'Cartão', total: 200 },
      { id: 'dinheiro', rotulo: 'Dinheiro', total: 150 },
    ]);
  });

  it('só vendas, como era antes da mudança: nada muda para quem não cobra sessão na hora', () => {
    const t = totaisDoCaixa(VENDAS_DO_DESENHO, []);
    expect(t.recebido).toBe(900);
    expect(t.aReceber).toBe(150);
    expect(t.qtdSessoesPagas).toBe(0);
    expect(t.porForma).toEqual([{ id: 'pix', rotulo: 'Pix', total: 900 }]);
  });

  it('só sessões: o recebido vem delas e não há nada a receber', () => {
    const t = totaisDoCaixa([], SESSOES_DO_DESENHO);
    expect(t.recebido).toBe(530);
    expect(t.aReceber).toBe(0);
    expect(t.qtdVendasPagas).toBe(0);
  });

  it('venda a receber e venda cancelada não entram no recebido; a cancelada também não entra no a receber', () => {
    const t = totaisDoCaixa([
      venda('v-ok', { valor_total: 100 }),
      venda('v-pend', { valor_total: 70, status: 'pendente' }),
      venda('v-canc', { valor_total: 999, status: 'cancelado' }),
      venda('v-canc-pend', { valor_total: 888, status: 'cancelado', forma_pagamento: 'cartao' }),
    ], []);
    expect(t.recebido).toBe(100);
    expect(t.aReceber).toBe(70);
    expect(t.qtdVendasPagas).toBe(1);
    expect(t.porForma).toEqual([{ id: 'pix', rotulo: 'Pix', total: 100 }]);
  });

  it('a sessão nunca soma em "A receber": ela já nasce paga', () => {
    expect(totaisDoCaixa([], [sessao('s1', { valor: 500 })]).aReceber).toBe(0);
  });

  it('aceita o valor da sessão como texto, do jeito que um numeric pode chegar', () => {
    const t = totaisDoCaixa([], [sessao('s1', { valor: '180.50' }), sessao('s2', { valor: '19.5' })]);
    expect(t.recebido).toBe(200);
  });

  it('soma em centavos: 1,15 + 4,35 + 8,20 dá exatamente 13,70, sem sobrar fração do computador', () => {
    const t = totaisDoCaixa([], [sessao('s1', { valor: 1.15 }), sessao('s2', { valor: 4.35 }), sessao('s3', { valor: 8.2 })]);
    expect(t.recebido).toBe(13.7);
    expect(t.porForma).toEqual([{ id: 'pix', rotulo: 'Pix', total: 13.7 }]);
  });

  it('valor que não é número (vazio ou texto solto) conta como zero e não estraga o total', () => {
    const t = totaisDoCaixa(
      [venda('v1', { valor_total: undefined as unknown as number })],
      [sessao('s1', { valor: 'abc' }), sessao('s2', { valor: null as unknown as number }), sessao('s3', { valor: 50 })],
    );
    expect(t.recebido).toBe(50);
    expect(t.porForma).toEqual([{ id: 'pix', rotulo: 'Pix', total: 50 }]);
  });

  it('as formas fecham com o total: a soma dos chips é igual ao Recebido hoje, mesmo com forma estranha ou vazia', () => {
    const vendas = [venda('v1', { valor_total: 120.1, forma_pagamento: 'boleto' }), venda('v2', { valor_total: 80.2, forma_pagamento: 'pix' })];
    const sessoes = [
      sessao('s1', { valor: 0.1, forma: 'cartao' }),
      sessao('s2', { valor: 0.2, forma: 'cartao' }),
      sessao('s3', { valor: 33.33, forma: 'nao_informada' }),
      sessao('s4', { valor: 10, forma: 'cortesia' }),
      sessao('s5', { valor: 7, forma: '' }),
    ];
    const t = totaisDoCaixa(vendas, sessoes);
    expect(t.recebido).toBe(250.93);
    const somaDosChips = Math.round(t.porForma.reduce((s, f) => s + f.total * 100, 0)) / 100;
    expect(somaDosChips).toBe(t.recebido);
    expect(t.porForma.find((f) => f.id === 'cartao')?.total).toBe(0.3);
    expect(t.porForma.find((f) => f.id === 'nao_informada')?.total).toBe(40.33);
  });

  it('as formas conhecidas vêm na ordem da lista (Pix, Cartão, Dinheiro…) e as outras depois, em ordem alfabética', () => {
    const t = totaisDoCaixa([], [
      sessao('s1', { forma: 'cortesia', valor: 1 }),
      sessao('s2', { forma: 'dinheiro', valor: 2 }),
      sessao('s3', { forma: 'nao_informada', valor: 3 }),
      sessao('s4', { forma: 'pix', valor: 4 }),
      sessao('s5', { forma: 'boleto', valor: 5 }),
    ]);
    expect(t.porForma.map((f) => f.id)).toEqual(['pix', 'dinheiro', 'boleto', 'cortesia', 'nao_informada']);
  });

  it('forma com total zero não vira etiqueta', () => {
    const t = totaisDoCaixa([venda('v0', { valor_total: 0 })], []);
    expect(t.porForma).toEqual([]);
    expect(t.recebido).toBe(0);
    expect(t.qtdVendasPagas).toBe(1);
  });

  it('sem vendas e sem sessões, tudo é zero', () => {
    expect(totaisDoCaixa([], [])).toEqual({ recebido: 0, aReceber: 0, qtdVendasPagas: 0, qtdSessoesPagas: 0, porForma: [] });
  });
});

describe('Caixa do dia: a linha pequena "de onde veio"', () => {
  it.each([
    [1, 3, '1 venda + 3 sessões'],
    [2, 1, '2 vendas + 1 sessão'],
    [0, 2, '2 sessões'],
    [0, 1, '1 sessão'],
  ])('%i venda(s) e %i sessão(ões) → "%s"', (vendas, sessoes, esperado) => {
    expect(resumoDeOndeVeio(vendas, sessoes)).toBe(esperado);
  });

  it('sem nenhuma sessão não aparece: o total continua sendo só de vendas, como sempre foi', () => {
    expect(resumoDeOndeVeio(3, 0)).toBeNull();
    expect(resumoDeOndeVeio(0, 0)).toBeNull();
  });
});

describe('Caixa do dia: texto da linha da sessão', () => {
  it('"Sessão avulsa · Cartão · 16:45 · com Marcos": forma, hora e primeiro nome de quem atendeu', () => {
    expect(textoDaSessao(sessao('s', { forma: 'cartao', profissional_nome: 'Marcos Teste' }), '16:45')).toBe('Sessão avulsa · Cartão · 16:45 · com Marcos');
  });

  it('o nome vem em maiúsculas do cadastro e aparece só com a primeira letra grande', () => {
    expect(textoDaSessao(sessao('s', { profissional_nome: 'RENATA PEREIRA LIMA' }), '11:05')).toBe('Sessão avulsa · Pix · 11:05 · com Renata');
  });

  it('sem o nome de quem atendeu, a linha segue sem o "com …"', () => {
    expect(textoDaSessao(sessao('s', { profissional_nome: null }), '11:05')).toBe('Sessão avulsa · Pix · 11:05');
    expect(textoDaSessao(sessao('s', { profissional_nome: '   ' }), '11:05')).toBe('Sessão avulsa · Pix · 11:05');
  });

  it('forma não informada aparece escrita, não como código', () => {
    expect(textoDaSessao(sessao('s', { forma: 'nao_informada', profissional_nome: null }), '09:00')).toBe('Sessão avulsa · Forma não informada · 09:00');
  });

  it('sessão de outro dia, recebida hoje, diz de que dia era', () => {
    const s = sessao('s', { data_sessao: '2026-12-21T09:00:00-03:00', recebido_em: '2026-12-28T16:45:00-03:00', forma: 'cartao' });
    expect(textoDaSessao(s, '16:45')).toBe('Sessão avulsa · Cartão · 16:45 · com Marcos · sessão de 21/12');
  });
});

describe('Caixa do dia: sessão de outro dia (conta pelo dia do Brasil)', () => {
  it('no mesmo dia, nada a dizer', () => {
    expect(diaDaSessaoSeForOutro({ data_sessao: '2026-12-28T10:30:00-03:00', recebido_em: '2026-12-28T16:45:00-03:00' })).toBeNull();
  });

  it('em outro dia, devolve dia/mês', () => {
    expect(diaDaSessaoSeForOutro({ data_sessao: '2026-12-05T10:30:00-03:00', recebido_em: '2026-12-28T16:45:00-03:00' })).toBe('05/12');
  });

  it('à noite no Brasil já é outro dia em UTC, mas para a clínica ainda é o mesmo dia', () => {
    expect(diaDaSessaoSeForOutro({ data_sessao: '2026-12-27T22:00:00Z', recebido_em: '2026-12-28T01:30:00Z' })).toBeNull();
  });

  it('a sessão das 22h30 de ontem recebida hoje de manhã é de outro dia, mesmo estando no mesmo dia em UTC', () => {
    expect(diaDaSessaoSeForOutro({ data_sessao: '2026-12-28T01:30:00Z', recebido_em: '2026-12-28T12:00:00Z' })).toBe('27/12');
  });

  it('sem data da sessão, ou com data ilegível, não inventa nada', () => {
    expect(diaDaSessaoSeForOutro({ data_sessao: null, recebido_em: '2026-12-28T16:45:00-03:00' })).toBeNull();
    expect(diaDaSessaoSeForOutro({ data_sessao: 'ontem', recebido_em: '2026-12-28T16:45:00-03:00' })).toBeNull();
    expect(diaDaSessaoSeForOutro({ data_sessao: '2026-12-28T10:30:00-03:00', recebido_em: 'agora' })).toBeNull();
  });
});

describe('Caixa do dia: quais ids pedem a etiqueta da nota', () => {
  it('vendas pagas com valor e todas as sessões da lista; a receber, cancelada e valor zero ficam de fora', () => {
    const ids = idsParaAsEtiquetas(
      [venda('v-ok'), venda('v-pend', { status: 'pendente' }), venda('v-canc', { status: 'cancelado' }), venda('v-zero', { valor_total: 0 })],
      [sessao('s-1'), sessao('s-2', { valor: '90' }), sessao('s-zero', { valor: 0 })],
    );
    expect(ids.sort()).toEqual(['s-1', 's-2', 'v-ok']);
  });

  it('sem nada pago, não há o que consultar', () => {
    expect(idsParaAsEtiquetas([venda('v-pend', { status: 'pendente' })], [])).toEqual([]);
  });
});

describe('Caixa do dia: aviso quando o servidor recusa vender um atendimento já pago na sessão', () => {
  it('diz em português simples o que houve e o que fazer', () => {
    expect(mensagemDeErro(new Error('atendimento_ja_cobrado')))
      .toBe('Esse atendimento já foi pago na sessão. O valor aparece no Caixa do dia; não registre a venda de novo.');
  });

  it('reconhece o código também quando vem dentro do texto do erro do banco', () => {
    expect(mensagemDeErro({ message: 'P0001: atendimento_ja_cobrado' })).toMatch(/já foi pago na sessão/);
  });
});
