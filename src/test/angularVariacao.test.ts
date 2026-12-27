import { describe, expect, it } from 'vitest';
import { ERRO_DO_METODO_GRAUS } from '@/lib/angular/laudoPostural';
import { LEGENDA_DO_MARCADOR, ROTULO_DA_FAIXA, faixaDaVariacao } from '@/lib/angular/variacao';

describe('Marcador "dentro de 3°" da diferença entre avaliações', () => {
  it('usa o mesmo erro do método que o laudo (3°) e o limite é inclusivo', () => {
    expect(ERRO_DO_METODO_GRAUS).toBe(3);
    expect(faixaDaVariacao(3)).toBe('dentro_do_erro');
    expect(faixaDaVariacao(-3)).toBe('dentro_do_erro');
    expect(faixaDaVariacao(3.1)).toBe('acima_do_erro');
    expect(faixaDaVariacao(-3.1)).toBe('acima_do_erro');
  });

  it('diferença zero e pequena cabe no erro, com o sinal sem importar', () => {
    expect(faixaDaVariacao(0)).toBe('dentro_do_erro');
    expect(faixaDaVariacao(-0.4)).toBe('dentro_do_erro');
    expect(faixaDaVariacao(2.9)).toBe('dentro_do_erro');
  });

  it('arredonda para uma casa como a tabela: 3,04 aparece "3,0" e fica dentro; 3,06 aparece "3,1" e passa', () => {
    expect(faixaDaVariacao(3.04)).toBe('dentro_do_erro');
    expect(faixaDaVariacao(3.06)).toBe('acima_do_erro');
  });

  it('sem diferença (lado trocado, medida só de um lado) ou fora de graus não tem marcador', () => {
    expect(faixaDaVariacao(null)).toBeNull();
    expect(faixaDaVariacao(undefined)).toBeNull();
    expect(faixaDaVariacao(Number.NaN)).toBeNull();
    expect(faixaDaVariacao(1.2, 'cm')).toBeNull();
    expect(faixaDaVariacao(10, '%')).toBeNull();
    expect(faixaDaVariacao(1.2, 'graus')).toBe('dentro_do_erro');
  });

  it('o texto não diz que a postura melhorou, piorou ou mudou', () => {
    expect(ROTULO_DA_FAIXA).toEqual({ dentro_do_erro: 'dentro de 3°', acima_do_erro: 'maior que 3°' });
    expect(LEGENDA_DO_MARCADOR).toBe(
      'dentro de 3° = a diferença cabe no erro do método da foto. maior que 3° = passou desse erro, mas isso ainda não prova que a postura mudou: confira se as duas fotos foram feitas do mesmo jeito.',
    );
    expect(`${ROTULO_DA_FAIXA.dentro_do_erro} ${ROTULO_DA_FAIXA.acima_do_erro} ${LEGENDA_DO_MARCADOR}`).not.toMatch(/melhor|pior|evoluiu|normal|saud[aá]vel/i);
  });
});
