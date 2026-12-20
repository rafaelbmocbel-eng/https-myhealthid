import { describe, expect, it } from 'vitest';
import {
  ASSUNTOS, AREAS_PROFISSIONAIS, LIMITE_PARA_VOCE, areaDoPerfil, cobertura, dataCurta, itensDaEquipe, ordenar, paraVoce,
  porAssunto, resumir, visiveisPara,
} from '@/lib/equipe/visaoIntegrada';
import type { ContextoDaEquipe, FontesDaEquipe, ItemDaEquipe } from '@/lib/equipe/visaoIntegrada';

const EU = 'u-fisio';
const COLEGA_MEDICO = 'u-medico';
const COLEGA_NUTRI = 'u-nutri';

const ctx: ContextoDaEquipe = {
  visualizadorId: EU,
  perfilDosAutores: { [EU]: 'fisioterapeuta', [COLEGA_MEDICO]: 'medico', [COLEGA_NUTRI]: 'nutricionista' },
};

const um = (fontes: FontesDaEquipe, contexto = ctx): ItemDaEquipe[] => itensDaEquipe(fontes, contexto);

function item(parcial: Partial<ItemDaEquipe>): ItemDaEquipe {
  return {
    id: 'x:1', fonte: 'notas', tipo: 'avaliacao', area: 'fisioterapia', assunto: 'dor_funcao', titulo: 'T', texto: 't',
    data: '2026-12-01', autorId: EU, liberado: true, ...parcial,
  };
}

describe('areaDoPerfil', () => {
  it('liga cada profissão à sua área e põe terapia ocupacional na reabilitação', () => {
    expect(areaDoPerfil('fisioterapeuta')).toBe('fisioterapia');
    expect(areaDoPerfil('terapeuta_ocupacional')).toBe('fisioterapia');
    expect(areaDoPerfil('nutricionista')).toBe('nutricao');
    expect(areaDoPerfil('medico')).toBe('medicina');
    expect(areaDoPerfil('dentista')).toBe('odontologia');
    expect(areaDoPerfil('psicologo')).toBe('psicologia');
    expect(areaDoPerfil('educador_fisico')).toBe('educacao_fisica');
  });
  it('não inventa área para valor desconhecido ou de protótipo', () => {
    expect(areaDoPerfil('toString')).toBeNull();
    expect(areaDoPerfil('recepcao')).toBeNull();
    expect(areaDoPerfil(null)).toBeNull();
    expect(areaDoPerfil(42)).toBeNull();
  });
});

describe('itensDaEquipe — cada fonte vira um item legível', () => {
  it('avaliação por voz: queixa + severidade, área pelo perfil gravado na avaliação', () => {
    const [i] = um({ avaliacoesVoz: [{ id: 'a1', terapeuta_id: EU, queixa_principal: 'Dor no joelho direito', classificacao_severidade: 'Moderado', perfil_profissional: 'fisioterapeuta', created_at: '2026-12-10T12:00:00Z' }] });
    expect(i).toMatchObject({ id: 'avaliacoesVoz:a1', area: 'fisioterapia', assunto: 'dor_funcao', tipo: 'avaliacao', liberado: true, autorId: EU });
    expect(i.texto).toBe('Dor no joelho direito · Severidade: Moderado');
  });
  it('avaliação sem queixa não fica em branco', () => {
    const [i] = um({ avaliacoesVoz: [{ id: 'a1', terapeuta_id: EU, queixa_principal: '  ', created_at: '2026-12-10T12:00:00Z' }] });
    expect(i.texto).toBe('Avaliação registrada');
  });
  it('linha sem id, nula ou de tipo errado é ignorada e não derruba a leitura', () => {
    const itens = um({
      avaliacoesVoz: [{ queixa_principal: 'sem id' }, null as never, 'texto' as never, { id: 'ok', terapeuta_id: EU }],
    });
    expect(itens.map((x) => x.id)).toEqual(['avaliacoesVoz:ok']);
  });
  it('notas: só avaliação profissional e análise angular; a avaliação presencial (cópia da voz) fica de fora', () => {
    const itens = um({
      notas: [
        { id: 'n1', tipo: 'avaliacao_presencial', titulo: 'Avaliação Presencial — 17/12/2026', descricao: 'longo', terapeuta_id: EU, created_at: '2026-12-17T10:00:00Z' },
        { id: 'n2', tipo: 'avaliacao_voz', titulo: 'x', descricao: 'y', terapeuta_id: EU, created_at: '2026-12-17T10:00:00Z' },
        { id: 'n3', tipo: 'evolucao', titulo: 'x', descricao: 'y', terapeuta_id: EU, created_at: '2026-12-17T10:00:00Z' },
        { id: 'n4', tipo: 'avaliacao_profissional', titulo: 'Avaliação Identidade — Fulano de Tal', descricao: '**Score** 7,2', terapeuta_id: EU, created_at: '2026-12-16T10:00:00Z' },
        { id: 'n5', tipo: 'analise_angular', titulo: 'Análise', descricao: 'Ombro direito mais baixo', terapeuta_id: EU, created_at: '2026-12-15T10:00:00Z' },
      ],
    });
    expect(itens.map((x) => x.id)).toEqual(['notas:n4', 'notas:n5']);
    expect(itens[0].titulo).toBe('Avaliação Identidade');
    expect(itens[0].texto).toBe('Score 7,2');
    expect(itens[1].titulo).toBe('Análise angular (biofotogrametria)');
  });
  it('plano alimentar e de treino: só aprovado é liberado', () => {
    const itens = um({
      planosAlimentares: [
        { id: 'p1', terapeuta_id: COLEGA_NUTRI, titulo: 'Plano A', objetivo: 'Emagrecer', calorias_alvo: 1800.4, aprovado: true, created_at: '2026-12-01T00:00:00Z' },
        { id: 'p2', terapeuta_id: COLEGA_NUTRI, titulo: 'Plano B', aprovado: false, created_at: '2026-12-02T00:00:00Z' },
      ],
      planosTreino: [{ id: 't1', terapeuta_id: 'x', titulo: 'Treino', objetivo: 'saude', nivel: 'iniciante', frequencia_semanal: 3, restricoes: 'Evitar impacto', aprovado: false, created_at: '2026-12-03T00:00:00Z' }],
    });
    const por = Object.fromEntries(itens.map((x) => [x.id, x]));
    expect(por['planosAlimentares:p1']).toMatchObject({ area: 'nutricao', assunto: 'alimentacao', liberado: true });
    expect(por['planosAlimentares:p1'].texto).toBe('Emagrecer · 1800 kcal por dia');
    expect(por['planosAlimentares:p2'].liberado).toBe(false);
    expect(por['planosTreino:t1']).toMatchObject({ area: 'educacao_fisica', liberado: false });
    expect(por['planosTreino:t1'].texto).toBe('saude · Nível iniciante · 3x por semana · Cuidados: Evitar impacto');
  });
  it('diretriz: usa a área gravada e só conta como liberada se foi enviada ao portal', () => {
    const itens = um({
      diretrizes: [
        { id: 'd1', terapeuta_id: COLEGA_MEDICO, area: 'medicina', titulo: 'Diretriz médica', objetivo: 'Controle pressórico', enviada_portal: true, updated_at: '2026-12-05T10:00:00Z' },
        { id: 'd2', terapeuta_id: COLEGA_MEDICO, area: 'psicologia', titulo: 'Rascunho psi', enviada_portal: false, updated_at: '2026-12-06T10:00:00Z' },
        { id: 'd3', terapeuta_id: COLEGA_MEDICO, area: 'outra', titulo: 'Área estranha', enviada_portal: true, updated_at: '2026-12-04T10:00:00Z' },
      ],
    });
    const por = Object.fromEntries(itens.map((x) => [x.id, x]));
    expect(por['diretrizes:d1']).toMatchObject({ area: 'medicina', liberado: true, texto: 'Controle pressórico' });
    expect(por['diretrizes:d2']).toMatchObject({ area: 'psicologia', assunto: 'mente', liberado: false });
    expect(por['diretrizes:d3'].area).toBe('medicina');
  });
  it('bioimpedância e antropometria: números em português, e sem número não vira item', () => {
    const itens = um({
      composicao: [
        { id: 'c1', terapeuta_id: COLEGA_NUTRI, date: '2026-12-02', weight_kg: 72.46, body_fat_pct: '24,5', muscle_mass_kg: 30, visceral_fat: 8, source: 'bioimpedancia' },
        { id: 'c2', terapeuta_id: COLEGA_NUTRI, date: '2026-12-03', notes: 'sem números' },
      ],
      antropometria: [{ id: 'm1', terapeuta_id: COLEGA_NUTRI, data_medicao: '2026-12-04', peso_kg: 71, imc: 24.2, cintura_cm: 82 }],
    });
    expect(itens.map((x) => x.id)).toEqual(['antropometria:m1', 'composicao:c1']);
    const bio = itens.find((x) => x.id === 'composicao:c1')!;
    expect(bio.titulo).toBe('Bioimpedância');
    expect(bio.texto).toBe('Peso 72,5 kg · Gordura 24,5% · Massa muscular 30 kg · Gordura visceral 8');
    expect(bio).toMatchObject({ assunto: 'corpo', data: '2026-12-02', area: 'nutricao' });
    expect(itens.find((x) => x.id === 'antropometria:m1')!.texto).toBe('Peso 71 kg · IMC 24,2 · Cintura 82 cm');
  });
  it('sinais vitais viram uma linha só e ficam em saúde geral', () => {
    const [i] = um({ sinaisVitais: [{ id: 's1', terapeuta_id: COLEGA_MEDICO, medido_em: '2026-12-07T09:00:00Z', pa_sistolica: 130, pa_diastolica: 85, fc: 72, spo2: 98, glicemia: 101 }] });
    expect(i.texto).toBe('PA 130/85 · FC 72 bpm · SpO2 98% · Glicemia 101 mg/dL');
    expect(i).toMatchObject({ area: 'medicina', assunto: 'saude_geral', tipo: 'sinais' });
  });
  it('diagnósticos ativos viram um item só; inativos ficam fora; passa de 5 resume', () => {
    const cids = Array.from({ length: 7 }, (_, n) => ({ id: `g${n}`, terapeuta_id: COLEGA_MEDICO, cid_codigo: `A0${n}`, cid_descricao: `Doença ${n}`, ativo: true, data_diagnostico: `2026-11-0${n + 1}` }));
    const [i, ...resto] = um({ diagnosticos: [...cids, { id: 'inativo', terapeuta_id: COLEGA_MEDICO, cid_codigo: 'Z99', cid_descricao: 'Antigo', ativo: false }] });
    expect(resto).toEqual([]);
    expect(i).toMatchObject({ id: 'diagnosticos:ativos', titulo: 'Diagnósticos', area: 'medicina', data: '2026-11-07', liberado: true });
    expect(i.texto).toBe('A00 — Doença 0; A01 — Doença 1; A02 — Doença 2; A03 — Doença 3; A04 — Doença 4 e mais 2');
    expect(um({ diagnosticos: [{ id: 'g', cid_codigo: 'I10', cid_descricao: 'Hipertensão', ativo: true }] })[0].titulo).toBe('Diagnóstico');
    expect(um({ diagnosticos: [{ id: 'g', ativo: false, cid_codigo: 'I10' }] })).toEqual([]);
  });
  it('prescrição lista os medicamentos; exame importado só entra depois de processado', () => {
    const itens = um({
      prescricoes: [{ id: 'r1', terapeuta_id: COLEGA_MEDICO, data_emissao: '2026-12-08', itens: [{ nome: 'Losartana' }, { nome: 'AAS' }, 'lixo', { posologia: 'sem nome' }] }],
      examesImportados: [
        { id: 'e1', terapeuta_id: COLEGA_MEDICO, status: 'processado', tipo: 'hemograma_completo', data_exame: '2026-12-01' },
        { id: 'e2', terapeuta_id: COLEGA_MEDICO, status: 'pendente', tipo: 'hemograma' },
      ],
    });
    expect(itens.find((x) => x.fonte === 'prescricoes')!.texto).toBe('Medicamentos: Losartana, AAS');
    expect(itens.filter((x) => x.fonte === 'examesImportados').map((x) => x.id)).toEqual(['examesImportados:e1']);
    expect(itens.find((x) => x.id === 'examesImportados:e1')!.texto).toBe('Hemograma completo');
  });
  it('escala de psicologia, questionário e teste funcional', () => {
    const itens = um({
      escalas: [{ id: 'es1', terapeuta_id: 'x', tipo_escala: 'phq9', pontuacao_total: 12, classificacao: 'Moderada', data_aplicacao: '2026-12-02' }],
      questionarios: [
        { id: 'q1', terapeuta_id: EU, instrumento: 'isi', escore: 14, classificacao: 'Insônia moderada', created_at: '2026-12-03T10:00:00Z' },
        { id: 'q2', terapeuta_id: EU, instrumento: 'phq4', escore: 5, created_at: '2026-12-03T10:00:00Z' },
        { id: 'q3', terapeuta_id: EU, instrumento: 'psfs', escore: 6, created_at: '2026-12-03T10:00:00Z' },
        { id: 'q4', terapeuta_id: EU, instrumento: 'parq', created_at: '2026-12-03T10:00:00Z' },
        { id: 'q5', terapeuta_id: EU, instrumento: '', created_at: '2026-12-03T10:00:00Z' },
      ],
      testes: [{ id: 't1', terapeuta_id: EU, tipo_teste: 'sentar_levantar', resultado: '12', unidade: 'repetições', classificacao: 'Abaixo do esperado', data_teste: '2026-12-04' }],
    });
    const por = Object.fromEntries(itens.map((x) => [x.id, x]));
    expect(por['escalas:es1']).toMatchObject({ titulo: 'PHQ9', texto: '12 pontos · Moderada', area: 'psicologia', assunto: 'mente' });
    expect(por['questionarios:q1'].assunto).toBe('alimentacao');
    expect(por['questionarios:q2'].assunto).toBe('mente');
    expect(por['questionarios:q3'].assunto).toBe('dor_funcao');
    expect(por['questionarios:q4'].assunto).toBe('saude_geral');
    expect(por['questionarios:q5']).toBeUndefined();
    expect(por['testes:t1']).toMatchObject({ titulo: 'Sentar levantar', texto: '12 repetições · Abaixo do esperado', assunto: 'dor_funcao' });
  });
  it('MyID só entra concluído e é do cliente; anamnese vazia não entra', () => {
    const itens = um({
      myid: [{ id: 'm1', status: 'concluido', updated_at: '2026-12-09T10:00:00Z' }, { id: 'm2', status: 'em_andamento' }],
      anamneseNutricional: [{ id: 'an1', respostas: {}, updated_at: '2026-12-01T00:00:00Z' }, { id: 'an2', terapeuta_id: COLEGA_NUTRI, respostas: { objetivo: 'x' }, updated_at: '2026-12-02T00:00:00Z' }],
    });
    expect(itens.map((x) => [x.id, x.area])).toEqual([['myid:m1', 'cliente'], ['anamneseNutricional:an2', 'nutricao']]);
  });
  it('protocolo: ativo e rascunho entram; encerrado não; rascunho não é liberado', () => {
    const itens = um({
      protocolos: [
        { id: 'p1', terapeuta_id: EU, status: 'ativo', titulo: 'Joelho', objetivo_geral: 'Ganhar força', created_at: '2026-12-01T00:00:00Z' },
        { id: 'p2', terapeuta_id: EU, status: 'rascunho', titulo: 'Ombro', created_at: '2026-12-02T00:00:00Z' },
        { id: 'p3', terapeuta_id: EU, status: 'encerrado', titulo: 'Antigo', created_at: '2026-11-02T00:00:00Z' },
      ],
    });
    expect(itens.map((x) => [x.id, x.liberado])).toEqual([['protocolos:p2', false], ['protocolos:p1', true]]);
  });
  it('sem nenhuma fonte devolve lista vazia', () => {
    expect(um({})).toEqual([]);
  });
});

describe('visiveisPara — rascunho é de quem escreveu', () => {
  const itens = [
    item({ id: 'a', liberado: true, autorId: COLEGA_MEDICO }),
    item({ id: 'b', liberado: false, autorId: COLEGA_MEDICO }),
    item({ id: 'c', liberado: false, autorId: EU }),
    item({ id: 'd', liberado: false, autorId: null }),
  ];
  it('mostra o liberado de todos e só os meus rascunhos', () => {
    expect(visiveisPara(itens, EU).map((i) => i.id)).toEqual(['a', 'c']);
    expect(visiveisPara(itens, COLEGA_MEDICO).map((i) => i.id)).toEqual(['a', 'b']);
  });
  it('rascunho sem autor não aparece nem para visualizador vazio', () => {
    expect(visiveisPara(itens, '').map((i) => i.id)).toEqual(['a']);
  });
});

describe('ordenar', () => {
  it('mais recente primeiro, sem data por último e id para desempatar', () => {
    const r = ordenar([
      item({ id: 'sem', data: null }),
      item({ id: 'b', data: '2026-12-01' }),
      item({ id: 'a', data: '2026-12-01' }),
      item({ id: 'novo', data: '2026-12-09T10:00:00Z' }),
      item({ id: 'lixo', data: 'não é data' }),
    ]);
    expect(r.map((i) => i.id)).toEqual(['novo', 'a', 'b', 'lixo', 'sem']);
  });
  it('não altera a lista recebida', () => {
    const entrada = [item({ id: 'b', data: '2026-01-01' }), item({ id: 'a', data: '2026-02-01' })];
    ordenar(entrada);
    expect(entrada.map((i) => i.id)).toEqual(['b', 'a']);
  });
});

describe('cobertura — quantas das 6 áreas já registraram algo', () => {
  it('conta por área, com a data mais recente, e ignora o cliente', () => {
    const c = cobertura([
      item({ id: '1', area: 'fisioterapia', data: '2026-12-01' }),
      item({ id: '2', area: 'fisioterapia', data: '2026-12-09' }),
      item({ id: '3', area: 'medicina', data: '2026-11-20' }),
      item({ id: '4', area: 'cliente', data: '2026-12-10' }),
    ]);
    expect(c.areas.map((a) => a.area)).toEqual([...AREAS_PROFISSIONAIS]);
    expect(c.comRegistro).toBe(2);
    expect(c.areas.find((a) => a.area === 'fisioterapia')).toMatchObject({ quantos: 2, ultimaData: '2026-12-09' });
    expect(c.areas.find((a) => a.area === 'odontologia')).toMatchObject({ quantos: 0, ultimaData: null });
  });
  it('sem itens: 0 de 6', () => {
    expect(cobertura([]).comRegistro).toBe(0);
  });
});

describe('paraVoce — o que as outras áreas registraram e pesa na minha conduta', () => {
  const itens = [
    item({ id: 'f1', fonte: 'avaliacoesVoz', tipo: 'avaliacao', area: 'fisioterapia', autorId: EU, data: '2026-12-10' }),
    item({ id: 'm1', fonte: 'diagnosticos', tipo: 'diagnostico', area: 'medicina', autorId: COLEGA_MEDICO, data: '2026-12-05' }),
    item({ id: 'm2', fonte: 'prescricoes', tipo: 'prescricao', area: 'medicina', autorId: COLEGA_MEDICO, data: '2026-12-04' }),
    item({ id: 'm3', fonte: 'prescricoes', tipo: 'prescricao', area: 'medicina', autorId: COLEGA_MEDICO, data: '2026-11-01' }),
    item({ id: 'n1', fonte: 'composicao', tipo: 'composicao', area: 'nutricao', autorId: COLEGA_NUTRI, data: '2026-12-08' }),
    item({ id: 'n2', fonte: 'planosAlimentares', tipo: 'plano_alimentar', area: 'nutricao', autorId: COLEGA_NUTRI, data: '2026-12-09' }),
    item({ id: 'c1', fonte: 'myid', tipo: 'myid', area: 'cliente', autorId: null, data: '2026-12-11' }),
  ];
  it('fisioterapeuta: pega medicina e composição, não a própria área, não o MyID e não o plano alimentar', () => {
    expect(paraVoce(itens, 'fisioterapeuta', EU).map((i) => i.id)).toEqual(['n1', 'm1', 'm2']);
  });
  it('médico vê a avaliação da fisioterapia, o plano alimentar e a composição, não os próprios registros', () => {
    expect(paraVoce(itens, 'medico', COLEGA_MEDICO).map((i) => i.id)).toEqual(['f1', 'n2', 'n1']);
  });
  it('um por fonte e área: a prescrição mais antiga some', () => {
    expect(paraVoce(itens, 'fisioterapeuta', EU).map((i) => i.id)).not.toContain('m3');
  });
  it('sem profissão conhecida: tudo que não é meu, menos o cliente', () => {
    expect(paraVoce(itens, null, EU).map((i) => i.id)).toEqual(['n2', 'n1', 'm1', 'm2']);
  });
  it('limita a quantidade', () => {
    const combos = [
      ['sinaisVitais', 'sinais'], ['examesImportados', 'exame'], ['composicao', 'composicao'], ['antropometria', 'composicao'],
      ['planosTreino', 'plano_treino'], ['testes', 'teste'], ['escalas', 'escala'], ['diagnosticos', 'diagnostico'], ['prescricoes', 'prescricao'],
    ] as const;
    const muitos = combos.map(([fonte, tipo], n) => item({ id: `x${n}`, fonte, tipo, area: 'medicina', autorId: 'outro', data: `2026-12-${String(n + 1).padStart(2, '0')}` }));
    const r = paraVoce(muitos, 'fisioterapeuta', EU);
    expect(r).toHaveLength(LIMITE_PARA_VOCE);
    expect(r.map((i) => i.id)).toEqual(['x8', 'x7', 'x6', 'x5', 'x4', 'x3']);
  });
  it('terapeuta ocupacional vê o mesmo que fisioterapeuta e não vê a própria área', () => {
    expect(paraVoce(itens, 'terapeuta_ocupacional', EU).map((i) => i.id)).toEqual(['n1', 'm1', 'm2']);
  });
});

describe('porAssunto', () => {
  it('devolve os 5 assuntos na ordem da tela, cada um com os mais recentes primeiro', () => {
    const r = porAssunto([
      item({ id: 'a', assunto: 'mente', data: '2026-12-01' }),
      item({ id: 'b', assunto: 'mente', data: '2026-12-03' }),
      item({ id: 'c', assunto: 'corpo', data: '2026-12-02' }),
    ]);
    expect(r.map((g) => g.assunto)).toEqual([...ASSUNTOS]);
    expect(r.find((g) => g.assunto === 'mente')!.itens.map((i) => i.id)).toEqual(['b', 'a']);
    expect(r.find((g) => g.assunto === 'saude_geral')!.itens).toEqual([]);
  });
});

describe('resumir', () => {
  it('tira marcação e quebras de linha', () => {
    expect(resumir('**Queixa:**\n\n  dor   no  ombro')).toBe('Queixa: dor no ombro');
  });
  it('corta numa palavra inteira e põe reticências', () => {
    const r = resumir('palavra '.repeat(40), 50);
    expect(r.endsWith('…')).toBe(true);
    expect(r.length).toBeLessThanOrEqual(51);
    expect(r).not.toMatch(/palav…$/);
  });
  it('texto curto passa inteiro; valor que não é texto vira vazio', () => {
    expect(resumir('ok')).toBe('ok');
    expect(resumir(null)).toBe('');
    expect(resumir({})).toBe('');
  });
});

describe('dataCurta', () => {
  it('data de calendário não muda com o fuso', () => {
    expect(dataCurta('2026-12-02')).toBe('02/12/2026');
  });
  it('instante vira o dia local; lixo e vazio viram texto vazio', () => {
    expect(dataCurta('2026-12-02T15:00:00Z')).toBe('02/12/2026');
    expect(dataCurta('lixo')).toBe('');
    expect(dataCurta(null)).toBe('');
  });
});
