import { describe, expect, it } from 'vitest';
import {
  ASSUNTOS, AREAS_PROFISSIONAIS, LIMITE_PARA_VOCE, areaDoPerfil, areasSugeridas, cobertura, dataCurta, destaquesDeLinhas, itensDaEquipe,
  areaInicial, ordenar, paraVoce, podeDestacar, porAssunto, registroDoItem, registrosDaArea, resumir, visiveisPara,
} from '@/lib/equipe/visaoIntegrada';
import type { ContextoDaEquipe, Destaque, FontesDaEquipe, ItemDaEquipe } from '@/lib/equipe/visaoIntegrada';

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

describe('podeDestacar — só o autor, e só o que já está liberado', () => {
  it('o autor destaca o próprio registro liberado', () => {
    expect(podeDestacar(item({ autorId: EU, liberado: true }), EU)).toBe(true);
  });
  it('colega, rascunho, MyID, registro do cliente e registro sem autor não se destacam', () => {
    expect(podeDestacar(item({ autorId: COLEGA_MEDICO }), EU)).toBe(false);
    expect(podeDestacar(item({ autorId: EU, liberado: false }), EU)).toBe(false);
    expect(podeDestacar(item({ autorId: EU, fonte: 'myid', area: 'cliente' }), EU)).toBe(false);
    expect(podeDestacar(item({ autorId: EU, area: 'cliente' }), EU)).toBe(false);
    expect(podeDestacar(item({ autorId: null }), EU)).toBe(false);
    expect(podeDestacar(item({ autorId: null }), '')).toBe(false);
  });
});

describe('registroDoItem', () => {
  it('separa a fonte do id do registro, na mesma chave que o banco guarda', () => {
    expect(registroDoItem(item({ id: 'sinaisVitais:a9000000-0000-4000-8000-0000000000a1', fonte: 'sinaisVitais' }))).toEqual({ fonte: 'sinaisVitais', registroId: 'a9000000-0000-4000-8000-0000000000a1' });
    expect(registroDoItem(item({ id: 'diagnosticos:ativos', fonte: 'diagnosticos' }))).toEqual({ fonte: 'diagnosticos', registroId: 'ativos' });
  });
});

describe('areasSugeridas — sugestão por regra, nunca a própria área', () => {
  it('avaliação da fisioterapia interessa a todas as outras áreas', () => {
    expect(areasSugeridas(item({ tipo: 'avaliacao', area: 'fisioterapia' }))).toEqual(['nutricao', 'medicina', 'odontologia', 'psicologia', 'educacao_fisica']);
  });
  it('sinais vitais da medicina interessam a quem lida com esforço, corpo e boca', () => {
    expect(areasSugeridas(item({ tipo: 'sinais', area: 'medicina' }))).toEqual(['fisioterapia', 'nutricao', 'odontologia', 'educacao_fisica']);
  });
  it('terapia ocupacional não duplica a área da fisioterapia', () => {
    const r = areasSugeridas(item({ tipo: 'diagnostico', area: 'medicina' }));
    expect(new Set(r).size).toBe(r.length);
    expect(r).not.toContain('medicina');
  });
  it('tipo que ninguém mais costuma querer volta vazio (o autor pode escolher mesmo assim)', () => {
    expect(areasSugeridas(item({ tipo: 'anamnese', area: 'nutricao' }))).toEqual([]);
  });
});

describe('destaquesDeLinhas', () => {
  it('monta o mapa pela mesma chave do item e guarda as áreas na ordem da tela', () => {
    const m = destaquesDeLinhas([
      { fonte: 'sinaisVitais', registro_id: 'r1', areas: ['medicina', 'nutricao'], marcado_por: EU },
      { fonte: 'diagnosticos', registro_id: 'ativos', areas: ['fisioterapia'], marcado_por: COLEGA_MEDICO },
    ]);
    expect(m.get('sinaisVitais:r1')).toEqual({ chave: 'sinaisVitais:r1', areas: ['nutricao', 'medicina'], marcadoPor: EU });
    expect(m.get('diagnosticos:ativos')?.areas).toEqual(['fisioterapia']);
  });
  it('área desconhecida some; sem nenhuma área válida a linha toda some; lixo é ignorado', () => {
    const m = destaquesDeLinhas([
      { fonte: 'testes', registro_id: 'a', areas: ['medicina', 'veterinaria'], marcado_por: EU },
      { fonte: 'testes', registro_id: 'b', areas: ['veterinaria'], marcado_por: EU },
      { fonte: 'testes', registro_id: 'c', areas: 'medicina', marcado_por: EU },
      { fonte: '', registro_id: 'd', areas: ['medicina'] },
      null as never,
      'texto' as never,
    ]);
    expect([...m.keys()]).toEqual(['testes:a']);
    expect(m.get('testes:a')?.areas).toEqual(['medicina']);
  });
});

describe('paraVoce com destaques do autor', () => {
  const marca = (chave: string, areas: Destaque['areas']): [string, Destaque] => [chave, { chave, areas, marcadoPor: COLEGA_MEDICO }];
  const base = [
    item({ id: 'avaliacoesVoz:f1', fonte: 'avaliacoesVoz', tipo: 'avaliacao', area: 'fisioterapia', autorId: EU, data: '2026-12-10' }),
    item({ id: 'antropometria:n1', fonte: 'antropometria', tipo: 'composicao', area: 'nutricao', autorId: COLEGA_NUTRI, data: '2026-12-02' }),
    item({ id: 'planosAlimentares:n2', fonte: 'planosAlimentares', tipo: 'plano_alimentar', area: 'nutricao', autorId: COLEGA_NUTRI, data: '2026-12-09' }),
    item({ id: 'anamneseNutricional:n3', fonte: 'anamneseNutricional', tipo: 'anamnese', area: 'nutricao', autorId: COLEGA_NUTRI, data: '2026-12-01' }),
    item({ id: 'escalas:p1', fonte: 'escalas', tipo: 'escala', area: 'psicologia', autorId: 'u-psi', data: '2026-11-01' }),
  ];
  it('o que o autor destacou para a minha área entra primeiro, mesmo fora da regra da profissão', () => {
    const destaques = new Map([marca('anamneseNutricional:n3', ['fisioterapia'])]);
    const r = paraVoce(base, 'fisioterapeuta', EU, destaques).map((i) => i.id);
    expect(r[0]).toBe('anamneseNutricional:n3');
    expect(r).toContain('antropometria:n1');
    expect(r).not.toContain('planosAlimentares:n2');
  });
  it('destaque para outra área não puxa o item para mim', () => {
    const destaques = new Map([marca('anamneseNutricional:n3', ['medicina'])]);
    expect(paraVoce(base, 'fisioterapeuta', EU, destaques).map((i) => i.id)).not.toContain('anamneseNutricional:n3');
  });
  it('o destaque não repete o item quando a regra também o pegaria', () => {
    const destaques = new Map([marca('antropometria:n1', ['fisioterapia'])]);
    const r = paraVoce(base, 'fisioterapeuta', EU, destaques).map((i) => i.id);
    expect(r.filter((id) => id === 'antropometria:n1')).toHaveLength(1);
  });
  it('registro da minha própria área nunca aparece, nem destacado para mim', () => {
    const destaques = new Map([marca('avaliacoesVoz:f1', ['fisioterapia'])]);
    expect(paraVoce(base, 'fisioterapeuta', EU, destaques).map((i) => i.id)).not.toContain('avaliacoesVoz:f1');
  });
  it('sem profissão conhecida o destaque por área não se aplica', () => {
    const destaques = new Map([marca('anamneseNutricional:n3', ['fisioterapia'])]);
    expect(paraVoce(base, null, EU, destaques).map((i) => i.id)).toEqual(paraVoce(base, null, EU).map((i) => i.id));
  });
  it('muitos destaques respeitam o limite, os mais recentes primeiro', () => {
    const muitos = Array.from({ length: 9 }, (_, n) => item({ id: `testes:t${n}`, fonte: 'testes', tipo: 'anamnese', area: 'medicina', autorId: COLEGA_MEDICO, data: `2026-12-${String(n + 1).padStart(2, '0')}` }));
    const destaques = new Map(muitos.map((i) => marca(i.id, ['fisioterapia'])));
    const r = paraVoce(muitos, 'fisioterapeuta', EU, destaques);
    expect(r).toHaveLength(LIMITE_PARA_VOCE);
    expect(r.map((i) => i.id)).toEqual(['testes:t8', 'testes:t7', 'testes:t6', 'testes:t5', 'testes:t4', 'testes:t3']);
  });
});

describe('registrosDaArea — tudo de uma área, em grupos', () => {
  const todos = [
    item({ id: 'avaliacoesVoz:f2', fonte: 'avaliacoesVoz', tipo: 'avaliacao', area: 'fisioterapia', data: '2026-11-02' }),
    item({ id: 'avaliacoesVoz:f1', fonte: 'avaliacoesVoz', tipo: 'avaliacao', area: 'fisioterapia', data: '2026-12-10' }),
    item({ id: 'testes:f3', fonte: 'testes', tipo: 'teste', area: 'fisioterapia', data: '2026-12-01' }),
    item({ id: 'diretrizes:f4', fonte: 'diretrizes', tipo: 'diretriz', area: 'fisioterapia', data: '2026-12-05' }),
    item({ id: 'sinaisVitais:f5', fonte: 'sinaisVitais', tipo: 'sinais', area: 'fisioterapia', data: '2026-12-07' }),
    item({ id: 'antropometria:n1', fonte: 'antropometria', tipo: 'composicao', area: 'nutricao', data: '2026-12-02' }),
  ];

  it('separa em grupos na ordem fixa da tela e põe o mais recente primeiro dentro de cada um', () => {
    const r = registrosDaArea(todos, 'fisioterapia');
    expect(r.grupos.map((g) => g.grupo)).toEqual(['avaliacoes', 'planos', 'exames', 'saude']);
    expect(r.grupos[0].itens.map((i) => i.id)).toEqual(['avaliacoesVoz:f1', 'avaliacoesVoz:f2']);
  });
  it('conta só os registros da área e diz a data do mais recente', () => {
    const r = registrosDaArea(todos, 'fisioterapia');
    expect(r.total).toBe(5);
    expect(r.ultimaData).toBe('2026-12-10');
    expect(registrosDaArea(todos, 'nutricao').total).toBe(1);
  });
  it('só aparecem os grupos que têm registro', () => {
    expect(registrosDaArea(todos, 'nutricao').grupos.map((g) => g.grupo)).toEqual(['saude']);
  });
  it('área sem registro: zero, sem grupos e sem data', () => {
    expect(registrosDaArea(todos, 'odontologia')).toEqual({ area: 'odontologia', total: 0, ultimaData: null, grupos: [] });
  });
  it('todo registro cai em algum grupo (nenhum se perde)', () => {
    const r = registrosDaArea(todos, 'fisioterapia');
    expect(r.grupos.reduce((s, g) => s + g.itens.length, 0)).toBe(r.total);
  });
});

describe('areaInicial — em qual área a tela "por profissional" abre', () => {
  const com = (quantos: Partial<Record<(typeof AREAS_PROFISSIONAIS)[number], number>>) =>
    AREAS_PROFISSIONAIS.map((area) => ({ area, quantos: quantos[area] ?? 0, ultimaData: null }));

  it('abre na área de quem olha quando ela tem registro', () => {
    expect(areaInicial('nutricionista', com({ fisioterapia: 3, nutricao: 1 }))).toBe('nutricao');
  });
  it('se a minha área está vazia, abre na primeira que tem registro', () => {
    expect(areaInicial('nutricionista', com({ medicina: 2, psicologia: 4 }))).toBe('medicina');
  });
  it('se ninguém registrou nada, abre na minha área mesmo vazia', () => {
    expect(areaInicial('dentista', com({}))).toBe('odontologia');
  });
  it('sem profissão conhecida e sem registro, abre na primeira área da lista', () => {
    expect(areaInicial(null, com({}))).toBe(AREAS_PROFISSIONAIS[0]);
  });
  it('terapeuta ocupacional abre na reabilitação', () => {
    expect(areaInicial('terapeuta_ocupacional', com({ fisioterapia: 1 }))).toBe('fisioterapia');
  });
});
