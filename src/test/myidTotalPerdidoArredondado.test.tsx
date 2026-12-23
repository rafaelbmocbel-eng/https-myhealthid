// MyID antigo, sem a análise gravada: a tela recalcula as perdas pelas notas e somava decimais em ponto flutuante,
// mostrando "67.10000000000001 pts". O total deve sair com uma casa, como o resto da tela.
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { criarBancoFalso, type BancoFalso, type Linha } from './helpers/bancoFalso';
import { DEFAULT_LAYOUT_CONFIG } from '@/hooks/useLayoutConfig';

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
Element.prototype.scrollIntoView = vi.fn();

const h = vi.hoisted(() => ({ falso: null as unknown as BancoFalso }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: (t: string) => h.falso.from(t), rpc: () => Promise.resolve({ data: null, error: null }) },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'prof-1' } }) }));
vi.mock('@/contexts/LayoutConfigContext', () => ({
  useLayoutConfig: () => ({ config: DEFAULT_LAYOUT_CONFIG, loading: false, save: async () => {}, reset: async () => {} }),
}));
vi.mock('@/components/avatar/AvatarClinicoCard', () => ({ default: () => <div>AVATAR</div> }));
vi.mock('@/components/avatar/CondicoesSistemicasCard', () => ({ default: () => <div>CONDICOES</div> }));

import PatientIntegratedDashboard from '@/components/paciente/PatientIntegratedDashboard';

const myidAntigo: Linha = {
  id: 'ai1', paciente_id: 'pac-1', created_at: '2026-12-10T10:00:00+00:00', data_avaliacao: '2026-12-10', myid_score: 6.4,
  score_d: 5.2, score_efi: 6.1, score_p: 4.4, score_i: 5.0, score_r: 3.2, score_c: 6.0, score_n: 4.1,
  myid_analysis: null, dados_avaliacao: {}, red_flags: [], queixa_principal: 'Dor no joelho',
};

describe('MyID sem análise gravada: "Total perdido"', () => {
  it('mostra o total com uma casa decimal, sem resto de ponto flutuante', async () => {
    h.falso = criarBancoFalso({ avaliacoes_identidade: [myidAntigo], myid_avaliacoes: [], eventos_clinicos_anatomicos: [], avaliacoes_voz: [] });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    render(
      <QueryClientProvider client={qc}>
        <PatientIntegratedDashboard pacienteId="pac-1" serviceType="identidade" isProfessional />
      </QueryClientProvider>,
    );
    const rotulo = await screen.findByText('Total perdido');
    const linha = rotulo.closest('p') as HTMLElement;
    const final = screen.getByText('MyID final').closest('p') as HTMLElement;
    expect(linha.textContent).toMatch(/^Total perdido\d+(\.\d)? pts$/);
    expect(final.textContent).not.toMatch(/\d\.\d{2,}/);
  });
});
