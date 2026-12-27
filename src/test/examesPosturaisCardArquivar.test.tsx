import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { criarBancoFalso, type BancoFalso, type Linha } from './helpers/bancoFalso';

const h = vi.hoisted(() => ({
  banco: null as unknown as BancoFalso,
  aviso: vi.fn(),
  sucesso: vi.fn(),
  erro: vi.fn(),
  usuario: 'prof-1',
}));

vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: (t: string) => h.banco.from(t), storage: { from: () => ({}) } } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: h.usuario } }) }));
vi.mock('sonner', () => ({ toast: Object.assign(h.aviso, { success: h.sucesso, error: h.erro, warning: vi.fn(), info: vi.fn() }) }));
vi.mock('@/hooks/useLaudoDaSessao', () => ({ useFotosDoLaudo: () => ({ data: undefined }) }));

import ExamesPosturaisCard from '@/components/presencial/ExamesPosturaisCard';

const PREVISTAS = ['frente', 'perfil_d', 'perfil_e', 'costas'];
const EU = 'prof-1';
const DEZ10 = '2026-12-10T12:00:00.000Z';
const DEZ14 = '2026-12-14T12:00:00.000Z';

const posicao = (id: string, sessao: string, quando: string, autor = EU): Linha => ({
  id, paciente_id: 'p1', tipo: 'analise_angular', terapeuta_id: autor, referencia_id: sessao, created_at: quando,
  dados_extras: {
    vista: 'frente', esquema: 2, metodo: 'marcacao_manual', versao_pontos: 3,
    medidas: [{ id: 'ombros', graus: 3, texto: 'Linha dos ombros: 3,0° com a horizontal.' }],
    sessao: { id: sessao, ordem: 1, previstas: PREVISTAS, iniciadaEm: quando },
  },
});
const laudo = (id: string, sessao: string, liberado: boolean, autor = EU): Linha => ({
  id, paciente_id: 'p1', tipo: 'laudo_postural', terapeuta_id: autor, referencia_id: sessao, created_at: '2026-12-10T13:00:00.000Z',
  dados_extras: { esquema: 1, sessao_id: sessao, revisao: {}, liberado: liberado ? { liberadoEm: '2026-12-10T14:00:00.000Z', itens: [] } : null },
});

const montar = (notas: Linha[]) => {
  h.banco = criarBancoFalso({ notas_prontuario: notas });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><MemoryRouter><ExamesPosturaisCard pacienteId="p1" /></MemoryRouter></QueryClientProvider>);
};
const itens = () => screen.queryAllByTestId('avaliacao-postural');
const datas = () => itens().map((i) => /Biofotogrametria · (\d{2}\/\d{2}\/\d{4})/.exec(i.textContent ?? '')?.[1]);
const abrir = (data: string) => fireEvent.click(within(itens().find((i) => i.textContent?.includes(data))!).getByRole('button', { name: /Biofotogrametria/ }));
const marcaDe = (id: string) => h.banco.tabelas.notas_prontuario.find((n) => n.id === id)?.dados_extras?.arquivada;

const NOTAS = () => [posicao('a1', 's1', DEZ10), laudo('l1', 's1', true), posicao('b1', 's2', DEZ14)];

beforeEach(() => { h.aviso.mockClear(); h.sucesso.mockClear(); h.erro.mockClear(); h.usuario = EU; });
afterEach(cleanup);

describe('Cartão do perfil: arquivar uma avaliação por foto', () => {
  it('arquivar tira a avaliação da lista na hora, marca as notas dela e avisa onde achar de volta', async () => {
    montar(NOTAS());
    await waitFor(() => expect(datas()).toEqual(['14/12/2026', '10/12/2026']));
    abrir('14/12/2026');
    fireEvent.click(screen.getByRole('button', { name: 'Arquivar' }));
    await waitFor(() => expect(datas()).toEqual(['10/12/2026']));
    expect(h.aviso).toHaveBeenCalledWith('Avaliação de 14/12/2026 arquivada.', expect.objectContaining({ action: expect.objectContaining({ label: 'Desfazer' }) }));
    expect(marcaDe('b1')).toMatchObject({ por: EU });
    expect(marcaDe('a1')).toBeUndefined();
    expect(h.banco.tabelas.notas_prontuario).toHaveLength(3);
    expect(h.banco.escritas().every((o) => o.tipo === 'update')).toBe(true);
    expect(await screen.findByTestId('atalho-das-arquivadas')).toHaveTextContent('1 avaliação arquivada. Para ver, abra "Evolução e comparação".');
  });

  it('não pergunta nada antes de arquivar e não abre janela de confirmação', async () => {
    montar(NOTAS());
    await waitFor(() => expect(datas()).toHaveLength(2));
    abrir('14/12/2026');
    fireEvent.click(screen.getByRole('button', { name: 'Arquivar' }));
    await waitFor(() => expect(datas()).toEqual(['10/12/2026']));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('com laudo liberado, o aviso diz que o cliente continua vendo o que foi liberado, e o laudo também é marcado', async () => {
    montar(NOTAS());
    await waitFor(() => expect(datas()).toHaveLength(2));
    abrir('10/12/2026');
    fireEvent.click(screen.getByRole('button', { name: 'Arquivar' }));
    await waitFor(() => expect(datas()).toEqual(['14/12/2026']));
    expect(h.aviso).toHaveBeenCalledWith('Avaliação de 10/12/2026 arquivada.', expect.objectContaining({ description: 'O cliente continua vendo o laudo que você liberou.' }));
    expect(marcaDe('a1')).toBeDefined();
    expect(marcaDe('l1')).toBeDefined();
  });

  it('Desfazer, no aviso, devolve a avaliação à lista e tira a marca de todas as notas', async () => {
    montar(NOTAS());
    await waitFor(() => expect(datas()).toHaveLength(2));
    abrir('10/12/2026');
    fireEvent.click(screen.getByRole('button', { name: 'Arquivar' }));
    await waitFor(() => expect(datas()).toEqual(['14/12/2026']));
    const desfazer = (h.aviso.mock.calls[0][1] as { action: { onClick: () => void } }).action.onClick;
    await act(async () => { desfazer(); });
    await waitFor(() => expect(datas()).toEqual(['14/12/2026', '10/12/2026']));
    expect(marcaDe('a1')).toBeUndefined();
    expect(marcaDe('l1')).toBeUndefined();
    expect(h.sucesso).toHaveBeenCalledWith('Avaliação de 10/12/2026 restaurada.');
    expect(screen.queryByTestId('atalho-das-arquivadas')).toBeNull();
  });

  it('arquivando todas, o cartão diz que todas estão arquivadas (e não que nunca houve avaliação) e mantém o caminho para elas', async () => {
    montar([posicao('b1', 's2', DEZ14)]);
    await waitFor(() => expect(datas()).toEqual(['14/12/2026']));
    abrir('14/12/2026');
    fireEvent.click(screen.getByRole('button', { name: 'Arquivar' }));
    await waitFor(() => expect(datas()).toEqual([]));
    expect(await screen.findByText('Todas as avaliações deste cliente estão arquivadas.')).toBeInTheDocument();
    expect(screen.queryByText(/Nenhuma avaliação postural por foto salva ainda/)).toBeNull();
    expect(screen.getByRole('link', { name: /^Evolução e comparação$/ })).toBeInTheDocument();
    expect(screen.getByTestId('atalho-das-arquivadas')).toBeInTheDocument();
  });

  it('avaliação feita por outro profissional: o botão fica travado, com o motivo, e nada é gravado', async () => {
    montar([posicao('b1', 's2', DEZ14, 'prof-2')]);
    await waitFor(() => expect(datas()).toEqual(['14/12/2026']));
    abrir('14/12/2026');
    const botao = screen.getByRole('button', { name: 'Arquivar' });
    expect(botao).toBeDisabled();
    expect(screen.getAllByText('Só quem fez a avaliação pode arquivar ou excluir. Esta foi feita por outro profissional da equipe.').length).toBeGreaterThan(0);
    fireEvent.click(botao);
    expect(h.aviso).not.toHaveBeenCalled();
    expect(h.banco.escritas()).toHaveLength(0);
  });

  it('se o banco recusar, a avaliação continua na lista, nada fica marcado pela metade e o aviso explica', async () => {
    montar([posicao('a1', 's1', DEZ10), posicao('a2', 's1', '2026-12-10T12:05:00.000Z'), laudo('l1', 's1', false)]);
    await waitFor(() => expect(datas()).toEqual(['10/12/2026']));
    h.banco.falharEscritaQuando((op) => op.tipo === 'update' && (op.filtros.some((f) => f[0] === 'eq' && f[2] === 'a2')), 'sem permissão');
    abrir('10/12/2026');
    fireEvent.click(screen.getByRole('button', { name: 'Arquivar' }));
    await waitFor(() => expect(h.erro).toHaveBeenCalled());
    expect(datas()).toEqual(['10/12/2026']);
    expect(marcaDe('a1')).toBeUndefined();
    expect(marcaDe('a2')).toBeUndefined();
    expect(marcaDe('l1')).toBeUndefined();
    expect(h.aviso).not.toHaveBeenCalled();
  });
});
