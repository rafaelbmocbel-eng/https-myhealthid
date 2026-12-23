import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const h = vi.hoisted(() => ({ cfg: {}, superAdmin: false, ehEquipe: false, pendentes: 0 }));

vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => ({}) } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'x@y.z' }, loading: false }) }));
vi.mock('@/hooks/useAgenda', () => ({ useAgenda: () => ({ config: h.cfg, saveConfig: vi.fn(), loading: false }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/hooks/useIsSuperAdmin', () => ({
  useIsSuperAdmin: () => h.superAdmin,
  useDonoDoApp: () => ({ ehDono: h.superAdmin, carregando: false }),
}));
vi.mock('@/hooks/useEquipeCientifica', () => ({ useEquipeCientifica: () => ({ ehEquipe: h.ehEquipe, loading: false }) }));
vi.mock('@/hooks/useChancelaPendentes', () => ({ useChancelaPendentes: () => h.pendentes }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/components/NotificationPreferences', () => ({ default: () => null }));
vi.mock('@/components/AiCreditsBanner', () => ({ default: () => null }));
vi.mock('@/components/equipe/EquipeManager', () => ({ default: () => null }));
vi.mock('@/components/configuracoes/ConfigClinica', () => ({ default: () => null }));
vi.mock('@/components/configuracoes/TurnosEditor', () => ({ default: () => null }));
vi.mock('@/components/configuracoes/AusenciasManager', () => ({ default: () => null }));
vi.mock('@/components/configuracoes/PerfilProfissionalCard', () => ({ default: () => null }));
vi.mock('@/components/configuracoes/AtalhosHomeEditor', () => ({ default: () => null }));
vi.mock('@/components/configuracoes/NotificacoesInteligentes', () => ({ default: () => null }));
vi.mock('@/components/configuracoes/BackfillMyIdEfi', () => ({ default: () => null }));
vi.mock('@/components/configuracoes/RecompensasManager', () => ({ default: () => null }));
vi.mock('@/components/configuracoes/VitrineConfig', () => ({ default: () => null }));

import Configuracoes from '@/pages/Configuracoes';

function montar(rota = '/configuracoes') {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[rota]}>
        <Routes>
          <Route path="/configuracoes" element={<Configuracoes />} />
          <Route path="/exercicios" element={<p>tela exercícios</p>} />
          <Route path="/chancela" element={<p>tela chancela</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const larguraOriginal = window.innerWidth;
const larguraDaTela = (px: number) => { Object.defineProperty(window, 'innerWidth', { value: px, configurable: true, writable: true }); };

beforeEach(() => { window.scrollTo = vi.fn(); });
afterEach(() => { cleanup(); larguraDaTela(larguraOriginal); h.superAdmin = false; h.ehEquipe = false; h.pendentes = 0; });

describe('Configurações no celular: lista de seções', () => {
  it('mostra as seções em grupos, cada uma com uma linha de explicação, e não as abas', () => {
    larguraDaTela(390);
    montar();
    ['Consultório', 'Clientes', 'Conteúdo', 'Conta e app'].forEach(g => expect(screen.getByRole('region', { name: g })).toBeInTheDocument());
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByRole('button', { name: /Equipe.*Quem atende com você/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Avisos.*Quais avisos você recebe/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Exportar dados/ })).toBeInTheDocument();
    expect(screen.getByText('Sobre')).toBeInTheDocument();
  });

  it('tocar numa seção abre só ela, com "Configurações" para voltar à lista', () => {
    larguraDaTela(390);
    montar();
    fireEvent.click(screen.getByRole('button', { name: /Equipe.*Quem atende com você/ }));
    expect(screen.queryByRole('region', { name: 'Consultório' })).toBeNull();
    expect(screen.queryByText('Sobre')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Equipe' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Configurações/ }));
    expect(screen.getByRole('region', { name: 'Consultório' })).toBeInTheDocument();
  });

  it('abrir a seção por link direto (?secao=) cai nela e o voltar leva à lista', () => {
    larguraDaTela(390);
    montar('/configuracoes?secao=agenda');
    expect(screen.getByRole('heading', { name: 'Agenda' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Configurações/ }));
    expect(screen.getByRole('region', { name: 'Consultório' })).toBeInTheDocument();
  });

  it('as linhas que são outras telas (Exercícios) levam direto para elas', () => {
    larguraDaTela(390);
    montar();
    fireEvent.click(screen.getByRole('button', { name: /Exercícios/ }));
    expect(screen.getByText('tela exercícios')).toBeInTheDocument();
  });

  it('Chancela aparece na lista com os pendentes só para a equipe científica', () => {
    larguraDaTela(390);
    montar();
    expect(screen.queryByRole('button', { name: /Chancela/ })).toBeNull();
    cleanup();
    h.ehEquipe = true;
    h.pendentes = 3;
    montar();
    expect(screen.getByLabelText('3 aguardando chancela')).toHaveTextContent('3');
    fireEvent.click(screen.getByRole('button', { name: /Chancela/ }));
    expect(screen.getByText('tela chancela')).toBeInTheDocument();
  });

  it('no computador e no Fold aberto continuam as abas de antes', () => {
    larguraDaTela(1280);
    montar();
    expect(screen.getByRole('tablist')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Consultório' })).toBeNull();
  });
});
