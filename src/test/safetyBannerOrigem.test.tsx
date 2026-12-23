import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { criarBancoFalso, type BancoFalso, type Linha } from './helpers/bancoFalso';

// "Checar antes de iniciar": cada linha diz se veio do cadastro ou do formulário do cliente (ainda não confirmado).

const h = vi.hoisted(() => ({ falso: null as unknown as BancoFalso }));

vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: (t: string) => h.falso.from(t) } }));

import SafetyBanner, { AVISO_DO_CLIENTE_NAO_CONFIRMADO, ETIQUETA_DO_CLIENTE } from '@/components/presencial/SafetyBanner';

const historico = {
  doencas_cronicas: { condicoes: ['Diabetes tipo 2'], detalhes: '' },
  cirurgias: { items: [] },
  medicamentos: { items: [{ id: 'm1', nome: 'Metformina', dose: '850 mg', frequencia: '2x ao dia' }] },
  alergias: { medicamentos: 'dipirona', alimentos: '', outros: 'poeira' },
  saude_mental: { condicoes: ['Ansiedade'], diagnostico_formal: false, detalhes: '' },
  historico_familiar: { condicoes: [], detalhes: '' },
};

function montar(paciente: Linha, avaliacoes: Linha[] = []) {
  h.falso = criarBancoFalso({ pacientes: [{ id: 'pac-1', ...paciente }], avaliacoes_identidade: avaliacoes });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(<QueryClientProvider client={qc}><SafetyBanner pacienteId="pac-1" /></QueryClientProvider>);
}

const vazio = { alergias: null, condicoes_preexistentes: null, medicamentos_uso: null, historico_clinico: null };

beforeEach(() => {
  h.falso = criarBancoFalso({});
});

describe('SafetyBanner: origem de cada informação', () => {
  it('o que veio do formulário do cliente leva a etiqueta "do cliente · não confirmado" e o aviso no rodapé', async () => {
    montar({ ...vazio, historico_clinico: historico });
    expect(await screen.findByText('Checar antes de iniciar')).toBeTruthy();

    expect(screen.getByText(/dipirona; poeira/)).toBeTruthy();
    expect(screen.getByText(/Diabetes tipo 2, Ansiedade/)).toBeTruthy();
    expect(screen.getByText(/Metformina 850 mg, 2x ao dia/)).toBeTruthy();
    expect(screen.getAllByText(ETIQUETA_DO_CLIENTE)).toHaveLength(3);
    expect(screen.getByText(AVISO_DO_CLIENTE_NAO_CONFIRMADO)).toBeTruthy();
  });

  it('texto só do cadastro continua como era: sem etiqueta e sem o aviso do rodapé', async () => {
    montar({ ...vazio, alergias: 'látex', medicamentos_uso: 'Losartana' });
    expect(await screen.findByText('Checar antes de iniciar')).toBeTruthy();

    expect(screen.getByText(/látex/)).toBeTruthy();
    expect(screen.queryByText(ETIQUETA_DO_CLIENTE)).toBeNull();
    expect(screen.queryByText(AVISO_DO_CLIENTE_NAO_CONFIRMADO)).toBeNull();
  });

  it('cadastro e formulário diferentes aparecem lado a lado, sem um trocar o outro', async () => {
    montar({ ...vazio, condicoes_preexistentes: 'Hipertensão', historico_clinico: historico });
    const aviso = (await screen.findByText('Checar antes de iniciar')).closest('div.rounded-xl') as HTMLElement;

    expect(within(aviso).getByText('No cadastro:')).toBeTruthy();
    expect(within(aviso).getByText('Hipertensão')).toBeTruthy();
    expect(within(aviso).getByText('Diabetes tipo 2, Ansiedade')).toBeTruthy();
  });

  it('cadastro igual ao formulário: uma linha só, com a etiqueta', async () => {
    montar({ ...vazio, alergias: 'dipirona; poeira', historico_clinico: historico });
    await screen.findByText('Checar antes de iniciar');

    expect(screen.getAllByText(/dipirona; poeira/)).toHaveLength(1);
    expect(screen.queryByText('No cadastro:')).toBeNull();
  });

  it('cliente que apagou o bloco: o aviso mostra o que ele tem hoje, não o resumo velho do formulário', async () => {
    const apagado = { ...historico, alergias: { medicamentos: '', alimentos: '', outros: '' } };
    montar({ ...vazio, historico_clinico: apagado });
    await screen.findByText('Checar antes de iniciar');

    expect(screen.queryByText(/Alergias/)).toBeNull();
    expect(screen.getByText(/Diabetes tipo 2, Ansiedade/)).toBeTruthy();
  });

  it('sem nada no cadastro, sem formulário e sem red flag: o aviso não aparece', async () => {
    const { container } = montar(vazio);
    await new Promise((r) => setTimeout(r, 30));
    expect(container.textContent).toBe('');
  });

  it('red flag do MyID continua aparecendo sozinho', async () => {
    montar(vazio, [{ id: 'a1', paciente_id: 'pac-1', myid_score: 40, created_at: '2026-12-01', dados_avaliacao: { red_flags_detected: true } }]);
    expect(await screen.findByText(/Red flag detectada/)).toBeTruthy();
    expect(screen.queryByText(AVISO_DO_CLIENTE_NAO_CONFIRMADO)).toBeNull();
  });
});
