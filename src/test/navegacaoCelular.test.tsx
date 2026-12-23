// Troca de página no celular. Cada página monta o próprio AppLayout; se ele nascesse com o estado "computador",
// o primeiro quadro de toda troca mostrava o menu escuro e o conteúdo espremido (relato do Rafael no Fold).
// E uma caixa de rolagem comum não pode engolir o arrastar do dedo: no "Hoje" a página não descia.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/components/AppSidebar', () => ({ default: () => <aside data-testid="menu-lateral" /> }));
vi.mock('@/components/MobileBottomNav', () => ({ default: () => <nav data-testid="barra-de-baixo" /> }));
vi.mock('@/components/MenuDoApp', () => ({ default: () => null }));
vi.mock('@/components/QuickActions', () => ({ default: () => null }));
vi.mock('@/components/ThemeToggle', () => ({ default: () => null }));
vi.mock('@/components/NotificationCenter', () => ({ default: () => null }));
vi.mock('@/components/TrialBanner', () => ({ default: () => null }));
vi.mock('@/components/AudioHealthBanner', () => ({ default: () => null }));
vi.mock('@/components/AppFooter', () => ({ default: () => null }));
vi.mock('@/components/assistente/BalaoDoAssistente', () => ({ default: () => null }));

import AppLayout from '@/components/AppLayout';
import { useIsMobile } from '@/hooks/use-mobile';

const larguraOriginal = window.innerWidth;

afterEach(() => {
  cleanup();
  window.innerWidth = larguraOriginal;
});

// Renderiza e olha o resultado já no primeiro quadro: sem waitFor, sem avançar relógio.
function primeiroQuadro(largura: number) {
  window.innerWidth = largura;
  const { container, queryByTestId } = render(
    <MemoryRouter initialEntries={['/agenda']}>
      <AppLayout><p>conteúdo</p></AppLayout>
    </MemoryRouter>,
  );
  const faixa = container.querySelector('main')?.parentElement as HTMLElement;
  return { menuLateral: queryByTestId('menu-lateral'), barraDeBaixo: queryByTestId('barra-de-baixo'), margemEsquerda: parseFloat(faixa.style.marginLeft) };
}

describe('AppLayout: o primeiro quadro já sai no formato certo', () => {
  it('celular (344 px, tela externa do Fold): sem menu de computador e sem margem de 224 px', () => {
    const q = primeiroQuadro(344);
    expect(q.menuLateral).toBeNull();
    expect(q.barraDeBaixo).not.toBeNull();
    expect(q.margemEsquerda).toBe(0);
  });

  it('celular comum (390 px): mesma coisa', () => {
    const q = primeiroQuadro(390);
    expect(q.menuLateral).toBeNull();
    expect(q.barraDeBaixo).not.toBeNull();
    expect(q.margemEsquerda).toBe(0);
  });

  it('tablet (820 px): menu de computador recolhido (72 px) desde o primeiro quadro', () => {
    const q = primeiroQuadro(820);
    expect(q.menuLateral).not.toBeNull();
    expect(q.barraDeBaixo).toBeNull();
    expect(q.margemEsquerda).toBe(72);
  });

  it('computador (1280 px): menu aberto (224 px) desde o primeiro quadro', () => {
    const q = primeiroQuadro(1280);
    expect(q.menuLateral).not.toBeNull();
    expect(q.barraDeBaixo).toBeNull();
    expect(q.margemEsquerda).toBe(224);
  });
});

describe('useIsMobile: o primeiro quadro já sabe se é celular', () => {
  it.each([[344, true], [767, true], [768, false], [1280, false]])('largura %i px → celular = %s no primeiro quadro', (largura, esperado) => {
    window.innerWidth = largura;
    const quadros: boolean[] = [];
    renderHook(() => {
      const m = useIsMobile();
      quadros.push(m);
      return m;
    });
    expect(quadros[0]).toBe(esperado);
  });
});

describe('Rolagem do celular: caixa comum não engole o arrastar', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf-8');

  function regras(): { seletor: string; corpo: string }[] {
    const achadas: { seletor: string; corpo: string }[] = [];
    const sem = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const padrao = /([^{}]+)\{([^{}]*)\}/g;
    for (let m = padrao.exec(sem); m; m = padrao.exec(sem)) achadas.push({ seletor: m[1].trim().replace(/\s+/g, ' '), corpo: m[2] });
    return achadas;
  }

  it('nenhuma regra dá "overscroll-behavior: contain" direto a .overflow-y-auto / .overflow-y-scroll / main', () => {
    const soltas = regras().filter(r => /overscroll-behavior(-y)?\s*:\s*contain/.test(r.corpo))
      .filter(r => r.seletor.split(',').some(s => /^(main|\.overflow-y-auto|\.overflow-y-scroll)$/.test(s.trim())));
    expect(soltas).toEqual([]);
  });

  it('o "contain" continua valendo dentro de janelas e listas flutuantes', () => {
    const dentroDeJanela = regras().find(r => /overscroll-behavior\s*:\s*contain/.test(r.corpo) && r.seletor.includes('[role="dialog"]') && r.seletor.includes('.overflow-y-auto'));
    expect(dentroDeJanela).toBeDefined();
  });
});
