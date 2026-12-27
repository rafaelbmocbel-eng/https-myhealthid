import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import LaudoPosturalCliente from '@/components/paciente/LaudoPosturalCliente';
import { ROTULO_NIVEL, montarItens, montarLaudoLiberado, type LaudoLiberado, type RevisaoDoLaudo } from '@/lib/angular/laudoPostural';

afterEach(cleanup);

// Dados inventados. A avaliação é guardada foto por foto; o laudo que o cliente lê sai da cabeça aos pés.
const medida = (id: string, graus: number) => ({ id, graus, texto: `Achado de ${id}.` });
const posicoes = [
  { posicao: 'frente' as const, medidas: [medida('joelho-d', 176), medida('pelve', 4), medida('ombros', 5), medida('cabeca', 4)] },
  { posicao: 'perfil_d' as const, medidas: [medida('pelve-perfil', 14), medida('cva', 40)] },
  { posicao: 'costas' as const, medidas: [medida('ombros', 2), medida('pelve', 3)] },
];
const confirmar = (chaves: string[], extra: Record<string, unknown> = {}) => Object.fromEntries(chaves.map((c) => [c, { estado: 'confirmado' as const, mostrarCliente: true, ...extra }]));
const laudoDaSessao = (revisao: RevisaoDoLaudo = confirmar(montarItens(posicoes, 30, {}).map((i) => i.chave))): LaudoLiberado => montarLaudoLiberado(montarItens(posicoes, 30, revisao));
const dados = (liberado: LaudoLiberado | null) => ({ esquema: 1, sessao_id: 's1', revisao: {}, liberado });

const cartoes = () => within(screen.getByTestId('laudo-postural-cliente')).getAllByRole('listitem');
const titulo = (li: HTMLElement) => li.querySelector('p')?.textContent;
const foto = (li: HTMLElement) => within(li).getByText(/^Foto de /).textContent;

describe('Laudo postural como o cliente lê', () => {
  it('mostra os achados da cabeça aos pés, mesmo que a avaliação tenha sido feita foto por foto', () => {
    render(<LaudoPosturalCliente dadosExtras={dados(laudoDaSessao())} />);
    expect(cartoes().map(titulo)).toEqual(['Cabeça', 'Cabeça para a frente', 'Ombros', 'Ombros', 'Pelve', 'Pelve', 'Inclinação da pelve', 'Joelho direito']);
  });

  it('cada achado diz de qual foto veio, e o mesmo achado de duas fotos fica lado a lado e dá para distinguir', () => {
    render(<LaudoPosturalCliente dadosExtras={dados(laudoDaSessao())} />);
    const lista = cartoes();
    expect(lista.map(foto)).toEqual([
      'Foto de frente', 'Foto de perfil direito', 'Foto de frente', 'Foto de costas', 'Foto de frente', 'Foto de costas', 'Foto de perfil direito', 'Foto de frente',
    ]);
    expect([titulo(lista[2]), titulo(lista[3])]).toEqual(['Ombros', 'Ombros']);
  });

  it('o valor, a classificação, o que o exame mostrou e o que fazer continuam em cada cartão', () => {
    const revisao = {
      ...confirmar(['frente:cabeca']),
      'costas:ombros': { estado: 'confirmado' as const, mostrarCliente: true, achado: 'Ombro de costas um pouco mais alto.', causa: 'Bolsa sempre no mesmo lado.', conduta: 'Trocar o lado da bolsa.' },
    };
    render(<LaudoPosturalCliente dadosExtras={dados(laudoDaSessao(revisao))} />);
    const [cabeca, ombros] = cartoes();
    expect(titulo(cabeca)).toBe('Cabeça');
    expect(cabeca).toHaveTextContent(`4,0° · ${ROTULO_NIVEL.leve}`);
    expect(cabeca).toHaveTextContent('Achado de cabeca.');
    expect(cabeca).toHaveTextContent('O que fazer:');
    expect(cabeca).not.toHaveTextContent('O que o exame mostrou:');
    expect(ombros).toHaveTextContent('Foto de costas');
    expect(ombros).toHaveTextContent('2,0°');
    expect(ombros).toHaveTextContent('Ombro de costas um pouco mais alto.');
    expect(ombros).toHaveTextContent('O que o exame mostrou: Bolsa sempre no mesmo lado.');
    expect(ombros).toHaveTextContent('O que fazer: Trocar o lado da bolsa.');
  });

  it('só aparece o que o profissional confirmou e marcou para o cliente, e o aviso de que não é diagnóstico fica no fim', () => {
    const revisao = {
      ...confirmar(['perfil_d:cva']),
      'frente:ombros': { estado: 'confirmado' as const, mostrarCliente: false },
      'frente:pelve': { estado: 'descartado' as const, mostrarCliente: true },
    };
    render(<LaudoPosturalCliente dadosExtras={dados(laudoDaSessao(revisao))} />);
    expect(cartoes().map(titulo)).toEqual(['Cabeça para a frente']);
    expect(screen.getByTestId('laudo-postural-cliente')).toHaveTextContent('Achados da foto confirmados pelo seu profissional no exame físico. Não é diagnóstico isolado');
  });

  it('laudo liberado sem nenhum achado marcado avisa o cliente; sem laudo liberado não mostra nada', () => {
    const { rerender } = render(<LaudoPosturalCliente dadosExtras={dados(laudoDaSessao({}))} />);
    expect(screen.getByTestId('laudo-postural-cliente')).toHaveTextContent('Seu profissional revisou a avaliação e não marcou achados para mostrar aqui.');
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    rerender(<LaudoPosturalCliente dadosExtras={dados(null)} />);
    expect(screen.queryByTestId('laudo-postural-cliente')).toBeNull();
    rerender(<LaudoPosturalCliente dadosExtras={null} />);
    expect(screen.queryByTestId('laudo-postural-cliente')).toBeNull();
  });

  it('um achado gravado sem a posição (laudo de uma versão antiga) aparece sem a linha da foto, e a lista segue como foi gravada', () => {
    const antigo: LaudoLiberado = {
      liberadoEm: '2026-12-10T10:00:00.000Z',
      itens: [
        { posicao: 'frente', vista: '', regiao: 'Pelve', valor: '6,1°', nivel: 'acentuado', achado: 'Pelve inclinada.', conduta: 'Fortalecer glúteo médio.' },
        { posicao: 'frente', vista: 'Frente', regiao: 'Cabeça', valor: '4,0°', nivel: 'leve', achado: 'Cabeça de lado.', conduta: 'Alongar o pescoço.' },
      ],
    };
    render(<LaudoPosturalCliente dadosExtras={dados(antigo)} />);
    const [pelve, cabeca] = cartoes();
    expect([titulo(pelve), titulo(cabeca)]).toEqual(['Pelve', 'Cabeça']);
    expect(within(pelve).queryByText(/^Foto de/)).toBeNull();
    expect(foto(cabeca)).toBe('Foto de frente');
  });
});
