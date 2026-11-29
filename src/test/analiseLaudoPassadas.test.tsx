import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import PontosAConferir from '../components/angular/video/laudo/PontosAConferir';
import TabelaRepeticoes from '../components/angular/video/laudo/TabelaRepeticoes';
import { protocoloDo } from '../lib/angular/movimento/protocolos';
import type { EntradaPontoPerdido, PassadasDoProtocolo, Protocolo } from '../lib/angular/movimento/tipos';
import { analiseFixa } from './movimentoLaudoFixtures';

/*
 * Componentes do laudo com um protocolo de passadas de outro gesto (como a corrida será): "pé", "Saída do pé" e o número da passada com
 * o pé dependem de o protocolo ter `passadas`, não de o gesto ser a marcha. Os protocolos são cópias da marcha; o real não muda.
 */

afterEach(cleanup);

const PASSADAS: PassadasDoProtocolo = { eventos: 'corrida_lateral', duracaoMinS: 0.3, duracaoMaxS: 1.6, quadrosDeIncertezaDoTempo: 2 };
const deCorrida = (): Protocolo => ({ ...protocoloDo('marcha_lateral'), gesto: 'corrida', passadas: PASSADAS });
const semPassadas = (): Protocolo => ({ ...protocoloDo('marcha_lateral'), passadas: undefined });

const entradaPerdida = (): EntradaPontoPerdido => ({
  id: 'tempo_apoio:D:0:joelho_d', medida: 'tempo_apoio', nomeMedida: 'Tempo de apoio', lado: 'D', repeticao: 0, numero: 1, regra: 'extremo',
  pontos: [{ ponto: 'joelho_d', rotulo: 'Joelho direito', quadrosSemPonto: 4, quadrosNaJanela: 12, faixas: [[10, 13]] }],
  janela: { inicioI: 5, fimI: 16, extremoI: 11, inicioT: 0.17, fimT: 0.53, extremoT: 0.37 },
  quadrosComValor: 8, quadrosNaJanela: 12, quadrosMinimos: 9, motivo: 'Faltou o joelho direito perto do extremo.',
});

describe('TabelaRepeticoes com protocolo de passadas', () => {
  const analise = analiseFixa('marcha_lateral');

  it('as passadas identificadas mostram "Saída do pé" e o pé ao lado do número', () => {
    render(<TabelaRepeticoes analise={analise} protocolo={deCorrida()} />);
    const bloco = screen.getByTestId('repeticoes-identificadas');
    fireEvent.click(within(bloco).getByRole('button'));
    expect(within(bloco).getByRole('columnheader', { name: 'Saída do pé' })).toBeInTheDocument();
    expect(within(bloco).queryByRole('columnheader', { name: 'Ponto mais baixo' })).toBeNull();
    expect(within(bloco).getAllByRole('rowheader').map((c) => c.textContent)).toEqual(['1 · D', '2 · E', '3 · D', '4 · E']);
  });

  it('a tabela de cada medida rotula o pé na coluna e na linha', () => {
    render(<TabelaRepeticoes analise={analise} protocolo={deCorrida()} />);
    const bloco = screen.getByTestId('medida-tempo_apoio');
    fireEvent.click(within(bloco).getAllByRole('button')[0]);
    expect(within(bloco).getByRole('columnheader', { name: 'Pé direito' })).toBeInTheDocument();
    expect(within(bloco).getByRole('columnheader', { name: 'Pé esquerdo' })).toBeInTheDocument();
    expect(within(bloco).getAllByTestId('linha-repeticao')[0].querySelector('th')?.textContent).toBe('1 · pé direito');
  });

  it('sem passadas mostra "Ponto mais baixo", o lado sem a palavra pé e só o número da repetição', () => {
    render(<TabelaRepeticoes analise={analise} protocolo={semPassadas()} />);
    const identificadas = screen.getByTestId('repeticoes-identificadas');
    fireEvent.click(within(identificadas).getByRole('button'));
    expect(within(identificadas).getByRole('columnheader', { name: 'Ponto mais baixo' })).toBeInTheDocument();
    expect(within(identificadas).queryByRole('columnheader', { name: 'Saída do pé' })).toBeNull();
    expect(within(identificadas).getAllByRole('rowheader').map((c) => c.textContent)).toEqual(['1', '2', '3', '4']);
    const medida = screen.getByTestId('medida-tempo_apoio');
    fireEvent.click(within(medida).getAllByRole('button')[0]);
    expect(within(medida).getByRole('columnheader', { name: 'Direito' })).toBeInTheDocument();
    expect(within(medida).queryByRole('columnheader', { name: 'Pé direito' })).toBeNull();
    expect(within(medida).getAllByTestId('linha-repeticao')[0].querySelector('th')?.textContent).toBe('1');
  });
});

describe('PontosAConferir com protocolo de passadas', () => {
  const pontosPerdidos = { entradas: [entradaPerdida()], porPonto: [] };

  it('as medidas sem valor dizem "pé direito"', () => {
    render(<PontosAConferir pontosPerdidos={pontosPerdidos} protocolo={deCorrida()} />);
    expect(screen.getByTestId('medidas-sem-valor')).toHaveTextContent('Medidas sem valor: Tempo de apoio (pé direito).');
    expect(screen.getByTestId('pontos-repeticao-1')).toHaveTextContent('Passada 1');
  });

  it('sem passadas dizem "lado direito"', () => {
    render(<PontosAConferir pontosPerdidos={pontosPerdidos} protocolo={semPassadas()} />);
    expect(screen.getByTestId('medidas-sem-valor')).toHaveTextContent('Medidas sem valor: Tempo de apoio (lado direito).');
  });
});
