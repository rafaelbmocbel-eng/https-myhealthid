import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';

// Piloto do bônus: o administrador liga o programa só para os clientes que escolher.
// O banco é falso: as telas só conversam com ele por funções (rpc), e é isso que se confere aqui. Os nomes são inventados.

const h = vi.hoisted(() => ({ rpc: vi.fn(), sucesso: vi.fn(), erro: vi.fn() }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { rpc: (nome: string, args?: Record<string, unknown>) => h.rpc(nome, args) },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
vi.mock('sonner', () => ({ toast: { success: (...a: unknown[]) => h.sucesso(...a), error: (...a: unknown[]) => h.erro(...a) } }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

import BonusNaGaveta from '@/components/cartao/BonusNaGaveta';
import ConfiguracoesBonus from '@/pages/ConfiguracoesBonus';
import type {
  BonusNaGaveta as BonusDaGaveta, CandidatoAoPiloto, ClienteDoPiloto, ItemDoCatalogo, PilotoDoBonus, ProgramaComCatalogo, ProgramaDeBonus,
} from '@/lib/bonusDaEquipe';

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

beforeEach(() => {
  h.rpc.mockReset();
  h.sucesso.mockReset();
  h.erro.mockReset();
});

const ITENS: ItemDoCatalogo[] = [
  { id: 'i1', nome: 'Café', descricao: null, tipo: 'brinde', custo: 30, desconto_pct: null, quem_entrega: 'Recepção', limite_qtd: null, limite_periodo: null, ativo: true, ordem: 1 },
];

function programa(extra: Partial<ProgramaDeBonus> = {}): ProgramaDeBonus {
  return {
    id: 'p1', ativo: false, desde: null, validade_meses: 12, teto_mensal: 200, desconto_maximo_pct: 10, pedido_validade_dias: 7, valor_do_bonus: 0.2,
    v_carimbo: 5, v_mes_completo: 20, v_mes_sem_faltar: 15, v_pagamento: 5, max_pagamentos_mes: 8,
    v_nivel_bronze: 50, v_nivel_prata: 100, v_nivel_ouro: 200, v_nivel_platina: 300, v_nivel_diamante: 500, meta: 6, ...extra,
  };
}
const dados = (p: Partial<ProgramaDeBonus> = {}): ProgramaComCatalogo => ({ programa: programa(p), itens: ITENS });

function cliente(n: number, extra: Partial<ClienteDoPiloto> = {}): ClienteDoPiloto {
  return {
    paciente_id: `c${n}`, nome: `CLIENTE ${String(n).padStart(2, '0')}`, sobrenome: 'TESTE', profissional_nome: 'Rodrigo Alves',
    desde: '2026-12-26', saldo: n * 5, ...extra,
  };
}
const piloto = (qtd: number): PilotoDoBonus => ({ total: qtd, clientes: Array.from({ length: qtd }, (_, i) => cliente(i + 1)) });

function candidato(n: number, extra: Partial<CandidatoAoPiloto> = {}): CandidatoAoPiloto {
  return { paciente_id: `n${n}`, nome: `NOVO ${n}`, sobrenome: 'TESTE', profissional_nome: 'Beatriz Lima', classificacao: 'bronze', ...extra };
}

function abrir() {
  return render(noQuery(<ConfiguracoesBonus />, '/configuracoes/bonus'));
}

describe('Piloto do bônus nas regras (administrador)', () => {
  it('sem piloto: só a chave de quem participa e o liga/desliga, sem listas', async () => {
    banco({ bonus_programa_obter: dados() });
    abrir();
    const secao = await screen.findByRole('region', { name: 'Quem participa do bônus' });
    expect(within(secao).getByRole('button', { name: 'Todos os clientes' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(secao).getByRole('button', { name: 'Só os clientes do piloto' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('switch', { name: 'Programa de bônus ligado' })).not.toBeChecked();
    expect(screen.queryByRole('region', { name: 'Clientes do piloto' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Adicionar clientes ao piloto' })).toBeNull();
    expect(h.rpc).not.toHaveBeenCalledWith('bonus_piloto_listar', expect.anything());
  });

  it('escolher o piloto mostra o aviso, as três seções, tira os convites e avisa que ainda não foi salvo', async () => {
    banco({ bonus_programa_obter: dados(), bonus_piloto_listar: piloto(2) });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Só os clientes do piloto' }));
    expect(await screen.findByText(/só quem você escolher/)).toBeInTheDocument();
    expect(screen.getByText(/Ainda não salvo: a mudança só vale depois de Salvar regras/)).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Clientes do piloto' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Adicionar clientes ao piloto' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Como o piloto termina' })).toBeInTheDocument();
    const convites = screen.getByRole('switch', { name: 'Convites ligados' });
    expect(convites).not.toBeChecked();
    expect(convites).toBeDisabled();
    expect(screen.getByText(/Ficam desligados enquanto o piloto estiver ativo/)).toBeInTheDocument();
  });

  it('salvar com o programa desligado manda so_piloto e convites desligados, sem pedir confirmação', async () => {
    banco({ bonus_programa_obter: dados(), bonus_piloto_listar: piloto(0), bonus_programa_salvar: dados({ so_piloto: true }) });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Só os clientes do piloto' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar regras' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('bonus_programa_salvar', {
      p_dados: expect.objectContaining({ so_piloto: true, convites_ativo: false, ativo: false }),
    }));
  });

  it('programa já valendo para todos: passar para o piloto pede confirmação e só então salva', async () => {
    banco({
      bonus_programa_obter: dados({ ativo: true, desde: '2026-12-23', convites_ativo: true }), bonus_piloto_listar: piloto(0),
      bonus_programa_salvar: dados({ ativo: true, so_piloto: true }),
    });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Só os clientes do piloto' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar regras' }));
    expect(await screen.findByText('Deixar o bônus só para o piloto?')).toBeInTheDocument();
    expect(screen.getByText(/Quem não estiver no piloto deixa de ver a aba Bônus e de ganhar/)).toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalledWith('bonus_programa_salvar', expect.anything());
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar e salvar' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('bonus_programa_salvar', {
      p_dados: expect.objectContaining({ so_piloto: true, convites_ativo: false, ativo: true }),
    }));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledWith('Regras salvas. O bônus vale só para o piloto.'));
  });

  it('piloto salvo: passar para todos os clientes pede confirmação e explica que o piloto mantém o que ganhou', async () => {
    banco({
      bonus_programa_obter: dados({ ativo: true, desde: '2026-12-23', so_piloto: true, piloto_total: 2 }), bonus_piloto_listar: piloto(2),
      bonus_programa_salvar: dados({ ativo: true, desde: '2026-12-23', so_piloto: false }),
    });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Todos os clientes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar regras' }));
    expect(await screen.findByText('Abrir o bônus para todos os clientes?')).toBeInTheDocument();
    expect(screen.getByText(/mantém o que já ganhou/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar e salvar' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('bonus_programa_salvar', { p_dados: expect.objectContaining({ so_piloto: false, ativo: true }) }));
  });

  it('ligar o programa em modo piloto diz quantos clientes participam', async () => {
    banco({ bonus_programa_obter: dados({ so_piloto: true, piloto_total: 3 }), bonus_piloto_listar: piloto(3), bonus_programa_salvar: dados({ ativo: true, so_piloto: true }) });
    abrir();
    fireEvent.click(await screen.findByRole('switch', { name: 'Programa de bônus ligado' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar regras' }));
    expect(await screen.findByText('Ligar o programa de bônus?')).toBeInTheDocument();
    expect(screen.getByText(/só para os clientes do piloto \(3\)/)).toBeInTheDocument();
  });

  it('se o servidor ainda recusar piloto com convites, a tela explica a regra e não diz que salvou', async () => {
    banco({
      bonus_programa_obter: dados({ convites_ativo: true }), bonus_piloto_listar: piloto(0),
      bonus_programa_salvar: erroDoServidor('convites_so_sem_piloto', '22023'),
    });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Só os clientes do piloto' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar regras' }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith('Enquanto o piloto estiver valendo, os convites ficam desligados. Primeiro se testa o bônus.'));
    expect(h.sucesso).not.toHaveBeenCalled();
  });
});

describe('Clientes do piloto', () => {
  const noPiloto = (extra: Partial<ProgramaDeBonus> = {}) => dados({ ativo: true, desde: '2026-12-23', so_piloto: true, piloto_total: 8, ...extra });

  it('lista com dia de entrada e saldo, a etiqueta "Piloto ativo" e só 5 de 8 até "ver todos"', async () => {
    banco({ bonus_programa_obter: noPiloto(), bonus_piloto_listar: piloto(8) });
    abrir();
    const secao = await screen.findByRole('region', { name: 'Clientes do piloto' });
    expect(await within(secao).findByText('CLIENTE 01 TESTE')).toBeInTheDocument();
    expect(within(secao).getByText('Piloto ativo')).toBeInTheDocument();
    expect(within(secao).getByText(/8 clientes\. Cada um começa a ganhar bônus no dia em que entra/)).toBeInTheDocument();
    expect(within(secao).getAllByText('26/12/2026').length).toBeGreaterThan(0);
    expect(within(secao).queryByText('CLIENTE 06 TESTE')).toBeNull();
    expect(within(secao).getByText(/Mostrando 5 de 8/)).toBeInTheDocument();
    fireEvent.click(within(secao).getByRole('button', { name: 'ver todos' }));
    expect(within(secao).getByText('CLIENTE 08 TESTE')).toBeInTheDocument();
    expect(within(secao).getByText(/Mostrando todos os 8/)).toBeInTheDocument();
  });

  it('programa desligado: a etiqueta diz que o programa está desligado', async () => {
    banco({ bonus_programa_obter: noPiloto({ ativo: false }), bonus_piloto_listar: piloto(1) });
    abrir();
    const secao = await screen.findByRole('region', { name: 'Clientes do piloto' });
    expect(await within(secao).findByText('Programa desligado')).toBeInTheDocument();
  });

  it('lista vazia: explica que ninguém ganha até escolher', async () => {
    banco({ bonus_programa_obter: noPiloto({ piloto_total: 0 }), bonus_piloto_listar: piloto(0) });
    abrir();
    expect(await screen.findByText(/enquanto a lista estiver vazia, ninguém ganha bônus/)).toBeInTheDocument();
  });

  it('Tirar do piloto pede confirmação, chama o servidor com o cliente certo e avisa que o saldo fica', async () => {
    banco({ bonus_programa_obter: noPiloto(), bonus_piloto_listar: piloto(2), bonus_piloto_tirar: { total: 1 } });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Tirar CLIENTE 02 TESTE do piloto' }));
    expect(await screen.findByText('Tirar CLIENTE 02 TESTE do piloto?')).toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalledWith('bonus_piloto_tirar', expect.anything());
    fireEvent.click(screen.getByRole('button', { name: 'Tirar do piloto' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('bonus_piloto_tirar', { p_paciente: 'c2' }));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledWith('CLIENTE 02 TESTE saiu do piloto. O saldo fica guardado.'));
  });

  it('Voltar na confirmação não tira ninguém', async () => {
    banco({ bonus_programa_obter: noPiloto(), bonus_piloto_listar: piloto(2) });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Tirar CLIENTE 01 TESTE do piloto' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Voltar' }));
    await waitFor(() => expect(screen.queryByText('Tirar CLIENTE 01 TESTE do piloto?')).toBeNull());
    expect(h.rpc).not.toHaveBeenCalledWith('bonus_piloto_tirar', expect.anything());
  });

  it('cliente com pedido de troca esperando: o servidor recusa e a tela explica o que fazer', async () => {
    banco({ bonus_programa_obter: noPiloto(), bonus_piloto_listar: piloto(1), bonus_piloto_tirar: erroDoServidor('troca_pendente', 'P0001') });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Tirar CLIENTE 01 TESTE do piloto' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Tirar do piloto' }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith('Este cliente tem um pedido de troca esperando. Entregue ou recuse o pedido antes de tirar do piloto.'));
  });

  it('erro ao abrir a lista: aviso com "Tentar de novo"', async () => {
    banco({ bonus_programa_obter: noPiloto(), bonus_piloto_listar: erroDoServidor('falhou') });
    abrir();
    expect(await screen.findByText(/Não consegui abrir a lista do piloto agora/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });
});

describe('Adicionar clientes ao piloto', () => {
  const noPiloto = () => dados({ ativo: true, desde: '2026-12-23', so_piloto: true });

  it('menos de 2 letras não busca e orienta', async () => {
    banco({ bonus_programa_obter: noPiloto(), bonus_piloto_listar: piloto(0) });
    abrir();
    const campo = await screen.findByLabelText('Buscar cliente');
    expect(screen.getByText('Digite pelo menos 2 letras do nome.')).toBeInTheDocument();
    fireEvent.change(campo, { target: { value: 'n' } });
    await new Promise(r => setTimeout(r, 400));
    expect(h.rpc).not.toHaveBeenCalledWith('bonus_piloto_buscar', expect.anything());
  });

  it('busca pelo nome, marca e adiciona: manda só os marcados e limpa a seleção', async () => {
    banco({
      bonus_programa_obter: noPiloto(), bonus_piloto_listar: piloto(0),
      bonus_piloto_buscar: [candidato(1), candidato(2, { classificacao: 'inicio' })],
      bonus_piloto_adicionar: { adicionados: 2, total: 2 },
    });
    abrir();
    const secao = await screen.findByRole('region', { name: 'Adicionar clientes ao piloto' });
    expect(within(secao).getByRole('button', { name: 'Adicionar ao piloto' })).toBeDisabled();
    fireEvent.change(within(secao).getByLabelText('Buscar cliente'), { target: { value: 'novo' } });
    expect(await within(secao).findByText('NOVO 1 TESTE')).toBeInTheDocument();
    expect(h.rpc).toHaveBeenCalledWith('bonus_piloto_buscar', { p_busca: 'novo' });
    expect(within(secao).getByText('Bronze')).toBeInTheDocument();
    expect(within(secao).getByText('Início')).toBeInTheDocument();
    fireEvent.click(within(secao).getByRole('checkbox', { name: 'Marcar NOVO 1 TESTE' }));
    fireEvent.click(within(secao).getByRole('checkbox', { name: 'Marcar NOVO 2 TESTE' }));
    expect(within(secao).getByText('2 marcados')).toBeInTheDocument();
    fireEvent.click(within(secao).getByRole('button', { name: 'Adicionar ao piloto' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('bonus_piloto_adicionar', { p_pacientes: ['n1', 'n2'] }));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledWith('2 clientes entraram no piloto. Começam a ganhar bônus a partir de hoje.'));
    await waitFor(() => expect(within(secao).getByText('0 marcados')).toBeInTheDocument());
  });

  it('quem foi marcado continua na lista quando a busca muda', async () => {
    banco({
      bonus_programa_obter: noPiloto(), bonus_piloto_listar: piloto(0),
      bonus_piloto_buscar: (args?: Record<string, unknown>) => (args?.p_busca === 'novo' ? [candidato(1)] : [candidato(3)]),
    });
    abrir();
    const secao = await screen.findByRole('region', { name: 'Adicionar clientes ao piloto' });
    fireEvent.change(within(secao).getByLabelText('Buscar cliente'), { target: { value: 'novo' } });
    fireEvent.click(await within(secao).findByRole('checkbox', { name: 'Marcar NOVO 1 TESTE' }));
    fireEvent.change(within(secao).getByLabelText('Buscar cliente'), { target: { value: 'outro' } });
    expect(await within(secao).findByText('NOVO 3 TESTE')).toBeInTheDocument();
    expect(within(secao).getByRole('checkbox', { name: 'Marcar NOVO 1 TESTE' })).toBeChecked();
    expect(within(secao).getByText('1 marcado')).toBeInTheDocument();
  });

  it('busca sem resultado explica quem aparece', async () => {
    banco({ bonus_programa_obter: noPiloto(), bonus_piloto_listar: piloto(0), bonus_piloto_buscar: [] });
    abrir();
    const secao = await screen.findByRole('region', { name: 'Adicionar clientes ao piloto' });
    fireEvent.change(within(secao).getByLabelText('Buscar cliente'), { target: { value: 'zz' } });
    expect(await within(secao).findByText(/aceitaram o termo atual e ainda não estão no piloto/)).toBeInTheDocument();
  });

  it('o servidor recusa um cliente: mostra a mensagem e mantém a seleção', async () => {
    banco({
      bonus_programa_obter: noPiloto(), bonus_piloto_listar: piloto(0), bonus_piloto_buscar: [candidato(1)],
      bonus_piloto_adicionar: erroDoServidor('cliente_fora_da_equipe', '42501'),
    });
    abrir();
    const secao = await screen.findByRole('region', { name: 'Adicionar clientes ao piloto' });
    fireEvent.change(within(secao).getByLabelText('Buscar cliente'), { target: { value: 'novo' } });
    fireEvent.click(await within(secao).findByRole('checkbox', { name: 'Marcar NOVO 1 TESTE' }));
    fireEvent.click(within(secao).getByRole('button', { name: 'Adicionar ao piloto' }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith('Algum cliente escolhido não é da sua equipe ou ainda não aceitou o termo atual. Atualize a busca.'));
    expect(within(secao).getByText('1 marcado')).toBeInTheDocument();
  });
});

describe('Piloto no perfil do cliente (gaveta do cartão)', () => {
  function gaveta(extra: Partial<BonusDaGaveta> = {}): BonusDaGaveta {
    return {
      ativo: true, saldo: 35, reservado: 0, vencem: null, pedidos: [], pode_ajustar: true, extrato: [],
      programa_ligado: true, piloto: { modo: true, participa: true, desde: '2026-12-26', pode_gerir: true },
      ...extra,
    };
  }
  const fora = (pode: boolean): BonusDaGaveta => ({
    ativo: false, programa_ligado: true, piloto: { modo: true, participa: false, desde: null, pode_gerir: pode },
  });

  it('cliente no piloto: etiqueta com o dia e a chave "Participa do piloto" ligada', async () => {
    banco({ bonus_do_cliente_da_equipe: gaveta() });
    render(noQuery(<BonusNaGaveta pacienteId={PACIENTE} />));
    const bloco = await screen.findByRole('region', { name: 'Bônus do cliente' });
    expect(within(bloco).getByText('No piloto desde 26/12')).toBeInTheDocument();
    expect(within(bloco).getByRole('switch', { name: 'Participa do piloto' })).toBeChecked();
    expect(within(bloco).getByText('35')).toBeInTheDocument();
  });

  it('tirar pela chave pede confirmação e chama o servidor com o cliente do perfil', async () => {
    banco({ bonus_do_cliente_da_equipe: gaveta(), bonus_piloto_tirar: { total: 0 } });
    render(noQuery(<BonusNaGaveta pacienteId={PACIENTE} />));
    fireEvent.click(await screen.findByRole('switch', { name: 'Participa do piloto' }));
    expect(await screen.findByText('Tirar este cliente do piloto?')).toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalledWith('bonus_piloto_tirar', expect.anything());
    fireEvent.click(screen.getByRole('button', { name: 'Tirar do piloto' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('bonus_piloto_tirar', { p_paciente: PACIENTE }));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledWith('Cliente fora do piloto. O saldo fica guardado.'));
  });

  it('profissional que não é administrador vê só a etiqueta, sem a chave', async () => {
    banco({ bonus_do_cliente_da_equipe: gaveta({ pode_ajustar: false, piloto: { modo: true, participa: true, desde: '2026-12-26', pode_gerir: false } }) });
    render(noQuery(<BonusNaGaveta pacienteId={PACIENTE} />));
    const bloco = await screen.findByRole('region', { name: 'Bônus do cliente' });
    expect(within(bloco).getByText('No piloto desde 26/12')).toBeInTheDocument();
    expect(within(bloco).queryByRole('switch')).toBeNull();
  });

  it('cliente fora do piloto: explica que nada muda para ele e deixa o administrador colocar', async () => {
    banco({ bonus_do_cliente_da_equipe: fora(true), bonus_piloto_adicionar: { adicionados: 1, total: 1 } });
    render(noQuery(<BonusNaGaveta pacienteId={PACIENTE} />));
    const bloco = await screen.findByRole('region', { name: 'Bônus do cliente' });
    expect(within(bloco).getByText('Fora do piloto')).toBeInTheDocument();
    expect(within(bloco).getByText(/não vê/)).toBeInTheDocument();
    expect(within(bloco).getByText(/seguem normais/)).toBeInTheDocument();
    expect(within(bloco).getByRole('switch', { name: 'Participa do piloto' })).not.toBeChecked();
    fireEvent.click(within(bloco).getByRole('switch', { name: 'Participa do piloto' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('bonus_piloto_adicionar', { p_pacientes: [PACIENTE] }));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledWith('Cliente no piloto. Começa a ganhar bônus a partir de hoje.'));
  });

  it('cliente fora do piloto visto por quem não administra: só a etiqueta e o texto', async () => {
    banco({ bonus_do_cliente_da_equipe: fora(false) });
    render(noQuery(<BonusNaGaveta pacienteId={PACIENTE} />));
    const bloco = await screen.findByRole('region', { name: 'Bônus do cliente' });
    expect(within(bloco).getByText('Fora do piloto')).toBeInTheDocument();
    expect(within(bloco).queryByRole('switch')).toBeNull();
  });

  it('programa desligado: o bloco não aparece nem para quem está fora do piloto', async () => {
    banco({ bonus_do_cliente_da_equipe: { ativo: false, programa_ligado: false, piloto: { modo: true, participa: false, desde: null, pode_gerir: true } } });
    render(noQuery(<BonusNaGaveta pacienteId={PACIENTE} />));
    await waitFor(() => expect(h.rpc).toHaveBeenCalled());
    expect(screen.queryByRole('region', { name: 'Bônus do cliente' })).toBeNull();
  });

  it('servidor antigo (sem os campos do piloto): o bloco continua como era', async () => {
    banco({ bonus_do_cliente_da_equipe: { ativo: true, saldo: 10, pode_ajustar: true } });
    render(noQuery(<BonusNaGaveta pacienteId={PACIENTE} />));
    const bloco = await screen.findByRole('region', { name: 'Bônus do cliente' });
    expect(within(bloco).queryByRole('switch')).toBeNull();
    expect(within(bloco).queryByText(/piloto/i)).toBeNull();
  });
});
