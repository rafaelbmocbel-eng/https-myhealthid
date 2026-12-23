// No celular (< 640 px) os cartões de passo viram seções soltas no fundo e as listas ficam num só bloco branco:
// um nível de caixa por vez, como em Configurações. Tablet e computador seguem com os cartões de sempre.
export const CARTAO_SOLTO_NO_CELULAR =
  'max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:p-0 max-sm:shadow-none max-sm:hover:shadow-none';

export const BLOCO_DE_LISTA_NO_CELULAR =
  'max-sm:overflow-hidden max-sm:rounded-lg max-sm:border max-sm:border-border/40 max-sm:bg-card max-sm:shadow-xs';

// Caixa colorida que só guarda outras caixas: no celular perde a borda, o fundo e o respiro e vira título solto.
export const SECAO_SEM_CAIXA_NO_CELULAR =
  'max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:p-0 max-sm:dark:bg-transparent';

// Caixa de item dentro de um bloco de lista (BLOCO_DE_LISTA_NO_CELULAR + divide-y): vira linha com respiro lateral.
export const LINHA_DE_BLOCO_NO_CELULAR =
  'max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:px-4 max-sm:py-3';

// Caixa de resumo dentro de uma seção que já é um bloco só: no celular vira trecho solto, separado do anterior por uma linha fina.
export const RESUMO_SEM_CAIXA_NO_CELULAR =
  'max-sm:rounded-none max-sm:border-0 max-sm:border-t max-sm:border-border/40 max-sm:bg-transparent max-sm:px-0 max-sm:pt-3.5';

// Achado dentro de um painel amarelo de revisão: no celular perde a caixa branca e fica separado do anterior por uma linha fina.
// O painel amarelo continua, porque é o sinal de "falta você revisar".
export const ITEM_DE_PAINEL_AMARELO_NO_CELULAR =
  'max-sm:rounded-none max-sm:border-0 max-sm:border-t max-sm:border-amber-200 max-sm:bg-transparent max-sm:px-0 max-sm:pb-0.5 max-sm:pt-3.5 max-sm:dark:border-amber-800/40 max-sm:dark:bg-transparent';
