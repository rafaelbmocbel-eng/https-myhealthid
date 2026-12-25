import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { CartaoDeCuidado } from '@/lib/cartaoCuidado';
import type { BonusDoCliente } from '@/lib/bonusDoCliente';
import type { ConvitesDoCliente } from '@/lib/convitesDoCliente';

// Aba "Convidar" do cartão: quando aparece, o que mostra, o que o cliente copia e manda, e o que nunca aparece.

const h = vi.hoisted(() => ({
  rpc: vi.fn(),
  sucesso: vi.fn(),
  erro: vi.fn(),
  abrir: vi.fn(),
  copiar: vi.fn(),
  portal: { paciente: { id: 'pac-1' } as { id: string } | null, isLoading: false, isError: false, refetch: vi.fn() },
}));

vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...args: unknown[]) => h.rpc(...args) } }));
vi.mock('@/hooks/usePacientePortal', () => ({ usePacientePortal: () => h.portal }));
vi.mock('sonner', () => ({ toast: { success: (...a: unknown[]) => h.sucesso(...a), error: (...a: unknown[]) => h.erro(...a) } }));
vi.mock('@/components/paciente/PacienteLayout', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/paciente/ProtectedPatientRoute', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock('@/utils/linkUrls', () => ({ getBaseUrl: () => 'https://www.myhealthid.com.br' }));

import PacienteCartao from '@/pages/paciente/PacienteCartao';

const CARTAO: CartaoDeCuidado = {
  mes: '2027-01-01', meta: 6, dias_de_pausa: 10, total: 2,
  carimbos: [{ tipo: 'sessao', data: '2027-01-05' }, { tipo: 'checkin', data: '2027-01-08' }],
  mes_completo: false, dias_restantes: 10, sequencia: 1, nivel: 'bronze', proximo_nivel: 'prata', meses_para_proximo: 2,
  pausado: false,
  pontos: 2, classificacao: 'bronze', proxima_classificacao: 'prata', pontos_para_proxima: 8,
  classificacoes: [
    { chave: 'inicio', pontos: 0 }, { chave: 'bronze', pontos: 1 }, { chave: 'prata', pontos: 10 },
    { chave: 'ouro', pontos: 20 }, { chave: 'platina', pontos: 40 }, { chave: 'diamante', pontos: 60 },
  ] as CartaoDeCuidado['classificacoes'],
  niveis: [
    { chave: 'bronze', meses: 1 }, { chave: 'prata', meses: 3 }, { chave: 'ouro', meses: 6 },
    { chave: 'platina', meses: 9 }, { chave: 'diamante', meses: 12 },
  ] as CartaoDeCuidado['niveis'],
};

function bonus(extra: Partial<BonusDoCliente> = {}): BonusDoCliente {
  return {
    ativo: true, saldo: 185, reservado: 0, vencem: null, validade_meses: 12, pedido_validade_dias: 7, meta: 6,
    regras: { carimbo: 5, mes_completo: 20, mes_sem_faltar: 15, pagamento: 5, max_pagamentos_mes: 8, niveis: { bronze: 50, prata: 100, ouro: 200, platina: 300, diamante: 500 } },
    itens: [], pedidos: [],
    convites: { ativo: true, amigo: 100, familiar: 100, convidado: 50, por_mes: 5 },
    ...extra,
  };
}

function convites(extra: Partial<ConvitesDoCliente> = {}): ConvitesDoCliente {
  return {
    ativo: true, recompensas: { amigo: 100, familiar: 100, convidado: 50 }, quando: 'atendida', por_mes: 5, validade_dias: 60,
    disponivel: true, codigo: 'K7P2M9', usados_no_mes: 2,
    convidados: [
      { id: 'a', nome: 'Paula', tipo: 'amigo', situacao: 'concluido', entrou_em: '2027-01-02', valido_ate: '2027-03-03', concluido_em: '2027-01-12', valor: 100, mes_previsto: null },
      { id: 'b', nome: 'Tiago', tipo: 'amigo', situacao: 'aguardando', entrou_em: '2027-01-10', valido_ate: '2027-03-11', concluido_em: null, valor: null, mes_previsto: null },
      { id: 'c', nome: null, tipo: 'familiar', situacao: 'aguardando', entrou_em: '2027-01-11', valido_ate: '2027-03-12', concluido_em: null, valor: null, mes_previsto: null },
    ],
    ...extra,
  };
}

interface Servidor { bonus: BonusDoCliente | null; convites?: ConvitesDoCliente; erroDosConvites?: boolean }

function servidor(s: Servidor) {
  h.rpc.mockImplementation(async (funcao: string) => {
    if (funcao === 'cartao_cuidado') return { data: CARTAO, error: null };
    if (funcao === 'bonus_do_cliente') return { data: s.bonus, error: null };
    if (funcao === 'bonus_convites_do_cliente') {
      return s.erroDosConvites ? { data: null, error: { message: 'falhou' } } : { data: s.convites ?? convites(), error: null };
    }
    return { data: null, error: null };
  });
}

function abrir(endereco = '/paciente/cartao?aba=convidar') {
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
  h.abrir.mockReset();
  h.copiar.mockReset();
  h.copiar.mockResolvedValue(undefined);
  h.portal.paciente = { id: 'pac-1' };
  h.portal.isLoading = false;
  h.portal.isError = false;
  vi.stubGlobal('open', h.abrir);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t: string) => h.copiar(t) }, configurable: true });
});

describe('Cartão com convites: quando a aba existe', () => {
  it('convites ligados: três abas, e a terceira se chama Convidar', async () => {
    servidor({ bonus: bonus() });
    abrir('/paciente/cartao');
    const abas = await screen.findByRole('tablist', { name: 'Seções do cartão' });
    expect(within(abas).getAllByRole('tab').map(t => t.textContent)).toEqual(['Meu cartão', 'Bônus', 'Convidar']);
  });

  it('convites desligados: só duas abas, e o endereço ?aba=convidar é ignorado', async () => {
    servidor({ bonus: bonus({ convites: { ativo: false, amigo: 100, familiar: 100, convidado: 50, por_mes: 5 } }) });
    abrir();
    const abas = await screen.findByRole('tablist', { name: 'Seções do cartão' });
    expect(within(abas).getAllByRole('tab').map(t => t.textContent)).toEqual(['Meu cartão', 'Bônus']);
    expect(screen.queryByText('Convide quem você gosta')).toBeNull();
    expect(h.rpc.mock.calls.some(c => c[0] === 'bonus_convites_do_cliente')).toBe(false);
  });

  it('programa de bônus desligado: nenhuma aba', async () => {
    servidor({ bonus: { ativo: false } });
    abrir();
    expect(await screen.findByRole('heading', { name: 'Cartão de cuidado' })).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('o resumo do bônus sem a chave convites (servidor antigo) não cria a aba', async () => {
    servidor({ bonus: bonus({ convites: undefined }) });
    abrir('/paciente/cartao');
    const abas = await screen.findByRole('tablist', { name: 'Seções do cartão' });
    expect(within(abas).getAllByRole('tab')).toHaveLength(2);
  });

  it('tocar em Convidar abre a aba e a pergunta ao servidor só acontece nela', async () => {
    servidor({ bonus: bonus() });
    abrir('/paciente/cartao');
    await screen.findByRole('tablist');
    expect(h.rpc.mock.calls.some(c => c[0] === 'bonus_convites_do_cliente')).toBe(false);
    fireEvent.click(screen.getByRole('tab', { name: 'Convidar' }));
    expect(await screen.findByRole('heading', { name: 'Convide quem você gosta' })).toBeTruthy();
    expect(h.rpc).toHaveBeenCalledWith('bonus_convites_do_cliente', { p_paciente_id: 'pac-1' });
    expect(screen.getByRole('tab', { name: 'Convidar' }).getAttribute('aria-selected')).toBe('true');
  });
});

describe('Aba Convidar: o que o cliente vê', () => {
  it('o que cada um ganha, o link pessoal e o uso do mês', async () => {
    servidor({ bonus: bonus() });
    abrir();
    expect(await screen.findByText('Quando a pessoa fizer a primeira sessão, vocês dois ganham bônus.')).toBeTruthy();
    const ganhos = screen.getByRole('list', { name: 'O que cada um ganha' });
    expect(within(ganhos).getByText('+100')).toBeTruthy();
    expect(within(ganhos).getByText('+50')).toBeTruthy();
    expect(screen.getByText('www.myhealthid.com.br/convite/K7P2M9')).toBeTruthy();
    expect(screen.getByText('2 de 5 convites premiados')).toBeTruthy();
    expect(screen.queryByText(/limite do mês/)).toBeNull();
  });

  it('lista os convidados só pelo primeiro nome, ou "Convidado" quando a pessoa não deixou', async () => {
    servidor({ bonus: bonus() });
    abrir();
    const lista = await screen.findByRole('region', { name: 'Seus convidados' });
    expect(within(lista).getByText('Paula')).toBeTruthy();
    expect(within(lista).getByText('Tiago')).toBeTruthy();
    expect(within(lista).getByText('Convidado')).toBeTruthy();
    expect(within(lista).getByText('+100 já ganhos')).toBeTruthy();
    expect(within(lista).getByText('fez a 1ª sessão')).toBeTruthy();
    expect(within(lista).getAllByText('aguardando')).toHaveLength(2);
    expect(within(lista).getByText('entrou · falta a 1ª sessão · vale até 11/03')).toBeTruthy();
    expect(screen.getByText(/Nunca dados de saúde/)).toBeTruthy();
  });

  it('chegou ao limite do mês: avisa e diz que o bônus conta no mês seguinte', async () => {
    servidor({
      bonus: bonus(),
      convites: convites({
        usados_no_mes: 5,
        convidados: [{ id: 'z', nome: 'Rodrigo', tipo: 'amigo', situacao: 'em_fila', entrou_em: '2027-01-02', valido_ate: '2027-03-03', concluido_em: null, valor: null, mes_previsto: 'fevereiro' }],
      }),
    });
    abrir();
    expect(await screen.findByText('5 de 5 convites premiados')).toBeTruthy();
    expect(screen.getByText('Você chegou ao limite do mês. Quem fizer a primeira sessão agora conta no mês seguinte.')).toBeTruthy();
    expect(screen.getByText('fez a 1ª sessão · conta em fevereiro')).toBeTruthy();
    expect(screen.getByText('em fevereiro')).toBeTruthy();
  });

  it('sem convidados ainda: explica onde eles vão aparecer', async () => {
    servidor({ bonus: bonus(), convites: convites({ convidados: [], usados_no_mes: 0 }) });
    abrir();
    expect(await screen.findByText('Quando alguém se cadastrar pelo seu link, aparece aqui.')).toBeTruthy();
  });

  it('mais de cinco convidados: mostra cinco e abre o resto com "Ver todos"', async () => {
    const muitos = Array.from({ length: 8 }, (_, i) => ({
      id: `m${i}`, nome: `Pessoa${i}`, tipo: 'amigo' as const, situacao: 'aguardando' as const, entrou_em: '2027-01-02', valido_ate: '2027-03-03',
      concluido_em: null, valor: null, mes_previsto: null,
    }));
    servidor({ bonus: bonus(), convites: convites({ convidados: muitos }) });
    abrir();
    const lista = await screen.findByRole('region', { name: 'Seus convidados' });
    expect(within(lista).getAllByRole('listitem')).toHaveLength(5);
    fireEvent.click(within(lista).getByRole('button', { name: 'Ver todos os 8 convidados' }));
    expect(within(lista).getAllByRole('listitem')).toHaveLength(8);
    expect(within(lista).getByRole('button', { name: 'Ver menos' })).toBeTruthy();
  });

  it('quem ainda não fez a primeira sessão vê o motivo e não recebe link', async () => {
    servidor({ bonus: bonus(), convites: { ativo: true, recompensas: { amigo: 100, familiar: 100, convidado: 50 }, disponivel: false, motivo: 'sem_sessao' } });
    abrir();
    expect(await screen.findByText(/Os convites ficam liberados depois da sua primeira sessão/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /WhatsApp/ })).toBeNull();
    expect(screen.queryByText(/convite\//)).toBeNull();
  });

  it('erro do servidor: mostra o aviso com "tentar de novo" e não derruba as outras abas', async () => {
    servidor({ bonus: bonus(), erroDosConvites: true });
    abrir();
    expect(await screen.findByText(/Não consegui abrir os seus convites agora/, {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Bônus' })).toBeTruthy();
  });
});

describe('Aba Convidar: link, mensagem e WhatsApp', () => {
  it('"Copiar link" copia o link do amigo e avisa', async () => {
    servidor({ bonus: bonus() });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Copiar link' }));
    await waitFor(() => expect(h.copiar).toHaveBeenCalledWith('https://www.myhealthid.com.br/convite/K7P2M9'));
    expect(h.sucesso).toHaveBeenCalledWith('Link copiado.');
  });

  it('se o aparelho não deixa copiar, avisa sem quebrar', async () => {
    h.copiar.mockRejectedValue(new Error('negado'));
    servidor({ bonus: bonus() });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Copiar link' }));
    await waitFor(() => expect(h.erro).toHaveBeenCalled());
  });

  it('"Enviar pelo WhatsApp" abre a folha com a mensagem pronta e o link do amigo', async () => {
    servidor({ bonus: bonus() });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: /Enviar pelo WhatsApp/ }));
    expect(await screen.findByRole('heading', { name: 'Enviar convite' })).toBeTruthy();
    const mensagem = screen.getByLabelText(/Mensagem pronta/) as HTMLTextAreaElement;
    expect(mensagem.value).toBe('Oi! Eu cuido da minha saúde aqui e queria te convidar. Pelo meu link você ganha 50 bônus na sua primeira sessão: https://www.myhealthid.com.br/convite/K7P2M9');
    expect(screen.getByRole('radio', { name: 'Amigo' }).getAttribute('aria-checked')).toBe('true');
  });

  it('escolher Familiar troca a mensagem e põe o tipo no link', async () => {
    servidor({ bonus: bonus() });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: /Enviar pelo WhatsApp/ }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Familiar' }));
    const mensagem = screen.getByLabelText(/Mensagem pronta/) as HTMLTextAreaElement;
    expect(mensagem.value).toContain('que é da família');
    expect(mensagem.value.endsWith('/convite/K7P2M9?t=familiar')).toBe(true);
  });

  it('a mensagem editada é a que vai para o WhatsApp e para a área de transferência', async () => {
    servidor({ bonus: bonus() });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: /Enviar pelo WhatsApp/ }));
    const mensagem = (await screen.findByLabelText(/Mensagem pronta/)) as HTMLTextAreaElement;
    fireEvent.change(mensagem, { target: { value: 'Oi Rodrigo! https://www.myhealthid.com.br/convite/K7P2M9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Abrir o WhatsApp' }));
    expect(h.abrir).toHaveBeenCalledWith(
      `https://wa.me/?text=${encodeURIComponent('Oi Rodrigo! https://www.myhealthid.com.br/convite/K7P2M9')}`,
      '_blank',
      'noopener,noreferrer',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Copiar mensagem' }));
    await waitFor(() => expect(h.copiar).toHaveBeenCalledWith('Oi Rodrigo! https://www.myhealthid.com.br/convite/K7P2M9'));
  });
});

describe('Aba Bônus com convites', () => {
  it('"Como ganhar bônus" mostra a linha do convite e o cartão leva à aba Convidar', async () => {
    servidor({ bonus: bonus() });
    abrir('/paciente/cartao?aba=bonus');
    const como = await screen.findByLabelText('Como ganhar bônus');
    expect(within(como).getByText('Convidar um amigo ou familiar')).toBeTruthy();
    expect(within(como).getByText('quando a pessoa fizer a 1ª sessão · até 5 por mês')).toBeTruthy();
    expect(screen.getByText('Convide alguém e ganhe +100 também.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Convidar' }));
    expect(await screen.findByRole('heading', { name: 'Convide quem você gosta', level: 2 })).toBeTruthy();
    expect(await screen.findByText('www.myhealthid.com.br/convite/K7P2M9')).toBeTruthy();
  });

  it('sem convites ligados, nada disso aparece na aba Bônus', async () => {
    servidor({ bonus: bonus({ convites: { ativo: false, amigo: 100, familiar: 100, convidado: 50, por_mes: 5 } }) });
    abrir('/paciente/cartao?aba=bonus');
    await screen.findByLabelText('Seus bônus');
    expect(screen.queryByText('Convidar um amigo ou familiar')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Convidar' })).toBeNull();
  });
});
