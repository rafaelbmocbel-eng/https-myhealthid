import { describe, it, expect } from 'vitest';
import {
  contarPorFaixa, dataComAno, filtrarSumidos, iniciais, motivoDeNaoChamar, nomeCompleto, previaDaMensagem, primeiroNome,
  problemaNoTexto, situacaoDoCliente, textoDoBotaoDeChamar, textoDoRodape, textoDosDiasSemSessao, TEXTO_PADRAO_DE_RETORNO,
  type ClienteSumido,
} from '@/lib/clientesSumidos';

function cliente(extra: Partial<ClienteSumido> = {}): ClienteSumido {
  return {
    paciente_id: 'p1', nome: 'Paula', sobrenome: 'Nunes', tem_telefone: true, ultima_sessao: '2026-11-09', dias: 44,
    pacote_restante: null, sequencia_perdida: null, ultimo_contato_em: null, pode_chamar: true, ...extra,
  };
}

describe('nomes e datas', () => {
  it('monta nome, primeiro nome e iniciais', () => {
    expect(nomeCompleto(cliente())).toBe('Paula Nunes');
    expect(nomeCompleto(cliente({ sobrenome: null }))).toBe('Paula');
    expect(primeiroNome(cliente({ nome: ' Maria Clara ' }))).toBe('Maria');
    expect(iniciais(cliente())).toBe('PN');
    expect(iniciais(cliente({ nome: 'ana', sobrenome: null }))).toBe('A');
    expect(iniciais(cliente({ nome: '', sobrenome: null }))).toBe('?');
  });
  it('escreve a data sem depender do fuso e os dias no singular e no plural', () => {
    expect(dataComAno('2026-11-09')).toBe('09/11/2026');
    expect(dataComAno('2026-11-09T02:00:00+00:00')).toBe('09/11/2026');
    expect(textoDosDiasSemSessao(44)).toBe('há 44 dias');
    expect(textoDosDiasSemSessao(1)).toBe('há 1 dia');
  });
});

describe('faixas e filtros', () => {
  const lista = [
    cliente({ paciente_id: 'a', nome: 'Ana', sobrenome: 'Moura', dias: 35 }),
    cliente({ paciente_id: 'b', nome: 'Bruno', sobrenome: 'Álvares', dias: 90 }),
    cliente({ paciente_id: 'c', nome: 'Carla', sobrenome: 'Dias', dias: 91, sequencia_perdida: 3 }),
    cliente({ paciente_id: 'd', nome: 'Davi', sobrenome: null, dias: 200 }),
  ];
  it('conta por faixa: 90 dias ainda é "31 a 90" e 91 já é "mais de 90"', () => {
    expect(contarPorFaixa(lista)).toEqual({ todos: 4, ate90: 2, mais90: 2, perderam: 1 });
  });
  it('filtra por faixa e por sequência perdida', () => {
    const ids = (f: Parameters<typeof filtrarSumidos>[1]) => filtrarSumidos(lista, f, '').map(c => c.paciente_id);
    expect(ids('todos')).toEqual(['a', 'b', 'c', 'd']);
    expect(ids('ate90')).toEqual(['a', 'b']);
    expect(ids('mais90')).toEqual(['c', 'd']);
    expect(ids('perderam')).toEqual(['c']);
  });
  it('busca ignorando acento e maiúscula, e combina com o filtro', () => {
    expect(filtrarSumidos(lista, 'todos', 'alvares').map(c => c.paciente_id)).toEqual(['b']);
    expect(filtrarSumidos(lista, 'todos', '  ANA mou ').map(c => c.paciente_id)).toEqual(['a']);
    expect(filtrarSumidos(lista, 'mais90', 'ana')).toEqual([]);
  });
});

describe('situação do cliente', () => {
  it('prioriza pacote a usar, depois sequência perdida, depois "pode ser alta", e por fim "sem retorno"', () => {
    expect(situacaoDoCliente(cliente({ pacote_restante: 3, sequencia_perdida: 2, dias: 120 }))).toEqual({ texto: '3 sessões do pacote a usar', tom: 'pacote' });
    expect(situacaoDoCliente(cliente({ pacote_restante: 1 })).texto).toBe('1 sessão do pacote a usar');
    expect(situacaoDoCliente(cliente({ sequencia_perdida: 4, dias: 120 }))).toEqual({ texto: 'Sequência de 4 meses perdida', tom: 'sequencia' });
    expect(situacaoDoCliente(cliente({ dias: 91 }))).toEqual({ texto: 'Pode ser alta', tom: 'neutro' });
    expect(situacaoDoCliente(cliente({ dias: 90 }))).toEqual({ texto: 'Sem retorno marcado', tom: 'alerta' });
  });
  it('explica por que não dá para chamar', () => {
    expect(motivoDeNaoChamar(cliente())).toBeNull();
    expect(motivoDeNaoChamar(cliente({ pode_chamar: false, tem_telefone: false }))).toBe('Sem telefone cadastrado');
    expect(motivoDeNaoChamar(cliente({ pode_chamar: false, ultimo_contato_em: '2026-12-13T12:00:00Z' }))).toBe(
      'Já chamado em 13/12. Só uma mensagem a cada 30 dias',
    );
    expect(motivoDeNaoChamar(cliente({ pode_chamar: false }))).toBe('Já há uma mensagem de retorno a caminho');
  });
});

describe('mensagem de retorno', () => {
  it('aceita o texto padrão e variações de {nome}', () => {
    expect(problemaNoTexto(TEXTO_PADRAO_DE_RETORNO)).toBeNull();
    expect(problemaNoTexto('Oi, { Nome }! Tudo bem?')).toBeNull();
    expect(problemaNoTexto('Oi! Tudo bem?')).toBeNull();
  });
  it('recusa vazio, texto longo e qualquer outra variável ou chave solta', () => {
    expect(problemaNoTexto('   ')).toBe('Escreva a mensagem.');
    expect(problemaNoTexto('a'.repeat(1001))).toContain('1000');
    expect(problemaNoTexto('a'.repeat(1000))).toBeNull();
    expect(problemaNoTexto('Oi, {cidade}!')).toContain('{nome}');
    expect(problemaNoTexto('Oi, {{nome}}!')).toContain('{nome}');
    expect(problemaNoTexto('Oi, {nome')).toContain('{nome}');
  });
  it('a prévia troca {nome} pelo primeiro nome e marca o pedaço', () => {
    expect(previaDaMensagem('Oi, {nome}! Tudo bem?', 'Paula')).toEqual([
      { texto: 'Oi, ', destaque: false }, { texto: 'Paula', destaque: true }, { texto: '! Tudo bem?', destaque: false },
    ]);
    expect(previaDaMensagem('{nome}, {NOME}', 'Ana').filter(p => p.destaque)).toHaveLength(2);
    expect(previaDaMensagem('Sem variável', 'Ana')).toEqual([{ texto: 'Sem variável', destaque: false }]);
  });
  it('textos do rodapé e do botão', () => {
    expect(textoDoRodape(20, 127)).toBe('Mostrando 20 de 127 clientes, dos mais recentes para os mais antigos');
    expect(textoDoRodape(1, 1)).toBe('Mostrando 1 de 1 cliente, dos mais recentes para os mais antigos');
    expect(textoDoBotaoDeChamar(0)).toBe('Escolha quem chamar');
    expect(textoDoBotaoDeChamar(1)).toBe('Chamar de volta 1 cliente');
    expect(textoDoBotaoDeChamar(2)).toBe('Chamar de volta 2 clientes');
  });
});
