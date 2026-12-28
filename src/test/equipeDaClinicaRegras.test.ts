import { describe, expect, it } from 'vitest';
import {
  alertasDaEquipe, etiquetasDaPessoa, faltaAlgumPasso, iniciaisDaPessoa, lembreteDeHorarios, nomeDaPessoa, ocupacaoDaAgenda,
  ordenarPorRecebido, partesDoRecebido, passosDaPessoa, percentualDeFaltas, perfilDaPessoa, primeiroNomeDaPessoa, recebidoDaPessoa,
  somarValores, textoDeEntrada, textoDoTermoDaPessoa, ticketMedio, totaisDaEquipe, variacaoDoNumero,
} from '@/lib/equipeDaClinica/regras';
import { ADMIN, MARINA, PAULO, pessoa, resumoDoTermo } from './helpers/equipeDaClinicaFixture';

describe('somas em reais', () => {
  it('soma em centavos, para 0,10 + 0,20 fechar em 0,30', () => {
    expect(somarValores([0.1, 0.2])).toBe(0.3);
    expect(somarValores([10.1, 20.2, null, undefined])).toBe(30.3);
    expect(somarValores([])).toBe(0);
    expect(somarValores([Number.NaN, 5])).toBe(5);
  });

  it('o arredondamento em centavos tira a sobra do ponto flutuante (0,57 + 0,29 fecha em 0,86)', () => {
    expect(0.57 * 100 + 0.29 * 100).not.toBe(86);
    expect(somarValores([0.57, 0.29])).toBe(0.86);
    expect(recebidoDaPessoa(pessoa({ vendas_valor: 0.57, sessoes_valor: 0.29 }))).toBe(0.86);
  });

  it('o recebido da pessoa é venda confirmada + sessão cobrada na hora', () => {
    expect(recebidoDaPessoa(pessoa())).toBe(5320);
    expect(recebidoDaPessoa(pessoa({ vendas_valor: 0.1, sessoes_valor: 0.2 }))).toBe(0.3);
  });

  it('ticket médio é o recebido dividido pelas cobranças feitas, sem o que ainda é a receber', () => {
    expect(ticketMedio({ vendas_qtd: 12, vendas_valor: 3540, sessoes_qtd: 38, sessoes_valor: 1780 })).toBe(106.4);
    expect(ticketMedio({ vendas_qtd: 3, vendas_valor: 100, sessoes_qtd: 0, sessoes_valor: 0 })).toBe(33.33);
    expect(ticketMedio({ vendas_qtd: 0, vendas_valor: 0, sessoes_qtd: 0, sessoes_valor: 0 })).toBeNull();
  });
});

describe('faltas, ocupação e variação', () => {
  it('faltas são contadas sobre o que já devia ter acontecido (feitas + faltas)', () => {
    expect(percentualDeFaltas(80, 8)).toBe(9);
    expect(percentualDeFaltas(10, 0)).toBe(0);
    expect(percentualDeFaltas(0, 3)).toBe(100);
    expect(percentualDeFaltas(0, 0)).toBeNull();
  });

  it('agenda ocupada nos próximos 7 dias', () => {
    expect(ocupacaoDaAgenda(21, 14)).toBe(60);
    expect(ocupacaoDaAgenda(10, 0)).toBe(100);
    expect(ocupacaoDaAgenda(0, 0)).toBeNull();
  });

  it('variação em relação ao período de antes: sobe, desce, igual, ou nada para comparar', () => {
    expect(variacaoDoNumero(109, 100)).toEqual({ texto: '+9%', tom: 'sobe' });
    expect(variacaoDoNumero(95, 100)).toEqual({ texto: '−5%', tom: 'desce' });
    expect(variacaoDoNumero(100, 100)).toEqual({ texto: 'igual', tom: 'igual' });
    expect(variacaoDoNumero(50, 0)).toBeNull();
  });
});

describe('totais da equipe', () => {
  const duas = [
    pessoa({ user_id: MARINA }),
    pessoa({ user_id: PAULO, nome: 'Paulo Lima', feitas: 20, faltas: 2, avaliacoes: 1, clientes_novos: 3, vendas_valor: 100.1, sessoes_valor: 200.2, a_receber: 50 }),
  ];

  it('soma o que a equipe recebeu, as consultas, as faltas, os novos e as avaliações', () => {
    const t = totaisDaEquipe(duas);
    expect(t.recebido).toBe(5320 + 300.3);
    expect(t.aReceber).toBe(200);
    expect(t.feitas).toBe(100);
    expect(t.faltas).toBe(10);
    expect(t.pctFaltas).toBe(9);
    expect(t.novos).toBe(10);
    expect(t.avaliacoes).toBe(7);
  });

  it('os próximos 7 dias só entram quando a tela pediu', () => {
    expect(totaisDaEquipe(duas).proximos7).toBeNull();
    const comAgenda = totaisDaEquipe([
      pessoa({ proximos7: { marcadas: 21, livres: 14 } }),
      pessoa({ user_id: PAULO, proximos7: { marcadas: 5, livres: 20 } }),
    ]);
    expect(comAgenda.proximos7).toEqual({ marcadas: 26, livres: 34 });
  });

  it('sem ninguém, tudo zero e faltas sem porcentagem', () => {
    const t = totaisDaEquipe([]);
    expect(t.recebido).toBe(0);
    expect(t.pctFaltas).toBeNull();
    expect(t.proximos7).toBeNull();
  });
});

describe('ordem e partes do recebido', () => {
  it('quem recebeu mais vem primeiro; empate fica na ordem do servidor, com mais consultas na frente', () => {
    const a = pessoa({ user_id: 'a', vendas_valor: 100, sessoes_valor: 0, feitas: 5 });
    const b = pessoa({ user_id: 'b', vendas_valor: 300, sessoes_valor: 0, feitas: 1 });
    const c = pessoa({ user_id: 'c', vendas_valor: 300, sessoes_valor: 0, feitas: 9 });
    const d = pessoa({ user_id: 'd', vendas_valor: 300, sessoes_valor: 0, feitas: 9 });
    expect(ordenarPorRecebido([a, b, c, d]).map((p) => p.user_id)).toEqual(['c', 'd', 'b', 'a']);
  });

  it('as partes são números inteiros que sempre fecham 100', () => {
    const tres = ['x', 'y', 'z'].map((id) => pessoa({ user_id: id, vendas_valor: 100, sessoes_valor: 0 }));
    expect(partesDoRecebido(tres)).toEqual({ x: 34, y: 33, z: 33 });
    const sete = Array.from({ length: 7 }, (_, i) => pessoa({ user_id: `p${i}`, vendas_valor: 1, sessoes_valor: 0 }));
    const partes = Object.values(partesDoRecebido(sete));
    expect(partes.reduce((t, n) => t + n, 0)).toBe(100);
    expect(Math.max(...partes) - Math.min(...partes)).toBe(1);
  });

  it('metade e metade, e um só com tudo', () => {
    const dois = [pessoa({ user_id: 'x', vendas_valor: 500, sessoes_valor: 0 }), pessoa({ user_id: 'y', vendas_valor: 250, sessoes_valor: 250 })];
    expect(partesDoRecebido(dois)).toEqual({ x: 50, y: 50 });
    expect(partesDoRecebido([pessoa({ user_id: 'x' })])).toEqual({ x: 100 });
  });

  it('sem nada recebido, todo mundo fica com 0 (nada de dividir por zero)', () => {
    const zerados = [pessoa({ user_id: 'x', vendas_valor: 0, sessoes_valor: 0 }), pessoa({ user_id: 'y', vendas_valor: 0, sessoes_valor: 0 })];
    expect(partesDoRecebido(zerados)).toEqual({ x: 0, y: 0 });
  });

  it('uma parte pequena não vira zero por arredondamento: o resto vai para quem tem a maior sobra', () => {
    const lista = [
      pessoa({ user_id: 'x', vendas_valor: 9999, sessoes_valor: 0 }),
      pessoa({ user_id: 'y', vendas_valor: 1, sessoes_valor: 0 }),
    ];
    const partes = partesDoRecebido(lista);
    expect(partes.x + partes.y).toBe(100);
    expect(partes.y).toBe(0);
  });
});

describe('nomes', () => {
  it('nome, primeiro nome, iniciais e perfil', () => {
    expect(nomeDaPessoa(pessoa())).toBe('Marina Souza');
    expect(nomeDaPessoa(pessoa({ nome: null }))).toBe('Profissional sem nome');
    expect(nomeDaPessoa(pessoa({ nome: '   ' }))).toBe('Profissional sem nome');
    expect(primeiroNomeDaPessoa('Marina Souza')).toBe('Marina');
    expect(primeiroNomeDaPessoa(null)).toBe('');
    expect(iniciaisDaPessoa('Marina Souza')).toBe('MS');
    expect(iniciaisDaPessoa('Ana Maria Costa')).toBe('AC');
    expect(iniciaisDaPessoa('Paulo')).toBe('P');
    expect(iniciaisDaPessoa(null)).toBe('?');
    expect(perfilDaPessoa('fisioterapeuta')).toBe('Fisioterapeuta');
    expect(perfilDaPessoa('medico')).toBe('Médico(a)');
    expect(perfilDaPessoa('algo_novo')).toBe('algo_novo');
    expect(perfilDaPessoa(null)).toBeNull();
  });
});

describe('etiquetas de cada pessoa', () => {
  const ids = (p: ReturnType<typeof pessoa>) => etiquetasDaPessoa(p).map((e) => e.id);

  it('profissional em dia mostra só faltas e o combinado', () => {
    expect(ids(pessoa())).toEqual(['faltas', 'combinado']);
    expect(etiquetasDaPessoa(pessoa()).find((e) => e.id === 'faltas')?.texto).toBe('9% de faltas');
    expect(etiquetasDaPessoa(pessoa()).find((e) => e.id === 'combinado')?.texto).toBe('Sem combinado de pagamento');
  });

  it('quem acabou de entrar mostra os pontos a resolver', () => {
    const nova = pessoa({
      entrou_ha_dias: 0, tem_horarios: false, verificado: false, feitas: 0, faltas: 0, clientes_ativos: 0, clientes_com_termo: 0,
    });
    expect(ids(nova)).toEqual(['entrou', 'sem-horarios', 'sem-verificar', 'combinado']);
    expect(etiquetasDaPessoa(nova)[0].texto).toBe('Entrou hoje');
  });

  it('sem registro profissional preenchido, não fala em verificar', () => {
    expect(ids(pessoa({ registro_preenchido: false, verificado: false }))).toContain('sem-registro');
    expect(ids(pessoa({ registro_preenchido: false, verificado: false }))).not.toContain('sem-verificar');
  });

  it('faltas a partir de 20% ficam em aviso; abaixo, só informação', () => {
    expect(etiquetasDaPessoa(pessoa({ feitas: 40, faltas: 10 })).find((e) => e.id === 'faltas')?.tom).toBe('aviso');
    expect(etiquetasDaPessoa(pessoa({ feitas: 80, faltas: 8 })).find((e) => e.id === 'faltas')?.tom).toBe('neutro');
  });

  it('horários livres, um horário livre e agenda cheia', () => {
    const livres = etiquetasDaPessoa(pessoa({ proximos7: { marcadas: 21, livres: 14 } })).find((e) => e.id === 'livres');
    expect(livres).toMatchObject({ texto: '14 horários livres', tom: 'ok' });
    expect(etiquetasDaPessoa(pessoa({ proximos7: { marcadas: 21, livres: 1 } })).find((e) => e.id === 'livres')?.texto).toBe('1 horário livre');
    expect(ids(pessoa({ proximos7: { marcadas: 30, livres: 0 } }))).toContain('agenda-cheia');
    expect(ids(pessoa({ tem_horarios: false, proximos7: { marcadas: 3, livres: 0 } }))).not.toContain('agenda-cheia');
    expect(ids(pessoa({ proximos7: null }))).not.toContain('livres');
  });

  it('termo novo: quantos clientes aceitaram', () => {
    const e = etiquetasDaPessoa(pessoa({ clientes_ativos: 284, clientes_com_termo: 2 })).find((x) => x.id === 'termo');
    expect(e).toMatchObject({ texto: 'Termo novo: 2 de 284 clientes aceitaram', tom: 'aviso' });
    expect(textoDoTermoDaPessoa(0, 1)).toBe('Termo novo: 0 de 1 cliente aceitou');
    expect(ids(pessoa({ clientes_ativos: 10, clientes_com_termo: 10 }))).not.toContain('termo');
  });

  it('administrador não tem combinado de pagamento nem "entrou há"', () => {
    const dono = pessoa({ user_id: ADMIN, papel: 'dono', entrou_ha_dias: null });
    expect(ids(dono)).not.toContain('combinado');
    expect(ids(dono)).not.toContain('entrou');
  });

  it('o combinado definido aparece na etiqueta', () => {
    const p = pessoa({ combinado: { modelo: 'aluguel', percentual_profissional: null, aluguel_mensal: 1500, meta_indicacoes: null, observacao: null, atualizado_em: null } });
    expect(etiquetasDaPessoa(p).find((e) => e.id === 'combinado')?.texto).toMatch(/^Aluguel: R\$\s1\.500,00 por mês$/);
  });

  it('"entrou há" aparece até 7 dias depois da entrada e some no 8º dia', () => {
    expect(etiquetasDaPessoa(pessoa({ entrou_ha_dias: 7 })).find((e) => e.id === 'entrou')?.texto).toBe('Entrou há 7 dias');
    expect(ids(pessoa({ entrou_ha_dias: 8 }))).not.toContain('entrou');
    expect(ids(pessoa({ entrou_ha_dias: null }))).not.toContain('entrou');
  });

  it('texto de quando entrou', () => {
    expect(textoDeEntrada(0)).toBe('Entrou hoje');
    expect(textoDeEntrada(1)).toBe('Entrou há 1 dia');
    expect(textoDeEntrada(5)).toBe('Entrou há 5 dias');
  });
});

describe('"Precisa da sua atenção"', () => {
  it('tudo em dia e sem termo pendente: nenhum aviso', () => {
    expect(alertasDaEquipe([pessoa()], resumoDoTermo({ faltam: 0 }))).toEqual([]);
    expect(alertasDaEquipe([pessoa()], null)).toEqual([]);
  });

  it('profissional sem horários: um aviso com "Ver"', () => {
    const a = alertasDaEquipe([pessoa({ user_id: PAULO, nome: 'Paulo Lima', tem_horarios: false })], null);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ id: `sem-horarios-${PAULO}`, acao: 'ver_pessoa', rotuloDaAcao: 'Ver', userId: PAULO });
    expect(a[0].texto).toBe('Paulo Lima ainda não configurou os horários de atendimento. Enquanto isso, não dá para marcar consulta com essa pessoa.');
  });

  it('o próprio administrador sem horários recebe o aviso na segunda pessoa, com atalho para configurar', () => {
    const a = alertasDaEquipe([pessoa({ user_id: ADMIN, papel: 'dono', tem_horarios: false })], null);
    expect(a[0]).toMatchObject({ acao: 'abrir_horarios', rotuloDaAcao: 'Configurar' });
    expect(a[0].texto.startsWith('Você ainda não configurou')).toBe(true);
  });

  it('até três pessoas sem horários têm um aviso cada uma; só a partir de quatro vira um aviso só', () => {
    const tres = Array.from({ length: 3 }, (_, i) => pessoa({ user_id: `p${i}`, nome: `Pessoa ${i}`, tem_horarios: false }));
    expect(alertasDaEquipe(tres, null).map((x) => x.id)).toEqual(['sem-horarios-p0', 'sem-horarios-p1', 'sem-horarios-p2']);
  });

  it('muita gente sem horários vira um aviso só', () => {
    const quatro = Array.from({ length: 4 }, (_, i) => pessoa({ user_id: `p${i}`, tem_horarios: false }));
    const a = alertasDaEquipe(quatro, null);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ id: 'sem-horarios', acao: null });
    expect(a[0].texto.startsWith('4 pessoas ainda não configuraram')).toBe(true);
  });

  it('consultas de dias anteriores sem baixa', () => {
    const a = alertasDaEquipe([pessoa({ sem_baixa: 3 })], null);
    expect(a[0].texto).toBe('Marina Souza tem 3 consultas de dias anteriores sem baixa (feita ou falta). Os números ficam menores até a baixa ser dada.');
    expect(alertasDaEquipe([pessoa({ sem_baixa: 1 })], null)[0].texto).toContain('tem 1 consulta de dias');
    const dono = alertasDaEquipe([pessoa({ user_id: ADMIN, papel: 'dono', sem_baixa: 2 })], null);
    expect(dono[0].texto.startsWith('Você tem 2 consultas')).toBe(true);
  });

  it('sem baixa: no máximo três avisos, para os primeiros da lista', () => {
    const cinco = Array.from({ length: 5 }, (_, i) => pessoa({ user_id: `p${i}`, nome: `Pessoa ${i}`, sem_baixa: i + 1 }));
    expect(alertasDaEquipe(cinco, null).map((x) => x.id)).toEqual(['sem-baixa-p0', 'sem-baixa-p1', 'sem-baixa-p2']);
  });

  it('clientes sem o termo novo levam ao pedido de aceite', () => {
    const a = alertasDaEquipe([pessoa()], resumoDoTermo({ faltam: 345 }));
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ id: 'termo', acao: 'pedir_aceite', rotuloDaAcao: 'Pedir o aceite' });
    expect(a[0].texto).toBe('345 clientes ainda não aceitaram o termo novo. Sem o aceite, não dá para passar o cliente para outro profissional.');
    expect(alertasDaEquipe([pessoa()], resumoDoTermo({ faltam: 1 }))[0].texto.startsWith('1 cliente ainda não aceitou')).toBe(true);
  });

  it('não usa a palavra "clínica" como destino dos dados do cliente', () => {
    const todos = alertasDaEquipe([pessoa({ tem_horarios: false, sem_baixa: 2 })], resumoDoTermo()).map((x) => x.texto).join(' ');
    expect(todos).not.toMatch(/para a clínica/i);
  });
});

describe('primeiros passos de quem entrou', () => {
  const nova = { papel: 'profissional' as const, tem_horarios: false, registro_preenchido: true, verificado: false, clientes_ativos: 0 };

  it('profissional novo: convite e registro feitos; horários, verificação e clientes por fazer', () => {
    const passos = passosDaPessoa(nova, 'Hoje, 28/12', 73);
    expect(passos.map((p) => [p.id, p.feito])).toEqual([
      ['convite', true], ['registro', true], ['horarios', false], ['verificado', false], ['clientes', false],
    ]);
    expect(passos[0].detalhe).toBe('Hoje, 28/12');
    expect(passos[2].detalhe).toContain('Configurações › Agenda › Horários por Dia');
    expect(passos[3].detalhe).toContain('dono do My Health ID');
    expect(passos[4].detalhe).toBe('O cliente só pode passar para essa pessoa depois de aceitar o termo atual. Hoje, 73 clientes já aceitaram e podem ser passados.');
    expect(faltaAlgumPasso(passos)).toBe(true);
  });

  it('um só cliente que já aceitou fica no singular; ninguém aceitou não cita número', () => {
    expect(passosDaPessoa(nova, null, 1)[4].detalhe).toContain('Hoje, 1 cliente já aceitou e pode ser passado.');
    expect(passosDaPessoa(nova, null, 0)[4].detalhe).toBe('O cliente só pode passar para essa pessoa depois de aceitar o termo atual.');
    expect(passosDaPessoa(nova, null, null)[4].detalhe).toBe('O cliente só pode passar para essa pessoa depois de aceitar o termo atual.');
  });

  it('com tudo feito, o bloco pode sumir', () => {
    const feito = passosDaPessoa({ ...nova, tem_horarios: true, verificado: true, clientes_ativos: 4 }, null, null);
    expect(feito.every((p) => p.feito)).toBe(true);
    expect(faltaAlgumPasso(feito)).toBe(false);
  });

  it('o administrador só tem os passos do seu cadastro', () => {
    const passos = passosDaPessoa({ ...nova, papel: 'dono' }, null, null);
    expect(passos.map((p) => p.id)).toEqual(['registro', 'horarios']);
  });

  it('lembrete de horários chama a pessoa pelo primeiro nome', () => {
    expect(lembreteDeHorarios('Paulo Lima')).toBe(
      'Olá, Paulo! Para aparecer na agenda da clínica, falta configurar os seus horários de atendimento em Configurações › Agenda › Horários por Dia. Depois disso, a equipe já consegue marcar consultas com você.',
    );
    expect(lembreteDeHorarios(null).startsWith('Olá! Para aparecer')).toBe(true);
  });
});
