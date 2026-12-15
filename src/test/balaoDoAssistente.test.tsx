import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({
  papel: 'profissional' as string | null,
  carregando: false,
  convites: [] as Array<{ mensagem: string; historico: Array<{ role: string; content: string }> }>,
  voz: { isListening: false, isTranscribing: false, isSupported: true, liveText: '', liveIndisponivel: false },
  comecar: vi.fn(),
  parar: vi.fn(),
}));

vi.mock('@/hooks/useClinicaContext', () => ({ useClinicaContext: () => ({ papel: h.papel, loading: h.carregando }) }));
vi.mock('@/hooks/useSpeechToText', () => ({ useSpeechToText: () => ({ ...h.voz, startListening: h.comecar, stopListening: h.parar }) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: () => Promise.resolve({ data: null, error: null }),
    functions: {
      invoke: async (_nome: string, opcoes: { body: { mensagem: string; historico: Array<{ role: string; content: string }> } }) => {
        h.convites.push(opcoes.body);
        return { data: { resposta: `Entendi: ${opcoes.body.mensagem}`, acoes: [] }, error: null };
      },
    },
  },
}));

import BalaoDoAssistente from '@/components/assistente/BalaoDoAssistente';
import { abrirBalao, balaoEscondidoNaRota, limparBalao } from '@/lib/clinica/balaoDoAssistente';

function abrirTela(caminho = '/agenda', acimaDoFab = false) {
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={consultas}>
      <MemoryRouter initialEntries={[caminho]}><BalaoDoAssistente acimaDoFab={acimaDoFab} /></MemoryRouter>
    </QueryClientProvider>,
  );
}
const botao = () => screen.getByRole('button', { name: 'Abrir o assistente' });
const caixa = () => screen.getByRole('textbox', { name: 'O que você precisa?' }) as HTMLTextAreaElement;

beforeEach(() => {
  h.papel = 'profissional';
  h.carregando = false;
  h.convites = [];
  h.voz = { isListening: false, isTranscribing: false, isSupported: true, liveText: '', liveIndisponivel: false };
  h.comecar.mockReset();
  h.parar.mockReset();
  limparBalao();
});
afterEach(() => cleanup());

describe('onde o balão aparece', () => {
  it.each([
    ['/agenda', false], ['/hoje', false], ['/clinica', false], ['/agenda-clinica', false],
    ['/crm', true], ['/pacientes', true], ['/pacientes/123/prontuario', true], ['/configuracoes', true], ['/configuracoes/layout', true],
    ['/assistente', true], ['/assistente-clinica', true],
  ])('%s: escondido = %s', (caminho, escondido) => {
    expect(balaoEscondidoNaRota(caminho)).toBe(escondido);
  });

  it('o balão fecha-e-aparece na Agenda, e não aparece na tela cheia do assistente nem no CRM', () => {
    abrirTela('/agenda');
    expect(botao()).toBeInTheDocument();
    cleanup();
    abrirTela('/assistente');
    expect(screen.queryByRole('button', { name: 'Abrir o assistente' })).toBeNull();
    cleanup();
    abrirTela('/crm');
    expect(screen.queryByRole('button', { name: 'Abrir o assistente' })).toBeNull();
  });

  it('no celular o balão sobe para ficar acima do botão "+", e sem ele fica no lugar dele', () => {
    abrirTela('/agenda', true);
    expect(botao().style.getPropertyValue('--balao-embaixo')).toContain('144px');
    cleanup();
    abrirTela('/agenda', false);
    expect(botao().style.getPropertyValue('--balao-embaixo')).toContain('76px');
  });
});

describe('painel do balão', () => {
  it('abre com o título do profissional e leva o cursor para a caixa de texto', async () => {
    abrirTela();
    fireEvent.click(botao());
    expect(screen.getByRole('dialog', { name: 'Assistente da agenda' })).toBeInTheDocument();
    await waitFor(() => expect(caixa()).toHaveFocus());
    expect(screen.queryByRole('button', { name: 'Abrir o assistente' })).toBeNull();
  });

  it('administrador e recepção abrem o assistente da clínica', () => {
    for (const papel of ['dono', 'recepcao']) {
      h.papel = papel;
      limparBalao();
      const { unmount } = abrirTela();
      fireEvent.click(botao());
      expect(screen.getByRole('dialog', { name: 'Assistente da clínica' })).toBeInTheDocument();
      unmount();
    }
  });

  it('enquanto carrega o papel mostra só o carregando', () => {
    h.carregando = true;
    abrirTela();
    fireEvent.click(botao());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('Esc e o X fecham, e o foco volta para o botão', async () => {
    abrirTela();
    fireEvent.click(botao());
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(botao()).toHaveFocus());
    fireEvent.click(botao());
    fireEvent.click(screen.getByRole('button', { name: 'Fechar o assistente' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('pedido por texto vai para o servidor e a resposta aparece no balão', async () => {
    abrirTela();
    fireEvent.click(botao());
    fireEvent.change(caixa(), { target: { value: 'Quem eu atendo amanhã?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar pedido' }));
    await waitFor(() => expect(screen.getByText('Entendi: Quem eu atendo amanhã?')).toBeInTheDocument());
    expect(h.convites).toEqual([{ mensagem: 'Quem eu atendo amanhã?', historico: [] }]);
  });

  it('a conversa continua quando a pessoa troca de página (o balão é montado de novo) e o painel segue aberto', async () => {
    const { unmount } = abrirTela('/agenda');
    fireEvent.click(botao());
    fireEvent.change(caixa(), { target: { value: 'Horários livres desta semana' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar pedido' }));
    await waitFor(() => expect(screen.getByText('Entendi: Horários livres desta semana')).toBeInTheDocument());
    unmount();
    abrirTela('/hoje');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Entendi: Horários livres desta semana')).toBeInTheDocument();
    fireEvent.change(caixa(), { target: { value: 'e na quinta?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar pedido' }));
    await waitFor(() => expect(h.convites).toHaveLength(2));
    expect(h.convites[1].historico).toEqual([
      { role: 'user', content: 'Horários livres desta semana' },
      { role: 'assistant', content: 'Entendi: Horários livres desta semana' },
    ]);
  });

  it('"Conversa nova" limpa só a conversa, e só aparece depois da primeira mensagem', async () => {
    abrirTela();
    fireEvent.click(botao());
    expect(screen.queryByRole('button', { name: 'Começar uma conversa nova' })).toBeNull();
    fireEvent.change(caixa(), { target: { value: 'oi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar pedido' }));
    await waitFor(() => expect(screen.getByText('Entendi: oi')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Começar uma conversa nova' }));
    expect(screen.queryByText('Entendi: oi')).toBeNull();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('o link de tela cheia leva ao assistente e fecha o balão', () => {
    abrirTela();
    fireEvent.click(botao());
    const link = screen.getByRole('link', { name: 'Abrir o assistente em tela cheia' });
    expect(link).toHaveAttribute('href', '/assistente');
    fireEvent.click(link);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('um balão deixado aberto não aparece onde ele fica escondido', () => {
    abrirBalao(true);
    abrirTela('/crm');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('pedido por voz', () => {
  it('toca no microfone, a gravação começa e o texto falado vai como pedido', async () => {
    abrirTela();
    fireEvent.click(botao());
    fireEvent.click(screen.getByRole('button', { name: 'Falar o pedido' }));
    expect(h.comecar).toHaveBeenCalledTimes(1);
    const aoTranscrever = h.comecar.mock.calls[0][0] as (texto: string) => void;
    await act(async () => { aoTranscrever('cancelar a consulta da Maria amanhã às 9'); });
    await waitFor(() => expect(screen.getByText('Entendi: cancelar a consulta da Maria amanhã às 9')).toBeInTheDocument());
    expect(h.convites[0].mensagem).toBe('cancelar a consulta da Maria amanhã às 9');
  });

  it('enquanto grava, o botão vira "parar e enviar", a caixa fica travada e aparece o que já foi ouvido', () => {
    h.voz = { ...h.voz, isListening: true, liveText: 'marcar a Maria na quarta' };
    abrirTela();
    fireEvent.click(botao());
    expect(screen.getByRole('status')).toHaveTextContent('Estou ouvindo');
    expect(screen.getByRole('status')).toHaveTextContent('marcar a Maria na quarta');
    expect(caixa()).toBeDisabled();
    const parar = screen.getByRole('button', { name: 'Parar e enviar o que eu falei' });
    expect(parar).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(parar);
    expect(h.parar).toHaveBeenCalledTimes(1);
    expect(h.comecar).not.toHaveBeenCalled();
  });

  it('depois de parar, avisa que está transcrevendo e não deixa gravar de novo', () => {
    h.voz = { ...h.voz, isTranscribing: true };
    abrirTela();
    fireEvent.click(botao());
    expect(screen.getByRole('status')).toHaveTextContent('Transcrevendo');
    expect(screen.getByRole('button', { name: 'Falar o pedido' })).toBeDisabled();
  });

  it('sem suporte a gravação o microfone não aparece, e o texto continua funcionando', () => {
    h.voz = { ...h.voz, isSupported: false };
    abrirTela();
    fireEvent.click(botao());
    expect(screen.queryByRole('button', { name: 'Falar o pedido' })).toBeNull();
    expect(screen.queryByText(/Prefere falar/)).toBeNull();
    expect(caixa()).toBeEnabled();
  });

  it('com suporte, a introdução ensina a falar', () => {
    abrirTela();
    fireEvent.click(botao());
    expect(screen.getByText(/Prefere falar\? Toque no microfone/)).toBeInTheDocument();
  });
});
