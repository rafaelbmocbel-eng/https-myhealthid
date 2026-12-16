import { describe, expect, it } from 'vitest';
import { ANGULO_MINIMO_PARA_ROTULO_DENTRO, blocoAngular, caixaDoRotulo, contextoDesenho, itensDoAngulo, posicaoDoRotuloDoAngulo, separarRotulos, type ItemDesenho } from '@/lib/angular/desenho';
import { ESTILO_PADRAO } from '@/lib/angular/estilo';
import type { Ponto } from '@/lib/angular/medidas';

const W = 3000, H = 4000;
const V: Ponto = { x: 1500, y: 2000 };
const RAD = Math.PI / 180;
const braco = (graus: number, comp = 600): Ponto => ({ x: V.x + Math.cos(graus * RAD) * comp, y: V.y - Math.sin(graus * RAD) * comp });
const contexto = (k: number) => contextoDesenho(W, H, ESTILO_PADRAO, { k });
const rotulo = (itens: ItemDesenho[]) => itens.find((i): i is Extract<ItemDesenho, { tipo: 'rotulo' }> => i.tipo === 'rotulo')!;

/** Distância do ponto à caixa (0 se estiver dentro). */
const distanciaAoRetangulo = (p: Ponto, r: { x: number; y: number; largura: number; altura: number }) => {
  const dx = Math.max(Math.abs(p.x - r.x) - r.largura / 2, 0), dy = Math.max(Math.abs(p.y - r.y) - r.altura / 2, 0);
  return Math.hypot(dx, dy);
};

/** O segmento v→q passa por dentro da caixa (sem margem)? Amostra o segmento. */
const cortaCaixa = (q: Ponto, r: { x: number; y: number; largura: number; altura: number }) => {
  for (let t = 0; t <= 1; t += 0.002) {
    const x = V.x + (q.x - V.x) * t, y = V.y + (q.y - V.y) * t;
    if (Math.abs(x - r.x) < r.largura / 2 && Math.abs(y - r.y) < r.altura / 2) return true;
  }
  return false;
};

describe('número do ângulo colado no seu ponto', () => {
  it('em qualquer abertura e direção o número fica junto do vértice e não cai sobre as retas que saem dele', () => {
    for (const k of [1, 3, 6]) {
      const c = contexto(k);
      for (let direcao = 0; direcao < 360; direcao += 45) {
        for (let abertura = 10; abertura <= 170; abertura += 20) {
          const a = braco(direcao), b = braco(direcao + abertura);
          const r = rotulo(blocoAngular(V, a, b, c, { texto: '123,4°' }));
          const nome = `k ${k}, direção ${direcao}°, abertura ${abertura}°`;
          const folgado = { ...r, largura: r.largura + r.altura * 0.06, altura: r.altura * 1.06 };
          expect(cortaCaixa(a, folgado), nome).toBe(false);
          expect(cortaCaixa(b, folgado), nome).toBe(false);
          expect(distanciaAoRetangulo(V, r), nome).toBeLessThan(r.altura * 3.5);
        }
      }
    }
  });

  it('o número anda junto com o zoom: com o desenho duas vezes maior ele fica duas vezes mais longe, em proporção, e não solto no meio da foto', () => {
    const a = braco(0), b = braco(60);
    const distancia = (k: number) => {
      const r = rotulo(blocoAngular(V, a, b, contexto(k), { texto: '60,0°' }));
      return distanciaAoRetangulo(V, r);
    };
    const pequeno = distancia(1), medio = distancia(2), grande = distancia(4);
    expect(medio / pequeno).toBeGreaterThan(1.5);
    expect(medio / pequeno).toBeLessThan(2.5);
    expect(grande / medio).toBeGreaterThan(1.5);
    expect(grande / medio).toBeLessThan(2.5);
  });

  it('ângulo aberto: o número fica dentro dele, na bissetriz', () => {
    const c = contexto(3);
    const r = rotulo(blocoAngular(V, braco(0), braco(90), c, { texto: '90,0°' }));
    const dx = r.x - V.x, dy = V.y - r.y;
    expect(Math.atan2(dy, dx) / RAD).toBeCloseTo(45, 0);
  });

  it('ângulo estreito demais para o número (abaixo do limite): ele vai para trás do vértice, colado no marcador, e não sobre as retas', () => {
    expect(ANGULO_MINIMO_PARA_ROTULO_DENTRO).toBeGreaterThan(4);
    const c = contexto(3);
    for (const abertura of [0.5, 4, 12, 24]) {
      const a = braco(30), b = braco(30 + abertura);
      const r = rotulo(blocoAngular(V, a, b, c, { texto: '4,0°' }));
      const meio = (30 + abertura / 2) * RAD;
      const para = (r.x - V.x) * Math.cos(meio) - (r.y - V.y) * Math.sin(meio);
      expect(para, `abertura ${abertura}`).toBeLessThan(0);
      expect(distanciaAoRetangulo(V, r), `abertura ${abertura}`).toBeLessThan(r.altura * 0.45);
    }
  });

  it('ângulo de 180° (joelho reto): o número sai ao lado das retas, junto do vértice, sem cobri-las', () => {
    const c = contexto(3);
    const a = braco(90), b = braco(270);
    const r = rotulo(blocoAngular(V, a, b, c, { texto: '178,1°' }));
    expect(cortaCaixa(a, r)).toBe(false);
    expect(cortaCaixa(b, r)).toBe(false);
    expect(distanciaAoRetangulo(V, r)).toBeLessThan(r.altura * 2.5);
  });

  it('um ângulo solto (itensDoAngulo) tem o mesmo número junto do vértice', () => {
    const c = contexto(3);
    const r = rotulo(itensDoAngulo(V, braco(20), braco(110), c, { graus: 90 }));
    expect(distanciaAoRetangulo(V, r)).toBeLessThan(r.altura * 3.5);
  });

  it('posicaoDoRotuloDoAngulo: com os braços bloqueando a bissetriz, escolhe outro lugar sem passar por cima deles', () => {
    const c = contexto(3);
    const caixa = caixaDoRotulo('62,7°', c);
    const a = braco(0, 40), b = braco(62, 600);
    const p = posicaoDoRotuloDoAngulo(V, a, b, caixa, 20, c, [a, b, braco(180, 600)]);
    const r = { x: p.x, y: p.y, largura: caixa.w, altura: caixa.h };
    for (const q of [a, b, braco(180, 600)]) expect(cortaCaixa(q, r)).toBe(false);
  });

  it('sem arco (raio 0), o número ainda fica junto do marcador', () => {
    const c = contexto(3);
    const caixa = caixaDoRotulo('5,0°', c);
    const a = braco(0), b = braco(40);
    const p = posicaoDoRotuloDoAngulo(V, a, b, caixa, 0, c);
    expect(distanciaAoRetangulo(V, { x: p.x, y: p.y, largura: caixa.w, altura: caixa.h })).toBeLessThan(caixa.h * 2);
  });

  it('dois números que se batem por poucos pixels se afastam só um pouco, sem pular para longe do ponto', () => {
    const rotuloEm = (x: number, y: number): ItemDesenho => ({ tipo: 'rotulo', texto: '4,5°', x, y, largura: 300, altura: 100, fonte: 60, borda: '#000', larguraBorda: 0, cor: '#fff', larguraContorno: 0 });
    const [a, b] = separarRotulos([rotuloEm(1000, 1000), rotuloEm(1295, 1000)], 3000, 3000) as Extract<ItemDesenho, { tipo: 'rotulo' }>[];
    expect(a.x).toBe(1000);
    expect(Math.hypot(b.x - 1295, b.y - 1000)).toBeGreaterThan(0);
    expect(Math.hypot(b.x - 1295, b.y - 1000)).toBeLessThan(80);
    expect(Math.abs(b.x - a.x) >= 300 || Math.abs(b.y - a.y) >= 100).toBe(true);
  });
});
