import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DISTANCIA_PARA_FECHAR_PX, decidirFechar, folhaAtiva } from '@/lib/folhaArrastar';

describe('decidirFechar', () => {
  it('fecha quando arrastou longe, mesmo devagar', () => {
    expect(decidirFechar(DISTANCIA_PARA_FECHAR_PX, 2000)).toBe(true);
    expect(decidirFechar(300, 5000)).toBe(true);
  });

  it('não fecha com arrasto curto e lento', () => {
    expect(decidirFechar(50, 600)).toBe(false);
    expect(decidirFechar(DISTANCIA_PARA_FECHAR_PX - 1, 3000)).toBe(false);
  });

  it('fecha com puxão rápido, a partir de 40 px', () => {
    expect(decidirFechar(70, 100)).toBe(true);
    expect(decidirFechar(41, 80)).toBe(true);
  });

  it('não fecha com toque rápido e curto demais, nem com tempo zero ou arrasto para cima', () => {
    expect(decidirFechar(20, 10)).toBe(false);
    expect(decidirFechar(60, 0)).toBe(false);
    expect(decidirFechar(0, 100)).toBe(false);
  });

  it('o puxão lento (menos de 0,5 px/ms) não fecha', () => {
    expect(decidirFechar(70, 168)).toBe(false);
  });
});

describe('folhaAtiva', () => {
  let estreita = true;
  beforeEach(() => {
    estreita = true;
    vi.stubGlobal('matchMedia', (consulta: string) => ({ matches: consulta.includes('max-width: 639px') ? estreita : false }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.className = '';
  });

  const janela = (atributos: Record<string, string> = { 'data-folha': '' }) => {
    const el = document.createElement('div');
    for (const [k, v] of Object.entries(atributos)) el.setAttribute(k, v);
    return el;
  };

  it('só é ativa no celular, no app do profissional e em janela de formulário', () => {
    document.body.classList.add('app-profissional');
    expect(folhaAtiva(janela())).toBe(true);
  });

  it('não é ativa sem a marca do profissional (portal do cliente)', () => {
    expect(folhaAtiva(janela())).toBe(false);
  });

  it('não é ativa em tela larga', () => {
    document.body.classList.add('app-profissional');
    estreita = false;
    expect(folhaAtiva(janela())).toBe(false);
  });

  it('não é ativa em janela que saiu da folha (semFolha) nem com padding próprio, nem sem janela', () => {
    document.body.classList.add('app-profissional');
    expect(folhaAtiva(janela({}))).toBe(false);
    expect(folhaAtiva(janela({ 'data-folha': '', 'data-padding-proprio': '' }))).toBe(false);
    expect(folhaAtiva(null)).toBe(false);
  });
});
