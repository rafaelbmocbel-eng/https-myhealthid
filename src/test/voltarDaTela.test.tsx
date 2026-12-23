import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

vi.mock('@/components/AppSidebar', () => ({ default: () => <aside data-testid="menu-lateral" /> }));
vi.mock('@/components/MobileBottomNav', () => ({ default: () => <nav data-testid="barra-de-baixo" /> }));
vi.mock('@/components/MenuDoApp', () => ({
  default: ({ open }: { open: boolean }) => (open ? <div role="dialog" aria-label="Menu completo" /> : null),
}));
vi.mock('@/components/QuickActions', () => ({ default: () => null }));
vi.mock('@/components/ThemeToggle', () => ({ default: () => null }));
vi.mock('@/components/NotificationCenter', () => ({ default: () => null }));
vi.mock('@/components/TrialBanner', () => ({ default: () => null }));
vi.mock('@/components/AudioHealthBanner', () => ({ default: () => null }));
vi.mock('@/components/assistente/BalaoDoAssistente', () => ({ default: () => null }));

import AppLayout from '@/components/AppLayout';
import GlobalBackButton from '@/components/GlobalBackButton';
import { telaPedeSetaDeVoltar } from '@/lib/voltarDaTela';

const larguraOriginal = window.innerWidth;
const matchMediaOriginal = window.matchMedia;

function ondeEstou() {
  const Local = () => <p data-testid="onde">{useLocation().pathname}</p>;
  return <Local />;
}

function telaDoProfissional(caminhos: string[], comBotaoGlobal = false) {
  return render(
    <MemoryRouter initialEntries={caminhos} initialIndex={caminhos.length - 1}>
      <Routes>
        <Route
          path="*"
          element={(
            <>
              <AppLayout><p>conteúdo</p></AppLayout>
              {comBotaoGlobal && <GlobalBackButton />}
              {ondeEstou()}
            </>
          )}
        />
      </Routes>
    </MemoryRouter>,
  );
}

function paginaPublica(caminho: string) {
  return render(
    <MemoryRouter initialEntries={[caminho]}>
      <GlobalBackButton />
    </MemoryRouter>,
  );
}

function historicoCom(tamanho: number) {
  vi.spyOn(window.history, 'length', 'get').mockReturnValue(tamanho);
}

beforeEach(() => {
  window.innerWidth = 375;
  window.matchMedia = ((consulta: string) => ({
    matches: /max-width:\s*(\d+)px/.test(consulta) ? window.innerWidth <= Number(/max-width:\s*(\d+)px/.exec(consulta)![1]) : false,
    media: consulta, onchange: null,
    addListener: () => undefined, removeListener: () => undefined,
    addEventListener: () => undefined, removeEventListener: () => undefined, dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.innerWidth = larguraOriginal;
  window.matchMedia = matchMediaOriginal;
});

describe('quando a tela pede a seta de voltar', () => {
  it.each(['/', '/hoje', '/agenda', '/pacientes', '/crm', '/paciente/dashboard'])('%s é tela de primeiro nível: sem seta', (caminho) => {
    expect(telaPedeSetaDeVoltar(caminho)).toBe(false);
  });

  it.each(['/vitrine', '/dosagem', '/clinica', '/agenda-clinica', '/assistente', '/exercicios', '/configuracoes/exportar', '/precos', '/entrar', '/nova-senha'])(
    '%s é tela filha sem seta própria: o app oferece a seta',
    (caminho) => {
      expect(telaPedeSetaDeVoltar(caminho)).toBe(true);
    },
  );

  it.each(['/pacientes/abc', '/pacientes/abc/dinamometria', '/dinamometria', '/controle-cassi', '/configuracoes/layout', '/editarpaciente', '/privacidade', '/termos', '/demo', '/profissionais', '/profissionais/abc', '/recuperar-senha', '/portaldocliente/vitrine'])(
    '%s já traz a própria seta ou link de voltar: o app não põe outra',
    (caminho) => {
      expect(telaPedeSetaDeVoltar(caminho)).toBe(false);
    },
  );

  it('o portal do cliente tem o próprio voltar', () => {
    expect(telaPedeSetaDeVoltar('/paciente/diario')).toBe(false);
  });
});

describe('seta de voltar no cabeçalho do app (celular)', () => {
  it('numa tela interna há uma seta só, logo depois do logo que abre o menu', async () => {
    telaDoProfissional(['/vitrine'], true);
    await waitFor(() => expect(screen.getByTestId('barra-de-baixo')).toBeInTheDocument());
    expect(screen.getAllByRole('button', { name: 'Voltar' })).toHaveLength(1);
    const logo = screen.getByRole('button', { name: 'Abrir o menu' });
    expect(logo.nextElementSibling).toBe(screen.getByRole('button', { name: 'Voltar' }));
  });

  it.each(['/hoje', '/agenda', '/pacientes'])('%s: tela de primeiro nível, sem seta', async (caminho) => {
    telaDoProfissional([caminho], true);
    await waitFor(() => expect(screen.getByTestId('barra-de-baixo')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull();
  });

  it.each(['/pacientes/abc', '/dinamometria', '/controle-cassi'])('%s: a tela já tem a própria seta, o cabeçalho não repete', async (caminho) => {
    telaDoProfissional([caminho], true);
    await waitFor(() => expect(screen.getByTestId('barra-de-baixo')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull();
  });

  it('voltar leva à tela anterior quando há histórico', async () => {
    historicoCom(3);
    telaDoProfissional(['/pacientes', '/vitrine']);
    await waitFor(() => expect(screen.getByTestId('barra-de-baixo')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    await waitFor(() => expect(screen.getByTestId('onde')).toHaveTextContent('/pacientes'));
  });

  it('sem histórico (app aberto direto nesta tela), voltar leva a Hoje', async () => {
    historicoCom(1);
    telaDoProfissional(['/vitrine']);
    await waitFor(() => expect(screen.getByTestId('barra-de-baixo')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    await waitFor(() => expect(screen.getByTestId('onde')).toHaveTextContent('/hoje'));
  });

  it('tocar no logo continua abrindo o menu completo', async () => {
    telaDoProfissional(['/vitrine']);
    await waitFor(() => expect(screen.getByTestId('barra-de-baixo')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Abrir o menu' }));
    expect(screen.getByRole('dialog', { name: 'Menu completo' })).toBeInTheDocument();
  });

  it('no computador não há seta no cabeçalho e o menu lateral continua', async () => {
    window.innerWidth = 1280;
    telaDoProfissional(['/vitrine'], true);
    await waitFor(() => expect(screen.getByTestId('menu-lateral')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull();
  });
});

describe('seta flutuante das páginas públicas (celular)', () => {
  it('aparece numa página pública sem seta própria, quando há histórico', () => {
    historicoCom(3);
    paginaPublica('/precos');
    expect(screen.getAllByRole('button', { name: 'Voltar' })).toHaveLength(1);
  });

  it.each(['/privacidade', '/termos', '/recuperar-senha', '/profissionais'])('%s já tem a própria seta ou link: a flutuante não aparece', (caminho) => {
    historicoCom(3);
    paginaPublica(caminho);
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull();
  });

  it('não aparece sem histórico', () => {
    historicoCom(1);
    paginaPublica('/precos');
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull();
  });

  it('não aparece no computador', () => {
    window.innerWidth = 1280;
    historicoCom(3);
    paginaPublica('/precos');
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull();
  });

  it('numa tela do profissional a flutuante some e a única seta é a do cabeçalho', async () => {
    historicoCom(3);
    telaDoProfissional(['/exercicios'], true);
    await waitFor(() => expect(screen.getByTestId('barra-de-baixo')).toBeInTheDocument());
    const setas = screen.getAllByRole('button', { name: 'Voltar' });
    expect(setas).toHaveLength(1);
    expect(setas[0].closest('header')).not.toBeNull();
  });
});
