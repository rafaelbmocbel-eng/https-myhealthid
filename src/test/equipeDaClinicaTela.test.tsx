import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { Combinado, FichaDaPessoa, ResumoDaEquipe, ResumoDoTermo } from '@/lib/equipeDaClinica/tipos';
import {
  ADMIN, MARINA, PAULO, RECEPCAO, ficha as fichaPronta, pessoa, recepcao, resumoDaEquipe, resumoDoTermo,
} from './helpers/equipeDaClinicaFixture';

type Args = Record<string, unknown>;

const h = vi.hoisted(() => ({
  rpc: vi.fn(),
  toast: vi.fn(),
  copiar: vi.fn(),
  userId: '00000000-0000-4000-8000-0000000000a1',
  contexto: null as null | { papel: 'dono' | 'profissional' | 'recepcao' },
  carregando: false,
}));

vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...a: unknown[]) => h.rpc(...a) } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: h.userId }, loading: false, authReady: true }) }));
vi.mock('@/hooks/useClinicaContext', () => ({ useClinicaContext: () => ({ contexto: h.contexto, loading: h.carregando }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/lib/dataLocal', async (original) => ({ ...(await original<typeof import('@/lib/dataLocal')>()), hojeLocalISO: () => '2026-12-28' }));

import EquipeDaClinica from '@/pages/EquipeDaClinica';
import EquipeDaPessoa from '@/pages/EquipeDaPessoa';

// O servidor de mentira guarda tudo na memória e responde às funções do banco como o de verdade responderia.
let equipe: ResumoDaEquipe;
let anterior: ResumoDaEquipe;
let fichaBase: FichaDaPessoa;
let combinadoSalvo: Combinado | null;
let termo: ResumoDoTermo;
let falhaEm: { funcao: string; mensagem: string } | null = null;

const copia = <T,>(valor: T): T => JSON.parse(JSON.stringify(valor));
const chamadas = (nome: string) => h.rpc.mock.calls.filter((c) => c[0] === nome).map((c) => c[1] as Args);
const normal = (texto: string | null) => (texto ?? '').replace(/\u00a0/g, ' ');

function responder(nome: string, args: Args): { data: unknown; error: { message: string } | null } {
  if (falhaEm?.funcao === nome) return { data: null, error: { message: falhaEm.mensagem } };
  switch (nome) {
    case 'clinica_equipe_resumo':
      return { data: args.p_com_agenda_proxima ? equipe : anterior, error: null };
    case 'clinica_equipe_ficha':
      return { data: { ...fichaBase, combinado: combinadoSalvo }, error: null };
    case 'clinica_termo_resumo':
      return { data: termo, error: null };
    case 'clinica_definir_combinado':
      combinadoSalvo = args.p_modelo === 'nenhum' ? null : {
        modelo: args.p_modelo as Combinado['modelo'],
        percentual_profissional: args.p_percentual as number | null,
        aluguel_mensal: args.p_aluguel as number | null,
        meta_indicacoes: args.p_meta as number | null,
        observacao: args.p_observacao as string | null,
        atualizado_em: '2026-12-28T12:00:00Z',
      };
      return { data: null, error: null };
    default:
      return { data: null, error: { message: `função inesperada: ${nome}` } };
  }
}

function servidor(nome: string, args: Args) {
  const resposta = responder(nome, args);
  return { data: copia(resposta.data), error: resposta.error };
}

const RAFAEL = pessoa({
  user_id: ADMIN, papel: 'dono', nome: 'Rafael Teste', aceito_em: null, entrou_ha_dias: null,
  feitas: 120, faltas: 10, canceladas: 2, a_fazer: 20, sem_baixa: 0, avaliacoes: 5, clientes_ativos: 322, clientes_novos: 12, clientes_com_termo: 322,
  vendas_qtd: 20, vendas_valor: 6000, sessoes_qtd: 10, sessoes_valor: 2000, proximos7: { marcadas: 30, livres: 20 },
});
const MARINA_NO_MES = pessoa({ sem_baixa: 2, proximos7: { marcadas: 22, livres: 14 }, clientes_com_termo: 96 });
const PAULO_NOVO = pessoa({
  user_id: PAULO, nome: 'Paulo Lima', aceito_em: '2026-12-27T12:00:00Z', entrou_ha_dias: 1, tem_horarios: false,
  feitas: 0, faltas: 0, canceladas: 0, a_fazer: 0, sem_baixa: 0, avaliacoes: 0, clientes_ativos: 0, clientes_novos: 0, clientes_com_termo: 0,
  vendas_qtd: 0, vendas_valor: 0, sessoes_qtd: 0, sessoes_valor: 0, pendentes_qtd: 0, a_receber: 0, vendas_canceladas: 0, proximos7: { marcadas: 0, livres: 0 },
});

function Local() {
  const { pathname, search } = useLocation();
  return <p data-testid="local">{pathname}{search}</p>;
}

function renderizar(endereco = '/equipe-da-clinica') {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={cliente}>
      <MemoryRouter initialEntries={[endereco]}>
        <Routes>
          <Route path="/equipe-da-clinica" element={<EquipeDaClinica />} />
          <Route path="/equipe-da-clinica/aceite-do-termo" element={<p>Tela do aceite</p>} />
          <Route path="/equipe-da-clinica/:userId" element={<EquipeDaPessoa />} />
          <Route path="/hoje" element={<p>Tela Hoje</p>} />
          <Route path="/clinica" element={<p>Tela Minha Clínica</p>} />
          <Route path="/configuracoes" element={<p>Tela Configurações</p>} />
          <Route path="/agenda-clinica" element={<p>Tela Agenda da clínica</p>} />
        </Routes>
        <Local />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const local = () => screen.getByTestId('local').textContent;
const esperarEquipe = () => screen.findAllByTestId('cartao-da-pessoa');
const esperarFicha = () => screen.findByRole('heading', { level: 1 });

function kpi(rotulo: string): string[] {
  const resumo = screen.getByLabelText('Resumo do período');
  const caixa = within(resumo).getByText(rotulo).parentElement as HTMLElement;
  return Array.from(caixa.querySelectorAll('p')).map((p) => normal(p.textContent));
}

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
});

beforeEach(() => {
  equipe = resumoDaEquipe({
    pessoas: [PAULO_NOVO, MARINA_NO_MES, RAFAEL],
    recepcao: [recepcao()],
  });
  anterior = resumoDaEquipe({
    periodo: { inicio: '2026-11-01', fim: '2026-11-28' },
    pessoas: [pessoa({ vendas_valor: 12000, sessoes_valor: 0, feitas: 150 })],
  });
  fichaBase = fichaPronta();
  combinadoSalvo = null;
  termo = resumoDoTermo();
  falhaEm = null;
  h.userId = '00000000-0000-4000-8000-0000000000a1';
  h.contexto = { papel: 'dono' };
  h.carregando = false;
  h.rpc.mockReset();
  h.rpc.mockImplementation(async (nome: string, args: Args) => servidor(nome, args));
  h.toast.mockReset();
  h.copiar.mockReset();
  h.copiar.mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t: string) => h.copiar(t) }, configurable: true });
});

afterEach(() => cleanup());

describe('Equipe da clínica: quem pode ver', () => {
  it.each([
    ['profissional de uma clínica', { papel: 'profissional' as const }],
    ['recepção', { papel: 'recepcao' as const }],
    ['quem atende sozinho (sem clínica)', null],
  ])('%s vê o aviso e nenhuma pergunta vai ao servidor', async (_quem, contexto) => {
    h.contexto = contexto;
    renderizar();
    expect(await screen.findByText('Esta página é do administrador da clínica.')).toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalled();
    expect(screen.queryByTestId('cartao-da-pessoa')).not.toBeInTheDocument();
  });

  it('o botão do aviso volta para a tela Hoje', async () => {
    h.contexto = { papel: 'profissional' };
    renderizar();
    fireEvent.click(await screen.findByRole('button', { name: 'Voltar para Hoje' }));
    expect(await screen.findByText('Tela Hoje')).toBeInTheDocument();
  });

  it('enquanto o contexto da clínica carrega, só mostra o carregando e não pergunta nada', () => {
    h.carregando = true;
    renderizar();
    expect(screen.getByLabelText('Carregando')).toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it('a ficha de uma pessoa também é só do administrador', async () => {
    h.contexto = { papel: 'profissional' };
    renderizar(`/equipe-da-clinica/${MARINA}`);
    expect(await screen.findByText('Esta página é do administrador da clínica.')).toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalled();
  });
});

describe('Equipe da clínica: a visão geral', () => {
  it('mostra os totais do mês, com a conta de todos juntos', async () => {
    renderizar();
    await esperarEquipe();
    expect(screen.getByRole('heading', { name: 'Equipe da clínica' })).toBeInTheDocument();
    expect(kpi('Recebido pela equipe')).toEqual(['Recebido pela equipe', 'R$ 13.320,00', 'vendas + sessões cobradas']);
    expect(kpi('Consultas feitas')).toEqual(['Consultas feitas', '200', '18 faltas (8%)']);
    expect(kpi('Clientes novos')).toEqual(['Clientes novos', '19']);
    expect(kpi('Avaliações feitas')).toEqual(['Avaliações feitas', '11', '1ª consulta e reavaliação']);
    expect(screen.getByText('Dezembro 2026')).toBeInTheDocument();
  });

  it('pede ao servidor o mês inteiro com a agenda dos próximos dias, e o mês de antes só até o mesmo dia', async () => {
    renderizar();
    await esperarEquipe();
    await screen.findByTestId('comparacao-do-periodo');
    const pedidos = chamadas('clinica_equipe_resumo');
    expect(pedidos).toContainEqual({ p_inicio: '2026-12-01', p_fim: '2026-12-31', p_com_agenda_proxima: true });
    expect(pedidos).toContainEqual({ p_inicio: '2026-11-01', p_fim: '2026-11-28', p_com_agenda_proxima: false });
    expect(chamadas('clinica_termo_resumo')).toContainEqual({ p_profissional: null });
  });

  it('diz se o recebido subiu ou desceu em relação ao mês anterior', async () => {
    renderizar();
    await esperarEquipe();
    const frase = await screen.findByTestId('comparacao-do-periodo');
    expect(normal(frase.textContent)).toBe('+11% no recebido em relação a novembro, até o dia 28 (R$ 12.000,00)');
  });

  it('mostra quantas consultas estão marcadas e quantos horários estão livres nos próximos 7 dias', async () => {
    renderizar();
    await esperarEquipe();
    expect(normal(screen.getByTestId('proximos-7-dias').textContent)).toBe('Próximos 7 dias: 52 consultas marcadas · 34 horários livres');
  });

  it('divide o recebido entre as pessoas, de quem recebeu mais para quem recebeu menos', async () => {
    renderizar();
    await esperarEquipe();
    const divisao = screen.getByRole('region', { name: 'Quanto cada um recebeu' });
    const linha = (nome: string) => normal(within(divisao).getByText(nome).parentElement?.textContent ?? '');
    expect(linha('Rafael Teste')).toBe('Rafael Teste60%R$ 8.000,00');
    expect(linha('Marina Souza')).toBe('Marina Souza40%R$ 5.320,00');
    expect(linha('Paulo Lima')).toBe('Paulo Lima0%R$ 0,00');
    expect(within(divisao).getByRole('img', { name: 'Divisão do recebido entre as pessoas' })).toBeInTheDocument();
    expect(normal(divisao.textContent)).toContain('Convênio fica de fora.');
  });

  it('um cartão por pessoa, na ordem do recebido, com "(você)" no administrador e a recepção no fim', async () => {
    renderizar();
    const cartoes = await esperarEquipe();
    expect(cartoes.map((c) => c.querySelector('p')?.textContent)).toEqual(['Rafael Teste (você)', 'Marina Souza', 'Paulo Lima']);

    const rafael = normal(cartoes[0].textContent);
    expect(rafael).toContain('Administrador');
    expect(rafael).toContain('Consultas feitas120');
    expect(rafael).toContain('Clientes novos12');
    expect(rafael).toContain('Avaliações5');
    expect(rafael).toContain('RecebidoR$ 8.000');
    expect(rafael).toContain('Parte do recebido da equipe60%');

    const paulo = normal(cartoes[2].textContent);
    expect(paulo).toContain('Entrou há 1 dia');
    expect(paulo).toContain('Sem horários de atendimento');

    const recepcaoCartao = screen.getByTestId('cartao-da-recepcao');
    expect(normal(recepcaoCartao.textContent)).toContain('Carla Lima');
    expect(normal(recepcaoCartao.textContent)).toContain('Vendas registradas5 · R$ 900');
    expect(normal(recepcaoCartao.textContent)).toContain('Cobranças de sessão registradas8 · R$ 640');
    expect(cartoes[2].compareDocumentPosition(recepcaoCartao) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('tocar em uma pessoa abre a ficha dela e mantém o período escolhido', async () => {
    renderizar('/equipe-da-clinica?p=7dias');
    const cartoes = await esperarEquipe();
    expect(cartoes[1]).toHaveAttribute('href', `/equipe-da-clinica/${MARINA}?p=7dias`);
    fireEvent.click(cartoes[1]);
    await waitFor(() => expect(local()).toBe(`/equipe-da-clinica/${MARINA}?p=7dias`));
    expect(await esperarFicha()).toHaveTextContent('Marina Souza');
  });

  it('sem nada recebido no período, explica em vez de desenhar uma barra vazia', async () => {
    equipe = resumoDaEquipe({
      pessoas: [pessoa({ vendas_valor: 0, sessoes_valor: 0 })], recepcao: [],
    });
    renderizar();
    await esperarEquipe();
    const divisao = screen.getByRole('region', { name: 'Quanto cada um recebeu' });
    expect(within(divisao).getByText(/Nada recebido neste período/)).toBeInTheDocument();
    expect(within(divisao).queryByRole('img')).not.toBeInTheDocument();
    expect(kpi('Recebido pela equipe')[1]).toBe('R$ 0,00');
  });

  it('clínica sem ninguém na equipe leva para Minha Clínica', async () => {
    equipe = resumoDaEquipe({ pessoas: [], recepcao: [] });
    renderizar();
    expect(await screen.findByText('Ainda não há pessoas na equipe.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Resumo do período')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Ir para Minha Clínica' }));
    expect(await screen.findByText('Tela Minha Clínica')).toBeInTheDocument();
  });

  it('só com a recepção cadastrada, a tela mostra os números e o cartão da recepção, não o aviso de equipe vazia', async () => {
    equipe = resumoDaEquipe({ pessoas: [], recepcao: [recepcao()] });
    renderizar();
    expect(await screen.findByTestId('cartao-da-recepcao')).toBeInTheDocument();
    expect(screen.queryByText('Ainda não há pessoas na equipe.')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Resumo do período')).toBeInTheDocument();
  });
});

describe('Equipe da clínica: o que precisa de atenção', () => {
  it('lista quem não configurou os horários, quem tem consulta sem baixa e os clientes sem o aceite do termo', async () => {
    renderizar();
    await esperarEquipe();
    const atencao = await screen.findByRole('region', { name: 'Atenção' });
    const textos = within(atencao).getAllByRole('status').map((a) => a.querySelector('p')?.textContent);
    expect(textos).toEqual([
      'Paulo Lima ainda não configurou os horários de atendimento. Enquanto isso, não dá para marcar consulta com essa pessoa.',
      'Marina Souza tem 2 consultas de dias anteriores sem baixa (feita ou falta). Os números ficam menores até a baixa ser dada.',
      '345 clientes ainda não aceitaram o termo novo. Sem o aceite, não dá para passar o cliente para outro profissional.',
    ]);
  });

  it('"Pedir o aceite" leva para a tela de pedir o aceite do termo', async () => {
    renderizar();
    await esperarEquipe();
    fireEvent.click(await screen.findByRole('button', { name: 'Pedir o aceite' }));
    expect(await screen.findByText('Tela do aceite')).toBeInTheDocument();
    expect(local()).toBe('/equipe-da-clinica/aceite-do-termo');
  });

  it('"Ver" abre a ficha da pessoa do aviso', async () => {
    renderizar();
    await esperarEquipe();
    const atencao = await screen.findByRole('region', { name: 'Atenção' });
    fireEvent.click(within(atencao).getAllByRole('button', { name: 'Ver' })[0]);
    await waitFor(() => expect(local()).toBe(`/equipe-da-clinica/${PAULO}`));
  });

  it('o administrador sem horários vê um aviso com o botão que leva às Configurações', async () => {
    equipe = resumoDaEquipe({ pessoas: [{ ...RAFAEL, tem_horarios: false }], recepcao: [] });
    termo = resumoDoTermo({ faltam: 0 });
    renderizar();
    await esperarEquipe();
    const atencao = await screen.findByRole('region', { name: 'Atenção' });
    expect(within(atencao).getByText(/Você ainda não configurou os seus horários de atendimento/)).toBeInTheDocument();
    fireEvent.click(within(atencao).getByRole('button', { name: 'Configurar' }));
    expect(await screen.findByText('Tela Configurações')).toBeInTheDocument();
  });

  it('sem pendência nenhuma, a seção de atenção nem aparece', async () => {
    equipe = resumoDaEquipe({ pessoas: [pessoa({ sem_baixa: 0 })], recepcao: [] });
    termo = resumoDoTermo({ faltam: 0 });
    renderizar();
    await esperarEquipe();
    await waitFor(() => expect(chamadas('clinica_termo_resumo')).toHaveLength(1));
    expect(screen.queryByRole('region', { name: 'Atenção' })).not.toBeInTheDocument();
  });
});

describe('Equipe da clínica: período', () => {
  it('7 dias muda o endereço, os dias pedidos e a comparação', async () => {
    renderizar();
    await esperarEquipe();
    fireEvent.click(screen.getByRole('tab', { name: '7 dias' }));
    await waitFor(() => expect(local()).toBe('/equipe-da-clinica?p=7dias'));
    expect(await screen.findByText('22/12 a 28/12')).toBeInTheDocument();
    await waitFor(() => {
      const pedidos = chamadas('clinica_equipe_resumo');
      expect(pedidos).toContainEqual({ p_inicio: '2026-12-22', p_fim: '2026-12-28', p_com_agenda_proxima: true });
      expect(pedidos).toContainEqual({ p_inicio: '2026-12-15', p_fim: '2026-12-21', p_com_agenda_proxima: false });
    });
    const frase = await screen.findByTestId('comparacao-do-periodo');
    expect(normal(frase.textContent)).toContain('em relação aos 7 dias anteriores');
    expect(screen.queryByRole('button', { name: 'Mês anterior' })).not.toBeInTheDocument();
  });

  it('Hoje mostra só o dia e não compara com nada', async () => {
    renderizar();
    await esperarEquipe();
    fireEvent.click(screen.getByRole('tab', { name: 'Hoje' }));
    await waitFor(() => expect(local()).toBe('/equipe-da-clinica?p=hoje'));
    expect(await screen.findByText('Hoje, 28/12')).toBeInTheDocument();
    await waitFor(() => expect(chamadas('clinica_equipe_resumo')).toContainEqual({ p_inicio: '2026-12-28', p_fim: '2026-12-28', p_com_agenda_proxima: true }));
    expect(screen.queryByTestId('comparacao-do-periodo')).not.toBeInTheDocument();
    expect(chamadas('clinica_equipe_resumo').filter((a) => a.p_inicio === '2026-12-28').every((a) => a.p_com_agenda_proxima === true)).toBe(true);
  });

  it('navega pelos meses: o próximo fica desligado no mês atual e voltar ao mês atual limpa o endereço', async () => {
    renderizar();
    await esperarEquipe();
    expect(screen.getByRole('button', { name: 'Próximo mês' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));
    await waitFor(() => expect(local()).toBe('/equipe-da-clinica?mes=2026-11'));
    expect(await screen.findByText('Novembro 2026')).toBeInTheDocument();
    await waitFor(() => expect(chamadas('clinica_equipe_resumo')).toContainEqual({ p_inicio: '2026-11-01', p_fim: '2026-11-30', p_com_agenda_proxima: true }));
    expect(screen.getByRole('button', { name: 'Próximo mês' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Próximo mês' }));
    await waitFor(() => expect(local()).toBe('/equipe-da-clinica'));
    expect(await screen.findByText('Dezembro 2026')).toBeInTheDocument();
  });

  it('abre direto em um mês pelo endereço e compara com o mês inteiro de antes', async () => {
    renderizar('/equipe-da-clinica?mes=2026-10');
    await esperarEquipe();
    expect(screen.getByText('Outubro 2026')).toBeInTheDocument();
    await waitFor(() => {
      const pedidos = chamadas('clinica_equipe_resumo');
      expect(pedidos).toContainEqual({ p_inicio: '2026-10-01', p_fim: '2026-10-31', p_com_agenda_proxima: true });
      expect(pedidos).toContainEqual({ p_inicio: '2026-09-01', p_fim: '2026-09-30', p_com_agenda_proxima: false });
    });
  });

  it('endereço com período estranho cai no mês atual', async () => {
    renderizar('/equipe-da-clinica?p=ontem&mes=lixo');
    await esperarEquipe();
    expect(screen.getByText('Dezembro 2026')).toBeInTheDocument();
  });
});

describe('Equipe da clínica: quando algo dá errado', () => {
  it('mostra o erro com a mensagem clara e "Tentar de novo" pergunta outra vez', async () => {
    falhaEm = { funcao: 'clinica_equipe_resumo', mensagem: 'so_o_administrador' };
    renderizar();
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Não foi possível abrir a equipe.');
    expect(alerta).toHaveTextContent('Só o administrador pode fazer isso.');
    expect(screen.queryByTestId('cartao-da-pessoa')).not.toBeInTheDocument();
    falhaEm = null;
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await esperarEquipe();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('resposta que a tela não entende vira erro, não número errado', async () => {
    h.rpc.mockImplementation(async (nome: string) => ({ data: nome === 'clinica_termo_resumo' ? resumoDoTermo() : { estranho: true }, error: null }));
    renderizar();
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('O servidor devolveu uma resposta que a tela não entendeu');
    expect(screen.queryByLabelText('Resumo do período')).not.toBeInTheDocument();
  });

  it('se só a comparação falhar, os números do mês continuam na tela, sem a frase de comparação', async () => {
    h.rpc.mockImplementation(async (nome: string, args: Args) => (
      nome === 'clinica_equipe_resumo' && args.p_com_agenda_proxima === false
        ? { data: null, error: { message: 'falha qualquer' } }
        : servidor(nome, args)
    ));
    renderizar();
    await esperarEquipe();
    expect(kpi('Recebido pela equipe')[1]).toBe('R$ 13.320,00');
    await waitFor(() => expect(chamadas('clinica_equipe_resumo').some((a) => a.p_com_agenda_proxima === false)).toBe(true));
    expect(screen.queryByTestId('comparacao-do-periodo')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('Ficha da pessoa', () => {
  it('mostra quem é, a agenda, os clientes, os registros e o dinheiro do período', async () => {
    renderizar(`/equipe-da-clinica/${MARINA}`);
    const titulo = await esperarFicha();
    expect(titulo).toHaveTextContent('Marina Souza');
    expect(screen.getByText('Profissional')).toBeInTheDocument();
    expect(screen.getByText('Fisioterapeuta · na clínica desde 02/09/2026')).toBeInTheDocument();
    expect(chamadas('clinica_equipe_ficha')).toContainEqual({ p_user: MARINA, p_inicio: '2026-12-01', p_fim: '2026-12-31' });

    const agenda = screen.getByRole('heading', { name: 'Agenda' }).closest('div') as HTMLElement;
    const minis = (secao: HTMLElement) => Array.from(secao.querySelectorAll('.grid > div')).map((m) => normal(m.textContent));
    expect(minis(agenda)).toEqual(['Feitas80', 'Faltas8 (9%)', 'Canceladas1', 'Por fazer7']);
    expect(screen.getByRole('img', { name: 'Consultas feitas por semana: 1–7: 19; 8–14: 22; 15–21: 21; 22–28: 18' })).toBeInTheDocument();
    expect(screen.getByText('21 consultas marcadas · 14 horários livres')).toBeInTheDocument();
    expect(screen.getByText('Agenda 60% ocupada.')).toBeInTheDocument();

    const clientes = screen.getByRole('heading', { name: 'Clientes' }).closest('div') as HTMLElement;
    expect(minis(clientes)).toEqual(['Ativos96', 'Novos no mês7', 'Que sumiram11']);
    expect(screen.getByText('41 de 96')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Clientes que aceitaram o termo atual' })).toHaveAttribute('aria-valuenow', '43');

    const registros = screen.getByRole('heading', { name: 'Avaliações e registros' }).closest('div') as HTMLElement;
    expect(minis(registros)).toEqual(['Avaliações feitas6', 'Exames e testes3', 'Evoluções escritas74']);
    expect(normal(registros.textContent)).toContain('Só quantidades.');
  });

  it('mostra o dinheiro: recebido, partes, a receber e ticket médio', async () => {
    renderizar(`/equipe-da-clinica/${MARINA}`);
    await esperarFicha();
    expect(normal(screen.getByTestId('recebido-da-pessoa').textContent)).toBe('R$ 5.320,00');
    expect(screen.getByText('29% de tudo que a equipe recebeu')).toBeInTheDocument();
    const dinheiro = screen.getByRole('heading', { name: 'Dinheiro' }).closest('div') as HTMLElement;
    const texto = normal(dinheiro.textContent);
    expect(texto).toContain('Vendas confirmadas (12)R$ 3.540,00');
    expect(texto).toContain('Sessões cobradas na hora (38)R$ 1.780,00');
    expect(texto).toContain('A receber (1)R$ 150,00');
    expect(texto).toContain('Ticket médioR$ 106,40');
    expect(texto).toContain('Vendas canceladas1');
  });

  it('o rótulo acompanha o período: hoje, 7 dias ou mês', async () => {
    renderizar(`/equipe-da-clinica/${MARINA}?p=hoje`);
    await esperarFicha();
    expect(screen.getByText('Recebido hoje')).toBeInTheDocument();
    expect(screen.getByText('Novos hoje')).toBeInTheDocument();
    expect(chamadas('clinica_equipe_ficha')).toContainEqual({ p_user: MARINA, p_inicio: '2026-12-28', p_fim: '2026-12-28' });
    fireEvent.click(screen.getByRole('tab', { name: '7 dias' }));
    expect(await screen.findByText('Recebido nos 7 dias')).toBeInTheDocument();
    expect(screen.getByText('Novos nos 7 dias')).toBeInTheDocument();
    expect(local()).toBe(`/equipe-da-clinica/${MARINA}?p=7dias`);
  });

  it('avisa as consultas de dias anteriores sem baixa', async () => {
    fichaBase = fichaPronta({ agenda: { ...fichaPronta().agenda, sem_baixa: 3 } });
    renderizar(`/equipe-da-clinica/${MARINA}`);
    await esperarFicha();
    expect(normal(screen.getByTestId('sem-baixa').textContent)).toContain('3 consultas de dias anteriores estão sem baixa (feita ou falta).');
  });

  it('sem consulta sem baixa, o aviso não aparece', async () => {
    renderizar(`/equipe-da-clinica/${MARINA}`);
    await esperarFicha();
    expect(screen.queryByTestId('sem-baixa')).not.toBeInTheDocument();
  });

  it('as barras por semana só aparecem quando há mais de uma semana para comparar', async () => {
    renderizar(`/equipe-da-clinica/${MARINA}`);
    await esperarFicha();
    expect(screen.getByRole('img', { name: /^Consultas feitas por semana/ })).toBeInTheDocument();
    cleanup();

    fichaBase = fichaPronta({ agenda: { ...fichaPronta().agenda, por_semana: [{ inicio: '2026-12-28', fim: '2026-12-28', feitas: 3 }] } });
    renderizar(`/equipe-da-clinica/${MARINA}`);
    await esperarFicha();
    expect(screen.queryByRole('img', { name: /^Consultas feitas por semana/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Consultas feitas por semana')).not.toBeInTheDocument();
  });

  it('sem horários configurados, explica por que a agenda mostra zero e oferece o lembrete para copiar', async () => {
    fichaBase = fichaPronta({
      pessoa: { ...fichaPronta().pessoa, tem_horarios: false },
      agenda: { ...fichaPronta().agenda, proximos7: { marcadas: 0, livres: 0 } },
    });
    renderizar(`/equipe-da-clinica/${MARINA}`);
    await esperarFicha();
    expect(screen.getByText('Sem horários de atendimento configurados: não aparece em Horários livres.')).toBeInTheDocument();
    const passos = screen.getByRole('heading', { name: 'Primeiros passos' });
    expect(passos).toBeInTheDocument();
    expect(screen.getByTestId('texto-do-lembrete')).toHaveTextContent('Olá, Marina!');

    fireEvent.click(screen.getByRole('button', { name: /Copiar lembrete/ }));
    await waitFor(() => expect(h.copiar).toHaveBeenCalledTimes(1));
    expect(h.copiar.mock.calls[0][0]).toContain('Configurações › Agenda › Horários por Dia');
    expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Lembrete copiado' }));
  });

  it('se a área de transferência não deixa copiar, avisa e o texto continua na tela', async () => {
    fichaBase = fichaPronta({ pessoa: { ...fichaPronta().pessoa, tem_horarios: false } });
    h.copiar.mockRejectedValue(new Error('negado'));
    renderizar(`/equipe-da-clinica/${MARINA}`);
    await esperarFicha();
    fireEvent.click(await screen.findByRole('button', { name: /Copiar lembrete/ }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Não consegui copiar', variant: 'destructive' })));
    expect(screen.getByTestId('texto-do-lembrete')).toBeInTheDocument();
  });

  it('com tudo em dia, os primeiros passos não aparecem', async () => {
    renderizar(`/equipe-da-clinica/${MARINA}`);
    await esperarFicha();
    expect(screen.queryByRole('heading', { name: 'Primeiros passos' })).not.toBeInTheDocument();
  });

  it('os botões levam ao pedido do aceite dessa pessoa, a passar clientes e à agenda da clínica', async () => {
    renderizar(`/equipe-da-clinica/${MARINA}`);
    await esperarFicha();
    expect(screen.getByRole('link', { name: 'Pedir o aceite' })).toHaveAttribute('href', `/equipe-da-clinica/aceite-do-termo?prof=${MARINA}`);
    expect(screen.getByRole('link', { name: 'Passar clientes' })).toHaveAttribute('href', '/clinica');
    expect(screen.getByRole('link', { name: /Abrir a agenda da clínica/ })).toHaveAttribute('href', '/agenda-clinica');
  });

  it('voltar leva para a equipe e guarda o período escolhido', async () => {
    renderizar(`/equipe-da-clinica/${MARINA}?p=7dias`);
    await esperarFicha();
    const voltar = screen.getByRole('link', { name: /Equipe da clínica/ });
    expect(voltar).toHaveAttribute('href', '/equipe-da-clinica?p=7dias');
    fireEvent.click(voltar);
    await esperarEquipe();
    expect(local()).toBe('/equipe-da-clinica?p=7dias');
  });

  it('o administrador não tem combinado de pagamento consigo mesmo', async () => {
    fichaBase = fichaPronta({ pessoa: { ...fichaPronta().pessoa, user_id: ADMIN, nome: 'Rafael Teste', papel: 'dono', aceito_em: null, entrou_ha_dias: null } });
    renderizar(`/equipe-da-clinica/${ADMIN}`);
    await esperarFicha();
    expect(screen.getByText('Administrador')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Combinado de pagamento' })).not.toBeInTheDocument();
  });

  it('pessoa que saiu da equipe: erro claro e caminho de volta', async () => {
    falhaEm = { funcao: 'clinica_equipe_ficha', mensagem: 'pessoa_invalida' };
    renderizar(`/equipe-da-clinica/${PAULO}`);
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Não foi possível abrir esta ficha.');
    expect(alerta).toHaveTextContent('Essa pessoa não está mais na equipe da clínica. Atualize a página.');
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para a equipe' }));
    await esperarEquipe();
    expect(local()).toBe('/equipe-da-clinica');
  });

  it('nunca pede nem mostra conteúdo clínico: só números e contagens', async () => {
    renderizar(`/equipe-da-clinica/${MARINA}`);
    await esperarFicha();
    const nomesPedidos = new Set(h.rpc.mock.calls.map((c) => c[0] as string));
    expect([...nomesPedidos].sort()).toEqual(['clinica_equipe_ficha', 'clinica_termo_resumo']);
    expect(screen.queryByText(/prontuário aberto|diagnóstico|queixa/i)).not.toBeInTheDocument();
  });
});

describe('Combinado de pagamento', () => {
  const secao = () => screen.getByRole('heading', { name: 'Combinado de pagamento' }).closest('div') as HTMLElement;
  const escolher = (nome: RegExp) => fireEvent.click(within(secao()).getByRole('radio', { name: nome }));
  const digitar = (rotulo: string, valor: string) => fireEvent.change(within(secao()).getByLabelText(rotulo), { target: { value: valor } });
  const salvar = (nome: string) => fireEvent.click(within(secao()).getByRole('button', { name: nome }));

  async function abrir() {
    renderizar(`/equipe-da-clinica/${MARINA}`);
    await esperarFicha();
    await screen.findByRole('heading', { name: 'Combinado de pagamento' });
  }

  it('começa sem combinado, com as quatro escolhas e o aviso de que o app não cobra nem paga', async () => {
    await abrir();
    expect(within(secao()).getByText('Sem combinado de pagamento')).toBeInTheDocument();
    expect(within(secao()).getAllByRole('radio').map((r) => r.getAttribute('id'))).toEqual([
      'combinado-modelo-porcentagem', 'combinado-modelo-aluguel', 'combinado-modelo-troca', 'combinado-modelo-nenhum',
    ]);
    const ids = Array.from(document.querySelectorAll('[id]')).map((e) => e.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
    expect(within(secao()).getByRole('radio', { name: /^Sem combinado/ })).toBeChecked();
    expect(normal(secao().textContent)).toContain('O My Health ID não cobra nem paga ninguém: é só o seu controle.');
    expect(within(secao()).getByRole('button', { name: 'Apagar combinado' })).toBeDisabled();
  });

  it('porcentagem: mostra a divisão enquanto digita, salva e passa a mostrar a conta do período', async () => {
    await abrir();
    escolher(/^Porcentagem/);
    expect(within(secao()).queryByTestId('previa-da-porcentagem')).not.toBeInTheDocument();
    digitar('Quanto fica com o profissional (%)', '60');
    expect(normal(screen.getByTestId('previa-da-porcentagem').textContent)).toBe('Fica com o profissional 60% · Fica com a clínica 40%');
    salvar('Salvar combinado');

    await waitFor(() => expect(chamadas('clinica_definir_combinado')).toEqual([
      { p_user: MARINA, p_modelo: 'porcentagem', p_percentual: 60, p_aluguel: null, p_meta: null, p_observacao: null },
    ]));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Combinado salvo' }));

    const resumo = await screen.findByTestId('resumo-do-combinado');
    const texto = normal(resumo.textContent);
    expect(texto).toContain('Neste período, sobre R$ 5.320,00 recebidos');
    expect(texto).toContain('Fica com o profissional (60%)R$ 3.192,00');
    expect(texto).toContain('Fica com a clínica (40%)R$ 2.128,00');
    expect(within(secao()).getByText('Porcentagem: 60% fica com o profissional')).toBeInTheDocument();
    expect(within(secao()).getByRole('radio', { name: /^Porcentagem/ })).toBeChecked();
    expect(within(secao()).getByRole('button', { name: 'Salvar combinado' })).toBeDisabled();
  });

  it('aceita o número do jeito brasileiro e guarda a observação sem espaços nas pontas', async () => {
    await abrir();
    escolher(/^Porcentagem/);
    digitar('Quanto fica com o profissional (%)', '62,5%');
    expect(normal(screen.getByTestId('previa-da-porcentagem').textContent)).toBe('Fica com o profissional 62,5% · Fica com a clínica 37,5%');
    digitar('Observação (opcional)', '  combinado em dezembro  ');
    salvar('Salvar combinado');
    await waitFor(() => expect(chamadas('clinica_definir_combinado')).toEqual([
      { p_user: MARINA, p_modelo: 'porcentagem', p_percentual: 62.5, p_aluguel: null, p_meta: null, p_observacao: 'combinado em dezembro' },
    ]));
  });

  it('aluguel: valor fixo por mês, sem conta de divisão', async () => {
    await abrir();
    escolher(/^Aluguel/);
    expect(within(secao()).queryByLabelText('Quanto fica com o profissional (%)')).not.toBeInTheDocument();
    digitar('Valor do aluguel por mês (R$)', '1.500,00');
    salvar('Salvar combinado');
    await waitFor(() => expect(chamadas('clinica_definir_combinado')).toEqual([
      { p_user: MARINA, p_modelo: 'aluguel', p_percentual: null, p_aluguel: 1500, p_meta: null, p_observacao: null },
    ]));
    const resumo = await screen.findByTestId('resumo-do-combinado');
    expect(normal(resumo.textContent)).toContain('Aluguel combinado por mêsR$ 1.500,00');
    expect(normal(resumo.textContent)).toContain('não muda com o que a pessoa recebe');
    expect(within(secao()).getByText('Aluguel: R$ 1.500,00 por mês')).toBeInTheDocument();
  });

  it('troca por indicações: meta de clientes novos do mês, com o andamento', async () => {
    await abrir();
    escolher(/^Troca por indicações/);
    digitar('Meta de clientes novos por mês (opcional)', '10');
    digitar('Observação (opcional)', 'Troca combinada para o trimestre');
    salvar('Salvar combinado');
    await waitFor(() => expect(chamadas('clinica_definir_combinado')).toEqual([
      { p_user: MARINA, p_modelo: 'troca', p_percentual: null, p_aluguel: null, p_meta: 10, p_observacao: 'Troca combinada para o trimestre' },
    ]));
    const resumo = await screen.findByTestId('resumo-do-combinado');
    expect(normal(resumo.textContent)).toContain('Clientes novos no período7 de 10 clientes novos');
    expect(within(resumo).getByRole('progressbar', { name: 'Andamento da meta de clientes novos' })).toHaveAttribute('aria-valuenow', '70');
    expect(within(resumo).queryByText('Meta do mês atingida.')).not.toBeInTheDocument();
    expect(normal(resumo.textContent)).toContain('O app ainda não tem um registro de indicações feito à mão.');
  });

  it('troca sem meta só conta os clientes novos; fora de um mês inteiro a meta não é comparada', async () => {
    combinadoSalvo = { modelo: 'troca', percentual_profissional: null, aluguel_mensal: null, meta_indicacoes: 4, observacao: null, atualizado_em: null };
    renderizar(`/equipe-da-clinica/${MARINA}?p=7dias`);
    await esperarFicha();
    const resumo = await screen.findByTestId('resumo-do-combinado');
    expect(normal(resumo.textContent)).toContain('Clientes novos no período7 clientes novos');
    expect(within(resumo).queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('meta batida no mês aparece como atingida', async () => {
    combinadoSalvo = { modelo: 'troca', percentual_profissional: null, aluguel_mensal: null, meta_indicacoes: 4, observacao: null, atualizado_em: null };
    renderizar(`/equipe-da-clinica/${MARINA}`);
    await esperarFicha();
    const resumo = await screen.findByTestId('resumo-do-combinado');
    expect(normal(resumo.textContent)).toContain('7 de 4 clientes novos');
    expect(within(resumo).getByText('Meta do mês atingida.')).toBeInTheDocument();
  });

  it('campo vazio ou número inválido mostra o motivo no campo e não chama o servidor', async () => {
    await abrir();
    escolher(/^Porcentagem/);
    salvar('Salvar combinado');
    expect(await within(secao()).findByRole('alert')).toHaveTextContent('Digite um número de 0 a 100.');
    expect(chamadas('clinica_definir_combinado')).toHaveLength(0);
    digitar('Quanto fica com o profissional (%)', '150');
    expect(screen.queryByTestId('previa-da-porcentagem')).not.toBeInTheDocument();
    salvar('Salvar combinado');
    expect(await within(secao()).findByRole('alert')).toHaveTextContent('Digite um número de 0 a 100.');
    expect(within(secao()).getByLabelText('Quanto fica com o profissional (%)')).toHaveAttribute('aria-invalid', 'true');
    expect(chamadas('clinica_definir_combinado')).toHaveLength(0);
    digitar('Quanto fica com o profissional (%)', '70');
    expect(within(secao()).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('aluguel zerado e meta fracionada também são recusados', async () => {
    await abrir();
    escolher(/^Aluguel/);
    digitar('Valor do aluguel por mês (R$)', '0');
    salvar('Salvar combinado');
    expect(await within(secao()).findByRole('alert')).toHaveTextContent('Digite um valor maior que zero');
    escolher(/^Troca por indicações/);
    digitar('Meta de clientes novos por mês (opcional)', '2,5');
    salvar('Salvar combinado');
    expect(await within(secao()).findByRole('alert')).toHaveTextContent('Digite um número inteiro de 1 a 1.000');
    expect(chamadas('clinica_definir_combinado')).toHaveLength(0);
  });

  it('mudar de ideia: "Sem combinado" apaga o que estava salvo', async () => {
    combinadoSalvo = { modelo: 'porcentagem', percentual_profissional: 60, aluguel_mensal: null, meta_indicacoes: null, observacao: null, atualizado_em: null };
    renderizar(`/equipe-da-clinica/${MARINA}`);
    await esperarFicha();
    await screen.findByTestId('resumo-do-combinado');
    expect(within(secao()).getByRole('radio', { name: /^Porcentagem/ })).toBeChecked();
    expect((within(secao()).getByLabelText('Quanto fica com o profissional (%)') as HTMLInputElement).value).toBe('60');
    escolher(/^Sem combinado/);
    salvar('Apagar combinado');
    await waitFor(() => expect(chamadas('clinica_definir_combinado')).toEqual([
      { p_user: MARINA, p_modelo: 'nenhum', p_percentual: null, p_aluguel: null, p_meta: null, p_observacao: null },
    ]));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({ title: 'Combinado apagado' }));
    await waitFor(() => expect(screen.queryByTestId('resumo-do-combinado')).not.toBeInTheDocument());
    expect(within(secao()).getByText('Sem combinado de pagamento')).toBeInTheDocument();
  });

  it('o botão só liga quando há mudança de verdade', async () => {
    combinadoSalvo = { modelo: 'aluguel', percentual_profissional: null, aluguel_mensal: 800, meta_indicacoes: null, observacao: null, atualizado_em: null };
    renderizar(`/equipe-da-clinica/${MARINA}`);
    await esperarFicha();
    await screen.findByTestId('resumo-do-combinado');
    expect(within(secao()).getByRole('button', { name: 'Salvar combinado' })).toBeDisabled();
    digitar('Valor do aluguel por mês (R$)', '800,00');
    expect(within(secao()).getByRole('button', { name: 'Salvar combinado' })).toBeDisabled();
    digitar('Valor do aluguel por mês (R$)', '900');
    expect(within(secao()).getByRole('button', { name: 'Salvar combinado' })).toBeEnabled();
  });

  it('se o servidor recusar, avisa com a mensagem clara e o que foi digitado continua nos campos', async () => {
    await abrir();
    escolher(/^Porcentagem/);
    digitar('Quanto fica com o profissional (%)', '60');
    falhaEm = { funcao: 'clinica_definir_combinado', mensagem: 'pessoa_invalida' };
    salvar('Salvar combinado');
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({
      title: 'Não foi possível salvar',
      description: 'Essa pessoa não está mais na equipe da clínica. Atualize a página.',
      variant: 'destructive',
    }));
    expect((within(secao()).getByLabelText('Quanto fica com o profissional (%)') as HTMLInputElement).value).toBe('60');
    expect(within(secao()).getByRole('button', { name: 'Salvar combinado' })).toBeEnabled();
  });

  it('observação com mais de 300 letras é recusada', async () => {
    await abrir();
    escolher(/^Aluguel/);
    digitar('Valor do aluguel por mês (R$)', '800');
    digitar('Observação (opcional)', 'a'.repeat(301));
    salvar('Salvar combinado');
    expect(await within(secao()).findByRole('alert')).toHaveTextContent('A observação pode ter até 300 letras.');
    expect(chamadas('clinica_definir_combinado')).toHaveLength(0);
  });
});

describe('Quem é a recepção na tela', () => {
  it('a recepção aparece sem ficha para abrir (não atende clientes)', async () => {
    equipe = resumoDaEquipe({ pessoas: [pessoa()], recepcao: [recepcao({ user_id: RECEPCAO })] });
    renderizar();
    await esperarEquipe();
    const cartao = screen.getByTestId('cartao-da-recepcao');
    expect(cartao.closest('a')).toBeNull();
    expect(within(cartao).getByText('Recepção')).toBeInTheDocument();
  });
});
