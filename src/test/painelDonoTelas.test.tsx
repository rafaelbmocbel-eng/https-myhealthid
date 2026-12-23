import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useQuery } from '@tanstack/react-query';

// Painel do dono: qual tela aparece em cada situação (login, 2ª etapa, sem acesso, painel) e a volta ao código quando os 30 minutos vencem.

const h = vi.hoisted(() => ({
  sessao: null as null | { access_token: string; user: { id: string } },
  estado: { dono: true, codigo_valido: false, segundos_restantes: 0 } as unknown,
  erroDoEstado: false,
  fatores: [] as { id: string; friendly_name: string; created_at: string }[],
  pendentes: 0,
  ouvintes: [] as Array<(evento: string, sessao: unknown) => void>,
  entrar: vi.fn(),
  sair: vi.fn(),
  verificar: vi.fn(),
  enroll: vi.fn(),
  unenroll: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: h.sessao } }),
      onAuthStateChange: (cb: (evento: string, sessao: unknown) => void) => {
        h.ouvintes.push(cb);
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
      signInWithPassword: (...a: unknown[]) => h.entrar(...a),
      signOut: (...a: unknown[]) => h.sair(...a),
      mfa: {
        listFactors: async () => ({ data: { all: h.fatores.map((f) => ({ ...f, status: 'verified' })), totp: h.fatores }, error: null }),
        challengeAndVerify: (...a: unknown[]) => h.verificar(...a),
        enroll: (...a: unknown[]) => h.enroll(...a),
        unenroll: (...a: unknown[]) => h.unenroll(...a),
      },
    },
    rpc: (...a: unknown[]) => h.rpc(...a),
  },
}));
vi.mock('@/hooks/useAdminPagamentosPlano', () => ({ useAdminPagamentosPendentes: () => h.pendentes }));
vi.mock('@/pages/Admin', () => ({
  default: function AdminFalso({ aba, aoAbrirPagamentos }: { aba: string; aoAbrirPagamentos?: () => void }) {
    const consulta = useQuery({
      queryKey: ['consulta-do-painel'],
      enabled: false,
      queryFn: async () => {
        throw new Error('so_o_administrador_do_sistema');
      },
    });
    return (
      <div data-testid="admin">
        aba:{aba}
        <button type="button" onClick={aoAbrirPagamentos}>abrir-pagamento</button>
        <button type="button" onClick={() => void consulta.refetch()}>pedir-dados</button>
      </div>
    );
  },
}));

import AppAdmin from '@/AppAdmin';

const SESSAO = { access_token: 'token-1', user: { id: 'u-dono' } };
const CELULAR = { id: 'f1', friendly_name: 'Celular de teste', created_at: '2026-12-01T10:00:00Z' };

function avisarMudancaDeLogin(sessao: unknown) {
  h.sessao = sessao as typeof h.sessao;
  h.ouvintes.forEach((cb) => cb('SIGNED_IN', sessao));
}

beforeEach(() => {
  h.sessao = null;
  h.estado = { dono: true, codigo_valido: false, segundos_restantes: 0 };
  h.erroDoEstado = false;
  h.fatores = [];
  h.pendentes = 0;
  h.ouvintes = [];
  h.entrar.mockReset().mockResolvedValue({ data: {}, error: null });
  h.sair.mockReset().mockImplementation(async () => {
    h.sessao = null;
    h.ouvintes.forEach((cb) => cb('SIGNED_OUT', null));
    return { error: null };
  });
  h.verificar.mockReset().mockResolvedValue({ data: {}, error: null });
  h.enroll.mockReset().mockResolvedValue({ data: { id: 'novo', totp: { qr_code: 'data:image/svg+xml;utf-8,<svg/>', secret: 'J5KQ7M2DXW4TB9RA' } }, error: null });
  h.unenroll.mockReset().mockResolvedValue({ data: {}, error: null });
  h.rpc.mockReset().mockImplementation(async (nome: string) => {
    if (nome !== 'painel_estado') return { data: null, error: { message: 'função inesperada' } };
    return h.erroDoEstado ? { data: null, error: { message: 'sem rede' } } : { data: h.estado, error: null };
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('as telas do painel do dono', () => {
  it('sem login: pede e-mail e senha (etapa 1 de 2), e só o botão com os dois campos preenchidos funciona', async () => {
    render(<AppAdmin />);
    expect(await screen.findByRole('heading', { name: 'Entrar no painel' })).toBeTruthy();
    expect(screen.getByText('Etapa 1 de 2')).toBeTruthy();
    const botao = screen.getByRole('button', { name: 'Continuar' }) as HTMLButtonElement;
    expect(botao.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'dono@teste.invalid' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'segredo' } });
    expect(botao.disabled).toBe(false);
  });

  it('senha errada: mensagem simples, que não diz se o e-mail existe', async () => {
    h.entrar.mockResolvedValue({ data: {}, error: { message: 'Invalid login credentials', status: 400 } });
    render(<AppAdmin />);
    await screen.findByRole('heading', { name: 'Entrar no painel' });
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'alguem@teste.invalid' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'errada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('E-mail ou senha incorretos.')).toBeTruthy();
    expect(h.entrar).toHaveBeenCalledWith({ email: 'alguem@teste.invalid', password: 'errada' });
  });

  it('conta que não é a do dono: "Esta conta não tem acesso", e sair só encerra este navegador', async () => {
    h.sessao = SESSAO;
    h.estado = { dono: false };
    render(<AppAdmin />);
    expect(await screen.findByRole('heading', { name: 'Esta conta não tem acesso' })).toBeTruthy();
    expect(screen.queryByTestId('admin')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Sair desta conta' }));
    await waitFor(() => expect(h.sair).toHaveBeenCalledWith({ scope: 'local' }));
    expect(await screen.findByRole('heading', { name: 'Entrar no painel' })).toBeTruthy();
  });

  it('dono sem nenhum celular: cadastra o primeiro (desenho e chave), com o aviso do segundo celular', async () => {
    h.sessao = SESSAO;
    render(<AppAdmin />);
    expect(await screen.findByRole('heading', { name: 'Cadastre o seu celular' })).toBeTruthy();
    expect(await screen.findByAltText(/Desenho para o app autenticador/)).toBeTruthy();
    expect(screen.getByText('J5KQ 7M2D XW4T B9RA')).toBeTruthy();
    expect(screen.getByText(/Cadastre também um segundo celular/)).toBeTruthy();
    expect(h.enroll).toHaveBeenCalledTimes(1);
  });

  it('dono com celular: pede o código (etapa 2 de 2) e mostra o aviso dos 30 minutos', async () => {
    h.sessao = SESSAO;
    h.fatores = [CELULAR];
    render(<AppAdmin />);
    expect(await screen.findByRole('heading', { name: 'Código do celular' })).toBeTruthy();
    expect(screen.getByText('Etapa 2 de 2')).toBeTruthy();
    expect(screen.getByText(/a cada 30 minutos/)).toBeTruthy();
    expect(screen.queryByTestId('admin')).toBeNull();
  });

  it('código errado fica na mesma tela com mensagem; código certo abre o painel', async () => {
    h.sessao = SESSAO;
    h.fatores = [CELULAR];
    render(<AppAdmin />);
    await screen.findByRole('heading', { name: 'Código do celular' });
    h.verificar.mockResolvedValueOnce({ data: null, error: { message: 'Invalid TOTP code entered', status: 422 } });
    fireEvent.change(screen.getByLabelText('Código de 6 números'), { target: { value: '111111' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar no painel' }));
    expect(await screen.findByText(/Código incorreto ou vencido/)).toBeTruthy();
    expect(screen.queryByTestId('admin')).toBeNull();

    h.estado = { dono: true, codigo_valido: true, segundos_restantes: 1800 };
    fireEvent.change(screen.getByLabelText('Código de 6 números'), { target: { value: '222222' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar no painel' }));
    expect(await screen.findByText(/Duas etapas ativas/)).toBeTruthy();
    expect(h.verificar).toHaveBeenLastCalledWith({ factorId: 'f1', code: '222222' });
    expect(await screen.findByTestId('admin')).toBeTruthy();
  });

  it('o painel só abre se o BANCO disser que o código vale: código aceito mas banco ainda recusando volta ao código', async () => {
    h.sessao = SESSAO;
    h.fatores = [CELULAR];
    render(<AppAdmin />);
    await screen.findByRole('heading', { name: 'Código do celular' });
    fireEvent.change(screen.getByLabelText('Código de 6 números'), { target: { value: '222222' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar no painel' }));
    await waitFor(() => expect(h.verificar).toHaveBeenCalled());
    expect(await screen.findByRole('heading', { name: 'Código do celular' })).toBeTruthy();
    expect(screen.queryByTestId('admin')).toBeNull();
  });

  it('"Perdi o celular" explica os dois casos e volta para o código', async () => {
    h.sessao = SESSAO;
    h.fatores = [CELULAR];
    render(<AppAdmin />);
    await screen.findByRole('heading', { name: 'Código do celular' });
    fireEvent.click(screen.getByRole('button', { name: 'Perdi o celular' }));
    expect(await screen.findByText('Tenho o segundo celular cadastrado')).toBeTruthy();
    expect(screen.getByText('Não tenho o segundo celular')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para o código' }));
    expect(await screen.findByRole('heading', { name: 'Código do celular' })).toBeTruthy();
  });

  it('sem resposta do banco (rede): o painel fica fechado e oferece "Tentar de novo"', async () => {
    h.sessao = SESSAO;
    h.erroDoEstado = true;
    render(<AppAdmin />);
    expect(await screen.findByRole('heading', { name: 'Não consegui conferir a conta' })).toBeTruthy();
    expect(screen.queryByTestId('admin')).toBeNull();
    h.erroDoEstado = false;
    h.estado = { dono: true, codigo_valido: true, segundos_restantes: 900 };
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText(/Duas etapas ativas/)).toBeTruthy();
  });
});

describe('dentro do painel', () => {
  beforeEach(() => {
    h.sessao = SESSAO;
    h.fatores = [CELULAR];
    h.estado = { dono: true, codigo_valido: true, segundos_restantes: 1500 };
  });

  it('mostra as 5 abas, o tempo que resta e o número de pagamentos a confirmar', async () => {
    h.pendentes = 2;
    render(<AppAdmin />);
    expect(await screen.findByText(/Duas etapas ativas · fecha em 25 min/)).toBeTruthy();
    expect(screen.getAllByRole('tab').map((a) => a.textContent)).toEqual([
      'Visão geral', 'Receitas e vencimentos', 'Pagamentos a confirmar2', 'Profissionais', 'Segurança',
    ]);
    expect(screen.getByLabelText('2 aguardando')).toBeTruthy();
  });

  it('cada aba pede só a sua parte; "Abrir pagamento" nas receitas leva para a aba de pagamentos', async () => {
    render(<AppAdmin />);
    expect((await screen.findByTestId('admin')).textContent).toContain('aba:visao-geral');
    fireEvent.click(screen.getByRole('tab', { name: 'Profissionais' }));
    expect((await screen.findByTestId('admin')).textContent).toContain('aba:profissionais');
    fireEvent.click(screen.getByRole('tab', { name: 'Receitas e vencimentos' }));
    await waitFor(() => expect(screen.getByTestId('admin').textContent).toContain('aba:receitas'));
    fireEvent.click(screen.getByRole('button', { name: 'abrir-pagamento' }));
    await waitFor(() => expect(screen.getByTestId('admin').textContent).toContain('aba:pagamentos'));
    expect(screen.getByRole('tab', { name: /Pagamentos a confirmar/ }).getAttribute('aria-selected')).toBe('true');
  });

  it('Segurança lista os celulares e não deixa remover o único', async () => {
    render(<AppAdmin />);
    await screen.findByTestId('admin');
    fireEvent.click(screen.getByRole('tab', { name: 'Segurança' }));
    expect(await screen.findByText('Segurança do painel')).toBeTruthy();
    expect(await screen.findByText('Celular principal')).toBeTruthy();
    expect(screen.getByText(/1 celular cadastrado\. Cadastre um segundo/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Remover' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Adicionar celular' })).toBeTruthy();
  });

  it('Sair encerra só este navegador e volta para a entrada', async () => {
    render(<AppAdmin />);
    await screen.findByTestId('admin');
    fireEvent.click(screen.getByRole('button', { name: /Sair/ }));
    await waitFor(() => expect(h.sair).toHaveBeenCalledWith({ scope: 'local' }));
    expect(await screen.findByRole('heading', { name: 'Entrar no painel' })).toBeTruthy();
    expect(screen.queryByTestId('admin')).toBeNull();
  });

  it('passados os 30 minutos, o painel fecha sozinho e volta a pedir o código', async () => {
    h.estado = { dono: true, codigo_valido: true, segundos_restantes: 5 };
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    render(<AppAdmin />);
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(screen.getByTestId('admin')).toBeTruthy();
    h.estado = { dono: true, codigo_valido: false, segundos_restantes: 0 };
    await act(async () => { await vi.advanceTimersByTimeAsync(6_000); });
    expect(screen.getByRole('heading', { name: 'Código do celular' })).toBeTruthy();
    expect(screen.queryByTestId('admin')).toBeNull();
  });

  it('ao voltar para a aba depois de um tempo, o painel confere de novo e fecha se o código venceu', async () => {
    render(<AppAdmin />);
    await screen.findByTestId('admin');
    h.estado = { dono: true, codigo_valido: false, segundos_restantes: 0 };
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(await screen.findByRole('heading', { name: 'Código do celular' })).toBeTruthy();
    expect(screen.queryByTestId('admin')).toBeNull();
  });

  it('se o servidor recusar um pedido do painel, a tela pergunta ao banco e volta ao código sem esperar o relógio', async () => {
    render(<AppAdmin />);
    await screen.findByTestId('admin');
    h.estado = { dono: true, codigo_valido: false, segundos_restantes: 0 };
    fireEvent.click(screen.getByRole('button', { name: 'pedir-dados' }));
    expect(await screen.findByRole('heading', { name: 'Código do celular' })).toBeTruthy();
    expect(screen.queryByTestId('admin')).toBeNull();
  });
});
