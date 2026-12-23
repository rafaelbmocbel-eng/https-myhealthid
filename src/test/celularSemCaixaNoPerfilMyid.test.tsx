// Parte 3 de "menos cartões dentro de cartões", bloco 2: no celular, "Entenda este resultado" (visão do profissional) deixa de ser
// uma caixa com três caixas dentro. Vira uma seção com linha no topo, e "Onde estão as perdas", "Foco do ciclo" e a soma final
// perdem a caixa e se separam por linhas finas. O aviso de sinais de alerta continua em caixa. O jsdom não aplica CSS, então o
// teste confere as classes que ligam o visual do celular (max-sm:) e as que mantêm o do computador.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { criarBancoFalso, type BancoFalso, type Linha } from './helpers/bancoFalso';
import { DEFAULT_LAYOUT_CONFIG } from '@/hooks/useLayoutConfig';
import { MyIDFocoCiclo } from '@/components/myid/MyIDFocoCiclo';
import { MyIDFechamentoDaConta, MyIDOndeEstaoAsPerdas } from '@/components/myid/MyIDPrioridadePerdas';
import { analisarPerdas } from '@/utils/myid/prioridadePerdas';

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

const perdas = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { perda_pontos: v }]));
const ROTULOS = { D: 'Dor', R: 'Sono e energia', AF: 'Movimento' };

const myid = (extra: Partial<Linha> = {}): Linha => ({
  id: 'ai1', paciente_id: 'pac-1', created_at: '2026-12-10T10:00:00+00:00', data_avaliacao: '2026-12-10', myid_score: 6.4,
  score_d: 5.2, score_efi: 6.1, score_p: 4.4, score_i: 5.0, score_r: 3.2, score_c: 6.0, score_n: 4.1,
  myid_analysis: null, dados_avaliacao: {}, red_flags: [], queixa_principal: 'Dor no joelho', ...extra,
});

function montar(linha: Linha, profissional = true) {
  h.falso = criarBancoFalso({ avaliacoes_identidade: [linha], myid_avaliacoes: [], eventos_clinicos_anatomicos: [], avaliacoes_voz: [] });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={qc}>
      <PatientIntegratedDashboard pacienteId="pac-1" serviceType="identidade" isProfessional={profissional} />
    </QueryClientProvider>,
  );
}

const resumo = () => screen.getByText('Entenda este resultado').closest('details') as HTMLElement;

describe('"Entenda este resultado": celular sem caixa dentro de caixa', () => {
  it('na visão do profissional, a caixa vira seção com linha no topo e o computador segue igual', async () => {
    montar(myid());
    await screen.findByText('Entenda este resultado');
    const caixa = resumo();
    expect(caixa).toHaveAttribute('open');
    for (const c of ['max-sm:rounded-none', 'max-sm:border-0', 'max-sm:border-t', 'max-sm:bg-transparent', 'max-sm:open:bg-transparent']) {
      expect(caixa.className).toContain(c);
    }
    for (const c of ['rounded-xl', 'border-border/40', 'bg-muted/20', 'open:bg-muted/30']) expect(caixa.className).toContain(c);
    expect(caixa.querySelector('summary')?.className).toContain('max-sm:px-0');
    expect(caixa.querySelector('summary')?.className).toContain('px-4');
    expect(caixa.querySelector('summary + div')?.className).toContain('max-sm:px-0');
  });

  it('na visão do cliente, a caixa continua como é (a mini versão não foi redesenhada)', async () => {
    montar(myid(), false);
    await screen.findByText('Entenda este resultado');
    const caixa = resumo();
    expect(caixa.className).not.toContain('max-sm:');
    expect(caixa.querySelector('summary')?.className).not.toContain('max-sm:');
  });

  it('sem a análise gravada, a soma final vira trecho solto e o aviso de alerta continua em caixa', async () => {
    montar(myid({ red_flags: ['dor noturna progressiva'] }));
    await screen.findByText('Total perdido');
    const soma = screen.getByText('Total perdido').closest('div') as HTMLElement;
    for (const c of ['max-sm:rounded-none', 'max-sm:border-0', 'max-sm:border-t', 'max-sm:bg-transparent', 'max-sm:px-0']) {
      expect(soma.className).toContain(c);
    }
    expect(soma.className).toContain('rounded-lg');
    const alerta = screen.getByText(/Foram detectados/).closest('div') as HTMLElement;
    expect(alerta.className).toContain('border-destructive/30');
    expect(alerta.className).toContain('bg-destructive/5');
    expect(alerta.className).not.toContain('max-sm:');
  });
});

describe('"Onde estão as perdas", "Foco do ciclo" e "Fechamento da conta": sem caixa no celular', () => {
  const analise = () => analisarPerdas({ perdas_calculadas: perdas({ D: 10.4, R: 11.8, AF: 7.5 }), myid_100: { total_perdas: 29.7 }, red_flags_details: {} })!;

  it.each([
    ['Onde estão as perdas', () => render(<MyIDOndeEstaoAsPerdas analise={analise()} rotulos={ROTULOS} scoreExibido={70} />)],
    ['Fechamento da conta do MyID', () => render(<MyIDFechamentoDaConta analise={analise()} />)],
    ['Foco do ciclo', () => render(
      <MyIDFocoCiclo dimensoes={['D']} comparacao={null} rotulos={ROTULOS} inicio="10/12/2026" baseAusente={false} retesteDisponivel={false} onEncerrar={() => {}} onReiniciar={() => {}} />,
    )],
  ])('%s perde a caixa no celular e mantém no computador', (nome, desenhar) => {
    desenhar();
    const bloco = (screen.queryByRole('region', { name: nome }) ?? screen.getByLabelText(nome)) as HTMLElement;
    for (const c of ['max-sm:rounded-none', 'max-sm:border-0', 'max-sm:border-t', 'max-sm:bg-transparent', 'max-sm:px-0', 'max-sm:pt-3.5']) {
      expect(bloco.className).toContain(c);
    }
    for (const c of ['rounded-lg', 'border-border/40', 'bg-background/60']) expect(bloco.className).toContain(c);
  });
});
