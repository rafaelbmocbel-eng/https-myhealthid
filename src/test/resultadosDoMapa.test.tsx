import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ResultadosDoMapa from '@/components/paciente/ResultadosDoMapa';
import { montarMapa } from '@/utils/myid/mapaCliente';

const h = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock('react-router-dom', async (importar) => ({
  ...(await importar<typeof import('react-router-dom')>()),
  useNavigate: () => h.navigate,
}));

const AGORA = new Date(2026, 11, 21, 12, 0, 0);
const dia = (m: number, d: number) => new Date(2026, m - 1, d, 12, 0, 0).toISOString();
const TUDO_BEM = { D: 1, EFI: 9, P: 1, I: 1, R: 9, C: 9, AF: 9, HID: 9, NUT: 9, ERG: 9, N: 1 };
const q = (instrumento: string, classificacao: string, escore: number | null, created_at: string) => ({
  instrumento, classificacao, escore, created_at,
});

// Do mais novo para o mais antigo, como o banco devolve.
const HISTORICO = [
  q('isi', 'insonia_moderada', 16, dia(12, 20)),
  q('phq9', 'humor_leve', 7, dia(12, 20)),
  q('pss10', 'estresse_moderado', 15, dia(12, 20)),
  q('nmq', 'localizado', null, dia(12, 20)),
  q('whoqol', 'qv_moderada', 62, dia(12, 20)),
  q('psfs', 'funcao_moderada', 5.7, dia(12, 20)),
  q('parq', 'liberado', 0, dia(12, 20)),
  q('phq9', 'humor_moderado', 10, dia(11, 7)),
  q('isi', 'insonia_subliminar', 13, dia(11, 8)),
  q('pss10', 'estresse_moderado', 14, dia(11, 7)),
  q('phq9', 'humor_moderado', 13, dia(10, 3)),
  q('nmq', 'difuso', null, dia(10, 3)),
  q('psfs', 'funcao_reduzida', 3.6, dia(10, 3)),
];

function montar(historico = HISTORICO) {
  const mapa = montarMapa({ scores: TUDO_BEM, alertasMarcados: false, questionarios: historico })!;
  return render(
    <MemoryRouter>
      <ResultadosDoMapa resultados={mapa.resultados} evolucoes={mapa.evolucoes} agora={AGORA} />
    </MemoryRouter>,
  );
}

beforeEach(() => h.navigate.mockReset());
afterEach(cleanup);

function linhaDe(sigla: string): HTMLElement {
  return screen.getAllByRole('listitem').find((li) => within(li).queryByText(sigla)) as HTMLElement;
}

describe('Resultados dos questionários com evolução', () => {
  it('cada linha mostra a etiqueta e a frase da mudança', () => {
    montar();
    expect(within(linhaDe('PHQ-9')).getByText('Melhorou')).toBeTruthy();
    expect(within(linhaDe('PHQ-9')).getByText('Desde 07/11: Sintomas moderados para Sintomas leves.')).toBeTruthy();
    expect(within(linhaDe('ISI')).getByText('Mais difícil que antes')).toBeTruthy();
    expect(within(linhaDe('ISI')).getByText('Desde 08/11: Insônia leve para Insônia moderada.')).toBeTruthy();
    expect(within(linhaDe('PSS-10')).getByText('Parecido')).toBeTruthy();
    expect(within(linhaDe('PSS-10')).getByText('Mesma faixa desde 07/11.')).toBeTruthy();
    expect(within(linhaDe('Nórdico')).getByText('Melhorou')).toBeTruthy();
    expect(within(linhaDe('PSFS')).getByText('Melhorou')).toBeTruthy();
    expect(within(linhaDe('PSFS')).getByText(/5,7 de 10/)).toBeTruthy();
  });

  it('quem respondeu uma vez vê "Primeira resposta" e a data para refazer, e a linha não abre nada', () => {
    montar();
    const li = linhaDe('WHOQOL-bref');
    expect(within(li).getByText('Primeira resposta')).toBeTruthy();
    expect(within(li).getByText('Refaça a partir de 20/03/2027 para ver se mudou.')).toBeTruthy();
    expect(within(li).queryByRole('button')).toBeNull();
  });

  it('PAR-Q+ fica como antes: sem etiqueta e sem evolução', () => {
    montar();
    const li = linhaDe('PAR-Q+');
    expect(within(li).queryByText(/Melhorou|Parecido|Mais difícil|Primeira resposta/)).toBeNull();
    expect(within(li).queryByRole('button')).toBeNull();
  });

  it('só as linhas com mais de uma resposta são botões', () => {
    montar();
    const botoes = screen.getAllByRole('button').map((b) => b.textContent ?? '');
    expect(botoes).toHaveLength(5);
    expect(botoes.every((t) => /Ver evolução/.test(t))).toBe(true);
  });

  it('tocar abre a folha com a frase, o gráfico, a tabela de respostas e o prazo para refazer', async () => {
    montar();
    fireEvent.click(within(linhaDe('PHQ-9')).getByRole('button'));
    const folha = await screen.findByRole('dialog');
    expect(within(folha).getByText('PHQ-9 · Humor')).toBeTruthy();
    expect(within(folha).getByText('Questionário sobre a Saúde do Paciente')).toBeTruthy();
    expect(within(folha).getByText('Melhorou')).toBeTruthy();
    expect(within(folha).getByText(/Em 20\/12 você saiu de/)).toBeTruthy();
    expect(within(folha).getByRole('img', { name: /Gráfico de linha com as respostas de PHQ-9/ })).toBeTruthy();
    expect(within(folha).getByText('Nota menor é melhor. As faixas coloridas mostram em que grupo cada nota cai.')).toBeTruthy();

    const tabela = within(folha).getByRole('table');
    const linhas = within(tabela).getAllByRole('row').map((r) => r.textContent);
    expect(linhas).toEqual([
      '20/127 de 27Sintomas leves',
      '07/1110 de 27Sintomas moderados',
      '03/1013 de 27Sintomas moderados',
    ]);
    expect(within(folha).getByText('Você pode refazer a partir de 17/01/2027. Refazer mostra se a mudança continua.')).toBeTruthy();
    expect(within(folha).getByText('Isto é uma triagem para orientar o cuidado. Não é um diagnóstico.')).toBeTruthy();
  });

  it('tocar num ponto mostra a data, a nota e a faixa', async () => {
    montar();
    fireEvent.click(within(linhaDe('PHQ-9')).getByRole('button'));
    const folha = await screen.findByRole('dialog');
    fireEvent.click(within(folha).getByRole('button', { name: '07/11: 10 de 27, Sintomas moderados' }));
    expect(within(folha).getByRole('status').textContent).toBe('07/11: 10 de 27, Sintomas moderados');
  });

  it('quando fica mais difícil: a frase diz que acontece e há o botão do profissional da área', async () => {
    montar();
    fireEvent.click(within(linhaDe('ISI')).getByRole('button'));
    const folha = await screen.findByRole('dialog');
    expect(within(folha).getByText(/Isso acontece\. Se continuar pesando, vale conversar com um profissional de saúde\./)).toBeTruthy();
    fireEvent.click(within(folha).getByRole('button', { name: 'Encontrar um profissional de Psicologia' }));
    expect(h.navigate).toHaveBeenCalledWith('/paciente/profissionais?categoria=Psicologia&origem=mapa');
  });

  it('quando melhorou para uma faixa sem sinal, não oferece botão de profissional', async () => {
    montar();
    fireEvent.click(within(linhaDe('PHQ-9')).getByRole('button'));
    const folha = await screen.findByRole('dialog');
    expect(within(folha).queryByRole('button', { name: /Encontrar um profissional/ })).toBeNull();
  });

  it('Nórdico (sem nota): a tabela mostra só a faixa e o gráfico é por faixa', async () => {
    montar();
    fireEvent.click(within(linhaDe('Nórdico')).getByRole('button'));
    const folha = await screen.findByRole('dialog');
    expect(within(folha).getByText('Cada ponto mostra a faixa da resposta. As cores indicam o grupo.')).toBeTruthy();
    const linhas = within(within(folha).getByRole('table')).getAllByRole('row').map((r) => r.textContent);
    expect(linhas).toEqual(['20/12Sintomas localizados', '03/10Sintomas em várias regiões']);
  });

  it('o subtítulo do ISI não usa o nome oficial com "Gravidade"', async () => {
    montar();
    fireEvent.click(within(linhaDe('ISI')).getByRole('button'));
    const folha = await screen.findByRole('dialog');
    expect(within(folha).getByText('Como está o seu sono')).toBeTruthy();
    expect(within(folha).queryByText(/Gravidade/)).toBeNull();
  });

  it('nenhum texto da folha usa palavra que assusta', async () => {
    montar();
    for (const sigla of ['ISI', 'PSS-10', 'Nórdico', 'PSFS']) {
      fireEvent.click(within(linhaDe(sigla)).getByRole('button'));
      const folha = await screen.findByRole('dialog');
      expect(folha.textContent).not.toMatch(/cr[ií]tic|\bgrav|perig|urgente|piorou|alto risco/i);
      fireEvent.keyDown(folha, { key: 'Escape' });
    }
  });
});

describe('o que o profissional recebe não muda', () => {
  it('a evolução fica fora de "resultados", e o resumo compartilhado não leva o histórico', async () => {
    const { montarMapaCompartilhado } = await import('@/utils/myid/mapaCliente');
    const mapa = montarMapa({ scores: TUDO_BEM, alertasMarcados: false, questionarios: HISTORICO })!;
    expect(Object.keys(mapa.resultados[0])).toEqual(['id', 'sigla', 'nome', 'escore', 'escoreMax', 'classificacao']);
    const resumo = montarMapaCompartilhado(mapa, ['mapa', 'resultados', 'metas'], AGORA)!;
    const texto = JSON.stringify(resumo);
    expect(texto).not.toMatch(/evolu|pontos|refazerDesde|created_at|"data"/);
    expect(resumo.resultados).toHaveLength(mapa.resultados.length);
  });
});
