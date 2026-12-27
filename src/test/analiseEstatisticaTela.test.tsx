import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { criarBancoFalso, type BancoFalso, type Linha } from './helpers/bancoFalso';

const h = vi.hoisted(() => ({
  banco: null as unknown as BancoFalso,
  objetos: new Set<string>(),
  sucesso: vi.fn(),
  erro: vi.fn(),
  aviso: vi.fn(),
  erroAoRemover: false,
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (t: string) => h.banco.from(t),
    rpc: (n: string, a?: Record<string, unknown>) => h.banco.rpc(n, a),
    storage: {
      from: () => ({
        remove: async (caminhos: string[]) => {
          if (h.erroAoRemover) return { data: null, error: { message: 'recusou' } };
          const removidos = caminhos.filter((c) => h.objetos.has(c));
          removidos.forEach((c) => h.objetos.delete(c));
          return { data: removidos.map((name) => ({ name })), error: null };
        },
        list: async (pasta: string) => ({ data: [...h.objetos].filter((c) => c.startsWith(`${pasta}/`)).map((c) => ({ name: c.slice(pasta.length + 1) })), error: null }),
      }),
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'prof-1' }, profile: { nome: 'Rafael', sobrenome: 'Lima', crefito: '1234-F' } }) }));
vi.mock('@/components/AppLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/hooks/useProntuarioSeguranca', () => {
  const lista = [{ id: 'p1', nome: 'Mateus', sobrenome: 'Souza' }, { id: 'p2', nome: 'Ana', sobrenome: 'Lima' }];
  return {
    usePacientesLista: () => ({ data: lista }),
    usePacienteDosagem: (id: string | null) => ({ data: lista.find((p) => p.id === id) }),
  };
});
vi.mock('@/components/paciente/PacienteSelect', () => ({
  PacienteSelect: ({ pacientes, value, onValueChange }: { pacientes: { id: string; nome: string }[]; value: string; onValueChange: (v: string) => void }) => (
    <select aria-label="Paciente" value={value} onChange={(e) => onValueChange(e.target.value)}>
      <option value="">Nenhum</option>
      {pacientes.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
    </select>
  ),
}));
vi.mock('@/components/angular/MarchaVideo', () => ({ default: () => null }));
vi.mock('@/components/angular/PontoAPontoVideo', () => ({ default: () => null }));
vi.mock('@/components/angular/CorridaVideo', () => ({ default: () => null }));
vi.mock('@/components/angular/ExportarSocialDialog', () => ({ default: () => null }));
vi.mock('@/components/angular/CameraNivel', () => ({ default: () => null }));
vi.mock('@/lib/angular/detector', () => ({
  detectarPose: vi.fn(),
  detectarPoseComSilhueta: async () => ({ landmarks: null, silhueta: null }),
}));
vi.mock('sonner', () => ({ toast: Object.assign(h.aviso, { success: h.sucesso, error: h.erro, warning: vi.fn(), info: vi.fn() }) }));
vi.mock('@/hooks/useLaudoDaSessao', async (original) => ({
  ...(await original<typeof import('@/hooks/useLaudoDaSessao')>()),
  useFotosDoLaudo: (fotos?: Record<string, string>) => ({
    data: fotos ? Object.fromEntries(Object.entries(fotos).map(([p, caminho]) => [p, `https://assinada.exemplo/${caminho}`])) : undefined,
  }),
}));

import AnaliseAngular from '@/pages/AnaliseAngular';

const PREVISTAS = ['frente', 'perfil_d', 'perfil_e', 'costas'];
const EU = 'prof-1';
const OUTRO = 'prof-2';
const OUT = '2026-10-12T12:00:00.000Z';
const NOV = '2026-11-16T12:00:00.000Z';
const DEZ = '2026-12-21T12:00:00.000Z';

interface M { id: string; graus: number; texto: string }
const ombros = (graus: number, lado: 'direito' | 'esquerdo'): M => ({ id: 'ombros', graus, texto: `Linha dos ombros: ${graus},0°, lado ${lado} mais alto.` });
const pelve = (graus: number, lado: 'direito' | 'esquerdo'): M => ({ id: 'pelve', graus, texto: `Pelve: ${graus},0°, lado ${lado} mais alto.` });
const cva: M = { id: 'cva', graus: 50, texto: 'Ângulo craniovertebral: 50,0°.' };

/** Uma posição de uma avaliação; `vista` 'perfil' leva o lado D. */
const posicao = (id: string, sessao: string, quando: string, vista: 'frente' | 'perfil', medidas: M[], extra: { autor?: string; foto?: string } = {}): Linha => ({
  id, paciente_id: 'p1', tipo: 'analise_angular', terapeuta_id: extra.autor ?? EU, referencia_id: sessao, created_at: quando,
  dados_extras: {
    vista, ...(vista === 'perfil' ? { lado_perfil: 'D' } : {}), esquema: 2, metodo: 'marcacao_manual', versao_pontos: 3, medidas,
    sessao: { id: sessao, ordem: 1, previstas: PREVISTAS, iniciadaEm: quando },
    ...(extra.foto ? { foto: extra.foto } : {}),
  },
});
const laudoLiberado = (id: string, sessao: string): Linha => ({
  id, paciente_id: 'p1', tipo: 'laudo_postural', terapeuta_id: EU, referencia_id: sessao, created_at: '2026-10-13T10:00:00.000Z',
  dados_extras: {
    esquema: 1, sessao_id: sessao, revisao: {}, fotos: { frente: `p1/postural/${sessao}/frente.jpg` },
    liberado: { liberadoEm: '2026-10-13T10:00:00.000Z', itens: [{ posicao: 'frente', vista: 'Frente', regiao: 'Pelve', valor: '6,1°', nivel: 'acentuado', achado: 'Pelve inclinada.', conduta: 'Fortalecer glúteo médio.' }] },
  },
});

const FOTO_S1 = 'p1/postural/s1/frente.jpg';
const FOTO_S3 = 'p1/postural/s3/frente.jpg';

/** Três avaliações do Mateus: s1 (frente e perfil, laudo liberado), s2 (frente) e s3 (frente, com foto). Ombros em todas; pelve só em s2 e s3. */
function montarBanco(extras: Linha[] = []) {
  h.banco = criarBancoFalso({
    notas_prontuario: [
      posicao('a1', 's1', OUT, 'frente', [ombros(4, 'direito')], { foto: FOTO_S1 }),
      posicao('a2', 's1', '2026-10-12T12:05:00.000Z', 'perfil', [cva]),
      laudoLiberado('l1', 's1'),
      posicao('b1', 's2', NOV, 'frente', [ombros(2, 'direito'), pelve(2, 'direito')]),
      posicao('c1', 's3', DEZ, 'frente', [ombros(1, 'esquerdo'), pelve(6, 'direito')], { foto: FOTO_S3 }),
      ...extras,
    ],
  });
  h.objetos = new Set([FOTO_S1, FOTO_S3]);
}

function abrir(url = '/analise-angular?paciente=p1&modo=estatistica') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[url]}><AnaliseAngular /></MemoryRouter>
    </QueryClientProvider>,
  );
}
const linhas = async () => screen.findAllByTestId('avaliacao-da-lista');
const idsDaLista = async () => (await linhas()).map((l) => l.getAttribute('data-sessao'));
const notasGuardadas = () => (h.banco.tabelas.notas_prontuario ?? []).map((n) => n.id).sort();

beforeEach(() => { h.sucesso.mockClear(); h.erro.mockClear(); h.aviso.mockClear(); h.erroAoRemover = false; montarBanco(); });
afterEach(cleanup);

describe('A aba "Análise estatística · modo POSTURAL"', () => {
  it('é a quarta aba da Análise angular, tem o nome pedido e abre no clique, sem o aviso da tela de foto', async () => {
    abrir('/analise-angular?paciente=p1');
    const abas = within(screen.getByRole('tablist', { name: 'Tipo de análise' })).getAllByRole('tab');
    expect(abas.map((a) => a.textContent?.trim())).toEqual(['Postura em foto', 'Análise livre', 'Análise em vídeo', 'Análise estatística · modo POSTURAL']);
    expect(screen.getByTestId('aviso-do-paciente')).toBeInTheDocument();
    fireEvent.click(abas[3]);
    expect(abas[3]).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByTestId('analise-estatistica')).toBeInTheDocument();
    expect(screen.queryByTestId('aviso-do-paciente')).toBeNull();
  });

  it('sem paciente escolhido pede o paciente e não consulta nenhuma avaliação', () => {
    abrir('/analise-angular?modo=estatistica');
    expect(screen.getByTestId('estatistica-sem-paciente')).toHaveTextContent('Escolha o paciente');
    expect(screen.queryByTestId('lista-de-avaliacoes')).toBeNull();
    expect(h.banco.operacoes).toHaveLength(0);
  });

  it('o endereço com o modo abre direto na aba, com o nome do paciente no título', async () => {
    abrir();
    expect(await screen.findByRole('heading', { name: 'Avaliações de Mateus' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Análise estatística/ })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('Lista de avaliações', () => {
  it('mostra da mais recente para a mais antiga, com as posições, o laudo e quem fez', async () => {
    abrir();
    expect(await idsDaLista()).toEqual(['s3', 's2', 's1']);
    const [s3, s2, s1] = await linhas();
    expect(s3).toHaveTextContent('21/12/2026 · 1 posição');
    expect(s3).toHaveTextContent('Frente · fotos guardadas');
    expect(s3).toHaveTextContent('Sem laudo');
    expect(s2).toHaveTextContent('sem foto guardada');
    expect(s1).toHaveTextContent('12/10/2026 · 2 posições');
    expect(s1).toHaveTextContent('Frente e perfil direito · 1 de 2 fotos guardadas');
    expect(s1).toHaveTextContent('Laudo liberado ao cliente');
    expect(s1).toHaveTextContent('Feita por você');
    expect(screen.getByText('3 avaliações · de 12/10/2026 a 21/12/2026')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Nova avaliação/ })).toHaveAttribute('href', '/analise-angular?paciente=p1');
  });

  it('"Ver" abre o que a avaliação guardou: a foto marcada e as medidas de cada posição', async () => {
    abrir();
    const [s3] = await linhas();
    expect(within(s3).queryByText('Linha dos ombros: 1,0°, lado esquerdo mais alto.')).toBeNull();
    fireEvent.click(within(s3).getByRole('button', { name: /Ver/ }));
    const frente = within(s3).getByRole('region', { name: 'Frente' });
    expect(within(frente).getByText('Linha dos ombros: 1,0°, lado esquerdo mais alto.')).toBeInTheDocument();
    expect(within(frente).getByRole('img', { name: 'Foto frente com as marcações' })).toHaveAttribute('src', `https://assinada.exemplo/${FOTO_S3}`);
  });

  it('com uma avaliação só, a comparação explica que precisa de duas e a evolução, que precisa da mesma medida de novo', async () => {
    h.banco = criarBancoFalso({ notas_prontuario: [posicao('a1', 's1', OUT, 'frente', [ombros(4, 'direito')])] });
    abrir();
    expect(await idsDaLista()).toEqual(['s1']);
    expect(await screen.findByText(/pelo menos duas avaliações com medidas/)).toBeInTheDocument();
    expect(screen.getByText(/Nenhuma medida foi marcada em duas ou mais avaliações ainda/)).toBeInTheDocument();
    expect(screen.getByText('1 avaliação · 12/10/2026')).toBeInTheDocument();
  });

  it('sem nenhuma avaliação, explica como começar', async () => {
    h.banco = criarBancoFalso({ notas_prontuario: [] });
    abrir();
    expect(await screen.findByText(/Nenhuma avaliação postural por foto salva ainda/)).toBeInTheDocument();
    expect(screen.queryAllByTestId('avaliacao-da-lista')).toHaveLength(0);
  });
});

describe('Comparar duas avaliações', () => {
  const secao = async () => within(await screen.findByTestId('comparacao-de-avaliacoes'));

  it('começa com a mais recente em "Agora" e a anterior em "Antes", e "Antes" nunca oferece a mesma avaliação', async () => {
    abrir();
    const c = await secao();
    const agora = await c.findByRole('combobox', { name: 'Agora' }) as HTMLSelectElement;
    const antes = c.getByRole('combobox', { name: 'Antes' }) as HTMLSelectElement;
    expect(agora.value).toBe('s3');
    expect(antes.value).toBe('s2');
    expect([...antes.options].map((o) => o.value)).toEqual(['s2', 's1']);
    expect(antes.options[0].textContent).not.toContain('(mais recente)');
    fireEvent.change(agora, { target: { value: 's2' } });
    expect((c.getByRole('combobox', { name: 'Antes' }) as HTMLSelectElement).value).toBe('s1');
    expect([...(c.getByRole('combobox', { name: 'Antes' }) as HTMLSelectElement).options].map((o) => o.value)).toEqual(['s3', 's1']);
  });

  it('mostra a diferença de cada medida da cabeça aos pés, com o marcador "dentro de 3°" ou "maior que 3°" e a legenda', async () => {
    abrir();
    const c = await secao();
    const frente = await c.findByTestId('comparacao-frente');
    const faixas = within(frente).getAllByTestId('faixa-da-variacao').map((f) => f.getAttribute('data-faixa'));
    // Ombros trocaram de lado (sem variação nem marcador); a pelve passou de 2° para 6°: 4° de diferença.
    expect(faixas).toEqual(['acima_do_erro']);
    expect(within(frente).getByText('maior que 3°')).toBeInTheDocument();
    const regioes = within(frente).getAllByRole('columnheader', { name: /./ }).filter((t) => t.getAttribute('colspan') === '4').map((t) => t.textContent);
    expect(regioes).toEqual(['Ombros e braços', 'Pelve e quadril']);
    expect(c.getByTestId('legenda-do-marcador')).toHaveTextContent('ainda não prova que a postura mudou');
    expect(frente).not.toHaveTextContent(/melhor|pior/i);
  });

  it('uma diferença de até 3° fica "dentro de 3°", inclusive o limite', async () => {
    abrir();
    const c = await secao();
    fireEvent.change(await c.findByRole('combobox', { name: 'Agora' }), { target: { value: 's2' } });
    const frente = await c.findByTestId('comparacao-frente');
    // s2 contra s1: ombros 4° → 2° (2° de diferença); a pelve só existe em s2.
    expect(within(frente).getAllByTestId('faixa-da-variacao').map((f) => f.getAttribute('data-faixa'))).toEqual(['dentro_do_erro']);
    expect(within(frente).getByText('dentro de 3°')).toBeInTheDocument();
  });

  it('mostra uma posição por vez; a posição que só uma das avaliações tem vira aba com o aviso, sem tabela', async () => {
    abrir();
    const c = await secao();
    // s3 e s2 só têm a frente: não há o que escolher.
    expect(await c.findByTestId('comparacao-frente')).toBeInTheDocument();
    expect(c.queryByRole('tablist', { name: 'Posição comparada' })).toBeNull();
    // s2 contra s1: a avaliação anterior também tem o perfil direito.
    fireEvent.change(c.getByRole('combobox', { name: 'Agora' }), { target: { value: 's2' } });
    const abas = within(c.getByRole('tablist', { name: 'Posição comparada' })).getAllByRole('tab');
    expect(abas.map((a) => a.textContent)).toEqual(['Frente', 'Perfil direito']);
    expect(abas[0]).toHaveAttribute('aria-selected', 'true');
    expect(c.queryByTestId('comparacao-perfil_d')).toBeNull();
    fireEvent.click(abas[1]);
    const perfil = c.getByTestId('comparacao-perfil_d');
    expect(perfil).toHaveTextContent('estava na avaliação anterior e ainda não foi feita nesta');
    expect(within(perfil).queryByRole('table')).toBeNull();
    expect(c.queryByTestId('comparacao-frente')).toBeNull();
  });

  it('o endereço com ?agora= já deixa aquela avaliação em "Agora"', async () => {
    abrir('/analise-angular?paciente=p1&modo=estatistica&agora=s2');
    const c = await secao();
    expect(((await c.findByRole('combobox', { name: 'Agora' })) as HTMLSelectElement).value).toBe('s2');
    expect((c.getByRole('combobox', { name: 'Antes' }) as HTMLSelectElement).value).toBe('s1');
  });
});

describe('Evolução de uma medida', () => {
  const secao = async () => within(await screen.findByTestId('evolucao-da-medida'));

  it('oferece só as medidas marcadas em duas ou mais avaliações, agrupadas por região, com a mais repetida escolhida', async () => {
    abrir();
    const e = await secao();
    const seletor = await e.findByRole('combobox', { name: /Medida/ }) as HTMLSelectElement;
    const opcoes = [...seletor.options].map((o) => o.value);
    expect(opcoes).toEqual(['frente:ombros', 'frente:pelve']);
    expect(opcoes).not.toContain('perfil_d:cva');
    expect(seletor.value).toBe('frente:ombros');
    expect([...seletor.querySelectorAll('optgroup')].map((g) => g.label)).toEqual(['Ombros e braços', 'Pelve e quadril']);
  });

  it('desenha um ponto por avaliação, do mais antigo ao mais novo, e a tabela diz a variação sobre a anterior', async () => {
    abrir();
    const e = await secao();
    await e.findByTestId('grafico-de-evolucao');
    expect(e.getAllByTestId('ponto-da-evolucao').map((p) => p.getAttribute('data-sessao'))).toEqual(['s1', 's2', 's3']);
    // A faixa do erro do método (±3°): o ponto de 4° fica acima dela; os de 2° e 1°, dentro.
    const faixa = e.getByTestId('faixa-do-erro');
    const [topo, fundo] = [Number(faixa.getAttribute('y')), Number(faixa.getAttribute('y')) + Number(faixa.getAttribute('height'))];
    const [y4, y2, y1] = e.getAllByTestId('ponto-da-evolucao').map((p) => Number(p.getAttribute('cy')));
    expect(y4).toBeLessThan(topo);
    expect(y2).toBeGreaterThan(topo);
    expect(y2).toBeLessThan(fundo);
    expect(y1).toBeGreaterThan(topo);
    expect(y1).toBeLessThan(fundo);
    const tabela = e.getByTestId('historico-da-medida');
    const linhasDaTabela = within(tabela).getAllByRole('row').slice(1);
    expect(linhasDaTabela.map((l) => l.getAttribute('data-sessao'))).toEqual(['s1', 's2', 's3']);
    expect(linhasDaTabela[0]).toHaveTextContent('primeira avaliação');
    expect(linhasDaTabela[1]).toHaveTextContent('dentro de 3°');
    // Ombros trocaram de lado entre s2 e s3: a tabela não calcula a variação e diz por quê.
    expect(within(linhasDaTabela[2]).queryByText('dentro de 3°')).toBeNull();
    expect(within(linhasDaTabela[2]).queryByText('maior que 3°')).toBeNull();
    expect(linhasDaTabela[2]).toHaveTextContent(/lado/i);
    expect(linhasDaTabela[0]).toHaveTextContent('Com foto guardada');
    expect(linhasDaTabela[1]).toHaveTextContent('Sem foto guardada');
    expect(e.getByText(/O gráfico mostra o lado: acima do 0°, direito mais alto; abaixo, esquerdo mais alto/)).toBeInTheDocument();
  });

  it('trocar a medida refaz o gráfico e a tabela', async () => {
    abrir();
    const e = await secao();
    fireEvent.change(await e.findByRole('combobox', { name: /Medida/ }), { target: { value: 'frente:pelve' } });
    await waitFor(() => expect(e.getAllByTestId('ponto-da-evolucao').map((p) => p.getAttribute('data-sessao'))).toEqual(['s2', 's3']));
    const linhasDaTabela = within(e.getByTestId('historico-da-medida')).getAllByRole('row').slice(1);
    expect(linhasDaTabela[1]).toHaveTextContent('maior que 3°');
  });

  it('o aviso explica o marcador sem dizer que melhorou ou piorou', async () => {
    abrir();
    const e = await secao();
    await e.findByTestId('grafico-de-evolucao');
    expect(e.getByText(/ainda não prova que a postura mudou/)).toBeInTheDocument();
    expect(e.getByTestId('historico-da-medida')).not.toHaveTextContent(/melhor|pior/i);
  });
});

describe('Excluir uma avaliação na aba', () => {
  const botaoDe = (linha: HTMLElement) => within(linha).getByRole('button', { name: 'Excluir avaliação' });

  it('pergunta antes, diz o que vai sumir e cancelar não apaga nada', async () => {
    abrir();
    const [, , s1] = await linhas();
    fireEvent.click(botaoDe(s1));
    const alerta = within(s1).getByRole('alert');
    expect(alerta).toHaveTextContent('Excluir a avaliação de 12/10/2026 (2 posições)?');
    expect(alerta).toHaveTextContent('Vai apagar as medidas das 2 posições, a foto com as marcações e o laudo (já liberado ao cliente). Não dá para desfazer.');
    expect(alerta).toHaveTextContent('O laudo já foi liberado: o cliente deixa de vê-lo no app.');
    fireEvent.click(within(alerta).getByRole('button', { name: 'Cancelar' }));
    expect(within(s1).queryByRole('alert')).toBeNull();
    expect(h.banco.escritas()).toHaveLength(0);
    expect(h.objetos.size).toBe(2);
  });

  it('confirmar apaga as notas das posições, o laudo e as fotos, e a avaliação some da lista e das escolhas', async () => {
    abrir();
    const [, , s1] = await linhas();
    fireEvent.click(botaoDe(s1));
    fireEvent.click(within(within(s1).getByRole('alert')).getByRole('button', { name: 'Excluir avaliação' }));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledWith('Avaliação excluída'));
    await waitFor(async () => expect(await idsDaLista()).toEqual(['s3', 's2']));
    expect(notasGuardadas()).toEqual(['b1', 'c1']);
    expect([...h.objetos]).toEqual([FOTO_S3]);
    const antes = (await screen.findByRole('combobox', { name: 'Antes' })) as HTMLSelectElement;
    expect([...antes.options].map((o) => o.value)).toEqual(['s2']);
  });

  it('se as fotos não saírem, nada é excluído e a confirmação continua para tentar de novo', async () => {
    h.erroAoRemover = true;
    abrir();
    const [s3] = await linhas();
    fireEvent.click(botaoDe(s3));
    fireEvent.click(within(within(s3).getByRole('alert')).getByRole('button', { name: 'Excluir avaliação' }));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith('Não consegui apagar as fotos desta avaliação, então nada foi excluído. Tente de novo.'));
    expect(notasGuardadas()).toEqual(['a1', 'a2', 'b1', 'c1', 'l1']);
    expect(await idsDaLista()).toEqual(['s3', 's2', 's1']);
    expect(within(s3).getByRole('alert')).toBeInTheDocument();
    expect(h.sucesso).not.toHaveBeenCalled();
  });

  it('avaliação feita por outro profissional: botão travado, com o motivo, e nada é mexido', async () => {
    montarBanco([posicao('d1', 's4', '2026-12-22T12:00:00.000Z', 'frente', [ombros(2, 'direito')], { autor: OUTRO })]);
    abrir();
    const [s4] = await linhas();
    expect(s4.getAttribute('data-sessao')).toBe('s4');
    expect(s4).toHaveTextContent('Feita por outro profissional da equipe');
    const botao = within(s4).getByRole('button', { name: 'Excluir avaliação' });
    expect(botao).toBeDisabled();
    expect(s4).toHaveTextContent('Só quem fez a avaliação pode arquivar ou excluir. Esta foi feita por outro profissional da equipe.');
    fireEvent.click(botao);
    expect(within(s4).queryByRole('alert')).toBeNull();
    expect(h.banco.escritas()).toHaveLength(0);
  });
});

describe('Arquivar uma avaliação na aba', () => {
  const botao = (linha: HTMLElement, nome: string) => within(linha).getByRole('button', { name: nome });
  const secaoArquivadas = () => screen.getByTestId('avaliacoes-arquivadas');
  const abrirArquivadas = () => fireEvent.click(within(secaoArquivadas()).getByRole('button', { name: /Arquivadas \(\d+\)/ }));
  const arquivadasDaLista = () => within(secaoArquivadas()).queryAllByTestId('avaliacao-da-lista').map((l) => l.getAttribute('data-sessao'));
  const marcaDe = (id: string) => (h.banco.tabelas.notas_prontuario ?? []).find((n) => n.id === id)?.dados_extras?.arquivada;
  const arquivar = async (sessao: string) => {
    const linha = (await linhas()).find((l) => l.getAttribute('data-sessao') === sessao)!;
    fireEvent.click(botao(linha, 'Arquivar'));
    await waitFor(() => expect(h.aviso).toHaveBeenCalled());
  };

  it('cada avaliação em uso ganha o botão Arquivar entre o Ver e o Excluir, sem seção de arquivadas enquanto não há nenhuma', async () => {
    abrir();
    const [s3] = await linhas();
    expect(within(s3).getAllByRole('button').map((b) => b.textContent?.trim())).toEqual(['Ver', 'Arquivar', 'Excluir avaliação']);
    expect(screen.queryByTestId('avaliacoes-arquivadas')).toBeNull();
  });

  it('arquivar não pergunta nada: a avaliação sai da lista, da comparação e da evolução, e nada é apagado', async () => {
    abrir();
    await arquivar('s3');
    await waitFor(async () => expect(await idsDaLista()).toEqual(['s2', 's1']));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('2 avaliações · de 12/10/2026 a 16/11/2026')).toBeInTheDocument();
    expect(notasGuardadas()).toEqual(['a1', 'a2', 'b1', 'c1', 'l1']);
    expect(h.objetos.size).toBe(2);
    expect(h.banco.escritas().every((o) => o.tipo === 'update')).toBe(true);
    const agora = (await screen.findByRole('combobox', { name: 'Agora' })) as HTMLSelectElement;
    expect([...agora.options].map((o) => o.value)).toEqual(['s2', 's1']);
    const medida = (await screen.findByRole('combobox', { name: /Medida/ })) as HTMLSelectElement;
    expect([...medida.options].map((o) => o.value)).toEqual(['frente:ombros']);
  });

  it('o aviso diz o que aconteceu e oferece Desfazer; se o laudo estava liberado, diz que o cliente continua vendo', async () => {
    abrir();
    await arquivar('s3');
    expect(h.aviso).toHaveBeenLastCalledWith('Avaliação de 21/12/2026 arquivada.', expect.objectContaining({ action: expect.objectContaining({ label: 'Desfazer' }) }));
    expect(h.aviso.mock.calls[0][1]).not.toHaveProperty('description');
    await waitFor(async () => expect(await idsDaLista()).toEqual(['s2', 's1']));
    await arquivar('s1');
    expect(h.aviso).toHaveBeenLastCalledWith('Avaliação de 12/10/2026 arquivada.', expect.objectContaining({ description: 'O cliente continua vendo o laudo que você liberou.' }));
  });

  it('a seção "Arquivadas" começa fechada, com a conta certa; aberta, mostra a avaliação com a data em que foi arquivada', async () => {
    abrir();
    await arquivar('s3');
    await waitFor(() => expect(screen.getByTestId('avaliacoes-arquivadas')).toBeInTheDocument());
    const cabecalho = within(secaoArquivadas()).getByRole('button', { name: /Arquivadas \(1\)/ });
    expect(cabecalho).toHaveAttribute('aria-expanded', 'false');
    expect(arquivadasDaLista()).toEqual([]);
    abrirArquivadas();
    expect(cabecalho).toHaveAttribute('aria-expanded', 'true');
    expect(arquivadasDaLista()).toEqual(['s3']);
    expect(secaoArquivadas()).toHaveTextContent('O cliente continua vendo o laudo que você liberou.');
    const [arquivada] = within(secaoArquivadas()).getAllByTestId('avaliacao-da-lista');
    expect(arquivada).toHaveTextContent(/Arquivada em \d{2}\/\d{2}\/\d{4}/);
    expect(within(arquivada).getAllByRole('button').map((b) => b.textContent?.trim())).toEqual(['Restaurar', 'Ver', 'Excluir avaliação']);
    expect(within(arquivada).queryByRole('button', { name: 'Arquivar' })).toBeNull();
  });

  it('a marca fica em todas as notas da avaliação (posições e laudo) e só nelas', async () => {
    abrir();
    await arquivar('s1');
    await waitFor(() => expect(marcaDe('l1')).toBeDefined());
    for (const id of ['a1', 'a2', 'l1']) expect(marcaDe(id)).toMatchObject({ por: EU });
    for (const id of ['b1', 'c1']) expect(marcaDe(id)).toBeUndefined();
  });

  it('Restaurar devolve a avaliação à lista, no lugar da data, e a seção some', async () => {
    abrir();
    await arquivar('s2');
    await waitFor(async () => expect(await idsDaLista()).toEqual(['s3', 's1']));
    abrirArquivadas();
    fireEvent.click(botao(within(secaoArquivadas()).getByTestId('avaliacao-da-lista'), 'Restaurar'));
    await waitFor(async () => expect(await idsDaLista()).toEqual(['s3', 's2', 's1']));
    expect(h.sucesso).toHaveBeenCalledWith('Avaliação de 16/11/2026 restaurada.');
    expect(screen.queryByTestId('avaliacoes-arquivadas')).toBeNull();
    expect(marcaDe('b1')).toBeUndefined();
  });

  it('"Desfazer" no aviso restaura a avaliação que acabou de ser arquivada', async () => {
    abrir();
    await arquivar('s3');
    await waitFor(async () => expect(await idsDaLista()).toEqual(['s2', 's1']));
    const { action } = h.aviso.mock.calls[0][1] as { action: { onClick: () => void } };
    action.onClick();
    await waitFor(async () => expect(await idsDaLista()).toEqual(['s3', 's2', 's1']));
    expect(h.sucesso).toHaveBeenCalledWith('Avaliação de 21/12/2026 restaurada.');
    expect(marcaDe('c1')).toBeUndefined();
  });

  it('a avaliação arquivada continua arquivada ao abrir a tela de novo (a marca está no banco)', async () => {
    montarBanco();
    (h.banco.tabelas.notas_prontuario ?? []).find((n) => n.id === 'c1')!.dados_extras.arquivada = { em: '2026-12-23T10:00:00.000Z', por: EU };
    abrir();
    expect(await idsDaLista()).toEqual(['s2', 's1']);
    expect(within(secaoArquivadas()).getByRole('button', { name: /Arquivadas \(1\)/ })).toBeInTheDocument();
    abrirArquivadas();
    expect(within(secaoArquivadas()).getByTestId('avaliacao-da-lista')).toHaveTextContent('Arquivada em 23/12/2026');
  });

  it('só o laudo marcado já deixa a avaliação arquivada (uma posição salva depois não a desarquiva)', async () => {
    montarBanco();
    (h.banco.tabelas.notas_prontuario ?? []).find((n) => n.id === 'l1')!.dados_extras.arquivada = { em: '2026-12-23T10:00:00.000Z', por: EU };
    abrir();
    expect(await idsDaLista()).toEqual(['s3', 's2']);
    abrirArquivadas();
    expect(arquivadasDaLista()).toEqual(['s1']);
  });

  it('o banco recusou: avisa, e a avaliação continua na lista, sem marca', async () => {
    abrir();
    await linhas();
    h.banco.falharEscritaQuando((op) => op.tipo === 'update');
    const [s3] = await linhas();
    fireEvent.click(botao(s3, 'Arquivar'));
    await waitFor(() => expect(h.erro).toHaveBeenCalledWith('Não consegui arquivar a avaliação. Confira a conexão e tente de novo.'));
    expect(h.aviso).not.toHaveBeenCalled();
    expect(await idsDaLista()).toEqual(['s3', 's2', 's1']);
    expect(marcaDe('c1')).toBeUndefined();
    expect(screen.queryByTestId('avaliacoes-arquivadas')).toBeNull();
  });

  it('avaliação feita por outro profissional: Arquivar fica travado e nada é gravado', async () => {
    montarBanco([posicao('d1', 's4', '2026-12-22T12:00:00.000Z', 'frente', [ombros(2, 'direito')], { autor: OUTRO })]);
    abrir();
    const [s4] = await linhas();
    expect(s4.getAttribute('data-sessao')).toBe('s4');
    const travado = botao(s4, 'Arquivar');
    expect(travado).toBeDisabled();
    expect(travado.getAttribute('aria-describedby')).toBe(botao(s4, 'Excluir avaliação').getAttribute('aria-describedby'));
    fireEvent.click(travado);
    expect(h.aviso).not.toHaveBeenCalled();
    expect(h.banco.escritas()).toHaveLength(0);
  });

  it('avaliação arquivada de outro profissional: Restaurar travado, com a frase de restaurar ou excluir', async () => {
    montarBanco([{ ...posicao('d1', 's4', '2026-12-22T12:00:00.000Z', 'frente', [ombros(2, 'direito')], { autor: OUTRO }), dados_extras: { ...posicao('d1', 's4', '2026-12-22T12:00:00.000Z', 'frente', [ombros(2, 'direito')]).dados_extras, arquivada: { em: '2026-12-23T10:00:00.000Z', por: OUTRO } } }]);
    abrir();
    await linhas();
    abrirArquivadas();
    const [d] = within(secaoArquivadas()).getAllByTestId('avaliacao-da-lista');
    expect(botao(d, 'Restaurar')).toBeDisabled();
    expect(d).toHaveTextContent('Só quem fez a avaliação pode restaurar ou excluir. Esta foi feita por outro profissional da equipe.');
    expect(h.banco.escritas()).toHaveLength(0);
  });

  it('excluir uma avaliação arquivada apaga de verdade, e a seção some quando não sobra nenhuma', async () => {
    abrir();
    await arquivar('s1');
    await waitFor(async () => expect(await idsDaLista()).toEqual(['s3', 's2']));
    abrirArquivadas();
    const [s1] = within(secaoArquivadas()).getAllByTestId('avaliacao-da-lista');
    fireEvent.click(botao(s1, 'Excluir avaliação'));
    fireEvent.click(within(within(s1).getByRole('alert')).getByRole('button', { name: 'Excluir avaliação' }));
    await waitFor(() => expect(h.sucesso).toHaveBeenCalledWith('Avaliação excluída'));
    await waitFor(() => expect(screen.queryByTestId('avaliacoes-arquivadas')).toBeNull());
    expect(notasGuardadas()).toEqual(['b1', 'c1']);
    expect([...h.objetos]).toEqual([FOTO_S3]);
  });

  it('com todas arquivadas, a lista diz isso e a comparação e a evolução não quebram', async () => {
    abrir();
    await arquivar('s3');
    await waitFor(async () => expect(await idsDaLista()).toEqual(['s2', 's1']));
    await arquivar('s2');
    await waitFor(async () => expect(await idsDaLista()).toEqual(['s1']));
    await arquivar('s1');
    await waitFor(() => expect(screen.queryAllByTestId('avaliacao-da-lista')).toHaveLength(0));
    expect(screen.getByText(/Todas as avaliações deste cliente estão arquivadas/)).toBeInTheDocument();
    expect(screen.queryByText(/Nenhuma avaliação postural por foto salva ainda/)).toBeNull();
    expect(screen.getByText('0 avaliações')).toBeInTheDocument();
    expect(within(secaoArquivadas()).getByRole('button', { name: /Arquivadas \(3\)/ })).toBeInTheDocument();
    expect(await screen.findByText(/pelo menos duas avaliações com medidas/)).toBeInTheDocument();
  });

  it('com mais de oito arquivadas, mostra oito e oferece "Mostrar todas"', async () => {
    const extras = Array.from({ length: 9 }, (_, i) => ({
      ...posicao(`z${i}`, `z${i}`, `2026-0${(i % 9) + 1}-10T12:00:00.000Z`, 'frente', [ombros(2, 'direito')]),
      dados_extras: { ...posicao(`z${i}`, `z${i}`, `2026-0${(i % 9) + 1}-10T12:00:00.000Z`, 'frente', [ombros(2, 'direito')]).dados_extras, arquivada: { em: '2026-12-23T10:00:00.000Z', por: EU } },
    }));
    montarBanco(extras);
    abrir();
    await linhas();
    abrirArquivadas();
    expect(arquivadasDaLista()).toHaveLength(8);
    fireEvent.click(within(secaoArquivadas()).getByRole('button', { name: 'Mostrar todas (9)' }));
    expect(arquivadasDaLista()).toHaveLength(9);
  });
});
