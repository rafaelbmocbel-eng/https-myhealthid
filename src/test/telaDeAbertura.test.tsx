// Tela de abertura azul (item 8 das melhorias visuais, aprovado pelo Rafael): aparece no lugar do branco vazio e das
// rodinhas de carregamento da ABERTURA do app, e depois dela as esperas voltam à rodinha de sempre. O HTML e o React
// desenham a mesma tela; o teste confere que o CSS é idêntico nos três lugares para não sair do compasso.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

const lerArquivo = (caminho: string) => readFileSync(resolve(process.cwd(), caminho), 'utf-8');

function blocoDeCss(texto: string): string {
  const inicio = texto.indexOf('/* abertura:inicio');
  const fim = texto.indexOf('/* abertura:fim */');
  expect(inicio).toBeGreaterThanOrEqual(0);
  expect(fim).toBeGreaterThan(inicio);
  return texto.slice(inicio, fim + '/* abertura:fim */'.length).trim();
}

describe('Tela de abertura: o HTML do site', () => {
  it.each(['index.html', 'index-paciente.html'])('%s já nasce com a tela azul dentro do #root (sem branco vazio)', (arquivo) => {
    const html = lerArquivo(arquivo);
    const raiz = html.slice(html.indexOf('<div id="root">'), html.indexOf('</body>'));
    expect(raiz).toContain('class="abertura"');
    expect(raiz).toContain('role="status"');
    expect(raiz).toContain('aria-label="Carregando o My Health ID"');
    expect(raiz).toContain('/pwa-icon-512.png');
    expect(raiz).toContain('My Health <b>ID</b>');
    expect(raiz).toContain('abertura-barra');
  });

  it('o CSS da abertura é idêntico no site profissional, no portal do cliente e no CSS do app', () => {
    const css = blocoDeCss(lerArquivo('src/index.css'));
    expect(blocoDeCss(lerArquivo('index.html'))).toBe(css);
    expect(blocoDeCss(lerArquivo('index-paciente.html'))).toBe(css);
  });

  it('usa o azul do ícone, respeita "reduzir movimento" e não deixa o fundo do navegador piscar em branco', () => {
    const css = blocoDeCss(lerArquivo('src/index.css'));
    expect(css).toContain('background:#0b1f33');
    expect(css).toMatch(/prefers-reduced-motion:reduce\)\{\.abertura-barra::after\{animation:none/);
    expect(css).toContain('html:has(.abertura){background:#0b1f33}');
  });

  it('o app instalado e o app das lojas abrem no mesmo azul', () => {
    expect(JSON.parse(lerArquivo('public/manifest.json')).background_color).toBe('#0b1f33');
    expect(lerArquivo('capacitor.config.ts')).toContain("backgroundColor: '#0b1f33'");
  });
});

describe('Tela de abertura: o componente do React', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('na abertura mostra a tela azul com o nome e a barrinha, e avisa o leitor de tela', async () => {
    const { default: TelaDeCarregamento } = await import('@/components/TelaDeCarregamento');
    const { container } = render(<TelaDeCarregamento />);
    const tela = screen.getByRole('status', { name: 'Carregando o My Health ID' });
    expect(tela).toHaveClass('abertura');
    expect(tela).toHaveTextContent('My Health ID');
    expect(container.querySelector('.abertura-barra')).not.toBeNull();
    expect(container.querySelector('.animate-spin')).toBeNull();
  });

  it('duas esperas seguidas da mesma abertura continuam azuis, sem trocar para a rodinha clara', async () => {
    const { default: TelaDeCarregamento } = await import('@/components/TelaDeCarregamento');
    const primeira = render(<TelaDeCarregamento />);
    primeira.unmount();
    vi.advanceTimersByTime(300);
    const { container } = render(<TelaDeCarregamento />);
    expect(container.querySelector('.abertura')).not.toBeNull();
  });

  it('depois da abertura, as próximas esperas voltam à rodinha discreta de sempre', async () => {
    const { default: TelaDeCarregamento } = await import('@/components/TelaDeCarregamento');
    const primeira = render(<TelaDeCarregamento />);
    primeira.unmount();
    vi.advanceTimersByTime(1000);
    const { container } = render(<TelaDeCarregamento spinner="h-8 w-8" />);
    expect(container.querySelector('.abertura')).toBeNull();
    const rodinha = container.querySelector('.animate-spin');
    expect(rodinha).not.toBeNull();
    expect(rodinha).toHaveClass('h-8', 'w-8');
    expect(screen.queryByRole('status', { name: 'Carregando o My Health ID' })).toBeNull();
  });
});

describe('Imagens das lojas', () => {
  it('as imagens da abertura e do ícone estão prontas em resources/ e o passo a passo existe', () => {
    const tamanho = (arquivo: string) => {
      const dados = readFileSync(resolve(process.cwd(), 'resources', arquivo));
      return { largura: dados.readUInt32BE(16), altura: dados.readUInt32BE(20), tipoDeCor: dados[25] };
    };
    expect(tamanho('icon-only.png')).toMatchObject({ largura: 1024, altura: 1024, tipoDeCor: 2 });
    expect(tamanho('icon-background.png')).toMatchObject({ largura: 1024, altura: 1024 });
    expect(tamanho('icon-foreground.png')).toMatchObject({ largura: 1024, altura: 1024, tipoDeCor: 6 });
    expect(tamanho('splash.png')).toMatchObject({ largura: 2732, altura: 2732 });
    expect(tamanho('splash-dark.png')).toMatchObject({ largura: 2732, altura: 2732 });
    expect(lerArquivo('docs/abertura-do-app-lojas.md')).toContain('@capacitor/assets');
  });
});
