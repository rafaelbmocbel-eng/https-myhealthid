import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

const h = vi.hoisted(() => ({
  rpc: vi.fn(),
  usuario: { id: 'u1' } as { id: string } | null,
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: h.rpc } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: h.usuario }) }));

import AvisoClientesParecidos from '@/components/clinica/AvisoClientesParecidos';
import { useAvisoClientesParecidos } from '@/hooks/useAvisoClientesParecidos';
import { esquecerQuemAtendeSozinho, type ClienteParecido } from '@/lib/clinica/clientesParecidos';

const cliente = (id: string, extra: Partial<ClienteParecido> = {}): ClienteParecido => ({
  id, nome: 'MARIA', sobrenome: 'SILVA', telefone: '(61) 99999-0001', data_nascimento: '1980-05-10', ativo: true,
  profissional_nome: 'Beatriz Lima', nivel: 'igual', motivo: 'igual', ...extra,
});

beforeEach(() => {
  h.rpc.mockReset();
  h.usuario = { id: 'u1' };
  esquecerQuemAtendeSozinho();
});
afterEach(() => cleanup());

describe('AvisoClientesParecidos', () => {
  const montar = (candidatos: ClienteParecido[], aberto = true) => {
    const onContinuar = vi.fn();
    const onCancelar = vi.fn();
    render(<AvisoClientesParecidos aberto={aberto} nomeDigitado="Maria Silva" candidatos={candidatos} onContinuar={onContinuar} onCancelar={onCancelar} />);
    return { onContinuar, onCancelar };
  };

  it('com nome igual: título de "já existe" e o nome digitado na explicação', () => {
    montar([cliente('a')]);
    expect(screen.getByRole('alertdialog', { name: 'Já existe cliente com esse nome' })).toBeInTheDocument();
    expect(screen.getByText(/Confira se é a mesma pessoa/)).toBeInTheDocument();
    expect(screen.getByText('Maria Silva', { selector: 'strong' })).toBeInTheDocument();
  });

  it('com um igual e um parecido: o título é o de "já existe"', () => {
    montar([cliente('a', { nivel: 'parecido', motivo: 'grafia_parecida' }), cliente('b')]);
    expect(screen.getByRole('alertdialog', { name: 'Já existe cliente com esse nome' })).toBeInTheDocument();
  });

  it('só com nomes parecidos: título de "parecido"', () => {
    montar([cliente('a', { nivel: 'parecido', motivo: 'grafia_parecida' })]);
    expect(screen.getByRole('alertdialog', { name: 'Existe cliente com nome parecido' })).toBeInTheDocument();
  });

  it('mostra cada cliente com o motivo e os dados para reconhecer a pessoa', () => {
    montar([
      cliente('a'),
      cliente('b', { nome: 'MARIA APARECIDA', nivel: 'parecido', motivo: 'nome_a_mais_ou_a_menos', telefone: null, data_nascimento: null, profissional_nome: null, ativo: false }),
    ]);
    const itens = within(screen.getByRole('list', { name: 'Clientes com nome igual ou parecido' })).getAllByRole('listitem');
    expect(itens).toHaveLength(2);
    expect(within(itens[0]).getByText('MARIA SILVA')).toBeInTheDocument();
    expect(within(itens[0]).getByText('Mesmo nome')).toBeInTheDocument();
    expect(within(itens[0]).getByText('(61) 99999-0001')).toBeInTheDocument();
    expect(within(itens[0]).getByText('10/05/1980')).toBeInTheDocument();
    expect(within(itens[0]).getByText('Beatriz Lima')).toBeInTheDocument();
    expect(within(itens[0]).queryByText('Inativo')).not.toBeInTheDocument();
    expect(within(itens[1]).getByText('MARIA APARECIDA SILVA')).toBeInTheDocument();
    expect(within(itens[1]).getByText('Falta ou sobra um nome')).toBeInTheDocument();
    expect(within(itens[1]).getByText('Inativo')).toBeInTheDocument();
    expect(within(itens[1]).getAllByText('não informado')).toHaveLength(3);
  });

  it('não mostra nada clínico nem documento', () => {
    montar([cliente('a')]);
    const texto = screen.getByRole('alertdialog').textContent ?? '';
    expect(texto).not.toMatch(/CPF|e-mail|queixa|alergia|medicamento|diagnóstico/i);
  });

  it('"É outra pessoa, cadastrar" só continua; não cancela', () => {
    const { onContinuar, onCancelar } = montar([cliente('a')]);
    fireEvent.click(screen.getByRole('button', { name: 'É outra pessoa, cadastrar' }));
    expect(onContinuar).toHaveBeenCalledTimes(1);
    expect(onCancelar).not.toHaveBeenCalled();
  });

  it('"Voltar e conferir" só cancela; não continua', () => {
    const { onContinuar, onCancelar } = montar([cliente('a')]);
    fireEvent.click(screen.getByRole('button', { name: 'Voltar e conferir' }));
    expect(onCancelar).toHaveBeenCalledTimes(1);
    expect(onContinuar).not.toHaveBeenCalled();
  });

  it('Esc também volta para conferir', () => {
    const { onContinuar, onCancelar } = montar([cliente('a')]);
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' });
    expect(onCancelar).toHaveBeenCalledTimes(1);
    expect(onContinuar).not.toHaveBeenCalled();
  });

  it('fechado, não aparece', () => {
    montar([cliente('a')], false);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});

describe('useAvisoClientesParecidos', () => {
  function Tela({ aoTerminar }: { aoTerminar: (seguir: boolean) => void }) {
    const { conferir, aviso } = useAvisoClientesParecidos();
    return (
      <>
        <button type="button" onClick={async () => aoTerminar(await conferir('Maria', 'Silva'))}>Salvar</button>
        {aviso}
      </>
    );
  }
  const salvar = async () => {
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Salvar' })); });
  };

  it('ninguém parecido: segue sem abrir janela', async () => {
    h.rpc.mockResolvedValue({ data: [], error: null });
    const aoTerminar = vi.fn();
    render(<Tela aoTerminar={aoTerminar} />);
    await salvar();
    expect(aoTerminar).toHaveBeenCalledWith(true);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('com parecidos: abre a janela e só continua quando o profissional diz que é outra pessoa', async () => {
    h.rpc.mockResolvedValue({ data: [cliente('a')], error: null });
    const aoTerminar = vi.fn();
    render(<Tela aoTerminar={aoTerminar} />);
    await salvar();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.getByText('Maria Silva', { selector: 'strong' })).toBeInTheDocument();
    expect(aoTerminar).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'É outra pessoa, cadastrar' })); });
    expect(aoTerminar).toHaveBeenCalledTimes(1);
    expect(aoTerminar).toHaveBeenCalledWith(true);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('"Voltar e conferir" devolve false e fecha a janela', async () => {
    h.rpc.mockResolvedValue({ data: [cliente('a')], error: null });
    const aoTerminar = vi.fn();
    render(<Tela aoTerminar={aoTerminar} />);
    await salvar();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Voltar e conferir' })); });
    expect(aoTerminar).toHaveBeenCalledTimes(1);
    expect(aoTerminar).toHaveBeenCalledWith(false);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('Esc devolve false uma vez só', async () => {
    h.rpc.mockResolvedValue({ data: [cliente('a')], error: null });
    const aoTerminar = vi.fn();
    render(<Tela aoTerminar={aoTerminar} />);
    await salvar();
    await act(async () => { fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' }); });
    expect(aoTerminar).toHaveBeenCalledTimes(1);
    expect(aoTerminar).toHaveBeenCalledWith(false);
  });

  it('pode conferir de novo depois de voltar', async () => {
    h.rpc.mockResolvedValue({ data: [cliente('a')], error: null });
    const aoTerminar = vi.fn();
    render(<Tela aoTerminar={aoTerminar} />);
    await salvar();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Voltar e conferir' })); });
    await salvar();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'É outra pessoa, cadastrar' })); });
    expect(aoTerminar.mock.calls.map((c) => c[0])).toEqual([false, true]);
  });

  it('o nome digitado vai ao servidor como foi escrito', async () => {
    h.rpc.mockResolvedValue({ data: [], error: null });
    render(<Tela aoTerminar={vi.fn()} />);
    await salvar();
    expect(h.rpc).toHaveBeenCalledWith('clinica_clientes_parecidos', { p_nome: 'Maria', p_sobrenome: 'Silva', p_ignorar: null, p_limite: 10 });
  });

  it('sem usuário logado: segue sem perguntar ao servidor', async () => {
    h.usuario = null;
    const aoTerminar = vi.fn();
    render(<Tela aoTerminar={aoTerminar} />);
    await salvar();
    expect(aoTerminar).toHaveBeenCalledWith(true);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it('quem sai da tela com a janela aberta não deixa o cadastro pendurado', async () => {
    h.rpc.mockResolvedValue({ data: [cliente('a')], error: null });
    const aoTerminar = vi.fn();
    const { unmount } = render(<Tela aoTerminar={aoTerminar} />);
    await salvar();
    unmount();
    await act(async () => { await Promise.resolve(); });
    expect(aoTerminar).toHaveBeenCalledTimes(1);
    expect(aoTerminar).toHaveBeenCalledWith(false);
  });
});
