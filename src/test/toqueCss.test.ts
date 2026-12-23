import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ler = (caminho: string) => readFileSync(resolve(process.cwd(), caminho), 'utf8');

function blocoDeToque(css: string): string {
  const inicio = css.indexOf('.app-toque :is(button');
  expect(inicio, 'regras de toque não encontradas em index.css').toBeGreaterThan(-1);
  const abre = css.lastIndexOf('@media (pointer: coarse)', inicio);
  expect(abre).toBeGreaterThan(-1);
  let fundo = 0;
  for (let i = css.indexOf('{', abre); i < css.length; i++) {
    if (css[i] === '{') fundo++;
    if (css[i] === '}') { fundo--; if (fundo === 0) return css.slice(abre, i + 1); }
  }
  throw new Error('bloco de toque não fecha');
}

describe('CSS de toque do app do profissional', () => {
  const css = ler('src/index.css');
  const bloco = blocoDeToque(css);

  it('só vale em tela de toque (o mouse não muda)', () => {
    expect(bloco.startsWith('@media (pointer: coarse)')).toBe(true);
  });

  it('segurar o dedo em botão, aba, menu, barra e cartão clicável não seleciona texto', () => {
    const regra = bloco.slice(bloco.indexOf('.app-toque :is(button'), bloco.indexOf('}', bloco.indexOf('.app-toque :is(button')));
    for (const alvo of ['button', '[role="tab"]', '[role="menuitem"]', 'nav', '.cursor-pointer', '.toque']) {
      expect(regra, alvo).toContain(alvo);
    }
    expect(regra).toMatch(/user-select:\s*none/);
    expect(regra).toMatch(/-webkit-touch-callout:\s*none/);
  });

  it('campos de digitar e textos marcados com select-text continuam selecionáveis', () => {
    expect(bloco).toMatch(/\.app-toque :is\(input, textarea, \[contenteditable="true"\], \.select-text\)/);
    expect(bloco).toMatch(/user-select:\s*text/);
  });

  it('o cartão marcado com "toque" afunda um pouco usando a propriedade scale (soma com transform)', () => {
    expect(bloco).toMatch(/\.app-toque \.toque:active\s*\{[^}]*scale:\s*0\.98/);
  });

  it('a resposta genérica em linhas clicáveis só mexe na opacidade e deixa de fora botões, links, campos e tabelas', () => {
    const inicio = bloco.indexOf('.app-toque .cursor-pointer:not(');
    const generica = bloco.slice(inicio, bloco.indexOf('}', inicio) + 1);
    expect(generica).toMatch(/:active\s*\{[^}]*opacity:\s*0\.88/);
    expect(generica).not.toMatch(/:active\s*\{[^}]*scale/);
    for (const fora of ['button', 'a', 'input', 'select', 'textarea', 'label', 'tr', 'td', 'th']) {
      expect(generica.slice(0, generica.indexOf('{'))).toContain(fora);
    }
  });

  it('nada disso vale fora do app do profissional (o portal do cliente não usa essas regras)', () => {
    const fora = css.replace(bloco, '');
    expect(fora).not.toMatch(/-webkit-touch-callout:\s*none/);
    for (const linha of bloco.split('\n').filter(l => /^\s*\.[a-z]/.test(l) || /^\s*\.app-toque/.test(l))) {
      expect(linha.trim().startsWith('.app-toque'), linha).toBe(true);
    }
  });
});

describe('quem leva as regras de toque', () => {
  it('o layout do app do profissional carrega a marca app-toque', () => {
    expect(ler('src/components/AppLayout.tsx')).toMatch(/'app-toque /);
  });

  it('o portal do cliente não usa o layout do profissional nem a marca', () => {
    expect(ler('src/components/paciente/PacienteLayout.tsx')).not.toMatch(/app-toque/);
    expect(ler('src/components/paciente/PacienteLayout.tsx')).not.toMatch(/components\/AppLayout/);
  });

  it('cartões de atendimento da Agenda e linhas de Pacientes usam a classe toque', () => {
    expect(ler('src/pages/Agenda.tsx')).toMatch(/'toque absolute rounded-md/);
    expect(ler('src/pages/Pacientes.tsx')).toMatch(/className="toque clinical-card/);
  });

  it('puxar para atualizar só está ligado em Hoje, Agenda e Pacientes', () => {
    for (const tela of ['Hoje', 'Agenda', 'Pacientes']) {
      expect(ler(`src/pages/${tela}.tsx`), tela).toMatch(/<PuxarParaAtualizar/);
    }
    expect(ler('src/components/paciente/PacienteLayout.tsx')).not.toMatch(/PuxarParaAtualizar/);
  });
});
