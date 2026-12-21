import { describe, expect, it } from 'vitest';
import { INSTRUMENTOS, type InstrumentoId } from '@/lib/instrumentosClinicos';
import {
  FAIXAS_DO_RETORNO,
  dataCurta,
  faixaDoRetorno,
  mostraNumero,
  passoDoRetorno,
  posicaoNaBarra,
  segmentosDaBarra,
} from '@/lib/retornoQuestionario';
import { CATEGORIA_DO_INSTRUMENTO, nivelDoResultado } from '@/utils/myid/mapaCliente';

/** Respostas que somam exatamente `total` (cada pergunta vai de 0 a 3). */
function respostasQueSomam(total: number): Record<string, number> {
  const notas: Record<string, number> = {};
  let resto = total;
  for (let n = 1; n <= 9; n += 1) {
    const v = Math.min(3, resto);
    notas[`q${n}`] = v;
    resto -= v;
  }
  return notas;
}

describe('faixas do retorno do PHQ-9', () => {
  const faixas = FAIXAS_DO_RETORNO.phq9 ?? [];

  it('cobrem toda nota de 0 a 27 e batem com a classificação que o app grava', () => {
    expect(faixas.at(-1)?.ate).toBe(INSTRUMENTOS.phq9.escoreMax);
    let anterior = -1;
    for (const f of faixas) {
      expect(f.ate).toBeGreaterThan(anterior);
      anterior = f.ate;
    }
    for (let nota = 0; nota <= 27; nota += 1) {
      const { escore, classificacao } = INSTRUMENTOS.phq9.pontuar(respostasQueSomam(nota));
      expect(escore).toBe(nota);
      const faixa = faixas.find((f) => nota <= f.ate);
      expect(faixa?.classificacao, `nota ${nota}`).toBe(classificacao);
    }
  });

  it('só as duas faixas mais altas mostram o aviso com CVV e SAMU', () => {
    expect(faixas.filter((f) => f.ajuda).map((f) => f.classificacao)).toEqual(['humor_mod_grave', 'humor_grave']);
  });

  it('nenhum texto diz que é diagnóstico nem fala "clínica"', () => {
    for (const f of faixas) {
      expect(f.texto).not.toMatch(/clínica/i);
      expect(f.texto).not.toMatch(/você tem depress|você está com depress/i);
    }
  });

  it('a barra soma o total de notas (0 a 27) e a marca fica dentro dela', () => {
    const segmentos = segmentosDaBarra('phq9');
    expect(segmentos.reduce((soma, s) => soma + s.tamanho, 0)).toBe(28);
    expect(segmentos.map((s) => s.tamanho)).toEqual([5, 5, 5, 5, 8]);
    expect(posicaoNaBarra('phq9', 0)).toBeGreaterThan(0);
    expect(posicaoNaBarra('phq9', 27)).toBeLessThan(100);
    expect(posicaoNaBarra('phq9', 99)).toBe(posicaoNaBarra('phq9', 27));
    expect(posicaoNaBarra('phq9', Number.NaN)).toBeNull();
  });

  it('instrumento sem texto aprovado não tem faixa nem barra', () => {
    expect(faixaDoRetorno('isi', 'insonia_grave')).toBeNull();
    expect(segmentosDaBarra('isi')).toEqual([]);
  });
});

describe('próximo passo do retorno', () => {
  it('resultado que põe o mapa em atenção leva ao profissional da categoria do questionário', () => {
    expect(passoDoRetorno('phq9', 'humor_moderado')).toEqual({ tipo: 'profissional', categoria: 'Psicologia' });
    expect(passoDoRetorno('phq9', 'humor_grave')).toEqual({ tipo: 'profissional', categoria: 'Psicologia' });
    expect(passoDoRetorno('nmq', 'difuso')).toEqual({ tipo: 'profissional', categoria: 'Fisioterapia' });
    expect(passoDoRetorno('ipaq', 'sedentario')).toEqual({ tipo: 'profissional', categoria: 'Educação Física' });
  });

  it('resultado sem sinal, ou questionário sem categoria, leva ao mapa', () => {
    expect(passoDoRetorno('phq9', 'humor_minimo')).toEqual({ tipo: 'mapa' });
    expect(passoDoRetorno('phq9', 'humor_leve')).toEqual({ tipo: 'mapa' });
    expect(passoDoRetorno('parq', 'requer_atencao')).toEqual({ tipo: 'mapa' });
    expect(passoDoRetorno('whoqol', 'qv_baixa')).toEqual({ tipo: 'mapa' });
  });

  it('toda categoria indicada por questionário vem do mesmo lugar que o mapa usa', () => {
    const ids = Object.keys(CATEGORIA_DO_INSTRUMENTO) as InstrumentoId[];
    expect(ids.sort()).toEqual(['ipaq', 'isi', 'nmq', 'phq4', 'phq9', 'pss10', 'sbst']);
    expect(nivelDoResultado('phq9', 'humor_mod_grave')).toBe('vermelho');
    expect(nivelDoResultado('phq9', 'humor_leve')).toBeNull();
  });
});

describe('detalhes de exibição', () => {
  it('mostra o número só quando a soma tem sentido para o cliente', () => {
    expect(mostraNumero('phq9')).toBe(true);
    expect(mostraNumero('isi')).toBe(true);
    expect(mostraNumero('parq')).toBe(false);
    expect(mostraNumero('nmq')).toBe(false);
    expect(mostraNumero('ipaq')).toBe(false);
  });

  it('data curta omite o ano atual e mostra o de anos anteriores', () => {
    const agora = new Date(2026, 11, 21);
    expect(dataCurta('2026-12-01T12:00:00', agora)).toBe('01/12');
    expect(dataCurta('2025-03-09T12:00:00', agora)).toBe('09/03/2025');
    expect(dataCurta('lixo', agora)).toBeNull();
    expect(dataCurta(null, agora)).toBeNull();
  });
});
