import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({
  laudos: [] as unknown[],
  analises: [] as unknown[],
  tiposConsultados: [] as string[],
  fotosPedidas: [] as unknown[],
}));
vi.mock('@/lib/dosagem/db', () => ({
  tabela: () => {
    let tipo = '';
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.eq = (coluna: string, valor: string) => { if (coluna === 'tipo') tipo = valor; return q; };
    const resposta = () => { h.tiposConsultados.push(tipo); return Promise.resolve({ data: tipo === 'laudo_postural' ? h.laudos : h.analises, error: null }); };
    // O laudo termina em .order(); o histórico das análises, em .order().limit().
    q.order = () => Object.assign(resposta(), { limit: () => resposta() });
    return q;
  },
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { storage: { from: () => ({}) } } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'ter-1' } }) }));
vi.mock('@/hooks/useLaudoDaSessao', () => ({
  useFotosDoLaudo: (fotos?: Record<string, string>) => {
    h.fotosPedidas.push(fotos);
    return { data: fotos ? Object.fromEntries(Object.entries(fotos).map(([p, caminho]) => [p, `https://assinada.exemplo/${caminho}`])) : undefined };
  },
}));

import ExamesPosturaisCard from '@/components/presencial/ExamesPosturaisCard';
import { montarItens, montarLaudoLiberado } from '@/lib/angular/laudoPostural';

const liberado = { liberadoEm: '2026-12-10T10:00:00Z', itens: [{ posicao: 'frente', vista: 'Frente', regiao: 'Pelve', valor: '6,1°', nivel: 'acentuado', achado: 'Pelve inclinada.', conduta: 'Fortalecer glúteo médio.' }] };
const laudos = [
  { id: 'n1', created_at: '2026-12-10T09:00:00Z', dados_extras: { sessao_id: 's1', revisao: { 'frente:pelve': { estado: 'confirmado', mostrarCliente: true } }, liberado } },
  { id: 'n2', created_at: '2026-12-12T09:00:00Z', dados_extras: { sessao_id: 's2', revisao: {}, liberado: null } },
];

const PREVISTAS = ['frente', 'perfil_d', 'perfil_e', 'costas'];
const nota = (id: string, sessao: string, iniciadaEm: string, vista: 'frente' | 'perfil', texto: string, extra: Record<string, unknown> = {}) => ({
  id,
  created_at: iniciadaEm,
  dados_extras: {
    vista, ...(vista === 'perfil' ? { lado_perfil: 'D' } : {}), esquema: 2, metodo: 'marcacao_manual',
    medidas: [{ id: vista === 'frente' ? 'ombros' : 'cva', graus: 3, texto }],
    sessao: { id: sessao, ordem: 1, previstas: PREVISTAS, iniciadaEm },
    ...extra,
  },
});
const analises = [
  nota('a1', 's1', '2026-12-10T12:00:00.000Z', 'frente', 'Linha dos ombros: 3,0° com a horizontal.', { foto: 'p1/postural/s1/frente.jpg' }),
  nota('a2', 's1', '2026-12-10T12:05:00.000Z', 'perfil', 'Ângulo craniovertebral: 50,0°.'),
  nota('a3', 's3', '2026-12-14T12:00:00.000Z', 'frente', 'Linha dos ombros: 1,5° com a horizontal.'),
];

function montar(doCliente: boolean) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter><ExamesPosturaisCard pacienteId="p1" doCliente={doCliente} /></MemoryRouter>
    </QueryClientProvider>,
  );
}
const avaliacoes = () => screen.findAllByTestId('avaliacao-postural');
const avaliacaoDe = async (data: string) => (await avaliacoes()).find((i) => i.textContent?.includes(`Biofotogrametria · ${data}`))!;

afterEach(() => { cleanup(); h.laudos = []; h.analises = []; h.tiposConsultados = []; h.fotosPedidas = []; });

describe('Exames posturais no histórico: o cliente', () => {
  it('vê só o laudo liberado, com o texto de sempre, e nunca pede as notas de análise', async () => {
    h.laudos = laudos; h.analises = analises;
    montar(true);
    const botoes = await screen.findAllByRole('button', { name: /Avaliação postural por foto/ });
    expect(botoes).toHaveLength(1);
    expect(botoes[0]).toHaveTextContent('1 achado confirmado(s) pelo seu profissional');
    fireEvent.click(botoes[0]);
    expect(screen.getByText('Pelve inclinada.')).toBeInTheDocument();
    expect(screen.getByText('Foto de frente')).toBeInTheDocument();
    expect(h.tiposConsultados).not.toContain('analise_angular');
    expect(screen.queryByText(/Biofotogrametria/)).toBeNull();
    expect(screen.queryByRole('link', { name: /Nova avaliação/ })).toBeNull();
  });

  it('o laudo liberado de várias fotos aparece da cabeça aos pés, cada achado com a foto de onde veio', async () => {
    const medida = (id: string, graus: number) => ({ id, graus, texto: `Achado de ${id}.` });
    const itens = montarItens([
      { posicao: 'frente', medidas: [medida('pelve', 4), medida('ombros', 5), medida('cabeca', 4)] },
      { posicao: 'perfil_d', medidas: [medida('cva', 40)] },
      { posicao: 'costas', medidas: [medida('ombros', 2)] },
    ], 30, Object.fromEntries(['frente:pelve', 'frente:ombros', 'frente:cabeca', 'perfil_d:cva', 'costas:ombros'].map((c) => [c, { estado: 'confirmado', mostrarCliente: true }])));
    h.laudos = [{ id: 'n9', created_at: '2026-12-20T09:00:00Z', dados_extras: { sessao_id: 's9', revisao: {}, liberado: montarLaudoLiberado(itens, new Date('2026-12-20T10:00:00Z')) } }];
    montar(true);
    fireEvent.click(await screen.findByRole('button', { name: /Avaliação postural por foto/ }));
    const lista = within(screen.getByTestId('laudo-postural-cliente')).getAllByRole('listitem');
    expect(lista.map((li) => `${li.querySelector('p')?.textContent} · ${within(li).getByText(/^Foto de /).textContent}`)).toEqual([
      'Cabeça · Foto de frente', 'Cabeça para a frente · Foto de perfil direito', 'Ombros · Foto de frente', 'Ombros · Foto de costas', 'Pelve · Foto de frente',
    ]);
  });

  it('sem laudo liberado não vê o cartão', async () => {
    h.laudos = [laudos[1]]; h.analises = analises;
    montar(true);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('exames-posturais')).toBeNull();
  });
});

describe('Exames posturais no histórico: o profissional', () => {
  it('vê cada avaliação por foto, a mais recente primeiro, com as posições e a situação do laudo', async () => {
    h.laudos = laudos; h.analises = analises;
    montar(false);
    const itens = await avaliacoes();
    // s3 (14/12, sem laudo), s2 (12/12, só o laudo em revisão: as notas de análise não existem) e s1 (10/12, laudo liberado).
    expect(itens.map((i) => i.querySelector('button')?.textContent)).toEqual([
      'Biofotogrametria · 14/12/20261 posição · sem laudo ainda',
      'Biofotogrametria · 12/12/2026laudo em revisão',
      'Biofotogrametria · 10/12/20262 posições · laudo liberado ao cliente',
    ]);
  });

  it('abrir a avaliação mostra as medidas de cada posição e a foto marcada guardada', async () => {
    h.laudos = laudos; h.analises = analises;
    montar(false);
    const s1 = await avaliacaoDe('10/12/2026');
    expect(within(s1).queryByText('Linha dos ombros: 3,0° com a horizontal.')).toBeNull();
    fireEvent.click(within(s1).getByRole('button', { name: /Biofotogrametria · 10\/12\/2026/ }));
    const frente = within(s1).getByRole('region', { name: 'Frente' });
    expect(within(frente).getByText('Linha dos ombros: 3,0° com a horizontal.')).toBeInTheDocument();
    expect(within(frente).getByRole('img', { name: 'Foto frente com as marcações' })).toHaveAttribute('src', 'https://assinada.exemplo/p1/postural/s1/frente.jpg');
    const perfil = within(s1).getByRole('region', { name: 'Perfil direito' });
    expect(within(perfil).getByText('Ângulo craniovertebral: 50,0°.')).toBeInTheDocument();
    expect(within(perfil).queryByRole('img')).toBeNull();
    expect(perfil.querySelector('.animate-pulse')).toBeNull();
    expect(within(s1).getByText('Pelve inclinada.')).toBeInTheDocument();
  });

  it('a foto do laudo vale para a posição que a nota não guardou, e a da nota vale mais que a do laudo', async () => {
    h.laudos = [{ ...laudos[0], dados_extras: { ...laudos[0].dados_extras, fotos: { frente: 'p1/postural/s1/frente-do-laudo.jpg', perfil_d: 'p1/postural/s1/perfil_d.jpg' } } }];
    h.analises = analises;
    montar(false);
    const s1 = await avaliacaoDe('10/12/2026');
    fireEvent.click(within(s1).getByRole('button', { name: /Biofotogrametria/ }));
    expect(within(within(s1).getByRole('region', { name: 'Frente' })).getByRole('img')).toHaveAttribute('src', 'https://assinada.exemplo/p1/postural/s1/frente.jpg');
    expect(within(within(s1).getByRole('region', { name: 'Perfil direito' })).getByRole('img')).toHaveAttribute('src', 'https://assinada.exemplo/p1/postural/s1/perfil_d.jpg');
  });

  it('só pede as fotos assinadas quando a avaliação é aberta', async () => {
    h.laudos = []; h.analises = [analises[0]];
    montar(false);
    const [s1] = await avaliacoes();
    expect(h.fotosPedidas.every((f) => f === undefined)).toBe(true);
    fireEvent.click(within(s1).getByRole('button', { name: /Biofotogrametria/ }));
    expect(h.fotosPedidas.at(-1)).toEqual({ frente: 'p1/postural/s1/frente.jpg' });
  });

  it('o laudo ainda em revisão mostra o andamento e onde terminar a revisão', async () => {
    h.laudos = [laudos[1]]; h.analises = [];
    montar(false);
    const s2 = await avaliacaoDe('12/12/2026');
    fireEvent.click(within(s2).getByRole('button', { name: /Biofotogrametria · 12\/12\/2026/ }));
    expect(within(s2).getByText(/Em revisão: 0 confirmado\(s\), 0 não confirmado\(s\), 0 na avaliação\./)).toBeInTheDocument();
    expect(within(s2).getByText(/aba "Laudo por região"/)).toBeInTheDocument();
  });

  it('sem nenhuma avaliação, explica como começar e oferece a Nova avaliação deste paciente', async () => {
    montar(false);
    expect(await screen.findByText(/Nenhuma avaliação postural por foto salva ainda/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Nova avaliação/ })).toHaveAttribute('href', '/analise-angular?paciente=p1');
  });

  it('a nota sem medida válida (vídeo, análise livre) não vira avaliação', async () => {
    h.analises = [{ id: 'v1', created_at: '2026-12-10T12:00:00.000Z', dados_extras: { vista: 'livre', medidas: [{ id: 'cobb', graus: 40 }] } }, { id: 'v2', created_at: '2026-12-10T12:00:00.000Z', dados_extras: { medidas: [] } }];
    montar(false);
    expect(await screen.findByText(/Nenhuma avaliação postural por foto salva ainda/)).toBeInTheDocument();
    expect(screen.queryAllByTestId('avaliacao-postural')).toHaveLength(0);
  });
});

describe('Exames posturais no histórico: evolução, comparação e exclusão (só para a equipe)', () => {
  it('o cabeçalho leva à aba de evolução e comparação quando há avaliação', async () => {
    h.laudos = []; h.analises = analises;
    montar(false);
    await avaliacoes();
    expect(screen.getByRole('link', { name: /Evolução e comparação/ })).toHaveAttribute('href', '/analise-angular?paciente=p1&modo=estatistica');
    expect(screen.getByRole('link', { name: /Nova avaliação/ })).toHaveAttribute('href', '/analise-angular?paciente=p1');
  });

  it('sem nenhuma avaliação não oferece a evolução', async () => {
    montar(false);
    await screen.findByText(/Nenhuma avaliação postural por foto salva ainda/);
    expect(screen.queryByRole('link', { name: /Evolução e comparação/ })).toBeNull();
  });

  it('a avaliação aberta oferece comparar com outra (levando ela para "Agora") e excluir; fechada, nada disso aparece', async () => {
    h.laudos = laudos; h.analises = analises;
    montar(false);
    const s1 = await avaliacaoDe('10/12/2026');
    expect(within(s1).queryByRole('link', { name: /Comparar com outra avaliação/ })).toBeNull();
    expect(within(s1).queryByRole('button', { name: 'Excluir avaliação' })).toBeNull();
    fireEvent.click(within(s1).getByRole('button', { name: /Biofotogrametria · 10\/12\/2026/ }));
    expect(within(s1).getByRole('link', { name: /Comparar com outra avaliação/ })).toHaveAttribute('href', '/analise-angular?paciente=p1&modo=estatistica&agora=s1');
    expect(within(s1).getByRole('button', { name: 'Excluir avaliação' })).toBeEnabled();
  });

  it('com uma só avaliação com medidas não há com o que comparar, mas dá para excluir', async () => {
    h.laudos = []; h.analises = [analises[0], analises[1]];
    montar(false);
    const [s1] = await avaliacoes();
    fireEvent.click(within(s1).getByRole('button', { name: /Biofotogrametria/ }));
    expect(within(s1).queryByRole('link', { name: /Comparar com outra avaliação/ })).toBeNull();
    expect(within(s1).getByRole('button', { name: 'Excluir avaliação' })).toBeEnabled();
  });

  it('a avaliação em que só sobrou o laudo não tem comparação (não guarda medidas), mas pode ser excluída', async () => {
    h.laudos = [laudos[1]]; h.analises = analises;
    montar(false);
    const s2 = await avaliacaoDe('12/12/2026');
    fireEvent.click(within(s2).getByRole('button', { name: /Biofotogrametria · 12\/12\/2026/ }));
    expect(within(s2).queryByRole('link', { name: /Comparar com outra avaliação/ })).toBeNull();
    expect(within(s2).getByRole('button', { name: 'Excluir avaliação' })).toBeEnabled();
  });

  it('excluir pergunta antes, diz o que vai sumir e cancelar fecha sem apagar', async () => {
    h.laudos = laudos; h.analises = analises;
    montar(false);
    const s1 = await avaliacaoDe('10/12/2026');
    fireEvent.click(within(s1).getByRole('button', { name: /Biofotogrametria · 10\/12\/2026/ }));
    fireEvent.click(within(s1).getByRole('button', { name: 'Excluir avaliação' }));
    const alerta = within(s1).getByRole('alert');
    expect(alerta).toHaveTextContent('Excluir a avaliação de 10/12/2026 (2 posições)?');
    expect(alerta).toHaveTextContent('Vai apagar as medidas das 2 posições, a foto com as marcações e o laudo (já liberado ao cliente). Não dá para desfazer.');
    expect(alerta).toHaveTextContent('O laudo já foi liberado: o cliente deixa de vê-lo no app.');
    fireEvent.click(within(alerta).getByRole('button', { name: 'Cancelar' }));
    expect(within(s1).queryByRole('alert')).toBeNull();
    expect(within(s1).getByRole('button', { name: 'Excluir avaliação' })).toBeInTheDocument();
  });

  it('avaliação feita por outro profissional: o botão fica travado e diz o motivo', async () => {
    h.laudos = []; h.analises = analises.map((n) => ({ ...n, terapeuta_id: 'ter-2' }));
    montar(false);
    const [s3] = await avaliacoes();
    fireEvent.click(within(s3).getByRole('button', { name: /Biofotogrametria/ }));
    expect(within(s3).getByRole('button', { name: 'Excluir avaliação' })).toBeDisabled();
    expect(within(s3).getByRole('button', { name: 'Arquivar' })).toBeDisabled();
    expect(within(s3).getByText('Só quem fez a avaliação pode arquivar ou excluir. Esta foi feita por outro profissional da equipe.')).toBeInTheDocument();
  });

  it('a avaliação feita por você, quando as notas dizem quem fez, deixa excluir', async () => {
    h.laudos = []; h.analises = analises.map((n) => ({ ...n, terapeuta_id: 'ter-1' }));
    montar(false);
    const [s3] = await avaliacoes();
    fireEvent.click(within(s3).getByRole('button', { name: /Biofotogrametria/ }));
    expect(within(s3).getByRole('button', { name: 'Excluir avaliação' })).toBeEnabled();
  });

  it('a avaliação aberta também oferece Arquivar, entre comparar e excluir; fechada, não aparece', async () => {
    h.laudos = laudos; h.analises = analises;
    montar(false);
    const s1 = await avaliacaoDe('10/12/2026');
    expect(within(s1).queryByRole('button', { name: 'Arquivar' })).toBeNull();
    fireEvent.click(within(s1).getByRole('button', { name: /Biofotogrametria · 10\/12\/2026/ }));
    expect(within(s1).getByRole('button', { name: 'Arquivar' })).toBeEnabled();
    const ordem = [...s1.querySelectorAll('a, button')].map((e) => e.textContent?.trim()).filter((t) => t && /Comparar com outra avaliação|Arquivar|Excluir avaliação/.test(t));
    expect(ordem).toEqual(['Comparar com outra avaliação', 'Arquivar', 'Excluir avaliação']);
  });

  it('o cliente nunca vê evolução, comparação, arquivar nem exclusão', async () => {
    h.laudos = laudos; h.analises = analises;
    montar(true);
    const [botao] = await screen.findAllByRole('button', { name: /Avaliação postural por foto/ });
    fireEvent.click(botao);
    expect(screen.queryByRole('link', { name: /Evolução e comparação/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Comparar com outra avaliação/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Excluir avaliação/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Arquivar/ })).toBeNull();
    expect(h.tiposConsultados).not.toContain('analise_angular');
  });
});

describe('Exames posturais no histórico: avaliações arquivadas', () => {
  const ARQUIVADA = { em: '2026-12-20T10:00:00.000Z', por: 'ter-1' };
  const arquivadas = (ids: string[]) => analises.map((n) => (ids.includes(n.id) ? { ...n, dados_extras: { ...n.dados_extras, arquivada: ARQUIVADA } } : n));

  it('a avaliação arquivada sai da lista do profissional, que diz quantas há e onde ver', async () => {
    h.laudos = []; h.analises = arquivadas(['a3']);
    montar(false);
    const itens = await avaliacoes();
    expect(itens.map((i) => i.querySelector('button')?.textContent)).toEqual(['Biofotogrametria · 10/12/20262 posições · sem laudo ainda']);
    const atalho = screen.getByTestId('atalho-das-arquivadas');
    expect(atalho).toHaveTextContent('1 avaliação arquivada. Para ver, abra "Evolução e comparação".');
    expect(atalho).toHaveAttribute('href', '/analise-angular?paciente=p1&modo=estatistica');
  });

  it('com mais de uma, o atalho conta no plural', async () => {
    h.laudos = []; h.analises = arquivadas(['a1', 'a2']);
    montar(false);
    await avaliacoes();
    expect(screen.getByTestId('atalho-das-arquivadas')).toHaveTextContent('1 avaliação arquivada');
    cleanup();
    h.analises = arquivadas(['a1', 'a2', 'a3']);
    montar(false);
    await screen.findByText(/Todas as avaliações deste cliente estão arquivadas/);
    expect(screen.getByTestId('atalho-das-arquivadas')).toHaveTextContent('2 avaliações arquivadas');
  });

  it('só o laudo marcado já arquiva a avaliação inteira', async () => {
    h.laudos = [{ ...laudos[0], dados_extras: { ...laudos[0].dados_extras, arquivada: ARQUIVADA } }]; h.analises = analises;
    montar(false);
    const itens = await avaliacoes();
    expect(itens.map((i) => i.querySelector('button')?.textContent)).toEqual(['Biofotogrametria · 14/12/20261 posição · sem laudo ainda']);
    expect(screen.getByTestId('atalho-das-arquivadas')).toHaveTextContent('1 avaliação arquivada');
  });

  it('com todas arquivadas, não diz que não há avaliação e ainda leva à evolução, onde elas estão', async () => {
    h.laudos = []; h.analises = arquivadas(['a1', 'a2', 'a3']);
    montar(false);
    expect(await screen.findByText(/Todas as avaliações deste cliente estão arquivadas/)).toBeInTheDocument();
    expect(screen.queryByText(/Nenhuma avaliação postural por foto salva ainda/)).toBeNull();
    expect(screen.queryAllByTestId('avaliacao-postural')).toHaveLength(0);
    expect(screen.getByRole('link', { name: /^Evolução e comparação$/ })).toHaveAttribute('href', '/analise-angular?paciente=p1&modo=estatistica');
  });

  it('sem nenhuma arquivada, não aparece atalho nenhum', async () => {
    h.laudos = []; h.analises = analises;
    montar(false);
    await avaliacoes();
    expect(screen.queryByTestId('atalho-das-arquivadas')).toBeNull();
  });

  it('o cliente continua vendo o laudo liberado de uma avaliação arquivada', async () => {
    h.laudos = [{ ...laudos[0], dados_extras: { ...laudos[0].dados_extras, arquivada: ARQUIVADA } }]; h.analises = arquivadas(['a1', 'a2']);
    montar(true);
    const botoes = await screen.findAllByRole('button', { name: /Avaliação postural por foto/ });
    expect(botoes).toHaveLength(1);
    expect(botoes[0]).toHaveTextContent('1 achado confirmado(s) pelo seu profissional');
    fireEvent.click(botoes[0]);
    expect(screen.getByText('Pelve inclinada.')).toBeInTheDocument();
    expect(screen.queryByText(/arquivad/i)).toBeNull();
    expect(screen.queryByTestId('atalho-das-arquivadas')).toBeNull();
  });
});
