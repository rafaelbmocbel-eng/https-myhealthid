import { beforeEach, describe, expect, it, vi } from 'vitest';
import { criarBancoFalso, type BancoFalso, type Linha } from './helpers/bancoFalso';

const h = vi.hoisted(() => ({ banco: null as unknown as BancoFalso, leituraQuebrada: false }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (t: string) => {
      if (h.leituraQuebrada) throw new Error('sem rede');
      return h.banco.from(t);
    },
  },
}));

import type { Avaliacao } from '@/lib/angular/avaliacoes';
import {
  MOTIVO_DE_NAO_ARQUIVAR, MOTIVO_DE_NAO_RESTAURAR, TEXTO_DO_ERRO_DO_ARQUIVO, alterarArquivoDaAvaliacao, planejarArquivamento, textoDoArquivo,
} from '@/lib/angular/arquivarAvaliacao';
import { lerMarcaDeArquivo } from '@/lib/angular/arquivada';
import type { NotaParaExcluir } from '@/lib/angular/excluirAvaliacao';

const PREVISTAS = ['frente', 'perfil_d', 'perfil_e', 'costas'];
const EU = 'prof-1';
const OUTRO = 'prof-2';
const AGORA = '2026-12-24T09:30:00.000Z';
const ANTES = '2026-12-20T08:00:00.000Z';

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
  dados_extras: { esquema: 1, sessao_id: sessao, revisao: { 'frente:ombros': { estado: 'confirmado', mostrarCliente: true } }, liberado: null, ...extra },
});

function montar(extras: Linha[] = []) {
  h.banco = criarBancoFalso({
    notas_prontuario: [
      posicao('a1', 's1', EU, 'frente', '2026-12-21T12:00:00.000Z', { foto: 'p1/postural/s1/frente.jpg' }),
      posicao('a2', 's1', EU, 'perfil', '2026-12-21T12:05:00.000Z'),
      laudo('l1', 's1', EU, { fotos: { frente: 'p1/postural/s1/frente.jpg' } }),
      posicao('a3', 's3', EU, 'frente', '2026-11-16T12:00:00.000Z'),
      posicao('b1', 's2', OUTRO, 'frente', '2026-10-12T12:00:00.000Z'),
      posicao('x1', 's1', EU, 'frente', '2026-12-21T12:00:00.000Z', {}, 'p2'),
      ...extras,
    ],
  });
}
const linha = (id: string) => (h.banco.tabelas.notas_prontuario ?? []).find((n) => n.id === id)!;
const marca = (id: string) => lerMarcaDeArquivo(linha(id).dados_extras);
const gravacoes = () => h.banco.escritas().filter((o) => o.tipo === 'update');

beforeEach(() => { h.leituraQuebrada = false; montar(); });

describe('Arquivar avaliação: o que é marcado (planejarArquivamento)', () => {
  const notas = () => (h.banco.tabelas.notas_prontuario ?? []) as unknown as (NotaParaExcluir & { tipo: string; paciente_id: string })[];
  // `quem` é um objeto de propósito: passar `undefined` direto cairia no valor padrão em vez de simular "ninguém logado".
  const plano = (sessaoId: string, acao: 'arquivar' | 'restaurar', quem: { userId: string | undefined } = { userId: EU }) => planejarArquivamento({
    sessaoId, userId: quem.userId, acao, agora: AGORA,
    analises: notas().filter((n) => n.tipo === 'analise_angular' && n.paciente_id === 'p1'),
    laudos: notas().filter((n) => n.tipo === 'laudo_postural' && n.paciente_id === 'p1'),
  });
  const alteracoes = (r: ReturnType<typeof plano>) => {
    if (!('alteracoes' in r)) throw new Error('esperava alterações');
    return r.alteracoes;
  };

  it('arquivar marca as notas das posições e a do laudo, com a data e quem arquivou', () => {
    const a = alteracoes(plano('s1', 'arquivar'));
    expect(a.map((x) => x.id).sort()).toEqual(['a1', 'a2', 'l1']);
    for (const x of a) expect(x.depois).toMatchObject({ arquivada: { em: AGORA, por: EU } });
  });

  it('o resto do conteúdo de cada nota continua igual (medidas, sessão, fotos, revisão do laudo)', () => {
    const a = alteracoes(plano('s1', 'arquivar'));
    for (const x of a) {
      const { arquivada, ...resto } = x.depois as Record<string, unknown>;
      expect(arquivada).toBeDefined();
      expect(resto).toEqual(x.antes);
    }
  });

  it('não leva a nota de outra sessão nem a de outro paciente', () => {
    const ids = alteracoes(plano('s1', 'arquivar')).map((x) => x.id);
    expect(ids).not.toContain('a3');
    expect(ids).not.toContain('x1');
    expect(ids).not.toContain('b1');
  });

  it('já arquivada por inteiro: arquivar de novo não tem nada a regravar (a data de quem arquivou não muda)', () => {
    montar();
    for (const id of ['a1', 'a2', 'l1']) linha(id).dados_extras = { ...linha(id).dados_extras, arquivada: { em: ANTES, por: EU } };
    expect(alteracoes(plano('s1', 'arquivar'))).toEqual([]);
  });

  it('arquivada só em parte (uma posição salva depois): marca o que falta com a data da primeira, e não toca no que já tem', () => {
    linha('a1').dados_extras = { ...linha('a1').dados_extras, arquivada: { em: ANTES, por: EU } };
    const a = alteracoes(plano('s1', 'arquivar'));
    expect(a.map((x) => x.id).sort()).toEqual(['a2', 'l1']);
    for (const x of a) expect(x.depois).toMatchObject({ arquivada: { em: ANTES, por: EU } });
  });

  it('restaurar tira a marca só de quem a tem e devolve o conteúdo como era', () => {
    montar();
    const original = JSON.parse(JSON.stringify(linha('a1').dados_extras));
    linha('a1').dados_extras = { ...linha('a1').dados_extras, arquivada: { em: ANTES, por: EU } };
    linha('l1').dados_extras = { ...linha('l1').dados_extras, arquivada: { em: ANTES, por: EU } };
    const a = alteracoes(plano('s1', 'restaurar'));
    expect(a.map((x) => x.id).sort()).toEqual(['a1', 'l1']);
    expect(a.find((x) => x.id === 'a1')!.depois).toEqual(original);
    expect(a.find((x) => x.id === 'l1')!.depois).not.toHaveProperty('arquivada');
  });

  it('restaurar uma avaliação que está em uso não tem nada a regravar', () => {
    expect(alteracoes(plano('s1', 'restaurar'))).toEqual([]);
  });

  it('avaliação antiga de uma posição só: o id da sessão é o id da própria nota', () => {
    montar([{ ...posicao('antiga', 'ignorada', EU, 'frente', '2026-10-01T12:00:00.000Z'), referencia_id: null, dados_extras: { vista: 'frente', medidas: [{ id: 'ombros', graus: 4, texto: 't' }] } }]);
    const a = alteracoes(plano('antiga', 'arquivar'));
    expect(a.map((x) => x.id)).toEqual(['antiga']);
    expect(a[0].depois).toEqual({ vista: 'frente', medidas: [{ id: 'ombros', graus: 4, texto: 't' }], arquivada: { em: AGORA, por: EU } });
  });

  it('só sobrou o laudo (as posições já foram apagadas): ainda dá para arquivar', () => {
    h.banco.tabelas.notas_prontuario = (h.banco.tabelas.notas_prontuario ?? []).filter((n) => !['a1', 'a2'].includes(n.id));
    expect(alteracoes(plano('s1', 'arquivar')).map((x) => x.id)).toEqual(['l1']);
  });

  it('nota da sessão sem nenhuma medida (a lista a esconde) também leva a marca', () => {
    montar([{ ...posicao('vazia', 's1', EU, 'frente', '2026-12-21T12:09:00.000Z'), dados_extras: { vista: 'costas', medidas: [], sessao: { id: 's1', ordem: 3, previstas: PREVISTAS, iniciadaEm: '2026-12-21T12:00:00.000Z' } } }]);
    expect(alteracoes(plano('s1', 'arquivar')).map((x) => x.id)).toContain('vazia');
  });

  it('avaliação de outro profissional: nada muda, para arquivar e para restaurar', () => {
    expect(plano('s2', 'arquivar')).toEqual({ erro: 'avaliacao_de_outro' });
    expect(plano('s2', 'restaurar')).toEqual({ erro: 'avaliacao_de_outro' });
  });

  it('uma nota de outro profissional, mesmo só o laudo, trava a avaliação inteira', () => {
    linha('l1').terapeuta_id = OUTRO;
    expect(plano('s1', 'arquivar')).toEqual({ erro: 'avaliacao_de_outro' });
  });

  it('sem saber quem pede, ou com a nota sem autor, não arquiva', () => {
    expect(plano('s1', 'arquivar', { userId: undefined })).toEqual({ erro: 'avaliacao_de_outro' });
    delete linha('a1').terapeuta_id;
    expect(plano('s1', 'arquivar')).toEqual({ erro: 'avaliacao_de_outro' });
  });

  it('avaliação que não existe (já excluída em outro lugar)', () => {
    expect(plano('nao-existe', 'arquivar')).toEqual({ erro: 'sem_avaliacao' });
    expect(plano('nao-existe', 'restaurar')).toEqual({ erro: 'sem_avaliacao' });
  });
});

describe('Arquivar avaliação: gravar de verdade', () => {
  // `quem` é um objeto de propósito: passar `undefined` direto cairia no valor padrão em vez de simular "ninguém logado".
  const pedir = (acao: 'arquivar' | 'restaurar' = 'arquivar', sessaoId = 's1', quem: { userId: string | undefined } = { userId: EU }) => alterarArquivoDaAvaliacao({ pacienteId: 'p1', sessaoId, userId: quem.userId, acao, agora: () => AGORA });

  it('arquiva as notas da avaliação, e só elas; as outras ficam como estavam', async () => {
    const antes = JSON.stringify(h.banco.tabelas.notas_prontuario);
    expect(await pedir()).toEqual({ ok: true, notas: 3 });
    expect(['a1', 'a2', 'l1'].map((id) => marca(id))).toEqual([{ em: AGORA, por: EU }, { em: AGORA, por: EU }, { em: AGORA, por: EU }]);
    for (const id of ['a3', 'b1', 'x1']) expect(marca(id)).toBeNull();
    const depois = (h.banco.tabelas.notas_prontuario ?? []).map((n) => n.id);
    expect(depois).toEqual(JSON.parse(antes).map((n: { id: string }) => n.id));
  });

  it('nada é apagado: as notas, as medidas e a revisão do laudo continuam lá', async () => {
    const medidasAntes = JSON.stringify(linha('a1').dados_extras.medidas);
    const revisaoAntes = JSON.stringify(linha('l1').dados_extras.revisao);
    await pedir();
    expect(h.banco.escritas().filter((o) => o.tipo === 'delete')).toEqual([]);
    expect(JSON.stringify(linha('a1').dados_extras.medidas)).toBe(medidasAntes);
    expect(JSON.stringify(linha('l1').dados_extras.revisao)).toBe(revisaoAntes);
  });

  it('só o conteúdo (dados_extras) é regravado, sempre no paciente certo e na nota certa', async () => {
    await pedir();
    const g = gravacoes();
    expect(g).toHaveLength(3);
    for (const op of g) {
      expect(Object.keys(op.payload as object)).toEqual(['dados_extras']);
      expect(op.filtros).toContainEqual(['eq', 'paciente_id', 'p1']);
    }
    expect(g.map((op) => op.filtros.find((f) => f[1] === 'id')?.[2]).sort()).toEqual(['a1', 'a2', 'l1']);
  });

  it('restaurar devolve cada nota ao que era antes de arquivar', async () => {
    const original = JSON.parse(JSON.stringify(h.banco.tabelas.notas_prontuario));
    await pedir('arquivar');
    expect(await pedir('restaurar')).toEqual({ ok: true, notas: 3 });
    expect(h.banco.tabelas.notas_prontuario).toEqual(original);
  });

  it('repetir o pedido é seguro: já no estado pedido, nada é regravado e a data não muda', async () => {
    await pedir('arquivar');
    const gravadas = gravacoes().length;
    expect(await alterarArquivoDaAvaliacao({ pacienteId: 'p1', sessaoId: 's1', userId: EU, acao: 'arquivar', agora: () => '2027-01-01T00:00:00.000Z' })).toEqual({ ok: true, notas: 0 });
    expect(gravacoes()).toHaveLength(gravadas);
    expect(marca('a1')?.em).toBe(AGORA);
    await pedir('restaurar');
    expect(await pedir('restaurar')).toEqual({ ok: true, notas: 0 });
  });

  it('avaliação de outro profissional: não grava nada', async () => {
    expect(await pedir('arquivar', 's2')).toEqual({ ok: false, erro: 'avaliacao_de_outro' });
    expect(await pedir('restaurar', 's2')).toEqual({ ok: false, erro: 'avaliacao_de_outro' });
    expect(h.banco.escritas()).toEqual([]);
  });

  it('o banco recusou uma nota: as que já tinham sido gravadas voltam ao que eram, e avisa que falhou', async () => {
    const original = JSON.parse(JSON.stringify(h.banco.tabelas.notas_prontuario));
    h.banco.falharEscritaQuando((op) => op.tipo === 'update' && op.filtros.some((f) => f[1] === 'id' && f[2] === 'a2'));
    expect(await pedir()).toEqual({ ok: false, erro: 'falhou' });
    expect(h.banco.tabelas.notas_prontuario).toEqual(original);
    h.banco.falharEscritaQuando(null);
    expect(await pedir()).toEqual({ ok: true, notas: 3 });
  });

  it('uma nota sumiu no meio do caminho (outra tela a apagou): confere o total e desfaz, em vez de dizer que deu certo', async () => {
    h.banco.antesDeEscrever((op) => {
      if (op.tipo === 'update' && op.filtros.some((f) => f[1] === 'id' && f[2] === 'a2')) {
        h.banco.tabelas.notas_prontuario = (h.banco.tabelas.notas_prontuario ?? []).filter((n) => n.id !== 'a2');
      }
    });
    expect(await pedir()).toEqual({ ok: false, erro: 'falhou' });
    expect(marca('a1')).toBeNull();
    expect(marca('l1')).toBeNull();
  });

  it('restaurar que falha no meio também desfaz as notas já restauradas', async () => {
    await pedir('arquivar');
    const arquivada = JSON.parse(JSON.stringify(h.banco.tabelas.notas_prontuario));
    h.banco.falharEscritaQuando((op) => op.tipo === 'update' && op.filtros.some((f) => f[1] === 'id' && f[2] === 'l1'));
    expect(await pedir('restaurar')).toEqual({ ok: false, erro: 'falhou' });
    expect(h.banco.tabelas.notas_prontuario).toEqual(arquivada);
  });

  it('sem rede na leitura: nada é regravado', async () => {
    h.leituraQuebrada = true;
    expect(await pedir()).toEqual({ ok: false, erro: 'falhou' });
    expect(h.banco.escritas()).toEqual([]);
  });

  it('sem usuário, sem paciente ou sem avaliação: nem consulta o banco', async () => {
    expect(await pedir('arquivar', 's1', { userId: undefined })).toEqual({ ok: false, erro: 'falhou' });
    expect(await alterarArquivoDaAvaliacao({ pacienteId: '', sessaoId: 's1', userId: EU, acao: 'arquivar' })).toEqual({ ok: false, erro: 'falhou' });
    expect(await alterarArquivoDaAvaliacao({ pacienteId: 'p1', sessaoId: '', userId: EU, acao: 'arquivar' })).toEqual({ ok: false, erro: 'falhou' });
    expect(h.banco.operacoes).toEqual([]);
  });

  it('avaliação que já não existe', async () => {
    expect(await pedir('arquivar', 'nao-existe')).toEqual({ ok: false, erro: 'sem_avaliacao' });
    expect(h.banco.escritas()).toEqual([]);
  });

  it('sem a data de fora, usa a hora do pedido', async () => {
    const r = await alterarArquivoDaAvaliacao({ pacienteId: 'p1', sessaoId: 's1', userId: EU, acao: 'arquivar' });
    expect(r).toEqual({ ok: true, notas: 3 });
    expect(Number.isNaN(Date.parse(marca('a1')?.em ?? ''))).toBe(false);
  });
});

describe('Arquivar avaliação: os textos para o profissional', () => {
  const avaliacao = (extra: Partial<Avaliacao> = {}): Avaliacao => ({ id: 's1', quando: '2026-12-21T12:00:00.000Z', sessao: null, laudo: null, ...extra });
  const comLaudo = (liberado: boolean): Avaliacao['laudo'] => ({
    id: 'l1', criadaEm: '2026-12-21T13:00:00.000Z',
    dados: { esquema: 1, sessao_id: 's1', revisao: {}, liberado: liberado ? { liberadoEm: '2026-12-22T10:00:00Z', itens: [] } : null },
  });

  it('arquivar com laudo liberado avisa que o cliente continua vendo', () => {
    expect(textoDoArquivo(avaliacao({ laudo: comLaudo(true) }), 'arquivar')).toEqual({
      titulo: 'Avaliação de 21/12/2026 arquivada.', descricao: 'O cliente continua vendo o laudo que você liberou.',
    });
  });

  it('arquivar sem laudo liberado não fala do cliente', () => {
    expect(textoDoArquivo(avaliacao(), 'arquivar').descricao).toBeNull();
    expect(textoDoArquivo(avaliacao({ laudo: comLaudo(false) }), 'arquivar').descricao).toBeNull();
  });

  it('restaurar só confirma; data desconhecida some do título', () => {
    expect(textoDoArquivo(avaliacao({ laudo: comLaudo(true) }), 'restaurar')).toEqual({ titulo: 'Avaliação de 21/12/2026 restaurada.', descricao: null });
    expect(textoDoArquivo(avaliacao({ quando: '' }), 'arquivar').titulo).toBe('Avaliação arquivada.');
  });

  it('cada erro tem uma frase, para arquivar e para restaurar, sem termo técnico', () => {
    for (const acao of ['arquivar', 'restaurar'] as const) {
      expect(Object.keys(TEXTO_DO_ERRO_DO_ARQUIVO[acao]).sort()).toEqual(['avaliacao_de_outro', 'falhou', 'sem_avaliacao']);
      for (const frase of Object.values(TEXTO_DO_ERRO_DO_ARQUIVO[acao])) expect(frase).not.toMatch(/RLS|storage|bucket|policy|null|jsonb|dados_extras/i);
    }
    expect(TEXTO_DO_ERRO_DO_ARQUIVO.arquivar.avaliacao_de_outro).toBe(MOTIVO_DE_NAO_ARQUIVAR);
    expect(TEXTO_DO_ERRO_DO_ARQUIVO.restaurar.avaliacao_de_outro).toBe(MOTIVO_DE_NAO_RESTAURAR);
  });

  it('a frase da trava diz a regra dos dois botões da lista', () => {
    expect(MOTIVO_DE_NAO_ARQUIVAR).toBe('Só quem fez a avaliação pode arquivar ou excluir. Esta foi feita por outro profissional da equipe.');
    expect(MOTIVO_DE_NAO_RESTAURAR).toBe('Só quem fez a avaliação pode restaurar ou excluir. Esta foi feita por outro profissional da equipe.');
  });
});
