import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

type Registro = Record<string, unknown>;

const h = vi.hoisted(() => ({
  paciente: { id: 'pac-1', terapeuta_id: null, nome: 'Ana', sobrenome: 'Lima', email: null, telefone: null, data_nascimento: null, avatar_url: null } as Registro | null,
  scores: null as Record<string, number> | null,
  alertas: false,
  respondidos: [] as Registro[],
  acesso: { isFree: true, isInTrial: false, isLoading: false, isError: false },
  navigate: vi.fn(),
}));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
vi.mock('@/hooks/useWellnessAccess', () => ({ useWellnessAccess: () => h.acesso }));
vi.mock('@/components/paciente/PacienteLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/paciente/ProtectedPatientRoute', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/paciente/AnamneseNutricionalCard', () => ({ default: () => <div data-testid="anamnese" /> }));
vi.mock('react-router-dom', async (importar) => ({
  ...(await importar<typeof import('react-router-dom')>()),
  useNavigate: () => h.navigate,
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (tabela: string) => {
      const b: Record<string, unknown> = {};
      const resolver = () => {
        if (tabela === 'pacientes') return { data: h.paciente, error: null };
        if (tabela === 'myid_avaliacoes') {
          return { data: h.scores ? { resultado_processado: { scores: h.scores, redFlagsDetected: h.alertas } } : null, error: null };
        }
        if (tabela === 'questionarios_clinicos') return { data: h.respondidos, error: null };
        return { data: null, error: null };
      };
      for (const m of ['select', 'eq', 'order', 'limit']) b[m] = () => b;
      b.maybeSingle = () => Promise.resolve(resolver());
      b.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(resolver()).then(ok, ko);
      return b;
    },
  },
}));

import PacienteMapa from '@/pages/paciente/PacienteMapa';

const SCORES_ALTOS = { D: 9, EFI: 4, P: 8, I: 7, R: 3, C: 4, AF: 2, HID: 8, NUT: 4, ERG: 3, N: 2 };

function montar() {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={cliente}>
      <MemoryRouter><PacienteMapa /></MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  h.paciente = { id: 'pac-1', terapeuta_id: null, nome: 'Ana', sobrenome: 'Lima', email: null, telefone: null, data_nascimento: null, avatar_url: null };
  h.scores = null;
  h.alertas = false;
  h.respondidos = [];
  h.acesso = { isFree: true, isInTrial: false, isLoading: false, isError: false };
  h.navigate.mockReset();
});
afterEach(cleanup);

describe('PacienteMapa', () => {
  it('sem MyID concluído, convida a fazer o MyID', async () => {
    montar();
    expect(await screen.findByText('O seu mapa nasce do MyID')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Fazer meu MyID' }));
    expect(h.navigate).toHaveBeenCalledWith('/paciente/questionarios');
  });

  it('sem vínculo, mostra o convite para encontrar profissional', async () => {
    h.paciente = null;
    montar();
    expect(await screen.findByText('Conecte-se a um profissional')).toBeTruthy();
  });

  it('mostra os três eixos com texto de nível e o próximo passo na categoria mais grave', async () => {
    h.scores = SCORES_ALTOS;
    montar();
    expect(await screen.findByText('Corpo')).toBeTruthy();
    expect(screen.getByText('Mente')).toBeTruthy();
    expect(screen.getByText('Vida e contexto')).toBeTruthy();
    expect(screen.getAllByText('Prioridade').length).toBeGreaterThan(0);

    const botao = screen.getByRole('button', { name: /Encontrar profissional de Fisioterapia/ });
    fireEvent.click(botao);
    expect(h.navigate).toHaveBeenCalledWith('/paciente/profissionais?categoria=Fisioterapia&origem=mapa');
  });

  it('cliente gratuito vê os questionários (sem cadeado), só 3 por vez e o resto em "Para depois"', async () => {
    h.scores = SCORES_ALTOS;
    montar();
    await screen.findByText('Questionários do seu mapa');
    expect(screen.queryByText(/Premium/)).toBeNull();
    expect(screen.getAllByText('Responder')).toHaveLength(3);
    expect(screen.getByText('Para depois (6)')).toBeTruthy();
    expect(screen.queryByTestId('anamnese')).toBeNull();
  });

  it('o que já foi respondido sai da fila e aparece nos resultados', async () => {
    h.scores = SCORES_ALTOS;
    h.respondidos = [
      { instrumento: 'phq4', escore: 8, classificacao: 'moderado', respostas: {}, created_at: '2026-12-01' },
      { instrumento: 'psfs', escore: 4, classificacao: 'funcao_reduzida', respostas: { atividades: [{ nome: 'subir escadas', nota: 3 }] }, created_at: '2026-12-01' },
    ];
    montar();
    const resultados = (await screen.findByText('Resultados dos questionários')).closest('section') as HTMLElement;
    expect(within(resultados).getByText(/8 de 12/)).toBeTruthy();
    expect(screen.getByText('Suas metas, escolhidas por você')).toBeTruthy();
    expect(screen.getByText('subir escadas')).toBeTruthy();
    expect(await screen.findByText('Respondidos (2)')).toBeTruthy();
  });

  it('tudo em ordem: sem categoria indicada, oferece as dicas', async () => {
    h.scores = { D: 1, EFI: 9, P: 1, I: 1, R: 9, C: 9, AF: 9, HID: 9, NUT: 9, ERG: 9, N: 1 };
    montar();
    expect(await screen.findByText(/Nada pede atenção especial/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ver dicas' }));
    expect(h.navigate).toHaveBeenCalledWith('/paciente/dicas');
  });

  it('não promete diagnóstico: mostra o aviso de triagem', async () => {
    h.scores = SCORES_ALTOS;
    montar();
    await waitFor(() => expect(screen.getByText(/Não é um diagnóstico e não substitui uma consulta/)).toBeTruthy());
  });
});
