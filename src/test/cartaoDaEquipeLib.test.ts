import { describe, expect, it } from 'vitest';
import {
  ORDEM_DAS_CLASSIFICACOES, barraDosMeses, batePeloFiltro, beneficiosParaEntregar, contarFiltros, contarPorClassificacao,
  filtrarCartoes, larguraDaBarraDoRanking, maiorDoRanking, maisConstantes, nomeDaClassificacaoDoItem, ordenarCartoes,
  proximoBeneficioDoItem, quaseLa, resumoDosCartoes, textoDaAtualizacao, textoDoBotaoDoCartao, textoDoValorDoRanking,
  textoDosPontos, valorDoRanking, profissionaisDaLista, situacaoDoMes, textoDasSessoesSemCobranca, textoDoBeneficio,
  textoDoPacoteNaLinha, textoDoPacoteNoPerfil, textoDaProximaMarcaDaSequencia, textoDoQueFaltaNoItem, textoDoResumoDoMes,
  textoDoRodapeDosCartoes, textoDoUltimoCarimbo, textoDosDiasQueRestam, textoSecundarioDoRanking, tituloDoBeneficio,
  type BeneficioDaEquipe, type ItemDoCartao, type PacoteDoItem, type PacoteDoPerfil,
} from '@/lib/cartaoDaEquipe';

const SEM_PACOTE: PacoteDoItem = { situacao: 'sem_pacote', restantes: null, total: null, valido_ate: null, sem_cobranca: 0 };

const ESCADA = [
  { chave: 'inicio', pontos: 0 }, { chave: 'bronze', pontos: 1 }, { chave: 'prata', pontos: 10 },
  { chave: 'ouro', pontos: 20 }, { chave: 'platina', pontos: 40 }, { chave: 'diamante', pontos: 60 },
] as const;

/** Os mesmos campos que o servidor devolve para um total de pontos. */
function comPontos(pontos: number): Pick<ItemDoCartao, 'pontos' | 'classificacao' | 'proxima_classificacao' | 'pontos_para_proxima'> {
  const i = ESCADA.reduce((achado, d, n) => (d.pontos <= pontos ? n : achado), 0);
  const proxima = ESCADA[i + 1];
  return {
    pontos, classificacao: ESCADA[i].chave, proxima_classificacao: proxima?.chave ?? null,
    pontos_para_proxima: proxima ? proxima.pontos - pontos : null,
  };
}

function item(parte: Partial<ItemDoCartao> = {}): ItemDoCartao {
  return {
    paciente_id: 'p1', nome: 'Helena', sobrenome: 'Prado', profissional_id: 'u1', profissional_nome: 'Rodrigo Alves',
    sequencia: 4, ...comPontos(10), nivel: 'prata', total: 4, meta: 6, faltam: 2, mes_completo: false, pausado: false, pausado_desde: null,
    situacao: 'andamento', ultimo_carimbo: { data: '2026-12-12', tipo: 'myid' }, pacote: SEM_PACOTE, beneficios_pendentes: [],
    ...parte,
  };
}

const LISTA: ItemDoCartao[] = [
  item({ paciente_id: 'a', nome: 'Helena', sobrenome: 'Prado', nivel: 'prata', beneficios_pendentes: ['relatorio'],
    pacote: { situacao: 'em_dia', restantes: 4, total: 10, valido_ate: '2027-03-30', sem_cobranca: 0 } }),
  item({ paciente_id: 'b', nome: 'Marcos', sobrenome: 'Teixeira', profissional_id: 'u2', profissional_nome: 'Beatriz Lima', nivel: 'ouro', sequencia: 7,
    situacao: 'completo', mes_completo: true, total: 6, faltam: 0, beneficios_pendentes: ['relatorio', 'prioridade'],
    pacote: { situacao: 'acabando', restantes: 1, total: 10, valido_ate: '2027-03-30', sem_cobranca: 0 } }),
  item({ paciente_id: 'c', nome: 'Paula', sobrenome: 'Nunes', nivel: 'bronze', sequencia: 1, situacao: 'risco', total: 1, faltam: 5,
    pacote: { ...SEM_PACOTE, sem_cobranca: 1 } }),
  item({ paciente_id: 'd', nome: 'Clara', sobrenome: 'Rocha', profissional_id: 'u2', profissional_nome: 'Beatriz Lima', nivel: 'platina', sequencia: 10,
    situacao: 'risco', total: 0, faltam: 6, pacote: { situacao: 'vencido', restantes: 3, total: 10, valido_ate: '2026-11-30', sem_cobranca: 0 } }),
  item({ paciente_id: 'e', nome: 'Davi', sobrenome: 'Moreira', nivel: null, sequencia: 0, situacao: 'comecando', total: 2, faltam: 4,
    ultimo_carimbo: { data: '2026-12-09', tipo: 'treino' } }),
  item({ paciente_id: 'f', nome: 'Lúcia', sobrenome: 'Fontes', profissional_id: 'u2', profissional_nome: 'Beatriz Lima', nivel: 'prata', sequencia: 3,
    situacao: 'pausa', pausado: true, pausado_desde: '2026-12-01', pacote: { situacao: 'convenio', restantes: null, total: null, valido_ate: null, sem_cobranca: 0 } }),
];

describe('contagens', () => {
  it('conta quem está em cada classificação; o Início é de quem ainda não tem ponto', () => {
    expect(contarPorClassificacao(COM_PONTOS)).toEqual({ inicio: 0, bronze: 1, prata: 1, ouro: 2, platina: 1, diamante: 1 });
    expect(contarPorClassificacao([item(comPontos(0)), item(comPontos(0)), item(comPontos(1))]))
      .toEqual({ inicio: 2, bronze: 1, prata: 0, ouro: 0, platina: 0, diamante: 0 });
  });

  it('todo cliente cai em exatamente uma classificação (a soma é o total)', () => {
    const soma = Object.values(contarPorClassificacao(COM_PONTOS)).reduce((a, b) => a + b, 0);
    expect(soma).toBe(COM_PONTOS.length);
    expect(ORDEM_DAS_CLASSIFICACOES).toEqual(['inicio', 'bronze', 'prata', 'ouro', 'platina', 'diamante']);
  });

  it('conta cada filtro; "pacote acabando" inclui o pacote vencido', () => {
    expect(contarFiltros(LISTA)).toEqual({ todos: 6, risco: 2, pausa: 1, beneficio: 2, pacote: 2, sem_cobranca: 1 });
  });

  it('lista vazia: tudo zero', () => {
    expect(contarFiltros([])).toEqual({ todos: 0, risco: 0, pausa: 0, beneficio: 0, pacote: 0, sem_cobranca: 0 });
    expect(contarPorClassificacao([]).inicio).toBe(0);
  });
});

describe('filtros', () => {
  it('cada filtro escolhe só o que promete', () => {
    expect(LISTA.filter(i => batePeloFiltro(i, 'risco')).map(i => i.paciente_id)).toEqual(['c', 'd']);
    expect(LISTA.filter(i => batePeloFiltro(i, 'pausa')).map(i => i.paciente_id)).toEqual(['f']);
    expect(LISTA.filter(i => batePeloFiltro(i, 'beneficio')).map(i => i.paciente_id)).toEqual(['a', 'b']);
    expect(LISTA.filter(i => batePeloFiltro(i, 'pacote')).map(i => i.paciente_id)).toEqual(['b', 'd']);
    expect(LISTA.filter(i => batePeloFiltro(i, 'sem_cobranca')).map(i => i.paciente_id)).toEqual(['c']);
  });

  it('o profissional e a busca (sem acento e sem maiúscula) se somam ao filtro', () => {
    const base = { filtro: 'todos' as const, profissionalId: '', busca: '' };
    expect(filtrarCartoes(LISTA, { ...base, profissionalId: 'u2' }).map(i => i.paciente_id)).toEqual(['b', 'd', 'f']);
    expect(filtrarCartoes(LISTA, { ...base, busca: 'lucia' }).map(i => i.paciente_id)).toEqual(['f']);
    expect(filtrarCartoes(LISTA, { ...base, busca: '  PRADO ' }).map(i => i.paciente_id)).toEqual(['a']);
    expect(filtrarCartoes(LISTA, { filtro: 'risco', profissionalId: 'u2', busca: '' }).map(i => i.paciente_id)).toEqual(['d']);
    expect(filtrarCartoes(LISTA, { ...base, busca: 'ninguém' })).toEqual([]);
  });

  it('a lista de profissionais não repete e vem em ordem alfabética', () => {
    expect(profissionaisDaLista(LISTA)).toEqual([{ id: 'u2', nome: 'Beatriz Lima' }, { id: 'u1', nome: 'Rodrigo Alves' }]);
    expect(profissionaisDaLista([item({ profissional_id: null, profissional_nome: null })])).toEqual([]);
  });
});

describe('textos da linha', () => {
  it('a situação do mês traz o que falta, no singular e no plural', () => {
    expect(situacaoDoMes(item({ situacao: 'andamento', faltam: 2 }))).toEqual({ texto: 'Em andamento', tom: 'info', detalhe: 'faltam 2' });
    expect(situacaoDoMes(item({ situacao: 'andamento', faltam: 1 })).detalhe).toBe('falta 1');
    expect(situacaoDoMes(item({ situacao: 'risco', faltam: 5 }))).toEqual({ texto: 'Pode perder a sequência', tom: 'atencao', detalhe: 'faltam 5' });
    expect(situacaoDoMes(item({ situacao: 'comecando', faltam: 4 })).texto).toBe('Começando');
    expect(situacaoDoMes(item({ situacao: 'completo', faltam: 0 }))).toEqual({ texto: 'Mês completo', tom: 'bom', detalhe: null });
    expect(situacaoDoMes(item({ situacao: 'pausa', pausado_desde: '2026-12-01' }))).toEqual({ texto: 'Cartão em pausa', tom: 'neutro', detalhe: 'desde 01/12' });
    expect(situacaoDoMes(item({ situacao: 'pausa', pausado_desde: null })).detalhe).toBeNull();
  });

  it('o último carimbo vem com data e origem', () => {
    expect(textoDoUltimoCarimbo(item({ ultimo_carimbo: { data: '2026-12-12', tipo: 'myid' } }))).toBe('último: 12/12 MyID');
    expect(textoDoUltimoCarimbo(item({ ultimo_carimbo: { data: '2026-11-28', tipo: 'sessao' } }))).toBe('último: 28/11 Sessão');
    expect(textoDoUltimoCarimbo(item({ ultimo_carimbo: null }))).toBe('nenhum carimbo ainda');
  });

  it('o pacote na linha, em cada situação', () => {
    expect(textoDoPacoteNaLinha({ situacao: 'em_dia', restantes: 4, total: 10, valido_ate: '2027-03-30', sem_cobranca: 0 })).toEqual({
      chip: null, tom: 'neutro', barra: { restantes: 4, total: 10 }, detalhe: 'vale até 30/03/2027', semCobranca: null,
    });
    expect(textoDoPacoteNaLinha({ situacao: 'acabando', restantes: 1, total: 10, valido_ate: null, sem_cobranca: 0 })).toMatchObject({
      chip: 'Acabando: resta 1', tom: 'atencao', detalhe: 'oferecer renovação',
    });
    expect(textoDoPacoteNaLinha({ situacao: 'acabando', restantes: 2, total: 10, valido_ate: null, sem_cobranca: 0 }).chip).toBe('Acabando: restam 2');
    expect(textoDoPacoteNaLinha({ situacao: 'vencido', restantes: 3, total: 10, valido_ate: '2026-11-30', sem_cobranca: 0 })).toMatchObject({
      chip: 'Pacote vencido', tom: 'perigo', detalhe: 'venceu em 30/11 e sobravam 3',
    });
    expect(textoDoPacoteNaLinha({ situacao: 'vencido', restantes: 1, total: 10, valido_ate: '2026-11-30', sem_cobranca: 0 }).detalhe).toBe('venceu em 30/11 e sobrava 1');
    expect(textoDoPacoteNaLinha({ ...SEM_PACOTE, situacao: 'convenio' }).chip).toBe('Convênio');
    expect(textoDoPacoteNaLinha({ ...SEM_PACOTE, sem_cobranca: 1 })).toMatchObject({ chip: 'Sem pacote', semCobranca: '1 sessão sem cobrança' });
    expect(textoDasSessoesSemCobranca(3)).toBe('3 sessões sem cobrança');
  });

  it('o rodapé da lista', () => {
    expect(textoDoRodapeDosCartoes(7, 72)).toBe('Mostrando 7 de 72 clientes, dos que têm mais pontos para os que têm menos');
    expect(textoDoRodapeDosCartoes(7, 72, 'meses')).toBe('Mostrando 7 de 72 clientes, dos que têm mais meses seguidos para os que têm menos');
    expect(textoDoRodapeDosCartoes(7, 72, 'carimbos')).toBe('Mostrando 7 de 72 clientes, dos que têm mais carimbos neste mês para os que têm menos');
    expect(textoDoRodapeDosCartoes(7, 72, 'nome')).toBe('Mostrando 7 de 72 clientes, em ordem alfabética');
    expect(textoDoRodapeDosCartoes(1, 1)).toContain('1 de 1 cliente,');
  });
});

describe('benefícios', () => {
  it('um item por cliente e benefício pendente, com os meses seguidos que o benefício pede', () => {
    const lista = beneficiosParaEntregar(LISTA, '2026-12-01', NIVEIS_DA_LISTA);
    expect(lista.map(b => `${b.paciente_id}:${b.chave}`)).toEqual(['a:relatorio', 'b:relatorio', 'b:prioridade']);
    expect(lista[0]).toMatchObject({ titulo: 'Relatório de evolução de dezembro', meses: 3 });
    expect(lista[2]).toMatchObject({ titulo: 'Prioridade para escolher horário', meses: 6 });
  });

  it('benefício desconhecido do servidor é ignorado', () => {
    expect(beneficiosParaEntregar([item({ beneficios_pendentes: ['brinde'] })], '2026-12-01', NIVEIS_DA_LISTA)).toEqual([]);
  });

  it('o título do relatório leva o mês; os outros não', () => {
    expect(tituloDoBeneficio('relatorio', '2026-12-01')).toBe('Relatório de evolução de dezembro');
    expect(tituloDoBeneficio('reavaliacao', '2026-12-01')).toBe('Reavaliação completa incluída');
  });

  const base: BeneficioDaEquipe = {
    chave: 'relatorio', nivel: 'prata', meses: 3, liberado: true, liberado_em: '2026-09-01',
    entregue: false, entregue_em: null, entregue_por: null, ultima_entrega: null,
  };

  const prioridade: BeneficioDaEquipe = { ...base, chave: 'prioridade', nivel: 'ouro', meses: 6 };

  it('liberado e ainda não entregue: oferece marcar', () => {
    expect(textoDoBeneficio(prioridade, '2026-12-01')).toEqual({
      selo: 'Liberado', tom: 'bom', texto: 'Liberado em setembro. Dezembro ainda não foi entregue.', botao: 'Marcar dezembro como entregue',
    });
  });

  it('entregue: mostra quem e quando, e oferece desfazer', () => {
    const t = textoDoBeneficio({ ...prioridade, entregue: true, entregue_em: '2026-12-05T13:00:00+00:00', entregue_por: 'Rodrigo Alves' }, '2026-12-01');
    expect(t.selo).toBe('Entregue');
    expect(t.texto).toBe('Entregue em 05/12 por Rodrigo Alves. Vale para dezembro.');
    expect(t.botao).toBe('Desfazer');
  });

  it('o relatório tem botão próprio: entregar e, depois de entregue, reenviar (sem desfazer)', () => {
    expect(textoDoBeneficio(base, '2026-12-01')).toEqual({
      selo: 'Liberado', tom: 'bom', texto: 'Liberado em setembro. Dezembro ainda não foi entregue.', botao: 'Entregar relatório',
    });
    const entregue = textoDoBeneficio({ ...base, entregue: true, entregue_em: '2026-12-05T13:00:00+00:00', entregue_por: 'Rodrigo Alves' }, '2026-12-01');
    expect(entregue.texto).toBe('Entregue em 05/12 por Rodrigo Alves. Vale para dezembro.');
    expect(entregue.botao).toBe('Reenviar no WhatsApp');
  });

  it('ainda não liberado: diz com quantos meses libera e não oferece botão', () => {
    expect(textoDoBeneficio({ ...base, chave: 'prioridade', nivel: 'ouro', meses: 6, liberado: false, liberado_em: null }, '2026-12-01')).toEqual({
      selo: 'Ainda não', tom: 'neutro', texto: 'Libera com 6 meses seguidos.', botao: null,
    });
  });

  it('liberado sem mês de liberação (dado antigo) não quebra', () => {
    expect(textoDoBeneficio({ ...base, liberado_em: null }, '2026-12-01').texto).toBe('Dezembro ainda não foi entregue.');
  });
});

describe('perfil: resumo do mês', () => {
  it('dias que restam no mês', () => {
    expect(textoDosDiasQueRestam(8)).toBe('restam 8 dias');
    expect(textoDosDiasQueRestam(2)).toBe('restam 2 dias');
    expect(textoDosDiasQueRestam(1)).toBe('resta 1 dia');
    expect(textoDosDiasQueRestam(0)).toBe('último dia');
  });

  it('a etiqueta do mês diz o que falta e quanto tempo resta; pausa e mês completo vêm antes', () => {
    const base = { pausado: false, mes_completo: false, faltam: 2, dias_restantes: 8 };
    expect(textoDoResumoDoMes(base)).toBe('Faltam 2 · restam 8 dias');
    expect(textoDoResumoDoMes({ ...base, faltam: 1, dias_restantes: 1 })).toBe('Falta 1 · resta 1 dia');
    expect(textoDoResumoDoMes({ ...base, dias_restantes: 0 })).toBe('Faltam 2 · último dia');
    expect(textoDoResumoDoMes({ ...base, mes_completo: true, faltam: 0 })).toBe('Mês completo');
    expect(textoDoResumoDoMes({ ...base, pausado: true })).toBe('Cartão em pausa');
    expect(textoDoResumoDoMes({ ...base, pausado: true, mes_completo: true })).toBe('Cartão em pausa');
  });
});

describe('perfil: meses, próximo nível e pacote', () => {
  const meses = (lista: [string, number, boolean, boolean][]) => lista.map(([mes, total, completo, pausado]) => ({ mes, total, completo, pausado }));

  it('a barra mostra do mês mais antigo ao mais novo e marca o atual com "4/6"', () => {
    const barra = barraDosMeses(meses([
      ['2026-12-01', 4, false, false], ['2026-11-01', 6, true, false], ['2026-10-01', 2, false, true], ['2026-09-01', 1, false, false],
    ]), 6);
    expect(barra.map(m => m.rotulo)).toEqual(['set', 'out', 'nov', 'dez']);
    expect(barra.map(m => m.estado)).toEqual(['incompleto', 'pausa', 'completo', 'atual']);
    expect(barra[3].texto).toBe('4/6');
  });

  it('o mês atual já completo aparece como completo', () => {
    expect(barraDosMeses(meses([['2026-12-01', 6, true, false]]), 6)[0].estado).toBe('completo');
  });

  it('um mês completo que também esteve em pausa continua completo', () => {
    expect(barraDosMeses(meses([['2026-11-01', 6, true, true], ['2026-12-01', 0, false, false]]), 6)[0].estado).toBe('completo');
  });

  const cartao = {
    pausado: false, proximo_nivel: 'ouro' as const, nivel: 'prata' as const, meses_para_proximo: 2, mes: '2026-12-01',
    mes_completo: false, sequencia: 4, niveis: NIVEIS_DA_LISTA,
  };

  it('quando a sequência chega à próxima marca: dezembro e janeiro', () => {
    expect(textoDaProximaMarcaDaSequencia(cartao)).toBe('A sequência chega a 6 meses seguidos com mais 2 meses completos: dezembro e janeiro.');
  });

  it('com o mês atual completo, a conta começa no mês seguinte', () => {
    expect(textoDaProximaMarcaDaSequencia({ ...cartao, mes_completo: true }))
      .toBe('A sequência chega a 6 meses seguidos com mais 2 meses completos: janeiro e fevereiro.');
  });

  it('falta um mês só, três meses e virada de ano', () => {
    expect(textoDaProximaMarcaDaSequencia({ ...cartao, meses_para_proximo: 1 }))
      .toBe('A sequência chega a 6 meses seguidos com mais 1 mês completo: dezembro.');
    expect(textoDaProximaMarcaDaSequencia({ ...cartao, meses_para_proximo: 3 }))
      .toBe('A sequência chega a 6 meses seguidos com mais 3 meses completos: dezembro, janeiro e fevereiro.');
  });

  it('sem sequência, o primeiro mês completo; marca mais alta; cartão em pausa', () => {
    expect(textoDaProximaMarcaDaSequencia({ ...cartao, nivel: null, sequencia: 0, proximo_nivel: 'bronze', meses_para_proximo: 1 }))
      .toBe('A sequência chega a 1 mês seguido com o primeiro mês completo: dezembro.');
    expect(textoDaProximaMarcaDaSequencia({ ...cartao, nivel: 'diamante', proximo_nivel: null, meses_para_proximo: null }))
      .toBe('A sequência chegou à marca mais alta: 12 meses seguidos.');
    expect(textoDaProximaMarcaDaSequencia({ ...cartao, pausado: true })).toContain('pausa');
  });

  const pacote = (parte: Partial<PacoteDoPerfil>): PacoteDoPerfil => ({
    paciente_id: 'p1', situacao: 'em_dia', restantes: 4, total: 10, valido_ate: '2027-03-30', pacote_nome: 'Pacote de 10 sessões',
    profissional_nome: 'Rodrigo Alves', sem_cobranca: 0, ...parte,
  });

  it('pacote ativo: saldo, quem vendeu e validade', () => {
    expect(textoDoPacoteNoPerfil(pacote({}))).toEqual({
      selo: 'Pacote ativo', tom: 'bom', numero: { restantes: 4, total: 10 }, semCobranca: null,
      descricao: 'Pacote de 10 sessões, vendido por Rodrigo Alves. Válido até 30/03/2027. Está ligado ao profissional que vendeu.',
    });
  });

  it('pacote acabando, vencido, convênio e sem pacote', () => {
    expect(textoDoPacoteNoPerfil(pacote({ situacao: 'acabando', restantes: 1 })).selo).toBe('Pacote acabando');
    expect(textoDoPacoteNoPerfil(pacote({ situacao: 'vencido' })).tom).toBe('perigo');
    expect(textoDoPacoteNoPerfil(pacote({ situacao: 'convenio', restantes: null, total: null }))).toMatchObject({ selo: 'Convênio', numero: null });
    expect(textoDoPacoteNoPerfil(pacote({ situacao: 'sem_pacote', restantes: null, total: null }))).toMatchObject({ selo: 'Sem pacote', numero: null });
  });

  it('sem nome do profissional ou validade, a frase não tem buraco', () => {
    expect(textoDoPacoteNoPerfil(pacote({ profissional_nome: null, valido_ate: null })).descricao)
      .toBe('Pacote de 10 sessões. Está ligado ao profissional que vendeu.');
  });

  it('sessão sem cobrança aparece com o caminho para registrar', () => {
    expect(textoDoPacoteNoPerfil(pacote({ situacao: 'sem_pacote', restantes: null, total: null, sem_cobranca: 2 })).semCobranca)
      .toBe('2 sessões sem cobrança. Registre a cobrança em "Pacotes e cobranças", na tela Hoje.');
  });
});

const NIVEIS = [
  { chave: 'bronze', meses: 1 }, { chave: 'prata', meses: 3 }, { chave: 'ouro', meses: 6 }, { chave: 'platina', meses: 9 }, { chave: 'diamante', meses: 12 },
] as const;
const NIVEIS_DA_LISTA = [...NIVEIS];

// Pontos distintos por cliente: a 30, b 55, c 5, d 80, e 12, f 30 (a e f empatam).
const PONTOS: Record<string, number> = { a: 30, b: 55, c: 5, d: 80, e: 12, f: 30 };
const COM_PONTOS: ItemDoCartao[] = LISTA.map(i => ({ ...i, ...comPontos(PONTOS[i.paciente_id]) }));
const ids = (itens: ItemDoCartao[]) => itens.map(i => i.paciente_id);

describe('ordem da lista e do ranking', () => {
  it('por pontos: quem tem mais vem primeiro; no empate, mais meses seguidos', () => {
    expect(ids(ordenarCartoes(COM_PONTOS, 'pontos'))).toEqual(['d', 'b', 'a', 'f', 'e', 'c']);
  });

  it('por meses seguidos: no empate, mais pontos', () => {
    expect(ids(ordenarCartoes(COM_PONTOS, 'meses'))).toEqual(['d', 'b', 'a', 'f', 'c', 'e']);
  });

  it('por carimbos do mês: no empate, mais pontos e depois o nome', () => {
    expect(ids(ordenarCartoes(COM_PONTOS, 'carimbos'))).toEqual(['b', 'a', 'f', 'e', 'c', 'd']);
  });

  it('por nome: ordem alfabética em português, sem olhar acento', () => {
    expect(ids(ordenarCartoes(COM_PONTOS, 'nome'))).toEqual(['d', 'e', 'a', 'f', 'b', 'c']);
  });

  it('não muda a lista que recebeu', () => {
    const antes = ids(COM_PONTOS);
    ordenarCartoes(COM_PONTOS, 'pontos');
    expect(ids(COM_PONTOS)).toEqual(antes);
  });

  it('empate total desempata pelo nome e depois pelo id, sempre na mesma ordem', () => {
    const a = item({ paciente_id: 'x2', nome: 'Ana', sobrenome: 'Moura' });
    const b = item({ paciente_id: 'x1', nome: 'Ana', sobrenome: 'Moura' });
    expect(ids(ordenarCartoes([a, b], 'pontos'))).toEqual(['x1', 'x2']);
    expect(ids(ordenarCartoes([b, a], 'pontos'))).toEqual(['x1', 'x2']);
  });
});

describe('resumo e números do ranking', () => {
  it('soma carimbos e pontos, conta mês completo e quem pode perder a sequência', () => {
    expect(resumoDosCartoes(COM_PONTOS)).toEqual({
      clientes: 6, carimbos: 17, mediaDeCarimbos: '2,8', completos: 1, porcentagemDosCompletos: 17, emRisco: 2, pontos: 212,
    });
  });

  it('lista vazia não divide por zero', () => {
    expect(resumoDosCartoes([])).toEqual({
      clientes: 0, carimbos: 0, mediaDeCarimbos: '0,0', completos: 0, porcentagemDosCompletos: 0, emRisco: 0, pontos: 0,
    });
  });

  it('pontos no singular, no plural e com separador de milhar', () => {
    expect(textoDosPontos(1)).toBe('1 ponto');
    expect(textoDosPontos(0)).toBe('0 pontos');
    expect(textoDosPontos(1234)).toBe('1.234 pontos');
  });

  it('o número de cada linha segue a ordem escolhida', () => {
    const d = COM_PONTOS.find(i => i.paciente_id === 'd')!;
    expect(valorDoRanking(d, 'pontos')).toBe(80);
    expect(valorDoRanking(d, 'meses')).toBe(10);
    expect(valorDoRanking(d, 'carimbos')).toBe(0);
    expect(textoDoValorDoRanking(d, 'pontos')).toBe('80 pts');
    expect(textoDoValorDoRanking(d, 'meses')).toBe('10 meses');
    expect(textoDoValorDoRanking({ ...d, sequencia: 1 }, 'meses')).toBe('1 mês');
    expect(textoDoValorDoRanking(COM_PONTOS[0], 'carimbos')).toBe('4 de 6');
  });

  it('a barra: pontos e meses contra o maior da lista, carimbos contra a meta do mês', () => {
    const b = COM_PONTOS.find(i => i.paciente_id === 'b')!;
    expect(maiorDoRanking(COM_PONTOS, 'pontos')).toBe(80);
    expect(larguraDaBarraDoRanking(b, 'pontos', 80)).toBeCloseTo(68.75, 2);
    expect(larguraDaBarraDoRanking(b, 'meses', 10)).toBe(70);
    expect(larguraDaBarraDoRanking({ ...b, total: 3 }, 'carimbos', 999)).toBe(50);
    expect(larguraDaBarraDoRanking(b, 'pontos', 0)).toBe(0);
    expect(larguraDaBarraDoRanking({ ...b, pontos: 500 }, 'pontos', 80)).toBe(100);
  });
});

describe('classificação na lista, "Mais constantes" e "Quase lá"', () => {
  it('diz o nome da classificação e quanto falta para a próxima, no singular e no plural', () => {
    const p = (n: number) => comPontos(n);
    expect(nomeDaClassificacaoDoItem(p(0))).toBe('Início');
    expect(nomeDaClassificacaoDoItem(p(22))).toBe('Ouro');
    expect(textoDoQueFaltaNoItem(p(0))).toBe('falta 1 ponto para o Bronze');
    expect(textoDoQueFaltaNoItem(p(5))).toBe('faltam 5 pontos para a Prata');
    expect(textoDoQueFaltaNoItem(p(19))).toBe('falta 1 ponto para o Ouro');
    expect(textoDoQueFaltaNoItem(p(30))).toBe('faltam 10 pontos para a Platina');
    expect(textoDoQueFaltaNoItem(p(75))).toBe('classificação mais alta');
  });

  it('no ranking por pontos a segunda linha diz quanto falta; nas outras ordens, os pontos', () => {
    const d = COM_PONTOS.find(i => i.paciente_id === 'd')!;
    const b = COM_PONTOS.find(i => i.paciente_id === 'b')!;
    expect(textoSecundarioDoRanking(b, 'pontos')).toBe('faltam 5 pontos para o Diamante');
    expect(textoSecundarioDoRanking(d, 'pontos')).toBe('classificação mais alta');
    expect(textoSecundarioDoRanking(b, 'meses')).toBe('55 pts');
  });

  it('o próximo benefício da sequência, e nada quando todos já foram liberados', () => {
    expect(proximoBeneficioDoItem({ sequencia: 4 }, NIVEIS_DA_LISTA)).toEqual({ chave: 'prioridade', faltam: 2 });
    expect(proximoBeneficioDoItem({ sequencia: 0 }, NIVEIS_DA_LISTA)).toEqual({ chave: 'relatorio', faltam: 3 });
    expect(proximoBeneficioDoItem({ sequencia: 3 }, NIVEIS_DA_LISTA)).toEqual({ chave: 'prioridade', faltam: 3 });
    expect(proximoBeneficioDoItem({ sequencia: 9 }, NIVEIS_DA_LISTA)).toBeNull();
  });

  it('"Mais constantes": maior sequência primeiro, sem quem está em pausa ou sem sequência', () => {
    const lista = maisConstantes(COM_PONTOS, NIVEIS_DA_LISTA);
    expect(lista.map(d => d.paciente_id)).toEqual(['d', 'b', 'a']);
    expect(lista[0].texto).toBe('Clara Rocha está há 10 meses seguidos e já liberou todos os benefícios.');
    expect(lista[1].texto).toBe('Marcos Teixeira está há 7 meses seguidos e faltam 2 meses para o próximo benefício.');
    const todos = maisConstantes(COM_PONTOS, NIVEIS_DA_LISTA, 10);
    expect(todos.map(d => d.paciente_id)).toEqual(['d', 'b', 'a', 'c']);
    expect(todos[3].texto).toBe('Paula Nunes está há 1 mês seguido e faltam 2 meses para o próximo benefício.');
    expect(maisConstantes(COM_PONTOS, NIVEIS_DA_LISTA, 2).map(d => d.paciente_id)).toEqual(['d', 'b']);
  });

  it('"Mais constantes": "falta 1 mês" para o benefício', () => {
    const quase = item({ paciente_id: 'q', nome: 'Rodrigo', sobrenome: 'Alves', sequencia: 5 });
    expect(maisConstantes([quase], NIVEIS_DA_LISTA)[0].texto).toBe('Rodrigo Alves está há 5 meses seguidos e falta 1 mês para o próximo benefício.');
  });

  it('"Quase lá": menos pontos faltando primeiro; no empate, mais pontos', () => {
    const lista = quaseLa(COM_PONTOS, 10);
    expect(lista.map(d => d.paciente_id)).toEqual(['b', 'c', 'e', 'a', 'f']);
    expect(lista[0].texto).toBe('Marcos Teixeira chega ao Diamante com mais 5 pontos.');
    expect(lista[1].texto).toBe('Paula Nunes chega à Prata com mais 5 pontos.');
    expect(lista[2].texto).toBe('Davi Moreira chega ao Ouro com mais 8 pontos.');
    expect(quaseLa(COM_PONTOS).map(d => d.paciente_id)).toEqual(['b', 'c', 'e']);
  });

  it('"Quase lá" deixa de fora quem ainda está no Início e quem está na classificação mais alta', () => {
    const lista = quaseLa([...COM_PONTOS, item({ paciente_id: 'z', ...comPontos(0) })], 10).map(d => d.paciente_id);
    expect(lista).not.toContain('z');
    expect(lista).not.toContain('d');
    expect(quaseLa([item(comPontos(75))])).toEqual([]);
    expect(maisConstantes([], NIVEIS_DA_LISTA)).toEqual([]);
  });

  it('quem pontua uma vez só vê "1 ponto" no singular', () => {
    expect(quaseLa([item({ paciente_id: 'u', nome: 'Ana', sobrenome: 'Lopes', ...comPontos(9) })])[0].texto).toBe('Ana Lopes chega à Prata com mais 1 ponto.');
  });
});

describe('botão do cartão no perfil e hora da atualização', () => {
  const base = { classificacao: 'prata' as const, total: 4, meta: 6, pausado: false, mes_completo: false, faltam: 2 };

  it('mostra a classificação, os carimbos e quanto falta', () => {
    expect(textoDoBotaoDoCartao(base)).toEqual({ valor: 'Prata · 4 de 6', sub: 'faltam 2 neste mês' });
    expect(textoDoBotaoDoCartao({ ...base, total: 5, faltam: 1 }).sub).toBe('falta 1 neste mês');
    expect(textoDoBotaoDoCartao({ ...base, total: 6, faltam: 0, mes_completo: true }).sub).toBe('mês completo');
  });

  it('cartão em pausa e cliente no Início', () => {
    expect(textoDoBotaoDoCartao({ ...base, pausado: true })).toEqual({ valor: 'Prata · em pausa', sub: 'cartão em pausa' });
    expect(textoDoBotaoDoCartao({ ...base, classificacao: 'inicio', total: 0, faltam: 6 }).valor).toBe('Início · 0 de 6');
  });

  it('"atualizando…" enquanto busca, a hora quando terminou e nada se ainda não houve resposta', () => {
    expect(textoDaAtualizacao(Date.now(), true)).toBe('atualizando…');
    expect(textoDaAtualizacao(undefined, false)).toBe('');
    expect(textoDaAtualizacao(new Date(2026, 11, 24, 14, 32).getTime(), false)).toBe('atualizado às 14:32');
  });
});
