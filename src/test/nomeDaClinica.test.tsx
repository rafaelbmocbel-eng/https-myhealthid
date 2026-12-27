import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { criarBancoFalso, type BancoFalso } from './helpers/bancoFalso';
import { normalizarNomeDaClinica } from '@/hooks/useNomeDaClinica';

type Equipe = { clinica: { id: string; nome: string; ativa: boolean; limite: number; sou_dono: boolean }; membros: unknown[]; convites: unknown[] } | null;

const h = vi.hoisted(() => ({
  banco: null as unknown as BancoFalso,
  equipe: null as unknown as Equipe,
  userId: 'u-admin',
  toast: vi.fn(),
  leituras: 0,
}));

// O servidor devolve o nome que está no banco: depois de salvar, quem recarrega a equipe recebe o nome novo.
const lerEquipe = async () => {
  h.leituras += 1;
  if (!h.equipe) return { data: null, error: null };
  const nome = h.banco.tabelas.clinicas?.find((l) => l.id === 'c1')?.nome as string | undefined;
  return { data: { ...h.equipe, clinica: { ...h.equipe.clinica, nome: nome ?? h.equipe.clinica.nome } }, error: null };
};
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (t: string) => h.banco.from(t),
    rpc: (nome: string, args?: Record<string, unknown>) => (nome === 'minha_clinica_equipe' ? lerEquipe() : h.banco.rpc(nome, args)),
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: h.userId }, authReady: true }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/components/planos/PlanoGate', () => ({ PlanoGate: ({ children }: { children: ReactNode }) => <>{children}</> }));

import MinhaClinica from '@/pages/MinhaClinica';

const membros = [
  { id: 'm-admin', user_id: 'u-admin', papel: 'dono', status: 'ativo', perfil: 'fisioterapeuta', nome: 'Admin Teste', email: 'admin@teste.invalid' },
  { id: 'm-b', user_id: 'u-b', papel: 'profissional', status: 'ativo', perfil: 'nutricionista', nome: 'Beatriz', email: 'b@teste.invalid' },
];
const equipe = (souDono: boolean): Equipe => ({ clinica: { id: 'c1', nome: 'Clínica Teste', ativa: true, limite: 20, sou_dono: souDono }, membros, convites: [] });

const abrir = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter><MinhaClinica /></MemoryRouter></QueryClientProvider>);
};
const cartao = () => screen.findByTestId('nome-da-clinica');
const escritas = () => h.banco.escritas().filter((o) => o.tabela === 'clinicas' && o.tipo === 'update');

beforeEach(() => {
  h.toast.mockReset();
  h.leituras = 0;
  h.userId = 'u-admin';
  h.equipe = equipe(true);
  h.banco = criarBancoFalso({
    clinicas: [{ id: 'c1', nome: 'Clínica Teste', endereco: 'Rua A, 100 - Centro' }],
    clinica_locais: [],
    clinica_membro_locais: [],
  });
});
afterEach(() => cleanup());

describe('Minha Clínica: o administrador muda o nome da clínica', () => {
  it('mostra o nome atual, aceita até 80 letras e o botão só liga quando o nome muda de verdade', async () => {
    abrir();
    const c = within(await cartao());
    const campo = c.getByLabelText('Nome da clínica');
    expect(campo).toHaveValue('Clínica Teste');
    expect(campo).toHaveAttribute('maxlength', '80');
    expect(c.getByRole('button', { name: 'Salvar nome' })).toBeDisabled();
    fireEvent.change(campo, { target: { value: '  Clínica   Teste ' } });
    expect(c.getByRole('button', { name: 'Salvar nome' })).toBeDisabled();
    fireEvent.change(campo, { target: { value: '   ' } });
    expect(c.getByRole('button', { name: 'Salvar nome' })).toBeDisabled();
    fireEvent.change(campo, { target: { value: 'Clínica Nova' } });
    expect(c.getByRole('button', { name: 'Salvar nome' })).toBeEnabled();
  });

  it('salva sem espaços sobrando, só na clínica dele, avisa e o topo da página já mostra o nome novo', async () => {
    abrir();
    const c = within(await cartao());
    const campo = c.getByLabelText('Nome da clínica');
    fireEvent.change(campo, { target: { value: '  Clínica   Nova  ' } });
    fireEvent.click(c.getByRole('button', { name: 'Salvar nome' }));
    await waitFor(() => expect(escritas()).toHaveLength(1));
    expect(escritas()[0].payload).toEqual({ nome: 'Clínica Nova' });
    expect(escritas()[0].filtros).toContainEqual(['eq', 'id', 'c1']);
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Nome da clínica salvo' }));
    await waitFor(() => expect(h.leituras).toBeGreaterThan(1));
    expect(await screen.findByText('Clínica Nova')).toBeInTheDocument();
    expect(screen.queryByText('Clínica Teste')).toBeNull();
    await waitFor(() => expect(c.getByLabelText('Nome da clínica')).toHaveValue('Clínica Nova'));
    expect(c.getByRole('button', { name: 'Salvar nome' })).toBeDisabled();
  });

  it('o Enter no campo também salva', async () => {
    abrir();
    const c = within(await cartao());
    const campo = c.getByLabelText('Nome da clínica');
    fireEvent.change(campo, { target: { value: 'Clínica do Enter' } });
    fireEvent.submit(campo.closest('form') as HTMLFormElement);
    await waitFor(() => expect(escritas()).toHaveLength(1));
    expect(escritas()[0].payload).toEqual({ nome: 'Clínica do Enter' });
  });

  it('nome em branco não chega ao banco, nem pelo Enter', async () => {
    abrir();
    const c = within(await cartao());
    const campo = c.getByLabelText('Nome da clínica');
    fireEvent.change(campo, { target: { value: '   ' } });
    fireEvent.submit(campo.closest('form') as HTMLFormElement);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(escritas()).toHaveLength(0);
    expect(h.toast).not.toHaveBeenCalled();
  });

  it('dois envios seguidos, enquanto o primeiro ainda grava, gravam uma vez só', async () => {
    let soltar!: () => void;
    const segurar = new Promise<void>((resolve) => { soltar = resolve; });
    h.banco.antesDeEscrever(() => segurar);
    abrir();
    const c = within(await cartao());
    const campo = c.getByLabelText('Nome da clínica');
    const formulario = campo.closest('form') as HTMLFormElement;
    fireEvent.change(campo, { target: { value: 'Clínica Nova' } });
    fireEvent.submit(formulario);
    await waitFor(() => expect(c.getByRole('button')).toBeDisabled());
    fireEvent.submit(formulario);
    soltar();
    await waitFor(() => expect(escritas()).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(escritas()).toHaveLength(1);
  });

  it('nome grande demais mostra o aviso em português e deixa o que foi digitado', async () => {
    h.banco.falharEscritaQuando((op) => op.tabela === 'clinicas' && op.tipo === 'update', 'new row violates check constraint "clinicas_nome_tamanho"', '23514');
    abrir();
    const c = within(await cartao());
    const campo = c.getByLabelText('Nome da clínica');
    fireEvent.change(campo, { target: { value: 'Outro nome' } });
    fireEvent.click(c.getByRole('button', { name: 'Salvar nome' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Não foi possível salvar o nome', description: 'O nome precisa ter de 1 a 80 letras.', variant: 'destructive' }));
    expect(campo).toHaveValue('Outro nome');
    expect(screen.queryByText('Outro nome')).toBeNull();
  });

  it('se o banco não alterar nenhuma linha (não é o administrador), avisa em português', async () => {
    h.banco = criarBancoFalso({ clinicas: [], clinica_locais: [], clinica_membro_locais: [] });
    abrir();
    const c = within(await cartao());
    fireEvent.change(c.getByLabelText('Nome da clínica'), { target: { value: 'Outro nome' } });
    fireEvent.click(c.getByRole('button', { name: 'Salvar nome' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Não foi possível salvar o nome', description: 'Só o administrador da clínica pode mudar o nome.', variant: 'destructive' }));
  });

  it('quem não é o administrador vê o nome no topo, sem campo e sem botão', async () => {
    h.userId = 'u-b';
    h.equipe = equipe(false);
    abrir();
    expect(await screen.findByText('Clínica Teste')).toBeInTheDocument();
    await screen.findByTestId('endereco-da-clinica');
    expect(screen.queryByTestId('nome-da-clinica')).toBeNull();
    expect(screen.queryByLabelText('Nome da clínica')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Salvar nome' })).toBeNull();
  });

  it('o cartão fica logo abaixo do topo da clínica e antes do endereço', async () => {
    abrir();
    const nome = await cartao();
    const endereco = await screen.findByTestId('endereco-da-clinica');
    expect(nome.compareDocumentPosition(endereco) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('Você é o administrador', { exact: false }).compareDocumentPosition(nome) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('explica onde o nome aparece e que o nome dos PDFs é outro', async () => {
    abrir();
    const c = within(await cartao());
    expect(c.getByText(/A equipe vê este nome em Minha Clínica e no convite que você envia/)).toBeInTheDocument();
    expect(c.getByText(/O nome que sai nos PDFs é outro: fica em Configurações, na aba Clínica, em Razão social/)).toBeInTheDocument();
  });
});

describe('Minha Clínica: criar a clínica', () => {
  it('o campo do nome aceita até 80 letras, como a regra do banco', async () => {
    h.equipe = null;
    abrir();
    expect(await screen.findByPlaceholderText('Nome da clínica')).toHaveAttribute('maxlength', '80');
  });
});

describe('normalizarNomeDaClinica', () => {
  it('tira espaços das pontas e junta os repetidos no meio', () => {
    expect(normalizarNomeDaClinica('  Clínica   do   Sol ')).toBe('Clínica do Sol');
    expect(normalizarNomeDaClinica('   ')).toBe('');
  });
});
