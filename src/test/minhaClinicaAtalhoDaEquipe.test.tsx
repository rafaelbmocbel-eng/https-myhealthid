import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { criarBancoFalso, type BancoFalso } from './helpers/bancoFalso';

const h = vi.hoisted(() => ({
  banco: null as unknown as BancoFalso,
  equipe: null as unknown,
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (t: string) => h.banco.from(t),
    rpc: (nome: string) => Promise.resolve({ data: nome === 'minha_clinica_equipe' ? h.equipe : null, error: null }),
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-admin' }, authReady: true }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/components/planos/PlanoGate', () => ({ PlanoGate: ({ children }: { children: ReactNode }) => <>{children}</> }));

import MinhaClinica from '@/pages/MinhaClinica';

const membros = [
  { id: 'm-admin', user_id: 'u-admin', papel: 'dono', status: 'ativo', perfil: 'fisioterapeuta', nome: 'Rafael Admin', email: 'admin@teste.invalid' },
  { id: 'm-b', user_id: 'u-b', papel: 'profissional', status: 'ativo', perfil: 'nutricionista', nome: 'Beatriz', email: 'b@teste.invalid' },
];
const equipe = (clinica: Record<string, unknown>) => ({
  clinica: { id: 'c1', nome: 'Clínica Teste', ativa: true, limite: 20, sou_dono: true, vagas_em_uso: 2, vagas_reservadas: 0, plano_ativo: true, dono_atende: true, ...clinica },
  membros,
  convites: [],
});
const abrir = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter><MinhaClinica /></MemoryRouter></QueryClientProvider>);
};

beforeEach(() => {
  Object.assign(Element.prototype, { hasPointerCapture: () => false, setPointerCapture: () => {}, releasePointerCapture: () => {}, scrollIntoView: () => {} });
  h.equipe = equipe({});
  h.banco = criarBancoFalso({ clinica_locais: [], clinica_membro_locais: [] });
  h.banco.falharEscritaQuando(() => false);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('Minha Clínica: atalho para acompanhar a equipe', () => {
  it('o administrador vê o atalho e ele leva à tela da equipe', async () => {
    abrir();
    const atalho = await screen.findByTestId('atalho-equipe-da-clinica');
    expect(atalho).toHaveTextContent('Acompanhar a equipe');
    expect(atalho).toHaveTextContent('Consultas, clientes novos, avaliações, recebido e combinado de pagamento de cada pessoa.');
    expect(screen.getByRole('link', { name: 'Abrir a equipe' })).toHaveAttribute('href', '/equipe-da-clinica');
  });

  it('o administrador que não atende também vê o atalho: ele cuida da equipe', async () => {
    h.equipe = equipe({ dono_atende: false });
    abrir();
    expect(await screen.findByTestId('atalho-equipe-da-clinica')).toBeInTheDocument();
  });

  it('quem não é o administrador da clínica não vê o atalho', async () => {
    h.equipe = equipe({ sou_dono: false });
    abrir();
    await screen.findByText('Clínica Teste');
    expect(screen.queryByTestId('atalho-equipe-da-clinica')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Abrir a equipe' })).not.toBeInTheDocument();
  });
});
