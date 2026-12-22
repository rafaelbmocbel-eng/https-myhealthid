import { describe, expect, it } from 'vitest';
import { INSTRUMENTOS, rotuloParaCliente, type InstrumentoId } from '@/lib/instrumentosClinicos';
import {
  AREA_DO_INSTRUMENTO,
  MAX_PONTOS_DA_EVOLUCAO,
  ROTULO_DA_EVOLUCAO,
  eixoDoGrafico,
  fraseDaMudanca,
  frasePodeRefazer,
  linhaDaEvolucao,
  montarEvolucoes,
  mudancaEntreFaixas,
  temHistorico,
  type LinhaDoHistorico,
} from '@/lib/evolucaoQuestionario';

const AGORA = new Date(2026, 11, 21, 12, 0, 0);
const dia = (m: number, d: number) => new Date(2026, m - 1, d, 12, 0, 0).toISOString();

const linha = (instrumento: string, classificacao: string | null, escore: number | null, created_at: string | null): LinhaDoHistorico => ({
  instrumento, classificacao, escore, created_at,
});

describe('montarEvolucoes', () => {
  it('ordena do mais antigo ao mais recente, mesmo recebendo do mais novo ao mais antigo', () => {
    const e = montarEvolucoes([
      linha('phq9', 'humor_leve', 7, dia(12, 20)),
      linha('phq9', 'humor_moderado', 10, dia(11, 7)),
      linha('phq9', 'humor_moderado', 13, dia(10, 3)),
    ]).phq9!;
    expect(e.pontos.map((p) => p.escore)).toEqual([13, 10, 7]);
    expect(e.tipo).toBe('melhorou');
    expect(temHistorico(e)).toBe(true);
  });

  it('menor é melhor: de moderado para leve melhora; de leve para moderado fica mais difícil', () => {
    expect(mudancaEntreFaixas('isi', 'insonia_moderada', 'insonia_subliminar')).toBe('melhorou');
    expect(mudancaEntreFaixas('isi', 'insonia_subliminar', 'insonia_moderada')).toBe('dificil');
  });

  it('maior é melhor (qualidade de vida e PSFS): subir de faixa é melhorar', () => {
    expect(mudancaEntreFaixas('whoqol', 'qv_baixa', 'qv_moderada')).toBe('melhorou');
    expect(mudancaEntreFaixas('whoqol', 'qv_boa', 'qv_moderada')).toBe('dificil');
    expect(mudancaEntreFaixas('psfs', 'funcao_reduzida', 'funcao_moderada')).toBe('melhorou');
  });

  it('mesma faixa é "parecido", mesmo com nota diferente', () => {
    const e = montarEvolucoes([
      linha('pss10', 'estresse_moderado', 15, dia(12, 20)),
      linha('pss10', 'estresse_moderado', 26, dia(11, 7)),
    ]).pss10!;
    expect(e.tipo).toBe('parecido');
  });

  it('uma resposta só é "primeira resposta"; sem número (Nórdico) a evolução usa a faixa', () => {
    const e = montarEvolucoes([
      linha('whoqol', 'qv_moderada', 62, dia(12, 20)),
      linha('nmq', 'localizado', null, dia(12, 20)),
      linha('nmq', 'difuso', null, dia(10, 3)),
    ]);
    expect(e.whoqol?.tipo).toBe('primeira');
    expect(temHistorico(e.whoqol)).toBe(false);
    expect(e.nmq?.tipo).toBe('melhorou');
    expect(e.nmq?.pontos.map((p) => p.escore)).toEqual([null, null]);
  });

  it('PAR-Q+ não tem evolução: é triagem de segurança, não algo que melhora', () => {
    const e = montarEvolucoes([
      linha('parq', 'liberado', 0, dia(12, 20)),
      linha('parq', 'requer_atencao', 2, dia(11, 1)),
    ]);
    expect(e.parq).toBeUndefined();
  });

  it('ignora linhas sem data, sem faixa, com faixa desconhecida ou sem nota onde a nota é necessária', () => {
    const e = montarEvolucoes([
      linha('phq9', 'humor_leve', 7, null),
      linha('phq9', null, 7, dia(12, 20)),
      linha('phq9', 'faixa_que_nao_existe', 7, dia(12, 19)),
      linha('phq9', 'humor_leve', null, dia(12, 18)),
      linha('phq9', 'humor_leve', 6, 'data inválida'),
      linha('instrumento_novo', 'x', 1, dia(12, 20)),
    ]);
    expect(e).toEqual({});
  });

  it('guarda só as últimas respostas', () => {
    const muitas = Array.from({ length: 14 }, (_, i) => linha('isi', 'insonia_subliminar', 10, dia(12, 20 - i)));
    const e = montarEvolucoes(muitas).isi!;
    expect(e.pontos).toHaveLength(MAX_PONTOS_DA_EVOLUCAO);
    expect(e.pontos[e.pontos.length - 1].data).toBe(dia(12, 20));
  });

  it('duas respostas no mesmo instante: vale como mais recente a que veio primeiro na lista', () => {
    const e = montarEvolucoes([
      linha('phq9', 'humor_leve', 6, dia(12, 20)),
      linha('phq9', 'humor_moderado', 12, dia(12, 20)),
    ]).phq9!;
    expect(e.pontos.map((p) => p.escore)).toEqual([12, 6]);
    expect(e.tipo).toBe('melhorou');
  });

  it('sugere refazer em 4 semanas (PHQ-9, ISI, PSS-10, PSFS) e em 3 meses (qualidade de vida, Nórdico)', () => {
    const e = montarEvolucoes([
      linha('phq9', 'humor_leve', 7, dia(12, 20)),
      linha('whoqol', 'qv_boa', 80, dia(12, 20)),
      linha('nmq', 'sem_queixa', null, dia(12, 20)),
      linha('psfs', 'boa_funcao', 8, dia(12, 20)),
    ]);
    const dias = (x: string, de: string) => Math.round((new Date(x).getTime() - new Date(de).getTime()) / 86_400_000);
    expect(dias(e.phq9!.refazerDesde, dia(12, 20))).toBe(28);
    expect(dias(e.psfs!.refazerDesde, dia(12, 20))).toBe(28);
    expect(dias(e.whoqol!.refazerDesde, dia(12, 20))).toBe(90);
    expect(dias(e.nmq!.refazerDesde, dia(12, 20))).toBe(90);
  });
});

describe('textos da evolução', () => {
  const ASSUSTA = /cr[ií]tic|\bgrav(e|es)\b|perig|urgente|piorou|\bpior\b|alto risco/i;

  it('a lista diz de onde a pessoa veio, sem palavra que assuste', () => {
    const melhorou = montarEvolucoes([
      linha('phq9', 'humor_leve', 7, dia(12, 20)),
      linha('phq9', 'humor_moderado', 10, dia(11, 7)),
    ]).phq9!;
    expect(linhaDaEvolucao(melhorou, AGORA)).toBe('Desde 07/11: Sintomas moderados para Sintomas leves.');

    const dificil = montarEvolucoes([
      linha('isi', 'insonia_moderada', 16, dia(12, 20)),
      linha('isi', 'insonia_subliminar', 13, dia(11, 8)),
    ]).isi!;
    expect(linhaDaEvolucao(dificil, AGORA)).toBe('Desde 08/11: Insônia leve para Insônia moderada.');

    const parecido = montarEvolucoes([
      linha('pss10', 'estresse_moderado', 15, dia(12, 20)),
      linha('pss10', 'estresse_moderado', 14, dia(11, 7)),
    ]).pss10!;
    expect(linhaDaEvolucao(parecido, AGORA)).toBe('Mesma faixa desde 07/11.');

    for (const e of [melhorou, dificil, parecido]) {
      expect(linhaDaEvolucao(e, AGORA)).not.toMatch(ASSUSTA);
    }
  });

  it('primeira resposta convida a refazer na data certa (com o ano, se for de outro ano); passada a data, diz que já pode', () => {
    const e = montarEvolucoes([linha('whoqol', 'qv_moderada', 62, dia(12, 20))]).whoqol!;
    expect(linhaDaEvolucao(e, AGORA)).toBe('Refaça a partir de 20/03/2027 para ver se mudou.');
    const noMesmoAno = montarEvolucoes([linha('psfs', 'boa_funcao', 8, dia(10, 3))]).psfs!;
    expect(linhaDaEvolucao(noMesmoAno, AGORA)).toBe('Você já pode refazer para ver se mudou.');
    const emDezembro = montarEvolucoes([linha('psfs', 'boa_funcao', 8, new Date(2026, 11, 14, 12).toISOString())]).psfs!;
    expect(linhaDaEvolucao(emDezembro, AGORA)).toBe('Refaça a partir de 11/01/2027 para ver se mudou.');
    const depois = new Date(2027, 5, 1);
    expect(linhaDaEvolucao(e, depois)).toBe('Você já pode refazer para ver se mudou.');
    expect(frasePodeRefazer(e, AGORA)).toBe('Você pode refazer a partir de 20/03/2027. Refazer mostra se a mudança continua.');
    expect(frasePodeRefazer(e, depois)).toBe('Você já pode refazer. Refazer mostra se a mudança continua.');
  });

  it('a frase da folha traz as faixas em negrito e, quando fica mais difícil, diz que acontece e sugere conversar', () => {
    const melhorou = montarEvolucoes([
      linha('phq9', 'humor_leve', 7, dia(12, 20)),
      linha('phq9', 'humor_moderado', 10, dia(11, 7)),
    ]).phq9!;
    const trechos = fraseDaMudanca(melhorou, AGORA);
    expect(trechos.map((t) => t.texto).join('')).toBe('Em 20/12 você saiu de Sintomas moderados para Sintomas leves.');
    expect(trechos.filter((t) => t.negrito).map((t) => t.texto)).toEqual(['Sintomas moderados', 'Sintomas leves']);

    const dificil = montarEvolucoes([
      linha('isi', 'insonia_moderada', 16, dia(12, 20)),
      linha('isi', 'insonia_subliminar', 13, dia(11, 8)),
    ]).isi!;
    const texto = fraseDaMudanca(dificil, AGORA).map((t) => t.texto).join('');
    expect(texto).toContain('Isso acontece. Se continuar pesando, vale conversar com um profissional de saúde.');
    expect(texto).not.toMatch(ASSUSTA);
    expect(texto).not.toMatch(/sono/i);
  });

  it('as três palavras e a área de cada questionário', () => {
    expect(ROTULO_DA_EVOLUCAO).toEqual({
      primeira: 'Primeira resposta', melhorou: 'Melhorou', parecido: 'Parecido', dificil: 'Mais difícil que antes',
    });
    for (const id of Object.keys(INSTRUMENTOS) as InstrumentoId[]) {
      expect(AREA_DO_INSTRUMENTO[id], id).toBeTruthy();
    }
  });

  it('nenhum nome de faixa mostrado na evolução assusta (fora o PHQ-9, que ficou como aprovado)', () => {
    const faixas = ['normal', 'leve', 'moderado', 'grave', 'estresse_baixo', 'estresse_moderado', 'estresse_alto',
      'sem_insonia', 'insonia_subliminar', 'insonia_moderada', 'insonia_grave', 'baixo_risco', 'medio_risco', 'alto_risco',
      'sem_queixa', 'localizado', 'difuso', 'ativo', 'pouco_ativo', 'sedentario', 'qv_baixa', 'qv_moderada', 'qv_boa',
      'boa_funcao', 'funcao_moderada', 'funcao_reduzida'];
    const rotulos = faixas.map(rotuloParaCliente).filter((r) => r !== 'Sintomas moderados' && r !== 'Sintomas leves');
    for (const r of rotulos) expect(r, r).not.toMatch(/\bgrave\b|graves|risco|Sedentário/i);
  });
});

describe('eixo do gráfico', () => {
  it('PHQ-9 em faixa moderada: não desenha as faixas mais altas que a pessoa nunca atingiu', () => {
    const e = montarEvolucoes([
      linha('phq9', 'humor_leve', 7, dia(12, 20)),
      linha('phq9', 'humor_moderado', 13, dia(10, 3)),
    ]).phq9!;
    const eixo = eixoDoGrafico(e)!;
    expect(eixo.faixas.map((f) => f.classificacao)).toEqual(['humor_minimo', 'humor_leve', 'humor_moderado']);
    expect(eixo.min).toBe(0);
    expect(eixo.max).toBe(14.5);
    expect(eixo.valor(e.pontos[0])).toBe(13);
  });

  it('se a nota sobe para uma faixa mais alta, o gráfico cresce junto', () => {
    const e = montarEvolucoes([
      linha('phq9', 'humor_mod_grave', 16, dia(12, 20)),
      linha('phq9', 'humor_moderado', 11, dia(11, 7)),
    ]).phq9!;
    expect(eixoDoGrafico(e)!.faixas.map((f) => f.classificacao)).toEqual(
      ['humor_minimo', 'humor_leve', 'humor_moderado', 'humor_mod_grave'],
    );
  });

  it('quando maior é melhor, corta as faixas piores que a pessoa nunca atingiu (embaixo)', () => {
    const e = montarEvolucoes([
      linha('whoqol', 'qv_moderada', 62, dia(12, 20)),
      linha('whoqol', 'qv_moderada', 55, dia(10, 3)),
    ]).whoqol!;
    const eixo = eixoDoGrafico(e)!;
    expect(eixo.faixas.map((f) => f.classificacao)).toEqual(['qv_moderada', 'qv_boa']);
    expect(eixo.min).toBe(49.5);
    expect(eixo.max).toBe(100);
  });

  it('PSFS de função reduzida para moderada mostra as três faixas, da pior (embaixo) para a melhor', () => {
    const e = montarEvolucoes([
      linha('psfs', 'funcao_moderada', 5.7, dia(12, 20)),
      linha('psfs', 'funcao_reduzida', 3.6, dia(10, 3)),
    ]).psfs!;
    const eixo = eixoDoGrafico(e)!;
    expect(eixo.faixas.map((f) => f.classificacao)).toEqual(['funcao_reduzida', 'funcao_moderada', 'boa_funcao']);
    expect(eixo.valor(e.pontos[1])).toBe(5.7);
  });

  it('gráfico por faixa (Nórdico, SBST, IPAQ): o eixo é a posição da faixa, da melhor (embaixo) para a pior', () => {
    const e = montarEvolucoes([
      linha('nmq', 'localizado', null, dia(12, 20)),
      linha('nmq', 'difuso', null, dia(10, 3)),
    ]).nmq!;
    const eixo = eixoDoGrafico(e)!;
    expect(eixo.porNota).toBe(false);
    expect(eixo.faixas.map((f) => f.classificacao)).toEqual(['sem_queixa', 'localizado', 'difuso']);
    expect([eixo.min, eixo.max]).toEqual([-0.5, 2.5]);
    expect(e.pontos.map((p) => eixo.valor(p))).toEqual([2, 1]);
  });
});

// As faixas do gráfico têm de bater com a conta que o app já faz para gravar a classificação.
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
const ids = (n: number) => Array.from({ length: n }, (_, i) => `q${i + 1}`);

describe('cortes do gráfico batem com a classificação gravada pelo app', () => {
  const casos: { id: InstrumentoId; perguntas: number; max: number; escoreMax: number }[] = [
    { id: 'phq9', perguntas: 9, max: 3, escoreMax: 27 },
    { id: 'phq4', perguntas: 4, max: 3, escoreMax: 12 },
    { id: 'isi', perguntas: 7, max: 4, escoreMax: 28 },
  ];
  for (const c of casos) {
    it(`${c.id}: cada nota de 0 a ${c.escoreMax} cai dentro da faixa que o app grava`, () => {
      for (let nota = 0; nota <= c.escoreMax; nota += 1) {
        const { classificacao } = INSTRUMENTOS[c.id].pontuar(respostasQueSomam(ids(c.perguntas), c.max, nota));
        const e = montarEvolucoes([
          linha(c.id, classificacao, nota, dia(12, 20)),
          linha(c.id, classificacao, nota, dia(12, 19)),
        ])[c.id]!;
        const faixa = eixoDoGrafico(e)!.faixas.find((f) => f.classificacao === classificacao);
        expect(faixa, `${c.id} nota ${nota}`).toBeTruthy();
        expect(nota, `${c.id} nota ${nota}`).toBeGreaterThanOrEqual(faixa!.de);
        expect(nota, `${c.id} nota ${nota}`).toBeLessThanOrEqual(faixa!.ate);
      }
    });
  }

  it('pss10: cada nota de 0 a 40 cai dentro da faixa certa', () => {
    const invertidos = new Set(['q4', 'q5', 'q7', 'q8']);
    for (let nota = 0; nota <= 40; nota += 1) {
      const contribuicao = respostasQueSomam(ids(10), 4, nota);
      const respostas: Record<string, number> = {};
      for (const [k, v] of Object.entries(contribuicao)) respostas[k] = invertidos.has(k) ? 4 - v : v;
      const { classificacao } = INSTRUMENTOS.pss10.pontuar(respostas);
      const e = montarEvolucoes([
        linha('pss10', classificacao, nota, dia(12, 20)),
        linha('pss10', classificacao, nota, dia(12, 19)),
      ]).pss10!;
      const faixa = eixoDoGrafico(e)!.faixas.find((f) => f.classificacao === classificacao)!;
      expect(nota >= faixa.de && nota <= faixa.ate, `pss10 nota ${nota}`).toBe(true);
    }
  });

  it('whoqol e PSFS: os limites das faixas são os do app (50 e 70; 4 e 7)', () => {
    const todas = (v: number) => Object.fromEntries(ids(26).map((k) => [k, v]));
    for (const v of [1, 2, 3, 4, 5]) {
      const { escore, classificacao } = INSTRUMENTOS.whoqol.pontuar(todas(v));
      const e = montarEvolucoes([
        linha('whoqol', classificacao, escore, dia(12, 20)),
        linha('whoqol', classificacao, escore, dia(12, 19)),
      ]).whoqol!;
      const faixa = eixoDoGrafico(e)!.faixas.find((f) => f.classificacao === classificacao)!;
      expect(escore >= faixa.de && escore <= faixa.ate, `whoqol ${escore}`).toBe(true);
    }
    for (const [media, esperado] of [[3.9, 'funcao_reduzida'], [4, 'funcao_moderada'], [6.9, 'funcao_moderada'], [7, 'boa_funcao']] as const) {
      const { classificacao } = INSTRUMENTOS.psfs.pontuar({ a1: media, a2: media, a3: media });
      expect(classificacao, `psfs ${media}`).toBe(esperado);
      const e = montarEvolucoes([
        linha('psfs', classificacao, media, dia(12, 20)),
        linha('psfs', classificacao, media, dia(12, 19)),
      ]).psfs!;
      const faixa = eixoDoGrafico(e)!.faixas.find((f) => f.classificacao === classificacao)!;
      expect(media >= faixa.de && media <= faixa.ate, `psfs ${media}`).toBe(true);
    }
  });
});
