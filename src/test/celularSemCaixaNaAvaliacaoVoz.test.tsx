// Parte 3 de "menos cartões dentro de cartões", bloco 6: na gravação da avaliação por voz, no celular o filtro de ruído deixa de ser
// uma caixa com borda (vira uma linha entre dois filetes) e "Condutas e técnicas do terapeuta" deixa de ser um quadro verde dentro do
// cartão. O campo de texto continua com a própria borda. O jsdom não aplica CSS, então o teste confere as classes max-sm: (celular)
// e as que mantêm o visual do computador.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { criarBancoFalso, type BancoFalso } from './helpers/bancoFalso';
import { envolverBanco, type BancoEnvolvido } from './helpers/bancoFalsoLeitura';

const h = vi.hoisted(() => ({ falso: null as unknown as BancoFalso, banco: null as unknown as BancoEnvolvido }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (t: string) => h.banco.from(t),
    rpc: (n: string, a?: Record<string, unknown>) => h.banco.rpc(n, a),
    functions: { invoke: () => Promise.resolve({ data: null, error: null }) },
    auth: { getUser: () => Promise.resolve({ data: { user: { id: 'prof-1' } } }) },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'prof-1' } }) }));
vi.mock('@/hooks/useLenteAtiva', async () => {
  const real = await vi.importActual<typeof import('@/hooks/useLenteAtiva')>('@/hooks/useLenteAtiva');
  return { ...real, useLenteAtiva: () => ({ data: { id: 'fisioterapeuta', blocos_ativos: ['voz', 'avatar'] } }) };
});
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), message: vi.fn(), warning: vi.fn() }) }));

import VoiceAssessment from '@/components/voice/VoiceAssessment';

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
});

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  h.falso = criarBancoFalso({});
  h.banco = envolverBanco(h.falso);
});

function montar(extra: Partial<React.ComponentProps<typeof VoiceAssessment>> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <VoiceAssessment serviceType="identidade" pacienteId="pac-1" patientName="Ana" mode="voice" {...extra} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Avaliação por voz: celular sem caixa dentro do cartão', () => {
  it('o filtro de ruído vira uma linha com filetes em cima e embaixo, e o computador segue com a caixa', async () => {
    montar();
    const rotulo = await screen.findByText('Filtro de ruído e eco do celular');
    const linha = rotulo.closest('div[class*="rounded-lg"]') as HTMLElement;
    for (const c of ['max-sm:rounded-none', 'max-sm:border-0', 'max-sm:border-y', 'max-sm:border-border/40', 'max-sm:px-0']) {
      expect(linha.className).toContain(c);
    }
    for (const c of ['rounded-lg', 'border', 'p-3']) expect(linha.className.split(/\s+/)).toContain(c);
    expect(screen.getByRole('switch')).toBeInTheDocument();
  });

  it('as condutas do terapeuta perdem o quadro verde no celular, e o campo continua com a própria borda', async () => {
    montar();
    const titulo = await screen.findByText(/Condutas e técnicas do terapeuta/);
    const quadro = titulo.closest('div[class*="rounded-xl"]') as HTMLElement;
    for (const c of ['max-sm:rounded-none', 'max-sm:border-0', 'max-sm:bg-transparent', 'max-sm:p-0', 'max-sm:dark:bg-transparent']) {
      expect(quadro.className).toContain(c);
    }
    for (const c of ['rounded-xl', 'border-emerald-500/30', 'bg-emerald-500/[0.04]', 'p-3']) expect(quadro.className.split(/\s+/)).toContain(c);
    const campo = screen.getByPlaceholderText(/Avaliar escoliose/);
    expect(campo.className).not.toContain('max-sm:border-0');
  });
});
