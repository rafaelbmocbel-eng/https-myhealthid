import type { EntradaBiblioteca, FatorContribuinte, ItemConferir } from '../tipos';

/*
 * Hipóteses para os achados da corrida filmada de lado: entrada mínima. A biblioteca ainda não tem nenhuma fonte de corrida avaliada
 * (a avaliação metodológica das candidatas é a fatia 8 da especificação): todo fator entra como "a confirmar", sem fonte, e todo item a
 * conferir declara "sem referência verificada". Nenhum fator afirma causa, e nenhum número de estudo é repetido sem a fonte avaliada.
 * Fonte de marcha não vale para corrida sem conferir: por isso a diferença de comprimento dos membros, que a marcha cita com fonte, entra aqui sem ela.
 */

const SEM_REFERENCIA = 'Sem referência verificada nesta biblioteca para a corrida';

const ERRO_DO_DETECTOR: FatorContribuinte = {
  id: 'erro_do_detector_e_dos_eventos',
  texto:
    'O erro do detector de pose na perna mais distante da câmera e o erro na marcação do contato e da saída do pé podem contribuir para uma diferença entre os pés que não existe no corredor.',
  forca: 'a_confirmar',
  fontes: [],
  ressalva:
    `${SEM_REFERENCIA}: decorre do método (os eventos são sugeridos com erro maior que um quadro, o pé mais distante é menos confiável e as passadas de cada pé são de instantes diferentes). É erro de medida, não condição do corredor, e deve ser conferido quadro a quadro.`,
};

const OUTROS_FATORES_DO_CORREDOR = (medida: string): FatorContribuinte => ({
  id: 'outros_fatores_do_corredor',
  texto: `Força, mobilidade, comprimento dos membros, velocidade, fadiga e dominância de um dos pés podem estar relacionados a uma diferença entre os pés ${medida}.`,
  forca: 'a_confirmar',
  fontes: [],
  ressalva:
    `${SEM_REFERENCIA}: nenhuma fonte avaliada descreve fator contribuinte para esta medida em corrida. A lista é uma pergunta para a avaliação presencial, não uma explicação do valor medido.`,
});

const VELOCIDADE_E_CADENCIA: FatorContribuinte = {
  id: 'velocidade_e_cadencia',
  texto: 'A velocidade e a cadência, que mudam entre as passadas e entre os vídeos, podem estar relacionadas ao valor medido.',
  forca: 'a_confirmar',
  fontes: [],
  ressalva:
    `${SEM_REFERENCIA}: nenhuma fonte sobre cadência passou pela avaliação metodológica desta biblioteca. Compare avaliações com a mesma velocidade e o mesmo calçado.`,
};

const CONFERIR_EVENTOS: ItemConferir = {
  texto: 'Conferir quadro a quadro os eventos de contato e de saída do pé usados nas passadas de cada pé.',
  semReferenciaVerificada: true,
};

const CONFERIR_OUTRO_LADO: ItemConferir = {
  texto: 'Regravar do outro lado, se a comparação entre os pés depender da perna mais distante da câmera.',
  semReferenciaVerificada: true,
};

const CONFERIR_VELOCIDADE_E_CALCADO: ItemConferir = {
  texto: 'Repetir a gravação com outra velocidade ou cadência e conferir o calçado usado.',
  semReferenciaVerificada: true,
};

export const ASSIMETRIA_TEMPO_CONTATO_CORRIDA: EntradaBiblioteca = {
  chave: 'assimetria_tempo_contato_corrida',
  titulo: 'Diferença entre os lados no tempo de contato (corrida)',
  fatores: [ERRO_DO_DETECTOR, VELOCIDADE_E_CADENCIA, OUTROS_FATORES_DO_CORREDOR('no tempo de contato')],
  conferir: [CONFERIR_EVENTOS, CONFERIR_OUTRO_LADO, CONFERIR_VELOCIDADE_E_CALCADO],
};

export const ASSIMETRIA_FLEXAO_JOELHO_APOIO_CORRIDA: EntradaBiblioteca = {
  chave: 'assimetria_flexao_joelho_apoio_corrida',
  titulo: 'Diferença entre os lados no pico de flexão do joelho no apoio (corrida)',
  fatores: [ERRO_DO_DETECTOR, VELOCIDADE_E_CADENCIA, OUTROS_FATORES_DO_CORREDOR('no pico de flexão do joelho no apoio')],
  conferir: [
    CONFERIR_EVENTOS,
    { texto: 'Perguntar sobre dor, derrame, cirurgia ou entorse no joelho e no tornozelo, e de qual lado.', semReferenciaVerificada: true },
    { texto: 'Comparar a força e a mobilidade dos dois lados (quadríceps, glúteos e tornozelo).', semReferenciaVerificada: true },
    CONFERIR_OUTRO_LADO,
  ],
};

export const ASSIMETRIA_EXTENSAO_QUADRIL_CORRIDA: EntradaBiblioteca = {
  chave: 'assimetria_extensao_quadril_corrida',
  titulo: 'Diferença entre os lados na extensão do quadril no apoio (corrida)',
  fatores: [
    ERRO_DO_DETECTOR,
    OUTROS_FATORES_DO_CORREDOR('na extensão do quadril no apoio'),
    {
      id: 'inclinacao_do_tronco_e_da_pelve',
      texto: 'O ângulo do quadril medido aqui é o do tronco com a coxa, então a inclinação do tronco e o movimento da pelve podem estar relacionados à diferença entre os pés.',
      forca: 'a_confirmar',
      fontes: [],
      ressalva:
        `${SEM_REFERENCIA}: decorre da definição da medida, que soma o tronco, a pelve e o quadril e não foi validada por nenhum estudo verificado. Interprete com a inclinação do tronco medida no mesmo vídeo.`,
    },
  ],
  conferir: [
    { texto: 'Testar a mobilidade do quadril em extensão de cada lado.', semReferenciaVerificada: true },
    { texto: 'Medir o comprimento dos membros inferiores nos dois lados.', semReferenciaVerificada: true },
    CONFERIR_EVENTOS,
    CONFERIR_OUTRO_LADO,
  ],
};

export const PADRAO_CONTATO_PE_CORRIDA: EntradaBiblioteca = {
  chave: 'padrao_contato_pe_corrida',
  titulo: 'Medidas do contato inicial do pé: ângulo do pé, da tíbia e flexão do joelho (corrida)',
  fatores: [
    ERRO_DO_DETECTOR,
    VELOCIDADE_E_CADENCIA,
    {
      id: 'calcado_e_tipo_de_pisada',
      texto: 'O calçado e o tipo de pisada podem estar relacionados ao ângulo do pé, ao da tíbia e à flexão do joelho no contato.',
      forca: 'a_confirmar',
      fontes: [],
      ressalva:
        `${SEM_REFERENCIA}: o aplicativo não classifica o tipo de pisada, e o ângulo do pé não tem referência em pé (inclui o desvio fixo entre os pontos do modelo e a sola do calçado). Compare um pé com o outro e uma passada com outra.`,
    },
  ],
  conferir: [
    { texto: 'Conferir quadro a quadro o contato, o calcanhar e a ponta do pé de cada pé.', semReferenciaVerificada: true },
    { texto: 'Confirmar o tipo de pisada no quadro a quadro, porque o aplicativo não o classifica.', semReferenciaVerificada: true },
    CONFERIR_VELOCIDADE_E_CALCADO,
  ],
};

export const POSICAO_PE_CONTATO_CORRIDA: EntradaBiblioteca = {
  chave: 'posicao_pe_contato_corrida',
  titulo: 'Posição do tornozelo em relação ao quadril no contato (observação do sobrepasso)',
  fatores: [
    ERRO_DO_DETECTOR,
    {
      id: 'cadencia_baixa_e_passo_longo',
      texto: 'Uma cadência baixa pode estar relacionada a um passo mais longo e a um tornozelo mais à frente do quadril no contato.',
      forca: 'a_confirmar',
      fontes: [],
      ressalva:
        `${SEM_REFERENCIA}: nenhuma fonte sobre cadência e comprimento do passo passou pela avaliação metodológica desta biblioteca. A medida do aplicativo é a posição do tornozelo, não o comprimento do passo.`,
    },
    {
      id: 'substituto_do_sobrepasso',
      texto: 'A medida usa o quadril no lugar do centro de massa, e essa escolha pode divergir do que a avaliação visual do sobrepasso mostra.',
      forca: 'a_confirmar',
      fontes: [],
      ressalva:
        `${SEM_REFERENCIA}: o centro de massa não é medido em vídeo, e a regra visual da literatura (a linha vertical do maléolo cair à frente da pelve) não é um limite numa medida contínua. Nenhum critério vem ativado.`,
    },
  ],
  conferir: [
    { texto: 'Repetir com outra cadência ou velocidade e conferir o calçado usado.', semReferenciaVerificada: true },
    { texto: 'Conferir quadro a quadro o contato e a posição do tornozelo e do quadril.', semReferenciaVerificada: true },
    { texto: 'Observar a posição do pé em relação ao corpo no quadro do contato, sem tomar o número do aplicativo como limite.', semReferenciaVerificada: true },
  ],
};

export const INCLINACAO_TRONCO_CORRIDA: EntradaBiblioteca = {
  chave: 'inclinacao_tronco_corrida',
  titulo: 'Inclinação do tronco no apoio e no contato (corrida)',
  fatores: [
    {
      id: 'camera_inclinada_e_postura',
      texto: 'Uma câmera fora de nível e a postura do tronco do corredor naquele dia podem estar relacionadas ao valor medido.',
      forca: 'a_confirmar',
      fontes: [],
      ressalva:
        `${SEM_REFERENCIA}: a inclinação da imagem soma um valor fixo à inclinação do tronco, e nenhuma fonte avaliada trata da inclinação do tronco em corrida. A medida é a reta quadril–ombro, não a curvatura da coluna.`,
    },
    VELOCIDADE_E_CADENCIA,
  ],
  conferir: [
    { texto: 'Conferir se a câmera estava nivelada e parada durante a gravação.', semReferenciaVerificada: true },
    { texto: 'Repetir a gravação com a mesma velocidade, e comparar o tronco com a postura em pé do corredor.', semReferenciaVerificada: true },
    { texto: 'Conferir os pontos dos ombros e dos quadris no quadro do contato.', semReferenciaVerificada: true },
  ],
};
