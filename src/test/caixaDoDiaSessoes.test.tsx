import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { format } from 'date-fns';
import { reais } from '@/lib/clinica/agendaClinica';

type Args = Record<string, unknown>;

const h = vi.hoisted(() => ({
  vendas: [] as Array<Record<string, unknown>>,
  sessoes: [] as Array<Record<string, unknown>>,
  notas: [] as Array<Record<string, unknown>>,
  contexto: { papel: 'dono' } as null | { papel: 'dono' | 'profissional' | 'recepcao' },
  rpc: vi.fn(),
  sessoesFalham: false,
  notasFalham: false,
  consultasDeVendas: 0,
}));

vi.mock('@/integrations/supabase/client', () => {
  const cadeia: Record<string, unknown> = new Proxy({}, {
    get: (_a, prop) => {
      if (prop === 'select') h.consultasDeVendas += 1;
      if (prop === 'then') return (ok: (v: unknown) => unknown) => Promise.resolve({ data: h.vendas, error: null }).then(ok);
      return () => cadeia;
    },
  });
  return { supabase: { from: () => cadeia, rpc: (...a: unknown[]) => h.rpc(...a) } };
});
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/useClinicaContext', () => ({ useClinicaContext: () => ({ contexto: h.contexto, loading: false }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/components/clinica/BotaoEnviarCobranca', () => ({ default: () => <button type="button">Enviar cobrança</button> }));

import CaixaDoDia from '@/components/clinica/CaixaDoDia';

// Espaço do real (R$ 1.430,00) é um espaço especial; o texto da tela chega normalizado ao teste.
const R = (n: number) => reais(n).replace(/\s/g, ' ');

function venda(id: string, extra: Record<string, unknown>) {
  return {
    id, numero: 100, servico: 'Venda rápida', cliente_nome: 'Cliente Um', valor_total: 150, forma_pagamento: 'pix', status: 'confirmado',
    created_at: '2026-12-28T10:00:00-03:00', data_venda: '2026-12-28T10:00:00-03:00', motivo_cancelamento: null, ...extra,
  };
}

function sessao(id: string, extra: Record<string, unknown>) {
  return {
    sessao_id: id, agendamento_id: `ag-${id}`, paciente_id: `pa-${id}`, cliente_nome: 'Cliente Dois', terapeuta_id: 'u-prof', profissional_nome: 'Renata Souza',
    valor: 180, forma: 'pix', recebido_em: '2026-12-28T11:05:00-03:00', data_sessao: '2026-12-28T10:30:00-03:00', ...extra,
  };
}

// O dia inventado do desenho que o Rafael aprovou.
const VENDAS_DO_DESENHO = () => [
  venda('v41', { cliente_nome: 'Beatriz Almeida', numero: 41, servico: 'Pacote de 10 sessões', valor_total: 900, forma_pagamento: 'pix', created_at: '2026-12-28T09:12:00-03:00', data_venda: '2026-12-28T09:12:00-03:00' }),
  venda('v42', { cliente_nome: 'Carlos Pereira', numero: 42, valor_total: 150, forma_pagamento: 'cartao', status: 'pendente', created_at: '2026-12-28T10:40:00-03:00', data_venda: '2026-12-28T10:40:00-03:00' }),
];
const SESSOES_DO_DESENHO = () => [
  sessao('s-helena', { cliente_nome: 'Helena Duarte', valor: 180, forma: 'pix', recebido_em: '2026-12-28T11:05:00-03:00', profissional_nome: 'Renata Souza' }),
  sessao('s-julia', { cliente_nome: 'Júlia Fontes', valor: 150, forma: 'dinheiro', recebido_em: '2026-12-28T14:20:00-03:00', profissional_nome: 'Renata Souza' }),
  sessao('s-otavio', { cliente_nome: 'Otávio Ramos', valor: 200, forma: 'cartao', recebido_em: '2026-12-28T16:45:00-03:00', profissional_nome: 'Marcos Lima' }),
];

let clienteDaTela: QueryClient;

function montar() {
  clienteDaTela = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={clienteDaTela}>
      <MemoryRouter initialEntries={['/agenda-clinica']}>
        <Routes>
          <Route path="/agenda-clinica" element={<CaixaDoDia />} />
          <Route path="/notas-fiscais" element={<p>Tela de Notas fiscais</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const linhaDe = (cliente: string) => screen.getByText(new RegExp(cliente)).closest('div.rounded-xl') as HTMLElement;
const cartaoDe = (titulo: string) => screen.getByText(titulo).closest('div.rounded-2xl') as HTMLElement;
const idsPedidos = () => h.rpc.mock.calls.filter((c) => c[0] === 'notas_das_vendas').flatMap((c) => (c[1] as Args).p_ids as string[]);
const hora = (iso: string) => format(new Date(iso), 'HH:mm');

function nomesNaOrdemDaTela(nomes: string[]): string[] {
  const linhas = Array.from(screen.getByRole('region', { name: 'Caixa do dia' }).querySelectorAll('div.rounded-xl'));
  return linhas.map((l) => nomes.find((n) => l.textContent?.includes(n)) ?? '?');
}

beforeEach(() => {
  h.contexto = { papel: 'dono' };
  h.vendas = VENDAS_DO_DESENHO();
  h.sessoes = SESSOES_DO_DESENHO();
  h.notas = [];
  h.sessoesFalham = false;
  h.notasFalham = false;
  h.consultasDeVendas = 0;
  h.rpc.mockReset();
  h.rpc.mockImplementation(async (nome: string, args: Args) => {
    if (nome === 'caixa_sessoes_do_dia') {
      return h.sessoesFalham ? { data: null, error: { message: 'falha de rede' } } : { data: h.sessoes, error: null };
    }
    if (nome === 'notas_das_vendas') {
      if (h.notasFalham) return { data: null, error: { message: 'so_o_administrador' } };
      return { data: h.notas.filter((n) => (args.p_ids as string[]).includes(n.venda_id as string)), error: null };
    }
    return { data: null, error: { message: `função inesperada: ${nome}` } };
  });
});

afterEach(() => cleanup());

describe('Caixa do dia com as sessões cobradas na hora', () => {
  it('junta vendas e sessões numa lista só, da mais nova para a mais antiga', async () => {
    montar();
    await screen.findByText('Otávio Ramos', { exact: false });
    expect(nomesNaOrdemDaTela(['Otávio Ramos', 'Júlia Fontes', 'Helena Duarte', 'Carlos Pereira', 'Beatriz Almeida']))
      .toEqual(['Otávio Ramos', 'Júlia Fontes', 'Helena Duarte', 'Carlos Pereira', 'Beatriz Almeida']);
    expect(screen.getAllByTestId('sessao-do-caixa')).toHaveLength(3);
  });

  it('"Recebido hoje" soma as sessões, com a linha "1 venda + 3 sessões"; "A receber" continua só das vendas', async () => {
    montar();
    await screen.findByText('Otávio Ramos', { exact: false });
    const recebido = within(cartaoDe('Recebido hoje'));
    expect(recebido.getByText(R(1430))).toBeInTheDocument();
    expect(recebido.getByText('1 venda + 3 sessões')).toBeInTheDocument();
    expect(within(cartaoDe('A receber')).getByText(R(150))).toBeInTheDocument();
  });

  it('as formas de pagamento somam venda e sessão: Pix = venda de 900 + sessão de 180', async () => {
    montar();
    await screen.findByText('Otávio Ramos', { exact: false });
    expect(screen.getByText(`Pix: ${R(1080)}`)).toBeInTheDocument();
    expect(screen.getByText(`Cartão: ${R(200)}`)).toBeInTheDocument();
    expect(screen.getByText(`Dinheiro: ${R(150)}`)).toBeInTheDocument();
  });

  it('a linha da sessão traz nome, valor, forma, hora e profissional, o selo Pago, e não tem número de venda nem botões', async () => {
    montar();
    await screen.findByText('Otávio Ramos', { exact: false });
    const linha = linhaDe('Otávio Ramos');
    expect(within(linha).getByText(R(200))).toBeInTheDocument();
    expect(within(linha).getByText(`Sessão avulsa · Cartão · ${hora('2026-12-28T16:45:00-03:00')} · com Marcos`)).toBeInTheDocument();
    expect(within(linha).getByText('Pago')).toBeInTheDocument();
    expect(within(linha).queryByText(/Nº/)).toBeNull();
    expect(within(linha).queryByRole('button')).toBeNull();
    expect(within(linhaDe('Helena Duarte')).getByText(`Sessão avulsa · Pix · ${hora('2026-12-28T11:05:00-03:00')} · com Renata`)).toBeInTheDocument();
  });

  it('as vendas continuam como eram: número, "Confirmar pagamento", "Enviar cobrança" e "Cancelar"', async () => {
    montar();
    await screen.findByText('Carlos Pereira', { exact: false });
    const pendente = linhaDe('Carlos Pereira');
    expect(within(pendente).getByText('Nº 42 · Carlos Pereira')).toBeInTheDocument();
    expect(within(pendente).getByRole('button', { name: 'Confirmar pagamento' })).toBeInTheDocument();
    expect(within(pendente).getByRole('button', { name: 'Enviar cobrança' })).toBeInTheDocument();
    expect(within(pendente).getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();
    expect(within(linhaDe('Beatriz Almeida')).getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();
  });

  it('pede ao servidor a lista das sessões sem mandar nada: quem decide o que cada perfil vê é o servidor', async () => {
    montar();
    await screen.findByText('Otávio Ramos', { exact: false });
    const chamadas = h.rpc.mock.calls.filter((c) => c[0] === 'caixa_sessoes_do_dia');
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]).toEqual(['caixa_sessoes_do_dia']);
  });

  it('sessão de outro dia, recebida hoje, diz de que dia era', async () => {
    h.sessoes = [sessao('s-antiga', { cliente_nome: 'Lúcia Prado', data_sessao: '2026-12-21T09:00:00-03:00', recebido_em: '2026-12-28T16:45:00-03:00', forma: 'cartao', profissional_nome: 'Marcos Lima' })];
    montar();
    await screen.findByText('Lúcia Prado', { exact: false });
    expect(within(linhaDe('Lúcia Prado')).getByText(`Sessão avulsa · Cartão · ${hora('2026-12-28T16:45:00-03:00')} · com Marcos · sessão de 21/12`)).toBeInTheDocument();
  });

  it('sessão sem forma gravada aparece como "Forma não informada", na linha e na soma das formas', async () => {
    h.vendas = [];
    h.sessoes = [sessao('s-sem-forma', { cliente_nome: 'Mário Cunha', valor: 90, forma: 'nao_informada', profissional_nome: null })];
    montar();
    await screen.findByText('Mário Cunha', { exact: false });
    expect(within(linhaDe('Mário Cunha')).getByText(`Sessão avulsa · Forma não informada · ${hora('2026-12-28T11:05:00-03:00')}`)).toBeInTheDocument();
    expect(screen.getByText(`Forma não informada: ${R(90)}`)).toBeInTheDocument();
  });
});

describe('Caixa do dia: quando não há sessão cobrada na hora, nada muda', () => {
  it('sem sessões não aparece a linha "de onde veio" e o total é só das vendas', async () => {
    h.sessoes = [];
    montar();
    await screen.findByText('Beatriz Almeida', { exact: false });
    expect(within(cartaoDe('Recebido hoje')).getByText(R(900))).toBeInTheDocument();
    expect(screen.queryByText(/venda \+|sessões?$/)).toBeNull();
    expect(screen.queryByTestId('sessao-do-caixa')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('só sessões, nenhuma venda: mostra a lista e o total delas, não a mensagem de vazio', async () => {
    h.vendas = [];
    montar();
    await screen.findByText('Otávio Ramos', { exact: false });
    expect(within(cartaoDe('Recebido hoje')).getByText(R(530))).toBeInTheDocument();
    expect(within(cartaoDe('Recebido hoje')).getByText('3 sessões')).toBeInTheDocument();
    expect(within(cartaoDe('A receber')).getByText(R(0))).toBeInTheDocument();
    expect(screen.queryByText(/Nenhuma venda ou sessão/)).toBeNull();
  });

  it('sem venda e sem sessão, diz que nada foi cobrado hoje', async () => {
    h.vendas = [];
    h.sessoes = [];
    montar();
    expect(await screen.findByText('Nenhuma venda ou sessão cobrada hoje.')).toBeInTheDocument();
  });
});

describe('Caixa do dia: carregamento e atualização', () => {
  it('espera as sessões chegarem antes de mostrar o total: nunca aparece um "Recebido hoje" só com as vendas', async () => {
    let liberar!: () => void;
    const espera = new Promise<void>((ok) => { liberar = ok; });
    const padrao = h.rpc.getMockImplementation()!;
    h.rpc.mockImplementation(async (nome: string, args: Args) => {
      if (nome === 'caixa_sessoes_do_dia') await espera;
      return padrao(nome, args);
    });
    montar();
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('caixa_sessoes_do_dia'));
    await waitFor(() => expect(h.consultasDeVendas).toBe(1));
    await act(async () => { await new Promise((ok) => setTimeout(ok, 40)); });
    expect(screen.queryByText('Recebido hoje')).toBeNull();
    expect(screen.queryByText('Beatriz Almeida', { exact: false })).toBeNull();
    await act(async () => { liberar(); });
    await screen.findByText('Otávio Ramos', { exact: false });
    expect(within(cartaoDe('Recebido hoje')).getByText(R(1430))).toBeInTheDocument();
  });

  it('confirmar um pagamento busca de novo as vendas e as sessões do caixa e avisa a Agenda da clínica', async () => {
    montar();
    await screen.findByText('Carlos Pereira', { exact: false });
    clienteDaTela.setQueryDefaults(['clinica-agenda'], { gcTime: Infinity });
    clienteDaTela.setQueryData(['clinica-agenda', '2026-12-28', '2027-01-04'], []);
    const sessoesPedidas = () => h.rpc.mock.calls.filter((c) => c[0] === 'caixa_sessoes_do_dia').length;
    expect([h.consultasDeVendas, sessoesPedidas()]).toEqual([1, 1]);
    fireEvent.click(within(linhaDe('Carlos Pereira')).getByRole('button', { name: 'Confirmar pagamento' }));
    await waitFor(() => expect([h.consultasDeVendas, sessoesPedidas()]).toEqual([2, 2]));
    expect(clienteDaTela.getQueryState(['clinica-agenda', '2026-12-28', '2027-01-04'])?.isInvalidated).toBe(true);
  });
});

describe('Caixa do dia: etiqueta da nota nas sessões', () => {
  beforeEach(() => {
    h.notas = [
      { venda_id: 's-julia', situacao: 'emitida', numero_nota: '1042', data_emissao: '2026-12-21', motivo: null },
      { venda_id: 'v41', situacao: 'nao_precisa', numero_nota: null, data_emissao: null, motivo: 'ja_coberta' },
    ];
  });

  it('o administrador vê Falta nota e Com nota nas sessões, com o mesmo desenho das vendas', async () => {
    montar();
    await waitFor(() => expect(within(linhaDe('Helena Duarte')).getByText('Falta nota')).toBeInTheDocument());
    expect(within(linhaDe('Júlia Fontes')).getByText('Com nota')).toBeInTheDocument();
    expect(within(linhaDe('Otávio Ramos')).getByText('Falta nota')).toBeInTheDocument();
    expect(within(linhaDe('Beatriz Almeida')).getByText('Não precisa')).toBeInTheDocument();
  });

  it('pede ao servidor a situação das sessões pelo id delas, junto com as vendas pagas, e só as pagas', async () => {
    montar();
    await waitFor(() => expect(within(linhaDe('Helena Duarte')).getByText('Falta nota')).toBeInTheDocument());
    expect(idsPedidos().sort()).toEqual(['s-helena', 's-julia', 's-otavio', 'v41']);
  });

  it('tocar na etiqueta de uma sessão abre o mês em que o dinheiro entrou, não o mês em que a sessão foi', async () => {
    h.sessoes = [sessao('s-antiga', { cliente_nome: 'Lúcia Prado', data_sessao: '2026-11-20T09:00:00-03:00', recebido_em: '2026-12-28T16:45:00-03:00' })];
    montar();
    const atalho = await within(await screen.findByRole('region', { name: 'Caixa do dia' })).findByRole('link', { name: 'Nota fiscal: Falta nota. Abrir Notas fiscais do mês' });
    expect(atalho).toHaveAttribute('href', '/notas-fiscais?mes=2026-12');
    fireEvent.click(atalho);
    expect(await screen.findByText('Tela de Notas fiscais')).toBeInTheDocument();
  });

  it('a recepção vê as sessões que registrou, sem a etiqueta, e o servidor das notas nem é consultado', async () => {
    h.contexto = { papel: 'recepcao' };
    montar();
    await screen.findByText('Otávio Ramos', { exact: false });
    expect(screen.queryByText(/Falta nota|Com nota|Não precisa/)).toBeNull();
    expect(idsPedidos()).toEqual([]);
    expect(within(linhaDe('Otávio Ramos')).queryByRole('button')).toBeNull();
  });

  it('se o servidor das notas falhar, as sessões continuam na lista, só sem a etiqueta', async () => {
    h.notasFalham = true;
    montar();
    await screen.findByText('Otávio Ramos', { exact: false });
    await waitFor(() => expect(idsPedidos().length).toBeGreaterThan(0));
    expect(screen.queryByText('Falta nota')).toBeNull();
    expect(within(linhaDe('Otávio Ramos')).getByText('Pago')).toBeInTheDocument();
  });
});

describe('Caixa do dia: se a lista das sessões não carregar', () => {
  it('avisa em vez de mostrar um total menor como se estivesse certo, e as vendas continuam na tela', async () => {
    h.sessoesFalham = true;
    montar();
    const aviso = await screen.findByRole('alert');
    expect(aviso).toHaveTextContent('Não consegui carregar as sessões cobradas hoje');
    expect(aviso).toHaveTextContent('pode estar menor do que o real');
    expect(within(cartaoDe('Recebido hoje')).getByText(R(900))).toBeInTheDocument();
    expect(screen.getByText('Beatriz Almeida', { exact: false })).toBeInTheDocument();
    expect(screen.queryByTestId('sessao-do-caixa')).toBeNull();
    expect(within(cartaoDe('Recebido hoje')).queryByText(/sessões?$/)).toBeNull();
  });

  it('"Tentar de novo" busca outra vez e, dando certo, o aviso some e as sessões entram no total', async () => {
    h.sessoesFalham = true;
    montar();
    const aviso = await screen.findByRole('alert');
    h.sessoesFalham = false;
    fireEvent.click(within(aviso).getByRole('button', { name: 'Tentar de novo' }));
    await screen.findByText('Otávio Ramos', { exact: false });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(within(cartaoDe('Recebido hoje')).getByText(R(1430))).toBeInTheDocument();
    expect(within(cartaoDe('Recebido hoje')).getByText('1 venda + 3 sessões')).toBeInTheDocument();
  });

  it('sem aviso quando tudo carrega', async () => {
    montar();
    await screen.findByText('Otávio Ramos', { exact: false });
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
