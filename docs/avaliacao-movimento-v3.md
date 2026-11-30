# Avaliação biomecânica do movimento — Etapa 3 (especificação)

Decisão do Rafael (18/10/2026): a análise de vídeo serve para **auxiliar a avaliação
biomecânica do movimento pelo profissional de saúde**. Não é um personal trainer
virtual e não treina o cliente.

Referência funcional estudada: o app Bodypark (vídeos de demonstração do canal
Insider Physical Therapy). Usado apenas como referência de fluxo e de organização
da informação, sem cópia de código, texto ou marca.

## O que a Etapa 3 é

- Mede ângulos, deslocamentos e simetria durante um movimento, por fase e por repetição.
- Mostra como a medida varia entre repetições, entre os lados e entre avaliações.
- Gera um laudo para o profissional com os achados medidos, as possíveis causas
  (hipóteses com referência) e o que conferir na avaliação presencial.

## O que a Etapa 3 NÃO é

- Treino guiado, contagem de repetições como meta, notas "perfeito/bom", pontuação
  de desempenho, ranking, gamificação.
- Avisos em tempo real ou por voz ao cliente durante o exercício.
- Montagem de treino, registro de carga/volume, "mapa de calor" de ativação muscular
  (estimativa sem validação por câmera).
- Diagnóstico. O laudo apresenta hipóteses para o profissional confirmar.

## Vocabulário

Usar "dentro do critério", "no limite", "fora do critério" e "sem referência".
Nunca "certo/errado", "perfeito/bom", "falha". O veredito só existe quando houver
limite com fonte confirmada ou critério definido pelo profissional; sem isso, a
medida aparece como observação.

## Estrutura de um protocolo de movimento

Cada movimento avaliado é um perfil com:

1. **Fases** (por exemplo: em pé, descida, ponto mais baixo, subida), usadas para
   segmentar as repetições e extrair as medidas em instantes comparáveis.
2. **Medidas** por fase (ângulos, deslocamentos, índice de assimetria entre os lados,
   variação entre repetições), cada uma com o plano de câmera necessário.
3. **Achados nomeados**, cada um com: regra de detecção, texto curto para o
   profissional, **possíveis fatores contribuintes** (cada um com referência
   verificada ou marcado "a confirmar"), e o que conferir na avaliação presencial.
4. **Limitações** que entram no laudo: medida 2D só vale no plano filmado; erro de
   um quadro; diferença menor que a incerteza não é achado; pontos que o modelo de
   pose não mede (por exemplo, curvatura lombar).

Primeiros movimentos: agachamento (de lado e de frente), marcha (de lado) e corrida (de
lado), que já têm modelo de gesto. A vista frontal da corrida e a marcha de frente ainda
não existem. Os demais (avanço, descida de degrau, aterrissagem, sentar e levantar,
ombro) entram depois, cada um só com critérios que tenham fonte ou que o
profissional defina.

## Laudo

- Para o profissional: achados por repetição e por lado, gráfico ângulo × tempo,
  hipóteses com referência, o que conferir, limitações da medida, identificação do
  vídeo, data e responsável pela revisão.
- Para o cliente (se o Rafael decidir): versão em linguagem simples, liberada pelo
  profissional.
- Cruzamento com o histórico clínico e o MyID só com consentimento.
- Todo texto gerado por IA é montado sobre medidas e referências já existentes; a IA
  não acrescenta causa que não esteja na biblioteca curada.

## Salvaguardas

- Rosto desfocado por padrão; vídeo só guardado com consentimento (LGPD).
- Alegações de precisão só com validação própria (medida automática contra medida
  manual), nunca copiadas de terceiros.
- Critérios debatidos na literatura (por exemplo, limite de avanço do joelho no
  agachamento e no avanço) ficam desligados por padrão e só viram veredito quando o
  profissional ou o time científico ativar.

## Decisões em aberto (do Rafael)

1. Quem vê o laudo: só o profissional, ou o cliente também?
2. O laudo é Premium ou vale para todos?
3. Quem define os critérios de cada movimento: o Rafael, o time científico, ou só
   os que tiverem fonte?

Enquanto não houver decisão, o protótipo é visível só para o profissional.

## Implementação (Etapa 3, primeira fatia)

Primeira fatia: agachamento (vista lateral e vista frontal) e marcha (vista lateral); a corrida (vista lateral) entrou depois, ver "Corrida de lado" no fim deste documento. Tudo roda no dispositivo: nenhuma chamada
de rede nova, nenhum envio de vídeo e **nenhum modelo de linguagem** (o texto do laudo vem de modelos de frase, para ser
testável). A interface fica em Aplicações > Análise angular > Análise em vídeo, rotulada "beta", e reaproveita o motor de
`src/lib/angular/video/*` (rastreio, ângulos, suavização, eventos, correção manual).

### Mapa de arquivos e donos

Código novo em `src/lib/angular/movimento/` (módulos puros, sem React).

| Arquivo | Dono | Conteúdo |
| --- | --- | --- |
| `tipos.ts` | Arquiteto | Todos os tipos do contrato (protocolo, repetição, medida, achado, critério, fonte, fator, laudo). Só tipos. |
| `vocabulario.ts` | Arquiteto | Rótulos (situação, força da evidência, lado, plano) e `termoProibido` (certo, errado, normal, perfeito, falha...). |
| `protocolos.ts` | Arquiteto | Catálogo dos 19 achados, os 5 gatilhos (`GATILHOS`), os 4 protocolos (`PROTOCOLOS`), fórmulas da incerteza e auxiliares (`protocoloDo`, `protocolosDoGesto`, `achadosAvaliaveis`, `indisponiveisDoProtocolo`, `formulaDaIncerteza`). |
| `criterios.ts` | Arquiteto | Critério do profissional: `novoCriterio` (sempre desligado), `criterioAplicavel`, `criterioValidoNoProtocolo`, `avaliarCriterio` (dentro, no limite, fora). |
| `analisarMovimento.ts` | M | `analisarMovimento(protocolo, trilha, opcoes?)`: repetições, medidas por repetição e por lado, resumos, incerteza, achados. |
| `laudo.ts` | L | `montarLaudo(analise, contexto, biblioteca?)`: laudo estruturado, textos determinísticos. |
| `laudoPdf.ts` | L | `gerarPdfLaudo(laudo)`: PDF com jsPDF, no padrão de `relatorioVideo.ts`, rodapé fixo "Estimativa por vídeo · não é diagnóstico". |
| `biblioteca/` | R | `BIBLIOTECA` e `entradaDaBiblioteca(chave)`: fatores contribuintes e itens a conferir, cada um com fonte verificada ou marcado "a confirmar". |
| `index.ts` | Arquiteto | Reexporta tudo (importar `laudoPdf` sob demanda na tela, para o jsPDF não entrar no pacote principal). |
| `src/test/movimentoContrato.test.ts` | Arquiteto | Teste de contrato: protocolos, catálogo, gatilhos, critérios, vocabulário e regras da biblioteca. |
| Tela em `src/components/angular/video/` | Interface | Escolha do protocolo, tabela por repetição e por lado, achados, critério do profissional, laudo e PDF. |

### Fluxo de dados

```
vídeo → rastrearVideo → TrilhaPose (motor ../video; pontos corrigidos pelo profissional)
      → analisarMovimento(protocolo, trilha, { criterios, escalaCmPorPixel, eventos? })   → AnaliseMovimento
      → montarLaudo(analise, contexto, BIBLIOTECA)                                        → LaudoMovimento
      → tela (renderiza as seções do laudo)  |  gerarPdfLaudo(laudo) → Blob (PDF)
```

O plano de câmera é uma propriedade **declarada** pelo protocolo escolhido (`planoFilmado`); o rastreio é o mesmo para todos.
Achado que exige o outro plano não é calculado: vira `indisponiveis`, com o motivo e o que gravar para obtê-lo
(`indisponiveisDoProtocolo`), e a tela avisa.

### Regras do contrato que os construtores precisam respeitar

- **Repetições e marcos.** Toda repetição tem três marcos (`inicio`, `fundo`, `fim`). No agachamento, `fundo` é o ponto mais baixo;
  na marcha, uma repetição é uma passada (contato do pé até o contato seguinte do mesmo pé) e `fundo` é a saída do pé. As fases
  são janelas entre marcos; cada medida declara a fase e a extração (`valor_no_marco`, `maximo`, `minimo`, `amplitude`, `media`, `excursao_desde_o_inicio`, `duracao`).
- **Alinhamento.** Cada array de `MedidaPorRepeticao.valores` tem o comprimento de `repeticoes`, com `null` onde não houve medida.
  Na marcha, numa medida por lado, `valores.D` só tem número nas passadas do pé D e `valores.E` nas do pé E. As posições (0-based)
  são o que `Achado.repeticoes` guarda; `Repeticao.numero` (1-based) é só para leitura.
- **Sem juízo.** Sem critério ativo, todo achado tem `situacao: 'sem_referencia'`. Veredito (dentro do critério, no limite, fora do
  critério) só existe com critério do profissional ativo, aplicável e válido para a medida do protocolo. Critério debatido
  (avanço do joelho além do pé) fica desligado por padrão e sem valor presumido.
- **Incerteza do próprio vídeo.** Estimada empiricamente (resíduo entre a série bruta e a suavizada para ângulos e deslocamentos, com piso
  e fator de coloração medidos nos trechos em pé quando há; um quadro para tempos, dois na duração da repetição do agachamento). A
  fórmula (`FORMULAS_INCERTEZA`, `formulaDaIncerteza`) entra no método do laudo. Nenhuma tolerância fixa em graus. É um piso, não um
  intervalo de confiança.
- **Gatilhos.** Um achado só existe se um gatilho disparar: (a) diferença entre lados maior que a incerteza e que a variação entre
  repetições; (b) variação entre repetições maior que a incerteza; (c) mudança da primeira para a última repetição maior que a
  incerteza; (d) repetição discrepante (escore z modificado de Iglewicz e Hoaglin, 1993: critério estatístico, não clínico; mínimo de 5 repetições);
  (c) e (d) exigem o dobro da incerteza (`FATOR_MULTIPLAS_COMPARACOES`), por causa das cerca de dez comparações por vídeo;
  (e) critério do profissional. As regras literais e o mínimo de repetições de cada uma estão em `GATILHOS` (`protocolos.ts`); M
  implementa o que está escrito ali e L imprime o mesmo texto. Sem gatilho, a medida continua na tabela como observação.
- **Biblioteca.** O laudo só repete causas e itens a conferir que estão em `BIBLIOTECA`; chave sem entrada = "sem hipóteses
  curadas". Fonte só com PMID conferido e trecho literal do resumo; sem isso, o fator entra como "a confirmar".
- **Texto.** Português do Brasil, sem as palavras de `VOCABULARIO_PROIBIDO`, e apenas caracteres que o gerador de PDF imprime
  (Latin-1 mais ≥ ≤ − – — · → e aspas); por isso as fórmulas escrevem `raiz(...)` em vez de símbolos fora dessa lista.
- **Laudo.** `responsavelRevisao` sai em branco quando o contexto não o traz. Rodapé fixo `AVISO_ESTIMATIVA_VIDEO`.

### Decisões de produto registradas nesta fatia

- O valgo dinâmico simétrico e alto, sem critério definido, aparece só na tabela de medidas (não vira achado), porque nenhum gatilho
  sem limite clínico o captura. Se o Rafael quiser destacá-lo, o caminho é um critério do profissional.
- A comparação D×E no agachamento de lado depende do membro mais distante da câmera, que é menos confiável; a limitação consta no
  protocolo e em cada achado de assimetria.
- A recomendação de gravação da marcha para esta etapa é de pelo menos 10 passos (5 de cada pé), para haver passadas suficientes por
  pé para as estatísticas dos gatilhos.

### Motor de análise: decisões de implementação (`analisarMovimento.ts` e módulos auxiliares)

- **Repetições do agachamento.** Os fundos são os picos da série de referência (flexão média do joelho, de lado; altura do ponto médio
  dos quadris, de frente), com amplitude mínima de 20° (de lado) ou de 6% da distância vertical quadril–tornozelo (de frente), proeminência
  de pelo menos 40% da amplitude do vídeo (medida contra o ponto mais baixo até um valor maior, e não numa janela fixa: repetição lenta ou
  com pausa no fundo conta) e pelo menos 0,8 s entre fundos; picos acima do mínimo absoluto mas abaixo dos 40% não são contados e entram
  num aviso da análise. Início e fim usam histerese (o movimento é confirmado a 15% da amplitude e o marco é posto onde a série
  deixou os 5%), e o ponto mais baixo é o centro da região a 5% do topo, que não oscila com o ruído como o quadro de máximo. Repetição
  que não parte do nível em pé na ponta do trecho fica como `incompleta`, sem valores.
- **Incerteza.** O resíduo bruto − suavizado é lido só nas janelas em que a medida é lida (fase inteira, ou ±0,3 s do marco), porque o
  ruído depende da postura, e é multiplicado pelo fator de cobertura 2 (`FATOR_COBERTURA`, `incerteza.ts`). Sem o fator, "maior que a
  incerteza" é 1 desvio-padrão do ruído, e um vídeo com repetições idênticas e só ruído disparava variação e tendência em cerca de um
  terço das medidas. Tempos: um quadro na marcha (eventos com instante refinado) e dois quadros na duração das repetições do
  agachamento (início e fim vêm do cruzamento de um nível numa série ruidosa).
- **Piso e coloração da incerteza.** O resíduo só enxerga o ruído rápido; o jitter correlacionado de um detector de pose passa pela
  suavização. Nos agachamentos, depois de segmentar, a incerteza de cada série tem piso em 2 × o desvio-padrão da série suavizada nos
  trechos em pé (fora das repetições, com folga de 0,3 s; pelo menos 15 quadros), e o resíduo de cada janela é multiplicado pelo fator de
  coloração (quanto o ruído é mais lento que um ruído branco, medido em pé e nunca abaixo de 1; cada série usa o maior entre o dela e a
  mediana das séries angulares). Na marcha não há trecho em pé e a incerteza continua só com o resíduo, com a limitação escrita no achado
  e no método. A suavização usa pelo menos 5 amostras (com 3, o Savitzky–Golay de ordem 2 é a identidade e a incerteza saía 0 abaixo de
  29 quadros/s) e a incerteza nunca é informada abaixo do último dígito exibido (0,1° ou 0,1%, 0,01 s). Medido com ruído sintético,
  repetições idênticas e só ruído branco de 1 a 2 px dão achado em 0 a 2% dos vídeos (eram 33 a 50%); com jitter correlacionado forte
  (AR(1) de 0,9, 2 px), 10 a 11% nos agachamentos; na marcha continua alto (sem trecho em pé), então vale conferir com vídeo real antes
  de liberar a aba.
- **Medida no extremo.** Máximo, mínimo, amplitude e valor no marco só valem se a série bruta (sem interpolação) tem pontos em pelo menos
  70% dos quadros de ±0,15 s em torno do instante do extremo; senão a repetição daquele lado fica sem valor, com o sinalizador "pontos
  ausentes" e um aviso da análise (o membro mais distante perdendo pontos no fundo enviesava a flexão máxima para baixo). As medidas que
  percorrem uma fase (máximo, mínimo, amplitude e média) também pedem pelo menos 70% dos quadros da fase com valor. O que fica sem valor
  não é só um aviso genérico: `AnaliseMovimento.pontosPerdidos` diz onde faltou ponto (ver "Pontos perdidos", no fim deste documento).
- **Deslocamento lateral da pelve.** Lido em relação ao valor em pé do próprio vídeo (mediana dos quadros fora das repetições): a
  postura inicial e a inclinação fixa da câmera não viram deslocamento. A inclinação da câmera ainda soma cerca de 1,7% da base por grau
  (a pelve fica mais perto dos tornozelos no fundo), e na vista lateral ela soma à inclinação do tronco: o laudo pede a conferência do
  nivelamento.
- **Critério do profissional.** O veredito mora só no achado do gatilho (e); os achados dos gatilhos (a) a (d) ficam sempre "sem
  referência". Sem escala em cm, `equivalenteCm` não é preenchido; com ela, só as medidas de deslocamento têm o equivalente.
- **Comprimento do pé.** O avanço do joelho divide pela mediana do comprimento calcanhar–ponta no vídeo, não pelo valor de cada quadro,
  porque o pé é rígido e o ruído de um quadro não deve mudar a escala.
- **Eventos da marcha.** Intervalos entre contatos do mesmo pé fora de 0,6 a 2,5 s não são passadas (mesma regra do motor de métricas);
  passada sem a saída do pé fica `incompleta`.
- **Tolerância a dado ruim.** Trilha vazia, quadros nulos, coordenadas inválidas, taxa de quadros implausível e pontos de baixa
  confiança não lançam: a análise sai com a estrutura completa e os `avisos` dizem o que faltou.

### Interface: aba "Laudo (beta)" (`src/components/angular/video/laudo/`)

- **Onde fica.** Sexta aba do painel da análise em vídeo, ao lado de Métricas, Eventos, D × E, Medir e Exportar. O módulo é carregado sob
  demanda (`lazy`): o motor de movimento, o laudo, a biblioteca e o jsPDF só entram no pacote quando o profissional abre a aba ou baixa o PDF.
  `AnaliseVideo.tsx` só liga a aba: passa a trilha atual (com as correções do profissional), a escala, os eventos conferidos, a direção,
  o trecho e a contagem de medidas manuais fora do trecho (que não entram no laudo; a tela traz a nota).
- **Aviso fixo no topo:** "Protótipo (beta) · apoio à avaliação do profissional · não é diagnóstico".
- **Protocolo e plano de câmera.** O padrão é o protocolo da vista que o profissional declarou ao escolher o gesto (`useEstadoLaudo`).
  Escolher o protocolo de outro plano mostra o aviso "Confira o plano de câmera" e a lista dos achados que ficam indisponíveis, com o que
  gravar para obtê-los (a mesma lista de `indisponiveisDoProtocolo` que o laudo e o PDF usam).
- **Cálculo.** `useAnaliseMovimento` chama `analisarMovimento` e `montarLaudo` no dispositivo, sem rede e sem modelo de linguagem, e
  recalcula quando a trilha, o protocolo ou os critérios mudam (o valor adiado mantém a tela fluida enquanto o profissional arrasta um ponto).
- **Conteúdo, nesta ordem:** pontos a conferir (ou a frase de que não há; ver "Pontos perdidos"); resumo; achados em texto neutro (cada um expansível, com hipóteses, força da evidência, fontes ou "sem
  referência verificada" e itens a conferir); limitações (sempre abertas); medidas por repetição e por lado, com realce neutro (fundo
  cinza e negrito, sem cor de aprovação ou de alerta) nos valores citados em achado de repetição discrepante ou de primeira e última
  repetição; editor de critérios do profissional; achados indisponíveis; método (recolhido); botões "Baixar laudo (PDF)" e "Copiar resumo".
- **Critérios do profissional.** Nascem desligados e sem valor; o app nunca sugere limite. Só ligam com valor numérico e com o nome de
  quem os definiu (apagar um dos dois desliga o critério). Critério de medida de outro protocolo fica guardado, mas não se aplica. O
  avanço do joelho mostra a nota de critério debatido. Ficam no estado da análise e, de forma opcional, no `.json` salvo e no rascunho
  (`criterios` e `protocoloMovimento` em `persistencia.ts`, lidos por `criteriosSalvos.ts`): arquivos antigos, sem os campos, abrem
  normalmente, e o que vier malformado é descartado em vez de gerar veredito com um limite que ninguém definiu.
- **Celular (390 × 860).** Sem rolagem horizontal (as tabelas usam a classe `table` porque o CSS global põe `table { display: block }`
  no celular), alvos de toque de 44 px, foco visível, rótulos acessíveis, modo escuro pelos tokens do tema.
- **Testes:** `src/test/analiseLaudo*.test.ts(x)` (aba, editor de critérios, estado, persistência e integração com `AnaliseVideo`).

### Pontos perdidos: mostrar onde faltou ponto para o profissional corrigir à mão

Decisão do Rafael (18/10/2026): o rigor com os pontos que se perdem continua, mas deve ser **mostrado ao terapeuta**, para as correções serem
feitas manualmente. Antes, a repetição que ficava sem valor só deixava um aviso genérico. Agora a análise diz exatamente onde faltou ponto, e a
tela leva o profissional até o quadro com o ponto destacado, usando a lupa e os quadros-chave que já existiam. Nada é preenchido sozinho.

- **A regra não mudou.** Uma medida de máximo, mínimo, amplitude ou valor num marco só é calculada se a série bruta (sem interpolação) tem
  ponto confiável em pelo menos 70% dos quadros de ±0,15 s em torno do instante do extremo; as medidas que percorrem uma fase também pedem
  pelo menos 70% dos quadros da fase com valor. Ponto confiável é o que o motor já considera usável: corrigido à mão, ou detectado com a
  confiança mínima. Não há interpolação em silêncio: o único preenchimento possível é o do profissional, nos quadros-chave. Registrar a
  perda não altera nenhum número medido.
- **O que o motor devolve.** `AnaliseMovimento.pontosPerdidos` = `{ entradas, porPonto }` (tipos em `tipos.ts`, cálculo em `pontosPerdidos.ts`,
  frases em `frasesPontosPerdidos.ts`). Cada entrada é uma medida, uma repetição e um lado que ficaram sem valor por pontos perdidos:
  repetição (posição e número), lado, medida, os pontos que faltaram (nomes dos landmarks, como `joelho_e`, e o rótulo "Joelho esquerdo"), a
  janela de quadros olhada (início, fim e quadro do extremo, com os tempos em segundos), quantos quadros tinham valor e o mínimo exigido, a
  regra que falhou (`extremo` ou `fase`) e o motivo em português neutro. `medidasPorRepeticao.ts` registra a falha (`FalhaDePontos`) no mesmo
  lugar em que decide que a medida fica sem valor; `diagnosticarPontosPerdidos` a transforma na entrada.
- **Janela e extremo.** Na regra `extremo`, a janela é a vizinhança do extremo e o quadro do extremo é o do máximo, do mínimo ou do marco. Na
  regra `fase` não há um extremo definido; o quadro escolhido é o sem ponto mais perto do ponto mais baixo da repetição (na marcha, da saída
  do pé). A lista de faixas de cada ponto traz o buraco **inteiro** na trilha, que continua além da janela enquanto o ponto segue sem detecção
  confiável, porque é do primeiro ao último quadro dele que o profissional precisa para corrigir.
- **Resumo por ponto.** `porPonto` diz, para cada ponto que apareceu, quantos quadros ficaram sem ponto confiável nas janelas analisadas
  (quadros distintos, sem contar duas vezes os que várias medidas compartilham), quantos quadros foram analisados e quantas medidas dependem dele.
- **Só entra o que se pode corrigir.** Se a série ficou sem valor por geometria (tornozelos alinhados, comprimento do pé desconhecido) e nenhum
  ponto do corpo estava ausente nos quadros sem medida, não há entrada: não existe ponto para arrastar, e o aviso geral da análise continua.
- **Tela: "Pontos a conferir" no topo da aba Laudo** (`PontosAConferir.tsx`). Cada item é um buraco de um ponto numa repetição: medidas da
  mesma repetição que dependem do mesmo ponto e perderam quadros que se tocam viram um item só, com a lista das medidas sem valor (uma
  correção resolve todas). Agrupado por repetição, mostra o ponto, os quadros sem ponto, o instante e o botão **"Ir ao quadro"**; atalhos para o
  primeiro e o último quadro sem ponto, porque a interpolação só acontece entre dois quadros-chave. "Ir ao quadro" pausa o vídeo, leva o
  player ao quadro do extremo, rola a página até ele (no celular o player fica acima das abas) e destaca o ponto: anel laranja na alça, ou na
  alça tracejada quando o quadro não detectou o ponto, e o aviso do player diz qual ponto arrastar. A alça tracejada de um quadro qualquer
  nasce do valor bruto do quadro ou do vizinho com o ponto a até 15 quadros; o quadro de "Ir ao quadro" costuma cair no meio de um buraco
  mais longo, fora dessa janela, e por isso o ponto que o profissional veio corrigir ganha a alça com a busca na trilha toda
  (`sugestaoParaCorrecao`): a posição do quadro mais perto com o ponto detectado ou, se ele nunca foi detectado, a média dos pontos ligados a
  ele naquele quadro. É só onde a alça começa: nada vale até o profissional arrastá-la. Sem nenhuma referência (nem ponto vizinho no quadro)
  não há alça, e o aviso do player diz isso em vez de falar em anel laranja. Os botões levam o nome do ponto e da repetição
  (`aria-label`, por exemplo "Ir ao quadro 176: Joelho direito, Repetição 3"), porque dois pontos da mesma repetição podem cair no mesmo
  quadro. A correção é a de sempre (arrastar com a lupa, que vira quadro-chave); a trilha muda, a análise se refaz sozinha e o item some.
  Sem perda, a aba mostra só a frase discreta "Nenhuma medida ficou sem valor por pontos perdidos."
- **Contagem no rótulo da aba.** "Laudo (beta) · 3 pontos a conferir" (nome acessível; a aba mostra a bolinha com o número). Vem de
  `useContagemPontosAConferir`, que carrega o motor sob demanda depois do rastreio, para o número aparecer antes de abrir a aba sem trazer o
  motor para o pacote principal. O número é a quantidade de itens da lista e some quando os pontos são corrigidos.
- **Laudo e PDF.** `LaudoMovimento.pontosPerdidos` é a seção **"Medidas não calculadas por pontos perdidos"**: o que ficou de fora, por
  repetição, medida e lado, com os pontos, os quadros e a janela em segundos, e a regra dos 70%. O laudo nunca esconde isso: o resumo ganha
  a frase "N medidas não foram calculadas por pontos perdidos" e o resumo copiado leva a seção. Depois da correção feita à mão a seção é
  `null` e some do laudo e do PDF. O Método traz sempre o parágrafo da regra e do que o profissional pode fazer.
- **Limites conhecidos.** Uma correção só no extremo não basta (a interpolação precisa de dois quadros-chave, a até 1,5 s um do outro; em
  buracos mais longos é preciso corrigir também quadros no meio). Depois de corrigido, o valor da medida passa a depender da posição que o
  profissional deu aos pontos, e os quadros corrigidos continuam contados no cabeçalho do laudo ("quadros-chave corrigidos manualmente").
- **Testes:** `src/test/movimentoPontosPerdidos.test.ts` (motor, laudo, PDF e resumo copiado, com trilhas sintéticas que perdem pontos) e
  `src/test/analiseLaudoPontosPerdidos.test.tsx` (lista, contagem, callback com o quadro certo e integração com a tela de vídeo).

### Corrida de lado (protocolo `corrida_lateral`, beta)

Quarto protocolo (fatia 3 da avaliação de corrida; a especificação completa, com as fatias 4 a 10, está fora do repositório e lista a vista frontal
como fatia 6). **A vista frontal da corrida ainda não existe**: o gesto Corrida tem um protocolo só, o de lado, e a aba Laudo diz isso ("a corrida
(vista lateral)"). Continua beta, visível só ao profissional, sem validação com vídeo real de corrida (nem de lado): as figuras dos testes são curvas
sintéticas, e nenhum número de precisão vale para vídeo real. Nada aqui altera o portal do cliente.

- **Passada, marcos e fases.** Uma repetição é uma passada: do contato inicial de um pé ao contato seguinte do mesmo pé; `inicio` = contato, `fundo` =
  saída do pé, `fim` = contato seguinte. Fases: `passada`, `contato` (instante: `de` igual a `ate`, a única fase onde o valor no marco vale), `apoio`
  (contato até a saída) e `balanco` (balanço e voo). "Apoio médio" não é marco do aplicativo: nenhuma fonte verificada diz como achá-lo em vídeo 2D, e
  as medidas usam o contato, o pico ou a média do apoio. Os eventos vêm de `detectarEventosCorrida` (contato pela altura do calcanhar, com o
  tornozelo de reserva; saída pelo pico de extensão do joelho) e o profissional os confere na aba Eventos.
- **Uma faixa de passada só (C1-05).** Antes havia duas: 0,3 a 1,6 s na aba Métricas e 0,5 a 1,6 s no laudo. Agora `PASSADA_CORRIDA_S`
  (`video/eventos.ts`) vale 0,5 a 1,6 s e é lida pelas duas (e pela marcha, 0,6 a 2,5 s, em `PASSADA_MARCHA_S`). Escolhi 0,5 s porque 0,3 s deixava passar
  um passo (de um pé ao outro, cerca de 0,35 s a 170 passos por minuto) quando o modelo troca direita e esquerda e dois contatos seguidos ficam com o
  mesmo pé; 0,5 s equivale a 240 passos por minuto, acima do que um corredor recreativo faz (escolha de engenharia, não limite clínico). Efeito na aba Métricas:
  intervalos de 0,3 a 0,5 s entre contatos do mesmo pé deixam de entrar nos tempos de passada (a cadência da aba vem dos intervalos entre os contatos dos dois pés e só usa a passada quando faltam esses intervalos). Os testes `videoMetricas`, `videoEventos` e
  `videoContrato` continuam passando sem mudança, e `corridaProtocolo.test.ts` trava a faixa única. **Troca para o dono confirmar (C-01):** quem corre a mais de 240 passos por minuto
  (passada de um pé abaixo de 0,5 s, como um velocista) perdia o tempo de contato na aba Métricas sem aviso; com o HEAD a passada de 0,4 s dava 18 ciclos por pé e agora dá nenhum. Com 0,5 s
  exato os intervalos de 0,4999 s saem e os de 0,5003 s entram, como em qualquer limite. A aba Métricas agora avisa "N intervalo(s) entre contatos do mesmo pé fora de 0,5 a 1,6 s foram
  ignorados nos tempos da passada, de contato e de voo", com o mesmo número do laudo (só na corrida; a marcha não ganha o aviso). Se o dono preferir manter 0,3 s na aba Métricas e só o laudo usar 0,5 s,
  é trocar `lim` em `metricasLocomocao` por uma constante própria da aba.
- **Gravação, um só pedido nas três telas (CI-05).** A tela de envio da Corrida, o gesto (`modelos.ts`) e o protocolo do laudo pedem as mesmas coisas com os mesmos números: pelo menos 10 passadas de cada pé
  (`PASSADAS_A_GRAVAR_POR_PE_NA_CORRIDA`, margem do aplicativo para sobrarem pelo menos 7 completas por pé; antes a tela dizia "pelo menos 8 passadas" e o laudo avisava de insuficiência para quem seguia a tela) e 120 q/s
  (`TAXA_A_GRAVAR_NA_CORRIDA_FPS`). A gravação e a tela de envio agora dizem que a 120 q/s o aplicativo analisa trechos de até 10 s (limite de 1200 quadros, `trechoMaximoS`) e que, na tela seguinte, é preciso
  escolher a taxa Máxima e o trecho; com o trecho padrão o aplicativo cai a 30 q/s e o achado de tempo de contato fica desligado. Mudar `fpsSugerido` e o trecho padrão continua na fatia 7. O aviso
  "não existem pontos de corte" deixou de usar a palavra "anormal" (CI-06), na tela de envio, no gesto e na referência de `referencias.ts`.
- **As 15 medidas** (`MEDIDAS_CORRIDA_LATERAL`): tempo de contato e duração da passada (tempos); inclinação do tronco no contato e no apoio; flexão do quadril
  no contato, pico de extensão no apoio e amplitude na passada; flexão do joelho no contato, pico no apoio e excursão no apoio (pico menos o valor no contato);
  ângulo da tíbia, dorsiflexão e ângulo do pé com o chão no contato; posição do tornozelo em relação ao quadril no contato (em % do comprimento da perna) e
  oscilação vertical da pelve. A fórmula de cada uma, com o sinal, está no protocolo e vai para o laudo. **Nenhuma tem referência descritiva verificada para
  adultos corredores nem ponto de corte**; o ângulo do quadril é o do tronco com a coxa (soma tronco, pelve e quadril) e não foi validado por nenhum estudo
  verificado; o ângulo do pé não tem referência em pé; a posição do tornozelo é um substituto do sobrepasso (o centro de massa não é medido em vídeo).
- **Os 6 achados** (catálogo de 13 para 19 chaves): diferença entre os pés no tempo de contato, no pico de flexão do joelho no apoio e na extensão do quadril no
  apoio; medidas do contato do pé (ângulo do pé, da tíbia e flexão do joelho); posição do tornozelo no contato (observação do sobrepasso, critério debatido,
  desligado); inclinação do tronco (só por critério do profissional). Gatilhos: (a) diferença entre os pés, (b) variação entre passadas e (d) passada discrepante
  onde a medida resistiu ao teste de ruído abaixo; a tendência da primeira para a última não vale na corrida (um trecho de poucos segundos não testa fadiga).
  Todo achado nasce "sem referência"; o texto diz "nas passadas do pé direito" e "nas passadas do pé esquerdo". Dorsiflexão, oscilação vertical, duração da
  passada e flexão do quadril no contato ficam só na tabela de medidas. Os achados da vista frontal (queda da pelve, adução, valgo, inclinação lateral e
  distância entre os joelhos) não existem ainda.
- **Taxa mínima do achado de tempo (D4).** O achado do tempo de contato tem `taxaMinimaFps: 100` (Mundt 2024, PMID 38984681: 100 Hz como mínimo para detectar os
  eventos; Souza 2016, PMID 26616185: câmeras de 120 Hz ou mais): com a taxa efetiva menor ele não é avaliado (nem por gatilho, nem por critério do profissional) e a
  análise avisa, com o tamanho do quadro em ms; a medida segue na tabela. É escolha do aplicativo. `fpsSugerido` e o trecho padrão não mudaram (fatia 7).
- **Incerteza dos tempos.** Contato e saída valem o maior entre dois quadros e 20 ms (`PISO_DO_TEMPO_DA_CORRIDA_MS`), até a validação própria medir o erro do
  método: a literatura com marcadores dá 22 a 25 ms para o contato pela altura do calcanhar (Fellin 2010, PMID 20478742), e o limite de 20 ms é escolha do
  aplicativo. Com ele, dois pés que diferem por 20 ms (0,22 e 0,24 s) não geram achado (0 de 30 sementes a 1,5 px).
- **Medida lida no contato: erro do instante e viés do alisado (opção B).** O valor lido no contato sai da série suavizada (janela de 0,12 s,
  `JANELA_SUAVIZACAO_S`), que arredonda a quina do contato. A incerteza das medidas lidas num evento (valor no contato e excursão) soma, em quadratura,
  `u_total = raiz( u² + d² + v² )`: `u` é o resíduo bruto menos suavizado de sempre; `d` é o erro do instante do evento (quanto o valor muda se o evento andar
  até `u_tempo`); `v` é o viés do alisado, `|valor bruto − valor suavizado|` no quadro do evento, por passada completa do pé, e entra a mediana das passadas.
  Decisão do dono: somar à incerteza, sem mudar o valor lido. **Série "menos suavizada" escolhida: a bruta, sem suavizar.** Comparei na figura sintética
  em 27 configurações (joelho no contato de 10, 15 e 25°; 30, 60 e 120 q/s; ruído de 0, 1 e 2 px; 3.042 leituras por taxa; medidas: joelho no
  contato, tíbia no contato e excursão do joelho). A 120 q/s, na média das 27 combinações de configuração e medida: sem o termo `v` o intervalo cobre o valor verdadeiro em 10% das
  leituras; com a suavização mais curta de 0,06 s, em 33% (largura 1,17 vez a anterior); com cinco amostras, em 65% (1,31 vez); e só com a série bruta, em 100% (1,61 vez).
  O bruto de um quadro leva também o ruído daquele quadro, que já está em `u`: numa série sem quina `v` alarga a incerteza pouco (em média de 4% a 6% e no máximo 18%, medido com
  joelho constante, ruído de 1 e 2 px, a 30, 60 e 120 q/s, 8 sementes). Na figura, com quina forte, a incerteza cresce porque o viés é real: a 120 q/s ela fica de 1,39 a 1,94 vez a anterior
  (joelho no contato de 15°: lido 26,9° com incerteza de 15,1°, que cobre os 15° verdadeiros; antes era 9,2° e não cobria; tíbia de 14,2° verdadeiros: lida 7,5°, incerteza
  8,1°, antes 4,5°), a 60 q/s de 1,10 a 1,23 e a 30 q/s de 1,01 a 1,03. Cobertura da figura do repositório com a série bruta: 100% das leituras nas 27 configurações (antes, a 120 q/s, de 0% a 65% por
  configuração); esse 100% vale para a figura sintética do repositório, e outras formas de quina deram menos (ver "Conferência independente", abaixo). Limites ditos: o valor lido continua alisado (só o intervalo muda); a figura tem uma quina forte no contato e pode exagerar o que vídeo real tem,
  e só a validação com vídeo real diz o tamanho do viés; a 30 q/s o intervalo do joelho no contato já passa de ±30° na figura, então o número lido ali quase não
  informa (a análise agora avisa, CI-04); o pico de extensão do quadril e a amplitude do quadril (extremo perto da saída do pé) e as médias da fase **não** levam `d` nem `v`, e a limitação
  do achado de quadril diz isso. A marcha e o agachamento não mudam (o termo só vale com `passadas.eventos` diferente de `marcha`; igualdade com o HEAD conferida
  por teste e por `git archive`). O texto do método (`formulaDaIncerteza`) diz que o valor lido sai alisado e que a incerteza inclui o viés, define `u_tempo` mesmo
  no protocolo sem medida de tempo e monta a janela a partir de `JANELA_SUAVIZACAO_S`. Teste: `src/test/corridaViesDoAlisado.test.ts`.
- **Conferência independente da opção B (CI-03, CI-04).** Um conferente refez a medição com gerador próprio, fora do repositório (joelho como função do tempo, 5 formas de quina no
  contato, 30, 60, 120 e 240 q/s, ruído de 0 a 3 px, 4 cadências, 4 pares de flexão; 71.640 leituras): o intervalo cobre o valor verdadeiro em 99,9% das leituras com os termos `d` e `v`
  e em 9,5% sem eles, o que confirma a conta. **Onde não cobre (CI-03):** a excursão do joelho no apoio quando o joelho sobe em linha reta até um pico em quina (contato de 10°, pico de 50°)
  cobriu só 54% a 120 q/s com 1 px, 67% com 2 px e 69% a 240 q/s; 21 de 6.000 combinações ficaram abaixo de 90%, todas na excursão. Causa: `d` e `v` tratam só o valor no contato, e a
  excursão também lê o **pico** do joelho na série suavizada, que arredonda um pico em quina; esse viés não entra em `u`. O texto do laudo diz isso (limitação do achado de flexão do joelho no apoio
  e do protocolo). Não somei `v` no instante do pico: mudaria a incerteza do pico de flexão e dos outros extremos (quadril), que a especificação deixou de fora porque, num pico arredondado, a série quase não muda;
  uma correção só da excursão deixaria o pico de flexão do mesmo achado sem o termo. Sem `d` e `v`, em extremos o conferente mediu 94% a 100% de cobertura (quadril a 60 q/s: 94% a 97%; mínimo de 75% na amplitude do quadril).
  **Intervalo largo (CI-04):** a mediana de `u` para joelho no contato, tíbia e excursão foi de ±27 a ±30° a 30 q/s, ±12,5° a 60 q/s, ±7,6° a 120 q/s e ±7,5° a 240 q/s; a incerteza passa do próprio valor em 71% das
  medidas a 30 q/s, 36% a 60 q/s e 21% a 120 q/s. De 120 para 240 q/s não há ganho porque o erro do instante tem piso de 20 ms (a 100 q/s dois quadros já valem 20 ms). O padrão do aplicativo (`fpsSugerido` 60 e trecho padrão
  que cai a 30 q/s) cai nessas taxas. É comportamento conservador: o aplicativo nunca promete precisão que não tem, mas a tabela pode trazer valores com ± maior que o valor. Por isso a análise passa a **avisar**,
  na análise e no laudo ("Aviso da análise"), quais medidas lidas no contato têm incerteza maior ou igual ao próprio valor médio (o intervalo cobre o zero; comparação do valor com a incerteza, sem ponto de corte novo),
  e diz até que taxa mais quadros ajudam (100 q/s, conta do protocolo) ou que já está no piso; marcha e agachamento não ganham o aviso. Mudar `fpsSugerido` e o trecho padrão continua na fatia 7. Testes: `corridaAnalise.test.ts`.
- **Falso positivo (P04).** Com ruído branco e passadas idênticas, nenhuma semente gera achado de corrida (30 sementes a 1,5 px a 120 q/s, com os eventos da figura e com os do
  detector; 10 sementes a 1 e a 2 px, a 60 e a 120 q/s), e a fração de vídeos com achado não passa a da marcha no mesmo teste (20 sementes, 1; 1,5 e 2 px). Com ruído lento (AR(1) de 2 px, coeficiente 0,9) a variação e a passada
  discrepante do **ângulo do pé** disparavam em 27 de 40 vídeos sintéticos a 120 q/s e em 13 de 40 a 60 q/s (dois pontos próximos, calcanhar e ponta, sem trecho em pé
  para medir a oscilação lenta); por isso `AchadoDoProtocolo.semGatilhosNaMedida` tira esses dois gatilhos dessa medida (a diferença entre os pés e o critério do profissional
  continuam valendo), e com isso 0 de 40 em todas as configurações medidas (a marcha, no mesmo ruído: 1 de 40). O tronco só vale por critério, como na marcha. O achado de extensão do quadril não leva `d` nem `v` e é o mais exposto ao ruído lento: o conferente mediu, com gerador próprio e passadas idênticas (AR(1) 0,9, 120 q/s), 6 de 720 vídeos (0,8%) com o achado de quadril, e cerca de 1 em 20 vídeos (5%) com 2 a 3 px; com ruído branco, 0 de 360, e a 30 e 60 q/s, 0.
- **Sensibilidade, na figura sintética** (ruído de 1,5 px, 30 sementes, 120 q/s): pico de flexão do joelho de 50° contra 35° acha no pé D em 30 de 30 (55° contra 35° também,
  e com os eventos do detector); tempo de contato de 0,20 s contra 0,26 s acha no pé E em 30 de 30; tornozelo 0,10 m à frente do quadril no pé D (11% da perna) acha em 30 de
  30. **Limite medido:** 45° contra 35° (10°) não vira achado (0 de 30), assim como 0,05 m de avanço (0 de 30): a incerteza do pico do joelho no apoio, lida na janela do apoio, é
  puxada pela quina do contato (cerca de 7° por pé, e a diferença entre os dois pés precisa passar de cerca de 10°). A especificação previa esse caso como achado; a figura não o
  confirma, e o teste fixa o que foi medido.
- **Limitações do laudo.** `limitacoesComuns('corrida')` mais as da corrida de lado, reescritas conforme a revisão independente da especificação: o erro do método de
  eventos não é prometido em "um ou dois quadros" (Fellin 2010 dá 22 a 25 ms, a incerteza informada usa dois quadros e o piso de 20 ms); o erro em graus em corrida medido
  com OpenPose (Van Hooren 2023: cerca de 5 a 8° no plano sagital depois de remover o desvio fixo e variou entre pessoas), o estudo em corrida de esteira com BlazePose, a mesma família do modelo do aplicativo
  (Young 2023, PMID 36679494: concordância boa a excelente com o Vicon, erro médio de tempo de 0,011 a 0,033 s e vieses nos ângulos do joelho e do pé), o pior resultado do MediaPipe em marcha de idosos
  (Menychtas 2023, 17 pessoas, não recomendado para análise de marcha) e a concordância boa a excelente nos tempos em marcha, salvo dois tempos com concordância moderada (Hii 2023, PMID 37514783, MediaPipe Pose contra Vicon): **os dois estudos de MediaPipe em marcha entram, o desfavorável
  e o favorável, e este aplicativo não foi validado para corrida** (a primeira versão do texto dizia "o único erro medido em corrida é de outro modelo" e "com o MediaPipe só há um estudo", o que contradizia Young 2023 e Hii 2023: CI-01, corrigido e travado por teste); o erro do tornozelo é atribuído a quem o mediu (Menychtas 2023,
  Hulleck 2024) e calcanhar e ponta do pé ficam como não validados em corrida; os vieses de Young 2023 (BlazePose: flexão mínima do joelho cerca de 18° maior e ângulo do pé menor
  que com marcadores) e o erro de tempo da perna distante; pisada de mediopé e antepé (cerca de 1 em cada 4 corredores com calçado, **número citado por Altman e Davis 2012** na introdução, não dado do estudo deles) podem fazer o contato sair atrasado
  (**inferência do aplicativo, ainda sem teste com vídeo real**; CI-02) e o aplicativo não classifica a pisada (D5); o tornozelo teve erro grande nos estudos em marcha (não se diz "menor confiança do modelo", que no aplicativo é a nota do detector);
  Souza 2016 avalia a regra visual do sobrepasso na resposta de carga e o aplicativo lê a posição no contato inicial; a câmera que acompanha o corredor "não foi estudada em corrida" (a gravação não diz que "não serve"); a limitação "cada passada pertence a um pé" também está na lista do protocolo (CI-08); a concordância do 2D com o 3D foi de baixa a moderada (Leporace 2023). Não há ponto de corte validado nem referência descritiva.
  As limitações só da vista frontal (queda da pelve, adução, troca de direita e esquerda, que a revisão P01/P02 pediu para reescrever) **não** entram: ficam para a fatia 6.
- **Biblioteca.** Entrada mínima para as 6 chaves (`biblioteca/corrida.ts`): 17 fatores "a confirmar" e 20 itens a conferir "sem referência verificada", nenhum com fonte; as fontes
  candidatas ficam para a avaliação metodológica (fatia 8). `ACHADOS_DE_NIVEL` (`frases.ts`) ganhou as chaves de nível da corrida (P11). Contagens em
  `docs/biblioteca-hipoteses-movimento.md` e `docs/avaliacao-metodologica-fontes.md` (52 fatores, 31 com fonte e 21 a confirmar; 67 itens a conferir, 25 com fonte).
- **Textos gerados do protocolo (C2-07, V-04, V-05, V-08).** A limitação dos tempos da corrida sai de `p.passadas` (`tempoDaLimitacaoDeCorrida`); o aviso de intervalos ignorados escreve a faixa
  com as casas que o número tem ("0,5 a 1,6 s"); a lista de pontos a conferir da posição do tornozelo e da oscilação conhece o quadril de referência escolhido (o ponto médio inclui
  os dois quadris).
- **Testes:** `corridaProtocolo.test.ts` (contrato do protocolo), `corridaAnalise.test.ts` (motor com a figura sintética), `corridaViesDoAlisado.test.ts` (opção B), `corridaLaudo.test.tsx` (laudo, tabela de
  passadas, pontos a conferir e PDF), `corridaMatadores.test.ts` (lacunas achadas pela prova de mutação do conferente: detector de eventos, texto do tempo, biblioteca, viés do alisado), `analiseVideoCorrida.test.tsx` (tela de envio) e os testes que já varrem todos os protocolos (`movimentoContrato`, `movimentoBiblioteca`, `movimentoMotorRobustez`).
