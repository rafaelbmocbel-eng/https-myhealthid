import { describe, expect, it } from 'vitest';
import { rotuloDaComparacaoNoPdf } from '@/components/angular/textosSessao';

const avaliacao = (id: string, iniciadaEm: string) => ({ id, iniciadaEm });

describe('texto da caixinha "Incluir a comparação" dos PDFs', () => {
  const abril = avaliacao('a', '2026-04-01T15:00:00.000Z');
  const marco = avaliacao('m', '2026-03-01T15:00:00.000Z');
  const agora = new Date('2026-06-10T12:00:00.000Z');

  it('sem avaliação anterior, diz que ainda não há', () => {
    expect(rotuloDaComparacaoNoPdf(null, null, agora)).toBe('Incluir a comparação com a avaliação anterior (ainda não há)');
    expect(rotuloDaComparacaoNoPdf(null, undefined, agora)).toBe('Incluir a comparação com a avaliação anterior (ainda não há)');
  });

  it('diz a data da avaliação com a qual vai comparar', () => {
    expect(rotuloDaComparacaoNoPdf(abril, abril, agora)).toBe('Incluir a comparação com a avaliação de 01/04/2026');
    expect(rotuloDaComparacaoNoPdf(abril, undefined, agora), 'sem a avaliação do PDF da sessão, é a mesma').toBe('Incluir a comparação com a avaliação de 01/04/2026');
  });

  it('usa o dia de Brasília: 22h30 do dia 1º ainda é dia 1º, mesmo já sendo dia 2 em UTC', () => {
    expect(rotuloDaComparacaoNoPdf(avaliacao('b', '2026-04-02T01:30:00.000Z'), undefined, agora)).toBe('Incluir a comparação com a avaliação de 01/04/2026');
  });

  it('avisa quando a avaliação é de hoje, também pelo dia de Brasília', () => {
    expect(rotuloDaComparacaoNoPdf(avaliacao('h', '2026-06-10T09:00:00.000Z'), undefined, agora)).toBe('Incluir a comparação com a avaliação de 10/06/2026 (de hoje)');
    const quaseMeiaNoiteEmBelem = new Date('2026-06-11T02:00:00.000Z');
    expect(rotuloDaComparacaoNoPdf(avaliacao('h', '2026-06-10T09:00:00.000Z'), undefined, quaseMeiaNoiteEmBelem)).toContain('(de hoje)');
    expect(rotuloDaComparacaoNoPdf(abril, undefined, agora)).not.toContain('de hoje');
  });

  it('avaliação sem data válida: não inventa data', () => {
    expect(rotuloDaComparacaoNoPdf(avaliacao('x', ''), undefined, agora)).toBe('Incluir a comparação com a avaliação anterior (data não informada)');
    expect(rotuloDaComparacaoNoPdf(avaliacao('x', 'ontem'), undefined, agora)).toBe('Incluir a comparação com a avaliação anterior (data não informada)');
  });

  it('quando o PDF da sessão usa outra avaliação que a da posição, diz as duas; sendo a mesma, diz uma só', () => {
    expect(rotuloDaComparacaoNoPdf(marco, abril, agora)).toBe('Incluir a comparação com a avaliação de 01/03/2026 (o PDF da sessão usa a avaliação de 01/04/2026)');
    expect(rotuloDaComparacaoNoPdf(abril, avaliacao('a', '2026-04-01T15:00:00.000Z'), agora)).toBe('Incluir a comparação com a avaliação de 01/04/2026');
  });

  it('só o PDF da sessão tem avaliação para comparar: a caixinha diz que a comparação vale para ele', () => {
    expect(rotuloDaComparacaoNoPdf(null, abril, agora)).toBe('Incluir a comparação no PDF da sessão, com a avaliação de 01/04/2026');
  });
});
