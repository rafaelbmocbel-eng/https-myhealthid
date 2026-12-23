// Parte 3 de "menos cartões dentro de cartões", bloco 3: nos dois painéis amarelos de revisão do Avatar clínico, cada achado deixa
// de ser uma caixa branca com borda no celular e fica separado do anterior por uma linha fina. O painel amarelo continua (é o sinal
// de "falta você revisar"). O jsdom não aplica CSS, então o teste confere as classes que ligam o visual do celular (max-sm:) e
// as que mantêm o do computador.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { criarBancoFalso, type BancoFalso, type Linha } from './helpers/bancoFalso';

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
Element.prototype.scrollIntoView = vi.fn();

const h = vi.hoisted(() => ({
  falso: null as unknown as BancoFalso,
  eventos: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: (t: string) => h.falso.from(t), rpc: () => Promise.resolve({ data: null, error: null }) },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'prof-1' } }) }));
vi.mock('@/hooks/useEventosAnatomicos', async () => {
  const real = await vi.importActual<typeof import('@/hooks/useEventosAnatomicos')>('@/hooks/useEventosAnatomicos');
  return {
    ...real,
    useEventosAnatomicos: () => ({ data: h.eventos, isLoading: false }),
    useSaveEventoAnatomico: () => ({ mutate: vi.fn() }),
    useDeleteEventoAnatomico: () => ({ mutate: vi.fn() }),
  };
});

import AvatarClinicoCard from '@/components/avatar/AvatarClinicoCard';

let contador = 0;
function evento(tipo: string, texto: string, extra: Linha = {}): Linha {
  contador += 1;
  return {
    id: `ev-${contador}`, paciente_id: 'pac-1', terapeuta_id: 'prof-1', regiao_id: 'lombar', sistema: 'musculoesqueletico',
    origem: 'autocadastro_paciente', tipo_achado: texto, tipo_diagnostico: tipo, estrutura: null, diagnostico_cid: null, severidade: 1,
    status: 'ativo', data_inicio: '2026-10-01', data_resolucao: null, notas_clinicas: null, visivel_paciente: false, evento_origem_id: null,
    metadata: {}, created_at: '2026-10-01T12:00:00+00:00', updated_at: '2026-10-01T12:00:00+00:00', ...extra,
  };
}

function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(<QueryClientProvider client={qc}><AvatarClinicoCard pacienteId="pac-1" isProfessional /></QueryClientProvider>);
}

const secao = () => (screen.getByText('Revisão de Histórico').parentElement as HTMLElement);
const painelDe = (texto: RegExp) => within(secao()).getByText(texto).closest('div[class*="border-amber-200"]') as HTMLElement;

const DO_CELULAR = ['max-sm:rounded-none', 'max-sm:border-0', 'max-sm:border-t', 'max-sm:border-amber-200', 'max-sm:bg-transparent', 'max-sm:px-0', 'max-sm:pt-3.5'];

beforeEach(() => {
  contador = 0;
  h.falso = criarBancoFalso({});
  h.eventos = [
    evento('relato_paciente', 'Dor lombar'),
    evento('relato_paciente', 'Formigamento na perna'),
    evento('historico_relatado', 'Enxaqueca', { regiao_id: 'cabeca' }),
  ];
});

describe('Avatar clínico: achados aguardando revisão, sem caixa branca no celular', () => {
  it('o painel amarelo dos achados continua, e cada achado vira trecho com linha no topo', () => {
    montar();
    const painel = painelDe(/2 Achados — aguardando sua revisão/);
    expect(painel.className).toContain('bg-amber-50/60');
    expect(painel.className).toContain('border-amber-200');
    expect(painel.className).not.toContain('max-sm:');
    for (const texto of ['Dor lombar', 'Formigamento na perna']) {
      const item = within(painel).getByText(texto).closest('div[class*="rounded-md"]') as HTMLElement;
      for (const c of DO_CELULAR) expect(item.className, texto).toContain(c);
      for (const c of ['rounded-md', 'bg-white/80', 'border-amber-100', 'p-3']) expect(item.className, texto).toContain(c);
      expect(within(item).getByRole('button', { name: /Confirmar achado/ })).toBeInTheDocument();
      expect(within(item).getByRole('button', { name: 'Descartar' })).toBeInTheDocument();
    }
  });

  it('no histórico relatado pelo paciente acontece o mesmo, e os botões continuam', () => {
    montar();
    const painel = painelDe(/Histórico clínico relatado pelo paciente/);
    expect(painel.className).toContain('bg-amber-50/60');
    expect(painel.className).not.toContain('max-sm:');
    const item = within(painel).getByText('Enxaqueca').closest('div[class*="rounded-lg"]') as HTMLElement;
    for (const c of DO_CELULAR) expect(item.className).toContain(c);
    for (const c of ['rounded-lg', 'bg-white/80', 'border-amber-100', 'p-3']) expect(item.className).toContain(c);
    for (const nome of [/Confirmar/, /Ajustar/, 'Rejeitar']) expect(within(item).getByRole('button', { name: nome })).toBeInTheDocument();
  });

  it('no escuro a linha e o fundo do achado também seguem as cores do app', () => {
    montar();
    const item = within(painelDe(/2 Achados/)).getByText('Dor lombar').closest('div[class*="rounded-md"]') as HTMLElement;
    expect(item.className).toContain('max-sm:dark:bg-transparent');
    expect(item.className).toContain('max-sm:dark:border-amber-800/40');
  });
});
