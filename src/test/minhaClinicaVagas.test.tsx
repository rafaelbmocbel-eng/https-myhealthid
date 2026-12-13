import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
const equipe = (clinica: Record<string, unknown>) => ({
  clinica: { id: 'c1', nome: 'Clínica Teste', ativa: true, limite: 2, sou_dono: true, vagas_em_uso: 2, vagas_reservadas: 0, plano_ativo: true, ...clinica },
  membros,
  convites: [],
});

const abrir = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter><MinhaClinica /></MemoryRouter></QueryClientProvider>);
};
const botaoConvidar = () => screen.getByRole('button', { name: 'Gerar convite' });
const preencherEmail = () => fireEvent.change(screen.getByPlaceholderText('e-mail do profissional'), { target: { value: 'novo@teste.invalid' } });

beforeEach(() => {
  Object.assign(Element.prototype, { hasPointerCapture: () => false, setPointerCapture: () => {}, releasePointerCapture: () => {}, scrollIntoView: () => {} });
  h.toast.mockReset();
  h.userId = 'u-admin';
  h.equipe = equipe({});
  h.banco = criarBancoFalso({ clinica_locais: [], clinica_membro_locais: [] });
  h.banco.falharEscritaQuando(() => false);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('Minha Clínica: vagas de profissional contratadas', () => {
  it('mostra quantas vagas estão em uso das contratadas', async () => {
    h.equipe = equipe({ limite: 5, vagas_em_uso: 3 });
    abrir();
    expect(await screen.findByText(/3 de 5 vagas de profissional em uso/)).toBeInTheDocument();
  });

  it('mostra as vagas reservadas por convite', async () => {
    h.equipe = equipe({ limite: 5, vagas_em_uso: 2, vagas_reservadas: 1 });
    abrir();
    expect(await screen.findByText(/2 de 5 vagas de profissional em uso · 1 reservada por convite/)).toBeInTheDocument();
  });

  it('com as vagas cheias, avisa, oferece pedir mais e não deixa convidar profissional', async () => {
    abrir();
    const aviso = await screen.findByTestId('aviso-sem-vagas');
    expect(aviso).toHaveTextContent('Todas as 2 vagas de profissional contratadas estão em uso');
    const pedir = screen.getByRole('link', { name: 'Pedir mais vagas' });
    expect(pedir.getAttribute('href')).toMatch(/^mailto:contato@myhealthid\.com\.br\?subject=/);
    preencherEmail();
    expect(botaoConvidar()).toBeDisabled();
    expect(h.banco.escritas().filter((o) => o.tabela === 'convidar_clinica')).toHaveLength(0);
  });

  it('o administrador vê o que o plano inclui e as vagas extras', async () => {
    h.equipe = equipe({ limite: 18, vagas_em_uso: 3, vagas_incluidas: 15, preco_vaga_extra: 40 });
    abrir();
    expect(await screen.findByTestId('composicao-das-vagas')).toHaveTextContent('O plano inclui 15 profissionais + 3 vagas extras');
  });

  it('com as vagas cheias e o valor do extra definido, o aviso diz quanto custa cada profissional a mais', async () => {
    h.equipe = equipe({ limite: 2, vagas_em_uso: 2, vagas_incluidas: 2, preco_vaga_extra: 40 });
    abrir();
    expect((await screen.findByTestId('aviso-sem-vagas')).textContent?.replace(/\s/g, ' ')).toContain('Cada profissional a mais custa R$ 40 por mês.');
  });

  it('o membro não vê o que o plano inclui', async () => {
    h.userId = 'u-b';
    h.equipe = equipe({ sou_dono: false, plano_ativo: null, vagas_incluidas: 15, preco_vaga_extra: 40 });
    abrir();
    await screen.findByText(/Você é membro/);
    expect(screen.queryByTestId('composicao-das-vagas')).toBeNull();
  });

  it('recepção não ocupa vaga: com as vagas cheias ainda dá para convidar a recepção', async () => {
    abrir();
    await screen.findByTestId('aviso-sem-vagas');
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'ArrowDown' });
    fireEvent.click(await screen.findByRole('option', { name: 'Recepção' }));
    preencherEmail();
    await waitFor(() => expect(screen.queryByTestId('aviso-sem-vagas')).toBeNull());
    expect(botaoConvidar()).toBeEnabled();
  });

  it('com vaga sobrando, convida o profissional', async () => {
    h.equipe = equipe({ limite: 3, vagas_em_uso: 2 });
    h.banco = criarBancoFalso({ clinica_locais: [], clinica_membro_locais: [] });
    abrir();
    await screen.findByText(/2 de 3 vagas/);
    expect(screen.queryByTestId('aviso-sem-vagas')).toBeNull();
    preencherEmail();
    expect(botaoConvidar()).toBeEnabled();
  });

  it('plano fora do dia: avisa, aponta os planos e bloqueia convites', async () => {
    h.equipe = equipe({ limite: 5, vagas_em_uso: 2, plano_ativo: false });
    abrir();
    const aviso = await screen.findByTestId('aviso-plano-fora-do-dia');
    expect(aviso).toHaveTextContent('O plano Clínica não está em dia');
    expect(screen.getByRole('link', { name: 'Ver planos' })).toHaveAttribute('href', '/precos');
    expect(screen.queryByTestId('aviso-sem-vagas')).toBeNull();
    preencherEmail();
    expect(botaoConvidar()).toBeDisabled();
  });

  it('plano fora do dia e vagas cheias: mostra só o aviso do plano', async () => {
    h.equipe = equipe({ limite: 2, vagas_em_uso: 2, plano_ativo: false });
    abrir();
    await screen.findByTestId('aviso-plano-fora-do-dia');
    expect(screen.queryByTestId('aviso-sem-vagas')).toBeNull();
  });

  it('quando o servidor ainda não manda as contagens, conta pelos membros (recepção fora)', async () => {
    h.equipe = { clinica: { id: 'c1', nome: 'Clínica Teste', ativa: true, limite: 3, sou_dono: true }, membros, convites: [] };
    abrir();
    expect(await screen.findByText(/2 de 3 vagas de profissional em uso/)).toBeInTheDocument();
    expect(screen.queryByTestId('aviso-sem-vagas')).toBeNull();
    expect(screen.queryByTestId('aviso-plano-fora-do-dia')).toBeNull();
    preencherEmail();
    expect(botaoConvidar()).toBeEnabled();
  });

  it('o membro que não é administrador não vê convite nem aviso de vagas', async () => {
    h.userId = 'u-b';
    h.equipe = equipe({ sou_dono: false, plano_ativo: null, vagas_reservadas: 0 });
    abrir();
    expect(await screen.findByText(/Você é membro/)).toBeInTheDocument();
    expect(screen.queryByTestId('aviso-sem-vagas')).toBeNull();
    expect(screen.queryByTestId('aviso-plano-fora-do-dia')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Gerar convite' })).toBeNull();
  });

  it('erro do banco ao convidar vira texto em português simples', async () => {
    h.equipe = equipe({ limite: 3, vagas_em_uso: 2 });
    h.banco = criarBancoFalso({ clinica_locais: [], clinica_membro_locais: [] });
    h.banco.falharEscritaQuando((op) => op.tabela === 'convidar_clinica', 'limite_atingido: a clínica contratou 3 vaga(s) de profissional e todas estão em uso');
    abrir();
    await screen.findByText(/2 de 3 vagas/);
    preencherEmail();
    fireEvent.click(botaoConvidar());
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({
      title: 'Não foi possível convidar',
      description: 'Todas as vagas de profissional contratadas já estão em uso. Para adicionar mais profissionais, contrate vagas adicionais.',
      variant: 'destructive',
    }));
  });

  it('sem plano que inclua clínica, criar a clínica explica o motivo', async () => {
    h.equipe = null;
    h.banco = criarBancoFalso({});
    h.banco.falharEscritaQuando((op) => op.tabela === 'criar_minha_clinica', 'plano_sem_clinica');
    abrir();
    fireEvent.change(await screen.findByPlaceholderText('Nome da clínica'), { target: { value: 'Minha Clínica' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar clínica' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({
      title: 'Não foi possível criar a clínica',
      description: 'Seu plano não inclui clínica com vários profissionais. Contrate o plano Clínica para criar a sua.',
      variant: 'destructive',
    }));
  });
});
