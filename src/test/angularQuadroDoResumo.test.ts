import { describe, expect, it } from 'vitest';
import type { MedidaSalva, PosicaoDaNota } from '@/lib/angular/comparar';
import { juntarBlocosIguais, secaoDeMusculos, type BlocoDeMusculos } from '@/lib/angular/laudoPostural';
import {
  LEGENDA_DO_QUADRO, NOME_DA_COLUNA, itensDoQuadro, leiturasPorPosicao, nivelDoQuadro, type ItemDoQuadro, type LeiturasPorPosicao,
} from '@/lib/angular/quadroDoResumo';
import { resumoPorRegiao, type LinhaDoResumo, type PosicaoDeFoto } from '@/lib/angular/resumoPorRegiao';
import { TEXTO_SEM_HIPOTESE_DEFINIDA, type LinhaDoResultado } from '@/lib/angular/resultadoDireto';

const m = (id: string, graus: number, extra: Partial<MedidaSalva> = {}): MedidaSalva => ({ id, graus, ...extra });
const alto = (lado: 'direito' | 'esquerdo') => `Linha: lado ${lado} mais alto.`;
const vista = (posicao: PosicaoDaNota, medidas: MedidaSalva[]) => ({ posicao, medidas });

const NIVEL_ACENTUADO = 7.2;
const NIVEL_LEVE = 5.6;
const ALINHADO = 2;

/** Os itens do quadro da linha `chave` do resumo, montados com as mesmas peças que o PDF usa. */
function quadroDe(chave: string, vistas: { posicao: PosicaoDaNota; medidas: MedidaSalva[] }[], idadeAnos = 34) {
  const resumo = resumoPorRegiao(vistas, { idadeAnos });
  const linha = resumo.grupos.flatMap((g) => g.linhas).find((l) => l.chave === chave) as LinhaDoResumo;
  return itensDoQuadro(linha, resumo.colunas, leiturasPorPosicao(vistas, idadeAnos));
}

const ombro = (graus: number, lado: 'direito' | 'esquerdo' = 'direito') => m('ombros', graus, { texto: alto(lado) });
const TENSOS_DO_OMBRO_DIREITO = 'Trapézio superior e elevador da escápula do lado direito';
const FRACOS_DO_OMBRO_DIREITO = 'Trapézio inferior e serrátil anterior do lado direito';

// ---------------------------------------------------------------------------
describe('quadro do resumo: o que cada posição leu', () => {
  it('só as quatro posições da sessão têm leitura; o perfil de nota antiga e a análise livre ficam de fora', () => {
    const leituras = leiturasPorPosicao([
      vista('frente', [ombro(NIVEL_ACENTUADO)]), vista('perfil_sem_lado', [m('cva', 40)]), vista('livre', [m('livre', 12)]),
    ], 34);
    expect([...leituras.keys()]).toEqual(['frente']);
  });

  it('cada posição guarda as suas linhas por id, com o nível e o resultado em palavras', () => {
    const frente = leiturasPorPosicao([vista('frente', [ombro(NIVEL_ACENTUADO), m('cabeca', ALINHADO, { texto: alto('direito') })])], 34).get('frente')!;
    expect([...frente.keys()]).toEqual(['ombros', 'cabeca']);
    expect(frente.get('ombros')).toMatchObject({ nivel: 'acentuado', alinhado: false, resultado: { titulo: 'Ombro direito mais alto' } });
    expect(frente.get('cabeca')).toMatchObject({ nivel: null, alinhado: true });
  });

  it('duas vistas da mesma posição valem como uma só, e a medida repetida fica com a última', () => {
    const frente = leiturasPorPosicao([
      vista('frente', [ombro(NIVEL_ACENTUADO), m('cabeca', 4, { texto: alto('esquerdo') })]),
      vista('frente', [ombro(ALINHADO)]),
    ], 34).get('frente')!;
    expect([...frente.keys()].sort()).toEqual(['cabeca', 'ombros']);
    expect(frente.get('ombros')!.alinhado).toBe(true);
  });

  it('a idade chega ao laudo: o ângulo craniovertebral de menor de idade não tem nível', () => {
    const perfil = [vista('perfil_d', [m('cva', 40, { texto: 'CVA.' })])];
    expect(leiturasPorPosicao(perfil, 34).get('perfil_d')!.get('cva')!.nivel).toBe('acentuado');
    expect(leiturasPorPosicao(perfil, 9).get('perfil_d')!.get('cva')!.nivel).toBeNull();
    expect(leiturasPorPosicao(perfil, null).get('perfil_d')!.get('cva')!.nivel).toBeNull();
  });
});

// ---------------------------------------------------------------------------
describe('quadro do resumo: itens de cada linha', () => {
  it('a mesma leitura em duas posições vira um item só, com a origem dita e o nível de cada posição', () => {
    const itens = quadroDe('ombros', [vista('frente', [ombro(NIVEL_ACENTUADO)]), vista('costas', [ombro(NIVEL_LEVE)])]);
    expect(itens).toEqual<ItemDoQuadro[]>([{
      origem: 'Frente e Costas',
      titulo: 'Ombro direito mais alto',
      apoio: 'esquerdo mais baixo',
      niveis: [{ texto: 'Frente: Acentuado', nivel: 'acentuado' }, { texto: 'Costas: Leve', nivel: 'leve' }],
      condicional: false,
      musculos: [{ rotulo: 'Tensos', texto: TENSOS_DO_OMBRO_DIREITO }, { rotulo: 'Fracos', texto: FRACOS_DO_OMBRO_DIREITO }],
      semGrupos: null,
    }]);
  });

  it('o mesmo nível nas posições juntas é dito uma vez só, sem o nome da posição', () => {
    const [item, ...resto] = quadroDe('ombros', [vista('frente', [ombro(NIVEL_ACENTUADO)]), vista('costas', [ombro(NIVEL_ACENTUADO + 0.4)])]);
    expect(resto).toEqual([]);
    expect(item.origem).toBe('Frente e Costas');
    expect(item.niveis).toEqual([{ texto: 'Acentuado', nivel: 'acentuado' }]);
  });

  it('lado diferente entre as posições não se junta: um item por posição, na ordem das colunas', () => {
    const itens = quadroDe('ombros', [vista('costas', [ombro(NIVEL_LEVE, 'esquerdo')]), vista('frente', [ombro(NIVEL_ACENTUADO, 'direito')])]);
    expect(itens.map((i) => [i.origem, i.titulo, i.apoio])).toEqual([
      ['Frente', 'Ombro direito mais alto', 'esquerdo mais baixo'],
      ['Costas', 'Ombro esquerdo mais alto', 'direito mais baixo'],
    ]);
    expect(itens[0].musculos[0].texto).toContain('lado direito');
    expect(itens[1].musculos[0].texto).toContain('lado esquerdo');
    expect(itens.map((i) => i.niveis)).toEqual([[{ texto: 'Acentuado', nivel: 'acentuado' }], [{ texto: 'Leve', nivel: 'leve' }]]);
  });

  it('a posição que está alinhada não entra no item: quem diz é a célula da tabela', () => {
    const itens = quadroDe('ombros', [vista('frente', [ombro(NIVEL_ACENTUADO)]), vista('costas', [ombro(ALINHADO)])]);
    expect(itens).toHaveLength(1);
    expect(itens[0].origem).toBe('Frente');
    expect(itens[0].niveis).toEqual([{ texto: 'Acentuado', nivel: 'acentuado' }]);
    expect(quadroDe('ombros', [vista('frente', [ombro(ALINHADO)]), vista('costas', [ombro(ALINHADO)])])).toEqual([]);
  });

  it('o item segue a ordem das colunas da tabela, e não a ordem em que as posições chegaram', () => {
    const vistas = [vista('costas', [ombro(NIVEL_LEVE)]), vista('frente', [ombro(NIVEL_ACENTUADO)])];
    const resumo = resumoPorRegiao(vistas, { idadeAnos: 34 });
    const linha = resumo.grupos[0].linhas.find((l) => l.chave === 'ombros')!;
    const leituras = leiturasPorPosicao(vistas, 34);
    expect(itensDoQuadro(linha, ['frente', 'costas'], leituras)[0].origem).toBe('Frente e Costas');
    expect(itensDoQuadro(linha, ['costas', 'frente'], leituras)[0].origem).toBe('Costas e Frente');
  });

  it('linhas de par (joelho D / E): cada lado é lido à parte e a origem diz o lado antes da posição', () => {
    const joelhos = [m('joelho-d', 168, { sentido: 'valgo', texto: 'Joelho D.' }), m('joelho-e', 191, { sentido: 'varo', texto: 'Joelho E.' })];
    const itens = quadroDe('joelho-frente', [vista('frente', joelhos), vista('costas', joelhos)]);
    expect(itens.map((i) => i.origem)).toEqual(['Joelho D · Frente e Costas', 'Joelho E · Frente e Costas']);
    expect(itens[0]).toMatchObject({ titulo: 'Joelho em valgo', apoio: 'joelho para dentro', niveis: [{ texto: 'Acentuado', nivel: 'acentuado' }], semGrupos: null });
    expect(itens[0].musculos.map((p) => p.rotulo)).toEqual(['Tensos', 'Fracos']);
    // Varo não tem hipótese com apoio em estudo: o item diz isso no lugar dos grupos.
    expect(itens[1]).toMatchObject({ titulo: 'Joelho em varo', apoio: 'joelho para fora', musculos: [], condicional: false, semGrupos: 'Sem hipótese com apoio em estudo (joelho em varo).' });
  });

  it('linhas de par: os dois lados com a mesma leitura continuam em itens separados, cada um com o seu lado', () => {
    const joelhos = [m('joelho-d', 168, { sentido: 'valgo', texto: 'Joelho D.' }), m('joelho-e', 168, { sentido: 'valgo', texto: 'Joelho E.' })];
    const itens = quadroDe('joelho-frente', [vista('frente', joelhos)]);
    expect(itens.map((i) => [i.origem, i.titulo])).toEqual([['Joelho D · Frente', 'Joelho em valgo'], ['Joelho E · Frente', 'Joelho em valgo']]);
  });

  it('três posições com a mesma leitura: a origem separa as primeiras por vírgula e fecha com "e"', () => {
    const lida = leiturasPorPosicao([vista('frente', [ombro(NIVEL_ACENTUADO)])], 34).get('frente')!;
    const leituras: LeiturasPorPosicao = new Map<PosicaoDeFoto, typeof lida>([['frente', lida], ['perfil_d', lida], ['costas', lida]]);
    const [item, ...resto] = itensDoQuadro({ ids: ['ombros'] }, ['frente', 'perfil_d', 'costas'], leituras);
    expect(resto).toEqual([]);
    expect(item.origem).toBe('Frente, Perfil D e Costas');
    expect(item.niveis).toEqual([{ texto: 'Acentuado', nivel: 'acentuado' }]);
  });

  it('só junta quando tudo o que o item diz é igual: grupos diferentes, ou "sem hipótese definida" em só uma das posições, mantêm os itens separados', () => {
    const base = leiturasPorPosicao([vista('frente', [ombro(NIVEL_ACENTUADO)])], 34).get('frente')!.get('ombros')!;
    const itens = (costas: LinhaDoResultado) => itensDoQuadro({ ids: ['ombros'] }, ['frente', 'costas'], new Map<PosicaoDeFoto, ReadonlyMap<string, LinhaDoResultado>>([
      ['frente', new Map([['ombros', base]])], ['costas', new Map([['ombros', costas]])],
    ]));
    expect(itens(base)).toHaveLength(1);
    expect(itens({ ...base, musculos: { ...base.musculos!, partes: base.musculos!.partes.slice(0, 1) } })).toHaveLength(2);
    expect(itens({ ...base, semHipoteseDefinida: true })).toHaveLength(2);
  });

  it('par com um lado só: o outro lado não ganha item', () => {
    const itens = quadroDe('joelho-frente', [vista('frente', [m('joelho-d', 168, { sentido: 'valgo', texto: 'Joelho D.' })])]);
    expect(itens.map((i) => i.origem)).toEqual(['Joelho D · Frente']);
  });

  it('só se o exame confirmar: a medida que a foto não separa de normal tem os grupos marcados como condicionais e nenhum nível', () => {
    const [item] = quadroDe('protracao-ombro', [vista('perfil_d', [m('protracao-ombro', 52, { texto: 'Protração.' })]), vista('perfil_e', [m('protracao-ombro', 52, { texto: 'Protração.' })])]);
    expect(item).toMatchObject({ origem: 'Perfil D e Perfil E', titulo: null, apoio: null, niveis: [], condicional: true, semGrupos: null });
    expect(item.musculos.map((p) => p.rotulo)).toEqual(['Tensos', 'Fracos']);
  });

  it('medida com laudo e sem hipótese definida diz isso no lugar dos grupos, e o nível continua', () => {
    const [item] = quadroDe('tronco-perfil', [vista('perfil_d', [m('tronco-perfil', 4.2, { texto: 'Tronco.' })]), vista('perfil_e', [m('tronco-perfil', 4.2, { texto: 'Tronco.' })])]);
    expect(item).toMatchObject({ origem: 'Perfil D e Perfil E', musculos: [], condicional: false, semGrupos: TEXTO_SEM_HIPOTESE_DEFINIDA, niveis: [{ texto: 'Leve', nivel: 'leve' }] });
  });

  it('medida que só tem grupos (sem lado nem sentido) não tem título nem apoio', () => {
    const [item] = quadroDe('cva', [vista('perfil_d', [m('cva', 40, { texto: 'CVA.' })])]);
    expect(item).toMatchObject({ origem: 'Perfil D', titulo: 'Cabeça para a frente', apoio: null, niveis: [{ texto: 'Acentuado', nivel: 'acentuado' }] });
    const [cifose] = quadroDe('cifose', [vista('perfil_d', [m('curvas-coluna', 52, { texto: 'Cifose torácica (estimativa de superfície).' })])]);
    expect(cifose).toMatchObject({ origem: 'Perfil D', titulo: null, apoio: null, niveis: [], condicional: true });
  });

  it('a linha usa a primeira medida da lista que a posição tem (a cifose antiga e a nova ocupam a mesma linha)', () => {
    const antiga = quadroDe('cifose', [vista('perfil_d', [m('curvas-coluna', 52, { texto: 'Cifose torácica (estimativa de superfície).' })])]);
    const nova = quadroDe('cifose', [vista('perfil_d', [m('cifose', 52, { texto: 'Cifose torácica (estimativa de superfície).' })])]);
    expect(antiga).toHaveLength(1);
    expect(nova).toHaveLength(1);
  });

  it('medida sem texto de laudo (braços, cotovelos) não tem quadro, e o que está alinhado também não', () => {
    expect(quadroDe('braco', [vista('frente', [m('braco-d', 12, { sentido: 'afastado do tronco', texto: 'Braço.' })])])).toEqual([]);
    expect(quadroDe('cotovelos', [vista('frente', [m('cotovelos', 5.2, { texto: alto('direito') })])])).toEqual([]);
    expect(quadroDe('cabeca', [vista('frente', [m('cabeca', ALINHADO, { texto: alto('direito') })])])).toEqual([]);
  });

  it('posição sem leitura (perfil de nota antiga) e linha sem medida nas posições: nada a dizer', () => {
    const vistas = [vista('perfil_sem_lado', [m('cva', 40, { texto: 'CVA.' })]), vista('frente', [ombro(NIVEL_ACENTUADO)])];
    expect(quadroDe('cva', vistas)).toEqual([]);
    const resumo = resumoPorRegiao(vistas, { idadeAnos: 34 });
    const linha = resumo.grupos.flatMap((g) => g.linhas).find((l) => l.chave === 'cva')!;
    expect(itensDoQuadro(linha, ['perfil_sem_lado', 'frente'], leiturasPorPosicao(vistas, 34))).toEqual([]);
  });

  it('as posições de uma linha são nomeadas como no cabeçalho do resumo', () => {
    const colunas: Record<PosicaoDeFoto, string> = { frente: 'Frente', perfil_d: 'Perfil D', perfil_e: 'Perfil E', costas: 'Costas', perfil_sem_lado: 'Perfil' };
    expect(NOME_DA_COLUNA).toEqual(colunas);
  });
});

// ---------------------------------------------------------------------------
describe('quadro do resumo: a cor da barra', () => {
  const item = (niveis: ItemDoQuadro['niveis']): ItemDoQuadro => ({ origem: 'Frente', titulo: null, apoio: null, niveis, condicional: false, musculos: [], semGrupos: null });

  it('o nível mais alto entre os itens manda; sem nível nenhum a barra fica sem cor de nível', () => {
    const leve = { texto: 'Leve', nivel: 'leve' as const };
    const acentuado = { texto: 'Acentuado', nivel: 'acentuado' as const };
    expect(nivelDoQuadro([item([leve]), item([acentuado])])).toBe('acentuado');
    expect(nivelDoQuadro([item([leve, acentuado])])).toBe('acentuado');
    expect(nivelDoQuadro([item([]), item([leve])])).toBe('leve');
    expect(nivelDoQuadro([item([])])).toBeNull();
    expect(nivelDoQuadro([])).toBeNull();
  });
});

describe('quadro do resumo: a legenda', () => {
  it('explica o quadro, a cor da barra e que são hipóteses da foto, não diagnóstico', () => {
    expect(LEGENDA_DO_QUADRO).toContain('Quadro sob uma medida');
    expect(LEGENDA_DO_QUADRO).toContain('vermelha no nível acentuado, amarela no leve e cinza quando a foto não classifica');
    expect(LEGENDA_DO_QUADRO).toContain('hipóteses tiradas só da foto');
    expect(LEGENDA_DO_QUADRO).toContain('não são diagnóstico');
  });
});

// ---------------------------------------------------------------------------
describe('juntarBlocosIguais: o mesmo texto de detalhe não se repete entre as posições', () => {
  const secao = (vistas: { posicao: 'frente' | 'costas' | 'perfil_d' | 'perfil_e'; medidas: MedidaSalva[] }[]) => secaoDeMusculos(vistas, 34);
  const joelhoValgo = (id: 'joelho-d' | 'joelho-e', graus: number) => m(id, graus, { sentido: 'valgo', texto: 'Joelho.' });

  it('frente e costas com a mesma hipótese viram um bloco só, e o título traz as medidas de cada posição', () => {
    const blocos = juntarBlocosIguais(secao([
      { posicao: 'frente', medidas: [ombro(NIVEL_ACENTUADO)] }, { posicao: 'costas', medidas: [ombro(NIVEL_LEVE)] },
    ]).blocos);
    expect(blocos).toHaveLength(1);
    expect(blocos[0]).toMatchObject({ vista: '', regiao: 'Ombros e braços', medidas: ['Frente: Ombros 7,2° (acentuado)', 'Costas: Ombros 5,6° (leve)'] });
  });

  it('bloco que não se repete só ganha o nome da posição na frente das medidas', () => {
    const original = secao([{ posicao: 'frente', medidas: [ombro(NIVEL_ACENTUADO)] }]).blocos;
    const [bloco] = juntarBlocosIguais(original);
    expect(bloco).toEqual({ ...original[0], vista: '', medidas: ['Frente: Ombros 7,2° (acentuado)'] });
    expect(bloco.hipotese).toBe(original[0].hipotese);
  });

  it('as medidas de uma mesma posição ficam juntas depois do nome dela, na ordem em que vieram', () => {
    const vistas = [
      { posicao: 'frente' as const, medidas: [joelhoValgo('joelho-d', 168), joelhoValgo('joelho-e', 169)] },
      { posicao: 'costas' as const, medidas: [joelhoValgo('joelho-d', 170)] },
    ];
    const original = secao(vistas).blocos;
    expect(original.map((b) => b.medidas.length)).toEqual([2, 1]);
    const blocos = juntarBlocosIguais(original);
    expect(blocos).toHaveLength(1);
    expect(blocos[0].medidas).toEqual([
      'Frente: Joelho direito 168,0° (acentuado) · Joelho esquerdo 169,0° (acentuado)',
      'Costas: Joelho direito 170,0° (acentuado)',
    ]);
  });

  it('dois blocos da mesma posição com a mesma hipótese juntam as medidas sob o nome dela, na ordem em que vieram', () => {
    const hipotese = secao([{ posicao: 'frente', medidas: [joelhoValgo('joelho-d', 168)] }]).blocos[0].hipotese;
    const a: BlocoDeMusculos = { vista: 'Frente', regiao: 'Joelhos', medidas: ['Joelho direito 168,0° (acentuado)'], condicional: null, hipotese, nota: '' };
    const [junto, ...resto] = juntarBlocosIguais([
      a, { ...a, medidas: ['Joelho esquerdo 169,0° (acentuado)'] }, { ...a, vista: 'Costas', medidas: ['Joelho direito 170,0° (acentuado)'] },
    ]);
    expect(resto).toEqual([]);
    expect(junto.medidas).toEqual([
      'Frente: Joelho direito 168,0° (acentuado) · Joelho esquerdo 169,0° (acentuado)',
      'Costas: Joelho direito 170,0° (acentuado)',
    ]);
  });

  it('hipótese diferente na mesma região não se junta (cabeça de frente e de perfil), mas os dois perfis com a mesma leitura sim', () => {
    const blocos = juntarBlocosIguais(secao([
      { posicao: 'frente', medidas: [m('cabeca', 8.2, { texto: alto('esquerdo') })] },
      { posicao: 'perfil_d', medidas: [m('cva', 40, { texto: 'CVA.' })] },
      { posicao: 'perfil_e', medidas: [m('cva', 40, { texto: 'CVA.' })] },
    ]).blocos);
    expect(blocos.map((b) => [b.regiao, b.medidas])).toEqual([
      ['Cabeça e pescoço', ['Frente: Cabeça 8,2° (acentuado)']],
      ['Cabeça e pescoço', ['Perfil direito: Cabeça para a frente 40,0° (acentuado)', 'Perfil esquerdo: Cabeça para a frente 40,0° (acentuado)']],
    ]);
  });

  it('a mesma hipótese em regiões diferentes não se junta, e cada região continua contígua na ordem da cabeça aos pés', () => {
    const blocos = juntarBlocosIguais(secao([
      { posicao: 'frente', medidas: [ombro(NIVEL_ACENTUADO), m('cabeca', 8.2, { texto: alto('esquerdo') }), joelhoValgo('joelho-d', 168)] },
      { posicao: 'costas', medidas: [ombro(NIVEL_LEVE), m('cabeca', 3.8, { texto: alto('esquerdo') }), joelhoValgo('joelho-d', 170)] },
    ]).blocos);
    expect(blocos.map((b) => b.regiao)).toEqual(['Cabeça e pescoço', 'Ombros e braços', 'Joelhos']);
    expect(blocos.map((b) => b.medidas.length)).toEqual([2, 2, 2]);
  });

  it('ressalva e nota diferentes mantêm os blocos separados (menor de idade tem nota que adulto não tem)', () => {
    const a: BlocoDeMusculos = { vista: 'Frente', regiao: 'Joelhos', medidas: ['Joelho direito 168,0° (acentuado)'], condicional: null, hipotese: secao([{ posicao: 'frente', medidas: [joelhoValgo('joelho-d', 168)] }]).blocos[0].hipotese, nota: 'nota A' };
    expect(juntarBlocosIguais([a, { ...a, vista: 'Costas' }])).toHaveLength(1);
    expect(juntarBlocosIguais([a, { ...a, vista: 'Costas', nota: 'nota B' }])).toHaveLength(2);
    expect(juntarBlocosIguais([a, { ...a, vista: 'Costas', condicional: 'só se o exame confirmar' }])).toHaveLength(2);
    expect(juntarBlocosIguais([a, { ...a, vista: 'Costas', regiao: 'Tornozelos e pés' }])).toHaveLength(2);
    expect(juntarBlocosIguais([a, { ...a, vista: 'Costas', hipotese: { ...a.hipotese, tensos: ['outro músculo'] } }])).toHaveLength(2);
  });

  it('sem blocos não há o que juntar, e a lista de entrada não é alterada', () => {
    expect(juntarBlocosIguais([])).toEqual([]);
    const original = secao([{ posicao: 'frente', medidas: [ombro(NIVEL_ACENTUADO)] }, { posicao: 'costas', medidas: [ombro(NIVEL_LEVE)] }]).blocos;
    const copia = JSON.parse(JSON.stringify(original)) as BlocoDeMusculos[];
    juntarBlocosIguais(original);
    expect(original).toEqual(copia);
  });
});
