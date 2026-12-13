import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const h = vi.hoisted(() => ({
  invocacoes: [] as Array<{ nome: string; body: unknown }>,
  inseridos: [] as Array<Record<string, unknown>>,
  resposta: null as unknown,
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    functions: {
      invoke: (nome: string, { body }: { body: unknown }) => {
        h.invocacoes.push({ nome, body });
        return Promise.resolve({ data: h.resposta, error: null });
      },
    },
    from: () => ({
      insert: (row: Record<string, unknown>) => { h.inseridos.push(row); return Promise.resolve({ error: null }); },
    }),
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'ter-1' } }) }));

import VisaoEquipeCard, { textoDaVisao } from '@/components/paciente/VisaoEquipeCard';
import type { NotaProntuario } from '@/hooks/useNotasProntuario';

const nota = (id: string, tipo: string, extra: Partial<NotaProntuario> = {}): NotaProntuario => ({
  id, paciente_id: 'pac-1', terapeuta_id: 'ter-1', tipo, titulo: `Nota ${id}`, descricao: `texto ${id}`,
  dados_extras: null, referencia_id: null, created_at: '2026-12-01T12:00:00Z', ...extra,
});

const FISIO = nota('fisio', 'avaliacao_presencial');
const NUTRI = nota('nutri', 'avaliacao_profissional', { terapeuta_id: 'ter-2' });

function renderizar(ui: React.ReactElement) {
  const qc = new QueryClient();
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  h.invocacoes = [];
  h.inseridos = [];
  h.resposta = {
    visao: { resumo_integrado: 'Quadro integrado', problemas_em_comum: [{ problema: 'Sono ruim', areas: ['Fisioterapeuta', 'Nutricionista'] }], achados_exclusivos: [], conflitos: [], prioridades: [{ prioridade: 'Dor', area_responsavel: 'Fisioterapeuta' }], alertas: [] },
    fontes: [{ notaId: 'fisio', area: 'Fisioterapeuta' }, { notaId: 'nutri', area: 'Nutricionista' }],
  };
});
afterEach(cleanup);

describe('Visão da equipe', () => {
  it('o texto cita as áreas de origem e só as seções com conteúdo', () => {
    const t = textoDaVisao(h.resposta.visao as never, [{ notaId: 'a', area: 'Fisioterapeuta' }, { notaId: 'b', area: 'Nutricionista' }]);
    expect(t).toContain('a partir de: Fisioterapeuta, Nutricionista');
    expect(t).toContain('Sono ruim (Fisioterapeuta, Nutricionista)');
    expect(t).toContain('1. Dor — conduz: Fisioterapeuta');
    expect(t).not.toContain('CONFLITOS');
  });

  it('gera pelo servidor com as avaliações atuais, o profissional revisa e salva como visao_equipe', async () => {
    renderizar(<VisaoEquipeCard pacienteId="pac-1" fontes={[{ nota: FISIO, area: 'Fisioterapeuta' }, { nota: NUTRI, area: 'Nutricionista' }]} ultima={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Gerar visão da equipe/ }));
    await screen.findByText('Revisar visão da equipe');
    expect(h.invocacoes[0]).toEqual({
      nome: 'visao-equipe',
      body: { pacienteId: 'pac-1', fontes: [{ notaId: 'fisio', area: 'Fisioterapeuta' }, { notaId: 'nutri', area: 'Nutricionista' }] },
    });
    const caixa = screen.getByRole('textbox');
    fireEvent.change(caixa, { target: { value: `${(caixa as HTMLTextAreaElement).value}\nAjuste do profissional` } });
    fireEvent.click(screen.getByRole('button', { name: /Salvar no prontuário/ }));
    await waitFor(() => expect(h.inseridos).toHaveLength(1));
    expect(h.inseridos[0]).toMatchObject({ paciente_id: 'pac-1', terapeuta_id: 'ter-1', tipo: 'visao_equipe' });
    expect(String(h.inseridos[0].descricao)).toContain('Ajuste do profissional');
    expect((h.inseridos[0].dados_extras as { fontes: unknown[] }).fontes).toHaveLength(2);
  });

  it('avisa quando há avaliação nova desde a última visão', () => {
    const ultima = nota('v1', 'visao_equipe', { dados_extras: { fontes: [{ notaId: 'fisio', area: 'Fisioterapeuta' }] } });
    renderizar(<VisaoEquipeCard pacienteId="pac-1" fontes={[{ nota: FISIO, area: 'Fisioterapeuta' }, { nota: NUTRI, area: 'Nutricionista' }]} ultima={ultima} />);
    expect(screen.getByText(/Há avaliação nova desde esta visão/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Gerar de novo/ })).toBeInTheDocument();
  });

  it('com uma área só, explica que fica mais útil com outras áreas', () => {
    renderizar(<VisaoEquipeCard pacienteId="pac-1" fontes={[{ nota: FISIO, area: 'Fisioterapeuta' }]} ultima={null} />);
    expect(screen.getByText(/Só uma área avaliou este cliente/)).toBeInTheDocument();
  });

  it('sem nenhuma avaliação, não aparece', () => {
    const { container } = renderizar(<VisaoEquipeCard pacienteId="pac-1" fontes={[]} ultima={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
