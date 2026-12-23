import { describe, it, expect } from 'vitest';
import {
  acessoAte,
  agruparPagamentosPorMes,
  agruparVencimentos,
  contarPagamentos,
  diasCorridos,
  faixaDoVencimento,
  filtrarPagamentos,
  mesAnterior,
  mesDoPagamento,
  nomeDoMes,
  periodoCurto,
  planoAteDoProfissional,
  quandoVence,
  quandoVenceu,
  reaisResumo,
  resumirMes,
  resumirVencimentos,
  serieRecebidoPorMes,
  tituloDoMes,
  type PagamentoRecebido,
  type VencimentoDoPlano,
} from '@/lib/assinatura/receitas';

// Hoje, nos testes: 23/12/2026 ao meio-dia em Brasília.
const AGORA = new Date('2026-12-23T15:00:00Z');
const DIA = 86_400_000;
const emDias = (n: number) => new Date(AGORA.getTime() + n * DIA);

const vencimento = (parcial: Partial<VencimentoDoPlano> & { dias: number }): VencimentoDoPlano => {
  const { dias, ...resto } = parcial;
  return {
    assinatura_id: `a-${dias}`, nome: 'Ana Moura', email: 'ana@exemplo.invalid', plano_nome: 'Essencial', periodo: 'mensal',
    valor_renovacao: 197, data_fim: emDias(dias).toISOString(), avisou_pagamento: false, ...resto,
  };
};

const pagamento = (parcial: Partial<PagamentoRecebido> & { id: string }): PagamentoRecebido => ({
  nome: 'Helena Prado', status: 'confirmado', plano_nome: 'Essencial', periodo: 'mensal', valor: 197,
  decidido_em: '2026-12-10T15:00:00Z', valido_ate: null, comprovante_path: null, motivo_recusa: null, renovacao: false, ...parcial,
});

describe('dias e meses no horário de Brasília', () => {
  it('conta dias de calendário, não blocos de 24 horas', () => {
    const meiaNoite = new Date('2026-12-24T02:30:00Z'); // 23/12 23:30 em Brasília
    const manha = new Date('2026-12-24T12:00:00Z'); // 24/12 09:00 em Brasília
    expect(diasCorridos(manha, meiaNoite)).toBe(1);
    expect(diasCorridos(meiaNoite, meiaNoite)).toBe(0);
    expect(diasCorridos(meiaNoite, manha)).toBe(-1);
  });

  it('um Pix confirmado às 23h30 de 31/12 em Brasília conta em dezembro, mesmo já sendo janeiro em UTC', () => {
    expect(mesDoPagamento('2027-01-01T02:30:00Z')).toBe('2026-12');
    expect(mesDoPagamento('2027-01-01T03:00:00Z')).toBe('2027-01');
  });

  it('volta meses atravessando o ano', () => {
    expect(mesAnterior('2026-12')).toBe('2026-11');
    expect(mesAnterior('2026-01')).toBe('2025-12');
    expect(mesAnterior('2026-03', 5)).toBe('2025-10');
  });

  it('escreve o mês por extenso', () => {
    expect(nomeDoMes('2026-03')).toBe('março');
    expect(tituloDoMes('2026-12')).toBe('Dezembro de 2026');
  });
});

describe('dinheiro e período', () => {
  it('mostra reais sem centavos quando é número redondo e com centavos quando não é', () => {
    expect(reaisResumo(2861)).toMatch(/^R\$\s2\.861$/);
    expect(reaisResumo(197.5)).toMatch(/^R\$\s197,50$/);
    expect(reaisResumo(0)).toMatch(/^R\$\s0$/);
  });

  it('período curto', () => {
    expect(periodoCurto('mensal')).toBe('mensal');
    expect(periodoCurto('anual')).toBe('anual');
  });
});

describe('faixas de vencimento', () => {
  it('vence hoje e dentro de 7 dias: faixa de 7 dias', () => {
    expect(faixaDoVencimento(emDias(0.1), AGORA)).toBe('sete_dias');
    expect(faixaDoVencimento(emDias(3), AGORA)).toBe('sete_dias');
    expect(faixaDoVencimento(emDias(7), AGORA)).toBe('sete_dias');
  });

  it('de 8 a 30 dias: faixa de 30 dias', () => {
    expect(faixaDoVencimento(emDias(8), AGORA)).toBe('trinta_dias');
    expect(faixaDoVencimento(emDias(30), AGORA)).toBe('trinta_dias');
  });

  it('depois de 30 dias não entra', () => {
    expect(faixaDoVencimento(emDias(31), AGORA)).toBeNull();
    expect(faixaDoVencimento(emDias(200), AGORA)).toBeNull();
  });

  it('vencido há menos de 3 dias está na carência; a partir de 3 dias, fora', () => {
    expect(faixaDoVencimento(emDias(-0.5), AGORA)).toBe('carencia');
    expect(faixaDoVencimento(emDias(-2), AGORA)).toBe('carencia');
    expect(faixaDoVencimento(emDias(-2.99), AGORA)).toBe('carencia');
    expect(faixaDoVencimento(emDias(-3), AGORA)).toBeNull();
    expect(faixaDoVencimento(emDias(-5), AGORA)).toBeNull();
  });

  it('o acesso da carência vai até 3 dias depois do vencimento', () => {
    expect(acessoAte(new Date('2026-12-21T15:00:00Z')).toISOString()).toBe('2026-12-24T15:00:00.000Z');
  });

  it('descreve quando vence e há quanto tempo venceu', () => {
    expect(quandoVence(emDias(0.1), AGORA)).toBe('hoje');
    expect(quandoVence(emDias(1), AGORA)).toBe('amanhã');
    expect(quandoVence(emDias(6), AGORA)).toBe('em 6 dias');
    expect(quandoVenceu(emDias(-2), AGORA)).toBe('há 2 dias');
    expect(quandoVenceu(emDias(-1), AGORA)).toBe('há 1 dia');
  });
});

describe('grupos e totais de vencimentos', () => {
  const lista = [
    vencimento({ dias: 20, nome: 'Ana', plano_nome: 'Profissional', valor_renovacao: 347 }),
    vencimento({ dias: 3, nome: 'Beatriz', plano_nome: 'Profissional', valor_renovacao: 347 }),
    vencimento({ dias: -2, nome: 'Marcos' }),
    vencimento({ dias: 6, nome: 'Caio', avisou_pagamento: true }),
    vencimento({ dias: 26, nome: 'Rodrigo' }),
    vencimento({ dias: 90, nome: 'Fora do prazo' }),
    vencimento({ dias: -9, nome: 'Venceu faz tempo' }),
  ];

  it('separa em carência, 7 dias e 8 a 30 dias, cada grupo do que vence primeiro ao último', () => {
    const grupos = agruparVencimentos(lista, AGORA);
    expect(grupos.carencia.map((i) => i.nome)).toEqual(['Marcos']);
    expect(grupos.seteDias.map((i) => i.nome)).toEqual(['Beatriz', 'Caio']);
    expect(grupos.trintaDias.map((i) => i.nome)).toEqual(['Ana', 'Rodrigo']);
  });

  it('quem está fora do prazo não aparece em nenhum grupo', () => {
    const grupos = agruparVencimentos(lista, AGORA);
    const todos = [...grupos.carencia, ...grupos.seteDias, ...grupos.trintaDias].map((i) => i.nome);
    expect(todos).not.toContain('Fora do prazo');
    expect(todos).not.toContain('Venceu faz tempo');
  });

  it('"a vencer em 30 dias" inclui os de 7 dias e a carência fica separada', () => {
    const resumo = resumirVencimentos(agruparVencimentos(lista, AGORA));
    expect(resumo.seteDias).toEqual({ quantidade: 2, valor: 544 });
    expect(resumo.ateTrintaDias).toEqual({ quantidade: 4, valor: 1088 });
    expect(resumo.carencia).toEqual({ quantidade: 1, valor: 197 });
  });

  it('lista vazia: tudo zerado', () => {
    const resumo = resumirVencimentos(agruparVencimentos([], AGORA));
    expect(resumo.seteDias).toEqual({ quantidade: 0, valor: 0 });
    expect(resumo.ateTrintaDias).toEqual({ quantidade: 0, valor: 0 });
    expect(resumo.carencia).toEqual({ quantidade: 0, valor: 0 });
  });

  it('não soma centavos quebrados', () => {
    const resumo = resumirVencimentos(agruparVencimentos([
      vencimento({ dias: 2, valor_renovacao: 0.1 }), vencimento({ dias: 3, assinatura_id: 'x', valor_renovacao: 0.2 }),
    ], AGORA));
    expect(resumo.seteDias.valor).toBe(0.3);
  });
});

describe('pagamentos recebidos', () => {
  const lista = [
    pagamento({ id: 'dez-1', decidido_em: '2026-12-22T17:05:00Z', valor: 1970, periodo: 'anual' }),
    pagamento({ id: 'dez-2', decidido_em: '2026-12-05T14:10:00Z', valor: 347 }),
    pagamento({ id: 'nov-1', decidido_em: '2026-11-29T19:48:00Z', valor: 197 }),
    pagamento({ id: 'nov-2', decidido_em: '2026-11-12T15:12:00Z', valor: 347, status: 'recusado', motivo_recusa: 'Não achei o Pix.' }),
    pagamento({ id: 'out-1', decidido_em: '2026-10-03T12:00:00Z', valor: 544 }),
  ];

  it('conta e filtra por situação', () => {
    expect(contarPagamentos(lista)).toEqual({ confirmados: 4, recusados: 1, todos: 5 });
    expect(filtrarPagamentos(lista, 'confirmados').map((p) => p.id)).toEqual(['dez-1', 'dez-2', 'nov-1', 'out-1']);
    expect(filtrarPagamentos(lista, 'recusados').map((p) => p.id)).toEqual(['nov-2']);
    expect(filtrarPagamentos(lista, 'todos')).toHaveLength(5);
  });

  it('agrupa por mês, do mais novo ao mais antigo, e soma só os confirmados', () => {
    const meses = agruparPagamentosPorMes(lista);
    expect(meses.map((m) => m.mes)).toEqual(['2026-12', '2026-11', '2026-10']);
    expect(meses.map((m) => m.titulo)).toEqual(['Dezembro de 2026', 'Novembro de 2026', 'Outubro de 2026']);
    expect(meses.map((m) => m.totalConfirmado)).toEqual([2317, 197, 544]);
    expect(meses[1].pagamentos.map((p) => p.id)).toEqual(['nov-1', 'nov-2']);
  });

  it('dentro do mês, o pagamento mais novo vem primeiro, mesmo se a lista vier fora de ordem', () => {
    const meses = agruparPagamentosPorMes([lista[1], lista[0]]);
    expect(meses[0].pagamentos.map((p) => p.id)).toEqual(['dez-1', 'dez-2']);
  });

  it('resume o mês atual e o anterior, só com confirmados, e o anual entra inteiro', () => {
    const resumo = resumirMes(lista, AGORA);
    expect(resumo).toMatchObject({ mes: '2026-12', nome: 'dezembro', total: 2317, quantidade: 2, nomeDoMesAnterior: 'novembro', totalDoMesAnterior: 197 });
  });

  it('mês sem nada: zero', () => {
    const resumo = resumirMes([], AGORA);
    expect(resumo).toMatchObject({ total: 0, quantidade: 0, totalDoMesAnterior: 0 });
  });

  it('série de 6 meses: o atual destacado, os vazios com altura zero e o maior com 100%', () => {
    const serie = serieRecebidoPorMes(lista, AGORA);
    expect(serie.map((b) => b.mes)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    expect(serie.map((b) => b.rotulo)).toEqual(['jul', 'ago', 'set', 'out', 'nov', 'dez']);
    expect(serie.map((b) => b.total)).toEqual([0, 0, 0, 544, 197, 2317]);
    expect(serie.map((b) => b.atual)).toEqual([false, false, false, false, false, true]);
    expect(serie[5].altura).toBe(100);
    expect(serie[0].altura).toBe(0);
    expect(serie[4].altura).toBeGreaterThan(4 - 1e-9);
    expect(serie[3].altura).toBeGreaterThan(serie[4].altura);
  });

  it('série sem pagamentos: todas as barras zeradas, sem dividir por zero', () => {
    const serie = serieRecebidoPorMes([], AGORA);
    expect(serie.every((b) => b.altura === 0 && b.total === 0)).toBe(true);
  });

  it('um valor muito pequeno ainda aparece com altura mínima', () => {
    const serie = serieRecebidoPorMes([
      pagamento({ id: 'a', decidido_em: '2026-12-02T15:00:00Z', valor: 10000 }),
      pagamento({ id: 'b', decidido_em: '2026-11-02T15:00:00Z', valor: 1 }),
    ], AGORA);
    expect(serie[4].altura).toBe(4);
  });

  it('o gráfico atravessa a virada de ano', () => {
    const serie = serieRecebidoPorMes([], new Date('2027-02-10T15:00:00Z'));
    expect(serie.map((b) => b.mes)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02']);
  });
});

describe('coluna "Plano até" da lista de profissionais', () => {
  const plano = (parcial: { status_assinatura?: string; origem?: string | null; dias?: number | null }) => ({
    status_assinatura: parcial.status_assinatura ?? 'ativa',
    origem: parcial.origem === undefined ? 'pix_manual' : parcial.origem,
    data_fim: parcial.dias === null || parcial.dias === undefined ? null : emDias(parcial.dias).toISOString(),
  });

  it('pago por Pix e longe de vencer: mostra a data e quantos dias faltam, sem entrar em "Vencendo"', () => {
    const r = planoAteDoProfissional(plano({ dias: 200 }), AGORA);
    expect(r).toMatchObject({ principal: '11/07/2027', detalhe: 'em 200 dias', tom: 'neutro', vencendo: false });
  });

  it('vence em até 7 dias: aviso em âmbar e entra em "Vencendo"', () => {
    const r = planoAteDoProfissional(plano({ dias: 3 }), AGORA);
    expect(r).toMatchObject({ principal: '26/12/2026', detalhe: 'vence em 3 dias', tom: 'aviso', vencendo: true });
  });

  it('vence entre 8 e 30 dias: neutro, mas entra em "Vencendo"', () => {
    const r = planoAteDoProfissional(plano({ dias: 20 }), AGORA);
    expect(r).toMatchObject({ detalhe: 'em 20 dias', tom: 'neutro', vencendo: true });
  });

  it('na carência: vermelho, com o último dia de acesso, e entra em "Vencendo"', () => {
    const r = planoAteDoProfissional(plano({ dias: -2 }), AGORA);
    expect(r).toMatchObject({ principal: 'venceu 21/12', detalhe: 'na carência, acesso até 24/12', tom: 'perigo', vencendo: true });
  });

  it('venceu além da carência: já voltou para a base grátis e não entra em "Vencendo"', () => {
    const r = planoAteDoProfissional(plano({ dias: -10 }), AGORA);
    expect(r).toMatchObject({ detalhe: 'voltou para a base grátis', vencendo: false });
  });

  it('teste: continua dizendo quando expira, e nunca entra em "Vencendo"', () => {
    expect(planoAteDoProfissional(plano({ status_assinatura: 'trial', origem: 'trial_signup', dias: 6 }), AGORA))
      .toMatchObject({ principal: 'expira em 6 dias', detalhe: 'teste', vencendo: false });
    expect(planoAteDoProfissional(plano({ status_assinatura: 'trial', origem: 'trial_signup', dias: -2 }), AGORA))
      .toMatchObject({ principal: 'expirou há 2 dias', vencendo: false });
  });

  it('cortesia e fundador sem data de fim: "sem data de fim"', () => {
    expect(planoAteDoProfissional(plano({ origem: 'cortesia', dias: null }), AGORA)).toMatchObject({ principal: 'sem data de fim', vencendo: false });
    expect(planoAteDoProfissional(plano({ origem: 'fundador', dias: null }), AGORA)).toMatchObject({ principal: 'sem data de fim', vencendo: false });
  });

  it('cortesia com data de fim vencendo em 3 dias não entra em "Vencendo" (só o Pix tem carência e renovação)', () => {
    const r = planoAteDoProfissional(plano({ origem: 'cortesia', dias: 3 }), AGORA);
    expect(r.vencendo).toBe(false);
    expect(r.principal).toBe('26/12/2026');
  });

  it('sem assinatura: traço', () => {
    expect(planoAteDoProfissional({ status_assinatura: 'sem assinatura', origem: null, data_fim: null }, AGORA)).toMatchObject({ principal: '—', vencendo: false });
  });
});
