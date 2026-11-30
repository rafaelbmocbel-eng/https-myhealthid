import { angulosPorQuadro, anguloJoelho, grausDaSerie } from './angulos';
import { janelaEmAmostras, preencherLacunas, suavizar, type Serie } from './suavizar';
import type { Lado, TrilhaPose } from './tipos';
import { estimarDirecao, pontoDoQuadro } from './trilha';

/**
 * Eventos do ciclo (contato inicial do pé e saída do pé do chão), detectados a partir da trilha.
 * São SUGESTÕES: o profissional confere no quadro a quadro e ajusta com `adicionarEvento`, `moverEvento` e `removerEvento`.
 * A resolução é de um quadro (1/fps): a 30 fps são ~33 ms, o que pesa nos tempos curtos da corrida. O erro do método não é de um quadro e
 * não foi medido neste aplicativo; os números da literatura estão no comentário de cada detector.
 */
export interface EventoPasso {
  id: string;
  lado: Lado;
  tipo: 'contato' | 'saida';
  /** Índice do quadro na trilha. */
  i: number;
  t: number;
  /** true enquanto o evento é a sugestão automática; false depois que o profissional o criou ou moveu. */
  sugerido: boolean;
  /** Instante refinado entre quadros (interpolação do pico), só nas sugestões automáticas; as métricas de tempo usam este valor se existir. */
  tFino?: number;
}

/** Instante do evento para as métricas: o refinado, se houver, ou o do quadro. */
export const tempoDoEvento = (e: EventoPasso): number => e.tFino ?? e.t;

export interface OpcoesEventos {
  /** Para onde o paciente anda (+1 direita da imagem). Sem isto é estimado pela orientação dos pés. */
  direcao?: 1 | -1;
  /** Intervalo mínimo entre dois eventos do mesmo tipo e lado, em segundos. */
  distMinS?: number;
}

const DIST_MIN_MARCHA_S = 0.35;
const DIST_MIN_CORRIDA_S = 0.2;
const AMPLITUDE_MIN_PCT_ALTURA = 0.03;
/** Fração da amplitude de altura do calcanhar abaixo do ponto mais baixo que marca o começo do contato (corrida). */
export const LIMIAR_CONTATO = 0.06;

export interface FaixaDaPassada { min: number; max: number }

/** Duração plausível de uma passada na marcha (mesma regra do motor de métricas): fora disso o intervalo é ignorado, não é passada. */
export const PASSADA_MARCHA_S: FaixaDaPassada = { min: 0.6, max: 2.5 };

/**
 * Duração aceita de uma passada na corrida (do contato de um pé ao contato seguinte do mesmo pé): filtro de engenharia, não limite clínico.
 * Vale na aba Métricas e no laudo, uma faixa só. O mínimo de 0,3 s que a aba Métricas tinha deixava passar um passo (de um pé ao outro, cerca de
 * 0,35 s a 170 passos por minuto) quando o modelo troca direita e esquerda e dois contatos seguidos ficam com o mesmo pé; 0,5 s equivale a 240
 * passos por minuto, acima do que um corredor recreativo faz. O máximo de 1,6 s não separa um contato perdido (duas passadas seguidas, cerca de
 * 1,4 s a 170 passos por minuto): quem avisa é a alternância dos pés (um contato a menos deixa dois contatos seguidos do outro pé) e, com
 * passadas suficientes, a duração discrepante.
 */
export const PASSADA_CORRIDA_S: FaixaDaPassada = { min: 0.5, max: 1.6 };

const idDe = (lado: Lado, tipo: EventoPasso['tipo'], i: number) => `${lado}-${tipo}-${i}`;

const percentil = (valores: number[], p: number): number => {
  const v = [...valores].sort((a, b) => a - b);
  const pos = (v.length - 1) * p;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return v[lo] + (v[hi] - v[lo]) * (pos - lo);
};

const finitos = (s: Serie): number[] => Array.from(s).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

/** Preenche lacunas curtas e suaviza levemente: o suficiente para tirar o tremor do detector sem deslocar os picos. */
function prepararSerie(serie: Serie, fps: number): (number | null)[] {
  const cheia = preencherLacunas(serie, Math.max(1, Math.round(0.25 * fps)));
  return suavizar(cheia, janelaEmAmostras(0.12, fps), { metodo: 'savitzky_golay', ordem: 2 });
}

interface Candidato { i: number; v: number }

/**
 * Deslocamento (−0,5 a 0,5 quadro) do pico verdadeiro em relação ao quadro `i`, pela parábola que passa pelo quadro e seus vizinhos.
 * Dá instantes entre quadros: sem isso, dois tempos iguais podem parecer diferentes por até um quadro (6% de um passo a 30 quadros/s).
 */
export function refinarExtremo(serie: Serie, i: number): number {
  const a = serie[i - 1], b = serie[i], c = serie[i + 1];
  if (typeof a !== 'number' || typeof b !== 'number' || typeof c !== 'number') return 0;
  const den = a - 2 * b + c;
  if (!Number.isFinite(den) || Math.abs(den) < 1e-9) return 0;
  return Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den)) + 0;
}

/**
 * Máximos (ou mínimos) locais com distância mínima e proeminência mínima. Em platôs fica o primeiro quadro; picos a menos de
 * meia distância mínima das pontas ficam de fora (a janela de comparação estaria cortada). A proeminência compara o pico com o ponto
 * mais baixo (mais alto, nos mínimos) de cada lado dentro de `alcance` quadros (padrão: a distância mínima).
 */
export function extremosLocais(serie: Serie, tipo: 'max' | 'min', distMin: number, proeminenciaMin: number, alcance = distMin): number[] {
  const s = Array.from(serie, (v) => (typeof v === 'number' && Number.isFinite(v) ? (tipo === 'max' ? v : -v) : null));
  const n = s.length;
  const h = Math.max(1, Math.floor(distMin / 2));
  const L = Math.max(2, Math.floor(alcance));
  const candidatos: Candidato[] = [];
  for (let i = h; i < n - h; i++) {
    const v = s[i];
    if (v === null) continue;
    let ehPico = true;
    for (let j = i - h; j <= i + h && ehPico; j++) {
      const w = s[j];
      if (w === null || j === i) continue;
      if (w > v || (w === v && j < i)) ehPico = false;
    }
    if (!ehPico) continue;
    let minEsq = Infinity, minDir = Infinity;
    for (let j = Math.max(0, i - L); j < i; j++) if (s[j] !== null) minEsq = Math.min(minEsq, s[j] as number);
    for (let j = i + 1; j <= Math.min(n - 1, i + L); j++) if (s[j] !== null) minDir = Math.min(minDir, s[j] as number);
    if (minEsq === Infinity && minDir === Infinity) continue;
    const piso = Math.max(minEsq === Infinity ? -Infinity : minEsq, minDir === Infinity ? -Infinity : minDir);
    if (v - piso >= proeminenciaMin) candidatos.push({ i, v });
  }
  const aceitos: Candidato[] = [];
  for (const c of [...candidatos].sort((a, b) => b.v - a.v)) {
    if (aceitos.every((a) => Math.abs(a.i - c.i) >= distMin)) aceitos.push(c);
  }
  return aceitos.map((c) => c.i).sort((a, b) => a - b);
}

/** Garante a alternância contato → saída em cada lado: de dois eventos iguais seguidos, mantém o mais marcado. */
function alternar(brutos: { i: number; tipo: EventoPasso['tipo']; v: number; d?: number }[]): { i: number; tipo: EventoPasso['tipo']; d?: number }[] {
  const ordem = [...brutos].sort((a, b) => a.i - b.i);
  const saida: { i: number; tipo: EventoPasso['tipo']; v: number; d?: number }[] = [];
  for (const e of ordem) {
    const ult = saida[saida.length - 1];
    if (ult && ult.tipo === e.tipo) {
      if (e.v > ult.v) saida[saida.length - 1] = e;
    } else saida.push(e);
  }
  return saida.map(({ i, tipo, d }) => ({ i, tipo, d }));
}

const montar = (trilha: TrilhaPose, lado: Lado, achados: { i: number; tipo: EventoPasso['tipo']; d?: number }[]): EventoPasso[] =>
  achados.map((a) => ({
    id: idDe(lado, a.tipo, a.i), lado, tipo: a.tipo, i: a.i, t: trilha.quadros[a.i].t, sugerido: true,
    ...(a.d !== undefined ? { tFino: trilha.quadros[a.i].t + a.d / trilha.fps } : {}),
  }));

const ordenar = (lista: EventoPasso[]): EventoPasso[] => [...lista].sort((a, b) => a.i - b.i || (a.lado < b.lado ? -1 : 1));

/**
 * Marcha: o contato inicial é o instante em que o calcanhar chega mais à frente da pelve, e a saída do pé, o instante em que a
 * ponta do pé chega mais atrás — a posição do pé em relação à pelve não depende de a câmera estar parada, acompanhar ou ser esteira
 * (mesma ideia dos métodos puramente cinemáticos de Zeni et al., 2008; PMID 17723303, validados com marcadores, não com pose em vídeo).
 */
export function detectarEventosMarcha(trilha: TrilhaPose, opcoes: OpcoesEventos = {}): EventoPasso[] {
  const d = opcoes.direcao ?? estimarDirecao(trilha);
  const distMin = Math.max(2, Math.round((opcoes.distMinS ?? DIST_MIN_MARCHA_S) * trilha.fps));
  const eventos: EventoPasso[] = [];
  for (const lado of ['D', 'E'] as const) {
    const s = lado.toLowerCase();
    const relativo = (primeiro: string, reserva: string) => trilha.quadros.map((q) => {
      const pelve = pontoDoQuadro(q, 'quadril_medio') ?? pontoDoQuadro(q, `quadril_${s}`);
      const pe = pontoDoQuadro(q, primeiro) ?? pontoDoQuadro(q, reserva);
      return pelve && pe ? d * (pe.x - pelve.x) : null;
    });
    const calcanhar = prepararSerie(relativo(`calcanhar_${s}`, `tornozelo_${s}`), trilha.fps);
    const ponta = prepararSerie(relativo(`pe_${s}`, `tornozelo_${s}`), trilha.fps);
    const vals = finitos(calcanhar);
    if (vals.length < distMin * 2) continue;
    const amplitude = percentil(vals, 0.95) - percentil(vals, 0.05);
    if (amplitude < AMPLITUDE_MIN_PCT_ALTURA * trilha.altura) continue;
    const prom = amplitude * 0.3;
    const brutos = [
      ...extremosLocais(calcanhar, 'max', distMin, prom).map((i) => ({ i, tipo: 'contato' as const, v: calcanhar[i] as number, d: refinarExtremo(calcanhar, i) })),
      ...extremosLocais(ponta, 'min', distMin, prom).map((i) => ({ i, tipo: 'saida' as const, v: -(ponta[i] as number), d: refinarExtremo(ponta, i) })),
    ];
    eventos.push(...montar(trilha, lado, alternar(brutos)));
  }
  return ordenar(eventos);
}

/**
 * Corrida: o contato inicial é o primeiro quadro em que o calcanhar chega à sua posição mais baixa (Fellin et al., 2010; PMID 20478742:
 * mínimo da altura do marcador do calcanhar, com erro absoluto de cerca de 22–25 ms em marcadores), e a saída do pé é o pico de extensão do
 * joelho que antecede a fase de balanço (mesmo estudo: erro de cerca de 5 ms). Esses erros são de marcadores em laboratório: com pontos de
 * pose em vídeo comum o erro deste método ainda não foi medido, e o laudo informa uma incerteza dos tempos (2 quadros ou 20 ms, o maior).
 *
 * Pendência (a definir na validação com vídeo real; sem limite numérico e sem mudar o método): o contato é achado só pelo calcanhar. O melhor
 * método de contato muda com o tipo de pisada (Leitch 2011, PMID 21084195), e em pisada de mediopé ou de antepé o instante pode sair tarde; as
 * medidas lidas no contato (flexão do joelho, tíbia, ângulo do pé, posição do tornozelo) saem então de um instante posterior ao contato. Ainda não há
 * sinal por passada nem alternativa; o profissional confere o contato no quadro a quadro.
 */
export function detectarEventosCorrida(trilha: TrilhaPose, opcoes: OpcoesEventos = {}): EventoPasso[] {
  const d = opcoes.direcao ?? estimarDirecao(trilha);
  const distMin = Math.max(2, Math.round((opcoes.distMinS ?? DIST_MIN_CORRIDA_S) * trilha.fps));
  const eventos: EventoPasso[] = [];
  for (const lado of ['D', 'E'] as const) {
    const s = lado.toLowerCase();
    const altura = prepararSerie(trilha.quadros.map((q) => (pontoDoQuadro(q, `calcanhar_${s}`) ?? pontoDoQuadro(q, `tornozelo_${s}`))?.y ?? null), trilha.fps);
    const vals = finitos(altura);
    if (vals.length < distMin * 2) continue;
    const amplitude = percentil(vals, 0.97) - percentil(vals, 0.03);
    if (amplitude < AMPLITUDE_MIN_PCT_ALTURA * trilha.altura) continue;

    // O calcanhar fica no ponto mais baixo (maior y) durante todo o apoio: o contato é o começo desse trecho.
    const contatos: { i: number; fino: number }[] = extremosLocais(altura, 'max', distMin, amplitude * 0.25, Math.round(0.5 * trilha.fps)).map((pico) => {
      const limite = (altura[pico] as number) - amplitude * LIMIAR_CONTATO;
      let i = pico;
      while (i > 0 && i > pico - distMin && altura[i - 1] !== null && (altura[i - 1] as number) >= limite) i--;
      const antes = i > 0 ? altura[i - 1] : null, aqui = altura[i];
      if (typeof antes === 'number' && typeof aqui === 'number' && aqui > antes) {
        const fino = i - 1 + Math.min(1, Math.max(0, (limite - antes) / (aqui - antes)));
        return { i: Math.round(fino), fino };
      }
      return { i, fino: i };
    });
    for (const c of contatos) {
      eventos.push({ id: idDe(lado, 'contato', c.i), lado, tipo: 'contato', i: c.i, t: trilha.quadros[c.i].t, sugerido: true, tFino: trilha.quadros[c.i].t + (c.fino - c.i) / trilha.fps });
    }

    const joelho = prepararSerie(grausDaSerie(angulosPorQuadro(trilha, anguloJoelho(lado), { direcao: d })), trilha.fps);
    const indicesContato = contatos.map((c) => c.i);
    const passadas = indicesContato.slice(1).map((c, k) => c - indicesContato[k]);
    const tipica = passadas.length ? percentil(passadas, 0.5) : distMin * 4;
    indicesContato.forEach((c, k) => {
      const proximo = k + 1 < indicesContato.length ? indicesContato[k + 1] : Math.min(trilha.quadros.length, c + Math.round(tipica));
      if (k + 1 >= indicesContato.length && trilha.quadros.length - c < tipica * 0.9) return;
      const fim = proximo - 1;
      if (fim - c < 3) return;
      let pico = -1;
      for (let j = Math.max(c + 1, c + Math.floor((fim - c) * 0.15)); j <= fim; j++) {
        const v = joelho[j];
        if (v !== null && (pico < 0 || v > (joelho[pico] as number))) pico = j;
      }
      if (pico < 0) return;
      let apoio = -1;
      for (let j = c; j <= c + Math.floor((pico - c) * 0.5); j++) {
        const v = joelho[j];
        if (v !== null && (apoio < 0 || v > (joelho[apoio] as number))) apoio = j;
      }
      if (apoio < 0) return;
      let saida = -1;
      for (let j = apoio; j <= pico; j++) {
        const v = joelho[j];
        if (v !== null && (saida < 0 || v < (joelho[saida] as number))) saida = j;
      }
      if (saida > c) {
        const d = refinarExtremo(joelho, saida);
        eventos.push({ id: idDe(lado, 'saida', saida), lado, tipo: 'saida', i: saida, t: trilha.quadros[saida].t, sugerido: true, tFino: trilha.quadros[saida].t + d / trilha.fps });
      }
    });
  }
  return ordenar(eventos);
}

// ---------- edição pelo profissional ----------

const limitarIndice = (trilha: TrilhaPose, i: number) => Math.min(trilha.quadros.length - 1, Math.max(0, Math.round(i)));

/** Cria um evento no quadro `i` (substitui um evento igual que já exista no mesmo quadro). */
export function adicionarEvento(lista: EventoPasso[], trilha: TrilhaPose, lado: Lado, tipo: EventoPasso['tipo'], i: number): EventoPasso[] {
  if (!trilha.quadros.length) return lista;
  const k = limitarIndice(trilha, i);
  const id = idDe(lado, tipo, k);
  const sem = lista.filter((e) => e.id !== id);
  return ordenar([...sem, { id, lado, tipo, i: k, t: trilha.quadros[k].t, sugerido: false }]);
}

/** Move um evento para outro quadro (ele deixa de ser sugestão). */
export function moverEvento(lista: EventoPasso[], trilha: TrilhaPose, id: string, novoIndice: number): EventoPasso[] {
  const alvo = lista.find((e) => e.id === id);
  if (!alvo || !trilha.quadros.length) return lista;
  return adicionarEvento(lista.filter((e) => e.id !== id), trilha, alvo.lado, alvo.tipo, novoIndice);
}

export const removerEvento = (lista: EventoPasso[], id: string): EventoPasso[] => lista.filter((e) => e.id !== id);

export const eventosDo = (lista: EventoPasso[], lado: Lado, tipo: EventoPasso['tipo']): EventoPasso[] =>
  lista.filter((e) => e.lado === lado && e.tipo === tipo).sort((a, b) => a.i - b.i);
