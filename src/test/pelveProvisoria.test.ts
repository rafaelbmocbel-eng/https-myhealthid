import { describe, expect, it } from 'vitest';
import {
  estadoInicial, pendentesDeConferir, reducerSessao, resumoDoItem, type AcaoSessao, type EstadoSessao, type FotoDaPosicao,
} from '@/hooks/useSessaoPostural';
import { OPCOES_ANALISE_PADRAO, analiseParaJson, calcularResultados, itensDaAnalise, medidasSalvas, type AnaliseFoto } from '@/lib/angular/analise';
import { ESTILO_PADRAO } from '@/lib/angular/estilo';
import type { Ponto } from '@/lib/angular/medidas';
import { classificarPontos, fraseDosPontos } from '@/lib/angular/sessao';

const P = (x: number, y: number): Ponto => ({ x, y });
const foto: FotoDaPosicao = { url: 'blob:frente', w: 1000, h: 1500, img: document.createElement('img') };
const novo = (): EstadoSessao => estadoInicial('sessao-1', '2026-03-12T13:00:00.000Z');
const rodar = (e: EstadoSessao, ...acoes: AcaoSessao[]) => acoes.reduce(reducerSessao, e);
const resumo = (e: EstadoSessao) => resumoDoItem(e.itens.frente, 'frente', e.compassoRef, e.unidadePrumo);
const item = (e: EstadoSessao) => e.itens.frente;

// Pontos escritos à mão numa foto de 1000 x 1500: o primeiro é o lado direito do paciente (esquerda da imagem).
const PELVE = [P(330, 900), P(670, 900)];
const OMBROS = [P(300, 400), P(700, 410)];
const comFoto = () => rodar(novo(), { tipo: 'foto', posicao: 'frente', foto, inclinacao: null });
const sugerir = (e: EstadoSessao, pontos: Record<string, Ponto[]>, extra: Partial<Extract<AcaoSessao, { tipo: 'sugestao' }>> = {}): EstadoSessao =>
  rodar(e, { tipo: 'sugestao', posicao: 'frente', img: foto.img, pontos, modo: 'todas', ...extra });
const arrastar = (indice: number, ponto: Ponto, medida = 'pelve'): AcaoSessao => ({ tipo: 'arrastar', posicao: 'frente', medida, indice, ponto });

describe('pelve provisória: o número só aparece depois de levar cada ponto à crista', () => {
  it('recém sugerida, os dois pontos esperam conferência e a medida não tem resultado', () => {
    const e = sugerir(comFoto(), { pelve: PELVE });
    expect(pendentesDeConferir(item(e), 'frente')).toEqual({ pelve: [0, 1] });
    const r = resumo(e);
    expect(r.resultados).toEqual([]);
    expect(r.medidas).toEqual([]);
    expect(r.temResultado).toBe(false);
    expect(r.temMarcacao).toBe(true);
    expect(r.pendentes).toEqual({ pelve: [0, 1] });
    expect(r.analise.provisorias).toEqual({ pelve: [0, 1] });
  });

  it('arrastar um ponto confere só aquele; com os dois levados ao lugar, o resultado aparece e a análise deixa de ser provisória', () => {
    let e = rodar(sugerir(comFoto(), { pelve: PELVE }), arrastar(0, P(340, 880)));
    expect(pendentesDeConferir(item(e), 'frente')).toEqual({ pelve: [1] });
    expect(resumo(e).resultados).toEqual([]);
    expect(item(e).ajustadas).toContain('pelve');
    e = rodar(e, arrastar(1, P(660, 900)));
    expect(pendentesDeConferir(item(e), 'frente')).toEqual({});
    const r = resumo(e);
    expect(r.resultados.map((x) => x.medidaId)).toEqual(['pelve']);
    // Queda de 20 px em 320 px de largura: atan(20 / 320) = 3,58°.
    expect(r.resultados[0].valor).toBeCloseTo(3.58, 2);
    expect(r.temResultado).toBe(true);
    expect(r.pendentes).toEqual({});
    expect(r.analise.provisorias).toBeUndefined();
  });

  it('arrastar de novo o mesmo ponto não conta como conferir o outro', () => {
    const e = rodar(sugerir(comFoto(), { pelve: PELVE }), arrastar(0, P(340, 880)), arrastar(0, P(345, 885)));
    expect(item(e).conferidos.pelve).toEqual([0]);
    expect(pendentesDeConferir(item(e), 'frente')).toEqual({ pelve: [1] });
  });

  it('limpar e marcar à mão os dois pontos também confere (cada marcação conta como conferida)', () => {
    let e = rodar(sugerir(comFoto(), { pelve: PELVE }), { tipo: 'limpar', posicao: 'frente', medida: 'pelve' });
    expect(pendentesDeConferir(item(e), 'frente')).toEqual({});
    expect(item(e).conferidos.pelve).toBeUndefined();
    e = rodar(e, { tipo: 'marcar', posicao: 'frente', medida: 'pelve', ponto: P(320, 905) });
    expect(item(e).conferidos.pelve).toEqual([0]);
    expect(resumo(e).resultados).toEqual([]);
    e = rodar(e, { tipo: 'marcar', posicao: 'frente', medida: 'pelve', ponto: P(680, 895) });
    expect(item(e).conferidos.pelve).toEqual([0, 1]);
    expect(resumo(e).resultados.map((x) => x.medidaId)).toEqual(['pelve']);
  });

  it('desfazer tira o último ponto e a conferência dele; o ponto que sobra sem conferir continua sendo a estimativa', () => {
    // Estimativa recém colocada: desfazer tira o ponto 2 e o 1 segue pendente.
    const recem = rodar(sugerir(comFoto(), { pelve: PELVE }), { tipo: 'desfazer', posicao: 'frente', medida: 'pelve' });
    expect(item(recem).pontos.pelve).toEqual([PELVE[0]]);
    expect(pendentesDeConferir(item(recem), 'frente')).toEqual({ pelve: [0] });
    // Os dois conferidos: desfazer tira o 2 e a conferência dele; marcar de novo confere o novo ponto 2.
    let e = rodar(sugerir(comFoto(), { pelve: PELVE }), arrastar(0, P(340, 880)), arrastar(1, P(660, 900)), { tipo: 'desfazer', posicao: 'frente', medida: 'pelve' });
    expect(item(e).conferidos.pelve).toEqual([0]);
    expect(pendentesDeConferir(item(e), 'frente')).toEqual({});
    expect(resumo(e).resultados).toEqual([]);
    e = rodar(e, { tipo: 'marcar', posicao: 'frente', medida: 'pelve', ponto: P(655, 905) });
    expect(item(e).conferidos.pelve).toEqual([0, 1]);
    expect(resumo(e).resultados.map((x) => x.medidaId)).toEqual(['pelve']);
  });

  it('sugerir de novo volta à estimativa e zera a conferência', () => {
    let e = rodar(sugerir(comFoto(), { pelve: PELVE }), arrastar(0, P(340, 880)), arrastar(1, P(660, 900)));
    expect(resumo(e).resultados).toHaveLength(1);
    e = sugerir(e, { pelve: PELVE });
    expect(item(e).conferidos.pelve).toBeUndefined();
    expect(item(e).ajustadas).not.toContain('pelve');
    expect(pendentesDeConferir(item(e), 'frente')).toEqual({ pelve: [0, 1] });
    expect(resumo(e).resultados).toEqual([]);
  });

  it('trocar a foto zera tudo, inclusive a conferência', () => {
    const e = rodar(sugerir(comFoto(), { pelve: PELVE }), arrastar(0, P(340, 880)), { tipo: 'foto', posicao: 'frente', foto: { ...foto, url: 'blob:outra', img: document.createElement('img') }, inclinacao: null });
    expect(item(e).conferidos).toEqual({});
    expect(item(e).pelaSilhueta).toEqual([]);
    expect(item(e).silhueta).toBeNull();
  });

  it('pelve marcada só à mão (sem sugestão) nunca fica provisória', () => {
    const e = rodar(comFoto(),
      { tipo: 'marcar', posicao: 'frente', medida: 'pelve', ponto: PELVE[0] }, { tipo: 'marcar', posicao: 'frente', medida: 'pelve', ponto: PELVE[1] });
    expect(item(e).conferidos).toEqual({});
    expect(pendentesDeConferir(item(e), 'frente')).toEqual({});
    expect(resumo(e).resultados.map((x) => x.medidaId)).toEqual(['pelve']);
  });

  it('só medidas provisórias esperam conferência: os ombros sugeridos têm resultado na hora', () => {
    const e = sugerir(comFoto(), { ombros: OMBROS, pelve: PELVE });
    expect(pendentesDeConferir(item(e), 'frente')).toEqual({ pelve: [0, 1] });
    expect(resumo(e).resultados.map((x) => x.medidaId)).toEqual(['ombros']);
  });
});

describe('ombros pelo contorno: marcados como estimativa até o profissional ajustar', () => {
  it('o resultado dos ombros vindo do contorno fica "a confirmar" até algum ponto ser movido', () => {
    let e = sugerir(comFoto(), { ombros: OMBROS }, { pelaSilhueta: ['ombros'] });
    expect(item(e).pelaSilhueta).toEqual(['ombros']);
    expect(resumo(e).aConfirmar).toEqual(['ombros']);
    e = rodar(e, arrastar(0, P(300, 395), 'ombros'));
    expect(resumo(e).aConfirmar).toEqual([]);
  });

  it('ombros que vieram só do modelo (sem contorno) não ganham a marca', () => {
    expect(resumo(sugerir(comFoto(), { ombros: OMBROS })).aConfirmar).toEqual([]);
  });

  it('sugerir de novo sem contorno tira a marca de antes', () => {
    let e = sugerir(comFoto(), { ombros: OMBROS }, { pelaSilhueta: ['ombros'] });
    e = sugerir(e, { ombros: OMBROS });
    expect(item(e).pelaSilhueta).toEqual([]);
  });

  it('a silhueta fica na posição para sugerir de novo sem detectar outra vez, e some quando a foto muda', () => {
    const silhueta = { largura: 8, altura: 8, dados: new Uint8Array(64).fill(255) };
    const e = sugerir(comFoto(), { ombros: OMBROS }, { silhueta });
    expect(item(e).silhueta).toBe(silhueta);
    expect(sugerir(e, { ombros: OMBROS }).itens.frente.silhueta).toBe(silhueta);
    expect(rodar(e, { tipo: 'foto', posicao: 'frente', foto: { ...foto, img: document.createElement('img') }, inclinacao: null }).itens.frente.silhueta).toBeNull();
  });
});

describe('a estimativa fica fora de tudo que sai do aplicativo', () => {
  const analise = (provisorias?: Record<string, number[]>): AnaliseFoto => ({
    vista: 'frente', largura: 1000, altura: 1500, giro: null, cmPorPx: null, opcoes: { ...OPCOES_ANALISE_PADRAO },
    pontos: { ombros: OMBROS, pelve: PELVE }, ...(provisorias ? { provisorias } : {}),
  });

  it('calcularResultados pula a medida provisória enquanto falta conferir ponto, e a conta volta quando não falta', () => {
    expect(calcularResultados(analise()).map((r) => r.medidaId)).toEqual(['ombros', 'pelve']);
    expect(calcularResultados(analise({ pelve: [0, 1] })).map((r) => r.medidaId)).toEqual(['ombros']);
    expect(calcularResultados(analise({ pelve: [1] })).map((r) => r.medidaId)).toEqual(['ombros']);
    expect(calcularResultados(analise({})).map((r) => r.medidaId)).toEqual(['ombros', 'pelve']);
    expect(medidasSalvas(calcularResultados(analise({ pelve: [0, 1] }))).map((m) => m.id)).toEqual(['ombros']);
  });

  it('o desenho da estimativa só aparece na tela: uma reta tracejada e uma etiqueta, sem número e sem pontos', () => {
    const so = { ...analise({ pelve: [0, 1] }), pontos: { pelve: PELVE } };
    expect(itensDaAnalise(so, ESTILO_PADRAO, { k: 1 })).toEqual([]);
    const itens = itensDaAnalise(so, ESTILO_PADRAO, { k: 1, estimativas: true });
    expect(itens.map((i) => i.tipo).sort()).toEqual(['reta', 'rotulo']);
    const reta = itens.find((i) => i.tipo === 'reta');
    expect(reta && 'tracejado' in reta && reta.tracejado).toBeTruthy();
    const rotulo = itens.find((i) => i.tipo === 'rotulo');
    expect(rotulo && 'texto' in rotulo && rotulo.texto).toBe('Pelve: arraste até a crista');
    expect(itens.some((i) => i.tipo === 'ponto')).toBe(false);
  });

  it('conferida, a pelve volta a ser desenhada como as outras medidas, com o ângulo na etiqueta', () => {
    const itens = itensDaAnalise({ ...analise(), pontos: { pelve: [P(340, 880), P(660, 900)] } }, ESTILO_PADRAO, { k: 1, estimativas: true });
    const textos = itens.flatMap((i) => (i.tipo === 'rotulo' ? [i.texto] : []));
    expect(textos.some((t) => /3,6/.test(t))).toBe(true);
    expect(textos).not.toContain('Pelve: arraste até a crista');
  });

  it('o JSON da análise não leva a medida provisória nem a marca de provisória', () => {
    const json = analiseParaJson(analise({ pelve: [0, 1] }));
    expect(Object.keys(json.pontos)).toEqual(['ombros']);
    expect('provisorias' in json).toBe(false);
    expect(Object.keys(analiseParaJson(analise()).pontos)).toEqual(['ombros', 'pelve']);
  });
});

describe('a nota diz de onde vieram os pontos', () => {
  it('classificarPontos só traz o contorno quando houve, e só das medidas que têm resultado', () => {
    expect(classificarPontos(['ombros', 'pelve'], ['ombros'], [])).toEqual({ sugeridas: ['ombros'], ajustadas: [], soMao: ['pelve'] });
    expect(classificarPontos(['ombros', 'pelve'], ['ombros'], [], ['ombros'])).toEqual({ sugeridas: ['ombros'], ajustadas: [], soMao: ['pelve'], pelaSilhueta: ['ombros'] });
    expect(classificarPontos(['pelve'], ['ombros'], [], ['ombros'])).toEqual({ sugeridas: [], ajustadas: [], soMao: ['pelve'] });
  });

  it('ombros do contorno sem ajuste: a nota fala em estimativa pelo contorno, não em "onde o modelo sugeriu"', () => {
    const frase = fraseDosPontos('automatica_conferida', classificarPontos(['ombros'], ['ombros'], [], ['ombros']));
    expect(frase).toMatch(/contorno do corpo na foto indicou a margem superior \(estimativa\), sem ajuste à mão/);
    expect(frase).not.toMatch(/onde o modelo os sugeriu/);
  });

  it('ombros do centro do modelo sem ajuste mantêm a frase de sempre', () => {
    const frase = fraseDosPontos('automatica_conferida', classificarPontos(['ombros'], ['ombros'], []));
    expect(frase).toMatch(/Os pontos dos ombros ficaram onde o modelo os sugeriu, sem ajuste para a margem superior/);
    expect(frase).not.toMatch(/contorno/);
  });

  it('ombros ajustados à mão não levam nenhuma das duas frases', () => {
    const frase = fraseDosPontos('automatica_conferida', classificarPontos(['ombros'], ['ombros'], ['ombros'], ['ombros']));
    expect(frase).not.toMatch(/ombros/);
  });

  it('a pelve que partiu da estimativa diz que o modelo não marca a crista e que a posição final é do profissional', () => {
    const frase = fraseDosPontos('automatica_conferida', classificarPontos(['pelve'], ['pelve'], ['pelve']));
    expect(frase).toMatch(/Na pelve, o modelo não marca a crista ilíaca/);
    expect(frase).toMatch(/a posição final é a marcada à mão pelo profissional/);
    expect(fraseDosPontos('automatica_conferida', classificarPontos(['pelve'], [], []))).not.toMatch(/Na pelve/);
  });

  it('a coluna que partiu do contorno das costas diz que veio do contorno (estimativa de superfície) e some da nota quando o ponto é ajustado', () => {
    const frase = fraseDosPontos('automatica_conferida', classificarPontos(['curvas-coluna'], ['curvas-coluna'], [], ['curvas-coluna']));
    expect(frase).toMatch(/Os pontos da coluna ficaram onde o contorno das costas na foto indicou as curvas \(estimativa de superfície\), sem ajuste à mão\./);
    const ajustada = fraseDosPontos('automatica_conferida', classificarPontos(['curvas-coluna'], ['curvas-coluna'], ['curvas-coluna'], ['curvas-coluna']));
    expect(ajustada).not.toMatch(/coluna/);
    expect(fraseDosPontos('automatica_conferida', classificarPontos(['curvas-coluna'], [], []))).not.toMatch(/coluna/);
    expect(fraseDosPontos('automatica_conferida', classificarPontos(['curvas-coluna'], ['curvas-coluna'], []))).not.toMatch(/coluna/);
  });
});
