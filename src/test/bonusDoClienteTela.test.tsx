import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { CartaoDeCuidado } from '@/lib/cartaoCuidado';
import type { BonusDoCliente, LancamentoDoExtrato, PedidoDeTroca } from '@/lib/bonusDoCliente';

// Aba "Bônus" do cartão do cliente: quando aparece, o que mostra e o que cada botão chama no servidor.

const h = vi.hoisted(() => ({
  rpc: vi.fn(),
  sucesso: vi.fn(),
  erro: vi.fn(),
  portal: { paciente: { id: 'pac-1' } as { id: string } | null, isLoading: false, isError: false, refetch: vi.fn() },
}));

vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...args: unknown[]) => h.rpc(...args) } }));
vi.mock('@/hooks/usePacientePortal', () => ({ usePacientePortal: () => h.portal }));
vi.mock('sonner', () => ({ toast: { success: (...a: unknown[]) => h.sucesso(...a), error: (...a: unknown[]) => h.erro(...a) } }));
vi.mock('@/components/paciente/PacienteLayout', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/paciente/ProtectedPatientRoute', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

import PacienteCartao from '@/pages/paciente/PacienteCartao';

const CARTAO: CartaoDeCuidado = {
  mes: '2027-01-01', meta: 6, dias_de_pausa: 10, total: 2,
  carimbos: [{ tipo: 'sessao', data: '2027-01-05' }, { tipo: 'checkin', data: '2027-01-08' }],
  mes_completo: false, dias_restantes: 10, sequencia: 1, nivel: 'bronze', proximo_nivel: 'prata', meses_para_proximo: 2,
  pausado: false,
  pontos: 2, classificacao: 'bronze', proxima_classificacao: 'prata', pontos_para_proxima: 8,
  classificacoes: [
    { chave: 'inicio', pontos: 0 }, { chave: 'bronze', pontos: 1 }, { chave: 'prata', pontos: 10 },
    { chave: 'ouro', pontos: 20 }, { chave: 'platina', pontos: 40 }, { chave: 'diamante', pontos: 60 },
  ] as CartaoDeCuidado['classificacoes'],
  niveis: [
    { chave: 'bronze', meses: 1 }, { chave: 'prata', meses: 3 }, { chave: 'ouro', meses: 6 },
    { chave: 'platina', meses: 9 }, { chave: 'diamante', meses: 12 },
  ] as CartaoDeCuidado['niveis'],
};

const PEDIDO: PedidoDeTroca = {
  id: 'troca-1', item_nome: 'Café', item_tipo: 'brinde', desconto_pct: null, custo: 30, codigo: 'K7P2',
  valido_ate: '2027-01-27', pedido_dia: '2027-01-20',
};

function bonus(extra: Partial<BonusDoCliente> = {}): BonusDoCliente {
  return {
    ativo: true, saldo: 185, reservado: 0, vencem: { quando: '2027-02-15', quantidade: 30 }, validade_meses: 12, pedido_validade_dias: 7, meta: 6,
    regras: { carimbo: 5, mes_completo: 20, mes_sem_faltar: 15, pagamento: 5, max_pagamentos_mes: 8, niveis: { bronze: 50, prata: 100, ouro: 200, platina: 300, diamante: 500 } },
    itens: [
      { id: 'i1', nome: 'Café', descricao: 'Na recepção', tipo: 'brinde', custo: 30, desconto_pct: null, quem_entrega: 'recepcao', limite_qtd: null, limite_periodo: null, faltam: 0, no_limite: false },
      { id: 'i2', nome: 'Desconto de 10% numa sessão', descricao: null, tipo: 'desconto', custo: 100, desconto_pct: 10, quem_entrega: 'profissional', limite_qtd: 1, limite_periodo: 'mes', faltam: 0, no_limite: true },
      { id: 'i3', nome: 'Sessão de fidelidade', descricao: null, tipo: 'sessao', custo: 300, desconto_pct: null, quem_entrega: 'profissional', limite_qtd: 1, limite_periodo: 'trimestre', faltam: 115, no_limite: false },
    ],
    pedidos: [],
    ...extra,
  };
}

const EXTRATO: LancamentoDoExtrato[] = [
  { tipo: 'troca', regra: null, valor: -30, descricao: 'Troca: Café', data: '2027-01-20', anulado: false, situacao: 'pedido', motivo: null, feito_por: null },
  { tipo: 'ganho', regra: 'carimbo', valor: 5, descricao: 'Carimbo de janeiro', data: '2027-01-18', anulado: false, situacao: null, motivo: null, feito_por: null },
];

interface Servidor { bonus: BonusDoCliente | null; erroDoBonus?: boolean; pedir?: { data: unknown; error: { message: string } | null }; cancelar?: { error: { message: string } | null } }

function servidor(s: Servidor) {
  h.rpc.mockImplementation(async (funcao: string) => {
    if (funcao === 'cartao_cuidado') return { data: CARTAO, error: null };
    if (funcao === 'bonus_do_cliente') return s.erroDoBonus ? { data: null, error: { message: 'falhou' } } : { data: s.bonus, error: null };
    if (funcao === 'bonus_extrato_do_cliente') return { data: EXTRATO, error: null };
    if (funcao === 'bonus_pedir_troca') return s.pedir ?? { data: { ...PEDIDO, saldo: 155 }, error: null };
    if (funcao === 'bonus_cancelar_troca') return { data: { status: 'cancelado', saldo: 185 }, error: s.cancelar?.error ?? null };
    return { data: null, error: null };
  });
}

function abrir(endereco = '/paciente/cartao?aba=bonus') {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={cliente}>
      <MemoryRouter initialEntries={[endereco]}><PacienteCartao /></MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  h.rpc.mockReset();
  h.sucesso.mockReset();
  h.erro.mockReset();
  h.portal.paciente = { id: 'pac-1' };
  h.portal.isLoading = false;
  h.portal.isError = false;
});

describe('Cartão com bônus: quando a aba existe', () => {
  it('programa desligado: não aparece aba nenhuma e o cartão segue igual', async () => {
    servidor({ bonus: { ativo: false } });
    abrir();
    expect(await screen.findByRole('heading', { name: 'Cartão de cuidado' })).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByText('2 de 6 carimbos')).toBeTruthy();
  });

  it('servidor sem a função de bônus (resposta vazia): cartão segue igual, sem aba', async () => {
    servidor({ bonus: null });
    abrir();
    expect(await screen.findByRole('heading', { name: 'Cartão de cuidado' })).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('erro ao buscar o bônus não derruba o cartão', async () => {
    servidor({ bonus: bonus(), erroDoBonus: true });
    abrir();
    expect(await screen.findByRole('heading', { name: 'Cartão de cuidado' })).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByText('Seus bônus')).toBeNull();
  });

  it('programa ligado: duas abas, abre em Meu cartão sem o endereço da aba', async () => {
    servidor({ bonus: bonus() });
    abrir('/paciente/cartao');
    const abas = await screen.findByRole('tablist', { name: 'Seções do cartão' });
    const meu = within(abas).getByRole('tab', { name: 'Meu cartão' });
    expect(meu.getAttribute('aria-selected')).toBe('true');
    expect(within(abas).getByRole('tab', { name: 'Bônus' }).getAttribute('aria-selected')).toBe('false');
    expect(screen.getByText('2 de 6 carimbos')).toBeTruthy();
  });

  it('o endereço da aba é ignorado quando o programa está desligado', async () => {
    servidor({ bonus: { ativo: false } });
    abrir('/paciente/cartao?aba=bonus');
    expect(await screen.findByText('2 de 6 carimbos')).toBeTruthy();
    expect(screen.queryByText('Seus bônus')).toBeNull();
  });

  it('cliente do piloto vê o aviso de grupo de teste na aba Bônus; fora do piloto não há aviso', async () => {
    servidor({ bonus: bonus({ piloto: true }) });
    const a = abrir('/paciente/cartao?aba=bonus');
    const aviso = await screen.findByRole('region', { name: 'Grupo de teste' });
    expect(within(aviso).getByText('Grupo de teste.')).toBeTruthy();
    expect(within(aviso).getByText(/Você está num grupo pequeno que testa o bônus\. As regras podem mudar durante o teste\./)).toBeTruthy();
    a.unmount();

    servidor({ bonus: bonus({ piloto: false }) });
    abrir('/paciente/cartao?aba=bonus');
    expect(await screen.findByText('Seus bônus')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Grupo de teste' })).toBeNull();
  });

  it('tocar em Bônus troca o painel e tocar em Meu cartão volta', async () => {
    servidor({ bonus: bonus() });
    abrir('/paciente/cartao');
    fireEvent.click(await screen.findByRole('tab', { name: 'Bônus' }));
    expect(await screen.findByLabelText('Seus bônus')).toBeTruthy();
    expect(screen.queryByText('2 de 6 carimbos')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Meu cartão' }));
    expect(await screen.findByText('2 de 6 carimbos')).toBeTruthy();
  });
});

describe('Aba Bônus: início', () => {
  it('mostra saldo, vencimento, próxima meta e como ganhar', async () => {
    servidor({ bonus: bonus() });
    abrir();
    const cartao = await screen.findByLabelText('Seus bônus');
    expect(within(cartao).getByText('185')).toBeTruthy();
    expect(within(cartao).getByText('30 vencem em 15/02/2027')).toBeTruthy();
    expect(within(cartao).getByText('Próxima meta: Sessão de fidelidade (300 bônus). Faltam 115.')).toBeTruthy();
    const barra = within(cartao).getByRole('progressbar');
    expect(barra.getAttribute('aria-valuenow')).toBe('62');
    const como = screen.getByLabelText('Como ganhar bônus');
    expect(within(como).getByText('Cada carimbo do cartão')).toBeTruthy();
    expect(within(como).getByText('Pagar em dia')).toBeTruthy();
    expect(within(como).getByText('Mês sem faltar')).toBeTruthy();
    expect(screen.getByText('Bônus não são dinheiro e não passam para outra pessoa. Valem 12 meses.')).toBeTruthy();
  });

  it('avisa quantos bônus estão reservados em pedidos abertos e lista os pedidos', async () => {
    servidor({ bonus: bonus({ saldo: 155, reservado: 30, pedidos: [PEDIDO] }) });
    abrir();
    expect(await screen.findByText('30 bônus reservados em pedidos abertos')).toBeTruthy();
    const pedidos = screen.getByLabelText('Pedidos para retirar');
    expect(within(pedidos).getByText('Café')).toBeTruthy();
    expect(within(pedidos).getByText('vale até 27/01 (7 dias)')).toBeTruthy();
    fireEvent.click(within(pedidos).getByRole('button', { name: 'Ver o código de Café' }));
    expect(await screen.findByText('Troca pedida')).toBeTruthy();
    expect(screen.getByLabelText('Código do pedido: K 7 P 2')).toBeTruthy();
  });

  it('sem pedidos abertos não mostra a seção', async () => {
    servidor({ bonus: bonus() });
    abrir();
    await screen.findByLabelText('Seus bônus');
    expect(screen.queryByLabelText('Pedidos para retirar')).toBeNull();
  });
});

describe('Aba Bônus: trocar', () => {
  async function irParaTrocar() {
    fireEvent.click(await screen.findByRole('button', { name: 'Trocar' }));
    return screen.findByRole('heading', { name: 'Trocar bônus' });
  }

  it('lista o catálogo: pode trocar, falta pouco e já usado no período', async () => {
    servidor({ bonus: bonus() });
    abrir();
    await irParaTrocar();
    expect(screen.getByText('Você tem 185')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Trocar 30 bônus por Café' })).toBeTruthy();
    expect(screen.getByText('faltam 115 bônus')).toBeTruthy();
    expect(screen.getByText('Já usado neste período')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Trocar 100 bônus/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Trocar 300 bônus/ })).toBeNull();
    expect(screen.getByText('1 por mês')).toBeTruthy();
  });

  it('Trocar chama o servidor e abre a tela do código', async () => {
    servidor({ bonus: bonus() });
    abrir();
    await irParaTrocar();
    fireEvent.click(screen.getByRole('button', { name: 'Trocar 30 bônus por Café' }));
    expect(await screen.findByText('Troca pedida')).toBeTruthy();
    expect(h.rpc).toHaveBeenCalledWith('bonus_pedir_troca', { p_paciente_id: 'pac-1', p_item_id: 'i1' });
    expect(screen.getByLabelText('Código do pedido: K 7 P 2')).toBeTruthy();
    expect(screen.getByText('vale até 27/01 (7 dias)')).toBeTruthy();
    expect(screen.getByText('Os 30 bônus ficam reservados até a equipe entregar. Seu saldo agora: 155. Se o pedido vencer ou você cancelar, eles voltam.')).toBeTruthy();
    expect(screen.getByText('1 Pedido feito')).toBeTruthy();
    expect(screen.getByText('2 Entregue pela equipe')).toBeTruthy();
  });

  it('o servidor recusa por saldo: mostra a mensagem e não abre o código', async () => {
    servidor({ bonus: bonus(), pedir: { data: null, error: { message: 'saldo_insuficiente' } } });
    abrir();
    await irParaTrocar();
    fireEvent.click(screen.getByRole('button', { name: 'Trocar 30 bônus por Café' }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith('Você ainda não tem bônus suficientes para esta troca.'));
    expect(screen.queryByText('Troca pedida')).toBeNull();
  });

  it('Cancelar pedido chama o servidor, fecha a tela e avisa que os bônus voltaram', async () => {
    servidor({ bonus: bonus() });
    abrir();
    await irParaTrocar();
    fireEvent.click(screen.getByRole('button', { name: 'Trocar 30 bônus por Café' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar pedido' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('bonus_cancelar_troca', { p_troca_id: 'troca-1' }));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledWith('Pedido cancelado. Os bônus voltaram para o seu saldo.'));
    await waitFor(() => expect(screen.queryByText('Troca pedida')).toBeNull());
  });

  it('falha ao cancelar mantém a tela do código aberta', async () => {
    servidor({ bonus: bonus(), cancelar: { error: { message: 'troca_ja_resolvida' } } });
    abrir();
    await irParaTrocar();
    fireEvent.click(screen.getByRole('button', { name: 'Trocar 30 bônus por Café' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar pedido' }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith('Este pedido já foi resolvido. Atualize a tela.'));
    expect(screen.getByText('Troca pedida')).toBeTruthy();
  });

  it('Fechar guarda o pedido e Voltar leva ao início', async () => {
    servidor({ bonus: bonus() });
    abrir();
    await irParaTrocar();
    fireEvent.click(screen.getByRole('button', { name: 'Trocar 30 bônus por Café' }));
    await screen.findByText('Troca pedida');
    fireEvent.click(screen.getAllByRole('button', { name: 'Fechar' }).find(b => b.textContent === 'Fechar') as HTMLElement);
    await waitFor(() => expect(screen.queryByText('Troca pedida')).toBeNull());
    expect(h.rpc).not.toHaveBeenCalledWith('bonus_cancelar_troca', expect.anything());
    fireEvent.click(screen.getByRole('button', { name: /Voltar/ }));
    expect(await screen.findByLabelText('Seus bônus')).toBeTruthy();
  });

  it('catálogo vazio explica que a equipe ainda vai incluir itens', async () => {
    servidor({ bonus: bonus({ itens: [] }) });
    abrir();
    await irParaTrocar();
    expect(screen.getByText('Ainda não há itens para trocar. A sua equipe vai incluir em breve.')).toBeTruthy();
  });
});

describe('Aba Bônus: extrato', () => {
  async function irParaExtrato() {
    fireEvent.click(await screen.findByRole('button', { name: 'Extrato' }));
    return screen.findByRole('heading', { name: 'Extrato' });
  }

  it('busca o extrato só ao abrir e mostra saldo, aviso de vencimento e as linhas', async () => {
    servidor({ bonus: bonus() });
    abrir();
    await screen.findByLabelText('Seus bônus');
    expect(h.rpc).not.toHaveBeenCalledWith('bonus_extrato_do_cliente', expect.anything());
    await irParaExtrato();
    expect(screen.getByText('Saldo 185')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('30 bônus vencem em 15/02/2027');
    expect(await screen.findByText('Troca: Café')).toBeTruthy();
    expect(screen.getByText('−30')).toBeTruthy();
    expect(screen.getByText('+5')).toBeTruthy();
    expect(h.rpc).toHaveBeenCalledWith('bonus_extrato_do_cliente', { p_paciente_id: 'pac-1', p_limite: 100 });
  });

  it('o filtro Ganhos esconde as trocas e Trocas esconde os ganhos', async () => {
    servidor({ bonus: bonus() });
    abrir();
    await irParaExtrato();
    await screen.findByText('Troca: Café');
    fireEvent.click(screen.getByRole('button', { name: 'Ganhos' }));
    expect(screen.queryByText('Troca: Café')).toBeNull();
    expect(screen.getByText('Carimbo de janeiro')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Trocas' }));
    expect(screen.getByText('Troca: Café')).toBeTruthy();
    expect(screen.queryByText('Carimbo de janeiro')).toBeNull();
    expect(screen.getByRole('button', { name: 'Trocas' }).getAttribute('aria-pressed')).toBe('true');
  });
});
