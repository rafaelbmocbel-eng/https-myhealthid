import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// Administração › Receitas e vencimentos: só leitura. Quanto entrou, quem vence e quem está na carência.

const h = vi.hoisted(() => ({
  vencimentos: [] as Array<Record<string, unknown>>,
  pagamentos: [] as Array<Record<string, unknown>>,
  falhar: false,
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

import ReceitasVencimentosCard from '@/components/admin/ReceitasVencimentosCard';

// Hoje, nos testes: 23/12/2026 ao meio-dia em Brasília.
const AGORA = new Date('2026-12-23T15:00:00Z');
const DIA = 86_400_000;
const emDias = (n: number) => new Date(AGORA.getTime() + n * DIA).toISOString();

const vencimento = (parcial: Record<string, unknown>) => ({
  assinatura_id: 'ass-1', nome: 'Beatriz Lemos', email: 'beatriz@exemplo.invalid', plano_nome: 'Profissional', periodo: 'mensal',
  valor_renovacao: 347, data_fim: emDias(3), avisou_pagamento: false, ...parcial,
});

const pagamento = (parcial: Record<string, unknown>) => ({
  id: 'ped-1', nome: 'Helena Prado', status: 'confirmado', plano_nome: 'Essencial', periodo: 'mensal', valor: 197,
  decidido_em: '2026-12-10T15:00:00Z', valido_ate: '2027-01-10T15:00:00Z', comprovante_path: 'user-1/arquivo.png', motivo_recusa: null, renovacao: false, ...parcial,
});

function montar() {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={cliente}>
      <div id="pagamentos-a-confirmar" data-testid="alvo-da-rolagem" />
      <ReceitasVencimentosCard />
    </QueryClientProvider>,
  );
}

const abrirAba = (nome: RegExp) => fireEvent.click(screen.getByRole('tab', { name: nome }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AGORA);
  h.vencimentos = [
    vencimento({ assinatura_id: 'ass-m', nome: 'Marcos Teles', email: 'marcos@exemplo.invalid', plano_nome: 'Essencial', valor_renovacao: 197, data_fim: emDias(-2) }),
    vencimento({ assinatura_id: 'ass-b' }),
    vencimento({ assinatura_id: 'ass-c', nome: 'Caio Ventura', email: 'caio@exemplo.invalid', plano_nome: 'Essencial', valor_renovacao: 197, data_fim: emDias(6), avisou_pagamento: true }),
    vencimento({ assinatura_id: 'ass-a', nome: 'Ana Moura', email: 'ana@exemplo.invalid', data_fim: emDias(20) }),
    vencimento({ assinatura_id: 'ass-r', nome: 'Rodrigo Alves', email: null, plano_nome: 'Essencial', periodo: 'anual', valor_renovacao: 1970, data_fim: emDias(26) }),
  ];
  h.pagamentos = [
    pagamento({ id: 'dez-1', nome: 'Helena Prado', plano_nome: 'Essencial', periodo: 'anual', valor: 1970, decidido_em: '2026-12-22T17:05:00Z', valido_ate: '2027-12-22T17:05:00Z' }),
    pagamento({ id: 'dez-2', nome: 'Rodrigo Alves', valor: 197, decidido_em: '2026-12-18T12:40:00Z', renovacao: true, comprovante_path: null }),
    pagamento({ id: 'nov-1', nome: 'Caio Ventura', valor: 197, decidido_em: '2026-11-29T19:48:00Z' }),
    pagamento({ id: 'nov-2', nome: 'Júlia Sampaio', valor: 347, status: 'recusado', decidido_em: '2026-11-12T15:12:00Z', valido_ate: null, motivo_recusa: 'Não achei o Pix no extrato.' }),
    pagamento({ id: 'out-1', nome: 'Ana Moura', plano_nome: 'Profissional', valor: 347, decidido_em: '2026-10-12T15:12:00Z' }),
    pagamento({ id: 'set-1', nome: 'Ana Moura', plano_nome: 'Profissional', valor: 347, decidido_em: '2026-09-12T15:12:00Z' }),
  ];
  h.falhar = false;
  h.toast.mockReset();
  h.assinar.mockReset().mockResolvedValue({ data: { signedUrl: 'https://exemplo.invalid/comprovante' }, error: null });
  h.rpc.mockReset().mockImplementation((nome: string) => {
    if (h.falhar) return Promise.resolve({ data: null, error: { message: 'falhou' } });
    if (nome === 'admin_vencimentos_plano') return Promise.resolve({ data: h.vencimentos, error: null });
    if (nome === 'admin_pagamentos_recebidos') return Promise.resolve({ data: h.pagamentos, error: null });
    return Promise.resolve({ data: null, error: null });
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('resumo no topo', () => {
  it('mostra o que entrou no mês, o mês anterior e as contagens de vencimento', async () => {
    montar();
    const recebido = await screen.findByTestId('numero-recebido');
    expect(within(recebido).getByText('Recebido em dezembro')).toBeTruthy();
    expect(await within(recebido).findByText(/R\$\s2\.167/)).toBeTruthy();
    expect(within(recebido).getByText(/2 pagamentos · novembro: R\$\s197/)).toBeTruthy();

    await waitFor(() => expect(within(screen.getByTestId('numero-sete-dias')).getByText('2')).toBeTruthy());
    expect(within(screen.getByTestId('numero-sete-dias')).getByText(/R\$\s544 se renovarem/)).toBeTruthy();
    const trinta = screen.getByTestId('numero-trinta-dias');
    expect(within(trinta).getByText('4')).toBeTruthy();
    expect(within(trinta).getByText(/R\$\s2\.861 se todos renovarem/)).toBeTruthy();
    const carencia = screen.getByTestId('numero-carencia');
    expect(within(carencia).getByText('1')).toBeTruthy();
    expect(within(carencia).getByText('vencido, ainda com acesso')).toBeTruthy();
  });

  it('o gráfico traz os 6 últimos meses, o atual em destaque, e "—" nos meses sem Pix', async () => {
    montar();
    const grafico = await screen.findByTestId('grafico-recebido');
    await waitFor(() => expect(within(grafico).getByText('2.167')).toBeTruthy());
    expect(within(grafico).getAllByText('—')).toHaveLength(2);
    expect(within(grafico).getAllByText('347')).toHaveLength(2);
    expect(within(grafico).getByText('197')).toBeTruthy();
    expect(within(screen.getByTestId('barra-2026-12')).getByText('2.167')).toBeTruthy();
    expect(within(grafico).getByRole('img').getAttribute('aria-label')).toMatch(/jul R\$ 0.*dez R\$\s2\.167/);
    expect(['jul', 'ago', 'set', 'out', 'nov', 'dez'].every((m) => within(grafico).getAllByText(m).length > 0)).toBe(true);
  });

  it('explica a diferença entre Recebido e MRR', async () => {
    montar();
    expect(await screen.findByText(/o plano anual entra inteiro nesse mês/i)).toBeTruthy();
    expect(screen.getByText(/estimativa por mês/)).toBeTruthy();
  });
});

describe('aba Vencimentos', () => {
  it('agrupa em carência, até 7 dias e 8 a 30 dias, com o valor da renovação', async () => {
    montar();
    const carencia = await screen.findByTestId('grupo-carencia');
    expect(within(carencia).getByText('Marcos Teles')).toBeTruthy();
    expect(within(carencia).getByText(/Venceu 21\/12/)).toBeTruthy();
    expect(within(carencia).getByText('há 2 dias')).toBeTruthy();
    expect(within(carencia).getByText('Acesso até 24/12')).toBeTruthy();

    const seteDias = screen.getByTestId('grupo-sete-dias');
    const nomes = within(seteDias).getAllByTestId('linha-vencimento').map((l) => within(l).getByText(/Beatriz Lemos|Caio Ventura/).textContent);
    expect(nomes).toEqual(['Beatriz Lemos', 'Caio Ventura']);
    expect(within(seteDias).getByText(/2 profissionais · R\$\s544/)).toBeTruthy();
    expect(within(seteDias).getByText('em 3 dias')).toBeTruthy();
    expect(within(seteDias).getByText('em 6 dias')).toBeTruthy();

    const trintaDias = screen.getByTestId('grupo-trinta-dias');
    expect(within(trintaDias).getByText('Ana Moura')).toBeTruthy();
    expect(within(trintaDias).getByText('Essencial · anual')).toBeTruthy();
    expect(within(trintaDias).getByText(/R\$\s1\.970/)).toBeTruthy();
    expect(within(trintaDias).getByText('sem e-mail')).toBeTruthy();
  });

  it('mostra quem avisou o Pix e só para essas pessoas oferece "Abrir pagamento"', async () => {
    montar();
    const seteDias = await screen.findByTestId('grupo-sete-dias');
    const [beatriz, caio] = within(seteDias).getAllByTestId('linha-vencimento');
    expect(within(beatriz).getByText('Não avisou pagamento')).toBeTruthy();
    expect(within(beatriz).queryByRole('button', { name: 'Abrir pagamento' })).toBeNull();
    expect(within(caio).getByText('Avisou o Pix')).toBeTruthy();
    expect(within(caio).getByRole('button', { name: 'Abrir pagamento' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Abrir pagamento' })).toHaveLength(1);
  });

  it('"Abrir pagamento" leva até a lista de pagamentos a confirmar', async () => {
    const rolar = vi.fn();
    Element.prototype.scrollIntoView = rolar;
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir pagamento' }));
    expect(rolar).toHaveBeenCalledTimes(1);
    expect(rolar.mock.contexts[0]).toBe(screen.getByTestId('alvo-da-rolagem'));
  });

  it('sem ninguém vencendo: diz isso, sem grupos vazios', async () => {
    h.vencimentos = [];
    montar();
    expect(await screen.findByTestId('sem-vencimentos')).toBeTruthy();
    expect(screen.queryByTestId('grupo-carencia')).toBeNull();
    expect(screen.queryByTestId('grupo-sete-dias')).toBeNull();
    expect(screen.queryByTestId('grupo-trinta-dias')).toBeNull();
    expect(within(screen.getByTestId('numero-sete-dias')).getByText('0')).toBeTruthy();
    expect(within(screen.getByTestId('numero-sete-dias')).getByText(/R\$\s0 se renovarem/)).toBeTruthy();
  });

  it('quem venceu além da carência ou vence depois de 30 dias não aparece', async () => {
    h.vencimentos = [
      vencimento({ assinatura_id: 'x1', nome: 'Muito Antigo', data_fim: emDias(-10) }),
      vencimento({ assinatura_id: 'x2', nome: 'Muito Longe', data_fim: emDias(120) }),
    ];
    montar();
    expect(await screen.findByTestId('sem-vencimentos')).toBeTruthy();
    expect(screen.queryByText('Muito Antigo')).toBeNull();
    expect(screen.queryByText('Muito Longe')).toBeNull();
  });

  it('explica que cortesia e fundador ficam de fora', async () => {
    montar();
    expect(await screen.findByText(/cortesia ou de fundador não entra aqui/)).toBeTruthy();
  });

  it('falha ao carregar: avisa sem quebrar o restante', async () => {
    h.falhar = true;
    montar();
    expect(await screen.findByText('Não foi possível carregar os vencimentos.')).toBeTruthy();
    expect(screen.getByText('Receitas e vencimentos')).toBeTruthy();
  });
});

describe('aba Pagamentos recebidos', () => {
  it('lista por mês, do mais novo ao mais antigo, com o total confirmado de cada mês', async () => {
    montar();
    await screen.findByTestId('grupo-carencia');
    abrirAba(/Pagamentos recebidos/);
    const dezembro = await screen.findByTestId('mes-2026-12');
    expect(within(dezembro).getByText(/Dezembro de 2026 · 2 pagamentos/)).toBeTruthy();
    expect(within(dezembro).getByText(/R\$\s2\.167/)).toBeTruthy();
    const novembro = screen.getByTestId('mes-2026-11');
    expect(within(novembro).getByText(/Novembro de 2026 · 1 pagamento$/)).toBeTruthy();
    expect(within(novembro).getByText(/R\$\s197/)).toBeTruthy();
    const linhas = screen.getAllByTestId('linha-pagamento-recebido');
    expect(linhas.map((l) => within(l).getAllByRole('cell')[1].firstChild?.textContent)).toEqual(['Helena Prado', 'Rodrigo Alves', 'Caio Ventura']);
  });

  it('cada linha mostra quando, plano, valor, até quando cobre e se é renovação', async () => {
    montar();
    await screen.findByTestId('grupo-carencia');
    abrirAba(/Pagamentos recebidos/);
    const [helena, rodrigo] = await screen.findAllByTestId('linha-pagamento-recebido');
    expect(within(helena).getByText('22/12 · 14:05')).toBeTruthy();
    expect(within(helena).getByText('Essencial · anual')).toBeTruthy();
    expect(within(helena).getByText(/R\$\s1\.970/)).toBeTruthy();
    expect(within(helena).getByText('22/12/2027')).toBeTruthy();
    expect(within(helena).queryByText('renovação')).toBeNull();
    expect(within(rodrigo).getByText('renovação')).toBeTruthy();
    expect(within(rodrigo).getByText('sem comprovante')).toBeTruthy();
  });

  it('meses mais antigos ficam recolhidos e abrem com "Ver outubro"', async () => {
    montar();
    await screen.findByTestId('grupo-carencia');
    abrirAba(/Pagamentos recebidos/);
    await screen.findByTestId('mes-2026-10');
    expect(screen.queryByText('Ana Moura')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ver outubro' }));
    expect(screen.getByText('Ana Moura')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Recolher' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Recolher' }));
    expect(screen.queryByText('Ana Moura')).toBeNull();
    expect(screen.getByRole('button', { name: 'Ver setembro' })).toBeTruthy();
  });

  it('filtros: confirmados (padrão), recusados com o motivo, e todos; os números são das contagens', async () => {
    montar();
    await screen.findByTestId('grupo-carencia');
    abrirAba(/Pagamentos recebidos/);
    expect(await screen.findByRole('button', { name: 'Confirmados (5)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Recusados (1)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Todos (6)' })).toBeTruthy();
    expect(screen.queryByText('Júlia Sampaio')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Recusados (1)' }));
    const linha = await screen.findByTestId('linha-pagamento-recebido');
    expect(within(linha).getByText('Júlia Sampaio')).toBeTruthy();
    expect(within(linha).getByText('recusado: Não achei o Pix no extrato.')).toBeTruthy();
    expect(within(linha).getByText('—')).toBeTruthy();
    expect(screen.queryByText('Helena Prado')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Todos (6)' }));
    expect(await screen.findByText('Júlia Sampaio')).toBeTruthy();
    expect(screen.getByText('Helena Prado')).toBeTruthy();
    expect(within(screen.getByTestId('mes-2026-11')).getByText(/R\$\s197/)).toBeTruthy();
  });

  it('"Ver comprovante" abre um link assinado do balde privado e avisa quando não consegue', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    montar();
    await screen.findByTestId('grupo-carencia');
    abrirAba(/Pagamentos recebidos/);
    const [helena] = await screen.findAllByTestId('linha-pagamento-recebido');
    fireEvent.click(within(helena).getByRole('button', { name: 'Ver comprovante' }));
    await waitFor(() => expect(abrir).toHaveBeenCalledWith('https://exemplo.invalid/comprovante', '_blank', 'noopener,noreferrer'));
    expect(h.assinar).toHaveBeenCalledWith('comprovantes-assinatura', 'user-1/arquivo.png', 300);

    h.assinar.mockResolvedValueOnce({ data: null, error: { message: 'nao' } });
    fireEvent.click(within(helena).getByRole('button', { name: 'Ver comprovante' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Não consegui abrir o comprovante', variant: 'destructive' })));
    abrir.mockRestore();
  });

  it('sem pagamentos: diz que a lista está vazia e o resumo fica zerado', async () => {
    h.pagamentos = [];
    montar();
    await screen.findByTestId('grupo-carencia');
    abrirAba(/Pagamentos recebidos/);
    expect(await screen.findByTestId('sem-pagamentos')).toBeTruthy();
    expect(within(screen.getByTestId('numero-recebido')).getByText(/0 pagamentos · novembro: R\$\s0/)).toBeTruthy();
  });

  it('falha ao carregar: avisa', async () => {
    h.falhar = true;
    montar();
    abrirAba(/Pagamentos recebidos/);
    expect(await screen.findByText('Não foi possível carregar os pagamentos recebidos.')).toBeTruthy();
  });
});

describe('só leitura', () => {
  it('só consulta: não chama nenhuma função que ativa, recusa ou muda o plano de alguém', async () => {
    montar();
    await screen.findByTestId('grupo-carencia');
    abrirAba(/Pagamentos recebidos/);
    await screen.findAllByTestId('linha-pagamento-recebido');
    const chamadas = new Set(h.rpc.mock.calls.map(([nome]) => nome));
    expect([...chamadas].sort()).toEqual(['admin_pagamentos_recebidos', 'admin_vencimentos_plano']);
    expect(h.rpc).toHaveBeenCalledWith('admin_pagamentos_recebidos', { p_meses: 12 });
  });

  it('não tem botão de confirmar, recusar, ativar ou cancelar', async () => {
    montar();
    await screen.findByTestId('grupo-carencia');
    const botoes = screen.getAllByRole('button').map((b) => b.textContent ?? '');
    expect(botoes.filter((t) => /confirmar|recusar|ativar|cancelar|excluir|remover/i.test(t))).toEqual([]);
  });
});
