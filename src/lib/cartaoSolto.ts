// No celular (< 640 px) os cartões de passo viram seções soltas no fundo e as listas ficam num só bloco branco:
// um nível de caixa por vez, como em Configurações. Tablet e computador seguem com os cartões de sempre.
export const CARTAO_SOLTO_NO_CELULAR =
  'max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:p-0 max-sm:shadow-none max-sm:hover:shadow-none';

export const BLOCO_DE_LISTA_NO_CELULAR =
  'max-sm:overflow-hidden max-sm:rounded-lg max-sm:border max-sm:border-border/40 max-sm:bg-card max-sm:shadow-xs';
