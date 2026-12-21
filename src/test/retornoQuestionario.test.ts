import { describe, expect, it } from 'vitest';
import { INSTRUMENTOS, rotuloParaCliente, type InstrumentoId } from '@/lib/instrumentosClinicos';
import {
  FAIXAS_DO_RETORNO,
  dataCurta,
  faixaDoRetorno,
  mostraNumero,
  numeroBR,
  passoDoRetorno,
  posicaoNaBarra,
  segmentosDaBarra,
} from '@/lib/retornoQuestionario';
import { CATEGORIA_DO_INSTRUMENTO, nivelDoResultado } from '@/utils/myid/mapaCliente';

/** Respostas que somam exatamente `total`: cada item entra com no máximo `max`. */
function respostasQueSomam(ids: string[], max: number, total: number): Record<string, number> {
  const notas: Record<string, number> = {};
  let resto = total;
  for (const id of ids) {
    const v = Math.min(max, resto);
    notas[id] = v;
    resto -= v;
  }
  return notas;
}

const ids = (prefixo: string, n: number) => Array.from({ length: n }, (_, i) => `${prefixo}${i + 1}`);

describe('faixas do retorno: encaixe com a conta de cada questionário', () => {
  const casos: { id: InstrumentoId; ids: string[]; max: number; escoreMax: number }[] = [
    { id: 'phq9', ids: ids('q', 9), max: 3, escoreMax: 27 },
    { id: 'phq4', ids: ids('q', 4), max: 3, escoreMax: 12 },
    { id: 'isi', ids: ids('q', 7), max: 4, escoreMax: 28 },
  ];

  for (const c of casos) {
    it(`${c.id}: cada nota de 0 a ${c.escoreMax} cai na faixa que o app grava`, () => {
      const faixas = FAIXAS_DO_RETORNO[c.id] ?? [];
      expect(faixas.at(-1)?.ate).toBe(c.escoreMax);
      let anterior = -1;
      for (const f of faixas) {
        expect(f.ate as number).toBeGreaterThan(anterior);
        anterior = f.ate as number;
      }
      for (let nota = 0; nota <= c.escoreMax; nota += 1) {
        const { escore, classificacao } = INSTRUMENTOS[c.id].pontuar(respostasQueSomam(c.ids, c.max, nota));
        expect(escore).toBe(nota);
        const faixa = faixas.find((f) => nota <= (f.ate as number));
        expect(faixa?.classificacao, `${c.id} nota ${nota}`).toBe(classificacao);
      }
    });
  }

  it('pss10: tem itens invertidos, e cada nota de 0 a 40 cai na faixa certa', () => {
    const invertidos = new Set(['q4', 'q5', 'q7', 'q8']);
    const faixas = FAIXAS_DO_RETORNO.pss10 ?? [];
    for (let nota = 0; nota <= 40; nota += 1) {
      const contribuicao = respostasQueSomam(ids('q', 10), 4, nota);
      const respostas: Record<string, number> = {};
      for (const [k, c] of Object.entries(contribuicao)) respostas[k] = invertidos.has(k) ? 4 - c : c;
      const { escore, classificacao } = INSTRUMENTOS.pss10.pontuar(respostas);
      expect(escore).toBe(nota);
      expect(faixas.find((f) => nota <= (f.ate as number))?.classificacao, `pss10 nota ${nota}`).toBe(classificacao);
    }
  });

  it('whoqol: respostas baixas, médias e altas caem nas três faixas', () => {
    const todas = (v: number) => Object.fromEntries(ids('q', 26).map((k) => [k, v]));
    const faixas = FAIXAS_DO_RETORNO.whoqol ?? [];
    const achar = (nota: number) => faixas.find((f) => nota <= (f.ate as number))?.classificacao;
    for (const v of [1, 3, 5]) {
      const { escore, classificacao } = INSTRUMENTOS.whoqol.pontuar(todas(v));
      expect(achar(escore), `whoqol todas ${v}`).toBe(classificacao);
    }
    expect(achar(49)).toBe('qv_baixa');
    expect(achar(50)).toBe('qv_moderada');
    expect(achar(69)).toBe('qv_moderada');
    expect(achar(70)).toBe('qv_boa');
  });

  it('cada questionário tem texto para todas as faixas que o app pode gravar', () => {
    const esperado: Record<string, string[]> = {
      phq9: ['humor_minimo', 'humor_leve', 'humor_moderado', 'humor_mod_grave', 'humor_grave'],
      phq4: ['normal', 'leve', 'moderado', 'grave'],
      pss10: ['estresse_baixo', 'estresse_moderado', 'estresse_alto'],
      isi: ['sem_insonia', 'insonia_subliminar', 'insonia_moderada', 'insonia_grave'],
      sbst: ['baixo_risco', 'medio_risco', 'alto_risco'],
      nmq: ['sem_queixa', 'localizado', 'difuso'],
      ipaq: ['ativo', 'pouco_ativo', 'sedentario'],
      whoqol: ['qv_baixa', 'qv_moderada', 'qv_boa'],
      psfs: ['funcao_reduzida', 'funcao_moderada', 'boa_funcao'],
      parq: ['liberado', 'requer_atencao'],
    };
    for (const [id, classes] of Object.entries(esperado)) {
      expect((FAIXAS_DO_RETORNO[id as InstrumentoId] ?? []).map((f) => f.classificacao), id).toEqual(classes);
    }
  });

  it('as classificações do app para sbst, nmq, ipaq, psfs e parq são as que têm texto', () => {
    const sbst = (valores: Record<string, number>) => INSTRUMENTOS.sbst.pontuar(valores).classificacao;
    expect(sbst({ q1: 1, q2: 1, q3: 1 })).toBe('baixo_risco');
    expect(sbst({ q1: 1, q2: 1, q3: 1, q4: 1 })).toBe('medio_risco');
    expect(sbst({ q5: 1, q6: 1, q7: 1, q8: 1 })).toBe('alto_risco');
    expect(INSTRUMENTOS.nmq.pontuar({}).classificacao).toBe('sem_queixa');
    expect(INSTRUMENTOS.psfs.pontuar({ a1: 2, a2: 2, a3: 2 }).classificacao).toBe('funcao_reduzida');
    expect(INSTRUMENTOS.psfs.pontuar({ a1: 5, a2: 5, a3: 6 }).classificacao).toBe('funcao_moderada');
    expect(INSTRUMENTOS.parq.pontuar({ q1: 0 }).classificacao).toBe('liberado');
  });
});

describe('textos e nomes de faixa que o cliente lê', () => {
  const ASSUSTA = /cr[ií]tic|\bgrav(e|es|íssim)|perig|urgente|emerg[êe]ncia|alto risco|risco alto|risco elevado/i;
  const outros = (Object.keys(FAIXAS_DO_RETORNO) as InstrumentoId[]).filter((id) => id !== 'phq9');

  it('fora o PHQ-9 (aprovado como está), nenhum texto usa palavra que assusta nem fala "clínica"', () => {
    for (const id of outros) {
      for (const f of FAIXAS_DO_RETORNO[id] ?? []) {
        expect(f.texto, `${id}/${f.classificacao}`).not.toMatch(ASSUSTA);
        expect(f.texto, `${id}/${f.classificacao}`).not.toMatch(/cl[ií]nica/i);
      }
    }
  });

  it('fora o PHQ-9, nenhum nome de faixa para o cliente usa palavra que assusta', () => {
    for (const id of outros) {
      for (const f of FAIXAS_DO_RETORNO[id] ?? []) {
        expect(rotuloParaCliente(f.classificacao), `${id}/${f.classificacao}`).not.toMatch(ASSUSTA);
      }
    }
  });

  it('o profissional continua vendo o termo técnico', async () => {
    const { CLASSIFICACAO_LABEL } = await import('@/lib/instrumentosClinicos');
    expect(CLASSIFICACAO_LABEL.insonia_grave).toBe('Insônia grave');
    expect(CLASSIFICACAO_LABEL.alto_risco).toBe('Alto risco');
    expect(rotuloParaCliente('insonia_grave')).toBe('Sono bastante prejudicado');
  });

  it('só o PHQ-4 mais alto e as duas faixas mais altas do PHQ-9 mostram o aviso com CVV e SAMU', () => {
    const comAviso = (Object.keys(FAIXAS_DO_RETORNO) as InstrumentoId[]).flatMap((id) =>
      (FAIXAS_DO_RETORNO[id] ?? []).filter((f) => f.ajuda).map((f) => `${id}/${f.classificacao}`));
    expect(comAviso).toEqual(['phq9/humor_mod_grave', 'phq9/humor_grave', 'phq4/grave']);
  });

  it('a dor leva a fisioterapeuta ou médico', () => {
    for (const c of ['medio_risco', 'alto_risco']) {
      expect(faixaDoRetorno('sbst', c)?.texto).toMatch(/fisioterapeuta ou médico/);
    }
    for (const c of ['localizado', 'difuso']) {
      expect(faixaDoRetorno('nmq', c)?.texto).toMatch(/fisioterapeuta ou médico/);
    }
  });
});

describe('barra de faixas', () => {
  it('a soma dos trechos é o maior escore mais 1, e a marca fica dentro da barra', () => {
    const somas: [InstrumentoId, number][] = [['phq9', 28], ['phq4', 13], ['isi', 29], ['pss10', 41], ['whoqol', 101]];
    for (const [id, total] of somas) {
      expect(segmentosDaBarra(id).reduce((soma, s) => soma + s.tamanho, 0), id).toBe(total);
    }
    expect(segmentosDaBarra('phq9').map((s) => s.tamanho)).toEqual([5, 5, 5, 5, 8]);
    expect(posicaoNaBarra('phq9', 0)).toBeGreaterThan(0);
    expect(posicaoNaBarra('phq9', 27)).toBeLessThan(100);
    expect(posicaoNaBarra('phq9', 99)).toBe(posicaoNaBarra('phq9', 27));
    expect(posicaoNaBarra('phq9', Number.NaN)).toBeNull();
  });

  it('a marca do whoqol fica dentro do trecho da própria faixa, inclusive nas bordas', () => {
    const seg = segmentosDaBarra('whoqol');
    const total = seg.reduce((s, x) => s + x.tamanho, 0);
    const limites = seg.map((_, i) => (seg.slice(0, i + 1).reduce((s, x) => s + x.tamanho, 0) / total) * 100);
    expect((posicaoNaBarra('whoqol', 49) as number)).toBeLessThan(limites[0]);
    expect((posicaoNaBarra('whoqol', 50) as number)).toBeGreaterThan(limites[0]);
    expect((posicaoNaBarra('whoqol', 69) as number)).toBeLessThan(limites[1]);
    expect((posicaoNaBarra('whoqol', 70) as number)).toBeGreaterThan(limites[1]);
  });

  it('sem barra quando a faixa não depende só da nota inteira (SBST, PSFS) ou não há número', () => {
    for (const id of ['sbst', 'psfs', 'nmq', 'ipaq', 'parq'] as InstrumentoId[]) {
      expect(segmentosDaBarra(id), id).toEqual([]);
    }
  });
});

describe('próximo passo do retorno', () => {
  it('resultado que põe o mapa em atenção leva ao profissional da categoria do questionário', () => {
    expect(passoDoRetorno('phq9', 'humor_moderado')).toEqual({ tipo: 'profissional', categoria: 'Psicologia' });
    expect(passoDoRetorno('phq9', 'humor_grave')).toEqual({ tipo: 'profissional', categoria: 'Psicologia' });
    expect(passoDoRetorno('nmq', 'difuso')).toEqual({ tipo: 'profissional', categoria: 'Fisioterapia' });
    expect(passoDoRetorno('ipaq', 'sedentario')).toEqual({ tipo: 'profissional', categoria: 'Educação Física' });
  });

  it('a dor do SBST leva à Fisioterapia, já no médio risco', () => {
    expect(passoDoRetorno('sbst', 'alto_risco')).toEqual({ tipo: 'profissional', categoria: 'Fisioterapia' });
    expect(passoDoRetorno('sbst', 'medio_risco')).toEqual({ tipo: 'profissional', categoria: 'Fisioterapia' });
    expect(passoDoRetorno('sbst', 'baixo_risco')).toEqual({ tipo: 'mapa' });
  });

  it('resultado sem sinal, ou questionário sem categoria, leva ao mapa', () => {
    expect(passoDoRetorno('phq9', 'humor_minimo')).toEqual({ tipo: 'mapa' });
    expect(passoDoRetorno('phq9', 'humor_leve')).toEqual({ tipo: 'mapa' });
    expect(passoDoRetorno('parq', 'requer_atencao')).toEqual({ tipo: 'mapa' });
    expect(passoDoRetorno('whoqol', 'qv_baixa')).toEqual({ tipo: 'mapa' });
  });

  it('toda categoria indicada por questionário vem do mesmo lugar que o mapa usa', () => {
    const lista = Object.keys(CATEGORIA_DO_INSTRUMENTO) as InstrumentoId[];
    expect(lista.sort()).toEqual(['ipaq', 'isi', 'nmq', 'phq4', 'phq9', 'pss10', 'sbst']);
    expect(CATEGORIA_DO_INSTRUMENTO.sbst).toBe('Fisioterapia');
    expect(nivelDoResultado('phq9', 'humor_mod_grave')).toBe('vermelho');
    expect(nivelDoResultado('phq9', 'humor_leve')).toBeNull();
  });
});

describe('detalhes de exibição', () => {
  it('mostra o número só quando a soma tem sentido para o cliente', () => {
    expect(mostraNumero('phq9')).toBe(true);
    expect(mostraNumero('isi')).toBe(true);
    expect(mostraNumero('psfs')).toBe(true);
    expect(mostraNumero('parq')).toBe(false);
    expect(mostraNumero('nmq')).toBe(false);
    expect(mostraNumero('ipaq')).toBe(false);
  });

  it('número com vírgula decimal e uma casa', () => {
    expect(numeroBR(6.3)).toBe('6,3');
    expect(numeroBR(7)).toBe('7');
    expect(numeroBR(5.666)).toBe('5,7');
  });

  it('data curta omite o ano atual e mostra o de anos anteriores', () => {
    const agora = new Date(2026, 11, 21);
    expect(dataCurta('2026-12-01T12:00:00', agora)).toBe('01/12');
    expect(dataCurta('2025-03-09T12:00:00', agora)).toBe('09/03/2025');
    expect(dataCurta('lixo', agora)).toBeNull();
    expect(dataCurta(null, agora)).toBeNull();
  });
});
