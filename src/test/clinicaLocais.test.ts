import { describe, expect, it } from 'vitest';
import { campoLocal, localInicial, locaisDoMembro, locaisParaAgendar, nomeDoLocal, precisaEscolherLocal, type LocalClinica, type VinculoLocal } from '@/lib/clinica/locais';

const L = (id: string, nome: string, ativo = true): LocalClinica => ({ id, clinica_id: 'c1', nome, endereco: null, ativo });
const CENTRO = L('l1', 'Centro');
const SUL = L('l2', 'Zona Sul');
const NORTE = L('l3', 'Zona Norte', false);
const V = (membro_id: string, local_id: string): VinculoLocal => ({ membro_id, local_id });

describe('locais da clínica: o que o profissional escolhe na agenda', () => {
  it('mostra só os locais ativos a que o administrador ligou o profissional', () => {
    const r = locaisParaAgendar([CENTRO, SUL, NORTE], [V('m1', 'l1'), V('m1', 'l3'), V('m2', 'l2')], 'm1');
    expect(r.map((l) => l.id)).toEqual(['l1']);
  });

  it('local desativado nunca aparece, mesmo ligado ao profissional', () => {
    expect(locaisParaAgendar([NORTE], [V('m1', 'l3')], 'm1')).toEqual([]);
  });

  it('sem nenhum vínculo, vale qualquer local ativo (não trava a agenda por falta de configuração)', () => {
    expect(locaisParaAgendar([CENTRO, SUL, NORTE], [V('m2', 'l1')], 'm1').map((l) => l.id)).toEqual(['l1', 'l2']);
  });

  it('sem saber quem é o membro, vale qualquer local ativo', () => {
    expect(locaisParaAgendar([CENTRO, NORTE], [V('m1', 'l1')], null).map((l) => l.id)).toEqual(['l1']);
  });

  it('uma clínica sem locais não oferece nada', () => {
    expect(locaisParaAgendar([], [], 'm1')).toEqual([]);
  });
});

describe('local do agendamento', () => {
  it('já vem escolhido só quando há uma única opção', () => {
    expect(localInicial([CENTRO])).toBe('l1');
    expect(localInicial([CENTRO, SUL])).toBe('');
    expect(localInicial([])).toBe('');
  });

  it('com mais de um local possível, um atendimento sem local não pode ser salvo; com um só ou nenhum, pode', () => {
    expect(precisaEscolherLocal([CENTRO, SUL], 'retorno', '')).toBe(true);
    expect(precisaEscolherLocal([CENTRO, SUL], 'retorno', 'l2')).toBe(false);
    expect(precisaEscolherLocal([CENTRO], 'retorno', '')).toBe(false);
    expect(precisaEscolherLocal([], 'retorno', '')).toBe(false);
  });

  it('bloqueio de agenda não exige local', () => {
    expect(precisaEscolherLocal([CENTRO, SUL], 'bloqueio', '')).toBe(false);
  });

  it('o envio só leva o campo quando há o que dizer: quem atende sozinho nunca envia local_id', () => {
    expect(campoLocal('', undefined)).toEqual({});
    expect(campoLocal('', null)).toEqual({});
    expect(campoLocal('l1', undefined)).toEqual({ local_id: 'l1' });
    expect(campoLocal('l2', 'l1')).toEqual({ local_id: 'l2' });
    expect(campoLocal('', 'l1')).toEqual({ local_id: null });
  });

  it('acha o nome do local e os locais de um membro', () => {
    expect(nomeDoLocal([CENTRO, SUL], 'l2')).toBe('Zona Sul');
    expect(nomeDoLocal([CENTRO], 'zzz')).toBeNull();
    expect(nomeDoLocal([CENTRO], null)).toBeNull();
    expect(locaisDoMembro([V('m1', 'l1'), V('m2', 'l2'), V('m1', 'l2')], 'm1')).toEqual(['l1', 'l2']);
  });
});
