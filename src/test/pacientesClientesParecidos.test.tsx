import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { criarBancoFalso, type BancoFalso } from './helpers/bancoFalso';

const h = vi.hoisted(() => ({
  banco: null as unknown as BancoFalso,
  parecidos: vi.fn(),
  toast: vi.fn(),
  usuario: { id: 'prof-1' } as { id: string } | null,
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (t: string) => h.banco.from(t),
    rpc: (n: string, a?: Record<string, unknown>) => (n === 'clinica_clientes_parecidos' ? h.parecidos(a) : h.banco.rpc(n, a)),
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: h.usuario, loading: false, authReady: true }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/planos/PlanoGate', () => ({ PlanoGate: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('@/hooks/useLinksAvaliacao', () => ({
  useLinksAvaliacao: () => ({ links: [], gerarLink: vi.fn(), copiarLink: vi.fn(), cancelarLink: vi.fn(), getLinkUrl: vi.fn(), gerando: false }),
}));
vi.mock('@/hooks/useEquipe', () => ({ useEquipe: () => ({ membros: [] }) }));
vi.mock('@/hooks/useConvenios', () => ({ useConvenios: () => ({ convenios: [] }) }));
vi.mock('@/lib/draftStorage', () => ({ readDraft: async () => null, writeDraft: async () => undefined, clearDraft: async () => undefined }));

import Pacientes from '@/pages/Pacientes';
import { esquecerQuemAtendeSozinho } from '@/lib/clinica/clientesParecidos';

const existente = {
  id: 'c-1', nome: 'MARIA', sobrenome: 'SILVA', telefone: '(61) 99999-0001', data_nascimento: '1980-05-10', ativo: true,
  profissional_nome: 'Beatriz Lima', cadastro_status: 'completo', nivel: 'igual', motivo: 'igual',
};

function insertDevolveOId(banco: BancoFalso): void {
  const deVerdade = banco.from;
  banco.from = (tabela: string) => {
    const consulta = deVerdade(tabela) as { then: (...args: unknown[]) => unknown };
    if (tabela === 'pacientes') {
      const entao = consulta.then.bind(consulta);
      consulta.then = (resolver: unknown, rejeitar: unknown) =>
        entao((resposta: { data: unknown; error: unknown }) => {
          const linhas = banco.tabelas.pacientes;
          const resultado = resposta.data === null && !resposta.error
            ? { ...resposta, data: { id: linhas[linhas.length - 1]?.id, portal_token: 'tok', nome: linhas[linhas.length - 1]?.nome } }
            : resposta;
          return (resolver as (v: unknown) => unknown)(resultado);
        }, rejeitar);
    }
    return consulta;
  };
}

async function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/pacientes']}>
        <Pacientes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByRole('button', { name: /Novo paciente/ });
}

const gravacoes = () => h.banco.escritas().filter((o) => o.tabela === 'pacientes' && o.tipo === 'insert');

async function cadastroCompleto(nome: string) {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Novo paciente/ })); });
  fireEvent.change(await screen.findByPlaceholderText('Maria Silva'), { target: { value: nome } });
  fireEvent.click(screen.getByLabelText(/Aceite LGPD/));
}
const salvarCompleto = async () => { await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Salvar' })); }); };

async function cadastroRapido(nome: string) {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Cadastro rápido/ })); });
  fireEvent.change(await screen.findByPlaceholderText('Maria Silva'), { target: { value: nome } });
  fireEvent.change(screen.getByPlaceholderText('(11) 98765-4321'), { target: { value: '61999990002' } });
  fireEvent.click(screen.getByLabelText(/Aceite LGPD/));
}
const salvarRapido = async () => { await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Criar e gerar link' })); }); };

beforeEach(() => {
  h.usuario = { id: 'prof-1' };
  h.banco = criarBancoFalso({ pacientes: [] });
  insertDevolveOId(h.banco);
  h.parecidos.mockReset();
  h.toast.mockReset();
  esquecerQuemAtendeSozinho();
});
afterEach(() => cleanup());

describe('Pacientes: cadastro completo avisa sobre nome igual ou parecido', () => {
  it('com nome igual: mostra o aviso, não grava e mantém o formulário preenchido', async () => {
    h.parecidos.mockResolvedValue({ data: [existente], error: null });
    await abrir();
    await cadastroCompleto('Maria Silva');
    await salvarCompleto();
    expect(screen.getByRole('alertdialog', { name: 'Já existe cliente com esse nome' })).toBeInTheDocument();
    expect(gravacoes()).toHaveLength(0);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Voltar e conferir' })); });
    expect(gravacoes()).toHaveLength(0);
    expect((screen.getByPlaceholderText('Maria Silva') as HTMLInputElement).value).toBe('Maria Silva');
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeEnabled();
    expect(h.parecidos).toHaveBeenCalledWith({ p_nome: 'Maria Silva', p_sobrenome: '', p_ignorar: null, p_limite: 10 });
  });

  it('"É outra pessoa, cadastrar" grava uma vez e fecha o formulário', async () => {
    h.parecidos.mockResolvedValue({ data: [existente], error: null });
    await abrir();
    await cadastroCompleto('Maria Silva');
    await salvarCompleto();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'É outra pessoa, cadastrar' })); });
    await waitFor(() => expect(gravacoes()).toHaveLength(1));
    expect(gravacoes()[0].payload).toMatchObject({ nome: 'Maria Silva', terapeuta_id: 'prof-1' });
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Paciente cadastrado!' }));
    expect(h.parecidos).toHaveBeenCalledTimes(1);
  });

  it('ninguém parecido: grava direto, sem janela', async () => {
    h.parecidos.mockResolvedValue({ data: [], error: null });
    await abrir();
    await cadastroCompleto('Ana Lima');
    await salvarCompleto();
    await waitFor(() => expect(gravacoes()).toHaveLength(1));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('quem atende sozinho: o servidor recusa e o cadastro segue sem erro na tela', async () => {
    h.parecidos.mockResolvedValue({ data: null, error: { message: 'so_equipe_da_clinica', code: '42501' } });
    await abrir();
    await cadastroCompleto('Ana Lima');
    await salvarCompleto();
    await waitFor(() => expect(gravacoes()).toHaveLength(1));
    expect(h.toast).not.toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' }));
  });

  it('sem aceite LGPD nada é conferido nem gravado (regra antiga continua valendo)', async () => {
    await abrir();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Novo paciente/ })); });
    fireEvent.change(await screen.findByPlaceholderText('Maria Silva'), { target: { value: 'Maria Silva' } });
    await salvarCompleto();
    expect(h.toast).toHaveBeenCalledWith({ title: 'É obrigatório confirmar o aceite LGPD do paciente', variant: 'destructive' });
    expect(h.parecidos).not.toHaveBeenCalled();
    expect(gravacoes()).toHaveLength(0);
  });
});

describe('Pacientes: cadastro rápido avisa sobre nome igual ou parecido', () => {
  it('com nome parecido: mostra o aviso e só grava depois de "É outra pessoa"', async () => {
    h.parecidos.mockResolvedValue({ data: [{ ...existente, nivel: 'parecido', motivo: 'grafia_parecida' }], error: null });
    await abrir();
    await cadastroRapido('Maria Sylva');
    await salvarRapido();
    expect(screen.getByRole('alertdialog', { name: 'Existe cliente com nome parecido' })).toBeInTheDocument();
    expect(screen.getByText('Escrita parecida')).toBeInTheDocument();
    expect(gravacoes()).toHaveLength(0);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'É outra pessoa, cadastrar' })); });
    await waitFor(() => expect(gravacoes()).toHaveLength(1));
    expect(gravacoes()[0].payload).toMatchObject({ nome: 'Maria Sylva', origem: 'cadastro_rapido' });
  });

  it('"Voltar e conferir" não grava e o formulário rápido segue aberto', async () => {
    h.parecidos.mockResolvedValue({ data: [existente], error: null });
    await abrir();
    await cadastroRapido('Maria Silva');
    await salvarRapido();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Voltar e conferir' })); });
    expect(gravacoes()).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Criar e gerar link' })).toBeEnabled();
    expect((screen.getByPlaceholderText('Maria Silva') as HTMLInputElement).value).toBe('Maria Silva');
  });

  it('ninguém parecido: grava direto', async () => {
    h.parecidos.mockResolvedValue({ data: [], error: null });
    await abrir();
    await cadastroRapido('Ana Lima');
    await salvarRapido();
    await waitFor(() => expect(gravacoes()).toHaveLength(1));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});

describe('Pacientes: editar um cliente que já existe não confere nome', () => {
  it('ao completar o telefone de quem já está cadastrado, grava a edição sem consultar nomes parecidos', async () => {
    h.banco = criarBancoFalso({
      pacientes: [{ id: 'p1', nome: 'Maria', sobrenome: 'Silva', telefone: null, ativo: true, terapeuta_id: 'prof-1', created_at: '2026-01-01T10:00:00Z', paciente_servicos: [] }],
    });
    insertDevolveOId(h.banco);
    h.parecidos.mockResolvedValue({ data: [existente], error: null });
    await abrir();
    await act(async () => { fireEvent.click(await screen.findByRole('button', { name: /Sem WhatsApp/ })); });
    expect(await screen.findByText('Editar Paciente')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('(11) 98765-4321'), { target: { value: '61999990003' } });
    await salvarCompleto();
    await waitFor(() => expect(h.banco.escritas().filter((o) => o.tabela === 'pacientes' && o.tipo === 'update')).toHaveLength(1));
    expect(h.parecidos).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});
