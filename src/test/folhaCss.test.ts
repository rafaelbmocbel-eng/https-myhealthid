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

const comFolha = blocosDeMedia().filter(b => /data-folha|data-rodape/.test(b.corpo));
const celular = comFolha.find(b => b.cabecalho === '@media (max-width: 639px)');
const rodape = comFolha.find(b => b.cabecalho === '@media (max-width: 639px), (pointer: coarse)');
const foraDeMedia = css.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');

describe('folha que sobe de baixo (janelas do profissional no celular)', () => {
  it('o formato de folha só vale abaixo de 640 px e só com a marca do profissional', () => {
    expect(celular).toBeDefined();
    expect(celular!.corpo).toMatch(/\.app-profissional \[data-folha\]\[data-state\] \{[^}]*bottom:\s*0;/);
    expect(celular!.corpo).toMatch(/max-height:\s*92dvh/);
    expect(celular!.corpo).toMatch(/border-radius:\s*1\.375rem 1\.375rem 0 0/);
  });

  it('toda regra que muda a janela começa por .app-profissional: o portal do cliente não muda', () => {
    for (const b of comFolha) {
      const seletores = b.corpo.match(/(^|\})\s*([^{}]+)\{/g) ?? [];
      for (const s of seletores) {
        const sel = s.replace(/^\}/, '').trim().replace(/\{$/, '').trim();
        if (sel) expect(sel.startsWith('.app-profissional'), sel).toBe(true);
      }
    }
  });

  it('fora de @media só há variáveis do espaçamento e a alça escondida', () => {
    const trecho = foraDeMedia.slice(foraDeMedia.indexOf('.app-profissional [data-folha][data-state]'));
    expect(trecho).toMatch(/\[data-folha-alca\]\s*\{\s*display:\s*none;/);
    expect(foraDeMedia).not.toMatch(/\[data-folha\][^{]*\{[^}]*(position|left|bottom|transform):/);
  });

  it('entra e sai por baixo (variáveis do tailwindcss-animate) e sem !important', () => {
    expect(celular!.corpo).toMatch(/--tw-enter-translate-y:\s*100%/);
    expect(celular!.corpo).toMatch(/--tw-exit-translate-y:\s*100%/);
    expect(celular!.corpo).toMatch(/--tw-enter-scale:\s*1;/);
    for (const b of comFolha) expect(b.corpo).not.toMatch(/!important/);
  });

  it('a alça e o gesto de arrastar só existem no celular e fora das janelas com padding próprio', () => {
    expect(celular!.corpo).toMatch(/:not\(\[data-padding-proprio\]\) \[data-folha-alca\] \{[^}]*touch-action:\s*none/);
    expect(celular!.corpo).toMatch(/:not\(\[data-padding-proprio\]\) \[data-fechar-reserva\] \{[^}]*touch-action:\s*none/);
    expect(rodape!.corpo).not.toMatch(/touch-action/);
  });

  it('o rodapé fica preso na base no celular e em tela de toque (Fold aberto), sem mexer em quem usa mouse', () => {
    expect(rodape).toBeDefined();
    expect(rodape!.corpo).toMatch(/\[data-rodape-folha\] \{[^}]*position:\s*sticky/);
    expect(rodape!.corpo).toMatch(/bottom:\s*calc\(-1 \* var\(--folha-pb\)\)/);
    expect(rodape!.corpo).toMatch(/margin-left:\s*calc\(-1 \* var\(--folha-px\)\)/);
    expect(rodape!.corpo).toMatch(/:has\(> \[data-rodape-folha\]\)/);
  });

  it('o rodapé padrão (DialogFooter) vira uma linha só no celular; os feitos à mão não são mexidos', () => {
    expect(celular!.corpo).toMatch(/\[data-rodape-padrao\] \{[^}]*flex-direction:\s*row;/);
    expect(celular!.corpo).not.toMatch(/\[data-rodape-folha\] \{[^}]*flex-direction/);
  });

  it('a conta do rodapé usa o mesmo padding da janela (p-4 no celular, sm:p-6 a partir de 640 px)', () => {
    expect(css).toMatch(/--folha-px:\s*1rem;\s*--folha-pb:\s*1rem;/);
    const largo = blocosDeMedia().find(b => b.cabecalho === '@media (min-width: 640px)' && b.corpo.includes('--folha-px'));
    expect(largo?.corpo).toMatch(/--folha-px:\s*1\.5rem;\s*--folha-pb:\s*1\.5rem;/);
    expect(celular!.corpo).toMatch(/--folha-pb:\s*calc\(1rem \+ env\(safe-area-inset-bottom, 0px\)\)/);
  });
});
