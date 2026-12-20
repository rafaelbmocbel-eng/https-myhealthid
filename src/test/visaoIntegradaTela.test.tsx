import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const EU = 'u-fisio';
const COLEGA = 'u-medico';

const h = vi.hoisted(() => ({
  linhas: {} as Record<string, Record<string, unknown>[]>,
  quebrar: new Set<string>(),
  lidas: [] as string[],
  filtros: [] as { tabela: string; passo: string; args: unknown[] }[],
  membros: null as null | { user_id: string; papel: string; status: string; perfil: string | null }[],
  perfil: 'fisioterapeuta' as string,
}));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-fisio' }, authReady: true }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/hooks/useLenteAtiva', () => ({ useLenteAtiva: () => ({ data: { id: h.perfil } }) }));
vi.mock('@/hooks/useMinhaClinica', () => ({
  useMinhaClinica: () => ({ data: h.membros ? { clinica: {}, membros: h.membros, convites: [] } : null }),
}));
vi.mock('@/integrations/supabase/client', () => {
  const construtor = (tabela: string) => {
    const b: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'in', 'or', 'order', 'limit']) {
      b[m] = (...args: unknown[]) => {
        h.filtros.push({ tabela, passo: m, args });
        return b;
      };
    }
    b.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
      h.lidas.push(tabela);
      const resposta = h.quebrar.has(tabela)
        ? { data: null, error: { message: 'sem permissão' } }
        : { data: h.linhas[tabela] ?? [], error: null };
      return Promise.resolve(resposta).then(ok, ko);
    };
    return b;
  };
  return { supabase: { from: (t: string) => construtor(t) } };
});

vi.mock('@/components/paciente/PacienteProtocolosTab', () => ({ default: () => <div>aba de reabilitação</div> }));
vi.mock('@/components/educador/PlanoTreinoCard', () => ({ default: () => null }));
vi.mock('@/components/nutricao/PlanoAlimentarCard', () => ({ default: () => null }));
vi.mock('@/components/diretrizes/DiretrizAreaCard', () => ({ default: () => null }));
vi.mock('@/components/paciente/DeverDeCasaDialog', () => ({ default: () => null }));

import DiretrizesPlanosHub from '../components/diretrizes/DiretrizesPlanosHub';
import VisaoIntegrada from '../components/diretrizes/VisaoIntegrada';

function renderizar(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  h.linhas = {
    avaliacoes_voz: [{ id: 'a1', terapeuta_id: EU, queixa_principal: 'Dor no joelho direito', classificacao_severidade: 'Moderado', perfil_profissional: 'fisioterapeuta', created_at: '2026-12-10T12:00:00Z' }],
    diagnosticos_paciente: [{ id: 'g1', terapeuta_id: COLEGA, cid_codigo: 'I10', cid_descricao: 'Hipertensão essencial', ativo: true, data_diagnostico: '2026-11-20' }],
    diretrizes_profissionais: [
      { id: 'd1', terapeuta_id: COLEGA, area: 'medicina', titulo: 'Rascunho do colega', enviada_portal: false, updated_at: '2026-12-08T10:00:00Z' },
      { id: 'd2', terapeuta_id: EU, area: 'fisioterapia', titulo: 'Meu rascunho', enviada_portal: false, updated_at: '2026-12-09T10:00:00Z' },
    ],
  };
  h.quebrar = new Set();
  h.lidas = [];
  h.filtros = [];
  h.membros = null;
  h.perfil = 'fisioterapeuta';
});
afterEach(() => cleanup());

describe('Visão integrada na aba Diretrizes', () => {
  it('mostra quantas áreas já avaliaram e o que as outras áreas registraram para o fisioterapeuta', async () => {
    renderizar(<VisaoIntegrada pacienteId="pac-1" />);
    expect(await screen.findByText('2 de 6 áreas')).toBeInTheDocument();
    expect(screen.getByText('Quem já avaliou este cliente')).toBeInTheDocument();
    expect(screen.getByText('Sem avaliação de Odontologia ainda')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Para você, fisioterapeuta' })).toBeInTheDocument();
    const paraVoce = screen.getByRole('heading', { name: 'Para você, fisioterapeuta' }).parentElement!.parentElement!;
    expect(within(paraVoce).getByText('I10 — Hipertensão essencial')).toBeInTheDocument();
    expect(within(paraVoce).queryByText(/Dor no joelho/)).toBeNull();
    expect(screen.getByRole('heading', { name: 'Por assunto' })).toBeInTheDocument();
    expect(screen.getByText('Dor e função')).toBeInTheDocument();
  });

  it('o rascunho do colega não aparece; o meu aparece marcado como rascunho', async () => {
    renderizar(<VisaoIntegrada pacienteId="pac-1" />);
    await screen.findByText('2 de 6 áreas');
    expect(screen.queryByText('Rascunho do colega')).toBeNull();
    expect(screen.getByText('Meu rascunho')).toBeInTheDocument();
    expect(screen.getByText('Rascunho seu')).toBeInTheDocument();
  });

  it('lê só do cliente aberto, só leitura, e deixa de fora o relato que o cliente fez no portal', async () => {
    renderizar(<VisaoIntegrada pacienteId="pac-1" />);
    await screen.findByText('2 de 6 áreas');
    const paciente = h.filtros.filter((f) => f.passo === 'eq' && f.args[0] === 'paciente_id');
    expect(paciente.length).toBeGreaterThanOrEqual(18);
    expect(paciente.every((f) => f.args[1] === 'pac-1')).toBe(true);
    expect(h.filtros.some((f) => f.tabela === 'avaliacoes_voz' && f.passo === 'or' && String(f.args[0]).includes('origem'))).toBe(true);
    expect(h.filtros.every((f) => ['select', 'eq', 'in', 'or', 'order', 'limit'].includes(f.passo))).toBe(true);
  });

  it('se uma fonte falhar, avisa qual e mostra o resto', async () => {
    h.quebrar = new Set(['sinais_vitais', 'escalas_psicologia']);
    renderizar(<VisaoIntegrada pacienteId="pac-1" />);
    expect(await screen.findByRole('status')).toHaveTextContent('Não consegui ler os sinais vitais, as escalas de psicologia.');
    expect(screen.getByText('2 de 6 áreas')).toBeInTheDocument();
  });

  it('cliente sem nenhum registro: 0 de 6 e mensagens vazias, sem botão morto', async () => {
    h.linhas = {};
    renderizar(<VisaoIntegrada pacienteId="pac-1" />);
    expect(await screen.findByText('0 de 6 áreas')).toBeInTheDocument();
    expect(screen.getByText('Nenhuma outra área registrou algo que mude a sua conduta ainda.')).toBeInTheDocument();
    expect(screen.getAllByText('Nada registrado ainda.')).toHaveLength(5);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('o nome da seção muda com a profissão de quem olha', async () => {
    h.perfil = 'medico';
    renderizar(<VisaoIntegrada pacienteId="pac-1" />);
    expect(await screen.findByRole('heading', { name: 'Para você, médico' })).toBeInTheDocument();
    const paraVoce = screen.getByRole('heading', { name: 'Para você, médico' }).parentElement!.parentElement!;
    expect(within(paraVoce).getByText(/Dor no joelho direito/)).toBeInTheDocument();
    expect(within(paraVoce).queryByText('I10 — Hipertensão essencial')).toBeNull();
  });

  it('explica o aceite do atendimento em equipe só quando há mais de um profissional', async () => {
    h.membros = [{ user_id: EU, papel: 'dono', status: 'ativo', perfil: 'fisioterapeuta' }];
    const { unmount } = renderizar(<VisaoIntegrada pacienteId="pac-1" />);
    await screen.findByText('2 de 6 áreas');
    expect(screen.queryByText(/atendimento em equipe/)).toBeNull();
    unmount();

    h.membros = [
      { user_id: EU, papel: 'dono', status: 'ativo', perfil: 'fisioterapeuta' },
      { user_id: COLEGA, papel: 'profissional', status: 'ativo', perfil: 'medico' },
    ];
    renderizar(<VisaoIntegrada pacienteId="pac-1" />);
    await screen.findByText('2 de 6 áreas');
    expect(screen.getByText(/depois que o cliente aceita o atendimento em equipe/)).toBeInTheDocument();
  });

  it('usa a profissão do colega vinda da clínica para dizer de que área é cada registro', async () => {
    h.linhas = {
      sinais_vitais: [{ id: 's1', terapeuta_id: COLEGA, medido_em: '2026-12-07T09:00:00Z', pa_sistolica: 120, pa_diastolica: 80 }],
      body_composition: [{ id: 'c1', terapeuta_id: 'u-nutri', date: '2026-12-02', weight_kg: 70, source: 'bioimpedancia' }],
    };
    h.membros = [
      { user_id: EU, papel: 'dono', status: 'ativo', perfil: 'fisioterapeuta' },
      { user_id: COLEGA, papel: 'profissional', status: 'ativo', perfil: 'dentista' },
      { user_id: 'u-nutri', papel: 'profissional', status: 'ativo', perfil: 'nutricionista' },
    ];
    renderizar(<VisaoIntegrada pacienteId="pac-1" />);
    await screen.findByText('2 de 6 áreas');
    expect(screen.getByText('Sem avaliação de Medicina ainda')).toBeInTheDocument();
    expect(screen.queryByText('Sem avaliação de Odontologia ainda')).toBeNull();
    expect(screen.queryByText('Sem avaliação de Nutrição ainda')).toBeNull();
  });
});

describe('Aba Diretrizes: Visão integrada e Planos', () => {
  it('abre na visão integrada e não mexe nos planos até pedir', async () => {
    renderizar(<DiretrizesPlanosHub pacienteId="pac-1" pacienteNome="Cliente Teste" />);
    expect(await screen.findByText('Quem já avaliou este cliente')).toBeInTheDocument();
    expect(screen.queryByText('Planejamento por especialidade')).toBeNull();
    expect(screen.getByRole('tab', { name: 'Visão integrada' })).toHaveAttribute('aria-selected', 'true');
  });

  it('o seletor leva aos planos e volta', async () => {
    renderizar(<DiretrizesPlanosHub pacienteId="pac-1" pacienteNome="Cliente Teste" />);
    await screen.findByText('Quem já avaliou este cliente');
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Planos' }), { button: 0, ctrlKey: false });
    expect(await screen.findByText('Planejamento por especialidade')).toBeInTheDocument();
    expect(screen.queryByText('Quem já avaliou este cliente')).toBeNull();
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Visão integrada' }), { button: 0, ctrlKey: false });
    expect(await screen.findByText('Quem já avaliou este cliente')).toBeInTheDocument();
  });

  it('abrirEm="planos" abre direto nos planos (link do protocolo e "Ver diretriz") e não lê a visão integrada', async () => {
    renderizar(<DiretrizesPlanosHub pacienteId="pac-1" pacienteNome="Cliente Teste" abrirEm="planos" />);
    expect(await screen.findByText('Planejamento por especialidade')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Planos' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(h.lidas).toContain('planos_ia_cliente'));
    expect(h.lidas).not.toContain('body_composition');
  });

  it('se o link mudar para planos com a tela já aberta, acompanha', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const tela = (abrirEm: 'integrada' | 'planos') => (
      <QueryClientProvider client={qc}><DiretrizesPlanosHub pacienteId="pac-1" pacienteNome="Cliente Teste" abrirEm={abrirEm} /></QueryClientProvider>
    );
    const { rerender } = render(tela('integrada'));
    await screen.findByText('Quem já avaliou este cliente');
    rerender(tela('planos'));
    expect(await screen.findByText('Planejamento por especialidade')).toBeInTheDocument();
  });
});
