import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { criarBancoFalso, type BancoFalso } from './helpers/bancoFalso';

const h = vi.hoisted(() => ({ banco: null as unknown as BancoFalso }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: (t: string) => h.banco.from(t), rpc: (n: string, a?: Record<string, unknown>) => h.banco.rpc(n, a) },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'prof-1' } }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import Aplicacoes from '@/pages/Aplicacoes';

function Local() {
  const l = useLocation();
  return <p data-testid="local">{`${l.pathname}${l.search}`}</p>;
}

function abrirAplicacoes() {
  h.banco = criarBancoFalso({ pacientes: [{ id: 'p-1', nome: 'Mateus', sobrenome: 'Souza', terapeuta_id: 'prof-1', ativo: true }] });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/aplicacoes']}><Aplicacoes /><Local /></MemoryRouter>
    </QueryClientProvider>,
  );
}
const local = () => screen.getByTestId('local').textContent;

afterEach(() => cleanup());

describe('Aplicações: a análise angular pede o paciente primeiro, como a dinamometria', () => {
  it('o azulejo não abre a ferramenta direto: pede o paciente e diz onde a avaliação fica guardada', () => {
    abrirAplicacoes();
    fireEvent.click(screen.getByRole('button', { name: /^Análise angular\./ }));
    expect(local()).toBe('/aplicacoes');
    expect(screen.getByText('Escolha o paciente da avaliação ou cadastre um cliente novo.')).toBeInTheDocument();
    expect(screen.getByText(/A avaliação fica guardada nos exames do paciente/)).toBeInTheDocument();
  });

  it('não tem o atalho "com paciente" do canto (a escolha do paciente já é o primeiro passo)', () => {
    abrirAplicacoes();
    expect(screen.queryByRole('button', { name: 'Análise angular com paciente' })).toBeNull();
  });

  it('escolher o paciente abre a análise já ligada a ele', async () => {
    abrirAplicacoes();
    fireEvent.click(screen.getByRole('button', { name: /^Análise angular\./ }));
    fireEvent.click(await screen.findByRole('button', { name: /Mateus Souza/ }));
    expect(local()).toBe('/analise-angular?paciente=p-1');
  });

  it('"Medir sem paciente" é a saída para quem só quer medir, sem guardar', () => {
    abrirAplicacoes();
    fireEvent.click(screen.getByRole('button', { name: /^Análise angular\./ }));
    fireEvent.click(screen.getByRole('button', { name: 'Medir sem paciente' }));
    expect(local()).toBe('/analise-angular');
  });

  it('as outras ferramentas continuam como eram: a dosagem abre direto e a escolha de paciente dela não tem a saída', () => {
    abrirAplicacoes();
    fireEvent.click(screen.getByRole('button', { name: /^Dosagem de eletrotermofototerapia\./ }));
    expect(local()).toBe('/dosagem');
    cleanup();
    abrirAplicacoes();
    fireEvent.click(screen.getByRole('button', { name: 'Dosagem com paciente' }));
    expect(within(document.body).queryByRole('button', { name: 'Medir sem paciente' })).toBeNull();
  });
});
