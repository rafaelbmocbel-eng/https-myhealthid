import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INSTRUMENTOS, type InstrumentoId } from '@/lib/instrumentosClinicos';
import {
  TEXTO_DO_QUESTIONARIO,
  cartaoDeRefazer,
  cartaoDeResponder,
  montarFunilDoInicio,
  type LinhaComRespostas,
} from '@/lib/proximoPassoQuestionario';
import { DIAS_DE_ADIAMENTO, adiarCartao, estaAdiado, lerAdiados } from '@/lib/adiamentoDoCartao';
import { caminhoParaResponder } from '@/utils/myid/mapaCliente';

const AGORA = new Date(2026, 10, 4, 12, 0, 0);
const dia = (m: number, d: number) => new Date(2026, m - 1, d, 12, 0, 0).toISOString();
const linha = (instrumento: string, classificacao: string, escore: number | null, created_at: string, respostas: unknown = {}): LinhaComRespostas => ({
  instrumento, classificacao, escore, created_at, respostas,
});

const BASE = { D: 1, P: 1, I: 1, N: 1, R: 9, AF: 9, C: 9, ERG: 9, HID: 9, NUT: 9, EFI: 9 };
const SONO_BAIXO = { ...BASE, R: 4 };
const HUMOR_ALTO = { ...BASE, P: 8 };

const PARQ = linha('parq', 'liberado', 0, dia(10, 20));
const PSFS = linha('psfs', 'boa_funcao', 8, dia(10, 20));

describe('fila do Início (a mesma do mapa)', () => {
  it('sem MyID não há fila', () => {
    expect(montarFunilDoInicio(null, [])).toBeNull();
  });

  it('começa por PAR-Q+ e PSFS, depois o que o MyID indicou', () => {
    const funil = montarFunilDoInicio(SONO_BAIXO, [])!;
    expect(funil.pendentes).toEqual(['parq', 'psfs', 'isi']);
    expect(cartaoDeResponder(funil)?.instrumento).toBe('parq');
  });

  it('o que já foi respondido sai da fila, e o que sobra conta em "Faltam N"', () => {
    const funil = montarFunilDoInicio(SONO_BAIXO, [PARQ])!;
    expect(funil.pendentes).toEqual(['psfs', 'isi']);
    expect(cartaoDeResponder(funil)?.fila).toBe('Faltam 2 no seu mapa');
    expect(montarFunilDoInicio(SONO_BAIXO, [PARQ, PSFS])!.pendentes).toEqual(['isi']);
    expect(cartaoDeResponder(montarFunilDoInicio(SONO_BAIXO, [PARQ, PSFS])!)?.fila).toBe('Falta 1 no seu mapa');
  });

  it('o ISI vira o cartão com a frase aprovada, o número de perguntas e o tempo', () => {
    const cartao = cartaoDeResponder(montarFunilDoInicio(SONO_BAIXO, [PARQ, PSFS])!)!;
    expect(cartao).toEqual({
      tipo: 'responder',
      instrumento: 'isi',
      titulo: 'Entenda melhor o seu sono',
      sub: 'ISI · 7 perguntas · 2 min. Perguntas sobre como você tem dormido.',
      fila: 'Falta 1 no seu mapa',
      cta: 'Responder',
    });
  });

  it('o PHQ-9 entra na fila quando o PHQ-4 indica humor mais baixo (o Início antes não o conhecia)', () => {
    const phq4 = linha('phq4', 'moderado', 7, dia(10, 21), { valores: { q1: 2, q2: 2, q3: 1, q4: 2 } });
    const feitos = [PARQ, PSFS, phq4, linha('pss10', 'estresse_moderado', 18, dia(10, 21))];
    const funil = montarFunilDoInicio(HUMOR_ALTO, feitos)!;
    expect(funil.pendentes).toEqual(['phq9']);
    expect(cartaoDeResponder(funil)).toMatchObject({
      instrumento: 'phq9', titulo: 'Um olhar mais atento ao seu bem-estar', fila: 'Falta 1 no seu mapa',
    });
  });

  it('um PHQ-4 sem sinal de humor baixo não chama o PHQ-9', () => {
    const phq4 = linha('phq4', 'leve', 3, dia(10, 21), { valores: { q1: 0, q2: 0, q3: 2, q4: 1 } });
    const funil = montarFunilDoInicio(HUMOR_ALTO, [PARQ, PSFS, phq4, linha('pss10', 'estresse_baixo', 10, dia(10, 21))])!;
    expect(funil.pendentes).toEqual([]);
    expect(cartaoDeResponder(funil)).toBeNull();
  });

  it('vale a resposta mais recente de cada questionário, mesmo se a lista vier fora de ordem', () => {
    const antigoPhq4 = linha('phq4', 'normal', 1, dia(9, 1), { valores: { q1: 0, q2: 0, q3: 0, q4: 1 } });
    const novoPhq4 = linha('phq4', 'moderado', 7, dia(10, 21), { valores: { q1: 2, q2: 2, q3: 1, q4: 2 } });
    const funil = montarFunilDoInicio(HUMOR_ALTO, [antigoPhq4, novoPhq4, PARQ, PSFS, linha('pss10', 'estresse_baixo', 10, dia(10, 21))])!;
    expect(funil.pendentes).toEqual(['phq9']);
  });

  it('o link abre o questionário certo no mapa', () => {
    expect(caminhoParaResponder('isi')).toBe('/paciente/mapa?responder=isi');
  });

  it('há frase para todos os questionários, sem palavra que assuste', () => {
    for (const id of Object.keys(INSTRUMENTOS) as InstrumentoId[]) {
      const t = TEXTO_DO_QUESTIONARIO[id];
      expect(t.titulo, id).toBeTruthy();
      expect(`${t.titulo} ${t.apoio}`, id).not.toMatch(/cr[ií]tic|\bgrav|perig|urgente|risco|sintoma|diagn[oó]stic|prejudicad/i);
    }
  });

  it('só diz o número de perguntas quando ele é fixo (PSFS tem atividades livres)', () => {
    const funil = montarFunilDoInicio(BASE, [PARQ])!;
    const cartao = cartaoDeResponder(funil)!;
    expect(cartao.instrumento).toBe('psfs');
    expect(cartao.sub).toMatch(/^PSFS · 2 min\. /);
  });
});

describe('sugestão de refazer', () => {
  const isiFeito = (classificacao: string, escore: number, quando: string) => linha('isi', classificacao, escore, quando);

  it('depois das 4 semanas e fora da melhor faixa: convida a refazer, com a data da última resposta', () => {
    const funil = montarFunilDoInicio(SONO_BAIXO, [PARQ, PSFS, isiFeito('insonia_moderada', 16, dia(9, 25))])!;
    expect(funil.pendentes).toEqual([]);
    expect(cartaoDeRefazer(funil, AGORA)).toEqual({
      tipo: 'refazer',
      instrumento: 'isi',
      titulo: 'Já dá para refazer o ISI',
      sub: 'Sua última resposta foi em 25/09. Refazer mostra se mudou.',
      fila: null,
      cta: 'Refazer',
    });
  });

  it('antes do prazo não sugere', () => {
    const funil = montarFunilDoInicio(SONO_BAIXO, [PARQ, PSFS, isiFeito('insonia_moderada', 16, dia(10, 20))])!;
    expect(cartaoDeRefazer(funil, AGORA)).toBeNull();
  });

  it('exatamente no dia do prazo já sugere', () => {
    const funil = montarFunilDoInicio(SONO_BAIXO, [PARQ, PSFS, isiFeito('insonia_moderada', 16, new Date(2026, 9, 7, 12).toISOString())])!;
    expect(cartaoDeRefazer(funil, new Date(2026, 10, 4, 12))).not.toBeNull();
  });

  it('quem está na melhor faixa não recebe a sugestão', () => {
    const funil = montarFunilDoInicio(SONO_BAIXO, [PARQ, PSFS, isiFeito('sem_insonia', 3, dia(8, 1))])!;
    expect(cartaoDeRefazer(funil, AGORA)).toBeNull();
  });

  it('o PAR-Q+ nunca entra, por mais antigo que seja', () => {
    const funil = montarFunilDoInicio(SONO_BAIXO, [linha('parq', 'requer_atencao', 2, dia(1, 5)), PSFS, isiFeito('sem_insonia', 3, dia(8, 1))])!;
    expect(cartaoDeRefazer(funil, AGORA)).toBeNull();
  });

  it('qualidade de vida e Nórdico esperam 3 meses', () => {
    const scores = { ...BASE, C: 4, D: 7 };
    const feitos = [PARQ, PSFS, linha('whoqol', 'qv_baixa', 40, dia(9, 1)), linha('nmq', 'difuso', null, dia(9, 5)), linha('sbst', 'baixo_risco', 2, dia(10, 21))];
    const funil = montarFunilDoInicio(scores, feitos)!;
    expect(funil.pendentes).toEqual([]);
    expect(cartaoDeRefazer(funil, AGORA)).toBeNull();
    expect(cartaoDeRefazer(funil, new Date(2026, 11, 2, 12))?.instrumento).toBe('whoqol');
  });

  it('com vários vencidos, vem o que está esperando há mais tempo', () => {
    const scores = { ...BASE, R: 4, P: 8 };
    const feitos = [
      PARQ, PSFS,
      isiFeito('insonia_moderada', 16, dia(9, 20)),
      linha('phq4', 'moderado', 7, dia(9, 5), { valores: { q1: 2, q2: 2, q3: 1, q4: 2 } }),
      linha('pss10', 'estresse_moderado', 20, dia(10, 1)),
      linha('phq9', 'humor_moderado', 11, dia(9, 8)),
    ];
    const funil = montarFunilDoInicio(scores, feitos)!;
    expect(cartaoDeRefazer(funil, AGORA)?.instrumento).toBe('phq4');
  });

  it('só sugere o que o mapa ainda recomenda', () => {
    const funil = montarFunilDoInicio(BASE, [PARQ, PSFS, isiFeito('insonia_moderada', 16, dia(8, 1))])!;
    expect(funil.respondidos).toEqual(['parq', 'psfs']);
    expect(cartaoDeRefazer(funil, AGORA)).toBeNull();
  });
});

describe('"Agora não"', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('esconde por 7 dias e depois volta', () => {
    const novos = adiarCartao('pac-1', 'responder', AGORA, {});
    expect(DIAS_DE_ADIAMENTO).toBe(7);
    expect(estaAdiado(novos, 'responder', AGORA)).toBe(true);
    expect(estaAdiado(novos, 'responder', new Date(2026, 10, 10, 11, 59))).toBe(true);
    expect(estaAdiado(novos, 'responder', new Date(2026, 10, 11, 12, 1))).toBe(false);
  });

  it('cada cartão tem o seu prazo', () => {
    const novos = adiarCartao('pac-1', 'responder', AGORA, {});
    expect(estaAdiado(novos, 'refazer', AGORA)).toBe(false);
  });

  it('fica guardado neste aparelho, separado por cliente', () => {
    adiarCartao('pac-1', 'refazer', AGORA, {});
    expect(estaAdiado(lerAdiados('pac-1'), 'refazer', AGORA)).toBe(true);
    expect(lerAdiados('pac-2')).toEqual({});
  });

  it('guarda os dois sem um apagar o outro', () => {
    const a = adiarCartao('pac-1', 'responder', AGORA, {});
    adiarCartao('pac-1', 'refazer', AGORA, a);
    const lidos = lerAdiados('pac-1');
    expect(estaAdiado(lidos, 'responder', AGORA)).toBe(true);
    expect(estaAdiado(lidos, 'refazer', AGORA)).toBe(true);
  });

  it('valor estragado no aparelho é ignorado', () => {
    window.localStorage.setItem('myid:proximo-passo-adiado:pac-1', '{não é json');
    expect(lerAdiados('pac-1')).toEqual({});
    window.localStorage.setItem('myid:proximo-passo-adiado:pac-1', JSON.stringify({ responder: 5, refazer: 'texto' }));
    expect(lerAdiados('pac-1')).toEqual({ refazer: 'texto' });
    expect(estaAdiado(lerAdiados('pac-1'), 'refazer', AGORA)).toBe(false);
  });

  it('sem armazenamento no aparelho, o adiamento ainda vale com a tela aberta', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqueado'); });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bloqueado'); });
    const novos = adiarCartao('pac-1', 'responder', AGORA, {});
    expect(estaAdiado(novos, 'responder', AGORA)).toBe(true);
    expect(lerAdiados('pac-1')).toEqual({});
  });
});

describe('cartões com rascunho guardado', () => {
  const funilSono = () => montarFunilDoInicio(SONO_BAIXO, [PARQ, PSFS])!;

  it('o cartão do questionário diz "Continuar" e onde a pessoa parou, sem perder o resto da fila', () => {
    const c = cartaoDeResponder(funilSono(), { isi: 'você parou na pergunta 4 de 7' });
    expect(c?.cta).toBe('Continuar');
    expect(c?.sub).toBe('ISI · você parou na pergunta 4 de 7. Suas respostas estão guardadas.');
    expect(c?.titulo).toBe('Entenda melhor o seu sono');
    expect(c?.fila).toBe('Falta 1 no seu mapa');
  });

  it('rascunho de outro questionário não muda o cartão', () => {
    const c = cartaoDeResponder(funilSono(), { pss10: 'você parou na pergunta 2 de 10' });
    expect(c?.cta).toBe('Responder');
    expect(c?.sub).toContain('7 perguntas');
  });

  it('PSFS: a frase das atividades não repete "guardadas"', () => {
    const funil = montarFunilDoInicio(SONO_BAIXO, [PARQ])!;
    const c = cartaoDeResponder(funil, { psfs: 'suas atividades estão guardadas' });
    expect(c?.sub).toBe('PSFS · suas atividades estão guardadas.');
    expect(c?.cta).toBe('Continuar');
  });

  it('refazer também vira "Continuar" quando a pessoa já começou', () => {
    const funil = montarFunilDoInicio(SONO_BAIXO, [PARQ, PSFS, linha('isi', 'insonia_moderada', 16, dia(9, 25))])!;
    expect(cartaoDeRefazer(funil, AGORA)?.cta).toBe('Refazer');
    const c = cartaoDeRefazer(funil, AGORA, { isi: 'você parou na pergunta 3 de 7' });
    expect(c?.cta).toBe('Continuar');
    expect(c?.titulo).toBe('Já dá para refazer o ISI');
    expect(c?.sub).toBe('Você parou na pergunta 3 de 7. Suas respostas estão guardadas.');
  });
});
