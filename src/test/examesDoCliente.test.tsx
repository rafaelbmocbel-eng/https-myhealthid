import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { criarBancoFalso, type BancoFalso, type Linha } from './helpers/bancoFalso';

const h = vi.hoisted(() => ({
  falso: null as unknown as BancoFalso,
  rpc: vi.fn(),
  paciente: { id: 'p1' } as { id: string } | null,
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: (t: string) => h.falso.from(t), rpc: (...a: unknown[]) => h.rpc(...a) },
}));
vi.mock('@/lib/dosagem/db', () => ({ tabela: (t: string) => h.falso.from(t) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'cli-1' } }) }));
vi.mock('@/hooks/usePacientePortal', () => ({ usePacientePortal: () => ({ paciente: h.paciente, isLoading: false, isError: false, refetch: vi.fn() }) }));
vi.mock('@/components/paciente/PacienteLayout', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/paciente/ProtectedPatientRoute', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/presencial/ExamesPosturaisCard', () => ({
  default: ({ doCliente }: { doCliente?: boolean }) => <div data-testid="laudo-postural-simulado">{doCliente ? 'visão do cliente' : 'visão do profissional'}</div>,
}));

import { ExamesConfirmadosDoCliente, ExamesConfirmadosEspelho } from '@/components/paciente/ExamesConfirmados';
import ExamesPresenciaisCard from '@/components/presencial/ExamesPresenciaisCard';
import PacienteExames from '@/pages/paciente/PacienteExames';

const montar = (ui: ReactNode) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter>{ui}</MemoryRouter>
  </QueryClientProvider>,
);

beforeEach(() => {
  h.rpc.mockReset();
  h.rpc.mockResolvedValue({ data: [], error: null });
  h.paciente = { id: 'p1' };
  h.falso = criarBancoFalso({ exames_presenciais: [], notas_prontuario: [] });
});
afterEach(() => cleanup());

// Como a função do banco devolve cada resultado confirmado.
const doBanco = (extra: Linha = {}): Linha => ({
  origem: 'exame', id: 'e1', paciente_id: 'p1', tipo: 'dinamometria', data_exame: '2026-12-14',
  linhas: [{ titulo: 'Joelho', texto: 'Extensão D 28,4 / E 27,1 kgf' }, { titulo: 'Simetria', texto: '95%' }], ...extra,
});
const DINAMOMETRIA = doBanco();
const BIOIMPEDANCIA = doBanco({ id: 'e2', tipo: 'bioimpedancia', data_exame: '2026-11-18', linhas: [{ titulo: 'Resumo', texto: 'peso 68,2 kg' }] });

const paragrafos = (cartao: HTMLElement) => within(cartao).getAllByTestId('resultado-confirmado').map((r) => [...r.querySelectorAll('p')].map((p) => p.textContent));

describe('Exames confirmados: o que o cliente lê', () => {
  it('um cartão por exame, o mais recente já aberto, com cada resultado confirmado e o aviso de dor ou piora', async () => {
    h.rpc.mockResolvedValue({ data: [BIOIMPEDANCIA, DINAMOMETRIA], error: null });
    montar(<ExamesConfirmadosDoCliente pacienteId="p1" />);
    const [dina, bio] = await screen.findAllByTestId('exame-confirmado');
    expect(h.rpc).toHaveBeenCalledWith('exames_liberados_do_cliente');
    expect(within(dina).getByText('Dinamometria · 14/12/2026')).toBeInTheDocument();
    expect(within(dina).getByText('2 resultados confirmados pelo seu profissional')).toBeInTheDocument();
    expect(paragrafos(dina)).toEqual([['Joelho', 'Extensão D 28,4 / E 27,1 kgf'], ['Simetria', '95%']]);
    expect(within(dina).getByText('Em caso de dor ou piora, fale com o seu profissional.')).toBeInTheDocument();

    expect(within(bio).getByText('Bioimpedância · 18/11/2026')).toBeInTheDocument();
    expect(within(bio).getByText('1 resultado confirmado pelo seu profissional')).toBeInTheDocument();
    expect(within(bio).queryByTestId('resultado-confirmado')).toBeNull();
    fireEvent.click(within(bio).getByRole('button'));
    expect(paragrafos(bio)).toEqual([['Resumo', 'peso 68,2 kg']]);
    fireEvent.click(within(bio).getByRole('button'));
    expect(within(bio).queryByTestId('resultado-confirmado')).toBeNull();
  });

  it('só mostra o cadastro que está aberto, descarta o que não tem texto e o que vem torto, e dá nome à análise em vídeo', async () => {
    h.rpc.mockResolvedValue({
      error: null,
      data: [
        doBanco({ id: 'outro', paciente_id: 'p2' }),
        doBanco({ id: 'vazio', linhas: [{ titulo: 'Resumo', texto: '   ' }] }),
        null,
        'lixo',
        { origem: 'nota', id: 'n1', paciente_id: 'p1', tipo: 'video', data_exame: '2026-12-20', linhas: [{ titulo: 'Cadência', texto: '108 passos por minuto' }] },
      ],
    });
    montar(<ExamesConfirmadosDoCliente pacienteId="p1" />);
    const cartoes = await screen.findAllByTestId('exame-confirmado');
    expect(cartoes).toHaveLength(1);
    expect(within(cartoes[0]).getByText('Análise em vídeo · 20/12/2026')).toBeInTheDocument();
    expect(paragrafos(cartoes[0])).toEqual([['Cadência', '108 passos por minuto']]);
  });

  it('sem nenhum resultado confirmado, não mostra nada (nem aviso de erro)', async () => {
    montar(<ExamesConfirmadosDoCliente pacienteId="p1" />);
    await waitFor(() => expect(screen.queryByText('Carregando…')).toBeNull());
    expect(h.rpc).toHaveBeenCalled();
    expect(screen.queryByTestId('exames-confirmados')).toBeNull();
    expect(screen.queryByText(/Não consegui carregar/)).toBeNull();
  });

  it('se o banco recusa, avisa em vez de parecer que não há exames', async () => {
    h.rpc.mockResolvedValue({ data: null, error: { message: 'sem permissão' } });
    montar(<ExamesConfirmadosDoCliente pacienteId="p1" />);
    expect(await screen.findByText('Não consegui carregar os resultados confirmados. Tente de novo em instantes.')).toBeInTheDocument();
  });
});

const L = (chave: string, titulo: string, texto: string, extra: Linha = {}) => ({
  chave, titulo, texto, original: texto, usar: true, laudo: true, historico: false, levadoEm: null, ...extra,
});
const revisao = (linhas: Linha[]) => ({ v: 1, por: 'prof-1', em: '2026-12-15T10:00:00Z', linhas });
const exame = (id: string, tipo: string, data: string, extra: Linha = {}): Linha => ({
  id, paciente_id: 'p1', terapeuta_id: 'prof-1', tipo, data_exame: data, created_at: `${data}T12:00:00+00:00`, dados: { peso_kg: 70, gordura_pct: 25 },
  resumo: null, visivel_paciente: false, revisao: null, ...extra,
});

describe('Exames confirmados: o espelho do portal, para o profissional', () => {
  it('mostra o que o cliente lê: só as linhas do laudo, com o texto editado; exame sem revisão ou sem linha no laudo não entra', async () => {
    h.falso = criarBancoFalso({
      exames_presenciais: [
        exame('e1', 'bioimpedancia', '2026-11-18', {
          revisao: revisao([
            L('grupo:resumo', 'Resumo', 'peso 68 kg (texto editado)'),
            L('grupo:agua', 'Água e nutrientes', 'água 38 L', { laudo: false }),
            L('grupo:obs', 'Observações', 'Aparelho 2', { usar: false }),
          ]),
        }),
        exame('e2', 'dinamometria', '2026-12-14', { visivel_paciente: true }),
        exame('e3', 'teste_pisada', '2026-12-01', { revisao: revisao([L('campo:tipo_arco', 'Tipo de arco', 'plano', { laudo: false })]) }),
      ],
      notas_prontuario: [{
        id: 'n1', paciente_id: 'p1', terapeuta_id: 'prof-1', tipo: 'analise_angular', titulo: 'Análise angular — Marcha', descricao: '• Cadência: 108',
        created_at: '2026-12-20T15:00:00+00:00', dados_extras: { metodo: 'video_gesto', revisao: revisao([L('medida:cadencia', 'Cadência', '108 passos por minuto')]) },
      }],
    });
    montar(<ExamesConfirmadosEspelho pacienteId="p1" />);
    const [video, bio] = await screen.findAllByTestId('exame-confirmado');
    expect(screen.getAllByTestId('exame-confirmado')).toHaveLength(2);
    expect(within(video).getByText('Análise em vídeo · 20/12/2026')).toBeInTheDocument();
    expect(paragrafos(video)).toEqual([['Cadência', '108 passos por minuto']]);
    expect(within(bio).getByText('Bioimpedância · 18/11/2026')).toBeInTheDocument();
    fireEvent.click(within(bio).getByRole('button'));
    expect(paragrafos(bio)).toEqual([['Resumo', 'peso 68 kg (texto editado)']]);
  });

  it('exame que ainda aguarda revisão não aparece (o cliente também não o vê)', async () => {
    h.falso = criarBancoFalso({ exames_presenciais: [exame('e1', 'bioimpedancia', '2026-11-18')], notas_prontuario: [] });
    montar(<ExamesConfirmadosEspelho pacienteId="p1" />);
    await waitFor(() => expect(h.falso.operacoes.length).toBeGreaterThan(0));
    await waitFor(() => expect(screen.queryByText('Carregando…')).toBeNull());
    expect(screen.queryByTestId('exames-confirmados')).toBeNull();
  });
});

describe('Exames presenciais liberados inteiros antes da revisão por linha (cartão antigo)', () => {
  const liberados = () => [
    exame('a', 'bioimpedancia', '2026-08-01', { visivel_paciente: true }),
    exame('b', 'teste_pisada', '2026-09-05', { visivel_paciente: true, dados: { pisada_direita: 'neutra', pisada_esquerda: 'neutra', tipo_arco: 'normal' } }),
    exame('c', 'bioimpedancia', '2026-10-01', { visivel_paciente: false }),
    exame('d', 'bioimpedancia', '2026-10-02', { visivel_paciente: true, revisao: revisao([L('grupo:resumo', 'Resumo', 'peso 70 kg')]) }),
  ];

  it('mostra só o que foi liberado inteiro e nunca passou pela revisão', async () => {
    h.falso = criarBancoFalso({ exames_presenciais: liberados() });
    montar(<ExamesPresenciaisCard pacienteId="p1" defaultAberto />);
    const itens = await screen.findAllByTestId('exame-liberado-inteiro');
    expect(itens).toHaveLength(2);
    expect(screen.getAllByText(/^(Bioimpedância|Teste de pisada)$/i).map((e) => e.textContent?.toLowerCase())).toEqual(['teste de pisada', 'bioimpedância']);
    expect(itens[0]).toHaveTextContent('05/09/2026');
    expect(itens[1]).toHaveTextContent('Peso 70 kg');
    expect(itens[1]).toHaveTextContent('01/08/2026');
  });

  it('fechado, diz quantos há e abre ao toque', async () => {
    h.falso = criarBancoFalso({ exames_presenciais: liberados() });
    montar(<ExamesPresenciaisCard pacienteId="p1" />);
    expect(await screen.findByText(/Toque para ver 2/)).toBeInTheDocument();
    expect(screen.queryByTestId('exame-liberado-inteiro')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Exames presenciais/ }));
    expect(screen.getAllByTestId('exame-liberado-inteiro')).toHaveLength(2);
  });

  it('sem nenhum exame liberado inteiro, o cartão nem aparece', async () => {
    h.falso = criarBancoFalso({ exames_presenciais: liberados().slice(2) });
    const { container } = montar(<ExamesPresenciaisCard pacienteId="p1" defaultAberto />);
    await waitFor(() => expect(h.falso.operacoes.length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 20));
    expect(container).toBeEmptyDOMElement();
  });

  it('não registra nem exclui nada: é só leitura', async () => {
    h.falso = criarBancoFalso({ exames_presenciais: liberados() });
    montar(<ExamesPresenciaisCard pacienteId="p1" defaultAberto />);
    await screen.findAllByTestId('exame-liberado-inteiro');
    expect(screen.queryByRole('button', { name: /Registrar|Remover|Excluir/ })).toBeNull();
    expect(screen.queryByTitle('Remover')).toBeNull();
    expect(h.falso.escritas()).toHaveLength(0);
  });
});

describe('Página Exames do cliente', () => {
  it('mostra o título, os resultados confirmados, o laudo postural liberado, o que já estava liberado e a frase de quando aparecem', async () => {
    h.rpc.mockResolvedValue({ data: [DINAMOMETRIA], error: null });
    h.falso = criarBancoFalso({ exames_presenciais: [exame('a', 'bioimpedancia', '2026-08-01', { visivel_paciente: true })] });
    montar(<PacienteExames />);
    expect(screen.getByRole('heading', { name: 'Exames' })).toBeInTheDocument();
    expect(screen.getByText('Resultados dos exames feitos com o seu profissional.')).toBeInTheDocument();
    expect(await screen.findByTestId('exames-confirmados')).toHaveTextContent('Dinamometria · 14/12/2026');
    expect(screen.getByTestId('laudo-postural-simulado')).toHaveTextContent('visão do cliente');
    expect(await screen.findByRole('button', { name: /Exames presenciais/ })).toBeInTheDocument();
    expect(screen.getByText('Os exames aparecem aqui depois que o seu profissional confirmar o resultado.')).toBeInTheDocument();
  });

  it('sem nada confirmado ainda, a página explica quando os exames aparecem', async () => {
    montar(<PacienteExames />);
    await waitFor(() => expect(h.rpc).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText('Carregando…')).toBeNull());
    expect(screen.queryByTestId('exames-confirmados')).toBeNull();
    expect(screen.queryByRole('button', { name: /Exames presenciais/ })).toBeNull();
    expect(screen.getByText('Os exames aparecem aqui depois que o seu profissional confirmar o resultado.')).toBeInTheDocument();
  });
});
