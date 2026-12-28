import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({ signOut: vi.fn(), agenda: 0, vitrine: 0, chancela: 0, trocas: 0, papel: null as 'dono' | 'profissional' | 'recepcao' | null, modulos: true }));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ signOut: h.signOut }) }));
vi.mock('@/hooks/useIsSuperAdmin', () => ({
  useIsSuperAdmin: () => false,
  useDonoDoApp: () => ({ ehDono: false, carregando: false }),
}));
vi.mock('@/hooks/useAgendamentoNotifications', () => ({ useAgendamentoNotifications: () => ({ pendingCount: h.agenda, clearCount: vi.fn() }) }));
vi.mock('@/hooks/useServicosAtivos', () => ({ useServicosAtivos: () => ({ servicos: {} }) }));
vi.mock('@/hooks/useVitrineNotifications', () => ({ useVitrineNotifications: () => ({ pendingCount: h.vitrine }) }));
vi.mock('@/hooks/usePlanoAtivo', () => ({ usePlanoAtivo: () => ({ data: null }), temAcessoModulo: () => h.modulos }));
vi.mock('@/hooks/useChancelaPendentes', () => ({ useChancelaPendentes: () => h.chancela }));
vi.mock('@/hooks/useClinicaContext', () => ({ useClinicaContext: () => ({ contexto: h.papel ? { papel: h.papel } : null }) }));
vi.mock('@/hooks/useBonusDaEquipe', () => ({ useTrocasPendentes: () => h.trocas }));

import MobileBottomNav from '@/components/MobileBottomNav';

function abrir(rota: string) {
  return render(
    <MemoryRouter initialEntries={[rota]}>
      <MobileBottomNav />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  h.signOut.mockReset();
  h.agenda = 0;
  h.vitrine = 0;
  h.chancela = 0;
  h.trocas = 0;
  h.papel = null;
  h.modulos = true;
});
afterEach(() => cleanup());

describe('Barra de baixo do profissional (celular)', () => {
  it('tem as quatro abas fixas e a aba "Mais", com letra de 11 px', () => {
    abrir('/hoje');
    const nav = screen.getByRole('navigation', { name: 'Navegação principal' });
    expect(within(nav).getAllByRole('link').map(a => a.textContent)).toEqual(['Hoje', 'Agenda', 'Pacientes', 'Zap']);
    expect(within(nav).getByRole('button', { name: /Mais/ })).toBeInTheDocument();
    for (const rotulo of ['Hoje', 'Agenda', 'Pacientes', 'Zap', 'Mais']) {
      expect(within(nav).getByText(rotulo)).toHaveClass('text-[11px]');
    }
  });

  it('marca a aba da tela em que a pessoa está', () => {
    abrir('/hoje');
    expect(screen.getByRole('link', { name: 'Hoje' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Agenda' })).not.toHaveAttribute('aria-current');
  });

  it('o Zap abre a caixa de entrada e a aba fica marcada em qualquer tela do CRM', () => {
    abrir('/crm');
    const zap = screen.getByRole('link', { name: 'Zap' });
    expect(zap).toHaveAttribute('href', '/crm/inbox');
    expect(zap).toHaveAttribute('aria-current', 'page');
  });

  it('"Mais" abre a lista com o resto do menu e a saída da conta', () => {
    abrir('/hoje');
    fireEvent.click(screen.getByRole('button', { name: /Mais/ }));
    const folha = screen.getByRole('dialog');
    for (const rotulo of ['Vitrine', 'Configurações', 'Financeiro', 'Minhas vendas', 'Notas fiscais']) {
      expect(within(folha).getByRole('link', { name: new RegExp(rotulo) })).toBeInTheDocument();
    }
    expect(within(folha).getByRole('link', { name: /Configurações/ })).toHaveAttribute('href', '/configuracoes');
    expect(within(folha).getByRole('button', { name: 'Sair da conta' })).toBeInTheDocument();
  });

  it('"Sair da conta" sai de verdade', () => {
    abrir('/hoje');
    fireEvent.click(screen.getByRole('button', { name: /Mais/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Sair da conta' }));
    expect(h.signOut).toHaveBeenCalledTimes(1);
  });

  it('a aba "Mais" fica marcada quando a tela é uma das que moram nela', () => {
    abrir('/configuracoes');
    expect(screen.getByRole('button', { name: /Mais/ }).className).toContain('text-primary');
    cleanup();
    abrir('/agenda');
    expect(screen.getByRole('button', { name: /Mais/ }).className).not.toContain('text-primary');
  });

  it('avisos de Vitrine e de chancela somam no "Mais" e aparecem em cada item', () => {
    h.vitrine = 2;
    h.chancela = 3;
    abrir('/hoje');
    expect(within(screen.getByRole('button', { name: /Mais/ })).getByText('5')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Mais/ }));
    const folha = screen.getByRole('dialog');
    expect(within(within(folha).getByRole('link', { name: /Vitrine/ })).getByText('2')).toBeInTheDocument();
    expect(within(within(folha).getByRole('link', { name: /Configurações/ })).getByText('3')).toBeInTheDocument();
  });

  it('pedidos pendentes da agenda aparecem na aba Agenda', () => {
    h.agenda = 4;
    abrir('/hoje');
    expect(within(screen.getByRole('link', { name: /Agenda/ })).getByText('4')).toBeInTheDocument();
  });

  it('"Mais" mostra a Equipe da clínica só para quem administra uma clínica', () => {
    abrir('/hoje');
    fireEvent.click(screen.getByRole('button', { name: /Mais/ }));
    expect(within(screen.getByRole('dialog')).queryByRole('link', { name: /Equipe da clínica/ })).toBeNull();
    cleanup();
    h.papel = 'dono';
    abrir('/hoje');
    fireEvent.click(screen.getByRole('button', { name: /Mais/ }));
    expect(within(screen.getByRole('dialog')).getByRole('link', { name: /Equipe da clínica/ })).toHaveAttribute('href', '/equipe-da-clinica');
  });

  it('o que o plano não libera não aparece nem na barra nem no "Mais"', () => {
    h.modulos = false;
    abrir('/hoje');
    const nav = screen.getByRole('navigation', { name: 'Navegação principal' });
    expect(within(nav).getAllByRole('link').map(a => a.textContent)).toEqual(['Hoje']);
    fireEvent.click(screen.getByRole('button', { name: /Mais/ }));
    const folha = screen.getByRole('dialog');
    expect(within(folha).queryByRole('link', { name: /Vitrine/ })).toBeNull();
    expect(within(folha).getByRole('link', { name: /Configurações/ })).toBeInTheDocument();
  });
});

import MenuDoApp from '@/components/MenuDoApp';

describe('Menu completo (logo no topo)', () => {
  function abrirMenu(rota = '/pacientes') {
    return render(
      <MemoryRouter initialEntries={[rota]}>
        <MenuDoApp open onOpenChange={vi.fn()} />
      </MemoryRouter>,
    );
  }

  it('lista todas as áreas do menu de antes, inclusive as que ficam na barra de baixo', () => {
    abrirMenu();
    const menu = screen.getByRole('navigation', { name: 'Menu completo' });
    expect(within(menu).getAllByRole('link').map(a => a.textContent)).toEqual([
      'Hoje', 'Agenda', 'Pacientes', 'Cartões', 'Aplicações', 'Zap', 'Financeiro',
      'Minhas vendas', 'Notas fiscais', 'Minha clínica', 'Controle CASSI', 'Vitrine', 'Configurações',
    ]);
    expect(within(menu).getByRole('link', { name: 'Cartões' })).toHaveAttribute('href', '/cartoes-dos-clientes');
    expect(within(menu).getByRole('link', { name: 'Zap' })).toHaveAttribute('href', '/crm/inbox');
    expect(within(menu).getByRole('link', { name: 'Financeiro' })).toHaveAttribute('href', '/pacientes?tab=financeiro');
  });

  it('marca a área atual e tem a saída da conta', () => {
    abrirMenu('/pacientes');
    expect(screen.getByRole('link', { name: 'Pacientes' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Hoje' })).not.toHaveAttribute('aria-current');
    fireEvent.click(screen.getByRole('button', { name: 'Sair da conta' }));
    expect(h.signOut).toHaveBeenCalledTimes(1);
  });

  it('mostra os avisos de agenda, Vitrine e chancela', () => {
    h.agenda = 2;
    h.vitrine = 1;
    h.chancela = 3;
    abrirMenu();
    expect(within(screen.getByRole('link', { name: /Agenda/ })).getByText('2')).toBeInTheDocument();
    expect(within(screen.getByRole('link', { name: /Vitrine/ })).getByText('1')).toBeInTheDocument();
    expect(within(screen.getByRole('link', { name: /Configurações/ })).getByText('3')).toBeInTheDocument();
  });

  it('Cartões mostra o aviso das trocas de bônus para entregar', () => {
    h.trocas = 3;
    abrirMenu();
    expect(within(screen.getByRole('link', { name: /Cartões/ })).getByText('3')).toBeInTheDocument();
  });

  it('a recepção não vê Cartões, mas tem a página só das trocas de bônus, com o aviso', () => {
    h.papel = 'recepcao';
    h.trocas = 2;
    abrirMenu();
    const menu = screen.getByRole('navigation', { name: 'Menu completo' });
    expect(within(menu).queryByRole('link', { name: /Cartões/ })).toBeNull();
    const trocas = within(menu).getByRole('link', { name: /Trocas de bônus/ });
    expect(trocas).toHaveAttribute('href', '/trocas-de-bonus');
    expect(within(trocas).getByText('2')).toBeInTheDocument();
  });

  it('quem não é da recepção não vê a página de trocas da recepção', () => {
    h.papel = 'profissional';
    abrirMenu();
    expect(within(screen.getByRole('navigation', { name: 'Menu completo' })).queryByRole('link', { name: /Trocas de bônus/ })).toBeNull();
  });

  it('Notas fiscais é só do administrador da clínica ou de quem atende sozinho', () => {
    const rotulosDoMenu = () => within(screen.getByRole('navigation', { name: 'Menu completo' })).getAllByRole('link').map(a => a.textContent);
    abrirMenu();
    expect(rotulosDoMenu()).toContain('Notas fiscais');
    expect(within(screen.getByRole('navigation', { name: 'Menu completo' })).getByRole('link', { name: 'Notas fiscais' })).toHaveAttribute('href', '/notas-fiscais');
    cleanup();
    h.papel = 'dono';
    abrirMenu();
    expect(rotulosDoMenu()).toContain('Notas fiscais');
    cleanup();
    h.papel = 'profissional';
    abrirMenu();
    expect(rotulosDoMenu()).not.toContain('Notas fiscais');
    cleanup();
    h.papel = 'recepcao';
    abrirMenu();
    expect(rotulosDoMenu()).not.toContain('Notas fiscais');
  });

  it('Equipe da clínica fica depois de Minha clínica e é só do administrador; quem atende sozinho não tem equipe', () => {
    const link = () => within(screen.getByRole('navigation', { name: 'Menu completo' })).queryByRole('link', { name: 'Equipe da clínica' });
    abrirMenu();
    expect(link()).toBeNull();
    cleanup();
    h.papel = 'dono';
    abrirMenu();
    expect(link()).toHaveAttribute('href', '/equipe-da-clinica');
    const rotulos = within(screen.getByRole('navigation', { name: 'Menu completo' })).getAllByRole('link').map(a => a.textContent);
    expect(rotulos.indexOf('Equipe da clínica')).toBe(rotulos.indexOf('Minha clínica') + 1);
    cleanup();
    h.papel = 'profissional';
    abrirMenu();
    expect(link()).toBeNull();
    cleanup();
    h.papel = 'recepcao';
    abrirMenu();
    expect(link()).toBeNull();
  });

  it('o que o plano não libera não aparece', () => {
    h.modulos = false;
    abrirMenu();
    expect(within(screen.getByRole('navigation', { name: 'Menu completo' })).getAllByRole('link').map(a => a.textContent)).toEqual(['Hoje', 'Cartões', 'Minhas vendas', 'Notas fiscais', 'Controle CASSI', 'Configurações']);
  });
});
