import { describe, expect, it } from 'vitest';
import type { MedidaSalva } from '@/lib/angular/comparar';
import { MUSCULOS, escreverLado, hipoteseComLado, type LadoDoCorpo } from '@/lib/angular/laudoMusculos';
import { CORTE_CVA_ADULTO, ROTULO_FONTES, ROTULO_FRACOS, ROTULO_INCOMODOS, ROTULO_PESQUISA, ROTULO_SE_CONFIRMAR, ROTULO_TENSOS, linhasDoBloco, montarItens, secaoDeMusculos } from '@/lib/angular/laudoPostural';
import { SENTIDO } from '@/lib/angular/medidas';
import {
  ROTULO_FRACOS_CURTO, ROTULO_INCOMODO_CURTO, ROTULO_TENSOS_CURTO, TEXTO_SEM_HIPOTESE_DEFINIDA, TITULO_ALINHADO,
  linhasDoResultado, musculosDoItem, resultadoDaMedida, type LinhaDoResultado,
} from '@/lib/angular/resultadoDireto';

const m = (id: string, graus: number, extra: Partial<MedidaSalva> = {}): MedidaSalva => ({ id, graus, ...extra });
const alto = (lado: LadoDoCorpo) => `Linha: lado ${lado} mais alto.`;
const resultado = (medida: MedidaSalva) => resultadoDaMedida(medida);
const porId = (linhas: LinhaDoResultado[], id: string) => linhas.find((l) => l.id === id)!;
const semLado = (titulo: string, apoio: string | null = null) => ({ titulo, apoio, alto: null, ladoDosMusculos: null });

// ---------------------------------------------------------------------------
describe('resultadoDaMedida: de que lado está o desnível', () => {
  it.each([
    ['ombros', 'direito', 'Ombro direito mais alto', 'esquerdo mais baixo'],
    ['ombros', 'esquerdo', 'Ombro esquerdo mais alto', 'direito mais baixo'],
    ['quadris', 'direito', 'Quadril direito mais alto', 'esquerdo mais baixo'],
    ['cotovelos', 'esquerdo', 'Cotovelo esquerdo mais alto', 'direito mais baixo'],
    ['linha-joelhos', 'direito', 'Joelho direito mais alto', 'esquerdo mais baixo'],
    ['linha-tornozelos', 'esquerdo', 'Tornozelo esquerdo mais alto', 'direito mais baixo'],
    ['escapulas', 'esquerdo', 'Escápula esquerda mais alta', 'direita mais baixa'],
    ['pelve', 'direito', 'Crista ilíaca direita mais alta', 'esquerda mais baixa'],
  ] as const)('%s, lado %s mais alto: "%s"', (id, lado, titulo, apoio) => {
    expect(resultado(m(id, 7, { texto: alto(lado) }))).toEqual({ titulo, apoio, alto: lado, ladoDosMusculos: lado });
  });

  it('o desnível em cm usa o mesmo sujeito da medida em graus, e centímetro nunca é "alinhado"', () => {
    expect(resultado(m('ombros-cm', 0.4, { unidade: 'cm', texto: alto('direito') }))).toEqual({ titulo: 'Ombro direito mais alto', apoio: 'esquerdo mais baixo', alto: 'direito', ladoDosMusculos: 'direito' });
    expect(resultado(m('pelve-cm', 0.2, { unidade: 'cm', texto: alto('esquerdo') }))?.titulo).toBe('Crista ilíaca esquerda mais alta');
  });

  it('uma medida de altura fora da lista diz "Lado X mais alto"', () => {
    expect(resultado(m('altura-livre', 5, { texto: alto('esquerdo') }))).toEqual({ titulo: 'Lado esquerdo mais alto', apoio: 'lado direito mais baixo', alto: 'esquerdo', ladoDosMusculos: 'esquerdo' });
  });

  it('na cabeça o lóbulo mais alto é o lado oposto da inclinação: os músculos ficam no lado para onde a cabeça inclina', () => {
    expect(resultado(m('cabeca', 6, { texto: alto('direito') }))).toEqual({ titulo: 'Inclinada para a esquerda', apoio: 'orelha direita mais alta', alto: 'direito', ladoDosMusculos: 'esquerdo' });
    expect(resultado(m('cabeca', 6, { texto: alto('esquerdo') }))).toEqual({ titulo: 'Inclinada para a direita', apoio: 'orelha esquerda mais alta', alto: 'esquerdo', ladoDosMusculos: 'direito' });
  });

  it('desvio e subida em relação à imagem saem como lado da foto, sem dizer o lado do cliente', () => {
    expect(resultado(m('tronco', 5, { texto: 'Tronco desviado para a direita da imagem 5,0°.' }))).toEqual(semLado('Inclinado para a direita da foto'));
    expect(resultado(m('ponto-livre', 5, { texto: 'A linha sobe para a esquerda da imagem.' }))).toEqual(semLado('Sobe para a esquerda da foto'));
  });
});

// ---------------------------------------------------------------------------
describe('resultadoDaMedida: "Alinhado" dentro do erro do método', () => {
  const alinhado = semLado(TITULO_ALINHADO);

  it('até 3° é "Alinhado", sem lado; 3,1° já diz o lado', () => {
    expect(resultado(m('ombros', 2.1, { texto: alto('direito') }))).toEqual(alinhado);
    expect(resultado(m('ombros', 3, { texto: alto('direito') }))).toEqual(alinhado);
    expect(resultado(m('ombros', 3.04, { texto: alto('direito') }))).toEqual(alinhado);
    expect(resultado(m('ombros', 3.1, { texto: alto('direito') }))?.titulo).toBe('Ombro direito mais alto');
  });

  it('perto de 180° o joelho está alinhado e não é valgo nem varo; longe de 180° volta a dizer a palavra', () => {
    expect(resultado(m('joelho-d', 178.5, { sentido: SENTIDO.valgo }))).toEqual(alinhado);
    expect(resultado(m('joelho-e', 181.2, { sentido: SENTIDO.varo }))).toEqual(alinhado);
    expect(resultado(m('joelho-d', 168, { sentido: SENTIDO.valgo }))).toEqual(semLado('Joelho em valgo', 'joelho para dentro'));
  });

  it('medida sem ideal geométrico nunca é "Alinhado": o ângulo craniovertebral e a pelve de perfil dizem o que são', () => {
    expect(resultado(m('pelve-perfil', 2, { sentido: 'anterior' }))?.titulo).toBe('Inclinação anterior');
    expect(resultado(m('cva', 44, { texto: 'x' }))?.titulo).toBe('Cabeça para a frente');
  });
});

// ---------------------------------------------------------------------------
describe('resultadoDaMedida: o que a palavra do sentido quer dizer', () => {
  it.each([
    ['braco-d', 20, SENTIDO.afastadoDoTronco, 'Cotovelo afastado do tronco', null],
    ['braco-e', 20, SENTIDO.juntoDoTronco, 'Cotovelo junto do tronco', null],
    ['braco-d', 20, SENTIDO.cotoveloAFrente, 'Cotovelo à frente do ombro', null],
    ['braco-e', 20, SENTIDO.cotoveloAtras, 'Cotovelo atrás do ombro', null],
    ['cotovelo-perfil', 12, SENTIDO.flexao, 'Cotovelo em flexão', null],
    ['cotovelo-perfil', 12, SENTIDO.hiperextensao, 'Cotovelo em hiperextensão', null],
    ['carregamento-d', 12, SENTIDO.valgo, 'Cotovelo em valgo', 'antebraço para fora'],
    ['carregamento-e', 12, SENTIDO.varo, 'Cotovelo em varo', 'antebraço para dentro'],
    ['punho-d', 9, SENTIDO.maoParaFora, 'Mão desviada para fora', null],
    ['punho-e', 9, SENTIDO.maoParaDentro, 'Mão desviada para dentro', null],
    ['cabeca-anterior', 8, SENTIDO.cabecaAFrente, 'Cabeça à frente do ombro', null],
    ['cabeca-anterior', 8, SENTIDO.cabecaAtras, 'Cabeça atrás do ombro', null],
    ['pelve-perfil', 14, 'anterior', 'Inclinação anterior', 'EIAS mais baixa que a EIPS'],
    ['pelve-perfil', 14, 'posterior', 'Inclinação posterior', 'EIAS mais alta que a EIPS'],
    ['quadril-perfil', 160, SENTIDO.flexao, 'Quadril em flexão', 'coxa à frente do tronco'],
    ['quadril-perfil', 190, SENTIDO.extensao, 'Quadril em extensão', 'coxa atrás do tronco'],
    ['joelho', 168, SENTIDO.flexao, 'Joelho em flexão', 'à frente da linha quadril–tornozelo'],
    ['joelho', 172, SENTIDO.hiperextensao, 'Joelho em hiperextensão', 'atrás da linha quadril–tornozelo'],
    ['joelho-e', 191, SENTIDO.varo, 'Joelho em varo', 'joelho para fora'],
    ['perna-vertical', 6, SENTIDO.joelhoAFrente, 'Joelho à frente do tornozelo', null],
    ['perna-vertical', 6, SENTIDO.joelhoAtras, 'Joelho atrás do tornozelo', null],
    ['retrope-d', 7, SENTIDO.valgo, 'Calcanhar em valgo', 'calcanhar para fora'],
    ['retrope-e', 7, SENTIDO.varo, 'Calcanhar em varo', 'calcanhar para dentro'],
    ['tornozelo-perfil', 80, SENTIDO.dorsiflexao, 'Tornozelo em dorsiflexão', null],
    ['tornozelo-perfil', 100, SENTIDO.flexaoPlantar, 'Tornozelo em flexão plantar', null],
  ] as const)('%s %s° com "%s"', (id, graus, sentido, titulo, apoio) => {
    expect(resultado(m(id, graus, { sentido }))).toEqual(semLado(titulo, apoio));
  });

  it('a mesma palavra muda de sentido conforme a medida: valgo do joelho, do cotovelo e do calcanhar', () => {
    expect(resultado(m('joelho-d', 168, { sentido: SENTIDO.valgo }))?.titulo).toBe('Joelho em valgo');
    expect(resultado(m('carregamento-d', 12, { sentido: SENTIDO.valgo }))?.titulo).toBe('Cotovelo em valgo');
    expect(resultado(m('retrope-d', 7, { sentido: SENTIDO.valgo }))?.titulo).toBe('Calcanhar em valgo');
  });

  it('palavra que a tabela não conhece (fio de prumo) sai como veio, com maiúscula', () => {
    expect(resultado(m('prumo-frente-cm', 2, { unidade: 'cm', sentido: 'à direita do prumo' }))).toEqual(semLado('À direita do prumo'));
  });

  it('o lado escrito no texto vale mais que a palavra do sentido', () => {
    expect(resultado(m('ombros', 7, { sentido: 'valgo', texto: alto('direito') }))?.titulo).toBe('Ombro direito mais alto');
  });
});

// ---------------------------------------------------------------------------
describe('resultadoDaMedida: ângulo craniovertebral e as medidas sem resultado direto', () => {
  it('abaixo do corte de adultos diz "Cabeça para a frente"; do corte para cima não diz nada', () => {
    expect(resultado(m('cva', 40, { texto: 'x' }))).toEqual(semLado('Cabeça para a frente'));
    expect(resultado(m('cva', CORTE_CVA_ADULTO - 0.1))?.titulo).toBe('Cabeça para a frente');
    expect(resultado(m('cva', CORTE_CVA_ADULTO))).toBeNull();
    expect(resultado(m('cva', 52))).toBeNull();
  });

  it('o ângulo craniovertebral em outra unidade não é lido como ângulo', () => {
    expect(resultado(m('cva', 3, { unidade: 'cm' }))).toBeNull();
  });

  it('curvas da coluna, protração, tronco de perfil e ferramentas livres ficam sem resultado ("-" na tabela)', () => {
    const semResultado = [
      m('protracao-ombro', 22), m('tronco-perfil', 10), m('cifose', 50), m('lordose', 45), m('curvas-coluna', 50),
      m('cobb', 21.4, { texto: 'Ângulo entre as duas retas (tipo Cobb): 21,4°.' }), m('livre-1', 12, { texto: 'Medida livre 1: 12° com a horizontal.' }),
    ];
    for (const medida of semResultado) expect(resultado(medida), medida.id).toBeNull();
  });

  it('o tronco de perfil dentro do erro do método é "Alinhado"', () => {
    expect(resultado(m('tronco-perfil', 2))?.titulo).toBe(TITULO_ALINHADO);
  });
});

// ---------------------------------------------------------------------------
describe('linhasDoResultado: a tabela de uma foto de frente', () => {
  const frente = [
    m('cabeca', 6, { texto: alto('direito') }),
    m('ombros', 6.4, { texto: alto('direito') }),
    m('ombros-cm', 1.2, { unidade: 'cm', texto: alto('direito') }),
    m('escapulas', 5, { texto: alto('esquerdo') }),
    m('pelve', 9, { texto: alto('direito') }),
    m('quadris', 2.1, { texto: alto('direito') }),
    m('tronco', 5, { texto: 'Tronco desviado para a direita da imagem 5,0°.' }),
    m('joelho-d', 168, { sentido: SENTIDO.valgo, texto: 'Joelho D.' }),
    m('joelho-e', 191, { sentido: SENTIDO.varo, texto: 'Joelho E.' }),
    m('braco-d', 20, { sentido: SENTIDO.afastadoDoTronco, texto: 'Braço' }),
  ];
  const linhas = linhasDoResultado(frente, { posicao: 'frente', idadeAnos: 30 });

  it('traz uma linha por medida, na ordem em que vieram', () => {
    expect(linhas.map((l) => l.id)).toEqual(frente.map((x) => x.id));
  });

  it('valor com vírgula e unidade, nível só leve ou acentuado, e o resultado dito direto', () => {
    expect(porId(linhas, 'ombros')).toMatchObject({ valor: '6,4°', nivel: 'acentuado', alinhado: false, estimativa: false, emCm: false });
    expect(porId(linhas, 'ombros').resultado?.titulo).toBe('Ombro direito mais alto');
    expect(porId(linhas, 'cabeca')).toMatchObject({ valor: '6,0°', nivel: 'leve', nome: 'Inclinação da cabeça' });
    expect(porId(linhas, 'tronco')).toMatchObject({ valor: '5,0°', nivel: 'leve' });
    expect(porId(linhas, 'joelho-d')).toMatchObject({ nome: 'Joelho direito', valor: '168,0°', nivel: 'acentuado' });
  });

  it('medida em cm: valor com "cm", sem nível, sem músculos e sem "Sem hipótese definida", mas com o lado', () => {
    expect(porId(linhas, 'ombros-cm')).toMatchObject({ valor: '1,2 cm', emCm: true, nivel: null, musculos: null, semHipoteseDefinida: false, semLaudo: true, nome: 'Desnível dos ombros', nota: '(cm)' });
    expect(porId(linhas, 'ombros-cm').resultado?.titulo).toBe('Ombro direito mais alto');
  });

  it('dentro do erro do método: "Alinhado", sem nível, sem músculos e sem "Sem hipótese definida"', () => {
    expect(porId(linhas, 'quadris')).toMatchObject({ alinhado: true, nivel: null, musculos: null, semHipoteseDefinida: false, semLaudo: false, nota: '(sugerida pelo modelo)' });
    expect(porId(linhas, 'quadris').resultado?.titulo).toBe(TITULO_ALINHADO);
  });

  it('as medidas que pedem conferência levam o aviso de estimativa', () => {
    expect(linhas.filter((l) => l.estimativa).map((l) => l.id)).toEqual(['escapulas', 'pelve', 'quadris', 'braco-d']);
  });

  it('os músculos entram com o lado de quem foi medido, e o rótulo vira "Tensos" e "Fracos"', () => {
    expect(porId(linhas, 'ombros').musculos).toEqual({
      condicional: false,
      partes: [
        { rotulo: ROTULO_TENSOS_CURTO, texto: 'Trapézio superior e elevador da escápula do lado direito' },
        { rotulo: ROTULO_FRACOS_CURTO, texto: 'Trapézio inferior e serrátil anterior do lado direito' },
      ],
      semHipotese: null,
    });
    const esquerdo = linhasDoResultado([m('ombros', 6.4, { texto: alto('esquerdo') })], { posicao: 'frente' })[0];
    expect(esquerdo.musculos?.partes[0].texto).toBe('Trapézio superior e elevador da escápula do lado esquerdo');
  });

  it('na pelve o "lado mais alto da pelve" vira o lado da crista que está mais alta', () => {
    expect(porId(linhas, 'pelve').musculos?.partes).toEqual([
      { rotulo: 'Tensos', texto: 'Quadrado lombar do lado direito' },
      { rotulo: 'Fracos', texto: 'Glúteo médio e glúteo máximo (conferir nos testes de força)' },
    ]);
  });

  it('na cabeça os músculos ficam no lado para onde ela inclina, e não no lado da orelha mais alta', () => {
    const tensos = porId(linhas, 'cabeca').musculos?.partes[0];
    expect(tensos?.rotulo).toBe('Tensos');
    expect(tensos?.texto).toBe('Trapézio superior, esternocleidomastoideo (ECM), escalenos e elevador da escápula, do lado esquerdo');
    expect(tensos?.texto).not.toContain('para onde a cabeça inclina');
  });

  it('o tronco diz só o lado da foto: os músculos mantêm "do lado da inclinação"', () => {
    expect(porId(linhas, 'tronco').musculos?.partes).toEqual([{ rotulo: 'Tensos', texto: 'Quadrado lombar e paravertebrais do lado da inclinação' }]);
  });

  it('o joelho em valgo traz tensos e fracos; o joelho em varo diz por que não tem hipótese', () => {
    expect(porId(linhas, 'joelho-d').musculos?.partes.map((p) => p.rotulo)).toEqual(['Tensos', 'Fracos']);
    expect(porId(linhas, 'joelho-e').musculos).toEqual({ condicional: false, partes: [], semHipotese: 'joelho em varo' });
  });

  it('cada linha tem no máximo um grupo de cada rótulo (Tensos, Fracos ou Incômodo)', () => {
    for (const l of linhas) {
      const rotulos = l.musculos?.partes.map((p) => p.rotulo) ?? [];
      expect(new Set(rotulos).size, l.id).toBe(rotulos.length);
    }
  });

  it('braço sem texto de laudo: sem nível e sem músculos, e é "sem laudo" (não "Sem hipótese definida")', () => {
    expect(porId(linhas, 'braco-d')).toMatchObject({ musculos: null, semLaudo: true, semHipoteseDefinida: false, nivel: null, estimativa: true });
    expect(TEXTO_SEM_HIPOTESE_DEFINIDA).toBe('Sem hipótese definida');
  });

  it('só a medida que não tem texto de laudo é "sem laudo": a em cm do desnível dos ombros e o braço, aqui', () => {
    expect(linhas.filter((l) => l.semLaudo).map((l) => l.id)).toEqual(['ombros-cm', 'braco-d']);
  });

  it('"Sem hipótese definida" é só da medida que tem laudo, região de postura, graus e acima do erro, e cujo laudo não traz hipótese', () => {
    expect(linhas.filter((l) => l.semHipoteseDefinida), 'na frente de exemplo o laudo tem hipótese, ou o motivo de não ter, em tudo').toEqual([]);
    const tronco = linhasDoResultado([m('tronco-perfil', 10, { texto: 'Tronco de perfil.' })], { posicao: 'perfil_d', idadeAnos: 30 })[0];
    expect(tronco).toMatchObject({ semHipoteseDefinida: true, semLaudo: false, musculos: null, nivel: 'acentuado' });
    const prumo = linhasDoResultado([m('prumo-perfil-orelha-graus', 4)], { posicao: 'perfil_d' })[0];
    expect(prumo, 'o fio de prumo olha o corpo todo: não tem laudo nem região').toMatchObject({ semHipoteseDefinida: false, semLaudo: true });
    const livre = linhasDoResultado([m('livre-1', 12)], { posicao: 'frente' })[0];
    expect(livre, 'ferramenta livre não tem laudo nem região').toMatchObject({ semHipoteseDefinida: false, semLaudo: true });
  });
});

// ---------------------------------------------------------------------------
describe('linhasDoResultado: sem a posição da foto (análise livre) e nas fotos de perfil', () => {
  const frente = [m('ombros', 6.4, { texto: alto('direito') }), m('cabeca', 6, { texto: alto('esquerdo') }), m('braco-d', 20, { sentido: SENTIDO.afastadoDoTronco })];
  const perfil = [
    m('cva', 40, { texto: 'Ângulo craniovertebral: 40,0°.' }),
    m('cabeca-anterior', 8, { sentido: SENTIDO.cabecaAFrente, texto: 'x' }),
    m('protracao-ombro', 22, { texto: 'Protração.' }),
    m('tronco-perfil', 10, { texto: 'Tronco de perfil.' }),
    m('curvas-coluna', 50, { texto: 'Curvas. Não é o ângulo de Cobb.' }),
    m('pelve-perfil', 14, { sentido: 'anterior', texto: 'c' }),
    m('quadril-perfil', 160, { sentido: SENTIDO.flexao, texto: 'x' }),
    m('joelho', 172, { sentido: SENTIDO.hiperextensao, texto: 'f' }),
    m('livre-1', 12, { texto: 'Medida livre 1: 12° com a horizontal.' }),
  ];

  it('sem a posição não há nível, músculos, "sem hipótese definida" nem "sem laudo" (nenhuma medida tem laudo); o lado continua', () => {
    const linhas = linhasDoResultado(frente, {});
    for (const l of linhas) expect(l, l.id).toMatchObject({ nivel: null, musculos: null, semHipoteseDefinida: false, semLaudo: false });
    expect(porId(linhas, 'ombros').resultado?.titulo).toBe('Ombro direito mais alto');
    expect(porId(linhas, 'cabeca').resultado?.titulo).toBe('Inclinada para a direita');
  });

  it('o perfil: resultado direto onde há sentido, e "-" (sem resultado) onde a medida só descreve', () => {
    const linhas = linhasDoResultado(perfil, { posicao: 'perfil_d', idadeAnos: 30 });
    const titulos = Object.fromEntries(linhas.map((l) => [l.id, l.resultado?.titulo ?? null]));
    expect(titulos).toEqual({
      cva: 'Cabeça para a frente', 'cabeca-anterior': 'Cabeça à frente do ombro', 'protracao-ombro': null, 'tronco-perfil': null, 'curvas-coluna': null,
      'pelve-perfil': 'Inclinação anterior', 'quadril-perfil': 'Quadril em flexão', joelho: 'Joelho em hiperextensão', 'livre-1': null,
    });
    expect(linhas.every((l) => !l.resultado?.alto), 'no perfil não há lado mais alto').toBe(true);
  });

  it('o perfil: cabeça à frente do ombro, quadril e a medida livre não têm texto de laudo (o sentido continua dito); a do tronco tem laudo e não tem hipótese', () => {
    const linhas = linhasDoResultado(perfil, { posicao: 'perfil_d', idadeAnos: 30 });
    expect(linhas.filter((l) => l.semLaudo).map((l) => l.id)).toEqual(['cabeca-anterior', 'quadril-perfil', 'livre-1']);
    expect(porId(linhas, 'quadril-perfil').resultado?.titulo).toBe('Quadril em flexão');
    expect(linhas.filter((l) => l.semHipoteseDefinida).map((l) => l.id)).toEqual(['tronco-perfil']);
  });

  it('o perfil: as medidas que só descrevem entram com os grupos condicionados ao exame físico', () => {
    const linhas = linhasDoResultado(perfil, { posicao: 'perfil_d', idadeAnos: 30 });
    for (const id of ['protracao-ombro', 'curvas-coluna', 'pelve-perfil']) expect(porId(linhas, id).musculos?.condicional, id).toBe(true);
    for (const id of ['cva', 'joelho']) expect(porId(linhas, id).musculos?.condicional, id).toBe(false);
    expect(porId(linhas, 'cva').musculos?.partes.map((p) => p.rotulo)).toEqual(['Tensos', 'Fracos']);
  });

  it('o perfil: ângulo craniovertebral no corte de adultos não tem hipótese e diz o motivo; menor de idade perde só o nível', () => {
    const acima = linhasDoResultado([m('cva', 52, { texto: 'x' })], { posicao: 'perfil_d', idadeAnos: 30 })[0];
    expect(acima.resultado).toBeNull();
    expect(acima.musculos?.semHipotese).toContain('acima do corte');
    expect(acima.musculos?.partes).toEqual([]);
    const menor = linhasDoResultado([m('cva', 40, { texto: 'x' })], { posicao: 'perfil_d', idadeAnos: 9 })[0];
    expect(menor.nivel).toBeNull();
    expect(menor.resultado?.titulo).toBe('Cabeça para a frente');
    const semIdade = linhasDoResultado([m('cva', 40, { texto: 'x' })], { posicao: 'perfil_d' })[0];
    expect(semIdade.nivel).toBeNull();
    expect(linhasDoResultado([m('cva', 40, { texto: 'x' })], { posicao: 'perfil_d', idadeAnos: 30 })[0].nivel).toBe('acentuado');
  });

  it('só os incômodos ocupam a coluna de músculos quando a região não tem tensos nem fracos', () => {
    const [linha] = linhasDoResultado([m('linha-joelhos', 6, { texto: alto('direito') })], { posicao: 'frente' });
    expect(linha.musculos).toEqual({
      condicional: false,
      partes: [{ rotulo: ROTULO_INCOMODO_CURTO, texto: 'Tensão na lombar ou no quadril de um lado, se a diferença for real' }],
      semHipotese: null,
    });
  });
});

// ---------------------------------------------------------------------------
describe('linhasDoResultado: nome, valor e a frase que a tabela não diz sozinha', () => {
  const perfil = [
    m('quadril-perfil', 160, { sentido: SENTIDO.flexao, texto: 'Ângulo do quadril: 160,0° em flexão.' }),
    m('curvas-coluna', 50, { texto: 'Curvas da coluna: 50,0°. Não é o ângulo de Cobb.' }),
    m('protracao-ombro', 22, { texto: 'Protração do ombro: 22,0°.' }),
    m('tronco-perfil', 10, { texto: 'Inclinação do tronco: 10,0°.' }),
    m('cobb', 21.4, { texto: 'Ângulo entre as duas retas (tipo Cobb): 21,4°. Medido na foto sobre as retas marcadas; não substitui o Cobb da radiografia.' }),
    m('livre-1', 12, { texto: 'Medida livre 1: 12° com a horizontal.' }),
  ];
  const linhas = linhasDoResultado(perfil, { posicao: 'perfil_d', idadeAnos: 30 });

  it('o parêntese do nome vai para a nota, sob o nome', () => {
    expect(porId(linhas, 'quadril-perfil')).toMatchObject({ nome: 'Ângulo do quadril', nota: '(tronco × coxa)' });
    expect(porId(linhas, 'curvas-coluna')).toMatchObject({ nome: 'Curvas da coluna: cifose e lordose', nota: '(estimativa de superfície, não é Cobb)' });
    expect(porId(linhas, 'tronco-perfil')).toMatchObject({ nome: 'Inclinação do tronco', nota: null });
  });

  it('medida com resultado direto não repete a frase da medida', () => {
    expect(porId(linhas, 'quadril-perfil').observacao).toBeNull();
  });

  it('medida do laudo sem resultado só leva a ressalva quando o texto tem mais de uma frase', () => {
    expect(porId(linhas, 'protracao-ombro').observacao, 'uma frase só: o valor basta').toBeNull();
    expect(porId(linhas, 'tronco-perfil').observacao).toBeNull();
    expect(porId(linhas, 'curvas-coluna').observacao).toBe('Curvas da coluna: 50,0°. Não é o ângulo de Cobb.');
  });

  it('ferramenta sem texto de laudo: a frase que ela grava é a leitura inteira', () => {
    expect(porId(linhas, 'cobb').observacao).toBe('Ângulo entre as duas retas (tipo Cobb): 21,4°. Medido na foto sobre as retas marcadas; não substitui o Cobb da radiografia.');
    expect(porId(linhas, 'livre-1').observacao).toBe('Medida livre 1: 12° com a horizontal.');
  });

  it('medida sem texto não gera observação', () => {
    expect(linhasDoResultado([m('livre-2', 5)], {})[0].observacao).toBeNull();
  });

  it('porcentagem e centímetro saem com a unidade; ângulo, com o grau', () => {
    const [pct, cm, ang] = linhasDoResultado([m('prumo-frente-pct', 12.5, { unidade: '%' }), m('prumo-frente-cm', 2, { unidade: 'cm' }), m('livre-3', 33)], {});
    expect([pct.valor, cm.valor, ang.valor]).toEqual(['12,5%', '2,0 cm', '33,0°']);
    expect([pct.emCm, cm.emCm, ang.emCm]).toEqual([false, true, false]);
  });
});

// ---------------------------------------------------------------------------
describe('musculosDoItem', () => {
  const item = (medida: MedidaSalva, idade: number | null = 30) => montarItens([{ posicao: 'frente', medidas: [medida] }], idade, {})[0];

  it('sem item, ou sem hipótese no catálogo, não há músculos', () => {
    expect(musculosDoItem(undefined, null)).toBeNull();
    expect(musculosDoItem(item(m('braco-d', 20, { sentido: SENTIDO.afastadoDoTronco })), null)).toBeNull();
  });

  it('dentro do erro do método não há músculos', () => {
    expect(musculosDoItem(item(m('ombros', 2, { texto: alto('direito') })), 'direito')).toBeNull();
  });

  it('sem lado as frases do catálogo ficam como estão; com lado, o lado entra', () => {
    const ombros = item(m('ombros', 7, { texto: alto('direito') }));
    expect(musculosDoItem(ombros, null)?.partes[0].texto).toBe('Trapézio superior e elevador da escápula do lado mais alto');
    expect(musculosDoItem(ombros, 'direito')?.partes[0].texto).toBe('Trapézio superior e elevador da escápula do lado direito');
  });

  it('os rótulos curtos são os da tabela', () => {
    expect([ROTULO_TENSOS_CURTO, ROTULO_FRACOS_CURTO, ROTULO_INCOMODO_CURTO]).toEqual(['Tensos', 'Fracos', 'Incômodo']);
  });
});

// ---------------------------------------------------------------------------
describe('escreverLado e hipoteseComLado: o lado de quem foi medido no lugar das frases do catálogo', () => {
  it('troca cada frase de lado pelo lado, e a mais comprida primeiro', () => {
    expect(escreverLado('Quadrado lombar do lado mais alto da pelve', 'direito')).toBe('Quadrado lombar do lado direito');
    expect(escreverLado('Quadrado lombar do lado mais alto', 'esquerdo')).toBe('Quadrado lombar do lado esquerdo');
    expect(escreverLado('Quadrado lombar do lado da inclinação', 'esquerdo')).toBe('Quadrado lombar do lado esquerdo');
    expect(escreverLado('Escalenos, do lado para onde a cabeça inclina', 'direito')).toBe('Escalenos, do lado direito');
  });

  it('troca todas as frases do mesmo texto', () => {
    expect(escreverLado('A do lado mais alto e B do lado mais alto', 'direito')).toBe('A do lado direito e B do lado direito');
  });

  it('sem lado, ou com frase que o catálogo não consegue resolver ("de um lado"), o texto fica como está', () => {
    expect(escreverLado('Quadrado lombar do lado mais alto', null)).toBe('Quadrado lombar do lado mais alto');
    expect(escreverLado('Tensão na lombar de um lado', 'direito')).toBe('Tensão na lombar de um lado');
  });

  it('a hipótese com lado não altera o catálogo e troca tensos, fracos, incômodos, alongar e fortalecer', () => {
    const original = MUSCULOS.ombros;
    const antes = JSON.stringify(original);
    const nova = hipoteseComLado(original, 'esquerdo');
    expect(nova).not.toBe(original);
    expect(JSON.stringify(original)).toBe(antes);
    expect(original.tensos[0]).toContain('do lado mais alto');
    expect(nova.tensos[0]).toBe('Trapézio superior e elevador da escápula do lado esquerdo');
    expect(nova.fracos[0]).toBe('Trapézio inferior e serrátil anterior do lado esquerdo');
    expect(nova.incomodos[0]).toBe('Tensão no pescoço e na parte de cima das costas do lado esquerdo');
    expect(nova.alongar[0]).toBe('Trapézio superior e elevador da escápula do lado esquerdo');
    expect(nova.fortalecer).toEqual(original.fortalecer);
    expect(nova.fontes).toEqual(original.fontes);
    expect(nova.nota ?? '').toBe(original.nota ?? '');
  });

  it('sem lado a mesma hipótese volta, sem copiar', () => {
    expect(hipoteseComLado(MUSCULOS.ombros, null)).toBe(MUSCULOS.ombros);
  });

  it('com o lado conhecido nenhuma frase de lado do catálogo sobra, e o catálogo ainda usa as quatro frases', () => {
    const textos = Object.values(MUSCULOS).flatMap((h) => [...h.tensos, ...h.fracos, ...h.incomodos, ...h.alongar, ...h.fortalecer]);
    const SOBRA = /do lado mais alto|do lado da inclinação|para onde a cabeça inclina/;
    for (const frase of ['do lado mais alto da pelve', 'do lado mais alto', 'do lado da inclinação', 'do lado para onde a cabeça inclina']) {
      expect(textos.some((t) => t.includes(frase)), `o catálogo deixou de usar "${frase}"`).toBe(true);
    }
    for (const t of textos) {
      expect(escreverLado(t, 'direito'), t).not.toMatch(SOBRA);
      expect(escreverLado(t, 'esquerdo'), t).not.toMatch(SOBRA);
    }
  });
});

// ---------------------------------------------------------------------------
describe('secaoDeMusculos com o lado, e linhasDoBloco sem os músculos', () => {
  const joelhos = [{ posicao: 'frente' as const, medidas: [m('joelho-d', 168, { sentido: SENTIDO.valgo }), m('joelho-e', 169, { sentido: SENTIDO.valgo })] }];
  const ombros = [{ posicao: 'frente' as const, medidas: [m('ombros', 7, { texto: alto('direito') })] }];

  it('sem a opção o resultado é o de sempre: as frases do catálogo e os dois joelhos no mesmo bloco', () => {
    const padrao = secaoDeMusculos(ombros, 30);
    expect(padrao.blocos[0].hipotese.tensos[0]).toBe('Trapézio superior e elevador da escápula do lado mais alto');
    expect(padrao.blocos[0].hipotese).toBe(MUSCULOS.ombros);
    const dois = secaoDeMusculos(joelhos, 30);
    expect(dois.blocos).toHaveLength(1);
    expect(dois.blocos[0].medidas).toHaveLength(2);
  });

  it('com o lado do item, o bloco escreve o lado e o catálogo continua igual', () => {
    const antes = JSON.stringify(MUSCULOS);
    const secao = secaoDeMusculos(ombros, 30, { ladoDoItem: () => 'esquerdo' });
    expect(secao.blocos[0].hipotese.tensos[0]).toBe('Trapézio superior e elevador da escápula do lado esquerdo');
    expect(JSON.stringify(MUSCULOS)).toBe(antes);
  });

  it('itens de lados diferentes não dividem o mesmo bloco', () => {
    const secao = secaoDeMusculos(joelhos, 30, { ladoDoItem: (i) => (i.medida.id === 'joelho-d' ? 'direito' : 'esquerdo') });
    expect(secao.blocos).toHaveLength(2);
    expect(secao.blocos.map((b) => b.medidas.length)).toEqual([1, 1]);
  });

  it('itens do mesmo lado, ou sem lado, continuam no mesmo bloco', () => {
    expect(secaoDeMusculos(joelhos, 30, { ladoDoItem: () => 'direito' }).blocos).toHaveLength(1);
    expect(secaoDeMusculos(joelhos, 30, { ladoDoItem: () => null }).blocos).toHaveLength(1);
  });

  it('o bloco sem os músculos mostra incômodos, condutas, pesquisa e fontes, e o padrão mostra tensos e fracos também', () => {
    const [bloco] = secaoDeMusculos(ombros, 30, { ladoDoItem: () => 'direito' }).blocos;
    const completo = linhasDoBloco(bloco).map((l) => l.rotulo);
    expect(completo).toEqual([ROTULO_TENSOS, ROTULO_FRACOS, ROTULO_INCOMODOS, ROTULO_SE_CONFIRMAR, ROTULO_PESQUISA, ROTULO_FONTES]);
    const detalhes = linhasDoBloco(bloco, { semMusculos: true });
    expect(detalhes.map((l) => l.rotulo)).toEqual([ROTULO_INCOMODOS, ROTULO_SE_CONFIRMAR, ROTULO_PESQUISA, ROTULO_FONTES]);
    expect(detalhes.find((l) => l.rotulo === ROTULO_INCOMODOS)?.texto).toBe('Tensão no pescoço e na parte de cima das costas do lado direito');
    expect(detalhes.find((l) => l.rotulo === ROTULO_SE_CONFIRMAR)?.texto).toContain('Alongar: Trapézio superior e elevador da escápula do lado direito.');
    expect(detalhes.find((l) => l.rotulo === ROTULO_PESQUISA)?.texto).toContain('Músculos:');
  });

  it('região que só tem incômodos: a tabela já os mostra no lugar dos músculos, então o bloco sem os músculos não os repete', () => {
    const [bloco] = secaoDeMusculos([{ posicao: 'frente' as const, medidas: [m('linha-joelhos', 6, { texto: alto('direito') })] }], 30, { ladoDoItem: () => 'direito' }).blocos;
    expect(linhasDoBloco(bloco).map((l) => l.rotulo)).toEqual([ROTULO_INCOMODOS, ROTULO_PESQUISA, ROTULO_FONTES]);
    expect(linhasDoBloco(bloco, { semMusculos: true }).map((l) => l.rotulo)).toEqual([ROTULO_PESQUISA, ROTULO_FONTES]);
  });
});
