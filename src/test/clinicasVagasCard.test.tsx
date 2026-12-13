import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const h = vi.hoisted(() => ({
  clinicas: [] as unknown[],
  planos: [] as unknown[],
  rpc: vi.fn(),
  toast: vi.fn(),
  erros: {} as Record<string, string>,
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...a: unknown[]) => h.rpc(...a) } }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));

import ClinicasVagasCard from '@/components/admin/ClinicasVagasCard';

const clinica = (extra: Record<string, unknown> = {}) => ({
  id: 'c1', nome: 'Clínica Sol', ativa: true, criada_em: '2026-12-01T10:00:00Z', vagas: 15, incluidas: 15, extras: 0, em_uso: 9, reservadas: 0,
  plano_ativo: true, plano_nome: 'Clínica', plano_preco: 900, preco_extra: 40, dono_nome: 'Rafael Admin', dono_email: 'admin@teste.invalid', ...extra,
});
const planoClinica = (extra: Record<string, unknown> = {}) => ({ id: 'pl1', nome: 'Clínica', preco_mensal: 900, profissionais_inclusos: 15, preco_profissional_extra: 40, ...extra });
const limpo = (t: string | null | undefined) => (t ?? '').replace(/\s/g, ' ');

const abrir = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><ClinicasVagasCard /></QueryClientProvider>);
};
const linhaDe = (rotulo: string) => screen.getByLabelText(rotulo).closest('[data-testid="linha-clinica"]') as HTMLElement;

beforeEach(() => {
  h.toast.mockReset();
  h.erros = {};
  h.clinicas = [
    clinica(),
    clinica({ id: 'c2', nome: 'Clínica Mar', vagas: 18, extras: 3, em_uso: 17, reservadas: 1, plano_ativo: false, dono_nome: null, dono_email: 'mar@teste.invalid' }),
  ];
  h.planos = [planoClinica()];
  h.rpc.mockReset();
  h.rpc.mockImplementation(async (nome: string) => {
    if (h.erros[nome]) return { data: null, error: new Error(h.erros[nome]) };
    if (nome === 'admin_clinicas') return { data: h.clinicas, error: null };
    if (nome === 'admin_planos_clinica') return { data: h.planos, error: null };
    return { data: null, error: null };
  });
});
afterEach(cleanup);

describe('Admin: clínicas e vagas de profissional', () => {
  it('lista cada clínica com administrador, vagas, extras, situação do plano e a cobrança do mês', async () => {
    abrir();
    const linhas = await screen.findAllByTestId('linha-clinica');
    expect(linhas).toHaveLength(2);
    expect(within(linhas[0]).getByText('Clínica Sol')).toBeInTheDocument();
    expect(within(linhas[0]).getByText(/Rafael Admin · admin@teste\.invalid/)).toBeInTheDocument();
    expect(limpo(within(linhas[0]).getByText(/em uso/).textContent)).toBe('9 em uso · 15 contratadas (15 incluídas + 0 extras)');
    expect(within(linhas[0]).getByText('Plano em dia')).toBeInTheDocument();
    expect(limpo(within(linhas[0]).getByTestId('cobranca-clinica').textContent)).toBe('Cobrança mensal: R$ 900');
    expect(limpo(within(linhas[1]).getByText(/em uso/).textContent)).toBe('17 em uso · 1 em convite · 18 contratadas (15 incluídas + 3 extras)');
    expect(limpo(within(linhas[1]).getByTestId('cobranca-clinica').textContent)).toBe('Cobrança mensal: R$ 900 + 3 × R$ 40 = R$ 1.020');
    expect(within(linhas[1]).getByText('Plano fora do dia').className).toContain('destructive');
    expect(within(linhas[0]).getByText('Plano em dia').className).not.toContain('destructive');
    expect(within(linhas[1]).getByText(/Administrador · mar@teste\.invalid/)).toBeInTheDocument();
  });

  it('com uma vaga extra, escreve no singular', async () => {
    h.clinicas = [clinica({ vagas: 16, extras: 1 })];
    abrir();
    const linha = await screen.findByTestId('linha-clinica');
    expect(limpo(within(linha).getByText(/em uso/).textContent)).toBe('9 em uso · 16 contratadas (15 incluídas + 1 extra)');
    expect(limpo(within(linha).getByTestId('cobranca-clinica').textContent)).toBe('Cobrança mensal: R$ 900 + 1 × R$ 40 = R$ 940');
  });

  it('a cobrança mostra o que está contratado, não o que está sendo digitado no campo', async () => {
    abrir();
    const campo = await screen.findByLabelText('Vagas extras de Clínica Mar');
    fireEvent.change(campo, { target: { value: '9' } });
    expect(limpo(within(linhaDe('Vagas extras de Clínica Mar')).getByTestId('cobranca-clinica').textContent)).toBe('Cobrança mensal: R$ 900 + 3 × R$ 40 = R$ 1.020');
  });

  it('sem plano conhecido do administrador da clínica, não mostra cobrança', async () => {
    h.clinicas = [clinica({ plano_nome: null, plano_preco: null, preco_extra: null })];
    abrir();
    await screen.findByTestId('linha-clinica');
    expect(screen.queryByTestId('cobranca-clinica')).toBeNull();
  });

  it('sem clínicas, diz que ainda não há nenhuma', async () => {
    h.clinicas = [];
    abrir();
    expect(await screen.findByText('Nenhuma clínica criada ainda.')).toBeInTheDocument();
  });

  it('libera vagas extras: manda o total (incluídas + extras) pela função do administrador do sistema', async () => {
    abrir();
    const campo = await screen.findByLabelText('Vagas extras de Clínica Sol');
    const botao = within(linhaDe('Vagas extras de Clínica Sol')).getByRole('button', { name: 'Salvar vagas' });
    expect(botao).toBeDisabled();
    fireEvent.change(campo, { target: { value: '4' } });
    expect(botao).toBeEnabled();
    fireEvent.click(botao);
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('admin_definir_vagas_clinica', { p_clinica_id: 'c1', p_vagas: 19 }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Vagas atualizadas', description: 'Clínica Sol: 19 vagas de profissional (15 incluídas + 4 extras).' }));
  });

  it('reduzir os extras manda o total menor', async () => {
    abrir();
    const campo = await screen.findByLabelText('Vagas extras de Clínica Mar');
    fireEvent.change(campo, { target: { value: '1' } });
    fireEvent.click(within(linhaDe('Vagas extras de Clínica Mar')).getByRole('button', { name: 'Salvar vagas' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('admin_definir_vagas_clinica', { p_clinica_id: 'c2', p_vagas: 16 }));
  });

  it.each(['-1', '486', 'abc', '', '2,5', '2.5', '1e2'])('não deixa salvar "%s" vagas extras', async (texto) => {
    abrir();
    const campo = await screen.findByLabelText('Vagas extras de Clínica Sol');
    fireEvent.change(campo, { target: { value: texto } });
    expect(within(linhaDe('Vagas extras de Clínica Sol')).getByRole('button', { name: 'Salvar vagas' })).toBeDisabled();
  });

  it('aceita o máximo: incluídas + extras = 500', async () => {
    abrir();
    const campo = await screen.findByLabelText('Vagas extras de Clínica Sol');
    fireEvent.change(campo, { target: { value: '485' } });
    expect(within(linhaDe('Vagas extras de Clínica Sol')).getByRole('button', { name: 'Salvar vagas' })).toBeEnabled();
  });

  it('traduz o erro de reduzir abaixo do que está em uso', async () => {
    h.erros.admin_definir_vagas_clinica = 'vagas_menor_que_em_uso';
    abrir();
    const campo = await screen.findByLabelText('Vagas extras de Clínica Mar');
    fireEvent.change(campo, { target: { value: '0' } });
    fireEvent.click(within(linhaDe('Vagas extras de Clínica Mar')).getByRole('button', { name: 'Salvar vagas' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({
      title: 'Não foi possível salvar as vagas',
      description: 'Há mais profissionais na clínica do que essa quantidade de vagas. Remova profissionais antes de reduzir.',
      variant: 'destructive',
    }));
  });

  it('se a lista não carregar, avisa em vez de ficar vazia', async () => {
    h.erros.admin_clinicas = 'so_o_administrador_do_sistema';
    abrir();
    expect(await screen.findByText('Não foi possível carregar as clínicas.')).toBeInTheDocument();
  });

  it('o painel de administração do sistema mostra o cartão', () => {
    const fonte = readFileSync('src/pages/Admin.tsx', 'utf-8');
    expect(fonte).toContain("import ClinicasVagasCard from '@/components/admin/ClinicasVagasCard';");
    expect(fonte).toContain('<ClinicasVagasCard />');
  });
});

describe('Admin: regra do plano Clínica', () => {
  const salvarRegra = () => within(screen.getByTestId('regra-plano-clinica')).getByRole('button', { name: 'Salvar regra' });

  it('mostra o valor fixo, os profissionais incluídos e o valor do extra do plano', async () => {
    abrir();
    const regra = await screen.findByTestId('regra-plano-clinica');
    expect(limpo(regra.textContent)).toContain('Valor fixo da clínica: R$ 900 por mês');
    expect(screen.getByLabelText('Profissionais incluídos no plano Clínica')).toHaveValue('15');
    expect(screen.getByLabelText('Valor do profissional extra no plano Clínica')).toHaveValue('40');
    expect(salvarRegra()).toBeDisabled();
  });

  it('mudar só o valor do extra já permite salvar, mantendo os incluídos', async () => {
    abrir();
    fireEvent.change(await screen.findByLabelText('Valor do profissional extra no plano Clínica'), { target: { value: '45' } });
    expect(salvarRegra()).toBeEnabled();
    fireEvent.click(salvarRegra());
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('admin_definir_regra_clinica', { p_plano_id: 'pl1', p_inclusos: 15, p_extra: 45 }));
  });

  it('mudar só os incluídos já permite salvar, mantendo o valor do extra', async () => {
    abrir();
    fireEvent.change(await screen.findByLabelText('Profissionais incluídos no plano Clínica'), { target: { value: '16' } });
    expect(salvarRegra()).toBeEnabled();
    fireEvent.click(salvarRegra());
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('admin_definir_regra_clinica', { p_plano_id: 'pl1', p_inclusos: 16, p_extra: 40 }));
  });

  it('mostra o valor com vírgula, como se escreve no Brasil', async () => {
    h.planos = [planoClinica({ preco_profissional_extra: 99.5 })];
    abrir();
    expect(await screen.findByLabelText('Valor do profissional extra no plano Clínica')).toHaveValue('99,5');
  });

  it('salva a regra e avisa que vale para clínicas novas', async () => {
    abrir();
    fireEvent.change(await screen.findByLabelText('Profissionais incluídos no plano Clínica'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('Valor do profissional extra no plano Clínica'), { target: { value: '99,5' } });
    expect(salvarRegra()).toBeEnabled();
    fireEvent.click(salvarRegra());
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('admin_definir_regra_clinica', { p_plano_id: 'pl1', p_inclusos: 20, p_extra: 99.5 }));
    await waitFor(() => expect(h.toast).toHaveBeenCalled());
    const aviso = h.toast.mock.calls.find((c) => c[0].title === 'Regra do plano atualizada')?.[0];
    expect(limpo(aviso.description)).toBe('Clínica: até 20 profissionais incluídos; cada profissional a mais R$ 99,50 por mês. Vale para clínicas novas.');
  });

  it('plano ainda sem regra começa com os campos vazios e só salva com os dois preenchidos', async () => {
    h.planos = [planoClinica({ profissionais_inclusos: null, preco_profissional_extra: null })];
    abrir();
    const inclusos = await screen.findByLabelText('Profissionais incluídos no plano Clínica');
    expect(inclusos).toHaveValue('');
    fireEvent.change(inclusos, { target: { value: '15' } });
    expect(salvarRegra()).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Valor do profissional extra no plano Clínica'), { target: { value: '0' } });
    expect(salvarRegra()).toBeEnabled();
  });

  it.each([['0', '40'], ['501', '40'], ['abc', '40'], ['15.5', '40'], ['1e1', '40'], ['-3', '40'], ['15', 'abc'], ['15', '-1'], ['15', '100001'], ['15', '40,555'], ['15', '']])('não deixa salvar %s incluídos e valor "%s"', async (inc, valor) => {
    abrir();
    fireEvent.change(await screen.findByLabelText('Profissionais incluídos no plano Clínica'), { target: { value: inc } });
    fireEvent.change(screen.getByLabelText('Valor do profissional extra no plano Clínica'), { target: { value: valor } });
    expect(salvarRegra()).toBeDisabled();
  });

  it('traduz o erro do banco', async () => {
    h.erros.admin_definir_regra_clinica = 'plano_invalido';
    abrir();
    fireEvent.change(await screen.findByLabelText('Profissionais incluídos no plano Clínica'), { target: { value: '16' } });
    fireEvent.click(salvarRegra());
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Não foi possível salvar a regra', description: 'Esse plano não inclui clínica.', variant: 'destructive' }));
  });

  it('sem planos de clínica, não mostra a seção da regra', async () => {
    h.planos = [];
    abrir();
    await screen.findAllByTestId('linha-clinica');
    expect(screen.queryByTestId('regra-plano-clinica')).toBeNull();
  });
});
