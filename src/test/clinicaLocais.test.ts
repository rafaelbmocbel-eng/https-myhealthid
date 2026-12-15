import { describe, expect, it } from 'vitest';
import {
  campoLocal, campoLocalSeMudou, localInicial, locaisDoHorario, locaisDoMembro, locaisParaAgendar, nomeDoLocal, nomesDosLocais, precisaEscolherLocal,
  type LocalClinica, type VinculoLocal,
} from '@/lib/clinica/locais';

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

describe('setores de um horário livre', () => {
  it('vale o que o servidor listou: só os ativos, na ordem da clínica', () => {
    expect(locaisDoHorario([CENTRO, SUL, NORTE], ['l3', 'l2', 'l1']).map((l) => l.id)).toEqual(['l1', 'l2']);
  });

  it('o que o servidor não listou não aparece, nem o que a clínica não conhece', () => {
    expect(locaisDoHorario([CENTRO, SUL], ['l2', 'zzz']).map((l) => l.id)).toEqual(['l2']);
  });

  it('sem lista do servidor (versão antiga ou clínica sem setores) não há o que escolher', () => {
    expect(locaisDoHorario([CENTRO, SUL], undefined)).toEqual([]);
    expect(locaisDoHorario([CENTRO, SUL], null)).toEqual([]);
    expect(locaisDoHorario([CENTRO, SUL], [])).toEqual([]);
  });

  it('nomes dos setores em ordem alfabética, sem repetir e sem ids desconhecidos', () => {
    const nomes = nomesDosLocais([SUL, CENTRO, NORTE], ['l2', 'l1', 'l2', 'zzz', null, undefined]);
    expect(nomes).toEqual(['Centro', 'Zona Sul']);
  });

  it('ordena com acento do jeito brasileiro', () => {
    const a = L('a', 'Água'); const b = L('b', 'Basquete'); const e = L('e', 'Esteira');
    expect(nomesDosLocais([e, b, a], ['e', 'b', 'a'])).toEqual(['Água', 'Basquete', 'Esteira']);
  });

  it('sem ids, nenhum nome', () => {
    expect(nomesDosLocais([CENTRO], [])).toEqual([]);
    expect(nomesDosLocais([CENTRO], [null])).toEqual([]);
  });
});

describe('remarcar: só mexe no setor se a pessoa mudou', () => {
  it('mesmo setor de antes: nada é enviado', () => {
    expect(campoLocalSeMudou('l1', 'l1')).toEqual({});
  });

  it('sem setor antes e sem setor agora: nada é enviado', () => {
    expect(campoLocalSeMudou('', null)).toEqual({});
    expect(campoLocalSeMudou('', undefined)).toEqual({});
  });

  it('setor novo ou trocado: envia o novo', () => {
    expect(campoLocalSeMudou('l2', 'l1')).toEqual({ local_id: 'l2' });
    expect(campoLocalSeMudou('l2', null)).toEqual({ local_id: 'l2' });
  });

  it('setor tirado: envia nulo para limpar', () => {
    expect(campoLocalSeMudou('', 'l1')).toEqual({ local_id: null });
  });
});
