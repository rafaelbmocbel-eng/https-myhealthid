import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { SeletorDeAnterior, TabelaComparacao } from '@/components/angular/ResumoSessao';
import { compararSessoes } from '@/lib/angular/comparar';
import { agruparPorSessao, type NotaDeAnalise } from '@/lib/angular/sessao';

interface M { id: string; graus: number; texto: string; unidade?: 'cm' | '%' }
const PREVISTAS = ['frente', 'perfil_d', 'perfil_e', 'costas'];
const nota = (id: string, sessao: string, quando: string, medidas: M[]): NotaDeAnalise => ({
  id, created_at: quando,
  dados_extras: { vista: 'frente', esquema: 2, metodo: 'marcacao_manual', versao_pontos: 3, medidas, sessao: { id: sessao, ordem: 1, previstas: PREVISTAS, iniciadaEm: quando } },
});
const medidas = (ombros: number, pelve: number, cabeca: number): M[] => [
  { id: 'pelve', graus: pelve, texto: `Pelve: ${pelve},0°, lado direito mais alto.` },
  { id: 'ombros', graus: ombros, texto: `Linha dos ombros: ${ombros},0°, lado direito mais alto.` },
  { id: 'cabeca-anterior-cm', graus: cabeca, unidade: 'cm', texto: `Cabeça à frente: ${cabeca},0 cm.` },
];
const sessoes = agruparPorSessao([
  nota('a1', 's1', '2026-10-12T12:00:00.000Z', medidas(4, 2, 3)),
  nota('a2', 's2', '2026-12-21T12:00:00.000Z', medidas(2, 6, 5)),
]);
const comparacao = compararSessoes(sessoes[0], sessoes[1]);

afterEach(cleanup);

describe('TabelaComparacao: o que muda com as opções', () => {
  it('sem opções fica como na comparação dentro da sessão: sem faixas de região e sem marcador', () => {
    render(<TabelaComparacao comparacao={comparacao} />);
    expect(screen.queryAllByTestId('faixa-da-variacao')).toHaveLength(0);
    expect(screen.queryByTestId('legenda-do-marcador')).toBeNull();
    expect(screen.queryAllByRole('columnheader').filter((t) => t.getAttribute('colspan') === '4')).toHaveLength(0);
    expect(screen.getByText(/O número não mostra o lado/)).toBeInTheDocument();
  });

  it('agrupar põe uma faixa por região, da cabeça aos pés, mesmo com as medidas salvas fora de ordem', () => {
    render(<TabelaComparacao comparacao={comparacao} agrupar />);
    const faixas = screen.getAllByRole('columnheader').filter((t) => t.getAttribute('colspan') === '4').map((t) => t.textContent);
    expect(faixas).toEqual(['Cabeça e pescoço', 'Ombros e braços', 'Pelve e quadril']);
    expect(screen.queryAllByTestId('faixa-da-variacao')).toHaveLength(0);
  });

  it('marcador diz "dentro de 3°" ou "maior que 3°" só nas variações em graus, e mostra a legenda', () => {
    render(<TabelaComparacao comparacao={comparacao} marcador />);
    const faixas = screen.getAllByTestId('faixa-da-variacao');
    // Ombros: 2° de diferença; pelve: 4°; a cabeça está em cm e fica sem marcador.
    expect(faixas.map((f) => f.getAttribute('data-faixa')).sort()).toEqual(['acima_do_erro', 'dentro_do_erro']);
    const legenda = screen.getByTestId('legenda-do-marcador');
    expect(legenda).toHaveTextContent('dentro de 3° = a diferença cabe no erro do método da foto.');
    expect(legenda).toHaveTextContent('maior que 3° = passou desse erro, mas isso ainda não prova que a postura mudou');
    const linhaDaCabeca = screen.getAllByRole('row').find((r) => r.textContent?.includes('Orelha à frente'))!;
    expect(linhaDaCabeca).toHaveTextContent('+2,0 cm');
    expect(within(linhaDaCabeca).queryByTestId('faixa-da-variacao')).toBeNull();
  });
});

describe('SeletorDeAnterior: o texto das opções', () => {
  it('por padrão escreve a data e marca a primeira como "(mais recente)"', () => {
    render(<SeletorDeAnterior sessoes={sessoes} valor="" aoMudar={() => undefined} />);
    const opcoes = [...(screen.getByRole('combobox', { name: 'Avaliação anterior' }) as HTMLSelectElement).options].map((o) => o.textContent);
    expect(opcoes[0]).toContain('(mais recente)');
    expect(opcoes[1]).not.toContain('(mais recente)');
  });

  it('com o texto de cada opção e sem a marca, usa o que a tela pediu', () => {
    render(<SeletorDeAnterior sessoes={sessoes} valor="" aoMudar={() => undefined} rotulo="Antes" rotuloDe={(s) => `avaliação ${s.id}`} marcarMaisRecente={false} />);
    const opcoes = [...(screen.getByRole('combobox', { name: 'Antes' }) as HTMLSelectElement).options].map((o) => o.textContent);
    expect(opcoes).toEqual(['avaliação s2', 'avaliação s1']);
  });
});
