import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';

// Cartão no perfil do cliente e página "Cartões dos clientes".
// O banco é falso: as telas só conversam com ele por funções (rpc), e é isso que se confere aqui.

const h = vi.hoisted(() => ({
  rpc: vi.fn(),
  navegar: vi.fn(),
  sucesso: vi.fn(),
  erro: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { rpc: (nome: string, args?: Record<string, unknown>) => h.rpc(nome, args) },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
vi.mock('sonner', () => ({ toast: { success: (...a: unknown[]) => h.sucesso(...a), error: (...a: unknown[]) => h.erro(...a) } }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock('react-router-dom', async (original) => ({
  ...(await original<typeof import('react-router-dom')>()),
  useNavigate: () => h.navegar,
}));

import CartaoNoPerfil from '@/components/cartao/CartaoNoPerfil';
import CartoesDosClientes from '@/pages/CartoesDosClientes';
import type { CartaoDaEquipe, ItemDoCartao, ListaDeCartoes, PacoteDoItem } from '@/lib/cartaoDaEquipe';

const PACIENTE = '30000000-0000-4000-8000-000000000001';
const SEM_PACOTE: PacoteDoItem = { situacao: 'sem_pacote', restantes: null, total: null, valido_ate: null, sem_cobranca: 0 };

function noQuery(filhos: ReactNode) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={cliente}>
      <MemoryRouter>{filhos}</MemoryRouter>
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

function cartao(parte: Partial<CartaoDaEquipe> = {}): CartaoDaEquipe {
  return {
    mes: '2026-12-01', meta: 6, dias_de_pausa: 10, total: 4,
    carimbos: [
      { tipo: 'sessao', data: '2026-12-03' }, { tipo: 'checkin', data: '2026-12-07' },
      { tipo: 'treino', data: '2026-12-10' }, { tipo: 'myid', data: '2026-12-12' },
    ],
    mes_completo: false, dias_restantes: 8, sequencia: 4, nivel: 'prata', proximo_nivel: 'ouro', meses_para_proximo: 2, pausado: false,
    niveis: [{ chave: 'bronze', meses: 1 }, { chave: 'prata', meses: 3 }, { chave: 'ouro', meses: 6 }, { chave: 'platina', meses: 9 }, { chave: 'diamante', meses: 12 }],
    meses: [
      { mes: '2026-12-01', total: 4, completo: false, pausado: false },
      { mes: '2026-11-01', total: 6, completo: true, pausado: false },
    ],
    alcancados: { bronze: '2026-07-01', prata: '2026-09-01' },
    pausado_desde: null, situacao: 'andamento', faltam: 2,
    paciente: { id: PACIENTE, nome: 'Helena', sobrenome: 'Prado', profissional_id: 'u1', profissional_nome: 'Rodrigo Alves', cliente_desde: '2026-01-10' },
    beneficios: [
      { chave: 'relatorio', nivel: 'prata', meses: 3, liberado: true, liberado_em: '2026-09-01', entregue: false, entregue_em: null, entregue_por: null, ultima_entrega: null },
      { chave: 'prioridade', nivel: 'ouro', meses: 6, liberado: false, liberado_em: null, entregue: false, entregue_em: null, entregue_por: null, ultima_entrega: null },
      { chave: 'reavaliacao', nivel: 'platina', meses: 9, liberado: false, liberado_em: null, entregue: false, entregue_em: null, entregue_por: null, ultima_entrega: null },
    ],
    pacote: {
      paciente_id: PACIENTE, situacao: 'em_dia', restantes: 4, total: 10, valido_ate: '2027-03-30', pacote_nome: 'Pacote de 10 sessões',
      profissional_nome: 'Rodrigo Alves', sem_cobranca: 0,
    },
    ...parte,
  };
}

describe('Cartão no perfil do cliente', () => {
  beforeEach(() => { h.rpc.mockReset(); h.navegar.mockReset(); h.sucesso.mockReset(); h.erro.mockReset(); });

  it('mostra nível, mês, benefícios, últimos 12 meses e o pacote como no desenho', async () => {
    banco({ cartao_cuidado_da_equipe: cartao() });
    render(noQuery(<CartaoNoPerfil pacienteId={PACIENTE} />));

    expect(await screen.findByText('4 meses seguidos')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Nível do cliente' })).getAllByText('Prata').length).toBeGreaterThan(0);
    expect(screen.getByText('Chega ao Ouro com mais 2 meses completos: dezembro e janeiro.')).toBeInTheDocument();
    expect(screen.getByText('Dezembro de 2026')).toBeInTheDocument();
    expect(screen.getByText('Faltam 2 · restam 8 dias')).toBeInTheDocument();
    expect(screen.getAllByText('Carimbo livre')).toHaveLength(2);
    expect(screen.getByText('03/12')).toBeInTheDocument();
    expect(screen.getByText('Cada carimbo vem de um registro do app. Ninguém marca à mão, nem o cliente nem a equipe.')).toBeInTheDocument();
    expect(screen.getByText('Relatório de evolução de dezembro')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Marcar dezembro como entregue' })).toBeInTheDocument();
    expect(screen.getAllByText('Ainda não')).toHaveLength(2);
    expect(screen.getByLabelText('dez: mês atual, 4/6')).toBeInTheDocument();
    expect(screen.getByLabelText('nov: mês completo')).toBeInTheDocument();
    expect(screen.getByText('Crédito de sessões: pacote')).toBeInTheDocument();
    expect(screen.getByText('Pacote ativo')).toBeInTheDocument();
    expect(screen.getByText(/restantes/)).toBeInTheDocument();
    expect(screen.getByText('Este é o saldo que vale para fazer sessões. O cartão não dá sessão grátis nem desconto.')).toBeInTheDocument();
    expect(h.rpc).toHaveBeenCalledWith('cartao_cuidado_da_equipe', { p_paciente_id: PACIENTE });
  });

  it('"Ver todos os cartões" leva à página dos cartões', async () => {
    banco({ cartao_cuidado_da_equipe: cartao() });
    render(noQuery(<CartaoNoPerfil pacienteId={PACIENTE} />));
    await screen.findByText('4 meses seguidos');
    fireEvent.click(screen.getAllByRole('button', { name: 'Ver todos os cartões' })[0]);
    expect(h.navegar).toHaveBeenCalledWith('/cartoes-dos-clientes');
  });

  it('marcar o benefício chama o servidor com o cliente e o benefício, e avisa que foi entregue', async () => {
    let entregue = false;
    banco({
      cartao_cuidado_da_equipe: () => cartao({
        beneficios: cartao().beneficios.map(b => (b.chave === 'relatorio' && entregue
          ? { ...b, entregue: true, entregue_em: '2026-12-24T12:00:00+00:00', entregue_por: 'Rodrigo Alves' } : b)),
      }),
      marcar_beneficio_entregue: () => { entregue = true; return { entregue: true, mes: '2026-12-01' }; },
    });
    render(noQuery(<CartaoNoPerfil pacienteId={PACIENTE} />));
    fireEvent.click(await screen.findByRole('button', { name: 'Marcar dezembro como entregue' }));

    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('marcar_beneficio_entregue', { p_paciente_id: PACIENTE, p_beneficio: 'relatorio' }));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledTimes(1));
    expect(h.sucesso.mock.calls[0][0]).toBe('Relatório de evolução de dezembro marcado como entregue.');
    expect(await screen.findByText('Entregue em 24/12 por Rodrigo Alves. Vale para dezembro.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Desfazer' })).toBeInTheDocument();
  });

  it('marcar outro benefício envia a chave dele, não a do relatório', async () => {
    banco({
      cartao_cuidado_da_equipe: cartao({
        beneficios: cartao().beneficios.map(b => (b.chave === 'prioridade' ? { ...b, liberado: true, liberado_em: '2026-12-01' } : b)),
      }),
      marcar_beneficio_entregue: { entregue: true, mes: '2026-12-01' },
    });
    render(noQuery(<CartaoNoPerfil pacienteId={PACIENTE} />));
    const secao = await screen.findByRole('region', { name: 'Benefícios' });
    const botoes = within(secao).getAllByRole('button', { name: 'Marcar dezembro como entregue' });
    expect(botoes).toHaveLength(2);
    fireEvent.click(botoes[1]);
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('marcar_beneficio_entregue', { p_paciente_id: PACIENTE, p_beneficio: 'prioridade' }));
    expect(h.sucesso.mock.calls[0][0]).toBe('Prioridade para escolher horário marcado como entregue.');
  });

  it('as barras mostram o quanto do mês e do pacote já foi', async () => {
    banco({ cartao_cuidado_da_equipe: cartao() });
    render(noQuery(<CartaoNoPerfil pacienteId={PACIENTE} />));
    await screen.findByText('4 meses seguidos');
    const preenchido = (nome: string) => {
      const indicador = screen.getByRole('progressbar', { name: nome }).firstElementChild as HTMLElement;
      return 100 - Number(/translateX\(-([\d.]+)%\)/.exec(indicador.style.transform)?.[1]);
    };
    expect(preenchido('4 de 6 carimbos')).toBeCloseTo(66.67, 1);
    expect(preenchido('4 de 10 sessões restantes')).toBeCloseTo(40, 1);
  });

  it('desfazer a entrega chama o servidor', async () => {
    banco({
      cartao_cuidado_da_equipe: cartao({
        beneficios: cartao().beneficios.map(b => (b.chave === 'relatorio'
          ? { ...b, entregue: true, entregue_em: '2026-12-24T12:00:00+00:00', entregue_por: 'Rodrigo Alves' } : b)),
      }),
      desfazer_beneficio_entregue: { entregue: false, mes: '2026-12-01' },
    });
    render(noQuery(<CartaoNoPerfil pacienteId={PACIENTE} />));
    fireEvent.click(await screen.findByRole('button', { name: 'Desfazer' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('desfazer_beneficio_entregue', { p_paciente_id: PACIENTE, p_beneficio: 'relatorio' }));
  });

  it('se o servidor recusar a marcação, avisa que nada foi gravado', async () => {
    banco({
      cartao_cuidado_da_equipe: cartao(),
      marcar_beneficio_entregue: erroDoServidor('beneficio_nao_liberado', 'P0001'),
    });
    render(noQuery(<CartaoNoPerfil pacienteId={PACIENTE} />));
    fireEvent.click(await screen.findByRole('button', { name: 'Marcar dezembro como entregue' }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledTimes(1));
    expect(h.erro.mock.calls[0][0]).toContain('Nada foi gravado');
    expect(h.sucesso).not.toHaveBeenCalled();
  });

  it('colega ou recepção (servidor recusa): só uma nota curta, sem números do cartão', async () => {
    banco({ cartao_cuidado_da_equipe: erroDoServidor('sem acesso', '42501') });
    render(noQuery(<CartaoNoPerfil pacienteId={PACIENTE} />));
    expect(await screen.findByText('O cartão deste cliente é visto só pelo profissional que atende e pelo administrador da clínica.')).toBeInTheDocument();
    expect(screen.queryByText('Crédito de sessões: pacote')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('outro erro do servidor: aviso com "Tentar de novo"', async () => {
    banco({ cartao_cuidado_da_equipe: erroDoServidor('falhou') });
    render(noQuery(<CartaoNoPerfil pacienteId={PACIENTE} />));
    expect(await screen.findByRole('alert', {}, { timeout: 6000 })).toHaveTextContent('Não consegui carregar o cartão agora');
    banco({ cartao_cuidado_da_equipe: cartao() });
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('4 meses seguidos')).toBeInTheDocument();
  }, 15000);


  it('cartão em pausa e cliente sem nível', async () => {
    banco({
      cartao_cuidado_da_equipe: cartao({
        nivel: null, sequencia: 0, pausado: true, situacao: 'pausa', pausado_desde: '2026-12-01', proximo_nivel: 'bronze', meses_para_proximo: 1,
        carimbos: [], total: 0, faltam: 6,
        pacote: { ...cartao().pacote, situacao: 'sem_pacote', restantes: null, total: null, sem_cobranca: 2 },
      }),
    });
    render(noQuery(<CartaoNoPerfil pacienteId={PACIENTE} />));
    expect(await screen.findByText('Sem nível ainda')).toBeInTheDocument();
    expect(screen.getByText('Cartão pausado')).toBeInTheDocument();
    expect(screen.getByText('Cartão em pausa')).toBeInTheDocument();
    expect(screen.getAllByText('Carimbo livre')).toHaveLength(6);
    expect(screen.getByText(/2 sessões sem cobrança/)).toBeInTheDocument();
  });
});

function item(id: string, nome: string, parte: Partial<ItemDoCartao> = {}): ItemDoCartao {
  return {
    paciente_id: id, nome, sobrenome: 'Teste', profissional_id: 'u1', profissional_nome: 'Rodrigo Alves',
    sequencia: 4, nivel: 'prata', total: 4, meta: 6, faltam: 2, mes_completo: false, pausado: false, pausado_desde: null,
    situacao: 'andamento', ultimo_carimbo: { data: '2026-12-12', tipo: 'myid' }, pacote: SEM_PACOTE, beneficios_pendentes: [],
    ...parte,
  };
}

function lista(itens: ItemDoCartao[], parte: Partial<ListaDeCartoes> = {}): ListaDeCartoes {
  return {
    escopo: 'meus', clinica_toda: false, mes: '2026-12-01', meta: 6, dias_restantes: 8, total_clientes: itens.length, truncado: false,
    niveis: [{ chave: 'bronze', meses: 1 }, { chave: 'prata', meses: 3 }, { chave: 'ouro', meses: 6 }, { chave: 'platina', meses: 9 }, { chave: 'diamante', meses: 12 }],
    itens, ...parte,
  };
}

const BASE: ItemDoCartao[] = [
  item('a', 'Helena', { sobrenome: 'Prado', beneficios_pendentes: ['relatorio'],
    pacote: { situacao: 'em_dia', restantes: 4, total: 10, valido_ate: '2027-03-30', sem_cobranca: 0 } }),
  item('b', 'Marcos', { sobrenome: 'Teixeira', profissional_id: 'u2', profissional_nome: 'Beatriz Lima', nivel: 'ouro', sequencia: 7, situacao: 'completo', mes_completo: true, total: 6, faltam: 0,
    pacote: { situacao: 'acabando', restantes: 1, total: 10, valido_ate: '2027-03-30', sem_cobranca: 0 } }),
  item('c', 'Paula', { sobrenome: 'Nunes', nivel: 'bronze', sequencia: 1, situacao: 'risco', total: 1, faltam: 5, pacote: { ...SEM_PACOTE, sem_cobranca: 1 } }),
  item('d', 'Lúcia', { sobrenome: 'Fontes', profissional_id: 'u2', profissional_nome: 'Beatriz Lima', situacao: 'pausa', pausado: true, pausado_desde: '2026-12-01',
    pacote: { situacao: 'convenio', restantes: null, total: null, valido_ate: null, sem_cobranca: 0 } }),
  item('e', 'Davi', { sobrenome: 'Moreira', nivel: null, sequencia: 0, situacao: 'comecando', total: 2, faltam: 4 }),
];

function pagina() {
  return render(noQuery(<CartoesDosClientes />));
}

describe('Página Cartões dos clientes', () => {
  beforeEach(() => { h.rpc.mockReset(); h.navegar.mockReset(); h.sucesso.mockReset(); h.erro.mockReset(); });

  it('mostra os quadros de nível, os filtros com contagem e a tabela', async () => {
    banco({ cartoes_dos_clientes: lista(BASE) });
    pagina();
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Cartões dos clientes' })).toBeInTheDocument();
    expect(screen.getByText('Ainda sem mês completo')).toBeInTheDocument();
    const quadro = (chave: string) => within(screen.getByRole('group', { name: chave }));
    expect(quadro('Sem nível').getByText('1')).toBeInTheDocument();
    expect(quadro('Bronze').getByText('1 mês seguido')).toBeInTheDocument();
    expect(quadro('Prata').getByText('2')).toBeInTheDocument();
    expect(quadro('Prata').getByText('3 meses seguidos')).toBeInTheDocument();
    expect(quadro('Ouro').getByText('1')).toBeInTheDocument();
    expect(quadro('Platina').getByText('0')).toBeInTheDocument();
    expect(quadro('Platina').getByText('9 meses seguidos')).toBeInTheDocument();
    expect(quadro('Diamante').getByText('12 meses seguidos')).toBeInTheDocument();
    const tabela = screen.getByRole('table');
    expect(within(tabela).getAllByRole('row')).toHaveLength(1 + BASE.length);
    expect(within(tabela).getByText('Helena Prado')).toBeInTheDocument();
    expect(within(tabela).getByText('restam 4 de 10')).toBeInTheDocument();
    expect(within(tabela).getByText('Acabando: resta 1')).toBeInTheDocument();
    expect(within(tabela).getByText('1 sessão sem cobrança')).toBeInTheDocument();
    expect(within(tabela).getByText('Convênio')).toBeInTheDocument();
    expect(within(tabela).getByText('Pode perder a sequência')).toBeInTheDocument();
    expect(within(tabela).getByText('desde 01/12')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Todos\s*5$/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Podem perder a sequência\s*1/ })).toBeInTheDocument();
    expect(screen.getByText('Mostrando 5 de 5 clientes, dos que têm mais meses seguidos para os que têm menos')).toBeInTheDocument();
    expect(h.rpc).toHaveBeenCalledWith('cartoes_dos_clientes', { p_escopo: 'meus' });
    expect(h.rpc).not.toHaveBeenCalledWith('cartoes_dos_clientes', { p_escopo: 'clinica' });
  });

  it('filtrar por "Pode perder a sequência" e por profissional, e buscar por nome sem acento', async () => {
    banco({ cartoes_dos_clientes: lista(BASE) });
    pagina();
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: /Podem perder a sequência\s*1/ }));
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(2);
    expect(within(screen.getByRole('table')).getByText('Paula Nunes')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Todos\s*5$/ }));
    fireEvent.change(screen.getByLabelText('Filtrar por profissional'), { target: { value: 'u2' } });
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(3);

    fireEvent.change(screen.getByLabelText('Filtrar por profissional'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Buscar cliente'), { target: { value: 'lucia' } });
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(2);
    fireEvent.change(screen.getByLabelText('Buscar cliente'), { target: { value: 'ninguem' } });
    expect(screen.getByText('Nenhum cliente encontrado com este filtro ou esta busca.')).toBeInTheDocument();
  });

  it('"Mostrar mais 20" aparece só quando passa de 20 e libera o resto', async () => {
    const muitos = Array.from({ length: 45 }, (_, i) => item(`x${i}`, `Cliente${String(i).padStart(2, '0')}`));
    banco({ cartoes_dos_clientes: lista(muitos) });
    pagina();
    await screen.findByRole('table');
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(21);
    expect(screen.getByText(/^Mostrando 20 de 45 clientes/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar mais 20' }));
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(41);
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar mais 20' }));
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(46);
    expect(screen.queryByRole('button', { name: 'Mostrar mais 20' })).not.toBeInTheDocument();
  });

  it('"Ver cartão" abre o perfil do cliente', async () => {
    banco({ cartoes_dos_clientes: lista(BASE) });
    pagina();
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'Ver o cartão de Marcos Teixeira' }));
    expect(h.navegar).toHaveBeenCalledWith('/pacientes/b');
  });

  it('"Clínica toda" só aparece para o administrador e busca a lista da clínica', async () => {
    banco({ cartoes_dos_clientes: (args) => (args?.p_escopo === 'clinica' ? lista(BASE, { escopo: 'clinica', clinica_toda: true }) : lista(BASE.slice(0, 2), { clinica_toda: true })) });
    pagina();
    await screen.findByRole('table');
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Clínica toda' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('cartoes_dos_clientes', { p_escopo: 'clinica' }));
    await waitFor(() => expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(6));
    fireEvent.click(screen.getByRole('button', { name: 'Meus clientes' }));
    await waitFor(() => expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(3));
  });

  it('quem não é administrador não vê a escolha entre "Meus clientes" e "Clínica toda"', async () => {
    banco({ cartoes_dos_clientes: lista(BASE) });
    pagina();
    await screen.findByRole('table');
    expect(screen.queryByRole('button', { name: 'Clínica toda' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Meus clientes' })).not.toBeInTheDocument();
  });

  it('benefícios para entregar: marcar chama o servidor e a linha some quando a lista atualiza', async () => {
    let entregue = false;
    banco({
      cartoes_dos_clientes: () => lista(BASE.map(i => (i.paciente_id === 'a' && entregue ? { ...i, beneficios_pendentes: [] } : i))),
      marcar_beneficio_entregue: () => { entregue = true; return { entregue: true, mes: '2026-12-01' }; },
    });
    pagina();
    const secao = await screen.findByRole('region', { name: 'Benefícios para entregar' });
    expect(within(secao).getByText('Relatório de evolução de dezembro')).toBeInTheDocument();
    fireEvent.click(within(secao).getByRole('button', { name: 'Marcar como entregue: Relatório de evolução de dezembro, de Helena Prado' }));

    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('marcar_beneficio_entregue', { p_paciente_id: 'a', p_beneficio: 'relatorio' }));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledTimes(1));
    expect(await within(secao).findByText('Nenhum benefício para entregar neste mês.')).toBeInTheDocument();
  });

  const DOIS_BENEFICIOS: ItemDoCartao[] = [
    item('a', 'Helena', { sobrenome: 'Prado', beneficios_pendentes: ['relatorio'] }),
    item('b', 'Marcos', { sobrenome: 'Teixeira', profissional_id: 'u2', profissional_nome: 'Beatriz Lima', nivel: 'platina', sequencia: 10,
      beneficios_pendentes: ['prioridade'], pacote: { ...SEM_PACOTE, sem_cobranca: 1 } }),
  ];

  it('marcar entrega o benefício do cliente em que se clicou, não de outro', async () => {
    banco({ cartoes_dos_clientes: lista(DOIS_BENEFICIOS), marcar_beneficio_entregue: { entregue: true, mes: '2026-12-01' } });
    pagina();
    const secao = await screen.findByRole('region', { name: 'Benefícios para entregar' });
    fireEvent.click(within(secao).getByRole('button', { name: 'Marcar como entregue: Prioridade para escolher horário, de Marcos Teixeira' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('marcar_beneficio_entregue', { p_paciente_id: 'b', p_beneficio: 'prioridade' }));
    expect(h.rpc).not.toHaveBeenCalledWith('marcar_beneficio_entregue', { p_paciente_id: 'a', p_beneficio: 'relatorio' });
  });

  it('a lista de benefícios não segue o filtro da tabela, mas segue o profissional escolhido', async () => {
    banco({ cartoes_dos_clientes: lista(DOIS_BENEFICIOS) });
    pagina();
    const secao = await screen.findByRole('region', { name: 'Benefícios para entregar' });
    expect(within(secao).getAllByRole('button', { name: /Marcar como entregue/ })).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: /Sessão sem cobrança\s*1/ }));
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(2);
    expect(within(secao).getAllByRole('button', { name: /Marcar como entregue/ })).toHaveLength(2);

    fireEvent.change(screen.getByLabelText('Filtrar por profissional'), { target: { value: 'u1' } });
    expect(within(secao).getAllByRole('button', { name: /Marcar como entregue/ })).toHaveLength(1);
    expect(within(secao).getByText('Relatório de evolução de dezembro')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Filtrar por profissional'), { target: { value: 'u2' } });
    expect(within(secao).getAllByRole('button', { name: /Marcar como entregue/ })).toHaveLength(1);
    expect(within(secao).getByText('Prioridade para escolher horário')).toBeInTheDocument();
  });

  it('ao trocar entre "Meus clientes" e "Clínica toda", filtro, profissional e busca voltam ao começo', async () => {
    banco({ cartoes_dos_clientes: (args) => lista(BASE, { escopo: args?.p_escopo as 'meus' | 'clinica', clinica_toda: true }) });
    pagina();
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: /Cartão em pausa\s*1/ }));
    fireEvent.change(screen.getByLabelText('Filtrar por profissional'), { target: { value: 'u2' } });
    fireEvent.change(screen.getByLabelText('Buscar cliente'), { target: { value: 'lucia' } });
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Clínica toda' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('cartoes_dos_clientes', { p_escopo: 'clinica' }));
    await waitFor(() => expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(6));
    expect(screen.getByRole('button', { name: /^Todos\s*5$/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Filtrar por profissional')).toHaveValue('');
    expect(screen.getByLabelText('Buscar cliente')).toHaveValue('');
  });

  it('erro ao marcar: avisa e a linha continua', async () => {
    banco({ cartoes_dos_clientes: lista(BASE), marcar_beneficio_entregue: erroDoServidor('falhou') });
    pagina();
    const secao = await screen.findByRole('region', { name: 'Benefícios para entregar' });
    fireEvent.click(within(secao).getByRole('button', { name: /Marcar como entregue/ }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledTimes(1));
    expect(within(secao).getByText('Relatório de evolução de dezembro')).toBeInTheDocument();
  });

  it('com mais de 6 benefícios, mostra 6 e "Ver todos"', async () => {
    const muitos = Array.from({ length: 8 }, (_, i) => item(`y${i}`, `Cliente${i}`, { beneficios_pendentes: ['relatorio'] }));
    banco({ cartoes_dos_clientes: lista(muitos) });
    pagina();
    const secao = await screen.findByRole('region', { name: 'Benefícios para entregar' });
    expect(within(secao).getAllByRole('button', { name: /Marcar como entregue/ })).toHaveLength(6);
    fireEvent.click(within(secao).getByRole('button', { name: 'Ver todos (8)' }));
    expect(within(secao).getAllByRole('button', { name: /Marcar como entregue/ })).toHaveLength(8);
    expect(within(secao).getByRole('button', { name: 'Mostrar menos' })).toBeInTheDocument();
  });

  it('sem clientes: mensagem própria; lista cortada em 500: aviso', async () => {
    banco({ cartoes_dos_clientes: lista([]) });
    const { unmount } = pagina();
    expect(await screen.findByText(/Você ainda não tem clientes ativos/)).toBeInTheDocument();
    unmount();
    banco({ cartoes_dos_clientes: lista(BASE, { truncado: true, total_clientes: 730 }) });
    pagina();
    expect(await screen.findByRole('status')).toHaveTextContent('730 clientes');
  });

  it('erro do servidor: aviso com "Tentar de novo"', async () => {
    banco({ cartoes_dos_clientes: erroDoServidor('falhou') });
    pagina();
    expect(await screen.findByRole('alert')).toHaveTextContent('Não consegui carregar os cartões agora');
    banco({ cartoes_dos_clientes: lista(BASE) });
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });
});
