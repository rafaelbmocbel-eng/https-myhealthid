import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { criarBancoFalso } from './helpers/bancoFalso';
import {
  gravarRelatoNoAvatar, montarEventoDoRelato, queixaDoRelato,
  type BancoDoRelato,
} from '../../supabase/functions/_shared/relato-paciente';

const respostas = [
  { pergunta: 'Qual é sua queixa principal hoje?', resposta: 'Dor na lombar ao sentar.' },
  { pergunta: 'Há quanto tempo começou?', resposta: 'Três meses, depois que mudei de cadeira.' },
];

const comoBanco = (falso: ReturnType<typeof criarBancoFalso>) => falso as unknown as BancoDoRelato;

describe('relato do cliente no Avatar Clínico', () => {
  it('monta o relato como antes quando há profissional: não revisado, invisível ao cliente, ligado à avaliação', () => {
    const evento = montarEventoDoRelato({ pacienteId: 'pac-1', terapeutaId: 'prof-1', respostas, avaliacaoVozId: 'av-1' });
    expect(evento).toMatchObject({
      paciente_id: 'pac-1', terapeuta_id: 'prof-1', regiao_id: 'geral', tipo_diagnostico: 'relato_paciente',
      origem: 'autocadastro_paciente', status: 'ativo', visivel_paciente: false, severidade: 1,
    });
    expect(evento.tipo_achado).toBe(
      'Qual é sua queixa principal hoje?\nDor na lombar ao sentar.\n\nHá quanto tempo começou?\nTrês meses, depois que mudei de cadeira.',
    );
    expect(evento.metadata).toEqual({ avaliacao_voz_id: 'av-1', respostas });
  });

  it('sem profissional o relato fica sem dono e sem ligação com avaliação, ainda invisível ao cliente', () => {
    const evento = montarEventoDoRelato({ pacienteId: 'pac-1', terapeutaId: null, respostas });
    expect(evento.terapeuta_id).toBeNull();
    expect(evento.visivel_paciente).toBe(false);
    expect(evento.metadata).toEqual({ respostas });
  });

  it('grava um relato novo sem profissional e, ao reenviar, atualiza o mesmo em vez de duplicar', async () => {
    const falso = criarBancoFalso({ eventos_clinicos_anatomicos: [] });
    await gravarRelatoNoAvatar(comoBanco(falso), { pacienteId: 'pac-1', terapeutaId: null, respostas });
    expect(falso.tabelas.eventos_clinicos_anatomicos).toHaveLength(1);
    expect(falso.tabelas.eventos_clinicos_anatomicos[0]).toMatchObject({ terapeuta_id: null, tipo_diagnostico: 'relato_paciente' });

    const novas = [{ pergunta: 'Qual é sua queixa principal hoje?', resposta: 'Piorou, agora desce para a perna.' }];
    await gravarRelatoNoAvatar(comoBanco(falso), { pacienteId: 'pac-1', terapeutaId: null, respostas: novas });
    expect(falso.tabelas.eventos_clinicos_anatomicos).toHaveLength(1);
    expect(falso.tabelas.eventos_clinicos_anatomicos[0].tipo_achado).toContain('desce para a perna');
  });

  it('não mistura o relato de um cliente com o de outro', async () => {
    const falso = criarBancoFalso({ eventos_clinicos_anatomicos: [] });
    await gravarRelatoNoAvatar(comoBanco(falso), { pacienteId: 'pac-1', terapeutaId: null, respostas });
    await gravarRelatoNoAvatar(comoBanco(falso), { pacienteId: 'pac-2', terapeutaId: null, respostas });
    expect(falso.tabelas.eventos_clinicos_anatomicos).toHaveLength(2);
  });

  it('falha de escrita no banco vira erro, para a função avisar o cliente em vez de fingir que guardou', async () => {
    const falso = criarBancoFalso({ eventos_clinicos_anatomicos: [] });
    falso.falharEscritaQuando(() => true, 'sem permissão');
    await expect(gravarRelatoNoAvatar(comoBanco(falso), { pacienteId: 'pac-1', terapeutaId: null, respostas })).rejects.toThrow('sem permissão');
  });

  it('a queixa vem da IA e, sem ela, da resposta cuja pergunta fala em queixa', () => {
    expect(queixaDoRelato(respostas, 'Lombalgia mecânica')).toBe('Lombalgia mecânica');
    expect(queixaDoRelato(respostas)).toBe('Dor na lombar ao sentar.');
    expect(queixaDoRelato([{ pergunta: 'Como começou?', resposta: 'De repente' }])).toBeNull();
  });
});

describe('função historia-paciente: o caminho de quem não tem profissional', () => {
  const fonte = readFileSync('supabase/functions/historia-paciente/index.ts', 'utf8');
  const ramoSemProfissional = fonte.indexOf('if (!paciente.terapeuta_id)');

  it('existe e vem antes de tudo o que exige profissional (limite de 24h, IA, registro da avaliação e aviso)', () => {
    expect(ramoSemProfissional).toBeGreaterThan(0);
    for (const depois of ['Anti-spam', '/functions/v1/voice-assessment', '.from("avaliacoes_voz")\n      .insert', '.from("notificacoes")']) {
      const posicao = fonte.indexOf(depois);
      expect(posicao, depois).toBeGreaterThan(ramoSemProfissional);
    }
  });

  it('guarda o relato sem dono e responde sem_profissional, sem chamar a IA nem avisar ninguém', () => {
    const fim = fonte.indexOf('// Anti-spam');
    const ramo = fonte.slice(ramoSemProfissional, fim);
    expect(ramo).toContain('terapeutaId: null');
    expect(ramo).toContain('sem_profissional: true');
    expect(ramo).not.toContain('voice-assessment');
    expect(ramo).not.toContain('notificacoes');
    expect(ramo).not.toContain('avaliacoes_voz');
  });

  it('com profissional, continua gravando o relato com o profissional e a avaliação', () => {
    const resto = fonte.slice(fonte.indexOf('// Upsert relato_paciente'));
    expect(resto).toContain('terapeutaId: paciente.terapeuta_id');
    expect(resto).toContain('avaliacaoVozId: inserted.id');
  });
});
