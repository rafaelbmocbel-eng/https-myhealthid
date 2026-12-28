import { describe, expect, it } from 'vitest';
import {
  lerPeriodoDaUrl, periodoDaEquipe, periodoParaComparar, periodoParaUrl, rotuloDoPeriodo, somarDias, ultimoDiaDoMes,
} from '@/lib/equipeDaClinica/periodos';

const HOJE = '2026-12-28';

describe('dias (texto, sem depender do fuso do aparelho)', () => {
  it('soma dias atravessando mês, ano e fevereiro bissexto', () => {
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(somarDias('2027-01-01', -1)).toBe('2026-12-31');
    expect(somarDias('2026-03-01', -1)).toBe('2026-02-28');
    expect(somarDias('2028-03-01', -1)).toBe('2028-02-29');
    expect(somarDias('2026-12-28', 0)).toBe('2026-12-28');
    expect(somarDias('2026-12-28', -6)).toBe('2026-12-22');
  });

  it('dia que não é AAAA-MM-DD é erro, para não calcular com lixo', () => {
    expect(() => somarDias('28/12/2026', 1)).toThrow();
    expect(() => somarDias('', 1)).toThrow();
  });

  it('acha o último dia de cada mês', () => {
    expect(ultimoDiaDoMes('2026-12-01')).toBe('2026-12-31');
    expect(ultimoDiaDoMes('2026-02-10')).toBe('2026-02-28');
    expect(ultimoDiaDoMes('2028-02-01')).toBe('2028-02-29');
    expect(ultimoDiaDoMes('2026-04-01')).toBe('2026-04-30');
  });
});

describe('períodos da tela Equipe da clínica', () => {
  it('Hoje é um dia só', () => {
    expect(periodoDaEquipe('hoje', HOJE, HOJE)).toEqual({ tipo: 'hoje', inicio: HOJE, fim: HOJE, mes: null });
  });

  it('7 dias são os 7 que terminam hoje, contando hoje', () => {
    expect(periodoDaEquipe('sete_dias', HOJE, HOJE)).toEqual({ tipo: 'sete_dias', inicio: '2026-12-22', fim: HOJE, mes: null });
  });

  it('Mês é do primeiro ao último dia, e qualquer dia do mês serve de entrada', () => {
    expect(periodoDaEquipe('mes', '2026-12-17', HOJE)).toEqual({ tipo: 'mes', inicio: '2026-12-01', fim: '2026-12-31', mes: '2026-12-01' });
    expect(periodoDaEquipe('mes', '2026-02-01', HOJE).fim).toBe('2026-02-28');
  });
});

describe('com o que comparar', () => {
  it('Hoje não compara: um dia só diz pouco', () => {
    expect(periodoParaComparar(periodoDaEquipe('hoje', HOJE, HOJE), HOJE)).toBeNull();
  });

  it('7 dias comparam com os 7 anteriores', () => {
    const c = periodoParaComparar(periodoDaEquipe('sete_dias', HOJE, HOJE), HOJE);
    expect(c?.periodo.inicio).toBe('2026-12-15');
    expect(c?.periodo.fim).toBe('2026-12-21');
    expect(c?.texto).toBe('em relação aos 7 dias anteriores');
  });

  it('o mês em andamento compara com o mês passado só até o mesmo dia, para os dois lados terem a mesma quantidade de dias', () => {
    const c = periodoParaComparar(periodoDaEquipe('mes', HOJE, HOJE), HOJE);
    expect(c?.periodo.inicio).toBe('2026-11-01');
    expect(c?.periodo.fim).toBe('2026-11-28');
    expect(c?.texto).toBe('em relação a novembro, até o dia 28');
  });

  it('dia 31 comparando com fevereiro vai até o fim de fevereiro', () => {
    const hoje = '2026-03-31';
    const c = periodoParaComparar(periodoDaEquipe('mes', hoje, hoje), hoje);
    expect(c?.periodo.fim).toBe('2026-02-28');
    expect(c?.texto).toBe('em relação a fevereiro, até o dia 28');
  });

  it('janeiro compara com dezembro do ano anterior', () => {
    const hoje = '2027-01-15';
    const c = periodoParaComparar(periodoDaEquipe('mes', hoje, hoje), hoje);
    expect(c?.periodo.inicio).toBe('2026-12-01');
    expect(c?.periodo.fim).toBe('2026-12-15');
    expect(c?.texto).toBe('em relação a dezembro, até o dia 15');
  });

  it('um mês que já acabou compara com o mês inteiro de antes', () => {
    const c = periodoParaComparar(periodoDaEquipe('mes', '2026-11-01', HOJE), HOJE);
    expect(c?.periodo.inicio).toBe('2026-10-01');
    expect(c?.periodo.fim).toBe('2026-10-31');
    expect(c?.texto).toBe('em relação a outubro');
  });
});

describe('rótulo do período', () => {
  it('diz o dia, a faixa ou o mês', () => {
    expect(rotuloDoPeriodo(periodoDaEquipe('hoje', HOJE, HOJE))).toBe('Hoje, 28/12');
    expect(rotuloDoPeriodo(periodoDaEquipe('sete_dias', HOJE, HOJE))).toBe('22/12 a 28/12');
    expect(rotuloDoPeriodo(periodoDaEquipe('mes', HOJE, HOJE))).toBe('Dezembro 2026');
  });
});

describe('período no endereço da página', () => {
  it('lê hoje, 7 dias e mês; sem nada vale o mês atual', () => {
    expect(lerPeriodoDaUrl('hoje', null, HOJE).tipo).toBe('hoje');
    expect(lerPeriodoDaUrl('7dias', null, HOJE).tipo).toBe('sete_dias');
    expect(lerPeriodoDaUrl(null, null, HOJE)).toMatchObject({ tipo: 'mes', inicio: '2026-12-01' });
    expect(lerPeriodoDaUrl(null, '2026-11', HOJE)).toMatchObject({ tipo: 'mes', inicio: '2026-11-01', fim: '2026-11-30' });
  });

  it('mês no futuro, estranho ou período desconhecido não quebram: valem o que dá', () => {
    expect(lerPeriodoDaUrl(null, '2027-05', HOJE).inicio).toBe('2026-12-01');
    expect(lerPeriodoDaUrl(null, 'abc', HOJE).inicio).toBe('2026-12-01');
    expect(lerPeriodoDaUrl('xyz', '2026-10', HOJE)).toMatchObject({ tipo: 'mes', inicio: '2026-10-01' });
  });

  it('escreve só o que foge do padrão (o mês atual não precisa aparecer no endereço)', () => {
    expect(periodoParaUrl('hoje', '2026-12-01', HOJE)).toEqual({ p: 'hoje' });
    expect(periodoParaUrl('sete_dias', '2026-12-01', HOJE)).toEqual({ p: '7dias' });
    expect(periodoParaUrl('mes', '2026-12-01', HOJE)).toEqual({});
    expect(periodoParaUrl('mes', '2026-11-01', HOJE)).toEqual({ mes: '2026-11' });
  });
});
