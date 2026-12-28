import { describe, expect, it } from 'vitest';
import {
  lerCombinado, lerFicha, lerListaDoAceite, lerResumoDaEquipe, lerResumoDoTermo,
} from '@/lib/equipeDaClinica/tipos';
import { MARINA, PAULO, ficha, pessoa, recepcao, resumoDaEquipe, resumoDoTermo } from './helpers/equipeDaClinicaFixture';

describe('leitura do resumo da equipe', () => {
  it('aceita o que o servidor manda, sem mudar nada', () => {
    const original = resumoDaEquipe({ pessoas: [pessoa(), pessoa({ user_id: PAULO, nome: 'Paulo Lima' })], recepcao: [recepcao()] });
    expect(lerResumoDaEquipe(JSON.parse(JSON.stringify(original)))).toEqual(original);
  });

  it.each([null, undefined, 'texto', 42, [], {}, { periodo: { inicio: '2026-12-01', fim: '2026-12-31' }, hoje: '2026-12-28' }, { pessoas: [] }])(
    'resposta fora da forma (%j) vira nulo, para a tela mostrar o erro em vez de números errados', (dado) => {
      expect(lerResumoDaEquipe(dado)).toBeNull();
    },
  );

  it('números que chegam como texto viram número; faltando vira zero', () => {
    const lido = lerResumoDaEquipe({
      periodo: { inicio: '2026-12-01', fim: '2026-12-31' },
      hoje: '2026-12-28',
      pessoas: [{ user_id: MARINA, papel: 'profissional', vendas_valor: '3540.50', sessoes_valor: null, feitas: '12' }],
    });
    expect(lido?.pessoas[0]).toMatchObject({ vendas_valor: 3540.5, sessoes_valor: 0, feitas: 12, faltas: 0, avaliacoes: 0 });
  });

  it('pessoa sem identificação é descartada; a recepção pode vir vazia', () => {
    const lido = lerResumoDaEquipe({
      periodo: { inicio: '2026-12-01', fim: '2026-12-31' }, hoje: '2026-12-28',
      pessoas: [{ papel: 'profissional' }, { user_id: MARINA }, 'lixo', null],
    });
    expect(lido?.pessoas).toHaveLength(1);
    expect(lido?.pessoas[0].user_id).toBe(MARINA);
    expect(lido?.recepcao).toEqual([]);
  });

  it('papel desconhecido vale profissional; só "dono" é administrador', () => {
    const lido = lerResumoDaEquipe({
      periodo: { inicio: '2026-12-01', fim: '2026-12-31' }, hoje: '2026-12-28',
      pessoas: [{ user_id: 'a', papel: 'dono' }, { user_id: 'b', papel: 'recepcao' }, { user_id: 'c' }],
    });
    expect(lido?.pessoas.map((p) => p.papel)).toEqual(['dono', 'profissional', 'profissional']);
  });

  it('valores que só parecem booleanos não ligam nada: tem de ser true mesmo', () => {
    const lido = lerResumoDaEquipe({
      periodo: { inicio: '2026-12-01', fim: '2026-12-31' }, hoje: '2026-12-28',
      pessoas: [{ user_id: 'a', tem_horarios: 'true', verificado: 1, registro_preenchido: true }],
    });
    expect(lido?.pessoas[0]).toMatchObject({ tem_horarios: false, verificado: false, registro_preenchido: true });
  });

  it('próximos 7 dias só vêm quando pedidos', () => {
    const lido = lerResumoDaEquipe({
      periodo: { inicio: '2026-12-01', fim: '2026-12-31' }, hoje: '2026-12-28',
      pessoas: [{ user_id: 'a', proximos7: { marcadas: 3, livres: 5 } }, { user_id: 'b', proximos7: null }, { user_id: 'c' }],
    });
    expect(lido?.pessoas.map((p) => p.proximos7)).toEqual([{ marcadas: 3, livres: 5 }, null, null]);
  });
});

describe('leitura do combinado', () => {
  it('lê os três modelos e ignora modelo desconhecido', () => {
    expect(lerCombinado({ modelo: 'porcentagem', percentual_profissional: '60.00', observacao: 'x' })).toEqual({
      modelo: 'porcentagem', percentual_profissional: 60, aluguel_mensal: null, meta_indicacoes: null, observacao: 'x', atualizado_em: null,
    });
    expect(lerCombinado({ modelo: 'aluguel', aluguel_mensal: 1500 })?.aluguel_mensal).toBe(1500);
    expect(lerCombinado({ modelo: 'troca', meta_indicacoes: 4 })?.meta_indicacoes).toBe(4);
    expect(lerCombinado({ modelo: 'troca' })?.meta_indicacoes).toBeNull();
    expect(lerCombinado({ modelo: 'outro' })).toBeNull();
    expect(lerCombinado(null)).toBeNull();
    expect(lerCombinado('porcentagem')).toBeNull();
  });
});

describe('leitura da ficha', () => {
  it('aceita a ficha completa', () => {
    const original = ficha();
    expect(lerFicha(JSON.parse(JSON.stringify(original)))).toEqual(original);
  });

  it.each([null, {}, 'x', { pessoa: {} }])('ficha fora da forma (%j) vira nulo', (dado) => {
    expect(lerFicha(dado)).toBeNull();
  });

  it('semanas sem datas são descartadas; próximos 7 dias ausentes viram zero', () => {
    const base = JSON.parse(JSON.stringify(ficha()));
    base.agenda.por_semana = [{ inicio: '2026-12-01', fim: '2026-12-07', feitas: '5' }, { feitas: 3 }, null];
    delete base.agenda.proximos7;
    const lida = lerFicha(base);
    expect(lida?.agenda.por_semana).toEqual([{ inicio: '2026-12-01', fim: '2026-12-07', feitas: 5 }]);
    expect(lida?.agenda.proximos7).toEqual({ marcadas: 0, livres: 0 });
  });

  it('traz o combinado quando existe', () => {
    const base = JSON.parse(JSON.stringify(ficha()));
    base.combinado = { modelo: 'aluguel', aluguel_mensal: '800.00' };
    expect(lerFicha(base)?.combinado?.aluguel_mensal).toBe(800);
  });
});

describe('leitura do termo', () => {
  it('resumo do termo', () => {
    const original = resumoDoTermo();
    expect(lerResumoDoTermo(JSON.parse(JSON.stringify(original)))).toEqual(original);
    expect(lerResumoDoTermo(null)).toBeNull();
    expect(lerResumoDoTermo({ total: 1 })).toBeNull();
    expect(lerResumoDoTermo({ por_profissional: [] })).toMatchObject({ total: 0, faltam: 0, por_profissional: [] });
  });

  it('lista do aceite: descarta item sem cliente ou sem profissional', () => {
    const lida = lerListaDoAceite({
      total: 3,
      itens: [
        { paciente_id: 'p1', nome: 'ALFA', profissional_id: MARINA, tem_telefone: true, telefone: '91988887777' },
        { nome: 'SEM ID', profissional_id: MARINA },
        { paciente_id: 'p3', nome: 'BETA' },
        'lixo',
      ],
    });
    expect(lida?.total).toBe(3);
    expect(lida?.itens).toHaveLength(1);
    expect(lida?.itens[0]).toMatchObject({ paciente_id: 'p1', telefone: '91988887777', tem_telefone: true, sobrenome: null, ultimo_pedido_em: null });
    expect(lerListaDoAceite({ total: 0 })).toBeNull();
    expect(lerListaDoAceite(undefined)).toBeNull();
  });
});
