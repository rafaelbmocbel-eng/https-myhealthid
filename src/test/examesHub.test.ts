import { describe, expect, it } from 'vitest';
import {
  categoriaDoTipo, dataCurta, ehNotaDeVideo, exameLiberadoDaLinhaDoBanco, examesLiberadosDoCliente, filtrarItens, filtrosDoHub, frasesDosResultados,
  frasesDoResumo, itemDaAvaliacaoPostural, itemDaNotaDeVideo, itemDoExame, linhasEmRevisaoDaNotaDeVideo, linhasEmRevisaoDoExame, tituloDoExameParaOCliente,
  lerRevisao, linhaParaOHistorico, linhasDaNotaDeVideo, linhasDoCliente, linhasDoExame, linhasParaLevar, montarLinhas, OPCOES_DE_EXAME,
  ordenarItens, paraGravar, resumoDaRevisao, selosDaAvaliacaoPostural, selosDoExame, slug, vaiParaOLaudo,
  type ExamePresencialDoHub, type LinhaEmRevisao, type LinhaRevisada, type NotaDeVideoDoHub,
} from '@/lib/examesHub';
import type { Avaliacao } from '@/lib/angular/avaliacoes';

const linha = (extra: Partial<LinhaRevisada> = {}): LinhaRevisada => ({
  chave: 'a', titulo: 'Peso', texto: '68,2 kg', original: '68,2 kg', usar: true, laudo: true, historico: false, levadoEm: null, ...extra,
});

describe('slug', () => {
  it('tira acento, espaço e símbolo', () => {
    expect(slug('Água e nutrientes')).toBe('agua-e-nutrientes');
    expect(slug('  razão I/Q ')).toBe('razao-i-q');
  });
});

describe('Linhas que cada exame propõe', () => {
  it('bioimpedância: uma linha por grupo preenchido, com as medidas ligadas e as observações desligadas', () => {
    const linhas = linhasDoExame({
      tipo: 'bioimpedancia', resumo: null,
      dados: { peso_kg: 68.2, gordura_pct: 31.4, agua_corporal_l: 38, observacoes: 'Aparelho da sala 2', mm_tronco: '' },
    });
    expect(linhas.map((l) => l.chave)).toEqual(['grupo:resumo', 'grupo:agua-e-nutrientes', 'grupo:observacoes']);
    expect(linhas[0]).toMatchObject({ titulo: 'Resumo', texto: 'peso 68,2 kg · % de gordura 31,4 %', usarPadrao: true });
    expect(linhas[1].texto).toBe('água corporal 38 L');
    expect(linhas[2]).toMatchObject({ titulo: 'Observações', texto: 'Aparelho da sala 2', usarPadrao: false });
  });

  it('os números saem com vírgula, e o texto livre fica como foi escrito', () => {
    const linhas = linhasDoExame({
      tipo: 'bioimpedancia', resumo: null,
      dados: { peso_kg: '70.5', tmb_kcal: 1500, observacoes: 'Versão 2.1 do aparelho' },
    });
    expect(linhas.map((l) => l.texto)).toEqual(['peso 70,5 kg', 'taxa metabólica basal 1500 kcal', 'Versão 2.1 do aparelho']);
  });

  it('teste de pisada: uma linha por campo preenchido; a seleção liga, o texto livre desliga', () => {
    const linhas = linhasDoExame({ tipo: 'teste_pisada', resumo: null, dados: { pisada_direita: 'pronada', tipo_arco: 'plano', observacoes: 'Dor ao correr' } });
    expect(linhas.map((l) => [l.titulo, l.texto, l.usarPadrao])).toEqual([
      ['Pisada (pé direito)', 'pronada', true],
      ['Tipo de arco', 'plano', true],
      ['Observações', 'Dor ao correr', false],
    ]);
  });

  it('baropodometria: o texto colado do laudo começa desligado', () => {
    const [l] = linhasDoExame({ tipo: 'baropodometria', resumo: null, dados: { resultado: 'Carga 60% no pé esquerdo' } });
    expect(l).toMatchObject({ chave: 'campo:resultado', usarPadrao: false });
  });

  it('dinamometria com análise: uma linha por parte do resumo, por região; interpretação e observações desligadas', () => {
    const linhas = linhasDoExame({
      tipo: 'dinamometria',
      resumo: 'Dinamometria (joelho); extensão D 28,4 / E 27,1 kgf (simetria 95%); razão I/Q: D 60%, E 62% | Dinamometria (ombro); rotação D 12,0 / E 11,0 kgf',
      dados: { analise: { sessao: 1 }, resultado: 'JOELHO\n\nSimetria dentro do esperado.', observacoes: 'Dominante: direito' },
    });
    expect(linhas.map((l) => [l.chave, l.titulo, l.texto, l.usarPadrao])).toEqual([
      ['forca:joelho:extensao-d', 'Joelho', 'extensão D 28,4 / E 27,1 kgf (simetria 95%)', true],
      ['forca:joelho:razao-i-q', 'Joelho', 'razão I/Q: D 60%, E 62%', true],
      ['forca:ombro:rotacao-d', 'Ombro', 'rotação D 12,0 / E 11,0 kgf', true],
      ['interpretacao', 'Interpretação do laudo', 'JOELHO\n\nSimetria dentro do esperado.', false],
      ['observacoes', 'Observações', 'Dominante: direito', false],
    ]);
  });

  it('dinamometria sem análise (texto colado) usa os campos', () => {
    const linhas = linhasDoExame({ tipo: 'dinamometria', resumo: 'Dinamometria: resultado x', dados: { resultado: 'Preensão 38 kgf' } });
    expect(linhas).toEqual([{ chave: 'campo:resultado', titulo: 'Resultado', texto: 'Preensão 38 kgf', usarPadrao: false }]);
  });

  it('eletromiografia com análise: a frase da medição liga; o texto do laudo e as observações desligam', () => {
    const linhas = linhasDoExame({
      tipo: 'eletromiografia', resumo: null,
      dados: {
        analise: { versao: 1, resumo: { canal: { musculo: 'Quadríceps', lado: 'D', id: 'ch1' }, cvmUv: 450, picoPctCvmMax: 62, contracoes: [{ picoUv: 300 }], duracaoTarefaS: 10, linhaDeBase: {} } },
        resultado: 'Texto do laudo', observacoes: 'Agachamento',
      },
    });
    expect(linhas.map((l) => [l.chave, l.usarPadrao])).toEqual([['medicao', true], ['interpretacao', false], ['observacoes', false]]);
    expect(linhas[0].texto).toBe('EMG de superfície — Quadríceps D: CVM de 450 µV; 1 contração, pico de 62 % da CVM.');
  });

  it('tipo desconhecido ou sem dados cai no resumo, desligado; sem nada não propõe nada', () => {
    expect(linhasDoExame({ tipo: 'outra_coisa', resumo: 'Resumo antigo', dados: {} })).toEqual([
      { chave: 'resumo', titulo: 'Resumo', texto: 'Resumo antigo', usarPadrao: false },
    ]);
    expect(linhasDoExame({ tipo: 'bioimpedancia', resumo: 'Bioimpedância', dados: {} }).map((l) => l.chave)).toEqual(['resumo']);
    expect(linhasDoExame({ tipo: 'bioimpedancia', resumo: null, dados: null })).toEqual([]);
  });

  it('partes parecidas ganham chaves diferentes', () => {
    const linhas = linhasDoExame({ tipo: 'dinamometria', resumo: 'Dinamometria (joelho); fadiga: a; fadiga: b', dados: { analise: {} } });
    expect(linhas.map((l) => l.chave)).toEqual(['forca:joelho:fadiga', 'forca:joelho:fadiga-2']);
  });
});

describe('Linhas da análise em vídeo', () => {
  const descricao = [
    '• Cadência: 108 passos por minuto (referência: 100–120 passos/min, Fulano 2019, PMID 123)',
    '• Comprimento do passo: D 0,62 m · E 0,60 m',
    '• 0:03 (quadro 12) — Ângulo do joelho: 38,5°',
    'Pontos do corpo detectados automaticamente em vídeo (30 quadros por segundo).',
  ].join('\n');

  it('cada marcador vira uma linha; o texto do método vira a última; nenhuma começa ligada', () => {
    const linhas = linhasDaNotaDeVideo(descricao);
    expect(linhas.map((l) => [l.chave, l.titulo])).toEqual([
      ['medida:cadencia', 'Cadência'],
      ['medida:comprimento-do-passo', 'Comprimento do passo'],
      ['medida:0-03-quadro-12-angulo-do-joelho', '0:03 (quadro 12) — Ângulo do joelho'],
      ['metodo', 'Como foi feita'],
    ]);
    expect(linhas[0].texto).toBe('108 passos por minuto (referência: 100–120 passos/min, Fulano 2019, PMID 123)');
    expect(linhas[2].texto).toBe('38,5°');
    expect(linhas.every((l) => !l.usarPadrao)).toBe(true);
  });

  it('texto vazio ou nulo não propõe nada', () => {
    expect(linhasDaNotaDeVideo(null)).toEqual([]);
    expect(linhasDaNotaDeVideo('\n  \n')).toEqual([]);
  });

  it('só as notas de vídeo contam como vídeo', () => {
    expect(ehNotaDeVideo({ dados_extras: { metodo: 'video_gesto' } })).toBe(true);
    expect(ehNotaDeVideo({ dados_extras: { metodo: 'video_ponto_a_ponto' } })).toBe(true);
    expect(ehNotaDeVideo({ dados_extras: { metodo: 'marcacao_manual' } })).toBe(false);
    expect(ehNotaDeVideo({ dados_extras: null })).toBe(false);
  });
});

describe('Ler a revisão guardada', () => {
  it('só devolve null quando não há revisão', () => {
    expect(lerRevisao(null)).toBeNull();
    expect(lerRevisao(undefined)).toBeNull();
    expect(lerRevisao([])).toBeNull();
    expect(lerRevisao('texto')).toBeNull();
    expect(lerRevisao({})).toEqual({ v: 1, por: '', em: '', linhas: [] });
  });

  it('descarta linha sem chave e só aceita true de verdade', () => {
    const r = lerRevisao({
      por: 'u1', em: '2026-12-27T10:00:00Z',
      linhas: [
        { chave: 'a', titulo: 'Peso', texto: '68 kg', usar: true, laudo: 'true', historico: 1, levadoEm: '2026-12-27T11:00:00Z' },
        { titulo: 'sem chave', texto: 'x', usar: true, laudo: true },
        'lixo',
        { chave: 'b', texto: 'y', original: 'z', usar: false, laudo: true, historico: true, levadoEm: '' },
      ],
    });
    expect(r?.linhas).toEqual([
      { chave: 'a', titulo: 'Peso', texto: '68 kg', original: '68 kg', usar: true, laudo: false, historico: false, levadoEm: '2026-12-27T11:00:00Z' },
      { chave: 'b', titulo: '', texto: 'y', original: 'z', usar: false, laudo: true, historico: true, levadoEm: null },
    ]);
  });

  it('linhas que não é lista vira revisão sem linhas', () => {
    expect(lerRevisao({ linhas: 'isto não é uma lista' })?.linhas).toEqual([]);
  });
});

describe('Montar as linhas da revisão', () => {
  const propostas = [
    { chave: 'a', titulo: 'Peso', texto: '68,2 kg', usarPadrao: true },
    { chave: 'b', titulo: 'Observações', texto: 'Aparelho 2', usarPadrao: false },
  ];

  it('sem revisão salva, usa a sugestão de cada linha e liga os dois destinos', () => {
    expect(montarLinhas(propostas, null)).toEqual([
      { chave: 'a', titulo: 'Peso', texto: '68,2 kg', original: '68,2 kg', usar: true, laudo: true, historico: true, levadoEm: null, proposto: '68,2 kg', mudou: false, ausente: false },
      { chave: 'b', titulo: 'Observações', texto: 'Aparelho 2', original: 'Aparelho 2', usar: false, laudo: true, historico: true, levadoEm: null, proposto: 'Aparelho 2', mudou: false, ausente: false },
    ]);
  });

  it('com revisão salva, a decisão e o texto editado voltam para a mesma linha', () => {
    const salva = lerRevisao({ linhas: [{ chave: 'a', titulo: 'Peso', texto: '68 kg (em jejum)', original: '68,2 kg', usar: true, laudo: true, historico: false, levadoEm: null }] });
    const [a, b] = montarLinhas(propostas, salva);
    expect(a).toMatchObject({ texto: '68 kg (em jejum)', original: '68,2 kg', historico: false, mudou: false, ausente: false });
    expect(b).toMatchObject({ usar: false, ausente: false });
  });

  it('avisa quando o exame propõe hoje um texto diferente do que foi proposto na revisão', () => {
    const salva = lerRevisao({ linhas: [{ chave: 'a', titulo: 'Peso', texto: '68 kg', original: '67 kg', usar: true, laudo: true, historico: true }] });
    const [a] = montarLinhas(propostas, salva);
    expect(a).toMatchObject({ mudou: true, proposto: '68,2 kg', texto: '68 kg', original: '67 kg' });
  });

  it('linha salva que o exame não propõe mais vai para o fim, marcada', () => {
    const salva = lerRevisao({ linhas: [{ chave: 'velha', titulo: 'Antiga', texto: 'x', usar: true, laudo: true, historico: false }] });
    const linhas = montarLinhas(propostas, salva);
    expect(linhas.map((l) => l.chave)).toEqual(['a', 'b', 'velha']);
    expect(linhas[2]).toMatchObject({ ausente: true, proposto: null });
  });
});

describe('Contas da revisão', () => {
  it('só vai para o laudo ou o histórico a linha usada, com o destino ligado e com texto', () => {
    expect(vaiParaOLaudo(linha())).toBe(true);
    expect(vaiParaOLaudo(linha({ usar: false }))).toBe(false);
    expect(vaiParaOLaudo(linha({ laudo: false }))).toBe(false);
    expect(vaiParaOLaudo(linha({ texto: '   ' }))).toBe(false);
  });

  it('conta laudo, histórico, só registro e o que falta levar', () => {
    const linhas = [
      linha({ chave: '1', historico: true }),
      linha({ chave: '2', laudo: false, historico: true, levadoEm: '2026-12-27T10:00:00Z' }),
      linha({ chave: '3', usar: false }),
      linha({ chave: '4', laudo: false, historico: false }),
    ];
    expect(resumoDaRevisao(linhas)).toEqual({ laudo: 1, historico: 2, soRegistro: 2, historicoPendentes: 1 });
    expect(linhasParaLevar(linhas).map((l) => l.chave)).toEqual(['1']);
  });

  it('o que vai para o banco é só a revisão, com o texto sem espaços nas pontas', () => {
    const emRevisao: LinhaEmRevisao[] = [{ ...linha({ texto: '  68 kg  ' }), proposto: '68,2 kg', mudou: true, ausente: false }];
    const r = paraGravar(emRevisao, 'u1', new Date('2026-12-27T10:00:00Z'));
    expect(r).toEqual({
      v: 1, por: 'u1', em: '2026-12-27T10:00:00.000Z',
      linhas: [{ chave: 'a', titulo: 'Peso', texto: '68 kg', original: '68,2 kg', usar: true, laudo: true, historico: false, levadoEm: null }],
    });
    expect(lerRevisao(JSON.parse(JSON.stringify(r)))).toEqual(r);
  });
});

describe('Frases do quadro "Levar o que foi confirmado"', () => {
  it('usa singular e plural e diz quando não há nenhuma', () => {
    expect(frasesDoResumo({ laudo: 2, historico: 3, soRegistro: 1, historicoPendentes: 3 })).toEqual({
      laudo: '2 linhas vão para o laudo do cliente',
      historico: '3 linhas vão para o histórico clínico',
      soRegistro: '1 linha fica só no seu registro',
    });
    expect(frasesDoResumo({ laudo: 1, historico: 0, soRegistro: 4, historicoPendentes: 0 })).toEqual({
      laudo: '1 linha vai para o laudo do cliente',
      historico: 'Nenhuma linha vai para o histórico clínico',
      soRegistro: '4 linhas ficam só no seu registro',
    });
    expect(frasesDoResumo({ laudo: 0, historico: 1, soRegistro: 0, historicoPendentes: 1 }).soRegistro).toBe('Nenhuma linha fica só no seu registro');
  });
});

describe('O que o cliente vê (mesma regra do banco)', () => {
  // As mesmas cinco linhas do teste de banco 48: só a primeira e a última (usadas e levadas ao laudo, com texto) saem.
  const revisao = {
    v: 1,
    linhas: [
      { chave: 'a', titulo: 'Peso', texto: '68,2 kg', usar: true, laudo: true, historico: true },
      { chave: 'b', titulo: 'Gordura', texto: '31,4 %', usar: true, laudo: false, historico: true },
      { chave: 'c', titulo: 'Oculta', texto: 'nao deve sair', usar: false, laudo: true, historico: false },
      { chave: 'd', titulo: 'Vazia', texto: '   ', usar: true, laudo: true, historico: false },
      { chave: 'e', titulo: 'Água', texto: ' 38 L ', usar: true, laudo: true, historico: false },
    ],
  };

  it('devolve só título e texto das linhas usadas e levadas ao laudo, na ordem', () => {
    expect(linhasDoCliente(revisao)).toEqual([{ titulo: 'Peso', texto: '68,2 kg' }, { titulo: 'Água', texto: '38 L' }]);
  });

  it('sem revisão, revisão malformada ou "true" em texto não mostra nada', () => {
    expect(linhasDoCliente(null)).toEqual([]);
    expect(linhasDoCliente({ linhas: 'x' })).toEqual([]);
    expect(linhasDoCliente({ linhas: [{ chave: 'a', titulo: 'T', texto: 'x', usar: 'true', laudo: 'true' }] })).toEqual([]);
  });
});

describe('Linha que entra na avaliação (histórico clínico)', () => {
  it('traz o exame, a data e o achado', () => {
    expect(linhaParaOHistorico({ exame: 'Bioimpedância', data: '2026-12-02', titulo: 'Resumo', texto: 'peso 68,2 kg · % de gordura 31,4 %' }))
      .toBe('• Bioimpedância (02/12/2026) · Resumo: peso 68,2 kg · % de gordura 31,4 %');
  });

  it('não tem quebra de linha, para a avaliação não repetir a mesma linha', () => {
    const l = linhaParaOHistorico({ exame: 'Baropodometria', data: '2026-12-02', titulo: 'Resultado', texto: 'Carga 60%\n\nPé esquerdo\nmais carregado' });
    expect(l).toBe('• Baropodometria (02/12/2026) · Resultado: Carga 60% Pé esquerdo mais carregado');
    expect(l).not.toContain('\n');
  });

  it('não repete o nome do exame como título', () => {
    expect(linhaParaOHistorico({ exame: 'Dinamometria', data: '2026-12-02', titulo: 'dinamometria', texto: 'x' })).toBe('• Dinamometria (02/12/2026) · x');
  });
});

describe('Datas', () => {
  it('a data do exame não desloca o dia; o horário vira data no fuso de São Paulo', () => {
    expect(dataCurta('2026-12-02')).toBe('02/12/2026');
    expect(dataCurta('2026-12-02T02:30:00Z')).toBe('01/12/2026');
    expect(dataCurta('lixo')).toBe('');
  });
});

describe('Selos do exame', () => {
  it('sem revisão: liberado antes vale como exame inteiro; novo aguarda a revisão', () => {
    expect(selosDoExame({ revisao: null, liberadoInteiro: true }).map((s) => s.id)).toEqual(['laudo']);
    expect(selosDoExame({ revisao: null, liberadoInteiro: false }).map((s) => s.id)).toEqual(['aguardando']);
  });

  it('com revisão: laudo, histórico e o que falta levar', () => {
    const base = { v: 1, linhas: [{ chave: 'a', titulo: 'T', texto: 'x', usar: true, laudo: true, historico: true, levadoEm: '2026-12-27T10:00:00Z' }] };
    expect(selosDoExame({ revisao: base, liberadoInteiro: true }).map((s) => s.id)).toEqual(['laudo', 'historico']);
    const pendente = { v: 1, linhas: [{ chave: 'a', titulo: 'T', texto: 'x', usar: true, laudo: false, historico: true }] };
    expect(selosDoExame({ revisao: pendente, liberadoInteiro: false }).map((s) => s.id)).toEqual(['historico_pendente']);
  });

  it('com revisão e nada para laudo nem histórico: só no registro (mesmo se liberado antes)', () => {
    expect(selosDoExame({ revisao: { v: 1, linhas: [{ chave: 'a', titulo: 'T', texto: 'x', usar: false, laudo: true, historico: true }] }, liberadoInteiro: true }).map((s) => s.id)).toEqual(['so_registro']);
    expect(selosDoExame({ revisao: {}, liberadoInteiro: true }).map((s) => s.id)).toEqual(['so_registro']);
  });
});

describe('Itens da lista', () => {
  const exame = (extra: Partial<ExamePresencialDoHub> = {}): ExamePresencialDoHub => ({
    id: 'e1', tipo: 'bioimpedancia', data_exame: '2026-12-02', created_at: '2026-12-02T13:00:00Z',
    dados: { peso_kg: 68.2, gordura_pct: 31.4 }, resumo: 'Bioimpedância: peso 68.2 kg', visivel_paciente: false, revisao: null, ...extra,
  });

  it('exame presencial: título, categoria, resumo curto e selo', () => {
    const i = itemDoExame(exame());
    expect(i).toMatchObject({ chave: 'exame:e1', origem: 'exame', categoria: 'bioimpedancia', titulo: 'Bioimpedância', data: '2026-12-02', aguardando: true, autorId: null });
    expect(itemDoExame(exame({ terapeuta_id: 'prof-1' })).autorId).toBe('prof-1');
    expect(i.resumo).toContain('Peso 68.2 kg');
  });

  it('pisada e baropodometria ficam na mesma categoria', () => {
    expect(categoriaDoTipo('teste_pisada')).toBe('pisada_e_baropodometria');
    expect(categoriaDoTipo('baropodometria')).toBe('pisada_e_baropodometria');
    expect(categoriaDoTipo('qualquer')).toBe('outro');
  });

  it('análise em vídeo: título sem o prefixo e primeira medida no resumo; aguarda a revisão', () => {
    const i = itemDaNotaDeVideo({
      id: 'n1', titulo: 'Análise angular — marcha por vídeo', created_at: '2026-12-10T12:00:00Z', dados_extras: { metodo: 'video_gesto' },
      descricao: '• Cadência: 108 passos por minuto\nPontos detectados em vídeo.',
    });
    expect(i).toMatchObject({ chave: 'video:n1', categoria: 'video', titulo: 'Análise em vídeo', data: '2026-12-10', aguardando: true });
    expect(i.resumo).toBe('Marcha por vídeo · Cadência: 108 passos por minuto');
  });

  it('avaliação postural: a revisão por região continua sendo a dela', () => {
    const base: Avaliacao = { id: 's1', quando: '2026-12-21T12:00:00.000Z', sessao: null, laudo: null };
    expect(selosDaAvaliacaoPostural(base).map((s) => s.id)).toEqual(['sem_laudo']);
    const emRevisao: Avaliacao = { ...base, laudo: { id: 'l1', criadaEm: '2026-12-21T13:00:00Z', dados: { esquema: 1, sessao_id: 's1', revisao: {}, liberado: null } } };
    expect(selosDaAvaliacaoPostural(emRevisao).map((s) => s.id)).toEqual(['aguardando']);
    const liberado: Avaliacao = { ...base, laudo: { id: 'l1', criadaEm: '2026-12-21T13:00:00Z', dados: {
      esquema: 1, sessao_id: 's1', liberado: { liberadoEm: '2026-12-22T10:00:00Z', itens: [] },
      revisao: { ombros: { estado: 'confirmado', mostrarCliente: true, naAvaliacao: { avaliacaoId: 'av1', em: '2026-12-22T10:00:00Z' } } },
    } } };
    expect(selosDaAvaliacaoPostural(liberado).map((s) => s.id)).toEqual(['laudo', 'historico']);
    expect(itemDaAvaliacaoPostural(emRevisao)).toMatchObject({ chave: 'postural:s1', categoria: 'biofotogrametria', aguardando: true, data: '2026-12-21' });
  });

  it('ordena do mais recente ao mais antigo, e no mesmo dia pelo último registrado', () => {
    const a = itemDoExame(exame({ id: 'a', data_exame: '2026-12-01', created_at: '2026-12-01T10:00:00Z' }));
    const b = itemDoExame(exame({ id: 'b', data_exame: '2026-12-05', created_at: '2026-12-05T10:00:00Z' }));
    const c = itemDoExame(exame({ id: 'c', data_exame: '2026-12-05', created_at: '2026-12-05T15:00:00Z' }));
    expect(ordenarItens([a, b, c]).map((i) => i.id)).toEqual(['c', 'b', 'a']);
  });

  it('filtros: Todos, Aguardando (com a contagem) e só os tipos que existem', () => {
    const itens = [
      itemDoExame(exame({ id: 'a' })),
      itemDoExame(exame({ id: 'b', tipo: 'dinamometria', visivel_paciente: true })),
      itemDoExame(exame({ id: 'c', tipo: 'teste_pisada', dados: { tipo_arco: 'normal' } })),
    ];
    expect(filtrosDoHub(itens)).toEqual([
      { id: 'todos', rotulo: 'Todos', quantos: 3 },
      { id: 'aguardando', rotulo: 'Aguardando revisão', quantos: 2 },
      { id: 'dinamometria', rotulo: 'Dinamometria', quantos: 1 },
      { id: 'bioimpedancia', rotulo: 'Bioimpedância', quantos: 1 },
      { id: 'pisada_e_baropodometria', rotulo: 'Pisada e baropodometria', quantos: 1 },
    ]);
    expect(filtrarItens(itens, 'aguardando').map((i) => i.id)).toEqual(['a', 'c']);
    expect(filtrarItens(itens, 'dinamometria').map((i) => i.id)).toEqual(['b']);
    expect(filtrarItens(itens, 'todos')).toHaveLength(3);
  });

  it('sem nenhum aguardando, o filtro de aguardando nem aparece', () => {
    expect(filtrosDoHub([itemDoExame(exame({ visivel_paciente: true }))]).map((f) => f.id)).toEqual(['todos', 'bioimpedancia']);
  });
});

describe('Adicionar exame', () => {
  it('abre a ferramenta certa com o cliente já escolhido', () => {
    const rota = (id: string) => {
      const d = OPCOES_DE_EXAME.find((o) => o.id === id)?.destino;
      return d?.tipo === 'rota' ? d.caminho('p 1') : null;
    };
    expect(rota('biofotogrametria')).toBe('/analise-angular?paciente=p%201');
    expect(rota('video')).toBe('/analise-angular?paciente=p%201&modo=marcha');
    expect(rota('dinamometria')).toBe('/pacientes/p%201/dinamometria');
    expect(rota('eletromiografia')).toBe('/eletromiografia?paciente=p%201');
  });

  it('bioimpedância e pisada abrem o formulário da própria tela', () => {
    expect(OPCOES_DE_EXAME.find((o) => o.id === 'bioimpedancia')?.destino).toEqual({ tipo: 'formulario', exames: ['bioimpedancia'] });
    expect(OPCOES_DE_EXAME.find((o) => o.id === 'pisada')?.destino).toEqual({ tipo: 'formulario', exames: ['teste_pisada', 'baropodometria'] });
  });

  it('seis opções, sem radiografia nem outro exame (etapa 2)', () => {
    expect(OPCOES_DE_EXAME.map((o) => o.id)).toEqual(['biofotogrametria', 'video', 'dinamometria', 'eletromiografia', 'bioimpedancia', 'pisada']);
  });
});

describe('O que o cliente vê dos exames revisados (espelho da função do banco)', () => {
  const revisao = {
    v: 1, por: 'p1', em: '2026-12-20T10:00:00Z',
    linhas: [
      { chave: 'a', titulo: 'Extensão do joelho', texto: ' Direito 28,4 kgf ', original: 'x', usar: true, laudo: true, historico: false, levadoEm: null },
      { chave: 'b', titulo: 'Observações', texto: 'SEGREDO-OBS', original: 'x', usar: false, laudo: true, historico: true, levadoEm: null },
      { chave: 'c', titulo: 'Só histórico', texto: 'SEGREDO-HIST', original: 'x', usar: true, laudo: false, historico: true, levadoEm: null },
      { chave: 'd', titulo: 'Vazia', texto: '   ', original: 'x', usar: true, laudo: true, historico: true, levadoEm: null },
    ],
  };
  const exame = (extra: Partial<ExamePresencialDoHub> = {}): ExamePresencialDoHub => ({
    id: 'e1', tipo: 'dinamometria', data_exame: '2026-12-14', created_at: '2026-12-14T13:00:00Z', dados: {}, resumo: 'resumo interno', visivel_paciente: false, revisao, ...extra,
  });
  const video = (extra: Partial<NotaDeVideoDoHub> = {}): NotaDeVideoDoHub => ({
    id: 'n1', titulo: 'Análise angular — Marcha', descricao: '• Cadência: 108 passos por minuto', created_at: '2026-12-20T15:00:00Z',
    dados_extras: { metodo: 'video_gesto', revisao }, ...extra,
  });

  it('só as linhas usadas e levadas ao laudo, com o texto aparado', () => {
    const [x] = examesLiberadosDoCliente([exame()], []);
    expect(x).toMatchObject({ chave: 'exame:e1', origem: 'exame', tipo: 'dinamometria', titulo: 'Dinamometria', data: '2026-12-14' });
    expect(x.linhas).toEqual([{ titulo: 'Extensão do joelho', texto: 'Direito 28,4 kgf' }]);
    expect(JSON.stringify(x)).not.toMatch(/SEGREDO|resumo interno/);
  });

  it('exame sem revisão não entra, mesmo liberado inteiro: ele chega ao cliente pelo caminho antigo', () => {
    expect(examesLiberadosDoCliente([exame({ revisao: null, visivel_paciente: true })], [])).toEqual([]);
  });

  it('exame revisado sem nenhuma linha para o laudo não entra', () => {
    const soHistorico = { ...revisao, linhas: revisao.linhas.map((l) => ({ ...l, laudo: false })) };
    expect(examesLiberadosDoCliente([exame({ revisao: soHistorico })], [])).toEqual([]);
  });

  it('um "usar" ou "laudo" que não seja exatamente true não libera', () => {
    const torta = { ...revisao, linhas: [{ ...revisao.linhas[0], usar: 'true', laudo: 1 }] };
    expect(examesLiberadosDoCliente([exame({ revisao: torta })], [])).toEqual([]);
  });

  it('vídeo: a revisão fica em dados_extras.revisao e o nome é "Análise em vídeo"', () => {
    const [x] = examesLiberadosDoCliente([], [video()]);
    expect(x).toMatchObject({ chave: 'nota:n1', origem: 'nota', tipo: 'video', titulo: 'Análise em vídeo', data: '2026-12-20' });
    expect(examesLiberadosDoCliente([], [video({ dados_extras: { metodo: 'video_gesto' } })])).toEqual([]);
  });

  it('do mais recente ao mais antigo', () => {
    const itens = examesLiberadosDoCliente(
      [exame({ id: 'e1', data_exame: '2026-11-18' }), exame({ id: 'e2', data_exame: '2026-12-14' })],
      [video()],
    );
    expect(itens.map((i) => i.chave)).toEqual(['nota:n1', 'exame:e2', 'exame:e1']);
  });

  it('o espelho e o que o banco devolve dão o mesmo resultado', () => {
    const doBanco = exameLiberadoDaLinhaDoBanco({
      origem: 'exame', id: 'e1', paciente_id: 'p1', tipo: 'dinamometria', data_exame: '2026-12-14',
      linhas: [{ titulo: 'Extensão do joelho', texto: 'Direito 28,4 kgf' }],
    });
    expect(doBanco).toEqual(examesLiberadosDoCliente([exame()], [])[0]);
  });

  it('lê a linha do banco: descarta o torto e as linhas sem texto', () => {
    expect(exameLiberadoDaLinhaDoBanco(null)).toBeNull();
    expect(exameLiberadoDaLinhaDoBanco({ id: 1, tipo: 'dinamometria', linhas: [] })).toBeNull();
    expect(exameLiberadoDaLinhaDoBanco({ id: 'e1', tipo: 'dinamometria', data_exame: '2026-12-14', linhas: [{ titulo: 'A', texto: '  ' }, 'solta', null] })).toBeNull();
    const ok = exameLiberadoDaLinhaDoBanco({ origem: 'nota', id: 'n1', tipo: 'video', data_exame: '2026-12-20', linhas: [{ titulo: 1, texto: ' 108 passos ' }] });
    expect(ok).toMatchObject({ origem: 'nota', titulo: 'Análise em vídeo', data: '2026-12-20', linhas: [{ titulo: '', texto: '108 passos' }] });
  });

  it('nome do exame para o cliente e a frase da contagem', () => {
    expect(tituloDoExameParaOCliente('bioimpedancia')).toBe('Bioimpedância');
    expect(tituloDoExameParaOCliente('video')).toBe('Análise em vídeo');
    expect(tituloDoExameParaOCliente('inexistente')).toBe('Exame');
    expect(frasesDosResultados(1)).toBe('1 resultado confirmado pelo seu profissional');
    expect(frasesDosResultados(2)).toBe('2 resultados confirmados pelo seu profissional');
  });
});

describe('Linhas já com a decisão salva', () => {
  it('exame: a decisão salva vale e a linha nova do exame entra desligada ou ligada pelo padrão', () => {
    const e: ExamePresencialDoHub = {
      id: 'e1', tipo: 'bioimpedancia', data_exame: '2026-12-02', created_at: '2026-12-02T13:00:00Z',
      dados: { peso_kg: 68.2, gordura_pct: 31.4 }, resumo: null, visivel_paciente: false,
      revisao: { v: 1, por: 'p', em: '2026-12-03T10:00:00Z', linhas: [{ chave: 'grupo:composicao', titulo: 'Composição', texto: 'peso 68 kg', original: 'peso 68 kg', usar: false, laudo: true, historico: true, levadoEm: null }] },
    };
    const linhas = linhasEmRevisaoDoExame(e);
    expect(linhas.length).toBeGreaterThan(0);
    const salva = linhas.find((l) => l.chave === 'grupo:composicao');
    if (salva) expect(salva).toMatchObject({ usar: false, texto: 'peso 68 kg' });
    expect(linhasEmRevisaoDoExame({ ...e, revisao: null }).every((l) => l.levadoEm === null && !l.ausente)).toBe(true);
  });

  it('vídeo: sem revisão salva, todas as linhas começam desligadas', () => {
    const n: NotaDeVideoDoHub = { id: 'n1', titulo: null, descricao: '• Cadência: 108 passos por minuto\n• Passo direito: 0,62 m', created_at: '2026-12-20T15:00:00Z', dados_extras: { metodo: 'video_gesto' } };
    const linhas = linhasEmRevisaoDaNotaDeVideo(n);
    expect(linhas.length).toBe(2);
    expect(linhas.every((l) => !l.usar)).toBe(true);
  });
});
