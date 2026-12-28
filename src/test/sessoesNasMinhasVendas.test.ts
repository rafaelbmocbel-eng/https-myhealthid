import { describe, expect, it } from 'vitest';
import {
  detalhesDaSessao, ehSessao, juntarVendasESessoes, sessaoComoLinha, vendaComoLinha,
  type LinhaDeSessao, type LinhaDoMes, type SessaoCobrada,
} from '@/lib/vendas/sessoesNasVendas';
import { resumirVendas, type VendaDoMes } from '@/lib/vendas/resumoDoMes';

// As regras que põem a sessão avulsa já paga na lista e nas contas de "Minhas vendas", ao lado das vendas.

function sessao(extra: Partial<SessaoCobrada> = {}): SessaoCobrada {
  return {
    sessao_id: 's1', agendamento_id: 'ag1', cliente_nome: 'Bruno Lima', valor: 180, forma: 'pix',
    recebido_em: '2026-12-20T15:00:00-03:00', data_sessao: '2026-12-20T14:00:00-03:00', registrada_por_outra_pessoa: false, ...extra,
  };
}

function venda(extra: Partial<VendaDoMes> = {}): VendaDoMes {
  return {
    id: 'v1', numero: 10, servico: 'Pacote de 10 sessões', cliente_nome: 'Ana Souza', valor_total: 900, forma_pagamento: 'pix',
    status: 'confirmado', data_venda: '2026-12-10T10:00:00-03:00', clinica_id: null, registrado_por: 'u1', ...extra,
  };
}

function comoSessao(linha: LinhaDoMes): LinhaDeSessao {
  if (!ehSessao(linha)) throw new Error('era para ser uma sessão');
  return linha;
}

const ids = (linhas: LinhaDoMes[]) => linhas.map((l) => `${l.origem}:${l.id}`);

describe('sessaoComoLinha: a sessão paga entra como uma venda paga', () => {
  it('vira uma venda confirmada, sem número e sem clínica, com o dinheiro do dia em que entrou', () => {
    expect(sessaoComoLinha(sessao())).toEqual({
      id: 's1',
      numero: null,
      servico: 'Sessão avulsa',
      cliente_nome: 'Bruno Lima',
      valor_total: 180,
      forma_pagamento: 'pix',
      status: 'confirmado',
      data_venda: '2026-12-20T15:00:00-03:00',
      clinica_id: null,
      registrado_por: null,
      origem: 'sessao',
      sessaoDe: null,
      porOutraPessoa: false,
    });
  });

  it('o id da linha é o da sessão (é por ele que a etiqueta da nota é pedida) e o cliente sem nome fica nulo', () => {
    const linha = sessaoComoLinha(sessao({ sessao_id: 'sessao-xyz', cliente_nome: null }));
    expect(linha.id).toBe('sessao-xyz');
    expect(linha.cliente_nome).toBeNull();
  });

  it('mantém o valor como o servidor mandou, número ou texto', () => {
    expect(sessaoComoLinha(sessao({ valor: '180.50' })).valor_total).toBe('180.50');
    expect(sessaoComoLinha(sessao({ valor: 180.5 })).valor_total).toBe(180.5);
  });

  it('"sessão de dd/MM" só aparece quando o dinheiro entrou em outro dia (dia do Brasil, não o do relógio de Greenwich)', () => {
    expect(comoSessao(sessaoComoLinha(sessao({ recebido_em: '2026-12-22T15:00:00-03:00', data_sessao: '2026-12-15T09:00:00-03:00' }))).sessaoDe).toBe('15/12');
    expect(comoSessao(sessaoComoLinha(sessao({ recebido_em: '2026-12-28T01:30:00Z', data_sessao: '2026-12-27T15:00:00Z' }))).sessaoDe).toBeNull();
    expect(comoSessao(sessaoComoLinha(sessao({ recebido_em: '2026-12-28T03:30:00Z', data_sessao: '2026-12-28T02:00:00Z' }))).sessaoDe).toBe('27/12');
    expect(comoSessao(sessaoComoLinha(sessao({ data_sessao: null }))).sessaoDe).toBeNull();
  });

  it('só marca "registrada por outra pessoa" quando o servidor diz exatamente isso', () => {
    expect(comoSessao(sessaoComoLinha(sessao({ registrada_por_outra_pessoa: true }))).porOutraPessoa).toBe(true);
    expect(comoSessao(sessaoComoLinha(sessao({ registrada_por_outra_pessoa: false }))).porOutraPessoa).toBe(false);
    expect(comoSessao(sessaoComoLinha(sessao({ registrada_por_outra_pessoa: undefined as unknown as boolean }))).porOutraPessoa).toBe(false);
    expect(comoSessao(sessaoComoLinha(sessao({ registrada_por_outra_pessoa: null as unknown as boolean }))).porOutraPessoa).toBe(false);
    // Um texto "false" é verdadeiro para o JavaScript; só o booleano de verdade marca a linha.
    expect(comoSessao(sessaoComoLinha(sessao({ registrada_por_outra_pessoa: 'false' as unknown as boolean }))).porOutraPessoa).toBe(false);
    expect(comoSessao(sessaoComoLinha(sessao({ registrada_por_outra_pessoa: 1 as unknown as boolean }))).porOutraPessoa).toBe(false);
  });
});

describe('vendaComoLinha e ehSessao', () => {
  it('a venda segue igual, só marcada como venda', () => {
    const v = venda();
    expect(vendaComoLinha(v)).toEqual({ ...v, origem: 'venda' });
    expect(v).not.toHaveProperty('origem');
  });

  it('ehSessao separa uma da outra', () => {
    expect(ehSessao(sessaoComoLinha(sessao()))).toBe(true);
    expect(ehSessao(vendaComoLinha(venda()))).toBe(false);
  });
});

describe('juntarVendasESessoes: uma lista só, da mais nova para a mais antiga', () => {
  it('mistura pela hora em que o dinheiro entrou ou a venda foi feita', () => {
    const linhas = juntarVendasESessoes(
      [venda({ id: 'v-10h', data_venda: '2026-12-20T10:00:00-03:00' }), venda({ id: 'v-12h', data_venda: '2026-12-20T12:00:00-03:00' })],
      [sessao({ sessao_id: 's-15h', recebido_em: '2026-12-20T15:00:00-03:00' }), sessao({ sessao_id: 's-09h', recebido_em: '2026-12-20T09:00:00-03:00' })],
    );
    expect(ids(linhas)).toEqual(['sessao:s-15h', 'venda:v-12h', 'venda:v-10h', 'sessao:s-09h']);
  });

  it('no empate de horário, a venda vem antes da sessão e cada grupo mantém a ordem em que chegou', () => {
    const quando = '2026-12-20T12:00:00-03:00';
    const linhas = juntarVendasESessoes(
      [venda({ id: 'v-b', data_venda: quando }), venda({ id: 'v-a', data_venda: quando })],
      [sessao({ sessao_id: 's-d', recebido_em: quando }), sessao({ sessao_id: 's-c', recebido_em: quando })],
    );
    expect(ids(linhas)).toEqual(['venda:v-b', 'venda:v-a', 'sessao:s-d', 'sessao:s-c']);
  });

  it('uma data estragada não derruba a lista: a linha vai para o fim', () => {
    const linhas = juntarVendasESessoes(
      [venda({ id: 'v-ruim', data_venda: 'isto não é data' }), venda({ id: 'v-bom', data_venda: '2026-12-20T10:00:00-03:00' })],
      [sessao({ sessao_id: 's-ruim', recebido_em: 'também não' })],
    );
    expect(ids(linhas)).toEqual(['venda:v-bom', 'venda:v-ruim', 'sessao:s-ruim']);
  });

  it('sem nada, devolve lista vazia; só vendas ou só sessões também funcionam', () => {
    expect(juntarVendasESessoes([], [])).toEqual([]);
    expect(ids(juntarVendasESessoes([venda({ id: 'v1' })], []))).toEqual(['venda:v1']);
    expect(ids(juntarVendasESessoes([], [sessao({ sessao_id: 's1' })]))).toEqual(['sessao:s1']);
  });

  it('não mexe nas listas que recebeu', () => {
    const vendas = [venda({ id: 'v-antiga', data_venda: '2026-12-01T10:00:00-03:00' }), venda({ id: 'v-nova', data_venda: '2026-12-20T10:00:00-03:00' })];
    const sessoes = [sessao({ sessao_id: 's-antiga', recebido_em: '2026-12-02T10:00:00-03:00' }), sessao({ sessao_id: 's-nova', recebido_em: '2026-12-21T10:00:00-03:00' })];
    juntarVendasESessoes(vendas, sessoes);
    expect(vendas.map((v) => v.id)).toEqual(['v-antiga', 'v-nova']);
    expect(sessoes.map((s) => s.sessao_id)).toEqual(['s-antiga', 's-nova']);
    expect(vendas[0]).not.toHaveProperty('origem');
  });
});

describe('as contas do mês servem para as duas: o que já existe em resumirVendas passa a contar as sessões', () => {
  const linhas = juntarVendasESessoes(
    [
      venda({ id: 'v1', servico: 'Pacote de 10 sessões', valor_total: 900 }),
      venda({ id: 'v2', servico: 'Avaliação', valor_total: 200, status: 'pendente' }),
      venda({ id: 'v3', servico: 'Avaliação', valor_total: 100, status: 'cancelado' }),
    ],
    [sessao({ sessao_id: 's1', valor: 180 }), sessao({ sessao_id: 's2', valor: '200.00' })],
  );

  it('recebido, a receber, quantidade e ticket médio', () => {
    const resumo = resumirVendas(linhas);
    expect(resumo.recebido).toBe(1280);
    expect(resumo.aReceber).toBe(200);
    expect(resumo.quantidade).toBe(4);
    expect(resumo.ticketMedio).toBe(370);
  });

  it('as sessões formam o serviço "Sessão avulsa", e a venda cancelada continua de fora', () => {
    expect(resumirVendas(linhas).porServico).toEqual([
      { servico: 'Pacote de 10 sessões', total: 900, quantidade: 1 },
      { servico: 'Sessão avulsa', total: 380, quantidade: 2 },
      { servico: 'Avaliação', total: 200, quantidade: 1 },
    ]);
  });

  it('uma venda que também se chama "Sessão avulsa" soma no mesmo serviço, sem duplicar o nome', () => {
    const resumo = resumirVendas(juntarVendasESessoes([venda({ id: 'v9', servico: 'Sessão avulsa', valor_total: 150 })], [sessao({ valor: 180 })]));
    expect(resumo.porServico).toEqual([{ servico: 'Sessão avulsa', total: 330, quantidade: 2 }]);
  });
});

describe('detalhesDaSessao: a segunda linha da sessão na lista', () => {
  it('cliente, forma e dia, separados por "·"', () => {
    expect(detalhesDaSessao(comoSessao(sessaoComoLinha(sessao())), '20/12')).toBe('Bruno Lima · Pix · 20/12');
    expect(detalhesDaSessao(comoSessao(sessaoComoLinha(sessao({ forma: 'cartao' }))), '20/12')).toBe('Bruno Lima · Cartão · 20/12');
  });

  it('acrescenta "sessão de dd/MM" quando a sessão foi em outro dia', () => {
    const linha = comoSessao(sessaoComoLinha(sessao({ recebido_em: '2026-12-22T15:00:00-03:00', data_sessao: '2026-12-15T09:00:00-03:00' })));
    expect(detalhesDaSessao(linha, '22/12')).toBe('Bruno Lima · Pix · 22/12 · sessão de 15/12');
  });

  it('sem forma gravada diz "Forma não informada"; sem nome do cliente, só o resto', () => {
    expect(detalhesDaSessao(comoSessao(sessaoComoLinha(sessao({ forma: 'nao_informada' }))), '20/12')).toBe('Bruno Lima · Forma não informada · 20/12');
    expect(detalhesDaSessao(comoSessao(sessaoComoLinha(sessao({ cliente_nome: null }))), '20/12')).toBe('Pix · 20/12');
  });

  it('se a data não puder ser lida, a linha não ganha um separador sobrando', () => {
    expect(detalhesDaSessao(comoSessao(sessaoComoLinha(sessao())), '')).toBe('Bruno Lima · Pix');
  });
});
