import { afterEach, describe, expect, it } from 'vitest';
import {
  alvoIgnoraDeslize, comecouNaBorda, decidirEixo, decidirTroca, haJanelaAberta, TOQUE_LONGO_MS,
} from '@/lib/gestosAgenda';

describe('decidirEixo', () => {
  it('até 10 px de movimento ainda não decide', () => {
    expect(decidirEixo(0, 0)).toBeNull();
    expect(decidirEixo(9, 9)).toBeNull();
    expect(decidirEixo(-9, 4)).toBeNull();
  });

  it('só é de lado quando o dedo andou bem mais para o lado do que para baixo (rolar é vertical)', () => {
    expect(decidirEixo(14, 3)).toBe('horizontal');
    expect(decidirEixo(-40, 20)).toBe('horizontal');
    expect(decidirEixo(3, 14)).toBe('vertical');
    expect(decidirEixo(12, 10)).toBe('vertical');
    expect(decidirEixo(13, 10)).toBe('horizontal');
    expect(decidirEixo(-8, 30)).toBe('vertical');
  });
});

describe('comecouNaBorda', () => {
  it('a menos de 24 px de cada lado é do gesto de voltar do celular', () => {
    expect(comecouNaBorda(0, 390)).toBe(true);
    expect(comecouNaBorda(23, 390)).toBe(true);
    expect(comecouNaBorda(24, 390)).toBe(false);
    expect(comecouNaBorda(366, 390)).toBe(false);
    expect(comecouNaBorda(367, 390)).toBe(true);
    expect(comecouNaBorda(390, 390)).toBe(true);
    expect(comecouNaBorda(200, 390)).toBe(false);
  });
});

describe('decidirTroca', () => {
  it('passou de um quarto da largura troca, para a esquerda vai ao próximo e para a direita volta', () => {
    expect(decidirTroca(-100, 390, 800)).toBe(1);
    expect(decidirTroca(100, 390, 800)).toBe(-1);
  });

  it('um quarto exato ainda não basta; devagar e curto volta ao lugar', () => {
    expect(decidirTroca(-97.5, 390, 800)).toBe(0);
    expect(decidirTroca(-90, 390, 600)).toBe(0);
    expect(decidirTroca(40, 390, 900)).toBe(0);
  });

  it('um deslize rápido troca mesmo curto (30 px ou mais a 0,5 px/ms)', () => {
    expect(decidirTroca(-80, 390, 100)).toBe(1);
    expect(decidirTroca(60, 390, 100)).toBe(-1);
    expect(decidirTroca(-30, 390, 60)).toBe(1);
  });

  it('um toque bem curto, mesmo veloz, não troca (abaixo de 30 px)', () => {
    expect(decidirTroca(-29, 390, 10)).toBe(0);
    expect(decidirTroca(0, 390, 10)).toBe(0);
  });

  it('duração zero não divide por zero', () => {
    expect(decidirTroca(-80, 390, 0)).toBe(1);
  });
});

describe('alvoIgnoraDeslize', () => {
  const montar = (html: string) => {
    const raiz = document.createElement('div');
    raiz.innerHTML = html;
    document.body.appendChild(raiz);
    return raiz;
  };
  afterEach(() => { document.body.innerHTML = ''; });

  it('campos de texto, controles deslizantes, canvas e a marca da fila de alunos ficam com o dedo', () => {
    const raiz = montar(`
      <input id="a"><textarea id="b"></textarea><select id="c"></select>
      <div role="slider" id="d"><span id="d2"></span></div><canvas id="e"></canvas>
      <div data-sem-deslizar><span id="f"></span></div><div contenteditable="true" id="g"></div>
      <div id="livre"><span id="h"></span></div>`);
    for (const id of ['a', 'b', 'c', 'd', 'd2', 'e', 'f', 'g']) {
      expect(alvoIgnoraDeslize(raiz.querySelector(`#${id}`)), id).toBe(true);
    }
    expect(alvoIgnoraDeslize(raiz.querySelector('#h'))).toBe(false);
    expect(alvoIgnoraDeslize(raiz.querySelector('#livre'))).toBe(false);
    expect(alvoIgnoraDeslize(null)).toBe(false);
  });
});

describe('haJanelaAberta', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('vale para janela, confirmação e balão do calendário', () => {
    expect(haJanelaAberta()).toBe(false);
    document.body.innerHTML = '<div role="dialog"></div>';
    expect(haJanelaAberta()).toBe(true);
    document.body.innerHTML = '<div role="alertdialog"></div>';
    expect(haJanelaAberta()).toBe(true);
    document.body.innerHTML = '<div data-radix-popper-content-wrapper></div>';
    expect(haJanelaAberta()).toBe(true);
  });
});

describe('toque longo', () => {
  it('leva meio segundo, o mesmo tempo que o anel do aviso leva para encher', () => {
    expect(TOQUE_LONGO_MS).toBe(500);
  });
});
