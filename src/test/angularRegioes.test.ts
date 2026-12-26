import { describe, expect, it } from 'vitest';
import { MEDIDAS, medidasDaVista } from '@/lib/angular/medidas';
import { agruparPorRegiao, MEDIDAS_COM_REGIAO, ordemAnatomica, ordenarCabecaAosPes, REGIOES, regiaoDaMedida } from '@/lib/angular/regioes';

const postura = MEDIDAS.filter((m) => m.grupo === 'postura');

describe('região de cada medida e ordem da cabeça aos pés', () => {
  it('toda medida de postura tem região, e só as de postura', () => {
    for (const m of postura) expect(regiaoDaMedida(m.id), m.id).not.toBeNull();
    for (const m of MEDIDAS.filter((x) => x.grupo !== 'postura')) expect(regiaoDaMedida(m.id), m.id).toBeNull();
  });

  it('a lista de regiões não cita medida que não existe no catálogo nem repete id', () => {
    const ids = new Set(MEDIDAS.map((m) => m.id));
    for (const id of MEDIDAS_COM_REGIAO) expect(ids.has(id), id).toBe(true);
    expect(new Set(MEDIDAS_COM_REGIAO).size).toBe(MEDIDAS_COM_REGIAO.length);
  });

  it('o catálogo sai na ordem da cabeça aos pés: a região nunca volta atrás', () => {
    const indice = (id: string) => REGIOES.findIndex((r) => r.id === regiaoDaMedida(id)?.id);
    const regioes = postura.map((m) => indice(m.id));
    for (let i = 1; i < regioes.length; i++) expect(regioes[i], `${postura[i - 1].id} → ${postura[i].id}`).toBeGreaterThanOrEqual(regioes[i - 1]);
    expect(postura[0].id).toBe('cabeca');
    expect(postura[postura.length - 1].id).toBe('prumo-perfil');
  });

  it('ferramentas e referências da foto vêm depois de toda a postura, na ordem em que já estavam', () => {
    const resto = MEDIDAS.filter((m) => m.grupo !== 'postura').map((m) => m.id);
    expect(MEDIDAS.slice(postura.length).map((m) => m.id)).toEqual(resto);
    expect(resto).toEqual(['livre', 'compasso', 'compasso-ref', 'reta', 'cobb', 'regua', 'nivel', 'escala', 'altura']);
  });

  it('em cada vista, a lista segue a ordem combinada: cabeça, ombros e braços, tronco, pelve, joelhos, tornozelos', () => {
    const ids = (v: 'frente' | 'costas' | 'perfil') => medidasDaVista(v).filter((m) => m.grupo === 'postura').map((m) => m.id);
    expect(ids('frente')).toEqual([
      'cabeca', 'cabeca-ombros',
      'ombros', 'braco-d', 'braco-e', 'cotovelos', 'carregamento-d', 'carregamento-e', 'punho-d', 'punho-e',
      'tronco',
      'pelve', 'quadris',
      'joelho-d', 'joelho-e', 'angulo-q-d', 'angulo-q-e', 'linha-joelhos',
      'linha-tornozelos',
      'prumo-frente',
    ]);
    expect(ids('costas')).toEqual([
      'cabeca', 'cabeca-ombros',
      'ombros', 'escapulas', 'braco-d', 'braco-e', 'cotovelos', 'punho-d', 'punho-e',
      'tronco',
      'pelve', 'quadris',
      'joelho-d', 'joelho-e', 'linha-joelhos',
      'linha-tornozelos', 'retrope-d', 'retrope-e',
      'prumo-frente',
    ]);
    expect(ids('perfil')).toEqual([
      'cabeca-anterior', 'cva',
      'protracao-ombro', 'braco-d', 'braco-e', 'cotovelo-perfil',
      'tronco-perfil', 'curvas-coluna', 'cifose', 'lordose',
      'pelve-perfil', 'quadril-perfil',
      'joelho', 'perna-vertical',
      'tornozelo-perfil',
      'prumo-perfil',
    ]);
  });

  it('resultado com id composto herda a região e o lugar da medida de origem (a de id mais longo)', () => {
    expect(regiaoDaMedida('ombros-cm')?.nome).toBe('Ombros e braços');
    expect(regiaoDaMedida('cabeca-ombros-angulo-dir')?.nome).toBe('Cabeça e pescoço');
    expect(ordemAnatomica('cabeca-ombros-angulo-dir')).toBe(ordemAnatomica('cabeca-ombros'));
    expect(ordemAnatomica('cabeca-ombros-angulo-dir')).not.toBe(ordemAnatomica('cabeca'));
    expect(regiaoDaMedida('cabeca-anterior-cm')?.nome).toBe('Cabeça e pescoço');
    expect(regiaoDaMedida('curvas-coluna-lordose')?.nome).toBe('Tronco e coluna');
    expect(regiaoDaMedida('prumo-perfil-orelha-graus')?.id).toBe('corpo');
    expect(regiaoDaMedida('prumo-frente-c7-cm')?.id).toBe('corpo');
    expect(regiaoDaMedida('quadril-perfil')?.nome).toBe('Pelve e quadril');
    expect(regiaoDaMedida('perna-vertical')?.nome).toBe('Joelhos');
    expect(regiaoDaMedida('retrope-d')?.nome).toBe('Tornozelos e pés');
    expect(regiaoDaMedida('regua')).toBeNull();
    expect(regiaoDaMedida('id-que-nao-existe')).toBeNull();
  });

  it('ordenarCabecaAosPes é estável e põe o que não tem região no fim, sem mudar a ordem entre eles', () => {
    const entrada = [{ id: 'tornozelo-perfil' }, { id: 'x1' }, { id: 'cabeca' }, { id: 'x2' }, { id: 'joelho' }, { id: 'ombros-cm' }];
    expect(ordenarCabecaAosPes(entrada).map((i) => i.id)).toEqual(['cabeca', 'ombros-cm', 'joelho', 'tornozelo-perfil', 'x1', 'x2']);
    expect(entrada[0].id).toBe('tornozelo-perfil');
  });

  it('agruparPorRegiao junta quem é da mesma região e deixa o que não tem região num último grupo', () => {
    const grupos = agruparPorRegiao([{ id: 'joelho' }, { id: 'cabeca' }, { id: 'perna-vertical' }, { id: 'livre' }, { id: 'cva' }]);
    expect(grupos.map((g) => [g.regiao?.nome ?? null, g.itens.map((i) => i.id)])).toEqual([
      ['Cabeça e pescoço', ['cabeca', 'cva']],
      ['Joelhos', ['joelho', 'perna-vertical']],
      [null, ['livre']],
    ]);
  });
});
