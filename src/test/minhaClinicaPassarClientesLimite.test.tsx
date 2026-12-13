import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { criarBancoFalso, type BancoFalso } from './helpers/bancoFalso';

// O limite real é 1000 clientes por vez (conferido em clinicaPassarClientes.test.ts). Aqui ele vira 3 só para provar,
// sem desenhar mil linhas, o comportamento na borda: 3 passa, 4 trava.
vi.mock('@/lib/clinica/passarClientes', async (original) => ({ ...(await original<typeof import('@/lib/clinica/passarClientes')>()), LIMITE_POR_VEZ: 3 }));

const h = vi.hoisted(() => ({
  banco: null as unknown as BancoFalso,
  chamadas: [] as Array<{ nome: string; args: Record<string, unknown> | undefined }>,
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (t: string) => h.banco.from(t),
    rpc: (nome: string, args?: Record<string, unknown>) => {
      h.chamadas.push({ nome, args });
      if (nome === 'minha_clinica_equipe') {
        return Promise.resolve({
          data: {
            clinica: { id: 'c1', nome: 'Clínica Teste', ativa: true, limite: 20, sou_dono: true, vagas_em_uso: 3, vagas_reservadas: 0, plano_ativo: true, dono_atende: true },
            membros: [
              { id: 'm-admin', user_id: 'u-admin', papel: 'dono', status: 'ativo', perfil: null, nome: 'Rafael Admin', email: null },
              { id: 'm-b', user_id: 'u-b', papel: 'profissional', status: 'ativo', perfil: null, nome: 'Beatriz', email: null },
              { id: 'm-c', user_id: 'u-c', papel: 'profissional', status: 'ativo', perfil: null, nome: 'Carlos', email: null },
            ],
            convites: [],
          },
          error: null,
        });
      }
      if (nome === 'clinica_carga_da_equipe') return Promise.resolve({ data: [{ user_id: 'u-b', clientes: 5, consultas_futuras: 0 }], error: null });
      if (nome === 'clinica_clientes_do_profissional') {
        const lista = Array.from({ length: 5 }, (_, i) => ({ id: `p${i}`, nome: 'CLIENTE', sobrenome: String(i), telefone: null, ativo: true, consultas_futuras: 0 }));
        return Promise.resolve({ data: lista, error: null });
      }
      return Promise.resolve({ data: { clientes: 3, consultas: 0 }, error: null });
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-admin' }, authReady: true }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/components/planos/PlanoGate', () => ({ PlanoGate: ({ children }: { children: ReactNode }) => <>{children}</> }));

import MinhaClinica from '@/pages/MinhaClinica';

const escolher = async (rotulo: string, opcao: string | RegExp) => {
  fireEvent.keyDown(await screen.findByRole('combobox', { name: rotulo }), { key: 'ArrowDown' });
  fireEvent.click(await screen.findByRole('option', { name: opcao }));
};
const botaoPassar = () => screen.getByRole('button', { name: 'Passar clientes' });

beforeEach(async () => {
  Object.assign(Element.prototype, { hasPointerCapture: () => false, setPointerCapture: () => {}, releasePointerCapture: () => {}, scrollIntoView: () => {} });
  h.chamadas = [];
  h.banco = criarBancoFalso({ clinica_locais: [], clinica_membro_locais: [] });
  h.banco.falharEscritaQuando(() => false);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><MemoryRouter><MinhaClinica /></MemoryRouter></QueryClientProvider>);
  await screen.findByTestId('passar-clientes');
  await escolher('Passar de', /^Beatriz/);
  await escolher('Para', 'Carlos');
  fireEvent.click(screen.getByRole('button', { name: 'Escolher clientes' }));
  await screen.findByRole('checkbox', { name: 'CLIENTE 0' });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('Passar clientes: limite de clientes escolhidos de uma vez', () => {
  it('no limite exato, passa; um a mais, avisa e trava o botão', async () => {
    ['CLIENTE 0', 'CLIENTE 1', 'CLIENTE 2'].forEach((nome) => fireEvent.click(screen.getByRole('checkbox', { name: nome })));
    expect(screen.queryByTestId('aviso-limite')).toBeNull();
    expect(botaoPassar()).toBeEnabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'CLIENTE 3' }));
    expect(screen.getByTestId('aviso-limite')).toHaveTextContent('Escolha até 3 clientes por vez. Para passar todos, use "Todos os clientes".');
    expect(botaoPassar()).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'CLIENTE 3' }));
    expect(screen.queryByTestId('aviso-limite')).toBeNull();
    expect(botaoPassar()).toBeEnabled();
  });

  it('"Marcar os da lista" passando do limite também trava; "Todos os clientes" libera', async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Marcar os da lista' }));
    expect(screen.getByTestId('resumo-da-passagem')).toHaveTextContent('Vão passar 5 clientes');
    expect(botaoPassar()).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Todos os clientes' }));
    expect(screen.queryByTestId('aviso-limite')).toBeNull();
    expect(botaoPassar()).toBeEnabled();
  });

  it('com a escolha acima do limite, nada é enviado ao servidor', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Marcar os da lista' }));
    fireEvent.click(botaoPassar());
    expect(window.confirm).not.toHaveBeenCalled();
    await waitFor(() => expect(h.chamadas.filter((c) => c.nome === 'clinica_passar_clientes')).toHaveLength(0));
  });
});
