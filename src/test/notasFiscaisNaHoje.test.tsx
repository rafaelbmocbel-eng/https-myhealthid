import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ResumoDasNotasPendentes } from '@/lib/notasFiscais/tipos';

const h = vi.hoisted(() => ({
  dono: true,
  resumo: undefined as ResumoDasNotasPendentes | undefined,
  navegar: vi.fn(),
}));

vi.mock('react-router-dom', async () => {
  const real = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...real, useNavigate: () => h.navegar };
});
vi.mock('@/hooks/useEhDonoFiscal', () => ({ useEhDonoFiscal: () => h.dono }));
vi.mock('@/hooks/useNotasFiscais', () => ({ useNotasPendentes: () => ({ data: h.resumo }) }));

import NotasFiscaisNaHoje from '@/components/hoje/NotasFiscaisNaHoje';

const normal = (texto: string | null) => (texto ?? '').replace(/\u00a0/g, ' ');
const montar = () => render(<MemoryRouter><NotasFiscaisNaHoje /></MemoryRouter>);

beforeEach(() => {
  h.dono = true;
  h.resumo = { iniciou: true, meses: [{ mes: '2026-12-01', qtd: 3, valor: 1500 }] };
  h.navegar.mockReset();
});
afterEach(() => cleanup());

describe('Lembrete de notas fiscais na tela Hoje', () => {
  it('mostra o mês, quantas notas faltam e quanto, e abre o mês na tela de notas', () => {
    montar();
    const botao = screen.getByRole('button');
    expect(normal(botao.textContent)).toContain('Notas fiscais de dezembro');
    expect(normal(botao.textContent)).toContain('Faltam 3 notas · R$ 1.500,00');
    expect(normal(botao.getAttribute('aria-label'))).toBe('Notas fiscais de dezembro. Faltam 3 notas · R$ 1.500,00. Abrir Notas fiscais do mês');
    fireEvent.click(botao);
    expect(h.navegar).toHaveBeenCalledWith('/notas-fiscais?mes=2026-12');
  });

  it('com nota faltando em dois meses fala dos dois e leva ao mais antigo', () => {
    h.resumo = { iniciou: true, meses: [{ mes: '2026-12-01', qtd: 2, valor: 300 }, { mes: '2026-11-01', qtd: 1, valor: 150 }] };
    montar();
    expect(screen.getByText('Notas fiscais de novembro e dezembro')).toBeInTheDocument();
    expect(normal(screen.getByRole('button').textContent)).toContain('Faltam 3 notas · R$ 450,00');
    fireEvent.click(screen.getByRole('button'));
    expect(h.navegar).toHaveBeenCalledWith('/notas-fiscais?mes=2026-11');
  });

  it('uma nota só fala no singular', () => {
    h.resumo = { iniciou: true, meses: [{ mes: '2026-12-01', qtd: 1, valor: 150 }] };
    montar();
    expect(normal(screen.getByRole('button').textContent)).toContain('Falta 1 nota · R$ 150,00');
  });

  it('mês sem nota faltando não entra na conta', () => {
    h.resumo = { iniciou: true, meses: [{ mes: '2026-12-01', qtd: 2, valor: 300 }, { mes: '2026-11-01', qtd: 0, valor: 0 }] };
    montar();
    expect(screen.getByText('Notas fiscais de dezembro')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button'));
    expect(h.navegar).toHaveBeenCalledWith('/notas-fiscais?mes=2026-12');
  });

  it.each([
    ['ainda carregando', () => { h.resumo = undefined; }],
    ['quem nunca anotou uma nota (não incomoda quem não usa o controle)', () => { h.resumo = { iniciou: false, meses: [{ mes: '2026-12-01', qtd: 3, valor: 1500 }] }; }],
    ['nenhuma nota faltando', () => { h.resumo = { iniciou: true, meses: [] }; }],
    ['todas as contagens zeradas', () => { h.resumo = { iniciou: true, meses: [{ mes: '2026-12-01', qtd: 0, valor: 0 }] }; }],
    ['a equipe, que não controla as notas', () => { h.dono = false; }],
  ])('não aparece: %s', (_caso, preparar) => {
    preparar();
    const { container } = montar();
    expect(container).toBeEmptyDOMElement();
  });
});
