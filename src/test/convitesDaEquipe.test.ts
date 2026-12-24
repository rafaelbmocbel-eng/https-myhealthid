import { describe, expect, it } from 'vitest';
import {
  CONVITES_VISIVEIS, aindaAguardando, contaDoCustoPorCliente, dataCurtaDoConvite, dataCurtaDoPrazo, detalheDeIndicadoPor, iniciaisDoNome,
  nomeNaLinha, podeCancelarConvite, situacaoDoConvite, textoDeComoEntrou, textoDeIndicadoPor, textoDoBonusDoConvite, textoDoConvidou,
  textoDoRodapeDosConvites, validarCancelamento, validarIndicacao, type ClienteDaBusca, type ConviteDaEquipe,
} from '@/lib/convitesDaEquipe';
import { cenariosDeConvites, contaDosConvites, textoDoErroDaEquipe } from '@/lib/bonusDaEquipe';

function convite(extra: Partial<ConviteDaEquipe> = {}): ConviteDaEquipe {
  return {
    id: 'c1', convidador_id: 'a', convidador_nome: 'Helena Prado', convidado_id: 'b', convidado_nome: 'Paula Nunes', tipo: 'amigo', origem: 'link',
    situacao: 'aguardando', criado_em: '2026-12-14T15:00:00Z', valido_ate: '2027-02-12', primeira_sessao_em: null, concluido_em: null,
    valor_convidador: null, valor_convidado: null, registrado_por_nome: null, motivo: null, ...extra,
  };
}

const NOVO: ClienteDaBusca = { id: 'n', nome: 'Camila Duarte', profissional_nome: 'Rodrigo Alves' };
const QUEM: ClienteDaBusca = { id: 'q', nome: 'Sérgio Lopes', profissional_nome: null };

describe('datas e nomes na linha do convite', () => {
  it('a data de entrada usa o horário de Brasília, mesmo perto da meia-noite em UTC', () => {
    expect(dataCurtaDoConvite('2026-12-14T15:00:00Z')).toBe('14/12');
    expect(dataCurtaDoConvite('2026-12-15T02:30:00Z')).toBe('14/12');
    expect(dataCurtaDoConvite('lixo')).toBe('');
  });

  it('a data do prazo não passa por fuso', () => {
    expect(dataCurtaDoPrazo('2027-02-12')).toBe('12/02');
    expect(dataCurtaDoPrazo('2027-02-12T00:00:00+00:00')).toBe('12/02');
    expect(dataCurtaDoPrazo('')).toBe('');
  });

  it('nome sem permissão aparece como cliente de outro profissional; iniciais pegam primeiro e último nome', () => {
    expect(nomeNaLinha(null)).toBe('Cliente de outro profissional');
    expect(nomeNaLinha('  ')).toBe('Cliente de outro profissional');
    expect(nomeNaLinha('Helena Prado')).toBe('Helena Prado');
    expect(iniciaisDoNome('helena maria prado')).toBe('HP');
    expect(iniciaisDoNome('Clara')).toBe('C');
    expect(iniciaisDoNome(null)).toBe('?');
  });
});

describe('situação, origem e bônus de cada convite', () => {
  it('cada situação tem o texto e a cor que a equipe entende de relance', () => {
    expect(situacaoDoConvite(convite({ situacao: 'concluido' }))).toEqual({ texto: '1ª sessão feita', tom: 'bom' });
    expect(situacaoDoConvite(convite({ situacao: 'em_fila' }))).toEqual({ texto: '1ª sessão feita · bônus no mês seguinte', tom: 'info' });
    expect(situacaoDoConvite(convite({ situacao: 'aguardando' }))).toEqual({ texto: 'aguardando · vale até 12/02', tom: 'atencao' });
    expect(situacaoDoConvite(convite({ situacao: 'vencido' }))).toEqual({ texto: 'venceu em 12/02', tom: 'neutro' });
    expect(situacaoDoConvite(convite({ situacao: 'cancelado' }))).toEqual({ texto: 'cancelado', tom: 'neutro' });
  });

  it('só convite que ainda espera pode ser cancelado', () => {
    expect(podeCancelarConvite({ situacao: 'aguardando' })).toBe(true);
    expect(podeCancelarConvite({ situacao: 'em_fila' })).toBe(true);
    for (const s of ['concluido', 'vencido', 'cancelado'] as const) expect(podeCancelarConvite({ situacao: s })).toBe(false);
  });

  it('diz se o convite veio pelo link ou foi registrado pela equipe, e por quem', () => {
    expect(textoDeComoEntrou({ origem: 'link', registrado_por_nome: null })).toBe('link');
    expect(textoDeComoEntrou({ origem: 'equipe', registrado_por_nome: 'Ana Souza' })).toBe('registrado pela equipe (Ana Souza)');
    expect(textoDeComoEntrou({ origem: 'equipe', registrado_por_nome: null })).toBe('registrado pela equipe');
  });

  it('o bônus mostra o que cada lado recebeu; sem pagamento, um traço', () => {
    expect(textoDoBonusDoConvite({ valor_convidador: 100, valor_convidado: 50 })).toBe('+100 e +50');
    expect(textoDoBonusDoConvite({ valor_convidador: 1000, valor_convidado: null })).toBe('+1.000');
    expect(textoDoBonusDoConvite({ valor_convidador: null, valor_convidado: null })).toBe('—');
    expect(textoDoBonusDoConvite({ valor_convidador: 0, valor_convidado: 0 })).toBe('—');
  });

  it('conta quem ainda espera a 1ª sessão (aguardando ou na fila do mês seguinte)', () => {
    expect(aindaAguardando([{ situacao: 'aguardando' }, { situacao: 'em_fila' }, { situacao: 'concluido' }, { situacao: 'vencido' }])).toBe(2);
    expect(aindaAguardando([])).toBe(0);
  });

  it('o rodapé diz quantos convites aparecem de quantos', () => {
    expect(textoDoRodapeDosConvites(0, 0)).toBe('Nenhum convite ainda');
    expect(textoDoRodapeDosConvites(CONVITES_VISIVEIS, 9)).toBe('Mostrando 5 de 9 convites');
    expect(textoDoRodapeDosConvites(9, 9)).toBe('9 convites');
    expect(textoDoRodapeDosConvites(1, 1)).toBe('1 convite');
  });
});

describe('custo por cliente novo', () => {
  it('desmonta o custo em bônus por cliente e valor do bônus', () => {
    const conta = contaDoCustoPorCliente({ criados_no_mes: 9, primeiras_sessoes_no_mes: 6, bonus_pagos_no_mes: 900, custo_por_cliente_novo: 30 });
    expect(conta?.bonusPorCliente).toBe(150);
    expect(conta?.valorDoBonus).toBeCloseTo(0.2);
  });

  it('sem pagamento no mês, sem custo ou sem permissão, não há conta para mostrar', () => {
    expect(contaDoCustoPorCliente({ criados_no_mes: 2, primeiras_sessoes_no_mes: 0, bonus_pagos_no_mes: 0, custo_por_cliente_novo: null })).toBeNull();
    expect(contaDoCustoPorCliente({ criados_no_mes: 2, primeiras_sessoes_no_mes: 2, bonus_pagos_no_mes: 0, custo_por_cliente_novo: 0 })).toBeNull();
    expect(contaDoCustoPorCliente({ criados_no_mes: 2, primeiras_sessoes_no_mes: 2, bonus_pagos_no_mes: null, custo_por_cliente_novo: null })).toBeNull();
  });
});

describe('gaveta do cartão', () => {
  it('"indicado por" diz como entrou e até quando vale', () => {
    expect(textoDeIndicadoPor({ tipo: 'amigo', origem: 'link' })).toBe('(amigo, pelo link)');
    expect(textoDeIndicadoPor({ tipo: 'familiar', origem: 'equipe' })).toBe('(familiar, registrado pela equipe)');
    expect(detalheDeIndicadoPor({ situacao: 'aguardando', valido_ate: '2027-02-12' }, '14/12')).toBe('Entrou em 14/12 · falta a 1ª sessão · vale até 12/02');
    expect(detalheDeIndicadoPor({ situacao: 'concluido', valido_ate: '2027-02-12' }, null)).toBe('1ª sessão feita');
    expect(detalheDeIndicadoPor({ situacao: 'em_fila', valido_ate: '2027-02-12' }, null)).toBe('1ª sessão feita · bônus no mês seguinte');
    expect(detalheDeIndicadoPor({ situacao: 'vencido', valido_ate: '2027-02-12' }, null)).toBe('venceu em 12/02');
  });

  it('"convidou" resume quantos vieram, fizeram a 1ª sessão e aguardam', () => {
    expect(textoDoConvidou({ total: 0, feitas: 0, aguardando: 0 })).toBe('ainda não convidou ninguém');
    expect(textoDoConvidou({ total: 2, feitas: 1, aguardando: 1 })).toBe('convidou 2, 1 com a 1ª sessão feita, 1 aguardando');
    expect(textoDoConvidou({ total: 5, feitas: 3, aguardando: 2 })).toBe('convidou 5, 3 com a 1ª sessão feita, 2 aguardando');
  });
});

describe('registrar quem indicou', () => {
  it('pede os dois clientes e o motivo de 3 a 120 letras', () => {
    expect(Object.keys(validarIndicacao(null, null, '')).sort()).toEqual(['convidado', 'convidador', 'motivo']);
    expect(validarIndicacao(NOVO, QUEM, 'Disse na recepção que veio pelo Sérgio')).toEqual({});
    expect(validarIndicacao(NOVO, QUEM, 'ab').motivo).toContain('de 3 a 120 letras');
    expect(validarIndicacao(NOVO, QUEM, 'a'.repeat(121)).motivo).toBeDefined();
    expect(validarIndicacao(NOVO, QUEM, '  abc  ')).toEqual({});
  });

  it('não deixa a mesma pessoa indicar a si mesma', () => {
    expect(validarIndicacao(NOVO, NOVO, 'Motivo qualquer').convidador).toBe('Quem indicou precisa ser outra pessoa.');
  });

  it('cancelar também pede o motivo', () => {
    expect(validarCancelamento('')).toHaveProperty('motivo');
    expect(validarCancelamento('Registro errado')).toEqual({});
  });

  it('os códigos do servidor viram frases que a recepção entende', () => {
    expect(textoDoErroDaEquipe('ja_fez_sessao')).toContain('antes da primeira');
    expect(textoDoErroDaEquipe('ja_convidado')).toContain('já entrou por um convite');
    expect(textoDoErroDaEquipe('convite_ja_resolvido')).toContain('não pode mais ser cancelado');
    expect(textoDoErroDaEquipe('mesma_pessoa')).toContain('pessoas diferentes');
    expect(textoDoErroDaEquipe('algo estranho')).toContain('Nada foi alterado');
  });
});

describe('conta dos convites para o administrador', () => {
  it('usa o mais caro entre amigo e familiar, mais as boas-vindas', () => {
    const conta = contaDosConvites(100, 120, 50, 5);
    expect(conta.doConvidador).toBe(120);
    expect(conta.porConvite).toBe(170);
    expect(conta.piorCasoPorCliente).toBe(850);
  });

  it('com os valores de exemplo, um convite custa 150 bônus e dá R$ 30', () => {
    const cenarios = cenariosDeConvites(contaDosConvites(100, 100, 50, 5), 0.2);
    expect(cenarios.map(c => c.titulo)).toEqual(['Um convite que deu certo', '10 clientes trazem 1 pessoa cada, no mês', 'Pior caso por cliente, por mês']);
    expect(cenarios[0].detalhe).toBe('100 para quem convidou + 50 para o convidado = 150 bônus');
    expect(cenarios[0].principal).toMatch(/R\$\s30/);
    expect(cenarios[1].principal).toMatch(/R\$\s300/);
    expect(cenarios[1].detalhe).toBe('1.500 bônus');
    expect(cenarios[2].principal).toMatch(/R\$\s150/);
    expect(cenarios[2].detalhe).toBe('5 convites premiados × 150 bônus');
  });

  it('um convite por mês fala no singular', () => {
    expect(cenariosDeConvites(contaDosConvites(10, 10, 0, 1), 1)[2].detalhe).toBe('1 convite premiado × 10 bônus');
  });
});
