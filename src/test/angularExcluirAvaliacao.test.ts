import { beforeEach, describe, expect, it, vi } from 'vitest';
import { criarBancoFalso, type BancoFalso, type Linha } from './helpers/bancoFalso';

// Pasta de exames de mentira: guarda só os nomes dos arquivos e deixa o teste simular a falha de cada passo da exclusão.
const h = vi.hoisted(() => ({
  banco: null as unknown as BancoFalso,
  objetos: new Set<string>(),
  ordem: [] as string[],
  erroAoRemover: false,
  remocaoSemEfeito: false,
  erroAoListar: false,
  leituraQuebrada: false,
  listagens: 0,
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (t: string) => {
      if (h.leituraQuebrada) throw new Error('sem rede');
      return h.banco.from(t);
    },
    storage: {
      from: (bucket: string) => ({
        remove: async (caminhos: string[]) => {
          h.ordem.push(`fotos:${bucket}`);
          if (h.erroAoRemover) return { data: null, error: { message: 'recusou' } };
          const removidos = caminhos.filter((c) => h.objetos.has(c));
          if (!h.remocaoSemEfeito) removidos.forEach((c) => h.objetos.delete(c));
          return { data: removidos.map((name) => ({ name })), error: null };
        },
        list: async (pasta: string) => {
          h.listagens += 1;
          if (h.erroAoListar) return { data: null, error: { message: 'sem rede' } };
          return { data: [...h.objetos].filter((c) => c.startsWith(`${pasta}/`)).map((c) => ({ name: c.slice(pasta.length + 1) })), error: null };
        },
      }),
    },
  },
}));

import {
  excluirAvaliacaoPostural, planejarExclusao, sessaoDaNota, textoDaExclusao, TEXTO_DO_ERRO_DA_EXCLUSAO, type NotaParaExcluir,
} from '@/lib/angular/excluirAvaliacao';

const PREVISTAS = ['frente', 'perfil_d', 'perfil_e', 'costas'];
const EU = 'prof-1';
const OUTRO = 'prof-2';

const posicao = (id: string, sessao: string, autor: string, vista: 'frente' | 'perfil', quando: string, extra: Record<string, unknown> = {}, paciente = 'p1'): Linha => ({
  id, paciente_id: paciente, tipo: 'analise_angular', terapeuta_id: autor, referencia_id: sessao, created_at: quando,
  dados_extras: {
    vista, ...(vista === 'perfil' ? { lado_perfil: 'D' } : {}), esquema: 2, metodo: 'marcacao_manual', versao_pontos: 3,
    medidas: [{ id: vista === 'frente' ? 'ombros' : 'cva', graus: 3, texto: 'Linha dos ombros: 3,0°.' }],
    sessao: { id: sessao, ordem: 1, previstas: PREVISTAS, iniciadaEm: quando },
    ...extra,
  },
});
const laudo = (id: string, sessao: string, autor: string, extra: Record<string, unknown> = {}): Linha => ({
  id, paciente_id: 'p1', tipo: 'laudo_postural', terapeuta_id: autor, referencia_id: sessao, created_at: '2026-12-21T13:00:00.000Z',
  dados_extras: { esquema: 1, sessao_id: sessao, revisao: {}, liberado: null, ...extra },
});

const FOTO_FRENTE = 'p1/postural/s1/frente.jpg';
const FOTO_PERFIL = 'p1/postural/s1/perfil_d.jpg';

function montar(extras: Linha[] = []) {
  h.banco = criarBancoFalso({
    notas_prontuario: [
      posicao('a1', 's1', EU, 'frente', '2026-12-21T12:00:00.000Z', { foto: FOTO_FRENTE }),
      posicao('a2', 's1', EU, 'perfil', '2026-12-21T12:05:00.000Z', { foto: FOTO_PERFIL }),
      laudo('l1', 's1', EU, { fotos: { frente: FOTO_FRENTE, perfil_d: FOTO_PERFIL } }),
      posicao('a3', 's3', EU, 'frente', '2026-11-16T12:00:00.000Z', { foto: 'p1/postural/s3/frente.jpg' }),
      posicao('b1', 's2', OUTRO, 'frente', '2026-10-12T12:00:00.000Z'),
      posicao('x1', 's1', EU, 'frente', '2026-12-21T12:00:00.000Z', {}, 'p2'),
      ...extras,
    ],
  });
  h.objetos = new Set([FOTO_FRENTE, FOTO_PERFIL, 'p1/postural/s3/frente.jpg', 'p2/postural/s1/frente.jpg']);
}
const ids = () => (h.banco.tabelas.notas_prontuario ?? []).map((n) => n.id).sort();
const apagou = () => h.banco.escritas().filter((o) => o.tipo === 'delete');

beforeEach(() => {
  h.ordem = []; h.erroAoRemover = false; h.remocaoSemEfeito = false; h.erroAoListar = false; h.leituraQuebrada = false; h.listagens = 0;
  montar();
});

describe('Excluir avaliação: o que é apagado (planejarExclusao)', () => {
  const notas = () => (h.banco.tabelas.notas_prontuario ?? []) as unknown as (NotaParaExcluir & { tipo: string; paciente_id: string })[];
  // `quem` é um objeto de propósito: passar `undefined` direto cairia no valor padrão em vez de simular "ninguém logado".
  const plano = (sessaoId: string, quem: { userId: string | undefined } = { userId: EU }) => planejarExclusao({
    pacienteId: 'p1', sessaoId, userId: quem.userId,
    analises: notas().filter((n) => n.tipo === 'analise_angular' && n.paciente_id === 'p1'),
    laudos: notas().filter((n) => n.tipo === 'laudo_postural' && n.paciente_id === 'p1'),
  });

  it('junta as notas das posições, a do laudo e as fotos da sessão, e resume o que vai sumir', () => {
    const r = plano('s1');
    if (!('plano' in r)) throw new Error('esperava um plano');
    expect(r.plano.notasDasPosicoes.sort()).toEqual(['a1', 'a2']);
    expect(r.plano.notasDoLaudo).toEqual(['l1']);
    expect(r.plano.resumo).toEqual({ data: '21/12/2026', posicoes: 2, fotos: 2, laudo: 'em_revisao' });
    // as quatro fotos de sempre da sessão (mesmo as que a nota não registra) e as registradas, sem repetir
    expect([...r.plano.caminhosDasFotos].sort()).toEqual([
      'p1/postural/s1/costas.jpg', 'p1/postural/s1/frente.jpg', 'p1/postural/s1/perfil_d.jpg', 'p1/postural/s1/perfil_e.jpg',
    ]);
  });

  it('não leva a nota de outra sessão nem a de outro paciente', () => {
    const r = plano('s1');
    if (!('plano' in r)) throw new Error('esperava um plano');
    expect([...r.plano.notasDasPosicoes, ...r.plano.notasDoLaudo]).not.toContain('a3');
    expect([...r.plano.notasDasPosicoes, ...r.plano.notasDoLaudo]).not.toContain('x1');
  });

  it('avaliação antiga de uma posição só: o id da sessão é o id da própria nota, sem foto nem laudo', () => {
    montar([{ ...posicao('antiga', 'ignorada', EU, 'frente', '2026-10-01T12:00:00.000Z'), referencia_id: null, dados_extras: { vista: 'frente', medidas: [{ id: 'ombros', graus: 4, texto: 't' }] } }]);
    const r = plano('antiga');
    if (!('plano' in r)) throw new Error('esperava um plano');
    expect(r.plano.notasDasPosicoes).toEqual(['antiga']);
    expect(r.plano.notasDoLaudo).toEqual([]);
    expect(r.plano.resumo).toEqual({ data: '01/10/2026', posicoes: 1, fotos: 0, laudo: 'sem' });
  });

  it('nota da sessão sem nenhuma medida (a lista a esconde) também sai, mas não conta como posição', () => {
    montar([{ ...posicao('vazia', 's1', EU, 'frente', '2026-12-21T12:09:00.000Z'), dados_extras: { vista: 'costas', medidas: [], sessao: { id: 's1', ordem: 3, previstas: PREVISTAS, iniciadaEm: '2026-12-21T12:00:00.000Z' } } }]);
    const r = plano('s1');
    if (!('plano' in r)) throw new Error('esperava um plano');
    expect(r.plano.notasDasPosicoes).toContain('vazia');
    expect(r.plano.resumo.posicoes).toBe(2);
  });

  it('laudo já liberado ao cliente aparece no resumo', () => {
    montar();
    const l = (h.banco.tabelas.notas_prontuario ?? []).find((n) => n.id === 'l1')!;
    l.dados_extras = { ...l.dados_extras, liberado: { liberadoEm: '2026-12-22T10:00:00Z', itens: [] } };
    const r = plano('s1');
    if (!('plano' in r)) throw new Error('esperava um plano');
    expect(r.plano.resumo.laudo).toBe('liberado');
  });

  it('só sobrou o laudo (as notas das posições já foram apagadas): ainda dá para excluir', () => {
    h.banco.tabelas.notas_prontuario = (h.banco.tabelas.notas_prontuario ?? []).filter((n) => !['a1', 'a2'].includes(n.id));
    const r = plano('s1');
    if (!('plano' in r)) throw new Error('esperava um plano');
    expect(r.plano.notasDasPosicoes).toEqual([]);
    expect(r.plano.notasDoLaudo).toEqual(['l1']);
    expect(r.plano.resumo).toMatchObject({ posicoes: 0, laudo: 'em_revisao', data: '21/12/2026' });
  });

  it('uma nota de outro profissional, mesmo só o laudo, bloqueia a exclusão inteira', () => {
    expect(plano('s2')).toEqual({ erro: 'avaliacao_de_outro' });
    montar();
    (h.banco.tabelas.notas_prontuario ?? []).find((n) => n.id === 'l1')!.terapeuta_id = OUTRO;
    expect(plano('s1')).toEqual({ erro: 'avaliacao_de_outro' });
  });

  it('sem saber quem está pedindo, ou com a nota sem autor, não apaga', () => {
    expect(plano('s1', { userId: undefined })).toEqual({ erro: 'avaliacao_de_outro' });
    montar();
    delete (h.banco.tabelas.notas_prontuario ?? []).find((n) => n.id === 'a1')!.terapeuta_id;
    expect(plano('s1')).toEqual({ erro: 'avaliacao_de_outro' });
  });

  it('avaliação que não existe (já excluída em outro lugar)', () => {
    expect(plano('nao-existe')).toEqual({ erro: 'sem_avaliacao' });
  });

  it('só apaga fotos da pasta desta avaliação: caminho de outro lugar, ou com "..", fica de fora', () => {
    montar([
      { ...posicao('malvada', 's9', EU, 'frente', '2026-12-01T12:00:00.000Z', { foto: 'p1/postural/s1/frente.jpg' }) },
      { ...posicao('sobe', 's8', EU, 'frente', '2026-12-02T12:00:00.000Z', { foto: 'p1/postural/s8/../s1/frente.jpg' }) },
    ]);
    const a = plano('s9');
    if (!('plano' in a)) throw new Error('esperava um plano');
    expect(a.plano.resumo.fotos).toBe(0);
    expect(a.plano.caminhosDasFotos.every((c) => c.startsWith('p1/postural/s9/'))).toBe(true);
    const b = plano('s8');
    if (!('plano' in b)) throw new Error('esperava um plano');
    expect(b.plano.resumo.fotos).toBe(0);
  });
});

describe('Excluir avaliação: o texto da confirmação', () => {
  it('quatro posições, quatro fotos e laudo em revisão: o texto do desenho aprovado', () => {
    const t = textoDaExclusao({ data: '21/12/2026', posicoes: 4, fotos: 4, laudo: 'em_revisao' });
    expect(t.titulo).toBe('Excluir a avaliação de 21/12/2026 (4 posições)?');
    expect(t.texto).toBe('Vai apagar as medidas das 4 posições, as 4 fotos com as marcações e o laudo (ainda em revisão). Não dá para desfazer.');
    expect(t.avisoDoLaudo).toBeNull();
  });

  it('laudo liberado ao cliente ganha o aviso de que o cliente deixa de vê-lo', () => {
    const t = textoDaExclusao({ data: '16/11/2026', posicoes: 4, fotos: 4, laudo: 'liberado' });
    expect(t.texto).toContain('o laudo (já liberado ao cliente)');
    expect(t.avisoDoLaudo).toBe('O laudo já foi liberado: o cliente deixa de vê-lo no app.');
  });

  it('uma posição, sem foto e sem laudo: só fala do que existe', () => {
    const t = textoDaExclusao({ data: '12/10/2026', posicoes: 1, fotos: 0, laudo: 'sem' });
    expect(t.titulo).toBe('Excluir a avaliação de 12/10/2026 (1 posição)?');
    expect(t.texto).toBe('Vai apagar as medidas da posição. Não dá para desfazer.');
  });

  it('uma foto só, e laudo sem posições, e data desconhecida', () => {
    expect(textoDaExclusao({ data: '12/10/2026', posicoes: 1, fotos: 1, laudo: 'sem' }).texto).toBe('Vai apagar as medidas da posição e a foto com as marcações. Não dá para desfazer.');
    expect(textoDaExclusao({ data: '', posicoes: 0, fotos: 0, laudo: 'em_revisao' })).toMatchObject({
      titulo: 'Excluir a avaliação?', texto: 'Vai apagar o laudo (ainda em revisão). Não dá para desfazer.',
    });
    expect(textoDaExclusao({ data: '', posicoes: 0, fotos: 0, laudo: 'sem' }).texto).toBe('Vai apagar tudo o que foi guardado desta avaliação. Não dá para desfazer.');
  });
});

describe('Excluir avaliação: apagar de verdade (notas, laudo e fotos)', () => {
  const pedir = (sessaoId = 's1', quem: { userId: string | undefined } = { userId: EU }) => excluirAvaliacaoPostural({ pacienteId: 'p1', sessaoId, userId: quem.userId });

  it('apaga as notas das posições, o laudo e as fotos da avaliação, e só delas', async () => {
    const r = await pedir();
    expect(r).toEqual({ ok: true, notas: 3, fotos: 2 });
    expect(ids()).toEqual(['a3', 'b1', 'x1']);
    expect([...h.objetos].sort()).toEqual(['p1/postural/s3/frente.jpg', 'p2/postural/s1/frente.jpg']);
  });

  it('apaga as fotos antes das notas e as notas num comando só', async () => {
    h.banco.antesDeEscrever((op) => { if (op.tipo === 'delete') h.ordem.push('notas'); });
    await pedir();
    expect(h.ordem).toEqual(['fotos:exames-clientes', 'notas']);
    expect(apagou()).toHaveLength(1);
    expect(apagou()[0].filtros).toContainEqual(['eq', 'paciente_id', 'p1']);
  });

  it('avaliação de outro profissional: não apaga nada, nem as fotos', async () => {
    h.objetos.add('p1/postural/s2/frente.jpg');
    const r = await pedir('s2');
    expect(r).toEqual({ ok: false, erro: 'avaliacao_de_outro' });
    expect(h.banco.escritas()).toEqual([]);
    expect(h.ordem).toEqual([]);
    expect(h.objetos.has('p1/postural/s2/frente.jpg')).toBe(true);
    expect(ids()).toContain('b1');
  });

  it('as fotos não saíram (erro ao remover): as notas ficam, para tentar de novo', async () => {
    h.erroAoRemover = true;
    expect(await pedir()).toEqual({ ok: false, erro: 'fotos_nao_removidas' });
    expect(h.banco.escritas()).toEqual([]);
    expect(ids()).toContain('a1');
  });

  it('o pedido de remover as fotos falhou: para ali, sem nem olhar a pasta', async () => {
    h.erroAoRemover = true;
    await pedir();
    expect(h.listagens).toBe(0);
  });

  it('com as fotos fora, olha a pasta uma vez antes de apagar as notas', async () => {
    expect(await pedir()).toMatchObject({ ok: true });
    expect(h.listagens).toBe(1);
  });

  it('a regra de acesso deixou a foto no lugar sem avisar: a pasta ainda tem arquivo, então as notas ficam', async () => {
    h.remocaoSemEfeito = true;
    expect(await pedir()).toEqual({ ok: false, erro: 'fotos_nao_removidas' });
    expect(h.banco.escritas()).toEqual([]);
    expect(ids()).toEqual(['a1', 'a2', 'a3', 'b1', 'l1', 'x1']);
  });

  it('não conseguiu olhar a pasta depois de remover: não arrisca apagar as notas', async () => {
    h.erroAoListar = true;
    expect(await pedir()).toEqual({ ok: false, erro: 'fotos_nao_removidas' });
    expect(h.banco.escritas()).toEqual([]);
  });

  it('o banco recusou apagar as notas: avisa, e a avaliação continua na lista para nova tentativa', async () => {
    h.banco.falharEscritaQuando((op) => op.tipo === 'delete');
    expect(await pedir()).toEqual({ ok: false, erro: 'falhou' });
    expect(ids()).toContain('a1');
    h.banco.falharEscritaQuando(null);
    const outra = await pedir();
    expect(outra).toEqual({ ok: true, notas: 3, fotos: 0 });
    expect(ids()).toEqual(['a3', 'b1', 'x1']);
  });

  it('uma nota sumiu no meio do caminho (outra tela apagou): confere o total e avisa em vez de dizer que deu certo', async () => {
    h.banco.antesDeEscrever((op) => {
      if (op.tipo === 'delete') h.banco.tabelas.notas_prontuario = (h.banco.tabelas.notas_prontuario ?? []).filter((n) => n.id !== 'a2');
    });
    expect(await pedir()).toEqual({ ok: false, erro: 'falhou' });
  });

  it('sem rede na leitura: nada é apagado', async () => {
    h.leituraQuebrada = true;
    expect(await pedir()).toEqual({ ok: false, erro: 'falhou' });
    expect(h.ordem).toEqual([]);
    expect([...h.objetos]).toHaveLength(4);
  });

  it('sem usuário ou sem avaliação: não faz nem a consulta', async () => {
    expect(await pedir('s1', { userId: undefined })).toEqual({ ok: false, erro: 'falhou' });
    expect(await excluirAvaliacaoPostural({ pacienteId: '', sessaoId: 's1', userId: EU })).toEqual({ ok: false, erro: 'falhou' });
    expect(h.banco.operacoes).toEqual([]);
  });

  it('avaliação que já não existe', async () => {
    expect(await pedir('nao-existe')).toEqual({ ok: false, erro: 'sem_avaliacao' });
    expect(h.banco.escritas()).toEqual([]);
  });

  it('cada erro tem uma frase para o profissional, sem termo técnico', () => {
    expect(Object.keys(TEXTO_DO_ERRO_DA_EXCLUSAO).sort()).toEqual(['avaliacao_de_outro', 'falhou', 'fotos_nao_removidas', 'sem_avaliacao']);
    for (const frase of Object.values(TEXTO_DO_ERRO_DA_EXCLUSAO)) expect(frase).not.toMatch(/RLS|storage|bucket|policy|null/i);
  });
});

describe('Qual avaliação um registro do prontuário aponta (sessaoDaNota)', () => {
  it('a nota de uma posição aponta para a sessão dela', () => {
    expect(sessaoDaNota({ id: 'a1', tipo: 'analise_angular', referencia_id: 's1', dados_extras: posicao('a1', 's1', EU, 'frente', '2026-12-21T12:00:00.000Z').dados_extras })).toBe('s1');
  });

  it('a nota antiga de uma posição só, sem sessão, é a própria avaliação: vale o id da nota', () => {
    expect(sessaoDaNota({ id: 'antiga', tipo: 'analise_angular', referencia_id: null, dados_extras: { vista: 'frente', medidas: [{ id: 'ombros', graus: 4, texto: 't' }] } })).toBe('antiga');
  });

  it('o laudo aponta para a sessão que guarda; sem ela no conteúdo, vale a referência da nota', () => {
    expect(sessaoDaNota({ id: 'l1', tipo: 'laudo_postural', referencia_id: 'outra', dados_extras: { esquema: 1, sessao_id: 's1', revisao: {}, liberado: null } })).toBe('s1');
    expect(sessaoDaNota({ id: 'l2', tipo: 'laudo_postural', referencia_id: 's2', dados_extras: { revisao: {} } })).toBe('s2');
    expect(sessaoDaNota({ id: 'l3', tipo: 'laudo_postural', referencia_id: null, dados_extras: null })).toBeNull();
  });

  it('vídeo, análise livre e as demais notas não são avaliação: continuam sendo apagadas uma a uma', () => {
    expect(sessaoDaNota({ id: 'v1', tipo: 'analise_angular', referencia_id: null, dados_extras: { vista: 'livre', medidas: [{ id: 'cobb', graus: 40 }] } })).toBeNull();
    expect(sessaoDaNota({ id: 'v2', tipo: 'analise_angular', referencia_id: null, dados_extras: { medidas: [] } })).toBeNull();
    expect(sessaoDaNota({ id: 'v3', tipo: 'analise_angular', referencia_id: null, dados_extras: null })).toBeNull();
    expect(sessaoDaNota({ id: 'n1', tipo: 'soap_note', referencia_id: 's1', dados_extras: null })).toBeNull();
    expect(sessaoDaNota({ id: 'n2', tipo: 'evolucao', referencia_id: 's1', dados_extras: { sessao: { id: 's1' } } })).toBeNull();
  });
});
