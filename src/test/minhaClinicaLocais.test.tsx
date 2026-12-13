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
  { id: 'm-d', user_id: 'u-d', papel: 'recepcao', status: 'ativo', perfil: null, nome: 'Dani Recepção', email: 'd@teste.invalid' },
];
const equipe = (souDono: boolean) => ({ clinica: { id: 'c1', nome: 'Clínica Teste', ativa: true, limite: 20, sou_dono: souDono }, membros, convites: [] });

const abrir = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter><MinhaClinica /></MemoryRouter></QueryClientProvider>);
};
const listaDeLocais = () => screen.findByTestId('locais-da-clinica');
const escritas = (tabela: string, tipo: string) => h.banco.escritas().filter((o) => o.tabela === tabela && o.tipo === tipo);

beforeEach(() => {
  h.toast.mockReset();
  h.userId = 'u-admin';
  h.equipe = equipe(true);
  h.banco = criarBancoFalso({
    clinica_locais: [
      { id: 'l1', clinica_id: 'c1', nome: 'Centro', endereco: 'Rua A, 100', ativo: true },
      { id: 'l2', clinica_id: 'c1', nome: 'Zona Sul', endereco: null, ativo: true },
    ],
    clinica_membro_locais: [{ membro_id: 'm-b', local_id: 'l2', clinica_id: 'c1' }],
  });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('Minha Clínica: o administrador cuida dos locais', () => {
  it('o login do dono aparece como Administrador, e só ele', async () => {
    abrir();
    expect(await screen.findByText(/Você é o administrador/)).toBeInTheDocument();
    expect(screen.getAllByText('Administrador').length).toBeGreaterThan(0);
    expect(screen.queryByText('Dono')).toBeNull();
  });

  it('lista os locais com endereço e deixa cadastrar um novo', async () => {
    abrir();
    expect(await within(await listaDeLocais()).findByText('Centro')).toBeInTheDocument();
    expect(screen.getByText('Rua A, 100')).toBeInTheDocument();
    const botao = screen.getByRole('button', { name: /Adicionar local/ });
    expect(botao).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Nome do novo local'), { target: { value: '  Zona Norte ' } });
    fireEvent.change(screen.getByLabelText('Endereço do novo local'), { target: { value: 'Av. B, 200' } });
    fireEvent.click(botao);
    await waitFor(() => expect(escritas('clinica_locais', 'insert')).toHaveLength(1));
    expect(escritas('clinica_locais', 'insert')[0].payload).toEqual({ clinica_id: 'c1', nome: 'Zona Norte', endereco: 'Av. B, 200' });
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Local adicionado' }));
    expect(screen.getByLabelText('Nome do novo local')).toHaveValue('');
  });

  it('endereço em branco é gravado como nulo', async () => {
    abrir();
    await within(await listaDeLocais()).findByText('Centro');
    fireEvent.change(screen.getByLabelText('Nome do novo local'), { target: { value: 'Barra' } });
    fireEvent.click(screen.getByRole('button', { name: /Adicionar local/ }));
    await waitFor(() => expect(escritas('clinica_locais', 'insert')).toHaveLength(1));
    expect(escritas('clinica_locais', 'insert')[0].payload).toEqual({ clinica_id: 'c1', nome: 'Barra', endereco: null });
  });

  it('nome repetido mostra o aviso em português, sem mensagem técnica', async () => {
    h.banco.falharEscritaQuando((op) => op.tabela === 'clinica_locais' && op.tipo === 'insert', 'duplicate key value violates unique constraint', '23505');
    abrir();
    await within(await listaDeLocais()).findByText('Centro');
    fireEvent.change(screen.getByLabelText('Nome do novo local'), { target: { value: 'Centro' } });
    fireEvent.click(screen.getByRole('button', { name: /Adicionar local/ }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Não foi possível adicionar o local', description: 'Já existe um local com esse nome.', variant: 'destructive' }));
  });

  it('falta de permissão no banco mostra o aviso em português, sem mensagem técnica', async () => {
    h.banco.falharEscritaQuando((op) => op.tabela === 'clinica_locais' && op.tipo === 'insert', 'new row violates row-level security policy', '42501');
    abrir();
    await within(await listaDeLocais()).findByText('Centro');
    fireEvent.change(screen.getByLabelText('Nome do novo local'), { target: { value: 'Zona Norte' } });
    fireEvent.click(screen.getByRole('button', { name: /Adicionar local/ }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Não foi possível adicionar o local', description: 'Só o administrador da clínica pode fazer isso.', variant: 'destructive' }));
  });

  it('desativa e reativa um local', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Desativar Centro' }));
    await waitFor(() => expect(escritas('clinica_locais', 'update')).toHaveLength(1));
    expect(escritas('clinica_locais', 'update')[0].payload).toEqual({ ativo: false });
    expect(escritas('clinica_locais', 'update')[0].filtros).toContainEqual(['eq', 'id', 'l1']);
    expect(await screen.findByRole('button', { name: 'Reativar Centro' })).toBeInTheDocument();
    expect(screen.getByText('Desativado')).toBeInTheDocument();
  });

  it('apaga um local só depois de confirmar', async () => {
    abrir();
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    fireEvent.click(await screen.findByRole('button', { name: 'Apagar Centro' }));
    expect(escritas('clinica_locais', 'delete')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Apagar Centro' }));
    await waitFor(() => expect(escritas('clinica_locais', 'delete')).toHaveLength(1));
    expect(escritas('clinica_locais', 'delete')[0].filtros).toContainEqual(['eq', 'id', 'l1']);
  });
});

describe('Minha Clínica: onde cada profissional atende', () => {
  it('liga e desliga um profissional a um local; a recepção não entra nessa lista', async () => {
    abrir();
    const card = await screen.findByTestId('locais-por-profissional');
    expect(within(card).getByText('Rafael Admin (você)')).toBeInTheDocument();
    expect(within(card).getByText('Beatriz')).toBeInTheDocument();
    expect(within(card).queryByText('Dani Recepção')).toBeNull();

    expect(screen.getByRole('button', { name: 'Beatriz atende em Zona Sul' })).toHaveAttribute('aria-pressed', 'true');
    const centro = screen.getByRole('button', { name: 'Beatriz atende em Centro' });
    expect(centro).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(centro);
    await waitFor(() => expect(escritas('clinica_membro_locais', 'insert')).toHaveLength(1));
    expect(escritas('clinica_membro_locais', 'insert')[0].payload).toEqual({ membro_id: 'm-b', local_id: 'l1', clinica_id: 'c1' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Beatriz atende em Centro' })).toHaveAttribute('aria-pressed', 'true'));

    fireEvent.click(screen.getByRole('button', { name: 'Beatriz atende em Zona Sul' }));
    await waitFor(() => expect(escritas('clinica_membro_locais', 'delete')).toHaveLength(1));
    expect(escritas('clinica_membro_locais', 'delete')[0].filtros).toEqual(expect.arrayContaining([['eq', 'membro_id', 'm-b'], ['eq', 'local_id', 'l2']]));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Beatriz atende em Zona Sul' })).toHaveAttribute('aria-pressed', 'false'));
  });

  it('o administrador também pode se ligar aos locais, porque também atende', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Rafael Admin atende em Centro' }));
    await waitFor(() => expect(escritas('clinica_membro_locais', 'insert')).toHaveLength(1));
    expect(escritas('clinica_membro_locais', 'insert')[0].payload).toEqual({ membro_id: 'm-admin', local_id: 'l1', clinica_id: 'c1' });
  });

  it('local desativado não aparece para ligar profissionais', async () => {
    h.banco.tabelas.clinica_locais[1].ativo = false;
    abrir();
    await screen.findByTestId('locais-por-profissional');
    expect(screen.queryByRole('button', { name: 'Beatriz atende em Zona Sul' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Beatriz atende em Centro' })).toBeInTheDocument();
  });
});

describe('Minha Clínica: quem não é o administrador só olha', () => {
  it('o profissional vê os locais, mas não tem como cadastrar, desativar, apagar nem ligar ninguém', async () => {
    h.userId = 'u-b';
    h.equipe = equipe(false);
    abrir();
    expect(await within(await listaDeLocais()).findByText('Centro')).toBeInTheDocument();
    expect(screen.getByText(/Você é membro/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Adicionar local/ })).toBeNull();
    expect(screen.queryByLabelText('Nome do novo local')).toBeNull();
    expect(screen.queryByRole('button', { name: /Desativar/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Apagar/ })).toBeNull();
    expect(screen.queryByTestId('locais-por-profissional')).toBeNull();
    expect(screen.queryByText('Convidar profissional')).toBeNull();
  });
});
