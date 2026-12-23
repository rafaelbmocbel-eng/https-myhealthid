import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');

function blocosDeMedia(): { cabecalho: string; corpo: string }[] {
  const blocos: { cabecalho: string; corpo: string }[] = [];
  let i = css.indexOf('@media');
  while (i !== -1) {
    const abre = css.indexOf('{', i);
    let fundo = 0;
    let fim = abre;
    for (; fim < css.length; fim++) {
      if (css[fim] === '{') fundo++;
      if (css[fim] === '}') { fundo--; if (fundo === 0) break; }
    }
    blocos.push({ cabecalho: css.slice(i, abre).trim(), corpo: css.slice(abre + 1, fim) });
    i = css.indexOf('@media', fim);
  }
  return blocos;
}

const comPiso = blocosDeMedia().filter(b => b.corpo.includes('.app-profissional') && b.corpo.includes('font-size'));
const base = comPiso.find(b => b.cabecalho === '@media (pointer: coarse)');

describe('piso de 12 px nas letras do app do profissional', () => {
  it('existe e todas as regras ficam dentro de @media (pointer: coarse): mouse não muda', () => {
    expect(comPiso.length).toBeGreaterThan(0);
    for (const b of comPiso) expect(b.cabecalho.startsWith('@media (pointer: coarse)'), b.cabecalho).toBe(true);
  });

  it('sobe 8, 9, 10 e 11 px para 12 px', () => {
    expect(base).toBeDefined();
    for (const n of [8, 9, 10, 11]) expect(base!.corpo).toContain(String.raw`.text-\[${n}px\]`);
    expect(base!.corpo).toMatch(/font-size:\s*12px/);
  });

  it('rótulo em maiúscula ou com espaço entre letras fica em 11 px e com menos espaço', () => {
    expect(base!.corpo).toMatch(/\.uppercase/);
    expect(base!.corpo).toMatch(/font-size:\s*11px;\s*letter-spacing:\s*0\.06em/);
  });

  it('não usa !important: vence os utilitários do Tailwind por especificidade', () => {
    for (const b of comPiso) expect(b.corpo).not.toMatch(/!important/);
    expect(base!.corpo).toMatch(/\.app-profissional :is\(/);
  });

  it('pula quem fica MAIOR em tela maior (sm:text-sm, md:text-base, lg:text-lg…), para não diminuir letra', () => {
    expect(base!.corpo).toMatch(/:not\(:is\(\[class\*="sm:text-sm"\]/);
    expect(base!.corpo).toMatch(/\[class\*="md:text-base"\]/);
    expect(base!.corpo).toMatch(/\[class\*="lg:text-lg"\]/);
  });

  it('nesses casos o piso vale só até o ponto em que a variante assume (639, 767 e 1023 px)', () => {
    for (const largura of ['639px', '767px', '1023px']) {
      expect(comPiso.some(b => b.cabecalho === `@media (pointer: coarse) and (max-width: ${largura})`), largura).toBe(true);
    }
  });

  it('variantes pequenas (sm:text-[10px] etc.) sobem só a partir da largura em que elas valem', () => {
    const sm = comPiso.find(b => b.cabecalho === '@media (pointer: coarse) and (min-width: 640px)');
    const md = comPiso.find(b => b.cabecalho === '@media (pointer: coarse) and (min-width: 768px)');
    expect(sm?.corpo).toContain(String.raw`.sm\:text-\[10px\]`);
    expect(md?.corpo).toContain(String.raw`.md\:text-\[10px\]`);
  });

  it('nada do piso vale fora do app do profissional (o portal do cliente não recebe a marca)', () => {
    expect(readFileSync(resolve(process.cwd(), 'src/main-paciente.tsx'), 'utf8')).not.toMatch(/app-profissional/);
    expect(css.match(/\.app-profissional/g)!.length).toBeGreaterThan(0);
    expect(css.replace(/\.app-profissional[^{]*\{[^}]*\}/g, '')).not.toMatch(/\.app-profissional/);
  });
});
