import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { format, subMonths } from 'date-fns';
import type { ReactNode } from 'react';
import { reais } from '@/lib/clinica/agendaClinica';
import { intervaloDoMes } from '@/lib/vendas/resumoDoMes';

type Args = Record<string, unknown>;

const h = vi.hoisted(() => ({
  vendas: [] as Array<Record<string, unknown>>,
  sessoes: [] as Array<Record<string, unknown>>,
  notas: [] as Array<Record<string, unknown>>,
  contexto: null as null | { papel: 'dono' | 'profissional' | 'recepcao' },
  usuario: 'u1',
  rpc: vi.fn(),
  sessoesFalham: false,
  consultasDeVendas: 0,
}));

// O banco de mentira devolve só o que cai no período pedido, como o de verdade (vendas pelo gte/lt, sessões pela função).
vi.mock('@/integrations/supabase/client', () => {
  const consulta = (tabela: string) => {
    const limites: { gte?: string; lt?: string } = {};
    const cadeia: Record<string, unknown> = new Proxy({}, {
      get: (_a, prop) => {
        if (prop === 'select' && tabela === 'vendas') h.consultasDeVendas += 1;
        if (prop === 'gte' || prop === 'lt') {
          return (_campo: string, valor: string) => {
            limites[prop] = valor;
            return cadeia;
          };
        }
        if (prop === 'then') {
          return (ok: (v: unknown) => unknown) => {
            const dentro = tabela !== 'vendas' ? [] : h.vendas.filter((v) => {
              const quando = new Date(v.data_venda as string).toISOString();
              return (!limites.gte || quando >= limites.gte) && (!limites.lt || quando < limites.lt);
            });
            return Promise.resolve({ data: dentro, error: null }).then(ok);
          };
        }
        return () => cadeia;
      },
    });
    return cadeia;
  };
  return { supabase: { from: (tabela: string) => consulta(tabela), rpc: (...a: unknown[]) => h.rpc(...a) } };
});
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: h.usuario }, profile: { nome: 'Helena', sobrenome: 'Prado' }, loading: false, authReady: true }),
}));
vi.mock('@/hooks/useClinicaContext', () => ({ useClinicaContext: () => ({ contexto: h.contexto, loading: false }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/components/clinica/BotaoEnviarCobranca', () => ({ default: () => <button type="button">Enviar cobrança</button> }));
// O formulário de verdade fica de fora: aqui só interessa que, ao salvar uma venda nova, a tela busque as listas de novo.
vi.mock('@/components/clinica/VendaRapidaDialog', () => ({
  default: ({ alvo, onSalvo }: { alvo: unknown; onSalvo: () => void }) => (alvo ? <button type="button" onClick={onSalvo}>Salvar a venda nova</button> : null),
}));

import MinhasVendas from '@/pages/MinhasVendas';

// Espaço do real (R$ 1.430,00) é um espaço especial; o texto da tela chega normalizado ao teste.
const R = (n: number) => reais(n).replace(/\s/g, ' ');
const dia = (iso: string) => format(new Date(iso), 'dd/MM');

function venda(id: string, extra: Record<string, unknown>) {
  return {
    id, numero: 100, servico: 'Venda rápida', cliente_nome: 'Cliente Um', valor_total: 150, forma_pagamento: 'pix',
    status: 'confirmado', data_venda: '2026-12-20T15:00:00-03:00', clinica_id: null, registrado_por: 'u1', ...extra,
  };
}

function sessao(id: string, extra: Record<string, unknown>) {
  return {
    sessao_id: id, agendamento_id: `ag-${id}`, cliente_nome: 'Cliente Dois', valor: 180, forma: 'pix',
    recebido_em: '2026-12-20T15:00:00-03:00', data_sessao: '2026-12-20T14:00:00-03:00', registrada_por_outra_pessoa: false, ...extra,
  };
}

// Hoje é 27/12/2026. Dezembro: um pacote pago, uma avaliação a receber, uma cancelada e duas sessões pagas na hora.
// Novembro (para comparar): um pacote e uma sessão antes do dia 27, e uma sessão depois do dia 27.
const VENDAS = () => [
  venda('v-pacote', { cliente_nome: 'Ana Souza', servico: 'Pacote de 10 sessões', numero: 21, valor_total: 900, data_venda: '2026-12-10T15:00:00-03:00' }),
  venda('v-aval', { cliente_nome: 'Diego Rocha', servico: 'Avaliação', numero: 22, valor_total: 200, status: 'pendente', forma_pagamento: 'cartao', data_venda: '2026-12-21T15:00:00-03:00' }),
  venda('v-cancelada', { cliente_nome: 'Elisa Torres', servico: 'Avaliação', numero: 23, valor_total: 100, status: 'cancelado', data_venda: '2026-12-12T15:00:00-03:00' }),
  venda('v-novembro', { cliente_nome: 'Fábio Nunes', servico: 'Pacote de 10 sessões', numero: 11, valor_total: 300, data_venda: '2026-11-10T15:00:00-03:00' }),
];
const SESSOES = () => [
  sessao('s-bruno', { cliente_nome: 'Bruno Lima', valor: 180, forma: 'pix', recebido_em: '2026-12-20T15:00:00-03:00', data_sessao: '2026-12-20T14:00:00-03:00' }),
  sessao('s-carla', { cliente_nome: 'Carla Dias', valor: 200, forma: 'cartao', recebido_em: '2026-12-22T15:00:00-03:00', data_sessao: '2026-12-15T09:00:00-03:00', registrada_por_outra_pessoa: true }),
  sessao('s-helena', { cliente_nome: 'Helena Prado', valor: 100, forma: 'dinheiro', recebido_em: '2026-11-15T15:00:00-03:00', data_sessao: '2026-11-15T14:00:00-03:00' }),
  sessao('s-depois', { cliente_nome: 'Iara Melo', valor: 50, forma: 'pix', recebido_em: '2026-11-29T15:00:00-03:00', data_sessao: '2026-11-29T14:00:00-03:00' }),
];

let clienteDaTela: QueryClient;

function montar(cliente?: QueryClient) {
  clienteDaTela = cliente ?? new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={clienteDaTela}>
      <MemoryRouter initialEntries={['/minhas-vendas']}>
        <Routes>
          <Route path="/minhas-vendas" element={<MinhasVendas />} />
          <Route path="/notas-fiscais" element={<p>Tela de Notas fiscais</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const linhaDe = (cliente: string) => screen.getByText(new RegExp(cliente)).closest('div.rounded-lg') as HTMLElement;
const kpi = (rotulo: string) => within(screen.getByLabelText('Resumo do mês')).getByText(rotulo).closest('div.rounded-xl') as HTMLElement;
const porServico = () => screen.getByText('Por serviço').closest('section') as HTMLElement;
const chamadasDeSessoes = () => h.rpc.mock.calls.filter((c) => c[0] === 'minhas_sessoes_cobradas');
const idsPedidos = () => h.rpc.mock.calls.filter((c) => c[0] === 'notas_das_vendas').flatMap((c) => (c[1] as Args).p_ids as string[]);
// O período que a tela pede: o mês escolhido e o anterior (para comparar).
const periodoDosDoisMeses = (mes: Date) => {
  const { inicio, fim } = intervaloDoMes(mes);
  return { p_inicio: subMonths(inicio, 1).toISOString(), p_fim: fim.toISOString() };
};

function nomesNaOrdemDaTela(nomes: string[]): string[] {
  const linhas = Array.from(screen.getByRole('region', { name: 'Vendas do mês' }).querySelectorAll('div.rounded-lg'));
  return linhas.map((l) => nomes.find((n) => l.textContent?.includes(n)) ?? '?');
}

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-27T15:00:00-03:00'));
});

beforeEach(() => {
  h.contexto = null;
  h.usuario = 'u1';
  h.vendas = VENDAS();
  h.sessoes = SESSOES();
  h.notas = [];
  h.sessoesFalham = false;
  h.consultasDeVendas = 0;
  h.rpc.mockReset();
  h.rpc.mockImplementation(async (nome: string, args: Args) => {
    if (nome === 'minhas_sessoes_cobradas') {
      if (h.sessoesFalham) return { data: null, error: { message: 'falha de rede' } };
      const dentro = h.sessoes.filter((s) => {
        const quando = new Date(s.recebido_em as string).toISOString();
        return quando >= String(args.p_inicio) && quando < String(args.p_fim);
      });
      return { data: dentro, error: null };
    }
    if (nome === 'notas_das_vendas') {
      return { data: h.notas.filter((n) => (args.p_ids as string[]).includes(n.venda_id as string)), error: null };
    }
    return { data: null, error: { message: `função inesperada: ${nome}` } };
  });
});

afterEach(() => cleanup());

describe('Minhas vendas com as sessões cobradas na hora', () => {
  it('junta vendas e sessões numa lista só, da mais nova para a mais antiga', async () => {
    montar();
    await screen.findByText('Carla Dias', { exact: false });
    expect(nomesNaOrdemDaTela(['Carla Dias', 'Diego Rocha', 'Bruno Lima', 'Elisa Torres', 'Ana Souza']))
      .toEqual(['Carla Dias', 'Diego Rocha', 'Bruno Lima', 'Elisa Torres', 'Ana Souza']);
    expect(screen.getAllByTestId('sessao-em-minhas-vendas')).toHaveLength(2);
  });

  it('a linha da sessão traz "Sessão avulsa", cliente, forma e dia, o valor e o selo Pago', async () => {
    montar();
    await screen.findByText('Bruno Lima', { exact: false });
    const linha = linhaDe('Bruno Lima');
    expect(within(linha).getByText('Sessão avulsa')).toBeInTheDocument();
    expect(within(linha).getByText(`Bruno Lima · Pix · ${dia('2026-12-20T15:00:00-03:00')}`)).toBeInTheDocument();
    expect(within(linha).getByText(R(180))).toBeInTheDocument();
    expect(within(linha).getByText('Pago')).toBeInTheDocument();
    expect(within(linhaDe('Carla Dias')).getByText(R(200))).toBeInTheDocument();
  });

  it('a linha da sessão não tem número de venda nem botão algum: é só para ver', async () => {
    montar();
    await screen.findByText('Bruno Lima', { exact: false });
    for (const cliente of ['Bruno Lima', 'Carla Dias']) {
      const linha = linhaDe(cliente);
      expect(within(linha).queryByRole('button')).toBeNull();
      expect(within(linha).queryByText(/nº/)).toBeNull();
      expect(within(linha).queryByText(/Confirmar pagamento|Enviar cobrança|Cancelar/)).toBeNull();
    }
  });

  it('sessão cobrada em outro dia diz de que dia era', async () => {
    montar();
    await screen.findByText('Carla Dias', { exact: false });
    expect(within(linhaDe('Carla Dias')).getByText(`Carla Dias · Cartão · ${dia('2026-12-22T15:00:00-03:00')} · sessão de ${dia('2026-12-15T09:00:00-03:00')}`)).toBeInTheDocument();
  });

  it('"Registrada por outra pessoa da equipe" aparece só nas sessões que outra pessoa registrou; a venda da recepção segue com o texto de sempre', async () => {
    h.vendas = [...VENDAS(), venda('v-recepcao', { cliente_nome: 'Gabriela Reis', servico: 'Avaliação', valor_total: 120, clinica_id: 'c1', registrado_por: 'u-recepcao', data_venda: '2026-12-18T15:00:00-03:00' })];
    montar();
    await screen.findByText('Gabriela Reis', { exact: false });
    expect(within(linhaDe('Carla Dias')).getByText('Registrada por outra pessoa da equipe')).toBeInTheDocument();
    expect(within(linhaDe('Bruno Lima')).queryByText(/Registrada por/)).toBeNull();
    expect(within(linhaDe('Gabriela Reis')).getByText('Registrada pela recepção')).toBeInTheDocument();
    expect(within(linhaDe('Gabriela Reis')).queryByText(/outra pessoa/)).toBeNull();
    expect(within(linhaDe('Ana Souza')).queryByText(/Registrada por/)).toBeNull();
  });

  it('as vendas continuam como eram: número, selo, "Confirmar pagamento" e "Enviar cobrança" na que está a receber', async () => {
    montar();
    await screen.findByText('Diego Rocha', { exact: false });
    const pendente = linhaDe('Diego Rocha');
    expect(within(pendente).getByText(`Diego Rocha · Cartão · ${dia('2026-12-21T15:00:00-03:00')} · nº 22`)).toBeInTheDocument();
    expect(within(pendente).getByText('A receber')).toBeInTheDocument();
    expect(within(pendente).getByRole('button', { name: 'Confirmar pagamento' })).toBeInTheDocument();
    expect(within(pendente).getByRole('button', { name: 'Enviar cobrança' })).toBeInTheDocument();
    expect(within(linhaDe('Ana Souza')).getByText(`Ana Souza · Pix · ${dia('2026-12-10T15:00:00-03:00')} · nº 21`)).toBeInTheDocument();
    expect(within(linhaDe('Ana Souza')).getByText('Pago')).toBeInTheDocument();
    expect(within(linhaDe('Elisa Torres')).getByText('Cancelada')).toBeInTheDocument();
    expect(linhaDe('Elisa Torres').className).toContain('opacity-60');
    expect(linhaDe('Bruno Lima').className).not.toContain('opacity-60');
  });
});

describe('Minhas vendas: os totais do mês contam as sessões', () => {
  it('"Vendido no mês", "Recebido" e "A receber" somam as sessões pagas; só a venda pendente fica a receber', async () => {
    montar();
    await screen.findByText('Carla Dias', { exact: false });
    expect(within(kpi('Vendido no mês')).getByText(R(1480))).toBeInTheDocument();
    expect(within(kpi('Recebido')).getByText(R(1280))).toBeInTheDocument();
    expect(within(kpi('A receber')).getByText(R(200))).toBeInTheDocument();
  });

  it('o ticket médio conta as sessões como vendas, com a linha "2 vendas + 2 sessões"', async () => {
    montar();
    await screen.findByText('Carla Dias', { exact: false });
    const cartao = kpi('Vendas · ticket médio');
    expect(within(cartao).getByText(`4 · ${R(370)}`)).toBeInTheDocument();
    expect(within(cartao).getByText('2 vendas + 2 sessões')).toBeInTheDocument();
  });

  it('"Por serviço" junta as sessões sob "Sessão avulsa", com a quantidade e a soma', async () => {
    montar();
    await screen.findByText('Carla Dias', { exact: false });
    const secao = porServico();
    expect(secao.textContent).toContain('Pacote de 10 sessões · 1');
    expect(secao.textContent).toContain('Sessão avulsa · 2');
    expect(within(secao).getByText(R(380))).toBeInTheDocument();
    expect(within(secao).getByText(R(900))).toBeInTheDocument();
    expect(secao.textContent).toContain('Avaliação · 1');
  });

  it('a comparação com o mês passado também conta as sessões, só até o mesmo dia (a de 29/11 fica de fora)', async () => {
    montar();
    await screen.findByText('Carla Dias', { exact: false });
    const linha = screen.getByText('+270%').closest('p') as HTMLElement;
    expect(linha.textContent).toContain('em relação ao mês passado até o mesmo dia');
    expect(linha.textContent).toContain(reais(400));
    // O valor do mês passado vem depois de um espaço, não grudado em "…mesmo dia(R$ 400,00)".
    expect((linha.textContent ?? '').replace(/\s/g, ' ')).toContain(`mesmo dia (${R(400)})`);
  });

  it('sem sessões, nada muda: totais só das vendas e sem a linha "de onde veio"', async () => {
    h.sessoes = [];
    montar();
    await screen.findByText('Ana Souza', { exact: false });
    expect(within(kpi('Vendido no mês')).getByText(R(1100))).toBeInTheDocument();
    expect(within(kpi('Recebido')).getByText(R(900))).toBeInTheDocument();
    expect(within(kpi('Vendas · ticket médio')).getByText(`2 · ${R(550)}`)).toBeInTheDocument();
    expect(kpi('Vendas · ticket médio').textContent).not.toMatch(/venda[s]? \+|sessões?$/);
    expect(screen.queryByTestId('sessao-em-minhas-vendas')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('só sessões, nenhuma venda: mostra a lista e os totais delas, não a mensagem de vazio', async () => {
    h.vendas = [];
    montar();
    await screen.findByText('Carla Dias', { exact: false });
    expect(within(kpi('Vendido no mês')).getByText(R(380))).toBeInTheDocument();
    expect(within(kpi('Vendas · ticket médio')).getByText(`2 · ${R(190)}`)).toBeInTheDocument();
    expect(within(kpi('Vendas · ticket médio')).getByText('2 sessões')).toBeInTheDocument();
    expect(screen.queryByText(/Nenhuma venda ou sessão/)).toBeNull();
  });

  it('sem venda e sem sessão no mês, diz que nada foi cobrado', async () => {
    h.vendas = [];
    h.sessoes = [];
    montar();
    expect(await screen.findByText('Nenhuma venda ou sessão cobrada neste mês. Toque em “Nova venda” para registrar.')).toBeInTheDocument();
  });
});

describe('Minhas vendas: o período que a tela pede ao servidor', () => {
  it('pede o mês escolhido e o anterior, só isso, e só uma vez', async () => {
    montar();
    await screen.findByText('Carla Dias', { exact: false });
    const chamadas = chamadasDeSessoes();
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]).toEqual(['minhas_sessoes_cobradas', periodoDosDoisMeses(new Date())]);
  });

  it('ao voltar um mês, pede o período novo e a lista mostra só o que entrou naquele mês', async () => {
    montar();
    await screen.findByText('Carla Dias', { exact: false });
    fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));
    await screen.findByText('Helena Prado', { exact: false });
    const ultima = chamadasDeSessoes().at(-1);
    expect(ultima).toEqual(['minhas_sessoes_cobradas', periodoDosDoisMeses(subMonths(new Date(), 1))]);
    expect(screen.queryByText('Carla Dias', { exact: false })).toBeNull();
    expect(screen.getByText('Iara Melo', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Fábio Nunes', { exact: false })).toBeInTheDocument();
    expect(within(kpi('Vendido no mês')).getByText(R(450))).toBeInTheDocument();
    expect(screen.getByText('Sem vendas no mês anterior para comparar.')).toBeInTheDocument();
  });
});

describe('Minhas vendas: carregamento e atualização', () => {
  it('espera as sessões chegarem antes de mostrar os totais: nunca aparece um "Vendido no mês" só com as vendas', async () => {
    let liberar!: () => void;
    const espera = new Promise<void>((ok) => { liberar = ok; });
    const padrao = h.rpc.getMockImplementation()!;
    h.rpc.mockImplementation(async (nome: string, args: Args) => {
      if (nome === 'minhas_sessoes_cobradas') await espera;
      return padrao(nome, args);
    });
    montar();
    await waitFor(() => expect(chamadasDeSessoes()).toHaveLength(1));
    await waitFor(() => expect(h.consultasDeVendas).toBe(1));
    await act(async () => { await new Promise((ok) => setTimeout(ok, 40)); });
    expect(screen.queryByText('Vendido no mês')).toBeNull();
    expect(screen.queryByText('Ana Souza', { exact: false })).toBeNull();
    await act(async () => { liberar(); });
    await screen.findByText('Carla Dias', { exact: false });
    expect(within(kpi('Vendido no mês')).getByText(R(1480))).toBeInTheDocument();
  });

  it('confirmar um pagamento busca de novo as vendas e as sessões do mês', async () => {
    montar();
    await screen.findByText('Diego Rocha', { exact: false });
    expect([h.consultasDeVendas, chamadasDeSessoes().length]).toEqual([1, 1]);
    fireEvent.click(within(linhaDe('Diego Rocha')).getByRole('button', { name: 'Confirmar pagamento' }));
    await waitFor(() => expect([h.consultasDeVendas, chamadasDeSessoes().length]).toEqual([2, 2]));
  });

  it('salvar uma venda nova busca de novo as vendas e as sessões do mês', async () => {
    montar();
    await screen.findByText('Diego Rocha', { exact: false });
    expect([h.consultasDeVendas, chamadasDeSessoes().length]).toEqual([1, 1]);
    fireEvent.click(screen.getByRole('button', { name: /Nova venda/ }));
    fireEvent.change(await screen.findByLabelText('Buscar cliente'), { target: { value: 'Paulo' } });
    fireEvent.click(screen.getByRole('button', { name: /Vender para “Paulo”/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Salvar a venda nova' }));
    await waitFor(() => expect([h.consultasDeVendas, chamadasDeSessoes().length]).toEqual([2, 2]));
  });

  it('quem entra depois no mesmo aparelho não herda as sessões guardadas de quem saiu', async () => {
    const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    montar(cliente);
    await screen.findByText('Carla Dias', { exact: false });
    cleanup();

    h.usuario = 'u2';
    h.sessoes = [sessao('s-joana', { cliente_nome: 'Joana Alves', valor: 70, recebido_em: '2026-12-19T15:00:00-03:00' })];
    let liberar!: () => void;
    const espera = new Promise<void>((ok) => { liberar = ok; });
    const padrao = h.rpc.getMockImplementation()!;
    h.rpc.mockImplementation(async (nome: string, args: Args) => {
      if (nome === 'minhas_sessoes_cobradas') await espera;
      return padrao(nome, args);
    });
    h.consultasDeVendas = 0;
    montar(cliente);
    await waitFor(() => expect(h.consultasDeVendas).toBe(1));
    await act(async () => { await new Promise((ok) => setTimeout(ok, 40)); });
    expect(screen.queryByText('Carla Dias', { exact: false })).toBeNull();
    await act(async () => { liberar(); });
    await screen.findByText('Joana Alves', { exact: false });
    expect(screen.queryByText('Carla Dias', { exact: false })).toBeNull();
  });
});

describe('Minhas vendas: etiqueta da nota nas sessões', () => {
  beforeEach(() => {
    h.notas = [
      { venda_id: 's-carla', situacao: 'emitida', numero_nota: '1042', data_emissao: '2026-12-23', motivo: null },
      { venda_id: 'v-pacote', situacao: 'nao_precisa', numero_nota: null, data_emissao: null, motivo: 'ja_coberta' },
    ];
  });

  it('quem controla as notas vê Falta nota e Com nota nas sessões, como nas vendas', async () => {
    montar();
    await waitFor(() => expect(within(linhaDe('Bruno Lima')).getByText('Falta nota')).toBeInTheDocument());
    expect(within(linhaDe('Carla Dias')).getByText('Com nota')).toBeInTheDocument();
    expect(within(linhaDe('Ana Souza')).getByText('Não precisa')).toBeInTheDocument();
  });

  it('o administrador da clínica também vê', async () => {
    h.contexto = { papel: 'dono' };
    montar();
    await waitFor(() => expect(within(linhaDe('Bruno Lima')).getByText('Falta nota')).toBeInTheDocument());
  });

  it('pede ao servidor a situação das sessões pelo id delas, junto com as vendas pagas, e só as pagas e com valor', async () => {
    montar();
    await waitFor(() => expect(within(linhaDe('Bruno Lima')).getByText('Falta nota')).toBeInTheDocument());
    expect(idsPedidos().sort()).toEqual(['s-bruno', 's-carla', 'v-pacote']);
  });

  it('sessão sem valor não pede nota', async () => {
    h.sessoes = [sessao('s-zero', { cliente_nome: 'Joana Ramos', valor: 0 }), ...SESSOES()];
    montar();
    await screen.findByText('Joana Ramos', { exact: false });
    await waitFor(() => expect(within(linhaDe('Bruno Lima')).getByText('Falta nota')).toBeInTheDocument());
    expect(within(linhaDe('Joana Ramos')).queryByText(/Falta nota|Com nota|Não precisa/)).toBeNull();
    expect(idsPedidos()).not.toContain('s-zero');
  });

  it('tocar na etiqueta de uma sessão abre o mês em que o dinheiro entrou, não o mês em que a sessão foi', async () => {
    h.sessoes = [sessao('s-tarde', { cliente_nome: 'Lúcia Prado', data_sessao: '2026-11-20T09:00:00-03:00', recebido_em: '2026-12-23T16:45:00-03:00' })];
    h.vendas = [];
    montar();
    const atalho = await within(await screen.findByRole('region', { name: 'Vendas do mês' })).findByRole('link', { name: 'Nota fiscal: Falta nota. Abrir Notas fiscais do mês' });
    expect(atalho).toHaveAttribute('href', '/notas-fiscais?mes=2026-12');
    fireEvent.click(atalho);
    expect(await screen.findByText('Tela de Notas fiscais')).toBeInTheDocument();
  });

  it.each([['profissional'], ['recepcao']] as const)('quem é da equipe (%s) vê as sessões sem a etiqueta, e o servidor das notas nem é consultado', async (papel) => {
    h.contexto = { papel };
    montar();
    await screen.findByText('Carla Dias', { exact: false });
    expect(screen.queryByText(/Falta nota|Com nota|Não precisa/)).toBeNull();
    expect(idsPedidos()).toEqual([]);
    expect(within(linhaDe('Carla Dias')).getByText('Pago')).toBeInTheDocument();
  });
});

describe('Minhas vendas: se a lista das sessões não carregar', () => {
  it('avisa em vez de mostrar um total menor como se estivesse certo, e as vendas continuam na tela', async () => {
    h.sessoesFalham = true;
    montar();
    const aviso = await screen.findByRole('alert');
    expect(aviso).toHaveTextContent('Não consegui carregar as sessões cobradas deste mês');
    expect(aviso).toHaveTextContent('podem estar menores do que o real');
    expect(within(kpi('Recebido')).getByText(R(900))).toBeInTheDocument();
    expect(screen.getByText('Ana Souza', { exact: false })).toBeInTheDocument();
    expect(screen.queryByTestId('sessao-em-minhas-vendas')).toBeNull();
    expect(within(kpi('Vendas · ticket médio')).queryByText(/sessões?$/)).toBeNull();
  });

  it('"Tentar de novo" busca outra vez e, dando certo, o aviso some e as sessões entram nas contas', async () => {
    h.sessoesFalham = true;
    montar();
    const aviso = await screen.findByRole('alert');
    h.sessoesFalham = false;
    fireEvent.click(within(aviso).getByRole('button', { name: 'Tentar de novo' }));
    await screen.findByText('Carla Dias', { exact: false });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(within(kpi('Recebido')).getByText(R(1280))).toBeInTheDocument();
    expect(within(kpi('Vendas · ticket médio')).getByText('2 vendas + 2 sessões')).toBeInTheDocument();
  });

  it('se uma busca nova falhar com as sessões já na tela, o aviso aparece, e enquanto busca de novo "Tentar de novo" fica desligado', async () => {
    montar();
    await screen.findByText('Carla Dias', { exact: false });
    h.sessoesFalham = true;
    await act(async () => { await clienteDaTela.invalidateQueries({ queryKey: ['minhas-vendas'] }); });
    const aviso = await screen.findByRole('alert');
    expect(screen.getByText('Carla Dias', { exact: false })).toBeInTheDocument();

    let liberar!: () => void;
    const espera = new Promise<void>((ok) => { liberar = ok; });
    const padrao = h.rpc.getMockImplementation()!;
    h.rpc.mockImplementation(async (nome: string, args: Args) => {
      if (nome === 'minhas_sessoes_cobradas') await espera;
      return padrao(nome, args);
    });
    h.sessoesFalham = false;
    const botao = within(aviso).getByRole('button', { name: 'Tentar de novo' });
    expect(botao).toBeEnabled();
    const antes = chamadasDeSessoes().length;
    fireEvent.click(botao);
    await waitFor(() => expect(chamadasDeSessoes()).toHaveLength(antes + 1));
    await waitFor(() => expect(botao).toBeDisabled());
    await act(async () => { liberar(); });
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('sem aviso quando tudo carrega', async () => {
    montar();
    await screen.findByText('Carla Dias', { exact: false });
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
