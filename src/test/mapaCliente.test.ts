import { describe, expect, it } from 'vitest';
import {
  alertasMarcados,
  caminhoProfissionais,
  lerMapaCompartilhado,
  montarMapa,
  montarMapaCompartilhado,
  partesDisponiveis,
  partesDoResumo,
  type EntradaQuestionario,
} from '@/utils/myid/mapaCliente';

// Tudo bem em todas as dimensões: demanda (D, P, I, N) baixa; capacidade alta.
const TUDO_BEM = { D: 1, EFI: 9, P: 1, I: 1, R: 9, C: 9, AF: 9, HID: 9, NUT: 9, ERG: 9, N: 1 };

const q = (instrumento: string, classificacao: string, escore: number | null = null, respostas?: unknown): EntradaQuestionario => ({
  instrumento, classificacao, escore, respostas,
});

function nivelDe(mapa: ReturnType<typeof montarMapa>, eixo: 'corpo' | 'mente' | 'vida') {
  return mapa?.eixos.find((e) => e.id === eixo)?.nivel;
}

describe('montarMapa', () => {
  it('sem as notas do MyID não há mapa', () => {
    expect(montarMapa({ scores: null, alertasMarcados: false, questionarios: [] })).toBeNull();
  });

  it('tudo bem: três eixos verdes e nenhuma categoria indicada', () => {
    const mapa = montarMapa({ scores: TUDO_BEM, alertasMarcados: false, questionarios: [] });
    expect(mapa?.eixos.map((e) => e.nivel)).toEqual(['verde', 'verde', 'verde']);
    expect(mapa?.eixos.map((e) => e.rotuloNivel)).toEqual(['Tudo bem', 'Tudo bem', 'Tudo bem']);
    expect(mapa?.categorias).toEqual([]);
  });

  it('usa os mesmos cortes do funil: demanda 6 ou mais, capacidade 5 ou menos', () => {
    const justoAntes = montarMapa({ scores: { ...TUDO_BEM, D: 5, R: 6 }, alertasMarcados: false, questionarios: [] });
    expect(nivelDe(justoAntes, 'corpo')).toBe('verde');
    const noCorte = montarMapa({ scores: { ...TUDO_BEM, D: 6, P: 6, AF: 5 }, alertasMarcados: false, questionarios: [] });
    expect(nivelDe(noCorte, 'corpo')).toBe('amarelo');
    expect(nivelDe(noCorte, 'mente')).toBe('amarelo');
    expect(nivelDe(noCorte, 'vida')).toBe('amarelo');
  });

  it('gravidade 8 ou mais vira prioridade; capacidade conta ao contrário', () => {
    const mapa = montarMapa({ scores: { ...TUDO_BEM, D: 8, AF: 2 }, alertasMarcados: false, questionarios: [] });
    expect(nivelDe(mapa, 'corpo')).toBe('vermelho');
    expect(mapa?.eixos[0].rotuloNivel).toBe('Prioridade');
    expect(nivelDe(mapa, 'vida')).toBe('vermelho');
  });

  it('agrupa as dimensões por eixo e lista o que pede atenção', () => {
    const mapa = montarMapa({
      scores: { ...TUDO_BEM, D: 7, ERG: 3, C: 4 },
      alertasMarcados: false,
      questionarios: [],
    });
    expect(mapa?.eixos[0].atencao).toEqual(['Dor']);
    expect(mapa?.eixos[2].atencao).toEqual(expect.arrayContaining(['Trabalho, família e dinheiro', 'Postura e ambiente de trabalho']));
  });

  it('o resultado de um questionário pode, sozinho, acender o eixo', () => {
    const mapa = montarMapa({
      scores: TUDO_BEM,
      alertasMarcados: false,
      questionarios: [q('phq4', 'grave', 11), q('isi', 'insonia_moderada', 17), q('ipaq', 'sedentario')],
    });
    expect(nivelDe(mapa, 'mente')).toBe('vermelho');
    expect(nivelDe(mapa, 'corpo')).toBe('amarelo');
    expect(nivelDe(mapa, 'vida')).toBe('amarelo');
  });

  it('vale só o resultado mais recente de cada instrumento', () => {
    const mapa = montarMapa({
      scores: TUDO_BEM,
      alertasMarcados: false,
      questionarios: [q('phq4', 'normal', 1), q('phq4', 'grave', 11)],
    });
    expect(nivelDe(mapa, 'mente')).toBe('verde');
    expect(mapa?.resultados.find((r) => r.id === 'phq4')?.escore).toBe(1);
  });

  it('sinais de alerta do MyID põem o corpo em prioridade e só informam o fato', () => {
    const mapa = montarMapa({ scores: TUDO_BEM, alertasMarcados: true, questionarios: [] });
    expect(nivelDe(mapa, 'corpo')).toBe('vermelho');
    expect(mapa?.eixos[0].atencao[0]).toBe('Sinais de alerta marcados no MyID');
    expect(mapa?.alertasMarcados).toBe(true);
  });

  it('resultados: número "X de Y" só onde há soma com máximo; PAR-Q+, Nórdico e IPAQ só mostram a faixa', () => {
    const mapa = montarMapa({
      scores: TUDO_BEM,
      alertasMarcados: false,
      questionarios: [q('phq4', 'leve', 4), q('parq', 'liberado', 0), q('nmq', 'localizado', 3), q('ipaq', 'ativo', 3000)],
    });
    const por = Object.fromEntries((mapa?.resultados ?? []).map((r) => [r.id, r]));
    expect(por.phq4).toMatchObject({ escore: 4, escoreMax: 12, classificacao: 'Sintomas leves' });
    expect(por.parq.escore).toBeNull();
    expect(por.nmq.escore).toBeNull();
    expect(por.ipaq.escore).toBeNull();
  });

  it('metas vêm do PSFS e ignoram linhas sem nome ou sem nota', () => {
    const mapa = montarMapa({
      scores: TUDO_BEM,
      alertasMarcados: false,
      questionarios: [q('psfs', 'funcao_moderada', 5, {
        atividades: [{ nome: ' subir escadas ', nota: 4 }, { nome: '', nota: 6 }, { nome: 'correr', nota: null }, { nome: 'pegar meu filho', nota: '7' }],
      })],
    });
    expect(mapa?.metas).toEqual([{ nome: 'subir escadas', nota: 4 }, { nome: 'pegar meu filho', nota: 7 }]);
  });

  describe('categorias indicadas', () => {
    it('ordena da mais para a menos grave', () => {
      const mapa = montarMapa({
        scores: { ...TUDO_BEM, D: 6, P: 9, NUT: 4 },
        alertasMarcados: false,
        questionarios: [],
      });
      expect(mapa?.categorias).toEqual(['Psicologia', 'Fisioterapia', 'Nutrição']);
    });

    it('empate segue a ordem Fisioterapia, Psicologia, Nutrição, Educação Física', () => {
      const mapa = montarMapa({
        scores: { ...TUDO_BEM, D: 7, P: 7, NUT: 3, AF: 3 },
        alertasMarcados: false,
        questionarios: [],
      });
      expect(mapa?.categorias).toEqual(['Fisioterapia', 'Psicologia', 'Nutrição', 'Educação Física']);
    });

    it('questionário também indica categoria', () => {
      const mapa = montarMapa({
        scores: TUDO_BEM,
        alertasMarcados: false,
        questionarios: [q('pss10', 'estresse_alto', 30), q('ipaq', 'sedentario')],
      });
      expect(mapa?.categorias).toEqual(['Psicologia', 'Educação Física']);
    });

    it('sono, energia e humor não indicam categoria sozinhos (a orientação é do profissional)', () => {
      const mapa = montarMapa({ scores: { ...TUDO_BEM, R: 2 }, alertasMarcados: false, questionarios: [] });
      expect(nivelDe(mapa, 'corpo')).toBe('vermelho');
      expect(mapa?.categorias).toEqual([]);
    });
  });
});

describe('alertasMarcados', () => {
  it('lê as duas grafias e só aceita true', () => {
    expect(alertasMarcados({ redFlagsDetected: true })).toBe(true);
    expect(alertasMarcados({ red_flags_detected: true })).toBe(true);
    expect(alertasMarcados({ redFlagsDetected: false, red_flags_detected: true })).toBe(false);
    expect(alertasMarcados({ red_flags_detected: 'sim' })).toBe(false);
    expect(alertasMarcados(null)).toBe(false);
  });
});

describe('caminhoProfissionais', () => {
  it('abre a vitrine na categoria indicada e marca a origem', () => {
    expect(caminhoProfissionais('Psicologia')).toBe('/paciente/profissionais?categoria=Psicologia&origem=mapa');
    expect(caminhoProfissionais('Nutrição')).toBe('/paciente/profissionais?categoria=Nutri%C3%A7%C3%A3o&origem=mapa');
    expect(new URLSearchParams(caminhoProfissionais('Educação Física').split('?')[1]).get('categoria')).toBe('Educação Física');
  });
});

describe('compartilhar o mapa com um profissional', () => {
  const mapaCompleto = montarMapa({
    scores: { D: 7, EFI: 9, P: 1, I: 1, R: 9, C: 9, AF: 9, HID: 9, NUT: 9, ERG: 9, N: 1 },
    alertasMarcados: false,
    questionarios: [
      q('phq4', 'normal', 2),
      q('psfs', 'funcao_moderada', 5, { atividades: [{ nome: 'subir escada', nota: 4 }] }),
    ],
  })!;
  const mapaSemQuestionarios = montarMapa({ scores: TUDO_BEM, alertasMarcados: false, questionarios: [] })!;
  const agora = new Date('2026-12-21T12:00:00Z');

  it('só oferece o que existe: sem questionário nem meta, só o mapa', () => {
    expect(partesDisponiveis(mapaSemQuestionarios)).toEqual(['mapa']);
    expect(partesDisponiveis(mapaCompleto)).toEqual(['mapa', 'resultados', 'metas']);
  });

  it('leva só as partes marcadas e nunca respostas uma a uma nem histórico', () => {
    const resumo = montarMapaCompartilhado(mapaCompleto, ['metas'], agora)!;
    expect(Object.keys(resumo).sort()).toEqual(['gerado_em', 'metas']);
    expect(resumo.gerado_em).toBe('2026-12-21T12:00:00.000Z');
    expect(resumo.metas).toEqual([{ nome: 'subir escada', nota: 4 }]);

    const tudo = montarMapaCompartilhado(mapaCompleto, ['mapa', 'resultados', 'metas'], agora)!;
    expect(Object.keys(tudo).sort()).toEqual(['eixos', 'gerado_em', 'metas', 'resultados']);
    expect(JSON.stringify(tudo)).not.toMatch(/respostas|historico/i);
  });

  it('nada marcado, ou parte que não existe, não compartilha nada', () => {
    expect(montarMapaCompartilhado(mapaCompleto, [], agora)).toBeNull();
    expect(montarMapaCompartilhado(mapaSemQuestionarios, ['resultados', 'metas'], agora)).toBeNull();
    expect(Object.keys(montarMapaCompartilhado(mapaSemQuestionarios, ['mapa', 'metas'], agora)!).sort()).toEqual(['eixos', 'gerado_em']);
  });

  it('a cópia não muda se o mapa mudar depois', () => {
    const resumo = montarMapaCompartilhado(mapaCompleto, ['mapa'], agora)!;
    mapaCompleto.eixos[0].atencao.push('algo novo');
    expect(resumo.eixos![0].atencao).not.toContain('algo novo');
    mapaCompleto.eixos[0].atencao.pop();
  });

  it('ler o resumo guardado ignora o que está fora do formato', () => {
    expect(lerMapaCompartilhado(null)).toBeNull();
    expect(lerMapaCompartilhado('texto')).toBeNull();
    expect(lerMapaCompartilhado([])).toBeNull();
    expect(lerMapaCompartilhado({ gerado_em: 'x' })).toBeNull();

    const lido = lerMapaCompartilhado({
      gerado_em: '2026-12-21T12:00:00Z',
      eixos: [
        { id: 'corpo', nivel: 'amarelo', atencao: ['Dor', 7, ''] },
        { id: 'invento', nivel: 'amarelo', atencao: [] },
        { id: 'mente', nivel: 'roxo', atencao: [] },
      ],
      resultados: [{ id: 'phq4', sigla: 'PHQ-4', nome: 'Humor', escore: '2', escoreMax: 12, classificacao: 'Dentro do esperado' }, { sigla: '' }],
      metas: [{ nome: ' subir escada ', nota: 4 }, { nome: '', nota: 1 }, { nome: 'sem nota' }],
    })!;
    expect(lido.eixos).toEqual([{ id: 'corpo', nivel: 'amarelo', titulo: 'Corpo', rotuloNivel: 'Atenção', atencao: ['Dor'] }]);
    expect(lido.resultados).toHaveLength(1);
    expect(lido.resultados![0]).toMatchObject({ sigla: 'PHQ-4', escore: 2, escoreMax: 12 });
    expect(lido.metas).toEqual([{ nome: 'subir escada', nota: 4 }]);
    expect(partesDoResumo(lido)).toEqual(['mapa', 'resultados', 'metas']);
  });

  it('o que o app monta é lido de volta igual (ida e volta pelo banco)', () => {
    const resumo = montarMapaCompartilhado(mapaCompleto, ['mapa', 'resultados', 'metas'], agora)!;
    const volta = lerMapaCompartilhado(JSON.parse(JSON.stringify(resumo)))!;
    expect(volta.eixos).toEqual(resumo.eixos);
    expect(volta.metas).toEqual(resumo.metas);
    expect(volta.resultados).toEqual(resumo.resultados);
  });
});
