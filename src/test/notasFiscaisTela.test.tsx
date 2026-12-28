import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { CobrancaDoMes } from '@/lib/notasFiscais/tipos';
import { cobranca, dezembro } from './helpers/notasFiscaisFixture';

type Args = Record<string, unknown>;

const h = vi.hoisted(() => ({
  rpc: vi.fn(),
  toast: vi.fn(),
  baixar: vi.fn(),
  contexto: null as null | { papel: 'dono' | 'profissional' | 'recepcao' },
  carregando: false,
}));

vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...a: unknown[]) => h.rpc(...a) } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, loading: false, authReady: true }) }));
vi.mock('@/hooks/useClinicaContext', () => ({ useClinicaContext: () => ({ contexto: h.contexto, loading: h.carregando }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/lib/pdf/entrega', () => ({ baixarBlob: (...a: unknown[]) => h.baixar(...a) }));
vi.mock('@/lib/dataLocal', async (original) => ({ ...(await original<typeof import('@/lib/dataLocal')>()), hojeLocalISO: () => '2026-12-27' }));

import NotasFiscais from '@/pages/NotasFiscais';

// O servidor de mentira guarda as cobranças na memória e responde às funções do banco como o de verdade responderia.
let itens: CobrancaDoMes[] = [];
let clinicaToda = true;
let aReceber = { qtd: 2, valor: 300 };
let falhaEm: { funcao: string; mensagem: string } | null = null;

const chamadas = (nome: string) => h.rpc.mock.calls.filter((c) => c[0] === nome).map((c) => c[1] as Args);
const achar = (id: unknown) => itens.find((i) => i.venda_id === id) as CobrancaDoMes;

// O servidor de verdade devolve texto novo a cada resposta: copiar evita que a tela e o "banco" dividam os mesmos objetos.
const copia = <T,>(valor: T): T => JSON.parse(JSON.stringify(valor));

function servidor(nome: string, args: Args) {
  const resposta = responder(nome, args);
  return { data: copia(resposta.data), error: resposta.error };
}

function responder(nome: string, args: Args): { data: unknown; error: { message: string } | null } {
  if (falhaEm?.funcao === nome) return { data: null, error: { message: falhaEm.mensagem } };
  switch (nome) {
    case 'notas_do_mes': {
      const mes = String(args.p_mes).slice(0, 7);
      return { data: { mes: args.p_mes, clinica_toda: clinicaToda, itens: itens.filter((i) => i.data.startsWith(mes)), a_receber: aReceber }, error: null };
    }
    case 'nota_anotar':
      Object.assign(achar(args.p_venda), { situacao: 'emitida', numero_nota: args.p_numero, data_emissao: args.p_data_emissao, observacao: args.p_observacao, motivo: null });
      return { data: null, error: null };
    case 'nota_nao_precisa':
      Object.assign(achar(args.p_venda), { situacao: 'nao_precisa', motivo: args.p_motivo, numero_nota: null, data_emissao: null, observacao: null });
      return { data: null, error: null };
    case 'nota_desfazer':
      Object.assign(achar(args.p_venda), { situacao: 'falta', motivo: null, numero_nota: null, data_emissao: null, observacao: null });
      return { data: null, error: null };
    case 'notas_planilha': {
      const doMes = itens
        .filter((i) => i.data.startsWith(String(args.p_mes).slice(0, 7)))
        .filter((i) => !args.p_somente_faltando || i.situacao === 'falta')
        .filter((i) => !args.p_profissional || i.profissional_id === args.p_profissional)
        .map((i) => ({ ...i, ...(args.p_incluir_cpf ? { cpf: '52998224725' } : {}) }));
      if (doMes.length === 0) return { data: null, error: { message: 'nada_para_baixar' } };
      return { data: { mes: args.p_mes, nome: 'Clínica Exemplo', clinica_toda: clinicaToda, itens: doMes }, error: null };
    }
    default:
      return { data: null, error: { message: `função inesperada: ${nome}` } };
  }
}

function Local() {
  const { pathname, search } = useLocation();
  return <p data-testid="local">{pathname}{search}</p>;
}

function renderizar(endereco = '/notas-fiscais') {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={cliente}>
      <MemoryRouter initialEntries={[endereco]}>
        <Routes>
          <Route path="/notas-fiscais" element={<NotasFiscais />} />
          <Route path="/agenda" element={<p>Tela da Agenda</p>} />
          <Route path="/minhas-vendas" element={<p>Tela de Minhas vendas</p>} />
          <Route path="/hoje" element={<p>Tela Hoje</p>} />
        </Routes>
        <Local />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const linhaDe = (cliente: string) => screen.getByText(cliente).closest('li') as HTMLElement;
const esperarLista = () => screen.findByRole('tab', { name: /Todas/ });
const normal = (texto: string | null) => (texto ?? '').replace(/\u00a0/g, ' ');

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
});

beforeEach(() => {
  itens = dezembro();
  clinicaToda = true;
  aReceber = { qtd: 2, valor: 300 };
  falhaEm = null;
  h.contexto = { papel: 'dono' };
  h.carregando = false;
  h.rpc.mockReset();
  h.rpc.mockImplementation(async (nome: string, args: Args) => servidor(nome, args));
  h.toast.mockReset();
  h.baixar.mockReset();
  window.localStorage.clear();
});

afterEach(() => cleanup());

describe('Notas fiscais do mês: a tela', () => {
  it('mostra o mês, o total, as abas com contagem e as cobranças agrupadas, as mais recentes primeiro', async () => {
    renderizar();
    await esperarLista();
    expect(screen.getByText('Dezembro 2026')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Notas fiscais do mês' })).toBeInTheDocument();
    expect(normal(screen.getByRole('region', { name: 'Resumo do mês' }).textContent)).toContain('R$ 4.850,00');
    expect(screen.getByText('Cobrado e pago em dezembro')).toBeInTheDocument();
    expect(screen.getByText('8 cobranças')).toBeInTheDocument();

    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['8Todas', '3Falta nota', '4Com nota', '1Não precisa']);

    const falta = screen.getByRole('region', { name: 'Falta nota' });
    expect(normal(within(falta).getByRole('heading').textContent)).toBe('Falta nota· 3 cobranças · R$ 1.500,00');
    expect(within(falta).getAllByRole('listitem').map((li) => li.querySelector('p')?.textContent)).toEqual(['Ana Souza', 'Bruno Lima', 'Diego Rocha']);
    const emitida = screen.getByRole('region', { name: 'Com nota' });
    expect(within(emitida).getAllByRole('listitem').map((li) => li.querySelector('p')?.textContent)).toEqual(['Carla Dias', 'Elisa Torres', 'Gabriela Reis', 'Heitor Matos']);
    expect(chamadas('notas_do_mes')).toEqual([{ p_mes: '2026-12-01' }]);
  });

  it('cada situação mostra o que a pessoa pode fazer', async () => {
    renderizar();
    await esperarLista();
    const ana = linhaDe('Ana Souza');
    expect(within(ana).getByText('Pacote de 10 sessões')).toBeInTheDocument();
    expect(normal(ana.textContent)).toContain('26/12 · Pix · Helena Prado');
    expect(normal(ana.textContent)).toContain('R$ 1.200,00');
    expect(within(ana).getByRole('button', { name: 'Anotar nota de Ana Souza' })).toBeInTheDocument();
    expect(within(ana).getByRole('button', { name: 'Marcar “Não precisa” para Ana Souza' })).toBeInTheDocument();

    const carla = linhaDe('Carla Dias');
    expect(carla.textContent).toContain('Nota nº 1042 · emitida em 23/12');
    expect(carla.textContent).toContain('Emitida pela contabilidade');
    expect(within(carla).getByRole('button', { name: 'Editar a nota de Carla Dias' })).toBeInTheDocument();
    expect(within(carla).queryByRole('button', { name: /Anotar nota/ })).toBeNull();

    const fabio = linhaDe('Fábio Nunes');
    expect(fabio.textContent).toContain('Motivo: Já coberta por outra nota');
    expect(within(fabio).getByRole('button', { name: /Desfazer/ })).toBeInTheDocument();
  });

  it('filtra pela aba escolhida', async () => {
    renderizar();
    await esperarLista();
    fireEvent.click(screen.getByRole('tab', { name: /Falta nota/ }));
    expect(screen.getByRole('tab', { name: /Falta nota/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByRole('listitem').map((li) => li.querySelector('p')?.textContent).filter((t) => ['Ana Souza', 'Bruno Lima', 'Diego Rocha', 'Carla Dias', 'Fábio Nunes'].includes(t ?? ''))).toEqual(['Ana Souza', 'Bruno Lima', 'Diego Rocha']);
    expect(screen.queryByText('Carla Dias')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /Não precisa/ }));
    expect(screen.getByText('Fábio Nunes')).toBeInTheDocument();
    expect(screen.queryByText('Ana Souza')).toBeNull();
  });

  it('o rodapé lembra que só entram cobranças pagas e conta as que ainda estão a receber', async () => {
    renderizar();
    await esperarLista();
    expect(screen.getByText(/Só aparecem cobranças já pagas\. As 2 que estão em “A receber” entram aqui quando o pagamento for confirmado\./)).toBeInTheDocument();
    expect(screen.queryByText(/na clínica toda\./)).toBeNull();
  });

  it('só quem administra a clínica vê a tela, e a equipe nem pede os dados ao servidor', async () => {
    h.contexto = { papel: 'profissional' };
    renderizar();
    expect(await screen.findByText('Esta página é do administrador da clínica.')).toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para Hoje' }));
    expect(await screen.findByText('Tela Hoje')).toBeInTheDocument();
  });

  it('enquanto a clínica carrega não decide nada e não pede dados', () => {
    h.carregando = true;
    renderizar();
    expect(screen.getByLabelText('Carregando')).toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it('quem atende sozinho (sem clínica) usa a tela e não vê o seletor de profissional nem o nome nas linhas', async () => {
    h.contexto = null;
    clinicaToda = false;
    itens = itens.map((i) => ({ ...i, profissional_id: 'p1', profissional: 'Helena Prado' }));
    renderizar();
    await esperarLista();
    expect(screen.queryByLabelText('Profissional')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(normal(linhaDe('Ana Souza').textContent)).not.toContain('Helena Prado');
  });

  it('se o servidor falhar mostra o erro em português e deixa tentar de novo', async () => {
    falhaEm = { funcao: 'notas_do_mes', mensagem: 'so_o_administrador' };
    renderizar();
    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toContain('Não foi possível abrir as notas deste mês.');
    expect(alerta.textContent).toContain('Só o administrador pode fazer isso.');
    falhaEm = null;
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await esperarLista()).toBeInTheDocument();
    expect(screen.getByText('Ana Souza')).toBeInTheDocument();
  });
});

describe('Notas fiscais do mês: anotar a nota', () => {
  it('abre com a data de hoje, confere o número e grava o que foi digitado', async () => {
    renderizar();
    await esperarLista();
    fireEvent.click(within(linhaDe('Ana Souza')).getByRole('button', { name: 'Anotar nota de Ana Souza' }));
    const folha = await screen.findByRole('dialog', { name: 'Anotar nota emitida' });
    expect(within(folha).getByLabelText('Data em que a nota foi emitida')).toHaveValue('2026-12-27');
    expect(within(folha).getByLabelText('Número da nota')).toHaveValue('');
    expect(within(folha).getByText('Como aparece na nota que você emitiu.')).toBeInTheDocument();
    expect(within(folha).getByText('O app não emite nem confere a nota: só guarda o número e a data que você digitar.')).toBeInTheDocument();
    expect(within(folha).queryByText('Remover esta anotação')).toBeNull();

    fireEvent.click(within(folha).getByRole('button', { name: 'Salvar' }));
    expect(await within(folha).findByText('Digite o número da nota.')).toBeInTheDocument();
    expect(chamadas('nota_anotar')).toHaveLength(0);

    fireEvent.change(within(folha).getByLabelText('Número da nota'), { target: { value: ' 1043 ' } });
    fireEvent.change(within(folha).getByLabelText('Data em que a nota foi emitida'), { target: { value: '2026-12-26' } });
    fireEvent.change(within(folha).getByLabelText('Observação (opcional)'), { target: { value: 'Emitida pelo site da prefeitura' } });
    fireEvent.click(within(folha).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(chamadas('nota_anotar')).toEqual([
      { p_venda: itens.find((i) => i.cliente === 'Ana Souza')!.venda_id, p_numero: '1043', p_data_emissao: '2026-12-26', p_observacao: 'Emitida pelo site da prefeitura' },
    ]));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(h.toast).toHaveBeenCalledWith({ title: 'Nota anotada' });
    await waitFor(() => expect(linhaDe('Ana Souza').textContent).toContain('Nota nº 1043 · emitida em 26/12'));
    expect(screen.getByRole('tab', { name: /Falta nota/ }).textContent).toBe('2Falta nota');
    expect(screen.getByRole('tab', { name: /Com nota/ }).textContent).toBe('5Com nota');
  });

  it('a sessão avulsa paga (sem número de venda) aparece na lista e recebe a nota pelo id da sessão', async () => {
    itens = [
      ...itens,
      cobranca({ venda_id: 'sessao-1', numero: undefined, origem: 'sessao', data: '2026-12-27', cliente: 'Irene Campos', servico: 'Sessão avulsa', valor: 180, forma: 'dinheiro' }),
      cobranca({ venda_id: 'sessao-2', numero: undefined, origem: 'sessao', data: '2026-12-27', cliente: 'Jair Neves', servico: 'Sessão (convênio)', valor: 140, forma: 'convenio' }),
    ];
    renderizar();
    await esperarLista();
    const irene = linhaDe('Irene Campos');
    expect(within(irene).getByText('Sessão avulsa')).toBeInTheDocument();
    expect(normal(irene.textContent)).toContain('27/12 · Dinheiro');
    expect(normal(irene.textContent)).toContain('R$ 180,00');
    const jair = linhaDe('Jair Neves');
    expect(within(jair).getByText('Sessão (convênio)')).toBeInTheDocument();
    expect(normal(jair.textContent)).toContain('27/12 · Convênio');
    expect(screen.getByRole('tab', { name: /Falta nota/ }).textContent).toBe('5Falta nota');

    fireEvent.click(within(irene).getByRole('button', { name: 'Anotar nota de Irene Campos' }));
    const folha = await screen.findByRole('dialog', { name: 'Anotar nota emitida' });
    fireEvent.change(within(folha).getByLabelText('Número da nota'), { target: { value: '2001' } });
    fireEvent.click(within(folha).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(chamadas('nota_anotar')).toEqual([
      { p_venda: 'sessao-1', p_numero: '2001', p_data_emissao: '2026-12-27', p_observacao: null },
    ]));
    await waitFor(() => expect(linhaDe('Irene Campos').textContent).toContain('Nota nº 2001'));

    fireEvent.click(within(linhaDe('Jair Neves')).getByRole('button', { name: 'Marcar “Não precisa” para Jair Neves' }));
    const motivos = await screen.findByRole('dialog', { name: 'Esta cobrança não precisa de nota' });
    fireEvent.click(within(motivos).getByRole('radio', { name: 'Já coberta por outra nota' }));
    fireEvent.click(within(motivos).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(chamadas('nota_nao_precisa')).toEqual([{ p_venda: 'sessao-2', p_motivo: 'ja_coberta' }]));
  });

  it('não aceita data depois de hoje nem observação enorme, e não chama o servidor', async () => {
    renderizar();
    await esperarLista();
    fireEvent.click(within(linhaDe('Diego Rocha')).getByRole('button', { name: /Anotar nota/ }));
    const folha = await screen.findByRole('dialog');
    fireEvent.change(within(folha).getByLabelText('Número da nota'), { target: { value: '77' } });
    fireEvent.change(within(folha).getByLabelText('Data em que a nota foi emitida'), { target: { value: '2026-12-28' } });
    fireEvent.change(within(folha).getByLabelText('Observação (opcional)'), { target: { value: 'a'.repeat(310) } });
    fireEvent.click(within(folha).getByRole('button', { name: 'Salvar' }));
    expect(await within(folha).findByText('A data da nota não pode ser depois de hoje.')).toBeInTheDocument();
    expect(within(folha).getByText('A observação pode ter até 300 letras.')).toBeInTheDocument();
    expect(chamadas('nota_anotar')).toHaveLength(0);
  });

  it('se o servidor recusar, a janela fica aberta e o erro aparece em português', async () => {
    falhaEm = { funcao: 'nota_anotar', mensagem: 'venda_nao_paga' };
    renderizar();
    await esperarLista();
    fireEvent.click(within(linhaDe('Bruno Lima')).getByRole('button', { name: /Anotar nota/ }));
    const folha = await screen.findByRole('dialog');
    fireEvent.change(within(folha).getByLabelText('Número da nota'), { target: { value: '9' } });
    fireEvent.click(within(folha).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({
      title: 'Não foi possível anotar a nota',
      description: 'Só cobranças pagas entram no controle de notas. Esta cobrança não está mais paga.',
      variant: 'destructive',
    }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('corrigir uma nota abre com o que já foi anotado e deixa remover a anotação em dois passos', async () => {
    renderizar();
    await esperarLista();
    fireEvent.click(within(linhaDe('Carla Dias')).getByRole('button', { name: 'Editar a nota de Carla Dias' }));
    const folha = await screen.findByRole('dialog', { name: 'Corrigir nota emitida' });
    expect(within(folha).getByLabelText('Número da nota')).toHaveValue('1042');
    expect(within(folha).getByLabelText('Data em que a nota foi emitida')).toHaveValue('2026-12-23');
    expect(within(folha).getByLabelText('Observação (opcional)')).toHaveValue('Emitida pela contabilidade');

    fireEvent.click(within(folha).getByRole('button', { name: 'Remover esta anotação' }));
    expect(chamadas('nota_desfazer')).toHaveLength(0);
    expect(within(folha).getByText(/Remover esta anotação\? A cobrança volta para “Falta nota”\./)).toBeInTheDocument();
    fireEvent.click(within(folha).getByRole('button', { name: 'Voltar' }));
    expect(within(folha).getByRole('button', { name: 'Remover esta anotação' })).toBeInTheDocument();

    fireEvent.click(within(folha).getByRole('button', { name: 'Remover esta anotação' }));
    fireEvent.click(within(folha).getByRole('button', { name: 'Remover' }));
    await waitFor(() => expect(chamadas('nota_desfazer')).toEqual([{ p_venda: itens.find((i) => i.cliente === 'Carla Dias')!.venda_id }]));
    await waitFor(() => expect(within(linhaDe('Carla Dias')).getByRole('button', { name: /Anotar nota/ })).toBeInTheDocument());
  });

  it('corrigir o número grava de novo com o aviso de nota corrigida', async () => {
    renderizar();
    await esperarLista();
    fireEvent.click(within(linhaDe('Heitor Matos')).getByRole('button', { name: /Editar a nota/ }));
    const folha = await screen.findByRole('dialog');
    fireEvent.change(within(folha).getByLabelText('Número da nota'), { target: { value: '1099' } });
    fireEvent.click(within(folha).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(chamadas('nota_anotar')[0]).toMatchObject({ p_numero: '1099', p_data_emissao: '2026-12-03' }));
    expect(h.toast).toHaveBeenCalledWith({ title: 'Nota corrigida' });
  });
});

describe('Notas fiscais do mês: "Não precisa"', () => {
  it('exige escolher o motivo e grava o que foi escolhido', async () => {
    renderizar();
    await esperarLista();
    fireEvent.click(within(linhaDe('Ana Souza')).getByRole('button', { name: /Marcar “Não precisa”/ }));
    const folha = await screen.findByRole('dialog', { name: 'Esta cobrança não precisa de nota' });
    expect(within(folha).getAllByRole('radio').map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false', 'false']);
    expect(within(folha).getByText('Quem decide se precisa de nota é você e a sua contabilidade. O app só guarda o motivo e quem marcou.')).toBeInTheDocument();

    fireEvent.click(within(folha).getByRole('button', { name: 'Salvar' }));
    expect(await within(folha).findByText('Escolha o motivo.')).toBeInTheDocument();
    expect(chamadas('nota_nao_precisa')).toHaveLength(0);

    fireEvent.click(within(folha).getByRole('radio', { name: 'Combinado com a contabilidade' }));
    expect(within(folha).queryByText('Escolha o motivo.')).toBeNull();
    fireEvent.click(within(folha).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(chamadas('nota_nao_precisa')).toEqual([
      { p_venda: itens.find((i) => i.cliente === 'Ana Souza')!.venda_id, p_motivo: 'combinado_contabilidade' },
    ]));
    expect(h.toast).toHaveBeenCalledWith({ title: 'Marcada como “Não precisa”' });
    await waitFor(() => expect(linhaDe('Ana Souza').textContent).toContain('Motivo: Combinado com a contabilidade'));
    expect(screen.getByRole('tab', { name: /Não precisa/ }).textContent).toBe('2Não precisa');
  });

  it('desfazer devolve a cobrança para "Falta nota"', async () => {
    renderizar();
    await esperarLista();
    fireEvent.click(within(linhaDe('Fábio Nunes')).getByRole('button', { name: /Desfazer/ }));
    await waitFor(() => expect(chamadas('nota_desfazer')).toEqual([{ p_venda: itens.find((i) => i.cliente === 'Fábio Nunes')!.venda_id }]));
    expect(h.toast).toHaveBeenCalledWith({ title: 'Voltou para “Falta nota”' });
    await waitFor(() => expect(within(linhaDe('Fábio Nunes')).getByRole('button', { name: /Anotar nota/ })).toBeInTheDocument());
    expect(screen.getByRole('tab', { name: /Falta nota/ }).textContent).toBe('4Falta nota');
  });

  it('se desfazer falhar, avisa e a cobrança continua onde estava', async () => {
    falhaEm = { funcao: 'nota_desfazer', mensagem: 'so_o_administrador' };
    renderizar();
    await esperarLista();
    fireEvent.click(within(linhaDe('Fábio Nunes')).getByRole('button', { name: /Desfazer/ }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({
      title: 'Não foi possível desfazer', description: 'Só o administrador pode fazer isso.', variant: 'destructive',
    }));
    expect(linhaDe('Fábio Nunes').textContent).toContain('Motivo: Já coberta por outra nota');
  });
});

describe('Notas fiscais do mês: mês e profissional', () => {
  it('troca de mês pelas setas, guarda o mês no endereço e não deixa passar do mês atual', async () => {
    itens = [...itens, cobranca({ data: '2026-11-20', cliente: 'Irene Campos', numero: 190 })];
    renderizar();
    await esperarLista();
    expect(screen.getByTestId('local').textContent).toBe('/notas-fiscais');
    expect(screen.getByRole('button', { name: 'Próximo mês' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));
    expect(await screen.findByText('Irene Campos')).toBeInTheDocument();
    expect(screen.getByText('Novembro 2026')).toBeInTheDocument();
    expect(screen.queryByText('Ana Souza')).toBeNull();
    expect(screen.getByTestId('local').textContent).toBe('/notas-fiscais?mes=2026-11');
    expect(chamadas('notas_do_mes').map((c) => c.p_mes)).toEqual(['2026-12-01', '2026-11-01']);

    fireEvent.click(screen.getByRole('button', { name: 'Próximo mês' }));
    expect(await screen.findByText('Ana Souza')).toBeInTheDocument();
    expect(screen.getByTestId('local').textContent).toBe('/notas-fiscais');
  });

  it('não deixa voltar para antes de janeiro de 2000', async () => {
    renderizar('/notas-fiscais?mes=2000-01');
    await waitFor(() => expect(chamadas('notas_do_mes').map((c) => c.p_mes)).toEqual(['2000-01-01']));
    expect(screen.getByRole('button', { name: 'Mês anterior' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Próximo mês' })).toBeEnabled();
  });

  it('abre direto no mês do endereço, e mês inválido ou do futuro volta para o atual', async () => {
    renderizar('/notas-fiscais?mes=2026-11');
    await waitFor(() => expect(chamadas('notas_do_mes').map((c) => c.p_mes)).toEqual(['2026-11-01']));
    cleanup();
    h.rpc.mockClear();
    renderizar('/notas-fiscais?mes=2027-03');
    await waitFor(() => expect(chamadas('notas_do_mes').map((c) => c.p_mes)).toEqual(['2026-12-01']));
    cleanup();
    h.rpc.mockClear();
    renderizar('/notas-fiscais?mes=bobagem');
    await waitFor(() => expect(chamadas('notas_do_mes').map((c) => c.p_mes)).toEqual(['2026-12-01']));
  });

  it('o administrador filtra por profissional: total, abas e rodapé acompanham o filtro', async () => {
    renderizar();
    await esperarLista();
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Profissional' }), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('option', { name: 'Marcos Vidal' }));

    await waitFor(() => expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['3Todas', '0Falta nota', '3Com nota', '0Não precisa']));
    expect(normal(screen.getByRole('region', { name: 'Resumo do mês' }).textContent)).toContain('R$ 2.000,00');
    expect(screen.getByText('Carla Dias')).toBeInTheDocument();
    expect(screen.queryByText('Ana Souza')).toBeNull();
    expect(screen.queryByText(/As 2 que estão em “A receber”/)).toBeNull();
    expect(screen.getByText(/Há R\$\s300,00 em “A receber” na clínica toda\./)).toBeInTheDocument();
  });
});

describe('Notas fiscais do mês: mês sem cobranças pagas', () => {
  beforeEach(() => { itens = []; });

  it('explica os passos, abre o "Como funciona" e leva para a Agenda e para Minhas vendas', async () => {
    renderizar();
    expect(await screen.findByRole('heading', { name: 'Nenhuma cobrança paga em dezembro' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Como funciona' })).toBeInTheDocument();
    expect(screen.getByText(/Marque a sessão como/)).toBeInTheDocument();
    expect(screen.getByText(/Volte aqui e anote o número da nota\./)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Antes de emitir: fale com a contabilidade' })).toBeInTheDocument();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByRole('button', { name: /Baixar planilha/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Ir para a Agenda' }));
    expect(await screen.findByText('Tela da Agenda')).toBeInTheDocument();
    cleanup();
    renderizar();
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar uma venda' }));
    expect(await screen.findByText('Tela de Minhas vendas')).toBeInTheDocument();
  });

  it('"Entendi" fecha o "Como funciona" e a tela lembra disso na próxima vez', async () => {
    renderizar();
    fireEvent.click(await screen.findByRole('button', { name: 'Entendi' }));
    expect(screen.queryByRole('region', { name: 'Como funciona' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Como funciona' })).toHaveAttribute('aria-expanded', 'false');
    expect(window.localStorage.getItem('notas-fiscais:como-funciona-visto')).toBe('1');
    cleanup();
    renderizar();
    await screen.findByRole('heading', { name: 'Nenhuma cobrança paga em dezembro' });
    expect(screen.queryByRole('region', { name: 'Como funciona' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Como funciona' }));
    expect(screen.getByRole('region', { name: 'Como funciona' })).toBeInTheDocument();
  });

  it('quando já há cobranças o "Como funciona" começa fechado', async () => {
    itens = dezembro();
    renderizar();
    await esperarLista();
    expect(screen.getByRole('button', { name: 'Como funciona' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('"Não sei se preciso de nota" abre a mensagem para a contabilidade, que se copia com um toque', async () => {
    const copiar = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: copiar }, configurable: true });
    renderizar();
    fireEvent.click(await screen.findByRole('button', { name: 'Não sei se preciso de nota' }));
    const janela = await screen.findByRole('dialog', { name: 'Antes de emitir: fale com a contabilidade' });
    fireEvent.click(within(janela).getByRole('button', { name: 'Copiar mensagem' }));
    await waitFor(() => expect(copiar).toHaveBeenCalledTimes(1));
    expect(copiar.mock.calls[0][0]).toMatch(/^Oi! Quero controlar e emitir nota fiscal/);
    expect(h.toast).toHaveBeenCalledWith({ title: 'Mensagem copiada', description: 'Cole no WhatsApp ou no e-mail da sua contabilidade.' });
  });

  it('se não der para copiar, o aviso pede para copiar à mão', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('negado')) }, configurable: true });
    renderizar();
    const cartao = await screen.findByRole('region', { name: 'Fale com a contabilidade' });
    fireEvent.click(within(cartao).getByRole('button', { name: 'Copiar mensagem' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Não consegui copiar', variant: 'destructive' })));
  });
});

describe('Notas fiscais do mês: planilha para a contabilidade', () => {
  async function abrirPlanilha() {
    renderizar();
    await esperarLista();
    fireEvent.click(screen.getByRole('button', { name: 'Baixar planilha de dezembro' }));
    return screen.findByRole('dialog', { name: /Planilha para a contabilidade/ });
  }

  it('mostra as duas escolhas com contagem, o CPF desligado, a prévia e o nome do arquivo', async () => {
    const janela = await abrirPlanilha();
    expect(within(janela).getByText('Dezembro de 2026 · clínica toda')).toBeInTheDocument();
    expect(within(janela).getByRole('radio', { name: 'Todas as cobranças pagas do mês · 8' })).toBeChecked();
    expect(within(janela).getByRole('radio', { name: 'Só as que faltam nota · 3' })).not.toBeChecked();
    expect(within(janela).getByRole('switch', { name: 'Incluir o CPF do cliente' })).not.toBeChecked();
    expect(within(janela).getByText(/O CPF é dado pessoal e sai do app dentro da planilha\. Ligue só se a contabilidade precisar\./)).toBeInTheDocument();
    expect(within(janela).getByText('Mostrando 3 de 8 linhas.')).toBeInTheDocument();
    expect(within(janela).getAllByRole('row')).toHaveLength(4);
    expect(within(janela).getByText('controle-de-notas-2026-12.xlsx')).toBeInTheDocument();
    expect(within(janela).getByText('O app guarda quem baixou a planilha e quando.')).toBeInTheDocument();
    expect(within(janela).getByRole('button', { name: 'Baixar planilha · 8 cobranças' })).toBeEnabled();
  });

  it('baixa a planilha do mês inteiro, sem CPF, e entrega o arquivo .xlsx', async () => {
    const janela = await abrirPlanilha();
    fireEvent.click(within(janela).getByRole('button', { name: 'Baixar planilha · 8 cobranças' }));
    await waitFor(() => expect(h.baixar).toHaveBeenCalledTimes(1));
    expect(chamadas('notas_planilha')).toEqual([{ p_mes: '2026-12-01', p_profissional: null, p_somente_faltando: false, p_incluir_cpf: false }]);
    const [arquivo, nome] = h.baixar.mock.calls[0] as [Blob, string];
    expect(nome).toBe('controle-de-notas-2026-12.xlsx');
    expect(arquivo.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(arquivo.size).toBeGreaterThan(1000);
    expect(h.toast).toHaveBeenCalledWith({ title: 'Planilha pronta', description: '8 cobranças em controle-de-notas-2026-12.xlsx.' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('só as que faltam nota e com o CPF ligado: o pedido ao servidor muda e a contagem do botão acompanha', async () => {
    const janela = await abrirPlanilha();
    fireEvent.click(within(janela).getByRole('radio', { name: 'Só as que faltam nota · 3' }));
    fireEvent.click(within(janela).getByRole('switch', { name: 'Incluir o CPF do cliente' }));
    expect(within(janela).getByText('Mostrando 3 de 3 linhas.')).toBeInTheDocument();
    fireEvent.click(within(janela).getByRole('button', { name: 'Baixar planilha · 3 cobranças' }));
    await waitFor(() => expect(h.baixar).toHaveBeenCalledTimes(1));
    expect(chamadas('notas_planilha')).toEqual([{ p_mes: '2026-12-01', p_profissional: null, p_somente_faltando: true, p_incluir_cpf: true }]);
  });

  it('respeita o profissional escolhido na tela', async () => {
    renderizar();
    await esperarLista();
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Profissional' }), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('option', { name: 'Helena Prado' }));
    fireEvent.click(screen.getByRole('button', { name: 'Baixar planilha de dezembro' }));
    const janela = await screen.findByRole('dialog', { name: /Planilha para a contabilidade/ });
    expect(within(janela).getByText('Dezembro de 2026 · Helena Prado')).toBeInTheDocument();
    fireEvent.click(within(janela).getByRole('button', { name: 'Baixar planilha · 5 cobranças' }));
    await waitFor(() => expect(h.baixar).toHaveBeenCalledTimes(1));
    expect(chamadas('notas_planilha')[0]).toMatchObject({ p_profissional: itens.find((i) => i.profissional === 'Helena Prado')!.profissional_id });
  });

  it('se o servidor disser que não há nada para baixar, explica e não entrega arquivo', async () => {
    falhaEm = { funcao: 'notas_planilha', mensagem: 'nada_para_baixar' };
    const janela = await abrirPlanilha();
    fireEvent.click(within(janela).getByRole('button', { name: 'Baixar planilha · 8 cobranças' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith({
      title: 'Não foi possível baixar a planilha', description: 'Não há cobranças para baixar com essa escolha.', variant: 'destructive',
    }));
    expect(h.baixar).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: /Planilha para a contabilidade/ })).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Baixar planilha · 8 cobranças' })).toBeEnabled();
  });

  it('sem nenhuma cobrança "faltando" o botão fica desligado em vez de baixar uma planilha vazia', async () => {
    itens = itens.map((i) => (i.situacao === 'falta' ? { ...i, situacao: 'nao_precisa' as const, motivo: 'outro' as const } : i));
    const janela = await abrirPlanilha();
    fireEvent.click(within(janela).getByRole('radio', { name: 'Só as que faltam nota · 0' }));
    expect(within(janela).getByRole('button', { name: 'Baixar planilha · 0 cobranças' })).toBeDisabled();
    expect(within(janela).getByText('Nenhuma cobrança com essa escolha.')).toBeInTheDocument();
  });
});
