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
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-eu' }, authReady: true }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/components/planos/PlanoGate', () => ({ PlanoGate: ({ children }: { children: ReactNode }) => <>{children}</> }));

import MinhaClinica from '@/pages/MinhaClinica';
import { AVISO_AO_PROFISSIONAL } from '@/lib/equipeDaClinica/aviso';

// Palavra por palavra como o Rafael aprovou em 28/12/2026. Se este teste quebrar, o texto mudou: precisa do OK do Rafael.
const TEXTO_APROVADO =
  'Quem administra a clínica vê, de cada profissional, só números do trabalho: consultas, clientes novos, avaliações e valores. O conteúdo do prontuário não aparece.';

const membros = (meuPapel: string) => [
  { id: 'm-admin', user_id: 'u-admin', papel: 'dono', status: 'ativo', perfil: 'fisioterapeuta', nome: 'Rafael Admin', email: 'admin@teste.invalid' },
  { id: 'm-eu', user_id: 'u-eu', papel: meuPapel, status: 'ativo', perfil: 'nutricionista', nome: 'Beatriz', email: 'b@teste.invalid' },
];
const equipe = (clinica: Record<string, unknown>, meuPapel = 'profissional') => ({
  clinica: { id: 'c1', nome: 'Clínica Teste', ativa: true, limite: 20, sou_dono: false, vagas_em_uso: 2, vagas_reservadas: 0, plano_ativo: true, dono_atende: true, ...clinica },
  membros: membros(meuPapel),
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

describe('Minha Clínica: aviso ao profissional sobre o que quem administra vê', () => {
  it('quem não é o administrador lê o texto aprovado, sem mudar uma palavra', async () => {
    abrir();
    const aviso = await screen.findByTestId('aviso-ao-profissional');
    expect(aviso.textContent).toBe(TEXTO_APROVADO);
    expect(screen.getByRole('note', { name: 'Aviso ao profissional' })).toBe(aviso);
  });

  it.each(['profissional', 'recepcao'])('o aviso vale para quem entra como %s', async (papel) => {
    h.equipe = equipe({}, papel);
    abrir();
    expect((await screen.findByTestId('aviso-ao-profissional')).textContent).toBe(TEXTO_APROVADO);
  });

  it('o aviso fica logo abaixo do cabeçalho da clínica, antes de qualquer outro cartão', async () => {
    abrir();
    const aviso = await screen.findByTestId('aviso-ao-profissional');
    const cabecalho = screen.getByText('Clínica Teste').closest('[class*="p-4"]');
    expect(cabecalho).not.toBeNull();
    expect(cabecalho!.nextElementSibling).toBe(aviso);
  });

  it('o administrador não vê o aviso, atenda ou não', async () => {
    for (const atende of [true, false]) {
      h.equipe = equipe({ sou_dono: true, dono_atende: atende });
      const { unmount } = abrir();
      await screen.findByText('Você é o administrador', { exact: false });
      expect(screen.queryByTestId('aviso-ao-profissional')).not.toBeInTheDocument();
      expect(screen.queryByText(/só números do trabalho/)).not.toBeInTheDocument();
      unmount();
    }
  });

  it('quem ainda não tem clínica não vê o aviso', async () => {
    h.equipe = null;
    abrir();
    await screen.findByText('Crie sua clínica');
    expect(screen.queryByTestId('aviso-ao-profissional')).not.toBeInTheDocument();
  });
});

describe('Texto do aviso', () => {
  it('é exatamente o que o Rafael aprovou', () => {
    expect(AVISO_AO_PROFISSIONAL).toBe(TEXTO_APROVADO);
  });

  it('não diz que os dados são "para a clínica" (regra de LGPD do projeto)', () => {
    expect(AVISO_AO_PROFISSIONAL).not.toMatch(/para a cl[ií]nica/i);
  });
});
