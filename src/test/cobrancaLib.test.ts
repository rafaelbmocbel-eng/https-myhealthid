import { describe, expect, it } from 'vitest';
import {
  avisoDoPacote, cartaoDoAviso, contarPorTipo, erroDaCobranca, filtrarAvisos, formularioInicial, iniciaisDoItem,
  lerValor, linkDoWhatsapp, mensagemDeRenovacao, montarArgumentos, pacoteAcabando, primeiroNome, resumoDosAvisos,
  textoDoValor, type FormularioDaCobranca, type ItemDoAviso,
} from '@/lib/cobranca';

const AG = 'a1000000-0000-4000-8000-000000000001';

function form(parte: Partial<FormularioDaCobranca>): FormularioDaCobranca {
  return { ...formularioInicial(null), ...parte };
}

function item(parte: Partial<ItemDoAviso>): ItemDoAviso {
  return {
    tipo: 'acabando', paciente_id: 'p1', nome: 'Marcos', sobrenome: 'Teixeira', telefone: '(31) 99999-1234',
    profissional_id: 'u1', profissional_nome: 'Dra. Beatriz Lima', alvo: 'alvo-1', pacote_nome: 'Pacote de 10 sessões',
    restantes: 1, total: 10, valido_ate: '2027-03-30', agendamento_id: null, sessao_em: null, tipo_atendimento: null,
    ultima_sessao: '2026-12-20', proxima_sessao: '2026-12-27T12:00:00.000Z', pediu_renovacao_em: null,
    ...parte,
  };
}

describe('lerValor', () => {
  it.each([
    ['180', 180], ['180,50', 180.5], ['1.600,00', 1600], ['1600.5', 1600.5], ['R$ 1.600', 1600], ['  95 ', 95],
  ])('lê "%s" como %s', (texto, esperado) => {
    expect(lerValor(texto)).toBe(esperado);
  });

  it.each(['', '   ', 'abc', '12abc', '1,2,3', '-5'])('recusa "%s"', (texto) => {
    expect(lerValor(texto)).toBeNull();
  });

  it('devolve null para vazio e nulo', () => {
    expect(lerValor(null)).toBeNull();
    expect(lerValor(undefined)).toBeNull();
  });
});

describe('textoDoValor', () => {
  it('mostra com vírgula e duas casas', () => {
    expect(textoDoValor(1600)).toBe('1600,00');
    expect(textoDoValor(180.5)).toBe('180,50');
    expect(textoDoValor(null)).toBe('');
  });
});

describe('formularioInicial', () => {
  it('usa os valores padrão do profissional', () => {
    const f = formularioInicial({ valor_sessao: 180, pacote_sessoes: 8, valor_pacote: 1400 });
    expect(f.valor).toBe('180,00');
    expect(f.sessoes).toBe('8');
    expect(f.valorDoPacote).toBe('1400,00');
    expect(f.forma).toBe('pix');
  });
  it('sem valores salvos, começa com 10 sessões e campos vazios', () => {
    const f = formularioInicial(null);
    expect(f.valor).toBe('');
    expect(f.sessoes).toBe('10');
    expect(f.valorDoPacote).toBe('');
  });
});

describe('montarArgumentos', () => {
  it('pede para escolher quando nada foi escolhido', () => {
    const r = montarArgumentos(AG, form({ modo: null }));
    expect(r).toEqual({ ok: false, erro: 'Escolha como foi a cobrança.' });
  });

  it('sessão avulsa leva valor, forma e o pedido de guardar o padrão', () => {
    const r = montarArgumentos(AG, form({ modo: 'avulsa', valor: '180,00', forma: 'dinheiro', guardarComoPadrao: false }));
    expect(r).toEqual({
      ok: true,
      args: { p_agendamento: AG, p_modo: 'avulsa', p_valor: 180, p_forma: 'dinheiro', p_detalhe: null, p_sessoes: null, p_salvar_padrao: false },
    });
  });

  it('avulsa sem valor, com zero ou com valor absurdo é recusada', () => {
    expect(montarArgumentos(AG, form({ modo: 'avulsa', valor: '' })).ok).toBe(false);
    expect(montarArgumentos(AG, form({ modo: 'avulsa', valor: '0' })).ok).toBe(false);
    expect(montarArgumentos(AG, form({ modo: 'avulsa', valor: '100001' })).ok).toBe(false);
    expect(montarArgumentos(AG, form({ modo: 'avulsa', valor: '100000' })).ok).toBe(true);
  });

  it('pacote leva sessões e valor do pacote', () => {
    const r = montarArgumentos(AG, form({ modo: 'pacote', sessoes: '10', valorDoPacote: '1.600,00', forma: 'cartao' }));
    expect(r).toEqual({
      ok: true,
      args: { p_agendamento: AG, p_modo: 'pacote', p_valor: 1600, p_forma: 'cartao', p_detalhe: null, p_sessoes: 10, p_salvar_padrao: true },
    });
  });

  it('pacote com sessões inválidas ou sem valor é recusado', () => {
    expect(montarArgumentos(AG, form({ modo: 'pacote', sessoes: '0', valorDoPacote: '100' })).ok).toBe(false);
    expect(montarArgumentos(AG, form({ modo: 'pacote', sessoes: '201', valorDoPacote: '100' })).ok).toBe(false);
    expect(montarArgumentos(AG, form({ modo: 'pacote', sessoes: '', valorDoPacote: '100' })).ok).toBe(false);
    expect(montarArgumentos(AG, form({ modo: 'pacote', sessoes: '10', valorDoPacote: '' })).ok).toBe(false);
  });

  it('convênio aceita sem nome do plano e corta o nome em 80 letras; nunca guarda padrão', () => {
    const vazio = montarArgumentos(AG, form({ modo: 'convenio', plano: '  ' }));
    expect(vazio).toMatchObject({ ok: true, args: { p_modo: 'convenio', p_detalhe: null, p_salvar_padrao: false } });
    const longo = montarArgumentos(AG, form({ modo: 'convenio', plano: 'x'.repeat(120) }));
    expect(longo.ok && longo.args.p_detalhe?.length).toBe(80);
  });

  it('sem cobrança exige o motivo', () => {
    expect(montarArgumentos(AG, form({ modo: 'sem_cobranca', motivo: null })).ok).toBe(false);
    expect(montarArgumentos(AG, form({ modo: 'sem_cobranca', motivo: 'cortesia' }))).toMatchObject({
      ok: true, args: { p_modo: 'sem_cobranca', p_detalhe: 'cortesia', p_valor: null, p_forma: null, p_salvar_padrao: false },
    });
  });
});

describe('erroDaCobranca', () => {
  it('traduz os erros do servidor', () => {
    expect(erroDaCobranca('ja_tem_pacote_ativo')).toMatch(/pacote com sessões/);
    expect(erroDaCobranca('ja_registrada')).toMatch(/já tem cobrança/);
    expect(erroDaCobranca('sessao_nao_concluida')).toMatch(/concluída/);
    expect(erroDaCobranca('sessao_de_outro_profissional')).toMatch(/não tem acesso/);
    expect(erroDaCobranca('algo estranho')).toMatch(/Não consegui registrar/);
    expect(erroDaCobranca(null)).toMatch(/Não consegui registrar/);
  });
});

describe('mensagem e link do WhatsApp', () => {
  it('primeiro nome com a inicial maiúscula', () => {
    expect(primeiroNome('MARCOS TEIXEIRA')).toBe('Marcos');
    expect(primeiroNome('  ana moura ')).toBe('Ana');
    expect(primeiroNome(null)).toBe('');
  });

  it('mensagem de renovação no singular e no plural', () => {
    expect(mensagemDeRenovacao({ cliente: 'Marcos Teixeira', restantes: 1 })).toBe(
      'Oi, Marcos! Seu pacote está nas últimas sessões (resta 1). Quer renovar para continuar sem pausa? Posso reservar já os próximos horários.',
    );
    expect(mensagemDeRenovacao({ cliente: 'Lúcia Fontes', restantes: 2 })).toContain('(restam 2)');
  });

  it('mensagem para pacote vencido fala do saldo', () => {
    expect(mensagemDeRenovacao({ cliente: 'Clara Rocha', restantes: 3, vencido: true })).toContain('ainda sobraram 3 sessões');
    expect(mensagemDeRenovacao({ cliente: 'Clara Rocha', restantes: 1, vencido: true })).toContain('ainda sobrou 1 sessão');
  });

  it('sem nome, a mensagem não quebra', () => {
    expect(mensagemDeRenovacao({ cliente: null, restantes: 1 }).startsWith('Oi! ')).toBe(true);
  });

  it('link do WhatsApp põe o 55 e codifica o texto', () => {
    expect(linkDoWhatsapp('(31) 99999-1234', 'Oi, tudo bem?')).toBe('https://wa.me/5531999991234?text=Oi%2C%20tudo%20bem%3F');
    expect(linkDoWhatsapp('+55 31 3333-1234', 'x')).toBe('https://wa.me/553133331234?text=x');
  });

  it('telefone que não serve não gera link', () => {
    expect(linkDoWhatsapp('', 'x')).toBeNull();
    expect(linkDoWhatsapp(null, 'x')).toBeNull();
    expect(linkDoWhatsapp('12345', 'x')).toBeNull();
    expect(linkDoWhatsapp('999991234', 'x')).toBeNull();
  });
});

describe('lista de avisos', () => {
  const itens = [
    item({ tipo: 'acabando', alvo: 'a' }),
    item({ tipo: 'acabando', alvo: 'b' }),
    item({ tipo: 'acabando', alvo: 'c' }),
    item({ tipo: 'vencido', alvo: 'd', restantes: 3 }),
    item({ tipo: 'sem_cobranca', alvo: 'e' }),
    item({ tipo: 'sem_cobranca', alvo: 'f' }),
    item({ tipo: 'sem_cobranca', alvo: 'g' }),
  ];

  it('conta por tipo e filtra', () => {
    expect(contarPorTipo(itens)).toEqual({ acabando: 3, vencido: 1, sem_cobranca: 3 });
    expect(filtrarAvisos(itens, 'todos')).toHaveLength(7);
    expect(filtrarAvisos(itens, 'vencido')).toHaveLength(1);
    expect(filtrarAvisos(itens, 'sem_cobranca').map(i => i.alvo)).toEqual(['e', 'f', 'g']);
  });

  it('o cabeçalho diz o que há, com singular e plural', () => {
    expect(resumoDosAvisos(itens)).toBe('3 pacotes acabando, 1 vencido e 3 sessões sem cobrança registrada');
    expect(resumoDosAvisos([item({ tipo: 'acabando' })])).toBe('1 pacote acabando');
    expect(resumoDosAvisos([item({ tipo: 'vencido' }), item({ tipo: 'sem_cobranca' })])).toBe('1 vencido e 1 sessão sem cobrança registrada');
    expect(resumoDosAvisos([])).toBe('Nenhum pacote acabando e nenhuma sessão sem cobrança');
  });

  it('iniciais do cliente', () => {
    expect(iniciaisDoItem({ nome: 'marcos', sobrenome: 'Teixeira' })).toBe('MT');
    expect(iniciaisDoItem({ nome: null, sobrenome: null })).toBe('?');
  });
});

describe('cartaoDoAviso', () => {
  it('pacote acabando: chip com o saldo, próxima e última sessão, validade e profissional da clínica', () => {
    const c = cartaoDoAviso(item({}), true);
    expect(c.chip).toBe('Resta 1 de 10');
    expect(c.titulo).toBe('Boa hora para oferecer a renovação');
    expect(c.texto).toContain('Próxima sessão marcada para');
    expect(c.texto).toContain('Última sessão em 20/12.');
    expect(c.texto).toContain('O pacote vale até 30/03/2027.');
    expect(c.tags).toEqual(['Dra. Beatriz Lima', 'Pacote de 10 sessões']);
    expect(c.acao).toBe('renovar');
    expect(c.rotuloDaAcao).toBe('Oferecer renovação');
  });

  it('o nome do profissional só aparece na visão da clínica', () => {
    expect(cartaoDoAviso(item({}), false).tags).toEqual(['Pacote de 10 sessões']);
  });

  it('sem sessão marcada, o texto avisa', () => {
    expect(cartaoDoAviso(item({ proxima_sessao: null }), false).texto).toContain('Sem sessão marcada depois da última.');
  });

  it('quando o cliente pediu renovação pelo app, o cartão diz isso', () => {
    const c = cartaoDoAviso(item({ pediu_renovacao_em: '2026-12-22T15:00:00.000Z' }), false);
    expect(c.titulo).toBe('O cliente pediu para renovar');
    expect(c.tags.some(t => t.startsWith('Pediu renovação em'))).toBe(true);
  });

  it('pacote vencido: título com o saldo e botão "Falar com o cliente"', () => {
    const c = cartaoDoAviso(item({ tipo: 'vencido', restantes: 3, valido_ate: '2026-11-30', ultima_sessao: '2026-11-28', proxima_sessao: null }), true);
    expect(c.chip).toBe('Pacote vencido');
    expect(c.titulo).toBe('Sobraram 3 sessões que o cliente já pagou');
    expect(c.texto).toContain('O pacote venceu em 30/11 e a última sessão foi em 28/11.');
    expect(c.tags).toContain('Sem sessão marcada');
    expect(c.acao).toBe('falar');
    expect(cartaoDoAviso(item({ tipo: 'vencido', restantes: 1 }), false).titulo).toBe('Sobrou 1 sessão que o cliente já pagou');
  });

  it('sessão sem cobrança: botão "Registrar cobrança"', () => {
    const c = cartaoDoAviso(item({ tipo: 'sem_cobranca', restantes: null, total: null, pacote_nome: null, sessao_em: '2026-12-22T12:00:00.000Z', tipo_atendimento: 'retorno' }), true);
    expect(c.chip).toBe('Sessão sem cobrança');
    expect(c.titulo).toMatch(/^Atendida em \d{2}\/\d{2} sem pacote, venda ou convênio$/);
    expect(c.acao).toBe('registrar');
    expect(c.rotuloDaAcao).toBe('Registrar cobrança');
    expect(c.tags.some(t => t.startsWith('Retorno · '))).toBe(true);
  });

  it('a chave do cartão não repete entre tipos', () => {
    expect(cartaoDoAviso(item({ tipo: 'acabando', alvo: 'x' }), false).chave).toBe('acabando:x');
    expect(cartaoDoAviso(item({ tipo: 'sem_cobranca', alvo: 'x' }), false).chave).toBe('sem_cobranca:x');
  });
});

describe('pacote na hora de concluir', () => {
  it('acabando até 2 sessões', () => {
    expect(pacoteAcabando({ restantes: 3 })).toBe(false);
    expect(pacoteAcabando({ restantes: 2 })).toBe(true);
    expect(pacoteAcabando({ restantes: 0 })).toBe(true);
    expect(pacoteAcabando(null)).toBe(false);
  });
  it('texto do saldo', () => {
    expect(avisoDoPacote({ restantes: 7, total: 10 })).toBe('Resta 7 de 10 no pacote.');
    expect(avisoDoPacote({ restantes: 0, total: 10 })).toBe('Última sessão do pacote usada (10 de 10).');
  });
});
