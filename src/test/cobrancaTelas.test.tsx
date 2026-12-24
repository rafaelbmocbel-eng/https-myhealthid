import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';

// Cobrança ao concluir a sessão, bloco "Pacotes e cobranças" da tela Hoje e "Meu pacote" do cliente.
// O banco é falso: a tela só conversa com ele por funções (rpc), e é isso que se confere aqui.

const h = vi.hoisted(() => ({
  rpc: vi.fn(),
  toast: vi.fn(),
  navegar: vi.fn(),
  usuario: { id: 'user-1' },
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { rpc: (nome: string, args?: Record<string, unknown>) => h.rpc(nome, args) },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: h.usuario }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('react-router-dom', async (original) => ({
  ...(await original<typeof import('react-router-dom')>()),
  useNavigate: () => h.navegar,
}));

import CobrancaAoConcluir from '@/components/cobranca/CobrancaAoConcluir';
import PacotesECobrancas from '@/components/hoje/PacotesECobrancas';
import MeuPacoteCard from '@/components/paciente/MeuPacoteCard';
import type { CobrancaDaSessao, ItemDoAviso, ListaDosAvisos, PacoteDoCliente } from '@/lib/cobranca';

const AG = 'a1000000-0000-4000-8000-000000000001';
const PACIENTE = '30000000-0000-4000-8000-000000000001';

function noQuery(filhos: ReactNode) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={cliente}>
      <MemoryRouter>{filhos}</MemoryRouter>
    </QueryClientProvider>
  );
}

const sessao = (parte: Partial<CobrancaDaSessao>): CobrancaDaSessao => ({
  estado: 'pendente',
  cliente: 'Paula Nunes',
  profissional: 'Rodrigo Alves',
  tipo_atendimento: 'retorno',
  data_inicio: new Date().toISOString(),
  pacote: null,
  preco: null,
  ...parte,
});

const pacoteDaSessao = (restantes: number) => ({
  id: 'pac-1', nome: 'Pacote de 10 sessões', total: 10, restantes, valido_ate: '2027-03-30',
});

const aviso = (parte: Partial<ItemDoAviso>): ItemDoAviso => ({
  tipo: 'acabando', paciente_id: PACIENTE, nome: 'Marcos', sobrenome: 'Teixeira', telefone: '(31) 99999-1234',
  profissional_id: 'u1', profissional_nome: 'Beatriz Lima', alvo: 'alvo-1', pacote_nome: 'Pacote de 10 sessões',
  restantes: 1, total: 10, valido_ate: '2027-03-30', agendamento_id: null, sessao_em: null, tipo_atendimento: null,
  ultima_sessao: '2026-12-20', proxima_sessao: null, pediu_renovacao_em: null,
  ...parte,
});

function banco(respostas: Record<string, unknown>) {
  h.rpc.mockImplementation((nome: string) => {
    if (nome in respostas) {
      const r = respostas[nome];
      if (r instanceof Error) return Promise.resolve({ data: null, error: { message: r.message } });
      return Promise.resolve({ data: r, error: null });
    }
    return Promise.resolve({ data: null, error: { message: `função inesperada: ${nome}` } });
  });
}

// Deixa a consulta terminar de responder antes de conferir que nada apareceu.
const esperarUmPouco = () => act(async () => { await new Promise(r => setTimeout(r, 60)); });

const chamadas = (nome: string) => h.rpc.mock.calls.filter(c => c[0] === nome);

beforeEach(() => {
  h.rpc.mockReset();
  h.toast.mockReset();
  h.navegar.mockReset();
});

describe('Cobrança ao concluir a sessão', () => {
  it('sessão sem pacote: abre as opções e registra uma sessão avulsa com o valor e a forma', async () => {
    banco({ cobranca_da_sessao: sessao({}), registrar_cobranca_sessao: { estado: 'registrada', modo: 'avulsa', pacote_id: null, venda_id: null } });
    const aoFechar = vi.fn();
    render(noQuery(<CobrancaAoConcluir agendamentoId={AG} pacienteId={PACIENTE} telefone={null} onFechar={aoFechar} />));

    expect(await screen.findByText('Sessão concluída')).toBeInTheDocument();
    expect(screen.getByText(/Paula Nunes · Retorno · hoje,/)).toBeInTheDocument();
    expect(screen.getByText(/Sem pacote com saldo/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: /Sessão avulsa/ }));
    fireEvent.change(await screen.findByLabelText('Valor (R$)'), { target: { value: '180,00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Dinheiro' }));
    fireEvent.click(screen.getByRole('button', { name: 'Registrar cobrança' }));

    await waitFor(() => expect(aoFechar).toHaveBeenCalled());
    expect(chamadas('registrar_cobranca_sessao')).toHaveLength(1);
    expect(chamadas('registrar_cobranca_sessao')[0][1]).toEqual({
      p_agendamento: AG, p_modo: 'avulsa', p_valor: 180, p_forma: 'dinheiro', p_detalhe: null, p_sessoes: null, p_salvar_padrao: true,
    });
    expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Cobrança registrada' }));
  });

  it('o valor padrão do profissional já vem preenchido', async () => {
    banco({ cobranca_da_sessao: sessao({ preco: { valor_sessao: 180, pacote_sessoes: 10, valor_pacote: 1600 } }) });
    render(noQuery(<CobrancaAoConcluir agendamentoId={AG} pacienteId={PACIENTE} telefone={null} onFechar={vi.fn()} />));
    fireEvent.click(await screen.findByRole('radio', { name: /Sessão avulsa/ }));
    expect(await screen.findByLabelText('Valor (R$)')).toHaveValue('180,00');
  });

  it('vender pacote mostra a conta de cada sessão e manda sessões e valor', async () => {
    banco({ cobranca_da_sessao: sessao({ preco: { valor_sessao: 180, pacote_sessoes: 10, valor_pacote: 1600 } }), registrar_cobranca_sessao: { estado: 'registrada', modo: 'pacote', pacote_id: 'p', venda_id: 'v' } });
    const aoFechar = vi.fn();
    render(noQuery(<CobrancaAoConcluir agendamentoId={AG} pacienteId={PACIENTE} telefone={null} onFechar={aoFechar} />));
    fireEvent.click(await screen.findByRole('radio', { name: /Vender um pacote/ }));
    expect(await screen.findByText(/10 sessões por R\$\s?1\.600,00 \(R\$\s?160,00 cada\)\. Esta sessão já conta como a primeira\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Registrar cobrança' }));
    await waitFor(() => expect(aoFechar).toHaveBeenCalled());
    expect(chamadas('registrar_cobranca_sessao')[0][1]).toMatchObject({ p_modo: 'pacote', p_valor: 1600, p_sessoes: 10, p_forma: 'pix' });
    expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Pacote vendido' }));
  });

  it('convênio e sem cobrança seguem o que foi escolhido', async () => {
    banco({ cobranca_da_sessao: sessao({}), registrar_cobranca_sessao: { estado: 'registrada', modo: 'convenio', pacote_id: null, venda_id: null } });
    const aoFechar = vi.fn();
    const { unmount } = render(noQuery(<CobrancaAoConcluir agendamentoId={AG} pacienteId={PACIENTE} telefone={null} onFechar={aoFechar} />));
    fireEvent.click(await screen.findByRole('radio', { name: /Convênio/ }));
    fireEvent.change(await screen.findByLabelText('Nome do plano (opcional)'), { target: { value: 'CASSI' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar cobrança' }));
    await waitFor(() => expect(aoFechar).toHaveBeenCalled());
    expect(chamadas('registrar_cobranca_sessao')[0][1]).toMatchObject({ p_modo: 'convenio', p_detalhe: 'CASSI', p_valor: null });
    unmount();

    h.rpc.mockClear();
    const aoFechar2 = vi.fn();
    render(noQuery(<CobrancaAoConcluir agendamentoId={AG} pacienteId={PACIENTE} telefone={null} onFechar={aoFechar2} />));
    fireEvent.click(await screen.findByRole('radio', { name: /Sem cobrança/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Registrar cobrança' }));
    expect(await screen.findByText('Escolha o motivo.')).toBeInTheDocument();
    expect(chamadas('registrar_cobranca_sessao')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Cortesia' }));
    fireEvent.click(screen.getByRole('button', { name: 'Registrar cobrança' }));
    await waitFor(() => expect(aoFechar2).toHaveBeenCalled());
    expect(chamadas('registrar_cobranca_sessao')[0][1]).toMatchObject({ p_modo: 'sem_cobranca', p_detalhe: 'cortesia' });
  });

  it('sem escolher nada, pede para escolher e não chama o servidor', async () => {
    banco({ cobranca_da_sessao: sessao({}) });
    render(noQuery(<CobrancaAoConcluir agendamentoId={AG} pacienteId={PACIENTE} telefone={null} onFechar={vi.fn()} />));
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar cobrança' }));
    expect(await screen.findByText('Escolha como foi a cobrança.')).toBeInTheDocument();
    expect(chamadas('registrar_cobranca_sessao')).toHaveLength(0);
  });

  it('valor vazio na sessão avulsa não chama o servidor', async () => {
    banco({ cobranca_da_sessao: sessao({}) });
    render(noQuery(<CobrancaAoConcluir agendamentoId={AG} pacienteId={PACIENTE} telefone={null} onFechar={vi.fn()} />));
    fireEvent.click(await screen.findByRole('radio', { name: /Sessão avulsa/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Registrar cobrança' }));
    expect(await screen.findByText('Digite o valor da sessão.')).toBeInTheDocument();
    expect(chamadas('registrar_cobranca_sessao')).toHaveLength(0);
  });

  it('"Cobrar depois" e "Decidir depois" não registram nada', async () => {
    banco({ cobranca_da_sessao: sessao({}) });
    const aoFechar = vi.fn();
    render(noQuery(<CobrancaAoConcluir agendamentoId={AG} pacienteId={PACIENTE} telefone={null} onFechar={aoFechar} />));
    fireEvent.click(await screen.findByRole('radio', { name: /Cobrar depois/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Registrar cobrança' }));
    await waitFor(() => expect(aoFechar).toHaveBeenCalledTimes(1));
    expect(chamadas('registrar_cobranca_sessao')).toHaveLength(0);
    expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Fica na lista da tela Hoje' }));

    fireEvent.click(screen.getByRole('button', { name: 'Decidir depois' }));
    expect(aoFechar).toHaveBeenCalledTimes(2);
    expect(chamadas('registrar_cobranca_sessao')).toHaveLength(0);
  });

  it('erro do servidor aparece em português e a janela continua aberta', async () => {
    banco({ cobranca_da_sessao: sessao({}), registrar_cobranca_sessao: new Error('ja_tem_pacote_ativo') });
    const aoFechar = vi.fn();
    render(noQuery(<CobrancaAoConcluir agendamentoId={AG} pacienteId={PACIENTE} telefone={null} onFechar={aoFechar} />));
    fireEvent.click(await screen.findByRole('radio', { name: /Vender um pacote/ }));
    fireEvent.change(await screen.findByLabelText('Valor do pacote (R$)'), { target: { value: '1600' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar cobrança' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/ainda tem um pacote com sessões/);
    expect(aoFechar).not.toHaveBeenCalled();
  });

  it('pacote nas últimas sessões: aviso curto, mensagem pronta e nada enviado sem tocar no botão', async () => {
    banco({ cobranca_da_sessao: sessao({ estado: 'pacote', cliente: 'Marcos Teixeira', pacote: pacoteDaSessao(1) }) });
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    render(noQuery(<CobrancaAoConcluir agendamentoId={AG} pacienteId={PACIENTE} telefone="(31) 99999-1234" onFechar={vi.fn()} />));

    expect(await screen.findByText(/resta 1 de 10/)).toBeInTheDocument();
    expect(screen.getByText('Acabando')).toBeInTheDocument();
    expect(abrir).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Oferecer renovação' }));
    expect(await screen.findByText('Oferecer renovação a Marcos Teixeira')).toBeInTheDocument();
    const texto = screen.getByLabelText(/Mensagem pronta/) as HTMLTextAreaElement;
    expect(texto.value).toContain('Oi, Marcos!');
    expect(texto.value).toContain('(resta 1)');
    expect(abrir).not.toHaveBeenCalled();

    fireEvent.change(texto, { target: { value: 'Oi, Marcos! Vamos renovar?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar pelo WhatsApp' }));
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(abrir.mock.calls[0][0]).toBe('https://wa.me/5531999991234?text=Oi%2C%20Marcos!%20Vamos%20renovar%3F');
    abrir.mockRestore();
  });

  it('renovação sem telefone válido não deixa enviar e explica', async () => {
    banco({ cobranca_da_sessao: sessao({ estado: 'pacote', cliente: 'Marcos Teixeira', pacote: pacoteDaSessao(2) }) });
    render(noQuery(<CobrancaAoConcluir agendamentoId={AG} pacienteId={PACIENTE} telefone={null} onFechar={vi.fn()} />));
    fireEvent.click(await screen.findByRole('button', { name: 'Oferecer renovação' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/não tem um telefone válido/);
    expect(screen.getByRole('button', { name: 'Enviar pelo WhatsApp' })).toBeDisabled();
  });

  it('"Vender o pacote agora" leva ao financeiro do cliente', async () => {
    banco({ cobranca_da_sessao: sessao({ estado: 'pacote', cliente: 'Marcos Teixeira', pacote: pacoteDaSessao(1) }) });
    render(noQuery(<CobrancaAoConcluir agendamentoId={AG} pacienteId={PACIENTE} telefone={null} onFechar={vi.fn()} />));
    fireEvent.click(await screen.findByRole('button', { name: 'Oferecer renovação' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Vender o pacote agora' }));
    expect(h.navegar).toHaveBeenCalledWith(`/pacientes/${PACIENTE}?abrir=financeiro`);
  });

  it('aviso do pacote sem cliente identificado: "Oferecer renovação" só fecha, sem abrir a mensagem', async () => {
    banco({ cobranca_da_sessao: sessao({ estado: 'pacote', cliente: 'Marcos Teixeira', pacote: pacoteDaSessao(1) }) });
    const aoFechar = vi.fn();
    render(noQuery(<CobrancaAoConcluir agendamentoId={AG} pacienteId={null} telefone={null} onFechar={aoFechar} />));
    fireEvent.click(await screen.findByRole('button', { name: 'Oferecer renovação' }));
    expect(aoFechar).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Oferecer renovação a Marcos Teixeira')).not.toBeInTheDocument();
  });

  it('pacote com saldo folgado só avisa por mensagem e fecha', async () => {
    banco({ cobranca_da_sessao: sessao({ estado: 'pacote', pacote: pacoteDaSessao(7) }) });
    const aoFechar = vi.fn();
    render(noQuery(<CobrancaAoConcluir agendamentoId={AG} pacienteId={PACIENTE} telefone={null} onFechar={aoFechar} />));
    await waitFor(() => expect(aoFechar).toHaveBeenCalled());
    expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Sessão descontada do pacote', description: 'Resta 7 de 10 no pacote.' }));
    expect(screen.queryByRole('button', { name: 'Oferecer renovação' })).not.toBeInTheDocument();
  });

  it('sessão que já tem cobrança fecha sem mostrar nada', async () => {
    banco({ cobranca_da_sessao: sessao({ estado: 'registrada' }) });
    const aoFechar = vi.fn();
    render(noQuery(<CobrancaAoConcluir agendamentoId={AG} pacienteId={PACIENTE} telefone={null} onFechar={aoFechar} />));
    await waitFor(() => expect(aoFechar).toHaveBeenCalled());
    expect(screen.queryByText('Sessão concluída')).not.toBeInTheDocument();
  });

  it('se o servidor não responde, fecha sem travar a agenda', async () => {
    banco({ cobranca_da_sessao: new Error('falhou') });
    const aoFechar = vi.fn();
    render(noQuery(<CobrancaAoConcluir agendamentoId={AG} pacienteId={PACIENTE} telefone={null} onFechar={aoFechar} />));
    await waitFor(() => expect(aoFechar).toHaveBeenCalled());
  });

  it('sem sessão escolhida, não consulta nem mostra nada', () => {
    banco({});
    render(noQuery(<CobrancaAoConcluir agendamentoId={null} pacienteId={null} telefone={null} onFechar={vi.fn()} />));
    expect(h.rpc).not.toHaveBeenCalled();
  });
});

describe('Pacotes e cobranças na tela Hoje', () => {
  const lista = (itens: ItemDoAviso[], clinicaToda = false): ListaDosAvisos => ({ clinica_toda: clinicaToda, itens });
  const variados = [
    aviso({ alvo: 'a', nome: 'Marcos', sobrenome: 'Teixeira' }),
    aviso({ alvo: 'b', nome: 'Lúcia', sobrenome: 'Fontes', restantes: 2 }),
    aviso({ alvo: 'c', nome: 'Davi', sobrenome: 'Moreira', restantes: 2 }),
    aviso({ tipo: 'vencido', alvo: 'd', nome: 'Clara', sobrenome: 'Rocha', restantes: 3, valido_ate: '2026-11-30', ultima_sessao: '2026-11-28' }),
    aviso({ tipo: 'sem_cobranca', alvo: 'ag-1', nome: 'Paula', sobrenome: 'Nunes', restantes: null, total: null, pacote_nome: null, agendamento_id: AG, sessao_em: '2026-12-22T12:00:00.000Z', tipo_atendimento: 'retorno' }),
    aviso({ tipo: 'sem_cobranca', alvo: 'ag-2', nome: 'Ana', sobrenome: 'Moura', restantes: null, total: null, pacote_nome: null, agendamento_id: 'ag-2', sessao_em: '2026-12-21T12:00:00.000Z', tipo_atendimento: 'retorno' }),
    aviso({ tipo: 'sem_cobranca', alvo: 'ag-3', nome: 'Beatriz', sobrenome: 'Lima', restantes: null, total: null, pacote_nome: null, agendamento_id: 'ag-3', sessao_em: '2026-12-20T12:00:00.000Z', tipo_atendimento: 'retorno' }),
  ];

  it('mostra o resumo, os filtros com contagem e só os 5 primeiros cartões', async () => {
    banco({ pacotes_e_cobrancas: lista(variados) });
    render(noQuery(<PacotesECobrancas />));
    expect(await screen.findByText(/3 pacotes acabando, 1 vencido e 3 sessões sem cobrança registrada/)).toBeInTheDocument();

    const filtros = screen.getByRole('group', { name: 'Filtrar pacotes e cobranças' });
    expect(within(filtros).getByRole('button', { name: /Todos\s*7/ })).toHaveAttribute('aria-pressed', 'true');
    expect(within(filtros).getByRole('button', { name: /Pacote acabando\s*3/ })).toBeInTheDocument();
    expect(within(filtros).getByRole('button', { name: /Pacote vencido\s*1/ })).toBeInTheDocument();
    expect(within(filtros).getByRole('button', { name: /Sessão sem cobrança\s*3/ })).toBeInTheDocument();

    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: 'Ver todos (7)' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(7);
    fireEvent.click(screen.getByRole('button', { name: /Mostrar só os 5 primeiros/ }));
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
  });

  it('o filtro troca a lista', async () => {
    banco({ pacotes_e_cobrancas: lista(variados) });
    render(noQuery(<PacotesECobrancas />));
    fireEvent.click(await screen.findByRole('button', { name: /Pacote vencido\s*1/ }));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText('Clara Rocha')).toBeInTheDocument();
    expect(screen.getByText('Sobraram 3 sessões que o cliente já pagou')).toBeInTheDocument();
    expect(screen.queryByText('Marcos Teixeira')).not.toBeInTheDocument();
  });

  it('"Já vi" esconde por pacote ou por sessão, conforme o tipo', async () => {
    banco({ pacotes_e_cobrancas: lista(variados), dispensar_aviso_pacote: null });
    render(noQuery(<PacotesECobrancas />));
    fireEvent.click(await screen.findByRole('button', { name: 'Já vi: Marcos Teixeira' }));
    await waitFor(() => expect(chamadas('dispensar_aviso_pacote')).toHaveLength(1));
    expect(chamadas('dispensar_aviso_pacote')[0][1]).toEqual({ p_tipo: 'pacote', p_alvo: 'a' });

    fireEvent.click(screen.getByRole('button', { name: /Sessão sem cobrança\s*3/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Já vi: Paula Nunes' }));
    await waitFor(() => expect(chamadas('dispensar_aviso_pacote')).toHaveLength(2));
    expect(chamadas('dispensar_aviso_pacote')[1][1]).toEqual({ p_tipo: 'sessao', p_alvo: 'ag-1' });
  });

  it('"Oferecer renovação" abre a mensagem pronta do cliente do cartão', async () => {
    banco({ pacotes_e_cobrancas: lista([aviso({ alvo: 'a' })]) });
    render(noQuery(<PacotesECobrancas />));
    fireEvent.click(await screen.findByRole('button', { name: 'Oferecer renovação: Marcos Teixeira' }));
    expect(await screen.findByText('Oferecer renovação a Marcos Teixeira')).toBeInTheDocument();
    expect((screen.getByLabelText(/Mensagem pronta/) as HTMLTextAreaElement).value).toContain('Oi, Marcos!');
  });

  it('"Falar com o cliente" (pacote vencido) abre a mensagem sobre o saldo', async () => {
    banco({ pacotes_e_cobrancas: lista([aviso({ tipo: 'vencido', alvo: 'd', nome: 'Clara', sobrenome: 'Rocha', restantes: 3 })]) });
    render(noQuery(<PacotesECobrancas />));
    fireEvent.click(await screen.findByRole('button', { name: 'Falar com o cliente: Clara Rocha' }));
    expect(await screen.findByText('Falar com Clara Rocha')).toBeInTheDocument();
    expect((screen.getByLabelText(/Mensagem pronta/) as HTMLTextAreaElement).value).toContain('ainda sobraram 3 sessões');
    expect(screen.queryByRole('button', { name: 'Vender o pacote agora' })).not.toBeInTheDocument();
  });

  it('"Registrar cobrança" abre as opções daquela sessão', async () => {
    banco({
      pacotes_e_cobrancas: lista([variados[4]]),
      cobranca_da_sessao: sessao({ cliente: 'Paula Nunes' }),
    });
    render(noQuery(<PacotesECobrancas />));
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar cobrança: Paula Nunes' }));
    expect(await screen.findByText('Como foi a cobrança?')).toBeInTheDocument();
    expect(chamadas('cobranca_da_sessao')[0][1]).toEqual({ p_agendamento: AG });
  });

  it('na visão da clínica mostra o profissional e a nota certa; no cartão do cliente que pediu, o aviso', async () => {
    banco({ pacotes_e_cobrancas: lista([aviso({ pediu_renovacao_em: '2026-12-22T15:00:00.000Z' })], true) });
    render(noQuery(<PacotesECobrancas />));
    expect(await screen.findByText('Você vê a clínica toda.')).toBeInTheDocument();
    expect(screen.getByText('Beatriz Lima')).toBeInTheDocument();
    expect(screen.getByText('O cliente pediu para renovar')).toBeInTheDocument();
  });

  it('sem nada para avisar, o bloco não aparece', async () => {
    banco({ pacotes_e_cobrancas: lista([]) });
    const { container } = render(noQuery(<PacotesECobrancas />));
    await waitFor(() => expect(h.rpc).toHaveBeenCalled());
    await esperarUmPouco();
    expect(container.querySelector('.animate-pulse')).toBeNull();
    expect(container.querySelector('section')).toBeNull();
  });

  it('se não carrega, mostra o erro e deixa tentar de novo', async () => {
    banco({ pacotes_e_cobrancas: new Error('falhou') });
    render(noQuery(<PacotesECobrancas />));
    expect(await screen.findByText(/Não consegui montar a lista de pacotes e cobranças/)).toBeInTheDocument();
    banco({ pacotes_e_cobrancas: lista([aviso({})]) });
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Marcos Teixeira')).toBeInTheDocument();
  });
});

describe('Meu pacote no app do cliente', () => {
  const pacote = (parte: Partial<PacoteDoCliente>): PacoteDoCliente => ({
    id: 'pac-1', total: 10, restantes: 2, valido_ate: '2027-03-30', vencido: false, profissional: 'Rodrigo Alves', ...parte,
  });

  it('acabando: mostra o saldo, a validade e o botão; ao tocar, avisa o profissional', async () => {
    banco({ meu_pacote: pacote({}), pedir_renovacao_pacote: { avisado: true } });
    render(noQuery(<MeuPacoteCard pacienteId={PACIENTE} />));
    expect(await screen.findByText('2 de 10 sessões restantes')).toBeInTheDocument();
    expect(screen.getByText('Acabando')).toBeInTheDocument();
    expect(screen.getByText('Vale até 30/03/2027. Com Rodrigo Alves.')).toBeInTheDocument();
    expect(screen.getByText('Isso só avisa o seu profissional. Nada é cobrado pelo app.')).toBeInTheDocument();
    expect(chamadas('pedir_renovacao_pacote')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Quero renovar' }));
    expect(await screen.findByText('Pronto! Seu profissional foi avisado.')).toBeInTheDocument();
    expect(chamadas('pedir_renovacao_pacote')[0][1]).toEqual({ p_paciente_id: PACIENTE });
    expect(screen.queryByRole('button', { name: 'Quero renovar' })).not.toBeInTheDocument();
  });

  it('pedido repetido em poucos dias: diz que já avisou', async () => {
    banco({ meu_pacote: pacote({ restantes: 1 }), pedir_renovacao_pacote: { avisado: false, motivo: 'ja_avisou' } });
    render(noQuery(<MeuPacoteCard pacienteId={PACIENTE} />));
    expect(await screen.findByText('Resta 1 sessão de 10')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Quero renovar' }));
    expect(await screen.findByText(/Você já avisou há pouco/)).toBeInTheDocument();
  });

  it('saldo folgado: sem alerta e sem botão de renovar', async () => {
    banco({ meu_pacote: pacote({ restantes: 7 }) });
    render(noQuery(<MeuPacoteCard pacienteId={PACIENTE} />));
    expect(await screen.findByText('7 de 10 sessões restantes')).toBeInTheDocument();
    expect(screen.queryByText('Acabando')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Quero renovar' })).not.toBeInTheDocument();
  });

  it('pacote vencido: mostra "Vencido" e a data de vencimento', async () => {
    banco({ meu_pacote: pacote({ restantes: 4, vencido: true, valido_ate: '2026-11-30' }) });
    render(noQuery(<MeuPacoteCard pacienteId={PACIENTE} />));
    expect(await screen.findByText('Vencido')).toBeInTheDocument();
    expect(screen.getByText('Venceu em 30/11/2026. Com Rodrigo Alves.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Quero renovar' })).toBeInTheDocument();
  });

  it('falha ao avisar: mostra o erro e deixa tentar de novo', async () => {
    banco({ meu_pacote: pacote({}), pedir_renovacao_pacote: new Error('falhou') });
    render(noQuery(<MeuPacoteCard pacienteId={PACIENTE} />));
    fireEvent.click(await screen.findByRole('button', { name: 'Quero renovar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não consegui avisar agora');
    expect(screen.getByRole('button', { name: 'Quero renovar' })).toBeEnabled();
  });

  it('sem pacote, não aparece nada', async () => {
    banco({ meu_pacote: null });
    const { container } = render(noQuery(<MeuPacoteCard pacienteId={PACIENTE} />));
    await waitFor(() => expect(h.rpc).toHaveBeenCalled());
    await esperarUmPouco();
    expect(container.querySelector('section')).toBeNull();
  });
});
