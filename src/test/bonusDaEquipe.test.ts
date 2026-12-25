import { describe, it, expect } from 'vitest';
import {
  cenariosDeCusto, custoEstimadoDoMes, estaAbrindoParaTodos, estaFechandoNoPiloto, estaLigandoAgora, iniciaisNoPiloto, nomeNoPiloto,
  textoDoPilotoDesde, filtrarTrocas, formatarReaisCurto, ganhoDoClienteFiel, itemEmBranco, itemParaEnvio,
  lerNumero, programaMudou, programaParaEnvio, rascunhoDoItem, rascunhoDoPrograma, textoDeQuemEntregou, textoDoErroDaEquipe,
  textoDoItemNaTroca, textoDoLimiteDoItem, textoDoPedidoEm, textoDoPrazoDaTroca, textoDosMaisEntregues, validarAjuste, validarItem,
  validarPrograma, valorDoAjuste,
  type ItemDoCatalogo, type ProgramaDeBonus, type TrocaParaEntregar,
} from '@/lib/bonusDaEquipe';

function programa(extra: Partial<ProgramaDeBonus> = {}): ProgramaDeBonus {
  return {
    id: 'p1', ativo: false, desde: null, validade_meses: 12, teto_mensal: 200, desconto_maximo_pct: 10, pedido_validade_dias: 7, valor_do_bonus: 0.2,
    v_carimbo: 5, v_mes_completo: 20, v_mes_sem_faltar: 15, v_pagamento: 5, max_pagamentos_mes: 8,
    v_nivel_bronze: 50, v_nivel_prata: 100, v_nivel_ouro: 200, v_nivel_platina: 300, v_nivel_diamante: 500, meta: 6, ...extra,
  };
}

function item(extra: Partial<ItemDoCatalogo> = {}): ItemDoCatalogo {
  return {
    id: 'i1', nome: 'Café', descricao: null, tipo: 'brinde', custo: 30, desconto_pct: null, quem_entrega: 'Recepção', limite_qtd: null, limite_periodo: null,
    ativo: true, ordem: 1, ...extra,
  };
}

function troca(extra: Partial<TrocaParaEntregar> = {}): TrocaParaEntregar {
  return {
    id: 't1', paciente_id: 'c1', paciente_nome: 'ANA MOURA', profissional_nome: 'Rodrigo Alves', item_nome: 'Café', item_tipo: 'brinde', desconto_pct: null,
    quem_entrega: 'Recepção', custo: 30, codigo: 'K7P2', pedido_em: '2026-12-23T12:12:00', valido_ate: '2026-12-30', ...extra,
  };
}

describe('prazo e data do pedido', () => {
  it('o prazo do código em palavras', () => {
    expect(textoDoPrazoDaTroca('2026-12-30', '2026-12-23')).toBe('vale até 30/12');
    expect(textoDoPrazoDaTroca('2026-12-24', '2026-12-23')).toBe('vale até amanhã');
    expect(textoDoPrazoDaTroca('2026-12-23', '2026-12-23')).toBe('vale só hoje');
    expect(textoDoPrazoDaTroca('2026-12-22', '2026-12-23')).toBe('vencido');
  });

  it('o horário do pedido: hoje, ontem ou a data', () => {
    const agora = new Date(2026, 11, 23, 15, 0);
    expect(textoDoPedidoEm('2026-12-23T09:12:00', agora)).toBe('hoje 09:12');
    expect(textoDoPedidoEm('2026-12-22T18:40:00', agora)).toBe('ontem 18:40');
    expect(textoDoPedidoEm('2026-12-10T18:40:00', agora)).toBe('10/12');
    expect(textoDoPedidoEm('lixo', agora)).toBe('');
  });
});

describe('textos da lista de trocas', () => {
  it('desconto mostra a porcentagem; os outros dizem quem entrega', () => {
    expect(textoDoItemNaTroca({ item_tipo: 'desconto', desconto_pct: 10, quem_entrega: 'Profissional' })).toBe('10% na próxima cobrança');
    expect(textoDoItemNaTroca({ item_tipo: 'brinde', desconto_pct: null, quem_entrega: 'Recepção' })).toBe('entrega: recepção');
  });

  it('quem entregou, com a recepção identificada', () => {
    expect(textoDeQuemEntregou({ resolvido_por: 'Ana Souza', papel: 'recepcao' })).toBe('entregue por Ana Souza (recepção)');
    expect(textoDeQuemEntregou({ resolvido_por: 'Rodrigo Alves', papel: 'profissional' })).toBe('entregue por Rodrigo Alves');
    expect(textoDeQuemEntregou({ resolvido_por: null, papel: null })).toBe('entregue pela equipe');
  });

  it('os itens mais entregues do mês', () => {
    expect(textoDosMaisEntregues({ Café: 9, 'Desconto de 10%': 6, 'Aula de pilates': 3, Outro: 1 })).toBe('9 Café · 6 Desconto de 10% · 3 Aula de pilates');
    expect(textoDosMaisEntregues({})).toBe('nenhuma entrega neste mês');
  });

  it('a busca acha por nome, código ou item, sem acento nem maiúscula', () => {
    const lista = [troca(), troca({ id: 't2', paciente_nome: 'JOSÉ PIRES', codigo: 'M3Q9', item_nome: 'Aula de pilates' })];
    expect(filtrarTrocas(lista, '').length).toBe(2);
    expect(filtrarTrocas(lista, 'jose').map(t => t.id)).toEqual(['t2']);
    expect(filtrarTrocas(lista, 'k7p2').map(t => t.id)).toEqual(['t1']);
    expect(filtrarTrocas(lista, 'PILATES').map(t => t.id)).toEqual(['t2']);
    expect(filtrarTrocas(lista, 'zzz')).toEqual([]);
  });
});

describe('dinheiro', () => {
  it('reais sem centavos quando é inteiro', () => {
    expect(formatarReaisCurto(410)).toMatch(/^R\$\s410$/);
    expect(formatarReaisCurto(0.2)).toMatch(/^R\$\s0,20$/);
  });

  it('custo do mês é bônus entregues vezes o valor; sem valor (não é o dono) não há custo', () => {
    expect(custoEstimadoDoMes({ bonus_entregues_no_mes: 2050, valor_do_bonus: 0.2 })).toBeCloseTo(410, 5);
    expect(custoEstimadoDoMes({ bonus_entregues_no_mes: 2050, valor_do_bonus: null })).toBeNull();
  });
});

describe('mensagens de erro da equipe', () => {
  it('traduz o código da regra', () => {
    expect(textoDoErroDaEquipe('so_o_dono_do_programa')).toContain('administrador');
    expect(textoDoErroDaEquipe('motivo_obrigatorio')).toContain('motivo');
    expect(textoDoErroDaEquipe('desconto_acima_do_maximo')).toContain('máximo');
    expect(textoDoErroDaEquipe('troca_ja_resolvida')).toContain('já foi resolvida');
    expect(textoDoErroDaEquipe('pedido_vencido')).toContain('venceu');
    expect(textoDoErroDaEquipe('???')).toContain('Nada foi alterado');
  });
});

describe('formulário das regras', () => {
  it('lê número com vírgula ou ponto e recusa o resto', () => {
    expect(lerNumero('12')).toBe(12);
    expect(lerNumero(' 0,20 ', true)).toBeCloseTo(0.2);
    expect(Number.isNaN(lerNumero('0,5'))).toBe(true);
    expect(Number.isNaN(lerNumero(''))).toBe(true);
    expect(Number.isNaN(lerNumero('abc'))).toBe(true);
    expect(Number.isNaN(lerNumero('-3'))).toBe(true);
    expect(Number.isNaN(lerNumero('1e3'))).toBe(true);
  });

  it('o rascunho nasce igual ao programa e não conta como alterado', () => {
    const p = programa();
    const r = rascunhoDoPrograma(p);
    expect(r.valor_do_bonus).toBe('0,2');
    expect(r.v_carimbo).toBe('5');
    expect(programaMudou(p, r)).toBe(false);
    expect(programaMudou(p, { ...r, v_carimbo: '6' })).toBe(true);
    expect(programaMudou(p, { ...r, ativo: true })).toBe(true);
  });

  it('confere cada campo na faixa que o banco aceita', () => {
    const r = rascunhoDoPrograma(programa());
    expect(validarPrograma(r)).toEqual({});
    const erros = validarPrograma({ ...r, validade_meses: '0', teto_mensal: '10001', desconto_maximo_pct: '101', pedido_validade_dias: '61', valor_do_bonus: '1001', v_nivel_ouro: '5001', v_carimbo: '', max_pagamentos_mes: 'x' });
    expect(Object.keys(erros).sort()).toEqual(['desconto_maximo_pct', 'max_pagamentos_mes', 'pedido_validade_dias', 'teto_mensal', 'v_carimbo', 'v_nivel_ouro', 'validade_meses', 'valor_do_bonus']);
    expect(erros.validade_meses).toContain('Validade dos bônus');
  });

  it('zero é aceito: desliga aquela forma de ganhar', () => {
    expect(validarPrograma({ ...rascunhoDoPrograma(programa()), v_pagamento: '0', max_pagamentos_mes: '0' })).toEqual({});
  });

  it('o que vai para o servidor são números, e o valor do bônus mantém os centavos', () => {
    const envio = programaParaEnvio({ ...rascunhoDoPrograma(programa()), valor_do_bonus: '0,35', v_carimbo: '7', ativo: true });
    expect(envio.v_carimbo).toBe(7);
    expect(envio.valor_do_bonus).toBeCloseTo(0.35);
    expect(envio.ativo).toBe(true);
    expect(envio.convite_quando).toBe('atendida');
    expect(Object.entries(envio).every(([campo, v]) => typeof v === 'number' || typeof v === 'boolean' || campo === 'convite_quando')).toBe(true);
  });

  it('ligar o programa que estava desligado pede confirmação; salvar com ele já ligado, não', () => {
    const desligado = programa();
    expect(estaLigandoAgora(desligado, { ...rascunhoDoPrograma(desligado), ativo: true })).toBe(true);
    expect(estaLigandoAgora(desligado, rascunhoDoPrograma(desligado))).toBe(false);
    const ligado = programa({ ativo: true, desde: '2026-12-23' });
    expect(estaLigandoAgora(ligado, rascunhoDoPrograma(ligado))).toBe(false);
  });
});

describe('formulário do item', () => {
  it('item em branco é inválido e diz o que falta', () => {
    const erros = validarItem(itemEmBranco(), 10);
    expect(Object.keys(erros).sort()).toEqual(['custo', 'nome']);
  });

  it('desconto precisa de porcentagem e respeita o máximo das regras gerais', () => {
    const base = { ...itemEmBranco(), nome: 'Desconto', custo: '100', tipo: 'desconto' as const };
    expect(validarItem(base, 10).desconto_pct).toContain('porcentagem');
    expect(validarItem({ ...base, desconto_pct: '15' }, 10).desconto_pct).toContain('10%');
    expect(validarItem({ ...base, desconto_pct: '10' }, 10)).toEqual({});
  });

  it('limite precisa de quantidade e período juntos', () => {
    const base = { ...itemEmBranco(), nome: 'Café', custo: '30' };
    expect(validarItem({ ...base, limite_qtd: '1' }, 10).limite_periodo).toBeTruthy();
    expect(validarItem({ ...base, limite_periodo: 'mes' }, 10).limite_qtd).toBeTruthy();
    expect(validarItem({ ...base, limite_qtd: '1', limite_periodo: 'mes' }, 10)).toEqual({});
  });

  it('nome, quem entrega e descrição respeitam os tamanhos do banco', () => {
    const base = { ...itemEmBranco(), nome: 'Café', custo: '30' };
    expect(validarItem({ ...base, nome: 'a'.repeat(61) }, 10).nome).toBeTruthy();
    expect(validarItem({ ...base, quem_entrega: 'a'.repeat(31) }, 10).quem_entrega).toBeTruthy();
    expect(validarItem({ ...base, descricao: 'a'.repeat(121) }, 10).descricao).toBeTruthy();
    expect(validarItem({ ...base, custo: '100001' }, 10).custo).toBeTruthy();
  });

  it('o envio limpa o que não vale para o tipo e junta o limite', () => {
    const envio = itemParaEnvio({ ...itemEmBranco(), nome: '  Café ', custo: '30', desconto_pct: '99', descricao: ' ', limite_qtd: '1', limite_periodo: 'mes' });
    expect(envio).toEqual({
      nome: 'Café', descricao: null, tipo: 'brinde', custo: 30, desconto_pct: null, quem_entrega: 'Recepção', limite_qtd: 1, limite_periodo: 'mes', ativo: true,
    });
  });

  it('editar leva o id e devolve o limite como estava', () => {
    const r = rascunhoDoItem(item({ id: 'i9', tipo: 'desconto', desconto_pct: 10, limite_qtd: 1, limite_periodo: 'trimestre' }));
    expect(itemParaEnvio(r)).toMatchObject({ id: 'i9', tipo: 'desconto', desconto_pct: 10, limite_qtd: 1, limite_periodo: 'trimestre' });
    expect(textoDoLimiteDoItem({ limite_qtd: 1, limite_periodo: 'trimestre' })).toBe('1 por trimestre');
    expect(textoDoLimiteDoItem({ limite_qtd: null, limite_periodo: null })).toBe('sem limite');
  });
});

describe('contas de custo', () => {
  it('cliente muito fiel com os valores de exemplo ganha 85 bônus por mês', () => {
    expect(ganhoDoClienteFiel(programa())).toBe(6 * 5 + 20 + 15 + 4 * 5);
  });

  it('o teto mensal limita o ganho', () => {
    expect(ganhoDoClienteFiel(programa({ teto_mensal: 60 }))).toBe(60);
  });

  it('pagamentos contam só até o máximo por mês', () => {
    expect(ganhoDoClienteFiel(programa({ max_pagamentos_mes: 2 }))).toBe(6 * 5 + 20 + 15 + 2 * 5);
  });

  it('cenários: ganho do mês em bônus e reais, e meses até o item mais caro ativo', () => {
    const itens = [item(), item({ id: 'i2', nome: 'Aula de pilates', custo: 400 }), item({ id: 'i3', nome: 'Musculação', custo: 600, ativo: false })];
    const cenarios = cenariosDeCusto(programa(), itens);
    expect(cenarios).toHaveLength(2);
    expect(cenarios[0].principal).toBe('85 bônus');
    expect(cenarios[0].secundario).toMatch(/R\$\s17/);
    expect(cenarios[1]).toMatchObject({ titulo: 'Tempo para aula de pilates', principal: '~5 meses', secundario: '400 bônus' });
  });

  it('sem item ativo ou sem ganho, só o primeiro cenário', () => {
    expect(cenariosDeCusto(programa(), [item({ ativo: false })])).toHaveLength(1);
    expect(cenariosDeCusto(programa({ v_carimbo: 0, v_mes_completo: 0, v_mes_sem_faltar: 0, v_pagamento: 0 }), [item()])).toHaveLength(1);
  });
});

describe('ajuste manual', () => {
  it('pede quantidade de 1 a 5.000 e motivo de 5 a 200 letras', () => {
    expect(validarAjuste('50', 'Corrigir sessão que não contou')).toEqual({});
    expect(validarAjuste('', 'Corrigir sessão').valor).toBeTruthy();
    expect(validarAjuste('0', 'Corrigir sessão').valor).toBeTruthy();
    expect(validarAjuste('5001', 'Corrigir sessão').valor).toBeTruthy();
    expect(validarAjuste('10', 'curto').motivo).toBeUndefined();
    expect(validarAjuste('10', 'ruim').motivo).toBeTruthy();
    expect(validarAjuste('10', '   ').motivo).toBeTruthy();
    expect(validarAjuste('10', 'a'.repeat(201)).motivo).toBeTruthy();
  });

  it('tirar bônus vira número negativo', () => {
    expect(valorDoAjuste('mais', '30')).toBe(30);
    expect(valorDoAjuste('menos', '30')).toBe(-30);
  });
});

describe('Piloto do bônus: o que o formulário envia e quando pede confirmação', () => {
  it('programa sem piloto: o rascunho nasce com piloto desligado e o envio leva os dois campos', () => {
    const r = rascunhoDoPrograma(programa());
    expect(r.so_piloto).toBe(false);
    const envio = programaParaEnvio(r);
    expect(envio.so_piloto).toBe(false);
    expect(envio.convites_ativo).toBe(false);
  });

  it('servidor antigo, sem o campo do piloto, vale como "todos os clientes"', () => {
    const antigo = programa();
    expect('so_piloto' in antigo).toBe(false);
    expect(rascunhoDoPrograma(antigo).so_piloto).toBe(false);
    expect(programaMudou(antigo, rascunhoDoPrograma(antigo))).toBe(false);
  });

  it('com piloto, o envio nunca leva convites ligados, mesmo que o rascunho tenha sobrado ligado', () => {
    const r = { ...rascunhoDoPrograma(programa({ convites_ativo: true })), so_piloto: true };
    expect(r.convites_ativo).toBe(true);
    expect(programaParaEnvio(r)).toMatchObject({ so_piloto: true, convites_ativo: false });
  });

  it('sem piloto, os convites seguem o que o administrador escolheu', () => {
    expect(programaParaEnvio(rascunhoDoPrograma(programa({ convites_ativo: true }))).convites_ativo).toBe(true);
  });

  it('mudar só a chave do piloto conta como alteração a salvar', () => {
    const p = programa();
    expect(programaMudou(p, { ...rascunhoDoPrograma(p), so_piloto: true })).toBe(true);
  });

  it('passar para o piloto só pede confirmação com o programa já valendo para todos', () => {
    const valendo = programa({ ativo: true, desde: '2026-12-23' });
    expect(estaFechandoNoPiloto(valendo, { ...rascunhoDoPrograma(valendo), so_piloto: true })).toBe(true);
    expect(estaFechandoNoPiloto(valendo, rascunhoDoPrograma(valendo))).toBe(false);
    const desligado = programa();
    expect(estaFechandoNoPiloto(desligado, { ...rascunhoDoPrograma(desligado), so_piloto: true })).toBe(false);
    const jaPiloto = programa({ ativo: true, desde: '2026-12-23', so_piloto: true });
    expect(estaFechandoNoPiloto(jaPiloto, rascunhoDoPrograma(jaPiloto))).toBe(false);
  });

  it('abrir para todos pede confirmação só quando estava em piloto', () => {
    const emPiloto = programa({ ativo: true, desde: '2026-12-23', so_piloto: true });
    expect(estaAbrindoParaTodos(emPiloto, { ...rascunhoDoPrograma(emPiloto), so_piloto: false })).toBe(true);
    expect(estaAbrindoParaTodos(emPiloto, rascunhoDoPrograma(emPiloto))).toBe(false);
    const paraTodos = programa({ ativo: true, desde: '2026-12-23' });
    expect(estaAbrindoParaTodos(paraTodos, rascunhoDoPrograma(paraTodos))).toBe(false);
  });

  it('nome, iniciais e etiqueta do piloto', () => {
    expect(nomeNoPiloto({ nome: 'CLARA', sobrenome: 'ROCHA' })).toBe('CLARA ROCHA');
    expect(nomeNoPiloto({ nome: 'CLARA', sobrenome: null })).toBe('CLARA');
    expect(iniciaisNoPiloto({ nome: 'clara', sobrenome: 'rocha' })).toBe('CR');
    expect(iniciaisNoPiloto({ nome: 'Clara', sobrenome: null })).toBe('C');
    expect(iniciaisNoPiloto({ nome: '', sobrenome: null })).toBe('?');
    expect(textoDoPilotoDesde('2026-12-26')).toBe('No piloto desde 26/12');
    expect(textoDoPilotoDesde(null)).toBe('No piloto');
  });

  it('as recusas do servidor sobre o piloto viram frases na língua do administrador', () => {
    expect(textoDoErroDaEquipe('troca_pendente')).toMatch(/pedido de troca esperando/);
    expect(textoDoErroDaEquipe('convites_so_sem_piloto')).toMatch(/convites ficam desligados/);
    expect(textoDoErroDaEquipe('cliente_fora_da_equipe')).toMatch(/não é da sua equipe/);
    expect(textoDoErroDaEquipe('nao_esta_no_piloto')).toMatch(/já não está no piloto/);
  });
});
