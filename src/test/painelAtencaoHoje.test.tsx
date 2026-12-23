import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PainelAtencaoHoje from '@/components/hoje/PainelAtencaoHoje';
import type { ClienteEmAtencao, MotivoDoCliente } from '@/lib/atencaoHoje';

const navegar = vi.fn();
vi.mock('react-router-dom', async () => {
  const real = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...real, useNavigate: () => navegar };
});

const estado = {
  carregando: false,
  erro: false,
  totalAtivos: 34,
  visiveis: [] as ClienteEmAtencao[],
  escondidos: [] as ClienteEmAtencao[],
  dispensar: vi.fn(),
  dispensando: null as string | null,
  erroAoDispensar: false,
  desfazerTodos: vi.fn(),
  desfazendo: false,
  tentarDeNovo: vi.fn(),
};
vi.mock('@/hooks/useAtencaoHoje', () => ({ useAtencaoHoje: () => estado }));

function motivo(tipo: MotivoDoCliente['tipo'], titulo: string, detalhe = 'Detalhe do motivo.'): MotivoDoCliente {
  const prazo = tipo === 'alerta' ? 'hoje' : tipo === 'piorou' || tipo === 'faltou' ? 'semana' : 'acompanhar';
  return { tipo, prazo, titulo, detalhe, assinatura: `${tipo}:x`, quando: 0 };
}
function cliente(id: string, nome: string, principal: MotivoDoCliente, extras: Partial<ClienteEmAtencao> = {}): ClienteEmAtencao {
  return {
    pacienteId: id, nome, iniciais: nome.slice(0, 2).toUpperCase(), motivos: [principal], principal,
    prazo: principal.prazo, meta: ['MyID 71 · Moderado'], acao: 'abrir', ...extras,
  };
}

const marina = cliente('p1', 'Marina Duarte', motivo('alerta', 'Marcou sinal de alerta no MyID de ontem'));
const joana = cliente('p2', 'Joana Ferreira', motivo('faltou', 'Faltou e não remarcou'), { acao: 'remarcar' });
const paulo = cliente('p3', 'Paulo Ribeiro', motivo('sem', 'Sem sessão há 31 dias'));

function abrir() {
  return render(<MemoryRouter><PainelAtencaoHoje /></MemoryRouter>);
}

beforeEach(() => {
  Object.assign(estado, {
    carregando: false, erro: false, totalAtivos: 34, visiveis: [marina, joana, paulo], escondidos: [],
    dispensando: null, erroAoDispensar: false, desfazendo: false,
  });
  vi.clearAllMocks();
});

describe('PainelAtencaoHoje', () => {
  it('mostra o resumo, os filtros com contagem e um cartão por cliente', () => {
    abrir();
    expect(screen.getByRole('heading', { name: 'Quem precisa de atenção hoje' })).toBeInTheDocument();
    expect(screen.getByText('3 de 34 clientes ativos.')).toBeInTheDocument();
    const filtros = screen.getByRole('group', { name: 'Filtrar por motivo' });
    expect(within(filtros).getByRole('button', { name: /Todos\s*3/ })).toHaveAttribute('aria-pressed', 'true');
    expect(within(filtros).getByRole('button', { name: /Sinal de alerta\s*1/ })).toBeInTheDocument();
    expect(within(filtros).getByRole('button', { name: /Piorou\s*0/ })).toBeInTheDocument();
    expect(screen.getByText('Marina Duarte')).toBeInTheDocument();
    expect(screen.getByText('Ver hoje')).toBeInTheDocument();
    expect(screen.getByText('Ver esta semana')).toBeInTheDocument();
    expect(screen.getByText('Acompanhar')).toBeInTheDocument();
  });

  it('o filtro mostra só quem tem o motivo e avisa quando ninguém tem', () => {
    abrir();
    fireEvent.click(screen.getByRole('button', { name: /Faltou\s*1/ }));
    expect(screen.getByText('Joana Ferreira')).toBeInTheDocument();
    expect(screen.queryByText('Marina Duarte')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Piorou\s*0/ }));
    expect(screen.getByText('Ninguém com esse motivo agora.')).toBeInTheDocument();
  });

  it('"Já vi" guarda a marcação daquele cliente', () => {
    abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Já vi: Marina Duarte' }));
    expect(estado.dispensar).toHaveBeenCalledWith(marina);
  });

  it('abre o cliente na aba do MyID quando o motivo vem do MyID, e remarca pela agenda quando faltou', () => {
    abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir cliente: Marina Duarte' }));
    expect(navegar).toHaveBeenLastCalledWith('/pacientes/p1?tab=identidade&sub=myid');
    fireEvent.click(screen.getByRole('button', { name: 'Remarcar: Joana Ferreira' }));
    expect(navegar).toHaveBeenLastCalledWith('/agenda?novo=1&paciente=p2');
    fireEvent.click(screen.getByRole('button', { name: 'Abrir cliente: Paulo Ribeiro' }));
    expect(navegar).toHaveBeenLastCalledWith('/pacientes/p3');
  });

  it('mostra os 10 primeiros e libera o resto em "Ver todos"', () => {
    estado.visiveis = Array.from({ length: 13 }, (_, i) => cliente(`c${i}`, `Cliente ${String(i).padStart(2, '0')}`, motivo('sem', 'Sem sessão há 31 dias')));
    abrir();
    expect(screen.getAllByRole('listitem')).toHaveLength(10);
    fireEvent.click(screen.getByRole('button', { name: 'Ver todos (13)' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(13);
  });

  it('conta os escondidos e permite desfazer', () => {
    estado.escondidos = [paulo, joana];
    estado.visiveis = [marina];
    abrir();
    expect(screen.getByText('2 clientes escondidos por 7 dias.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect(estado.desfazerTodos).toHaveBeenCalledTimes(1);
  });

  it('sem ninguém na lista, diz isso em vez de sumir', () => {
    estado.visiveis = [];
    abrir();
    expect(screen.getByText('Ninguém precisa de atenção agora.')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Filtrar por motivo' })).not.toBeInTheDocument();
  });

  it('se não conseguiu montar a lista, avisa e deixa tentar de novo (nunca esconde em silêncio)', () => {
    estado.erro = true;
    abrir();
    expect(screen.getByText(/Não consegui montar a lista/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(estado.tentarDeNovo).toHaveBeenCalledTimes(1);
  });

  it('"Como a lista é montada" abre as regras', () => {
    abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Como a lista é montada' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Quem sumiu há mais tempo fica em "Clientes que sumiram"/)).toBeInTheDocument();
  });
});
