import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { CartaoDeCuidado } from '@/lib/cartaoCuidado';

// Tela "Cartão de cuidado" do cliente: o que aparece em cada situação e o que a pausa chama no servidor.

const h = vi.hoisted(() => ({
  rpc: vi.fn(),
  sucesso: vi.fn(),
  erro: vi.fn(),
  portal: { paciente: { id: 'pac-1' } as { id: string } | null, isLoading: false, isError: false, refetch: vi.fn() },
}));

vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...args: unknown[]) => h.rpc(...args) } }));
vi.mock('@/hooks/usePacientePortal', () => ({ usePacientePortal: () => h.portal }));
vi.mock('sonner', () => ({ toast: { success: (...a: unknown[]) => h.sucesso(...a), error: (...a: unknown[]) => h.erro(...a) } }));
vi.mock('@/components/paciente/PacienteLayout', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/paciente/ProtectedPatientRoute', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

import PacienteCartao from '@/pages/paciente/PacienteCartao';

const NIVEIS = [
  { chave: 'bronze', meses: 1 }, { chave: 'prata', meses: 3 }, { chave: 'ouro', meses: 6 },
  { chave: 'platina', meses: 9 }, { chave: 'diamante', meses: 12 },
] as CartaoDeCuidado['niveis'];

const ESCADA = [
  { chave: 'inicio', pontos: 0 }, { chave: 'bronze', pontos: 1 }, { chave: 'prata', pontos: 10 },
  { chave: 'ouro', pontos: 20 }, { chave: 'platina', pontos: 40 }, { chave: 'diamante', pontos: 60 },
] as CartaoDeCuidado['classificacoes'];

function comPontos(pontos: number): Partial<CartaoDeCuidado> {
  const i = ESCADA.reduce((achado, d, n) => (d.pontos <= pontos ? n : achado), 0);
  const proxima = ESCADA[i + 1];
  return {
    pontos, classificacao: ESCADA[i].chave, proxima_classificacao: proxima?.chave ?? null,
    pontos_para_proxima: proxima ? proxima.pontos - pontos : null, classificacoes: ESCADA,
  };
}

function cartao(extra: Partial<CartaoDeCuidado> = {}): CartaoDeCuidado {
  return {
    mes: '2026-12-01', meta: 6, dias_de_pausa: 10, total: 4,
    carimbos: [
      { tipo: 'sessao', data: '2026-12-03' }, { tipo: 'checkin', data: '2026-12-07' },
      { tipo: 'treino', data: '2026-12-10' }, { tipo: 'sessao', data: '2026-12-17' },
    ],
    mes_completo: false, dias_restantes: 8, sequencia: 4, nivel: 'prata', proximo_nivel: 'ouro', meses_para_proximo: 2,
    pausado: false, niveis: NIVEIS, ...comPontos(17), ...extra,
  } as CartaoDeCuidado;
}

function servidor(c: CartaoDeCuidado | null, erro: string | null = null) {
  h.rpc.mockImplementation(async (funcao: string) => {
    if (funcao === 'cartao_cuidado') return erro ? { data: null, error: { message: erro } } : { data: c, error: null };
    return { data: null, error: null };
  });
}

function abrir(endereco = '/paciente/cartao') {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={cliente}>
      <MemoryRouter initialEntries={[endereco]}><PacienteCartao /></MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  h.rpc.mockReset();
  h.sucesso.mockReset();
  h.erro.mockReset();
  h.portal.paciente = { id: 'pac-1' };
  h.portal.isLoading = false;
  h.portal.isError = false;
});

describe('Cartão de cuidado: o que o cliente vê', () => {
  it('mostra mês, classificação, pontos, carimbos, barra e texto do mês', async () => {
    servidor(cartao());
    abrir();
    expect(await screen.findByRole('heading', { name: 'Cartão de cuidado' })).toBeTruthy();
    expect(screen.getByText('Dezembro de 2026')).toBeTruthy();
    expect(screen.getByText('Sua classificação')).toBeTruthy();
    expect(screen.getAllByText('Prata').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('17 pontos')).toBeTruthy();
    expect(screen.getByText(/Faltam 3 pontos para o Ouro\. Cada carimbo vale 1 ponto\./)).toBeTruthy();
    expect(screen.getByText('4 meses seguidos')).toBeTruthy();
    expect(screen.getByText('4 de 6 carimbos')).toBeTruthy();
    expect(screen.getByText('Faltam 8 dias')).toBeTruthy();
    const barra = screen.getByRole('progressbar', { name: 'Carimbos de dezembro' });
    expect(barra.getAttribute('aria-valuenow')).toBe('4');
    expect(barra.getAttribute('aria-valuemax')).toBe('6');
    const barraDePontos = screen.getByRole('progressbar', { name: 'Pontos até a próxima classificação' });
    expect(barraDePontos.getAttribute('aria-valuenow')).toBe('70');
    expect(screen.getByText('03/12')).toBeTruthy();
    expect(screen.getAllByText('A ganhar')).toHaveLength(2);
    expect(screen.getAllByText('até 31/12')).toHaveLength(2);
    expect(screen.getByText('Complete os 6 carimbos até 31/12 para manter a sua sequência. Faltam 2 meses seguidos para liberar: Prioridade para escolher horário.')).toBeTruthy();
  });

  it('mostra as quatro formas de ganhar carimbo', async () => {
    servidor(cartao());
    abrir();
    await screen.findByText('Como ganhar carimbos');
    for (const titulo of ['Sessão concluída', 'Check-in da semana', 'Treino feito', 'MyID refeito']) {
      expect(screen.getByText(titulo)).toBeTruthy();
    }
    expect(screen.getByText(/vale 1 ponto\. O cartão guarda no máximo 6 por mês/)).toBeTruthy();
  });

  it('mostra o caminho da classificação e os benefícios da sequência, liberados e a liberar', async () => {
    servidor(cartao());
    abrir();
    await screen.findByText('Seu caminho');
    const caminho = screen.getAllByRole('listitem').filter(li => li.getAttribute('aria-current') === 'step');
    expect(caminho).toHaveLength(1);
    expect(within(caminho[0]).getByText('Prata')).toBeTruthy();
    expect(within(caminho[0]).getByText('10 pontos')).toBeTruthy();
    expect(screen.getByText('Você está na Prata, com 17 pontos. Faltam 3 pontos para o Ouro. Os pontos já ganhos ficam com você.')).toBeTruthy();
    expect(screen.getByText('Benefícios da sequência')).toBeTruthy();
    expect(screen.getByText('3 meses seguidos')).toBeTruthy();
    expect(screen.getByText('6 meses seguidos')).toBeTruthy();
    expect(screen.getByText('9 meses seguidos')).toBeTruthy();
    expect(screen.queryByText(/Nível /)).toBeNull();
    expect(screen.getByText('Relatório de evolução do mês')).toBeTruthy();
    expect(screen.getByText('Liberado')).toBeTruthy();
    expect(screen.getByText('Em 2 meses')).toBeTruthy();
    expect(screen.getByText('Em 5 meses')).toBeTruthy();
  });

  it('cliente novo: classificação Início, 0 ponto, nenhum carimbo e 6 lugares vazios numerados', async () => {
    servidor(cartao({ total: 0, carimbos: [], sequencia: 0, nivel: null, proximo_nivel: 'bronze', meses_para_proximo: 1, ...comPontos(0) }));
    abrir();
    expect((await screen.findAllByText('Início')).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('0 pontos').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Comece a sua sequência')).toBeTruthy();
    expect(screen.getByText('0 de 6 carimbos')).toBeTruthy();
    expect(screen.getAllByText('A ganhar')).toHaveLength(6);
    expect(screen.getByText('Você está no Início. Cada carimbo vale 1 ponto e o primeiro leva você ao Bronze.')).toBeTruthy();
    expect(screen.queryByText('Liberado')).toBeNull();
  });

  it('mês completo troca "faltam dias" por "Mês garantido"', async () => {
    const seis = Array.from({ length: 6 }, (_, i) => ({ tipo: 'sessao' as const, data: `2026-12-0${i + 1}` }));
    servidor(cartao({ total: 6, carimbos: seis, mes_completo: true }));
    abrir();
    expect(await screen.findByText('6 de 6 carimbos')).toBeTruthy();
    expect(screen.getByText('Mês garantido')).toBeTruthy();
    expect(screen.queryByText(/Faltam \d+ dias/)).toBeNull();
    expect(screen.queryByText('A ganhar')).toBeNull();
  });

  it('mostra erro com botão para tentar de novo quando o servidor falha', async () => {
    servidor(null, 'falhou');
    abrir();
    expect(await screen.findByText('Não foi possível carregar')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Tentar novamente/ })).toBeTruthy();
    expect(screen.queryByText('Dezembro de 2026')).toBeNull();
  });

  it('só pede o cartão do cliente que está logado', async () => {
    servidor(cartao());
    abrir();
    await screen.findByText('Dezembro de 2026');
    expect(h.rpc).toHaveBeenCalledWith('cartao_cuidado', { p_paciente_id: 'pac-1' });
  });
});

describe('Cartão de cuidado: pausa', () => {
  it('pausar pede confirmação, avisa a regra dos dias e só então chama o servidor', async () => {
    servidor(cartao());
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Pausar o cartão' }));
    expect(await screen.findByText('Pausar o cartão?')).toBeTruthy();
    expect(screen.getByText(/pausado por 10 dias ou mais/)).toBeTruthy();
    expect(h.rpc).not.toHaveBeenCalledWith('cartao_pausar', expect.anything());
    fireEvent.click(screen.getByRole('button', { name: 'Pausar' }));
    await vi.waitFor(() => expect(h.rpc).toHaveBeenCalledWith('cartao_pausar', { p_paciente_id: 'pac-1' }));
    await vi.waitFor(() => expect(h.sucesso).toHaveBeenCalled());
  });

  it('"Voltar" na confirmação não pausa nada', async () => {
    servidor(cartao());
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Pausar o cartão' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Voltar' }));
    expect(h.rpc).not.toHaveBeenCalledWith('cartao_pausar', expect.anything());
  });

  it('cartão pausado mostra "Retomar o cartão", que chama o servidor sem pedir confirmação', async () => {
    servidor(cartao({ pausado: true }));
    abrir();
    expect(await screen.findByText('Seu cartão está pausado')).toBeTruthy();
    expect(screen.getByText('Cartão pausado')).toBeTruthy();
    expect(screen.getByText('Pausado')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retomar o cartão' }));
    await vi.waitFor(() => expect(h.rpc).toHaveBeenCalledWith('cartao_retomar', { p_paciente_id: 'pac-1' }));
  });

  it('se o servidor recusa a pausa, avisa o cliente em vez de fingir que pausou', async () => {
    h.rpc.mockImplementation(async (funcao: string) => {
      if (funcao === 'cartao_cuidado') return { data: cartao(), error: null };
      return { error: { message: 'negado' } };
    });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Pausar o cartão' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Pausar' }));
    await vi.waitFor(() => expect(h.erro).toHaveBeenCalled());
    expect(h.sucesso).not.toHaveBeenCalled();
  });
});
