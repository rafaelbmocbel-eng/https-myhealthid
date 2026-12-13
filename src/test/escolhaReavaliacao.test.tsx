import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'ter-1' } }) }));

import EscolhaReavaliacao, { ComparacaoAnteriorCard, resumoDaAvaliacaoAnterior, type AvaliacaoAnterior } from '@/components/voice/EscolhaReavaliacao';

afterEach(cleanup);

const anterior: AvaliacaoAnterior = {
  id: 'av-1',
  created_at: '2026-10-01T12:00:00Z',
  queixa_principal: 'Dor no ombro direito',
  classificacao_severidade: 'Moderado',
  resultado: {
    queixa_principal: 'Dor no ombro direito',
    dor: { intensidade_eva: 7 },
    transcricao: 'TEXTO LONGO DA CONSULTA',
    _meta: { origem: 'voice_assessment' },
    diretriz_tratamento: { fase_1_alivio: { titulo: 'Fase 1', objetivo: 'Reduzir dor' }, prognostico: 'bom' },
    _secoes: { condutas_profissional: 'Liberação miofascial' },
  },
};

describe('reavaliação: escolha e resumo da avaliação anterior', () => {
  it('o resumo leva o clínico e as condutas, mas não a transcrição nem o _meta', () => {
    const r = resumoDaAvaliacaoAnterior(anterior);
    expect(r).toContain('Dor no ombro direito');
    expect(r).toContain('"intensidade_eva":7');
    expect(r).toContain('Fase 1 — Reduzir dor');
    expect(r).toContain('Liberação miofascial');
    expect(r).not.toContain('TEXTO LONGO DA CONSULTA');
    expect(r).not.toContain('voice_assessment');
  });

  it('o resumo é cortado para não estourar o tempo da análise', () => {
    const grande = { ...anterior, resultado: { resumo_clinico: 'x'.repeat(20_000) } };
    expect(resumoDaAvaliacaoAnterior(grande).length).toBeLessThanOrEqual(8001);
  });

  it('mostra a data da anterior e troca o modo ao tocar', () => {
    const onModo = vi.fn();
    render(<EscolhaReavaliacao anterior={anterior} perfil="fisioterapeuta" modo="atualizar" onModo={onModo} />);
    expect(screen.getByText(/Fisioterapeuta já avaliou em 01\/10\/2026/)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Atualizar a partir da anterior/ })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('radio', { name: /Substituir/ }));
    expect(onModo).toHaveBeenCalledWith('substituir');
  });

  it('o cartão de comparação mostra só os grupos com itens', () => {
    render(<ComparacaoAnteriorCard comparacao={{ resumo: 'Evoluiu bem', melhorou: ['EVA 7 → 4'], piorou: [] }} desde="2026-10-01T12:00:00Z" />);
    expect(screen.getByText('Evoluiu bem')).toBeInTheDocument();
    expect(screen.getByText('EVA 7 → 4')).toBeInTheDocument();
    expect(screen.queryByText('Piorou')).toBeNull();
  });

  it('sem nada a mostrar, o cartão de comparação não aparece', () => {
    const { container } = render(<ComparacaoAnteriorCard comparacao={{}} />);
    expect(container).toBeEmptyDOMElement();
  });
});
