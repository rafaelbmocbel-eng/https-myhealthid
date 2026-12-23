import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { ClienteSumido } from '@/lib/clientesSumidos';

// Tela "Clientes que sumiram": lista, filtros, Alta e o passo de confirmar antes de chamar de volta.

const h = vi.hoisted(() => ({
  rpc: vi.fn(),
  invocar: vi.fn(),
  cancelar: vi.fn(),
  sucesso: vi.fn(),
  erro: vi.fn(),
  mensagem: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (...a: unknown[]) => h.rpc(...a),
    functions: { invoke: (...a: unknown[]) => h.invocar(...a) },
    from: (tabela: string) => ({ update: (valores: unknown) => ({ eq: (coluna: string, valor: string) => h.cancelar(tabela, valores, coluna, valor) }) }),
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'prof-1' } }) }));
vi.mock('sonner', () => ({
  toast: {
    success: (...a: unknown[]) => h.sucesso(...a),
    error: (...a: unknown[]) => h.erro(...a),
    message: (...a: unknown[]) => h.mensagem(...a),
  },
}));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

import ClientesSumidos from '@/pages/ClientesSumidos';

function c(id: string, nome: string, extra: Partial<ClienteSumido> = {}): ClienteSumido {
  return {
    paciente_id: id, nome, sobrenome: 'Teste', tem_telefone: true, ultima_sessao: '2026-11-09', dias: 44, pacote_restante: null,
    sequencia_perdida: null, ultimo_contato_em: null, pode_chamar: true, ...extra,
  };
}

const BASE: ClienteSumido[] = [
  c('a', 'Paula', { dias: 44, ultima_sessao: '2026-11-09' }),
  c('b', 'Rodrigo', { dias: 56, ultima_sessao: '2026-10-28', pacote_restante: 3 }),
  c('c', 'Helena', { dias: 120, ultima_sessao: '2026-08-15', sequencia_perdida: 3 }),
  c('d', 'Marcos', { dias: 99, tem_telefone: false, pode_chamar: false }),
];

function servidor(sumidos: ClienteSumido[], extra: { emDia?: number; chamar?: unknown; erroDaLista?: boolean } = {}) {
  h.rpc.mockImplementation(async (funcao: string) => {
    if (funcao === 'clientes_sumidos') {
      return extra.erroDaLista
        ? { data: null, error: { message: 'falhou' } }
        : { data: { em_dia: extra.emDia ?? 47, sumidos }, error: null };
    }
    if (funcao === 'chamar_clientes_de_volta') {
      return { data: extra.chamar ?? { campanha_id: 'camp-1', total: 1, recusados: [] }, error: null };
    }
    return { data: null, error: null };
  });
  h.invocar.mockResolvedValue({ data: { ok: true }, error: null });
  h.cancelar.mockResolvedValue({ error: null });
}

function abrir() {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={cliente}><ClientesSumidos /></QueryClientProvider>);
}

const linha = (nome: string) => screen.getByRole('row', { name: new RegExp(nome) });

beforeEach(() => {
  for (const f of [h.rpc, h.invocar, h.cancelar, h.sucesso, h.erro, h.mensagem]) f.mockReset();
});

describe('Clientes que sumiram: lista', () => {
  it('mostra os três indicadores e uma linha por cliente, com data, dias e situação', async () => {
    servidor(BASE);
    abrir();
    expect(await screen.findByText('Paula Teste')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Clientes que sumiram' })).toBeTruthy();
    expect(screen.getByText('Sessão nos últimos 30 dias').parentElement?.textContent).toContain('47');
    expect(screen.getByText('Sem sessão há 31 a 90 dias').parentElement?.textContent).toContain('2');
    expect(screen.getByText('Sem sessão há mais de 90 dias').parentElement?.textContent).toContain('2');
    const paula = linha('Paula Teste');
    expect(within(paula).getByText('09/11/2026')).toBeTruthy();
    expect(within(paula).getByText('há 44 dias')).toBeTruthy();
    expect(within(paula).getByText('Sem retorno marcado')).toBeTruthy();
    expect(within(linha('Rodrigo Teste')).getByText('3 sessões do pacote a usar')).toBeTruthy();
    expect(within(linha('Helena Teste')).getByText('Sequência de 3 meses perdida')).toBeTruthy();
    expect(screen.getByText('Mostrando 4 de 4 clientes, dos mais recentes para os mais antigos')).toBeTruthy();
  });

  it('cliente sem telefone não pode ser marcado nem chamado, e a linha explica o motivo', async () => {
    servidor(BASE);
    abrir();
    await screen.findByText('Marcos Teste');
    const marcos = linha('Marcos Teste');
    expect((within(marcos).getByRole('checkbox') as HTMLInputElement).disabled).toBe(true);
    expect((within(marcos).getByRole('button', { name: /Chamar Marcos Teste de volta/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(marcos).getByText('Sem telefone cadastrado')).toBeTruthy();
  });

  it('filtros e busca mudam a lista e o rodapé', async () => {
    servidor(BASE);
    abrir();
    await screen.findByText('Paula Teste');
    fireEvent.click(screen.getByRole('button', { name: /Mais de 90 dias/ }));
    expect(screen.queryByText('Paula Teste')).toBeNull();
    expect(screen.getByText('Helena Teste')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Perderam a sequência do cartão/ }));
    expect(screen.queryByText('Marcos Teste')).toBeNull();
    expect(screen.getByText('Helena Teste')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Todos/ }));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar cliente' }), { target: { value: 'rodr' } });
    expect(screen.getByText('Rodrigo Teste')).toBeTruthy();
    expect(screen.queryByText('Paula Teste')).toBeNull();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar cliente' }), { target: { value: 'zzz' } });
    expect(screen.getByText(/Nenhum cliente encontrado/)).toBeTruthy();
  });

  it('mostra 20 de cada vez e "Mostrar mais 20" abre o resto', async () => {
    servidor(Array.from({ length: 25 }, (_, i) => c(`id${i}`, `Cliente${String(i).padStart(2, '0')}`, { dias: 31 + i })));
    abrir();
    expect(await screen.findByText('Mostrando 20 de 25 clientes, dos mais recentes para os mais antigos')).toBeTruthy();
    expect(screen.queryByText('Cliente24 Teste')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar mais 20' }));
    expect(screen.getByText('Mostrando 25 de 25 clientes, dos mais recentes para os mais antigos')).toBeTruthy();
    expect(screen.getByText('Cliente24 Teste')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mostrar mais 20' })).toBeNull();
  });

  it('lista vazia e erro da lista têm mensagens claras', async () => {
    servidor([]);
    const { unmount } = abrir();
    expect(await screen.findByText(/Ninguém sumiu/)).toBeTruthy();
    unmount();
    servidor([], { erroDaLista: true });
    abrir();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
  });
});

describe('Clientes que sumiram: chamar de volta', () => {
  it('só envia depois da confirmação, com os clientes marcados e o texto, e então inicia o envio', async () => {
    servidor(BASE, { chamar: { campanha_id: 'camp-9', total: 2, recusados: [] } });
    abrir();
    await screen.findByText('Paula Teste');
    fireEvent.click(within(linha('Paula Teste')).getByRole('checkbox'));
    fireEvent.click(within(linha('Rodrigo Teste')).getByRole('checkbox'));
    expect(screen.getByText('Para os 2 clientes selecionados.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Chamar de volta 2 clientes' }));
    expect(await screen.findByText('Chamar 2 clientes de volta?')).toBeTruthy();
    expect(h.rpc).not.toHaveBeenCalledWith('chamar_clientes_de_volta', expect.anything());
    fireEvent.click(screen.getByRole('button', { name: 'Enviar agora' }));
    await vi.waitFor(() => expect(h.invocar).toHaveBeenCalledWith('agente-broadcast', { body: { broadcast_id: 'camp-9' } }));
    expect(h.rpc).toHaveBeenCalledWith('chamar_clientes_de_volta', {
      p_paciente_ids: ['a', 'b'],
      p_texto: 'Oi, {nome}! Faz um tempo que não nos vemos. Como você está? Se quiser, reservo um horário para esta semana.',
    });
    await vi.waitFor(() => expect(h.sucesso).toHaveBeenCalled());
  });

  it('"Voltar" na confirmação não cria nem envia nada', async () => {
    servidor(BASE);
    abrir();
    await screen.findByText('Paula Teste');
    fireEvent.click(within(linha('Paula Teste')).getByRole('button', { name: /Chamar Paula Teste de volta/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Voltar' }));
    expect(h.rpc).not.toHaveBeenCalledWith('chamar_clientes_de_volta', expect.anything());
    expect(h.invocar).not.toHaveBeenCalled();
  });

  it('o botão de uma linha chama só aquele cliente', async () => {
    servidor(BASE);
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: /Chamar Helena Teste de volta/ }));
    expect(await screen.findByText('Chamar 1 cliente de volta?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar agora' }));
    await vi.waitFor(() => expect(h.rpc).toHaveBeenCalledWith('chamar_clientes_de_volta', expect.objectContaining({ p_paciente_ids: ['c'] })));
  });

  it('texto com outra variável trava o botão e mostra o motivo', async () => {
    servidor(BASE);
    abrir();
    await screen.findByText('Paula Teste');
    fireEvent.click(within(linha('Paula Teste')).getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Editar o texto' }));
    fireEvent.change(screen.getByLabelText('Texto da mensagem'), { target: { value: 'Oi, {cidade}!' } });
    expect(screen.getByText(/Só a variável \{nome\} vale/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Chamar de volta 1 cliente' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Texto da mensagem'), { target: { value: 'Oi, {nome}! Vamos marcar?' } });
    expect((screen.getByRole('button', { name: 'Chamar de volta 1 cliente' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('quando o servidor recusa todos, avisa e não inicia envio', async () => {
    servidor(BASE, { chamar: { campanha_id: null, total: 0, recusados: [{ paciente_id: 'a', motivo: 'contatado_nos_ultimos_30_dias' }] } });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: /Chamar Paula Teste de volta/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Enviar agora' }));
    await vi.waitFor(() => expect(h.erro).toHaveBeenCalled());
    expect(h.invocar).not.toHaveBeenCalled();
  });

  it('se o envio não começa, cancela a campanha parada e avisa que nada saiu', async () => {
    servidor(BASE);
    h.invocar.mockResolvedValue({ data: null, error: { message: 'falhou' } });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: /Chamar Paula Teste de volta/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Enviar agora' }));
    await vi.waitFor(() => expect(h.erro).toHaveBeenCalled());
    expect(h.cancelar).toHaveBeenCalledWith('agente_broadcasts', { status: 'cancelado' }, 'id', 'camp-1');
    expect(String(h.erro.mock.calls[0][0])).toContain('Nada foi enviado');
    expect(h.sucesso).not.toHaveBeenCalled();
  });
});

describe('Clientes que sumiram: alta', () => {
  it('pede confirmação, dá a alta no servidor e oferece desfazer', async () => {
    servidor(BASE);
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Dar alta a Paula Teste' }));
    expect(await screen.findByText('Dar alta a Paula Teste?')).toBeTruthy();
    expect(h.rpc).not.toHaveBeenCalledWith('dar_alta_cliente', expect.anything());
    fireEvent.click(screen.getByRole('button', { name: 'Dar alta' }));
    await vi.waitFor(() => expect(h.rpc).toHaveBeenCalledWith('dar_alta_cliente', { p_paciente: 'a' }));
    await vi.waitFor(() => expect(h.sucesso).toHaveBeenCalled());
    const opcoes = h.sucesso.mock.calls[0][1] as { action: { label: string; onClick: () => void } };
    expect(opcoes.action.label).toBe('Desfazer');
    opcoes.action.onClick();
    await vi.waitFor(() => expect(h.rpc).toHaveBeenCalledWith('desfazer_alta_cliente', { p_paciente: 'a' }));
  });

  it('"Voltar" não dá alta', async () => {
    servidor(BASE);
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Dar alta a Paula Teste' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Voltar' }));
    expect(h.rpc).not.toHaveBeenCalledWith('dar_alta_cliente', expect.anything());
  });
});
