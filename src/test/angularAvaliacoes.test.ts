import { describe, expect, it } from 'vitest';
import {
  autoriaDaAvaliacao, fotosDaAvaliacao, juntarAvaliacoes, listaDeNomes, nPosicoes, resumoDaAvaliacao, situacaoDoLaudo, tituloDaAvaliacao,
  type Avaliacao, type ExamePostural,
} from '@/lib/angular/avaliacoes';
import { agruparPorSessao, type NotaDeAnalise } from '@/lib/angular/sessao';

const PREVISTAS = ['frente', 'perfil_d', 'perfil_e', 'costas'];
const EU = 'prof-1';
const OUTRO = 'prof-2';

const nota = (id: string, sessao: string | null, quando: string, vista: 'frente' | 'perfil' | 'costas', autor: string | undefined, extra: Record<string, unknown> = {}, versao = 3): NotaDeAnalise => ({
  id, created_at: quando, ...(autor ? { terapeuta_id: autor } : {}),
  dados_extras: {
    vista, ...(vista === 'perfil' ? { lado_perfil: 'D' } : {}), esquema: sessao ? 2 : 1, metodo: 'marcacao_manual', versao_pontos: versao,
    medidas: [{ id: vista === 'perfil' ? 'cva' : 'ombros', graus: 3, texto: 'Linha dos ombros: 3,0°, lado direito mais alto.' }],
    ...(sessao ? { sessao: { id: sessao, ordem: 1, previstas: PREVISTAS, iniciadaEm: quando } } : {}),
    ...extra,
  },
});

const laudo = (sessao: string, quando: string, extra: Partial<ExamePostural['dados']> = {}, autorId?: string): ExamePostural => ({
  id: `laudo-${sessao}`, criadaEm: quando, ...(autorId ? { autorId } : {}),
  dados: { esquema: 1, sessao_id: sessao, revisao: {}, liberado: null, ...extra },
});

const LIBERADO = { liberadoEm: '2026-12-22T10:00:00Z', itens: [] };

describe('Juntar avaliações (posições + laudo)', () => {
  const sessoes = agruparPorSessao([
    nota('a1', 's1', '2026-10-12T12:00:00.000Z', 'frente', EU),
    nota('a2', 's2', '2026-12-21T12:00:00.000Z', 'frente', EU),
    nota('a3', 's2', '2026-12-21T12:05:00.000Z', 'costas', EU),
  ]);

  it('cada sessão leva o laudo da mesma sessão, da mais recente para a mais antiga', () => {
    const l2 = laudo('s2', '2026-12-21T13:00:00.000Z');
    const lista = juntarAvaliacoes(sessoes, [l2]);
    expect(lista.map((a) => a.id)).toEqual(['s2', 's1']);
    expect(lista[0].laudo).toBe(l2);
    expect(lista[1].laudo).toBeNull();
  });

  it('laudo cuja sessão já não tem notas (apagadas) continua aparecendo, no lugar certo da data', () => {
    const solto = laudo('s9', '2026-11-16T12:00:00.000Z');
    const lista = juntarAvaliacoes(sessoes, [solto]);
    expect(lista.map((a) => a.id)).toEqual(['s2', 's9', 's1']);
    expect(lista[1]).toMatchObject({ sessao: null, laudo: solto, quando: '2026-11-16T12:00:00.000Z' });
  });

  it('sem sessões nem laudos, lista vazia', () => {
    expect(juntarAvaliacoes([], [])).toEqual([]);
  });
});

describe('Resumo e títulos da avaliação', () => {
  const sessoes = agruparPorSessao([
    nota('a1', 's1', '2026-12-21T12:00:00.000Z', 'frente', EU, { foto: 'p1/postural/s1/frente.jpg' }),
    nota('a2', 's1', '2026-12-21T12:05:00.000Z', 'perfil', EU, { foto: 'p1/postural/s1/perfil_d.jpg' }),
    nota('a3', 's1', '2026-12-21T12:09:00.000Z', 'costas', EU),
  ]);
  const completa = juntarAvaliacoes(sessoes, [laudo('s1', '2026-12-21T13:00:00.000Z', { fotos: { costas: 'p1/postural/s1/costas.jpg' } })])[0];

  it('conta posições, nomes, fotos (as das notas e as do laudo, sem repetir) e o estado do laudo', () => {
    expect(resumoDaAvaliacao(completa)).toEqual({
      posicoes: 3, nomes: ['Frente', 'Perfil direito', 'Costas'], fotos: 3, metodoAntigo: false, laudo: 'em_revisao',
    });
    expect(fotosDaAvaliacao(completa)).toEqual({ frente: 'p1/postural/s1/frente.jpg', perfil_d: 'p1/postural/s1/perfil_d.jpg', costas: 'p1/postural/s1/costas.jpg' });
  });

  it('a foto da nota vale mais que a do laudo para a mesma posição', () => {
    const l = laudo('s1', '2026-12-21T13:00:00.000Z', { fotos: { frente: 'antigo/frente.jpg' } });
    const a = juntarAvaliacoes(sessoes, [l])[0];
    expect(fotosDaAvaliacao(a).frente).toBe('p1/postural/s1/frente.jpg');
  });

  it('laudo liberado, sem laudo, e sem nada', () => {
    expect(situacaoDoLaudo(null)).toBe('sem');
    expect(situacaoDoLaudo(laudo('s1', 'x'))).toBe('em_revisao');
    expect(situacaoDoLaudo(laudo('s1', 'x', { liberado: LIBERADO }))).toBe('liberado');
  });

  it('método antigo: ombros marcados com a definição de antes da mudança dos pontos', () => {
    const antigas = agruparPorSessao([nota('b1', 's0', '2026-10-12T12:00:00.000Z', 'frente', EU, {}, 1)]);
    const a = juntarAvaliacoes(antigas, [])[0];
    expect(resumoDaAvaliacao(a)).toMatchObject({ metodoAntigo: true, fotos: 0, laudo: 'sem', posicoes: 1 });
  });

  it('avaliação que só tem o laudo: zero posições, e o título só com a data', () => {
    const so = juntarAvaliacoes([], [laudo('s9', '2026-11-16T12:00:00.000Z')])[0];
    expect(resumoDaAvaliacao(so)).toMatchObject({ posicoes: 0, nomes: [], fotos: 0, laudo: 'em_revisao' });
    expect(tituloDaAvaliacao(so)).toBe('16/11/2026');
  });

  it('título com data e quantidade de posições, e lista de nomes em uma frase', () => {
    expect(tituloDaAvaliacao(completa)).toBe('21/12/2026 · 3 posições');
    expect(nPosicoes(1)).toBe('1 posição');
    expect(nPosicoes(4)).toBe('4 posições');
    expect(listaDeNomes(['Frente', 'Costas', 'Perfil direito', 'Perfil esquerdo'])).toBe('Frente, costas, perfil direito e perfil esquerdo');
    expect(listaDeNomes(['Frente', 'Costas'])).toBe('Frente e costas');
    expect(listaDeNomes(['Frente'])).toBe('Frente');
    expect(listaDeNomes([])).toBe('');
  });
});

describe('Quem fez a avaliação (autoria)', () => {
  const montar = (autores: (string | undefined)[], autorDoLaudo?: string): Avaliacao => {
    const notas = autores.map((a, i) => nota(`n${i}`, 's1', `2026-12-21T12:0${i}:00.000Z`, (['frente', 'perfil', 'costas'] as const)[i], a));
    return juntarAvaliacoes(agruparPorSessao(notas), autorDoLaudo === undefined ? [] : [laudo('s1', '2026-12-21T13:00:00.000Z', {}, autorDoLaudo)])[0];
  };

  it('todas as notas são minhas: "voce"', () => {
    expect(autoriaDaAvaliacao(montar([EU, EU]), EU)).toBe('voce');
    expect(autoriaDaAvaliacao(montar([EU, EU], EU), EU)).toBe('voce');
  });

  it('basta uma nota de outro profissional (posição ou laudo) para a avaliação ser "de outro"', () => {
    expect(autoriaDaAvaliacao(montar([EU, OUTRO]), EU)).toBe('outro');
    expect(autoriaDaAvaliacao(montar([EU, EU], OUTRO), EU)).toBe('outro');
    expect(autoriaDaAvaliacao(montar([OUTRO]), EU)).toBe('outro');
  });

  it('sem a coluna nas notas, ou sem usuário, a autoria é desconhecida e a tela deixa tentar', () => {
    expect(autoriaDaAvaliacao(montar([undefined, undefined]), EU)).toBe('desconhecida');
    expect(autoriaDaAvaliacao(montar([EU]), undefined)).toBe('desconhecida');
  });

  it('autoria parcialmente conhecida usa o que se sabe: todos os conhecidos são meus', () => {
    expect(autoriaDaAvaliacao(montar([EU, undefined]), EU)).toBe('voce');
    expect(autoriaDaAvaliacao(montar([OUTRO, undefined]), EU)).toBe('outro');
  });
});
