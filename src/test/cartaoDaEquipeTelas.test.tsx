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
  supabase: {
    rpc: (nome: string, args?: Record<string, unknown>) => h.rpc(nome, args),
    // A janela "Entregar relatório" lê o cadastro e as avaliações do cliente; aqui o cliente ainda não tem avaliação.
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () => Promise.resolve({ data: { telefone: null }, error: null }),
          order: () => Promise.resolve({ data: [], error: null }),
        }),
      }),
    }),
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
vi.mock('sonner', () => ({ toast: { success: (...a: unknown[]) => h.sucesso(...a), error: (...a: unknown[]) => h.erro(...a) } }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock('react-router-dom', async (original) => ({
  ...(await original<typeof import('react-router-dom')>()),
  useNavigate: () => h.navegar,
}));

import BotaoDoCartao from '@/components/cartao/BotaoDoCartao';
import CartaoNoPerfil from '@/components/cartao/CartaoNoPerfil';
import GavetaDoCartao from '@/components/cartao/GavetaDoCartao';
import CartoesDosClientes from '@/pages/CartoesDosClientes';
import type { CartaoDaEquipe, ItemDoCartao, ListaDeCartoes, PacoteDoItem } from '@/lib/cartaoDaEquipe';

const PACIENTE = '30000000-0000-4000-8000-000000000001';
const SEM_PACOTE: PacoteDoItem = { situacao: 'sem_pacote', restantes: null, total: null, valido_ate: null, sem_cobranca: 0 };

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

const ESCADA = [
  { chave: 'inicio', pontos: 0 }, { chave: 'bronze', pontos: 1 }, { chave: 'prata', pontos: 10 },
  { chave: 'ouro', pontos: 20 }, { chave: 'platina', pontos: 40 }, { chave: 'diamante', pontos: 60 },
] as const;

/** Os mesmos campos que o servidor devolve para um total de pontos. */
function comPontos(pontos: number) {
  const i = ESCADA.reduce((achado, d, n) => (d.pontos <= pontos ? n : achado), 0);
  const proxima = ESCADA[i + 1];
  return {
    pontos, classificacao: ESCADA[i].chave, proxima_classificacao: proxima?.chave ?? null,
    pontos_para_proxima: proxima ? proxima.pontos - pontos : null,
  };
}

const CLASSIFICACOES = ESCADA.map(d => ({ chave: d.chave, pontos: d.pontos }));

function cartao(parte: Partial<CartaoDaEquipe> = {}): CartaoDaEquipe {
  return {
    mes: '2026-12-01', meta: 6, dias_de_pausa: 10, total: 4, ...comPontos(22), classificacoes: CLASSIFICACOES,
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

  it('mostra classificação, mês, benefícios, últimos 12 meses e o pacote como no desenho', async () => {
    banco({ cartao_cuidado_da_equipe: cartao() });
    render(noQuery(<CartaoNoPerfil pacienteId={PACIENTE} />));

    expect(await screen.findByText('4 meses seguidos')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Classificação do cliente' })).getAllByText('Ouro').length).toBeGreaterThan(0);
    expect(screen.getByText('A sequência chega a 6 meses seguidos com mais 2 meses completos: dezembro e janeiro.')).toBeInTheDocument();
    expect(screen.getByText('Dezembro de 2026')).toBeInTheDocument();
    expect(screen.getByText('Faltam 2 · restam 8 dias')).toBeInTheDocument();
    const classificacao = within(screen.getByRole('region', { name: 'Classificação do cliente' }));
    expect(classificacao.getByText('Classificação')).toBeInTheDocument();
    expect(classificacao.getByText('Pontos')).toBeInTheDocument();
    expect(classificacao.getByText('22')).toBeInTheDocument();
    expect(classificacao.getByText('faltam 18 para a Platina')).toBeInTheDocument();
    const caminho = within(classificacao.getByRole('list', { name: 'Caminho da classificação' }));
    expect(caminho.getAllByRole('listitem')).toHaveLength(6);
    expect(caminho.getByText('40 pts')).toBeInTheDocument();
    expect(caminho.getByText('0 pts')).toBeInTheDocument();
    expect(screen.getAllByText('Carimbo livre')).toHaveLength(2);
    expect(screen.getByText('03/12')).toBeInTheDocument();
    expect(screen.getByText('Cada carimbo vem de um registro do app. Ninguém marca à mão, nem o cliente nem a equipe.')).toBeInTheDocument();
    expect(screen.getByText('Relatório de evolução de dezembro')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Entregar relatório' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Marcar dezembro como entregue' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Ainda não')).toHaveLength(2);
    expect(screen.getByLabelText('dez: mês atual, 4/6')).toBeInTheDocument();
    expect(screen.getByLabelText('nov: mês completo')).toBeInTheDocument();
    expect(screen.getByText('Crédito de sessões: pacote')).toBeInTheDocument();
    expect(screen.getByText('Pacote ativo')).toBeInTheDocument();
    expect(screen.getByText(/restantes/)).toBeInTheDocument();
    expect(screen.getByText('Este é o saldo que vale para fazer sessões. Os carimbos e os pontos do cartão não dão sessão grátis nem desconto.')).toBeInTheDocument();
    expect(h.rpc).toHaveBeenCalledWith('cartao_cuidado_da_equipe', { p_paciente_id: PACIENTE });
  });

  it('o corpo do cartão não tem botão de navegação: "Ver todos" vive na gaveta', async () => {
    banco({ cartao_cuidado_da_equipe: cartao() });
    render(noQuery(<CartaoNoPerfil pacienteId={PACIENTE} />));
    await screen.findByText('4 meses seguidos');
    expect(screen.queryByRole('button', { name: 'Ver todos os cartões' })).not.toBeInTheDocument();
  });

  it('marcar o benefício chama o servidor com o cliente e o benefício, e avisa que foi entregue', async () => {
    let entregue = false;
    banco({
      cartao_cuidado_da_equipe: () => cartao({
        beneficios: cartao().beneficios.map(b => (b.chave === 'prioridade' ? { ...b, liberado: true, liberado_em: '2026-12-01' } : b)).map(b => (b.chave === 'prioridade' && entregue
          ? { ...b, entregue: true, entregue_em: '2026-12-24T12:00:00+00:00', entregue_por: 'Rodrigo Alves' } : b)),
      }),
      marcar_beneficio_entregue: () => { entregue = true; return { entregue: true, mes: '2026-12-01' }; },
    });
    render(noQuery(<CartaoNoPerfil pacienteId={PACIENTE} />));
    fireEvent.click(await screen.findByRole('button', { name: 'Marcar dezembro como entregue' }));

    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('marcar_beneficio_entregue', { p_paciente_id: PACIENTE, p_beneficio: 'prioridade' }));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledTimes(1));
    expect(h.sucesso.mock.calls[0][0]).toBe('Prioridade para escolher horário marcado como entregue.');
    expect(await screen.findByText('Entregue em 24/12 por Rodrigo Alves. Vale para dezembro.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Desfazer' })).toBeInTheDocument();
  });

  it('"Entregar relatório" abre a janela de entrega daquele cliente e não marca nada sozinho', async () => {
    banco({ cartao_cuidado_da_equipe: cartao() });
    render(noQuery(<CartaoNoPerfil pacienteId={PACIENTE} />));
    fireEvent.click(await screen.findByRole('button', { name: 'Entregar relatório' }));
    expect(await screen.findByRole('heading', { name: 'Entregar o relatório de evolução de dezembro' })).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toHaveTextContent('Helena Prado');
    expect(h.rpc).not.toHaveBeenCalledWith('marcar_beneficio_entregue', expect.anything());
  });

  it('relatório já entregue: oferece "Reenviar no WhatsApp" e não oferece "Desfazer"', async () => {
    banco({
      cartao_cuidado_da_equipe: cartao({
        beneficios: cartao().beneficios.map(b => (b.chave === 'relatorio'
          ? { ...b, entregue: true, entregue_em: '2026-12-05T13:00:00+00:00', entregue_por: 'Rodrigo Alves' } : b)),
      }),
    });
    render(noQuery(<CartaoNoPerfil pacienteId={PACIENTE} />));
    expect(await screen.findByText('Entregue em 05/12 por Rodrigo Alves. Vale para dezembro.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Desfazer' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reenviar no WhatsApp' }));
    expect(await screen.findByRole('heading', { name: 'Reenviar o relatório de evolução de dezembro' })).toBeInTheDocument();
  });

  it('na lista "Benefícios para entregar", o relatório abre a mesma janela, com o nome do cliente', async () => {
    banco({ cartoes_dos_clientes: lista(BASE) });
    pagina();
    const secao = await screen.findByRole('region', { name: 'Benefícios para entregar' });
    fireEvent.click(within(secao).getByRole('button', { name: 'Entregar relatório: Relatório de evolução de dezembro, de Helena Prado' }));
    expect(await screen.findByRole('heading', { name: 'Entregar o relatório de evolução de dezembro' })).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toHaveTextContent('Helena Prado');
    expect(h.rpc).not.toHaveBeenCalledWith('marcar_beneficio_entregue', expect.anything());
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
    expect(botoes).toHaveLength(1);
    expect(within(secao).getByRole('button', { name: 'Entregar relatório' })).toBeInTheDocument();
    fireEvent.click(botoes[0]);
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('marcar_beneficio_entregue', { p_paciente_id: PACIENTE, p_beneficio: 'prioridade' }));
    expect(h.rpc).not.toHaveBeenCalledWith('marcar_beneficio_entregue', { p_paciente_id: PACIENTE, p_beneficio: 'relatorio' });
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
        beneficios: cartao().beneficios.map(b => (b.chave === 'prioridade'
          ? { ...b, liberado: true, liberado_em: '2026-12-01', entregue: true, entregue_em: '2026-12-24T12:00:00+00:00', entregue_por: 'Rodrigo Alves' } : b)),
      }),
      desfazer_beneficio_entregue: { entregue: false, mes: '2026-12-01' },
    });
    render(noQuery(<CartaoNoPerfil pacienteId={PACIENTE} />));
    fireEvent.click(await screen.findByRole('button', { name: 'Desfazer' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('desfazer_beneficio_entregue', { p_paciente_id: PACIENTE, p_beneficio: 'prioridade' }));
  });

  it('se o servidor recusar a marcação, avisa que nada foi gravado', async () => {
    banco({
      cartao_cuidado_da_equipe: cartao({ beneficios: cartao().beneficios.map(b => (b.chave === 'prioridade' ? { ...b, liberado: true, liberado_em: '2026-12-01' } : b)) }),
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


  it('cartão em pausa e cliente no Início', async () => {
    banco({
      cartao_cuidado_da_equipe: cartao({
        ...comPontos(0), nivel: null, sequencia: 0, pausado: true, situacao: 'pausa', pausado_desde: '2026-12-01', proximo_nivel: 'bronze', meses_para_proximo: 1,
        carimbos: [], total: 0, faltam: 6,
        pacote: { ...cartao().pacote, situacao: 'sem_pacote', restantes: null, total: null, sem_cobranca: 2 },
      }),
    });
    render(noQuery(<CartaoNoPerfil pacienteId={PACIENTE} />));
    expect((await screen.findAllByText('Início')).length).toBeGreaterThan(0);
    expect(screen.getByText('Cartão pausado')).toBeInTheDocument();
    expect(screen.getByText('Cartão em pausa')).toBeInTheDocument();
    expect(screen.getAllByText('Carimbo livre')).toHaveLength(6);
    expect(screen.getByText(/2 sessões sem cobrança/)).toBeInTheDocument();
  });
});

function item(id: string, nome: string, parte: Partial<ItemDoCartao> = {}): ItemDoCartao {
  return {
    paciente_id: id, nome, sobrenome: 'Teste', profissional_id: 'u1', profissional_nome: 'Rodrigo Alves',
    sequencia: 4, ...comPontos(10), nivel: 'prata', total: 4, meta: 6, faltam: 2, mes_completo: false, pausado: false, pausado_desde: null,
    situacao: 'andamento', ultimo_carimbo: { data: '2026-12-12', tipo: 'myid' }, pacote: SEM_PACOTE, beneficios_pendentes: [],
    ...parte,
  };
}

function lista(itens: ItemDoCartao[], parte: Partial<ListaDeCartoes> = {}): ListaDeCartoes {
  return {
    escopo: 'meus', clinica_toda: false, mes: '2026-12-01', meta: 6, dias_restantes: 8, total_clientes: itens.length, truncado: false,
    niveis: [{ chave: 'bronze', meses: 1 }, { chave: 'prata', meses: 3 }, { chave: 'ouro', meses: 6 }, { chave: 'platina', meses: 9 }, { chave: 'diamante', meses: 12 }],
    classificacoes: CLASSIFICACOES,
    itens, ...parte,
  };
}

const BASE: ItemDoCartao[] = [
  item('a', 'Helena', { sobrenome: 'Prado', ...comPontos(30), beneficios_pendentes: ['relatorio'],
    pacote: { situacao: 'em_dia', restantes: 4, total: 10, valido_ate: '2027-03-30', sem_cobranca: 0 } }),
  item('b', 'Marcos', { sobrenome: 'Teixeira', profissional_id: 'u2', profissional_nome: 'Beatriz Lima', nivel: 'ouro', sequencia: 7, ...comPontos(55), situacao: 'completo', mes_completo: true, total: 6, faltam: 0,
    pacote: { situacao: 'acabando', restantes: 1, total: 10, valido_ate: '2027-03-30', sem_cobranca: 0 } }),
  item('c', 'Paula', { sobrenome: 'Nunes', nivel: 'bronze', sequencia: 1, ...comPontos(5), situacao: 'risco', total: 1, faltam: 5, pacote: { ...SEM_PACOTE, sem_cobranca: 1 } }),
  item('d', 'Lúcia', { sobrenome: 'Fontes', profissional_id: 'u2', profissional_nome: 'Beatriz Lima', ...comPontos(80), situacao: 'pausa', pausado: true, pausado_desde: '2026-12-01',
    pacote: { situacao: 'convenio', restantes: null, total: null, valido_ate: null, sem_cobranca: 0 } }),
  item('e', 'Davi', { sobrenome: 'Moreira', nivel: null, sequencia: 0, ...comPontos(12), situacao: 'comecando', total: 2, faltam: 4 }),
];

function pagina(rota = '/') {
  return render(noQuery(<CartoesDosClientes />, rota));
}

describe('Página Cartões dos clientes', () => {
  beforeEach(() => { h.rpc.mockReset(); h.navegar.mockReset(); h.sucesso.mockReset(); h.erro.mockReset(); });

  it('mostra os quadros de classificação, os filtros com contagem e a tabela', async () => {
    banco({ cartoes_dos_clientes: lista(BASE) });
    pagina();
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Cartões dos clientes' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Clientes em cada classificação' })).toBeInTheDocument();
    const quadro = (chave: string) => within(screen.getByRole('group', { name: chave }));
    expect(quadro('Início').getByText('0')).toBeInTheDocument();
    expect(quadro('Início').getByText('ainda sem ponto')).toBeInTheDocument();
    expect(quadro('Bronze').getByText('1')).toBeInTheDocument();
    expect(quadro('Bronze').getByText('a partir de 1 ponto')).toBeInTheDocument();
    expect(quadro('Prata').getByText('a partir de 10 pontos')).toBeInTheDocument();
    expect(quadro('Ouro').getByText('a partir de 20 pontos')).toBeInTheDocument();
    expect(quadro('Platina').getByText('a partir de 40 pontos')).toBeInTheDocument();
    expect(quadro('Diamante').getByText('a partir de 60 pontos')).toBeInTheDocument();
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
    expect(screen.getByText('Mostrando 5 de 5 clientes, dos que têm mais pontos para os que têm menos')).toBeInTheDocument();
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

  it('"Ver cartão" abre o cartão atualizado do cliente ao lado, sem sair da página', async () => {
    banco({ cartoes_dos_clientes: lista(BASE), cartao_cuidado_da_equipe: cartao({ paciente: { ...cartao().paciente, id: 'b', nome: 'Marcos', sobrenome: 'Teixeira' } }) });
    pagina();
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'Ver o cartão de Marcos Teixeira' }));
    const gaveta = await screen.findByRole('dialog');
    expect(within(gaveta).getByText('Cartão de cuidado')).toBeInTheDocument();
    expect(await within(gaveta).findByText('4 meses seguidos')).toBeInTheDocument();
    expect(h.rpc).toHaveBeenCalledWith('cartao_cuidado_da_equipe', { p_paciente_id: 'b' });
    expect(h.navegar).not.toHaveBeenCalled();
    expect(within(gaveta).queryByRole('button', { name: 'Ver todos os cartões' })).not.toBeInTheDocument();
    fireEvent.click(within(gaveta).getAllByRole('button', { name: 'Fechar' })[0]);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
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
    const comPrioridade = BASE.map(i => (i.paciente_id === 'a' ? { ...i, beneficios_pendentes: ['prioridade'] } : i));
    banco({
      cartoes_dos_clientes: () => lista(comPrioridade.map(i => (i.paciente_id === 'a' && entregue ? { ...i, beneficios_pendentes: [] } : i))),
      marcar_beneficio_entregue: () => { entregue = true; return { entregue: true, mes: '2026-12-01' }; },
    });
    pagina();
    const secao = await screen.findByRole('region', { name: 'Benefícios para entregar' });
    expect(within(secao).getByText('Prioridade para escolher horário')).toBeInTheDocument();
    fireEvent.click(within(secao).getByRole('button', { name: 'Marcar como entregue: Prioridade para escolher horário, de Helena Prado' }));

    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('marcar_beneficio_entregue', { p_paciente_id: 'a', p_beneficio: 'prioridade' }));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledTimes(1));
    expect(await within(secao).findByText('Nenhum benefício para entregar neste mês.')).toBeInTheDocument();
  });

  const ENTREGAR = /Marcar como entregue|Entregar relatório/;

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
    expect(within(secao).getAllByRole('button', { name: ENTREGAR })).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: /Sessão sem cobrança\s*1/ }));
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(2);
    expect(within(secao).getAllByRole('button', { name: ENTREGAR })).toHaveLength(2);

    fireEvent.change(screen.getByLabelText('Filtrar por profissional'), { target: { value: 'u1' } });
    expect(within(secao).getAllByRole('button', { name: ENTREGAR })).toHaveLength(1);
    expect(within(secao).getByText('Relatório de evolução de dezembro')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Filtrar por profissional'), { target: { value: 'u2' } });
    expect(within(secao).getAllByRole('button', { name: ENTREGAR })).toHaveLength(1);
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
    const comPrioridade = BASE.map(i => (i.paciente_id === 'a' ? { ...i, beneficios_pendentes: ['prioridade'] } : i));
    banco({ cartoes_dos_clientes: lista(comPrioridade), marcar_beneficio_entregue: erroDoServidor('falhou') });
    pagina();
    const secao = await screen.findByRole('region', { name: 'Benefícios para entregar' });
    fireEvent.click(within(secao).getByRole('button', { name: /Marcar como entregue/ }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledTimes(1));
    expect(within(secao).getByText('Prioridade para escolher horário')).toBeInTheDocument();
  });

  it('com mais de 6 benefícios, mostra 6 e "Ver todos"', async () => {
    const muitos = Array.from({ length: 8 }, (_, i) => item(`y${i}`, `Cliente${i}`, { beneficios_pendentes: ['relatorio'] }));
    banco({ cartoes_dos_clientes: lista(muitos) });
    pagina();
    const secao = await screen.findByRole('region', { name: 'Benefícios para entregar' });
    expect(within(secao).getAllByRole('button', { name: /Entregar relatório/ })).toHaveLength(6);
    fireEvent.click(within(secao).getByRole('button', { name: 'Ver todos (8)' }));
    expect(within(secao).getAllByRole('button', { name: /Entregar relatório/ })).toHaveLength(8);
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

const NOMES = ['Lúcia Fontes', 'Marcos Teixeira', 'Helena Prado', 'Davi Moreira', 'Paula Nunes'];
const nomesDasLinhas = (tabela: HTMLElement) => within(tabela).getAllByRole('row').slice(1)
  .map(linha => NOMES.find(nome => linha.textContent?.includes(nome)));
const nomesDoRanking = () => within(screen.getByRole('region', { name: 'Ranking dos clientes' })).getAllByRole('listitem')
  .map(linha => NOMES.find(nome => linha.textContent?.includes(nome)));

describe('Página Cartões dos clientes: pontos, ordem e resumo', () => {
  beforeEach(() => { h.rpc.mockReset(); h.navegar.mockReset(); h.sucesso.mockReset(); h.erro.mockReset(); });

  it('tem a coluna Pontos e começa por quem tem mais pontos', async () => {
    banco({ cartoes_dos_clientes: lista(BASE) });
    pagina();
    const tabela = await screen.findByRole('table');
    expect(within(tabela).getByRole('columnheader', { name: 'Pontos' })).toBeInTheDocument();
    expect(nomesDasLinhas(tabela)).toEqual(['Lúcia Fontes', 'Marcos Teixeira', 'Helena Prado', 'Davi Moreira', 'Paula Nunes']);
    const linhaDaLucia = within(tabela).getAllByRole('row')[1];
    expect(within(linhaDaLucia).getByText('80')).toBeInTheDocument();
  });

  it('"Ordenar por" muda a ordem das linhas e a frase do rodapé', async () => {
    banco({ cartoes_dos_clientes: lista(BASE) });
    pagina();
    const tabela = await screen.findByRole('table');
    const ordenar = screen.getByLabelText('Ordenar por');

    fireEvent.change(ordenar, { target: { value: 'meses' } });
    expect(nomesDasLinhas(tabela)).toEqual(['Marcos Teixeira', 'Lúcia Fontes', 'Helena Prado', 'Paula Nunes', 'Davi Moreira']);
    expect(screen.getByText(/dos que têm mais meses seguidos para os que têm menos/)).toBeInTheDocument();

    fireEvent.change(ordenar, { target: { value: 'carimbos' } });
    expect(nomesDasLinhas(tabela)).toEqual(['Marcos Teixeira', 'Lúcia Fontes', 'Helena Prado', 'Davi Moreira', 'Paula Nunes']);
    expect(screen.getByText(/dos que têm mais carimbos neste mês para os que têm menos/)).toBeInTheDocument();

    fireEvent.change(ordenar, { target: { value: 'nome' } });
    expect(nomesDasLinhas(tabela)).toEqual(['Davi Moreira', 'Helena Prado', 'Lúcia Fontes', 'Marcos Teixeira', 'Paula Nunes']);
    expect(screen.getByText('Mostrando 5 de 5 clientes, em ordem alfabética')).toBeInTheDocument();
  });

  it('a ordem escolhida vale também para o "Mostrar mais 20": primeiro os 20 de maior pontuação', async () => {
    const muitos = Array.from({ length: 30 }, (_, i) => item(`x${i}`, `Cliente${String(i).padStart(2, '0')}`, { pontos: i }));
    banco({ cartoes_dos_clientes: lista(muitos) });
    pagina();
    const tabela = await screen.findByRole('table');
    const linhas = within(tabela).getAllByRole('row').slice(1);
    expect(linhas[0].textContent).toContain('Cliente29');
    expect(linhas[19].textContent).toContain('Cliente10');
    expect(within(tabela).queryByText('Cliente09 Teste')).not.toBeInTheDocument();
  });

  it('o resumo do mês soma carimbos, mês completo, risco e pontos', async () => {
    banco({ cartoes_dos_clientes: lista(BASE) });
    pagina();
    await screen.findByRole('table');
    const resumo = within(screen.getByRole('group', { name: 'Resumo do mês' }));
    expect(resumo.getByText('Carimbos em dezembro')).toBeInTheDocument();
    expect(resumo.getByText('17')).toBeInTheDocument();
    expect(resumo.getByText('de 5 clientes · média 3,4')).toBeInTheDocument();
    expect(resumo.getByText('20% dos clientes')).toBeInTheDocument();
    expect(resumo.getByText('Podem perder a sequência')).toBeInTheDocument();
    expect(resumo.getByText('Pontos dos meus clientes')).toBeInTheDocument();
    expect(resumo.getByText('182')).toBeInTheDocument();
  });

  it('na clínica toda o rótulo vira "Pontos da clínica" e a soma acompanha a lista', async () => {
    banco({ cartoes_dos_clientes: (args) => (args?.p_escopo === 'clinica'
      ? lista(BASE, { escopo: 'clinica', clinica_toda: true }) : lista(BASE.slice(0, 2), { clinica_toda: true })) });
    pagina();
    await screen.findByRole('table');
    expect(within(screen.getByRole('group', { name: 'Resumo do mês' })).getByText('85')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clínica toda' }));
    await waitFor(() => expect(within(screen.getByRole('group', { name: 'Resumo do mês' })).getByText('Pontos da clínica')).toBeInTheDocument());
    expect(within(screen.getByRole('group', { name: 'Resumo do mês' })).getByText('182')).toBeInTheDocument();
  });
});

describe('Página Cartões dos clientes: ranking de pontos', () => {
  beforeEach(() => { h.rpc.mockReset(); h.navegar.mockReset(); h.sucesso.mockReset(); h.erro.mockReset(); });

  it('o botão "Ranking de pontos" troca a lista pelo ranking sem buscar de novo, e "Lista" volta', async () => {
    banco({ cartoes_dos_clientes: lista(BASE) });
    pagina();
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'Ranking de pontos' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Ranking de pontos' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByText(/Só a equipe vê esta tela: o cliente não vê a posição de ninguém\./)).toBeInTheDocument();
    expect(h.rpc.mock.calls.filter(([nome]) => nome === 'cartoes_dos_clientes')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Lista' }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Cartões dos clientes' })).toBeInTheDocument();
  });

  it('abre direto no ranking quando o endereço pede ?visao=ranking', async () => {
    banco({ cartoes_dos_clientes: lista(BASE) });
    pagina('/cartoes-dos-clientes?visao=ranking');
    expect(await screen.findByRole('region', { name: 'Ranking dos clientes' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ranking de pontos', pressed: true })).toBeInTheDocument();
  });

  it('mostra posição, classificação, pontos e quanto falta de cada cliente, do maior para o menor', async () => {
    banco({ cartoes_dos_clientes: lista(BASE) });
    pagina('/?visao=ranking');
    const ranking = await screen.findByRole('region', { name: 'Ranking dos clientes' });
    expect(nomesDoRanking()).toEqual(['Lúcia Fontes', 'Marcos Teixeira', 'Helena Prado', 'Davi Moreira', 'Paula Nunes']);
    const primeiro = within(within(ranking).getAllByRole('listitem')[0]);
    expect(primeiro.getByLabelText('1º lugar')).toBeInTheDocument();
    expect(primeiro.getByText('80 pts')).toBeInTheDocument();
    expect(primeiro.getByText('Diamante')).toBeInTheDocument();
    expect(primeiro.getAllByText('classificação mais alta').length).toBeGreaterThan(0);
    expect(primeiro.getByText('Beatriz Lima')).toBeInTheDocument();
    expect(within(ranking).getByText('Mostrando 5 de 5 clientes')).toBeInTheDocument();
  });

  it('as abas do ranking trocam a métrica: meses seguidos e carimbos do mês', async () => {
    banco({ cartoes_dos_clientes: lista(BASE) });
    pagina('/?visao=ranking');
    await screen.findByRole('region', { name: 'Ranking dos clientes' });
    expect(screen.getByRole('button', { name: 'Pontos no total', pressed: true })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Meses seguidos' }));
    expect(nomesDoRanking()[0]).toBe('Marcos Teixeira');
    expect(within(screen.getByRole('region', { name: 'Ranking dos clientes' })).getAllByRole('listitem')[0]).toHaveTextContent('7 meses');

    fireEvent.click(screen.getByRole('button', { name: 'Carimbos em dezembro' }));
    expect(nomesDoRanking()[0]).toBe('Marcos Teixeira');
    expect(within(screen.getByRole('region', { name: 'Ranking dos clientes' })).getAllByRole('listitem')[0]).toHaveTextContent('6 de 6');
  });

  it('o ranking pode ser filtrado por profissional', async () => {
    banco({ cartoes_dos_clientes: lista(BASE) });
    pagina('/?visao=ranking');
    await screen.findByRole('region', { name: 'Ranking dos clientes' });
    fireEvent.change(screen.getByLabelText('Filtrar por profissional'), { target: { value: 'u2' } });
    expect(nomesDoRanking()).toEqual(['Lúcia Fontes', 'Marcos Teixeira']);
    expect(screen.getByText('Mostrando 2 de 2 clientes')).toBeInTheDocument();
  });

  it('"Mais constantes" e "Quase lá" falam de pessoas, sem quem está em pausa, sem sequência ou na classificação mais alta', async () => {
    banco({ cartoes_dos_clientes: lista(BASE) });
    pagina('/?visao=ranking');
    const constantes = within(await screen.findByRole('region', { name: 'Mais constantes' }));
    expect(constantes.getByText('Marcos Teixeira está há 7 meses seguidos e faltam 2 meses para o próximo benefício.')).toBeInTheDocument();
    expect(constantes.getByText('Helena Prado está há 4 meses seguidos e faltam 2 meses para o próximo benefício.')).toBeInTheDocument();
    expect(constantes.queryByText(/Lúcia/)).not.toBeInTheDocument();
    expect(constantes.queryByText(/Davi/)).not.toBeInTheDocument();

    const quase = within(screen.getByRole('region', { name: 'Quase lá' }));
    expect(quase.getByText('Marcos Teixeira chega ao Diamante com mais 5 pontos.')).toBeInTheDocument();
    expect(quase.getByText('Paula Nunes chega à Prata com mais 5 pontos.')).toBeInTheDocument();
    expect(quase.getByText('Davi Moreira chega ao Ouro com mais 8 pontos.')).toBeInTheDocument();
    expect(quase.queryByText(/Lúcia/)).not.toBeInTheDocument();
  });

  it('"Mostrar mais 20" também vale para o ranking', async () => {
    const muitos = Array.from({ length: 45 }, (_, i) => item(`x${i}`, `Cliente${String(i).padStart(2, '0')}`, { pontos: i }));
    banco({ cartoes_dos_clientes: lista(muitos) });
    pagina('/?visao=ranking');
    const ranking = await screen.findByRole('region', { name: 'Ranking dos clientes' });
    expect(within(ranking).getAllByRole('listitem')).toHaveLength(20);
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar mais 20' }));
    expect(within(ranking).getAllByRole('listitem')).toHaveLength(40);
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar mais 20' }));
    expect(within(ranking).getAllByRole('listitem')).toHaveLength(45);
    expect(screen.queryByRole('button', { name: 'Mostrar mais 20' })).not.toBeInTheDocument();
  });

  it('clicar no nome abre o cartão do cliente ao lado', async () => {
    banco({ cartoes_dos_clientes: lista(BASE), cartao_cuidado_da_equipe: cartao() });
    pagina('/?visao=ranking');
    fireEvent.click(await screen.findByRole('button', { name: 'Ver o cartão de Marcos Teixeira' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('cartao_cuidado_da_equipe', { p_paciente_id: 'b' }));
  });

  it('sem clientes, o ranking diz que ainda não há ninguém', async () => {
    banco({ cartoes_dos_clientes: lista([]) });
    pagina('/?visao=ranking');
    expect(await screen.findByText('Ainda não há clientes para o ranking.')).toBeInTheDocument();
  });
});

describe('Botão do cartão no perfil do cliente', () => {
  beforeEach(() => { h.rpc.mockReset(); h.navegar.mockReset(); });

  it('na grade: mostra classificação, carimbos e quanto falta, e abre ao clicar', async () => {
    banco({ cartao_cuidado_da_equipe: cartao() });
    const aoAbrir = vi.fn();
    render(noQuery(<BotaoDoCartao pacienteId={PACIENTE} aoAbrir={aoAbrir} variante="caixinha" />));
    const botao = await screen.findByRole('button', { name: 'Abrir o cartão de cuidado: Ouro · 4 de 6, faltam 2 neste mês' });
    expect(within(botao).getByText('Cartão de cuidado')).toBeInTheDocument();
    fireEvent.click(botao);
    expect(aoAbrir).toHaveBeenCalledTimes(1);
  });

  it('na barra: um botão curto com a classificação, sempre visível', async () => {
    banco({ cartao_cuidado_da_equipe: cartao() });
    const aoAbrir = vi.fn();
    render(noQuery(<BotaoDoCartao pacienteId={PACIENTE} aoAbrir={aoAbrir} variante="barra" />));
    const botao = await screen.findByRole('button', { name: 'Abrir o cartão de cuidado: Ouro · 4 de 6' });
    expect(botao).toHaveTextContent('Cartão · Ouro');
    fireEvent.click(botao);
    expect(aoAbrir).toHaveBeenCalledTimes(1);
  });

  it('colega ou recepção: a caixinha vira só uma nota e a barra some, sem botão para clicar', async () => {
    banco({ cartao_cuidado_da_equipe: erroDoServidor('sem acesso', '42501') });
    const { unmount } = render(noQuery(<BotaoDoCartao pacienteId={PACIENTE} aoAbrir={() => undefined} variante="caixinha" />));
    expect(await screen.findByText('Só quem atende vê')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    unmount();
    const barra = render(noQuery(<BotaoDoCartao pacienteId={PACIENTE} aoAbrir={() => undefined} variante="barra" />));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(barra.container).toBeEmptyDOMElement());
  });

  it('outro erro: o botão continua, para a pessoa abrir e tentar de novo', async () => {
    banco({ cartao_cuidado_da_equipe: erroDoServidor('falhou') });
    render(noQuery(<BotaoDoCartao pacienteId={PACIENTE} aoAbrir={() => undefined} variante="caixinha" />));
    expect(await screen.findByRole('button', { name: /Abrir o cartão de cuidado: Não carregou/ }, { timeout: 6000 })).toBeInTheDocument();
  }, 15000);
});

describe('Gaveta do cartão', () => {
  beforeEach(() => { h.rpc.mockReset(); h.navegar.mockReset(); });

  it('fechada, não busca nada nem mostra nada', () => {
    banco({ cartao_cuidado_da_equipe: cartao() });
    render(noQuery(<GavetaDoCartao pacienteId={null} aoFechar={() => undefined} />));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it('aberta, mostra o cartão atualizado com o nome e a hora da atualização', async () => {
    banco({ cartao_cuidado_da_equipe: cartao() });
    render(noQuery(<GavetaDoCartao pacienteId={PACIENTE} nomeDoCliente="Helena Prado" aoFechar={() => undefined} />));
    const gaveta = await screen.findByRole('dialog');
    expect(await within(gaveta).findByText('4 meses seguidos')).toBeInTheDocument();
    expect(within(gaveta).getByText('Cartão de cuidado')).toBeInTheDocument();
    expect(await within(gaveta).findByText(/^Helena Prado · atualizado às \d{2}:\d{2}$/)).toBeInTheDocument();
    expect(h.rpc).toHaveBeenCalledWith('cartao_cuidado_da_equipe', { p_paciente_id: PACIENTE });
  });

  it('busca de novo ao abrir, mesmo com uma resposta recente guardada', async () => {
    banco({ cartao_cuidado_da_equipe: cartao({ total: 5, faltam: 1 }) });
    const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    cliente.setQueryData(['cartao-da-equipe', PACIENTE], cartao({ total: 2, faltam: 4 }));
    render(
      <QueryClientProvider client={cliente}>
        <MemoryRouter><GavetaDoCartao pacienteId={PACIENTE} aoFechar={() => undefined} /></MemoryRouter>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('cartao_cuidado_da_equipe', { p_paciente_id: PACIENTE }));
    expect(await screen.findByText('Falta 1 · restam 8 dias')).toBeInTheDocument();
  });

  it('"Ver todos os cartões" fecha a gaveta e leva à página; "Fechar" só fecha', async () => {
    banco({ cartao_cuidado_da_equipe: cartao() });
    const aoFechar = vi.fn();
    render(noQuery(<GavetaDoCartao pacienteId={PACIENTE} aoFechar={aoFechar} />));
    const gaveta = await screen.findByRole('dialog');
    fireEvent.click(within(gaveta).getByRole('button', { name: 'Ver todos os cartões' }));
    expect(aoFechar).toHaveBeenCalledTimes(1);
    expect(h.navegar).toHaveBeenCalledWith('/cartoes-dos-clientes');

    h.navegar.mockReset();
    fireEvent.click(within(gaveta).getAllByRole('button', { name: 'Fechar' })[0]);
    expect(aoFechar).toHaveBeenCalledTimes(2);
    expect(h.navegar).not.toHaveBeenCalled();
  });

  it('sem "Ver todos" na própria página dos cartões', async () => {
    banco({ cartao_cuidado_da_equipe: cartao() });
    render(noQuery(<GavetaDoCartao pacienteId={PACIENTE} aoFechar={() => undefined} comVerTodos={false} />));
    const gaveta = await screen.findByRole('dialog');
    expect(within(gaveta).queryByRole('button', { name: 'Ver todos os cartões' })).not.toBeInTheDocument();
  });

  it('colega ou recepção: só a nota curta, sem números', async () => {
    banco({ cartao_cuidado_da_equipe: erroDoServidor('sem acesso', '42501') });
    render(noQuery(<GavetaDoCartao pacienteId={PACIENTE} aoFechar={() => undefined} />));
    expect(await screen.findByText(/visto só pelo profissional que atende e pelo administrador/)).toBeInTheDocument();
    expect(screen.queryByText('Crédito de sessões: pacote')).not.toBeInTheDocument();
  });
});
