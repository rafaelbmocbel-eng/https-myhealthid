import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const h = vi.hoisted(() => ({ planos: [] as unknown[], selecionou: '' }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => {
      const consulta = {
        select: (colunas: string) => { h.selecionou = colunas; return consulta; },
        eq: () => consulta,
        order: () => Promise.resolve({ data: h.planos, error: null }),
      };
      return consulta;
    },
  },
}));

import Precos from '@/pages/Precos';

const plano = (extra: Record<string, unknown>) => ({
  id: 'p', nome: 'Essencial', descricao: null, modulos: ['agenda'], preco_mensal: 147, limite_ia_mensal: 30, destaque: false, ordem: 1,
  profissionais_inclusos: null, preco_profissional_extra: null, ...extra,
});
const clinica = (extra: Record<string, unknown> = {}) => plano({
  id: 'c', nome: 'Clínica', preco_mensal: 900, ordem: 3, modulos: ['multi_profissional'], profissionais_inclusos: 15, preco_profissional_extra: 40, ...extra,
});
const limpo = (t: string | null | undefined) => (t ?? '').replace(/\s/g, ' ');

const abrir = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter><Precos /></MemoryRouter></QueryClientProvider>);
};

beforeEach(() => { h.planos = [plano({}), clinica()]; h.selecionou = ''; });
afterEach(cleanup);

describe('Preços: plano Clínica com valor fixo e profissionais extras', () => {
  it('o cartão mostra o valor da clínica, quantos profissionais inclui e quanto custa cada extra', async () => {
    abrir();
    const inclusos = await screen.findByTestId('inclusos-do-plano');
    expect(limpo(inclusos.textContent)).toBe('Inclui até 15 profissionais · cada profissional a mais: R$ 40/mês');
    const cartao = inclusos.closest('article') as HTMLElement;
    expect(limpo(cartao.textContent)).toContain('R$ 900/mês pela clínica');
    expect(limpo(cartao.textContent)).toContain('ou R$ 9.000/ano — 2 meses grátis');
    expect(limpo(cartao.textContent)).not.toMatch(/por profissional|Mínimo de 2/);
  });

  it('pede ao banco as duas colunas novas', async () => {
    abrir();
    await screen.findByTestId('inclusos-do-plano');
    expect(h.selecionou).toContain('profissionais_inclusos');
    expect(h.selecionou).toContain('preco_profissional_extra');
  });

  it('a resposta sobre cobrança usa os mesmos valores do cartão, sem número escrito à mão', async () => {
    abrir();
    const resposta = await screen.findByText(/A clínica paga um valor fixo de/);
    expect(limpo(resposta.textContent)).toBe('A clínica paga um valor fixo de R$ 900 por mês, que inclui até 15 profissionais. Cada profissional a mais custa R$ 40 por mês. O administrador só conta como um profissional quando também atende; a conta apenas administrativa não ocupa vaga. Ele recebe painel consolidado e gestão de comissões.');
    expect(screen.queryByText(/397/)).toBeNull();
  });

  it('a pergunta não sugere mais cobrança por profissional', async () => {
    abrir();
    expect(await screen.findByText('Como é cobrado o plano Clínica?')).toBeInTheDocument();
    expect(screen.queryByText('O plano Clínica cobra por profissional?')).toBeNull();
  });

  it('acompanha o plano: outro número de incluídos e valor com centavos', async () => {
    h.planos = [clinica({ profissionais_inclusos: 20, preco_profissional_extra: 99.5, preco_mensal: 1200 })];
    abrir();
    expect(limpo((await screen.findByTestId('inclusos-do-plano')).textContent)).toBe('Inclui até 20 profissionais · cada profissional a mais: R$ 99,50/mês');
    expect(limpo((await screen.findByText(/A clínica paga um valor fixo de/)).textContent)).toContain('R$ 1.200 por mês, que inclui até 20 profissionais. Cada profissional a mais custa R$ 99,50 por mês.');
  });

  it('o plano é reconhecido pelo módulo, não pelo nome', async () => {
    h.planos = [clinica({ nome: 'Rede de clínicas' })];
    abrir();
    expect(await screen.findByTestId('inclusos-do-plano')).toBeInTheDocument();
  });

  it('plano comum não mostra profissionais incluídos nem "pela clínica"', async () => {
    h.planos = [plano({ profissionais_inclusos: 10, preco_profissional_extra: 5 }), clinica()];
    abrir();
    const comum = (await screen.findByText('Essencial')).closest('article') as HTMLElement;
    expect(within(comum).queryByTestId('inclusos-do-plano')).toBeNull();
    expect(limpo(comum.textContent)).not.toContain('pela clínica');
  });

  it('sem número definido no plano, não inventa quantidade nem valor', async () => {
    h.planos = [clinica({ profissionais_inclusos: null, preco_profissional_extra: null })];
    abrir();
    expect(await screen.findByText(/A clínica paga um valor fixo de/)).toBeInTheDocument();
    expect(screen.queryByTestId('inclusos-do-plano')).toBeNull();
    expect(limpo(screen.getByText(/A clínica paga um valor fixo de/).textContent)).toContain('que inclui um número de profissionais. Cada profissional a mais é cobrado à parte.');
  });

  it('sem o plano Clínica cadastrado, a resposta não inventa valor', async () => {
    h.planos = [plano({})];
    abrir();
    const resposta = await screen.findByText(/A clínica paga um valor fixo por mês/);
    expect(limpo(resposta.textContent)).not.toMatch(/R\$/);
  });
});
