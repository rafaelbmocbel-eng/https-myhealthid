import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { criarBancoFalso, type BancoFalso } from './helpers/bancoFalso';

const h = vi.hoisted(() => ({
  banco: null as unknown as BancoFalso,
  parecidos: vi.fn(),
  erro: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (t: string) => h.banco.from(t),
    rpc: (n: string, a?: Record<string, unknown>) => (n === 'clinica_clientes_parecidos' ? h.parecidos(a) : h.banco.rpc(n, a)),
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'prof-1' } }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: h.erro } }));

import Aplicacoes from '@/pages/Aplicacoes';
import { esquecerQuemAtendeSozinho } from '@/lib/clinica/clientesParecidos';

const existente = {
  id: 'c-1', nome: 'MARIA', sobrenome: 'SILVA', telefone: '(61) 99999-0001', data_nascimento: '1980-05-10', ativo: true,
  profissional_nome: 'Beatriz Lima', cadastro_status: 'completo', nivel: 'igual', motivo: 'igual',
};

function Local() {
  const l = useLocation();
  return <p data-testid="local">{`${l.pathname}${l.search}`}</p>;
}

function abrirCadastroNovo() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/aplicacoes']}>
        <Aplicacoes />
        <Local />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Eletromiografia com paciente' }));
  fireEvent.click(screen.getByRole('button', { name: /Cadastrar novo cliente/ }));
}

function preencher(nome: string) {
  fireEvent.change(screen.getByLabelText('Nome completo'), { target: { value: nome } });
  fireEvent.change(screen.getByLabelText('WhatsApp / telefone'), { target: { value: '(61) 99999-0002' } });
  fireEvent.click(screen.getByRole('checkbox'));
}

const cadastrar = async () => {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Cadastrar e abrir a avaliação/ })); });
};

const gravacoesDePacientes = () => h.banco.escritas().filter((o) => o.tabela === 'pacientes' && o.tipo === 'insert');

// O PostgREST devolve a linha criada em insert().select().single(); o banco falso devolve null. Aqui a linha nova volta com o id.
function insertDevolveOId(banco: BancoFalso): void {
  const deVerdade = banco.from;
  banco.from = (tabela: string) => {
    const consulta = deVerdade(tabela) as { then: (...args: unknown[]) => unknown };
    if (tabela === 'pacientes') {
      const entao = consulta.then.bind(consulta);
      consulta.then = (resolver: unknown, rejeitar: unknown) =>
        entao((resposta: { data: unknown; error: unknown }) => {
          const linhas = banco.tabelas.pacientes;
          const resultado = resposta.data === null && !resposta.error ? { ...resposta, data: { id: linhas[linhas.length - 1]?.id } } : resposta;
          return (resolver as (v: unknown) => unknown)(resultado);
        }, rejeitar);
    }
    return consulta;
  };
}

beforeEach(() => {
  h.banco = criarBancoFalso({ pacientes: [], termos_consentimento: [] });
  insertDevolveOId(h.banco);
  h.parecidos.mockReset();
  h.erro.mockClear();
  esquecerQuemAtendeSozinho();
});
afterEach(() => cleanup());

describe('Aplicações: cadastrar cliente novo avisa sobre nome igual ou parecido', () => {
  it('manda o primeiro nome e o resto como sobrenome para o servidor conferir', async () => {
    h.parecidos.mockResolvedValue({ data: [], error: null });
    abrirCadastroNovo();
    preencher('  Maria   da Silva Souza ');
    await cadastrar();
    expect(h.parecidos).toHaveBeenCalledWith({ p_nome: 'Maria', p_sobrenome: 'da Silva Souza', p_ignorar: null, p_limite: 10 });
  });

  it('ninguém parecido: cadastra direto, sem janela, e abre a avaliação', async () => {
    h.parecidos.mockResolvedValue({ data: [], error: null });
    abrirCadastroNovo();
    preencher('Maria Silva');
    await cadastrar();
    await waitFor(() => expect(screen.getByTestId('local').textContent).toMatch(/^\/eletromiografia\?paciente=/));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(gravacoesDePacientes()).toHaveLength(1);
  });

  it('com nome igual: mostra o cliente que já existe e não grava nada até o profissional decidir', async () => {
    h.parecidos.mockResolvedValue({ data: [existente], error: null });
    abrirCadastroNovo();
    preencher('Maria Silva');
    await cadastrar();
    expect(screen.getByRole('alertdialog', { name: 'Já existe cliente com esse nome' })).toBeInTheDocument();
    expect(screen.getByText('(61) 99999-0001')).toBeInTheDocument();
    expect(gravacoesDePacientes()).toHaveLength(0);
    expect(screen.getByTestId('local').textContent).toBe('/aplicacoes');
  });

  it('"Voltar e conferir": nada é gravado e o que foi digitado continua no formulário', async () => {
    h.parecidos.mockResolvedValue({ data: [existente], error: null });
    abrirCadastroNovo();
    preencher('Maria Silva');
    await cadastrar();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Voltar e conferir' })); });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(gravacoesDePacientes()).toHaveLength(0);
    expect((screen.getByLabelText('Nome completo') as HTMLInputElement).value).toBe('Maria Silva');
    expect((screen.getByLabelText('WhatsApp / telefone') as HTMLInputElement).value).toBe('(61) 99999-0002');
    expect(screen.getByRole('button', { name: /Cadastrar e abrir a avaliação/ })).toBeEnabled();
  });

  it('"É outra pessoa, cadastrar": grava uma vez só e abre a avaliação do novo cliente', async () => {
    h.parecidos.mockResolvedValue({ data: [existente], error: null });
    abrirCadastroNovo();
    preencher('Maria Silva');
    await cadastrar();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'É outra pessoa, cadastrar' })); });
    await waitFor(() => expect(screen.getByTestId('local').textContent).toMatch(/^\/eletromiografia\?paciente=/));
    const gravacoes = gravacoesDePacientes();
    expect(gravacoes).toHaveLength(1);
    expect(gravacoes[0].payload).toMatchObject({ nome: 'Maria', sobrenome: 'Silva', terapeuta_id: 'prof-1' });
    expect(h.parecidos).toHaveBeenCalledTimes(1);
  });

  it('depois de voltar, ao tentar de novo, avisa de novo', async () => {
    h.parecidos.mockResolvedValue({ data: [existente], error: null });
    abrirCadastroNovo();
    preencher('Maria Silva');
    await cadastrar();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Voltar e conferir' })); });
    await cadastrar();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(h.parecidos).toHaveBeenCalledTimes(2);
    expect(gravacoesDePacientes()).toHaveLength(0);
  });

  it('quem atende sozinho (o servidor recusa): cadastra direto e sem mensagem de erro', async () => {
    h.parecidos.mockResolvedValue({ data: null, error: { message: 'so_equipe_da_clinica', code: '42501' } });
    abrirCadastroNovo();
    preencher('Maria Silva');
    await cadastrar();
    await waitFor(() => expect(screen.getByTestId('local').textContent).toMatch(/^\/eletromiografia\?paciente=/));
    expect(h.erro).not.toHaveBeenCalled();
    expect(gravacoesDePacientes()).toHaveLength(1);
  });

  it('o aviso não atrapalha as regras antigas: sem aceite LGPD não consulta nem grava', async () => {
    abrirCadastroNovo();
    fireEvent.change(screen.getByLabelText('Nome completo'), { target: { value: 'Maria Silva' } });
    fireEvent.change(screen.getByLabelText('WhatsApp / telefone'), { target: { value: '(61) 99999-0002' } });
    await cadastrar();
    expect(h.erro).toHaveBeenCalledWith('Confirme o aceite LGPD do cliente.');
    expect(h.parecidos).not.toHaveBeenCalled();
    expect(gravacoesDePacientes()).toHaveLength(0);
  });
});
