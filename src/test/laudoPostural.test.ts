import { describe, expect, it } from 'vitest';
import {
  CORTE_CVA_ADULTO, ERRO_DO_METODO_GRAUS, chaveDoItem, classificar, idadeEmAnos, lerDadosDoLaudo, montarItens,
  montarLaudoLiberado, resumoDaRevisao,
} from '@/lib/angular/laudoPostural';

describe('classificar', () => {
  it('desvio de zero: dentro do erro, leve até o dobro, acentuado acima', () => {
    expect(classificar({ id: 'cabeca', graus: ERRO_DO_METODO_GRAUS }, 30).nivel).toBe('dentro_do_erro');
    expect(classificar({ id: 'cabeca', graus: 3.4 }, 30).nivel).toBe('leve');
    expect(classificar({ id: 'ombros', graus: 2 * ERRO_DO_METODO_GRAUS }, 30).nivel).toBe('leve');
    expect(classificar({ id: 'pelve', graus: 6.1 }, 30)).toMatchObject({ nivel: 'acentuado', criterio: 'clinica' });
  });

  it('joelho de frente mede o afastamento da linha reta (180°)', () => {
    expect(classificar({ id: 'joelho-e', graus: 176.3 }, 9)).toMatchObject({ nivel: 'leve', desvio: 3.7 });
    expect(classificar({ id: 'joelho-d', graus: 178.3 }, 9).nivel).toBe('dentro_do_erro');
  });

  it('ângulo craniovertebral só classifica adulto, pelo corte publicado', () => {
    expect(classificar({ id: 'cva', graus: 40 }, 30)).toMatchObject({ nivel: 'acentuado', criterio: 'referencia' });
    expect(classificar({ id: 'cva', graus: CORTE_CVA_ADULTO + 1 }, 30).nivel).toBe('sem_classificacao');
    expect(classificar({ id: 'cva', graus: 40 }, 9).nivel).toBe('sem_classificacao');
    expect(classificar({ id: 'cva', graus: 40 }, null).nivel).toBe('sem_classificacao');
  });

  it('não classifica medidas descritivas, em cm ou sem texto de laudo', () => {
    expect(classificar({ id: 'pelve-perfil', graus: 14 }, 30).nivel).toBe('sem_classificacao');
    expect(classificar({ id: 'retrope-d', graus: 6 }, 30).nivel).toBe('sem_classificacao');
    expect(classificar({ id: 'ombros', graus: 2, unidade: 'cm' }, 30).nivel).toBe('sem_classificacao');
    expect(classificar({ id: 'regua', graus: 10 }, 30).nivel).toBe('sem_classificacao');
  });
});

describe('montarItens e liberação', () => {
  const posicoes = [
    { posicao: 'frente' as const, medidas: [{ id: 'cabeca', graus: 3.4 }, { id: 'regua', graus: 10, unidade: 'cm' as const }, { id: 'joelho-e', graus: 176.3, sentido: 'valgo' }] },
    { posicao: 'perfil_d' as const, medidas: [{ id: 'joelho', graus: 175 }] },
  ];

  it('deixa de fora ferramentas e começa tudo pendente', () => {
    const itens = montarItens(posicoes, 9, {});
    expect(itens.map((i) => i.chave)).toEqual(['frente:cabeca', 'frente:joelho-e', 'perfil_d:joelho']);
    expect(itens.every((i) => i.revisao.estado === 'pendente')).toBe(true);
    expect(itens[1].regiao).toBe('Joelho esquerdo');
    expect(itens[2].regiao).toBe('Joelho de lado');
  });

  it('o cliente só recebe o confirmado e marcado, com o texto do profissional', () => {
    const itens = montarItens(posicoes, 9, {
      [chaveDoItem('frente', 'cabeca')]: { estado: 'confirmado', mostrarCliente: true, achado: '  Cabeça um pouco de lado.  ' },
      [chaveDoItem('frente', 'joelho-e')]: { estado: 'confirmado', mostrarCliente: false },
      [chaveDoItem('perfil_d', 'joelho')]: { estado: 'descartado', mostrarCliente: true },
    });
    expect(resumoDaRevisao(itens)).toEqual({ total: 3, revisados: 3, pendentes: 0, descartados: 1, vaoParaOCliente: 1 });
    const lib = montarLaudoLiberado(itens, new Date('2026-12-14T12:00:00Z'));
    expect(lib.itens).toHaveLength(1);
    expect(lib.itens[0]).toMatchObject({ regiao: 'Cabeça', achado: 'Cabeça um pouco de lado.', valor: '3,4°', nivel: 'leve', vista: 'Frente' });
    expect(lib.itens[0].conduta).toBeTruthy();
  });
});

describe('idadeEmAnos e leitura da nota', () => {
  it('conta anos completos', () => {
    expect(idadeEmAnos('2017-12-15', new Date('2026-12-14T12:00:00'))).toBe(8);
    expect(idadeEmAnos('2017-12-14', new Date('2026-12-14T12:00:00'))).toBe(9);
    expect(idadeEmAnos(null)).toBeNull();
    expect(idadeEmAnos('lixo')).toBeNull();
  });

  it('lê dados_extras de qualquer jeito', () => {
    expect(lerDadosDoLaudo(null)).toBeNull();
    expect(lerDadosDoLaudo({ revisao: {} })).toBeNull();
    expect(lerDadosDoLaudo({ sessao_id: 's1' })).toEqual({ esquema: 1, sessao_id: 's1', revisao: {}, liberado: null });
    expect(lerDadosDoLaudo({ sessao_id: 's1', liberado: { itens: 'x' } })?.liberado).toBeNull();
  });
});

describe('notaVisivelParaCliente', () => {
  it('esconde a análise crua e o laudo em revisão', async () => {
    const { notaVisivelParaCliente } = await import('@/lib/angular/laudoPostural');
    expect(notaVisivelParaCliente({ tipo: 'analise_angular' })).toBe(false);
    expect(notaVisivelParaCliente({ tipo: 'laudo_postural', dados_extras: { sessao_id: 's', revisao: {}, liberado: null } })).toBe(false);
    expect(notaVisivelParaCliente({ tipo: 'laudo_postural', dados_extras: { sessao_id: 's', revisao: {}, liberado: { liberadoEm: 'x', itens: [] } } })).toBe(true);
    expect(notaVisivelParaCliente({ tipo: 'sessao' })).toBe(true);
  });
});

describe('exame postural no histórico e na avaliação', () => {
  it('guarda as fotos no caminho do cliente e lê de volta', async () => {
    const { caminhoDaFotoPostural } = await import('@/lib/angular/laudoPostural');
    expect(caminhoDaFotoPostural('p1', 's1', 'frente')).toBe('p1/postural/s1/frente.jpg');
    const d = lerDadosDoLaudo({ sessao_id: 's1', revisao: {}, liberado: null, fotos: { frente: 'p1/postural/s1/frente.jpg' } });
    expect(d?.fotos).toEqual({ frente: 'p1/postural/s1/frente.jpg' });
    expect(lerDadosDoLaudo({ sessao_id: 's1' })?.fotos).toBeUndefined();
  });

  it('monta a linha da avaliação com o texto revisado e não repete', async () => {
    const { linhaParaAvaliacao, acrescentarNaAvaliacao, SECAO_ACHADOS_EXAMES } = await import('@/lib/angular/laudoPostural');
    const [item] = montarItens([{ posicao: 'frente', medidas: [{ id: 'pelve', graus: 6.1 }] }], 30, {
      [chaveDoItem('frente', 'pelve')]: { estado: 'confirmado', mostrarCliente: true, causa: 'Trendelenburg positivo à esquerda' },
    });
    const linha = linhaParaAvaliacao(item, new Date(2026, 11, 14));
    expect(linha).toContain('Avaliação postural por foto (14/12/2026)');
    expect(linha).toContain('6,1° (acentuado), confirmado no exame físico');
    expect(linha).toContain('Causa: Trendelenburg positivo à esquerda');

    const original = { resumo_clinico: 'x', _secoes: { editadas: { dor: 'EVA 4', [SECAO_ACHADOS_EXAMES]: '• antigo' } } };
    const uma = acrescentarNaAvaliacao(original, linha);
    const duas = acrescentarNaAvaliacao(uma, linha);
    const editadas = (duas._secoes as { editadas: Record<string, string> }).editadas;
    expect(editadas[SECAO_ACHADOS_EXAMES]).toBe(`• antigo\n${linha}`);
    expect(editadas.dor).toBe('EVA 4');
    expect(duas.resumo_clinico).toBe('x');
    expect(original._secoes.editadas[SECAO_ACHADOS_EXAMES]).toBe('• antigo');
    expect(acrescentarNaAvaliacao(null, linha)).toEqual({ _secoes: { editadas: { [SECAO_ACHADOS_EXAMES]: linha } } });
  });
});
