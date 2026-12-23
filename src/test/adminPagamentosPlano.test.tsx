import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// Administração › Pagamentos a confirmar: conferir o Pix, ativar, recusar com motivo e configurar a chave Pix.

const h = vi.hoisted(() => ({
  fila: [] as Array<Record<string, unknown>>,
  pix: null as unknown,
  rpc: vi.fn(),
  assinar: vi.fn(),
  toast: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (nome: string, args?: Record<string, unknown>) => h.rpc(nome, args),
    storage: { from: (balde: string) => ({ createSignedUrl: (...args: unknown[]) => h.assinar(balde, ...args) }) },
  },
}));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));

import PagamentosPlanoCard from '@/components/admin/PagamentosPlanoCard';

const pedido = (parcial: Record<string, unknown>) => ({
  id: 'ped-1', nome: 'Helena Prado', email: 'helena@exemplo.invalid', plano_nome: 'Profissional', periodo: 'mensal', valor: 347,
  avisado_em: new Date().toISOString(), comprovante_path: 'user-1/arquivo.png', renovacao: false, ...parcial,
});

function montar() {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={cliente}>
      <PagamentosPlanoCard />
    </QueryClientProvider>,
  );
}

const linhas = () => screen.findAllByTestId('linha-pagamento-plano');

beforeEach(() => {
  h.fila = [
    pedido({}),
    pedido({ id: 'ped-2', nome: 'Rodrigo Alves', email: 'rodrigo@exemplo.invalid', plano_nome: 'Essencial', periodo: 'anual', valor: 1970, comprovante_path: null, renovacao: true,
      avisado_em: new Date(Date.now() - 86_400_000).toISOString() }),
  ];
  h.pix = null;
  h.toast.mockReset();
  h.assinar.mockReset().mockResolvedValue({ data: { signedUrl: 'https://exemplo.invalid/comprovante' }, error: null });
  h.rpc.mockReset().mockImplementation((nome: string) => {
    if (nome === 'admin_pagamentos_plano') return Promise.resolve({ data: h.fila, error: null });
    if (nome === 'admin_pix_config') return Promise.resolve({ data: h.pix, error: null });
    if (nome === 'admin_confirmar_pagamento_plano') return Promise.resolve({ data: '2027-01-23T15:00:00Z', error: null });
    return Promise.resolve({ data: null, error: null });
  });
});

describe('lista de pagamentos a confirmar', () => {
  it('mostra quem avisou, o plano, o valor, quando e se há comprovante', async () => {
    montar();
    const [primeira, segunda] = await linhas();
    expect(within(primeira).getByText('Helena Prado')).toBeTruthy();
    expect(within(primeira).getByText('Profissional · mensal')).toBeTruthy();
    expect(within(primeira).getByText(/R\$\s347,00/)).toBeTruthy();
    expect(within(primeira).getByText(/Avisou hoje às \d{2}:\d{2}/)).toBeTruthy();
    expect(within(primeira).getByRole('button', { name: /Ver comprovante/ })).toBeTruthy();
    expect(within(segunda).getByText('Rodrigo Alves')).toBeTruthy();
    expect(within(segunda).getByText('Essencial · anual')).toBeTruthy();
    expect(within(segunda).getByText(/R\$\s1\.970,00/)).toBeTruthy();
    expect(within(segunda).getByText(/Avisou ontem às \d{2}:\d{2}/)).toBeTruthy();
    expect(within(segunda).getByText('sem comprovante')).toBeTruthy();
    expect(within(segunda).getByText('Renovação')).toBeTruthy();
    expect(screen.getByLabelText('2 aguardando')).toBeTruthy();
  });

  it('sem pedidos: diz que não há nada esperando', async () => {
    h.fila = [];
    montar();
    expect(await screen.findByText('Nenhum pagamento aguardando confirmação.')).toBeTruthy();
    expect(screen.queryByLabelText(/aguardando$/)).toBeNull();
  });

  it('abre o comprovante por um link temporário', async () => {
    const abrir = vi.spyOn(window, 'open').mockReturnValue(null);
    montar();
    const [primeira] = await linhas();
    fireEvent.click(within(primeira).getByRole('button', { name: /Ver comprovante/ }));
    await waitFor(() => expect(abrir).toHaveBeenCalledWith('https://exemplo.invalid/comprovante', '_blank', 'noopener,noreferrer'));
    expect(h.assinar).toHaveBeenCalledWith('comprovantes-assinatura', 'user-1/arquivo.png', 300);
    abrir.mockRestore();
  });
});

describe('confirmar e ativar', () => {
  it('pergunta antes e só ativa depois do segundo toque', async () => {
    montar();
    const [primeira] = await linhas();
    fireEvent.click(within(primeira).getByRole('button', { name: 'Confirmar e ativar' }));
    const pergunta = await screen.findByRole('alertdialog');
    expect(within(pergunta).getByText('Você viu este Pix no extrato?')).toBeTruthy();
    expect(within(pergunta).getByText(/Helena Prado avisou o Pix de R\$\s347,00 \(Profissional, mensal\)/)).toBeTruthy();
    expect(h.rpc).not.toHaveBeenCalledWith('admin_confirmar_pagamento_plano', expect.anything());

    fireEvent.click(within(pergunta).getByRole('button', { name: 'Confirmar e ativar' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('admin_confirmar_pagamento_plano', { p_pedido_id: 'ped-1' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Plano ativado' })));
  });

  it('"Ainda não" fecha sem ativar nada', async () => {
    montar();
    const [primeira] = await linhas();
    fireEvent.click(within(primeira).getByRole('button', { name: 'Confirmar e ativar' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Ainda não' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(h.rpc).not.toHaveBeenCalledWith('admin_confirmar_pagamento_plano', expect.anything());
  });

  it('o anual fala em 12 meses na pergunta', async () => {
    montar();
    const [, segunda] = await linhas();
    fireEvent.click(within(segunda).getByRole('button', { name: 'Confirmar e ativar' }));
    expect(await screen.findByText(/ativa agora \(12 meses\)/)).toBeTruthy();
  });

  it('se o pedido já tinha sido decidido, mostra o erro em português', async () => {
    h.rpc.mockImplementation((nome: string) => {
      if (nome === 'admin_pagamentos_plano') return Promise.resolve({ data: h.fila, error: null });
      if (nome === 'admin_pix_config') return Promise.resolve({ data: h.pix, error: null });
      return Promise.resolve({ data: null, error: { message: 'pedido_ja_decidido' } });
    });
    montar();
    const [primeira] = await linhas();
    fireEvent.click(within(primeira).getByRole('button', { name: 'Confirmar e ativar' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Confirmar e ativar' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Não foi possível ativar', description: 'Esse pedido já foi decidido. Atualize a lista.', variant: 'destructive',
    })));
  });
});

describe('recusar', () => {
  it('exige o motivo e manda o texto sem espaços nas pontas', async () => {
    montar();
    const [primeira] = await linhas();
    fireEvent.click(within(primeira).getByRole('button', { name: 'Recusar' }));
    const dialogo = await screen.findByRole('dialog');
    const botao = within(dialogo).getByRole('button', { name: 'Recusar pagamento' }) as HTMLButtonElement;
    expect(botao.disabled).toBe(true);
    fireEvent.change(within(dialogo).getByLabelText('Motivo'), { target: { value: '   ' } });
    expect(botao.disabled).toBe(true);
    fireEvent.change(within(dialogo).getByLabelText('Motivo'), { target: { value: '  Não encontramos o Pix na conta.  ' } });
    expect(botao.disabled).toBe(false);
    fireEvent.click(botao);
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('admin_recusar_pagamento_plano', { p_pedido_id: 'ped-1', p_motivo: 'Não encontramos o Pix na conta.' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Pagamento recusado' })));
  });
});

describe('chave Pix da plataforma', () => {
  it('sem chave: avisa que ninguém consegue pagar e só salva com tudo preenchido', async () => {
    montar();
    const caixa = await screen.findByTestId('chave-pix-plataforma');
    expect(await within(caixa).findByText('Não configurada')).toBeTruthy();
    expect(within(caixa).getByText(/o profissional não consegue pagar por Pix/)).toBeTruthy();
    const salvar = within(caixa).getByRole('button', { name: 'Salvar chave Pix' }) as HTMLButtonElement;
    expect(salvar.disabled).toBe(true);

    fireEvent.change(within(caixa).getByLabelText('Chave Pix'), { target: { value: ' chave-de-teste-123 ' } });
    expect(salvar.disabled).toBe(true);
    fireEvent.change(within(caixa).getByLabelText('Nome do recebedor'), { target: { value: 'EMPRESA TESTE' } });
    expect(salvar.disabled).toBe(false);
    fireEvent.click(salvar);
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('admin_definir_pix', { p_chave: 'chave-de-teste-123', p_recebedor: 'EMPRESA TESTE', p_cidade: 'SAO PAULO' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Chave Pix salva' })));
  });

  it('nome do recebedor com mais de 25 letras não salva', async () => {
    montar();
    const caixa = await screen.findByTestId('chave-pix-plataforma');
    fireEvent.change(within(caixa).getByLabelText('Chave Pix'), { target: { value: 'x' } });
    fireEvent.change(within(caixa).getByLabelText('Nome do recebedor'), { target: { value: 'N'.repeat(26) } });
    expect((within(caixa).getByRole('button', { name: 'Salvar chave Pix' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('com chave: mostra "Configurada" e só deixa salvar quando algo muda', async () => {
    h.pix = { chave: 'chave-de-teste-123', recebedor: 'EMPRESA TESTE', cidade: 'SAO PAULO' };
    montar();
    const caixa = await screen.findByTestId('chave-pix-plataforma');
    expect(await within(caixa).findByText('Configurada')).toBeTruthy();
    expect((within(caixa).getByLabelText('Chave Pix') as HTMLInputElement).value).toBe('chave-de-teste-123');
    const salvar = within(caixa).getByRole('button', { name: 'Salvar chave Pix' }) as HTMLButtonElement;
    expect(salvar.disabled).toBe(true);
    fireEvent.change(within(caixa).getByLabelText('Cidade do recebedor'), { target: { value: 'RECIFE' } });
    expect(salvar.disabled).toBe(false);
  });
});
