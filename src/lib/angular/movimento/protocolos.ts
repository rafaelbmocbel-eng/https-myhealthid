import { anguloDoPe, anguloJoelho, anguloQuadril, anguloTibia, anguloTornozelo, anguloValgo, inclinacaoLateralTronco, inclinacaoTronco, linhaDaPelve } from '../video/angulos';
import { trechoMaximoS } from '../analiseVideo/tempo';
import { LIMIAR_CONTATO } from '../video/eventos';
import { PASSADAS_A_GRAVAR_POR_PE_NA_CORRIDA, TAXA_A_GRAVAR_NA_CORRIDA_FPS, modeloDoGesto, type IdGesto } from '../video/modelos';
import type { Lado } from '../video/tipos';
import { fmtComSuasCasas } from './estatistica';
import { JANELA_SUAVIZACAO_S } from './incerteza';
import { PASSADA_CORRIDA_S, PASSADA_MARCHA_S } from './repeticoes';
import type {
  AchadoDoProtocolo, AchadoIndisponivel, ChaveAchado, DefAchado, DefGatilho, DefMedidaRepeticao, FaseMovimento, GrandezaMedida, IdProtocolo, PassadasDoProtocolo, PlanoCamera,
  Protocolo, TipoGatilho,
} from './tipos';
import { ROTULO_PLANO } from './vocabulario';

/*
 * Catálogo de achados, gatilhos e protocolos (agachamento de lado e de frente, marcha de lado, corrida de lado). É o texto de produto da Etapa 3:
 * quem implementa a análise (M), o laudo (L) e a biblioteca de hipóteses (R) lê daqui e não redefine nada.
 *
 * Princípios (docs/avaliacao-movimento-v3.md): os protocolos DESCREVEM e MEDEM; não treinam, não dão nota e não diagnosticam.
 * Nenhum gatilho usa limite clínico: a incerteza vem do próprio vídeo, a variação vem das repetições e o único limite possível é o
 * que o profissional define e ativa. Todo texto aqui evita o vocabulário de julgamento (ver vocabulario.ts) e só usa caracteres
 * que o PDF consegue imprimir (Latin-1 mais os que o gerador de PDF converte).
 */

// ---------- catálogo de achados ----------

/** Gatilhos dos achados da corrida que comparam um valor por pé: diferença entre os pés, variação entre passadas e passada discrepante (a tendência da primeira para a última não vale em um trecho de poucos segundos). */
const GATILHOS_DA_CORRIDA_POR_PE: TipoGatilho[] = ['assimetria_entre_lados', 'variacao_entre_repeticoes', 'repeticao_discrepante', 'criterio_profissional'];

/**
 * As chaves são fixas e compartilhadas (M gera, L imprime, R tem hipóteses para cada uma). `gatilhos` diz quais regras podem criar
 * o achado; `criterio_profissional` está em todos porque qualquer medida pode receber um critério do profissional (desligado).
 */
export const CATALOGO_ACHADOS: Record<ChaveAchado, DefAchado> = {
  assimetria_flexao_joelho: {
    chave: 'assimetria_flexao_joelho',
    titulo: 'Diferença entre os lados na flexão máxima do joelho',
    oQueCompara: 'Média, entre as repetições, da flexão máxima do joelho direito comparada com a do esquerdo.',
    gatilhos: ['assimetria_entre_lados', 'criterio_profissional'],
    grandeza: 'diferenca_entre_lados',
  },
  assimetria_flexao_quadril: {
    chave: 'assimetria_flexao_quadril',
    titulo: 'Diferença entre os lados na flexão máxima do quadril',
    oQueCompara: 'Média, entre as repetições, da flexão máxima do quadril direito comparada com a do esquerdo.',
    gatilhos: ['assimetria_entre_lados', 'criterio_profissional'],
    grandeza: 'diferenca_entre_lados',
  },
  assimetria_dorsiflexao: {
    chave: 'assimetria_dorsiflexao',
    titulo: 'Diferença entre os lados na dorsiflexão máxima do tornozelo',
    oQueCompara: 'Média, entre as repetições, da dorsiflexão máxima do tornozelo direito comparada com a do esquerdo.',
    gatilhos: ['assimetria_entre_lados', 'criterio_profissional'],
    grandeza: 'diferenca_entre_lados',
  },
  valgo_dinamico: {
    chave: 'valgo_dinamico',
    titulo: 'Valgo dinâmico do joelho: desvio medido na descida',
    oQueCompara: 'Desvio do joelho para dentro em relação à reta quadril–tornozelo, no plano frontal, entre o início e o fundo da repetição, por lado.',
    gatilhos: ['assimetria_entre_lados', 'repeticao_discrepante', 'criterio_profissional'],
    grandeza: 'media_por_lado',
  },
  desvio_lateral_pelve: {
    chave: 'desvio_lateral_pelve',
    titulo: 'Deslocamento lateral da pelve em relação à base de apoio',
    oQueCompara:
      'Posição horizontal do ponto médio dos quadris em relação ao ponto médio dos tornozelos, no ponto mais baixo, em % da base de apoio, menos o mesmo valor em pé no próprio vídeo. Positivo = para o lado direito do paciente.',
    gatilhos: ['assimetria_entre_lados', 'repeticao_discrepante', 'criterio_profissional'],
    grandeza: 'modulo_da_media',
  },
  inclinacao_tronco: {
    chave: 'inclinacao_tronco',
    titulo: 'Inclinação do tronco no ponto mais baixo',
    oQueCompara: 'Inclinação da reta quadril–ombro com a vertical no ponto mais baixo e sua variação entre as repetições.',
    gatilhos: ['variacao_entre_repeticoes', 'repeticao_discrepante', 'criterio_profissional'],
    grandeza: 'media',
  },
  avanco_joelho: {
    chave: 'avanco_joelho',
    titulo: 'Avanço do joelho em relação à ponta do pé (observação medida)',
    oQueCompara: 'Posição horizontal do joelho em relação à ponta do pé no ponto mais baixo, em % do comprimento do pé, por lado.',
    gatilhos: ['variacao_entre_repeticoes', 'repeticao_discrepante', 'criterio_profissional'],
    grandeza: 'media_por_lado',
    criterioDebatido: true,
    notaCriterio:
      'O limite de avanço do joelho além do pé é debatido na literatura: nenhum limite vem definido e o critério fica desligado. O número é uma observação medida; só vira veredito se o profissional definir e ativar um critério.',
  },
  variacao_profundidade: {
    chave: 'variacao_profundidade',
    titulo: 'Variação da profundidade entre as repetições',
    oQueCompara: 'Desvio-padrão, entre as repetições, da profundidade atingida no ponto mais baixo.',
    gatilhos: ['variacao_entre_repeticoes', 'repeticao_discrepante', 'criterio_profissional'],
    grandeza: 'desvio_padrao',
  },
  tendencia_na_serie: {
    chave: 'tendencia_na_serie',
    titulo: 'Mudança de uma medida da primeira para a última repetição',
    oQueCompara: 'Última repetição menos a primeira, para uma medida do protocolo, por lado quando a medida é por lado.',
    gatilhos: ['tendencia_primeira_ultima', 'criterio_profissional'],
    grandeza: 'tendencia',
  },
  assimetria_tempo_apoio: {
    chave: 'assimetria_tempo_apoio',
    titulo: 'Diferença entre os lados no tempo de apoio',
    oQueCompara: 'Média do tempo de apoio (do contato inicial à saída do pé) nas passadas do pé direito comparada com a das passadas do pé esquerdo.',
    gatilhos: ['assimetria_entre_lados', 'criterio_profissional'],
    grandeza: 'diferenca_entre_lados',
  },
  assimetria_flexao_joelho_marcha: {
    chave: 'assimetria_flexao_joelho_marcha',
    titulo: 'Diferença entre os lados no pico de flexão do joelho no balanço',
    oQueCompara: 'Média do pico de flexão do joelho na fase de balanço nas passadas do pé direito comparada com a das passadas do pé esquerdo.',
    gatilhos: ['assimetria_entre_lados', 'criterio_profissional'],
    grandeza: 'diferenca_entre_lados',
  },
  assimetria_amplitude_quadril: {
    chave: 'assimetria_amplitude_quadril',
    titulo: 'Diferença entre os lados na amplitude do quadril',
    oQueCompara: 'Média da amplitude de flexão e extensão do quadril ao longo da passada, nas passadas do pé direito comparada com a das passadas do pé esquerdo.',
    gatilhos: ['assimetria_entre_lados', 'criterio_profissional'],
    grandeza: 'diferenca_entre_lados',
  },
  inclinacao_tronco_marcha: {
    chave: 'inclinacao_tronco_marcha',
    titulo: 'Inclinação do tronco durante a passada',
    oQueCompara: 'Média da inclinação da reta quadril–ombro com a vertical ao longo de cada passada e sua variação entre as passadas.',
    // Sem trecho em pé não há como medir o jitter correlacionado do detector: com ruído desse tipo quase todo vídeo simétrico gerava
    // 'variação do tronco' (revisão da Etapa 3). A medida segue na tabela; só vira achado por critério do profissional até a validação com vídeo real.
    gatilhos: ['criterio_profissional'],
    grandeza: 'media',
  },
  assimetria_tempo_contato_corrida: {
    chave: 'assimetria_tempo_contato_corrida',
    titulo: 'Diferença entre os lados no tempo de contato',
    oQueCompara: 'Média do tempo de contato (do contato inicial à saída do pé) nas passadas do pé direito comparada com a das passadas do pé esquerdo.',
    gatilhos: ['assimetria_entre_lados', 'criterio_profissional'],
    grandeza: 'diferenca_entre_lados',
  },
  assimetria_flexao_joelho_apoio_corrida: {
    chave: 'assimetria_flexao_joelho_apoio_corrida',
    titulo: 'Diferença entre os lados no pico de flexão do joelho no apoio',
    oQueCompara:
      'Média, nas passadas de cada pé, do pico de flexão do joelho entre o contato e a saída do pé, e da excursão (pico menos o valor no contato), comparadas entre os lados.',
    gatilhos: ['assimetria_entre_lados', 'criterio_profissional'],
    grandeza: 'diferenca_entre_lados',
  },
  assimetria_extensao_quadril_corrida: {
    chave: 'assimetria_extensao_quadril_corrida',
    titulo: 'Diferença entre os lados na extensão do quadril no apoio',
    oQueCompara:
      'Média, nas passadas de cada pé, do pico de extensão do quadril no apoio e da amplitude do quadril na passada, comparadas entre os lados.',
    gatilhos: ['assimetria_entre_lados', 'criterio_profissional'],
    grandeza: 'diferenca_entre_lados',
  },
  padrao_contato_pe_corrida: {
    chave: 'padrao_contato_pe_corrida',
    titulo: 'Medidas do contato inicial do pé: ângulo do pé, da tíbia e flexão do joelho',
    oQueCompara: 'Valor de cada medida no contato inicial, por pé, e sua variação entre as passadas.',
    gatilhos: GATILHOS_DA_CORRIDA_POR_PE,
    grandeza: 'media_por_lado',
  },
  posicao_pe_contato_corrida: {
    chave: 'posicao_pe_contato_corrida',
    titulo: 'Posição do tornozelo em relação ao quadril no contato (observação do sobrepasso)',
    oQueCompara:
      'Distância horizontal, com sinal, entre o tornozelo e o quadril no contato inicial, em % do comprimento da perna; positivo = tornozelo à frente do quadril.',
    gatilhos: GATILHOS_DA_CORRIDA_POR_PE,
    grandeza: 'media_por_lado',
    criterioDebatido: true,
    notaCriterio:
      'O sobrepasso é descrito na literatura por uma regra visual (a linha vertical do maléolo cair à frente da pelve) e não por um limite validado numa medida contínua: nenhum limite vem definido e o critério fica desligado. O número é uma observação medida; só vira veredito se o profissional definir e ativar um critério.',
  },
  inclinacao_tronco_corrida: {
    chave: 'inclinacao_tronco_corrida',
    titulo: 'Inclinação do tronco no apoio e no contato',
    oQueCompara: 'Média da inclinação da reta quadril–ombro com a vertical no apoio, no contato, e sua variação entre as passadas.',
    // Sem trecho em pé não há como medir o jitter correlacionado do detector, como na marcha: a medida segue na tabela e só vira achado por critério do profissional.
    gatilhos: ['criterio_profissional'],
    grandeza: 'media',
  },
};

export const CHAVES_ACHADO = Object.keys(CATALOGO_ACHADOS) as ChaveAchado[];

export const ehChaveAchado = (chave: string): chave is ChaveAchado => Object.prototype.hasOwnProperty.call(CATALOGO_ACHADOS, chave);

export function achadoDoCatalogo(chave: ChaveAchado): DefAchado {
  return CATALOGO_ACHADOS[chave];
}

// ---------- gatilhos ----------

/*
 * Notação das regras: para uma medida e um lado, v1..vn são os valores das repetições COM valor; u é a incerteza de um valor
 * (MedidaPorRepeticao.incerteza); dp é o desvio-padrão amostral (n − 1) dos v. `minimoRepeticoes` é decisão de engenharia, para
 * a estatística não oscilar com 1 ou 2 valores; não é limite clínico. Abaixo dele o gatilho simplesmente não é avaliado.
 */
/**
 * Fator de múltiplas comparações das regras (c) e (d). Cada vídeo compara cerca de dez medidas; com o limite simples (raiz(2) × u na
 * tendência, u no desvio da repetição) mais de uma em cada cinco séries de repetições idênticas e só ruído disparava uma delas (medido com
 * 60 sementes e ruído branco de 1 e 2 px). Com 2, isso cai a 0 com ruído branco, e uma tendência de 15° no joelho ainda passa com folga.
 * Não é limite clínico; vale só como correção estatística e aparece no texto das regras.
 */
export const FATOR_MULTIPLAS_COMPARACOES = 2;

export const GATILHOS: Record<TipoGatilho, DefGatilho> = {
  assimetria_entre_lados: {
    tipo: 'assimetria_entre_lados',
    nome: 'Diferença entre os lados maior que a incerteza e que a variação entre repetições',
    regra:
      'Compara a média do lado D com a do lado E. Dispara quando |média D − média E| é maior que a incerteza da diferença, raiz(uD² + uE²), ' +
      'e também maior que o maior dos dois desvios-padrão entre repetições (dpD e dpE). Em medidas sem par D/E (deslocamento lateral da pelve) ' +
      'usa |média|, a incerteza u e o desvio-padrão da própria medida. Nenhum limite clínico entra na regra.',
    minimoRepeticoes: 3,
  },
  variacao_entre_repeticoes: {
    tipo: 'variacao_entre_repeticoes',
    nome: 'Variação entre repetições maior que a incerteza',
    regra: 'Dispara quando o desvio-padrão entre as repetições, calculado por lado, é maior que a incerteza u de um valor da medida.',
    minimoRepeticoes: 3,
  },
  tendencia_primeira_ultima: {
    tipo: 'tendencia_primeira_ultima',
    nome: 'Mudança da primeira para a última repetição maior que a incerteza',
    regra:
      'Toma a primeira e a última repetição com valor, por lado. Dispara quando |última − primeira| é maior que 2 × a incerteza da diferença entre ' +
      'dois valores, 2 × raiz(2) × u. O 2 extra compensa as várias medidas comparadas num mesmo vídeo (cerca de dez); sem ele, ruído sozinho ' +
      'disparava a tendência em mais de uma em cada cinco séries de repetições idênticas. O sinal da diferença é mantido no achado ' +
      '(positivo = a medida aumentou).',
    minimoRepeticoes: 3,
  },
  repeticao_discrepante: {
    tipo: 'repeticao_discrepante',
    nome: 'Repetição discrepante em relação à mediana',
    regra:
      'Escore z modificado (Iglewicz e Hoaglin, 1993): M = 0,6745 × (valor − mediana) ÷ MAD, com MAD = mediana de |valor − mediana|. ' +
      'Dispara para a repetição com |M| maior que 3,5 e |valor − mediana| maior que 2 × u (o 2 compensa as várias medidas comparadas ' +
      'num mesmo vídeo, como na tendência). Se MAD = 0, não é avaliado. É um critério estatístico de valor atípico, não um limite clínico.',
    minimoRepeticoes: 5,
  },
  criterio_profissional: {
    tipo: 'criterio_profissional',
    nome: 'Critério definido pelo profissional',
    regra:
      'Compara a grandeza natural do achado com o limite que o profissional definiu e ativou. O intervalo valor ± incerteza decide: se todo ele cumpre ' +
      'o critério, dentro do critério; se nenhum ponto cumpre, fora do critério; se o limite cai dentro do intervalo, no limite. O critério nasce ' +
      'desligado, sem valor presumido, e só vale com o nome de quem o definiu.',
    minimoRepeticoes: 1,
  },
};

// ---------- incerteza estimada do vídeo ----------

/**
 * Como a incerteza de UM valor é estimada, por grandeza. Todas vêm do próprio vídeo (empíricas); nenhuma é tolerância fixa em graus.
 * O texto vai para o método do laudo, então M implementa exatamente isto.
 */
export const FORMULAS_INCERTEZA: Record<GrandezaMedida, string> = {
  angulo:
    'Ângulos: u = 2 × raiz( soma((bruto − suavizado)²) ÷ (n − 1) ) × c, em que 2 é o fator de cobertura (cerca de 95% se o erro for gaussiano), ' +
    'a soma percorre as n amostras das janelas em que a medida é lida e em que a série bruta e a suavizada têm valor, e c ≥ 1 mede o quanto o ruído ' +
    'do detector é mais lento que um ruído branco (nos trechos em pé do vídeo: desvio-padrão da série suavizada ÷ resíduo, dividido pelo valor esperado ' +
    'para ruído branco; c = 1 sem trecho em pé). Onde há trecho em pé, u também nunca fica abaixo de 2 × o desvio-padrão da série suavizada nesses ' +
    'trechos, onde o ângulo verdadeiro é constante. u nunca é informado abaixo do último dígito exibido (0,1° ou 0,1%). ' +
    'Cada medida usa a série da sua articulação, e a incerteza angular geral do vídeo é a mediana de u entre as séries angulares do protocolo.',
  deslocamento:
    'Deslocamentos: o mesmo cálculo (fator de cobertura 2, resíduo bruto − suavizado, fator de coloração c e piso medido em pé), ' +
    'feito sobre a série normalizada da própria medida (por exemplo, % da coxa).',
  tempo: 'Tempos: u = n ÷ taxa efetiva da trilha, com n em quadros.',
};

/**
 * Piso, em milissegundos, da incerteza dos tempos de contato e de saída do pé na corrida: vale o maior entre este piso e dois quadros,
 * até a validação própria medir o erro do método (a literatura com marcadores dá 22 a 25 ms para o contato; ver `TEMPO_DAS_LIMITACOES`).
 */
export const PISO_DO_TEMPO_DA_CORRIDA_MS = 20;

/**
 * Taxa efetiva mínima, em quadros por segundo, para avaliar o achado de diferença no tempo de contato. É escolha do aplicativo, apoiada em Mundt 2024
 * (PMID 38984681: 100 Hz como mínimo para detectar os eventos com um método de marcadores aplicado a vídeo 2D) e em Souza 2016 (PMID 26616185:
 * câmeras de 120 Hz ou mais): abaixo disso um quadro vale mais de 10 ms e a diferença entre os pés cabe no erro do instante dos eventos.
 */
export const TAXA_MINIMA_DO_TEMPO_DE_CONTATO_FPS = 100;

/**
 * Passadas da corrida de lado: a faixa é a mesma da aba Métricas (`PASSADA_CORRIDA_S`), a incerteza dos tempos vale o maior entre dois quadros e o
 * piso em milissegundos, e o aviso de passadas por pé recomenda 7 (Dingenen 2018, PMID 30005426: a média de pelo menos 7 passos). O texto das
 * limitações do tempo (`tempoDaLimitacaoDeCorrida`) é gerado deste objeto.
 */
export const PASSADAS_DA_CORRIDA_LATERAL: PassadasDoProtocolo = {
  eventos: 'corrida_lateral', duracaoMinS: PASSADA_CORRIDA_S.min, duracaoMaxS: PASSADA_CORRIDA_S.max, quadrosDeIncertezaDoTempo: 2,
  pisoDeIncertezaDoTempoMs: PISO_DO_TEMPO_DA_CORRIDA_MS, passadasPorPeRecomendadas: 7,
};

/** Texto por tipo de repetição: agachamento (repetição em pé) ou passadas, que na marcha e na corrida têm erro de tempo diferente. */
type TipoDeTexto = 'agachamento' | 'marcha' | 'corrida';

const DETALHE_DO_TEMPO_FIXO = {
  agachamento:
    'Na duração da repetição do agachamento, n = 2 (o fator de cobertura sobre o erro de um quadro: o início e o fim vêm do cruzamento de um nível numa série ruidosa).',
  marcha: 'Nos eventos da marcha, n = 1 (contato e saída do pé têm o instante refinado entre quadros).',
};

/** O texto do tempo depende de como o protocolo acha os eventos; na corrida os números vêm do protocolo, para o texto não divergir do motor. */
function detalheDoTempo(p: Protocolo): string {
  const passadas = p.passadas;
  if (!passadas) return DETALHE_DO_TEMPO_FIXO.agachamento;
  if (passadas.eventos === 'marcha') return DETALHE_DO_TEMPO_FIXO.marcha;
  const piso = passadas.pisoDeIncertezaDoTempoMs;
  const nuncaAbaixo = piso ? `, e u nunca fica abaixo de ${String(piso).replace('.', ',')} ms` : '';
  return `Nos eventos da corrida, n = ${passadas.quadrosDeIncertezaDoTempo}${nuncaAbaixo} (o erro do método que sugere o contato e a saída do pé ainda não foi medido neste aplicativo).`;
}

const descricaoDaIncertezaDe = (semTrechoEmPe: string): string =>
  'Estimada do próprio vídeo, pelo quanto a série bruta se afasta da suavizada e, nos agachamentos, pelo quanto a série oscila nos trechos em pé. ' +
  'É um piso, não um intervalo de confiança: não capta erro sistemático do detector (um ponto deslocado de forma constante, por exemplo) nem o efeito ' +
  `da perspectiva e, ${semTrechoEmPe}, só enxerga o ruído rápido entre quadros, de modo que uma oscilação lenta dos pontos pode ` +
  'aparecer como variação entre passadas.';

const ehProtocoloDeCorrida = (p: Protocolo): boolean => !!p.passadas && p.passadas.eventos !== 'marcha';

/** Texto do agachamento e da marcha; o da corrida é `descricaoDaIncerteza(p)`. */
export const DESCRICAO_INCERTEZA = descricaoDaIncertezaDe('na marcha, que não tem trecho em pé');

const DESCRICAO_INCERTEZA_CORRIDA = descricaoDaIncertezaDe('na corrida, que não tem trecho em pé');

/**
 * Medida lida no instante de um evento (o primeiro marco da fase): o valor lido muda com o erro do instante do evento. Vale para o valor no
 * marco e para a excursão desde o início, que subtrai o valor lido no marco. Os extremos e a média da janela ficam de fora: perto do extremo a
 * série quase não muda, e a borda da janela pouco pesa na média.
 */
export const lidaNoInstanteDeUmEvento = (def: DefMedidaRepeticao): boolean =>
  def.grandeza !== 'tempo' && (def.extracao === 'valor_no_marco' || def.extracao === 'excursao_desde_o_inicio');

/**
 * A incerteza das medidas lidas num evento soma o erro do instante do evento só nos protocolos de corrida (Mundt 2024: errar o contato em 20 ms
 * mudou o ângulo do joelho em até 20°). A marcha e o agachamento mantêm a incerteza que já tinham.
 */
export function somaErroDoInstanteDoEvento(p: Protocolo): boolean {
  return ehProtocoloDeCorrida(p);
}

const JANELA_DO_VALOR_LIDO_TEXTO = `${String(JANELA_SUAVIZACAO_S).replace('.', ',')} s`;

const ERRO_DO_INSTANTE_NA_FORMULA =
  'Nas medidas lidas no instante de um evento do pé (o valor no contato e a excursão a partir dele), u soma, em quadratura, dois termos: u_total = raiz( u² + d² + v² ). ' +
  'O termo d é o erro do instante do evento: o quanto o valor lido muda quando o instante do evento anda até u_tempo para qualquer lado ' +
  '(o maior |valor no instante deslocado − valor no instante|, com o deslocamento de no máximo u_tempo para cada lado, na série suavizada; ' +
  'numa série que muda em linha reta, |variação do valor por segundo| × u_tempo), em que u_tempo é a incerteza dos tempos informada acima. ' +
  `O termo v é o viés do alisado: o valor lido sai da série suavizada (janela de ${JANELA_DO_VALOR_LIDO_TEXTO}), que arredonda a quina do contato, e v é |valor bruto − valor suavizado| no quadro do evento, ` +
  'com o valor bruto sem nenhuma suavização. ' +
  'Tanto d quanto v são calculados em cada passada completa do pé, e a incerteza usa a mediana delas. ' +
  'Sem estes termos, um evento fora do lugar ou uma quina alisada deixariam o valor lido mais longe do valor da série do que a incerteza informada. ' +
  'O valor lido continua sendo o da série suavizada, isto é, sai alisado; a incerteza informada inclui esse viés, mas não corrige o valor. ' +
  'O valor bruto de um quadro leva também o ruído desse quadro, que já está em u, então v alarga um pouco a incerteza mesmo onde não há quina.';

/** O texto de "o que a incerteza é e o que não é" do protocolo: só a corrida cita a corrida, para os laudos da marcha e do agachamento não mudarem. */
export const descricaoDaIncerteza = (p: Protocolo): string => (ehProtocoloDeCorrida(p) ? DESCRICAO_INCERTEZA_CORRIDA : DESCRICAO_INCERTEZA);

/** Texto da fórmula da incerteza para um protocolo: só as grandezas que ele realmente usa, na ordem angulo, deslocamento, tempo. */
export function formulaDaIncerteza(p: Protocolo): string {
  const comErroDoInstante = somaErroDoInstanteDoEvento(p) && p.medidas.some(lidaNoInstanteDeUmEvento);
  const usadas = new Set(p.medidas.map((m) => m.grandeza));
  // O trecho do erro do instante cita u_tempo: a frase dos tempos, que o define, sai também no protocolo sem medida de tempo.
  if (comErroDoInstante) usadas.add('tempo');
  const base = (['angulo', 'deslocamento', 'tempo'] as const)
    .filter((g) => usadas.has(g))
    .map((g) => (g === 'tempo' ? `${FORMULAS_INCERTEZA.tempo} ${detalheDoTempo(p)}` : FORMULAS_INCERTEZA[g]))
    .join(' ');
  return comErroDoInstante ? `${base} ${ERRO_DO_INSTANTE_NA_FORMULA}` : base;
}

// ---------- limitações ----------

const QUADROS_POR_EXTENSO: Record<PassadasDoProtocolo['quadrosDeIncertezaDoTempo'], string> = { 1: 'um quadro', 2: 'dois quadros' };

/** Limitação dos tempos da corrida, montada dos números do protocolo (quadros e piso em milissegundos) para o texto não divergir do motor. */
export function tempoDaLimitacaoDeCorrida(passadas: PassadasDoProtocolo): string {
  const n = passadas.quadrosDeIncertezaDoTempo;
  const piso = passadas.pisoDeIncertezaDoTempoMs;
  const incerteza = piso === undefined
    ? `A incerteza informada para os tempos é de ${QUADROS_POR_EXTENSO[n]} (${n} ÷ taxa efetiva do vídeo).`
    : `A incerteza informada para os tempos é a maior entre ${QUADROS_POR_EXTENSO[n]} (${n} ÷ taxa efetiva do vídeo) e ${fmtComSuasCasas(piso)} ms.`;
  return (
    'Os instantes de contato e de saída do pé são sugestões, e o erro do método não foi medido neste aplicativo; em laboratório, com marcadores, o contato pela altura do calcanhar teve ' +
    `erro absoluto de cerca de 22 a 25 ms (Fellin 2010). ${incerteza} ` +
    `Tempos de contato pedem 100 a 120 quadros por segundo ou mais (Mundt 2024; Souza 2016): o corte de ${TAXA_MINIMA_DO_TEMPO_DE_CONTATO_FPS} quadros por segundo é escolha do aplicativo, ` +
    'e abaixo dele o achado de diferença no tempo de contato não é avaliado.'
  );
}

const TEMPO_DAS_LIMITACOES: Record<TipoDeTexto, string> = {
  agachamento:
    'O ponto mais baixo, o início e o fim de cada repetição são achados na série suavizada, e a duração da repetição tem incerteza de dois quadros (2 ÷ taxa efetiva do vídeo).',
  marcha: 'Os eventos de contato e de saída do pé e os tempos têm erro de um quadro (1 ÷ taxa efetiva do vídeo).',
  corrida: tempoDaLimitacaoDeCorrida(PASSADAS_DA_CORRIDA_LATERAL),
};

const INCERTEZA_DAS_LIMITACOES: Record<TipoDeTexto, string> = {
  agachamento:
    'A incerteza estimada é um piso: vem do resíduo entre a série bruta e a suavizada e da oscilação da série nos trechos em pé; não capta erro sistemático do detector.',
  marcha:
    'A incerteza estimada é um piso: vem só do resíduo entre a série bruta e a suavizada (não há trecho em pé na marcha para medir a oscilação lenta dos pontos); não capta erro sistemático do detector, e uma oscilação lenta pode aparecer como variação entre passadas.',
  corrida:
    'A incerteza estimada é um piso: vem só do resíduo entre a série bruta e a suavizada (não há trecho em pé na corrida para medir a oscilação lenta dos pontos); não capta erro sistemático do detector, e uma oscilação lenta pode aparecer como diferença ou variação entre passadas.',
};

/** Limitações comuns a todo protocolo do tipo: o protocolo acrescenta as suas. Corrida: `limitacoesComuns('corrida')`. */
export const limitacoesComuns = (g: TipoDeTexto): string[] => {
  return [
    'A medida é feita em duas dimensões e só vale no plano filmado: o movimento fora desse plano (rotação, profundidade) não é captado e altera os ângulos.',
    'A câmera precisa estar nivelada e parada: a inclinação da imagem soma um valor fixo à inclinação do tronco e desloca o avanço do joelho, a profundidade e o deslocamento da pelve, e pés fora do eixo também alteram essas medidas.',
    TEMPO_DAS_LIMITACOES[g],
    'Diferença menor que a incerteza estimada do próprio vídeo não é tratada como achado.',
    'O modelo de pose estima as articulações pela imagem: não mede a curvatura da coluna (inclusive a lombar) nem a rotação da pelve, e roupa larga, oclusão e pouca luz reduzem a confiabilidade dos pontos.',
    INCERTEZA_DAS_LIMITACOES[g],
    'Os achados descrevem medidas. As hipóteses de fatores contribuintes são para o profissional confirmar na avaliação presencial e não são diagnóstico.',
  ];
};

// ---------- fases ----------

const FASES_AGACHAMENTO: FaseMovimento[] = [
  { id: 'repeticao', nome: 'Repetição inteira', descricao: 'Do início da descida ao fim da subida.', de: 'inicio', ate: 'fim' },
  { id: 'descida', nome: 'Descida', descricao: 'Do início da descida até o ponto mais baixo.', de: 'inicio', ate: 'fundo' },
  { id: 'fundo', nome: 'Ponto mais baixo', descricao: 'Instante do ponto mais baixo da repetição.', de: 'fundo', ate: 'fundo' },
  { id: 'subida', nome: 'Subida', descricao: 'Do ponto mais baixo ao fim da subida.', de: 'fundo', ate: 'fim' },
];

const FASES_MARCHA: FaseMovimento[] = [
  { id: 'passada', nome: 'Passada', descricao: 'Do contato inicial de um pé ao contato seguinte do mesmo pé.', de: 'inicio', ate: 'fim' },
  { id: 'apoio', nome: 'Apoio', descricao: 'Do contato inicial à saída do pé.', de: 'inicio', ate: 'fundo' },
  { id: 'balanco', nome: 'Balanço', descricao: 'Da saída do pé ao contato seguinte do mesmo pé.', de: 'fundo', ate: 'fim' },
];

const FASES_CORRIDA: FaseMovimento[] = [
  { id: 'passada', nome: 'Passada', descricao: 'Do contato inicial de um pé ao contato seguinte do mesmo pé.', de: 'inicio', ate: 'fim' },
  { id: 'contato', nome: 'Contato inicial', descricao: 'Instante do contato inicial do pé.', de: 'inicio', ate: 'inicio' },
  { id: 'apoio', nome: 'Apoio', descricao: 'Do contato inicial à saída do pé.', de: 'inicio', ate: 'fundo' },
  { id: 'balanco', nome: 'Balanço e voo', descricao: 'Da saída do pé ao contato seguinte do mesmo pé.', de: 'fundo', ate: 'fim' },
];

// ---------- medidas ----------

const DURACAO_REPETICAO: DefMedidaRepeticao = {
  id: 'duracao_repeticao', nome: 'Duração da repetição', unidade: 's', porLado: false, fase: 'repeticao', extracao: 'duracao', grandeza: 'tempo', planoCamera: 'lateral',
  formula: 'tempo entre o início e o fim da repetição',
};

const MEDIDAS_AGACHAMENTO_LATERAL: DefMedidaRepeticao[] = [
  {
    id: 'flexao_joelho_max', nome: 'Flexão máxima do joelho', unidade: '°', porLado: true, fase: 'repeticao', extracao: 'maximo', grandeza: 'angulo', planoCamera: 'lateral',
    formula: 'maior flexão do joelho (ângulo quadril–joelho–tornozelo; 0° = estendido) entre o início e o fim da repetição',
  },
  {
    id: 'flexao_quadril_max', nome: 'Flexão máxima do quadril', unidade: '°', porLado: true, fase: 'repeticao', extracao: 'maximo', grandeza: 'angulo', planoCamera: 'lateral',
    formula: 'maior flexão do quadril (ângulo ombro–quadril–joelho; 0° = em pé, positivo = coxa à frente do tronco) entre o início e o fim da repetição',
  },
  {
    id: 'dorsiflexao_max', nome: 'Dorsiflexão máxima do tornozelo', unidade: '°', porLado: true, fase: 'repeticao', extracao: 'maximo', grandeza: 'angulo', planoCamera: 'lateral',
    formula: 'maior dorsiflexão do tornozelo (ângulo entre a perna e o eixo do pé, contado a partir do neutro de 90°; positivo = dorsiflexão) entre o início e o fim da repetição',
  },
  {
    id: 'inclinacao_tronco_fundo', nome: 'Inclinação do tronco no ponto mais baixo', unidade: '°', porLado: false, fase: 'fundo', extracao: 'valor_no_marco', grandeza: 'angulo', planoCamera: 'lateral',
    formula: 'inclinação da reta quadril–ombro com a vertical no ponto mais baixo; positivo = tronco inclinado para a frente',
  },
  {
    id: 'avanco_joelho_fundo', nome: 'Avanço do joelho em relação à ponta do pé', unidade: '% do comprimento do pé', porLado: true, fase: 'fundo', extracao: 'valor_no_marco', grandeza: 'deslocamento', planoCamera: 'lateral',
    formula:
      '(posição horizontal do joelho − posição horizontal da ponta do pé) × direção ÷ comprimento do pé (calcanhar–ponta) × 100, no ponto mais baixo; ' +
      'direção = +1 se o paciente está virado para a direita da imagem e −1 se para a esquerda; positivo = joelho à frente da ponta do pé',
  },
  {
    id: 'profundidade_quadril', nome: 'Profundidade (quadril em relação ao joelho)', unidade: '% da coxa', porLado: false, fase: 'fundo', extracao: 'valor_no_marco', grandeza: 'deslocamento', planoCamera: 'lateral',
    formula:
      'distância vertical do quadril abaixo do joelho ÷ comprimento da coxa (quadril–joelho) × 100, no ponto mais baixo, média dos dois lados; ' +
      '0 = quadril na altura do joelho, positivo = quadril abaixo do joelho, negativo = acima',
  },
  DURACAO_REPETICAO,
];

const MEDIDAS_AGACHAMENTO_FRONTAL: DefMedidaRepeticao[] = [
  {
    id: 'valgo_joelho_max', nome: 'Valgo máximo do joelho na descida', unidade: '°', porLado: true, fase: 'descida', extracao: 'maximo', grandeza: 'angulo', planoCamera: 'frontal',
    formula:
      'maior ângulo de valgo (desvio do joelho em relação à reta quadril–tornozelo no plano frontal; positivo = joelho para dentro, em direção ao outro quadril) ' +
      'entre o início e o ponto mais baixo da repetição',
  },
  {
    id: 'desvio_lateral_pelve_fundo', nome: 'Deslocamento lateral da pelve no ponto mais baixo', unidade: '% da base de apoio', porLado: false, fase: 'fundo', extracao: 'valor_no_marco', grandeza: 'deslocamento', planoCamera: 'frontal',
    formula:
      '(posição horizontal do ponto médio dos quadris − posição horizontal do ponto médio dos tornozelos) ÷ distância horizontal entre os tornozelos × 100, no ponto mais baixo, ' +
      'menos o mesmo valor em pé (mediana dos quadros fora das repetições; sem eles, a mediana dos valores no início das repetições), para a inclinação da câmera e a postura inicial dos pés não entrarem como deslocamento; ' +
      'positivo = pelve deslocada para o lado direito do paciente, negativo = para o esquerdo (o sentido vem da posição relativa dos quadris D e E na imagem)',
  },
  {
    id: 'descida_pelve', nome: 'Descida da pelve', unidade: '% da altura do quadril em pé', porLado: false, fase: 'descida', extracao: 'amplitude', grandeza: 'deslocamento', planoCamera: 'frontal',
    formula:
      '(maior − menor posição vertical do ponto médio dos quadris entre o início e o ponto mais baixo) ÷ distância vertical entre o ponto médio dos quadris e o ponto médio dos tornozelos ' +
      'no início da repetição × 100',
  },
  { ...DURACAO_REPETICAO, planoCamera: 'frontal' },
];

const MEDIDAS_MARCHA_LATERAL: DefMedidaRepeticao[] = [
  {
    id: 'tempo_apoio', nome: 'Tempo de apoio', unidade: 's', porLado: true, fase: 'apoio', extracao: 'duracao', grandeza: 'tempo', planoCamera: 'lateral',
    formula: 'tempo entre o contato inicial e a saída do mesmo pé (eventos sugeridos e conferidos pelo profissional)',
  },
  {
    id: 'flexao_joelho_pico_balanco', nome: 'Pico de flexão do joelho no balanço', unidade: '°', porLado: true, fase: 'balanco', extracao: 'maximo', grandeza: 'angulo', planoCamera: 'lateral',
    formula: 'maior flexão do joelho do pé que define a passada (0° = estendido) entre a saída do pé e o contato seguinte',
  },
  {
    id: 'amplitude_quadril', nome: 'Amplitude do quadril na passada', unidade: '°', porLado: true, fase: 'passada', extracao: 'amplitude', grandeza: 'angulo', planoCamera: 'lateral',
    formula: 'maior − menor flexão do quadril (ombro–quadril–joelho, assinada) do pé que define a passada, entre dois contatos consecutivos',
  },
  {
    id: 'inclinacao_tronco_media', nome: 'Inclinação do tronco na passada', unidade: '°', porLado: false, fase: 'passada', extracao: 'media', grandeza: 'angulo', planoCamera: 'lateral',
    formula: 'média da inclinação da reta quadril–ombro com a vertical ao longo da passada; positivo = tronco inclinado para o lado em que o paciente caminha',
  },
  {
    id: 'duracao_passada', nome: 'Duração da passada', unidade: 's', porLado: true, fase: 'passada', extracao: 'duracao', grandeza: 'tempo', planoCamera: 'lateral',
    formula: 'tempo entre dois contatos consecutivos do mesmo pé',
  },
];

/**
 * Medidas da corrida de lado (docs/avaliacao-movimento-v3.md). Cada uma diz a fase, a extração e o sinal. Nenhuma tem referência descritiva
 * verificada para adultos corredores nem ponto de corte; "apoio médio" não é marco do aplicativo, então as medidas usam o contato, o pico ou a média do apoio.
 */
const MEDIDAS_CORRIDA_LATERAL: DefMedidaRepeticao[] = [
  {
    id: 'tempo_contato', nome: 'Tempo de contato', unidade: 's', porLado: true, fase: 'apoio', extracao: 'duracao', grandeza: 'tempo', planoCamera: 'lateral',
    formula: 'tempo entre o contato inicial e a saída do mesmo pé, com o instante de cada evento refinado entre quadros (eventos sugeridos e conferidos pelo profissional)',
  },
  {
    id: 'duracao_passada', nome: 'Duração da passada', unidade: 's', porLado: true, fase: 'passada', extracao: 'duracao', grandeza: 'tempo', planoCamera: 'lateral',
    formula: 'tempo entre dois contatos consecutivos do mesmo pé',
  },
  {
    id: 'inclinacao_tronco_contato', nome: 'Inclinação do tronco no contato', unidade: '°', porLado: false, fase: 'contato', extracao: 'valor_no_marco', grandeza: 'angulo', planoCamera: 'lateral',
    formula:
      'inclinação da reta quadril–ombro (pontos médios dos quadris e dos ombros; sem um dos lados, o lado disponível) com a vertical, no instante do contato inicial; ' +
      'positivo = ombro à frente do quadril, na direção da corrida; é a reta quadril–ombro, não a curvatura da coluna',
  },
  {
    id: 'inclinacao_tronco_apoio', nome: 'Inclinação do tronco no apoio', unidade: '°', porLado: false, fase: 'apoio', extracao: 'media', grandeza: 'angulo', planoCamera: 'lateral',
    formula: 'média da inclinação da reta quadril–ombro com a vertical entre o contato e a saída do pé; positivo = ombro à frente do quadril, na direção da corrida',
  },
  {
    id: 'flexao_quadril_contato', nome: 'Flexão do quadril no contato', unidade: '°', porLado: true, fase: 'contato', extracao: 'valor_no_marco', grandeza: 'angulo', planoCamera: 'lateral',
    formula:
      'ângulo ombro–quadril–joelho do pé da passada (desvio com sinal entre o tronco e a coxa; 0° = em pé), no instante do contato inicial; ' +
      'positivo = coxa à frente do tronco; soma a inclinação do tronco, o movimento da pelve e o do quadril',
  },
  {
    id: 'extensao_quadril_apoio', nome: 'Pico de extensão do quadril no apoio', unidade: '°', porLado: true, fase: 'apoio', extracao: 'minimo', grandeza: 'angulo', planoCamera: 'lateral',
    formula: 'menor valor do ângulo ombro–quadril–joelho do pé da passada entre o contato e a saída do pé; negativo = extensão (coxa atrás do tronco); o valor sai com o sinal da série',
  },
  {
    id: 'amplitude_quadril', nome: 'Amplitude do quadril na passada', unidade: '°', porLado: true, fase: 'passada', extracao: 'amplitude', grandeza: 'angulo', planoCamera: 'lateral',
    formula: 'maior − menor valor do ângulo ombro–quadril–joelho (assinado) do pé que define a passada, entre dois contatos consecutivos',
  },
  {
    id: 'flexao_joelho_contato', nome: 'Flexão do joelho no contato', unidade: '°', porLado: true, fase: 'contato', extracao: 'valor_no_marco', grandeza: 'angulo', planoCamera: 'lateral',
    formula: 'ângulo quadril–joelho–tornozelo do pé da passada (0° = estendido; flexão positiva), no instante do contato inicial',
  },
  {
    id: 'flexao_joelho_pico_apoio', nome: 'Pico de flexão do joelho no apoio', unidade: '°', porLado: true, fase: 'apoio', extracao: 'maximo', grandeza: 'angulo', planoCamera: 'lateral',
    formula: 'maior flexão do joelho (0° = estendido) entre o contato e a saída do pé',
  },
  {
    id: 'excursao_joelho_apoio', nome: 'Excursão do joelho no apoio', unidade: '°', porLado: true, fase: 'apoio', extracao: 'excursao_desde_o_inicio', grandeza: 'angulo', planoCamera: 'lateral',
    formula: 'maior flexão do joelho entre o contato e a saída do pé menos a flexão do joelho no contato',
  },
  {
    id: 'angulo_tibia_contato', nome: 'Ângulo da tíbia no contato', unidade: '°', porLado: true, fase: 'contato', extracao: 'valor_no_marco', grandeza: 'angulo', planoCamera: 'lateral',
    formula:
      'inclinação da reta joelho–tornozelo com a vertical para baixo, no instante do contato inicial; positivo = tornozelo à frente do joelho; ' +
      'é lido no contato, não na resposta de carga',
  },
  {
    id: 'dorsiflexao_contato', nome: 'Dorsiflexão do tornozelo no contato', unidade: '°', porLado: true, fase: 'contato', extracao: 'valor_no_marco', grandeza: 'angulo', planoCamera: 'lateral',
    formula:
      'ângulo entre a perna (tornozelo–joelho) e o eixo do pé (calcanhar–ponta), contado a partir do neutro de 90°, no instante do contato inicial; positivo = dorsiflexão; ' +
      'só na tabela, nunca vira achado, e o ângulo do tornozelo teve erro grande nos estudos em marcha (Menychtas 2023; Hulleck 2024)',
  },
  {
    id: 'angulo_pe_contato', nome: 'Ângulo do pé com o chão no contato', unidade: '°', porLado: true, fase: 'contato', extracao: 'valor_no_marco', grandeza: 'angulo', planoCamera: 'lateral',
    formula:
      'ângulo da reta calcanhar–ponta do pé com a horizontal, no instante do contato inicial; positivo = ponta do pé acima do calcanhar, na direção da corrida; ' +
      'sem referência em pé, o valor inclui o desvio fixo entre os pontos do modelo e a sola do calçado: só compara um pé com o outro e uma passada com outra',
  },
  {
    id: 'posicao_tornozelo_contato', nome: 'Posição do tornozelo em relação ao quadril no contato', unidade: '% do comprimento da perna', porLado: true, fase: 'contato', extracao: 'valor_no_marco',
    grandeza: 'deslocamento', planoCamera: 'lateral',
    formula:
      '(posição horizontal do tornozelo − posição horizontal do quadril) × direção ÷ comprimento da perna × 100, no instante do contato inicial; o quadril é o ponto médio dos dois quadris ' +
      '(ou o quadril do mesmo pé, com aviso, quando o ponto médio falta em muitos quadros) e o comprimento da perna é a mediana, no vídeo, de quadril–joelho mais joelho–tornozelo; ' +
      'direção = +1 se o corredor vai para a direita da imagem e −1 se vai para a esquerda; positivo = tornozelo à frente do quadril; substituto do sobrepasso, sem validação',
  },
  {
    id: 'oscilacao_vertical_pelve', nome: 'Oscilação vertical da pelve', unidade: '% do comprimento da perna', porLado: false, fase: 'passada', extracao: 'amplitude', grandeza: 'deslocamento',
    planoCamera: 'lateral',
    formula:
      'maior − menor valor de −(posição vertical do ponto médio dos quadris) ÷ comprimento da perna × 100 entre dois contatos do mesmo pé (o ponto médio cai para o quadril disponível); ' +
      'só na tabela, nunca vira achado',
  },
];

// ---------- achados por protocolo ----------

const LIM_LADOS_LATERAL = 'A comparação entre os lados depende de o detector enxergar os dois membros: de lado, o membro mais distante da câmera é menos confiável.';
const LIM_TENDENCIA = 'Compara só a primeira e a última repetição com valor: com poucas repetições, uma única repetição discrepante muda o resultado.';
const LIM_FUNDO = 'Depende de o ponto mais baixo de cada repetição ser identificado corretamente: confira os marcos de cada repetição.';

const IDS_TENDENCIA_LATERAL = ['flexao_joelho_max', 'flexao_quadril_max', 'dorsiflexao_max', 'inclinacao_tronco_fundo', 'avanco_joelho_fundo', 'profundidade_quadril', 'duracao_repeticao'];
const IDS_TENDENCIA_FRONTAL = ['valgo_joelho_max', 'desvio_lateral_pelve_fundo', 'descida_pelve', 'duracao_repeticao'];

/** Os achados do agachamento que só existem no plano oposto entram sem medidas: viram `indisponiveis` na análise. */
const semMedida = (chave: ChaveAchado, planoExigido: PlanoCamera): AchadoDoProtocolo => ({ chave, planoExigido, medidas: [], limitacoes: [] });

const ACHADOS_AGACHAMENTO_LATERAL: AchadoDoProtocolo[] = [
  { chave: 'assimetria_flexao_joelho', planoExigido: 'lateral', medidas: ['flexao_joelho_max'], limitacoes: [LIM_LADOS_LATERAL] },
  { chave: 'assimetria_flexao_quadril', planoExigido: 'lateral', medidas: ['flexao_quadril_max'], limitacoes: [LIM_LADOS_LATERAL] },
  { chave: 'assimetria_dorsiflexao', planoExigido: 'lateral', medidas: ['dorsiflexao_max'], limitacoes: [LIM_LADOS_LATERAL, 'A dorsiflexão é medida pela perna e pelo eixo calcanhar–ponta do pé; calçado e posição dos pés alteram a leitura.'] },
  semMedida('valgo_dinamico', 'frontal'),
  semMedida('desvio_lateral_pelve', 'frontal'),
  { chave: 'inclinacao_tronco', planoExigido: 'lateral', medidas: ['inclinacao_tronco_fundo'], limitacoes: ['É a inclinação da reta quadril–ombro: não informa a curvatura da coluna.', LIM_FUNDO] },
  {
    chave: 'avanco_joelho', planoExigido: 'lateral', medidas: ['avanco_joelho_fundo'],
    limitacoes: [
      'Medido em relação à ponta do pé no plano da imagem; a ponta do pé do modelo de pose varia com o calçado.',
      'O limite de avanço do joelho é debatido na literatura: nenhum critério vem ativado, então é observação medida e não veredito.',
    ],
  },
  { chave: 'variacao_profundidade', planoExigido: 'lateral', medidas: ['profundidade_quadril'], limitacoes: [LIM_FUNDO] },
  { chave: 'tendencia_na_serie', planoExigido: 'lateral', medidas: IDS_TENDENCIA_LATERAL, limitacoes: [LIM_TENDENCIA] },
];

const ACHADOS_AGACHAMENTO_FRONTAL: AchadoDoProtocolo[] = [
  semMedida('assimetria_flexao_joelho', 'lateral'),
  semMedida('assimetria_flexao_quadril', 'lateral'),
  semMedida('assimetria_dorsiflexao', 'lateral'),
  {
    chave: 'valgo_dinamico', planoExigido: 'frontal', medidas: ['valgo_joelho_max'],
    limitacoes: [
      'Ângulo de projeção 2D no plano frontal: a rotação do quadril e do pé muda a leitura, e o ângulo não separa o movimento do fêmur do da tíbia.',
      'Sem critério definido pelo profissional, um valor semelhante nos dois lados aparece só na tabela de medidas, não como achado.',
    ],
  },
  {
    chave: 'desvio_lateral_pelve', planoExigido: 'frontal', medidas: ['desvio_lateral_pelve_fundo'],
    limitacoes: [
      'A base de apoio é a distância entre os tornozelos na imagem: mudar os pés durante a repetição altera a referência.',
      'A medida não separa o deslocamento da pelve da inclinação do tronco.',
      'O valor em pé é descontado, mas a inclinação da câmera ainda soma uma parte menor ao valor no ponto mais baixo (a pelve fica mais perto dos tornozelos): confira se a câmera estava nivelada.',
    ],
  },
  semMedida('inclinacao_tronco', 'lateral'),
  semMedida('avanco_joelho', 'lateral'),
  { chave: 'variacao_profundidade', planoExigido: 'frontal', medidas: ['descida_pelve'], limitacoes: [LIM_FUNDO] },
  { chave: 'tendencia_na_serie', planoExigido: 'frontal', medidas: IDS_TENDENCIA_FRONTAL, limitacoes: [LIM_TENDENCIA] },
];

const LIM_PASSADA = 'Cada passada pertence a um pé: a comparação entre os lados usa passadas de instantes diferentes, e a velocidade pode mudar entre elas.';
const LIM_RUIDO_LENTO =
  'Na marcha não há trecho em pé para medir a oscilação lenta dos pontos do detector: a incerteza vem só do resíduo da suavização, e uma oscilação lenta pode aparecer como diferença ou variação entre passadas.';

const ACHADOS_MARCHA_LATERAL: AchadoDoProtocolo[] = [
  {
    chave: 'assimetria_tempo_apoio', planoExigido: 'lateral', medidas: ['tempo_apoio'],
    limitacoes: [LIM_PASSADA, 'Depende dos eventos de contato e saída do pé, cada um com erro de um quadro: confira-os quadro a quadro.', LIM_RUIDO_LENTO],
  },
  { chave: 'assimetria_flexao_joelho_marcha', planoExigido: 'lateral', medidas: ['flexao_joelho_pico_balanco'], limitacoes: [LIM_PASSADA, LIM_LADOS_LATERAL, LIM_RUIDO_LENTO] },
  { chave: 'assimetria_amplitude_quadril', planoExigido: 'lateral', medidas: ['amplitude_quadril'], limitacoes: [LIM_PASSADA, LIM_LADOS_LATERAL, LIM_RUIDO_LENTO] },
  {
    chave: 'inclinacao_tronco_marcha', planoExigido: 'lateral', medidas: ['inclinacao_tronco_media'],
    limitacoes: ['É a inclinação da reta quadril–ombro: não informa a curvatura da coluna.', LIM_RUIDO_LENTO],
  },
];

const LIM_RUIDO_LENTO_CORRIDA =
  'Na corrida não há trecho em pé para medir a oscilação lenta dos pontos do detector: a incerteza vem só do resíduo da suavização, e uma oscilação lenta pode aparecer como diferença ou variação entre passadas.';
const LIM_EVENTOS_CORRIDA =
  'Depende dos eventos de contato e de saída do pé, sugeridos com erro maior que um quadro e sem validação neste aplicativo: confira-os quadro a quadro.';
const LIM_LIDA_NO_CONTATO =
  'É lida no instante do contato inicial, achado pela altura do calcanhar: em pisada de mediopé ou de antepé o contato pode sair atrasado (inferência do aplicativo, ainda sem teste com vídeo real), e a série suavizada arredonda a quina do contato (a incerteza informada inclui essa diferença no contato).';
const LIM_VALOR_ABSOLUTO_BLAZEPOSE =
  'Com BlazePose, a flexão mínima do joelho saiu cerca de 18° maior e o ângulo do pé saiu menor que com marcadores (Young 2023): valores absolutos no contato não são comparáveis com a literatura; compare os pés e as passadas.';

const ACHADOS_CORRIDA_LATERAL: AchadoDoProtocolo[] = [
  {
    chave: 'assimetria_tempo_contato_corrida', planoExigido: 'lateral', medidas: ['tempo_contato'], taxaMinimaFps: TAXA_MINIMA_DO_TEMPO_DE_CONTATO_FPS,
    limitacoes: [
      LIM_PASSADA, LIM_EVENTOS_CORRIDA, LIM_LADOS_LATERAL, LIM_RUIDO_LENTO_CORRIDA,
      `Só é avaliado com ${TAXA_MINIMA_DO_TEMPO_DE_CONTATO_FPS} quadros por segundo ou mais: abaixo disso um quadro vale mais de ${Math.round(1000 / TAXA_MINIMA_DO_TEMPO_DE_CONTATO_FPS)} ms e a diferença entre os pés cabe no erro do instante dos eventos.`,
    ],
  },
  {
    chave: 'assimetria_flexao_joelho_apoio_corrida', planoExigido: 'lateral', medidas: ['flexao_joelho_pico_apoio', 'excursao_joelho_apoio'],
    limitacoes: [
      LIM_PASSADA, LIM_EVENTOS_CORRIDA, LIM_LADOS_LATERAL, LIM_RUIDO_LENTO_CORRIDA,
      'A excursão (pico menos o valor no contato) não depende do valor fixo do contato, mas herda o erro do instante do contato e a quina alisada.',
      'O pico de flexão e a excursão leem o pico do joelho na série suavizada, que arredonda o pico: se ele for em quina, o valor lido pode ficar abaixo do verdadeiro por mais que a incerteza informada, porque o termo do viés do alisado vale só no instante do contato.',
    ],
  },
  {
    chave: 'assimetria_extensao_quadril_corrida', planoExigido: 'lateral', medidas: ['extensao_quadril_apoio', 'amplitude_quadril'],
    limitacoes: [
      LIM_PASSADA, LIM_LADOS_LATERAL, LIM_RUIDO_LENTO_CORRIDA,
      'O ângulo do quadril é o ângulo entre o tronco e a coxa: soma a inclinação do tronco, o movimento da pelve e o do quadril, e não foi validado por nenhum estudo verificado.',
      'O pico de extensão e a amplitude saem da série suavizada, que arredonda o pico (ele costuma cair perto da saída do pé): o valor lido sai alisado, e a incerteza informada para essas duas medidas não inclui essa diferença nem o erro do instante da saída.',
    ],
  },
  {
    chave: 'padrao_contato_pe_corrida', planoExigido: 'lateral', medidas: ['angulo_pe_contato', 'angulo_tibia_contato', 'flexao_joelho_contato'],
    // Com ruído lento nos pontos (AR(1) de 2 px, coeficiente 0,9) e passadas idênticas, a variação e a passada discrepante do ângulo do pé disparavam em muitos vídeos sintéticos (medido em docs/avaliacao-movimento-v3.md): ele só vale por diferença entre os pés ou por critério.
    semGatilhosNaMedida: { angulo_pe_contato: ['variacao_entre_repeticoes', 'repeticao_discrepante'] },
    limitacoes: [
      LIM_PASSADA, LIM_EVENTOS_CORRIDA, LIM_LADOS_LATERAL, LIM_RUIDO_LENTO_CORRIDA, LIM_LIDA_NO_CONTATO, LIM_VALOR_ABSOLUTO_BLAZEPOSE,
      'O ângulo do pé não tem referência em pé: o valor inclui o desvio fixo entre os pontos do modelo e a sola do calçado. O aplicativo não classifica o tipo de pisada.',
      'O ângulo do pé usa dois pontos próximos (calcanhar e ponta): com ruído lento nos pontos a variação entre as passadas aparecia em vídeos de passadas idênticas, então ela não é avaliada para essa medida; só a diferença entre os pés e o critério do profissional valem.',
    ],
  },
  {
    chave: 'posicao_pe_contato_corrida', planoExigido: 'lateral', medidas: ['posicao_tornozelo_contato'],
    limitacoes: [
      LIM_PASSADA, LIM_EVENTOS_CORRIDA, LIM_LADOS_LATERAL, LIM_RUIDO_LENTO_CORRIDA, LIM_LIDA_NO_CONTATO,
      'É um substituto do sobrepasso: o centro de massa não é medido em vídeo, e a regra da literatura é visual e dicotômica (a linha vertical do maléolo cair à frente da pelve), não um limite numa medida contínua.',
      'Souza 2016 avalia essa regra visual na resposta de carga; o aplicativo lê a posição no contato inicial.',
    ],
  },
  {
    chave: 'inclinacao_tronco_corrida', planoExigido: 'lateral', medidas: ['inclinacao_tronco_apoio', 'inclinacao_tronco_contato'],
    limitacoes: ['É a inclinação da reta quadril–ombro: não informa a curvatura da coluna.', LIM_RUIDO_LENTO_CORRIDA, 'Sem critério definido pelo profissional, a medida aparece só na tabela, não como achado.'],
  },
];

// ---------- gravação ----------

const GRAVAR_LATERAL = [
  'Grave de lado (câmera perpendicular ao movimento), com a câmera parada, na altura do quadril e o corpo inteiro no quadro.',
  'Boa luz e roupa justa, para o detector enxergar as articulações.',
];

const GRAVAR_FRONTAL = [
  'Grave de frente, com a câmera parada, na altura do quadril, o corpo inteiro no quadro e os dois pés visíveis.',
  'Boa luz e roupa justa nas pernas, para o detector enxergar joelhos e tornozelos.',
];

/** Gravação da corrida de lado (docs/avaliacao-movimento-v3.md): cada item vem de Souza 2016 (PMID 26616185), de Mundt 2024 ou de convenção do aplicativo, dita como tal. */
const GRAVAR_CORRIDA = {
  lateral: [
    'Grave de lado, com a câmera parada num tripé, em ângulo fixo e perpendicular ao corredor, na altura do quadril e com o corpo inteiro no quadro (da cabeça à ponta do pé), com margem. Anote a distância e repita a mesma posição nas avaliações seguintes; evite lente ultra grande angular.',
    `Grave com ${TAXA_A_GRAVAR_NA_CORRIDA_FPS} quadros por segundo ou mais (câmera lenta do celular). Abaixo de ${TAXA_MINIMA_DO_TEMPO_DE_CONTATO_FPS} quadros por segundo o achado de diferença no tempo de contato não é avaliado. ` +
      `A ${TAXA_A_GRAVAR_NA_CORRIDA_FPS} quadros por segundo o aplicativo analisa trechos de até ${trechoMaximoS(TAXA_A_GRAVAR_NA_CORRIDA_FPS)} s: na tela de escolha da taxa, escolha a taxa Máxima e um trecho dessa duração.`,
    'Prefira esteira, com velocidade fixa e anotada, depois de 6 a 10 minutos de adaptação (Souza 2016). Em solo, só com a câmera parada e o corredor atravessando o centro do quadro; a câmera que acompanha o corredor não foi estudada em corrida: não use.',
    `Grave pelo menos ${PASSADAS_A_GRAVAR_POR_PE_NA_CORRIDA} passadas de cada pé, em ritmo estável, para sobrarem pelo menos ${PASSADAS_DA_CORRIDA_LATERAL.passadasPorPeRecomendadas} passadas completas por pé (a literatura aponta a média de pelo menos 7 passos, Dingenen 2018).`,
    'Roupa justa, com short ou calça justa que deixe os joelhos à mostra; calçado habitual, registrado; boa luz e fundo liso; corredor olhando à frente, relaxado. Marcadores não são necessários para o rastreio por pose.',
    'Para comparar o pé direito e o esquerdo, grave também do outro lado: a perna mais distante da câmera é menos confiável. Uma segunda vista, em ângulo reto com esta, é a recomendação da literatura (Souza 2016), mas ainda não é medida por este aplicativo.',
  ],
};

const GRAVAR_AGACHAMENTO = { lateral: [...GRAVAR_LATERAL, 'Em pé, de lado, com os pés inteiros no quadro; 3 a 5 repetições, vídeos de 5 a 30 s.'], frontal: [...GRAVAR_FRONTAL, 'Pés na posição habitual do agachamento; 3 a 5 repetições, vídeos de 5 a 30 s.'] };

// ---------- protocolos ----------

const ambos = <T,>(f: (lado: Lado) => T): T[] => [f('D'), f('E')];

export const PROTOCOLOS: Protocolo[] = [
  {
    id: 'agachamento_lateral',
    nome: 'Agachamento — vista lateral',
    gesto: 'agachamento',
    planoFilmado: 'lateral',
    rotuloRepeticao: { singular: 'repetição', plural: 'repetições' },
    descricao: 'Flexão de joelho, quadril e tornozelo, inclinação do tronco, avanço do joelho e profundidade, por repetição e por lado.',
    segmentacao:
      'As repetições são os picos da flexão média dos dois joelhos, na série suavizada de novo por 0,3 s. Um pico conta se sobe, acima do ponto mais baixo que o separa ' +
      'de um valor maior, pelo menos 20° e pelo menos 40% da amplitude do vídeo (P95 − P5 da série), e se fica a 0,8 s ou mais do pico vizinho; picos acima de 20° mas ' +
      'abaixo de 40% da amplitude não são contados e entram num aviso. O ponto mais baixo é o centro da região contínua a até 5% da amplitude abaixo do topo. O início e o fim ' +
      'são os pontos em que a série deixa o nível em pé (5% da amplitude da repetição), com histerese: o movimento só vale depois de passar de 15%. A repetição que toca ' +
      'a ponta do trecho analisado e não parte do nível em pé fica como incompleta e sem medidas.',
    fases: FASES_AGACHAMENTO,
    gravacao: GRAVAR_AGACHAMENTO,
    fpsSugerido: modeloDoGesto('agachamento').fpsSugerido,
    articulacoes: [...ambos(anguloJoelho), ...ambos(anguloQuadril), ...ambos(anguloTornozelo), inclinacaoTronco],
    medidas: MEDIDAS_AGACHAMENTO_LATERAL,
    achados: ACHADOS_AGACHAMENTO_LATERAL,
    limitacoes: [
      ...limitacoesComuns('agachamento'),
      'De lado, os dois membros ficam sobrepostos: o detector os confunde mais facilmente no ponto mais baixo e o membro mais distante da câmera é menos confiável. Confira o quadro de maior flexão.',
      'O valgo dinâmico e o deslocamento lateral da pelve exigem a vista frontal e não são avaliados neste vídeo.',
    ],
  },
  {
    id: 'agachamento_frontal',
    nome: 'Agachamento — vista frontal',
    gesto: 'agachamento',
    planoFilmado: 'frontal',
    rotuloRepeticao: { singular: 'repetição', plural: 'repetições' },
    descricao: 'Valgo do joelho, deslocamento lateral da pelve e descida da pelve, por repetição e por lado.',
    segmentacao:
      'De frente a flexão do joelho quase não aparece no plano da imagem, por isso as repetições são as descidas do ponto médio dos quadris (a altura na imagem cresce quando ' +
      'a pelve desce), na série suavizada de novo por 0,3 s. Uma descida conta se passa, acima do ponto mais baixo que a separa de um valor maior, de 6% da distância vertical ' +
      'quadril–tornozelo e de 40% da amplitude do vídeo (P95 − P5 da série), e se fica a 0,8 s ou mais da vizinha. O ponto mais baixo é o centro da região contínua a até ' +
      '5% da amplitude abaixo do topo; o início e o fim são os pontos em que a série deixa o nível em pé (5% da amplitude), com histerese de 15%. A repetição que toca a ' +
      'ponta do trecho analisado e não parte do nível em pé fica como incompleta e sem medidas.',
    fases: FASES_AGACHAMENTO,
    gravacao: GRAVAR_AGACHAMENTO,
    fpsSugerido: modeloDoGesto('agachamento').fpsSugerido,
    articulacoes: [...ambos(anguloValgo), linhaDaPelve, inclinacaoLateralTronco],
    medidas: MEDIDAS_AGACHAMENTO_FRONTAL,
    achados: ACHADOS_AGACHAMENTO_FRONTAL,
    limitacoes: [
      ...limitacoesComuns('agachamento'),
      'De frente, a flexão do joelho, do quadril e do tornozelo fica quase toda fora do plano da imagem: não é medida neste vídeo (exige a vista lateral).',
      'O valgo é um ângulo de projeção 2D: a rotação do quadril e do pé muda a leitura.',
    ],
  },
  {
    id: 'marcha_lateral',
    nome: 'Marcha — vista lateral',
    gesto: 'marcha',
    passadas: { eventos: 'marcha', duracaoMinS: PASSADA_MARCHA_S.min, duracaoMaxS: PASSADA_MARCHA_S.max, quadrosDeIncertezaDoTempo: 1 },
    planoFilmado: 'lateral',
    rotuloRepeticao: { singular: 'passada', plural: 'passadas' },
    descricao: 'Tempo de apoio, flexão do joelho no balanço, amplitude do quadril e inclinação do tronco, por passada e por pé.',
    segmentacao:
      'Cada passada vai do contato inicial de um pé ao contato seguinte do mesmo pé; a saída do pé separa o apoio do balanço. Os eventos são sugeridos pelo algoritmo ' +
      'e podem ser corrigidos pelo profissional na tela; passadas sem os três eventos ficam como incompletas.',
    fases: FASES_MARCHA,
    gravacao: {
      lateral: [...GRAVAR_LATERAL, 'Pelo menos 10 passos seguidos (5 de cada pé), em ritmo confortável; vídeos de 5 a 30 s.'],
    },
    fpsSugerido: modeloDoGesto('marcha').fpsSugerido,
    articulacoes: [...ambos(anguloQuadril), ...ambos(anguloJoelho), ...ambos(anguloTornozelo), inclinacaoTronco],
    medidas: MEDIDAS_MARCHA_LATERAL,
    achados: ACHADOS_MARCHA_LATERAL,
    limitacoes: [
      ...limitacoesComuns('marcha'),
      'Na gravação de lado, a perna mais distante da câmera é menos confiável: dê mais peso à perna mais próxima.',
      'O vídeo não separa a rotação nem a inclinação da pelve: os ângulos são projeções no plano da imagem.',
      'Os eventos de contato e saída do pé são sugestões com erro de um quadro; os tempos de apoio só valem depois de conferidos quadro a quadro.',
      'Cada passada pertence a um pé: a comparação entre os lados usa passadas de instantes diferentes, e a velocidade pode mudar entre elas.',
    ],
  },
  {
    id: 'corrida_lateral',
    nome: 'Corrida — vista lateral',
    gesto: 'corrida',
    passadas: PASSADAS_DA_CORRIDA_LATERAL,
    planoFilmado: 'lateral',
    rotuloRepeticao: { singular: 'passada', plural: 'passadas' },
    descricao:
      'Tempo de contato, duração da passada, inclinação do tronco, ângulos do quadril, do joelho, da tíbia, do tornozelo e do pé no contato e no apoio, posição do tornozelo em relação ao quadril e oscilação vertical da pelve, por passada e por pé.',
    segmentacao:
      'Cada passada vai do contato inicial de um pé ao contato seguinte do mesmo pé; a saída do pé separa o apoio do balanço e voo. O contato é o começo do trecho em que o calcanhar fica no ponto mais baixo ' +
      `(o primeiro quadro em que a altura dele chega a ${Math.round(LIMIAR_CONTATO * 100)}% da amplitude do movimento, contada a partir do ponto mais baixo; sem o calcanhar, vale o tornozelo), ` +
      'e a saída do pé é o pico de extensão do joelho entre o apoio e o balanço; o instante de cada evento é refinado entre quadros. Os eventos são sugeridos pelo algoritmo, sem validação neste aplicativo, ' +
      `e podem ser corrigidos pelo profissional na tela. Só valem intervalos entre contatos do mesmo pé de ${fmtComSuasCasas(PASSADAS_DA_CORRIDA_LATERAL.duracaoMinS)} a ${fmtComSuasCasas(PASSADAS_DA_CORRIDA_LATERAL.duracaoMaxS)} s, ` +
      'e passadas sem os três eventos ficam como incompletas.',
    fases: FASES_CORRIDA,
    gravacao: GRAVAR_CORRIDA,
    fpsSugerido: modeloDoGesto('corrida').fpsSugerido,
    articulacoes: [...ambos(anguloQuadril), ...ambos(anguloJoelho), ...ambos(anguloTornozelo), ...ambos(anguloTibia), ...ambos(anguloDoPe), inclinacaoTronco],
    medidas: MEDIDAS_CORRIDA_LATERAL,
    achados: ACHADOS_CORRIDA_LATERAL,
    limitacoes: [
      ...limitacoesComuns('corrida'),
      'Os pontos do corpo são previstos pelo modelo de pose do aplicativo (MediaPipe, versão leve). Em corrida, o erro em graus medido com OpenPose foi de cerca de 5 a 8° no quadril, joelho e tornozelo, no plano sagital, depois de remover o desvio fixo e alinhar no tempo, e variou entre pessoas (Van Hooren 2023). ' +
        'Com BlazePose, a mesma família do modelo deste aplicativo, um estudo em corrida de esteira achou concordância boa a excelente com o Vicon (ICC acima de 0,75), erro médio de tempo de 0,011 a 0,033 s e vieses nos ângulos do joelho e do pé (Young 2023). ' +
        'Com MediaPipe, em marcha, um estudo achou o pior resultado entre os métodos comparados e não o recomendou para análise de marcha (Menychtas 2023: idosos, 17 pessoas) e outro achou concordância boa a excelente nos tempos de marcha, salvo dois com concordância moderada (Hii 2023). Este aplicativo não foi validado para corrida.',
      'Em marcha, o ângulo do tornozelo teve erro grande com o MediaPipe (Menychtas 2023: articulação do tornozelo mal identificada) e com o BlazePose (Hulleck 2024: erro médio de 13,4 a 16,3° no tornozelo esquerdo). Nenhum estudo verificado validou o calcanhar e a ponta do pé em corrida: confira os dois no quadro antes de ler qualquer medida do pé ou do tornozelo.',
      'Não são medidos: rotação do fêmur e do pé, ângulo de progressão do pé, pronação do retropé e centro de massa real.',
      'Não existem pontos de corte validados para classificar a cinemática da corrida nem para prever lesão (Souza 2016). Os números descrevem este vídeo.',
      'Velocidade, calçado e cadência mudam estes valores: compare avaliações com a mesma velocidade e o mesmo calçado. Se o vídeo foi gravado em esteira, o ângulo do pé no contato e a excursão do joelho no apoio podem ser diferentes na corrida em solo (Van Hooren 2020).',
      'As medidas não foram comparadas aqui com a captura de movimento 3D de laboratório: valem como observação e para comparar este corredor com ele mesmo. Em revisão com metanálise, a medida em vídeo 2D foi reprodutível, mas a concordância com o 3D foi de baixa a moderada para a maioria dos parâmetros da corrida (Leporace 2023).',
      'De lado, a perna mais distante da câmera é menos confiável (Young 2023, BlazePose: erro de tempo de 0,014 a 0,033 s na perna distante, contra 0,011 a 0,014 s na próxima; o artigo diz 240 quadros por segundo no método e 60 na discussão): dê mais peso à perna mais próxima e, para comparar os lados, grave também do outro lado.',
      LIM_VALOR_ABSOLUTO_BLAZEPOSE,
      'O ângulo do quadril é o ângulo entre o tronco e a coxa: soma a inclinação do tronco, o movimento da pelve e o do quadril, e não foi validado por nenhum estudo verificado.',
      'O ângulo do pé no contato não tem referência em pé: o valor inclui o desvio fixo entre os pontos do modelo e a sola do calçado. Compare só um pé com o outro e uma passada com outra. O aplicativo não classifica o tipo de pisada.',
      'A posição do tornozelo em relação ao quadril é um substituto do sobrepasso: o centro de massa não é medido em vídeo e a regra da literatura é visual e dicotômica; Souza 2016 avalia essa regra na resposta de carga, e o aplicativo lê a posição no contato inicial.',
      'O contato é achado pela altura do calcanhar: em pisada de mediopé ou de antepé (cerca de 1 em cada 4 corredores com calçado, segundo número citado por Altman e Davis 2012) ele pode sair atrasado (inferência do aplicativo, ainda sem teste com vídeo real), e as medidas lidas no contato saem de um instante posterior; o melhor método muda com o tipo de pisada (Leitch 2011). Confira o contato quadro a quadro.',
      'As medidas lidas no contato saem da série suavizada, que arredonda a quina do contato: o valor lido sai alisado. A incerteza informada para elas inclui a diferença, no instante do contato, entre o valor bruto e o suavizado. Os picos (flexão do joelho no apoio, extensão do quadril) também saem da série suavizada, e essa diferença no contato não cobre o arredondamento de um pico em quina.',
      LIM_PASSADA,
    ],
  },
];

export const IDS_PROTOCOLO: IdProtocolo[] = PROTOCOLOS.map((p) => p.id);

export function protocoloDo(id: IdProtocolo): Protocolo {
  const p = PROTOCOLOS.find((x) => x.id === id);
  if (!p) throw new Error(`Protocolo desconhecido: ${id}`);
  return p;
}

/** Protocolos de um gesto do motor (agachamento → lateral e frontal; marcha → lateral; corrida → lateral, a vista frontal ainda não existe; os demais gestos ainda não têm protocolo). */
export const protocolosDoGesto = (gesto: IdGesto): Protocolo[] => PROTOCOLOS.filter((p) => p.gesto === gesto);

/** Protocolo de passadas (marcha, corrida): quem declara `passadas`. Não depende do gesto, para a corrida entrar sem copiar a marcha. */
export function ehProtocoloDePassadas(p: Protocolo): p is Protocolo & { passadas: PassadasDoProtocolo } {
  return !!p.passadas;
}

export const medidaDo = (p: Protocolo, id: string): DefMedidaRepeticao | undefined => p.medidas.find((m) => m.id === id);

export const faseDo = (p: Protocolo, id: string): FaseMovimento | undefined => p.fases.find((f) => f.id === id);

/** Achados cujo plano exigido é o plano filmado: os únicos que a análise pode produzir. */
export const achadosAvaliaveis = (p: Protocolo): AchadoDoProtocolo[] => p.achados.filter((a) => a.planoExigido === p.planoFilmado);

/**
 * Achados que exigem outro plano de câmera, já com o motivo e o que gravar. O texto é montado aqui para a análise, o laudo e a
 * tela dizerem a mesma coisa.
 */
export function indisponiveisDoProtocolo(p: Protocolo): AchadoIndisponivel[] {
  return p.achados
    .filter((a) => a.planoExigido !== p.planoFilmado)
    .map((a) => ({
      chave: a.chave,
      titulo: CATALOGO_ACHADOS[a.chave].titulo,
      planoExigido: a.planoExigido,
      planoFilmado: p.planoFilmado,
      motivo: `Exige ${ROTULO_PLANO[a.planoExigido]}; este vídeo foi analisado em ${ROTULO_PLANO[p.planoFilmado]}, e a medida 2D só vale no plano filmado.`,
      comoObter: `Grave também em ${ROTULO_PLANO[a.planoExigido]}. ${(p.gravacao[a.planoExigido] ?? []).join(' ')}`.trim(),
    }));
}
