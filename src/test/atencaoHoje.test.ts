import { describe, expect, it } from 'vitest';
import {
  dispensaAindaVale,
  montarListaDeAtencao,
  separarDispensados,
  type AgendamentoDaLista,
  type AvaliacaoDaLista,
  type EntradaDaLista,
  type SessaoDoControle,
} from '@/lib/atencaoHoje';

// Terça-feira, 22/12/2026, meio-dia em UTC (a data local não muda em nenhum fuso do Brasil).
const AGORA = new Date('2026-12-22T12:00:00Z');
const DIA = 86_400_000;
const atras = (dias: number) => new Date(AGORA.getTime() - dias * DIA).toISOString();
const adiante = (dias: number) => new Date(AGORA.getTime() + dias * DIA).toISOString();

const SINAL_FEBRE = 'Febre inexplicada, calafrios ou suores noturnos frequentes';
const SINAL_FRAQUEZA = 'Fraqueza grave progressiva nas pernas/braços';

function aval(id: string, dias: number, nota: number | null, sinais: string[] = [], paciente = 'p1'): AvaliacaoDaLista {
  return { id, paciente_id: paciente, created_at: atras(dias), myid_score: nota, red_flags: sinais };
}
function ag(id: string, quando: string, status: string, paciente = 'p1'): AgendamentoDaLista {
  return { id, paciente_id: paciente, data_inicio: quando, status };
}
function entrada(parcial: Partial<EntradaDaLista> & { avaliacoes?: AvaliacaoDaLista[] }): EntradaDaLista {
  return {
    pacientes: [{ id: 'p1', nome: 'Marina', sobrenome: 'Duarte' }],
    avaliacoes: [],
    agendamentos: [],
    sessoes: [],
    ...parcial,
  };
}
const tipos = (e: EntradaDaLista) => montarListaDeAtencao(e, AGORA).flatMap(c => c.motivos.map(m => m.tipo));

describe('sinal de alerta', () => {
  it('entra como "Ver hoje" quando o último MyID tem sinal marcado', () => {
    const [c] = montarListaDeAtencao(entrada({ avaliacoes: [aval('a1', 1, 71, [SINAL_FEBRE])] }), AGORA);
    expect(c.prazo).toBe('hoje');
    expect(c.principal.tipo).toBe('alerta');
    expect(c.principal.titulo).toBe('Marcou sinal de alerta no MyID de ontem');
    expect(c.principal.detalhe).toContain(SINAL_FEBRE);
    expect(c.principal.detalhe).toContain('A nota ficou em 71, mas a faixa mostra Moderado por causa do alerta.');
    expect(c.meta).toContain('MyID 71 · Moderado');
    expect(c.meta).toContain('Respondeu há 1 dia');
  });

  it('não repete a frase da faixa quando a nota já é baixa', () => {
    const [c] = montarListaDeAtencao(entrada({ avaliacoes: [aval('a1', 0, 55, [SINAL_FEBRE, SINAL_FRAQUEZA])] }), AGORA);
    expect(c.principal.titulo).toBe('Marcou sinal de alerta no MyID de hoje');
    expect(c.principal.detalhe).toBe(`${SINAL_FEBRE}; ${SINAL_FRAQUEZA}.`);
    expect(c.meta).toContain('Respondeu hoje');
  });

  it('só vale o último MyID: se o mais novo não tem sinal, não entra', () => {
    expect(tipos(entrada({ avaliacoes: [aval('a1', 40, 60, [SINAL_FEBRE]), aval('a2', 5, 66)] }))).toEqual([]);
  });

  it('avaliação sem nota do MyID-100 (formato antigo ou incompleta) não conta', () => {
    expect(tipos(entrada({ avaliacoes: [aval('a1', 2, null, [SINAL_FEBRE])] }))).toEqual([]);
  });

  it('MyID de mais de 120 dias não gera alerta', () => {
    expect(tipos(entrada({ avaliacoes: [aval('a1', 121, 60, [SINAL_FEBRE])] }))).toEqual([]);
    expect(tipos(entrada({ avaliacoes: [aval('a1', 120, 60, [SINAL_FEBRE])] }))).toEqual(['alerta']);
  });

  it('red_flags que não é lista é ignorado sem quebrar', () => {
    const quebrada: AvaliacaoDaLista = { id: 'a1', paciente_id: 'p1', created_at: atras(1), myid_score: 60, red_flags: { x: 1 } };
    expect(tipos(entrada({ avaliacoes: [quebrada] }))).toEqual([]);
  });
});

describe('piorou', () => {
  it('queda de 8 pontos ou mais desde a avaliação anterior', () => {
    const [c] = montarListaDeAtencao(entrada({ avaliacoes: [aval('a1', 33, 62), aval('a2', 0, 47)] }), AGORA);
    expect(c.principal.tipo).toBe('piorou');
    expect(c.prazo).toBe('semana');
    expect(c.principal.detalhe).toBe('A nota caiu de 62 para 47 em 33 dias.');
    expect(c.meta).toEqual(['MyID 47 · Atenção', '−15 pontos']);
  });

  it('queda de 7 pontos ainda é variação normal; 8 já conta', () => {
    expect(tipos(entrada({ avaliacoes: [aval('a1', 30, 62), aval('a2', 0, 55)] }))).toEqual([]);
    expect(tipos(entrada({ avaliacoes: [aval('a1', 30, 62), aval('a2', 0, 54)] }))).toEqual(['piorou']);
  });

  it('melhora não entra', () => {
    expect(tipos(entrada({ avaliacoes: [aval('a1', 30, 47), aval('a2', 0, 62)] }))).toEqual([]);
  });

  it('compara só avaliações com nota: uma sem nota no meio não vira "zero"', () => {
    expect(tipos(entrada({ avaliacoes: [aval('a1', 40, 62), aval('a0', 20, null), aval('a2', 0, 60)] }))).toEqual([]);
  });
});

describe('parou de evoluir', () => {
  it('três avaliações com variação menor que 8 entram como "Acompanhar"', () => {
    const [c] = montarListaDeAtencao(entrada({ avaliacoes: [aval('a1', 74, 54), aval('a2', 40, 57), aval('a3', 0, 55)] }), AGORA);
    expect(c.principal.tipo).toBe('parou');
    expect(c.prazo).toBe('acompanhar');
    expect(c.principal.detalhe).toContain('(54, 57 e 55)');
    expect(c.meta).toContain('3 avaliações em 74 dias');
  });

  it('duas avaliações não bastam', () => {
    expect(tipos(entrada({ avaliacoes: [aval('a1', 40, 57), aval('a2', 0, 55)] }))).toEqual([]);
  });

  it('se uma das variações é real (8 pontos ou mais), não é platô', () => {
    expect(tipos(entrada({ avaliacoes: [aval('a1', 74, 54), aval('a2', 40, 57), aval('a3', 0, 66)] }))).toEqual([]);
  });

  it('platô em nota Excelente é sucesso, não alerta', () => {
    expect(tipos(entrada({ avaliacoes: [aval('a1', 74, 88), aval('a2', 40, 90), aval('a3', 0, 89)] }))).toEqual([]);
  });
});

describe('faltou e não remarcou', () => {
  it('última coisa na agenda foi falta e não há sessão marcada', () => {
    const [c] = montarListaDeAtencao(entrada({
      agendamentos: [ag('s1', atras(12), 'concluido'), ag('s2', atras(4), 'faltou')],
      avaliacoes: [aval('a1', 20, 66)],
    }), AGORA);
    expect(c.principal.tipo).toBe('faltou');
    expect(c.acao).toBe('remarcar');
    expect(c.prazo).toBe('semana');
    expect(c.principal.detalhe).toBe('Faltou em 18/12 (sexta-feira) e não tem nova sessão marcada. A última sessão feita foi há 12 dias.');
    expect(c.meta).toEqual(['Último MyID 66 · Moderado', 'Sem sessão marcada']);
  });

  it('sessão marcada para o futuro tira o cliente da lista', () => {
    expect(tipos(entrada({ agendamentos: [ag('s2', atras(4), 'faltou'), ag('s3', adiante(3), 'confirmado')] }))).toEqual([]);
  });

  it('sessão futura cancelada ou bloqueada não conta como remarcada', () => {
    expect(tipos(entrada({ agendamentos: [ag('s2', atras(4), 'faltou'), ag('s3', adiante(3), 'cancelado')] }))).toEqual(['faltou']);
    expect(tipos(entrada({ agendamentos: [ag('s2', atras(4), 'faltou'), ag('s3', adiante(3), 'bloqueado')] }))).toEqual(['faltou']);
  });

  it('se veio à sessão depois da falta, não entra', () => {
    expect(tipos(entrada({ agendamentos: [ag('s1', atras(10), 'faltou'), ag('s2', atras(3), 'concluido')] }))).toEqual([]);
  });

  it('falta de mais de 60 dias já é outro assunto', () => {
    expect(tipos(entrada({ agendamentos: [ag('s1', atras(61), 'faltou')] }))).toEqual([]);
    expect(tipos(entrada({ agendamentos: [ag('s1', atras(60), 'faltou')] }))).toEqual(['faltou']);
  });

  it('falta registrada só no controle de sessões também conta', () => {
    const sessoes: SessaoDoControle[] = [
      { paciente_id: 'p1', data_sessao: atras(15), status: 'realizada' },
      { paciente_id: 'p1', data_sessao: atras(5), status: 'falta' },
    ];
    expect(tipos(entrada({ sessoes }))).toEqual(['faltou']);
  });
});

describe('sem sessão há muito tempo', () => {
  it('31 dias sem sessão e nada marcado', () => {
    const [c] = montarListaDeAtencao(entrada({ agendamentos: [ag('s1', atras(31), 'concluido')] }), AGORA);
    expect(c.principal.tipo).toBe('sem');
    expect(c.prazo).toBe('acompanhar');
    expect(c.principal.titulo).toBe('Sem sessão há 31 dias');
    expect(c.principal.detalhe).toBe('Tratamento ativo e nenhuma sessão marcada. A última foi em 21/11.');
  });

  it('só entre 30 e 90 dias', () => {
    expect(tipos(entrada({ agendamentos: [ag('s1', atras(29), 'concluido')] }))).toEqual([]);
    expect(tipos(entrada({ agendamentos: [ag('s1', atras(30), 'concluido')] }))).toEqual(['sem']);
    expect(tipos(entrada({ agendamentos: [ag('s1', atras(90), 'concluido')] }))).toEqual(['sem']);
    expect(tipos(entrada({ agendamentos: [ag('s1', atras(91), 'concluido')] }))).toEqual([]);
  });

  it('sessão marcada para o futuro tira da lista', () => {
    expect(tipos(entrada({ agendamentos: [ag('s1', atras(40), 'concluido'), ag('s2', adiante(2), 'pendente')] }))).toEqual([]);
  });

  it('cliente que nunca teve sessão não entra', () => {
    expect(tipos(entrada({}))).toEqual([]);
  });

  it('sessão registrada só no controle de sessões vale como última sessão', () => {
    const sessoes: SessaoDoControle[] = [{ paciente_id: 'p1', data_sessao: atras(45), status: 'realizada' }];
    expect(tipos(entrada({ sessoes }))).toEqual(['sem']);
    const recente: SessaoDoControle[] = [{ paciente_id: 'p1', data_sessao: atras(5), status: 'realizada' }];
    expect(tipos(entrada({ agendamentos: [ag('s1', atras(60), 'concluido')], sessoes: recente }))).toEqual([]);
  });

  it('sessão confirmada que já passou conta como sessão feita', () => {
    expect(tipos(entrada({ agendamentos: [ag('s1', atras(35), 'confirmado')] }))).toEqual(['sem']);
  });
});

describe('vários motivos e ordem da lista', () => {
  it('o cliente aparece uma vez, com o motivo mais urgente no título e os outros em "Também"', () => {
    const lista = montarListaDeAtencao(entrada({
      avaliacoes: [aval('a1', 2, 60, [SINAL_FEBRE])],
      agendamentos: [ag('s1', atras(20), 'concluido'), ag('s2', atras(4), 'faltou')],
    }), AGORA);
    expect(lista).toHaveLength(1);
    expect(lista[0].principal.tipo).toBe('alerta');
    expect(lista[0].motivos.map(m => m.tipo)).toEqual(['alerta', 'faltou']);
    expect(lista[0].acao).toBe('abrir');
    expect(lista[0].meta.some(t => t.startsWith('Também: faltou e não remarcou'))).toBe(true);
  });

  it('"Ver hoje" antes de "Ver esta semana" e "Acompanhar"; dentro do grupo, o mais recente primeiro', () => {
    const e: EntradaDaLista = {
      pacientes: [
        { id: 'p1', nome: 'Paulo', sobrenome: 'Ribeiro' },
        { id: 'p2', nome: 'Joana', sobrenome: 'Ferreira' },
        { id: 'p3', nome: 'Marina', sobrenome: 'Duarte' },
        { id: 'p4', nome: 'Beatriz', sobrenome: 'Lima' },
      ],
      avaliacoes: [aval('a3', 10, 60, [SINAL_FEBRE], 'p3')],
      agendamentos: [
        ag('s1', atras(40), 'concluido', 'p1'),
        ag('s2', atras(4), 'faltou', 'p2'),
        ag('s4', atras(9), 'faltou', 'p4'),
      ],
      sessoes: [],
    };
    expect(montarListaDeAtencao(e, AGORA).map(c => c.nome)).toEqual([
      'Marina Duarte', // hoje
      'Joana Ferreira', // semana, faltou há 4 dias
      'Beatriz Lima', // semana, faltou há 9 dias
      'Paulo Ribeiro', // acompanhar
    ]);
  });

  it('cliente sem motivo não aparece e iniciais saem do nome e do sobrenome', () => {
    const [c] = montarListaDeAtencao(entrada({ avaliacoes: [aval('a1', 1, 60, [SINAL_FEBRE])] }), AGORA);
    expect(c.iniciais).toBe('MD');
    expect(c.nome).toBe('Marina Duarte');
    expect(montarListaDeAtencao(entrada({ avaliacoes: [aval('a1', 1, 80)] }), AGORA)).toEqual([]);
  });
});

describe('"Já vi"', () => {
  const [cliente] = montarListaDeAtencao(entrada({ avaliacoes: [aval('a1', 1, 60, [SINAL_FEBRE])] }), AGORA);
  const valida = { paciente_id: 'p1', motivos: ['alerta:a1'], expira_em: adiante(5) };

  it('esconde enquanto não vence e os motivos são os mesmos', () => {
    expect(dispensaAindaVale(cliente, valida, AGORA)).toBe(true);
  });

  it('volta depois dos 7 dias', () => {
    expect(dispensaAindaVale(cliente, { ...valida, expira_em: atras(1) }, AGORA)).toBe(false);
  });

  it('volta antes se surgir um motivo novo', () => {
    const comMotivoNovo = montarListaDeAtencao(entrada({
      avaliacoes: [aval('a1', 1, 60, [SINAL_FEBRE])],
      agendamentos: [ag('s1', atras(20), 'concluido'), ag('s2', atras(2), 'faltou')],
    }), AGORA)[0];
    expect(dispensaAindaVale(comMotivoNovo, valida, AGORA)).toBe(false);
  });

  it('um novo MyID com alerta é um motivo novo, mesmo com os mesmos sinais', () => {
    const novo = montarListaDeAtencao(entrada({ avaliacoes: [aval('a1', 9, 60, [SINAL_FEBRE]), aval('a9', 0, 58, [SINAL_FEBRE])] }), AGORA)[0];
    expect(dispensaAindaVale(novo, valida, AGORA)).toBe(false);
  });

  it('sem marcação não esconde, e separarDispensados reparte a lista', () => {
    expect(dispensaAindaVale(cliente, undefined, AGORA)).toBe(false);
    expect(separarDispensados([cliente], [valida], AGORA)).toEqual({ visiveis: [], escondidos: [cliente] });
    expect(separarDispensados([cliente], [], AGORA)).toEqual({ visiveis: [cliente], escondidos: [] });
    expect(separarDispensados([cliente], [{ ...valida, paciente_id: 'outro' }], AGORA).visiveis).toEqual([cliente]);
  });
});
