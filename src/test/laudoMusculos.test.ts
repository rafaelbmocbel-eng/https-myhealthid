import { describe, expect, it } from 'vitest';
import { CATALOGO, notasDaSecaoDeMusculos, linhasDoBloco, montarItens, montarLaudoLiberado, chaveDoItem, secaoDeMusculos, AVISO_AVALIACAO_TEXTO, AVISO_AVALIACAO_TITULO } from '@/lib/angular/laudoPostural';
import { FONTES, MUSCULOS, ROTULO_EVIDENCIA, linkDaFonte, temHipotese, type FonteDoLaudo } from '@/lib/angular/laudoMusculos';
import type { MedidaSalva } from '@/lib/angular/comparar';

const m = (id: string, graus: number, extra: Partial<MedidaSalva> = {}): MedidaSalva => ({ id, graus, ...extra });
const decisao = (medida: MedidaSalva, idade: number | null = 30) => montarItens([{ posicao: 'frente', medidas: [medida] }], idade, {})[0].musculos;

describe('catálogo de músculos e incômodos', () => {
  it('toda chave aponta para uma região do catálogo, com ou sem sentido', () => {
    for (const chave of Object.keys(MUSCULOS)) {
      const base = chave.split(':')[0];
      expect(CATALOGO[base], chave).toBeDefined();
    }
  });

  it('toda fonte tem DOI ou PMID e um link que abre', () => {
    for (const [id, f] of Object.entries(FONTES) as [string, FonteDoLaudo][]) {
      expect(f.doi || f.pmid, id).toBeTruthy();
      expect(linkDaFonte(f), id).toMatch(/^https:\/\/(doi\.org\/10\.|pubmed\.ncbi\.nlm\.nih\.gov\/\d+\/)/);
    }
    expect(linkDaFonte({ rotulo: 'x', doi: '10.1/abc', pmid: '1' })).toBe('https://doi.org/10.1/abc');
    expect(linkDaFonte({ rotulo: 'x', pmid: '123' })).toBe('https://pubmed.ncbi.nlm.nih.gov/123/');
    expect(linkDaFonte({ rotulo: 'x' })).toBeNull();
  });

  it('cada estudo citado no texto está na lista de fontes da região, e toda fonte listada é citada', () => {
    for (const [chave, h] of Object.entries(MUSCULOS)) {
      if (h.semHipotese) continue;
      const texto = `${h.nota} ${h.notaMenores ?? ''}`;
      const citadas = Object.entries(FONTES).filter(([, f]) => texto.includes(f.rotulo)).map(([id]) => id).sort();
      expect([...h.fontes].sort(), chave).toEqual(citadas);
    }
  });

  it('toda hipótese tem texto do que a pesquisa mostra, e o que não tem estudo conferido diz isso', () => {
    for (const [chave, h] of Object.entries(MUSCULOS)) {
      if (h.semHipotese) {
        expect(temHipotese(h), chave).toBe(false);
        continue;
      }
      expect(temHipotese(h), chave).toBe(true);
      expect(h.nota.length, chave).toBeGreaterThan(40);
      expect(Object.keys(ROTULO_EVIDENCIA)).toContain(h.evidenciaMusculos);
      expect(Object.keys(ROTULO_EVIDENCIA)).toContain(h.evidenciaIncomodos);
    }
    expect(ROTULO_EVIDENCIA.clinica).toContain('sem estudo');
  });

  it('a ligação entre fraqueza do quadril e valgo é dada como conflitante, e cabeça para a frente com dor também', () => {
    expect(MUSCULOS['joelho:valgo'].evidenciaMusculos).toBe('conflitante');
    expect(MUSCULOS['joelho:valgo'].evidenciaIncomodos).toBe('conflitante');
    expect(MUSCULOS.cva.evidenciaIncomodos).toBe('conflitante');
    expect(MUSCULOS['pelve-perfil:anterior'].evidenciaIncomodos).toBe('conflitante');
  });
});

describe('quando a medida ganha hipótese de músculos', () => {
  it('dentro do erro do método não tem hipótese', () => {
    expect(decisao(m('cabeca', 3))).toEqual({ tipo: 'dentro_do_erro' });
    expect(decisao(m('linha-tornozelos', 1))).toEqual({ tipo: 'dentro_do_erro' });
  });

  it('acima do erro traz a hipótese da região, sem condição quando a foto classifica', () => {
    const d = decisao(m('cabeca', 3.4));
    expect(d).toMatchObject({ tipo: 'hipotese', chave: 'cabeca', condicional: null });
    if (d.tipo === 'hipotese') expect(d.hipotese.tensos.join(' ')).toContain('Trapézio superior');
  });

  it('o sentido escolhe a leitura: joelho em valgo tem hipótese, em varo e em flexão não', () => {
    expect(decisao(m('joelho-d', 168, { sentido: 'valgo' }))).toMatchObject({ tipo: 'hipotese', chave: 'joelho:valgo' });
    expect(decisao(m('joelho-e', 191, { sentido: 'varo' }))).toEqual({ tipo: 'sem_hipotese', motivo: 'joelho em varo' });
    expect(decisao(m('joelho', 172, { sentido: 'hiperextensão' }))).toMatchObject({ tipo: 'hipotese', chave: 'joelho-perfil:hiperextensão' });
    expect(decisao(m('joelho', 168, { sentido: 'flexão' }))).toEqual({ tipo: 'sem_hipotese', motivo: 'joelho em flexão no perfil' });
    expect(decisao(m('retrope-d', 6, { sentido: 'valgo' }))).toMatchObject({ tipo: 'hipotese', chave: 'retrope:valgo' });
    expect(decisao(m('retrope-e', 6, { sentido: 'varo' }))).toEqual({ tipo: 'sem_hipotese', motivo: 'calcanhar em varo' });
    expect(decisao(m('pelve-perfil', 14, { sentido: 'posterior' }))).toMatchObject({ tipo: 'hipotese', chave: 'pelve-perfil:posterior' });
  });

  it('medida sem sentido ou sem entrada, ou em cm, não ganha hipótese', () => {
    expect(decisao(m('pelve-perfil', 14))).toEqual({ tipo: 'nenhuma' });
    expect(decisao(m('tronco-perfil', 9))).toEqual({ tipo: 'nenhuma' });
    expect(decisao(m('ombros', 5, { unidade: 'cm' }))).toEqual({ tipo: 'nenhuma' });
    expect(montarItens([{ posicao: 'frente', medidas: [m('regua', 5)] }], 30, {})).toEqual([]);
  });

  it('medida que a foto não separa de normal vem condicionada ao exame físico', () => {
    const d = decisao(m('pelve-perfil', 14, { sentido: 'anterior' }));
    expect(d).toMatchObject({ tipo: 'hipotese' });
    if (d.tipo === 'hipotese') {
      expect(d.condicional).toContain('A foto não separa normal de alterado');
      expect(d.condicional).toContain('o normal não é 0°');
      expect(d.condicional).toContain('só entram em questão se o exame físico confirmar');
    }
  });

  it('cabeça para a frente: abaixo do corte tem hipótese, acima não; o aviso de menores só vale para menores e idade desconhecida', () => {
    expect(decisao(m('cva', 48))).toEqual({ tipo: 'sem_hipotese', motivo: 'ângulo craniovertebral acima do corte de 45,5°' });
    expect(decisao(m('cva', 45.5))).toMatchObject({ tipo: 'sem_hipotese' });
    const nota = (idade: number | null) => {
      const d = decisao(m('cva', 40), idade);
      return d.tipo === 'hipotese' ? d.nota : '';
    };
    expect(nota(30)).not.toContain('Abaixo de 18 anos');
    expect(nota(18)).not.toContain('Abaixo de 18 anos');
    expect(nota(17)).toContain('Abaixo de 18 anos');
    expect(nota(9)).toContain('Mahmoud 2019');
    expect(nota(null)).toContain('Abaixo de 18 anos');
  });
});

describe('seção de músculos dos PDFs', () => {
  const posicoes = [
    { posicao: 'frente' as const, medidas: [m('cabeca', 2), m('ombros', 4.5), m('joelho-d', 168, { sentido: 'valgo' }), m('joelho-e', 170, { sentido: 'valgo' }), m('joelho-e', 191, { sentido: 'varo' }), m('regua', 5, { unidade: 'cm' })] },
    { posicao: 'perfil_d' as const, medidas: [m('cva', 40), m('joelho', 168, { sentido: 'flexão' })] },
  ];

  it('agrupa as medidas de mesma leitura, da cabeça aos pés, e separa o que ficou sem hipótese', () => {
    const s = secaoDeMusculos(posicoes, 30);
    expect(s.blocos.map((b) => [b.regiao, b.vista, b.medidas])).toEqual([
      ['Cabeça e pescoço', 'Perfil direito', ['Cabeça para a frente 40,0° (acentuado)']],
      ['Ombros e braços', 'Frente', ['Ombros 4,5° (leve)']],
      ['Joelhos', 'Frente', ['Joelho direito 168,0° (acentuado)', 'Joelho esquerdo 170,0° (acentuado)']],
    ]);
    expect(s.dentroDoErro).toEqual([{ regiao: 'Cabeça', vista: 'Frente' }]);
    expect(s.semHipotese.map((r) => [r.regiao, r.vista, r.motivo])).toEqual([
      ['Joelho esquerdo', 'Frente', 'joelho em varo'],
      ['Joelho de lado', 'Perfil direito', 'joelho em flexão no perfil'],
    ]);
  });

  // Uma sessão com as quatro posições; cada leitura cai numa região diferente (ou na mesma, em posições diferentes).
  const COMPLETA = [
    { posicao: 'costas' as const, medidas: [m('pelve', 6), m('ombros', 5)] },
    { posicao: 'perfil_e' as const, medidas: [m('cva', 41)] },
    { posicao: 'frente' as const, medidas: [m('joelho-d', 168, { sentido: 'valgo' }), m('ombros', 4.5), m('cabeca', 6)] },
    { posicao: 'perfil_d' as const, medidas: [m('joelho', 172, { sentido: 'hiperextensão' }), m('cva', 40)] },
  ];
  const DA_CABECA_AOS_PES = [
    ['Cabeça e pescoço', 'Frente'],
    ['Cabeça e pescoço', 'Perfil direito'],
    ['Cabeça e pescoço', 'Perfil esquerdo'],
    ['Ombros e braços', 'Frente'],
    ['Ombros e braços', 'Costas'],
    ['Pelve e quadril', 'Costas'],
    ['Joelhos', 'Frente'],
    ['Joelhos', 'Perfil direito'],
  ];

  it('os blocos saem da cabeça aos pés, e na mesma medida na ordem das posições, qualquer que seja a ordem de chegada', () => {
    expect(secaoDeMusculos(COMPLETA, 30).blocos.map((b) => [b.regiao, b.vista])).toEqual(DA_CABECA_AOS_PES);
    const invertida = [...COMPLETA].reverse().map((p) => ({ ...p, medidas: [...p.medidas].reverse() }));
    expect(secaoDeMusculos(invertida, 30).blocos.map((b) => [b.regiao, b.vista])).toEqual(DA_CABECA_AOS_PES);
  });

  it('dentro de um bloco as medidas seguem a ordem do catálogo: o direito antes do esquerdo, mesmo chegando ao contrário', () => {
    const [b] = secaoDeMusculos([{ posicao: 'frente', medidas: [m('joelho-e', 170, { sentido: 'valgo' }), m('joelho-d', 168, { sentido: 'valgo' })] }], 30).blocos;
    expect(b.medidas).toEqual(['Joelho direito 168,0° (acentuado)', 'Joelho esquerdo 170,0° (acentuado)']);
    expect(b.regiao).toBe('Joelhos');
  });

  it('o bloco de dois lados fica no lugar do primeiro lado (o direito), não no do lado que chegou primeiro', () => {
    const s = secaoDeMusculos([
      { posicao: 'costas', medidas: [m('joelho-d', 168, { sentido: 'valgo' })] },
      { posicao: 'frente', medidas: [m('joelho-e', 170, { sentido: 'valgo' }), m('joelho-d', 168, { sentido: 'valgo' })] },
    ], 30);
    expect(s.blocos.map((b) => [b.vista, b.medidas.length])).toEqual([['Frente', 2], ['Costas', 1]]);
  });

  it('medida do laudo fora da lista de regiões vai para o fim, no grupo "Outras medidas"', () => {
    const s = secaoDeMusculos([{ posicao: 'frente', medidas: [m('retrope', 9, { sentido: 'valgo' }), m('ombros', 4.5)] }], 30);
    expect(s.blocos.map((b) => b.regiao)).toEqual(['Ombros e braços', 'Outras medidas']);
  });

  it('as frases das regiões sem bloco também vão da cabeça aos pés, misturando as posições', () => {
    const s = secaoDeMusculos([
      { posicao: 'costas', medidas: [m('ombros', 1)] },
      { posicao: 'perfil_d', medidas: [m('joelho', 168, { sentido: 'flexão' }), m('cva', 50)] },
      { posicao: 'frente', medidas: [m('joelho-e', 191, { sentido: 'varo' }), m('ombros', 2), m('cabeca', 1)] },
    ], 30);
    expect(s.dentroDoErro).toEqual([
      { regiao: 'Cabeça', vista: 'Frente' },
      { regiao: 'Ombros', vista: 'Frente' },
      { regiao: 'Ombros', vista: 'Costas' },
    ]);
    expect(s.semHipotese.map((r) => [r.regiao, r.vista])).toEqual([
      ['Cabeça para a frente', 'Perfil direito'],
      ['Joelho esquerdo', 'Frente'],
      ['Joelho de lado', 'Perfil direito'],
    ]);
    expect(notasDaSecaoDeMusculos(s, true)[0]).toBe('Dentro do erro do método (3°), sem hipótese: Cabeça (frente), Ombros (frente), Ombros (costas).');
  });

  it('a mesma leitura em posições diferentes gera um bloco por posição', () => {
    const s = secaoDeMusculos([
      { posicao: 'perfil_d', medidas: [m('cva', 40)] },
      { posicao: 'perfil_e', medidas: [m('cva', 41)] },
    ], 30);
    expect(s.blocos.map((b) => [b.vista, b.medidas])).toEqual([
      ['Perfil direito', ['Cabeça para a frente 40,0° (acentuado)']],
      ['Perfil esquerdo', ['Cabeça para a frente 41,0° (acentuado)']],
    ]);
  });

  it('as frases das regiões sem bloco citam a posição só quando o relatório tem várias', () => {
    const s = secaoDeMusculos(posicoes, 30);
    expect(notasDaSecaoDeMusculos(s, false)).toEqual([
      'Dentro do erro do método (3°), sem hipótese: Cabeça.',
      'Sem hipótese de grupo muscular com apoio em estudo (joelho em varo): Joelho esquerdo.',
      'Sem hipótese de grupo muscular com apoio em estudo (joelho em flexão no perfil): Joelho de lado.',
    ]);
    expect(notasDaSecaoDeMusculos(s, true)[0]).toBe('Dentro do erro do método (3°), sem hipótese: Cabeça (frente).');
  });

  it('sem medida com texto de laudo a seção fica vazia', () => {
    expect(secaoDeMusculos([{ posicao: 'frente', medidas: [m('regua', 5)] }], 30)).toEqual({ blocos: [], dentroDoErro: [], semHipotese: [] });
  });

  it('as linhas do bloco trazem os grupos, o que fazer se confirmar, a força da pesquisa e as fontes', () => {
    const [b] = secaoDeMusculos([{ posicao: 'perfil_d', medidas: [m('cva', 40)] }], 30).blocos;
    const linhas = linhasDoBloco(b);
    expect(linhas.map((l) => l.rotulo)).toEqual(['Podem estar tensos ou encurtados', 'Podem estar fracos ou inibidos', 'Possíveis incômodos', 'Se o exame confirmar', 'O que a pesquisa mostra', 'Fontes']);
    expect(linhas[3].texto).toMatch(/^Alongar: .*\. Fortalecer: .*\.$/);
    expect(linhas[4].texto).toContain('Músculos: pesquisa limitada. Incômodos: pesquisa conflitante.');
    expect(linhas[5].texto).toBe('Falla 2004; Jull 2009; Sheikhhoseini 2018; Mahmoud 2019; Prins 2008');
    expect(linhas.filter((l) => l.apoio).map((l) => l.rotulo)).toEqual(['O que a pesquisa mostra', 'Fontes']);
  });

  it('região sem incômodo ou sem fraqueza não gera linha vazia nem fala de evidência do que não existe', () => {
    const [b] = secaoDeMusculos([{ posicao: 'frente', medidas: [m('cabeca', 5)] }], 30).blocos;
    const linhas = linhasDoBloco(b);
    expect(linhas.map((l) => l.rotulo)).not.toContain('Podem estar fracos ou inibidos');
    expect(linhas.find((l) => l.rotulo === 'Se o exame confirmar')?.texto).not.toContain('Fortalecer');
    const [c] = secaoDeMusculos([{ posicao: 'frente', medidas: [m('linha-joelhos', 5)] }], 30).blocos;
    const l2 = linhasDoBloco(c);
    expect(l2.map((l) => l.rotulo)).toEqual(['Possíveis incômodos', 'O que a pesquisa mostra', 'Fontes']);
    expect(l2[1].texto).not.toContain('Músculos:');
  });
});

describe('regras que não dependem dos dados de hoje', () => {
  it('temHipotese exige ao menos uma lista e ignora região marcada sem hipótese', () => {
    const base = MUSCULOS.cabeca;
    expect(temHipotese(base)).toBe(true);
    expect(temHipotese({ ...base, tensos: [], fracos: [], incomodos: [] })).toBe(false);
    expect(temHipotese({ ...base, tensos: [], fracos: [], incomodos: ['x'] })).toBe(true);
    expect(temHipotese({ ...base, semHipotese: 'joelho em varo' })).toBe(false);
  });

  it('o bloco sem incômodos e sem fontes não gera linha de incômodos, de força dos incômodos nem de fontes', () => {
    const bloco = { vista: 'Frente', regiao: 'Cabeça e pescoço', medidas: ['Cabeça 5,0° (leve)'], condicional: null, nota: 'Nota.', hipotese: { ...MUSCULOS.cabeca, incomodos: [], fontes: [] } };
    const linhas = linhasDoBloco(bloco);
    expect(linhas.map((l) => l.rotulo)).toEqual(['Podem estar tensos ou encurtados', 'Se o exame confirmar', 'O que a pesquisa mostra']);
    expect(linhas[2].texto).toBe('Músculos: hipótese clínica, sem estudo conferido. Nota.');
  });
});

describe('o que o cliente vê não muda', () => {
  it('o laudo liberado não leva músculos nem incômodos, e o aviso fixo existe', () => {
    const [item] = montarItens([{ posicao: 'frente', medidas: [m('ombros', 4.5)] }], 30, {
      [chaveDoItem('frente', 'ombros')]: { estado: 'confirmado', mostrarCliente: true },
    });
    expect(item.musculos.tipo).toBe('hipotese');
    const lib = montarLaudoLiberado([item]);
    expect(Object.keys(lib.itens[0]).sort()).toEqual(['achado', 'conduta', 'nivel', 'posicao', 'regiao', 'valor', 'vista']);
    expect(JSON.stringify(lib)).not.toMatch(/trapézio|incômodo|hipótese/i);
    expect(AVISO_AVALIACAO_TITULO).toBe('A avaliação do fisioterapeuta é necessária');
    expect(AVISO_AVALIACAO_TEXTO).toContain('não são diagnóstico');
    expect(AVISO_AVALIACAO_TEXTO).toContain('exame físico presencial');
  });
});
