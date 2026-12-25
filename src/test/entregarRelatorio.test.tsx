import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';

// Entrega do relatório de evolução: o PDF é montado na tela e vai anexado no WhatsApp do cliente.
// Banco, armazenamento e WhatsApp são falsos; aqui se confere o que a tela pede a cada um.

const h = vi.hoisted(() => ({
  rpc: vi.fn(),
  invoke: vi.fn(),
  consultas: [] as Array<[string, string, string]>,
  cliente: vi.fn(),
  evolucoes: vi.fn(),
  subir: vi.fn(),
  gerar: vi.fn(),
  baixar: vi.fn(),
  sucesso: vi.fn(),
  erro: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (nome: string, args?: Record<string, unknown>) => h.rpc(nome, args),
    functions: { invoke: (nome: string, opcoes: unknown) => h.invoke(nome, opcoes) },
    from: (tabela: string) => ({
      select: () => ({
        eq: (coluna: string, valor: string) => {
          h.consultas.push([tabela, coluna, valor]);
          if (tabela === 'pacientes') return { maybeSingle: () => Promise.resolve(h.cliente()) };
          return { order: () => Promise.resolve(h.evolucoes()) };
        },
      }),
    }),
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
vi.mock('sonner', () => ({ toast: { success: (...a: unknown[]) => h.sucesso(...a), error: (...a: unknown[]) => h.erro(...a) } }));
vi.mock('@/lib/documentosEnviados', () => ({
  PRAZO_LINK_DOCUMENTO_SEGUNDOS: 60,
  subirEGerarLink: (...a: unknown[]) => h.subir(...a),
}));
vi.mock('@/lib/pdf/entrega', () => ({ baixarBlob: (...a: unknown[]) => h.baixar(...a) }));
vi.mock('@/utils/pdfEvolucaoGenerator', () => ({ gerarArquivoPDFEvolucao: (...a: unknown[]) => h.gerar(...a) }));
vi.mock('@/utils/pdfBranding', () => ({ carregarBrandingClinica: () => Promise.resolve({ clinicaNome: 'Clínica Exemplo' }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

import EntregarRelatorio, { type AlvoDoRelatorio } from '@/components/cartao/EntregarRelatorio';

const PACIENTE = '30000000-0000-4000-8000-000000000001';
const ALVO: AlvoDoRelatorio = {
  pacienteId: PACIENTE,
  nomeDoCliente: 'Helena Prado',
  profissionalNome: 'Rodrigo Alves',
  tituloDoRelatorio: 'Relatório de evolução de dezembro',
  reenvio: false,
};
const MENSAGEM = 'Oi, Helena! 💙 O seu relatório de evolução de dezembro está pronto. Segue em PDF.';

const avaliacao = (numero: number, data: string) => ({ id: `e${numero}`, paciente_id: PACIENTE, numero_avaliacao: numero, data_registro: data, id_final: 50 + numero });
const TRES = [avaliacao(1, '2026-10-01T15:00:00Z'), avaliacao(2, '2026-11-05T15:00:00Z'), avaliacao(3, '2026-12-10T15:00:00Z')];

function noQuery(filhos: ReactNode) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={cliente}>
      <MemoryRouter>{filhos}</MemoryRouter>
    </QueryClientProvider>
  );
}

function abrir(alvo: AlvoDoRelatorio = ALVO) {
  const aoFechar = vi.fn();
  render(noQuery(<EntregarRelatorio alvo={alvo} aoFechar={aoFechar} />));
  return { aoFechar };
}

const botao = (nome: string | RegExp) => screen.findByRole('button', { name: nome });

beforeEach(() => {
  vi.clearAllMocks();
  h.consultas.length = 0;
  h.cliente.mockReturnValue({ data: { telefone: '(11) 91234-5678' }, error: null });
  h.evolucoes.mockReturnValue({ data: TRES, error: null });
  h.rpc.mockResolvedValue({ data: { entregue: true, mes: '2026-12-01' }, error: null });
  h.invoke.mockResolvedValue({ data: { success: true }, error: null });
  h.subir.mockResolvedValue('https://arquivos.exemplo.invalid/relatorio.pdf');
  h.gerar.mockResolvedValue({ blob: new Blob(['%PDF'], { type: 'application/pdf' }), nome: 'Evolucao_HELENA_PRADO.pdf' });
});

describe('janela "Entregar relatório"', () => {
  it('monta o PDF com as avaliações do cliente e mostra o resumo', async () => {
    abrir();
    expect(screen.getByRole('heading', { name: 'Entregar o relatório de evolução de dezembro' })).toBeInTheDocument();
    expect(await screen.findByText('3 avaliações do MyID · 01/10/2026 a 10/12/2026')).toBeInTheDocument();

    expect(h.consultas).toContainEqual(['pacientes', 'id', PACIENTE]);
    expect(h.consultas).toContainEqual(['evolucao_paciente', 'paciente_id', PACIENTE]);
    expect(h.gerar).toHaveBeenCalledTimes(1);
    expect(h.gerar.mock.calls[0][0]).toMatchObject({ pacienteNome: 'Helena Prado', terapeutaNome: 'Rodrigo Alves', clinicaNome: 'Clínica Exemplo' });
    expect(h.gerar.mock.calls[0][0].evolucoes).toHaveLength(3);
    expect(h.invoke).not.toHaveBeenCalled();
  });

  it('a mensagem vem pronta, sem dado de saúde, e o WhatsApp vem do cadastro', async () => {
    abrir();
    expect(await screen.findByLabelText('Mensagem')).toHaveValue(MENSAGEM);
    expect(screen.getByLabelText('WhatsApp do cliente')).toHaveValue('(11) 91234-5678');
    expect(screen.getByText('Você pode editar o texto. Sem dados de saúde na mensagem.')).toBeInTheDocument();
  });

  it('Entregar no WhatsApp: sobe o PDF, manda como documento, marca no cartão e fecha', async () => {
    const { aoFechar } = abrir();
    fireEvent.click(await botao('Entregar no WhatsApp'));

    await waitFor(() => expect(h.invoke).toHaveBeenCalledTimes(1));
    expect(h.subir.mock.calls[0][0]).toMatch(/^user-1\/pdfs\/\d+_Relatorio_de_evolucao_de_dezembro\.pdf$/);
    expect(h.subir.mock.calls[0][2]).toEqual({ contentType: 'application/pdf', prazoSegundos: 60 });
    expect(h.invoke).toHaveBeenCalledWith('send-whatsapp', {
      body: {
        phone: '5511912345678', mediaUrl: 'https://arquivos.exemplo.invalid/relatorio.pdf', mediaType: 'document',
        fileName: 'Relatorio_de_evolucao_de_dezembro.pdf', caption: MENSAGEM,
      },
    });
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('marcar_beneficio_entregue', { p_paciente_id: PACIENTE, p_beneficio: 'relatorio' }));
    await waitFor(() => expect(aoFechar).toHaveBeenCalledTimes(1));
    expect(h.sucesso.mock.calls[0][0]).toBe('Relatório enviado para o WhatsApp de Helena e marcado como entregue. Confira na conversa se chegou.');
  });

  it('o texto editado é o que vai como legenda do PDF', async () => {
    abrir();
    fireEvent.change(await screen.findByLabelText('Mensagem'), { target: { value: 'Oi, Helena! Segue o seu relatório.' } });
    fireEvent.click(await botao('Entregar no WhatsApp'));
    await waitFor(() => expect(h.invoke).toHaveBeenCalledTimes(1));
    expect(h.invoke.mock.calls[0][1].body.caption).toBe('Oi, Helena! Segue o seu relatório.');
  });

  it('sem WhatsApp no cadastro: pede o número e não envia nada', async () => {
    h.cliente.mockReturnValue({ data: { telefone: null }, error: null });
    abrir();
    expect(await screen.findByLabelText('WhatsApp do cliente')).toHaveValue('');
    fireEvent.click(await botao('Entregar no WhatsApp'));
    expect(h.erro).toHaveBeenCalledWith('Informe o WhatsApp do cliente com DDD.');
    expect(h.subir).not.toHaveBeenCalled();
    expect(h.invoke).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it('o número digitado na hora vale no lugar do cadastro', async () => {
    h.cliente.mockReturnValue({ data: { telefone: null }, error: null });
    abrir();
    fireEvent.change(await screen.findByLabelText('WhatsApp do cliente'), { target: { value: '21 98888-7777' } });
    fireEvent.click(await botao('Entregar no WhatsApp'));
    await waitFor(() => expect(h.invoke).toHaveBeenCalledTimes(1));
    expect(h.invoke.mock.calls[0][1].body.phone).toBe('5521988887777');
  });

  it('WhatsApp da clínica desligado: não marca nada e oferece abrir a conversa ou baixar o PDF', async () => {
    h.invoke.mockResolvedValue({
      data: null,
      error: { message: 'Edge Function returned a non-2xx status code', context: { json: () => Promise.resolve({ error: 'Credenciais Z-API do terapeuta não configuradas' }) } },
    });
    const { aoFechar } = abrir();
    fireEvent.click(await botao('Entregar no WhatsApp'));

    const aviso = await screen.findByRole('alert');
    expect(aviso).toHaveTextContent('O WhatsApp da clínica ainda não está ligado nas configurações.');
    expect(aviso).toHaveTextContent('Nada foi marcado no cartão.');
    expect(screen.queryByText(/Z-API/)).not.toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalled();
    expect(aoFechar).not.toHaveBeenCalled();

    fireEvent.click(within(aviso).getByRole('button', { name: 'Baixar o PDF' }));
    expect(h.baixar).toHaveBeenCalledTimes(1);
    expect(h.baixar.mock.calls[0][1]).toBe('Relatorio_de_evolucao_de_dezembro.pdf');
  });

  it('plano B: abre a conversa do cliente com a mensagem e o link do PDF, sem marcar o cartão', async () => {
    h.invoke.mockResolvedValue({ data: { error: 'Z-API Error [400]: x' }, error: null });
    const aba = { location: { href: '' }, close: vi.fn() };
    const abrirJanela = vi.spyOn(window, 'open').mockReturnValue(aba as unknown as Window);
    abrir();
    fireEvent.click(await botao('Entregar no WhatsApp'));
    const aviso = await screen.findByRole('alert');
    expect(aviso).toHaveTextContent('O WhatsApp não aceitou o envio agora.');

    fireEvent.click(within(aviso).getByRole('button', { name: 'Abrir no WhatsApp do cliente' }));
    await waitFor(() => expect(aba.location.href).toContain('https://wa.me/5511912345678?text='));
    const texto = decodeURIComponent(aba.location.href.split('?text=')[1]);
    expect(texto).toBe(`${MENSAGEM}\nhttps://arquivos.exemplo.invalid/relatorio.pdf`);
    expect(h.subir).toHaveBeenCalledTimes(1);
    expect(h.rpc).not.toHaveBeenCalled();
    abrirJanela.mockRestore();
  });

  it('o PDF foi, mas o servidor recusou a marcação: avisa, não repete o envio e deixa marcar à parte', async () => {
    h.rpc.mockResolvedValueOnce({ data: null, error: { message: 'falhou' } });
    const { aoFechar } = abrir();
    fireEvent.click(await botao('Entregar no WhatsApp'));
    await waitFor(() => expect(h.erro).toHaveBeenCalledTimes(1));
    expect(h.erro.mock.calls[0][0]).toBe('O PDF foi enviado, mas não consegui marcar como entregue. Toque em "Só marcar como entregue".');
    expect(aoFechar).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Entregar no WhatsApp' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Só marcar como entregue, sem enviar nada' }));
    await waitFor(() => expect(aoFechar).toHaveBeenCalledTimes(1));
    expect(h.invoke).toHaveBeenCalledTimes(1);
    expect(h.rpc).toHaveBeenCalledTimes(2);
  });

  it('desligar o envio: o botão vira "Marcar como entregue" e nada sai pelo WhatsApp', async () => {
    const { aoFechar } = abrir();
    fireEvent.click(await screen.findByRole('switch', { name: 'Enviar no WhatsApp do cliente' }));
    expect(screen.queryByLabelText('Mensagem')).not.toBeInTheDocument();
    expect(screen.getByText('Nada será enviado. O cartão só marca o relatório como entregue.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Marcar como entregue' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('marcar_beneficio_entregue', { p_paciente_id: PACIENTE, p_beneficio: 'relatorio' }));
    await waitFor(() => expect(aoFechar).toHaveBeenCalledTimes(1));
    expect(h.subir).not.toHaveBeenCalled();
    expect(h.invoke).not.toHaveBeenCalled();
    expect(h.sucesso.mock.calls[0][0]).toBe('Relatório de evolução de dezembro, de Helena Prado, marcado como entregue.');
  });

  it('o link "Só marcar como entregue" faz o mesmo sem desligar o envio', async () => {
    const { aoFechar } = abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Só marcar como entregue, sem enviar nada' }));
    await waitFor(() => expect(aoFechar).toHaveBeenCalledTimes(1));
    expect(h.invoke).not.toHaveBeenCalled();
  });

  it('uma só avaliação: avisa, trava a entrega e não monta PDF; só marcar continua possível', async () => {
    h.evolucoes.mockReturnValue({ data: TRES.slice(0, 1), error: null });
    const { aoFechar } = abrir();
    expect(await screen.findByRole('note')).toHaveTextContent(
      'Este cliente tem só 1 avaliação do MyID. O relatório mostra a evolução entre avaliações, então precisa de pelo menos 2.',
    );
    expect(screen.getByRole('button', { name: 'Entregar relatório' })).toBeDisabled();
    expect(h.gerar).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Só marcar como entregue' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('marcar_beneficio_entregue', { p_paciente_id: PACIENTE, p_beneficio: 'relatorio' }));
    await waitFor(() => expect(aoFechar).toHaveBeenCalledTimes(1));
    expect(h.invoke).not.toHaveBeenCalled();
  });

  it('nenhuma avaliação: o aviso diz isso', async () => {
    h.evolucoes.mockReturnValue({ data: [], error: null });
    abrir();
    expect(await screen.findByRole('note')).toHaveTextContent('Este cliente não tem avaliação do MyID.');
  });

  it('reenvio: manda de novo no WhatsApp sem mexer no registro do cartão', async () => {
    const { aoFechar } = abrir({ ...ALVO, reenvio: true });
    expect(screen.getByRole('heading', { name: 'Reenviar o relatório de evolução de dezembro' })).toBeInTheDocument();
    expect(await screen.findByText(/Como já foi entregue, o cartão não muda\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Só marcar como entregue, sem enviar nada' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Enviar de novo no WhatsApp' }));
    await waitFor(() => expect(h.invoke).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(aoFechar).toHaveBeenCalledTimes(1));
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.sucesso.mock.calls[0][0]).toBe('Relatório enviado de novo para o WhatsApp de Helena. Confira na conversa se chegou.');
  });

  it('não conseguiu ler as avaliações: avisa e deixa tentar de novo', async () => {
    h.evolucoes.mockReturnValueOnce({ data: null, error: { message: 'sem rede' } });
    abrir();
    expect(await screen.findByRole('alert')).toHaveTextContent('Não consegui montar o relatório agora.');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('3 avaliações do MyID · 01/10/2026 a 10/12/2026')).toBeInTheDocument();
  });

  it('Voltar fecha sem enviar nem marcar', async () => {
    const { aoFechar } = abrir();
    fireEvent.click(await botao('Voltar'));
    expect(aoFechar).toHaveBeenCalledTimes(1);
    expect(h.invoke).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });
});
