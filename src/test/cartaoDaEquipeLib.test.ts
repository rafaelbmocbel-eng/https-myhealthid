import { describe, expect, it } from 'vitest';
import {
  barraDosMeses, batePeloFiltro, beneficiosParaEntregar, contarFiltros, contarPorNivel, filtrarCartoes,
  profissionaisDaLista, situacaoDoMes, textoDasSessoesSemCobranca, textoDoBeneficio, textoDoPacoteNaLinha,
  textoDoPacoteNoPerfil, textoDoProximoNivel, textoDoResumoDoMes, textoDoRodapeDosCartoes, textoDoUltimoCarimbo, textoDosDiasQueRestam,
  tituloDoBeneficio,
  type BeneficioDaEquipe, type ItemDoCartao, type PacoteDoItem, type PacoteDoPerfil,
} from '@/lib/cartaoDaEquipe';

const SEM_PACOTE: PacoteDoItem = { situacao: 'sem_pacote', restantes: null, total: null, valido_ate: null, sem_cobranca: 0 };

function item(parte: Partial<ItemDoCartao> = {}): ItemDoCartao {
  return {
    paciente_id: 'p1', nome: 'Helena', sobrenome: 'Prado', profissional_id: 'u1', profissional_nome: 'Rodrigo Alves',
    sequencia: 4, nivel: 'prata', total: 4, meta: 6, faltam: 2, mes_completo: false, pausado: false, pausado_desde: null,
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
  it('conta quem está em cada nível, com "sem nível" para quem ainda não tem mês completo', () => {
    expect(contarPorNivel(LISTA)).toEqual({ sem_nivel: 1, bronze: 1, prata: 2, ouro: 1, platina: 1, diamante: 0 });
  });

  it('conta cada filtro; "pacote acabando" inclui o pacote vencido', () => {
    expect(contarFiltros(LISTA)).toEqual({ todos: 6, risco: 2, pausa: 1, beneficio: 2, pacote: 2, sem_cobranca: 1 });
  });

  it('lista vazia: tudo zero', () => {
    expect(contarFiltros([])).toEqual({ todos: 0, risco: 0, pausa: 0, beneficio: 0, pacote: 0, sem_cobranca: 0 });
    expect(contarPorNivel([]).sem_nivel).toBe(0);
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
    expect(textoDoRodapeDosCartoes(7, 72)).toBe('Mostrando 7 de 72 clientes, dos que têm mais meses seguidos para os que têm menos');
    expect(textoDoRodapeDosCartoes(1, 1)).toContain('1 de 1 cliente,');
  });
});

describe('benefícios', () => {
  it('um item por cliente e benefício pendente, com o nível do benefício', () => {
    const lista = beneficiosParaEntregar(LISTA, '2026-12-01');
    expect(lista.map(b => `${b.paciente_id}:${b.chave}`)).toEqual(['a:relatorio', 'b:relatorio', 'b:prioridade']);
    expect(lista[0]).toMatchObject({ titulo: 'Relatório de evolução de dezembro', nivel: 'prata', nomeDoNivel: 'Prata' });
    expect(lista[2]).toMatchObject({ titulo: 'Prioridade para escolher horário', nivel: 'ouro' });
  });

  it('benefício desconhecido do servidor é ignorado', () => {
    expect(beneficiosParaEntregar([item({ beneficios_pendentes: ['brinde'] })], '2026-12-01')).toEqual([]);
  });

  it('o título do relatório leva o mês; os outros não', () => {
    expect(tituloDoBeneficio('relatorio', '2026-12-01')).toBe('Relatório de evolução de dezembro');
    expect(tituloDoBeneficio('reavaliacao', '2026-12-01')).toBe('Reavaliação completa incluída');
  });

  const base: BeneficioDaEquipe = {
    chave: 'relatorio', nivel: 'prata', meses: 3, liberado: true, liberado_em: '2026-09-01',
    entregue: false, entregue_em: null, entregue_por: null, ultima_entrega: null,
  };

  it('liberado e ainda não entregue: oferece marcar', () => {
    expect(textoDoBeneficio(base, '2026-12-01')).toEqual({
      selo: 'Liberado', tom: 'bom', texto: 'Liberado em setembro. Dezembro ainda não foi entregue.', botao: 'Marcar dezembro como entregue',
    });
  });

  it('entregue: mostra quem e quando, e oferece desfazer', () => {
    const t = textoDoBeneficio({ ...base, entregue: true, entregue_em: '2026-12-05T13:00:00+00:00', entregue_por: 'Rodrigo Alves' }, '2026-12-01');
    expect(t.selo).toBe('Entregue');
    expect(t.texto).toBe('Entregue em 05/12 por Rodrigo Alves. Vale para dezembro.');
    expect(t.botao).toBe('Desfazer');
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

  const cartao = { pausado: false, proximo_nivel: 'ouro' as const, nivel: 'prata' as const, meses_para_proximo: 2, mes: '2026-12-01', mes_completo: false, sequencia: 4 };

  it('quando chega ao próximo nível: dezembro e janeiro', () => {
    expect(textoDoProximoNivel(cartao)).toBe('Chega ao Ouro com mais 2 meses completos: dezembro e janeiro.');
  });

  it('com o mês atual completo, a conta começa no mês seguinte', () => {
    expect(textoDoProximoNivel({ ...cartao, mes_completo: true })).toBe('Chega ao Ouro com mais 2 meses completos: janeiro e fevereiro.');
  });

  it('falta um mês só, três meses e virada de ano', () => {
    expect(textoDoProximoNivel({ ...cartao, meses_para_proximo: 1 })).toBe('Chega ao Ouro com mais 1 mês completo: dezembro.');
    expect(textoDoProximoNivel({ ...cartao, meses_para_proximo: 3 })).toBe('Chega ao Ouro com mais 3 meses completos: dezembro, janeiro e fevereiro.');
  });

  it('sem sequência, o primeiro mês completo; nível mais alto; cartão em pausa', () => {
    expect(textoDoProximoNivel({ ...cartao, nivel: null, sequencia: 0, proximo_nivel: 'bronze', meses_para_proximo: 1 }))
      .toBe('Chega ao Bronze com o primeiro mês completo: dezembro.');
    expect(textoDoProximoNivel({ ...cartao, nivel: 'diamante', proximo_nivel: null, meses_para_proximo: null }))
      .toBe('Chegou ao Diamante, o nível mais alto.');
    expect(textoDoProximoNivel({ ...cartao, pausado: true })).toContain('pausa');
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
