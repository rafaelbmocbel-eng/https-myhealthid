import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';

// Convites vistos pela equipe: a aba Convites, a linha na gaveta do cartão, registrar quem indicou e as regras do administrador.
// O banco é falso: as telas só conversam com ele por funções (rpc), e é isso que se confere aqui.

const h = vi.hoisted(() => ({ rpc: vi.fn(), sucesso: vi.fn(), erro: vi.fn() }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { rpc: (nome: string, args?: Record<string, unknown>) => h.rpc(nome, args) },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
vi.mock('sonner', () => ({ toast: { success: (...a: unknown[]) => h.sucesso(...a), error: (...a: unknown[]) => h.erro(...a) } }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

import ConviteNaGaveta from '@/components/cartao/ConviteNaGaveta';
import ConvitesDosClientes from '@/components/cartao/ConvitesDosClientes';
import CartoesDosClientes from '@/pages/CartoesDosClientes';
import ConfiguracoesBonus from '@/pages/ConfiguracoesBonus';
import PaginaDeTrocasDeBonus from '@/pages/TrocasDeBonus';
import type { ItemDoCatalogo, ProgramaComCatalogo, ProgramaDeBonus } from '@/lib/bonusDaEquipe';
import type { ClienteDaBusca, ConviteDaEquipe, ConviteNaGaveta as DadosDaGaveta, ConvitesDaEquipe } from '@/lib/convitesDaEquipe';

const PACIENTE = '30000000-0000-4000-8000-000000000001';

function noQuery(filhos: ReactNode, rota = '/') {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={cliente}>
      <MemoryRouter initialEntries={[rota]}>{filhos}</MemoryRouter>
    </QueryClientProvider>
  );
}

function banco(respostas: Record<string, unknown | ((args?: Record<string, unknown>) => unknown)>) {
  h.rpc.mockImplementation((nome: string, args?: Record<string, unknown>) => {
    if (!(nome in respostas)) return Promise.resolve({ data: null, error: { message: `função inesperada: ${nome}` } });
    const r = respostas[nome];
    const valor = typeof r === 'function' ? (r as (a?: Record<string, unknown>) => unknown)(args) : r;
    if (valor instanceof Error) {
      const codigo = (valor as Error & { code?: string }).code;
      return Promise.resolve({ data: null, error: { message: valor.message, code: codigo } });
    }
    return Promise.resolve({ data: valor, error: null });
  });
}

const erroDoServidor = (mensagem: string, code?: string) => Object.assign(new Error(mensagem), { code });

function convite(extra: Partial<ConviteDaEquipe> = {}): ConviteDaEquipe {
  return {
    id: 'c1', convidador_id: 'a', convidador_nome: 'Helena Prado', convidado_id: 'b', convidado_nome: 'Paula Nunes', tipo: 'amigo', origem: 'link',
    situacao: 'concluido', criado_em: '2026-12-02T15:00:00Z', valido_ate: '2027-01-31', primeira_sessao_em: '2026-12-09', concluido_em: '2026-12-09',
    valor_convidador: 100, valor_convidado: 50, registrado_por_nome: null, motivo: null, ...extra,
  };
}

const LISTA: ConviteDaEquipe[] = [
  convite(),
  convite({ id: 'c2', convidado_nome: 'Tiago Pires', situacao: 'aguardando', criado_em: '2026-12-14T15:00:00Z', valido_ate: '2027-02-12', valor_convidador: null, valor_convidado: null }),
  convite({ id: 'c3', convidador_nome: 'Marcos Teixeira', convidado_nome: 'Clara Rocha', tipo: 'familiar', criado_em: '2026-12-10T15:00:00Z' }),
  convite({ id: 'c4', convidador_nome: 'Lúcia Fontes', convidado_nome: 'Davi Moreira', situacao: 'aguardando', criado_em: '2026-12-20T15:00:00Z', valido_ate: '2027-02-18', valor_convidador: null, valor_convidado: null }),
  convite({ id: 'c5', convidador_nome: 'Sérgio Lopes', convidado_nome: 'Camila Duarte', tipo: 'familiar', origem: 'equipe', registrado_por_nome: 'Ana Souza', situacao: 'aguardando', criado_em: '2026-12-22T15:00:00Z', valido_ate: '2027-02-22', valor_convidador: null, valor_convidado: null }),
  convite({ id: 'c6', convidador_nome: 'Beatriz Lima', convidado_nome: 'Rodrigo Alves', situacao: 'em_fila', valor_convidador: null, valor_convidado: 50 }),
  convite({ id: 'c7', convidador_nome: 'Beatriz Lima', convidado_nome: 'Ana Moura', situacao: 'vencido', valor_convidador: null, valor_convidado: null }),
];

function dados(extra: Partial<ConvitesDaEquipe> = {}): ConvitesDaEquipe {
  return {
    programa_existe: true, programa_ativo: true, convites_ativo: true, e_dono: true, pode_ver_valores: true, convites: LISTA,
    resumo: { criados_no_mes: 9, primeiras_sessoes_no_mes: 6, bonus_pagos_no_mes: 900, custo_por_cliente_novo: 30 },
    ...extra,
  };
}

beforeEach(() => {
  h.rpc.mockReset();
  h.sucesso.mockReset();
  h.erro.mockReset();
});

describe('Aba Convites', () => {
  it('mostra os quatro números e os convites mais recentes, com o custo por cliente novo', async () => {
    banco({ bonus_convites_da_equipe: dados() });
    render(noQuery(<ConvitesDosClientes />));
    const resumo = await screen.findByRole('group', { name: 'Resumo dos convites' });
    expect(within(resumo).getByText('Convites usados neste mês')).toBeInTheDocument();
    expect(within(resumo).getByText('9')).toBeInTheDocument();
    expect(within(resumo).getByText('Chegaram à 1ª sessão')).toBeInTheDocument();
    expect(within(resumo).getByText('neste mês · 4 ainda aguardando')).toBeInTheDocument();
    expect(within(resumo).getByText('900')).toBeInTheDocument();
    expect(within(resumo).getByText('Custo por cliente novo')).toBeInTheDocument();
    expect(within(resumo).getByText(/R\$\s30/)).toBeInTheDocument();
    expect(within(resumo).getByText(/150 bônus × R\$\s0,20/)).toBeInTheDocument();
  });

  it('a tabela diz quem convidou quem, como entrou, em que ponto está e quanto pagou', async () => {
    banco({ bonus_convites_da_equipe: dados() });
    render(noQuery(<ConvitesDosClientes />));
    const tabela = await screen.findByRole('table', { name: 'Convites feitos pelos clientes' });
    const linha = (nome: string) => within(tabela).getByText(nome).closest('tr') as HTMLElement;
    const primeira = linha('Paula Nunes');
    expect(within(primeira).getByText('Helena Prado')).toBeInTheDocument();
    expect(within(primeira).getByText('Amigo')).toBeInTheDocument();
    expect(within(primeira).getByText('link')).toBeInTheDocument();
    expect(within(primeira).getByText('1ª sessão feita')).toBeInTheDocument();
    expect(within(primeira).getByText('02/12')).toBeInTheDocument();
    expect(within(primeira).getByText('+100 e +50')).toBeInTheDocument();

    const espera = linha('Tiago Pires');
    expect(within(espera).getByText('aguardando · vale até 12/02')).toBeInTheDocument();
    expect(within(espera).getByText('—')).toBeInTheDocument();

    const recepcao = linha('Camila Duarte');
    expect(within(recepcao).getByText('Familiar')).toBeInTheDocument();
    expect(within(recepcao).getByText('registrado pela equipe (Ana Souza)')).toBeInTheDocument();
  });

  it('mostra cinco convites e abre o resto em "Ver todos"', async () => {
    banco({ bonus_convites_da_equipe: dados() });
    render(noQuery(<ConvitesDosClientes />));
    const tabela = await screen.findByRole('table', { name: 'Convites feitos pelos clientes' });
    expect(within(tabela).getAllByRole('row')).toHaveLength(6);
    expect(screen.getByText('Mostrando 5 de 7 convites')).toBeInTheDocument();
    expect(within(tabela).queryByText('Rodrigo Alves')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ver todos' }));
    expect(within(tabela).getAllByRole('row')).toHaveLength(8);
    expect(within(tabela).getByText('1ª sessão feita · bônus no mês seguinte')).toBeInTheDocument();
    expect(within(tabela).getByText(/venceu em/)).toBeInTheDocument();
    expect(screen.getByText('7 convites')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver menos' }));
    expect(within(tabela).getAllByRole('row')).toHaveLength(6);
  });

  it('a recepção vê quem convidou quem, sem valores, sem custo e sem cancelar', async () => {
    banco({
      bonus_convites_da_equipe: dados({
        e_dono: false, pode_ver_valores: false,
        convites: LISTA.map(c => ({ ...c, valor_convidador: null, valor_convidado: null })),
        resumo: { criados_no_mes: 9, primeiras_sessoes_no_mes: 6, bonus_pagos_no_mes: null, custo_por_cliente_novo: null },
      }),
    });
    render(noQuery(<ConvitesDosClientes />));
    const tabela = await screen.findByRole('table', { name: 'Convites feitos pelos clientes' });
    expect(within(tabela).queryByRole('columnheader', { name: 'Bônus' })).toBeNull();
    expect(within(tabela).queryByRole('button', { name: /Cancelar o convite/ })).toBeNull();
    expect(screen.queryByText('Custo por cliente novo')).toBeNull();
    expect(screen.queryByText('Bônus pagos em convites')).toBeNull();
    expect(screen.getByText(/Você vê quem convidou quem para ajudar no registro/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Registrar quem indicou' })).toBeInTheDocument();
  });

  it('cliente que a pessoa não pode ver aparece sem nome, nunca em branco', async () => {
    banco({ bonus_convites_da_equipe: dados({ convites: [convite({ convidador_nome: null, convidado_nome: null })] }) });
    render(noQuery(<ConvitesDosClientes />));
    const tabela = await screen.findByRole('table', { name: 'Convites feitos pelos clientes' });
    expect(within(tabela).getAllByText('Cliente de outro profissional')).toHaveLength(2);
  });

  it('convites desligados: o administrador vê o aviso e o caminho para as regras', async () => {
    banco({ bonus_convites_da_equipe: dados({ convites_ativo: false, convites: [] }) });
    render(noQuery(<ConvitesDosClientes />));
    expect(await screen.findByText(/Os convites estão desligados\. O link não vale/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Abrir as regras dos bônus' })).toHaveAttribute('href', '/configuracoes/bonus');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Registrar quem indicou' })).toBeNull();
  });

  it('convites desligados para quem não é o administrador: só o aviso, sem link para as regras', async () => {
    banco({ bonus_convites_da_equipe: dados({ convites_ativo: false, e_dono: false, convites: [] }) });
    render(noQuery(<ConvitesDosClientes />));
    expect(await screen.findByText('Os convites estão desligados.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Abrir as regras dos bônus' })).toBeNull();
  });

  it('sem nenhum convite ainda, explica onde eles vão aparecer', async () => {
    banco({ bonus_convites_da_equipe: dados({ convites: [], resumo: { criados_no_mes: 0, primeiras_sessoes_no_mes: 0, bonus_pagos_no_mes: 0, custo_por_cliente_novo: null } }) });
    render(noQuery(<ConvitesDosClientes />));
    expect(await screen.findByText(/Ainda não há convites/)).toBeInTheDocument();
    expect(screen.getByText('aparece quando o primeiro convite do mês pagar')).toBeInTheDocument();
  });

  it('erro do servidor: mostra o aviso e deixa tentar de novo', async () => {
    banco({ bonus_convites_da_equipe: erroDoServidor('falhou') });
    render(noQuery(<ConvitesDosClientes />));
    expect(await screen.findByText(/Não consegui carregar os convites agora/)).toBeInTheDocument();
    banco({ bonus_convites_da_equipe: dados() });
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('table', { name: 'Convites feitos pelos clientes' })).toBeInTheDocument();
  });
});

describe('Cancelar um convite', () => {
  it('pede o motivo, cancela pelo servidor e avisa', async () => {
    banco({ bonus_convites_da_equipe: dados(), bonus_convite_cancelar: { situacao: 'cancelado' } });
    render(noQuery(<ConvitesDosClientes />));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar o convite de Tiago Pires' }));
    const janela = await screen.findByRole('dialog');
    fireEvent.click(within(janela).getByRole('button', { name: 'Cancelar o convite' }));
    expect(await within(janela).findByText(/Escreva o motivo, de 3 a 120 letras/)).toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalledWith('bonus_convite_cancelar', expect.anything());

    fireEvent.change(within(janela).getByLabelText('Motivo (obrigatório)'), { target: { value: 'Registro duplicado' } });
    fireEvent.click(within(janela).getByRole('button', { name: 'Cancelar o convite' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('bonus_convite_cancelar', { p_convite: 'c2', p_motivo: 'Registro duplicado' }));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledWith('Convite cancelado.'));
  });

  it('só os convites que ainda esperam têm o botão Cancelar', async () => {
    banco({ bonus_convites_da_equipe: dados() });
    render(noQuery(<ConvitesDosClientes />));
    const tabela = await screen.findByRole('table', { name: 'Convites feitos pelos clientes' });
    expect(within(tabela).getAllByRole('button', { name: /Cancelar o convite de/ })).toHaveLength(3);
    expect(within(tabela.querySelectorAll('tr')[1] as HTMLElement).queryByRole('button')).toBeNull();
  });

  it('se o servidor recusar, mostra o motivo em palavras e mantém a janela aberta', async () => {
    banco({ bonus_convites_da_equipe: dados(), bonus_convite_cancelar: erroDoServidor('convite_ja_resolvido', 'P0001') });
    render(noQuery(<ConvitesDosClientes />));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar o convite de Tiago Pires' }));
    const janela = await screen.findByRole('dialog');
    fireEvent.change(within(janela).getByLabelText('Motivo (obrigatório)'), { target: { value: 'Registro duplicado' } });
    fireEvent.click(within(janela).getByRole('button', { name: 'Cancelar o convite' }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith('Este convite já foi resolvido e não pode mais ser cancelado.'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('Registrar quem indicou', () => {
  const CAMILA: ClienteDaBusca = { id: 'camila', nome: 'Camila Duarte', profissional_nome: 'Rodrigo Alves' };
  const SERGIO: ClienteDaBusca = { id: 'sergio', nome: 'Sérgio Lopes', profissional_nome: null };

  function bancoDaBusca(extra: Record<string, unknown> = {}) {
    banco({
      bonus_convites_da_equipe: dados(),
      bonus_convite_buscar: (args?: Record<string, unknown>) => (args?.p_modo === 'convidado' ? [CAMILA] : [SERGIO]),
      ...extra,
    });
  }

  async function escolher(janela: HTMLElement, rotulo: string, digitado: string, nome: RegExp) {
    fireEvent.change(within(janela).getByLabelText(rotulo), { target: { value: digitado } });
    fireEvent.click(await within(janela).findByRole('button', { name: nome }, { timeout: 3000 }));
  }

  it('busca o cliente novo e quem indicou, e registra com o tipo e o motivo', async () => {
    bancoDaBusca({ bonus_convite_registrar_indicacao: { id: 'novo' } });
    render(noQuery(<ConvitesDosClientes />));
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar quem indicou' }));
    const janela = await screen.findByRole('dialog');
    await escolher(janela, 'Cliente novo, que veio por indicação', 'cam', /Camila Duarte/);
    await escolher(janela, 'Quem indicou', 'sér', /Sérgio Lopes/);
    fireEvent.click(within(janela).getByRole('button', { name: 'Familiar' }));
    fireEvent.change(within(janela).getByLabelText('Motivo (obrigatório)'), { target: { value: 'Disse na recepção que veio pelo Sérgio, irmão dele.' } });
    fireEvent.click(within(janela).getByRole('button', { name: 'Registrar' }));

    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('bonus_convite_registrar_indicacao', {
      p_convidado: 'camila', p_convidador: 'sergio', p_tipo: 'familiar', p_motivo: 'Disse na recepção que veio pelo Sérgio, irmão dele.',
    }));
    expect(h.rpc).toHaveBeenCalledWith('bonus_convite_buscar', { p_busca: 'cam', p_modo: 'convidado' });
    expect(h.rpc).toHaveBeenCalledWith('bonus_convite_buscar', { p_busca: 'sér', p_modo: 'convidador' });
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledWith('Indicação registrada. Os bônus saem quando a 1ª sessão for marcada como atendida.'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('o tipo nasce como Amigo', async () => {
    bancoDaBusca({ bonus_convite_registrar_indicacao: { id: 'novo' } });
    render(noQuery(<ConvitesDosClientes />));
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar quem indicou' }));
    const janela = await screen.findByRole('dialog');
    expect(within(janela).getByRole('button', { name: 'Amigo' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(janela).getByRole('button', { name: 'Familiar' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('sem preencher nada, mostra o que falta e não chama o servidor', async () => {
    bancoDaBusca();
    render(noQuery(<ConvitesDosClientes />));
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar quem indicou' }));
    const janela = await screen.findByRole('dialog');
    fireEvent.click(within(janela).getByRole('button', { name: 'Registrar' }));
    expect(await within(janela).findByText('Escolha o cliente novo, que veio por indicação.')).toBeInTheDocument();
    expect(within(janela).getByText('Escolha quem indicou.')).toBeInTheDocument();
    expect(within(janela).getByText(/Escreva o motivo, de 3 a 120 letras/)).toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalledWith('bonus_convite_registrar_indicacao', expect.anything());
  });

  it('só pergunta ao servidor com pelo menos duas letras', async () => {
    bancoDaBusca();
    render(noQuery(<ConvitesDosClientes />));
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar quem indicou' }));
    const janela = await screen.findByRole('dialog');
    fireEvent.change(within(janela).getByLabelText('Quem indicou'), { target: { value: 's' } });
    await new Promise(r => setTimeout(r, 450));
    expect(h.rpc).not.toHaveBeenCalledWith('bonus_convite_buscar', expect.anything());
  });

  it('busca sem resultado explica quem aparece na lista', async () => {
    bancoDaBusca({ bonus_convite_buscar: [] });
    render(noQuery(<ConvitesDosClientes />));
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar quem indicou' }));
    const janela = await screen.findByRole('dialog');
    fireEvent.change(within(janela).getByLabelText('Cliente novo, que veio por indicação'), { target: { value: 'zzz' } });
    expect(await within(janela).findByText(/Só aparece quem ainda não fez a 1ª sessão e não entrou por convite/, {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it('o servidor recusa por regra e a tela explica em palavras', async () => {
    bancoDaBusca({ bonus_convite_registrar_indicacao: erroDoServidor('ja_fez_sessao', 'P0001') });
    render(noQuery(<ConvitesDosClientes />));
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar quem indicou' }));
    const janela = await screen.findByRole('dialog');
    await escolher(janela, 'Cliente novo, que veio por indicação', 'cam', /Camila Duarte/);
    await escolher(janela, 'Quem indicou', 'sér', /Sérgio Lopes/);
    fireEvent.change(within(janela).getByLabelText('Motivo (obrigatório)'), { target: { value: 'Disse na recepção' } });
    fireEvent.click(within(janela).getByRole('button', { name: 'Registrar' }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith('Este cliente já fez uma sessão. A indicação só pode ser registrada antes da primeira.'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('dá para trocar o cliente escolhido', async () => {
    bancoDaBusca();
    render(noQuery(<ConvitesDosClientes />));
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar quem indicou' }));
    const janela = await screen.findByRole('dialog');
    await escolher(janela, 'Quem indicou', 'sér', /Sérgio Lopes/);
    fireEvent.click(within(janela).getByRole('button', { name: 'Trocar' }));
    expect(within(janela).getByLabelText('Quem indicou')).toBeInTheDocument();
  });
});

describe('Convites na gaveta do cartão', () => {
  function gaveta(extra: Partial<DadosDaGaveta> = {}): DadosDaGaveta {
    return {
      ativo: true,
      indicado_por: { id: 'c2', convidador_id: 'a', convidador_nome: 'Helena Prado', tipo: 'amigo', origem: 'link', situacao: 'aguardando', valido_ate: '2027-02-12', registrado_por_nome: null, motivo: null },
      convidou: { total: 2, feitas: 1, aguardando: 1 },
      pode_registrar: false,
      ...extra,
    };
  }

  it('mostra por quem foi indicado, até quando vale e quantos ele já convidou', async () => {
    banco({ bonus_convite_da_equipe: gaveta() });
    render(noQuery(<ConviteNaGaveta pacienteId={PACIENTE} nome="Tiago Pires" />));
    const bloco = await screen.findByRole('region', { name: 'Convites do cliente' });
    expect(within(bloco).getByText('Indicado por Helena Prado')).toBeInTheDocument();
    expect(within(bloco).getByText('(amigo, pelo link)')).toBeInTheDocument();
    expect(within(bloco).getByText('falta a 1ª sessão · vale até 12/02')).toBeInTheDocument();
    expect(within(bloco).getByText('convidou 2, 1 com a 1ª sessão feita, 1 aguardando.')).toBeInTheDocument();
    expect(within(bloco).queryByRole('button', { name: 'Registrar quem indicou' })).toBeNull();
    expect(h.rpc).toHaveBeenCalledWith('bonus_convite_da_equipe', { p_paciente_id: PACIENTE });
  });

  it('indicação registrada pela equipe mostra quem registrou e o motivo', async () => {
    banco({ bonus_convite_da_equipe: gaveta({ indicado_por: { id: 'c9', convidador_id: 'a', convidador_nome: 'Sérgio Lopes', tipo: 'familiar', origem: 'equipe', situacao: 'aguardando', valido_ate: '2027-02-22', registrado_por_nome: 'Ana Souza', motivo: 'Disse na recepção' }, convidou: null }) });
    render(noQuery(<ConviteNaGaveta pacienteId={PACIENTE} nome="Camila Duarte" />));
    expect(await screen.findByText('(familiar, registrado pela equipe)')).toBeInTheDocument();
    expect(screen.getByText('Registrado por Ana Souza · motivo: Disse na recepção')).toBeInTheDocument();
  });

  it('antes da 1ª sessão e sem indicação, oferece registrar quem indicou, com o cliente já escolhido', async () => {
    banco({
      bonus_convite_da_equipe: gaveta({ indicado_por: null, convidou: null, pode_registrar: true }),
      bonus_convite_buscar: [{ id: 'sergio', nome: 'Sérgio Lopes', profissional_nome: null }],
      bonus_convite_registrar_indicacao: { id: 'novo' },
      bonus_convites_da_equipe: dados(),
    });
    render(noQuery(<ConviteNaGaveta pacienteId={PACIENTE} nome="Camila Duarte" />));
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar quem indicou' }));
    const janela = await screen.findByRole('dialog');
    expect(within(janela).getByText('Camila Duarte')).toBeInTheDocument();
    expect(within(janela).queryByRole('button', { name: 'Trocar' })).toBeNull();
    fireEvent.change(within(janela).getByLabelText('Quem indicou'), { target: { value: 'sér' } });
    fireEvent.click(await within(janela).findByRole('button', { name: /Sérgio Lopes/ }, { timeout: 3000 }));
    fireEvent.change(within(janela).getByLabelText('Motivo (obrigatório)'), { target: { value: 'Disse na recepção' } });
    fireEvent.click(within(janela).getByRole('button', { name: 'Registrar' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('bonus_convite_registrar_indicacao', {
      p_convidado: PACIENTE, p_convidador: 'sergio', p_tipo: 'amigo', p_motivo: 'Disse na recepção',
    }));
  });

  it('sem convites ligados, sem permissão ou sem nada a mostrar, o bloco não aparece', async () => {
    banco({ bonus_convite_da_equipe: { ativo: false } });
    const a = render(noQuery(<ConviteNaGaveta pacienteId={PACIENTE} nome="Tiago Pires" />));
    await waitFor(() => expect(h.rpc).toHaveBeenCalled());
    expect(a.container.querySelector('section')).toBeNull();
    a.unmount();

    banco({ bonus_convite_da_equipe: erroDoServidor('Este cartão não está disponível para você.', '42501') });
    const b = render(noQuery(<ConviteNaGaveta pacienteId={PACIENTE} nome="Tiago Pires" />));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledTimes(2));
    expect(b.container.querySelector('section')).toBeNull();
    b.unmount();

    banco({ bonus_convite_da_equipe: gaveta({ indicado_por: null, convidou: { total: 0, feitas: 0, aguardando: 0 }, pode_registrar: false }) });
    const c = render(noQuery(<ConviteNaGaveta pacienteId={PACIENTE} nome="Tiago Pires" />));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledTimes(3));
    expect(c.container.querySelector('section')).toBeNull();
  });
});

describe('Páginas que abrem a aba Convites', () => {
  it('a página dos cartões abre em ?visao=convites, sem o seletor de clínica toda', async () => {
    banco({ bonus_convites_da_equipe: dados() });
    render(noQuery(<CartoesDosClientes />, '/cartoes-dos-clientes?visao=convites'));
    expect(await screen.findByRole('heading', { name: 'Convites dos clientes' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Convites' })).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByRole('table', { name: 'Convites feitos pelos clientes' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Quais clientes mostrar' })).toBeNull();
    expect(h.rpc).not.toHaveBeenCalledWith('cartoes_da_equipe', expect.anything());
  });

  it('a recepção vê a seção Convites embaixo das trocas', async () => {
    banco({
      bonus_trocas_da_equipe: { programa_existe: true, programa_ativo: true, e_dono: false, pendentes: [], recentes: [], resumo: { para_entregar: 0, entregues_no_mes: 0, bonus_entregues_no_mes: 0, por_item: {}, em_circulacao: null, valor_do_bonus: null } },
      bonus_convites_da_equipe: dados({ e_dono: false, pode_ver_valores: false, resumo: { criados_no_mes: 9, primeiras_sessoes_no_mes: 6, bonus_pagos_no_mes: null, custo_por_cliente_novo: null } }),
    });
    render(noQuery(<PaginaDeTrocasDeBonus />));
    expect(await screen.findByRole('heading', { name: 'Convites dos clientes' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Registrar quem indicou' })).toBeInTheDocument();
  });
});

describe('Regras dos convites (administrador)', () => {
  function programa(extra: Partial<ProgramaDeBonus> = {}): ProgramaDeBonus {
    return {
      id: 'p1', ativo: true, desde: '2026-12-01', validade_meses: 12, teto_mensal: 200, desconto_maximo_pct: 10, pedido_validade_dias: 7, valor_do_bonus: 0.2,
      v_carimbo: 5, v_mes_completo: 20, v_mes_sem_faltar: 15, v_pagamento: 5, max_pagamentos_mes: 8,
      v_nivel_bronze: 50, v_nivel_prata: 100, v_nivel_ouro: 200, v_nivel_platina: 300, v_nivel_diamante: 500, meta: 6,
      convites_ativo: false, v_convite_amigo: 100, v_convite_familiar: 100, v_convite_convidado: 50, convite_quando: 'atendida',
      convites_por_mes: 5, convite_validade_dias: 60, convite_exige_sessao: true, ...extra,
    };
  }
  const ITENS: ItemDoCatalogo[] = [
    { id: 'i1', nome: 'Café', descricao: null, tipo: 'brinde', custo: 30, desconto_pct: null, quem_entrega: 'Recepção', limite_qtd: null, limite_periodo: null, ativo: true, ordem: 1 },
  ];
  const com = (p: Partial<ProgramaDeBonus> = {}): ProgramaComCatalogo => ({ programa: programa(p), itens: ITENS });
  const abrir = () => render(noQuery(<ConfiguracoesBonus />, '/configuracoes/bonus'));

  it('mostra os valores de exemplo, nasce desligado e faz as contas de custo', async () => {
    banco({ bonus_programa_obter: com() });
    abrir();
    expect(await screen.findByRole('heading', { name: 'Convidar amigos e familiares' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Convites ligados' })).not.toBeChecked();
    expect(screen.getByLabelText('Quem convida um amigo ganha', { exact: false })).toHaveValue('100');
    expect(screen.getByLabelText('Quem convida um familiar ganha', { exact: false })).toHaveValue('100');
    expect(screen.getByLabelText('Quem é convidado ganha', { exact: false })).toHaveValue('50');
    expect(screen.getByLabelText('Convites premiados por mês', { exact: false })).toHaveValue('5');
    expect(screen.getByLabelText('O convite vale por', { exact: false })).toHaveValue('60');
    expect(screen.getByRole('switch', { name: 'Só convida quem já fez uma sessão' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Sessão atendida' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Atendida e paga' })).toHaveAttribute('aria-pressed', 'false');

    const custos = screen.getByRole('region', { name: 'Quanto os convites custam' });
    expect(within(custos).getByText('100 para quem convidou + 50 para o convidado = 150 bônus')).toBeInTheDocument();
    expect(within(custos).getByText(/R\$\s30(?!\d)/)).toBeInTheDocument();
    expect(within(custos).getByText(/R\$\s300/)).toBeInTheDocument();
    expect(within(custos).getByText(/R\$\s150/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Quem vê o quê nos convites' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'O caminho do convite' })).toBeInTheDocument();
  });

  it('mexer no valor atualiza a conta na hora', async () => {
    banco({ bonus_programa_obter: com() });
    abrir();
    fireEvent.change(await screen.findByLabelText('Quem convida um familiar ganha', { exact: false }), { target: { value: '120' } });
    const custos = screen.getByRole('region', { name: 'Quanto os convites custam' });
    expect(within(custos).getByText('120 para quem convidou + 50 para o convidado = 170 bônus')).toBeInTheDocument();
    expect(within(custos).getByText('5 convites premiados × 170 bônus')).toBeInTheDocument();
  });

  it('o passo a passo muda com "Atendida e paga"', async () => {
    banco({ bonus_programa_obter: com() });
    abrir();
    const passos = await screen.findByRole('region', { name: 'O caminho do convite' });
    expect(within(passos).getByText(/O profissional marca como atendida\. Passou o prazo \(60 dias\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Atendida e paga' }));
    expect(within(passos).getByText(/a cobrança é registrada como paga/)).toBeInTheDocument();
  });

  it('ligar os convites pede confirmação e só então salva, com tudo como número, texto ou chave', async () => {
    banco({ bonus_programa_obter: com(), bonus_programa_salvar: com({ convites_ativo: true }) });
    abrir();
    fireEvent.click(await screen.findByRole('switch', { name: 'Convites ligados' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar regras' }));
    expect(await screen.findByText('Ligar os convites?')).toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalledWith('bonus_programa_salvar', expect.anything());
    fireEvent.click(screen.getByRole('button', { name: 'Ligar e salvar' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('bonus_programa_salvar', {
      p_dados: expect.objectContaining({
        ativo: true, convites_ativo: true, v_convite_amigo: 100, v_convite_familiar: 100, v_convite_convidado: 50, convite_quando: 'atendida',
        convites_por_mes: 5, convite_validade_dias: 60, convite_exige_sessao: true,
      }),
    }));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledWith('Regras salvas.'));
  });

  it('ligar o programa e os convites juntos mostra um aviso só, com as duas coisas', async () => {
    banco({ bonus_programa_obter: com({ ativo: false, desde: null }), bonus_programa_salvar: com({ ativo: true, convites_ativo: true }) });
    abrir();
    fireEvent.click(await screen.findByRole('switch', { name: 'Programa de bônus ligado' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Convites ligados' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar regras' }));
    const aviso = await screen.findByRole('alertdialog');
    expect(within(aviso).getByText('Ligar o programa de bônus?')).toBeInTheDocument();
    expect(within(aviso).getByText(/O programa começa a valer hoje/)).toBeInTheDocument();
    expect(within(aviso).getByText(/Os convites também ficam ligados/)).toBeInTheDocument();
  });

  it('trocar o momento do bônus com os convites já ligados salva direto, sem confirmação', async () => {
    banco({ bonus_programa_obter: com({ convites_ativo: true }), bonus_programa_salvar: com({ convites_ativo: true, convite_quando: 'atendida_paga' }) });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Atendida e paga' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar regras' }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('bonus_programa_salvar', { p_dados: expect.objectContaining({ convites_ativo: true, convite_quando: 'atendida_paga' }) }));
    expect(screen.queryByText('Ligar os convites?')).toBeNull();
  });

  it('número fora da faixa do banco trava o salvamento e diz o que corrigir', async () => {
    banco({ bonus_programa_obter: com() });
    abrir();
    fireEvent.change(await screen.findByLabelText('Convites premiados por mês', { exact: false }), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText('O convite vale por', { exact: false }), { target: { value: '400' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar regras' }));
    expect(await screen.findByText('Antes de salvar, corrija:')).toBeInTheDocument();
    expect(screen.getAllByText('Convites premiados por mês: informe um número inteiro de 1 a 50.').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Validade do convite: informe um número inteiro de 7 a 365.').length).toBeGreaterThan(0);
    expect(h.rpc).not.toHaveBeenCalledWith('bonus_programa_salvar', expect.anything());
  });

  it('servidor mais antigo, sem os campos novos: valem os padrões e nada aparece como alterado', async () => {
    const antigo = programa();
    for (const campo of ['convites_ativo', 'v_convite_amigo', 'v_convite_familiar', 'v_convite_convidado', 'convite_quando', 'convites_por_mes', 'convite_validade_dias', 'convite_exige_sessao'] as const) {
      delete antigo[campo];
    }
    banco({ bonus_programa_obter: { programa: antigo, itens: ITENS } });
    abrir();
    expect(await screen.findByLabelText('Quem convida um amigo ganha', { exact: false })).toHaveValue('100');
    expect(screen.getByRole('switch', { name: 'Convites ligados' })).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Salvar regras' })).toBeDisabled();
  });

  it('com o programa desligado, avisa que os convites só valem com ele ligado', async () => {
    banco({ bonus_programa_obter: com({ ativo: false, desde: null }) });
    abrir();
    expect(await screen.findByText('O programa de bônus está desligado: os convites só valem com ele ligado.')).toBeInTheDocument();
  });
});
