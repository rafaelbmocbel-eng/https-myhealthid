import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const h = vi.hoisted(() => ({
  clinicas: [] as unknown[],
  rpc: vi.fn(),
  toast: vi.fn(),
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...a: unknown[]) => h.rpc(...a) } }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));

import ClinicasVagasCard from '@/components/admin/ClinicasVagasCard';

const clinica = (extra: Record<string, unknown> = {}) => ({
  id: 'c1', nome: 'Clínica Sol', ativa: true, criada_em: '2026-12-01T10:00:00Z', vagas: 2, em_uso: 2, reservadas: 0,
  plano_ativo: true, dono_nome: 'Rafael Admin', dono_email: 'admin@teste.invalid', ...extra,
});

const abrir = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><ClinicasVagasCard /></QueryClientProvider>);
};

beforeEach(() => {
  h.toast.mockReset();
  h.clinicas = [clinica(), clinica({ id: 'c2', nome: 'Clínica Mar', vagas: 5, em_uso: 3, reservadas: 1, plano_ativo: false, dono_nome: null, dono_email: 'mar@teste.invalid' })];
  h.rpc.mockReset();
  h.rpc.mockImplementation(async (nome: string) => (nome === 'admin_clinicas' ? { data: h.clinicas, error: null } : { data: null, error: null }));
});
afterEach(cleanup);

describe('Admin: clínicas e vagas de profissional', () => {
  it('lista cada clínica com administrador, vagas em uso, contratadas e situação do plano', async () => {
    abrir();
    const linhas = await screen.findAllByTestId('linha-clinica');
    expect(linhas).toHaveLength(2);
    expect(within(linhas[0]).getByText('Clínica Sol')).toBeInTheDocument();
    expect(within(linhas[0]).getByText(/Rafael Admin · admin@teste\.invalid/)).toBeInTheDocument();
    expect(within(linhas[0]).getByText('2 em uso · 2 contratadas')).toBeInTheDocument();
    expect(within(linhas[0]).getByText('Plano em dia')).toBeInTheDocument();
    expect(within(linhas[1]).getByText('3 em uso · 1 em convite · 5 contratadas')).toBeInTheDocument();
    expect(within(linhas[1]).getByText('Plano fora do dia')).toBeInTheDocument();
    expect(within(linhas[1]).getByText('Plano fora do dia').className).toContain('destructive');
    expect(within(linhas[0]).getByText('Plano em dia').className).not.toContain('destructive');
    expect(within(linhas[1]).getByText(/Administrador · mar@teste\.invalid/)).toBeInTheDocument();
  });

  it('sem clínicas, diz que ainda não há nenhuma', async () => {
    h.clinicas = [];
    abrir();
    expect(await screen.findByText('Nenhuma clínica criada ainda.')).toBeInTheDocument();
  });

  it('salva as vagas novas pela função do administrador do sistema e avisa', async () => {
    abrir();
    const campo = await screen.findByLabelText('Vagas contratadas de Clínica Sol');
    const botao = within(campo.closest('[data-testid="linha-clinica"]') as HTMLElement).getByRole('button', { name: 'Salvar vagas' });
    expect(botao).toBeDisabled();
    fireEvent.change(campo, { target: { value: '6' } });
    expect(botao).toBeEnabled();
    fireEvent.click(botao);
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('admin_definir_vagas_clinica', { p_clinica_id: 'c1', p_vagas: 6 }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Vagas atualizadas', description: 'Clínica Sol: 6 vagas de profissional.' }));
  });

  it.each(['0', '501', 'abc', '', '2,5', '2.5', '1e2', '-1'])('não deixa salvar a quantidade "%s"', async (texto) => {
    abrir();
    const campo = await screen.findByLabelText('Vagas contratadas de Clínica Sol');
    fireEvent.change(campo, { target: { value: texto } });
    const botao = within(campo.closest('[data-testid="linha-clinica"]') as HTMLElement).getByRole('button', { name: 'Salvar vagas' });
    expect(botao).toBeDisabled();
  });

  it('traduz o erro de reduzir abaixo do que está em uso', async () => {
    h.rpc.mockImplementation(async (nome: string) => (nome === 'admin_clinicas'
      ? { data: h.clinicas, error: null }
      : { data: null, error: new Error('vagas_menor_que_em_uso') }));
    abrir();
    const campo = await screen.findByLabelText('Vagas contratadas de Clínica Mar');
    fireEvent.change(campo, { target: { value: '2' } });
    fireEvent.click(within(campo.closest('[data-testid="linha-clinica"]') as HTMLElement).getByRole('button', { name: 'Salvar vagas' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({
      title: 'Não foi possível salvar as vagas',
      description: 'Há mais profissionais na clínica do que essa quantidade de vagas. Remova profissionais antes de reduzir.',
      variant: 'destructive',
    }));
  });

  it('se a lista não carregar, avisa em vez de ficar vazia', async () => {
    h.rpc.mockImplementation(async () => ({ data: null, error: new Error('so_o_administrador_do_sistema') }));
    abrir();
    expect(await screen.findByText('Não foi possível carregar as clínicas.')).toBeInTheDocument();
  });

  it('o painel de administração do sistema mostra o cartão', () => {
    const fonte = readFileSync('src/pages/Admin.tsx', 'utf-8');
    expect(fonte).toContain("import ClinicasVagasCard from '@/components/admin/ClinicasVagasCard';");
    expect(fonte).toContain('<ClinicasVagasCard />');
  });
});
