import { afterEach, describe, expect, it, vi } from 'vitest';
import { analisarMovimento } from '../lib/angular/movimento/analisarMovimento';
import { CONF_MINIMA } from '../lib/angular/video/tipos';
import { fmtComSuasCasas } from '../lib/angular/movimento/estatistica';
import { JANELA_SUAVIZACAO_S } from '../lib/angular/movimento/incerteza';
import { chaveDaSerie } from '../lib/angular/movimento/medidasPorRepeticao';
import { pontosDaSerie } from '../lib/angular/movimento/pontosPerdidos';
import {
  achadosAvaliaveis, CATALOGO_ACHADOS, descricaoDaIncerteza, FORMULAS_INCERTEZA, formulaDaIncerteza, GATILHOS, indisponiveisDoProtocolo, medidaDo, PASSADAS_DA_CORRIDA_LATERAL,
  PISO_DO_TEMPO_DA_CORRIDA_MS, PROTOCOLOS, protocoloDo, protocolosDoGesto, TAXA_MINIMA_DO_TEMPO_DE_CONTATO_FPS, tempoDaLimitacaoDeCorrida,
} from '../lib/angular/movimento/protocolos';
import { PASSADA_CORRIDA_S, PASSADA_MARCHA_S } from '../lib/angular/movimento/repeticoes';
import type { ChaveAchado, PassadasDoProtocolo, Protocolo, TipoGatilho } from '../lib/angular/movimento/tipos';
import { termoProibido } from '../lib/angular/movimento/vocabulario';
import { trechoMaximoS } from '../lib/angular/analiseVideo/tempo';
import { AVISO_CORRIDA_SEM_PONTO_DE_CORTE, MODELOS_GESTO, PASSADAS_A_GRAVAR_POR_PE_NA_CORRIDA, TAXA_A_GRAVAR_NA_CORRIDA_FPS } from '../lib/angular/video/modelos';
import { textoSeguroParaPdf } from '../lib/angular/movimento/laudoPdf';
import { PASSADA_CORRIDA_S as PASSADA_CORRIDA_DO_DETECTOR, PASSADA_MARCHA_S as PASSADA_MARCHA_DO_DETECTOR, type EventoPasso } from '../lib/angular/video/eventos';
import { configurar, trilhaSintetica } from '../lib/angular/video/detectorFalso';
import { analisarGesto } from '../lib/angular/video/metricas';
import type { Lado, TrilhaPose } from '../lib/angular/video/tipos';
import { textos } from './movimentoLaudoFixtures';
import { gerarCorridaLateral, verdadeCorridaLateral, type ConfigCorridaLateral } from './movimentoMotorSintetico';

/*
 * Fatia 3 da avaliação de corrida: o protocolo `corrida_lateral` como contrato (fases, marcos, as 15 medidas, os 6 achados, a gravação, as limitações
 * reescritas conforme a revisão da especificação), a faixa de passada única, os textos gerados do protocolo (tempo, janela de suavização, método) e os
 * pontos a conferir que conhecem o quadril de referência. Nada aqui é dado clínico: as figuras vêm de `gerarCorridaLateral`.
 */

const p = protocoloDo('corrida_lateral');
const PDF_SEGURO = new RegExp('^[\\x20-\\x7E\\u00A0-\\u00FF≥≤−–—·→“”‘’]*$');
const eAtivo = 'criterio_profissional' as const;

const MEDIDAS_ESPERADAS: [string, string, boolean, string, string, string][] = [
  ['tempo_contato', 's', true, 'apoio', 'duracao', 'tempo'],
  ['duracao_passada', 's', true, 'passada', 'duracao', 'tempo'],
  ['inclinacao_tronco_contato', '°', false, 'contato', 'valor_no_marco', 'angulo'],
  ['inclinacao_tronco_apoio', '°', false, 'apoio', 'media', 'angulo'],
  ['flexao_quadril_contato', '°', true, 'contato', 'valor_no_marco', 'angulo'],
  ['extensao_quadril_apoio', '°', true, 'apoio', 'minimo', 'angulo'],
  ['amplitude_quadril', '°', true, 'passada', 'amplitude', 'angulo'],
  ['flexao_joelho_contato', '°', true, 'contato', 'valor_no_marco', 'angulo'],
  ['flexao_joelho_pico_apoio', '°', true, 'apoio', 'maximo', 'angulo'],
  ['excursao_joelho_apoio', '°', true, 'apoio', 'excursao_desde_o_inicio', 'angulo'],
  ['angulo_tibia_contato', '°', true, 'contato', 'valor_no_marco', 'angulo'],
  ['dorsiflexao_contato', '°', true, 'contato', 'valor_no_marco', 'angulo'],
  ['angulo_pe_contato', '°', true, 'contato', 'valor_no_marco', 'angulo'],
  ['posicao_tornozelo_contato', '% do comprimento da perna', true, 'contato', 'valor_no_marco', 'deslocamento'],
  ['oscilacao_vertical_pelve', '% do comprimento da perna', false, 'passada', 'amplitude', 'deslocamento'],
];

/** O sinal de cada medida, dito na fórmula: é o que o profissional lê no laudo. */
const SINAIS: Record<string, string> = {
  inclinacao_tronco_contato: 'positivo = ombro à frente do quadril, na direção da corrida',
  inclinacao_tronco_apoio: 'positivo = ombro à frente do quadril, na direção da corrida',
  flexao_quadril_contato: 'positivo = coxa à frente do tronco',
  extensao_quadril_apoio: 'negativo = extensão',
  flexao_joelho_contato: '0° = estendido',
  angulo_tibia_contato: 'positivo = tornozelo à frente do joelho',
  dorsiflexao_contato: 'positivo = dorsiflexão',
  angulo_pe_contato: 'positivo = ponta do pé acima do calcanhar, na direção da corrida',
  posicao_tornozelo_contato: 'positivo = tornozelo à frente do quadril',
};

const A: TipoGatilho = 'assimetria_entre_lados', B: TipoGatilho = 'variacao_entre_repeticoes', D: TipoGatilho = 'repeticao_discrepante';
const ACHADOS_ESPERADOS: Record<string, { medidas: string[]; gatilhos: TipoGatilho[]; grandeza: string }> = {
  assimetria_tempo_contato_corrida: { medidas: ['tempo_contato'], gatilhos: [A, eAtivo], grandeza: 'diferenca_entre_lados' },
  assimetria_flexao_joelho_apoio_corrida: { medidas: ['flexao_joelho_pico_apoio', 'excursao_joelho_apoio'], gatilhos: [A, eAtivo], grandeza: 'diferenca_entre_lados' },
  assimetria_extensao_quadril_corrida: { medidas: ['extensao_quadril_apoio', 'amplitude_quadril'], gatilhos: [A, eAtivo], grandeza: 'diferenca_entre_lados' },
  padrao_contato_pe_corrida: { medidas: ['angulo_pe_contato', 'angulo_tibia_contato', 'flexao_joelho_contato'], gatilhos: [A, B, D, eAtivo], grandeza: 'media_por_lado' },
  posicao_pe_contato_corrida: { medidas: ['posicao_tornozelo_contato'], gatilhos: [A, B, D, eAtivo], grandeza: 'media_por_lado' },
  inclinacao_tronco_corrida: { medidas: ['inclinacao_tronco_apoio', 'inclinacao_tronco_contato'], gatilhos: [eAtivo], grandeza: 'media' },
};

describe('protocolo corrida_lateral: identidade, fases e marcos', () => {
  it('é o protocolo de passadas da corrida de lado, único do gesto até a vista frontal existir', () => {
    expect(p.id).toBe('corrida_lateral');
    expect(p.nome).toBe('Corrida — vista lateral');
    expect(p.gesto).toBe('corrida');
    expect(p.planoFilmado).toBe('lateral');
    expect(p.rotuloRepeticao).toEqual({ singular: 'passada', plural: 'passadas' });
    expect(protocolosDoGesto('corrida')).toEqual([p]);
    expect(PROTOCOLOS.map((x) => x.id)).toEqual(['agachamento_lateral', 'agachamento_frontal', 'marcha_lateral', 'corrida_lateral']);
    expect(PROTOCOLOS.some((x) => (x.id as string) === 'corrida_frontal')).toBe(false);
  });

  it('as quatro fases são passada, contato, apoio e balanço e voo, com os marcos do contato, da saída do pé e do contato seguinte', () => {
    expect(p.fases.map((f) => [f.id, f.nome, f.de, f.ate])).toEqual([
      ['passada', 'Passada', 'inicio', 'fim'],
      ['contato', 'Contato inicial', 'inicio', 'inicio'],
      ['apoio', 'Apoio', 'inicio', 'fundo'],
      ['balanco', 'Balanço e voo', 'fundo', 'fim'],
    ]);
  });

  it('as 15 medidas seguem a tabela: id, unidade, lado, fase, extração e grandeza, na ordem', () => {
    expect(p.medidas.map((m) => [m.id, m.unidade, m.porLado, m.fase, m.extracao, m.grandeza])).toEqual(MEDIDAS_ESPERADAS);
    for (const m of p.medidas) {
      expect(m.planoCamera, m.id).toBe('lateral');
      expect(medidaDo(p, m.id)).toBe(m);
    }
  });

  it('valor no marco só em fase instantânea (de = até), excursão em fase com início e fim diferentes, duração só em tempo, e toda fase existe', () => {
    for (const m of p.medidas) {
      const fase = p.fases.find((f) => f.id === m.fase);
      expect(fase, m.id).toBeDefined();
      if (m.extracao === 'valor_no_marco') expect(fase?.de, m.id).toBe(fase?.ate);
      if (m.extracao === 'excursao_desde_o_inicio') expect(fase?.de, m.id).not.toBe(fase?.ate);
      if (m.extracao === 'duracao') expect(m.grandeza, m.id).toBe('tempo');
      if (m.grandeza === 'tempo') expect(m.extracao, m.id).toBe('duracao');
    }
    expect(p.fases.filter((f) => f.de === f.ate).map((f) => f.id)).toEqual(['contato']);
  });

  it('a fórmula de cada medida diz o sinal e a referência, e é longa o bastante para o profissional entender', () => {
    for (const m of p.medidas) expect(m.formula.length, m.id).toBeGreaterThan(40);
    for (const [id, sinal] of Object.entries(SINAIS)) expect(medidaDo(p, id)?.formula, id).toContain(sinal);
    expect(medidaDo(p, 'angulo_pe_contato')?.formula).toContain('sem referência em pé');
    expect(medidaDo(p, 'dorsiflexao_contato')?.formula).toContain('nunca vira achado');
    expect(medidaDo(p, 'posicao_tornozelo_contato')?.formula).toContain('substituto do sobrepasso');
    expect(medidaDo(p, 'tempo_contato')?.formula).toContain('entre o contato inicial e a saída do mesmo pé');
  });

  it('cada medida, menos as de tempo, lê uma série que existe: o id de uma articulação do protocolo ou uma série derivada', () => {
    const ids = new Set(p.articulacoes.map((d) => d.id));
    expect([...ids].sort()).toEqual(['joelho_d', 'joelho_e', 'pe_d', 'pe_e', 'quadril_d', 'quadril_e', 'tibia_d', 'tibia_e', 'tornozelo_d', 'tornozelo_e', 'tronco']);
    const derivadas = new Set(['posicao_d', 'posicao_e', 'oscilacao']);
    for (const m of p.medidas) {
      for (const lado of m.porLado ? (['D', 'E'] as const) : (['unico'] as const)) {
        const chave = chaveDaSerie(m.id, lado);
        if (m.grandeza === 'tempo') expect(chave, m.id).toBeNull();
        else expect(chave !== null && (ids.has(chave) || derivadas.has(chave)), `${m.id}/${lado} → ${chave}`).toBe(true);
      }
    }
  });
});

describe('protocolo corrida_lateral: achados', () => {
  it('seis achados, todos do plano lateral, cada um com as medidas, os gatilhos e a grandeza da especificação', () => {
    expect(p.achados.map((a) => a.chave)).toEqual(Object.keys(ACHADOS_ESPERADOS));
    expect(achadosAvaliaveis(p)).toHaveLength(6);
    for (const [chave, esperado] of Object.entries(ACHADOS_ESPERADOS)) {
      const ap = p.achados.find((a) => a.chave === chave);
      expect(ap?.planoExigido, chave).toBe('lateral');
      expect(ap?.medidas, chave).toEqual(esperado.medidas);
      const cat = CATALOGO_ACHADOS[chave as ChaveAchado];
      expect(cat.gatilhos, chave).toEqual(esperado.gatilhos);
      expect(cat.grandeza, chave).toBe(esperado.grandeza);
      expect(cat.chave).toBe(chave);
      for (const idM of esperado.medidas) expect(medidaDo(p, idM)?.planoCamera, `${chave} → ${idM}`).toBe('lateral');
    }
  });

  it('a duração da passada, a dorsiflexão e a oscilação vertical ficam só na tabela de medidas: nenhum achado as lê', () => {
    const usadas = new Set(p.achados.flatMap((a) => a.medidas));
    for (const id of ['duracao_passada', 'dorsiflexao_contato', 'oscilacao_vertical_pelve', 'flexao_quadril_contato']) expect(usadas.has(id), id).toBe(false);
    expect(p.medidas.filter((m) => !usadas.has(m.id)).map((m) => m.id)).toEqual(['duracao_passada', 'flexao_quadril_contato', 'dorsiflexao_contato', 'oscilacao_vertical_pelve']);
  });

  it('a inclinação do tronco só vira achado por critério do profissional, e a tendência da primeira para a última não vale na corrida', () => {
    expect(CATALOGO_ACHADOS.inclinacao_tronco_corrida.gatilhos).toEqual(['criterio_profissional']);
    for (const ap of p.achados) expect(CATALOGO_ACHADOS[ap.chave].gatilhos, ap.chave).not.toContain('tendencia_primeira_ultima');
  });

  it('só o achado de tempo de contato exige taxa mínima, e ela é 100 quadros por segundo', () => {
    expect(TAXA_MINIMA_DO_TEMPO_DE_CONTATO_FPS).toBe(100);
    expect(p.achados.map((a) => a.taxaMinimaFps)).toEqual([100, undefined, undefined, undefined, undefined, undefined]);
  });

  it('o ângulo do pé não dispara por variação nem por passada discrepante (ruído lento); as outras medidas do achado de contato disparam', () => {
    const ap = p.achados.find((a) => a.chave === 'padrao_contato_pe_corrida');
    expect(ap?.semGatilhosNaMedida).toEqual({ angulo_pe_contato: [B, D] });
    for (const a of p.achados) {
      for (const [idM, gatilhos] of Object.entries(a.semGatilhosNaMedida ?? {})) {
        expect(a.medidas, `${a.chave}: ${idM}`).toContain(idM);
        for (const g of gatilhos) {
          expect(g, `${a.chave}: ${idM}`).not.toBe(eAtivo);
          expect(CATALOGO_ACHADOS[a.chave].gatilhos, `${a.chave}: ${idM}`).toContain(g);
        }
      }
    }
    expect(p.achados.filter((a) => a.semGatilhosNaMedida).map((a) => a.chave)).toEqual(['padrao_contato_pe_corrida']);
  });

  it('a posição do tornozelo é critério debatido, com a nota; o catálogo diz o que compara sem juízo', () => {
    const c = CATALOGO_ACHADOS.posicao_pe_contato_corrida;
    expect(c.criterioDebatido).toBe(true);
    expect(c.notaCriterio).toContain('a linha vertical do maléolo cair à frente da pelve');
    expect(c.notaCriterio).toContain('nenhum limite vem definido e o critério fica desligado');
    expect(c.titulo).toContain('observação do sobrepasso');
    for (const chave of Object.keys(ACHADOS_ESPERADOS)) expect(CATALOGO_ACHADOS[chave as ChaveAchado].criterioDebatido === true, chave).toBe(chave === 'posicao_pe_contato_corrida');
    expect(CATALOGO_ACHADOS.assimetria_tempo_contato_corrida.oQueCompara).toContain('nas passadas do pé direito comparada com a das passadas do pé esquerdo');
  });

  it('a corrida de lado não tem achado indisponível até a vista frontal existir, e os achados frontais da especificação não entram no catálogo', () => {
    expect(indisponiveisDoProtocolo(p)).toEqual([]);
    for (const frontal of ['queda_pelve_contralateral', 'aducao_quadril_apoio', 'valgo_joelho_apoio', 'inclinacao_lateral_tronco_corrida', 'distancia_lateral_membros_corrida']) {
      expect(Object.keys(CATALOGO_ACHADOS), frontal).not.toContain(frontal);
    }
  });

  it('se a corrida de lado ganhar um achado do outro plano, o comoObter cita a vista frontal e traz a gravação dela (mais de 40 caracteres)', () => {
    const variante: Protocolo = {
      ...p,
      achados: [...p.achados, { chave: 'assimetria_tempo_apoio', planoExigido: 'frontal', medidas: [], limitacoes: [] }],
      gravacao: { ...p.gravacao, frontal: ['Grave de frente, com a câmera parada, na altura do quadril e o corpo inteiro no quadro.'] },
    };
    const itens = indisponiveisDoProtocolo(variante);
    expect(itens).toHaveLength(1);
    expect([itens[0].planoExigido, itens[0].planoFilmado]).toEqual(['frontal', 'lateral']);
    expect(itens[0].comoObter.length).toBeGreaterThan(40);
    expect(itens[0].comoObter).toContain('vista frontal');
    expect(itens[0].motivo).toContain('vista frontal');
    expect(itens[0].motivo).toContain('vista lateral');
    expect(achadosAvaliaveis(variante)).toHaveLength(6);
  });

  it('os gatilhos estatísticos só usam os mínimos do projeto e nenhum limite clínico', () => {
    for (const ap of p.achados) {
      for (const g of CATALOGO_ACHADOS[ap.chave].gatilhos) expect(GATILHOS[g].regra.length, `${ap.chave}:${g}`).toBeGreaterThan(20);
    }
  });
});

describe('protocolo corrida_lateral: gravação recomendada', () => {
  const gravacao = (p.gravacao.lateral ?? []).join(' ');

  it('só o plano lateral tem gravação, e ela traz câmera parada, taxa, esteira, número de passadas, roupa e o outro lado', () => {
    expect(Object.keys(p.gravacao)).toEqual(['lateral']);
    expect(p.gravacao.lateral?.length).toBe(6);
    for (const trecho of ['câmera parada num tripé', 'ângulo fixo e perpendicular', 'na altura do quadril', 'da cabeça à ponta do pé', 'Anote a distância']) expect(gravacao, trecho).toContain(trecho);
    expect(gravacao).toContain('120 quadros por segundo ou mais');
    expect(gravacao).toContain('Abaixo de 100 quadros por segundo o achado de diferença no tempo de contato não é avaliado');
    expect(gravacao).toContain('6 a 10 minutos de adaptação (Souza 2016)');
    expect(gravacao).toContain('pelo menos 10 passadas de cada pé');
    expect(gravacao).toContain('pelo menos 7 passadas completas por pé');
    expect(gravacao).toContain('short ou calça justa');
    expect(gravacao).toContain('grave também do outro lado');
    expect(gravacao).toContain('a câmera que acompanha o corredor não foi estudada em corrida: não use');
    expect(gravacao).not.toContain('não serve');
  });

  it('a recomendação de 100 quadros por segundo e a de 7 passadas por pé vêm dos mesmos números do protocolo', () => {
    expect(gravacao).toContain(`Abaixo de ${TAXA_MINIMA_DO_TEMPO_DE_CONTATO_FPS} quadros por segundo`);
    expect(gravacao).toContain(`pelo menos ${PASSADAS_DA_CORRIDA_LATERAL.passadasPorPeRecomendadas} passadas completas por pé`);
    expect(p.fpsSugerido).toBeGreaterThan(0);
  });

  it('CI-05: a gravação manda escolher a taxa Máxima e diz que a 120 quadros por segundo o aplicativo analisa trechos de até 10 s (número do motor, não digitado)', () => {
    expect(TAXA_A_GRAVAR_NA_CORRIDA_FPS).toBe(120);
    expect(trechoMaximoS(TAXA_A_GRAVAR_NA_CORRIDA_FPS)).toBe(10);
    expect(gravacao).toContain(`A ${TAXA_A_GRAVAR_NA_CORRIDA_FPS} quadros por segundo o aplicativo analisa trechos de até ${trechoMaximoS(TAXA_A_GRAVAR_NA_CORRIDA_FPS)} s`);
    expect(gravacao).toContain('escolha a taxa Máxima e um trecho dessa duração');
  });

  it('CI-05: o número de passadas a gravar por pé vem da mesma constante do gesto e da tela de envio', () => {
    expect(PASSADAS_A_GRAVAR_POR_PE_NA_CORRIDA).toBe(10);
    expect(gravacao).toContain(`Grave pelo menos ${PASSADAS_A_GRAVAR_POR_PE_NA_CORRIDA} passadas de cada pé`);
  });

  it('a gravação não diz que a vista frontal existe', () => {
    expect(gravacao).not.toMatch(/frontal|de frente/);
    expect(gravacao).toContain('ainda não é medida por este aplicativo');
  });
});

describe('protocolo corrida_lateral: limitações reescritas conforme a revisão', () => {
  const todas = p.limitacoes.join('\n');

  it('traz as comuns do contrato: duas dimensões, dois quadros e a curvatura da coluna', () => {
    expect(todas).toMatch(/duas dimensões/);
    expect(todas).toMatch(/(um|dois) quadros?/);
    expect(todas).toMatch(/curvatura da coluna \(inclusive a lombar\)/);
  });

  it('P07: o erro de cada modelo é dito com o que a fonte diz, sem mostrar só o resultado desfavorável, e o MediaPipe não é dado como validado', () => {
    expect(todas).toContain('Em corrida, o erro em graus medido com OpenPose foi de cerca de 5 a 8° no quadril, joelho e tornozelo, no plano sagital');
    expect(todas).toContain('depois de remover o desvio fixo e alinhar no tempo, e variou entre pessoas (Van Hooren 2023)');
    expect(todas).toContain('Com BlazePose, a mesma família do modelo deste aplicativo, um estudo em corrida de esteira achou concordância boa a excelente com o Vicon (ICC acima de 0,75), erro médio de tempo de 0,011 a 0,033 s e vieses nos ângulos do joelho e do pé (Young 2023)');
    expect(todas).toContain('Com MediaPipe, em marcha, um estudo achou o pior resultado entre os métodos comparados e não o recomendou para análise de marcha (Menychtas 2023: idosos, 17 pessoas) e outro achou concordância boa a excelente nos tempos de marcha, salvo dois com concordância moderada (Hii 2023)');
    expect(todas).toContain('Este aplicativo não foi validado para corrida.');
  });

  it('CI-01: nenhuma limitação diz que só existe um erro medido em corrida ou um estudo com o MediaPipe (as fontes do próprio projeto têm Young 2023 e Hii 2023)', () => {
    expect(todas).not.toMatch(/único erro medido|só há um estudo|outro modelo \(OpenPose/);
    expect(todas).toContain('Young 2023');
    expect(todas).toContain('Hii 2023');
  });

  it('P08: o erro do tornozelo é atribuído a quem o mediu, e calcanhar e ponta do pé ficam como não validados em corrida', () => {
    expect(todas).toContain('Menychtas 2023: articulação do tornozelo mal identificada');
    expect(todas).toContain('Hulleck 2024: erro médio de 13,4 a 16,3° no tornozelo esquerdo');
    expect(todas).toContain('Nenhum estudo verificado validou o calcanhar e a ponta do pé em corrida: confira os dois no quadro');
    expect(todas).not.toMatch(/pontos em que os modelos de pose mais erram/);
  });

  it('P05: o erro do método de contato não é prometido em um ou dois quadros; a literatura de laboratório e a incerteza informada são ditas', () => {
    expect(todas).not.toMatch(/um ou dois quadros/);
    expect(todas).toContain('o erro do método não foi medido neste aplicativo');
    expect(todas).toContain('o contato pela altura do calcanhar teve erro absoluto de cerca de 22 a 25 ms (Fellin 2010)');
    expect(todas).toContain('A incerteza informada para os tempos é a maior entre dois quadros (2 ÷ taxa efetiva do vídeo) e 20 ms.');
    expect(todas).toContain('Tempos de contato pedem 100 a 120 quadros por segundo ou mais (Mundt 2024; Souza 2016)');
    expect(todas).toContain('o corte de 100 quadros por segundo é escolha do aplicativo');
  });

  it('P09: os vieses de Young 2023 (joelho e pé) e a perna distante entram com os números da fonte', () => {
    expect(todas).toContain('a flexão mínima do joelho saiu cerca de 18° maior e o ângulo do pé saiu menor que com marcadores (Young 2023)');
    expect(todas).toContain('erro de tempo de 0,014 a 0,033 s na perna distante, contra 0,011 a 0,014 s na próxima');
    expect(todas).toContain('o artigo diz 240 quadros por segundo no método e 60 na discussão');
    expect(todas).toContain('compare os pés e as passadas');
  });

  it('as medidas lidas no contato saem alisadas, e a limitação diz que a incerteza inclui a diferença entre o bruto e o suavizado', () => {
    expect(todas).toContain('As medidas lidas no contato saem da série suavizada, que arredonda a quina do contato: o valor lido sai alisado.');
    expect(todas).toContain('inclui a diferença, no instante do contato, entre o valor bruto e o suavizado');
  });

  it('CI-03: o pico do joelho em quina fica de fora da incerteza, e o texto do achado de flexão do joelho no apoio diz isso', () => {
    const achado = p.achados.find((a) => a.chave === 'assimetria_flexao_joelho_apoio_corrida');
    const texto = (achado?.limitacoes ?? []).join(' ');
    expect(texto).toContain('O pico de flexão e a excursão leem o pico do joelho na série suavizada, que arredonda o pico');
    expect(texto).toContain('se ele for em quina, o valor lido pode ficar abaixo do verdadeiro por mais que a incerteza informada');
    expect(texto).toContain('o termo do viés do alisado vale só no instante do contato');
  });

  it('CI-07: o tornozelo é atribuído aos estudos em marcha, a regra do sobrepasso é dita na resposta de carga e a câmera que acompanha é "não estudada"', () => {
    const dorsi = medidaDo(p, 'dorsiflexao_contato')?.formula ?? '';
    expect(dorsi).toContain('o ângulo do tornozelo teve erro grande nos estudos em marcha (Menychtas 2023; Hulleck 2024)');
    expect(dorsi).not.toMatch(/menor confiança/);
    const posicao = p.achados.find((a) => a.chave === 'posicao_pe_contato_corrida')?.limitacoes.join(' ') ?? '';
    expect(posicao).toContain('Souza 2016 avalia essa regra visual na resposta de carga; o aplicativo lê a posição no contato inicial');
    expect(todas).toContain('Souza 2016 avalia essa regra na resposta de carga, e o aplicativo lê a posição no contato inicial');
  });

  it('CI-08: a limitação comum "cada passada pertence a um pé" está na lista do protocolo, como na marcha', () => {
    const lim = 'Cada passada pertence a um pé: a comparação entre os lados usa passadas de instantes diferentes, e a velocidade pode mudar entre elas.';
    expect(p.limitacoes).toContain(lim);
    expect(protocoloDo('marcha_lateral').limitacoes).toContain(lim);
  });

  it('CI-02: as limitações por achado que leem no contato dizem que o atraso do contato na pisada de mediopé ou de antepé é inferência do aplicativo', () => {
    for (const chave of ['padrao_contato_pe_corrida', 'posicao_pe_contato_corrida']) {
      const texto = p.achados.find((a) => a.chave === chave)?.limitacoes.join(' ') ?? '';
      expect(texto, chave).toContain('o contato pode sair atrasado (inferência do aplicativo, ainda sem teste com vídeo real)');
    }
  });

  it('CI-03: a limitação do protocolo diz que a diferença no contato não cobre o arredondamento de um pico em quina', () => {
    expect(todas).toContain('Os picos (flexão do joelho no apoio, extensão do quadril) também saem da série suavizada, e essa diferença no contato não cobre o arredondamento de um pico em quina.');
  });

  it('pisada de mediopé e de antepé, sem classificação, sem referência em pé e sem veredito', () => {
    expect(todas).toContain('cerca de 1 em cada 4 corredores com calçado, segundo número citado por Altman e Davis 2012');
    expect(todas).toContain('ele pode sair atrasado (inferência do aplicativo, ainda sem teste com vídeo real)');
    expect(todas).toContain('Leitch 2011');
    expect(todas).toContain('O aplicativo não classifica o tipo de pisada.');
    expect(todas).toContain('O ângulo do pé no contato não tem referência em pé');
    expect(todas).toContain('Não existem pontos de corte validados para classificar a cinemática da corrida nem para prever lesão (Souza 2016)');
    expect(todas).toContain('Em revisão com metanálise, a medida em vídeo 2D foi reprodutível, mas a concordância com o 3D foi de baixa a moderada para a maioria dos parâmetros da corrida (Leporace 2023).');
  });

  it('as limitações só da vista frontal (queda da pelve, adução, valgo, troca de direita e esquerda) não entram no protocolo de lado', () => {
    expect(todas).not.toMatch(/queda da pelve|adução do quadril|ângulo frontal|trocar D e E|vista frontal|de frente/i);
    expect(todas).not.toMatch(/Dingenen|Maykut|Neal 2020/);
  });

  it('nenhuma limitação usa palavra de julgamento nem caractere fora do que o PDF imprime', () => {
    for (const s of p.limitacoes) {
      expect(termoProibido(s), s).toBeNull();
      expect(PDF_SEGURO.test(s), s).toBe(true);
      expect(textoSeguroParaPdf(s), s).not.toContain('?');
    }
  });
});

describe('protocolo corrida_lateral: vocabulário e caracteres em tudo que o protocolo e o motor escrevem', () => {
  const geral = [textos(p), formulaDaIncerteza(p), descricaoDaIncerteza(p), textos(Object.keys(ACHADOS_ESPERADOS).map((c) => CATALOGO_ACHADOS[c as ChaveAchado]))].flat();

  it('não há palavra barrada (certo, errado, normal, anormal, perfeito, falha, bom, ruim) em nenhum texto', () => {
    expect(geral.length).toBeGreaterThan(80);
    for (const s of geral) expect(termoProibido(s), s).toBeNull();
  });

  it('só há caracteres de Latin-1 e os símbolos já usados, e o PDF não troca nenhum por "?"', () => {
    for (const s of geral) {
      expect(PDF_SEGURO.test(s), s).toBe(true);
      expect(textoSeguroParaPdf(s), s).not.toContain('?');
    }
  });

  it('o texto do protocolo não cita número de referência descritiva nem ponto de corte para nenhuma medida', () => {
    const doProtocolo = [p.descricao, p.segmentacao, ...p.medidas.map((m) => m.formula), ...p.achados.flatMap((a) => a.limitacoes)].join(' ');
    expect(doProtocolo).not.toMatch(/valor de referência|faixa de referência|ponto de corte de|limite de [0-9]/i);
  });
});

describe('uma faixa de passada só (C1-05)', () => {
  it('a faixa é a mesma no detector, no motor do laudo e no protocolo: de 0,5 a 1,6 s', () => {
    expect(PASSADA_CORRIDA_S).toBe(PASSADA_CORRIDA_DO_DETECTOR);
    expect(PASSADA_MARCHA_S).toBe(PASSADA_MARCHA_DO_DETECTOR);
    expect(PASSADA_CORRIDA_S).toEqual({ min: 0.5, max: 1.6 });
    expect(PASSADA_MARCHA_S).toEqual({ min: 0.6, max: 2.5 });
    expect([p.passadas?.duracaoMinS, p.passadas?.duracaoMaxS]).toEqual([0.5, 1.6]);
    expect(p.passadas).toBe(PASSADAS_DA_CORRIDA_LATERAL);
  });

  it('uma passada de 0,4 s é ignorada pela aba Métricas e pelo laudo (as duas leem a mesma faixa)', () => {
    const c = configurar('corrida', { tempoPassada: 0.4, tempoContato: { D: 0.15, E: 0.15 } });
    const trilha = trilhaSintetica(c, 120, 6);
    const metricas = analisarGesto('corrida', trilha);
    const passada = metricas.metricas.find((m) => m.id === 'tempo_passada_d');
    expect(passada?.valor ?? null).toBeNull();
    const a = analisarMovimento('corrida_lateral', trilha);
    expect(a.repeticoes).toEqual([]);
    expect(a.avisos.join(' ')).toMatch(/intervalo\(s\) entre contatos do mesmo pé fora de 0,5 a 1,6 s foram ignorados/);
  });

  it('C-01: a aba Métricas avisa quantos intervalos entre contatos do mesmo pé foram ignorados (o mesmo número do laudo), e a faixa e a cadência acima da qual isso acontece vêm da constante', () => {
    const c = configurar('corrida', { tempoPassada: 0.4, tempoContato: { D: 0.15, E: 0.15 } });
    const trilha = trilhaSintetica(c, 120, 6);
    const doGesto = analisarGesto('corrida', trilha).avisos.find((x) => x.includes('foram ignorados'));
    const doLaudo = analisarMovimento('corrida_lateral', trilha).avisos.find((x) => x.includes('foram ignorados'));
    expect(doGesto).toBeDefined();
    const quantos = (t: string | undefined): number => Number(/^(\d+) intervalo\(s\)/.exec(t ?? '')?.[1]);
    expect(quantos(doGesto)).toBeGreaterThan(20);
    expect(quantos(doGesto)).toBe(quantos(doLaudo));
    expect(doGesto).toContain(`fora de ${fmtComSuasCasas(PASSADA_CORRIDA_S.min)} a ${fmtComSuasCasas(PASSADA_CORRIDA_S.max)} s foram ignorados nos tempos da passada, de contato e de voo`);
    expect(doGesto).toContain(`passada mais curta que ${fmtComSuasCasas(PASSADA_CORRIDA_S.min)} s, acima de ${120 / PASSADA_CORRIDA_S.min} passos por minuto`);
    expect(doGesto).toContain('confira os eventos no quadro a quadro');
  });

  it('C-01: sem intervalo ignorado a aba Métricas não traz o aviso (passada de 0,7 s), e a marcha não ganha o aviso da corrida', () => {
    const corrida = analisarGesto('corrida', trilhaSintetica(configurar('corrida', { tempoPassada: 0.7 }), 120, 6));
    expect(corrida.avisos.filter((x) => x.includes('foram ignorados'))).toEqual([]);
    const marcha = analisarGesto('marcha', trilhaSintetica(configurar('marcha'), 30, 8));
    expect(marcha.avisos.filter((x) => x.includes('foram ignorados'))).toEqual([]);
    const marchaCurta = analisarGesto('marcha', trilhaSintetica(configurar('marcha', { tempoPassada: 0.5 }), 60, 6));
    expect(marchaCurta.metricas.find((m) => m.id === 'tempo_passada_d')?.valor ?? null).toBeNull();
    expect(marchaCurta.avisos.filter((x) => x.includes('foram ignorados'))).toEqual([]);
  });

  it('uma passada de 0,55 s (acima de 0,5 s e abaixo de 0,6 s, o mínimo da marcha) vale nas duas: a aba Métricas usa a faixa da corrida', () => {
    const c = configurar('corrida', { tempoPassada: 0.55, tempoContato: { D: 0.15, E: 0.15 } });
    const trilha = trilhaSintetica(c, 120, 6);
    expect(analisarGesto('corrida', trilha).metricas.find((m) => m.id === 'tempo_passada_d')?.valor).toBeCloseTo(0.55, 2);
    expect(analisarMovimento('corrida_lateral', trilha).repeticoes.length).toBeGreaterThan(4);
  });

  it('uma passada de 0,7 s vale nas duas', () => {
    const c = configurar('corrida', { tempoPassada: 0.7 });
    const trilha = trilhaSintetica(c, 120, 6);
    expect(analisarGesto('corrida', trilha).metricas.find((m) => m.id === 'tempo_passada_d')?.valor).toBeCloseTo(0.7, 2);
    expect(analisarMovimento('corrida_lateral', trilha).repeticoes.length).toBeGreaterThan(4);
  });
});

describe('texto das limitações do tempo gerado do protocolo (C2-07)', () => {
  const passadas = (extra: Partial<PassadasDoProtocolo>): PassadasDoProtocolo => ({ ...PASSADAS_DA_CORRIDA_LATERAL, ...extra });

  it('o texto do protocolo é o gerado do mesmo objeto de passadas que o protocolo usa', () => {
    expect(p.limitacoes).toContain(tempoDaLimitacaoDeCorrida(p.passadas as PassadasDoProtocolo));
    expect(PASSADAS_DA_CORRIDA_LATERAL.pisoDeIncertezaDoTempoMs).toBe(PISO_DO_TEMPO_DA_CORRIDA_MS);
    expect(PASSADAS_DA_CORRIDA_LATERAL.quadrosDeIncertezaDoTempo).toBe(2);
  });

  it('muda com os quadros e com o piso: um quadro e 12,5 ms; sem piso, só os quadros', () => {
    expect(tempoDaLimitacaoDeCorrida(passadas({}))).toContain('é a maior entre dois quadros (2 ÷ taxa efetiva do vídeo) e 20 ms.');
    expect(tempoDaLimitacaoDeCorrida(passadas({ quadrosDeIncertezaDoTempo: 1, pisoDeIncertezaDoTempoMs: 12.5 }))).toContain('é a maior entre um quadro (1 ÷ taxa efetiva do vídeo) e 12,5 ms.');
    const semPiso = tempoDaLimitacaoDeCorrida(passadas({ pisoDeIncertezaDoTempoMs: undefined }));
    expect(semPiso).toContain('é de dois quadros (2 ÷ taxa efetiva do vídeo).');
    expect(semPiso).not.toContain('maior entre');
    expect(semPiso).not.toMatch(/ms\.$/);
  });

  it('o corte de taxa citado no texto é o do achado', () => {
    expect(tempoDaLimitacaoDeCorrida(passadas({}))).toContain(`o corte de ${TAXA_MINIMA_DO_TEMPO_DE_CONTATO_FPS} quadros por segundo`);
  });

  it('o aviso de intervalos ignorados escreve a faixa com as casas que o número tem', () => {
    const contatos = (lado: Lado, ts: number[]): EventoPasso[] => ts.flatMap((t) => (['contato', 'saida'] as const).map((tipo) => {
      const tt = tipo === 'contato' ? t : t + 0.2;
      const i = Math.round(tt * 60);
      return { id: `${lado}-${tipo}-${i}`, lado, tipo, i, t: i / 60, tFino: tt, sugerido: false };
    }));
    const trilha: TrilhaPose = { fps: 60, largura: 640, altura: 480, quadros: Array.from({ length: 600 }, (_, i) => ({ i, t: i / 60, pontos: {} })) };
    const curto = [...contatos('D', [0.5, 0.9, 1.7, 2.4]), ...contatos('E', [0.7, 1.3, 2.05])];
    const longo = [...contatos('D', [0.5, 1.2, 2.6, 3.4]), ...contatos('E', [0.85, 1.55, 2.3])];
    const com = (eventos: EventoPasso[], min: number, max: number) =>
      analisarMovimento({ ...p, passadas: { ...PASSADAS_DA_CORRIDA_LATERAL, duracaoMinS: min, duracaoMaxS: max } }, trilha, { eventos }).avisos.join(' ');
    expect(com(curto, 0.5, 1.6)).toContain('fora de 0,5 a 1,6 s');
    expect(com(curto, 0.45, 1.6)).toContain('fora de 0,45 a 1,6 s');
    expect(com(curto, 0.35, 1.6)).not.toContain('fora de');
    expect(com(longo, 0.5, 1.25)).toContain('fora de 0,5 a 1,25 s');
    expect(com(longo, 0.5, 2)).not.toContain('fora de');
    expect(com(longo, 0.5, 1.6)).not.toContain('fora de');
    expect(analisarMovimento('marcha_lateral', trilha, { eventos: curto }).avisos.join(' ')).toContain('fora de 0,6 a 2,5 s');
  });

  it('fmtComSuasCasas: 0,5 / 0,45 / 1,6 / 2 / 100 / 0 / negativo e sem valor', () => {
    expect([0.5, 0.45, 1.6, 2, 2.5, 100, 0, -0.5, 1.234, 12.5].map((n) => fmtComSuasCasas(n))).toEqual(['0,5', '0,45', '1,6', '2', '2,5', '100', '0', '−0,5', '1,234', '12,5']);
    expect(fmtComSuasCasas(Number.NaN)).toBe('–');
    expect(fmtComSuasCasas(null)).toBe('–');
    expect(fmtComSuasCasas(100, 0)).toBe('100');
    expect(fmtComSuasCasas(1 / 3, 2)).toBe('0,33');
  });
});

describe('o método do laudo define u_tempo e a janela de suavização (V-04, V-08)', () => {
  const semTempo = (): Protocolo => ({ ...p, medidas: p.medidas.filter((m) => m.grandeza !== 'tempo'), achados: p.achados.filter((a) => a.chave !== 'assimetria_tempo_contato_corrida') });

  it('protocolo de corrida sem medida de tempo: o texto traz a frase dos tempos antes de usar u_tempo', () => {
    const f = formulaDaIncerteza(semTempo());
    expect(semTempo().medidas.some((m) => m.grandeza === 'tempo')).toBe(false);
    expect(f).toContain(FORMULAS_INCERTEZA.tempo);
    expect(f).toContain('Nos eventos da corrida, n = 2, e u nunca fica abaixo de 20 ms');
    expect(f.indexOf(FORMULAS_INCERTEZA.tempo)).toBeLessThan(f.indexOf('u_tempo'));
    expect(f.indexOf('u_tempo')).toBeGreaterThan(-1);
    expect(f).toContain('u_total = raiz( u² + d² + v² )');
  });

  it('o protocolo completo tem a frase dos tempos uma vez só', () => {
    const f = formulaDaIncerteza(p);
    expect(f.split(FORMULAS_INCERTEZA.tempo)).toHaveLength(2);
  });

  it('sem medida lida num evento nem u_total nem a frase dos tempos de quem não tem medida de tempo', () => {
    const so = { ...p, medidas: p.medidas.filter((m) => m.id === 'flexao_joelho_pico_apoio'), achados: [] };
    const f = formulaDaIncerteza(so);
    expect(f).not.toContain('u_total');
    expect(f).not.toContain('Tempos:');
    expect(f).not.toContain('u_tempo');
  });

  it('marcha e agachamento não ganham a frase dos tempos nem o termo novo', () => {
    expect(formulaDaIncerteza(protocoloDo('marcha_lateral'))).not.toContain('u_total');
    expect(formulaDaIncerteza(protocoloDo('agachamento_lateral'))).not.toContain('u_total');
  });

  it('a janela do texto é JANELA_SUAVIZACAO_S (0,12 s) com vírgula decimal', () => {
    expect(JANELA_SUAVIZACAO_S).toBe(0.12);
    expect(formulaDaIncerteza(p)).toContain('série suavizada (janela de 0,12 s)');
  });

  describe('com outra janela de suavização o texto muda junto', () => {
    afterEach(() => {
      vi.doUnmock('../lib/angular/movimento/incerteza');
      vi.resetModules();
    });

    it('JANELA_SUAVIZACAO_S = 0,2 sai "janela de 0,2 s" no método', async () => {
      vi.resetModules();
      vi.doMock('../lib/angular/movimento/incerteza', async (original) => ({ ...(await original<typeof import('../lib/angular/movimento/incerteza')>()), JANELA_SUAVIZACAO_S: 0.2 }));
      const m = await import('../lib/angular/movimento/protocolos');
      const f = m.formulaDaIncerteza(m.protocoloDo('corrida_lateral'));
      expect(f).toContain('série suavizada (janela de 0,2 s)');
      expect(f).not.toContain('janela de 0,12 s');
    });
  });
});

describe('os pontos a conferir conhecem o quadril de referência escolhido (V-05)', () => {
  const comQuadrilFraco = (trilha: TrilhaPose, quadril: 'quadril_d' | 'quadril_e', fracao: number): TrilhaPose => ({
    ...trilha,
    quadros: trilha.quadros.map((q, i) => (i % 10 < fracao * 10 ? { ...q, pontos: { ...q.pontos, [quadril]: { ...q.pontos[quadril], conf: CONF_MINIMA / 2 } } } : q)),
  });
  const trilha = gerarCorridaLateral({});

  it('com o ponto médio como referência (os dois quadris em 70% dos quadros ou mais) a lista inclui os dois quadris', () => {
    expect(pontosDaSerie(p, 'posicao_d', trilha)).toEqual(['quadril_d', 'quadril_e', 'tornozelo_d']);
    expect(pontosDaSerie(p, 'posicao_e', trilha)).toEqual(['quadril_d', 'quadril_e', 'tornozelo_e']);
    expect(pontosDaSerie(p, 'oscilacao', trilha)).toEqual(['quadril_d', 'quadril_e']);
    expect(pontosDaSerie(p, 'posicao_d', comQuadrilFraco(trilha, 'quadril_e', 0.2))).toEqual(['quadril_d', 'quadril_e', 'tornozelo_d']);
  });

  it('sem o ponto médio utilizável a lista só tem o quadril da reserva: o do mesmo pé na posição do tornozelo, o mais utilizável na oscilação', () => {
    const fraca = comQuadrilFraco(trilha, 'quadril_e', 0.5);
    expect(pontosDaSerie(p, 'posicao_d', fraca)).toEqual(['quadril_d', 'tornozelo_d']);
    expect(pontosDaSerie(p, 'posicao_e', fraca)).toEqual(['quadril_e', 'tornozelo_e']);
    expect(pontosDaSerie(p, 'oscilacao', fraca)).toEqual(['quadril_d']);
    expect(pontosDaSerie(p, 'oscilacao', comQuadrilFraco(trilha, 'quadril_d', 0.5))).toEqual(['quadril_e']);
  });

  it('na análise, o quadril distante perdido na hora do contato aparece nos pontos a conferir da posição do tornozelo do pé D', () => {
    const c: ConfigCorridaLateral = { perdidos: (_i, t) => (t > 2.2 && t < 2.5 ? ['quadril_e'] : []) };
    const a = analisarMovimento(p, gerarCorridaLateral(c), { eventos: verdadeCorridaLateral(c).eventos });
    const entradas = a.pontosPerdidos.entradas.filter((e) => e.medida === 'posicao_tornozelo_contato' && e.lado === 'D');
    expect(entradas.length).toBeGreaterThan(0);
    for (const e of entradas) expect(e.pontos.map((x) => x.ponto)).toEqual(['quadril_e']);
    const oscilacao = a.pontosPerdidos.entradas.filter((e) => e.medida === 'oscilacao_vertical_pelve');
    for (const e of oscilacao) expect(e.pontos.map((x) => x.ponto)).toEqual(['quadril_e']);
  });

  it('quando a reserva é o quadril do mesmo pé, o quadril distante perdido não é apontado: ele não entra na medida', () => {
    const c: ConfigCorridaLateral = { perdidos: (_i, t) => (t > 2 ? ['quadril_e'] : []) };
    const a = analisarMovimento(p, gerarCorridaLateral(c), { eventos: verdadeCorridaLateral(c).eventos });
    expect(a.avisos.join(' ')).toContain('A posição do tornozelo usou o quadril do mesmo lado do pé como referência no vídeo inteiro');
    for (const e of a.pontosPerdidos.entradas.filter((x) => x.medida === 'posicao_tornozelo_contato' && x.lado === 'D')) {
      expect(e.pontos.map((x) => x.ponto), e.id).not.toContain('quadril_e');
    }
  });
});

describe('VF-03: textos de limitação e de gravação que antes passavam sem teste', () => {
  const protocolo = protocoloDo('corrida_lateral');
  const todasAsLimitacoes = [...protocolo.limitacoes, ...protocolo.achados.flatMap((a) => a.limitacoes)].join('\n');

  it('a limitação do BlazePose diz que os valores absolutos no contato não são comparáveis com a literatura', () => {
    expect(todasAsLimitacoes).toContain('valores absolutos no contato não são comparáveis');
    expect(todasAsLimitacoes).not.toContain('valores absolutos no contato são comparáveis');
  });

  it('o aviso da corrida cita Souza (2016) e diz que os números descrevem, não diagnosticam', () => {
    expect(AVISO_CORRIDA_SEM_PONTO_DE_CORTE).toContain('Souza (2016)');
    expect(AVISO_CORRIDA_SEM_PONTO_DE_CORTE).toContain('os números descrevem, não diagnosticam');
  });

  it('o gesto Corrida pede vídeos de 5 a 30 s', () => {
    expect(MODELOS_GESTO.find((m) => m.id === 'corrida')?.gravacao.join(' ')).toContain('vídeos de 5 a 30 s');
  });
});
