import { describe, expect, it } from 'vitest';
import { arquivadaDesde, comMarcaDeArquivo, lerMarcaDeArquivo, semMarcaDeArquivo } from '@/lib/angular/arquivada';
import { juntarAvaliacoes, separarArquivadas, type ExamePostural } from '@/lib/angular/avaliacoes';
import { lerDadosDoLaudo } from '@/lib/angular/laudoPostural';
import { agruparPorSessao, lerDadosExtras, type NotaDeAnalise } from '@/lib/angular/sessao';

const PREVISTAS = ['frente', 'perfil_d', 'perfil_e', 'costas'];
const EU = 'prof-1';
const MARCA = { em: '2026-12-23T10:00:00.000Z', por: EU };

const nota = (id: string, sessao: string, quando: string, vista: 'frente' | 'costas', extra: Record<string, unknown> = {}): NotaDeAnalise => ({
  id, created_at: quando, terapeuta_id: EU,
  dados_extras: {
    vista, esquema: 2, metodo: 'marcacao_manual', versao_pontos: 3,
    medidas: [{ id: 'ombros', graus: 3, texto: 'Linha dos ombros: 3,0°.' }],
    sessao: { id: sessao, ordem: 1, previstas: PREVISTAS, iniciadaEm: quando },
    ...extra,
  },
});
const laudo = (sessao: string, extra: Record<string, unknown> = {}): ExamePostural => ({
  id: `laudo-${sessao}`, criadaEm: '2026-12-21T13:00:00.000Z', autorId: EU,
  dados: { esquema: 1, sessao_id: sessao, revisao: {}, liberado: null, ...extra },
});

describe('Marca de avaliação arquivada (dentro do dados_extras da nota)', () => {
  it('lê a marca quando tem a data; o autor é opcional', () => {
    expect(lerMarcaDeArquivo({ arquivada: MARCA })).toEqual(MARCA);
    expect(lerMarcaDeArquivo({ arquivada: { em: MARCA.em } })).toEqual({ em: MARCA.em });
  });

  it('sem marca, ou marca que não é uma data escrita, a nota não está arquivada', () => {
    for (const v of [null, undefined, 'texto', 7, [], {}, { arquivada: null }, { arquivada: true }, { arquivada: 'sim' }, { arquivada: [] }, { arquivada: {} }, { arquivada: { em: '' } }, { arquivada: { em: '   ' } }, { arquivada: { em: 12 } }]) {
      expect(lerMarcaDeArquivo(v)).toBeNull();
    }
  });

  it('o autor só vale se for um texto não vazio', () => {
    expect(lerMarcaDeArquivo({ arquivada: { em: MARCA.em, por: 7 } })).toEqual({ em: MARCA.em });
    expect(lerMarcaDeArquivo({ arquivada: { em: MARCA.em, por: '' } })).toEqual({ em: MARCA.em });
  });

  it('marcar acrescenta só a marca, sem mexer no resto nem no objeto de origem', () => {
    const origem = { vista: 'frente', medidas: [{ id: 'ombros', graus: 3 }], sessao: { id: 's1' } };
    const marcado = comMarcaDeArquivo(origem, MARCA);
    expect(marcado).toEqual({ ...origem, arquivada: MARCA });
    expect(origem).not.toHaveProperty('arquivada');
    expect(marcado.medidas).toBe(origem.medidas);
  });

  it('marcar uma nota sem conteúdo cria o objeto; marcar de novo troca a marca antiga', () => {
    expect(comMarcaDeArquivo(null, MARCA)).toEqual({ arquivada: MARCA });
    expect(comMarcaDeArquivo({ arquivada: { em: '2026-01-01T00:00:00.000Z' } }, MARCA)).toEqual({ arquivada: MARCA });
  });

  it('tirar a marca devolve o conteúdo como era, sem tocar no objeto de origem', () => {
    const original = { vista: 'frente', medidas: [{ id: 'ombros', graus: 3 }] };
    const marcado = comMarcaDeArquivo(original, MARCA);
    expect(semMarcaDeArquivo(marcado)).toEqual(original);
    expect(marcado).toHaveProperty('arquivada');
    expect(semMarcaDeArquivo(original)).toEqual(original);
    expect(semMarcaDeArquivo(null)).toEqual({});
  });

  it('a data da avaliação é a mais antiga entre as notas (uma nota marcada depois não muda o dia em que se arquivou)', () => {
    expect(arquivadaDesde([{ em: '2026-12-24T10:00:00.000Z' }, { em: '2026-12-22T08:00:00.000Z' }, null, undefined, { em: '2026-12-23T10:00:00.000Z' }])).toBe('2026-12-22T08:00:00.000Z');
  });

  it('sem nenhuma marca, não está arquivada; marca com data ilegível ainda arquiva, e a legível vence', () => {
    expect(arquivadaDesde([])).toBeNull();
    expect(arquivadaDesde([null, undefined])).toBeNull();
    expect(arquivadaDesde([{ em: 'ontem' }])).toBe('ontem');
    expect(arquivadaDesde([{ em: 'ontem' }, { em: '2026-12-22T08:00:00.000Z' }])).toBe('2026-12-22T08:00:00.000Z');
  });
});

describe('A marca chega às listas', () => {
  it('a nota de uma posição com a marca é lida; sem ela, nada muda no que já era lido', () => {
    expect(lerDadosExtras(nota('a1', 's1', '2026-12-21T12:00:00.000Z', 'frente', { arquivada: MARCA }).dados_extras).arquivada).toEqual(MARCA);
    expect(lerDadosExtras(nota('a1', 's1', '2026-12-21T12:00:00.000Z', 'frente').dados_extras)).not.toHaveProperty('arquivada');
  });

  it('a sessão fica arquivada se qualquer posição tem a marca, com a data mais antiga', () => {
    const [s] = agruparPorSessao([
      nota('a1', 's1', '2026-12-21T12:00:00.000Z', 'frente'),
      nota('a2', 's1', '2026-12-21T12:05:00.000Z', 'costas', { arquivada: { em: '2026-12-25T09:00:00.000Z' } }),
      nota('a3', 's1', '2026-12-21T12:09:00.000Z', 'costas', { arquivada: { em: '2026-12-23T09:00:00.000Z' } }),
    ]);
    expect(s.arquivadaEm).toBe('2026-12-23T09:00:00.000Z');
  });

  it('sessão sem marca em nenhuma posição não tem a chave de arquivada', () => {
    const [s] = agruparPorSessao([nota('a1', 's1', '2026-12-21T12:00:00.000Z', 'frente')]);
    expect(s).not.toHaveProperty('arquivadaEm');
  });

  it('o laudo guarda a marca ao ser lido; sem ela, não ganha a chave', () => {
    const base = { esquema: 1, sessao_id: 's1', revisao: {}, liberado: null };
    expect(lerDadosDoLaudo({ ...base, arquivada: MARCA })?.arquivada).toEqual(MARCA);
    expect(lerDadosDoLaudo(base)).not.toHaveProperty('arquivada');
  });

  it('a avaliação fica arquivada pela marca de uma posição, só pela do laudo, ou pela do laudo sem notas das posições', () => {
    const sessoes = agruparPorSessao([
      nota('a1', 's1', '2026-12-21T12:00:00.000Z', 'frente', { arquivada: MARCA }),
      nota('b1', 's2', '2026-12-22T12:00:00.000Z', 'frente'),
      nota('c1', 's3', '2026-12-23T12:00:00.000Z', 'frente'),
    ]);
    const lista = juntarAvaliacoes(sessoes, [laudo('s2', { arquivada: { em: '2026-12-26T00:00:00.000Z' } }), laudo('s9', { arquivada: MARCA })]);
    const porId = Object.fromEntries(lista.map((a) => [a.id, a.arquivadaEm]));
    expect(porId).toEqual({ s1: MARCA.em, s2: '2026-12-26T00:00:00.000Z', s3: undefined, s9: MARCA.em });
  });

  it('separa as arquivadas das em uso e mantém a ordem de cada lista (a mais recente primeiro)', () => {
    const sessoes = agruparPorSessao([
      nota('a1', 's1', '2026-12-21T12:00:00.000Z', 'frente', { arquivada: MARCA }),
      nota('b1', 's2', '2026-12-22T12:00:00.000Z', 'frente'),
      nota('c1', 's3', '2026-12-23T12:00:00.000Z', 'frente', { arquivada: MARCA }),
      nota('d1', 's4', '2026-12-24T12:00:00.000Z', 'frente'),
    ]);
    const { ativas, arquivadas } = separarArquivadas(juntarAvaliacoes(sessoes, []));
    expect(ativas.map((a) => a.id)).toEqual(['s4', 's2']);
    expect(arquivadas.map((a) => a.id)).toEqual(['s3', 's1']);
  });

  it('sem nada arquivado, todas ficam em uso', () => {
    const sessoes = agruparPorSessao([nota('a1', 's1', '2026-12-21T12:00:00.000Z', 'frente')]);
    expect(separarArquivadas(juntarAvaliacoes(sessoes, []))).toMatchObject({ arquivadas: [], ativas: [{ id: 's1' }] });
  });
});
