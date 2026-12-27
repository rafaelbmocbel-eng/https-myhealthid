import { describe, expect, it } from 'vitest';
import { chaveDaMedida, escalaDoGrafico, evolucaoDaMedida, opcoesDeEvolucao, rotuloDaOpcao, rotulosDoEixo } from '@/lib/angular/evolucao';
import { agruparPorSessao, type NotaDeAnalise } from '@/lib/angular/sessao';

interface M { id: string; graus: number; texto?: string; unidade?: 'cm' | '%'; sentido?: string }

const PREVISTAS = ['frente', 'perfil_d', 'perfil_e', 'costas'];

/** Nota de uma posição de uma avaliação; `vista` 'perfil' leva o lado D. */
const nota = (id: string, sessao: string, quando: string, vista: 'frente' | 'perfil' | 'costas', medidas: M[], extra: Record<string, unknown> = {}): NotaDeAnalise => ({
  id, created_at: quando,
  dados_extras: {
    vista, ...(vista === 'perfil' ? { lado_perfil: 'D' } : {}), esquema: 2, metodo: 'marcacao_manual', versao_pontos: 3, medidas,
    sessao: { id: sessao, ordem: 1, previstas: PREVISTAS, iniciadaEm: quando }, ...extra,
  },
});

const ombros = (graus: number, lado: 'direito' | 'esquerdo' | null): M => ({
  id: 'ombros', graus, texto: lado ? `Linha dos ombros: ${graus},0°, lado ${lado} mais alto.` : `Linha dos ombros: ${graus},0°.`,
});

const OUT = '2026-10-12T12:00:00.000Z';
const NOV = '2026-11-16T12:00:00.000Z';
const DEZ = '2026-12-21T12:00:00.000Z';

describe('Opções de medida com evolução', () => {
  it('só entram as medidas que aparecem em duas ou mais avaliações, na mesma posição', () => {
    const sessoes = agruparPorSessao([
      nota('a1', 's1', OUT, 'frente', [ombros(4, 'direito'), { id: 'pelve', graus: 2, texto: 'Pelve: 2,0°, lado direito mais alto.' }]),
      nota('a2', 's2', DEZ, 'frente', [ombros(2, 'direito')]),
      nota('a3', 's2', DEZ, 'costas', [ombros(1, 'esquerdo')]),
    ]);
    const grupos = opcoesDeEvolucao(sessoes);
    expect(grupos.flatMap((g) => g.opcoes.map((o) => o.chave))).toEqual(['frente:ombros']);
    expect(grupos[0].opcoes[0]).toMatchObject({ id: 'ombros', posicao: 'frente', avaliacoes: 2, nome: expect.any(String) });
  });

  it('agrupa por região da cabeça aos pés e a mesma medida em duas posições vira duas opções', () => {
    const joelho: M = { id: 'joelho-d', graus: 174, texto: 'Joelho direito: 174,0°.', sentido: 'valgo' };
    const sessoes = agruparPorSessao([
      nota('a1', 's1', OUT, 'frente', [joelho, ombros(4, 'direito'), { id: 'cabeca', graus: 2, texto: 'Cabeça: 2,0°.' }]),
      nota('a2', 's2', DEZ, 'frente', [joelho, ombros(2, 'direito'), { id: 'cabeca', graus: 1, texto: 'Cabeça: 1,0°.' }]),
      nota('b1', 's1', OUT, 'costas', [ombros(3, 'direito')]),
      nota('b2', 's2', DEZ, 'costas', [ombros(3, 'esquerdo')]),
    ]);
    const grupos = opcoesDeEvolucao(sessoes);
    expect(grupos.map((g) => g.regiao)).toEqual(['Cabeça e pescoço', 'Ombros e braços', 'Joelhos']);
    expect(grupos[1].opcoes.map((o) => o.chave)).toEqual(['frente:ombros', 'costas:ombros']);
    expect(rotuloDaOpcao(grupos[1].opcoes[1])).toBe(`${grupos[1].opcoes[1].nome} · Costas`);
  });

  it('uma só avaliação não tem evolução', () => {
    const sessoes = agruparPorSessao([nota('a1', 's1', OUT, 'frente', [ombros(4, 'direito')])]);
    expect(opcoesDeEvolucao(sessoes)).toEqual([]);
    expect(evolucaoDaMedida(sessoes, { posicao: 'frente', id: 'ombros' })).toBeNull();
  });
});

describe('Evolução de uma medida com lado (ombros)', () => {
  const sessoes = agruparPorSessao([
    nota('a1', 's1', OUT, 'frente', [ombros(4, 'direito')], { versao_pontos: 1, foto: 'p1/postural/s1/frente.jpg' }),
    nota('a2', 's2', NOV, 'frente', [ombros(2, 'esquerdo')]),
    nota('a3', 's3', DEZ, 'frente', [ombros(1.5 as number, 'esquerdo')], { foto: 'p1/postural/s3/frente.jpg' }),
  ]);
  const evolucao = evolucaoDaMedida(sessoes, { posicao: 'frente', id: 'ombros' })!;

  it('mostra do mais antigo para o mais novo, com o lado como sinal: direito acima do zero, esquerdo abaixo', () => {
    expect(evolucao.pontos.map((p) => p.sessaoId)).toEqual(['s1', 's2', 's3']);
    expect(evolucao.pontos.map((p) => p.y)).toEqual([4, -2, -1.5]);
    expect(evolucao.eixo).toMatchObject({ comLado: true, acima: 'direito mais alto', abaixo: 'esquerdo mais alto', ideal: 0, faixa: 3 });
    expect(evolucao.avisoDoEixo).toBeNull();
    expect(evolucao.opcao).toMatchObject({ chave: 'frente:ombros', avaliacoes: 3, rotuloDaPosicao: 'Frente' });
  });

  it('o eixo e a faixa de 3° aparecem inteiros e o zero é uma das marcas', () => {
    expect(evolucao.eixo.minimo).toBeLessThanOrEqual(-3);
    expect(evolucao.eixo.maximo).toBeGreaterThanOrEqual(4);
    expect(evolucao.eixo.marcas).toContain(0);
    expect(evolucao.eixo.marcas[0]).toBe(evolucao.eixo.minimo);
    expect(evolucao.eixo.marcas[evolucao.eixo.marcas.length - 1]).toBe(evolucao.eixo.maximo);
  });

  it('o primeiro ponto não tem variação; a troca de lado deixa a diferença em branco com o motivo', () => {
    expect(evolucao.pontos[0].variacao).toBeNull();
    expect(evolucao.pontos[1].variacao).toMatchObject({ diferenca: null, motivo: 'lado-trocado', faixa: null });
    expect(evolucao.pontos[1].variacao?.explicacao).toMatch(/O lado mudou/);
  });

  it('mesma lado: a variação é a diferença dos números, com o marcador do erro do método', () => {
    expect(evolucao.pontos[2].variacao).toMatchObject({ diferenca: -0.5, motivo: undefined, faixa: 'dentro_do_erro' });
  });

  it('o texto do valor traz o número e o lado; foto guardada e método antigo são marcados em cada ponto', () => {
    expect(evolucao.pontos[0]).toMatchObject({ texto: '4,0° · direito mais alto', comFoto: true, metodoAntigo: true, versaoDosPontos: 1 });
    expect(evolucao.pontos[1]).toMatchObject({ comFoto: false, metodoAntigo: false });
    expect(evolucao.pontos[2]).toMatchObject({ comFoto: true, metodoAntigo: false });
  });

  it('avisa quando a anterior usou outra referência, dizendo qual foi a de cada uma', () => {
    expect(evolucao.pontos[0].referenciaDiferente).toBeNull();
    expect(evolucao.pontos[1].referenciaDiferente).toBe(
      'A anterior usou o centro do ombro sugerido pelo modelo; esta, a margem superior do ombro. A diferença pode não refletir mudança real.',
    );
    expect(evolucao.pontos[2].referenciaDiferente).toBeNull();
  });

  it('não classifica nada como melhora ou piora', () => {
    const tudo = JSON.stringify(evolucao);
    expect(tudo).not.toMatch(/melhor|pior|evoluiu|normal/i);
  });
});

describe('Evolução de medidas sem lado ou que são o próprio ângulo', () => {
  it('sem lado e sem ideal (ângulo craniovertebral): só o valor, sem faixa de erro', () => {
    const cva = (g: number): M => ({ id: 'cva', graus: g, texto: `Ângulo craniovertebral: ${g},0°.` });
    const sessoes = agruparPorSessao([
      nota('a1', 's1', OUT, 'perfil', [cva(48)]), nota('a2', 's2', NOV, 'perfil', [cva(50)]), nota('a3', 's3', DEZ, 'perfil', [cva(52)]),
    ]);
    const e = evolucaoDaMedida(sessoes, { posicao: 'perfil_d', id: 'cva' })!;
    expect(e.pontos.map((p) => p.y)).toEqual([48, 50, 52]);
    expect(e.eixo).toMatchObject({ comLado: false, ideal: null, faixa: null, acima: null, abaixo: null });
    expect(e.avisoDoEixo).toBeNull();
    expect(e.pontos.map((p) => p.variacao?.diferenca ?? null)).toEqual([null, 2, 2]);
  });

  it('ângulo com ideal de 180°: o valor é o próprio ângulo, a faixa do erro fica em volta de 180° e o lado vai para a tabela', () => {
    const j = (g: number, s: string): M => ({ id: 'joelho-d', graus: g, texto: `Joelho direito: ${g},0°, em ${s}.`, sentido: s });
    const sessoes = agruparPorSessao([nota('a1', 's1', OUT, 'frente', [j(174, 'valgo')]), nota('a2', 's2', DEZ, 'frente', [j(177, 'valgo')])]);
    const e = evolucaoDaMedida(sessoes, { posicao: 'frente', id: 'joelho-d' })!;
    expect(e.pontos.map((p) => p.y)).toEqual([174, 177]);
    expect(e.eixo).toMatchObject({ comLado: false, ideal: 180, faixa: 3 });
    expect(e.eixo.minimo).toBeLessThanOrEqual(174);
    expect(e.eixo.maximo).toBeGreaterThanOrEqual(183);
    expect(e.avisoDoEixo).toMatch(/o lado .* está na tabela/);
    expect(e.pontos[1].variacao).toMatchObject({ diferenca: 3, faixa: 'dentro_do_erro' });
  });

  it('medida de nível sem lado registrado em algum ponto: não inventa o sinal, mostra o tamanho e avisa', () => {
    const sessoes = agruparPorSessao([
      nota('a1', 's1', OUT, 'frente', [ombros(4, 'direito')]), nota('a2', 's2', DEZ, 'frente', [ombros(2, null)]),
    ]);
    const e = evolucaoDaMedida(sessoes, { posicao: 'frente', id: 'ombros' })!;
    expect(e.eixo.comLado).toBe(false);
    expect(e.pontos.map((p) => p.y)).toEqual([4, 2]);
    expect(e.eixo.minimo).toBe(0);
    expect(e.avisoDoEixo).toMatch(/só o tamanho/);
  });

  it('todos os pontos com valor zero (alinhado): sem lado a mostrar, no zero', () => {
    const sessoes = agruparPorSessao([
      nota('a1', 's1', OUT, 'frente', [{ id: 'ombros', graus: 0, texto: 'Ombros nivelados.' }]),
      nota('a2', 's2', DEZ, 'frente', [{ id: 'ombros', graus: 0, texto: 'Ombros nivelados.' }]),
    ]);
    const e = evolucaoDaMedida(sessoes, { posicao: 'frente', id: 'ombros' })!;
    expect(e.pontos.map((p) => p.y)).toEqual([0, 0]);
    expect(e.pontos[1].variacao).toMatchObject({ diferenca: 0, faixa: 'dentro_do_erro' });
    expect(e.avisoDoEixo).toBeNull();
  });

  it('um valor zero no meio entre lados iguais não atrapalha o sinal', () => {
    const sessoes = agruparPorSessao([
      nota('a1', 's1', OUT, 'frente', [ombros(4, 'esquerdo')]),
      nota('a2', 's2', NOV, 'frente', [{ id: 'ombros', graus: 0, texto: 'Ombros nivelados.' }]),
      nota('a3', 's3', DEZ, 'frente', [ombros(2, 'esquerdo')]),
    ]);
    const e = evolucaoDaMedida(sessoes, { posicao: 'frente', id: 'ombros' })!;
    expect(e.pontos.map((p) => p.y)).toEqual([-4, 0, -2]);
    expect(e.eixo).toMatchObject({ comLado: true, acima: 'direito mais alto', abaixo: 'esquerdo mais alto' });
  });

  it('unidade diferente da última avaliação: o ponto fica fora do gráfico e continua na tabela', () => {
    const sessoes = agruparPorSessao([
      nota('a1', 's1', OUT, 'perfil', [{ id: 'prumo-perfil-orelha-cm', graus: 3, unidade: 'cm', texto: 't' }]),
      nota('a2', 's2', NOV, 'perfil', [{ id: 'prumo-perfil-orelha-cm', graus: 40, texto: 't' }]),
      nota('a3', 's3', DEZ, 'perfil', [{ id: 'prumo-perfil-orelha-cm', graus: 41, texto: 't' }]),
    ]);
    const e = evolucaoDaMedida(sessoes, { posicao: 'perfil_d', id: 'prumo-perfil-orelha-cm' })!;
    expect(e.pontos.map((p) => p.y)).toEqual([null, 40, 41]);
    expect(e.pontos[1].variacao).toMatchObject({ diferenca: null, motivo: 'unidades-diferentes' });
    expect(e.avisoDoEixo).toMatch(/outra unidade/);
    expect(e.eixo.faixa).toBeNull();
  });
});

describe('Rótulos do eixo e escala', () => {
  it('data curta; com a hora quando duas avaliações são do mesmo dia; com o ano se passa de um ano', () => {
    expect(rotulosDoEixo(['2026-10-12T12:00:00.000Z', '2026-12-21T12:00:00.000Z'])).toEqual(['12/10', '21/12']);
    expect(rotulosDoEixo(['2026-12-25T12:00:00.000Z', '2026-12-25T17:30:00.000Z'])).toEqual(['25/12 09:00', '25/12 14:30']);
    expect(rotulosDoEixo(['2025-12-21T12:00:00.000Z', '2026-12-21T12:00:00.000Z'])).toEqual(['21/12/25', '21/12/26']);
    expect(rotulosDoEixo(['', '2026-12-21T12:00:00.000Z'])).toEqual(['—', '21/12']);
  });

  it('escala com marcas redondas que abrangem os valores e os obrigatórios', () => {
    const e = escalaDoGrafico([4, -2, -1.5], [-3, 3]);
    expect(e.minimo).toBeLessThanOrEqual(-3);
    expect(e.maximo).toBeGreaterThanOrEqual(4);
    expect(e.marcas).toContain(0);
    const passos = e.marcas.slice(1).map((m, i) => Math.round((m - e.marcas[i]) * 1e6) / 1e6);
    expect(new Set(passos).size).toBe(1);
    expect([1, 2, 5, 10, 20, 50]).toContain(passos[0]);
  });

  it('valor único, sem valores, e eixo que não pode ser negativo', () => {
    const unico = escalaDoGrafico([5]);
    expect(unico.minimo).toBeLessThan(5);
    expect(unico.maximo).toBeGreaterThan(5);
    expect(escalaDoGrafico([])).toEqual({ minimo: 0, maximo: 4, marcas: [0, 1, 2, 3, 4] });
    expect(escalaDoGrafico([0.5, 1], [0, 3], true).minimo).toBe(0);
    expect(escalaDoGrafico([0.5, 1], [0, 3], false).minimo).toBeLessThan(0);
  });

  it('a chave da opção é posição:medida', () => {
    expect(chaveDaMedida('perfil_d', 'cva')).toBe('perfil_d:cva');
  });
});
