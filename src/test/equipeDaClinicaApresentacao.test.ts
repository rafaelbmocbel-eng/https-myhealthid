import { describe, expect, it } from 'vitest';
import {
  CORES_DA_DIVISAO, comparacaoDoPeriodo, corDaDivisao, diaNoBrasil, reaisCurto, rotuloDaSemana, textoDeDesde, textoDeFaltas,
  textoDoDiaDoAceite, textoDosProximos7, valorDeFaltas,
} from '@/lib/equipeDaClinica/apresentacao';
import { parteDoRecebido, rotuloDoPapel } from '@/lib/equipeDaClinica/regras';

const normal = (texto: string) => texto.replace(/\u00a0/g, ' ');

describe('valores e cores', () => {
  it('o cartão mostra reais sem centavos', () => {
    expect(normal(reaisCurto(5320))).toBe('R$ 5.320');
    expect(normal(reaisCurto(0))).toBe('R$ 0');
    expect(normal(reaisCurto(1234.56))).toBe('R$ 1.235');
  });

  it('as cores da divisão repetem a partir da quarta pessoa', () => {
    expect(CORES_DA_DIVISAO).toHaveLength(3);
    expect(corDaDivisao(0)).toBe(CORES_DA_DIVISAO[0]);
    expect(corDaDivisao(2)).toBe(CORES_DA_DIVISAO[2]);
    expect(corDaDivisao(3)).toBe(CORES_DA_DIVISAO[0]);
    expect(corDaDivisao(7)).toBe(CORES_DA_DIVISAO[1]);
  });

  it('parte do recebido é a fatia da pessoa; sem nada recebido pela equipe, não há fatia', () => {
    expect(parteDoRecebido(500, 2000)).toBe(25);
    expect(parteDoRecebido(2000, 2000)).toBe(100);
    expect(parteDoRecebido(0, 2000)).toBe(0);
    expect(parteDoRecebido(100, 0)).toBeNull();
    expect(parteDoRecebido(0, 0)).toBeNull();
    expect(parteDoRecebido(5000, 2000)).toBe(100);
  });

  it('o papel aparece como Administrador ou Profissional', () => {
    expect(rotuloDoPapel('dono')).toBe('Administrador');
    expect(rotuloDoPapel('profissional')).toBe('Profissional');
  });
});

describe('comparação com o período de antes', () => {
  const quando = 'em relação a novembro, até o dia 28';

  it('compara o recebido quando antes houve recebimento', () => {
    const f = comparacaoDoPeriodo({ recebido: 1090, feitas: 10 }, { recebido: 1000, feitas: 99 }, quando);
    expect(f).not.toBeNull();
    expect(f?.tom).toBe('sobe');
    expect(f?.variacao).toBe('+9%');
    expect(normal(f?.resto ?? '')).toBe('no recebido em relação a novembro, até o dia 28 (R$ 1.000,00)');
  });

  it('mostra queda e igualdade', () => {
    const cai = comparacaoDoPeriodo({ recebido: 900, feitas: 0 }, { recebido: 1000, feitas: 0 }, quando);
    expect(cai?.tom).toBe('desce');
    expect(cai?.variacao).toBe('−10%');
    const igual = comparacaoDoPeriodo({ recebido: 1000, feitas: 0 }, { recebido: 1000, feitas: 0 }, quando);
    expect(igual?.tom).toBe('igual');
    expect(igual?.variacao).toBe('igual');
  });

  it('sem recebido antes, compara as consultas feitas', () => {
    const f = comparacaoDoPeriodo({ recebido: 0, feitas: 30 }, { recebido: 0, feitas: 20 }, quando);
    expect(f?.variacao).toBe('+50%');
    expect(f?.resto).toBe('nas consultas feitas em relação a novembro, até o dia 28 (20)');
  });

  it('sem nada para comparar, não diz nada', () => {
    expect(comparacaoDoPeriodo({ recebido: 10, feitas: 1 }, null, quando)).toBeNull();
    expect(comparacaoDoPeriodo({ recebido: 10, feitas: 1 }, { recebido: 0, feitas: 0 }, quando)).toBeNull();
  });
});

describe('textos curtos da agenda', () => {
  it('próximos 7 dias, no singular e no plural', () => {
    expect(textoDosProximos7(52, 34)).toBe('52 consultas marcadas · 34 horários livres');
    expect(textoDosProximos7(1, 1)).toBe('1 consulta marcada · 1 horário livre');
    expect(textoDosProximos7(0, 0)).toBe('0 consultas marcadas · 0 horários livres');
  });

  it('faltas na linha do total e no cartãozinho', () => {
    expect(textoDeFaltas(21, 8)).toBe('21 faltas (8%)');
    expect(textoDeFaltas(1, 5)).toBe('1 falta (5%)');
    expect(textoDeFaltas(2, null)).toBe('2 faltas');
    expect(textoDeFaltas(0, null)).toBe('Nenhuma falta');
    expect(valorDeFaltas(0, null)).toBe('0');
    expect(valorDeFaltas(3, 8)).toBe('3 (8%)');
    expect(valorDeFaltas(3, null)).toBe('3');
  });

  it('cada semana da barra mostra os dias dela', () => {
    expect(rotuloDaSemana('2026-12-01', '2026-12-07')).toBe('1–7');
    expect(rotuloDaSemana('2026-12-08', '2026-12-14')).toBe('8–14');
    expect(rotuloDaSemana('2026-12-29', '2026-12-29')).toBe('29');
  });
});

describe('datas no fuso do Brasil', () => {
  it('o dia vem do horário de Brasília, não do UTC', () => {
    expect(diaNoBrasil('2026-12-28T02:30:00Z')).toBe('2026-12-27');
    expect(diaNoBrasil('2026-12-28T12:00:00Z')).toBe('2026-12-28');
    expect(diaNoBrasil(null)).toBeNull();
    expect(diaNoBrasil('')).toBeNull();
    expect(diaNoBrasil('isso não é data')).toBeNull();
  });

  it('"na clínica desde" usa a data do aceite do convite', () => {
    expect(textoDeDesde('2026-09-02T15:00:00Z')).toBe('na clínica desde 02/09/2026');
    expect(textoDeDesde('2026-09-02T01:00:00Z')).toBe('na clínica desde 01/09/2026');
    expect(textoDeDesde(null)).toBeNull();
  });

  it('o aceite de hoje aparece como "Hoje", os outros com a data inteira', () => {
    expect(textoDoDiaDoAceite('2026-12-28T15:00:00Z', '2026-12-28')).toBe('Hoje, 28/12');
    expect(textoDoDiaDoAceite('2026-09-02T15:00:00Z', '2026-12-28')).toBe('02/09/2026');
    expect(textoDoDiaDoAceite(null, '2026-12-28')).toBeNull();
  });
});
