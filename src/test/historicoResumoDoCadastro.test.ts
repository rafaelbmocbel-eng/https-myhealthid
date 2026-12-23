import { describe, it, expect } from 'vitest';
import {
  colunasDoCadastroParaAtualizar, decidirResumoNoCadastro, linhasDoAvisoDeSeguranca, resumoDoHistoricoParaCadastro, temLinhaDoCliente,
} from '@/lib/historico/resumoDoCadastro';

const historico = {
  doencas_cronicas: { condicoes: ['Diabetes tipo 2'], detalhes: 'desde 2019' },
  cirurgias: { items: [{ id: 'c1', tipo: 'Joelho', ano: '2022', complicacoes: '' }] },
  medicamentos: {
    items: [
      { id: 'm1', nome: 'Metformina', dose: '850 mg', frequencia: '2x ao dia' },
      { id: 'm2', nome: '   ', dose: '10 mg', frequencia: '' },
      { id: 'm3', nome: 'Losartana', dose: '', frequencia: '' },
    ],
  },
  alergias: { medicamentos: 'dipirona', alimentos: '', outros: 'poeira' },
  saude_mental: { condicoes: ['Ansiedade'], diagnostico_formal: false, detalhes: '' },
  historico_familiar: { condicoes: ['Infarto'], detalhes: '' },
};

describe('resumoDoHistoricoParaCadastro: o mesmo resumo que o formulário sempre escreveu', () => {
  it('junta doenças e saúde mental, medicamentos com dose e frequência, e alergias', () => {
    expect(resumoDoHistoricoParaCadastro(historico)).toEqual({
      condicoes: 'Diabetes tipo 2, Ansiedade',
      medicamentos: 'Metformina 850 mg, 2x ao dia; Losartana',
      alergias: 'dipirona; poeira',
    });
  });

  it('não inclui o histórico familiar nem cirurgias no resumo do cadastro', () => {
    const r = resumoDoHistoricoParaCadastro(historico);
    expect(r.condicoes).not.toContain('Infarto');
    expect(r.condicoes).not.toContain('Joelho');
  });

  it('aceita o jsonb gravado como texto e devolve vazio para lixo ou ausência', () => {
    expect(resumoDoHistoricoParaCadastro(JSON.stringify(historico)).alergias).toBe('dipirona; poeira');
    const vazio = { condicoes: '', medicamentos: '', alergias: '' };
    expect(resumoDoHistoricoParaCadastro(null)).toEqual(vazio);
    expect(resumoDoHistoricoParaCadastro(undefined)).toEqual(vazio);
    expect(resumoDoHistoricoParaCadastro('não é json')).toEqual(vazio);
    expect(resumoDoHistoricoParaCadastro({ doencas_cronicas: 7, medicamentos: { items: 'x' } })).toEqual(vazio);
  });
});

describe('decidirResumoNoCadastro: o formulário não apaga o que a equipe digitou', () => {
  const decidir = (noCadastro: string | null, resumoAnterior: string, resumoNovo: string) =>
    decidirResumoNoCadastro({ noCadastro, resumoAnterior, resumoNovo });

  it('cadastro vazio recebe o resumo novo', () => {
    expect(decidir(null, '', 'Diabetes')).toEqual({ escrever: true, valor: 'Diabetes' });
    expect(decidir('   ', '', 'Diabetes')).toEqual({ escrever: true, valor: 'Diabetes' });
  });

  it('texto da equipe (diferente do resumo anterior do formulário) não é trocado', () => {
    expect(decidir('Hipertensão', 'Diabetes', 'Diabetes, Asma')).toEqual({ escrever: false });
    expect(decidir('Hipertensão', '', 'Diabetes')).toEqual({ escrever: false });
  });

  it('cadastro que ainda guarda o resumo anterior do formulário é atualizado', () => {
    expect(decidir('Diabetes', 'Diabetes', 'Diabetes, Asma')).toEqual({ escrever: true, valor: 'Diabetes, Asma' });
  });

  it('cliente que esvazia o bloco leva o resumo antigo dele embora, mas só se ninguém mexeu nele', () => {
    expect(decidir('Diabetes', 'Diabetes', '')).toEqual({ escrever: true, valor: null });
    expect(decidir('Hipertensão', 'Diabetes', '')).toEqual({ escrever: false });
  });

  it('já igual ao resumo novo, ou tudo vazio: nada a gravar', () => {
    expect(decidir('Diabetes', 'Asma', 'Diabetes')).toEqual({ escrever: false });
    expect(decidir('', '', '')).toEqual({ escrever: false });
    expect(decidir(null, 'Diabetes', '')).toEqual({ escrever: false });
  });

  it('espaços e quebras de linha a mais não contam como texto diferente', () => {
    expect(decidir('Diabetes   tipo 2 ', 'Diabetes tipo 2', 'Diabetes tipo 2, Asma')).toEqual({ escrever: true, valor: 'Diabetes tipo 2, Asma' });
    expect(decidir('Diabetes\ntipo 2', 'Diabetes tipo 2', 'Diabetes  tipo 2')).toEqual({ escrever: false });
  });
});

describe('colunasDoCadastroParaAtualizar', () => {
  const anterior = { condicoes: 'Diabetes', medicamentos: 'Metformina', alergias: 'dipirona' };

  it('decide coluna por coluna: troca o que é do formulário e preserva o que é da equipe', () => {
    const colunas = colunasDoCadastroParaAtualizar({
      cadastro: { condicoes_preexistentes: 'Hipertensão', medicamentos_uso: 'Metformina', alergias: null },
      anterior,
      novo: { condicoes: 'Diabetes, Asma', medicamentos: 'Metformina, Losartana', alergias: 'dipirona; poeira' },
    });
    expect(colunas).toEqual({ medicamentos_uso: 'Metformina, Losartana', alergias: 'dipirona; poeira' });
    expect(colunas).not.toHaveProperty('condicoes_preexistentes');
  });

  it('esvaziar o bloco limpa a coluna que ainda tem o resumo do formulário', () => {
    const colunas = colunasDoCadastroParaAtualizar({
      cadastro: { condicoes_preexistentes: 'Diabetes', medicamentos_uso: 'Metformina', alergias: 'dipirona' },
      anterior,
      novo: { condicoes: '', medicamentos: 'Metformina', alergias: '' },
    });
    expect(colunas).toEqual({ condicoes_preexistentes: null, alergias: null });
  });

  it('sem mudança nenhuma não grava coluna alguma', () => {
    expect(colunasDoCadastroParaAtualizar({
      cadastro: { condicoes_preexistentes: 'Diabetes', medicamentos_uso: 'Metformina', alergias: 'dipirona' },
      anterior,
      novo: anterior,
    })).toEqual({});
  });
});

describe('linhasDoAvisoDeSeguranca: de onde vem cada linha do "Checar antes de iniciar"', () => {
  const vazias = { alergias: null, condicoes_preexistentes: null, medicamentos_uso: null };

  it('só no cadastro: linha do cadastro, sem etiqueta do cliente', () => {
    const l = linhasDoAvisoDeSeguranca({ ...vazias, alergias: 'látex' }, null);
    expect(l.alergias).toEqual([{ texto: 'látex', origem: 'cadastro' }]);
    expect(l.condicoes).toEqual([]);
    expect(temLinhaDoCliente(l)).toBe(false);
  });

  it('só no formulário do cliente: linha marcada como do cliente', () => {
    const l = linhasDoAvisoDeSeguranca(vazias, historico);
    expect(l.alergias).toEqual([{ texto: 'dipirona; poeira', origem: 'cliente' }]);
    expect(l.condicoes).toEqual([{ texto: 'Diabetes tipo 2, Ansiedade', origem: 'cliente' }]);
    expect(l.medicamentos).toEqual([{ texto: 'Metformina 850 mg, 2x ao dia; Losartana', origem: 'cliente' }]);
    expect(temLinhaDoCliente(l)).toBe(true);
  });

  it('cadastro e formulário iguais: uma linha só, marcada como do cliente', () => {
    const l = linhasDoAvisoDeSeguranca({ ...vazias, alergias: 'dipirona;  poeira' }, historico);
    expect(l.alergias).toEqual([{ texto: 'dipirona;  poeira', origem: 'cliente' }]);
  });

  it('cadastro e formulário diferentes: as duas linhas, sem um trocar o outro', () => {
    const l = linhasDoAvisoDeSeguranca({ ...vazias, condicoes_preexistentes: 'Hipertensão' }, historico);
    expect(l.condicoes).toEqual([
      { texto: 'Hipertensão', origem: 'cadastro' },
      { texto: 'Diabetes tipo 2, Ansiedade', origem: 'cliente' },
    ]);
  });

  it('o cliente apagou o bloco: some a linha dele; o que ficou no cadastro segue como cadastro', () => {
    const apagado = { ...historico, alergias: { medicamentos: '', alimentos: '', outros: '' } };
    const l = linhasDoAvisoDeSeguranca({ ...vazias, alergias: 'dipirona; poeira' }, apagado);
    expect(l.alergias).toEqual([{ texto: 'dipirona; poeira', origem: 'cadastro' }]);
  });

  it('nada em lugar nenhum: sem linhas', () => {
    const l = linhasDoAvisoDeSeguranca(vazias, undefined);
    expect(l).toEqual({ alergias: [], condicoes: [], medicamentos: [] });
    expect(temLinhaDoCliente(l)).toBe(false);
  });
});
