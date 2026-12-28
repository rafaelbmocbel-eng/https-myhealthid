import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { ClienteDoAceite, ResumoDoTermo } from '@/lib/equipeDaClinica/tipos';
import { ADMIN, MARINA, clienteDoAceite, clientes, resumoDoTermo } from './helpers/equipeDaClinicaFixture';

type Args = Record<string, unknown>;

const h = vi.hoisted(() => ({
  rpc: vi.fn(),
  toast: vi.fn(),
  whats: vi.fn(),
  ordem: [] as string[],
  userId: '00000000-0000-4000-8000-0000000000a1',
  contexto: null as null | { papel: 'dono' | 'profissional' | 'recepcao' },
  carregando: false,
}));

vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...a: unknown[]) => h.rpc(...a) } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: h.userId }, loading: false, authReady: true }) }));
vi.mock('@/hooks/useClinicaContext', () => ({ useClinicaContext: () => ({ contexto: h.contexto, loading: h.carregando }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/utils/whatsapp', () => ({
  shareViaWhatsApp: (...a: unknown[]) => {
    h.ordem.push('whatsapp');
    return h.whats(...a);
  },
}));

import PedirAceiteDoTermo from '@/pages/PedirAceiteDoTermo';

// O servidor de mentira guarda os clientes na memória, aplica a aba, o filtro e o profissional e anota os pedidos feitos.
let termo: ResumoDoTermo;
let faltam: ClienteDoAceite[];
let aceitaram: ClienteDoAceite[];
let falhaEm: { funcao: string; mensagem: string } | null = null;

const copia = <T,>(valor: T): T => JSON.parse(JSON.stringify(valor));
const chamadas = (nome: string) => h.rpc.mock.calls.filter((c) => c[0] === nome).map((c) => c[1] as Args);
const normal = (texto: string | null) => (texto ?? '').replace(/\u00a0/g, ' ');
const haDias = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const idDe = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function filtrar(lista: ClienteDoAceite[], args: Args): ClienteDoAceite[] {
  return lista
    .filter((c) => !args.p_profissional || c.profissional_id === args.p_profissional)
    .filter((c) => {
      if (args.p_filtro === 'sem_telefone') return !c.tem_telefone;
      if (args.p_filtro === 'consulta_marcada') return c.proxima_sessao !== null;
      if (args.p_filtro === 'atendidos_60_dias') return c.ultima_sessao !== null;
      return true;
    });
}

function responder(nome: string, args: Args): { data: unknown; error: { message: string } | null } {
  if (falhaEm?.funcao === nome) return { data: null, error: { message: falhaEm.mensagem } };
  switch (nome) {
    case 'clinica_termo_resumo':
      return args.p_profissional === MARINA
        ? { data: { ...termo, total: 96, aceitaram: 33, faltam: 63, faltam_com_telefone: 60, faltam_com_consulta: 10, pedidos_ultimos_7_dias: 0 }, error: null }
        : { data: termo, error: null };
    case 'clinica_clientes_termo': {
      const base = args.p_aba === 'aceitaram' ? aceitaram : faltam;
      const todos = filtrar(base, args);
      const inicio = Number(args.p_deslocamento);
      return { data: { total: todos.length, itens: todos.slice(inicio, inicio + Number(args.p_limite)) }, error: null };
    }
    case 'clinica_registrar_pedido_aceite': {
      h.ordem.push('registrar');
      const ids = args.p_paciente_ids as string[];
      for (const c of faltam) if (ids.includes(c.paciente_id)) c.ultimo_pedido_em = new Date().toISOString();
      return { data: ids.length, error: null };
    }
    default:
      return { data: null, error: { message: `função inesperada: ${nome}` } };
  }
}

function servidor(nome: string, args: Args) {
  const resposta = responder(nome, args);
  return { data: copia(resposta.data), error: resposta.error };
}

function listaPadrao(): ClienteDoAceite[] {
  return [
    clienteDoAceite({ paciente_id: idDe(1), nome: 'ALFA', sobrenome: 'DA SILVA', telefone: '91988887771', ultima_sessao: '2026-12-20', proxima_sessao: '2026-12-30' }),
    clienteDoAceite({ paciente_id: idDe(2), nome: 'BRAVO', sobrenome: 'DE SOUZA', telefone: '91988887772', ultimo_pedido_em: haDias(2) }),
    clienteDoAceite({ paciente_id: idDe(3), nome: 'CHARLIE', sobrenome: 'LIMA', telefone: null, tem_telefone: false }),
    clienteDoAceite({ paciente_id: idDe(4), nome: 'DELTA', sobrenome: 'COSTA', telefone: '91988887774', ultimo_pedido_em: haDias(10), proxima_sessao: '2026-12-29' }),
    clienteDoAceite({ paciente_id: idDe(5), nome: 'ECHO', sobrenome: null, telefone: '91988887775', ultima_sessao: null }),
  ];
}

function Local() {
  const { pathname, search } = useLocation();
  return <p data-testid="local">{pathname}{search}</p>;
}

function renderizar(endereco = '/equipe-da-clinica/aceite-do-termo') {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={cliente}>
      <MemoryRouter initialEntries={[endereco]}>
        <Routes>
          <Route path="/equipe-da-clinica/aceite-do-termo" element={<PedirAceiteDoTermo />} />
          <Route path="/equipe-da-clinica" element={<p>Tela Equipe da clínica</p>} />
          <Route path="/clinica" element={<p>Tela Minha Clínica</p>} />
          <Route path="/hoje" element={<p>Tela Hoje</p>} />
        </Routes>
        <Local />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const local = () => screen.getByTestId('local').textContent;
const esperarLista = () => screen.findAllByTestId('linha-do-aceite');
const linhaDe = (nome: string) => screen.getByText(nome).closest('li') as HTMLElement;
const caixaDe = (nome: string) => within(linhaDe(nome)).getByRole('checkbox');
const botaoDePedir = (n: number) => screen.getByRole('button', { name: n === 1 ? 'Pedir o aceite (1) pelo WhatsApp' : `Pedir o aceite (${n}) pelo WhatsApp` });

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
});

beforeEach(() => {
  termo = resumoDoTermo();
  faltam = listaPadrao();
  aceitaram = [
    clienteDoAceite({ paciente_id: idDe(101), nome: 'FOXTROT', sobrenome: 'ALVES', telefone: null, aceito_em: '2026-12-02T15:00:00Z', proxima_sessao: '2026-12-31' }),
    clienteDoAceite({ paciente_id: idDe(102), nome: 'GOLF', sobrenome: 'REIS', telefone: null, aceito_em: '2026-11-20T15:00:00Z' }),
  ];
  falhaEm = null;
  h.userId = ADMIN;
  h.contexto = { papel: 'dono' };
  h.carregando = false;
  h.ordem = [];
  h.rpc.mockReset();
  h.rpc.mockImplementation(async (nome: string, args: Args) => servidor(nome, args));
  h.toast.mockReset();
  h.whats.mockReset();
  h.whats.mockResolvedValue({ success: true });
});

afterEach(() => cleanup());

describe('Pedir o aceite do termo: quem pode ver', () => {
  it.each([
    ['profissional de uma clínica', { papel: 'profissional' as const }],
    ['recepção', { papel: 'recepcao' as const }],
    ['quem atende sozinho (sem clínica)', null],
  ])('%s vê o aviso e nenhuma pergunta vai ao servidor', async (_quem, contexto) => {
    h.contexto = contexto;
    renderizar();
    expect(await screen.findByText('Esta página é do administrador da clínica.')).toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalled();
    expect(screen.queryByTestId('linha-do-aceite')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para Hoje' }));
    expect(await screen.findByText('Tela Hoje')).toBeInTheDocument();
  });

  it('enquanto o contexto da clínica carrega, não pergunta nada', () => {
    h.carregando = true;
    renderizar();
    expect(screen.getByLabelText('Carregando')).toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalled();
  });
});

describe('Pedir o aceite do termo: o resumo', () => {
  it('mostra quantos já aceitaram o termo atual, os números de quem falta e os pedidos da semana', async () => {
    renderizar();
    await esperarLista();
    expect(screen.getByRole('heading', { name: 'Pedir o aceite do termo' })).toBeInTheDocument();
    expect(screen.getByText('Quem ainda não aceitou o termo atual não pode ser atendido por outro profissional da equipe.')).toBeInTheDocument();
    expect(screen.getByTestId('andamento-do-aceite')).toHaveTextContent('73 de 418');
    expect(screen.getByRole('progressbar', { name: 'Clientes que já aceitaram o termo atual' })).toHaveAttribute('aria-valuenow', '17');
    const minis = ['Ativos sem aceite', 'Desses, com telefone', 'Com consulta marcada'].map((r) => normal(screen.getByText(r).parentElement?.textContent ?? ''));
    expect(minis).toEqual(['Ativos sem aceite345', 'Desses, com telefone301', 'Com consulta marcada52']);
    expect(screen.getByText('5 pedidos enviados nos últimos 7 dias.')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Faltam aceitar (345)' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Já aceitaram (73)' })).toHaveAttribute('aria-selected', 'false');
  });

  it('sem pedidos na semana, a linha dos pedidos não aparece; no singular, fala "1 pedido"', async () => {
    termo = resumoDoTermo({ pedidos_ultimos_7_dias: 0 });
    renderizar();
    await esperarLista();
    expect(screen.queryByText(/pedidos? enviados? nos últimos 7 dias/)).not.toBeInTheDocument();
    cleanup();
    termo = resumoDoTermo({ pedidos_ultimos_7_dias: 1 });
    renderizar();
    await esperarLista();
    expect(screen.getByText('1 pedido enviado nos últimos 7 dias.')).toBeInTheDocument();
  });

  it('quem já aceitou pode ser passado para outro profissional: o botão leva a Minha Clínica', async () => {
    renderizar();
    await esperarLista();
    expect(screen.getByText('Quem já aceitou pode ser passado para outro profissional.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Passar' }));
    expect(await screen.findByText('Tela Minha Clínica')).toBeInTheDocument();
  });

  it('o botão de voltar leva à tela da equipe', async () => {
    renderizar();
    await esperarLista();
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(await screen.findByText('Tela Equipe da clínica')).toBeInTheDocument();
  });

  it('mostra a mensagem que vai no WhatsApp, sem o nome de ninguém e sem dizer que os dados são "para a clínica"', async () => {
    renderizar();
    await esperarLista();
    const caixa = normal(screen.getByTestId('mensagem-do-pedido').textContent);
    expect(caixa).toContain('Olá, [nome do cliente]! Atualizamos o termo de privacidade do seu atendimento.');
    expect(caixa).toContain('/paciente/perfil');
    expect(caixa).not.toContain('{nome}');
    expect(normal(document.body.textContent)).not.toMatch(/para a clínica/i);
  });
});

describe('Pedir o aceite do termo: a lista', () => {
  it('mostra cada cliente com o nome escrito como se escreve um nome, a linha de apoio e a situação do pedido', async () => {
    renderizar();
    const linhas = await esperarLista();
    expect(linhas.map((l) => l.querySelector('span')?.textContent)).toEqual(['Alfa da Silva', 'Bravo de Souza', 'Charlie Lima', 'Delta Costa', 'Echo']);
    const texto = (nome: string) => normal(linhaDe(nome).textContent);
    expect(texto('Alfa da Silva')).toContain('Marina Souza · última sessão 20/12 · próxima 30/12');
    expect(texto('Alfa da Silva')).toContain('Sem pedido');
    expect(texto('Bravo de Souza')).toContain('Pedido há 2 dias');
    expect(texto('Charlie Lima')).toContain('Sem telefone');
    expect(texto('Delta Costa')).toContain('Pedido há 10 dias');
    expect(texto('Echo')).toContain('sem sessão registrada');
    expect(screen.getByText('Mostrando 5 de 5')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ver mais' })).not.toBeInTheDocument();
  });

  it('o cliente sem telefone não pode ser marcado, porque não há como abrir o WhatsApp', async () => {
    renderizar();
    await esperarLista();
    expect(caixaDe('Charlie Lima')).toBeDisabled();
    expect(caixaDe('Alfa da Silva')).toBeEnabled();
  });

  it('começa tudo desmarcado e sem a barra de pedir', async () => {
    renderizar();
    await esperarLista();
    for (const nome of ['Alfa da Silva', 'Bravo de Souza', 'Delta Costa', 'Echo']) expect(caixaDe(nome)).not.toBeChecked();
    expect(screen.queryByRole('button', { name: /Pedir o aceite \(\d+\) pelo WhatsApp/ })).not.toBeInTheDocument();
  });

  it('"Marcar os 20 primeiros" pula quem recebeu pedido há menos de 7 dias e quem está sem telefone', async () => {
    renderizar();
    await esperarLista();
    fireEvent.click(screen.getByRole('button', { name: 'Marcar os 20 primeiros' }));
    expect(caixaDe('Alfa da Silva')).toBeChecked();
    expect(caixaDe('Bravo de Souza')).not.toBeChecked();
    expect(caixaDe('Delta Costa')).toBeChecked();
    expect(caixaDe('Echo')).toBeChecked();
    expect(botaoDePedir(3)).toBeInTheDocument();
    expect(screen.getByText('Quem recebeu o pedido há menos de 7 dias vem desmarcado, para ninguém receber duas vezes seguidas.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Limpar seleção' }));
    expect(caixaDe('Alfa da Silva')).not.toBeChecked();
    expect(screen.queryByRole('button', { name: /Pedir o aceite \(\d+\)/ })).not.toBeInTheDocument();
  });

  it('quem recebeu pedido há pouco ainda pode ser marcado à mão', async () => {
    renderizar();
    await esperarLista();
    fireEvent.click(caixaDe('Bravo de Souza'));
    expect(caixaDe('Bravo de Souza')).toBeChecked();
    expect(botaoDePedir(1)).toBeInTheDocument();
    fireEvent.click(caixaDe('Bravo de Souza'));
    expect(screen.queryByRole('button', { name: /Pedir o aceite \(\d+\)/ })).not.toBeInTheDocument();
  });

  it('"ver mais" traz os próximos 30 e some quando acabou a lista', async () => {
    faltam = clientes(45);
    renderizar();
    await esperarLista();
    expect(screen.getAllByTestId('linha-do-aceite')).toHaveLength(30);
    expect(screen.getByText(/Mostrando 30 de 45/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'ver mais' }));
    await waitFor(() => expect(screen.getAllByTestId('linha-do-aceite')).toHaveLength(45));
    expect(screen.getByText('Mostrando 45 de 45')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ver mais' })).not.toBeInTheDocument();
    expect(chamadas('clinica_clientes_termo').map((a) => a.p_deslocamento)).toEqual([0, 30]);
    expect(chamadas('clinica_clientes_termo').every((a) => a.p_limite === 30)).toBe(true);
  });

  it('lista vazia: diz que todos aceitaram, ou que não há ninguém naquele filtro', async () => {
    faltam = [];
    renderizar();
    expect(await screen.findByText('Todos os clientes ativos já aceitaram o termo atual.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Com consulta marcada/ }));
    expect(await screen.findByText('Nenhum cliente nesta lista.')).toBeInTheDocument();
  });
});

describe('Pedir o aceite do termo: abas e filtros', () => {
  it('os filtros de quem falta têm a contagem do servidor', async () => {
    renderizar();
    await esperarLista();
    const filtros = within(screen.getByRole('group', { name: 'Filtros da lista' })).getAllByRole('button').map((b) => b.textContent);
    expect(filtros).toEqual(['Todos os ativos (345)', 'Com consulta marcada (52)', 'Atendidos nos últimos 60 dias (188)', 'Sem telefone (44)']);
    expect(screen.getByRole('button', { name: 'Todos os ativos (345)' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('escolher um filtro muda o endereço, pergunta de novo ao servidor e solta a seleção', async () => {
    renderizar();
    await esperarLista();
    fireEvent.click(caixaDe('Alfa da Silva'));
    expect(botaoDePedir(1)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Com consulta marcada \(52\)/ }));
    await waitFor(() => expect(local()).toBe('/equipe-da-clinica/aceite-do-termo?filtro=consulta_marcada'));
    await waitFor(() => expect(chamadas('clinica_clientes_termo')).toContainEqual({
      p_aba: 'faltam', p_filtro: 'consulta_marcada', p_profissional: null, p_limite: 30, p_deslocamento: 0,
    }));
    await waitFor(() => expect(screen.getAllByTestId('linha-do-aceite')).toHaveLength(2));
    expect(screen.queryByRole('button', { name: /Pedir o aceite \(\d+\)/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Com consulta marcada \(52\)/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('o filtro "Sem telefone" mostra quem não dá para chamar, sem caixa de marcar ativa', async () => {
    renderizar('/equipe-da-clinica/aceite-do-termo?filtro=sem_telefone');
    const linhas = await esperarLista();
    expect(linhas).toHaveLength(1);
    expect(within(linhas[0]).getByText('Charlie Lima')).toBeInTheDocument();
    expect(within(linhas[0]).getByRole('checkbox')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Marcar os 20 primeiros' })).toBeDisabled();
  });

  it('a aba "Já aceitaram" mostra quando cada um aceitou, sem caixa de marcar nem mensagem do WhatsApp', async () => {
    renderizar();
    await esperarLista();
    fireEvent.click(screen.getByRole('tab', { name: 'Já aceitaram (73)' }));
    await waitFor(() => expect(local()).toBe('/equipe-da-clinica/aceite-do-termo?aba=aceitaram'));
    await waitFor(() => expect(screen.getByText('Foxtrot Alves')).toBeInTheDocument());
    expect(chamadas('clinica_clientes_termo')).toContainEqual({
      p_aba: 'aceitaram', p_filtro: 'todos', p_profissional: null, p_limite: 30, p_deslocamento: 0,
    });
    expect(normal(linhaDe('Foxtrot Alves').textContent)).toContain('Aceitou em 02/12/2026');
    expect(normal(linhaDe('Golf Reis').textContent)).toContain('Aceitou em 20/11/2026');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByTestId('mensagem-do-pedido')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Marcar os 20 primeiros' })).not.toBeInTheDocument();
    const filtros = within(screen.getByRole('group', { name: 'Filtros da lista' })).getAllByRole('button').map((b) => b.textContent);
    expect(filtros).toEqual(['Todos (73)', 'Com consulta marcada', 'Atendidos nos últimos 60 dias']);
  });

  it('trocar de aba com o filtro "Sem telefone" ligado volta para "Todos", que é o que existe lá', async () => {
    renderizar('/equipe-da-clinica/aceite-do-termo?filtro=sem_telefone');
    await esperarLista();
    fireEvent.click(screen.getByRole('tab', { name: 'Já aceitaram (73)' }));
    await waitFor(() => expect(local()).toBe('/equipe-da-clinica/aceite-do-termo?aba=aceitaram'));
  });

  it('endereço com aba, filtro ou profissional estranhos cai nos padrões', async () => {
    renderizar('/equipe-da-clinica/aceite-do-termo?aba=outra&filtro=lixo&prof=nao-e-um-id');
    await esperarLista();
    expect(chamadas('clinica_clientes_termo')[0]).toEqual({
      p_aba: 'faltam', p_filtro: 'todos', p_profissional: null, p_limite: 30, p_deslocamento: 0,
    });
    expect(chamadas('clinica_termo_resumo')).toEqual([{ p_profissional: null }]);
  });
});

describe('Pedir o aceite do termo: por profissional', () => {
  it('lista quem tem clientes e filtra a lista e os números pelo profissional escolhido', async () => {
    renderizar();
    await esperarLista();
    const campo = screen.getByLabelText('Profissional') as HTMLSelectElement;
    expect(Array.from(campo.options).map((o) => o.textContent)).toEqual([
      'Todos os profissionais', 'Rafael Teste (você) · faltam 282', 'Marina Souza · faltam 63',
    ]);
    fireEvent.change(campo, { target: { value: MARINA } });
    await waitFor(() => expect(local()).toBe(`/equipe-da-clinica/aceite-do-termo?prof=${MARINA}`));
    await waitFor(() => expect(screen.getByTestId('andamento-do-aceite')).toHaveTextContent('33 de 96'));
    expect(chamadas('clinica_termo_resumo')).toContainEqual({ p_profissional: MARINA });
    expect(chamadas('clinica_clientes_termo')).toContainEqual({
      p_aba: 'faltam', p_filtro: 'todos', p_profissional: MARINA, p_limite: 30, p_deslocamento: 0,
    });
    expect((screen.getByLabelText('Profissional') as HTMLSelectElement).value).toBe(MARINA);
    expect(screen.getByRole('tab', { name: 'Faltam aceitar (63)' })).toBeInTheDocument();
    expect(screen.queryByText(/pedidos? enviados? nos últimos 7 dias/)).not.toBeInTheDocument();
  });

  it('as opções de profissional continuam inteiras mesmo com um profissional escolhido', async () => {
    renderizar(`/equipe-da-clinica/aceite-do-termo?prof=${MARINA}`);
    await esperarLista();
    expect(chamadas('clinica_clientes_termo')[0]).toMatchObject({ p_profissional: MARINA });
    await waitFor(() => expect((screen.getByLabelText('Profissional') as HTMLSelectElement).options).toHaveLength(3));
  });

  it('com um profissional só, o campo de escolha nem aparece', async () => {
    termo = resumoDoTermo({
      por_profissional: [{ user_id: ADMIN, nome: 'Rafael Teste', perfil: 'fisioterapeuta', papel: 'dono', total: 322, aceitaram: 40, faltam: 282 }],
    });
    renderizar();
    await esperarLista();
    expect(screen.queryByLabelText('Profissional')).not.toBeInTheDocument();
  });
});

describe('Pedir o aceite do termo: a fila do WhatsApp', () => {
  function marcarAlfaEDelta() {
    fireEvent.click(caixaDe('Alfa da Silva'));
    fireEvent.click(caixaDe('Delta Costa'));
  }
  const janela = () => screen.getByRole('dialog');

  it('abre um cliente por vez, com nome, telefone e a mensagem com o primeiro nome', async () => {
    renderizar();
    await esperarLista();
    marcarAlfaEDelta();
    fireEvent.click(botaoDePedir(2));
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByText('Pedir o aceite pelo WhatsApp')).toBeInTheDocument();
    expect(within(dialogo).getByText('Cliente 1 de 2')).toBeInTheDocument();
    expect(within(dialogo).getByTestId('cliente-da-fila')).toHaveTextContent('Alfa da Silva');
    expect(within(dialogo).getByText('(91) 98888-7771')).toBeInTheDocument();
    const mensagem = normal(within(dialogo).getByTestId('mensagem-da-fila').textContent);
    expect(mensagem.startsWith('Olá, Alfa! Atualizamos o termo de privacidade do seu atendimento.')).toBe(true);
    expect(mensagem).toContain('/paciente/perfil');
    expect(mensagem).not.toMatch(/ALFA|clínica/);
    expect(h.whats).not.toHaveBeenCalled();
    expect(chamadas('clinica_registrar_pedido_aceite')).toHaveLength(0);
  });

  it('abrir o WhatsApp chama o WhatsApp primeiro, anota o pedido e passa para o próximo cliente', async () => {
    renderizar();
    await esperarLista();
    marcarAlfaEDelta();
    fireEvent.click(botaoDePedir(2));
    await screen.findByRole('dialog');
    fireEvent.click(within(janela()).getByRole('button', { name: 'Abrir o WhatsApp' }));

    await waitFor(() => expect(within(janela()).getByText('Cliente 2 de 2')).toBeInTheDocument());
    expect(h.whats).toHaveBeenCalledTimes(1);
    expect(h.whats.mock.calls[0][0]).toBe('91988887771');
    expect(h.whats.mock.calls[0][1]).toContain('Olá, Alfa!');
    expect(chamadas('clinica_registrar_pedido_aceite')).toEqual([{ p_paciente_ids: [idDe(1)] }]);
    expect(h.ordem).toEqual(['whatsapp', 'registrar']);
    expect(within(janela()).getByTestId('cliente-da-fila')).toHaveTextContent('Delta Costa');
  });

  it('termina a fila dizendo quantos WhatsApp foram abertos; quem ficou de fora segue marcado', async () => {
    renderizar();
    await esperarLista();
    marcarAlfaEDelta();
    fireEvent.click(botaoDePedir(2));
    await screen.findByRole('dialog');
    fireEvent.click(within(janela()).getByRole('button', { name: 'Abrir o WhatsApp' }));
    await waitFor(() => expect(within(janela()).getByText('Cliente 2 de 2')).toBeInTheDocument());
    fireEvent.click(within(janela()).getByRole('button', { name: 'Pular este cliente' }));

    expect(await within(janela()).findByText('Fila terminada')).toBeInTheDocument();
    expect(within(janela()).getByText('Você abriu o WhatsApp para 1 cliente.')).toBeInTheDocument();
    expect(h.whats).toHaveBeenCalledTimes(1);
    expect(chamadas('clinica_registrar_pedido_aceite')).toHaveLength(1);

    fireEvent.click(within(janela()).getByRole('button', { name: 'Voltar para a lista' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(normal(linhaDe('Alfa da Silva').textContent)).toContain('Pedido hoje'));
    expect(caixaDe('Alfa da Silva')).not.toBeChecked();
    expect(caixaDe('Delta Costa')).toBeChecked();
    expect(botaoDePedir(1)).toBeInTheDocument();
  });

  it('uma fila nova começa a contar do zero', async () => {
    renderizar();
    await esperarLista();
    marcarAlfaEDelta();
    fireEvent.click(botaoDePedir(2));
    await screen.findByRole('dialog');
    fireEvent.click(within(janela()).getByRole('button', { name: 'Abrir o WhatsApp' }));
    await waitFor(() => expect(within(janela()).getByText('Cliente 2 de 2')).toBeInTheDocument());
    fireEvent.click(within(janela()).getByRole('button', { name: 'Pular este cliente' }));
    expect(await within(janela()).findByText('Você abriu o WhatsApp para 1 cliente.')).toBeInTheDocument();
    fireEvent.click(within(janela()).getByRole('button', { name: 'Voltar para a lista' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    fireEvent.click(await screen.findByRole('button', { name: 'Pedir o aceite (1) pelo WhatsApp' }));
    await screen.findByRole('dialog');
    expect(within(janela()).getByText('Cliente 1 de 1')).toBeInTheDocument();
    fireEvent.click(within(janela()).getByRole('button', { name: 'Pular este cliente' }));
    expect(await within(janela()).findByText('Nenhum WhatsApp foi aberto.')).toBeInTheDocument();
    expect(within(janela()).queryByText(/Você abriu o WhatsApp/)).not.toBeInTheDocument();
  });

  it('percorre a fila inteira, um por vez, sempre WhatsApp antes de anotar', async () => {
    renderizar();
    await esperarLista();
    fireEvent.click(screen.getByRole('button', { name: 'Marcar os 20 primeiros' }));
    fireEvent.click(botaoDePedir(3));
    await screen.findByRole('dialog');
    for (const posicao of [2, 3]) {
      fireEvent.click(within(janela()).getByRole('button', { name: 'Abrir o WhatsApp' }));
      await waitFor(() => expect(within(janela()).getByText(`Cliente ${posicao} de 3`)).toBeInTheDocument());
    }
    fireEvent.click(within(janela()).getByRole('button', { name: 'Abrir o WhatsApp' }));
    expect(await within(janela()).findByText('Você abriu o WhatsApp para 3 clientes.')).toBeInTheDocument();
    expect(h.ordem).toEqual(['whatsapp', 'registrar', 'whatsapp', 'registrar', 'whatsapp', 'registrar']);
    expect(chamadas('clinica_registrar_pedido_aceite').flatMap((a) => a.p_paciente_ids as string[])).toEqual([idDe(1), idDe(4), idDe(5)]);
    fireEvent.click(within(janela()).getByRole('button', { name: 'Voltar para a lista' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /Pedir o aceite \(\d+\)/ })).not.toBeInTheDocument());
  });

  it('se o WhatsApp não abrir, avisa, não anota o pedido e fica no mesmo cliente', async () => {
    h.whats.mockResolvedValue({ success: false, error: 'Telefone inválido' });
    renderizar();
    await esperarLista();
    marcarAlfaEDelta();
    fireEvent.click(botaoDePedir(2));
    await screen.findByRole('dialog');
    fireEvent.click(within(janela()).getByRole('button', { name: 'Abrir o WhatsApp' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({
      title: 'Não consegui abrir o WhatsApp', description: 'Telefone inválido', variant: 'destructive',
    }));
    expect(chamadas('clinica_registrar_pedido_aceite')).toHaveLength(0);
    expect(within(janela()).getByText('Cliente 1 de 2')).toBeInTheDocument();
    expect(within(janela()).getByTestId('cliente-da-fila')).toHaveTextContent('Alfa da Silva');
  });

  it('se o pedido não puder ser anotado, avisa mas segue a fila, porque o WhatsApp já abriu', async () => {
    falhaEm = { funcao: 'clinica_registrar_pedido_aceite', mensagem: 'lista_invalida' };
    renderizar();
    await esperarLista();
    marcarAlfaEDelta();
    fireEvent.click(botaoDePedir(2));
    await screen.findByRole('dialog');
    fireEvent.click(within(janela()).getByRole('button', { name: 'Abrir o WhatsApp' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({
      title: 'O WhatsApp abriu, mas o pedido não ficou anotado',
      description: 'Escolha de 1 a 100 clientes por vez.',
      variant: 'destructive',
    }));
    await waitFor(() => expect(within(janela()).getByText('Cliente 2 de 2')).toBeInTheDocument());
    expect(h.whats).toHaveBeenCalledTimes(1);
  });

  it('"Parar por aqui" fecha a fila sem apagar o que foi marcado', async () => {
    renderizar();
    await esperarLista();
    marcarAlfaEDelta();
    fireEvent.click(botaoDePedir(2));
    await screen.findByRole('dialog');
    fireEvent.click(within(janela()).getByRole('button', { name: 'Parar por aqui' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(h.whats).not.toHaveBeenCalled();
    expect(caixaDe('Alfa da Silva')).toBeChecked();
    expect(botaoDePedir(2)).toBeInTheDocument();
  });

  it('começar uma fila nova depois de fechar a anterior recomeça do primeiro cliente marcado', async () => {
    renderizar();
    await esperarLista();
    marcarAlfaEDelta();
    fireEvent.click(botaoDePedir(2));
    await screen.findByRole('dialog');
    fireEvent.click(within(janela()).getByRole('button', { name: 'Pular este cliente' }));
    await waitFor(() => expect(within(janela()).getByText('Cliente 2 de 2')).toBeInTheDocument());
    fireEvent.click(within(janela()).getByRole('button', { name: 'Parar por aqui' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(botaoDePedir(2));
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByText('Cliente 1 de 2')).toBeInTheDocument();
    expect(within(dialogo).getByTestId('cliente-da-fila')).toHaveTextContent('Alfa da Silva');
  });
});

describe('Pedir o aceite do termo: quando algo dá errado', () => {
  it('mostra o erro com a mensagem clara e "Tentar de novo" pergunta outra vez', async () => {
    falhaEm = { funcao: 'clinica_clientes_termo', mensagem: 'filtro_invalido' };
    renderizar();
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Não foi possível abrir a lista.');
    expect(alerta).toHaveTextContent('Essa lista não existe mais. Atualize a página.');
    falhaEm = null;
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await esperarLista();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('profissional que saiu da equipe: o aviso oferece voltar a ver todos', async () => {
    falhaEm = { funcao: 'clinica_termo_resumo', mensagem: 'pessoa_invalida' };
    renderizar(`/equipe-da-clinica/aceite-do-termo?prof=${MARINA}`);
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Essa pessoa não está mais na equipe da clínica. Atualize a página.');
    falhaEm = null;
    fireEvent.click(screen.getByRole('button', { name: 'Ver todos os profissionais' }));
    await waitFor(() => expect(local()).toBe('/equipe-da-clinica/aceite-do-termo'));
    await esperarLista();
  });

  it('resposta que a tela não entende vira erro, não lista errada', async () => {
    h.rpc.mockImplementation(async (nome: string, args: Args) => (
      nome === 'clinica_clientes_termo' ? { data: { estranho: true }, error: null } : servidor(nome, args)
    ));
    renderizar();
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('O servidor devolveu uma resposta que a tela não entendeu');
    expect(screen.queryByTestId('linha-do-aceite')).not.toBeInTheDocument();
  });
});

describe('Pedir o aceite do termo: limites do que a tela mostra', () => {
  it('nunca pede ao servidor nada além do resumo, da lista e do registro de pedidos', async () => {
    renderizar();
    await esperarLista();
    fireEvent.click(caixaDe('Alfa da Silva'));
    fireEvent.click(botaoDePedir(1));
    await screen.findByRole('dialog');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Abrir o WhatsApp' }));
    await waitFor(() => expect(chamadas('clinica_registrar_pedido_aceite')).toHaveLength(1));
    const nomes = new Set(h.rpc.mock.calls.map((c) => c[0] as string));
    expect([...nomes].sort()).toEqual(['clinica_clientes_termo', 'clinica_registrar_pedido_aceite', 'clinica_termo_resumo']);
  });

  it('o telefone só aparece na fila do WhatsApp, não na lista', async () => {
    renderizar();
    await esperarLista();
    expect(normal(document.body.textContent)).not.toMatch(/98888-777|91988887771/);
  });
});
