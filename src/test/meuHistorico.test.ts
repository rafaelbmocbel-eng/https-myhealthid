import { describe, expect, it } from 'vitest';
import {
  formatarData, formatarValor, humanizar, linhasDoCliente, montarSecoes, nomeDoArquivoDoHistorico, rotuloDaProfissao,
  textoDoAutor, titulosDasSecoesVazias, type MeuHistorico,
} from '@/lib/historico/meuHistorico';

const vazio: MeuHistorico = {
  gerado_em: '2026-12-16T15:30:00Z', cliente: {}, notas: [], diagnosticos: [], atestados: [], prescricoes: [], documentos: [],
  historia_de_vida: [], testes_funcionais: [], sinais_vitais: [], antropometria: [], exames: [], evolucao_myid: [], termos_aceitos: [],
};
const autor = { nome: 'Tânia Teixeira', profissao: 'fisioterapeuta', registro: 'CREFITO 1234' };

describe('formatação do histórico do cliente', () => {
  it('data só com dia não muda de dia por causa do fuso', () => {
    expect(formatarData('2026-03-05')).toBe('05/03/2026');
  });
  it('data com hora usa o dia de Brasília', () => {
    expect(formatarData('2026-12-16T01:00:00Z')).toBe('15/12/2026');
  });
  it('valor vazio, inválido ou ausente não vira texto solto', () => {
    expect(formatarData(null)).toBe('');
    expect(formatarValor(null)).toBe('');
    expect(formatarValor(undefined)).toBe('');
    expect(formatarValor('  ')).toBe('');
  });
  it('sim/não, números em português e listas', () => {
    expect(formatarValor(true)).toBe('Sim');
    expect(formatarValor(false)).toBe('Não');
    expect(formatarValor(62.5)).toBe('62,5');
    expect(formatarValor(['a', 'b'])).toBe('a; b');
    expect(formatarValor({ cirurgia_previa: 'joelho', outra: null })).toBe('Cirurgia previa: joelho');
  });
  it('profissão e autor com o registro no conselho', () => {
    expect(rotuloDaProfissao('educador_fisico')).toBe('Educador(a) físico(a)');
    expect(rotuloDaProfissao('nova_profissao')).toBe('Nova profissao');
    expect(textoDoAutor(autor)).toBe('Tânia Teixeira, Fisioterapeuta (registro CREFITO 1234)');
    expect(textoDoAutor({})).toBe('');
    expect(textoDoAutor(undefined)).toBe('');
    expect(humanizar('')).toBe('');
  });
});

describe('seções do histórico', () => {
  it('só as seções com registro aparecem, com data, título, linhas e autor', () => {
    const secoes = montarSecoes({
      ...vazio,
      notas: [{ data: '2026-11-03T12:00:00Z', tipo: 'evolucao', titulo: 'Sessão 4', texto: 'Melhora da dor.', autor }],
      sinais_vitais: [{ data: '2026-11-03', peso_kg: 62.5, pa_sistolica: 120, pa_diastolica: 80, fc: 72 }],
    });
    expect(secoes.map((s) => s.chave)).toEqual(['notas', 'sinais_vitais']);
    const nota = secoes[0].itens[0];
    expect(nota.data).toBe('03/11/2026');
    expect(nota.titulo).toBe('Sessão 4');
    expect(nota.linhas).toEqual([{ rotulo: 'Registro', valor: 'Melhora da dor.' }, { rotulo: 'Tipo', valor: 'Evolucao' }]);
    expect(nota.autor).toContain('Fisioterapeuta');
    const sinais = secoes[1].itens[0].linhas;
    expect(sinais).toContainEqual({ rotulo: 'Pressão arterial (mmHg)', valor: '120/80' });
    expect(sinais).toContainEqual({ rotulo: 'Peso (kg)', valor: '62,5' });
  });

  it('diagnóstico, teste funcional e MyID ganham título legível', () => {
    const secoes = montarSecoes({
      ...vazio,
      diagnosticos: [{ cid_codigo: 'M25.5', cid_descricao: 'Dor articular', ativo: true }],
      testes_funcionais: [{ teste: 'Timed Up and Go', resultado: 9.5, unidade: 's' }],
      evolucao_myid: [{ numero: 2, pontuacao: 71 }],
    });
    expect(secoes[0].itens[0].titulo).toBe('M25.5 — Dor articular');
    expect(secoes[0].itens[0].linhas).toContainEqual({ rotulo: 'Em vigor', valor: 'Sim' });
    expect(secoes[1].itens[0].linhas).toContainEqual({ rotulo: 'Resultado', valor: '9,5 s' });
    expect(secoes[2].itens[0].titulo).toBe('Avaliação MyID nº 2');
  });

  it('nunca escreve "null", "undefined" ou "[object Object]"', () => {
    const secoes = montarSecoes({
      ...vazio,
      notas: [{ titulo: 'x', texto: null, tipo: null, autor: {} }],
      prescricoes: [{ itens: [{ nome: 'Dipirona', dose: null }], orientacoes: undefined }],
    });
    expect(JSON.stringify(secoes)).not.toMatch(/null|undefined|\[object Object\]/);
  });

  it('lista os dados do cliente e as seções sem registro', () => {
    const linhas = linhasDoCliente({ nome: 'CLARA', cpf: '123', data_nascimento: '1990-02-01', alergias: null, historico_clinico: { cirurgia: 'joelho' } });
    expect(linhas).toContainEqual({ rotulo: 'Nascimento', valor: '01/02/1990' });
    expect(linhas).toContainEqual({ rotulo: 'Histórico clínico informado', valor: 'Cirurgia: joelho' });
    expect(linhas.find((l) => l.rotulo === 'Alergias')).toBeUndefined();
    expect(titulosDasSecoesVazias({ ...vazio, notas: [{ titulo: 'a' }] })).not.toContain('Notas do prontuário');
    expect(titulosDasSecoesVazias(vazio)).toContain('Notas do prontuário');
  });

  it('o nome do arquivo leva o dia da cópia', () => {
    expect(nomeDoArquivoDoHistorico(vazio, 'pdf')).toBe('meu-historico-clinico-2026-12-16.pdf');
    expect(nomeDoArquivoDoHistorico(vazio, 'json')).toBe('meu-historico-clinico-2026-12-16.json');
  });
});
