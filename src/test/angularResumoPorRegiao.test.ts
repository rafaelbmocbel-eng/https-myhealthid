import { describe, expect, it } from 'vitest';
import {
  LEGENDA_DO_RESUMO, TEXTO_DA_CONFERENCIA, TEXTO_DA_CONFERENCIA_SEM_ALERTA, TITULO_DA_CONFERENCIA, resumoPorRegiao,
  type LinhaDoResumo, type PosicaoDeFoto, type ResumoPorRegiao, type VistaParaResumo,
} from '@/lib/angular/resumoPorRegiao';
import type { MedidaSalva, PosicaoDaNota } from '@/lib/angular/comparar';

const m = (id: string, graus: number, extra: Partial<MedidaSalva> = {}): MedidaSalva => ({ id, graus, ...extra });
const v = (posicao: PosicaoDaNota, medidas: MedidaSalva[]): VistaParaResumo => ({ posicao, medidas });
const alto = (graus: number, lado: 'direito' | 'esquerdo') => `Linha: ${String(graus).replace('.', ',')}° com a horizontal, lado ${lado} mais alto.`;

const linhas = (r: ResumoPorRegiao) => r.grupos.flatMap((g) => g.linhas);
const linha = (r: ResumoPorRegiao, chave: string): LinhaDoResumo => {
  const l = linhas(r).find((x) => x.chave === chave);
  if (!l) throw new Error(`sem a linha ${chave}: ${linhas(r).map((x) => x.chave).join(', ')}`);
  return l;
};
const celula = (r: ResumoPorRegiao, chave: string, posicao: PosicaoDeFoto) => linha(r, chave).celulas[r.colunas.indexOf(posicao)];

describe('resumo por região: colunas e ordem da cabeça aos pés', () => {
  it('uma coluna por posição com medidas, na ordem de fotografar, qualquer que seja a ordem dos dados; posição sem medidas não vira coluna', () => {
    const r = resumoPorRegiao([v('costas', [m('ombros', 1)]), v('perfil_e', [m('cva', 50)]), v('frente', [m('ombros', 2)]), v('perfil_d', [])]);
    expect(r.colunas).toEqual(['frente', 'perfil_e', 'costas']);
    expect(linha(r, 'ombros').celulas.map((c) => c.texto)).toEqual(['2,0°', '—', '1,0°']);
  });

  it('o perfil sem lado (nota antiga) entra por último e nunca é conferido com os outros perfis', () => {
    const r = resumoPorRegiao([v('perfil_sem_lado', [m('cva', 40)]), v('perfil_d', [m('cva', 50)]), v('perfil_e', [m('cva', 50)]), v('costas', [m('ombros', 1)])]);
    expect(r.colunas).toEqual(['perfil_d', 'perfil_e', 'costas', 'perfil_sem_lado']);
    expect(r.conferencia).toEqual({ comparadas: 1, alertas: [] });
  });

  it('as regiões vêm da cabeça aos pés e cada linha cai na região da sua medida, mesmo fora de ordem', () => {
    const r = resumoPorRegiao([
      v('frente', [m('linha-tornozelos', 1), m('joelho-d', 178), m('pelve', 2), m('ombros', 2), m('cabeca', 1)]),
      v('perfil_d', [m('tornozelo-perfil', 91), m('cva', 50), m('curvas-coluna', 20)]),
    ]);
    expect(r.grupos.map((g) => [g.titulo, g.linhas.map((l) => l.nome)])).toEqual([
      ['Cabeça e pescoço', ['Inclinação da cabeça', 'Ângulo craniovertebral']],
      ['Ombros e braços', ['Desnível dos ombros']],
      ['Tronco e coluna', ['Cifose torácica (superfície)']],
      ['Pelve e quadril', ['Desnível da pelve (cristas)']],
      ['Joelhos', ['Joelho (D / E)']],
      ['Tornozelos e pés', ['Linha dos tornozelos', 'Ângulo do tornozelo (perna × pé)']],
    ]);
  });

  it('resultado que o catálogo da tabela não conhece (centímetros, fio de prumo) ganha linha própria, na região e logo depois da medida de origem', () => {
    const r = resumoPorRegiao([v('frente', [m('ombros-cm', 1.4, { unidade: 'cm' }), m('tronco', 2), m('ombros', 2.1, { texto: alto(2.1, 'direito') }), m('prumo-frente-ombro-graus', 2)])]);
    // O tronco vem depois dos ombros no catálogo: a linha em centímetros dos ombros fica nos ombros, antes dele, e não no fim da tabela.
    expect(r.grupos.map((g) => g.titulo)).toEqual(['Ombros e braços', 'Tronco e coluna', 'Corpo todo (fio de prumo)']);
    const ombros = r.grupos[0].linhas;
    expect(ombros.map((l) => l.chave)).toEqual(['ombros', 'ombros-cm']);
    expect(ombros[1].celulas[0]).toEqual({ texto: '1,4 cm', tom: 'normal' });
    expect(ombros[1].referencia).toBe('Sem faixa validada.');
  });

  it('o que não tem região vai para o último grupo', () => {
    const r = resumoPorRegiao([v('frente', [m('livre', 12), m('ombros', 1)])]);
    expect(r.grupos.map((g) => g.titulo)).toEqual(['Ombros e braços', 'Outras medidas']);
  });

  it('sem nenhuma medida não há colunas nem linhas', () => {
    expect(resumoPorRegiao([])).toEqual({ colunas: [], grupos: [], conferencia: { comparadas: 0, alertas: [] }, fontes: [] });
    expect(resumoPorRegiao([v('frente', [])]).grupos).toEqual([]);
  });

  it('não altera os dados que recebe', () => {
    const dados = [v('frente', [m('ombros', 3.2, { texto: alto(3.2, 'direito') })]), v('costas', [m('ombros', 2, { texto: alto(2, 'esquerdo') })])];
    const copia = JSON.parse(JSON.stringify(dados));
    resumoPorRegiao(dados);
    expect(dados).toEqual(copia);
  });
});

describe('resumo por região: o que cada célula diz', () => {
  it('desnível acima do erro do método traz o lado; dentro dele, "alinhado" e o número continua', () => {
    const r = resumoPorRegiao([v('frente', [m('ombros', 4.1, { texto: alto(4.1, 'direito') }), m('quadris', 2.4, { texto: alto(2.4, 'esquerdo') })])]);
    expect(celula(r, 'ombros', 'frente')).toEqual({ texto: '4,1°', sub: 'D mais alto', tom: 'normal' });
    expect(celula(r, 'quadris', 'frente')).toEqual({ texto: '2,4°', sub: 'alinhado', tom: 'alinhado' });
  });

  it('3,0° ainda é alinhado e 3,2° já mostra o lado', () => {
    const r = resumoPorRegiao([v('frente', [m('ombros', 3, { texto: alto(3, 'direito') }), m('cotovelos', 3.2, { texto: alto(3.2, 'esquerdo') })])]);
    expect(celula(r, 'ombros', 'frente').sub).toBe('alinhado');
    expect(celula(r, 'cotovelos', 'frente')).toMatchObject({ sub: 'E mais alto', tom: 'normal' });
  });

  it('direito e esquerdo ficam na mesma linha, "direito / esquerdo", com a palavra de cada um', () => {
    const r = resumoPorRegiao([v('frente', [m('joelho-d', 178.3, { sentido: 'valgo' }), m('joelho-e', 172, { sentido: 'varo' })])]);
    expect(linhas(r).map((l) => l.nome)).toEqual(['Joelho (D / E)']);
    expect(celula(r, 'joelho-frente', 'frente')).toEqual({ texto: '178,3° / 172,0°', sub: 'alinhado / varo', tom: 'normal' });
  });

  it('só um lado medido (a foto de perfil mostra um braço): o outro fica "—"', () => {
    const r = resumoPorRegiao([v('perfil_d', [m('braco-d', 5, { sentido: 'cotovelo à frente' })]), v('perfil_e', [m('braco-e', 3.3, { sentido: 'cotovelo atrás' })])]);
    expect(celula(r, 'braco', 'perfil_d')).toEqual({ texto: '5,0° / —', sub: 'cotovelo à frente / —', tom: 'normal' });
    expect(celula(r, 'braco', 'perfil_e')).toEqual({ texto: '— / 3,3°', sub: '— / cotovelo atrás', tom: 'normal' });
    const dentro = resumoPorRegiao([v('perfil_e', [m('braco-e', 2.8, { sentido: 'cotovelo atrás' })])]);
    expect(celula(dentro, 'braco', 'perfil_e')).toEqual({ texto: '— / 2,8°', sub: '— / alinhado', tom: 'alinhado' });
  });

  it('o par só fica "alinhado" quando os dois lados estão', () => {
    const dentro = resumoPorRegiao([v('frente', [m('joelho-d', 179, { sentido: 'varo' }), m('joelho-e', 179.5, { sentido: 'valgo' })])]);
    expect(celula(dentro, 'joelho-frente', 'frente').tom).toBe('alinhado');
    const fora = resumoPorRegiao([v('costas', [m('joelho-d', 179, { sentido: 'varo' }), m('joelho-e', 170, { sentido: 'valgo' })])]);
    expect(celula(fora, 'joelho-frente', 'costas')).toMatchObject({ texto: '179,0° / 170,0°', sub: 'alinhado / valgo', tom: 'normal' });
  });

  it('posição que não tem a medida mostra "—" sem tom', () => {
    const r = resumoPorRegiao([v('frente', [m('ombros', 1)]), v('costas', [m('pelve', 1)])]);
    expect(celula(r, 'ombros', 'costas')).toEqual({ texto: '—', tom: 'vazio' });
  });

  it('cabeça × ombros: os dois ângulos numa linha só, e o resultado principal não repete a linha', () => {
    const r = resumoPorRegiao([v('frente', [
      m('cabeca-ombros', 3.6, { sentido: 'cabeça para o lado esquerdo', texto: 'Cabeça em relação aos ombros: x.' }),
      m('cabeca-ombros-angulo-dir', 93.6), m('cabeca-ombros-angulo-esq', 86.4),
    ])]);
    expect(linhas(r).map((l) => l.chave)).toEqual(['cabeca-ombros']);
    expect(celula(r, 'cabeca-ombros', 'frente')).toEqual({ texto: '93,6° / 86,4°', tom: 'normal' });
  });

  it('nota antiga sem os dois ângulos: o resultado principal aparece como linha própria', () => {
    const r = resumoPorRegiao([v('frente', [m('cabeca-ombros', 2, { sentido: 'cabeça para o lado direito' })])]);
    expect(linhas(r).map((l) => l.nome)).toEqual(['Cabeça em relação aos ombros']);
    expect(linha(r, 'cabeca-ombros').referencia).toBe('Alinhado = 0°. Até 3° é o erro do método.');
  });

  it('as medidas que pedem conferência vêm marcadas: ângulo craniovertebral, braço e quadris sim; ombros e joelho não', () => {
    const r = resumoPorRegiao([v('frente', [m('ombros', 1), m('quadris', 1), m('braco-d', 2), m('joelho-d', 175, { sentido: 'valgo' })]), v('perfil_d', [m('cva', 50)])]);
    expect(linhas(r).filter((l) => l.pedeConfirmar).map((l) => l.chave)).toEqual(['cva', 'braco', 'quadris']);
  });

  it('cifose e lordose das curvas da coluna e das notas antigas (4 pontos) caem na mesma linha', () => {
    const novo = resumoPorRegiao([v('perfil_d', [m('curvas-coluna', 31, { texto: 'x' }), m('curvas-coluna-lordose', 27)])]);
    expect(linhas(novo).map((l) => l.chave)).toEqual(['cifose', 'lordose']);
    const antigo = resumoPorRegiao([v('perfil_d', [m('cifose', 31), m('lordose', 27)])]);
    expect(linhas(antigo).map((l) => [l.chave, l.celulas[0].texto])).toEqual([['cifose', '31,0°'], ['lordose', '27,0°']]);
  });
});

describe('resumo por região: coluna Referência', () => {
  const ref = (r: ResumoPorRegiao, chave: string) => linha(r, chave).referencia;

  it('o ideal de cada medida com o erro do método: 0° (nível ou vertical), 90° ou 180°', () => {
    const r = resumoPorRegiao([v('frente', [
      m('ombros', 1), m('pelve', 1), m('linha-joelhos', 1), m('linha-tornozelos', 1), m('tronco', 1), m('joelho-d', 179, { sentido: 'valgo' }), m('cabeca-ombros-angulo-dir', 91), m('cabeca-ombros-angulo-esq', 89),
    ]), v('perfil_d', [m('tornozelo-perfil', 91), m('quadril-perfil', 178, { sentido: 'flexão' }), m('joelho', 179, { sentido: 'flexão' }), m('tronco-perfil', 1)])]);
    expect(ref(r, 'ombros')).toBe('Alinhado = 0° (nível). Até 3° é o erro do método.');
    expect(ref(r, 'pelve')).toBe('Alinhado = 0° (nível). Até 3° é o erro do método.');
    expect(ref(r, 'linha-joelhos')).toBe('Alinhado = 0° (nível). Até 3° é o erro do método.');
    expect(ref(r, 'linha-tornozelos')).toBe('Alinhado = 0° (nível). Até 3° é o erro do método.');
    expect(ref(r, 'tronco')).toBe('Alinhado = 0°. Até 3° é o erro do método.');
    expect(ref(r, 'tronco-perfil')).toBe('Alinhado = 0° (ombro sobre o quadril). Até 3° é o erro do método.');
    expect(ref(r, 'cabeca-ombros')).toBe('90° / 90° = cabeça centrada e paralela aos ombros. Até 3° é o erro do método.');
    expect(ref(r, 'tornozelo-perfil')).toBe('Neutro = 90°. Até 3° é o erro do método.');
    expect(ref(r, 'quadril-perfil')).toBe('Alinhado = 180° (coxa no prolongamento do tronco). Até 3° é o erro do método.');
    expect(ref(r, 'joelho')).toBe('Alinhado = 180° (joelho estendido). Até 3° é o erro do método.');
  });

  it('sem fonte verificada, a coluna diz "Sem faixa validada" e nunca inventa uma faixa', () => {
    const r = resumoPorRegiao([v('frente', [m('carregamento-d', 11, { sentido: 'valgo' }), m('punho-d', 4), m('angulo-q-d', 15), m('braco-d', 6)]), v('perfil_d', [m('pelve-perfil', 8), m('protracao-ombro', 20), m('perna-vertical', 2)]), v('costas', [m('retrope-d', 5, { sentido: 'valgo' })])]);
    for (const chave of ['carregamento', 'punho', 'angulo-q', 'pelve-perfil', 'protracao-ombro', 'retrope']) expect(linha(r, chave).referencia, chave).toBe('Sem faixa validada.');
    expect(ref(r, 'braco')).toBe('Alinhado = 0° (braço na vertical). Sem faixa validada.');
    expect(ref(r, 'perna-vertical')).toBe('Alinhado = 0° (perna na vertical). Sem faixa validada.');
  });

  it('nenhuma referência traz faixa de normal, "normal", "alterado" ou "ideal" fora dos que têm fonte', () => {
    const r = resumoPorRegiao([v('frente', [m('ombros', 1), m('joelho-d', 175, { sentido: 'valgo' }), m('braco-d', 2), m('carregamento-d', 9)]), v('perfil_d', [m('cva', 50), m('curvas-coluna', 30), m('pelve-perfil', 8)])]);
    const texto = linhas(r).map((l) => l.referencia).join(' ');
    expect(texto).not.toMatch(/normal|alterad|patológ|ideal/i);
  });

  it('cifose e lordose: "sem referência comparável" e uma nota explicando por quê (o número do app é outro)', () => {
    const r = resumoPorRegiao([v('perfil_d', [m('curvas-coluna', 31), m('curvas-coluna-lordose', 27)])]);
    expect(ref(r, 'cifose')).toBe('Sem referência comparável [1].');
    expect(ref(r, 'lordose')).toBe('Sem referência comparável [1].');
    expect(r.fontes).toHaveLength(1);
    expect(r.fontes[0].texto).toMatch(/ângulo entre as tangentes/);
    expect(r.fontes[0].texto).toMatch(/dobra no ápice/);
  });

  it('ângulo craniovertebral, idade desconhecida ou menor de 18: o estudo de meninas de 7 anos e o corte de adultos', () => {
    for (const idadeAnos of [undefined, null, 7, 17]) {
      const r = resumoPorRegiao([v('perfil_d', [m('cva', 50)])], { idadeAnos });
      expect(ref(r, 'cva'), String(idadeAnos)).toBe(
        'Estudo (foto, meninas de 7 anos): mediana 58° (percentis 3 a 97: 45° a 71°) [1]. Adulto: abaixo de 45,5° = cabeça à frente de moderada a grave [2].',
      );
      expect(r.fontes.map((f) => f.numero)).toEqual([1, 2]);
      expect(r.fontes[0].texto).toMatch(/Stolinski/);
      expect(r.fontes[0].texto).toMatch(/10\.1186\/s13013-017-0146-7/);
      expect(r.fontes[1].texto).toMatch(/Mostafaee/);
      expect(r.fontes[1].texto).toMatch(/10\.1080\/09593985\.2022\.2117581/);
    }
  });

  it('ângulo craniovertebral de adulto: só o corte de adultos, sem a faixa de meninas', () => {
    for (const idadeAnos of [18, 35, 70]) {
      const r = resumoPorRegiao([v('perfil_d', [m('cva', 50)])], { idadeAnos });
      expect(ref(r, 'cva')).toBe('Adulto: abaixo de 45,5° = cabeça à frente de moderada a grave [1].');
      expect(r.fontes).toHaveLength(1);
      expect(r.fontes[0].texto).toMatch(/Mostafaee/);
    }
  });

  it('as fontes são numeradas na ordem em que aparecem na tabela, sem número repetido e sem pular', () => {
    const r = resumoPorRegiao([
      v('frente', [m('joelho-d', 178, { sentido: 'valgo' })]),
      v('perfil_d', [m('cva', 50), m('curvas-coluna', 30), m('curvas-coluna-lordose', 20)]),
    ]);
    expect(ref(r, 'cva')).toContain('[1]');
    expect(ref(r, 'cva')).toContain('[2]');
    expect(ref(r, 'cifose')).toBe('Sem referência comparável [3].');
    expect(ref(r, 'lordose')).toBe('Sem referência comparável [3].');
    expect(ref(r, 'joelho-frente')).toMatch(/\[4\]\.$/);
    expect(r.fontes.map((f) => f.numero)).toEqual([1, 2, 3, 4]);
    expect(r.fontes[3].texto).toMatch(/Heath/);
    expect(r.fontes[3].texto).toMatch(/8459023/);
    expect(r.fontes[3].texto).toMatch(/não é o mesmo ângulo medido na foto/);
  });

  it('sem linha que cite uma fonte, não há fonte na lista', () => {
    expect(resumoPorRegiao([v('frente', [m('ombros', 1)])]).fontes).toEqual([]);
  });

  it('o texto da legenda diz o que é "alinhado" e o que a falta de faixa quer dizer', () => {
    expect(LEGENDA_DO_RESUMO).toContain('a até 3° do ideal');
    expect(LEGENDA_DO_RESUMO).toContain('Sem faixa validada');
    expect(LEGENDA_DO_RESUMO).toContain('sem classificar');
  });
});

describe('resumo por região: conferência entre as vistas', () => {
  it('ombros da frente e das costas: lados opostos somam; passou do erro do método, vira alerta nas duas células', () => {
    const r = resumoPorRegiao([
      v('frente', [m('ombros', 3.2, { texto: alto(3.2, 'direito') })]),
      v('costas', [m('ombros', 2, { texto: alto(2, 'esquerdo') })]),
    ]);
    // direito mais alto = +3,2; esquerdo mais alto = −2,0; a diferença é 5,2.
    expect(r.conferencia.comparadas).toBe(1);
    expect(r.conferencia.alertas).toEqual([{
      chave: 'ombros', posicoes: ['frente', 'costas'], rotulo: 'Desnível dos ombros',
      detalhe: 'frente 3,2° (D mais alto) × costas 2,0° (alinhado). A diferença (5,2°) passa do erro do método (cerca de 3°).',
      texto: 'Desnível dos ombros: frente 3,2° (D mais alto) × costas 2,0° (alinhado). A diferença (5,2°) passa do erro do método (cerca de 3°).',
    }]);
    expect(celula(r, 'ombros', 'frente').tom).toBe('alerta');
    expect(celula(r, 'ombros', 'costas').tom).toBe('alerta');
  });

  it('o mesmo lado mais alto nas duas vistas subtrai: 4,0° e 2,5° do direito diferem 1,5°, sem alerta', () => {
    const r = resumoPorRegiao([v('frente', [m('ombros', 4, { texto: alto(4, 'direito') })]), v('costas', [m('ombros', 2.5, { texto: alto(2.5, 'direito') })])]);
    expect(r.conferencia).toEqual({ comparadas: 1, alertas: [] });
    expect(celula(r, 'ombros', 'frente').tom).toBe('normal');
  });

  it('joelho: valgo e varo têm sinais opostos; "alinhado" na frente e varo de 3,9° nas costas passam do erro (5,6°)', () => {
    const r = resumoPorRegiao([
      v('frente', [m('joelho-d', 178.3, { sentido: 'valgo' }), m('joelho-e', 179.7, { sentido: 'varo' })]),
      v('costas', [m('joelho-d', 176.1, { sentido: 'varo' }), m('joelho-e', 179, { sentido: 'valgo' })]),
    ]);
    // D: +1,7 (valgo) contra −3,9 (varo) = 5,6. E: −0,3 contra +1,0 = 1,3.
    expect(r.conferencia.comparadas).toBe(2);
    expect(r.conferencia.alertas.map((a) => a.texto)).toEqual([
      'Joelho D: frente 178,3° (alinhado) × costas 176,1° (varo, 3,9° de desvio). A diferença (5,6°) passa do erro do método (cerca de 3°).',
    ]);
    expect(celula(r, 'joelho-frente', 'frente')).toMatchObject({ texto: '178,3° / 179,7°', sub: 'alinhado / alinhado', tom: 'alerta' });
    expect(celula(r, 'joelho-frente', 'costas').tom).toBe('alerta');
  });

  it('o limite é "mais que 3,0°": 3,0° passa sem alerta e 3,1° alerta', () => {
    const par = (a: number, b: number) => resumoPorRegiao([
      v('frente', [m('linha-joelhos', a, { texto: alto(a, 'direito') })]), v('costas', [m('linha-joelhos', b, { texto: alto(b, 'direito') })]),
    ]).conferencia.alertas.length;
    expect(par(5, 8)).toBe(0);
    expect(par(5, 8.1)).toBe(1);
    expect(par(8.1, 5)).toBe(1);
  });

  it('a diferença é arredondada a 1 casa antes de comparar com o limite: o ruído do ponto flutuante e 3,04° não alertam, 3,06° alerta', () => {
    const par = (a: number, b: number) => resumoPorRegiao([
      v('frente', [m('linha-joelhos', a, { texto: alto(a, 'direito') })]), v('costas', [m('linha-joelhos', b, { texto: alto(b, 'direito') })]),
    ]).conferencia.alertas.length;
    // 4,4 − 1,4 e 8,3 − 5,3 dão 3,0000000000000004 e 3,000000000000001 em ponto flutuante: são 3,0° e não podem alertar.
    expect(par(1.4, 4.4)).toBe(0);
    expect(par(4.4, 1.4)).toBe(0);
    expect(par(5.3, 8.3)).toBe(0);
    // A diferença aparece como "3,0°" no texto: passar do limite com esse número na tela seria contraditório.
    expect(par(5, 8.04)).toBe(0);
    expect(par(5, 8.06)).toBe(1);
  });

  it('os dois ângulos da cabeça sobre os ombros já trazem o sinal: 93,6° contra 88,0° diferem 5,6°', () => {
    const r = resumoPorRegiao([
      v('frente', [m('cabeca-ombros-angulo-dir', 93.6), m('cabeca-ombros-angulo-esq', 86.4)]),
      v('costas', [m('cabeca-ombros-angulo-dir', 88), m('cabeca-ombros-angulo-esq', 92)]),
    ]);
    expect(r.conferencia.comparadas).toBe(2);
    expect(r.conferencia.alertas.map((a) => a.texto)).toEqual([
      'Cabeça × ombros, lado D: frente 93,6° (3,6° de desvio) × costas 88,0° (alinhado). A diferença (5,6°) passa do erro do método (cerca de 3°).',
      'Cabeça × ombros, lado E: frente 86,4° (3,6° de desvio) × costas 92,0° (alinhado). A diferença (5,6°) passa do erro do método (cerca de 3°).',
    ]);
  });

  it('perfil direito contra perfil esquerdo: a cabeça à frente de um lado e atrás do outro soma os desvios', () => {
    const frente = (graus: number) => m('cabeca-anterior', graus, { sentido: 'cabeça à frente do ombro' });
    const atras = (graus: number) => m('cabeca-anterior', graus, { sentido: 'cabeça atrás do ombro' });
    const alerta = resumoPorRegiao([v('perfil_d', [frente(5)]), v('perfil_e', [atras(4)])]);
    expect(alerta.conferencia.alertas).toHaveLength(1);
    expect(alerta.conferencia.alertas[0].texto).toBe('Cabeça à frente do ombro: perfil D 5,0° (à frente) × perfil E 4,0° (atrás). A diferença (9,0°) passa do erro do método (cerca de 3°).');
    const igual = resumoPorRegiao([v('perfil_d', [frente(5)]), v('perfil_e', [frente(4)])]);
    expect(igual.conferencia).toEqual({ comparadas: 1, alertas: [] });
  });

  it('sem ideal (ângulo craniovertebral, cifose): compara o próprio valor; 50,0° e 53,0° passam, 50,0° e 53,1° não', () => {
    const cva = (a: number, b: number) => resumoPorRegiao([v('perfil_d', [m('cva', a)]), v('perfil_e', [m('cva', b)])]).conferencia.alertas.length;
    expect(cva(50, 53)).toBe(0);
    expect(cva(50, 53.1)).toBe(1);
    const cifose = resumoPorRegiao([v('perfil_d', [m('curvas-coluna', 30), m('curvas-coluna-lordose', 20)]), v('perfil_e', [m('curvas-coluna', 36), m('curvas-coluna-lordose', 21)])]);
    expect(cifose.conferencia.comparadas).toBe(2);
    expect(cifose.conferencia.alertas.map((a) => a.chave)).toEqual(['cifose']);
    expect(cifose.conferencia.alertas[0].texto).toBe('Cifose torácica (superfície): perfil D 30,0° × perfil E 36,0°. A diferença (6,0°) passa do erro do método (cerca de 3°).');
  });

  it('cifose e lordose são duas linhas, cada uma com o seu nome, o seu valor e a sua referência; o alerta da lordose leva o nome dela', () => {
    const r = resumoPorRegiao([
      v('perfil_d', [m('curvas-coluna', 30), m('curvas-coluna-lordose', 20)]),
      v('perfil_e', [m('curvas-coluna', 31), m('curvas-coluna-lordose', 28)]),
    ]);
    const tronco = r.grupos.find((g) => g.titulo === 'Tronco e coluna');
    expect(tronco?.linhas.map((l) => l.nome)).toEqual(['Cifose torácica (superfície)', 'Lordose lombar (superfície)']);
    expect(r.colunas.map((p) => celula(r, 'cifose', p).texto)).toEqual(['30,0°', '31,0°']);
    expect(r.colunas.map((p) => celula(r, 'lordose', p).texto)).toEqual(['20,0°', '28,0°']);
    expect(linha(r, 'lordose').referencia).toBe(linha(r, 'cifose').referencia);
    expect(r.conferencia.alertas.map((a) => a.texto)).toEqual([
      'Lordose lombar (superfície): perfil D 20,0° × perfil E 28,0°. A diferença (8,0°) passa do erro do método (cerca de 3°).',
    ]);
  });

  it('o que não pode ser comparado fica de fora: tronco (lado da imagem), punho, braço entre perfis e medida sem lado claro', () => {
    const r = resumoPorRegiao([
      v('frente', [m('tronco', 5, { texto: 'Tronco: 5,0°, desviado para a direita da imagem.' }), m('punho-d', 2), m('joelho-d', 170)]),
      v('costas', [m('tronco', 1, { texto: 'Tronco: 1,0°, desviado para a esquerda da imagem.' }), m('punho-d', 20), m('joelho-d', 178, { sentido: 'varo' })]),
      v('perfil_d', [m('braco-d', 2, { sentido: 'cotovelo à frente' })]),
      v('perfil_e', [m('braco-e', 20, { sentido: 'cotovelo atrás' })]),
    ]);
    // O joelho da frente não diz o lado e está fora do ideal: não dá para saber se os dois desvios são do mesmo lado.
    expect(r.conferencia).toEqual({ comparadas: 0, alertas: [] });
  });

  it('medida só numa das vistas não é comparada, e posição que falta não gera conferência', () => {
    expect(resumoPorRegiao([v('frente', [m('ombros', 9, { texto: alto(9, 'direito') })]), v('costas', [m('pelve', 1)])]).conferencia).toEqual({ comparadas: 0, alertas: [] });
    expect(resumoPorRegiao([v('frente', [m('ombros', 9, { texto: alto(9, 'direito') })])]).conferencia).toEqual({ comparadas: 0, alertas: [] });
  });

  it('centímetros e % nunca entram na conferência', () => {
    const r = resumoPorRegiao([v('frente', [m('ombros-cm', 5, { unidade: 'cm' })]), v('costas', [m('ombros-cm', 1, { unidade: 'cm' })])]);
    expect(r.conferencia.comparadas).toBe(0);
  });

  it('os textos fixos da caixa: título, explicação e a frase de quando não há diferença', () => {
    expect(TITULO_DA_CONFERENCIA).toBe('Conferência entre as vistas (o app compara sozinho)');
    expect(TEXTO_DA_CONFERENCIA).toContain('cerca de 3°');
    expect(TEXTO_DA_CONFERENCIA).toContain('confira antes de concluir');
    expect(TEXTO_DA_CONFERENCIA_SEM_ALERTA).toContain('Nenhuma diferença acima do erro do método');
  });
});
