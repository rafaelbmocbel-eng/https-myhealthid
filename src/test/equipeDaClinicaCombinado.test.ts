import { describe, expect, it } from 'vitest';
import {
  ERRO_DA_META, ERRO_DA_OBSERVACAO, ERRO_DO_ALUGUEL, ERRO_DO_PERCENTUAL, LIMITE_DA_OBSERVACAO, OPCOES_DO_COMBINADO,
  andamentoDaTroca, lerNumeroDigitado, rascunhoDoCombinado, rascunhoMudou, repartoDaPorcentagem, resumoDoCombinado,
  textoDoPercentual, validarCombinado, type RascunhoDoCombinado,
} from '@/lib/equipeDaClinica/combinado';
import type { Combinado } from '@/lib/equipeDaClinica/tipos';
import { MARINA } from './helpers/equipeDaClinicaFixture';

const normal = (texto: string) => texto.replace(/\u00a0/g, ' ');

const porcentagem = (pct: number, obs: string | null = null): Combinado => ({
  modelo: 'porcentagem', percentual_profissional: pct, aluguel_mensal: null, meta_indicacoes: null, observacao: obs, atualizado_em: null,
});
const aluguel = (valor: number): Combinado => ({
  modelo: 'aluguel', percentual_profissional: null, aluguel_mensal: valor, meta_indicacoes: null, observacao: null, atualizado_em: null,
});
const troca = (meta: number | null): Combinado => ({
  modelo: 'troca', percentual_profissional: null, aluguel_mensal: null, meta_indicacoes: meta, observacao: null, atualizado_em: null,
});

function rascunho(parcial: Partial<RascunhoDoCombinado>): RascunhoDoCombinado {
  return { modelo: 'nenhum', percentual: '', aluguel: '', meta: '', observacao: '', ...parcial };
}

describe('número digitado do jeito brasileiro', () => {
  it.each([
    ['60', 60], ['60,5', 60.5], ['60%', 60], ['1.500', 1500], ['1.500,50', 1500.5], ['1500,5', 1500.5], ['R$ 800', 800],
    ['R$ 1.234.567,89', 1234567.89], ['0', 0], ['12,', 12], ['1.5', 1.5], ['  40  ', 40],
  ])('lê "%s" como %s', (texto, esperado) => {
    expect(lerNumeroDigitado(texto)).toBe(esperado);
  });

  it.each(['', '   ', 'abc', '1,2,3', '1.2.3', '12a', '-5', '1,5,0', ',5', '1..500', '--'])('não aceita "%s"', (texto) => {
    expect(lerNumeroDigitado(texto)).toBeNull();
  });
});

describe('o que aparece de cada combinado', () => {
  it('sem combinado', () => {
    expect(resumoDoCombinado(null)).toEqual({ etiqueta: 'Sem combinado de pagamento', frase: 'Ainda não há combinado de pagamento com essa pessoa.' });
  });

  it('porcentagem diz as duas partes, que fecham 100', () => {
    const r = resumoDoCombinado(porcentagem(60));
    expect(r.etiqueta).toBe('Porcentagem: 60% fica com o profissional');
    expect(r.frase).toBe('Porcentagem: 60% fica com o profissional e 40% com a clínica.');
    expect(resumoDoCombinado(porcentagem(33.33)).frase).toBe('Porcentagem: 33,33% fica com o profissional e 66,67% com a clínica.');
    expect(resumoDoCombinado(porcentagem(0)).frase).toContain('0% fica com o profissional e 100% com a clínica');
    expect(resumoDoCombinado(porcentagem(100)).frase).toContain('100% fica com o profissional e 0% com a clínica');
  });

  it('aluguel diz o valor por mês', () => {
    expect(normal(resumoDoCombinado(aluguel(1500)).etiqueta)).toBe('Aluguel: R$ 1.500,00 por mês');
    expect(normal(resumoDoCombinado(aluguel(800.5)).frase)).toBe('Aluguel: a pessoa paga R$ 800,50 por mês pelo uso do espaço.');
  });

  it('troca, com e sem meta', () => {
    expect(resumoDoCombinado(troca(null)).etiqueta).toBe('Troca por indicações');
    expect(resumoDoCombinado(troca(4)).etiqueta).toBe('Troca por indicações: meta de 4 por mês');
    expect(resumoDoCombinado(troca(4)).frase).toContain('meta de 4 por mês');
    expect(resumoDoCombinado(troca(null)).frase).toBe('Troca: sem porcentagem nem aluguel. Em troca, a pessoa traz clientes novos para a clínica.');
  });

  it('um combinado que veio incompleto do servidor não quebra a tela', () => {
    const vazio: Combinado = { modelo: 'porcentagem', percentual_profissional: null, aluguel_mensal: null, meta_indicacoes: null, observacao: null, atualizado_em: null };
    expect(resumoDoCombinado(vazio).etiqueta).toBe('Sem combinado de pagamento');
  });

  it('as quatro opções da tela, na ordem, e "Sem combinado" por último', () => {
    expect(OPCOES_DO_COMBINADO.map((o) => o.modelo)).toEqual(['porcentagem', 'aluguel', 'troca', 'nenhum']);
    expect(OPCOES_DO_COMBINADO.map((o) => o.rotulo)).toEqual(['Porcentagem', 'Aluguel', 'Troca por indicações', 'Sem combinado']);
  });

  it('percentual com vírgula brasileira', () => {
    expect(textoDoPercentual(60)).toBe('60%');
    expect(textoDoPercentual(12.5)).toBe('12,5%');
  });
});

describe('repartição da porcentagem', () => {
  it('as duas partes sempre somam exatamente o recebido', () => {
    expect(repartoDaPorcentagem(5320, 40)).toEqual({ profissional: 2128, clinica: 3192 });
    const r = repartoDaPorcentagem(100.01, 33.33);
    expect(Math.round((r.profissional + r.clinica) * 100)).toBe(10001);
    expect(repartoDaPorcentagem(0.1, 50).profissional + repartoDaPorcentagem(0.1, 50).clinica).toBeCloseTo(0.1, 10);
  });

  it('meio centavo ou mais arredonda para cima, e o que sobra fica com a outra parte', () => {
    expect(repartoDaPorcentagem(10.01, 60)).toEqual({ profissional: 6.01, clinica: 4 });
    expect(repartoDaPorcentagem(0.05, 50)).toEqual({ profissional: 0.03, clinica: 0.02 });
  });

  it('0% e 100%, e nada recebido', () => {
    expect(repartoDaPorcentagem(1000, 0)).toEqual({ profissional: 0, clinica: 1000 });
    expect(repartoDaPorcentagem(1000, 100)).toEqual({ profissional: 1000, clinica: 0 });
    expect(repartoDaPorcentagem(0, 60)).toEqual({ profissional: 0, clinica: 0 });
  });
});

describe('andamento da troca por indicações', () => {
  it('com meta e em um mês inteiro, compara', () => {
    expect(andamentoDaTroca(3, 4, true)).toEqual({ texto: '3 de 4 clientes novos', pct: 75, atingiu: false });
    expect(andamentoDaTroca(4, 4, true)).toEqual({ texto: '4 de 4 clientes novos', pct: 100, atingiu: true });
    expect(andamentoDaTroca(9, 4, true)).toEqual({ texto: '9 de 4 clientes novos', pct: 100, atingiu: true });
    expect(andamentoDaTroca(0, 1, true).texto).toBe('0 de 1 cliente novo');
  });

  it('a meta é por mês: em "Hoje" ou "7 dias" só mostra quantos vieram', () => {
    expect(andamentoDaTroca(3, 4, false)).toEqual({ texto: '3 clientes novos', pct: null, atingiu: false });
  });

  it('sem meta, só conta', () => {
    expect(andamentoDaTroca(1, null, true)).toEqual({ texto: '1 cliente novo', pct: null, atingiu: false });
    expect(andamentoDaTroca(0, null, true).texto).toBe('0 clientes novos');
  });
});

describe('rascunho a partir do que está salvo', () => {
  it('sem combinado começa em "Sem combinado" e tudo vazio', () => {
    expect(rascunhoDoCombinado(null)).toEqual({ modelo: 'nenhum', percentual: '', aluguel: '', meta: '', observacao: '' });
  });

  it('cada modelo preenche só o seu campo, com vírgula', () => {
    expect(rascunhoDoCombinado(porcentagem(60.5, 'Acordado em dezembro'))).toEqual({
      modelo: 'porcentagem', percentual: '60,5', aluguel: '', meta: '', observacao: 'Acordado em dezembro',
    });
    expect(rascunhoDoCombinado(aluguel(1500))).toMatchObject({ modelo: 'aluguel', aluguel: '1500,00' });
    expect(rascunhoDoCombinado(troca(4))).toMatchObject({ modelo: 'troca', meta: '4' });
    expect(rascunhoDoCombinado(troca(null))).toMatchObject({ modelo: 'troca', meta: '' });
  });

  it('o rascunho de um combinado salvo volta a ser aceito sem mudar nada', () => {
    for (const c of [porcentagem(60), aluguel(1500), troca(4), troca(null)]) {
      const r = validarCombinado(MARINA, rascunhoDoCombinado(c));
      expect(r.ok).toBe(true);
      expect(rascunhoMudou(c, rascunhoDoCombinado(c))).toBe(false);
    }
  });
});

describe('conferência do que foi digitado', () => {
  const ok = (r: RascunhoDoCombinado) => {
    const v = validarCombinado(MARINA, r);
    if (v.ok === false) throw new Error(`esperava ok, veio ${JSON.stringify(v.erros)}`);
    return v.argumentos;
  };
  const erros = (r: RascunhoDoCombinado) => {
    const v = validarCombinado(MARINA, r);
    if (v.ok === true) throw new Error('esperava erro');
    return v.erros;
  };

  it('porcentagem de 0 a 100, com vírgula ou ponto', () => {
    expect(ok(rascunho({ modelo: 'porcentagem', percentual: '60' }))).toEqual({
      p_user: MARINA, p_modelo: 'porcentagem', p_percentual: 60, p_aluguel: null, p_meta: null, p_observacao: null,
    });
    expect(ok(rascunho({ modelo: 'porcentagem', percentual: '33,333' })).p_percentual).toBe(33.33);
    expect(ok(rascunho({ modelo: 'porcentagem', percentual: '0' })).p_percentual).toBe(0);
    expect(ok(rascunho({ modelo: 'porcentagem', percentual: '100%' })).p_percentual).toBe(100);
  });

  it.each(['', '100,01', '101', 'abc', '-1'])('porcentagem "%s" não passa', (texto) => {
    expect(erros(rascunho({ modelo: 'porcentagem', percentual: texto }))).toEqual({ percentual: ERRO_DO_PERCENTUAL });
  });

  it('aluguel maior que zero, até um milhão', () => {
    expect(ok(rascunho({ modelo: 'aluguel', aluguel: '1.500,00' })).p_aluguel).toBe(1500);
    expect(ok(rascunho({ modelo: 'aluguel', aluguel: 'R$ 800' })).p_aluguel).toBe(800);
    expect(ok(rascunho({ modelo: 'aluguel', aluguel: '0,01' })).p_aluguel).toBe(0.01);
    expect(ok(rascunho({ modelo: 'aluguel', aluguel: '1000000' })).p_aluguel).toBe(1_000_000);
  });

  it.each(['', '0', '0,00', '1000000,01', '1.000.001', 'oito'])('aluguel "%s" não passa', (texto) => {
    expect(erros(rascunho({ modelo: 'aluguel', aluguel: texto }))).toEqual({ aluguel: ERRO_DO_ALUGUEL });
  });

  it('troca: a meta é opcional; se vier, é inteiro de 1 a 1.000', () => {
    expect(ok(rascunho({ modelo: 'troca' })).p_meta).toBeNull();
    expect(ok(rascunho({ modelo: 'troca', meta: '   ' })).p_meta).toBeNull();
    expect(ok(rascunho({ modelo: 'troca', meta: '4' })).p_meta).toBe(4);
    expect(ok(rascunho({ modelo: 'troca', meta: '1000' })).p_meta).toBe(1000);
    for (const ruim of ['0', '1001', '2,5', 'muitos', '-3']) {
      expect(erros(rascunho({ modelo: 'troca', meta: ruim }))).toEqual({ meta: ERRO_DA_META });
    }
  });

  it('campos que não são do modelo escolhido vão vazios, mesmo se sobrou texto digitado', () => {
    const a = ok(rascunho({ modelo: 'aluguel', percentual: '60', aluguel: '800', meta: '3' }));
    expect(a).toMatchObject({ p_percentual: null, p_aluguel: 800, p_meta: null });
    const t = ok(rascunho({ modelo: 'troca', percentual: 'lixo', aluguel: 'lixo', meta: '' }));
    expect(t).toMatchObject({ p_percentual: null, p_aluguel: null, p_meta: null });
  });

  it('"Sem combinado" apaga: manda o modelo "nenhum" sem nada, até a observação', () => {
    expect(ok(rascunho({ modelo: 'nenhum', percentual: '60', observacao: 'qualquer coisa' }))).toEqual({
      p_user: MARINA, p_modelo: 'nenhum', p_percentual: null, p_aluguel: null, p_meta: null, p_observacao: null,
    });
  });

  it('observação: tira espaços das pontas, vazia vira nada, e vai até 300 letras', () => {
    expect(ok(rascunho({ modelo: 'troca', observacao: '  combinado de boca  ' })).p_observacao).toBe('combinado de boca');
    expect(ok(rascunho({ modelo: 'troca', observacao: '   ' })).p_observacao).toBeNull();
    expect(ok(rascunho({ modelo: 'troca', observacao: 'a'.repeat(LIMITE_DA_OBSERVACAO) })).p_observacao).toHaveLength(LIMITE_DA_OBSERVACAO);
    expect(erros(rascunho({ modelo: 'troca', observacao: 'a'.repeat(LIMITE_DA_OBSERVACAO + 1) }))).toEqual({ observacao: ERRO_DA_OBSERVACAO });
  });

  it('mostra todos os erros de uma vez', () => {
    expect(erros(rascunho({ modelo: 'porcentagem', percentual: 'x', observacao: 'a'.repeat(301) }))).toEqual({
      percentual: ERRO_DO_PERCENTUAL, observacao: ERRO_DA_OBSERVACAO,
    });
  });
});

describe('o que mudou em relação ao salvo', () => {
  it('sem combinado salvo, escolher um modelo já é mudança', () => {
    expect(rascunhoMudou(null, rascunho({ modelo: 'nenhum' }))).toBe(false);
    expect(rascunhoMudou(null, rascunho({ modelo: 'troca' }))).toBe(true);
  });

  it('mudar o número, o modelo ou a observação liga o Salvar; escrever igual de outro jeito não', () => {
    const salvo = porcentagem(60, 'combinado');
    const base = rascunhoDoCombinado(salvo);
    expect(rascunhoMudou(salvo, base)).toBe(false);
    expect(rascunhoMudou(salvo, { ...base, percentual: '60,0' })).toBe(false);
    expect(rascunhoMudou(salvo, { ...base, percentual: '55' })).toBe(true);
    expect(rascunhoMudou(salvo, { ...base, observacao: 'outro' })).toBe(true);
    expect(rascunhoMudou(salvo, { ...base, observacao: ' combinado ' })).toBe(false);
    expect(rascunhoMudou(salvo, { ...base, modelo: 'aluguel', aluguel: '800' })).toBe(true);
    expect(rascunhoMudou(salvo, { ...base, modelo: 'nenhum' })).toBe(true);
  });

  it('campo de outro modelo que sobrou na tela não conta como mudança', () => {
    const salvo = aluguel(1500);
    const r = { ...rascunhoDoCombinado(salvo), percentual: '70' };
    expect(rascunhoMudou(salvo, r)).toBe(false);
  });
});
