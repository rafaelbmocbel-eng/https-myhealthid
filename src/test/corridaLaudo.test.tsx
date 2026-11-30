import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('@/utils/pdfLogoHelper', () => ({ addLogoToDoc: vi.fn(async () => {}) }));

const escritas: string[] = [];
interface DocPdf { text: (txt: string | string[], x: number, y: number, op?: unknown) => unknown }

// Anota cada texto escrito no PDF: o conteúdo do PDF não é texto legível no teste.
vi.mock('jspdf', async (importarOriginal) => {
  const original = await importarOriginal<{ default: new (...args: unknown[]) => DocPdf }>();
  const Real = original.default;
  function Embrulhado(this: unknown, ...args: unknown[]) {
    const doc = new Real(...args);
    const text = doc.text.bind(doc);
    doc.text = (txt, x, y, op) => {
      for (const linha of Array.isArray(txt) ? txt : [txt]) escritas.push(String(linha));
      return text(txt, x, y, op);
    };
    return doc;
  }
  Object.assign(Embrulhado, Real);
  Embrulhado.prototype = Real.prototype;
  return { ...original, default: Embrulhado };
});

import PontosAConferir from '../components/angular/video/laudo/PontosAConferir';
import TabelaRepeticoes from '../components/angular/video/laudo/TabelaRepeticoes';
import { analisarMovimento, BIBLIOTECA, montarLaudo, protocoloDo, termoProibido, type AnaliseMovimento, type Biblioteca, type LaudoMovimento } from '../lib/angular/movimento';
import { notaDoGatilhoSemEstudo, TEXTO_SEM_INDISPONIVEIS } from '../lib/angular/movimento/frases';
import { gerarPdfLaudo, textoSeguroParaPdf } from '../lib/angular/movimento/laudoPdf';
import type { ChaveAchado, TipoGatilho } from '../lib/angular/movimento/tipos';
import { analiseDeTodosOsCaminhos, BIBLIOTECA_FIXA, contexto, FONTE_A, PDF_SEGURO, SEM_BIBLIOTECA, SO_FRASES_DO_LAUDO, textos, VERBO_CAUSAL } from './movimentoLaudoFixtures';
import { gerarCorridaLateral, verdadeCorridaLateral, type ConfigCorridaLateral } from './movimentoMotorSintetico';

/*
 * Fatia 3 da avaliação de corrida: o laudo e o PDF do protocolo `corrida_lateral` montados sobre a análise do motor (figura sintética de valor conhecido),
 * a tabela de passadas com as colunas "Pé" e "Saída do pé", a frase "nas passadas do pé", os pontos a conferir com o protocolo real e as notas de achado de
 * nível (P11). Nada aqui é dado clínico: são curvas inventadas.
 */

afterEach(cleanup);

const p = protocoloDo('corrida_lateral');
const LATIN1 = new RegExp('^[\\x20-\\x7E\\u00A0-\\u00FF]*$');

const getContextOriginal = HTMLCanvasElement.prototype.getContext;
// O jsdom não implementa canvas e reclama a cada chamada: sem contexto, o gráfico simplesmente fica de fora do PDF.
beforeAll(() => { HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof getContextOriginal; });
afterAll(() => { HTMLCanvasElement.prototype.getContext = getContextOriginal; });
beforeEach(() => { escritas.length = 0; });

const analisar = (c: ConfigCorridaLateral, opcoes: Parameters<typeof analisarMovimento>[2] = {}): AnaliseMovimento =>
  analisarMovimento(p, gerarCorridaLateral(c), { eventos: verdadeCorridaLateral(c).eventos, ...opcoes });

/** Pé D com mais flexão do joelho no apoio e tempo de contato menor que o do pé E: dois achados de diferença entre os pés. */
const DOIS_ACHADOS: ConfigCorridaLateral = { flexaoApoio: { D: 55, E: 35 }, tempoContato: { D: 0.2, E: 0.26 } };

const laudoDe = (a: AnaliseMovimento, taxaEfetivaFps = 120, biblioteca: Biblioteca = BIBLIOTECA): LaudoMovimento =>
  montarLaudo(a, contexto({ taxaEfetivaFps, paciente: 'Paciente de Teste', profissional: 'Dr. Exemplo' }), biblioteca);

describe('laudo da corrida de lado montado sobre o motor', () => {
  const analise = analisar(DOIS_ACHADOS);
  const laudo = laudoDe(analise);

  it('o cabeçalho traz o protocolo, o plano de câmera, a taxa e as passadas completas', () => {
    const linha = (rotulo: string) => laudo.cabecalho.linhas.find((l) => l.rotulo === rotulo)?.valor;
    expect(laudo.protocolo).toBe('corrida_lateral');
    expect(linha('Protocolo')).toBe('Corrida — vista lateral');
    expect(linha('Plano de câmera')).toBe('vista lateral');
    expect(linha('Taxa efetiva de quadros')).toMatch(/120/);
    expect(linha('Passadas')).toBe(`${analise.repeticoes.length} passadas`);
    expect(analise.repeticoes.every((r) => !r.sinalizadores.includes('incompleta'))).toBe(true);
    expect(laudo.cabecalho.subtitulo).toContain('Corrida — vista lateral');
  });

  it('a tabela das passadas identificadas tem as colunas Pé e Saída do pé, e o pé de cada passada alterna D, E', () => {
    const tabela = laudo.medidasPorRepeticao.tabelas[0];
    expect(tabela.titulo).toBe('Passadas identificadas (tempos no vídeo)');
    expect(tabela.colunas).toEqual(['Passada', 'Pé', 'Início (s)', 'Saída do pé (s)', 'Fim (s)', 'Duração (s)', 'Observação']);
    const pes = tabela.linhas.map((l) => l[1]);
    expect(pes.length).toBeGreaterThan(20);
    pes.forEach((pe, k) => expect(pe, `passada ${k + 1}`).toBe(k % 2 === 0 ? 'direito' : 'esquerdo'));
    expect(tabela.legenda).toContain('Segmentação: Cada passada vai do contato inicial de um pé ao contato seguinte do mesmo pé');
    expect(tabela.legenda).not.toContain('Ponto mais baixo');
    for (const l of tabela.linhas) expect(Number(l[3].replace(',', '.'))).toBeGreaterThan(Number(l[2].replace(',', '.')));
  });

  it('cada medida do protocolo tem a sua tabela, com o pé na coluna e na linha, e o tempo de contato do pé certo', () => {
    const tabelas = laudo.medidasPorRepeticao.tabelas;
    expect(tabelas).toHaveLength(2 + p.medidas.length);
    const contato = tabelas.find((t) => t.titulo === 'Tempo de contato (s)');
    expect(contato?.colunas).toEqual(['Passada', 'Pé direito', 'Pé esquerdo']);
    expect(contato?.linhas[0]).toEqual(['1 · pé direito', '0,20', '–']);
    expect(contato?.linhas[1]).toEqual(['2 · pé esquerdo', '–', '0,26']);
    const oscilacao = tabelas.find((t) => t.titulo === 'Oscilação vertical da pelve (% do comprimento da perna)');
    expect(oscilacao?.colunas).toEqual(['Passada', 'Valor']);
  });

  it('os achados de diferença entre os pés dizem "nas passadas do pé", nomeiam o pé e não citam hipótese com fonte', () => {
    const chaves = laudo.achados.map((a) => a.achado.chave);
    expect(chaves).toEqual(expect.arrayContaining(['assimetria_flexao_joelho_apoio_corrida', 'assimetria_tempo_contato_corrida']));
    expect(laudo.achados.length).toBeGreaterThanOrEqual(2);
    for (const a of laudo.achados) {
      expect(a.achado.gatilho).toBe('assimetria_entre_lados');
      expect(a.descricao).toContain('nas passadas do pé direito');
      expect(a.descricao).toContain('nas passadas do pé esquerdo');
      expect(a.descricao).not.toContain('no lado');
      expect(a.situacao).toBe('sem referência');
      expect(a.semBiblioteca).toBe(false);
      expect(a.hipoteses.length).toBeGreaterThan(0);
      for (const h of a.hipoteses) {
        expect(h.forca).toBe('a confirmar');
        expect(h.referencias).toEqual([]);
        expect(h.ressalva).toMatch(/sem referência verificada/i);
      }
      expect(a.conferir.length).toBeGreaterThan(0);
      for (const c of a.conferir) expect(c.semReferenciaVerificada).toBe(true);
    }
    const joelho = laudo.achados.find((a) => a.achado.chave === 'assimetria_flexao_joelho_apoio_corrida');
    expect(joelho?.achado.lado).toBe('D');
    expect(joelho?.titulo).toContain('Pico de flexão do joelho no apoio');
    expect(laudo.achados.find((a) => a.achado.chave === 'assimetria_tempo_contato_corrida')?.achado.lado).toBe('E');
    expect(laudo.referencias).toEqual([]);
  });

  it('a corrida de lado não tem achado indisponível, e a limitação do protocolo vai inteira para o laudo', () => {
    expect(laudo.indisponiveis.itens).toEqual([]);
    expect(laudo.indisponiveis.paragrafos).toEqual([TEXTO_SEM_INDISPONIVEIS]);
    expect(laudo.limitacoes.itens).toEqual([...new Set(p.limitacoes)]);
    expect(laudo.limitacoes.itens.join(' ')).toContain('Este aplicativo não foi validado para corrida.');
  });

  it('o método define u_tempo antes de usá-lo, diz que o valor lido no contato sai alisado e traz as regras dos gatilhos da corrida', () => {
    const metodo = laudo.metodo.paragrafos.join('\n');
    expect(metodo.indexOf('Tempos: u = n ÷ taxa efetiva da trilha')).toBeGreaterThan(-1);
    expect(metodo.indexOf('Tempos: u = n ÷ taxa efetiva da trilha')).toBeLessThan(metodo.indexOf('u_tempo'));
    expect(metodo).toContain('Nos eventos da corrida, n = 2, e u nunca fica abaixo de 20 ms');
    expect(metodo).toContain('O valor lido continua sendo o da série suavizada, isto é, sai alisado; a incerteza informada inclui esse viés, mas não corrige o valor');
    expect(metodo).toContain(p.segmentacao);
    expect(laudo.metodo.tabelas[0].linhas.map((r) => r[0])).toEqual([
      'Diferença entre os lados maior que a incerteza e que a variação entre repetições', 'Variação entre repetições maior que a incerteza', 'Repetição discrepante em relação à mediana',
    ]);
  });

  it('os gráficos marcam o contato e a saída do pé de cada passada, nos pontos do protocolo', () => {
    expect(laudo.graficos.map((g) => g.titulo)).toEqual([
      'Quadril: ângulo ao longo do tempo', 'Joelho: ângulo ao longo do tempo', 'Tornozelo: ângulo ao longo do tempo', 'Tíbia: ângulo ao longo do tempo', 'Pé: ângulo ao longo do tempo',
      'Inclinação do tronco: ângulo ao longo do tempo',
    ]);
    const tipos = new Set(laudo.graficos[0].grafico.marcadores?.map((m) => m.tipo));
    expect(tipos).toEqual(new Set(['contato', 'saida']));
  });

  it('o laudo inteiro não usa palavra de julgamento, só caracteres que o PDF imprime, e não afirma causa fora da biblioteca', () => {
    const frases = textos(laudo, SO_FRASES_DO_LAUDO);
    expect(frases.length).toBeGreaterThan(150);
    for (const t of frases) {
      expect(termoProibido(t), t).toBeNull();
      expect(PDF_SEGURO.test(t), t).toBe(true);
    }
    for (const t of textos(laudo, SEM_BIBLIOTECA)) expect(VERBO_CAUSAL.test(t), t).toBe(false);
  });

  it('a 60 quadros por segundo o laudo conta que o achado de tempo de contato não foi avaliado, e a tabela de tempos segue', () => {
    const a60 = analisar({ ...DOIS_ACHADOS, fps: 60 });
    const l = laudoDe(a60, 60);
    expect(l.achados.map((x) => x.achado.chave)).toContain('assimetria_flexao_joelho_apoio_corrida');
    expect(l.achados.map((x) => x.achado.chave)).not.toContain('assimetria_tempo_contato_corrida');
    expect(l.achados.some((x) => x.achado.medida === 'tempo_contato')).toBe(false);
    const aviso = l.resumo.paragrafos.find((x) => x.includes('não foi avaliado'));
    expect(aviso).toBe('Aviso da análise: Com 60 quadros por segundo cada quadro vale cerca de 17 ms: o achado "Diferença entre os lados no tempo de contato" exige 100 quadros por segundo ou mais e não foi avaliado. A medida segue na tabela, como observação.');
    expect(l.medidasPorRepeticao.tabelas.some((t) => t.titulo === 'Tempo de contato (s)')).toBe(true);
    expect(termoProibido(aviso ?? '')).toBeNull();
  });
});

describe('notas dos achados de nível (P11)', () => {
  const NIVEL: ChaveAchado[] = ['inclinacao_tronco_corrida', 'padrao_contato_pe_corrida', 'posicao_pe_contato_corrida'];
  const SEM_NOTA: ChaveAchado[] = ['assimetria_tempo_contato_corrida', 'assimetria_flexao_joelho_apoio_corrida', 'assimetria_extensao_quadril_corrida'];

  it('as chaves de nível da corrida levam a nota de variação e de passada discrepante; só as duas com diferença por pé levam a de diferença entre os lados', () => {
    for (const chave of NIVEL) {
      expect(notaDoGatilhoSemEstudo(chave, 'variacao_entre_repeticoes'), chave).toContain('Nenhuma das fontes citadas estudou a variação do valor entre repetições');
      expect(notaDoGatilhoSemEstudo(chave, 'repeticao_discrepante'), chave).toContain('Nenhuma das fontes citadas estudou uma repetição que difere das demais');
      expect(notaDoGatilhoSemEstudo(chave, 'criterio_profissional'), chave).toBeNull();
    }
    expect(notaDoGatilhoSemEstudo('padrao_contato_pe_corrida', 'assimetria_entre_lados')).toContain('As fontes citadas comparam, em geral, grupos de pessoas');
    expect(notaDoGatilhoSemEstudo('posicao_pe_contato_corrida', 'assimetria_entre_lados')).toContain('As fontes citadas comparam, em geral, grupos de pessoas');
    expect(notaDoGatilhoSemEstudo('inclinacao_tronco_corrida', 'assimetria_entre_lados')).toBeNull();
    expect(notaDoGatilhoSemEstudo('valgo_dinamico', 'assimetria_entre_lados')).toContain('As fontes citadas comparam, em geral, grupos de pessoas');
  });

  it('os achados de diferença entre os pés (tempo, joelho, quadril) não levam nenhuma das notas', () => {
    const gatilhos: TipoGatilho[] = ['assimetria_entre_lados', 'variacao_entre_repeticoes', 'repeticao_discrepante', 'tendencia_primeira_ultima', 'criterio_profissional'];
    for (const chave of SEM_NOTA) for (const g of gatilhos) expect(notaDoGatilhoSemEstudo(chave, g), `${chave} / ${g}`).toBeNull();
  });

  it('no laudo, a nota fecha a ressalva do fator que tem fonte, e o fator sem fonte fica sem ela', () => {
    const biblioteca: Biblioteca = {
      ...BIBLIOTECA,
      posicao_pe_contato_corrida: {
        chave: 'posicao_pe_contato_corrida', titulo: 'Posição do tornozelo',
        fatores: [
          { id: 'com_fonte', texto: 'Um fator de teste com fonte inventada.', forca: 'observacional', fontes: [FONTE_A], ressalva: 'Estudo de teste.' },
          { id: 'sem_fonte', texto: 'Um fator de teste sem fonte.', forca: 'a_confirmar', fontes: [], ressalva: 'Sem referência verificada.' },
        ],
        conferir: [{ texto: 'Conferir o contato.', semReferenciaVerificada: true }],
      },
    };
    const analise = analisar({ avancoDoTornozelo: { D: 0.1, E: 0 } });
    const l = laudoDe(analise, 120, biblioteca);
    const posicao = l.achados.find((a) => a.achado.chave === 'posicao_pe_contato_corrida' && a.achado.gatilho === 'assimetria_entre_lados');
    expect(posicao).toBeDefined();
    const [comFonte, semFonte] = posicao?.hipoteses ?? [];
    expect(comFonte.ressalva).toContain('As fontes citadas comparam, em geral, grupos de pessoas');
    expect(comFonte.referencias).toEqual([1]);
    expect(semFonte.ressalva).toBe('Sem referência verificada.');
    expect(semFonte.referencias).toEqual([]);
  });
});

describe('tabela de passadas e pontos a conferir com o protocolo real da corrida', () => {
  const analise = analisar({});

  it('a tabela das passadas mostra "Saída do pé" e o pé ao lado do número, com o rótulo "passadas"', () => {
    render(<TabelaRepeticoes analise={analise} protocolo={p} />);
    const bloco = screen.getByTestId('repeticoes-identificadas');
    fireEvent.click(within(bloco).getByRole('button'));
    expect(within(bloco).getByRole('columnheader', { name: 'Saída do pé' })).toBeInTheDocument();
    expect(within(bloco).queryByRole('columnheader', { name: 'Ponto mais baixo' })).toBeNull();
    const cabecas = within(bloco).getAllByRole('rowheader').map((c) => c.textContent);
    expect(cabecas.slice(0, 4)).toEqual(['1 · D', '2 · E', '3 · D', '4 · E']);
    const medida = screen.getByTestId('medida-tempo_contato');
    fireEvent.click(within(medida).getAllByRole('button')[0]);
    expect(within(medida).getByRole('columnheader', { name: 'Pé direito' })).toBeInTheDocument();
    const titulosDaTabela = Array.from(medida.querySelectorAll('th')).map((c) => c.textContent);
    expect(titulosDaTabela).toContain('Pé direito');
    expect(titulosDaTabela).toContain('Pé esquerdo');
    expect(within(medida).getAllByTestId('linha-repeticao')[0].querySelector('th')?.textContent).toBe('1 · pé direito');
  });

  it('o quadril distante perdido na hora do contato aparece nos pontos a conferir da posição do tornozelo, com "pé direito" e "Passada"', () => {
    const c: ConfigCorridaLateral = { perdidos: (_i, t) => (t > 2.2 && t < 2.5 ? ['quadril_e'] : []) };
    const comPerda = analisarMovimento(p, gerarCorridaLateral(c), { eventos: verdadeCorridaLateral(c).eventos });
    expect(comPerda.pontosPerdidos.entradas.length).toBeGreaterThan(0);
    render(<PontosAConferir pontosPerdidos={comPerda.pontosPerdidos} protocolo={p} />);
    const semValor = screen.getAllByTestId('medidas-sem-valor').map((x) => x.textContent ?? '').join(' ');
    expect(semValor).toContain('Posição do tornozelo em relação ao quadril no contato (pé direito)');
    expect(semValor).not.toMatch(/lado (direito|esquerdo)/);
    const primeiro = comPerda.pontosPerdidos.entradas[0];
    expect(screen.getByTestId(`pontos-repeticao-${primeiro.numero}`)).toHaveTextContent(`Passada ${primeiro.numero}`);
    expect(screen.getAllByText(/Quadril esquerdo/).length).toBeGreaterThan(0);
  });
});

describe('PDF do laudo da corrida', () => {
  const todosOsCaminhos = montarLaudo(analiseDeTodosOsCaminhos('corrida_lateral'), contexto({ taxaEfetivaFps: 120, paciente: 'Paciente de Teste', profissional: 'Dr. Exemplo' }), BIBLIOTECA_FIXA);
  const doMotor = laudoDe(analisar(DOIS_ACHADOS));

  it('gera um PDF não vazio, em A4, do laudo do motor e do laudo de todos os caminhos de texto', async () => {
    for (const l of [doMotor, todosOsCaminhos]) {
      const blob = await gerarPdfLaudo(l);
      expect(blob.size).toBeGreaterThan(5000);
      expect(blob.type).toBe('application/pdf');
    }
  });

  it('nenhum texto do laudo tem caractere que o PDF trocaria por "?", e tudo o que o PDF escreve é Latin-1', async () => {
    for (const l of [doMotor, todosOsCaminhos]) {
      for (const t of textos(l, new Set(['achado', 'grafico']))) {
        expect(textoSeguroParaPdf(t).split('?').length, t).toBe(t.split('?').length);
      }
    }
    escritas.length = 0;
    await gerarPdfLaudo(doMotor);
    expect(escritas.length).toBeGreaterThan(300);
    for (const e of escritas) expect(LATIN1.test(e), e).toBe(true);
  });

  it('o PDF traz o protocolo, a tabela das passadas com o pé e a saída do pé, a frase "nas passadas do pé" e a limitação do modelo de pose', async () => {
    escritas.length = 0;
    await gerarPdfLaudo(doMotor);
    const texto = escritas.join('\n').replace(/\s+/g, ' ');
    expect(texto).toContain('Corrida - vista lateral');
    expect(texto).toContain('Passadas identificadas (tempos no vídeo)');
    expect(texto).toContain('Saída do pé (s)');
    expect(texto).toContain('nas passadas do pé direito');
    expect(texto).toContain('Este aplicativo não foi validado para corrida.');
    expect(texto).toContain('Estimativa por vídeo');
  });
});
