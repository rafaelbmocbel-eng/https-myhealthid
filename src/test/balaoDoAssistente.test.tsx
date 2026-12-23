import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({
  papel: 'profissional' as string | null,
  donoAtende: false,
  carregando: false,
  convites: [] as Array<{ mensagem: string; historico: Array<{ role: string; content: string }>; escopo?: string }>,
  voz: { isListening: false, isTranscribing: false, isSupported: true, liveText: '', liveIndisponivel: false },
  comecar: vi.fn(),
  parar: vi.fn(),
}));

vi.mock('@/hooks/useClinicaContext', () => ({ useClinicaContext: () => ({ papel: h.papel, loading: h.carregando, clinica: { dono_atende: h.donoAtende } }) }));
vi.mock('@/hooks/useSpeechToText', () => ({ useSpeechToText: () => ({ ...h.voz, startListening: h.comecar, stopListening: h.parar }) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: () => Promise.resolve({ data: null, error: null }),
    functions: {
      invoke: async (_nome: string, opcoes: { body: { mensagem: string; historico: Array<{ role: string; content: string }>; escopo?: string } }) => {
        h.convites.push(opcoes.body);
        return { data: { resposta: `Entendi: ${opcoes.body.mensagem}`, acoes: [] }, error: null };
      },
    },
  },
}));

import BalaoDoAssistente from '@/components/assistente/BalaoDoAssistente';
import { abrirBalao, balaoEscondidoNaRota, limparBalao } from '@/lib/clinica/balaoDoAssistente';
import { limparEscopoEscolhido } from '@/lib/clinica/escopoEscolhido';

function abrirTela(caminho = '/agenda') {
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={consultas}>
      <MemoryRouter initialEntries={[caminho]}><BalaoDoAssistente /></MemoryRouter>
    </QueryClientProvider>,
  );
}
const botao = () => screen.getByRole('button', { name: 'Abrir o assistente' });
const caixa = () => screen.getByRole('textbox', { name: 'O que você precisa?' }) as HTMLTextAreaElement;

beforeEach(() => {
  h.papel = 'profissional';
  h.donoAtende = false;
  h.carregando = false;
  h.convites = [];
  h.voz = { isListening: false, isTranscribing: false, isSupported: true, liveText: '', liveIndisponivel: false };
  h.comecar.mockReset();
  h.parar.mockReset();
  limparBalao();
  limparEscopoEscolhido();
});
afterEach(() => cleanup());

describe('tamanho do balão no celular', () => {
  it('é um pouco menor e fica mais rente à borda para não cobrir o canto da agenda (e volta ao tamanho cheio no computador)', () => {
    abrirTela('/agenda');
    const classes = botao().className;
    expect(classes).toMatch(/(^|\s)h-11(\s|$)/);
    expect(classes).toMatch(/(^|\s)w-11(\s|$)/);
    expect(classes).toMatch(/(^|\s)right-2(\s|$)/);
    expect(classes).toMatch(/md:right-6/);
    expect(classes).toMatch(/md:h-14/);
  });
});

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

  it('no celular o balão fica logo acima da barra de baixo, no canto onde ficava o antigo botão "+"', () => {
    abrirTela('/agenda');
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
    expect(screen.getByText(/termine com “por favor, faça isso”/)).toBeInTheDocument();
  });

  it('enquanto grava, ensina a frase que envia o pedido; sem o ao vivo, só o quadrado', () => {
    h.voz = { ...h.voz, isListening: true };
    abrirTela();
    fireEvent.click(botao());
    expect(screen.getByRole('status')).toHaveTextContent('termine com “por favor, faça isso”');
    cleanup();
    limparBalao();
    h.voz = { ...h.voz, isListening: true, liveIndisponivel: true };
    abrirTela();
    fireEvent.click(botao());
    expect(screen.getByRole('status')).toHaveTextContent('toque no quadrado para enviar');
    expect(screen.getByRole('status')).not.toHaveTextContent('por favor');
  });
});

describe('frase que envia o pedido falado', () => {
  it('ouvir "por favor, faça isso" no fim para a gravação, sem tocar em botão', () => {
    h.voz = { ...h.voz, isListening: true, liveText: 'Letícia Martins, segunda-feira, às quatro horas. Por favor, faça isso.' };
    abrirTela();
    fireEvent.click(botao());
    expect(h.parar).toHaveBeenCalledTimes(1);
  });

  it('a frase no meio do pedido não envia, nem o pedido ainda sem a frase', () => {
    h.voz = { ...h.voz, isListening: true, liveText: 'por favor faça isso e depois marcar a Maria na quarta' };
    abrirTela();
    fireEvent.click(botao());
    expect(h.parar).not.toHaveBeenCalled();
    cleanup();
    limparBalao();
    h.voz = { ...h.voz, isListening: true, liveText: 'marcar a Maria na quarta' };
    abrirTela();
    fireEvent.click(botao());
    expect(h.parar).not.toHaveBeenCalled();
  });

  it('só olha o que é falado enquanto grava', () => {
    h.voz = { ...h.voz, isListening: false, liveText: 'marcar a Maria, por favor faça isso' };
    abrirTela();
    fireEvent.click(botao());
    expect(h.parar).not.toHaveBeenCalled();
  });

  it('o pedido sai sem a frase', async () => {
    abrirTela();
    fireEvent.click(botao());
    fireEvent.click(screen.getByRole('button', { name: 'Falar o pedido' }));
    const aoTranscrever = h.comecar.mock.calls[0][0] as (texto: string) => void;
    await act(async () => { aoTranscrever('Letícia Saraiva Martins, próxima segunda às quatro horas, por favor, faça isso.'); });
    await waitFor(() => expect(h.convites).toHaveLength(1));
    expect(h.convites[0].mensagem).toBe('Letícia Saraiva Martins, próxima segunda às quatro horas');
  });

  it('só a frase, sem pedido: não envia nada e explica', async () => {
    abrirTela();
    fireEvent.click(botao());
    fireEvent.click(screen.getByRole('button', { name: 'Falar o pedido' }));
    const aoTranscrever = h.comecar.mock.calls[0][0] as (texto: string) => void;
    await act(async () => { aoTranscrever('Por favor, faça isso.'); });
    expect(h.convites).toHaveLength(0);
    expect(screen.getByText(/Não entendi o pedido/)).toBeInTheDocument();
  });
});

describe('administrador que também atende: escolhe a agenda', () => {
  beforeEach(() => {
    h.papel = 'dono';
    h.donoAtende = true;
  });

  it('abre na agenda própria e mostra as duas opções', () => {
    abrirTela();
    fireEvent.click(botao());
    expect(screen.getByRole('dialog', { name: 'Assistente da agenda' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Minha agenda' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Clínica toda' })).toHaveAttribute('aria-checked', 'false');
  });

  it('o pedido leva a agenda escolhida; trocar para a clínica começa conversa nova', async () => {
    abrirTela();
    fireEvent.click(botao());
    fireEvent.change(caixa(), { target: { value: 'marcar a Letícia' } });
    fireEvent.submit(caixa().closest('form') as HTMLFormElement);
    await waitFor(() => expect(h.convites).toHaveLength(1));
    expect(h.convites[0].escopo).toBe('proprio');
    expect(screen.getByText('Entendi: marcar a Letícia')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Clínica toda' }));
    expect(screen.getByRole('dialog', { name: 'Assistente da clínica' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Clínica toda' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByText('Entendi: marcar a Letícia')).toBeNull();

    fireEvent.change(caixa(), { target: { value: 'quem atende amanhã?' } });
    fireEvent.submit(caixa().closest('form') as HTMLFormElement);
    await waitFor(() => expect(h.convites).toHaveLength(2));
    expect(h.convites[1].escopo).toBe('clinica');
    expect(h.convites[1].historico).toEqual([]);
  });

  it('a escolha fica guardada para a próxima vez', () => {
    abrirTela();
    fireEvent.click(botao());
    fireEvent.click(screen.getByRole('radio', { name: 'Clínica toda' }));
    cleanup();
    abrirTela();
    expect(screen.getByRole('dialog', { name: 'Assistente da clínica' })).toBeInTheDocument();
  });

  it('administrador que não atende, recepção e profissional não escolhem nada e o pedido não leva escopo', async () => {
    for (const [papel, donoAtende] of [['dono', false], ['recepcao', false], ['profissional', false]] as const) {
      h.papel = papel;
      h.donoAtende = donoAtende;
      h.convites = [];
      limparBalao();
      abrirTela();
      fireEvent.click(botao());
      expect(screen.queryByRole('radiogroup')).toBeNull();
      fireEvent.change(caixa(), { target: { value: 'oi' } });
      fireEvent.submit(caixa().closest('form') as HTMLFormElement);
      await waitFor(() => expect(h.convites).toHaveLength(1));
      expect(h.convites[0]).not.toHaveProperty('escopo');
      cleanup();
    }
  });

  it('uma escolha antiga que a pessoa não tem mais é ignorada', () => {
    abrirTela();
    fireEvent.click(botao());
    fireEvent.click(screen.getByRole('radio', { name: 'Clínica toda' }));
    cleanup();
    h.papel = 'profissional';
    h.donoAtende = false;
    abrirTela();
    expect(screen.getByRole('dialog', { name: 'Assistente da agenda' })).toBeInTheDocument();
  });
});
