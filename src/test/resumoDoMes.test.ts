import { describe, expect, it } from 'vitest';
import { intervaloDoMes, resumirVendas, variacao, type VendaDoMes } from '@/lib/vendas/resumoDoMes';

const venda = (p: Partial<VendaDoMes>): VendaDoMes => ({
  id: Math.random().toString(), numero: null, servico: 'Sessão', cliente_nome: null, valor_total: 100,
  forma_pagamento: 'pix', status: 'confirmado', data_venda: '2026-12-05T12:00:00Z', clinica_id: null, registrado_por: null, ...p,
});

describe('resumirVendas', () => {
  it('separa recebido e a receber e ignora cancelada e recusada', () => {
    const r = resumirVendas([
      venda({ valor_total: 200 }),
      venda({ valor_total: '50.5', status: 'pendente' }),
      venda({ valor_total: 999, status: 'cancelado' }),
      venda({ valor_total: 999, status: 'recusado' }),
    ]);
    expect(r.recebido).toBe(200);
    expect(r.aReceber).toBe(50.5);
    expect(r.quantidade).toBe(2);
    expect(r.ticketMedio).toBeCloseTo(125.25);
  });

  it('agrupa por serviço do maior para o menor', () => {
    const r = resumirVendas([
      venda({ servico: 'Pilates', valor_total: 80 }),
      venda({ servico: 'Avaliação', valor_total: 300 }),
      venda({ servico: 'Pilates', valor_total: 80 }),
    ]);
    expect(r.porServico).toEqual([
      { servico: 'Avaliação', total: 300, quantidade: 1 },
      { servico: 'Pilates', total: 160, quantidade: 2 },
    ]);
  });

  it('mês vazio não divide por zero', () => {
    expect(resumirVendas([]).ticketMedio).toBe(0);
  });
});

describe('variacao e intervaloDoMes', () => {
  it('calcula a variação e devolve nulo sem base', () => {
    expect(variacao(150, 100)).toBe(50);
    expect(variacao(50, 100)).toBe(-50);
    expect(variacao(100, 0)).toBeNull();
  });

  it('vai do dia 1 ao dia 1 do mês seguinte', () => {
    const { inicio, fim } = intervaloDoMes(new Date(2026, 11, 13, 15));
    expect(inicio).toEqual(new Date(2026, 11, 1));
    expect(fim).toEqual(new Date(2027, 0, 1));
  });
});
