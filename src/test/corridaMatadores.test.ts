import { describe, expect, it } from 'vitest';
import { calcularMedidas } from '../lib/angular/movimento/medidasPorRepeticao';
import { BIBLIOTECA } from '../lib/angular/movimento/biblioteca';
import { processarSerie } from '../lib/angular/movimento/incerteza';
import { protocoloDo, TAXA_MINIMA_DO_TEMPO_DE_CONTATO_FPS } from '../lib/angular/movimento/protocolos';
import type { Repeticao } from '../lib/angular/movimento/tipos';
import { AVISO_CORRIDA_SEM_PONTO_DE_CORTE } from '../lib/angular/video/modelos';
import { detectarEventosCorrida, tempoDoEvento } from '../lib/angular/video/eventos';
import type { TrilhaPose } from '../lib/angular/video/tipos';
import { gerarCorridaLateral, verdadeCorridaLateral } from './movimentoMotorSintetico';

const FPS = 120;

/*
 * Lacunas que a prova de mutação do conferente achou na fatia 3 (um mutante por teste que faltava): o detector de eventos da corrida (corredor parado, saída do
 * pé depois do contato, passada final truncada, contato sozinho), a limitação do tempo de contato, a biblioteca do achado de cada pé, o aviso sem ponto de corte e o
 * viés do alisado quando falta o ponto suavizado no contato. Cada teste passa no código e falha com o mutante que o motivou.
 */
describe('lacunas da prova de mutação da fatia 3', () => {
  it('corredor parado (E08): um corredor parado (calcanhar oscilando menos de 3% da altura) não gera contato nem saída', () => {
    const n = 6 * FPS;
    const quadros = Array.from({ length: n }, (_, i) => {
      const t = i / FPS;
      const osc = (fase: number) => 900 + 1.2 * Math.sin(2 * Math.PI * (t / 0.5 + fase));
      const pontos: TrilhaPose['quadros'][number]['pontos'] = {};
      for (const [s, fase] of [['d', 0], ['e', 0.5]] as const) {
        pontos[`calcanhar_${s}`] = { x: 500, y: osc(fase), conf: 0.9 };
        pontos[`tornozelo_${s}`] = { x: 505, y: osc(fase) - 20, conf: 0.9 };
        pontos[`joelho_${s}`] = { x: 520, y: 700, conf: 0.9 };
        pontos[`quadril_${s}`] = { x: 520, y: 500, conf: 0.9 };
        pontos[`pe_${s}`] = { x: 560, y: osc(fase) + 5, conf: 0.9 };
      }
      return { i, t, pontos };
    });
    const trilha: TrilhaPose = { fps: FPS, largura: 1080, altura: 1920, quadros };
    expect(detectarEventosCorrida(trilha, { direcao: 1 })).toEqual([]);
  });

  it('saída do pé (E05): a 60 q/s, com flexão de 30° no contato e no apoio, a saída do pé fica a no máximo 2,5 quadros da verdade (o detector erra 1,5; sem o início em 15% da passada erra 3,5)', () => {
    const cfg = { fps: 60, passada: 0.7, tempoContato: { D: 0.15, E: 0.15 }, flexaoApoio: { D: 30, E: 30 }, flexaoContato: { D: 30, E: 30 }, ruidoPx: 0, duracao: 6 };
    const trilha = gerarCorridaLateral(cfg);
    const verdade = verdadeCorridaLateral(cfg).eventos.filter((e) => e.tipo === 'saida' && e.t > 0.6 && e.t < 5.4);
    const achados = detectarEventosCorrida(trilha, { direcao: 1 }).filter((e) => e.tipo === 'saida');
    expect(verdade.length).toBeGreaterThan(8);
    for (const v of verdade) {
      const erro = Math.min(...achados.filter((e) => e.lado === v.lado).map((e) => Math.abs(tempoDoEvento(e) - tempoDoEvento(v))));
      expect(erro * 60, `saída ${v.lado} em ${tempoDoEvento(v).toFixed(2)} s`).toBeLessThanOrEqual(2.5);
    }
  });

  it('vídeo cortado (E06): o vídeo que termina logo depois do último contato não ganha uma saída do pé inventada', () => {
    const trilha = gerarCorridaLateral({ duracao: 6 });
    const todos = detectarEventosCorrida(trilha, { direcao: 1 });
    for (const lado of ['D', 'E'] as const) {
      const ultimo = Math.max(...todos.filter((e) => e.lado === lado && e.tipo === 'contato').map((e) => e.i));
      const cortada: TrilhaPose = { ...trilha, quadros: trilha.quadros.slice(0, ultimo + 45) };
      const ev = detectarEventosCorrida(cortada, { direcao: 1 });
      const ult = Math.max(...ev.filter((e) => e.lado === lado && e.tipo === 'contato').map((e) => e.i));
      expect(ult, `pé ${lado}: o último contato continua achado`).toBe(ultimo);
      expect(ev.filter((e) => e.lado === lado && e.tipo === 'saida' && e.i > ult), `pé ${lado}`).toEqual([]);
    }
  });

  it('contato sozinho (J15): com um contato só de um pé e quase um segundo de vídeo depois, a saída do pé é sugerida', () => {
    const trilha = gerarCorridaLateral({ duracao: 6 });
    const todos = detectarEventosCorrida(trilha, { direcao: 1 });
    const contatosD = todos.filter((e) => e.lado === 'D' && e.tipo === 'contato').map((e) => e.i);
    const primeiro = contatosD[2];
    const inicio = Math.max(0, primeiro - 30);
    const cortada: TrilhaPose = { ...trilha, quadros: trilha.quadros.slice(inicio, primeiro + 100).map((q, k) => ({ ...q, i: k })) };
    const ev = detectarEventosCorrida(cortada, { direcao: 1 });
    expect(ev.filter((e) => e.lado === 'D' && e.tipo === 'contato').length).toBe(1);
    expect(ev.filter((e) => e.lado === 'D' && e.tipo === 'saida').length).toBe(1);
  });

  it('texto do tempo (J10): o texto do achado de tempo de contato diz quanto vale um quadro na taxa mínima (1000 ÷ taxa), sem número solto', () => {
    const ach = protocoloDo('corrida_lateral').achados.find((a) => a.chave === 'assimetria_tempo_contato_corrida');
    const texto = (ach?.limitacoes ?? []).join(' ');
    expect(texto).toContain(`abaixo disso um quadro vale mais de ${Math.round(1000 / TAXA_MINIMA_DO_TEMPO_DE_CONTATO_FPS)} ms`);
  });

  it('biblioteca (J20): a pergunta sobre outros fatores de cada achado de diferença entre os pés cita a medida do próprio achado', () => {
    const esperado: Record<string, string> = {
      assimetria_tempo_contato_corrida: 'no tempo de contato',
      assimetria_flexao_joelho_apoio_corrida: 'no pico de flexão do joelho no apoio',
      assimetria_extensao_quadril_corrida: 'na extensão do quadril no apoio',
    };
    for (const [chave, trecho] of Object.entries(esperado)) {
      const f = BIBLIOTECA[chave].fatores.find((x) => x.id === 'outros_fatores_do_corredor');
      expect(f?.texto, chave).toContain(trecho);
    }
  });

  it('aviso sem ponto de corte (H12/J26): o aviso da corrida diz que ainda não existem pontos de corte e que os números descrevem, não diagnosticam', () => {
    expect(AVISO_CORRIDA_SEM_PONTO_DE_CORTE).toMatch(/ainda não existem pontos de corte/);
    expect(AVISO_CORRIDA_SEM_PONTO_DE_CORTE).toMatch(/os números descrevem, não diagnosticam/);
  });

  it('viés do alisado (J01): sem o ponto suavizado no contato, o viés do alisado não entra na incerteza (e o valor fica sem medida)', () => {
    const protocolo = protocoloDo('corrida_lateral');
    const fps = FPS, quadroS = 1 / fps;
    const n = 4 * fps;
    const bruto = Array.from({ length: n }, (_, i) => 30 + 10 * Math.sin((2 * Math.PI * i) / 84));
    const joelho = processarSerie(bruto, fps, 0.12);
    const repeticoes: Repeticao[] = [0, 1, 2, 3].map((k) => {
      const a = 40 + k * 84;
      return { numero: k + 1, lado: 'D', inicioI: a, fundoI: a + 26, fimI: a + 84, inicioT: a / fps, fundoT: (a + 26) / fps, fimT: (a + 84) / fps, duracao: 84 / fps, sinalizadores: [] };
    });
    const intacto = calcularMedidas({ protocolo, repeticoes, angulos: { joelho_d: joelho, joelho_e: joelho }, deslocamentos: {}, quadroS });
    const semSuave = { ...joelho, suave: joelho.suave.map((v, i) => (repeticoes.some((r) => r.inicioI === i) ? null : v)) };
    const furado = calcularMedidas({ protocolo, repeticoes, angulos: { joelho_d: semSuave, joelho_e: joelho }, deslocamentos: {}, quadroS });
    const uIntacto = intacto.medidas.find((m) => m.def.id === 'flexao_joelho_contato')?.incerteza.D as number;
    const uFurado = furado.medidas.find((m) => m.def.id === 'flexao_joelho_contato')?.incerteza.D as number;
    expect(furado.medidas.find((m) => m.def.id === 'flexao_joelho_contato')?.valores.D?.every((v) => v === null)).toBe(true);
    expect(uFurado).toBeLessThan(uIntacto * 3);
  });
});
