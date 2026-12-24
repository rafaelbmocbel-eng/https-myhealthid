import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';

// Bônus visto pela equipe: trocas para entregar, saldo na gaveta do cartão e regras do administrador.
// O banco é falso: as telas só conversam com ele por funções (rpc), e é isso que se confere aqui.

const h = vi.hoisted(() => ({ rpc: vi.fn(), sucesso: vi.fn(), erro: vi.fn() }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { rpc: (nome: string, args?: Record<string, unknown>) => h.rpc(nome, args) },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
vi.mock('sonner', () => ({ toast: { success: (...a: unknown[]) => h.sucesso(...a), error: (...a: unknown[]) => h.erro(...a) } }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

import BonusNaGaveta from '@/components/cartao/BonusNaGaveta';
import TrocasDeBonus from '@/components/cartao/TrocasDeBonus';
import ConfiguracoesBonus from '@/pages/ConfiguracoesBonus';
import PaginaDeTrocasDeBonus from '@/pages/TrocasDeBonus';
import type { ItemDoCatalogo, ProgramaComCatalogo, ProgramaDeBonus, TrocasDaEquipe, BonusNaGaveta as BonusDaGaveta } from '@/lib/bonusDaEquipe';

const PACIENTE = '30000000-0000-4000-8000-000000000001';

function noQuery(filhos: ReactNode, rota = '/') {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={cliente}>
      <MemoryRouter initialEntries={[rota]}>{filhos}</MemoryRouter>
    </QueryClientProvider>
  );
}

function banco(respostas: Record<string, unknown | ((args?: Record<string, unknown>) => unknown)>) {
  h.rpc.mockImplementation((nome: string, args?: Record<string, unknown>) => {
    if (!(nome in respostas)) return Promise.resolve({ data: null, error: { message: `função inesperada: ${nome}` } });
    const r = respostas[nome];
    const valor = typeof r === 'function' ? (r as (a?: Record<string, unknown>) => unknown)(args) : r;
    if (valor instanceof Error) {
      const codigo = (valor as Error & { code?: string }).code;
      return Promise.resolve({ data: null, error: { message: valor.message, code: codigo } });
    }
    return Promise.resolve({ data: valor, error: null });
  });
}

const erroDoServidor = (mensagem: string, code?: string) => Object.assign(new Error(mensagem), { code });

function trocas(extra: Partial<TrocasDaEquipe> = {}, resumo: Partial<TrocasDaEquipe['resumo']> = {}): TrocasDaEquipe {
  const agora = new Date();
  return {
    programa_existe: true, programa_ativo: true, e_dono: true,
    pendentes: [
      {
        id: 't1', paciente_id: 'c1', paciente_nome: 'HELENA PRADO', profissional_nome: 'Rodrigo Alves', item_nome: 'Café', item_tipo: 'brinde', desconto_pct: null,
        quem_entrega: 'Recepção', custo: 30, codigo: 'K7P2', pedido_em: agora.toISOString(), valido_ate: '2999-01-01',
      },
      {
        id: 't2', paciente_id: 'c2', paciente_nome: 'MARCOS TEIXEIRA', profissional_nome: 'Rodrigo Alves', item_nome: 'Desconto de 10% numa sessão', item_tipo: 'desconto', desconto_pct: 10,
        quem_entrega: 'Profissional', custo: 100, codigo: 'M3Q9', pedido_em: agora.toISOString(), valido_ate: '2999-01-01',
      },
    ],
    recentes: [
      { id: 't0', paciente_nome: 'CLARA ROCHA', item_nome: 'Café', item_tipo: 'brinde', desconto_pct: null, custo: 30, status: 'entregue', resolvido_em: '2026-12-20T10:00:00', resolvido_por: 'Ana Souza', papel: 'recepcao' },
    ],
    resumo: { para_entregar: 2, entregues_no_mes: 18, bonus_entregues_no_mes: 2050, por_item: { Café: 9, 'Aula de pilates': 3 }, em_circulacao: 2840, valor_do_bonus: 0.2, ...resumo },
    ...extra,
  };
}

beforeEach(() => {
  h.rpc.mockReset();
  h.sucesso.mockReset();
  h.erro.mockReset();
});

describe('Trocas para entregar', () => {
  it('o administrador vê os quatro números, a lista com código e as entregas recentes', async () => {
    banco({ bonus_trocas_da_equipe: trocas() });
    render(noQuery(<TrocasDeBonus />));
    const resumo = await screen.findByRole('group', { name: 'Resumo das trocas' });
    expect(within(resumo).getByText('Trocas para entregar')).toBeInTheDocument();
    expect(within(resumo).getByText('Bônus em circulação')).toBeInTheDocument();
    expect(within(resumo).getByText('2.840')).toBeInTheDocument();
    expect(within(resumo).getByText('Custo estimado do mês')).toBeInTheDocument();
    expect(within(resumo).getByText(/R\$\s410/)).toBeInTheDocument();
    expect(within(resumo).getByText('9 Café · 3 Aula de pilates')).toBeInTheDocument();

    const tabela = screen.getByRole('table', { name: 'Pedidos de troca de bônus que esperam entrega' });
    expect(within(tabela).getByText('HELENA PRADO')).toBeInTheDocument();
    expect(within(tabela).getByText('K7P2')).toBeInTheDocument();
    expect(within(tabela).getByText('M3Q9')).toBeInTheDocument();
    expect(within(tabela).getByText('10% na próxima cobrança')).toBeInTheDocument();

    const recentes = screen.getByRole('region', { name: 'Entregues há pouco' });
    expect(within(recentes).getByText(/entregue por Ana Souza \(recepção\)/)).toBeInTheDocument();
    expect(within(recentes).getByText('−30')).toBeInTheDocument();
  });

  it('a recepção não vê saldo total, custo nem o valor de cada entrega', async () => {
    banco({ bonus_trocas_da_equipe: trocas({ e_dono: false }, { em_circulacao: null, valor_do_bonus: null }) });
    render(noQuery(<TrocasDeBonus />));
    const resumo = await screen.findByRole('group', { name: 'Resumo das trocas' });
    expect(within(resumo).queryByText('Bônus em circulação')).toBeNull();
    expect(within(resumo).queryByText('Custo estimado do mês')).toBeNull();
    expect(within(resumo).getByText('Entregues neste mês')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Entregues há pouco' })).queryByText('−30')).toBeNull();
  });

  it('Entregue chama o servidor com a troca certa e atualiza a lista', async () => {
    let entregues = false;
    banco({
      bonus_trocas_da_equipe: () => (entregues ? trocas({ pendentes: trocas().pendentes.slice(1) }) : trocas()),
      bonus_entregar_troca: () => { entregues = true; return { status: 'entregue' }; },
    });
    render(noQuery(<TrocasDeBonus />));
    fireEvent.click(await screen.findByRole('button', { name: 'Marcar Café de HELENA PRADO como entregue' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('bonus_entregar_troca', { p_troca_id: 't1' }));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledWith('Café, de HELENA PRADO, marcado como entregue.'));
    await waitFor(() => expect(screen.queryByText('K7P2')).toBeNull());
    expect(screen.getByText('M3Q9')).toBeInTheDocument();
  });

  it('troca já resolvida por outra pessoa: avisa e mantém a tela', async () => {
    banco({ bonus_trocas_da_equipe: trocas(), bonus_entregar_troca: erroDoServidor('troca_ja_resolvida', 'P0001') });
    render(noQuery(<TrocasDeBonus />));
    fireEvent.click(await screen.findByRole('button', { name: 'Marcar Café de HELENA PRADO como entregue' }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith('Esta troca já foi resolvida por outra pessoa. Atualize a lista.'));
    expect(screen.getByText('K7P2')).toBeInTheDocument();
  });

  it('Recusar abre a confirmação, manda o motivo e avisa que os bônus voltaram', async () => {
    banco({ bonus_trocas_da_equipe: trocas(), bonus_recusar_troca: { status: 'recusado' } });
    render(noQuery(<TrocasDeBonus />));
    fireEvent.click(await screen.findByRole('button', { name: 'Recusar Café de HELENA PRADO' }));
    expect(await screen.findByText('Recusar esta troca?')).toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalledWith('bonus_recusar_troca', expect.anything());
    fireEvent.change(screen.getByLabelText('Motivo (opcional)'), { target: { value: 'Sem estoque' } });
    fireEvent.click(screen.getByRole('button', { name: 'Recusar troca' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('bonus_recusar_troca', { p_troca_id: 't1', p_motivo: 'Sem estoque' }));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledWith('Pedido recusado. Os 30 bônus voltaram para HELENA PRADO.'));
  });

  it('recusar sem motivo manda vazio (nulo) para o servidor', async () => {
    banco({ bonus_trocas_da_equipe: trocas(), bonus_recusar_troca: { status: 'recusado' } });
    render(noQuery(<TrocasDeBonus />));
    fireEvent.click(await screen.findByRole('button', { name: 'Recusar Café de HELENA PRADO' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Recusar troca' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('bonus_recusar_troca', { p_troca_id: 't1', p_motivo: null }));
  });

  it('Voltar na confirmação não recusa nada', async () => {
    banco({ bonus_trocas_da_equipe: trocas() });
    render(noQuery(<TrocasDeBonus />));
    fireEvent.click(await screen.findByRole('button', { name: 'Recusar Café de HELENA PRADO' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Voltar' }));
    await waitFor(() => expect(screen.queryByText('Recusar esta troca?')).toBeNull());
    expect(h.rpc).not.toHaveBeenCalledWith('bonus_recusar_troca', expect.anything());
  });

  it('a busca filtra por código e por nome', async () => {
    banco({ bonus_trocas_da_equipe: trocas() });
    render(noQuery(<TrocasDeBonus />));
    await screen.findByText('K7P2');
    fireEvent.change(screen.getByLabelText('Buscar por cliente ou código'), { target: { value: 'm3q9' } });
    expect(screen.queryByText('K7P2')).toBeNull();
    expect(screen.getByText('M3Q9')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Buscar por cliente ou código'), { target: { value: 'zzz' } });
    expect(screen.getByText('Nenhum pedido encontrado com esta busca.')).toBeInTheDocument();
  });

  it('sem pedidos: diz que não há nada para entregar', async () => {
    banco({ bonus_trocas_da_equipe: trocas({ pendentes: [], recentes: [] }, { para_entregar: 0 }) });
    render(noQuery(<TrocasDeBonus />));
    expect(await screen.findByText(/Nenhuma troca esperando entrega/)).toBeInTheDocument();
    expect(screen.getByText('Ainda não há entregas registradas.')).toBeInTheDocument();
  });

  it('programa desligado: o administrador recebe o atalho para as regras; os outros, só o aviso', async () => {
    banco({ bonus_trocas_da_equipe: trocas({ programa_ativo: false }) });
    const primeira = render(noQuery(<TrocasDeBonus />));
    expect(await screen.findByText(/O programa de bônus está desligado\. Os clientes não ganham/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Abrir as regras dos bônus' })).toHaveAttribute('href', '/configuracoes/bonus');
    primeira.unmount();

    banco({ bonus_trocas_da_equipe: trocas({ programa_ativo: false, e_dono: false }, { em_circulacao: null, valor_do_bonus: null }) });
    render(noQuery(<TrocasDeBonus />));
    expect(await screen.findByText('O programa de bônus está desligado.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Abrir as regras dos bônus' })).toBeNull();
  });

  it('erro do servidor: aviso com "Tentar de novo"', async () => {
    banco({ bonus_trocas_da_equipe: new Error('caiu') });
    render(noQuery(<TrocasDeBonus />));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não consegui carregar as trocas agora');
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });

  it('a página da recepção tem título próprio e a mesma lista', async () => {
    banco({ bonus_trocas_da_equipe: trocas({ e_dono: false }, { em_circulacao: null, valor_do_bonus: null }) });
    render(noQuery(<PaginaDeTrocasDeBonus />));
    expect(await screen.findByRole('heading', { name: 'Trocas de bônus' })).toBeInTheDocument();
    expect(await screen.findByText('K7P2')).toBeInTheDocument();
  });
});

describe('Bônus na gaveta do cartão', () => {
  function gaveta(extra: Partial<BonusDaGaveta> = {}): BonusDaGaveta {
    return {
      ativo: true, saldo: 185, reservado: 30, vencem: { quando: '2027-02-15', quantidade: 30 },
      pedidos: [{ id: 't1', item_nome: 'Café', custo: 30, codigo: 'K7P2', valido_ate: '2999-01-01' }],
      pode_ajustar: true,
      extrato: [
        { tipo: 'ajuste', regra: null, valor: 20, descricao: 'Ajuste da equipe: bônus a mais', data: '2026-12-20', anulado: false, situacao: null, motivo: 'Sessão que não contou', feito_por: 'Rodrigo Alves' },
        { tipo: 'ganho', regra: 'carimbo', valor: 5, descricao: 'Carimbo de dezembro', data: '2026-12-18', anulado: false, situacao: null, motivo: null, feito_por: null },
      ],
      ...extra,
    };
  }

  it('mostra saldo, vencimento, pedido esperando e o extrato com autor e motivo', async () => {
    banco({ bonus_do_cliente_da_equipe: gaveta() });
    render(noQuery(<BonusNaGaveta pacienteId={PACIENTE} />));
    const bloco = await screen.findByRole('region', { name: 'Bônus do cliente' });
    expect(within(bloco).getByText('185')).toBeInTheDocument();
    expect(within(bloco).getByText('30 vencem em 15/02/2027')).toBeInTheDocument();
    expect(within(bloco).getByText('30 bônus reservados em pedidos')).toBeInTheDocument();
    expect(within(bloco).getByText('K7P2')).toBeInTheDocument();
    expect(within(bloco).getByText(/por Rodrigo Alves · motivo: Sessão que não contou/)).toBeInTheDocument();
  });

  it('sem programa ligado, sem permissão ou sem resposta: o bloco não aparece', async () => {
    banco({ bonus_do_cliente_da_equipe: { ativo: false } });
    const a = render(noQuery(<BonusNaGaveta pacienteId={PACIENTE} />));
    await waitFor(() => expect(h.rpc).toHaveBeenCalled());
    expect(screen.queryByRole('region', { name: 'Bônus do cliente' })).toBeNull();
    a.unmount();

    banco({ bonus_do_cliente_da_equipe: erroDoServidor('Este cartão não está disponível para você.', '42501') });
    const b = render(noQuery(<BonusNaGaveta pacienteId={PACIENTE} />));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('region', { name: 'Bônus do cliente' })).toBeNull();
    b.unmount();
  });

  it('o botão Ajustar bônus só existe para quem pode ajustar', async () => {
    banco({ bonus_do_cliente_da_equipe: gaveta({ pode_ajustar: false }) });
    render(noQuery(<BonusNaGaveta pacienteId={PACIENTE} />));
    await screen.findByRole('region', { name: 'Bônus do cliente' });
    expect(screen.queryByRole('button', { name: 'Ajustar bônus' })).toBeNull();
  });

  it('ajuste sem motivo não sai e mostra o que falta', async () => {
    banco({ bonus_do_cliente_da_equipe: gaveta() });
    render(noQuery(<BonusNaGaveta pacienteId={PACIENTE} />));
    fireEvent.click(await screen.findByRole('button', { name: 'Ajustar bônus' }));
    fireEvent.change(await screen.findByLabelText('Quantos bônus'), { target: { value: '50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar ajuste' }));
    expect(await screen.findByText(/Escreva o motivo, de 5 a 200 letras/)).toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalledWith('bonus_ajustar', expect.anything());
  });

  it('dar bônus manda o valor positivo e o motivo; tirar manda negativo', async () => {
    banco({ bonus_do_cliente_da_equipe: gaveta(), bonus_ajustar: { saldo: 235 } });
    render(noQuery(<BonusNaGaveta pacienteId={PACIENTE} />));
    fireEvent.click(await screen.findByRole('button', { name: 'Ajustar bônus' }));
    fireEvent.change(await screen.findByLabelText('Quantos bônus'), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText('Motivo (obrigatório)'), { target: { value: '  Sessão que não foi contada  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar ajuste' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('bonus_ajustar', { p_paciente_id: PACIENTE, p_valor: 50, p_motivo: 'Sessão que não foi contada' }));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledWith('Ajuste feito. Novo saldo: 235 bônus.'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Ajustar bônus' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Tirar bônus' }));
    fireEvent.change(screen.getByLabelText('Quantos bônus'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Motivo (obrigatório)'), { target: { value: 'Lançado em duplicidade' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar ajuste' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('bonus_ajustar', { p_paciente_id: PACIENTE, p_valor: -10, p_motivo: 'Lançado em duplicidade' }));
  });

  it('o servidor recusa (saldo curto): mostra a mensagem e deixa a janela aberta', async () => {
    banco({ bonus_do_cliente_da_equipe: gaveta(), bonus_ajustar: erroDoServidor('saldo_insuficiente', 'P0001') });
    render(noQuery(<BonusNaGaveta pacienteId={PACIENTE} />));
    fireEvent.click(await screen.findByRole('button', { name: 'Ajustar bônus' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Tirar bônus' }));
    fireEvent.change(screen.getByLabelText('Quantos bônus'), { target: { value: '900' } });
    fireEvent.change(screen.getByLabelText('Motivo (obrigatório)'), { target: { value: 'Correção de saldo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar ajuste' }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith('O cliente não tem tantos bônus para tirar.'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('Regras e catálogo (administrador)', () => {
  function programa(extra: Partial<ProgramaDeBonus> = {}): ProgramaDeBonus {
    return {
      id: 'p1', ativo: false, desde: null, validade_meses: 12, teto_mensal: 200, desconto_maximo_pct: 10, pedido_validade_dias: 7, valor_do_bonus: 0.2,
      v_carimbo: 5, v_mes_completo: 20, v_mes_sem_faltar: 15, v_pagamento: 5, max_pagamentos_mes: 8,
      v_nivel_bronze: 50, v_nivel_prata: 100, v_nivel_ouro: 200, v_nivel_platina: 300, v_nivel_diamante: 500, meta: 6, ...extra,
    };
  }
  const ITENS: ItemDoCatalogo[] = [
    { id: 'i1', nome: 'Café', descricao: null, tipo: 'brinde', custo: 30, desconto_pct: null, quem_entrega: 'Recepção', limite_qtd: null, limite_periodo: null, ativo: true, ordem: 1 },
    { id: 'i2', nome: 'Desconto de 10% numa sessão', descricao: null, tipo: 'desconto', custo: 100, desconto_pct: 10, quem_entrega: 'Profissional', limite_qtd: 1, limite_periodo: 'mes', ativo: true, ordem: 2 },
    { id: 'i3', nome: 'Aula de musculação', descricao: null, tipo: 'sessao', custo: 600, desconto_pct: null, quem_entrega: 'Musculação', limite_qtd: null, limite_periodo: null, ativo: false, ordem: 3 },
  ];
  const dados = (p: Partial<ProgramaDeBonus> = {}): ProgramaComCatalogo => ({ programa: programa(p), itens: ITENS });

  function abrir() {
    return render(noQuery(<ConfiguracoesBonus />, '/configuracoes/bonus'));
  }

  it('mostra as regras de exemplo, o catálogo e as contas de custo', async () => {
    banco({ bonus_programa_obter: dados() });
    abrir();
    expect(await screen.findByRole('heading', { name: 'Bônus do cliente' })).toBeInTheDocument();
    expect(screen.getByLabelText('Carimbo do cartão', { exact: false })).toHaveValue('5');
    expect(screen.getByLabelText('Teto de ganho por mês', { exact: false })).toHaveValue('200');
    expect(screen.getByLabelText('Quanto custa 1 bônus para você, em média', { exact: false })).toHaveValue('0,2');
    const tabela = screen.getByRole('table', { name: 'Itens que o cliente pode trocar por bônus' });
    expect(within(tabela).getByText('Café')).toBeInTheDocument();
    expect(within(tabela).getByText('1 por mês')).toBeInTheDocument();
    expect(within(tabela).getByRole('switch', { name: 'Aula de musculação: disponível para o cliente' })).not.toBeChecked();
    expect(screen.getByText('85 bônus')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Programa de bônus ligado' })).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Salvar regras' })).toBeDisabled();
  });

  it('quem não é o administrador recebe o aviso e o caminho para as trocas', async () => {
    banco({ bonus_programa_obter: erroDoServidor('so_administrador', '42501') });
    abrir();
    expect(await screen.findByText(/Só o administrador da clínica define as regras dos bônus/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Abrir as trocas' })).toHaveAttribute('href', '/cartoes-dos-clientes?visao=trocas');
    expect(screen.queryByRole('button', { name: 'Salvar regras' })).toBeNull();
  });

  it('número fora da faixa trava o salvamento e lista o que corrigir', async () => {
    banco({ bonus_programa_obter: dados() });
    abrir();
    fireEvent.change(await screen.findByLabelText('Validade dos bônus', { exact: false }), { target: { value: '99' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar regras' }));
    expect(await screen.findByText('Antes de salvar, corrija:')).toBeInTheDocument();
    expect(h.erro).toHaveBeenCalledWith('Confira os campos marcados em vermelho.');
    expect(h.rpc).not.toHaveBeenCalledWith('bonus_programa_salvar', expect.anything());
  });

  it('salvar manda todos os campos como número, com o programa ainda desligado', async () => {
    banco({ bonus_programa_obter: dados(), bonus_programa_salvar: dados({ v_carimbo: 7 }) });
    abrir();
    fireEvent.change(await screen.findByLabelText('Carimbo do cartão', { exact: false }), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar regras' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('bonus_programa_salvar', expect.objectContaining({ p_dados: expect.objectContaining({ ativo: false, v_carimbo: 7, valor_do_bonus: 0.2, validade_meses: 12 }) })));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledWith('Regras salvas. O programa está desligado.'));
  });

  it('ligar o programa pede confirmação e só então salva', async () => {
    banco({ bonus_programa_obter: dados(), bonus_programa_salvar: dados({ ativo: true, desde: '2026-12-23' }) });
    abrir();
    fireEvent.click(await screen.findByRole('switch', { name: 'Programa de bônus ligado' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar regras' }));
    expect(await screen.findByText('Ligar o programa de bônus?')).toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalledWith('bonus_programa_salvar', expect.anything());
    fireEvent.click(screen.getByRole('button', { name: 'Ligar e salvar' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('bonus_programa_salvar', expect.objectContaining({ p_dados: expect.objectContaining({ ativo: true }) })));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledWith('Regras salvas.'));
  });

  it('desligar um item do catálogo salva na hora, só o campo ativo', async () => {
    banco({ bonus_programa_obter: dados(), bonus_item_salvar: { id: 'i1', itens: ITENS } });
    abrir();
    fireEvent.click(await screen.findByRole('switch', { name: 'Café: disponível para o cliente' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('bonus_item_salvar', { p_item: { id: 'i1', ativo: false } }));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledWith('Café saiu do catálogo. Pedidos já feitos continuam valendo.'));
  });

  it('novo item: valida na tela e depois cria pelo servidor', async () => {
    banco({ bonus_programa_obter: dados(), bonus_item_salvar: { id: 'novo', itens: ITENS } });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: '+ Novo item' }));
    const janela = await screen.findByRole('dialog');
    fireEvent.click(within(janela).getByRole('button', { name: 'Salvar item' }));
    expect(await within(janela).findByText('Dê um nome de 2 a 60 letras.')).toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalledWith('bonus_item_salvar', expect.anything());

    fireEvent.change(within(janela).getByLabelText('Nome'), { target: { value: 'Garrafa de água' } });
    fireEvent.change(within(janela).getByLabelText('Custo em bônus'), { target: { value: '80' } });
    fireEvent.click(within(janela).getByRole('button', { name: 'Salvar item' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('bonus_item_salvar', {
      p_item: { nome: 'Garrafa de água', descricao: null, tipo: 'brinde', custo: 80, desconto_pct: null, quem_entrega: 'Recepção', limite_qtd: null, limite_periodo: null, ativo: true },
    }));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledWith('Item criado no catálogo.'));
  });

  it('desconto acima do máximo das regras gerais não é enviado', async () => {
    banco({ bonus_programa_obter: dados() });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: '+ Novo item' }));
    const janela = await screen.findByRole('dialog');
    fireEvent.change(within(janela).getByLabelText('Nome'), { target: { value: 'Desconto grande' } });
    fireEvent.change(within(janela).getByLabelText('Tipo'), { target: { value: 'desconto' } });
    fireEvent.change(within(janela).getByLabelText('Custo em bônus'), { target: { value: '200' } });
    fireEvent.change(within(janela).getByLabelText('Desconto (%)'), { target: { value: '25' } });
    fireEvent.click(within(janela).getByRole('button', { name: 'Salvar item' }));
    expect(await within(janela).findByText(/O desconto máximo por sessão é 10%/)).toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalledWith('bonus_item_salvar', expect.anything());
  });

  it('editar um item abre a janela com os valores dele', async () => {
    banco({ bonus_programa_obter: dados() });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Editar Desconto de 10% numa sessão' }));
    const janela = await screen.findByRole('dialog');
    expect(within(janela).getByRole('heading', { name: 'Editar item' })).toBeInTheDocument();
    expect(within(janela).getByLabelText('Nome')).toHaveValue('Desconto de 10% numa sessão');
    expect(within(janela).getByLabelText('Desconto (%)')).toHaveValue('10');
    expect(within(janela).getByLabelText('Limite (quantas vezes)')).toHaveValue('1');
  });
});
