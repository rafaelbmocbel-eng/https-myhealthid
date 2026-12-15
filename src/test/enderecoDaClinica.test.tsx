import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { criarBancoFalso, type BancoFalso } from './helpers/bancoFalso';

const h = vi.hoisted(() => ({
  banco: null as unknown as BancoFalso,
  equipe: null as unknown,
  userId: 'u-admin',
  toast: vi.fn(),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (t: string) => h.banco.from(t),
    rpc: (nome: string, args?: Record<string, unknown>) => (nome === 'minha_clinica_equipe' ? Promise.resolve({ data: h.equipe, error: null }) : h.banco.rpc(nome, args)),
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: h.userId }, authReady: true }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/components/planos/PlanoGate', () => ({ PlanoGate: ({ children }: { children: ReactNode }) => <>{children}</> }));

import MinhaClinica from '@/pages/MinhaClinica';

const membros = [
  { id: 'm-admin', user_id: 'u-admin', papel: 'dono', status: 'ativo', perfil: 'fisioterapeuta', nome: 'Rafael Admin', email: 'admin@teste.invalid' },
  { id: 'm-b', user_id: 'u-b', papel: 'profissional', status: 'ativo', perfil: 'nutricionista', nome: 'Beatriz', email: 'b@teste.invalid' },
];
const equipe = (souDono: boolean) => ({ clinica: { id: 'c1', nome: 'Clínica Teste', ativa: true, limite: 20, sou_dono: souDono }, membros, convites: [] });

const abrir = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter><MinhaClinica /></MemoryRouter></QueryClientProvider>);
};
const cartao = () => screen.findByTestId('endereco-da-clinica');
const escritas = () => h.banco.escritas().filter((o) => o.tabela === 'clinicas' && o.tipo === 'update');

beforeEach(() => {
  h.toast.mockReset();
  h.userId = 'u-admin';
  h.equipe = equipe(true);
  h.banco = criarBancoFalso({
    clinicas: [{ id: 'c1', nome: 'Clínica Teste', endereco: 'Rua A, 100 - Centro' }],
    clinica_locais: [{ id: 'l1', clinica_id: 'c1', nome: 'Pilates', endereco: null, ativo: true }],
    clinica_membro_locais: [],
  });
});
afterEach(() => cleanup());

describe('Minha Clínica: endereço único da clínica', () => {
  it('o administrador vê o endereço atual, a explicação dos setores, e o botão só liga quando ele muda', async () => {
    abrir();
    const c = within(await cartao());
    const campo = await c.findByLabelText('Endereço da clínica');
    await waitFor(() => expect(campo).toHaveValue('Rua A, 100 - Centro'));
    expect(c.getByText(/Toda a agenda da clínica acontece neste endereço/)).toBeInTheDocument();
    expect(c.getByText(/musculação, pilates, hidroterapia, consultórios/)).toBeInTheDocument();
    expect(campo).toHaveAttribute('maxlength', '200');
    expect(c.getByRole('button', { name: 'Salvar endereço' })).toBeDisabled();
    fireEvent.change(campo, { target: { value: 'Rua A, 100 - Centro ' } });
    expect(c.getByRole('button', { name: 'Salvar endereço' })).toBeDisabled();
    fireEvent.change(campo, { target: { value: 'Av. Nova, 300' } });
    expect(c.getByRole('button', { name: 'Salvar endereço' })).toBeEnabled();
  });

  it('salva o endereço sem espaços nas pontas, só na clínica dele, e avisa', async () => {
    abrir();
    const c = within(await cartao());
    const campo = await c.findByLabelText('Endereço da clínica');
    await waitFor(() => expect(campo).toHaveValue('Rua A, 100 - Centro'));
    fireEvent.change(campo, { target: { value: '  Av. Nova, 300  ' } });
    fireEvent.click(c.getByRole('button', { name: 'Salvar endereço' }));
    await waitFor(() => expect(escritas()).toHaveLength(1));
    expect(escritas()[0].payload).toEqual({ endereco: 'Av. Nova, 300' });
    expect(escritas()[0].filtros).toContainEqual(['eq', 'id', 'c1']);
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Endereço salvo' }));
    await waitFor(() => expect(c.getByLabelText('Endereço da clínica')).toHaveValue('Av. Nova, 300'));
    expect(c.getByRole('button', { name: 'Salvar endereço' })).toBeDisabled();
  });

  it('endereço apagado é gravado como nulo', async () => {
    abrir();
    const c = within(await cartao());
    const campo = await c.findByLabelText('Endereço da clínica');
    await waitFor(() => expect(campo).toHaveValue('Rua A, 100 - Centro'));
    fireEvent.change(campo, { target: { value: '   ' } });
    fireEvent.click(c.getByRole('button', { name: 'Salvar endereço' }));
    await waitFor(() => expect(escritas()).toHaveLength(1));
    expect(escritas()[0].payload).toEqual({ endereco: null });
  });

  it('endereço grande demais mostra o aviso em português', async () => {
    h.banco.falharEscritaQuando((op) => op.tabela === 'clinicas' && op.tipo === 'update', 'new row violates check constraint "clinicas_endereco_tamanho"', '23514');
    abrir();
    const c = within(await cartao());
    const campo = await c.findByLabelText('Endereço da clínica');
    await waitFor(() => expect(campo).toHaveValue('Rua A, 100 - Centro'));
    fireEvent.change(campo, { target: { value: 'Outro' } });
    fireEvent.click(c.getByRole('button', { name: 'Salvar endereço' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Não foi possível salvar o endereço', description: 'O endereço pode ter até 200 letras.', variant: 'destructive' }));
    expect(campo).toHaveValue('Outro');
  });

  it('falta de permissão mostra o aviso em português, sem mensagem técnica', async () => {
    h.banco.falharEscritaQuando((op) => op.tabela === 'clinicas' && op.tipo === 'update', 'permission denied', '42501');
    abrir();
    const c = within(await cartao());
    const campo = await c.findByLabelText('Endereço da clínica');
    await waitFor(() => expect(campo).toHaveValue('Rua A, 100 - Centro'));
    fireEvent.change(campo, { target: { value: 'Outro' } });
    fireEvent.click(c.getByRole('button', { name: 'Salvar endereço' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Não foi possível salvar o endereço', description: 'Só o administrador da clínica pode fazer isso.', variant: 'destructive' }));
  });

  it('quem não é o administrador só lê: sem campo e sem botão', async () => {
    h.userId = 'u-b';
    h.equipe = equipe(false);
    abrir();
    const c = within(await cartao());
    expect(await c.findByText('Rua A, 100 - Centro')).toBeInTheDocument();
    expect(c.queryByLabelText('Endereço da clínica')).toBeNull();
    expect(c.queryByRole('button', { name: 'Salvar endereço' })).toBeNull();
  });

  it('sem endereço cadastrado, a equipe vê que o administrador ainda não cadastrou', async () => {
    h.banco = criarBancoFalso({ clinicas: [{ id: 'c1', nome: 'Clínica Teste', endereco: null }], clinica_locais: [], clinica_membro_locais: [] });
    h.userId = 'u-b';
    h.equipe = equipe(false);
    abrir();
    expect(await within(await cartao()).findByText('O administrador ainda não cadastrou o endereço da clínica.')).toBeInTheDocument();
  });

  it('a tela mostra o endereço da clínica e, logo depois, os setores', async () => {
    abrir();
    const endereco = await cartao();
    const setores = await screen.findByTestId('locais-da-clinica');
    expect(endereco.compareDocumentPosition(setores) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(setores).getByRole('heading', { name: /Setores da clínica/ })).toBeInTheDocument();
    expect(within(setores).getByText('Pilates')).toBeInTheDocument();
  });
});
